/**
 * Three map states (docs/design/three-map-states.md): the chart of the whole
 * sea (level 0), one island's map ashore (level 1), and one island's waters
 * (level 2), the sea round an island out to its waters edge.
 *
 * The chart and the waters share world units; the island map has its own.
 * Opening the waters or a shore saves the chart camera and returns it
 * untouched when the player goes back, so the chart never jumps. A shore
 * opened from the waters returns to the waters. Pans and zooms are clamped to the
 * space that actually exists at the current level. The Rive chart keeps its own
 * copy of this state (Luau cannot import TypeScript); this module is the
 * reference the tests pin and the web chart uses.
 */

import { boundsOf, clampCamera, fitCamera, islandCamera, panCamera, zoomCamera, zoomTo, type Camera, type Viewport, type ZoomLimits } from "./camera.ts";
import { findIsland, islandWaters, type AtlasIsland, type AtlasPoint, type AtlasRect, type WorldAtlas } from "./atlas.ts";

export type ViewLevel = 0 | 1 | 2;

export interface Navigation {
  /** 0 is the chart, 1 is an island map, 2 is an island's waters. */
  level: ViewLevel;
  /** The shore open ashore, or `null`. */
  islandId: string | null;
  /** The island whose waters are open, or `null`. Kept while ashore from them. */
  watersId: string | null;
  /** Camera in world units while on the chart. */
  world: Camera;
  /** Camera in the open island's local units, or `null` on the chart. */
  island: Camera | null;
  /** Camera in world units in the open waters, or `null`. */
  waters: Camera | null;
  /** The chart camera to restore exactly when the island closes. */
  returnTo: Camera | null;
  /** Pan limits for the active level. */
  bounds: AtlasRect;
  limits: ZoomLimits;
}

/**
 * The camera the chart opens on: the player's own waters, not the whole sea.
 * The longer side of the screen spans `OPENING_SPAN` world units, centred on
 * home but leaning `OPENING_LEAN` of the way toward the middle of the sea, so
 * the lanes out of home lead somewhere on screen. Never closer than the zoom
 * limit allows, never wider than the whole sea. `initialCamera` in
 * app/world.luau is the same rule.
 */
export const OPENING_SPAN = 46_000;
export const OPENING_LEAN = 0.3;

/**
 * Island zoom on arrival. The local map is several screens across, so the
 * camera settles well inside it: enough of the anchorage to know where the ship
 * lies, and plenty of shoreline left to pan to.
 */
export const ISLAND_ZOOM_MULTIPLE = 2.2;

/**
 * The waters view frames one island's waters with `WATERS_MARGIN` of sea round
 * them, fitted between bands `WATERS_INSET` screen units deep at the foot of
 * the screen (the log and the bars) and the head (so the island stays
 * centred), and may zoom in `WATERS_ZOOM_RANGE` times past that fit. Zoomed
 * out below `WATERS_EXIT` of the fit, it hands back to the chart; zoomed in on
 * the chart to the fit over the waters the player's ship is in, the chart
 * hands to the waters. `app/world.luau` keeps the same four numbers.
 */
export const WATERS_MARGIN = 1.1;
export const WATERS_INSET = 140;
export const WATERS_ZOOM_RANGE = 4;
export const WATERS_EXIT = 0.85;

/** The rectangle the waters view of an island may show, in world units. */
export function watersFrame(island: AtlasIsland): AtlasRect {
  const waters = islandWaters(island);
  const rx = waters.radiusX * WATERS_MARGIN;
  const ry = waters.radiusY * WATERS_MARGIN;
  return { x: waters.x - rx, y: waters.y - ry, width: rx * 2, height: ry * 2 };
}

/** The zoom that fits an island's waters in the screen less the HUD bands. */
export function watersFit(island: AtlasIsland, viewport: Viewport): number {
  const clear = { width: viewport.width, height: Math.max(viewport.height / 2, viewport.height - WATERS_INSET * 2) };
  return fitCamera(watersFrame(island), clear).zoom;
}

/**
 * How far the chart must zoom in, over the waters the player's ship is in, to
 * hand over to them: the waters' own fit, or the chart's zoom limit when a
 * small island on a narrow screen would need more.
 */
export function watersEntryZoom(atlas: WorldAtlas, island: AtlasIsland, viewport: Viewport): number {
  return Math.min(watersFit(island, viewport), fitCamera(worldBounds(atlas), viewport).zoom * 8);
}

/** The camera that opens an island's waters: the whole of them, centred on the island. */
export function watersCamera(island: AtlasIsland, viewport: Viewport): { camera: Camera; bounds: AtlasRect; limits: ZoomLimits } {
  const bounds = watersFrame(island);
  const fit = watersFit(island, viewport);
  const limits = { min: fit, max: fit * WATERS_ZOOM_RANGE };
  return { camera: clampCamera({ x: island.position.x, y: island.position.y, zoom: fit }, bounds, viewport, limits), bounds, limits };
}

export function worldBounds(atlas: WorldAtlas): AtlasRect {
  return boundsOf(atlas.size);
}

export function initialWorldCamera(atlas: WorldAtlas, viewport: Viewport, focusIslandId?: string | null): Camera {
  const bounds = worldBounds(atlas);
  const fit = fitCamera(bounds, viewport);
  const focus = findIsland(atlas, focusIslandId ?? "")?.position
    ?? { x: bounds.width / 2, y: bounds.height / 2 };
  const centre = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const opening = Math.max(viewport.width, viewport.height) / OPENING_SPAN;
  return clampCamera(
    {
      x: focus.x * (1 - OPENING_LEAN) + centre.x * OPENING_LEAN,
      y: focus.y * (1 - OPENING_LEAN) + centre.y * OPENING_LEAN,
      zoom: Math.min(Math.max(opening, fit.zoom), fit.zoom * 8),
    },
    bounds,
    viewport,
  );
}

export function startNavigation(atlas: WorldAtlas, viewport: Viewport, focusIslandId?: string | null): Navigation {
  const bounds = worldBounds(atlas);
  const camera = initialWorldCamera(atlas, viewport, focusIslandId);
  const fit = fitCamera(bounds, viewport);
  return {
    level: 0,
    islandId: null,
    watersId: null,
    world: camera,
    island: null,
    waters: null,
    returnTo: null,
    bounds,
    limits: { min: fit.zoom, max: fit.zoom * 8 },
  };
}

export class UnknownIslandError extends Error {
  readonly islandId: string;

  constructor(islandId: string) {
    super(`No such island: ${islandId}`);
    this.name = "UnknownIslandError";
    this.islandId = islandId;
  }
}

/**
 * Opens an island map. From the chart it keeps the chart camera for the
 * return; from the waters it keeps the waters camera as well.
 */
export function openIsland(navigation: Navigation, atlas: WorldAtlas, islandId: string, viewport: Viewport, zoomMultiple = ISLAND_ZOOM_MULTIPLE): Navigation {
  const island = findIsland(atlas, islandId);
  if (!island) throw new UnknownIslandError(islandId);
  const opened = islandCamera(island.map, viewport, { zoomMultiple, focus: island.map.anchorage });
  return {
    level: 1,
    islandId: island.id,
    watersId: navigation.level === 2 ? navigation.watersId : null,
    world: navigation.world,
    island: opened.camera,
    waters: navigation.level === 2 ? navigation.waters : null,
    returnTo: navigation.returnTo ?? navigation.world,
    bounds: opened.bounds,
    limits: opened.limits,
  };
}

/**
 * Leaves the island map: back to the waters it was opened from, at the exact
 * camera, or else to the chart at the exact camera the player left.
 */
export function closeIsland(navigation: Navigation, atlas: WorldAtlas, viewport: Viewport): Navigation {
  if (navigation.level !== 1) return navigation;
  const waters = navigation.watersId === null ? undefined : findIsland(atlas, navigation.watersId);
  if (waters && navigation.waters) {
    const opened = watersCamera(waters, viewport);
    return {
      ...navigation,
      level: 2,
      islandId: null,
      island: null,
      waters: clampCamera(navigation.waters, opened.bounds, viewport, opened.limits),
      bounds: opened.bounds,
      limits: opened.limits,
    };
  }
  return chartAgain(navigation, atlas, viewport);
}

/** Opens an island's waters from the chart, keeping the chart camera for the return. */
export function openWaters(navigation: Navigation, atlas: WorldAtlas, islandId: string, viewport: Viewport): Navigation {
  const island = findIsland(atlas, islandId);
  if (!island) throw new UnknownIslandError(islandId);
  const opened = watersCamera(island, viewport);
  return {
    level: 2,
    islandId: null,
    watersId: island.id,
    world: navigation.level === 0 ? navigation.world : navigation.returnTo ?? navigation.world,
    island: null,
    waters: opened.camera,
    returnTo: null,
    bounds: opened.bounds,
    limits: opened.limits,
  };
}

/** Leaves the waters for the chart at the exact camera the player left it. */
export function closeWaters(navigation: Navigation, atlas: WorldAtlas, viewport: Viewport): Navigation {
  if (navigation.level !== 2) return navigation;
  return chartAgain(navigation, atlas, viewport);
}

function chartAgain(navigation: Navigation, atlas: WorldAtlas, viewport: Viewport): Navigation {
  const bounds = worldBounds(atlas);
  const fit = fitCamera(bounds, viewport);
  const world = clampCamera(navigation.returnTo ?? navigation.world, bounds, viewport);
  return {
    level: 0,
    islandId: null,
    watersId: null,
    world,
    island: null,
    waters: null,
    returnTo: null,
    bounds,
    limits: { min: fit.zoom, max: fit.zoom * 8 },
  };
}

/** The active camera for the current level. */
export function activeCamera(navigation: Navigation): Camera {
  if (navigation.level === 0) return navigation.world;
  if (navigation.level === 2) return navigation.waters ?? navigation.world;
  return navigation.island ?? navigation.world;
}

function withActive(navigation: Navigation, camera: Camera): Navigation {
  if (navigation.level === 0) return { ...navigation, world: camera };
  if (navigation.level === 2) return { ...navigation, waters: camera };
  return { ...navigation, island: camera };
}

/** Pan by a screen-space delta at the active level. */
export function pan(navigation: Navigation, dxScreen: number, dyScreen: number, viewport: Viewport): Navigation {
  return withActive(navigation, panCamera(activeCamera(navigation), dxScreen, dyScreen, navigation.bounds, viewport, navigation.limits));
}

/** Zoom by a factor about a screen focus at the active level. */
export function zoom(navigation: Navigation, factor: number, focus: AtlasPoint, viewport: Viewport): Navigation {
  return withActive(navigation, zoomCamera(activeCamera(navigation), factor, focus, navigation.bounds, viewport, navigation.limits));
}

/** Zoom to an exact level about a screen focus at the active level. */
export function zoomToLevel(navigation: Navigation, zoomValue: number, focus: AtlasPoint, viewport: Viewport): Navigation {
  return withActive(navigation, zoomTo(activeCamera(navigation), zoomValue, focus, navigation.bounds, viewport, navigation.limits));
}

/** A tap at the active level: a chart tap may open a shore. */
export function tap(navigation: Navigation, atlas: WorldAtlas, point: AtlasPoint, viewport: Viewport, islandAt: (atlas: WorldAtlas, point: AtlasPoint) => { id: string } | undefined): Navigation {
  if (navigation.level !== 0) return navigation;
  const island = islandAt(atlas, point);
  if (island === undefined) return navigation;
  return openIsland(navigation, atlas, island.id, viewport);
}

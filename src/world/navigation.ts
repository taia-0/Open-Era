/**
 * Two-level navigation: the open-sea chart and one island's map.
 *
 * Opening a shore saves the chart camera and returns it untouched when the
 * player goes back, so the chart never jumps. Pans and zooms are clamped to the
 * space that actually exists at the current level. The Rive chart keeps its own
 * copy of this state (Luau cannot import TypeScript); this module is the
 * reference the tests pin and the web chart uses.
 */

import { boundsOf, clampCamera, fitCamera, islandCamera, panCamera, zoomCamera, zoomTo, type Camera, type Viewport, type ZoomLimits } from "./camera.ts";
import { findIsland, type AtlasPoint, type AtlasRect, type WorldAtlas } from "./atlas.ts";

export type ViewLevel = 0 | 1;

export interface Navigation {
  /** 0 is the chart, 1 is an island map. */
  level: ViewLevel;
  islandId: string | null;
  /** Camera in world units while on the chart. */
  world: Camera;
  /** Camera in the open island's local units, or `null` on the chart. */
  island: Camera | null;
  /** The chart camera to restore exactly when the island closes. */
  returnTo: Camera | null;
  /** Pan limits for the active level. */
  bounds: AtlasRect;
  limits: ZoomLimits;
}

/**
 * The camera the chart opens on. The world is larger than one screen, so the
 * first view leans toward the player's shore without losing the rest of the
 * chart: 35% of the way from the centre of the world to that island.
 */
export const INITIAL_ZOOM_MULTIPLE = 1.3;

/**
 * Island zoom on arrival. The local map is several screens across, so the
 * camera settles well inside it: enough of the anchorage to know where the ship
 * lies, and plenty of shoreline left to pan to.
 */
export const ISLAND_ZOOM_MULTIPLE = 2.2;

export function worldBounds(atlas: WorldAtlas): AtlasRect {
  return boundsOf(atlas.size);
}

export function initialWorldCamera(atlas: WorldAtlas, viewport: Viewport, focusIslandId?: string | null): Camera {
  const bounds = worldBounds(atlas);
  const fit = fitCamera(bounds, viewport);
  const focus = findIsland(atlas, focusIslandId ?? "")?.position
    ?? { x: bounds.width / 2, y: bounds.height / 2 };
  const centre = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  return clampCamera(
    {
      x: centre.x * 0.65 + focus.x * 0.35,
      y: centre.y * 0.65 + focus.y * 0.35,
      zoom: fit.zoom * INITIAL_ZOOM_MULTIPLE,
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
    world: camera,
    island: null,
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

/** Opens an island map, keeping the chart camera for the return. */
export function openIsland(navigation: Navigation, atlas: WorldAtlas, islandId: string, viewport: Viewport, zoomMultiple = ISLAND_ZOOM_MULTIPLE): Navigation {
  const island = findIsland(atlas, islandId);
  if (!island) throw new UnknownIslandError(islandId);
  const opened = islandCamera(island.map, viewport, { zoomMultiple, focus: island.map.anchorage });
  return {
    level: 1,
    islandId: island.id,
    world: navigation.world,
    island: opened.camera,
    returnTo: navigation.returnTo ?? navigation.world,
    bounds: opened.bounds,
    limits: opened.limits,
  };
}

/** Returns to the chart at the exact camera the player left. */
export function closeIsland(navigation: Navigation, atlas: WorldAtlas, viewport: Viewport): Navigation {
  if (navigation.level === 0) return navigation;
  const bounds = worldBounds(atlas);
  const fit = fitCamera(bounds, viewport);
  const world = clampCamera(navigation.returnTo ?? navigation.world, bounds, viewport);
  return {
    level: 0,
    islandId: null,
    world,
    island: null,
    returnTo: null,
    bounds,
    limits: { min: fit.zoom, max: fit.zoom * 8 },
  };
}

/** The active camera for the current level. */
export function activeCamera(navigation: Navigation): Camera {
  if (navigation.level === 0) return navigation.world;
  return navigation.island ?? navigation.world;
}

/** Pan by a screen-space delta at the active level. */
export function pan(navigation: Navigation, dxScreen: number, dyScreen: number, viewport: Viewport): Navigation {
  const camera = panCamera(activeCamera(navigation), dxScreen, dyScreen, navigation.bounds, viewport, navigation.limits);
  return navigation.level === 0 ? { ...navigation, world: camera } : { ...navigation, island: camera };
}

/** Zoom by a factor about a screen focus at the active level. */
export function zoom(navigation: Navigation, factor: number, focus: AtlasPoint, viewport: Viewport): Navigation {
  const camera = zoomCamera(activeCamera(navigation), factor, focus, navigation.bounds, viewport, navigation.limits);
  return navigation.level === 0 ? { ...navigation, world: camera } : { ...navigation, island: camera };
}

/** Zoom to an exact level about a screen focus at the active level. */
export function zoomToLevel(navigation: Navigation, zoomValue: number, focus: AtlasPoint, viewport: Viewport): Navigation {
  const camera = zoomTo(activeCamera(navigation), zoomValue, focus, navigation.bounds, viewport, navigation.limits);
  return navigation.level === 0 ? { ...navigation, world: camera } : { ...navigation, island: camera };
}

/** A tap at the active level: a chart tap may open a shore. */
export function tap(navigation: Navigation, atlas: WorldAtlas, point: AtlasPoint, viewport: Viewport, islandAt: (atlas: WorldAtlas, point: AtlasPoint) => { id: string } | undefined): Navigation {
  if (navigation.level === 1) return navigation;
  const island = islandAt(atlas, point);
  if (island === undefined) return navigation;
  return openIsland(navigation, atlas, island.id, viewport);
}

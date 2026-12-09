/**
 * Camera maths for a world larger than the screen.
 *
 * A camera is the world point at the centre of the viewport plus a zoom in
 * pixels per world unit. Screen and world conversions, focal zooming, clamping,
 * and the bounds that stop a player panning into empty space all live here so
 * the Rive chart, the web chart, and any later client agree on the arithmetic.
 *
 * All functions are pure: they return a new camera and never mutate.
 */

import type { AtlasPoint, AtlasRect, AtlasSize, IslandMap } from "./atlas.ts";

export interface Camera {
  /** World point at the centre of the viewport. */
  x: number;
  y: number;
  /** Pixels per world unit. */
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface ZoomLimits {
  min: number;
  max: number;
}

export interface CameraOptions {
  /** Pixels kept clear around the fitted content. */
  padding?: number;
  /** How far past the fit zoom a player may zoom in. */
  maxZoomMultiple?: number;
}

const DEFAULT_OPTIONS: Required<CameraOptions> = { padding: 0, maxZoomMultiple: 8 };

/** Zoom at which a bounds rectangle exactly fits the padded viewport. */
export function fitZoom(bounds: AtlasSize, viewport: Viewport, options: CameraOptions = {}): number {
  const { padding } = { ...DEFAULT_OPTIONS, ...options };
  const width = Math.max(1, viewport.width - padding * 2);
  const height = Math.max(1, viewport.height - padding * 2);
  return Math.min(width / Math.max(1, bounds.width), height / Math.max(1, bounds.height));
}

export function zoomLimits(bounds: AtlasSize, viewport: Viewport, options: CameraOptions = {}): ZoomLimits {
  const settings = { ...DEFAULT_OPTIONS, ...options };
  const min = fitZoom(bounds, viewport, settings);
  return { min, max: min * settings.maxZoomMultiple };
}

/** A camera that shows the whole rectangle, centred. */
export function fitCamera(bounds: AtlasRect, viewport: Viewport, options: CameraOptions = {}): Camera {
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
    zoom: fitZoom(bounds, viewport, options),
  };
}

function clamp(value: number, low: number, high: number): number {
  if (low > high) return (low + high) / 2;
  return Math.min(high, Math.max(low, value));
}

/**
 * Keeps the viewport inside the bounds. On an axis where the bounds are
 * smaller than the viewport, the camera centres instead of drifting.
 */
export function clampCamera(camera: Camera, bounds: AtlasRect, viewport: Viewport, limits?: ZoomLimits): Camera {
  const zoom = limits === undefined ? camera.zoom : clamp(camera.zoom, limits.min, limits.max);
  const halfWidth = viewport.width / 2 / zoom;
  const halfHeight = viewport.height / 2 / zoom;
  const x = halfWidth * 2 >= bounds.width
    ? bounds.x + bounds.width / 2
    : clamp(camera.x, bounds.x + halfWidth, bounds.x + bounds.width - halfWidth);
  const y = halfHeight * 2 >= bounds.height
    ? bounds.y + bounds.height / 2
    : clamp(camera.y, bounds.y + halfHeight, bounds.y + bounds.height - halfHeight);
  return { x, y, zoom };
}

/** Drag by a screen-space delta: content follows the finger. */
export function panCamera(camera: Camera, dxScreen: number, dyScreen: number, bounds: AtlasRect, viewport: Viewport, limits?: ZoomLimits): Camera {
  return clampCamera(
    { x: camera.x - dxScreen / camera.zoom, y: camera.y - dyScreen / camera.zoom, zoom: camera.zoom },
    bounds,
    viewport,
    limits,
  );
}

/**
 * Zooms about a screen focus. The world point under the finger stays under the
 * finger, which is what makes pinch and wheel zoom feel anchored.
 */
export function zoomCamera(
  camera: Camera,
  factor: number,
  focusScreen: AtlasPoint,
  bounds: AtlasRect,
  viewport: Viewport,
  limits?: ZoomLimits,
): Camera {
  const resolved = limits ?? { min: 0.0001, max: Number.MAX_SAFE_INTEGER };
  const zoom = clamp(camera.zoom * factor, resolved.min, resolved.max);
  const offsetX = focusScreen.x - viewport.width / 2;
  const offsetY = focusScreen.y - viewport.height / 2;
  return clampCamera(
    {
      x: camera.x + offsetX * (1 / camera.zoom - 1 / zoom),
      y: camera.y + offsetY * (1 / camera.zoom - 1 / zoom),
      zoom,
    },
    bounds,
    viewport,
    resolved,
  );
}

/** Zooms to a chosen zoom level about a screen focus. */
export function zoomTo(camera: Camera, zoom: number, focusScreen: AtlasPoint, bounds: AtlasRect, viewport: Viewport, limits?: ZoomLimits): Camera {
  return zoomCamera(camera, zoom / camera.zoom, focusScreen, bounds, viewport, limits);
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function worldToScreen(camera: Camera, point: AtlasPoint, viewport: Viewport): ScreenPoint {
  return {
    x: (point.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (point.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

export function screenToWorld(camera: Camera, point: ScreenPoint, viewport: Viewport): AtlasPoint {
  return {
    x: camera.x + (point.x - viewport.width / 2) / camera.zoom,
    y: camera.y + (point.y - viewport.height / 2) / camera.zoom,
  };
}

/** The world rectangle currently on screen. */
export function visibleRect(camera: Camera, viewport: Viewport): AtlasRect {
  const width = viewport.width / camera.zoom;
  const height = viewport.height / camera.zoom;
  return { x: camera.x - width / 2, y: camera.y - height / 2, width, height };
}

/**
 * True when any part of `rect` is on screen. The chart uses it to skip islands
 * that are off camera rather than drawing the whole sea every frame.
 */
export function rectVisible(camera: Camera, viewport: Viewport, rect: AtlasRect): boolean {
  const view = visibleRect(camera, viewport);
  return rect.x < view.x + view.width &&
    rect.x + rect.width > view.x &&
    rect.y < view.y + view.height &&
    rect.y + rect.height > view.y;
}

/**
 * The camera that opens an island. The local map is fully fitted, then pushed
 * in so the shore has detail to traverse; the arrival site is centred.
 */
export function islandCamera(
  map: IslandMap,
  viewport: Viewport,
  options: CameraOptions & { zoomMultiple?: number; focus?: AtlasPoint } = {},
): { camera: Camera; bounds: AtlasRect; limits: ZoomLimits } {
  const bounds: AtlasRect = { x: 0, y: 0, width: map.size.width, height: map.size.height };
  const limits = zoomLimits(bounds, viewport, options);
  const focus = options.focus ?? map.anchorage;
  const zoom = clamp(limits.min * (options.zoomMultiple ?? 2.2), limits.min, limits.max);
  return {
    camera: clampCamera({ x: focus.x, y: focus.y, zoom }, bounds, viewport, limits),
    bounds,
    limits,
  };
}

/** The drawable rectangle of a whole world or island map. */
export function boundsOf(size: AtlasSize): AtlasRect {
  return { x: 0, y: 0, width: size.width, height: size.height };
}

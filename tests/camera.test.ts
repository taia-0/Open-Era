import assert from "node:assert/strict";
import test from "node:test";
import {
  boundsOf,
  clampCamera,
  fitCamera,
  fitZoom,
  islandCamera,
  panCamera,
  rectVisible,
  screenToWorld,
  visibleRect,
  worldToScreen,
  zoomCamera,
  zoomLimits,
  type Camera,
} from "../src/world/camera.ts";
import {
  activeCamera,
  closeIsland,
  initialWorldCamera,
  openIsland,
  pan,
  startNavigation,
  UnknownIslandError,
  zoom,
  type Navigation,
} from "../src/world/navigation.ts";
import { islandAtPoint, WORLD_ATLAS } from "../src/world/atlas.ts";

const viewport = { width: 1280, height: 640 };
const worldBounds = boundsOf(WORLD_ATLAS.size);

function near(actual: number, expected: number, epsilon = 1e-6): void {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`);
}

test("a fitted camera shows the whole chart and centres it", () => {
  const camera = fitCamera(worldBounds, viewport);
  near(camera.x, worldBounds.width / 2);
  near(camera.y, worldBounds.height / 2);
  near(camera.zoom, Math.min(viewport.width / worldBounds.width, viewport.height / worldBounds.height));
  const view = visibleRect(camera, viewport);
  assert.ok(view.width >= worldBounds.width - 1e-6);
  assert.ok(view.height >= worldBounds.height - 1e-6);
});

test("screen and world conversions round-trip at any zoom", () => {
  for (const camera of [
    { x: 1600, y: 1000, zoom: 0.32 },
    { x: 520, y: 560, zoom: 2.5 },
    { x: 10, y: 1990, zoom: 1.1 },
  ] satisfies Camera[]) {
    const point = { x: 823.5, y: 1417.25 };
    const screen = worldToScreen(camera, point, viewport);
    const back = screenToWorld(camera, screen, viewport);
    near(back.x, point.x, 1e-9);
    near(back.y, point.y, 1e-9);
  }
});

test("zoom keeps the world point under the finger fixed", () => {
  const camera = fitCamera(worldBounds, viewport);
  const finger = { x: 320, y: 150 };
  const before = screenToWorld(camera, finger, viewport);
  const limits = zoomLimits(worldBounds, viewport);
  const zoomed = zoomCamera(camera, 1.8, finger, worldBounds, viewport, limits);
  const after = screenToWorld(zoomed, finger, viewport);
  near(after.x, before.x, 1e-6);
  near(after.y, before.y, 1e-6);
  assert.ok(zoomed.zoom > camera.zoom);
});

test("zoom clamps to the fit and to the maximum", () => {
  const fit = fitCamera(worldBounds, viewport);
  const limits = zoomLimits(worldBounds, viewport);
  const out = zoomCamera(fit, 0.1, { x: 640, y: 320 }, worldBounds, viewport, limits);
  near(out.zoom, limits.min);
  near(out.x, worldBounds.width / 2, 1e-6);
  near(out.y, worldBounds.height / 2, 1e-6);
  const inside = zoomCamera(fit, 100, { x: 640, y: 320 }, worldBounds, viewport, limits);
  near(inside.zoom, limits.max);
});

test("panning never reveals the void beyond the chart", () => {
  const limits = zoomLimits(worldBounds, viewport);
  const zoomed = clampCamera({ x: 1600, y: 1000, zoom: limits.min * 2.2 }, worldBounds, viewport, limits);
  const farLeft = panCamera(zoomed, 100_000, 100_000, worldBounds, viewport, limits);
  const farRight = panCamera(zoomed, -100_000, -100_000, worldBounds, viewport, limits);
  for (const camera of [farLeft, farRight]) {
    const view = visibleRect(camera, viewport);
    assert.ok(view.x >= worldBounds.x - 1e-6);
    assert.ok(view.y >= worldBounds.y - 1e-6);
    assert.ok(view.x + view.width <= worldBounds.x + worldBounds.width + 1e-6);
    assert.ok(view.y + view.height <= worldBounds.y + worldBounds.height + 1e-6);
  }
});

test("visibility culls only what is really off screen", () => {
  const camera = { x: 5200, y: 5600, zoom: 1 };
  assert.equal(rectVisible(camera, viewport, { x: 4900, y: 5500, width: 100, height: 100 }), true);
  assert.equal(rectVisible(camera, viewport, { x: 27_000, y: 12_000, width: 100, height: 100 }), false);
});

test("opening a shore saves the chart camera and going back restores it exactly", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const panned = pan(start, -120, 40, viewport);
  const zoomed = zoom(panned, 1.4, { x: 400, y: 300 }, viewport);
  const saved = activeCamera(zoomed);
  const opened = openIsland(zoomed, WORLD_ATLAS, "verdant-cay", viewport);
  assert.equal(opened.level, 1);
  assert.equal(opened.islandId, "verdant-cay");
  near(opened.island!.x, WORLD_ATLAS.islands[1]!.map.anchorage.x, 1e-6);
  assert.ok(opened.island!.zoom > opened.limits.min);
  const back = closeIsland(opened, WORLD_ATLAS, viewport);
  assert.equal(back.level, 0);
  assert.deepEqual(back.world, saved, "the chart returns to the exact camera the player left");
  assert.throws(() => openIsland(opened, WORLD_ATLAS, "atlantis", viewport), UnknownIslandError);
});

test("the chart opens on the whole spread, leaning toward home", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const fit = fitZoom(WORLD_ATLAS.size, viewport);
  near(start.world.zoom, fit * 1.3, 1e-6);
  const view = visibleRect(start.world, viewport);
  for (const island of WORLD_ATLAS.islands) {
    assert.ok(
      island.position.x >= view.x && island.position.x <= view.x + view.width &&
      island.position.y >= view.y && island.position.y <= view.y + view.height,
      `${island.id} is on the opening chart`,
    );
  }
  const centre = WORLD_ATLAS.size.width / 2;
  const home = initialWorldCamera(WORLD_ATLAS, viewport, "crown-harbor");
  const away = initialWorldCamera(WORLD_ATLAS, viewport, "glassport");
  assert.ok(home.x < centre, "the home shore leans the camera west");
  assert.ok(away.x > centre, "an eastern shore leans it east");
  assert.ok(start.world.x > 0 && start.world.x < WORLD_ATLAS.size.width);
});

test("an island camera fits the local map and centres the anchorage", () => {
  const verdant = WORLD_ATLAS.islands[1]!;
  const opened = islandCamera(verdant.map, viewport);
  assert.deepEqual(opened.bounds, { x: 0, y: 0, width: verdant.map.size.width, height: verdant.map.size.height });
  assert.ok(opened.camera.x > 0 && opened.camera.x < verdant.map.size.width);
  assert.ok(opened.camera.y > 0 && opened.camera.y < verdant.map.size.height);
  near(opened.camera.zoom, opened.limits.min * 2.2, 1e-6);
});

test("navigation clamps the active level without touching the other one", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const opened: Navigation = openIsland(start, WORLD_ATLAS, "gulls-rest", viewport);
  const chartBefore = opened.world;
  const dragged = pan(opened, 500, 500, viewport);
  assert.deepEqual(dragged.world, chartBefore, "an island drag never moves the parked chart camera");
  const view = visibleRect(dragged.island!, viewport);
  assert.ok(view.x >= -1e-6 && view.y >= -1e-6);
  assert.ok(view.x + view.width <= opened.bounds.width + 1e-6);
});

test("a tap opens only a shore under the finger", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const crown = WORLD_ATLAS.islands[0]!;
  assert.equal(islandAtPoint(WORLD_ATLAS, crown.position)?.id, "crown-harbor");
  const empty = islandAtPoint(WORLD_ATLAS, { x: 40, y: 40 });
  assert.equal(empty, undefined);
  assert.equal(start.level, 0);
});

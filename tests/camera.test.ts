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
  closeWaters,
  initialWorldCamera,
  OPENING_SPAN,
  openIsland,
  openWaters,
  pan,
  startNavigation,
  UnknownIslandError,
  WATERS_EXIT,
  WATERS_INSET,
  WATERS_MARGIN,
  WATERS_ZOOM_RANGE,
  watersCamera,
  watersEntryZoom,
  watersFrame,
  zoom,
  type Navigation,
} from "../src/world/navigation.ts";
import { inWaters, islandAtPoint, islandWaters, WORLD_ATLAS } from "../src/world/atlas.ts";
import { readFileSync } from "node:fs";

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

test("the chart opens on home waters, not the whole sea", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const fit = fitZoom(WORLD_ATLAS.size, viewport);
  near(start.world.zoom, Math.max(viewport.width, viewport.height) / OPENING_SPAN, 1e-9);
  assert.ok(start.world.zoom > fit * 1.5, "the opening view is a part of the sea");
  assert.ok(start.world.zoom <= start.limits.max);
  const view = visibleRect(start.world, viewport);
  const onScreen = WORLD_ATLAS.islands.filter((island) =>
    island.position.x >= view.x && island.position.x <= view.x + view.width &&
    island.position.y >= view.y && island.position.y <= view.y + view.height,
  );
  assert.ok(onScreen.some((island) => island.id === "crown-harbor"), "home is on the opening chart");
  assert.ok(onScreen.length >= 3, "home is seen with its neighbours");
  assert.ok(onScreen.length < WORLD_ATLAS.islands.length, "the rest of the sea lies beyond the edges");

  const centre = WORLD_ATLAS.size.width / 2;
  const home = initialWorldCamera(WORLD_ATLAS, viewport, "crown-harbor");
  const away = initialWorldCamera(WORLD_ATLAS, viewport, "glassport");
  assert.ok(home.x < centre, "the home shore puts the camera west");
  assert.ok(away.x > centre, "an eastern shore puts it east");
  assert.ok(start.world.x > 0 && start.world.x < WORLD_ATLAS.size.width);

  // A letterbox-thin window would zoom past the limit; the limit holds.
  const strip = { width: 10_000, height: 100 };
  near(initialWorldCamera(WORLD_ATLAS, strip, "crown-harbor").zoom, fitZoom(WORLD_ATLAS.size, strip) * 8, 1e-9);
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

test("the waters view frames one island's waters and goes back to the exact chart", () => {
  const crown = WORLD_ATLAS.islands[0]!;
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const zoomed = zoom(pan(start, -80, 30, viewport), 1.3, { x: 500, y: 300 }, viewport);
  const saved = activeCamera(zoomed);
  const opened = openWaters(zoomed, WORLD_ATLAS, "crown-harbor", viewport);
  assert.equal(opened.level, 2);
  assert.equal(opened.watersId, "crown-harbor");
  assert.deepEqual(opened.bounds, watersFrame(crown));
  near(opened.waters!.x, crown.position.x);
  near(opened.waters!.y, crown.position.y);
  near(opened.waters!.zoom, opened.limits.min);
  near(opened.limits.max, opened.limits.min * WATERS_ZOOM_RANGE);
  const view = visibleRect(opened.waters!, viewport);
  const waters = islandWaters(crown);
  assert.ok(view.x <= waters.x - waters.radiusX && view.x + view.width >= waters.x + waters.radiusX, "the whole waters edge is on screen across");
  assert.ok(view.y <= waters.y - waters.radiusY && view.y + view.height >= waters.y + waters.radiusY, "and down");
  const foot = (waters.y + waters.radiusY - opened.waters!.y) * opened.waters!.zoom + viewport.height / 2;
  assert.ok(foot <= viewport.height - WATERS_INSET, "and clear of the log and the bars at the foot of the screen");
  assert.ok(opened.waters!.zoom > start.world.zoom, "the waters are closer than the opening chart");
  assert.ok(opened.waters!.zoom <= start.limits.max, "and within the chart's own zoom, so the art holds up");

  const whole = pan(opened, 400, -300, viewport);
  near(whole.waters!.x, crown.position.x, 1e-6);
  near(whole.waters!.y, crown.position.y, 1e-6); // At the fit the waters stay centred.
  const dragged = pan(zoom(opened, 3, { x: 640, y: 320 }, viewport), 4000, -3000, viewport);
  assert.deepEqual(dragged.world, saved, "a drag in the waters never moves the parked chart");
  const inside = visibleRect(dragged.waters!, viewport);
  const frame = opened.bounds;
  assert.ok(inside.x >= frame.x - 1e-6 && inside.x + inside.width <= frame.x + frame.width + 1e-6, "zoomed in, the waters camera keeps to its frame");
  assert.ok(inside.y >= frame.y - 1e-6 && inside.y + inside.height <= frame.y + frame.height + 1e-6);

  const back = closeWaters(dragged, WORLD_ATLAS, viewport);
  assert.equal(back.level, 0);
  assert.equal(back.watersId, null);
  assert.deepEqual(back.world, saved, "the chart returns to the exact camera the player left");
  assert.throws(() => openWaters(start, WORLD_ATLAS, "atlantis", viewport), UnknownIslandError);
});

test("a shore opened from the waters goes back to the waters, and from there to the chart", () => {
  const start = startNavigation(WORLD_ATLAS, viewport, "crown-harbor");
  const inWatersNav = pan(openWaters(start, WORLD_ATLAS, "crown-harbor", viewport), 120, 60, viewport);
  const ashore = openIsland(inWatersNav, WORLD_ATLAS, "crown-harbor", viewport);
  assert.equal(ashore.level, 1);
  assert.equal(ashore.watersId, "crown-harbor", "the waters stay open under the shore");
  const aboard = closeIsland(ashore, WORLD_ATLAS, viewport);
  assert.equal(aboard.level, 2, "Return to sea from the waters goes back to the waters");
  assert.deepEqual(aboard.waters, inWatersNav.waters, "at the exact waters camera");
  assert.deepEqual(aboard.bounds, inWatersNav.bounds);
  const chart = closeWaters(aboard, WORLD_ATLAS, viewport);
  assert.equal(chart.level, 0);
  assert.deepEqual(chart.world, start.world);

  const fromChart = closeIsland(openIsland(start, WORLD_ATLAS, "verdant-cay", viewport), WORLD_ATLAS, viewport);
  assert.equal(fromChart.level, 0, "a shore opened from the chart still goes back to the chart");
});

test("zooming hands the chart to an island's waters and back on any screen", () => {
  for (const screen of [viewport, { width: 2244, height: 1008 }, { width: 800, height: 1280 }]) {
    const chartFit = fitZoom(WORLD_ATLAS.size, screen);
    for (const island of WORLD_ATLAS.islands) {
      const opened = watersCamera(island, screen);
      const entry = watersEntryZoom(WORLD_ATLAS, island, screen);
      assert.ok(entry <= chartFit * 8 + 1e-12, `${island.id}: the chart can zoom in far enough to reach its waters on ${screen.width}x${screen.height}`);
      assert.ok(entry <= opened.camera.zoom + 1e-12);
      assert.ok(opened.camera.zoom * WATERS_EXIT >= chartFit, `${island.id}: zooming out of its waters lands on the chart`);
      assert.ok(opened.camera.zoom * WATERS_EXIT < entry, `${island.id}: leaving needs a zoom below the one that entered, so the views never flap`);
      assert.ok(inWaters(island, { x: opened.camera.x, y: opened.camera.y }), `${island.id}: the waters view opens over its waters`);
    }
  }
});

test("the chart script frames the waters with the reference's numbers", () => {
  const luau = readFileSync(new URL("../app/world.luau", import.meta.url), "utf8");
  assert.match(luau, new RegExp(`local WATERS_MARGIN=${WATERS_MARGIN}\\b`));
  assert.match(luau, new RegExp(`local WATERS_INSET=${WATERS_INSET}\\b`));
  assert.match(luau, new RegExp(`local WATERS_ZOOM_RANGE=${WATERS_ZOOM_RANGE}\\b`));
  assert.match(luau, new RegExp(`local WATERS_EXIT=${WATERS_EXIT}\\b`));
});

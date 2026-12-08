import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  coastRadiusAt,
  findIsland,
  islandAtPoint,
  islandContainsPoint,
  islandHitRadius,
  projectAtlas,
  regionAt,
  siteAt,
  WORLD_ATLAS,
  type AtlasWorldFacts,
} from "../src/world/atlas.ts";
import { atlasFactsFromWorld } from "../src/world/atlas-facts.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";

const facts: AtlasWorldFacts = {
  settlementIds: ["cinder-key", "crown-harbor", "glassport", "verdant-cay"],
  playerLocationId: "crown-harbor",
  playerDestinationId: null,
};

test("the atlas is a deliberately large world", () => {
  assert.equal(WORLD_ATLAS.version, 1);
  assert.ok(WORLD_ATLAS.size.width >= 30_000, "the world is many phone screens wide");
  assert.ok(WORLD_ATLAS.size.height >= 18_000);
  assert.equal(WORLD_ATLAS.islands.length, 6);

  const ids = WORLD_ATLAS.islands.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length, "island ids are unique");
  assert.equal(ids[0], "crown-harbor", "index 1 is Crown Harbor for the clients");
  assert.equal(ids[3], "glassport", "index 4 is Glassport for the clients");
});

test("islands do not overlap, and neighbouring shores stay a passage apart", () => {
  const islands = WORLD_ATLAS.islands;
  for (const island of islands) {
    const radius = islandHitRadius(island);
    assert.ok(island.position.x - radius.x > 0, `${island.id} stays inside the west edge`);
    assert.ok(island.position.x + radius.x < WORLD_ATLAS.size.width, `${island.id} stays inside the east edge`);
    assert.ok(island.position.y - radius.y > 0, `${island.id} stays inside the north edge`);
    assert.ok(island.position.y + radius.y < WORLD_ATLAS.size.height, `${island.id} stays inside the south edge`);
  }
  for (let left = 0; left < islands.length; left += 1) {
    for (let right = left + 1; right < islands.length; right += 1) {
      const first = islands[left]!;
      const second = islands[right]!;
      const distance = Math.hypot(first.position.x - second.position.x, first.position.y - second.position.y);
      const a = islandHitRadius(first);
      const b = islandHitRadius(second);
      // Ellipses need the conservative sum of their long axes.
      const clearance = Math.max(a.x, a.y) + Math.max(b.x, b.y);
      assert.ok(distance > clearance * 1.05, `${first.id} and ${second.id} need open water between them (${distance.toFixed(0)} vs ${clearance.toFixed(0)})`);
      assert.ok(distance >= 8_000, `${first.id} and ${second.id} are spread across the chart`);
    }
  }
});

test("most shores are unsettled, and an unsettled shore never has a settlement site", () => {
  const wild = WORLD_ATLAS.islands.filter((island) => !island.settled);
  assert.ok(wild.length >= 2, "exploration needs shores without a port");
  for (const island of WORLD_ATLAS.islands) {
    const sites = island.map.sites.filter((site) => site.kind === "settlement");
    assert.equal(sites.length, island.settlementIds.length);
    if (island.settled) {
      assert.equal(island.kind, "port");
      assert.equal(sites.length, 1, `${island.id} is one town on a wide shore, not a city island`);
      assert.ok(sites[0]!.id.startsWith(island.settlementIds[0]!), `${sites[0]!.id} names its settlement`);
    } else {
      assert.equal(island.kind, "wild");
      assert.equal(sites.length, 0);
      assert.equal(island.art, null, "a wild shore has no harbour art yet");
    }
  }
});

test("sites and terrain sit on land, inside the drawn coastline", () => {
  for (const island of WORLD_ATLAS.islands) {
    const map = island.map;
    const centre = { x: map.size.width / 2, y: map.size.height / 2 };
    for (const site of map.sites) {
      const dx = site.x - centre.x;
      const dy = site.y - centre.y;
      const shore = coastRadiusAt(map, Math.atan2(dy, dx));
      const distance = Math.hypot(dx, dy) + site.radius * 0.5;
      assert.ok(distance < shore * 0.96, `${site.id} must leave shoreline between it and the sea`);
    }
    for (const terrain of map.terrain) {
      const dx = terrain.x - centre.x;
      const dy = terrain.y - centre.y;
      const shore = coastRadiusAt(map, Math.atan2(dy, dx));
      assert.ok(Math.hypot(dx, dy) + terrain.radius * 0.5 < shore, `${island.id} ${terrain.kind} stays on land`);
    }
    for (const point of [map.anchorage, map.landing]) {
      assert.ok(point.x > 0 && point.x < map.size.width && point.y > 0 && point.y < map.size.height);
    }
    assert.ok(island.map.coast.length >= 16, "a coastline needs enough samples to read as an island");
    assert.ok(island.map.size.width >= 12_000 && island.map.size.height >= 8_000, `${island.id} has a map of its own, not a zoomed chart drawing`);
    assert.ok(island.map.sites.length >= 5, `${island.id} has something to explore across a large shore`);
    assert.ok(island.map.terrain.length >= 6, `${island.id} is varied enough to pan across`);
    assert.ok(island.width >= 4_000 && island.width <= 9_000);
  }
});

test("the projection places every settlement once and follows the commander", () => {
  const projection = projectAtlas(facts);
  assert.deepEqual(projection.unplacedSettlementIds, []);
  assert.equal(Object.keys(projection.settlements).length, 4);
  const crown = projection.settlements["crown-harbor"]!;
  assert.equal(crown.islandId, "crown-harbor");
  assert.equal(projection.settlements["glassport"]!.islandId, "glassport");
  assert.deepEqual(projection.player, { islandId: "crown-harbor", siteId: crown.siteId, x: crown.x, y: crown.y });

  const atSea = projectAtlas({ ...facts, playerLocationId: null });
  assert.equal(atSea.player, null);

  const underWay = projectAtlas({ ...facts, playerLocationId: null, playerDestinationId: "verdant-cay" });
  assert.equal(underWay.player?.islandId, "verdant-cay");

  const missing = projectAtlas({ ...facts, settlementIds: [...facts.settlementIds, "nowhere"] });
  assert.deepEqual(missing.unplacedSettlementIds, ["nowhere"]);
});

test("the prototype world has a shore for every settlement", () => {
  const world = createPrototypeWorld(1847);
  const projection = projectAtlas(atlasFactsFromWorld(world));
  assert.deepEqual(projection.unplacedSettlementIds, []);
  assert.equal(projection.player?.islandId, "crown-harbor");
});

test("a chart tap finds the silhouette it was aimed at", () => {
  const crown = findIsland(WORLD_ATLAS, "crown-harbor")!;
  assert.equal(islandAtPoint(WORLD_ATLAS, crown.position)?.id, "crown-harbor");
  const nearEdge = { x: crown.position.x + islandHitRadius(crown).x * 0.9, y: crown.position.y };
  assert.equal(islandContainsPoint(crown, nearEdge), true);
  assert.equal(islandAtPoint(WORLD_ATLAS, { x: 5, y: 5 }), undefined, "open sea is not a shore");
});

test("regions describe the water, not a panel", () => {
  assert.equal(regionAt(WORLD_ATLAS, { x: 24000, y: 4200 }).id, "northern-shoals");
  assert.equal(regionAt(WORLD_ATLAS, { x: 7600, y: 14800 }).id, "ember-reach");
  assert.equal(regionAt(WORLD_ATLAS, { x: 18000, y: 9000 }).id, "sunward-isles");
});

test("an island map resolves a tap to one of its sites", () => {
  const verdant = findIsland(WORLD_ATLAS, "verdant-cay")!;
  const town = verdant.map.sites.find((site) => site.kind === "settlement")!;
  assert.equal(siteAt(verdant.map, { x: town.x, y: town.y })?.id, town.id);
  assert.equal(siteAt(verdant.map, { x: 5, y: 5 }), undefined, "the sea is not a site");
});

function chartScript(): string {
  return readFileSync(new URL("../app/world.luau", import.meta.url), "utf8");
}

function close(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} is not within 0.01 of ${expected}`);
}

test("the Rive chart carries the same island table as the atlas", () => {
  const pattern = /\{ id="([^"]+)", name="([^"]*)", x=([\d.]+), y=([\d.]+), w=([\d.]+), art=(\d+), settled=(true|false), ax=([\d.]+), ay=([\d.]+), lx=([\d.]+), ly=([\d.]+) \}/g;
  const parsed = [...chartScript().matchAll(pattern)].map((match) => ({
    id: match[1]!,
    name: match[2]!,
    x: Number(match[3]),
    y: Number(match[4]),
    w: Number(match[5]),
    art: Number(match[6]),
    settled: match[7] === "true",
    ax: Number(match[8]),
    ay: Number(match[9]),
    lx: Number(match[10]),
    ly: Number(match[11]),
  }));
  assert.equal(parsed.length, WORLD_ATLAS.islands.length, "every charted island appears in the Luau table");
  for (const [index, island] of WORLD_ATLAS.islands.entries()) {
    const client = parsed[index]!;
    assert.equal(client.id, island.id);
    assert.equal(client.name, island.name);
    assert.equal(client.x, island.position.x);
    assert.equal(client.y, island.position.y);
    assert.equal(client.w, island.width);
    assert.equal(client.settled, island.settled);
    assert.equal(client.ax, island.map.anchorage.x);
    assert.equal(client.ay, island.map.anchorage.y);
    assert.equal(client.lx, island.map.landing.x);
    assert.equal(client.ly, island.map.landing.y);
  }
  assert.match(chartScript(), new RegExp(`WORLD_W, WORLD_H = ${WORLD_ATLAS.size.width}\\.0, ${WORLD_ATLAS.size.height}\\.0`));
  assert.match(chartScript(), new RegExp(`MAP_W, MAP_H = ${WORLD_ATLAS.islands[0]!.map.size.width}\\.0, ${WORLD_ATLAS.islands[0]!.map.size.height}\\.0`));
});

test("the Rive chart carries the same coastline, landmarks and terrain", () => {
  const luau = chartScript();
  const coastBlock = luau.slice(luau.indexOf("local coasts:"), luau.indexOf("local landmarks:"));
  const coasts = [...coastBlock.matchAll(/\{ ([\d., ]+) \}/g)].map((match) => match[1]!.split(",").map((value) => Number(value.trim())));
  assert.equal(coasts.length, WORLD_ATLAS.islands.length, "one coastline per island");
  for (const [index, island] of WORLD_ATLAS.islands.entries()) {
    assert.deepEqual(coasts[index], island.map.coast, `${island.id} coastline matches the atlas`);
  }

  const landmarkPattern = /\{ island=(\d+), name="([^"]*)", kind="([a-z]+)", x=([\d.]+), y=([\d.]+), r=([\d.]+) \}/g;
  const landmarks = [...luau.matchAll(landmarkPattern)].map((match) => ({
    island: Number(match[1]),
    name: match[2]!,
    kind: match[3]!,
    x: Number(match[4]),
    y: Number(match[5]),
    r: Number(match[6]),
  }));
  const expectedSites = WORLD_ATLAS.islands.flatMap((island, index) =>
    island.map.sites.map((site) => ({ ...site, island: index + 1 })),
  );
  assert.equal(landmarks.length, expectedSites.length, "every landmark is in the chart table");
  for (const [index, site] of expectedSites.entries()) {
    const client = landmarks[index]!;
    assert.equal(client.island, site.island);
    assert.equal(client.name, site.name);
    assert.equal(client.kind, site.kind);
    close(client.x, site.x, `${site.name} x`);
    close(client.y, site.y, `${site.name} y`);
    close(client.r, site.radius, `${site.name} radius`);
  }

  const terrainPattern = /\{ island=(\d+), kind="([a-z]+)", x=([\d.]+), y=([\d.]+), r=([\d.]+) \}/g;
  const terrain = [...luau.matchAll(terrainPattern)].map((match) => ({
    island: Number(match[1]),
    kind: match[2]!,
    x: Number(match[3]),
    y: Number(match[4]),
    r: Number(match[5]),
  }));
  const expectedTerrain = WORLD_ATLAS.islands.flatMap((island, index) =>
    island.map.terrain.map((patch) => ({ ...patch, island: index + 1 })),
  );
  assert.equal(terrain.length, expectedTerrain.length, "every terrain patch is in the chart table");
  for (const [index, patch] of expectedTerrain.entries()) {
    const client = terrain[index]!;
    assert.equal(client.island, patch.island);
    assert.equal(client.kind, patch.kind);
    close(client.x, patch.x, `${patch.kind} x`);
    close(client.y, patch.y, `${patch.kind} y`);
    close(client.r, patch.radius, `${patch.kind} radius`);
  }
});

test("the Rive view model exposes the camera and the region chip reads it", () => {
  const scene = readFileSync(new URL("../app/scene.rml", import.meta.url), "utf8");
  for (const property of ["regionText", "viewLevel", "cameraX", "cameraY", "cameraZoom"]) {
    assert.match(scene, new RegExp(`name="${property}" id="10:\\d+"`), `${property} is a view model property`);
  }
  assert.match(scene, /<TextValueRun text="THE SUNWARD ISLES" styleId="10:303"><DataBindContext sourcePathIds="10:100-10:160" propertyKey="268"\/>/);
});

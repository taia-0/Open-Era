import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  chartDock,
  chartRoads,
  coastRadiusAt,
  findIsland,
  inShoal,
  inWaters,
  islandWaters,
  LANE_RATE,
  LIVE_RATE,
  passageSeconds,
  RING_STEP,
  islandAtPoint,
  islandContainsPoint,
  islandHitRadius,
  laneControlPoints,
  laneCurve,
  projectAtlas,
  regionAt,
  SAILING_RING,
  seaRoute,
  siteAt,
  watersAt,
  watersPath,
  WATERS_SCALE,
  WORLD_ATLAS,
  type AtlasWorldFacts,
} from "../src/world/atlas.ts";
import { atlasFactsFromWorld } from "../src/world/atlas-facts.ts";
import { chartSource } from "./chart-source.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";

const facts: AtlasWorldFacts = {
  settlementIds: ["cinder-key", "crown-harbor", "glassport", "verdant-cay"],
  playerLocationId: "crown-harbor",
  playerDestinationId: null,
};

test("the atlas is one sea at Tier 1: fourteen islands, nine of them ports", () => {
  assert.equal(WORLD_ATLAS.version, 2);
  assert.ok(WORLD_ATLAS.size.width >= 60_000, "the sea is many phone screens wide");
  assert.ok(WORLD_ATLAS.size.height >= 36_000);
  assert.equal(WORLD_ATLAS.islands.length, 14);
  assert.equal(WORLD_ATLAS.islands.filter((island) => island.kind === "port").length, 9);

  const ids = WORLD_ATLAS.islands.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length, "island ids are unique");
  // New shores are appended: the first six keep the indices their art is registered under.
  assert.deepEqual(ids.slice(0, 6), ["crown-harbor", "verdant-cay", "cinder-key", "glassport", "gulls-rest", "brinewatch"]);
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

test("the projection carries the sea, and says which charted ports the world has", () => {
  const projection = projectAtlas(facts);
  assert.equal(projection.version, 2);
  assert.equal(projection.lanes.length, WORLD_ATLAS.lanes.length);
  assert.equal(projection.shoals.length, WORLD_ATLAS.shoals.length);
  assert.equal(projection.deeps.length, WORLD_ATLAS.deeps.length);
  const inWorld = Object.fromEntries(projection.islands.map((island) => [island.id, island.inWorld]));
  assert.equal(inWorld["crown-harbor"], true);
  assert.equal(inWorld["lanternfall"], false, "a Tier 1 port the world has not seeded is charted, not bookable");
  assert.equal(inWorld["gulls-rest"], false, "a wild shore has no settlement in any world");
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
  assert.equal(regionAt(WORLD_ATLAS, findIsland(WORLD_ATLAS, "cinder-key")!.position).id, "ember-reach");
  assert.equal(regionAt(WORLD_ATLAS, findIsland(WORLD_ATLAS, "fernholm")!.position).id, "crown-waters");
  assert.equal(regionAt(WORLD_ATLAS, { x: 49000, y: 5000 }).id, "sunward-isles", "open water no region names falls back to the sea");

  const [sea, ...named] = WORLD_ATLAS.regions;
  assert.deepEqual(sea!.bounds, { x: 0, y: 0, ...WORLD_ATLAS.size }, "the first region is the whole sea");
  assert.equal(sea!.label, null);
  for (const region of named) {
    const { x, y, width, height } = region.bounds;
    assert.ok(region.label, `${region.id} is lettered on the sea`);
    assert.ok(region.label!.x > x && region.label!.x < x + width && region.label!.y > y && region.label!.y < y + height, `${region.id} is lettered inside its own water`);
  }
});

const ports = WORLD_ATLAS.islands.filter((island) => island.kind === "port");

test("trade lanes join ports, and every port to every other", () => {
  const laneIds = WORLD_ATLAS.lanes.map((lane) => lane.id);
  assert.equal(new Set(laneIds).size, laneIds.length, "lane ids are unique");
  for (const lane of WORLD_ATLAS.lanes) {
    for (const end of [lane.from, lane.to]) {
      assert.equal(findIsland(WORLD_ATLAS, end)?.kind, "port", `${lane.id} ends at a port, not ${end}`);
    }
    assert.notEqual(lane.from, lane.to);
  }
  assert.ok(WORLD_ATLAS.lanes.filter((lane) => lane.kind === "trunk").length >= 4, "the sea has main arteries");
  for (const port of ports) {
    assert.ok(WORLD_ATLAS.lanes.some((lane) => lane.from === port.id || lane.to === port.id), `${port.id} has a lane`);
    for (const other of ports) {
      if (other.id !== port.id) assert.ok(seaRoute(WORLD_ATLAS, port.id, other.id), `${port.id} reaches ${other.id} by the lanes`);
    }
  }
});

test("a lane keeps clear of every shore and shoal on the curve a ship follows", () => {
  for (const lane of WORLD_ATLAS.lanes) {
    for (const point of laneCurve(WORLD_ATLAS, lane)) {
      assert.ok(point.x > 0 && point.y > 0 && point.x < WORLD_ATLAS.size.width && point.y < WORLD_ATLAS.size.height, `${lane.id} stays on the chart`);
      assert.equal(inShoal(WORLD_ATLAS, point), false, `${lane.id} runs aground at ${Math.round(point.x)},${Math.round(point.y)}`);
      const shore = WORLD_ATLAS.islands.find((island) => islandContainsPoint(island, point, 1.08));
      assert.equal(shore, undefined, `${lane.id} crosses ${shore?.id} at ${Math.round(point.x)},${Math.round(point.y)}`);
    }
  }
});

test("a passage keeps to the lanes: Glassport is reached round the Northern Shoals", () => {
  const crown = findIsland(WORLD_ATLAS, "crown-harbor")!;
  const glassport = findIsland(WORLD_ATLAS, "glassport")!;
  const route = seaRoute(WORLD_ATLAS, "crown-harbor", "glassport")!;
  assert.deepEqual(route.legs.map((leg) => leg.laneId), ["crown-run", "glass-strait"], "by Lanternfall and the Glass Strait");
  assert.deepEqual(
    route.stages.map((stage) => (stage.kind === "lane" ? stage.laneId : `waters:${stage.islandId}`)),
    ["waters:crown-harbor", "crown-run", "waters:lanternfall", "glass-strait", "waters:glassport"],
    "out of home waters, through Lanternfall's, into Glassport's",
  );
  assert.ok(Math.abs(route.laneLength + route.watersLength - route.length) < 1e-6, "every stretch is either lane or waters");
  const minutes = passageSeconds(route) / 60;
  assert.ok(minutes > 40 && minutes < 60, `Crown Harbor to Glassport takes most of an hour on the lane clock, not ${minutes.toFixed(1)} minutes`);
  assert.ok(route.watersLength / LIVE_RATE < 120, "the waters on the way take a couple of minutes at most");
  for (const stage of route.stages) {
    if (stage.kind !== "lane") continue;
    assert.ok(stage.points.every((point) => watersAt(WORLD_ATLAS, point) === undefined || [route.from, route.to, "lanternfall"].includes(watersAt(WORLD_ATLAS, point)!.id)));
  }
  assert.deepEqual(route.points[0], chartDock(crown));
  assert.deepEqual(route.points.at(-1), chartDock(glassport));
  assert.ok(route.points.every((point) => !inShoal(WORLD_ATLAS, point)));
  const straight = Math.hypot(glassport.position.x - crown.position.x, glassport.position.y - crown.position.y);
  assert.ok(route.length > straight, "the lanes are longer than the crow flies");

  const back = seaRoute(WORLD_ATLAS, "glassport", "crown-harbor")!;
  assert.deepEqual(back.legs, [{ laneId: "glass-strait", reversed: true }, { laneId: "crown-run", reversed: true }]);
  assert.ok(Math.abs(back.length - route.length) < 1e-6, "a passage is as long both ways");
  assert.equal(seaRoute(WORLD_ATLAS, "crown-harbor", "crown-harbor"), undefined);
  assert.equal(seaRoute(WORLD_ATLAS, "crown-harbor", "fernholm"), undefined, "no lane runs to a wild shore");
});

test("island waters reach well past the shore, and no two touch", () => {
  assert.equal(WATERS_SCALE, 1.6);
  for (const island of WORLD_ATLAS.islands) {
    const waters = islandWaters(island);
    const hit = islandHitRadius(island);
    assert.ok(waters.radiusX > hit.x * 1.5 && waters.radiusY > hit.y * 1.5, `${island.id} has waters around it`);
    assert.ok(waters.x - waters.radiusX > 0 && waters.x + waters.radiusX < WORLD_ATLAS.size.width, `${island.id} waters stay on the chart`);
    assert.ok(waters.y - waters.radiusY > 0 && waters.y + waters.radiusY < WORLD_ATLAS.size.height);
    for (const other of WORLD_ATLAS.islands) {
      if (other.id === island.id) continue;
      for (let degrees = 0; degrees < 360; degrees += 3) {
        const angle = (degrees * Math.PI) / 180;
        const edge = { x: waters.x + Math.cos(angle) * waters.radiusX, y: waters.y + Math.sin(angle) * waters.radiusY };
        assert.equal(inWaters(other, edge), false, `${island.id} and ${other.id} waters touch`);
      }
    }
  }
  assert.equal(watersAt(WORLD_ATLAS, chartDock(findIsland(WORLD_ATLAS, "verdant-cay")!))?.id, "verdant-cay");
  assert.equal(watersAt(WORLD_ATLAS, { x: 30000, y: 15000 }), undefined, "the open sea between islands is nobody's waters");
});

test("a lane runs gate to gate, entering no waters but its own two ends", () => {
  for (const lane of WORLD_ATLAS.lanes) {
    assert.ok(lane.waypoints.length >= 1, `${lane.id} has a waypoint to face its gates`);
    const points = laneControlPoints(WORLD_ATLAS, lane);
    const ends = [findIsland(WORLD_ATLAS, lane.from)!, findIsland(WORLD_ATLAS, lane.to)!];
    for (const [gate, island] of [[points[0]!, ends[0]!], [points.at(-1)!, ends[1]!]] as const) {
      assert.equal(inWaters(island, gate, 1.0001), true, `${lane.id} gate lies on ${island.id}'s waters edge`);
      assert.equal(inWaters(island, gate, 0.9999), false);
    }
    for (const point of laneCurve(WORLD_ATLAS, lane)) {
      const other = WORLD_ATLAS.islands.find((island) => !ends.includes(island) && inWaters(island, point));
      assert.equal(other, undefined, `${lane.id} crosses ${other?.id}'s waters, where it could be caught`);
    }
  }
});

test("inside its waters a ship sails the ring, clear of the shore and the shoals", () => {
  for (const port of ports) {
    const dock = chartDock(port);
    const gates = WORLD_ATLAS.lanes.flatMap((lane) => {
      const points = laneControlPoints(WORLD_ATLAS, lane);
      return lane.from === port.id ? [points[0]!] : lane.to === port.id ? [points.at(-1)!] : [];
    });
    for (const from of [dock, ...gates]) {
      for (const to of [dock, ...gates]) {
        if (from === to) continue;
        const path = watersPath(port, from, to);
        assert.deepEqual(path[0], from);
        assert.deepEqual(path.at(-1), to);
        // The channel out of the harbour runs from the dock to the mouth; past it, open water.
        const open = path.slice(from === dock ? 2 : 1, to === dock ? -2 : -1);
        for (const point of open) {
          assert.equal(inWaters(port, point), true, `${port.id} path stays in its waters`);
          assert.equal(inShoal(WORLD_ATLAS, point), false, `${port.id} path keeps off the shoals`);
          const shore = WORLD_ATLAS.islands.find((island) => islandContainsPoint(island, point, 1.08));
          assert.equal(shore, undefined, `${port.id} path runs onto ${shore?.id}`);
        }
      }
    }
  }
  assert.ok(SAILING_RING.x * 1 > 0.55 * 1.08 && SAILING_RING.y > 0.4 * 1.08, "the ring clears the hit shape");
  assert.ok(SAILING_RING.x < 0.55 * WATERS_SCALE && SAILING_RING.y < 0.4 * WATERS_SCALE, "the ring lies inside the waters");
});

test("shoals and deeps lie on the sea, and a shoal is never under a shore", () => {
  for (const water of [...WORLD_ATLAS.shoals, ...WORLD_ATLAS.deeps]) {
    assert.ok(water.x - water.radiusX > -2000 && water.x + water.radiusX < WORLD_ATLAS.size.width + 2000);
    assert.ok(water.y > 0 && water.y < WORLD_ATLAS.size.height);
  }
  for (const island of WORLD_ATLAS.islands) {
    if (island.id === "wreckers-teeth") continue; // the reef is the point of it
    assert.equal(inShoal(WORLD_ATLAS, island.position), false, `${island.id} is not drawn under a shoal`);
  }
  assert.equal(inShoal(WORLD_ATLAS, findIsland(WORLD_ATLAS, "wreckers-teeth")!.position), true);
});

test("an island map resolves a tap to one of its sites", () => {
  const verdant = findIsland(WORLD_ATLAS, "verdant-cay")!;
  const town = verdant.map.sites.find((site) => site.kind === "settlement")!;
  assert.equal(siteAt(verdant.map, { x: town.x, y: town.y })?.id, town.id);
  assert.equal(siteAt(verdant.map, { x: 5, y: 5 }), undefined, "the sea is not a site");
});

/** The chart script, `app/world.luau`, on its own. */
function chartScript(): string {
  return readFileSync(new URL("../app/world.luau", import.meta.url), "utf8");
}

/** The generated module of atlas data the chart script requires. */
function chartData(): string {
  return readFileSync(new URL("../app/atlas.luau", import.meta.url), "utf8");
}

test("the chart's atlas module is exactly what the emitter writes", async () => {
  const { CHART_MODULE } = await import("../scripts/emit-chart-tables.ts");
  assert.equal(chartData(), CHART_MODULE, "run: node --experimental-strip-types scripts/emit-chart-tables.ts --write");
  assert.match(chartScript(), /^local Atlas = require\('atlas'\)$/m, "the chart script requires the module");
  const scene = readFileSync(new URL("../app/scene.rml", import.meta.url), "utf8");
  const module = scene.indexOf('<ScriptAsset name="atlas" file="atlas.luau" isModule="true"');
  assert.ok(module >= 0, "the scene declares the module");
  assert.ok(module < scene.indexOf('<ScriptAsset name="world" file="world.luau"'), "above the script that requires it, or require fails at run time");
});

test("every module the chart requires is declared above the script that requires it", () => {
  // --verify type-checks a require it cannot resolve at run time, and the
  // script then does nothing at all; only the scene order decides it.
  const scene = readFileSync(new URL("../app/scene.rml", import.meta.url), "utf8");
  const assets = [...scene.matchAll(/<ScriptAsset name="(\w+)"(?: folderPath="(\w+)")? file="([\w/]+\.luau)"/g)].map((match) => ({
    name: match[2] ? `${match[2]}/${match[1]}` : match[1]!,
    file: match[3]!,
    at: match.index!,
  }));
  assert.ok(assets.some((asset) => asset.file === "chart/camera.luau"), "the scene declares the chart's modules");
  for (const asset of assets) {
    const source = readFileSync(new URL(`../app/${asset.file}`, import.meta.url), "utf8");
    for (const [, required] of source.matchAll(/require\('([\w/]+)'\)/g)) {
      const module = assets.find((entry) => entry.name === required);
      assert.ok(module, `${asset.file} requires '${required}', which the scene does not declare`);
      assert.ok(module.at < asset.at, `'${required}' must be declared above ${asset.file}`);
    }
  }
});

function close(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} is not within 0.01 of ${expected}`);
}

test("the Rive chart carries the same island table as the atlas", () => {
  const pattern = /\{ id="([^"]+)", name="([^"]*)", x=([\d.]+), y=([\d.]+), w=([\d.]+), art=(\d+), settled=(true|false), biome="([a-z]+)", ax=([\d.]+), ay=([\d.]+), lx=([\d.]+), ly=([\d.]+) \}/g;
  const parsed = [...chartData().matchAll(pattern)].map((match) => ({
    id: match[1]!,
    name: match[2]!,
    x: Number(match[3]),
    y: Number(match[4]),
    w: Number(match[5]),
    art: Number(match[6]),
    settled: match[7] === "true",
    biome: match[8]!,
    ax: Number(match[9]),
    ay: Number(match[10]),
    lx: Number(match[11]),
    ly: Number(match[12]),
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
    assert.equal(client.biome, island.biome);
    assert.equal(client.ax, island.map.anchorage.x);
    assert.equal(client.ay, island.map.anchorage.y);
    assert.equal(client.lx, island.map.landing.x);
    assert.equal(client.ly, island.map.landing.y);
  }
  assert.match(chartData(), new RegExp(`WORLD_W, WORLD_H = ${WORLD_ATLAS.size.width}\\.0, ${WORLD_ATLAS.size.height}\\.0`));
  assert.match(chartData(), new RegExp(`MAP_W, MAP_H = ${WORLD_ATLAS.islands[0]!.map.size.width}\\.0, ${WORLD_ATLAS.islands[0]!.map.size.height}\\.0`));
});

test("the Rive chart carries the same coastline, landmarks and terrain", () => {
  const luau = chartData();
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

test("the Rive chart carries the same waters, lanes and passages", () => {
  const luau = chartSource();
  const data = chartData();
  const block = (from: string, to: string) => data.slice(data.indexOf(from), data.indexOf(to, data.indexOf(from)));

  const regions = [...block("local regions:", "local shoals:").matchAll(/\{ name="([^"]+)", x=(\d+), y=(\d+), w=(\d+), h=(\d+), lx=(-?\d+), ly=(-?\d+) \}/g)];
  assert.equal(regions.length, WORLD_ATLAS.regions.length);
  for (const [index, region] of WORLD_ATLAS.regions.entries()) {
    const [, name, x, y, w, h, lx, ly] = regions[index]!.map((value, at) => (at === 1 ? value : Number(value))) as [string, string, number, number, number, number, number, number];
    assert.equal(name, region.name);
    assert.deepEqual({ x, y, width: w, height: h }, region.bounds);
    assert.deepEqual({ x: lx, y: ly }, region.label ?? { x: -1, y: -1 });
  }

  const waters = (from: string, to: string) =>
    [...block(from, to).matchAll(/\{ x=(\d+), y=(\d+), rx=(\d+), ry=(\d+) \}/g)].map((match) => ({
      x: Number(match[1]), y: Number(match[2]), radiusX: Number(match[3]), radiusY: Number(match[4]),
    }));
  assert.deepEqual(waters("local shoals:", "local deeps:"), WORLD_ATLAS.shoals);
  assert.deepEqual(waters("local deeps:", "local lanes:"), WORLD_ATLAS.deeps);

  const index = (id: string) => WORLD_ATLAS.islands.findIndex((island) => island.id === id) + 1;
  const lanes = [...block("local lanes:", "local routes:").matchAll(/\{ name="([^"]+)", trunk=(true|false), from=(\d+), to=(\d+), pts=\{ ([\d., ]+) \} \}/g)];
  assert.equal(lanes.length, WORLD_ATLAS.lanes.length);
  for (const [at, lane] of WORLD_ATLAS.lanes.entries()) {
    const match = lanes[at]!;
    assert.equal(match[1], lane.name);
    assert.equal(match[2] === "true", lane.kind === "trunk");
    assert.equal(Number(match[3]), index(lane.from));
    assert.equal(Number(match[4]), index(lane.to));
    const flat = match[5]!.split(",").map((value) => Number(value.trim()));
    const expected = laneControlPoints(WORLD_ATLAS, lane).flatMap((point) => [point.x, point.y]);
    assert.equal(flat.length, expected.length);
    flat.forEach((value, k) => close(value, expected[k]!, `${lane.id} point ${k}`));
  }

  const routes = new Map(
    [...block("local routes:", "return {").matchAll(/\[(\d+)\]=\{ ([-\d, ]+) \}/g)].map((match) => [
      Number(match[1]),
      match[2]!.split(",").map((value) => Number(value.trim())),
    ]),
  );
  let pairs = 0;
  for (const from of ports) {
    for (const to of ports) {
      if (index(from.id) >= index(to.id)) continue;
      pairs += 1;
      const route = seaRoute(WORLD_ATLAS, from.id, to.id)!;
      const expected = route.legs.map((leg) => {
        const lane = WORLD_ATLAS.lanes.findIndex((entry) => entry.id === leg.laneId) + 1;
        return leg.reversed ? -lane : lane;
      });
      assert.deepEqual(routes.get(index(from.id) * 100 + index(to.id)), expected, `${from.id} to ${to.id}`);
    }
  }
  assert.equal(routes.size, pairs, "one passage per pair of ports");
  assert.match(luau, /local LANE_STEPS=12\b/, "the chart samples lanes as the atlas does");
  const crownWaters = islandWaters(WORLD_ATLAS.islands[0]!);
  const width = WORLD_ATLAS.islands[0]!.width;
  assert.match(luau, new RegExp(`local WATERS_X,WATERS_Y=${+(crownWaters.radiusX / width).toFixed(4)},${+(crownWaters.radiusY / width).toFixed(4)}\\b`), "the chart's waters match the atlas");
  assert.match(luau, new RegExp(`local RING_X,RING_Y=${SAILING_RING.x},${SAILING_RING.y}\\b`), "the chart sails the atlas's ring");
  assert.equal(RING_STEP, Math.PI / 18);
  assert.match(luau, /local RING_STEP=math\.pi\/18\b/);
  assert.match(luau, new RegExp(`local WATERS_PACE=${LANE_RATE}/${LIVE_RATE}\\b`), "the chart weights waters by the two clocks");
});

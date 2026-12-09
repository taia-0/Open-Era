/**
 * Writes `app/atlas.luau`, the Luau module of atlas data the chart script
 * requires.
 *
 * Rive scripts cannot import TypeScript, so the chart keeps its own copy of the
 * island table, coastlines, landmarks, terrain, named waters, shoals, deeps,
 * trade lanes, and the lanes each passage between two ports follows. This
 * script is the single source for that copy. It is a module of its own, not a
 * block inside `app/world.luau`, because the type checker gives each module
 * its own budget and the data alone would use most of the chart's.
 * `tests/atlas.test.ts` fails if the file differs from what this prints.
 *
 *   node --experimental-strip-types scripts/emit-chart-tables.ts --write
 *
 * Without `--write` it prints the module instead.
 */
import { writeFileSync } from "node:fs";

import {
  WORLD_ATLAS,
  laneControlPoints,
  seaRoute,
  type AtlasIsland,
  type AtlasLane,
  type AtlasRegion,
  type AtlasWater,
  type IslandMap,
} from "../src/world/atlas.ts";

const ART_INDEX: Record<string, number> = {
  "crown-harbor": 1,
  "verdant-cay": 2,
  "cinder-key": 3,
  glassport: 4,
};

function quote(value: string): string {
  return `"${value.replaceAll('"', '\\"')}"`;
}

/** Three decimals is well below a world unit and keeps the pasted block small. */
function num(value: number): string {
  const fixed = Math.round(value * 1000) / 1000;
  return Number.isInteger(fixed) ? `${fixed}` : `${fixed}`;
}

function islandLine(island: AtlasIsland): string {
  const art = island.art === null ? 0 : ART_INDEX[island.art]!;
  return `    { id=${quote(island.id)}, name=${quote(island.name)}, x=${island.position.x}, y=${island.position.y}, w=${island.width}, art=${art}, settled=${island.settled}, biome=${quote(island.biome)}, ax=${island.map.anchorage.x}, ay=${island.map.anchorage.y}, lx=${island.map.landing.x}, ly=${island.map.landing.y} },`;
}

function coastLine(map: IslandMap): string {
  return `    { ${map.coast.join(", ")} },`;
}

/** One record per line keeps the pasted block readable and the test parseable. */
function landmarkLines(index: number, map: IslandMap): string[] {
  return map.sites.map((site) =>
    `    { island=${index + 1}, name=${quote(site.name)}, kind=${quote(site.kind)}, x=${num(site.x)}, y=${num(site.y)}, r=${num(site.radius)} },`,
  );
}

function terrainLines(index: number, map: IslandMap): string[] {
  return map.terrain.map((patch) =>
    `    { island=${index + 1}, kind=${quote(patch.kind)}, x=${num(patch.x)}, y=${num(patch.y)}, r=${num(patch.radius)} },`,
  );
}

/** The first region is the whole sea; the chart falls back to it. A region without a label has lx = -1. */
function regionLine(region: AtlasRegion): string {
  const { x, y, width, height } = region.bounds;
  const label = region.label ?? { x: -1, y: -1 };
  return `    { name=${quote(region.name)}, x=${x}, y=${y}, w=${width}, h=${height}, lx=${label.x}, ly=${label.y} },`;
}

function waterLine(water: AtlasWater): string {
  return `    { x=${water.x}, y=${water.y}, rx=${water.radiusX}, ry=${water.radiusY} },`;
}

function islandIndex(id: string): number {
  return WORLD_ATLAS.islands.findIndex((island) => island.id === id) + 1;
}

/** Control points run from the roads off one port to the roads off the other. */
function laneLine(lane: AtlasLane): string {
  const points = laneControlPoints(WORLD_ATLAS, lane).flatMap((point) => [num(point.x), num(point.y)]);
  return `    { name=${quote(lane.name)}, trunk=${lane.kind === "trunk"}, from=${islandIndex(lane.from)}, to=${islandIndex(lane.to)}, pts={ ${points.join(", ")} } },`;
}

/**
 * One passage per pair of ports, keyed `from*100+to` with from < to: the lanes
 * in order, negative when sailed from the lane's `to` end. The chart reverses
 * the list for the passage the other way.
 */
function routeLines(): string[] {
  const ports = WORLD_ATLAS.islands.filter((island) => island.kind === "port");
  const lines: string[] = [];
  for (const from of ports) {
    for (const to of ports) {
      const a = islandIndex(from.id);
      const b = islandIndex(to.id);
      if (a >= b) continue;
      const route = seaRoute(WORLD_ATLAS, from.id, to.id);
      if (route === undefined) continue;
      const legs = route.legs.map((leg) => {
        const lane = WORLD_ATLAS.lanes.findIndex((entry) => entry.id === leg.laneId) + 1;
        return leg.reversed ? -lane : lane;
      });
      lines.push(`    [${a * 100 + b}]={ ${legs.join(", ")} },`);
    }
  }
  return lines;
}

const TYPES = [
  "export type Island = {",
  "    id: string, name: string,",
  "    x: number, y: number, w: number,",
  "    art: number, settled: boolean, biome: string,",
  "    ax: number, ay: number, lx: number, ly: number,",
  "}",
  "-- A named water. lx is -1 when its name is not lettered on the sea.",
  "export type Region = { name: string, x: number, y: number, w: number, h: number, lx: number, ly: number }",
  "export type Water = { x: number, y: number, rx: number, ry: number }",
  "-- pts are flat x, y control points from the gate on one port's waters to the other's.",
  "export type Lane = { name: string, trunk: boolean, from: number, to: number, pts: { number } }",
  "export type Landmark = { island: number, name: string, kind: string, x: number, y: number, r: number }",
  "export type Terrain = { island: number, kind: string, x: number, y: number, r: number }",
];

const islands = WORLD_ATLAS.islands;
const lines: string[] = [
  "--!strict",
  "-- Generated from src/world/atlas.ts by scripts/emit-chart-tables.ts. Do not",
  "-- edit: change the atlas, run the script with --write, and run the tests.",
  ...TYPES,
  `local WORLD_W, WORLD_H = ${WORLD_ATLAS.size.width}.0, ${WORLD_ATLAS.size.height}.0`,
  `local MAP_W, MAP_H = ${islands[0]!.map.size.width}.0, ${islands[0]!.map.size.height}.0`,
  "local islands: { Island } = {",
  ...islands.map(islandLine),
  "}",
  "local coasts: { { number } } = {",
  ...islands.map((island) => coastLine(island.map)),
  "}",
  "local landmarks: { Landmark } = {",
  ...islands.flatMap((island, index) => landmarkLines(index, island.map)),
  "}",
  "local islandTerrain: { Terrain } = {",
  ...islands.flatMap((island, index) => terrainLines(index, island.map)),
  "}",
  "local regions: { Region } = {",
  ...WORLD_ATLAS.regions.map(regionLine),
  "}",
  "local shoals: { Water } = {",
  ...WORLD_ATLAS.shoals.map(waterLine),
  "}",
  "local deeps: { Water } = {",
  ...WORLD_ATLAS.deeps.map(waterLine),
  "}",
  "local lanes: { Lane } = {",
  ...WORLD_ATLAS.lanes.map(laneLine),
  "}",
  "local routes: { [number]: { number } } = {",
  ...routeLines(),
  "}",
  "return {",
  "    WORLD_W=WORLD_W, WORLD_H=WORLD_H, MAP_W=MAP_W, MAP_H=MAP_H,",
  "    islands=islands, coasts=coasts, landmarks=landmarks, islandTerrain=islandTerrain,",
  "    regions=regions, shoals=shoals, deeps=deeps, lanes=lanes, routes=routes,",
  "}",
];

/** The whole of `app/atlas.luau`. */
export const CHART_MODULE = lines.join("\n") + "\n";

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--write")) {
    writeFileSync(new URL("../app/atlas.luau", import.meta.url), CHART_MODULE);
  } else {
    process.stdout.write(CHART_MODULE);
  }
}

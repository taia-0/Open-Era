/**
 * Prints the Luau data block `app/world.luau` needs from the atlas.
 *
 * Rive scripts cannot import TypeScript, so the chart keeps its own copy of the
 * island table, coastlines, landmarks, and terrain. This script is the single
 * source for that copy: run it, paste the block between the `BEGIN ATLAS DATA`
 * and `END ATLAS DATA` markers, and `tests/atlas.test.ts` proves the two agree.
 *
 *   node --experimental-strip-types scripts/emit-chart-tables.ts
 */

import { WORLD_ATLAS, type AtlasIsland, type IslandMap } from "../src/world/atlas.ts";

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
  return `    { id=${quote(island.id)}, name=${quote(island.name)}, x=${island.position.x}, y=${island.position.y}, w=${island.width}, art=${art}, settled=${island.settled}, ax=${island.map.anchorage.x}, ay=${island.map.anchorage.y}, lx=${island.map.landing.x}, ly=${island.map.landing.y} },`;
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

const islands = WORLD_ATLAS.islands;
const lines: string[] = [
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
];

process.stdout.write(lines.join("\n") + "\n");

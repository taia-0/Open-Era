/**
 * The charted world, as geography rather than simulation state.
 *
 * Two nested coordinate spaces:
 *
 * - **World units** place islands on the open sea. The world is deliberately
 *   much larger than any one screen: 32000 x 20000 units, six islands, and a
 *   lot of open water between them. A camera (see `camera.ts`) decides which
 *   part is visible.
 * - **Local map units** place features inside one island. Every island has a
 *   map of its own (16000 x 11000 units) with a coastline, terrain, sites, and
 *   an anchorage. The local map is an order of magnitude larger than the chart
 *   art: the 600 x 400 chart drawing is a landmark on that map, not the map
 *   itself, so a shore is something to traverse rather than one screen to look
 *   at.
 *
 * Nothing here is simulated. Settlements remain owned by `src/sim`; this file
 * only says where a settlement sits on a map and which shore it belongs to.
 * `projectAtlas` joins the two and reports any settlement the map cannot place,
 * so a drift between world state and geography is visible rather than silent.
 */

export interface AtlasPoint {
  x: number;
  y: number;
}

export interface AtlasSize {
  width: number;
  height: number;
}

export interface AtlasRect extends AtlasPoint {
  width: number;
  height: number;
}

export type Biome = "alpine" | "verdant" | "volcanic" | "temperate" | "granite" | "marsh";

export type TerrainKind = "mountain" | "hill" | "forest" | "marsh" | "beach" | "caldera" | "river" | "shoal";

export type SiteKind = "settlement" | "anchorage" | "ruin" | "spring" | "wreck" | "camp" | "lookout";

export interface AtlasTerrain {
  kind: TerrainKind;
  x: number;
  y: number;
  /** Radius in local map units. A river uses this as half-width. */
  radius: number;
}

export interface AtlasSite {
  id: string;
  name: string;
  kind: SiteKind;
  /** Local map units. */
  x: number;
  y: number;
  /** Cleared ground around the site, local map units. */
  radius: number;
}

export interface IslandMap {
  id: string;
  size: AtlasSize;
  /**
   * Coastline sampled clockwise from east, one multiplier per equal angle.
   * 1 is the nominal shore; the rendered island is elliptical, so a sample
   * further from 1 pushes the shoreline out at that bearing.
   */
  coast: number[];
  terrain: AtlasTerrain[];
  sites: AtlasSite[];
  /** Where a ship comes to rest, and where a party steps ashore. */
  anchorage: AtlasPoint;
  landing: AtlasPoint;
}

export interface AtlasIsland {
  id: string;
  name: string;
  kind: "port" | "wild";
  biome: Biome;
  /** World-map centre, world units. */
  position: AtlasPoint;
  /** Width the 600 x 400 island art is drawn at, in world units. */
  width: number;
  /** Component art to draw. `null` means a charted but unillustrated shore. */
  art: "crown-harbor" | "verdant-cay" | "cinder-key" | "glassport" | null;
  /** True when the shore carries at least one settlement. */
  settled: boolean;
  /** Settlements the simulation may place on this shore. */
  settlementIds: string[];
  /** One charted line. Safe to show before any intelligence is gathered. */
  note: string;
  map: IslandMap;
}

export interface AtlasRegion {
  id: string;
  name: string;
  bounds: AtlasRect;
}

export interface WorldAtlas {
  version: 1;
  size: AtlasSize;
  regions: AtlasRegion[];
  islands: AtlasIsland[];
}

/**
 * Local map coordinates are authored at chart-art scale (1600 x 1100, the
 * space the hand-drawn island features were placed in) and multiplied to the
 * playable map size. Every island therefore keeps its authored layout while the
 * playable shore grows by an order of magnitude.
 */
const LOCAL_SCALE = 10;
const LOCAL: AtlasSize = { width: 1600 * LOCAL_SCALE, height: 1100 * LOCAL_SCALE };

/** A landmark placed by bearing and shoreline fraction, in base units. */
interface ShoredSite {
  id: string;
  name: string;
  kind: SiteKind;
  /** Degrees clockwise from east, map space. */
  angle: number;
  /** Fraction of the shoreline radius at that bearing, 0..1. */
  fraction: number;
  /** Cleared ground, base units. */
  radius: number;
}

/** A terrain patch placed by bearing and shoreline fraction, in base units. */
interface ShoredTerrain {
  kind: TerrainKind;
  angle: number;
  fraction: number;
  radius: number;
}

function island(
  id: string,
  name: string,
  kind: AtlasIsland["kind"],
  biome: Biome,
  position: AtlasPoint,
  width: number,
  art: AtlasIsland["art"],
  note: string,
  map: Omit<IslandMap, "id" | "size">,
  settlementIds: string[] = [],
  extras: { sites?: ShoredSite[]; terrain?: ShoredTerrain[] } = {},
): AtlasIsland {
  const scaled: IslandMap = {
    id,
    size: LOCAL,
    coast: map.coast,
    terrain: map.terrain.map((entry) => ({
      kind: entry.kind,
      x: entry.x * LOCAL_SCALE,
      y: entry.y * LOCAL_SCALE,
      radius: entry.radius * LOCAL_SCALE,
    })),
    sites: map.sites.map((entry) => ({
      ...entry,
      x: entry.x * LOCAL_SCALE,
      y: entry.y * LOCAL_SCALE,
      radius: entry.radius * LOCAL_SCALE,
    })),
    anchorage: { x: map.anchorage.x * LOCAL_SCALE, y: map.anchorage.y * LOCAL_SCALE },
    landing: { x: map.landing.x * LOCAL_SCALE, y: map.landing.y * LOCAL_SCALE },
  };
  // Landmarks placed by bearing are always on land: the fraction is taken from
  // the real shoreline, so enlarging an island never strands one at sea.
  for (const extra of extras.sites ?? []) {
    const at = shorePoint(scaled, extra.angle, extra.fraction);
    scaled.sites.push({
      id: extra.id,
      name: extra.name,
      kind: extra.kind,
      x: at.x,
      y: at.y,
      radius: extra.radius * LOCAL_SCALE,
    });
  }
  for (const extra of extras.terrain ?? []) {
    const at = shorePoint(scaled, extra.angle, extra.fraction);
    scaled.terrain.push({
      kind: extra.kind,
      x: at.x,
      y: at.y,
      radius: extra.radius * LOCAL_SCALE,
    });
  }
  return {
    id,
    name,
    kind,
    biome,
    position,
    width,
    art,
    settled: settlementIds.length > 0,
    settlementIds,
    note,
    map: scaled,
  };
}

/** A gently irregular shore. Each value is a bearing's radius multiplier. */
function coast(bias: number[]): number[] {
  return bias;
}

/**
 * The charted world. Order is the island index the clients use: Crown Harbor
 * is 1, Verdant Cay 2, Cinder Key 3, Glassport 4, Gull's Rest 5, Brinewatch 6.
 * Keep `app/world.luau` in step; `tests/atlas.test.ts` checks that table.
 */
export const WORLD_ATLAS: WorldAtlas = {
  version: 1,
  size: { width: 32000, height: 20000 },
  regions: [
    { id: "sunward-isles", name: "THE SUNWARD ISLES", bounds: { x: 0, y: 0, width: 32000, height: 20000 } },
    { id: "northern-shoals", name: "THE NORTHERN SHOALS", bounds: { x: 11500, y: 0, width: 13000, height: 7200 } },
    { id: "ember-reach", name: "THE EMBER REACH", bounds: { x: 3800, y: 11800, width: 11000, height: 8200 } },
  ],
  islands: [
    island(
      "crown-harbor",
      "Crown Harbor",
      "port",
      "alpine",
      { x: 5200, y: 5600 },
      8200,
      "crown-harbor",
      "White walls under snow-capped peaks. Your northern home port.",
      {
        coast: coast([
          1.0, 1.04, 1.02, 0.96, 0.92, 0.95, 1.0, 1.06, 1.08, 1.02, 0.97, 0.94,
          0.96, 1.0, 1.03, 1.05, 1.02, 0.98, 0.95, 0.93, 0.96, 1.0, 1.04, 1.03,
        ]),
        terrain: [
          { kind: "mountain", x: 660, y: 300, radius: 230 },
          { kind: "mountain", x: 940, y: 330, radius: 160 },
          { kind: "forest", x: 470, y: 560, radius: 170 },
          { kind: "forest", x: 1010, y: 560, radius: 120 },
          { kind: "hill", x: 840, y: 420, radius: 110 },
          { kind: "beach", x: 860, y: 830, radius: 150 },
        ],
        sites: [
          { id: "crown-harbor-town", name: "Crown Harbor", kind: "settlement", x: 800, y: 660, radius: 92 },
          { id: "crown-harbor-anchorage", name: "Harbour anchorage", kind: "anchorage", x: 920, y: 810, radius: 44 },
          { id: "crown-harbor-lookout", name: "North tower", kind: "lookout", x: 560, y: 380, radius: 28 },
          { id: "crown-harbor-spring", name: "Icewater spring", kind: "spring", x: 1000, y: 430, radius: 24 },
        ],
        anchorage: { x: 920, y: 810 },
        landing: { x: 860, y: 740 },
      },
      ["crown-harbor"],
      {
        sites: [
          { id: "crown-harbor-cairn", name: "West cairn", kind: "lookout", angle: 175, fraction: 0.68, radius: 26 },
          { id: "crown-harbor-quarry", name: "Old quarry", kind: "ruin", angle: 20, fraction: 0.62, radius: 30 },
          { id: "crown-harbor-camp", name: "Sailmaker's camp", kind: "camp", angle: 95, fraction: 0.66, radius: 32 },
          { id: "crown-harbor-hollow", name: "Pine hollow", kind: "spring", angle: 250, fraction: 0.5, radius: 24 },
        ],
        terrain: [
          { kind: "mountain", angle: 250, fraction: 0.42, radius: 120 },
          { kind: "forest", angle: 160, fraction: 0.52, radius: 130 },
          { kind: "hill", angle: 300, fraction: 0.55, radius: 90 },
          { kind: "shoal", angle: 110, fraction: 0.8, radius: 70 },
        ],
      },
    ),
    island(
      "verdant-cay",
      "Verdant Cay",
      "port",
      "verdant",
      { x: 17400, y: 11400 },
      7600,
      "verdant-cay",
      "Green pasture and terracotta roofs above a sheltered cove.",
      {
        coast: coast([
          1.02, 0.98, 0.94, 0.96, 1.0, 1.05, 1.08, 1.04, 0.98, 0.94, 0.92, 0.95,
          1.0, 1.06, 1.09, 1.05, 0.99, 0.95, 0.93, 0.97, 1.01, 1.04, 1.06, 1.03,
        ]),
        terrain: [
          { kind: "forest", x: 640, y: 480, radius: 180 },
          { kind: "forest", x: 980, y: 560, radius: 150 },
          { kind: "hill", x: 820, y: 400, radius: 130 },
          { kind: "river", x: 860, y: 700, radius: 14 },
          { kind: "beach", x: 760, y: 820, radius: 130 },
        ],
        sites: [
          { id: "verdant-cay-town", name: "Verdant Cay", kind: "settlement", x: 740, y: 640, radius: 84 },
          { id: "verdant-cay-anchorage", name: "The cove", kind: "anchorage", x: 890, y: 780, radius: 40 },
          { id: "verdant-cay-ruin", name: "Old terrace ruin", kind: "ruin", x: 1080, y: 440, radius: 30 },
          { id: "verdant-cay-spring", name: "Cane spring", kind: "spring", x: 560, y: 720, radius: 22 },
        ],
        anchorage: { x: 890, y: 780 },
        landing: { x: 820, y: 700 },
      },
      ["verdant-cay"],
      {
        sites: [
          { id: "verdant-cay-terrace", name: "Cane terrace", kind: "ruin", angle: 30, fraction: 0.62, radius: 30 },
          { id: "verdant-cay-beach", name: "Windward landing", kind: "anchorage", angle: 105, fraction: 0.7, radius: 36 },
          { id: "verdant-cay-camp", name: "Herder's camp", kind: "camp", angle: 190, fraction: 0.52, radius: 32 },
          { id: "verdant-cay-falls", name: "Green falls", kind: "spring", angle: 255, fraction: 0.55, radius: 24 },
        ],
        terrain: [
          { kind: "forest", angle: 155, fraction: 0.5, radius: 120 },
          { kind: "hill", angle: 40, fraction: 0.5, radius: 100 },
          { kind: "marsh", angle: 120, fraction: 0.6, radius: 80 },
          { kind: "beach", angle: 95, fraction: 0.78, radius: 60 },
        ],
      },
    ),
    island(
      "cinder-key",
      "Cinder Key",
      "port",
      "volcanic",
      { x: 7600, y: 14800 },
      7000,
      "cinder-key",
      "Black cliffs, ember-red roofs, and a quiet caldera.",
      {
        coast: coast([
          0.95, 0.92, 0.9, 0.94, 1.0, 1.06, 1.1, 1.06, 0.98, 0.9, 0.86, 0.9,
          0.96, 1.02, 1.08, 1.1, 1.04, 0.96, 0.9, 0.88, 0.92, 0.96, 1.0, 0.98,
        ]),
        terrain: [
          { kind: "caldera", x: 720, y: 400, radius: 210 },
          { kind: "mountain", x: 520, y: 620, radius: 130 },
          { kind: "hill", x: 960, y: 560, radius: 120 },
          { kind: "beach", x: 820, y: 860, radius: 110 },
        ],
        sites: [
          { id: "cinder-key-town", name: "Cinder Key", kind: "settlement", x: 760, y: 700, radius: 78 },
          { id: "cinder-key-anchorage", name: "Timber landing", kind: "anchorage", x: 880, y: 840, radius: 38 },
          { id: "cinder-key-wreck", name: "The Beached Keel", kind: "wreck", x: 1120, y: 660, radius: 32 },
          { id: "cinder-key-lookout", name: "Ember watch", kind: "lookout", x: 520, y: 380, radius: 26 },
        ],
        anchorage: { x: 880, y: 840 },
        landing: { x: 820, y: 770 },
      },
      ["cinder-key"],
      {
        sites: [
          { id: "cinder-key-quarry", name: "Ashen quarry", kind: "ruin", angle: 15, fraction: 0.6, radius: 30 },
          { id: "cinder-key-camp", name: "Lava tube camp", kind: "camp", angle: 300, fraction: 0.55, radius: 32 },
          { id: "cinder-key-pool", name: "Black tide pool", kind: "spring", angle: 60, fraction: 0.62, radius: 24 },
          { id: "cinder-key-beach", name: "Cinder beach", kind: "anchorage", angle: 105, fraction: 0.7, radius: 34 },
        ],
        terrain: [
          { kind: "caldera", angle: 90, fraction: 0.4, radius: 150 },
          { kind: "mountain", angle: 200, fraction: 0.55, radius: 110 },
          { kind: "hill", angle: 330, fraction: 0.6, radius: 90 },
          { kind: "shoal", angle: 130, fraction: 0.8, radius: 70 },
        ],
      },
    ),
    island(
      "glassport",
      "Glassport",
      "port",
      "temperate",
      { x: 24000, y: 4200 },
      8200,
      "glassport",
      "A busy trading port beyond the northern shoals.",
      {
        coast: coast([
          1.0, 1.03, 1.06, 1.02, 0.96, 0.94, 0.97, 1.02, 1.06, 1.07, 1.01, 0.95,
          0.93, 0.96, 1.0, 1.05, 1.07, 1.02, 0.97, 0.94, 0.95, 0.99, 1.03, 1.02,
        ]),
        terrain: [
          { kind: "forest", x: 660, y: 620, radius: 160 },
          { kind: "hill", x: 900, y: 380, radius: 140 },
          { kind: "shoal", x: 1080, y: 780, radius: 120 },
          { kind: "beach", x: 900, y: 760, radius: 120 },
        ],
        sites: [
          { id: "glassport-town", name: "Glassport", kind: "settlement", x: 820, y: 580, radius: 88 },
          { id: "glassport-anchorage", name: "Glassport roads", kind: "anchorage", x: 980, y: 740, radius: 46 },
          { id: "glassport-lookout", name: "Shoal light", kind: "lookout", x: 460, y: 400, radius: 28 },
          { id: "glassport-camp", name: "Glassmaker's camp", kind: "camp", x: 640, y: 760, radius: 34 },
        ],
        anchorage: { x: 980, y: 740 },
        landing: { x: 900, y: 660 },
      },
      ["glassport"],
      {
        sites: [
          { id: "glassport-cliffs", name: "Glass cliffs", kind: "lookout", angle: 190, fraction: 0.65, radius: 28 },
          { id: "glassport-market", name: "Tide market", kind: "camp", angle: 40, fraction: 0.58, radius: 34 },
          { id: "glassport-wreck", name: "Wreck of the Lumen", kind: "wreck", angle: 120, fraction: 0.7, radius: 32 },
          { id: "glassport-spring", name: "Shoal spring", kind: "spring", angle: 300, fraction: 0.52, radius: 24 },
        ],
        terrain: [
          { kind: "forest", angle: 150, fraction: 0.5, radius: 120 },
          { kind: "hill", angle: 20, fraction: 0.55, radius: 100 },
          { kind: "shoal", angle: 100, fraction: 0.8, radius: 90 },
          { kind: "beach", angle: 90, fraction: 0.72, radius: 60 },
        ],
      },
    ),
    island(
      "gulls-rest",
      "Gull's Rest",
      "wild",
      "granite",
      { x: 28000, y: 12200 },
      5600,
      null,
      "A bare granite shoulder. No harbour, no lights, no flag.",
      {
        coast: coast([
          0.9, 0.86, 0.88, 0.94, 1.02, 1.08, 1.1, 1.04, 0.96, 0.9, 0.86, 0.88,
          0.94, 1.0, 1.06, 1.08, 1.02, 0.94, 0.88, 0.86, 0.9, 0.94, 0.96, 0.92,
        ]),
        terrain: [
          { kind: "hill", x: 700, y: 460, radius: 150 },
          { kind: "hill", x: 980, y: 620, radius: 120 },
          { kind: "beach", x: 820, y: 800, radius: 90 },
        ],
        sites: [
          { id: "gulls-rest-wreck", name: "Rib and spar", kind: "wreck", x: 620, y: 540, radius: 34 },
          { id: "gulls-rest-spring", name: "Rain pool", kind: "spring", x: 940, y: 620, radius: 24 },
          { id: "gulls-rest-camp", name: "Old camp", kind: "camp", x: 780, y: 800, radius: 36 },
        ],
        anchorage: { x: 860, y: 850 },
        landing: { x: 800, y: 780 },
      },
      [],
      {
        sites: [
          { id: "gulls-rest-rock", name: "Gull rock", kind: "lookout", angle: 60, fraction: 0.62, radius: 26 },
          { id: "gulls-rest-beach", name: "North beach", kind: "anchorage", angle: 300, fraction: 0.7, radius: 32 },
          { id: "gulls-rest-cairn", name: "Stone cairn", kind: "ruin", angle: 180, fraction: 0.55, radius: 28 },
        ],
        terrain: [
          { kind: "hill", angle: 160, fraction: 0.5, radius: 100 },
          { kind: "hill", angle: 20, fraction: 0.55, radius: 90 },
          { kind: "shoal", angle: 110, fraction: 0.8, radius: 70 },
          { kind: "forest", angle: 250, fraction: 0.55, radius: 90 },
        ],
      },
    ),
    island(
      "brinewatch",
      "Brinewatch",
      "wild",
      "marsh",
      { x: 14000, y: 3600 },
      4800,
      null,
      "Sunken rocks and a broken watchtower. Charted, not claimed.",
      {
        coast: coast([
          0.88, 0.84, 0.9, 0.98, 1.06, 1.1, 1.04, 0.96, 0.88, 0.82, 0.84, 0.9,
          0.98, 1.04, 1.08, 1.02, 0.94, 0.86, 0.82, 0.84, 0.9, 0.94, 0.92, 0.88,
        ]),
        terrain: [
          { kind: "shoal", x: 700, y: 720, radius: 150 },
          { kind: "hill", x: 800, y: 420, radius: 130 },
          { kind: "beach", x: 760, y: 700, radius: 80 },
        ],
        sites: [
          { id: "brinewatch-lookout", name: "Broken watchtower", kind: "lookout", x: 760, y: 400, radius: 30 },
          { id: "brinewatch-wreck", name: "The Bell wreck", kind: "wreck", x: 980, y: 660, radius: 34 },
        ],
        anchorage: { x: 840, y: 760 },
        landing: { x: 790, y: 700 },
      },
      [],
      {
        sites: [
          { id: "brinewatch-bell", name: "Sunken bell", kind: "wreck", angle: 20, fraction: 0.62, radius: 30 },
          { id: "brinewatch-hollow", name: "Rain hollow", kind: "spring", angle: 200, fraction: 0.55, radius: 24 },
          { id: "brinewatch-signal", name: "Old signal", kind: "lookout", angle: 120, fraction: 0.6, radius: 26 },
        ],
        terrain: [
          { kind: "shoal", angle: 80, fraction: 0.8, radius: 80 },
          { kind: "hill", angle: 300, fraction: 0.55, radius: 100 },
          { kind: "marsh", angle: 180, fraction: 0.6, radius: 70 },
          { kind: "beach", angle: 100, fraction: 0.75, radius: 50 },
        ],
      },
    ),
  ],
};

/** A point on an island map at a bearing and a fraction of the shoreline. */
export function shorePoint(map: IslandMap, angleDegrees: number, fraction: number): AtlasPoint {
  const radians = (angleDegrees * Math.PI) / 180;
  const radius = coastRadiusAt(map, radians) * fraction;
  return {
    x: map.size.width / 2 + Math.cos(radians) * radius,
    y: map.size.height / 2 + Math.sin(radians) * radius,
  };
}

export function findIsland(atlas: WorldAtlas, id: string): AtlasIsland | undefined {
  return atlas.islands.find((entry) => entry.id === id);
}

/** Charted region under a world point. The open sea falls back to the widest region. */
export function regionAt(atlas: WorldAtlas, point: AtlasPoint): AtlasRegion {
  const covering = atlas.regions.find((region) =>
    point.x >= region.bounds.x &&
    point.y >= region.bounds.y &&
    point.x <= region.bounds.x + region.bounds.width &&
    point.y <= region.bounds.y + region.bounds.height &&
    region.id !== "sunward-isles",
  );
  return covering ?? atlas.regions[0]!;
}

/**
 * Hit shape for an island on the chart. The art is 600 x 400 but its land does
 * not fill the frame, so the ellipse is smaller than the drawn box and slightly
 * taller than a pure 3:2 box: a finger aims at the silhouette, not the canvas.
 */
export function islandHitRadius(island: AtlasIsland): { x: number; y: number } {
  return { x: island.width * 0.55, y: island.width * 0.4 };
}

export function islandContainsPoint(island: AtlasIsland, point: AtlasPoint, slack = 1): boolean {
  const radius = islandHitRadius(island);
  const nx = (point.x - island.position.x) / (radius.x * slack);
  const ny = (point.y - island.position.y) / (radius.y * slack);
  return nx * nx + ny * ny <= 1;
}

/** Nearest island whose hit shape covers the point. Smaller shores win an overlap. */
export function islandAtPoint(atlas: WorldAtlas, point: AtlasPoint, slack = 1): AtlasIsland | undefined {
  const hits = atlas.islands.filter((entry) => islandContainsPoint(entry, point, slack));
  return hits.sort((left, right) => left.width - right.width)[0];
}

/** Nominal shoreline radius of a local map at a bearing, in local units. */
export function coastRadiusAt(map: IslandMap, angleRadians: number): number {
  const samples = map.coast.length;
  if (samples === 0) return 0;
  const turns = ((angleRadians / (Math.PI * 2)) % 1 + 1) % 1;
  const exact = turns * samples;
  const lower = Math.floor(exact) % samples;
  const upper = (lower + 1) % samples;
  const t = exact - Math.floor(exact);
  const multiplier = map.coast[lower]! * (1 - t) + map.coast[upper]! * t;
  const radiusX = map.size.width * 0.42;
  const radiusY = map.size.height * 0.42;
  // An ellipse sampled by bearing: r(t) = rx * ry / sqrt((ry cos)^2 + (rx sin)^2).
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);
  const elliptical = (radiusX * radiusY) / Math.sqrt((radiusY * cos) ** 2 + (radiusX * sin) ** 2);
  return elliptical * multiplier;
}

export function siteAt(map: IslandMap, point: AtlasPoint, slack = 1): AtlasSite | undefined {
  const dx = point.x - map.size.width / 2;
  const dy = point.y - map.size.height / 2;
  if (Math.hypot(dx, dy) > coastRadiusAt(map, Math.atan2(dy, dx)) * slack) return undefined;
  return map.sites
    .filter((site) => Math.hypot(site.x - point.x, site.y - point.y) <= site.radius)
    .sort((left, right) => left.radius - right.radius)[0];
}

/** Minimal world facts the projection needs. Keeps this module out of the engine. */
export interface AtlasWorldFacts {
  settlementIds: string[];
  /** The commander's current settlement, or `null` at sea. */
  playerLocationId: string | null;
  /** The settlement the commander is travelling to, or `null`. */
  playerDestinationId: string | null;
}

export interface settlementPlacement {
  settlementId: string;
  islandId: string;
  siteId: string;
  /** Site centre in local map units, for a marker on an island map. */
  x: number;
  y: number;
}

export interface AtlasProjection {
  version: 1;
  size: AtlasSize;
  regions: AtlasRegion[];
  islands: Array<AtlasIsland & { local: IslandMap }>;
  settlements: Record<string, settlementPlacement>;
  player: { islandId: string; siteId: string | null; x: number; y: number } | null;
  /** Settlements the map has no shore for. Empty is the healthy answer. */
  unplacedSettlementIds: string[];
}

/**
 * Joins geography to the world's settlement ids and the commander's position.
 * A settlement with no shore is reported, never guessed onto one.
 */
export function projectAtlas(facts: AtlasWorldFacts, atlas: WorldAtlas = WORLD_ATLAS): AtlasProjection {
  const settlements: Record<string, settlementPlacement> = {};
  const unplacedSettlementIds: string[] = [];
  for (const settlementId of facts.settlementIds) {
    const island = atlas.islands.find((entry) => entry.settlementIds.includes(settlementId));
    const site = island?.map.sites.find((entry) => entry.kind === "settlement" && entry.id.startsWith(settlementId));
    if (!island || !site) {
      unplacedSettlementIds.push(settlementId);
      continue;
    }
    settlements[settlementId] = {
      settlementId,
      islandId: island.id,
      siteId: site.id,
      x: site.x,
      y: site.y,
    };
  }

  const playerSite = facts.playerLocationId === null ? undefined : settlements[facts.playerLocationId];
  const destination = facts.playerDestinationId === null ? undefined : settlements[facts.playerDestinationId];
  const at = playerSite ?? destination;
  const player = at === undefined
    ? null
    : {
        islandId: at.islandId,
        siteId: at.siteId,
        x: at.x,
        y: at.y,
      };

  return {
    version: 1,
    size: atlas.size,
    regions: atlas.regions,
    islands: atlas.islands.map((entry) => ({ ...entry, local: entry.map })),
    settlements,
    player,
    unplacedSettlementIds,
  };
}

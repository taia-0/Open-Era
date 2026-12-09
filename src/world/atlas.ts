/**
 * The charted world, as geography rather than simulation state.
 *
 * Two nested coordinate spaces:
 *
 * - **World units** place islands on the open sea. The world is deliberately
 *   much larger than any one screen: one sea of 64000 x 40000 units with
 *   fourteen islands in groups, named waters, shoals and deep basins, and the
 *   trade lanes between ports. A camera (see `camera.ts`) decides which part is
 *   visible; a normal view shows two to four islands.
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

/** A named water. `label` is where its name is lettered on the sea. */
export interface AtlasRegion {
  id: string;
  name: string;
  bounds: AtlasRect;
  label: AtlasPoint | null;
}

/** An elliptical patch of water, in world units. */
export interface AtlasWater {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
}

/**
 * A trade lane between two ports: the water merchants keep to. It runs from a
 * gate on one port's waters edge (see `laneGate`) through its waypoints to a
 * gate on the other's, on the lane clock, where no ship can be caught. Inside
 * the waters a ship sails live (`watersPath`). A trunk lane is a main artery of
 * the sea; a route is a lesser run. Lanes keep clear of every island and shoal
 * and enter no waters but their own two ends', which `tests/atlas.test.ts`
 * checks on the smoothed curve a ship actually follows.
 */
export interface AtlasLane {
  id: string;
  name: string;
  kind: "trunk" | "route";
  from: string;
  to: string;
  waypoints: AtlasPoint[];
}

export interface WorldAtlas {
  version: 2;
  size: AtlasSize;
  regions: AtlasRegion[];
  islands: AtlasIsland[];
  lanes: AtlasLane[];
  /** Shallow water a lane keeps clear of. */
  shoals: AtlasWater[];
  /** Deep basins, drawn darker. Geography only. */
  deeps: AtlasWater[];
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
 * The charted world: one sea, the Sunward Isles, at Tier 1 of the real-app plan
 * (14 islands, 9 ports and 5 wild shores). Order is the island index the
 * clients use, and the first six keep the indices their art is registered
 * under: Crown Harbor 1, Verdant Cay 2, Cinder Key 3, Glassport 4, Gull's Rest
 * 5, Brinewatch 6. New shores are appended, never inserted. Keep
 * `app/world.luau` in step (`scripts/emit-chart-tables.ts`); `tests/atlas.test.ts`
 * checks the copy.
 *
 * The groups: the Crown Waters in the north-west (Crown Harbor, Highmoor,
 * Fernholm); the Northern Shoals, which close the direct run east and force
 * trade south through the Glass Strait past Lanternfall; Glassport beyond them;
 * the Open Deep in the middle; the Ember Reach in the south-west (Cinder Key,
 * Sablecove, Ashfall); the Salt Roads along the south; and the Windward Reaches
 * on the east edge (Gull's Rest, Tern Haven).
 */
export const WORLD_ATLAS: WorldAtlas = {
  version: 2,
  size: { width: 64000, height: 40000 },
  regions: [
    // The whole sea. `regionAt` falls back to it on open water no other region names.
    { id: "sunward-isles", name: "THE SUNWARD ISLES", bounds: { x: 0, y: 0, width: 64000, height: 40000 }, label: null },
    { id: "northern-shoals", name: "THE NORTHERN SHOALS", bounds: { x: 19000, y: 0, width: 27000, height: 10500 }, label: { x: 42000, y: 2600 } },
    { id: "crown-waters", name: "THE CROWN WATERS", bounds: { x: 0, y: 0, width: 28000, height: 25000 }, label: { x: 7000, y: 16000 } },
    { id: "glass-strait", name: "THE GLASS STRAIT", bounds: { x: 36000, y: 10500, width: 16000, height: 8500 }, label: { x: 45500, y: 18600 } },
    { id: "ember-reach", name: "THE EMBER REACH", bounds: { x: 0, y: 25000, width: 28000, height: 15000 }, label: { x: 15500, y: 38300 } },
    { id: "open-deep", name: "THE OPEN DEEP", bounds: { x: 28000, y: 19000, width: 24000, height: 12000 }, label: { x: 42000, y: 27500 } },
    { id: "windward-reaches", name: "THE WINDWARD REACHES", bounds: { x: 52000, y: 10500, width: 12000, height: 29500 }, label: { x: 59500, y: 29000 } },
    { id: "salt-roads", name: "THE SALT ROADS", bounds: { x: 28000, y: 31000, width: 24000, height: 9000 }, label: { x: 34000, y: 36000 } },
  ],
  islands: [
    island(
      "crown-harbor",
      "Crown Harbor",
      "port",
      "alpine",
      { x: 13000, y: 10500 },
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
      { x: 30500, y: 24500 },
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
      { x: 11500, y: 30500 },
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
      { x: 51000, y: 8500 },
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
      { x: 56500, y: 21500 },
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
      { x: 30500, y: 5200 },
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
    // Tier 1 additions. Settlement ids are the ones the Tier 1 scenario will
    // seed; until the simulation has them, `projectAtlas` reports these ports
    // as charted but not in the world, and clients do not offer a passage.
    island(
      "lanternfall",
      "Lanternfall",
      "port",
      "temperate",
      { x: 39500, y: 15000 },
      6400,
      null,
      "A lighthouse town that keeps the Glass Strait.",
      {
        coast: coast([
          1.05, 1.08, 1.06, 1.04, 1.01, 0.99, 0.97, 0.95, 0.96, 0.98, 1.0, 1.0,
          0.99, 1.0, 1.03, 1.06, 1.05, 1.02, 0.99, 0.97, 0.95, 0.93, 0.94, 0.99,
        ]),
        terrain: [
          { kind: "forest", x: 620, y: 520, radius: 150 },
          { kind: "hill", x: 940, y: 420, radius: 130 },
          { kind: "beach", x: 860, y: 790, radius: 110 },
        ],
        sites: [
          { id: "lanternfall-town", name: "Lanternfall", kind: "settlement", x: 800, y: 640, radius: 84 },
          { id: "lanternfall-anchorage", name: "Strait roads", kind: "anchorage", x: 900, y: 790, radius: 40 },
          { id: "lanternfall-light", name: "The Lantern", kind: "lookout", x: 1080, y: 470, radius: 30 },
        ],
        anchorage: { x: 900, y: 790 },
        landing: { x: 840, y: 720 },
      },
      ["lanternfall"],
      {
        sites: [
          { id: "lanternfall-spring", name: "Keeper's spring", kind: "spring", angle: 200, fraction: 0.55, radius: 24 },
          { id: "lanternfall-cairn", name: "Signal cairn", kind: "lookout", angle: 300, fraction: 0.6, radius: 26 },
        ],
        terrain: [
          { kind: "forest", angle: 160, fraction: 0.5, radius: 110 },
          { kind: "hill", angle: 20, fraction: 0.55, radius: 90 },
          { kind: "shoal", angle: 110, fraction: 0.8, radius: 60 },
        ],
      },
    ),
    island(
      "saltwick",
      "Saltwick",
      "port",
      "marsh",
      { x: 43500, y: 33000 },
      6600,
      null,
      "Salt pans and stilt houses on the southern flats.",
      {
        coast: coast([
          1.06, 1.04, 1.01, 1.0, 0.98, 0.96, 0.96, 0.98, 1.0, 1.0, 0.99, 1.0,
          1.02, 1.05, 1.05, 1.03, 1.0, 0.97, 0.96, 0.94, 0.94, 0.98, 1.03, 1.07,
        ]),
        terrain: [
          { kind: "marsh", x: 600, y: 560, radius: 170 },
          { kind: "marsh", x: 1000, y: 480, radius: 130 },
          { kind: "beach", x: 820, y: 800, radius: 120 },
        ],
        sites: [
          { id: "saltwick-town", name: "Saltwick", kind: "settlement", x: 780, y: 640, radius: 84 },
          { id: "saltwick-anchorage", name: "Pan landing", kind: "anchorage", x: 890, y: 790, radius: 40 },
          { id: "saltwick-pans", name: "Old salt pans", kind: "ruin", x: 1060, y: 600, radius: 32 },
        ],
        anchorage: { x: 890, y: 790 },
        landing: { x: 830, y: 720 },
      },
      ["saltwick"],
      {
        sites: [
          { id: "saltwick-spring", name: "Reed spring", kind: "spring", angle: 210, fraction: 0.5, radius: 24 },
          { id: "saltwick-camp", name: "Cutters' camp", kind: "camp", angle: 320, fraction: 0.55, radius: 32 },
        ],
        terrain: [
          { kind: "marsh", angle: 150, fraction: 0.55, radius: 100 },
          { kind: "river", angle: 30, fraction: 0.45, radius: 14 },
          { kind: "shoal", angle: 100, fraction: 0.8, radius: 70 },
        ],
      },
    ),
    island(
      "tern-haven",
      "Tern Haven",
      "port",
      "granite",
      { x: 57500, y: 33500 },
      6000,
      null,
      "A granite harbour on the windward edge, loud with terns.",
      {
        coast: coast([
          1.02, 1.0, 0.99, 0.97, 0.96, 0.96, 0.98, 1.0, 0.99, 0.99, 1.01, 1.05,
          1.07, 1.06, 1.01, 0.97, 0.95, 0.93, 0.92, 0.95, 1.01, 1.07, 1.09, 1.06,
        ]),
        terrain: [
          { kind: "hill", x: 680, y: 440, radius: 150 },
          { kind: "hill", x: 1000, y: 520, radius: 120 },
          { kind: "beach", x: 840, y: 800, radius: 100 },
        ],
        sites: [
          { id: "tern-haven-town", name: "Tern Haven", kind: "settlement", x: 790, y: 650, radius: 80 },
          { id: "tern-haven-anchorage", name: "The haven", kind: "anchorage", x: 900, y: 800, radius: 40 },
          { id: "tern-haven-rookery", name: "Tern rookery", kind: "lookout", x: 1060, y: 400, radius: 30 },
        ],
        anchorage: { x: 900, y: 800 },
        landing: { x: 840, y: 730 },
      },
      ["tern-haven"],
      {
        sites: [
          { id: "tern-haven-wreck", name: "Windward wreck", kind: "wreck", angle: 30, fraction: 0.65, radius: 30 },
          { id: "tern-haven-spring", name: "Granite spring", kind: "spring", angle: 220, fraction: 0.5, radius: 24 },
        ],
        terrain: [
          { kind: "hill", angle: 170, fraction: 0.5, radius: 100 },
          { kind: "forest", angle: 260, fraction: 0.5, radius: 90 },
          { kind: "shoal", angle: 120, fraction: 0.8, radius: 60 },
        ],
      },
    ),
    island(
      "sablecove",
      "Sablecove",
      "port",
      "volcanic",
      { x: 23500, y: 35000 },
      5800,
      null,
      "Black-sand beaches and a smoky foundry town.",
      {
        coast: coast([
          0.99, 0.98, 0.97, 0.96, 0.97, 0.99, 0.99, 0.99, 1.0, 1.03, 1.07, 1.08,
          1.04, 0.99, 0.95, 0.94, 0.93, 0.94, 0.98, 1.04, 1.08, 1.08, 1.03, 1.0,
        ]),
        terrain: [
          { kind: "mountain", x: 700, y: 420, radius: 160 },
          { kind: "hill", x: 980, y: 540, radius: 110 },
          { kind: "beach", x: 820, y: 810, radius: 120 },
        ],
        sites: [
          { id: "sablecove-town", name: "Sablecove", kind: "settlement", x: 790, y: 650, radius: 80 },
          { id: "sablecove-anchorage", name: "Black sand roads", kind: "anchorage", x: 890, y: 800, radius: 40 },
          { id: "sablecove-foundry", name: "Old foundry", kind: "ruin", x: 1060, y: 640, radius: 30 },
        ],
        anchorage: { x: 890, y: 800 },
        landing: { x: 830, y: 730 },
      },
      ["sablecove"],
      {
        sites: [
          { id: "sablecove-vent", name: "Steam vent", kind: "spring", angle: 250, fraction: 0.5, radius: 24 },
          { id: "sablecove-lookout", name: "Ash lookout", kind: "lookout", angle: 330, fraction: 0.6, radius: 26 },
        ],
        terrain: [
          { kind: "caldera", angle: 270, fraction: 0.35, radius: 110 },
          { kind: "hill", angle: 190, fraction: 0.55, radius: 90 },
          { kind: "shoal", angle: 110, fraction: 0.8, radius: 60 },
        ],
      },
    ),
    island(
      "highmoor",
      "Highmoor",
      "port",
      "alpine",
      { x: 5600, y: 21000 },
      6000,
      null,
      "Moorland farms under a cold peak, west of the Crown.",
      {
        coast: coast([
          0.99, 0.97, 0.96, 0.97, 0.99, 0.99, 0.99, 1.01, 1.04, 1.07, 1.06, 1.02,
          0.97, 0.95, 0.94, 0.94, 0.96, 1.0, 1.05, 1.08, 1.06, 1.02, 0.99, 0.99,
        ]),
        terrain: [
          { kind: "mountain", x: 700, y: 360, radius: 190 },
          { kind: "hill", x: 960, y: 480, radius: 130 },
          { kind: "forest", x: 520, y: 600, radius: 130 },
        ],
        sites: [
          { id: "highmoor-town", name: "Highmoor", kind: "settlement", x: 800, y: 650, radius: 84 },
          { id: "highmoor-anchorage", name: "Moor landing", kind: "anchorage", x: 900, y: 800, radius: 40 },
          { id: "highmoor-tarn", name: "Cold tarn", kind: "spring", x: 1040, y: 380, radius: 24 },
        ],
        anchorage: { x: 900, y: 800 },
        landing: { x: 840, y: 730 },
      },
      ["highmoor"],
      {
        sites: [
          { id: "highmoor-shieling", name: "Shepherd's shieling", kind: "camp", angle: 180, fraction: 0.55, radius: 30 },
          { id: "highmoor-cairn", name: "Peak cairn", kind: "lookout", angle: 280, fraction: 0.55, radius: 26 },
        ],
        terrain: [
          { kind: "hill", angle: 160, fraction: 0.5, radius: 100 },
          { kind: "forest", angle: 40, fraction: 0.55, radius: 90 },
          { kind: "beach", angle: 95, fraction: 0.75, radius: 60 },
        ],
      },
    ),
    island(
      "wreckers-teeth",
      "Wrecker's Teeth",
      "wild",
      "granite",
      { x: 48000, y: 22000 },
      4000,
      null,
      "A ring of reef and broken stone. Ships give it a wide berth.",
      {
        coast: coast([
          0.96, 0.95, 0.97, 0.98, 0.99, 1.0, 1.04, 1.09, 1.1, 1.05, 0.98, 0.93,
          0.92, 0.92, 0.93, 0.98, 1.04, 1.09, 1.09, 1.04, 1.0, 0.99, 0.99, 0.98,
        ]),
        terrain: [
          { kind: "hill", x: 760, y: 460, radius: 140 },
          { kind: "shoal", x: 960, y: 640, radius: 110 },
          { kind: "beach", x: 800, y: 780, radius: 90 },
        ],
        sites: [
          { id: "wreckers-teeth-hull", name: "The Grinning Hull", kind: "wreck", x: 700, y: 600, radius: 34 },
          { id: "wreckers-teeth-camp", name: "Wreckers' camp", kind: "camp", x: 900, y: 720, radius: 32 },
        ],
        anchorage: { x: 860, y: 840 },
        landing: { x: 820, y: 770 },
      },
      [],
      {
        sites: [
          { id: "wreckers-teeth-bell", name: "Bell of the Ardent", kind: "wreck", angle: 30, fraction: 0.6, radius: 30 },
          { id: "wreckers-teeth-tooth", name: "Tooth rock", kind: "lookout", angle: 250, fraction: 0.55, radius: 26 },
          { id: "wreckers-teeth-shed", name: "Salvage shed", kind: "ruin", angle: 150, fraction: 0.5, radius: 28 },
        ],
        terrain: [
          { kind: "hill", angle: 200, fraction: 0.5, radius: 90 },
          { kind: "shoal", angle: 80, fraction: 0.8, radius: 70 },
          { kind: "shoal", angle: 300, fraction: 0.8, radius: 60 },
        ],
      },
    ),
    island(
      "ashfall",
      "Ashfall",
      "wild",
      "volcanic",
      { x: 4400, y: 35500 },
      4200,
      null,
      "A smoking cinder cone. Nothing grows, and no one lands.",
      {
        coast: coast([
          0.96, 0.97, 0.99, 0.99, 1.02, 1.06, 1.09, 1.08, 1.01, 0.95, 0.92, 0.92,
          0.94, 0.96, 1.01, 1.06, 1.09, 1.06, 1.01, 0.99, 0.99, 0.99, 0.98, 0.96,
        ]),
        terrain: [
          { kind: "caldera", x: 780, y: 460, radius: 190 },
          { kind: "mountain", x: 560, y: 600, radius: 120 },
          { kind: "beach", x: 840, y: 800, radius: 90 },
        ],
        sites: [
          { id: "ashfall-vent", name: "Sulphur vent", kind: "spring", x: 960, y: 560, radius: 26 },
          { id: "ashfall-wreck", name: "Scorched keel", kind: "wreck", x: 700, y: 720, radius: 30 },
        ],
        anchorage: { x: 860, y: 850 },
        landing: { x: 820, y: 780 },
      },
      [],
      {
        sites: [
          { id: "ashfall-rim", name: "Crater rim", kind: "lookout", angle: 270, fraction: 0.4, radius: 26 },
          { id: "ashfall-tube", name: "Lava tube", kind: "camp", angle: 20, fraction: 0.6, radius: 28 },
          { id: "ashfall-glass", name: "Glass field", kind: "ruin", angle: 160, fraction: 0.55, radius: 28 },
        ],
        terrain: [
          { kind: "hill", angle: 330, fraction: 0.6, radius: 80 },
          { kind: "mountain", angle: 200, fraction: 0.5, radius: 90 },
          { kind: "shoal", angle: 110, fraction: 0.8, radius: 60 },
        ],
      },
    ),
    island(
      "fernholm",
      "Fernholm",
      "wild",
      "verdant",
      { x: 22000, y: 17500 },
      4600,
      null,
      "Fern forest and fresh springs. Charted, never settled.",
      {
        coast: coast([
          0.98, 0.99, 1.01, 1.04, 1.07, 1.08, 1.04, 0.98, 0.94, 0.93, 0.95, 0.96,
          0.99, 1.03, 1.06, 1.06, 1.03, 1.0, 0.99, 1.0, 0.99, 0.97, 0.96, 0.96,
        ]),
        terrain: [
          { kind: "forest", x: 660, y: 500, radius: 180 },
          { kind: "forest", x: 980, y: 560, radius: 140 },
          { kind: "river", x: 820, y: 640, radius: 14 },
        ],
        sites: [
          { id: "fernholm-spring", name: "Fern spring", kind: "spring", x: 820, y: 460, radius: 26 },
          { id: "fernholm-beach", name: "Quiet beach", kind: "anchorage", x: 880, y: 790, radius: 36 },
        ],
        anchorage: { x: 880, y: 820 },
        landing: { x: 830, y: 750 },
      },
      [],
      {
        sites: [
          { id: "fernholm-ruin", name: "Mossed chapel", kind: "ruin", angle: 30, fraction: 0.55, radius: 28 },
          { id: "fernholm-camp", name: "Fernhunters' camp", kind: "camp", angle: 190, fraction: 0.5, radius: 30 },
          { id: "fernholm-lookout", name: "Canopy lookout", kind: "lookout", angle: 290, fraction: 0.6, radius: 26 },
        ],
        terrain: [
          { kind: "hill", angle: 250, fraction: 0.5, radius: 90 },
          { kind: "marsh", angle: 140, fraction: 0.55, radius: 80 },
          { kind: "beach", angle: 95, fraction: 0.75, radius: 60 },
        ],
      },
    ),
  ],
  lanes: [
    { id: "crown-run", name: "The Crown Run", kind: "trunk", from: "crown-harbor", to: "lanternfall", waypoints: [{ x: 24000, y: 13600 }, { x: 34000, y: 17000 }, { x: 36500, y: 19400 }] },
    { id: "glass-strait", name: "The Glass Strait", kind: "trunk", from: "lanternfall", to: "glassport", waypoints: [{ x: 45500, y: 17300 }, { x: 50500, y: 14200 }] },
    { id: "verdant-run", name: "Verdant Run", kind: "route", from: "lanternfall", to: "verdant-cay", waypoints: [{ x: 38000, y: 23500 }, { x: 35000, y: 29000 }] },
    { id: "cay-passage", name: "Cay Passage", kind: "route", from: "crown-harbor", to: "verdant-cay", waypoints: [{ x: 16500, y: 20000 }, { x: 24500, y: 25500 }, { x: 27500, y: 29200 }] },
    { id: "ember-passage", name: "The Ember Passage", kind: "trunk", from: "cinder-key", to: "verdant-cay", waypoints: [{ x: 18500, y: 31500 }, { x: 27500, y: 29500 }] },
    { id: "sable-run", name: "Sable Run", kind: "route", from: "cinder-key", to: "sablecove", waypoints: [{ x: 16500, y: 36800 }] },
    { id: "southern-run", name: "The Southern Run", kind: "trunk", from: "verdant-cay", to: "saltwick", waypoints: [{ x: 37000, y: 31000 }, { x: 39500, y: 36900 }] },
    { id: "salt-road", name: "Salt Road", kind: "route", from: "sablecove", to: "saltwick", waypoints: [{ x: 32000, y: 38600 }, { x: 39500, y: 37300 }] },
    { id: "windward-run", name: "The Windward Run", kind: "trunk", from: "saltwick", to: "tern-haven", waypoints: [{ x: 51000, y: 37300 }] },
    { id: "east-reach", name: "East Reach", kind: "route", from: "glassport", to: "tern-haven", waypoints: [{ x: 60500, y: 15000 }, { x: 62000, y: 22000 }, { x: 62300, y: 30500 }, { x: 61800, y: 37300 }] },
    { id: "highmoor-road", name: "Highmoor Road", kind: "route", from: "highmoor", to: "crown-harbor", waypoints: [{ x: 10500, y: 21500 }] },
    { id: "west-run", name: "West Run", kind: "route", from: "highmoor", to: "cinder-key", waypoints: [{ x: 7700, y: 26000 }] },
  ],
  shoals: [
    // The Northern Shoals: why there is no direct run from the Crown to Glassport.
    { x: 24000, y: 4200, radiusX: 2600, radiusY: 1300 },
    { x: 36500, y: 3800, radiusX: 3200, radiusY: 1200 },
    { x: 33500, y: 9000, radiusX: 2200, radiusY: 1000 },
    { x: 43500, y: 5000, radiusX: 2000, radiusY: 1100 },
    // The reef that gives Wrecker's Teeth its name.
    { x: 48000, y: 22000, radiusX: 3600, radiusY: 2600 },
    // Ember Reach shallows.
    { x: 4300, y: 29000, radiusX: 1600, radiusY: 1100 },
    { x: 17500, y: 39000, radiusX: 2600, radiusY: 900 },
  ],
  deeps: [
    { x: 45000, y: 27500, radiusX: 9000, radiusY: 5000 },
    { x: 20000, y: 25500, radiusX: 6000, radiusY: 3500 },
    { x: 60000, y: 12000, radiusX: 5000, radiusY: 6000 },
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

/**
 * Where a ship lies at anchor off a port on the chart, in world units: the
 * harbour mouth of the island's art. `dockWorld` in app/world.luau is the same
 * point.
 */
export function chartDock(island: AtlasIsland): AtlasPoint {
  return { x: island.position.x + island.width * 0.16, y: island.position.y + island.width * 0.22 };
}

/**
 * Open water off a harbour, south of the dock and clear of the shore: the
 * harbour mouth, where the channel out of the dock meets the sailing ring.
 */
export function chartRoads(island: AtlasIsland): AtlasPoint {
  return { x: island.position.x + island.width * 0.16, y: island.position.y + island.width * 0.5 };
}

/**
 * Island waters: the island's hit shape at this scale, radii 0.88w by 0.64w.
 * Inside them a ship runs on the live clock and can be intercepted; outside,
 * on a lane, it cannot (docs/design/three-map-states.md). 1.6 is the largest
 * scale at which no two waters on the Tier 1 sea touch.
 */
export const WATERS_SCALE = 1.6;

/**
 * The ring a ship sails inside its waters, between the shore and the waters
 * edge, as fractions of the island's width. It clears the island's hit shape
 * with room to spare, so a path along it never runs aground.
 */
export const SAILING_RING = { x: 0.72, y: 0.52 };

export function islandWaters(island: AtlasIsland): AtlasWater {
  const hit = islandHitRadius(island);
  return { x: island.position.x, y: island.position.y, radiusX: hit.x * WATERS_SCALE, radiusY: hit.y * WATERS_SCALE };
}

export function inWaters(island: AtlasIsland, point: AtlasPoint, slack = 1): boolean {
  const waters = islandWaters(island);
  return ((point.x - waters.x) / (waters.radiusX * slack)) ** 2 + ((point.y - waters.y) / (waters.radiusY * slack)) ** 2 <= 1;
}

/** The island whose waters cover a world point, or `undefined` on the open sea. */
export function watersAt(atlas: WorldAtlas, point: AtlasPoint): AtlasIsland | undefined {
  return atlas.islands.find((island) => inWaters(island, point));
}

/** Elliptical bearing of a point from an island's centre, measured on its waters. */
function watersBearing(island: AtlasIsland, point: AtlasPoint): number {
  const waters = islandWaters(island);
  return Math.atan2((point.y - waters.y) / waters.radiusY, (point.x - waters.x) / waters.radiusX);
}

function ringPoint(island: AtlasIsland, bearing: number): AtlasPoint {
  return {
    x: island.position.x + Math.cos(bearing) * island.width * SAILING_RING.x,
    y: island.position.y + Math.sin(bearing) * island.width * SAILING_RING.y,
  };
}

/**
 * Where a lane meets an island's waters: the point on the waters edge facing
 * `toward`, the lane's nearest waypoint. A passage on the lane clock begins and
 * ends here; inside, the ship is on the live clock.
 */
export function laneGate(island: AtlasIsland, toward: AtlasPoint): AtlasPoint {
  const waters = islandWaters(island);
  const bearing = watersBearing(island, toward);
  return { x: waters.x + Math.cos(bearing) * waters.radiusX, y: waters.y + Math.sin(bearing) * waters.radiusY };
}

/** The points a lane's curve passes through: a gate at each end and the waypoints between. */
export function laneControlPoints(atlas: WorldAtlas, lane: AtlasLane): AtlasPoint[] {
  const from = findIsland(atlas, lane.from);
  const to = findIsland(atlas, lane.to);
  if (from === undefined || to === undefined) throw new Error(`lane ${lane.id} joins a shore the atlas does not chart`);
  if (lane.waypoints.length === 0) throw new Error(`lane ${lane.id} needs a waypoint to face its gates`);
  return [laneGate(from, lane.waypoints[0]!), ...lane.waypoints, laneGate(to, lane.waypoints.at(-1)!)];
}

/**
 * The two sea clocks at 1x, world units a second (decisions 10 and 11): the
 * lane clock between gates and the live clock inside waters. Both are dials.
 * The chart weights a passage's progress by them, so a ship clears the waters
 * in moments and spends her passage on the lanes.
 */
export const LANE_RATE = 10;
export const LIVE_RATE = 200;

/** Seconds at 1x for a passage: its lane stretch on the lane clock, its waters on the live clock. */
export function passageSeconds(route: SeaRoute): number {
  return route.laneLength / LANE_RATE + route.watersLength / LIVE_RATE;
}

/** One step of arc along the sailing ring, radians. `RING_STEP` in app/world.luau matches it. */
export const RING_STEP = Math.PI / 18;

/**
 * The live path inside an island's waters between two points, each either the
 * dock or a gate: out of the harbour to its mouth, round the sailing ring the
 * shorter way, and out to the gate. The island's own waters keep it clear of
 * the shore. `watersPath` in app/world.luau is the same path.
 */
export function watersPath(island: AtlasIsland, from: AtlasPoint, to: AtlasPoint): AtlasPoint[] {
  const dock = chartDock(island);
  const isDock = (point: AtlasPoint) => point.x === dock.x && point.y === dock.y;
  const mouth = watersBearing(island, chartRoads(island));
  const start = isDock(from) ? mouth : watersBearing(island, from);
  const finish = isDock(to) ? mouth : watersBearing(island, to);
  let turn = finish - start;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn <= -Math.PI) turn += Math.PI * 2;
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / RING_STEP));
  const path: AtlasPoint[] = [from];
  for (let k = 0; k <= steps; k += 1) path.push(ringPoint(island, start + (turn * k) / steps));
  path.push(to);
  return path;
}

/** Samples per span between two control points. `LANE_STEPS` in app/world.luau matches it. */
export const LANE_STEPS = 12;

/**
 * The curve a ship follows along a lane: a uniform Catmull-Rom spline through
 * the control points, so it passes through every waypoint. `laneCurve` in
 * app/world.luau evaluates the same spline from the same points.
 */
export function laneCurve(atlas: WorldAtlas, lane: AtlasLane, steps = LANE_STEPS): AtlasPoint[] {
  return catmullRom(laneControlPoints(atlas, lane), steps);
}

export function catmullRom(points: AtlasPoint[], steps: number): AtlasPoint[] {
  if (points.length < 2) return points.slice();
  const out: AtlasPoint[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(i - 1, 0)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(i + 2, points.length - 1)]!;
    for (let k = 1; k <= steps; k += 1) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const along = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: along(p0.x, p1.x, p2.x, p3.x), y: along(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

export function polylineLength(points: AtlasPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return total;
}

/** One lane of a passage, and whether it is sailed from its `to` end. */
export interface RouteLeg {
  laneId: string;
  reversed: boolean;
}

/** One stretch of a passage: live inside an island's waters, or on a lane between gates. */
export type RouteStage =
  | { kind: "waters"; islandId: string; points: AtlasPoint[]; length: number }
  | { kind: "lane"; laneId: string; reversed: boolean; points: AtlasPoint[]; length: number };

/** A passage between two ports over the trade lanes, dock to dock. */
export interface SeaRoute {
  from: string;
  to: string;
  legs: RouteLeg[];
  /**
   * Waters and lanes in order: out of the first port's waters, each lane, the
   * waters of every port passed through, and into the last port's waters.
   */
  stages: RouteStage[];
  /** The path a ship follows, world units: dock, waters, lanes, waters, dock. */
  points: AtlasPoint[];
  /** World units along `points`. */
  length: number;
  /** World units on the lane clock: the open sea between gates. */
  laneLength: number;
  /** World units on the live clock: inside island waters. */
  watersLength: number;
}

/**
 * The shortest passage between two ports over the trade lanes. Ships keep to
 * the lanes, so this is the route the chart draws a ship on, and the distance
 * a passage between the two should take. `undefined` when no lane reaches
 * either port, or both are the same.
 */
export function seaRoute(atlas: WorldAtlas, fromId: string, toId: string): SeaRoute | undefined {
  const from = findIsland(atlas, fromId);
  const to = findIsland(atlas, toId);
  if (from === undefined || to === undefined || fromId === toId) return undefined;
  const lengths = new Map(atlas.lanes.map((lane) => [lane.id, polylineLength(laneCurve(atlas, lane))]));
  // Dijkstra over ports. Nine ports and a dozen lanes: a linear scan is plenty.
  const best = new Map<string, number>([[fromId, 0]]);
  const via = new Map<string, { port: string; leg: RouteLeg }>();
  const done = new Set<string>();
  for (;;) {
    let port: string | undefined;
    for (const [id, distance] of best) {
      if (!done.has(id) && (port === undefined || distance < best.get(port)!)) port = id;
    }
    if (port === undefined || port === toId) break;
    done.add(port);
    for (const lane of atlas.lanes) {
      if (lane.from !== port && lane.to !== port) continue;
      const reversed = lane.to === port;
      const next = reversed ? lane.from : lane.to;
      const distance = best.get(port)! + lengths.get(lane.id)!;
      if (distance < (best.get(next) ?? Infinity)) {
        best.set(next, distance);
        via.set(next, { port, leg: { laneId: lane.id, reversed } });
      }
    }
  }
  if (!best.has(toId)) return undefined;
  const legs: RouteLeg[] = [];
  for (let port = toId; port !== fromId; port = via.get(port)!.port) legs.unshift(via.get(port)!.leg);

  const stages: RouteStage[] = [];
  let here = from;
  let at = chartDock(from);
  for (const leg of legs) {
    const lane = atlas.lanes.find((entry) => entry.id === leg.laneId)!;
    const curve = laneCurve(atlas, lane);
    if (leg.reversed) curve.reverse();
    const inside = watersPath(here, at, curve[0]!);
    stages.push({ kind: "waters", islandId: here.id, points: inside, length: polylineLength(inside) });
    stages.push({ kind: "lane", laneId: lane.id, reversed: leg.reversed, points: curve, length: polylineLength(curve) });
    here = findIsland(atlas, leg.reversed ? lane.from : lane.to)!;
    at = curve.at(-1)!;
  }
  const last = watersPath(to, at, chartDock(to));
  stages.push({ kind: "waters", islandId: to.id, points: last, length: polylineLength(last) });

  const points: AtlasPoint[] = [];
  for (const stage of stages) points.push(...(points.length === 0 ? stage.points : stage.points.slice(1)));
  const sum = (kind: RouteStage["kind"]) => stages.filter((stage) => stage.kind === kind).reduce((total, stage) => total + stage.length, 0);
  return {
    from: fromId,
    to: toId,
    legs,
    stages,
    points,
    length: polylineLength(points),
    laneLength: sum("lane"),
    watersLength: sum("waters"),
  };
}

/** True when a world point lies in one of the atlas's shoals. */
export function inShoal(atlas: WorldAtlas, point: AtlasPoint): boolean {
  return atlas.shoals.some((shoal) =>
    ((point.x - shoal.x) / shoal.radiusX) ** 2 + ((point.y - shoal.y) / shoal.radiusY) ** 2 <= 1,
  );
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
  version: 2;
  size: AtlasSize;
  regions: AtlasRegion[];
  /**
   * `inWorld` is false for a charted port whose settlement the world has not
   * seeded yet: drawn on the chart, but no passage can be booked to it.
   */
  islands: Array<AtlasIsland & { local: IslandMap; inWorld: boolean }>;
  lanes: AtlasLane[];
  shoals: AtlasWater[];
  deeps: AtlasWater[];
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

  const known = new Set(facts.settlementIds);
  return {
    version: 2,
    size: atlas.size,
    regions: atlas.regions,
    islands: atlas.islands.map((entry) => ({
      ...entry,
      local: entry.map,
      inWorld: entry.settlementIds.some((id) => known.has(id)),
    })),
    lanes: atlas.lanes,
    shoals: atlas.shoals,
    deeps: atlas.deeps,
    settlements,
    player,
    unplacedSettlementIds,
  };
}

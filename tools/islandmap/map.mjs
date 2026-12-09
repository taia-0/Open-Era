/**
 * Island map art: one 1600 x 1100 SVG per shore, drawn from the atlas so the
 * coastline, every terrain patch, every site, the anchorage and the landing
 * sit exactly where the script expects them.
 *
 *   node --experimental-strip-types tools/islandmap/map.mjs [--island=<id>] [--out=dir]
 *
 * Writes `<id>-map.svg` per island (default docs/assets/islandmap) and prints
 * the harbour table that `app/world.luau` keeps the captain out of the water
 * with. Each SVG is converted once with `rive svg` into `app/art/<id>-map.rml`
 * (artboards `CrownHarborMap` … `BrinewatchMap`); see app/art/provenance.json.
 *
 * Contract (app/HANDOFF.md, Part A §2): base units are map units / 10; the
 * shore is the atlas `coast` samples on an ellipse centred (800, 550) with
 * rx 672, ry 462; land fills the 0.93 shell and never passes the 1.0 shell.
 * The look is a plan-view map with three-quarter glyphs (peaks, trees and
 * houses stand up the screen), lit from the upper left, inked in navy, in a
 * palette sampled from the chart art. Islands in KIT_STYLE draw their town,
 * forests, peaks and lone trees with the hand-drawn kit cut from the chart
 * art (kit.mjs), at the captain's scale; the rest use the recipe glyphs.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WORLD_ATLAS } from "../../src/world/atlas.ts";
import * as G from "./geometry.mjs";
import * as Y from "./glyphs.mjs";
import { PALETTES } from "./palettes.mjs";
import { kitPiece, placeKit, stampKit } from "./kit.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? "true"];
  }),
);
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = resolve(root, args.out ?? "docs/assets/islandmap");

export const ARTBOARDS = {
  "crown-harbor": "CrownHarborMap",
  "verdant-cay": "VerdantCayMap",
  "cinder-key": "CinderKeyMap",
  glassport: "GlassportMap",
  "gulls-rest": "GullsRestMap",
  brinewatch: "BrinewatchMap",
};

/**
 * The kit pieces an island is drawn with (kit.mjs). The captain stands about
 * 29 map px tall, so a kit house is 34-40 px wide and a tree 20-28.
 */
/**
 * `forest` stamps one tree by its shapes: `under` (trunks) once beneath the
 * whole forest, `crown` row by row in two alternating paths, `top` (a snow
 * cap, a highlight) on a `share` of the trees, unstroked; `split` draws each
 * half-row's tops with its crowns, for tops wide enough to cross a neighbour.
 */
const SNOW_FOREST = { tree: "snowPine", under: [2], crown: 0, top: [1], share: 0.35 };
const PINE_FOREST = { tree: "greenPine", under: [1], crown: 0, top: [], share: 0 };
const ROUND_FOREST = { tree: "roundTree", under: [1], crown: 2, top: [], share: 0 };
const ROCKS = ["boulder", "boulders"];
const KIT_STYLE = {
  "crown-harbor": {
    houses: ["houseBlueA", "houseBlueB", "houseBlueC", "houseBlueD"],
    keep: "castle",
    keepScale: 1.15,
    trees: ["pine", "pine", "snowPine"],
    forest: SNOW_FOREST,
    peak: "snowPeak",
    tower: "stoneTower",
    dock: ["crownDock", "verdantDock"],
    rocks: ROCKS,
  },
  "verdant-cay": {
    houses: ["houseOrangeA", "houseOrangeB", "houseOrangeC", "houseLong"],
    landmark: "chapel",
    keep: "stoneTower",
    keepScale: 0.46,
    trees: ["roundTree", "roundTree", "greenPine"],
    forest: ROUND_FOREST,
    tower: "stoneTower",
    dock: ["verdantDock"],
    rocks: ROCKS,
  },
  "cinder-key": {
    houses: ["houseRedA", "houseRedB"],
    keep: "watchtower",
    keepScale: 0.36,
    trees: ["greenPine"],
    forest: PINE_FOREST,
    tower: "watchtower",
    dock: ["cinderDock", "verdantDock"],
    rocks: ROCKS,
  },
  glassport: {
    houses: ["houseBlueA", "houseBlueB", "houseBlueC", "houseBlueD"],
    landmark: "chapel",
    trees: ["roundTree", "greenPine"],
    forest: ROUND_FOREST,
    tower: "stoneTower",
    dock: ["crownDock", "verdantDock"],
    rocks: ROCKS,
  },
  "gulls-rest": { trees: ["greenPine"], forest: PINE_FOREST, tower: "stoneTower", dock: ["cinderDock", "verdantDock"], rocks: ROCKS },
  brinewatch: { trees: ["greenPine", "roundTree"], forest: PINE_FOREST, dock: ["verdantDock"], rocks: ROCKS },
};

const { CX, CY } = G;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const base = (p) => [p.x / G.BASE, p.y / G.BASE];

/**
 * The harbour: a round basin on the anchorage, opening to the sea along the
 * bearing from the island centre, sized to keep clear of every site and to
 * put the landing on its rim.
 */
function harbourOf(map, anchor, landing, sites) {
  let r = Math.min(66, dist(anchor, landing) - 20);
  for (const s of sites) {
    if (dist(s.at, anchor) < 1) continue;
    r = Math.min(r, dist(s.at, anchor) - s.r - 8);
  }
  r = Math.max(34, r);
  const angle = Math.atan2(anchor[1] - CY, anchor[0] - CX);
  const reach = G.coastAt(map, angle) * 1.12;
  const mouth = [CX + Math.cos(angle) * reach, CY + Math.sin(angle) * reach];
  // The channel widens toward the sea, like an estuary: w at the basin,
  // w * FLARE at the mouth.
  const probe = { at: anchor, mouth, w: r * 0.55 };
  for (const s of sites) {
    if (dist(s.at, anchor) < 1) continue;
    const { d, t } = channel(probe, s.at);
    probe.w = Math.min(probe.w, (d - s.r - 6) / (1 + (FLARE - 1) * t));
  }
  const w = Math.max(18, probe.w);
  return { at: anchor, r, mouth, w, angle };
}

const FLARE = 2.4;

/** Distance from p to the channel's centre line, and how far along it (0..1). */
function channel(h, p) {
  const dx = h.mouth[0] - h.at[0];
  const dy = h.mouth[1] - h.at[1];
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - h.at[0]) * dx + (p[1] - h.at[1]) * dy) / len2));
  return { d: Math.hypot(p[0] - (h.at[0] + dx * t), p[1] - (h.at[1] + dy * t)), t };
}

function inHarbour(h, p, grow = 0) {
  if (dist(p, h.at) < h.r + grow) return true;
  const { d, t } = channel(h, p);
  return d < h.w * (1 + (FLARE - 1) * t) + grow;
}

/** The harbour outline at a growth, as a star polygon about the anchorage. */
function harbourShape(map, h, grow, shellK, random) {
  const w = G.wobble(random, 0.12, 4);
  const points = [];
  const steps = 240;
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let t = (h.r + grow) * w(a);
    // Walk out along the ray while still inside the channel.
    let s = 1;
    while (s < 900) {
      const p = [h.at[0] + dx * s, h.at[1] + dy * s];
      const c = channel(h, p);
      if (c.d >= (h.w * (1 + (FLARE - 1) * c.t) + grow) * w(a + 1.3)) break;
      s += 2;
    }
    t = Math.max(t, s - 2);
    points.push([h.at[0] + dx * t, h.at[1] + dy * t]);
  }
  return G.resample(G.clampToShell(map, points, shellK), 5);
}

function compose(island) {
  const P = PALETTES[island.biome];
  const kit = KIT_STYLE[island.id];
  const map = island.map;
  const random = G.rng(G.hashSeed(island.id));
  const anchor = base(map.anchorage);
  const landing = base(map.landing);
  const sites = map.sites.map((s) => ({ ...s, at: base(s), r: s.radius / G.BASE, lower: s.name.toLowerCase() }));
  const terrain = map.terrain.map((t) => ({ ...t, at: base(t), r: t.radius / G.BASE }));
  const town = sites.find((s) => s.kind === "settlement");
  const harbour = harbourOf(map, anchor, landing, sites);

  const layers = { water: [], coast: [], land: [], ground: [], paths: [], harbour: [], masses: [] };
  const objects = [];
  const add = (layer, ...items) => layers[layer].push(...items);
  const object = (y, parts) => objects.push({ y, parts });

  // ---- Reserved ground: towns, sites, the harbour and the landing stay clear.
  const reserved = [];
  if (town) reserved.push({ at: town.at, r: town.r * 1.08 });
  for (const s of sites) if (s !== town) reserved.push({ at: s.at, r: Math.max(16, s.r * 0.85) });
  reserved.push({ at: harbour.at, r: harbour.r + 12 });
  for (let t = 0; t <= 1; t += 0.08) {
    reserved.push({ at: [harbour.at[0] + (harbour.mouth[0] - harbour.at[0]) * t, harbour.at[1] + (harbour.mouth[1] - harbour.at[1]) * t], r: harbour.w * (1 + (FLARE - 1) * t) + 10 });
  }
  reserved.push({ at: landing, r: 14 });
  const onLand = (p, k = 0.88) => G.shoreFraction(map, p) < k;
  const freeAt = (p, pad = 0) => onLand(p) && reserved.every((c) => dist(p, c.at) > c.r + pad);
  const boxClear = (x0, y0, x1, y1) =>
    reserved.every((c) => {
      const nx = Math.max(x0, Math.min(c.at[0], x1));
      const ny = Math.max(y0, Math.min(c.at[1], y1));
      return Math.hypot(nx - c.at[0], ny - c.at[1]) > c.r * 0.9;
    });

  // Areas painted as ground that small scatter (tufts, lone trees) avoids.
  const covered = [];
  const isCovered = (p) => covered.some((poly) => G.insidePolygon(poly, p));

  // ---- Water and shore shells.
  add("water", { d: G.smoothD(G.shell(map, 1.14, 120)), fill: P.shoalFar });
  add("water", { d: G.smoothD(G.shell(map, 1.07, 160)), fill: P.shoal });
  for (const t of terrain.filter((t) => t.kind === "shoal" && G.shoreFraction(map, t.at) >= 0.75)) {
    add("water", { d: G.smoothD(G.blob(t.at[0], t.at[1], t.r * 1.2, t.r * 0.8, random, 0.25)), fill: P.shoalLight });
  }
  // Wave crests in the shallows.
  for (let i = 0; i < 26; i += 1) {
    const a = random.range(0, Math.PI * 2);
    const r = G.coastAt(map, a) * random.range(1.03, 1.11);
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    if (inHarbour(harbour, [x, y], 30)) continue;
    const s = random.range(5, 9);
    add("water", { d: `M${(x - s).toFixed(1)} ${y.toFixed(1)}Q${x.toFixed(1)} ${(y - s * 0.6).toFixed(1)} ${(x + s).toFixed(1)} ${y.toFixed(1)}`, stroke: P.foam, width: 1.2 });
  }
  add("coast", { d: G.smoothD(G.shell(map, 1.015, 160)), stroke: P.foam, width: 2.4 });
  add("coast", { d: G.smoothD(G.shell(map, 1.0, 180)), fill: P.wetSand });
  add("coast", { d: G.smoothD(G.shell(map, 0.975, 180)), fill: P.sand });

  // ---- Cliffs on the south-facing shore, broken by beaches and the harbour.
  const landShell = G.shell(map, 0.93, 240);
  if (P.cliffs) {
    const gaps = [];
    for (const t of terrain.filter((t) => t.kind === "beach")) {
      const { angle, distance } = G.polar(t.at);
      gaps.push([angle, Math.asin(Math.min(1, t.r / Math.max(distance, t.r))) + 0.12]);
    }
    gaps.push([harbour.angle, Math.atan2(harbour.w + 40, G.coastAt(map, harbour.angle)) + 0.1]);
    for (const s of sites.filter((s) => s.kind === "anchorage" || s.kind === "wreck")) {
      const { angle } = G.polar(s.at);
      gaps.push([angle, 0.22]);
    }
    const near = (a, [c, half]) => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) < half;
    let run = [];
    const flush = () => {
      if (run.length > 6) {
        const top = run.map((p) => p.point);
        const bottom = run.map((p, i) => {
          const fade = Math.min(1, i / 4, (run.length - 1 - i) / 4);
          return [p.point[0], p.point[1] + p.height * fade];
        });
        const band = G.clampToShell(map, [...top, ...bottom.reverse()], 0.995);
        add("land", { d: G.polyD(band), fill: P.rockShade, stroke: P.ink, width: kit ? 1.6 : 1 });
        if (kit) {
          // Slate faces, as in the chart art: lit planes leaning into the
          // light, dark clefts between them.
          let lit = "";
          let clefts = "";
          for (let i = 1; i < run.length - 3; i += 2 + Math.floor(random() * 3)) {
            const j = Math.min(run.length - 2, i + 1 + Math.floor(random() * 2));
            const down = (k, t) => [run[k].point[0], run[k].point[1] + run[k].height * Math.min(1, k / 4, (run.length - 1 - k) / 4) * t];
            const face = G.clampToShell(map, [down(i, 0.1), down(j, 0.1), down(j, random.range(0.55, 0.85)), down(i, random.range(0.75, 0.95))], 0.99);
            lit += G.polyD(face);
            const [x, y] = down(j, 0.15);
            const [, yb] = down(j, 0.9);
            clefts += `M${x.toFixed(1)} ${y.toFixed(1)}L${(x + random.range(-1.2, 1.2)).toFixed(1)} ${yb.toFixed(1)}`;
          }
          add("land", { d: lit || "M0 0", fill: P.rock });
          add("land", { d: clefts || "M0 0", stroke: P.ink, width: 1.1 });
        }
        let cracks = "";
        for (let i = 2; i < run.length - 2; i += 3) {
          const [x, y] = run[i].point;
          const h = run[i].height * random.range(0.5, 0.9);
          cracks += `M${x.toFixed(1)} ${(y + 1).toFixed(1)}L${(x + random.range(-1.5, 1.5)).toFixed(1)} ${(y + h).toFixed(1)}`;
        }
        add("land", { d: cracks, stroke: P.rock, width: 1.4 });
      }
      run = [];
    };
    for (let i = 0; i < landShell.length; i += 1) {
      const a = (i / landShell.length) * Math.PI * 2;
      const facing = Math.sin(a);
      const ok = facing > 0.25 && !gaps.some((g) => near(a, g));
      // The captain walks no further than 0.9 of the coast (sea.luau
      // landPoint), so a tall kit cliff over the sand never meets his feet.
      if (ok) run.push({ point: landShell[i], height: (kit ? 10 + 20 * facing : 6 + 9 * facing) * (0.8 + 0.4 * Math.sin(a * 7)) });
      else flush();
    }
    flush();
  }

  // ---- Land.
  add("land", { d: G.smoothD(landShell), fill: P.land, stroke: P.landEdge, width: 1.4 });
  // Large soft meadows break up the flat ground.
  for (let i = 0; i < 7; i += 1) {
    const a = random.range(0, Math.PI * 2);
    const r = G.coastAt(map, a) * random.range(0.15, 0.7);
    const at = [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
    const shape = G.clampToShell(map, G.blob(at[0], at[1], random.range(70, 140), random.range(40, 80), random, 0.3), 0.9);
    add("land", { d: G.smoothD(shape), fill: i % 2 ? P.meadow : P.meadowDark });
  }
  for (const t of terrain.filter((t) => t.kind === "beach")) {
    const shape = G.clampToShell(map, G.blob(t.at[0], t.at[1], t.r, t.r * 0.62, random, 0.22), 0.985);
    add("land", { d: G.smoothD(shape), fill: P.sand });
  }

  // ---- Biome ground.
  const mountains = terrain.filter((t) => t.kind === "mountain");
  if (island.biome === "alpine") {
    for (const t of mountains) {
      const shape = G.carvedBlob(t.at[0], t.at[1] + t.r * 0.05, t.r * 1.1, t.r * 0.72, random, (p) => !onLand(p, 0.9) || !freeAt(p, 4), 0.32);
      add("ground", { d: G.cloudD(shape, 22, 0.28), fill: P.ground, stroke: P.groundShade, width: 1.6 });
      covered.push(shape);
    }
  }
  if (island.biome === "volcanic") {
    for (const t of terrain.filter((t) => t.kind === "caldera" || t.kind === "mountain")) {
      const shape = G.carvedBlob(t.at[0], t.at[1] + t.r * 0.1, t.r * 0.95, t.r * 0.62, random, (p) => !onLand(p, 0.9) || !freeAt(p, 6), 0.32);
      add("ground", { d: G.smoothD(shape), fill: P.ground, stroke: P.groundShade, width: 1.2 });
      covered.push(shape);
    }
  }
  if (island.biome === "granite") {
    // Heather moor in broad patches.
    for (let i = 0; i < 6; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const r = G.coastAt(map, a) * random.range(0.2, 0.7);
      const at = [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
      const shape = G.carvedBlob(at[0], at[1], random.range(80, 150), random.range(50, 90), random, (p) => !onLand(p, 0.88) || !freeAt(p, 4), 0.3);
      add("ground", { d: G.cloudD(shape, 18, 0.25), fill: P.heath });
      let flecks = "";
      for (const q of G.scatter(random, G.bounds(shape), 40, 12, (q) => G.insidePolygon(shape, q))) flecks += `M${(q[0] - 2).toFixed(1)} ${q[1].toFixed(1)}L${(q[0] + 2).toFixed(1)} ${(q[1] - 1).toFixed(1)}`;
      add("ground", { d: flecks || "M0 0", stroke: P.heathShade, width: 1.6 });
    }
    // Raised granite slabs: a lit top over a shaded face.
    for (let i = 0; i < 30; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const at = [CX + Math.cos(a) * G.coastAt(map, a) * random.range(0.1, 0.84), CY + Math.sin(a) * G.coastAt(map, a) * random.range(0.1, 0.84)];
      if (!freeAt(at, 20)) continue;
      const shape = G.blob(at[0], at[1], random.range(14, 36), random.range(8, 18), random, 0.3, 24);
      const lift = random.range(3, 6);
      object(at[1] + 8, [
        { d: G.smoothD(shape.map(([x, y]) => [x, y + lift])), fill: P.rockShade, stroke: P.ink, width: 0.9 },
        { d: G.smoothD(shape), fill: P.ground, stroke: P.ink, width: 0.9 },
        { d: `M${(at[0] - 8).toFixed(1)} ${(at[1] - 2).toFixed(1)}L${(at[0] - 1).toFixed(1)} ${(at[1] + 1).toFixed(1)}L${(at[0] + 6).toFixed(1)} ${(at[1] - 3).toFixed(1)}`, stroke: P.rockShade, width: 0.9 },
      ]);
      covered.push(shape);
    }
  }
  // Driftwood on the beaches of the wild shores.
  if (!town) {
    for (let i = 0; i < 18; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const r = G.coastAt(map, a) * random.range(0.945, 0.965);
      const p = [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
      if (inHarbour(harbour, p, 12)) continue;
      const len = random.range(7, 14);
      const tilt = a + Math.PI / 2 + random.range(-0.4, 0.4);
      const e = [p[0] + Math.cos(tilt) * len, p[1] + Math.sin(tilt) * len];
      add("ground", { d: G.polyD([p, e], false), stroke: P.ink, width: 3.4 });
      add("ground", { d: G.polyD([p, e], false), stroke: P.wood, width: 2 });
    }
  }
  // Reed beds ring the marsh and the lagoon; the tidal flats, drawn next,
  // paint over their middles.
  const lagoons = terrain.filter((t) => t.kind === "shoal" && G.shoreFraction(map, t.at) < 0.75);
  const marshes = terrain.filter((t) => t.kind === "marsh");
  const wetlands = island.biome === "marsh" ? [...marshes, ...lagoons] : marshes;
  if (island.biome === "marsh") {
    for (const t of wetlands) {
      const bed = G.carvedBlob(t.at[0], t.at[1], t.r * 1.7, t.r * 1.2, random, (p) => !onLand(p, 0.89) || !freeAt(p, 4), 0.35);
      add("ground", { d: G.cloudD(bed, 16, 0.3), fill: P.reed });
      let blades = "";
      for (const q of G.scatter(random, G.bounds(bed), 160, 7, (q) => G.insidePolygon(bed, q))) {
        blades += `M${q[0].toFixed(1)} ${q[1].toFixed(1)}L${(q[0] - 1).toFixed(1)} ${(q[1] - 4.5).toFixed(1)}M${(q[0] + 1.5).toFixed(1)} ${q[1].toFixed(1)}L${(q[0] + 2.2).toFixed(1)} ${(q[1] - 3.5).toFixed(1)}`;
      }
      add("ground", { d: blades || "M0 0", stroke: P.reedShade, width: 0.9 });
    }
  }
  // Inland shoals are tidal flats: wet sand with pools that flow around sites.
  for (const t of lagoons) {
    const flat = G.carvedBlob(t.at[0], t.at[1], t.r * 1.05, t.r * 0.78, random, (p) => !onLand(p, 0.9) || reserved.some((c) => c !== reserved[0] && dist(p, c.at) < c.r * 0.7), 0.2);
    add("ground", { d: G.smoothD(flat), fill: P.wetSand });
    const pool = G.carvedBlob(t.at[0], t.at[1], t.r * 0.85, t.r * 0.6, random, (p) => !onLand(p, 0.88) || !freeAt(p, 6), 0.25);
    if (G.polygonArea(pool) > 900) add("ground", { d: G.smoothD(pool), fill: P.shoal, stroke: P.landEdge, width: 1 });
    // Small pools left by the tide, wherever the flat is open.
    const fb = G.bounds(flat);
    for (const p of G.scatter(random, fb, 14, 16, (q) => G.insidePolygon(flat, q) && freeAt(q, 8) && !G.insidePolygon(pool, q))) {
      add("ground", { d: G.smoothD(G.blob(p[0], p[1], random.range(5, 10), random.range(2.5, 5), random, 0.3, 18)), fill: P.shoal });
    }
    covered.push(flat);
  }
  // Marsh pools with reeds at their edges.
  for (const t of wetlands) {
    const count = Math.round(t.r / 9);
    for (let i = 0; i < count; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const r = Math.sqrt(random()) * t.r * 1.3;
      const at = [t.at[0] + Math.cos(a) * r, t.at[1] + Math.sin(a) * r * 0.75];
      if (!freeAt(at, 6) || isCovered(at)) continue;
      const shape = G.blob(at[0], at[1], random.range(8, 18), random.range(4.5, 9), random, 0.25, 20);
      add("ground", { d: G.smoothD(shape), fill: P.water, stroke: P.mud ?? P.landEdge, width: 1 });
      covered.push(shape);
      object(at[1] + 2, Y.reeds(at[0] + random.range(-8, 8), at[1] + random.range(2, 5), 2.4, { ...P, reedShade: P.reedShade ?? P.tuft }));
    }
  }

  // Cleared ground under every site and the town.
  for (const s of sites) {
    if (s.kind === "settlement") continue;
    const sandy = s.kind === "anchorage" || s.kind === "wreck";
    add("ground", { d: G.ellipseD(s.at[0], s.at[1] + 4, s.r * 0.75, s.r * 0.42), fill: sandy ? P.sand : P.meadow });
  }
  if (town) {
    const yard = G.blob(town.at[0], town.at[1], town.r * 1.02, town.r * 0.78, random, 0.12);
    add("ground", { d: G.smoothD(yard), fill: P.meadow });
  }

  // ---- Fields round the farming towns.
  if (town && P.field) {
    let placed = 0;
    for (let i = 0; i < 60 && placed < 9; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const r = town.r * random.range(1.25, 2.2);
      const at = [town.at[0] + Math.cos(a) * r, town.at[1] + Math.sin(a) * r * 0.75];
      const fw = random.range(26, 42);
      const fh = random.range(14, 22);
      if (!boxClear(at[0] - fw, at[1] - fh, at[0] + fw, at[1] + fh) || !onLand(at, 0.84)) continue;
      const tilt = random.range(-0.25, 0.25);
      const corner = (u, v) => [at[0] + u * Math.cos(tilt) - v * Math.sin(tilt), at[1] + u * Math.sin(tilt) + v * Math.cos(tilt)];
      const quad = [corner(-fw / 2, -fh / 2), corner(fw / 2, -fh / 2), corner(fw / 2, fh / 2), corner(-fw / 2, fh / 2)];
      if (quad.some((q) => !freeAt(q, 2))) continue;
      add("ground", { d: G.polyD(quad), fill: placed % 3 === 1 ? P.meadowDark : P.field, stroke: P.landEdge, width: 1 });
      let stripes = "";
      for (let k = 1; k < 5; k += 1) {
        const v = -fh / 2 + (fh * k) / 5;
        const a0 = corner(-fw / 2 + 1, v);
        const a1 = corner(fw / 2 - 1, v);
        stripes += `M${a0[0].toFixed(1)} ${a0[1].toFixed(1)}L${a1[0].toFixed(1)} ${a1[1].toFixed(1)}`;
      }
      add("ground", { d: stripes, stroke: P.fieldStripe, width: 1 });
      covered.push(quad);
      placed += 1;
    }
  }

  // ---- River: from the hills down to the harbour, through the atlas river point.
  const river = terrain.find((t) => t.kind === "river");
  if (river) {
    const source = terrain.filter((t) => t.kind === "hill" && t.at[1] < river.at[1] - 100).sort((a, b) => b.r - a.r)[0];
    const start = source ? [source.at[0] + 10, source.at[1] + source.r * 0.45] : [river.at[0], river.at[1] - 200];
    const mouthAt = [harbour.at[0] + (river.at[0] - harbour.at[0]) * 0.3, harbour.at[1] + (river.at[1] - harbour.at[1]) * 0.3];
    const course = [start, [(start[0] + river.at[0]) / 2 + 24, (start[1] + river.at[1]) / 2], river.at, mouthAt];
    const centre = [];
    for (let i = 0; i < course.length - 1; i += 1) {
      for (let k = 0; k < 10; k += 1) {
        const t = k / 10;
        const a = course[i];
        const b = course[i + 1];
        const wig = Math.sin((i * 10 + k) * 0.9) * 5;
        centre.push([a[0] + (b[0] - a[0]) * t + wig, a[1] + (b[1] - a[1]) * t]);
      }
    }
    centre.push(mouthAt);
    const left = [];
    const right = [];
    centre.forEach((p, i) => {
      const q = centre[Math.min(centre.length - 1, i + 1)];
      const o = centre[Math.max(0, i - 1)];
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const len = Math.hypot(dx, dy) || 1;
      const half = 4 + (river.r - 4) * (i / (centre.length - 1));
      left.push([p[0] - (dy / len) * half, p[1] + (dx / len) * half]);
      right.push([p[0] + (dy / len) * half, p[1] - (dx / len) * half]);
    });
    add("paths", { d: G.smoothD([...left, ...right.reverse()]), fill: P.water, stroke: P.landEdge, width: 1.4 });
    add("paths", { d: G.smoothD(centre, false), stroke: P.waterLit, width: 1.4 });
    reserved.push(...centre.filter((_, i) => i % 3 === 0).map((p) => ({ at: p, r: river.r + 6 })));
  }

  // ---- Roads and trails.
  const hub = town ? town.at : landing;
  const trail = (from, to, color, width, bend, wander = 0) => {
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const len = dist(from, to);
    const nx = -(to[1] - from[1]) / (len || 1);
    const ny = (to[0] - from[0]) / (len || 1);
    const c = [mid[0] + nx * len * bend, mid[1] + ny * len * bend];
    const pts = [];
    const steps = Math.max(8, Math.round(len / 18));
    const phase = random.range(0, Math.PI * 2);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const k = Math.sin(t * Math.PI) * Math.sin(t * len * 0.035 + phase) * wander;
      pts.push([(1 - t) * (1 - t) * from[0] + 2 * (1 - t) * t * c[0] + t * t * to[0] + nx * k, (1 - t) * (1 - t) * from[1] + 2 * (1 - t) * t * c[1] + t * t * to[1] + ny * k]);
    }
    add("paths", { d: G.smoothD(pts, false), stroke: color, width });
  };
  for (const s of sites) {
    if (s === town || dist(s.at, anchor) < 1) continue;
    let from = hub;
    if (town) {
      const a = Math.atan2(s.at[1] - town.at[1], s.at[0] - town.at[0]);
      from = [town.at[0] + Math.cos(a) * town.r * 0.95, town.at[1] + Math.sin(a) * town.r * 0.72];
    }
    trail(from, [s.at[0], s.at[1] + 6], P.trail, 2, random.range(-0.22, 0.22), 7);
  }
  if (town) {
    trail(town.at, landing, P.roadEdge, 7, 0.06);
    trail(town.at, landing, P.road, 5, 0.06);
  }

  // ---- The harbour, its landing stage, and the causeway on the marsh.
  const hr = G.rng(G.hashSeed(`${island.id}:harbour`));
  add("harbour", { d: G.smoothD(harbourShape(map, harbour, 9, 0.975, hr)), fill: P.sand });
  add("harbour", { d: G.smoothD(harbourShape(map, harbour, 4, 1.0, G.rng(G.hashSeed(`${island.id}:harbour`)))), fill: P.wetSand });
  add("harbour", { d: G.smoothD(harbourShape(map, harbour, 0, 1.05, G.rng(G.hashSeed(`${island.id}:harbour`)))), fill: P.shoal });
  add("harbour", { d: G.smoothD(G.blob(harbour.at[0], harbour.at[1] + 4, harbour.r * 0.62, harbour.r * 0.48, hr, 0.15)), fill: P.deep });

  // A kit dock runs from the landing along its drawn deck (mirrored to face
  // the basin): the island's first dock, at the shortest deck, that ends in
  // the harbour. Failing all, the pier is built plank by plank.
  const dockFits = (() => {
    for (const name of kit?.dock ?? []) {
      const piece = kitPiece(name);
      const [ddx, ddy] = piece.deck;
      const mirror = Math.sign(harbour.at[0] - landing[0]) !== Math.sign(ddx);
      for (let deck = 40; deck <= 95; deck += 5) {
        const k = deck / Math.hypot(ddx, ddy);
        const end = [landing[0] + (mirror ? -ddx : ddx) * k, landing[1] + ddy * k];
        if (inHarbour(harbour, end, -14)) return { name, width: (piece.box.x1 - piece.box.x0) * k, mirror };
      }
    }
    return null;
  })();
  if (dockFits) add("harbour", ...placeKit(dockFits.name, landing[0], landing[1], dockFits.width, { mirror: dockFits.mirror }));
  else {
    const dx = harbour.at[0] - landing[0];
    const dy = harbour.at[1] - landing[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const reach = Math.max(18, len - harbour.r * 0.45);
    const half = 4;
    const end = [landing[0] + ux * reach, landing[1] + uy * reach];
    const deck = [
      [landing[0] - uy * half, landing[1] + ux * half],
      [end[0] - uy * half, end[1] + ux * half],
      [end[0] + uy * half, end[1] - ux * half],
      [landing[0] + uy * half, landing[1] - ux * half],
    ];
    let posts = "";
    for (let t = 0.3; t <= 1.001; t += 0.35) {
      for (const side of [-1, 1]) {
        const p = [landing[0] + ux * reach * t + side * -uy * (half + 0.8), landing[1] + uy * reach * t + side * ux * (half + 0.8)];
        posts += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${p[0].toFixed(1)} ${(p[1] + 3).toFixed(1)}`;
      }
    }
    add("harbour", { d: posts, stroke: P.woodShade, width: 1.6 });
    add("harbour", { d: G.polyD(deck), fill: P.wood, stroke: P.ink, width: 0.9 });
    let planks = "";
    for (let t = 0.12; t < 1; t += 0.12) {
      const a = [landing[0] + ux * reach * t - uy * half, landing[1] + uy * reach * t + ux * half];
      const b = [landing[0] + ux * reach * t + uy * half, landing[1] + uy * reach * t - ux * half];
      planks += `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    }
    add("harbour", { d: planks, stroke: P.woodShade, width: 0.7 });
  }
  if (island.biome === "marsh") {
    const signal = sites.find((s) => s.kind === "lookout" && G.shoreFraction(map, s.at) > 0.5) ?? sites[0];
    const steps = Math.floor(dist(landing, signal.at) / 9);
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const p = [landing[0] + (signal.at[0] - landing[0]) * t + Math.sin(i) * 2, landing[1] + (signal.at[1] - landing[1]) * t];
      add("harbour", { d: G.ellipseD(p[0], p[1], 3.6, 2.2), fill: i % 4 === 2 ? P.rockShade : P.rockLit, stroke: P.ink, width: 0.6 });
    }
  }

  // ---- Forests: a canopy mass, a front row of crowns on its southern edge,
  // a few crowns inside, and tree-top texture.
  for (const t of terrain.filter((t) => t.kind === "forest")) {
    const mass = G.carvedBlob(t.at[0], t.at[1], t.r, t.r * 0.72, random, (p) => !onLand(p, 0.86) || !freeAt(p, 8) || isCovered(p), 0.24);
    if (G.polygonArea(mass) < 600) continue;
    covered.push(mass);
    add("masses", { d: G.cloudD(mass, 14, 0.5), fill: P.canopy, stroke: P.ink, width: 1.1 });
    if (kit) {
      // Kit trees in staggered rows, back to front, with clearings. A forest
      // is drawn in few paths, since each stroked path costs a phone a draw:
      // every trunk in one path under the rest; per row, the crowns in two
      // paths (alternate trees, so no two crowns in a path overlap) and the
      // snow caps, unstroked, in a third.
      const box = G.bounds(mass);
      const w = 28;
      const dx = w * 0.72;
      const dy = w * 0.5;
      const F = kit.forest;
      const crown = (set) => stampKit(F.tree, set, { only: [F.crown] });
      const tops = (set) => (F.top.length ? stampKit(F.tree, set, { only: F.top, bare: true }) : []);
      const all = [];
      const rows = [];
      for (let row = 0, y = box.minY + dy; y < box.maxY + w * 0.2; row += 1, y += dy) {
        const crowns = [[], []];
        const topped = [[], []];
        for (let col = 0, x = box.minX + (row % 2) * dx * 0.5; x < box.maxX; col += 1, x += dx) {
          const at = [x + random.range(-dx, dx) * 0.22, y + random.range(-dy, dy) * 0.3];
          if (!G.insidePolygon(mass, [at[0], at[1] - 3]) || random.chance(0.08)) continue;
          const tree = { x: at[0], y: at[1], width: w * random.range(0.84, 1.16), mirror: random.chance(0.5) };
          all.push(tree);
          crowns[col % 2].push(tree);
          if (random.chance(F.share)) topped[F.split ? col % 2 : 0].push(tree);
        }
        if (F.split) rows.push(...crown(crowns[0]), ...tops(topped[0]), ...crown(crowns[1]), ...tops(topped[1]));
        else rows.push(...crown(crowns[0]), ...crown(crowns[1]), ...tops(topped[0]));
      }
      add("masses", ...stampKit(F.tree, all, { only: F.under }), ...rows);
      continue;
    }
    const ring = G.resample(mass, 12);
    for (let i = 0; i < ring.length; i += 1) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      const o = ring[(i - 1 + ring.length) % ring.length];
      // Outward normal pointing down the screen: this is the near edge.
      const nx = q[1] - o[1];
      const ny = -(q[0] - o[0]);
      const len = Math.hypot(nx, ny) || 1;
      const facing = (G.insidePolygon(mass, [p[0] + (nx / len) * 2, p[1] + (ny / len) * 2]) ? -ny : ny) / len;
      if (facing < 0.3) continue;
      const r = random.range(6.5, 8.5);
      object(p[1] + 4, Y.tree(p[0], p[1] + 4, r, P, random));
    }
    // The canopy inside: every crown in one path, every highlight in another,
    // so a forest of hundreds of trees costs four shapes.
    const box = G.bounds(mass);
    const inner = G.scatter(random, box, 400, 13, (p) => G.insidePolygon(mass, [p[0], p[1] - 4]) && G.insidePolygon(mass, [p[0], p[1] + 9]));
    inner.sort((a, b) => a[1] - b[1]);
    let crowns = "";
    let lights = "";
    let shades = "";
    for (const [x, y] of inner) {
      const r = random.range(5.5, 7);
      if (P.conifer && !(P.mixedTrees && random.chance(0.5))) {
        crowns += G.polyD([[x - r, y + r * 0.6], [x, y - r * 1.6], [x + r, y + r * 0.6]]);
        lights += G.polyD([[x - r * 0.8, y + r * 0.4], [x, y - r * 1.4], [x, y + r * 0.45]]);
        if (P.snowTrees && random.chance(0.5)) shades += G.polyD([[x - r * 0.28, y - r * 0.85], [x, y - r * 1.6], [x + r * 0.28, y - r * 0.85]]);
      } else {
        crowns += G.ellipseD(x, y, r, r * 0.88);
        lights += G.ellipseD(x - r * 0.3, y - r * 0.3, r * 0.5, r * 0.4);
      }
    }
    add("masses", { d: crowns || "M0 0", fill: P.tree, stroke: P.ink, width: 0.7 });
    add("masses", { d: lights || "M0 0", fill: P.treeLit });
    if (shades) add("masses", { d: shades, fill: P.ground });
  }

  // ---- Mountains, hills, volcanoes.
  for (const t of mountains) {
    const count = Math.max(4, Math.min(11, Math.round(t.r / 20)));
    const tilt = random.range(-0.4, 0.4);
    const placed = [];
    for (let i = 0; i < count * 6 && placed.length < count; i += 1) {
      const u = random.range(-1, 1);
      const v = random.range(-0.45, 0.45);
      const x = t.at[0] + Math.cos(tilt) * u * t.r * 0.8 - Math.sin(tilt) * v * t.r * 0.5;
      const y = t.at[1] + Math.sin(tilt) * u * t.r * 0.8 + Math.cos(tilt) * v * t.r * 0.5 + t.r * 0.25;
      let h = t.r * random.range(0.55, 0.8) * (1 - 0.4 * Math.abs(u));
      let w = h * random.range(1.15, 1.45);
      // Shrink a peak until it clears every site, then keep its summit at sea.
      while (h > 18 && !boxClear(x - w / 2, y - h, x + w / 2, y + 3)) {
        h *= 0.85;
        w *= 0.85;
      }
      if (h <= 18 || !onLand([x, y], 0.86) || placed.some((p) => Math.abs(p.x - x) < p.w * 0.3 && Math.abs(p.y - y) < 8)) continue;
      while (h > 18 && G.shoreFraction(map, [x, y - h]) > 1.04) h *= 0.9;
      placed.push({ x, y, w, h });
    }
    for (const p of placed) {
      if (kit?.peak) object(p.y, placeKit(kit.peak, p.x, p.y + 4, Math.min(p.w, p.h / 0.87) * 1.1, { mirror: random.chance(0.5) }));
      else object(p.y, Y.peak(p.x, p.y, p.w, p.h, P, random, { snow: P.peakSnow }));
    }
  }
  for (const t of terrain.filter((t) => t.kind === "hill")) {
    const count = Math.max(2, Math.min(5, Math.round(t.r / 40)));
    for (let i = 0, made = 0; i < count * 8 && made < count; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const rr = Math.sqrt(random()) * t.r * 0.6;
      const x = t.at[0] + Math.cos(a) * rr;
      const y = t.at[1] + Math.sin(a) * rr * 0.7 + t.r * 0.15;
      let w = random.range(0.55, 0.85) * t.r;
      let h = w * random.range(0.28, 0.4);
      while (w > 24 && !boxClear(x - w / 2, y - h, x + w / 2, y + 3)) {
        w *= 0.85;
        h *= 0.85;
      }
      if (w <= 24 || !onLand([x, y], 0.86)) continue;
      made += 1;
      if (P.tors) object(y, Y.tor(x, y, w * 0.55, P, random));
      else object(y, Y.hill(x, y, w, h, P, { snow: island.biome === "alpine" && random.chance(0.5) }));
    }
  }
  for (const t of terrain.filter((t) => t.kind === "caldera")) {
    let w = t.r * 1.5;
    let h = t.r * 0.55;
    const y = t.at[1] + t.r * 0.32;
    while (w > t.r * 0.8 && !boxClear(t.at[0] - w / 2, y - h - w * 0.3, t.at[0] + w / 2, y + 4)) {
      w *= 0.9;
      h *= 0.9;
    }
    if (w > t.r * 0.8) {
      object(y, Y.volcano(t.at[0], y, w, h, P, random));
    } else {
      // A town sits in this crater: draw its broken rim as a ring of rocky ridges.
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2 + random.range(-0.1, 0.1);
        const x = t.at[0] + Math.cos(a) * t.r * 0.95;
        const yy = t.at[1] + Math.sin(a) * t.r * 0.68;
        const rw = random.range(34, 52);
        const rh = rw * random.range(0.3, 0.42);
        if (!onLand([x, yy], 0.86) || !boxClear(x - rw / 2, yy - rh, x + rw / 2, yy + 3)) continue;
        object(yy, Y.peak(x, yy, rw, rh, P, random));
      }
    }
  }

  // ---- The town.
  if (town) {
    const style = {
      "crown-harbor": "castle",
      "verdant-cay": "tower",
      "cinder-key": "watchtower",
      glassport: "glassworks",
    }[island.id];
    const R = town.r;
    const c = town.at;
    // Kit houses stand about three times the recipe houses' size, so they
    // sit further apart and further from the lanes.
    const H = kit ? { size: [34, 40], step: 30, side: 21, apart: 31, ring: [0.72, 0.52] } : { size: [12, 15.5], step: 15, side: 11, apart: 14.5, ring: [0.58, 0.42] };
    // Lanes: a ring and spokes, drawn as roads under the houses.
    const ring = [];
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([c[0] + Math.cos(a) * R * H.ring[0], c[1] + Math.sin(a) * R * H.ring[1]]);
    }
    add("paths", { d: G.smoothD(ring), stroke: P.roadEdge, width: 5.4 });
    add("paths", { d: G.smoothD(ring), stroke: P.road, width: 3.6 });
    const toLanding = Math.atan2(landing[1] - c[1], landing[0] - c[0]);
    const spokes = [toLanding];
    for (let i = 0; spokes.length < 4 && i < 40; i += 1) {
      const a = random.range(0, Math.PI * 2);
      if (spokes.every((s) => Math.abs(Math.atan2(Math.sin(a - s), Math.cos(a - s))) > 1)) spokes.push(a);
    }
    const lanes = [];
    for (const a of spokes) {
      const end = [c[0] + Math.cos(a) * R * 0.98, c[1] + Math.sin(a) * R * 0.75];
      lanes.push([c, end]);
      add("paths", { d: G.polyD([c, end], false), stroke: P.roadEdge, width: 5.4 });
      add("paths", { d: G.polyD([c, end], false), stroke: P.road, width: 3.6 });
    }
    add("paths", { d: G.ellipseD(c[0], c[1] + 2, R * 0.22, R * 0.15), fill: P.road, stroke: P.roadEdge, width: 1.2 });
    // The centrepiece stands just north of the square.
    const keepAt = [c[0], c[1] - R * 0.12];
    // A kit town's glassworks is drawn at its houses' scale, 58 wide.
    const keepR = style === "castle" ? R * 0.42 : kit && style === "glassworks" ? 40 : R * 0.18;
    // A kit keep is a box the houses stay out of: in front of it they would
    // hide its gate; behind it they peek over its walls.
    const keepW = R * (kit?.keepScale ?? 1);
    const keepBox = kit?.keep ? kitPiece(kit.keep).box : null;
    const keepH = keepBox ? (keepW * (keepBox.y1 - keepBox.y0)) / (keepBox.x1 - keepBox.x0) : 0;
    const blocksKeep = (p) => kit?.keep && Math.abs(p[0] - keepAt[0]) < keepW / 2 + 16 && p[1] > keepAt[1] - keepH * 0.5 && p[1] < keepAt[1] + 30;
    if (kit?.keep) object(keepAt[1], placeKit(kit.keep, keepAt[0], keepAt[1], keepW));
    else if (kit && style === "glassworks") object(keepAt[1], Y.glassworks(keepAt[0], keepAt[1], 58, P));
    else if (style === "castle") for (const item of Y.castle(keepAt[0], keepAt[1], R * 0.7, P)) object(item.y, item.parts);
    else if (style === "tower") object(keepAt[1], Y.roundTower(keepAt[0], keepAt[1], 16, 30, P, { stoneColor: "#B8B2A2" }));
    else if (style === "watchtower") object(keepAt[1], Y.watchtower(keepAt[0], keepAt[1], 18, P));
    else if (style === "glassworks") object(keepAt[1], Y.glassworks(keepAt[0], keepAt[1], 30, P));
    // Houses along the lanes, both sides, never on the square or each other.
    const homes = [];
    const along = [];
    for (const [a, b] of lanes) {
      const len = dist(a, b);
      for (let s = R * 0.26; s < len; s += H.step) along.push({ a, b, s, len });
    }
    for (let i = 0; i < ring.length; i += 1) along.push({ a: ring[i], b: ring[(i + 1) % ring.length], s: 0, len: dist(ring[i], ring[(i + 1) % ring.length]) });
    for (const spot of along) {
      const ux = (spot.b[0] - spot.a[0]) / spot.len;
      const uy = (spot.b[1] - spot.a[1]) / spot.len;
      for (const side of [-1, 1]) {
        const p = [spot.a[0] + ux * spot.s - uy * side * H.side, spot.a[1] + uy * spot.s + ux * side * H.side];
        if (dist(p, c) > R * (kit ? 1.15 : 0.95) || (kit?.keep ? blocksKeep(p) : dist(p, keepAt) < keepR + 6) || Math.abs(p[0] - c[0]) < R * 0.24 && Math.abs(p[1] - c[1]) < R * 0.18) continue;
        if (inHarbour(harbour, p, kit ? 18 : 10) || !onLand(p, 0.86) || homes.some((h) => dist(h, p) < H.apart)) continue;
        if (!random.chance(0.85)) continue;
        homes.push(p);
      }
    }
    // The town's landmark (a chapel) takes the house nearest the square.
    const landmarkAt = kit?.landmark && homes.length ? homes.reduce((best, p) => (dist(p, c) < dist(best, c) ? p : best)) : null;
    const home = (p) => {
      if (!kit) return Y.house(p[0], p[1], random.range(...H.size), P, random);
      const name = p === landmarkAt ? kit.landmark : kit.houses[Math.floor(random() * kit.houses.length)];
      return placeKit(name, p[0], p[1], random.range(...H.size) * (p === landmarkAt ? 1.15 : 1), { mirror: random.chance(0.4) });
    };
    for (const p of homes) object(p[1], home(p));
    // A harbour quarter: a few houses on the landing road.
    for (let i = 0; i < 4; i += 1) {
      const t = random.range(0.25, 0.85);
      const p = [c[0] + (landing[0] - c[0]) * t + random.range(-16, 16), c[1] + (landing[1] - c[1]) * t + random.range(-12, 12)];
      if (dist(p, c) < R || inHarbour(harbour, p, kit ? 18 : 12) || homes.some((h) => dist(h, p) < H.apart - 1.5) || !onLand(p, 0.86)) continue;
      homes.push(p);
      object(p[1], home(p));
    }
  }

  // ---- Sites.
  for (const s of sites) {
    if (s === town || dist(s.at, anchor) < 1) continue;
    const w = Math.max(28, Math.min(38, s.r * 1.15));
    const gx = s.at[0];
    const gy = s.at[1] + w * 0.3;
    const n = s.lower;
    let parts;
    if (s.kind === "lookout") {
      if (n.includes("cairn")) parts = Y.cairn(gx, gy, w, P);
      else if (n.includes("light")) parts = Y.lighthouse(gx, gy, w * 0.8, P);
      else if (n.includes("cliff")) parts = Y.flagOnRock(gx, gy, w, P);
      else if (n.includes("rock")) parts = Y.seaStack(gx, gy, w, P);
      else if (n.includes("signal")) parts = Y.beacon(gx, gy, w * 0.8, P);
      else if (n.includes("broken")) parts = Y.roundTower(gx, gy, w * 0.5, w * 0.8, P, { broken: true, stoneColor: P.wallShade });
      else if (island.biome === "volcanic") parts = Y.watchtower(gx, gy, w * 0.7, P);
      else if (kit?.tower) parts = placeKit(kit.tower, gx, gy, w * 0.85);
      else parts = Y.roundTower(gx, gy, w * 0.5, w * 0.95, P);
    } else if (s.kind === "spring") {
      if (n.includes("falls")) parts = Y.falls(gx, gy, w, P);
      else if (n.includes("black")) parts = Y.pool(gx, gy, w, P, { dark: true });
      else parts = Y.pool(gx, gy, w, P);
    } else if (s.kind === "ruin") {
      if (n.includes("quarry")) parts = Y.quarry(gx, gy, w * 1.1, P);
      else if (n.includes("cairn")) parts = Y.cairn(gx, gy, w, P);
      else parts = Y.ruin(gx, gy, w, P, random);
    } else if (s.kind === "camp") {
      if (n.includes("market")) parts = Y.stalls(gx, gy, w * 1.1, P);
      else if (n.includes("lava")) parts = [...Y.caveMouth(gx - w * 0.2, gy - 2, w * 0.9, P), ...Y.tent(gx + w * 0.3, gy + 3, w * 0.55, P, { fire: false })];
      else if (n.includes("herder")) parts = [...Y.pen(gx + w * 0.3, gy - 1, w * 0.7, P), ...Y.tent(gx - w * 0.2, gy + 3, w * 0.6, P)];
      else if (n.includes("sailmaker")) parts = [...Y.sailRack(gx + w * 0.35, gy - 2, w * 0.6, P), ...Y.tent(gx - w * 0.2, gy + 3, w * 0.6, P)];
      else parts = Y.tent(gx, gy, w * 0.7, P);
    } else if (s.kind === "wreck") {
      if (n.includes("bell") && !n.includes("wreck")) parts = Y.bellFrame(gx, gy, w * 0.9, P);
      else parts = Y.wreck(gx, gy, w * 1.2, P, random);
    } else if (s.kind === "anchorage") {
      parts = Y.landingStage(gx, gy, w * 1.1, P);
    }
    if (parts) object(gy, parts);
  }

  // ---- Lone trees, boulders and tufts on open ground.
  const box = { minX: 120, minY: 80, maxX: 1480, maxY: 1020 };
  const open = (p) => freeAt(p, 6) && !isCovered(p) && !inHarbour(harbour, p, 16);
  const loneCount = Math.round({ alpine: 30, verdant: 40, volcanic: 22, temperate: 36, granite: 14, marsh: 24 }[island.biome] * (kit ? 1.2 : 1));
  for (const p of G.scatter(random, box, loneCount, kit ? 44 : 26, open)) {
    if (!kit) {
      object(p[1], Y.tree(p[0], p[1], random.range(6, 8), P, random));
      continue;
    }
    // A clump of one to three kit trees, back to front.
    const clump = [p];
    for (let i = random.range(0, 2.6); i >= 1; i -= 1) clump.push([p[0] + random.range(-14, 14), p[1] + random.range(-9, 5)]);
    clump.sort((a, b) => a[1] - b[1]);
    object(p[1], clump.flatMap((q) => placeKit(kit.trees[Math.floor(random() * kit.trees.length)], q[0], q[1], random.range(17, 24), { mirror: random.chance(0.5) })));
  }
  for (const p of G.scatter(random, box, island.biome === "granite" ? 40 : 18, 30, open)) {
    if (kit?.rocks) object(p[1], placeKit(kit.rocks[Math.floor(random() * kit.rocks.length)], p[0], p[1], random.range(10, 18), { mirror: random.chance(0.5) }));
    else object(p[1], Y.stone(p[0], p[1], random.range(3, 5.5), P));
  }
  let tufts = "";
  for (const p of G.scatter(random, box, 220, 16, open)) tufts += Y.tuft(p[0], p[1], random.range(1.6, 2.4), P.tuft)[0].d;
  add("ground", { d: tufts, stroke: P.tuft, width: 0.9 });

  objects.sort((a, b) => a.y - b.y);
  return { layers, objects, harbour, P };
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/'/g, "&apos;");

function toSvg(island, { layers, objects }) {
  const el = (e) => {
    if (e.raw) return e.raw;
    const attrs = [`d="${e.d}"`, `fill="${e.fill ?? "none"}"`];
    if (e.stroke) attrs.push(`stroke="${e.stroke}"`, `stroke-width="${e.width ?? 1}"`, `stroke-linejoin="round"`, `stroke-linecap="round"`);
    return `<path ${attrs.join(" ")}/>`;
  };
  const group = (name, items) => `  <g id="${name}">\n${items.map((e) => `    ${el(e)}`).join("\n")}\n  </g>`;
  const objectGroup = `  <g id="objects">\n${objects.map((o) => o.parts.map((e) => `    ${el(e)}`).join("\n")).join("\n")}\n  </g>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${G.MAP_W}" height="${G.MAP_H}" viewBox="0 0 ${G.MAP_W} ${G.MAP_H}">`,
    `  <title>${esc(island.name)} shore map</title>`,
    group("water", layers.water),
    group("coast", layers.coast),
    group("land", layers.land),
    group("ground", layers.ground),
    group("paths", layers.paths),
    group("harbour", layers.harbour),
    group("forests", layers.masses),
    objectGroup,
    "</svg>",
    "",
  ].join("\n");
}

mkdirSync(output, { recursive: true });
const only = args.island;
const harbours = [];
for (const island of WORLD_ATLAS.islands) {
  if (only && island.id !== only) continue;
  const composed = compose(island);
  const svg = toSvg(island, composed);
  const count = (svg.match(/<path /g) ?? []).length;
  writeFileSync(resolve(output, `${island.id}-map.svg`), svg);
  const h = composed.harbour;
  harbours.push({ island: island.id, x: h.at[0] * G.BASE, y: h.at[1] * G.BASE, r: Math.round(h.r * G.BASE), mx: Math.round(h.mouth[0] * G.BASE), my: Math.round(h.mouth[1] * G.BASE), w: Math.round(h.w * G.BASE) });
  console.log(`${island.id}: ${count} paths, ${(svg.length / 1024).toFixed(0)} KB -> ${ARTBOARDS[island.id]}`);
}
console.log("harbours (map units):");
for (const h of harbours) console.log(`    { x=${h.x}, y=${h.y}, r=${h.r}, mx=${h.mx}, my=${h.my}, w=${h.w} }, -- ${h.island}`);
console.log(`wrote ${output}`);

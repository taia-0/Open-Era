/**
 * Chart art for islands, built in Blender from the atlas (spike).
 *
 *   node --experimental-strip-types tools/blender/islands.mjs \
 *        [--island=fernholm,lanternfall] [--out=docs/assets/blender] [--keep]
 *
 * For each island this writes the spec `tools/blender/island.py` builds from
 * (the island's resolved atlas map, its biome palette from
 * tools/islandmap/palettes.mjs, and STYLE below), runs Blender headless, and
 * turns the two flat renders into chart art the way tools/reference3d/toon.mjs
 * does for the ship and the captain:
 *
 *   <id>.svg            the traced vector on the chart's 600 x 400 island frame
 *   <id>-toon@4x.png    the flat render with its ink, 2400 x 1600
 *   <id>.png            the same at 600 x 400, transparent
 *   <id>-chart.png      over the sea, with the shallows the chart draws under art
 *
 * Ink goes where the part under a pixel changes: between props, round the
 * island, and (thinner) between sand, cliff, land and rock. Every fill is an
 * exact palette colour, so the trace is one path per colour.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { WORLD_ATLAS } from "../../src/world/atlas.ts";
import { PALETTES } from "../islandmap/palettes.mjs";
import { hashSeed } from "../islandmap/geometry.mjs";
import { encodePng } from "../reference3d/raster.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? "true"];
  }),
);
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = resolve(root, args.out ?? "docs/assets/blender");
const ids = (args.island ?? "fernholm,lanternfall").split(",");

/** Everything the look depends on, in art px (the chart's 600 x 400 frame). */
export const STYLE = {
  ss: 4,
  elevation: 45, // degrees above the horizon
  light: [-0.6, -0.35, 0.72], // from the front left: fronts and the west are lit
  thresholds: { 2: [0.3], 3: [0.05, 0.6] }, // light . normal, where the tones change
  cliff_thresholds: [0.05, 0.5], // the cliff's columns fall either side of these
  angles: 480, // the land mesh: bearings round the shore
  rings: 88, // and rings out to the cliff
  columns: 0.012, // how far the cliff's columns step in and out (of the shore radius)
  land: 34, // cliff height
  hill: 0.8, // height per radius
  mountain: 0.9,
  peak_from: 0.9, // rock above this many cliff heights of relief
  cliff_slope: 0.5, // steeper faces than this normal.z are cliff
  tree: 10, // canopy radius
  forest_density: 4,
  lone_trees: 10,
  house: 30, // house width
};
/**
 * Sizes in world units, so a tree, a house, a cliff and the ink are the same
 * size on screen on every island whatever its width (the chart draws art at
 * `width / 600` world units per art px). Matched to Crown Harbor's art.
 */
export const WORLD = { land: 330, tree: 125, house: 470, ink: 28 };
let INK_OBJECT = 5; // supersampled px each side of a boundary between props (per island)
let INK_GROUP = 2; // between sand, cliff, land and rock on the island
const WATER_GROUP = 5; // the harbour's water (island.py)
const MIN_AREA = 12;
const TOLERANCE = 1.2;
const ART_W = 600;
const ART_H = 400;
const W = ART_W * STYLE.ss;
const H = ART_H * STYLE.ss;
const SEA = [37, 143, 152];

const hex = (value) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;

// ---------------------------------------------------------------------------
// PNG in: Blender writes 8-bit RGBA, non-interlaced.

function decodePng(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  const data = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error("expected 8-bit RGBA, not interlaced");
    } else if (type === "IDAT") {
      data.push(body);
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[y * stride + x] = value & 255;
    }
  }
  return { width, height, pixels };
}

// ---------------------------------------------------------------------------
// Flat buffers: snap colours to the palette, read the ids, lay the ink.

function flatten(colourPng, idPng, palette) {
  const swatches = Object.values(palette).filter((v) => typeof v === "string" && v.startsWith("#")).map(hex);
  const ink = new Uint8Array(W * H);
  const id = new Int32Array(W * H);
  const color = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i += 1) {
    if (idPng[i * 4 + 3] < 128) continue;
    id[i] = (idPng[i * 4] + idPng[i * 4 + 1] * 256) * 256 + idPng[i * 4 + 2];
    const r = colourPng[i * 4];
    const g = colourPng[i * 4 + 1];
    const b = colourPng[i * 4 + 2];
    let best = swatches[0];
    let bestD = Infinity;
    for (const s of swatches) {
      const d = (s[0] - r) ** 2 + (s[1] - g) ** 2 + (s[2] - b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    color.set(best, i * 3);
  }
  const offsets = [];
  for (let dy = -INK_OBJECT; dy <= INK_OBJECT; dy += 1) {
    for (let dx = -INK_OBJECT; dx <= INK_OBJECT; dx += 1) {
      const d = Math.hypot(dx, dy);
      if (d > 0 && d <= INK_OBJECT + 0.25) offsets.push([dx, dy, d]);
    }
  }
  offsets.sort((a, b) => a[2] - b[2]);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const here = id[i];
      const object = here >> 8;
      for (const [dx, dy, d] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        const there = nx >= 0 && ny >= 0 && nx < W && ny < H ? id[ny * W + nx] : 0;
        if (there === here) continue;
        if (here === 0 && there === 0) continue;
        // The harbour's water runs out into the chart's sea without a line.
        if ((here === 0 && (there & 255) === WATER_GROUP) || (there === 0 && (here & 255) === WATER_GROUP)) continue;
        if (there >> 8 === object && object !== 0) {
          if (d <= INK_GROUP + 0.25) {
            ink[i] = 1;
            break;
          }
          continue;
        }
        ink[i] = 1;
        break;
      }
    }
  }
  return { ink, id, color };
}

// ---------------------------------------------------------------------------
// Trace, as tools/reference3d/toon.mjs: a navy silhouette under one path per
// fill; every gap the fills leave is ink.

function loops(mask) {
  const next = new Map();
  const key = (x, y) => y * (W + 1) + x;
  const add = (x0, y0, x1, y1) => {
    const k = key(x0, y0);
    if (!next.has(k)) next.set(k, []);
    next.get(k).push([x1, y1]);
  };
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] === 1;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const out = [];
  for (const [start, list] of next) {
    while (list.length) {
      const loop = [];
      let x = start % (W + 1);
      let y = Math.floor(start / (W + 1));
      let k = start;
      do {
        loop.push([x, y]);
        const options = next.get(k);
        [x, y] = options.pop();
        k = key(x, y);
      } while (k !== start && next.get(k)?.length);
      if (loop.length >= 4) out.push(loop);
    }
  }
  return out;
}

function area(loop) {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const [x0, y0] = loop[i];
    const [x1, y1] = loop[(i + 1) % loop.length];
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

function douglasPeucker(points, tolerance) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay) || 1;
  let worst = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i];
    const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
    if (d > worst) {
      worst = d;
      index = i;
    }
  }
  if (worst <= tolerance) return [points[0], points[points.length - 1]];
  const left = douglasPeucker(points.slice(0, index + 1), tolerance);
  const right = douglasPeucker(points.slice(index), tolerance);
  return left.slice(0, -1).concat(right);
}

function simplify(loop, tolerance) {
  const [sx, sy] = loop[0];
  let far = 0;
  let best = -1;
  loop.forEach(([x, y], i) => {
    const d = (x - sx) ** 2 + (y - sy) ** 2;
    if (d > best) {
      best = d;
      far = i;
    }
  });
  const a = douglasPeucker(loop.slice(0, far + 1), tolerance);
  const b = douglasPeucker(loop.slice(far).concat([loop[0]]), tolerance);
  return a.slice(0, -1).concat(b.slice(0, -1));
}

function pathData(mask) {
  const parts = [];
  for (const loop of loops(mask)) {
    if (Math.abs(area(loop)) < MIN_AREA) continue;
    const points = simplify(loop, TOLERANCE);
    if (points.length < 3) continue;
    const ss = STYLE.ss;
    parts.push(`M${points.map(([x, y]) => `${+(x / ss).toFixed(2)} ${+(y / ss).toFixed(2)}`).join("L")}Z`);
  }
  return parts.join("");
}

function trace({ ink, id, color }, inkHex) {
  const silhouette = new Uint8Array(W * H);
  const fills = new Map();
  for (let i = 0; i < W * H; i += 1) {
    if (!ink[i] && id[i] === 0) continue;
    silhouette[i] = 1;
    if (ink[i]) continue;
    const fill = toHex([color[i * 3], color[i * 3 + 1], color[i * 3 + 2]]);
    if (!fills.has(fill)) fills.set(fill, []);
    fills.get(fill).push(i);
  }
  const paths = [`<path d="${pathData(silhouette)}" fill="${inkHex.toUpperCase()}"/>`];
  const order = [...fills.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [fill, pixels] of order) {
    const mask = new Uint8Array(W * H);
    for (const i of pixels) mask[i] = 1;
    for (const i of pixels) {
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j >= 0 && j < W * H && !ink[j] && id[j] !== 0) mask[j] = 1;
      }
    }
    const d = pathData(mask);
    if (d) paths.push(`<path d="${d}" fill="${fill}"/>`);
  }
  return {
    svg: [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_W}" height="${ART_H}" viewBox="0 0 ${ART_W} ${ART_H}">`,
      ...paths.map((p) => `  ${p}`),
      "</svg>",
      "",
    ].join("\n"),
    paths: paths.length,
  };
}

// ---------------------------------------------------------------------------
// Previews.

function flatImage({ ink, id, color }, inkHex) {
  const out = Buffer.alloc(W * H * 4);
  const inkRgb = hex(inkHex);
  for (let i = 0; i < W * H; i += 1) {
    if (ink[i]) out.set([...inkRgb, 255], i * 4);
    else if (id[i] !== 0) out.set([color[i * 3], color[i * 3 + 1], color[i * 3 + 2], 255], i * 4);
  }
  return out;
}

/** Box-filtered downsample, optionally over the chart's sea and shallows. */
function shrink(pixels, factor, under) {
  const w = W / factor;
  const h = H / factor;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const i = ((y * factor + dy) * W + (x * factor + dx)) * 4;
          const alpha = pixels[i + 3] / 255;
          r += pixels[i] * alpha;
          g += pixels[i + 1] * alpha;
          b += pixels[i + 2] * alpha;
          a += alpha;
        }
      }
      const cover = a / (factor * factor);
      const o = (y * w + x) * 4;
      if (under) {
        const base = under(x, y);
        out.set([0, 1, 2].map((c) => Math.round((a ? [r, g, b][c] / a : 0) * cover + base[c] * (1 - cover))), o);
        out[o + 3] = 255;
      } else {
        if (a > 0) out.set([r / a, g / a, b / a].map(Math.round), o);
        out[o + 3] = Math.round(cover * 255);
      }
    }
  }
  return { width: w, height: h, pixels: out };
}

/** The sea under chart art: shallows and a foam line (drawChartWorld in app/world.luau). */
function chartSea(x, y) {
  const cx = ART_W / 2;
  const cy = ART_H / 2 + 0.03 * ART_W;
  const rx = 0.55 * ART_W;
  const ry = 0.36 * ART_W;
  const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  const blend = (base, over, alpha) => base.map((c, i) => c * (1 - alpha) + over[i] * alpha);
  let colour = SEA;
  if (((x - cx) / (rx * 1.08)) ** 2 + ((y - cy) / (ry * 1.08)) ** 2 <= 1) colour = blend(colour, [85, 191, 174], 110 / 255);
  if (Math.abs(Math.sqrt(e) - 1) * rx < 1) colour = blend(colour, [203, 243, 218], 130 / 255);
  return colour;
}

// ---------------------------------------------------------------------------

mkdirSync(output, { recursive: true });
const work = resolve(output, "renders");
mkdirSync(work, { recursive: true });
const script = resolve(root, "tools/blender/island.py");
for (const id of ids) {
  const index = WORLD_ATLAS.islands.findIndex((entry) => entry.id === id);
  if (index < 0) throw new Error(`no island ${id}`);
  const island = WORLD_ATLAS.islands[index];
  const palette = PALETTES[island.biome];
  const perArt = island.width / ART_W;
  const style = { ...STYLE, land: WORLD.land / perArt, tree: WORLD.tree / perArt, house: WORLD.house / perArt };
  INK_OBJECT = Math.max(3, Math.round(((WORLD.ink / perArt) / 2) * STYLE.ss));
  INK_GROUP = Math.max(2, Math.round(INK_OBJECT / 2));
  const spec = {
    id,
    index: index + 1,
    settled: island.settled,
    biome: island.biome,
    width: island.width,
    seed: hashSeed(id),
    map: island.map,
    palette,
    style,
  };
  const specPath = resolve(work, `${id}.json`);
  writeFileSync(specPath, JSON.stringify(spec));
  const started = Date.now();
  const run = spawnSync("blender", ["-b", "--factory-startup", "--python", script, "--", specPath, work], { encoding: "utf8" });
  const said = `${run.stdout}\n${run.stderr}`;
  if (run.status !== 0 || !/ISLAND /.test(said)) {
    process.stderr.write(said.split("\n").filter((l) => /Error|Traceback|File "|line \d/.test(l)).join("\n"));
    throw new Error(`blender failed on ${id}`);
  }
  const colour = decodePng(readFileSync(resolve(work, `${id}-colour.png`)));
  const ident = decodePng(readFileSync(resolve(work, `${id}-id.png`)));
  if (colour.width !== W || ident.width !== W) throw new Error("unexpected render size");
  const flat = flatten(colour.pixels, ident.pixels, palette);
  const { svg, paths } = trace(flat, palette.ink);
  writeFileSync(resolve(output, `${id}.svg`), svg);
  const big = flatImage(flat, palette.ink);
  writeFileSync(resolve(output, `${id}-toon@4x.png`), encodePng(W, H, big));
  const small = shrink(big, STYLE.ss);
  writeFileSync(resolve(output, `${id}.png`), encodePng(small.width, small.height, small.pixels));
  const chart = shrink(big, STYLE.ss, chartSea);
  writeFileSync(resolve(output, `${id}-chart.png`), encodePng(chart.width, chart.height, chart.pixels));
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const objects = said.match(/ISLAND \S+ objects (\d+)/)?.[1];
  process.stdout.write(`${id}: ${objects} objects, ${paths} paths, ${(svg.length / 1024).toFixed(0)} KB svg, ${seconds}s\n`);
}
if (args.keep !== "true") rmSync(work, { recursive: true, force: true });

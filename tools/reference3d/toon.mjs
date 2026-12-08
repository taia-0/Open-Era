/**
 * Toon renders of the Wayfarer at the five authored facings, framed exactly as
 * the `Wayfarer*` artboards the script draws.
 *
 *   node tools/reference3d/toon.mjs [--out=dir] [--elevation=42] [--ink=3]
 *
 * Writes, per facing N, NE, E, SE, S:
 *   ship-toon-<dir>.png       artboard size (240 x 280), transparent
 *   ship-toon-<dir>@4x.png    the same at 960 x 1120, the vectorizer input
 *   ship-<dir>.svg            the traced vector on the same 240 x 280 frame,
 *                             the input to `rive svg` (see app/art/provenance.json)
 * and `ship-toon-strip.png`, all eight bearings at the chart's 86 px on sea
 * (W, SW and NW are E, SE and NE mirrored, which is how the script draws them).
 *
 * The reference sheets (`render.mjs`) answer "what does the boat look like";
 * these answer "what does the sprite look like": flat palette fills sampled
 * from `app/art/wayfarer.svg`, two tones per part, navy ink around every part,
 * and an orthographic camera so the size never changes with the bearing.
 *
 * Framing contract (see app/HANDOFF.md, Part A): artboard 240 x 280, the
 * waterline amidships on artboard point (120, 178), bow up at facing 0.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { encodePng } from "./raster.mjs";
import { COMPASS, PALETTE, buildShip, poseForHeading } from "./models.mjs";

THREE.ColorManagement.enabled = false;

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? "true"];
  }),
);
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = resolve(root, args.out ?? "docs/assets/reference3d/toon");
const ELEVATION = (Number(args.elevation ?? 42) * Math.PI) / 180;
const INK_PX = Number(args.ink ?? 3); // outline width at artboard scale
const INNER_PX = INK_PX * 0.6;
const ART_W = 240;
const ART_H = 280;
const SS = 4;
const W = ART_W * SS;
const H = ART_H * SS;
const ANCHOR = { x: 120, y: 178 };
const ANCHOR_WORLD = new THREE.Vector3(0, 0.5, 0);
const MARGIN = 7;
const AUTHORED = [0, 1, 2, 3, 4];

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const INK = hex("#0D1E3A");
const SEA = hex("#258F98");
// Fills sampled from app/art/wayfarer.svg; `group` decides where ink is drawn.
const TOON = new Map([
  [PALETTE.hull, { group: "hull", lit: "#5A3B2A", shade: "#3A2720" }],
  [PALETTE.strake, { group: "hull", lit: "#9A6A45", shade: "#7F533A" }],
  [PALETTE.rail, { group: "rail", lit: "#A8794E", shade: "#895A3B" }],
  [PALETTE.bulwark, { group: "bulwark", lit: "#6E4A32", shade: "#4D3325" }],
  [PALETTE.deck, { group: "deck", lit: "#A0714B", shade: "#895A3B" }],
  [PALETTE.hullDark, { group: "part", lit: "#5F3F2D", shade: "#442E22" }],
  [PALETTE.spar, { group: "part", lit: "#9A6A45", shade: "#6E4A32" }],
  [PALETTE.sail, { group: "sail", lit: "#F6E7C8", shade: "#DCC59E" }],
  [PALETTE.stripe, { group: "sail", lit: "#6A8D8D", shade: "#557575" }],
  [PALETTE.sailShade, { group: "jib", lit: "#F6E7C8", shade: "#DCC59E" }],
  [PALETTE.pennant, { group: "part", lit: "#D89531", shade: "#B87A22" }],
]);
const LIGHT = new THREE.Vector3(-0.55, 1, 0.5).normalize();

const forward = new THREE.Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION)); // toward the camera
const up = new THREE.Vector3(0, Math.cos(ELEVATION), -Math.sin(ELEVATION));

/** World triangles with their toon fill, outline group and camera-facing normal. */
function triangles(heading) {
  const model = poseForHeading(buildShip({ stripe: true }), heading);
  model.updateMatrixWorld(true);
  const out = [];
  let meshIndex = 0;
  model.traverse((object) => {
    if (!object.isMesh) return;
    meshIndex += 1;
    const style = TOON.get(object.material.color.getHex());
    if (!style) throw new Error(`no toon fill for #${object.material.color.getHexString()}`);
    // Hull and strake share one outline; every box and spar gets its own.
    const group = style.group === "part" ? `part${meshIndex}` : style.group;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    const position = geometry.getAttribute("position");
    // Cloth is shaded per pixel from smoothed vertex normals, so the shadow on
    // a bellied sail is one clean curve instead of a staircase of facets.
    const smooth = style.group === "sail" || style.group === "jib";
    const faces = [];
    const shared = new Map();
    const keyOf = (p) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    for (let i = 0; i < position.count; i += 3) {
      const points = [0, 1, 2].map((c) =>
        new THREE.Vector3().fromBufferAttribute(position, i + c).applyMatrix4(object.matrixWorld),
      );
      const raw = new THREE.Vector3()
        .subVectors(points[1], points[0])
        .cross(new THREE.Vector3().subVectors(points[2], points[0]));
      if (raw.lengthSq() < 1e-12) continue;
      raw.normalize();
      faces.push({ points, raw });
      if (smooth) {
        for (const p of points) {
          const key = keyOf(p);
          shared.set(key, (shared.get(key) ?? new THREE.Vector3()).add(raw));
        }
      }
    }
    for (const { points, raw } of faces) {
      const normal = raw.clone();
      if (normal.dot(forward) < 0) normal.negate();
      const lit = normal.dot(LIGHT) > 0.32;
      const tri = { points, fill: hex(lit ? style.lit : style.shade), group };
      if (smooth) {
        tri.normals = points.map((p) => shared.get(keyOf(p)).clone().normalize());
        tri.tones = [hex(style.lit), hex(style.shade)];
      }
      out.push(tri);
    }
  });
  return out;
}

/** Orthographic projection to artboard units at scale k (pixels per world unit). */
function project(point, k) {
  const d = new THREE.Vector3().subVectors(point, ANCHOR_WORLD);
  return { x: ANCHOR.x + k * d.x, y: ANCHOR.y - k * d.dot(up), depth: -d.dot(forward) };
}

/** One scale for every facing, the largest that keeps all of them inside the margin. */
function fitScale() {
  let k = Infinity;
  for (const heading of AUTHORED) {
    for (const { points } of triangles(heading)) {
      for (const point of points) {
        const p = project(point, 1);
        const dx = p.x - ANCHOR.x;
        const dy = p.y - ANCHOR.y;
        const pad = MARGIN + INK_PX;
        if (dx > 0) k = Math.min(k, (ART_W - pad - ANCHOR.x) / dx);
        if (dx < 0) k = Math.min(k, (ANCHOR.x - pad) / -dx);
        if (dy > 0) k = Math.min(k, (ART_H - pad - ANCHOR.y) / dy);
        if (dy < 0) k = Math.min(k, (ANCHOR.y - pad) / -dy);
      }
    }
  }
  return k;
}

function render(heading, k) {
  const depth = new Float32Array(W * H).fill(Infinity);
  const group = new Int32Array(W * H).fill(-1);
  const color = new Uint8Array(W * H * 3);
  const groups = new Map();
  for (const tri of triangles(heading)) {
    if (!groups.has(tri.group)) groups.set(tri.group, groups.size);
    const id = groups.get(tri.group);
    const [a, b, c] = tri.points.map((p) => {
      const q = project(p, k);
      return { x: q.x * SS, y: q.y * SS, z: q.depth };
    });
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x)) / area;
        const w1 = ((a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a.z + w1 * b.z + w2 * c.z;
        const i = y * W + x;
        if (z >= depth[i]) continue;
        depth[i] = z;
        group[i] = id;
        if (tri.normals) {
          const n = new THREE.Vector3()
            .addScaledVector(tri.normals[0], w0)
            .addScaledVector(tri.normals[1], w1)
            .addScaledVector(tri.normals[2], w2);
          if (n.dot(forward) < 0) n.negate();
          color.set(tri.tones[n.normalize().dot(LIGHT) > 0.32 ? 0 : 1], i * 3);
        } else {
          color.set(tri.fill, i * 3);
        }
      }
    }
  }

  // Ink: a disc stamped on every pixel where the outline group changes. The
  // silhouette (against empty space) gets the full width, part seams less.
  const ink = new Uint8Array(W * H);
  const stamp = (cx, cy, radius) => {
    const r = Math.ceil(radius);
    for (let y = cy - r; y <= cy + r; y += 1) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - r; x <= cx + r; x += 1) {
        if (x < 0 || x >= W) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) ink[y * W + x] = 1;
      }
    }
  };
  const outer = (INK_PX * SS) / 2;
  const inner = (INNER_PX * SS) / 2;
  for (let y = 0; y < H - 1; y += 1) {
    for (let x = 0; x < W - 1; x += 1) {
      const i = y * W + x;
      for (const j of [i + 1, i + W]) {
        if (group[i] === group[j]) continue;
        const silhouette = group[i] === -1 || group[j] === -1;
        // Stamp on the nearer side's pixel so a seam hugs the front part.
        const near = silhouette ? (group[i] === -1 ? j : i) : depth[i] <= depth[j] ? i : j;
        stamp(near % W, Math.floor(near / W), silhouette ? outer : inner);
      }
    }
  }

  const big = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i += 1) {
    if (ink[i]) {
      big.set([...INK, 255], i * 4);
    } else if (group[i] !== -1) {
      big.set([color[i * 3], color[i * 3 + 1], color[i * 3 + 2], 255], i * 4);
    }
  }
  return { big, ink, group, color };
}

// ---------------------------------------------------------------------------
// Vector trace. The render is flat colour by construction, so each fill is a
// region of identical pixels: trace its boundary on the pixel grid, simplify,
// and emit one path per fill. A navy silhouette goes underneath; every gap the
// fills leave is therefore ink, which is exactly what the outlines are.

/** Pixel-crack boundary loops of a mask, clockwise around filled pixels (y down). */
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

/** Simplifies a closed loop: split at the point farthest from the first. */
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

const MIN_AREA = 10; // supersampled pixels; smaller specks are noise
const TOLERANCE = 1.1; // supersampled pixels, ~0.28 artboard px

function pathData(mask) {
  const parts = [];
  for (const loop of loops(mask)) {
    if (Math.abs(area(loop)) < MIN_AREA) continue;
    const points = simplify(loop, TOLERANCE);
    if (points.length < 3) continue;
    parts.push(
      `M${points.map(([x, y]) => `${+(x / SS).toFixed(2)} ${+(y / SS).toFixed(2)}`).join("L")}Z`,
    );
  }
  return parts.join("");
}

const toHex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;

function trace({ ink, group, color }) {
  const solid = (i) => ink[i] === 1 || group[i] !== -1;
  const silhouette = new Uint8Array(W * H);
  const fills = new Map();
  for (let i = 0; i < W * H; i += 1) {
    if (!solid(i)) continue;
    silhouette[i] = 1;
    if (ink[i]) continue;
    const fill = toHex([color[i * 3], color[i * 3 + 1], color[i * 3 + 2]]);
    if (!fills.has(fill)) fills.set(fill, []);
    fills.get(fill).push(i);
  }
  const paths = [`<path d="${pathData(silhouette)}" fill="${toHex(INK)}"/>`];
  // Biggest fills first; each grows one pixel into neighbouring fills (never
  // into ink), so two flat colours meet without a navy hairline between them.
  const order = [...fills.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [fill, pixels] of order) {
    const mask = new Uint8Array(W * H);
    for (const i of pixels) mask[i] = 1;
    for (const i of pixels) {
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j >= 0 && j < W * H && !ink[j] && group[j] !== -1) mask[j] = 1;
      }
    }
    const d = pathData(mask);
    if (d) paths.push(`<path d="${d}" fill="${fill}"/>`);
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_W}" height="${ART_H}" viewBox="0 0 ${ART_W} ${ART_H}">`,
    ...paths.map((p) => `  ${p}`),
    "</svg>",
    "",
  ].join("\n");
}

/** Box-filtered downsample with premultiplied alpha, so edges stay clean. */
function shrink(pixels, width, height, factor) {
  const w = Math.floor(width / factor);
  const h = Math.floor(height / factor);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const i = ((y * factor + dy) * width + (x * factor + dx)) * 4;
          const alpha = pixels[i + 3] / 255;
          r += pixels[i] * alpha;
          g += pixels[i + 1] * alpha;
          b += pixels[i + 2] * alpha;
          a += alpha;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) out.set([r / a, g / a, b / a].map(Math.round), o);
      out[o + 3] = Math.round((a / (factor * factor)) * 255);
    }
  }
  return { width: w, height: h, pixels: out };
}

/** Resamples to an arbitrary width (area average), optionally mirrored, over a background. */
function sprite(pixels, width, height, targetWidth, mirror) {
  const scale = width / targetWidth;
  const tw = targetWidth;
  const th = Math.round(height / scale);
  const out = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y += 1) {
    for (let x = 0; x < tw; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let sy = Math.floor(y * scale); sy < Math.floor((y + 1) * scale); sy += 1) {
        for (let sx = Math.floor(x * scale); sx < Math.floor((x + 1) * scale); sx += 1) {
          const ix = mirror ? width - 1 - sx : sx;
          const i = (sy * width + ix) * 4;
          const alpha = pixels[i + 3] / 255;
          r += pixels[i] * alpha;
          g += pixels[i + 1] * alpha;
          b += pixels[i + 2] * alpha;
          a += alpha;
          n += 1;
        }
      }
      const o = (y * tw + x) * 4;
      const cover = a / n;
      out[o] = Math.round((a ? r / a : 0) * cover + SEA[0] * (1 - cover));
      out[o + 1] = Math.round((a ? g / a : 0) * cover + SEA[1] * (1 - cover));
      out[o + 2] = Math.round((a ? b / a : 0) * cover + SEA[2] * (1 - cover));
      out[o + 3] = 255;
    }
  }
  return { width: tw, height: th, pixels: out };
}

mkdirSync(output, { recursive: true });
const k = fitScale();
process.stdout.write(`scale ${k.toFixed(2)} px/unit, elevation ${(ELEVATION * 180) / Math.PI} deg\n`);
const frames = new Map();
for (const heading of AUTHORED) {
  const result = render(heading, k);
  const big = result.big;
  frames.set(heading, big);
  const name = COMPASS[heading];
  writeFileSync(resolve(output, `ship-${name}.svg`), trace(result));
  writeFileSync(resolve(output, `ship-toon-${name}@4x.png`), encodePng(W, H, big));
  const small = shrink(big, W, H, SS);
  writeFileSync(resolve(output, `ship-toon-${name}.png`), encodePng(small.width, small.height, small.pixels));
  process.stdout.write(`rendered ${name}\n`);
}

// All eight bearings at the chart's 86 px, mirrored exactly as the script does.
const CHART_W = 86;
const cells = COMPASS.map((_, heading) => {
  const source = heading <= 4 ? heading : 8 - heading;
  return sprite(frames.get(source), W, H, CHART_W, heading > 4);
});
const gap = 10;
const stripW = cells.length * (CHART_W + gap) + gap;
const stripH = cells[0].height + gap * 2;
const strip = Buffer.alloc(stripW * stripH * 4);
for (let i = 0; i < stripW * stripH; i += 1) strip.set([...SEA, 255], i * 4);
cells.forEach((cell, n) => {
  for (let y = 0; y < cell.height; y += 1) {
    cell.pixels.copy(strip, ((y + gap) * stripW + gap + n * (CHART_W + gap)) * 4, y * cell.width * 4, (y + 1) * cell.width * 4);
  }
});
writeFileSync(resolve(output, "ship-toon-strip.png"), encodePng(stripW, stripH, strip));
process.stdout.write(`wrote ${output}\n`);

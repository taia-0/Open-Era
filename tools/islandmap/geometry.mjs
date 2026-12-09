/**
 * Geometry shared by the island-map generator: seeded randomness, the atlas
 * coastline in base units, star-shaped blobs, and SVG path strings.
 *
 * Base units: the map artboards are 1600 x 1100 and the script draws them at
 * x10 over the 16000 x 11000 shore, so one base unit is ten map units.
 */
import { coastRadiusAt } from "../../src/world/atlas.ts";

export const BASE = 10;
export const MAP_W = 1600;
export const MAP_H = 1100;
export const CX = MAP_W / 2;
export const CY = MAP_H / 2;

/** mulberry32: small, fast, and the same sequence on every machine. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.pick = (list) => list[Math.floor(next() * list.length) % list.length];
  next.chance = (p) => next() < p;
  return next;
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The atlas shoreline at a bearing, in base units from the map centre. */
export function coastAt(map, angle) {
  return coastRadiusAt(map, angle) / BASE;
}

export function polar(point) {
  const dx = point[0] - CX;
  const dy = point[1] - CY;
  return { angle: Math.atan2(dy, dx), distance: Math.hypot(dx, dy) };
}

/** Fraction of the shoreline radius at a point (1 = on the nominal coast). */
export function shoreFraction(map, point) {
  const { angle, distance } = polar(point);
  return distance / coastAt(map, angle);
}

/** A shell of the coastline: k = 1 is the shore, 0.93 the land edge. */
export function shell(map, k, steps = 200) {
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const r = coastAt(map, angle) * k;
    points.push([CX + Math.cos(angle) * r, CY + Math.sin(angle) * r]);
  }
  return points;
}

/** Pull every vertex inside the k shell, radially about the map centre. */
export function clampToShell(map, points, k) {
  return points.map((p) => {
    const { angle, distance } = polar(p);
    const limit = coastAt(map, angle) * k;
    if (distance <= limit) return p;
    return [CX + Math.cos(angle) * limit, CY + Math.sin(angle) * limit];
  });
}

/** A smooth periodic wobble: radius multiplier for a blob at angle a. */
export function wobble(random, roughness, harmonics = 5) {
  const terms = [];
  for (let k = 2; k < 2 + harmonics; k += 1) {
    terms.push({ k, amp: (roughness * random.range(0.4, 1)) / k, phase: random.range(0, Math.PI * 2) });
  }
  return (a) => 1 + terms.reduce((sum, t) => sum + t.amp * Math.sin(t.k * a + t.phase), 0);
}

export function blob(cx, cy, rx, ry, random, roughness = 0.25, steps = 56) {
  const w = wobble(random, roughness);
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const m = w(a);
    points.push([cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m]);
  }
  return points;
}

/**
 * A star-shaped region around (cx, cy) that stops, along every ray, at the
 * first point that `blocked` rejects. Used for forest and ground masses so
 * they flow around towns, sites and the harbour instead of covering them.
 */
export function carvedBlob(cx, cy, rx, ry, random, blocked, roughness = 0.22, steps = 72) {
  const w = wobble(random, roughness);
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const reach = w(a);
    const dx = Math.cos(a) * rx * reach;
    const dy = Math.sin(a) * ry * reach;
    let t = 0;
    const step = 0.04;
    while (t < 1 && !blocked([cx + dx * (t + step), cy + dy * (t + step)])) t += step;
    t = Math.max(t, 0.06);
    points.push([cx + dx * t, cy + dy * t]);
  }
  return points;
}

export function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

export function insidePolygon(points, [x, y]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function bounds(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/** Evenly re-spaced points along a closed polygon. */
export function resample(points, spacing) {
  const out = [];
  const n = points.length;
  let carry = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = carry;
    while (t < length) {
      const f = t / length;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      t += spacing;
    }
    carry = t - length;
  }
  return out.length >= 3 ? out : points;
}

const fmt = (v) => {
  const s = v.toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s === "-0" ? "0" : s;
};
const pt = (p) => `${fmt(p[0])} ${fmt(p[1])}`;

/** Straight-edged path, closed or open. */
export function polyD(points, closed = true) {
  return `M${points.map(pt).join("L")}${closed ? "Z" : ""}`;
}

/** Catmull-Rom through the points as cubic Beziers. */
export function smoothD(points, closed = true, tension = 1) {
  const n = points.length;
  if (n < 3) return polyD(points, closed);
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${pt(points[0])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = [p1[0] + ((p2[0] - p0[0]) / 6) * tension, p1[1] + ((p2[1] - p0[1]) / 6) * tension];
    const c2 = [p2[0] - ((p3[0] - p1[0]) / 6) * tension, p2[1] - ((p3[1] - p1[1]) / 6) * tension];
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return closed ? `${d}Z` : d;
}

/** A scalloped "cloud" outline: one outward bump per resampled edge. */
export function cloudD(points, spacing, puff = 0.6) {
  const ring = resample(points, spacing);
  const n = ring.length;
  // Orientation decides which side is "outward".
  let signed = 0;
  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    signed += x1 * y2 - x2 * y1;
  }
  const out = signed > 0 ? -1 : 1;
  let d = `M${pt(ring[0])}`;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (dy / len) * out;
    const ny = (-dx / len) * out;
    const h = len * puff;
    const c1 = [a[0] + dx * 0.15 + nx * h, a[1] + dy * 0.15 + ny * h];
    const c2 = [a[0] + dx * 0.85 + nx * h, a[1] + dy * 0.85 + ny * h];
    d += `C${pt(c1)} ${pt(c2)} ${pt(b)}`;
  }
  return `${d}Z`;
}

export function ellipseD(cx, cy, rx, ry) {
  const k = 0.5523;
  return (
    `M${fmt(cx + rx)} ${fmt(cy)}` +
    `C${fmt(cx + rx)} ${fmt(cy + ry * k)} ${fmt(cx + rx * k)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)}` +
    `C${fmt(cx - rx * k)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + ry * k)} ${fmt(cx - rx)} ${fmt(cy)}` +
    `C${fmt(cx - rx)} ${fmt(cy - ry * k)} ${fmt(cx - rx * k)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)}` +
    `C${fmt(cx + rx * k)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - ry * k)} ${fmt(cx + rx)} ${fmt(cy)}Z`
  );
}

/** Distance from p to the segment ab. */
export function segmentDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/**
 * Poisson-ish scatter: up to `count` points inside `accept`, no two closer
 * than `spacing`. Deterministic for a given random source.
 */
export function scatter(random, box, count, spacing, accept, tries = 40) {
  const points = [];
  const cell = spacing;
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const near = ([x, y]) => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        for (const q of grid.get(`${gx + i},${gy + j}`) ?? []) {
          if (Math.hypot(q[0] - x, q[1] - y) < spacing) return true;
        }
      }
    }
    return false;
  };
  for (let attempt = 0; attempt < count * tries && points.length < count; attempt += 1) {
    const p = [random.range(box.minX, box.maxX), random.range(box.minY, box.maxY)];
    if (!accept(p) || near(p)) continue;
    points.push(p);
    const k = key(p[0], p[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  return points;
}

/**
 * Toolkit for script-drawn chart island art (see draw.mjs).
 *
 * The geometry is the layout guides' (guides.mjs): the atlas coastline in the
 * 600 x 400 chart frame, as a three-quarter top surface. On that the toolkit
 * builds the look of the three Quiver islands: cliffs extruded down and a
 * little east, navy ink, flat fills with one lighter and one darker tone lit
 * from the upper left, and pieces (trees, hills, houses) drawn to match.
 * Shading is laid with clip paths so every tone stays a flat shape.
 */
import { WORLD_ATLAS, coastRadiusAt } from "../../src/world/atlas.ts";

export const INK = "#192D49";
let clipId = 0;
/** Clip paths for the island being drawn; draw.mjs resets them per island. */
export const defs = [];
export function resetArt() {
  defs.length = 0;
  clipId = 0;
}
export const W_OUTER = 3.0;
export const W_EDGE = 2.4;
export const W_MID = 1.7;
export const W_FINE = 1.25;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => (Math.round(n * 100) / 100).toString();
export const pt = ([x, y]) => `${f(x)},${f(y)}`;
export const poly = (pts) => `M${pts.map(pt).join("L")}Z`;
export const line = (pts) => `M${pts.map(pt).join("L")}`;

/** Smooth closed path through points (Catmull-Rom as cubic Béziers). */
export function smooth(pts, tension = 1) {
  const n = pts.length;
  let d = `M${pt(pts[0])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + ((p2[0] - p0[0]) / 6) * tension, p1[1] + ((p2[1] - p0[1]) / 6) * tension];
    const c2 = [p2[0] - ((p3[0] - p1[0]) / 6) * tension, p2[1] - ((p3[1] - p1[1]) / 6) * tension];
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d + "Z";
}

/** Smooth open path. */
export function smoothOpen(pts, tension = 1) {
  const n = pts.length;
  let d = `M${pt(pts[0])}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const c1 = [p1[0] + ((p2[0] - p0[0]) / 6) * tension, p1[1] + ((p2[1] - p0[1]) / 6) * tension];
    const c2 = [p2[0] - ((p3[0] - p1[0]) / 6) * tension, p2[1] - ((p3[1] - p1[1]) / 6) * tension];
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

export function blobPts(cx, cy, rx, ry, rand, { n = 9, wobble = 0.12, rot = 0 } = {}) {
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = rot + (i / n) * Math.PI * 2;
    const k = 1 + (rand() * 2 - 1) * wobble;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
}
export const blob = (...args) => smooth(blobPts(...args));

// ---------------------------------------------------------------- projection
const ART_W = 600, ART_H = 400, FIT = 0.74, SQUASH = 0.8, CENTRE_Y = ART_H * 0.44;

export function projector(id) {
  const island = WORLD_ATLAS.islands.find((i) => i.id === id);
  const map = island.map;
  const k = (FIT * 0.5 * ART_W) / (map.size.width * 0.42);
  const cx = ART_W / 2, cy = CENTRE_Y;
  const at = (x, y) => [cx + (x - map.size.width / 2) * k, cy + (y - map.size.height / 2) * k * SQUASH];
  const radius = (a) => coastRadiusAt(map, a) * k;
  const site = (sid) => { const s = map.sites.find((q) => q.id === sid); return at(s.x, s.y); };
  return { island, map, k, cx, cy, at, radius, site, SQUASH };
}

/**
 * The island's top-surface outline: the atlas coastline made irregular, with
 * extra headlands (+amp) and coves (-amp) as gaussian bumps by bearing.
 * Bearings are in degrees, 0 = east, 90 = south (screen y down).
 */
export function coastline(proj, { seed = 1, n = 104, rough = 1, bumps = [], scale = 1 } = {}) {
  const r = rng(seed);
  const ph = [r() * 6.3, r() * 6.3, r() * 6.3, r() * 6.3];
  const jit = Array.from({ length: n }, () => r() * 2 - 1);
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    let m = 1 + rough * (0.022 * Math.sin(4 * a + ph[0]) + 0.018 * Math.sin(7 * a + ph[1]) + 0.012 * Math.sin(11 * a + ph[2]) + 0.006 * Math.sin(17 * a + ph[3]) + 0.007 * jit[i]);
    for (const b of bumps) {
      let d = (a * 180) / Math.PI - b.angle;
      d = ((d + 540) % 360) - 180;
      m += b.amp * Math.exp(-(d * d) / (2 * b.width * b.width));
    }
    const rad = proj.radius(a) * m * scale;
    pts.push([proj.cx + Math.cos(a) * rad, proj.cy + Math.sin(a) * rad * SQUASH]);
  }
  return pts;
}

/** Point on a coastline polygon nearest a bearing (degrees). */
export function coastAt(proj, pts, angleDeg) {
  const n = pts.length;
  const i = Math.round((((angleDeg % 360) + 360) % 360) / 360 * n) % n;
  return pts[i];
}

/** Scale a coastline toward the centre by a factor that may vary by bearing. */
export function inset(proj, pts, factor) {
  return pts.map(([x, y], i) => {
    const a = (i / pts.length) * Math.PI * 2;
    const s = typeof factor === "function" ? factor((a * 180) / Math.PI) : factor;
    return [proj.cx + (x - proj.cx) * s, proj.cy + (y - proj.cy) * s];
  });
}

// ------------------------------------------------------------------- cliffs
/**
 * Extrude the top outline downward (and a little east) into cliffs, as a
 * high three-quarter view from the south sees them.
 * Returns the silhouette path and facet shapes.
 */
export function cliffs(top, { h = 44, ex = 13, seed = 7, coves = [], tones, coveTones, step = 0.75 } = {}) {
  const r = rng(seed);
  const sh = ex / h;
  const uv = top.map(([x, y]) => [x - sh * y, y]);
  let umin = Infinity, umax = -Infinity;
  for (const [u] of uv) { umin = Math.min(umin, u); umax = Math.max(umax, u); }
  const span = (u) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < uv.length; i += 1) {
      const [u1, v1] = uv[i], [u2, v2] = uv[(i + 1) % uv.length];
      if ((u1 <= u && u2 >= u) || (u2 <= u && u1 >= u)) {
        const t = u2 === u1 ? 0 : (u - u1) / (u2 - u1);
        const v = v1 + t * (v2 - v1);
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
    }
    return [lo, hi];
  };
  const us = [];
  for (let u = umin + 0.05; u < umax - 0.05; u += step) us.push(u);
  us.push(umax - 0.05);
  const cols = us.map((u) => { const [lo, hi] = span(u); return { u, lo, hi }; });
  const back = (u, v) => [u + sh * v, v];
  const inCove = (x) => coves.find((c) => x >= c.x0 && x <= c.x1);

  // Facet breaks along u, then a jagged bottom per facet.
  const breaks = [umin + 0.05];
  while (breaks[breaks.length - 1] < umax - 8) breaks.push(breaks[breaks.length - 1] + 11 + r() * 15);
  breaks[breaks.length - 1] = umax - 0.05;
  const jagAt = new Map();
  const bottomPts = [];
  const facets = [];
  for (let b = 0; b < breaks.length - 1; b += 1) {
    const ua = breaks[b], ub = breaks[b + 1];
    const seg = cols.filter((c) => c.u >= ua && c.u <= ub);
    if (seg.length < 2) continue;
    const mid = seg[Math.floor(seg.length * (0.35 + r() * 0.3))];
    const xMid = back(mid.u, mid.hi)[0];
    const cove = inCove(xMid);
    const ja = jagAt.get(ua) ?? (r() * 3);
    const jb = r() * 3;
    jagAt.set(ub, jb);
    const jm = cove ? (ja + jb) / 2 + 1 : 2 + r() * 4.5;
    const hv = (u) => 1 + 0.07 * Math.sin(u * 0.045 + seed) + 0.05 * Math.sin(u * 0.11 + seed * 2);
    const hh = (c) => h * hv(c.u) * (cove ? cove.drop ?? 1 : 1);
    const bot = [
      back(seg[0].u, seg[0].hi + hh(seg[0]) + ja),
      back(mid.u, mid.hi + hh(mid) + jm),
      back(seg[seg.length - 1].u, seg[seg.length - 1].hi + hh(seg[seg.length - 1]) + jb),
    ];
    const topEdge = seg.map((c) => back(c.u, c.hi));
    const slope = (seg[seg.length - 1].hi - seg[0].hi) / (seg[seg.length - 1].u - seg[0].u);
    facets.push({ topEdge, bot, slope, cove, mid: back(mid.u, mid.hi) });
    bottomPts.push(bot[0], bot[1]);
    if (b === breaks.length - 2) bottomPts.push(bot[2]);
  }
  const topChain = cols.map((c) => back(c.u, c.lo));
  const silhouette = poly([...topChain, ...bottomPts.slice().reverse()]);
  return { silhouette, facets, topChain, bottomPts, back, cols, sh };
}

/** Render cliff facets with flat tones by orientation (lit from upper left). */
export function cliffArt(cl, { tones, coveTones, seed = 3 }) {
  const r = rng(seed);
  const out = [];
  const lines = [];
  for (let i = 0; i < cl.facets.length; i += 1) {
    const fc = cl.facets[i];
    const thin = Math.abs(fc.bot[2][0] - fc.bot[0][0]) < 6 || i === cl.facets.length - 1;
    const shape = poly([...fc.topEdge, fc.bot[2], fc.bot[1], fc.bot[0]]);
    if (fc.cove) {
      const t = coveTones;
      out.push(`<path d="${shape}" fill="${t.base}"/>`);
      continue;
    }
    // slope > 0: shore runs down to the right (south-west facing, lit).
    let tone = fc.slope > 0.35 ? tones.light : fc.slope < -0.25 ? tones.dark : tones.base;
    if (r() < 0.28) tone = tone === tones.light ? tones.base : tone === tones.base ? (r() < 0.5 ? tones.light : tones.dark) : tones.base;
    out.push(`<path d="${shape}" fill="${tone}"/>`);
    // A lit bevel on the left part of some facets, kept inside the facet.
    if (!thin && tone !== tones.light && r() < 0.55) {
      const k = Math.max(2, Math.floor(fc.topEdge.length * (0.25 + r() * 0.15)));
      const te = fc.topEdge.slice(0, k);
      const last = te[te.length - 1];
      const [b0, b1] = fc.bot;
      const t = Math.min(1, Math.max(0, (last[0] - b0[0]) / ((b1[0] - b0[0]) || 1)));
      const yb = b0[1] + (b1[1] - b0[1]) * t;
      const cid = `fc${(clipId += 1)}`;
      defs.push(`<clipPath id="${cid}"><path d="${shape}"/></clipPath>`);
      out.push(`<path d="${poly([...te, [last[0], yb - 2], b0])}" fill="${tone === tones.dark ? tones.base : tones.light}" clip-path="url(#${cid})"/>`);
    }
    // Break line between facets, sometimes stopping short of the top.
    if (i > 0 && !thin && !cl.facets[i - 1].cove) {
      const a = fc.topEdge[0], b = fc.bot[0];
      const startT = r() < 0.3 ? 0.25 + r() * 0.3 : 0;
      const s = [a[0] + (b[0] - a[0]) * startT, a[1] + (b[1] - a[1]) * startT];
      lines.push(`<path d="${line([s, b])}" stroke="${INK}" stroke-width="${W_MID}" stroke-linecap="round"/>`);
    }
    // An occasional short crack rising from the bottom.
    if (!thin && r() < 0.35) {
      const m = fc.bot[1];
      lines.push(`<path d="${line([m, [m[0] + (r() - 0.5) * 3, m[1] - 10 - r() * 12]])}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linecap="round"/>`);
    }
  }
  // Cove sides get an edge line.
  for (let i = 1; i < cl.facets.length; i += 1) {
    if (!!cl.facets[i].cove !== !!cl.facets[i - 1].cove) {
      const fc = cl.facets[i];
      lines.push(`<path d="${line([fc.topEdge[0], fc.bot[0]])}" stroke="${INK}" stroke-width="${W_MID}" stroke-linecap="round"/>`);
    }
  }
  return out.join("\n") + "\n" + lines.join("\n");
}

/** A sand apron at sea level below part of the cliff base. */
export function apron(cl, x0, x1, depth, { seed = 5, fill, lift = 6 } = {}) {
  const r = rng(seed);
  const pts = cl.bottomPts.filter(([x]) => x >= x0 && x <= x1);
  if (pts.length < 2) return "";
  const upper = pts.map(([x, y]) => [x, y - lift]);
  const maxNear = (x) => Math.max(...cl.bottomPts.filter(([q]) => Math.abs(q - x) < 14).map(([, y]) => y));
  const lower = [];
  const n = Math.max(4, Math.round((x1 - x0) / 9));
  for (let i = n; i >= 0; i -= 1) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const env = Math.sin(Math.PI * t) ** 0.5;
    lower.push([x + 4 * env, maxNear(x) + (depth * (0.85 + r() * 0.3)) * env - (1 - env) * lift]);
  }
  return `<path d="${smooth([...upper, ...lower], 0.5)}" fill="${fill}" stroke="${INK}" stroke-width="${W_EDGE}" stroke-linejoin="round"/>`;
}

// --------------------------------------------------------------- primitives
/** Fill a shape, then lay lighter/darker shapes clipped to it, then outline. */
export function shaded(d, { base, light, dark, lightD, darkD, sw = W_MID, stroke = INK, extra = "" }) {
  const id = `c${(clipId += 1)}`;
  defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
  let s = `<path d="${d}" fill="${base}"/>`;
  if (darkD) s += `<path d="${darkD}" fill="${dark}" clip-path="url(#${id})"/>`;
  if (lightD) s += `<path d="${lightD}" fill="${light}" clip-path="url(#${id})"/>`;
  if (extra) s += `<g clip-path="url(#${id})">${extra}</g>`;
  s += `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  return s;
}

export function tree(x, y, rr, t, rand) {
  const cy = y - rr * 0.85;
  const crown = blob(x, cy, rr, rr * 0.92, rand, { n: 8, wobble: 0.07 });
  const shadow = `<ellipse cx="${f(x + rr * 0.35)}" cy="${f(y + rr * 0.05)}" rx="${f(rr * 0.95)}" ry="${f(rr * 0.42)}" fill="${t.shadow}"/>`;
  const dark = `M${pt([x - rr * 1.3, cy + rr * 0.15])}Q${pt([x, cy + rr * 0.55])} ${pt([x + rr * 1.3, cy - rr * 0.45])}L${pt([x + rr * 1.4, cy + rr * 1.5])}L${pt([x - rr * 1.4, cy + rr * 1.5])}Z`;
  const light = blob(x - rr * 0.33, cy - rr * 0.35, rr * 0.42, rr * 0.32, rand, { n: 7, wobble: 0.1 });
  return shadow + shaded(crown, { base: t.base, dark: t.dark, light: t.light, darkD: dark, lightD: light, sw: W_MID });
}

export function pine(x, y, hh, t) {
  const w = hh * 0.55;
  const d = `M${pt([x, y - hh])}L${pt([x + w * 0.32, y - hh * 0.62])}L${pt([x + w * 0.2, y - hh * 0.62])}L${pt([x + w * 0.5, y - hh * 0.22])}L${pt([x - w * 0.5, y - hh * 0.22])}L${pt([x - w * 0.2, y - hh * 0.62])}L${pt([x - w * 0.32, y - hh * 0.62])}Z`;
  return `<rect x="${f(x - 1.2)}" y="${f(y - hh * 0.25)}" width="2.4" height="${f(hh * 0.25)}" fill="${t.trunk}" stroke="${INK}" stroke-width="${W_FINE}"/>` +
    shaded(d, { base: t.base, dark: t.dark, darkD: `M${pt([x, y - hh - 2])}L${pt([x + w, y - hh])}L${pt([x + w, y])}L${pt([x, y])}Z`, sw: W_MID });
}

/** A low dome hill. */
export function hill(x, y, rx, ry, t, rand) {
  const pts = [];
  const n = 14;
  for (let i = 0; i <= n; i += 1) {
    const a = Math.PI + (i / n) * Math.PI; // left → over the top → right
    const k = 1 + (rand() - 0.5) * 0.06;
    pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]);
  }
  const base = [];
  for (let i = 1; i < 8; i += 1) {
    const a = (i / 8) * Math.PI;
    base.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry * 0.28]);
  }
  const d = smooth([...pts, ...base], 0.7);
  const dark = `M${pt([x + rx * 0.05, y - ry * 1.3])}Q${pt([x + rx * 0.25, y - ry * 0.2])} ${pt([x - rx * 0.4, y + ry * 0.4])}L${pt([x + rx * 1.2, y + ry * 0.5])}L${pt([x + rx * 1.2, y - ry * 1.3])}Z`;
  const light = `M${pt([x - rx * 0.85, y - ry * 0.05])}Q${pt([x - rx * 0.7, y - ry * 0.85])} ${pt([x - rx * 0.1, y - ry * 0.95])}Q${pt([x - rx * 0.45, y - ry * 0.6])} ${pt([x - rx * 0.6, y + ry * 0.05])}Z`;
  const shadow = `<ellipse cx="${f(x + rx * 0.15)}" cy="${f(y + ry * 0.12)}" rx="${f(rx * 1.05)}" ry="${f(ry * 0.32)}" fill="${t.shadow}"/>`;
  return shadow + shaded(d, { base: t.base, dark: t.dark, light: t.light, darkD: dark, lightD: light, sw: W_EDGE });
}

/** A whitewashed house, gable end facing south, east side showing. */
export function house(x, y, o) {
  const { w = 15, d = 13, hh = 9, wall, wallSide, roof, roofLight, roofDark, door, win, chimney = false, flip = false } = o;
  const D = [d * 0.42, -d * 0.62];
  const add = (p, q, s = 1) => [p[0] + q[0] * s, p[1] + q[1] * s];
  const FL = [x - w / 2, y], FR = [x + w / 2, y];
  const FLt = [x - w / 2, y - hh], FRt = [x + w / 2, y - hh];
  const A = [x, y - hh - w * 0.46];
  const E = [x + w / 2 + 1.6, y - hh + 1.4], Wp = [x - w / 2 - 1.6, y - hh + 1.4];
  const s = [];
  s.push(`<ellipse cx="${f(x + w * 0.3)}" cy="${f(y - d * 0.12)}" rx="${f(w * 0.85)}" ry="${f(d * 0.42)}" fill="${o.shadow}"/>`);
  s.push(`<path d="${poly([FR, add(FR, D), add(FRt, D), FRt])}" fill="${wallSide}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  if (o.sideWindow !== false) {
    const c = add([x + w / 2, y - hh * 0.55], D, 0.5);
    s.push(`<path d="${poly([add(c, [-1.4, 1.0]), add(c, [1.4, -1.0]), add(c, [1.4, -3.4]), add(c, [-1.4, -1.4])])}" fill="${win}" stroke="${INK}" stroke-width="0.8"/>`);
  }
  s.push(`<path d="${poly([Wp, add(Wp, D), add(A, D), A])}" fill="${roofLight}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  s.push(`<path d="${poly([A, add(A, D), add(E, D), E])}" fill="${roof}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  if (chimney) {
    const c0 = add([x + w * 0.18, y - hh - w * 0.2], D, 0.55);
    s.push(`<path d="${poly([c0, [c0[0], c0[1] - 6], [c0[0] + 3.2, c0[1] - 6.6], [c0[0] + 3.2, c0[1] - 2]])}" fill="${wallSide}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  }
  s.push(`<path d="${poly([FL, FR, FRt, A, FLt])}" fill="${wall}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  // Roof edge seen from the front.
  const t = 2.0;
  s.push(`<path d="${poly([Wp, A, E, [E[0], E[1] - t * 0.2], [A[0], A[1] - t], [Wp[0], Wp[1] - t * 0.2]])}" fill="${roofDark}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
  const dw = w * 0.26;
  const dx = flip ? x + w * 0.12 : x - w * 0.12 - dw;
  s.push(`<rect x="${f(dx)}" y="${f(y - hh * 0.66)}" width="${f(dw)}" height="${f(hh * 0.66)}" fill="${door}" stroke="${INK}" stroke-width="0.9"/>`);
  const wx = flip ? x - w * 0.36 : x + w * 0.12;
  s.push(`<rect x="${f(wx)}" y="${f(y - hh * 0.72)}" width="${f(w * 0.22)}" height="${f(hh * 0.3)}" fill="${win}" stroke="${INK}" stroke-width="0.8"/>`);
  return s.join("");
}

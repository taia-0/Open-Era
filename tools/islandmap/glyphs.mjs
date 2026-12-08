/**
 * Map glyphs, drawn in three-quarter view on a plan-view map: every object
 * stands on its ground point (x, y) and rises up the screen, lit from the
 * upper left, with dark ink around it. Each function returns path elements
 * `{ d, fill, stroke, width }` in base units; the caller sorts objects by
 * their ground y so nearer things overlap farther ones.
 */
import { ellipseD, polyD, smoothD } from "./geometry.mjs";

const INK_W = 0.9;

const fill = (d, color) => ({ d, fill: color });
const inked = (d, color, P, width = INK_W) => ({ d, fill: color, stroke: P.ink, width });
const line = (d, color, width) => ({ d, stroke: color, width });

/** Broadleaf tree: round crown on a short trunk. */
export function broadleaf(x, y, r, P, { trunk = true } = {}) {
  const out = [];
  if (trunk) out.push(inked(polyD([[x - r * 0.16, y], [x - r * 0.12, y - r * 0.9], [x + r * 0.12, y - r * 0.9], [x + r * 0.16, y]]), P.wood, P, 0.6));
  const cy = y - r * 1.25;
  out.push(inked(ellipseD(x, cy, r, r * 0.9), P.tree, P));
  out.push(fill(ellipseD(x - r * 0.3, cy - r * 0.28, r * 0.52, r * 0.42), P.treeLit));
  return out;
}

/** Conifer: two stacked tiers, lit on the left, snow-tipped in the alpine. */
export function conifer(x, y, r, P, { snow = false } = {}) {
  const h = r * 2.6;
  const top = [x, y - h];
  const tiers = [
    [x - r, y - r * 0.15],
    [x - r * 0.42, y - h * 0.5],
    [x - r * 0.72, y - h * 0.47],
    top,
    [x + r * 0.72, y - h * 0.47],
    [x + r * 0.42, y - h * 0.5],
    [x + r, y - r * 0.15],
  ];
  const out = [inked(polyD(tiers), P.tree, P)];
  out.push(fill(polyD([[x - r * 0.86, y - r * 0.28], [x - r * 0.38, y - h * 0.52], [x - r * 0.6, y - h * 0.49], top, [x, y - r * 0.3]]), P.treeLit));
  if (snow) out.push(fill(polyD([[x - r * 0.3, y - h * 0.78], top, [x + r * 0.3, y - h * 0.78], [x, y - h * 0.84]]), P.ground));
  return out;
}

export function tree(x, y, r, P, random) {
  if (P.mixedTrees) return random.chance(0.5) ? conifer(x, y, r, P) : broadleaf(x, y, r, P);
  if (P.conifer) return conifer(x, y, r, P, { snow: P.snowTrees && random.chance(0.6) });
  return broadleaf(x, y, r, P);
}

/** Jagged edge from a to b: `count` intermediate points pushed sideways. */
function jag(a, b, count, amount, random) {
  const out = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i <= count; i += 1) {
    const t = i / (count + 1);
    const k = random.range(-amount, amount);
    out.push([a[0] + dx * t + nx * k, a[1] + dy * t + ny * k]);
  }
  return out;
}

/**
 * A mountain peak standing on (x, y): w wide at its foot, h tall. The ridge
 * from the summit splits the lit west face from the shaded east face.
 */
export function peak(x, y, w, h, P, random, { snow = false, colors } = {}) {
  const C = colors ?? { lit: P.rockLit, base: P.rock, shade: P.rockShade };
  const left = [x - w / 2, y];
  const right = [x + w / 2, y];
  const top = [x + random.range(-w * 0.08, w * 0.08), y - h];
  const foot = [x + w * random.range(0.02, 0.16), y + h * 0.04];
  const leftEdge = jag(left, top, 3, w * 0.05, random);
  const rightEdge = jag(top, right, 3, w * 0.05, random);
  const ridge = jag(top, foot, 3, w * 0.06, random);
  const outline = [left, ...leftEdge, top, ...rightEdge, right, [x + w * 0.2, y + h * 0.05], [x - w * 0.22, y + h * 0.05]];
  const lit = [left, ...leftEdge, top, ...ridge, foot, [x - w * 0.22, y + h * 0.05]];
  const out = [fill(polyD(outline), C.shade), fill(polyD(lit), C.lit)];
  // A darker band down the middle of the lit face gives the rock some form.
  const band = jag([top[0] - w * 0.03, top[1] + h * 0.15], [x - w * 0.12, y], 2, w * 0.03, random);
  out.push(line(polyD([[top[0] - w * 0.02, top[1] + h * 0.1], ...band, [x - w * 0.14, y - h * 0.05]], false), C.base, Math.max(1, w * 0.03)));
  if (snow) {
    const snowLine = y - h * random.range(0.5, 0.62);
    const above = (p) => p[1] <= snowLine;
    const capLeft = [left, ...leftEdge].filter(above);
    const capRight = [...rightEdge, right].filter(above);
    const zig = [];
    const x0 = capRight.length ? capRight[capRight.length - 1][0] : top[0] + w * 0.12;
    const x1 = capLeft.length ? capLeft[0][0] : top[0] - w * 0.12;
    const steps = 5;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      zig.push([x0 + (x1 - x0) * t, snowLine + (i % 2 ? h * 0.07 : -h * 0.02)]);
    }
    const cap = [...capLeft, top, ...capRight, ...zig];
    out.push(fill(polyD(cap), P.groundShade));
    const litCap = [...capLeft, top, ...ridge.filter(above), ...zig.filter((p) => p[0] < top[0])];
    if (litCap.length >= 3) out.push(fill(polyD(litCap), P.ground));
  }
  out.push({ d: polyD(outline), stroke: P.ink, width: 1.1 });
  return out;
}

/** A rounded hill standing on (x, y), w wide, h tall. */
export function hill(x, y, w, h, P, { lit = P.hill, shade = P.hillShade, snow = false } = {}) {
  const dome = [];
  const steps = 14;
  for (let i = 0; i <= steps; i += 1) {
    const t = Math.PI - (i / steps) * Math.PI;
    dome.push([x + Math.cos(t) * w * 0.5, y - Math.sin(t) * h]);
  }
  const base = [];
  for (let i = 1; i < steps; i += 1) {
    const t = (i / steps) * Math.PI;
    base.push([x + Math.cos(t) * w * 0.5, y + Math.sin(t) * h * 0.14]);
  }
  const outline = [...dome, ...base];
  const out = [fill(smoothD(outline), shade)];
  const litFace = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = Math.PI - (i / steps) * Math.PI * 0.62;
    litFace.push([x + Math.cos(t) * w * 0.5, y - Math.sin(t) * h]);
  }
  litFace.push([x + w * 0.06, y - h * 0.45], [x - w * 0.1, y + h * 0.1], [x - w * 0.4, y + h * 0.06]);
  out.push(fill(smoothD(litFace), lit));
  if (snow) out.push(fill(smoothD([[x - w * 0.22, y - h * 0.86], [x, y - h * 1.0], [x + w * 0.2, y - h * 0.88], [x + w * 0.05, y - h * 0.78], [x - w * 0.1, y - h * 0.8]]), P.ground));
  out.push({ d: smoothD(outline), stroke: P.ink, width: 1 });
  return out;
}

/** A granite tor: a stack of rounded boulders. */
export function tor(x, y, w, P, random) {
  const out = [];
  const stones = [
    [x - w * 0.22, y - w * 0.12, w * 0.3, w * 0.2],
    [x + w * 0.2, y - w * 0.1, w * 0.28, w * 0.18],
    [x, y - w * 0.32, w * 0.3, w * 0.2],
    [x + random.range(-w * 0.08, w * 0.08), y - w * 0.52, w * 0.2, w * 0.14],
  ];
  for (const [sx, sy, rx, ry] of stones) {
    out.push(inked(ellipseD(sx, sy, rx, ry), P.rock, P, 1));
    out.push(fill(ellipseD(sx - rx * 0.25, sy - ry * 0.3, rx * 0.55, ry * 0.45), P.rockLit));
  }
  return out;
}

/** A small rock or boulder lying on the ground. */
export function stone(x, y, r, P) {
  return [inked(ellipseD(x, y - r * 0.5, r, r * 0.62), P.rock, P, 0.7), fill(ellipseD(x - r * 0.25, y - r * 0.68, r * 0.5, r * 0.3), P.rockLit)];
}

/** A grass tuft: three short strokes. */
export function tuft(x, y, s, color) {
  const d = `M${x - s} ${y}L${x - s * 1.3} ${y - s * 1.4}M${x} ${y}L${x} ${y - s * 1.9}M${x + s} ${y}L${x + s * 1.3} ${y - s * 1.4}`;
  return [line(d, color, 0.9)];
}

/** Reeds: a clump of tall thin blades with seed heads. */
export function reeds(x, y, s, P) {
  let d = "";
  for (let i = -2; i <= 2; i += 1) {
    const lean = i * s * 0.35;
    d += `M${(x + i * s * 0.4).toFixed(1)} ${y.toFixed(1)}Q${(x + i * s * 0.4 + lean * 0.3).toFixed(1)} ${(y - s * 2).toFixed(1)} ${(x + i * s * 0.4 + lean).toFixed(1)} ${(y - s * (3.2 - Math.abs(i) * 0.4)).toFixed(1)}`;
  }
  return [line(d, P.reedShade, 0.9), fill(ellipseD(x - s * 0.1, y - s * 3.1, s * 0.22, s * 0.6), P.woodShade), fill(ellipseD(x + s * 0.9, y - s * 2.6, s * 0.2, s * 0.55), P.woodShade)];
}

/**
 * A house seen from the south and above: front wall, a hipped roof whose
 * near slope faces the viewer, a door. (x, y) is the middle of the wall foot.
 */
export function house(x, y, w, P, random, { wall = P.wall, roof = P.roof, roofShade = P.roofShade } = {}) {
  const wallH = w * random.range(0.42, 0.52);
  const roofH = w * random.range(0.5, 0.62);
  const inset = w * 0.22;
  const out = [];
  out.push(inked(polyD([[x - w / 2, y], [x - w / 2, y - wallH], [x + w / 2, y - wallH], [x + w / 2, y]]), wall, P, 0.8));
  // Right-hand third of the wall in shade, which reads as a turned corner.
  out.push(fill(polyD([[x + w * 0.24, y - 0.4], [x + w * 0.24, y - wallH + 0.4], [x + w / 2 - 0.4, y - wallH + 0.4], [x + w / 2 - 0.4, y - 0.4]]), P.wallShade));
  const eaveL = [x - w / 2 - 1.2, y - wallH + 0.6];
  const eaveR = [x + w / 2 + 1.2, y - wallH + 0.6];
  const ridgeL = [x - w / 2 + inset, y - wallH - roofH];
  const ridgeR = [x + w / 2 - inset, y - wallH - roofH];
  out.push(inked(polyD([eaveL, ridgeL, ridgeR, eaveR]), roof, P, 0.8));
  out.push(fill(polyD([[x + w * 0.12, y - wallH + 0.2], [ridgeR[0] - 0.5, ridgeR[1] + 0.8], [eaveR[0] - 0.8, eaveR[1] - 0.4]]), roofShade));
  out.push(fill(polyD([[x - w * 0.08, y], [x - w * 0.08, y - wallH * 0.62], [x + w * 0.08, y - wallH * 0.62], [x + w * 0.08, y]]), P.ink));
  return out;
}

/** A round stone tower with a conical roof. */
export function roundTower(x, y, w, h, P, { roof = P.roof, stoneColor = P.wall, broken = false } = {}) {
  const out = [];
  const rx = w / 2;
  const ry = w * 0.22;
  const body = [[x - rx, y - h], [x - rx, y], ...arc(x, y, rx, ry, Math.PI, 0), [x + rx, y - h]];
  out.push(inked(polyD(body), stoneColor, P, 0.9));
  out.push(fill(polyD([[x + rx * 0.3, y - h + 0.5], [x + rx * 0.3, y + ry * 0.9], ...arc(x, y, rx - 0.5, ry, Math.PI * 0.35, 0), [x + rx - 0.5, y - h + 0.5]]), P.wallShade));
  if (broken) {
    const top = [[x - rx, y - h], [x - rx * 0.5, y - h - w * 0.35], [x - rx * 0.1, y - h - w * 0.1], [x + rx * 0.3, y - h - w * 0.45], [x + rx, y - h - w * 0.05]];
    out.push(inked(polyD([...top, [x + rx, y - h], ...arc(x, y - h, rx, ry, 0, Math.PI)]), stoneColor, P, 0.9));
  } else {
    out.push(inked(polyD([[x - rx - 1.5, y - h + 0.5], [x, y - h - w * 0.9], [x + rx + 1.5, y - h + 0.5], ...arc(x, y - h + 0.5, rx + 1.5, ry, 0, Math.PI)]), roof, P, 0.9));
    out.push(fill(polyD([[x + 0.6, y - h - w * 0.8], [x + rx + 0.8, y - h], [x + rx * 0.4, y - h + ry * 0.8]]), P.roofShade));
  }
  out.push(fill(polyD([[x - w * 0.1, y - h * 0.55], [x - w * 0.1, y - h * 0.72], [x + w * 0.06, y - h * 0.72], [x + w * 0.06, y - h * 0.55]]), P.ink));
  return out;
}

/** Points along the lower (front) half of an ellipse, from angle a0 to a1. */
export function arc(cx, cy, rx, ry, a0, a1, steps = 8) {
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

/** A canvas tent with a small fire in front. */
export function tent(x, y, w, P, { cloth = P.wall, fire = true } = {}) {
  const h = w * 0.7;
  const out = [];
  out.push(inked(polyD([[x - w / 2, y], [x - w * 0.1, y - h], [x + w * 0.1, y - h], [x + w / 2, y]]), cloth, P, 0.9));
  out.push(fill(polyD([[x + w * 0.02, y - h + 0.6], [x + w * 0.1, y - h + 0.6], [x + w / 2 - 0.8, y - 0.4], [x + w * 0.12, y - 0.4]]), P.wallShade));
  out.push(fill(polyD([[x - w * 0.12, y], [x, y - h * 0.6], [x + w * 0.12, y]]), P.ink));
  if (fire) {
    const fx = x + w * 0.75;
    const fy = y + w * 0.1;
    out.push(inked(ellipseD(fx, fy - 0.5, w * 0.16, w * 0.07), P.rock, P, 0.6));
    out.push(fill(polyD([[fx - w * 0.1, fy - 0.6], [fx - w * 0.02, fy - w * 0.34], [fx + w * 0.03, fy - w * 0.16], [fx + w * 0.08, fy - w * 0.28], [fx + w * 0.1, fy - 0.6]]), P.fire));
    out.push(fill(polyD([[fx - w * 0.04, fy - 0.6], [fx, fy - w * 0.18], [fx + w * 0.04, fy - 0.6]]), P.accent));
  }
  return out;
}

/** A spring: a small pool in a ring of stones. */
export function pool(x, y, w, P, { water = P.water, dark = false } = {}) {
  const out = [];
  out.push(inked(ellipseD(x, y, w / 2, w * 0.28), dark ? P.rockShade : P.rock, P, 0.9));
  out.push(fill(ellipseD(x, y - w * 0.02, w * 0.4, w * 0.2), dark ? "#1E2A3A" : water));
  out.push(fill(ellipseD(x - w * 0.12, y - w * 0.07, w * 0.14, w * 0.05), dark ? P.lava ?? P.waterLit : P.waterLit));
  return out;
}

/** Waterfall from a rock ledge into a pool. */
export function falls(x, y, w, P) {
  const out = [];
  out.push(inked(polyD([[x - w * 0.5, y - w * 0.15], [x - w * 0.42, y - w * 0.75], [x - w * 0.1, y - w * 0.9], [x + w * 0.2, y - w * 0.95], [x + w * 0.48, y - w * 0.7], [x + w * 0.5, y - w * 0.15]]), P.rock, P, 0.9));
  out.push(fill(polyD([[x - w * 0.12, y - w * 0.85], [x + w * 0.12, y - w * 0.86], [x + w * 0.16, y - w * 0.15], [x - w * 0.16, y - w * 0.15]]), P.waterLit));
  out.push(...pool(x, y, w * 0.9, P));
  return out;
}

/** Broken walls and a toppled column. */
export function ruin(x, y, w, P, random) {
  const out = [];
  const stoneColor = P.wallShade;
  const wall = (x0, w0, h0) => {
    const top = [[x0, y - h0], ...jag([x0, y - h0], [x0 + w0, y - h0 * random.range(0.3, 0.8)], 3, h0 * 0.25, random), [x0 + w0, y - h0 * 0.4]];
    out.push(inked(polyD([[x0, y], ...top, [x0 + w0, y]]), stoneColor, P, 0.9));
  };
  wall(x - w * 0.5, w * 0.42, w * 0.5);
  wall(x + w * 0.05, w * 0.38, w * 0.34);
  out.push(inked(polyD([[x - w * 0.02, y - w * 0.02], [x - w * 0.02, y - w * 0.72], [x + w * 0.1, y - w * 0.72], [x + w * 0.1, y - w * 0.02]]), P.wall, P, 0.9));
  out.push(inked(ellipseD(x + w * 0.38, y + w * 0.08, w * 0.16, w * 0.06), P.wall, P, 0.7));
  return out;
}

/** A quarry: a stepped pit with cut blocks beside it. */
export function quarry(x, y, w, P) {
  const out = [];
  out.push(inked(ellipseD(x, y - w * 0.1, w * 0.5, w * 0.26), P.rockShade, P, 0.9));
  out.push(fill(ellipseD(x, y - w * 0.04, w * 0.36, w * 0.17), P.rock));
  out.push(fill(ellipseD(x, y + w * 0.01, w * 0.22, w * 0.09), P.rockShade));
  for (const [bx, by] of [[x + w * 0.42, y + w * 0.2], [x + w * 0.56, y + w * 0.12]]) {
    out.push(inked(polyD([[bx - w * 0.08, by], [bx - w * 0.08, by - w * 0.1], [bx + w * 0.08, by - w * 0.1], [bx + w * 0.08, by]]), P.wallShade, P, 0.7));
  }
  return out;
}

/** A pile of stones topped with a marker stick. */
export function cairn(x, y, w, P) {
  const out = [];
  const stones = [[x - w * 0.22, y - w * 0.1, 0.26], [x + w * 0.2, y - w * 0.1, 0.26], [x, y - w * 0.32, 0.24], [x, y - w * 0.52, 0.17]];
  out.push(line(`M${x.toFixed(1)} ${(y - w * 0.5).toFixed(1)}L${x.toFixed(1)} ${(y - w * 0.95).toFixed(1)}`, P.ink, 1.1));
  out.push(fill(polyD([[x, y - w * 0.95], [x + w * 0.28, y - w * 0.86], [x, y - w * 0.76]]), P.flag));
  for (const [sx, sy, r] of stones) {
    out.push(inked(ellipseD(sx, sy, w * r, w * r * 0.7), P.rock, P, 0.8));
    out.push(fill(ellipseD(sx - w * r * 0.25, sy - w * r * 0.25, w * r * 0.45, w * r * 0.3), P.rockLit));
  }
  return out;
}

/** A lighthouse: white and red banded, with a lit lamp. */
export function lighthouse(x, y, w, P) {
  const h = w * 1.9;
  const out = [];
  out.push(inked(polyD([[x - w * 0.28, y], [x - w * 0.18, y - h], [x + w * 0.18, y - h], [x + w * 0.28, y]]), "#F4EFE2", P, 0.9));
  out.push(fill(polyD([[x - w * 0.25, y - h * 0.3], [x - w * 0.23, y - h * 0.5], [x + w * 0.23, y - h * 0.5], [x + w * 0.25, y - h * 0.3]]), "#C4553A"));
  out.push(fill(polyD([[x - w * 0.21, y - h * 0.7], [x - w * 0.2, y - h * 0.85], [x + w * 0.2, y - h * 0.85], [x + w * 0.21, y - h * 0.7]]), "#C4553A"));
  out.push(inked(polyD([[x - w * 0.16, y - h], [x - w * 0.16, y - h - w * 0.28], [x + w * 0.16, y - h - w * 0.28], [x + w * 0.16, y - h]]), P.accent, P, 0.8));
  out.push(inked(polyD([[x - w * 0.24, y - h - w * 0.26], [x, y - h - w * 0.55], [x + w * 0.24, y - h - w * 0.26]]), "#C4553A", P, 0.8));
  return out;
}

/** A timber signal beacon: tripod legs and a fire basket. */
export function beacon(x, y, w, P, { lit = true } = {}) {
  const h = w * 1.2;
  const out = [];
  out.push(line(`M${(x - w * 0.35).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y - h).toFixed(1)}L${(x + w * 0.35).toFixed(1)} ${y.toFixed(1)}M${x.toFixed(1)} ${(y - h).toFixed(1)}L${(x + w * 0.05).toFixed(1)} ${(y + w * 0.1).toFixed(1)}`, P.woodShade, 1.6));
  out.push(inked(polyD([[x - w * 0.22, y - h], [x - w * 0.16, y - h - w * 0.2], [x + w * 0.16, y - h - w * 0.2], [x + w * 0.22, y - h]]), P.wood, P, 0.8));
  if (lit) out.push(fill(polyD([[x - w * 0.14, y - h - w * 0.2], [x - w * 0.04, y - h - w * 0.55], [x + w * 0.02, y - h - w * 0.35], [x + w * 0.08, y - h - w * 0.5], [x + w * 0.14, y - h - w * 0.2]]), P.fire));
  return out;
}

/** A timber watchtower on four legs. */
export function watchtower(x, y, w, P) {
  const h = w * 1.6;
  const out = [];
  out.push(line(`M${(x - w * 0.32).toFixed(1)} ${y.toFixed(1)}L${(x - w * 0.24).toFixed(1)} ${(y - h).toFixed(1)}M${(x + w * 0.32).toFixed(1)} ${y.toFixed(1)}L${(x + w * 0.24).toFixed(1)} ${(y - h).toFixed(1)}M${(x - w * 0.3).toFixed(1)} ${(y - h * 0.4).toFixed(1)}L${(x + w * 0.28).toFixed(1)} ${(y - h * 0.75).toFixed(1)}M${(x + w * 0.3).toFixed(1)} ${(y - h * 0.4).toFixed(1)}L${(x - w * 0.28).toFixed(1)} ${(y - h * 0.75).toFixed(1)}`, P.woodShade, 1.5));
  out.push(inked(polyD([[x - w * 0.36, y - h], [x - w * 0.36, y - h - w * 0.3], [x + w * 0.36, y - h - w * 0.3], [x + w * 0.36, y - h]]), P.wood, P, 0.9));
  out.push(inked(polyD([[x - w * 0.46, y - h - w * 0.28], [x, y - h - w * 0.72], [x + w * 0.46, y - h - w * 0.28]]), P.roof, P, 0.9));
  return out;
}

/** A broken hull lying on its side, ribs showing. */
export function wreck(x, y, w, P, random) {
  const out = [];
  const tilt = random.range(-0.15, 0.15);
  const hull = [[x - w * 0.5, y - w * 0.05], [x - w * 0.35, y - w * 0.32 + tilt * w], [x + w * 0.1, y - w * 0.36], [x + w * 0.5, y - w * 0.18 - tilt * w], [x + w * 0.42, y + w * 0.04], [x - w * 0.3, y + w * 0.08]];
  out.push(inked(smoothD(hull), P.woodShade, P, 0.9));
  out.push(fill(smoothD([[x - w * 0.4, y - w * 0.08], [x - w * 0.28, y - w * 0.26], [x + w * 0.1, y - w * 0.29], [x + w * 0.4, y - w * 0.16], [x + w * 0.3, y - w * 0.04], [x - w * 0.2, y]]), P.wood));
  let d = "";
  for (let i = 0; i < 5; i += 1) {
    const rx = x - w * 0.3 + i * w * 0.15;
    d += `M${rx.toFixed(1)} ${(y - w * 0.02).toFixed(1)}Q${(rx - w * 0.06).toFixed(1)} ${(y - w * 0.42).toFixed(1)} ${(rx + w * 0.04).toFixed(1)} ${(y - w * 0.62).toFixed(1)}`;
  }
  out.push(line(d, P.ink, 1.3));
  out.push(line(`M${(x + w * 0.18).toFixed(1)} ${(y - w * 0.3).toFixed(1)}L${(x + w * 0.34).toFixed(1)} ${(y - w * 0.85).toFixed(1)}`, P.woodShade, 1.8));
  return out;
}

/** A bell hung in a timber frame. */
export function bellFrame(x, y, w, P) {
  const out = [];
  out.push(line(`M${(x - w * 0.32).toFixed(1)} ${y.toFixed(1)}L${(x - w * 0.28).toFixed(1)} ${(y - w * 0.9).toFixed(1)}L${(x + w * 0.28).toFixed(1)} ${(y - w * 0.9).toFixed(1)}L${(x + w * 0.32).toFixed(1)} ${y.toFixed(1)}`, P.woodShade, 1.8));
  out.push(inked(polyD([[x - w * 0.18, y - w * 0.3], [x - w * 0.12, y - w * 0.62], [x, y - w * 0.72], [x + w * 0.12, y - w * 0.62], [x + w * 0.18, y - w * 0.3]]), P.accent, P, 0.9));
  out.push(fill(polyD([[x + w * 0.02, y - w * 0.66], [x + w * 0.1, y - w * 0.6], [x + w * 0.14, y - w * 0.34], [x + w * 0.04, y - w * 0.34]]), "#B8862C"));
  return out;
}

/** A rowboat drawn up beside a short jetty. */
export function landingStage(x, y, w, P) {
  const out = [];
  out.push(inked(polyD([[x - w * 0.5, y - w * 0.06], [x - w * 0.5, y - w * 0.2], [x + w * 0.2, y - w * 0.2], [x + w * 0.2, y - w * 0.06]]), P.wood, P, 0.8));
  out.push(line(`M${(x - w * 0.4).toFixed(1)} ${(y - w * 0.06).toFixed(1)}L${(x - w * 0.4).toFixed(1)} ${(y + w * 0.08).toFixed(1)}M${(x + w * 0.1).toFixed(1)} ${(y - w * 0.06).toFixed(1)}L${(x + w * 0.1).toFixed(1)} ${(y + w * 0.08).toFixed(1)}`, P.woodShade, 1.4));
  out.push(inked(smoothD([[x + w * 0.05, y + w * 0.18], [x + w * 0.25, y + w * 0.06], [x + w * 0.52, y + w * 0.08], [x + w * 0.45, y + w * 0.22], [x + w * 0.2, y + w * 0.26]]), P.wood, P, 0.8));
  out.push(fill(smoothD([[x + w * 0.12, y + w * 0.17], [x + w * 0.27, y + w * 0.1], [x + w * 0.46, y + w * 0.12], [x + w * 0.4, y + w * 0.19], [x + w * 0.22, y + w * 0.21]]), P.woodShade));
  return out;
}

/** Market stalls with striped awnings. */
export function stalls(x, y, w, P) {
  const out = [];
  for (const [sx, color] of [[x - w * 0.28, P.flag], [x + w * 0.22, P.accent]]) {
    const sw = w * 0.42;
    out.push(inked(polyD([[sx - sw / 2, y], [sx - sw / 2, y - w * 0.28], [sx + sw / 2, y - w * 0.28], [sx + sw / 2, y]]), P.wood, P, 0.8));
    out.push(inked(polyD([[sx - sw / 2 - 1, y - w * 0.26], [sx - sw * 0.35, y - w * 0.5], [sx + sw * 0.35, y - w * 0.5], [sx + sw / 2 + 1, y - w * 0.26]]), color, P, 0.8));
    out.push(fill(polyD([[sx - sw * 0.1, y - w * 0.26], [sx - sw * 0.05, y - w * 0.5], [sx + sw * 0.12, y - w * 0.5], [sx + sw * 0.17, y - w * 0.26]]), "#F4EFE2"));
  }
  return out;
}

/** A cave mouth in a rock face. */
export function caveMouth(x, y, w, P) {
  const out = [];
  out.push(inked(smoothD([[x - w * 0.5, y], [x - w * 0.42, y - w * 0.45], [x - w * 0.1, y - w * 0.62], [x + w * 0.3, y - w * 0.55], [x + w * 0.5, y - w * 0.2], [x + w * 0.48, y]]), P.rock, P, 0.9));
  out.push(fill(smoothD([[x - w * 0.22, y], [x - w * 0.18, y - w * 0.28], [x, y - w * 0.36], [x + w * 0.18, y - w * 0.26], [x + w * 0.22, y]]), "#151B28"));
  out.push(fill(ellipseD(x + w * 0.02, y - w * 0.04, w * 0.12, w * 0.04), P.lava ?? P.fire));
  return out;
}

/** A pen of fence posts, for a herder's camp. */
export function pen(x, y, w, P) {
  let d = "";
  const rx = w * 0.5;
  const ry = w * 0.24;
  const posts = arc(x, y, rx, ry, 0, Math.PI * 2, 12);
  for (const [px, py] of posts) d += `M${px.toFixed(1)} ${py.toFixed(1)}L${px.toFixed(1)} ${(py - w * 0.12).toFixed(1)}`;
  return [line(smoothD(posts.slice(0, 12)).replace(/Z$/, ""), P.woodShade, 0.9), line(d, P.woodShade, 1.2)];
}

/** A drying rack with a sail stretched on it. */
export function sailRack(x, y, w, P) {
  return [
    line(`M${(x - w * 0.4).toFixed(1)} ${y.toFixed(1)}L${(x - w * 0.4).toFixed(1)} ${(y - w * 0.7).toFixed(1)}M${(x + w * 0.4).toFixed(1)} ${y.toFixed(1)}L${(x + w * 0.4).toFixed(1)} ${(y - w * 0.7).toFixed(1)}`, P.woodShade, 1.4),
    inked(smoothD([[x - w * 0.4, y - w * 0.66], [x, y - w * 0.58], [x + w * 0.4, y - w * 0.66], [x + w * 0.36, y - w * 0.2], [x, y - w * 0.26], [x - w * 0.36, y - w * 0.2]]), "#F1E7CF", P, 0.8),
  ];
}

/** A sea stack with a perched gull. */
export function seaStack(x, y, w, P) {
  const out = [];
  out.push(inked(polyD([[x - w * 0.4, y], [x - w * 0.3, y - w * 0.7], [x - w * 0.05, y - w * 0.95], [x + w * 0.25, y - w * 0.8], [x + w * 0.4, y]]), P.rock, P, 0.9));
  out.push(fill(polyD([[x - w * 0.34, y - 0.5], [x - w * 0.26, y - w * 0.66], [x - w * 0.06, y - w * 0.88], [x - w * 0.02, y - 0.5]]), P.rockLit));
  out.push(fill(polyD([[x - w * 0.1, y - w * 0.94], [x - w * 0.02, y - w * 1.02], [x + w * 0.06, y - w * 0.95], [x + w * 0.14, y - w * 1.02], [x + w * 0.1, y - w * 0.92]]), "#F4F1E8"));
  return out;
}

/** A pennant on a pole planted at a cliff edge. */
export function flagOnRock(x, y, w, P) {
  return [
    inked(polyD([[x - w * 0.45, y], [x - w * 0.3, y - w * 0.3], [x + w * 0.1, y - w * 0.36], [x + w * 0.45, y - w * 0.1], [x + w * 0.4, y]]), P.rockLit, P, 0.9),
    line(`M${x.toFixed(1)} ${(y - w * 0.34).toFixed(1)}L${x.toFixed(1)} ${(y - w * 1.1).toFixed(1)}`, P.ink, 1.1),
    fill(polyD([[x, y - w * 1.1], [x + w * 0.38, y - w * 0.98], [x, y - w * 0.86]]), P.flag),
  ];
}

/** A glassworks: a glass dome and a smoking chimney. */
export function glassworks(x, y, w, P) {
  const out = [];
  const h = w * 0.55;
  out.push(inked(polyD([[x + w * 0.22, y - h * 0.4], [x + w * 0.22, y - h * 1.9], [x + w * 0.36, y - h * 1.9], [x + w * 0.36, y - h * 0.4]]), P.wallShade, P, 0.9));
  for (const [sx, sy, r] of [[x + w * 0.3, y - h * 2.15, 0.1], [x + w * 0.4, y - h * 2.4, 0.13], [x + w * 0.52, y - h * 2.7, 0.16]]) {
    out.push(inked(ellipseD(sx, sy, w * r, w * r * 0.8), "#E8E6E0", P, 0.6));
  }
  out.push(inked(polyD([[x - w * 0.5, y], [x - w * 0.5, y - h * 0.5], [x + w * 0.5, y - h * 0.5], [x + w * 0.5, y]]), P.wall, P, 0.9));
  const dome = arc(x, y - h * 0.5, w * 0.42, h * 1.1, Math.PI, Math.PI * 2, 12);
  out.push(inked(smoothD(dome.concat([[x + w * 0.42, y - h * 0.5]]), true), P.accent, P, 0.9));
  out.push(line(smoothD(arc(x - w * 0.05, y - h * 0.55, w * 0.28, h * 0.8, Math.PI * 1.1, Math.PI * 1.45, 6), false), "#E9F8F5", 1.6));
  out.push(fill(polyD([[x - w * 0.36, y], [x - w * 0.36, y - h * 0.32], [x - w * 0.2, y - h * 0.32], [x - w * 0.2, y]]), P.fire));
  return out;
}

/**
 * The castle on Crown Harbor: a curtain wall with four towers around a keep.
 * Returns items with their own ground y so they sort among the houses.
 */
export function castle(x, y, w, P) {
  const items = [];
  const rx = w * 0.5;
  const ry = w * 0.3;
  const wallH = w * 0.16;
  // Back wall and courtyard first (they sit behind everything else).
  const backArc = arc(x, y, rx, ry, Math.PI, Math.PI * 2, 12);
  items.push({ y: y - ry, parts: [inked(polyD([...backArc.map(([px, py]) => [px, py - wallH]), ...backArc.slice().reverse()]), P.wallShade, P, 0.9), fill(smoothD(arc(x, y, rx - 1.5, ry - 1.2, 0, Math.PI * 2, 20)), P.road)] });
  // The keep.
  const kw = w * 0.34;
  const kh = w * 0.46;
  const kx = x;
  const ky = y - ry * 0.15;
  const keep = [];
  keep.push(inked(polyD([[kx - kw / 2, ky], [kx - kw / 2, ky - kh], [kx + kw / 2, ky - kh], [kx + kw / 2, ky]]), P.wall, P, 0.9));
  keep.push(fill(polyD([[kx + kw * 0.2, ky - 0.4], [kx + kw * 0.2, ky - kh + 0.4], [kx + kw / 2 - 0.4, ky - kh + 0.4], [kx + kw / 2 - 0.4, ky - 0.4]]), P.wallShade));
  let crenels = [];
  for (let i = 0; i < 5; i += 1) {
    const cx = kx - kw / 2 + (i + 0.5) * (kw / 5);
    crenels.push([cx - kw * 0.06, ky - kh], [cx - kw * 0.06, ky - kh - w * 0.05], [cx + kw * 0.06, ky - kh - w * 0.05], [cx + kw * 0.06, ky - kh]);
  }
  keep.push(inked(polyD([[kx - kw / 2, ky - kh + 0.5], ...crenels, [kx + kw / 2, ky - kh + 0.5]]), P.wall, P, 0.8));
  keep.push(line(`M${kx.toFixed(1)} ${(ky - kh - w * 0.04).toFixed(1)}L${kx.toFixed(1)} ${(ky - kh - w * 0.32).toFixed(1)}`, P.ink, 1.1));
  keep.push(fill(polyD([[kx, ky - kh - w * 0.32], [kx + w * 0.16, ky - kh - w * 0.27], [kx, ky - kh - w * 0.2]]), P.flag));
  keep.push(fill(polyD([[kx - kw * 0.1, ky], [kx - kw * 0.1, ky - kh * 0.3], [kx + kw * 0.1, ky - kh * 0.3], [kx + kw * 0.1, ky]]), P.ink));
  items.push({ y: ky, parts: keep });
  // Front wall.
  const frontArc = arc(x, y, rx, ry, 0, Math.PI, 12);
  const front = [inked(polyD([...frontArc, ...frontArc.slice().reverse().map(([px, py]) => [px, py - wallH])]), P.wall, P, 0.9)];
  front.push(fill(polyD([[x - w * 0.06, y + ry], [x - w * 0.06, y + ry - wallH * 0.75], [x + w * 0.06, y + ry - wallH * 0.75], [x + w * 0.06, y + ry]]), P.ink));
  items.push({ y: y + ry, parts: front });
  // Corner towers.
  for (const a of [Math.PI * 1.2, Math.PI * 1.8, Math.PI * 0.2, Math.PI * 0.8]) {
    const tx = x + Math.cos(a) * rx;
    const ty = y + Math.sin(a) * ry;
    items.push({ y: ty, parts: roundTower(tx, ty, w * 0.16, w * 0.32, P) });
  }
  return items;
}

/**
 * A volcano: a cone w wide at its foot and h tall, with a glowing crater,
 * two lava runs down the near face and smoke above.
 */
export function volcano(x, y, w, h, P, random) {
  const out = [];
  const rimX = w * 0.2;
  const rimY = w * 0.055;
  const top = y - h;
  const front = arc(x, y, w / 2, w * 0.1, 0, Math.PI, 14);
  const cone = [[x + rimX, top], ...jag([x + rimX, top], [x + w / 2, y], 3, w * 0.025, random), ...front, ...jag([x - w / 2, y], [x - rimX, top], 3, w * 0.025, random), [x - rimX, top]];
  out.push(fill(polyD(cone), P.rockShade));
  const lit = [[x - rimX, top], [x + w * 0.02, top + rimY], [x + w * 0.06, y + w * 0.1], ...arc(x, y, w / 2, w * 0.1, Math.PI * 0.46, Math.PI, 8), ...jag([x - w / 2, y], [x - rimX, top], 3, w * 0.02, random)];
  out.push(fill(polyD(lit), P.rock));
  let gullies = "";
  for (let i = 0; i < 6; i += 1) {
    const t = -0.8 + i * 0.32;
    const sx = x + t * rimX;
    const ex = x + t * w * 0.42 + random.range(-w * 0.03, w * 0.03);
    gullies += `M${sx.toFixed(1)} ${(top + rimY).toFixed(1)}Q${(sx + (ex - sx) * 0.4 + random.range(-3, 3)).toFixed(1)} ${(top + h * 0.5).toFixed(1)} ${ex.toFixed(1)} ${(y + w * 0.04).toFixed(1)}`;
  }
  out.push(line(gullies, P.rockShade, 1.1));
  for (const t of [-0.25, 0.3]) {
    const sx = x + t * rimX;
    const mid = [x + t * w * 0.24 + random.range(-4, 4), top + h * 0.5];
    const end = [x + t * w * 0.34 + random.range(-6, 6), y + w * 0.02];
    const d = smoothD([[sx, top + rimY * 0.8], mid, end], false);
    out.push(line(d, P.ink, 4.4), line(d, P.lava, 3), line(d, P.lavaGlow, 1.2));
  }
  out.push({ d: polyD(cone), stroke: P.ink, width: 1.2 });
  out.push(inked(ellipseD(x, top, rimX, rimY), "#262B38", P, 1));
  out.push(fill(ellipseD(x, top + rimY * 0.15, rimX * 0.7, rimY * 0.55), P.lava));
  out.push(fill(ellipseD(x - rimX * 0.1, top + rimY * 0.1, rimX * 0.35, rimY * 0.25), P.lavaGlow));
  for (const [sx, sy, r] of [[x + w * 0.02, top - w * 0.08, 0.07], [x + w * 0.09, top - w * 0.17, 0.09], [x + w * 0.2, top - w * 0.27, 0.11]]) {
    out.push(inked(ellipseD(sx, sy, w * r, w * r * 0.72), "#C9C5C0", P, 0.7));
    out.push(fill(ellipseD(sx - w * r * 0.25, sy - w * r * 0.2, w * r * 0.5, w * r * 0.35), "#E3E0DB"));
  }
  return out;
}

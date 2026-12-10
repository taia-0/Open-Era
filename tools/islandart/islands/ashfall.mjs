import {
  INK, W_OUTER, W_EDGE, W_MID, W_FINE, rng, pt, poly, line, smooth, smoothOpen, blob, blobPts,
  projector, coastline, coastAt, inset, cliffs, cliffArt, apron, shaded, defs,
} from "../art.mjs";

/** The island's art in the 600 x 400 chart frame, as SVG markup (clip paths go to defs). */
export function draw() {
  const P = projector("ashfall");

  const C = {
    ash: "#8E8B84", ashLight: "#A6A299", ashDark: "#76736D",
    sand: "#DDBB7A", sandLight: "#EAD2A0", sandDark: "#C2A060", greySand: "#B6AF9F",
    cliff: { base: "#474D5B", light: "#575D6D", dark: "#393F4E" },
    cone: "#424857", coneLight: "#565C6C", coneDark: "#303542",
    rock: "#3F4452", rockLight: "#545A69", rockDark: "#2E323E",
    rim: "#273044", lava: "#C24F26", lavaLight: "#E86E54", lavaDark: "#9A3A1B",
    smoke: "#D2CFC7", smokeLight: "#E9E7E1", smokeDark: "#B5B1A8",
    sulphur: "#D8B33E", sulphurLight: "#EED46C", sulphurDark: "#B48F2A",
    glass: "#23283A", glassMid: "#3C4560", glassLight: "#6E7FA3", glint: "#EEF3FA",
    keel: "#2A2C33", keelLight: "#474A54",
    tube: "#121826",
  };

  // ------------------------------------------------------------- the land
  const BEACH = 98; // the south beach with the scorched keel
  const top = coastline(P, {
    seed: 31,
    n: 112,
    rough: 1.8,
    bumps: [
      { angle: BEACH, amp: -0.05, width: 11 },
      { angle: 140, amp: 0.06, width: 8 },     // south-west point
      { angle: 60, amp: 0.05, width: 7 },      // south-east shoulder
      { angle: 25, amp: -0.04, width: 5 },     // east inlet
      { angle: -40, amp: 0.05, width: 8 },     // north-east point
      { angle: -95, amp: -0.035, width: 6 },   // north bay
      { angle: -150, amp: 0.04, width: 7 },
      { angle: 175, amp: -0.04, width: 5 },
    ],
  });
  const land = inset(P, top, (deg) => {
    const s = Math.sin((deg * Math.PI) / 180);
    return s < 0 ? 1 - 0.065 * Math.min(1, -s * 1.6) : 1;
  });
  const beachPt = coastAt(P, top, BEACH);
  const cl = cliffs(top, { h: 40, ex: 12, seed: 17, coves: [{ x0: beachPt[0] - 30, x1: beachPt[0] + 30, drop: 0.9 }] });

  const body = [];
  body.push(apron(cl, beachPt[0] - 58, beachPt[0] + 52, 13, { seed: 4, fill: C.sand }));
  body.push(apron(cl, 360, 450, 9, { seed: 6, fill: C.greySand }));
  body.push(apron(cl, 160, 225, 8, { seed: 2, fill: C.greySand }));
  body.push(`<path d="${cl.silhouette}" fill="${C.cliff.base}"/>`);
  body.push(cliffArt(cl, { tones: C.cliff, coveTones: { base: C.sand }, seed: 13 }));
  {
    const cf = cl.facets.filter((q) => q.cove);
    const topE = cf.flatMap((q) => q.topEdge);
    const botE = cf.flatMap((q) => [q.bot[0], q.bot[1], q.bot[2]]);
    const coveD = poly([...topE, ...botE.slice().reverse()]);
    const low = poly([...botE.map(([x, y]) => [x, y - 12]), [botE[botE.length - 1][0] + 4, botE[botE.length - 1][1] + 6], [botE[0][0] - 4, botE[0][1] + 6]]);
    const hi = poly([...topE.map(([x, y]) => [x, y - 4]), ...topE.slice().reverse().map(([x, y]) => [x, y + 8])]);
    body.push(shaded(coveD, { base: C.sand, dark: C.sandDark, light: C.sandLight, darkD: low, lightD: hi, sw: W_MID }));
  }
  body.push(`<path d="${cl.silhouette}" fill="none" stroke="${INK}" stroke-width="${W_OUTER}" stroke-linejoin="round"/>`);
  // Ochre-and-grey sand rim on the north shore.
  {
    const gr = rng(8);
    const greys = [[170, 100, 30, 10], [300, 40, 40, 10], [430, 70, 30, 12], [500, 140, 16, 20]].map(([x, y, rx, ry]) => `<path d="${blob(x, y, rx, ry, gr, { n: 8, wobble: 0.2 })}" fill="${C.greySand}"/>`).join("");
    body.push(shaded(poly(top), { base: C.sand, sw: W_EDGE, extra: greys }));
  }
  // Bare ash ground with lighter ash drifts and charcoal patches.
  {
    const pr = rng(15);
    const ex = [];
    for (const [x, y, rx, ry] of [[175, 120, 40, 16], [270, 235, 50, 13], [430, 165, 30, 12], [360, 95, 34, 10], [140, 190, 20, 12]]) ex.push(`<path d="${blob(x, y, rx, ry, pr, { n: 9, wobble: 0.2 })}" fill="${C.ashLight}"/>`);
    for (const [x, y, rx, ry] of [[200, 245, 34, 11], [365, 240, 40, 12], [460, 210, 26, 10], [245, 95, 30, 9]]) ex.push(`<path d="${blob(x, y, rx, ry, pr, { n: 9, wobble: 0.22 })}" fill="${C.ashDark}"/>`);
    body.push(shaded(poly(land), { base: C.ash, sw: W_MID, extra: ex.join("") }));
  }

  const items = [];
  const add = (y, s) => items.push([y, s]);

  // Dark rock: a faceted mound or knoll.
  function knoll(x, y, rx, ry, seed, tones = { base: C.rock, light: C.rockLight, dark: C.rockDark }) {
    const r = rng(seed);
    const pts = [[x - rx, y]];
    const n = 6;
    for (let i = 1; i < n; i += 1) {
      const t = i / n;
      const a = Math.PI + t * Math.PI;
      pts.push([x + Math.cos(a) * rx * (0.9 + r() * 0.15), y + Math.sin(a) * ry * (0.85 + r() * 0.3)]);
    }
    pts.push([x + rx, y]);
    pts.push([x + rx * 0.5, y + ry * 0.22], [x - rx * 0.4, y + ry * 0.25]);
    const d = poly(pts);
    const peak = pts.reduce((m, p) => (p[1] < m[1] ? p : m));
    const dark = poly([[peak[0], peak[1] - 2], [x + rx * 1.3, y - ry * 1.2], [x + rx * 1.3, y + ry], [x + rx * 0.05, y + ry], [peak[0] + rx * 0.12, y - ry * 0.3]]);
    const light = poly([[peak[0] - 1, peak[1]], [x - rx * 0.75, y - ry * 0.2], [x - rx * 0.5, y + ry * 0.1], [peak[0] - rx * 0.12, y - ry * 0.45]]);
    const shadow = `<ellipse cx="${x + rx * 0.2}" cy="${y + ry * 0.1}" rx="${rx * 1.05}" ry="${ry * 0.3}" fill="${C.ashDark}"/>`;
    return shadow + shaded(d, { ...tones, darkD: dark, lightD: light, sw: W_EDGE });
  }

  // Two dark rock knolls in the west, a low ash ridge in the north-east.
  add(150, knoll(176, 150, 26, 30, 3));
  add(186, knoll(200, 186, 32, 34, 5));
  {
    const [x, y, rx, ry] = [404, 134, 52, 22];
    const pts = [[x - rx, y], [x - rx * 0.62, y - ry * 0.62], [x - rx * 0.3, y - ry * 0.95], [x - rx * 0.02, y - ry * 0.78], [x + rx * 0.28, y - ry * 1.0], [x + rx * 0.62, y - ry * 0.62], [x + rx, y], [x + rx * 0.5, y + ry * 0.26], [x - rx * 0.5, y + ry * 0.26]];
    const d = smooth(pts, 0.55);
    const light = smooth([[x - rx * 0.85, y - ry * 0.1], [x - rx * 0.32, y - ry * 1.05], [x + rx * 0.3, y - ry * 1.1], [x + rx * 0.2, y - ry * 0.55], [x - rx * 0.3, y - ry * 0.45], [x - rx * 0.6, y + ry * 0.05]], 0.6);
    const dark = poly([[x + rx * 0.3, y - ry * 0.75], [x + rx * 1.2, y - ry * 0.6], [x + rx * 1.2, y + ry], [x - rx * 0.2, y + ry], [x + rx * 0.2, y - ry * 0.05]]);
    add(y, `<ellipse cx="${x + 8}" cy="${y + 4}" rx="${rx + 4}" ry="8" fill="${C.ashDark}"/>` + shaded(d, { base: "#A29E95", light: "#B8B4AA", dark: "#86837C", lightD: light, darkD: dark, sw: W_EDGE }));
  }

  // Black rock outcrops scattered on the ash.
  {
    const r = rng(51);
    for (const [x, y, s] of [[140, 168, 6], [250, 112, 5], [455, 150, 6], [470, 190, 5], [235, 252, 6], [335, 255, 5], [420, 245, 6], [120, 210, 5], [340, 105, 4.5], [380, 218, 4.5]]) {
      const pts = blobPts(x, y - s * 0.4, s * 1.25, s * 0.85, r, { n: 6, wobble: 0.25, rot: r() });
      add(y, shaded(poly(pts), { base: C.rock, dark: C.rockDark, light: C.rockLight, darkD: `M${x},${y - 20}h20v30h-20Z`, lightD: `M${x - s * 1.4},${y - s * 1.4}h${s * 0.9}v${s * 0.7}h${-s * 0.9}Z`, sw: W_FINE }));
    }
  }

  // Glass field in the south-west: black glass shards that glitter.
  {
    const [gx, gy] = [196, 226];
    const r = rng(23);
    const s = [];
    s.push(`<path d="${poly(blobPts(gx, gy, 27, 11, r, { n: 9, wobble: 0.22 }))}" fill="${C.glass}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`);
    for (const [dx, dy, w, h] of [[-15, 0, 6, 9], [-5, -3, 7, 12], [6, 1, 6, 10], [15, -1, 5, 8], [0, 5, 5, 7], [-10, 6, 4, 6], [12, 6, 4, 6]]) {
      const x = gx + dx, y = gy + dy;
      s.push(`<path d="${poly([[x - w / 2, y], [x - w * 0.1, y - h], [x + w / 2, y]])}" fill="${C.glassMid}" stroke="${INK}" stroke-width="1"/>`);
      s.push(`<path d="${poly([[x - w * 0.1, y - h], [x + w / 2, y], [x + w * 0.12, y]])}" fill="${C.glassLight}"/>`);
    }
    for (const [dx, dy, k] of [[-9, -10, 3.4], [10, -9, 2.8], [2, 3, 2.2]]) {
      const x = gx + dx, y = gy + dy;
      s.push(`<path d="M${x},${y - k * 1.6}L${x + k * 0.35},${y - k * 0.35}L${x + k * 1.6},${y}L${x + k * 0.35},${y + k * 0.35}L${x},${y + k * 1.6}L${x - k * 0.35},${y + k * 0.35}L${x - k * 1.6},${y}L${x - k * 0.35},${y - k * 0.35}Z" fill="${C.glint}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`);
    }
    add(gy + 6, s.join(""));
  }

  // The cinder cone.
  const cone = (() => {
    const [cx] = P.at(7800, 4600);
    const baseY = 194, B = 100, topY = 92, cw = 31;
    const L = [cx - B, baseY], Rr = [cx + B, baseY];
    const tl = [cx - cw, topY], trp = [cx + cw, topY];
    const d = `M${pt(L)}C${pt([cx - B * 0.62, baseY - 10])} ${pt([cx - cw - 14, topY + 40])} ${pt(tl)}` +
      `L${pt(trp)}C${pt([cx + cw + 14, topY + 40])} ${pt([cx + B * 0.62, baseY - 10])} ${pt(Rr)}` +
      `C${pt([cx + B * 0.6, baseY + 17])} ${pt([cx - B * 0.6, baseY + 17])} ${pt(L)}Z`;
    const light = poly([[cx - cw - 4, topY - 4], [cx - 12, topY - 4], [cx - 44, baseY + 24], [cx - B - 12, baseY + 24]]);
    const dark = poly([[cx + 14, topY - 4], [cx + cw + 6, topY - 4], [cx + B + 12, baseY + 24], [cx + 40, baseY + 24]]);
    const gullies = [[-22, -64, 0.75], [-2, -10, 0.85], [18, 34, 0.7], [27, 70, 0.55]].map(([x0, x1, len]) => {
      const p0 = [cx + x0, topY + 8], p1 = [cx + x0 + (x1 - x0) * len, topY + 8 + (baseY + 10 - topY - 8) * len];
      return `<path d="${line([p0, p1])}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linecap="round"/>`;
    }).join("");
    const s = [];
    s.push(`<ellipse cx="${cx + 14}" cy="${baseY + 6}" rx="${B + 8}" ry="17" fill="${C.ashDark}"/>`);
    s.push(shaded(d, { base: C.cone, light: C.coneLight, dark: C.coneDark, lightD: light, darkD: dark, sw: W_EDGE, extra: gullies }));
    // Crater: dark rim, glowing ember core.
    s.push(`<ellipse cx="${cx}" cy="${topY}" rx="${cw + 1.5}" ry="10.5" fill="${C.rim}" stroke="${INK}" stroke-width="${W_EDGE}"/>`);
    s.push(shaded(`M${cx - cw + 5},${topY + 1}a${cw - 5},7 0 1,0 ${2 * (cw - 5)},0a${cw - 5},7 0 1,0 ${-2 * (cw - 5)},0Z`, {
      base: C.lava, light: C.lavaLight, dark: C.lavaDark,
      lightD: `M${cx - 12},${topY + 0.5}a12,4.2 0 1,0 24,0a12,4.2 0 1,0 -24,0Z`, darkD: `M${cx - cw},${topY - 12}h${2 * cw}v7.5h${-2 * cw}Z`, sw: W_MID,
    }));
    return { s: s.join(""), cx, topY, baseY, B };
  })();
  add(cone.baseY, cone.s);

  // Sulphur vent on the cone's lower east slope.
  {
    const x = cone.cx + 50, y = cone.baseY - 16;
    const r = rng(61);
    let s = shaded(blob(x, y, 12, 5.5, r, { n: 8, wobble: 0.18 }), {
      base: C.sulphur, light: C.sulphurLight, dark: C.sulphurDark,
      lightD: `M${x - 13},${y - 7}h12v6h-12Z`, darkD: `M${x + 2},${y + 1}h14v8h-14Z`, sw: W_MID,
    });
    s += `<ellipse cx="${x + 1}" cy="${y}" rx="3.2" ry="1.6" fill="${C.rim}" stroke="${INK}" stroke-width="0.9"/>`;
    // A small pale steam puff.
    s += shaded(blob(x + 3, y - 11, 6, 5, r, { n: 7, wobble: 0.1 }), { base: C.smokeLight, sw: W_FINE });
    s += shaded(blob(x + 8, y - 18, 4.5, 4, r, { n: 7, wobble: 0.1 }), { base: C.smokeLight, sw: W_FINE });
    add(cone.baseY + 1, s);
  }

  // Smoke plume from the crater, drifting east: puffs merged under one outline.
  {
    const r = rng(71);
    const { cx, topY } = cone;
    const puffs = [[cx + 1, topY - 12, 12], [cx + 13, topY - 27, 14], [cx + 33, topY - 37, 16], [cx + 57, topY - 41, 15], [cx + 78, topY - 44, 11]];
    const ds = puffs.map(([x, y, rr]) => blob(x, y, rr * 1.18, rr * 0.92, r, { n: 9, wobble: 0.08 }));
    defs.push(`<clipPath id="plume">${ds.map((d) => `<path d="${d}"/>`).join("")}</clipPath>`);
    let s = ds.map((d) => `<path d="${d}" fill="${C.smoke}" stroke="${INK}" stroke-width="${W_MID * 2}" stroke-linejoin="round"/>`).join("");
    s += ds.map((d) => `<path d="${d}" fill="${C.smoke}"/>`).join("");
    let acc = "";
    for (const [x, y, rr] of puffs) {
      acc += `<path d="M${x - rr * 1.5},${y + rr * 0.5}Q${x},${y + rr * 0.05} ${x + rr * 1.5},${y - rr * 0.35}V${y + rr * 1.6}H${x - rr * 1.5}Z" fill="${C.smokeDark}"/>`;
    }
    for (const [x, y, rr] of puffs) acc += `<path d="${blob(x - rr * 0.38, y - rr * 0.32, rr * 0.5, rr * 0.36, r, { n: 7, wobble: 0.1 })}" fill="${C.smokeLight}"/>`;
    s += `<g clip-path="url(#plume)">${acc}</g>`;
    add(cone.topY + 3, s);
  }

  // Lava-tube opening on the south-eastern flank.
  {
    const [x, y] = [414, 214];
    let s = knoll(x, y, 30, 19, 12);
    s += `<path d="M${x - 11},${y + 2}C${x - 11},${y - 13} ${x + 9},${y - 13} ${x + 9},${y + 2}Z" fill="${C.tube}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`;
    s += `<path d="M${x - 14},${y + 3}C${x - 14},${y - 17} ${x + 12},${y - 17} ${x + 12},${y + 3}" fill="none" stroke="${C.rockLight}" stroke-width="2.4"/>`;
    s += `<path d="M${x - 15.5},${y + 3}C${x - 15.5},${y - 19} ${x + 13.5},${y - 19} ${x + 13.5},${y + 3}" fill="none" stroke="${INK}" stroke-width="${W_FINE}"/>`;
    add(y, s);
  }

  // Scorched keel on the south beach.
  let s0 = 1;
  {
    const cf = cl.facets.filter((q) => q.cove);
    const m = cf[Math.floor(cf.length * 0.5)];
    const x = m.bot[1][0] + 2, y = m.bot[1][1] - 5;
    s0 = 1.3;
    const s = [];
    // Ribs (behind the keel), curved like a ship's frames.
    for (let i = 0; i < 6; i += 1) {
      const rx = x - 17 + i * 6.6;
      const hgt = 9 - Math.abs(i - 2.5) * 1.3;
      const lean = (i - 2.5) * 0.6 + 1.5;
      const rib = `M${rx - 1.6},${y}C${rx - 2},${y - hgt * 0.6} ${rx + lean - 3},${y - hgt} ${rx + lean - 4.6},${y - hgt - 1}L${rx + lean - 2},${y - hgt - 1.6}C${rx + lean},${y - hgt} ${rx + 1.6},${y - hgt * 0.6} ${rx + 1.6},${y}Z`;
      s.push(`<path d="${rib}" fill="${i % 2 ? C.keel : C.keelLight}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
    }
    const keel = `M${x - 26},${y - 4}C${x - 18},${y + 3} ${x + 14},${y + 4} ${x + 24},${y - 2}L${x + 27},${y - 6}C${x + 25},${y + 1} ${x + 14},${y + 7} ${x - 2},${y + 7}C${x - 15},${y + 7} ${x - 23},${y + 3} ${x - 28},${y - 2}Z`;
    s.push(shaded(keel, { base: C.keel, light: C.keelLight, lightD: `M${x - 28},${y - 8}h24v9h-24Z`, sw: W_MID }));
    body.push(`<g transform="translate(${x} ${y}) scale(${s0}) translate(${-x} ${-y})">${s.join("")}</g>`);
  }

  items.sort((a, b) => a[0] - b[0]);
  body.push(...items.map((i) => i[1]));

  return body.join("\n");
}

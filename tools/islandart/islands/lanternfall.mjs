import {
  INK, W_OUTER, W_EDGE, W_MID, W_FINE, rng, pt, poly, line, smooth, smoothOpen, blob, blobPts,
  projector, coastline, coastAt, inset, cliffs, cliffArt, apron, shaded, tree, hill, house, defs,
} from "../art.mjs";

/** The island's art in the 600 x 400 chart frame, as SVG markup (clip paths go to defs). */
export function draw() {
  const P = projector("lanternfall");

  const C = {
    grass: "#93A866", grassLight: "#A8BC7B", grassDark: "#7C9356",
    sand: "#E3C98F", sandLight: "#EEDAAA", sandDark: "#CDAF72",
    cliff: { base: "#5A6877", light: "#6E7B88", dark: "#475665" },
    tree: { base: "#4E7B3E", light: "#6C9550", dark: "#3A6232", shadow: "#7C9356" },
    hill: { base: "#C3B07E", light: "#D6C79C", dark: "#A8945F", shadow: "#7C9356" },
    wall: "#F4EDDA", wallSide: "#D8CCAC", roof: "#3D5672", roofLight: "#56708D", roofDark: "#2C4058",
    door: "#6F5742", win: "#2E3D55",
    wood: "#A8743F", woodLight: "#C28C52", woodDark: "#7A5230", post: "#5B3D24",
    stone: "#9AA0A6", stoneLight: "#B9BEC2", stoneDark: "#7B8288",
    water: "#5FA8C6", waterLight: "#8EC7DB",
    white: "#F6F2E7", whiteShade: "#D9D2C1", red: "#C24F26", redShade: "#9C3B1D",
    lamp: "#F5C64A", lampLight: "#FBE59A", path: "#D4C189",
  };

  // ------------------------------------------------------------- the land
  const HARBOUR = 54; // bearing of the chart dock (guides.mjs)
  const LIGHT = -30;
  const top = coastline(P, {
    seed: 12,
    n: 112,
    rough: 1.7,
    bumps: [
      { angle: LIGHT, amp: 0.13, width: 7 },        // the lighthouse headland
      { angle: HARBOUR, amp: -0.075, width: 6.5 },   // harbour cove
      { angle: 150, amp: 0.06, width: 8 },
      { angle: 178, amp: -0.05, width: 6 },
      { angle: -160, amp: 0.05, width: 8 },
      { angle: 85, amp: 0.035, width: 9 },           // a south-west point
      { angle: 115, amp: -0.035, width: 5 },         // small south cove
      { angle: -130, amp: -0.03, width: 6 },         // north-west bay
      { angle: 15, amp: -0.03, width: 5 },           // east inlet
    ],
  });
  const land = inset(P, top, (deg) => {
    // A sand strip shows on the north shore, where the land meets the sea
    // without cliffs. Southern edges are cliff tops, with no strip.
    const s = Math.sin((deg * Math.PI) / 180); // -1 north … +1 south
    return s < 0 ? 1 - 0.07 * Math.min(1, -s * 1.6) : 1;
  });

  const cove = coastAt(P, top, HARBOUR);
  const cl = cliffs(top, {
    h: 40, ex: 12, seed: 9,
    coves: [{ x0: cove[0] - 15, x1: cove[0] + 17, drop: 0.92 }],
  });

  const body = [];
  // Sea-level beach below the harbour cove and along part of the south shore.
  body.push(apron(cl, cove[0] - 46, cove[0] + 40, 13, { seed: 3, fill: C.sand }));
  body.push(apron(cl, 168, 240, 10, { seed: 8, fill: C.sand }));
  // Cliff body, facets, outer line.
  body.push(`<path d="${cl.silhouette}" fill="${C.cliff.base}"/>`);
  body.push(cliffArt(cl, { tones: C.cliff, coveTones: { base: C.sand }, seed: 21 }));
  // The cove's beach slope: one sand shape, darker toward the waterline.
  {
    const cf = cl.facets.filter((q) => q.cove);
    const topE = cf.flatMap((q) => q.topEdge);
    const botE = cf.flatMap((q) => [q.bot[0], q.bot[1], q.bot[2]]);
    const coveD = poly([...topE, ...botE.slice().reverse()]);
    const low = poly([...botE.map(([x, y]) => [x, y - 13]), [botE[botE.length - 1][0] + 4, botE[botE.length - 1][1] + 6], [botE[0][0] - 4, botE[0][1] + 6]]);
    const hi = poly([...topE.map(([x, y]) => [x, y - 4]), ...topE.slice().reverse().map(([x, y]) => [x, y + 9])]);
    body.push(shaded(coveD, { base: C.sand, dark: C.sandDark, light: C.sandLight, darkD: low, lightD: hi, sw: W_MID }));
  }
  body.push(`<path d="${cl.silhouette}" fill="none" stroke="${INK}" stroke-width="${W_OUTER}" stroke-linejoin="round"/>`);
  // Top: sand rim, then grass.
  body.push(`<path d="${poly(top)}" fill="${C.sand}" stroke="${INK}" stroke-width="${W_EDGE}" stroke-linejoin="round"/>`);
  const landD = poly(land);
  const patches = [];
  const pr = rng(5);
  for (const [x, y, rx, ry] of [[200, 120, 50, 22], [300, 92, 60, 20], [262, 248, 46, 14], [150, 205, 26, 16], [440, 175, 34, 14], [395, 118, 22, 10]]) {
    patches.push(`<path d="${blob(x, y, rx, ry, pr, { n: 9, wobble: 0.18 })}" fill="${C.grassLight}"/>`);
  }
  for (const [x, y, rx, ry] of [[352, 250, 48, 16], [470, 220, 30, 14], [180, 248, 30, 10], [405, 185, 26, 9]]) {
    patches.push(`<path d="${blob(x, y, rx, ry, pr, { n: 9, wobble: 0.18 })}" fill="${C.grassDark}"/>`);
  }
  body.push(shaded(landD, { base: C.grass, sw: W_MID, extra: patches.join("") }));

  // ----------------------------------------------------------- objects
  const items = []; // [y, svg]
  const add = (y, s) => items.push([y, s]);

  // Paths: town → harbour, town → lighthouse.
  const town = P.site("lanternfall-town");
  const coveTop = [cove[0] - 3, cove[1] - 6];
  const lightAt = (() => { const p = coastAt(P, top, LIGHT); return [P.cx + (p[0] - P.cx) * 0.86, P.cy + (p[1] - P.cy) * 0.86]; })();
  const pathD = smoothOpen([[town[0] + 6, town[1] + 10], [town[0] + 40, town[1] + 30], [coveTop[0] - 20, coveTop[1] - 6], coveTop]);
  const pathD2 = smoothOpen([[town[0] + 30, town[1] - 12], [town[0] + 75, town[1] - 38], [lightAt[0] - 40, lightAt[1] + 18], [lightAt[0] - 6, lightAt[1] + 6]]);
  body.push(`<path d="${pathD}" fill="none" stroke="${INK}" stroke-width="9.4" stroke-linecap="round"/>`);
  body.push(`<path d="${pathD2}" fill="none" stroke="${INK}" stroke-width="7.4" stroke-linecap="round"/>`);
  body.push(`<path d="${pathD}" fill="none" stroke="${C.path}" stroke-width="7" stroke-linecap="round"/>`);
  body.push(`<path d="${pathD2}" fill="none" stroke="${C.path}" stroke-width="5" stroke-linecap="round"/>`);
  // Town square under the houses.
  body.push(`<path d="${blob(town[0] + 2, town[1] + 6, 54, 26, rng(2), { n: 10, wobble: 0.08 })}" fill="${C.path}" stroke="${INK}" stroke-width="${W_FINE}"/>`);

  // Hills.
  const h1 = [346, 140], h2 = [416, 212];
  add(h1[1], hill(h1[0], h1[1], 46, 24, C.hill, rng(3)));
  add(h2[1], hill(h2[0], h2[1], 32, 17, C.hill, rng(4)));

  // Forest clumps in the west.
  const tr = rng(77);
  const spring = P.site("lanternfall-spring");
  const forest = (cx, cy, rx, ry, count, rr) => {
    const placed = [];
    let guard = 0;
    while (placed.length < count && guard < 4000) {
      guard += 1;
      const a = tr() * Math.PI * 2, d = Math.sqrt(tr());
      const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
      const r = rr * (0.85 + tr() * 0.3);
      if (Math.hypot(x - town[0], (y - town[1]) * 1.6) < 70) continue;
      if (Math.hypot(x - spring[0], (y - spring[1]) * 1.4) < 30) continue;
      if (placed.every(([px, py]) => Math.hypot(px - x, (py - y) * 1.5) > r * 1.45)) placed.push([x, y, r]);
    }
    for (const [x, y, r] of placed) add(y, tree(x, y, r, C.tree, tr));
  };
  forest(246, 160, 42, 21, 10, 10.5);
  forest(176, 222, 30, 15, 7, 10);
  // A few lone trees.
  for (const [x, y] of [[300, 128], [430, 250], [150, 172]]) add(y, tree(x, y, 8.5, C.tree, tr));

  // Town: whitewashed houses with slate-blue roofs.
  const hs = { wall: C.wall, wallSide: C.wallSide, roof: C.roof, roofLight: C.roofLight, roofDark: C.roofDark, door: C.door, win: C.win, shadow: C.grassDark };
  const houses = [
    [-40, -12, 20, true], [-12, -19, 21, false], [17, -14, 20, true], [45, -5, 19, false],
    [-29, 13, 20, false], [3, 15, 23, true], [33, 21, 19, false],
  ];
  houses.forEach(([dx, dy, w, ch], i) => add(town[1] + dy, house(town[0] + dx, town[1] + dy, { ...hs, w, d: 15, hh: 12, chimney: ch, flip: i % 2 === 1 })));

  // Spring with a stone rim, north-west.
  {
    const [x, y] = P.site("lanternfall-spring");
    let s = `<ellipse cx="${x}" cy="${y}" rx="11" ry="6.5" fill="${C.stone}" stroke="${INK}" stroke-width="${W_MID}"/>`;
    s += `<ellipse cx="${x}" cy="${y + 0.5}" rx="7.2" ry="3.9" fill="${C.water}" stroke="${INK}" stroke-width="${W_FINE}"/>`;
    s += `<ellipse cx="${x - 2}" cy="${y - 0.5}" rx="3" ry="1.4" fill="${C.waterLight}"/>`;
    for (const a of [0.3, 1.4, 2.5, 3.6, 4.7, 5.8]) {
      s += `<ellipse cx="${(x + Math.cos(a) * 9.4).toFixed(2)}" cy="${(y + Math.sin(a) * 5.4).toFixed(2)}" rx="2.4" ry="1.7" fill="${C.stoneLight}" stroke="${INK}" stroke-width="0.9"/>`;
    }
    add(y, s);
  }

  // Signal cairn on the north shore.
  {
    const p = coastAt(P, top, -102);
    const x = P.cx + (p[0] - P.cx) * 0.9, y = P.cy + (p[1] - P.cy) * 0.86;
    const st = [[0, 0, 8, 4.4], [-4.5, -4, 4.6, 3.4], [4, -4, 4.6, 3.4], [0, -8, 5, 3.4], [0.5, -12, 3.6, 2.8]];
    let s = `<ellipse cx="${x + 3}" cy="${y + 2}" rx="10" ry="3" fill="${C.sandDark}"/>`;
    for (const [dx, dy, rx, ry] of st) {
      s += shaded(`M${x + dx - rx},${y + dy}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0Z`, {
        base: C.stone, dark: C.stoneDark, light: C.stoneLight,
        darkD: `M${x + dx},${y + dy - 10}h12v20h-12Z`, lightD: `M${x + dx - rx},${y + dy - ry}h${rx * 0.8}v${ry * 0.9}h${-rx * 0.8}Z`, sw: W_FINE,
      });
    }
    add(y, s);
  }

  // The Lantern: a tall white lighthouse with a red band on the NE headland.
  {
    const [x, y] = lightAt;
    const H = 74;
    const bw = 22, tw = 14;
    const towerTop = y - H * 0.74;
    const s = [];
    // Rock plinth.
    s.push(shaded(blob(x + 1, y + 1, 19, 7.5, rng(9), { n: 9, wobble: 0.1 }), {
      base: C.stone, light: C.stoneLight, dark: C.stoneDark,
      darkD: `M${x + 4},${y - 10}h20v20h-20Z`, lightD: `M${x - 18},${y - 6}h12v4h-12Z`, sw: W_MID,
    }));
    // Keeper's cottage on the west side.
    s.push(house(x - 21, y + 5, { ...hs, w: 15, d: 11, hh: 9, chimney: true, sideWindow: false }));
    // Light beams.
    const ly = towerTop - 3.6 - 11 + 5.5;
    s.push(`<path d="${poly([[x - 3, ly - 3.8], [x - 30, ly - 11], [x - 30, ly + 5], [x - 3, ly + 3.8]])}" fill="${C.lampLight}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`);
    s.push(`<path d="${poly([[x + 3, ly - 3.8], [x + 30, ly - 11], [x + 30, ly + 5], [x + 3, ly + 3.8]])}" fill="${C.lampLight}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`);
    // Tower, banded, shaded on the right.
    const tower = poly([[x - bw / 2, y], [x - tw / 2, towerTop], [x + tw / 2, towerTop], [x + bw / 2, y]]);
    const band = (t0, t1) => {
      const yy0 = y - H * 0.74 * t0, yy1 = y - H * 0.74 * t1;
      const wAt = (yy) => bw + (tw - bw) * ((y - yy) / (y - towerTop));
      return poly([[x - wAt(yy0) / 2 - 1, yy0], [x - wAt(yy1) / 2 - 1, yy1], [x + wAt(yy1) / 2 + 1, yy1], [x + wAt(yy0) / 2 + 1, yy0]]);
    };
    s.push(shaded(tower, {
      base: C.white, dark: C.whiteShade, darkD: `M${x + 2.5},${y + 2}L${x + 2},${towerTop - 2}H${x + 20}V${y + 2}Z`, sw: W_EDGE,
      extra: `<path d="${band(0.42, 0.6)}" fill="${C.red}"/><path d="${band(0.42, 0.6)}" fill="${C.redShade}" clip-path="url(#rs)"/>` +
        `<path d="${band(0.42, 0.6)}" fill="none" stroke="${INK}" stroke-width="${W_FINE}"/>` +
        `<path d="M${x - 2.6},${y}v-7.5a2.6,2.6 0 0,1 5.2,0v7.5Z" fill="${C.win}" stroke="${INK}" stroke-width="0.9"/>` +
        `<rect x="${x - 1.6}" y="${y - H * 0.33}" width="3.2" height="4.2" fill="${C.win}" stroke="${INK}" stroke-width="0.8"/>` +
        `<rect x="${x - 1.4}" y="${y - H * 0.67}" width="2.8" height="3.8" fill="${C.win}" stroke="${INK}" stroke-width="0.8"/>`,
    }));
    defs.push(`<clipPath id="rs"><rect x="${x + 2.3}" y="${y - H}" width="20" height="${H}"/></clipPath>`);
    // Gallery, lantern room, cap.
    s.push(`<rect x="${x - 10}" y="${towerTop - 3.6}" width="20" height="3.8" fill="${C.roofDark}" stroke="${INK}" stroke-width="${W_MID}"/>`);
    const lw = 11, lh = 11, lt = towerTop - 3.6 - lh;
    s.push(shaded(`M${x - lw / 2},${towerTop - 3.6}V${lt}H${x + lw / 2}V${towerTop - 3.6}Z`, {
      base: C.lamp, light: C.lampLight, lightD: `M${x - 3.6},${lt + 2}h4.2v${lh - 3.6}h-4.2Z`, sw: W_MID,
      extra: `<path d="M${x + 1.8},${lt}v${lh}" stroke="${INK}" stroke-width="1"/>`,
    }));
    s.push(shaded(poly([[x - 8.5, lt + 0.5], [x, lt - 9.5], [x + 8.5, lt + 0.5]]), {
      base: C.red, dark: C.redShade, darkD: `M${x},${lt - 12}h12v14h-12Z`, sw: W_MID,
    }));
    s.push(`<circle cx="${x}" cy="${lt - 11}" r="1.8" fill="${C.roofDark}" stroke="${INK}" stroke-width="1"/>`);
    add(y + 6, s.join(""));
  }

  // Harbour: a wooden jetty from the cove beach out to the south-east.
  {
    const cf = cl.facets.filter((q) => q.cove);
    const base = cf[Math.floor(cf.length * 0.55)].bot[1];
    const x0 = base[0] - 2, y0 = base[1] - 6;
    const dir = [1, 0.5]; const L = 50; const wd = 9;
    const nrm = [-dir[1], dir[0]]; const nl = Math.hypot(...nrm); const nn = [(nrm[0] / nl) * wd / 2, (nrm[1] / nl) * wd / 2];
    const dl = Math.hypot(...dir); const dd = [dir[0] / dl, dir[1] / dl];
    const A = [x0 - nn[0], y0 - nn[1]], B = [x0 + nn[0], y0 + nn[1]];
    const Ae = [A[0] + dd[0] * L, A[1] + dd[1] * L], Be = [B[0] + dd[0] * L, B[1] + dd[1] * L];
    const s = [];
    for (let t = 10; t <= L; t += 13) {
      for (const side of [A, B]) {
        const px = side[0] + dd[0] * t, py = side[1] + dd[1] * t;
        s.push(`<rect x="${(px - 1.6).toFixed(2)}" y="${py.toFixed(2)}" width="3.4" height="9" rx="0.8" fill="${C.post}" stroke="${INK}" stroke-width="${W_MID}"/>`);
      }
    }
    s.push(`<path d="${poly([B, Be, [Be[0], Be[1] + 3], [B[0], B[1] + 3]])}" fill="${C.woodDark}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`);
    s.push(`<path d="${poly([Ae, Be, [Be[0], Be[1] + 3], [Ae[0], Ae[1] + 3]])}" fill="${C.woodDark}" stroke="${INK}" stroke-width="${W_FINE}" stroke-linejoin="round"/>`);
    s.push(`<path d="${poly([A, Ae, Be, B])}" fill="${C.wood}" stroke="${INK}" stroke-width="${W_MID}" stroke-linejoin="round"/>`);
    for (let t = 5; t < L; t += 5) {
      s.push(`<path d="${line([[A[0] + dd[0] * t, A[1] + dd[1] * t], [B[0] + dd[0] * t, B[1] + dd[1] * t]])}" stroke="${C.woodDark}" stroke-width="0.9"/>`);
    }
    // Mooring posts at the end.
    for (const p of [Ae, Be]) s.push(`<rect x="${(p[0] - 1.8).toFixed(2)}" y="${(p[1] - 5).toFixed(2)}" width="3.8" height="8" rx="1" fill="${C.post}" stroke="${INK}" stroke-width="${W_MID}"/>`);
    // A couple of crates on the beach.
    s.push(`<rect x="${x0 - 15}" y="${y0 - 8}" width="7" height="6" fill="${C.woodLight}" stroke="${INK}" stroke-width="${W_FINE}"/>`);
    s.push(`<rect x="${x0 - 10}" y="${y0 - 4}" width="6" height="5" fill="${C.wood}" stroke="${INK}" stroke-width="${W_FINE}"/>`);
    body.push(s.join(""));
  }

  // Grass tufts.
  {
    const gr = rng(99);
    const tufts = [];
    for (let i = 0; i < 26; i += 1) {
      const a = gr() * Math.PI * 2, d = 0.25 + gr() * 0.6;
      const x = P.cx + Math.cos(a) * 200 * d, y = P.cy + Math.sin(a) * 120 * d;
      if (Math.hypot(x - town[0], y - town[1]) < 55) continue;
      if (Math.hypot(x - 225, (y - 185) * 1.4) < 70) continue;
      tufts.push(`<path d="M${x - 2.2},${y - 2.6}L${x - 0.8},${y}L${x},${y - 3.4}L${x + 0.8},${y}L${x + 2.2},${y - 2.6}" fill="none" stroke="${C.grassDark}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    body.push(tufts.join(""));
  }

  items.sort((a, b) => a[0] - b[0]);
  body.push(...items.map((i) => i[1]));

  return body.join("\n");
}

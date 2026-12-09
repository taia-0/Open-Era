/**
 * The island kit: hand-drawn pieces cut from the Quiver chart art
 * (`app/art/crown-harbor.svg`, `verdant-cay.svg`, `cinder-key.svg`), so the
 * island maps are drawn in the same hand as the chart islands rather than by
 * recipe. No credits: the pieces are the art those three islands already
 * paid for.
 *
 *   node tools/islandmap/kit.mjs [--out=dir]
 *
 * Writes `kit-sheet.svg` (every piece on one sheet, for checking a cut) to
 * docs/assets/islandmap. `map.mjs` places the pieces with `placeKit`, and
 * stamps whole forests of one tree with `stampKit`.
 *
 * A piece is a box in its source's 512-unit space: it takes every path that
 * lies wholly inside the box, in drawing order, so a house keeps its walls,
 * roof, windows and ink and leaves the ground it stands on behind. Small
 * paths are kept only where they touch the piece's large ones, so a
 * neighbour's chimney that happens to fit in the box is left out. `foot` is
 * the point (source units) the piece stands on.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

/**
 * The bounding box of SVG path data, with curves sampled rather than boxed by
 * their control points, which overshoot far enough to make every piece seem
 * to touch every other.
 */
export function pathBox(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const xs = [];
  const ys = [];
  const num = () => parseFloat(tokens[i++]);
  const add = (px, py) => {
    xs.push(px);
    ys.push(py);
  };
  // The last control point, for the smooth commands' reflection.
  let cx = 0;
  let cy = 0;
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    for (let k = 1; k <= 12; k += 1) {
      const t = k / 12;
      const u = 1 - t;
      add(u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3);
    }
    cx = x2;
    cy = y2;
    x = x3;
    y = y3;
  };
  const quad = (x1, y1, x2, y2) => {
    for (let k = 1; k <= 8; k += 1) {
      const t = k / 8;
      const u = 1 - t;
      add(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
    }
    cx = x1;
    cy = y1;
    x = x2;
    y = y2;
  };
  let last = "";
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === "Z") {
      x = sx;
      y = sy;
      continue;
    }
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const smooth = (kinds) => (kinds.includes(last) ? [2 * x - cx, 2 * y - cy] : [x, y]);
    if (C === "M" || C === "L") {
      x = ox + num();
      y = oy + num();
      add(x, y);
      if (C === "M") {
        sx = x;
        sy = y;
        cmd = rel ? "l" : "L";
      }
    } else if (C === "H") {
      x = ox + num();
      add(x, y);
    } else if (C === "V") {
      y = oy + num();
      add(x, y);
    } else if (C === "C") {
      cubic(ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num());
    } else if (C === "S") {
      const [rx, ry] = smooth("CS");
      cubic(rx, ry, ox + num(), oy + num(), ox + num(), oy + num());
    } else if (C === "Q") {
      quad(ox + num(), oy + num(), ox + num(), oy + num());
    } else if (C === "T") {
      const [rx, ry] = smooth("QT");
      quad(rx, ry, ox + num(), oy + num());
    } else if (C === "A") {
      const rx = num();
      const ry = num();
      i += 3;
      x = ox + num();
      y = oy + num();
      add(x - rx, y - ry);
      add(x + rx, y + ry);
    } else {
      i += 1;
    }
    last = C;
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * A circle or ellipse as a path: four relative cubics from its west point,
 * the form stampD scales.
 */
function ellipsePath(el) {
  const at = (name) => parseFloat(el.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "0");
  const rx = el.startsWith("<circle") ? at("r") : at("rx");
  const ry = el.startsWith("<circle") ? at("r") : at("ry");
  const cx = at("cx");
  const cy = at("cy");
  const K = 0.5523;
  const f = (v) => String(+v.toFixed(3));
  const d =
    `m${f(cx - rx)} ${f(cy)}` +
    `c0 ${f(-K * ry)} ${f(rx - K * rx)} ${f(-ry)} ${f(rx)} ${f(-ry)}` +
    `c${f(K * rx)} 0 ${f(rx)} ${f(ry - K * ry)} ${f(rx)} ${f(ry)}` +
    `c0 ${f(K * ry)} ${f(-(rx - K * rx))} ${f(ry)} ${f(-rx)} ${f(ry)}` +
    `c${f(-K * rx)} 0 ${f(-rx)} ${f(-(ry - K * ry))} ${f(-rx)} ${f(-ry)}z`;
  const rest = el.replace(/^<(circle|ellipse)/, "").replace(/\s(cx|cy|r|rx|ry)="[^"]*"/g, "");
  return `<path d="${d}"${rest}`;
}

const sources = new Map();
/** A source's shapes (paths, circles and ellipses as paths), in drawing order. */
function source(name) {
  if (!sources.has(name)) {
    const text = readFileSync(resolve(root, `app/art/${name}.svg`), "utf8");
    sources.set(
      name,
      [...text.matchAll(/<(path|circle|ellipse)\b[^>]*\/>/g)].map((m, index) => {
        const el = m[1] === "path" ? m[0] : ellipsePath(m[0]);
        return { index, el, box: pathBox(el.match(/\sd="([^"]*)"/)[1]) };
      }),
    );
  }
  return sources.get(name);
}

/**
 * The pieces. Boxes are [x0, y0, x1, y1] in the source's 512 units; `foot`
 * defaults to the bottom centre of the box. `drop` names shapes (by their
 * order among the source's paths, circles and ellipses) that belong to a
 * neighbour but touch the piece;
 * `keep` names small paths (a flag) that touch only other small ones.
 * `paths` instead names a piece's shapes outright: a single tree.
 */
export const KIT = {
  // Crown Harbor: slate and snow, blue roofs.
  castle: { src: "crown-harbor", box: [294, 140, 404, 250], keep: [135] },
  houseBlueA: { src: "crown-harbor", box: [238, 244, 288, 294], drop: [161] },
  houseBlueB: { src: "crown-harbor", box: [288, 230, 340, 286], drop: [141, 163] },
  houseBlueC: { src: "crown-harbor", box: [342, 228, 394, 284], drop: [146, 153, 154, 202, 209] },
  houseBlueD: { src: "crown-harbor", box: [370, 252, 420, 304], drop: [154, 196] },
  snowPines: { src: "crown-harbor", box: [102, 250, 158, 308] },
  snowPinesB: { src: "crown-harbor", box: [56, 186, 110, 238], drop: [7, 290, 291] },
  snowPeak: { src: "crown-harbor", box: [72, 96, 180, 194] },
  // A dock stands on its landward end; `deck` is the run of its deck out to
  // the far end, in source units.
  crownDock: { src: "crown-harbor", box: [296, 294, 374, 356], foot: [311, 305], deck: [51, 29] },
  boulders: { src: "crown-harbor", paths: [244, 245, 246, 247] },
  boulder: { src: "crown-harbor", paths: [245, 247] },
  // Verdant Cay: bright grass, orange roofs, round trees.
  houseLong: { src: "verdant-cay", box: [150, 126, 236, 198] },
  houseOrangeA: { src: "verdant-cay", box: [268, 146, 332, 216] },
  chapel: { src: "verdant-cay", box: [328, 190, 394, 258] },
  houseOrangeB: { src: "verdant-cay", box: [154, 222, 216, 286] },
  houseOrangeC: { src: "verdant-cay", box: [256, 238, 332, 304] },
  stoneTower: { src: "verdant-cay", box: [220, 178, 268, 246] },
  verdantDock: { src: "verdant-cay", box: [326, 298, 426, 386], drop: [13], foot: [340, 316], deck: [74, 56] },
  // Shadow, trunk, crown: the crown's highlight is all but the crown's own
  // green, so it is left out to spare a path a tree.
  roundTree: { src: "verdant-cay", paths: [150, 151, 152] },
  // Cinder Key: dark rock, red roofs, the lattice tower. (Its volcano is
  // drawn in a few large paths shared with the land, so it cannot be cut.)
  watchtower: { src: "cinder-key", box: [402, 240, 438, 306] },
  houseRedA: { src: "cinder-key", box: [338, 290, 374, 326], drop: [149, 160] },
  houseRedB: { src: "cinder-key", box: [364, 302, 400, 338], drop: [152] },
  greenPines: { src: "cinder-key", box: [90, 184, 134, 222] },
  greenPinesB: { src: "cinder-key", box: [218, 194, 258, 230] },
  cinderDock: { src: "cinder-key", box: [286, 340, 346, 378], drop: [120], foot: [338, 349], deck: [-46, 13] },
  // Single trees, for forests and lone trees: crown, snow cap, trunk.
  snowPine: { src: "crown-harbor", paths: [230, 231, 276] },
  pine: { src: "crown-harbor", paths: [230, 276] },
  greenPine: { src: "cinder-key", paths: [201, 202] },
};

/**
 * A piece's paths and geometry: `paths` are the source elements verbatim,
 * `box` the union of their boxes, `foot` the point it stands on.
 */
export function kitPiece(name) {
  const spec = KIT[name];
  if (!spec) throw new Error(`no kit piece ${name}`);
  if (spec.paths) return pieceOf(name, spec, source(spec.src).filter((p) => spec.paths.includes(p.index)));
  const [bx0, by0, bx1, by1] = spec.box;
  const within = source(spec.src).filter((p) => !spec.drop?.includes(p.index) && p.box.x0 >= bx0 - 0.5 && p.box.y0 >= by0 - 0.5 && p.box.x1 <= bx1 + 0.5 && p.box.y1 <= by1 + 0.5);
  if (!within.length) throw new Error(`kit piece ${name} is empty`);
  // A small path is kept only where it touches one of the piece's large ones
  // (walls, roof, crown, deck): a neighbour's chimney stands apart.
  const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
  const large = within.filter((p) => area(p.box) >= 0.04 * (bx1 - bx0) * (by1 - by0));
  const touches = (a, b) => a.x0 <= b.x1 + 0.6 && b.x0 <= a.x1 + 0.6 && a.y0 <= b.y1 + 0.6 && b.y0 <= a.y1 + 0.6;
  return pieceOf(name, spec, within.filter((p) => large.includes(p) || spec.keep?.includes(p.index) || large.some((q) => touches(p.box, q.box))));
}

function pieceOf(name, spec, inside) {
  const box = {
    x0: Math.min(...inside.map((p) => p.box.x0)),
    y0: Math.min(...inside.map((p) => p.box.y0)),
    x1: Math.max(...inside.map((p) => p.box.x1)),
    y1: Math.max(...inside.map((p) => p.box.y1)),
  };
  const foot = spec.foot ?? [(box.x0 + box.x1) / 2, box.y1];
  return { name, paths: inside.map((p) => p.el), box, foot, deck: spec.deck };
}

const NUMBER = /[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g;
const ARITY = { m: 2, l: 2, t: 2, c: 6, s: 4, q: 4, h: 1, v: 1 };
const num = (v) => String(+v.toFixed(2));

/**
 * Path data scaled by k (mirrored left to right if asked) and moved by
 * (tx, ty). Quiver writes every command relative after the opening moveto,
 * so only that first point moves; every other number only scales. The
 * opening moveto comes out absolute, so stamps can follow one another in
 * one path.
 */
export function stampD(d, k, mirror, tx, ty) {
  const sx = mirror ? -k : k;
  let out = "";
  let cmd = "";
  let n = 0;
  let opening = true;
  // After the opening pair, a moveto's further pairs are relative linetos.
  let lineTo = false;
  for (const token of d.match(NUMBER) ?? []) {
    if (/^[a-zA-Z]$/.test(token)) {
      if (!opening && token !== token.toLowerCase() && token !== "Z") throw new Error(`stampD: absolute ${token} after the opening moveto`);
      cmd = token.toLowerCase();
      if (!(cmd in ARITY) && cmd !== "z") throw new Error(`stampD: no support for ${token}`);
      out += opening ? "M" : token;
      n = 0;
      lineTo = false;
      continue;
    }
    if (lineTo) {
      out += "l";
      cmd = "l";
      lineTo = false;
    }
    const v = parseFloat(token);
    const role = cmd === "h" ? 0 : cmd === "v" ? 1 : n % 2;
    if (opening) {
      out += `${n === 0 ? "" : " "}${num(role === 0 ? v * sx + tx : v * k + ty)}`;
      if (n === 1) {
        opening = false;
        lineTo = true;
      }
    } else {
      out += ` ${num(role === 0 ? v * sx : v * k)}`;
    }
    n = (n + 1) % ARITY[cmd];
  }
  return out;
}

const restroke = (el, d, k) =>
  el.replace(/\sd="[^"]*"/, ` d="${d}"`).replace(/stroke-width="([^"]*)"/, (_, w) => `stroke-width="${num(parseFloat(w) * k)}"`);

/**
 * The piece standing on (x, y), `width` wide, optionally mirrored: its paths
 * as `{ raw }` elements with the size baked in, ready for map.mjs's layers
 * and back-to-front objects.
 */
export function placeKit(name, x, y, width, { mirror = false } = {}) {
  const piece = kitPiece(name);
  const k = width / (piece.box.x1 - piece.box.x0);
  const tx = x - piece.foot[0] * (mirror ? -k : k);
  const ty = y - piece.foot[1] * k;
  return piece.paths.map((el) => ({ raw: restroke(el, stampD(el.match(/\sd="([^"]*)"/)[1], k, mirror, tx, ty), k) }));
}

/**
 * Many copies of one piece as a few paths: the piece's first path for every
 * copy in one path, its second in the next, and so on. `at` lists
 * `{ x, y, width, mirror }`; the strokes take the first copy's size. Copies
 * in one call should not overlap: their outlines would show through.
 * `only` picks the piece's paths by position (a tree's crown, cap or trunk
 * alone, still sized and placed as the whole tree); `bare` drops strokes.
 */
export function stampKit(name, at, { only = null, bare = false } = {}) {
  const piece = kitPiece(name);
  if (!at.length) return [];
  const k0 = at[0].width / (piece.box.x1 - piece.box.x0);
  const paths = only ? only.map((i) => piece.paths[i]) : piece.paths;
  return paths.map((source) => {
    const el = bare ? source.replace(/\s(stroke|stroke-width|stroke-linecap|stroke-linejoin)="[^"]*"/g, "") : source;
    const d = el.match(/\sd="([^"]*)"/)[1];
    let all = "";
    for (const c of at) {
      const k = c.width / (piece.box.x1 - piece.box.x0);
      all += stampD(d, k, c.mirror, c.x - piece.foot[0] * (c.mirror ? -k : k), c.y - piece.foot[1] * k);
    }
    return { raw: restroke(el, all, k0) };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
  const output = resolve(root, args.out ?? "docs/assets/islandmap");
  mkdirSync(output, { recursive: true });
  const names = Object.keys(KIT);
  const cell = 160;
  const across = 6;
  const rows = Math.ceil(names.length / across);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${cell * across}" height="${cell * rows}" viewBox="0 0 ${cell * across} ${cell * rows}">`,
    `<rect width="${cell * across}" height="${cell * rows}" fill="#8FB278"/>`,
  ];
  names.forEach((name, i) => {
    const piece = kitPiece(name);
    const w = piece.box.x1 - piece.box.x0;
    const h = piece.box.y1 - piece.box.y0;
    const width = Math.min(cell - 24, ((cell - 24) * w) / h);
    const x = (i % across) * cell + cell / 2;
    const y = Math.floor(i / across) * cell + cell - 14;
    parts.push(...placeKit(name, x, y, width).map((e) => e.raw));
    process.stdout.write(`${name}: ${piece.paths.length} paths, ${w.toFixed(0)} x ${h.toFixed(0)}\n`);
  });
  parts.push("</svg>", "");
  writeFileSync(resolve(output, "kit-sheet.svg"), parts.join("\n"));
  process.stdout.write(`wrote ${resolve(output, "kit-sheet.svg")}\n`);
}

/**
 * Procedural 3D stand-ins for the two bodies the visual agent draws as vectors:
 * the Wayfarer (a small sloop) and the captain on foot.
 *
 * These are reference models, not final art. Their job is to pin down three
 * things image generation keeps getting wrong:
 *
 *   1. which way the bow points at each of the eight compass bearings,
 *   2. how a real sail sits on a mast (curved, one side windward), and
 *   3. how the hull, mast, boom and bowsprit read as one silhouette.
 *
 * Conventions, shared with `app/world.luau`:
 *   +X east, +Z south, +Y up  ->  north is -Z.
 *   heading 0..7 = N, NE, E, SE, S, SW, W, NW.
 * A model built facing north (bow at -Z) is yawed by `-heading * PI / 4`.
 */
import * as THREE from "three";

export const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

const PALETTE = {
  hull: 0x4a382b,
  hullDark: 0x2d2119,
  strake: 0x7d5a3a,
  deck: 0xa8815a,
  spar: 0x8a6743,
  sail: 0xf1e7cf,
  sailShade: 0xd9cfb6,
  pennant: 0xb8493a,
  stripe: 0x6a8d8d,
  rail: 0x9a7048,
  bulwark: 0x5e4330,
  iron: 0x3b3b3b,
  // Captain, sampled from `app/art/captain.svg` so the reference and the
  // authored artboard agree fill for fill: teal #1B7280, cream #F4E8CC,
  // gold #E2B040, navy #0E2342, deep ink #0A1B3A.
  coat: 0x1b7280,
  coatShade: 0x145663,
  trim: 0xe2b040,
  collar: 0xf4e8cc,
  navy: 0x0e2342,
  ink: 0x0a1b3a,
  face: 0x102748,
  boot: 0x0a1b3a,
  scroll: 0xf4e8cc,
};

/** Builds one mesh from a list of quads, so hull strips need no index bookkeeping. */
function meshFromQuads(quads, color, { doubleSided = false } = {}) {
  const positions = [];
  for (const [a, b, c, d] of quads) {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  // Raw BufferGeometry ships without normals; WebGL lighting reads them, so a
  // missing normal set renders pure black (the software rasterizer computes its
  // own, which is why the contact sheets looked right while the viewer did not).
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({
    color,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  return mesh;
}

function meshFromTriangles(triangles, color, options) {
  const quads = triangles.map(([a, b, c]) => [a, b, c, c]);
  return meshFromQuads(quads, color, options);
}

function v(x, y, z) {
  return new THREE.Vector3(x, y, z);
}

/** A tapered spar between two points, for masts, booms and bowsprits. */
function spar(from, to, radius, color = PALETTE.spar) {
  const delta = new THREE.Vector3().subVectors(to, from);
  const length = delta.length();
  const geometry = new THREE.CylinderGeometry(radius * 0.72, radius, length, 7, 1);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
  mesh.position.copy(from).add(delta.clone().multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), delta.clone().normalize());
  return mesh;
}

function box(size, at, color, rotation) {
  const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
  mesh.position.copy(at);
  if (rotation) mesh.rotation.set(rotation.x, rotation.y, rotation.z);
  return mesh;
}

/** Catmull-Rom through the key stations, so the sheer and the bilge read as curves. */
function smoothStations(keys, perSpan) {
  const out = [];
  const at = (i) => keys[Math.max(0, Math.min(keys.length - 1, i))];
  const cr = (p0, p1, p2, p3, t) =>
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  for (let i = 0; i < keys.length - 1; i += 1) {
    for (let step = 0; step < perSpan; step += 1) {
      const t = step / perSpan;
      const station = {};
      for (const key of ["z", "w", "deck", "keel"]) {
        station[key] = cr(at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key], t);
      }
      station.w = Math.max(0.035, station.w);
      out.push(station);
    }
  }
  out.push({ ...keys[keys.length - 1] });
  return out;
}

/**
 * A ship hull lofted through six key stations, smoothed to a curve. Each
 * station is a rail and deck edge on both sides, a chine and a keel point,
 * which is enough to read as a sloop from any bearing.
 */
function hull() {
  const stations = smoothStations([
    { z: -4.2, w: 0.035, deck: 1.22, keel: 0.7 },
    { z: -3.0, w: 0.62, deck: 1.14, keel: 0.24 },
    { z: -1.2, w: 1.14, deck: 1.08, keel: 0.04 },
    { z: 1.0, w: 1.3, deck: 1.06, keel: 0.0 },
    { z: 2.9, w: 1.04, deck: 1.1, keel: 0.16 },
    { z: 3.6, w: 0.88, deck: 1.16, keel: 0.32 },
  ], 4);
  // Topsides stand nearly upright down to a chine, then the bottom runs in to
  // the keel. A shallow V alone hides every topside behind the deck edge from
  // any camera above ~35 degrees, and the hull reads as a flat plank.
  const BULWARK = 0.26;
  const profile = (st, side) => {
    const t = Math.min(0.12, st.w * 0.5);
    const rail = st.deck + BULWARK;
    const chineY = st.keel + (st.deck - st.keel) * 0.3;
    return {
      rail: v(side * st.w, rail, st.z),
      waleTop: v(side * st.w * 1.012, rail - 0.3, st.z),
      waleBottom: v(side * st.w * 1.012, rail - 0.46, st.z),
      chine: v(side * st.w * 0.9, chineY, st.z),
      keel: v(0, st.keel, st.z),
      innerTop: v(side * (st.w - t), rail, st.z),
      innerDeck: v(side * (st.w - t), st.deck, st.z),
    };
  };
  const group = new THREE.Group();
  const sides = [];
  const decks = [];
  const wales = [];
  const rails = [];
  const bulwarks = [];
  for (let i = 0; i < stations.length - 1; i += 1) {
    for (const side of [-1, 1]) {
      const a = profile(stations[i], side);
      const b = profile(stations[i + 1], side);
      sides.push([a.rail, b.rail, b.chine, a.chine]);
      sides.push([a.chine, b.chine, b.keel, a.keel]);
      wales.push([a.waleTop, b.waleTop, b.waleBottom, a.waleBottom]);
      rails.push([a.rail, b.rail, b.innerTop, a.innerTop]);
      bulwarks.push([a.innerTop, b.innerTop, b.innerDeck, a.innerDeck]);
    }
    const a = profile(stations[i], 1);
    const b = profile(stations[i + 1], 1);
    const am = profile(stations[i], -1);
    const bm = profile(stations[i + 1], -1);
    decks.push([am.innerDeck, a.innerDeck, b.innerDeck, bm.innerDeck]);
  }
  // Transom: the outer stern face, its rail cap and the inner wall.
  const sl = profile(stations[stations.length - 1], -1);
  const sr = profile(stations[stations.length - 1], 1);
  sides.push([sl.rail, sr.rail, sr.chine, sl.chine]);
  sides.push([sl.chine, sr.chine, sr.keel, sl.keel]);
  const back = (point, dz) => v(point.x, point.y, point.z - dz);
  rails.push([sl.rail, sr.rail, back(sr.innerTop, 0.12), back(sl.innerTop, 0.12)]);
  bulwarks.push([back(sl.innerTop, 0.12), back(sr.innerTop, 0.12), back(sr.innerDeck, 0.12), back(sl.innerDeck, 0.12)]);
  decks.push([sl.innerDeck, sr.innerDeck, back(sr.innerDeck, 0.12), back(sl.innerDeck, 0.12)]);
  group.add(meshFromQuads(sides, PALETTE.hull, { doubleSided: true }));
  group.add(meshFromQuads(decks, PALETTE.deck, { doubleSided: true }));
  group.add(meshFromQuads(wales, PALETTE.strake, { doubleSided: true }));
  group.add(meshFromQuads(rails, PALETTE.rail, { doubleSided: true }));
  group.add(meshFromQuads(bulwarks, PALETTE.bulwark, { doubleSided: true }));
  // Deckhouse aft, so the quarterdeck reads at a glance.
  group.add(box(v(1.05, 0.4, 1.15), v(0, 1.3, 2.25), PALETTE.hullDark));
  group.add(box(v(1.2, 0.07, 1.3), v(0, 1.53, 2.25), PALETTE.strake));
  // Rudder.
  group.add(box(v(0.09, 0.9, 0.55), v(0, 0.55, 3.95), PALETTE.hullDark, { x: 0.06, y: 0, z: 0 }));
  return group;
}

/**
 * A curved quadrilateral sail: luff on the mast, foot along the boom.
 * `stripe` is an optional [from, to) band across the sail (0 = luff, 1 = leech) drawn as its
 * own mesh in `PALETTE.stripe`, so the toon renders carry the Wayfarer's teal
 * band; the reference sheets leave it off.
 */
function sail(luffBottom, luffTop, leechTop, leechBottom, billow, stripe = null) {
  const rows = 14;
  const cols = 12;
  const points = [];
  const normal = new THREE.Vector3().subVectors(leechTop, luffTop)
    .cross(new THREE.Vector3().subVectors(luffBottom, luffTop)).normalize();
  for (let r = 0; r <= rows; r += 1) {
    const row = [];
    const t = r / rows;
    const left = new THREE.Vector3().lerpVectors(luffBottom, luffTop, t);
    const right = new THREE.Vector3().lerpVectors(leechBottom, leechTop, t);
    for (let c = 0; c <= cols; c += 1) {
      const s = c / cols;
      const point = new THREE.Vector3().lerpVectors(left, right, s);
      point.addScaledVector(normal, Math.sin(Math.PI * t) * Math.sin(Math.PI * s) * billow);
      row.push(point);
    }
    points.push(row);
  }
  const quads = [];
  const band = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const quad = [points[r][c], points[r][c + 1], points[r + 1][c + 1], points[r + 1][c]];
      const mid = (c + 0.5) / cols;
      if (stripe && mid >= stripe[0] && mid < stripe[1]) band.push(quad);
      else quads.push(quad);
    }
  }
  const cloth = meshFromQuads(quads, PALETTE.sail, { doubleSided: true });
  if (band.length === 0) return cloth;
  const group = new THREE.Group();
  group.add(cloth);
  group.add(meshFromQuads(band, PALETTE.stripe, { doubleSided: true }));
  return group;
}

/** `{ stripe: true }` adds the Wayfarer's teal sail band (used by the toon renders). */
export function buildShip({ stripe = false } = {}) {
  const group = new THREE.Group();
  group.add(hull());

  // Spars: mast amidships, bowsprit forward, boom laid off to leeward.
  const mastTop = v(0, 5.9, 0.1);
  group.add(spar(v(0, 0.95, 0.1), mastTop, 0.085));
  group.add(spar(v(0, 1.38, -3.3), v(0, 1.62, -4.75), 0.065));
  group.add(spar(v(0, 1.86, 0.12), v(0.95, 1.86, 2.95), 0.06));

  group.add(sail(v(0.03, 1.9, 0.1), v(0.03, 5.5, 0.1), v(1.5, 4.85, 1.75), v(1.15, 1.92, 2.85), 0.42, stripe ? [0.34, 0.5] : null));
  // Jib before the mast: a small triangle tacked to the bowsprit.
  group.add(meshFromTriangles(
    [
      [v(0.06, 1.62, -4.6), v(0.06, 4.9, 0.05), v(0.55, 1.95, -0.55)],
      [v(0.06, 1.62, -4.6), v(0.55, 1.95, -0.55), v(0.42, 3.2, -2.0)],
    ],
    PALETTE.sailShade,
    { doubleSided: true },
  ));
  // Masthead pennant.
  group.add(meshFromTriangles(
    [[v(0, 5.98, 0.1), v(0, 5.55, 0.12), v(0, 5.8, 1.45)]],
    PALETTE.pennant,
    { doubleSided: true },
  ));
  // Deck stores, for scale.
  group.add(box(v(0.3, 0.3, 0.3), v(-0.55, 1.25, 1.1), PALETTE.spar, { x: 0, y: 0.4, z: 0 }));
  group.add(box(v(0.24, 0.24, 0.4), v(0.5, 1.22, 0.7), PALETTE.hullDark, { x: 0, y: -0.3, z: 0 }));
  return group;
}

/** A cone-or-cylinder primitive; the captain is deliberately chibi. */
function taper(top, bottom, height, y, color, segments = 10) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(top, bottom, height, segments, 1),
    new THREE.MeshLambertMaterial({ color }),
  );
  mesh.position.y = y;
  return mesh;
}

/**
 * The tricorn from the artboard: a navy brim whose three folds rise 120 degrees
 * apart, with a gold band along the outer edge. Built analytically from two
 * rings because the only thing that must survive eight bearings is the
 * triangular silhouette and the gold edge that names it.
 */
function tricorn(base, fold, inner, outer) {
  const group = new THREE.Group();
  const segments = 72;
  const peak = (angle) => Math.pow(0.5 + 0.5 * Math.cos(3 * (angle - Math.PI / 2)), 0.75);
  // The three corners sit where the folds meet (front, and astern either
  // side); they reach out past the walls, so the front point says which way
  // the hat faces even on a faceless head.
  const corner = (angle) => Math.pow(0.5 - 0.5 * Math.cos(3 * (angle - Math.PI / 2)), 3);
  const at = (radius, angle) => {
    const t = (radius - inner) / (outer - inner);
    const r = radius * (1 + 0.22 * corner(angle) * t);
    return v(Math.cos(angle) * r, base + fold * peak(angle) * t, Math.sin(angle) * r);
  };
  const ring = (from, to) => {
    const quads = [];
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      quads.push([at(from, a0), at(from, a1), at(to, a1), at(to, a0)]);
    }
    return quads;
  };
  const edge = outer - 0.075;
  group.add(meshFromQuads(ring(inner, edge), PALETTE.navy, { doubleSided: true }));
  group.add(meshFromQuads(ring(edge, outer), PALETTE.trim, { doubleSided: true }));
  return group;
}

/**
 * The captain's joints, in model space (feet on y = 0, facing north, -Z). `L`
 * and `R` are the captain's own left and right: facing north, left is west.
 * Each limb hangs from its joint, so a rig turns it there (toon.mjs --rig).
 */
export const CAPTAIN_JOINTS = {
  legL: v(-0.14, 0.5, 0),
  legR: v(0.14, 0.5, 0),
  armL: v(-0.33, 0.95, 0),
  armR: v(0.33, 0.95, 0),
};

/**
 * The captain on foot: gold-trimmed tricorn, teal frock coat with a cream V
 * collar and gold edge, gold belt buckle, cream breeches, tall navy boots,
 * navy gloves, and a rolled chart in the left hand. Faceless, like every
 * character.
 *
 * Built in five parts for the rig: `body` (coat, head and hat) and two legs
 * and two arms, each a group tagged `userData.part` that hangs from its joint
 * in CAPTAIN_JOINTS. The coat hem stops above the knee and the arms stand clear
 * of the coat, so a walk reads at 80 px: the legs and arms are what move.
 *
 * The chart is the deliberate asymmetry: a silhouette needs one off-centre
 * mass to say which way it faces, and the hat alone is too symmetric. Built
 * facing north (-Z) like the ship.
 */
export function buildCaptain() {
  const group = new THREE.Group();
  const part = (name) => {
    const piece = new THREE.Group();
    piece.userData.part = name;
    group.add(piece);
    return piece;
  };
  for (const side of [-1, 1]) {
    const leg = part(side < 0 ? "legL" : "legR");
    const x = side * 0.14;
    // Breeches from under the coat to the boot tops.
    leg.add(taper(0.1, 0.092, 0.26, 0.4, PALETTE.collar, 8).translateX(x));
    // Tall boots: a shaft, a turned-down cuff, and a foot with the toe forward.
    leg.add(taper(0.092, 0.1, 0.22, 0.2, PALETTE.navy, 8).translateX(x));
    const cuff = taper(0.112, 0.112, 0.055, 0.3, PALETTE.navy, 8).translateX(x);
    cuff.userData.outline = "own";
    leg.add(cuff);
    leg.add(box(v(0.18, 0.12, 0.3), v(x, 0.06, -0.06), PALETTE.boot, { x: 0, y: -side * 0.12, z: 0 }));
  }
  const body = part("body");
  // Frock coat from the shoulders to mid-thigh, then the belt and
  // gold buckle over it. Radii are load-bearing: the shirt front and belt sit
  // just proud of the coat's front facet, 0.966 x the ring radius on twelve sides.
  body.add(taper(0.28, 0.33, 0.48, 0.74, PALETTE.coat, 12));
  body.add(taper(0.318, 0.326, 0.07, 0.66, PALETTE.navy, 12));
  body.add(box(v(0.13, 0.11, 0.05), v(0, 0.66, -0.322), PALETTE.trim));
  body.add(box(v(0.07, 0.055, 0.06), v(0, 0.66, -0.327), PALETTE.ink));
  // Cream shirt front in the V of the coat, with the gold edge down both sides.
  body.add(meshFromQuads(
    [[v(-0.11, 0.97, -0.285), v(0.11, 0.97, -0.285), v(0.05, 0.72, -0.315), v(-0.05, 0.72, -0.315)]],
    PALETTE.collar,
    { doubleSided: true },
  ));
  for (const side of [-1, 1]) {
    body.add(meshFromQuads(
      [[
        v(side * 0.155, 0.97, -0.282),
        v(side * 0.11, 0.97, -0.282),
        v(side * 0.082, 0.72, -0.312),
        v(side * 0.125, 0.72, -0.312),
      ]],
      PALETTE.trim,
      { doubleSided: true },
    ));
  }
  // Shoulder yoke, then a standing cream collar: the collar is what reads
  // from astern, where the shirt front and the buckle cannot.
  body.add(taper(0.32, 0.28, 0.12, 0.96, PALETTE.coat, 12));
  body.add(taper(0.235, 0.265, 0.1, 1.02, PALETTE.collar, 10));
  // Faceless head under the hat.
  body.add(taper(0.09, 0.1, 0.09, 1.07, PALETTE.face, 8));
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.235, 14, 11),
    new THREE.MeshLambertMaterial({ color: PALETTE.face }),
  );
  head.position.y = 1.24;
  head.scale.set(1, 0.96, 0.92);
  body.add(head);
  // Hat: a low crown, the gold band, and the three-folded brim, smaller than
  // before so the coat and the limbs carry the figure.
  body.add(taper(0.18, 0.26, 0.22, 1.62, PALETTE.navy, 12));
  body.add(taper(0.265, 0.272, 0.045, 1.535, PALETTE.trim, 12));
  body.add(tricorn(1.5, 0.27, 0.27, 0.46));
  for (const side of [-1, 1]) {
    const arm = part(side < 0 ? "armL" : "armR");
    // Sleeve, gold cuff and glove, hanging a little out from the shoulder.
    const sleeve = taper(0.085, 0.072, 0.38, 0.77, PALETTE.coat, 8);
    sleeve.position.x = side * 0.355;
    sleeve.rotation.z = side * 0.1;
    sleeve.userData.outline = "own";
    arm.add(sleeve);
    arm.add(taper(0.086, 0.086, 0.05, 0.57, PALETTE.trim, 8).translateX(side * 0.375));
    const glove = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 9, 7),
      new THREE.MeshLambertMaterial({ color: PALETTE.navy }),
    );
    glove.position.set(side * 0.385, 0.51, 0);
    arm.add(glove);
    if (side < 0) {
      // Rolled chart, gold-banded, angled out of the fist so its end breaks
      // the silhouette on the bearing it is carried.
      for (const [radius, height, color] of [[0.075, 0.32, PALETTE.scroll], [0.081, 0.055, PALETTE.trim]]) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, height, 10),
          new THREE.MeshLambertMaterial({ color }),
        );
        roll.position.set(-0.43, 0.56, -0.08);
        roll.rotation.set(0.9, 0, -0.25);
        arm.add(roll);
      }
    }
  }
  return group;
}

/** Ground shadows are kept apart so they can be painted before the model. */
export function buildShadow(radiusX, radiusZ, color = 0x0d2226) {
  const geometry = new THREE.CircleGeometry(1, 28);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.34 }),
  );
  mesh.scale.set(radiusX, 1, radiusZ);
  return mesh;
}

export const MODELS = {
  ship: {
    label: "Wayfarer",
    build: buildShip,
    shadow: () => buildShadow(3.4, 1.45),
    camera: { position: [0, 9.4, 14.2], target: [0, 2.3, 0], fov: 32 },
    notes: "Sloop: mast amidships, boom laid off to leeward, jib to the bowsprit.",
  },
  captain: {
    label: "Captain",
    build: buildCaptain,
    shadow: () => buildShadow(0.62, 0.5),
    camera: { position: [0, 2.7, 4.6], target: [0, 1.02, 0], fov: 30 },
    notes: "On foot, matched to art/captain.rml: gold-trimmed tricorn, teal coat, cream V collar, gold belt buckle, rolled chart in one fist.",
  },
};

/** Places a model at a compass heading (0 = north = -Z). */
export function poseForHeading(object, heading) {
  object.rotation.y = (-heading * Math.PI) / 4;
  return object;
}

export { PALETTE };

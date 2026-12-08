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

/**
 * A ship hull lofted through six stations. Each station is a deck edge on both
 * sides plus a keel point, which is enough to read as a sloop from any bearing.
 */
function hull() {
  const stations = [
    { z: -4.2, w: 0.035, deck: 1.06, keel: 0.62 },
    { z: -3.0, w: 0.6, deck: 1.0, keel: 0.2 },
    { z: -1.2, w: 1.12, deck: 0.94, keel: 0.03 },
    { z: 1.0, w: 1.28, deck: 0.92, keel: 0.0 },
    { z: 2.9, w: 1.0, deck: 0.95, keel: 0.14 },
    { z: 3.6, w: 0.84, deck: 1.0, keel: 0.28 },
  ];
  const group = new THREE.Group();
  const sides = [];
  const decks = [];
  const strakes = [];
  for (let i = 0; i < stations.length - 1; i += 1) {
    const a = stations[i];
    const b = stations[i + 1];
    sides.push([v(-a.w, a.deck, a.z), v(-b.w, b.deck, b.z), v(0, b.keel, b.z), v(0, a.keel, a.z)]);
    sides.push([v(a.w, a.deck, a.z), v(0, a.keel, a.z), v(0, b.keel, b.z), v(b.w, b.deck, b.z)]);
    decks.push([v(-a.w, a.deck, a.z), v(a.w, a.deck, a.z), v(b.w, b.deck, b.z), v(-b.w, b.deck, b.z)]);
    // A lighter strake band halfway up the topsides gives the silhouette grain.
    const ya = a.keel + (a.deck - a.keel) * 0.52;
    const yb = b.keel + (b.deck - b.keel) * 0.52;
    strakes.push([v(-a.w * 0.93, ya, a.z), v(-b.w * 0.93, yb, b.z), v(-b.w * 0.93, yb + 0.1, b.z), v(-a.w * 0.93, ya + 0.1, a.z)]);
    strakes.push([v(a.w * 0.93, ya, a.z), v(a.w * 0.93, ya + 0.1, a.z), v(b.w * 0.93, yb + 0.1, b.z), v(b.w * 0.93, yb, b.z)]);
  }
  const stern = stations[stations.length - 1];
  sides.push([v(-stern.w, stern.deck, stern.z), v(0, stern.keel, stern.z), v(stern.w, stern.deck, stern.z), v(stern.w, stern.deck, stern.z)]);
  group.add(meshFromQuads(sides, PALETTE.hull));
  group.add(meshFromQuads(decks, PALETTE.deck));
  group.add(meshFromQuads(strakes, PALETTE.strake));
  // Deckhouse aft, so the quarterdeck reads at a glance.
  group.add(box(v(1.05, 0.34, 1.15), v(0, 1.13, 2.25), PALETTE.hullDark));
  group.add(box(v(1.2, 0.07, 1.3), v(0, 1.33, 2.25), PALETTE.strake));
  // Rudder.
  group.add(box(v(0.09, 0.9, 0.55), v(0, 0.55, 3.95), PALETTE.hullDark, { x: 0.06, y: 0, z: 0 }));
  return group;
}

/** A curved quadrilateral sail: luff on the mast, foot along the boom. */
function sail(luffBottom, luffTop, leechTop, leechBottom, billow) {
  const rows = 7;
  const cols = 6;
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
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      quads.push([points[r][c], points[r][c + 1], points[r + 1][c + 1], points[r + 1][c]]);
    }
  }
  return meshFromQuads(quads, PALETTE.sail, { doubleSided: true });
}

export function buildShip() {
  const group = new THREE.Group();
  group.add(hull());

  // Spars: mast amidships, bowsprit forward, boom laid off to leeward.
  const mastTop = v(0, 5.9, 0.1);
  group.add(spar(v(0, 0.95, 0.1), mastTop, 0.085));
  group.add(spar(v(0, 1.08, -3.3), v(0, 1.28, -4.9), 0.06));
  group.add(spar(v(0, 1.62, 0.12), v(0.95, 1.62, 2.95), 0.055));

  group.add(sail(v(0.03, 1.66, 0.1), v(0.03, 5.5, 0.1), v(1.5, 4.85, 1.75), v(1.15, 1.68, 2.85), 0.42));
  // Jib before the mast: a small triangle tacked to the bowsprit.
  group.add(meshFromTriangles(
    [
      [v(0.06, 1.25, -4.6), v(0.06, 4.9, 0.05), v(0.5, 1.35, 0.2)],
      [v(0.06, 1.25, -4.6), v(0.5, 1.35, 0.2), v(0.36, 3.1, -1.9)],
    ],
    PALETTE.sailShade,
    { doubleSided: true },
  ));
  // Masthead pennant.
  group.add(meshFromTriangles(
    [[v(0, 5.92, 0.1), v(0, 5.62, 0.12), v(0, 5.72, 1.0)]],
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
  const at = (radius, angle) => {
    const t = (radius - inner) / (outer - inner);
    return v(Math.cos(angle) * radius, base + fold * peak(angle) * t, Math.sin(angle) * radius);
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
  group.add(meshFromQuads(ring(inner, 0.625), PALETTE.navy, { doubleSided: true }));
  group.add(meshFromQuads(ring(0.625, outer), PALETTE.trim, { doubleSided: true }));
  return group;
}

/**
 * The captain on foot, matched to `app/art/captain.rml`: gold-trimmed tricorn,
 * teal coat with a cream V collar and gold edge, gold belt buckle, navy gloves
 * and boots, and a rolled chart in one hand. Faceless, like the artboard.
 *
 * The chart is the deliberate asymmetry: at 86 px a silhouette needs one
 * off-centre mass to say which way it faces, and the hat alone is too
 * symmetric. Built facing north (-Z) like the ship.
 */
export function buildCaptain() {
  const group = new THREE.Group();
  // Big boots under a short coat: the chibi read comes from the boot/hat mass,
  // and the coat hem has to sit above the boots or neither is legible.
  for (const side of [-1, 1]) {
    group.add(taper(0.105, 0.10, 0.22, 0.30, PALETTE.navy, 8).translateX(side * 0.155));
    // Toes turned out, as drawn: with a near-symmetric hat and coat, the boot
    // stance is one of the few cues that survives aft.
    group.add(box(v(0.25, 0.19, 0.34), v(side * 0.155, 0.095, -0.04), PALETTE.boot, { x: 0, y: -side * 0.24, z: 0 }));
    group.add(box(v(0.26, 0.045, 0.22), v(side * 0.155, 0.205, 0.0), PALETTE.navy, { x: 0, y: -side * 0.24, z: 0 }));
  }
  // Coat, then the belt and gold buckle over it. Radii are load-bearing: the
  // shirt front and belt have to sit just proud of the coat's front facet,
  // which is 0.966 x the ring radius on a twelve-sided taper.
  group.add(taper(0.30, 0.40, 0.58, 0.79, PALETTE.coat, 12));
  group.add(taper(0.388, 0.398, 0.08, 0.62, PALETTE.navy, 12));
  group.add(box(v(0.14, 0.12, 0.05), v(0, 0.62, -0.395), PALETTE.trim));
  group.add(box(v(0.075, 0.06, 0.06), v(0, 0.62, -0.40), PALETTE.ink));
  // Cream shirt front in the V of the coat, with the gold edge down both sides.
  group.add(meshFromQuads(
    [[v(-0.115, 1.05, -0.305), v(0.115, 1.05, -0.305), v(0.055, 0.70, -0.372), v(-0.055, 0.70, -0.372)]],
    PALETTE.collar,
    { doubleSided: true },
  ));
  for (const side of [-1, 1]) {
    group.add(meshFromQuads(
      [[
        v(side * 0.165, 1.05, -0.302),
        v(side * 0.118, 1.05, -0.302),
        v(side * 0.088, 0.70, -0.369),
        v(side * 0.135, 0.70, -0.369),
      ]],
      PALETTE.trim,
      { doubleSided: true },
    ));
  }
  // Shoulder yoke, then arms, gold cuffs, navy gloves. The starboard hand
  // holds the chart.
  group.add(taper(0.345, 0.30, 0.14, 1.015, PALETTE.coat, 12));
  // A standing cream collar: it is what reads from astern, where the shirt
  // front and the buckle cannot.
  group.add(taper(0.255, 0.285, 0.11, 1.07, PALETTE.collar, 10));
  for (const side of [-1, 1]) {
    const arm = taper(0.088, 0.078, 0.44, 0.85, PALETTE.coat, 8);
    arm.position.x = side * 0.325;
    arm.rotation.z = side * 0.22;
    group.add(arm);
    group.add(taper(0.095, 0.095, 0.05, 0.648, PALETTE.trim, 8).translateX(side * 0.375));
    const glove = new THREE.Mesh(
      new THREE.SphereGeometry(0.092, 9, 7),
      new THREE.MeshLambertMaterial({ color: PALETTE.navy }),
    );
    glove.position.set(side * 0.395, 0.588, 0);
    group.add(glove);
  }
  // Rolled chart, gold-banded, angled out of the fist so its end breaks the
  // silhouette on the bearing it is carried.
  const chart = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.36, 10),
    new THREE.MeshLambertMaterial({ color: PALETTE.scroll }),
  );
  chart.position.set(-0.47, 0.86, -0.04);
  chart.rotation.set(0.1, 0, -0.4);
  group.add(chart);
  const chartBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.091, 0.091, 0.06, 10),
    new THREE.MeshLambertMaterial({ color: PALETTE.trim }),
  );
  chartBand.position.set(-0.47, 0.86, -0.04);
  chartBand.rotation.set(0.1, 0, -0.4);
  group.add(chartBand);
  // Faceless head under the hat, as drawn.
  group.add(taper(0.10, 0.11, 0.10, 1.10, PALETTE.face, 8));
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 14, 11),
    new THREE.MeshLambertMaterial({ color: PALETTE.face }),
  );
  head.position.y = 1.30;
  head.scale.set(1, 0.95, 0.92);
  group.add(head);
  // Hat: crown, gold band, and the three-folded brim.
  group.add(taper(0.19, 0.29, 0.34, 1.83, PALETTE.navy, 12));
  group.add(taper(0.295, 0.302, 0.05, 1.695, PALETTE.trim, 12));
  group.add(tricorn(1.66, 0.18, 0.30, 0.70));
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
    camera: { position: [0, 2.35, 3.75], target: [0, 0.93, 0], fov: 30 },
    notes: "On foot, matched to art/captain.rml: gold-trimmed tricorn, teal coat, cream V collar, gold belt buckle, rolled chart in one fist.",
  },
};

/** Places a model at a compass heading (0 = north = -Z). */
export function poseForHeading(object, heading) {
  object.rotation.y = (-heading * Math.PI) / 4;
  return object;
}

export { PALETTE };

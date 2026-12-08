/**
 * Renders the compass reference sheet the visual agent draws from.
 *
 *   node tools/reference3d/render.mjs
 *
 * Writes to `docs/assets/reference3d/`:
 *   ship-0.png … ship-7.png        the Wayfarer at N, NE, E, SE, S, SW, W, NW
 *   captain-0.png … captain-7.png  the captain on foot at the same bearings
 *   sheet-ship.png, sheet-captain.png   contact sheets in that order
 *   manifest.json                  heading -> file, with the camera used
 *
 * The camera never moves. Only the model turns, exactly as it does in the game:
 * the screen top is north, so a heading that points north reads bow-up.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { Canvas, encodePng } from "./raster.mjs";
import { COMPASS, MODELS, poseForHeading } from "./models.mjs";

THREE.ColorManagement.enabled = false;

const root = fileURLToPath(new URL("../../", import.meta.url));
const output = resolve(root, "docs/assets/reference3d");
const FRAME_WIDTH = 640;
const FRAME_HEIGHT = 512;
const SHEET_CELL = 320;
const SHEET_CELL_H = Math.round((SHEET_CELL * FRAME_HEIGHT) / FRAME_WIDTH);
const SUPERSAMPLE = 2;
const LIGHT = new THREE.Vector3(-0.42, 1, 0.34).normalize();
const INK = [244, 238, 214];
const GOLD = [238, 200, 120];

function background(mix) {
  // A warm studio grey: dark timber, navy cloth and a pale sail all separate
  // from it, and the compass rose stays legible in the corner.
  return [
    Math.round(148 - 44 * mix),
    Math.round(140 - 41 * mix),
    Math.round(120 - 34 * mix),
  ];
}

/** Collects world-space triangles from the scene graph, with their base colour. */
function collect(scene, camera, width, height) {
  const triangles = [];
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!object.isMesh) return;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    const position = geometry.getAttribute("position");
    const color = object.material.color;
    const alpha = object.material.transparent ? object.material.opacity ?? 1 : 1;
    for (let i = 0; i < position.count; i += 3) {
      const points = [];
      let behind = false;
      for (let corner = 0; corner < 3; corner += 1) {
        const world = new THREE.Vector3()
          .fromBufferAttribute(position, i + corner)
          .applyMatrix4(object.matrixWorld);
        const view = world.clone().applyMatrix4(camera.matrixWorldInverse);
        if (view.z > -0.2) behind = true;
        const ndc = world.clone().project(camera);
        points.push({
          x: (ndc.x * 0.5 + 0.5) * width,
          y: (1 - (ndc.y * 0.5 + 0.5)) * height,
          depth: -view.z,
          world,
        });
      }
      if (behind) continue;
      const normal = new THREE.Vector3()
        .subVectors(points[1].world, points[0].world)
        .cross(new THREE.Vector3().subVectors(points[2].world, points[0].world));
      if (normal.lengthSq() < 1e-9) continue;
      normal.normalize();
      // Two-sided lambert with a generous fill light, so a sail reads pale from
      // every bearing instead of going grey on its shadow side.
      const light = 0.8 + 0.2 * Math.abs(normal.dot(LIGHT));
      triangles.push({
        points,
        color: [
          Math.min(255, Math.round(color.r * 255 * light)),
          Math.min(255, Math.round(color.g * 255 * light)),
          Math.min(255, Math.round(color.b * 255 * light)),
        ],
        alpha,
      });
    }
  });
  return triangles;
}

/** A compass rose in the corner, so every frame names its own bearing. */
function compassRose(canvas, heading) {
  const cx = canvas.width - 54;
  const cy = 54;
  const radius = 26;
  canvas.ring(cx, cy, radius, INK, 2, 0.35);
  for (let i = 0; i < 8; i += 1) {
    const angle = (-90 + i * 45) * (Math.PI / 180);
    const inner = radius - (i % 2 === 0 ? 7 : 4);
    canvas.line(
      { x: cx + Math.cos(angle) * inner, y: cy + Math.sin(angle) * inner },
      { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius },
      INK,
      i === 0 ? 2.5 : 1.2,
    );
  }
  const angle = (-90 + heading * 45) * (Math.PI / 180);
  const tip = { x: cx + Math.cos(angle) * (radius - 5), y: cy + Math.sin(angle) * (radius - 5) };
  const tail = { x: cx - Math.cos(angle) * 9, y: cy - Math.sin(angle) * 9 };
  const left = { x: cx + Math.cos(angle + Math.PI / 2) * 5, y: cy + Math.sin(angle + Math.PI / 2) * 5 };
  const right = { x: cx + Math.cos(angle - Math.PI / 2) * 5, y: cy + Math.sin(angle - Math.PI / 2) * 5 };
  canvas.triangle(tip, left, tail, GOLD, 1);
  canvas.triangle(tip, right, tail, [176, 140, 78], 1);
  canvas.disc(cx, cy, 2.6, INK, 0.9);
}

function renderFrame(spec, heading) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(spec.camera.fov, FRAME_WIDTH / FRAME_HEIGHT, 0.1, 120);
  camera.position.fromArray(spec.camera.position);
  camera.lookAt(new THREE.Vector3().fromArray(spec.camera.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

  const model = poseForHeading(spec.build(), heading);
  scene.add(model);
  scene.add(spec.shadow());

  const canvas = new Canvas(FRAME_WIDTH * SUPERSAMPLE, FRAME_HEIGHT * SUPERSAMPLE, background);
  const triangles = collect(scene, camera, canvas.width, canvas.height);
  // The ground shadow is a flat blended disc; draw it first so the depth buffer
  // never hides the model behind its own shadow.
  triangles.sort((a, b) => (b.alpha < 1 ? 1 : 0) - (a.alpha < 1 ? 1 : 0));
  for (const { points, color, alpha } of triangles) {
    canvas.triangle(points[0], points[1], points[2], color, alpha, [points[0].depth, points[1].depth, points[2].depth]);
  }
  const clean = canvas.downsample(SUPERSAMPLE);
  const frame = new Canvas(FRAME_WIDTH, FRAME_HEIGHT);
  frame.pixels = Buffer.from(clean.pixels);
  compassRose(frame, heading);
  return Buffer.from(frame.pixels);
}

mkdirSync(output, { recursive: true });
const manifest = { generatedBy: "tools/reference3d/render.mjs", frame: { width: FRAME_WIDTH, height: FRAME_HEIGHT }, models: {} };
for (const [key, spec] of Object.entries(MODELS)) {
  const entries = [];
  const sheet = new Canvas(SHEET_CELL * 4, SHEET_CELL_H * 2, () => background(0.4));
  for (let heading = 0; heading < 8; heading += 1) {
    const pixels = renderFrame(spec, heading);
    const file = `${key}-${heading}.png`;
    writeFileSync(resolve(output, file), encodePng(FRAME_WIDTH, FRAME_HEIGHT, pixels));
    const cell = new Canvas(FRAME_WIDTH, FRAME_HEIGHT);
    cell.pixels = pixels;
    sheet.copyFrom(cell, (heading % 4) * SHEET_CELL, Math.floor(heading / 4) * SHEET_CELL_H, SHEET_CELL / FRAME_WIDTH);
    entries.push({ heading, compass: COMPASS[heading], file });
    process.stdout.write(`rendered ${file}\n`);
  }
  writeFileSync(resolve(output, `sheet-${key}.png`), encodePng(sheet.width, sheet.height, sheet.pixels));
  manifest.models[key] = {
    label: spec.label,
    notes: spec.notes,
    camera: spec.camera,
    order: "N, NE, E, SE, S, SW, W, NW — row-major, north first",
    frames: entries,
  };
}
writeFileSync(resolve(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`wrote ${resolve(output, "manifest.json")}\n`);

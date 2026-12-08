// Regenerates the script-drawable twins of the captain and the ship.
//
// A component artboard that owns a default state machine draws nothing when a
// script instances it (`Artboard:instance()` then `:draw()` renders an empty
// frame), yet the Captain and the Wayfarer both carry a `defaultStateMachineId`
// for their idle breath and gentle roll. The script therefore draws plain
// copies — the same shapes, no state machine — and the medallion and the
// authored artboards keep their animation.
//
// Run after editing `art/captain.rml` or `art/wayfarer.rml`:
//
//   node --experimental-strip-types scripts/make-sprite-twins.ts
//
// `tests/sprite-twins.test.ts` fails the gates when the copies drift.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export type SpriteTwin = {
  /** The authored artboard this copy is made from. */
  source: string;
  /** The plain copy the script draws. */
  target: string;
  /** Artboard name and fresh ids, which must not collide with the original. */
  name: string;
  artboard: string;
  style: string;
  rig: string;
  /** The state machine and timeline dropped from the copy. */
  drop: string[];
  /** Free space on the editor's stage, clear of the authored artboards. */
  stage: { x: number; y: number };
  /** Every id the copy remaps, so the copy does not share nodes with the original. */
  face: Record<string, string>;
};

export const TWINS: SpriteTwin[] = [
  {
    source: "app/art/captain.rml",
    target: "app/art/captain-sprite.rml",
    name: "CaptainSprite",
    artboard: "0:18",
    style: "11:18",
    rig: "13:18",
    drop: ["13:1", "13:4"],
    stage: { x: 2600, y: 500 },
    face: { "0:15": "0:18", "11:3": "11:18", "13:10": "13:18" },
  },
  {
    source: "app/art/wayfarer.rml",
    target: "app/art/wayfarer-sprite.rml",
    name: "WayfarerSprite",
    artboard: "0:19",
    style: "11:19",
    rig: "12:19",
    drop: ["12:1", "12:4"],
    stage: { x: 2900, y: 500 },
    face: { "0:14": "0:19", "11:2": "11:19", "12:10": "12:19" },
  },
];

export function buildTwin(sourceText: string, twin: SpriteTwin): { text: string; digest: string } {
  let text = sourceText;
  for (const id of twin.drop) {
    text = text.replace(new RegExp(`<StateMachine [^>]*id="${id}".*?</StateMachine>`, "s"), "");
    text = text.replace(new RegExp(`<LinearAnimation [^>]*id="${id}".*?</LinearAnimation>`, "s"), "");
  }
  text = text.replace(/ defaultStateMachineId="[0-9]+:[0-9]+"/g, "");
  for (const [from, to] of Object.entries(twin.face)) {
    text = text.replaceAll(`id="${from}"`, `id="${to}"`);
    text = text.replaceAll(`artboardId="${from}"`, `artboardId="${to}"`);
    text = text.replaceAll(`styleId="${from}"`, `styleId="${to}"`);
  }
  text = text.replace(/(<Artboard [^>]*name=")[^"]*(")/, `$1${twin.name}$2`);
  text = text.replace(
    /(<Artboard )x="[^"]*" y="[^"]*"/,
    `$1x="${twin.stage.x}" y="${twin.stage.y}"`,
  );
  text = text.replace(
    /<ComponentAsset [^>]*name="[^"]*"/,
    `<ComponentAsset artboardId="${twin.artboard}" name="${twin.name}"`,
  );
  const digest = createHash("sha256").update(sourceText).digest("hex").slice(0, 16);
  const header =
    `<!-- Generated from ${twin.source} (sha256 ${digest}) by scripts/make-sprite-twins.ts.\n` +
    `     A component artboard with a default state machine draws nothing when a\n` +
    `     script instances it, so the script draws this plain twin instead. -->\n`;
  return { text: header + text, digest };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const twin of TWINS) {
    const source = readFileSync(resolve(root, twin.source), "utf8");
    const { text } = buildTwin(source, twin);
    writeFileSync(resolve(root, twin.target), text);
    console.log(`wrote ${twin.target} from ${twin.source}`);
  }
}

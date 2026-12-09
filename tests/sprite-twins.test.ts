import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildTwin, TWINS } from "../scripts/make-sprite-twins.ts";

// The script draws the captain and the ship from plain copies of their
// artboards: a component artboard that owns a default state machine draws
// nothing when a script instances it, so `art/captain-sprite.rml` and
// `art/wayfarer-sprite.rml` carry the same shapes with the machine stripped.
// These tests keep the copies from drifting away from the art the visual agent
// edits.

test("sprite twins match their source art", () => {
  for (const twin of TWINS) {
    const source = readFileSync(new URL(`../${twin.source}`, import.meta.url), "utf8");
    const twinText = readFileSync(new URL(`../${twin.target}`, import.meta.url), "utf8");
    const { text } = buildTwin(source, twin);
    assert.equal(
      twinText,
      text,
      `${twin.target} is stale: run node --experimental-strip-types scripts/make-sprite-twins.ts after editing ${twin.source}`,
    );
  }
});

test("sprite twins own no state machine", () => {
  for (const twin of TWINS) {
    const text = readFileSync(new URL(`../${twin.target}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /defaultStateMachineId/, `${twin.name} must not own a default state machine`);
    assert.doesNotMatch(text, /<StateMachine /, `${twin.name} must not own a state machine`);
    assert.match(
      text,
      new RegExp(`<Artboard [^>]*name="${twin.name}"[^>]*id="${twin.artboard}"`),
      `${twin.name} keeps its artboard id`,
    );
  }
});

test("the scene hands the script the twins, not the animated originals", () => {
  const scene = readFileSync(new URL("../app/scene.rml", import.meta.url), "utf8");
  assert.match(scene, /<ScriptInputArtboard name="walker" artboardId="0:18"\/>/);
  assert.match(scene, /<ScriptInputArtboard name="ship" artboardId="0:19"\/>/);
});

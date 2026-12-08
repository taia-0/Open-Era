import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Two device-only rules live here, because the headless runner gets both of
// them right and neither shows up in `mobile:check`:
//
// 1. An absolutely positioned `LayoutComponent` that is a direct child of the
//    artboard draws nothing on rive-android, whatever its insets or sizing.
//    The artboard root has no containing block for it, so it resolves to a zero
//    box and clips everything. It has to sit inside a full-bleed `Screen`
//    component instead, where absolute positioning works.
// 2. `Fit.Layout()` resizes the artboard to the surface's *pixels*, so a design
//    authored at 1280x640 renders at 57% scale on a 2244-pixel-wide phone.
//    `Fit.Contain()` keeps one point one point and letterboxes in the artboard
//    fill colour, which is the same teal as the sea.

const host = readFileSync(
  new URL("../android/app/src/main/java/com/studioveldkaap/openera/MainActivity.kt", import.meta.url),
  "utf8",
);
const scene = readFileSync(new URL("../app/scene.rml", import.meta.url), "utf8");
const world = readFileSync(new URL("../app/world.luau", import.meta.url), "utf8");

test("the Android host scales the chart with Fit.Contain", () => {
  assert.match(host, /fit = Fit\.Contain\(\)/, "the design is authored in points, so the host must scale it, not resize it");
  assert.doesNotMatch(
    host,
    /fit = Fit\.Layout\(\)/,
    "Fit.Layout makes one point one device pixel, which renders the 1280x640 HUD tiny on a phone",
  );
});

test("no layout component is pinned to the edges of the artboard itself", () => {
  const artboard = scene.slice(scene.indexOf("<Artboard "), scene.indexOf("</Artboard>"));
  const rootChildren = artboard
    .split("\n")
    .filter((line) => /^ {4}<(LayoutComponent|Node|Shape|StateMachine) /.test(line));
  assert.ok(rootChildren.length > 0, "the artboard has children");
  for (const line of rootChildren) {
    assert.doesNotMatch(
      line,
      /positionTypeValue="absolute"/,
      `an absolute layout component directly under <Artboard> draws nothing on Android: ${line.trim()}`,
    );
  }
});

test("the HUD is pinned inside the full-bleed screen component", () => {
  const screen = scene.indexOf('<LayoutComponent name="Screen"');
  const hud = scene.indexOf('<LayoutComponent name="HUD"');
  assert.ok(screen > 0, "the artboard needs a Screen component to give the HUD a containing block");
  assert.ok(hud > screen, "the HUD must nest inside Screen so its absolute insets resolve on device");
  assert.match(scene, /<LayoutComponent name="HUD"[^>]*>\n\s+<LayoutComponentStyle[^>]*positionTypeValue="absolute"/);
});

test("artboard instances are made once the inputs are live", () => {
  assert.match(
    world,
    /local function ensureArt\(self: World\)/,
    "a `late()` input is still nil inside init, so the instances have to be made on first use",
  );
  const draw = world.slice(world.indexOf("function draw(self: World,renderer: Renderer)"));
  assert.match(draw.slice(0, 200), /ensureArt\(self\)/, "draw has to call ensureArt before it paints");
});

test("the host builds the APK from the published chart, not a cached copy", () => {
  const build = readFileSync(new URL("../scripts/build-mobile.sh", import.meta.url), "utf8");
  assert.match(
    build,
    /cp app\/build\/open-era\.riv android\/app\/src\/main\/res\/raw\/open_era\.riv/,
    "build-mobile.sh must copy the freshly published chart into res/raw before Gradle runs",
  );
});

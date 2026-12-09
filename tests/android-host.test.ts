import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chartSource } from "./chart-source.ts";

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
// The chart script and its modules: a definition may live in either.
const world = chartSource();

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

// The check-in is the first native screen. It reads the server's briefing as is
// and offers the dashboard's decisions, so these hold it to the server's words.
const bridge = readFileSync(
  new URL("../android/app/src/main/java/com/studioveldkaap/openera/LocalWorldBridge.kt", import.meta.url),
  "utf8",
);
const viewModel = readFileSync(new URL("../src/dashboard/view-model.ts", import.meta.url), "utf8");

test("the check-in answers every decision kind the briefing raises", () => {
  const builder = viewModel.slice(viewModel.indexOf("function checkInBriefing("));
  const body = builder.slice(0, builder.indexOf("\n}\n"));
  const raised = [...body.matchAll(/action: "([a-z-]+)"/g)].map((match) => match[1]);
  assert.ok(raised.length >= 5, "the briefing builder raises its decisions with `action:`");
  const reader = bridge.slice(bridge.indexOf("private fun readCheckIn("));
  for (const kind of new Set(raised)) {
    assert.match(reader, new RegExp(`"${kind}" ->`), `the phone shows "${kind}" items with no way to decide them`);
  }
});

test("every check-in decision is a command the server accepts", async () => {
  const { COMMAND_TYPES, ACTION_CAPABILITIES } = await import("../src/sim/commands.ts");
  const decide = bridge.slice(bridge.indexOf("suspend fun decide("), bridge.indexOf("fun focus("));
  for (const [, type] of decide.matchAll(/put\("type", "([a-z-]+)"\)/g)) {
    assert.ok(COMMAND_TYPES.includes(type), `the server has no command type "${type}"`);
  }
  const actions = ACTION_CAPABILITIES.map((entry: { action: string }) => entry.action);
  const line = decide.split("\n").find((entry) => entry.includes('put("type", "character-action")'));
  assert.ok(line, "the bridge sends character actions from the check-in");
  for (const [, action] of line.slice(0, line.indexOf("->")).matchAll(/"([a-z-]+)"/g)) {
    assert.ok(actions.includes(action), `the server has no character action "${action}"`);
  }
});

test("the check-in opens and closes through the chart script", () => {
  // 12 opens the journal, 13 shows a named port with its card, 14 closes the journal ashore or at sea.
  assert.match(bridge, /number\("action", 12\)/);
  assert.match(bridge, /number\("action", 13\)/);
  assert.match(bridge, /number\("action", 14\)/);
  assert.match(world, /elseif action==13 then/, "the script has to bring a port the check-in names into view");
  assert.match(world, /elseif action==14 then/, "the script has to leave journal mode without leaving the shore");
  assert.match(
    world,
    /local hostJournal=self\.mode==2 and ui\.serverState\.value>0/,
    "connected, the Rive journal card must stay down under the native check-in",
  );
  assert.match(host, /bridge\.connected && bridge\.mode == 2/, "the host shows the check-in exactly when the script is in connected journal mode");
});

// The chart's ports and ships are two host-fed view-model lists. The scene
// declares the fields, the script reads them by name, and the host writes them
// by name; nothing checks those names at build time, so this does.
const chartLists = readFileSync(
  new URL("../android/app/src/main/java/com/studioveldkaap/openera/ChartLists.kt", import.meta.url),
  "utf8",
);

function viewModelFields(name: string): string[] {
  const start = scene.indexOf(`<ViewModel name="${name}"`);
  assert.ok(start > 0, `the scene declares a ${name} view model`);
  const body = scene.slice(start, scene.indexOf("</ViewModel>", start));
  return [...body.matchAll(/<ViewModelProperty\w+ name="(\w+)"/g)].map((match) => match[1]);
}

test("the chart lists agree on their field names across scene, script and host", () => {
  const written = new Set([...chartLists.matchAll(/item\.set(?:Number|Color)\("(\w+)"/g)].map((match) => match[1]));
  const declared = new Set<string>();
  for (const [model, list] of [["MapPort", "ports"], ["MapShip", "ships"]] as const) {
    assert.match(scene, new RegExp(`<ViewModelPropertyList name="${list}"`), `WorldUi has a ${list} list`);
    assert.match(chartLists, new RegExp(`create\\("${model}"\\)`), `the host makes ${model} items`);
    assert.match(chartLists, new RegExp(`appendToList\\("${list}"`), `the host appends to ${list}`);
    for (const field of viewModelFields(model)) {
      declared.add(field);
      assert.ok(written.has(field), `the host never writes ${model}.${field}`);
    }
  }
  for (const [, field] of world.matchAll(/item(?:Number|Color)\(item,'(\w+)'\)/g)) {
    assert.ok(declared.has(field), `the script reads '${field}', which neither list declares`);
  }
});

test("the host replaces the scene's preview items before it draws the server's world", () => {
  assert.match(chartLists, /removeFromListAtIndex\(list, 0\)/, "the preview ports and ships must not survive a connection");
  assert.match(chartLists, /item\.close\(\)/, "a dropped list item is a native resource and has to be closed");
});

test("the host's offline island list is the atlas, in chart order", async () => {
  const { WORLD_ATLAS } = await import("../src/world/atlas.ts");
  const bridge = readFileSync(
    new URL("../android/app/src/main/java/com/studioveldkaap/openera/LocalWorldBridge.kt", import.meta.url),
    "utf8",
  );
  const fallback = bridge.slice(bridge.indexOf("val fallbackIslands"), bridge.indexOf("val descriptions"));
  const listed = [...fallback.matchAll(/ChartedIsland\("([a-z-]+)", "([^"]+)", (true|false)/g)].map((match) => ({
    id: match[1],
    name: match[2],
    settled: match[3] === "true",
  }));
  assert.deepEqual(listed, WORLD_ATLAS.islands.map((island) => ({ id: island.id, name: island.name, settled: island.settled })));
});

test("a charted port the world has not seeded gets a card, never a passage", () => {
  const bridge = readFileSync(
    new URL("../android/app/src/main/java/com/studioveldkaap/openera/LocalWorldBridge.kt", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(bridge, /\.first \{ it\.getString\("id"\) == portId \}/, "a port missing from the world must not throw while rendering");
  assert.match(bridge, /if \(settlement\(world, target\.id\) == null\) \{[\s\S]{0,400}return@withLock/, "Travel to an unseeded port sends no order");
  assert.match(bridge, /else if \(settlement\(world, island\.id\) == null\) \{[\s\S]{0,900}"Not yet open"/, "its card says the passage is not open");
});

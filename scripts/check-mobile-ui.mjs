import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const evidence = resolve(root, "app/build/checks");
mkdirSync(evidence, { recursive: true });
function rive(args) {
  try { return execFileSync("rive", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
  catch (error) { throw new Error(`${error.stdout ?? ""}${error.stderr ?? ""}`, { cause: error }); }
}
rive(["app", "--verify"]);
const inspection = JSON.parse(rive(["inspect", "app", "--summary"]));
assert.deepEqual(inspection.problems, [], "The editable Rive project must inspect cleanly.");
// Six charted artboards, the two script-drawable sprite twins (a component
// artboard with its own default state machine draws nothing when a script
// instances it, so the captain and the fallback ship are drawn from plain
// copies), the five authored facings each for the ship and the captain, and
// one map per shore, all of which carry no state machine.
assert.equal(inspection.artboards.length, 24);
const artboardNames = inspection.artboards.map((a) => a.name);
assert.ok(artboardNames.includes("CaptainSprite") && artboardNames.includes("WayfarerSprite"), "the script draws the sprite twins");
for (const facing of ["WayfarerN", "WayfarerNE", "WayfarerE", "WayfarerSE", "WayfarerS", "CaptainN", "CaptainNE", "CaptainE", "CaptainSE", "CaptainS"]) {
  const board = inspection.artboards.find((a) => a.name === facing);
  assert.ok(board, `missing ship facing ${facing}`);
  assert.ok(!board.types.StateMachine, `${facing} must stay a plain artboard so the script can draw it`);
}
// The script draws each map x10 from shore point (0, 0), so the 1600 x 1100
// bounds are part of the coordinate contract.
for (const name of ["CrownHarborMap", "VerdantCayMap", "CinderKeyMap", "GlassportMap", "GullsRestMap", "BrinewatchMap"]) {
  const board = inspection.artboards.find((a) => a.name === name);
  assert.ok(board, `missing island map ${name}`);
  assert.ok(!board.types.StateMachine, `${name} must stay a plain artboard so the script can draw it`);
  const file = readFileSync(resolve("app/art", `${name.replace(/Map$/, "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}-map.rml`), "utf8");
  assert.match(file, new RegExp(`<Artboard [^>]*width="1600" height="1100" name="${name}"`), `${name} must stay 1600 x 1100`);
}
const semantics = resolve(evidence, "semantics.json");
rive(["app", `--semantics=${semantics}`, "--advance=1"]);
const targets = JSON.parse(readFileSync(semantics, "utf8")).roots;
// The action button keeps its place; only its copy changes with the voyage.
const actionLabels = new Set(["Travel to", "Set sail", "Go ashore", "Return to sea", "Return to chart", "Survey the shore", "No harbour", "Under sail…", "Set out", "Make port", "Make the landing"]);
const secondaryLabels = new Set(["Survey the shore", "Buy 12 provisions", "Enter the waters", "Open the chart"]);
function click(label) {
  let target = targets.find((node) => node.label === label);
  if (!target && actionLabels.has(label)) target = targets.find((node) => node.label === "Travel to");
  if (!target && secondaryLabels.has(label)) target = targets.find((node) => node.label === "Buy twelve provisions");
  assert.ok(target, `Missing touch target: ${label}`);
  const b = target.bounds;
  return `pointer click@${b.x + b.width / 2},${b.y + b.height / 2}\nadvance 1`;
}
function dump(name) { return `data-dump ${resolve(evidence, `${name}.json`)}`; }
function run(name, commands) {
  const commandFile = resolve(evidence, `${name}.commands`);
  writeFileSync(commandFile, [...commands, "quit"].join("\n"));
  const output = rive(["app", `--commands=${commandFile}`]);
  assert.doesNotMatch(output, /^err /m, `${name} commands must all be accepted`);
}
function props(name) {
  const report = JSON.parse(readFileSync(resolve(evidence, `${name}.json`), "utf8"));
  return Object.fromEntries(report.viewModel.properties.map((p) => [p.name, p.value]));
}

// The chart draws the island centres of app/atlas.luau, the module the
// emitter writes from src/world/atlas.ts; tests/atlas.test.ts keeps them in step.
const chartScript = readFileSync(resolve(root, "app/atlas.luau"), "utf8");
const islands = [...chartScript.matchAll(/\{ id="([a-z-]+)", name="[^"]*", x=(\d+), y=(\d+), w=(\d+), art=(\d+), settled=(true|false)/g)]
  .map((m) => ({ id: m[1], x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), settled: m[6] === "true" }));
assert.equal(islands.length, 14, "world.luau declares the fourteen charted islands");
const [, WORLD_W, WORLD_H] = chartScript.match(/local WORLD_W, WORLD_H = (\d+)\.0, (\d+)\.0/).map(Number);
const VIEWPORT = { width: 1280, height: 640 };
// Two wheel turns out reach the zoom limit: the whole sea, centred.
const zoomOut = ["pointer wheel@640,320:0,3000", "advance 100ms", "pointer wheel@640,320:0,3000", "advance 100ms"];
const wholeSea = { cameraX: WORLD_W / 2, cameraY: WORLD_H / 2, cameraZoom: Math.min(VIEWPORT.width / WORLD_W, VIEWPORT.height / WORLD_H) };
function onScreen(camera, point) {
  return {
    x: Math.round((point.x - camera.cameraX) * camera.cameraZoom + VIEWPORT.width / 2),
    y: Math.round((point.y - camera.cameraY) * camera.cameraZoom + VIEWPORT.height / 2),
  };
}
function island(id) {
  const found = islands.find((i) => i.id === id);
  assert.ok(found, `world.luau has ${id}`);
  return found;
}
const tapPoint = (camera, point) => {
  const at = onScreen(camera, point);
  return `pointer click@${at.x},${at.y}`;
};
const tapIsland = (camera, id) => tapPoint(camera, island(id));
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);

// 1. The chart opens wide, the tabs work, and nothing clips the first frame.
run("opening", [
  "advance 1", click("Crew"), dump("crew"), click("Journal"), dump("journal"),
  click("Chart"), "advance 1", dump("chart"), `screenshot ${resolve(evidence, "chart.png")}`,
]);
const chart = props("chart");
assert.equal(chart.viewLevel, 0);
assert.equal(chart.selectedName, "Crown Harbor");
assert.equal(props("crew").viewMode, 1);
assert.equal(props("journal").viewMode, 2);
assert.ok(chart.cameraZoom > 0 && chart.cameraZoom < 1, "the chart opens zoomed out");
assert.ok(chart.cameraX > 0 && chart.cameraX < WORLD_W);
assert.ok(chart.cameraZoom > wholeSea.cameraZoom * 1.5, "the chart opens on home waters, not the whole sea");

// 2. Tapping a shore opens its navigation card; it never sails there. "Go
//    ashore" opens the island map, where the captain walks, menus hide, and
//    the primary action returns to the exact chart camera.
const chartCamera = { cameraX: chart.cameraX, cameraY: chart.cameraY, cameraZoom: chart.cameraZoom };
run("shore", [
  "advance 1", tapIsland(chartCamera, "crown-harbor"), "advance 1",
  dump("island-preview"), click("Go ashore"), "advance 1",
  dump("island-open"), `screenshot ${resolve(evidence, "island-open.png")}`,
  "pointer drag@640,320>520,400:10", "advance 1", dump("island-panned"),
  click("Return to sea"), "advance 1", dump("island-return"),
  click("Change speed"), click("Change speed"),
  tapIsland(chartCamera, "brinewatch"), "advance 1", dump("wild-preview"),
  click("Travel to"), "advance 1", dump("wild-underway"),
  "advance 600", dump("wild-landing"),
  click("Go ashore"), "advance 1", dump("wild-open"),
  click("Return to sea"), "advance 1", dump("wild-aboard"),
  // The waters open on the island, so the middle of the screen is its shore.
  "pointer click@640,320", "advance 1", click("Open the chart"), "advance 40", dump("wild-return"),
]);
const preview = props("island-preview");
assert.equal(preview.viewLevel, 0, "tapping a shore stays on the chart");
assert.equal(preview.selectedName, "Crown Harbor");
assert.equal(preview.actionText, "Go ashore", "your own port offers the way ashore");
assert.equal(preview.panelDisplay, 0, "the navigation card is up for a preview");
const opened = props("island-open");
assert.equal(opened.viewLevel, 1);
assert.equal(opened.selectedName, "Crown Harbor");
assert.equal(opened.category, "ASHORE · LANDFALL");
assert.equal(opened.actionText, "Return to sea", "the primary action is the way back, not a dead Set sail");
assert.equal(opened.panelDisplay, 0, "landfall offers its options");
assert.ok(opened.cameraZoom > chart.cameraZoom, "an island map is closer than the chart");
const panned = props("island-panned");
assert.equal(panned.viewLevel, 1);
assert.notEqual(`${panned.cameraX},${panned.cameraY}`, `${opened.cameraX},${opened.cameraY}`, "the island map is larger than one screen");
const returned = props("island-return");
assert.equal(returned.viewLevel, 0);
assert.equal(returned.cameraX, chart.cameraX);
assert.equal(returned.cameraY, chart.cameraY);
assert.equal(returned.cameraZoom, chart.cameraZoom);
const wildPreview = props("wild-preview");
assert.equal(wildPreview.viewLevel, 0, "an unclaimed shore is a preview too");
assert.equal(wildPreview.category, "AN UNCLAIMED SHORE");
assert.equal(wildPreview.actionText, "Travel to");
const wildUnderway = props("wild-underway");
assert.equal(wildUnderway.panelDisplay, 1, "the menu goes away once the passage starts");
const wildLanding = props("wild-landing");
assert.equal(wildLanding.viewLevel, 2, "a voyage ends in the waters of the shore it made for");
assert.equal(wildLanding.regionText, "BRINEWATCH WATERS");
assert.equal(wildLanding.category, "AT THE LANDING");
assert.equal(wildLanding.actionText, "Go ashore");
const wild = props("wild-open");
assert.equal(wild.viewLevel, 1);
assert.equal(wild.selectedName, "Brinewatch");
assert.equal(wild.category, "ASHORE · LANDFALL");
assert.equal(props("wild-aboard").viewLevel, 2, "Return to sea goes back to the waters the shore was opened from");
const wildBack = props("wild-return");
assert.equal(wildBack.viewLevel, 0);
assert.equal(wildBack.cameraX, chart.cameraX, "Open the chart returns to the exact chart camera");
assert.equal(wildBack.cameraZoom, chart.cameraZoom);

// 2b. Ashore, a tap walks the captain and puts the menu away; the ship stays at
//     her anchor while shipX/shipY publish the walking captain. The island
//     camera is 2.2x the map fit, focused on the landing at (8600, 7400).
const islandCamera = { cameraX: 8600, cameraY: 7400, cameraZoom: 0.128 };
run("walk", [
  "advance 1", click("Go ashore"), "advance 1", dump("walk-start"),
  tapPoint(islandCamera, { x: 6400, y: 6400 }), "advance 180", dump("walk-end"),
]);
const walkStart = props("walk-start");
assert.equal(walkStart.viewLevel, 1);
near(walkStart.shipX, 8600, 2, "the captain lands at the landing");
near(walkStart.shipY, 7400, 2, "the captain lands at the landing");
const walkEnd = props("walk-end");
assert.equal(walkEnd.panelDisplay, 1, "the menu hides while the captain walks");
near(walkEnd.shipX, 6400, 40, "the captain walks to the tapped ground");
near(walkEnd.shipY, 6400, 40, "the captain walks to the tapped ground");
assert.equal(walkEnd.shipHeading, 7, "a walk north-west faces the captain north-west");

// 3. A far shore is previewed first; "Travel to" lays the course, the ship
//    traverses it, and landfall opens the richer arrival card. The travel speed
//    cycles to 5x for development.
run("sail", [
  "advance 1", click("Change speed"), click("Change speed"), "advance 1", dump("fast"),
  ...zoomOut, dump("whole-sea"), `screenshot ${resolve(evidence, "whole-sea.png")}`,
  tapIsland(wholeSea, "verdant-cay"), "advance 1", dump("preview"),
  click("Travel to"), "advance 1", dump("underway"),
  "advance 100", dump("on-lane"), `screenshot ${resolve(evidence, "on-lane.png")}`,
  "advance 600", dump("made-port"), `screenshot ${resolve(evidence, "made-port.png")}`,
  click("Go ashore"), "advance 1", dump("landfall"), `screenshot ${resolve(evidence, "landfall.png")}`,
  click("Return to sea"), "advance 1", dump("sail-aboard"),
  "pointer click@640,320", "advance 1", click("Open the chart"), "advance 40", dump("sail-return"),
]);
assert.equal(props("fast").speedText, "5×", "the development speed-up reaches 5x");
const whole = props("whole-sea");
near(whole.cameraZoom, wholeSea.cameraZoom, 1e-6, "two wheel turns reach the whole sea");
near(whole.cameraX, wholeSea.cameraX, 1, "the whole sea is centred");
const chartPreview = props("preview");
assert.equal(chartPreview.viewLevel, 0, "tapping a far shore does not sail there");
assert.equal(chartPreview.actionText, "Travel to");
assert.equal(chartPreview.panelDisplay, 0, "the navigation card is up");
const underway = props("underway");
assert.equal(underway.viewLevel, 2, "a passage begins live, in the home waters");
assert.equal(underway.regionText, "CROWN HARBOR WATERS");
assert.equal(underway.panelDisplay, 1, "the menu goes away while the ship is under way");
assert.equal(underway.shipHeading, 4, "the passage leaves the harbour south, by its mouth");
assert.match(underway.logText, /by the trade lanes/, "a passage between ports keeps to the lanes");
assert.equal(props("on-lane").viewLevel, 0, "the lane is sailed on the atlas");
const madePort = props("made-port");
assert.equal(madePort.viewLevel, 2, "the passage ends in the far port's waters");
assert.equal(madePort.regionText, "VERDANT CAY WATERS");
assert.equal(madePort.category, "YOUR PORT");
assert.equal(madePort.actionText, "Go ashore");
assert.match(madePort.logText, /Made port at Verdant Cay/);
const landfall = props("landfall");
assert.equal(landfall.viewLevel, 1, "landfall opens the island map");
assert.equal(landfall.selectedName, "Verdant Cay");
assert.equal(landfall.category, "ASHORE · LANDFALL");
assert.equal(landfall.actionText, "Return to sea");
assert.match(landfall.factOne, /^Anchorage/, "the arrival card reports the anchorage, not a chart guess");
assert.equal(props("sail-aboard").viewLevel, 2);
const sailReturn = props("sail-return");
assert.equal(sailReturn.viewLevel, 0);
assert.equal(sailReturn.cameraX, whole.cameraX);
assert.equal(sailReturn.cameraY, whole.cameraY);

// 4. Pressing open water sails there along a cardinal course. The published
//    ship position and heading prove the traversal and the eight-way facing.
//    The ship starts at Crown Harbor's dock (x + 0.16w, y + 0.22w).
const crown = island("crown-harbor");
const dock = { x: crown.x + crown.w * 0.16, y: crown.y + crown.w * 0.22 };
const EAST = { x: dock.x + 5700, y: dock.y };
const NORTH_EAST = { x: EAST.x + 3000, y: EAST.y - 3000 };
run("open-water", [
  "advance 1", click("Change speed"), click("Change speed"), "advance 1",
  tapPoint(chartCamera, EAST), "advance 1", dump("east-course"),
  "advance 120", dump("east-arrival"),
  tapPoint(chartCamera, NORTH_EAST), "advance 1", dump("north-east-course"),
  `screenshot ${resolve(evidence, "open-water.png")}`,
]);
const east = props("east-course");
assert.equal(east.shipHeading, 2, "a due-east tap faces the ship east");
const arrived = props("east-arrival");
near(arrived.shipX, EAST.x, 60, "the ship reaches the tapped point");
near(arrived.shipY, EAST.y, 60, "a due-east course holds its latitude");
const northEast = props("north-east-course");
assert.equal(northEast.shipHeading, 1, "a diagonal tap faces the ship north-east");

// 4b. Island waters (viewLevel 2), the second of the three map states. Your
//     own port's card opens its waters; a gate shows its lane; open water
//     takes the helm, live; zooming out hands back to the atlas and zooming in
//     hands over again; Open the chart returns to the exact chart camera.
const cameraScript = readFileSync(resolve(root, "app/chart/camera.luau"), "utf8");
const WATERS_MARGIN = Number(cameraScript.match(/local WATERS_MARGIN=([\d.]+)/)[1]);
const WATERS_INSET = Number(cameraScript.match(/local WATERS_INSET=([\d.]+)/)[1]);
const watersCamera = (isl) => ({
  cameraX: isl.x, cameraY: isl.y,
  cameraZoom: Math.min(
    VIEWPORT.width / (isl.w * 0.88 * WATERS_MARGIN * 2),
    Math.max(VIEWPORT.height / 2, VIEWPORT.height - WATERS_INSET * 2) / (isl.w * 0.64 * WATERS_MARGIN * 2),
  ),
});
const crownWaters = watersCamera(crown);
const lanePoints = [...chartScript.matchAll(/\{ name="([^"]+)", trunk=(?:true|false), from=(\d+), to=(\d+), pts=\{ ([\d., ]+) \} \}/g)]
  .map((m) => ({ name: m[1], from: Number(m[2]), to: Number(m[3]), pts: m[4].split(",").map(Number) }));
const cayPassage = lanePoints.find((lane) => lane.name === "Cay Passage");
const cayGate = { x: cayPassage.pts[0], y: cayPassage.pts[1] };
const watersSteps = [
  "advance 1", tapIsland(chartCamera, "crown-harbor"), "advance 1", dump("waters-card"),
  click("Enter the waters"), "advance 40", dump("waters-open"), `screenshot ${resolve(evidence, "waters.png")}`,
  tapPoint(crownWaters, cayGate), "advance 1", dump("waters-gate"), `screenshot ${resolve(evidence, "waters-gate.png")}`,
  tapIsland(crownWaters, "crown-harbor"), "advance 1", click("Open the chart"), "advance 40", dump("waters-chart"),
  tapIsland(chartCamera, "crown-harbor"), "advance 1", click("Enter the waters"), "advance 40",
  tapPoint(crownWaters, { x: crown.x + crown.w * 0.62, y: crown.y + crown.w * 0.1 }), "advance 1", dump("waters-helm"),
  "advance 600", dump("waters-sailed"),
  "pointer wheel@640,320:0,40", "advance 1", "pointer wheel@640,320:0,40", "advance 1", "pointer wheel@640,320:0,40", "advance 1", dump("waters-out"),
];
run("waters", watersSteps);
// Crown Harbor lies near the west edge of the sea, so the chart cannot centre
// on it: the player zooms in with the fingers over the ship.
const outOfWaters = props("waters-out");
const overShip = onScreen(outOfWaters, { x: outOfWaters.shipX, y: outOfWaters.shipY });
run("waters", [...watersSteps,
  `pointer wheel@${overShip.x},${overShip.y}:0,-200`, "advance 1", `pointer wheel@${overShip.x},${overShip.y}:0,-200`, "advance 1", dump("waters-in"),
  "pointer wheel@640,320:0,-200", "advance 1", dump("waters-in-centre"),
]);
const watersCard = props("waters-card");
assert.equal(watersCard.secondaryText, "Enter the waters", "your own port's card opens its waters");
const watersOpen = props("waters-open");
assert.equal(watersOpen.viewLevel, 2);
assert.equal(watersOpen.regionText, "CROWN HARBOR WATERS");
near(watersOpen.cameraX, crown.x, 1, "the waters open on the island");
near(watersOpen.cameraZoom, crownWaters.cameraZoom, 1e-6, "the waters open whole");
assert.ok(watersOpen.cameraZoom > chart.cameraZoom, "the waters are closer than the atlas");
assert.equal(watersOpen.actionText, "Go ashore", "from the harbour the shore is one step away");
assert.equal(watersOpen.secondaryText, "Open the chart");
const watersGate = props("waters-gate");
assert.equal(watersGate.category, "CAY PASSAGE", "a gate shows its lane");
assert.equal(watersGate.selectedName, "Verdant Cay", "and the port at its far end");
assert.equal(watersGate.actionText, "Set out");
assert.match(watersGate.factOne, /min at 1×$/, "the lane is priced on the lane clock");
const helm = props("waters-helm");
assert.equal(helm.viewLevel, 2);
assert.equal(helm.panelDisplay, 1, "taking the helm puts the menu away");
assert.match(helm.logText, /^Standing E in Crown Harbor waters/);
const sailed = props("waters-sailed");
near(sailed.shipX, crown.x + crown.w * 0.62, 80, "the ship sails live to the tapped water");
assert.equal(props("waters-out").viewLevel, 0, "zooming out of the waters hands back to the atlas");
assert.equal(props("waters-in").viewLevel, 2, "zooming in over the ship's waters hands over to them");
assert.equal(props("waters-in-centre").viewLevel, 2, "and zooming on in stays in them");
const watersChart = props("waters-chart");
assert.equal(watersChart.viewLevel, 0);
assert.equal(watersChart.cameraX, chart.cameraX, "Open the chart returns to the exact chart camera");
assert.equal(watersChart.cameraZoom, chart.cameraZoom);

// 4c. A passage arriving at a gate holds there, then her standing order
//     applies: make port. A tap on the water in the hold takes the helm.
const holdRun = ["advance 1", ...zoomOut, tapIsland(wholeSea, "verdant-cay"), "advance 1", click("Travel to")];
const samples = [];
for (let k = 0; k < 60; k += 1) samples.push("advance 30", dump(`hold-${k}`));
run("hold", [...holdRun, ...samples]);
const holding = samples.filter((line) => line.startsWith("data-dump")).map((_, k) => props(`hold-${k}`));
const firstHold = holding.findIndex((p) => /^Holding at the Cay Passage gate off Verdant Cay/.test(p.logText));
assert.ok(firstHold > 0, "the passage holds at the far gate");
assert.equal(holding[firstHold].viewLevel, 2, "the hold is in the far port's waters");
assert.equal(holding[firstHold].regionText, "VERDANT CAY WATERS");
const verdantGate = { x: cayPassage.pts.at(-2), y: cayPassage.pts.at(-1) };
near(holding[firstHold].shipX, verdantGate.x, 1, "she holds on the gate");
near(holding[firstHold].shipY, verdantGate.y, 1, "she holds on the gate");
assert.equal(holding[firstHold - 1].viewLevel, 0, "until then she was on the lane, on the atlas");
const ported = holding.findIndex((p) => /^Made port at Verdant Cay/.test(p.logText));
assert.ok(ported > firstHold, "the standing order makes port");
assert.equal(holding[ported].actionText, "Go ashore");
const verdantWaters = watersCamera(island("verdant-cay"));
run("helm", [...holdRun, `advance ${30 * (firstHold + 1) + 5}`, tapPoint(verdantWaters, { x: verdantGate.x + 2500, y: verdantGate.y - 1200 }), "advance 1", dump("helm-taken"), "advance 600", dump("helm-after")]);
assert.match(props("helm-taken").logText, /^You have the helm/, "a tap in the hold takes the helm");
assert.doesNotMatch(props("helm-after").logText, /Made port/, "and the standing order is set aside");

// 5. Live stepping hands the watch to the server, and a server landfall opens
//    the island map with the same local way back. In the connected client the
//    card's copy is the host's, so these checks cover state, not wording.
run("live", [
  "data serverState=1", "data networkRequest=0", "advance 1",
  tapIsland(chartCamera, "brinewatch"), "advance 1", dump("wild-preview"),
  tapIsland(chartCamera, "crown-harbor"), "advance 1", dump("live-preview"),
  click("Go ashore"), "advance 1", dump("live-island"),
  click("Return to sea"), "advance 1", dump("live-return"),
  "data shipTo=2", "data shipProgress=0.5", "advance 3", "data shipTo=0", "advance 1", dump("live-landfall"),
  click("Return to sea"), "advance 1", dump("live-landfall-return"),
  click("Advance one watch"), dump("live-request"),
]);
const refused = props("wild-preview");
assert.match(refused.logText, /has no harbour/, "a wild shore is previewed, not ordered");
assert.equal(refused.viewLevel, 0, "a wild shore tap stays on the chart");
assert.equal(refused.networkRequest, 0, "tapping a shore never sends a travel order");
assert.equal(props("live-preview").viewLevel, 0, "your own port is previewed first");
assert.equal(props("live-island").viewLevel, 1, "Go ashore opens the map");
assert.equal(props("live-island").panelDisplay, 0, "landfall offers its options");
assert.equal(props("live-return").viewLevel, 0);
assert.equal(props("live-landfall").viewLevel, 1, "a server landfall opens the island map");
assert.equal(props("live-landfall").selectedIsland, 2, "a server landfall selects the island it landed on");
assert.equal(props("live-landfall-return").viewLevel, 0);
assert.equal(props("live-request").networkRequest, 1, "Live stepping must request the server, not advance a parallel local simulation.");
console.log("Rive UI passed: 24 editable artboards (five facings each for the ship and the captain, six island maps), clean inspection, a 64000 x 40000 sea of fourteen islands with trade lanes, three map states (atlas, island waters, island terrain), island navigation cards, Travel to as a voyage (live out of the waters, the lane on the atlas, a hold at the far gate, make port), gates and their lanes, the helm in the waters, zoom hand-overs, landfall options, menus that hide under way, a walking captain ashore, cardinal courses, 5x development speed, eight-way facing, large island maps, exact chart return, wild shores, live landfall, and server handoff.");

# Open Era · Rive mobile client

This is the first Android visual slice of Open Era: a wide illustrated chart the player pans and zooms, selectable shores that open their own island maps, sailing, a captain/company card, a journal, surveys, and provisioning. The UI, typography, artwork, state machines, and animation are Rive. A small Kotlin/Compose shell loads the signed file and connects it to the existing TypeScript player API.

## Run on the USB phone

From the repository root, keep the isolated development world running in one terminal:

```sh
npm run mobile:world
```

In another terminal:

```sh
npm run mobile:install
```

This verifies and signs the Rive project, exports an editable `.rev`, builds the debug APK, installs it, forwards phone port 4318 to the local server, and opens Open Era. It needs Rive CLI login, Android SDK 36, Java 17 or newer, and an authorized ARM64 Android device. Gradle 9.1.0 is pinned by the checked-in wrapper. Android dependencies are pinned in `android/app/build.gradle.kts`.

`npm run mobile:build` builds without installing. `bash scripts/build-mobile.sh --install --reuse-riv` rebuilds the Kotlin shell using the checked-in signed runtime asset, without signing through Rive again.

The world is saved at `.open-era/mobile-ui.sqlite`; this command does not reset it. Other simulation saves are separate. A server restart recovers the same world. The phone uses `http://127.0.0.1:4318` through `adb reverse`, and Android permits cleartext only for that loopback address. No cloud service, public tunnel, or AI dialogue service is required.

### A phone without working WiFi

`adb reverse` is the primary route: the phone's own loopback port is carried over the USB cable, so neither the phone nor the host needs a local network. Keep the phone authorized and plugged in; rerun `adb reverse tcp:4318 tcp:4318` after a reboot or reinstall.

To exercise the phone over mobile data instead, expose the host with an HTTPS tunnel and point the installed app at it, with no rebuild:

```sh
npm run mobile:world                        # terminal 1
cloudflared tunnel --url http://127.0.0.1:4318   # terminal 2, prints an https://…trycloudflare.com URL
adb shell am start -W -n com.studioveldkaap.openera/.MainActivity -e server https://the-tunnel-url.trycloudflare.com
```

`ServerEndpoint.kt` resolves the endpoint in this order: the `server` intent extra, the last endpoint stored on the device, `BuildConfig.SERVER_ENDPOINT` (build with `-PopenEraServer=…`), then the USB loopback. A tunnel is HTTPS, so it needs no cleartext exemption. Tunnel URLs are temporary; the stored value simply falls back to loopback once it expires.

Without the server, the app has a labeled visual preview with example values. A previously connected session freezes and displays a connection-loss message when the server goes away. Simulation commands remain server validated. The preview does not become a second game engine while connected.

## Chart and island maps

The chart is one sea of 64000 × 40000 units, the Tier 1 sea: fourteen islands, nine of them ports and five wild shores that are charted but have no settlement. Eight named waters are lettered on the sea, seven shoals and three deep basins mark the water, and twelve trade lanes join the ports. A passage between two ports keeps to the lanes. The opening camera shows home waters, with the longer screen side spanning 46000 units and leaning 30% toward the middle of the sea; zooming out shows the whole sea.

- **World space** (`src/world/atlas.ts`) is the chart: island positions, coastline radii, named waters, shoals, deeps, trade lanes (`seaRoute` finds a passage over them), and per-island map metadata. `GET /api/atlas` projects the world's settlement ids onto it and reports any settlement the atlas does not place.
- **Island space** (`src/world/atlas.ts` `IslandMap`) is 16000 × 11000 units per shore: coastline, terrain, anchorages, landmarks, and sites. The 600 × 400 chart drawing is a landmark on that map, never the map itself, so a shore is somewhere to traverse rather than one screen of zoomed art. Most of an island is deliberately unsettled; a wild shore has landmarks but no town, so it can host exploration and future settlement development. Landmarks added to a shore are placed by bearing and shoreline fraction, which keeps them on land as the map grows.
- **Course** (`src/world/course.ts`) is the octilinear route across open water: a tap anywhere off the lanes becomes at most two legs (one diagonal plus one straight) and only ever uses the eight compass bearings. `pointAlongCourse` walks the route at `TRAVEL_UNITS_PER_SECOND` scaled by the development speed. `headingOf` returns the facing as an index into `N, NE, E, SE, S, SW, W, NW`.
- **Camera** (`src/world/camera.ts`) is pure: `panCamera`, focal-point `zoomCamera`, `worldToScreen`, `screenToWorld`, `clampCamera`, and `rectVisible` culling. Clamping never exposes empty void past a boundary.
- **Navigation** (`src/world/navigation.ts`) is the three-level state machine: the atlas (0), an island's terrain (1) and an island's waters (2). `openWaters` saves the chart camera and frames one island's waters (`watersCamera`: the waters with `WATERS_MARGIN` of sea, fitted between `WATERS_INSET`-deep bands at the foot and head of the screen, so the log and the bars never cover a gate). `openIsland` enters the island camera fitted to the local map. `closeIsland` goes back to the waters it was opened from, or to the chart; `closeWaters` restores the chart camera exactly, so the map never jumps on return.

`app/world.luau` mirrors this arithmetic, because Rive scripts cannot import TypeScript. Its data (islands, coastlines, landmarks, terrain, regions, shoals, deeps, lanes and routes) lives in the generated module `app/atlas.luau`, which `world.luau` loads with `require('atlas')`. Regenerate it with `node --experimental-strip-types scripts/emit-chart-tables.ts --write`; never edit it by hand. Its `ScriptAsset` is declared above `world` in `scene.rml` with `isModule="true"`, which `require` needs at run time. The split also keeps `world.luau` within the Luau type checker's budget, which gives each module its own. `tests/atlas.test.ts`, `tests/camera.test.ts`, and `tests/course.test.ts` pin the TypeScript reference and prove the Rive copy agrees; `tests/atlas.test.ts` fails if the module differs by a byte from what the emitter writes.

Gestures on the device:

- Drag with one finger to pan. The drag is divided by zoom, so the sea stays under the finger at every zoom level.
- Pinch with two fingers to zoom around the midpoint between them.
- Double-tap to zoom in on that point.
- Mouse wheel or trackpad scroll (and the desktop preview) to zoom around the pointer.
- **Tap anywhere on the chart** to lay a course: open water sails the ship to that point; a shore sails to its anchorage and opens the island map on arrival. Tapping the shore the ship is already lying at opens its map immediately. The plotted course is drawn as route dots with a destination ring, and the ship traverses it at 900 world units per second.
- **Change speed** cycles 1× → 2× → 5×. The 5× stop is the development traverse speed; it also speeds the world clock.
- **On an island map**, tap a landmark to read it (`landmark name · kind`). Drag or pinch to explore; the map is several screens across. **Return to chart** (the primary card button, or the Chart tab) restores the exact chart camera. `shipHeading` publishes the facing so the art can swap sprites.

A press that starts under the header, the bottom bar, or the port card is treated as UI and does not pan, zoom, or steer the water behind it.

Wild shores are honest about what they are. In the preview a wild shore can be sailed to and walked, and its card reads `UNCLAIMED SHORE`. In the connected client an order for a wild shore is refused with a log line instead of sending a command the server would reject; `LocalWorldBridge` repeats that refusal defensively. In connected play, tapping open water lays a local course for the preview ship until the next authoritative server position; passage between ports remains a server order.

## Edit the visuals

```sh
npm run rive
npm run mobile:check
```

`rive app` opens the live Rive preview. Edit the `.rml` sources directly; preserve their IDs. `app/build/open-era.rev` opens in the Rive Editor, and `app/build/open-era.riv` is the signed runtime export. Publishing here writes a local file; this project has not been pushed to a Rive account file or published as a website.

- `scene.rml`: the main `OpenEra` artboard, native Rive layouts, text, semantic button labels, listeners, and the `WorldUi` view model, including the camera and view-level readouts.
- `world.luau` and its modules in `chart/`: both coordinate spaces, the clamped camera, drag/pinch/double-tap/scroll gestures, chart composition, island composition, sparse waves, selection halos, curved sea routes, wakes, ship movement, and the offline visual-preview interactions. UI panels and their text remain editable RML.
  - `world.luau` is the protocol script: its state, `init`, `advance`, `draw`, the pointer hooks, the card (`refresh`), voyages and taps.
  - `chart/` holds what it draws and computes with: `types` (the `World` state and shared types), `geometry`, `sea` (docks, lanes, waters, passages, the coastline and harbours), `camera`, `voyage`, `art`, and the drawing for each map state (`draw_sea`, `draw_waters`, `draw_shore`).
  - A module never requires `world`, and each is declared in `scene.rml` above the scripts that require it. `tests/atlas.test.ts` checks that order, because a require that cannot resolve fails only at run time.
  - **Art slots.** Chart art and island maps come in through numbered script inputs in atlas order: `chart1`–`chart14` (a 600 × 400 chart artboard) and `map1`–`map14` (a 1600 × 1100 island map). An empty slot draws the silhouette or the procedural shore. Adding art for an island means filling its slot in `scene.rml`, nothing else.
- `art/crown-harbor.rml`: snowy fortified port.
- `art/verdant-cay.rml`: green island and terracotta harbor; also reused for the distant Glassport marker.
- `art/cinder-key.rml`: volcanic island and timber landing.
- `art/wayfarer.rml`: sloop component, `Fair wind` state machine, and the editable `Gentle roll` timeline.
- `art/wayfarer-{n,ne,e,se,s}.rml`: the five ship facings the script draws (`WayfarerN` … `WayfarerS`), plain artboards traced from `tools/reference3d/toon.mjs`; W, SW and NW are mirrors. `art/wayfarer.rml` and its twin are now the fallback only.
- `art/captain.rml`: faceless captain component, `At ease` state machine, and `Quiet breath` timeline. The face is a solid navy silhouette.
- `art/captain-{n,ne,e,se,s}.rml`: the five captain facings the script draws ashore (`CaptainN` … `CaptainS`), traced part by part with `toon.mjs --subject=captain --rig`, feet on `(120, 250)`; W, SW and NW are mirrors. Each is rigged with four limb bones and has two exported timelines, `Walk` and `Idle`, and no state machine. `art/captain-sprite.rml` is now the fallback only.
- `art/<island-id>-map.rml`: the six island maps (`CrownHarborMap` … `BrinewatchMap`, `0:30`–`0:35`, 1600 × 1100), drawn by the script at ×10 over the 16000 × 11000 shore. They are generated from the atlas by `tools/islandmap/map.mjs`, drawn with kit pieces cut from the chart art (`tools/islandmap/kit.mjs`), and imported once with `rive svg`.

The authored landscape artboard is 1280 × 640, fitted with `Contain` on Android. It was reviewed on the USB Pixel 8 Pro. Portrait layouts and broad device adaptation remain future work. SVG originals are kept beside every generated artwork source so conversion can be repeated without generating art again. Font sources and SIL Open Font Licenses are in `fonts/`; the shipped Nunito is a static weight-600 instance of its variable source.

## Integration contract

The shell uses Rive Android 11.17.0's Compose worker API. `LocalWorldBridge.kt` reads `GET /api/state`, submits `POST /api/commands`, and advances with `POST /api/advance`. It reads the existing player-safe projection rather than the raw world. Foreign garrisons stay estimated or unknown, and the panel dates their source. The top gold figure is the commander's purse; travel and purchases explicitly spend from that purse.

`WorldUi` is the boundary:

- Display strings (`goldText`, `suppliesText`, `conditionText`, the card fields, `logText`, and `clockText`) are set from projected server state.
- `serverState`: 0 = visual preview, 1 = live world, 2 = disconnected with the last snapshot retained.
- `serverTick`, `shipFrom`, `shipTo`, and `shipProgress` drive the chart. Indexes are 1-based positions in `GET /api/atlas` island order (1 Crown Harbor, 2 Verdant Cay, 3 Cinder Key, 4 Glassport, 5 Gull's Rest, 6 Brinewatch); `shipTo = 0` means docked. The bridge loads the atlas first and falls back to a matching local list offline.
- `viewLevel` is 0 on the chart, 1 on an island map, and 2 in an island's waters. The chart and the waters share world units. `cameraX`, `cameraY`, and `cameraZoom` publish the camera in the active level's units for diagnostics and automated checks; the script owns panning, so the UI must not write them. The Android host tints its letterbox to the waters veil while `viewLevel` is 2.
- **Island waters (offline preview only, for now).** "Enter the waters" on your own port's card, or zooming in over the ship's waters, opens them; zooming out past `WATERS_EXIT` of their fit, or "Open the chart", goes back to the exact chart camera. In the waters a gate buoy shows its lane ("Set out"), a tap on open water takes the helm on the live clock, and the island's card offers Go ashore / Make port. "Travel to" is now a voyage of stages: live out of the home waters, the lane on the atlas (a tap there is refused: nothing interrupts a lane), a hold at the far gate (`HOLD_SECONDS`, during which a tap takes the helm), then the standing order: make port. Both preview clocks run at 1500 units a second times the dev speed, not the design's 10 and 200, so a voyage can be watched. Connected to a world server, the waters view is not offered yet: step 4 of [three map states](../docs/design/three-map-states.md) puts it on the server.
- `shipX`, `shipY`, and `shipHeading` publish the ship's position and its 0–7 facing (`0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW`). These are read-only outputs for diagnostics and for the visual agent's eight directional ship sprites.
- `selectedIsland` and `viewMode` select card content. Modes are chart = 0, crew = 1, journal = 2. Tapping a shore sets `selectedIsland`; arriving opens `viewLevel = 1`. While connected the host owns the selection: `LocalWorldBridge` snaps it to the party's real `locationId` when a passage ends or the party moves, and `app/world.luau` adopts the published value each frame, so a local open-water tap never stomps the live card. Ashore, the primary action is `Return to chart` and is handled locally by the script, so it works with or without a server. From the chart, tapping the shore you are anchored at opens its map; the primary button sends the quote-backed order instead.
- `networkRequest`: 1 advances one watch; 100 + island index orders travel to that shore, or a survey when already there; 200 + island index buys twelve provisions at the current port. The host resets this field only after the request finishes, preventing duplicate requests while busy. A wild shore never produces one of these.
- `pauseRequest` stops accelerated time for landfall, rejected orders, disconnection, and server attention/battle pauses. The current slice does not expose battle commitment controls.
- `secondaryDisplay` and `secondaryText` show a provisioning action only where a current market quote permits twelve units. Its label includes the quoted cost.

Rive scripts acquire the root model through `context:viewModel()` after it is bound. A `ScriptInputViewModelProperty` path naming only the root view model prevents initialization on CLI 1.11.0; use a real nested property path when adding script inputs. On the current Android/Kotlin combination, construct `ViewModelInstanceSource.Default(ViewModelSource.Named("WorldUi"))` directly: the inline `.defaultInstance()` convenience call compiled but failed at runtime.

## Verification and remaining screens

`npm run mobile:check` compiles, inspects, finds actual button bounds, and drives five pointer-command batches: opening chart and tabs; opening the home island map, panning it, and returning to the exact chart camera; sailing to a far shore at 5× and landing; pressing open water and checking the published ship position and eight-way heading; and the connected-client boundaries (wild-shore refusal, port tap opening the map, server landfall opening the map, and a server watch request). It reads island centres from `app/atlas.luau` and converts them to screen space through the published camera. Captures and data dumps are in `app/build/checks` (`chart.png`, `island-open.png`, `underway.png`, `landfall.png`, `open-water.png`). Native device tests additionally exercise the actual player API and SQLite save; the [verification record](../docs/assets/mobile/verification.json) separates the last phone playtest from the current headless captures (`docs/assets/mobile/checks`). `npm run check` runs TypeScript checking and the full test suite.

This is a connected visual slice. Full communications, detailed party management, settlement management, combat phase reports, account authentication, release signing, and a complete onboarding flow remain outside this slice. Extend the existing server projection and the `WorldUi` contract for those screens; keep game rules in `src/sim`.

## Hand-off to the visual agent

**[`HANDOFF.md`](HANDOFF.md) is the briefing for the visual agent and the managing agent.** It carries the exact artboard sizes, coordinate contract, per-island site coordinates, the delivery order, the verification gates, and the traps that have already cost time. Read it before authoring anything. The summary below is the short version.

The interface, layout, copy, and mechanics are in place. What remains is art, and the script already exposes the hooks it needs.

**Eight-direction ship.** `world.luau` draws `WayfarerN`, `WayfarerNE`, `WayfarerE`, `WayfarerSE` or `WayfarerS` for `shipHeading` 0–4 and the E/SE/NE art mirrored for 6/5/7 (`0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW`), anchored on the waterline point `(120, 178)` at every scale, with the wake rotated astern. Ashore the anchored hull keeps the bearing it arrived on. To restyle the facings, change `tools/reference3d/models.mjs` or `toon.mjs`, run `node tools/reference3d/toon.mjs`, and re-import the SVGs with `rive svg` (see `art/provenance.json`). Sizes that must not change are in [`HANDOFF.md`](HANDOFF.md).

**Eight-direction captain.** Ashore `shipHeading` follows the captain, and `drawWalker` picks `CaptainN` … `CaptainS` the same way, mirroring E/SE/NE for W/SW/NW about the feet point `(120, 250)`. Each facing walks: `poseWalker` (`chart/art.luau`) sets its `Walk` timeline by stride while he walks, finishes the step when he stops, and hands over to `Idle` on the rest pose. Edit the walk in the `.rml` or the Editor. `node tools/reference3d/toon.mjs --subject=captain --rig` prints the joints and keys a facing was rigged from; re-importing with `rive svg` drops the bones and timelines (see `art/provenance.json`).

**Island-map art.** Each island map is 16000 × 11000 units, drawn from its authored `*Map` artboard at ×10 from shore `(0, 0)`. The procedural coastline, terrain, town and markers remain as the fallback when a map input is missing. The maps are generated: the layout comes from the atlas, and the towns, forests, peaks, trees, rocks, towers and docks are hand-drawn pieces cut from the Quiver chart art by `tools/islandmap/kit.mjs` (`docs/assets/islandmap/kit-sheet.svg`). `node tools/islandmap/map.mjs --island=<id>` reads `src/world/atlas.ts` (`coast`, `terrain`, `sites`, `anchorage`, `landing`) and writes `docs/assets/islandmap/<island-id>-map.svg`. It also prints the harbour table that `app/chart/sea.luau` keeps for the walking rule. Re-import a changed map with `rive svg` and keep its artboard id, stage position, styleId and `ComponentAsset` (see `art/provenance.json`). On an authored map the captain and the anchored ship scale with the zoom, and the landmark dots give way to the drawn sites. Previews are in `docs/assets/islandmap`; phone captures are `docs/assets/mobile/phone-map-*.png`.

**Chart islands.** The chart still uses the original 600 × 400 island art drawn at `island.width` world units, which is now 4800–8200 units wide. Bigger authored chart art can replace or supplement that; the hit shape (`islandHitRadius`) is tied to `island.width`, so keep the two in step.

## Rive CLI findings

Rive CLI 1.11.0 was used on 2026-11-28. Its useful strengths here were text-based editable RML, reusable component artboards, native layouts and data binding, Luau for computed chart movement, timeline animation, headless rendering, simulated pointer input, inspection, and local signed exports. Quiver's vector generation supplied the illustrated shapes rather than raster backdrops.

The installed CLI's `rive build app --android` signs the file but then requires an internal Rive checkout through `RIVE_ROOT`. The ordinary Android runtime host avoids that packaging limitation. See the official [CLI overview](https://rive.app/docs/cli/overview), [agent workflow](https://rive.app/agents), and [Android runtime guide](https://rive.app/docs/runtimes/android/android).

Artwork was generated by Quiver (`rive illustrate`, model `arrow-2`) using agent credits from **Studio VeldKaap (1100338)**. Five requests produced the included assets. One earlier Verdant Cay request returned HTTP 504 and may also have been charged; its request ID was `8b602db4-3114-4d1d-ae13-949e7ec0d0e5`. Do not regenerate existing assets merely to edit them. UI panels, compass marks, selection rings, waves, route dots, wakes, and the launcher icon were drawn by hand or computed from simple geometry. Art briefs and generation records are in `art/provenance.json`.

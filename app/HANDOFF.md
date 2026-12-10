# Handoff: visual agent and managing agent

**Date:** 2026-12-08 · **Branch:** `feature/world-atlas-island-maps` · **Tree:** uncommitted working changes
**Verified:** `npm test` 741/741, `tsc --noEmit` clean, `npm run mobile:check` all batches green, APK installed and played on a USB Pixel 8 Pro.

This document has two audiences. Read only your part.

- **[Part A — Visual agent](#part-a--visual-agent)** owns Rive art. Everything it needs to author against is here.
- **[Part B — Managing agent](#part-b--managing-agent)** owns scope, sequencing, and gates. Read that first if you are deciding what happens next.

The companion references are [`app/README.md`](README.md) (integration contract and settled behavior), [`src/world/atlas.ts`](../src/world/atlas.ts) (geography data), and [`docs/design/ui-art-direction.md`](../docs/design/ui-art-direction.md) (style brief).

---

## Where the work stands

The interaction backbone is built. Nothing in this list is a placeholder for future coding, except where marked.

| Area | State |
| --- | --- |
| World chart | The Tier 1 sea: 64000 × 40000 world units, fourteen islands 4000–8200 wide (nine ports, five wild), eight named waters lettered on the sea, seven shoals, three deep basins, twelve trade lanes (five trunks), pan/zoom/double-tap, clamped to bounds. The chart opens on home waters: the longer screen side spans 46000 units, leaning 30% toward the middle of the sea. Zoomed out, the whole sea fits |
| Course routing | Port to port keeps to the trade lanes (`routes` in the atlas block names each passage's lanes, every lane a Catmull-Rom curve through its waypoints). Tap open water → octilinear course (at most two legs, only the eight compass bearings). Both are drawn as route dots plus a destination ring, sailed at 1500 units/s. Other captains and the server's passage ride the same lanes |
| Speed | `Change speed` cycles 1× → 2× → 5× (5× is the development traverse speed) |
| Ship facing | `WorldUi.shipHeading` publishes 0–7 (`0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW`); the script draws `WayfarerN/NE/E/SE/S` (`0:20`–`0:24`) for 0–4 and mirrors E, SE, NE for W, SW, NW; the wake turns with the bearing; the anchored hull ashore keeps its arrival bearing (`anchorHeading`) |
| Card states | Three states, driven by `panelDisplay` (`10:168`): `0` = card visible, `1` = card hidden. Tapping an island opens the **preview** card and never starts a passage; pressing `Travel to` starts it and hides the card; arriving opens the **landfall** card with anchorage, landmark count and `Return to sea` |
| Ashore on foot | On a shore map the ship is drawn anchored at the atlas anchorage and the captain walks the island at `900` units/s over a soft ground shadow; the script draws `CaptainN/NE/E/SE/S` (`0:25`–`0:29`) for `shipHeading` 0–4 and mirrors E, SE, NE for W, SW, NW, falling back to `CaptainSprite` (`0:18`) if a facing input is missing. Each facing is rigged (four limb bones) and walks on its own `Walk` timeline and breathes on `Idle`, which `poseWalker` in `app/chart/art.luau` drives; the chart still draws the ship |
| 3D references | `tools/reference3d` builds the sloop and the captain as procedural Three.js meshes and renders all eight bearings; open `docs/assets/reference3d/sheet-ship.png` and `sheet-captain.png` before drawing facings |
| Island maps | 16000 × 11000 units of real map per shore, drawn from the authored `*Map` artboards (`0:30`–`0:35`, slots `map1`–`map6` of `map1`–`map14`) at ×10, with the procedural coast/terrain/town/sites as the fallback when an input is missing; named landmarks, a harbour the captain cannot walk into, `Return to chart` restores the exact chart camera |
| Live client | Server travel, stepping, surveys, provisioning, crew/journal readouts, disconnect handling, and `Return to chart` after a server landfall |
| Sprite twins | `CaptainSprite` (`0:18`) and `WayfarerSprite` (`0:19`) are the plain copies the script draws, because a component artboard with a default state machine renders nothing under `Artboard:draw`; `scripts/make-sprite-twins.ts` regenerates them |
| Tests | `tests/atlas.test.ts`, `tests/camera.test.ts`, `tests/course.test.ts` pin the geography, camera, and routing math and prove `app/world.luau` agrees with the TypeScript; `tests/sprite-twins.test.ts` keeps the sprite twins in step with their art; `tests/android-host.test.ts` pins the `Fit.Contain` and the nested HUD the device needs |

What is not built: landmark **actions** (a landmark reads today, it does nothing), distinct Glassport chart art, portrait layout, release signing. The island maps render at ~70 fps on the Pixel 8 Pro against 120 on the chart (see §2, "Open").

---

# Part A — Visual agent

You are expected to work from [`app/AGENTS.md`](AGENTS.md): `rive schema` / `rive docs` over memory, edit `.rml` by hand, verify after every edit, and never write a script that generates RML. Illustrated art should come from `rive illustrate` (Quiver, agent credits from Studio VeldKaap 1100338 — say so in provenance and to the user). Bars, rings, dividers, and icons you draw yourself.

**Do not edit** `app/world.luau`, `app/chart/*.luau`, `app/atlas.luau`, `src/world/*`, `scripts/emit-chart-tables.ts`, `scripts/check-mobile-ui.mjs`, or the Android sources. Those are coding-agent territory. If an art decision needs a coordinate, a scale, an offset, a new `WorldUi` property, or a new script input, ask and the coding agent changes it. An art edit that silently moves a landmark off its atlas point will break taps and tests.

New artboards that the script must draw (the six island maps, any extra ship facings) must be **components** (`isComponent="true"`) so the script can instance them; the coding agent declares the matching `ScriptInputArtboard` in `scene.rml`.

## The five deliverables, in priority order

### 1. Eight ship facings (highest value, smallest scope) — done 2026-12-07

**Built.** Five plain component artboards, `WayfarerN` `0:20`, `WayfarerNE` `0:21`, `WayfarerE` `0:22`, `WayfarerSE` `0:23`, `WayfarerS` `0:24` (240 × 280, waterline amidships on `(120, 178)`, no state machine), in `art/wayfarer-{n,ne,e,se,s}.rml`. `world.luau` picks one per `shipHeading` in `drawHull` and mirrors E/SE/NE for W/SW/NW, so the mirror pairs are one hull by construction. Structure (2) was chosen over (1) because a state machine on a script-drawn artboard renders blank (see "The sprite twins"); a single artboard with a keyed timeline would also work if one-artboard is ever preferred. The art is a toon render of the Three.js sloop (`tools/reference3d/toon.mjs`: same model, Wayfarer palette, orthographic 42° camera, navy ink), traced locally to SVG and converted once with `rive svg`. The model's hull gained topsides, bulwarks, a rail and a wale so it reads from above, and the reference sheets were re-rendered from it. Evidence: `docs/assets/reference3d/toon/rive-facings.png` (all five at 1× plus all eight at 86 px, rendered by Rive), `docs/assets/mobile/phone-facing-*.png`, `rive app --verify` clean. The old `Wayfarer`/`WayfarerSprite` stay as the fallback when a facing input is missing.

Open on the ship: bow spray. The oversized 1.8× ashore scale was settled with the island maps: on an authored map the anchored ship is sized to her harbour basin and rides bow-out (§2, "Token scale").

The original brief follows.


Today `art/wayfarer.rml` is one sloop and the script draws a bearing marker line where a facing should be.

**Start from the 3D reference, not from the current sail.** The sail is the thing image generation and hand-vectorising both get wrong: it should read as a curved surface bellying to leeward, hanging off a mast whose foot sits on the boom, not as a flat triangle. [`docs/assets/reference3d/sheet-ship.png`](../docs/assets/reference3d/sheet-ship.png) is a contact sheet of one sloop photographed at all eight bearings (N, NE, E, SE, S, SW, W, NW, reading left to right, top row then bottom), and [`sheet-captain.png`](../docs/assets/reference3d/sheet-captain.png) does the same for the captain on foot. Individual frames are in the same folder as `ship-0.png` … `ship-7.png` and `captain-0.png` … `captain-7.png`, at 640 × 512 on a neutral backdrop.

Those frames are generated, not drawn: `node tools/reference3d/render.mjs` rebuilds them from `tools/reference3d/models.mjs`, which is where the hull, mast, boom, bowsprit and billow are parameterised. If the reference is wrong, change the numbers and re-render — do not trace around a wrong frame. To orbit the models and read a bearing at your own angle, serve the repo (`python3 -m http.server`) and open [`tools/reference3d/viewer.html`](../tools/reference3d/viewer.html): drag to orbit, `1`/`2` for ship and captain, `←`/`→` to step bearings, `space` to spin. North is always up the screen in both the sheets and the viewer, matching `WorldUi.shipHeading`.

- **Artboard:** keep `Wayfarer`, `isComponent="true"`, **240 × 280**, transparent background, hull centred on `(120, 140)`, **bow pointing north (up)** at facing 0.
- The script draws it at `scale 0.36` on the chart (≈86 × 101 px) and `scale 1.8` ashore (≈432 × 504 px), anchored on artboard point `(120, 178)` — the waterline amidships, the same anchor at both scales, so a shore render is just a bigger chart render. Those offsets assume the 240 × 280 bounds, so the hull must stay centred and the bound size must not change. If you must resize, hand the new bounds back and the offsets get updated.
- **The script draws `WayfarerSprite`, not `Wayfarer`** (see “The sprite twins” below). Edit the shapes in `Wayfarer` and the twin is regenerated from it; do not hand-edit `art/wayfarer-sprite.rml`.
- The bow must be distinguishable at 86 px wide. Readability of direction beats detail.
- Two acceptable structures, in order of preference:
  1. **One artboard, eight states.** A number input on the artboard's state machine (`facing`, 0–7) drives eight keyed states. The coding agent then binds it to `WorldUi.shipHeading` (property id `10:165`). A gentle idle roll may continue across states.
  2. **Eight top-level artboards** named `WayfarerN`, `WayfarerNE`, … `WayfarerNW`. The coding agent adds eight `ScriptInputArtboard` declarations and picks one per frame. Only use this if (1) fights the tooling.
- Facings must be **mirror-consistent**: NE and NW should be mirrored hulls, not two separately-drawn ships.
- Keep the current `Fair wind` gentle-roll feel; the script advances the artboard every frame.
- Wake foam is drawn by the script and follows the hull. You do not need to draw a wake, but a small bow spray that suits all eight bearings is welcome.

Acceptance: a screenshot showing all eight facings in a row at 86 px, plus one in-scene capture while under way, plus `rive app --verify` clean.

#### The captain (`0:15`, `Captain`) — facings done 2026-12-07

**Built.** Five plain component artboards, `CaptainN` `0:25`, `CaptainNE` `0:26`, `CaptainE` `0:27`, `CaptainSE` `0:28`, `CaptainS` `0:29` (240 × 280, **feet on `(120, 250)`**, no state machine), in `art/captain-{n,ne,e,se,s}.rml`. `drawWalker` picks one per `shipHeading` and mirrors E/SE/NE for W/SW/NW, exactly as `drawHull` does for the ship; the gold heading tick is gone. Same pipeline as the ship: `node tools/reference3d/toon.mjs --subject=captain` renders `buildCaptain` with an orthographic 30° camera in the `captain.svg` palette, traces it locally and the SVGs were converted once with `rive svg`. The head stays one flat navy fill, so the captain is faceless from every side. The model's tricorn gained folded corners and a lower crown so it reads as a tricorn rather than a platter, and the sleeves carry their own ink line so the E/W profile reads as a side view rather than a back view. Evidence: `docs/assets/reference3d/toon/rive-captain-facings.png` (all five at 1× plus all eight at scene size, rendered by Rive), `docs/assets/mobile/phone-captain-{s,e,w,nw}.png`, `rive app --verify` clean. No credits were spent.

**Rigged 2026-12-09.** The captain has limbs and bones, and walks. `buildCaptain` is now five parts: body (coat, head and hat), two legs and two arms, each hanging from a joint in `CAPTAIN_JOINTS`. The coat stops at mid-thigh so cream breeches show between coat and boots, and the brim is smaller, so the legs and arms carry the figure. `node tools/reference3d/toon.mjs --subject=captain --rig` traces each part on its own into `captain-rig-<dir>.svg`, with each limb's group on its joint. It also renders the 3D walk the rig imitates (`captain-walk-<dir>.png`) and prints each facing's joints, bone lengths and Walk keys. In each `art/captain-*.rml` the limbs are `RootBone`s (`HipL`, `HipR`, `ShoulderL`, `ShoulderR`) with the part counter-rotated inside, under a `Torso` node; `Body` holds the coat, head and hat.
- **Two exported timelines, no state machine.** `Walk` is 60 frames, one stride: frame 0 is the left leg's full stride forward, 30 the right's, 15 and 45 the rest pose, and the body dips 3.42 at full stride. `Idle` is a 120-frame breath. Both key the same properties, so whichever was set last decides the whole pose. Ids: N `15:*`, NE `16:*`, E `17:*`, SE `18:*`, S `19:*`; `provenance.json` lists them.
- **The script drives them.** `poseWalker` runs `Walk` at 2.2 strides a second while the captain walks (`setTimePercentage`). When he stops it finishes the step to the next rest frame and hands over to `Idle`, which starts from that same pose. The cadence is set by eye: he crosses an island faster than legs his size could carry him, so the feet slide a little. The fallback `CaptainSprite` still bobs.
- **Editing the walk.** Change the keys in the `.rml` (or in the Editor). Re-importing a facing with `rive svg` drops its bones and timelines, so the art is best edited in place; `provenance.json` says what to keep if it must be re-imported.
- **Evidence.** `docs/assets/reference3d/toon/rive-captain-walk.png` is eight frames of each facing's `Walk` over one stride, and `rive-captain-facings.png` the five at rest plus all eight at scene size, both rendered by Rive. `rive app --verify` is clean, 749 tests pass, and `npm run mobile:check` passes. Headless, the captain walks east from Crown Harbor's landing, stops with his feet together and breathes. **Checked on the Pixel 8 Pro**, connected: ashore at Crown Harbor he idles, turns, walks with his legs alternating, and stops with his feet together (`docs/assets/mobile/phone-captain-walk.png`, twenty frames of a screen recording at 10 a second; `phone-captain-ashore.png` is the landfall).

The feet anchor moved from `268` to `250` for the facing art only: at `268` the toes set the bottom margin and the figure came out too small for its frame. `Captain`/`CaptainSprite` keep `268` and remain the fallback. The original brief follows; read `250` wherever it says `268` for the facing artboards.

The captain on foot is the same contract with a person instead of a hull:

- Keep **240 × 280**, `isComponent="true"`, transparent background, **feet at `y ≈ 268`**, body centred on `x = 120`. The script puts the feet on the walk point at `at.x − 120 × scale, at.y − 268 × scale`, so a sprite with different bounds will float or sink.
- Drawn at `scale 0.75` ashore (≈180 × 210 px) on the procedural shore. That is deliberately larger than life: one design-pixel at the opening shore zoom is ≈8 world units, and at `0.26` the captain was 12 px tall and invisible. On an authored island map the scale follows the zoom instead (§2, "Token scale").
- Facings: built as five artboards plus mirroring (above). Before they existed the script drew one artboard plus a gold heading tick.
- The walking bob (`|sin(elapsed × 7)| × 2.5` px) is applied by the script, so keep the art's feet at the bottom of the bounds rather than baking a bounce into the artboard.
- The art that ships today (`app/art/captain.svg`, the tricorn, teal coat, cream collar, gold buckle and rolled chart) is the source of truth for the look; the 3D reference in `docs/assets/reference3d/captain-*.png` matches its palette fill for fill.
- **The script draws `CaptainSprite`, not `Captain`** (see “The sprite twins” below). Edit the shapes in `Captain` and the twin is regenerated from it; do not hand-edit `art/captain-sprite.rml`.
- The script lays a soft dark pool (`shadowPaint`, 34 × 13 px ellipse) under the feet so a dark sprite reads as standing on the ground. Keep the art's own contact shadow light or skip it, and keep the feet empty — the pool is drawn behind the sprite.

#### The sprite twins

**A component artboard that owns a default state machine draws nothing when a script instances it.** `Artboard:instance()` returns a live instance with the right bounds and nodes, but `:draw(renderer)` renders an empty frame, and `addToPath` adds no geometry. This cost hours to find, because everything about the instance looks healthy.

The captain and the ship both need their state machine for the medallion and for idle motion, so the fix is to keep two copies:

- `art/captain.rml` — `Captain` (`0:15`), the authored art with the `At ease` machine. The header medallion nests this one.
- `art/captain-sprite.rml` — `CaptainSprite` (`0:18`), the same shapes, same ids remapped, **no `defaultStateMachineId`**. `ScriptInputArtboard name="walker"` points here.
- `art/wayfarer.rml` — `Wayfarer` (`0:14`), and `art/wayfarer-sprite.rml` — `WayfarerSprite` (`0:19`), with `ScriptInputArtboard name="ship"` pointing at the twin.

Regenerate the twins after touching the authored art:

```sh
node --experimental-strip-types scripts/make-sprite-twins.ts
```

`tests/sprite-twins.test.ts` fails the gates when a twin drifts, and it also pins the two `ScriptInputArtboard` ids in `scene.rml`. If a twin ever needs its own animation, give it a **timeline** (`animation:advance`) — not a state machine — or the sprite goes blank again.

Two traps worth knowing before you debug a blank sprite:

- The computed playfield is drawn **behind** the RML layout. Anything the script draws above `y ≈ 110` is under the header strip, and the navigation card covers the right third; test new art mid-frame, not in the top band or behind the card.
- On device, drive taps with `adb shell input tap`. A split `input motionevent DOWN` / `UP` pair can leave a stuck pointer, after which every tap is swallowed as a pinch and the scene looks frozen; `adb shell input motionevent CANCEL <x> <y>` clears it.


### 2. Per-island map art (the largest deliverable) — done 2026-12-07

**Built.** Six plain component artboards, `CrownHarborMap` `0:30`, `VerdantCayMap` `0:31`, `CinderKeyMap` `0:32`, `GlassportMap` `0:33`, `GullsRestMap` `0:34`, `BrinewatchMap` `0:35` (1600 × 1100, no state machine), in `art/<island-id>-map.rml`, declared as slots `map1`–`map6` in `scene.rml`. `drawShoreWorld` draws the island's map at ×10 from shore `(0, 0)` and falls back to the procedural shore when the input is missing. On an authored map the script no longer draws landmark dots, because the sites are drawn in the art. It draws only the selection ring. The art is generated, not illustrated. `node tools/islandmap/map.mjs` reads the atlas (`coast`, `terrain`, `sites`, `anchorage`, `landing` in `src/world/atlas.ts`) and writes a plan-view map to `docs/assets/islandmap/<island-id>-map.svg`, with three-quarter glyphs lit from the upper left and navy ink. Each map is deterministic and seeded by its island id. Every SVG was converted once with `rive svg`. The shells follow the contract below: shoal at 1.14 and 1.07, wet sand at 1.0, dry sand at 0.975, land at 0.93. Every site is drawn on its atlas point, and forests, peaks and ground masses are carved around towns, sites and the harbour. Evidence:
- `docs/assets/islandmap/rive-island-maps.png`: all six maps, rendered by Rive.
- `docs/assets/islandmap/in-scene-open.png` and `in-scene-zoom.png`: every island headless, at the opening zoom and at 8× on its settlement or landing.
- `docs/assets/mobile/phone-map-crown-{open,zoom,walk,harbour}.png`: phone captures.

No credits were spent.

**Redrawn with the hand-drawn kit, 2026-12-09.** The recipe glyphs were too small and too plain once zoomed in. The six maps now draw these with pieces cut from the three Quiver chart islands (`art/crown-harbor.svg`, `verdant-cay.svg`, `cinder-key.svg`), sized to the captain:
- towns, keeps and a landmark chapel;
- forests, lone tree clumps and boulders;
- Crown's snow peaks;
- lookout towers and docks.

A house is 34–40 map px wide; the captain is about 29 px tall.
- **Cutting.** `tools/islandmap/kit.mjs` cuts each piece from a box in its source, or names a single tree's shapes, and draws `docs/assets/islandmap/kit-sheet.svg`.
- **Choosing.** `KIT_STYLE` in `map.mjs` picks each island's pieces.
- **Still recipe.** Coasts, ground, roads, Cinder's peaks and volcano, the glassworks and the camps.
- **Cliffs.** South-facing shores carry taller slate cliffs. They hang over the sand, which the captain never reaches: `landPoint` stops him at 0.9 of the coast.
- **Docks.** Each dock runs from the landing along its drawn deck, mirrored toward the basin.
- **Cost.** A forest is drawn in a handful of paths rather than one shape per tree. On the Pixel 8 Pro, Crown Harbor ashore renders at a 16–20 ms median frame, against 19–22 ms for the recipe map.

Evidence: `docs/assets/islandmap/crown-harbor-kit-before-after.png`, `kit-island-maps.png`, `docs/assets/mobile/phone-crown-kit-map.png`. The pieces are the chart art already paid for, so no credits were spent.

**Harbour contract.** Each map cuts a harbour into its coast:
- a round basin of radius `r` on the anchorage;
- a funnel channel to the sea, `w` wide at the basin and `2.4 w` wide at its mouth `(mx, my)`;
- the channel runs along the bearing from the island centre through the anchorage.

The generator prints one row per island, and `app/chart/sea.luau` keeps the rows as `harbours` (map units). `landPoint` pushes any walk target out of the basin and the channel with a 160-unit margin, so the captain never walks on harbour water. A tap on the anchorage lands him at the landing. If you regenerate a map with a different harbour, paste the printed table into `app/chart/sea.luau` in the same change.

**Token scale.** On an authored map the captain and the anchored ship keep their size in map units rather than on screen:
- The captain is about 300 units tall, roughly two houses: `max(0.26, zoom × 300 / 250)`.
- The ship is about 1.1 basin radii long and rides bow-out down the channel: `max(0.4, r × zoom × 1.1 / 200)`.

The floors keep both legible at the opening zoom. The procedural shore keeps the old fixed `0.75` and `1.8`.

**Open: performance.** On the Pixel 8 Pro, panning a map renders at about 70 fps (median frame 14 ms, GPU 11 ms). The chart pans at 120 fps (8 ms, GPU 6 ms). The maps fit a 60 Hz budget but not 120 Hz. If cheaper phones stutter, start with the largest map, Verdant Cay (805 paths): merge paths that share a paint, drop shells that are fully covered, and coarsen the cloud edges of the forests. The built `.riv` grew from 631 KB to 2.18 MB.

The original brief follows.

Each shore is a **16000 × 11000 unit** map drawn procedurally today. One screen at the opening island zoom shows **10,000 × 5,000 units**; the map is 1.6 × 2.2 screens at that zoom, and zoom runs from that fit up to 8× (a 2,750 × 1,375-unit window), so author detail for both readings.

- **Author at 1600 × 1100 base units** and hand back that size. The intended contract, which the coding agent implements on integration, is that the script draws the artboard at **×10** anchored at map `(0, 0)` to fill the 16000 × 11000 shore. Do not author at 16000 × 11000; shapes that large are unwieldy in the Editor.
- Artboard names: `CrownHarborMap`, `VerdantCayMap`, `CinderKeyMap`, `GlassportMap`, `GullsRestMap`, `BrinewatchMap`.
- **The coastline is a contract, not a suggestion.** Taps and landmark placement use the atlas `coast` samples: for bearing θ (radians, clockwise from east), radius = interpolated sample × elliptical radius, with `rx = MAP_W × 0.42`, `ry = MAP_H × 0.42`, centred at `(MAP_W/2, MAP_H/2)`. In base units that is centre `(800, 550)`, `rx = 672`, `ry = 462`. Two shells are drawn outside the land at 1.07 and 1.0, land at 0.93. Land art must fill roughly the 0.93 shell and must not extend beyond the 1.0 shell, or ships will appear to sail over ground.
- **Sites must sit exactly on their atlas coordinates.** They are listed below in base units (divide the map-unit numbers by 10). A landmark the player taps is picked by distance to these points, with a tolerance of `max(1.4 × site radius, 420 map units)` — so keep the drawn landmark within roughly 42 base units of its point and it is always hittable. A tapped site reads `name · kind` in the log strip and gets a selection ring, so give each site a designed selected state.
- Layer expectations, back to front: deep water, shoal rim, wet sand, dry sand, land, terrain patches, settlement cluster, site markers, anchorage/landing. Water is the scene background; keep it on a full-bleed layer so panning never shows a seam.
- **Most of an island is unsettled.** A settlement cluster belongs only where a `settlement` site exists (four islands). The two wild shores have landmarks and no town, and must read as unclaimed.
- Biomes: `alpine` (Crown Harbor: snow, navy rock, ivory), `verdant` (Verdant Cay: green terraces, terracotta roofs), `volcanic` (Cinder Key: charcoal caldera, olive grass, ochre sand), `temperate` (Glassport: sea cliffs, glassworks, pale stone), `granite` (Gull's Rest: bare rock, spray, driftwood), `marsh` (Brinewatch: reed beds, drowned causeway).

| Island | Biome | Map artboard | Settlement site (base) | Anchorage (base) | Landing (base) | Terrain patches | Landmarks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Crown Harbor | alpine | `CrownHarborMap` | Crown Harbor (800, 660) r92 | (920, 810) | (860, 740) | mountain ×3, forest ×3, hill ×2, beach, shoal | North tower (lookout), Icewater spring, West cairn (lookout), Old quarry (ruin), Sailmaker's camp (camp), Pine hollow (spring) |
| Verdant Cay | verdant | `VerdantCayMap` | Verdant Cay (740, 640) r84 | (890, 780) | (820, 700) | forest ×3, hill ×2, marsh, beach ×2, river | Old terrace ruin, Cane spring, Cane terrace (ruin), Windward landing (anchorage), Herder's camp, Green falls (spring) |
| Cinder Key | volcanic | `CinderKeyMap` | Cinder Key (760, 700) r78 | (880, 840) | (820, 770) | caldera ×2, mountain ×2, hill ×2, beach, shoal | The Beached Keel (wreck), Ember watch (lookout), Ashen quarry (ruin), Lava tube camp, Black tide pool (spring), Cinder beach (anchorage) |
| Glassport | temperate | `GlassportMap` | Glassport (820, 580) r88 | (980, 740) | (900, 660) | forest ×2, hill ×2, shoal ×2, beach ×2 | Shoal light (lookout), Glassmaker's camp, Glass cliffs (lookout), Tide market (camp), Wreck of the Lumen (wreck), Shoal spring (spring) |
| Gull's Rest | granite | `GullsRestMap` | — (wild) | (860, 850) | (800, 780) | hill ×4, beach, shoal, forest | Rib and spar (wreck), Rain pool (spring), Old camp, Gull rock (lookout), North beach (anchorage), Stone cairn (ruin) |
| Brinewatch | marsh | `BrinewatchMap` | — (wild) | (840, 760) | (790, 700) | shoal ×2, hill ×2, beach ×2, marsh | Broken watchtower (lookout), The Bell wreck, Sunken bell (wreck), Rain hollow (spring), Old signal (lookout) |

The full data, including every site's radius, is authoritative in [`src/world/atlas.ts`](../src/world/atlas.ts). To print the generated Luau module (add `--write` to update `app/atlas.luau`):

```sh
node --experimental-strip-types scripts/emit-chart-tables.ts
```

Acceptance: one capture per island at the opening zoom, one at maximum zoom on the settlement, and `rive app --verify` clean. The map must still be tappable at the atlas site points.

### 3. Chart island art at the new scale

Chart islands are drawn from `art/*.rml` at `island.width / 600`, i.e. **4000–8200 world units** wide on a 64000-wide sea; the opening camera shows 46,000 units, so an island is 9–18% of the screen width. That is bigger than the old 600 × 400 art was designed for, and the current art still reads acceptably at this size.

- Keep the **600 × 400** artboard bounds: the script centres art on the island position with `isl.x − 300 × scale, isl.y − 200 × scale`, and the hit shape (`islandHitRadius`) is an ellipse of `0.55w × 0.4w`.
- **Glassport currently reuses Verdant Cay's artboard** (its slot `chart4` points at `0:16`). A distinct Glassport is the most valuable chart art: pale cliffs, glassworks, cool light, recognisably different from Verdant Cay.
- Ten shores have **no** chart art: the wild shores (`Gull's Rest`, `Brinewatch`, `Wrecker's Teeth`, `Ashfall`, `Fernholm`) and the five Tier 1 ports (`Lanternfall`, `Saltwick`, `Tern Haven`, `Sablecove`, `Highmoor`). They draw as silhouettes from their own atlas coastline: a shallows ring, beach, land in the biome's colour, terrain patches, and for a port a harbour opening south to the dock and the roofs of its town. Chart art comes in through the island's slot, `chart1`–`chart14` in atlas order: give the coding agent the artboard and it fills the slot in `scene.rml`. Ask before drawing.
- **Pilot drawn, 2026-12-09, not yet imported:** Lanternfall (`chart7`) and Ashfall (`chart13`), drawn by script (`tools/islandart/draw.mjs`), in `docs/assets/islandart/generated/` as 600 × 400 chart-frame SVGs and PNGs. The import steps and what to check are in [`docs/assets/islandart/HANDOFF.md`](../docs/assets/islandart/HANDOFF.md#the-pilot-for-claude-code).
- Optional and lower value: a second, denser artboard for the two largest islands if the 600 × 400 art looks soft when zoomed to max.

### 4. Landmark icons

On the six authored island maps the sites are now drawn in the map art (§2), so the dots below survive only on the procedural fallback. This item now matters only if a selected-state icon is wanted over the map art.

Seven kinds, currently drawn as coloured dots with a selection ring: `settlement`, `anchorage`, `ruin`, `spring`, `wreck`, `camp`, `lookout`. A 24 × 24 vector icon each, drawn at screen scale (they do not scale with zoom), legible at 9 px and at 16 px when selected. Provide them as one component artboard per kind or one artboard with seven states; the coding agent wires whichever you choose into `drawShoreOverlay`. Palette: navy `#183E48` outlines, ivory `#F9F1DA` fills, gold `#DEB96A` accent, sage `#7DD0CB` water.

### 5. Character art polish (optional, lowest priority)

`Captain` (415 objects) and the panels in `scene.rml` are hand-drawn and fine. Only touch these if the four items above are done and accepted.

## Style rules that apply to all of the above

- Vector shapes only, transparent background, **no baked text** (all copy is data-bound RML text), no raster imports.
- Palette: sea `#258F98`, deep navy `#183E48`, ivory `#F6F0DD` / `#F9F1DA`, gold `#DEB96A`, sage `#7DD0CB`, land `#8FB57A`, sand `#D6C7A0`. Read the fills in `scene.rml` before inventing a colour.
- Preserve artboard **ids** and names that `scene.rml` references (`0:13` CinderKey, `0:14` Wayfarer, `0:15` Captain, `0:16` VerdantCay, `0:17` CrownHarbor). Renaming a referenced artboard breaks the build.
- The frame is authored at **1280 × 640 landscape** and fitted with `Contain`; portrait is future work, so keep important art away from the extreme left and right edges.

## Your loop

```sh
npm run rive                 # live preview while editing
rive app --verify            # must be clean after every edit
rive inspect app --summary   # problems + what got built
npm run mobile:check         # pointer-driven checks; must pass before you hand back
npm run mobile:build         # publishes the .riv, copies it to res/raw, builds the APK
```

`npm run mobile:check` writes captures and data dumps to `app/build/checks`. Read the captures; a clean verify does not prove the chart looks right. Current phone captures are in `docs/assets/mobile` (`phone-*.png`) and headless ones in `docs/assets/mobile/checks`.

When you hand back, include: what you authored, which artboard names and sizes, any coordinate or offset you need the coding agent to change, the verify output, and captures.

---

# Part B — Managing agent

## Ownership boundaries

| Path | Owner | Rule |
| --- | --- | --- |
| `app/art/*.rml`, art in `scene.rml` (shapes, fills, layout) | Visual agent | Art only; preserve ids |
| `app/world.luau`, `app/chart/*.luau` | Coding agent | The chart script and its modules; mirror the TypeScript world; never hand-edited data |
| `src/world/*.ts` | Coding agent | Single source of truth for geography, camera, course |
| `scripts/emit-chart-tables.ts`, `app/atlas.luau` | Coding agent | Generates the Luau atlas module; never hand-edited |
| `app/scene.rml` view model, listeners, semantic labels | Coding agent | The UI contract |
| `android/**`, `scripts/build-mobile.sh`, `scripts/check-mobile-ui.mjs` | Coding agent | Host, build, and checks |
| `docs/**`, `progress.md` | Whoever changes behavior | Record it in `progress.md` |

The atlas data lives in the module `app/atlas.luau`, which is **generated** and loaded by `world.luau` with `require('atlas')`. To change geography: edit `src/world/atlas.ts`, run `node --experimental-strip-types scripts/emit-chart-tables.ts --write`, then `npm test`. `tests/atlas.test.ts` fails loudly if the module drifts from the emitter.

## Verification gates

```sh
npm test                     # 748 tests; the suite includes the geography/camera/course pins
npm run typecheck            # tsc --noEmit
npm run mobile:check         # Rive compile + inspection + five pointer batches
npm run mobile:build         # signed .riv into res/raw + debug APK
```

Device gates (USB Pixel 8 Pro, `adb reverse tcp:4318 tcp:4318`, `npm run mobile:world` running):

```sh
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -W -n com.studioveldkaap.openera/.MainActivity --es server http://127.0.0.1:4318
```

The `--es server` extra re-points a phone that kept an old endpoint preference. The app remembers the last endpoint, so if a test host moved ports, either pass the extra or clear the app's `open-era` preferences.

**Fixed: the layout artboard drew nothing on Android.** Two separate faults,
both host-only, both green in `mobile:check`:

1. **An absolutely positioned `LayoutComponent` directly under `<Artboard>`
   never paints.** rive-android gives the artboard root no containing block, so
   the box resolves to zero and clips everything inside it. With the HUD as a
   root-level `positionType="absolute"` component the phone drew the scripted
   chart alone: no header, no port card, no dock, so every tap looked dead. The
   HUD now nests inside a full-bleed `LayoutComponent name="Screen"` (the
   chart's parent), where absolute positioning resolves against the screen box.
   Isolated on device: chart removed → still blank; HUD switched to flow →
   painted; nested inside `Screen` → painted with the chart present.
2. **`Fit.Layout()` resizes the artboard to the surface's device pixels**, so a
   1280x640 design renders at 57% scale on a 2244-pixel-wide phone — legible
   only if you hold it to your face. The host is back to `Fit.Contain()`, which
   keeps one point one point and letterboxes 114 px each side in the artboard
   fill colour. That colour is the same teal as the sea, so the bars are
   invisible on screen.

**Fixed: the artboard instances drew no art.** Every `ScriptInputArtboard` is
`late()`, so it is still nil inside `init` and an instance made there is never
replaced; `ensureArt` makes the instances on first use instead. Re-checked on
2026-12-07 with a fresh `npm run mobile:install` (commit `95d0e21`, Rive CLI
1.13.0) on the USB Pixel 8 Pro: the island art, `WayfarerSprite` on the chart,
`WayfarerSprite` at the anchorage ashore and `CaptainSprite` walking the shore
all paint (`docs/assets/mobile/phone-sprite-*.png`). The earlier blank-probe
note predates that build. If a sprite goes blank again, suspect a default state
machine on the instanced artboard first (see "The sprite twins").

Nothing merges without: tests green, `mobile:check` green, and a device capture for anything that changes what a player sees. Record the result in `docs/assets/mobile/verification.json` and add a `progress.md` entry.

## Queue, in order

1. ~~**Eight ship facings**~~ — done 2026-12-07 (see Part A §1). Art against `docs/assets/reference3d/sheet-ship.png`, then a coding task to bind `WorldUi.shipHeading` (id `10:165`) to the artboard and delete the bow marker in `drawShip`. Small, high impact, unblocks the "does the ship face where it sails" question.
   - ~~**Captain facings**~~ — done 2026-12-07 (see Part A §1, "The captain"). Five artboards plus mirroring, same pipeline as the ship.
**Re-planned 2026-12-07.** The owner accepted the [real-app plan](../docs/design/real-app-plan.md). This client is a proof of concept, and the work now follows that plan's phases. The items that were here are re-sorted below.

2. ~~**Landmark actions**~~ — dropped. The walk-to-landmark loop is retired (plan §6, decision 3). Sites become sim objects when exploration lands, and the island becomes the port.
3. ~~**Island map art integration**~~ — done 2026-12-07 (see Part A §2). Six generated `*Map` artboards are drawn at ×10 with the procedural shore as the fallback. The harbour keeps the captain out of the water, and the ship and captain scale with the map. Still open: the map renders at ~70 fps on the Pixel 8 Pro, against 120 on the chart. That is now part of Phase 3.
4. ~~**Phase 0 — Rive list spike**~~ — passed 2026-12-07. The Android host appends to, edits and removes from a view-model list, and `world.luau` draws it live. 300 items cost nothing visible on the Pixel 8 Pro. The map stays a Rive script fed by the host. Details and gotchas are in the [real-app plan](../docs/design/real-app-plan.md) §4.3.
5. **Phase 1 — connected slice** (plan §5):
   - **Sim and server:** a real server clock with a multiplier (pace C, one tick = 4 h); the atlas becomes the sim's geography; snapshot plus a per-player stream; the five layers on (decision 4).
   - **App:** the briefing first; a sea map fed by the server with interpolated ships; a port sheet with real data and intelligence ages; trade; orders and reports.
   - Client sailing and walking go, which settles the old "live-mode passage fidelity" item: the server's passage is the only passage.
   - **App slice 1, the check-in: done 2026-12-07.** This is the first native screen (`android/.../CheckInPanel.kt`), a Compose sheet over the chart in the card's palette and fonts (`res/font`, copied from `app/fonts`).
     - **What it reads.** It reads the server's `briefing` unchanged. It groups items into needs-you, warnings and reports, and dates them as today, yesterday or N days ago.
     - **What it offers.** The dashboard's decisions: confirm an order, accept or decline a surrender, fight on or withdraw, escape captivity, and buy provisions aboard. Also "Noted" (the server keeps acknowledgements), "Note all", and "Show on chart".
     - **When it opens.** On launch when the briefing is non-empty, and from the Journal tab while connected.
     - **Script contract.** Action 12 opens it, 13 shows the selected port with its card, and 14 closes it without leaving the shore. Connected journal mode keeps the Rive card down. `tests/android-host.test.ts` holds the briefing's decision kinds and the commands against the server's own lists.
     - **Checked on the Pixel 8 Pro:** open on launch, Noted, reopen from Journal, Show on chart and Back to chart (`docs/assets/mobile/checkin-launch.png`, `checkin-show-on-chart.png`).
     - **Not yet checked on the phone:** the decision buttons. The live world had no decision items, so only the contract test covers them.
     - **Interim behaviour.** A decision queues its command, then advances one watch, as the chart's orders already do. This lasts until the server keeps its own clock.
   - **App slice 2, ports and ships from the server: done 2026-12-08.** `WorldUi` has two host-fed lists, `ports` (`MapPort`) and `ships` (`MapShip`), declared in `app/scene.rml` with preview items for the offline chart. `android/.../ChartLists.kt` clears the previews on connection and then updates one item per settlement and per captain in place, so each ship keeps its item.
     - **Ports.** A pennant in the holder's colour beside the port name. It is paler when only reported, absent when the holder is unknown, and gets a pulsing ring while a battle is underway.
     - **Ships.** Every other captain the player can see, smaller than the player's ship and on a ring in their faction's colour. Strangers (any other faction, or none) get an outline ring only. The host takes, in order: the captain's own passage, then their port, then a ship met at sea (progress read off the player's own passage), then the last party sighting. Captives and the player's own commander are left out.
     - **Motion.** Ships under way follow the trade lanes, the same passage as the player's ship. The script glides each one toward the newest reading, keyed by a stable `id`, so a watch reads as sailing rather than a jump.
     - **In port.** Up to four ships ride in a row on the water under the port's name, and the rest are counted ("+2"). This is the same on every island whatever its harbour art looks like.
     - **Checked on the Pixel 8 Pro** with the live world, including one advanced watch (`docs/assets/mobile/chart-ports-and-ships.png`). `tests/android-host.test.ts` holds the field names across scene, script and host.
     - **Known gaps.** Passage lengths come from the sim's own settlement positions, which do not match the atlas until the sim side's "atlas becomes the geography" item lands. Glassport still borrows Verdant Cay's chart art, so its dock point is approximate.
   - **The Tier 1 sea: charted 2026-12-08.** The atlas went from six islands filling the screen to one sea with room between its shores.
     - **Geography.** `src/world/atlas.ts` is 64000 × 40000 with fourteen islands. The first six keep their indices and art. Lanternfall, Saltwick, Tern Haven, Sablecove and Highmoor are ports; Wrecker's Teeth, Ashfall and Fernholm are wild. Eight named waters, seven shoals and three deep basins complete it. The Northern Shoals close the direct run from the Crown to Glassport, so trade goes round by Lanternfall and the Glass Strait.
     - **Lanes.** Twelve lanes (five trunks) run through waypoints from one port's waters to another's (gate to gate since step 1 below). `seaRoute` finds the shortest passage over them, dock to dock. `tests/atlas.test.ts` checks that every port reaches every other and that no lane's curve crosses a shore or a shoal.
     - **Chart.** The script draws the deeps (feathered), the shoals with rocks, dashed lanes (trunks firmer), the water names in Bree Serif, and lane names once zoomed in past 2.2× fit. Shores without art draw as silhouettes from their coastline. "Travel to" from a harbour keeps to the lanes, and the card's passage fact counts watches by the lanes.
     - **Phone.** `/api/atlas` is version 2 (`lanes`, `shoals`, `deeps`, `inWorld`). A charted port the world has not seeded shows "A charted port · Not yet open" and sends no order. The host's offline island list matches the atlas (`tests/android-host.test.ts`).
     - **Checked on the Pixel 8 Pro** with the live world: the opening view, the Glass Strait with Lanternfall's card, and the player's ship on the West Run (`docs/assets/mobile/sea-*.png`).
     - **Not checked on the phone:** pressing "Not yet open" while docked. The live party was under way, and the script holds every order while sailing. The guard is covered by `tests/android-host.test.ts`.
     - **Sim side.** The five new ports are not in the world, and passage times still come from the sim's grid. [`docs/design/sim-brief-tier1-geography.md`](../docs/design/sim-brief-tier1-geography.md) asks the sim agents to seed them and to take passage length from the lanes.
   - **Three map states: accepted 2026-12-08** (decisions 10–14). The map splits into the atlas (safe trade lanes, minutes to hours), island waters (live, where ships intercept) and island terrain (today's walk). [`docs/design/three-map-states.md`](../docs/design/three-map-states.md) has the geography, clocks, rules and build order.
     - **Step 1, atlas waters and gates: done 2026-12-08.** Every island has waters (an ellipse 1.6× its hit shape; no two touch). Lanes now run gate to gate on the waters edges and enter no other waters; the West Run was rerouted clear of Ashfall. `seaRoute` returns passage `stages` (waters, lane, waters…), and `passageSeconds` times them on the lane clock (`LANE_RATE` 10) and the live clock (`LIVE_RATE` 200): 4–49 minutes a lane, Crown Harbor to Glassport about 48. The chart draws the waters edges and a buoy at each gate, and ships sail dock to gate by `watersPath`, then the lane, then gate to dock. The chart's progress weights the waters stages by `WATERS_PACE` so they pass quickly.
     - **Checked on the Pixel 8 Pro** with the live world: Crown Harbor's waters edge, its three gate buoys and the lanes leaving from them (`docs/assets/mobile/sea-waters-gates.png`).
     - **Step 3, the sim brief: written.** [`docs/design/sim-brief-ships-in-time.md`](../docs/design/sim-brief-ships-in-time.md) asks the sim for three places (harbour, waters, lane), lane passages by real time, standing orders at the gate, costs by time, and interceptions through a `contact` seam with the live waters layer. It supersedes item 2 of the Tier 1 geography brief; seeding the five new ports stands.
     - **Step 2, three states on the phone (offline first): done 2026-12-08.** `viewLevel` 2 is an island's waters. They are framed between bands that keep the log and the bars clear of the gates. The rest of the waters is veiled and the edge dashed, each gate buoy is named "Lane · to Port", and preview traffic loops through the waters. Your own port's card opens them, and so does zooming in over the ship. Zooming out, or "Open the chart", returns to the exact chart camera; a shore opened from the waters returns to them. "Travel to" sails a voyage of stages: live out of the home waters, the lane on the atlas, a hold at the far gate, then make port. A tap on the water takes the helm in the waters (and during the hold), never on a lane. The atlas data moved into the generated module `app/atlas.luau`, because the new code pushed `world.luau` past the type checker's budget. The preview clocks run fast (1500 units a second) so a voyage can be watched; the design's lane and live rates are for the server.
     - **Checked on the Pixel 8 Pro**, offline (no `adb reverse`): Crown Harbor's waters with their three gates, the Cay Passage on the atlas, and making port at Verdant Cay (`docs/assets/mobile/waters-*.png`). `npm run mobile:check` covers the gate card, the helm, the zoom hand-overs both ways, the hold, and the exact chart return.
     - **Not yet:** the waters view while connected (step 4, the live waters layer on the server), and other ships than the preview traffic.
     - **Next on this track:** step 4, the live waters layer, waits on the sim brief (step 3).
   - **The chart script split into modules: done 2026-12-09.** `world.luau` was 2,583 lines and at the Luau type checker's limit: two more artboard inputs failed with "Code is too complex to typecheck". It is now 1,214 lines of state, hooks, voyages and taps. Geometry, sea routes, the camera, voyages, art and the drawing for each map state moved into nine modules in `app/chart/`, each with its own type-check budget. Island art comes in through numbered slots in atlas order (`chart1`–`chart14`, `map1`–`map14`), so a new island's art is one line in `scene.rml`. No behaviour changed. `rive app --verify` is clean, 749 tests pass, `npm run mobile:check` passes, and the Pixel 8 Pro showed the chart, the check-in and Crown Harbor ashore, connected.
     - **Per-island files.** rive-android 11.17 can load a second `.riv` and hand one of its artboards to the chart through a view-model artboard property (`File.createBindableArtboardByName`, `ViewModelInstance.getArtboardProperty`), and a `NestedArtboard`'s artboard is bindable in RML. Luau cannot draw such an artboard itself, so an island map loaded that way would sit in the scene under the script, placed by numbers the script publishes. Not built: it is the spike to run before the island maps outgrow one file (plan §3.3).
   - **The captain rig: done 2026-12-09** (Part A §1, "Rigged"). Five rigged facings with `Walk` and `Idle` timelines, driven from the map script, and a clearer silhouette (shorter coat, breeches, smaller brim). Checked on the Pixel 8 Pro. The header medallion (`Captain` `0:15`) is still the hand-drawn art with the long coat.
   - **The island maps redrawn with the hand-drawn kit: done 2026-12-09** (Part A §2, "Redrawn"). Towns, keeps, forests, peaks, trees, rocks, towers and docks on all six maps are pieces cut from the Quiver chart art, at the captain's scale. Crown Harbor was checked on the Pixel 8 Pro: it is no slower than the recipe map. The other five were checked headless only. Still recipe: Cinder Key's peaks and volcano (its art draws them in shapes shared with the land), the glassworks and the camps.
   - **Next app slice:** the port sheet, real data and intelligence ages in a native sheet, replacing the Rive card's facts.
6. **Glassport chart art** — Phase 3, through the generator, along with the chart art for every Tier 1 island.
7. **Portrait layout** — waits for the client split (plan §4.3). Native screens make this a layout question, not a Rive artboard question.
8. **Cloudflare tunnel on the phone** and **release signing** — Phase 4.

## Card state machine (contract)

The card is a menu, not a HUD. Art and copy have to hold up in exactly these three states; there is no fourth.

| `panel` | Meaning | Card | Ship | Player |
| --- | --- | --- | --- | --- |
| `0` | Under way, or walking a shore | Hidden | Sailing the course | Ship on the chart, captain on a shore map |
| `1` | Island preview | Visible: category reads `Your port` / `A charted port` / `An unclaimed shore`, anchorage or `No harbour`, landmark count, one button (`Travel to`, or `Go ashore` when you are already there, or `Under sail…` mid-passage) | Holds station wherever it was | Ship on the chart |
| `2` | Landfall | Visible: `Ashore · landfall`, anchorage, landmark count, nearest landmark, `Return to sea` plus `Survey the shore` on settled shores | Anchored at the atlas anchorage of the shore you are on | Captain at the landing point |

Invariants:

- **Tapping an island never moves the player.** `tapChart` sets `selected` and `panel = 1` and stops. Only `Travel to` (action `1` with a preview up) lays a course, and only when the target is not the shore already under you.
- **Tapping open water steers at once** and sets `panel = 0`, because a menu that stays up while the ship moves is a menu covering the thing you want to watch.
- **Any passage hides the menu.** While `panel == 0` the card is not hit-testable at all (`inTapHud` ignores the card region), so a tap meant for the sea always reaches the sea.
- **Arrival is automatic.** When the last course leg completes at a charted island, the client opens that shore and raises `panel = 2`. The player does not have to tap again to find out they arrived.
- **`Return to sea` is always local**, connected or not, and restores the exact chart camera the shore was entered from. It is action `1` while `level == 1`.
- **Copy lives in data, never in art.** The card's fact rows are `factOne`/`factTwo`/`factThree`; the connected host fills them from the server's own landfall report (`LocalWorldBridge.kt`), which is why the landfall card can be richer than the preview card. Never bake text into a card artboard.
- **The art hook is `panelDisplay` (`10:168`)**: `0` is flex (card shown), `1` is none (card hidden). It is deliberately not called `panelVisible`, because the value is the Rive display mode. While connected, journal mode (`mode == 2`) keeps it at `1`, because the native check-in is up instead.
- **Host actions.** `10` closes (back to sea when ashore), `11` and `12` open crew and journal, `13` shows `selectedIsland` with its card, left of the card, and `14` leaves journal mode without leaving the shore.
- **Host lists.** `ports` items are `MapPort {island, color, known, battle}` and `ships` items are `MapShip {id, from, to, progress, color, kind}`. Islands are 1-based atlas indices, `to = 0` means in port, `kind` is 1 for the player's faction and 2 for a stranger, and a transparent `color` draws no pennant. The scene's items are previews, and the host replaces them.


- **Atlas drift.** The Luau block is a copy. Run the emitter, paste between the markers, test.
- **Two copies of every shared constant.** `src/world/navigation.ts` and the chart modules (`app/chart/camera.luau`, `app/chart/sea.luau`) both hold the opening view (`OPENING_SPAN` 46000, `OPENING_LEAN` 0.3), the island zoom (`2.2`), and the coast ellipse (`0.42`); `src/world/atlas.ts` and the script both hold `LANE_STEPS` (12), the dock (`x + 0.16w, y + 0.22w`) and the roads (`x + 0.16w, y + 0.5w`). Change both, or the chart and the tests disagree.
- **Selection ownership.** In live mode the host (`LocalWorldBridge`) owns `selectedIsland`: it snaps to the party's real `locationId` when a passage ends, and `world.luau` adopts the published value each frame. A local open-water tap must not refresh the card. This was two separate bugs; do not reintroduce either.
- **Raw `BufferGeometry` has no normals.** The models in `tools/reference3d/models.mjs` are built from hand-listed quads; without `computeVertexNormals()` every surface renders pure black in the WebGL viewer while the software rasterizer's contact sheets look correct, because the rasterizer computes its own normals. If the viewer goes black, that is the first suspect.
- **`Return to chart` vs `Set sail`.** Ashore (`level == 1`) the primary action is always `Return to chart` and is handled locally. From the chart, tapping the shore you are anchored at opens its map; the primary button sends the order. Any change here must keep `npm run mobile:check` batch 2 green.
- **Artboard ids.** `scene.rml` references `0:13`–`0:17`. Renaming or reordering artboards breaks the build with a confusing error.
- **Float size.** `WorldUi` numbers travel as `Float` over the Rive Android bridge; `shipX/shipY` are ~10⁴ and fine, but never publish values near 10⁷.
- **Rive CLI packaging.** `rive build app --android` needs an internal Rive checkout (`RIVE_ROOT`); the project ships a Kotlin host instead. Do not switch the packaging path without solving that.
- **ADB reverse is not sticky across replugs.** Re-run `adb reverse tcp:4318 tcp:4318`; a silent no-connection is usually this.

## Decisions already made (do not relitigate without the owner)

The Tier 1 sea (64000 × 40000; islands 16000 × 11000; new shores appended, never inserted) · travel at 1500 world units/s · speed stops 1×/2×/5× with 5× labeled as development · port to port by the trade lanes, open water by octilinear courses of at most two legs · facing as a 0–7 index with `N` at 0, clockwise · nine harbour shores (four seeded in today's world) and five wild shores that refuse orders · exact chart-camera restore on return · all game rules stay in `src/sim`; the client observes the player-safe API.

## Open questions for the owner

- Should a connected client show a local course at all, or hold the ship at the server's last reported position until a passage is ordered? (Queue item 5.)
- Do landmark reads ever become server-visible surveys, or stay purely local flavour? (Queue item 2.)
- Is portrait a requirement for the next milestone, or is landscape-only acceptable for the visual slice?

## Links

- [Integration contract and gestures](README.md)
- [Geography source of truth](../src/world/atlas.ts) · [camera](../src/world/camera.ts) · [course](../src/world/course.ts)
- [3D cardinal references](../docs/assets/reference3d) (`sheet-ship.png`, `sheet-captain.png`, `manifest.json`) · [generator](../tools/reference3d) (`render.mjs`, `models.mjs`, `viewer.html`)
- [Verification record](../docs/assets/mobile/verification.json) · [phone captures](../docs/assets/mobile) · [headless captures](../docs/assets/mobile/checks)
- [Art provenance](art/provenance.json) · [art direction](../docs/design/ui-art-direction.md)

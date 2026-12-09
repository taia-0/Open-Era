# Blender island art (spike)

Status: spike, 2026-12-08. Nothing here is wired into the app yet.

## The question

Ten of the fourteen chart islands draw as flat silhouettes, and Glassport
borrows Verdant Cay's art. The four hand-drawn islands came from Quiver
(`rive illustrate`), one at a time, at agent-credit cost. Can Blender build
chart art for every island straight from the atlas, in the same style, for
free and repeatably?

Tried on Fernholm (wild, verdant) and Lanternfall (port, temperate).

## How it works

```bash
node --experimental-strip-types tools/blender/islands.mjs --island=fernholm,lanternfall
```

- `tools/blender/islands.mjs` reads the island's resolved map from
  `WORLD_ATLAS`, its biome palette from `tools/islandmap/palettes.mjs` and
  the shared `STYLE`, and runs Blender headless
  (`blender -b --factory-startup --python island.py -- spec.json out`).
- `tools/blender/island.py` builds the island from the atlas coastline: a
  plateau, a cliff with faceted columns, a sand apron, hills and peaks from
  the map's terrain, and props for its sites (trees in clumps, houses in
  rings round the dock, the lighthouse, ruins, a camp, a spring). A port's
  harbour is carved into the cliff at the dock. Materials are emission
  only, shaded two or three tones on N·L, so every pixel is an exact
  palette colour. It renders a colour pass and an id pass (object and ink
  group) from an orthographic camera 45° above the horizon.
- The driver inks the id boundaries (thick between props and round the
  island, thin between sand, cliff and land) and traces the result the
  way `tools/reference3d/toon.mjs` traces the ship: one path per colour,
  Douglas–Peucker simplified.

Sizes are in world units (`WORLD` in `islands.mjs`): a tree, a house and
the ink come out the same size on screen whatever the island's width,
matched to Crown Harbor's art.

Each island takes about 4 s and gives an SVG of about 20 paths and
55–65 KB on the chart's 600 × 400 island frame. It costs no credits, and
the output is the same on every run, seeded from the island id.

## What came out

Evidence is in `docs/assets/blender/`: per island `<id>.svg`,
`<id>-toon@4x.png`, `<id>.png` and `<id>-chart.png`, plus `on-the-chart.png`.
That sheet shows the two islands imported into a scratch copy of the app:
the whole sea, Fernholm beside Crown Harbor zoomed in, and Lanternfall's
waters after a voyage.

What works:

- At the opening chart scale both read as drawn islands in the same family
  as the Quiver art: navy ink, flat two- and three-tone fills, cliffs with
  lit and shaded columns, tree clumps, and Lanternfall's lighthouse and
  town. That is a large step up from the silhouettes.
- `rive svg` imports the traces cleanly: 18 and 20 shapes, and
  `rive . --verify` is clean.
- The harbour cove sits at the dock, where the ship moors.

What is not there yet, set against Crown Harbor and Verdant Cay:

- **Flatter.** The hand-drawn islands exaggerate height, with tall cliffs
  and raised towns. Here the cliff band is thin and the plateau is plain.
- **Sparser and smaller detail.** There are fewer props, and no paths,
  rocks or flags. The ink is lighter than Crown Harbor's.
- **Stiff towns.** Lanternfall's houses are teal-roofed boxes in rings.
- **Paler land on temperate shores.** Lanternfall's land is the temperate
  palette's sage, paler than Verdant Cay's green. That comes from the
  palette, not the renderer.

All four are tuning in `STYLE`, `WORLD` and `island.py`, not limits of the
approach.

## Wiring it in (if accepted)

- **Import once.** Run `rive svg <id>.svg --out=art/<id>.rml --artboard=<Name>`,
  then give the artboard the next free id (from `0:36`), an `x`/`y` on the
  canvas and `isComponent="true"`, and declare a `ScriptInputArtboard` for
  it in `scene.rml`. After that the `.rml` belongs to the project, per
  `app/AGENTS.md`. `islands.mjs` stops at SVG and must never write `.rml`.
  Re-importing later needs `--force` and drops edits made since.
- **Map by island.** Since 2026-12-09 chart art comes in through numbered
  slots in atlas order (`chart1`–`chart14`), so a new island's art is one
  line in `scene.rml`.
- **Luau complexity: solved 2026-12-09.** `world.luau` was at Luau's
  type-check limit, and adding artboard inputs failed with "Code is too
  complex to typecheck". The script is now split into modules in
  `app/chart/`, each with its own budget, and all 28 art slots check clean.
- **Shared tracer.** The tracer in `islands.mjs` is copied from
  `tools/reference3d/toon.mjs`. If the approach is kept, share it.

## Open choices for the owner

1. **The style.** Is it close enough to generate the other shores, after a
   round of tuning toward taller cliffs, bigger props and darker ink?
2. **One family or two.** Keep the four Quiver islands and generate only
   the ten, or regenerate all fourteen so they match each other?
   Regenerating loses the Quiver art's hand-made character.
3. **Glassport.** It needs its own art either way. It could be the first
   island generated with a style of its own: pale cliffs and glassworks.

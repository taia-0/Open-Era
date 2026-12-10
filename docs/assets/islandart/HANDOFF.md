# Handoff: island art for Open Era

> **Status, 2026-12-09: the pilot is drawn.** Lanternfall and Ashfall are in [`generated/`](generated/). No image model was available, so they were drawn by script: [`tools/islandart/draw.mjs`](../../../tools/islandart/draw.mjs). **Claude Code:** start at [The pilot, for Claude Code](#the-pilot-for-claude-code). **An image-generation chat:** the rest of this file is still your brief, but ask the owner first whether the other nine come from you or from the script.

**This file is for a Claude chat that can generate images.** You are making chart art for Open Era, a sea-trading game for Android.

The world map, called the chart, shows fourteen islands:
- **Finished (3):** Crown Harbor, Verdant Cay and Cinder Key have illustrated art.
- **Not finished (11):** the rest are flat coastline outlines, or borrow another island's art.

**Your job** is one picture per unfinished island, in the same style as the finished three. Claude Code then traces each picture into vector shapes, imports it into the game's Rive file and places it on the chart. You don't need to produce vectors, only clean flat-colour pictures that trace well.

## Read these first

The repository is `taia-0/Open-Era` (public), branch `feature/island-art-prompts`. Paths are relative to the repository root.

| File | What it is |
| --- | --- |
| `docs/assets/islandart/PROMPTS.md` | One brief per island. The text in each code block is a complete prompt. |
| `docs/assets/islandart/style-reference.png` | The three finished islands. Match this style. |
| `docs/assets/islandart/<id>-layout.png` | Each island's layout: its in-game coastline, with flat placeholders for hills, forests, the town, the harbour and landmarks. North is up. PROMPTS.md has the key. |
| `docs/assets/mobile/sea-whole.png` | The chart today: the finished three among flat outlines. It shows how small the art appears in play. |

If you can't open the PNGs from the repository, fetch them from these raw links:
- `https://raw.githubusercontent.com/taia-0/Open-Era/feature/island-art-prompts/docs/assets/islandart/style-reference.png`
- `https://raw.githubusercontent.com/taia-0/Open-Era/feature/island-art-prompts/docs/assets/islandart/<id>-layout.png`, for example `lanternfall-layout.png`
- `https://raw.githubusercontent.com/taia-0/Open-Era/feature/island-art-prompts/docs/assets/mobile/sea-whole.png`

If that fails too, ask the user to attach them. Once the branch is merged, the same paths are on `main`.

Optional background:
- `src/world/atlas.ts` has each island's data: biome, terrain patches, landmark sites and a one-line note. The briefs are written from it.
- `app/art/provenance.json`, under `assets`, has the short briefs the three finished islands were made from.
- `docs/design/ui-art-direction.md` covers the game's art direction.

## The islands

| id | Name | Kind | Biome | In-game note |
| --- | --- | --- | --- | --- |
| `lanternfall` | Lanternfall | port | temperate | A lighthouse town that keeps the Glass Strait. |
| `ashfall` | Ashfall | wild | volcanic | A smoking cinder cone. Nothing grows, and no one lands. |
| `glassport` | Glassport | port | temperate | A busy trading port beyond the northern shoals. |
| `saltwick` | Saltwick | port | marsh | Salt pans and stilt houses on the southern flats. |
| `tern-haven` | Tern Haven | port | granite | A granite harbour on the windward edge, loud with terns. |
| `sablecove` | Sablecove | port | volcanic | Black-sand beaches and a smoky foundry town. |
| `highmoor` | Highmoor | port | alpine | Moorland farms under a cold peak, west of the Crown. |
| `gulls-rest` | Gull's Rest | wild | granite | A bare granite shoulder. No harbour, no lights, no flag. |
| `brinewatch` | Brinewatch | wild | marsh | Sunken rocks and a broken watchtower. Charted, not claimed. |
| `wreckers-teeth` | Wrecker's Teeth | wild | granite | A ring of reef and broken stone. Ships give it a wide berth. |
| `fernholm` | Fernholm | wild | verdant | Fern forest and fresh springs. Charted, never settled. |

Don't redraw Crown Harbor, Verdant Cay or Cinder Key. They are the standard.

## Order

1. **Pilot: Lanternfall, then Ashfall.** Show the user both and stop. Claude Code traces them and puts them on the chart beside the finished three. The style gets corrected there before the rest are made. **Drawn 2026-12-09, by script; not yet on the chart.** See [The pilot, for Claude Code](#the-pilot-for-claude-code).
2. **Then the other nine**, in the table's order, once the user says the pilot holds up.

## Rules for every picture

You may reword a brief for your image tool. Keep its island contents, its directions (north, south-east and so on) and these rules:

- **One island only, alone on a plain pure white background.** Draw no sea, waves, water or background shadow. The white has to come away cleanly when traced.
- **The view** is a high three-quarter view from the south, like a board-game map piece. The top of the island is seen from above, and the cliffs along the south and east edges show as rock faces.
- **Outlines** are bold, even-width, dark navy (`#192D49`), around every shape. The outer outline has no gaps.
- **Colour** is flat fills, each with at most one lighter and one darker tone, lit from the upper left. Use no gradients, texture, noise, blur or painterly brushwork.
- **Palette:** muted and slightly warm, to sit with the finished three: sage and olive greens, ivory, ochre sand, slate grey and navy ink. Each brief adds its own accents, such as roof colours.
- **Shapes are chunky and simple.** In play an island is often only 100–200 pixels wide, so its main landmark must read at that size.
- **Ports** have a harbour cove with a wooden jetty on the south-east shore, where ships anchor. **Wild islands** have no harbour, dock, flag or houses; only the ruins, wrecks and camps their briefs list.
- **Nothing else:** no text, labels, compass, frame, border or people. The game's characters are faceless, and none belong on this art.
- **Format:** a wide 3:2 landscape image, the island centred and filling about 80% of the width. Use the largest size your tool offers.

## Check each result before you hand it over

- At a glance, does it look like it belongs beside the three in `style-reference.png`?
- Is the background plain white all round, with an unbroken outline around the island?
- Is the brief's main landmark still readable when the picture is shrunk to about 150 pixels wide? For example, Lanternfall's lighthouse or Ashfall's cone.
- Are the town, harbour and landmarks roughly where the layout puts them?

If a picture fails a check, generate it again with a short correction. PROMPTS.md has a table of them.

## Handing the results back

You can't write to the repository. Give the user each final image with its file name, `<id>.png` (for example `lanternfall.png`). The user saves it to `docs/assets/islandart/generated/`, or uploads it there on GitHub. Claude Code takes it from there.

---

## The pilot, for Claude Code

**Date:** 2026-12-09 · **Branch:** `feature/island-art-prompts` · **Made by:** a Claude chat with no image model, so the art is drawn by script, the way `tools/islandmap` draws the island maps.

### What is here

| File | What it is |
| --- | --- |
| `generated/lanternfall.png`, `generated/ashfall.png` | The hand-back this file asks for: 3072 × 2048, the island centred on pure white. Lanternfall fills 80% of the width; Ashfall 77%, because its smoke makes it taller. |
| `generated/lanternfall.svg`, `generated/ashfall.svg` | The same art as vectors, in the **600 × 400 chart frame**, on a transparent background. They use the layout guides' projection, so the harbour already sits where the guides put it, toward the chart dock. Lanternfall's art spans x 78.8–556.8, y 26–354.4; Ashfall's x 91.2–515.2, y 35.6–358.8. Both are inside the frame. |
| `tools/islandart/draw.mjs` | Draws every island in `tools/islandart/islands/`, writes both files, and prints the checks below. |
| `tools/islandart/art.mjs` | The toolkit. It irregularises the atlas coastline with coves and headlands, extrudes cliffs down and a little east, and draws the cliff facets, sand aprons, trees, pines, hills and houses. Tones are flat shapes laid with clip paths. |
| `tools/islandart/islands/<id>.mjs` | One per island: its palette, coastline bumps, landmark drawings, and positions taken from the atlas sites. |

```sh
node --experimental-strip-types tools/islandart/draw.mjs                      # every island in islands/
node --experimental-strip-types tools/islandart/draw.mjs --island=lanternfall
```

The output is seeded and deterministic: a re-run with `rsvg-convert` 2.58 reproduced the committed PNGs pixel for pixel. Without `rsvg-convert` it falls back to headless Chrome at the path `guides.mjs` uses; that path has not been compared.

### How it was checked

The four checks above:

- **Style:** side by side with `style-reference.png`, it reads as the same family. The differences are under "Next", step 2.
- **Background and outline**, measured by `draw.mjs` on both PNGs: the background is 100% pure white, the island is one piece with no enclosed white, and the outer outline is navy all the way round.
- **At 150 px wide:** Lanternfall's lighthouse (white tower, red band, yellow beams) and Ashfall's cone with its plume still read.
- **Layout:** each `<id>-layout.png` was overlaid on its frame render. The town, harbour, hills, forests, spring, cone, knolls, ridge, sulphur vent, lava tube and glass field sit on their placeholders.

Three departures follow the brief's words rather than the guide's markers:

- **Lanternfall's lighthouse** stands on the north-east headland. The atlas site `lanternfall-light` is about halfway between the centre and the shore, and the guide's marker is inland.
- **Lanternfall's signal cairn** is on the north shore. The guide's marker is about 0.6 of the way out.
- **Ashfall's scorched keel** lies on a south beach cove. The atlas site `ashfall-wreck` is inland, at (7000, 7200).

Ashfall's crater-rim lookout (`ashfall-rim`) has no separate mark: the crater is the rim. If chart landmarks have to sit on their atlas points, move these in `islands/<id>.mjs`.

### Next

1. **Import.** Try the frame SVG first, with `rive svg`, into a 600 × 400 component artboard. This was **not tested**: the session had no `rive` CLI. The SVGs shade with `<clipPath>`, which the `tools/islandmap` imports never used. If `rive svg` drops or rejects clip paths, trace the PNG as this file first planned, or add a flattening pass to `art.mjs`. The slots, in atlas order, are **Lanternfall `chart7`** and **Ashfall `chart13`**. For provenance (`app/art/provenance.json`): drawn by script with `tools/islandart/draw.mjs`, no Quiver credits spent.
2. **Look at them on the chart, beside the three, on the phone.** That is what the pilot is for. Things to watch:
   - **Proportions.** They are taller and rounder than the Quiver three, because they keep the guides' projection (`SQUASH` 0.8 on the atlas ellipse). To flatten them, change `SQUASH` in `projector` in `art.mjs`. `guides.mjs` uses the same 0.8, so change both or accept that the art departs from its guide.
   - **Cliff height:** `h: 40` in each island's `cliffs(...)` call, in frame units.
   - **Lighthouse beams:** two flat yellow wedges. Drop them if they read as wings.
   - **Ashfall is grey on purpose** (nothing grows), and darker overall than any finished island.
3. **Then the other nine**, in the table's order, once the owner says the pilot holds up. There are two routes:
   - **By script:** add `islands/<id>.mjs`, starting from whichever pilot is closer. `art.mjs` has trees, pines, hills, houses and cliffs. The briefs also need pieces it lacks: reeds and salt pans, stilt houses, tree ferns, granite boulders and stacks, wrecks, camps, kilns and chimneys.
   - **By image model:** a chat follows the top of this file with `PROMPTS.md`.

### Open questions for the owner

- Should the other nine come from the script or from an image model?
- Must chart landmarks sit on their atlas site points, or does the brief's wording (a headland, a shore, a beach) win for chart art?

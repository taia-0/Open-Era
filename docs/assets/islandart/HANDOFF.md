# Handoff: island art for Open Era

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

1. **Pilot: Lanternfall, then Ashfall.** Show the user both and stop. Claude Code traces them and puts them on the chart beside the finished three. The style gets corrected there before the rest are made.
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

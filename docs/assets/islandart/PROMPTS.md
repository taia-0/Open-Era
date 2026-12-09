# Island art prompts

These prompts produce chart art for the eleven islands that don't have illustrated art yet. Each one should match the three Quiver islands: Crown Harbor, Verdant Cay and Cinder Key.

## How to use them

A Claude chat with image generation can also work from the repository: point it at [`HANDOFF.md`](HANDOFF.md), which says what to read and what to make. To run the prompts by hand instead:

1. **Start a new chat** in Claude with image generation.
2. **Attach two images:**
   - [`style-reference.png`](style-reference.png), the same for every island;
   - that island's `<id>-layout.png`, from this folder.
3. **Paste the island's prompt.** Each prompt below is complete; the shared style text is repeated inside it.
4. **Generate two or three versions.** Keep the one that best matches the style reference.
5. **Save it** as `docs/assets/islandart/generated/<id>.png` at full size. For example, Lanternfall's file is `generated/lanternfall.png`.

**Try the pilot first.** Do [Lanternfall](#lanternfall) (a port) and [Ashfall](#ashfall) (a wild shore). Claude Code traces those two into vector art and puts them on the chart. If they hold up next to the original three, do the other nine.

**If a result drifts, reply with a short correction:**

| Problem | Reply with |
| --- | --- |
| Sea or waves appear | "Remove all water. Plain white background." |
| Too detailed | "Simpler: fewer, larger shapes, like the style reference." |
| Gradients or texture | "Flat colours only, no gradients or texture." |
| Seen from straight above | "High three-quarter view from the south, with the cliffs showing." |
| Outlines thin or missing | "Bold, even, dark navy outlines around every shape." |

## The layout guides

Each layout guide shows the island's atlas coastline as its top surface, with flat placeholders. North is up. The placeholders are:

| Placeholder | Means |
| --- | --- |
| Tan blobs | Hills |
| Grey blobs | Mountains (with snow on alpine islands) |
| Dark green | Forest |
| Grey-green | Marsh |
| Navy with an orange core | A caldera |
| Red squares | The town |
| Teal cove with a brown bar | The harbour and its jetty |
| Small markers | Landmarks: a pale bar is a lookout, a brown boat is a wreck, a grey notch is a ruin, a blue dot is a spring, a tan triangle is a camp |

Every prompt tells the image model to use the guide only for the outline and where things go, and to draw real art.

## What happens next

Claude Code takes it from the saved PNGs:
- It traces each picture into vector shapes, keying out the white background and snapping colours to a small palette.
- It imports the result once with `rive svg` and hooks it into the island's chart slot.
- A port's harbour is lined up with the spot where ships anchor.

Tracing is free. If it can't keep the picture clean, Quiver's vectoriser (`rive illustrate --image`) is the fallback. That spends credits, so Claude Code will ask before using it.

---

## Lanternfall

`lanternfall` · port · temperate · attach `lanternfall-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Lanternfall, a lighthouse town that keeps a busy strait. Mild green grassland with two clumps of round deciduous trees in the west, and two low tan hills in the north-east and south-east. A small town of six or seven whitewashed houses with deep slate-blue roofs sits in the middle of the island. On the north-eastern headland, a tall white lighthouse with a red band and a glowing yellow lantern room is the island's landmark. A small stone signal cairn stands on the north shore. There is a little spring with a stone rim in the north-west. A harbour cove on the south-east shore has a wooden jetty, with a path up to the town.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real hills, trees and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Ashfall

`ashfall` · wild · volcanic · attach `ashfall-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Ashfall, an uninhabited, smoking cinder cone where nothing grows. A big charcoal volcanic cone fills the middle of the island, with a glowing ember-red crater like the volcano in Image 1 and a simple flat plume of pale grey smoke. Two smaller dark rock knolls lie to the west, and a low ash ridge to the north-east. The ground is bare ash grey and charcoal with black rock outcrops, and there are no trees and no grass. A small patch of glittering black glass lies in the south-west. A yellow sulphur vent sits on the slope. A dark lava-tube opening shows on the south-eastern flank, and a scorched black ship's keel lies on the south beach. Ochre-and-grey sand rims the shore. There are no buildings, no harbour and no dock.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real rock, the cone and the landmarks.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

---

## Glassport

`glassport` · port · temperate · attach `glassport-layout.png`. Today it borrows Verdant Cay's art.

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Glassport, the busiest trading port in the sea, famous for its glassmakers. Mild green land with round trees in the middle and south-west, and tan hills in the north and south-east. The town is the largest of any island: eight or nine cream-walled houses with sea-green roofs. Beside them stand two squat glassworks kilns, shaped like cones with chimneys, and, toward the harbour, a market square with a few striped awnings. A slim stone light-tower stands on the north-west shore. The cliffs on the west side are a pale, glassy blue-grey instead of slate. A broken ship's hull lies on the south beach. A harbour on the south-east shore has a long wooden quay and two jetties, with a road up to the town.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real hills, trees and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Saltwick

`saltwick` · port · marsh · attach `saltwick-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Saltwick, a low, flat salt-marsh island. Muted grey-green marsh with clumps of reeds covers the west and north-east, and a slow blue creek winds to the south-east shore. Low earth banks stand in for cliffs, so the island sits lower than the islands in Image 1. A grid of shallow white salt pans with thin earth walls lies east of the town. The town is six or seven small houses with straw-ochre thatched roofs, raised on wooden stilts, in the middle of the island. A small reed-cutters' camp stands in the north-east, and a spring is ringed by reeds. A harbour on the south-east shore has a low wooden jetty on stilts.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real marsh, salt pans and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Tern Haven

`tern-haven` · port · granite · attach `tern-haven-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Tern Haven, a windswept granite harbour on the edge of the open sea. Rounded pale-grey granite knolls and boulders cover the west and east, with thin grey-green turf between them and one small clump of wind-bent dark pines in the north. The town is six or seven sturdy grey stone houses with dark slate roofs, set in the middle. A granite harbour wall curves around a cove on the south-east shore, with a short wooden jetty. On the north-east shore, a tall rock stack is dotted with small white terns. The old ribs of a wreck lie on the south-east beach, and there is a small spring in the north-west hills.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real granite, trees and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Sablecove

`sablecove` · port · volcanic · attach `sablecove-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Sablecove, a smoky foundry town on a volcanic island. A dark charcoal mountain with a small cold crater rises in the north and north-west, and dark olive grass and low tan hills cover the rest. Unlike Image 1's ochre sand, the beaches here are black sand. The town in the middle is six or seven houses with rust-brown roofs. Beside them is a long foundry hall with two tall brick chimneys, each with a simple flat grey smoke plume. A small white steam vent rises in the north. A stone ash lookout stands on the north-east shore, and the ruin of an older foundry lies on the south-east side. A harbour on the south-east shore has a wooden jetty.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real rock, hills and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Highmoor

`highmoor` · port · alpine · attach `highmoor-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Highmoor, moorland farms under a cold peak. A snow-capped grey peak, like the one in Image 1, rises in the north with a stone cairn on top. Rolling moorland with patches of muted purple heather covers the rest. There are small fields divided by thin grey dry-stone walls, and a few tiny white sheep. Clumps of snow-dusted pines grow in the west and south-east. The town in the middle is six or seven farmhouses with dark moss-green roofs. A small blue tarn (mountain lake) lies north-east, below the peak, and a shepherd's stone hut stands in the west. A harbour on the south-east shore has a wooden jetty.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real mountains, fields and buildings.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Gull's Rest

`gulls-rest` · wild · granite · attach `gulls-rest-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Gull's Rest, an uninhabited, bare granite shoulder. Big rounded pale-grey granite hills cover most of the island, with thin patches of grey-green turf and one small clump of wind-bent dark pines in the north. The pale ribs and a broken spar of an old wreck lie on the west side, as if washed up long ago. Also on the island: a rain pool among the rocks, the remains of an old camp (a collapsed tent and a fire ring) in the south, a stone cairn in the west, and a gull-covered rock on the south shore. A small beach lies on the north side. There are no buildings, no harbour, no dock and no flag.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real granite and landmarks.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Brinewatch

`brinewatch` · wild · marsh · attach `brinewatch-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Brinewatch, an unclaimed, low marshy island ringed by sunken rocks. Muted grey-green marsh with reeds and a few dark tidal pools covers it, and two low tan hills rise in the north. On the northern hill stands a broken stone watchtower, its top half fallen. A few dark rocks stick out along the shore. A wrecked ship lies on its side on the south-east beach, and a large bronze bell half-buried in the mud lies near it. A rain hollow sits in the north-west, and an old wooden signal post stands on the south shore. There are no houses, no harbour and no dock.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real marsh, hills and landmarks.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Wrecker's Teeth

`wreckers-teeth` · wild · granite · attach `wreckers-teeth-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Wrecker's Teeth, a small, ominous island of broken stone. Jagged slate-grey rock spires, like broken teeth, stand all around its shore. The middle is a low granite hump with sparse grey-green turf. Two wrecked ships: a big hull with a gaping, toothy break lies stranded in the middle of the island, and a smaller one with a ship's bell lies among the south-east rocks. A ramshackle wreckers' camp of tents sits in the south. In the south-west is a salvage shed built from old ship timbers, with crates and coiled rope. A tall pointed rock marks the north. There are no proper houses, no harbour and no dock.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real rock, wrecks and the camp.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

## Fernholm

`fernholm` · wild · verdant · attach `fernholm-layout.png`

```text
I've attached two images. Image 1 is a style reference: three islands from my game. Image 2 is a rough layout for a new island. Draw ONE new island in exactly the style of Image 1, arranged like Image 2.

STYLE (match Image 1 closely): flat vector illustration, like a hand-drawn board-game map piece. High three-quarter view from the south: the top of the island is seen from above, and the cliffs along its south and east edges show as slate-grey rock faces. Bold dark navy outlines (#192D49) of even width around every shape. Flat colour fills, each with at most one lighter and one darker tone, lit from the upper left. No gradients, texture, noise, blur or painterly brushwork. Chunky, simple shapes that stay readable when the island is shown small. Muted, slightly warm colours that sit with Image 1: sage and olive greens, ivory, ochre sand, slate grey, navy ink.

THE ISLAND: Fernholm, a lush, unsettled island of fern forest. Dense forest of big tree ferns, with feathery fronds in two shades of green, covers the middle and east. A clear blue stream runs from a spring in the middle down to the south shore, and a small marshy pond lies in the south-west. A tan hill rises in the north with a wooden lookout platform built high in a tree. A small moss-covered ruined stone chapel sits in the south-east. A few tents of a fern-hunters' camp stand in a clearing in the west. A quiet little beach lies on the south shore. There are no houses, no harbour and no dock.

LAYOUT: follow Image 2 loosely, only for the outline and where things are (north is up). Make the coastline more irregular than the guide, with small coves and headlands, like Image 1. The flat blobs and markers in Image 2 are placeholders: draw real forest and landmarks.

OUTPUT: one wide 3:2 landscape image. Centre the island and make it fill about 80% of the width. Use a plain pure white background. Include no water, waves or sea, no shadow on the background, no text, labels, compass, frame or border, and no people. Nothing else in the image.
```

# Brief for the sim agents: the Tier 1 sea becomes the geography

**Date:** 2026-12-08 · **From:** the app side · **Owner of the change:** the sim agents (`src/sim`)

The chart is now the Tier 1 sea of the real-app plan: one 64000 × 40000 sea, fourteen islands (nine ports, five wild shores), named waters, shoals, deep basins, and twelve trade lanes between the ports. It lives in [`src/world/atlas.ts`](../../src/world/atlas.ts), and `tests/atlas.test.ts` pins it. The app draws every ship on the lanes. The sim still uses its own 100-unit grid, which does not match: Cinder Key is south-west on the chart and east in the sim, and Glassport sits beyond the Northern Shoals on the chart but in the middle of the sea in the sim. This is the plan's Phase 1 item "the atlas becomes the sim's geography". Nothing in `src/sim` was changed from the app side.

## What the atlas gives you

- `WORLD_ATLAS.islands`: id, name, `kind` (`port` or `wild`), `position` in world units, and `settlementIds`. A port's settlement id is its island id.
- `seaRoute(atlas, fromId, toId)`: the shortest passage between two ports over the lanes, dock to dock. It returns `legs` (lane ids, with direction), `stages` (waters, lane, waters, and so on), `points`, `length`, `laneLength` and `watersLength` in world units, or `undefined` when no lane joins them. This is the path the chart draws a ship on. Since the owner accepted [three map states](three-map-states.md), lanes run gate to gate between island waters; [Ships in time](sim-brief-ships-in-time.md) covers what that asks of the sim.
- `projectAtlas(facts)` (served at `GET /api/atlas`): version 2 now also carries `lanes`, `shoals`, `deeps`, and an `inWorld` flag per island. A charted port the world has not seeded reads `inWorld: false`, and the phone shows it as "Not yet open" and sends no order.

## What we ask of the sim

1. **Seed the five new ports** in the Tier 1 scenario with these ids: `lanternfall`, `saltwick`, `tern-haven`, `sablecove`, `highmoor`. Factions, garrisons, markets and captains are yours to decide. The atlas only says where they are.
2. *Superseded on 2026-12-08 by [Ships in time, not ticks](sim-brief-ships-in-time.md): passages now run on a real-time lane clock, not in ticks. The original ask stays below for the record.* **Passage distance from the lanes, not the straight line.** Replace the Euclidean `distanceBetween` for travel with the route length: `seaRoute(WORLD_ATLAS, from, to).length / 600`. The divisor keeps today's pace: Crown Harbor to Verdant Cay becomes 48.8 against 47.5 now. With `travelDuration`'s `distance / 11`, the longest passage (Tern Haven to Highmoor) is 11 watches at navigation 0. Two consequences are intended. Glassport is far from the Crown, because the Northern Shoals force the passage round by Lanternfall and the Glass Strait. And no passage crosses a shoal.
3. **Positions, if the sim keeps them.** If `settlement.position` stays on the 100-unit grid for other rules (battle ordering, `ALLIANCE_NEAR`), take it from the atlas as `x / 640, y / 400`. The column is below. Better still, read proximity from route lengths, so "near" means near by sea.
4. **Keep the chart's progress honest.** Until ships run in time, the app places a ship along the passage by `progress`, where progress is `1 − remainingTicks / totalTicks`, weighted so the live waters stages pass quickly. If the sim ever reroutes a ship mid-passage, say so in `travel`, because the app will otherwise draw her on the original lanes.

No sim change is needed for the chart to keep working. Until these land, the four seeded ports sail at today's sim distances along the atlas lanes, and the five new ports show as charted but closed.

## Passages by the lanes

Dock to dock at 1×: the lanes at `LANE_RATE` (10 units a second), the waters at `LIVE_RATE` (200). The route is the one with the shortest open-sea distance, so it may pass through more waters to save lane time.

| From | To | Lanes | Lane (units) | Waters (units) | Minutes at 1× |
| --- | --- | --- | ---: | ---: | ---: |
| Crown Harbor | Verdant Cay | cay-passage | 20168 | 10288 | 34 |
| Crown Harbor | Cinder Key | highmoor-road, west-run | 9295 | 26596 | 18 |
| Crown Harbor | Glassport | crown-run, glass-strait | 27767 | 22243 | 48 |
| Crown Harbor | Lanternfall | crown-run | 19633 | 14496 | 34 |
| Crown Harbor | Saltwick | highmoor-road, west-run, sable-run, salt-road | 28218 | 43994 | 51 |
| Crown Harbor | Tern Haven | highmoor-road, west-run, sable-run, salt-road, windward-run | 34451 | 53238 | 62 |
| Crown Harbor | Sablecove | highmoor-road, west-run, sable-run | 14728 | 35097 | 27 |
| Crown Harbor | Highmoor | highmoor-road | 6958 | 12783 | 13 |
| Verdant Cay | Cinder Key | ember-passage | 11893 | 14725 | 21 |
| Verdant Cay | Glassport | verdant-run, glass-strait | 20270 | 17285 | 35 |
| Verdant Cay | Lanternfall | verdant-run | 12136 | 9538 | 21 |
| Verdant Cay | Saltwick | southern-run | 11388 | 12112 | 20 |
| Verdant Cay | Tern Haven | southern-run, windward-run | 17621 | 21356 | 31 |
| Verdant Cay | Sablecove | ember-passage, sable-run | 17326 | 20359 | 31 |
| Verdant Cay | Highmoor | ember-passage, west-run | 14230 | 21668 | 26 |
| Cinder Key | Glassport | ember-passage, verdant-run, glass-strait | 32164 | 27654 | 56 |
| Cinder Key | Lanternfall | ember-passage, verdant-run | 24029 | 19907 | 42 |
| Cinder Key | Saltwick | sable-run, salt-road | 18923 | 21411 | 33 |
| Cinder Key | Tern Haven | sable-run, salt-road, windward-run | 25156 | 30655 | 44 |
| Cinder Key | Sablecove | sable-run | 5433 | 12514 | 10 |
| Cinder Key | Highmoor | west-run | 2337 | 17826 | 5 |
| Glassport | Lanternfall | glass-strait | 8134 | 11414 | 15 |
| Glassport | Saltwick | glass-strait, verdant-run, southern-run | 31659 | 20860 | 55 |
| Glassport | Tern Haven | east-reach | 29539 | 11184 | 50 |
| Glassport | Sablecove | glass-strait, verdant-run, ember-passage, sable-run | 37597 | 33288 | 65 |
| Glassport | Highmoor | glass-strait, verdant-run, ember-passage, west-run | 34501 | 34598 | 60 |
| Lanternfall | Saltwick | verdant-run, southern-run | 23524 | 13114 | 40 |
| Lanternfall | Tern Haven | verdant-run, southern-run, windward-run | 29757 | 22358 | 51 |
| Lanternfall | Sablecove | verdant-run, ember-passage, sable-run | 29463 | 25541 | 51 |
| Lanternfall | Highmoor | verdant-run, ember-passage, west-run | 26366 | 26851 | 46 |
| Saltwick | Tern Haven | windward-run | 6233 | 13026 | 11 |
| Saltwick | Sablecove | salt-road | 13490 | 12220 | 24 |
| Saltwick | Highmoor | salt-road, sable-run, west-run | 21260 | 35225 | 38 |
| Tern Haven | Sablecove | windward-run, salt-road | 19723 | 21465 | 35 |
| Tern Haven | Highmoor | windward-run, salt-road, sable-run, west-run | 27493 | 44469 | 50 |
| Sablecove | Highmoor | sable-run, west-run | 7770 | 26327 | 15 |

## Ports

| Id | Name | World position | On the sim's 100 grid (÷640, ÷400) |
| --- | --- | --- | --- |
| `crown-harbor` | Crown Harbor | 13000, 10500 | 20.3, 26.3 |
| `verdant-cay` | Verdant Cay | 30500, 24500 | 47.7, 61.3 |
| `cinder-key` | Cinder Key | 11500, 30500 | 18.0, 76.3 |
| `glassport` | Glassport | 51000, 8500 | 79.7, 21.3 |
| `lanternfall` | Lanternfall | 39500, 15000 | 61.7, 37.5 |
| `saltwick` | Saltwick | 43500, 33000 | 68.0, 82.5 |
| `tern-haven` | Tern Haven | 57500, 33500 | 89.8, 83.8 |
| `sablecove` | Sablecove | 23500, 35000 | 36.7, 87.5 |
| `highmoor` | Highmoor | 5600, 21000 | 8.8, 52.5 |

## Tests that will tell you

- `tests/atlas.test.ts`: lanes join ports only, every port reaches every other, no lane crosses a shore or a shoal, and no lane enters waters other than its own two ends.
- `tests/atlas.test.ts`, "the prototype world has a shore for every settlement": it fails if the sim seeds a settlement the atlas has no shore for.

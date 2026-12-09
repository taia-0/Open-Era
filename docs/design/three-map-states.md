# Three map states: the atlas, island waters, island terrain

**Status: accepted by the owner, 2026-12-08.** The owner set the vision, and this document turns it into geography, clocks, ownership and a build order. The owner accepted decisions 10–14 (§7) as recommended. They revise decisions 1 and 6 and reverse decision 3 of the [real-app plan](real-app-plan.md) §6, which now points here. As with the plan, the sim agents own how the sim side is built and measured; the ruling settles what is wanted, not the constants.

## 1. The vision

The owner's words, 2026-12-08:

- **Trade routes from island to island** run on a slower clock, so travel takes minutes to hours. Ships cannot intercept other ships. Ships stop before entering island waters.
- **Island waters** begin where a ship arrives near an island. They run on a live clock, so a ship crosses them in seconds to minutes. Ships can intercept other ships. This is how a ship gets from a trade route to the island.
- **The island** behaves as it does today: terrain you can walk and interact with.

So the game has three map states:

| State | What it is | Clock | Who you meet | Today's code |
| --- | --- | --- | --- | --- |
| **World atlas** | The whole sea: islands, waters rings, trade lanes, ships on passage | Lane clock: minutes to hours | Nobody. Lanes are safe passage | The chart (`viewLevel 0`), zoomed out |
| **Island waters** | One island and the sea around it, out to the waters edge | Live clock: seconds to minutes | Every ship in these waters. Interception happens here | New. Closest today is the chart zoomed in on one island |
| **Island terrain** | The island's own map | Walking pace | Who is in port, and the sites | The island map (`viewLevel 1`) |

## 2. Geography

**Island waters.** Each island gets a waters zone: an ellipse 1.6 times its hit shape, with radii of 0.88w and 0.64w for an island w units wide. Across, that runs from about 14,400 × 10,500 units round Crown Harbor down to 7,000 × 5,100 round Wrecker's Teeth. At 1.6 no two waters touch on the Tier 1 sea, but at 1.7 Gull's Rest and Wrecker's Teeth overlap. A test pins this.

**Gates.** A trade lane now ends where it crosses the waters edge, not at the harbour. That crossing is the lane's gate at that island. The stretch from gate to harbour is sailed live. Today a lane runs to the "roads" just off the dock (`chartRoads`, 0.5w south of the island's centre). Those roads lie inside the new waters, so lanes get shorter, not longer.

**Lanes stay out of other islands' waters.** A lane may enter only the waters at its two ends. Otherwise a ship on a safe lane would cross live, contested water. Today only one lane breaks this: the West Run passes through Ashfall's waters and has to be rerouted. Lanes still keep clear of shores and shoals, as now.

**Transit.** A voyage of several lanes passes through the waters of every port on the way. Crown Harbor to Glassport is the Crown Run, then Lanternfall's waters, then the Glass Strait. Crossing those waters takes seconds on the live clock, and it is the one place on the voyage where a ship can be caught. This is the point: whoever holds Lanternfall controls the Glass Strait.

## 3. Clocks

There are three clocks. The world clock is unchanged; the other two are new.

| Clock | Runs | Rate at 1× (a dial, like the world clock) | What it covers |
| --- | --- | --- | --- |
| **World** | Pace C, one tick = 4 h (decision 1) | Unchanged | Politics, economy, sieges, aging, the briefing |
| **Lane** | Real time | ~10 world units a second | Passage along the open part of a lane, gate to gate |
| **Live** | Real time | ~200 world units a second | Ships inside island waters |

**What the lane rate gives on the gate-to-gate lanes.** Counting only the open sea between gates, a lane takes 4 minutes (the West Run, where Highmoor's and Cinder Key's waters nearly meet) to 49 minutes (the East Reach). Crown Harbor to Glassport is about 48 minutes, dock to dock. The longest voyage, Glassport to Sablecove, takes four lanes and about 65 minutes, three transits through waters included. Every passage is tabled in [the Tier 1 geography brief](sim-brief-tier1-geography.md#passages-by-the-lanes).

**What the live rate gives.** From the dock to a gate takes 14 to 75 seconds, and passing through a port's waters between two lanes 10 to 77 seconds.

**Lanes no longer take ticks.** Under pace C, a voyage of under two hours is less than half a tick. So a passage can no longer be measured in ticks as `travelDuration` does today. It needs a departure time and an arrival time on the lane clock. This is the largest sim change here (§5).

## 4. Rules

- **On a lane, nobody can be caught.** Ships on a lane can see each other (today's sea sightings stay) but cannot act on each other. Nothing interrupts a passage except arriving.
- **A passage ends at the gate.** The ship holds at the edge of the destination's waters. Its captain's standing order then applies. The default is "make port": sail live to the harbour. The others are "pass through" (sail to the gate of the next lane) and "hold" (stay at the gate). A captain who is watching can take the helm instead.
- **In waters, anyone can be caught.** A ship can steer for another ship. When it closes to contact range, that is an interception. The target can run for the harbour or for a gate; a ship that reaches a gate and starts its lane is safe. What an interception leads to is decision 12.
- **What you see.** In waters where you have a ship, you see every ship there, live. Everywhere else, the intelligence rule holds as now: your own ships exact, others as dated sightings. You can open the island waters state only where you have a ship, or a port you hold.
- **The island terrain** keeps today's walk and landmarks (decision 14).

## 5. Who builds what

| Piece | Where | Owner |
| --- | --- | --- |
| Waters, gates, the lane rule, tests | `src/world/atlas.ts`, `tests/atlas.test.ts`, the Luau block | App side |
| Three-state navigation; the waters view with live sailing, gates, holding and the harbour; waters rings on the atlas | `app/world.luau`, `src/world/navigation.ts`, the Kotlin host | App side |
| A ship's place: in harbour, in waters, or on a lane. Lane travel by departure and arrival time. Standing orders at the gate. Passage cost and provisions by time rather than ticks | `src/sim` | Sim agents, by brief |
| The live waters layer: positions, steering orders, contact detection, a per-waters stream | New `src/waters`, run by the server | App side builds the movement; the sim owns what contact means |
| Interception outcomes | `src/sim` | Sim agents |

The server is the authority for waters, because an interception between two players has to be decided in one place. The phone predicts its own ship's steering and draws everyone else from the stream.

## 6. Build order

1. **Atlas.** Add waters and gates, reroute the West Run, and add the tests: no two waters overlap, every lane ends on a gate, and no lane enters waters other than its own two ends. This is small and safe under any ruling below. *Done 2026-12-08:* `islandWaters`, `laneGate`, `watersPath` and passage `stages` in `src/world/atlas.ts`, pinned by `tests/atlas.test.ts`. The chart draws the waters edges, a buoy at each gate, and sails ships dock to gate, gate to gate, gate to dock.
2. **Three states on the phone, offline first.** The waters view sails live in the preview build, with gates, holding at a gate, the harbour and preview ships. The atlas draws the waters rings. The terrain is today's island map. `viewLevel` keeps 0 for the atlas and 1 for the terrain, and gains 2 for waters, so the existing bindings do not change. *Done 2026-12-08:* `openWaters`, `closeWaters` and `watersCamera` in `src/world/navigation.ts`, mirrored in `app/world.luau`. A voyage runs as stages: live out of the home waters, the lane on the atlas, a hold at the far gate, then make port. The waters open from your own port's card or by zooming in over the ship, and close by zooming out or "Open the chart". The preview runs both clocks at 1500 units a second so a voyage can be watched. Checked headless (`npm run mobile:check`) and on the Pixel 8 Pro, offline.
3. **Sim: ships in time, not ticks.** A ship is in harbour, in waters or on a lane. Lane passages run on the lane clock, and standing orders apply at the gate. This needs a brief for the sim agents, which replaces item 2 of [the Tier 1 geography brief](sim-brief-tier1-geography.md); its item 1, seeding the five new ports, stands. *Brief written 2026-12-08:* [Ships in time, not ticks](sim-brief-ships-in-time.md).
4. **The live waters layer on the server**, with steering orders from the phone and the per-waters stream (the Phase 1 "snapshot plus a per-player stream" item).
5. **Interceptions:** the rule (decision 12) and its screens.

The port sheet, trade and the rest of Phase 1 continue alongside. None of them depend on this.

## 7. Decisions

**Owner ruling, 2026-12-08: decisions 10–14 accepted as recommended.**

10. **The lane clock.** Recommendation: lanes run in real time at about 10 world units a second, as a dial like the world clock: 11–52 minutes a lane, about 75 minutes for the longest voyage. The world clock stays at pace C for everything else. *Revises decision 1*, which made passages a matter of ticks (a neighbour voyage was 16–20 hours).
11. **The live clock and its authority.** Recommendation: about 200 world units a second; the server decides every ship's position in waters; you can open waters only where you have a ship or hold the port.
12. **What an interception leads to.** Recommendation: an encounter fought out live in the waters, in a minute or two, with the sim's strengths deciding it (escape, capture, damage). Port battles and sieges stay on the world clock. *Revises decision 6* for fights at sea only. The alternative is that contact opens today's battle, at one phase a tick: a chase that takes seconds, then a fight that takes half a day.
13. **Arriving while away.** Recommendation: the ship holds at the gate, and the standing order applies after a short hold, or at once when its captain is offline. Make port is the default. As with battles (decision 6), a deputy default answers an interception when nobody does.
14. **The island terrain.** The owner's vision keeps today's walk and landmarks. *Reverses decision 3* (the island becomes the port). Recommendation: walking stays on the phone, landmark actions become server orders, and who is in port still shows by the town, as decision 3 described.

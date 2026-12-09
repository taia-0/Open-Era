# Brief for the sim agents: ships in time, not ticks

**Date:** 2026-12-08 · **From:** the app side · **Owner of the change:** the sim agents (`src/sim`)

The owner accepted decisions 10–14 in [Three map states](three-map-states.md). Ships now cross the sea on two real-time clocks, while the world clock stays at pace C (one tick = 4 h) for politics and the economy. This brief is what the sim needs for that. It replaces item 2 of [the Tier 1 geography brief](sim-brief-tier1-geography.md) (passage length from the lanes, in ticks). Item 1 there, seeding the five new ports, stands. As with every ruling, you own how this is built and measured; the numbers below are starting dials, not constants to defend.

## What the atlas gives you now

All in [`src/world/atlas.ts`](../../src/world/atlas.ts), pinned by `tests/atlas.test.ts`:

- **Island waters:** `islandWaters(island)`, an ellipse round every island (radii 0.88w × 0.64w). No two touch. `watersAt(atlas, point)` names the waters a point is in.
- **Gates:** every lane runs from a gate on one port's waters edge to a gate on the other's (`laneControlPoints`), and enters no other waters.
- **Passages:** `seaRoute(atlas, from, to)` returns `stages`: the first port's waters, a lane, the waters of each port passed through, and so on to the last port's waters. It also gives `laneLength` (open sea between gates) and `watersLength` (inside waters).
- **Clocks at 1×:** `LANE_RATE = 10` and `LIVE_RATE = 200` world units a second, and `passageSeconds(route)`. Crown Harbor to Glassport is about 48 minutes; a single lane takes 4 to 50.

## What we ask of the sim

1. **A ship's place is one of three.**
   - **In harbour** at a settlement, as `locationId` is today.
   - **In waters** of an island. The sim records which island. Where the ship is inside them belongs to the live waters layer (below), not to the sim.
   - **On a lane:** the lane id, its direction, and a departure and arrival time on the lane clock.
2. **Lane passages run on the lane clock.** A lane takes `stage.length / LANE_RATE` seconds at 1×, scaled by the lane dial. Navigation skill may shorten it, as it shortens `travelDuration` today. A voyage of several lanes is lane, waters, lane: the ship crosses each port's waters on the way. Most arrivals fall between world ticks, so the engine needs arrivals at any time, not only on a tick. For example, a queue of due arrivals that the server applies when they come due, stamped with their real time.
3. **Standing orders at the gate (decision 13).** A passage ends at the far gate, where the ship holds. Then her standing order applies: **make port** (the default), **pass through** to the next lane, or **hold**. It applies after a short hold, about 30 seconds at 1×, or at once when her captain is offline.
4. **Costs by time.** Provisions burn by time aboard, not per tick. A 48-minute passage under pace C is about a fifth of a tick. The passage charge goes with the lanes sailed.
5. **Interceptions (decision 12).** In waters, one ship can close on another. When the live layer reports contact, the sim decides the encounter. It is fought out live in a minute or two, with the sim's strengths deciding escape, capture or damage, and the result is ordinary world events. A deputy default answers for a captain who is not there (decision 6's rule). Port battles and sieges keep today's one-phase-a-tick rule.
6. **Sea sightings stay.** Ships on a lane can see each other but cannot act on each other.

## What the app side builds, and the seam between us

- **The live waters layer** (new, `src/waters`, run by the server). It holds positions, steering orders from phones, the NPC autopilot along `watersPath` (harbour to gate, gate to gate), and contact detection. It is the authority for where a ship is inside waters.
- **The seam.** The layer reports `contact { islandId, pursuerId, targetId, at }` to the sim and reads back the encounter's outcome. The sim tells the layer when a ship enters waters (a lane arrival at a gate, or leaving harbour) and when she leaves them (reaching a gate to start a lane, or making port). We will propose exact shapes once the sim has its three places.
- **The phone** draws the atlas from the lane clock, and the waters from the live layer's stream.

## Tests that will tell you

- `tests/atlas.test.ts`: waters never touch, lanes run gate to gate and enter no other waters, and waters paths stay inside their waters and off the shore and shoals.
- "The prototype world has a shore for every settlement" fails if the sim seeds a settlement the atlas has no shore for.

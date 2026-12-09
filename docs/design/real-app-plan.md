# The real app: scale, picture, and how it plays

**Status: Accepted by the owner, 2026-12-07.** Written 2026-12-07 by Claude Code on `feature/world-atlas-island-maps`, after reading the design record, `src/sim`, the player API, and the Android/Rive client. The owner accepted decisions 1–8 in §6 as recommended; decision 9 (audience) stays open. Nothing in Phases 1–4 is built yet.

## 1. Where things stand

### 1.1 The world the simulation agents built

Cursor and Codex have run the simulation as a measured process. Each layer gets:
- a spec on a `docs/*` branch, with a harness and 13 seeds × 1,200 ticks of measurements;
- Lead rulings;
- golden hashes that pin determinism;
- a flag that stays off until it is ruled.

`src/sim` is about 15,600 lines. The last merge to `main` is #207 (human contracts, 2026-11-27). Everything after that is specs on branches.

| | Today |
| --- | --- |
| Scenario | `four-island-pressure-test`: 2 factions (World Government, Free Tide Compact) plus unaffiliated, 4 settlements (population 6,400–18,000), **30 named characters**, 1 human player (Mara Vane, World Government command holder) |
| Clock | 6 ticks per world day, 4 world hours per tick. The aging year is ruled at 180 ticks (30 world days); the check-in briefing looks back 180 ticks. The server has no clock: `POST /api/advance` moves time when a client asks |
| Always on | Economy (4 goods, markets, prices, passage, leader-set tax), parties and troops, immediate and 3-phase major battles with retreat windows, surrender and claim, garrison regrowth, captivity, escape, ransom and debts, standing orders (accept, refuse, deviate, report, confirm), reporting officer and check-in briefing, command seat and captive cover, governor, secession and breakaway tax, aging and death, skill progression, desertion, exile recovery, per-port news ledgers, supply contracts, conversations with scheduled replies, survey, party and sea sightings |
| Built, **off by default** | Occupation, alliances and pacts, port purchase, lifecycle (captains retire, return, are promoted), secession aftermath. The [defaults-on proposal](defaults-on.md) is waiting on a ruling |
| Opt-in AI | Language-model decision pickers (Free Tide, World Government), social picker, triage, feed reasons, all with call and spend caps. Speech is deterministic |
| Spec only | Negotiated transfer, NPC-initiated threads, directed relationships, human contracts, engine hygiene, state prune, UI cards v1 |

The world is genuinely political and alive. Ports change hands, seats pass to covers, captains defect, retire and die, and factions secede and ally. **The phone sees almost none of it.** The dashboard server calls `runTick(world, { liveSession: true })`, so a live session gets engine defaults, and the five layers that make the politics move are off ([client-readiness](client-readiness.md)).

The most complete player surface is the local web dashboard (`src/dashboard/index.html`). It shows trade, progression, secession, the combat forecast, parties present, direct command, order amendment, captive reading, and standing orders. The player API behind it is one projected object (`GET /api/state`) with careful visibility rules (`visibility.ts`): exact for owned assets, dated estimates for foreign ones, and null for unknown. That projection is the most valuable asset the app can build on.

### 1.2 The app

`app/` is one 1280 × 640 Rive artboard with a 1,380-line Luau script, hosted by a 460-line Kotlin shell. It proves:
- Rive can carry the look on a phone: chart pan and zoom, card states, eight-way ship and captain facings, and six island maps.
- The Kotlin shell can drive the player API over USB.
- Art can be produced at scale without credits: Three.js models are toon-rendered, traced to SVG and imported into Rive, and the atlas feeds a generator that does the same.

### 1.3 Verdict: the current app is a proof of concept

Three things make it a demo rather than the game:

1. **It simulates instead of showing.** The ship sails at 900 units/s on the client, and the captain walks to landmarks. Neither exists in the sim. The sim has no position inside an island, sites are not sim objects, and a voyage is `fromId → toId` plus ticks remaining.
2. **The geography lives in three places at three scales:**
   - sim positions on a 100-unit grid (`scenario.ts`), from which travel time is computed;
   - the 32,000 × 20,000 atlas (`src/world/atlas.ts`);
   - a pasted copy of the atlas in `world.luau`.

   This cannot grow to 50 islands.
3. **It shows a sliver of the world.** The app shows gold, supplies, crew, morale and journal lines. The sim knows orders, reports, contracts, debts, seats, taxes, diplomacy, sightings and intelligence ages. The app also has one hard-coded player, a manual clock and a debug APK.

What carries over to the real app: the art direction, the Rive components and art, the generators, the Kotlin host, and the island maps as backdrops.

## 2. Scale

### 2.1 Time comes first

Every other number depends on how long a tick is in real time. The vision says one real month is one world year, and the sim has ruled the year at 180 ticks.

| Pace | Tick | World day | Neighbour voyage (4–5 ticks) | Major battle (3 phases) | Forced release (14 world days) | One 1,200-tick tuning run |
| --- | --- | --- | --- | --- | --- | --- |
| A | 20 min | 2 h | 1.5 h | 1 h | 28 h | 17 days |
| B | 1 h | 6 h | 4–5 h | 3 h | 3.5 days | 50 days |
| **C** | **4 h** | **1 real day** | **16–20 h** | **12 h** | **14 days** | **200 days** |

**Recommendation: C as the design pace, with the server clock as a dial.** C is the only pace where all of these agree:
- the vision's "one real month is one world year";
- the ruled 180-tick year;
- the sim's per-day numbers: 6 ticks a day, an 18-tick raid cooldown (3 days), regrowth at most daily, and the 180-tick check-in window.

It also suits phone play. A major battle's retreat windows are hours apart, so a human can answer a push notification. A crossing is something you set before bed. Playtests run with a multiplier (B or faster), because nobody can tune at C. Under C the world moves 6 times a day. A twice-daily check-in sees 2–3 ticks and about 300 events at today's density. That is exactly what the exception-first briefing is for.

### 2.2 World size

The vision is hundreds of humans and hundreds of named autonomous characters. Today's ratio is about 7 named characters per settlement. Keep about 8 per settlement and grow in tiers:

| Tier | Regions | Islands (settled / wild) | Factions | Named NPCs | Humans | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| 0, today | 1 | 6 (4 / 2) | 2 | 30 | 1 | Pressure test |
| **1, one sea** | 1 | 14 (9 / 5) | 3–4 | ~80 | 5–20 | First real playtest |
| 2, alpha | 4–6 | 60 (35 / 25) | 5–8 | ~300 | 50–100 | Politics at scale |
| 3, vision | 8–12 | 120–200 | open | hundreds | hundreds | Persistent server |

Wild islands carry exploration and the deferred content: lost-tech guardians, schools and ruins. Settlements carry politics. Event volume grows with characters: about 135 events a tick at 30 named characters, roughly 1,300 at 300. The state-prune and engine-hygiene specs need to land before Tier 2.

### 2.3 Map units and zoom

One geography, owned by the server. Atlas world units become the sim's positions, and travel time is computed from atlas distance. The client draws what `/api/atlas` and `/api/state` say.

| Level | Width on screen | What it is for | Drawn |
| --- | --- | --- | --- |
| World | All regions (Tier 2 ≈ 100,000 units) | Who holds what | Region names, faction-tinted sea around held ports, your parties, alert badges. No island detail |
| **Sea (normal)** | ≈ 10,000–12,000 units: 2–4 islands, as the vision asks | Daily navigation | Chart island art, names, ships you know of, routes, port badges |
| Island | A 16,000 × 11,000 local map, fit up to 8× | One port in depth | The generated island map, who is in port, and sites |
| Panels | Over any level | Decisions | Inspection, forecast, orders, inbox, faction |

A region is about today's whole chart with 10–14 islands. Since 2026-12-08 the chart is the Tier 1 sea: 64,000 × 40,000 with 14 islands, named waters, shoals and twelve trade lanes (`src/world/atlas.ts`).

## 3. Visual representation

### 3.1 What the sea shows

The vision's rule stands: **islands and ships are the only sea objects.** Everything the map draws obeys the intelligence rule. What you own is exact; foreign things are dated estimates; unknown things show as unknown.

- **Ships.** Your parties sit on their real voyage legs, interpolated between ticks with an ETA. Faction mates draw the same way. Rival ships appear only as sightings, from the sea-sightings rows and the parties anchored at a port you surveyed. A sighting is drawn faded by its age and never moves past its last known point.
- **Ports.** Each port carries the holder's flag colour and one badge for its worst state: battle, siege or occupation, shortage, secession, or stale intelligence.
- **Politics on the map.** Held ports tint the sea around them in faction colours. A pact draws a thin line between capitals. Secession and capture flash once when you next open the map, and the briefing explains them.

### 3.2 The island view becomes the port

The island map stays as the backdrop. The walk-to-landmark loop is retired, because the sim has no position inside an island.
- **The town shows who is there.** Named characters present at the port appear as chibi tokens by the town, and a tap opens their card. Ships at anchor are drawn in the harbour: yours exact, others as sighted.
- **Sites become sim objects** when exploration lands: ruins, wrecks, guardians and schools. Until then they are labels on the art.
- **The inspection sheet** slides over the map: production, population, defense, the market, parties present, owner, governor, tax, occupation, and the port's news ledger.

### 3.3 Art at scale comes from generators, not drawing

| Subject | How | Cost per new item |
| --- | --- | --- |
| Named characters (hundreds) | A modular Three.js chibi kit (body, coat, hat and kit, coloured by faction, archetype and rank, seeded by character id), toon-rendered to five facings plus a card bust, always faceless | Zero credits; seconds |
| Ships | The sloop pipeline extended to two or three hull classes, with faction sails and flags | Once per class |
| Islands | The world generator places each island and writes its coast, terrain and sites. `tools/islandmap` draws its map, and a lighter pass draws its chart art | Seconds per island |
| UI | Rive components on the existing palette (ivory panels, navy ink, teal actions, gold emphasis) | Hand-built once |

**Two budgets need to be set now:**
- **File size.** One island map is 0.9–1.7 MB of `.riv`. Sixty islands cannot ship in one file, so each island's art becomes its own `.riv`, fetched on first visit and cached. *Checked 2026-12-09:* rive-android 11.17 can hand an artboard from a second file to the chart through a view-model artboard property bound to a `NestedArtboard`. Luau cannot draw it, so the map would sit under the script, placed by numbers the script publishes. A spike is still needed.
- **Frame rate.** Today's maps render at about 70 fps on a Pixel 8 Pro, against 120 on the chart. The target should be at least 60 fps on a mid-range phone. That means level-of-detail passes in the generator: merged paints, fewer forest edges, and a chart-detail version at low zoom.

## 4. How the app should work

### 4.1 The check-in loop

The vision's short check-in is the whole product:

1. **Open on the briefing**, not the map. It lists exceptions first: attacks, shortages, refusals, reports awaiting a signature, offers, replies, and intelligence gone stale. Each item has one action.
2. **Act.** Sign, reply, set a course, trade where you stand, issue or amend orders, set the tax, accept or refuse an offer. Each action shows its quote and its consequence before you commit.
3. **Leave.** The world runs. Push notifications arrive only for decisions with a deadline: a retreat window, a surrender offer, a contract about to expire, or a captain asking for orders.

New players start unaffiliated, as the vision says. That means a captain with a sloop in a neutral port, not the World Government's command holder. The Mara Vane start remains a developer scenario.

### 4.2 Screens

| Surface | Purpose | Data today | In the POC |
| --- | --- | --- | --- |
| Briefing | The check-in | `briefing` on `/api/state` | Journal lines only |
| Sea map | Navigation and awareness | `/api/atlas`, settlement and character projections, sea sightings | Yes, with client-side sailing |
| Port | Inspection, market, who is here | Settlement projection, market quotes, parties present, news | Card with three facts |
| Combat forecast and phase report | Commit, then continue or retreat | Forecast and battle state | No |
| Party | Crew, troops, supplies, orders | Own character card, `party` | Captain card |
| Captains and orders | Delegation | `standingOrders`, reports, the confirm, amend and cancel commands | No |
| Faction | Seat, governor, treasury, tax, ports, diplomacy, secession | `factions[]`, `seatSummary`, diplomacy | No |
| Inbox | Threads and cards | `conversations`, contracts, debts (UI cards v1) | No |
| News | What the port knows | Per-port ledgers | No |

### 4.3 Architecture

- **The server is the authority, with a real clock.** A scheduler ticks at the configured pace, and `/api/advance` becomes a developer tool. Clients never simulate. They interpolate ships between ticks and show quotes the server computed.
- **Snapshot plus stream.** `GET /api/state` stays the snapshot. A per-player event stream (WebSocket or server-sent events, through the same visibility projection) replaces polling, and push notifications ride on it.
- **One geography.** The sim reads positions and travel distances from the atlas. The atlas grows into a generated world file served by `/api/atlas`. Nothing is pasted into client code.
- **The client splits by job.** The Kotlin host plus Compose own the data-dense, text-heavy screens: briefing, inbox and composer, lists, forms. Rive owns the map, the art, and the animated components embedded in those screens. Luau is good at the map and poor at scrolling text and keyboard input. **The map stays a Rive script, fed by the host through view-model lists** (spike below).

**Spike result, 2026-12-07: a host-fed list reaches the map script, at scale.** The test was temporary and was reverted; the evidence is kept.
- **Setup.** A `MapPin` view model (`x`, `y`) and a `pins` list property on `WorldUi`. `world.luau` read `ui.pins`, using `length` and `pins[i]:getNumber('x')`, and drew one dot per item on the chart.
- **Headless.** The two pins declared in the file drew.
- **On the Pixel 8 Pro** (rive-android 11.17.0, Compose API):
  - The host appended three pins with `ViewModelInstance.fromFile(file, ViewModelInstanceSource.Blank(ViewModelSource.Named("MapPin")))` and `vm.appendToList("pins", pin)`, and all five drew.
  - Eight seconds later, `setNumber` moved one pin and `removeFromListAtIndex` dropped another. The script redrew both changes live (`docs/assets/mobile/spike-host-list-update.png`).
  - **Scale:** the host appended 300 more pins in 50 ms. Moving all 300 every 100 ms cost about 3.5 ms on the main thread. Panning the chart with 304 pins drawn held median 9 ms and GPU 6 ms, the same as the bare chart (`spike-host-list-300.png`). Tier 2 needs about 60 ports and a few hundred ships and characters, which fits.
- **Gotchas for Phase 1:**
  - `ViewModelSource.Named(...).blankInstance()` crashes with `NoSuchMethodError` in 11.17. Construct `ViewModelInstanceSource.Blank(...)` directly.
  - `fromFile` is deprecated in favour of the suspending `create`, which becomes `fromFile` in 12.0.
  - Updates should be batched per server tick or stream event, not per frame.

- **Multiplayer last, but designed in.** Accounts, one character per player, the existing per-viewer projection, offline protection rules, moderation for model-written text, release signing, and a hosted database replacing local SQLite.

**From the POC, drop:** client-side sailing and walking, the play/pause/speed controls (developer only), the pasted Luau atlas tables, the single 1280 × 640 artboard as the whole app, and the hard-coded player.

## 5. Phased plan

| Phase | Goal | Sim and server (Cursor/Codex, Lead rulings) | App (Claude Code) | Exit |
| --- | --- | --- | --- | --- |
| 0. Decide | Settle §6 | Defaults-on ruling (owner ruled on; wiring and re-pinning remain) | ~~Rive list-binding spike~~ passed 2026-12-07 | Decisions recorded in this doc (done) |
| 1. Connected slice | The phone shows the server's world | Server clock with a multiplier; atlas becomes the sim geography ([brief](sim-brief-tier1-geography.md): seed the five new ports, passage length from the lanes); snapshot plus stream | ~~Briefing first~~ native check-in done 2026-12-07 (`app/HANDOFF.md` queue 5); ~~sea map from the server with interpolated ships~~ done 2026-12-08; port sheet with real data and intelligence ages; trade; orders and reports; client sailing and walking removed | Three days of real time at an accelerated pace on the phone. A political change happens, and the briefing explains it |
| 2. Politics and people | The alive world is visible | Five layers on; NPC-initiated threads; UI cards | Faction screen, inbox with cards, secession and alliance flows, character kit for all 30 NPCs, rival ships as sightings | A playtester can name who holds every port and why it changed |
| 3. One real sea (Tier 1) | 14 islands, about 80 NPCs, 3–4 factions | World generator and new scenario; re-tune; state prune | ~~Tier 1 geography~~ charted 2026-12-08 (14 islands, lanes, shoals; ships ride the lanes); island and chart art for all 14 (five ports and three wild shores draw as silhouettes from their coastlines until then); per-island `.riv` loading; frame-rate pass | 60 fps on a mid-range phone; a week-long playtest with 5 humans |
| 4. Many players (Tier 2) | Hosted and persistent | Accounts, hosted database, offline protection, AI cost per day | Sign-in, push notifications, release build, iOS if chosen | Closed alpha |

## 6. Decisions

**Owner ruling, 2026-12-07: decisions 1–8 accepted as recommended.** Decision 9 had no recommendation and stays open. **Owner ruling, 2026-12-08: decisions 10–14 accepted as recommended**, in [Three map states](three-map-states.md): the atlas (safe trade lanes on a real-time lane clock), island waters (a live clock, where ships intercept) and island terrain (today's walk). They revise decisions 1 and 6 and reverse decision 3, as marked below. Where a decision changes the simulation (1, 2, 4, 6, 8), the sim agents still own how it is built and measured. The ruling settles what is wanted, not the constants.

1. **Pace: decided.** Use pace C as the design pace: a world day is a real day, so one tick is 4 h. The server clock is a dial, and playtests run with faster multipliers. *Revised by decision 10:* passages run on their own real-time lane clock, minutes to hours, not in ticks.
2. **First real world: decided.** Tier 1: one sea of 14 islands, 3–4 factions, about 80 named NPCs.
3. **Island view: decided.** Retire the walk loop. The island becomes the port: who is in port, ships at anchor, and sites that become sim objects when exploration lands. *Reversed by decision 14:* the island terrain keeps today's walk and landmarks. Walking stays on the phone, landmark actions become server orders, and who is in port still shows by the town.
4. **Live layers: decided.** Occupation, alliances, port purchase, lifecycle and secession aftermath run **on** in live sessions, each with an opt-out, as in the [defaults-on proposal](defaults-on.md).
5. **Client split: decided, and the spike passed.** Native screens, with the map and art in Rive. The map stays a Rive script fed by the host through view-model lists (§4.3, spike result).
6. **Battles with many players: decided.** Time never pauses for one player. One phase is one tick, and the retreat window lasts until the next tick. A push notification goes out, and a deputy default applies if nobody answers. *Revised by decision 12 for fights at sea:* an interception in island waters is fought out live in a minute or two. Port battles and sieges keep this rule.
7. **Platforms: decided.** Android until Phase 3, then decide on iOS.
8. **New-player start: decided.** An unaffiliated captain in a neutral port. The World Government command-holder start stays as a developer scenario.
9. **Audience: open.** Still open in the [game vision](game-vision.md). It decides the first hour, and it is needed before Phase 3 onboarding.
10.–14. **Three map states: decided 2026-12-08.** The lane clock, the live clock and its authority, interceptions, arriving while away, and the island terrain. See [Three map states](three-map-states.md) §7.

## Links

[Game vision](game-vision.md) · [World simulation](world-simulation.md) · [UI and art direction](ui-art-direction.md) · [UI gap audit](ui-gap-audit.md) · [UI cards v1](ui-cards-v1.md) · [Client readiness](client-readiness.md) · [Defaults-on](defaults-on.md) · [Aging](aging.md) (the 180-tick year) · [App handoff](../../app/HANDOFF.md) · [Owner questions](owner-questions.md)

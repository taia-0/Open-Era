# Open Era

Open Era is a persistent maritime political sandbox in which human players and autonomous characters pursue their own ambitions in the same continuously simulated world.

The accumulated product decisions and visual concepts are preserved in the [design record](docs/design/README.md) and [generated mockup catalog](docs/assets/mockups/README.md). Behavioral findings are recorded in the [human commander playtests](docs/playtests/), and future candidates follow the [branch, evaluation, and adaptive-playtest pipeline](docs/development-pipeline.md).

Work in progress, fixes, and which agent made them are tracked in the [progress log](progress.md). Read its current-state and open-items sections before starting work.

This repository contains the headless world prototype and a first **Rive Android visual slice**. The simulation can accelerate days of world activity, explain character decisions, and recover saved worlds. The mobile client now puts a wide pannable, zoomable sea chart with six spread-out islands, per-island maps for four harbours and two unsettled wild shores, an animated ship, port actions, company readout, and journal on an Android phone.

## Run the Android visual slice

Keep `npm run mobile:world` running, then use `npm run mobile:install` with a USB-authorized Android phone. The app connects to an isolated local save over `adb reverse`, so a phone without working WiFi still plays over the cable. For cellular testing, point the installed app at a temporary HTTPS tunnel with the `server` intent extra; see the [Rive client handoff](app/README.md#a-phone-without-working-wifi). `npm run rive` opens the editable Rive preview, and `npm run mobile:check` verifies its interactions. See the [Rive client handoff](app/README.md) for prerequisites, source files, exports, integration contracts, asset provenance, and remaining screens, and [app/HANDOFF.md](app/HANDOFF.md) for the visual-agent and managing-agent briefing.

## What the prototype exercises

- 30 persistent named autonomous characters with personality-weighted decisions
- Four settled islands on a wider six-island chart, including a dominant World Government and a smaller rival faction, plus two unsettled wild shores kept for exploration and future settlement
- Four abstract resources: provisions, arms, medicine, and ship materials
- Local production, consumption, shortages, supply-and-demand prices, and territorial taxes
- Party provisions, sailors, troop recruitment, morale, and attrition
- Physical travel between islands and merchant arbitrage
- Character-plus-troop combat against settlement garrisons, with quick skirmishes and persistent three-phase major battles
- Strategy-scaled combat forecasts covering outcome, losses, force balance, withdrawal, and capture exposure
- Persistent captivity after failed withdrawals or major defeats, with dangerous guaranteed escape, bounded fourteen-day release terms, and gradual troop return
- Player retreat decisions at major-battle phase boundaries; accelerated time pauses for each decision
- Surrender thresholds, deliberate settlement claims, and personal conqueror ownership
- Persistent personality-rooted goals and structured multi-tick plans
- Imperfect island knowledge that becomes stale and refreshes through direct observation
- Trust, affinity, respect, fear, grievance, and obligation between characters
- Standing orders with durable acceptance, refusal, deviation, resumption, completion-report, confirmation, and expiry states
- Validated order amendments and cancellations; major objective changes require fresh character acceptance
- Goals and relationships that change after victories, defeats, and shared local experiences
- A human-controlled commander who never receives autonomous decisions
- Server-validated direct actions and durable player-issued standing orders
- A local interactive map for inspection, commands, and accelerated time
- Persistent direct messages and group chats shared by human and autonomous characters
- Deterministic reply windows based on activity, urgency, relationships, and seeded variation
- Server-validated message tags, light throttling, prompt-injection deterrence, and accumulated player conversation tags
- A replaceable dialogue-provider boundary whose output cannot directly mutate simulation state
- Player-safe foreign settlement projections derived from the commander's imperfect knowledge
- Deterministic seeded outcomes with detailed decision traces
- SQLite event persistence, daily snapshots, state hashes, and crash recovery
- Markdown, CSV, JSONL, JSON, and SVG evaluation outputs

The simulation core uses only Node.js APIs. There are no third-party runtime dependencies yet.

## Requirements

- Node.js 24 or newer

## Run it

```bash
npm run simulate -- --ticks 72 --reset
```

The default run advances twelve in-world days and writes:

- `simulation-output/latest/report.md` — readable world chronicle and final balance
- `simulation-output/latest/map.svg` — map of islands, parties, and active routes
- `simulation-output/latest/decision-traces.jsonl` — scored alternatives behind every decision
- `simulation-output/latest/agency-traces.jsonl` — plan reviews, beliefs, evolving goals, and relationships
- `simulation-output/latest/conversation-traces.jsonl` — threads, messages, reply schedules, response tags, and discarded action proposals
- `simulation-output/latest/combat-traces.jsonl` — forecasts, battle phases, retreats, captures, releases, escapes, and troop recovery
- `simulation-output/latest/metrics.csv` — faction power, treasury, and resource trends
- `simulation-output/latest/final-state.json` — complete inspectable world state
- `.open-era/world.sqlite` — durable event log and snapshots

Run the command again without `--reset` to recover the stored world and continue it:

```bash
npm run simulate -- --ticks 24
```

### Replay an AI pilot run offline

```bash
npm run ai-pilot -- --replay simulation-output/ai-judgment-v3/live-1847-a-240 --max-calls 10
```

`--replay <dir>` reads that run's `summary.json` and `trace.json` and runs it again without any network: the brain gets its recorded answers and the Jev reader its recorded briefings and answers, each looked up by request hash. It takes the seed and ticks from the summary, and the call cap too when the summary has `maxCalls`. Older summaries don't have it, so pass `--max-calls` yourself. It writes `<dir>/replay/replay.json` and exits 0 only when the final hash, the per-decision request hashes and the choices all match and no answer is missing. A run recorded under an older brain prompt is matched on its recorded `promptVersion`. The prompt is never sent in a replay, so `promptVersionMismatches` counts these cases instead of failing them. `--replay` refuses `--ai-vendor`.

## Use the interactive dashboard

```bash
npm run dashboard -- --reset
```

Open `http://127.0.0.1:4317`. The dashboard provides:

- A minimal top-down map with four selectable islands and moving parties
- Exact owned-party condition, cargo, troops, money, and travel progress
- Island resources, prices, stability, garrisons, and parties present
- Character goals, plans, relationships, knowledge, and order responses
- Persistent DMs and group chats with visible autonomous response windows
- Direct player actions such as travel, trade, recruitment, work, and rest
- Standing orders that autonomous faction members may accept, refuse, temporarily deviate from, resume, and report complete
- An exception-first check-in briefing with completion confirmations, deviations, failures, shortages, battles, and stale intelligence
- Persistent briefing acknowledgements and subordinate officers who bundle routine reports without gaining command authority
- Accelerated time controls and a live world-event feed
- Compact pre-battle forecasts and phase-by-phase retreat windows for major battles

Player actions are validated by the simulation server and persisted before execution. The dashboard binds to loopback by default and intentionally has no production authentication; it is a local development observer, not a deployable multiplayer server.

Useful options:

```text
--ticks, -t       ticks to advance (six ticks equal one day)
--seed, -s        deterministic seed for a new world
--database, -d    SQLite world path
--output, -o      report directory
--player-character  named character to control in a new dashboard world
--reset           replace the selected local simulation database
```

## Verify it

```bash
npm test
```

The tests prove seeded determinism, divergent seeded histories, snapshot-plus-event recovery, ordered event sequences, and coverage of the connected economy, movement, decision, and battle systems.

## Architecture

```text
src/sim/scenario.ts      deterministic pressure-test world
src/sim/agency.ts        goals, plans, beliefs, relationships, orders
src/sim/commands.ts      validated and durable human command boundary
src/sim/briefing.ts      persisted acknowledgements and reporting-officer assignment
src/sim/conversations.ts persistent threads, timing, tags, safeguards, dialogue adapter
src/sim/combat.ts        strategy-scaled forecasts and combat risk assessment
src/sim/engine.ts        decisions, economy, travel, and combat resolution
src/sim/state.ts         event reducer, derived values, state hashing
src/sim/persistence.ts   SQLite event log, atomic ticks, snapshots
src/sim/reports.ts       human- and machine-readable evaluation output
src/cli/                 disposable headless runner
src/dashboard/           local browser map, inspector, and command API
tests/                   determinism and recovery checks
```

The simulation files are intended to survive into the production server. The CLI and report generator are diagnostic adapters; the Rive/Android client observes the player-safe API without moving game rules into the UI.

## Current boundary

This is a behavioral probe, not a complete game. The dialogue adapter currently uses deterministic prototype replies rather than a paid LLM. Deeper personality branching, faction offices, settlement management, full debt enforcement and negotiation, rescue missions, lost technology, inner strength, inheritance, multiplayer authentication, and production networking are still deferred. The current dashboard is deliberately local and the player begins as a World Government commander so command acceptance, refusal, asynchronous communication, and defeat recovery can be exercised immediately.

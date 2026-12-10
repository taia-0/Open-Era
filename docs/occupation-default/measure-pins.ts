// Pin measurement for the occupation-default readiness note. Offline, no AI, no src edits.
//   node --experimental-strip-types docs/occupation-default/measure-pins.ts <arm> [seeds,comma] > out.jsonl
// Arms (each is a TickOptions passed to runTick, the same objects the CLI flag resolvers build):
//   default      {}                                   (engine default: exile + ATL on, occupation off)
//   occ          { occupation: true }                 (--occupation / OCCUPATION=1 on top of the default)
//   layersoff    allLayersOff()                       (explicit flag-off pins)
//   nolayers     noLayers()                           (--no-layers pins)
//   atls         { secessionAftermath: true }         (ATLS)
//   atlsocc      { secessionAftermath: true, occupation: true }
// One JSON row per seed: state-hash prefixes at ticks 24, 48, 72 and every 100, event counts, first occupation claim tick.
import { runTick, type TickOptions } from "../../src/sim/engine.ts";
import { allLayersOff, noLayers } from "../../src/sim/layers.ts";
import { createPrototypeWorld } from "../../src/sim/scenario.ts";
import { stateHash } from "../../src/sim/state.ts";

const arms: Record<string, () => TickOptions> = {
  default: () => ({}),
  occ: () => ({ occupation: true }),
  layersoff: () => allLayersOff(),
  nolayers: () => noLayers(),
  atls: () => ({ secessionAftermath: true }),
  atlsocc: () => ({ secessionAftermath: true, occupation: true }),
};
const arm = process.argv[2];
const seeds = (process.argv[3] ?? "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000").split(",").map(Number);
const ticks = 1200;
const marks = new Set([24, 48, 72, ...Array.from({ length: 12 }, (_, i) => (i + 1) * 100)]);
for (const seed of seeds) {
  const world = createPrototypeWorld(seed);
  const options = arms[arm]();
  const hashes: Record<number, string> = {};
  const counts: Record<string, number> = {};
  let firstOccClaim: number | null = null;
  for (let i = 0; i < ticks; i++) {
    const events = runTick(world, options).events;
    for (const e of events) {
      counts[e.type] = (counts[e.type] ?? 0) + 1;
      if (e.type === "settlement-claimed" && (e.data as { occupation?: unknown }).occupation && firstOccClaim === null) firstOccClaim = e.tick;
    }
    if (marks.has(world.tick)) hashes[world.tick] = stateHash(world).slice(0, 8);
  }
  const keep = ["settlement-claimed", "occupation-integrated", "secession-declared", "battle-started", "settlement-upkeep", "character-died"];
  console.log(JSON.stringify({ arm, seed, h72: hashes[72], h1200: hashes[1200], hashes, firstOccClaim, counts: Object.fromEntries(keep.map((k) => [k, counts[k] ?? 0])) }));
}

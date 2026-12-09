// debt-demand.md §9: hash pins on a tree with both patches. Flag-off pins (no options) and human-contracts-on pins (debtDemand absent),
// to show the debt-demand patch is neutral when its flag is off, with and without HUMAN_CONTRACTS. h72 / h1200, first 8 hex of stateHash.
// Usage: SEEDS=… node --experimental-strip-types docs/design/debt-demand/pins.ts '<TickOptions JSON>'
import { runTick } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import { stateHash } from "../../../src/sim/state.ts";
const base = JSON.parse(process.argv[2] ?? "{}");
const seeds = (process.env.SEEDS ?? "1847,2718,4096").split(",").map(Number);
for (const seed of seeds) for (const [arm, opts] of [["flagOff", base], ["humanContractsOn", { ...base, humanContracts: true }]] as const) {
  const w = createPrototypeWorld(seed); let h72 = "";
  for (let t = 1; t <= 1200; t++) { runTick(w, opts); if (t === 72) h72 = stateHash(w).slice(0, 8); }
  console.log(JSON.stringify({ seed, arm, h72, h1200: stateHash(w).slice(0, 8) }));
}

import { runTick as engineRunTick, runTicks as engineRunTicks, type TickOptions } from "../../src/sim/engine.ts";
import { allLayersOff } from "../../src/sim/layers.ts";
import type { WorldState } from "../../src/sim/types.ts";

// Timeline tests written against the pre-ATL exile-opt-out world pass every layer off.
// That is the `--no-layers` world. Pass a layer flag in `options` to override one of them.
export function runTick(world: WorldState, options: TickOptions = {}) {
  return engineRunTick(world, allLayersOff({ exileRecovery: false, ...options }));
}
export function runTicks(world: WorldState, count: number, options: TickOptions = {}) {
  return engineRunTicks(world, count, allLayersOff({ exileRecovery: false, ...options }));
}

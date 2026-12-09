/**
 * Reads the handful of world facts the atlas projection needs.
 *
 * Geography never reads simulation state directly. This is the one adapter
 * between them, so `atlas.ts` stays testable without constructing a world and
 * the server has a single place to change if the party shape moves.
 */

import type { WorldState } from "../sim/types.ts";
import type { AtlasWorldFacts } from "./atlas.ts";

export function atlasFactsFromWorld(world: WorldState): AtlasWorldFacts {
  const player = Object.values(world.players)[0];
  const commander = player === undefined ? undefined : world.characters[player.characterId];
  return {
    settlementIds: Object.keys(world.settlements).sort(),
    playerLocationId: commander?.locationId ?? null,
    playerDestinationId: commander?.travel?.toId ?? null,
  };
}

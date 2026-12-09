import assert from "node:assert/strict";
import test from "node:test";
import { projectCharacter } from "../src/dashboard/visibility.ts";
import { GARRISON_FRESHNESS_TICKS } from "../src/sim/agency.ts";
import { combatForecast } from "../src/sim/combat.ts";
import { submitCommand } from "../src/sim/commands.ts";
import { runTick } from "../src/sim/engine.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";
import type { ActiveBattle, Character, CombatForecast, PartySighting, WorldState } from "../src/sim/types.ts";

/**
 * Item 5, combat-sighting freshness (engine-hygiene.md §5).
 *
 * A remote forecast counts a sighting at age GARRISON_FRESHNESS_TICKS (72)
 * and leaves out age 73. The card still shows the older sighting, labeled
 * with its tick. A battle stores the local forecast, so sightings do not
 * enter `startingForecast`.
 */

const PORT = "cinder-key";
const HOME = "crown-harbor";

function commanderOf(world: WorldState): Character {
  return world.characters[world.players["prototype-player"].characterId];
}

function sighting(id: string, observedTick: number, power: number, locationId = PORT): PartySighting {
  return {
    characterId: id,
    locationId,
    travel: null,
    troops: 40,
    partyPower: power,
    observedTick,
    source: "faction-report",
    confidence: 1,
  };
}

function remoteCommander(): { world: WorldState; commander: Character } {
  const world = createPrototypeWorld(1847);
  const commander = commanderOf(world);
  commander.locationId = HOME;
  commander.travel = null;
  commander.captivity = null;
  world.tick = 200;
  return { world, commander };
}

function forecast(world: WorldState, commander: Character, map: Record<string, PartySighting> | undefined): CombatForecast {
  if (map) commander.partySightings = map;
  else delete commander.partySightings;
  return combatForecast(world, commander.id, PORT);
}

function leftOut(count: number): string {
  const noun = count === 1 ? "party" : "parties";
  return `${count} older sighted ${noun} at this port not counted (over ${GARRISON_FRESHNESS_TICKS} ticks)`;
}

function ageLine(age: number): string {
  return `sighted parties at this port are ${age} ticks old`;
}

test("T1 a remote forecast counts one fresh sighting and leaves out one stale sighting", () => {
  assert.equal(GARRISON_FRESHNESS_TICKS, 72);
  const { world, commander } = remoteCommander();
  const tick = world.tick;
  const freshTick = tick - GARRISON_FRESHNESS_TICKS;
  const staleTick = tick - GARRISON_FRESHNESS_TICKS - 1;
  const fresh = sighting("character-04", freshTick, 400);
  const stale = sighting("character-05", staleTick, 900);
  const younger = sighting("character-06", tick - 10, 150);

  const bare = forecast(world, commander, undefined);
  const empty = forecast(world, commander, {});
  const otherPort = forecast(world, commander, {
    "character-04": sighting("character-04", staleTick, 900, "glassport"),
  });
  assert.deepEqual(empty, bare, "a forecast with no sightings is unchanged");
  assert.deepEqual(otherPort, bare, "a sighting at another port is not this port's defense");

  const at72 = forecast(world, commander, { "character-04": fresh });
  const at73 = forecast(world, commander, { "character-05": stale });
  assert.ok(at72.defenderPower.low > bare.defenderPower.low, "a sighting aged 72 counts");
  assert.deepEqual(at73.defenderPower, bare.defenderPower, "a sighting aged 73 does not count");
  assert.deepEqual(at73.winChance, bare.winChance);

  const freshOnly = forecast(world, commander, { "character-04": fresh, "character-06": younger });
  const mixed = forecast(world, commander, {
    "character-04": fresh,
    "character-05": stale,
    "character-06": younger,
  });
  const staleRewrittenFresh = forecast(world, commander, {
    "character-04": fresh,
    "character-05": sighting("character-05", freshTick, 900),
    "character-06": younger,
  });
  assert.deepEqual(mixed.defenderPower, freshOnly.defenderPower);
  assert.deepEqual(mixed.winChance, freshOnly.winChance);
  assert.deepEqual(mixed.outlook, freshOnly.outlook);
  assert.ok(
    staleRewrittenFresh.defenderPower.low > mixed.defenderPower.low,
    "the same party counted at age 72 raises the defense the stale copy does not",
  );
  assert.equal(JSON.stringify(commander.partySightings), JSON.stringify({
    "character-04": fresh,
    "character-05": sighting("character-05", freshTick, 900),
    "character-06": younger,
  }), "the forecast does not delete a stored sighting");

  commander.partySightings = { "character-04": fresh, "character-05": stale };
  const forcedLocal = combatForecast(world, commander.id, PORT, { observedLocally: true });
  delete commander.partySightings;
  const forcedLocalBare = combatForecast(world, commander.id, PORT, { observedLocally: true });
  assert.deepEqual(forcedLocal, forcedLocalBare, "a locallyObserved forecast ignores sightings");

  commander.locationId = PORT;
  commander.partySightings = { "character-04": fresh, "character-05": stale };
  const standing = combatForecast(world, commander.id, PORT);
  delete commander.partySightings;
  const standingBare = combatForecast(world, commander.id, PORT);
  assert.deepEqual(standing, standingBare, "standing at the port is the local branch");
  assert.equal(standing.revealedFactors.some((line) => line.includes("not counted")), false);
});

test("T2 the revealed factor names how many older sightings were left out", () => {
  const { world, commander } = remoteCommander();
  const tick = world.tick;
  const fresh = sighting("character-04", tick - 10, 400);
  const boundary = sighting("character-05", tick - GARRISON_FRESHNESS_TICKS, 200);
  const stale = sighting("character-06", tick - GARRISON_FRESHNESS_TICKS - 1, 900);
  const older = sighting("character-07", tick - 180, 700);

  const bare = forecast(world, commander, undefined);
  assert.equal(bare.revealedFactors.some((line) => line.includes("sighted")), false);

  const counted = forecast(world, commander, { "character-04": fresh, "character-05": boundary });
  assert.ok(counted.revealedFactors.includes(ageLine(GARRISON_FRESHNESS_TICKS)));
  assert.equal(counted.revealedFactors.some((line) => line.includes("not counted")), false);

  const one = forecast(world, commander, { "character-06": stale });
  assert.ok(one.revealedFactors.includes(leftOut(1)));
  assert.equal(one.revealedFactors.includes(ageLine(GARRISON_FRESHNESS_TICKS + 1)), false);

  const two = forecast(world, commander, { "character-06": stale, "character-07": older });
  assert.ok(two.revealedFactors.includes(leftOut(2)));
  assert.equal(two.revealedFactors.filter((line) => line.includes("not counted")).length, 1);

  const mixed = forecast(world, commander, {
    "character-04": fresh,
    "character-05": boundary,
    "character-06": stale,
    "character-07": older,
  });
  assert.ok(mixed.revealedFactors.includes(ageLine(GARRISON_FRESHNESS_TICKS)));
  assert.ok(mixed.revealedFactors.includes(leftOut(2)));
  assert.equal(mixed.revealedFactors.includes(ageLine(180)), false);

  const subject = world.characters["character-04"];
  commander.partySightings = { [subject.id]: sighting(subject.id, stale.observedTick, 500) };
  const card = projectCharacter(world, commander, subject);
  const row = card.partySighting as PartySighting & { ageTicks: number };
  assert.equal(row.observedTick, stale.observedTick);
  assert.equal(row.ageTicks, GARRISON_FRESHNESS_TICKS + 1);
  assert.equal(row.partyPower, 500);
  assert.equal(row.troops, 40);
  const own = projectCharacter(world, commander, commander);
  const listed = (own.partySightings as Record<string, PartySighting & { ageTicks: number }>)[subject.id];
  assert.equal(listed.observedTick, stale.observedTick);
  assert.equal(listed.ageTicks, GARRISON_FRESHNESS_TICKS + 1);
  assert.equal(commander.partySightings[subject.id].observedTick, stale.observedTick);
});

test("T3 a battle startingForecast is byte-identical with fresh and stale sightings", () => {
  function started(withSightings: boolean): { forecast: CombatForecast; world: WorldState; commander: Character } {
    const world = createPrototypeWorld(1847);
    const commander = commanderOf(world);
    const settlement = world.settlements[PORT];
    commander.locationId = settlement.id;
    commander.travel = null;
    commander.troops.count = 90;
    settlement.garrison = 120;
    settlement.stability = 72;
    settlement.surrender = null;
    if (withSightings) {
      commander.partySightings = {
        "character-04": sighting("character-04", world.tick, 400),
        "character-05": sighting("character-05", world.tick - GARRISON_FRESHNESS_TICKS - 1, 900),
      };
    }
    assert.equal(submitCommand(world, {
      playerId: "prototype-player",
      type: "character-action",
      action: "raid",
    }).ok, true);
    const event = runTick(world).events.find((entry) => entry.type === "battle-started");
    assert.ok(event, "the raid must start a battle");
    const battle = event.data.battle as ActiveBattle;
    assert.equal(battle.attackerId, commander.id);
    assert.equal(battle.settlementId, PORT);
    return { forecast: battle.startingForecast, world, commander };
  }

  const sighted = started(true);
  const clean = started(false);
  assert.equal(JSON.stringify(sighted.forecast), JSON.stringify(clean.forecast));
  assert.equal(sighted.forecast.revealedFactors.some((line) => line.includes("sighted")), false);
  assert.equal(sighted.forecast.revealedFactors.some((line) => line.includes("not counted")), false);

  const remoteWith = combatForecast(sighted.world, sighted.commander.id, PORT, { observedLocally: false });
  const stored = sighted.commander.partySightings;
  delete sighted.commander.partySightings;
  const remoteWithout = combatForecast(sighted.world, sighted.commander.id, PORT, { observedLocally: false });
  sighted.commander.partySightings = stored;
  assert.ok(remoteWith.defenderPower.low > remoteWithout.defenderPower.low);
  assert.notEqual(JSON.stringify(remoteWith), JSON.stringify(sighted.forecast));
  assert.equal(JSON.stringify(sighted.commander.partySightings), JSON.stringify(stored));
});

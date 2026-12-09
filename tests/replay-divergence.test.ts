import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { submitCommand } from "../src/sim/commands.ts";
import { runTick } from "../src/sim/engine.ts";
import { WorldStore } from "../src/sim/persistence.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";
import { stateHash } from "../src/sim/state.ts";
import { replayWithSilentStarts } from "../src/sim/tick-start.ts";
import type { SimEvent, WorldState } from "../src/sim/types.ts";

/**
 * Replay divergence (#204).
 *
 * `replayWithSilentStarts` used to run the silent morning as soon as a
 * leading event was not a `character-died`. A `news-posted` after the first
 * aging death, or a command appended between ticks, left later deaths
 * unapplied, so the morning counted a dead character as alive.
 *
 * The live tick is unchanged. These tests compare a live run with a replay
 * of its log. They do not re-pin tests/fixtures/golden-hashes.json.
 *
 * The cases are the ones in docs/design/replay-divergence.md: ATLS seed
 * 10000 through tick 1621, the seed 8000 attentive player script (the miss
 * at tick 541), and a WorldStore restore at tick 1621.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const ATLS = {
  alliances: true,
  lifecycle: true,
  portTransfer: true,
  secessionAftermath: true,
};

const PLAYER_CARRIERS = ["character-02", "character-07", "character-12", "character-17"];

function commandType(event: SimEvent): string | undefined {
  const command = event.data.command;
  if (typeof command !== "object" || command === null || !("type" in command)) return undefined;
  const type = command.type;
  return typeof type === "string" ? type : undefined;
}

function assertSameWorld(live: WorldState, replay: WorldState, label: string): void {
  assert.equal(stateHash(replay), stateHash(live), label);
}

test("ATLS seed 10000 replayed through tick 1621 matches the live run", () => {
  const live = createPrototypeWorld(10000);
  const replay = createPrototypeWorld(10000);
  const log: SimEvent[] = [];
  let sawDeathBehindNews = false;

  for (let step = 0; step < 1621; step += 1) {
    const events = runTick(live, ATLS).events.map((event) => structuredClone(event));
    log.push(...events);
    replayWithSilentStarts(replay, events);
    assertSameWorld(live, replay, `lockstep tick ${live.tick}`);

    if (live.tick === 1621) {
      const deaths = events.filter((event) => event.type === "character-died");
      const firstNews = events.findIndex((event) => event.type === "news-posted");
      const lastDeath = events.findLastIndex((event) => event.type === "character-died");
      sawDeathBehindNews = deaths.some((event) => event.actorId === "character-10")
        && firstNews >= 0
        && lastDeath > firstNews;
    }
  }

  assert.equal(live.tick, 1621);
  assert.equal(
    sawDeathBehindNews,
    true,
    "tick 1621 should still be the morning where character-10 dies behind another death's news",
  );

  const whole = createPrototypeWorld(10000);
  replayWithSilentStarts(whole, log);
  assertSameWorld(live, whole, "whole-log replay through tick 1621");
});

test("seed 8000 player script replay matches the live run", () => {
  const live = createPrototypeWorld(8000, { playerCharacterId: "character-01" });
  const replay = createPrototypeWorld(8000, { playerCharacterId: "character-01" });
  const playerId = Object.keys(live.players)[0];
  assert.ok(playerId, "the prototype world has a player");
  const commanderId = live.players[playerId].characterId;
  assert.equal(commanderId, "character-01");
  const carriers = PLAYER_CARRIERS.filter((id) => id !== commanderId);
  const log: SimEvent[] = [];
  let sawOfferAheadOfDeath = false;

  for (let step = 0; step < 541; step += 1) {
    const between: SimEvent[] = [];
    for (const character of Object.values(live.characters)) {
      for (const order of character.standingOrders) {
        if (order.issuerId !== commanderId || order.status !== "awaiting-confirmation") continue;
        const confirmed = submitCommand(live, {
          playerId,
          type: "confirm-order",
          characterId: character.id,
          orderId: order.id,
        });
        if (confirmed.ok) between.push(structuredClone(confirmed.event));
      }
    }
    if (live.tick > 0 && live.tick % 60 === 0) {
      const offered = submitCommand(live, {
        playerId,
        type: "offer-contract",
        characterId: carriers[(live.tick / 60) % carriers.length],
        quantity: 10,
        destinationId: "crown-harbor",
        price: 18,
        expiresInTicks: 12,
      });
      if (live.tick === 540) {
        assert.ok(offered.ok, offered.ok ? "" : `${offered.code}: ${offered.error}`);
      }
      if (offered.ok) between.push(structuredClone(offered.event));
    }

    const tickEvents = runTick(live, {}).events.map((event) => structuredClone(event));
    const chunk = [...between, ...tickEvents];
    if (live.tick === 541) {
      sawOfferAheadOfDeath = chunk[0]?.type === "player-command-accepted"
        && commandType(chunk[0]) === "offer-contract"
        && chunk.some((event) => event.type === "character-died");
    }
    log.push(...chunk);
    replayWithSilentStarts(replay, chunk);
    assertSameWorld(live, replay, `lockstep tick ${live.tick}`);
  }

  assert.equal(live.tick, 541);
  assert.equal(
    sawOfferAheadOfDeath,
    true,
    "tick 541 should still open with an offer-contract ahead of an aging death",
  );

  const whole = createPrototypeWorld(8000, { playerCharacterId: "character-01" });
  replayWithSilentStarts(whole, log);
  assertSameWorld(live, whole, "whole-log replay of the seed 8000 player script");
});

test("a server save restored at tick 1621 matches the live run", () => {
  const directory = mkdtempSync(join(tmpdir(), "open-era-replay-divergence-"));
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(10000);
    store.initialize(world);
    for (let step = 0; step < 1621; step += 1) {
      const result = runTick(world, ATLS);
      // The restored tick's deaths are in the replayed suffix. The column, not
      // the type list, has to mark them or the silent start runs too early.
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    assert.equal(world.tick, 1621);

    const recovered = store.recover();
    assert.ok(
      recovered.replayedEvents > 0,
      "tick 1621 is not a morning snapshot, so recovery has to replay the leading block",
    );
    assert.equal(recovered.state.tick, 1621);
    assertSameWorld(
      world,
      recovered.state,
      `tick 1621 restore diverged; character-10 streak live=${world.characters["character-10"]?.shortMorningStreak} recovered=${recovered.state.characters["character-10"]?.shortMorningStreak}`,
    );
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("an event type emitted between ticks is on the leading-block list", () => {
  const tickStart = readFileSync(join(root, "src/sim/tick-start.ts"), "utf8");
  const leading = leadingBlockTypes(tickStart);
  const emitters = betweenTickEmitters(join(root, "src"));
  const found = new Set<string>();
  for (const file of emitters) {
    for (const type of eventTypesIn(readFileSync(file, "utf8"))) found.add(type);
  }

  assert.ok(emitters.some((file) => file.endsWith("/sim/commands.ts")));
  assert.ok(emitters.some((file) => file.endsWith("/sim/conversations.ts")));
  assert.ok(emitters.some((file) => file.endsWith("/sim/briefing.ts")));

  // Today's emitters. If the scanner misses one, a later edit to it would
  // not be checked, so the guard itself has to see each of them.
  const known = [
    "player-command-accepted",
    "conversation-thread-created",
    "conversation-message-sent",
    "conversation-reply-scheduled",
    "conversation-reply-created",
    "briefing-item-acknowledged",
    "reporting-officer-assigned",
  ];
  for (const type of known) {
    assert.ok(found.has(type), `the guard did not see ${type} in a between-tick emitter`);
    assert.ok(leading.has(type), `${type} is no longer on the leading-block list`);
  }

  const stray = [...found].filter((type) => !leading.has(type)).sort();
  assert.deepEqual(
    stray,
    [],
    `emitted between ticks and missing from the leading-block list: ${stray.join(", ")}`,
  );
});

/**
 * The set `replayWithSilentStarts` consumes before the silent start, read
 * from the implementation so a copy in this file cannot drift.
 */
function leadingBlockTypes(source: string): Set<string> {
  const at = source.indexOf("const OUT_OF_TICK_TYPES");
  assert.ok(at >= 0, "tick-start.ts no longer names OUT_OF_TICK_TYPES");
  const array = source.slice(at).match(/=\s*new Set(?:<[^>]+>)?\(\[([\s\S]*?)\]\)/);
  assert.ok(array, "OUT_OF_TICK_TYPES is not the Set literal replay reads");
  return new Set([...array[1].matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]));
}

/**
 * Modules that apply an event outside `runTick`. The tick body (engine.ts),
 * the reducer (state.ts), and replay itself only apply events the tick
 * already emitted.
 */
function betweenTickEmitters(srcDir: string): string[] {
  const excluded = new Set(["engine.ts", "state.ts", "tick-start.ts"]);
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!entry.name.endsWith(".ts") || excluded.has(entry.name)) continue;
      const source = readFileSync(path, "utf8");
      if (source.includes("applyEvent(")) files.push(path);
    }
  };
  walk(srcDir);
  return files;
}

/**
 * Event types built in `source`: an object with a string `type` and a `data`
 * field. That is the shape of `SimEvent` / `EventDraft`. Command requests
 * carry a `type` and no `data`, so they are not events.
 */
function eventTypesIn(source: string): string[] {
  const types: string[] = [];
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"' || char === "'" || char === "`") {
      index = endOfString(source, index);
      continue;
    }
    if (char === "/" && source[index + 1] === "/") {
      const line = source.indexOf("\n", index);
      index = line < 0 ? source.length : line;
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 1;
      continue;
    }
    if (char !== "{") continue;
    const close = endOfBrace(source, index);
    if (close < 0) break;
    const type = eventTypeOfObject(source, index, close);
    if (type) types.push(type);
  }
  return types;
}

function eventTypeOfObject(source: string, open: number, close: number): string | null {
  let depth = 0;
  let type: string | null = null;
  let hasData = false;
  for (let index = open; index <= close; index += 1) {
    const char = source[index];
    if (char === '"' || char === "'" || char === "`") {
      index = endOfString(source, index);
      continue;
    }
    if (char === "/" && source[index + 1] === "/") {
      const line = source.indexOf("\n", index);
      index = line < 0 ? close : Math.min(line, close);
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? close : Math.min(end + 1, close);
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      continue;
    }
    if (depth !== 1 || /[A-Za-z0-9_]/.test(source[index - 1] ?? "")) continue;
    if (source.startsWith("type", index)) {
      const match = /^type\s*:\s*"([a-z0-9-]+)"/.exec(source.slice(index));
      if (match) type = match[1];
    } else if (source.startsWith("data", index) && /^data\s*:/.test(source.slice(index))) {
      hasData = true;
    }
  }
  return type !== null && hasData ? type : null;
}

function endOfBrace(source: string, open: number): number {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"' || char === "'" || char === "`") {
      index = endOfString(source, index);
      continue;
    }
    if (char === "/" && source[index + 1] === "/") {
      const line = source.indexOf("\n", index);
      if (line < 0) return -1;
      index = line;
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) return -1;
      index = end + 1;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function endOfString(source: string, open: number): number {
  const quote = source[open];
  for (let index = open + 1; index < source.length; index += 1) {
    if (source[index] === "\\") {
      index += 1;
      continue;
    }
    if (quote === "`" && source[index] === "$" && source[index + 1] === "{") {
      const end = endOfBrace(source, index + 1);
      if (end < 0) return source.length - 1;
      index = end;
      continue;
    }
    if (source[index] === quote) return index;
  }
  return source.length - 1;
}

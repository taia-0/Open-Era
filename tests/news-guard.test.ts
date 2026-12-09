import assert from "node:assert/strict";
import test from "node:test";
import { runTick } from "../src/sim/engine.ts";
import { NEWS_RETENTION_TICKS, newsRetained, pruneNews } from "../src/sim/news.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";
import type { NewsRecord, WorldState } from "../src/sim/types.ts";

/**
 * Item 3a, the news guard (engine-hygiene.md §3). `pruneNews` is the retention
 * rule the guard consults. The morning reducer that calls it is item 3b and is
 * not in this slice. T1 and T2 are the engineer checks in §3.6.
 */

function record(options: {
  id: string;
  type: string;
  observedTick: number;
  sequence: number;
  about?: string | null;
  occupation?: boolean;
}): NewsRecord {
  return {
    item: {
      id: options.id,
      type: options.type,
      observedTick: options.observedTick,
      factionId: "world-government",
      ...(options.occupation
        ? { occupation: { harshness: 1, sinceTick: options.observedTick, fromFactionId: "free-tide" } }
        : {}),
    },
    aboutSettlementId: options.about === undefined ? "crown-harbor" : options.about,
    stability: 50,
    followerIds: [],
    sequence: options.sequence,
  };
}

function ids(records: readonly NewsRecord[]): string[] {
  return records.map((entry) => entry.item.id);
}

function sailIn(world: WorldState, toId: string): WorldState["characters"][string] {
  const sailor = world.characters["character-02"];
  sailor.locationId = null;
  sailor.captivity = null;
  sailor.travel = { fromId: "crown-harbor", toId, totalTicks: 1, remainingTicks: 1 };
  return sailor;
}

function postedIds(world: WorldState, sailorId: string): string[] {
  return runTick(world).events
    .filter((event) => event.type === "news-posted" && event.actorId === sailorId)
    .map((event) => (event.data.record as NewsRecord).item.id);
}

test("pruneNews keeps an item at age 0 and at age 180 and drops an item at age 181", () => {
  assert.equal(NEWS_RETENTION_TICKS, 180);
  const tick = 181;
  const age0 = record({ id: "age-0", type: "battle-resolved", observedTick: tick, sequence: 1 });
  const age180 = record({ id: "age-180", type: "battle-resolved", observedTick: tick - 180, sequence: 2 });
  const age181 = record({ id: "age-181", type: "battle-resolved", observedTick: tick - 181, sequence: 3 });
  assert.deepEqual(ids(pruneNews([age0, age180, age181], tick)), ["age-0", "age-180"]);
});

test("pruneNews keeps the latest claim at age 400", () => {
  const tick = 400;
  const claim = record({ id: "claim", type: "settlement-claimed", observedTick: 0, sequence: 1 });
  const purchase = record({ id: "purchase", type: "settlement-purchased", observedTick: 0, sequence: 2, about: "glassport" });
  const joined = record({ id: "join", type: "secession-joined", observedTick: 0, sequence: 3, about: "cinder-key" });
  const rumor = record({ id: "rumor", type: "battle-resolved", observedTick: 0, sequence: 4 });
  assert.deepEqual(ids(pruneNews([claim, purchase, joined, rumor], tick)), ["claim", "purchase", "join"]);
});

test("pruneNews keeps only the newer of two claims about one port", () => {
  const tick = 400;
  const older = record({ id: "older", type: "settlement-claimed", observedTick: 0, sequence: 2 });
  const newerTick = record({ id: "newer-tick", type: "settlement-claimed", observedTick: 50, sequence: 1 });
  const otherPort = record({ id: "other-port", type: "settlement-claimed", observedTick: 0, sequence: 3, about: "glassport" });
  assert.deepEqual(ids(pruneNews([older, newerTick, otherPort], tick)), ["newer-tick", "other-port"]);

  const lowSeq = record({ id: "low-seq", type: "settlement-claimed", observedTick: 50, sequence: 3, about: "verdant-cay" });
  const highSeq = record({ id: "high-seq", type: "settlement-claimed", observedTick: 50, sequence: 8, about: "verdant-cay" });
  assert.deepEqual(ids(pruneNews([lowSeq, highSeq], tick)), ["high-seq"]);
});

test("pruneNews keeps an occupation item while it is the newest", () => {
  const tick = 500;
  const only = record({ id: "only", type: "battle-resolved", observedTick: 0, sequence: 1, occupation: true });
  assert.deepEqual(ids(pruneNews([only], tick)), ["only"]);

  const older = record({ id: "older-occ", type: "battle-resolved", observedTick: 0, sequence: 1, occupation: true });
  const newer = record({ id: "newer-occ", type: "battle-resolved", observedTick: 100, sequence: 2, occupation: true });
  const rumor = record({ id: "rumor", type: "battle-resolved", observedTick: 100, sequence: 3 });
  assert.deepEqual(ids(pruneNews([older, newer, rumor], tick)), ["newer-occ"]);

  const lowSeq = record({ id: "occ-low", type: "character-died", observedTick: 100, sequence: 4, occupation: true, about: "glassport" });
  const highSeq = record({ id: "occ-high", type: "character-died", observedTick: 100, sequence: 5, occupation: true, about: "glassport" });
  assert.deepEqual(ids(pruneNews([lowSeq, highSeq], tick)), ["occ-high"]);
});

test("a sailor arriving with a 200-old non-latest item posts no news", () => {
  const world = createPrototypeWorld(1847);
  const tick = world.tick;
  const destination = world.settlements.glassport;
  const held = record({ id: "news-held-claim", type: "settlement-claimed", observedTick: tick - 10, sequence: 4 });
  destination.news = [held];
  const stale = record({ id: "news-stale-claim", type: "settlement-claimed", observedTick: tick - 200, sequence: 1 });
  const sailor = sailIn(world, destination.id);
  sailor.carriedNews = [stale];

  assert.equal(newsRetained(destination.news, stale, tick), false);
  assert.deepEqual(postedIds(world, sailor.id), []);
  assert.equal(sailor.locationId, destination.id);
  assert.equal(sailor.travel, null);
  assert.equal((destination.news ?? []).some((entry) => entry.item.id === stale.item.id), false);
  assert.equal((destination.news ?? []).some((entry) => entry.item.id === held.item.id), true);
});

test("a sailor arriving with a 200-old latest claim the port lacks posts it", () => {
  const world = createPrototypeWorld(1847);
  const tick = world.tick;
  const destination = world.settlements.glassport;
  const latest = record({
    id: "news-latest-claim",
    type: "settlement-claimed",
    observedTick: tick - 200,
    sequence: 2,
    about: "cinder-key",
  });
  const sailor = sailIn(world, destination.id);
  sailor.carriedNews = [latest];

  const ledgerBefore = destination.news;
  assert.equal(ledgerBefore, undefined);
  assert.equal(newsRetained(ledgerBefore, latest, tick), true);
  assert.deepEqual(postedIds(world, sailor.id), [latest.item.id]);
  assert.equal(sailor.locationId, destination.id);
  const ledger = destination.news ?? [];
  assert.deepEqual(ledger.map((entry) => entry.item.id), [latest.item.id]);
});

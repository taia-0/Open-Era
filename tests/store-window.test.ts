import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createDashboardApp } from "../src/dashboard/server.ts";
import { submitCommand } from "../src/sim/commands.ts";
import { runTick } from "../src/sim/engine.ts";
import { exportGovernorSeats, governorId, governorLevyRate } from "../src/sim/governor.ts";
import {
  EVENT_WINDOW_TICKS,
  SNAPSHOTS_KEPT,
  WorldStore,
} from "../src/sim/persistence.ts";
import { createPrototypeWorld } from "../src/sim/scenario.ts";
import { stateHash } from "../src/sim/state.ts";
import {
  eventPreStart,
  isLeadingEvent,
  markEventPreStart,
  OUT_OF_TICK_TYPES,
  unexpectedBetweenTickType,
} from "../src/sim/tick-start.ts";
import type { SimEvent, WorldState } from "../src/sim/types.ts";

/**
 * Store window, item 1 of docs/design/engine-hygiene.md (section 1.8, T1–T8).
 *
 * The world hash does not move. These tests check the store: two snapshots,
 * the 180-tick event floor, the pre_start column, and a legacy file upgrading
 * to that shape.
 */

type Feeding = Record<string, { worked: number; voyages: number; battles: number }>;
type SeatRow = Array<[string, string, string]>;

function temporaryDirectory(): string {
  return mkdtempSync(join(tmpdir(), "open-era-store-window-"));
}

function tally(counts: Feeding, event: SimEvent): void {
  if (!event.actorId) return;
  if (event.type !== "worked" && event.type !== "travel-started" && event.type !== "battle-resolved") return;
  const entry = counts[event.actorId] ?? { worked: 0, voyages: 0, battles: 0 };
  if (event.type === "worked") entry.worked += 1;
  else if (event.type === "travel-started") entry.voyages += 1;
  else entry.battles += 1;
  counts[event.actorId] = entry;
}

function sameFeeding(actual: Feeding, expected: Feeding): void {
  const sort = (counts: Feeding) => Object.fromEntries(Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)));
  assert.deepEqual(sort(actual), sort(expected));
}

function countOf(store: WorldStore, sql: string): number {
  return (store.database.prepare(sql).get() as { n: number }).n;
}

test("the store keeps two snapshots and the events of the last 180 ticks", () => {
  assert.equal(SNAPSHOTS_KEPT, 2);
  assert.equal(EVENT_WINDOW_TICKS, 180);
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    store.initialize(world);
    const seatsAt = new Map<number, SeatRow>();
    const sequences: number[] = [];
    let appended = 0;
    for (let step = 0; step < 400; step += 1) {
      const result = runTick(world);
      appended += result.events.length;
      for (const event of result.events) sequences.push(event.sequence);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
      const last = result.events.at(-1)!.sequence;
      const wrote = store.database.prepare("SELECT sequence FROM snapshots WHERE sequence = ?").get(last);
      if (wrote) {
        seatsAt.set(last, exportGovernorSeats(world));
        // The floor is applied when the snapshot is written, so check it here
        // rather than a few ticks later.
        if (world.tick >= world.ticksPerDay * 2) {
          const oldest = countOf(store, "SELECT MIN(sequence) AS n FROM snapshots");
          const floorNow = world.tick - EVENT_WINDOW_TICKS;
          assert.equal(
            countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${oldest} AND tick < ${floorNow}`),
            0,
            `tick ${world.tick} kept an event older than the floor`,
          );
          if (world.tick > EVENT_WINDOW_TICKS) {
            assert.ok(
              countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${oldest}`) > 0,
              `tick ${world.tick} dropped the events inside the 180-tick floor`,
            );
          }
        }
      }
      if (world.tick >= world.ticksPerDay) {
        assert.equal(store.snapshotCount(), SNAPSHOTS_KEPT, `tick ${world.tick} kept ${store.snapshotCount()} snapshots`);
      }
    }
    assert.equal(world.tick, 400);
    assert.equal(store.snapshotCount(), 2);
    assert.ok(store.eventCount() < appended, "the window must drop events older than the floor");
    assert.equal(countOf(store, "SELECT COUNT(*) AS n FROM events WHERE pre_start IS NULL"), 0);

    const kept = store.database.prepare(
      "SELECT sequence, seats_json FROM snapshot_seats ORDER BY sequence",
    ).all() as Array<{ sequence: number; seats_json: string }>;
    assert.equal(kept.length, 2);
    for (const row of kept) {
      assert.deepEqual(JSON.parse(row.seats_json) as SeatRow, seatsAt.get(row.sequence));
    }
    const oldestKept = kept[0]!.sequence;
    const snapshotTick = countOf(store, "SELECT MAX(tick) AS n FROM snapshots");
    const floor = snapshotTick - EVENT_WINDOW_TICKS;
    assert.equal(
      countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${oldestKept} AND tick < ${floor}`),
      0,
    );
    assert.ok(
      countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${oldestKept}`) > 0,
      "events inside the 180-tick floor stay even when they precede the older snapshot",
    );
    const minTick = countOf(store, "SELECT MIN(tick) AS n FROM events");
    assert.ok(minTick >= floor);
    const afterOldest = countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence > ${oldestKept}`);
    assert.equal(afterOldest, sequences.filter((sequence) => sequence > oldestKept).length);

    assert.equal(countOf(store, "SELECT COUNT(*) AS n FROM events WHERE type = 'tick-advanced' AND pre_start != 0"), 0);
    assert.ok(countOf(store, "SELECT COUNT(*) AS n FROM events WHERE type = 'tick-advanced'") > 0);
    assert.equal(countOf(store, "SELECT COUNT(*) AS n FROM events WHERE type = 'character-died' AND pre_start != 1"), 0);

    const recovered = store.recover();
    assert.equal(stateHash(recovered.state), stateHash(world));
    assert.deepEqual(exportGovernorSeats(recovered.state), exportGovernorSeats(world));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a morning snapshot recovers with nothing left to replay", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    const twin = createPrototypeWorld(1847);
    store.initialize(world);
    while (world.tick === 0 || world.tick % world.ticksPerDay !== 0) {
      const result = runTick(world);
      runTick(twin);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    const recovered = store.recover();
    assert.equal(recovered.replayedEvents, 0);
    assert.equal(stateHash(recovered.state), stateHash(twin));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a non-morning crash recovers to the live hash", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    const twin = createPrototypeWorld(1847);
    store.initialize(world);
    for (let step = 0; step < 13; step += 1) {
      const result = runTick(world);
      runTick(twin);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    assert.notEqual(world.tick % world.ticksPerDay, 0);
    const recovered = store.recover();
    assert.ok(recovered.replayedEvents > 0);
    assert.equal(stateHash(recovered.state), stateHash(twin));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a confirm-order between ticks recovers to the live hash", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    const twin = createPrototypeWorld(1847);
    store.initialize(world);
    const result = runTick(world);
    runTick(twin);
    store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    const report = result.events.find((event) =>
      event.type === "standing-order-completion-reported" && event.data.issuerId === "character-01"
    );
    assert.ok(report);
    const command = {
      playerId: "prototype-player",
      type: "confirm-order" as const,
      characterId: report.actorId!,
      orderId: String(report.data.orderId),
    };
    const accepted = submitCommand(world, command);
    const acceptedTwin = submitCommand(twin, command);
    assert.equal(accepted.ok, true);
    assert.equal(acceptedTwin.ok, true);
    if (accepted.ok) store.appendTick([accepted.event], world, { betweenTicks: true });
    const row = store.database.prepare(
      "SELECT pre_start AS n FROM events WHERE type = 'player-command-accepted'",
    ).get() as { n: number };
    assert.equal(row.n, 1);
    const recovered = store.recover();
    assert.ok(recovered.replayedEvents > 0);
    assert.equal(stateHash(recovered.state), stateHash(twin));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a hash mismatch on the latest snapshot recovers from the previous one", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    store.initialize(world);
    for (let step = 0; step < 18; step += 1) {
      const result = runTick(world);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    assert.equal(world.tick % world.ticksPerDay, 0);
    const latest = store.database.prepare(
      "SELECT sequence FROM snapshots ORDER BY sequence DESC LIMIT 1",
    ).get() as { sequence: number };
    const previous = store.database.prepare(
      "SELECT sequence FROM snapshots WHERE sequence < ? ORDER BY sequence DESC LIMIT 1",
    ).get(latest.sequence) as { sequence: number };
    store.database.prepare("UPDATE snapshots SET state_hash = ? WHERE sequence = ?").run("0".repeat(64), latest.sequence);
    const recovered = store.recover();
    assert.equal(recovered.snapshotSequence, previous.sequence);
    assert.equal(stateHash(recovered.state), stateHash(world));
    assert.deepEqual(exportGovernorSeats(recovered.state), exportGovernorSeats(world));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a recovered governor seat matches the twin, and the next tick's levy and stipend match", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    const twin = createPrototypeWorld(1847);
    store.initialize(world);
    for (let step = 0; step < 12; step += 1) {
      const result = runTick(world);
      runTick(twin);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    const seats = exportGovernorSeats(world);
    assert.ok(seats.length > 0, "a morning must have seated a governor");
    const recovered = store.recover().state;
    for (const settlementId of Object.keys(world.settlements)) {
      assert.equal(governorId(recovered, settlementId), governorId(world, settlementId), settlementId);
      assert.equal(governorLevyRate(recovered, settlementId), governorLevyRate(world, settlementId), settlementId);
    }
    do {
      runTick(world);
      runTick(twin);
      const recoveredTick = runTick(recovered);
      store.appendTick(recoveredTick.events, recovered, { leadingCount: recoveredTick.leadingCount });
    } while (world.tick % world.ticksPerDay !== 0);
    assert.equal(stateHash(recovered), stateHash(world));
    assert.equal(stateHash(recovered), stateHash(twin));
    for (const [, characterId] of seats) {
      assert.equal(recovered.characters[characterId]?.money, world.characters[characterId]?.money, characterId);
    }
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a legacy store gains pre_start, keeps the type-list fallback, and prunes to two snapshots with seat rows", () => {
  const directory = temporaryDirectory();
  const path = join(directory, "legacy.sqlite");
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE events (
      sequence INTEGER PRIMARY KEY,
      tick INTEGER NOT NULL,
      type TEXT NOT NULL,
      actor_id TEXT,
      target_id TEXT,
      settlement_id TEXT,
      data_json TEXT NOT NULL
    );
    CREATE TABLE snapshots (
      sequence INTEGER PRIMARY KEY,
      tick INTEGER NOT NULL,
      state_json TEXT NOT NULL,
      state_hash TEXT NOT NULL
    );
    CREATE TABLE metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const world = createPrototypeWorld(2718);
  const insertEvent = db.prepare(`
    INSERT INTO events(sequence, tick, type, actor_id, target_id, settlement_id, data_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSnapshot = db.prepare(
    "INSERT INTO snapshots(sequence, tick, state_json, state_hash) VALUES (?, ?, ?, ?)",
  );
  const feeding: Feeding = {};
  const seatsAt = new Map<number, SeatRow>();
  const remember = (sequence: number, seated: WorldState) => {
    seatsAt.set(sequence, exportGovernorSeats(seated));
  };
  db.exec("BEGIN");
  insertSnapshot.run(0, world.tick, JSON.stringify(world), stateHash(world));
  remember(0, world);
  let latestSequence = 0;
  for (let step = 0; step < 181; step += 1) {
    const result = runTick(world);
    for (const event of result.events) {
      insertEvent.run(
        event.sequence,
        event.tick,
        event.type,
        event.actorId ?? null,
        event.targetId ?? null,
        event.settlementId ?? null,
        JSON.stringify(event.data),
      );
      tally(feeding, event);
    }
    const last = result.events.at(-1)!;
    if (world.tick % world.ticksPerDay === 0 || last.sequence - latestSequence >= 5_000) {
      insertSnapshot.run(last.sequence, world.tick, JSON.stringify(world), stateHash(world));
      latestSequence = last.sequence;
      remember(last.sequence, world);
    }
  }
  db.exec("COMMIT");
  db.close();

  const legacyHash = stateHash(world);
  const legacyLast = world.nextEventSequence - 1;
  const store = new WorldStore(path);
  try {
    const columns = store.database.prepare("PRAGMA table_info(events)").all() as Array<{ name: string }>;
    assert.ok(columns.some((column) => column.name === "pre_start"));
    assert.equal(countOf(store, "SELECT COUNT(*) AS n FROM events WHERE pre_start IS NOT NULL"), 0);
    assert.equal(countOf(store, "SELECT COUNT(*) AS n FROM snapshot_seats"), 0);
    assert.ok(store.snapshotCount() > SNAPSHOTS_KEPT);
    sameFeeding(store.feedingCounts(), feeding);

    const death = store.allEvents().find((event) => event.type === "character-died" && event.actorId === "character-12");
    assert.ok(death, "seed 2718's tick-180 death must still be in the legacy log");
    assert.equal(death.tick, 180);
    assert.equal(eventPreStart(death), undefined);
    const deaths = new Set<string>();
    assert.equal(isLeadingEvent(death, deaths), true);
    assert.ok(deaths.has(`news-${death.sequence}`));
    const markedBody: SimEvent = { ...death, data: { ...death.data } };
    markEventPreStart(markedBody, false);
    assert.equal(isLeadingEvent(markedBody, new Set()), false);

    const opened = store.recover();
    assert.equal(stateHash(opened.state), legacyHash);
    assert.deepEqual(exportGovernorSeats(opened.state), exportGovernorSeats(world));

    do {
      const live = runTick(world);
      const stored = runTick(opened.state);
      for (const event of live.events) tally(feeding, event);
      store.appendTick(stored.events, opened.state, { leadingCount: stored.leadingCount });
    } while (world.tick % world.ticksPerDay !== 0);
    remember(world.nextEventSequence - 1, world);

    assert.equal(stateHash(opened.state), stateHash(world));
    assert.equal(store.snapshotCount(), SNAPSHOTS_KEPT);
    const seats = store.database.prepare(
      "SELECT sequence, seats_json FROM snapshot_seats ORDER BY sequence",
    ).all() as Array<{ sequence: number; seats_json: string }>;
    assert.equal(seats.length, 2);
    for (const row of seats) {
      assert.deepEqual(JSON.parse(row.seats_json) as SeatRow, seatsAt.get(row.sequence));
    }
    assert.equal(countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${legacyLast} AND pre_start IS NOT NULL`), 0);
    assert.equal(countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence > ${legacyLast} AND pre_start IS NULL`), 0);
    const floor = world.tick - EVENT_WINDOW_TICKS;
    const oldestKept = seats[0]!.sequence;
    assert.equal(
      countOf(store, `SELECT COUNT(*) AS n FROM events WHERE sequence <= ${oldestKept} AND tick < ${floor}`),
      0,
    );
    assert.ok(store.eventCount() < world.nextEventSequence - 1);
    sameFeeding(store.feedingCounts(), feeding);

    const latest = store.database.prepare(
      "SELECT sequence FROM snapshots ORDER BY sequence DESC LIMIT 1",
    ).get() as { sequence: number };
    store.database.prepare("UPDATE snapshots SET state_hash = ? WHERE sequence = ?").run("f".repeat(64), latest.sequence);
    const fallback = store.recover();
    assert.notEqual(fallback.snapshotSequence, latest.sequence);
    assert.equal(stateHash(fallback.state), stateHash(world));
    assert.deepEqual(exportGovernorSeats(fallback.state), exportGovernorSeats(world));
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("feeding counts stay at the lifetime total after the window drops events", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    store.initialize(world);
    const feeding: Feeding = {};
    let appended = 0;
    for (let step = 0; step < 192; step += 1) {
      const result = runTick(world);
      appended += result.events.length;
      for (const event of result.events) tally(feeding, event);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    assert.equal(world.tick, 192);
    assert.ok(store.eventCount() < appended);
    sameFeeding(store.feedingCounts(), feeding);
    const storedWorked = countOf(store, "SELECT COALESCE(SUM(type = 'worked'), 0) AS n FROM events");
    const lifetimeWorked = Object.values(feeding).reduce((sum, entry) => sum + entry.worked, 0);
    assert.ok(lifetimeWorked > storedWorked);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("archive mode keeps every snapshot and every event", () => {
  const directory = temporaryDirectory();
  const archive = new WorldStore(join(directory, "archive.sqlite"), { archive: true });
  const windowed = new WorldStore(join(directory, "window.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    archive.initialize(world);
    windowed.initialize(world);
    let appended = 0;
    let snapshots = 1;
    let latestSequence = 0;
    for (let step = 0; step < 192; step += 1) {
      const result = runTick(world);
      appended += result.events.length;
      archive.appendTick(result.events, world, { leadingCount: result.leadingCount });
      windowed.appendTick(result.events, world, { leadingCount: result.leadingCount });
      const last = result.events.at(-1)!.sequence;
      if (world.tick % world.ticksPerDay === 0 || last - latestSequence >= 5_000) {
        snapshots += 1;
        latestSequence = last;
      }
    }
    assert.equal(archive.snapshotCount(), snapshots);
    assert.equal(archive.eventCount(), appended);
    assert.ok(snapshots > SNAPSHOTS_KEPT);
    assert.equal(windowed.snapshotCount(), SNAPSHOTS_KEPT);
    assert.ok(windowed.eventCount() < appended);
    assert.equal(stateHash(archive.recover().state), stateHash(world));
    assert.equal(stateHash(windowed.recover().state), stateHash(world));
  } finally {
    archive.close();
    windowed.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("eventsPage stops at the window floor and pages do not overlap", () => {
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    store.initialize(world);
    for (let step = 0; step < 192; step += 1) {
      const result = runTick(world);
      store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    }
    const seen = new Set<number>();
    let cursor: number | null = null;
    let pages = 0;
    for (; pages < 10_000; pages += 1) {
      const page = store.eventsPage(cursor, 50);
      if (page.length === 0) break;
      for (let index = 1; index < page.length; index += 1) {
        assert.ok(page[index]!.sequence > page[index - 1]!.sequence);
      }
      for (const event of page) {
        assert.equal(seen.has(event.sequence), false, `sequence ${event.sequence} repeated`);
        seen.add(event.sequence);
      }
      const oldest = page[0]!.sequence;
      const more = store.countEventsBefore(oldest) > 0;
      cursor = oldest;
      if (!more) break;
    }
    assert.ok(pages < 10_000);
    assert.equal(seen.size, store.eventCount());
    const minSequence = countOf(store, "SELECT MIN(sequence) AS n FROM events");
    assert.equal(store.countEventsBefore(minSequence), 0);
    assert.ok(countOf(store, "SELECT MIN(tick) AS n FROM events") >= world.tick - EVENT_WINDOW_TICKS);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("an unlisted between-tick event throws and listed types are accepted", () => {
  for (const type of OUT_OF_TICK_TYPES) assert.equal(unexpectedBetweenTickType(type), false);
  assert.equal(unexpectedBetweenTickType("battle-resolved"), true);
  const directory = temporaryDirectory();
  const store = new WorldStore(join(directory, "world.sqlite"));
  try {
    const world = createPrototypeWorld(1847);
    store.initialize(world);
    const accepted = submitCommand(world, {
      playerId: "prototype-player",
      type: "character-action",
      action: "work",
    });
    assert.equal(accepted.ok, true);
    if (accepted.ok) store.appendTick([accepted.event], world, { betweenTicks: true });
    const listed = store.database.prepare(
      "SELECT pre_start AS n FROM events WHERE type = 'player-command-accepted'",
    ).get() as { n: number };
    assert.equal(listed.n, 1);
    const result = runTick(world);
    store.appendTick(result.events, world, { leadingCount: result.leadingCount });
    const sample = result.events[0]!;
    const fake: SimEvent = {
      sequence: world.nextEventSequence,
      tick: world.tick,
      type: "battle-resolved",
      actorId: sample.actorId,
      data: {},
    };
    assert.throws(
      () => store.appendTick([fake], world, { betweenTicks: true }),
      /unlisted between-tick event type: battle-resolved/,
    );
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("health reports lifetime events and window events", async () => {
  const directory = temporaryDirectory();
  const app = createDashboardApp({
    databasePath: join(directory, "dashboard.sqlite"),
    seed: 1847,
    reset: true,
    env: { FEED_REASONS: "0" },
  });
  try {
    const base = await new Promise<string>((resolve, reject) => {
      app.server.listen(0, "127.0.0.1", () => {
        const address = app.server.address();
        if (!address || typeof address === "string") {
          reject(new Error("Dashboard did not bind a TCP port"));
          return;
        }
        resolve(`http://127.0.0.1:${address.port}`);
      });
    });
    const advance = await fetch(`${base}/api/advance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticks: 1 }),
    });
    assert.equal(advance.status, 200);
    const health = await (await fetch(`${base}/api/health`)).json() as {
      ok: boolean;
      tick: number;
      events: number;
      lifetimeEvents: number;
      windowEvents: number;
    };
    const world = app.getWorld();
    assert.equal(health.ok, true);
    assert.equal(health.tick, world.tick);
    assert.equal(health.lifetimeEvents, Math.max(0, world.nextEventSequence - 1));
    assert.equal(health.events, health.lifetimeEvents);
    assert.equal(health.windowEvents, health.lifetimeEvents);
    assert.ok(health.lifetimeEvents > 0);
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

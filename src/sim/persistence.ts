import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { exportGovernorSeats, importGovernorSeats, transplantGovernorSeats } from "./governor.ts";
import { normalizeWorldState, stateHash } from "./state.ts";
import { markEventPreStart, replayWithSilentStarts, unexpectedBetweenTickType } from "./tick-start.ts";
import type { SimEvent, WorldState } from "./types.ts";

/** Largest event-feed page a player may request in one read. */
export const EVENT_FEED_PAGE_LIMIT = 200;
/**
 * Largest check-in read. A month of this campaign is about 20–28 thousand
 * events. Past this cap the newest rows inside the tick window are kept.
 */
export const CHECK_IN_READ_CAP = 40_000;
/** Page size used when a request does not ask for one. */
export const EVENT_FEED_PAGE_DEFAULT = 100;
/**
 * How many ticks of events the store keeps behind the newest tick: the 180-tick
 * check-in window (`CHECK_IN_TICKS`, `dashboard/view-model.ts`; a literal here,
 * the sim does not import the dashboard). Events after the latest snapshot are
 * always kept, whatever their age. Events after the previous snapshot
 * (the fallback) are kept too, so a hash mismatch can replay from it.
 */
export const EVENT_WINDOW_TICKS = 180;
/** Window mode keeps the latest snapshot and the one before it, so recover has a fallback. */
export const SNAPSHOTS_KEPT = 2;

export interface AppendTickOptions {
  /** Front events from `runTick` that precede the silent start (deaths and their news). */
  leadingCount?: number;
  /** This append is a between-tick command, briefing, or conversation write, not a `runTick` batch. */
  betweenTicks?: boolean;
}

export interface WorldStoreOptions {
  /**
   * Keep every snapshot and every event, as the store did before it became a
   * window. Off by default. For debugging and for the reporting CLI.
   */
  archive?: boolean;
  windowTicks?: number;
}

export interface RecoveryResult {
  state: WorldState;
  snapshotSequence: number;
  replayedEvents: number;
}

interface SnapshotRow {
  sequence: number;
  state_json: string;
  state_hash: string;
}

interface EventRow {
  sequence: number;
  tick: number;
  type: string;
  actor_id: string | null;
  target_id: string | null;
  settlement_id: string | null;
  data_json: string;
  pre_start: number | null;
}

function typeFilter(omitTypes: readonly string[]): { clause: string; params: string[] } {
  if (omitTypes.length === 0) return { clause: "", params: [] };
  const placeholders = omitTypes.map(() => "?").join(", ");
  return { clause: ` AND type NOT IN (${placeholders})`, params: [...omitTypes] };
}

export class WorldStore {
  readonly database: DatabaseSync;
  private readonly archive: boolean;
  private readonly windowTicks: number;

  constructor(path: string, options: WorldStoreOptions = {}) {
    this.archive = options.archive === true;
    this.windowTicks = options.windowTicks ?? EVENT_WINDOW_TICKS;
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA journal_mode = WAL");
    this.database.exec("PRAGMA synchronous = NORMAL");
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS events (
        sequence INTEGER PRIMARY KEY,
        tick INTEGER NOT NULL,
        type TEXT NOT NULL,
        actor_id TEXT,
        target_id TEXT,
        settlement_id TEXT,
        data_json TEXT NOT NULL,
        pre_start INTEGER
      );
      CREATE INDEX IF NOT EXISTS events_tick_index ON events(tick);
      CREATE INDEX IF NOT EXISTS events_type_index ON events(type);
      CREATE TABLE IF NOT EXISTS snapshots (
        sequence INTEGER PRIMARY KEY,
        tick INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        state_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snapshot_seats (
        sequence INTEGER PRIMARY KEY,
        seats_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS feeding_counts (
        actor_id TEXT PRIMARY KEY,
        worked INTEGER NOT NULL DEFAULT 0,
        voyages INTEGER NOT NULL DEFAULT 0,
        battles INTEGER NOT NULL DEFAULT 0
      );
    `);
    // Lifetime counts used to be read from the whole log. The log is a window now,
    // so they are kept as a running total. A store written before this table
    // existed is counted once, from the events it still has.
    const eventCols = this.database.prepare("PRAGMA table_info(events)").all() as Array<{ name: string }>;
    if (!eventCols.some((column) => column.name === "pre_start")) {
      this.database.exec("ALTER TABLE events ADD COLUMN pre_start INTEGER");
    }
    const counted = this.database.prepare("SELECT value FROM metadata WHERE key = 'feeding-counts'").get();
    if (!counted) {
      this.database.exec(`
        INSERT INTO feeding_counts(actor_id, worked, voyages, battles)
        SELECT actor_id,
               SUM(type = 'worked'), SUM(type = 'travel-started'), SUM(type = 'battle-resolved')
        FROM events
        WHERE actor_id IS NOT NULL AND type IN ('worked', 'travel-started', 'battle-resolved')
        GROUP BY actor_id;
        INSERT INTO metadata(key, value) VALUES ('feeding-counts', '1');
      `);
    }
  }

  hasWorld(): boolean {
    const row = this.database.prepare("SELECT COUNT(*) AS count FROM snapshots").get() as { count: number };
    return row.count > 0;
  }

  initialize(world: WorldState): void {
    if (this.hasWorld()) throw new Error("World store is already initialized");
    const insertSnapshot = this.database.prepare(
      "INSERT INTO snapshots(sequence, tick, state_json, state_hash) VALUES (?, ?, ?, ?)",
    );
    const insertMetadata = this.database.prepare(
      "INSERT INTO metadata(key, value) VALUES (?, ?)",
    );
    this.database.exec("BEGIN IMMEDIATE");
    try {
      insertSnapshot.run(0, world.tick, JSON.stringify(world), stateHash(world));
      this.database.prepare("INSERT INTO snapshot_seats(sequence, seats_json) VALUES (?, ?)").run(0, JSON.stringify(exportGovernorSeats(world)));
      insertMetadata.run("scenario", world.scenario);
      insertMetadata.run("seed", String(world.seed));
      insertMetadata.run("schema-version", String(world.version));
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  appendTick(events: SimEvent[], world: WorldState, options: AppendTickOptions = {}): void {
    if (events.length === 0) return;
    const insertEvent = this.database.prepare(`
      INSERT INTO events(sequence, tick, type, actor_id, target_id, settlement_id, data_json, pre_start)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSnapshot = this.database.prepare(`
      INSERT OR REPLACE INTO snapshots(sequence, tick, state_json, state_hash)
      VALUES (?, ?, ?, ?)
    `);
    const insertSeats = this.database.prepare("INSERT OR REPLACE INTO snapshot_seats(sequence, seats_json) VALUES (?, ?)");
    const addFeeding = this.database.prepare(`
      INSERT INTO feeding_counts(actor_id, worked, voyages, battles) VALUES (?, ?, ?, ?)
      ON CONFLICT(actor_id) DO UPDATE SET
        worked = worked + excluded.worked, voyages = voyages + excluded.voyages, battles = battles + excluded.battles
    `);
    const updateSchemaVersion = this.database.prepare(`
      INSERT INTO metadata(key, value) VALUES ('schema-version', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    const latestSnapshot = this.database
      .prepare("SELECT sequence FROM snapshots ORDER BY sequence DESC LIMIT 1")
      .get() as { sequence: number };
    const lastSequence = events.at(-1)!.sequence;
    const shouldSnapshot =
      world.tick % world.ticksPerDay === 0 || lastSequence - latestSnapshot.sequence >= 5_000;

    let lastTickAdvanced = -1;
    for (let i = 0; i < events.length; i++) if (events[i]!.type === "tick-advanced") lastTickAdvanced = i;
    const leadingCount = options.leadingCount ?? 0;
    const preStartOf = (index: number, event: SimEvent): number => {
      if (options.betweenTicks) {
        if (unexpectedBetweenTickType(event.type)) {
          throw new Error(`unlisted between-tick event type: ${event.type}`);
        }
        return 1;
      }
      if (index < leadingCount) return 1;
      if (lastTickAdvanced >= 0 && index > lastTickAdvanced) {
        if (unexpectedBetweenTickType(event.type)) {
          throw new Error(`unlisted between-tick event type: ${event.type}`);
        }
        return 1;
      }
      return 0;
    };

    this.database.exec("BEGIN IMMEDIATE");
    try {
      for (const [index, event] of events.entries()) {
        insertEvent.run(
          event.sequence,
          event.tick,
          event.type,
          event.actorId ?? null,
          event.targetId ?? null,
          event.settlementId ?? null,
          JSON.stringify(event.data),
          preStartOf(index, event),
        );
        if (event.actorId) {
          if (event.type === "worked") addFeeding.run(event.actorId, 1, 0, 0);
          else if (event.type === "travel-started") addFeeding.run(event.actorId, 0, 1, 0);
          else if (event.type === "battle-resolved") addFeeding.run(event.actorId, 0, 0, 1);
        }
      }
      updateSchemaVersion.run(String(world.version));
      if (shouldSnapshot) {
        insertSnapshot.run(lastSequence, world.tick, JSON.stringify(world), stateHash(world));
        // The seat map is not in the hash, so it is stored beside the snapshot.
        insertSeats.run(lastSequence, JSON.stringify(exportGovernorSeats(world)));
        if (!this.archive) {
          // Keep the latest snapshot and the previous one. Events after the
          // older of those, and the last windowTicks of events, stay.
          const kept = this.database
            .prepare("SELECT sequence FROM snapshots ORDER BY sequence DESC LIMIT ?")
            .all(SNAPSHOTS_KEPT) as Array<{ sequence: number }>;
          // A store written before seat rows existed has none. Fill the rows we
          // are about to keep while sequence 0 and the events are still here.
          // Dropping them first would leave the previous snapshot with no seats
          // and no opening world, so a hash mismatch could not fall back to it.
          for (const row of kept) this.backfillMissingSeatRow(row.sequence);
          const oldestKept = kept[kept.length - 1]!.sequence;
          this.database.prepare("DELETE FROM snapshots WHERE sequence < ?").run(oldestKept);
          this.database.prepare("DELETE FROM snapshot_seats WHERE sequence < ?").run(oldestKept);
          this.database.prepare("DELETE FROM events WHERE sequence <= ? AND tick < ?").run(oldestKept, world.tick - this.windowTicks);
        }
      }
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  recover(): RecoveryResult {
    const snapshots = this.database
      .prepare("SELECT sequence, state_json, state_hash FROM snapshots ORDER BY sequence DESC LIMIT ?")
      .all(SNAPSHOTS_KEPT) as unknown as SnapshotRow[];
    if (snapshots.length === 0) throw new Error("World store has no snapshot");

    let lastError: Error | undefined;
    for (const snapshot of snapshots) {
      const state = JSON.parse(snapshot.state_json) as WorldState;
      const storedVersion = (state as unknown as { version: number }).version;
      if (storedVersion !== 3 && storedVersion !== 4 && storedVersion !== 5) {
        lastError = new Error(`World schema ${storedVersion} is incompatible with schema 5; start this milestone with --reset`);
        continue;
      }
      const actualHash = stateHash(state);
      if (actualHash !== snapshot.state_hash) {
        lastError = new Error(`Snapshot hash mismatch at sequence ${snapshot.sequence}`);
        continue;
      }
      normalizeWorldState(state);
      const stored = this.database
        .prepare("SELECT seats_json FROM snapshot_seats WHERE sequence = ?")
        .get(snapshot.sequence) as { seats_json: string } | undefined;
      if (stored) importGovernorSeats(state, JSON.parse(stored.seats_json) as Array<[string, string, string]>);
      else this.restoreGovernorSeats(state, snapshot.sequence);

      const rows = this.database
        .prepare("SELECT * FROM events WHERE sequence > ? ORDER BY sequence")
        .all(snapshot.sequence) as unknown as EventRow[];
      this.replayEvents(state, rows);

      return {
        state,
        snapshotSequence: snapshot.sequence,
        replayedEvents: rows.length,
      };
    }
    throw lastError ?? new Error("World store has no snapshot");
  }

  /**
   * Write a seat row for a snapshot that does not have one, using the shadow
   * replay from sequence 0. No-op when the row is already there. Called before
   * the window deletes the opening snapshot.
   */
  private backfillMissingSeatRow(sequence: number): void {
    const existing = this.database.prepare("SELECT sequence FROM snapshot_seats WHERE sequence = ?").get(sequence);
    if (existing) return;
    const snap = this.database
      .prepare("SELECT state_json FROM snapshots WHERE sequence = ?")
      .get(sequence) as { state_json: string } | undefined;
    if (!snap) return;
    const state = JSON.parse(snap.state_json) as WorldState;
    normalizeWorldState(state);
    this.restoreGovernorSeats(state, sequence);
    this.database.prepare("INSERT INTO snapshot_seats(sequence, seats_json) VALUES (?, ?)").run(
      sequence,
      JSON.stringify(exportGovernorSeats(state)),
    );
  }

  /**
   * The seat is not in the snapshot. Replay from the opening world through
   * the snapshot's last event, then keep only the seat map. Coins and streaks
   * stay on the snapshot, which already includes them.
   */
  private restoreGovernorSeats(state: WorldState, snapshotSequence: number): void {
    if (snapshotSequence <= 0) return;
    const opening = this.database
      .prepare("SELECT state_json FROM snapshots WHERE sequence = 0")
      .get() as { state_json: string } | undefined;
    if (!opening) throw new Error("World store has no opening snapshot");
    const shadow = JSON.parse(opening.state_json) as WorldState;
    normalizeWorldState(shadow);
    const rows = this.database
      .prepare("SELECT * FROM events WHERE sequence <= ? ORDER BY sequence")
      .all(snapshotSequence) as unknown as EventRow[];
    replayWithSilentStarts(shadow, rows.map((row) => this.rowToEvent(row)));
    transplantGovernorSeats(shadow, state);
  }

  /**
   * Replay events after a snapshot.
   *
   * A day-boundary snapshot is taken when the clock lands on a morning, before
   * that morning's desertion and stipend. Both are reapplied before the
   * tick's events. A tick that is not a morning still refreshes the seat.
   */
  private replayEvents(state: WorldState, rows: EventRow[]): void {
    replayWithSilentStarts(state, rows.map((row) => this.rowToEvent(row)));
  }

  allEvents(): SimEvent[] {
    const rows = this.database
      .prepare("SELECT * FROM events ORDER BY sequence")
      .all() as unknown as EventRow[];
    return rows.map((row) => this.rowToEvent(row));
  }

  recentEvents(limit = 80): SimEvent[] {
    const safeLimit = Math.max(1, Math.min(5_000, Math.floor(limit)));
    const rows = this.database
      .prepare("SELECT * FROM events ORDER BY sequence DESC LIMIT ?")
      .all(safeLimit) as unknown as EventRow[];
    return rows.reverse().map((row) => this.rowToEvent(row));
  }

  /**
   * Events from `minTick` forward, oldest first, capped so one check-in cannot
   * read the whole log.
   *
   * The cap is 40,000. A month of this campaign is about 20–28 thousand events
   * (measured at tick 1200). When the window is larger than the cap, the newest
   * rows inside it are kept.
   */
  eventsSinceTick(minTick: number, limit = CHECK_IN_READ_CAP): SimEvent[] {
    const safeLimit = Math.max(1, Math.min(CHECK_IN_READ_CAP, Math.floor(limit)));
    const floorTick = Math.max(0, Math.floor(minTick));
    const rows = this.database
      .prepare("SELECT * FROM events WHERE tick >= ? ORDER BY sequence DESC LIMIT ?")
      .all(floorTick, safeLimit) as unknown as EventRow[];
    return rows.reverse().map((row) => this.rowToEvent(row));
  }

  /**
   * Reads one page of event history, oldest-first within the page.
   *
   * With no cursor this returns the newest page. Pass the previous page's
   * `oldestSequence` as the cursor to walk further back: the query is strictly
   * `sequence < cursor`, so pages never overlap and a client can reconstruct
   * the whole feed without gaps.
   *
   * `omitTypes` drops rows before the limit is applied, so a page fills with
   * the rows the caller will actually return.
   */
  eventsPage(beforeSequence: number | null, limit: number, omitTypes: readonly string[] = []): SimEvent[] {
    const safeLimit = Math.max(1, Math.min(EVENT_FEED_PAGE_LIMIT, Math.floor(limit)));
    const filter = typeFilter(omitTypes);
    const rows = (beforeSequence === null
      ? this.database.prepare(`SELECT * FROM events WHERE 1 = 1${filter.clause} ORDER BY sequence DESC LIMIT ?`).all(...filter.params, safeLimit)
      : this.database
        .prepare(`SELECT * FROM events WHERE sequence < ?${filter.clause} ORDER BY sequence DESC LIMIT ?`)
        .all(beforeSequence, ...filter.params, safeLimit)) as unknown as EventRow[];
    return rows.reverse().map((row) => this.rowToEvent(row));
  }

  /** Counts events strictly older than the cursor, which is how a page reports `hasMore`. */
  countEventsBefore(beforeSequence: number | null, omitTypes: readonly string[] = []): number {
    const filter = typeFilter(omitTypes);
    const row = (beforeSequence === null
      ? this.database.prepare(`SELECT COUNT(*) AS count FROM events WHERE 1 = 1${filter.clause}`).get(...filter.params)
      : this.database.prepare(`SELECT COUNT(*) AS count FROM events WHERE sequence < ?${filter.clause}`).get(beforeSequence, ...filter.params)) as { count: number };
    return row.count;
  }

  snapshotCount(): number {
    const row = this.database.prepare("SELECT COUNT(*) AS count FROM snapshots").get() as { count: number };
    return row.count;
  }

  /**
   * Lifetime counts of the three feeding events, per actor.
   *
   * A running total, updated with the events. Pruning the window does not
   * reduce it. Nothing is written onto the world. A character with none of
   * these events is absent; the caller treats that as zero.
   */
  feedingCounts(): Record<string, { worked: number; voyages: number; battles: number }> {
    const rows = this.database
      .prepare("SELECT actor_id AS actorId, worked, voyages, battles FROM feeding_counts")
      .all() as Array<{ actorId: string; worked: number; voyages: number; battles: number }>;
    const counts: Record<string, { worked: number; voyages: number; battles: number }> = {};
    for (const row of rows) counts[row.actorId] = { worked: Number(row.worked), voyages: Number(row.voyages), battles: Number(row.battles) };
    return counts;
  }

  eventCount(omitTypes: readonly string[] = []): number {
    const filter = typeFilter(omitTypes);
    const row = this.database.prepare(`SELECT COUNT(*) AS count FROM events WHERE 1 = 1${filter.clause}`).get(...filter.params) as { count: number };
    return row.count;
  }

  close(): void {
    this.database.close();
  }

  private rowToEvent(row: EventRow): SimEvent {
    const event: SimEvent = {
      sequence: row.sequence,
      tick: row.tick,
      type: row.type,
      actorId: row.actor_id ?? undefined,
      targetId: row.target_id ?? undefined,
      settlementId: row.settlement_id ?? undefined,
      data: JSON.parse(row.data_json) as Record<string, unknown>,
    };
    // Null is a legacy row: replay falls back to the between-tick type list.
    if (row.pre_start === 1) markEventPreStart(event, true);
    else if (row.pre_start === 0) markEventPreStart(event, false);
    return event;
  }
}

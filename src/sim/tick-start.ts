import { noteMorningDesertion, type DesertionNotice } from "./desertion.ts";
import { payGovernorStipends, syncGovernorSeats } from "./governor.ts";
import { applyEvent } from "./state.ts";
import type { SimEvent, WorldState } from "./types.ts";

/**
 * Silent start of a tick: desertion, then the governor seat, then the stipend.
 *
 * None of the three is fully described by the log. Desertion emits only when
 * someone leaves. The seat is not a field. The stipend emits nothing. A
 * replay applies this before the tick's events so the later absolutes land
 * on the same coins.
 */
export function applySilentTickStart(world: WorldState): DesertionNotice[] {
  const notices = noteMorningDesertion(world);
  syncGovernorSeats(world);
  payGovernorStipends(world);
  return notices;
}

/**
 * Replay a log, reapplying the silent start before each tick's events.
 *
 * Does not run the start after the final `tick-advanced`. The next `runTick`
 * applies that morning.
 */
const preStartMarks = new WeakMap<SimEvent, boolean>();

/** Store-only: this event precedes the silent start of its tick. Not on the world and not hashed. */
export function markEventPreStart(event: SimEvent, value: boolean): void {
  preStartMarks.set(event, value);
}

export function eventPreStart(event: SimEvent): boolean | undefined {
  return preStartMarks.get(event);
}

export function replayWithSilentStarts(state: WorldState, events: readonly SimEvent[]): void {
  let index = 0;
  let atStart = events.length > 0;
  while (index < events.length) {
    if (atStart) {
      // Prefer the store's pre_start column when it is present. A legacy row
      // (no mark) falls back to the between-tick type list plus aging deaths
      // and their news. Consume that whole leading block before the silent start.
      const deaths = new Set<string>();
      while (index < events.length) {
        const leading = events[index];
        if (!isLeadingEvent(leading, deaths)) break;
        applyEvent(state, leading);
        index += 1;
      }
      // Events submitted after the last tick: that morning has not run yet.
      if (index >= events.length) break;
      applySilentTickStart(state);
      atStart = false;
      continue;
    }
    const event = events[index];
    applyEvent(state, event);
    index += 1;
    if (event.type === "tick-advanced") atStart = true;
  }
}

/**
 * Event types appended outside `runTick` (commands.ts, conversations.ts,
 * briefing.ts via the dashboard store). `runTick` never emits them, so they
 * can only sit between a `tick-advanced` and the next tick's own events.
 */
export const OUT_OF_TICK_TYPES = new Set<string>([
  "player-command-accepted",
  "conversation-thread-created",
  "conversation-message-sent",
  "conversation-reply-scheduled",
  "conversation-reply-created",
  "briefing-item-acknowledged",
  "reporting-officer-assigned",
]);

/** Item id of a `news-posted` record, or "" when the payload has none. */
function leadingNewsId(event: SimEvent): string {
  const record = event.data?.record as { item?: { id?: unknown } } | undefined;
  return typeof record?.item?.id === "string" ? record.item.id : "";
}

/**
 * A between-tick event (command, conversation, briefing) whose type is not in
 * `OUT_OF_TICK_TYPES`. The store throws when one is appended; a test should fail
 * the same way when a new type appears between ticks.
 */
export function unexpectedBetweenTickType(type: string): boolean {
  return !OUT_OF_TICK_TYPES.has(type);
}

export function isLeadingEvent(event: SimEvent, deaths: Set<string>): boolean {
  const marked = preStartMarks.get(event);
  if (marked === true) {
    if (event.type === "character-died") deaths.add(`news-${event.sequence}`);
    return true;
  }
  if (marked === false) return false;
  // Proof hook: recover with USE_COLUMN_ONLY=1 ignores the type list, so a
  // pass means the store column is what replay used. Legacy rows (no mark) then
  // look like body events.
  if (process.env.USE_COLUMN_ONLY === "1") return false;
  // Legacy: no column. Same type list as the replay-leading-block patch.
  if (event.type === "character-died") {
    deaths.add(`news-${event.sequence}`);
    return true;
  }
  if (OUT_OF_TICK_TYPES.has(event.type)) return true;
  return event.type === "news-posted" && deaths.has(leadingNewsId(event));
}

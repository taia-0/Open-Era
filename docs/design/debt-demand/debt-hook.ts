// debt-demand.md §5: the npc-threads hook rule for debt demands. Harness only, never imported by src/.
// Runs after runTick and after the npc-threads hook (human-contracts/thread-hook.ts `openNpcThreads`), with the same gates in the same order:
// feed-visible, sender known, pair rule, receiver/pair/sender caps (npc-threads.md 6.4: no receiver cap, pair 3, sender 9, per 100 ticks).
// Status notices on the human's own debt (refused/lapsed, and the payment that lifts a block) bypass the pair rule and the caps, the same way
// Lead ruling 3 (OER-10) treats contract status notices on a contract the human accepted. The demand opener itself does not bypass.
import { classifyMessage } from "../../../src/sim/conversations.ts";
import { applyEvent } from "../../../src/sim/state.ts";
import { projectEventFeed } from "../../../src/dashboard/view-model.ts";
import type { ConversationMessage, ConversationThread, DebtDemand, EventDraft, SimEvent, WorldState } from "../../../src/sim/types.ts";
import { WINDOW, humans } from "../npc-threads/triggers.ts";

export interface Caps { perReceiver: number; perPair: number; perSender: number }
export interface DebtCandidate { trigger: string; template: string; sequence: number; tick: number; senderId: string; receiverId: string; debtId: string; notice: boolean; awaitsReply: boolean; text: string; summary: string | null }
export interface DebtDrop { reason: "not-visible" | "sender-unknown" | "sender-gone" | "pair-open" | "cap-receiver" | "cap-pair" | "cap-sender"; template: string; tick: number }
type Origin = { trigger: string; sequence: number; debtId?: string };
type Marked = ConversationMessage & { origin?: Origin };
const originOf = (m: ConversationMessage) => (m as Marked).origin;

/** No number in any text: the amount lives on the debt card, which already shows it to the debtor. */
export const TEXT_DEMAND = (faction: string) => `${faction} has had nothing from you on your debt for a long while. Pay it in full, or refuse.`;
export const TEXT_REFUSED = (faction: string) => `Then ${faction} will offer you no contracts until the debt is paid.`;
export const TEXT_LAPSED = (faction: string) => `You did not answer. ${faction} will offer you no contracts until the debt is paid.`;
export const TEXT_PAID_ON_DEMAND = "Paid in full. We are square.";
export const TEXT_BLOCK_LIFTED = (faction: string) => `Your debt is paid. ${faction} will deal with you again.`;

function candidates(world: WorldState, ev: SimEvent): DebtCandidate[] {
  const hs = humans(world);
  const faction = (id: unknown) => (typeof id === "string" ? world.factions[id]?.name ?? id : "the faction");
  const summaryFor = (viewer: string) => { const rows = projectEventFeed(world, viewer, [ev]); return rows.length ? String((rows[0] as Record<string, unknown>).summary ?? "") || null : null; };
  const base = { sequence: ev.sequence, tick: ev.tick, trigger: ev.type, debtId: String(ev.data.debtId ?? "") };
  if (ev.type === "debt-demanded" && ev.targetId && hs.includes(ev.targetId)) {
    return [{ ...base, template: "debt.demand", senderId: ev.actorId!, receiverId: ev.targetId, notice: false, awaitsReply: true, text: TEXT_DEMAND(faction(ev.data.creditorFactionId)), summary: summaryFor(ev.targetId) }];
  }
  if (ev.type === "debt-demand-refused" && ev.actorId && hs.includes(ev.actorId)) {
    const d = ev.data.demand as DebtDemand;
    return [{ ...base, template: d.refusal === "lapsed" ? "debt.lapsed" : "debt.refused", senderId: d.demanderId, receiverId: ev.actorId, notice: true, awaitsReply: false, text: (d.refusal === "lapsed" ? TEXT_LAPSED : TEXT_REFUSED)(faction(ev.data.creditorFactionId)), summary: summaryFor(ev.actorId) }];
  }
  // A payment that closes a demanded row: the pay verb's own close, or the daily collection finishing a refused (blocked) row.
  if (ev.type === "debt-repaid" && ev.data.closed === true && ev.actorId && hs.includes(ev.actorId) && (ev.data.demandAnswer === "paid" || ev.data.demandStatus === "refused")) {
    const sender = typeof ev.data.demanderId === "string" ? ev.data.demanderId : "";
    const lifted = ev.data.demandStatus === "refused";
    return [{ ...base, template: lifted ? "debt.block-lifted" : "debt.paid", senderId: sender, receiverId: ev.actorId, notice: true, awaitsReply: false, text: lifted ? TEXT_BLOCK_LIFTED(faction(ev.targetId)) : TEXT_PAID_ON_DEMAND, summary: summaryFor(ev.actorId) }];
  }
  return [];
}

function emit(world: WorldState, events: SimEvent[], draft: EventDraft): void {
  const ev: SimEvent = { sequence: world.nextEventSequence, tick: world.tick, ...draft };
  applyEvent(world, ev);
  events.push(ev);
}

export function openDebtThreads(world: WorldState, tickEvents: SimEvent[], caps: Caps, drops: DebtDrop[], opened: DebtCandidate[]): SimEvent[] {
  const events: SimEvent[] = [];
  const player = Object.values(world.players)[0];
  for (const ev of tickEvents) for (const c of candidates(world, ev)) {
    const drop = (reason: DebtDrop["reason"]) => drops.push({ reason, template: c.template, tick: c.tick });
    if (c.summary === null) { drop("not-visible"); continue; }
    const sender = world.characters[c.senderId];
    if (!sender || sender.dead) { drop("sender-gone"); continue; }
    if (!player.knownCharacterIds.includes(c.senderId)) { drop("sender-unknown"); continue; }
    const participantIds = [c.senderId, c.receiverId].sort();
    const direct = Object.values(world.conversationThreads).find((t) => t.kind === "direct" && t.participantIds.length === 2 && t.participantIds[0] === participantIds[0] && t.participantIds[1] === participantIds[1]);
    const msgs = direct ? world.conversationMessages.filter((m) => m.threadId === direct.id) : [];
    if (!c.notice) {
      const last = [...msgs].reverse().find((m) => originOf(m) && m.senderId === c.senderId && originOf(m)!.trigger === c.trigger);
      const answered = last ? msgs.some((m) => m.senderId === c.receiverId && m.createdTick >= last.createdTick) || demandClosed(world, last) : true;
      if (last && !answered && c.tick - last.createdTick < WINDOW) { drop("pair-open"); continue; }
      const recent = world.conversationMessages.filter((m) => originOf(m) && m.createdTick > c.tick - 100);
      const inThread = (m: ConversationMessage) => world.conversationThreads[m.threadId]?.participantIds ?? [];
      if (recent.filter((m) => inThread(m).includes(c.receiverId) && m.senderId !== c.receiverId).length >= caps.perReceiver) { drop("cap-receiver"); continue; }
      if (recent.filter((m) => m.senderId === c.senderId && inThread(m).includes(c.receiverId)).length >= caps.perPair) { drop("cap-pair"); continue; }
      if (recent.filter((m) => m.senderId === c.senderId).length >= caps.perSender) { drop("cap-sender"); continue; }
    }
    let thread: ConversationThread | undefined = direct;
    if (!thread) {
      thread = { id: `thread-${String(world.nextThreadSequence).padStart(5, "0")}`, kind: "direct", title: sender.name.slice(0, 60), participantIds, createdById: c.senderId, createdTick: world.tick, lastMessageTick: null };
      emit(world, events, { type: "conversation-thread-created", actorId: c.senderId, targetId: c.receiverId, data: { thread, nextThreadSequence: world.nextThreadSequence + 1 } });
    }
    const message: Marked = { id: `message-${String(world.nextMessageSequence).padStart(6, "0")}`, threadId: thread.id, senderId: c.senderId, body: c.text.slice(0, 800), createdTick: world.tick, source: "autonomous", tags: classifyMessage(c.text), origin: { trigger: c.trigger, sequence: c.sequence, debtId: c.debtId } };
    emit(world, events, { type: "conversation-message-sent", actorId: c.senderId, targetId: c.receiverId, data: { message, nextMessageSequence: world.nextMessageSequence + 1 } });
    opened.push(c);
  }
  return events;
}

/** A demand opener is answered once its demand is no longer open: paid (the row is gone), refused, or lapsed (any close, like contract ruling 4). */
export function demandClosed(world: WorldState, m: ConversationMessage): boolean {
  const o = originOf(m); if (o?.trigger !== "debt-demanded" || !o.debtId) return false;
  for (const c of Object.values(world.characters)) { const row = c.debts.find((d) => d.id === o.debtId); if (row) return row.demand?.status !== "open"; }
  return true;
}

/** Debt-demand openers still in the viewer's request tab: the demand is open and the viewer has not written since. */
export function openDemandThreads(world: WorldState, viewerId: string): number {
  return world.conversationMessages.filter((m) => originOf(m)?.trigger === "debt-demanded" && world.conversationThreads[m.threadId]?.participantIds.includes(viewerId) && !demandClosed(world, m)
    && !world.conversationMessages.some((x) => x.threadId === m.threadId && x.senderId === viewerId && x.createdTick >= m.createdTick)).length;
}

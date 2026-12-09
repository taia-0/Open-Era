// debt-demand.md rev 3 §6.3: the npc-threads hook rule for debt demands. Harness only, never imported by src/.
// Runs after runTick and after the npc-threads hook (human-contracts/thread-hook.ts `openNpcThreads`).
// Rev 2, Lead ruling 6: demand threads skip the pair rule and the rate caps, like accepted-contract notices (human-contracts.md §4 rule 8): the demand opener
// AND every notice on the human's own debt. Feed-visibility and sender-known still apply. One thread per debt: a thread is found by the debt id on its
// openers, never by the pair, and carries an optional `debtId` mark (a storage addition of the same kind as `origin` on a message, §6.3).
import { classifyMessage } from "../../../src/sim/conversations.ts";
import { applyEvent } from "../../../src/sim/state.ts";
import { projectEventFeed } from "../../../src/dashboard/view-model.ts";
import type { ConversationMessage, ConversationThread, DebtDemand, EventDraft, SimEvent, WorldState } from "../../../src/sim/types.ts";
import { humans } from "../npc-threads/triggers.ts";

export interface DebtCandidate { trigger: string; template: string; sequence: number; tick: number; senderId: string; receiverId: string; debtId: string; notice: boolean; awaitsReply: boolean; text: string; summary: string | null }
export interface DebtDrop { reason: "not-visible" | "sender-unknown" | "sender-gone"; template: string; tick: number }
type Origin = { trigger: string; sequence: number; debtId?: string };
type Marked = ConversationMessage & { origin?: Origin };
type DebtThread = ConversationThread & { debtId?: string };
const originOf = (m: ConversationMessage) => (m as Marked).origin;

/** No number in any text: the amount lives on the debt card, which already shows it to the debtor. */
export const TEXT_DEMAND = (faction: string) => `${faction} has had nothing from you on your debt for a long while. Pay the debt, or all you can toward it, or refuse. Paying less than that counts as a refusal.`;
export const TEXT_REFUSED = (faction: string) => `Then ${faction} will offer you no contracts until the debt is paid.`;
export const TEXT_SHORT = (faction: string) => `You paid, but less than you could. ${faction} counts that as a refusal and will offer you no contracts until the debt is paid.`;
export const TEXT_LAPSED = (faction: string) => `You did not answer. ${faction} will offer you no contracts until the debt is paid.`;
export const TEXT_PAID_ON_DEMAND = "Paid in full. We are square.";
export const TEXT_BLOCK_LIFTED = (faction: string) => `Your debt is paid. ${faction} will deal with you again.`;
// A part payment writes no notice: it is the player's own action and the demand simply closes (ruling 1).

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
    return [{ ...base, template: d.refusal === "lapsed" ? "debt.lapsed" : d.refusal === "short" ? "debt.short" : "debt.refused", senderId: d.demanderId, receiverId: ev.actorId, notice: true, awaitsReply: false, text: (d.refusal === "lapsed" ? TEXT_LAPSED : d.refusal === "short" ? TEXT_SHORT : TEXT_REFUSED)(faction(ev.data.creditorFactionId)), summary: summaryFor(ev.actorId) }];
  }
  // A payment that closes a row that carried a demand: the verb on an open demand (debt.paid), the daily collection finishing an open one (debt.paid), or any
  // full payment of a refused row, by the verb or the collection (debt.block-lifted, ruling 4). A good-faith part payment writes nothing; a short payment is followed by a refusal and posts debt.short.
  if (ev.type === "debt-repaid" && ev.data.closed === true && ev.actorId && hs.includes(ev.actorId) && typeof ev.data.demandStatus === "string") {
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

export function openDebtThreads(world: WorldState, tickEvents: SimEvent[], drops: DebtDrop[], opened: DebtCandidate[]): SimEvent[] {
  const events: SimEvent[] = [];
  const player = Object.values(world.players)[0];
  for (const ev of tickEvents) for (const c of candidates(world, ev)) {
    const drop = (reason: DebtDrop["reason"]) => drops.push({ reason, template: c.template, tick: c.tick });
    if (c.summary === null) { drop("not-visible"); continue; }
    const sender = world.characters[c.senderId];
    if (!sender || sender.dead) { drop("sender-gone"); continue; }
    if (!player.knownCharacterIds.includes(c.senderId)) { drop("sender-unknown"); continue; }
    // One thread per debt: found by the debt id on a stored opener. No pair rule, no caps (ruling 6).
    const existing = world.conversationMessages.find((m) => originOf(m)?.debtId === c.debtId && world.conversationThreads[m.threadId]?.participantIds.includes(c.receiverId));
    let thread: ConversationThread | undefined = existing ? world.conversationThreads[existing.threadId] : undefined;
    let created = false;
    if (!thread) {
      const t: DebtThread = { id: `thread-${String(world.nextThreadSequence).padStart(5, "0")}`, kind: "direct", title: sender.name.slice(0, 60), participantIds: [c.senderId, c.receiverId].sort(), createdById: c.senderId, createdTick: world.tick, lastMessageTick: null, debtId: c.debtId };
      thread = t; created = true;
      emit(world, events, { type: "conversation-thread-created", actorId: c.senderId, targetId: c.receiverId, data: { thread: t, nextThreadSequence: world.nextThreadSequence + 1 } });
    }
    const message: Marked = { id: `message-${String(world.nextMessageSequence).padStart(6, "0")}`, threadId: thread.id, senderId: c.senderId, body: c.text.slice(0, 800), createdTick: world.tick, source: "autonomous", tags: classifyMessage(c.text), origin: { trigger: c.trigger, sequence: c.sequence, debtId: c.debtId } };
    emit(world, events, { type: "conversation-message-sent", actorId: c.senderId, targetId: c.receiverId, data: { message, nextMessageSequence: world.nextMessageSequence + 1 } });
    opened.push({ ...c, notice: c.notice && !created ? true : c.notice });
  }
  return events;
}

/**
 * A demand opener is answered once its demand is no longer open: paid (the row is gone), answered in good faith with a part payment (the demand is cleared), refused (including a short payment), or lapsed. The daily collection does not answer it. Any close answers it
 * (contract ruling 4, cards ruling 5). A row can be demanded again after a good-faith part payment (no cap), so only the LATEST opener of a debt can still be open.
 */
export function demandClosed(world: WorldState, m: ConversationMessage): boolean {
  const o = originOf(m); if (o?.trigger !== "debt-demanded" || !o.debtId) return false;
  const latest = [...world.conversationMessages].reverse().find((x) => originOf(x)?.trigger === "debt-demanded" && originOf(x)?.debtId === o.debtId);
  if (latest && latest.id !== m.id) return true;
  for (const c of Object.values(world.characters)) { const row = c.debts.find((d) => d.id === o.debtId); if (row) return row.demand?.status !== "open"; }
  return true;
}

/** Debt-demand openers still in the viewer's request tab: the demand is open and the viewer has not written since. A lapsed one is not here; it stays unread, as an offer does. */
export function openDemandThreads(world: WorldState, viewerId: string): number {
  return world.conversationMessages.filter((m) => originOf(m)?.trigger === "debt-demanded" && world.conversationThreads[m.threadId]?.participantIds.includes(viewerId) && !demandClosed(world, m)
    && !world.conversationMessages.some((x) => x.threadId === m.threadId && x.senderId === viewerId && x.createdTick >= m.createdTick)).length;
}

/** The thread of one debt, or null. */
export function debtThread(world: WorldState, debtId: string): ConversationThread | null {
  const m = world.conversationMessages.find((x) => originOf(x)?.debtId === debtId);
  return m ? world.conversationThreads[m.threadId] ?? null : null;
}

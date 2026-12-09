// debt-demand.md rev 3, Lead rulings 5 and 6 (rev 2) and 4 (rev 3: the human-contracts pair lookup skips debt-marked threads): demand threads skip the pair rule and the caps, one thread per debt, a lapse leaves the request tab and stays unread.
// Runs on a tree with both fix.patch files applied: node --experimental-strip-types --test docs/design/debt-demand/debt-hook.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { runTick } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import type { ConversationMessage, DebtDemand, SimEvent, SupplyContract, WorldState } from "../../../src/sim/types.ts";
import { openNpcThreads, unreadCount, type Drop, type Opened } from "../human-contracts/thread-hook.ts";
import { debtThread, demandClosed, openDebtThreads, openDemandThreads, TEXT_LAPSED, type DebtCandidate, type DebtDrop } from "./debt-hook.ts";

const OPTS = { humanContracts: true, debtDemand: true };

/** Seed 2718 default, idle commander: the world and the tick's events at its first demand. The hook has NOT run on them yet. */
function firstDemand(): { world: WorldState; demand: SimEvent; human: string; events: SimEvent[] } {
  const world = createPrototypeWorld(2718);
  const human = Object.values(world.players)[0].characterId;
  for (let tick = 0; tick < 1200; tick++) {
    const r = runTick(world, OPTS);
    const demand = r.events.find((e) => e.type === "debt-demanded" && e.targetId === human);
    if (demand) return { world, demand, human, events: r.events };
  }
  throw new Error("no human demand");
}

function seed(world: WorldState, sender: string, human: string, n: number, trigger: string, debtId?: string): string {
  const participantIds = [sender, human].sort();
  const id = "thread-test-1";
  world.conversationThreads[id] = { id, kind: "direct", title: "t", participantIds, createdById: sender, createdTick: world.tick - 10, lastMessageTick: null };
  for (let i = 0; i < n; i++) {
    world.conversationMessages.push({ id: `message-test-${i}`, threadId: id, senderId: sender, body: "x", createdTick: world.tick - 5 + i, source: "autonomous", tags: [], origin: { trigger, sequence: -1 - i, ...(debtId ? { debtId } : {}) } } as unknown as ConversationMessage);
  }
  return id;
}

test("a demand posts although the pair cap is full and an unanswered opener sits in the pair's thread; it gets its own thread (one per debt)", () => {
  const { world, demand, human, events } = firstDemand();
  const rep = demand.actorId!;
  world.players[Object.keys(world.players)[0]].knownCharacterIds.push(rep);
  const old = seed(world, rep, human, 3, "standing-order-deviated");
  world.conversationMessages.push({ id: "message-test-9", threadId: old, senderId: rep, body: "x", createdTick: world.tick - 2, source: "autonomous", tags: [], origin: { trigger: "debt-demanded", sequence: -9, debtId: "debt-other" } } as unknown as ConversationMessage);
  const drops: DebtDrop[] = [], opened: DebtCandidate[] = [];
  openDebtThreads(world, events, drops, opened);
  assert.deepEqual(drops, []);
  assert.equal(opened.length, 1);
  const th = debtThread(world, String(demand.data.debtId))!;
  assert.ok(th && th.id !== old, "the demand has its own thread, not the pair's");
  assert.equal(Object.values(world.conversationThreads).filter((t) => (t as { debtId?: string }).debtId === demand.data.debtId).length, 1);
});

test("a lapse posts its notice in the debt's thread, the opener leaves the request tab, and the thread stays unread", () => {
  const { world, demand, human, events } = firstDemand();
  world.players[Object.keys(world.players)[0]].knownCharacterIds.push(demand.actorId!);
  const drops: DebtDrop[] = [], opened: DebtCandidate[] = [];
  openDebtThreads(world, events, drops, opened);
  const debtId = String(demand.data.debtId);
  assert.equal(openDemandThreads(world, human), 1, "the open demand is in the request tab");
  let lapse: SimEvent | undefined;
  for (let tick = 0; tick < 200 && !lapse; tick++) {
    const r = runTick(world, OPTS);
    openDebtThreads(world, r.events, drops, opened);
    lapse = r.events.find((e) => e.type === "debt-demand-refused" && e.data.debtId === debtId);
  }
  assert.ok(lapse && (lapse.data.demand as DebtDemand).refusal === "lapsed");
  const th = debtThread(world, debtId)!;
  const msgs = world.conversationMessages.filter((m) => m.threadId === th.id);
  assert.deepEqual(msgs.map((m) => (m as unknown as { origin: { trigger: string } }).origin.trigger), ["debt-demanded", "debt-demand-refused"]);
  assert.equal(msgs[1].body, TEXT_LAPSED(world.factions[String(lapse.data.creditorFactionId)].name));
  assert.ok(demandClosed(world, msgs[0]), "a lapsed demand leaves the request tab (other debts may have their own open demand by now)");
  assert.equal(unreadCount(world, th.id, null), 2, "and stays unread: the player never read it");
  assert.deepEqual(drops, []);
});

test("rev 3, ruling 4: the human-contracts pair lookup skips a debt-marked thread, so a contract notice from the same representative never lands in a debt thread", () => {
  // A contract of the same seed supplies the shape; the buyer is made the demander so that sender and receiver are the pair of the debt thread.
  const offerWorld = createPrototypeWorld(2718);
  const humanId = Object.values(offerWorld.players)[0].characterId;
  let offer: SupplyContract | undefined;
  for (let tick = 0; tick < 200 && !offer; tick++) {
    const e = runTick(offerWorld, { humanContracts: true }).events.find((x) => x.type === "contract-offered" && (x.data.contract as SupplyContract).carrierId === humanId);
    if (e) offer = e.data.contract as SupplyContract;
  }
  assert.ok(offer);
  const { world, demand, human, events } = firstDemand();
  const rep = demand.actorId!;
  world.players[Object.keys(world.players)[0]].knownCharacterIds.push(rep);
  openDebtThreads(world, events, [], []);
  const debt = debtThread(world, String(demand.data.debtId))!;
  assert.ok(debt && (debt as { debtId?: string }).debtId);
  const k = { ...offer, buyerId: rep, carrierId: human, status: "cancelled", acceptedTick: world.tick - 1, settled: true, closeReason: "no-longer-needed" } as SupplyContract;
  world.contracts![k.id] = k;
  const ev = { sequence: world.nextEventSequence, tick: world.tick, type: "contract-cancelled", actorId: human, targetId: rep, data: { contract: k, reason: "no-longer-needed" } } as SimEvent;
  const drops: Drop[] = [], opened: Opened[] = [];
  openNpcThreads(world, [ev], { perReceiver: Infinity, perPair: 3, perSender: 9 }, drops, opened);
  assert.equal(drops.length, 0, JSON.stringify(drops));
  assert.equal(opened.length, 1);
  assert.notEqual(opened[0].threadId, debt.id, "the contract notice opened its own thread");
  assert.ok(world.conversationMessages.filter((m) => m.threadId === debt.id).every((m) => (m as { origin?: { debtId?: string } }).origin?.debtId), "only debt messages in the debt thread");
});

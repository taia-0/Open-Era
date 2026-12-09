// OER-10, Lead ruling 3: a status notice on the human's own deal bypasses the pair rule and the rate caps.
// Runs on a tree with fix.patch applied: node --experimental-strip-types --test docs/design/human-contracts/thread-hook.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { runTick } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import type { ConversationMessage, SimEvent, SupplyContract, WorldState } from "../../../src/sim/types.ts";
import { openNpcThreads, TEXT_NO_LONGER_NEEDED, TEXT_OFFER_WITHDRAWN, type Drop, type Opened } from "./thread-hook.ts";

const CAPS = { perReceiver: Infinity, perPair: 3, perSender: 9 }; // npc-threads ruling 2

/** Seed 2718 default: the idle commander's first offer (tick 47). Returns the world at that tick and the offered contract. */
function firstOffer(): { world: WorldState; offer: SupplyContract; human: string } {
  const world = createPrototypeWorld(2718);
  const human = Object.values(world.players)[0].characterId;
  for (let tick = 0; tick < 200; tick++) {
    const offered = runTick(world, { humanContracts: true }).events.find((e) => e.type === "contract-offered" && (e.data.contract as SupplyContract).carrierId === human);
    if (offered) return { world, offer: offered.data.contract as SupplyContract, human };
  }
  throw new Error("no human offer");
}

/** Store `n` NPC openers from the buyer to the human in their direct thread, `trigger` each, ticks just before now. */
function seedOpeners(world: WorldState, buyer: string, human: string, n: number, trigger: string, contractId?: string): void {
  const participantIds = [buyer, human].sort();
  let thread = Object.values(world.conversationThreads).find((t) => t.kind === "direct" && t.participantIds.join() === participantIds.join());
  if (!thread) {
    thread = { id: "thread-test-1", kind: "direct", title: "t", participantIds, createdById: buyer, createdTick: world.tick - 10, lastMessageTick: null };
    world.conversationThreads[thread.id] = thread;
  }
  for (let i = 0; i < n; i++) {
    const m = { id: `message-test-${i}`, threadId: thread.id, senderId: buyer, body: "x", createdTick: world.tick - 5 + i, source: "autonomous", tags: [], origin: { trigger, sequence: -1 - i, ...(contractId ? { contractId } : {}) } };
    world.conversationMessages.push(m as unknown as ConversationMessage);
  }
}

function statusEvent(world: WorldState, contract: SupplyContract, reason: string, actorId: string, targetId: string): SimEvent {
  world.contracts![contract.id] = contract;
  return { sequence: world.nextEventSequence, tick: world.tick, type: "contract-cancelled", actorId, targetId, data: { contract, reason } } as SimEvent;
}

test("a refill cancel on an accepted human contract is posted although the pair cap is full; an unaccepted one is dropped", () => {
  for (const accepted of [true, false]) {
    const { world, offer, human } = firstOffer();
    seedOpeners(world, offer.buyerId, human, 3, "standing-order-deviated");
    const k = { ...offer, status: "cancelled", acceptedTick: accepted ? world.tick - 1 : null, settled: true, closeReason: "no-longer-needed" } as SupplyContract;
    const drops: Drop[] = [], opened: Opened[] = [];
    openNpcThreads(world, [statusEvent(world, k, "no-longer-needed", human, offer.buyerId)], CAPS, drops, opened);
    if (accepted) {
      assert.equal(drops.length, 0, JSON.stringify(drops));
      assert.equal(opened.length, 1);
      const msg = world.conversationMessages.find((m) => m.id === opened[0].messageId)!;
      assert.equal(msg.senderId, offer.buyerId);
      assert.equal(msg.body, TEXT_NO_LONGER_NEEDED(world.settlements[offer.destinationId].name));
    } else {
      assert.deepEqual(drops.map((d) => d.reason), ["cap-pair"]); // control: the cap still binds outside the human's own deal
      assert.equal(opened.length, 0);
    }
  }
});

test("a withdrawal (buyer-cannot-fund) is posted although an unanswered contract-cancelled opener would trip the pair rule", () => {
  const { world, offer, human } = firstOffer();
  seedOpeners(world, offer.buyerId, human, 1, "contract-cancelled", "supply-earlier");
  const k = { ...offer, status: "cancelled", settled: true, closeReason: "buyer-cannot-fund" } as SupplyContract;
  const drops: Drop[] = [], opened: Opened[] = [];
  openNpcThreads(world, [statusEvent(world, k, "buyer-cannot-fund", offer.buyerId, human)], CAPS, drops, opened);
  assert.equal(drops.length, 0, JSON.stringify(drops));
  assert.equal(opened.length, 1);
  assert.equal(world.conversationMessages.find((m) => m.id === opened[0].messageId)!.body, TEXT_OFFER_WITHDRAWN);
});

test("control: an offer lapse is not the human's deal and still obeys the pair rule", () => {
  const { world, offer, human } = firstOffer();
  seedOpeners(world, offer.buyerId, human, 1, "contract-cancelled", "supply-earlier");
  const k = { ...offer, status: "expired", settled: true, closeReason: "offer-expired" } as SupplyContract;
  const drops: Drop[] = [], opened: Opened[] = [];
  openNpcThreads(world, [statusEvent(world, k, "offer-expired", offer.buyerId, human)], CAPS, drops, opened);
  assert.deepEqual(drops.map((d) => d.reason), ["pair-open"]);
  assert.equal(opened.length, 0);
});

# Human contracts: a contract offer to a human carrier

**Status: rev 3, merged as #210; OER-10 follow-up applied (Lead rulings 3 and 5 of 2026-12-09, section 1.1).** Spec + prototype, off `main` `57ff3c2` (#208: Android client PoC, island maps and art; **`src/sim` has no diff against `4f5c1f7`**, checked with `git diff --stat 4f5c1f7 57ff3c2 -- src/sim`, which prints nothing; the only file under `src/` that `fix.patch` also touches is `src/dashboard/server.ts`, where #208 added an `/api/atlas` route, and the patch still applies cleanly). Branch `docs/human-contracts`. Rev 3 applies the Lead's three rev-3 rulings (section 1.1): the escrow is locked at **acceptance**, not at the offer, with a treasury re-check that withdraws the offer with no penalty; the buy-and-sail allowance is kept; "ask for work" is recorded as a future slice. It reports the accept-failure rate, the economy against the noise floor, the human's realized loss on refill cancels, and whether the dropped refill-cancel threads all fall under the hook's documented rules. Part 2 (debt demand) is **not specified here** and was not started: it is the next slice and only its ruling is recorded (section 11).

Everything below is measured on a **throwaway tree** with [human-contracts/fix.patch](human-contracts/fix.patch) applied (9 files, +330 −26, no env toggle; it contains the rev-3 escrow change). Nothing under `src/` is changed by this branch. The rev-2 measurement arms (peer, no-escrow, no-allowance) lived in a never-to-be-merged `variants.patch`; it is kept for the record at `results/rev2/variants-rev2.patch` and **was not used in rev 3**. Harness and results: [human-contracts/](human-contracts/) (`measure.ts`, `thread-hook.ts`, `card-states.ts`, `summarize.ts`, `noise.ts`, `flag-conditional.ts`, `debt-census.ts`, `run.sh`; results in `results/rev1/`, `results/rev2/`, `results/rev3/`). Offline, $0, no AI calls. 13 seeds (1847, 2718, 4096, 1000 to 10000) × 1,200 ticks, flag-off default config and ATLS (`alliances + portTransfer + lifecycle + secessionAftermath`).

## 1. Summary and recommendation

- **Escrow is locked at acceptance (rev-3 ruling).** An offer to a human holds **no money** (`escrow`, `escrowFromTreasury`, `escrowFromPurse` all 0 at offer; the buyer must still be able to pay when the offer is made). When the human accepts, `resolveHumanAnswer` runs the same `resolveQuotedSpend` an NPC offer runs, and locks the 56.25 then. If the buyer can no longer fund it, the offer is **withdrawn**: `contract-cancelled` with `reason` and `closeReason` `buyer-cannot-fund`, stored status `cancelled`, nothing held, **no relationship write, no penalty**, a `player-command-failed` for the human, and a thread line from the buyer: "I can no longer cover that delivery, so I am withdrawing the offer. You are not penalised." (section 5.2a). 222 of 222 offers held zero at the offer; 117 of 117 accepts that locked held exactly the price; 12 of 12 withdrawals held nothing and wrote no relationship, and the 9 that opened a thread left `request`.
- **Accept-failure rate: 12 of 129 accept attempts (9.3 %) were withdrawn.** By script: attentive (buys first, answers within 4 ticks) 3 of 17 (17.6 %), accept-first 2 of 18 (11.1 %), lazy (accepts everything at once) 7 of 93 (7.5 %), late (answers one tick before the window closes) 0 of 1. Causes, read from the buyer's state at the end of the tick of the failure (one tick after the check): 10 of 12 "the faction treasury covers it, but the buyer's treasury allowance is spent and the buyer's purse is under the price", 2 of 12 "the faction treasury is below the price". Why the buyer's allowance or treasury moved during the window was not traced. The late script produced only 1 accept (18 offers: 1 accepted, 15 declined for `stock`, 1 expired, 1 still open at tick 1,200), so the late-answer risk rests on **one** accept: read the failure rate from the attentive and accept-first rows (section 10.4).
- **Economy against the noise floor: an idle commander now reproduces flag-off exactly.** All 26 idle runs (13 seeds × 2 configs) match flag-off in every economy count except the human offers themselves and the expiry cancels: fulfilled 849 → 849 (default) and 817 → 817 (ATLS), treasury, claims, ports, captures and shortage ticks identical. In rev 2 the same idle commander cost 849 → 799 (below the 835 floor) because the buyer's 56.25 sat locked for up to 180 ticks; with escrow at acceptance that cost is gone. When the commander acts, the world moves, as in rev 2 (section 10.5): of the 8 config × acting-script cells (attentive, late, accept-first, lazy), fulfilled lands **outside** the nine-run floor in 3 (default attentive 872, 3 above 869; default lazy 804, 31 below 835; ATLS accept-first 740, 23 below 763) and inside in the other 5; 5 or 6 of 13 seeds sit outside their own per-seed noise range in every cell except late (0 and 1).
- **Realized loss on refill cancels: 0.** There were 33 refill-cancel rows (19 distinct contracts; the same contract recurs across scripts of the same seed). In 14 rows (8 distinct contracts) the human held bought provisions at the cancel: 150.39 units that cost 522.56 at the average price paid. The commander made **no provision sale in any of the 130 runs**, so nothing was ever realized. Marked at the port price the commander is at or heading to (4.5 in all 14), the held units were worth **154.20 more than they cost**: not one of the 14 is below cost. Method in section 10.6. The text "anything you bought is yours" held in every one.
- **Dropped refill-cancel threads: 6 rows (4 distinct events) of 33; every one is the documented per-pair cap (3 per 100 ticks), none looks like a bug.** All six are `cap-pair` at ticks 57 to 80, each behind earlier openers of the same sender to the commander in the start-up burst (the first blocker in each case is a `standing-order-deviated` opener at tick 1, 6 or 7). The other 27 opened a thread with the buyer as sender and the exact text. Of the 12 withdrawn offers, 9 opened the withdrawal thread and 3 were dropped by the documented **pair rule** (`pair-open`: an unanswered `contract-cancelled` opener from the same buyer 3 to 13 ticks earlier). Rev 2's "10 of 77" was in a different matrix (peer arms, escrow locked at offer) and the reason was not recorded then; section 10.7.
- **Recommendation unchanged: keep "last resort", do not build peer.** Rev 2 measured peer (scored with no invented constant): the human's score never outranked the NPC the walk would pick (0 of 212 contested decisions, margins −0.335 to −0.029), so peer-in-walk-order equals last resort exactly, and peer-by-best-score re-ranks 3 to 8 NPC offers per cell for no inbox gain (section 10.2, rev-2 data kept). Not re-run in rev 3: the escrow change does not touch the order.
- **Volume is still low:** attentive 0.115 (18 offers) default, 0.199 (31) ATLS per 100 ticks per seed; idle 0.071 (11) and 0.045 (7); 7 to 9 of 13 seeds see any. The lever for volume is eligibility, not order or escrow. **"Ask for work"** (the human asks an NPC for a contract) is recorded as a **future slice** (section 11.1); nothing about it is specified or measured here.
- **Buy-and-sail allowance kept, derived, no constant** (section 5.3): `max(0, ceil(need / tradeQuote(...).maxQuantity) − 1)`, file:line there. It was **0 at all 19 accept attempts where it was recorded** (a port's per-trade ceiling `marketDepth` is 28.8 against a largest need of 12.88), so it still changes nothing in this world. The allowance-off arm was not re-run (it lived in `variants.patch`, and the allowance is 0 everywhere).
- **Same rules for everyone, unchanged from rev 2:** the refill cancel stays, with a plain thread and card line and no penalty (7.2); an expired offer clears from `request` and stays unread (4); breach is the relationship hit plus a 180-tick same-buyer cooldown (6); the commands exist only with the flag on (5.1).
- **Flag off is byte-identical:** the six pins hold on `57ff3c2` unpatched and on `57ff3c2` + `fix.patch`, and in all 30 pinned flag-off rows of the matrix (3 pinned seeds × 5 scripts × 2 configs); `COMMAND_TYPES` and the flag-off capabilities list are unchanged; `npm test` is **749 of 749 on `57ff3c2` + `fix.patch` and 749 of 749 on unpatched `57ff3c2`** (the patch adds no tests; the Engineer writes them, section 12). **Replay:** 390 run-checks (130 runs × base, on, hook, each every 100 ticks), 2 runs with a mismatch, both the known `shortMorningStreak` item, now in a shipped arm (section 9). That needs the Lead's attention.

### 1.1 Rulings (Lead)

**Rev 3 (2026-12-09)**

| # | Ruling | Where applied |
|---|---|---|
| R3-1 | Escrow locks at acceptance. A treasury re-check at accept withdraws the offer with no penalty and a clear thread line. Fold it into `fix.patch`. | 5.2a, 7.2, `fix.patch` (`resolveHumanAnswer`, `offerAutonomousSupply`) |
| R3-2 | Report the accept-failure rate and the economy against the noise floor (idle should reproduce flag-off). | 1, 10.4, 10.5 |
| R3-3 | Measure the human's realized loss on refill cancels and state the method. | 10.6 |
| R3-4 | Say whether the dropped refill-cancel threads all fall under the hook's documented rules (a breakdown if any could be a bug). | 10.7 |
| R3-5 | Keep the allowance. | 5.3 |
| R3-6 | Record "ask for work" as a future slice. Do not start debt demand. | 11.1, 11 |

**OER-10 follow-up (2026-12-09, after #210)**

| # | Ruling | Where applied |
|---|---|---|
| F-3 | Contract status notices on a contract the human accepted (refill cancel, withdrawal `buyer-cannot-fund`, and any other status change) **bypass the pair cap and the pair rule**: they answer the player's own deal and must always reach the thread. | 4 (rule 8), `thread-hook.ts` `ownDealNotice`, `thread-hook.test.ts`, 10.7, 12 |
| F-5 | Drop "The escrow returned." from the lapse line. | 7.2, `fix.patch` (`view-model.ts`), `tests/human-contracts.test.ts` in `fix.patch` |

**Rev 2 (2026-11-27), all still in force**


| # | Ruling | Where applied |
|---|---|---|
| 1+2 | 1.5 offers a seed makes the inbox feel dead, but "first" displaces NPCs. Measure a **peer** variant (human ranked among NPC candidates by the same `assessSupplyContract` score, neutral or derived input where NPC-only fields are needed). Report volume, NPC displacement and fulfilment and economy deltas. If it cannot be scored without inventing constants, say which inputs block it and keep last resort. Keep the own-port skip. Recommend peer or last from the data. | 3.2, 3.3, 10.2 (rev-2 data kept): peer scored with no invented input; data say last |
| 3 | Same rules for everyone: keep cancelling on refill, but the thread and card say clearly that the buyer no longer needs it and there is no penalty. | 7.2 (text, fields), 4 (thread rule) |
| 4 | An expired offer clears from `request` but stays unread so the player sees what they missed (builds on `thread_reads`). | 4, 7.2 |
| 5 | Breach in v1 = the relationship hit, plus that buyer will not offer to that human again for the 180-tick cooldown counted from the breach. A real reputation system comes later. | 3.1 rule 6, 6 |
| 6 | The mate-feed leak is fixed separately and hash-neutral; the Lead is queueing it with the cards slice. | 8 (reference only) |
| 7 | Commands are flag-conditional with a clear "contracts not enabled" error when the flag is off. Verify `COMMAND_TYPES` and the flag-off pins are unchanged. | 5.1, 9 |
| 8 | Debt demand is the NEXT slice; not specced now. Recorded: refusing gives the creditor grievance toward the debtor, and the creditor's faction will not offer the debtor contracts until it is paid, both through existing gates. | 11 |
| 9 | Add a derived buy-and-sail allowance from existing travel and market timings, no new constant; show the derivation with file:line; measure attentive accept-then-buy fulfilment with it. | 5.3, 10.3 |
| also | Remove `OPEN_ERA_HUMAN_OFFER` and `OPEN_ERA_HUMAN_SKIP` from the patch (variants live in the harness layer); re-run the noise floor to isolate the economy effect. | `fix.patch` has no `process.env`; 10.5 |

### 1.2 What changed

**From rev 2 (this revision).**

- **Escrow at acceptance** (R3-1). Rev 2 locked the buyer's 56.25 when the offer was made and held it until the human answered or the window lapsed (up to 180 ticks). Rev 3 holds nothing at the offer; the escrow is locked at accept. That removed the idle-commander economy cost (849 → 799 fulfilled in rev 2, 849 → 849 now) and added one new outcome, the withdrawn offer (`buyer-cannot-fund`).
- `fix.patch` is still 9 files; +330 −26 (rev 2: +292 −18). New in the patch: the re-check and withdrawal in `resolveHumanAnswer`, zero escrow in `offerAutonomousSupply` for a human carrier, `closeReason: "buyer-cannot-fund"`, one view-model feed sentence.
- Measurement is one arm (`last`) × five scripts (idle, attentive, **late** (new), accept-first, lazy) × 13 seeds × 2 configs = 130 cells. The rev-2 arms (peer-walk, peer-argmax, no-escrow, no-allowance) lived in `variants.patch`, which is rev-2 only; its results stay in `results/rev2/` and section 10.2 keeps the peer numbers as measured then.
- `src/` moved with #208 (`57ff3c2`) but `src/sim` did not; every rev-2 `file:line` in `src/sim` is still valid on `57ff3c2` (checked by the zero `git diff` over `src/sim`; the same six flag-off pins before and after).
- The pin counts, check counts and table totals below are **rev 3's** unless a table says rev 2.

**From rev 1 to rev 2 (kept for the record).**

- Fixed a rev-1 claim: "a human who accepts first and buys after cannot make it" was an artifact of an early harness script. Accept → buy → sail does meet the NPC deadline when one purchase suffices (section 5.3).
- `fix.patch` went from 3 files to 9: the flag-conditional commands, the CLI flag, the `closeReason` field, the allowance, one view-model sentence.
- A human carrier's no-longer-needed cancel has actor = the human and target = the buyer, so rev 1's hook opened no thread to the human on a refill cancel. Rev 2 added that thread (section 4).

## 2. What exists today

| Piece | Where (`57ff3c2`; `src/sim` identical to `4f5c1f7` and `37804a7`) | Fact |
|---|---|---|
| Carrier block | `engine.ts:2068-2073` | `controller.kind !== "autonomous"` or captive, travelling, or an attacker in an active battle. Used at `:2278` (player-offer path) and `:4388` (NPC offer walk). |
| Who offers | `engine.ts:4369-4380` | A shortage port (`stocks.provisions < 1`, owned by a faction); the lowest-id autonomous character of that faction standing in it who can pay `SUPPLY_PRICE` 56.25 (`:4365-4367`, quantity 10, deadline cap 720). |
| Carrier pick | `engine.ts:4388-4440` | Lowest-id unblocked carrier with no open contract with that buyer that `assessSupplyContract` would accept, after two walk skips (standing on the destination without the quantity; own port cannot stock the voyage). Deadline `now + min(720, max(travel + 1, 2))`. |
| NPC answer | `engine.ts:2421` (`resolveOfferedContracts`) | Scored the tick **after** issue (`observedTick < tick`), so latency is 1 tick. `assessSupplyContract` (`contracts.ts:114`): hard gates `travel` and `purse`, then `score` against `0.54 + ambition × 0.08` (`:120`). A refusal writes no relationship. |
| Outcome | `engine.ts:2477-2529` (`resolveContractOutcomes`) | Fulfil when landed with the quantity (`:2501-2528`); `no-longer-needed` cancel when the destination shelf holds the quantity (`:2488-2490`); breach at `tick >= deadlineTick` (`:2493-2498`). |
| Player commands | `commands.ts:209` (`COMMAND_TYPES`), `:932` (`carrierUnavailable`), `:1044` (`contractMutationPending`); route `src/dashboard/server.ts:214-216` | The player can offer or cancel; no verb answers a contract. A human carrier is rejected for player offers. |
| Hash | `state.ts:528-533` | `stateHash` is SHA-256 of `canonicalJson(world)`. Contract events apply generically through `event.data.contract` (`state.ts` ~1156-1180). |

Flag convention followed: `TickOptions` field + `*_DEFAULT` constant + module-level `let` set in `runTick` (`engine.ts:4553-4560` for the neighbours). The patch adds no env toggle. `OPEN_ERA_SUPPLY_WALK` (`:4392`) is untouched.

## 3. (a) The human-carrier path

### 3.1 What changes in `carrierBlocked`

**Nothing.** It stays byte-for-byte, so the NPC walk, the player-offer path and `resolveOfferedContracts` keep their meaning. A new function `humanCarrierCandidates(world, buyer, settlement)` carries the human's rules, and `offerAutonomousSupply` calls it only when `humanContractsOn`. The patch is `fix.patch`, `engine.ts` hunk "HUMAN_CONTRACTS eligibility".

A human is a candidate when **all** hold (id order; every player in `world.players`, one in the prototype):

1. alive, `controller.kind === "human"`, not the buyer;
2. not captive, not travelling, docked (`locationId`), not the attacker in an active battle: the same three tests as `carrierBlocked`, minus `controller`;
3. the buyer is in the player's `knownCharacterIds` (npc-threads drops a sender the player does not know, so an offer from an unknown buyer would have no thread; an earlier iteration that also allowed unknown faction mates produced such an offer: sender-unknown, no thread, card `threadId` null);
4. no open contract (`offered` or `accepted`) between this buyer and this human (`openSupplyContract`, `contracts.ts:184`);
5. **no other open offer to this human** (one at a time);
6. **no `declined`, `expired` or `breached` contract with this buyer inside the last 180 ticks** (`observedTick`, which is the tick the contract closed). This is ruling 5: after a breach that buyer does not offer to that human again for 180 ticks counted from the breach, and it is the same cooldown that keeps a decline or a lapse from being re-offered the next tick;
7. the NPC walk's two skips, unchanged: not standing on the destination without the quantity aboard, and the port they stand in can stock `10 + provisionDemand × voyage − cargo` (stock ≥ shortfall);
8. **(rev 3)** the buyer can pay now: `offerAutonomousSupply` still runs `resolveQuotedSpend` for the buyer and skips the offer if it is not ok, exactly as for an NPC carrier, but **keeps nothing**: the quote is not applied to the contract (section 5.2a).

Then `assessSupplyContract` is run with the NPC deadline formula and **only the hard gates bind**: `gate === "travel"` or `"purse"` rejects, `gate === "score"` does not. The score is an NPC's willingness; the human decides for themselves. The harness never shows the score to the human.


### 3.2 Who offers, how often

- **Who:** the same NPC buyer `offerAutonomousSupply` already selects (shortage port, owning faction). No new offerer, no new trigger event. The event is the existing `contract-offered` (actor = buyer, target = human).
- **When (recommended, unchanged): last resort.** The human is considered **after the NPC walk finds no carrier**. The `first` variant and both env toggles are not in the patch (rev 2). The own-port skip (rule 7) stays.
- **How often:** bounded by the shortage rate, by rules 5 and 6, and by the own-port skip. Measured volumes are in section 10.1. **Asking for work is a different, later slice** (section 11.1).
- **Peer** (rev-2 ruling 1+2) was measured in rev 2, not recommended (sections 3.3 and 10.2).

Why not simply drop `controller.kind` from `carrierBlocked`: `character-01` has the lowest id, the walk is lowest-id first, so the human would be offered every contract the NPC buyer issues at a shortage they are eligible for, ahead of NPCs, and the player-offer path at `:2278` would start accepting a human carrier.

### 3.3 The peer variant: can the human be scored without inventing a constant? Yes.

`assessSupplyContract` (`src/sim/contracts.ts:114-175`) scores `commerce × 0.30 + margin (clamped ±0.25) + trust × 0.14 + respect × 0.16 − grievance × 0.18 + obligation × 0.08 − caution × risk × 0.16` against `0.54 + ambition × 0.08`, with `risk` 0.25 if the carrier is already at the destination, neutral, or the destination is its own faction's, else 0.88. Every input is a field any `Character` has (its personality, its `relationships` toward the buyer, the market price at its location and at the destination) or a term of the contract. **No input is NPC-only, so nothing needed a neutral or derived stand-in and no constant was invented.** `pickHumanCarrier` already computes the human's assessment at offer time with the NPC deadline formula (to apply the two hard gates); the peer variants read its `score`.

Two peer variants, measured in rev 2 only, in the rev-2 `variants.patch` (kept at `results/rev2/variants-rev2.patch`; env `OPEN_ERA_HC_VARIANT`, measurement only, never to be merged):

- **peer-walk:** the walk is unchanged (lowest id that accepts); the human replaces that pick only if the human's score is **strictly greater** than the pick's. Ties keep the NPC.
- **peer-argmax:** every NPC that the walk would accept is scored, and the contract goes to the highest score among them **and** the human (ties: lowest id, NPC before human). This also re-ranks NPCs among themselves, which is a behaviour change even when the human loses; the harness counts it (`reranked`).

The human must still satisfy the same hard gates (travel, purse) and the same eligibility rules 1 to 7. A human whose score is below the threshold would be refused by an NPC; it can never outrank an NPC that accepts, because an accepting NPC's score is at least the threshold.


## 4. (b) Thread through the npc-threads hook

`contract-offered` is already an npc-threads trigger (`npc-threads/triggers.ts`, topic `contract`: sender = actor = the buyer, receiver = target = the carrier, text "I have a delivery for you." plus the receiver's own projected feed sentence). With a human carrier the receiver is human, so the hook opens a thread with **no change to the trigger table**. Reference in [human-contracts/thread-hook.ts](human-contracts/thread-hook.ts), a copy of `npc-threads/hook.ts` with these edits:

1. **Origin** `{trigger, sequence, contractId}`. `contractId` is one new optional field on the same mark; the existing optional `orderId` is the precedent.
2. **Request tab (ruling 4, rev 2).** A contract thread is in `request` only while `world.contracts[origin.contractId].status === "offered"`. It **leaves `request` on every other status, expiry included**: an expired offer has nothing left to act on. (Rev 1 kept an expired offer in `request`; that is reversed.) The contract's `contractAnswered` rule is `status !== "offered"`.
3. **Expired stays unread.** The lapse writes the buyer's message into the same thread (below). The read state is the npc-threads `thread_reads` side table (`unreadCount` = messages with `createdTick > lastReadTick`, every message if the marker is null; hash-neutral, npc-threads 5.1). A player who opened the offer thread when it arrived has a marker at the opener's tick, so the lapse message is **unread**; one who never opened it has both messages unread. The thread stays in the player's list, unread, until read; it is not in `request`. Checked: 18 of 18 expired offers in the rev-3 matrix (section 8, R1 to R3).
4. **Pair rule.** npc-threads allows one unanswered opener per (sender, receiver, trigger) per window and counts "answered" as the receiver writing. A human answers a contract by command, so a contract opener is also answered once its contract has left `offered`. (Rev-1 measurement: without it 195 of 3,724 offers had no opener.)
5. **Refill cancel thread (ruling 3, new).** When the buyer's contract is cancelled because the destination shelf holds the quantity (`resolveContractOutcomes`, `engine.ts:2488-2490`), the event's actor is the **carrier** and its target is the **buyer**, so the generic rule finds no human receiver and rev 1 opened nothing. Rev 2 adds one rule: for a `contract-cancelled` with `reason: "no-longer-needed"` whose carrier is a human, the thread message is **from the buyer to the human carrier**. Same sender-known and feed-visibility rules as every opener; origin `{trigger: "contract-cancelled", sequence, contractId}`; `awaitsReply` false.
6. **Texts (fixed, no number in either).**

   | Case | Template | Sender → receiver | Text |
   |---|---|---|---|
   | refill cancel | `contract.cancelled-no-longer-needed` | buyer → human carrier | `I no longer need that delivery: <destination port> is stocked again. You are not penalised, and anything you bought is yours.` |
   | offer lapsed | `contract.offer-expired` | buyer → human carrier | `My offer lapsed before you answered. You lose nothing.` |
   | offer withdrawn at accept (rev 3) | `contract.offer-withdrawn` | buyer → human carrier | `I can no longer cover that delivery, so I am withdrawing the offer. You are not penalised.` |

   The port name is the destination's own name from the receiver's feed row. The expiry text replaces the generic "The contract is off." lead for that case.

7. **Withdrawal thread (rev 3).** A `contract-cancelled` with `reason: "buyer-cannot-fund"` has actor = the buyer and target = the human carrier (`refundEscrow` is called with the buyer as actor), so the generic contract rule opens it with the buyer as sender, like the lapse; origin `{trigger: "contract-cancelled", sequence, contractId}`; `awaitsReply` false; it is not in `request` (the contract is no longer `offered`). The pair rule keys on (sender, receiver, trigger), so a withdrawal notice following an unanswered refill-cancel or lapse notice from the same buyer within the window is dropped (`pair-open`); the closed card still carries the text (section 7.2).

8. **Own-deal notices always post (OER-10, Lead ruling F-3).** A contract status notice to the human about their own deal bypasses the pair rule (`pair-open`) and every rate cap (`cap-receiver`, `cap-pair`, `cap-sender`). "Own deal" (`ownDealNotice` in `thread-hook.ts`): any `contract-*` event other than `contract-offered`, on a contract whose carrier is the human receiver, that the human accepted (`acceptedTick` not null) or tried to accept (`closeReason: "buyer-cannot-fund"`). That covers the refill cancel, the withdrawal, fulfilment, breach and any later status change. An offer, a lapse and a decline are **not** own-deal notices (the human never took the deal) and keep the npc-threads rules. The sender-known and feed-visibility checks still apply (they guard privacy; on an own deal the buyer is always known, eligibility rule 3, and the human is a party to the feed row). The posted opener is stored like any other and still counts toward later caps of other notices. Tested in `human-contracts/thread-hook.test.ts` (a refill cancel posted with the pair cap full and a withdrawal posted with an unanswered `contract-cancelled` opener in the window; controls: the same cancel on an unaccepted contract is dropped `cap-pair`, a lapse is dropped `pair-open`; the two bypass tests fail on the pre-OER-10 hook). The npc-threads hook is not in `src/` on `main`, so the rule lives in the reference hook and this spec; whoever lands the hook in `src/` carries it.

**Card `threadId`** is the existing derived value: the direct thread between buyer and carrier (`ui-cards-v1/cards.ts`, `threadFor`); present for the carrier role, `null` for a faction mate. The card, not the thread, is the action surface. The offer window is **not** in the thread text (the opener is a template over the receiver's feed row; a number outside that row would break the npc-threads number rule). The window is a card field (section 7).

Measured (rev-3 matrix, 130 cells): of 33 refill-cancel rows of human contracts (19 distinct contracts; the same contract recurs across scripts of one seed), 27 opened a thread to the human and 6 did not. **All 6 are the hook's per-pair cap** (3 openers per 100 ticks), broken out with their blockers in section 10.7. All 27 have the buyer as sender, exactly the text above, and are not in `request`. Of 12 withdrawn offers, 9 opened the withdrawal thread (buyer as sender, exact text, not in `request`) and 3 were dropped by the pair rule (section 10.7).


## 5. (c) Accept and decline

### 5.1 Commands

Both go to `POST /api/commands` and `submitCommand` (`commands.ts`), like every other verb:

```json
{ "playerId": "prototype-player", "type": "accept-contract",  "contractId": "supply-glassport-67" }
{ "playerId": "prototype-player", "type": "decline-contract", "contractId": "supply-glassport-67" }
```

Accepted response: `{ ok: true, command: {id, playerId, issuedTick, type, contractId}, event }` where `event` is the existing `player-command-accepted` (`acceptedEvent`, `commands.ts:387`) with `targetId` = the buyer. Rejections (existing shape `{ok:false, code, message}`):

| code | when |
|---|---|
| `contracts-not-enabled` | **new in rev 2:** the world is not running `HUMAN_CONTRACTS`. Checked first, before every other code and before `unknown-type`. Message: `Contract offers to a player are not enabled in this world.` |
| `unknown-contract` | no such id |
| `not-carrier` | the contract's carrier is not this player's character, or it has no `offerExpiresTick` |
| `contract-not-open` | status is not `offered`, or settled |
| `offer-expired` | `tick >= offerExpiresTick` |
| `contract-already-queued` | another accept, decline, offer or cancel on this contract is already pending (`contractMutationPending`, extended) |
| `carrier-traveling` | accept only: at sea or not docked |
| `voyage-too-long` | accept only: `assessSupplyContract` `gate === "travel"` at the acceptance-time deadline |
| `insufficient-money` | accept only: `gate === "purse"` |

At the tick the command is processed (`processPlayerCommands`, dispatch at `:2852` extended), the state is re-checked; a stale offer or a lost gate emits the existing `player-command-failed` with a reason string, as the other contract commands do. **(rev 3)** An accept whose buyer can no longer fund the escrow is **not** a rejection of the human: the offer is withdrawn (section 5.2a) and `player-command-failed` carries `the buyer can no longer fund this contract, so the offer is withdrawn; no penalty`.

**Flag-conditional commands (ruling 7).** The two verbs exist only in a world that runs the flag:

- `COMMAND_TYPES` (`commands.ts:209`) is **unchanged**. The two names live in a separate `HUMAN_CONTRACT_COMMAND_TYPES`.
- `submitCommand(world, request, options?)` (`commands.ts:1120` on main) takes `options.humanContracts` (absent = off). Right after the player lookup, an `accept-contract` or `decline-contract` without it is rejected `{ok: false, code: "contracts-not-enabled", error: "Contract offers to a player are not enabled in this world."}`.
- `commandCapabilities(transport, options?)` (`commands.ts:329`, `commandTypes` at `:336`) appends the two names only with the flag, so the flag-off `commandTypes` list is the same array.
- Plumbing: `src/dashboard/server.ts:216` passes `{humanContracts: tickOptions.humanContracts === true}`; `dashboardState` (`view-model.ts:1397`) gets a trailing `humanContracts = false` parameter used at its `commandCapabilities` call (`:1480`); the CLI flag `--human-contracts` / `HUMAN_CONTRACTS=1` is `src/cli/human-contracts-flag.ts`, wired in `tick-options.ts`, `run-dashboard.ts` and `run-simulation.ts` (the same shape as `--secession-aftermath`).
- Verified with `flag-conditional.ts` (`results/rev3/merged-57ff3c2/flagcond-*.txt`; the rev-2 runs on `4f5c1f7` are in `results/rev2/`): on `57ff3c2` and on `57ff3c2` + the fix, `COMMAND_TYPES` and the flag-off `commandTypes` are the same array; the flag-on list has the two extra names; the only flag-off difference is the rejection of the two verbs, `unknown-type` on main and `contracts-not-enabled` on the fix tree. The `COMMAND_TYPES` and flag-off-capabilities lines of the two outputs are byte-identical (`diff` empty).

### 5.2 Events and state

| Case | Events (all existing types) | Stored |
|---|---|---|
| accept | `contract-accepted` (`data.contract` status `accepted`, `acceptedTick`, `deadlineTick` **recomputed now**, **`escrow` = price with `escrowFromTreasury` and `escrowFromPurse` as drawn (rev 3: locked here)**, plus the spend data of `spendData`, `commandId`, `travelTicks`, `ticksLeft`, `costBasis`) then `player-command-resolved` outcome `contract-accepted` | the contract record only |
| withdrawn at accept (rev 3) | `contract-cancelled` (`status: "cancelled"`, `reason: "buyer-cannot-fund"`, `closeReason: "buyer-cannot-fund"`, actor = buyer; nothing held, nothing refunded) then `player-command-failed` (`the buyer can no longer fund this contract, so the offer is withdrawn; no penalty`) | status `cancelled`, `closeReason: "buyer-cannot-fund"`, `settled` |
| decline | `contract-refused` (`status: "declined"`, `data.gate: "declined"`, `reason: "The carrier declined."`, nothing is held, so `refundEscrow` (`:2203`) moves no money) then `player-command-resolved` outcome `contract-declined` | status `declined`, `closeReason: "declined"`, `settled` |
| ignored | `contract-cancelled` (`status: "expired"`, `reason: "offer-expired"`, nothing held, actor = buyer) at `tick >= offerExpiresTick`, from a new `expireHumanOffers` after `resolveContractOutcomes` and before `offerAutonomousSupply` in `runTickBody` (`:4589-4591`) | status `expired`, `closeReason: "offer-expired"`, `settled` |

Types (`src/sim/types.ts`): `SupplyContractStatus` gains `"declined"` and `"expired"`; `SupplyContract.offerExpiresTick?: number` (absent on every non-human contract, so flag-off JSON is unchanged); `SupplyContract.closeReason?: "declined" | "offer-expired" | "no-longer-needed" | "buyer-cannot-fund"` (rev 2, widened in rev 3; written only when the carrier is human and the flag is on, so flag-off JSON is unchanged; it rides in `event.data.contract`, so replay needs nothing else); `PlayerCommand` gains the two verbs. Neither new status nor `closeReason` is reachable flag-off. The refill cancel keeps its stored status `cancelled` and `data.reason: "no-longer-needed"`; a human-carried one also gets `closeReason: "no-longer-needed"`.

### 5.2a Escrow at acceptance (rev-3 ruling R3-1)

What the Lead asked for: lock the escrow when the human accepts, re-check the treasury then, and if the buyer cannot fund it withdraw the offer with no penalty and a clear thread line.

- **At the offer** (`offerAutonomousSupply`, fix tree `engine.ts` `:4642-4644`): for a human carrier the contract is written with `escrow: 0`, `escrowFromTreasury: 0`, `escrowFromPurse: 0`, and the `contract-offered` event carries no `treasuryDrawn` or `purseDrawn`. The buyer's `resolveQuotedSpend` still runs, and an offer the buyer cannot pay *now* is still skipped, so a human is never offered something the buyer plainly cannot fund; the quote is simply not applied. No treasury or purse moves at the offer.
- **At accept** (`resolveHumanAnswer`, fix tree `engine.ts:2468`), after the hard gates `travel` and `purse` pass: `resolveQuotedSpend(world, buyer, contract.price, PASSAGE_COST_PER_TICK)` (`:2513`), the same function and arguments the NPC offer used.
  - **ok:** the contract becomes `accepted` with `escrow = price`, `escrowFromTreasury` and `escrowFromPurse` from the quote, and the event carries `spendData`, so the treasury and purse writes ride in `event.data` and replay applies them generically.
  - **not ok:** the offer is withdrawn: `refundEscrow(..., "cancelled", "contract-cancelled", buyer, {reason: "buyer-cannot-fund", closeReason: "buyer-cannot-fund"})` (nothing held, so no money moves), then `player-command-failed` to the human. **No `relationship-changed`, no cooldown write** (the 180-tick same-buyer cooldown is for `declined`, `expired` and `breached` only; a withdrawn offer starts none, so that buyer can offer again as soon as the other rules allow), and the contract is closed and `settled`.
- **Decline and expiry** hold nothing, so they refund nothing; their events and statuses are unchanged.
- **The human's side:** the carrier card closes with `closeReason: "buyer-cannot-fund"` and the text in 7.2; the thread line is in section 4; the feed line is in 7.2. None says or implies a penalty, because there is none.
- **Why the failure can happen:** between the offer and the accept the buyer's faction treasury, the buyer's treasury allowance (`quoteCharacterBill`, `allowance.ts`) or purse can fall below the price, because nothing is reserved. Measured rate and causes in 10.4.

`resolveOfferedContracts` (`:2421`) **skips a human carrier** when the flag is on: the engine never scores a human.

### 5.3 The deadline, derived not tuned, and the buy-and-sail allowance (ruling 9)

- **Answer window = 180 ticks** (`HUMAN_OFFER_WINDOW_TICKS = CHECK_IN_TICKS`, `view-model.ts:87`, with a test pinning them equal). NPC acceptance latency is exactly 1 tick (n = 2,721, min = p50 = p90 = max = 1), by construction (`observedTick < tick`), so it cannot be the human's.
- **Stored offer deadline** at issue: `now + 180 + min(720, max(travel + 1, 2))`, a placeholder replaced on accept.
- **Delivery deadline at accept:** `now + min(SUPPLY_DEADLINE_CAP, max(travel + 1 + allowance, 2))`: the NPC formula (`offerAutonomousSupply`, `engine.ts:4409`, applied at the moment of acceptance) plus the allowance below.

**Derivation of the allowance, every term an existing quantity:**

1. The NPC deadline is `travel + 1`. The `+1` is one command tick: a command queued before `runTick` N resolves in `runTick` N, so a carrier that holds the cargo can queue `travel` in the tick it accepts and still land by `deadline`. A human who already holds the cargo therefore needs **no allowance** (that is buy-then-accept, which meets the NPC deadline).
2. A human who must still buy spends **one direct-action tick per purchase**: only one `character-action` may be queued at a time (`commands.ts:435`, `action-already-queued`).
3. One purchase moves at most `tradeQuote(...).maxQuantity` (`engine.ts:570`), the smallest of shelf stock, `marketDepth` (`:154`, `targetStocks × MARKET_DEPTH_FRACTION`, `:106`, 0.16), free hold and spendable purse. `buys = ceil(need / maxQuantity)`, where `need = quantity + provisionDemand × voyage − cargo` is the same shortfall the NPC walk's own-port skip already uses.
4. Sequential play (accept, then each buy the tick after the last, then `travel`) lands `buys + 1 + travel` ticks after the accept; the NPC deadline allows `travel + 1`. The engine already tolerates **one** tick: a loaded carrier one tick out at the deadline lands next tick instead of breaching (`engine.ts:2493-2494`). So the allowance is `buys − 1` ticks, floored at 0. Queuing the accept and the first buy in one tick would save one more tick, so the allowance is an upper bound by one for that play; it is never short for the sequential play.
5. Code: `humanBuyAllowance` (fix tree `engine.ts:2439`), used in `humanAcceptTerms` (`:2453`). No constant.

**Effect, measured (rev 3; 13 seeds × 1,200; escrow at acceptance; accept-first script "afirst": accept at once, buy one purchase per tick, then sail; the late script's one accept is also recorded):**

| config | script | accept attempts | locked | withdrawn | fulfilled | breached | cancelled on refill | buys per attempt | allowance at accept |
|---|---|---|---|---|---|---|---|---|---|
| default | buy first, then accept (attentive) | 6 | 5 | 1 | 2 | 0 | 3 | n/a | n/a |
| default | accept first (afirst) | 8 | 7 | 1 | 3 | 0 | 4 | 0: 2, 1: 6 | 0: 8 |
| ATLS | buy first, then accept (attentive) | 11 | 9 | 2 | 5 | 0 | 4 | n/a | n/a |
| ATLS | accept first (afirst) | 10 | 9 | 1 | 4 | 1 | 4 | 0: 2, 1: 8 | 0: 10 |
| ATLS | late | 1 | 1 | 0 | 1 | 0 | 0 | 1: 1 | 0: 1 |

- **The allowance is 0 at all 19 attempts where it is recorded** (8 + 10 default and ATLS accept-first, 1 late). The reason is arithmetic, unchanged from rev 2: every port's `marketDepth` is 28.8 (seed 1847; four ports) and the commander's largest need from an empty hold is 12.88, so one purchase always suffices (`buys` = 1, allowance 0). The allowance is non-zero only where a ceiling (a thin shelf, a small hold, a short purse) makes one purchase insufficient at accept time. It is specified and unit-testable (section 12) but changes no measured outcome in this world. **Kept (R3-5).** The rev-2 arm that forced it to 0 is not re-run: it needed `variants.patch`, and rev 2 showed it byte-identical.
- **Accept-first vs buy-first fulfilment:** locked accepts fulfilled 3 of 7 (accept-first) against 2 of 5 (buy-first) in default; 4 of 9 against 5 of 9 in ATLS. What separates the failures is cancel on refill (4 of 7 and 3 of 5 default; 4 of 9 and 4 of 9 ATLS): sailing later gives an NPC time to refill the shelf. One breach (ATLS accept-first, `buys` 0: no purchase was needed after the accept; cause not traced further).
- Correction to rev 1, kept: accept-first is **not** impossible. A same-tick accept and buy followed by a `travel` meets the NPC deadline exactly, and the one-tick landing grace covers the sequential play.

### 5.4 What happens if the human never answers

Idle commander (rev 3): 11 offers in default (10 expired, 1 still inside its window at tick 1,200) and 7 in ATLS (all expired). Each expiry **holds and refunds nothing** (rev 2 refunded the buyer's locked 56.25), writes nothing to relationships, starts the 180-tick same-buyer cooldown, and leaves an unread lapse message and clears the offer from `request`. Liveness over the rev-3 matrix: 222 of 222 offers not stuck past their window, 222 of 222 human accepts not stuck past `deadlineTick + 1`, 0 settled contracts holding escrow (section 8, H9). The economy effect of an unanswered offer is nil (section 10.5).

## 6. (d) Breach consequences: the existing NPC path, file:line

A human-accepted contract goes through the same function an NPC's does, `resolveContractOutcomes` (`engine.ts:2477`):

- **Fulfil** (`:2501-2528`): carrier landed with the quantity; shelf +10, carrier cargo −10, escrow to the carrier's purse, `writeContractRelationships(..., victory=true)`.
- **No longer needed** (`:2488-2490`): the destination shelf already holds the quantity when the carrier has not landed: `refundEscrow(..., "cancelled", "contract-cancelled", ..., {reason: "no-longer-needed"})`. No relationship.
- **Breach** (`:2493-2498`): `tick >= deadlineTick` and not one tick out loaded: `refundEscrow(..., "breached", "contract-breached", ..., breachCause(...))` (`breachCause` `:4534`) and `writeContractRelationships(..., victory=false)` (`:2117`), i.e. `relationship-changed` for **both** sides with the `DEFEAT` delta of `contractRelationship` (`contracts.ts:199`).


So breach costs the carrier **nothing in money**: the escrow returns to the buyer (it was never the carrier's).

**Ruling 5, v1 breach consequence = the relationship hit, plus a 180-tick cooldown from the breach.** The relationship hit is the existing DEFEAT write above (both directions). The cooldown is rule 6 of section 3.1: that buyer makes no offer to that human until 180 ticks after the contract closed (`observedTick` of the breached contract). It needs no new state: the breached contract itself is the record. It applies per buyer, so another buyer can still offer; "a real reputation system comes later" is not built. The card says it (section 7.2). Checked (rev 3): 0 offers from the same buyer within 180 ticks after 69 breaches, 73 declines and 18 expiries (section 8, R6). A **withdrawn** offer (rev 3) starts no cooldown and writes no relationship (section 5.2a): it is a failure of the buyer, not of the human.

Measured (lazy script = say yes to everything the engine allows, then do nothing; rev 3): 86 locked accepts over 26 runs (93 attempts, 7 withdrawn), 68 breached (all cause `choice/deadline-infeasible`), 18 cancelled `no-longer-needed`.

**Race with NPCs:** of the attentive script's 14 locked accepts, 7 were `cancelled no-longer-needed` (default 3 of 5, ATLS 4 of 9): an NPC refilled the shelf while the human was loading or sailing. The human keeps the cargo and loses the voyage. **Ruling 3: the rule is unchanged for everyone**; what changes is that the human's thread and card say so plainly (sections 4 and 7.2).



## 7. (e) Card states, mapped to ui-cards-v1 fields

### 7.1 States and card fields

The card is `SupplyContractCard` (`ui-cards-v1/cards.ts`; spec `ui-cards-v1.md`). The stored `status` is passed through; "active" is a **label derived for a party**, not a stored status (no new stored value, nothing new in the hash).

| UI state | Stored `status` | `open` | `actionRequired` | Rule |
|---|---|---|---|---|
| offered | `offered` | true | **true** for the carrier role while `tick < offerExpiresTick` | v1 said "NT offers will set it later"; this is that case |
| accepted | `accepted` | true | false | accepted, carrier not yet underway |
| active | `accepted` | true | false | derived for a party: carrier cargo ≥ quantity, or travelling to the destination (`card-states.ts`) |
| fulfilled | `fulfilled` | false | false | |
| breached | `breached` | false | false | `contract-breached` cause on the card detail |
| declined | `declined` | false | false | new stored value |
| expired | `expired` | false | false | new stored value |
| (also) refused / cancelled | `refused` / `cancelled` | false | false | NPC refusal; `no-longer-needed` and player cancel; unchanged |
| withdrawn (rev 3) | `cancelled` | false | false | `closeReason: "buyer-cannot-fund"`: the buyer could not fund the escrow when the human accepted |

Field changes to the card (all additive):

- `status` type widens by `declined`, `expired`; `open` stays "offered or accepted"; the 180-tick closed-card window is unchanged.
- `actionRequired` as above.
- `detail.answerByTick: number | null`: `offerExpiresTick` for the carrier role (so the card shows the window); `null` for the buyer role if it is not human, for a mate, and for any contract without one.
- `threadId`: the derived direct thread, carrier and buyer roles only (unchanged).
- `ProjectedContract` (`src/dashboard/visibility.ts:615-630`) gains `offerExpiresTick: number | null`, set only where `source === "own-character"` (the two parties); `projectOneContract` for a mate row must leave it `null`.


### 7.2 Closed-card text and fields (rulings 3, 4, 5)

The closed carrier card gets three additive fields. `closeReason` is stored on the contract (section 5.2) for the four no-penalty cases and **derived from `status`** for the other two; `closeText` and `penalty` are derived from stored fields only (`card-states.ts` `closeNote`). All three are `null`/`false` for an open card, a mate and a bystander; `ProjectedContract` carries `closeReason` only where `source === "own-character"`.

| `closeReason` | Stored `status` | `closeText` (carrier's own card) | `penalty` |
|---|---|---|---|
| `declined` | `declined` | `You declined. No penalty.` | false |
| `offer-expired` | `expired` | `You did not answer in time. The offer lapsed. No penalty.` | false |
| `no-longer-needed` | `cancelled` | `<buyer> no longer needs this delivery: <destination port> is stocked again. No penalty. Anything you bought is yours.` | false |
| `buyer-cannot-fund` (rev 3) | `cancelled` | `<buyer> could no longer fund this contract, so the offer was withdrawn. No penalty.` | false |
| `breached` | `breached` | `You missed the deadline. <buyer> trusts you less and will not offer you another contract for 180 ticks.` | true |
| `fulfilled` | `fulfilled` | `Delivered to <destination port>. You were paid <price>.` | false |

Notes. (a) `no-longer-needed` is the **same rule for NPC carriers**; only a human carrier's contract gets the field and the text (the stored `closeReason` is written only for a human carrier with the flag on). (b) The feed sentence for a refill cancel is unchanged (`<carrier>'s provisions contract for <buyer> was cancelled: <port> already holds the quantity. The escrow returned.`); the new feed sentences are for the lapse (`view-model.ts`, `contract-cancelled`, `reason: "offer-expired"`): `<buyer>'s offer lapsed unanswered. Nothing was lost.` (OER-10, ruling F-5: "The escrow returned." dropped, since an offer holds nothing; pinned by `tests/human-contracts.test.ts` in `fix.patch`), and, rev 3, for the withdrawal (`reason: "buyer-cannot-fund"`): `<buyer> withdrew the offer: the funds were no longer there. Nothing was lost.` (c) The thread texts of section 4 say the same thing in the buyer's voice. (d) The card's `unread` is not a card field; unread is the thread's (`thread_reads`).

Mapping check (rev-3 matrix, hook run, 13 seeds, state of each human contract at tick 1,200): `results/rev3/summary.md` ("Volume") lists each outcome per script. Every offer produced a carrier card with `role: "carrier"`, a price, a non-null `threadId` where an opener was written, and `open === (offered or accepted)`: 222 of 222. Every closed human contract got a non-null `closeReason` and a `closeText`: the no-penalty reasons say "No penalty" in 136 of 136 closed cards; a breached card says "180 ticks" and "trusts you less" in 69 of 69.



## 8. (f) Visibility and privacy, as checkable properties

Checked in `measure.ts` against the real `projectFor` / `buildCards` / `projectEventFeed`, for **every living character** as viewer of **every human offer**, over the rev-3 matrix (130 cells: arm last × idle, attentive, late, afirst, lazy × 13 seeds × 2 configs):

| # | Property | Checks | Violations |
|---|---|---|---|
| H1 | An offer is a real stored offer to the human: `carrierId` = the human, `offerExpiresTick − issuedTick = 180`, `deadlineTick > offerExpiresTick` | 222 | 0 |
| H2 | A faction mate of either party gets a contract card with `price`, `quantity`, `escrow` and `threadId` all `null` (ui-cards P3), and never `answerByTick`; the mate's feed row has no price | 2,014 + 2,014 | 0 |
| H3 | A bystander gets no card (ui-cards P2) | 4,061 | 0 |
| H4 | A bystander's feed row for the offer carries no `price`, `escrow`, `offerExpiresTick`, and not the price figure | 4,061 | 0 |
| H5 | A bystander is in no thread containing the opener | 6,075 | 0 |
| H6 | The carrier's card has `role: "carrier"`, the price, `open` equal to offered-or-accepted, a non-null `threadId` | 222 + 222 + 222 | 0 |
| H7 | Every opener's sender is in the player's `knownCharacterIds`, is feed-visible, every number in the text appears in the receiver's own feed row, and `origin.contractId` resolves | 221 × 4 checks | 0 |
| H8 | No answered offer remains in the request tab (accepted, declined, expired, withdrawn, fulfilled, breached) | 1,635 | 0 |
| H9 | Liveness: no offer outlives its window; no accepted human contract outlives `deadlineTick + 1`; no settled contract holds escrow | 222 + 222 | 0 |
| H10 | Replay every 100 ticks (130 runs × base, on, hook = 390 run-checks); hook run economy identical to the no-hook run | 390; 130 of 130 | **2 runs** (one cell, shipped arm, section 9) |
| R1 | An expired offer is not in `request` | 18 | 0 |
| R2 | The expiry message text equals the section-4 text | 18 | 0 |
| R3 | The expiry message is unread after the opener's tick, and (never read) both messages are unread | 18 + 18 | 0 |
| R4 | A refill-cancel thread has the buyer as sender, the exact section-4 text (no digit), and is not in `request`; no `relationship-changed` for the pair at that tick | 27 + 27 + 27; 33 | 0 |
| R5 | Closed card text: "No penalty" for declined, expired, refill, withdrawn; "180 ticks" and "trusts you less" for breach | 136; 69 | 0 |
| R6 | Cooldown: no offer from the same buyer within 180 ticks after a breach, decline or expiry | 69, 73, 18 | 0 |
| W1 (rev 3) | An offer holds nothing: `escrow`, `escrowFromTreasury`, `escrowFromPurse` all 0 and no `treasuryDrawn` or `purseDrawn` on `contract-offered` | 222 | 0 |
| W2 (rev 3) | An accept locks exactly the price: `escrow === price` and the two sources sum to it | 117 | 0 |
| W3 (rev 3) | A withdrawn offer is `cancelled`, `closeReason: "buyer-cannot-fund"`, escrow 0, `settled`; no `relationship-changed` for the pair at that tick | 12; 12 | 0 |
| W4 (rev 3) | A withdrawal thread has the buyer as sender, the exact section-4 text, and is not in `request` | 9 + 9 + 9 (3 dropped by the pair rule) | 0 |

**Ruling 6: one existing leak, fixed separately.** A buyer-faction mate's feed row for a treasury-funded offer reads "<buyer> drew 56.25 from the treasury.", which is the price. It is the same sentence on every NPC offer on `main` and is not caused by this slice. The Lead is queueing the hash-neutral fix with the cards slice; this doc only references it. The harness still counts it apart (`mate-feed-treasury-draw(existing)`). In rev 3 it flags **0** mate rows (rev 2: 7 of 4,267), because a human's offer draws nothing from the treasury at the offer any more. **Carry-over for the leak fix:** the treasury draw now happens on the `contract-accepted` event of a human contract, and the harness checks mate feed rows of the offer only, so whether a mate's row for the *accept* event shows the same "drew 56.25 from the treasury" sentence was **not checked**; the fix queued with the cards slice should cover the accept event as well. H2 stays honest: a mate's *card* hides the terms.

**What is public today, unchanged:** a bystander reads "<buyer> offered <carrier> a contract to carry 10 provisions to <port>." on the public feed (names, quantity, destination), payload withheld. The lapse sentence of 7.2 reads the same to a bystander (no number).

## 9. Hash and flag

- **Flag:** `TickOptions.humanContracts`, `HUMAN_CONTRACTS_DEFAULT = false`, module flag `humanContractsOn` set in `runTick`. Every branch is under it: the human candidate rule, the zero-escrow offer, the escrow lock and withdrawal in `resolveHumanAnswer`, `expireHumanOffers`, the `resolveOfferedContracts` skip, `offerExpiresTick`, `closeReason`, the allowance. The commands are additionally gated by `options.humanContracts` (section 5.1). **The patch contains no `process.env` read.**
- **Flag off:** no new field is written, no new status is reachable, the NPC walk is untouched. Pins, flag off: default 1847 `7f76e474/94de9c02`, 2718 `976c40bd/7a3741c9`, 4096 `08943ea5/af6eeaea`; ATLS 1847 `85658e53/5367691c`, 2718 `aa54ada1/faf5798a`, 4096 `e4361ee1/7e93eab2` (h72 / h1200). **Re-checked in rev 3 on the new main:** all six are identical on unpatched `57ff3c2`, on `57ff3c2` + `fix.patch` (`results/rev3/merged-57ff3c2/main57-*.txt`, `fix57-*.txt`; `diff` empty), and, from the matrix, on all 30 pinned flag-off rows (3 pinned seeds × 5 scripts × 2 configs; `results/rev3/pins-wt-*.txt` for the earlier trees). `COMMAND_TYPES` and the flag-off capabilities list are byte-identical on `57ff3c2` and on `57ff3c2` + fix (`merged-57ff3c2/flagcond-*.txt`). `npm test`: **749 / 749 on `57ff3c2` + `fix.patch`** (`results/rev3/npm-test-57ff3c2-fix.txt`) and **749 / 749 on unpatched `57ff3c2`** (`npm-test-57ff3c2-main.txt`); the earlier rev-3 fix tree on `4f5c1f7` was 690 / 690 (`npm-test-rev3fix.txt`); the count rose by 59 between the two trees and `src/sim` did not change, so the added tests are #208's. `tsc` is not installed on the box, so `npm run typecheck` was **not** run.
- **Flag on, pins re-listed (arm last, rev 3).** Escrow at acceptance changes the hashes of every run that gets an offer, so the rev-2 flag-on pins no longer hold and these **replace** them. A seed with no human offer is byte-equal to flag-off (1847 and 4096 default, 1847 ATLS). h72 / h1200 per script; first human offer tick in the last column:

  | seed | config | flag-off | idle | attentive | late | accept-first | lazy | first offer |
  |---|---|---|---|---|---|---|---|---|
  | 1847 | default | `7f76e474` / `94de9c02` | same | same | same | same | same | none |
  | 2718 | default | `976c40bd` / `7a3741c9` | `dfe9f863` / `4c0f21bd` | `3e48d527` / `7137bee5` | `dfe9f863` / `ef67486d` | `6e238fd3` / `1e8b2057` | `41148715` / `33f1635d` | 47 |
  | 4096 | default | `08943ea5` / `af6eeaea` | same | same | same | same | same | none |
  | 1847 | ATLS | `85658e53` / `5367691c` | same | same | same | same | same | none |
  | 2718 | ATLS | `aa54ada1` / `faf5798a` | `279c81f4` / `5ae1fe44` | `deb264b9` / `5c34f266` | `279c81f4` / `d932c0c1` | `beac557a` / `4e39076f` | `a02322fd` / `35b61143` | 54 |
  | 4096 | ATLS | `e4361ee1` / `7e93eab2` | `104bb70a` / `3ebbae7d` | `24781432` / `b32d7fe1` | `104bb70a` / `36d3fbab` | `a29335f9` / `34ac1f39` | `97145490` / `753ea662` | 62 |

  The flag-on + hook hashes (a different run, the npc-threads hook adds messages) are in `results/rev3/*-last.jsonl` under `pins.flagOnHook`. **OER-10:** the flag-off and flag-on pins above are unchanged on `0c0f829` + the OER-10 patch (re-run, `results/oer10/`). The flag-on + hook hashes move only where an own-deal notice is now posted instead of dropped: default 5000 lazy `55657f16/366d3177` → `2c3752b8/f63cf158`; default 9000 accept-first `417d8faf/f5872a82` → `417d8faf/506650ab`; default 9000 lazy `417d8faf/cbf904c2` → `417d8faf/f249797f`; ATLS 2718 attentive `03166892/9aa444f0` → `93aa925b/250c1c14`; ATLS 2718 accept-first `a682a19c/340c6d4a` → `4f8aa55f/879b04d4`; ATLS 2718 lazy `00648552/5acd98b3` → `47e2b3b5/1ac4e204`; ATLS 4000 lazy `8016c5cc/6eaaf452` → `8016c5cc/a3cd8a02`; ATLS 8000 lazy `a449a7a5/85e8a778` → `a449a7a5/ad1832e9` (h72 / h1200). Idle and late share an h72 because the commander does nothing before the late answer; they split by h1200.
- **Replay:** `replayWithSilentStarts` (`tick-start.ts:27`), incremental, at ticks 100 to 1,200 on the flag-off, flag-on and flag-on + hook run of each cell: **390 run-checks, 2 runs with a mismatch, both in one cell and both in the arm the patch ships**: default, seed 5000, accept-first, first at t1,100, `world.characters.character-18.shortMorningStreak` live 89 vs replay 90 (the only differing field; the flag-off run of that cell replays clean). This is the **same field** as the replay item `docs/design/replay-divergence.md` diagnoses (the ATLS 10000 case: `shortMorningStreak`, live 7 vs replay 8, from the order of between-tick events against the silent start) and the commanded-run item the Lead assigned to that bisect (npc-threads ruling 8). In rev 2 it appeared **only** in the no-escrow measurement arm (zero escrow at the offer), which production did not ship; rev 3's shipped offer is that same zero-escrow offer, so the item now shows in a shipped arm. I did **not** bisect this instance, so I cannot say the contract code is not involved; it matches the documented signature (one field, +1 in the replay, a commanded run) and the replay-side patch in that document is not applied here. Reproduced exactly (same two mismatches, same field, same ticks) when the cell was re-run on `57ff3c2` + fix. The post-tick hook events are stamped with the next tick, so the check runs right after `runTick`, before the hook (a harness artifact found in rev 1).
- **Replay after #209 (OER-10 re-run, Lead ruling 1):** on `0c0f829` (which includes the replay-leading-block fix #209) + the OER-10 patch, the same cell (default, seed 5000, accept-first) replays **exact** at every 100-tick check from t100 to t1,200 on the flag-off, flag-on and flag-on + hook runs (36 checks, 0 mismatches), including t1,100 and t1,200 where it diverged before. All 150 run-checks of the ten re-run cells: 0 mismatches. Details in `docs/design/debt-demand.md` (replay check) and `results/oer10/parts/default-last-5000.jsonl`.

## 10. (h) Measurement

Harness: `run.sh` fans 26 jobs (2 configs × 13 seeds, one job per seed and config, five scripts each) across 8 workers; each job runs one flag-off run and, per script, a flag-on run and a flag-on + hook run. Scripts (the commander `character-01`, parked at `crown-harbor`):

- **idle**: never answers. **attentive**: declines at once what it cannot carry (every decline in every cell was for `stock`), otherwise buys the cargo and ration while the offer is open, then accepts and sails in the same tick. **late** (new in rev 3): behaves as attentive but waits to answer until one tick before the window closes (`LATE_BEFORE = 1`). **afirst**: accepts at once, buys one purchase per tick (the need plus one tick of ration), sails when loaded. **lazy**: accepts everything the engine allows, then does nothing.
- One arm, `last` (the patch with escrow at acceptance). The rev-2 arms are not repeated (section 1.2).

**Provenance.** The 26 job outputs in `results/rev3/parts/` were first produced on the rev-3 fix tree (`4f5c1f7` + the rev-3 patch). After the merge of `57ff3c2`, nine of the 26 jobs (default 10000, 2718, 5000, 9000; ATLS 2718, 4000, 4096, 8000, 9000: every cell with a withdrawal, a dropped refill-cancel thread or a replay mismatch) were **re-run on `57ff3c2` + `fix.patch`** with two diagnostic fields added (`blocker` on `cap-pair` drops and `wdDropRows`); every other field of all 45 runs was byte-identical to the earlier output, and those nine parts replaced the earlier ones. The other 17 jobs were not re-run (src/sim is unchanged, the pins are equal, and the nine re-runs reproduced exactly). Tables below are `results/rev3/summary.md`.

### 10.1 Volume: offers to the commander per 100 ticks per seed (156 seed-blocks per config)

| script | default offers | per 100 ticks per seed | seeds with ≥ 1 | ATLS offers | per 100 ticks per seed | seeds with ≥ 1 |
|---|---|---|---|---|---|---|
| idle | 11 | 0.071 | 9 | 7 | 0.045 | 7 |
| **attentive** | **18** | **0.115** | 9 | **31** | **0.199** | 7 |
| late | 11 | 0.071 | 9 | 7 | 0.045 | 7 |
| accept-first | 19 | 0.122 | 9 | 25 | 0.160 | 7 |
| lazy | 69 | 0.442 | 9 | 24 | 0.154 | 7 |

Volume depends on what the commander does because the commander's own trades change which ports are short. For scale, NPC offers flag-off are 1,865 (default) and 1,893 (ATLS), about 12 per 100 ticks per seed: the attentive human's volume is about 1 % of that (1.0 % default, 1.6 % ATLS). **The inbox is still nearly dead for a stationary player.** Lazy default (69 offers) is a degenerate script (it accepts everything and then does nothing); why it draws more offers than the other scripts was not traced. Rev 1: dropping the own-port skip gave 2.4 to 3.3 per 100 ticks, 96 % of them declined for stock (`results/rev1/summary.md`).

### 10.2 Peer against last (rev-2 measurement, kept; not re-run)

Measured in rev 2 with the escrow locked at the offer, 13 seeds, on `4f5c1f7`; the variants are in `results/rev2/variants-rev2.patch`. Where a human candidate existed, the human's `assessSupplyContract` score against the NPC walk's pick (lowest id that accepts):

| config | arm | script | contested decisions (human candidate and an accepting NPC) | human outranked the pick | human candidate, no accepting NPC | margin min / p50 / max |
|---|---|---|---|---|---|---|
| default | peer-walk | idle | 27 | **0** | 9 | −0.335 / −0.220 / −0.029 |
| default | peer-walk | attentive | 34 | **0** | 20 | −0.335 / −0.193 / −0.029 |
| ATLS | peer-walk | idle | 19 | **0** | 9 | −0.289 / −0.179 / −0.077 |
| ATLS | peer-walk | attentive | 38 | **0** | 23 | −0.299 / −0.164 / −0.071 |
| default | peer-argmax | idle | 21 | 0 | 7 | −0.335 / −0.155 / −0.029 |
| default | peer-argmax | attentive | 29 | 0 | 18 | −0.335 / −0.169 / −0.029 |
| ATLS | peer-argmax | idle | 10 | 0 | 10 | −0.277 / −0.193 / −0.106 |
| ATLS | peer-argmax | attentive | 34 | 0 | 25 | −0.277 / −0.173 / −0.071 |

**NPC contracts that went to the human: 0 in every cell**, so peer-walk was byte-identical in every count to last. The margin is negative in all 212 contested decisions (118 for peer-walk, 94 for peer-argmax). Peer-argmax re-ranked 4 and 5 NPC offers (default idle, attentive) and 3 and 8 (ATLS) for no more offers than last. The rev-2 NPC-fulfilment deltas (for example default idle 849 → 799) included the escrow lock that rev 3 removes, so they are **not** carried into rev 3; the order is unaffected by escrow, so the recommendation stands.

**Recommendation: last.** Peer-walk equals last and adds code; peer-argmax gives no more offers and re-ranks NPC choices. If the Lead wants more inbox volume, the order is not the lever; a "first" rule would add offers (rev 1: attentive 27 and 29 offers, fulfilled −113 and −161) and displaces NPCs by construction. **"Ask for work" (11.1) is the other lever and is a different slice.**

### 10.3 The human's outcomes (arm last, count over 13 seeds)

| config | script | offers | locked accepts | withdrawn at accept | declined | expired | fulfilled | breached | cancelled on refill | open at end |
|---|---|---|---|---|---|---|---|---|---|---|
| default | idle | 11 | 0 | 0 | 0 | 10 | 0 | 0 | 0 | 1 |
| default | attentive | 18 | 5 | 1 | 12 | 0 | 2 | 0 | 3 | 0 |
| default | late | 11 | 0 | 0 | 9 | 1 | 0 | 0 | 0 | 1 |
| default | accept-first | 19 | 7 | 1 | 11 | 0 | 3 | 0 | 4 | 0 |
| default | lazy | 69 | 66 | 3 | 0 | 0 | 0 | 55 | 11 | 0 |
| ATLS | idle | 7 | 0 | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| ATLS | attentive | 31 | 9 | 2 | 20 | 0 | 5 | 0 | 4 | 0 |
| ATLS | late | 7 | 1 | 0 | 6 | 0 | 1 | 0 | 0 | 0 |
| ATLS | accept-first | 25 | 9 | 1 | 15 | 0 | 4 | 1 | 4 | 0 |
| ATLS | lazy | 24 | 20 | 4 | 0 | 0 | 0 | 13 | 7 | 0 |

Every row sums: offers = locked accepts + withdrawn + declined + expired + open at end, and locked accepts = fulfilled + breached + cancelled. Attentive, offer → accepted p50 3 (default) and 2 (ATLS), max 4 ticks (the time to buy); accepted → fulfilled p50 4, max 4. Late: of 18 offers, 15 were declined for `stock` at the last tick, 1 was accepted, 1 expired and 1 was still open; every decline in every cell was for `stock`.

### 10.4 Accept failures (R3-2)

The accept-failure rate is withdrawn / (locked + withdrawn), counting each accept command the script made on an open offer.

| config | script | locked | withdrawn | rate | cause of the withdrawals (buyer state at the end of the tick of the failure) |
|---|---|---|---|---|---|
| default | attentive | 5 | 1 | 16.7 % | treasury covers it; allowance spent and purse below the price |
| default | late | 0 | 0 | n/a | |
| default | accept-first | 7 | 1 | 12.5 % | faction treasury below the price |
| default | lazy | 66 | 3 | 4.3 % | 2 × allowance spent and purse below the price; 1 × faction treasury below the price |
| ATLS | attentive | 9 | 2 | 18.2 % | 2 × allowance spent and purse below the price |
| ATLS | late | 1 | 0 | 0 % | |
| ATLS | accept-first | 9 | 1 | 10.0 % | allowance spent and purse below the price |
| ATLS | lazy | 20 | 4 | 16.7 % | 4 × allowance spent and purse below the price |
| **all** | | **117** | **12** | **9.3 %** | 10 allowance spent and purse below the price; 2 faction treasury below the price |
| attentive only | | 14 | 3 | 17.6 % | |
| accept-first only | | 16 | 2 | 11.1 % | |
| lazy only | | 86 | 7 | 7.5 % | |

- **How to read it.** About 1 in 11 accepts of an open offer finds the buyer unable to fund it; about 1 in 6 for the script that behaves most like a careful player (attentive). The idle script cannot fail (it never accepts), and the late script has one accept, so neither says anything about timing. The delay between the offer and the failed accept was not recorded for the 12 failures (the attentive script's successful accepts took 2 to 4 ticks after the offer, p50 3 and 2), so this run cannot say how long the buyer's funds stayed good.
- **Cause (what was and was not traced).** The checked state is the buyer's at the end of the failing tick, one tick after the re-check. 10 of 12: the faction treasury could cover the price but the buyer's treasury allowance (`quoteCharacterBill`) was already spent and the buyer's purse was under 56.25. 2 of 12: the faction treasury itself was under the price. **Why** the allowance was spent in those few ticks (another offer by the same buyer, another bill) was not traced.
- **The outcome for the human is the specified one:** 12 of 12 closed `cancelled` with `closeReason: "buyer-cannot-fund"`, nothing held, no relationship written, and a `player-command-failed` with the no-penalty reason; 9 had the withdrawal thread and 3 were dropped by the pair rule (10.7).
- **What it costs.** A human who bought stock expecting a contract keeps the stock and loses the voyage, as in a refill cancel (section 6, 10.6). The withdrawal comes *at accept*, before the human has sailed; an attentive player who buys first and then accepts has already bought. If the Lead wants fewer such surprises, the option on the table is to hold the escrow at the offer again (rev 2; its economy cost is in 10.5); it is not proposed here.

### 10.5 Economy against the noise floor (R3-2)

Nine **flag-off** runs per config with the commander's purse nudged by 0 to 8 coins (no rule changes): any spread is chaos from a byte-different run, not an effect (`noise.ts`, `results/rev3/noise-*.jsonl`, copied from `results/rev2/` because flag-off runs do not depend on the patch: the rev-3 flag-off pins equal rev 2's).

| config | | all offers | fulfilled | treasury total | claims | port changes | captures |
|---|---|---|---|---|---|---|---|
| default | flag-off | 1,865 | 849 | 169,633 | 682 | 711 | 247 |
| default | noise min..max of 9 | 1,846..1,916 | **835..869** | 163,999..172,452 | 671..702 | 699..729 | 247..257 |
| ATLS | flag-off | 1,893 | 817 | 105,835 | 497 | 537 | 214 |
| ATLS | noise min..max of 9 | 1,773..2,002 | **763..900** | 94,154..108,199 | 491..526 | 531..571 | 194..214 |

**Idle reproduces flag-off exactly.** Sum over 13 seeds, flag-off → flag-on (arm last, idle):

| config | all offers (incl. human) | fulfilled | treasury total | claims | port changes | captures | shortage ticks |
|---|---|---|---|---|---|---|---|
| default | 1,865 → 1,876 (+11 = the human offers) | 849 → **849** | 169,633.42 → 169,633.42 | 682 → 682 | 711 → 711 | 247 → 247 | 14,745 → 14,745 |
| ATLS | 1,893 → 1,900 (+7 = the human offers) | 817 → **817** | 105,834.70 → 105,834.70 | 497 → 497 | 537 → 537 | 214 → 214 | 14,584 → 14,584 |

Run by run: in all **26 of 26** idle runs the economy counts (every event count, the NPC split, port changes, shortage ticks, treasury per faction and total, money total) equal flag-off except `contract-offered` (+ the human offers) and `contract-cancelled` (+ the expired ones). The 10 runs with no human offer have the **same state hash** as flag-off; the 16 runs with an offer differ in hash only because the offer is stored. In rev 2 the same idle commander moved fulfilled 849 → 799 and 817 → 761 (both below their floors, 835 and 763), and the isolating no-escrow arm gave this exact result: the idle effect was the locked escrow, now gone.

**A commander who acts** (sum over 13 seeds; flag-off → flag-on; the floor from the table above):

| config | script | all fulfilled | vs floor | treasury total | vs floor | seeds outside their own per-seed range (fulfilled / treasury) |
|---|---|---|---|---|---|---|
| default | attentive | 849 → 872 (+23) | above (floor 835..869) | 169,633 → 179,559 | above (floor ..172,452) | 6 / 5 of 13 |
| default | late | 849 → 849 (+0) | inside | 169,633 → 169,633 | inside | 0 / 0 |
| default | accept-first | 849 → 845 (−4) | inside | 169,633 → 156,355 | below (floor 163,999..) | 5 / 5 |
| default | lazy | 849 → 804 (−45) | **below** (31 under 835) | 169,633 → 171,131 | inside | 6 / 6 |
| ATLS | attentive | 817 → 767 (−50) | inside (floor 763..900) | 105,835 → 106,346 | inside | 6 / 6 |
| ATLS | late | 817 → 826 (+9) | inside | 105,835 → 101,475 | inside | 1 / 1 |
| ATLS | accept-first | 817 → 740 (−77) | **below** (23 under 763) | 105,835 → 133,094 | above (floor ..108,199) | 5 / 7 |
| ATLS | lazy | 817 → 771 (−46) | inside | 105,835 → 107,766 | inside | 5 / 5 |

- The sign changes between cells (default attentive up, default lazy down, ATLS accept-first down), so there is **no consistent rule-induced loss** in these sums. The commander's own purchases from the port shelf, sailing and deliveries change the world; that is the player acting, not the escrow rule (the rev-2 no-escrow arm showed the same for a commander who acts). **Skipped:** an arm where the commander makes the same trades with **no offer at all** would separate the player's own effect from the contract rule exactly; it needs a new scripted arm and was not built.
- The treasury floor is −3.3 % to +1.7 % around flag-off for default and −11.0 % to +2.2 % for ATLS. Three treasury cells fall outside it: default attentive (+5.8 % against flag-off), default accept-first (−7.8 %) and ATLS accept-first (+25.8 %); the other five are inside.
- Late: with the commander waiting until the window's end, the economy equals flag-off in default (+0 on every count) and moves inside the floor in ATLS (one accept).

### 10.6 Realized loss on refill cancels (R3-3)

**Question.** When an NPC refills the destination shelf and the contract is cancelled, what does the human lose on the goods bought for it? (Ruling 3 of rev 2: the cancel stays; the thread and card say there is no penalty and the goods are the human's.)

**Method (`measure.ts`, the `losses` block).** For every `contract-cancelled` with `reason: "no-longer-needed"` whose carrier is the commander, in the flag-on run:

1. `bought` and `cost` = the commander's own provision purchases (`market-trade` events, `direction: "bought"`, actor the commander) with tick between the contract's `issuedTick` and the cancel tick, inclusive; `avgBuy = cost / bought`.
2. `units` = `min(provisions in the commander's hold at the cancel, bought)`: at most what could have been bought for this contract.
3. `price` = `marketPrice(world, port, "provisions")` at the port the commander is at, or, if travelling, heading to (`travel.toId`), read from the world at the end of the cancel's tick.
4. `loss = units × (avgBuy − price)`; negative = the held units are worth more than they cost. This is a **mark-to-market** figure, not a sale.
5. The harness also tracks the commander's provision **sales** (`direction: "sold"`) to record the realized loss at the next sale (`lossAtNextSale`) if one happens.

**Result (rev-3 matrix):**

| config | script | refill-cancel rows | with units held | units | cost at average price paid | loss (mark-to-market) | provision sales in the run |
|---|---|---|---|---|---|---|---|
| default | attentive | 3 | 3 | 32.16 | 102.32 | −42.39 | 0 |
| default | accept-first | 4 | 3 | 34.37 | 114.52 | −40.15 | 0 |
| default | lazy | 11 | 0 | 0 | 0 | 0 | 0 |
| ATLS | attentive | 4 | 4 | 40.40 | 147.62 | −34.20 | 0 |
| ATLS | accept-first | 4 | 4 | 43.46 | 158.10 | −37.46 | 0 |
| ATLS | lazy | 7 | 0 | 0 | 0 | 0 | 0 |
| **all** | | **33** | **14** | **150.39** | **522.56** | **−154.20** | **0** |

(idle and late have no refill cancels. 33 rows are 19 distinct contracts, 14 held rows are 8 distinct contracts: the same contract recurs in the attentive, accept-first and lazy runs of one seed. Loss per cancel with units, all 14: −31.32 (min) / −11.07 (p50) / 0 (max).)

- **Realized loss is 0, because the commander made no provision sale in any of the 130 runs.** The mark-to-market loss is also 0: in all 14 rows the port price (4.5 in all 14) is at or above the average price paid (1.38 to 4.5), so the held units are worth 154.20 **more** than they cost (150.39 units cost 522.56; worth 676.76 at 4.5). A negative number here is a gain on paper, and no row is positive.
- **Lazy has no loss because it buys nothing** (accepts and then does nothing), so there are no goods to lose; its 18 refill cancels (11 + 7) cost the human nothing.
- **What it does not measure.** The human could in principle sell the units elsewhere at a different price, and the units are valued at a single port price, not at what a sale would clear after the depth ceiling; no script sells. The method counts only purchases between the offer and the cancel tick, so a human who had stock before the offer shows no loss on it, correctly (it is not for this contract). The 8 distinct contracts are a small sample.
- **The promise "anything you bought is yours" held in every row** (the units stayed in the hold; the cancel moved nothing but the escrow, which was the buyer's).

### 10.7 Dropped refill-cancel threads: are all within the hook's documented rules? (R3-4)

**Yes. All 6 dropped refill-cancel rows are the per-pair cap, a documented rule; none looks like a bug.** Of 33 refill-cancel rows, 27 opened a thread (exact text, buyer as sender, not in `request`) and 6 did not (4 distinct events; three rows are the same seed-2718 event seen in the attentive, accept-first and lazy runs):

| config | script | seed | contract | drop reason | tick | sender → receiver | first blocking opener (the same sender to the commander, last 100 ticks) |
|---|---|---|---|---|---|---|---|
| default | lazy | 5000 | `supply-cinder-key-67` | `cap-pair` | 71 | character-10 → character-01 | `standing-order-deviated`, tick 7 |
| ATLS | attentive, accept-first, lazy | 2718 | `supply-cinder-key-54` | `cap-pair` | 57 | character-05 → character-01 | `standing-order-deviated`, tick 1 |
| ATLS | lazy | 4000 | `supply-glassport-71` | `cap-pair` | 75 | character-10 → character-01 | `standing-order-deviated`, tick 6 |
| ATLS | lazy | 4000 | `supply-glassport-78` | `cap-pair` | 80 | character-10 → character-01 | `standing-order-deviated`, tick 6 |

- **The rule:** npc-threads ruled "pair rule, sender cap 9, **pair cap 3**, no receiver cap" (`npc-threads.md`, rulings list item 2 and section 6.4 "Ruled (v1)"): at most 3 openers from one sender to one receiver in the trailing 100 ticks (`thread-hook.ts`, the `cap-pair` line). Each of the six drops is a sender who had already sent the commander the cap's worth (3) of openers in the trailing 100 ticks; the harness records the first of them as the blocker, and in all six it is a `standing-order-deviated` opener at tick 1, 6 or 7. All six drops are at ticks 57 to 80, inside the start-up burst of order reports that `npc-threads.md` section 6.4 describes.
- **The reason is exact, not inferred:** every drop has an explicit `reason` recorded by the hook (`nlnDrops: {"cap-pair": 6}`; 0 rows with `not-visible`, `sender-unknown`, `pair-open`, `cap-receiver`, `cap-sender` or no record). `results/rev3/summary.md` lists every row.
- **The consequence:** the human gets no thread line for that cancel; the closed card still carries the full no-penalty text (7.2). Dropping a notice because the buyer already messaged the commander three times in 100 ticks is the cap doing its job, but it is one of two cases (with the pair rule, below) where the "you are not penalised" sentence reaches the human on the card only. Whether this rule should bypass the pair cap is a question for the Lead (14, Q4); it is not a bug.
- **Withdrawn-offer threads** (new): 12 withdrawals, 9 with a thread, 3 dropped. The 3 are two events, both `pair-open`: the same buyer had an unanswered `contract-cancelled` opener to the commander 3 ticks earlier (default 9000, seen in two scripts) and 13 ticks earlier (ATLS 8000, lazy). That is the pair rule as documented (one unanswered opener per sender, receiver and trigger per window; a notice is never "answered" by the human, who answers a contract by command). Again the card carries the text.
- **Against rev 2's "10 of 77".** That figure came from a different matrix (peer arms included, escrow locked at the offer) and the hook did not record the reason then, so the 10 cannot be broken out after the fact. Rev 3's matrix is smaller (33 rows, one arm) and the reasons are recorded and all one rule.

**OER-10 follow-up (Lead ruling F-3), measured.** With the own-deal bypass, the ten cells that had a dropped own-deal notice or carry the flag-on pins (default 1847, 2718, 4096, 5000, 9000; ATLS 1847, 2718, 4000, 4096, 8000; all five scripts) were re-run on `0c0f829` + the OER-10 `fix.patch` (`results/oer10/parts/`). **Dropped refill-cancel threads: 0** (was 6), **dropped withdrawal threads: 0** (was 3); every refill-cancel and withdrawal message has the exact text. Economy, flag-off and flag-on (no hook) hashes are byte-identical to rev 3 in all 50 runs; only the flag-on + hook hashes of the 8 runs where a notice is now posted moved (section 9). The other 16 seeds were not re-run (they had no drop, and the bypass changes nothing where nothing was dropped).

### 10.8 Liveness and the rest

- 130 cells (script × seed × config) completed all 1,200 ticks with the hook and the commander commands.
- Hook-run economy equals no-hook-run economy in 130 of 130 pairs (the hook is projection-only).
- Request tab: an expired offer is gone from it (R1) and an answered offer never stays (H8: 1,635 of 1,635).
- Violations over all 130 cells: none (`violations: {}`), apart from the replay item in section 9.

## 11. Part 2: debt demand: ruling recorded, not specified

Debt demand is the **next slice**. It is not specced here and **was not started in rev 3** (the Lead said not to). **Ruling (Lead, 2026-11-27, recorded as given):** refusing a demand gives the **creditor grievance toward the debtor**, and **the creditor's faction will not offer the debtor contracts until the debt is paid**, both **through existing gates**. I did not trace which existing gates carry each effect in this rev; that belongs to the next slice's spec. Open for that spec, from rev 1 and unchanged: the trigger (the engine has no overdue concept), the event shape, the pay verb, and where the refusal answer is stored.

Background facts kept from rev 1 (`results/rev1/debt-census-*.json`, flag-off, 13 seeds × 1,200 ticks):


Census (`debt-census.ts`, flag-off, 13 seeds × 1,200 ticks, `results/rev1/debt-census-*.json`):

| | default | ATLS |
|---|---|---|
| `captivity-released` | 218 | 190 |
| ... of which left a debt | 139 | 106 |
| `debt-repaid` events | 2,026 | 1,322 |
| debts closed | 71 | 51 |
| debts open at t1,200 | 68 | 56 |
| debt created → first repayment (ticks) | p50 10, p90 74, max 383 (n = 108) | p50 9, p90 32, max 334 (n = 82) |
| debt created → closed | p50 202, p90 328, max 553 (n = 71) | p50 144, p90 301, max 533 (n = 51) |
| original value | p50 351.72, max 590.02 | p50 326.02, max 579.99 |
| **commander** released with debt | **16** | **16** |
| **commander** `debt-repaid` | **0** | **0** |
| debts whose creditor is the commander's faction | 53 | 36 |

So a demand would reach the commander about 1.2 times per seed per 1,200 ticks (16 / 13), and the commander is the debtor, not the creditor, in all of it.


### 11.1 Future slice: "ask for work" (recorded, not specified)

**Ruling (Lead, 2026-12-09, recorded as given): "ask for work" is a future slice.** Nothing about it is designed, measured or started here, and nothing in `fix.patch` anticipates it. What this document can say, from rev-3 data only:

- Offers to a human are **inbound only** and rare: 0.115 (default) and 0.199 (ATLS) per 100 ticks per seed for an attentive commander, about 1 % of the NPC offer rate (10.1). Peer ordering does not raise it (10.2). The only measured levers on volume are eligibility (own-port skip, rev 1) and a "first" rule that displaces NPCs; an ask would be a third, initiated by the human.
- Pieces it would be able to reuse as they stand: the eligibility rules of 3.1, `offerAutonomousSupply`, the accept and decline commands, `closeReason`, the escrow-at-acceptance re-check (5.2a), and the thread and card texts. Pieces it would need that do not exist: a verb for the ask, a rule for which buyer answers it and how, and what an unanswered ask looks like.
- Questions for its own spec, not answered here: whether an ask can be refused, whether it competes with the NPC walk, and how it interacts with the 180-tick cooldown.


## 12. Engineer test plan

Tests to write (all new, none change an existing expectation):

1. **Flag off is identical.** The six pins above; `npm test` unchanged (749 on `57ff3c2` + fix); `JSON.stringify(world)` has no `offerExpiresTick` or `closeReason` anywhere on a flag-off run to tick 1,200; `COMMAND_TYPES` deep-equals its `57ff3c2` value; `commandCapabilities()` flag-off `commandTypes` is that same list; the engine diff contains no `process.env`.
2. **Commands are flag-conditional.** `submitCommand(world, accept|decline)` without `options.humanContracts` returns `{ok: false, code: "contracts-not-enabled"}` with the message of 5.1, before `unknown-type`; with it, the codes of 5.1; `commandCapabilities(undefined, {humanContracts: true}).commandTypes` has exactly the two extra names; server route passes the flag; `--human-contracts` and `HUMAN_CONTRACTS=1` turn it on, default off.
3. **`humanCarrierCandidates`**, one test per clause of section 3.1 (docked, free, known buyer, no open pair contract, one open offer at a time, 180-tick cooldown after `declined`, `expired` and **`breached`** and **no cooldown after a withdrawal**, the two skips, the buyer-can-pay-now check); human considered only after the NPC walk finds nobody; `carrierBlocked` unchanged (a human is still blocked by it).
4. **Offer shape.** `offerExpiresTick === issuedTick + HUMAN_OFFER_WINDOW_TICKS`, and `HUMAN_OFFER_WINDOW_TICKS === CHECK_IN_TICKS` (pin test); **an offer holds `escrow === 0`, `escrowFromTreasury === 0`, `escrowFromPurse === 0` and its event has no `treasuryDrawn` or `purseDrawn`; no treasury or purse changes at the offer**; `resolveOfferedContracts` never scores a human carrier.
5. **Decline and expiry.** Nothing is held, so nothing is refunded: faction treasury and purse unchanged across a decline and across an expiry; **no `relationship-changed`**; status `declined` / `expired`; `closeReason` set; settled; cooldown applied.
6. **Escrow at acceptance (R3-1).** (a) Accept with a buyer that can pay: `escrow === price`, `escrowFromTreasury + escrowFromPurse === price`, the treasury/purse writes ride in `event.data` (replay equal). (b) Accept with a buyer whose treasury allowance is spent and purse below the price, and again with a faction treasury below the price: `contract-cancelled` with `reason` and `closeReason` `buyer-cannot-fund`, status `cancelled`, `settled`, `escrow === 0`; `player-command-failed` with the section-5.2a reason; treasury and purse unchanged; **no `relationship-changed`; no cooldown (the same buyer may offer again)**. (c) The hard gates `travel` and `purse` still reject before the escrow is tried.
7. **Accept and the allowance.** Deadline equals the NPC formula at the acceptance tick **plus `humanBuyAllowance`**; the allowance is 0 when the cargo is aboard or one purchase suffices; with a constructed port whose `maxQuantity` (thin shelf, small hold, or low purse) makes `need` need 3 purchases it returns 2; the score does not reject.
8. **Outcome parity.** A human-accepted contract fulfils, `no-longer-needed`-cancels and breaches through the same code as an NPC's (assert event types and the `relationship-changed` pair on breach; the refill cancel writes **no** relationship); a human refill cancel stores `closeReason: "no-longer-needed"`, an NPC's does not.
9. **Breach cooldown (ruling 5).** After a breach at tick t, the same buyer makes no offer to the human until t + 180, another buyer can.
10. **Replay.** Flag-on commanded run, 13 seeds, `replayWithSilentStarts` every 100 ticks, equal hash; decline, expiry, accept and withdrawal replay restore escrow state; `closeReason` survives replay from `event.data.contract`. **Do not gate on seed 5000 default accept-first until the `shortMorningStreak` item (section 9) is resolved; it fails in the shipped arm at t1,100.**
11. **Projection and states.** `uiState` cases and `closeNote` text for every row of 7.2 (exact strings, including `buyer-cannot-fund`); carrier card has `answerByTick`, `actionRequired` true while open and in window; mate card: `price`/`quantity`/`escrow`/`threadId`/`answerByTick`/`closeReason` all `null`; bystander: no card, no thread; bystander feed row has no price or window; the withdrawal feed sentence; ui-cards P2/P3 re-run on human contracts.
12. **Own-deal notices (OER-10).** `human-contracts/thread-hook.test.ts`: a refill cancel on an accepted human contract posts with the pair cap full, a withdrawal posts with an unanswered `contract-cancelled` opener in the window; an unaccepted contract's cancel is still dropped `cap-pair` and a lapse still `pair-open`. Carry these into `src/` when the hook lands there.
13. **Hook and read state.** Opener `origin.contractId`; request tab: in while `offered`, out on `accepted`/`declined`/`expired`/withdrawn; the expiry message is unread after a marker at the opener tick (`thread_reads`); the refill-cancel and withdrawal messages are from the buyer to the human with the exact texts and no digit; the pair rule closes on contract status; numbers in text ⊆ receiver's feed row.
14. **Acceptance run.** `measure.ts` on the Engineer's build reproduces 10.3 and 10.4 (arm last): same offers, same outcomes, same withdrawal count (12), flag-off pins unchanged. Run `npm run typecheck` (not run here: `tsc` is not on the box).

## 13. Non-goals

- No peer ordering (measured in rev 2, equal or worse); no `first` ordering.
- No escrow held at the offer (R3-1): an offer reserves nothing, and the failure rate in 10.4 is the accepted price of that.
- No counter-offer, price or quantity negotiation; `contract-amended` stays NPC-or-player-offer only.
- No NPC-initiated offer outside the existing shortage trigger; no new event that makes a human a buyer; **no "ask for work"** (11.1, a later slice).
- No reputation or credit system: v1 breach is the relationship hit plus the 180-tick same-buyer cooldown (ruling 5). A withdrawn offer is not a breach and starts no cooldown.
- No change to the refill-cancel rule, no protection for an accepted human contract (rev-2 ruling 3); no score or "would an NPC take this" hint shown to the human.
- No more than one human in the measured runs; no mobile commander measured (10.1 is a floor for a stationary player).
- No debt demand (section 11); no fix for the mate-feed leak here (ruling 6, queued with the cards slice).
- No UI beyond the card and thread fields named here.
- No tuning: no constant was chosen to improve a number. 180 is `CHECK_IN_TICKS`; the deadline is the NPC formula plus a derived allowance; the cooldown reuses 180.

## 14. Questions for the Lead

1. **Replay. Resolved by #209:** exact on `0c0f829` (section 9). Original question, for the record: The `shortMorningStreak` replay item (section 9) now fails in a shipped arm: default, seed 5000, accept-first, first at t1,100 (2 mismatching checks), one field, live 89 vs replay 90. In rev 2 it showed only in the no-escrow variant, which is what the shipped offer now is. It matches the documented signature in `replay-divergence.md` but I did not bisect it. Should the Engineer land the replay-side fix first, or ship with the item known?
2. **Accept-failure rate.** 12 of 129 accepts (9.3 %; 17.6 % for the attentive script) find the buyer unable to fund. The outcome for the human is the specified no-penalty withdrawal. Accept the rate, or hold the escrow at the offer again (rev 2: idle economy 849 → 799, below the floor)? The cause (the buyer's treasury allowance spent within the window) was not traced.
3. **Refill cancels.** 7 of 14 locked attentive accepts were refilled out from under the human. Realized loss was 0 (no sales in any run) and the held goods were worth 154.20 more than they cost at the port price. Is the no-penalty text enough, given this?
4. **Dropped notices. Ruled (F-3):** own-deal notices bypass the pair rule and caps; done in OER-10, 0 drops in the re-run.
5. **Volume.** Attentive 0.115 / 0.199 offers per 100 ticks per seed; peer does not help. Options left: accept it, widen eligibility (rev 1), a "first" rule (displaces NPCs), or the later "ask for work" slice (11.1). Which first, if any?
6. **Leak fix scope.** The treasury draw for a human contract now happens on the `contract-accepted` event; the queued mate-feed fix (ruling 6) should cover that event, which the harness does not check (section 8).
7. **Feed wording. Ruled (F-5):** clause dropped in OER-10.
8. **Typecheck** was not run (no `tsc` on the box); `npm test` 749 of 749 only.

## 15. Reproduce

```
git worktree add ../wt docs/human-contracts && cd ../wt
git apply docs/design/human-contracts/fix.patch             # the proposed change (9 files, escrow at acceptance)
node --experimental-strip-types docs/design/human-contracts/flag-conditional.ts   # ruling 7 check; run on main and on the fix tree
./docs/design/human-contracts/run.sh /tmp/out               # 26 jobs on 8 workers; nine jobs took about 90 s here
node --experimental-strip-types docs/design/human-contracts/noise.ts '{}'       # nine-nudge floor (also with the ATLS JSON); or copy results/rev3/noise-*.jsonl
node --experimental-strip-types docs/design/human-contracts/summarize.ts /tmp/out   # tables (copy noise-*.jsonl in first)
```

The rev-2 arms (peer, no-escrow, no-allowance) need `results/rev2/variants-rev2.patch` on a rev-2 tree and are not part of rev 3.

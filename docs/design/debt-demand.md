# Debt demand: a creditor asks to be paid (OER-11) — rev 3, follow-up: purse at tick start

**Follow-up (Lead ruling 1 on rev 3): the good-faith purse is the purse at the start of the tick the answer applies on.** It is not the purse at submit, and not the purse when the command runs. Every character's purse is copied at the very start of `runTick`, before the silent tick start (governor stipends) and before any pass of the tick, into module memory (`debtPurseAtTickStart`). That copy is never world state and never hashed; a replay re-runs the ticks and refills it. In the human verb `answer-debt-demand`, the amount is still bounded by `min(debt, current purse)` (what can be paid now), but good faith is judged against `min(debt, purse at tick start)` (`goodFaithPurse`). So income earned earlier in the same tick, such as a `work` command queued before the pay, does not count against the player. Nothing client-supplied goes into the command.

**NPC path: unchanged, and it does not need the snapshot.** An NPC debtor answers on the tick after the demand and pays `round(min(purse, debt), 2)` of its current purse, or refuses when that is 0. It is never classified short. A probe over 13 seeds × 1,200 ticks (default, ATLS, old default) found 7, 6 and 19 NPC answers, and in 0 of them did the purse at answer time differ from the tick-start purse. Judging an NPC against the tick-start purse could only hurt it: the daily collection runs earlier in the same tick (`collectCaptivityDebts`, before `resolveDebtDemands`) and can lower the purse, and an NPC that then pays all it has left would be marked short.

**Stacking on main `4baca93`.** #217 turned alliances, port transfer and lifecycle on by default and rewrote the CLI (`tick-options.ts`, `run-simulation.ts`, `run-dashboard.ts`, with `--no-*` and `--no-layers`). The CLI hunks of both `human-contracts/fix.patch` and the rev 3 `debt-demand/fix.patch` no longer apply there. `debt-demand/human-contracts-4baca93.fix.patch` is the human-contracts patch with only those three CLI files ported; every other file in it has the same changes as the original. On `4baca93`: apply `debt-demand/human-contracts-4baca93.fix.patch`, then this follow-up's `debt-demand/fix.patch`.


Status: **prototype, measured, rev 3.** Branch `docs/debt-demand`, merged with `main` `3419876` (which has #214 store window, #215 forecast freshness and #216, debt-demand rev 2). Behind a default-off `TickOptions.debtDemand` flag. The prototype is [`debt-demand/fix.patch`](debt-demand/fix.patch) (13 files, +602 −15, `src/` and `tests/` only). It **stacks on** [`human-contracts/fix.patch`](human-contracts/fix.patch): apply that one first. Nothing is committed to `src/`. All runs are offline, with no AI calls, at $0.

Rev 1 was #213 and rev 2 was #216. This revision implements the Lead's seven rulings on rev 2 (§0). The only edit outside `fix.patch` and the debt-demand harness is one line of the human-contracts thread hook (`docs/design/human-contracts/thread-hook.ts`, §6.3). File and line references are to `3419876` with both patches applied.

## 0. Lead rulings

### 0.1 Rulings on rev 2 (this revision)

| # | ruling | where |
|---|---|---|
| 1 | **No new gate.** For NPCs the block matters only at the margin, and the grievance still lands. (Noted in the doc.) | §1, §8.4 |
| 5 | **One good-faith rule for both sides.** A payment is a good-faith answer only if it is at least `min(debt, purse at answer time)`. NPCs already do this. If a human pays less, the money is still applied to the debt, but the answer counts as a refusal (grievance and block). This closes the "pay a cent, reset the clock" exploit. The verb's amount must be more than 0 and at most `min(debt, purse)`. (It replaces the rev 2 floor question.) | §4.5, §5, §8.1 |
| 2 | Changed by 5: the **daily collection still reduces the debt but does not answer a demand.** Only an answer, or a full payoff by any route, closes an open demand. | §4.5, §4.8 |
| 3 | **Only a full payment lifts a block.** | §4.8 |
| 4 | **Mark debt threads with `debtId`, and make the human-contracts pair lookup skip marked threads.** Check that the 13 cross-posts drop to 0. | §6.3, §8.6 |
| 6 | **Keep `latepay`.** | §8 |
| 7 | **No cap on repeat demands.** | §4.2, §8.1 |

### 0.2 Rulings on rev 1 (kept, as in rev 2)

Ruling 1 (cannot pay in full is not a refusal: a part payment is good faith; an NPC pays `min(purse, debt)` and refuses only with an empty purse; no reserve constant), 2 (who the block hits, §8.4), 3 (a human lapse is a refusal and writes the grievance), 4 (a refused debt can be paid later through the verb), 5 (a lapsed demand leaves the request tab and stays unread), 6 (demand threads skip the pair rule and the caps; one thread per debt), 7 (keep the pooled 120), and the CLI flag wired like human contracts. Rev 3 refines the good-faith test and the lift rule of the first two (§4).

## 1. Summary

- **Rule.** A creditor NPC demands repayment of a debt that has had no payment for `DEBT_SILENCE_TICKS = 120` ticks. The debtor answers in one of three ways:
  - **Good faith:** pay at least `min(debt, purse)` at answer time. In full, the row closes. Short of full, the rest stays owed, the demand closes, no grievance and no block, and the silence clock restarts.
  - **Refuse** (pay nothing), or let a human demand **lapse**: one grievance (the contract-defeat delta, +0.035) and a block on the creditor faction's contracts until the debt is paid **in full**.
  - **A human pays less than `min(debt, purse)`** (rev 3): the money is applied, but the answer is a refusal, with the grievance and the block.
- **Counts under the rev 3 rules** (13 seeds × 1,200 ticks, default and ATLS; §8.1):

| | standard scripts (idle, refuse, payer, repent; 8 cells) | all scripts (+ `latepay`, `centpay`; 12 cells) |
|---|---|---|
| refusals = grievance writes | **156 = 156** | **222 = 222** |
| good-faith part payments | **30** (all NPC) | **100** (52 NPC, 48 human) |
| human under-min payments counted as refusals | **0** | **25** (all `centpay`) |
| repeat demands | **7** | **40** |

  - The standard scripts did not change from rev 2: no standard script pays a cent or lets the collection answer a demand. NPC answers are 108 (30 part payments, 78 refusals, every refusal with an empty purse).
  - `centpay` (new, an extra script that answers every demand with 0.01) shows the closed exploit. All 25 human demands it answered (13 default, 12 ATLS) were refusals: the cent was applied to the debt (0.01 each), and each wrote a grievance and a block.
  - `latepay` (kept) has 48 human good-faith part payments, 5 full payments, and 30 repeat demands (no cap, ruling 7).
- **Cross-posts: 13 → 0.** Rev 2 saw 13 contract notices land in a debt thread (10 cells). With the human-contracts pair lookup skipping debt-marked threads, there are **0 in all 12 cells**. A control test fails without the skip.
- **No new gate (ruling 1; §8.4).** The block stopped **0 NPC-walk offers** in all 12 cells and **12 human offers** (1 default `repent`, 5 ATLS `repent`, 6 ATLS `centpay`). For NPCs the block matters only at the margin (flag-off: 1 of 1,865 offers in default and 0 of 1,893 in ATLS went to a carrier owing the buyer's faction), and **the grievance still lands**: every one of the 119 NPC refusals wrote one.
- **Checks.**
  - 0 property violations in 12 cells.
  - Grievance writes equal refusals in all 12 cells.
  - Replay is exact at 3,744 checks.
  - No permanent deadlock (§8.6).
  - Flag-off pins unchanged (6 of 6 on the patched tree). **#214 and #215 did not move the flag-off pins on main:** main alone at `3419876` equals the `9da4346` values on all 26 (13 seeds × 2 configs; §9). Human-contracts-on pins match OER-10 on 10 of 10.
  - `npm test` 784/784 on `3419876` + both patches (774 on main alone, +1 human-contracts, +9 debt-demand).
- **Economy.** The four standard scripts are numerically identical to rev 2 (the rev 3 rules change nothing for them). The new differences are in `latepay` and `centpay`, where the human is a working player (§8.5).
- **Recommendation.** Ship behind the flag as specified. Q1 (when "purse at answer time" is read) is the one thing the Engineer needs settled before starting.

## 1.1 Replay check

On `0c0f829` with the OER-10 patch, replay was exact at t1,100 and t1,200 (rev 1 §1.1). This revision's matrix adds **3,744** checks (13 seeds × 12 checks × 2 arms × 12 cells, `replayWithSilentStarts`), all exact, including the short-payment path (`centpay`).

## 2. What exists today (main `3419876`)

- **Debts:**
  - `DebtObligation {id, creditorFactionId, originalValue, remainingValue, incurredTick, reason: "prisoner-release"}` lives on `character.debts`. It is created at captivity release.
  - `collectCaptivityDebts` (`engine.ts`) runs once per world day (`tick % 6 === 0`). It pays `min(purse, remaining, workGross)` toward the oldest debt as a `debt-repaid` event.
  - `state.ts` (`debt-repaid`) removes a row when `closed`.
- **No overdue concept, no demand, no pay verb.** A human debtor with an empty purse never pays: in the census, 16 human debts per config received 0 payments.
- **Contract gates:**
  - `offerAutonomousSupply` walks NPC carriers in id order (`openSupplyContract`, walk skip, own-port skip, `assessSupplyContract`). The first acceptable carrier takes the offer.
  - Under HUMAN_CONTRACTS, `pickHumanCarrier` picks over `humanCarrierCandidates` when the walk finds no NPC.
  - `carrierBlocked` allows any autonomous character in the world. `assessSupplyContract` reads only `carrier.relationships[buyerId]`, travel, purse and score. **No gate reads a creditor's grievance toward the carrier, or any debt.**
- **Relationship write on a contract outcome:** `contractRelationship(from, toId, tick, victory)`. DEFEAT = trust −0.025, respect −0.008, fear +0.018, **grievance +0.035**, obligation +0.015.

## 3. The threshold (ruling 7: keep the pooled 120)

`DEBT_SILENCE_TICKS = 120`, derived and not tuned. Census: [`debt-demand/census.ts`](debt-demand/census.ts), flag-off, 13 seeds × 1,200 ticks, default and ATLS (`results/census/`). Pooled n = 121 debts that were later repaid in full: longest silence p50 18, p90 102, **p95 120**, p99 218, max 334; 7 of 121 are ≥ 120. A debt that is eventually repaid in full goes that long without a payment 1 time in 20. The census was flag-off and is not re-run: flag-off pins on `3419876` equal those of `9da4346` (§9), so the world it measured is unchanged.

| measure | default | ATLS |
|---|---|---|
| debts (all have a faction creditor) | 139 | 106 |
| human debts / ever paid | 16 / 0 | 16 / 0 |
| NPC debts / never paid | 123 / 15 | 90 / 8 |
| closed by t1,200 | 71 | 50 |
| longest silence of a debt later closed, p50 / p90 / p95 / max | 24 / 102 / 121 / 218 | 18 / 102 / 114 / 334 |
| offers to a carrier who owes the buyer's faction | 1 of 1,865 | 0 of 1,893 |

Every payment (the daily collection, the verb, an NPC's answer) restarts the clock. After a good-faith part payment closes a demand, the row can be demanded again after another 120 silent ticks. There is **no cap on repeat demands** (ruling 7). In the standard scripts it is rare (7 repeat demands over 8 cells); `latepay`, which pays part every time, has 30 (§8.1).

## 4. Rules

1. **Flag.** `TickOptions.debtDemand` (default `false`, `DEBT_DEMAND_DEFAULT`). With it off, no new event, no new field and no new command exists, and the pins are byte-identical (§9).
2. **Who can be demanded.** Any living, uncaptured character holding a debt row with a faction creditor that still exists, `remainingValue > 0`, no demand on the row, and `tick − (lastPaidTick ?? incurredTick) ≥ DEBT_SILENCE_TICKS`. Rows are walked in character-id order, every tick, after `collectCaptivityDebts`. A refused row is never demanded again. **No cap on repeat demands** (ruling 7): a row whose demand was closed by a good-faith part payment is demanded again after another 120 silent ticks.
3. **Who demands.** The creditor faction's **representative**: the living, uncaptured, non-human owner of the faction's lowest-id port (`factionRepresentative`). If there is none, or it is the debtor, no demand is made and the row is re-checked each tick.
4. **One open demand per row.** The demand is stored on the row. A refusal stays on the row until the row closes. A demand closed by a good-faith part payment leaves no mark.
5. **Answers: one good-faith rule for both sides (ruling 5).** The **good-faith amount** is `min(debt, purse)` at answer time, rounded to 2 decimals (`answerCeiling`). **Follow-up ruling 1:** for a human answer, "purse at answer time" is the debtor's purse **at the start of the tick** the command applies on (§0, follow-up). NPCs keep their current purse, which they pay in full. A payment answers the demand in good faith only if it is at least that amount.
   - **Pay in full** (the purse covers the debt). `debt-repaid` with `closed: true`, `demandAnswer: "paid"`. The row is removed.
   - **Good-faith part payment** (the purse is below the debt, and the whole purse is paid). `debt-repaid` with `closed: false`, `demandAnswer: "part"`. `state.ts` deletes the open demand; `lastPaidTick = tick`; the rest stays owed. **No grievance, no block.**
   - **Short payment (human only).** Any amount above 0 but below the good-faith amount. `debt-repaid` with `demandAnswer: "short"` (the money is applied to the debt and `lastPaidTick` moves), immediately followed by `debt-demand-refused` with `refusal: "short"` and the grievance. The block applies. This is the "pay a cent, reset the clock" case, and it is a refusal.
   - **Refuse.** Pay nothing: `debt-demand-refused` with `refusal: "refused"`.
   - **NPC debtor.** It answers on the tick after the demand and pays `round(min(purse, remaining), 2)` if that is above 0, so it always meets the rule. **It refuses only when its purse is 0.** A captive NPC answers once released.
   - **Human debtor.** The verb `answer-debt-demand {debtId, answer: "pay" | "refuse", amount?}`. `pay` requires `amount`: **more than 0 and at most `min(debt, purse)`** (the purse read when the command runs, Q1). It must be sent before `answerByTick = issuedTick + 180` (`HUMAN_OFFER_WINDOW_TICKS`). **An unanswered demand lapses at `answerByTick` and counts as a refusal** (`refusal: "lapsed"`).
   - **The daily collection is not an answer (ruling 2).** It still reduces the debt and moves `lastPaidTick`, but an open demand stays open (and a human's window keeps running) unless the collection pays the row off in full, which closes the row.
6. **Refusal, short payment, and lapse.** Two events: `debt-demand-refused {debtId, debtorId, creditorFactionId, debtorMoney, demand}` (actor = debtor, target = creditor faction) and one `relationship-changed` (actor = the demander, target = the debtor, `trigger: "debt-demand-refused"`) whose relationship is `contractRelationship(demander, debtor, tick, false)`: grievance +0.035. If the demander has died, no grievance is written (0 cases measured).
7. **Block (existing gates; no new gate, ruling 1).** `debtBlocked(carrier, buyerFactionId)` is true when the carrier holds a row to that creditor faction with `remainingValue > 0` and a `refused` demand. It is checked in exactly two places, each after every other gate: the NPC walk in `offerAutonomousSupply` (just before `chosen = carrier`), and `pickHumanCarrier` (just before it returns the human).
8. **Lift (rulings 3 and 4).** **Only a full payment lifts a block**, by any route: the pay verb on the refused row, or the daily collection paying the row off. The closed row is removed, so nothing else is needed. A **part** payment on a refused row (by the verb or the collection) reduces the debt, moves `lastPaidTick`, writes no second grievance, and **does not lift** the block. The verb accepts `pay` on a refused row, never `refuse`, and judges it by amount only (more than 0, at most `min(debt, purse)`); there is no good-faith test on a refused row, because there is no demand left to answer.
9. **No amounts in public text.** Feed lines and thread texts name the parties, never the figure.

## 5. Data shape, verb, CLI

```ts
// types.ts — optional, written only when the flag is on.
interface DebtObligation { /* existing fields unchanged */ lastPaidTick?: number; demand?: DebtDemand }
interface DebtDemand {
  demanderId: string; issuedTick: number;
  answerByTick: number;                   // human: issued + 180; NPC: issued + 1
  status: "open" | "refused";             // paid rows are removed; a good-faith part payment deletes an open demand
  refusedTick?: number;
  refusal?: "refused" | "lapsed" | "short";   // rev 3: "short" = a human paid below min(debt, purse)
}
// PlayerCommand / CommandRequest
{ type: "answer-debt-demand"; debtId: string; answer: "pay" | "refuse"; amount?: number /* pay only, required: > 0, <= min(debt, purse) */ }
// engine.ts (exported): answerCeiling(row, money) = round(min(row.remainingValue, money), 2)
```

| Event | actor → target | data | `state.ts` |
|---|---|---|---|
| `debt-demanded` | demander → debtor | `debtId, debtorId, creditorFactionId, demand` | sets `row.demand` |
| `debt-demand-refused` | debtor → creditor faction | `debtId, debtorId, creditorFactionId, debtorMoney, demand` (refused; `refusal` is `refused`, `lapsed` or `short`), `commandId?` | sets `row.demand` |
| `relationship-changed` | demander → debtor | `characterId, trigger: "debt-demand-refused", relationship` | existing case |
| `debt-repaid` (existing) | debtor → creditor faction | flag-on adds `paid, remainingValue, closed, lastPaidTick`, `demandStatus` / `demanderId` when the row has a demand, `demandAnswer: "paid" \| "part" \| "short"` **only when the payment answers an open demand**, and `commandId` for the verb | existing case; also sets `lastPaidTick`, and **deletes an open demand only when `demandAnswer === "part"`** |

- **Rejection codes** of the verb: `debt-demands-not-enabled`, `unknown-debt`, `invalid-answer`, `demand-expired`, `demand-not-open`, `demand-already-queued`, `invalid-amount` (missing, not a number, or 0 after rounding), `amount-too-large` (above the debt), `insufficient-money` (above the purse). `amount-too-small` from rev 2 is gone. If the purse shrinks between submit and the tick the command runs, it resolves as `player-command-failed` and the demand stays open.
- `player-command-resolved` outcome: `debt-paid`, `debt-part-paid`, `debt-short-paid` (a refusal), `debt-demand-refused`.
- `commandCapabilities` lists the verb only when the flag is on.
- **CLI (rev 2).** `src/cli/debt-demand-flag.ts` is used by `tick-options.ts`, `run-simulation.ts` and `run-dashboard.ts`, in the same places `human-contracts-flag.ts` is. Unchanged in rev 3.

## 6. Cards and threads

### 6.1 Debt card (ui-cards-v1 `DebtCard`)

| field | rule |
|---|---|
| `status` | `"open"` with no demand; `"demanded"` while `demand.status === "open"`; `"refused"` after a refusal, a short payment or a lapse. Paid rows have no card. |
| `actionRequired` | **true** for the debtor while the demand is open and `tick < answerByTick`. |
| `observedTick` | `demand.issuedTick` while demanded, `demand.refusedTick` once refused, else `incurredTick`. |
| `detail` (added) | `demandAnswerByTick`, `refusal` (`"refused"` / `"lapsed"` / `"short"` / null), `blocksContracts: boolean` (= refused and remaining > 0), **`goodFaithAmount`** (= `min(debt, purse)`, shown while the demand is open). |
| `parties` | as today, plus the demander as a `character` party when there is a demand. |
| pay control | An amount field, above 0 and at most `min(debt, purse)`. A one-tap "pay all I can" sets the maximum, which is also the good-faith amount. Below it, the control warns "Paying less than this counts as a refusal." On a refused row the control reads "Pay to lift the block"; only the full debt lifts it. |

### 6.2 Feed

- `debt-demanded`: "{demander} demanded that {debtor} repay a debt to {faction}."
- `debt-demand-refused`: "{debtor} refused to repay a debt to {faction}." For a lapse: "{debtor} let a demand to repay a debt to {faction} lapse unanswered." **For a short payment (rev 3):** "{debtor} paid less than they could toward a debt to {faction}, which counts as a refusal."
- A payment is a `debt-repaid` and reads as today (no figure). 0 of 552 checked feed rows have a digit.
- Payload visibility (`visibility.ts`): the debtor and members of the creditor faction. Everyone else sees the sentence with `data` withheld.

### 6.3 NPC threads (rev 2 rulings 5 and 6; rev 3 ruling 4)

Reference rule: [`debt-demand/debt-hook.ts`](debt-demand/debt-hook.ts) (harness only; `openDebtThreads(world, events, drops, opened)`). It runs after the human-contracts hook.

- **No pair rule and no rate caps** for the demand opener and for every notice on the human's own debt. Feed-visible and sender-known still apply.
- **One thread per debt.** A thread is found by the debt id on its openers, never by the pair, and carries an optional **`debtId` mark** on the thread (confirmed, ruling 4) and on each message's `origin`. Two debts to one faction give two threads.
- **The human-contracts pair lookup skips marked threads (rev 3).** In `human-contracts/thread-hook.ts` the lookup of the pair's direct thread is now `t.kind === "direct" && !t.debtId && …` (one line; the file is docs-only). A contract notice from the same representative therefore opens or joins the pair's own thread and never lands in a debt thread. **Cross-posts: 13 in rev 2 (10 cells) → 0 in rev 3 (12 cells).** `debt-hook.test.ts` has a control: the same notice lands in the debt thread when the skip is removed.
- **Request tab.** A demand opener leaves `request` once its demand is no longer open: paid, answered with a good-faith part payment, refused (including a short payment), or **lapsed**. The lapse notice posts in the same thread and **stays unread**, like an offer lapse. A collection payment does not close it.

| trigger | template / text (no numbers) | notes |
|---|---|---|
| `debt-demanded` on a human | `debt.demand`: "{faction} has had nothing from you on your debt for a long while. Pay the debt, or all you can toward it, or refuse. Paying less than that counts as a refusal." | `awaitsReply` yes |
| refusal | `debt.refused`: "Then {faction} will offer you no contracts until the debt is paid." | notice, bypass |
| short payment (rev 3) | `debt.short`: "You paid, but less than you could. {faction} counts that as a refusal and will offer you no contracts until the debt is paid." | notice, bypass |
| lapse | `debt.lapsed`: "You did not answer. {faction} will offer you no contracts until the debt is paid." | notice, bypass, unread |
| full payment of an open demand | `debt.paid`: "Paid in full. We are square." | notice, bypass |
| full payment of a refused row | `debt.block-lifted`: "Your debt is paid. {faction} will deal with you again." | notice, bypass |
| good-faith part payment | no notice | the player's own action; the demand closes |

- Engineer notes: `ui-cards-v1/cards.ts` (a character card's "open thread" link finds the first direct thread of the pair) and the superseded `npc-threads/hook.ts` have the same pair lookup. They should skip marked threads too; they are not edited here (Q3).
- Measured (§8.6): all 25 lapse threads left the request tab and stayed unread; the peak of open demand threads in the request tab was 4 (ATLS idle, one seed); 6 notices in 3 cells were dropped as `sender-unknown` (the demander is not a known contact; 3 in ATLS `repent`, 1 in ATLS `latepay`, 2 in ATLS `centpay`). 0 thread texts contain a digit.

## 7. Failure cases

| case | behaviour |
|---|---|
| Debtor cannot pay in full | **Not a refusal.** NPC: pays its whole purse; the rest stays owed. Human: pays the whole purse (`min(debt, purse)`) and the demand closes in good faith. Paying less than the whole purse is a refusal (rev 3). An empty purse leaves only refuse or lapse. |
| Human pays a token amount | Applied to the debt, and **counts as a refusal** with the grievance and block (`centpay`: 25 of 25). The clock-reset exploit is closed. |
| Human never acts (idle) | The demand lapses, then refusal, grievance and block follow. The block stays until the run ends because an idle human never earns (§8.3). |
| Human refused, then earns | Pays later through the verb on the refused row; a full payment lifts the block (13 of 13 default, 11 of 12 ATLS in `repent`; the last is censored). |
| Part payment on a refused row | Accepted, the debt shrinks, no second grievance, **the block stays** until the debt is cleared in full. |
| The daily collection pays on an open demand | The debt falls and the clock moves; the demand **stays open** (ruling 2). If it empties the purse, the good-faith amount the human can still pay shrinks with it. |
| Daily collection pays a refused row off | The row closes and the block lifts (36 of the 60 lifts in the matrix; the other 24 were the verb in `repent`; per cell in §8.3). |
| Debtor captured with an open demand | A captive NPC answers after release. A captive human cannot submit (`character-captive`); the demand lapses at `answerByTick`. |
| Creditor faction gone | No demand, no answer. The row is ignored. |
| No representative / representative is the debtor | No demand; re-checked each tick. |
| Demander dies before a refusal | The refusal and the block apply, no grievance is written. 0 cases measured. |
| Two debts to one faction | Two demands, two threads, one block on one faction. |
| Permanent block | The block removes only the creditor faction's offers. Other income is untouched. §8.4 shows it stopped 0 NPC offers; §8.6 shows every blocked human who earned lifted it. |

## 8. Measurement

Harness: [`debt-demand/measure.ts`](debt-demand/measure.ts), run by [`run.sh`](debt-demand/run.sh) on `3419876` with both patches applied: 13 seeds × 1,200 ticks, default and ATLS (`alliances, portTransfer, lifecycle, secessionAftermath`), offline, 8 workers, about 4 minutes. Three arms per seed: **base** (flag-off), **hc** (`humanContracts` on, `debtDemand` off), **dd** (both on). The commander never answers contract offers. Scripts:

- `idle`: never answers a demand and never works.
- `refuse`: answers every demand "refuse".
- `payer`: works every tick while docked and pays `min(debt, purse)` on every demand once the purse is at least `min(1, debt)`.
- `repent`: refuses; once a debt is refused, works until the purse covers it, then pays it in full through the verb.
- `latepay` (an extra, **kept** by ruling 6): works only while a demand is open and pays `min(debt, purse)`. It exercises good-faith part payments and repeat demands.
- `centpay` (a new extra): as `latepay`, but pays 0.01 on every demand. It exercises the short-payment path, its replay, and the closed exploit.

Raw rows: `results/v3/{default,atls}.jsonl` (+ `parts/`); summary: `results/v3/summary.json` (`summarize.ts`). Counts below are over 13 seeds.

### 8.1 Demands, answers, grievance

| cell (13 seeds) | demands (human) | NPC: part / refused | human: paid / part (good faith) / short (refusal) / refused / lapsed | refusals = grievance writes | repeat demands |
|---|---|---|---|---|---|
| default idle | 32 (13) | 4 / 15 | 0 / 0 / 0 / 0 / 12 | 27 = 27 | 2 |
| default refuse | 32 (13) | 4 / 15 | 0 / 0 / 0 / 13 / 0 | 28 = 28 | 2 |
| default payer | 11 (0) | 7 / 4 | 0 / 0 / 0 / 0 / 0 | 4 = 4 | 1 |
| default repent | 37 (13) | 6 / 18 | 0 / 0 / 0 / 13 / 0 | 31 = 31 | 1 |
| default latepay | 52 (27) | 8 / 17 | 2 / 25 / 0 / 0 / 0 | 17 = 17 | 16 |
| default centpay | 40 (13) | 10 / 17 | 0 / 0 / 13 / 0 / 0 | 30 = 30 | 2 |
| ATLS idle | 21 (15) | 1 / 5 | 0 / 0 / 0 / 0 / 13 | 18 = 18 | 0 |
| ATLS refuse | 21 (15) | 1 / 5 | 0 / 0 / 0 / 15 / 0 | 20 = 20 | 0 |
| ATLS payer | 11 (0) | 2 / 9 | 0 / 0 / 0 / 0 / 0 | 9 = 9 | 1 |
| ATLS repent | 24 (12) | 5 / 7 | 0 / 0 / 0 / 12 / 0 | 19 = 19 | 0 |
| ATLS latepay | 32 (26) | 2 / 4 | 3 / 23 / 0 / 0 / 0 | 4 = 4 | 14 |
| ATLS centpay | 17 (12) | 2 / 3 | 0 / 0 / 12 / 0 / 0 | 15 = 15 | 1 |

- **Standard scripts, 8 cells:** 189 demands; **refusals 156 = grievance writes 156**; **good-faith part payments 30** (all NPC); human under-min payments 0; **7 repeat demands**. NPC answers 108 = 30 part payments + 78 refusals; human answers 53 refused (scripted) + 25 lapsed. These equal rev 2: none of the four standard scripts pays an odd amount or depends on the collection answering a demand.
- **All 12 cells:** 330 demands (159 to the commander); **refusals 222 = grievance writes 222** (119 NPC, 103 human: 53 refused + 25 lapsed + 25 short); **good-faith part payments 100** (52 NPC, 48 human); **human under-min payments counted as refusals 25**; **repeat demands 40** (7 standard, 30 `latepay`, 3 `centpay`).
- **`centpay`: every human demand it answered was a refusal** (13 default, 12 ATLS). Each payment was 0.01, applied to the debt; each wrote the grievance (`relationship-changed`) and the block; and the purse was almost untouched: after the cent it was 14.38 to 20.25 (median 16.71) across the 25 payments (`shortPays.moneyAfter` in the result rows). Those humans could have paid 14 to 20 coins in good faith, and the rule says so.
- **`latepay`: 48 human good-faith part payments and 5 full payments**, 0 short. Rev 2 counted 43 there (24 + 19). The difference comes from ruling 2: the collection no longer answers a demand, so the runs diverge from the first collection payment on an open demand.
- **No purse race in the measured scripts.** `payer`, `repent` and `latepay` pay `min(debt, purse)` read at submit and the harness submits before the tick runs: they produced 0 short payments, so no good-faith payment was turned into a refusal by a purse change (Q1 explains when one could be).
- **Every NPC refusal came with an empty purse** (0 with money; `npc-refused-with-purse` is a property check). **Every part payment (NPC or human) emptied the purse** (`*-part-pay-left-purse`, 0 violations).
- Remaining value at demand, p50 / max: default idle 229.94 / 471.57.
- Grievance after the write, p50 0.035 (one DEFEAT delta) in every cell.
- The `payer` commander is never demanded as a human (it works from t0 and the collection pays within 120 silent ticks). Its NPC debtors are.
- Debts eligible but undemanded at the end (default idle): debtor captive 2, debtor dead 2, no representative 1.

### 8.2 Refusals across revisions (8 standard cells)

| | rev 1 | rev 2 | rev 3 |
|---|---|---|---|
| NPC answers that paid anything | 0 of 98 | 30 of 108 | **30 of 108** |
| NPC refusals | 98 | 78 | **78** (all with an empty purse) |
| human refusals + lapses | 75 | 78 | **78** (53 + 25) |
| human under-min payments counted as refusals | — | — | **0** (25 in `centpay`) |
| refusals = grievance writes | 173 = 173 | 156 = 156 | **156 = 156** |
| good-faith part payments | — | 30 | **30** |
| repeat demands | — | 7 | **7** |

### 8.3 Blocks applied and lifted

| cell | refusals (NPC / human) | lifted by t1,200 (NPC / human) | lifted by (collection / verb) | human time to lift p50 / max | still blocked at end | refused < 120 ticks before end | no payment since (silent) |
|---|---|---|---|---|---|---|---|
| default idle | 27 (15 / 12) | 3 (3 / 0) | 3 / 0 | — | 24 | 7 | 10 |
| default refuse | 28 (15 / 13) | 3 (3 / 0) | 3 / 0 | — | 25 | 4 | 14 |
| default payer | 4 (4 / 0) | 0 (0 / 0) | 0 / 0 | — | 4 | 0 | 0 |
| default repent | 31 (18 / 13) | 17 (4 / 13) | 4 / 13 | 7 / 14 | 14 | 6 | 0 |
| default latepay | 17 (17 / 0) | 4 (4 / 0) | 4 / 0 | — | 13 | 4 | 1 |
| default centpay | 30 (17 / 13) | 8 (5 / 3) | 8 / 0 | 7 / 280 | 22 | 6 | 1 |
| ATLS idle | 18 (5 / 13) | 1 (1 / 0) | 1 / 0 | — | 17 | 9 | 7 |
| ATLS refuse | 20 (5 / 15) | 1 (1 / 0) | 1 / 0 | — | 19 | 4 | 14 |
| ATLS payer | 9 (9 / 0) | 3 (3 / 0) | 3 / 0 | — | 6 | 1 | 0 |
| ATLS repent | 19 (7 / 12) | 14 (3 / 11) | 3 / 11 | 6 / 14 | 5 | 3 | 0 |
| ATLS latepay | 4 (4 / 0) | 2 (2 / 0) | 2 / 0 | — | 2 | 1 | 0 |
| ATLS centpay | 15 (3 / 12) | 4 (1 / 3) | 4 / 0 | 4 / 120 | 11 | 1 | 0 |

- **Only a full payment lifts.** `repent` lifted 13 of 13 (default) and 11 of 12 (ATLS; the other was refused at t1,197) through the verb, p50 7 and 6 ticks after the refusal, max 14 for both.
- **`centpay` blocks lift only by the collection** (3 of 13 default human blocks, 3 of 12 ATLS), because the commander stops working after the refusal and the collection pays only until the purse empties. p50 7 and 4 ticks, max 280 and 120. The other 10 (default) and 9 (ATLS) were still blocked at the end.
- **Human blocks do not lift when the human does nothing** (idle, refuse): 0 of 25 + 28. No payment, no lift.
- **NPC blocks lift by the collection**, slowly: a refused NPC row is large and the collection pays at most one day's `workGross`. Many are censored (refused within 120 ticks of the end).
- A "silent" block is one refused at least 120 ticks before the end with no payment on any debt since. 10 and 14 (default idle, refuse) and 7 and 14 (ATLS) are human commanders who never earn, plus the one NPC `character-11` (seed 2000; purse 0, no income; also 1 in default `latepay` and 1 in `centpay`, the same character).

### 8.4 Who does the block hit? (rev 1 ruling 2; rev 3 ruling 1: no new gate)

**Question.** After ruling 1, NPCs pay and refuse only with an empty purse. Does the block hit mostly the player because of the rules, or because of how the gates are built? Is there any evidence that the existing gates can block an NPC debtor at all?

**Probe.** Counters only (`debtDemandProbe`, never world state). Every NPC-walk step that meets a candidate in a pool is counted by the gate that stops it. The probe `chosen` is counted before the block, and `stop:BLOCK` counts only offers the block alone stopped.

**Evidence 1: offers stopped by the block (all dd runs, 12 cells).** NPC walk **0**. Human-carrier pick **12** (1 default `repent`, 5 ATLS `repent`, 6 ATLS `centpay`). Zero for every other script, because an idle or refusing commander has an empty purse and the human pick's purse gate stops it first.

**Evidence 2: flag-off ceiling.** In 13 seeds × 1,200 ticks flag-off (`results/v3/incidence-owes-*.json`, re-run on `3419876`, byte-identical to rev 2), offers to a carrier who owes the buyer's faction: **1 of 1,865 (default)** and **0 of 1,893 (ATLS)**. No debt-keyed block can stop more NPC offers than this. It does not depend on whether NPCs pay or refuse.

**Evidence 3: funnel for NPC debtors, flag-off** (each walk step that meets a candidate who owes the buyer's faction; mode `owes`):

| | in pool | reached | stopped: own-port | walk-skip | gate-score | gate-purse | chosen |
|---|---|---|---|---|---|---|---|
| default, NPC debtors | 6,544 | 6,355 | 4,058 (63.9%) | 1,274 (20.0%) | 974 (15.3%) | 48 (0.8%) | **1** |
| ATLS, NPC debtors | 3,777 | 3,575 | 2,295 (64.2%) | 669 (18.7%) | 583 (16.3%) | 28 (0.8%) | **0** |
| default, every carrier | 322,989 | 299,974 | 183,402 (61.1%) | 72,084 (24.0%) | 42,037 (14.0%) | 260 (0.09%) | 1,865 (0.62%) |
| ATLS, every carrier | 317,792 | 292,434 | 164,632 (56.3%) | 69,697 (23.8%) | 55,580 (19.0%) | 196 (0.07%) | 1,893 (0.65%) |

The rows do not sum to 100% because the walk also skips carriers with an open contract to the buyer (326 in default, 436 in ATLS, all carriers). Gate order in `assessSupplyContract` is travel, purse (only when there is a shortfall), score.

**Evidence 4: funnel for refused NPC debtors, flag-on** (default idle; `results/v3/summary.json`, identical to rev 2): 986 in the pool, 976 reached, **699 stopped at own-port, 238 at walk-skip (96.0%)**, 38 at gate-score, 1 at gate-purse, **0 chosen, 0 reached the block**. ATLS idle: 261 / 256 / 180 + 76 (100%) / 0 / 0 / 0 chosen, 0 block. `repent`: 1,046 / 1,042 / 775 + 228 (96.3%), 38 score, 1 purse, 0 block (default); 495 / 484 / 352 + 88 (90.9%), 42 score, 2 purse, 0 block (ATLS).

**Reading.**

1. **The existing gates already block almost every NPC debtor, so a debt-keyed block has nothing left to bind.** The walk takes the first acceptable carrier in id order from about 26 candidates. The logistics gates (own-port and walk-skip, which read provisions and location, never money or debts) stop 85.2% of all encounters (default) and 83.9% of the encounters with a debtor. Of the encounters with a **refused** NPC debtor, they stop 96.0% (default idle) and 100% (ATLS idle); 96.3% and 90.9% in `repent`. The rest fall at the money gates (score, purse) and **none reaches the block** (`stop:BLOCK` is 0 in every cell). So the answer to "can the existing gates block an NPC debtor at all" is yes, and they do it for 99.98% of the encounters: 1 chosen of 6,355 (default) and 0 of 3,575 (ATLS).
2. **Debtors lose at the purse gate, which is the one existing gate that reads something a debt changes.** The share stopped by logistics and score is close to everyone's (default score 15.3% against 14.0%). What separates debtors from other carriers is the purse gate: 0.8% of debtor encounters against 0.09%. Only 0.62% of all encounters survive every gate, so that 0.7-point gap is nearly the whole difference (0.016% chosen against 0.62%). A debtor is poorer, and the purse gate stops it where the same encounter for another carrier would have ended in an offer. That is "money", not a debt rule, but it means the block cannot add anything: the carriers it would stop are the ones the purse gate was already stopping.
3. **No existing gate reads a debt or a creditor's grievance.** `assessSupplyContract` reads `carrier.relationships[buyerId]`, travel, purse and score. The grievance a refusal writes (creditor to debtor) is read by no gate that decides who gets an NPC offer. So the grievance is a record; the block is its only effect.
4. **Under ruling 1 the NPC case gets smaller still.** An NPC refuses only with an empty purse, which is the carrier the purse gate stops anyway. A refused NPC debtor is one the walk was almost never going to pick.
5. **Where the block does bind is the human pick, and only when the human has money (12 offers in 3 cells).** That is a rules effect: the player has a purse and a choice, and an NPC with a purse pays. It lands on the player because the NPC walk has nothing for it to stop, not because NPCs and the player were treated differently.
6. **Who holds a block (the rules).** Blocks applied are even: 78 NPC and 78 human refusals over the 8 standard cells (119 NPC and 103 human over all 12). By blocked **ticks** the human share is larger (idle default: 2,305 of 6,710 pair-ticks), because a human that does nothing never lifts its block, while NPCs lift by the collection.

**Verdict.** The block hits mostly the player **in effect** (12 offers, all human; 0 NPC), and that is **because of how the gates are built**, not because of the rules. The rules produce a balanced split of blocked parties (78 NPC and 78 human, a rules result: NPCs pay what they have, the player may not). The gates produce the zero on the NPC side, whether an NPC pays, part-pays or refuses: the flag-off ceiling is 1 offer in 1,865. If the block should reach NPC debtors, it needs a gate that reads it, placed before the logistics gates; that is a new gate and changes the NPC stream.

**Ruling 1 of rev 3: no new gate.** Recorded as the design: for NPCs the block matters only at the margin, and the grievance still lands.

- **At the margin.** The block removes an NPC from a walk only if that NPC owes the buyer's faction, has a refused demand, and would otherwise have been chosen. That never happened in 12 cells × 13 seeds (0 NPC-walk offers stopped), and the flag-off ceiling is 1 offer in 1,865 (default) and 0 in 1,893 (ATLS). The block exists for the player (12 offers stopped), and for an NPC it is a rule that is stated and almost never decisive.
- **The grievance lands.** Every refusal writes the creditor's grievance toward the debtor through the existing `relationship-changed` write: **119 NPC refusals and 103 human refusals, 222 grievance writes, in 12 cells** (§8.1). The write reaches the relationship, where the existing contract gates read `carrier.relationships[buyerId]` for the carrier's own view of the buyer. The creditor's grievance toward the debtor is not read by any gate that picks a carrier today, so it is a record that later code (or a later gate) can use; it moves no gate now.

### 8.5 Economy against the noise floor

dd against hc, 13 seeds summed (`results/v3/econ.txt`, `econ.py`). Noise floor: rev-3 flag-off, 9 purse nudges (`human-contracts/results/rev3/noise-*.jsonl`).

| cell | dd − hc |
|---|---|
| default idle / refuse | offered −15, accepted −16, fulfilled −10, breached −6, claimed +3, captured −3, battles +3, port changes +3, treasury +1,084.20; `relationship-changed` +17 / +18 |
| default payer | offered +4, accepted −7, breached −7, claimed −6, captured −2, battles −5, port changes −7, treasury +1,009.60; `relationship-changed` −34 |
| default repent | offered −15, accepted −24, fulfilled −11, breached −11, cancelled +5, claimed −3, captured +5, port changes −4, treasury +4,260.27 |
| default latepay | offered +7, accepted −7, fulfilled −4, breached −2, cancelled +6, claimed −8, captured −4, battles −9, port changes −9, treasury +4,243.17 |
| default centpay | offered −22, accepted −26, fulfilled −17, breached −7, cancelled +5, claimed −13, captured −11, battles −15, port changes −14, treasury +4,767.27 |
| ATLS idle / refuse | offered +7, accepted +5, fulfilled +3, breached +2, claimed −1, captured −3, port changes −1, treasury +329.09; `relationship-changed` +42 / +44 |
| ATLS payer | claimed −3, captured −2, battles −3, port changes −3, treasury −573.31; `relationship-changed` +22 |
| ATLS repent | offered −86, accepted −66, fulfilled −39, breached −23, claimed +26, captured −13, port changes +28, treasury −5,372.61 |
| ATLS latepay | offered −115, accepted −90, fulfilled −52, breached −32, claimed +21, captured −21, battles +15, port changes +19, treasury −5,605.17; `relationship-changed` +252 |
| ATLS centpay | offered −109, accepted −81, fulfilled −45, breached −30, claimed +19, captured −22, battles +9, port changes +19, treasury −6,635.18; `relationship-changed` +314 |

- **The four standard scripts are numerically identical to rev 2** in every counted total, because the rev 3 rules touch only a human who pays an odd amount or has the collection run on an open demand.
- **Inside the noise floor,** except (the dd arm unless stated):
  - default idle and refuse: `character-captured` 244 (floor 247–257);
  - default repent: `contract-breached` 438 (442–463) and treasury 173,893.69 (above the floor maximum 172,452.31);
  - default `latepay`: captured 243, treasury 173,876.59, shortage ticks 14,744 (floor 14,745);
  - default `centpay`: fulfilled 832 (835–869), claimed 669 (671–702), captured 236 (247–257), port changes 697 (699–729), treasury 174,400.69, shortage ticks 14,744;
  - ATLS `latepay` and `centpay`: captured 193 and 192 (194–214);
  - the `payer` cells are outside the floor in **both** arms (the commander works every tick in both), so that gap belongs to the script and not to the flag.
- Treasury above the floor is the human's repayments reaching creditor treasuries, a direct effect of those scripts. In `repent`, `latepay` and `centpay` the hc arm never answers a demand, so it never works; those cells compare scripts that differ, as in rev 1 and rev 2.
- **Not identical to flag-off** where an NPC part-pays, as in rev 2: the coins move from the NPC's purse to the creditor's treasury and the run diverges (h72 is equal in all 156 pairs, since the first demand is after tick 72).

### 8.6 Properties and liveness (12 cells)

| check | result |
|---|---|
| a demand only after ≥ `DEBT_SILENCE_TICKS` of silence since the last payment (or creation) | 0 violations |
| no second demand while one is open, none after a refusal, lapse or short payment | 0 violations |
| no open demand past `answerByTick + 1` (uncaptured debtor) | 0 violations |
| no `contract-offered` to a carrier blocked for the buyer's faction (block state at tick start; an offer in the same tick that a pay command cleared the block is counted separately: 3, all `repent`) | 0 violations |
| NPC refuses only with an empty purse | 0 violations |
| any part payment (NPC or human) leaves the purse at 0 | 0 violations |
| a short payment leaves a debt and a purse; it is never an NPC's; it is always followed by a refusal in the same tick | 0 violations |
| the collection never closes an open demand unless the row closes | 0 violations |
| no row with `remainingValue ≤ 0` kept | 0 violations |
| grievance writes = refusals | 12 / 12 cells |
| human commands failed | 0 |
| feed lines (debtor view) with a digit, or empty | 0 of 552 rows checked |
| thread texts with a digit | 0 |
| **cross-posts into a debt thread** | **0** (rev 2: 13) |
| replay every 100 ticks (hc and dd arms) | 3,744 checks, 0 mismatches |
| dd `h72` = hc `h72` (before any demand) | 156 / 156 |

| cell | demand openers | notices (refused / short / lapsed / paid / lifted) | drops | peak open demand threads | lapse: threads / left request / unread / bad | cross-posts |
|---|---|---|---|---|---|---|
| default idle | 13 | 0 / 0 / 12 / 0 / 0 | 0 | 2 | 12 / 12 / 12 / 0 | 0 |
| default refuse | 13 | 13 / 0 / 0 / 0 / 0 | 0 | 1 | 0 / 0 / 0 / 0 | 0 |
| default payer | 0 | 0 / 0 / 0 / 0 / 0 | 0 | 0 | 0 / 0 / 0 / 0 | 0 |
| default repent | 13 | 13 / 0 / 0 / 0 / 13 | 0 | 1 | 0 / 0 / 0 / 0 | 0 |
| default latepay | 27 | 0 / 0 / 0 / 2 / 0 | 0 | 2 | 0 / 0 / 0 / 0 | 0 |
| default centpay | 13 | 0 / 13 / 0 / 0 / 3 | 0 | 1 | 0 / 0 / 0 / 0 | 0 |
| ATLS idle | 15 | 0 / 0 / 13 / 0 / 0 | 0 | 4 | 13 / 13 / 13 / 0 | 0 |
| ATLS refuse | 15 | 15 / 0 / 0 / 0 / 0 | 0 | 2 | 0 / 0 / 0 / 0 | 0 |
| ATLS payer | 0 | 0 / 0 / 0 / 0 / 0 | 0 | 0 | 0 / 0 / 0 / 0 | 0 |
| ATLS repent | 11 | 11 / 0 / 0 / 0 / 10 | 3 | 1 | 0 / 0 / 0 / 0 | 0 |
| ATLS latepay | 25 | 0 / 0 / 0 / 3 / 0 | 1 | 1 | 0 / 0 / 0 / 0 | 0 |
| ATLS centpay | 11 | 0 / 11 / 0 / 0 / 3 | 2 | 1 | 0 / 0 / 0 / 0 | 0 |

**Deadlock.** A candidate is a block still in place at the end, refused at least 120 ticks before the end, with **no payment on any debt** since the refusal.

- **NPC:** `character-11` on seed 2000 (default only; purse 0 and no income after the refusal, 73 to 109 owed depending on the script). The block stopped 0 of its offers (§8.4), so the block is not what keeps it from paying. 0 in ATLS.
- **Human:** 9 / 13 (default idle / refuse) and 7 / 14 (ATLS), from scripts that never earn. 0 in `payer`, `repent`, `latepay` and `centpay`.
- **Verdict:** no permanent deadlock is caused by the block.

### 8.7 The block probe (offers stopped, offers to the human)

| cell | NPC-walk offers stopped | human offers stopped | offers on the lift tick | blocked pair-ticks | human blocked ticks | offers to human hc → dd |
|---|---|---|---|---|---|---|
| default idle | 0 | 0 | 0 | 6,710 | 2,305 | 11→11 |
| default refuse | 0 | 0 | 0 | 9,035 | 3,916 | 11→11 |
| default payer | 0 | 0 | 0 | 895 | 0 | 22→22 |
| default repent | 0 | 1 | 1 | 3,381 | 103 | 11→23 |
| default latepay | 0 | 0 | 0 | 3,629 | 0 | 11→22 |
| default centpay | 0 | 0 | 0 | 6,538 | 2,800 | 11→20 |
| ATLS idle | 0 | 0 | 0 | 3,803 | 2,669 | 7→7 |
| ATLS refuse | 0 | 0 | 0 | 6,357 | 4,233 | 7→7 |
| ATLS payer | 0 | 0 | 0 | 1,988 | 0 | 27→27 |
| ATLS repent | 0 | 5 | 2 | 987 | 74 | 7→19 |
| ATLS latepay | 0 | 0 | 0 | 524 | 0 | 7→16 |
| ATLS centpay | 0 | 6 | 0 | 3,759 | 3,335 | 7→9 |

- The human is offered more contracts when it works (`repent`, `latepay`, `centpay`, ATLS `payer`): hc → dd 11→23 (default repent), 7→19 (ATLS repent).
- **12 human offers stopped** (1 default `repent`, 5 ATLS `repent`, 6 ATLS `centpay`): the commander has the purse but a refused debt to the buyer's faction. They are the only measured cases where the block changed an outcome.

## 9. Hash and flag

- **Flag-off pins, patched tree** (`3419876` + both patches; `results/v3/pins-*.txt`, `pins.ts`; also the base arm of all 156 matrix rows). All six are unchanged:
  - default 1847 `7f76e474/94de9c02`, 2718 `976c40bd/7a3741c9`, 4096 `08943ea5/af6eeaea`;
  - ATLS 1847 `85658e53/5367691c`, 2718 `aa54ada1/faf5798a`, 4096 `e4361ee1/7e93eab2`.

  Seeds 5000/9000 (default) and 4000/8000 (ATLS) also match the OER-10 references.
- **Did #214 or #215 move the flag-off pins on main itself? No.** I ran main alone at `3419876`, no patches (`results/v3/main-alone-pins.txt`, 13 seeds × default and ATLS = 26 runs). All 26 `h72/h1200` pairs equal the values at `9da4346`, and equal the flag-off pins above. No new reference values are needed. The main-alone values for the three pinned seeds:

| config | seed | h72 / h1200, main alone at `3419876` |
|---|---|---|
| default | 1847 | `7f76e474` / `94de9c02` |
| default | 2718 | `976c40bd` / `7a3741c9` |
| default | 4096 | `08943ea5` / `af6eeaea` |
| ATLS | 1847 | `85658e53` / `5367691c` |
| ATLS | 2718 | `aa54ada1` / `faf5798a` |
| ATLS | 4096 | `e4361ee1` / `7e93eab2` |

- **Human-contracts-on pins** with `debtDemand` absent equal the OER-10 `flagOn` pins in **10 of 10** reference cells (default 1847, 2718, 4096, 5000, 9000; ATLS 1847, 2718, 4096, 4000, 8000). The flag-off arm of those 10 cells also matches. Identical to the rev 2 pins files.
- **The flag-off funnels** (`results/v3/incidence-*.json`) are byte-identical to rev 2's, as expected from equal pins.
- **Byte neutrality.** Every new event field (`lastPaidTick`, `paid`, `remainingValue` on the demand path, `demandAnswer`, `demandStatus`, `demanderId`) and row field is written only under the flag. The `state.ts` branch only fires on a `debt-repaid` that carries `demandAnswer: "part"`. The probe is a module counter, never world state.
- **npm test:** 784/784 on `3419876` + `human-contracts/fix.patch` + `debt-demand/fix.patch` (`results/v3/npm-test-3419876-hc-dd.txt`). Main alone is 774/774 (`results/v3/npm-test-3419876-main.txt`). The harness tests (`debt-hook.test.ts`, 3; `human-contracts/thread-hook.test.ts`, 3) pass.

## 10. Engineer test plan

`tests/debt-demand.test.ts` is in the patch (9 tests, all passing):

1. Flag-off: no demand events, no new fields, the verb is rejected, capabilities have no verb, and the CLI flag turns it on.
2. A lapse is a refusal: at `answerByTick`, `refusal: "lapsed"`, grievance from the demander, `debtBlocked` true, feed line, replay equal.
3. The amount bounds: missing, 0, rounds to 0, negative (`invalid-amount`); above the debt (`amount-too-large`); above the purse (`insufficient-money`); 0.01 is accepted; `demand-already-queued`.
4. **Good faith:** paying `min(debt, purse)` (here the whole purse, below the debt) closes the demand with no grievance and no block; the rest stays owed; `lastPaidTick` moves; no new demand for `DEBT_SILENCE_TICKS − 1` ticks.
5. A refused debt paid later through the verb: a part payment keeps the block, a full payment lifts it.
6. NPC pays `min(purse, debt)` and refuses only on an empty purse.
7. **Short payment (ruling 5):** pay 0.01 with a purse of 30: applied to the debt, `demandAnswer: "short"`, `refusal: "short"`, grievance, block, feed sentence.
8. **Collection (ruling 2):** a collection payment on an open demand leaves it open, and carries no `demandAnswer`.
9. **Refused row (ruling 3):** a part payment writes no second grievance and does not lift.

`docs/design/debt-demand/debt-hook.test.ts` (3 tests): demand posts past a full pair cap with its own thread; a lapse's notice and unread state; **the human-contracts pair lookup skips a debt-marked thread (control: fails without the skip)**.

To add on the real implementation: the walk skips a blocked carrier (fixture); a human demand while captive; the card fields of §6.1 (`goodFaithAmount` and the warning); the `ui-cards-v1` pair-link skip; a replay test for the short path that sets the purse through events (the matrix's `centpay` covers replay).

## 11. Non-goals

Re-demanding a refused row; debt forgiveness; demands between characters (only faction creditors); a new contract gate (ruling 1: none); interest; changing `collectCaptivityDebts`; "ask for work" (human-contracts.md §11.1).

## 12. Open questions for the Lead

1. **When is "purse at answer time" read?** **Answered by the follow-up ruling 1: at the start of the tick the command applies on** (§0, follow-up). Earlier text: it is read when the command runs (`processPlayerCommands`, early in the tick), not when it is submitted. A player who queues `work` and then pays the full purse in the same tick can see the purse grow before the pay runs, so the payment falls short of `min(debt, purse)` and counts as a refusal. The measured scripts hit this 0 times (they submit the pay first). The Engineer can (a) read the purse at submit and carry the amount in the command, (b) run `answer-debt-demand` before other commands in a tick, or (c) leave it. I lean to (a). Which one?
2. **Paying in good faith costs the whole purse when the purse is below the debt.** A human with 50 against a debt of 200 must hand over all 50 to avoid the grievance and the block, even with nothing left for provisions. That follows from the rule as ruled (it is what the NPC does). Is it the intent, or should the verb offer a small allowance (for instance a fixed reserve), which ruling 1 of rev 2 excluded?
3. **Texts and links.** (a) Confirm the new refusal value `"short"`, the `debt.short` notice and the feed sentence "{debtor} paid less than they could toward a debt to {faction}, which counts as a refusal." (b) The same pair lookup exists in `ui-cards-v1/cards.ts` and the superseded `npc-threads/hook.ts`; both should skip `debtId` threads. I did not edit them. OK to include in the Engineer's task?
4. **`centpay` as a standing measurement script.** It is the regression check for the closed exploit (25 of 25 refusals). Keep it next to `latepay`?

Closed by this revision: the amount floor (replaced by the good-faith rule), "a part payment by any route answers a demand" (the collection no longer does), "a part payment on a refused row keeps the block" (only a full payment lifts), the `debtId` mark and the pair lookup, keeping `latepay`, and the cap on repeat demands (none).

## 13. Reproduce

```bash
git worktree add /workspace/wt-x 3419876 && cd /workspace/wt-x
git apply docs/design/human-contracts/fix.patch      # OER-10
git apply docs/design/debt-demand/fix.patch          # this revision
# Follow-up on main 4baca93 (the human-contracts CLI hunks reject there):
#   git apply docs/design/debt-demand/human-contracts-4baca93.fix.patch   # human contracts, CLI ported
#   git apply docs/design/debt-demand/fix.patch                          # debt demand, purse at tick start
bash docs/design/debt-demand/run.sh /tmp/dd          # 8 workers, about 4 min
node --experimental-strip-types docs/design/debt-demand/summarize.ts /tmp/dd
python3 docs/design/debt-demand/econ.py /tmp/dd docs/design/human-contracts/results/rev3
SEEDS=1847,2718,4096 node --experimental-strip-types docs/design/debt-demand/pins.ts '{}'
MODE=owes node --experimental-strip-types docs/design/debt-demand/incidence.ts '{}'   # flag-off funnel; MODE=all follows every carrier
node --experimental-strip-types --test docs/design/debt-demand/debt-hook.test.ts docs/design/human-contracts/thread-hook.test.ts
npm test
```

Main alone (no patches): `git worktree add --detach /workspace/wt-main 3419876`, then run any seed with `createPrototypeWorld(seed)` and `runTick(world, {})` for 1,200 ticks and print `stateHash` (the 26 values in `results/v3/main-alone-pins.txt`).

The files are `census.ts`, `measure.ts`, `incidence.ts`, `debt-hook.ts`, `debt-hook.test.ts`, `summarize.ts`, `econ.py`, `pins.ts`, `run.sh`, `fix.patch` and `results/`. None is imported by `src/`.

## 14. Changes from rev 2

- **Good-faith rule (ruling 5):** an answer is good faith only at `≥ min(debt, purse)` at answer time. The floor `min(1, debt)` is gone; the verb takes any amount above 0 and up to `min(debt, purse)`. A human payment below the good-faith amount is applied, and the answer is a refusal (`refusal: "short"`, `demandAnswer: "short"`, new feed sentence and `debt.short` notice).
- **Collection (ruling 2):** the daily collection no longer answers or closes an open demand (`state.ts` deletes a demand only on `demandAnswer: "part"`). It still lowers the debt and moves `lastPaidTick`.
- **Lift (ruling 3):** only a full payment lifts, as in rev 2, now stated as the rule.
- **Threads (ruling 4):** the human-contracts pair lookup skips `debtId` threads; cross-posts 13 → 0. A new notice template `debt.short`; the demand text now names the good-faith amount rule.
- **Measurement:** `centpay` script and short-payment accounting; the property checks gain the short-payment and collection rules; `econ.py` replaces the inline economy script; the matrix is 13 seeds × 2 configs × 6 scripts.
- **Main:** merged `3419876`. #214 and #215 did not move the flag-off pins.

## 15. Follow-up checks (purse at tick start)

Results in [`debt-demand/results/v4/`](debt-demand/results/v4/). The matrix is **complete**: 13 seeds × 1,200 ticks × 2 configs (default, ATLS) × 6 scripts, 156 rows.

- **Tests.** `tests/debt-demand.test.ts` has 11 tests, all passing, including the new "work then pay all I had at the start of the tick, in the same tick: good faith (ruling 1)" and its control "work then pay less than the tick-start purse ... still a short payment". With the good-faith line put back to the current purse, the new test fails.
- **`npm test` on `4baca93`.** Patched tree: 774 counted, 772 pass, 2 file-level failures (`ai-pilot-a`, `ai-pilot-b`). Main alone: 762 counted, 760 pass, the same 2 files. The kernel log shows out-of-memory kills during these runs. Rerun alone, the two files pass 14/14 on both trees. Counting their 14 tests, that is 786 on the patched tree (rev 3: 784, plus the 2 new tests) and 774 on main alone.
- **Pins.** Flag off, patched tree equals main alone on every cell measured (matrix flag-off arm: default 13 of 13 seeds, ATLS 13 of 13; separate pin files: 3 of 3 seeds each for default, ATLS and old default). Main alone, ATLS: 13 of 13 equal to rev 3. Main alone, old default (explicit all off): 13 of 13 equal to rev 3's default. Main alone, new default: all 13 differ from rev 3, because #217 turned alliances, port transfer and lifecycle on by default on main itself.
- **Replay.** All 3,744 checks are exact (1,872 default + 1,872 ATLS), 0 mismatches.
- **Counts against rev 3** (rev 3 → follow-up; full table in `results/v4/compare-vs-rev3.txt`):
  - **ATLS: no change.** All 78 rows are identical to rev 3 in every field. Standard 4 scripts: refusals 66 = grievance writes 66, good-faith part payments 9 (all NPC), short payments 0, repeat demands 1. All 6 scripts: 85 = 85, part payments 36 (13 NPC, 23 human), short payments 12 (all human, `centpay`), repeat demands 16.
  - **Default: changed, because #217 changed the engine default** (alliances, port transfer and lifecycle on). Rev 3's default was the old default, so these are not like-for-like. Standard 4 scripts: refusals 90 → 66 = grievance writes 66, part payments 21 → 10 (all NPC), short payments 0 → 0, repeat demands 6 → 1. All 6 scripts: refusals 137 → 90 = 90, part payments 64 → 37 (16 NPC, 21 human), short payments 13 → 12 (all human, `centpay`), repeat demands 24 → 15.
  - Grievance writes equal refusals in every cell.
- **Property violations:** 0 in all 156 rows.

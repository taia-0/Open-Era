# Debt demand: a creditor asks to be paid (OER-11) — rev 2

Status: **prototype, measured, rev 2.** Branch `docs/debt-demand`, merged with `main` `9da4346` (which has #212 and #213). Behind a default-off `TickOptions.debtDemand` flag. The prototype is [`debt-demand/fix.patch`](debt-demand/fix.patch) (13 files, +512 −14, `src/` and `tests/` only). It **stacks on** [`human-contracts/fix.patch`](human-contracts/fix.patch): apply that one first. Nothing is committed to `src/`. All runs are offline, with no AI calls, at $0.

Rev 1 was merged as #213. This revision implements the Lead's seven rulings on rev 1 (§0) and wires the flag into the CLI. File and line references are to `9da4346` with both patches applied.

## 0. Lead rulings on rev 1, and where each lands

| # | ruling | where |
|---|---|---|
| 1 | "Cannot pay in full" is **not** a refusal. A demand is answered by paying in full, paying in part, or refusing (paying nothing). A part payment is good faith: no grievance, no block. The rest stays owed, and the 120-tick no-payment clock restarts from that payment. An NPC pays `min(purse, debt)` and refuses only when its purse is 0. The human's pay option takes an amount: at least 1, at most both the debt and the purse. No reserve constant. | §4.5, §4.6, §5, §8.1, §8.2 |
| 2 | Re-check who the block hits. Fine if it hits mostly the player because of the rules (NPCs pay, the player does not). Not fine if it is because of how the gates are built. Diagnose it, with evidence. | **§8.4** |
| 3 | A human lapse is a refusal and writes the grievance. | §4.5, §4.6 |
| 4 | A refused debt can be paid later through the verb. Any route that clears the debt in full lifts the block. | §4.8, §8.3 |
| 5 | A lapsed demand leaves the request tab and stays unread, as offers do. | §6.3, §8.6 |
| 6 | Demand threads skip the pair rule and the rate caps, like accepted-contract notices (human-contracts.md §4 rule 8). One thread per debt. | §6.3 |
| 7 | Keep the pooled 120. | §3 |
| — | Wire the `debtDemand` flag into the CLI the same way human contracts is wired. | §5 (CLI) |

## 1. Summary

- **Rule (ruling 8 of OER-10, as revised by the seven rulings above).** A creditor NPC can demand repayment of a debt that has had no payment for `DEBT_SILENCE_TICKS = 120` ticks. The debtor can pay in full, pay part, or refuse. **Refusing, or letting a human demand lapse, writes one grievance** (the existing contract-defeat delta, +0.035) and **blocks the creditor faction's contracts** to that debtor until the debt is cleared in full, through the two existing contract gates. **A part payment is good faith:** the demand closes with no grievance and no block, the rest stays owed, and the silence clock restarts.
- **New counts under ruling 1** (13 seeds × 1,200 ticks, default and ATLS, the four standard scripts idle / refuse / payer / repent; §8.1, §8.2):
  - **Refusals 156, grievance writes 156** (equal in all 10 cells). Rev 1 had 173 refusals in the same eight cells.
  - **Part payments 30**, all by NPCs (human part payments appear only in the extra `latepay` script: 43 there).
  - NPC answers: **108, of which 30 part payments (28%) and 78 refusals (72%).** Every NPC refusal came with an empty purse (0 refusals with money). Rev 1: 0 of 98 NPC answers were a payment.
  - Human answers (standard scripts): 53 refused (scripted), 25 lapsed (idle).
  - Pay-later works: in the `repent` script the commander refused 13 (default) and 12 (ATLS) times and **lifted 13 and 11 of those blocks through the verb**, p50 7 and 6 ticks after the refusal, max 14. The one ATLS block still in place was refused at t1,197, 3 ticks before the end.
- **Who the block hits (ruling 2, §8.4).** In 10 cells × 13 seeds the block stopped **0 NPC-walk offers** and **6 human offers** (1 default and 5 ATLS, both `repent`, the only script where the human has a purse). **The NPC zero is how the gates are built, not the rules:** the existing gates stop 96% (default idle) and 100% (ATLS idle) of the encounters with a refused NPC debtor at the logistics gates, the rest at the money gates, and none reaches the block; and flag-off only **1 of 1,865** (default) and **0 of 1,893** (ATLS) offers ever went to a carrier owing the buyer's faction. The block would be inert for an NPC whether it paid or refused. The split of blocked parties is balanced (78 NPC, 78 human), and that part is the rules. A block that is to reach NPCs needs a new gate (Q1).
- **Checks.**
  - 0 property violations in 10 cells (one demand per debt silence; no demand before the threshold; no open demand past its window; no offer to a blocked carrier; NPCs refuse only with an empty purse; NPCs part-pay all of the purse; no stuck demand; no zero-remaining row kept).
  - Grievance writes equal refusals in all 10 cells.
  - Replay is exact at 3,120 checks (every 100 ticks, both arms).
  - No permanent deadlock (§8.6).
  - Flag-off pins unchanged (6 pins); human-contracts-on pins unchanged (10 of 10).
  - `npm test` 766/766 on `9da4346` + both patches (759 on main, +1 human-contracts, +6 debt-demand).
- **Economy.** Where the script is the same in both arms (idle, refuse, payer), flag-on against flag-off differs by at most 15 offers of 1,876 (default idle) and 7 of 1,900 (ATLS idle). Every counted total sits inside the rev-3 noise floor except default idle/refuse `character-captured` (244 against 247–257), and the `payer` cells, which are outside the floor in both arms because the commander works every tick in both. Under ruling 1 the economy is **no longer identical** to flag-off apart from grievance writes, because an NPC part payment moves coins from its purse to the creditor's treasury (§8.5).
- **Recommendation.** Ship behind the flag as specified. Rule on Q1 (the block does not reach NPCs because of the gates) and Q2–Q6 before the Engineer starts.

## 1.1 Replay check (unchanged from rev 1)

On `0c0f829` with the OER-10 patch, replay was exact at t1,100 and t1,200 (rev 1 §1.1). This revision's matrix adds **3,120** replay checks (13 seeds × 12 checks × 2 arms × 10 cells, with `replayWithSilentStarts`), all exact.

## 2. What exists today (main `9da4346`)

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

`DEBT_SILENCE_TICKS = 120`, derived and not tuned. Census: [`debt-demand/census.ts`](debt-demand/census.ts), flag-off, 13 seeds × 1,200 ticks, default and ATLS (`results/census/`). Pooled n = 121 debts that were later repaid in full: longest silence p50 18, p90 102, **p95 120**, p99 218, max 334; 7 of 121 are ≥ 120. A debt that is eventually repaid in full goes that long without a payment 1 time in 20. The census was flag-off and is not re-run: rev 2 changes nothing about flag-off behaviour (§9).

| measure | default | ATLS |
|---|---|---|
| debts (all have a faction creditor) | 139 | 106 |
| human debts / ever paid | 16 / 0 | 16 / 0 |
| NPC debts / never paid | 123 / 15 | 90 / 8 |
| closed by t1,200 | 71 | 50 |
| longest silence of a debt later closed, p50 / p90 / p95 / max | 24 / 102 / 121 / 218 | 18 / 102 / 114 / 334 |
| offers to a carrier who owes the buyer's faction | 1 of 1,865 | 0 of 1,893 |

Under ruling 1 the clock restarts at every payment, so a debt that is part-paid can be demanded again after another 120 silent ticks. This is rare: 2, 2, 1, 1 repeat demands in the four default cells and 0, 0, 1, 0 in ATLS (§8.1).

## 4. Rules

1. **Flag.** `TickOptions.debtDemand` (default `false`, `DEBT_DEMAND_DEFAULT`). With it off, no new event, no new field and no new command exists, and the pins are byte-identical (§9).
2. **Who can be demanded.** Any living, uncaptured character holding a debt row with a faction creditor that still exists, `remainingValue > 0`, no demand on the row, and `tick − (lastPaidTick ?? incurredTick) ≥ DEBT_SILENCE_TICKS`. Rows are walked in character-id order, every tick, after `collectCaptivityDebts`. A refused row is never demanded again.
3. **Who demands.** The creditor faction's **representative**: the living, uncaptured, non-human owner of the faction's lowest-id port (`factionRepresentative`). If there is none, or it is the debtor, no demand is made and the row is re-checked each tick.
4. **One open demand per row.** The demand is stored on the row. A refusal stays on the row until the row closes. A demand that a part payment closed leaves no mark, so the row can be demanded again after a new silence (`lastPaidTick`).
5. **Answers (ruling 1, ruling 3).**
   - **Pay in full.** `debt-repaid` with `closed: true`. The row is removed.
   - **Pay in part.** `debt-repaid` with `closed: false`, `demandAnswer: "part"`. The demand is cleared in `state.ts`, `lastPaidTick = tick`, the rest stays owed. **No grievance, no block.** This holds for a part payment from any route: the verb, the NPC answer, or the daily collection. Any payment on an open demand answers it (Q2).
   - **Refuse.** Pay nothing. The row is marked refused (§4.6).
   - **NPC debtor.** It answers on the tick after the demand, and pays `round(min(purse, remaining), 2)` if that is above 0 (a full payment when the purse covers the debt). **It refuses only when its purse is 0.** No reserve is kept. A captive NPC answers once released.
   - **Human debtor.** The verb `answer-debt-demand {debtId, answer: "pay" | "refuse", amount?}`. `pay` **requires `amount`**: `min(1, remaining) ≤ amount ≤ min(remaining, purse)`, rounded to 2 decimals. The floor is `min(1, remaining)` so a debt under 1 can be paid. It must be sent before `answerByTick = issuedTick + 180` (`HUMAN_OFFER_WINDOW_TICKS`). **An unanswered demand lapses at `answerByTick` and counts as a refusal** (`refusal: "lapsed"`; ruling 3).
6. **Refusal and lapse.** Two events: `debt-demand-refused {debtId, debtorId, creditorFactionId, debtorMoney, demand}` (actor = debtor, target = creditor faction) and one `relationship-changed` (actor = the demander, target = the debtor, `trigger: "debt-demand-refused"`) whose relationship is `contractRelationship(demander, debtor, tick, false)`: grievance +0.035. If the demander has died, no grievance is written (0 cases measured).
7. **Block (existing gates).** `debtBlocked(carrier, buyerFactionId)` is true when the carrier holds a row to that creditor faction with `remainingValue > 0` and a `refused` demand. It is checked in exactly two places, each after every other gate: the NPC walk in `offerAutonomousSupply` (just before `chosen = carrier`), and `pickHumanCarrier` (just before it returns the human).
8. **Lift (ruling 4).** The block lifts when the row is closed by **any** route that clears the debt in full: the daily collection, or the pay verb on the refused row. Nothing is needed to lift it, because the closed row is removed. A **part** payment on a refused row is accepted but does **not** lift the block (the debt is still owed; Q3). The verb accepts `pay` on a refused row, never `refuse`.
9. **No amounts in public text.** Feed lines and thread texts name the parties, never the figure.

## 5. Data shape, verb, CLI

```ts
// types.ts — optional, written only when the flag is on.
interface DebtObligation { /* existing fields unchanged */ lastPaidTick?: number; demand?: DebtDemand }
interface DebtDemand {
  demanderId: string; issuedTick: number;
  answerByTick: number;                   // human: issued + 180; NPC: issued + 1
  status: "open" | "refused";             // paid rows are removed; a part payment deletes an open demand
  refusedTick?: number; refusal?: "refused" | "lapsed";
}
// PlayerCommand / CommandRequest
{ type: "answer-debt-demand"; debtId: string; answer: "pay" | "refuse"; amount?: number /* pay only, required */ }
```

| Event | actor → target | data | `state.ts` |
|---|---|---|---|
| `debt-demanded` | demander → debtor | `debtId, debtorId, creditorFactionId, demand` | sets `row.demand` |
| `debt-demand-refused` | debtor → creditor faction | `debtId, debtorId, creditorFactionId, debtorMoney, demand` (refused), `commandId?` | sets `row.demand` |
| `relationship-changed` | demander → debtor | `characterId, trigger: "debt-demand-refused", relationship` | existing case |
| `debt-repaid` (existing) | debtor → creditor faction | flag-on adds `paid, remainingValue, closed, lastPaidTick`, `demandStatus` / `demanderId` when the row has a demand, `demandAnswer: "paid" \| "part"` when it answers a demand, `commandId` for the verb | existing case; now also sets `lastPaidTick` and **deletes an open demand on a non-closing payment** |

- **Rejection codes** of the verb: `debt-demands-not-enabled`, `unknown-debt`, `invalid-answer`, `demand-expired`, `demand-not-open`, `demand-already-queued`, `invalid-amount`, `amount-too-small`, `amount-too-large`, `insufficient-money`. If the purse shrinks between submit and the tick the command runs, it resolves as `player-command-failed` and the demand stays open.
- `commandCapabilities` lists the verb only when the flag is on.
- **CLI (new, wired like human contracts).** `src/cli/debt-demand-flag.ts` (`DEBT_DEMAND_FLAG_OPTIONS`, `DEBT_DEMAND_FLAG_HELP`, `resolveDebtDemand`) is used by `tick-options.ts`, `run-simulation.ts` and `run-dashboard.ts`, in the same places `human-contracts-flag.ts` is. The dashboard server passes the flag to the view model (capabilities now `{humanContracts, debtDemand}`) and to `submitCommand`. Tested: flag off rejects the verb, the CLI flag turns it on.

## 6. Cards and threads

### 6.1 Debt card (ui-cards-v1 `DebtCard`)

| field | rule |
|---|---|
| `status` | `"open"` with no demand; `"demanded"` while `demand.status === "open"`; `"refused"` after a refusal or lapse. Paid rows have no card. |
| `actionRequired` | **true** for the debtor while the demand is open and `tick < answerByTick`. |
| `observedTick` | `demand.issuedTick` while demanded, `demand.refusedTick` once refused, else `incurredTick`. |
| `detail` (added) | `demandAnswerByTick`, `refusal` (`"refused"` / `"lapsed"` / null), `blocksContracts: boolean` (= refused and remaining > 0). |
| `parties` | as today, plus the demander as a `character` party when there is a demand. |
| pay control | an amount field with the bounds of §4.5: min = `min(1, remaining)`, max = `min(remaining, purse)`; a one-tap "pay all I can" sets the max; on a refused row, the same control reads "Pay to lift the block" and shows `blocksContracts`. |

### 6.2 Feed

- `debt-demanded`: "{demander} demanded that {debtor} repay a debt to {faction}."
- `debt-demand-refused`: "{debtor} refused to repay a debt to {faction}." For a lapse: "{debtor} let a demand to repay a debt to {faction} lapse unanswered."
- A part payment is a `debt-repaid` and reads as today (no figure). 0 feed rows with a digit.
- Payload visibility (`visibility.ts`): the debtor and members of the creditor faction. Everyone else sees the sentence with `data` withheld.

### 6.3 NPC threads (rulings 5 and 6)

Reference rule: [`debt-demand/debt-hook.ts`](debt-demand/debt-hook.ts) (harness only; `openDebtThreads(world, events, drops, opened)`). It runs after the npc-threads hook.

- **No pair rule and no rate caps** for the demand opener **and** for every notice on the human's own debt (ruling 6; the same as accepted-contract notices in human-contracts.md §4 rule 8). Feed-visible and sender-known still apply.
- **One thread per debt (ruling 6).** A thread is found by the debt id on its openers, never by the pair. A thread carries an optional `debtId` mark (the same kind of storage addition as the `origin` mark on a message). Two debts to one faction give two threads.
- **Request tab.** A demand opener leaves `request` once its demand is no longer open: paid, part-paid, refused, or **lapsed** (ruling 5). The lapse notice posts in the same thread and **stays unread**, like an offer lapse.

| trigger | template / text (no numbers) | notes |
|---|---|---|
| `debt-demanded` on a human | `debt.demand`: "{faction} has had nothing from you on your debt for a long while. Pay what you can, pay it all, or refuse." | `awaitsReply` yes. The pay or refuse verb answers it. |
| refusal | `debt.refused`: "Then {faction} will offer you no contracts until the debt is paid." | notice, bypass |
| lapse | `debt.lapsed`: "You did not answer. {faction} will offer you no contracts until the debt is paid." | notice, bypass, unread |
| full payment of an open demand | `debt.paid`: "Paid in full. We are square." | notice, bypass |
| full payment of a refused row | `debt.block-lifted`: "Your debt is paid. {faction} will deal with you again." | notice, bypass |
| part payment | no notice | the player's own action; the demand simply closes |

- **Cross-posts (Engineer note).** The human-contracts hook finds a thread by the human↔representative pair. When a contract offer from the same representative arrives, it can land in the debt's thread. The harness saw this **13 times in 10 cells** (0–4 per cell). The HC pair lookup must skip threads carrying a `debtId` mark, or the offer opens its own thread (Q4).
- Measured (§8.6): every lapse thread (25 of 25) left the request tab and stayed unread; the peak of open demand threads in the request tab was 4 (ATLS idle, one seed); 3 notices in ATLS `repent` (a demand, a refusal and a lift, all with the same sender) were dropped as `sender-unknown` (the demander is not a known contact). 0 thread texts contain a digit.

## 7. Failure cases

| case | behaviour |
|---|---|
| Debtor cannot pay in full | **Not a refusal.** NPC: pays its whole purse and the rest stays owed. Human: pays any amount from `min(1, debt)` up to the purse, the demand closes, no grievance, no block. Only a purse of 0 leaves the choices to refuse or to lapse. |
| Debtor has a purse below 1 and a debt of 1 or more | Cannot pay through the verb (`insufficient-money`). Refuse or lapse. NPCs in this state are paid-in-part if the purse is above 0, since the NPC rule has no floor (Q5). |
| Human never acts (idle) | The demand lapses, then refusal, grievance and block follow. An idle human never earns, so the block stays until the run ends (§8.3). |
| Human refused, then earns | Pays later through the verb on the refused row, and the block lifts (13 of 13 default, 11 of 12 ATLS; the last is censored). |
| Part payment on a refused row | Accepted, the debt shrinks, the block stays (Q3). |
| Debtor captured with an open demand | A captive NPC answers after release. A captive human cannot submit (`character-captive`); the demand lapses at `answerByTick`. |
| Creditor faction gone | No demand, no answer. The row is ignored. |
| No representative / representative is the debtor | No demand; re-checked each tick. |
| Demander dies before a refusal | The refusal and the block apply, no grievance is written. 0 cases measured. |
| Two debts to one faction | Two demands, two threads, one block on one faction. |
| Daily collection pays an open demand part way | Counts as a part payment (answers the demand). Measured in `latepay`: 6 (default), 3 (ATLS). |
| Permanent block | The block removes only the creditor faction's offers. Other income is untouched. §8.4 shows it stopped 0 NPC offers; §8.6 shows every blocked human who earned lifted it. |

## 8. Measurement

Harness: [`debt-demand/measure.ts`](debt-demand/measure.ts), run by [`run.sh`](debt-demand/run.sh) on `9da4346` with both patches applied: 13 seeds × 1,200 ticks, default and ATLS (`alliances, portTransfer, lifecycle, secessionAftermath`), offline, 8 workers, about 3.5 minutes. Three arms per seed: **base** (flag-off), **hc** (`humanContracts` on, `debtDemand` off), **dd** (both on). The commander never answers contract offers. Scripts:

- `idle`: never answers a demand and never works.
- `refuse`: answers every demand "refuse".
- `payer`: works every tick while docked and pays `min(debt, purse)` on every demand.
- `repent`: refuses; once a debt is refused, works until the purse covers it, then pays it in full through the verb.
- `latepay` (an extra, not one of the four standard scripts): works only while a demand is open and pays `min(debt, purse)`. It exercises part payment by a human (Q6).

Raw rows: `results/v2/{default,atls}.jsonl` (+ `parts/`); summary: `results/v2/summary.json` (`summarize.ts`). Counts below are over 13 seeds.

### 8.1 Demands, answers, grievance

| cell (13 seeds) | demands (human) | NPC: part / refused | human: paid / part / refused / lapsed | refusals = grievance writes | repeat demands |
|---|---|---|---|---|---|
| default idle | 32 (13) | 4 / 15 | 0 / 0 / 0 / 12 | 27 = 27 | 2 |
| default refuse | 32 (13) | 4 / 15 | 0 / 0 / 13 / 0 | 28 = 28 | 2 |
| default payer | 11 (0) | 7 / 4 | 0 / 0 / 0 / 0 | 4 = 4 | 1 |
| default repent | 37 (13) | 6 / 18 | 0 / 0 / 13 / 0 | 31 = 31 | 1 |
| default latepay | 48 (28) | 6 / 14 | 1 / 27 / 0 / 0 | 14 = 14 | 16 |
| ATLS idle | 21 (15) | 1 / 5 | 0 / 0 / 0 / 13 | 18 = 18 | 0 |
| ATLS refuse | 21 (15) | 1 / 5 | 0 / 0 / 15 / 0 | 20 = 20 | 0 |
| ATLS payer | 11 (0) | 2 / 9 | 0 / 0 / 0 / 0 | 9 = 9 | 1 |
| ATLS repent | 24 (12) | 5 / 7 | 0 / 0 / 12 / 0 | 19 = 19 | 0 |
| ATLS latepay | 32 (25) | 2 / 5 | 3 / 22 / 0 / 0 | 5 = 5 | 13 |

- **Standard scripts, 8 cells:** 189 demands; **refusals 156 = grievance writes 156**; **part payments 30**; NPC answers 108 = 30 part + 78 refused; human answers 53 refused (scripted) + 25 lapsed.
- **Every NPC refusal came with an empty purse** (0 refusals with money; `npc-refused-with-purse` is a property check). 19, 19, 11 and 24 NPC demands in default idle/refuse/payer/repent, of which 4, 4, 7, 6 were part payments. Money at the NPC demand: 4 of 19 had a purse above 0 (default idle).
- NPC part payments in default idle: p50 35.10, max 67.83 (the whole purse; the purse after is 0, `npc-part-pay-left-purse` is a property check, 0 violations).
- Remaining value at demand, p50 / max: default idle 229.94 / 471.57. (Rev 1: 228.79 / 471.57.)
- Grievance after the write, p50 0.035 (one DEFEAT delta) in every cell; the max is 0.163 (several refusals by one debtor to one demander).
- The `payer` commander is never demanded as a human (rule: it works from t0, so the daily collection pays before 120 ticks of silence). Its NPC debtors are.
- `latepay` repeat demands (16 and 13): a part payment restarts the clock, so a human who pays part each time can be demanded every 120 ticks. That is the rule, and each answer is good faith.
- Debts eligible but undemanded at the end (default idle): debtor captive 2, debtor dead 2, no representative 1.

### 8.2 Refusals under the old rule and the new rule

| | rev 1 (8 standard cells) | rev 2 (8 standard cells) |
|---|---|---|
| NPC answers that paid anything | 0 of 98 | **30 of 108** |
| NPC refusals | 98 | **78** (all with an empty purse) |
| human refusals + lapses | 75 (scripted refusals and lapses) | 78 (53 + 25) |
| refusals = grievance writes | 173 = 173 | **156 = 156** |
| part payments | — | **30** (all NPC) |

NPC refusals fall by 20 (98 to 78) because NPC debtors with something in the purse now pay it. Human refusals and lapses rise by 3 (75 to 78) because the runs diverge after the first NPC payment. The net is 17 fewer refusals. Grievance writes still equal refusals one for one, and a part payment writes none.

### 8.3 Blocks applied and lifted

| cell | refusals (NPC / human) | lifted by t1,200 (NPC / human) | lifted by (collection / verb) | human time to lift p50 / max | still blocked at end | refused < 120 ticks before end | no payment since (silent) |
|---|---|---|---|---|---|---|---|
| default idle | 27 (15 / 12) | 3 (3 / 0) | 3 / 0 | — | 24 | 7 | 10 |
| default refuse | 28 (15 / 13) | 3 (3 / 0) | 3 / 0 | — | 25 | 4 | 14 |
| default payer | 4 (4 / 0) | 0 (0 / 0) | 0 / 0 | — | 4 | 0 | 0 |
| default repent | 31 (18 / 13) | 17 (4 / 13) | 4 / 13 | 7 / 14 | 14 | 6 | 0 |
| default latepay | 14 (14 / 0) | 4 (4 / 0) | 4 / 0 | — | 10 | 4 | 0 |
| ATLS idle | 18 (5 / 13) | 1 (1 / 0) | 1 / 0 | — | 17 | 9 | 7 |
| ATLS refuse | 20 (5 / 15) | 1 (1 / 0) | 1 / 0 | — | 19 | 4 | 14 |
| ATLS payer | 9 (9 / 0) | 3 (3 / 0) | 3 / 0 | — | 6 | 1 | 0 |
| ATLS repent | 19 (7 / 12) | 14 (3 / 11) | 3 / 11 | 6 / 14 | 5 | 3 | 0 |
| ATLS latepay | 5 (5 / 0) | 3 (3 / 0) | 3 / 0 | — | 2 | 1 | 0 |

- **Human blocks lift when the human earns and pays.** `repent` lifted 13 of 13 (default) and 11 of 12 (ATLS; the other was refused in the last 120 ticks). Time from refusal to lift p50 7 / max 14 (default), p50 6 / max 14 (ATLS). In rev 1 (collection-only lift) the default figure was p50 31 / max 40.
- **Human blocks do not lift when the human does nothing** (idle, refuse): 0 of 25 + 28 lifted. This is the rule working as intended. No payment, no lift.
- **NPC blocks lift by the daily collection**: slowly, because a refused NPC row is large and the collection pays at most one day's `workGross` to the **oldest** debt. Many are censored (refused within 120 ticks of the end).
- A "silent" block is one still in place that was refused at least 120 ticks before the end with no payment on any debt since. 10 and 14 (default idle, refuse) and 7 and 14 (ATLS) of them are human commanders who never earn (all but one in each default cell); the one default NPC is `character-11` (seed 2000), purse 0, income 0, same as rev 1. See §8.6.

### 8.4 Who does the block hit? (ruling 2)

**Question.** After ruling 1, NPCs pay and refuse only with an empty purse. Does the block hit mostly the player because of the rules, or because of how the gates are built? Is there any evidence that the existing gates can block an NPC debtor at all?

**Probe.** Counters only (`debtDemandProbe`, never world state). Every NPC-walk step that meets a candidate in a pool is counted by the gate that stops it. The probe `chosen` is counted before the block, and `stop:BLOCK` counts only offers the block alone stopped.

**Evidence 1: offers stopped by the block (all dd runs, 10 cells).** NPC walk **0**. Human-carrier pick **6** (1 default `repent`, 5 ATLS `repent`). Zero for every other script, because an idle or refusing commander has an empty purse and the human pick's purse gate stops it first.

**Evidence 2: flag-off ceiling.** In 13 seeds × 1,200 ticks flag-off (`results/v2/incidence-owes-*.json`), offers to a carrier who owes the buyer's faction: **1 of 1,865 (default)** and **0 of 1,893 (ATLS)**. No debt-keyed block can stop more NPC offers than this. It does not depend on whether NPCs pay or refuse.

**Evidence 3: funnel for NPC debtors, flag-off** (each walk step that meets a candidate who owes the buyer's faction; mode `owes`):

| | in pool | reached | stopped: own-port | walk-skip | gate-score | gate-purse | chosen |
|---|---|---|---|---|---|---|---|
| default, NPC debtors | 6,544 | 6,355 | 4,058 (63.9%) | 1,274 (20.0%) | 974 (15.3%) | 48 (0.8%) | **1** |
| ATLS, NPC debtors | 3,777 | 3,575 | 2,295 (64.2%) | 669 (18.7%) | 583 (16.3%) | 28 (0.8%) | **0** |
| default, every carrier | 322,989 | 299,974 | 183,402 (61.1%) | 72,084 (24.0%) | 42,037 (14.0%) | 260 (0.09%) | 1,865 (0.62%) |
| ATLS, every carrier | 317,792 | 292,434 | 164,632 (56.3%) | 69,697 (23.8%) | 55,580 (19.0%) | 196 (0.07%) | 1,893 (0.65%) |

The rows do not sum to 100% because the walk also skips carriers with an open contract to the buyer (326 in default, 436 in ATLS, all carriers). Gate order in `assessSupplyContract` is travel, purse (only when there is a shortfall), score.

**Evidence 4: funnel for refused NPC debtors, flag-on** (default idle; `results/v2/summary.json`): 986 in the pool, 976 reached, **699 stopped at own-port, 238 at walk-skip (96.0%)**, 38 at gate-score, 1 at gate-purse, **0 chosen, 0 reached the block**. ATLS idle: 261 / 256 / 180 + 76 (100%) / 0 / 0 / 0 chosen, 0 block. `repent`: 1,046 / 1,042 / 775 + 228 (96.3%), 38 score, 1 purse, 0 block (default); 495 / 484 / 352 + 88 (90.9%), 42 score, 2 purse, 0 block (ATLS).

**Reading.**

1. **The existing gates already block almost every NPC debtor, so a debt-keyed block has nothing left to bind.** The walk takes the first acceptable carrier in id order from about 26 candidates. The logistics gates (own-port and walk-skip, which read provisions and location, never money or debts) stop 85.2% of all encounters (default) and 83.9% of the encounters with a debtor. Of the encounters with a **refused** NPC debtor, they stop 96.0% (default idle) and 100% (ATLS idle); 96.3% and 90.9% in `repent`. The rest fall at the money gates (score, purse) and **none reaches the block** (`stop:BLOCK` is 0 in every cell). So the answer to "can the existing gates block an NPC debtor at all" is yes, and they do it for 99.98% of the encounters: 1 chosen of 6,355 (default) and 0 of 3,575 (ATLS).
2. **Debtors lose at the purse gate, which is the one existing gate that reads something a debt changes.** The share stopped by logistics and score is close to everyone's (default score 15.3% against 14.0%). What separates debtors from other carriers is the purse gate: 0.8% of debtor encounters against 0.09%. Only 0.62% of all encounters survive every gate, so that 0.7-point gap is nearly the whole difference (0.016% chosen against 0.62%). A debtor is poorer, and the purse gate stops it where the same encounter for another carrier would have ended in an offer. That is "money", not a debt rule, but it means the block cannot add anything: the carriers it would stop are the ones the purse gate was already stopping.
3. **No existing gate reads a debt or a creditor's grievance.** `assessSupplyContract` reads `carrier.relationships[buyerId]`, travel, purse and score. The grievance a refusal writes (creditor to debtor) is read by no gate that decides who gets an NPC offer. So the grievance is a record; the block is its only effect.
4. **Under ruling 1 the NPC case gets smaller still.** An NPC refuses only with an empty purse, which is the carrier the purse gate stops anyway. A refused NPC debtor is one the walk was almost never going to pick.
5. **Where the block does bind is the human pick, and only when the human has money (6 offers in 2 cells).** That is a rules effect: the player has a purse and a choice, and an NPC with a purse pays. It lands on the player because the NPC walk has nothing for it to stop, not because NPCs and the player were treated differently.
6. **Who holds a block (the rules).** Blocks applied are even: 78 NPC and 78 human refusals over the 8 standard cells. By blocked **ticks** the human share is larger (idle default: 2,305 of 6,710 pair-ticks), because a human that does nothing never lifts its block, while NPCs lift by the collection.

**Verdict.** The block hits mostly the player **in effect** (6 offers, all human; 0 NPC), and that is **because of how the gates are built**, not because of the rules. The rules produce a balanced split of blocked parties (78 NPC and 78 human, a rules result: NPCs pay what they have, the player may not). The gates produce the zero on the NPC side, whether an NPC pays, part-pays or refuses: the flag-off ceiling is 1 offer in 1,865. If the block should reach NPC debtors, it needs a gate that reads it, placed before the logistics gates; that is a new gate and changes the NPC stream (Q1).

### 8.5 Economy against the noise floor

dd against hc, 13 seeds summed (`results/v2/econ.txt`). Noise floor: rev-3 flag-off, 9 purse nudges (`human-contracts/results/rev3/noise-*.jsonl`).

| cell | dd − hc |
|---|---|
| default idle / refuse | offered −15, accepted −16, fulfilled −10, breached −6, claimed +3, captured −3, battles +3, port changes +3, treasury +1,084.20; `relationship-changed` +17 / +18 |
| default payer | offered +4, accepted −7, breached −7, claimed −6, captured −2, battles −5, port changes −7, treasury +1,009.60; `relationship-changed` −34 |
| default repent | offered −15, accepted −24, fulfilled −11, breached −11, cancelled +5, claimed −3, captured +5, port changes −4, treasury +4,260.27 |
| ATLS idle / refuse | offered +7, accepted +5, fulfilled +3, breached +2, claimed −1, captured −3, port changes −1, treasury +329.09; `relationship-changed` +42 / +44 |
| ATLS payer | claimed −3, captured −2, battles −3, port changes −3, treasury −573.31; `relationship-changed` +22 |
| ATLS repent | offered −86, accepted −66, fulfilled −39, breached −23, claimed +26, captured −13, port changes +28, treasury −5,372.61 |

- **Not identical to flag-off any more.** In rev 1, idle, refuse and payer differed from hc only by the grievance writes. Under ruling 1 an NPC that part-pays moves coins from its purse to the creditor's treasury, and the rest of the run diverges (h72 is the same, since the first demand is after tick 72; 13 of 13 per cell). The differences above are small butterfly effects of NPC payments, plus grievance writes.
- **Inside the noise floor,** except (hc and dd arms differ only where stated): default idle/refuse `character-captured` 244 (floor 247–257, 3 below); default repent `contract-breached` 438 (floor 442–463) and treasury 173,893.69 (above the floor maximum 172,452.31); default `latepay` captured 246 (floor 247), treasury 175,136.36 and shortage ticks 14,744 (floor 14,745); ATLS `latepay` fulfilled 759 (floor 763–900). Treasury above the floor is the human's repayments reaching creditor treasuries, a direct effect of those scripts. The `payer` cells are outside the floor in **both** arms (the commander works every tick in both), so that gap belongs to the script and not to the flag.
- The repent and latepay cells compare scripts that differ (the hc arm never refuses or answers a demand, so it never works). Their dd − hc differences are script effects, as in rev 1.

### 8.6 Properties and liveness (10 cells)

| check | result |
|---|---|
| a demand only after ≥ `DEBT_SILENCE_TICKS` of silence since the last payment (or creation) | 0 violations |
| no second demand while one is open, none after a refusal or lapse | 0 violations |
| no open demand past `answerByTick + 1` (uncaptured debtor) | 0 violations |
| no `contract-offered` to a carrier blocked for the buyer's faction (block state at tick start; an offer in the same tick that a pay command cleared the block is counted separately: 3, all `repent`) | 0 violations |
| NPC refuses only with an empty purse | 0 violations |
| an NPC part payment empties its purse | 0 violations |
| no row with `remainingValue ≤ 0` kept | 0 violations |
| grievance writes = refusals | 10 / 10 cells |
| human commands failed | 0 |
| feed lines (debtor view) with a digit, or empty | 0 of 444 rows checked |
| thread texts with a digit | 0 |
| replay every 100 ticks (hc and dd arms) | 3,120 checks, 0 mismatches |
| dd `h72` = hc `h72` (before any demand) | 130 / 130 |

| cell | demand openers | notices (refused / lapsed / paid / lifted) | drops | peak open demand threads | lapse: threads / left request / unread / bad | cross-posts |
|---|---|---|---|---|---|---|
| default idle | 13 | 0 / 12 / 0 / 0 | 0 | 2 | 12 / 12 / 12 / 0 | 1 |
| default refuse | 13 | 13 / 0 / 0 / 0 | 0 | 1 | 0 / 0 / 0 / 0 | 1 |
| default payer | 0 | 0 / 0 / 0 / 0 | 0 | 0 | 0 / 0 / 0 / 0 | 0 |
| default repent | 13 | 13 / 0 / 0 / 13 | 0 | 1 | 0 / 0 / 0 / 0 | 3 |
| default latepay | 28 | 0 / 0 / 1 / 0 | 0 | 3 | 0 / 0 / 0 / 0 | 1 |
| ATLS idle | 15 | 0 / 13 / 0 / 0 | 0 | 4 | 13 / 13 / 13 / 0 | 1 |
| ATLS refuse | 15 | 15 / 0 / 0 / 0 | 0 | 2 | 0 / 0 / 0 / 0 | 1 |
| ATLS payer | 0 | 0 / 0 / 0 / 0 | 0 | 0 | 0 / 0 / 0 / 0 | 0 |
| ATLS repent | 11 | 11 / 0 / 0 / 10 | 3 | 1 | 0 / 0 / 0 / 0 | 1 |
| ATLS latepay | 25 | 0 / 0 / 3 / 0 | 0 | 2 | 0 / 0 / 0 / 0 | 4 |

**Deadlock.** A deadlock candidate is a block still in place at the end, refused at least 120 ticks before the end, with **no payment on any debt** by the debtor since the refusal.

- **NPC:** 1 in default idle and refuse (seed 2000, `character-11`, 91.11 owed, purse 0, no income after the refusal). 0 in `payer`, `repent`, `latepay`. 0 in ATLS. The block stopped 0 of its offers (§8.4), so the block is not what keeps it from paying. It has no income to pay with.
- **Human:** 9 / 13 (default idle / refuse) and 7 / 14 (ATLS), from scripts that never earn. 0 in `payer`, `repent`, `latepay`. A human who earns pays and lifts (§8.3).
- **Verdict:** no permanent deadlock is caused by the block.

### 8.7 The block probe (offers stopped, offers to the human)

| cell | NPC-walk offers stopped | human offers stopped | offers on the lift tick | blocked pair-ticks | human blocked ticks | offers to human hc → dd |
|---|---|---|---|---|---|---|
| default idle | 0 | 0 | 0 | 6,710 | 2,305 | 11→11 |
| default refuse | 0 | 0 | 0 | 9,035 | 3,916 | 11→11 |
| default payer | 0 | 0 | 0 | 895 | 0 | 22→22 |
| default repent | 0 | 1 | 1 | 3,381 | 103 | 11→23 |
| default latepay | 0 | 0 | 0 | 3,062 | 0 | 11→22 |
| ATLS idle | 0 | 0 | 0 | 3,803 | 2,669 | 7→7 |
| ATLS refuse | 0 | 0 | 0 | 6,357 | 4,233 | 7→7 |
| ATLS payer | 0 | 0 | 0 | 1,988 | 0 | 27→27 |
| ATLS repent | 0 | 5 | 2 | 987 | 74 | 7→19 |
| ATLS latepay | 0 | 0 | 0 | 851 | 0 | 7→16 |

- The human is offered more contracts when it works (`repent`, `latepay`, ATLS `payer`): hc → dd 11→23 (default repent), 7→19 (ATLS repent).
- The **6 human offers stopped** are in `repent`, where the commander has the purse for the offer but a refused debt to the buyer's faction. They are the only measured cases where the block changed an outcome.

## 9. Hash and flag

- **Flag-off pins** on `9da4346` with both patches applied (`results/v2/pins-*.txt`, `pins.ts`; also the base arm of all 130 matrix rows):
  - default 1847 `7f76e474/94de9c02`, 2718 `976c40bd/7a3741c9`, 4096 `08943ea5/af6eeaea`;
  - ATLS 1847 `85658e53/5367691c`, 2718 `aa54ada1/faf5798a`, 4096 `e4361ee1/7e93eab2`.

  All six are unchanged. Seeds 5000/9000 (default) and 4000/8000 (ATLS) also match.
- **Human-contracts-on pins** with `debtDemand` absent equal the OER-10 `flagOn` pins in **10 of 10** reference cells (default 1847, 2718, 4096, 5000, 9000; ATLS 1847, 2718, 4096, 4000, 8000). Identical to the rev 1 pins file.
- **Byte neutrality.** Every new event field (`lastPaidTick`, `paid`, `remainingValue` on the demand path, `demandAnswer`, `demandStatus`, `demanderId`) and row field is written only under the flag. The `state.ts` branch deleting an open demand only fires when a demand is present. The probe is a module counter, never world state.
- **npm test:** 766/766 on `9da4346` + `human-contracts/fix.patch` + `debt-demand/fix.patch` (`results/v2/npm-test-9da4346-hc-dd.txt`). Main alone is 759/759 (`results/v2/npm-test-9da4346-main.txt`). The harness tests (`debt-hook.test.ts`, 2; `human-contracts/thread-hook.test.ts`, 3) pass.

## 10. Engineer test plan

`tests/debt-demand.test.ts` is in the patch (6 tests, all passing):

1. Flag-off: no demand events, no new fields, the verb is rejected, capabilities have no verb, and the CLI flag turns it on.
2. A lapse is a refusal: at `answerByTick`, `refusal: "lapsed"`, grievance from the demander, `debtBlocked` true, replay equal.
3. The amount bounds: missing, below `min(1, debt)`, above the debt, above the purse; and `demand-already-queued`.
4. A part payment is good faith: the demand clears, no refusal or grievance, the rest stays owed, `lastPaidTick` moves, no block.
5. A refused debt paid later through the verb: a part payment keeps the block, a full payment lifts it.
6. NPC pays `min(purse, debt)` and refuses only on an empty purse.

To add on the real implementation: the walk skips a blocked carrier (fixture); a human demand while captive; the card fields of §6.1; the thread rule of §6.3 (including the HC pair lookup skipping a `debtId` thread); the daily collection answering an open demand.

## 11. Non-goals

Re-demanding a refused row; debt forgiveness; demands between characters (only faction creditors); a new contract gate (Q1); interest; changing `collectCaptivityDebts`; "ask for work" (human-contracts.md §11.1).

## 12. Open questions for the Lead

1. **The block does not reach NPCs because of the gates (§8.4).** Is that acceptable, with the block meaning mostly "a rule the player is told about"? If the block should also bind NPC debtors, it needs a new gate that reads a debt earlier in the walk, which would change the NPC stream when the flag is on.
2. **A part payment by any route answers an open demand.** The daily collection's payment on an open demand counts as the debtor's good-faith part payment (clears the demand, restarts the clock). Confirm.
3. **A part payment on a refused row keeps the block.** Only a full payment lifts it (ruling 4: "any route that clears the debt in full"). Confirm.
4. **The `debtId` mark on a thread**, and the HC pair lookup skipping marked threads (§6.3). Confirm the storage addition.
5. **The amount floor is `min(1, debt)`** (so a debt under 1 can be paid). Confirm. The NPC rule has no floor: it pays `min(purse, debt)` whenever that is above 0, which can be a few cents.
6. **Keep `latepay` as an extra measurement script?** It is the only script that exercises human part payments (43 in the matrix).
7. **A human who part-pays can be demanded again after 120 more silent ticks** (13 and 16 repeat demands in `latepay`). That follows from ruling 1. Is a cap on repeat demands wanted?

## 13. Reproduce

```bash
git worktree add /workspace/wt-x 9da4346 && cd /workspace/wt-x
git apply docs/design/human-contracts/fix.patch      # OER-10
git apply docs/design/debt-demand/fix.patch          # this revision
bash docs/design/debt-demand/run.sh /tmp/dd          # 8 workers, about 3.5 min
node --experimental-strip-types docs/design/debt-demand/summarize.ts /tmp/dd
SEEDS=1847,2718,4096 node --experimental-strip-types docs/design/debt-demand/pins.ts '{}'
MODE=owes node --experimental-strip-types docs/design/debt-demand/incidence.ts '{}'   # flag-off funnel; MODE=all follows every carrier
node --experimental-strip-types --test docs/design/debt-demand/debt-hook.test.ts docs/design/human-contracts/thread-hook.test.ts
npm test
```

The files are `census.ts`, `measure.ts`, `incidence.ts`, `debt-hook.ts`, `debt-hook.test.ts`, `summarize.ts`, `pins.ts`, `run.sh`, `fix.patch` and `results/`. None is imported by `src/`.

## 14. Changes from rev 1

- NPC rule: pays `min(purse, debt)`, refuses only at purse 0 (was: pays only in full, else refuses).
- Verb: `amount` on `pay`; `pay` also works on a refused row; `refuse` only on an open demand.
- A part payment clears an open demand and restarts the clock; a row can be demanded again after another silence.
- Threads: no pair rule and no caps, one thread per debt, a `debtId` mark, new notices (`debt.paid`, `debt.block-lifted` on any full payment of a refused row), the lapse stays unread.
- CLI flag wired. Probe gains a gate funnel. Harness gains the `latepay` script and lift accounting.

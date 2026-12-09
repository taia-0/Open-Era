# Debt demand: a creditor asks to be paid (OER-11)

Status: **prototype, measured.** Branch `docs/debt-demand`, cut from `main` `0c0f829`. Behind a default-off `TickOptions.debtDemand` flag. The prototype is [`debt-demand/fix.patch`](debt-demand/fix.patch) (8 files, +356 −3, `src/` and `tests/` only). It **stacks on** [`human-contracts/fix.patch`](human-contracts/fix.patch) (OER-10 revision on `docs/human-contracts` `9515bc7`): apply that one first. Nothing is committed to `src/`. All runs are offline, with no AI calls, at $0.

Sources: the Lead's ruling 8 (recorded in human-contracts.md §11) and the §11 sketch. File and line references are to `0c0f829` with both patches applied.

## 1. Summary

- **Rule (ruling 8):** a creditor NPC can demand repayment. If the debtor refuses, two things follow. The creditor gains grievance toward the debtor, written as one `relationship-changed` through the existing `contractRelationship` defeat delta. The creditor's faction also offers the debtor no contracts until the debt is paid, through the two existing contract gates: the NPC carrier walk and the human-carrier pick. There is no new mechanism. The block lifts by itself when the debt row closes, because the existing `debt-repaid` handler removes closed rows.
- **Trigger, derived from measurement:** `DEBT_SILENCE_TICKS = 120`. A demand fires once a debt has gone 120 ticks without a payment. The figure is the pooled p95 of the longest no-payment stretch among captivity debts that were later repaid in full (flag-off, 13 seeds × 1,200 ticks, default and ATLS, n = 121; §3). On that history, 7 of 121 debts that were eventually repaid would have drawn a demand.
- **What the measurement shows:**
  - Over 13 seeds the commander receives **13 demands (default) and 15 (ATLS)**, which is 0–3 per seed (default) and 0–5 per seed (ATLS). NPC debtors receive 18 (default) and 6 (ATLS) under the idle script.
  - **No NPC ever paid a demand in full** (0 of 98 NPC answers across the 8 cells). The NPC answer is effectively always a refusal.
  - **The block almost never binds.** Across all 8 cells it stopped **0 NPC-walk offers**. It stopped human offers only in ATLS with the "repent" script (37), where the working commander has a purse.
  - The flag changes nothing in the economy beyond its own grievance writes, except where the human's script itself differs (§8.4).
  - The human can always clear a block by working: in the repent script, 21 of 22 human blocks lifted; the 22nd was refused in the last 120 ticks of the run.
- **Checks:**
  - 0 property violations in 8 cells (one demand per debt, no demand before the threshold, no stuck demand, no offer to a blocked carrier, feed lines carry no number).
  - Grievance writes equal refusals in every cell.
  - Replay is exact at 2,496 checks.
  - Flag-off pins are unchanged. `npm test` passes 757/757 on `0c0f829` with both patches (753 on main, plus 1 from human-contracts and 3 from debt-demand).
- **Recommendation:** ship behind the flag as specified. Before turning it on, the Lead should rule on Q1 (whether an NPC that cannot pay counts as refusing) and Q2 (the block is nearly inert for NPCs; is that intended?).

## 1.1 Replay check on `0c0f829` (Lead ruling 1, step B of this task)

On `0c0f829` with human-contracts `fix.patch` (OER-10) applied, I re-ran default seed 5000 with the accept-first script. **Replay is exact.**

- There are 0 mismatches at all 12 checks (t100 … t1,200) in each of the base, flag-on and flag-on + hook runs (36 checks). This includes **t1,100**, where rev 3 had diverged (`character-18` `shortMorningStreak`, live 89 against replay 90), and t1,200.
- All 150 run-level checks of the 10 OER-10 cells are exact.
- The raw evidence is on `docs/human-contracts`: `docs/design/human-contracts/results/oer10/parts/default-last-5000.jsonl`, field `replay`.
- Fix #209 (`3a3146d`) closed the rev-3 divergence. This debt-demand matrix adds 2,496 more checks (§8.5), and all are exact.

## 2. What exists today (main `0c0f829`)

- **Debts:**
  - `DebtObligation {id, creditorFactionId, originalValue, remainingValue, incurredTick, reason: "prisoner-release"}` lives on `character.debts` (`types.ts` ~150). It is created at captivity release.
  - `collectCaptivityDebts` (`engine.ts`) runs once per world day (`tick % 6 === 0`). It pays `min(purse, remaining, workGross)` toward the oldest debt as a `debt-repaid` event.
  - `state.ts` (`debt-repaid`) removes a row when `closed`.
- **No overdue concept, no demand, no pay verb.** A human debtor with an empty purse never pays: in the census, 16 human debts per config received 0 payments.
- **Contract gates:**
  - `offerAutonomousSupply` walks NPC carriers (`openSupplyContract`, walk skips, `assessSupplyContract`).
  - Under HUMAN_CONTRACTS, `pickHumanCarrier` picks over `humanCarrierCandidates` when the walk finds no NPC.
- **Relationship write on a contract outcome:** `contractRelationship(from, toId, tick, victory)` (`contracts.ts` ~199). DEFEAT = trust −0.025, respect −0.008, fear +0.018, **grievance +0.035**, obligation +0.015.

## 3. The threshold, derived and not tuned

Census: [`debt-demand/census.ts`](debt-demand/census.ts), flag-off, 13 seeds × 1,200 ticks, default and ATLS. Outputs are in `results/census/`. The pooled figures (`results/census/pooled.json`) use the census quantile rule `floor(p·n)`.

| measure | default | ATLS |
|---|---|---|
| debts (all have a faction creditor) | 139 | 106 |
| human debts / ever paid | 16 / 0 | 16 / 0 |
| NPC debts / never paid | 123 / 15 | 90 / 8 |
| closed by t1,200 | 71 | 50 |
| gap between payments, p50 / p95 / p99 / max | 6 / 24 / 102 / 384 | 6 / 24 / 96 / 334 |
| longest silence of a debt later closed, p50 / p90 / p95 / max | 24 / 102 / 121 / 218 | 18 / 102 / 114 / 334 |
| offers to a carrier who owes the buyer's faction | 1 of 1,865 | 0 of 1,893 |

**Pooled (n = 121 closed debts):** p50 18, p90 102, **p95 120**, p99 218, max 334, and 7 are ≥ 120. I chose the p95 because a debt that eventually repays in full goes that long without a payment only 1 time in 20. The figure comes from what repayment looks like, not from a target demand rate. The last row of the table predicts §8.3: NPC carriers almost never owe the buyer's faction.

## 4. Rules

1. **Flag.** The flag is `TickOptions.debtDemand` (default `false`, `DEBT_DEMAND_DEFAULT`). With the flag off, no new event, no new field and no new command exists, and the pins are byte-identical (§9).
2. **Who can be demanded.** Any living, uncaptured character holding a debt row with:
   - a faction creditor that still exists,
   - `remainingValue > 0`,
   - no demand yet,
   - `tick − (lastPaidTick ?? incurredTick) ≥ DEBT_SILENCE_TICKS`.

   Rows are walked in character-id order. It runs every tick, after `collectCaptivityDebts`.
3. **Who demands.** The creditor faction's **representative**: the living, uncaptured, non-human owner of the faction's lowest-id port (the npc-threads definition, `factionRepresentative`). If there is none, or the representative is the debtor, no demand is made and the row is re-checked each tick. Measured: 5 row-ends with no representative over all cells (§8.1).
4. **One demand per row, ever.** The demand is stored on the row. Paying closes the row (the existing `debt-repaid`). A refusal stays on the row until the row closes.
5. **Answers.**
   - **NPC debtor.** It answers on the tick after the demand. If its purse covers the whole remaining value, it pays in full (`debt-repaid` with `closed: true`, `demandAnswer: "paid"`). Otherwise it **refuses**. Q1 asks whether "cannot pay" should count as a refusal. A captive NPC answers once released.
   - **Human debtor.** The human answers with the new verb `answer-debt-demand {debtId, answer: "pay" | "refuse"}` before `answerByTick = issuedTick + 180`, which is `HUMAN_OFFER_WINDOW_TICKS`, the same window as a contract offer. **Pay must cover the whole remaining value** (otherwise the command is rejected with `insufficient-money`). **An unanswered demand lapses at `answerByTick` and counts as a refusal** (`refusal: "lapsed"`; Q3).
6. **Refusal (ruling 8).** Two events are written.
   - `debt-demand-refused {debtId, debtorId, creditorFactionId, demand}` (actor = debtor, target = creditor faction).
   - One `relationship-changed` (actor = the demander, target = debtor, `trigger: "debt-demand-refused"`) whose relationship is `contractRelationship(demander, debtor, tick, false)`: the existing contract-defeat delta, grievance +0.035. If the demander has died since the demand, no grievance is written; this was measured as 0 cases.
7. **Block (ruling 8, existing gates).** `debtBlocked(carrier, buyerFactionId)` is true when the carrier holds a row with that creditor faction, `remainingValue > 0` and a `refused` demand. It is checked in exactly two places, each **after every other gate**, so the measurement probe counts only offers the block alone stopped:
   - the NPC walk in `offerAutonomousSupply`, just before `chosen = carrier`;
   - `pickHumanCarrier`, just before it returns the human.
8. **Lift.** The block lifts as soon as the row is closed, by any payment: the daily collection, or the pay verb on a still-open demand. Nothing new is needed, because the row is removed. A refused row stays refused. There is no second demand, and no "pay to lift" verb other than the daily collection (Q4).
9. **No amounts in public text.** Feed lines and thread texts name the parties, never the figure. The amount stays on the debt card, which the debtor already sees.

## 5. Data shape

```ts
// types.ts — both fields optional and written only when the flag is on.
interface DebtObligation {
  /* existing fields unchanged */
  lastPaidTick?: number;           // set from debt-repaid.data.lastPaidTick (flag-on only)
  demand?: DebtDemand;
}
interface DebtDemand {
  demanderId: string;              // the representative at issue time
  issuedTick: number;
  answerByTick: number;            // human: issued + 180; NPC: issued + 1
  status: "open" | "refused";      // paid rows are removed, so there is no "paid"
  refusedTick?: number;
  refusal?: "refused" | "lapsed";
}
// PlayerCommand / CommandRequest
{ type: "answer-debt-demand"; debtId: string; answer: "pay" | "refuse" }
```

| Event | actor → target | data | state.ts |
|---|---|---|---|
| `debt-demanded` | demander → debtor | `debtId, debtorId, creditorFactionId, demand` | sets `row.demand` |
| `debt-demand-refused` | debtor → creditor faction | `debtId, debtorId, creditorFactionId, demand` (status refused), `commandId?` | sets `row.demand` |
| `relationship-changed` | demander → debtor | `characterId, trigger: "debt-demand-refused", relationship` | existing case |
| `debt-repaid` (existing) | debtor → creditor faction | flag-on adds `lastPaidTick`, and `demandStatus` / `demanderId` when the row has a demand; the pay verb adds `demandAnswer: "paid"` | existing case; sets `lastPaidTick` only if present |

Commands:
- `submitCommand` rejects the verb with `debt-demands-not-enabled` unless `SubmitOptions.debtDemand` is true. Other rejection codes: `unknown-debt`, `demand-not-open`, `demand-expired`, `invalid-answer`, `demand-already-queued`, `insufficient-money`.
- `commandCapabilities` lists the verb only when the flag is on (`DEBT_DEMAND_COMMAND_TYPES`).
- The prototype does **not** wire the flag into the CLI or dashboard server. Human contracts has its own CLI flag file; adding one here is a follow-up for the Engineer.

## 6. Cards and threads

### 6.1 Debt card (ui-cards-v1 `DebtCard`)

The card exists today for the debtor (own `debts`) and the creditor faction's members (`creditorDebtRows`). Proposed changes, all reading the row:

| field | rule |
|---|---|
| `status` | `"open"` with no demand; `"demanded"` while `demand.status === "open"`; `"refused"` after a refusal or lapse. Paid rows have no card, as today. |
| `actionRequired` | **true** for the debtor while the demand is open and `tick < answerByTick`. This is the first non-order card that sets it, and cards v1 anticipated NT offers setting it. |
| `observedTick` | `demand.issuedTick` while demanded, `demand.refusedTick` once refused, else `incurredTick` as today |
| `detail` (added, closed list) | `demandAnswerByTick`, `refusal` (`"refused"` / `"lapsed"` / null), `blocksContracts: boolean` (= refused and remaining > 0) |
| `parties` | as today, plus the demander as a `character` party when there is a demand |

The amount fields stay where they are: visible to the debtor and the creditor faction, as today.

### 6.2 Feed

- `debt-demanded`: "{demander} demanded that {debtor} repay a debt to {faction}."
- `debt-demand-refused`: "{debtor} refused to repay a debt to {faction}." For a lapse: "{debtor} let a demand to repay a debt to {faction} lapse unanswered."
- No figures appear on either line. 0 lines with a digit over 349 checked rows (§8.5).
- Payload visibility (`visibility.ts`): the debtor and members of the creditor faction. Everyone else sees the sentence with `data` withheld, which is the same rule as `debt-repaid`.

### 6.3 NPC threads (npc-threads caps)

The reference rule is [`debt-demand/debt-hook.ts`](debt-demand/debt-hook.ts). It is harness only. It runs after the npc-threads hook with the same gates in the same order: feed-visible, sender known, pair rule, caps (perSender 9, perPair 3, no receiver cap, per 100 ticks).

| trigger | sender → receiver | template / text (no numbers) | gates |
|---|---|---|---|
| `debt-demanded` on a human | demander → human | `debt.demand`: "{faction} has had nothing from you on your debt for a long while. Pay it in full, or refuse." `awaitsReply` **yes**: the pay/refuse verb answers it | all gates |
| `debt-demand-refused` on a human's debt | demander → human | `debt.refused`: "Then {faction} will offer you no contracts until the debt is paid." / `debt.lapsed`: "You did not answer. {faction} will offer you no contracts until the debt is paid." | **bypass pair rule and caps** (own-matter notice; same treatment as Lead ruling 3 / OER-10 for contract notices) |
| `debt-repaid` that closes a demanded row of a human | demander → human | `debt.block-lifted`: "Your debt is paid. {faction} will deal with you again." / `debt.paid`: "Paid in full. We are square." | bypass (as above) |

- **Request tab.** A demand opener leaves `request` once its demand is no longer open: paid, refused, or lapsed. This is "any close answers it", the same as contract ruling 4. Q5 asks whether a lapse should instead keep the thread in request, as in narrowed ruling 5.
- **Measured** (the idle and refuse scripts, plus repent):
  - Demand openers opened: 12 of 13 (default idle), 13 of 13 (default refuse), 13 of 15 (ATLS idle), 14 of 15 (ATLS refuse).
  - **All 4 drops are `pair-open`.** In each case, a second demand from the same representative arrived while the first demand's opener was still unanswered (two debts to one faction; Q6).
  - Notices were never dropped.
  - The open demand threads in the request tab peaked at 2.
  - 0 thread texts contain a digit.

## 7. Failure cases

| case | behaviour |
|---|---|
| Debtor cannot pay in full | NPC: refuses (Q1). Human: the pay verb is rejected (`insufficient-money`), so the human must refuse or let the demand lapse. The block then holds until the daily collection closes the row, which needs income: the human's `work` action is one source. |
| Human never acts (idle) | The demand lapses, then refusal, grievance and block follow. The block stays until the run ends, because an idle human never earns. 9 of 12 lapsed human blocks (default) and 7 of 13 (ATLS) were still in place ≥ 120 ticks before the end with no payment. |
| Debtor captured with an open demand | A captive NPC answers after release. A captive human cannot submit (`character-captive`), and the demand lapses at `answerByTick`. 1 row in default stayed eligible because its debtor was captive. |
| Creditor faction gone | No demand, no answer. The row is ignored, as the collection already ignores it. |
| No representative / representative is the debtor | No demand; re-checked each tick (5 row-ends over all cells). |
| Demander dies before a refusal | The refusal and block still apply. No grievance is written (no one to hold it). Measured: grievance writes = refusals in every cell, so 0 such cases. |
| Two debts to one faction | Two demands, two blocks on one faction (same effect). The second thread opener can be dropped by the pair rule (§6.3). |
| Permanent block (deadlock) | The block removes only the creditor faction's offers. Other income (other factions, the `work` action, the daily collection) is untouched. §8.3 shows the block never removed an NPC offer, so it cannot be what keeps an NPC from paying. |

## 8. Measurement

Harness: [`debt-demand/measure.ts`](debt-demand/measure.ts), run by [`run.sh`](debt-demand/run.sh) on `0c0f829` with both patches applied: 13 seeds × 1,200 ticks, default and ATLS (`alliances, portTransfer, lifecycle, secessionAftermath`), offline.

Per seed there are three arms:
- **base**: flag-off;
- **hc**: `humanContracts` on, `debtDemand` off;
- **dd**: both on.

The arms run under each of four commander scripts. The commander never answers contract offers.
- `idle`: never answers a demand and never works.
- `refuse`: answers every demand "refuse".
- `payer`: works every tick while docked and pays a demand when the purse covers it.
- `repent`: refuses, then works every tick once blocked.

Both hooks run in hc and dd. Raw rows are in `results/v1/{default,atls}.jsonl`; the summary is `results/v1/summary.json` (`summarize.ts`).

### 8.1 Demands, answers, grievance

| cell (13 seeds) | demands (human) | NPC: paid / refused | human: paid / refused / lapsed | refusals = grievance writes | first demand tick |
|---|---|---|---|---|---|
| default idle | 31 (13) | 0 / 18 | 0 / 0 / 12 | 30 = 30 | 597 |
| default refuse | 31 (13) | 0 / 18 | 0 / 13 / 0 | 31 = 31 | 597 |
| default payer | 10 (0) | 0 / 10 | — | 10 = 10 | 738 |
| default repent | 30 (10) | 0 / 20 | 0 / 10 / 0 | 30 = 30 | 597 |
| ATLS idle | 21 (15) | 0 / 6 | 0 / 0 / 13 | 19 = 19 | 455 |
| ATLS refuse | 21 (15) | 0 / 6 | 0 / 15 / 0 | 21 = 21 | 455 |
| ATLS payer | 10 (0) | 0 / 10 | — | 10 = 10 | 787 |
| ATLS repent | 22 (12) | 0 / 10 | 0 / 12 / 0 | 22 = 22 | 455 |

- Human demands per seed (idle): default `1,0,1,2,3,0,1,2,1,0,1,0,1`; ATLS `0,0,1,1,2,5,2,1,1,0,1,0,1`.
- The payer commander is never demanded, because working from t0 lets the daily collection pay its debts before 120 ticks of silence.
- Remaining value at demand, p50 / max: 228.79 / 471.57 (default idle) and 128.28 / 460.04 (ATLS idle).
- Grievance after the write, p50 0.035 in every cell: one DEFEAT delta.
- Debts that were eligible but undemanded at the end, idle default: debtor dead 2, captive 1, no representative 1.
- In idle, demands exceed answers by 1 (default) and 2 (ATLS). Those demands were still open at t1,200, inside their answer window (the stuck-demand check found none past it).

### 8.2 Blocks applied and lifted

| cell | refusals | lifted by t1,200 | human lifted / refused | time to lift p50 / max (all) | still blocked at end | of which refused < 120 ticks before end | of which debtor paid since refusal |
|---|---|---|---|---|---|---|---|
| default idle | 30 | 3 | 0 / 12 | 293 / 376 | 27 | 8 | 12 |
| default refuse | 31 | 3 | 0 / 13 | 293 / 376 | 28 | 5 | 12 |
| default payer | 10 | 4 | — | 171 / 221 | 6 | 2 | 6 |
| default repent | 30 | 13 | **10 / 10** (p50 31, max 40) | 33 / 353 | 17 | 7 | 14 |
| ATLS idle | 19 | 1 | 0 / 13 | 375 / 375 | 18 | 10 | 4 |
| ATLS refuse | 21 | 1 | 0 / 15 | 375 / 375 | 20 | 5 | 4 |
| ATLS payer | 10 | 3 | — | 113 / 361 | 7 | 1 | 6 |
| ATLS repent | 22 | 14 | **11 / 12** (p50 20, max 68) | 29 / 185 | 8 | 6 | 8 |

- NPC blocks lift slowly. A refused NPC row is typically large, and the collection pays at most one day's `workGross` toward the **oldest** debt. Many refusals also come late in the run (first demand t455–t787), so most NPC blocks are censored at t1,200, not stuck.
- The one ATLS repent human block still in place was refused after t1,080.

### 8.3 Does the block bind? (probe)

The probe counts offers that passed every other gate and were stopped only by the block.

| cell | NPC-walk offers stopped | human offers stopped | blocked pair-ticks | human blocked ticks | offers to human hc → dd |
|---|---|---|---|---|---|
| default idle / refuse / payer / repent | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 6,870 / 9,195 / 1,710 / 3,703 | 2,297 / 3,908 / 0 / 254 | 11→11 / 11→11 / 22→22 / 11→25 |
| ATLS idle / refuse / payer / repent | 0 / 0 / 0 / 0 | 0 / 0 / 0 / **37** | 3,894 / 6,448 / 2,212 / 1,367 | 2,669 / 4,233 / 0 / 280 | 7→7 / 7→7 / 27→27 / 7→21 |

- **The block never stopped an NPC offer** in 104 dd runs. This matches the census: 1 of 1,865 flag-off offers went to a carrier owing the buyer's faction.
- It stopped human offers only when the human had a purse (repent, ATLS, 37). In the other cells the probe sits after the human-carrier purse gate, and those commanders have no purse.
- So the block is mostly a rule the player is told about (card and thread), not a measurable economic effect. Q2.

### 8.4 Economy against the noise floor

| cell | economy dd vs hc |
|---|---|
| idle, refuse, payer (6 cells) | **identical** in every counted total (offered, accepted, fulfilled, breached, cancelled, claimed, captured, battles, treasury, port changes, shortage ticks), except `relationship-changed`, which rises by exactly the refusal count (+30, +31, +10; +19, +21, +10) |
| repent, default | +35 offered, +20 fulfilled, −5 breached, +2 claimed, +4 captured, treasury +3,506.51, +1 port change |
| repent, ATLS | −57 offered, −35 fulfilled, −8 breached, +30 claimed, −4 captured, treasury −2,640.95, +34 port changes |

- In the repent cells the scripts differ: the hc arm never refuses, so it never works.
- Against the rev-3 noise floor (flag-off, 9 purse nudges; `human-contracts/results/rev3/noise-*.jsonl`):
  - **Default repent:** offered 1,911 (floor 1,846–1,916), fulfilled 869 (835–869), breached 444 (442–463), claimed 684 (671–702), captured 251 (247–257) and ports 712 (699–729) are inside the floor. **Treasury 173,139.93 is above the floor maximum 172,452.31.** That is the commander's own repayments flowing into creditor treasuries, a direct effect of the script, not chaos.
  - **ATLS repent:** everything is inside the floor except **claimed 527 (floor 491–526)**, which is 1 above.

### 8.5 Properties and liveness (all 8 cells)

| check | result |
|---|---|
| one demand per debt | 0 violations |
| no demand before `DEBT_SILENCE_TICKS` of silence | 0 violations |
| no open demand past `answerByTick + 1` (uncaptured debtor) | 0 violations |
| no `contract-offered` to a carrier blocked for the buyer's faction (block state at tick start) | 0 violations |
| grievance writes = refusals | 8 / 8 cells |
| feed lines (debtor view) with a digit, or empty | 0 of 349 rows |
| thread texts with a digit | 0 |
| replay every 100 ticks (hc and dd arms) | 2,496 checks, 0 mismatches |
| dd `h72` = hc `h72` (flag-on, before any demand) | 104 / 104 |

**Deadlock.** I define a deadlock candidate as a row still blocked at the end, refused at least 120 ticks before the end, where the debtor has made **no payment on any debt** since the refusal. The collection pays the oldest debt first, so a payment on another row counts as progress.

- **NPCs:** 1 debtor in default (seed 2000, `character-11`, appearing in idle, refuse and repent). It had 0 income after the refusal. The block stopped 0 of its offers (§8.3), so the block is not what keeps it from paying.
- **ATLS NPCs:** 0.
- **Humans:** 9 / 13 (default idle / refuse) and 7 / 14 (ATLS), all from scripts that never earn. Repent: 0.
- **Verdict:** no permanent deadlock is caused by the block. A human who earns always clears it (21 of 22, with the remaining one censored).

## 9. Hash and flag

- **Flag-off pins** on `0c0f829` with both patches applied (`pins.ts`, `results/v1/pins-*.txt`; also the base arm of all 104 matrix rows):
  - default 1847 `7f76e474/94de9c02`, 2718 `976c40bd/7a3741c9`, 4096 `08943ea5/af6eeaea`;
  - ATLS 1847 `85658e53/5367691c`, 2718 `aa54ada1/faf5798a`, 4096 `e4361ee1/7e93eab2`.

  These are unchanged. Seeds 5000/9000 (default) and 4000/8000 (ATLS) also equal the OER-10 references.
- **Human-contracts-on pins** with `debtDemand` absent equal the OER-10 `flagOn` pins in all 10 reference cells (default 1847, 2718, 4096, 5000, 9000; ATLS 1847, 2718, 4096, 4000, 8000). So the patch is neutral with its flag off, with or without HUMAN_CONTRACTS.
- **Byte neutrality mechanism.** Every new event field (`lastPaidTick`, `demandStatus`, `demanderId`) and every row field is written only under the flag. `state.ts` sets `lastPaidTick` only when the event carries it. The probe (`debtDemandProbe`) is a module counter, never world state.
- **npm test:** 757/757 on `0c0f829` + human-contracts `fix.patch` + debt-demand `fix.patch` (`results/v1/npm-test-0c0f829-hc-dd.txt`). Main alone is 753/753 (`results/v1/npm-test-0c0f829-main.txt`).

## 10. Engineer test plan

`tests/debt-demand.test.ts` is in the patch (3 tests).
- Flag-off: no demand events, no new fields, verb rejected, capabilities without the verb.
- Seed 2718 idle:
  - the demand fires at ≥ 120 ticks of silence;
  - the lapse lands at `answerByTick` with `refusal: "lapsed"`;
  - grievance is written from the demander;
  - `debtBlocked` is true;
  - the feed line has no digit;
  - replay is equal.
- Pay closes the row (no block); refuse blocks; pay with a short purse is rejected with `insufficient-money`.

To add on the real implementation:
- an NPC pays in full when its purse covers the debt (no seed did so in 1,200 ticks; needs a fixture);
- the walk skips a blocked carrier (fixture: a carrier owing the buyer's faction with a refused demand);
- the block lifts on the collection's closing payment;
- captive human lapse;
- the CLI/dashboard flag wiring;
- the card fields of §6.1;
- the thread rule of §6.3 if adopted into the hook.

## 11. Non-goals

- Partial payment on demand.
- Re-demanding a refused row.
- Debt forgiveness.
- Demands between characters (only faction creditors).
- Any new contract gate mechanism.
- Interest.
- Changing `collectCaptivityDebts`.
- "Ask for work" (a separate future slice, human-contracts.md §11.1).

## 12. Open questions for the Lead

1. **Is "cannot pay in full" a refusal?** Every NPC answer was a refusal (98 of 98), because NPC purses never covered the remaining value (p50 at demand 228.79 default, 128.28 ATLS). Alternatives:
   - (a) keep as is;
   - (b) an NPC that pays something every day counts as paying, and its demand is withdrawn;
   - (c) demand only what one day's collection could pay.
2. **The block is nearly inert for NPCs** (0 NPC-walk offers stopped in 104 runs). Is a block that mainly reaches the player, through the card and thread, what ruling 8 intends? Or should it also cover something NPCs do use (for example, standing orders from the creditor faction)? The latter would be a new gate, which ruling 8 excludes.
3. **Should a lapse count as a refusal** (it does here, grievance included)? Or should an unanswered human demand only block, with no grievance?
4. **Lift only by closing the row.** A human who wants to lift sooner can only use the pay verb while the demand is open. Should a refused row accept a full payment through the verb later? That is a small extension of the same verb.
5. **Request tab:** should a lapsed demand opener leave `request`? It does here ("any close", contract ruling 4). The alternative keeps it until the player writes, which is narrowed ruling 5.
6. **Two debts to one faction:** the second demand's opener is dropped by the pair rule (4 times, in 3 cells). Should demands bypass the pair rule like own-matter notices, or should one opener cover all the debtor's rows with that faction?
7. **Threshold:** keep `DEBT_SILENCE_TICKS = 120` (pooled p95), or use per-config p95 (default 121, ATLS 114)? The difference changes no rule.

## 13. Reproduce

```bash
git worktree add /workspace/wt-x 0c0f829 && cd /workspace/wt-x
git apply <docs/human-contracts>/docs/design/human-contracts/fix.patch   # OER-10, 9515bc7
git apply docs/design/debt-demand/fix.patch
cp -r <docs/debt-demand>/docs/design/debt-demand docs/design/            # harness files
bash docs/design/debt-demand/run.sh /tmp/dd                              # 8 workers, ~3.5 min
node --experimental-strip-types docs/design/debt-demand/summarize.ts /tmp/dd
SEEDS=1847,2718,4096 node --experimental-strip-types docs/design/debt-demand/pins.ts '{}'
node --experimental-strip-types docs/design/debt-demand/census.ts '{}'  # on unpatched 0c0f829
npm test
```

The files are `census.ts`, `measure.ts`, `debt-hook.ts`, `summarize.ts`, `pins.ts`, `run.sh`, `fix.patch` and `results/`. None is imported by `src/`.

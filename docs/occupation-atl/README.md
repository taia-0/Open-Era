# Occupation on ATL: why 2c fails on the standard seeds

Status: diagnosis done, proposal measured (sections 6-8). Branch docs/occupation-atl, cut from main 4baca93. Offline, $0, no AI.

## 1. Reproduction (13 standard seeds × 1,200 ticks, scripts/occupation-sweep.ts unchanged)

| Run | 2c at the flip (harsh ≥ t2 vs benign < t1, flip-back ≤ 120) | 4a secession median off / on | Verdict |
|---|---|---|---|
| all layers off + occupation (control) | 105/141 = 0.745 vs 80/134 = 0.597 | 2 / 1 | PASSED |
| CHECK_ATL=1 (ATL + occupation) | 74/147 = 0.503 vs 65/117 = 0.556 | 3 / 1 | FAILED (2c, 4a) |

Raw: raw/sweep-alloff.txt, raw/sweep-atl.txt. The Lead's "secession median 3 vs 1" is item 4a (ATL baseline 3 vs ATL+occupation 1), not a harsh/benign figure.
The harness diag.ts reproduces both 2c readings exactly (raw/holds-O.jsonl, raw/holds-OATL.jsonl); replay checked every 100 ticks: 0 mismatches.

## 2. Bisect by layer (13 standard seeds)

| Arm | 2c harsh vs benign | RD |
|---|---|---|
| O | 105/141 (0.745) vs 80/134 (0.597) | +0.148 |
| O+A | 90/131 (0.687) vs 78/120 (0.650) | +0.037 |
| O+T | 81/155 (0.523) vs 73/128 (0.570) | −0.048 |
| O+L | 87/134 (0.649) vs 84/120 (0.700) | −0.051 |
| O+A+T+L | 74/147 (0.503) vs 65/117 (0.556) | −0.052 |

Port transfer differs from O by one event per seed: world-government buys verdant-cay at t24 (t48 on 9000) for 840. That single purchase moves every seed's hash by t72, and 2c flips sign. That is the first sign the check reads trajectory sampling, not an occupation mechanism.

## 3. Fresh seeds: 2c is not reversed under ATL

Four fresh 13-seed sets (11000–62000 by thousands), same harness, replay every 100 ticks (0 mismatches in 3,120 checks).

| Set | O RD | O pass | OATL RD | OATL pass |
|---|---|---|---|---|
| standard | +0.148 | yes | −0.052 | no |
| 11000–23000 | +0.015 | yes | +0.076 | yes |
| 24000–36000 | +0.033 | yes | +0.075 | yes |
| 37000–49000 | +0.170 | yes | +0.091 | yes |
| 50000–62000 | −0.010 | **no** | +0.197 | yes |

Pooled over 65 seeds, seed bootstrap (4,000 draws) 90 % interval:

| Arm | harsh | benign | RD | p05 | p95 | share > 0 |
|---|---|---|---|---|---|---|
| O | 506/789 (0.641) | 400/701 (0.571) | +0.071 | +0.015 | +0.123 | 0.975 |
| O+T | 457/843 (0.542) | 367/720 (0.510) | +0.032 | −0.026 | +0.084 | 0.83 |
| O+L | 475/778 (0.611) | 434/692 (0.627) | −0.017 | −0.075 | +0.041 | 0.319 |
| O+A+T+L | 379/701 (0.541) | 292/623 (0.469) | +0.072 | +0.016 | +0.124 | 0.977 |

**Reading:** under the shipped ATL defaults the 2c effect is the same size as with occupation alone (+0.072 vs +0.071). The 13-seed gate is underpowered: the effect is about one 13-seed spread wide, and occupation alone fails it on one fresh set out of four.


## 4. Mechanism: what the 13-seed 2c actually compares (standard seeds)

**Who is in each bucket.** Harsh holds (last H ≥ t2) are mostly free-tide occupying world-government ports; benign holds (last H < t1) are mostly world-government occupying free-tide ports, plus holds whose previous faction is a small seceded faction.

| Arm | harsh: WG port held by FT | benign: FT port held by WG |
|---|---|---|
| O | 83 of 141 | 60 of 134 |
| O+A+T+L | 79 of 147 | 60 of 117 |

So the pooled 2c is largely world-government's retake rate against free-tide's. Flip-back ≤ 120 over **all** ended holds of each pair:

| Arm | WG retakes its port from FT | FT retakes its port from WG |
|---|---|---|
| O | 97/135 = 0.72 | 97/136 = 0.71 |
| O+A | 88/137 = 0.64 | 91/126 = 0.72 |
| O+T | 97/164 = 0.59 | 93/139 = 0.67 |
| O+L | 106/154 = 0.69 | 115/146 = 0.79 |
| O+A+T+L | 89/159 = 0.56 | 89/138 = 0.64 |

On the standard seeds, ATL lowers world-government's retake rate (0.72 → 0.56) more than free-tide's (0.71 → 0.64). Because harsh holds are mostly world-government's lost ports, the harsh bucket's rate falls with it.

**Within the same world and the same faction pair** (Mantel–Haenszel risk difference, strata = seed × previous→occupying faction class), harsh minus benign is never negative on the standard seeds: O +0.027, O+A +0.033, O+T +0.001, O+L +0.017, O+A+T+L +0.065. The large O-alone pooled gap (+0.148) is mostly composition between seeds and faction pairs.

**Layer channels (event counts, 13 standard seeds):**
- Port transfer: exactly one purchase per seed, world-government buys verdant-cay at t24 (t48 on 9000) for 840 money. No purchase touches an occupied port (0 holds with a purchase). Its effect is on the trajectory: a different world-government treasury and port count from t24, and every seed's hash differs from O by t72.
- Lifecycle: 77 retirements, 50 returns, 22 promotions (O+L); 68 / 34 / 17 (O+A+T+L). The previous faction loses a member to retirement during 23 of 134 harsh holds against 7 of 120 benign holds (O+L), and 24 of 147 against 14 of 117 (O+A+T+L).
- Secession as an exit: harsh holds that end by the port seceding (designed effect 1 of occupation.md §2: harsh drift opens the ≤ 55 secession gate) rise from 8 (O) to 14 (O+T), 11 (O+L) and 23 (O+A+T+L). 2c counts them as "no flip-back".
- 2b still holds under ATL (defectors per retake 1.169 harsh vs 0.080 benign), so the defection channel works.

**Culprit, stated plainly.** No ATL interaction reverses the 2c ordering in the shipped set. The 65-seed effect under ATL (+0.072) equals occupation alone (+0.071). The standard-seed failure comes from the 13-seed check being a between-faction comparison: on those 13 seeds, ATL's early world-government purchase and lifecycle's retirements happen to cut world-government's retake rate, and harsh holds are mostly world-government ports. On the four fresh sets, the same O+A+T+L passes 4 of 4. The one layer with a pooled weakening is lifecycle on its own (O+L, 65 seeds: −0.017, 90 % interval −0.075 to +0.041). O+L is not a shipped set, and alliances and port transfer offset it under ATL.

## 5. Proposal: a test correction, not a model change

Model or test? occupation.md §5 item 2 says harsh occupations "show more local resistance than benign ones", and §10.1 ruling 2 gates 2c when n ≥ 10. The 65-seed data show the effect is there under ATL at the same size, so the model isn't wrong. What's wrong is the test's sample: on 13 seeds, the effect (~0.07) is about one 13-seed spread wide (O-alone RD over five 13-seed sets: +0.148, +0.015, +0.033, +0.170, −0.010), so the gate fails by chance on any layer change.

**Change** (patch c2-65-seeds.patch, scripts/occupation-sweep.ts only, no src change, no hash change):
- 2c is gated over 65 seeds: the 13 sweep seeds plus 11000–62000 by thousands (flag-on runs only for the extra 52). Tertiles come from the same pool. The rule is unchanged: harsh rate > benign rate when n ≥ 10.
- The 13-seed 2c is still printed, as information only.
- The 65 is not tuned to a target. It is the smallest pool in this study whose 90 % seed-bootstrap interval for O alone excludes 0 (+0.015 to +0.123). Five 13-seed sets give one sign failure under O alone.

## 6. Measured result of the correction

Patched sweep (c2-65-seeds.patch applied to a scratch copy of scripts/occupation-sweep.ts on 4baca93). Output: raw/patched-sweep-alloff.txt, raw/patched-sweep-atl.txt. Its 65-seed numbers match analyze.ts exactly.

| Item | All layers off + occupation | CHECK_ATL=1 (ATL + occupation) |
|---|---|---|
| 2c at the flip, 65 seeds (gated) | 506/789 (0.641) vs 400/701 (0.571): pass | 379/701 (0.541) vs 292/623 (0.469): **pass** |
| 2c at the flip, 13 seeds (info) | 105/141 vs 80/134 | 74/147 vs 65/117 |
| 2a upkeeps only | pass | pass (harsh 1.238 vs benign −0.898) |
| 2b defectors per retake | pass (1.222 vs 0.024) | pass (1.169 vs 0.080) |
| Liveness, 3, 4b, 5, 7a, 7b | pass | pass |
| 4a secession median within ±1 | pass (2 / 1) | **fail (3 / 1)** |
| Overall | PASSED | FAILED, on 4a only |

The correction fixes 2c and moves nothing else; every other item reads exactly as on unpatched main. 4a is a separate item, and I did not diagnose it (see §8).

## 7. Pins, tests and replay

- The patch touches scripts/occupation-sweep.ts only. No src change and no hash change.
- npm test on 4baca93 with the patch applied: **774 / 774 pass**, including tests/occupation.test.ts, which asserts the all-layers-off pins 7f76e474 / 94de9c02, 976c40bd / 7a3741c9, 08943ea5 / af6eeaea and the every-layer-off pins. Typecheck was not run (no tsc on the box).
- Replay every 100 ticks (diag.ts, replayWithSilentStarts against the live world): 0 mismatches in every arm. That is 156 checks per 13-seed arm (O, O+A, O+T, O+L, O+A+T+L) and 624 more per arm on the fresh sets (O, O+T, O+L, O+A+T+L).

## 8. Not run, and open questions for the Lead

Not run:
- The ATL-without-occupation and all-off baselines on the fresh seed sets were started, then stopped to free the loaded box. So 4a's noise on fresh seeds is **not measured**. On the fresh sets, occupation-on secession medians are O 1 / 4 / 2 / 3 and O+A+T+L 2 / 3 / 2 / 3, but there are no baselines to compare them with.
- No causal manipulation test (for example, the world-government treasury debit without the purchase).
- No typecheck.

Questions:
1. Accept the test correction: 2c gated over 65 seeds, with the 13-seed reading kept as information?
2. 4a under ATL: the ATL baseline median is 3 against 1 with occupation (O alone: 2 against 1). It is a ±1 band on the median of 13 small integers. Should I measure its noise on fresh seeds next, the same way as 2c?
3. O+L (lifecycle without alliances or port transfer) is the only arm whose 65-seed 2c is centred below 0 (−0.017, interval −0.075 to +0.041). It is not a shipped set. Should I look into it, given that the previous faction loses a member to retirement during 3× more harsh holds than benign ones?
4. Should 2c become a within-world, within-pair comparison (seed × previous→occupier strata), so it stops reading faction strength? That reading is positive in every arm on the standard seeds (+0.001 to +0.065). I measured it only as a diagnostic, not as a gate.

## 9. After #220 (Lead calls)

- **Call 1 (accepted):** the 65-seed 2c gate. Typecheck with the repo's own TypeScript (npm ci, npx tsc --noEmit, which includes src, tests and scripts): main 3639b7d alone, exit 0, no errors. Main with c2-65-seeds.patch applied, exit 0, no errors. No fix was needed.
- **Watch item (call 3):** lifecycle-only (O+L) 2c over 65 seeds is −0.017 (90 % seed-bootstrap interval −0.075 to +0.041). It is not a shipped set, and alliances and port transfer offset it under ATL (+0.072).
- **Call 4:** the within-world, within-faction-pair comparison (Mantel–Haenszel risk difference over strata seed × previous>occupying faction class, same 65-seed pool and tertiles) is folded into c2-65-seeds.patch. The sweep prints it next to the pooled gate and stores it in --json as measurement.c2strata. It is reported only and never gates.

- **Tests:** npm test with the updated patch applied: 774 / 774 pass (raw/npm-test-patched-2.log).

## 10. Call 2: item 4a (secession median), protocol written before the ATL result was read

4a asks that the 13-seed median of secessions per run with occupation on be within ±1 of the same median with it off. On the standard seeds: all-off 2 vs occupation 1 (pass); ATL 3 vs ATL+occupation 1 (fail).

Protocol, fixed in this commit before the fresh ATL baseline is run:
1. Statistic: D = median over seeds of secessions (occupation on) − median (occupation off), same seeds in both arms. Seed bootstrap: resample seeds with replacement, both arms together (paired), 4,000 draws, fixed LCG, 90 % interval.
2. Pools are cumulative in a fixed order: the 13 standard seeds, then +11000–23000, +24000–36000, +37000–49000, +50000–62000 (13, 26, 39, 52, 65 seeds).
3. **Pool size is chosen on the control alone** (all layers off vs occupation alone): the smallest pool whose 90 % interval for D lies entirely inside [−1, +1] or entirely outside it. The ATL pair is then read at that pool size, and only then.
4. If the ATL reading at that size is inside [−1, +1], the 13-seed failure is noise and the gate gets the same fix as 2c. If it is outside, the shift is real, and I bisect by layer.

### 10.1 Control result (read first): all layers off vs occupation alone

| Seeds | median off / on | D | 90 % interval | settled | mean off / on | seeds with ≥ 1 secession off / on |
|---|---|---|---|---|---|---|
| 13 | 2 / 1 | −1 | −3 to 0 | no | 2.385 / 1.154 | 12 / 8 |
| 26 | 2 / 1 | −1 | −2.5 to −0.5 | no | 2.615 / 1.308 | 23 / 17 |
| 39 | 2 / 1 | −1 | −2 to 0 | no | 2.718 / 1.949 | 35 / 28 |
| 52 | 3 / 1.5 | −1.5 | −2 to 0 | no | 2.75 / 1.865 | 48 / 36 |
| 65 | 3 / 2 | −1 | −2 to 0 | no | 2.892 / 2.062 | 61 / 45 |

Replay on these fresh runs: 0 mismatches in 1,248 checks.

**No pool up to 65 settles the control.** Occupation alone really lowers secessions by about one per run (mean −0.83 at 65 seeds). That sits on the ±1 edge, so the interval for the median difference straddles −1 at every size. A larger pool narrows the interval around a value at the boundary but cannot move it off. This is not sampling noise: 4a's ±1 band on a median of small integers sits on top of a real effect of about −1.

Deviation from the protocol, recorded before the ATL baseline finished: since no size settles the control, the ATL pair is read at the largest pool, 65, and judged against the control at the same size (the difference of the two D values, paired by seed), not against the ±1 band.

### 10.2 ATL result and verdict

ATL world without occupation vs ATL + occupation, same pools (a4.ts):

| Seeds | median off / on | D | 90 % interval | mean off / on | seeds with ≥ 1 secession off / on |
|---|---|---|---|---|---|
| 13 | 3 / 1 | −2 | −4 to +3 | 2.846 / 2.077 | 11 / 7 |
| 26 | 3 / 2 | −1 | −3 to 0 | 3.308 / 2.077 | 24 / 17 |
| 39 | 3 / 2 | −1 | −3 to 0 | 3.359 / 2.205 | 36 / 25 |
| 52 | 3 / 2 | −1 | −2.5 to 0 | 3.212 / 2.212 | 46 / 34 |
| 65 | 3 / 2 | −1 | −2 to 0 | 3.231 / 2.338 | 58 / 45 |

Replay on these fresh runs: 0 mismatches in 1,248 checks.

Occupation's effect under ATL against the control, 65 seeds, paired seed bootstrap (a4-did.ts):

| | control (off → occupation) | ATL (ATL → ATL + occupation) | ATL − control |
|---|---|---|---|
| median D | −1 (−2 to 0) | −1 (−2 to 0) | 0 (−1 to +2) |
| mean change per run | −0.831 (−1.277 to −0.369) | −0.892 (−1.338 to −0.354) | −0.062 (−0.738 to +0.615) |

**Verdict: the 13-seed 4a failure under ATL is noise. No ATL interaction is involved.** Occupation lowers secessions by the same amount with or without ATL (about 0.85 per run, difference −0.06). The −2 on the standard seeds lies inside a 13-seed interval of −4 to +3. So no layer bisect is needed. The real occupation effect (about −0.85, interval reaching past −1) sits on 4a's ±1 edge, so the median band stays marginal at any pool size.

**Proposal (same style as 2c):** gate 4a over the same 65-seed pool with the rule unchanged (|median on − median off| ≤ 1), keeping the 13-seed reading as information. At 65 seeds both control and ATL read D = −1 and pass. The patch (c2-65-seeds.patch) runs the 52 extra seeds in both modes once and reads 2c and 4a from them. This passes at the boundary. Whether ±1 is still the right tolerance, given a real effect of about −0.85, is a design call for the Lead.

### 10.3 Measured: patched sweep with both 65-seed gates (raw/patched3-sweep-*.txt)

| | all layers off + occupation | CHECK_ATL=1 |
|---|---|---|
| 2c, 65 seeds (gated) | 506/789 (0.641) vs 400/701 (0.571): pass | 379/701 (0.541) vs 292/623 (0.469): pass |
| 2c within world and faction pair (diagnostic) | RD +0.004 (138 strata, 982 holds); pooled +0.071 | RD +0.149 (163 strata, 1,074 holds); pooled +0.072 |
| 4a, 65 seeds (gated) | off 3 / on 2: pass (13 seeds: 2 / 1) | off 3 / on 2: pass (13 seeds: 3 / 1) |
| All other items | pass | pass |
| Overall | **PASSED** | **PASSED** |

### 10.4 Checks

- Typecheck (npx tsc --noEmit, repo TypeScript, src + tests + scripts): main 3639b7d exit 0; main + final patch exit 0. The docs/occupation-atl/*.ts harness files also typecheck under strict (exit 0).
- npm test with the final patch applied: 774 / 774 (raw/npm-test-patched-3.log), including the flag-off pin test (7f76e474 / 94de9c02, 976c40bd / 7a3741c9, 08943ea5 / af6eeaea). The patch touches scripts/occupation-sweep.ts only, so no hash moves.
- Replay every 100 ticks: 0 mismatches on the new fresh runs (all-off and ATL baselines, 52 seeds each: 1,248 checks), on top of the earlier 0 / 3,276.

### 10.5 Open questions

1. 4a passes at 65 seeds only at the boundary (D = −1, interval −2 to 0 in both control and ATL). Keep ±1, or restate the tolerance? Occupation's real effect is about −0.85 secessions per run (mean, interval about −1.3 to −0.35).
2. The within-pair diagnostic reads +0.004 for occupation alone but +0.149 under ATL. So with occupation alone the pooled 2c gap is almost all composition (who occupies whom), while under ATL the effect shows inside comparable holds. Is that worth a follow-up? It is reported only, as ruled.
3. Sweep cost: the patch adds 104 extra runs (52 seeds × 2 modes) per sweep invocation.

## 11. After #222

- **4a mean-change line:** folded into c2-65-seeds.patch. Next to the 65-seed 4a gate, the sweep prints the mean change in secessions per run over the same pool, paired by seed (mean on − mean off, plus the 13-seed value). Reported only, never gating. The ±1 median rule is unchanged.
- **Note:** if 4a fails on a later sweep, bring it to the Lead instead of widening the band.
- **Watch item:** without ATL, the pooled 2c gap is mostly composition (within-pair +0.004 against pooled +0.071). 2b (defectors per retake: 1.222 harsh vs 0.024 benign without ATL) already shows the harsh-rule mechanism directly.

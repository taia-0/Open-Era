# Readiness: occupation on by default, on top of ATL

Status: analysis only, no code. Branch docs/occupation-default, cut from main c9bad70 (#222). Offline, $0, no AI. Written for Micah to decide whether to flip it; the Lead asked for it after #222.

**Short answer.** The measured properties hold with occupation on top of ATL (sweep passes in both modes once the 65-seed gate patch is applied, §2). The flip is a normal #217-style slice: every default-config pin moves, the flag-off pins do not, 14 tests need re-pinning or an explicit `occupation: false`, and the opt-out should be `--no-occupation` / `OCCUPATION=0`. Three things to settle first are in §5.

## 1. How occupation is flagged today

- Config: `OCCUPATION_DEFAULT = false` (src/sim/occupation.ts:9). The engine reads `options.occupation ?? OCCUPATION_DEFAULT` once per tick (engine.ts:4559).
- CLI: `--occupation` or `OCCUPATION=1` (src/cli/occupation-flag.ts). `tickOptionsFromFlags` (tick-options.ts) is the one parser for run-simulation, the dashboard, run-feed-reasons, run-action-picker and run-ai-pilot. `--no-layers` / `LAYERS=0` forces it off and wins. The dashboard has no flag of its own; it goes through the same parser.
- Capabilities: `commandCapabilities` (commands.ts) has no occupation entry. Players see occupation only through the holder projection (`holderOccupation`, client-readiness.ts): the holder gets harshness, since-tick, both factions and `regrowthStopped`; anyone else learns it from a survey record or news, dated.
- Template, #217: constants true; `--no-X` / `X=0` opt-out; old `--X` kept as a no-op; `tickOptionsFromFlags` passes every boolean so a true default cannot swallow an opt-out. **Trap:** today's resolver is `values.occupation === true || env.OCCUPATION === "1" || OCCUPATION_DEFAULT`, so flipping the constant alone would make occupation impossible to turn off. It has to be rewritten like alliances-flag.ts.

## 2. What changes for players (measured numbers only)

Mechanics they would meet by default (occupation.md §2): a claim opens an occupation with a harshness H in [0, 1] (tax rise, food shortfall, breached contracts, resentful residents). H drains stability each upkeep (0.10·H), stops garrison regrowth at H ≥ 0.5, makes soldiers defect (floor(garrison·H/2)) when the previous faction attacks, and the record clears after 240 ticks at H < 0.25 (`occupation-integrated`).

13 standard seeds × 1,200 ticks, ATL default vs ATL + occupation (docs/occupation-atl/raw/patched3-sweep-atl.json; claim and secession counts re-measured here, identical):

| | ATL default | + occupation |
|---|---|---|
| Claims / port changes | 527 / 577 | 421 / 461 |
| Battles started | 754 | 622 |
| Ended holds flipping back within 120 ticks | 275 of 482 (0.57) | 216 of 374 (0.58) |
| Secessions (13 seeds) | 37 (up on 3 seeds, down on 8) | 27 |
| Defectors / integrations | 0 / 0 | 158 / 41 |
| First occupying claim | | tick 39 to 74 |

Harshness of the 421 holds: 6 at 0, 219 under 0.25, 173 from 0.25 to 0.5, 23 at 0.5 or more. So most holds are mild, and about 5 % hit the no-regrowth threshold.

Harsh vs benign (65 seeds under ATL, the gated reading): holds flip back 379/701 (0.541) harsh vs 292/623 (0.469) benign; defectors per retake 1.169 vs 0.080; within the same world and faction pair the gap is +0.149. Occupation lowers secessions by about 0.89 per run (interval −1.34 to −0.35), the same as without ATL (−0.83). No new wipeouts. Replay every 100 ticks, 13 seeds, run here with diag.ts: ATL + occupation 156 checks, 0 mismatches; ATLS + occupation 156 checks, 0 mismatches.

## 3. Pins that move (measured, 13 seeds × 1,200 ticks, no src edits)

Same hashes from `runTick(world, {})` and `{ occupation: true }`; the real CLI (`run-simulation --no-feed-reasons`, seed 1847, with and without `--occupation`) gives the same full hashes at 72 and 1,200 ticks. All 13 end hashes match the sweep's.

| Seed | Default t72 / t1200 | + occupation t72 / t1200 |
|---|---|---|
| 1847 | e8963d15 / 77d4697d | a79c37d2 / 4bc53e47 |
| 2718 | a08fbf46 / 2c7809db | 1da05730 / e0b3e5cc |
| 4096 | 21de6a8b / c61988f4 | dccb60c2 / d7bdadbf |
| 1000 | 426a1ee2 / 3dad56e7 | 2cb48053 / 70ac6be8 |
| 2000 | 457dd81d / 9621198d | a06527d5 / 5713329b |
| 3000 | cd1b3b76 / 00b1af8a | 98f8424a / 0361086c |
| 4000 | 804772b2 / 0d73fc65 | 2f0c87cd / cdbdbce7 |
| 5000 | 18ecfc93 / c4ccce04 | f84c711f / bf6bd603 |
| 6000 | 21cda2b6 / 1b7263f1 | 908599ac / 1067f785 |
| 7000 | 9d605cb3 / 07f226bc | 09da3c02 / 42b7493e |
| 8000 | 58a05232 / 71c82a41 | 58d41fbc / 11b89a56 |
| 9000 | ca80e166 / efab3e37 | b1dc02f8 / 0c5a1144 |
| 10000 | 419956aa / 3d91dd2c | 354ded29 / f7e3205e |

**All 26 hashes change**, from tick 24 on every seed, before the first claim (39 to 74). Occupation on stores `foodRatios` from the first upkeep (client-readiness.md), which is consistent with that, so a hash change alone does not show behaviour changed before the first claim. I did not test that. The 3 default pins that tests assert (t72 e8963d15 / a08fbf46 / 21de6a8b) become a79c37d2 / 1da05730 / dccb60c2; t1200 77d4697d / 2c7809db / c61988f4 become 4bc53e47 / e0b3e5cc / d7bdadbf. ATLS (secession aftermath, no test asserts it): 85658e53/5367691c, aa54ada1/faf5798a, e4361ee1/7e93eab2 become 1a6ca46d/dc5169b8, 6e420f40/291baf95, 8ff3aa5c/b9cafe86. ATL exile-off pins also move (observed: 1847 t72 4283d504 to 23743e58); not re-measured for all six.

**Unchanged (all 13 seeds, measured):** all-layers-off `allLayersOff()` 7f76e474/94de9c02, 976c40bd/7a3741c9, 08943ea5/af6eeaea, and `noLayers()` 66e8ccb7/b51aa07a, b4ccedab/091f7628, b04c5ac4/25bdbf15. Both set `occupation: false` explicitly, and `--no-layers` wins in the CLI.

**Which tests assert what.** A scratch copy of main with the constant flipped and a resolver like alliances-flag.ts (not in this branch) ran 774 tests: 760 pass, 14 fail (raw/flip-trial-failures.txt).
- Default ATL pin (e8963d15 etc.): golden.test.ts + fixtures/golden-hashes.json (hashes and event counts 8354 / 8156 / 8529), ai-pilot-b.test.ts:56, client-readiness.test.ts:79, exile-cli.test.ts:18, feed-reasons-default.test.ts (3 tests), secession-aftermath.test.ts:82.
- ATL exile-off pin: exile-recovery.test.ts:24.
- The default itself: occupation.test.ts:21 and client-readiness.test.ts:25 assert `OCCUPATION_DEFAULT === false`; occupation.test.ts:45 expects occupation-on to differ from the default; occupation.test.ts:88 expects no food-ratio history by default.
- Script: replay-divergence.test.ts:86 (seed 8000 player script) fails with "carrier-traveling" because its tick-540 offer meets a different world. It is a script assumption, not a replay failure.
- The flag-off pins asserted in the same files are measured directly above. Those tests stop at an earlier default assertion in the trial, so re-check them, and the recovery check, after re-pinning.

## 4. What a slice needs

- **Opt-out name:** `--no-occupation` / `OCCUPATION=0`, as #217 did (`--no-alliances` / `ALLIANCES=0`). `--occupation` stays an accepted no-op; `OCCUPATION=1` too.
- **Source:** `OCCUPATION_DEFAULT = true`; occupation-flag.ts (options, help, resolver); `no-occupation` in `SimFlagValues`; usage strings in run-simulation, run-dashboard, run-action-picker, run-ai-pilot, run-feed-reasons; replay restore in the last three: `recorded.occupation === false` sets `no-occupation` (they write the boolean today, so old recordings replay); layers.ts doc comments (`atlLayers` stays ATL-only).
- **Tests:** re-pin the 9 pin tests from §3 (8 default, 1 ATL exile-off); `occupation: false` in tests that want the ATL-only world (#217's pattern); flip the two default assertions and add an opt-out test (`--no-occupation`, `OCCUPATION=0`, `--no-layers` wins); re-aim replay-divergence:86; rewrite occupation.test.ts:45 and :88 against an explicit `occupation: false` baseline; `npm run golden:update`.
- **Scripts:** wg-picker-sweep.ts `DEFAULT_PINS`, evaluate-milestone.sh pin strings, and the WG picker call cap (2,108 / 2,510, ai-wg-picker.ts), which was set on the ATL default and is not re-measured. Apply docs/occupation-atl/c2-65-seeds.patch (applies clean to c9bad70). The sweeps already pass explicit layer options.
- **Docs:** a progress.md entry in #217's format; occupation.md status ("default off") and client-readiness.md ("Default off. No CLI switch"); a defaults-on.md note.
- **Acceptance:** occupation sweep passes at 65 seeds in both modes (patched sweep: PASSED both, 4a at its boundary); property and liveness on the default (no wipeouts, secessions on at least 7 of 13 seeds, integration on at least half the seeds, acceptance 6 test); exact replay every 100 ticks on default options; flag-off pins unchanged; `npm run check` (tsc + tests); evaluate-milestone; recovery check re-pinned; WG picker sweep.

## 5. Risks and open questions

For Micah:
1. Do you want occupation in the default game? Players get fewer claims and port changes (−20 %) and a nonzero chance of harsh holds, and the previous faction sees harshness only through survey or news.
2. Secessions fall on average but rise on 3 of 13 standard seeds (1847 1 to 4, 4096 2 to 6, 4000 0 to 5).

For the Lead:
1. 4a passes at 65 seeds only on the boundary (median 3 vs 2, interval −2 to 0, real effect about −0.85). The default flip makes that a standing gate; keep ±1?
2. The 65-seed gate patch is not on main. On main as is, `CHECK_ATL=1` still fails 2c and 4a, so land the patch first (+104 runs per sweep).
3. Every hash moves from tick 24, including worlds with no occupation yet. Old saves and recordings resumed under the new default are not tested; the 14-test trial does not cover persistence of an old store.
4. WG picker cap and live AI spend: the cap was set on ATL without occupation. A re-measure is needed before any live run; caps and cost logs stay.
5. Secession aftermath stays off. ATLS + occupation replays clean (§2) but is not gated.

## 6. Reproduce

`node --experimental-strip-types docs/occupation-default/measure-pins.ts <default|occ|layersoff|nolayers|atls|atlsocc>` (about 90 s per arm; output in raw/). Replay: `docs/occupation-atl/diag.ts --arm OATL` and `OATLS` (raw/replay-*.jsonl). The failure list is from a scratch copy under /tmp, not from this branch.

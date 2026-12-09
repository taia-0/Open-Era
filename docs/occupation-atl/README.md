# Occupation on ATL: why 2c fails on the standard seeds

Status: **interim** (diagnosis done, proposal being measured). Branch docs/occupation-atl, cut from main 4baca93. Offline, $0, no AI.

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


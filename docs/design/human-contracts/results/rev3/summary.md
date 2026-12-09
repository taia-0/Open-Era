### Volume: human offers (13 seeds x 1,200 ticks; per 100 ticks is per seed)

| config | arm | scenario | human offers | per 100 ticks per seed | seeds with >=1 | accepted | declined | expired | fulfilled | breached | cancelled after accept | open at end |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| default | last | idle | 11 | 0.071 | 9 | 0 | 0 | 10 | 0 | 0 | 0 | 1 |
| default | last | attentive | 18 | 0.115 | 9 | 5 | 12 | 0 | 2 | 0 | 3 | 0 |
| default | last | late | 11 | 0.071 | 9 | 0 | 9 | 1 | 0 | 0 | 0 | 1 |
| default | last | afirst | 19 | 0.122 | 9 | 7 | 11 | 0 | 3 | 0 | 4 | 0 |
| default | last | lazy | 69 | 0.442 | 9 | 66 | 0 | 0 | 0 | 55 | 11 | 0 |
| atls | last | idle | 7 | 0.045 | 7 | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| atls | last | attentive | 31 | 0.199 | 7 | 9 | 20 | 0 | 5 | 0 | 4 | 0 |
| atls | last | late | 7 | 0.045 | 7 | 1 | 6 | 0 | 1 | 0 | 0 | 0 |
| atls | last | afirst | 25 | 0.160 | 7 | 9 | 15 | 0 | 4 | 1 | 4 | 0 |
| atls | last | lazy | 24 | 0.154 | 7 | 20 | 0 | 0 | 0 | 13 | 7 | 0 |

### Economy against flag-off (sum over 13 seeds) with the noise floor (nine flag-off runs with the commander purse +0..+8, min..max)

| config | arm | scenario | all offers | all fulfilled | NPC fulfilled | treasury total | claims | port changes | captures | shortage ticks |
|---|---|---|---|---|---|---|---|---|---|---|
| default | NOISE FLOOR (min..max of 9) | - | 1846..1916 | 835..869 | (same as all fulfilled) | 163998.92..172452.31 | 671..702 | 699..729 | 247..257 | 14745..14745 |
| default | last | idle | 1865 -> 1876 (+11) | 849 -> 849 (+0) | 849 -> 849 (+0) | 169633.42 -> 169633.42 (+0) | 682 -> 682 (+0) | 711 -> 711 (+0) | 247 -> 247 (+0) | 14745 -> 14745 (+0) |
| default | last | attentive | 1865 -> 1903 (+38) | 849 -> 872 (+23) | 849 -> 870 (+21) | 169633.42 -> 179558.74 (+9925.32) | 682 -> 658 (-24) | 711 -> 690 (-21) | 247 -> 236 (-11) | 14745 -> 14742 (-3) |
| default | last | late | 1865 -> 1876 (+11) | 849 -> 849 (+0) | 849 -> 849 (+0) | 169633.42 -> 169633.42 (+0) | 682 -> 682 (+0) | 711 -> 711 (+0) | 247 -> 247 (+0) | 14745 -> 14745 (+0) |
| default | last | afirst | 1865 -> 1920 (+55) | 849 -> 845 (-4) | 849 -> 842 (-7) | 169633.42 -> 156354.52 (-13278.9) | 682 -> 693 (+11) | 711 -> 720 (+9) | 247 -> 244 (-3) | 14745 -> 14749 (+4) |
| default | last | lazy | 1865 -> 1856 (-9) | 849 -> 804 (-45) | 849 -> 804 (-45) | 169633.42 -> 171130.75 (+1497.33) | 682 -> 675 (-7) | 711 -> 710 (-1) | 247 -> 223 (-24) | 14745 -> 14746 (+1) |
| atls | NOISE FLOOR (min..max of 9) | - | 1773..2002 | 763..900 | (same as all fulfilled) | 94153.83..108198.52 | 491..526 | 531..571 | 194..214 | 14584..14584 |
| atls | last | idle | 1893 -> 1900 (+7) | 817 -> 817 (+0) | 817 -> 817 (+0) | 105834.7 -> 105834.7 (+0) | 497 -> 497 (+0) | 537 -> 537 (+0) | 214 -> 214 (+0) | 14584 -> 14584 (+0) |
| atls | last | attentive | 1893 -> 1762 (-131) | 817 -> 767 (-50) | 817 -> 762 (-55) | 105834.7 -> 106345.95 (+511.25) | 497 -> 502 (+5) | 537 -> 542 (+5) | 214 -> 203 (-11) | 14584 -> 14624 (+40) |
| atls | last | late | 1893 -> 1924 (+31) | 817 -> 826 (+9) | 817 -> 825 (+8) | 105834.7 -> 101475.29 (-4359.41) | 497 -> 497 (+0) | 537 -> 535 (-2) | 214 -> 214 (+0) | 14584 -> 14584 (+0) |
| atls | last | afirst | 1893 -> 1794 (-99) | 817 -> 740 (-77) | 817 -> 736 (-81) | 105834.7 -> 133094.19 (+27259.49) | 497 -> 490 (-7) | 537 -> 533 (-4) | 214 -> 197 (-17) | 14584 -> 14615 (+31) |
| atls | last | lazy | 1893 -> 1790 (-103) | 817 -> 771 (-46) | 817 -> 771 (-46) | 105834.7 -> 107766.34 (+1931.64) | 497 -> 521 (+24) | 537 -> 572 (+35) | 214 -> 196 (-18) | 14584 -> 14620 (+36) |

### Matched seeds: per-seed change in the run against the same seed flag-off, and the per-seed noise range

Noise range per seed = min..max over the nine purse nudges of that seed's own total. 'outside' = the arm's value falls outside that range. Fulfilled is all contracts; treasury is the sum of faction treasuries at t=1200.

| config | arm | scenario | seeds outside noise: fulfilled | seeds outside noise: treasury | mean per-seed fulfilled change | mean per-seed treasury change | noise mean absolute per-seed fulfilled spread (max-min) |
|---|---|---|---|---|---|---|---|
| default | last | idle | 0/13 | 0/13 | +0 | +0 | 8.46 |
| default | last | attentive | 6/13 | 5/13 | +1.77 | +763.49 | 8.46 |
| default | last | late | 0/13 | 0/13 | +0 | +0 | 8.46 |
| default | last | afirst | 5/13 | 5/13 | -0.31 | -1021.45 | 8.46 |
| default | last | lazy | 6/13 | 6/13 | -3.46 | +115.18 | 8.46 |
| atls | last | idle | 0/13 | 0/13 | +0 | +0 | 14.38 |
| atls | last | attentive | 6/13 | 6/13 | -3.85 | +39.33 | 14.38 |
| atls | last | late | 1/13 | 1/13 | +0.69 | -335.34 | 14.38 |
| atls | last | afirst | 5/13 | 7/13 | -5.92 | +2096.88 | 14.38 |
| atls | last | lazy | 5/13 | 5/13 | -3.54 | +148.59 | 14.38 |

### Accept-then-buy (afirst) against buy-then-accept (attentive), and the derived allowance

| config | arm | scenario | accepted | fulfilled | breached | cancelled | buys per accepted contract (histogram) | allowance at accept (histogram) | outcome by buys |
|---|---|---|---|---|---|---|---|---|---|
| default | last | attentive | 5 | 2 | 0 | 3 | {} | {} | {} |
| default | last | late | 0 | 0 | 0 | 0 | {} | {} | {} |
| default | last | afirst | 7 | 3 | 0 | 4 | {"0":2,"1":6} | {"0":8} | {"0":{"cancelled":1,"withdrawn":1},"1":{"fulfilled":3,"cancelled":3}} |
| atls | last | attentive | 9 | 5 | 0 | 4 | {} | {} | {} |
| atls | last | late | 1 | 1 | 0 | 0 | {"1":1} | {"0":1} | {"1":{"fulfilled":1}} |
| atls | last | afirst | 9 | 4 | 1 | 4 | {"0":2,"1":8} | {"0":10} | {"0":{"withdrawn":1,"breached":1},"1":{"fulfilled":4,"cancelled":4}} |

### Accept failures (escrow locked at acceptance; offers withdrawn because the buyer could not fund)

| config | scenario | accepted by the human (accept ok) | withdrawn at accept (buyer-cannot-fund) | withdrawn / (accepted + withdrawn) | causes (end-of-tick state) | player-command-failed reasons |
|---|---|---|---|---|---|---|
| default | idle | 0 | 0 | n/a | {} | {} |
| default | attentive | 5 | 1 | 16.67% | {"treasury covers it; allowance spent and purse below the price":1} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":1} |
| default | late | 0 | 0 | n/a | {} | {} |
| default | afirst | 7 | 1 | 12.5% | {"faction treasury below the price":1} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":1} |
| default | lazy | 66 | 3 | 4.35% | {"treasury covers it; allowance spent and purse below the price":2,"faction treasury below the price":1} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":3} |
| atls | idle | 0 | 0 | n/a | {} | {} |
| atls | attentive | 9 | 2 | 18.18% | {"treasury covers it; allowance spent and purse below the price":2} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":2} |
| atls | late | 1 | 0 | 0% | {} | {} |
| atls | afirst | 9 | 1 | 10% | {"treasury covers it; allowance spent and purse below the price":1} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":1} |
| atls | lazy | 20 | 4 | 16.67% | {"treasury covers it; allowance spent and purse below the price":4} | {"the buyer can no longer fund this contract, so the offer is withdrawn; no penalty":4} |

### Realized loss on refill cancels (human is the carrier; reason no-longer-needed)

Method: for each cancel, units = min(provisions in the hold at the cancel, units bought by the commander between the offer tick and the cancel tick); loss = units x (average price paid for those purchases - the port price at the port the commander is at, or heading to); negative = gain. Pre-cancel purchases are all that can be at risk because the human buys only after seeing the offer.

| config | scenario | refill cancels | with units > 0 | total units | total loss | loss per cancel with units (min / p50 / max) | provision sales by the commander in the run |
|---|---|---|---|---|---|---|---|
| default | idle | 0 | 0 | 0 | 0 | - | 0 |
| default | attentive | 3 | 3 | 32.16 | -42.39 | -31.32 / -11.07 / 0 | 0 |
| default | late | 0 | 0 | 0 | 0 | - | 0 |
| default | afirst | 4 | 3 | 34.37 | -40.15 | -28.35 / -11.8 / 0 | 0 |
| default | lazy | 11 | 0 | 0 | 0 | - | 0 |
| atls | idle | 0 | 0 | 0 | 0 | - | 0 |
| atls | attentive | 4 | 4 | 40.4 | -34.2 | -16.7 / -6.32 / 0 | 0 |
| atls | late | 0 | 0 | 0 | 0 | - | 0 |
| atls | afirst | 4 | 4 | 43.46 | -37.46 | -18.48 / -7.2 / 0 | 0 |
| atls | lazy | 7 | 0 | 0 | 0 | - | 0 |

### Refill-cancel threads that were dropped by the hook

- by reason (all runs): {"cap-pair":6}

| config | scenario | seed | contract | reason | tick | sender | receiver | template | blocker |
|---|---|---|---|---|---|---|---|---|---|
| default | lazy | 5000 | supply-cinder-key-67 | cap-pair | 71 | character-10 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":7} |
| atls | attentive | 2718 | supply-cinder-key-54 | cap-pair | 57 | character-05 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":1} |
| atls | afirst | 2718 | supply-cinder-key-54 | cap-pair | 57 | character-05 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":1} |
| atls | lazy | 2718 | supply-cinder-key-54 | cap-pair | 57 | character-05 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":1} |
| atls | lazy | 4000 | supply-glassport-71 | cap-pair | 75 | character-10 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":6} |
| atls | lazy | 4000 | supply-glassport-78 | cap-pair | 80 | character-10 | character-01 | contract.cancelled-no-longer-needed | {"trigger":"standing-order-deviated","createdTick":6} |

Withdrawn-offer (buyer-cannot-fund) threads that were dropped by the hook:

| config | scenario | seed | contract | reason | tick | sender | receiver | template | blocker |
|---|---|---|---|---|---|---|---|---|---|
| default | afirst | 9000 | supply-glassport-100 | pair-open | 101 | character-15 | character-01 | contract.offer-withdrawn | {"trigger":"contract-cancelled","createdTick":98,"contractId":"supply-glassport-93"} |
| default | lazy | 9000 | supply-glassport-100 | pair-open | 101 | character-15 | character-01 | contract.offer-withdrawn | {"trigger":"contract-cancelled","createdTick":98,"contractId":"supply-glassport-93"} |
| atls | lazy | 8000 | supply-cinder-key-86 | pair-open | 87 | character-16 | character-01 | contract.offer-withdrawn | {"trigger":"contract-cancelled","createdTick":74,"contractId":"supply-cinder-key-72"} |

### Pins, replay, privacy, rev-2 checks (all arms, scenarios, seeds)

- flag-off pins on the 3 pinned seeds per config, every run: 30 match, 0 mismatch
- arm last, idle runs where flag-on h1200 equals flag-off h1200: 10; differs: 16
- replay (every 100 ticks, three runs per row): 390 runs, 2 with a mismatch; first few: default-last 5000 afirst on t1100 world.characters.character-18.shortMorningStreak live=89 replay=90 | default-last 5000 afirst hook t1100 world.characters.character-18.shortMorningStreak live=89 replay=90
- hook run economy equals no-hook run economy: 130/130
- checks passed: {"offer-not-stuck":222,"accepted-not-stuck":222,"offer-shape":222,"mate-card":2014,"mate-feed-terms":2014,"bystander-thread":6075,"bystander-card":4061,"bystander-feed-terms":4061,"carrier-card":222,"card-open":222,"card-threadid":222,"sender-known":221,"opener-feed-visible":221,"number-scan":221,"origin":221,"request-rule":1635}
- rev-2 checks (ok/bad): {"expired-leaves-request:ok":18,"expired-text:ok":18,"expired-unread-after-opener-read:ok":18,"expired-unread-if-never-read:ok":18,"card-close-note-no-penalty:ok":136,"cooldown-expired:ok":18,"escrow-at-offer-zero:ok":222,"cooldown-declined:ok":73,"card-close-note-breach-says-180:ok":69,"cooldown-breached:ok":69,"escrow-at-accept-is-price:ok":117,"nln-sender-is-buyer:ok":27,"nln-text:ok":27,"nln-leaves-request:ok":27,"nln-no-relationship-write:ok":33,"withdrawn-status-cancelled-nothing-held:ok":12,"withdrawn-thread-text:ok":9,"withdrawn-leaves-request:ok":9,"withdrawn-no-relationship-write:ok":12,"nln-thread-dropped:ok":6,"withdrawn-thread-dropped:ok":3}
- violations: {}

### NPC baselines (flag-off, 13 seeds, default + ATLS)

- offer -> accepted latency: n=2721, min 1, p50 1, p90 1, max 1 (ticks)
- delivery deadline - issue tick: n=3758, min 2, p50 3, p90 5, max 6
- accepted -> fulfilled: n=1666, min 0, p50 0, p90 5, max 6

### Human breach causes (lazy, arm last)

- default: {"choice/deadline-infeasible":55}
- atls: {"choice/deadline-infeasible":13}

### Attentive decline reasons and answer latency

- default-last: accepted -> fulfilled n=2 (p50 4, max 4); offer -> accepted n=5 (p50 3, max 4); declines by reason {"stock":12}
- atls-last: accepted -> fulfilled n=5 (p50 4, max 4); offer -> accepted n=9 (p50 2, max 4); declines by reason {"stock":20}

#!/usr/bin/env bash
# debt-demand matrix: 13 seeds x 1,200 ticks, default and ATLS, scripts idle/refuse/payer/repent. Offline, $0.
# Run from the root of a tree with human-contracts/fix.patch and debt-demand/fix.patch applied.
# Usage: run.sh <outdir>   (8 parallel workers, one seed per job)
set -e
OUT=${1:-docs/design/debt-demand/results/v1}; mkdir -p "$OUT/parts"
SEEDS_ALL="1847 2718 4096 1000 2000 3000 4000 5000 6000 7000 8000 9000 10000"
ATLS='{"alliances":true,"portTransfer":true,"lifecycle":true,"secessionAftermath":true}'
jobs=()
for cfg in default atls; do for seed in $SEEDS_ALL; do jobs+=("$cfg $seed"); done; done
printf '%s\n' "${jobs[@]}" | xargs -P 8 -L 1 bash -c '
  cfg=$0; seed=$1
  opts="{}"; [ "$cfg" = atls ] && opts='"'$ATLS'"'
  SEEDS=$seed node --experimental-strip-types docs/design/debt-demand/measure.ts "$cfg" "$opts" > '"$OUT"'/parts/$cfg-$seed.jsonl
'
for cfg in default atls; do cat "$OUT"/parts/$cfg-[0-9]*.jsonl > "$OUT/$cfg.jsonl"; done

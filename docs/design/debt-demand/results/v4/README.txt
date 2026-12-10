debt-demand follow-up (purse at tick start), partial re-measure on main 4baca93 with the ported human-contracts patch and the follow-up debt-demand patch.
parts/: full matrix, 13 seeds x 1,200 ticks, default (engine default = ATL since #217) and ATLS, 6 scripts (idle, refuse, payer, repent, latepay, centpay). default.jsonl and atls.jsonl in this folder join the parts.
Note: two resume queues overlapped and ran default seeds 6000, 7000 and 8000 twice. The duplicate rows were identical and were removed (one copy kept).
compare-vs-rev3.txt: counts rev 3 -> follow-up on the same seeds, per config and script, plus replay checks.
pins-*.txt: patched-tree pins (flag off and human-contracts on) for default, ATLS and olddefault (explicit alliances/portTransfer/lifecycle off).
main-alone-pins.txt: main 4baca93 with no patches, 13 seeds x 3 configs.
npm-test-*.txt: full npm test on 4baca93, patched and main alone; both show ai-pilot-a/b as file-level failures (kernel OOM kills under load).
rerun-ai-pilot-*.txt: those two files rerun alone.

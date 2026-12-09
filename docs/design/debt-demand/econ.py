# debt-demand.md rev 3 §8.5: economy of the dd arm against the hc arm and against the rev-3 noise floor of human-contracts (flag-off, 9 purse nudges).
# Usage: python3 econ.py <results dir> <human-contracts/results/rev3 dir>
import json, sys
res, noise = sys.argv[1], sys.argv[2]
fl = {}
for cfg in ['default', 'atls']:
    rows = [json.loads(l) for l in open(f'{noise}/noise-{cfg}.jsonl')]
    fl[cfg] = {k: (min(r[k] for r in rows), max(r[k] for r in rows)) for k in ['contract-offered', 'contract-fulfilled', 'contract-breached', 'settlement-claimed', 'character-captured', 'treasury', 'portChanges', 'shortageTicks']}
    print(cfg, 'noise rows', len(rows), fl[cfg])
for cfg in ['default', 'atls']:
    rows = [json.loads(l) for l in open(f'{res}/{cfg}.jsonl')]
    for sc in dict.fromkeys(r['script'] for r in rows):
        rs = [r for r in rows if r['script'] == sc]
        tot = {}
        for arm in ['hc', 'dd']:
            t = {k: sum(r['econ'][arm]['counts'][k] for r in rs) for k in rs[0]['econ'][arm]['counts']}
            t['treasury'] = round(sum(r['econ'][arm]['treasuryTotal'] for r in rs), 2)
            t['portChanges'] = sum(r['econ'][arm]['portChanges'] for r in rs)
            t['shortageTicks'] = sum(r['econ'][arm]['shortageTicks'] for r in rs)
            tot[arm] = t
        diffs = {k: round(tot['dd'][k] - tot['hc'][k], 2) for k in tot['hc'] if tot['dd'][k] != tot['hc'][k]}
        out = []
        for k, (lo, hi) in fl[cfg].items():
            for arm in ['dd', 'hc']:
                v = tot[arm][k]
                if not (lo <= v <= hi): out.append(f'{k} {arm} {v} (floor {lo}-{hi})' if arm == 'dd' else f'{k} hc {v}')
        print(cfg, sc, 'dd-hc diffs:', diffs, '| outside floor:', out)

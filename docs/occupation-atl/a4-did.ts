// occupation-atl 4a: is occupation's effect on secessions different under ATL? Paired seed bootstrap of D_ATL − D_control (medians) and of the mean change.
//   node --experimental-strip-types docs/occupation-atl/a4-did.ts <ctl sweep.json> <ctl off.jsonl,..> <ctl on.jsonl,..> <atl sweep.json> <atl off.jsonl,..> <atl on.jsonl,..>
import { readFileSync } from "node:fs";
const a = process.argv.slice(2);
const runs = (files: string) => files.split(",").flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.includes('"kind":"run"')).map((l) => JSON.parse(l) as { seed: number; secessions: number }));
const pair = (sweepFile: string, offF: string, onF: string) => { const off = new Map<number, number>(), on = new Map<number, number>(); for (const r of (JSON.parse(readFileSync(sweepFile, "utf8")) as { rows: { seed: number; mode: string; secessions: number }[] }).rows) (r.mode === "off" ? off : on).set(r.seed, r.secessions); for (const r of runs(offF)) off.set(r.seed, r.secessions); for (const r of runs(onF)) on.set(r.seed, r.secessions); return { off, on }; };
const C = pair(a[0], a[1], a[2]), T = pair(a[3], a[4], a[5]);
const median = (xs: number[]) => { const s = [...xs].sort((p, q) => p - q); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (xs: number[]) => xs.reduce((p, q) => p + q, 0) / xs.length;
const seeds = [...C.off.keys()].filter((s) => C.on.has(s) && T.off.has(s) && T.on.has(s));
const stat = (pick: number[], P: typeof C, f: (xs: number[]) => number) => f(pick.map((s) => P.on.get(s)!)) - f(pick.map((s) => P.off.get(s)!));
let x = 12345; const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
const B = 4000; const bm: number[] = [], bmean: number[] = [], bCm: number[] = [], bTm: number[] = [], bCmean: number[] = [], bTmean: number[] = [];
for (let b = 0; b < B; b++) { const pick = seeds.map(() => seeds[Math.floor(rnd() * seeds.length)]); const cm = stat(pick, C, median), tm = stat(pick, T, median), cmn = stat(pick, C, mean), tmn = stat(pick, T, mean); bm.push(tm - cm); bmean.push(tmn - cmn); bCm.push(cm); bTm.push(tm); bCmean.push(cmn); bTmean.push(tmn); }
const ci = (v: number[]) => { const s = [...v].sort((p, q) => p - q); return [+s[Math.floor(0.05 * B)].toFixed(3), +s[Math.floor(0.95 * B)].toFixed(3)]; };
console.log(JSON.stringify({ seeds: seeds.length,
  control: { medianOff: median(seeds.map((s) => C.off.get(s)!)), medianOn: median(seeds.map((s) => C.on.get(s)!)), D: stat(seeds, C, median), Dci: ci(bCm), meanOff: +mean(seeds.map((s) => C.off.get(s)!)).toFixed(3), meanOn: +mean(seeds.map((s) => C.on.get(s)!)).toFixed(3), meanChange: +stat(seeds, C, mean).toFixed(3), meanChangeCi: ci(bCmean) },
  atl: { medianOff: median(seeds.map((s) => T.off.get(s)!)), medianOn: median(seeds.map((s) => T.on.get(s)!)), D: stat(seeds, T, median), Dci: ci(bTm), meanOff: +mean(seeds.map((s) => T.off.get(s)!)).toFixed(3), meanOn: +mean(seeds.map((s) => T.on.get(s)!)).toFixed(3), meanChange: +stat(seeds, T, mean).toFixed(3), meanChangeCi: ci(bTmean) },
  didMedian: stat(seeds, T, median) - stat(seeds, C, median), didMedianCi: ci(bm), didMean: +(stat(seeds, T, mean) - stat(seeds, C, mean)).toFixed(3), didMeanCi: ci(bmean) }));

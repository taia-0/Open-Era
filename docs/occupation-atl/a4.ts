// occupation-atl 4a: secession median, occupation off vs on, paired seed bootstrap over cumulative pools.
//   node --experimental-strip-types docs/occupation-atl/a4.ts <sweep.json (standard 13 seeds, off and on rows)> <off.jsonl,...> <on.jsonl,...>
import { readFileSync } from "node:fs";
const [sweepFile, offFiles, onFiles] = process.argv.slice(2);
const sweep = JSON.parse(readFileSync(sweepFile, "utf8")) as { rows: { seed: number; mode: string; secessions: number }[] };
const runs = (files: string) => files.split(",").flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.includes('"kind":"run"')).map((l) => JSON.parse(l) as { seed: number; secessions: number; replayMismatch: number; replayChecks: number }));
const offR = runs(offFiles), onR = runs(onFiles);
const off = new Map<number, number>(), on = new Map<number, number>();
for (const r of sweep.rows) (r.mode === "off" ? off : on).set(r.seed, r.secessions);
for (const r of offR) off.set(r.seed, r.secessions);
for (const r of onR) on.set(r.seed, r.secessions);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = sweep.rows.filter((r) => r.mode === "off").map((r) => r.seed);
const fresh = (k: number) => Array.from({ length: 13 }, (_, i) => 11000 + 1000 * (k * 13 + i));
const pools = [std, ...[0, 1, 2, 3].map((k) => fresh(k))].map((_, i, a) => a.slice(0, i + 1).flat());
for (const pool of pools) {
  if (!pool.every((s) => off.has(s) && on.has(s))) { console.log(JSON.stringify({ seeds: pool.length, missing: pool.filter((s) => !off.has(s) || !on.has(s)).length })); continue; }
  const d = median(pool.map((s) => on.get(s)!)) - median(pool.map((s) => off.get(s)!));
  let x = 12345; const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const bs: number[] = []; for (let b = 0; b < 4000; b++) { const pick = pool.map(() => pool[Math.floor(rnd() * pool.length)]); bs.push(median(pick.map((s) => on.get(s)!)) - median(pick.map((s) => off.get(s)!))); }
  bs.sort((a, b) => a - b); const lo = bs[200], hi = bs[3800];
  console.log(JSON.stringify({ seeds: pool.length, medianOff: median(pool.map((s) => off.get(s)!)), medianOn: median(pool.map((s) => on.get(s)!)), D: d, p05: lo, p95: hi, settled: lo >= -1 && hi <= 1 ? "inside" : lo > 1 || hi < -1 ? "outside" : "no", meanOff: +mean(pool.map((s) => off.get(s)!)).toFixed(3), meanOn: +mean(pool.map((s) => on.get(s)!)).toFixed(3), seedsWithSecessionOff: pool.filter((s) => off.get(s)! > 0).length, seedsWithSecessionOn: pool.filter((s) => on.get(s)! > 0).length }));
}
const rep = [...offR, ...onR].reduce((a, r) => [a[0] + r.replayMismatch, a[1] + r.replayChecks], [0, 0]); console.log("replay (fresh runs):", rep[0], "mismatches /", rep[1]);

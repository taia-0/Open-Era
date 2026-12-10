// occupation-atl analysis over diag.ts output (docs/occupation-atl/README.md). Offline.
//   node --experimental-strip-types docs/occupation-atl/analyze.ts c2 file.jsonl [file.jsonl ...]
import { readFileSync } from "node:fs";
export type Hold = Record<string, any>;
export const load = (files: string[]) => { const rows = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l))); return { holds: rows.filter((r) => r.kind === "hold") as Hold[], runs: rows.filter((r) => r.kind === "run") }; };
export const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** The sweep's tertiles: mean H over the first 60 ticks, pooled over every claim of the run set. */
export const tertiles = (hs: Hold[]) => { const s = hs.map((o) => o.meanH60).sort((a, b) => a - b); return [s[Math.floor(s.length / 3)], s[Math.floor((2 * s.length) / 3)]] as const; };
export const cls = (f: string | null) => (f === "world-government" ? "WG" : f === "free-tide" ? "FT" : f ? "sec" : "none");
/** scripts/occupation-sweep.ts 2c at the flip. */
export function c2(hs: Hold[]) {
  const [t1, t2] = tertiles(hs); const e = hs.filter((o) => o.ended);
  const h = e.filter((o) => o.lastH >= t2), b = e.filter((o) => o.lastH < t1);
  const hf = h.filter((o) => o.flip120).length, bf = b.filter((o) => o.flip120).length;
  return { t1, t2, hn: h.length, hf, bn: b.length, bf, hr: hf / h.length, br: bf / b.length, pass: h.length < 10 || hf / h.length > bf / b.length };
}
/** Mantel-Haenszel risk difference (harsh minus benign flip-back within 120); strata by key; strata lacking either arm drop out. */
export function mh(hs: Hold[], key: (o: Hold) => string) {
  const [t1, t2] = tertiles(hs); const g = new Map<string, { hn: number; hf: number; bn: number; bf: number }>();
  for (const o of hs) { if (!o.ended) continue; const k = key(o); if (!g.has(k)) g.set(k, { hn: 0, hf: 0, bn: 0, bf: 0 }); const x = g.get(k)!; if (o.lastH >= t2) { x.hn++; if (o.flip120) x.hf++; } else if (o.lastH < t1) { x.bn++; if (o.flip120) x.bf++; } }
  let num = 0, den = 0, used = 0, strata = 0; for (const x of g.values()) { if (!x.hn || !x.bn) continue; const w = (x.hn * x.bn) / (x.hn + x.bn); num += w * (x.hf / x.hn - x.bf / x.bn); den += w; used += x.hn + x.bn; strata++; }
  return { rd: den ? num / den : 0, used, strata };
}
export const pairKey = (o: Hold) => o.seed + ":" + cls(o.from) + ">" + cls(o.by);
const f3 = (x: number) => +x.toFixed(3);
const [mode, ...files] = process.argv.slice(2);
if (mode) {
  const { holds, runs } = load(files);
  const rep = runs.reduce((a, r) => [a[0] + r.replayMismatch, a[1] + r.replayChecks], [0, 0]);
  if (mode === "c2") {
    const c = c2(holds); const m = mh(holds, pairKey);
    console.log(JSON.stringify({ seeds: runs.length, claims: holds.length, t1: f3(c.t1), t2: f3(c.t2), harsh: c.hf + "/" + c.hn, hr: f3(c.hr), benign: c.bf + "/" + c.bn, br: f3(c.br), pooledPass: c.pass, rdPooled: f3(c.hr - c.br), rdSeedPair: f3(m.rd), seedPairUsed: m.used, replay: rep[0] + "/" + rep[1], secMedian: median(runs.map((r) => r.secessions)), secSeeds: runs.filter((r) => r.secessions > 0).length }));
  }

if (mode === "pool") {
  // Seed bootstrap (resample seeds with replacement, tertiles fixed at the pooled cut points), 4000 draws, fixed LCG.
  const c = c2(holds); const [t1, t2] = tertiles(holds); const bySeed = new Map<number, Hold[]>(); for (const o of holds) { if (!bySeed.has(o.seed)) bySeed.set(o.seed, []); bySeed.get(o.seed)!.push(o); }
  const keys = [...bySeed.keys()]; let s = 12345; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const d: number[] = []; for (let b = 0; b < 4000; b++) { let hn = 0, hf = 0, bn = 0, bf = 0; for (let i = 0; i < keys.length; i++) for (const o of bySeed.get(keys[Math.floor(rnd() * keys.length)])!) { if (!o.ended) continue; if (o.lastH >= t2) { hn++; if (o.flip120) hf++; } else if (o.lastH < t1) { bn++; if (o.flip120) bf++; } } d.push(hf / hn - bf / bn); }
  d.sort((a, b) => a - b);
  console.log(JSON.stringify({ seeds: runs.length, t1: f3(t1), t2: f3(t2), harsh: c.hf + "/" + c.hn, hr: f3(c.hr), benign: c.bf + "/" + c.bn, br: f3(c.br), rd: f3(c.hr - c.br), p05: f3(d[200]), p50: f3(d[2000]), p95: f3(d[3800]), fracPos: f3(d.filter((x) => x > 0).length / 4000), replay: rep[0] + "/" + rep[1] }));
}
}

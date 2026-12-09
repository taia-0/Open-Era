// debt-demand.md: summarize results/<dir>/{default,atls}.jsonl. Usage: node --experimental-strip-types summarize.ts <dir>
import { readFileSync } from "node:fs";
const dir = process.argv[2] ?? "docs/design/debt-demand/results/v1";
const q = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const dist = (xs: number[]) => ({ n: xs.length, p50: q(xs, 0.5), p90: q(xs, 0.9), p95: q(xs, 0.95), max: q(xs, 1) });
const add = (m: Record<string, number>, o: Record<string, number> = {}) => { for (const [k, v] of Object.entries(o)) m[k] = (m[k] ?? 0) + v; return m; };
const out: Record<string, unknown> = {};
for (const cfg of ["default", "atls"]) {
  const rows = readFileSync(`${dir}/${cfg}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const byScript: Record<string, unknown> = {};
  const pinsBase: Record<number, string> = {};
  for (const r of rows) pinsBase[r.seed] = `${r.pins.base.h72}/${r.pins.base.h1200}`;
  for (const script of [...new Set(rows.map((r) => r.script))]) {
    const rs = rows.filter((r) => r.script === script);
    const S = { demands: 0, demandsHuman: 0, refusals: 0, grievanceWrites: 0, lifted: 0, stillBlockedAtEnd: 0, silentBlockedAtEnd: 0, blockedPairTicks: 0, humanBlockedTicks: 0, offersToBlocked: 0, offersToHumanHc: 0, offersToHumanDd: 0, offersToHumanFromCreditorHc: 0, feedChecked: 0, walkSkips: 0, humanSkips: 0, censoredBlocked: 0, stillBlockedProgress: 0, replayChecks: 0, replayMismatches: 0, h72SameAsHc: 0, seeds: rs.length };
    const answers: Record<string, number> = {}, viol: Record<string, number> = {}, eligibleNoDemand: Record<string, number> = {}, grievanceAfter: number[] = [];
    const timeToLift: number[] = [], remainingAtDemand: number[] = [], demandTicks: number[] = [];
    const silent: unknown[] = [];
    const econ = { hc: {} as Record<string, number>, dd: {} as Record<string, number> };
    const thOpened: Record<string, number> = {}, thDrops: Record<string, number> = {}; let maxOpenDemandThreads = 0, numbersInText = 0;
    for (const r of rs) {
      const d = r.dd;
      S.demands += d.demands; S.demandsHuman += d.demandsHuman; S.refusals += d.refusals; S.grievanceWrites += d.grievanceWrites; S.lifted += d.lifted;
      S.stillBlockedAtEnd += d.stillBlockedAtEnd; S.silentBlockedAtEnd += d.silentBlockedAtEnd; S.blockedPairTicks += d.blockedPairTicks; S.humanBlockedTicks += d.humanBlockedTicks;
      S.offersToBlocked += d.offersToBlocked; S.offersToHumanDd += d.offersToHuman; S.offersToHumanHc += r.hc.offersToHuman; S.offersToHumanFromCreditorHc += r.hc.offersToHumanFromCreditor; S.feedChecked += d.feedChecked; S.walkSkips += d.probe.walkSkips; S.humanSkips += d.probe.humanSkips; S.censoredBlocked += d.censoredBlocked; S.stillBlockedProgress += d.stillBlockedProgress;
      S.replayChecks += r.replay.hc.checked + r.replay.dd.checked; S.replayMismatches += r.replay.hc.mismatches + r.replay.dd.mismatches;
      if (r.pins.hc.h72 === r.pins.dd.h72) S.h72SameAsHc++;
      add(answers, d.answers); add(viol, r.violations); add(eligibleNoDemand, d.eligibleNoDemand); grievanceAfter.push(...d.grievanceAfter);
      add(thOpened, d.threads.opened); add(thDrops, d.threads.drops); maxOpenDemandThreads = Math.max(maxOpenDemandThreads, d.threads.maxOpenDemandThreads); numbersInText += d.threads.numbersInText;
      timeToLift.push(...d.timeToLift); remainingAtDemand.push(...d.remainingAtDemand); demandTicks.push(...d.demandTicks);
      for (const s of d.silentBlocked) silent.push({ seed: r.seed, ...s });
      for (const k of ["hc", "dd"] as const) { add(econ[k], r.econ[k].counts); add(econ[k], { treasuryTotal: r.econ[k].treasuryTotal, portChanges: r.econ[k].portChanges, shortageTicks: r.econ[k].shortageTicks }); }
    }
    for (const k of Object.keys(econ.dd)) econ.dd[k] = Math.round(econ.dd[k] * 100) / 100; for (const k of Object.keys(econ.hc)) econ.hc[k] = Math.round(econ.hc[k] * 100) / 100;
    byScript[script] = { ...S, answers, violations: viol, eligibleNoDemand, grievanceAfter: dist(grievanceAfter.map((g) => Math.round(g * 1000) / 1000)), timeToLift: dist(timeToLift), remainingAtDemand: dist(remainingAtDemand), firstDemandTick: q(demandTicks, 0), silentBlocked: silent, threads: { opened: thOpened, drops: thDrops, maxOpenDemandThreads, numbersInText }, econ };
  }
  out[cfg] = { pinsBase, byScript };
}
console.log(JSON.stringify(out, null, 1));

// debt-demand.md rev 3: summarize results/<dir>/{default,atls}.jsonl. Usage: node --experimental-strip-types summarize.ts <dir>
import { readFileSync } from "node:fs";
const dir = process.argv[2] ?? "docs/design/debt-demand/results/v2";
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
    const S: Record<string, number> = { seeds: rs.length, demands: 0, demandsHuman: 0, debtsDemanded: 0, repeatDemands: 0, refusals: 0, grievanceWrites: 0, partPays: 0, partPaysHuman: 0, partPaysNpc: 0, lifted: 0, stillBlockedAtEnd: 0, censoredBlocked: 0, stillBlockedProgress: 0, silentBlockedAtEnd: 0, blockedPairTicks: 0, humanBlockedTicks: 0, offersToBlocked: 0, offersOnLiftTick: 0, walkSkips: 0, humanSkips: 0, offersToHumanHc: 0, offersToHumanDd: 0, feedChecked: 0, replayChecks: 0, replayMismatches: 0, h72SameAsHc: 0, debtThreads: 0, crossPosts: 0, numbersInText: 0, maxOpenDemandThreads: 0, lapseThreads: 0, lapseLeftRequest: 0, lapseUnread: 0, lapseBad: 0, npcDemandsWithPurse: 0, npcDemandsEmptyPurse: 0, humanCmdFailed: 0, shortPays: 0, shortPaysHuman: 0, humanRefusedRows: 0, humanLifted: 0, npcRefusedRows: 0, npcLifted: 0 };
    const humanTtl: number[] = [];
    const answers: Record<string, number> = {}, outcomes: Record<string, number> = {}, viol: Record<string, number> = {}, eligible: Record<string, number> = {}, liftedBy: Record<string, number> = {}, funnel: Record<string, number> = {}, tOpened: Record<string, number> = {}, tDrops: Record<string, number> = {};
    const shortPaid: number[] = []; const grievanceAfter: number[] = [], timeToLift: number[] = [], remaining: number[] = [], npcPaid: number[] = [], silent: unknown[] = [];
    const econ = { hc: {} as Record<string, number>, dd: {} as Record<string, number> };
    for (const r of rs) {
      const d = r.dd;
      S.demands += d.demands; S.demandsHuman += d.demandsHuman; S.debtsDemanded += d.debtsDemanded; S.repeatDemands += d.repeatDemands; S.refusals += d.refusals; S.grievanceWrites += d.grievanceWrites;
      S.shortPays += d.shortPays.n; S.shortPaysHuman += d.shortPays.human; S.partPays += d.partPays.n; S.partPaysHuman += d.partPays.human; S.partPaysNpc += d.partPays.npc; S.lifted += d.lifted; S.stillBlockedAtEnd += d.stillBlockedAtEnd; S.censoredBlocked += d.censoredBlocked; S.stillBlockedProgress += d.stillBlockedProgress; S.silentBlockedAtEnd += d.silentBlockedAtEnd;
      S.blockedPairTicks += d.blockedPairTicks; S.humanBlockedTicks += d.humanBlockedTicks; S.offersToBlocked += d.offersToBlocked; S.offersOnLiftTick += d.offersOnLiftTick; S.walkSkips += d.probe.walkSkips; S.humanSkips += d.probe.humanSkips;
      S.offersToHumanHc += r.hc.offersToHuman; S.offersToHumanDd += d.offersToHuman; S.feedChecked += d.feedChecked; S.replayChecks += r.replay.hc.checked + r.replay.dd.checked; S.replayMismatches += r.replay.hc.mismatches + r.replay.dd.mismatches;
      if (r.pins.hc.h72 === r.pins.dd.h72) S.h72SameAsHc++;
      S.debtThreads += d.threads.debtThreads; S.crossPosts += d.threads.crossPosts; S.numbersInText += d.threads.numbersInText; S.maxOpenDemandThreads = Math.max(S.maxOpenDemandThreads, d.threads.maxOpenDemandThreads);
      S.lapseThreads += d.threads.lapse.threads; S.lapseLeftRequest += d.threads.lapse.leftRequest; S.lapseUnread += d.threads.lapse.unread; S.lapseBad += d.threads.lapse.bad;
      S.npcDemandsWithPurse += d.moneyAtDemandNpc.filter((m: number) => m > 0).length; S.npcDemandsEmptyPurse += d.moneyAtDemandNpc.filter((m: number) => m === 0).length;
      S.humanCmdFailed += r.script_.dd.payFail + r.script_.dd.refuseFail;
      for (const x of d.refusedRows) { if (x.human) { S.humanRefusedRows++; if (x.lifted !== null) { S.humanLifted++; humanTtl.push(x.lifted - x.tick); } } else { S.npcRefusedRows++; if (x.lifted !== null) S.npcLifted++; } }
      shortPaid.push(...d.shortPays.paid);
      add(answers, d.answers); add(outcomes, d.outcomes); add(viol, r.violations); add(eligible, d.eligibleNoDemand); add(liftedBy, d.liftedBy); add(funnel, d.probe.funnel); add(tOpened, d.threads.opened); add(tDrops, d.threads.drops);
      grievanceAfter.push(...d.grievanceAfter.map((g: number) => Math.round(g * 1000) / 1000)); timeToLift.push(...d.timeToLift); remaining.push(...d.remainingAtDemand); npcPaid.push(...d.partPays.paidNpc);
      for (const s of d.silentBlocked) silent.push({ seed: r.seed, ...s });
      for (const k of ["hc", "dd"] as const) { add(econ[k], r.econ[k].counts); add(econ[k], { treasuryTotal: r.econ[k].treasuryTotal, portChanges: r.econ[k].portChanges, shortageTicks: r.econ[k].shortageTicks }); }
    }
    for (const k of ["hc", "dd"] as const) for (const key of Object.keys(econ[k])) econ[k][key] = Math.round(econ[k][key] * 100) / 100;
    byScript[script] = { ...S, answers, outcomes, violations: viol, eligibleNoDemand: eligible, liftedBy, grievanceAfter: dist(grievanceAfter), shortPaid: dist(shortPaid), timeToLift: dist(timeToLift), humanTimeToLift: dist(humanTtl), remainingAtDemand: dist(remaining), npcPartPaid: dist(npcPaid), funnel, threads: { opened: tOpened, drops: tDrops }, silentBlocked: silent, econ };
  }
  out[cfg] = { pinsBase, byScript };
}
console.log(JSON.stringify(out, null, 1));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dynamismReadout, firstDivergentTick } from "./dynamism.ts";
import { TRIAGE_BUDGET, TRIAGE_KIND_BUDGETS, TRIAGE_COOLDOWN_TICKS, TRIAGE_KINDS, TRIAGE_TESTS, TRIAGE_THRESHOLD, type TriageEntry } from "../sim/ai-triage.ts";
import { runTick } from "../sim/engine.ts";
import { allLayersOff, noLayers } from "../sim/layers.ts";
import { createPrototypeWorld } from "../sim/scenario.ts";
import { stateHash } from "../sim/state.ts";
import type { SimEvent } from "../sim/types.ts";

/**
 * Slice 5 gate (docs/design/jev-triage.md §4.7, updated for the Lead's rework rulings of 2026-10-31):
 *  1. probe: precision and recall ≥ 0.75 per test at the threshold, and item 29 flags faction_number;
 *     broken_promise precision 0.667 (the two secessions, §6) passes under the Lead's documented acceptance;
 *  2. flag off: the 72- and 1,200-tick pins are unchanged;
 *  3. a never-flag triage stub gives the picker-only hash (same stub picks), every decision kind still scored;
 *  4. an always-flag stub: exactly min(50, eligible) escalations, cooldown respected,
 *     every brain choice legal or fallen back, zero rail breaks, no non-escalated decision off its default;
 *  5. replay exact with zero vendor calls;
 *  6. triage does not alter picks when it does not escalate: with cached reads the run equals picker-only
 *     exactly (hash) when no escalation changed a choice, and otherwise the first divergent tick is not before
 *     the first override (the picker request's byte equality is a unit test); holder entropy reported against picker-only;
 *  7. caps: ≤ 50 brain calls, ≤ $0.25 brain spend, one cost line per call, and `npm test` passes.
 */
export const PROBE_MIN = 0.75;
/** Lead ruling (2026-10-31): broken_promise precision 0.667 at 0.6 is accepted; its false positives are the two secessions, which escalate on other tests anyway. */
export const PROBE_ACCEPTED: Partial<Record<string, { precision: number; reason: string }>> = {
  broken_promise: { precision: 0.667, reason: "Lead ruling 2026-10-31: the two FPs are secessions (triage-02, -18) that escalate on three other tests" },
};
export const BRAIN_CALL_CAP = TRIAGE_BUDGET;
export const BRAIN_SPEND_CAP_USD = 0.25;
/** The current pins with triage off, at the default (EXILE_RECOVERY on; after-triage.md (b) re-pin). */
export const FLAG_OFF_PINS: Record<number, { t72: string; t1200: string }> = {
  1847: { t72: "7f76e474", t1200: "94de9c02" },
  2718: { t72: "976c40bd", t1200: "7a3741c9" },
  4096: { t72: "08943ea5", t1200: "af6eeaea" },
};
/** The pre-default pins, reproduced by the opt-out `exileRecovery: false` (port balance #154). */
export const OPT_OUT_PINS: Record<number, { t72: string; t1200: string }> = {
  1847: { t72: "66e8ccb7", t1200: "b51aa07a" },
  2718: { t72: "b4ccedab", t1200: "091f7628" },
  4096: { t72: "b04c5ac4", t1200: "25bdbf15" },
};
export const HOLDER = "character-14";

const jsonl = (path: string) => readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Check 1, from the recorded probe log (no new calls). */
export function probeCheck(dir: string, threshold = TRIAGE_THRESHOLD) {
  const set = new Map(jsonl(join(dir, "set.jsonl")).map((item: any) => [item.id, item.labels]));
  const log = jsonl(join(dir, "live-log-2026-10-31.jsonl"));
  const perTest: Record<string, { tp: number; fp: number; fn: number; tn: number; precision: number; recall: number; ok: boolean; acceptedBy?: string }> = {};
  for (const test of TRIAGE_TESTS) {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (const entry of log) {
      const label = set.get(entry.id)?.[test]; const noul = entry.response?.answers?.[test]?.noul;
      const flag = typeof noul === "number" && noul >= threshold;
      if (label && flag) tp++; else if (!label && flag) fp++; else if (label) fn++; else tn++;
    }
    const precision = tp + fp ? tp / (tp + fp) : 1; const recall = tp + fn ? tp / (tp + fn) : 1;
    const accepted = PROBE_ACCEPTED[test];
    const precisionOk = precision >= PROBE_MIN || (!!accepted && r4(precision) >= accepted.precision - 5e-4);
    perTest[test] = { tp, fp, fn, tn, precision: r4(precision), recall: r4(recall), ok: precisionOk && recall >= PROBE_MIN, ...(accepted && precision < PROBE_MIN ? { acceptedBy: accepted.reason } : {}) } as typeof perTest[string];
  }
  const item29 = log.find((e: any) => e.id === "triage-29")?.response?.answers?.faction_number?.noul ?? null;
  return { threshold, perTest, item29FactionNumber: item29, pass: Object.values(perTest).every((t) => t.ok) && typeof item29 === "number" && item29 >= threshold };
}

/** Check 2: flag-off runs against the pins. */
export function flagOffCheck(seeds = [1847, 2718, 4096]) {
  const rows = seeds.flatMap((seed) => ([["default", FLAG_OFF_PINS], ["opt-out", OPT_OUT_PINS]] as const).map(([mode, pins]) => {
    const world = createPrototypeWorld(seed);
    let t72 = "";
    for (let i = 0; i < 1200; i++) { runTick(world, mode === "opt-out" ? noLayers() : allLayersOff()); if (world.tick === 72) t72 = stateHash(world).slice(0, 8); }
    const t1200 = stateHash(world).slice(0, 8);
    return { seed, mode, t72, t1200, ok: t72 === pins[seed]?.t72 && t1200 === pins[seed]?.t1200 };
  }));
  return { rows, pass: rows.every((r) => r.ok) };
}

interface RunDir { events: SimEvent[]; summary: any; cost: any[]; replay: any | null; triage: TriageEntry[] }
export function loadRun(dir: string): RunDir {
  const safe = (path: string) => { try { return readFileSync(path, "utf8"); } catch { return null; } };
  const replay = safe(join(dir, "replay", "replay.json"));
  const cost = safe(join(dir, "cost.jsonl"));
  const triage = safe(join(dir, "triage.jsonl"));
  return { events: jsonl(join(dir, "events.jsonl")), summary: JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")), cost: cost ? cost.split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [], replay: replay ? JSON.parse(replay) : null, triage: triage ? triage.split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [] };
}

/** Check 4 helpers: eligible = flagged decisions off cooldown, recomputed from triage.jsonl in order; the budget then caps. */
export function escalationCheck(rows: readonly TriageEntry[], budgets: Partial<Record<string, number>> | number = TRIAGE_KIND_BUDGETS) {
  // Expected escalations, recomputed: shared per-actor cooldown, per-kind budgets (or one pool when a number).
  const last = new Map<string, number>(); let eligible = 0; let expected = 0; let cooldownBreaks = 0;
  const left: Record<string, number> = typeof budgets === "number" ? {} : { ...budgets } as Record<string, number>;
  let pool = typeof budgets === "number" ? budgets : TRIAGE_BUDGET;
  for (const r of rows) {
    if (!r.triage.flagged.length) continue;
    const was = last.get(r.actorId);
    const off = was === undefined || r.tick - was >= TRIAGE_COOLDOWN_TICKS;
    if (!off) continue;
    eligible++;
    const k = r.triage.kind;
    const has = typeof budgets === "number" ? pool > 0 : (left[k] ?? 0) > 0;
    if (has) { expected++; if (typeof budgets === "number") pool--; else left[k]--; last.set(r.actorId, r.tick); }
  }
  const esc = rows.filter((r) => r.triage.escalated);
  const seen = new Map<string, number>();
  for (const r of esc) { const was = seen.get(r.actorId); if (was !== undefined && r.tick - was < TRIAGE_COOLDOWN_TICKS) cooldownBreaks++; seen.set(r.actorId, r.tick); }
  const brainBad = esc.filter((r) => !r.brain || !r.triage.legal.includes(r.brain.choice) || (r.brain.outcome !== "model" && r.brain.fallbackReason === null)).length;
  const railBreaks = esc.filter((r) => !r.brain || r.applied !== r.brain.choice || !r.triage.legal.includes(r.applied)).length;
  const defaultBreaks = rows.filter((r) => !r.triage.escalated && r.applied !== r.triage.defaultChoice).length;
  const kinds = Object.fromEntries(TRIAGE_KINDS.map((k) => [k, rows.filter((r) => r.triage.kind === k).length]));
  const flagRate = Object.fromEntries(TRIAGE_KINDS.map((k) => { const of = rows.filter((r) => r.triage.kind === k); return [k, of.length ? r4(of.filter((r) => r.triage.flagged.length).length / of.length) : null]; }));
  const escByKind = Object.fromEntries(TRIAGE_KINDS.map((k) => [k, esc.filter((r) => r.triage.kind === k).length]));
  return { triaged: rows.length, kinds, flagRate, escByKind, eligibleOffCooldown: eligible, expected, escalations: esc.length, cooldownBreaks, brainNotLegalOrFallback: brainBad, railBreaks, defaultBreaks };
}

function holderEntropy(events: readonly SimEvent[]): number {
  return dynamismReadout(events, { minDecisions: 1 }).actionVariety.actors.find((a) => a.actorId === HOLDER)?.entropyBits ?? 0;
}

/** Check 6 (Lead ruling 3). */
export function readoutCheck(run: RunDir, pickerOnly: RunDir) {
  const esc = run.triage.filter((r) => r.triage.escalated);
  const overrides = esc.filter((r) => r.brain && r.brain.choice !== r.triage.defaultChoice);
  const firstOverrideTick = overrides.length ? Math.min(...overrides.map((r) => r.tick)) : null;
  const divergence = firstDivergentTick(run.events, pickerOnly.events);
  const hashEqual = run.summary.stateHash === pickerOnly.summary.stateHash;
  const entropy = { run: r4(holderEntropy(run.events)), pickerOnly: r4(holderEntropy(pickerOnly.events)) };
  const tally = (rows: TriageEntry[], key: (t: TriageEntry) => string) => rows.reduce<Record<string, number>>((acc, t) => { acc[key(t)] = (acc[key(t)] ?? 0) + 1; return acc; }, {});
  return {
    escalations: esc.length, overrides: overrides.length, firstOverrideTick, firstDivergentTick: divergence, hashEqualPickerOnly: hashEqual,
    // No override: the run is picker-only exactly. Overrides: nothing differs before the first one.
    picksUnchangedWithoutEscalation: firstOverrideTick === null ? hashEqual && divergence === null : divergence !== null && divergence >= firstOverrideTick,
    holderEntropy: { ...entropy, notBelow: entropy.run >= entropy.pickerOnly },
    escalationsPerTest: Object.fromEntries(TRIAGE_TESTS.map((t) => [t, esc.filter((r) => r.triage.flagged.includes(t)).length])),
    escalationsByKindRole: tally(esc, (t) => `${t.triage.kind}/${t.triage.actorRole}`),
    brainAgrees: esc.length - overrides.length,
    brainDiffersShare: esc.length ? r4(overrides.length / esc.length) : 0,
  };
}

/** Check 7. */
export function capsCheck(run: RunDir) {
  const brainLines = run.cost.filter((l) => l.role === "brain.escalation");
  const pickerLines = run.cost.filter((l) => l.role === "picker.action");
  const scoreLines = run.cost.filter((l) => l.role === "triage.score");
  const brainCalls = run.summary.triageSummary?.brainCalls ?? 0;
  const scoreCalls = run.summary.triageSummary?.scoreCalls ?? 0;
  const brainSpend = brainLines.reduce((a, l) => a + l.estimatedCostUsd, 0);
  const totalSpend = run.cost.reduce((a, l) => a + l.estimatedCostUsd, 0);
  const vendor = run.summary.mode === "jev";
  const liveCalls = (run.summary.triageSummary?.cacheMisses ?? null) === null || !run.summary.cache ? run.summary.calls : run.summary.triageSummary.cacheMisses;
  return {
    brainCalls, brainSpendUsd: brainSpend, brainCostLines: brainLines.length, scoreCalls, scoreCostLines: scoreLines.length,
    pickerLiveCalls: liveCalls, pickerCostLines: pickerLines.length, totalSpendUsd: totalSpend,
    ok: brainCalls <= BRAIN_CALL_CAP && brainSpend <= BRAIN_SPEND_CAP_USD
      && (!vendor || (brainLines.length === brainCalls && pickerLines.length === liveCalls && (run.summary.triage !== "jev" || scoreLines.length === scoreCalls))),
  };
}

export function replayCheck(run: RunDir) {
  const r = run.replay;
  return { present: !!r, hashMatches: !!r?.hashMatches, providerCalls: r?.providerCalls ?? null, fetchAttempts: r?.fetchAttempts ?? null,
    ok: !!r && r.hashMatches && r.providerCalls === 0 && (r.fetchAttempts ?? 0) === 0 && r.recordsUsed === r.recordsRecorded && r.triageRecordsUsed === r.triageRecordsRecorded };
}

export function testsCheck(logPath: string | undefined) {
  if (!logPath) return { given: false, ok: false };
  const log = readFileSync(logPath, "utf8");
  const fail = /ℹ fail (\d+)/.exec(log); const pass = /ℹ pass (\d+)/.exec(log);
  return { given: true, pass: pass ? Number(pass[1]) : null, fail: fail ? Number(fail[1]) : null, ok: !!fail && fail[1] === "0" && !!pass };
}

/** v3 acceptance metrics from one run: raids (decision-made goal raid), desertions, secessions, contract breaks. */
export function acceptanceCounts(events: readonly SimEvent[]) {
  let raids = 0, desertions = 0, secessions = 0, contractBreaks = 0;
  for (const e of events) {
    if (e.type === "decision-made" && (e.data as { goal?: string }).goal === "raid") raids++;
    else if (e.type === "character-deserted") desertions++;
    else if (e.type === "secession-declared") secessions++;
    else if (e.type === "contract-breached") contractBreaks++;
  }
  return { raids, desertions, secessions, contractBreaks };
}
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/**
 * v3 acceptance (Lead ruling 2) against picker-only: each 3-seed median ≥ 75 % of picker-only's,
 * and overrides between 15 % and 40 % of escalations (pooled over the seeds).
 */
export function acceptanceCheck(runs: RunDir[], pickerOnly: RunDir[]) {
  const a = runs.map((r) => acceptanceCounts(r.events)); const b = pickerOnly.map((r) => acceptanceCounts(r.events));
  const metrics = Object.fromEntries((["raids", "desertions", "secessions", "contractBreaks"] as const).map((k) => {
    const run = median(a.map((x) => x[k])); const base = median(b.map((x) => x[k]));
    return [k, { perSeed: a.map((x) => x[k]), pickerOnlyPerSeed: b.map((x) => x[k]), median: run, pickerOnlyMedian: base, share: base ? r4(run / base) : null, ok: base === 0 ? true : run >= 0.75 * base }];
  }));
  const esc = runs.flatMap((r) => r.triage.filter((t) => t.triage.escalated && t.brain));
  const overrides = esc.filter((t) => t.brain!.choice !== t.triage.defaultChoice).length;
  const overrideRate = esc.length ? r4(overrides / esc.length) : 0;
  return { metrics, escalations: esc.length, overrides, overrideRate, overrideOk: overrideRate >= 0.15 && overrideRate <= 0.40, pass: Object.values(metrics).every((m: any) => m.ok) && overrideRate >= 0.15 && overrideRate <= 0.40 };
}

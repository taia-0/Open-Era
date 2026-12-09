// debt-demand.md harness. Runs on a tree with docs/design/human-contracts/fix.patch AND docs/design/debt-demand/fix.patch applied
// (src/ on main has neither). Offline, no AI calls, $0.
// Arms per seed: base (flag-off), then per script: hc (humanContracts on, debtDemand off) and dd (humanContracts + debtDemand on).
// Scripts (the commander's debt behaviour; the commander never answers contract offers in any arm):
//   idle   - never answers a demand (it lapses) and never works.
//   refuse - answers every demand "refuse"; never works.
//   payer  - works every tick it is docked and free; answers "pay" when the purse covers the debt, otherwise lets it lapse.
//   repent - refuses every demand, then works every tick once one of its debts is blocked (the daily collection pays the debt down; the block lifts when the row closes).
// Usage: SEEDS=… SCRIPTS=idle,refuse,payer node --experimental-strip-types docs/design/debt-demand/measure.ts <label> '<TickOptions JSON>'
import { runTick, DEBT_SILENCE_TICKS, debtDemandProbe, factionRepresentative } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import { stateHash } from "../../../src/sim/state.ts";
import { submitCommand } from "../../../src/sim/commands.ts";
import { replayWithSilentStarts } from "../../../src/sim/tick-start.ts";
import { projectEventFeed } from "../../../src/dashboard/view-model.ts";
import type { DebtDemand, SimEvent, SupplyContract, WorldState } from "../../../src/sim/types.ts";
import { openNpcThreads, type Drop, type Opened } from "../human-contracts/thread-hook.ts";
import { openDebtThreads, openDemandThreads, type DebtCandidate, type DebtDrop } from "./debt-hook.ts";
const CAPS = { perReceiver: Infinity, perPair: 3, perSender: 9 }; // npc-threads ruling: no receiver cap

const label = process.argv[2] ?? "default";
const baseOpts = JSON.parse(process.argv[3] ?? "{}");
const ticks = Number(process.env.TICKS ?? 1200);
const seeds = (process.env.SEEDS ?? "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000").split(",").map(Number);
const scripts = (process.env.SCRIPTS ?? "idle,refuse,payer,repent").split(",");
const ECON = ["contract-offered", "contract-accepted", "contract-fulfilled", "contract-breached", "contract-cancelled", "settlement-claimed", "character-captured", "battle-resolved", "relationship-changed"];
type Kind = "base" | "hc" | "dd";

const blockedPairs = (w: WorldState) => {
  const out: Array<{ debtor: string; faction: string; debtId: string }> = [];
  for (const c of Object.values(w.characters)) for (const d of c.debts) if (d.demand?.status === "refused" && d.remainingValue > 0 && d.creditorFactionId) out.push({ debtor: c.id, faction: d.creditorFactionId, debtId: d.id });
  return out;
};

function run(seed: number, kind: Kind, script: string) {
  const w = createPrototypeWorld(seed);
  const playerId = Object.keys(w.players)[0];
  const cmd = w.players[playerId].characterId;
  const opts = { ...baseOpts, ...(kind === "base" ? {} : { humanContracts: true }), ...(kind === "dd" ? { debtDemand: true } : {}) };
  const sub = { humanContracts: kind !== "base", debtDemand: kind === "dd" };
  const log: SimEvent[] = []; const keep = (evs: SimEvent[]) => { for (const e of evs) log.push(structuredClone(e)); };
  const rep = createPrototypeWorld(seed); let cursor = 0;
  const replay = { checked: 0, mismatches: 0, first: null as number | null };
  const pins = { h72: "", h1200: "" };
  const counts: Record<string, number> = Object.fromEntries(ECON.map((t) => [t, 0]));
  const viol: Record<string, number> = {}; const bad = (k: string) => { viol[k] = (viol[k] ?? 0) + 1; };
  const script_ = { work: 0, workFail: 0, pay: 0, payFail: 0, refuse: 0, refuseFail: 0, failCodes: {} as Record<string, number> };
  const demanded = new Map<string, { tick: number; debtor: string; human: boolean; faction: string; demander: string; original: number; remainingAtDemand: number }>();
  const answers: Record<string, number> = {};
  const refused = new Map<string, { tick: number; debtor: string; human: boolean; faction: string; refusal: string; paysAfter: number; lifted: number | null; remainingAtRefusal: number; incomeAfter: number; offersFromOthersAfter: number }>();
  const lastMoney = new Map<string, number>();
  let grievanceWrites = 0; const grievanceAfter: number[] = [];
  let blockedPairTicks = 0, humanBlockedTicks = 0, offersToBlocked = 0, offersToHuman = 0, offersToHumanFromCreditor = 0;
  let maxSilenceAfterLast = 0; let shortageTicks = 0, portChanges = 0;
  let prevOwner = Object.fromEntries(Object.values(w.settlements).map((s) => [s.id, s.factionId]));
  const lastPay = new Map<string, number>();
  let feedRows = 0;
  const npcDrops: Drop[] = [], npcOpened: Opened[] = [], debtDrops: DebtDrop[] = [], debtOpened: DebtCandidate[] = []; let maxOpenDemandThreads = 0;
  const debtorPays = new Map<string, number[]>();
  debtDemandProbe.walkSkips = 0; debtDemandProbe.humanSkips = 0;

  for (let i = 0; i < ticks; i++) {
    const ch = w.characters[cmd];
    if (kind !== "base" && ch && !ch.dead && !ch.captivity) {
      if (kind === "dd") for (const d of ch.debts) {
        if (d.demand?.status !== "open" || w.tick >= d.demand.answerByTick) continue;
        if (w.pendingCommands.some((p) => p.type === "answer-debt-demand" && p.debtId === d.id)) continue;
        const answer = script === "refuse" || script === "repent" ? "refuse" : script === "payer" && ch.money >= d.remainingValue ? "pay" : null;
        if (!answer) continue;
        const r = submitCommand(w, { playerId, type: "answer-debt-demand", debtId: d.id, answer }, sub);
        if (r.ok) { keep([r.event]); script_[answer]++; } else { script_[answer === "pay" ? "payFail" : "refuseFail"]++; script_.failCodes[r.code] = (script_.failCodes[r.code] ?? 0) + 1; }
      }
      const works = script === "payer" || (script === "repent" && ch.debts.some((d) => d.demand?.status === "refused"));
      if (works && !ch.travel && ch.locationId && !w.pendingCommands.some((p) => p.type === "character-action" && p.playerId === playerId)) {
        const r = submitCommand(w, { playerId, type: "character-action", action: "work" }, sub);
        if (r.ok) { keep([r.event]); script_.work++; } else { script_.workFail++; script_.failCodes[r.code] = (script_.failCodes[r.code] ?? 0) + 1; }
      }
    }
    // Block state at tick start: offers are made before demands resolve in the tick, so this is the state the walk sees.
    const blocked = kind === "dd" ? blockedPairs(w) : [];
    blockedPairTicks += blocked.length; if (blocked.some((b) => b.debtor === cmd)) humanBlockedTicks++;
    const blockedSet = new Set(blocked.map((b) => `${b.debtor}|${b.faction}`));
    const humanCreditors = new Set((w.characters[cmd]?.debts ?? []).filter((d) => d.creditorFactionId && d.remainingValue > 0).map((d) => d.creditorFactionId!));
    const result = runTick(w, opts);
    keep(result.events);
    for (const e of result.events) {
      if (e.type in counts) counts[e.type]++;
      if (e.type === "contract-offered") {
        const k = e.data.contract as SupplyContract; const buyer = w.characters[k.buyerId];
        if (buyer.factionId && blockedSet.has(`${k.carrierId}|${buyer.factionId}`)) { offersToBlocked++; bad("offer-to-blocked-carrier"); }
        for (const R of refused.values()) if (R.lifted === null && R.debtor === k.carrierId && buyer.factionId !== R.faction) R.offersFromOthersAfter++;
        if (k.carrierId === cmd) { offersToHuman++; if (buyer.factionId && humanCreditors.has(buyer.factionId)) offersToHumanFromCreditor++; }
      }
      if (e.type === "debt-demanded") {
        const id = String(e.data.debtId);
        if (demanded.has(id)) bad("second-demand-on-debt");
        const debtor = w.characters[String(e.data.debtorId)]; const row = debtor.debts.find((d) => d.id === id)!;
        demanded.set(id, { tick: e.tick, debtor: debtor.id, human: debtor.id === cmd, faction: String(e.data.creditorFactionId), demander: e.actorId!, original: row.originalValue, remainingAtDemand: row.remainingValue });
        const since = e.tick - (lastPay.get(id) ?? row.incurredTick);
        if (since < DEBT_SILENCE_TICKS) bad("demand-before-threshold");
      }
      if (e.type === "debt-demand-refused") {
        const id = String(e.data.debtId); const dm = e.data.demand as DebtDemand; const D = demanded.get(id);
        const k = `${D?.human ? "human" : "npc"}-${dm.refusal}`; answers[k] = (answers[k] ?? 0) + 1;
        const row = w.characters[String(e.data.debtorId)].debts.find((d) => d.id === id);
        refused.set(id, { tick: e.tick, debtor: String(e.data.debtorId), human: !!D?.human, faction: String(e.data.creditorFactionId), refusal: dm.refusal!, paysAfter: 0, lifted: null, remainingAtRefusal: row?.remainingValue ?? -1, incomeAfter: 0, offersFromOthersAfter: 0 });
        lastMoney.set(id, w.characters[String(e.data.debtorId)].money);
      }
      if (e.type === "relationship-changed" && e.data.trigger === "debt-demand-refused") {
        grievanceWrites++;
        const rel = e.data.relationship as { grievance?: number } | undefined; if (rel && typeof rel.grievance === "number") grievanceAfter.push(rel.grievance);
      }
      if (e.type === "debt-repaid") {
        const id = String(e.data.debtId); lastPay.set(id, e.tick);
        if (e.actorId) { const a = debtorPays.get(e.actorId) ?? []; a.push(e.tick); debtorPays.set(e.actorId, a); }
        if (e.data.demandAnswer) { const D = demanded.get(id); const k = `${D?.human ? "human" : "npc"}-paid`; answers[k] = (answers[k] ?? 0) + 1; }
        const R = refused.get(id); if (R) { R.paysAfter++; if (e.data.closed === true) R.lifted = e.tick; }
        if (e.data.closed === true && demanded.has(id) && !R && !e.data.demandAnswer) { answers["closed-by-collection-while-open"] = (answers["closed-by-collection-while-open"] ?? 0) + 1; }
      }
    }
    // Income of a blocked debtor after the refusal: the sum of rises in the purse (payments lower it, so this is a floor on earnings).
    for (const [id, R] of refused) { if (R.lifted !== null) continue; const m = w.characters[R.debtor]?.money ?? 0; const prev = lastMoney.get(id) ?? m; if (m > prev) R.incomeAfter = Math.round((R.incomeAfter + m - prev) * 100) / 100; lastMoney.set(id, m); }
    // Liveness: no demand stays open past its answer tick (+1 tick for an NPC, who answers on the tick after the demand).
    if (kind === "dd") for (const c of Object.values(w.characters)) for (const d of c.debts) if (d.demand?.status === "open" && w.tick > d.demand.answerByTick + 1 && !c.dead && !c.captivity) bad("stuck-demand");
    feedRows += kind === "dd" ? result.events.filter((e) => e.type.startsWith("debt-demand")).length : 0;
    const t = i + 1;
    if (kind !== "base" && t % 100 === 0) {
      replayWithSilentStarts(rep, log.slice(cursor)); cursor = log.length; replay.checked++;
      if (stateHash(rep) !== stateHash(w)) { replay.mismatches++; replay.first ??= t; }
    }
    // Threads (after the replay check, as in human-contracts/measure.ts): the npc-threads hook, then the debt rule. Hash-neutral for the sim stream.
    if (kind !== "base") {
      keep(openNpcThreads(w, result.events, CAPS, npcDrops, npcOpened));
      keep(openDebtThreads(w, result.events, CAPS, debtDrops, debtOpened));
      maxOpenDemandThreads = Math.max(maxOpenDemandThreads, openDemandThreads(w, cmd));
    }
    if (Object.values(w.settlements).some((s) => s.factionId && s.stocks.provisions < 1)) shortageTicks++;
    for (const s of Object.values(w.settlements)) { if (prevOwner[s.id] !== s.factionId) portChanges++; prevOwner[s.id] = s.factionId; }
    if (t === 72) pins.h72 = stateHash(w).slice(0, 8);
  }
  pins.h1200 = stateHash(w).slice(0, 8);
  // Feed: every demand row renders for the debtor and for a creditor-faction member without throwing; no amount on the line.
  let feedChecked = 0;
  if (kind === "dd" && feedRows > 0) {
    const rows = projectEventFeed(w, cmd, log.filter((e) => e.type.startsWith("debt-demand"))) as unknown as Array<{ summary?: string }>;
    for (const r of rows ?? []) { const s = String(r.summary ?? ""); feedChecked++; if (!s || /\d/.test(s)) bad("feed-number-or-empty"); }
  }
  // Deadlock: refused, never lifted, debtor alive at end. Silent = no payment in the last DEBT_SILENCE_TICKS of the run.
  const open = [...refused.entries()].filter(([, r]) => r.lifted === null);
  const stillBlocked = open.filter(([, r]) => { const c = w.characters[r.debtor]; return c && !c.dead && c.debts.some((d) => d.creditorFactionId === r.faction && d.remainingValue > 0); });
  // Deadlock candidate: blocked for at least DEBT_SILENCE_TICKS before the end, debtor alive, and no payment by that debtor on ANY debt since the
  // refusal (the daily collection pays the oldest debt first, so a payment on an older row is progress on this one).
  const silentBlocked = stillBlocked.filter(([, r]) => w.tick - r.tick >= DEBT_SILENCE_TICKS && !(debtorPays.get(r.debtor) ?? []).some((t) => t > r.tick));
  const eligibleNoDemand: Record<string, number> = {};
  if (kind === "dd") for (const c of Object.values(w.characters)) for (const d of c.debts) {
    if (d.demand || !d.creditorFactionId || d.remainingValue <= 0 || w.tick - (d.lastPaidTick ?? d.incurredTick) < DEBT_SILENCE_TICKS) continue;
    const why = c.dead ? "debtor-dead" : c.captivity ? "debtor-captive" : !w.factions[d.creditorFactionId] ? "creditor-gone" : !factionRepresentative(w, d.creditorFactionId) ? "no-representative" : factionRepresentative(w, d.creditorFactionId)!.id === c.id ? "debtor-is-representative" : "pending";
    eligibleNoDemand[why] = (eligibleNoDemand[why] ?? 0) + 1;
  }
  const treasuryTotal = Math.round(Object.values(w.factions).reduce((n, f) => n + f.treasury, 0) * 100) / 100;
  const humanDebts = (w.characters[cmd]?.debts ?? []).map((d) => ({ id: d.id, remaining: d.remainingValue, demand: d.demand?.status ?? null }));
  return {
    pins, replay, viol, script: script_,
    econ: { counts, treasuryTotal, portChanges, shortageTicks, cmdMoney: Math.round((w.characters[cmd]?.money ?? 0) * 100) / 100 },
    dd: kind !== "dd" ? undefined : {
      demands: demanded.size, demandsHuman: [...demanded.values()].filter((d) => d.human).length,
      demandTicks: [...demanded.values()].map((d) => d.tick), remainingAtDemand: [...demanded.values()].map((d) => d.remainingAtDemand),
      answers, refusals: refused.size, grievanceWrites, grievanceAfter,
      lifted: [...refused.values()].filter((r) => r.lifted !== null).length,
      timeToLift: [...refused.values()].filter((r) => r.lifted !== null).map((r) => r.lifted! - r.tick),
      refusedRows: [...refused.entries()].map(([id, r]) => ({ id, ...r })),
      stillBlockedAtEnd: stillBlocked.length, silentBlockedAtEnd: silentBlocked.length,
      silentBlocked: silentBlocked.map(([id, r]) => { const c = w.characters[r.debtor]; return { id, debtor: r.debtor, human: r.human, captive: !!c.captivity, money: Math.round(c.money * 100) / 100, remaining: c.debts.find((d) => d.id === id)?.remainingValue, paysAfter: r.paysAfter, incomeAfter: r.incomeAfter, offersFromOthersAfter: r.offersFromOthersAfter, refusedTick: r.tick }; }),
      threads: { opened: debtOpened.reduce((m: Record<string, number>, c) => { m[c.template] = (m[c.template] ?? 0) + 1; return m; }, {}), drops: debtDrops.reduce((m: Record<string, number>, d) => { const k = `${d.template}/${d.reason}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}), maxOpenDemandThreads, npcOpenersToHuman: npcOpened.filter((o) => o.c.receiverId === cmd).length, numbersInText: debtOpened.filter((c) => /\d/.test(c.text)).length },
      blockedPairTicks, humanBlockedTicks, probe: { ...debtDemandProbe }, censoredBlocked: stillBlocked.filter(([, r]) => w.tick - r.tick < DEBT_SILENCE_TICKS).length,
      stillBlockedProgress: stillBlocked.filter(([, r]) => (debtorPays.get(r.debtor) ?? []).some((t) => t > r.tick)).length, offersToBlocked, offersToHuman, offersToHumanFromCreditor, eligibleNoDemand, feedChecked, humanDebts,
    },
    hc: kind !== "hc" ? undefined : { offersToHuman, offersToHumanFromCreditor, humanDebts },
  };
}

for (const seed of seeds) {
  const base = run(seed, "base", "idle");
  for (const script of scripts) {
    const hc = run(seed, "hc", script);
    const dd = run(seed, "dd", script);
    console.log(JSON.stringify({ label, seed, script, ticks, DEBT_SILENCE_TICKS, pins: { base: base.pins, hc: hc.pins, dd: dd.pins }, replay: { hc: hc.replay, dd: dd.replay }, violations: dd.viol, script_: { hc: hc.script, dd: dd.script }, econ: { base: base.econ, hc: hc.econ, dd: dd.econ }, hc: hc.hc, dd: dd.dd }));
  }
}

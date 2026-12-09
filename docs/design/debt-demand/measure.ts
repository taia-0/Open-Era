// debt-demand.md rev 3 harness. Runs on a tree with docs/design/human-contracts/fix.patch AND docs/design/debt-demand/fix.patch applied
// (src/ on main has neither). Offline, no AI calls, $0.
// Arms per seed: base (flag-off), then per script: hc (humanContracts on, debtDemand off) and dd (humanContracts + debtDemand on).
// Scripts (the commander's debt behaviour; the commander never answers contract offers in any arm):
//   idle     - never answers a demand (it lapses) and never works.
//   refuse   - answers every demand "refuse"; never works.
//   payer    - works every tick it is docked and free; answers a demand with pay min(debt, purse) when the purse is at least min(1, debt) (good faith, rev 3 ruling 5).
//   repent   - refuses every demand, then works every tick while any of its debts is refused, and pays a refused debt in full through the verb as soon as the purse covers it (rulings 3, 4).
//   latepay  - (rev 2 extra, kept by ruling 6) idle until a demand is open, then works; answers pay min(debt, purse) once the purse is at least 1 and stops working after it. Exercises part payments and repeat demands.
//   centpay  - (rev 3 extra) as latepay, but answers every demand with pay 0.01: the "pay a cent, reset the clock" exploit that ruling 5 closes. Exercises the short-payment path (applied, counted as a refusal) and its replay.
// Usage: SEEDS=… SCRIPTS=idle,refuse,payer,repent,latepay,centpay node --experimental-strip-types docs/design/debt-demand/measure.ts <label> '<TickOptions JSON>'
import { runTick, DEBT_SILENCE_TICKS, debtDemandProbe, factionRepresentative } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import { stateHash } from "../../../src/sim/state.ts";
import { submitCommand } from "../../../src/sim/commands.ts";
import { replayWithSilentStarts } from "../../../src/sim/tick-start.ts";
import { projectEventFeed } from "../../../src/dashboard/view-model.ts";
import type { DebtDemand, SimEvent, SupplyContract, WorldState } from "../../../src/sim/types.ts";
import { openNpcThreads, unreadCount, type Drop, type Opened } from "../human-contracts/thread-hook.ts";
import { debtThread, demandClosed, openDebtThreads, openDemandThreads, type DebtCandidate, type DebtDrop } from "./debt-hook.ts";
const CAPS = { perReceiver: Infinity, perPair: 3, perSender: 9 }; // npc-threads ruling: no receiver cap (the debt rule reads no cap, ruling 6)

const label = process.argv[2] ?? "default";
const baseOpts = JSON.parse(process.argv[3] ?? "{}");
const ticks = Number(process.env.TICKS ?? 1200);
const seeds = (process.env.SEEDS ?? "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000").split(",").map(Number);
const scripts = (process.env.SCRIPTS ?? "idle,refuse,payer,repent,latepay,centpay").split(",");
const ECON = ["contract-offered", "contract-accepted", "contract-fulfilled", "contract-breached", "contract-cancelled", "settlement-claimed", "character-captured", "battle-resolved", "relationship-changed"];
type Kind = "base" | "hc" | "dd";
const r2 = (x: number) => Math.round(x * 100) / 100;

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
  // Per debt: every demand ever made on it, in order.
  const demands = new Map<string, Array<{ tick: number; debtor: string; human: boolean; faction: string; demander: string; remainingAtDemand: number; moneyAtDemand: number; outcome?: string; outcomeTick?: number }>>();
  const answers: Record<string, number> = {};
  const refused = new Map<string, { tick: number; debtor: string; human: boolean; faction: string; refusal: string; paysAfter: number; lifted: number | null; liftedBy: string | null; remainingAtRefusal: number; moneyAtRefusal: number; incomeAfter: number }>();
  const lastMoney = new Map<string, number>();
  let grievanceWrites = 0; const grievanceAfter: number[] = [];
  let blockedPairTicks = 0, humanBlockedTicks = 0, offersToBlocked = 0, offersOnLiftTick = 0, offersToHuman = 0;
  let shortageTicks = 0, portChanges = 0, feedRows = 0;
  let prevOwner = Object.fromEntries(Object.values(w.settlements).map((s) => [s.id, s.factionId]));
  const lastPay = new Map<string, number>();
  const debtorPays = new Map<string, number[]>();
  const shortPays: Array<{ debtor: string; human: boolean; paid: number; remainingAfter: number; money: number }> = [];
  const partPays: Array<{ debtor: string; human: boolean; paid: number; remainingAfter: number; money: number }> = [];
  const fullPays: Array<{ human: boolean; viaVerb: boolean; onDemand: string }> = [];
  debtDemandProbe.walkSkips = 0; debtDemandProbe.humanSkips = 0; debtDemandProbe.funnel = {}; debtDemandProbe.mode = "blocked";
  const npcDrops: Drop[] = [], npcOpened: Opened[] = [], debtDrops: DebtDrop[] = [], debtOpened: DebtCandidate[] = [];
  let maxOpenDemandThreads = 0;
  const lapse = { threads: 0, leftRequest: 0, unread: 0, bad: 0 };
  const lapsedDebts: string[] = []; const pendingShort = new Set<string>();

  let started = false; // latepay: set once the first demand is open
  for (let i = 0; i < ticks; i++) {
    const ch = w.characters[cmd];
    if (kind !== "base" && ch && !ch.dead && !ch.captivity) {
      const rows = ch.debts;
      const answerQueued = (id: string) => w.pendingCommands.some((p) => p.type === "answer-debt-demand" && p.debtId === id);
      const ask = (debtId: string, answer: "pay" | "refuse", amount?: number) => {
        const r = submitCommand(w, { playerId, type: "answer-debt-demand", debtId, answer, ...(amount !== undefined ? { amount } : {}) }, sub);
        if (r.ok) { keep([r.event]); script_[answer]++; } else { script_[answer === "pay" ? "payFail" : "refuseFail"]++; script_.failCodes[r.code] = (script_.failCodes[r.code] ?? 0) + 1; }
      };
      let work = false;
      if (kind === "dd") {
        for (const d of rows) {
          if (answerQueued(d.id)) continue;
          const open = d.demand?.status === "open" && w.tick < d.demand.answerByTick;
          const isRefused = d.demand?.status === "refused";
          const canPay = (ch.money >= Math.min(1, d.remainingValue));
          if (script === "refuse" && open) ask(d.id, "refuse");
          else if (script === "payer" && open && canPay) ask(d.id, "pay", r2(Math.min(d.remainingValue, ch.money)));
          else if (script === "repent") {
            if (open) ask(d.id, "refuse");
            else if (isRefused && ch.money >= d.remainingValue) ask(d.id, "pay", d.remainingValue);
          } else if (script === "latepay" && open && canPay) { ask(d.id, "pay", r2(Math.min(d.remainingValue, ch.money))); }
          else if (script === "centpay" && open && canPay) { ask(d.id, "pay", 0.01); }
        }
        if (script === "latepay" && rows.some((d) => d.demand?.status === "open" && w.tick < d.demand.answerByTick) && !started) started = true;
        if (script === "latepay" || script === "centpay") { started = rows.some((d) => d.demand?.status === "open" && w.tick < d.demand.answerByTick); work = started; }
        if (script === "repent") work = rows.some((d) => d.demand?.status === "refused");
      }
      if (script === "payer") work = true;
      if (kind === "hc" && script === "payer") work = true;
      if (work && !ch.travel && ch.locationId && !w.pendingCommands.some((p) => p.type === "character-action" && p.playerId === playerId)) {
        const r = submitCommand(w, { playerId, type: "character-action", action: "work" }, sub);
        if (r.ok) { keep([r.event]); script_.work++; } else { script_.workFail++; script_.failCodes[r.code] = (script_.failCodes[r.code] ?? 0) + 1; }
      }
    }
    // Block state at tick start: offers are made before demands resolve in the tick, so this is the state the walk sees.
    const blocked = kind === "dd" ? blockedPairs(w) : [];
    blockedPairTicks += blocked.length; if (blocked.some((b) => b.debtor === cmd)) humanBlockedTicks++;
    const blockedSet = new Set(blocked.map((b) => `${b.debtor}|${b.faction}`));
    const result = runTick(w, opts);
    keep(result.events);
    for (const e of result.events) {
      if (e.type in counts) counts[e.type]++;
      if (e.type === "contract-offered") {
        const k = e.data.contract as SupplyContract; const buyer = w.characters[k.buyerId];
        if (buyer.factionId && blockedSet.has(`${k.carrierId}|${buyer.factionId}`)) {
          // A pay command that closes the debt runs earlier in the same tick than the offer step, so the pair was already unblocked when the walk ran.
          const liftedFirst = result.events.some((x, xi) => xi < result.events.indexOf(e) && x.type === "debt-repaid" && x.actorId === k.carrierId && x.data.closed === true && !!x.data.commandId);
          if (liftedFirst) offersOnLiftTick++; else { offersToBlocked++; bad("offer-to-blocked-carrier"); }
        }
        if (k.carrierId === cmd) offersToHuman++;
      }
      if (e.type === "debt-demanded") {
        const id = String(e.data.debtId);
        const hist = demands.get(id) ?? []; demands.set(id, hist);
        const prev = hist[hist.length - 1];
        if (prev && prev.outcome === undefined) bad("demand-while-open");
        if (prev && (prev.outcome === "refused" || prev.outcome === "lapsed" || prev.outcome === "short")) bad("demand-after-refusal");
        const debtor = w.characters[String(e.data.debtorId)]; const row = debtor.debts.find((d) => d.id === id)!;
        hist.push({ tick: e.tick, debtor: debtor.id, human: debtor.id === cmd, faction: String(e.data.creditorFactionId), demander: e.actorId!, remainingAtDemand: row.remainingValue, moneyAtDemand: r2(debtor.money) });
        const since = e.tick - (lastPay.get(id) ?? row.incurredTick);
        if (since < DEBT_SILENCE_TICKS) bad("demand-before-threshold");
      }
      if (e.type === "debt-demand-refused") {
        const id = String(e.data.debtId); const dm = e.data.demand as DebtDemand; pendingShort.delete(id);
        const hist = demands.get(id); const D = hist?.[hist.length - 1];
        if (!D || D.outcome !== undefined) bad("refusal-without-open-demand"); else { D.outcome = dm.refusal; D.outcomeTick = e.tick; }
        const k = `${D?.human ? "human" : "npc"}-${dm.refusal}`; answers[k] = (answers[k] ?? 0) + 1;
        if (!D?.human && Number(e.data.debtorMoney) > 0) bad("npc-refused-with-purse");
        const row = w.characters[String(e.data.debtorId)].debts.find((d) => d.id === id);
        refused.set(id, { tick: e.tick, debtor: String(e.data.debtorId), human: !!D?.human, faction: String(e.data.creditorFactionId), refusal: dm.refusal!, paysAfter: 0, lifted: null, liftedBy: null, remainingAtRefusal: row?.remainingValue ?? -1, moneyAtRefusal: r2(Number(e.data.debtorMoney)), incomeAfter: 0 });
        lastMoney.set(id, w.characters[String(e.data.debtorId)].money);
        if (D?.human && dm.refusal === "lapsed") lapsedDebts.push(id);
      }
      if (e.type === "relationship-changed" && e.data.trigger === "debt-demand-refused") {
        grievanceWrites++;
        const rel = e.data.relationship as { grievance?: number } | undefined; if (rel && typeof rel.grievance === "number") grievanceAfter.push(rel.grievance);
      }
      if (e.type === "debt-repaid") {
        const id = String(e.data.debtId); lastPay.set(id, e.tick);
        if (e.actorId) { const a = debtorPays.get(e.actorId) ?? []; a.push(e.tick); debtorPays.set(e.actorId, a); }
        const hist = demands.get(id); const D = hist?.[hist.length - 1]; const human = e.actorId === cmd;
        const closed = e.data.closed === true; const via = e.data.commandId ? "verb" : "collection";
        const open = D && D.outcome === undefined;
        const answer = e.data.demandAnswer as string | undefined; const who = human ? "human" : "npc";
        const pursePrev = r2(Number(e.data.characterMoney) + Number(e.data.paid));
        if (open && answer === "part") {
          D.outcome = "part"; D.outcomeTick = e.tick; answers[`${who}-part`] = (answers[`${who}-part`] ?? 0) + 1;
        } else if (open && closed) {
          // A full payment: the answer "paid" by the verb or an NPC, or a full payoff by the daily collection (no answer, ruling 2: any route that clears the debt closes it).
          D.outcome = "paid"; D.outcomeTick = e.tick; const k = `${who}-paid${answer === undefined ? "-by-collection" : ""}`; answers[k] = (answers[k] ?? 0) + 1;
        }
        if (answer === "part") {
          partPays.push({ debtor: String(e.actorId), human, paid: Number(e.data.paid), remainingAfter: Number(e.data.remainingValue), money: Number(e.data.characterMoney) });
          // Good faith: at least min(debt, purse) at answer time, so a part payment (debt left over) takes the whole purse.
          if (Math.abs(Number(e.data.characterMoney)) > 0.005) bad(`${who}-part-pay-left-purse`);
        }
        if (answer === "short") {
          shortPays.push({ debtor: String(e.actorId), human, paid: Number(e.data.paid), remainingAfter: Number(e.data.remainingValue), money: Number(e.data.characterMoney) });
          if (!(Number(e.data.remainingValue) > 0) || !(Number(e.data.characterMoney) > 0.005)) bad("short-pay-was-good-faith");
          if (!human) bad("npc-short-pay");
          pendingShort.add(id);
        }
        // Ruling 2: a payment that is not an answer (the daily collection, or a payment on a refused row) never closes an open demand unless it closes the row.
        if (answer === undefined && !closed && open) { const row = w.characters[String(e.actorId)]?.debts.find((d) => d.id === id); if (row && row.demand?.status !== "open") bad("collection-answered-a-demand"); }
        const R = refused.get(id); if (R) { R.paysAfter++; if (closed) { R.lifted = e.tick; R.liftedBy = via; } }
        if (closed && hist?.length) fullPays.push({ human, viaVerb: via === "verb", onDemand: R ? "refused" : open ? "open" : "none" });
      }
    }
    if (pendingShort.size) { bad("short-payment-without-refusal"); pendingShort.clear(); }
    // Liveness: no demand stays open past its answer tick (+1 tick for an NPC, who answers on the tick after the demand).
    if (kind === "dd") for (const c of Object.values(w.characters)) for (const d of c.debts) if (d.demand?.status === "open" && w.tick > d.demand.answerByTick + 1 && !c.dead && !c.captivity) bad("stuck-demand");
    // A closed row must no longer block: no refused row survives with remaining 0, and the blocked set never holds a row that is gone.
    if (kind === "dd") for (const c of Object.values(w.characters)) for (const d of c.debts) if (d.remainingValue <= 0) bad("zero-remaining-row-kept");
    // Income of a blocked debtor after the refusal (a floor on earnings: payments lower the purse).
    for (const [id, R] of refused) { if (R.lifted !== null) continue; const m = w.characters[R.debtor]?.money ?? 0; const prev = lastMoney.get(id) ?? m; if (m > prev) R.incomeAfter = r2(R.incomeAfter + m - prev); lastMoney.set(id, m); }
    feedRows += kind === "dd" ? result.events.filter((e) => e.type.startsWith("debt-demand")).length : 0;
    const t = i + 1;
    if (kind !== "base" && t % 100 === 0) {
      replayWithSilentStarts(rep, log.slice(cursor)); cursor = log.length; replay.checked++;
      if (stateHash(rep) !== stateHash(w)) { replay.mismatches++; replay.first ??= t; }
    }
    // Threads (after the replay check, as in human-contracts/measure.ts): the npc-threads hook, then the debt rule. Hash-neutral for the sim stream.
    if (kind !== "base") {
      keep(openNpcThreads(w, result.events, CAPS, npcDrops, npcOpened));
      keep(openDebtThreads(w, result.events, debtDrops, debtOpened));
      maxOpenDemandThreads = Math.max(maxOpenDemandThreads, openDemandThreads(w, cmd));
      // Ruling 5: a lapsed demand leaves the request tab and stays unread (the harness player never reads).
      for (const e of result.events) if (e.type === "debt-demand-refused" && (e.data.demand as DebtDemand).refusal === "lapsed" && e.actorId === cmd) {
        const th = debtThread(w, String(e.data.debtId));
        if (!th) continue; // dropped by feed-visibility or sender-unknown; counted in the drops
        lapse.threads++;
        const opener = w.conversationMessages.find((m) => m.threadId === th.id && (m as any).origin?.trigger === "debt-demanded");
        if (opener && demandClosed(w, opener) && !w.conversationMessages.some((m) => m.threadId === th.id && m.senderId === cmd)) lapse.leftRequest++; else lapse.bad++;
        if (unreadCount(w, th.id, null) >= 1) lapse.unread++;
      }
    }
    if (Object.values(w.settlements).some((s) => s.factionId && s.stocks.provisions < 1)) shortageTicks++;
    for (const s of Object.values(w.settlements)) { if (prevOwner[s.id] !== s.factionId) portChanges++; prevOwner[s.id] = s.factionId; }
    if (t === 72) pins.h72 = stateHash(w).slice(0, 8);
  }
  pins.h1200 = stateHash(w).slice(0, 8);
  // Feed: every demand row renders for the debtor without throwing and carries no digit.
  let feedChecked = 0;
  if (kind === "dd" && feedRows > 0) {
    const rows = projectEventFeed(w, cmd, log.filter((e) => e.type.startsWith("debt-demand"))) as unknown as Array<{ summary?: string }>;
    for (const r of rows ?? []) { const s = String(r.summary ?? ""); feedChecked++; if (!s || /\d/.test(s)) bad("feed-number-or-empty"); }
  }
  // Threads: one thread per debt, none shared, none dropped by a pair rule or a cap; cross-posts of other topics into a debt thread.
  const threadByDebt = new Map<string, Set<string>>(); const debtsByThread = new Map<string, Set<string>>();
  for (const m of w.conversationMessages) { const id = (m as any).origin?.debtId as string | undefined; if (!id) continue; (threadByDebt.get(id) ?? threadByDebt.set(id, new Set()).get(id)!).add(m.threadId); (debtsByThread.get(m.threadId) ?? debtsByThread.set(m.threadId, new Set()).get(m.threadId)!).add(id); }
  for (const [, s] of threadByDebt) if (s.size !== 1) bad("debt-in-several-threads");
  for (const [, s] of debtsByThread) if (s.size !== 1) bad("threads-share-a-debt");
  const debtThreadIds = new Set([...threadByDebt.values()].flatMap((s) => [...s]));
  const crossPosts = w.conversationMessages.filter((m) => debtThreadIds.has(m.threadId) && !(m as any).origin?.debtId && (m as any).origin).length;
  // Deadlock: refused, never lifted, debtor alive at end, refused >= DEBT_SILENCE_TICKS before the end, and no payment by that debtor on ANY debt since the refusal.
  const open = [...refused.entries()].filter(([, r]) => r.lifted === null);
  const stillBlocked = open.filter(([, r]) => { const c = w.characters[r.debtor]; return c && !c.dead && c.debts.some((d) => d.creditorFactionId === r.faction && d.remainingValue > 0 && d.id !== undefined); });
  const silentBlocked = stillBlocked.filter(([, r]) => w.tick - r.tick >= DEBT_SILENCE_TICKS && !(debtorPays.get(r.debtor) ?? []).some((t) => t > r.tick));
  const eligibleNoDemand: Record<string, number> = {};
  if (kind === "dd") for (const c of Object.values(w.characters)) for (const d of c.debts) {
    if (d.demand || !d.creditorFactionId || d.remainingValue <= 0 || w.tick - (d.lastPaidTick ?? d.incurredTick) < DEBT_SILENCE_TICKS) continue;
    const why = c.dead ? "debtor-dead" : c.captivity ? "debtor-captive" : !w.factions[d.creditorFactionId] ? "creditor-gone" : !factionRepresentative(w, d.creditorFactionId) ? "no-representative" : factionRepresentative(w, d.creditorFactionId)!.id === c.id ? "debtor-is-representative" : "pending";
    eligibleNoDemand[why] = (eligibleNoDemand[why] ?? 0) + 1;
  }
  const treasuryTotal = Math.round(Object.values(w.factions).reduce((n, f) => n + f.treasury, 0) * 100) / 100;
  const allDemands = [...demands.values()].flat();
  return {
    pins, replay, viol, script: script_,
    econ: { counts, treasuryTotal, portChanges, shortageTicks, cmdMoney: r2(w.characters[cmd]?.money ?? 0) },
    dd: kind !== "dd" ? undefined : {
      demands: allDemands.length, demandsHuman: allDemands.filter((d) => d.human).length, debtsDemanded: demands.size,
      repeatDemands: [...demands.values()].filter((h) => h.length > 1).reduce((n, h) => n + h.length - 1, 0),
      demandTicks: allDemands.map((d) => d.tick), remainingAtDemand: allDemands.map((d) => d.remainingAtDemand),
      moneyAtDemandNpc: allDemands.filter((d) => !d.human).map((d) => d.moneyAtDemand),
      outcomes: allDemands.reduce((m: Record<string, number>, d) => { const k = `${d.human ? "human" : "npc"}-${d.outcome ?? "unresolved"}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
      answers, refusals: refused.size, grievanceWrites, grievanceAfter,
      shortPays: { n: shortPays.length, human: shortPays.filter((p) => p.human).length, paid: shortPays.map((p) => p.paid), moneyAfter: shortPays.map((p) => p.money) },
      partPays: { n: partPays.length, human: partPays.filter((p) => p.human).length, npc: partPays.filter((p) => !p.human).length, paidNpc: partPays.filter((p) => !p.human).map((p) => p.paid), remainingAfterNpc: partPays.filter((p) => !p.human).map((p) => p.remainingAfter) },
      lifted: [...refused.values()].filter((r) => r.lifted !== null).length,
      liftedBy: [...refused.values()].filter((r) => r.lifted !== null).reduce((m: Record<string, number>, r) => { const k = `${r.human ? "human" : "npc"}-${r.liftedBy}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
      timeToLift: [...refused.values()].filter((r) => r.lifted !== null).map((r) => r.lifted! - r.tick),
      refusedRows: [...refused.entries()].map(([id, r]) => ({ id, ...r })),
      stillBlockedAtEnd: stillBlocked.length, silentBlockedAtEnd: silentBlocked.length,
      silentBlocked: silentBlocked.map(([id, r]) => { const c = w.characters[r.debtor]; return { id, debtor: r.debtor, human: r.human, captive: !!c.captivity, money: r2(c.money), remaining: c.debts.find((d) => d.id === id)?.remainingValue, paysAfter: r.paysAfter, incomeAfter: r.incomeAfter, refusedTick: r.tick }; }),
      threads: { opened: debtOpened.reduce((m: Record<string, number>, c) => { m[c.template] = (m[c.template] ?? 0) + 1; return m; }, {}), drops: debtDrops.reduce((m: Record<string, number>, d) => { const k = `${d.template}/${d.reason}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}), maxOpenDemandThreads, debtThreads: threadByDebt.size, crossPosts, numbersInText: debtOpened.filter((c) => /\d/.test(c.text)).length, lapse },
      probe: { walkSkips: debtDemandProbe.walkSkips, humanSkips: debtDemandProbe.humanSkips, funnel: { ...debtDemandProbe.funnel } },
      blockedPairTicks, humanBlockedTicks, offersToBlocked, offersOnLiftTick, offersToHuman, eligibleNoDemand, feedChecked,
      stillBlockedProgress: stillBlocked.filter(([, r]) => (debtorPays.get(r.debtor) ?? []).some((t) => t > r.tick)).length,
      censoredBlocked: stillBlocked.filter(([, r]) => w.tick - r.tick < DEBT_SILENCE_TICKS).length,
    },
    hc: kind !== "hc" ? undefined : { offersToHuman },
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

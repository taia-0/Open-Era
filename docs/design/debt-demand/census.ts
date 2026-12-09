// debt-demand.md: flag-off census of captivity debts, to derive the "overdue" threshold from what repayment actually looks like.
// Usage: node --experimental-strip-types docs/design/debt-demand/census.ts '<TickOptions JSON>'   (13 seeds x 1,200 ticks, offline)
import { runTick } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import type { SupplyContract } from "../../../src/sim/types.ts";
const opts = JSON.parse(process.argv[2] ?? "{}");
const seeds = (process.env.SEEDS ?? "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000").split(",").map(Number);
const TICKS = 1200;
type Row = { seed: number; id: string; debtor: string; human: boolean; creditor: string | null; born: number; original: number; pays: number[]; closed: number | null };
const rows: Row[] = [];
let carrierWithDebtToBuyerFaction = 0, offersTotal = 0, acceptedWithDebt = 0;
for (const seed of seeds) {
  const w = createPrototypeWorld(seed);
  const humans = new Set(Object.values(w.characters).filter((c) => c.controller.kind === "human").map((c) => c.id));
  const byId = new Map<string, Row>();
  for (let i = 0; i < TICKS; i++) {
    const r = runTick(w, { ...opts });
    for (const e of r.events) {
      if (e.type === "captivity-released") {
        const d = e.data.debt as { id: string; originalValue: number; creditorFactionId: string | null } | undefined;
        if (d) { const row: Row = { seed, id: d.id, debtor: e.actorId!, human: humans.has(e.actorId!), creditor: d.creditorFactionId, born: e.tick, original: d.originalValue, pays: [], closed: null }; rows.push(row); byId.set(d.id, row); }
      }
      if (e.type === "debt-repaid") { const row = byId.get(String(e.data.debtId)); if (row) { row.pays.push(e.tick); if (e.data.closed === true) row.closed = e.tick; } }
      if (e.type === "contract-offered") {
        offersTotal++;
        const k = e.data.contract as SupplyContract; const carrier = w.characters[k.carrierId]; const buyer = w.characters[k.buyerId];
        if (buyer.factionId && carrier.debts.some((d) => d.creditorFactionId === buyer.factionId && d.remainingValue > 0)) carrierWithDebtToBuyerFaction++;
      }
      if (e.type === "contract-accepted") {
        const k = e.data.contract as SupplyContract; const carrier = w.characters[k.carrierId]; const buyer = w.characters[k.buyerId];
        if (buyer.factionId && carrier.debts.some((d) => d.creditorFactionId === buyer.factionId && d.remainingValue > 0)) acceptedWithDebt++;
      }
    }
  }
}
const q = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const dist = (xs: number[]) => ({ n: xs.length, min: q(xs, 0), p50: q(xs, 0.5), p90: q(xs, 0.9), p95: q(xs, 0.95), p99: q(xs, 0.99), max: q(xs, 1) });
const fac = rows.filter((r) => r.creditor !== null);
const gaps: number[] = [], firstLag: number[] = [], silentAtEnd: number[] = [], silentAtEndNpc: number[] = [], closeLag: number[] = [];
for (const r of fac) {
  let prev = r.born;
  for (const t of r.pays) { gaps.push(t - prev); prev = t; }
  if (r.pays.length) firstLag.push(r.pays[0] - r.born);
  if (r.closed !== null) closeLag.push(r.closed - r.born);
  else { silentAtEnd.push(TICKS - prev); if (!r.human) silentAtEndNpc.push(TICKS - prev); }
}
// Longest stretch without a payment inside each debt's life (born -> closed, or born -> end), the quantity a demand trigger would compare against.
const longest = fac.map((r) => { let prev = r.born, m = 0; for (const t of r.pays) { m = Math.max(m, t - prev); prev = t; } if (r.closed === null) m = Math.max(m, TICKS - prev); return m; });
const longestClosed = fac.filter((r) => r.closed !== null).map((r) => { let prev = r.born, m = 0; for (const t of r.pays) { m = Math.max(m, t - prev); prev = t; } return m; });
console.log(JSON.stringify({
  opts, debts: rows.length, withFactionCreditor: fac.length, noCreditor: rows.length - fac.length,
  humanDebts: fac.filter((r) => r.human).length, humanDebtsWithAnyPayment: fac.filter((r) => r.human && r.pays.length).length,
  npcDebts: fac.filter((r) => !r.human).length, npcNeverPaid: fac.filter((r) => !r.human && !r.pays.length).length,
  closed: fac.filter((r) => r.closed !== null).length,
  gapBetweenPayments: dist(gaps), firstPaymentLag: dist(firstLag), closeLag: dist(closeLag),
  longestSilenceClosedDebts: dist(longestClosed), longestSilenceAll: dist(longest), silentAtEndOpen: dist(silentAtEnd), silentAtEndOpenNpc: dist(silentAtEndNpc),
  original: dist(fac.map((r) => r.original)),
  ...(process.env.DUMP ? { raw: { longestClosed, gaps } } : {}),
  contracts: { offersTotal, offersToCarrierOwingBuyerFaction: carrierWithDebtToBuyerFaction, acceptedByCarrierOwingBuyerFaction: acceptedWithDebt },
}));

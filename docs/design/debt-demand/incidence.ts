// debt-demand.md rev 2 §8.3 (Lead ruling 2): who can the existing contract gates block at all? FLAG-OFF, so the world is the unpatched one (pins unchanged).
// The probe in engine.ts `offerAutonomousSupply` runs in mode "owes": every NPC carrier that owes the buyer's faction (any open debt row, no demand needed)
// is followed through the walk. That is the upper bound for any block keyed on a debt to the buyer's faction: even if EVERY such debtor were blocked.
// Also: how offers spread over carriers (the walk takes the first acceptable carrier in id order).
// MODE=all follows every character instead (the baseline: how a carrier of any kind fares in the same walk).
// Usage: node --experimental-strip-types docs/design/debt-demand/incidence.ts '<TickOptions JSON>'
import { runTick, debtDemandProbe } from "../../../src/sim/engine.ts";
import { createPrototypeWorld } from "../../../src/sim/scenario.ts";
import { stateHash } from "../../../src/sim/state.ts";
import type { SupplyContract } from "../../../src/sim/types.ts";
const opts = JSON.parse(process.argv[2] ?? "{}");
const seeds = (process.env.SEEDS ?? "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000").split(",").map(Number);
debtDemandProbe.mode = (process.env.MODE === "all" ? "all" : "owes"); debtDemandProbe.funnel = {};
const offersBy: Record<string, number> = {}; let offers = 0, offersToOwing = 0, offersToHuman = 0; const pins: Record<number, string> = {};
const npcCount: number[] = []; let ownerOfAnyDebtCharacters = 0;
for (const seed of seeds) {
  const w = createPrototypeWorld(seed);
  const human = new Set(Object.values(w.characters).filter((c) => c.controller.kind === "human").map((c) => c.id));
  const everDebtor = new Set<string>();
  npcCount.push(Object.values(w.characters).filter((c) => c.controller.kind === "autonomous").length);
  for (let i = 0; i < 1200; i++) {
    const r = runTick(w, { ...opts });
    for (const c of Object.values(w.characters)) if (c.debts.length) everDebtor.add(c.id);
    for (const e of r.events) if (e.type === "contract-offered") {
      const k = e.data.contract as SupplyContract; const buyer = w.characters[k.buyerId]; const carrier = w.characters[k.carrierId];
      offers++; offersBy[`${seed}|${k.carrierId}`] = (offersBy[`${seed}|${k.carrierId}`] ?? 0) + 1;
      if (human.has(k.carrierId)) offersToHuman++;
      if (buyer.factionId && carrier.debts.some((d) => d.creditorFactionId === buyer.factionId && d.remainingValue > 0)) offersToOwing++;
    }
  }
  ownerOfAnyDebtCharacters += [...everDebtor].filter((id) => !human.has(id)).length;
  pins[seed] = stateHash(w).slice(0, 8);
}
const per = Object.entries(offersBy).map(([k, n]) => ({ seed: k.split("|")[0], id: k.split("|")[1], n })).sort((a, b) => b.n - a.n);
const top5 = per.slice(0, 5).reduce((n, x) => n + x.n, 0);
console.log(JSON.stringify({ opts, offers, offersToHuman, offersToCarrierOwingBuyerFaction: offersToOwing, distinctCarriersOffered: per.length, npcCharactersPerSeedMinMax: [Math.min(...npcCount), Math.max(...npcCount)], npcCharactersTotal: npcCount.reduce((a, b) => a + b, 0), npcEverDebtors: ownerOfAnyDebtCharacters,
  carrierShare: { top1: per[0]?.n, top5, top5Share: Math.round((top5 / offers) * 1000) / 1000 }, funnel: debtDemandProbe.funnel, h1200: pins }));

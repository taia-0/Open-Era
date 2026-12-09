// occupation-atl diagnosis harness (docs/occupation-atl/README.md). Offline, no AI, $0.
// Runs one arm (a set of layers, occupation on) over seeds × ticks and writes one JSON line per hold
// (claim to next claim or secession, as scripts/occupation-sweep.ts defines it) plus one summary line per run.
// Replay is checked every 100 ticks against replayWithSilentStarts.
//   node --experimental-strip-types docs/occupation-atl/diag.ts --arm OATL [--seeds ...] [--ticks 1200] --out file.jsonl
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runTick, type TickOptions } from "../../src/sim/engine.ts";
import { allLayersOff } from "../../src/sim/layers.ts";
import { createPrototypeWorld } from "../../src/sim/scenario.ts";
import { stateHash } from "../../src/sim/state.ts";
import { replayWithSilentStarts } from "../../src/sim/tick-start.ts";
import { isRetired } from "../../src/sim/lifecycle.ts";
import type { SimEvent, WorldState } from "../../src/sim/types.ts";

const { values } = parseArgs({ options: { arm: { type: "string", default: "O" }, seeds: { type: "string", default: "1847,2718,4096,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000" }, ticks: { type: "string", default: "1200" }, out: { type: "string" }, extra: { type: "string", default: "{}" } } });
const seeds = values.seeds!.split(",").map(Number);
const ticks = Number(values.ticks);
const arm = values.arm!;
// Letters: O occupation, A alliances, T portTransfer, L lifecycle, S secessionAftermath. "-" alone = all layers off.
const has = (c: string) => arm.includes(c);
const options: TickOptions = allLayersOff({ occupation: has("O"), alliances: has("A"), portTransfer: has("T"), lifecycle: has("L"), secessionAftermath: has("S"), ...JSON.parse(values.extra!) });

const portsOf = (w: WorldState, f: string | null) => f ? Object.values(w.settlements).filter((s) => s.factionId === f).length : 0;
const membersOf = (w: WorldState, f: string | null) => f ? Object.values(w.characters).filter((c) => !c.dead && c.factionId === f).length : 0;
const freeOf = (w: WorldState, f: string | null) => f ? Object.values(w.characters).filter((c) => !c.dead && c.factionId === f && !c.captivity && !isRetired(c)).length : 0;

interface Hold { seed: number; arm: string; port: string; tick: number; from: string | null; by: string | null; claimer: string; hs: number[]; lastH: number; lastTerms: Record<string, number> | null; maxH: number; end: number; ended: boolean; endType: string | null; newFaction: string | null; flip120: boolean; flipAny: boolean; purchased: number; integrated: number | null; attemptsFrom: number; attemptsOther: number; defectors: number; fromPorts0: number; fromMembers0: number; fromFree0: number; fromPortsEnd: number | null; fromMembersEnd: number | null; fromRetired: number; fromReturned: number; fromPromoted: number; fromDied: number; claimerIsReturnee: boolean }

const lines: string[] = [];
for (const seed of seeds) {
  const w = createPrototypeWorld(seed); const rep = createPrototypeWorld(seed);
  const log: SimEvent[] = []; let cursor = 0; let replayChecks = 0, replayMismatch = 0; let firstMismatch: number | null = null;
  const holds: Hold[] = []; const open = new Map<string, Hold>();
  const returnees = new Set<string>();
  const counts: Record<string, number> = {};
  let hash72 = "";
  const close = (port: string, tick: number, newFaction: string | null, endType: string) => {
    const o = open.get(port); if (!o) return;
    o.end = tick; o.ended = true; o.endType = endType; o.newFaction = newFaction;
    o.flipAny = newFaction !== null && newFaction === o.from; o.flip120 = o.flipAny && tick - o.tick <= 120;
    o.fromPortsEnd = portsOf(w, o.from); o.fromMembersEnd = membersOf(w, o.from); open.delete(port);
  };
  for (let i = 0; i < ticks; i++) {
    const r = runTick(w, options);
    for (const e of r.events) {
      log.push(e); counts[e.type] = (counts[e.type] ?? 0) + 1;
      const port = e.settlementId;
      if (e.type === "character-returned" && e.actorId) returnees.add(e.actorId);
      if ((e.type === "character-retired" || e.type === "character-returned" || e.type === "character-promoted" || e.type === "character-died") && e.actorId) {
        const f = w.characters[e.actorId]?.factionId ?? null;
        for (const o of open.values()) if (o.from && f === o.from) { if (e.type === "character-retired") o.fromRetired++; else if (e.type === "character-returned") o.fromReturned++; else if (e.type === "character-promoted") o.fromPromoted++; else o.fromDied++; }
      }
      if (!port) continue;
      if (e.type === "settlement-claimed") {
        const nf = (e.data.factionId as string | null) ?? null;
        const from = (e.data.previousFactionId as string | null) ?? null;
        const prior = open.get(port);
        close(port, e.tick, nf, prior && nf !== null && nf === prior.from ? "claim-from" : nf === null ? "claim-neutral" : "claim-other");
        const o: Hold = { seed, arm, port, tick: e.tick, from, by: nf, claimer: String(e.actorId), hs: [], lastH: 0, lastTerms: null, maxH: 0, end: ticks, ended: false, endType: null, newFaction: null, flip120: false, flipAny: false, purchased: 0, integrated: null, attemptsFrom: 0, attemptsOther: 0, defectors: 0, fromPorts0: portsOf(w, from), fromMembers0: membersOf(w, from), fromFree0: freeOf(w, from), fromPortsEnd: null, fromMembersEnd: null, fromRetired: 0, fromReturned: 0, fromPromoted: 0, fromDied: 0, claimerIsReturnee: returnees.has(String(e.actorId)) };
        holds.push(o); open.set(port, o);
      } else if (e.type === "secession-declared") close(port, e.tick, String((e.data.faction as { id: string }).id), "secession");
      else if (e.type === "settlement-purchased" && open.has(port)) open.get(port)!.purchased++;
      else if (e.type === "occupation-integrated" && open.has(port)) open.get(port)!.integrated = e.tick;
      else if ((e.type === "settlement-upkeep" || e.type === "settlement-shortage") && open.has(port)) {
        const o = open.get(port)!;
        const h = (e.data.occupation as { harshness?: number } | undefined)?.harshness;
        if (typeof h === "number") { o.lastH = h; o.maxH = Math.max(o.maxH, h); o.lastTerms = (e.data.occupationTerms as Record<string, number>) ?? null; if (e.tick - o.tick <= 60) o.hs.push(h); }
      } else if (e.type === "battle-started" && open.has(port)) {
        const o = open.get(port)!;
        const af = (e.data.attackerFactionId as string | null | undefined) ?? (e.actorId ? w.characters[e.actorId]?.factionId ?? null : null);
        if (o.from && af === o.from) { o.attemptsFrom++; o.defectors += Number(e.data.occupationDefectors ?? 0); } else o.attemptsOther++;
      }
    }
    const t = i + 1;
    if (t === 72) hash72 = stateHash(w).slice(0, 8);
    if (t % 100 === 0) { replayWithSilentStarts(rep, log.slice(cursor)); cursor = log.length; replayChecks++; if (stateHash(rep) !== stateHash(w)) { replayMismatch++; firstMismatch ??= t; } }
  }
  for (const o of holds) lines.push(JSON.stringify({ kind: "hold", ...o, meanH60: o.hs.length ? o.hs.reduce((a, b) => a + b, 0) / o.hs.length : 0, hs: undefined }));
  lines.push(JSON.stringify({ kind: "run", seed, arm, hash72, hash: stateHash(w).slice(0, 8), replayChecks, replayMismatch, firstMismatch, claims: holds.length, secessions: counts["secession-declared"] ?? 0, purchases: counts["settlement-purchased"] ?? 0, retired: counts["character-retired"] ?? 0, returned: counts["character-returned"] ?? 0, promoted: counts["character-promoted"] ?? 0, integrations: counts["occupation-integrated"] ?? 0, battles: counts["battle-started"] ?? 0 }));
  console.error(arm, seed, "done");
}
if (values.out) writeFileSync(values.out, lines.join("\n") + "\n"); else console.log(lines.join("\n"));

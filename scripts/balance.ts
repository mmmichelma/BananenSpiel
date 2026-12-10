/*
 * Balance-Bot: spielt eine Partie ungefähr wie ein Mensch und misst, wie lange alles dauert.
 * Start: npx vite-node scripts/balance.ts [Stunden]
 *
 * Handarbeit: nimmt Bananen, zieht Streifen im menschlichen Tempo, läuft zur Base.
 * Fabrik: baut senkrechte Produktionslinien unter dem Berg
 *   (Sammler -> Band -> Maschine -> Band -> … -> Verkauf) und wählt immer den Kauf
 *   mit dem besten Verhältnis von Mehreinnahmen zu Kosten.
 */
import { Sim, outputCell, Building } from '../src/sim/sim';
import {
  BUILDINGS, BELT_TIERS, STAGES, MANUAL_UPGRADES, ManualUpgradeId, TOTAL, PHASES, DT, SIM_HZ,
  machineSpeed, beltThroughput, upgradeCost, PILE_CX, PEEL_DISTANCE, MAP_H, MAP_W, RESEARCH,
} from '../src/sim/defs';

const HOURS = Number(process.argv[2] || 6);
const sim = Sim.newGame(); sim.stats.reqPower = true; sim.stats.handGate = true;
const base = sim.buildingList().find((b) => b.type === 'base')!;
const MACHINES = ['peeler', 'cutter', 'oven', 'caramel', 'choco', 'glaze', 'refine', 'pack', 'premium'];
const COLLECTORS = ['grab1', 'grab2', 'vacuum'];
const SELLERS = ['sell1', 'sell2', 'sell3'];

interface Chain { x: number; col: Building; machines: Building[]; belts: number[]; sell: Building; tier: number }
const chains: Chain[] = [];
const log: string[] = [];
const t = () => sim.tick * DT;
const fmtT = (s: number) => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m${String(Math.floor(s % 60)).padStart(2, '0')}s`;
const note = (msg: string) => log.push(`${fmtT(t()).padStart(10)}  $${sim.money.toFixed(0).padStart(9)}  ${msg}`);

// ---------------------------------------------------------------- Handarbeit (menschliches Tempo)
let manualOn = true;
let hstate: 'grab' | 'peel' | 'walk' | 'back' = 'grab';
let htimer = 0;
const WALK = 7;          // Sekunden zur Base
const PULL = [0.5, 0.38, 0.28]; // Sekunden pro Streifen-Zug (je nach „Geschickte Finger“)
void PEEL_DISTANCE;
function manualStep(dt: number) {
  const m = sim.getManual('me');
  htimer -= dt;
  if (htimer > 0) return;
  switch (hstate) {
    case 'grab':
      if (m.slots.length < sim.hands) { sim.manualTake(-1); htimer = 0.8; return; }
      hstate = 'peel';
      return;
    case 'peel':
      if (m.slots.some((s) => s.mask !== 7)) { sim.manualPeel(Math.floor(Math.random() * 3)); htimer = PULL[m.up.finger]; return; }
      hstate = 'walk'; htimer = WALK;
      return;
    case 'walk':
      sim.manualSellAll('me', base.id);
      hstate = 'back'; htimer = WALK;
      return;
    case 'back':
      hstate = 'grab';
  }
}
const ORDER: ManualUpgradeId[] = ['hands', 'strips', 'finger', 'tongs', 'hands', 'apprentice', 'hands', 'autograb', 'strips', 'finger', 'apprentice'];
function buyManual() {
  for (const id of ORDER) {
    const c = sim.manualUpgradeCost(id);
    if (c !== null && sim.money >= c && c < 2000) {
      sim.buyManualUpgrade(id);
      note(`Hand-Upgrade: ${MANUAL_UPGRADES.find((u) => u.id === id)!.name} (${c} $)`);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- Fabrik-Linien
const columns: number[] = [];
for (let x = PILE_CX - 42; x <= PILE_CX + 40; x += 4) if (x + 3 < base.x - 1 || x > base.x + base.w + 1) columns.push(x);

function topFor(x: number, type: string): number {
  for (let y = 10; y < MAP_H - 12; y++) {
    if (!sim.canPlace(type, x, y, 1)) continue;
    let near = false;
    for (let dx = -1; dx <= 2; dx++) if (sim.pile[(y - 1) * MAP_W + x + dx] || sim.pile[(y - 2) * MAP_W + x + dx]) near = true;
    if (near) return y;
  }
  return -1;
}

function chainRate(c: Chain): number {
  const col = machineSpeed(BUILDINGS[c.col.type], c.col.level);
  let r = col;
  for (const m of c.machines) r = Math.min(r, machineSpeed(BUILDINGS[m.type], m.level));
  r = Math.min(r, beltThroughput(c.tier), BUILDINGS[c.sell.type].rate!);
  if (!sim.bananasInRadius(c.col)) r = 0;
  return r;
}
const chainValue = (c: Chain, n = c.machines.length) => STAGES[n].value;

function newChain(colType: string): boolean {
  for (const x of columns) {
    if (chains.some((c) => c.x === x)) continue;
    const y = topFor(x, colType);
    if (y < 0) continue;
    const cost = BUILDINGS[colType].price + 2 * BELT_TIERS[0].price + BUILDINGS.sell1.price;
    if (sim.money < cost) return false;
    const [ox, oy] = outputCell({ x, y, dir: 1, type: colType });
    // Verkaufsstände dürfen nicht nah am Berg stehen: Band bis zum ersten erlaubten Platz
    let sy = oy + 1;
    while (sy < MAP_H - 4 && !sim.canPlace('sell1', x, sy, 1)) sy++;
    if (sy >= MAP_H - 4 || sim.money < cost + (sy - oy) * BELT_TIERS[0].price) continue;
    let free = true;
    for (let yy = oy; yy < sy; yy++) if (!sim.cellFree(ox, yy)) free = false;
    if (!free) continue;
    const col = sim.place(colType, x, y, 1);
    if (!col) continue;
    const ids: number[] = [];
    for (let yy = oy; yy < sy; yy++) { const b = sim.placeBelt(ox, yy, 1, 0); if (!b) throw new Error('Band'); ids.push(b.id); }
    const sell = sim.place('sell1', x, sy, 1);
    if (!sell) { throw new Error('Linie konnte nicht gebaut werden'); }
    chains.push({ x, col, machines: [], belts: ids, sell, tier: 0 });
    note(`Neue Linie #${chains.length} mit ${BUILDINGS[colType].name}`);
    return true;
  }
  return false;
}

function extendCost(c: Chain) {
  const next = MACHINES[c.machines.length];
  return next ? BUILDINGS[next].price + 2 * BELT_TIERS[c.tier].price : Infinity;
}
function extend(c: Chain): boolean {
  const next = MACHINES[c.machines.length];
  const sellType = c.sell.type;
  const sy = c.sell.y;
  const w = BUILDINGS[next].w;
  if (sy + 2 + w + 2 > MAP_H) return false;
  const mx = w === 3 ? c.x - 1 : c.x;
  const sw = BUILDINGS[sellType].w;
  const [px, py] = outputCell({ x: mx, y: sy, dir: 1, type: next });
  if (!sim.canPlace(next, mx, sy, 1, c.sell.id) || !sim.cellFree(px, py, c.sell.id) || sim.money < extendCost(c)) return false;
  for (let yy = py + 1; yy < py + 1 + sw; yy++) for (let xx = c.x - (sw === 3 ? 1 : 0); xx < c.x - (sw === 3 ? 1 : 0) + sw; xx++) if (!sim.cellFree(xx, yy, c.sell.id) || yy >= MAP_H) return false;
  sim.demolish(c.sell.id);
  const m = sim.place(next, mx, sy, 1);
  if (!m) { c.sell = sim.place(sellType, c.x, sy, 1)!; return false; }
  const [ox, oy] = outputCell(m);
  const belt = sim.placeBelt(ox, oy, 1, c.tier);
  const sell = sim.place(sellType, sw === 3 ? c.x - 1 : c.x, oy + 1, 1);
  if (!belt || !sell) { throw new Error('Verlängern fehlgeschlagen ' + !!belt + !!sell); }
  c.machines.push(m);
  c.belts.push(belt.id);
  c.sell = sell;
  note(`Linie #${chains.indexOf(c) + 1}: + ${BUILDINGS[next].name} (jetzt ${STAGES[c.machines.length].short})`);
  return true;
}

function beltUpgradeCost(c: Chain) {
  if (c.tier >= BELT_TIERS.length - 1) return Infinity;
  return c.belts.length * (BELT_TIERS[c.tier + 1].price - BELT_TIERS[c.tier].price);
}
function upgradeBelts(c: Chain) {
  for (const id of c.belts) sim.upgrade(id);
  c.tier++;
}

// Sammler wandert dem schrumpfenden Berg hinterher
function relocate(c: Chain) {
  const y = topFor(c.x, c.col.type);
  if (y < 0 || y >= c.col.y) return;
  const [, oldOut] = outputCell(c.col);
  const level = c.col.level;
  const type = c.col.type;
  sim.demolish(c.col.id);
  const col = sim.place(type, c.x, y, 1, { level });
  if (!col) { c.col = sim.place(type, c.x, c.col.y, 1, { level })!; return; }
  const [ox, oy] = outputCell(col);
  for (let yy = oy; yy < oldOut; yy++) { const b = sim.placeBelt(ox, yy, 1, c.tier); if (b) c.belts.push(b.id); }
  c.col = col;
}

// Bester Kauf: Mehreinnahmen pro Sekunde je ausgegebenem Dollar
function factoryBuy(): boolean {
  type Opt = { gain: number; cost: number; go: () => boolean; what: string };
  const opts: Opt[] = [];
  for (const c of chains) {
    const r = chainRate(c);
    if (!r) continue;
    const v = chainValue(c);
    // Maschine anhängen
    if (c.machines.length < MACHINES.length) {
      const next = MACHINES[c.machines.length];
      // gleich so weit aufrüsten, dass die neue Maschine die Linie nicht bremst
      let lvl = 1, extra = 0;
      while (lvl < 10 && machineSpeed(BUILDINGS[next], lvl) < r) { extra += upgradeCost(BUILDINGS[next], lvl); lvl++; }
      const r2 = Math.min(r, machineSpeed(BUILDINGS[next], lvl));
      opts.push({ gain: r2 * STAGES[c.machines.length + 1].value - r * v, cost: extendCost(c) + extra, go: () => {
        if (sim.money < extendCost(c) + extra || !extend(c)) return false;
        const m = c.machines[c.machines.length - 1];
        while (m.level < lvl && sim.upgrade(m.id));
        return true;
      }, what: 'extend' });
    }
    // Engpass aufrüsten
    const parts: Building[] = [c.col, ...c.machines];
    let worst = parts[0];
    for (const p of parts) if (machineSpeed(BUILDINGS[p.type], p.level) < machineSpeed(BUILDINGS[worst.type], worst.level)) worst = p;
    const up = sim.upgradePrice(worst.id);
    const speedNow = machineSpeed(BUILDINGS[worst.type], worst.level);
    const capOther = Math.min(beltThroughput(c.tier), BUILDINGS[c.sell.type].rate!);
    if (up !== null && speedNow < capOther) {
      const r2 = Math.min(capOther, ...parts.map((p) => machineSpeed(BUILDINGS[p.type], p === worst ? p.level + 1 : p.level)));
      opts.push({ gain: (r2 - r) * v, cost: up, go: () => { const ok = sim.upgrade(worst.id); if (ok) note(`Linie #${chains.indexOf(c) + 1}: ${BUILDINGS[worst.type].name} auf Level ${worst.level}`); return ok; }, what: 'up' });
    }
    // Band zu langsam?
    if (beltThroughput(c.tier) <= r + 1e-9 && c.tier < BELT_TIERS.length - 1) {
      const maxR = Math.min(...parts.map((p) => machineSpeed(BUILDINGS[p.type], p.level)), BUILDINGS[c.sell.type].rate!);
      const r2 = Math.min(maxR, beltThroughput(c.tier + 1));
      const cost = beltUpgradeCost(c);
      if (r2 > r) opts.push({ gain: (r2 - r) * v, cost, go: () => { if (sim.money < cost) return false; upgradeBelts(c); note(`Linie #${chains.indexOf(c) + 1}: Bänder → ${BELT_TIERS[c.tier].name}`); return true; }, what: 'belt' });
    }
    // Verkauf zu langsam?
    const si = SELLERS.indexOf(c.sell.type);
    if (BUILDINGS[c.sell.type].rate! <= r + 1e-9 && si < SELLERS.length - 1) {
      const nt = SELLERS[si + 1];
      const cost = BUILDINGS[nt].price - BUILDINGS[c.sell.type].price;
      const maxR = Math.min(...parts.map((p) => machineSpeed(BUILDINGS[p.type], p.level)), beltThroughput(c.tier));
      const r2 = Math.min(maxR, BUILDINGS[nt].rate!);
      if (r2 > r) opts.push({ gain: (r2 - r) * v, cost, go: () => {
        const sx = c.sell.x, sy = c.sell.y;
        sim.demolish(c.sell.id);
        const s = sim.place(nt, BUILDINGS[nt].w === 3 ? sx - 1 : sx, sy, 1);
        if (!s) { c.sell = sim.place(SELLERS[si], sx, sy, 1)!; return false; }
        c.sell = s; note(`Linie #${chains.indexOf(c) + 1}: Verkauf → ${BUILDINGS[nt].name}`); return true;
      }, what: 'sell' });
    }
  }
  // Forschung und Strom wie ein Spieler: wenn es sich lohnt
  {
    const inc = sim.rates().income;
    for (const r of RESEARCH) {
      const c = sim.researchNextCost(r.id);
      if (c !== null) opts.push({ gain: inc * r.per, cost: c, go: () => { const ok = sim.buyResearch(r.id); if (ok) note(`Forschung: ${r.name} Stufe ${sim.researchLevel(r.id)}`); return ok; }, what: 'res' });
    }
    if (sim.power.factor < 1) {
      for (const pt of ['solar', 'burner']) {
        const kw = BUILDINGS[pt].kw!;
        const f2 = Math.min(1, (sim.power.supply + kw) / sim.power.demand);
        const spot = freeSpot(pt);
        if (spot) opts.push({ gain: inc * (f2 - sim.power.factor), cost: BUILDINGS[pt].price, go: () => { const ok = !!sim.place(pt, spot[0], spot[1], 1); if (ok) note(`Strom: ${BUILDINGS[pt].name} (+${kw} kW)`); return ok; }, what: 'power' });
      }
    }
  }
  // Neue Linie mit dem besten bezahlbaren Sammler
  for (const ct of COLLECTORS) {
    const cost = BUILDINGS[ct].price + 4 + BUILDINGS.sell1.price;
    if (chains.length < columns.length) opts.push({ gain: machineSpeed(BUILDINGS[ct], 1) * 1, cost, go: () => newChain(ct), what: 'new' });
  }
  // Mensch-ähnlich: unter den Käufen, die man sich in ~2 Minuten leisten kann, den besten nehmen
  const income = Math.max(0.3, sim.rates().income);
  const reach = opts.filter((o) => o.gain > 0 && o.cost <= sim.money + income * 120);
  if (!reach.length) return false;
  reach.sort((a, b) => b.gain / b.cost - a.gain / a.cost);
  const best = reach[0];
  if (sim.money < best.cost) return false;
  return best.go();
}

function ensurePower(): boolean {
  if (sim.power.factor >= 0.999) return false;
  // billigster Strom pro kW, der gerade bezahlbar ist
  const opts = ['solarmini', 'solar', 'solarpark', 'burner'].filter((t) => sim.money >= BUILDINGS[t].price).sort((a, b) => BUILDINGS[a].price / BUILDINGS[a].kw! - BUILDINGS[b].price / BUILDINGS[b].kw!);
  // Sobald viel fehlt, lieber große Kraftwerke (spart Platz)
  const need = sim.power.demand - sim.power.supply;
  const pick = (need > 250 && sim.money >= BUILDINGS.burner.price) ? 'burner' : (need > 25 && sim.money >= BUILDINGS.solar.price) ? 'solar' : opts[0];
  if (!pick) return false;
  const spot = freeSpot(pick);
  if (!spot || !sim.place(pick, spot[0], spot[1], 1)) return false;
  note(`Strom: ${BUILDINGS[pick].name} (+${BUILDINGS[pick].kw} kW)`);
  return true;
}
function freeSpot(type: string): [number, number] | null {
  for (let y = 6; y < MAP_H - 12; y += 5) for (let x = 6; x < 40; x += 5) if (sim.canPlace(type, x, y, 1)) return [x, y];
  return null;
}

// ---------------------------------------------------------------- Ablauf
let lastPhase = -1;
const milestones = new Map<string, number>();
const mark = (k: string) => { if (!milestones.has(k)) milestones.set(k, t()); };
const END = HOURS * 3600 * SIM_HZ;
let lastBuy = 0;
for (let i = 0; i < END && !sim.finished; i++) {
  if (manualOn) manualStep(DT);
  sim.step();
  if (i % SIM_HZ === 0) {
    const sec = i / SIM_HZ;
    // Der Bot hört mit der Handarbeit auf, wenn die Fabrik deutlich mehr bringt
    const factoryIncome = chains.reduce((a, c) => a + chainRate(c) * chainValue(c), 0);
    if (manualOn && factoryIncome > 15) { manualOn = false; note('Bot hört mit der Handarbeit auf (Fabrik bringt mehr).'); }
    for (let k = 0; k < 5; k++) {
      let did = ensurePower();
      if (!did && manualOn && (sim.handLocked || (chains.length === 0 && sim.money < 60))) did = buyManual();
      if (!did) did = factoryBuy();
      if (!did && manualOn && chains.length > 0) did = buyManual();
      if (!did) break;
      lastBuy = sec;
    }
    if (sec % 30 === 0) for (const c of chains) if (!sim.bananasInRadius(c.col)) relocate(c);
    const ph = sim.phase();
    if (ph !== lastPhase) { lastPhase = ph; note(`>>> ${PHASES[ph]}`); }
    const sold = sim.stats.sold / TOTAL;
    for (const p of [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9]) if (sold >= p) mark(`${p * 100} % verkauft`);
    if (sec % 1800 === 0 && sec > 0) note(`Stand: ${(sold * 100).toFixed(2)} % verkauft, ${(sim.rates().income).toFixed(1)} $/s, ${chains.length} Linien`);
  }
}
void lastBuy;
console.log(log.join('\n'));
console.log('\nMeilensteine:');
for (const [k, v] of milestones) console.log(`  ${k.padEnd(18)} ${fmtT(v)}`);
console.log(`\nEnde nach ${fmtT(t())}: ${(sim.stats.sold / TOTAL * 100).toFixed(2)} % verkauft, Geld ${sim.money.toFixed(0)} $, Einnahmen ${sim.rates().income.toFixed(1)} $/s`);
console.log('Bilanz ok:', sim.audit().total === TOTAL);

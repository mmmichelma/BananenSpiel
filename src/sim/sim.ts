/*
 * Banana Mountain – Fabriksimulation
 *
 * Vollständig getrennt von der Grafik. Läuft mit fester Rate (SIM_HZ).
 * Wichtigste Regel (wird in den Tests geprüft):
 *   Bananen im Haufen + Bananen in Fabrik & Handbereich + verkaufte Bananen = 3.000.000
 */
import {
  TOTAL, TOTAL_L2, MAP_W, MAP_H, PILE_CX, PILE_CY, PILE_R, PILE_RING, DT, DX, DY, STAGES,
  LEGACY_MAP, BUILDINGS, BuildingDef, BELT_TIERS, MAX_LEVEL, TUNNEL_RANGE, LOGISTIC_CAP, NODE_TYPES, nodeTierCost,
  machineSpeed, qualityMult, upgradeCost, collectorRadius, bufferCap, ipow,
  isIngredient, SIM_HZ, TRUCK_EVERY, RESIZED, outputRows, inputRows,
  MANUAL_UPGRADES, ManualUpgradeId, AUTOGRAB_RATE, APPRENTICE_RATE, GOALS, PLAN, GoalMetric,
  HAND_GATE, FACTORY_SALE, dayPhaseAt, daylightAt, POWER_SELL, sunAt, powerPriceAt, DRONE_MAX, DRONE_VALUE, DRONE_GRAB, droneCost, DRONE_SPEED, DRONE_CAP, DRONE_UP_COST, MANAGER_COST, FRANCHISE_BONUS, SIDE_STAGE, SCENARIOS, LEVEL_K, SKILL_POINTS, SKILLS, START_BUILDINGS, GRID_KW, MIN_POWER, powerDemand, marketMult, RESEARCH, researchCost, researchMult,
} from './defs';
import { RECIPES, Recipe, AIRPORT, FUSION, ING_BUFFER, ING_BASE, PROD_BASE, INGREDIENTS } from './recipes';

const RECIPES_BY: Record<string, Recipe[]> = {};
for (const r of RECIPES) (RECIPES_BY[r.machine] ??= []).push(r);
const DEPOT_BUF = 8;

export interface Item {
  s: number;  // Verarbeitungszustand (0 = roh … 9 = Premium)
  q: number;  // Produkt aller Qualitätsboni
  p: number;  // Position auf dem aktuellen Bandfeld (0 = Eingang, 1 = Ausgang)
  dp: number; // Bewegung im letzten Takt (für flüssige Darstellung)
  o?: number; // seitlicher Versatz beim Einfädeln (nur Darstellung)
}

export type Status = 'working' | 'idle' | 'blocked' | 'off' | 'nopower';

export interface Belt {
  kind: 'belt';
  id: number;
  x: number;
  y: number;
  dir: number;
  tier: number;
  items: Item[];   // sortiert: [0] ist am weitesten vorne
  invested: number;
  curve: number;   // 0 = gerade, 1/3 = Kurve (relative Eintrittsrichtung)
}

export interface Transit { it: Item; t: number }

export interface Building {
  kind: 'building';
  id: number;
  type: string;
  x: number;
  y: number;
  dir: number;
  w: number;       // Größe nach Drehung
  h: number;
  level: number;
  invested: number;
  enabled: boolean;
  inBuf: Item[];
  outBuf: Item[];
  progress: number;
  status: Status;
  busy: number;      // Auslastung (gleitender Mittelwert 0..1)
  processed: number;
  filter: number;    // Filter: Bitmaske der durchgelassenen Zustände
  rr: number;        // Teiler: Reihum-Zähler
  rr2: number;       // Verbinder: Reihum-Zähler der Eingänge
  outMask: number;   // Teiler/Filter: aktive Ausgänge (1 = vorne, 2 = rechts, 4 = links)
  prio: boolean;     // Teiler: vorne zuerst · Verbinder: hinten zuerst
  lanes: Item[][];   // Kreuzungs-Bänder: 0..3 Einfahrt je Seite, 4..7 Ausfahrt je Richtung
  link: number;      // Tunnel: ID des Ausgangs
  transit: Transit[];
  bucket: number;    // Verkauf/Lager: Kontingent pro Takt
  radTiles: number[] | null;
  radIdx: number;
  target: number;    // Sammler: aktuelles Feld (für die Animation)
  lastWork: number;
  air?: AirState;    // Flughafen: Flugzeug-Zustand
  rate: number;      // gemessener Durchsatz (Stück/s, geglättet, nicht gespeichert)
  lastProc: number;
  pend: number;      // Verkaufsstand: Erlös, der auf den LKW wartet
  truckT: number;    // Verkaufsstand: Sekunden bis zur nächsten Abholung
  road?: number[];   // Verkaufsstand: Mittellinie seiner LKW-Straße (Feld-Indizes, vom Stand bis Tor/Kreuzung)
  roadJoin?: number; // Verkaufsstand: an wessen Straße diese mit einer Kreuzung anschließt (0 = direkt zum Tor)
}

// Flughafen: 0 = Beladen am Terminal · 1 = Start · 2 = unterwegs · 3 = Landeanflug
export interface AirState { phase: number; t: number; wait: number; n: number; value: number; bonus: number; types: number }

export type Ent = Belt | Building;

export interface ManualBanana { mask: number } // Bit 0..2 = Schalenstreifen abgezogen
export interface Manual { slots: ManualBanana[]; up: Record<ManualUpgradeId, number>; grabAcc: number; peelAcc: number; sold?: number; earned?: number; built?: number }
export const LOCAL = 'me';
// Helfer-Drohne: 0 = fliegt zum Berg, 1 = greift/schält, 2 = fliegt zur Base
export interface Drone { x: number; z: number; px: number; pz: number; st: number; t: number; load: number; tile: number }
export function newManual(): Manual {
  return { slots: [], up: { finger: 0, strips: 0, hands: 0, tongs: 0, autosell: 0, autograb: 0, apprentice: 0 }, grabAcc: 0, peelAcc: 0 };
}
const EMPTY_MANUAL: Manual = Object.freeze(newManual()) as Manual;

export interface SimEvent {
  t: 'grab' | 'sell' | 'manualGrab' | 'manualSell' | 'droneGrab' | 'managerUp' | 'flight' | 'fusionOut' | 'truck' | 'contract';
  n?: number;
  bonus?: number;
  tile?: number;
  id?: number;
  value?: number;
  pid?: string;
}

export interface Stats {
  time: number;
  revenue: number;
  sold: number;
  soldValue: number;
  manualPeeledSold: number;
  manualRawSold: number;
  factorySold: number;
  autoProcessedSold: number;
  grabbed: number;
  built: number;
  maxMoney: number;
  maxSoldRate: number;
  maxGrabRate: number;
  maxIncomeRate: number;
  finishedAt: number;
  goals?: number;      // Bitmaske erledigter Aufgaben
  bestStage?: number;  // höchster verkaufter Zustand
  bestProd?: number;   // höchstes verkauftes Bananen-Produkt (ab Stufe 1)
  plan?: number;       // Stufenplan: Bitmaske der geschafften Stufen
  finale?: boolean;    // Finale (alle Ausbau-Stufen) geschafft – Spiel läuft weiter
  finaleSeen?: boolean; // Finale schon gefeiert
  upgrades?: number;   // Anzahl Aufrüstungen
  gifted?: number;     // per Code geschenktes Geld
  droneSold?: number;  // von Drohnen verkauft
  storeFilled?: boolean; // Start-Speicher einmalig voll geladen
  freeStore?: number;  // kWh eingebauter Start-Speicher (neue Spiele: 1)
  bmCols?: number[];   // vom Bau-Manager gebaute Sammler
  bm?: { on: boolean; n: number; moved?: number }; // Bau-Manager (gekauft, an/aus, Anzahl gebauter Sammler)
  bmCells?: number[];  // Felder der vom Bau-Manager gelegten Bänder
  skillGate?: boolean; // neue Spiele: Gebäude erst über den Technologiebaum freischalten
  skills?: string[];   // freigeschaltete Skills
  spCash?: number;     // in Geld umgetauschte Skillpunkte
  treeDone?: number;   // Level, bei dem der Skilltree komplett war
  handGate?: boolean; // neue Spiele: Sammler/Drohnen erst nach HAND_GATE Hand-Upgrades
  reqPower?: boolean;  // Strom ist Pflicht: ohne Solarmodul läuft keine Maschine (neue Spiele)
  freeKw?: number;     // Gratis-Strom durch Sofort-Bauten
  franchise?: number;  // Franchise-Stufe (Neues Spiel+): +10 % Verkaufserlös je Stufe
  ct?: { s: number; need: number; got: number; end: number; reward: number } | null; // Lieferauftrag
  ctDone?: number;
  ctNext?: number;
  lvl?: number;        // 2 = Level 2 (10 Mio Bananen)
  prestigeAsked?: boolean; // Prestige-Angebot (1 Mio $) schon gezeigt
  prestigeGoal?: number;   // Prestige-Lauf: Ziel-Kontostand
  prestigeDone?: boolean;
  fcDone?: boolean;    // Franchise dieser Partie schon gezählt
  map?: string;        // Kartenform (Standard: Bananenberg)
  scn?: { id: string; state: number }; // Szenario: 0 läuft, 1 geschafft, 2 gescheitert
  ingMask?: number;    // freigeschaltete Zutaten (Bitmaske, Bit 0 = erste Zutat)
  ingSpent?: number;   // für Zutaten ausgegebenes Geld
  airFlights?: number; // Anzahl Frachtflüge
  airRevenue?: number; // Erlös aus Frachtflügen
  fuelBurned?: number; // verbrannte Fusions-Kerne
  powerRevenue?: number; // Erlös aus verkauftem Überschuss-Strom
  battery?: number;      // kWh im Akku
  dronesOff?: boolean;   // Drohnen ausgeschaltet
  creative?: boolean;  // Kreativmodus: Geld-Codes und Sofort-Bauten erlaubt
}

export interface BlueprintEntry {
  belt: boolean;
  type?: string;
  dx: number;
  dy: number;
  dir: number;
  tier?: number;
  level?: number;
  filter?: number;
  outMask?: number;
  prio?: boolean;
}
export interface Blueprint { entries: BlueprintEntry[]; w: number; h: number }

const WINDOW = 10; // Sekunden für Raten

export function tileIndex(x: number, y: number) { return y * MAP_W + x; }
export const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;

export function stageValue(it: { s: number; q: number }) { return STAGES[it.s].value * it.q; }

// Kaufpreis eines Gebäudes inklusive bereits gekaufter Level
export function buildCost(type: string, level: number): number {
  const def = BUILDINGS[type];
  let c = def.price;
  for (let l = 1; l < level; l++) c += NODE_TYPES.has(type) ? nodeTierCost(l - 1) : upgradeCost(def, l);
  return c;
}

// Hilfsfunktion: lokale Koordinaten eines Gebäudes (Ausgang zeigt lokal nach +x) -> Welt
export function localToWorld(x: number, y: number, dir: number, w: number, h: number, lx: number, ly: number): [number, number] {
  switch (dir) {
    case 0: return [x + lx, y + ly];
    case 1: return [x + (h - 1 - ly), y + lx];
    case 2: return [x + (w - 1 - lx), y + (h - 1 - ly)];
    default: return [x + ly, y + (w - 1 - lx)];
  }
}
export function rotatedSize(def: BuildingDef, dir: number): [number, number] {
  return dir % 2 === 0 ? [def.w, def.h] : [def.h, def.w];
}
export function outputCell(b: { x: number; y: number; dir: number; type: string }): [number, number] {
  const def = BUILDINGS[b.type];
  return localToWorld(b.x, b.y, b.dir, def.w, def.h, def.w, Math.floor(def.h / 2));
}
/** Alle Ausgänge (erster = Hauptausgang) */
/** Teiler, Verbinder, Filter und Kreuzung transportieren so viel schneller als ein gleich gutes Band */
const NODE_BOOST = 4;
export function outputCells(b: { x: number; y: number; dir: number; type: string }): [number, number][] {
  const def = BUILDINGS[b.type];
  return outputRows(b.type).map((r) => localToWorld(b.x, b.y, b.dir, def.w, def.h, def.w, r));
}
export function inputCells(b: { x: number; y: number; dir: number; type: string }): [number, number][] {
  const def = BUILDINGS[b.type];
  const out: [number, number][] = [];
  for (let ly = 0; ly < def.h; ly++) out.push(localToWorld(b.x, b.y, b.dir, def.w, def.h, -1, ly));
  return out;
}
/** Haupt-Eingang: genau ein Feld, in einer Linie mit dem Ausgang (dorthin werden Bänder automatisch gelegt) */
export function mainInputCell(b: { x: number; y: number; dir: number; type: string }): [number, number] {
  const def = BUILDINGS[b.type];
  return localToWorld(b.x, b.y, b.dir, def.w, def.h, -1, Math.floor(def.h / 2));
}
export const hasInput = (type: string) => !['collector', 'sell', 'power', 'accu', 'supply', 'export'].includes(BUILDINGS[type].category) && type !== 'tunnelOut';
export const hasOutput = (type: string) => BUILDINGS[type].category !== 'sell' && BUILDINGS[type].category !== 'power' && BUILDINGS[type].category !== 'accu' && BUILDINGS[type].category !== 'export' && type !== 'tunnelIn' && type !== 'splitter' && type !== 'filter';

function makeItem(s: number, q: number): Item { return { s, q, p: 0, dp: 0 }; }

function pileNoise(x: number, y: number) {
  const h = (a: number, b: number) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// Erzeugt den Bananenberg mit exakt TOTAL Bananen
export function generatePile(map = 'berg', total = TOTAL): Uint32Array {
  const pile = new Uint32Array(MAP_W * MAP_H);
  const weights = new Float64Array(MAP_W * MAP_H);
  let sum = 0;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      let dx = x + 0.5 - PILE_CX, dy = y + 0.5 - PILE_CY;
      let rad = PILE_R, hole = 0, craterBoost = 1;
      if (map === 'kamm') { dx *= 0.58; dy *= 1.7; rad = PILE_R * 0.98; }
      let d2: number;
      if (map === 'doppel') {
        // zwei Hügel: der nähere zählt
        const a = ((dx + 21) ** 2 + dy * dy) / (24 * 24), b = ((dx - 21) ** 2 + dy * dy) / (24 * 24);
        d2 = Math.min(a, b);
        if (d2 >= 1) continue;
      } else {
        const ang = Math.atan2(dy, dx);
        const R = rad * (1 + 0.08 * Math.sin(ang * 3 + 0.4) + 0.05 * Math.sin(ang * 5 + 1.3));
        d2 = (dx * dx + dy * dy) / (R * R);
        if (d2 >= 1) continue;
        if (map === 'krater') { const r = Math.sqrt(dx * dx + dy * dy); if (r < 13) continue; hole = 0; craterBoost = r < 22 ? 1 + (1 - (r - 13) / 9) * 2.2 : 1; }
      }
      // Kegelform mit Hügeln
      const w = Math.pow(1 - d2, 1.6) * (0.7 + 0.45 * pileNoise(x * 0.16, y * 0.16) + 0.25 * pileNoise(x * 0.4 + 7, y * 0.4 + 3)) * (1 - hole * 0.9) * craterBoost;
      weights[tileIndex(x, y)] = w;
      sum += w;
    }
  }
  let given = 0;
  const frac: [number, number][] = [];
  for (let i = 0; i < weights.length; i++) {
    if (!weights[i]) continue;
    const exact = (weights[i] / sum) * total;
    pile[i] = Math.floor(exact);
    given += pile[i];
    frac.push([exact - pile[i], i]);
  }
  frac.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; given < total; k++, given++) pile[frac[k % frac.length][1]]++;
  return pile;
}

export class Sim {
  pile: Uint32Array;
  pileRemaining = TOTAL;
  tiles = new Int32Array(MAP_W * MAP_H);
  ents = new Map<number, Ent>();
  nextId = 1;
  money = 0;
  inFactory = 0;   // Bananen auf Bändern, in Maschinen, Lagern und der Bergungskiste
  salvage: Item[] = []; // Bananen aus abgerissenen Gebäuden – gehen nie verloren
  manuals: Record<string, Manual> = {};
  stats: Stats = {
    time: 0, revenue: 0, sold: 0, soldValue: 0, manualPeeledSold: 0, manualRawSold: 0, factorySold: 0,
    autoProcessedSold: 0, grabbed: 0, built: 0, maxMoney: 0, maxSoldRate: 0, maxGrabRate: 0, maxIncomeRate: 0, finishedAt: 0, freeStore: 0, // eingebauter Start-Speicher (kWh) – auch für ältere Spielstände
  };
  tick = 0;
  finished = false;
  // ändert sich bei jedem Umbau (für die Grafik). Jede Simulation startet bei einem eigenen Wert, damit die Grafik
  // nach dem Laden eines Spielstands nie denkt, es sei „alles unverändert“ (dann fehlten die Förderbänder)
  private static seq = 0;
  structVersion = 1 + (Sim.seq++) * 1_000_000;
  pileVersion = 1;
  dirtyPile = new Set<number>();
  events: SimEvent[] = [];

  private netDirty = true;
  private beltOrder: Belt[] = [];
  private buildings: Building[] = [];
  private outerTiles: number[] = [];
  private outerIdx = 0;
  // Raten (pro Sekunde, gleitendes Fenster)
  private winRevenue = new Float64Array(WINDOW);
  private winSold = new Float64Array(WINDOW);
  private winGrab = new Float64Array(WINDOW);
  private winSec = 0;

  get total(): number { return this.stats.lvl === 2 ? TOTAL_L2 : TOTAL; }

  constructor(pile?: Uint32Array) {
    this.pile = pile || generatePile();
    this.recountPile();
    this.buildOuterList();
  }

  static newGame(map = 'berg', scenario = '', level = 1): Sim {
    const total = level >= 2 ? TOTAL_L2 : TOTAL;
    const sim = new Sim(map === 'berg' && level < 2 ? undefined : generatePile(map, total));
    if (level >= 2) sim.stats.lvl = 2;
    if (map !== 'berg') sim.stats.map = map;
    if (scenario) sim.stats.scn = { id: scenario, state: 0 };
    // Kostenlose Verkaufsstation unterhalb des Berges
    // Die Bananen-Base: hier wird verkauft
    // Vulkankrater: die Base steht mitten im Krater, rundherum ragen die Bananenwände auf
    if (map === 'krater') sim.place('base', PILE_CX - 2, PILE_CY - 1, 0, { free: true });
    else sim.place('base', PILE_CX - 2, PILE_CY + PILE_R + 10, 0, { free: true });
    sim.stats.built = 0;
    return sim;
  }

  recountPile() {
    let n = 0;
    for (let i = 0; i < this.pile.length; i++) n += this.pile[i];
    this.pileRemaining = n;
  }

  private buildOuterList() {
    const list: [number, number][] = [];
    for (let i = 0; i < this.pile.length; i++) {
      if (!this.pile[i]) continue;
      const x = i % MAP_W, y = (i / MAP_W) | 0;
      // Von unten außen nach innen – dort ist der Handbereich
      const ddx = x + 0.5 - PILE_CX, ddy = y + 0.5 - PILE_CY;
      const d = Math.sqrt(ddx * ddx + ddy * ddy);
      list.push([-(d + (y - PILE_CY) * 0.05), i]);
    }
    list.sort((a, b) => a[0] - b[0]);
    this.outerTiles = list.map((e) => e[1]);
    this.outerIdx = 0;
  }

  // ================================================================ Bananen aus dem Haufen
  private takeFromTile(i: number): boolean {
    if (!this.pile[i]) return false;
    const before = this.pile[i];
    this.pile[i]--;
    this.pileRemaining--;
    this.stats.grabbed++;
    this.winGrab[this.winSec % WINDOW]++;
    if (visualLevel(before) !== visualLevel(before - 1)) {
      this.dirtyPile.add(i);
      this.pileVersion++;
    }
    return true;
  }

  // Nächstes nicht leeres Feld in der Nähe (für Handarbeit)
  nearestPileTile(x: number, y: number, maxR = 4): number {
    let best = -1, bd = Infinity;
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const tx = x + dx, ty = y + dy;
        if (!inBounds(tx, ty)) continue;
        const i = tileIndex(tx, ty);
        if (!this.pile[i]) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }

  private outerPileTile(): number {
    while (this.outerIdx < this.outerTiles.length && !this.pile[this.outerTiles[this.outerIdx]]) this.outerIdx++;
    return this.outerIdx < this.outerTiles.length ? this.outerTiles[this.outerIdx] : -1;
  }

  // ================================================================ Handarbeit (jeder Spieler hat eigene Hände)
  // Nur lesen – legt nichts an (wichtig: die Oberfläche darf den Zustand nicht verändern)
  // Werkstatt-Upgrades gehören der ganzen Fabrik: Wer mitspielt, hat sofort dieselben Upgrades
  sharedUp(): Manual['up'] {
    const up = newManual().up;
    for (const m of Object.values(this.manuals)) for (const k of Object.keys(up) as ManualUpgradeId[]) up[k] = Math.max(up[k], m.up[k] | 0);
    return up;
  }
  getManual(pid = LOCAL): Manual {
    const m = this.manuals[pid];
    if (m) return m;
    // Noch nichts in der Hand gehabt: leerer Handbereich, aber mit den geteilten Upgrades
    return Object.keys(this.manuals).length ? { ...newManual(), up: this.sharedUp() } : EMPTY_MANUAL;
  }
  private manualOf(pid: string): Manual {
    if (!this.manuals[pid]) { const m = newManual(); m.up = this.sharedUp(); this.manuals[pid] = m; }
    return this.manuals[pid];
  }
  // Kompatibilität für Einzelspieler
  get manual(): Manual { return this.getManual(LOCAL); }
  handsOf(pid = LOCAL) { return 1 + this.getManual(pid).up.hands; }
  get hands() { return this.handsOf(LOCAL); }

  // Nimmt eine (oder mit Zange mehrere) Banane(n) vom Feld. Rückgabe: Anzahl
  manualTake(tile: number, pid = LOCAL): number {
    const m = this.manualOf(pid);
    const free = this.handsOf(pid) - m.slots.length;
    if (free <= 0 || this.finished) return 0;
    const want = m.up.tongs ? free : 1;
    let got = 0;
    for (let k = 0; k < want; k++) {
      let t = tile >= 0 && this.pile[tile] ? tile : -1;
      if (t < 0 && tile >= 0) t = this.nearestPileTile(tile % MAP_W, (tile / MAP_W) | 0, 3);
      if (t < 0) t = this.outerPileTile();
      if (t < 0 || !this.takeFromTile(t)) break;
      m.slots.push({ mask: 0 });
      this.events.push({ t: 'manualGrab', tile: t, pid });
      got++;
    }
    return got;
  }

  // Zieht Streifen `strip` (0..2) an allen gehaltenen Bananen ab
  manualPeel(strip: number, pid = LOCAL): number {
    const m = this.manualOf(pid);
    const per = 1 + m.up.strips;
    let peeled = 0;
    for (const b of m.slots) {
      for (let k = 0; k < per; k++) {
        if (b.mask === 7) break;
        let st = strip;
        for (let j = 0; j < 3 && (b.mask & (1 << st)); j++) st = (st + 1) % 3;
        b.mask |= 1 << st;
        peeled++;
      }
    }
    return peeled;
  }

  // Ist `id` eine Verkaufsstation (Base, Verkaufsstand …)?
  isSellStation(id: number): boolean {
    const e = this.ents.get(id);
    return !!e && e.kind === 'building' && BUILDINGS[e.type].category === 'sell' && e.enabled;
  }

  private sellManualAt(m: Manual, i: number, pid: string, station: number) {
    const b = m.slots[i];
    const peeled = b.mask === 7;
    const value = peeled ? STAGES[1].value : STAGES[0].value;
    m.slots.splice(i, 1);
    m.sold = (m.sold ?? 0) + 1;
    m.earned = (m.earned ?? 0) + value;
    if (peeled) { this.stats.manualPeeledSold++; if (!this.stats.bestStage) this.stats.bestStage = 1; } else this.stats.manualRawSold++;
    this.registerSale(value);
    this.events.push({ t: 'manualSell', value, pid });
    this.events.push({ t: 'sell', id: station, value });
  }

  // Verkaufen geht nur an einer Verkaufsstation
  sellPeeledManual(pid: string, station: number): number {
    if (!this.isSellStation(station)) return 0;
    const m = this.manualOf(pid);
    let n = 0;
    for (let i = m.slots.length - 1; i >= 0; i--) {
      if (m.slots[i].mask === 7) { this.sellManualAt(m, i, pid, station); n++; }
    }
    return n;
  }

  // Verkauft alles aus den Händen an einer Verkaufsstation (geschält 3 $, roh 1 $)
  manualSellAll(pid: string, station: number): number {
    if (!this.isSellStation(station)) return 0;
    const m = this.manualOf(pid);
    const n = m.slots.length;
    for (let i = n - 1; i >= 0; i--) this.sellManualAt(m, i, pid, station);
    return n;
  }

  manualUpgradeCost(id: ManualUpgradeId, pid = LOCAL): number | null {
    const def = MANUAL_UPGRADES.find((u) => u.id === id);
    if (!def) return null;
    const lvl = this.getManual(pid).up[id];
    return lvl < def.costs.length ? def.costs[lvl] : null;
  }

  // ================================================================ Roboter
  drones: Drone[] = [];
  droneUp = { speed: 0, cap: 0 };
  manager = { owned: false, on: false, acc: 0, done: 0 };
  research: Record<string, number> = {};
  power = { demand: 0, supply: GRID_KW, factor: 1 };
  fusionOn = false; // brennt mindestens ein Fusionsreaktor? (+Erlös, +Tempo)
  marketOn = true; // Tests mit festen Preisen schalten den Markt ab
  scenarioValue(): number {
    const sc = this.stats.scn; if (!sc) return 0;
    const d = SCENARIOS.find((x) => x.id === sc.id)!;
    return d.metric === 'sold' ? this.stats.sold : d.metric === 'revenue' ? this.stats.revenue : this.power.factor >= 1 ? this.power.supply : 0;
  }
  private checkScenario() {
    const sc = this.stats.scn; if (!sc || sc.state) return;
    const d = SCENARIOS.find((x) => x.id === sc.id); if (!d) return;
    if (this.scenarioValue() >= d.target) sc.state = 1;
    else if (this.stats.time >= d.limit) sc.state = 2;
  }
  recalcPower() {
    if (this.netDirty) this.rebuild();
    const hard = !!this.stats.reqPower;
    let demand = 0, supply = (hard ? 0 : GRID_KW) + (this.stats.freeKw ?? 0);
    let fusion = false, cap = this.stats.freeStore ?? 0; // eingebauter Start-Speicher (neue Spiele)
    const sun = sunAt(this.tick);
    for (const b of this.buildings) {
      const def = BUILDINGS[b.type];
      if (!b.enabled) continue;
      if (b.type === 'reactor' && b.pend > 0) { supply += FUSION.kw; fusion = true; } // brennender Kern im Bananen-Fusionsreaktor
      if (b.type === 'fusion') { if (b.progress > 0) { supply += FUSION.kw; fusion = true; } }
      else if (b.type === 'biogen') { if (b.progress > 0) supply += def.kw!; }
      else if (def.store) cap += def.store;
      else if (def.kw) supply += b.type.startsWith('solar') ? def.kw * sun : def.kw;
      else demand += powerDemand(def, b.level);
    }
    this.fusionOn = fusion;
    this.batteryCap = cap;
    if (!this.stats.storeFilled) { this.stats.storeFilled = true; this.stats.battery = Math.max(this.stats.battery ?? 0, this.stats.freeStore ?? 0); } // zum Start 100 %
    const charge = Math.min(cap, this.stats.battery ?? 0);
    this.stats.battery = charge;
    // Fehlt Strom, springt der Akku ein (solange er etwas hat)
    const covered = demand > supply && charge > ((demand - supply) / 3600) * 1.05;
    this.power = { demand, supply, factor: demand <= supply || demand === 0 || covered ? 1 : Math.max(hard ? 0 : MIN_POWER, supply / demand) };
  }
  /** Gratis-Strom, damit Sofort-Bauten nicht im Stromausfall enden */
  private grantPower() {
    this.recalcPower();
    if (this.power.demand > this.power.supply) { this.stats.freeKw = (this.stats.freeKw ?? 0) + Math.ceil(this.power.demand - this.power.supply); this.recalcPower(); }
  }
  /** Tempo eines Gebäudes inklusive Forschung */
  private speedOf(def: BuildingDef, level: number): number {
    const base = machineSpeed(def, level);
    const id = def.category === 'collector' ? 'collect' : def.category === 'machine' ? 'process' : '';
    const lv = id ? this.research[id] | 0 : 0;
    const b2 = lv ? base * researchMult(RESEARCH.find((r) => r.id === id)!, lv) : base;
    return id ? b2 * this.power.factor * (this.fusionOn ? 1 + FUSION.speedBonus : 1) : b2;
  }
  researchLevel(id: string): number { return this.research[id] | 0; }
  researchNextCost(id: string): number | null {
    const d = RESEARCH.find((r) => r.id === id); if (!d) return null;
    const lv = this.researchLevel(id);
    return lv >= d.max ? null : researchCost(d, lv);
  }
  buyResearch(id: string): boolean {
    const c = this.researchNextCost(id);
    if (c === null || this.money < c) return false;
    this.money -= c;
    this.research[id] = this.researchLevel(id) + 1;
    return true;
  }

  setDronesOff(off: boolean): boolean { this.stats.dronesOff = off; return true; }
  buyDrone(): boolean {
    if (this.handLocked) return false;
    if (this.drones.length >= DRONE_MAX) return false;
    const cost = droneCost(this.drones.length);
    const base = this.buildingList().find((b) => b.type === 'base');
    if (this.money < cost || !base) return false;
    this.money -= cost;
    const x = base.x + base.w / 2, z = base.y + base.h / 2;
    this.drones.push({ x, z, px: x, pz: z, st: 0, t: 0, load: 0, tile: -1 });
    return true;
  }
  droneUpgradeCost(k: 'speed' | 'cap'): number | null {
    const l = this.droneUp[k];
    return l < DRONE_UP_COST[k].length ? DRONE_UP_COST[k][l] : null;
  }
  upgradeDrones(k: 'speed' | 'cap'): boolean {
    const c = this.droneUpgradeCost(k);
    if (c === null || this.money < c) return false;
    this.money -= c;
    this.droneUp[k]++;
    return true;
  }
  buyManager(): boolean {
    if (this.manager.owned || this.money < MANAGER_COST) return false;
    this.money -= MANAGER_COST;
    this.manager.owned = true;
    this.manager.on = true;
    return true;
  }
  setManager(on: boolean): boolean {
    if (!this.manager.owned) return false;
    this.manager.on = on;
    return true;
  }

  private tickDrones() {
    if (!this.drones.length) return;
    const base = this.buildingList().find((b) => b.type === 'base');
    if (!base) return;
    const bx = base.x + base.w / 2, bz = base.y + base.h + 0.6; // vor dem Verkaufstresen
    const speed = DRONE_SPEED[this.droneUp.speed] * DT;
    const cap = DRONE_CAP[this.droneUp.cap];
    const off = !!this.stats.dronesOff;
    for (const d of this.drones) {
      d.px = d.x; d.pz = d.z;
      // Ausgeschaltet: laufende Lieferung wird noch fertig, danach warten die Drohnen an der Base
      if (off && d.st === 0) { this.flyTo(d, bx, bz, speed); continue; }
      if (d.st === 0) {
        if (d.tile < 0 || !this.pile[d.tile]) {
          // nächstes Feld am Bergrand nahe der Base
          d.tile = this.nearestPileTile(Math.floor(bx), Math.floor(base.y - 1), 40);
          if (d.tile < 0) d.tile = this.outerPileTile();
          if (d.tile < 0) continue; // Berg leer
        }
        const tx = (d.tile % MAP_W) + 0.5, tz = ((d.tile / MAP_W) | 0) + 0.5;
        if (this.flyTo(d, tx, tz, speed)) { d.st = 1; d.t = 0; }
      } else if (d.st === 1) {
        // greifen und dabei schälen
        d.t += DT;
        while (d.load < cap && d.t >= DRONE_GRAB) {
          d.t -= DRONE_GRAB;
          let t = d.tile;
          if (t < 0 || !this.pile[t]) t = this.nearestPileTile((d.x | 0), (d.z | 0), 4);
          if (t < 0 || !this.takeFromTile(t)) break;
          d.tile = t;
          d.load++;
          if (this.events.length < 400) this.events.push({ t: 'droneGrab', tile: t });
        }
        if (d.load >= cap || (d.t >= DRONE_GRAB && d.load > 0)) d.st = 2;
        if (d.t >= 2 && d.load === 0) { d.st = 0; d.tile = -1; d.t = 0; }
      } else {
        if (this.flyTo(d, bx, bz, speed)) {
          for (let i = 0; i < d.load; i++) { this.stats.droneSold = (this.stats.droneSold ?? 0) + 1; this.registerSale(DRONE_VALUE); }
          if (d.load) this.events.push({ t: 'sell', id: base.id, value: d.load * DRONE_VALUE });
          d.load = 0;
          d.st = 0;
        }
      }
    }
  }
  // fliegt auf das Ziel zu; true = angekommen
  private flyTo(d: Drone, tx: number, tz: number, step: number): boolean {
    const dx = tx - d.x, dz = tz - d.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist <= step) { d.x = tx; d.z = tz; return true; }
    d.x += (dx / dist) * step;
    d.z += (dz / dist) * step;
    return false;
  }

  // Manager-Roboter: rüstet alle 2 s das günstigste arbeitende Gebäude auf (höchstens 30 % des Geldes)
  // ---------------------------------------------------------------- Bau-Manager
  buyBuilder(): boolean {
    if (this.stats.bm || this.money < MANAGER_COST) return false;
    this.money -= MANAGER_COST;
    this.stats.bm = { on: true, n: 0 };
    return true;
  }
  setBuilder(on: boolean): boolean {
    if (!this.stats.bm) return false;
    this.stats.bm.on = on;
    return true;
  }
  /** Wie viele Bananenfelder liegen in Reichweite eines (gedachten) Sammlers? (zählt bis max) */
  private pileInRange(type: string, x: number, y: number, level: number, max: number): number {
    const def = BUILDINGS[type];
    const r = collectorRadius(def, level);
    const cx = x + def.w / 2, cy = y + def.h / 2;
    let n = 0;
    for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++) for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++) {
      if (!inBounds(xx, yy)) continue;
      const ex = xx + 0.5 - cx, ey = yy + 0.5 - cy;
      if (ex * ex + ey * ey <= r * r && this.pile[tileIndex(xx, yy)] && ++n >= max) return n;
    }
    return n;
  }

  /** Bester Platz für einen neuen Sammler: Bananen in Reichweite, kürzester Bandweg zur Base oder zu einer Bau-Manager-Linie */
  private planCollectorSite(type: string, extra: number[] = [], only?: { building?: Building }): { x: number; y: number; dir: number; path: { x: number; y: number; dir: number; i: number }[] } | null {
    const W = MAP_W, H = MAP_H;
    const par = new Int32Array(W * H).fill(-2), pdir = new Int8Array(W * H), dist = new Int16Array(W * H);
    const queue: number[] = [];
    const isFree = (x: number, y: number) => inBounds(x, y) && this.cellBuildable(x, y);
    const seed = (nx: number, ny: number, dirToTarget: number) => {
      if (!isFree(nx, ny)) return;
      const i = tileIndex(nx, ny);
      if (par[i] !== -2) return;
      par[i] = -1; pdir[i] = dirToTarget; dist[i] = 1; queue.push(i);
    };
    // only: nur an das anschließen, woran der Sammler vorher hing (Bänder aus extra bzw. genau dieses Gebäude)
    for (const b of only ? (only.building ? [only.building] : []) : this.buildings) {
      const cat = BUILDINGS[b.type].category;
      if (only && b === only.building) {
        if (cat === 'sell') { for (const [cx, cy] of this.footprint(b.type, b.x, b.y, b.dir)) for (let d = 0; d < 4; d++) seed(cx + DX[d], cy + DY[d], (d + 2) % 4); }
        else if (hasInput(b.type)) { const [ix, iy] = mainInputCell(b); seed(ix, iy, b.dir); } // nur durchs Eingangstor
        continue;
      }
      if (cat !== 'sell' || !b.enabled) continue;
      for (const [cx, cy] of this.footprint(b.type, b.x, b.y, b.dir)) for (let d = 0; d < 4; d++) seed(cx + DX[d], cy + DY[d], (d + 2) % 4);
    }
    for (const idx of extra) {
      const e = this.ents.get(this.tiles[idx]);
      if (!e || e.kind !== 'belt') continue;
      for (let d = 0; d < 4; d++) { if (e.dir === d) continue; seed(e.x + DX[d], e.y + DY[d], (d + 2) % 4); } // nicht frontal in ein Band
    }
    for (let q = 0; q < queue.length; q++) {
      const v = queue[q];
      if (dist[v] >= 45) continue;
      const vx = v % W, vy = Math.floor(v / W);
      for (let d = 0; d < 4; d++) {
        const nx = vx + DX[d], ny = vy + DY[d];
        if (!isFree(nx, ny)) continue;
        const i = tileIndex(nx, ny);
        if (par[i] !== -2) continue;
        par[i] = v; pdir[i] = (d + 2) % 4; dist[i] = dist[v] + 1; queue.push(i);
      }
    }
    let best: { x: number; y: number; dir: number; d: number } | null = null;
    for (let y = PILE_CY - PILE_R - 10; y <= PILE_CY + PILE_R + 10; y++) {
      for (let x = PILE_CX - PILE_R - 10; x <= PILE_CX + PILE_R + 10; x++) {
        if (!inBounds(x, y) || this.pileInRange(type, x, y, 1, 8) < 8) continue;
        for (let dir = 0; dir < 4; dir++) {
          if (!this.canPlace(type, x, y, dir)) continue;
          const [ox, oy] = outputCell({ x, y, dir, type });
          if (!inBounds(ox, oy)) continue;
          const oi = tileIndex(ox, oy);
          if (par[oi] === -2) continue;
          // so nah wie möglich an den Berg (Abstand zur Bergmitte), bei Gleichstand kürzerer Bandweg
          const score = Math.hypot(x + 1 - PILE_CX, y + 1 - PILE_CY) * 100 + dist[oi];
          if (!best || score < best.d) best = { x, y, dir, d: score };
        }
      }
    }
    if (!best) return null;
    const fp = new Set(this.footprint(type, best.x, best.y, best.dir).map(([a, b]) => tileIndex(a, b)));
    const [ox, oy] = outputCell({ x: best.x, y: best.y, dir: best.dir, type });
    const path: { x: number; y: number; dir: number; i: number }[] = [];
    for (let c = tileIndex(ox, oy); ; c = par[c]) {
      if (fp.has(c)) return null;
      path.push({ x: c % W, y: Math.floor(c / W), dir: pdir[c], i: c });
      if (par[c] === -1) break;
    }
    return { x: best.x, y: best.y, dir: best.dir, path };
  }

  /** Die Bandlinie, die nur dieser Sammler speist (ab seinem Ausgang, bis ein Band auch von anderen gespeist wird) */
  private privateLine(col: Building): number[] {
    const out: number[] = [];
    let [cx, cy] = outputCell(col);
    for (let guard = 0; guard < 80; guard++) {
      const e = this.entAt(cx, cy);
      if (!e || e.kind !== 'belt') break;
      let fed = false;
      for (let d = 0; d < 4 && !fed; d++) {
        const n = this.entAt(cx + DX[d], cy + DY[d]);
        if (!n || n.id === col.id) continue;
        if (n.kind === 'belt') { if (n.x + DX[n.dir] === cx && n.y + DY[n.dir] === cy && !out.includes(tileIndex(n.x, n.y))) fed = true; }
        else if (BUILDINGS[n.type].category === 'collector') { const [oxx, oyy] = outputCell(n); if (oxx === cx && oyy === cy) fed = true; }
      }
      if (fed) break;
      out.push(tileIndex(cx, cy));
      cx += DX[e.dir]; cy += DY[e.dir];
    }
    return out;
  }

  /** Alle 4 s: ein leergeräumter Sammler rückt so nah wie möglich an den Berg; das Band davor bleibt stehen, der Sammler dockt dort neu an */
  private tickBuilder() {
    const bm = this.stats.bm;
    if (!bm || !bm.on || this.tick % (SIM_HZ * 4) !== 0 || this.handLocked) return;
    for (const d of this.buildings) {
      if (BUILDINGS[d.type].category !== 'collector' || !d.enabled || d.type === 'wheel') continue;
      if (this.pileInRange(d.type, d.x, d.y, d.level, 1) > 0) continue;
      // Nur dort wieder andocken, wo der Sammler vorher angeschlossen war:
      // seine eigene Bandlinie, sonst das Band bzw. Gebäude direkt an seinem Ausgang
      const line = this.privateLine(d);
      const [oxx, oyy] = outputCell(d);
      const at = this.entAt(oxx, oyy);
      if (!line.length && !at) continue; // war nirgends angeschlossen → nicht verschieben
      const targets = line.length ? line : at!.kind === 'belt' ? [tileIndex(oxx, oyy)] : [];
      const plan = this.planCollectorSite(d.type, targets, { building: !line.length && at && at.kind === 'building' ? at : undefined });
      if (!plan) continue;
      const tier = 0 + (this.entAt(...outputCell(d))?.kind === 'belt' ? (this.entAt(...outputCell(d)) as Belt).tier : 0);
      const cost = plan.path.length * BELT_TIERS[tier].price + buildCost(d.type, d.level);
      if (this.money < cost) continue;
      const nb = this.place(d.type, plan.x, plan.y, plan.dir, { level: d.level });
      if (!nb) continue;
      const list = this.stats.bmCells ?? (this.stats.bmCells = []);
      for (const q of plan.path) if (this.placeBelt(q.x, q.y, q.dir, tier) && !list.includes(q.i)) list.push(q.i);
      this.demolish(d.id);
      bm.moved = (bm.moved ?? 0) + 1;
      this.events.push({ t: 'managerUp', id: nb.id });
      return;
    }
  }

  private tickManager() {
    const m = this.manager;
    if (!m.owned || !m.on) return;
    m.acc += DT;
    if (m.acc < 2) return;
    m.acc = 0;
    let best: Building | null = null, bestPrice = Infinity;
    for (const b of this.buildings) {
      const cat = BUILDINGS[b.type].category;
      if ((cat !== 'collector' && cat !== 'machine') || b.status !== 'working') continue;
      const price = this.upgradePrice(b.id);
      if (price !== null && price < bestPrice) { best = b; bestPrice = price; }
    }
    if (best && bestPrice <= this.money * 0.3 && this.upgrade(best.id)) {
      m.done++;
      this.events.push({ t: 'managerUp', id: best.id });
    }
  }

  // Rückgängig: pro Spieler die IDs der zuletzt gebauten Teile (gehört zum Spielstand)
  undoStack: Record<string, number[][]> = {};
  recordBuild(pid: string, ids: number[]) {
    if (!ids.length) return;
    const st = (this.undoStack[pid] ||= []);
    st.push(ids);
    if (st.length > 30) st.shift();
  }
  canUndo(pid: string) { return !!this.undoStack[pid]?.length; }
  undo(pid: string): boolean {
    const st = this.undoStack[pid];
    if (!st || !st.length) return false;
    const ids = st.pop()!;
    let n = 0;
    for (let i = ids.length - 1; i >= 0; i--) if (this.demolish(ids[i])) n++;
    return n > 0;
  }

  // Rangliste: wer hat wie viel gebaut
  credit(pid: string, built: number) {
    if (built > 0) { const m = this.manualOf(pid); m.built = (m.built ?? 0) + built; }
  }

  buyManualUpgrade(id: ManualUpgradeId, pid = LOCAL): boolean {
    const cost = this.manualUpgradeCost(id, pid);
    if (cost === null || this.money < cost) return false;
    this.money -= cost;
    this.manualOf(pid).up[id]++;
    const lvl = this.manuals[pid].up[id];
    for (const m of Object.values(this.manuals)) m.up[id] = lvl; // gilt für alle Mitspieler
    return true;
  }

  // Überschüssiger Strom wird tagsüber verkauft (nur wenn alles versorgt ist)
  powerIncome = 0; // $/s im Moment (für die Anzeige)
  powerSurplus = 0; // kW Überschuss (auch nachts, für die Anzeige)
  batteryCap = 0;   // kWh Fassungsvermögen aller Akkus
  batteryFlow = 0;  // kW: + lädt, − entlädt
  private tickContract() {
    const st = this.stats, t = st.time;
    if (this.tick % SIM_HZ !== 0) return;
    const ct = st.ct;
    if (ct) {
      if (ct.got >= ct.need) {
        this.money += ct.reward; st.ctDone = (st.ctDone ?? 0) + 1; st.ct = null; st.ctNext = t + 20;
        this.events.push({ t: 'contract', value: ct.reward });
      } else if (t > ct.end) { st.ct = null; st.ctNext = t + 40; }
      return;
    }
    if (st.factorySold < 30 || t < (st.ctNext ?? 0)) return;
    const opts: number[] = [];
    for (let s = 1; s < SIDE_STAGE; s++) if (s <= (st.bestStage ?? 0) && !isIngredient(s) && !STAGES[s].fuel) opts.push(s);
    for (let s = PROD_BASE; s <= (st.bestProd ?? 0); s++) if (!STAGES[s].fuel && !isIngredient(s)) opts.push(s);
    if (!opts.length) return;
    const n = st.ctDone ?? 0;
    const s = opts[(n * 7 + 3) % opts.length];
    const need = 20 + 6 * n;
    st.ct = { s, need, got: 0, end: t + 150 + need * 3, reward: Math.round(need * STAGES[s].value * FACTORY_SALE * 2.5) };
  }

  private tickTrucks() {
    const dt = 1 / SIM_HZ;
    const sample = this.tick % SIM_HZ === 0;
    for (const b of this.buildings) {
      if (sample) { b.rate = b.rate * 0.6 + (b.processed - b.lastProc) * 0.4; b.lastProc = b.processed; }
      if (b.pend <= 0 || BUILDINGS[b.type].category !== 'sell') continue;
      b.truckT -= dt;
      if (b.truckT <= 0) {
        this.money += b.pend;
        if (this.money > this.stats.maxMoney) this.stats.maxMoney = this.money;
        this.events.push({ t: 'truck', id: b.id, value: b.pend });
        b.pend = 0;
        b.truckT = TRUCK_EVERY[b.type] ?? 25;
      }
    }
  }

  private tickPowerSale() {
    this.powerIncome = 0;
    this.powerSurplus = 0;
    this.batteryFlow = 0;
    if (this.power.factor < 1) return;
    // Akku entlädt sich, wenn der Verbrauch die Erzeugung übersteigt
    const net = this.power.supply - this.power.demand;
    if (net < 0 && this.power.demand > 0) {
      const use = Math.min(this.stats.battery ?? 0, (-net * DT) / 3600);
      this.stats.battery = (this.stats.battery ?? 0) - use;
      this.batteryFlow = (-use * 3600) / DT;
      return;
    }
    // Der kostenlose Grundanschluss älterer Spielstände (30 kW) und geschenkter Strom zählen nicht als Überschuss
    const free = this.stats.reqPower ? 0 : GRID_KW;
    const surplus = this.power.supply - this.power.demand - free - (this.stats.freeKw ?? 0);
    this.powerSurplus = Math.max(0, surplus);
    if (surplus <= 0) return;
    // Überschuss füllt zuerst die Akkus, der Rest wird verkauft
    let sellKw = surplus;
    if (this.batteryCap > 0) {
      const room = this.batteryCap - (this.stats.battery ?? 0);
      const put = Math.max(0, Math.min((surplus * DT) / 3600, room));
      this.stats.battery = (this.stats.battery ?? 0) + put;
      this.batteryFlow = (put * 3600) / DT;
      sellKw = surplus - (put * 3600) / DT;
    }
    this.powerSurplus = Math.max(0, sellKw);
    if (sellKw <= 0) return;
    const rate = sellKw * POWER_SELL * powerPriceAt(this.tick); // nachts teuer, mittags billig
    this.powerIncome = rate;
    const v = rate * DT;
    this.money += v;
    this.stats.revenue += v;
    this.stats.powerRevenue = (this.stats.powerRevenue ?? 0) + v;
    this.winRevenue[this.winSec % WINDOW] += v;
    if (this.money > this.stats.maxMoney) this.stats.maxMoney = this.money;
  }

  private tickManual() {
    // Upgrades der Werkstatt gleichen sich zwischen allen Mitspielern an (einmal pro Sekunde)
    if (this.tick % 20 === 0 && Object.keys(this.manuals).length > 1) { const u = this.sharedUp(); for (const m of Object.values(this.manuals)) m.up = { ...u }; }
    // Feste Reihenfolge der Spieler -> auf allen Geräten gleich
    for (const pid of Object.keys(this.manuals).sort()) {
      const m = this.manuals[pid];
      const rate = AUTOGRAB_RATE[m.up.autograb];
      if (rate > 0) {
        m.grabAcc = Math.min(m.grabAcc + rate * DT, 2);
        while (m.grabAcc >= 1 && m.slots.length < this.handsOf(pid)) {
          const t = this.outerPileTile();
          if (t < 0 || !this.takeFromTile(t)) break;
          m.slots.push({ mask: 0 });
          this.events.push({ t: 'manualGrab', tile: t, pid });
          m.grabAcc -= 1;
        }
      }
      const pr = APPRENTICE_RATE[m.up.apprentice];
      if (pr > 0 && m.slots.length) {
        m.peelAcc += pr * DT;
        while (m.peelAcc >= 1) {
          m.peelAcc -= 1;
          for (const b of m.slots) {
            if (b.mask === 7) continue;
            for (let st = 0; st < 3; st++) if (!(b.mask & (1 << st))) { b.mask |= 1 << st; break; }
          }
        }
      } else if (!m.slots.length) {
        m.peelAcc = 0;
      }
    }
  }

  // ================================================================ Verkauf
  private registerSale(value: number, stand?: Building) {
    const mk = this.research.market | 0;
    if (mk) value *= researchMult(RESEARCH[2], mk);
    if (this.stats.franchise) value *= 1 + FRANCHISE_BONUS * this.stats.franchise;
    if (this.fusionOn) value *= 1 + FUSION.valueBonus;
    if (stand) stand.pend += value; else this.money += value;
    this.stats.revenue += value;
    this.stats.sold++;
    this.stats.soldValue += value;
    this.winRevenue[this.winSec % WINDOW] += value;
    this.winSold[this.winSec % WINDOW]++;
    if (this.money > this.stats.maxMoney) this.stats.maxMoney = this.money;
  }

  private standCache: Record<string, number> | null = null;
  // Sättigung: viele Stände derselben Sorte teilen sich den Markt; Raumhafen zahlt Aufpreis
  standMult(type: string): number {
    if (!this.standCache) {
      const c: Record<string, number> = {};
      for (const b of this.buildings) if (BUILDINGS[b.type].category === 'sell' && !BUILDINGS[b.type].fixed && b.enabled) c[b.type] = (c[b.type] || 0) + 1;
      this.standCache = c;
    }
    const n = this.standCache[type] || 1;
    return Math.max(0.4, 1 - 0.1 * (n - 1)) * (type === 'port' ? 1.5 : 1);
  }

  private sellFactoryItem(it: Item, stand?: Building) {
    this.inFactory--;
    this.stats.factorySold++;
    if (this.stats.ct && this.stats.ct.s === it.s) this.stats.ct.got++;
    if (it.s >= 1) this.stats.autoProcessedSold++;
    if (it.s < SIDE_STAGE && it.s > (this.stats.bestStage ?? 0)) this.stats.bestStage = it.s;
    if (it.s >= PROD_BASE && it.s > (this.stats.bestProd ?? 0)) this.stats.bestProd = it.s;
    this.registerSale(stageValue(it) * FACTORY_SALE * (this.marketOn ? marketMult(this.tick) : 1) * (stand ? this.standMult(stand.type) : 1), stand); // Marktpreis gilt für die Fabrik, Handverkauf bleibt fest
  }

  // Bergungskiste (Bananen aus abgerissenen Gebäuden) verkaufen
  sellSalvage(): number {
    const n = this.salvage.length;
    let v = 0;
    for (const it of this.salvage) { this.sellFactoryItem(it); v += stageValue(it); }
    this.salvage = [];
    return v;
  }

  // ================================================================ Bauen
  get(id: number) { return this.ents.get(id); }
  entAt(x: number, y: number): Ent | undefined {
    if (!inBounds(x, y)) return undefined;
    const id = this.tiles[tileIndex(x, y)];
    return id ? this.ents.get(id) : undefined;
  }

  footprint(type: string, x: number, y: number, dir: number): [number, number][] {
    const [w, h] = rotatedSize(BUILDINGS[type], dir);
    const out: [number, number][] = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([x + i, y + j]);
    return out;
  }

  // ---------------------------------------------------------------- Zufahrtsstraßen der Verkaufsstände
  // Jeder Verkaufsstand (außer der Base) bekommt eine 3 Felder breite Straße. Sie wird per Wegsuche gelegt:
  // geradeaus bevorzugt, Kurven um Gebäude herum, und sie mündet mit einer Kreuzung in die nächste vorhandene
  // Straße – oder führt bis zum Tor in der Südwand. Auf Straßenfeldern darf nichts gebaut werden
  // (Förderbänder dürfen als Brücke darüber). Die Straßen werden nur aus den Gebäuden abgeleitet, nicht gespeichert.
  /** Nur für Tests, die reine Band-Mechanik prüfen: Straßenregel aus (wird nicht gespeichert) */
  noRoads = false;
  /** Förderband als Brücke über eine LKW-Straße: kostet so viel wie mehrere normale Bandfelder (Fundament + Stützen) */
  static readonly BRIDGE_MULT = 4;
  /** steigt bei jedem Bauen/Abreißen/Verschieben eines Gebäudes (Straßen hängen nur von Gebäuden ab) */
  private buildVersion = 0;
  private static rb: { dist: Int32Array; par: Int32Array; stamp: Uint32Array; gen: number } | null = null;
  private net: { ver: number; cells: Set<number>; paths: Map<number, { path: number[]; join: number; joinIdx: number }> } | null = null;
  private fitCache = new Map<string, boolean>();

  /** Darf ein Straßen-Mittelfeld hier liegen? (3×3 frei von Gebäuden, nicht im gelben Ring, in der Halle) */
  private roadBlockedGrid(extra?: Set<number>, ignoreId = 0): Uint8Array {
    const W = MAP_W, H = MAP_H;
    const bad = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const id = this.tiles[i];
      const e = id ? this.ents.get(id) : undefined;
      if ((e && e.kind === 'building' && e.id !== ignoreId) || (extra && extra.has(i))) { bad[i] = 1; continue; }
      const dx = x + 0.5 - PILE_CX, dy = y + 0.5 - PILE_CY;
      if (dx * dx + dy * dy <= (PILE_RING + 1.5) * (PILE_RING + 1.5)) bad[i] = 1;
    }
    // Mittelfeld blockiert, wenn irgendein Feld im 3×3-Block blockiert ist oder außerhalb liegt
    // getrennt in x und y „aufblasen“ (3×3-Maximum)
    const hor = new Uint8Array(W * H), out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; hor[i] = bad[i - 1] | bad[i] | bad[i + 1]; }
    for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; out[i] = hor[i - W] | hor[i] | hor[i + W]; }
    for (let x = 0; x < W; x++) { out[x] = 1; out[(H - 1) * W + x] = 1; }
    for (let y = 0; y < H; y++) { out[y * W] = 1; out[y * W + W - 1] = 1; }
    return out;
  }

  /** Wegsuche (Dijkstra mit Abbiege-Strafe) von einem Stand zum Tor oder zur nächsten Straße */
  private routeFrom(fx: number, fy: number, fw: number, fh: number, blocked: Uint8Array, roadCenters: Map<number, number>): number[] | null {
    const W = MAP_W, H = MAP_H, N = W * H;
    const gate = (H - 2) * W + Math.floor(W / 2);
    const STEP = 10, TURN = 25;
    // Puffer werden wiederverwendet; „stamp“ markiert gültige Einträge dieses Durchlaufs (kein Neu-Füllen nötig)
    if (!Sim.rb || Sim.rb.dist.length !== N * 4) Sim.rb = { dist: new Int32Array(N * 4), par: new Int32Array(N * 4), stamp: new Uint32Array(N * 4), gen: 0 };
    const RB = Sim.rb, D = RB.dist, P = RB.par, S = RB.stamp, G = ++RB.gen;
    const dist = { get: (st: number) => (S[st] === G ? D[st] : 0x7fffffff) };
    const setD = (st: number, c: number, p: number) => { S[st] = G; D[st] = c; P[st] = p; };
    // Dial-Warteschlange (ganzzahlige Kosten)
    // A*: Schätzung = Abstand zum Tor (Straßen führen alle dorthin, Kreuzungen liegen also auf dem Weg)
    const gx0 = Math.floor(W / 2), gy0 = H - 2;
    const hh = (i: number) => (Math.abs((i % W) - gx0) + Math.abs(((i / W) | 0) - gy0)) * STEP;
    const buckets: number[][] = [];
    const push = (st: number, c: number) => { (buckets[c] ??= []).push(st); };
    // Start: Mitte jeder Seite, 2 Felder vor der Kante, Blick vom Stand weg
    const cx = fx + Math.floor(fw / 2), cy = fy + Math.floor(fh / 2);
    // Hauptstraße: Spalte vom Tor nach Norden, so weit sie frei ist – Zufahrten münden dort mit einer Kreuzung ein
    let mainTop = H - 2;
    while (mainTop - 1 > 1 && !blocked[(mainTop - 1) * W + gx0]) mainTop--;
    const starts: [number, number, number][] = [[cx, fy + fh + 1, 1], [fx + fw + 1, cy, 0], [fx - 2, cy, 2], [cx, fy - 2, 3]];
    starts.forEach(([x, y, d], k) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = y * W + x;
      if (blocked[i]) return;
      const st = i * 4 + d, c = k * 6; // Süden bevorzugt (LKW kommen von dort)
      if (c < dist.get(st)) { setD(st, c, -1); push(st, c + hh(i)); }
    });
    for (let c = 0; c < buckets.length; c++) {
      const bk = buckets[c];
      if (!bk) continue;
      for (let q = 0; q < bk.length; q++) {
        const st = bk[q];
        const i = st >> 2, d = st & 3;
        const g = dist.get(st);
        if (g + hh(i) !== c) continue;
        const onMain = i % W === gx0 && ((i / W) | 0) >= mainTop;
        if (i === gate || roadCenters.has(i) || onMain) {
          const path: number[] = [];
          for (let s2 = st; s2 >= 0; s2 = P[s2]) path.push(s2 >> 2);
          path.reverse();
          // Auf der Hauptstraße angekommen: geradeaus bis zum Tor weiter (wird Teil dieser Straße)
          if (onMain && !roadCenters.has(i)) for (let y = ((i / W) | 0) + 1; y <= H - 2; y++) path.push(y * W + gx0);
          return path;
        }
        const x = i % W, y = (i / W) | 0;
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (d + 2) % 4) continue;
          const nx = x + DX[nd], ny = y + DY[nd];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const ni = ny * W + nx;
          if (blocked[ni] && ni !== gate) continue;
          const ns = ni * 4 + nd, ncost = g + STEP + (nd !== d ? TURN : 0);
          if (ncost < dist.get(ns)) { setD(ns, ncost, st); push(ns, ncost + hh(ni)); }
        }
      }
      buckets[c] = undefined as unknown as number[];
    }
    return null;
  }

  private roadVer = 0;
  private stands(): Building[] {
    return this.buildingList().filter((b) => BUILDINGS[b.type].category === 'sell' && !BUILDINGS[b.type].fixed && b.type !== 'port').sort((a, b) => a.id - b.id);
  }
  /** Ist die gespeicherte Straße eines Stands noch gültig? (Anschluss vorhanden, kein Gebäude darauf) */
  private roadValid(b: Building): boolean {
    if (!b.road || !b.road.length) return false;
    if (b.roadJoin) {
      const t = this.ents.get(b.roadJoin);
      if (!t || t.kind !== 'building' || !t.road || !t.road.includes(b.road[b.road.length - 1])) return false;
    } else if (b.road[b.road.length - 1] !== (MAP_H - 2) * MAP_W + Math.floor(MAP_W / 2)) return false;
    for (const c of b.road) {
      const x = c % MAP_W, y = (c / MAP_W) | 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const e = this.entAt(x + i, y + j);
        if (e && e.kind === 'building') return false;
      }
    }
    return true;
  }
  /** Fehlende oder ungültige Straßen neu anlegen (deterministisch, Reihenfolge nach Bau-ID) */
  private ensureRoads() {
    const list = this.stands();
    for (let round = 0; round <= list.length; round++) {
      let changed = false;
      for (const b of list) {
        if (this.roadValid(b)) continue;
        const centers = new Map<number, number>();
        for (const o of list) if (o !== b && o.road && this.roadValid(o)) for (const c of o.road) if (!centers.has(c)) centers.set(c, o.id);
        const path = this.routeFrom(b.x, b.y, b.w, b.h, this.roadBlockedGrid(), centers);
        const nr = path ?? [];
        const nj = path ? centers.get(path[path.length - 1]) ?? 0 : 0;
        if (JSON.stringify(nr) !== JSON.stringify(b.road ?? []) || nj !== (b.roadJoin ?? 0)) changed = true;
        b.road = nr; b.roadJoin = nj;
      }
      if (!changed) break;
    }
    this.roadVer++;
  }
  /** Das ganze Straßennetz aus den gespeicherten Straßen der Stände */
  private network() {
    if (this.net && this.net.ver === this.roadVer) return this.net;
    const paths = new Map<number, { path: number[]; join: number; joinIdx: number }>();
    const cells = new Set<number>();
    for (const b of this.stands()) {
      if (!b.road || !b.road.length) continue;
      paths.set(b.id, { path: b.road, join: b.roadJoin ?? 0, joinIdx: -1 });
      for (const c of b.road) { const x = c % MAP_W, y = (c / MAP_W) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) cells.add((y + j) * MAP_W + x + i); }
    }
    for (const p of paths.values()) if (p.join) { const t = paths.get(p.join); p.joinIdx = t ? t.path.indexOf(p.path[p.path.length - 1]) : -1; if (p.joinIdx < 0) p.join = 0; }
    this.net = { ver: this.roadVer, cells, paths };
    this.fitCache.clear();
    return this.net;
  }

  /** Straßen-Mittellinien je Stand (für die Darstellung) */
  roadPaths(): { id: number; path: number[] }[] {
    const out: { id: number; path: number[] }[] = [];
    for (const [id, p] of this.network().paths) out.push({ id, path: p.path });
    return out;
  }
  /** Alle Straßenfelder */
  roadCellSet(): Set<number> { return this.noRoads ? new Set() : this.network().cells; }
  /** Fahrweg eines LKW: Mittelfelder vom Stand bis zum Tor (über Kreuzungen auf andere Straßen) */
  roadRoute(id: number): [number, number][] | null {
    const net = this.network();
    const out: [number, number][] = [];
    let cur = net.paths.get(id), from = 0;
    for (let guard = 0; cur && guard < 64; guard++) {
      const seg = cur.path.slice(from);
      for (const c of seg) out.push([c % MAP_W, (c / MAP_W) | 0]);
      if (!cur.join) return out;
      const next = net.paths.get(cur.join);
      from = cur.joinIdx + 1;
      cur = next;
    }
    return out.length ? out : null;
  }
  /** Liegt das Feld auf einer Zufahrtsstraße? (ignore: beim Verschieben eines Stands zählt seine alte Straße nicht) */
  onRoad(x: number, y: number, ignore = 0): boolean {
    if (this.noRoads || !inBounds(x, y)) return false;
    const net = this.network();
    if (!net.cells.has(tileIndex(x, y))) return false;
    if (!ignore || !net.paths.has(ignore)) return true;
    // Feld gehört nur zur Straße des verschobenen Stands? Dann ist es frei.
    for (const [id, p] of net.paths) {
      if (id === ignore) continue;
      for (const c of p.path) { const cx = c % MAP_W, cy = (c / MAP_W) | 0; if (Math.abs(cx - x) <= 1 && Math.abs(cy - y) <= 1) return true; }
    }
    return false;
  }
  /** Frei und nicht auf einer Straße: hier darf gebaut werden */
  cellBuildable(x: number, y: number, ignore = 0): boolean { return this.cellFree(x, y, ignore) && !this.onRoad(x, y, ignore); }
  /** Findet ein Verkaufsstand an dieser Stelle einen Weg für seine Zufahrtsstraße? */
  roadFits(type: string, x: number, y: number, dir: number, ignore = 0): boolean {
    const d = BUILDINGS[type];
    if (d.category !== 'sell' || d.fixed || this.noRoads) return true;
    const net = this.network();
    const key = this.buildVersion + ':' + type + ':' + x + ':' + y + ':' + dir + ':' + ignore;
    const hit = this.fitCache.get(key);
    if (hit !== undefined) return hit;
    const [w, h] = rotatedSize(d, dir);
    const extra = new Set<number>();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (inBounds(x + i, y + j)) extra.add(tileIndex(x + i, y + j));
    const blocked = this.roadBlockedGrid(extra, ignore);
    const centers = new Map<number, number>();
    for (const [id, p] of net.paths) if (id !== ignore) for (const c of p.path) centers.set(c, id);
    const ok = !!this.routeFrom(x, y, w, h, blocked, centers);
    if (this.fitCache.size > 400) this.fitCache.clear();
    this.fitCache.set(key, ok);
    return ok;
  }

  cellFree(x: number, y: number, ignore = 0): boolean {
    if (!inBounds(x, y)) return false;
    const i = tileIndex(x, y);
    if (this.pile[i]) return false;
    const id = this.tiles[i];
    return !id || id === ignore;
  }

  canPlace(type: string, x: number, y: number, dir: number, ignore = 0, roads = true, intoBelts = false): boolean {
    if (NODE_TYPES.has(type) && !ignore) {
      const e = this.entAt(x, y);
      if (e && e.kind === 'belt') return !roads || !this.onRoad(x, y);
    }
    // intoBelts: Gebäude darf direkt in ein Förderband gebaut werden – die Bandfelder darunter werden ersetzt
    const ok = (cx: number, cy: number) => {
      if (roads ? this.cellBuildable(cx, cy, ignore) : this.cellFree(cx, cy, ignore)) return true;
      if (!intoBelts || ignore || !inBounds(cx, cy) || this.pile[tileIndex(cx, cy)]) return false;
      const e = this.entAt(cx, cy);
      return !!e && e.kind === 'belt' && !this.onRoad(cx, cy);
    };
    if (!this.footprint(type, x, y, dir).every(([cx, cy]) => ok(cx, cy))) return false;
    if (roads && !this.roadFits(type, x, y, dir, ignore)) return false;
    // Verkaufsstände dürfen nicht im Berg stehen: der Berg ist sichtbar breiter als seine Felder – 2 Felder Abstand
    if (this.sellForbidden(type, x, y, dir)) return false;
    return true;
  }

  /** Verkaufsstände (außer der Base) dürfen nicht im gelben Ring um den Berg oder zu nah an den Bananen stehen */
  sellForbidden(type: string, x: number, y: number, dir: number): boolean {
    const d = BUILDINGS[type];
    if (d.category !== 'sell') return false;
    // Auch die Base darf (z. B. beim Verschieben) nicht in den Ring; sie steht von Anfang an außerhalb
    if (d.fixed) return this.stats.map !== 'krater' && (this.inPileRing(type, x, y, dir, 0) || this.pileNear(type, x, y, dir, 2));
    return this.pileNear(type, x, y, dir, 2) || this.inPileRing(type, x, y, dir);
  }

  /** Steht ein Teil der Grundfläche innerhalb des gelben Rings um den Berg? */
  inPileRing(type: string, x: number, y: number, dir: number, extra = 3): boolean {
    const [w, h] = rotatedSize(BUILDINGS[type], dir);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const dx = i + 0.5 - PILE_CX, dy = j + 0.5 - PILE_CY;
      if (dx * dx + dy * dy <= (PILE_RING + extra) * (PILE_RING + extra)) return true; // 3 Felder Abstand zum Ring (Stände sind groß)
    }
    return false;
  }

  /** Liegen Bananen im Umkreis (in Feldern) um die Grundfläche? */
  pileNear(type: string, x: number, y: number, dir: number, margin: number): boolean {
    const [w, h] = rotatedSize(BUILDINGS[type], dir);
    for (let j = y - margin; j < y + h + margin; j++) for (let i = x - margin; i < x + w + margin; i++) {
      if (inBounds(i, j) && this.pile[tileIndex(i, j)] > 0) return true;
    }
    return false;
  }

  private newBuilding(type: string, x: number, y: number, dir: number, level: number, invested: number): Building {
    const [w, h] = rotatedSize(BUILDINGS[type], dir);
    this.standCache = null;
    return {
      kind: 'building', id: this.nextId++, type, x, y, dir, w, h, level, invested, enabled: true,
      inBuf: [], outBuf: [], progress: 0, status: 'idle', busy: 0, processed: 0, filter: 2, rr: 0, rr2: 0, outMask: 7, prio: false,
      lanes: NODE_TYPES.has(type) ? [[], [], [], [], [], [], [], []] : [], link: 0,
      transit: [], rate: 0, lastProc: 0, pend: 0, truckT: 0, bucket: 0, radTiles: null, radIdx: 0, target: -1, lastWork: -10,
      ...(type === 'depot' ? { filter: 1 << ING_BASE } : {}),
      ...(type === 'airport' ? { air: { phase: 0, t: 0, wait: 0, n: 0, value: 0, bonus: 0, types: 0 } } : {}),
    };
  }

  private occupy(e: Ent, on: boolean) {
    if (e.kind === 'building') this.buildVersion++;
    const cells: [number, number][] = e.kind === 'belt' ? [[e.x, e.y]] : this.footprint(e.type, e.x, e.y, e.dir);
    for (const [cx, cy] of cells) this.tiles[tileIndex(cx, cy)] = on ? e.id : 0;
  }

  private changed() {
    this.netDirty = true;
    this.structVersion++;
  }

  /** Meiste gekaufte Werkstatt-Upgrades eines Spielers */
  handUpgrades(): number {
    let best = 0;
    for (const m of Object.values(this.manuals)) { let n = 0; for (const u of MANUAL_UPGRADES) n += m.up[u.id] | 0; best = Math.max(best, n); }
    return best;
  }
  /** Automatisierung noch gesperrt? (erst Hände aufrüsten) */
  /** Spielerlevel: je 10.000 verkaufte Bananen eins */
  get playerLevel(): number { return 1 + Math.floor(Math.sqrt(this.stats.sold / LEVEL_K)); }
  /** Skillpunkte: SKILL_POINTS je Level – ist der Skilltree komplett, gibt es danach nur noch 1 Punkt je Level */
  get skillPointsEarned(): number {
    const l = this.playerLevel, done = this.stats.treeDone;
    if (!done || l <= done) return (l - 1) * SKILL_POINTS;
    return (done - 1) * SKILL_POINTS + (l - done);
  }
  get skillTreeComplete(): boolean { const have = this.stats.skills ?? []; return SKILLS.every((k) => have.includes(k.id)); }
  get skillPointsSpent(): number { let n = 0; for (const id of this.stats.skills ?? []) n += SKILLS.find((k) => k.id === id)?.cost ?? 0; return n; }
  get skillPoints(): number { return this.skillPointsEarned - this.skillPointsSpent - (this.stats.spCash ?? 0); }
  /** Geld für einen Skillpunkt – steigt mit dem Level */
  get skillPointValue(): number { return 500 * this.playerLevel; }
  /** Skillpunkte gegen Geld tauschen */
  cashSkillPoints(n: number): boolean {
    n = Math.min(Math.floor(n), this.skillPoints);
    if (n <= 0) return false;
    this.money += n * this.skillPointValue;
    this.stats.spCash = (this.stats.spCash ?? 0) + n;
    return true;
  }
  isUnlocked(type: string): boolean {
    if (!this.stats.skillGate || this.stats.creative || START_BUILDINGS.includes(type)) return true;
    const have = this.stats.skills ?? [];
    return SKILLS.some((k) => have.includes(k.id) && k.unlocks.includes(type));
  }
  /** Alter Spielstand: Skilltree einschalten – schon gebaute Gebäude (samt Vorstufen) bleiben freigeschaltet */
  enableSkillGate(): boolean {
    if (this.stats.skillGate) return false;
    const have = new Set(this.stats.skills ?? []);
    const used = new Set(this.buildingList().map((b) => b.type));
    const add = (id: string) => { const k = SKILLS.find((x) => x.id === id); if (!k || have.has(id)) return; have.add(id); if (k.req) add(k.req); };
    for (const k of SKILLS) if (k.unlocks.some((u) => used.has(u))) add(k.id);
    this.stats.skills = [...have];
    this.stats.skillGate = true;
    return true;
  }
  buySkill(id: string): boolean {
    const k = SKILLS.find((x) => x.id === id);
    if (!k) return false;
    const have = this.stats.skills ?? (this.stats.skills = []);
    if (have.includes(id) || (k.req && !have.includes(k.req)) || this.skillPoints < k.cost) return false;
    have.push(id);
    return true;
  }
  get handLocked(): boolean { return !!this.stats.handGate && !this.stats.creative && this.handUpgrades() < HAND_GATE; }

  place(type: string, x: number, y: number, dir: number, opts: { free?: boolean; level?: number; filter?: number; outMask?: number; prio?: boolean } = {}): Building | null {
    const def = BUILDINGS[type];
    if (!def || !this.canPlace(type, x, y, dir, 0, true, !NODE_TYPES.has(type))) return null;
    if (!opts.free && def.category === 'collector' && this.handLocked) return null;
    if (!opts.free && !this.isUnlocked(type)) return null;
    const level = opts.level || 1;
    const cost = opts.free ? 0 : buildCost(type, level);
    if (this.money < cost) return null;
    // Knoten direkt auf ein Band gesetzt? Band ersetzen, Bananen übernehmen
    let replaced: Belt | null = null;
    const under = NODE_TYPES.has(type) ? this.entAt(x, y) : undefined;
    if (under && under.kind === 'belt') {
      replaced = under;
      this.occupy(under, false);
      this.ents.delete(under.id);
      this.money += under.invested;
    }
    // Gebäude ins Förderband gebaut: Bandfelder unter der Grundfläche abbauen (voll erstattet), Bananen in die Bergungskiste.
    // Vorher merken, welche Bänder hinein- und herausliefen – danach werden sie an Eingang und Ausgang angeschlossen.
    const fpCells = this.footprint(type, x, y, dir);
    const fpSet = new Set(fpCells.map(([cx, cy]) => tileIndex(cx, cy)));
    const feedIn: Belt[] = [], feedOut: Belt[] = [];
    if (!NODE_TYPES.has(type)) for (const [cx, cy] of fpCells) {
      const r = this.entAt(cx, cy);
      if (!r || r.kind !== 'belt') continue;
      for (let k = 0; k < 4; k++) {
        const u = this.entAt(cx - DX[k], cy - DY[k]);
        if (u && u.kind === 'belt' && u.dir === k && !fpSet.has(tileIndex(u.x, u.y)) && !feedIn.includes(u)) feedIn.push(u);
      }
      const nx = cx + DX[r.dir], ny = cy + DY[r.dir];
      const d = inBounds(nx, ny) && !fpSet.has(tileIndex(nx, ny)) ? this.entAt(nx, ny) : undefined;
      if (d && d.kind === 'belt' && !feedOut.includes(d)) feedOut.push(d);
    }
    if (!NODE_TYPES.has(type)) for (const [cx, cy] of fpCells) {
      const e = this.entAt(cx, cy);
      if (!e || e.kind !== 'belt') continue;
      this.occupy(e, false);
      this.ents.delete(e.id);
      this.money += e.invested;
      for (const it of e.items) this.toSalvage(it);
    }
    this.money -= cost;
    const b = this.newBuilding(type, x, y, dir, level, cost);
    if (opts.filter !== undefined) b.filter = opts.filter;
    if (opts.outMask !== undefined) b.outMask = opts.outMask;
    if (opts.prio !== undefined) b.prio = opts.prio;
    if (replaced) {
      const side = (replaced.dir + 2) % 4;
      const lane = b.lanes[side];
      const spacing = 2 / BELT_TIERS[level - 1].cap;
      for (const it of replaced.items) {
        const p = lane.length ? lane[lane.length - 1].p - spacing : 1;
        if (lane.length < BELT_TIERS[level - 1].cap && p >= 0 && this.nodeAccepts(b, replaced.dir)) { it.p = p; it.dp = 0; lane.push(it); }
        else this.toSalvage(it);
      }
    }
    this.ents.set(b.id, b);
    this.occupy(b, true);
    if (feedIn.length || feedOut.length) this.linkBelts(b, feedIn.filter((u) => this.ents.has(u.id)), feedOut.filter((u) => this.ents.has(u.id) && !feedIn.includes(u)));
    if (def.category === 'sell' && !def.fixed) this.ensureRoads(); // LKW-Straße verlegen
    this.stats.built++;
    this.changed();
    return b;
  }

  /** Alte Spielstände: Bänder, die seitlich neben dem Tor in eine Maschine/ein Lager liefen, zum Tor umlegen */
  private fixSideFeeds() {
    for (const b of this.buildingList()) {
      const def = BUILDINGS[b.type];
      if ((def.category !== 'machine' && def.category !== 'storage') || def.recipes) continue;
      const main = Math.floor(def.h / 2);
      const side: Belt[] = [];
      for (let ly = 0; ly < def.h; ly++) {
        if (ly === main) continue;
        const [cx, cy] = localToWorld(b.x, b.y, b.dir, def.w, def.h, -1, ly);
        const e = this.entAt(cx, cy);
        if (e && e.kind === 'belt' && e.dir === b.dir) side.push(e);
      }
      // nächstgelegene zuerst (deterministisch)
      if (side.length) this.linkBelts(b, side, []);
    }
  }

  /** Nach dem Bau auf ein Band: ankommende Bänder zum Eingang, den Ausgang zum weiterführenden Band verlegen (kurze Wege) */
  private linkBelts(b: Building, ins: Belt[], outs: Belt[]) {
    const W = MAP_W;
    const inCells = hasInput(b.type) ? [mainInputCell(b)] : [];
    const inSet = new Set(inCells.map(([cx, cy]) => tileIndex(cx, cy)));
    const [ox, oy] = outputCell(b);
    const oIdx = tileIndex(ox, oy);
    // Breitensuche über freie Felder (keine Straßen, nicht ins Gebäude); deterministisch. pass: zusätzlich begehbare Felder
    const bfs = (sx: number, sy: number, goal: (i: number) => boolean, avoid: Set<number>, pass: Set<number> = new Set(), max = 40): number[] | null => {
      const start = tileIndex(sx, sy);
      if (goal(start)) return [start];
      const prev = new Map<number, number>([[start, -1]]);
      let front = [start];
      for (let depth = 0; depth < max && front.length; depth++) {
        const next: number[] = [];
        for (const i of front) for (let k = 0; k < 4; k++) {
          const nx = (i % W) + DX[k], ny = ((i / W) | 0) + DY[k];
          if (!inBounds(nx, ny)) continue;
          const ni = tileIndex(nx, ny);
          if (prev.has(ni) || avoid.has(ni) || !(pass.has(ni) || this.cellBuildable(nx, ny))) continue;
          prev.set(ni, i);
          if (goal(ni)) { const path = [ni]; for (let c = i; c >= 0; c = prev.get(c)!) path.push(c); return path.reverse(); }
          next.push(ni);
        }
        front = next;
      }
      return null;
    };
    const dirTo = (a: number, c: number) => { const dx = (c % W) - (a % W), dy = ((c / W) | 0) - ((a / W) | 0); return dx === 1 ? 0 : dy === 1 ? 1 : dx === -1 ? 2 : 3; };
    const beltAt = (i: number) => { const e = this.entAt(i % W, (i / W) | 0); return e && e.kind === 'belt' ? e : null; };
    // Legt Bänder entlang path (path[0] ist ein vorhandenes Band oder ein freies Feld); last = Richtung am Ende
    const lay = (path: number[], tier: number, last: number) => {
      for (let k = 0; k < path.length; k++) {
        const d = k + 1 < path.length ? dirTo(path[k], path[k + 1]) : last;
        this.placeBelt(path[k] % W, (path[k] / W) | 0, d, tier);
      }
    };
    const removeBelt = (e: Belt) => { this.occupy(e, false); this.ents.delete(e.id); this.money += e.invested; for (const it of e.items) this.toSalvage(it); this.changed(); };
    // Eingang: jedes ankommende Band auf kürzestem Weg zu einem Eingangsfeld führen – notfalls schon weiter vorne abzweigen
    if (inCells.length) for (const u of ins.slice(0, 3)) {
      const ui = tileIndex(u.x, u.y);
      if (inSet.has(ui)) { if (u.dir !== b.dir) { u.dir = b.dir; this.changed(); } continue; }
      // Kette rückwärts: welches Band läuft in dieses hinein (gerade von hinten bevorzugt)?
      const chain: Belt[] = [u];
      for (let c = u; chain.length < 16;) {
        let p: Belt | null = null;
        for (const k of [c.dir, (c.dir + 1) % 4, (c.dir + 3) % 4]) { const q = beltAt(tileIndex(c.x - DX[k], c.y - DY[k])); if (q && q.dir === k && !chain.includes(q)) { p = q; break; } }
        if (!p) break;
        chain.push(p); c = p;
      }
      // Liegt am Eingang schon ein Band, das hineinläuft, darf seitlich in dieses eingemündet werden
      const mIdx = inCells.length === 1 ? tileIndex(inCells[0][0], inCells[0][1]) : -1;
      const mainBelt = () => { const m = mIdx >= 0 ? beltAt(mIdx) : null; return m && m.dir === b.dir && !chain.includes(m) ? m : null; };
      for (let k = 0; k < chain.length; k++) {
        const pass = new Set(chain.slice(0, k).map((e) => tileIndex(e.x, e.y)));
        const startI = tileIndex(chain[k].x, chain[k].y);
        const m = mainBelt();
        let lastDir = b.dir;
        const goal = (i: number) => {
          if (inSet.has(i) && (pass.has(i) || i === startI || !this.entAt(i % W, (i / W) | 0))) { lastDir = b.dir; return true; }
          if (m && Math.abs((i % W) - m.x) + Math.abs(((i / W) | 0) - m.y) === 1 && dirTo(i, mIdx) !== (m.dir + 2) % 4 && dirTo(i, mIdx) !== m.dir) { lastDir = dirTo(i, mIdx); return true; }
          return false;
        };
        const path = bfs(chain[k].x, chain[k].y, goal, new Set([oIdx]), pass);
        if (!path) continue;
        const tier = u.tier;
        for (const e of chain.slice(0, k)) removeBelt(e); // abgekoppelte Reststücke abbauen (erstattet)
        lay(path, tier, lastDir);
        break;
      }
    }
    // Ausgang: vom Ausgangsfeld zum weiterführenden Band – mündet seitlich oder von hinten ein (nie frontal)
    if (hasOutput(b.type) && outs.length) {
      const o = this.entAt(ox, oy);
      if (o && o.kind === 'belt') { if (o.dir === (b.dir + 2) % 4) { o.dir = b.dir; this.changed(); } return; }
      if (!this.cellBuildable(ox, oy)) return;
      // Kette vorwärts ab dem weiterführenden Band
      const down = new Map<number, Belt>();
      for (let c: Belt | null = outs[0], n = 0; c && n < 24 && !down.has(tileIndex(c.x, c.y)); n++) { down.set(tileIndex(c.x, c.y), c); c = beltAt(tileIndex(c.x + DX[c.dir], c.y + DY[c.dir])); }
      let target = -1;
      const enters = (i: number) => {
        for (let k = 0; k < 4; k++) {
          const nx = (i % W) + DX[k], ny = ((i / W) | 0) + DY[k];
          if (!inBounds(nx, ny)) continue;
          const c = down.get(tileIndex(nx, ny));
          if (c && k !== (c.dir + 2) % 4) { target = tileIndex(nx, ny); return true; }
        }
        return false;
      };
      const path = bfs(ox, oy, enters, inSet);
      if (path) lay(path, outs[0].tier, dirTo(path[path.length - 1], target));
    }
  }

  // Ein Bandfeld bauen. Liegt dort schon ein Band, wird nur die Richtung geändert (kostenlos)
  placeBelt(x: number, y: number, dir: number, tier: number): Belt | null {
    const existing = this.entAt(x, y);
    if (existing && existing.kind === 'belt') {
      if (existing.dir !== dir) { existing.dir = dir; this.changed(); }
      return existing;
    }
    if (!this.cellFree(x, y)) return null; // auf Straßen erlaubt: dort wird das Band zur Brücke
    const price = BELT_TIERS[tier].price * (this.onRoad(x, y) ? Sim.BRIDGE_MULT : 1);
    if (this.money < price) return null;
    this.money -= price;
    const belt: Belt = { kind: 'belt', id: this.nextId++, x, y, dir, tier, items: [], invested: price, curve: 0 };
    this.ents.set(belt.id, belt);
    this.occupy(belt, true);
    this.changed();
    return belt;
  }

  placeBeltPath(cells: { x: number; y: number; dir: number }[], tier: number): number {
    let n = 0;
    for (const c of cells) if (this.placeBelt(c.x, c.y, c.dir, tier)) n++;
    return n;
  }

  beltPathCost(cells: { x: number; y: number }[], tier: number): number {
    let c = 0;
    for (const cell of cells) {
      const e = this.entAt(cell.x, cell.y);
      if (!(e && e.kind === 'belt')) c += BELT_TIERS[tier].price * (this.onRoad(cell.x, cell.y) ? Sim.BRIDGE_MULT : 1);
    }
    return c;
  }

  private collectItems(e: Ent): Item[] {
    if (e.kind === 'belt') return e.items;
    return e.inBuf.concat(e.outBuf, e.transit.map((t) => t.it), ...e.lanes);
  }

  // Bananen aus der Fabrik in die Bergungskiste. Zutaten sind keine Bananen: sie werden zum Einkaufspreis erstattet.
  private toSalvage(it: Item) {
    if (isIngredient(it.s)) { this.money += INGREDIENTS[it.s - ING_BASE].price; return; }
    it.p = 0; it.dp = 0;
    this.salvage.push(it);
  }

  // Abreißen: 100 % Erstattung, Bananen wandern in die Bergungskiste
  demolish(id: number): boolean {
    const e = this.ents.get(id);
    if (!e) return false;
    if (e.kind === 'building' && BUILDINGS[e.type].fixed) return false; // die Base bleibt
    for (const it of this.collectItems(e)) this.toSalvage(it);
    if (e.kind === 'building' && e.pend) { this.money += e.pend; e.pend = 0; }
    this.standCache = null;
    this.occupy(e, false);
    this.ents.delete(id);
    this.money += e.invested;
    if (e.kind === 'building' && BUILDINGS[e.type].category === 'sell') this.ensureRoads(); // angeschlossene Straßen neu verlegen
    this.changed();
    return true;
  }

  rotate(id: number): boolean {
    const e = this.ents.get(id);
    if (!e) return false;
    const nd = (e.dir + 1) % 4;
    if (e.kind === 'belt') { e.dir = nd; this.changed(); return true; }
    return this.move(id, e.x, e.y, nd);
  }

  move(id: number, x: number, y: number, dir: number): boolean {
    const e = this.ents.get(id);
    if (!e) return false;
    if (e.kind === 'belt') {
      // Brücken bleiben Brücken: ein normales Band darf nicht ohne Brückenpreis auf eine Straße geschoben werden
      if (!this.cellFree(x, y, id) || (this.onRoad(x, y) && !this.onRoad(e.x, e.y))) return false;
      this.occupy(e, false);
      e.x = x; e.y = y; e.dir = dir;
      this.occupy(e, true);
    } else {
      if (!this.canPlace(e.type, x, y, dir, id)) return false;
      this.occupy(e, false);
      e.x = x; e.y = y; e.dir = dir;
      [e.w, e.h] = rotatedSize(BUILDINGS[e.type], dir);
      e.radTiles = null;
      this.occupy(e, true);
      if (BUILDINGS[e.type].category === 'sell' && !BUILDINGS[e.type].fixed) { e.road = undefined; this.ensureRoads(); }
    }
    this.changed();
    return true;
  }

  /** Zielplätze einer Gruppe: um (dx, dy) verschoben und rot× um 90° im Uhrzeigersinn gedreht (wie dir + 1) */
  private groupTargets(list: Ent[], dx: number, dy: number, rot: number): { e: Ent; x: number; y: number; dir: number }[] {
    const minX = Math.min(...list.map((e) => e.x)), minY = Math.min(...list.map((e) => e.y));
    let maxX = 0, maxY = 0;
    const rel = list.map((e) => {
      const w = e.kind === 'belt' ? 1 : e.w, h = e.kind === 'belt' ? 1 : e.h;
      maxX = Math.max(maxX, e.x - minX + w); maxY = Math.max(maxY, e.y - minY + h);
      return { e, x: e.x - minX, y: e.y - minY, w, h, dir: e.dir };
    });
    let H = maxY, W = maxX;
    for (let r = 0; r < (rot & 3); r++) {
      for (const q of rel) { const nx = H - q.y - q.h, ny = q.x; q.x = nx; q.y = ny; [q.w, q.h] = [q.h, q.w]; q.dir = (q.dir + 1) % 4; }
      [W, H] = [H, W];
    }
    return rel.map((q) => ({ e: q.e, x: minX + dx + q.x, y: minY + dy + q.y, dir: q.dir }));
  }

  /** Darf die ganze Gruppe um (dx, dy) verschoben (und gedreht) werden? (ändert nichts) */
  canMoveMany(ids: number[], dx: number, dy: number, rot = 0): boolean {
    const set = new Set(ids);
    const list = ids.map((id) => this.ents.get(id)).filter(Boolean) as Ent[];
    if (!list.length || list.length !== ids.length || (!dx && !dy && !(rot & 3))) return false;
    const freeFor = (x: number, y: number) => {
      if (!inBounds(x, y)) return false;
      const i = tileIndex(x, y);
      if (this.pile[i]) return false;
      const t = this.tiles[i];
      return !t || set.has(t);
    };
    for (const { e, x: nx, y: ny, dir } of this.groupTargets(list, dx, dy, rot)) {
      if (e.kind === 'belt') {
        if (!freeFor(nx, ny) || (this.onRoad(nx, ny) && !this.onRoad(e.x, e.y))) return false;
        continue;
      }
      if (BUILDINGS[e.type].fixed) return false;
      for (const [cx, cy] of this.footprint(e.type, nx, ny, dir)) if (!freeFor(cx, cy) || this.onRoad(cx, cy, e.id)) return false;
      if (this.sellForbidden(e.type, nx, ny, dir)) return false;
    }
    return true;
  }

  /** Mehrere markierte Teile zusammen verschieben (und als Ganzes drehen) – Bänder behalten ihre Ladung, Gebäude ihren Inhalt */
  moveMany(ids: number[], dx: number, dy: number, rot = 0): boolean {
    ids = [...new Set(ids)];
    if (!this.canMoveMany(ids, dx, dy, rot)) return false;
    const list = ids.map((id) => this.ents.get(id)!) as Ent[];
    const targets = this.groupTargets(list, dx, dy, rot);
    const old = list.map((e) => ({ e, x: e.x, y: e.y, dir: e.dir }));
    const setPos = (e: Ent, x: number, y: number, dir: number) => {
      e.x = x; e.y = y; e.dir = dir;
      if (e.kind === 'building') { [e.w, e.h] = rotatedSize(BUILDINGS[e.type], dir); e.radTiles = null; }
    };
    for (const e of list) this.occupy(e, false);
    const done: Ent[] = [];
    let ok = true;
    // Gebäude zuerst (wegen Straßen der Verkaufsstände), dann Bänder
    for (const t of [...targets.filter((q) => q.e.kind === 'building'), ...targets.filter((q) => q.e.kind === 'belt')]) {
      const e = t.e;
      const fits = e.kind === 'belt' ? this.cellFree(t.x, t.y) : this.canPlace(e.type, t.x, t.y, t.dir, e.id);
      if (!fits) { ok = false; break; }
      setPos(e, t.x, t.y, t.dir);
      this.occupy(e, true);
      done.push(e);
    }
    if (!ok) {
      for (const e of done) this.occupy(e, false);
      for (const o of old) { setPos(o.e, o.x, o.y, o.dir); this.occupy(o.e, true); }
      return false;
    }
    let sell = false;
    for (const e of list) if (e.kind === 'building' && BUILDINGS[e.type].category === 'sell' && !BUILDINGS[e.type].fixed) { e.road = undefined; sell = true; }
    if (sell) this.ensureRoads();
    this.changed();
    return true;
  }

  /** Bauplan um 90° im Uhrzeigersinn drehen (für die Vorschau beim Drehen einer Gruppe) */
  rotateBlueprint(bp: Blueprint): Blueprint {
    const entries = bp.entries.map((q) => {
      const [w, h] = q.belt ? [1, 1] : rotatedSize(BUILDINGS[q.type!], q.dir);
      return { ...q, dx: bp.h - q.dy - h, dy: q.dx, dir: (q.dir + 1) % 4 };
    });
    return { entries, w: bp.h, h: bp.w };
  }

  upgradePrice(id: number): number | null {
    const e = this.ents.get(id);
    if (!e) return null;
    if (e.kind === 'belt') return e.tier < BELT_TIERS.length - 1 ? BELT_TIERS[e.tier + 1].price - BELT_TIERS[e.tier].price : null;
    if (NODE_TYPES.has(e.type)) return e.level < BELT_TIERS.length ? nodeTierCost(e.level - 1) : null;
    const def = BUILDINGS[e.type];
    if (!def.upgradable || e.level >= MAX_LEVEL) return null;
    return upgradeCost(def, e.level);
  }

  upgrade(id: number): boolean {
    const e = this.ents.get(id);
    const cost = this.upgradePrice(id);
    if (!e || cost === null || this.money < cost) return false;
    this.money -= cost;
    e.invested += cost;
    this.stats.upgrades = (this.stats.upgrades ?? 0) + 1;
    if (e.kind === 'belt') e.tier++;
    else { e.level++; e.radTiles = null; }
    this.changed();
    return true;
  }

  // ---------------------------------------------------------------- Alle Förderbänder auf einmal verbessern
  /** Kosten, alle Bänder (und Band-Knoten wie Teiler/Filter) auf mindestens Stufe `to` (0-basiert) zu bringen */
  beltUpgradeAllCost(to: number): number {
    if (to < 1 || to >= BELT_TIERS.length) return 0;
    let c = 0;
    for (const e of this.ents.values()) {
      if (e.kind === 'belt') { if (e.tier < to) c += BELT_TIERS[to].price - BELT_TIERS[e.tier].price; }
      else if (NODE_TYPES.has(e.type)) for (let l = e.level; l <= to; l++) c += nodeTierCost(l - 1);
    }
    return c;
  }
  /** Anzahl der Teile, die dabei besser werden */
  beltUpgradeAllCount(to: number): number {
    let n = 0;
    for (const e of this.ents.values()) if (e.kind === 'belt' ? e.tier < to : NODE_TYPES.has(e.type) && e.level - 1 < to) n++;
    return n;
  }
  upgradeAllBelts(to: number): boolean {
    const cost = this.beltUpgradeAllCost(to);
    if (cost <= 0 || this.money < cost) return false;
    this.money -= cost;
    for (const e of this.ents.values()) {
      if (e.kind === 'belt') {
        if (e.tier < to) { e.invested += BELT_TIERS[to].price - BELT_TIERS[e.tier].price; e.tier = to; }
      } else if (NODE_TYPES.has(e.type) && e.level - 1 < to) {
        let add = 0;
        for (let l = e.level; l <= to; l++) add += nodeTierCost(l - 1);
        e.invested += add; e.level = to + 1;
      }
    }
    this.stats.upgrades = (this.stats.upgrades ?? 0) + 1;
    this.changed();
    return true;
  }

  toggle(id: number) {
    const e = this.ents.get(id);
    if (e && e.kind === 'building') { e.enabled = !e.enabled; this.structVersion++; this.standCache = null; }
  }

  setFilter(id: number, stage: number) {
    const e = this.ents.get(id);
    if (e && e.kind === 'building' && e.type === 'filter') { e.filter = 1 << stage; this.structVersion++; }
    // Lieferstation: genau eine Zutat wählen
    if (e && e.kind === 'building' && e.type === 'depot' && isIngredient(stage)) { e.filter = 1 << stage; const old = e.outBuf; e.outBuf = []; for (const it of old) { if (it.s === stage) e.outBuf.push(it); else this.toSalvage(it); } this.structVersion++; }
  }

  // Einstellungen von Teiler, Verbinder und Filter
  configNode(id: number, cfg: { outMask?: number; prio?: boolean; mask?: number }) {
    const e = this.ents.get(id);
    if (!e || e.kind !== 'building' || !NODE_TYPES.has(e.type)) return false;
    if (cfg.outMask !== undefined) e.outMask = cfg.outMask & 7;
    if (cfg.prio !== undefined) e.prio = !!cfg.prio;
    if (cfg.mask !== undefined && e.type === 'filter') e.filter = cfg.mask & 0x0fffffff;
    this.structVersion++;
    return true;
  }


  // ---------------------------------------------------------------- Kopieren & Einfügen
  copy(ids: number[]): Blueprint | null {
    const list = ids.map((id) => this.ents.get(id)).filter(Boolean) as Ent[];
    if (!list.length) return null;
    const minX = Math.min(...list.map((e) => e.x)), minY = Math.min(...list.map((e) => e.y));
    let maxX = 0, maxY = 0;
    const entries = list.map((e): BlueprintEntry => {
      const w = e.kind === 'belt' ? 1 : e.w, h = e.kind === 'belt' ? 1 : e.h;
      maxX = Math.max(maxX, e.x - minX + w);
      maxY = Math.max(maxY, e.y - minY + h);
      return e.kind === 'belt'
        ? { belt: true, dx: e.x - minX, dy: e.y - minY, dir: e.dir, tier: e.tier }
        : { belt: false, type: e.type, dx: e.x - minX, dy: e.y - minY, dir: e.dir, level: e.level, filter: e.filter, outMask: e.outMask, prio: e.prio };
    });
    return { entries, w: maxX, h: maxY };
  }

  blueprintCost(bp: Blueprint): number {
    let c = 0;
    for (const e of bp.entries) {
      if (e.belt) { c += BELT_TIERS[e.tier || 0].price; continue; }
      c += buildCost(e.type!, e.level || 1);
    }
    return c;
  }

  blueprintValid(bp: Blueprint, ox: number, oy: number): boolean {
    const used = new Set<number>();
    for (const e of bp.entries) {
      if (!e.belt && this.sellForbidden(e.type!, ox + e.dx, oy + e.dy, e.dir)) return false;
      const cells: [number, number][] = e.belt ? [[ox + e.dx, oy + e.dy]] : this.footprint(e.type!, ox + e.dx, oy + e.dy, e.dir);
      for (const [x, y] of cells) {
        if (!this.cellBuildable(x, y)) return false;
        const k = tileIndex(x, y);
        if (used.has(k)) return false;
        used.add(k);
      }
    }
    return true;
  }

  paste(bp: Blueprint, ox: number, oy: number): boolean {
    const cost = this.blueprintCost(bp);
    if (this.money < cost || !this.blueprintValid(bp, ox, oy)) return false;
    for (const e of bp.entries) {
      if (e.belt) this.placeBelt(ox + e.dx, oy + e.dy, e.dir, e.tier || 0);
      else this.place(e.type!, ox + e.dx, oy + e.dy, e.dir, { level: e.level, filter: e.filter, outMask: e.outMask, prio: e.prio });
    }
    return true;
  }

  // ================================================================ Netzwerk (Reihenfolge der Bänder)
  private rebuild() {
    this.netDirty = false;
    this.structVersion++; // Kurven ändern sich hier – Grafik danach neu aufbauen
    const belts: Belt[] = [];
    this.buildings = [];
    for (const e of this.ents.values()) {
      if (e.kind === 'belt') belts.push(e);
      else this.buildings.push(e);
    }
    // Bänder flussabwärts zuerst bearbeiten -> keine künstlichen Lücken
    const downstream = new Map<number, Belt>();
    const upstream = new Map<number, Belt[]>();
    for (const b of belts) {
      const n = this.entAt(b.x + DX[b.dir], b.y + DY[b.dir]);
      if (n && n.kind === 'belt' && n.dir !== (b.dir + 2) % 4) {
        downstream.set(b.id, n);
        if (!upstream.has(n.id)) upstream.set(n.id, []);
        upstream.get(n.id)!.push(b);
      }
    }
    const order: Belt[] = [];
    const seen = new Set<number>();
    const queue = belts.filter((b) => !downstream.has(b.id));
    for (const b of queue) seen.add(b.id);
    for (let qi = 0; qi < queue.length; qi++) {
      const b = queue[qi];
      order.push(b);
      for (const u of upstream.get(b.id) || []) {
        if (!seen.has(u.id)) { seen.add(u.id); queue.push(u); }
      }
    }
    for (const b of belts) if (!seen.has(b.id)) order.push(b); // Kreise
    this.beltOrder = order;

    // Kurven für die Darstellung
    for (const b of belts) {
      const feeds = (fx: number, fy: number, moveDir: number) => {
        const e = this.entAt(fx, fy);
        if (!e) return false;
        if (e.kind === 'belt') return e.dir === moveDir;
        if (NODE_TYPES.has(e.type)) return e.x + DX[moveDir] === b.x && e.y + DY[moveDir] === b.y;
        if (!hasOutput(e.type)) return false;
        return e.dir === moveDir && outputCells(e).some(([ox, oy]) => ox === b.x && oy === b.y);
      };
      const back = feeds(b.x - DX[b.dir], b.y - DY[b.dir], b.dir);
      b.curve = 0;
      if (!back) {
        const sides: number[] = [];
        for (const s of [(b.dir + 1) % 4, (b.dir + 3) % 4]) {
          const move = (s + 2) % 4;
          if (feeds(b.x + DX[s], b.y + DY[s], move)) sides.push((move - b.dir + 4) % 4);
        }
        if (sides.length === 1) b.curve = sides[0];
      }
    }

    // Tunnel verbinden
    const linked = new Set<number>();
    for (const b of this.buildings) {
      if (b.type !== 'tunnelIn') continue;
      b.link = 0;
      for (let d = 1; d <= TUNNEL_RANGE; d++) {
        const e = this.entAt(b.x + DX[b.dir] * d, b.y + DY[b.dir] * d);
        if (e && e.kind === 'building' && e.type === 'tunnelOut' && e.dir === b.dir && !linked.has(e.id)) {
          b.link = e.id;
          linked.add(e.id);
          break;
        }
      }
    }
    // Reihenfolge: Verkauf, Lager, Logistik, Maschinen, Sammler
    const rank: Record<string, number> = { sell: 0, export: 0, storage: 1, logistic: 2, machine: 3, collector: 4, supply: 4, power: 5 };
    this.buildings.sort((a, b) => rank[BUILDINGS[a.type].category] - rank[BUILDINGS[b.type].category] || a.id - b.id);
  }

  // ================================================================ Weitergabe von Bananen
  // Versucht, eine Banane in Feld (tx, ty) zu schieben, Bewegungsrichtung moveDir
  private pushInto(tx: number, ty: number, moveDir: number, it: Item, p0: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const id = this.tiles[tileIndex(tx, ty)];
    if (!id) return false;
    const e = this.ents.get(id)!;
    if (e.kind === 'belt') return this.beltAccept(e, it, moveDir, p0);
    return this.buildingAccept(e, it, moveDir, tx, ty);
  }

  private pushToSideSeller(b: Belt, it: Item): boolean {
    for (const s of [(b.dir + 1) % 4, (b.dir + 3) % 4]) {
      const e = this.entAt(b.x + DX[s], b.y + DY[s]);
      if (e && e.kind === 'building' && BUILDINGS[e.type].category === 'sell' && this.buildingAccept(e, it, s)) return true;
    }
    return false;
  }

  private beltAccept(b: Belt, it: Item, moveDir: number, p0: number): boolean {
    if (b.dir === (moveDir + 2) % 4) return false; // frontal
    const tier = BELT_TIERS[b.tier];
    if (b.items.length >= tier.cap) return false;
    const spacing = 1 / tier.cap;
    const rel = (moveDir - b.dir + 4) % 4;
    if (rel !== 0 && rel !== b.curve) {
      // Von der Seite: um die Mitte einfädeln – nur in eine Lücke (Hauptband hat Vorfahrt)
      let at = -1;
      for (const cand of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        let ok = true;
        for (let k = 0; k < b.items.length; k++) if (Math.abs(b.items[k].p - cand) < spacing) { ok = false; break; }
        if (ok) { at = cand; break; }
      }
      if (at < 0) return false;
      let idx = b.items.length;
      for (let k = 0; k < b.items.length; k++) if (b.items[k].p < at) { idx = k; break; }
      it.p = at;
      it.dp = 0;
      it.o = rel === 1 ? -0.45 : 0.45;
      b.items.splice(idx, 0, it);
      return true;
    }
    const last = b.items[b.items.length - 1];
    // Aus einem Gebäude: so weit vorne einsetzen, wie das Band in diesem Takt läuft –
    // so kann eine schnelle Maschine mehrere Bananen pro Takt aufs Band legen
    if (p0 < 0) p0 = Math.min(0.5, tier.speed * DT);
    let p = Math.max(0, Math.min(p0, 0.999));
    if (last) {
      if (last.p < spacing) return false;
      p = Math.min(p, last.p - spacing);
    }
    it.p = p;
    it.dp = p;
    b.items.push(it);
    return true;
  }

  // Rezept-Maschinen: Welche Zeile der Rückwand wird betreten? (Hauptzeile = Port A, die anderen = Trichter B)
  private inputRow(b: Building, tx: number, ty: number): number {
    const def = BUILDINGS[b.type];
    for (let ly = 0; ly < def.h; ly++) {
      const [cx, cy] = localToWorld(b.x, b.y, b.dir, def.w, def.h, 0, ly);
      if (cx === tx && cy === ty) return ly;
    }
    return -1;
  }

  private recipeAccept(b: Building, def: BuildingDef, it: Item, moveDir: number, tx: number, ty: number): boolean {
    if (moveDir !== b.dir) return false;
    const row = this.inputRow(b, tx, ty);
    if (row < 0) return false;
    const rs = RECIPES_BY[b.type];
    let n = 0;
    if (row === Math.floor(def.h / 2)) {
      // Port A (Hauptband): nur Bananenware, die in einem Rezept vorkommt
      if (isIngredient(it.s) || !rs.some((r) => r.banana === it.s)) return false;
      for (const x of b.inBuf) if (!isIngredient(x.s)) n++;
      if (n >= bufferCap(this.speedOf(def, b.level))) return false;
    } else {
      // Port B (Seitentrichter): nur die Zutaten dieser Maschine, je Sorte höchstens ING_BUFFER
      if (!rs.some((r) => r.ing === it.s)) return false;
      for (const x of b.inBuf) if (x.s === it.s) n++;
      if (n >= ING_BUFFER) return false;
    }
    b.inBuf.push(it);
    return true;
  }

  // Erstes mögliches Paar aus Banane + Zutat im Eingangspuffer (in Ankunftsreihenfolge)
  private recipePair(b: Building): { i: number; j: number; out: number } | null {
    const rs = RECIPES_BY[b.type];
    for (let i = 0; i < b.inBuf.length; i++) {
      const it = b.inBuf[i];
      if (isIngredient(it.s)) continue;
      for (const r of rs) {
        if (r.banana !== it.s) continue;
        for (let j = 0; j < b.inBuf.length; j++) if (b.inBuf[j].s === r.ing) return { i, j, out: r.out };
      }
    }
    return null;
  }

  /** Was fehlt einer Rezept-Maschine? (für die Anzeige) */
  recipeNeeds(b: Building): { banana: boolean; ing: number[] } {
    const rs = RECIPES_BY[b.type] ?? [];
    const haveBanana = new Set<number>(), haveIng = new Set<number>();
    for (const it of b.inBuf) (isIngredient(it.s) ? haveIng : haveBanana).add(it.s);
    if (this.recipePair(b)) return { banana: false, ing: [] };
    const want = new Set<number>();
    for (const r of rs) if (haveBanana.has(r.banana)) want.add(r.ing);
    return { banana: haveBanana.size === 0, ing: [...want] };
  }

  // Flughafen: nimmt nur hochwertige Bananenware (keine Zutaten, keinen Reaktor-Brennstoff)
  airportTakes(it: Item): boolean {
    return !isIngredient(it.s) && !STAGES[it.s].fuel && STAGES[it.s].value >= AIRPORT.minValue;
  }

  private buildingAccept(b: Building, it: Item, moveDir: number, tx = -1, ty = -1): boolean {
    const def = BUILDINGS[b.type];
    switch (def.category) {
      case 'export': {
        if (!b.enabled || !this.airportTakes(it) || b.inBuf.length >= AIRPORT.terminalCap) return false;
        b.inBuf.push(it);
        return true;
      }
      case 'power': {
        // Fusionsreaktor: nimmt nur Fusions-Kerne an (von jeder Seite)
        if (b.type === 'biogen') { if (it.s !== 0 || b.inBuf.length >= 20) return false; b.inBuf.push(it); return true; }
        if (b.type !== 'fusion' || !STAGES[it.s].fuel || b.inBuf.length >= FUSION.hopper) return false;
        b.inBuf.push(it);
        return true;
      }
      case 'sell': {
        if (isIngredient(it.s) || (STAGES[it.s].fuel && b.type !== 'port')) return false; // Zutaten nie; Fusions-Kerne nur am Raumhafen
        if (b.bucket < 1 || !b.enabled) return false;
        b.bucket -= 1;
        this.sellFactoryItem(it, b);
        b.processed++;
        b.lastWork = this.stats.time;
        this.events.push({ t: 'sell', id: b.id, value: stageValue(it) });
        return true;
      }
      case 'machine': {
        if (def.recipes) return this.recipeAccept(b, def, it, moveDir, tx, ty);
        // Bananen-Fusionsreaktor: nimmt auch Fusions-Kerne aus dem Plasmawerk (Vorrat im Kern-Lager)
        if (b.type === 'reactor' && STAGES[it.s].fuel) {
          if (moveDir !== b.dir || this.inputRow(b, tx, ty) !== Math.floor(def.h / 2) || b.transit.length >= FUSION.hopper * 2) return false;
          b.transit.push({ it, t: 0 });
          return true;
        }
        if (moveDir !== b.dir || !inputRows(b.type).includes(this.inputRow(b, tx, ty))) return false; // nur durch die Eingangstore (Werke: drei)
        if (def.only ? it.s !== def.inStage : it.s < def.inStage! || it.s >= (def.outStage ?? def.inStage! + 1)) return false;
        if (b.inBuf.length >= bufferCap(this.speedOf(def, b.level))) return false;
        b.inBuf.push(it);
        return true;
      }
      case 'storage': {
        if (moveDir !== b.dir || this.inputRow(b, tx, ty) !== Math.floor(def.h / 2) || b.inBuf.length >= (def.capacity || 0)) return false; // nur durchs Eingangstor
        b.inBuf.push(it);
        return true;
      }
      case 'logistic': {
        if (b.type === 'tunnelOut') return false;
        if (b.type !== 'crossing' && b.type !== 'merger' && moveDir !== b.dir) return false;
        if (b.type === 'tunnelIn') {
          if (!b.link || b.transit.length >= 6 * TUNNEL_RANGE) return false;
          const out = this.ents.get(b.link) as Building;
          const dist = Math.abs(out.x - b.x) + Math.abs(out.y - b.y);
          b.transit.push({ it, t: dist / 8 });
          return true;
        }
        if (NODE_TYPES.has(b.type)) {
          if (!this.nodeAccepts(b, moveDir)) return false;
          const lane = b.lanes[(moveDir + 2) % 4];
          const tier = BELT_TIERS[this.nodeTier(b)];
          const spacing = 2 / tier.cap;
          if (lane.length >= tier.cap * 2) return false;
          const last = lane[lane.length - 1];
          let p = 0;
          // mehrere pro Takt möglich: dicht hintereinander einreihen (auch kurz vor dem Rand) – sonst max. 1 Banane je Takt
          if (last) { p = Math.min(0, last.p - spacing); if (p < -1) return false; }
          it.p = p;
          it.dp = 0;
          it.o = 0;
          lane.push(it);
          return true;
        }
        if (b.outBuf.length >= LOGISTIC_CAP) return false;
        b.outBuf.push(it);
        return true;
      }
      default:
        return false;
    }
  }

  /** Hängt an einem Ausgang des Gebäudes etwas (Band, Knoten oder Gebäude)? */
  private hasOutLink(b: Building): boolean {
    for (const [ox, oy] of outputCells(b)) { const e = this.entAt(ox, oy); if (e && e !== b) return true; }
    return false;
  }

  private pushOut(b: Building, max = Infinity): number {
    if (!b.outBuf.length) return 0;
    const outs = outputCells(b);
    let n = 0;
    if (outs.length === 1) {
      const [ox, oy] = outs[0];
      while (b.outBuf.length && n < max) {
        if (!this.pushInto(ox, oy, b.dir, b.outBuf[0], -1)) break; // -1 = aus einem Gebäude
        b.outBuf.shift();
        n++;
      }
      return n;
    }
    // Mehrere Ausgänge: reihum verteilen (Startpunkt hängt nur vom Takt ab → deterministisch)
    let k = this.tick % outs.length, miss = 0;
    while (b.outBuf.length && n < max && miss < outs.length) {
      const [ox, oy] = outs[k];
      k = (k + 1) % outs.length;
      if (!this.pushInto(ox, oy, b.dir, b.outBuf[0], -1)) { miss++; continue; }
      b.outBuf.shift();
      n++; miss = 0;
    }
    return n;
  }

  // ================================================================ Ein Simulationstakt
  step() {
    if (this.netDirty) this.rebuild();
    this.tick++;
    if (this.tick % 20 === 1) this.recalcPower();
    if (this.tick % 20 === 2 && !this.stats.treeDone && this.stats.skillGate && this.skillTreeComplete) this.stats.treeDone = this.playerLevel; // ab jetzt weniger Punkte
    this.stats.time += DT;
    const sec = Math.floor(this.stats.time);
    if (sec !== this.winSec) {
      // Neue Sekunde: Raten-Fenster weiterschieben
      for (let s = this.winSec + 1; s <= sec && s <= this.winSec + WINDOW; s++) {
        this.winRevenue[s % WINDOW] = 0;
        this.winSold[s % WINDOW] = 0;
        this.winGrab[s % WINDOW] = 0;
      }
      this.winSec = sec;
      const r = this.rates();
      this.stats.maxSoldRate = Math.max(this.stats.maxSoldRate, r.sold);
      this.stats.maxGrabRate = Math.max(this.stats.maxGrabRate, r.grab);
      this.stats.maxIncomeRate = Math.max(this.stats.maxIncomeRate, r.income);
      this.checkGoals();
      this.checkPlan();
      this.checkScenario();
    }

    // Verkaufsstationen & Lager bekommen ihr Kontingent für diesen Takt
    for (const b of this.buildings) {
      const def = BUILDINGS[b.type];
      if (def.category === 'sell' || def.category === 'storage') {
        const per = (def.rate || 0) * DT;
        b.bucket = Math.min(b.bucket + per, per + 1);
      }
    }
    for (const belt of this.beltOrder) this.moveBelt(belt);
    for (const b of this.buildings) this.tickBuilding(b);
    this.tickPowerSale();
    this.tickTrucks();
    this.tickContract();
    this.tickManual();
    this.tickDrones();
    this.tickManager();
    this.tickBuilder();

    // Selbstheilung: Spielstände, die früher durch das Finale beendet wurden, laufen weiter
    if (this.finished && this.stats.sold < this.total) this.finished = false;
    if (!this.finished && this.stats.sold === this.total) {
      this.finished = true;
      this.stats.finishedAt = this.stats.time;
    }
  }

  private moveBelt(b: Belt) {
    const items = b.items;
    if (!items.length) return;
    const tier = BELT_TIERS[b.tier];
    const dv = tier.speed * DT;
    const spacing = 1 / tier.cap;
    // 1) Bananen, die das Ende erreichen, weitergeben
    // Endet das Band ins Leere, liefert es an eine Verkaufsstation daneben (Band läuft an der Base vorbei)
    const fx = b.x + DX[b.dir], fy = b.y + DY[b.dir];
    const deadEnd = inBounds(fx, fy) && !this.tiles[tileIndex(fx, fy)];
    let k = 0;
    while (k < items.length) {
      const it = items[k];
      const np = it.p + dv;
      if (np < 1) break;
      if (!this.pushInto(fx, fy, b.dir, it, np - 1) && !(deadEnd && this.pushToSideSeller(b, it))) break;
      k++;
    }
    if (k) items.splice(0, k);
    // 2) Restliche Bananen nachrücken (mit Mindestabstand)
    let limit = 1;
    for (const it of items) {
      const old = it.p;
      let np = Math.min(old + dv, limit);
      if (np < old) np = old;
      it.dp = np - old;
      it.p = np;
      if (it.o) it.o = it.o > 0 ? Math.max(0, it.o - dv * 3) : Math.min(0, it.o + dv * 3);
      limit = np - spacing;
    }
  }

  private tickBuilding(b: Building) {
    const def = BUILDINGS[b.type];
    const t = this.stats.time;
    let worked = false;
    let active = false; // hatte Arbeit (für die Auslastung)
    switch (def.category) {
      case 'collector': {
        if (!b.enabled) { b.status = 'off'; break; }
        if (this.power.factor <= 0) { b.status = 'nopower'; break; }
        const speed = this.speedOf(def, b.level);
        const cap = bufferCap(speed);
        if (!b.radTiles) this.computeRadius(b);
        let empty = false;
        active = b.outBuf.length < cap;
        if (b.outBuf.length < cap) {
          b.progress = Math.min(b.progress + speed * DT, cap);
          while (b.progress >= 1 && b.outBuf.length < cap) {
            const tile = this.nextCollectorTile(b);
            if (tile < 0) { empty = true; b.progress = 0; break; }
            this.takeFromTile(tile);
            this.inFactory++;
            b.outBuf.push(makeItem(0, 1));
            b.progress -= 1;
            b.processed++;
            b.target = tile;
            worked = true;
            if (this.events.length < 400) this.events.push({ t: 'grab', tile, id: b.id });
          }
        }
        this.pushOut(b);
        if (b.outBuf.length >= cap) b.status = 'blocked';
        else if (empty || this.nextCollectorTile(b) < 0) { b.status = 'idle'; active = false; }
        else b.status = 'working';
        break;
      }
      case 'machine': {
        if (b.type === 'reactor') this.reactorBurn(b);
        if (b.enabled && this.power.factor <= 0) { b.status = 'nopower'; break; }
        const speed = this.speedOf(def, b.level);
        const cap = bufferCap(speed);
        if (def.recipes) {
          // Banane (Port A) + genau eine Zutat (Port B) → neues Bananen-Produkt
          let pair = this.recipePair(b);
          active = b.enabled && !!pair && b.outBuf.length < cap;
          if (active) {
            b.progress += speed * DT;
            const q = qualityMult(b.level);
            while (b.progress >= 1 && b.outBuf.length < cap && (pair = this.recipePair(b))) {
              const it = b.inBuf[pair.i];
              const hi = Math.max(pair.i, pair.j), lo = Math.min(pair.i, pair.j);
              b.inBuf.splice(hi, 1);
              b.inBuf.splice(lo, 1);       // die Zutat ist verbraucht, die Banane wird zum neuen Produkt
              it.s = pair.out;
              if (pair.out >= PROD_BASE && pair.out > (this.stats.bestProd ?? 0)) this.stats.bestProd = pair.out;
              it.q *= q;
              b.outBuf.push(it);
              b.progress -= 1;
              b.processed++;
              worked = true;
            }
          }
          if (!this.recipePair(b)) b.progress = Math.min(b.progress, 0.999);
          this.pushOut(b);
          if (!b.enabled) b.status = 'off';
          else if (b.outBuf.length >= cap) b.status = 'blocked';
          else if (worked || active) b.status = 'working';
          else b.status = 'idle';
          break;
        }
        active = b.enabled && b.inBuf.length > 0 && b.outBuf.length < cap;
        if (active) {
          b.progress += speed * DT;
          const q = qualityMult(b.level);
          const out = def.outStage ?? def.inStage! + 1;
          while (b.progress >= 1 && b.inBuf.length && b.outBuf.length < cap) {
            const it = b.inBuf.shift()!;
            // Werke überspringen mehrere Schritte – der Qualitätsbonus gilt für jeden übersprungenen Schritt
            const jump = def.only ? 1 : out - it.s;
            it.s = out;
            it.q *= ipow(q, jump);
            // Bananen-Fusionsreaktor: Ware geht über den Ausgang weiter (z. B. zum Raumhafen); ohne Anschluss verkauft er sofort
            if (b.type === 'reactor' && !this.hasOutLink(b)) { this.sellFactoryItem(it); b.lastWork = this.stats.time; }
            else b.outBuf.push(it);
            b.progress -= 1;
            b.processed++;
            worked = true;
          }
          if (!b.inBuf.length) b.progress = Math.min(b.progress, 0.999);
        }
        this.pushOut(b);
        if (!b.enabled) b.status = 'off';
        else if (b.outBuf.length >= cap) b.status = 'blocked';
        else if (b.inBuf.length || worked) b.status = 'working';
        else b.status = 'idle';
        break;
      }
      case 'sell':
        b.status = !b.enabled ? 'off' : t - b.lastWork < 1 ? 'working' : 'idle';
        worked = t - b.lastWork < DT * 1.5;
        break;
      case 'storage': {
        if (b.enabled) {
          // Inhalt in Reihenfolge ausgeben (Kontingent pro Takt)
          const [ox, oy] = outputCell(b);
          while (b.inBuf.length && b.bucket >= 1) {
            if (!this.pushInto(ox, oy, b.dir, b.inBuf[0], 0)) break;
            b.inBuf.shift();
            b.bucket -= 1;
            worked = true;
          }
        }
        const cap = def.capacity || 0;
        b.status = !b.enabled ? 'off' : b.inBuf.length >= cap ? 'blocked' : b.inBuf.length ? 'working' : 'idle';
        break;
      }
      case 'power': {
        if (b.type === 'biogen') {
          if (b.enabled) {
            if (b.progress > 0) b.progress = Math.max(0, b.progress - DT);
            if (b.progress <= 0 && b.inBuf.length) {
              b.inBuf.shift(); this.inFactory--; this.registerSale(0); b.progress = 4; // Banane verbrannt (Bilanz bleibt exakt)
            }
            b.status = b.progress > 0 ? 'working' : 'blocked';
          } else b.status = 'off';
          worked = b.progress > 0;
          break;
        }
        if (b.type === 'fusion') {
          // Ein Kern brennt FUSION.coreSecs lang (progress = Restzeit). Ist er verbraucht, kommt der nächste aus dem Trichter.
          if (b.enabled) {
            if (b.progress > 0) b.progress = Math.max(0, b.progress - DT);
            if (b.progress <= 0 && b.inBuf.length) {
              b.inBuf.shift();
              this.inFactory--;
              this.stats.fuelBurned = (this.stats.fuelBurned ?? 0) + 1;
              this.registerSale(0); // der Kern zählt als verbrauchte Banane (Bananen-Bilanz bleibt exakt)
              b.progress = FUSION.coreSecs;
            }
            if (b.progress <= 0 && b.status === 'working') this.events.push({ t: 'fusionOut', id: b.id });
            b.status = b.progress > 0 ? 'working' : 'blocked'; // blocked = Kern fehlt, Reaktor ist heruntergefahren
          } else b.status = 'off';
          worked = b.progress > 0;
          break;
        }
        b.status = b.enabled ? 'working' : 'off';
        worked = b.enabled;
        break;
      }
      case 'supply': {
        // Zutaten-Lieferstation: bestellt die gewählte Zutat im Shop (Bezahlung pro Stück) und legt sie aufs Band
        if (!b.enabled) { b.status = 'off'; break; }
        const ing = this.depotIng(b);
        const idef = INGREDIENTS[ing - ING_BASE];
        if (!this.ingUnlocked(ing)) { b.status = 'idle'; break; }
        b.bucket = Math.min(b.bucket + (def.rate || 0) * DT, (def.rate || 0) * DT + 1);
        while (b.bucket >= 1 && b.outBuf.length < DEPOT_BUF && this.money >= idef.price) {
          this.money -= idef.price;
          this.stats.ingSpent = (this.stats.ingSpent ?? 0) + idef.price;
          b.outBuf.push(makeItem(ing, 1));
          b.bucket -= 1;
          b.processed++;
          worked = true;
        }
        this.pushOut(b);
        b.status = b.outBuf.length >= DEPOT_BUF ? 'blocked' : worked || b.outBuf.length ? 'working' : 'idle';
        break;
      }
      case 'export': {
        // Flughafen: Fracht sammelt sich im Terminal; ist die Maschine voll (oder wartet sie lange genug), startet sie
        const a = b.air!;
        if (!b.enabled) { b.status = 'off'; break; }
        if (a.phase === 0) {
          a.wait = b.inBuf.length ? a.wait + DT : 0;
          if (b.inBuf.length >= AIRPORT.capacity || (a.wait >= AIRPORT.maxWait && b.inBuf.length >= AIRPORT.minLoad)) { this.airDepart(b); a.phase = 1; a.t = 0; a.wait = 0; }
        } else {
          a.t += DT;
          const dur = a.phase === 1 ? AIRPORT.takeoff : a.phase === 2 ? AIRPORT.away : AIRPORT.landing;
          if (a.t >= dur) { a.t = 0; a.phase = a.phase === 3 ? 0 : a.phase + 1; }
        }
        worked = a.phase !== 0;
        b.status = b.inBuf.length >= AIRPORT.terminalCap ? 'blocked' : a.phase !== 0 || b.inBuf.length ? 'working' : 'idle';
        break;
      }
      case 'logistic': {
        if (!b.enabled) { b.status = 'off'; break; }
        if (b.type === 'tunnelIn') {
          const out = b.link ? (this.ents.get(b.link) as Building | undefined) : undefined;
          for (const tr of b.transit) tr.t -= DT;
          while (out && b.transit.length && b.transit[0].t <= 0 && out.outBuf.length < LOGISTIC_CAP) {
            out.outBuf.push(b.transit.shift()!.it);
            worked = true;
          }
          b.status = !b.link ? 'blocked' : b.transit.length >= 6 * TUNNEL_RANGE ? 'blocked' : b.transit.length ? 'working' : 'idle';
          break;
        }
        if (NODE_TYPES.has(b.type)) {
          const r = this.tickNode(b);
          worked = r.moved;
          active = r.moved;
          b.status = r.stuck ? 'blocked' : r.items ? 'working' : 'idle';
          break;
        }
        const n0 = b.outBuf.length;
        this.pushOut(b);
        worked = b.outBuf.length !== n0;
        b.status = b.outBuf.length >= LOGISTIC_CAP ? 'blocked' : b.outBuf.length || worked ? 'working' : 'idle';
        break;
      }
    }
    if (worked) b.lastWork = t;
    b.busy += ((active || worked ? 1 : 0) - b.busy) * 0.03;
  }

  /** Bananen-Fusionsreaktor: verwertet Fusions-Kerne sofort – zahlt ihren Wert aus und hält die Fusion am Laufen (Strom, +Erlös, +Tempo) */
  private reactorBurn(b: Building) {
    if (!b.enabled) return;
    if (b.pend > 0) b.pend = Math.max(0, b.pend - DT);
    const market = this.marketOn ? marketMult(this.tick) : 1;
    const link = this.hasOutLink(b);
    while (b.transit.length) {
      if (link && b.outBuf.length >= 40) break; // Ausgang staut: Kerne warten im Lager
      const it = b.transit.shift()!.it;
      this.stats.fuelBurned = (this.stats.fuelBurned ?? 0) + 1;
      if (link) b.outBuf.push(it); // gezündeter Kern geht hinten raus (zum Raumhafen)
      else { this.inFactory--; this.stats.factorySold++; this.registerSale(stageValue(it) * market); }
      b.pend = FUSION.coreSecs; // Fusion brennt nach dem letzten Kern noch so lange weiter
      b.lastWork = this.stats.time;
    }
  }

  // ---------------------------------------------------------------- Zutaten & Shop
  depotIng(b: Building): number {
    for (let s = ING_BASE; s < ING_BASE + INGREDIENTS.length; s++) if ((b.filter >> s) & 1) return s;
    return ING_BASE;
  }
  ingUnlocked(stage: number): boolean {
    const i = stage - ING_BASE;
    return i >= 0 && i < INGREDIENTS.length && (INGREDIENTS[i].unlock === 0 || !!((this.stats.ingMask ?? 0) & (1 << i)));
  }
  unlockIng(stage: number): boolean {
    const i = stage - ING_BASE;
    if (i < 0 || i >= INGREDIENTS.length || this.ingUnlocked(stage) || this.money < INGREDIENTS[i].unlock) return false;
    this.money -= INGREDIENTS[i].unlock;
    this.stats.ingMask = (this.stats.ingMask ?? 0) | (1 << i);
    this.structVersion++;
    return true;
  }

  // Abflug: Fracht wird abgerechnet (Basispreis × Luftfracht-Aufschlag × Kombo- und Volllast-Bonus)
  private airDepart(b: Building) {
    const a = b.air!;
    const cargo = b.inBuf.splice(0, Math.min(AIRPORT.capacity, b.inBuf.length));
    const types = new Set<number>();
    for (const it of cargo) types.add(it.s);
    const extra = Math.min(AIRPORT.comboMaxTypes, types.size - 1);
    const full = cargo.length >= AIRPORT.capacity ? AIRPORT.fullLoad : 0;
    const mult = AIRPORT.priceMult * (1 + extra * AIRPORT.comboPerType + full);
    const market = this.marketOn ? marketMult(this.tick) : 1;
    const before = this.money;
    for (const it of cargo) {
      if (it.s >= PROD_BASE && it.s > (this.stats.bestProd ?? 0)) this.stats.bestProd = it.s;
      this.inFactory--;
      this.stats.factorySold++;
      this.stats.autoProcessedSold++;
      this.registerSale(stageValue(it) * market * mult);
    }
    const value = this.money - before;
    a.n = cargo.length; a.value = value; a.bonus = value * (1 - 1 / mult); a.types = types.size;
    this.stats.airFlights = (this.stats.airFlights ?? 0) + 1;
    this.stats.airRevenue = (this.stats.airRevenue ?? 0) + value;
    b.processed += cargo.length;
    b.lastWork = this.stats.time;
    this.events.push({ t: 'flight', id: b.id, value, n: cargo.length, bonus: a.bonus });
  }

  // ---------------------------------------------------------------- Knoten (Teiler, Verbinder, Filter, Kreuzung)
  // Ein Knoten ist eine kleine Kreuzung aus Halb-Bändern: Einfahrt (Rand -> Mitte) und Ausfahrt (Mitte -> Rand).
  nodeAccepts(b: Building, moveDir: number): boolean {
    if (b.type === 'crossing') return true;
    if (b.type === 'merger') return moveDir !== (b.dir + 2) % 4;
    return moveDir === b.dir;
  }

  // Kann in Richtung d etwas abgegeben werden? (Ziel vorhanden und nicht frontal)
  private nodeTarget(b: Building, d: number): boolean {
    const e = this.entAt(b.x + DX[d], b.y + DY[d]);
    if (!e) return false;
    if (e.kind === 'belt') return e.dir !== (d + 2) % 4;
    return true;
  }

  private laneFree(b: Building, d: number, spacing: number): boolean {
    const lane = b.lanes[4 + d];
    const last = lane[lane.length - 1];
    return lane.length < Math.max(2, Math.ceil(2 / spacing)) && (!last || last.p - spacing >= -1);
  }

  // Wohin fährt eine Banane, die von Seite `side` die Mitte erreicht?
  private nodeExit(b: Building, it: Item, side: number, spacing: number): number {
    const free = (d: number) => this.nodeTarget(b, d) && this.laneFree(b, d, spacing);
    if (b.type === 'crossing') { const d = (side + 2) % 4; return free(d) ? d : -1; }
    if (b.type === 'merger') return free(b.dir) ? b.dir : -1;
    const outs = [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4]; // vorne, rechts, links
    let allowed = outs.filter((_, i) => b.outMask & (1 << i));
    if (b.type === 'filter') {
      const match = (b.filter >> it.s) & 1;
      allowed = match ? allowed.filter((d) => d === b.dir) : allowed.filter((d) => d !== b.dir);
    }
    allowed = allowed.filter((d) => this.nodeTarget(b, d));
    if (!allowed.length) return -1;
    if (b.prio) {
      // Vorfahrt: der erste freie Ausgang in fester Reihenfolge
      for (const d of allowed) if (this.laneFree(b, d, spacing)) return d;
      return -1;
    }
    // Gleichmäßig: reihum – ist ein Ausgang voll, bekommt der nächste die Banane
    for (let k = 0; k < allowed.length; k++) {
      const d = allowed[(b.rr + k) % allowed.length];
      if (this.laneFree(b, d, spacing)) { b.rr = (b.rr + k + 1) % allowed.length; return d; }
    }
    return -1;
  }

  /** Stufe eines Knotens: mindestens so gut wie das beste angeschlossene Band (sonst wird er zum Flaschenhals) */
  private nodeTier(b: Building): number {
    let t = b.level - 1;
    for (let d = 0; d < 4; d++) { const e = this.entAt(b.x + DX[d], b.y + DY[d]); if (e && e.kind === 'belt' && e.tier > t) t = e.tier; }
    return t;
  }

  private tickNode(b: Building): { moved: boolean; stuck: boolean; items: number } {
    const tier = BELT_TIERS[this.nodeTier(b)];
    const dv = tier.speed * DT * 2 * NODE_BOOST; // Halb-Band = halbe Feldlänge; Knoten laufen schneller als Bänder
    const spacing = 2 / tier.cap;
    let moved = false, stuck = false;
    // 1) Ausfahrten: vorne raus ins nächste Feld
    for (let d = 0; d < 4; d++) {
      const lane = b.lanes[4 + d];
      let k = 0;
      while (k < lane.length && lane[k].p + dv >= 1) {
        if (!b.enabled || !this.pushInto(b.x + DX[d], b.y + DY[d], d, lane[k], (lane[k].p + dv - 1) / 2)) break;
        k++;
        moved = true;
      }
      if (k) lane.splice(0, k);
      let limit = 1;
      for (const it of lane) {
        const old = it.p;
        const np = Math.max(old, Math.min(old + (b.enabled ? dv : 0), limit));
        it.dp = (np - old) / 2;
        it.p = np;
        limit = np - spacing;
      }
      if (lane.length && lane[0].p >= 1) stuck = true;
    }
    // 2) Mitte: Einfahrten an Ausfahrten übergeben (Verbinder: fair reihum, mit Vorfahrt: hinten zuerst)
    if (b.enabled) {
      const back = (b.dir + 2) % 4;
      const order = b.prio && b.type === 'merger'
        ? [back, (b.dir + 3) % 4, (b.dir + 1) % 4]
        : [0, 1, 2, 3].map((k) => (b.rr2 + k) % 4);
      let guard = 0;
      let progress = true;
      // Die Schlange rückt beim Übergeben nach: je Takt so viele Bananen, wie in dv hineinpassen (nicht nur eine)
      const slid = [0, 0, 0, 0];
      while (progress && guard++ < 64) {
        progress = false;
        for (const side of order) {
          const lane = b.lanes[side];
          if (!lane.length || lane[0].p + slid[side] < 1 || slid[side] > dv) continue;
          const d = this.nodeExit(b, lane[0], side, spacing);
          if (d < 0) { stuck = true; continue; }
          const it = lane.shift()!;
          const out = b.lanes[4 + d], lastOut = out[out.length - 1];
          it.p = lastOut ? Math.min(0, lastOut.p - spacing) : 0;
          it.dp = 0;
          out.push(it);
          if (lane.length) slid[side] = Math.max(slid[side], 1 - lane[0].p);
          moved = true;
          progress = true;
          if (!b.prio || b.type !== 'merger') b.rr2 = (side + 1) % 4;
          if (b.type === 'merger' && b.prio) break; // nach jeder Übergabe wieder hinten beginnen
        }
      }
    }
    // 3) Einfahrten nachrücken (bis zur Mitte)
    let items = 0;
    for (let side = 0; side < 8; side++) {
      const lane = b.lanes[side];
      items += lane.length;
      if (side >= 4) continue;
      let limit = 1;
      for (const it of lane) {
        const old = it.p;
        const np = Math.max(old, Math.min(old + (b.enabled ? dv : 0), limit));
        it.dp = (np - old) / 2;
        it.p = np;
        limit = np - spacing;
      }
    }
    return { moved, stuck: stuck && !moved, items };
  }

  // ---------------------------------------------------------------- Arbeitsradius der Sammler
  collectorCenter(b: Building): [number, number] { return [b.x + b.w / 2, b.y + b.h / 2]; }

  computeRadius(b: Building) {
    const def = BUILDINGS[b.type];
    const r = collectorRadius(def, b.level);
    const [cx, cy] = this.collectorCenter(b);
    const list: [number, number][] = [];
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        if (!inBounds(x, y)) continue;
        const ex = x + 0.5 - cx, ey = y + 0.5 - cy;
        const d2 = ex * ex + ey * ey; // exakt (halbe Felder), daher überall gleich
        const i = tileIndex(x, y);
        if (d2 <= r * r && this.pile[i]) list.push([d2, i]);
      }
    }
    list.sort((a, b2) => a[0] - b2[0] || a[1] - b2[1]);
    b.radTiles = list.map((e) => e[1]);
    b.radIdx = 0;
  }

  private nextCollectorTile(b: Building): number {
    const list = b.radTiles!;
    while (b.radIdx < list.length && !this.pile[list[b.radIdx]]) b.radIdx++;
    return b.radIdx < list.length ? list[b.radIdx] : -1;
  }

  bananasInRadius(b: Building): number {
    if (!b.radTiles) this.computeRadius(b);
    let n = 0;
    for (let i = b.radIdx; i < b.radTiles!.length; i++) n += this.pile[b.radTiles![i]];
    return n;
  }

  // ================================================================ Auswertung
  rates() {
    let rev = 0, sold = 0, grab = 0;
    const n = Math.min(WINDOW - 1, Math.max(1, this.winSec));
    for (let k = 1; k <= n; k++) {
      const s = (this.winSec - k + WINDOW * 10) % WINDOW;
      rev += this.winRevenue[s];
      sold += this.winSold[s];
      grab += this.winGrab[s];
    }
    return { income: rev / n, sold: sold / n, grab: grab / n };
  }

  // Zählt alle Bananen wirklich nach (für Tests & Anzeige)
  audit() {
    let pile = 0;
    for (let i = 0; i < this.pile.length; i++) pile += this.pile[i];
    let factory = this.salvage.length;
    for (const e of this.ents.values()) for (const it of this.collectItems(e)) if (!isIngredient(it.s)) factory++;
    let manual = 0;
    for (const m of Object.values(this.manuals)) manual += m.slots.length;
    for (const d of this.drones) manual += d.load;
    return { pile, factory, manual, sold: this.stats.sold, total: pile + factory + manual + this.stats.sold };
  }

  factoryByStage(): number[] {
    const out = new Array(STAGES.length).fill(0);
    for (const e of this.ents.values()) for (const it of this.collectItems(e)) out[it.s]++;
    for (const it of this.salvage) out[it.s]++;
    return out;
  }

  phase(): number {
    if (this.finished) return 5;
    let collectors = 0, machines = 0, count = 0;
    for (const e of this.ents.values()) {
      if (e.kind !== 'building') continue;
      count++;
      const c = BUILDINGS[e.type].category;
      if (c === 'collector') collectors++;
      if (c === 'machine') machines++;
    }
    const mined = 1 - this.pileRemaining / this.total;
    if (count >= 80 || mined > 0.6) return 4;
    if (collectors >= 6 || mined > 0.15) return 3;
    if (machines >= 2 && collectors >= 2) return 2;
    if (collectors >= 1) return 1;
    return 0;
  }

  // Aufgaben prüfen und belohnen (einmal pro Sekunde)
  goalEvents: number[] = [];
  goalValue(metric: GoalMetric): number {
    const st = this.stats;
    switch (metric) {
      case 'sold': return st.sold;
      case 'peeled': return st.manualPeeledSold;
      case 'factorySold': return st.factorySold;
      case 'bestStage': return st.bestStage ?? 0;
      case 'bestProd': return st.bestProd ?? 0;
      case 'handUp': return this.handUpgrades();
      case 'powerRev': return st.powerRevenue ?? 0;
      case 'revenue': return st.revenue;
      case 'income': return st.maxIncomeRate;
      case 'mined': return this.total - this.pileRemaining;
      case 'upgrades': return st.upgrades ?? 0;
      case 'drones': return this.drones.length;
      case 'ingSpent': return st.ingSpent ?? 0;
      case 'flights': return st.airFlights ?? 0;
      case 'fuel': return st.fuelBurned ?? 0;
      default: {
        let n = 0;
        for (const e of this.ents.values()) {
          if (metric === 'belts') { if (e.kind === 'belt') n++; continue; }
          if (e.kind !== 'building') continue;
          const c = BUILDINGS[e.type].category;
          if (metric === 'accu') { if (c === 'accu') n++; continue; }
          if (metric === 'ports') { if (e.type === 'port') n++; continue; }
          if (metric === 'buildings' ? !BUILDINGS[e.type].fixed : metric === 'collectors' ? c === 'collector' : metric === 'machines' ? c === 'machine' : c === 'logistic') n++;
        }
        return n;
      }
    }
  }
  // Stufenplan: sind alle Ziele einer Stufe erfüllt, gibt es die Belohnung; die letzte Stufe löst das Finale aus
  planEvents: number[] = [];
  planGoalsDone(i: number): number { return PLAN[i].goals.filter((g) => this.goalValue(g.metric) >= g.target).length; }
  planDone(i: number): boolean { return ((this.stats.plan ?? 0) & (1 << i)) !== 0; }
  /** aktuelle Stufe (0-basiert); PLAN.length = alles geschafft */
  planStage(): number { for (let i = 0; i < PLAN.length; i++) if (!this.planDone(i)) return i; return PLAN.length; }
  private checkPlan() {
    let mask = this.stats.plan ?? 0;
    for (let i = 0; i < PLAN.length; i++) {
      if (mask & (1 << i)) continue;
      if (this.planGoalsDone(i) < PLAN[i].goals.length) break; // Stufen werden der Reihe nach geschafft
      mask |= 1 << i;
      this.money += PLAN[i].reward;
      this.planEvents.push(i);
    }
    this.stats.plan = mask;
    // Finale geschafft: wird gefeiert, aber das Spiel geht normal weiter (zu Ende ist es erst, wenn der Berg leer ist)
    if (!this.stats.finale && mask === (1 << PLAN.length) - 1) this.stats.finale = true;
  }
  private checkGoals() {
    let mask = this.stats.goals ?? 0;
    for (let i = 0; i < GOALS.length; i++) {
      if (mask & (1 << i)) continue;
      const g = GOALS[i];
      if (this.goalValue(g.metric) < g.target) continue;
      mask |= 1 << i;
      this.money += g.reward;
      this.goalEvents.push(i);
    }
    this.stats.goals = mask;
  }

  buildingList(): Building[] {
    const out: Building[] = [];
    for (const e of this.ents.values()) if (e.kind === 'building') out.push(e);
    return out;
  }

  // ================================================================ Spielstand
  serialize(): SaveData {
    const pile: number[] = [];
    for (let i = 0; i < this.pile.length; i++) if (this.pile[i]) pile.push(i, this.pile[i]);
    // volle Genauigkeit – sonst rechnen geladene Fabriken minimal anders weiter
    const enc = (list: Item[]) => list.flatMap((it) => [it.s, it.q, it.p]);
    const ents: SavedEnt[] = [];
    for (const e of this.ents.values()) {
      if (e.kind === 'belt') ents.push({ k: 'belt', id: e.id, x: e.x, y: e.y, dir: e.dir, tier: e.tier, inv: e.invested, items: enc(e.items) });
      else ents.push({
        k: 'b', id: e.id, type: e.type, x: e.x, y: e.y, dir: e.dir, level: e.level, inv: e.invested, en: e.enabled,
        inBuf: enc(e.inBuf), outBuf: enc(e.outBuf), pr: e.progress, f: e.filter, rr: e.rr, bu: e.bucket, n: e.processed,
        fm: 1, rr2: e.rr2, om: e.outMask, pi: e.prio ? 1 : 0, ln: e.lanes.length ? e.lanes.map(enc) : undefined,
        tr: e.transit.flatMap((t) => [t.it.s, t.it.q, t.t]),
        pe: e.pend || undefined, tt: e.truckT || undefined, rd: e.road && e.road.length ? e.road : undefined, rj: e.roadJoin || undefined,
        air: e.air ? [e.air.phase, e.air.t, e.air.wait, e.air.n, e.air.value, e.air.bonus, e.air.types] : undefined,
      });
    }
    return {
      v: 1, money: this.money, nextId: this.nextId, tick: this.tick, finished: this.finished,
      pile, ents, salvage: enc(this.salvage), manuals: JSON.parse(JSON.stringify(this.manuals)), stats: { ...this.stats }, undo: JSON.parse(JSON.stringify(this.undoStack)), mw: MAP_W, mh: MAP_H, pv: 5, rv: 2,
      drones: this.drones.map((d) => ({ ...d })), droneUp: { ...this.droneUp }, manager: { ...this.manager }, rs: { ...this.research },
      win: [Array.from(this.winRevenue), Array.from(this.winSold), Array.from(this.winGrab), this.winSec],
    };
  }

  // Spielstand aus einer kleineren Halle: alles in die Mitte der neuen Halle verschieben
  static migrateMap(d: SaveData): SaveData {
    const ow = d.mw ?? LEGACY_MAP.w, oh = d.mh ?? LEGACY_MAP.h;
    if (ow === MAP_W && oh === MAP_H) return d;
    if (ow > MAP_W || oh > MAP_H) throw new Error('Spielstand aus einer größeren Halle');
    // Hallen ab 192 Breite hatten den Berg bei y = 70 → jetzt nach unten schieben, damit er mittig steht
    const ox = Math.floor((MAP_W - ow) / 2), oy = ow >= 192 ? PILE_CY - 70 : Math.floor((MAP_H - oh) / 2);
    const pile: number[] = [];
    for (let k = 0; k < d.pile.length; k += 2) {
      const i = d.pile[k], x = i % ow, y = Math.floor(i / ow);
      pile.push((y + oy) * MAP_W + x + ox, d.pile[k + 1]);
    }
    return {
      ...d, mw: MAP_W, mh: MAP_H, pile,
      ents: d.ents.map((e) => ({ ...e, x: e.x + ox, y: e.y + oy, ...(e.k === 'b' ? { rd: undefined, rj: undefined } : {}) })), // Straßen werden neu verlegt
      drones: d.drones?.map((x) => ({ ...x, x: x.x + ox, z: x.z + oy, px: x.x + ox, pz: x.z + oy, tile: -1, st: x.st === 1 ? 0 : x.st })),
    };
  }

  static deserialize(d: SaveData): Sim {
    if (!d || d.v !== 1) throw new Error('Unbekanntes Spielstand-Format');
    d = Sim.migrateMap(d);
    const pile = new Uint32Array(MAP_W * MAP_H);
    for (let k = 0; k < d.pile.length; k += 2) pile[d.pile[k]] = d.pile[k + 1];
    const sim = new Sim(pile);
    const dec = (arr: number[]) => {
      const out: Item[] = [];
      for (let k = 0; k < arr.length; k += 3) out.push({ s: arr[k], q: arr[k + 1], p: arr[k + 2], dp: 0 });
      return out;
    };
    sim.money = d.money;
    if (d.undo && typeof d.undo === 'object') sim.undoStack = JSON.parse(JSON.stringify(d.undo));
    if (Array.isArray(d.drones)) sim.drones = d.drones.slice(0, DRONE_MAX).map((x) => ({ x: +x.x, z: +x.z, px: +x.x, pz: +x.z, st: x.st | 0, t: +x.t || 0, load: x.load | 0, tile: x.tile | 0 }));
    if (d.droneUp) sim.droneUp = { speed: Math.min(DRONE_SPEED.length - 1, d.droneUp.speed | 0), cap: Math.min(DRONE_CAP.length - 1, d.droneUp.cap | 0) };
    if (d.rs) for (const r of RESEARCH) { const lv = Math.min(r.max, Math.max(0, d.rs[r.id] | 0)); if (lv) sim.research[r.id] = lv; }
    if (d.manager) sim.manager = { owned: !!d.manager.owned, on: !!d.manager.on, acc: +d.manager.acc || 0, done: d.manager.done | 0 };
    sim.nextId = d.nextId;
    sim.tick = d.tick;
    sim.finished = d.finished && d.stats.sold >= sim.total; // früher beendete das Finale das Spiel – jetzt geht es weiter
    sim.stats = { ...sim.stats, ...d.stats };
    // Ältere Spielstände, in denen schon Geld-Codes benutzt wurden, gelten als Kreativmodus
    if (sim.stats.creative === undefined && (sim.stats.gifted ?? 0) > 0) sim.stats.creative = true;
    // Ältere Spielstände hatten nur einen Handbereich
    const manuals = d.manuals || (d.manual ? { [LOCAL]: d.manual } : {});
    for (const [pid, m] of Object.entries(manuals)) {
      const base = newManual();
      sim.manuals[pid] = { ...base, ...m, up: { ...base.up, ...(m.up || {}) }, slots: (m.slots || []).map((b) => ({ mask: b.mask | 0 })) };
    }
    sim.salvage = dec(d.salvage);
    // Ältere Spielstände: Kraftwerk (9×9) und Raumhafen (6×6) sind jetzt größer – erst zum Schluss einsetzen
    const later: Building[] = [];
    for (const s of d.ents) {
      if (s.k === 'belt') {
        const belt: Belt = { kind: 'belt', id: s.id, x: s.x, y: s.y, dir: s.dir, tier: s.tier, items: dec(s.items), invested: s.inv, curve: 0 };
        sim.ents.set(belt.id, belt);
        sim.occupyPublic(belt);
      } else {
        if (!BUILDINGS[s.type]) throw new Error('Unbekanntes Gebäude: ' + s.type);
        const b = sim.newBuilding(s.type, s.x, s.y, s.dir, s.level, s.inv);
        b.id = s.id;
        b.enabled = s.en;
        b.inBuf = dec(s.inBuf);
        b.outBuf = dec(s.outBuf);
        b.progress = s.pr;
        // Ältere Spielstände: Filter war ein einzelner Zustand, Knoten hatten einen Puffer
        b.filter = s.fm ? s.f : 1 << (s.f || 0);
        b.rr = s.rr;
        b.rr2 = s.rr2 || 0;
        b.outMask = s.om ?? 7;
        b.prio = !!s.pi;
        if (s.ln && b.lanes.length) b.lanes = s.ln.map(dec);
        if (NODE_TYPES.has(b.type) && !s.ln && b.outBuf.length) { sim.salvage.push(...b.outBuf); b.outBuf = []; }
        if (s.air && b.air) b.air = { phase: s.air[0] | 0, t: +s.air[1] || 0, wait: +s.air[2] || 0, n: s.air[3] | 0, value: +s.air[4] || 0, bonus: +s.air[5] || 0, types: s.air[6] | 0 };
        b.bucket = s.bu;
        b.pend = s.pe || 0;
        b.truckT = s.tt || 0;
        if (s.rd && b.type !== 'port') { b.road = s.rd; b.roadJoin = s.rj || 0; } // Raumhafen: Raketen statt LKW
        b.processed = s.n || 0;
        for (let k = 0; k < s.tr.length; k += 3) b.transit.push({ it: { s: s.tr[k], q: s.tr[k + 1], p: 0, dp: 0 }, t: s.tr[k + 2] });
        if (((d.pv ?? 0) < 2 && (b.type === 'reactor' || b.type === 'port')) || ((d.pv ?? 0) < 4 && RESIZED.has(b.type))) { later.push(b); continue; }
        sim.ents.set(b.id, b);
        sim.occupyPublic(b);
      }
    }
    for (const b of later) {
      if (sim.canPlace(b.type, b.x, b.y, b.dir, 0, false)) { sim.ents.set(b.id, b); sim.occupyPublic(b); continue; }
      // Passt nicht mehr: Bananen in die Bergungskiste, Geld voll zurück
      for (const it of [...b.inBuf, ...b.outBuf, ...b.transit.map((t) => t.it), ...b.lanes.flat()]) sim.toSalvage(it); // Zutaten werden erstattet, nur Bananen kommen in die Kiste
      sim.money += b.invested;
    }
    // Alte Spielstände: Verkaufsstände im gelben Ring werden abgerissen (Geld zurück), die Base zieht aus dem Ring
    for (const e of [...sim.ents.values()]) {
      if (e.kind !== 'building' || BUILDINGS[e.type].category !== 'sell') continue;
      if (BUILDINGS[e.type].fixed && sim.stats.map === 'krater') continue;
      if (!sim.inPileRing(e.type, e.x, e.y, e.dir, BUILDINGS[e.type].fixed ? 0 : 3)) continue;
      if (!BUILDINGS[e.type].fixed) { sim.demolish(e.id); continue; }
      sim.occupy(e, false);
      e.x = PILE_CX - 2; e.y = PILE_CY + PILE_R + 10;
      sim.occupy(e, true);
    }
    if (d.win) {
      sim.winRevenue = Float64Array.from(d.win[0]);
      sim.winSold = Float64Array.from(d.win[1]);
      sim.winGrab = Float64Array.from(d.win[2]);
      sim.winSec = d.win[3];
    }
    sim.nextId = d.nextId; // newBuilding() hat beim Laden hochgezählt
    // Ältere Spielstände hatten einen kleineren Berg: der Berg wächst auf die neue Größe
    let a = sim.audit();
    const T = sim.total;
    if (a.total < T) {
      const diff = T - a.total;
      const gen = generatePile(typeof d.stats?.map === 'string' ? d.stats.map : 'berg', T);
      let given = 0, big = 0;
      for (let i = 0; i < gen.length; i++) {
        if (!gen[i]) continue;
        const add = Math.floor((gen[i] / T) * diff);
        sim.pile[i] += add; given += add;
        if (gen[i] > gen[big]) big = i;
      }
      sim.pile[big] += diff - given;
      sim.recountPile();
      a = sim.audit();
    }
    sim.inFactory = a.factory;
    if (a.total !== T) throw new Error(`Spielstand ungültig: ${a.total} statt ${T} Bananen`);
    sim.netDirty = true;
    sim.recalcPower();
    if ((d.rv ?? 1) < 2) for (const e of sim.ents.values()) if (e.kind === 'building') { e.road = undefined; e.roadJoin = undefined; } // einmal neu planen (Kreuzungen)
    if ((d.pv ?? 0) < 5) sim.fixSideFeeds(); // früher ging es durch die ganze Seite hinein – jetzt nur durchs Tor: Bänder umlegen
    if ((sim.stats.freeStore ?? 0) > 1) sim.stats.freeStore = 1; // eingebauter Start-Akku nur noch 1 kWh (Strom kommt vom Bananen-Generator)
    sim.ensureRoads(); // Straßen alter Spielstände (oder ungültige) verlegen; gespeicherte bleiben, wie sie sind
    return sim;
  }

  private occupyPublic(e: Ent) { this.occupy(e, true); }
}

// Wie viele „Höhenstufen“ ein Feld hat – ändert sich nur gelegentlich (spart Neuzeichnen)
export function visualLevel(count: number): number {
  if (count <= 0) return 0;
  return 1 + Math.floor(Math.sqrt(count) * 1.6);
}
export function pileHeight(count: number): number {
  return count <= 0 ? 0 : 0.12 + Math.sqrt(count) * 0.58;
}

export type SavedEnt =
  | { k: 'belt'; id: number; x: number; y: number; dir: number; tier: number; inv: number; items: number[] }
  | {
    k: 'b'; pe?: number; tt?: number; rd?: number[]; rj?: number; air?: number[]; id: number; type: string; x: number; y: number; dir: number; level: number; inv: number; en: boolean;
    inBuf: number[]; outBuf: number[]; pr: number; f: number; rr: number; bu: number; n: number; tr: number[];
    fm?: number; rr2?: number; om?: number; pi?: number; ln?: number[][];
  };

export interface SaveData {
  v: 1;
  money: number;
  nextId: number;
  tick: number;
  finished: boolean;
  pile: number[];
  ents: SavedEnt[];
  salvage: number[];
  manuals?: Record<string, Manual>;
  manual?: Manual;
  undo?: Record<string, number[][]>;
  mw?: number; mh?: number; // Hallengröße beim Speichern
  rv?: number;              // Straßen-Version (2: Zufahrten münden mit Kreuzung in die Hauptstraße)
  pv?: number; // 2 = Kraftwerk 15×15 und Raumhafen 11×11
  drones?: Drone[];
  droneUp?: { speed: number; cap: number };
  manager?: { owned: boolean; on: boolean; acc: number; done: number };
  rs?: Record<string, number>;
  stats: Stats;
  win?: [number[], number[], number[], number];
}

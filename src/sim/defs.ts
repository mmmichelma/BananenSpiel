/*
 * Banana Mountain – alle Spielwerte an einem Ort.
 * Diese Datei kennt keine Grafik, nur Zahlen und Regeln.
 */

import { INGREDIENTS, PRODUCTS, ING_BASE, S as PS } from './recipes';

export const TOTAL = 3_000_000;
export const TOTAL_L2 = 10_000_000; // Level 2

// Bauraster (1 Feld = 1 Einheit in der 3D-Welt)
export const MAP_W = 320;
export const MAP_H = 436; // Halle nach Norden erweitert, damit der Berg mittig steht
export const PILE_CX = 160;
export const PILE_CY = 218;
// Frühere Hallengröße: alte Spielstände werden beim Laden in die Mitte der neuen Halle verschoben
export const LEGACY_MAP = { w: 128, h: 112 };
export const PILE_R = 31;
// Gelber Warnring um den Bananenberg: Verkaufsstände dürfen nicht innerhalb davon stehen
export const PILE_RING = PILE_R * 1.145;

// Feste Simulationsrate
export const SIM_HZ = 20;
export const DT = 1 / SIM_HZ;

// Richtungen: 0 = Ost (+x), 1 = Süd (+y), 2 = West (−x), 3 = Nord (−y)
export const DX = [1, 0, -1, 0];
export const DY = [0, 1, 0, -1];

export interface StageDef {
  name: string;
  short: string;
  value: number;
  color: string;
  ing?: boolean;   // Zutat aus dem Shop (zählt nicht als Banane, wird nie verkauft)
  fuel?: boolean;  // Reaktor-Brennstoff (nicht verkäuflich)
}

export const STAGES: StageDef[] = [
  { name: 'Rohe Banane', short: 'Roh', value: 1, color: '#ffd21f' },
  { name: 'Geschälte Banane', short: 'Geschält', value: 3, color: '#f4ecc8' },
  { name: 'Geschnittene Banane', short: 'Geschnitten', value: 6, color: '#efe3b0' },
  { name: 'Gebackene Banane', short: 'Gebacken', value: 12, color: '#c98a3c' },
  { name: 'Karamellisierte Banane', short: 'Karamell', value: 25, color: '#d9822b' },
  { name: 'Schokolierte Banane', short: 'Schoko', value: 50, color: '#5a321b' },
  { name: 'Glasierte Banane', short: 'Glasiert', value: 100, color: '#f27aa8' },
  { name: 'Veredelte Banane', short: 'Veredelt', value: 200, color: '#ffcf40' },
  { name: 'Verpackte Banane', short: 'Verpackt', value: 350, color: '#c49a6c' },
  { name: 'Premium-Bananenprodukt', short: 'Premium', value: 500, color: '#8e5cf0' },
  // Nebenprodukte (Stufe 10 und 11): eigene Wege zum schnellen Geld, zählen nicht als „höchste Stufe“
  { name: 'Bananenchips', short: 'Chips', value: 18, color: '#ffe38a' },
  { name: 'Bananen-Smoothie', short: 'Smoothie', value: 9, color: '#f6a5c0' },
  // Zutaten (Nummer 12 …) und neue Bananen-Produkte (Nummer 20 …): Daten stehen in recipes.ts
  ...INGREDIENTS.map((g): StageDef => ({ name: g.name, short: g.short, value: 0, color: g.color, ing: true })),
  ...PRODUCTS.map((p): StageDef => ({ name: p.name, short: p.short, value: p.value, color: p.color, fuel: p.fuel })),
];
export const isIngredient = (s: number) => s >= ING_BASE && s < ING_BASE + INGREDIENTS.length;
export const SIDE_STAGE = 10; // ab hier Nebenprodukte

export type Category = 'collector' | 'machine' | 'sell' | 'storage' | 'logistic' | 'power' | 'accu' | 'supply' | 'export';

export interface BuildingDef {
  id: string;
  name: string;
  category: Category;
  price: number;
  w: number;
  h: number;
  desc: string;
  how?: string;        // ausführliche Anleitung (Tooltip & Info-Fenster)
  speed?: number;      // Sammler & Maschinen: Bananen pro Sekunde
  radius?: number;     // Sammler: Arbeitsradius in Feldern
  inStage?: number;    // Maschinen: benötigter Zustand (bei Werken: niedrigster angenommener)
  outStage?: number;   // Werke: Zustand nach der Verarbeitung (Standard: inStage + 1)
  big?: boolean;       // Großanlage (Endgame)
  rate?: number;       // Verkauf & Lager: Bananen pro Sekunde
  capacity?: number;   // Lager
  only?: boolean;      // Maschine nimmt nur genau den Eingangszustand an (Nebenprodukte)
  kw?: number;         // Kraftwerke: erzeugter Strom in kW
  store?: number;      // Stromspeicher: Fassungsvermögen in kWh
  upgradable?: boolean;
  recipes?: boolean;    // Rezept-Maschine: Port A = Banane, Port B = eine Shop-Zutat (Rezepte: recipes.ts)
  hidden?: boolean;     // nicht in der Bauleiste (z. B. die Bananen-Base)
  fixed?: boolean;      // kann nicht abgerissen werden
}

const B: BuildingDef[] = [
  // ---------------------------------------------------------------- Sammelmaschinen
  { id: 'grab1', name: 'Kleiner Greifarm', category: 'collector', price: 200, w: 2, h: 2, speed: 1, radius: 3, upgradable: true, desc: 'Greift Bananen aus dem Haufen.' },
  { id: 'grab2', name: 'Doppelgreifarm', category: 'collector', price: 1500, w: 2, h: 2, speed: 3, radius: 4, upgradable: true, desc: 'Zwei Arme, doppelt so fleißig.' },
  { id: 'vacuum', name: 'Bananensauger', category: 'collector', price: 8000, w: 2, h: 2, speed: 10, radius: 4, upgradable: true, desc: 'Saugt Bananen durch einen Schlauch.' },
  { id: 'robot', name: 'Sammelroboter', category: 'collector', price: 40000, w: 3, h: 3, speed: 25, radius: 5, upgradable: true, desc: 'Ein Roboter mit vier Greifern.' },
  { id: 'digger', name: 'Industrieller Bagger', category: 'collector', price: 180000, w: 3, h: 3, speed: 100, radius: 6, upgradable: true, desc: 'Schaufelt ganze Ladungen.' },
  { id: 'mega', name: 'Mega-Sammler', category: 'collector', price: 1800000, w: 4, h: 4, speed: 500, radius: 8, upgradable: true, desc: 'Ein riesiges Schaufelrad.' },
  { id: 'tower', name: 'Saugturm', category: 'collector', price: 90000, w: 4, h: 4, speed: 60, radius: 7, upgradable: true, big: true, desc: 'Ein hoher Turm mit schwenkbarem Saugrüssel.' },
  { id: 'crane', name: 'Portalkran', category: 'collector', price: 600000, w: 5, h: 5, speed: 250, radius: 9, upgradable: true, big: true, desc: 'Riesiger Kran: die Laufkatze greift ganze Ladungen aus dem Berg.' },
  { id: 'wheel', name: 'Schaufelradbagger', category: 'collector', price: 6000000, w: 6, h: 6, speed: 750, radius: 16, upgradable: true, big: true, desc: 'Das größte Fahrzeug der Welt: Schaufelrad am Ausleger, frisst sich durch den Berg.' },
  // ---------------------------------------------------------------- Produktion
  { id: 'peeler', name: 'Schälmaschine', category: 'machine', price: 200, w: 2, h: 2, speed: 3, inStage: 0, upgradable: true, desc: 'Roh → Geschält' },
  { id: 'cutter', name: 'Schneidemaschine', category: 'machine', price: 600, w: 3, h: 3, speed: 3, inStage: 1, upgradable: true, desc: 'Geschält → Geschnitten' },
  { id: 'mixer', name: 'Smoothie-Mixer', category: 'machine', price: 800, w: 2, h: 2, speed: 3, inStage: 1, outStage: 11, only: true, upgradable: true, desc: 'Geschält → Smoothie (schnelles Geld)' },
  { id: 'fryer', name: 'Chips-Fritteuse', category: 'machine', price: 1500, w: 3, h: 3, speed: 3, inStage: 2, outStage: 10, only: true, upgradable: true, desc: 'Geschnitten → Chips (schnelles Geld)' },
  { id: 'oven', name: 'Backofen', category: 'machine', price: 1200, w: 4, h: 4, speed: 2, inStage: 2, upgradable: true, desc: 'Geschnitten → Gebacken' },
  { id: 'caramel', name: 'Karamellisierer', category: 'machine', price: 1500, w: 4, h: 4, speed: 2, inStage: 3, upgradable: true, desc: 'Gebacken → Karamellisiert' },
  { id: 'choco', name: 'Schokoladenmaschine', category: 'machine', price: 4000, w: 5, h: 5, speed: 2, inStage: 4, upgradable: true, desc: 'Karamellisiert → Schokoliert' },
  { id: 'glaze', name: 'Glasiermaschine', category: 'machine', price: 10000, w: 5, h: 5, speed: 2, inStage: 5, upgradable: true, desc: 'Schokoliert → Glasiert' },
  { id: 'refine', name: 'Veredelungsmaschine', category: 'machine', price: 20000, w: 6, h: 6, speed: 2, inStage: 6, upgradable: true, desc: 'Glasiert → Veredelt' },
  { id: 'pack', name: 'Verpackungsmaschine', category: 'machine', price: 50000, w: 6, h: 6, speed: 3, inStage: 7, upgradable: true, desc: 'Veredelt → Verpackt' },
  { id: 'premium', name: 'Premium-Produktionsmaschine', category: 'machine', price: 75000, w: 7, h: 7, speed: 5, inStage: 8, upgradable: true, desc: 'Verpackt → Premium' },
  // Kombi-Maschinen: können, was mehrere Maschinen hintereinander können – ca. 30 % teurer als die Einzelmaschinen zusammen, dafür Platz und Bänder gespart
  { id: 'combo1', name: 'Schäl-Schneider', category: 'machine', price: 1050, w: 4, h: 4, speed: 3, inStage: 0, outStage: 2, upgradable: true, desc: 'Kombi: Roh → Geschält → Geschnitten in einer Maschine.' },
  { id: 'combo2', name: 'Back-Straße', category: 'machine', price: 3500, w: 5, h: 5, speed: 2, inStage: 2, outStage: 4, upgradable: true, desc: 'Kombi: Geschnitten → Gebacken → Karamell.' },
  { id: 'combo3', name: 'Edel-Straße', category: 'machine', price: 50000, w: 7, h: 7, speed: 2, inStage: 4, outStage: 7, upgradable: true, desc: 'Kombi: Karamell → Schoko → Glasiert → Veredelt.' },
  { id: 'combo4', name: 'Premium-Straße', category: 'machine', price: 160000, w: 8, h: 8, speed: 3, inStage: 7, outStage: 9, upgradable: true, desc: 'Kombi: Veredelt → Verpackt → Premium.' },
  { id: 'blender', name: 'Zutaten-Mischer', category: 'machine', price: 3000, w: 3, h: 3, speed: 5, recipes: true, upgradable: true, desc: 'Stufe 1: Banane + Öl / Mehl / Milch → Chips, Brot, Nektar.' },
  { id: 'refiner', name: 'Veredler', category: 'machine', price: 30000, w: 5, h: 5, speed: 8, recipes: true, upgradable: true, desc: 'Stufe 2 (verarbeitet mehrere Stücke gleichzeitig): Produkt + Schoko / Karamell / Nuss → Schoko-Chips, Kuchen, Riegel.' },
  { id: 'plasma', name: 'Plasma-Presse', category: 'machine', price: 400000, w: 7, h: 7, speed: 16, recipes: true, upgradable: true, desc: 'Stufe 3 (Großanlage, viele Stücke gleichzeitig): Veredeltes Produkt + Katalysator → Plasma-Bananenzelle.' },
  { id: 'synth', name: 'Kern-Synthese', category: 'machine', price: 6000000, w: 8, h: 8, speed: 30, recipes: true, upgradable: true, big: true, desc: 'Stufe 4 (Großanlage, viele Stücke gleichzeitig): Plasma-Zelle + Flüssig-Helium → Fusions-Bananen-Kern.' },
  { id: 'works1', name: 'Bananenwerk', category: 'machine', price: 100000, w: 8, h: 8, speed: 30, inStage: 0, outStage: 3, upgradable: true, big: true, desc: 'Roh / Geschält / Geschnitten → Gebacken', how: 'Ersetzt Schäler, Schneider und Backofen. Führe einfach rohe Bananen vom Sammler hinein. Heraus kommen Gebackene – die passen direkt ins Süßwarenwerk.' },
  { id: 'works2', name: 'Süßwarenwerk', category: 'machine', price: 1000000, w: 9, h: 9, speed: 25, inStage: 3, outStage: 6, upgradable: true, big: true, desc: 'Gebacken / Karamell / Schoko → Glasiert', how: 'Ersetzt Karamellisierer, Schoko- und Glasiermaschine. Füttere es mit Gebackenen Bananen (kommen aus dem Bananenwerk oder dem Backofen). Heraus kommen Glasierte – die passen direkt ins Veredelungswerk.' },
  { id: 'works3', name: 'Veredelungswerk', category: 'machine', price: 2500000, w: 10, h: 10, speed: 20, inStage: 6, outStage: 9, upgradable: true, big: true, desc: 'Glasiert / Veredelt / Verpackt → Premium', how: 'Ersetzt Veredelung, Verpackung und Premium-Maschine. Füttere es mit Glasierten Bananen (kommen aus dem Süßwarenwerk oder der Glasiermaschine). Heraus kommt direkt Premium – das Wertvollste.' },
  { id: 'works4', name: 'Plasmawerk', category: 'machine', price: 30000000, w: 11, h: 11, speed: 6, inStage: 9, outStage: PS.core, only: true, upgradable: true, big: true, desc: 'Premium → Plasma → Fusions-Kern', how: 'Die Stufe nach dem Veredelungswerk. Füttere es mit Premium-Bananen (kommen aus dem Veredelungswerk). Drinnen werden sie zu Plasma und dann zum Fusions-Bananen-Kern – ganz ohne Katalysator oder Helium. Die Kerne fährst du per Band in den Bananen-Fusionsreaktor: der zahlt sie aus und zündet die Fusion (viel Strom, +50 % Erlös, +25 % Tempo).' },
  { id: 'reactor', name: 'Bananen-Fusionsreaktor', category: 'machine', price: 60000000, w: 15, h: 15, speed: 120, inStage: 0, outStage: 9, upgradable: true, big: true, kw: 300, desc: 'Das Kraftwerk der Bananen: macht aus jeder Banane sofort ein Premium-Produkt, schickt es über den Ausgang weiter (am besten zum Raumhafen) und liefert 300 kW Strom.', how: 'Das letzte Glied der Kette: Fahre die Fusions-Kerne aus dem Plasmawerk hier hinein (Eingang mit dem grünen Pfeil). Am Ausgang ein Band zum Bananen-Raumhafen legen – der schießt die Ware ins Weltall. Jeder Kern zündet die Fusion und kommt als leuchtende Sternen-Banane (12.000 $) hinten raus – die kauft nur der Raumhafen. Die Fusion brennt: viel Strom, +50 % Erlös und +25 % Tempo für die ganze Fabrik.' },
  // ---------------------------------------------------------------- Verkauf
  { id: 'base', name: 'Bananen-Base', category: 'sell', price: 0, w: 4, h: 3, rate: 20, hidden: true, fixed: true, desc: 'Deine Base: Hier verkaufst du Bananen aus deinen Händen. Förderbänder können von allen Seiten anliefern (20/s).' },
  { id: 'sell1', name: 'Standard-Verkauf', category: 'sell', price: 500, w: 2, h: 2, rate: 10, desc: 'Verkauft 10 Bananen/s. Nimmt von allen Seiten an.' },
  { id: 'sell2', name: 'Großhandel', category: 'sell', price: 15000, w: 3, h: 3, rate: 50, desc: 'Verkauft 50 Bananen/s.' },
  { id: 'sell3', name: 'Exportzentrum', category: 'sell', price: 250000, w: 3, h: 3, rate: 250, desc: 'Verkauft 250 Bananen/s.' },
  { id: 'sell4', name: 'Globales Vertriebszentrum', category: 'sell', price: 2000000, w: 4, h: 4, rate: 1000, desc: 'Verkauft 1.000 Bananen/s.' },
  // ---------------------------------------------------------------- Strom
  { id: 'solarmini', name: 'Solarmodul (klein)', category: 'power', price: 40, w: 1, h: 1, kw: 2, desc: 'Ohne Strom läuft keine Maschine! Liefert 2 kW.' },
  { id: 'solar', name: 'Solarfeld (mittel)', category: 'power', price: 600, w: 3, h: 3, kw: 30, desc: 'Sechs Module: liefert 30 kW Strom.' },
  { id: 'solarpark', name: 'Solarpark (groß)', category: 'power', price: 2400, w: 5, h: 5, kw: 100, desc: 'Nachgeführte Modulreihen: liefert 100 kW Strom.' },
  { id: 'biogen', name: 'Bananen-Generator', category: 'power', price: 120, w: 2, h: 2, kw: 12, desc: 'Verbrennt rohe Bananen (1 alle 4 s) und liefert 12 kW – für die ersten Nächte. Bananen per Band zuführen.' },
  { id: 'battery', name: 'Akku-Speicher', category: 'accu', price: 3000, w: 3, h: 3, store: 10, desc: 'Speichert Überschuss-Strom für die Nacht: 10 kWh.' },
  { id: 'bigbattery', name: 'Großspeicher', category: 'accu', price: 20000, w: 5, h: 5, store: 100, desc: 'Große Batteriehalle: speichert 100 kWh für die Nacht.' },
  { id: 'burner', name: 'Schalen-Kraftwerk', category: 'power', price: 20000, w: 5, h: 5, kw: 400, big: true, desc: 'Verbrennt Bananenschalen: 400 kW Strom.' },
  { id: 'port', name: 'Bananen-Raumhafen', category: 'sell', price: 6000000, w: 11, h: 11, rate: 5000, big: true, desc: 'Schießt Bananen per Rakete ins Weltall (5.000/s) – ohne LKW und Straße. Ideal hinter dem Bananen-Fusionsreaktor.' },
  { id: 'airport', name: 'Frachtflughafen', category: 'export', price: 500000, w: 22, h: 9, big: true, desc: 'Hochwertige Ware wird in Chargen per Frachtflugzeug exportiert – mit Luftfracht- und Kombo-Bonus.' },
  { id: 'fusion', name: 'Fusionsreaktor', category: 'power', price: 8000000, w: 11, h: 11, big: true, desc: 'Riesiges Kraftwerk: liefert ständig 6.000 kW Strom – ganz ohne Brennstoff, wie die anderen Kraftwerke.' },
  // ---------------------------------------------------------------- Zutaten
  { id: 'depot', name: 'Zutaten-Lieferstation', category: 'supply', price: 1500, w: 2, h: 2, rate: 6, desc: 'Bestellt die gewählte Zutat im Shop und liefert sie aufs Band (6/s). Bezahlt wird pro Stück.' },
  // ---------------------------------------------------------------- Lager
  { id: 'buffer', name: 'Puffer', category: 'storage', hidden: true, price: 100, w: 1, h: 1, capacity: 50, rate: 20, desc: 'Kleiner Zwischenspeicher (50).' },
  { id: 'storage', name: 'Lager', category: 'storage', hidden: true, price: 1500, w: 2, h: 2, capacity: 1000, rate: 60, desc: 'Großes Lager (1.000).' },
  { id: 'silo', name: 'Bananensilo', category: 'storage', hidden: true, price: 40000, w: 3, h: 3, capacity: 20000, rate: 400, desc: 'Riesiges Silo (20.000).' },
  // ---------------------------------------------------------------- Logistik
  { id: 'splitter', name: 'Förderbandteiler', category: 'logistic', price: 20, w: 1, h: 1, desc: 'Teilt ein Band auf vorne, rechts und links – gleichmäßig oder mit Vorfahrt. Auch direkt auf ein Band setzbar.' },
  { id: 'merger', name: 'Förderbandverbinder', category: 'logistic', price: 20, w: 1, h: 1, desc: 'Führt bis zu drei Bänder fair zu einem zusammen.' },
  { id: 'filter', name: 'Filter', category: 'logistic', price: 100, w: 1, h: 1, desc: 'Gewählte Zustände gehen geradeaus, alle anderen zur Seite.' },
  { id: 'crossing', name: 'Kreuzung', category: 'logistic', price: 30, w: 1, h: 1, desc: 'Zwei Bänder kreuzen sich, ohne sich zu vermischen.' },
  { id: 'tunnelIn', name: 'Tunnel-Eingang', category: 'logistic', price: 50, w: 1, h: 1, desc: 'Unterirdisches Band – verbindet sich mit dem nächsten Ausgang (max. 6 Felder).' },
  { id: 'tunnelOut', name: 'Tunnel-Ausgang', category: 'logistic', price: 50, w: 1, h: 1, desc: 'Ende eines unterirdischen Bandes.' },
];

export const BUILDINGS: Record<string, BuildingDef> = Object.fromEntries(B.map((b) => [b.id, b]));
// Automatisierung ist teuer: Sammler, Maschinen und Verkaufsstationen kosten das Doppelte
// (Strom, Lager und Logistik bleiben günstig, damit man früh nicht ausgebremst wird)
export const AUTOMATION_PRICE = 5;
export const SUPPORT_PRICE = 2.5; // Strom und Lager
for (const b of B) {
  if (b.hidden) continue;
  if (b.category === 'collector' || b.category === 'machine' || b.category === 'sell') b.price *= AUTOMATION_PRICE;
  else if ((b.category === 'power' && b.id !== 'solarmini') || b.category === 'accu' || b.category === 'storage' || b.category === 'export') b.price *= SUPPORT_PRICE;
}
export const BUILDING_LIST = B;
// Maschinen wachsen mit der Stufe (ältere Spielstände: Gebäude, die jetzt nicht mehr passen, werden mit Geld zurück abgebaut)
/** Ausgangs-Reihen (lokal, an der Ausgangsseite): die großen Werke haben drei Ausgänge, alle anderen einen in der Mitte */
export function outputRows(type: string): number[] {
  const d = BUILDINGS[type];
  const mid = Math.floor(d.h / 2);
  if (type.startsWith('works')) return [mid, mid - 3, mid + 3].filter((r) => r >= 0 && r < d.h);
  return [mid];
}
/** Eingangs-Reihen (lokal, an der Eingangsseite): die großen Werke haben drei Eingänge, alle anderen einen in der Mitte */
export function inputRows(type: string): number[] { return outputRows(type); }
export const RESIZED = new Set(["cutter", "fryer", "oven", "caramel", "choco", "glaze", "refine", "pack", "premium", "blender", "refiner", "plasma", "synth", "combo1", "combo2", "combo3", "combo4", "works1", "works2", "works3"]);

export interface BeltTier {
  name: string;
  price: number;
  cap: number;     // Plätze pro Feld
  speed: number;   // Felder pro Sekunde
  color: string;
}
// Durchsatz = cap × speed
export const BELT_TIERS: BeltTier[] = [
  { name: 'Standard', price: 6, cap: 4, speed: 0.5, color: '#c9a227' },
  { name: 'Schnell', price: 40, cap: 4, speed: 1.25, color: '#d94040' },
  { name: 'Turbo', price: 200, cap: 6, speed: 2.5, color: '#3a7bd5' },
  { name: 'Industriell', price: 900, cap: 10, speed: 5, color: '#9b59b6' },
  { name: 'Hyper', price: 4500, cap: 20, speed: 10, color: '#19d3e6' },
  { name: 'Quanten', price: 25000, cap: 30, speed: 15, color: '#ff4fd8' },
  { name: 'Plasma', price: 120000, cap: 60, speed: 15, color: '#7dff3a' },
  { name: 'Warp', price: 600000, cap: 200, speed: 15, color: '#ff8a1f' },
  { name: 'Gravitron', price: 3000000, cap: 800, speed: 15, color: '#ffffff' },
  { name: 'Singularität', price: 15000000, cap: 2000, speed: 15, color: '#b026ff' },
];
export const beltThroughput = (t: number) => BELT_TIERS[t].cap * BELT_TIERS[t].speed;

export const MAX_LEVEL = 10;
// Teiler, Verbinder, Filter und Kreuzung sind kleine Kreuzungs-Bänder mit Band-Stufen
export const NODE_TYPES = new Set(['splitter', 'merger', 'filter', 'crossing']);
export const nodeTierCost = (tier: number) => (BELT_TIERS[tier + 1].price - BELT_TIERS[tier].price) * 10;
export const TUNNEL_RANGE = 6;
export const LOGISTIC_CAP = 12;

// Formeln aus der Spielbeschreibung
// Potenz per Multiplikation: liefert auf jedem Gerät exakt dasselbe Ergebnis (wichtig für den Online-Modus)
export function ipow(base: number, exp: number): number {
  let r = 1;
  for (let i = 0; i < exp; i++) r *= base;
  return r;
}
export const machineSpeed = (def: BuildingDef, level: number) => (def.speed || 0) * ipow(1.5, level - 1);
export const qualityMult = (level: number) => 1 + 0.15 * (level - 1);
// Ausbau: erste Stufe kostet 40 % des Neupreises (gibt +50 % Tempo, also fast die Hälfte einer neuen Maschine),
// danach wächst der Preis schneller als der Nutzen – später lohnt sich eher eine zweite Maschine.
export const UPGRADE_BASE = 0.4;
export const UPGRADE_GROWTH = 1.7;
export const upgradeCost = (def: BuildingDef, level: number) => def.price * UPGRADE_BASE * ipow(UPGRADE_GROWTH, level - 1);
export const collectorRadius = (def: BuildingDef, level: number) => (def.radius || 0) + Math.floor((level - 1) / 2); // +1 Feld alle zwei Level
// Zwischenspeicher: höchstens 120 – sonst „horten“ sehr schnelle Maschinen tausende Bananen
export const bufferCap = (speed: number) => Math.min(120, Math.max(4, Math.ceil(speed * 0.6)));

// ---------------------------------------------------------------- Hand-Upgrades (Phase 1)
export interface ManualUpgradeDef {
  id: ManualUpgradeId;
  name: string;
  desc: string;
  costs: number[];
}
export type ManualUpgradeId = 'finger' | 'strips' | 'hands' | 'tongs' | 'autosell' | 'autograb' | 'apprentice';

export const MANUAL_UPGRADES: ManualUpgradeDef[] = [
  { id: 'finger', name: 'Geschickte Finger', desc: 'Du musst weniger weit ziehen, um einen Streifen abzuschälen.', costs: [16, 120] },
  { id: 'strips', name: 'Profi-Schältechnik', desc: 'Ein Zug schält 2 Streifen – auf der höchsten Stufe alle 3.', costs: [70, 440] },
  { id: 'hands', name: 'Mehr Hände', desc: 'Du hältst eine Banane mehr. Alle werden gleichzeitig geschält.', costs: [40, 180, 800, 3600, 15000] },
  { id: 'tongs', name: 'Bananenzange', desc: 'Ein Klick auf den Berg füllt alle freien Hände.', costs: [90] },
  { id: 'autosell', name: 'Verkaufskorb', desc: 'An einer Verkaufsstation werden geschälte Bananen automatisch verkauft – du musst nur hinlaufen.', costs: [140] },
  { id: 'autograb', name: 'Nachschub-Rutsche', desc: 'Leere Hände werden automatisch aus dem Berg gefüllt.', costs: [700, 3000, 12000, 48000] },
  { id: 'apprentice', name: 'Schäl-Lehrling', desc: 'Ein Helfer schält automatisch Streifen ab.', costs: [500, 2400, 10000, 40000, 160000] },
];
export const AUTOGRAB_RATE = [0, 0.5, 1, 2, 4];       // Bananen pro Sekunde
export const APPRENTICE_RATE = [0, 0.6, 1.2, 2.5, 5, 10]; // Streifen pro Sekunde
export const PEEL_DISTANCE = [70, 45, 25];              // Pixel Ziehweg

export const PHASES = [
  'Phase 1 – Handarbeit',
  'Phase 2 – Erste Automatisierung',
  'Phase 3 – Kleine Fabrik',
  'Phase 4 – Industrielle Fabrik',
  'Phase 5 – Megafabrik',
  'Phase 6 – Geschafft!',
];

// ---------------------------------------------------------------- Roboter
// Helfer-Drohnen fliegen zum Berg, schälen im Flug und verkaufen an der Base (4 $ pro Banane)
export const DRONE_MAX = 20;
export const droneCost = (n: number) => Math.round(800 * ipow(1.7, n));          // Preis der (n+1)-ten Drohne
export const DRONE_SPEED = [8, 12, 18, 27, 40];                                       // Felder pro Sekunde
export const DRONE_CAP = [12, 24, 44, 72, 120];                                        // Bananen pro Flug
export const DRONE_VALUE = 12;                                                         // $ pro Banane, die eine Drohne bringt (schon geschält)
export const DRONE_GRAB = 0.25;                                                       // Sekunden pro Banane am Berg
export const DRONE_UP_COST = { speed: [300, 1800, 10000, 60000], cap: [450, 3000, 18000, 100000] };
// Forschung: dauerhafte Verbesserungen für die ganze Fabrik (8 Stufen je Technik)
export interface ResearchDef { id: string; name: string; desc: string; icon: string; per: number; max: number; base: number }
export const RESEARCH: ResearchDef[] = [
  { id: 'collect', name: 'Sammel-Technik', desc: 'Alle Sammler arbeiten schneller.', icon: '⛏', per: 0.12, max: 8, base: 25000 },
  { id: 'process', name: 'Verarbeitungs-Technik', desc: 'Alle Produktionsmaschinen arbeiten schneller.', icon: '⚙', per: 0.12, max: 8, base: 25000 },
  { id: 'market', name: 'Marktforschung', desc: 'Alle Bananen bringen mehr Geld.', icon: '📈', per: 0.04, max: 8, base: 40000 },
];
export function researchCost(def: ResearchDef, level: number): number { return def.base * 2.5 * Math.pow(5, level); }
export function researchMult(def: ResearchDef, level: number): number { return 1 + def.per * level; }
// Strom: Sammler und Maschinen brauchen kW. Reicht der Strom nicht, arbeiten alle langsamer (mindestens 35 %).
export const GRID_KW = 30;          // Grundanschluss: reicht für die ersten Maschinen
export const MIN_POWER = 0.35;
export function powerDemand(def: BuildingDef, level: number): number {
  if (def.category !== 'collector' && def.category !== 'machine') return 0;
  return POWER_DEMAND_MULT * Math.max(1, Math.round(Math.sqrt(def.speed ?? 1) * 1.2)) * (1 + 0.25 * (level - 1));
}
// Strompreis wie im echten Leben: nachts knapp und teuer (×2), mittags billig (×0.6)
export function powerPriceAt(tick: number): number { return 2 - 1.4 * daylightAt(dayPhaseAt(tick)); }
export const POWER_DEMAND_MULT = 3; // Maschinen und Sammler brauchen dreimal so viel Strom
// Solarstrom folgt der Sonne: mittags voll, nachts null (Akkus und Kraftwerke füllen die Nacht)
export function sunAt(tick: number): number { return Math.min(1, daylightAt(dayPhaseAt(tick)) * 1.5); }
// Marktpreis: schwankt langsam um 1 (Tick-basiert, daher in jedem Spiel gleich)
// Markt-Ereignisse: alle ~17 Minuten ein Hype oder Überangebot für 2 Minuten (ab Minute 10)
export interface MarketEvent { kind: 'hype' | 'glut'; mult: number; name: string }
export function marketEvent(tick: number): MarketEvent | null {
  const t = tick - 12000;
  if (t < 0 || t % 21000 >= 2400) return null;
  const k = Math.floor(t / 21000) % 3;
  return k === 1 ? { kind: 'glut', mult: 0.75, name: 'Überangebot' } : { kind: 'hype', mult: k === 0 ? 1.6 : 1.4, name: 'Bananen-Hype' };
}
export function marketMult(tick: number): number {
  const m = (1 + 0.22 * Math.sin(tick * Math.PI * 2 / 24000) + 0.08 * Math.sin(tick * Math.PI * 2 / 8400 + 1.3)) * (marketEvent(tick)?.mult ?? 1);
  return Math.round(m * 1000) / 1000;
}
// Franchise (Neues Spiel+): jede geschaffte Partie bringt dauerhaft +10 % Verkaufserlös für neue Partien
export const FRANCHISE_BONUS = 0.1;
export const FRANCHISE_MAX = 10;
// Karten: Form des Bananenbergs
export interface MapDef { id: string; name: string; desc: string }
export const MAPS: MapDef[] = [
  { id: 'berg', name: 'Bananenberg', desc: 'Ein großer Kegel in der Mitte – der Klassiker.' },
  { id: 'doppel', name: 'Zwillingshügel', desc: 'Zwei Hügel nebeneinander: mehr Platz für lange Linien.' },
  { id: 'krater', name: 'Vulkankrater', desc: 'Ein Ring mit leerem Krater in der Mitte.' },
  { id: 'kamm', name: 'Bergkamm', desc: 'Ein langer, schmaler Rücken quer durch die Halle.' },
];
// Szenarien: feste Aufgaben mit Zeitlimit (im normalen Spiel zusätzlich zu allem anderen)
export interface ScenarioDef { id: string; name: string; desc: string; limit: number; metric: 'sold' | 'revenue' | 'kw'; target: number }
export const SCENARIOS: ScenarioDef[] = [
  { id: 'sprint', name: 'Sprint', desc: 'Verkaufe 20.000 Bananen in 30 Minuten.', limit: 30 * 60, metric: 'sold', target: 20000 },
  { id: 'reich', name: 'Schnell reich', desc: 'Verdiene 5 Mio. $ in 40 Minuten.', limit: 40 * 60, metric: 'revenue', target: 5e6 },
  { id: 'strom', name: 'Stromnetz', desc: 'Baue in 25 Minuten ein Stromnetz mit 300 kW – ohne Mangel.', limit: 25 * 60, metric: 'kw', target: 300 },
];
// Tag und Nacht: ein Tag dauert 10 Minuten (0 = Mitternacht, 0,5 = Mittag; Start: Vormittag) – die Sim und die Grafik zeigen dieselbe Zeit
export const DAY_SECONDS = 600;
export const dayPhaseAt = (tick: number) => (0.34 + (tick * DT) / DAY_SECONDS) % 1;
export const daylightAt = (phase: number) => (phase <= 0.25 || phase >= 0.75 ? 0 : Math.sin(((phase - 0.25) / 0.5) * Math.PI));
// Stromverkauf: überschüssiger Strom bringt tagsüber Geld ($ pro kW und Sekunde bei vollem Sonnenstand)
export const POWER_SELL = 0.25;
export const MANAGER_COST = 80000;
// Anfang mit Handarbeit: Sammler und Drohnen erst nach so vielen Werkstatt-Upgrades (neue Spiele)
export const HAND_GATE = 3;
// Fabrik-Verkäufe bringen nur diesen Anteil des Wertes (Handverkauf bleibt voll) – Automatisierung zahlt sich langsamer aus
export const FACTORY_SALE = 0.5;   // Manager-Roboter: rüstet die Fabrik automatisch auf

// ---------------------------------------------------------------- Aufgaben & Erfolge
// Werden automatisch in der Simulation geprüft (jede Sekunde) und belohnt – auf allen Geräten gleich.
export type GoalMetric = 'handUp' | 'accu' | 'powerRev' | 'ports' | 'revenue' | 'bestProd' | 'sold' | 'peeled' | 'collectors' | 'factorySold' | 'belts' | 'machines' | 'bestStage' | 'income' | 'logistic' | 'mined' | 'buildings' | 'upgrades' | 'drones' | 'ingSpent' | 'flights' | 'fuel';
// ---------------------------------------------------------------- Stufenplan: der rote Faden durchs ganze Spiel
// Jede Stufe hat mehrere Ziele; sind alle erfüllt, gibt es eine Belohnung. Die letzte Stufe beendet das Spiel (Finale).
export interface PlanGoal { text: string; metric: GoalMetric; target: number }
export interface PlanStage { name: string; icon: string; desc: string; reward: number; goals: PlanGoal[] }
export const PLAN: PlanStage[] = [
  { name: 'Handarbeit', icon: '🖐', desc: 'Schäle von Hand und rüste deine Hände in der Werkstatt auf.', reward: 400, goals: [
    { text: 'Verkaufe 25 von Hand geschälte Bananen', metric: 'peeled', target: 25 },
    { text: 'Kaufe Hand-Upgrades in der Werkstatt', metric: 'handUp', target: 3 } ] },
  { name: 'Die erste Fabrik', icon: '🏭', desc: 'Sammler holen Bananen, Schäler und Bänder bringen sie zur Base.', reward: 4000, goals: [
    { text: 'Besitze 3 Sammelmaschinen', metric: 'collectors', target: 3 },
    { text: 'Besitze 2 Produktionsmaschinen', metric: 'machines', target: 2 },
    { text: 'Verlege 30 Förderbänder', metric: 'belts', target: 30 },
    { text: 'Verkaufe 1.000 Bananen', metric: 'sold', target: 1000 } ] },
  { name: 'Zutaten & Mischer', icon: '🥣', desc: 'Banane + eine Zutat: Chips, Brot und Nektar bringen ein Vielfaches.', reward: 100000, goals: [
    { text: 'Bestelle Zutaten (Zutaten-Lieferstation)', metric: 'ingSpent', target: 1 },
    { text: 'Stelle ein Stufe-1-Produkt her (Chips, Brot oder Nektar)', metric: 'bestProd', target: 20 },
    { text: 'Erreiche 1.000 $ pro Sekunde', metric: 'income', target: 1000 } ] },
  { name: 'Veredelung', icon: '🍫', desc: 'Der Veredler macht aus Stufe-1-Produkten Schoko-Chips, Kuchen und Riegel.', reward: 600000, goals: [
    { text: 'Stelle ein Stufe-2-Produkt her (Veredler)', metric: 'bestProd', target: 23 },
    { text: 'Rüste Gebäude insgesamt 20-mal auf', metric: 'upgrades', target: 20 },
    { text: 'Erreiche 10.000 $ pro Sekunde', metric: 'income', target: 10000 } ] },
  { name: 'Strom & Speicher', icon: '⚡', desc: 'Verkaufe Überschuss-Strom, speichere ihn in Akkus für die Nacht.', reward: 3000000, goals: [
    { text: 'Verdiene 5.000 $ mit Überschuss-Strom', metric: 'powerRev', target: 5000 },
    { text: 'Baue einen Akku-Speicher', metric: 'accu', target: 1 },
    { text: 'Besitze 3 Helfer-Drohnen', metric: 'drones', target: 3 } ] },
  { name: 'Weltweiter Export', icon: '✈', desc: 'Der Frachtflughafen bringt Luftfracht-Aufschläge und Kombo-Boni.', reward: 20000000, goals: [
    { text: 'Schicke 5 Frachtflüge los', metric: 'flights', target: 5 },
    { text: 'Erreiche 50.000 $ pro Sekunde', metric: 'income', target: 50000 } ] },
  { name: 'Fusion', icon: '⚛', desc: 'Plasma-Zellen, Fusions-Kerne und der Reaktor liefern gewaltigen Strom.', reward: 120000000, goals: [
    { text: 'Stelle eine Plasma-Zelle her (Plasma-Presse)', metric: 'bestProd', target: 26 },
    { text: 'Verbrenne 20 Fusions-Kerne im Reaktor', metric: 'fuel', target: 20 } ] },
  { name: 'Finale: Weltmarkt', icon: '🚀', desc: 'Baue den Bananen-Raumhafen und erreiche den großen Umsatz. Das Spiel ist erst zu Ende, wenn der ganze Bananenberg weg ist.', reward: 0, goals: [
    { text: 'Baue einen Bananen-Raumhafen', metric: 'ports', target: 1 },
    { text: 'Verbrenne 100 Fusions-Kerne im Reaktor', metric: 'fuel', target: 100 },
    { text: 'Erreiche 500.000.000 $ Gesamtumsatz', metric: 'revenue', target: 5e8 } ] },
];
export interface GoalDef { name: string; desc: string; metric: GoalMetric; target: number; reward: number }
export const GOALS: GoalDef[] = [
  { name: 'Erster Verkauf', desc: 'Verkaufe deine erste Banane.', metric: 'sold', target: 1, reward: 5 },
  { name: 'Schälprofi', desc: 'Verkaufe 25 von Hand geschälte Bananen.', metric: 'peeled', target: 25, reward: 25 },
  { name: 'Helfende Hand', desc: 'Baue deine erste Sammelmaschine.', metric: 'collectors', target: 1, reward: 20 },
  { name: 'Die Fabrik läuft', desc: 'Lass die Fabrik eine Banane verkaufen.', metric: 'factorySold', target: 1, reward: 30 },
  { name: 'Maschinenbauer', desc: 'Baue deine erste Produktionsmaschine.', metric: 'machines', target: 1, reward: 60 },
  { name: 'Bandwurm', desc: 'Verlege 25 Förderbänder.', metric: 'belts', target: 25, reward: 60 },
  { name: 'Tausendsassa', desc: 'Verkaufe 1.000 Bananen.', metric: 'sold', target: 1000, reward: 250 },
  { name: 'Aus dem Ofen', desc: 'Verkaufe eine gebackene Banane.', metric: 'bestStage', target: 3, reward: 400 },
  { name: 'Verkehrsplaner', desc: 'Baue einen Teiler, Verbinder, Filter oder eine Kreuzung.', metric: 'logistic', target: 1, reward: 300 },
  { name: 'Aufgerüstet', desc: 'Rüste Gebäude insgesamt 10-mal auf.', metric: 'upgrades', target: 10, reward: 800 },
  { name: 'Sammelleidenschaft', desc: 'Besitze 5 Sammelmaschinen.', metric: 'collectors', target: 5, reward: 1500 },
  { name: 'Geldmaschine', desc: 'Erreiche 100 $ pro Sekunde.', metric: 'income', target: 100, reward: 3000 },
  { name: 'Schokoladenseite', desc: 'Verkaufe eine schokolierte Banane.', metric: 'bestStage', target: 5, reward: 6000 },
  { name: 'Zehntausend', desc: 'Verkaufe 10.000 Bananen.', metric: 'sold', target: 10000, reward: 12000 },
  { name: 'Großbaustelle', desc: 'Besitze 40 Gebäude.', metric: 'buildings', target: 40, reward: 20000 },
  { name: 'Veredelt', desc: 'Verkaufe eine veredelte Banane.', metric: 'bestStage', target: 7, reward: 40000 },
  { name: 'Goldesel', desc: 'Erreiche 1.000 $ pro Sekunde.', metric: 'income', target: 1000, reward: 80000 },
  { name: 'Premium!', desc: 'Verkaufe ein Premium-Bananenprodukt.', metric: 'bestStage', target: 9, reward: 200000 },
  { name: 'Hunderttausend', desc: 'Verkaufe 100.000 Bananen.', metric: 'sold', target: 100000, reward: 300000 },
  { name: 'Bergfest', desc: 'Trage den halben Bananenberg ab.', metric: 'mined', target: 500000, reward: 750000 },
  { name: 'Fast geschafft', desc: 'Verkaufe 900.000 Bananen.', metric: 'sold', target: 900000, reward: 2000000 },
  // neue Aufgaben nur hinten anhängen (Spielstände merken sich die Nummern)
  { name: 'Roboter-Staffel', desc: 'Besitze 5 Helfer-Drohnen.', metric: 'drones', target: 5, reward: 2500 },
  { name: 'Zutat bestellt', desc: 'Bestelle die erste Zutat im Shop (Zutaten-Lieferstation).', metric: 'ingSpent', target: 1, reward: 4000 },
  { name: 'Luftfracht', desc: 'Schicke einen Frachtflug vom Flughafen los.', metric: 'flights', target: 1, reward: 150000 },
  { name: 'Fusion!', desc: 'Zünde den Fusionsreaktor mit einem Fusions-Bananen-Kern.', metric: 'fuel', target: 1, reward: 2000000 },
];

// LKW-Abholung: Sekunden zwischen zwei Abholungen pro Verkaufsstand-Typ
export const TRUCK_EVERY: Record<string, number> = { base: 20, sell1: 30, sell2: 24, sell3: 18, sell4: 12, port: 8 };

// ---------------------------------------------------------------- Level & Technologiebaum
/** Level steigt mit den verkauften Bananen (Level 2 nach 16, Level 5 nach 256, Level 10 nach 1.296, Level 50 nach 38.416) – je Level SKILL_POINTS Skillpunkte; Skill-Kosten halbiert, damit Freischalten nicht zu lange dauert */
export const LEVEL_K = 20;
/** Verkaufte Bananen, ab denen Level L erreicht ist (anfangs schnell, später langsamer) */
export const levelStart = (level: number) => LEVEL_K * (level - 1) * (level - 1);
export const SKILL_POINTS = 6;
/** Skillpunkte in Geld tauschen geht erst ab diesem Level (sonst überspringt man die Handarbeit) */
export const SP_CASH_LEVEL = 15;
export interface SkillNode { id: string; name: string; branch: string; cost: number; req?: string; unlocks: string[]; desc: string }
export const SKILL_BRANCHES: { id: string; name: string; icon: string }[] = [
  { id: 'make', name: 'Verarbeiten', icon: '🏭' }, { id: 'collect', name: 'Sammeln', icon: '🦾' }, { id: 'sell', name: 'Verkauf', icon: '💰' },
  { id: 'power', name: 'Strom', icon: '⚡' }, { id: 'logi', name: 'Logistik', icon: '📦' },
];
/** Von Anfang an baubar (neue Spiele) */
export const START_BUILDINGS = ['base','biogen', 'grab1', 'peeler', 'sell1', 'solarmini', 'splitter', 'merger'];
export const SKILLS: SkillNode[] = [
  { id: 'grab2', name: 'Doppelgreifarm', branch: 'collect', cost: 2, unlocks: ['grab2'], desc: 'Schneller sammeln.' },
  { id: 'vacuum', name: 'Bananensauger', branch: 'collect', cost: 3, req: 'grab2', unlocks: ['vacuum'], desc: 'Saugt Bananen im Radius.' },
  { id: 'robot', name: 'Sammelroboter', branch: 'collect', cost: 5, req: 'vacuum', unlocks: ['robot'], desc: 'Fährt selbst zu den Bananen.' },
  { id: 'tower', name: 'Saugturm', branch: 'collect', cost: 7, req: 'vacuum', unlocks: ['tower'], desc: 'Großer Sammelradius.' },
  { id: 'digger', name: 'Industrieller Bagger', branch: 'collect', cost: 8, req: 'robot', unlocks: ['digger'], desc: 'Gräbt große Mengen ab.' },
  { id: 'crane', name: 'Portalkran', branch: 'collect', cost: 12, req: 'digger', unlocks: ['crane'], desc: 'Riesiger Sammler.' },
  { id: 'mega', name: 'Mega-Sammler', branch: 'collect', cost: 15, req: 'crane', unlocks: ['mega'], desc: 'Gewaltige Entnahme.' },
  { id: 'wheel', name: 'Schaufelradbagger', branch: 'collect', cost: 20, req: 'mega', unlocks: ['wheel'], desc: 'Der größte Sammler.' },

  { id: 'cutter', name: 'Schneiden & Mixen', branch: 'make', cost: 2, unlocks: ['cutter', 'mixer'], desc: 'Schneidemaschine und Smoothie-Mixer.' },
  { id: 'fryer', name: 'Chips-Fritteuse', branch: 'make', cost: 2, req: 'cutter', unlocks: ['fryer'], desc: 'Chips: schnelles Geld.' },
  { id: 'oven', name: 'Backofen', branch: 'make', cost: 3, req: 'cutter', unlocks: ['oven'], desc: 'Gebackene Bananen.' },
  { id: 'caramel', name: 'Karamellisierer', branch: 'make', cost: 3, req: 'oven', unlocks: ['caramel'], desc: 'Karamell-Stufe.' },
  { id: 'choco', name: 'Schokoladenmaschine', branch: 'make', cost: 4, req: 'caramel', unlocks: ['choco'], desc: 'Schoko-Stufe.' },
  { id: 'glaze', name: 'Glasiermaschine', branch: 'make', cost: 5, req: 'choco', unlocks: ['glaze'], desc: 'Glasierte Bananen.' },
  { id: 'refine', name: 'Veredelungsmaschine', branch: 'make', cost: 6, req: 'glaze', unlocks: ['refine'], desc: 'Veredelte Bananen.' },
  { id: 'pack', name: 'Verpackungsmaschine', branch: 'make', cost: 8, req: 'refine', unlocks: ['pack'], desc: 'Verpackte Ware.' },
  { id: 'premium', name: 'Premium-Maschine', branch: 'make', cost: 10, req: 'pack', unlocks: ['premium'], desc: 'Premium-Bananen.' },
  { id: 'combo1', name: 'Schäl-Schneider', branch: 'make', cost: 2, req: 'cutter', unlocks: ['combo1'], desc: 'Kombi-Maschine: schält und schneidet.' },
  { id: 'combo2', name: 'Back-Straße', branch: 'make', cost: 4, req: 'caramel', unlocks: ['combo2'], desc: 'Kombi-Maschine: backen und karamellisieren.' },
  { id: 'combo3', name: 'Edel-Straße', branch: 'make', cost: 9, req: 'refine', unlocks: ['combo3'], desc: 'Kombi-Maschine: Schoko, Glasur, Veredelung.' },
  { id: 'combo4', name: 'Premium-Straße', branch: 'make', cost: 12, req: 'premium', unlocks: ['combo4'], desc: 'Kombi-Maschine: Verpacken und Premium.' },
  { id: 'blender', name: 'Zutaten-Mischer', branch: 'make', cost: 3, req: 'cutter', unlocks: ['blender'], desc: 'Banane + Zutat → Chips, Brot, Nektar.' },
  { id: 'refiner', name: 'Veredler', branch: 'make', cost: 7, req: 'blender', unlocks: ['refiner'], desc: 'Schoko-Chips, Kuchen, Riegel.' },
  { id: 'plasma', name: 'Plasma-Presse', branch: 'make', cost: 12, req: 'refiner', unlocks: ['plasma'], desc: 'Plasma-Bananenzelle.' },
  { id: 'synth', name: 'Kern-Synthese', branch: 'make', cost: 20, req: 'plasma', unlocks: ['synth'], desc: 'Fusions-Bananen-Kern.' },
  { id: 'works1', name: 'Bananenwerk', branch: 'make', cost: 9, req: 'oven', unlocks: ['works1'], desc: 'Großanlage: Roh → Gebacken.' },
  { id: 'works2', name: 'Süßwarenwerk', branch: 'make', cost: 15, req: 'works1', unlocks: ['works2'], desc: 'Großanlage: Gebacken → Glasiert.' },
  { id: 'works3', name: 'Veredelungswerk', branch: 'make', cost: 23, req: 'works2', unlocks: ['works3'], desc: 'Großanlage: Glasiert → Premium.' },
  { id: 'works4', name: 'Plasmawerk', branch: 'make', cost: 28, req: 'works3', unlocks: ['works4', 'fusion'], desc: 'Großanlage: Premium → Fusions-Kern. Schaltet auch den Fusionsreaktor frei.' },
  { id: 'reactor', name: 'Bananen-Fusionsreaktor', branch: 'make', cost: 30, req: 'works4', unlocks: ['reactor'], desc: 'Das Kraftwerk der Bananen – verwertet die Fusions-Kerne aus dem Plasmawerk.' },

  { id: 'sell2', name: 'Großhandel', branch: 'sell', cost: 2, unlocks: ['sell2'], desc: '50 Bananen/s verkaufen.' },
  { id: 'sell3', name: 'Exportzentrum', branch: 'sell', cost: 8, req: 'sell2', unlocks: ['sell3'], desc: '250 Bananen/s.' },
  { id: 'sell4', name: 'Globales Vertriebszentrum', branch: 'sell', cost: 15, req: 'sell3', unlocks: ['sell4'], desc: '1.000 Bananen/s.' },
  { id: 'port', name: 'Bananen-Raumhafen', branch: 'sell', cost: 23, req: 'sell4', unlocks: ['port'], desc: 'Raketen in die ganze Welt.' },
  { id: 'airport', name: 'Frachtflughafen', branch: 'sell', cost: 8, req: 'sell2', unlocks: ['airport'], desc: 'Fliegt Produkte aus.' },

  { id: 'solar', name: 'Solarfeld', branch: 'power', cost: 1, unlocks: ['solar'], desc: '30 kW tagsüber.' },
  { id: 'solarpark', name: 'Solarpark', branch: 'power', cost: 3, req: 'solar', unlocks: ['solarpark'], desc: 'Großer Solarpark.' },
  { id: 'battery', name: 'Akku-Speicher', branch: 'power', cost: 3, req: 'solar', unlocks: ['battery'], desc: 'Strom für die Nacht.' },
  { id: 'bigbattery', name: 'Großspeicher', branch: 'power', cost: 5, req: 'battery', unlocks: ['bigbattery'], desc: '100 kWh Speicher.' },
  { id: 'burner', name: 'Schalen-Kraftwerk', branch: 'power', cost: 4, req: 'solar', unlocks: ['burner'], desc: 'Strom aus Bananenschalen.' },
  { id: 'fusion', name: 'Fusionsreaktor', branch: 'power', cost: 20, req: 'burner', unlocks: ['fusion'], desc: 'Gewaltige Energie.' },

  { id: 'filter', name: 'Filter', branch: 'logi', cost: 1, unlocks: ['filter'], desc: 'Sortiert nach Stufe.' },
  { id: 'crossing', name: 'Kreuzung', branch: 'logi', cost: 2, unlocks: ['crossing'], desc: 'Bänder kreuzen.' },
  { id: 'tunnel', name: 'Tunnel', branch: 'logi', cost: 2, req: 'crossing', unlocks: ['tunnelIn', 'tunnelOut'], desc: 'Unter Gebäuden hindurch.' },
  { id: 'depot', name: 'Zutaten-Lieferstation', branch: 'logi', cost: 3, req: 'blender', unlocks: ['depot'], desc: 'Liefert Zutaten.' },
];

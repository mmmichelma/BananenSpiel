/*
 * Banana Mountain – Wirtschaftskette „Banane + 1 Zutat"
 *
 * Reine Daten, keine Logik und keine Grafik. Alles, was du am Wirtschaftssystem ändern willst,
 * steht in dieser Datei:
 *   · INGREDIENTS – die Zutaten aus dem Shop (Preis pro Stück, Freischaltkosten, Farbe)
 *   · PRODUCTS    – die neuen Bananen-Produkte (Wert pro Stück)
 *   · RECIPES     – welche Maschine aus welcher Banane + welcher Zutat was macht
 *   · AIRPORT     – Luftfracht: Chargengröße, Wartezeiten, Boni
 *   · FUSION      – Fusionsreaktor: Strom, Brenndauer pro Kern, Boni
 *
 * Grundregel: Jedes Rezept hat genau EINEN Bananen-Eingang (Port A, Hauptband) und genau EINE
 * Zutat (Port B, seitlicher Trichter). Zutaten werden an der Zutaten-Lieferstation aus dem Shop gekauft.
 *
 * Wichtig: Neue Zustände immer HINTEN anhängen (Spielstände speichern die Nummern).
 */

export interface IngredientDef {
  id: string;
  name: string;
  short: string;
  color: string;
  price: number;    // Preis pro Stück (wird beim Ausliefern abgebucht)
  unlock: number;   // einmalige Freischaltkosten im Shop (0 = von Anfang an verfügbar)
  tier: number;     // in welcher Stufe der Kette die Zutat gebraucht wird
  icon: string;
}

export interface ProductDef {
  id: string;
  name: string;
  short: string;
  color: string;
  value: number;    // Verkaufswert pro Stück
  tier: number;
  icon: string;
  fuel?: boolean;   // Reaktor-Brennstoff: kann nicht verkauft oder ausgeflogen werden
}

// Zustands-Nummern: 0–11 sind die bisherigen Stufen, danach kommen die Zutaten und die neuen Produkte
export const ING_BASE = 12;
export const PROD_BASE = 20;

export const INGREDIENTS: IngredientDef[] = [
  { id: 'oil', name: 'Frittieröl', short: 'Öl', color: '#e9d34a', price: 4, unlock: 0, tier: 1, icon: '🛢️' },
  { id: 'flour', name: 'Mehl', short: 'Mehl', color: '#f1ead7', price: 3, unlock: 0, tier: 1, icon: '🌾' },
  { id: 'milk', name: 'Milch', short: 'Milch', color: '#f4f8ff', price: 3, unlock: 0, tier: 1, icon: '🥛' },
  { id: 'choc', name: 'Flüssigschokolade', short: 'Schoko', color: '#5a321b', price: 22, unlock: 15000, tier: 2, icon: '🍫' },
  { id: 'caramel', name: 'Karamell', short: 'Karamell', color: '#d9822b', price: 18, unlock: 15000, tier: 2, icon: '🍮' },
  { id: 'nut', name: 'Nuss-Extrakt', short: 'Nuss', color: '#a8743a', price: 26, unlock: 20000, tier: 2, icon: '🥜' },
  { id: 'catalyst', name: 'Katalysator', short: 'Katalysator', color: '#38e0b0', price: 220, unlock: 400000, tier: 3, icon: '⚗️' },
  { id: 'helium', name: 'Flüssig-Helium', short: 'Helium', color: '#6fb8ff', price: 2400, unlock: 6000000, tier: 4, icon: '❄️' },
];

export const PRODUCTS: ProductDef[] = [
  // Stufe 1 – Basis-Verarbeitung
  { id: 'crisps', name: 'Knusper-Chips', short: 'Knusper', color: '#f2c94c', value: 30, tier: 1, icon: '🍟' },
  { id: 'bread', name: 'Bananenbrot', short: 'Brot', color: '#b9824a', value: 26, tier: 1, icon: '🍞' },
  { id: 'nectar', name: 'Bananen-Nektar', short: 'Nektar', color: '#f7d8a0', value: 20, tier: 1, icon: '🧃' },
  // Stufe 2 – Veredelung
  { id: 'chocCrisps', name: 'Schoko-Bananenchips', short: 'Schoko-Chips', color: '#6b3a22', value: 110, tier: 2, icon: '🍫' },
  { id: 'cake', name: 'Karamell-Bananenkuchen', short: 'Kuchen', color: '#d98a3a', value: 120, tier: 2, icon: '🍰' },
  { id: 'bar', name: 'Bananen-Proteinriegel', short: 'Riegel', color: '#8a5a2a', value: 125, tier: 2, icon: '💪' },
  // Stufe 3 – Fusions-Vorstufe
  { id: 'plasma', name: 'Plasma-Bananenzelle', short: 'Plasma-Zelle', color: '#37e6c8', value: 700, tier: 3, icon: '🔋' },
  // Stufe 4 – Finale: Brennstoff für den Fusionsreaktor
  { id: 'core', name: 'Fusions-Bananen-Kern', short: 'Fusions-Kern', color: '#9b5cff', value: 4000, tier: 4, icon: '⚛️', fuel: true },
  // Stufe 5 – aus dem Bananen-Fusionsreaktor: wird nur am Bananen-Raumhafen verkauft
  { id: 'star', name: 'Sternen-Banane', short: 'Sternen-Banane', color: '#ffe066', value: 12000, tier: 4, icon: '🌟' },
];

// Zustands-Nummern der Produkte (nach PRODUCTS-Reihenfolge)
export const S = {
  crisps: PROD_BASE, bread: PROD_BASE + 1, nectar: PROD_BASE + 2,
  chocCrisps: PROD_BASE + 3, cake: PROD_BASE + 4, bar: PROD_BASE + 5,
  plasma: PROD_BASE + 6, core: PROD_BASE + 7, star: PROD_BASE + 8,
  // bisherige Stufen, die als Banane-Eingang dienen
  peeled: 1, sliced: 2,
} as const;
export const ING = Object.fromEntries(INGREDIENTS.map((g, i) => [g.id, ING_BASE + i])) as Record<string, number>;

export interface Recipe {
  machine: string;  // Gebäude-ID
  banana: number;   // Bananen-Eingang (Port A, Hauptband)
  ing: number;      // die eine Zutat (Port B, Seitentrichter)
  out: number;      // Ergebnis
}

export const RECIPES: Recipe[] = [
  // Stufe 1: Zutaten-Mischer – Banane + 1 Basis-Zutat
  { machine: 'blender', banana: S.sliced, ing: ING.oil, out: S.crisps },
  { machine: 'blender', banana: S.peeled, ing: ING.flour, out: S.bread },
  { machine: 'blender', banana: S.peeled, ing: ING.milk, out: S.nectar },
  // Stufe 2: Veredler – Produkt der Stufe 1 (oder Püree) + 1 Veredelungs-Zutat
  { machine: 'refiner', banana: S.crisps, ing: ING.choc, out: S.chocCrisps },
  { machine: 'refiner', banana: S.bread, ing: ING.caramel, out: S.cake },
  { machine: 'refiner', banana: S.peeled, ing: ING.nut, out: S.bar },
  // Stufe 3: Plasma-Presse – veredelte Banane + Katalysator
  { machine: 'plasma', banana: S.chocCrisps, ing: ING.catalyst, out: S.plasma },
  { machine: 'plasma', banana: S.cake, ing: ING.catalyst, out: S.plasma },
  { machine: 'plasma', banana: S.bar, ing: ING.catalyst, out: S.plasma },
  // Stufe 4: Kern-Synthese – Plasma-Zelle + Helium = Fusions-Kern
  { machine: 'synth', banana: S.plasma, ing: ING.helium, out: S.core },
];

/** Wie viele Stück einer Zutat eine Maschine höchstens im Trichter hält */
export const ING_BUFFER = 6;

// ---------------------------------------------------------------- Flughafen
export const AIRPORT = {
  capacity: 500,        // so viele Stück passen in einen Flug
  terminalCap: 1500,     // Frachtterminal: Lager am Boden, bis die Maschine wieder da ist
  minValue: 9,          // nur hochwertige Ware wird ausgeflogen (Wert pro Stück)
  maxWait: 50,          // Sekunden: spätestens dann startet auch eine nicht volle Maschine (wenn Fracht da ist)
  minLoad: 12,          // …aber mindestens so viele Stück
  takeoff: 3,           // Sekunden: Rollen und Abheben
  away: 8,             // Sekunden unterwegs
  landing: 4,           // Sekunden: Landeanflug und Ausrollen
  priceMult: 1.25,      // Luftfracht-Aufschlag auf den Preis
  comboPerType: 0.12,   // Kombo-Bonus je zusätzlicher Produktsorte an Bord
  comboMaxTypes: 6,     // …bis zu dieser Anzahl zusätzlicher Sorten
  fullLoad: 0.15,       // Bonus für einen komplett vollen Flug
};

// ---------------------------------------------------------------- Fusionsreaktor
export const FUSION = {
  hopper: 12,         // Fusions-Kerne, die der Reaktor bevorraten kann
  coreSecs: 20,       // so lange brennt ein Kern
  kw: 6000,           // erzeugter Strom, solange ein Kern brennt
  valueBonus: 0.5,    // +50 % Verkaufserlös, solange mindestens ein Reaktor brennt
  speedBonus: 0.25,   // +25 % Tempo für alle Sammler und Maschinen
};

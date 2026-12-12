import { describe, it, expect } from 'vitest';
import { Sim, tileIndex, Item } from '../src/sim/sim';
import { TOTAL, MAP_W, PILE_CX, PILE_CY, SIM_HZ, STAGES, isIngredient, levelStart, SKILL_POINTS, SP_CASH_LEVEL } from '../src/sim/defs';
import { AIRPORT, FUSION, RECIPES, INGREDIENTS, PRODUCTS, ING, S } from '../src/sim/recipes';
import { validCmd, applyCmd } from '../src/sim/commands';

function run(sim: Sim, seconds: number) {
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    sim.step();
    if (i % 10 === 0) expect(sim.audit().total).toBe(TOTAL);
  }
}
function eastEdge(sim: Sim) {
  let maxX = 0;
  for (let x = 0; x < MAP_W; x++) if (sim.pile[tileIndex(x, PILE_CY)] || sim.pile[tileIndex(x, PILE_CY - 1)]) maxX = x;
  return maxX + 1;
}
// Eine echte Banane aus dem Berg in die Fabrik holen (Bilanz bleibt exakt) und als Zustand s in ein Gebäude legen
function inject(sim: Sim, target: { inBuf: Item[] }, s: number, n: number) {
  for (let i = 0; i < n; i++) {
    const tile = sim.nearestPileTile(eastEdge(sim) - 2, PILE_CY, 40);
    expect((sim as unknown as { takeFromTile(t: number): boolean }).takeFromTile(tile)).toBe(true);
    sim.inFactory++;
    target.inBuf.push({ s, q: 1, p: 0, dp: 0 });
  }
}

describe('Rezepte (Banane + 1 Zutat)', () => {
  it('jedes Rezept hat genau eine Zutat, gültige Zustände und steigenden Wert', () => {
    for (const r of RECIPES) {
      expect(isIngredient(r.ing)).toBe(true);
      expect(isIngredient(r.banana)).toBe(false);
      expect(isIngredient(r.out)).toBe(false);
      expect(STAGES[r.out].value).toBeGreaterThan(STAGES[r.banana].value);
    }
    expect(STAGES.length).toBe(20 + PRODUCTS.length);
    expect(INGREDIENTS.length).toBe(8);
  });

  it('Kette: Berg → Schäler → Mischer (+ Mehl aus der Lieferstation) → Verkauf, Bilanz bleibt exakt', () => {
    const sim = Sim.newGame();
    sim.stats.reqPower = false;
    sim.money = 1e7;
    const x = eastEdge(sim), y = PILE_CY - 1;
    expect(sim.place('grab1', x, y, 0)).toBeTruthy();
    for (let i = 2; i <= 4; i++) sim.placeBelt(x + i, y + 1, 0, 0);
    expect(sim.place('peeler', x + 5, y, 0)).toBeTruthy();
    sim.placeBelt(x + 7, y + 1, 0, 0);                 // Peeler → Mischer, Port A (Hauptzeile)
    const blender = sim.place('blender', x + 8, y, 0)!;
    expect(blender).toBeTruthy();
    const depot = sim.place('depot', x + 5, y - 3, 0)!; // Lieferstation → Seitentrichter
    expect(depot).toBeTruthy();
    sim.setFilter(depot.id, ING.flour);
    sim.placeBelt(x + 7, y - 2, 1, 0); sim.placeBelt(x + 7, y - 1, 1, 0); sim.placeBelt(x + 7, y, 0, 0);
    sim.placeBelt(x + 10, y + 1, 0, 0);
    expect(sim.place('sell1', x + 11, y, 0)).toBeTruthy();
    run(sim, 150);
    expect(sim.stats.ingSpent ?? 0).toBeGreaterThan(0);
    expect(blender.processed).toBeGreaterThan(0);
    expect(sim.factoryByStage()[S.bread] + sim.stats.sold).toBeGreaterThan(0);
    // Bananenbrot (26) bringt klar mehr als geschälte Banane (3)
    expect(sim.stats.soldValue / Math.max(1, sim.stats.sold)).toBeGreaterThan(10);
    // Zutaten werden nie als Banane gezählt oder verkauft
    expect(sim.audit().total).toBe(TOTAL);
  });

  it('Port A nimmt keine Zutaten, Port B keine Bananen; falsche Zutat wird abgelehnt', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const x = eastEdge(sim) + 3, y = PILE_CY - 8;
    const m = sim.place('blender', x, y, 0)!;
    const acc = (it: Item, row: number) => (sim as unknown as { buildingAccept(b: unknown, it: Item, d: number, x: number, y: number): boolean }).buildingAccept(m, it, 0, x, y + row);
    const mk = (s: number): Item => ({ s, q: 1, p: 0, dp: 0 });
    expect(acc(mk(1), 1)).toBe(true);        // geschält → Hauptzeile
    expect(acc(mk(ING.flour), 1)).toBe(false); // Zutat → Hauptzeile: nein
    expect(acc(mk(ING.flour), 0)).toBe(true);  // Mehl → Trichter
    expect(acc(mk(1), 0)).toBe(false);         // Banane → Trichter: nein
    expect(acc(mk(ING.choc), 0)).toBe(false);  // Schokolade passt nicht zum Mischer
    expect(acc(mk(0), 1)).toBe(false);         // rohe Banane hat kein Rezept im Mischer
  });

  it('Zutaten gesperrt, bis sie im Shop freigeschaltet sind; Freischalten kostet einmalig', () => {
    const sim = Sim.newGame();
    expect(sim.ingUnlocked(ING.flour)).toBe(true);
    expect(sim.ingUnlocked(ING.choc)).toBe(false);
    expect(sim.unlockIng(ING.choc)).toBe(false);   // zu wenig Geld
    sim.money = 100000;
    expect(sim.unlockIng(ING.choc)).toBe(true);
    expect(sim.ingUnlocked(ING.choc)).toBe(true);
    expect(sim.money).toBe(100000 - INGREDIENTS[3].unlock);
    expect(sim.unlockIng(ING.choc)).toBe(false);   // nicht doppelt
    expect(validCmd({ k: 'unlockIng', stage: ING.helium })).toBe(true);
    expect(applyCmd(sim, 'me', { k: 'unlockIng', stage: ING.helium })).toBe(false);
  });

  it('Spielstand mit Zutaten, Flughafen und Reaktor lässt sich speichern und laden', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    const x = eastEdge(sim) + 3;
    const depot = sim.place('depot', x, PILE_CY - 8, 0)!;
    sim.setFilter(depot.id, ING.oil);
    sim.place('airport', x, PILE_CY + 8, 0);
    sim.place('fusion', x + 30, PILE_CY - 8, 0);
    depot.outBuf.push({ s: ING.oil, q: 1, p: 0, dp: 0 });
    run(sim, 5);
    const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
    expect(copy.audit().total).toBe(TOTAL);
    expect(copy.buildingList().map((b) => b.type).sort()).toEqual(sim.buildingList().map((b) => b.type).sort());
  });
});

describe('Flughafen', () => {
  it('startet nach der Wartezeit, rechnet Luftfracht + Kombo-Bonus ab und fliegt wieder zurück', () => {
    const sim = Sim.newGame();
    sim.stats.reqPower = false;
    sim.marketOn = false;
    sim.money = 1e9;
    const ap = sim.place('airport', eastEdge(sim) + 3, PILE_CY + 8, 0)!;
    expect(ap).toBeTruthy();
    // 3 Sorten à 20 Stück
    inject(sim, ap, S.crisps, 20); inject(sim, ap, S.bread, 20); inject(sim, ap, S.cake, 20);
    const before = sim.money;
    run(sim, AIRPORT.maxWait + 3);
    expect(sim.stats.airFlights).toBe(1);
    expect(ap.air!.phase).toBeGreaterThan(0);
    expect(ap.air!.n).toBe(60);
    expect(ap.air!.types).toBe(3);
    const plain = 20 * (STAGES[S.crisps].value + STAGES[S.bread].value + STAGES[S.cake].value);
    const expected = plain * AIRPORT.priceMult * (1 + 2 * AIRPORT.comboPerType);
    expect(sim.stats.airRevenue!).toBeGreaterThan(expected * 0.99);
    expect(sim.stats.airRevenue!).toBeLessThan(expected * 1.01 + 1);
    expect(sim.money).toBeGreaterThan(before);
    expect(sim.stats.sold).toBe(60);
    // Maschine ist unterwegs und landet wieder
    run(sim, AIRPORT.takeoff + AIRPORT.away + AIRPORT.landing + 1);
    expect(ap.air!.phase).toBe(0);
  });

  it('nimmt keine billige Ware und keinen Brennstoff', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    const ap = sim.place('airport', eastEdge(sim) + 3, PILE_CY + 8, 0)!;
    const mk = (s: number): Item => ({ s, q: 1, p: 0, dp: 0 });
    const acc = (it: Item) => (sim as unknown as { buildingAccept(b: unknown, it: Item, d: number): boolean }).buildingAccept(ap, it, 0);
    expect(acc(mk(0))).toBe(false);
    expect(acc(mk(1))).toBe(false);
    expect(acc(mk(ING.oil))).toBe(false);
    expect(acc(mk(S.core))).toBe(false);
    expect(acc(mk(S.bread))).toBe(true);
    expect(acc(mk(9))).toBe(true);
  });

  it('voller Flug startet sofort', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    const ap = sim.place('airport', eastEdge(sim) + 3, PILE_CY + 8, 0)!;
    inject(sim, ap, S.bar, AIRPORT.capacity);
    run(sim, 2);
    expect(sim.stats.airFlights).toBe(1);
    expect(ap.air!.n).toBe(AIRPORT.capacity);
  });
});

describe('Fusionsreaktor', () => {
  it('liefert wie die anderen Kraftwerke ständig Strom, ohne Brennstoff', () => {
    const sim = Sim.newGame();
    sim.stats.reqPower = true;
    sim.money = 1e9;
    sim.recalcPower();
    const base = sim.power.supply;
    const f = sim.place('fusion', eastEdge(sim) + 3, PILE_CY + 8, 0)!;
    expect(f).toBeTruthy();
    run(sim, 3);
    sim.recalcPower();
    expect(sim.power.supply).toBe(base + FUSION.kw);
    expect(f.status).toBe('working');
    run(sim, 60);
    sim.recalcPower();
    expect(sim.power.supply).toBe(base + FUSION.kw); // läuft weiter, ganz ohne Kerne
  });

  it('nimmt nichts an', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    const f = sim.place('fusion', eastEdge(sim) + 3, PILE_CY + 8, 0)!;
    const acc = (s: number) => (sim as unknown as { buildingAccept(b: unknown, it: Item, d: number): boolean }).buildingAccept(f, { s, q: 1, p: 0, dp: 0 }, 0);
    expect(acc(S.core)).toBe(false);
    expect(acc(9)).toBe(false);
  });
});

describe('Handarbeit zuerst', () => {
  it('Sammler und Drohnen erst nach 3 Hand-Upgrades', () => {
    const sim = Sim.newGame();
    sim.stats.handGate = true;
    sim.money = 1e6;
    const x = eastEdge(sim), y = PILE_CY - 1;
    expect(sim.place('grab1', x, y, 0)).toBeNull();
    expect(sim.buyDrone()).toBe(false);
    expect(sim.buyManualUpgrade('finger')).toBe(true);
    expect(sim.buyManualUpgrade('strips')).toBe(true);
    expect(sim.place('grab1', x, y, 0)).toBeNull();
    expect(sim.buyManualUpgrade('hands')).toBe(true);
    expect(sim.handLocked).toBe(false);
    expect(sim.place('grab1', x, y, 0)).toBeTruthy();
  });
});

describe('Verkaufsstände und der gelbe Ring', () => {
  it('nicht im Kreis um den Berg – weder bauen, verschieben noch einfügen', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    const inside = { x: PILE_CX + 33, y: PILE_CY - 1 };                // im Ring (Radius ≈ 35,5), aber hinter dem Bergrand
    const outside = { x: PILE_CX + 40, y: PILE_CY - 1 };
    for (const t of ['sell1', 'sell2', 'sell3', 'sell4', 'port']) {
      expect(sim.canPlace(t, inside.x, inside.y, 0)).toBe(false);
      expect(sim.place(t, inside.x, inside.y, 0)).toBeNull();
    }
    const ok = sim.place('sell1', outside.x, outside.y, 0);
    expect(ok).toBeTruthy();
    expect(sim.move(ok!.id, inside.x, inside.y, 0)).toBe(false);
    // Einfügen: Bauplan mit Verkaufsstand im Ring wird abgelehnt
    const bp = { w: 2, h: 2, entries: [{ belt: false, type: 'sell1', dx: 0, dy: 0, dir: 0 }] };
    expect(sim.blueprintValid(bp, inside.x, inside.y)).toBe(false);
    expect(sim.paste(bp, inside.x, inside.y)).toBe(false);
  });
});

describe('Alle Förderbänder auf einmal verbessern', () => {
  it('Bänder und Teiler werden besser, Gebäude bleiben auf ihrer Stufe, Kosten stimmen', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    const x = eastEdge(sim) + 3, y = PILE_CY - 5;
    for (let i = 0; i < 6; i++) sim.placeBelt(x + i, y, 0, 0);
    const sp = sim.place('splitter', x + 6, y, 0)!;
    const peeler = sim.place('peeler', x + 8, y - 3, 0)!;
    const lvl0 = peeler.level;
    const cost = sim.beltUpgradeAllCost(2);
    expect(cost).toBeGreaterThan(0);
    expect(sim.beltUpgradeAllCount(2)).toBe(7);
    const m0 = sim.money;
    expect(sim.upgradeAllBelts(2)).toBe(true);
    expect(m0 - sim.money).toBeCloseTo(cost);
    for (const e of sim.ents.values()) if (e.kind === 'belt') expect(e.tier).toBe(2);
    expect(sp.level).toBe(3);
    expect(peeler.level).toBe(lvl0);
    expect(sim.beltUpgradeAllCost(2)).toBe(0);      // nichts mehr zu tun
    expect(sim.upgradeAllBelts(2)).toBe(false);
    sim.money = 0;
    expect(sim.upgradeAllBelts(3)).toBe(false);     // zu wenig Geld: nichts passiert
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Strom-Verkauf', () => {
  it('Überschuss bringt tagsüber Geld, nachts weniger, Mangel nichts', async () => {
    const { dayPhaseAt, daylightAt, POWER_SELL, DT } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.stats.reqPower = true; sim.stats.freeStore = 0;
    sim.marketOn = false;
    sim.money = 1e9;
    sim.place('burner', eastEdge(sim) + 3, PILE_CY - 12, 0);   // 400 kW, kein Verbrauch
    sim.recalcPower();
    expect(sim.power.supply).toBe(400);
    // Mittag
    sim.tick = Math.round(((0.5 - 0.34) * 600) / DT);
    expect(daylightAt(dayPhaseAt(sim.tick))).toBeGreaterThan(0.95);
    const m0 = sim.money;
    for (let i = 0; i < 20 * 10; i++) { sim.step(); sim.tick = Math.round(((0.5 - 0.34) * 600) / DT); }
    expect(sim.money - m0).toBeGreaterThan(400 * POWER_SELL * 10 * 0.55);
    expect(sim.money - m0).toBeLessThan(400 * POWER_SELL * 10 * 0.7);
    expect(sim.stats.powerRevenue ?? 0).toBeGreaterThan(0);
    // Mitternacht
    sim.tick = Math.round(((1 - 0.34) * 600) / DT);
    expect(daylightAt(dayPhaseAt(sim.tick))).toBe(0);
    const m1 = sim.stats.powerRevenue ?? 0;
    for (let i = 0; i < 20 * 5; i++) { sim.step(); sim.tick = Math.round(((1 - 0.34) * 600) / DT); }
    const gain = (sim.stats.powerRevenue ?? 0) - m1;
    expect(gain).toBeGreaterThan(400 * POWER_SELL * 5 * 1.8);
    expect(gain).toBeLessThan(400 * POWER_SELL * 5 * 2.2);
  });

  it('Solar liefert nachts nichts, ein Akku füllt sich am Tag und überbrückt die Nacht', async () => {
    const { DT } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.stats.reqPower = true;
    sim.marketOn = false;
    sim.money = 1e9;
    const x = eastEdge(sim) + 3;
    sim.place('solarpark', x, PILE_CY - 12, 0);
    sim.place('solarpark', x + 6, PILE_CY - 12, 0);
    sim.place('battery', x, PILE_CY - 20, 0);
    sim.place('grab1', x + 10, PILE_CY - 1, 0);   // braucht Strom
    sim.recalcPower();
    const night = Math.round(((1 - 0.34) * 600) / DT), noon = Math.round(((0.5 - 0.34) * 600) / DT);
    sim.tick = night; sim.recalcPower();
    expect(sim.power.supply).toBe(0);
    sim.tick = noon;
    for (let i = 0; i < 20 * 30; i++) { sim.step(); sim.tick = noon; }
    expect(sim.stats.battery ?? 0).toBeGreaterThan(0.02);
    const full = sim.stats.battery ?? 0;
    sim.tick = night;
    for (let i = 0; i < 20 * 5; i++) { sim.step(); sim.tick = night; }
    expect(sim.power.factor).toBe(1);               // Akku trägt die Maschine
    expect(sim.stats.battery ?? 0).toBeLessThan(full);
  });
});

describe('Drohnen ausschalten', () => {
  it('ausgeschaltete Drohnen holen keine neuen Bananen', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    expect(applyCmd(sim, 'me', { k: 'drone' })).toBe(true);
    run(sim, 20);
    expect(sim.stats.droneSold ?? 0).toBeGreaterThan(0);
    expect(applyCmd(sim, 'me', { k: 'dronesOff', off: true })).toBe(true);
    run(sim, 10);                                  // laufende Lieferung wird fertig
    const sold = sim.stats.droneSold ?? 0, left = sim.pileRemaining;
    run(sim, 20);
    expect(sim.stats.droneSold ?? 0).toBe(sold);
    expect(sim.pileRemaining).toBe(left);
    applyCmd(sim, 'me', { k: 'dronesOff', off: false });
    run(sim, 20);
    expect(sim.stats.droneSold ?? 0).toBeGreaterThan(sold);
  });
});

describe('Stufenplan und Finale', () => {
  it('die letzte Stufe löst das Finale aus – das Spiel geht aber weiter', async () => {
    const { PLAN } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    expect(sim.planStage()).toBe(0);
    expect(sim.finished).toBe(false);
    sim.stats.plan = (1 << (PLAN.length - 1)) - 1;          // Stufen 1-7 geschafft
    expect(sim.planStage()).toBe(PLAN.length - 1);
    sim.money = 1e12;
    expect(sim.place('port', 20, 20, 0)).toBeTruthy();       // Raumhafen
    sim.stats.fuelBurned = 100;
    sim.stats.revenue = 5e8;
    run(sim, 3);
    expect(sim.planDone(PLAN.length - 1)).toBe(true);
    expect(sim.finished).toBe(false);
    expect(sim.stats.finale).toBe(true);
    expect(sim.planEvents.length).toBeGreaterThan(0);
  });
  it('Stufen werden nur der Reihe nach geschafft', () => {
    const sim = Sim.newGame();
    sim.stats.fuelBurned = 1000; sim.stats.revenue = 1e10; sim.stats.bestProd = 27;
    run(sim, 3);
    expect(sim.planStage()).toBe(0);
  });
});

it('Level 2: 10 Mio Bananen, Audit stimmt, Speichern/Laden', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { TOTAL_L2 } = await import('../src/sim/defs');
  const sim = Sim.newGame('berg', '', 2);
  expect(sim.total).toBe(TOTAL_L2);
  expect(sim.audit().total).toBe(TOTAL_L2);
  const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  expect(copy.total).toBe(TOTAL_L2);
  expect(copy.audit().total).toBe(TOTAL_L2);
});

it('Alte Spielstände: Verkaufsstand im gelben Ring wird entfernt', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { PILE_CX, PILE_CY, PILE_R } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.money = 1e6;
  const st = sim.place('sell1', PILE_CX + 60, PILE_CY + 40, 0)!;
  expect(st).toBeTruthy();
  const data = JSON.parse(JSON.stringify(sim.serialize()));
  const rec = data.ents.find((e: any) => e.id === st.id);
  rec.x = PILE_CX + PILE_R + 1; rec.y = PILE_CY;
  const copy = Sim.deserialize(data);
  expect(copy.buildingList().some((b) => b.type === 'sell1')).toBe(false);
});

it('Level & Skilltree: Gebäude gesperrt bis zum Freischalten', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { applyCmd, validCmd } = await import('../src/sim/commands');
  const { PILE_CX, PILE_CY } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.stats.skillGate = true;
  sim.money = 1e7;
  const X = PILE_CX + 45, Y = PILE_CY + 5;
  expect(validCmd({ k: 'skill', id: 'grab2' })).toBe(true);
  expect(sim.place('grab2', X, Y, 0)).toBeNull();          // gesperrt
  expect(sim.place('sell1', X, Y + 8, 0)).toBeTruthy();    // Startgebäude
  expect(applyCmd(sim, 'me', { k: 'skill', id: 'grab2' })).toBe(false); // keine Skillpunkte
  sim.stats.sold = levelStart(2);                           // Level 2 → SKILL_POINTS Punkte
  expect(sim.playerLevel).toBe(2);
  expect(sim.skillPoints).toBe(SKILL_POINTS);
  expect(applyCmd(sim, 'me', { k: 'skill', id: 'vacuum' })).toBe(false); // Voraussetzung fehlt
  expect(applyCmd(sim, 'me', { k: 'skill', id: 'grab2' })).toBe(true);
  expect(sim.skillPoints).toBe(SKILL_POINTS - 2);
  expect(sim.place('grab2', X, Y, 0)).toBeTruthy();
  sim.stats.sold = 0; sim.stats.skills = [...(sim.stats.skills ?? [])]; // Bilanz wieder stimmig
  const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  expect(copy.isUnlocked('grab2')).toBe(true);
  expect(copy.isUnlocked('vacuum')).toBe(false);
});

it('Die Base lässt sich nicht in den gelben Ring verschieben', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { PILE_CX, PILE_CY, PILE_R } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  const base = sim.buildingList().find((b) => b.type === 'base')!;
  expect(sim.move(base.id, PILE_CX - 2, PILE_CY + PILE_R + 2, 0)).toBe(false);
  expect(sim.move(base.id, PILE_CX + 20, PILE_CY + PILE_R + 14, 0)).toBe(true);
  expect(Sim.newGame('krater').buildingList().some((b) => b.type === 'base')).toBe(true);
});

it('Start-Speicher: 50 kWh ohne Akku-Gebäude, lädt mit Solar', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { PILE_CX, PILE_CY, SIM_HZ } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.stats.reqPower = true; sim.stats.freeStore = 50;
  sim.money = 1e6;
  expect(sim.place('solar', PILE_CX + 45, PILE_CY + 10, 0)).toBeTruthy();
  sim.recalcPower();
  expect(sim.batteryCap).toBe(50);
  for (let i = 0; i < SIM_HZ * 120; i++) sim.step();
  expect(sim.stats.battery ?? 0).toBeGreaterThan(0);
  expect(sim.stats.battery ?? 0).toBeLessThanOrEqual(50);
});

it('Start-Speicher lädt tagsüber nach, wenn er nicht voll ist', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { PILE_CX, PILE_CY, SIM_HZ } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.stats.reqPower = true; sim.stats.freeStore = 50; sim.money = 1e6;
  sim.place('solar', PILE_CX + 45, PILE_CY + 10, 0);
  sim.step(); sim.stats.battery = 10;
  for (let i = 0; i < SIM_HZ * 60; i++) sim.step();
  expect(sim.stats.battery!).toBeGreaterThan(10);
});

it('Bau-Manager: baut nichts Neues, schiebt aber leergeräumte Sammler samt Band an den Berg', async () => {
  const { Sim, tileIndex } = await import('../src/sim/sim');
  const { applyCmd, validCmd } = await import('../src/sim/commands');
  const { SIM_HZ, TOTAL, PILE_CX, PILE_CY } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.money = 500000;
  expect(validCmd({ k: 'builder' })).toBe(true);
  expect(applyCmd(sim, 'me', { k: 'builder' })).toBe(true);
  expect(sim.money).toBe(420000);
  expect(applyCmd(sim, 'me', { k: 'builder' })).toBe(false);
  // Ohne Sammler passiert nichts
  for (let i = 0; i < SIM_HZ * 12; i++) sim.step();
  expect(sim.buildingList().filter((b) => b.type === 'grab1').length).toBe(0);
  // Einen Sammler samt Band von Hand setzen (Planer des Managers benutzen)
  const plan = (sim as any).planCollectorSite('grab1');
  expect(plan).toBeTruthy();
  const col = sim.place('grab1', plan.x, plan.y, plan.dir)!;
  for (const q of plan.path) sim.placeBelt(q.x, q.y, q.dir, 0);
  for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
  expect(sim.stats.grabbed).toBeGreaterThan(0);
  const beltsBefore = [...sim.ents.values()].filter((e) => e.kind === 'belt').length;
  const oldCells = new Set(plan.path.map((q: any) => q.i));
  const mid = tileIndex(PILE_CX, PILE_CY);
  for (let y = col.y - 9; y <= col.y + 10; y++) for (let x = col.x - 9; x <= col.x + 10; x++) {
    const i = tileIndex(x, y);
    if (sim.pile[i] && Math.hypot(x - col.x, y - col.y) < 9) { sim.pile[mid] += sim.pile[i]; sim.pile[i] = 0; }
  }
  sim.recountPile();
  for (const b of sim.buildingList()) b.radTiles = null;
  for (let i = 0; i < SIM_HZ * 12; i++) sim.step();
  expect(sim.stats.bm!.moved ?? 0).toBeGreaterThan(0);
  expect(sim.get(col.id)).toBeUndefined();                                    // alter Platz ist leer
  expect(sim.buildingList().filter((b) => b.type === 'grab1').length).toBe(1); // es gibt weiterhin genau einen Sammler
  expect(sim.audit().total).toBe(TOTAL);
  // das alte Band bleibt stehen, es kommt nur ein Stück dazu; der Sammler sitzt näher an der Bergmitte
  expect([...sim.ents.values()].filter((e) => e.kind === 'belt').length).toBeGreaterThanOrEqual(beltsBefore);
  const nb = sim.buildingList().find((b) => b.type === 'grab1')!;
  expect(Math.hypot(nb.x - PILE_CX, nb.y - PILE_CY)).toBeLessThan(Math.hypot(col.x - PILE_CX, col.y - PILE_CY));
  // er hängt wieder an genau seinem alten Band
  const { outputCell } = await import('../src/sim/sim');
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  let [cx, cy] = outputCell(nb); let hit = false;
  for (let k = 0; k < 400 && !hit; k++) {
    const e: any = sim.entAt(cx, cy); if (!e || e.kind !== 'belt') break;
    if (oldCells.has(tileIndex(cx, cy))) hit = true;
    cx += DX[e.dir]; cy += DY[e.dir];
  }
  expect(hit).toBe(true);
});

it('Kombi-Maschinen: Schäl-Schneider macht aus Roh geschnittene Bananen', async () => {
  const { BUILDINGS } = await import('../src/sim/defs');
  const sum = (ids: string[]) => ids.reduce((a, i) => a + BUILDINGS[i].price, 0);
  expect(BUILDINGS.combo1.price).toBeGreaterThan(sum(['peeler', 'cutter']));
  expect(BUILDINGS.combo2.price).toBeGreaterThan(sum(['oven', 'caramel']));
  expect(BUILDINGS.combo3.price).toBeGreaterThan(sum(['choco', 'glaze', 'refine']));
  expect(BUILDINGS.combo4.price).toBeGreaterThan(sum(['pack', 'premium']));
  expect(BUILDINGS.combo1.outStage).toBe(2);
});

it('Alter Spielstand: Maschinen, die nicht mehr passen, geben Zutaten als Geld zurück (keine Phantom-Bananen)', async () => {
  const { Sim } = await import('../src/sim/sim');
  const { ING_BASE } = await import('../src/sim/recipes');
  const sim = Sim.newGame();
  sim.money = 1e9; sim.stats.skillGate = false as never;
  const b = sim.place('refiner', 100, 150, 0) as any;
  expect(b).toBeTruthy();
  const d = JSON.parse(JSON.stringify(sim.serialize()));
  const e = d.ents.find((x: any) => x.type === 'refiner');
  e.inBuf = [ING_BASE, 1, 0, ING_BASE, 1, 0];  // zwei Zutaten im Trichter
  d.pv = 3;
  d.ents.push({ k: 'belt', id: 999999, x: e.x + 3, y: e.y + 3, dir: 0, tier: 0, items: [], inv: 1 }); d.nextId = 1e6;
  const back = Sim.deserialize(d);
  expect(back.audit().total).toBe(back.total);
});

describe('LKW-Zufahrtsstraßen', () => {
  it('neuer Verkaufsstand bekommt eine Straße bis zur Außenstraße, auf der nichts gebaut werden kann', async () => {
    const { Sim } = await import('../src/sim/sim');
    const { MAP_W, MAP_H } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.money = 1e9;
    const st = sim.place('sell1', 60, 330, 0)!;
    expect(st).toBeTruthy();
    const route = sim.roadRoute(st.id)!;
    expect(route).toBeTruthy();
    const [gx, gy] = route[route.length - 1];
    expect(Math.min(gx, MAP_W - 1 - gx, gy, MAP_H - 1 - gy)).toBe(7); // endet auf der Außenstraße (keine große Hauptstraße mehr)
    expect(route.length).toBeLessThan(80);
    const [sx, sy] = route[0];
    expect(sim.onRoad(sx, sy)).toBe(true);
    expect(sim.place('solar', sx - 1, sy, 0)).toBeNull();               // auf der Straße nicht bauen
    expect(sim.place('splitter', sx, sy, 0)).toBeNull();
  });
  it('zweiter Stand mündet mit einer Kreuzung in die vorhandene Straße', async () => {
    const { Sim } = await import('../src/sim/sim');
    const sim = Sim.newGame();
    sim.money = 1e9;
    const a = sim.place('sell1', 60, 330, 0)!;
    const ra = sim.roadRoute(a.id)!;
    const b = sim.place('sell1', 30, 328, 0)!;               // direkt an der Straße von A
    expect(b).toBeTruthy();
    const pb = sim.roadPaths().find((p) => p.id === b.id)!.path;
    const end = pb[pb.length - 1];
    const onA = ra.some(([x, y]) => y * 320 + x === end);
    expect(onA).toBe(true);                                               // endet auf der Straße von A
    const rb = sim.roadRoute(b.id)!;
    expect(rb[rb.length - 1]).toEqual(ra[ra.length - 1]);                 // LKW fahren über A weiter zum Tor
  });
  it('Straße fährt in einer Kurve um ein Hindernis herum', async () => {
    const { Sim } = await import('../src/sim/sim');
    const sim = Sim.newGame();
    sim.money = 1e9;
    expect(sim.place('solarpark', 58, 345, 0)).toBeTruthy();              // direkt südlich des späteren Stands
    const st = sim.place('sell1', 58, 330, 0)!;
    expect(st).toBeTruthy();
    const route = sim.roadRoute(st.id)!;
    const xs = new Set(route.map(([x]) => x));
    expect(xs.size).toBeGreaterThan(1);                                   // nicht nur geradeaus
    for (const [x, y] of route) expect(sim.entAt(x, y)?.kind === 'building').toBe(false);
  });
  it('Spielstand laden: Straßen sind danach dieselben', async () => {
    const { Sim } = await import('../src/sim/sim');
    const sim = Sim.newGame();
    sim.money = 1e9;
    sim.place('sell1', 60, 330, 0); sim.place('sell2', 240, 300, 0);
    const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
    expect([...copy.roadCellSet()].sort()).toEqual([...sim.roadCellSet()].sort());
  });
});

describe('Bandbrücken über LKW-Straßen', () => {
  it('Förderband darf über eine Straße – als teurere Brücke – und transportiert normal', async () => {
    const { Sim } = await import('../src/sim/sim');
    const { BELT_TIERS } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.money = 1e9;
    const st = sim.place('sell1', 100, 395, 0)!;
    const route = sim.roadRoute(st.id)!;
    // ein gerades Stück der Straße in Nord-Süd-Richtung suchen und quer (Ost-West) ein Band darüber legen
    const [cx, y] = route.find(([x, yy], k) => k > 2 && route[k - 1][0] === x && route[k + 1]?.[0] === x && route[k - 1][1] !== yy)!;
    expect(sim.onRoad(cx, y)).toBe(true);
    const m0 = sim.money;
    const bridge = sim.placeBelt(cx, y, 0, 0);
    expect(bridge).toBeTruthy();
    expect(m0 - sim.money).toBe(BELT_TIERS[0].price * Sim.BRIDGE_MULT);
    const m1 = sim.money;
    expect(sim.placeBelt(cx + 4, y, 0, 0)).toBeTruthy();           // daneben: normaler Preis
    expect(m1 - sim.money).toBe(BELT_TIERS[0].price);
    expect(sim.place('splitter', cx - 1, y, 0)).toBeNull();          // Gebäude/Knoten weiterhin nicht auf der Straße
    expect(sim.beltPathCost([{ x: cx + 1, y }, { x: cx + 6, y }], 0)).toBe(BELT_TIERS[0].price * (Sim.BRIDGE_MULT + 1));
  });
  it('neue Straße darf unter vorhandenen Bändern durchführen', async () => {
    const { Sim } = await import('../src/sim/sim');
    const sim = Sim.newGame();
    sim.money = 1e9;
    for (let x = 80; x < 120; x++) expect(sim.placeBelt(x, 380, 0, 0)).toBeTruthy();
    expect(sim.place('sell1', 99, 350, 0)).toBeTruthy();
  });
});

it('Plasmawerk: Premium → Fusions-Kern', () => {
  const sim = Sim.newGame();
  sim.money = 1e9; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let w: any = null;
  for (let k = 0; k < 60 && !w; k++) w = sim.place('works4', PILE_CX + 30 + (k % 6) * 13, PILE_CY + 20 + Math.floor(k / 6) * 13, 0);
  expect(w).toBeTruthy();
  inject(sim, w, 9, 10);
  run(sim, 8);
  const out = [...w.outBuf, ...w.inBuf].filter((it: Item) => it.s === S.core).length;
  expect(out).toBeGreaterThan(0);
  expect(STAGES[S.core].fuel).toBe(true);
});

it('Skillpunkte lassen sich gegen Geld tauschen', () => {
  const sim = Sim.newGame();
  sim.stats.skillGate = true; sim.stats.sold = levelStart(4);
  expect(applyCmd(sim, 'me', { k: 'spCash', n: 1 })).toBe(false); // am Anfang gesperrt
  sim.stats.sold = levelStart(SP_CASH_LEVEL);
  const pts = sim.skillPoints, val = sim.skillPointValue, m0 = sim.money;
  expect(pts).toBeGreaterThan(2);
  expect(validCmd({ k: 'spCash', n: 2 })).toBe(true);
  expect(applyCmd(sim, 'me', { k: 'spCash', n: 2 })).toBe(true);
  expect(sim.skillPoints).toBe(pts - 2);
  expect(sim.money).toBe(m0 + 2 * val);
  expect(applyCmd(sim, 'me', { k: 'spCash', n: 9999 })).toBe(true);
  expect(sim.skillPoints).toBe(0);
  expect(applyCmd(sim, 'me', { k: 'spCash', n: 1 })).toBe(false);
  const cashed = sim.stats.spCash;
  sim.stats.sold = 0; // Bilanz wieder stimmig
  const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  expect(copy.stats.spCash).toBe(cashed);
});

it('Werke haben drei Ausgänge und verteilen die Ware reihum', async () => {
  const { outputCells } = await import('../src/sim/sim');
  const sim = Sim.newGame();
  sim.money = 1e9; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let w: any = null;
  for (let k = 0; k < 60 && !w; k++) w = sim.place('works1', PILE_CX + 30 + (k % 6) * 12, PILE_CY + 20 + Math.floor(k / 6) * 12, 0);
  expect(w).toBeTruthy();
  const outs = outputCells(w);
  expect(outs.length).toBe(3);
  for (const [x, y] of outs) for (let i = 0; i < 4; i++) sim.placeBelt(x + i, y, 0, 0);
  inject(sim, w, 0, 30);
  run(sim, 10);
  const counts = outs.map(([x, y]) => { let n = 0; for (let i = 0; i < 4; i++) { const e: any = sim.entAt(x + i, y); n += e?.items?.length ?? 0; } return n; });
  for (const c of counts) expect(c).toBeGreaterThan(0);
});

it('Bananen-Fusionsreaktor nimmt Fusions-Kerne an, zahlt sie aus und zündet die Fusion', async () => {
  const sim = Sim.newGame();
  sim.money = 1e10; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let r: any = null;
  for (let k = 0; k < 60 && !r; k++) r = sim.place('reactor', PILE_CX + 30 + (k % 4) * 17, PILE_CY + 25 + Math.floor(k / 4) * 17, 0);
  expect(r).toBeTruthy();
  const { mainInputCell } = await import('../src/sim/sim');
  const [ix, iy] = mainInputCell(r);
  sim.placeBelt(ix, iy, r.dir, 4);
  const belt: any = sim.entAt(ix, iy);
  // ein Kern aus dem Berg (Bilanz bleibt exakt)
  inject(sim, { inBuf: belt.items }, S.core, 1);
  belt.items[0].p = 0.95;
  const m0 = sim.money, burned0 = sim.stats.fuelBurned ?? 0;
  run(sim, 2);
  expect(sim.stats.fuelBurned ?? 0).toBe(burned0 + 1);
  expect(sim.money - m0).toBeGreaterThan(STAGES[S.core].value * 0.5);
  sim.recalcPower();
  expect((sim as any).fusionOn).toBe(true);
});

it('Skilltree komplett: danach nur noch 1 Punkt je Level, Punkte nicht zu wertvoll', async () => {
  const { SKILLS } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.stats.skillGate = true;
  sim.stats.skills = SKILLS.map((k) => k.id);
  sim.stats.sold = 16 * 100;               // Level 11
  const l = sim.playerLevel;
  for (let i = 0; i < 3; i++) sim.step();
  expect(sim.stats.treeDone).toBe(l);
  const e0 = sim.skillPointsEarned;
  sim.stats.sold = 16 * 400;               // Level 21
  expect(sim.skillPointsEarned - e0).toBe(sim.playerLevel - l);
  expect(sim.skillPointValue).toBe(500 * sim.playerLevel);
  sim.stats.sold = 0;
});

it('Werke nehmen über alle drei Eingänge an, andere Reihen bleiben zu', async () => {
  const { inputCells } = await import('../src/sim/sim');
  const { inputRows } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.money = 1e9; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let w: any = null;
  for (let k = 0; k < 60 && !w; k++) w = sim.place('works1', PILE_CX + 30 + (k % 6) * 12, PILE_CY + 20 + Math.floor(k / 6) * 12, 0);
  const rows = inputRows('works1');
  expect(rows.length).toBe(3);
  const cells = inputCells(w);
  const tryRow = (r: number) => { const [x, y] = cells[r]; return (sim as any).buildingAccept(w, { s: 0, q: 1, p: 0, dp: 0 }, w.dir, x + 1, y); };
  for (const r of rows) expect(tryRow(r)).toBe(true);
  const other = [0, 1, 2, 3, 4, 5, 6, 7].find((r) => !rows.includes(r))!;
  expect(tryRow(other)).toBe(false);
  w.inBuf.length = 0;
});

it('Bananen-Fusionsreaktor verkauft nichts selbst – die Ware wartet im Ausgang', () => {
  const sim = Sim.newGame();
  sim.money = 1e10; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let r: any = null;
  for (let k = 0; k < 60 && !r; k++) r = sim.place('reactor', PILE_CX + 30 + (k % 4) * 17, PILE_CY + 25 + Math.floor(k / 4) * 17, 0);
  inject(sim, r, 0, 20);
  const m0 = sim.money, sold0 = sim.stats.sold;
  run(sim, 3);
  expect(r.outBuf.length).toBe(20);
  expect(sim.stats.sold - sold0).toBe(0);
  void m0;
});

it('Bananen-Fusionsreaktor schickt seine Ware über den Ausgang weiter (zum Raumhafen)', async () => {
  const { outputCell } = await import('../src/sim/sim');
  const sim = Sim.newGame();
  sim.money = 1e10; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let r: any = null;
  for (let k = 0; k < 60 && !r; k++) {
    r = sim.place('reactor', PILE_CX + 30 + (k % 4) * 17, PILE_CY + 25 + Math.floor(k / 4) * 17, 0);
    if (r) { const [ox, oy] = outputCell(r); if (!sim.placeBelt(ox, oy, r.dir, 0)) { sim.demolish(r.id); r = null; } }
  }
  expect(r).toBeTruthy();
  inject(sim, r, 0, 5);
  const sold0 = sim.stats.sold;
  run(sim, 2);
  expect(sim.stats.sold - sold0).toBeLessThan(5); // nicht sofort verkauft, sondern aufs Band
});

it('Bananen-Raumhafen braucht keine LKW-Straße', () => {
  const sim = Sim.newGame();
  sim.money = 1e10; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let p: any = null;
  for (let k = 0; k < 60 && !p; k++) p = sim.place('port', PILE_CX + 30 + (k % 4) * 13, PILE_CY + 25 + Math.floor(k / 4) * 13, 0);
  expect(p).toBeTruthy();
  expect(sim.roadPaths().some((q) => q.id === p.id)).toBe(false);
  expect(sim.roadRoute(p.id)).toBeNull();
});

it('Gezündete Fusions-Kerne gehen hinten aus dem Reaktor raus und der Raumhafen verkauft sie', async () => {
  const { outputCell } = await import('../src/sim/sim');
  const sim = Sim.newGame();
  sim.money = 1e10; sim.stats.reqPower = false; sim.stats.skillGate = false;
  let r: any = null;
  for (let k = 0; k < 60 && !r; k++) r = sim.place('reactor', PILE_CX + 30 + (k % 4) * 17, PILE_CY + 25 + Math.floor(k / 4) * 17, 0);
  const [ox, oy] = outputCell(r);
  for (let i = 0; i < 6; i++) expect(sim.placeBelt(ox + i, oy, 0, 0)).toBeTruthy();
  const p: any = sim.place('port', ox + 6, oy - 5, 0);
  expect(p).toBeTruthy();
  const tmp = { inBuf: [] as Item[] };
  inject(sim, tmp, S.core, 10);
  for (const it of tmp.inBuf) r.transit.push({ it, t: 0 });
  run(sim, 40);
  expect(sim.stats.fuelBurned).toBe(10);
  expect(p.processed).toBe(10);
  // was rauskommt, ist ein neues Produkt: die Sternen-Banane – nur der Raumhafen nimmt sie
  const acc = (b: any, s: number) => (sim as any).buildingAccept(b, { s, q: 1, p: 0, dp: 0 }, 0);
  const stand: any = sim.place('sell4', ox + 30, oy + 20, 0) ?? sim.place('sell2', ox + 30, oy + 20, 0);
  expect(stand).toBeTruthy();
  expect(acc(stand, S.star)).toBe(false);
  expect(acc(stand, S.core)).toBe(false);
});

it('Bau-Manager zieht auch leergeräumte Schaufelradbagger um', async () => {
  const { Sim, tileIndex } = await import('../src/sim/sim');
  const { applyCmd } = await import('../src/sim/commands');
  const { SIM_HZ, PILE_CX, PILE_CY, TOTAL } = await import('../src/sim/defs');
  const sim = Sim.newGame();
  sim.money = 1e12; sim.stats.reqPower = false; sim.stats.skillGate = false;
  expect(applyCmd(sim, 'me', { k: 'builder' })).toBe(true);
  // Bagger am Ostrand des Berges, Band nach Osten
  const { outputCell } = await import('../src/sim/sim');
  let col: any = null;
  for (let x = PILE_CX + 60; x > PILE_CX && !col; x--) col = (sim as any).pileInRange('wheel', x, PILE_CY - 3, 1, 8) >= 8 ? sim.place('wheel', x, PILE_CY - 3, 0) : null;
  expect(col).toBeTruthy();
  const [ox, oy] = outputCell(col);
  for (let i = 0; i < 12; i++) expect(sim.placeBelt(ox + i, oy, 0, 0)).toBeTruthy();
  const mid = tileIndex(PILE_CX, PILE_CY);
  const r = 20;
  for (let y = col.y - r; y <= col.y + r + 6; y++) for (let x = col.x - r; x <= col.x + r + 6; x++) {
    const i = tileIndex(x, y);
    if (i !== mid && sim.pile[i] && Math.hypot(x - col.x - 3, y - col.y - 3) < r) { sim.pile[mid] += sim.pile[i]; sim.pile[i] = 0; }
  }
  sim.recountPile();
  for (const b of sim.buildingList()) b.radTiles = null;
  for (let i = 0; i < SIM_HZ * 12; i++) sim.step();
  expect(sim.stats.bm!.moved ?? 0).toBeGreaterThan(0);
  expect(sim.get(col.id)).toBeUndefined();
  expect(sim.buildingList().filter((b) => b.type === 'wheel').length).toBe(1);
  expect(sim.audit().total).toBe(TOTAL);
});

it('Spielende kommt, sobald der Berg leer und die Fabrik leer ist – auch wenn die Zahl nicht genau stimmt', async () => {
  const { Sim } = await import('../src/sim/sim');
  const sim = Sim.newGame();
  let n = 0;
  for (let i = 0; i < sim.pile.length; i++) { n += sim.pile[i]; sim.pile[i] = 0; }
  sim.recountPile();
  sim.stats.sold = n - 12345; // älterer Spielstand: Bilanz passt nicht exakt
  expect(sim.finished).toBe(false);
  for (let i = 0; i < 80; i++) sim.step();
  expect(sim.finished).toBe(true);
  const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  expect(copy.finished).toBe(true);
});

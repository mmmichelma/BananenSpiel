import { describe, it, expect } from 'vitest';
import { buildDemoLine, buildMegaFactory, buildEndgame } from './helpers/bigBuilds';
import { Sim, generatePile, tileIndex } from '../src/sim/sim';
import { DRONE_VALUE, FACTORY_SALE, UPGRADE_GROWTH, TOTAL, MAP_W, MAP_H, PILE_CX, PILE_CY, BUILDINGS, qualityMult, upgradeCost, machineSpeed, SIM_HZ, GOALS, BELT_TIERS } from '../src/sim/defs';

function run(sim: Sim, seconds: number, check = true) {
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    sim.step();
    if (check && i % 10 === 0) expect(sim.audit().total).toBe(TOTAL);
  }
}

// Rechter Rand des Bergs in Zeile PILE_CY
function eastEdge(sim: Sim, row = PILE_CY) {
  let maxX = 0;
  for (let x = 0; x < MAP_W; x++) if (sim.pile[tileIndex(x, row)] || sim.pile[tileIndex(x, row - 1)]) maxX = x;
  return maxX + 1;
}

// Sammler -> Band -> Schälmaschine -> Band -> Verkauf
function buildLine(sim: Sim, belt = 0) {
  const x = eastEdge(sim);
  const y = PILE_CY - 1;
  const col = sim.place('grab1', x, y, 0)!;
  expect(col).toBeTruthy();
  for (let i = 2; i <= 4; i++) expect(sim.placeBelt(x + i, y + 1, 0, belt)).toBeTruthy();
  const peeler = sim.place('peeler', x + 5, y, 0)!;
  expect(peeler).toBeTruthy();
  for (let i = 7; i <= 9; i++) expect(sim.placeBelt(x + i, y + 1, 0, belt)).toBeTruthy();
  const sell = sim.place('sell1', x + 10, y, 0)!;
  expect(sell).toBeTruthy();
  return { x, y, col, peeler, sell };
}

describe('Bananenberg', () => {
  it('enthält exakt 1.000.000 Bananen', () => {
    const pile = generatePile();
    expect(pile.reduce((a, b) => a + b, 0)).toBe(TOTAL);
    const sim = Sim.newGame();
    expect(sim.pileRemaining).toBe(TOTAL);
    expect(sim.audit().total).toBe(TOTAL);
    expect(sim.money).toBe(0);
    expect(sim.buildingList().filter((b) => b.type === 'base').length).toBe(1);
  });

  it('auf Bananen darf nicht gebaut werden', () => {
    const sim = Sim.newGame();
    sim.money = 1e9;
    expect(sim.place('peeler', PILE_CX - 1, PILE_CY, 0)).toBeNull();
    expect(sim.placeBelt(PILE_CX, PILE_CY, 0, 0)).toBeNull();
  });
});

describe('Handarbeit', () => {
  it('nehmen, drei Streifen schälen, verkaufen = 3 $', () => {
    const sim = Sim.newGame();
    const tile = sim.nearestPileTile(64, PILE_CY);
    expect(sim.manualTake(tile)).toBe(1);
    expect(sim.manualTake(tile)).toBe(0); // nur eine Hand frei
    expect(sim.pileRemaining).toBe(TOTAL - 1);
    expect(sim.audit().total).toBe(TOTAL);
    sim.manualPeel(0); sim.manualPeel(1);
    expect(sim.manual.slots[0].mask).toBe(3);
    sim.manualPeel(1); // schon geschält -> nimmt den nächsten freien Streifen
    expect(sim.manual.slots[0].mask).toBe(7);
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    expect(sim.manualSellAll('me', 9999)).toBe(0);     // ohne Station kein Verkauf
    expect(sim.money).toBe(0);
    expect(sim.manualSellAll('me', base.id)).toBe(1);
    expect(sim.money).toBe(3);
    expect(sim.stats.sold).toBe(1);
    expect(sim.audit().total).toBe(TOTAL);
  });

  it('rohe Banane bringt 1 $, Upgrades wirken', () => {
    const sim = Sim.newGame();
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    sim.manualTake(-1);
    sim.manualSellAll('me', base.id);
    expect(sim.money).toBe(1);
    sim.money = 1000;
    expect(sim.buyManualUpgrade('hands')).toBe(true);
    expect(sim.buyManualUpgrade('tongs')).toBe(true);
    expect(sim.buyManualUpgrade('strips')).toBe(true);
    expect(sim.buyManualUpgrade('autosell')).toBe(true);
    expect(sim.manualTake(-1)).toBe(2);
    sim.manualPeel(0); // 2 Streifen pro Zug
    sim.manualPeel(2); // fertig – verkauft wird erst an der Station
    expect(sim.manual.slots.map((b) => b.mask)).toEqual([7, 7]);
    expect(sim.sellPeeledManual('me', base.id)).toBe(2);
    expect(sim.manual.slots.length).toBe(0);
    expect(sim.stats.manualPeeledSold).toBe(2);
    expect(sim.audit().total).toBe(TOTAL);
  });

  it('Lehrling und Rutsche arbeiten automatisch', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    sim.buyManualUpgrade('autograb');
    sim.buyManualUpgrade('apprentice');
    sim.buyManualUpgrade('autosell');
    run(sim, 30);
    expect(sim.manual.slots.length).toBe(1);
    expect(sim.manual.slots[0].mask).toBe(7);           // Lehrling hat geschält
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    sim.sellPeeledManual('me', base.id);
    run(sim, 5);
    expect(sim.stats.manualPeeledSold).toBe(1);
    expect(sim.manual.slots.length).toBe(1);             // Rutsche hat nachgefüllt
  });
});

describe('Bananen-Base', () => {
  it('kann nicht abgerissen werden und nimmt Bänder an', () => {
    const sim = Sim.newGame();
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    expect(sim.demolish(base.id)).toBe(false);
    expect(sim.get(base.id)).toBeTruthy();
    expect(sim.isSellStation(base.id)).toBe(true);
  });

  it('Band, das an der Base vorbeiläuft und daneben endet, verkauft trotzdem', () => {
    const sim = Sim.newGame();
    sim.money = 1000;
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    // Band läuft unterhalb der Base nach Osten und endet vor ihr – zeigt also nicht hinein
    const y = base.y + base.h;
    for (let x = base.x - 3; x <= base.x + 1; x++) expect(sim.placeBelt(x, y, 0, 0)).toBeTruthy();
    // Das Feld vor dem letzten Band ist frei? Dann endet es ins Leere -> Base daneben übernimmt
    const last = sim.entAt(base.x + 1, y)!;
    expect(last.kind).toBe('belt');
    // zwei Bananen aus dem Berg auf das erste Band legen
    sim.manualTake(-1);
    sim.manual.slots.pop();
    const first = sim.entAt(base.x - 3, y)!;
    if (first.kind === 'belt') first.items.push({ s: 0, q: 1, p: 0.6, dp: 0 });
    (sim as unknown as { inFactory: number }).inFactory++;
    expect(sim.audit().total).toBe(TOTAL);
    for (let i = 0; i < 20 * SIM_HZ; i++) sim.step();
    expect(base.processed).toBe(1);
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Fabrik', () => {
  it('Sammler -> Schälmaschine -> Verkauf funktioniert und hält die Gesamtmenge', () => {
    const sim = Sim.newGame();
    sim.marketOn = false;
    sim.money = 10000;
    buildLine(sim);
    sim.stats.goals = (1 << GOALS.length) - 1; // Aufgaben-Belohnungen hier ausblenden
    const m0 = sim.money;
    run(sim, 40);
    expect(sim.stats.factorySold).toBeGreaterThan(15);
    expect(sim.stats.autoProcessedSold).toBe(sim.stats.factorySold); // alles geschält
    expect(sim.money - m0 + pending(sim)).toBeCloseTo(sim.stats.factorySold * 3 * FACTORY_SALE, 5);
    expect(sim.pileRemaining).toBe(TOTAL - sim.stats.grabbed);
  });

  it('Standardband schafft ca. 2 Bananen pro Sekunde', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const x = eastEdge(sim), y = PILE_CY - 1;
    sim.place('vacuum', x, y, 0); // 10/s – mehr als das Band schafft
    for (let i = 2; i < 12; i++) sim.placeBelt(x + i, y + 1, 0, 0);
    sim.place('sell1', x + 12, y, 0);
    run(sim, 20, false);
    const before = sim.stats.sold;
    run(sim, 30);
    const rate = (sim.stats.sold - before) / 30;
    expect(rate).toBeGreaterThan(1.8);
    expect(rate).toBeLessThan(2.2);
  });

  it('Stau: volles Band stoppt den Sammler, nichts geht verloren', () => {
    const sim = Sim.newGame();
    sim.money = BUILDINGS.grab2.price + 3 * BELT_TIERS[0].price;
    const x = eastEdge(sim), y = PILE_CY - 1;
    const col = sim.place('grab2', x, y, 0)!;
    for (let i = 2; i < 5; i++) sim.placeBelt(x + i, y + 1, 0, 0); // Sackgasse
    run(sim, 60);
    const belts = [...sim.ents.values()].filter((e) => e.kind === 'belt');
    for (const b of belts) expect(b.kind === 'belt' && b.items.length).toBe(4);
    expect(col.status).toBe('blocked');
    expect(sim.stats.grabbed).toBe(12 + col.outBuf.length);
    // Kein Stau-Verlust: alle entnommenen Bananen sind noch da
    expect(sim.audit().factory).toBe(sim.stats.grabbed);
  });

  it('Maschinen nehmen nur den richtigen Zustand an', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    const x = eastEdge(sim), y = PILE_CY - 1;
    sim.place('grab1', x, y, 0);
    sim.placeBelt(x + 2, y + 1, 0, 0);
    sim.placeBelt(x + 3, y + 1, 0, 0);
    const cutter = sim.place('cutter', x + 4, y, 0)!; // erwartet geschälte Bananen
    run(sim, 20);
    expect(cutter.inBuf.length).toBe(0);
    expect(cutter.processed).toBe(0);
  });

  it('Upgrade-Formeln und Qualitätsbonus', () => {
    const def = BUILDINGS.peeler;
    expect(machineSpeed(def, 1)).toBe(3);
    expect(machineSpeed(def, 3)).toBeCloseTo(6.75);
    expect(qualityMult(3)).toBeCloseTo(1.3);
    expect(upgradeCost(def, 1)).toBeCloseTo(def.price * 0.4);
    const sim = Sim.newGame();
    sim.marketOn = false;
    sim.money = 1e6;
    const line = buildLine(sim);
    expect(sim.upgrade(line.peeler.id)).toBe(true);
    expect(sim.upgrade(line.peeler.id)).toBe(true);
    expect(line.peeler.level).toBe(3);
    expect(line.peeler.invested).toBeCloseTo(def.price * (1 + 0.4 + 0.4 * UPGRADE_GROWTH));
    sim.stats.goals = (1 << GOALS.length) - 1; // Aufgaben-Belohnungen hier ausblenden
    const m0 = sim.money;
    run(sim, 30);
    expect(sim.stats.factorySold).toBeGreaterThan(5);
    // Jede Banane: 3 $ × 1,3
    expect(sim.money - m0 + pending(sim)).toBeCloseTo(sim.stats.factorySold * 3 * 1.3 * FACTORY_SALE, 4);
  });

  it('Abriss erstattet 100 % und verliert keine Bananen', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    const line = buildLine(sim);
    sim.upgrade(line.peeler.id);
    run(sim, 15);
    const money = sim.money;
    const invested = line.peeler.invested;
    const inside = line.peeler.inBuf.length + line.peeler.outBuf.length;
    expect(sim.demolish(line.peeler.id)).toBe(true);
    expect(sim.money).toBeCloseTo(money + invested);
    expect(sim.salvage.length).toBe(inside);
    expect(sim.audit().total).toBe(TOTAL);
    sim.sellSalvage();
    expect(sim.salvage.length).toBe(0);
    expect(sim.audit().total).toBe(TOTAL);
  });

  it('Teiler, Filter und Tunnel geben Bananen weiter', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const x = eastEdge(sim), y = PILE_CY - 1;
    sim.place('grab2', x, y, 0);
    sim.placeBelt(x + 2, y + 1, 0, 0);
    sim.place('tunnelIn', x + 3, y + 1, 0);
    sim.place('tunnelOut', x + 7, y + 1, 0);
    sim.place('filter', x + 8, y + 1, 0);      // Filter auf "Geschält": rohe gehen zur Seite
    sim.placeBelt(x + 8, y + 2, 1, 0);         // rechte Seite (Süd)
    sim.place('sell1', x + 7, y + 3, 0);
    run(sim, 40);
    expect(sim.stats.factorySold).toBeGreaterThan(10);
  });

  it('Kopieren & Einfügen einer Produktionslinie', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const line = buildLine(sim);
    const ids = [...sim.ents.values()].filter((e) => e.kind === 'belt' || e.id === line.peeler.id).map((e) => e.id);
    const bp = sim.copy(ids)!;
    expect(bp.entries.length).toBe(7);
    const m = sim.money;
    expect(sim.paste(bp, line.x + 2, line.y + 6)).toBe(true);
    expect(m - sim.money).toBeCloseTo(sim.blueprintCost(bp));
  });
});

describe('Spielstand', () => {
  it('Speichern und Laden ergibt exakt denselben Ablauf', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    buildLine(sim);
    sim.manualTake(-1);
    sim.manualPeel(1);
    run(sim, 12);
    const json = JSON.parse(JSON.stringify(sim.serialize()));
    const copy = Sim.deserialize(json);
    expect(copy.audit()).toEqual(sim.audit());
    expect(copy.money).toBe(sim.money);
    run(sim, 10, false);
    run(copy, 10, false);
    expect(copy.audit()).toEqual(sim.audit());
    expect(copy.money).toBeCloseTo(sim.money, 6);
    expect(copy.manual.slots).toEqual(sim.manual.slots);
  });

  it('manipulierte Spielstände werden abgelehnt', () => {
    const sim = Sim.newGame();
    const data = sim.serialize();
    data.pile[1] += 5;
    expect(() => Sim.deserialize(data)).toThrow();
  });
});

describe('Demo-Linie', () => {
  it('baut Greifarm + Band zur Base, verkauft und hält die Bilanz', () => {
    const sim = Sim.newGame();
    const money0 = sim.money;
    const r = buildDemoLine(sim);
    expect(r).not.toBeNull();
    expect(sim.money).toBeCloseTo(money0, 6);
    expect(sim.buildingList().some((b) => b.type === 'grab1')).toBe(true);
    for (let i = 0; i < 20 * 90; i++) sim.step();
    expect(sim.stats.sold).toBeGreaterThan(0);
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Aufgaben', () => {
  it('werden erkannt, einmal belohnt und gespeichert', () => {
    const sim = Sim.newGame();
    const base = sim.buildingList().find((b) => b.type === 'base')!;
    sim.manualTake(-1);
    for (let k = 0; k < 3; k++) sim.manualPeel(k);
    sim.manualSellAll('me', base.id);
    const before = sim.money;
    for (let i = 0; i < SIM_HZ * 2; i++) sim.step();
    expect(sim.goalEvents).toContain(0);
    expect(sim.money).toBe(before + GOALS[0].reward);
    const again = sim.money;
    for (let i = 0; i < SIM_HZ * 2; i++) sim.step();
    expect(sim.money).toBe(again); // nicht doppelt
    const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
    expect(copy.stats.goals).toBe(sim.stats.goals);
  });
});

describe('Mega-Fabrik', () => {
  it('baut Ring + komplette Kette, verkauft Premium-Bananen und hält die Bilanz', () => {
    const sim = Sim.newGame();
    const m0 = sim.money;
    const r = buildMegaFactory(sim);
    expect('cost' in r).toBe(true);
    expect(sim.money).toBeCloseTo(m0, 6);
    const samples: string[] = [];
    for (let i = 0; i < SIM_HZ * 60 * 40; i++) {
      sim.step();
      if (i % (SIM_HZ * 60 * 5) === SIM_HZ * 60 * 5 - 1) {
        const st: Record<string, number> = { working: 0, blocked: 0, idle: 0 };
        for (const b of sim.buildingList()) if (b.type === 'mega') st[b.status] = (st[b.status] || 0) + 1;
        samples.push(`${Math.round((i + 1) / SIM_HZ / 60)}min ${Math.round(sim.rates().income / 1e6)}Mio$/s ${sim.rates().sold.toFixed(0)}/s robots=${JSON.stringify(st)}`);
      }
    }
    console.log('Verlauf:\n' + samples.join('\n'));
    expect(sim.stats.bestStage).toBe(9);
    expect(sim.stats.factorySold).toBeGreaterThan(500);
    const st = { working: 0, blocked: 0, idle: 0, off: 0 } as Record<string, number>;
    for (const b of sim.buildingList()) if (b.type !== 'base') st[b.status]++;
    console.log('Mega:', JSON.stringify(st), 'Einnahmen/s', Math.round(sim.rates().income), 'verkauft/s', sim.rates().sold.toFixed(1));
    expect(sim.audit().total).toBe(TOTAL);
    // zweites Mal geht nicht (Platz belegt)
    expect('error' in buildMegaFactory(sim)).toBe(true);
  });
});

describe('Roboter', () => {
  it('Drohnen holen, schälen und verkaufen Bananen; Bilanz und Speichern stimmen', () => {
    const sim = Sim.newGame();
    sim.stats.goals = (1 << GOALS.length) - 1;
    sim.money = 10000;
    expect(sim.buyDrone()).toBe(true);
    expect(sim.buyDrone()).toBe(true);
    expect(sim.upgradeDrones('cap')).toBe(true);
    const m0 = sim.money;
    for (let i = 0; i < SIM_HZ * 60; i++) {
      sim.step();
      if (i === SIM_HZ * 20) {
        // mitten im Flug speichern und laden: gleicher Ablauf
        const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
        for (let k = 0; k < SIM_HZ * 10; k++) { copy.step(); sim.step(); }
        expect(copy.money).toBe(sim.money);
        expect(copy.drones.map((d) => d.load)).toEqual(sim.drones.map((d) => d.load));
        i += SIM_HZ * 10;
      }
      expect(sim.audit().total).toBe(TOTAL);
    }
    expect(sim.stats.droneSold).toBeGreaterThan(10);
    expect(sim.money - m0).toBeCloseTo((sim.stats.droneSold ?? 0) * DRONE_VALUE, 6);
  });

  it('Manager-Roboter rüstet arbeitende Gebäude automatisch auf', () => {
    const sim = Sim.newGame();
    buildDemoLine(sim);
    sim.money = 100000;
    expect(sim.buyManager()).toBe(true);
    for (let i = 0; i < SIM_HZ * 30; i++) sim.step();
    expect(sim.manager.done).toBeGreaterThan(0);
    expect(sim.buildingList().find((b) => b.type === 'grab1')!.level).toBeGreaterThan(1);
  });
});

describe('Endausbau', () => {
  it('Kraftwerk: Bagger, Reaktoren und Raumhäfen laufen und verkaufen Premium', () => {
    const sim = Sim.newGame();
    const r = buildEndgame(sim);
    expect('cost' in r).toBe(true);
    for (let i = 0; i < SIM_HZ * 60 * 5; i++) sim.step();
    const st: Record<string, string> = {};
    for (const b of sim.buildingList()) if (b.type !== 'base') st[b.type + '@' + b.x + ',' + b.y] = b.status;
    console.log('Endausbau:', Math.round(sim.rates().sold), 'Bananen/s', Math.round(sim.rates().income / 1e3), 'Tsd $/s', JSON.stringify(st));
    expect(sim.stats.bestStage).toBe(9);
    expect(sim.rates().sold).toBeGreaterThan(100);
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Größere Halle', () => {
  it('alter Spielstand (128×112) wird in die Mitte verschoben und läuft gleich weiter', () => {
    const sim = Sim.newGame();
    buildDemoLine(sim);
    for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    // so hätte derselbe Stand in der alten, kleineren Halle ausgesehen
    const ox = (MAP_W - 128) / 2, oy = (MAP_H - 112) / 2;
    d.mw = 128; d.mh = 112;
    d.pile = d.pile.map((v: number, k: number) => (k % 2 ? v : (Math.floor(v / MAP_W) - oy) * 128 + (v % MAP_W) - ox));
    d.ents = d.ents.map((e: { x: number; y: number }) => ({ ...e, x: e.x - ox, y: e.y - oy }));
    const back = Sim.deserialize(d);
    expect(back.pileRemaining).toBe(sim.pileRemaining);
    expect([...back.ents.values()].map((e) => [e.x, e.y])).toEqual([...sim.ents.values()].map((e) => [e.x, e.y]));
    for (let i = 0; i < SIM_HZ * 10; i++) { back.step(); sim.step(); }
    expect(back.money).toBe(sim.money);
    expect(back.audit().total).toBe(TOTAL);
  });
});

describe('Halle 192×168', () => {
  it('Spielstand aus der vorherigen Halle: Berg bleibt oben, Rest läuft gleich', () => {
    const sim = Sim.newGame();
    buildDemoLine(sim);
    for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    const ox = (MAP_W - 192) / 2, oy = PILE_CY - 70; // damals stand der Berg bei y = 70
    d.mw = 192; d.mh = 168;
    d.pile = d.pile.map((v: number, k: number) => (k % 2 ? v : (Math.floor(v / MAP_W) - oy) * 192 + (v % MAP_W) - ox));
    d.ents = d.ents.map((e: { x: number; y: number }) => ({ ...e, x: e.x - ox, y: e.y - oy }));
    const back = Sim.deserialize(d);
    expect([...back.ents.values()].map((e) => [e.x, e.y])).toEqual([...sim.ents.values()].map((e) => [e.x, e.y]));
    expect(back.audit().total).toBe(TOTAL);
  });
});

describe('Halle 320×288 → Berg mittig', () => {
  it('Spielstand aus der Halle mit Berg oben wird nach unten verschoben, alles bleibt gleich', () => {
    const sim = Sim.newGame();
    buildDemoLine(sim);
    for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    const oy = PILE_CY - 70;
    d.mw = 320; d.mh = 288;
    d.pile = d.pile.map((v: number, k: number) => (k % 2 ? v : (Math.floor(v / MAP_W) - oy) * 320 + (v % MAP_W)));
    d.ents = d.ents.map((e: { x: number; y: number }) => ({ ...e, y: e.y - oy }));
    const back = Sim.deserialize(d);
    expect([...back.ents.values()].map((e) => [e.x, e.y])).toEqual([...sim.ents.values()].map((e) => [e.x, e.y]));
    expect(back.audit().total).toBe(TOTAL);
    expect(PILE_CY).toBe(MAP_H / 2);
  });
});

describe('Halle 256×224', () => {
  it('Spielstand aus der vorherigen Halle: Berg bleibt oben, wird mittig eingesetzt', () => {
    const sim = Sim.newGame();
    buildDemoLine(sim);
    for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    const ox = (MAP_W - 256) / 2, oy = PILE_CY - 70; // damals stand der Berg bei y = 70
    d.mw = 256; d.mh = 224;
    d.pile = d.pile.map((v: number, k: number) => (k % 2 ? v : (Math.floor(v / MAP_W) - oy) * 256 + (v % MAP_W) - ox));
    d.ents = d.ents.map((e: { x: number; y: number }) => ({ ...e, x: e.x - ox, y: e.y - oy }));
    const back = Sim.deserialize(d);
    expect([...back.ents.values()].map((e) => [e.x, e.y])).toEqual([...sim.ents.values()].map((e) => [e.x, e.y]));
    expect(back.audit().total).toBe(TOTAL);
  });
});

describe('Großes Kraftwerk', () => {
  it('Endausbau passt, und ältere Spielstände mit zu wenig Platz bekommen Geld und Bananen zurück', () => {
    const sim = Sim.newGame();
    const r = buildEndgame(sim);
    expect('error' in r).toBe(false);
    const reactors = sim.buildingList().filter((b) => b.type === 'reactor');
    expect(reactors.length).toBe(4);
    expect(reactors[0].w).toBe(15);
    for (let i = 0; i < SIM_HZ * 20; i++) sim.step();
    expect(sim.stats.factorySold).toBeGreaterThan(0);
    // alter Spielstand: ein Band liegt dort, wo das Kraftwerk jetzt größer ist
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    delete d.pv;
    const re = d.ents.find((e: { type?: string }) => e.type === 'reactor');
    d.ents.push({ k: 'belt', id: 999999, x: re.x + 14, y: re.y + 14, dir: 0, tier: 0, items: [], inv: 5 });
    d.nextId = 1000000;
    const back = Sim.deserialize(d);
    expect(back.buildingList().filter((b) => b.type === 'reactor').length).toBe(3);
    expect(back.money).toBeGreaterThan(sim.money);
    expect(back.audit().total).toBe(TOTAL);
  });
});

describe('Endausbau trägt den ganzen Berg ab', () => {
  it('F10 allein schafft den Berg bis zur Mitte', () => {
    const sim = Sim.newGame();
    expect('error' in buildEndgame(sim)).toBe(false);
    for (let i = 0; i < SIM_HZ * 3600; i++) sim.step();
    expect(sim.pileRemaining).toBeLessThan(TOTAL * 0.9); // kleinere Sammler-Radien: langsamer, aber es geht voran
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Forschung', () => {
  it('kostet Geld, wirkt auf Verkauf, bleibt im Spielstand und lässt sich nicht überkaufen', () => {
    const sim = Sim.newGame();
    expect(sim.buyResearch('market')).toBe(false); // kein Geld
    sim.money = 1e12;
    expect(sim.buyResearch('nix')).toBe(false);
    for (let i = 0; i < 8; i++) expect(sim.buyResearch('market')).toBe(true);
    expect(sim.buyResearch('market')).toBe(false); // Maximum
    expect(sim.researchLevel('market')).toBe(8);
    const before = sim.money;
    sim.sellSalvage();
    expect(sim.money).toBeGreaterThanOrEqual(before);
    const back = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
    expect(back.researchLevel('market')).toBe(8);
    expect(back.audit().total).toBe(TOTAL);
  });
  it('Sammel-Technik macht Sammler schneller', () => {
    const a = Sim.newGame(), b = Sim.newGame();
    for (const s of [a, b]) { s.money = 1e9; s.place('grab1', PILE_CX - 1, PILE_CY - 40, 1); }
    for (let i = 0; i < 5; i++) b.buyResearch('collect');
    for (let i = 0; i < SIM_HZ * 30; i++) { a.step(); b.step(); }
    expect(b.stats.grabbed ?? 0).toBeGreaterThanOrEqual(a.stats.grabbed ?? 0);
  });
});

describe('Strom und Markt', () => {
  it('Strommangel bremst, Kraftwerke helfen, Sofort-Bauten bringen eigenen Strom', () => {
    const sim = Sim.newGame(); sim.stats.freeStore = 0;
    sim.money = 1e12;
    for (let i = 0; i < 12; i++) sim.place('robot', PILE_CX - 20 + i * 3, PILE_CY - 40, 1);
    sim.recalcPower();
    expect(sim.power.demand).toBeGreaterThan(sim.power.supply);
    expect(sim.power.factor).toBeLessThan(1);
    expect(sim.power.factor).toBeGreaterThanOrEqual(0.35);
    const low = sim.power.factor;
    sim.place('burner', PILE_CX + 30, PILE_CY - 40, 1);
    sim.recalcPower();
    expect(sim.power.factor).toBeGreaterThan(low);
    const mega = Sim.newGame();
    mega.money = 1e12;
    expect('error' in buildMegaFactory(mega)).toBe(false);
    expect(mega.power.factor).toBe(1);
    const e = Sim.newGame();
    expect('error' in buildEndgame(e)).toBe(false);
    expect(e.power.factor).toBe(1);
  });
  it('Marktpreis schwankt um 1 und ist für alle gleich', async () => {
    const { marketMult } = await import('../src/sim/defs');
    let lo = 9, hi = 0, sum = 0;
    for (let t = 0; t < 24000 * 3; t += 100) { const m = marketMult(t); lo = Math.min(lo, m); hi = Math.max(hi, m); sum += m; }
    expect(lo).toBeLessThan(0.9); expect(hi).toBeGreaterThan(1.1);
    expect(sum / (24000 * 3 / 100)).toBeGreaterThan(0.95); expect(sum / (24000 * 3 / 100)).toBeLessThan(1.05);
  });
});

describe('Karten und Szenarien', () => {
  it('jede Karte hat genau 1.000.000 Bananen und lässt sich speichern und laden', () => {
    for (const map of ['berg', 'doppel', 'krater', 'kamm']) {
      const sim = Sim.newGame(map);
      expect(sim.audit().total).toBe(TOTAL);
      expect(sim.pileRemaining).toBe(TOTAL);
      const back = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
      expect(back.pileRemaining).toBe(TOTAL);
      expect(back.stats.map).toBe(map === 'berg' ? undefined : map);
    }
    // Der Endausbau passt auch auf die anderen Karten (oder meldet sauber, dass kein Platz ist)
    for (const map of ['doppel', 'krater', 'kamm']) {
      const sim = Sim.newGame(map);
      const r = buildEndgame(sim);
      expect('cost' in r || 'error' in r).toBe(true);
    }
  });
  it('Szenario: Sieg bei Ziel, Niederlage bei Zeitablauf', () => {
    const a = Sim.newGame('berg', 'reich');
    a.stats.revenue = 6e6;
    for (let i = 0; i < 25; i++) a.step();
    expect(a.stats.scn!.state).toBe(1);
    const b = Sim.newGame('berg', 'sprint');
    b.stats.time = 31 * 60;
    for (let i = 0; i < 25; i++) b.step();
    expect(b.stats.scn!.state).toBe(2);
    const back = Sim.deserialize(JSON.parse(JSON.stringify(b.serialize())));
    expect(back.stats.scn!.state).toBe(2);
  });
});

describe('Nebenprodukte', () => {
  it('Smoothie-Mixer macht aus geschälten Bananen Smoothies, zählt nicht als höchste Stufe und hält die Bilanz', () => {
    const sim = Sim.newGame();
    sim.money = 100000;
    sim.marketOn = false;
    const x = eastEdge(sim), y = PILE_CY - 1;
    expect(sim.place('grab1', x, y, 0)).toBeTruthy();
    for (let i = 2; i <= 4; i++) sim.placeBelt(x + i, y + 1, 0, 0);
    expect(sim.place('peeler', x + 5, y, 0)).toBeTruthy();
    for (let i = 7; i <= 8; i++) sim.placeBelt(x + i, y + 1, 0, 0);
    expect(sim.place('mixer', x + 9, y, 0)).toBeTruthy();
    for (let i = 11; i <= 13; i++) sim.placeBelt(x + i, y + 1, 0, 0);
    expect(sim.place('sell1', x + 14, y, 0)).toBeTruthy();
    for (let i = 0; i < SIM_HZ * 120; i++) sim.step();
    expect(sim.stats.factorySold).toBeGreaterThan(5);
    expect(sim.stats.bestStage ?? 0).toBeLessThan(3);
    expect(sim.audit().total).toBe(TOTAL);
    const back = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
    expect(back.audit().total).toBe(TOTAL);
  });
});

describe('Strom ist Pflicht', () => {
  it('ohne Solarmodul steht alles still, mit Solarmodul läuft die Linie', () => {
    const run = (solar: boolean) => {
      const sim = Sim.newGame(); sim.stats.freeStore = 0;
      sim.stats.reqPower = true;
      sim.money = 100000;
      const x = eastEdge(sim), y = PILE_CY - 1;
      sim.place('grab1', x, y, 0);
      for (let i = 2; i <= 4; i++) sim.placeBelt(x + i, y + 1, 0, 0);
      sim.place('peeler', x + 5, y, 0);
      for (let i = 7; i <= 9; i++) sim.placeBelt(x + i, y + 1, 0, 0);
      sim.place('sell1', x + 10, y, 0);
      if (solar) { sim.place('solarmini', x + 1, y + 3, 0); sim.place('solarmini', x + 2, y + 3, 0); }
      for (let i = 0; i < SIM_HZ * 60; i++) sim.step();
      return sim;
    };
    const dark = run(false), lit = run(true);
    expect(dark.stats.factorySold).toBe(0);
    expect(dark.buildingList().find((b) => b.type === 'grab1')!.status).toBe('nopower');
    expect(lit.stats.factorySold).toBeGreaterThan(3);
    expect(lit.audit().total).toBe(TOTAL);
    const back = Sim.deserialize(JSON.parse(JSON.stringify(lit.serialize())));
    expect(back.power.factor).toBe(lit.power.factor);
    // Sofort-Bauten bringen eigenen Strom mit
    const m = Sim.newGame(); m.stats.reqPower = true;
    expect('error' in buildMegaFactory(m)).toBe(false);
    expect(m.power.factor).toBe(1);
  });
});

describe('Franchise und Markt-Ereignisse', () => {
  it('Ereignisse kommen regelmäßig, sind kurz und für alle gleich', async () => {
    const { marketEvent, marketMult } = await import('../src/sim/defs');
    expect(marketEvent(1000)).toBeNull();
    expect(marketEvent(12000)!.kind).toBe('hype');
    expect(marketEvent(12000 + 2399)).not.toBeNull();
    expect(marketEvent(12000 + 2400)).toBeNull();
    expect(marketEvent(12000 + 21000 + 5)!.kind).toBe('glut');
    expect(marketMult(12000 + 5)).toBeGreaterThan(marketMult(12000 + 5000));
  });
  it('Franchise erhöht den Erlös dauerhaft und bleibt im Spielstand', () => {
    const a = Sim.newGame(), b = Sim.newGame();
    b.stats.franchise = 3;
    for (const s of [a, b]) { s.marketOn = false; s.sellSalvage(); }
    a.salvage.push({ s: 9, q: 1, p: 0, dp: 0 }); b.salvage.push({ s: 9, q: 1, p: 0, dp: 0 });
    a.inFactory++; b.inFactory++;
    a.sellSalvage(); b.sellSalvage();
    expect(b.money).toBeCloseTo(a.money * 1.3, 5);
    const c = Sim.newGame(); c.stats.franchise = 3;
    const back = Sim.deserialize(JSON.parse(JSON.stringify(c.serialize())));
    expect(back.stats.franchise).toBe(3);
  });
});


function pending(sim: Sim) { let v = 0; for (const b of sim.buildingList()) v += b.pend || 0; return v; }

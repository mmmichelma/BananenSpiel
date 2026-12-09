import { it, expect, describe } from 'vitest';
import { Sim, tileIndex, Building, Belt } from '../src/sim/sim';
import { TOTAL, MAP_W, PILE_CY, SIM_HZ, BELT_TIERS } from '../src/sim/defs';

function run(sim: Sim, seconds: number) {
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    sim.step();
    if (i % 20 === 0) expect(sim.audit().total).toBe(TOTAL);
  }
}
// Östlich des Berges – über alle Zeilen, die die Tests benutzen
function eastEdge(sim: Sim) {
  let maxX = 0;
  for (let y = PILE_CY - 8; y <= PILE_CY + 9; y++) for (let x = 0; x < MAP_W; x++) if (sim.pile[tileIndex(x, y)]) maxX = Math.max(maxX, x);
  return maxX + 1;
}
const line = (sim: Sim, x0: number, x1: number, y: number, dir: number, tier = 0) => {
  if (dir === 0) for (let x = x0; x <= x1; x++) expect(sim.placeBelt(x, y, 0, tier)).toBeTruthy();
  else for (let yy = x0; yy <= x1; yy++) expect(sim.placeBelt(y, yy, dir, tier)).toBeTruthy();
};

describe('Förderband-Mechanik', () => {
  it('Teiler verteilt gleichmäßig auf drei Ausgänge', () => {
    const sim = Sim.newGame();
    sim.noRoads = true; // Stand im Norden: seine LKW-Straße würde das Band kreuzen – hier geht es nur um den Teiler
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y, 0);                       // 10 Bananen/s
    line(sim, X + 2, X + 4, Y + 1, 0, 2);               // Turbo-Band
    const sp = sim.place('splitter', X + 5, Y + 1, 0, { level: 3 })!;
    line(sim, X + 6, X + 8, Y + 1, 0, 2);               // vorne
    const a = sim.place('sell1', X + 9, Y, 0)!;
    line(sim, Y + 2, Y + 4, X + 5, 1, 2);               // rechts (Süden)
    const b = sim.place('sell1', X + 5, Y + 5, 0)!;
    line(sim, Y - 2, Y, X + 5, 3, 2);                   // links (Norden) – Band zeigt nach oben
    const c = sim.place('sell1', X + 5, Y - 4, 0)!;
    run(sim, 60);
    const counts = [a, b, c].map((s) => s.processed);
    expect(sp.status).not.toBe('blocked');
    for (const n of counts) expect(n).toBeGreaterThan(60);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(3);
  });

  it('Teiler mit Vorfahrt: alles nach vorne, Rest nur bei Stau zur Seite', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('grab2', X, Y, 0);                        // 3/s
    line(sim, X + 2, X + 4, Y + 1, 0, 1);
    sim.place('splitter', X + 5, Y + 1, 0, { level: 2, prio: true });
    line(sim, X + 6, X + 8, Y + 1, 0, 1);
    const front = sim.place('sell1', X + 9, Y, 0)!;
    line(sim, Y + 2, Y + 4, X + 5, 1, 1);
    const side = sim.place('sell1', X + 5, Y + 5, 0)!;
    run(sim, 40);
    expect(front.processed).toBeGreaterThan(80);
    expect(side.processed).toBe(0);
  });

  it('Teiler-Ausgang abschalten', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('grab2', X, Y, 0);
    line(sim, X + 2, X + 4, Y + 1, 0, 1);
    const sp = sim.place('splitter', X + 5, Y + 1, 0, { level: 2 })!;
    line(sim, X + 6, X + 8, Y + 1, 0, 1);
    const front = sim.place('sell1', X + 9, Y, 0)!;
    line(sim, Y + 2, Y + 4, X + 5, 1, 1);
    const side = sim.place('sell1', X + 5, Y + 5, 0)!;
    sim.configNode(sp.id, { outMask: 2 });              // nur rechts
    run(sim, 30);
    expect(front.processed).toBe(0);
    expect(side.processed).toBeGreaterThan(40);
  });

  it('Verbinder führt zwei Linien fair zusammen', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    const g1 = sim.place('grab2', X, Y, 0)!;            // Linie 1 von Westen
    line(sim, X + 2, X + 4, Y + 1, 0, 0);
    const g2 = sim.place('grab2', X, Y + 6, 0)!;        // Linie 2 kommt von Süden hoch
    line(sim, X + 2, X + 4, Y + 7, 0, 0);
    for (let yy = Y + 7; yy >= Y + 2; yy--) sim.placeBelt(X + 5, yy, 3, 0);
    sim.placeBelt(X + 5, Y + 7, 3, 0);
    sim.place('merger', X + 5, Y + 1, 0);
    line(sim, X + 6, X + 8, Y + 1, 0, 0);               // Ausgang: nur 2/s
    sim.place('sell1', X + 9, Y, 0);
    run(sim, 80);
    expect(g1.processed).toBeGreaterThan(30);
    expect(g2.processed).toBeGreaterThan(30);
    expect(Math.abs(g1.processed - g2.processed)).toBeLessThan(15);
  });

  it('Kreuzung: zwei Linien kreuzen sich ohne Vermischung', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    const g1 = sim.place('grab2', X, Y, 0)!;            // Ost-West-Linie
    line(sim, X + 2, X + 9, Y + 1, 0);
    const east = sim.place('sell1', X + 10, Y, 0)!;
    const g2 = sim.place('grab2', X, Y - 6, 0, { level: 9 })!; // höheres Level: größerer Radius bis zum Berg        // zweite Linie: nach Osten, dann nach Süden durch die Kreuzung
    line(sim, X + 2, X + 4, Y - 5, 0);
    for (let yy = Y - 5; yy <= Y + 4; yy++) if (yy !== Y + 1) sim.placeBelt(X + 5, yy, 1, 0);
    const cross = sim.place('crossing', X + 5, Y + 1, 0)!; // ersetzt das Band
    expect(cross).toBeTruthy();
    const south = sim.place('sell1', X + 5, Y + 5, 0)!;
    run(sim, 60);
    expect(east.processed).toBeGreaterThan(40);
    expect(south.processed).toBeGreaterThan(15);
    // Nichts vermischt: jede Verkaufsstelle bekommt nur Bananen ihrer eigenen Linie
    expect(east.processed).toBeLessThanOrEqual(g1.processed);
    expect(south.processed).toBeLessThanOrEqual(g2.processed);
    expect(g2.processed - g2.outBuf.length - south.processed).toBeLessThanOrEqual(60); // Rest liegt noch auf den Bändern // Rest ist noch unterwegs
  });

  it('Seitliches Einfädeln: Nebenband schiebt sich in Lücken ein', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('grab1', X, Y, 0);                        // Hauptband 1/s (viele Lücken)
    line(sim, X + 2, X + 8, Y + 1, 0, 1);
    const sell = sim.place('sell1', X + 9, Y, 0)!;
    sim.place('grab2', X, Y + 6, 0);                    // Nebenband von Süden in die Seite
    line(sim, X + 2, X + 5, Y + 7, 0, 0);
    for (let yy = Y + 7; yy >= Y + 2; yy--) sim.placeBelt(X + 6, yy, 3, 0);
    run(sim, 60);
    const main = sim.entAt(X + 6, Y + 1) as Belt;
    expect(main.kind).toBe('belt');
    expect(sell.processed).toBeGreaterThan(100);       // beide Linien kommen an
  });

  it('Teiler direkt auf ein volles Band setzen: Bananen bleiben erhalten', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('grab2', X, Y, 0);
    line(sim, X + 2, X + 8, Y + 1, 0);                  // Sackgasse -> volles Band
    run(sim, 30);
    const belt = sim.entAt(X + 6, Y + 1) as Belt;
    expect(belt.items.length).toBe(4);
    const money = sim.money;
    const sp = sim.place('splitter', X + 6, Y + 1, 0) as Building;
    expect(sp).toBeTruthy();
    expect(sim.money).toBeCloseTo(money + BELT_TIERS[0].price - 20);      // Band erstattet, Teiler bezahlt
    expect(sim.audit().total).toBe(TOTAL);
    expect(sp.lanes.flat().length + sim.salvage.length).toBe(4);
  });

  it('Knoten bremsen nicht: einfacher Verbinder zwischen Turbo-Bändern schafft den vollen Durchsatz', () => {
    const sim = Sim.newGame();
    sim.money = 1e8;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y, 0, { level: 3 });         // > 15/s, Radius 5
    line(sim, X + 2, X + 4, Y + 1, 0, 2);               // Turbo 15/s
    const m = sim.place('merger', X + 5, Y + 1, 0)!;    // Stufe 1 – läuft trotzdem im Band-Tempo
    expect(m.level).toBe(1);
    line(sim, X + 6, X + 8, Y + 1, 0, 2);
    const sell = sim.place('sell2', X + 9, Y, 0)!;
    run(sim, 30);
    const a = sell.processed;
    run(sim, 30);
    expect(sell.processed - a).toBeGreaterThan(250);
  });

  it('Mehrere Filter-Zustände gleichzeitig', () => {
    const sim = Sim.newGame();
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('grab2', X, Y, 0);
    line(sim, X + 2, X + 4, Y + 1, 0);
    const f = sim.place('filter', X + 5, Y + 1, 0)!;
    line(sim, X + 6, X + 8, Y + 1, 0);
    const front = sim.place('sell1', X + 9, Y, 0)!;
    line(sim, Y + 2, Y + 4, X + 5, 1);
    const side = sim.place('sell1', X + 5, Y + 5, 0)!;
    sim.configNode(f.id, { mask: 0b11 });               // roh + geschält geradeaus
    run(sim, 60);
    expect(front.processed).toBeGreaterThan(40);
    expect(side.processed).toBe(0);
  });
});

it('Speichern/Laden mitten im Betrieb: Knoten laufen identisch weiter', () => {
  const sim = Sim.newGame();
  sim.money = 1e7;
  const X = eastEdge(sim), Y = PILE_CY - 1;
  sim.place('vacuum', X, Y, 0);
  line(sim, X + 2, X + 4, Y + 1, 0, 2);
  const sp = sim.place('splitter', X + 5, Y + 1, 0, { level: 3 })!;
  sim.configNode(sp.id, { prio: false, outMask: 3 });
  line(sim, X + 6, X + 8, Y + 1, 0, 1);
  sim.place('merger', X + 9, Y + 1, 0, { level: 2, prio: true });
  sim.placeBelt(X + 10, Y + 1, 0, 1);
  sim.place('sell1', X + 11, Y, 0);
  line(sim, Y + 2, Y + 4, X + 5, 1, 1);
  sim.place('crossing', X + 5, Y + 3, 0);
  sim.place('sell1', X + 5, Y + 5, 0);
  run(sim, 20);
  const copy = Sim.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  for (let i = 0; i < 400; i++) { sim.step(); copy.step(); }
  const A = JSON.stringify(copy.serialize()), B = JSON.stringify(sim.serialize());
  expect(A).toBe(B);
  expect(sim.audit().total).toBe(TOTAL);
});

describe('Maschine direkt ins Förderband bauen', () => {
  it('ersetzt die Bandfelder, erstattet sie und die Kette läuft weiter', () => {
    const sim = Sim.newGame();
    sim.noRoads = true;
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y, 0);
    line(sim, X + 2, X + 14, Y + 1, 0, 1);
    const s = sim.place('sell1', X + 15, Y, 0)!;
    const beltsBefore = [...sim.ents.values()].filter((e) => e.kind === 'belt').length;
    const money = sim.money;
    // Schälmaschine (2×2) mitten aufs Band: Zeilen Y..Y+1, Ausgang Zeile Y+1
    const p = sim.place('peeler', X + 7, Y, 0)!;
    expect(p).toBeTruthy();
    expect([...sim.ents.values()].filter((e) => e.kind === 'belt').length).toBe(beltsBefore - 2);
    expect(sim.money).toBe(money - p.invested + 2 * BELT_TIERS[1].price);
    run(sim, 40);
    expect(p.processed).toBeGreaterThan(20);
    expect(s.processed).toBeGreaterThan(20);
  });
  it('versetzt aufs Band gesetzt: Band wird automatisch zum Ausgang umgelegt', () => {
    const sim = Sim.newGame();
    sim.noRoads = true;
    sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y, 0);
    line(sim, X + 2, X + 14, Y + 1, 0, 1);
    const s = sim.place('sell1', X + 15, Y, 0)!;
    // Band läuft durch die OBERE Reihe der Maschine, der Ausgang liegt eine Reihe tiefer
    const p = sim.place('peeler', X + 7, Y + 1, 0)!;
    expect(p).toBeTruthy();
    run(sim, 40);
    expect(p.processed).toBeGreaterThan(20);
    expect(s.processed).toBeGreaterThan(20);
  });
  it('nur durchs Eingangstor – alte Spielstände mit seitlichem Band werden beim Laden umgelegt', () => {
    const sim = Sim.newGame();
    sim.noRoads = true; sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y - 1, 0);                 // Ausgang auf Zeile Y
    line(sim, X + 2, X + 6, Y, 0, 1);                 // läuft in die OBERE Reihe der Schälmaschine (nicht ins Tor)
    const p = sim.place('peeler', X + 7, Y, 0, { free: true })!;
    // (das automatische Umlegen beim Bauen hier rückgängig machen: Band wieder in die obere Reihe)
    for (const e of [...sim.ents.values()]) if (e.kind === 'belt' && e.x === X + 6 && e.y === Y + 1) sim.demolish(e.id);
    for (const e of [...sim.ents.values()]) if (e.kind === 'belt' && e.x === X + 6 && e.y === Y) e.dir = 0;
    line(sim, X + 9, X + 12, Y + 1, 0, 1);
    sim.place('sell1', X + 13, Y, 0);
    run(sim, 20);
    expect(p.processed).toBe(0);                      // seitlich kommt nichts mehr hinein
    const d = JSON.parse(JSON.stringify(sim.serialize()));
    d.pv = 4;
    const back = Sim.deserialize(d);
    back.noRoads = true;
    run(back, 30);
    const p2 = back.get(p.id) as Building;
    expect(p2.processed).toBeGreaterThan(10);
  });
  it('nicht auf andere Gebäude und nur mit Bandfeldern als Untergrund', () => {
    const sim = Sim.newGame();
    sim.noRoads = true; sim.money = 1e7;
    const X = eastEdge(sim), Y = PILE_CY - 1;
    sim.place('vacuum', X, Y, 0);
    expect(sim.place('peeler', X + 1, Y, 0)).toBeNull();
  });
});

describe('Mehrere Teile zusammen verschieben', () => {
  it('Maschine + Bänder wandern gemeinsam, Ladung bleibt, Bananen-Summe stimmt', async () => {
    const { Sim } = await import('../src/sim/sim');
    const { applyCmd, validCmd } = await import('../src/sim/commands');
    const { TOTAL, PILE_CX, PILE_CY } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.money = 1e9;
    const x0 = PILE_CX + 40, y0 = PILE_CY + 20;
    const m = sim.place('peeler', x0 + 3, y0, 0)!;
    expect(m).toBeTruthy();
    const ids = [m.id];
    for (let i = 0; i < 3; i++) { const b = sim.placeBelt(x0 + i, y0 + Math.floor(m.h / 2), 0, 0); if (b) ids.push((b as any).id ?? sim.entAt(x0 + i, y0 + Math.floor(m.h / 2))!.id); }
    const belt = sim.entAt(x0, y0 + Math.floor(m.h / 2)) as any;
    belt.items.push({ s: 0, p: 0.5 });
    sim.recountPile?.();
    const cmd = { k: 'moveMany', ids, dx: 0, dy: 6 };
    expect(validCmd(cmd)).toBe(true);
    expect(applyCmd(sim, 'me', cmd as any)).toBe(true);
    expect(sim.get(m.id)!.y).toBe(y0 + 6);
    expect(sim.entAt(x0, y0 + 6 + Math.floor(m.h / 2))?.id).toBe(belt.id);
    expect(belt.items.length).toBe(1);
    expect(sim.entAt(x0, y0 + Math.floor(m.h / 2))).toBeUndefined();
    // in den Berg geht es nicht – nichts verändert sich
    const tx = PILE_CX - (x0 + 3), ty = PILE_CY - (y0 + 6);
    expect(sim.canMoveMany(ids, tx, ty)).toBe(false);
    expect(sim.moveMany(ids, tx, ty)).toBe(false);
    expect(sim.get(m.id)!.y).toBe(y0 + 6);
    // auf ein fremdes Gebäude geht es nicht
    const other = sim.place('peeler', x0 + 3, y0 + 20, 0)!;
    expect(sim.moveMany(ids, 0, 14)).toBe(false);
    expect(sim.get(other.id)!.y).toBe(y0 + 20);
    belt.items.length = 0;
    expect(sim.audit().total).toBe(TOTAL);
  });
});

describe('Gruppe als Ganzes drehen', () => {
  it('Maschine mit Zu- und Abband: nach dem Drehen hängt alles noch zusammen und läuft', async () => {
    const { Sim, mainInputCell, outputCell } = await import('../src/sim/sim');
    const { PILE_CX, PILE_CY, TOTAL } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.money = 1e9; sim.stats.reqPower = false; sim.stats.skillGate = false;
    const x0 = PILE_CX + 40, y0 = PILE_CY + 25;
    const m = sim.place('peeler', x0 + 3, y0, 0)!;
    const ids = [m.id];
    const [ix, iy] = mainInputCell(m), [ox, oy] = outputCell(m);
    for (let i = 0; i < 3; i++) { sim.placeBelt(ix - i, iy, 0, 0); ids.push(sim.entAt(ix - i, iy)!.id); }
    for (let i = 0; i < 3; i++) { sim.placeBelt(ox + i, oy, 0, 0); ids.push(sim.entAt(ox + i, oy)!.id); }
    for (let r = 1; r <= 3; r++) {
      expect(sim.moveMany(ids, 0, 12 * r, 1)).toBe(true);
      expect(m.dir).toBe(r);
      // Zuband zeigt weiterhin in den Haupteingang, Abband liegt am Ausgang
      const [nix, niy] = mainInputCell(m), [nox, noy] = outputCell(m);
      const feed: any = sim.entAt(nix, niy), out: any = sim.entAt(nox, noy);
      expect(feed?.kind).toBe('belt'); expect(feed.dir).toBe(m.dir);
      expect(out?.kind).toBe('belt'); expect(out.dir).toBe(m.dir);
    }
    expect(sim.audit().total).toBe(TOTAL);
  });

  it('Bauplan-Drehung passt zur echten Drehung', async () => {
    const { Sim } = await import('../src/sim/sim');
    const { PILE_CX, PILE_CY } = await import('../src/sim/defs');
    const sim = Sim.newGame();
    sim.money = 1e9; sim.stats.skillGate = false;
    const x0 = PILE_CX + 40, y0 = PILE_CY + 25;
    const a = sim.place('peeler', x0, y0, 0)!; sim.placeBelt(x0 - 1, y0 + 1, 0, 0); const bl = sim.entAt(x0 - 1, y0 + 1)!;
    const ids = [a.id, bl.id];
    const bp = sim.rotateBlueprint(sim.copy(ids)!);
    expect(sim.moveMany(ids, 0, 10, 1)).toBe(true);
    const after = sim.copy(ids)!;
    const key = (q: any) => `${q.belt}|${q.type}|${q.dx}|${q.dy}|${q.dir}`;
    expect(after.entries.map(key).sort()).toEqual(bp.entries.map(key).sort());
  });
});

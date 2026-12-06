/*
 * Nur für Tests: Baut eine fertige Anlage in eine Simulation (schenkt das nötige Geld).
 * Im Spiel selbst gibt es keine Sofort-Bauten mehr.
 */
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { BUILDINGS, BELT_TIERS, MAP_W, MAP_H, PILE_CX, PILE_CY, PILE_R, DX, DY, STAGES, GRID_KW, MAX_LEVEL } from '../../src/sim/defs';
import { outputCell, inputCells, rotatedSize, tileIndex, inBounds, buildCost, localToWorld } from '../../src/sim/sim';

  // Demo: Greifarm + Förderband zur Base
// Sucht einen Platz am Berg nahe der Base, schenkt genau das nötige Geld und baut die Linie.
// Rückgabe: Position des Greifarms oder null
export function buildDemoLine(sim: any): { x: number; y: number; cost: number } | null {
  const base = sim.buildingList().find((b: any) => b.type === 'base') || sim.buildingList().find((b: any) => BUILDINGS[b.type].category === 'sell');
  if (!base) return null;
  const def = BUILDINGS.grab1;
  const R = def.radius!;
  const isTarget = (x: number, y: number) => {
    for (let d = 0; d < 4; d++) { const e = sim.entAt(x + DX[d], y + DY[d]); if (e && e.id === base.id) return d; }
    return -1;
  };
  // Kandidaten nach Abstand zur Base sortiert
  const cand: [number, number, number, number][] = [];
  const bx = base.x + base.w / 2, by = base.y + base.h / 2;
  for (let y = Math.max(0, base.y - 18); y < Math.min(MAP_H - 1, base.y + 18); y++) {
    for (let x = Math.max(0, base.x - 22); x < Math.min(MAP_W - 1, base.x + 22); x++) {
      for (let dir = 0; dir < 4; dir++) cand.push([(x - bx) ** 2 + (y - by) ** 2, x, y, dir]);
    }
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  for (const [, x, y, dir] of cand) {
    if (!sim.canPlace('grab1', x, y, dir)) continue;
    // Bananen in Reichweite?
    const [w, h] = rotatedSize(def, dir);
    const cx = x + w / 2, cy = y + h / 2;
    let hasPile = false;
    for (let ty = Math.floor(cy - R); ty <= Math.ceil(cy + R) && !hasPile; ty++) for (let tx = Math.floor(cx - R); tx <= Math.ceil(cx + R); tx++) {
      if (inBounds(tx, ty) && sim.pile[tileIndex(tx, ty)] && (tx + 0.5 - cx) ** 2 + (ty + 0.5 - cy) ** 2 <= R * R) { hasPile = true; break; }
    }
    if (!hasPile) continue;
    const [ox, oy] = outputCell({ x, y, dir, type: 'grab1' });
    const foot = new Set(sim.footprint('grab1', x, y, dir).map(([fx, fy]: [number, number]) => tileIndex(fx, fy)));
    const free = (fx: number, fy: number) => sim.cellFree(fx, fy) && !foot.has(tileIndex(fx, fy));
    if (!free(ox, oy)) continue;
    // Kürzester Weg (Breitensuche) vom Ausgang bis neben die Base
    const prev = new Map<number, number>();
    const start = tileIndex(ox, oy);
    prev.set(start, -1);
    const queue = [start];
    let goal = -1;
    for (let qi = 0; qi < queue.length && queue.length < 4000; qi++) {
      const c = queue[qi], cxx = c % MAP_W, cyy = (c / MAP_W) | 0;
      if (isTarget(cxx, cyy) >= 0) { goal = c; break; }
      if (prev.size > 25 * 25) break;
      for (let d = 0; d < 4; d++) {
        const nx = cxx + DX[d], ny = cyy + DY[d];
        const ni = tileIndex(nx, ny);
        if (!inBounds(nx, ny) || prev.has(ni) || !free(nx, ny)) continue;
        prev.set(ni, c);
        queue.push(ni);
      }
    }
    if (goal < 0) continue;
    const path: number[] = [];
    for (let c = goal; c !== -1; c = prev.get(c)!) path.unshift(c);
    if (path.length > 30) continue;
    const cost = def.price + path.length * BELT_TIERS[0].price;
    sim.money += cost; // Geschenk: genau so viel, wie die Linie kostet
    sim.place('grab1', x, y, dir);
    for (let i = 0; i < path.length; i++) {
      const px = path[i] % MAP_W, py = (path[i] / MAP_W) | 0;
      let d: number;
      if (i < path.length - 1) {
        const nx = path[i + 1] % MAP_W, ny = (path[i + 1] / MAP_W) | 0;
        d = DX.findIndex((dx, k) => px + dx === nx && py + DY[k] === ny);
      } else d = isTarget(px, py);
      sim.placeBelt(px, py, d, 0);
    }
    return { x, y, cost };
  }
  return null;
}

// Mega-Fabrik: Ring um den Berg + komplette Kette
// Ein U-förmiges Hyper-Band läuft links, oben und rechts um den Bananenberg. Drei Sammelroboter füllen es,
// rechts geht es senkrecht durch alle neun Maschinen (Stufe 10) bis zum Exportzentrum.
// Schenkt genau das nötige Geld. Rückgabe: Kosten oder ein Grund, warum es nicht geht.
export function buildMegaFactory(sim: any): { cost: number } | { error: string } {
  let x0 = MAP_W, x1 = 0, y0 = MAP_H, y1 = 0;
  for (let i = 0; i < sim.pile.length; i++) if (sim.pile[i]) {
    const x = i % MAP_W, y = (i / MAP_W) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < x0) return { error: 'Der Bananenberg ist leer.' };
  const L = x0 - 2, R = x1 + 2, T = Math.max(4, y0 - 2), B = y1;
  const midY = Math.round((T + B) / 2), midX = Math.round((L + R) / 2);
  const TIER = BELT_TIERS.length - 1;
  const RB = B + 1;              // untere Ringseite
  const chainTop = RB + 1;
  const belts: [number, number, number][] = [];
  // oben und unten: von der Mitte nach außen zu den beiden Seiten
  for (const ry of [T, RB]) {
    for (let x = L + 1; x < midX; x++) belts.push([x, ry, 2]);
    for (let x = midX; x < R; x++) belts.push([x, ry, 0]);
  }
  // beide Seiten laufen nach unten in die Produktionsketten
  for (let y = T; y < chainTop; y++) belts.push([L, y, 1], [R, y, 1]);
  // zwei komplette Ketten: 9 Maschinen (Stufe 10) untereinander, am Ende je ein Exportzentrum
  const chain = ['peeler', 'cutter', 'oven', 'caramel', 'choco', 'glaze', 'refine', 'pack', 'premium'];
  const parts: { type: string; x: number; y: number; dir: number; level: number }[] = [];
  let y = chainTop;
  for (const col of [L, R]) {
    y = chainTop;
    for (const t of chain) {
      const w = BUILDINGS[t].w;
      parts.push({ type: t, x: col - (w - 1 - Math.floor(w / 2)), y, dir: 1, level: MAX_LEVEL });
      y += w;
      belts.push([col, y, 1]);
      y += 1;
    }
    parts.push({ type: 'sell3', x: col - 1, y, dir: 1, level: 1 });
  }
  if (y + 3 > MAP_H) return { error: 'Zu wenig Platz unter dem Berg.' };
  // Acht Mega-Sammler (Stufe 10, Greifradius 21) rund um den Ring, je zwei pro Seite.
  // Jeder legt ca. 20 Bananen/s aufs Band – zusammen genau so viel, wie die zwei Ketten schaffen.
  const LV = MAX_LEVEL;
  for (const dy of [-9, 3]) {
    parts.push({ type: 'mega', x: L - 4, y: midY + dy, dir: 0, level: LV });   // links, Ausgang nach rechts
    parts.push({ type: 'mega', x: R + 1, y: midY + dy, dir: 2, level: LV });   // rechts, Ausgang nach links
  }
  for (const dx of [-14, 9]) {
    parts.push({ type: 'mega', x: midX + dx, y: T - 4, dir: 1, level: LV });   // oben, Ausgang nach unten
    parts.push({ type: 'mega', x: midX + dx, y: RB + 1, dir: 3, level: LV });  // unten, Ausgang nach oben
  }
  // Ist alles frei?
  const used = new Set<number>();
  for (const [bx, by] of belts) {
    if (!inBounds(bx, by) || !sim.cellFree(bx, by) || used.has(tileIndex(bx, by))) return { error: 'Kein Platz für den Ring – dort steht schon etwas. Reiß es ab oder starte ein neues Spiel.' };
    used.add(tileIndex(bx, by));
  }
  for (const p of parts) {
    if (!sim.canPlace(p.type, p.x, p.y, p.dir)) return { error: 'Kein Platz für die Produktionskette – dort steht schon etwas.' };
    for (const [fx, fy] of sim.footprint(p.type, p.x, p.y, p.dir)) {
      if (used.has(tileIndex(fx, fy))) return { error: 'Kein Platz für die Produktionskette.' };
      used.add(tileIndex(fx, fy));
    }
  }
  const cost = belts.length * BELT_TIERS[TIER].price + parts.reduce((a, p) => a + buildCost(p.type, p.level), 0);
  // Geschenk: genau so viel, wie alles kostet (danach exakt der alte Kontostand – ohne Rundungsfehler)
  const before = sim.money;
  sim.money += cost + 1;
  // Verkaufs-Anlagen zuletzt: ihre LKW-Straßen sollen um die übrigen Gebäude herum führen
  const isSell = (t: string) => BUILDINGS[t].category === 'sell';
  for (const p of [...parts.filter((q) => !isSell(q.type)), ...parts.filter((q) => isSell(q.type))]) sim.place(p.type, p.x, p.y, p.dir, { level: p.level });
  for (const [bx, by, d] of belts) sim.placeBelt(bx, by, d, TIER);
  sim.money = before;
  sim.grantPower();
  return { cost };
}

// Endausbau: das Bananen-Kraftwerk
// Ring um den Berg, 8 Schaufelradbagger, 2 Fusionsreaktoren mit Kühltürmen, 2 Raumhäfen.
export function buildEndgame(sim: any): { cost: number } | { error: string } {
  let x0 = MAP_W, x1 = 0, y0 = MAP_H, y1 = 0;
  for (let i = 0; i < sim.pile.length; i++) if (sim.pile[i]) {
    const x = i % MAP_W, y = (i / MAP_W) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < x0) return { error: 'Der Bananenberg ist leer.' };
  const L = x0 - 2, R = x1 + 2, T = y0 - 2, RB = y1 + 1;
  const midY = Math.round((T + RB) / 2), midX = Math.round((L + R) / 2);
  const TIER = BELT_TIERS.length - 1;
  if (T - 28 < 1 || RB + 28 > MAP_H - 1 || L - 8 < 1 || R + 8 > MAP_W - 1) return { error: 'Zu wenig Platz rund um den Berg.' };
  // Ring um den Berg: jede Seite fließt von ihrer Mitte zu den beiden Ecken
  const belts: [number, number, number][] = [];
  for (const ry of [T, RB]) {
    for (let x = L + 1; x < midX; x++) belts.push([x, ry, 2]);
    for (let x = midX; x < R; x++) belts.push([x, ry, 0]);
  }
  for (const cx of [L, R]) {
    for (let y = T + 1; y < midY; y++) belts.push([cx, y, 3]);
    for (let y = midY; y < RB; y++) belts.push([cx, y, 1]);
  }
  // Ecken: oben geht es nach oben, unten nach unten – in je einen Fusionsreaktor und dahinter einen Raumhafen
  const parts: { type: string; x: number; y: number; dir: number; level: number }[] = [];
  for (const cx of [L, R]) {
    belts.push([cx, T, 3]);
    parts.push({ type: 'reactor', x: cx - 7, y: T - 15, dir: 3, level: MAX_LEVEL });
    belts.push([cx, T - 16, 3]);
    parts.push({ type: 'port', x: cx - 5, y: T - 27, dir: 3, level: 1 });
    belts.push([cx, RB, 1]);
    parts.push({ type: 'reactor', x: cx - 7, y: RB + 1, dir: 1, level: MAX_LEVEL });
    belts.push([cx, RB + 16, 1]);
    parts.push({ type: 'port', x: cx - 5, y: RB + 17, dir: 1, level: 1 });
  }
  // 14 Schaufelradbagger rund um den Ring
  for (const dy of [-24, -10, 4, 18]) {
    if (midY + dy < T + 1 || midY + dy + 6 > RB) continue;
    parts.push({ type: 'wheel', x: L - 6, y: midY + dy, dir: 0, level: 1 });
    parts.push({ type: 'wheel', x: R + 1, y: midY + dy, dir: 2, level: 1 });
  }
  for (const dx of [-21, -3, 15]) {
    parts.push({ type: 'wheel', x: midX + dx, y: T - 6, dir: 1, level: 1 });
    parts.push({ type: 'wheel', x: midX + dx, y: RB + 1, dir: 3, level: 1 });
  }
  const used = new Set<number>();
  for (const [bx, by] of belts) {
    if (!inBounds(bx, by) || !sim.cellFree(bx, by) || used.has(tileIndex(bx, by))) return { error: 'Kein Platz für das Kraftwerk – dort steht schon etwas. Am besten in einem neuen Spiel bauen.' };
    used.add(tileIndex(bx, by));
  }
  for (const p of parts) {
    if (!sim.canPlace(p.type, p.x, p.y, p.dir)) return { error: 'Kein Platz für das Kraftwerk – dort steht schon etwas. Am besten in einem neuen Spiel bauen.' };
    for (const [fx, fy] of sim.footprint(p.type, p.x, p.y, p.dir)) {
      if (used.has(tileIndex(fx, fy))) return { error: 'Kein Platz für das Kraftwerk.' };
      used.add(tileIndex(fx, fy));
    }
  }
  const cost = belts.length * BELT_TIERS[TIER].price + parts.reduce((a, p) => a + buildCost(p.type, p.level), 0);
  const before = sim.money;
  sim.money += cost + 1;
  // Verkaufs-Anlagen zuletzt: ihre LKW-Straßen sollen um die übrigen Gebäude herum führen
  const isSell = (t: string) => BUILDINGS[t].category === 'sell';
  for (const p of [...parts.filter((q) => !isSell(q.type)), ...parts.filter((q) => isSell(q.type))]) sim.place(p.type, p.x, p.y, p.dir, { level: p.level });
  for (const [bx, by, d] of belts) sim.placeBelt(bx, by, d, TIER);
  sim.money = before;
  sim.grantPower();
  return { cost };
}

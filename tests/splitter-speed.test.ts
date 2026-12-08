import { it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { BELT_TIERS, PILE_CX, PILE_CY } from '../src/sim/defs';
it('Teiler schafft so viel wie ein gerades Band (auch Hyper, mehrere Bananen pro Takt)', () => {
  const res: Record<string, number> = {};
  for (let tier = 0; tier < BELT_TIERS.length; tier++) for (const node of [false, true]) {
    const sim = Sim.newGame(); sim.money = 1e12; sim.stats.reqPower = false; sim.stats.skillGate = false;
    const X = PILE_CX + 40, Y = PILE_CY + 30;
    for (let x = X; x < X + 20; x++) sim.placeBelt(x, Y, 0, tier);
    let sp: any = null;
    if (node) { sp = sim.place('splitter', X + 20, Y, 0); for (const dy of [1, -1]) for (let k = 1; k < 20; k++) sim.placeBelt(X + 20, Y + dy * k, dy > 0 ? 1 : 3, tier); }
    else for (let x = X + 20; x < X + 40; x++) sim.placeBelt(x, Y, 0, tier);
    let passed = 0;
    for (let t = 0; t < 20 * 90; t++) { if (t === 20 * 60) passed = 0;
      for (let k = 0; k < 15; k++) for (let r = 0; r < 4; r++) (sim as any).pushInto(X + k, Y, 1, { s: 0, q: 1, p: 0, dp: 0 }, 0);
      sim.step();
      // clear ends
      for (const [ex, ey] of node ? [[X + 20, Y + 19], [X + 20, Y - 19]] : [[X + 39, Y]]) { const e: any = sim.entAt(ex, ey); passed += e.items.length; e.items.length = 0; }
    }
    res[tier + (node ? 's' : 'b')] = passed / 30;
  }
  for (let tier = 0; tier < BELT_TIERS.length; tier++) expect(res[tier + 's']).toBeGreaterThanOrEqual(res[tier + 'b'] * 0.95);
  expect(res['4s']).toBeGreaterThan(50);
});

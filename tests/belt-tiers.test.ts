import { it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { PILE_CX, PILE_CY, SIM_HZ, BELT_TIERS, beltThroughput, BUILDINGS } from '../src/sim/defs';
it('Neue Band-Stufen (Quanten bis Gravitron) schaffen ihren Durchsatz', () => {
  const old = BUILDINGS.port.rate; BUILDINGS.port.rate = 1e6; // Raumhafen soll nicht bremsen
  for (const tier of [4, 5, 6, 7, 8]) {
    const sim = Sim.newGame(); sim.money = 1e12; sim.stats.reqPower = false; sim.stats.skillGate = false; sim.noRoads = true;
    let p: any = null, X = 0, Y = 0;
    for (let k = 0; k < 60 && !p; k++) { X = PILE_CX + 40 + (k % 4) * 14; Y = PILE_CY + 25 + Math.floor(k / 4) * 14; p = sim.place('port', X + 10, Y - 5, 0); }
    const belts: any[] = []; for (let i = 0; i < 10; i++) belts.push(sim.placeBelt(X + i, Y, 0, tier));
    sim.step();
    const b0 = (sim as any).entAt(X, Y);
    let n0 = 0;
    for (let t = 0; t < SIM_HZ * 10; t++) {
      const cap = BELT_TIERS[tier].cap; const sp = 1 / cap;
      if (!b0.items.length) b0.items.push({ s: 9, q: 1, p: 1, dp: 0 }); while (b0.items.length < cap && b0.items[b0.items.length - 1].p - sp >= 0) b0.items.push({ s: 9, q: 1, p: b0.items[b0.items.length - 1].p - sp, dp: 0 });
      sim.step();
      if (t === SIM_HZ * 5) n0 = p.processed;
    }
    expect((p.processed - n0) / 5).toBeGreaterThan(beltThroughput(tier) * 0.95);
  }
  BUILDINGS.port.rate = old;
});

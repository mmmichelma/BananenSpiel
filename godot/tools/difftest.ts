/*
 * Vergleichstest TS ↔ Godot: spielt Szenarien mit der TS-Simulation durch und schreibt jede
 * Aktion (Methodenaufrufe, Feld-Änderungen, Takte) samt Ergebnis und Zwischenständen in JSON.
 * godot/tests/t_diff.gd spielt dieselben Aktionen ab und vergleicht alles.
 * Aufruf: npx vite-node godot/tools/difftest.ts
 */
import { writeFileSync } from 'fs';
import { Sim } from '../../src/sim/sim';
import { applyCmd, simHash } from '../../src/sim/commands';
import { PILE_CY, BUILDINGS } from '../../src/sim/defs';
import { buildDemoLine, buildMegaFactory, buildEndgame } from '../../tests/helpers/bigBuilds';

type Op = Record<string, unknown>;

// Kommazahlen bitgenau übertragen (Godots JSON-Leser rundet die letzte Stelle manchmal anders)
function f64(v: number): unknown {
  if (Number.isInteger(v) && Math.abs(v) < 2 ** 53) return v;
  const b = Buffer.alloc(8);
  b.writeDoubleLE(v);
  return { f64: b.toString('hex') };
}

function enc(v: unknown): unknown {
  if (v === undefined) return null;
  if (v && typeof v === 'object' && 'kind' in (v as object) && 'id' in (v as object)) return { ent: (v as { id: number }).id };
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  if (v instanceof Set) return [...v];
  return v;
}

function recorder(sim: Sim, ops: Op[]) {
  let depth = 0;
  const proxy = new Proxy(sim, {
    get(t, k, r) {
      const v = Reflect.get(t, k, t);
      if (typeof v !== 'function' || typeof k !== 'string') return v;
      return (...args: unknown[]) => {
        depth++;
        let ret: unknown;
        try { ret = v.apply(t, args); } finally { depth--; }
        if (depth === 0 && !['entAt', 'cellFree', 'canPlace', 'footprint', 'buildingList', 'audit'].includes(k)) ops.push({ op: 'call', m: k, args: JSON.parse(JSON.stringify(args)), ret: enc(ret) });
        return ret;
      };
    },
    set(t, k, v) {
      Reflect.set(t, k, v);
      if (typeof k === 'string') ops.push({ op: 'set', k, v: typeof v === 'number' ? f64(v) : v });
      return true;
    },
  });
  return proxy;
}

function check(sim: Sim, ops: Op[]) {
  const a = sim.audit();
  ops.push({ op: 'check', hash: simHash(sim), money: f64(sim.money), audit: [a.pile, a.factory, a.manual, a.sold], power: [sim.power.demand, sim.power.supply, sim.power.factor] });
}

function steps(sim: Sim, ops: Op[], n: number, every = 50) {
  for (let i = 0; i < n; i += every) {
    const k = Math.min(every, n - i);
    for (let j = 0; j < k; j++) sim.step();
    ops.push({ op: 'step', n: k });
    check(sim, ops);
  }
}

function cmd(sim: Sim, ops: Op[], c: Parameters<typeof applyCmd>[2], pid = 'me') {
  const ok = applyCmd(sim, pid, c);
  ops.push({ op: 'cmd', pid, c: JSON.parse(JSON.stringify(c)), ret: ok });
}

const scenarios: Record<string, (ops: Op[]) => Sim> = {
  hand(ops) {
    const sim = Sim.newGame();
    const p = recorder(sim, ops);
    check(sim, ops);
    for (let r = 0; r < 6; r++) {
      const tile = p.nearestPileTile(150, PILE_CY + 30);
      cmd(sim, ops, { k: 'take', tile });
      for (let s = 0; s < 3; s++) cmd(sim, ops, { k: 'peel', strip: s });
      const base = sim.buildingList().find((b) => b.type === 'base')!;
      cmd(sim, ops, { k: 'sellHand', station: base.id });
      steps(sim, ops, 20, 10);
    }
    p.money += 500;
    cmd(sim, ops, { k: 'buyHand', id: 'hands' });
    return sim;
  },
  demo(ops) {
    const sim = Sim.newGame();
    const p = recorder(sim, ops);
    buildDemoLine(p);
    check(sim, ops);
    steps(sim, ops, 3000);
    // Umbauen: alles verbessern, ein Teiler, Rückgängig
    p.money += 1e6;
    const ids = sim.buildingList().filter((b) => !BUILDINGS[b.type].fixed).map((b) => b.id);
    cmd(sim, ops, { k: 'upgrade', ids });
    cmd(sim, ops, { k: 'beltsAll', tier: 2 });
    steps(sim, ops, 1000);
    cmd(sim, ops, { k: 'demolish', ids: ids.slice(0, 1) });
    steps(sim, ops, 400);
    cmd(sim, ops, { k: 'undo' });
    steps(sim, ops, 400);
    return sim;
  },
  mega(ops) {
    const sim = Sim.newGame();
    const p = recorder(sim, ops);
    buildMegaFactory(p);
    check(sim, ops);
    steps(sim, ops, 4000, 100);
    return sim;
  },
  endgame(ops) {
    const sim = Sim.newGame();
    const p = recorder(sim, ops);
    buildEndgame(p);
    check(sim, ops);
    steps(sim, ops, 2000, 100);
    return sim;
  },
};

const out: Record<string, unknown> = {};
for (const [name, fn] of Object.entries(scenarios)) {
  const ops: Op[] = [];
  const t = Date.now();
  const sim = fn(ops);
  out[name] = { ops, save: JSON.parse(JSON.stringify(sim.serialize())) };
  console.log(name, ops.length, 'ops', Date.now() - t, 'ms', simHash(sim));
}
writeFileSync(new URL('../tests/diff/cases.json', import.meta.url), JSON.stringify(out));

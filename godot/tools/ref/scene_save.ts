// Baut eine große Test-Fabrik in der three.js-Simulation und speichert sie als Spielstand
// (für Godot-Darstellungstests). Aufruf: npx vite-node godot/tools/ref/scene_save.ts [mega|end]
import { writeFileSync, mkdirSync } from 'node:fs';
import { Sim } from '../../../src/sim/sim';
import { buildDemoLine, buildMegaFactory, buildEndgame } from '../../../tests/helpers/bigBuilds';
const kind = process.argv[2] || 'mega';
const sim: any = new Sim();
buildDemoLine(sim);
const r = kind === 'end' ? buildEndgame(sim) : buildMegaFactory(sim);
console.log(r);
for (let i = 0; i < 1200; i++) sim.step();
mkdirSync('godot/tests/data', { recursive: true });
writeFileSync(`godot/tests/data/${kind}.json`, JSON.stringify(sim.serialize()));
console.log('ents', sim.ents.size, 'money', Math.round(sim.money));

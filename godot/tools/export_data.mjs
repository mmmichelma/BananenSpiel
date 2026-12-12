// Schreibt alle Spielwerte aus src/sim (defs.ts, recipes.ts) nach godot/data/defs.json,
// damit die Godot-Version exakt dieselben Zahlen nutzt. Aufruf: node godot/tools/export_data.mjs
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'fs';
const entry = `
import * as D from '../../src/sim/defs';
import * as R from '../../src/sim/recipes';
const out = {};
for (const [k, v] of Object.entries({ ...D, ...R })) {
  if (typeof v === 'function') continue;
  out[k] = v instanceof Set ? [...v] : v;
}
console.log(JSON.stringify(out));
`;
const res = await build({ stdin: { contents: entry, resolveDir: new URL('.', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'esm' });
const code = res.outputFiles[0].text;
mkdirSync(new URL('../data/', import.meta.url).pathname, { recursive: true });
const tmp = new URL('../data/.tmp.mjs', import.meta.url).pathname;
writeFileSync(tmp, code);
const { execFileSync } = await import('child_process');
const json = execFileSync('node', [tmp]).toString();
writeFileSync(new URL('../data/defs.json', import.meta.url).pathname, JSON.stringify(JSON.parse(json), null, 1));
(await import('fs')).unlinkSync(tmp);
console.log('defs.json geschrieben');

// Startet vite + Chromium und schreibt godot/assets/models/<typ>.json (+ shared.json)
// Aufruf: node godot/tools/models/export.mjs [typ ...]
import { createServer } from 'vite';
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
execSync('node ' + path.join(here, 'transform.mjs'), { stdio: 'inherit' });
const out = path.join(root, 'godot/assets/models');
mkdirSync(out, { recursive: true });
const server = await createServer({ root, configFile: false, server: { port: 8131 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('Browser:', m.text()); });
page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
await page.goto('http://localhost:8131/godot/tools/models/export.html');
await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
writeFileSync(path.join(root, 'godot/tests/diff/geo.json'), JSON.stringify(await page.evaluate(() => window.geoTests())));
let types = await page.evaluate(() => window.modelTypes);
if (process.argv.length > 2) types = process.argv.slice(2).filter((t) => t !== 'world');
let total = 0;
for (const t of types) {
  const r = await page.evaluate((t) => window.exportModel(t), t);
  const s = JSON.stringify(r);
  total += s.length;
  writeFileSync(path.join(out, t + '.json'), s);
  console.log(t.padEnd(12), String(Math.round(s.length / 1024)).padStart(5) + ' KB', JSON.stringify(r.stats));
}
if (process.argv.length <= 2 || process.argv.includes('world')) {
  const w = await page.evaluate(() => window.exportWorld());
  const s = JSON.stringify(w);
  writeFileSync(path.join(root, 'godot/assets/world.json'), s);
  console.log('Welt', Math.round(s.length / 1024), 'KB', JSON.stringify(w.stats));
}
const shared = await page.evaluate(() => window.exportShared());
writeFileSync(path.join(out, 'shared.json'), JSON.stringify(shared));
console.log('gesamt', Math.round(total / 1024), 'KB, gemeinsam', Math.round(JSON.stringify(shared).length / 1024), 'KB');
await browser.close();
await server.close();

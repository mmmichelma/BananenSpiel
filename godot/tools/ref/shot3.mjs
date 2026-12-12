// Referenzbild aus der three.js-Version: node godot/tools/ref/shot3.mjs out.png [tx tz dist yaw pitch]
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const [out, ...c] = process.argv.slice(2);
const cam = [160, 240, 82, 0, 0.82].map((v, i) => (c[i] !== undefined ? Number(c[i]) : v));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
page.on('console', (m) => { if (m.text().startsWith('REF ')) console.log(m.text()); });
await page.goto('file://' + path.join(root, 'banana-mountain-solo.html'));
await page.waitForFunction(() => window.__bm && window.__bm.r, null, { timeout: 120000 });
await page.waitForTimeout(3000);
await page.evaluate((cam) => {
  const e = window.__bm;
  e.startFromTitle();
  e.settings.lookDone = true;
  e.tut = null; e.settings.hints = false;
  e.setView('build');
  const r = e.r;
  r.dayNight = false;
  r.dayPhase = 0.5;
  Object.assign(r.cam, { tx: cam[0], tz: cam[1], dist: cam[2], yaw: cam[3], pitch: cam[4], follow: false, fp: false });
  e.cam = r.cam;
  const st = document.createElement('style'); st.textContent = 'body *:not(canvas):not(.app):not(#root){visibility:hidden !important}'; document.head.appendChild(st);
  r.setGrid(false);
}, cam);
if (process.env.SAVE) {
  // Spielstand laden (z. B. godot/tests/data/mega.json)
  const txt = fs.readFileSync(process.env.SAVE, 'utf8');
  await page.evaluate(async (txt) => { await window.__bm.importSave(new File([txt], 's.json', { type: 'application/json' })); }, txt);
  await page.evaluate(() => { const r = window.__bm.r; r.dayNight = false; r.dayPhase = 0.5; });
}
if (process.env.EVAL) await page.evaluate((code) => { const r = window.__bm.r; new Function('r', code)(r); }, process.env.EVAL);
await page.waitForTimeout(1500);
await page.evaluate((cam) => { Object.assign(window.__bm.r.cam, { tx: cam[0], tz: cam[1], dist: cam[2], yaw: cam[3], pitch: cam[4], follow: false, fp: false }); }, cam);
await page.waitForTimeout(800);
await page.screenshot({ path: out });
await browser.close();

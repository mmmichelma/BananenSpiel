// Erzeugt die App-Symbole (Banane auf dunklem Grund) mit dem vorhandenen Chromium
const { chromium } = require('playwright');
const fs = require('fs');
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1b1f27"/><path d="M12 38 Q31 56 52 22 Q48 18 44 22 Q34 42 14 32 Z" fill="#ffd21f" stroke="#a07800" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
(async () => {
const b = await chromium.launch();
for (const s of [192, 512]) {
  const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(`<body style="margin:0;background:#1b1f27">${svg(s)}</body>`);
  fs.writeFileSync(`web-app/icon-${s}.png`, await p.screenshot({ omitBackground: false }));
  await p.close();
}
await b.close();
console.log('Symbole fertig');
})();

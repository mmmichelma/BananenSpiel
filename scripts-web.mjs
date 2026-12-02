// Baut die Website-App: Spiel (Online-Version) + Installier-Dateien (Manifest, Offline-Zwischenspeicher, Symbole)
import fs from 'fs';
import path from 'path';
const out = 'web-app';
fs.mkdirSync(out, { recursive: true });
let html = fs.readFileSync('banana-mountain-online.html', 'utf8');
const head = [
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="icon" href="icon-192.png">',
  '<link rel="apple-touch-icon" href="icon-192.png">',
].join('\n');
html = html.replace('<link rel="preconnect"', head + '\n<link rel="preconnect"');
html += `\n<script>if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(function(){});</script>\n`;
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'Banana Mountain', short_name: 'Banana Mountain', description: 'Fabrik-Simulator mit 1.000.000 Bananen – mit Freunden online',
  start_url: './', scope: './', display: 'fullscreen', orientation: 'landscape', background_color: '#1b1f27', theme_color: '#1b1f27',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
}, null, 2));
// Offline-Zwischenspeicher: Spieldatei bleibt auf dem Gerät, Server-Anfragen (Konto, Mehrspieler) gehen immer ins Netz
fs.writeFileSync(path.join(out, 'sw.js'), `const V='bm-${Date.now()}';
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(['./','index.html','manifest.webmanifest','icon-192.png'])).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));});
`);
fs.writeFileSync(path.join(out, '_headers'), '/*\n  Cache-Control: no-cache\n/sw.js\n  Cache-Control: no-cache\n');
fs.writeFileSync(path.join(out, 'netlify.toml'), '[[headers]]\n  for = "/*"\n  [headers.values]\n    Cache-Control = "no-cache"\n');
console.log('web-app/ bereit');

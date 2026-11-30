// nur zum Testen: startet das Spiel, macht nach 25 s ein Bildschirmfoto und beendet sich
const { app, BrowserWindow } = require('electron');
const path = require('path');
process.env.BM_TEST = '1';
require('./main.js');
app.on('browser-window-created', (_e, w) => w.webContents.on('console-message', (_e2, level, msg) => { if (level >= 2) console.log('KONSOLE', msg.slice(0, 300)); }));
app.whenReady().then(() => setTimeout(async () => {
  const w = BrowserWindow.getAllWindows()[0];
  const img = await w.webContents.capturePage();
  require('fs').writeFileSync(process.argv[process.argv.length - 1], img.toPNG());
  const info = await w.webContents.executeJavaScript('JSON.stringify({ title: !!document.querySelector(".title-screen"), desktop: !!window.bmDesktop, font: getComputedStyle(document.body).fontFamily })');
  console.log('INFO', info);
  app.quit();
}, 60000));

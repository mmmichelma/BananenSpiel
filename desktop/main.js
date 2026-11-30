/*
 * Banana Mountain – Desktop-Version (für Steam).
 * Lädt das Spiel aus den eigenen Dateien (offline), verbindet sich – wenn Steam läuft –
 * mit Steamworks (Erfolge, Overlay) und speichert Spielstände im Benutzerordner.
 */
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------- Steam
let steam = null;
let steamworks = null;
function readAppId() {
  // 1. steam_appid.txt neben dem Programm (zum Testen) 2. steam.json im Spielordner
  for (const p of [path.join(path.dirname(process.execPath), 'steam_appid.txt'), path.join(__dirname, 'steam_appid.txt')]) {
    try { const id = parseInt(fs.readFileSync(p, 'utf8').trim(), 10); if (id > 0) return id; } catch { /* weiter */ }
  }
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'steam.json'), 'utf8')).appId; } catch { return undefined; }
}
try {
  steamworks = require('steamworks.js');
  steam = steamworks.init(readAppId());
  console.log('Steam verbunden als', steam.localplayer.getName());
} catch (e) {
  console.log('Steam nicht verfügbar – das Spiel läuft trotzdem.', e && e.message);
  steam = null;
}

// ---------------------------------------------------------------- Einstellungen des Fensters
const configFile = () => path.join(app.getPath('userData'), 'window.json');
function loadConfig() { try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { return { fullscreen: true }; } }
function saveConfig(c) { try { fs.writeFileSync(configFile(), JSON.stringify(c)); } catch { /* egal */ } }

let win = null;
function createWindow() {
  const cfg = loadConfig();
  win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1024, minHeight: 640,
    fullscreen: !!cfg.fullscreen,
    backgroundColor: '#1b1f27',
    title: 'Banana Mountain',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  // Schrift lokal (ohne Internet)
  win.webContents.on('did-finish-load', () => {
    const css = fs.readFileSync(path.join(__dirname, 'fonts', 'fonts.css'), 'utf8')
      .replace(/url\(\.\//g, 'url(' + 'file://' + path.join(__dirname, 'fonts').replace(/\\/g, '/') + '/');
    win.webContents.insertCSS(css);
  });
  // Links nach außen im normalen Browser öffnen, nie im Spielfenster
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  // F11: Vollbild umschalten
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { setFullscreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadFile(path.join(__dirname, 'game', 'index.html'));
}
function setFullscreen(on) {
  if (!win) return;
  win.setFullScreen(!!on);
  const c = loadConfig(); c.fullscreen = !!on; saveConfig(c);
}

// ---------------------------------------------------------------- Schnittstelle zum Spiel
ipcMain.on('bm:quit', () => app.quit());
ipcMain.on('bm:fullscreen', (_e, on) => setFullscreen(on));
ipcMain.handle('bm:isFullscreen', () => !!(win && win.isFullScreen()));
ipcMain.handle('bm:steamInfo', () => steam ? { available: true, name: steam.localplayer.getName() } : { available: false });
ipcMain.on('bm:achievement', (_e, id) => {
  if (!steam || typeof id !== 'string' || !/^[A-Z0-9_]{1,40}$/.test(id)) return;
  try { if (!steam.achievement.isActivated(id)) steam.achievement.activate(id); } catch { /* unbekannter Erfolg */ }
});

app.whenReady().then(() => {
  createWindow();
  if (steamworks) { try { steamworks.electronEnableSteamOverlay(); } catch { /* kein Overlay */ } }
});
app.on('window-all-closed', () => app.quit());
// nur eine Instanz
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

// Sichere, kleine Schnittstelle für das Spiel (kein Node-Zugriff im Spiel selbst)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bmDesktop', {
  quit: () => ipcRenderer.send('bm:quit'),
  setFullscreen: (on) => ipcRenderer.send('bm:fullscreen', !!on),
  isFullscreen: () => ipcRenderer.invoke('bm:isFullscreen'),
  steamInfo: () => ipcRenderer.invoke('bm:steamInfo'),
  achievement: (id) => ipcRenderer.send('bm:achievement', String(id)),
});

'use strict';
// Runs in the sandboxed page before the game loads. It exposes a deliberately tiny API; the page
// gets no Node.js and no direct access to Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fablecraftDesktop', {
  platform: process.platform,

  // Window-level fullscreen, shared by F11 (handled in the main process) and the game's F key.
  toggleFullscreen: () => ipcRenderer.invoke('fc:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('fc:is-fullscreen'),
  onFullscreenChange: (callback) => {
    ipcRenderer.on('fc:fullscreen-changed', (_event, isFull) => callback(!!isFull));
  },

  // Close handshake: the window asks the game to save, then waits for closeReady() (5 s at most).
  onBeforeClose: (callback) => {
    ipcRenderer.on('fc:before-close', () => callback());
    ipcRenderer.send('fc:close-handler');
  },
  closeReady: () => ipcRenderer.send('fc:close-ready'),
});

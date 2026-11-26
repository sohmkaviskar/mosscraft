'use strict';
// Electron main process: opens FableCraft in a window and serves the Web_Build from app://fablecraft.
const { app, BrowserWindow, Menu, ipcMain, protocol, session } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { SCHEME, ORIGIN, CSP, isAppUrl, isAllowedPermission, resolveAppFile, mimeFor } = require('./policy.cjs');

const CLOSE_TIMEOUT_MS = 5000;

// Keep the profile folder name stable across releases (saved worlds live in it).
app.setName('MossCraft');

// Developer smoke check only: let frames run unthrottled so frame times show the real cost of a
// shader tier instead of being capped at the monitor's refresh rate.
// Smoke runs also keep the window "foreground" for Chromium. If another window covers it (or the
// screen locks), Chromium stops animation frames, which hangs the frame-time measurement.
if (!app.isPackaged && process.env.FABLECRAFT_SMOKE) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
}
if (!app.isPackaged && process.env.FABLECRAFT_SMOKE && process.env.FABLECRAFT_UNTHROTTLED) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}

// Must run before the app is ready. "standard" + "secure" make app:// behave like https:// for
// IndexedDB, Web Workers, Web Audio and the Storage API.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// Two instances would fight over the same IndexedDB profile, so only one may run.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
let hasCloseHandler = false; // the game registers a save handler once it has started
let closeApproved = false;
let closeTimer = null;

function webRoot() {
  // dev: <repo>/dist/web   packaged: <resources>/app.asar/dist/web
  return path.join(app.getAppPath(), 'dist', 'web');
}

function registerAppProtocol() {
  const root = webRoot();
  protocol.handle(SCHEME, async (request) => {
    const file = resolveAppFile(root, request.url);
    if (!file) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    try {
      const data = await fs.readFile(file);
      return new Response(data, {
        headers: {
          'Content-Type': mimeFor(file),
          'Content-Security-Policy': CSP,
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    }
  });
}

function lockDownSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(isAllowedPermission(permission) && isAppUrl(details.requestingUrl));
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    return isAllowedPermission(permission) && isAppUrl(requestingOrigin);
  });
}

function createWindow() {
  closeApproved = false;
  hasCloseHandler = false;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 640,
    minHeight: 360,
    title: 'MossCraft',
    backgroundColor: '#000000',
    show: false,
    icon: path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  const win = mainWindow;

  // No remote content, no extra windows.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  // F11 toggles fullscreen at window level; the game's F key goes through the same path (IPC below).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  const sendFullscreen = () => {
    if (!win.isDestroyed()) win.webContents.send('fc:fullscreen-changed', win.isFullScreen());
  };
  win.on('enter-full-screen', sendFullscreen);
  win.on('leave-full-screen', sendFullscreen);

  // Close handshake: let the game write its world before the window goes away.
  win.on('close', (event) => {
    if (closeApproved || !hasCloseHandler) return;
    event.preventDefault();
    if (closeTimer) return;
    win.webContents.send('fc:before-close');
    closeTimer = setTimeout(approveClose, CLOSE_TIMEOUT_MS);
  });
  win.webContents.on('render-process-gone', () => { closeApproved = true; });
  win.on('closed', () => { mainWindow = null; hasCloseHandler = false; });

  win.once('ready-to-show', () => win.show());
  win.loadURL(`${ORIGIN}/`);
}

function approveClose() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  closeApproved = true;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
}

// Only accept messages that come from our own page.
function fromApp(event) {
  return isAppUrl(event.senderFrame ? event.senderFrame.url : '');
}
ipcMain.handle('fc:toggle-fullscreen', (event) => {
  if (!fromApp(event) || !mainWindow) return false;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
  return mainWindow.isFullScreen();
});
ipcMain.handle('fc:is-fullscreen', (event) => fromApp(event) && !!mainWindow && mainWindow.isFullScreen());
ipcMain.on('fc:close-handler', (event) => { if (fromApp(event)) hasCloseHandler = true; });
ipcMain.on('fc:close-ready', (event) => { if (fromApp(event)) approveClose(); });

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

if (gotLock) {
  app.whenReady().then(() => {
    // No menu bar. macOS keeps a minimal app menu so Cmd+Q and Cmd+H still work.
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null);
    registerAppProtocol();
    lockDownSession();
    createWindow();
    // developer-only check, never active in a packaged build
    if (!app.isPackaged && process.env.FABLECRAFT_SMOKE) require('./smoke.cjs')(mainWindow, app);
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

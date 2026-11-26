'use strict';
// Developer smoke check for the desktop shell. Only loaded when the app is NOT packaged and
// FABLECRAFT_SMOKE is set:
//
//   $env:FABLECRAFT_SMOKE = "1"; $env:FABLECRAFT_SMOKE_OUT = "smoke.json"
//   npx electron . --user-data-dir=<temp folder>
//
// It loads the real game, checks the shell's security and platform features from inside the page,
// tests the close handshake, writes the results as JSON to FABLECRAFT_SMOKE_OUT and exits.
// Running it twice with the same --user-data-dir also proves saved data survives a restart.
const fs = require('node:fs');

const PAGE_CHECKS = `(async () => {
  const r = {};
  r.origin = location.origin;
  r.title = document.title;
  r.hasDesktopApi = typeof window.fablecraftDesktop === 'object';
  r.desktopApiKeys = r.hasDesktopApi ? Object.keys(window.fablecraftDesktop).sort() : [];
  r.noNodeGlobals = typeof require === 'undefined' && typeof process === 'undefined' && typeof module === 'undefined';
  r.webgl2 = !!document.createElement('canvas').getContext('webgl2');
  r.secureContext = window.isSecureContext;
  r.fatal = (document.getElementById('fatal') || {}).textContent || '';
  r.titleScreenShown = (document.getElementById('screens') || { children: [] }).children.length > 0;
  r.workerSourceSet = typeof globalThis.FABLECRAFT_WORKER_SOURCE === 'string' && globalThis.FABLECRAFT_WORKER_SOURCE.length > 1000;

  // a blob worker must start under the CSP
  r.blobWorker = await new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(new Blob(['postMessage("ok")'], { type: 'text/javascript' }));
      const w = new Worker(url);
      const t = setTimeout(() => resolve('timeout'), 3000);
      w.onmessage = (e) => { clearTimeout(t); resolve(e.data); };
      w.onerror = () => { clearTimeout(t); resolve('error'); };
    } catch (e) { resolve('throw: ' + e.message); }
  });

  // new windows are denied
  r.windowOpenBlocked = window.open('https://example.com') === null;

  // eval and inline script are blocked by the CSP
  try { new Function('return 1')(); r.evalBlocked = false; } catch { r.evalBlocked = true; }

  // IndexedDB persists across launches: write once, report what was there before
  r.idb = await new Promise((resolve) => {
    const open = indexedDB.open('fablecraft-smoke', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => resolve({ error: String(open.error) });
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const get = store.get('launches');
      get.onsuccess = () => {
        const before = get.result || 0;
        store.put(before + 1, 'launches');
        tx.oncomplete = () => { db.close(); resolve({ launchesBefore: before }); };
      };
    };
  });

  // window fullscreen round trip
  try {
    const on = await window.fablecraftDesktop.toggleFullscreen();
    await new Promise((res) => setTimeout(res, 500));
    const off = await window.fablecraftDesktop.toggleFullscreen();
    await new Promise((res) => setTimeout(res, 500));
    r.fullscreen = { on, off };
  } catch (e) { r.fullscreen = { error: e.message }; }
  return r;
})()`;

// Number of distinct colours in a sample of the captured picture. 1 means a blank screen.
function distinctColours(img) {
  const { width, height } = img.getSize();
  const bmp = img.toBitmap();
  const seen = new Set();
  const stepX = Math.max(1, Math.floor(width / 64)), stepY = Math.max(1, Math.floor(height / 64));
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      seen.add((bmp[i] << 16) | (bmp[i + 1] << 8) | bmp[i + 2]);
    }
  }
  return seen.size;
}

const TIER_ORDER = ['off', 'low', 'medium', 'high'];
const LOOKS = ['vanilla', 'cinematic'];

// Compiles every shader variant, then shows each tier with each look: checks the tier really took
// effect, saves a screenshot, rejects blank pictures and measures the average frame time.
async function shaderChecks(win, sleep, out) {
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const res = { compile: { total: 0, failed: 0 }, tiers: [], failures: [] };
  await js('window.game.freezeMenuTime = 4000'); // same view for every tier so pictures can be compared
  const compile = await js('window.game.renderer.pipeline.compileAll()');
  res.compile.total = compile.length;
  for (const c of compile) if (!c.ok) { res.compile.failed++; res.failures.push(`compile ${c.name}: ${c.log}`); }

  for (const look of LOOKS) {
    for (const tier of TIER_ORDER) {
      await js(`(() => { const g = window.game; g.settings.shaderTier = '${tier}'; g.settings.shaderPreset = '${look}'; g.applySettings(); })()`);
      await sleep(1200);
      const effective = await js('window.game.renderer.pipeline.effective');
      // resolves with -1 instead of hanging if the window stops getting animation frames
      const frameMs = await js(`new Promise((resolve) => {
        let n = 0, t0 = 0;
        const guard = setTimeout(() => resolve(-1), 8000);
        const f = (t) => { if (!t0) t0 = t; if (++n > 120) { clearTimeout(guard); resolve((t - t0) / 120); } else requestAnimationFrame(f); };
        requestAnimationFrame(f);
      })`);
      if (frameMs < 0) res.failures.push(`${tier}/${look}: no animation frames for 8 s (window hidden or covered?)`);
      const img = await win.webContents.capturePage();
      if (out) require('node:fs').writeFileSync(`${out}.shader-${tier}-${look}.png`, img.toPNG());
      const colours = distinctColours(img);
      res.tiers.push({ tier, look, effective, frameMs: Math.round(frameMs * 100) / 100, colours });
      if (effective !== tier) res.failures.push(`${tier}/${look}: tier did not take effect (running ${effective})`);
      if (colours <= 1) res.failures.push(`${tier}/${look}: the screenshot is a single colour`);
    }
  }
  await js("(() => { const g = window.game; g.settings.shaderTier = 'off'; g.settings.shaderPreset = 'vanilla'; g.freezeMenuTime = null; g.applySettings(); })()");
  return res;
}

// Opens every options tab (screenshots), then checks that the frame cap really limits the frame rate.
async function optionChecks(win, sleep, snap) {
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const res = { tabs: [], fps: {}, failures: [] };
  for (const tab of ['video', 'controls', 'audio', 'game']) {
    const ok = await js(`(() => { const u = window.game.ui; u.showOptions(() => u.showTitle(), '${tab}'); return u.screen === 'options' && u.screens.querySelectorAll('.grid .btn').length; })()`);
    res.tabs.push({ tab, buttons: ok });
    if (!ok) res.failures.push(`options tab "${tab}" did not open`);
    await sleep(250);
    await snap('options-' + tab);
  }
  await js('window.game.ui.showTitle()');
  // frames per second under each cap (the title panorama keeps drawing)
  for (const cap of [30, 60, 0]) {
    await js(`(() => { const g = window.game; g.settings.maxFps = ${cap}; g.applySettings(); })()`);
    await sleep(500);
    const frames = await js('new Promise((res) => { const g = window.game; const f0 = g.frame; setTimeout(() => res(g.frame - f0), 2000); })');
    res.fps[cap] = frames / 2;
  }
  await js('(() => { const g = window.game; g.settings.maxFps = 0; g.applySettings(); })()');
  if (Math.abs(res.fps[30] - 30) > 3) res.failures.push(`30 fps cap gave ${res.fps[30]} fps`);
  if (Math.abs(res.fps[60] - 60) > 4) res.failures.push(`60 fps cap gave ${res.fps[60]} fps`);
  if (res.fps[0] < res.fps[60] - 1) res.failures.push(`no cap (${res.fps[0]}) is slower than the 60 fps cap`);
  return res;
}

// Draws the title panorama at a fixed time until the picture stops changing (all chunks meshed and
// lit), then returns its fingerprint.
async function captureStableMenuFrame(win, sleep) {
  let last = null, same = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const f = await win.webContents.executeJavaScript('window.game && window.game.captureMenuFrame ? window.game.captureMenuFrame(4000) : null', true);
    if (f && last && f.hash === last.hash) same++; else same = 0;
    last = f;
    if (same >= 4) return f;
    await sleep(400);
  }
  throw new Error('title panorama never became stable');
}

module.exports = function runSmoke(win, app) {
  const out = process.env.FABLECRAFT_SMOKE_OUT || '';
  const result = { ok: false };
  const finish = (code) => {
    const text = JSON.stringify(result, null, 2);
    if (out) fs.writeFileSync(out, text); else console.log(text);
    app.exit(code);
  };
  // The test window is visible, so a stray click or key press would change the game under test
  // (open a world, cycle a setting). Ignore all input while the check runs.
  win.setIgnoreMouseEvents(true);
  win.webContents.on('before-input-event', (event) => event.preventDefault());
  const logs = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) logs.push(message); });
  win.webContents.on('render-process-gone', (_e, d) => { result.crashed = d; finish(2); });
  // diagnostics for "frame was disposed" failures: what navigated, what crashed, and where we were
  result.events = [];
  const note = (s) => result.events.push(`${new Date().toISOString().slice(11, 23)} ${s}`);
  win.webContents.on('did-start-navigation', (_e, url, inPlace, main) => note(`navigation ${main ? 'main' : 'sub'} ${inPlace ? 'in-place ' : ''}${url}`));
  win.webContents.on('did-fail-load', (_e, code, desc) => note(`load failed ${code} ${desc}`));
  win.webContents.on('unresponsive', () => note('page unresponsive'));
  app.on('child-process-gone', (_e, d) => note(`child process gone: ${d.type} ${d.reason}`));
  result.stage = 'start';
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const snap = async (name) => {
    if (!out) return;
    try {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(`${out}.${name}.png`, img.toPNG());
    } catch (e) { result[`snap_${name}`] = String(e); }
  };
  win.webContents.once('did-finish-load', () => {
    // give the game a moment to build its textures and show the title screen
    setTimeout(async () => {
      try {
        await sleep(300);
        await snap('title');
        if (process.env.FABLECRAFT_GOLDEN) {
          result.menuFrame = await captureStableMenuFrame(win, sleep);
          const file = process.env.FABLECRAFT_GOLDEN_FILE || '.golden/off-title.json';
          if (process.env.FABLECRAFT_GOLDEN === 'write') {
            fs.mkdirSync(require('node:path').dirname(file), { recursive: true });
            fs.writeFileSync(file, JSON.stringify(result.menuFrame, null, 2));
            result.golden = { written: file };
          } else {
            const want = JSON.parse(fs.readFileSync(file, 'utf8'));
            result.golden = { match: want.hash === result.menuFrame.hash && want.width === result.menuFrame.width && want.height === result.menuFrame.height, want, got: result.menuFrame };
            if (!result.golden.match) throw new Error('Off frame differs from the golden image');
          }
        }
        result.stage = 'shaders';
        result.shaders = await shaderChecks(win, sleep, out);
        result.stage = 'options';
        // any WebGL error logged while the tiers ran is a failure, even if the picture looks fine
        for (const m of logs) if (/WebGL/i.test(m)) result.shaders.failures.push('console: ' + m);
        if (result.shaders.failures.length) throw new Error('shader checks failed:\n  ' + [...new Set(result.shaders.failures)].join('\n  '));
        result.options = await optionChecks(win, sleep, snap);
        result.stage = 'page';
        if (result.options.failures.length) throw new Error('option checks failed:\n  ' + result.options.failures.join('\n  '));
        result.page = await win.webContents.executeJavaScript(PAGE_CHECKS, true);
        result.consoleErrors = logs.slice(0, 20);
        const started = Date.now();
        win.once('closed', () => {
          result.closeMs = Date.now() - started;
          result.ok = true;
          finish(0);
        });
        win.close(); // exercises the close handshake
      } catch (e) {
        result.error = String(e && e.stack || e);
        finish(1);
      }
    }, 4000);
  });
  setTimeout(() => { result.error = 'smoke timeout'; finish(3); }, 60000);
};

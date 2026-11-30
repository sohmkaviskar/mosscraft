// FableCraft - game bootstrap, main loop, input, camera and glue between the systems.
import { m4, clamp, lerp } from './math.js';
import { B, blocks, SEA, WH, FLUID, SOLID, TEX } from './blocks.js';
import { items, itemByKey, itemLight, I } from './items.js';
import { Renderer, lightRGB } from './renderer.js';
import { World } from './world.js';
import { BIOME } from './worldgen.js';
import { Player } from './player.js';
import { EntityManager, ItemEntity, FallingBlock, PrimedTNT, MOBS } from './mobs.js';
import { Living } from './entity.js';
import { Models } from './models.js';
import { Particles } from './particles.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { Save } from './save.js';
import { installFont } from './font.js';
import { loadFolderPack, resetTextures } from './textures.js';
import { platform } from './platform.js';
import { sanitizeShaderSettings, RT_TIERS, RT_LABELS } from './gfx/tiers.js';
import { OPTION_DEFAULTS, sanitizeOptions, frameGate, FOG_START, CROSSHAIR_SCALE } from './options.js';
import { KEYBIND_DEFAULTS, sanitizeKeybinds } from './keybinds.js';
import { activeShaderPackId, applyShaderPack } from './mods.js';
import { ControllerSys } from './controller.js';
import { createGameCore } from './core/index.js';
import { JournalTracker } from './journal.js';
import { ModManager } from './modapi.js';
import { PhotoMode } from './photomode.js';

const PI = Math.PI;
const DEFAULTS = {
  fov: 70, renderDist: 8, sensitivity: 1, gamma: 0.4, master: 1, music: 0.5, sfx: 1,
  clouds: true, bobbing: true, guiScale: 0, difficulty: 2, shaderTier: 'off', shaderPreset: 'vanilla',
  touchControls: 'auto', showMinimap: true, controllerHints: true, controllerRumble: true,
  controllerCursorSpeed: 520, triggerDeadzone: 0.2, keybinds: { ...KEYBIND_DEFAULTS }, ...OPTION_DEFAULTS,
};
const TEST = new URLSearchParams(location.search).has('test');

class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.fresh = new Set();
    this.mouse = [false, false, false];
    this.clicks = [0, 0, 0];
    this.dragLooking = false;
    document.body.classList.remove('photo-dragging');
    this.wheel = 0;
    this.locked = false;
    // free look: play without pointer lock when the browser refuses it
    this.freeLook = false;
    this.lockFails = 0;
    this.lockRetryAt = 0;
    this.onLockFail = null;
    this.mx = 0; this.my = 0; this.mouseIn = false;
    this.dragLooking = false; this._dragX = 0; this._dragY = 0;
    this._skipMove = 0;
    this.virtualDown = new Set();
    this.virtualFresh = new Set();
    this.moveAxes = { f: 0, s: 0 };
    this.gamepadActive = false;
    this._touchEl = null;
    this.controller = new ControllerSys(game);
    this._initTouch();
    const c = game.canvas;
    window.addEventListener('keydown', (e) => this._keydown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
    c.addEventListener('mousedown', (e) => {
      game.audio.init();
      if (!game.inWorld || game.ui.screen) return;
      if (game.photoMode && game.photoMode.active) {
        if (!game.ui._photoPickMode) {
          this.mouse[e.button] = true;
          this.dragLooking = true;
          this._dragX = e.clientX;
          this._dragY = e.clientY;
          document.body.classList.add('photo-dragging');
        }
        e.preventDefault();
        return;
      }
      if (!this.locked && !TEST) {
        if (performance.now() >= this.lockRetryAt) game.lockPointer(true);
        if (!this.freeLook) return;
      }
      this.mouse[e.button] = true;
      this.clicks[e.button]++;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      this.mouse[e.button] = false;
      if (this.dragLooking && !this.mouse[0] && !this.mouse[2]) {
        this.dragLooking = false;
        document.body.classList.remove('photo-dragging');
      }
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      this.mx = e.clientX; this.my = e.clientY; this.mouseIn = true;
      const pm = game.photoMode;
      const s = game.settings.sensitivity * 0.5 * 0.6 + 0.2, f = s * s * s * 8 * 0.15 * (PI / 180);
      if (pm && pm.active) {
        if (this.dragLooking && (e.buttons & 5) === 0) {
          this.dragLooking = false;
          document.body.classList.remove('photo-dragging');
          return;
        }
        if (!this.dragLooking || game.ui.screen || pm.playing) return;
        const dx = clamp(e.clientX - this._dragX, -80, 80);
        const dy = clamp(e.clientY - this._dragY, -80, 80);
        this._dragX = e.clientX;
        this._dragY = e.clientY;
        pm.cam.yaw += dx * f * 1.4;
        pm.cam.pitch = clamp(pm.cam.pitch + dy * f * 1.4 * (game.settings.invertY ? -1 : 1), -PI / 2 + 0.001, PI / 2 - 0.001);
        return;
      }
      if (!(this.locked || this.freeLook) || !this.active) return;
      if (this._skipMove > 0) { this._skipMove--; return; }
      const p = game.player;
      const zoomScale = game._zoomFov && game.settings.fov ? clamp(game._zoomFov / game.settings.fov, 0.005, 1) : 1;
      const dx = clamp(e.movementX || 0, -80, 80);
      const dy = clamp(e.movementY || 0, -80, 80);
      p.yaw += dx * f * zoomScale;
      p.pitch = clamp(p.pitch + dy * f * zoomScale * (game.settings.invertY ? -1 : 1), -PI / 2 + 0.001, PI / 2 - 0.001);
    });
    window.addEventListener('wheel', (e) => {
      if (this.active || (game.inWorld && !game.ui.screen && game.photoMode && game.photoMode.active)) {
        this.wheel += Math.sign(e.deltaY);
      }
    }, { passive: true });
    document.addEventListener('mouseleave', () => { this.mouseIn = false; });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === c;
      if (this.locked) {
        this.lockFails = 0;
        this.onLockFail = null;
        this.freeLook = false;
        this._skipMove = 2;
        document.body.classList.remove('freelook');
      } else if (was) {
        this.reset();
        if (game.inWorld && !game.ui.screen && !(game.photoMode && game.photoMode.active)) game.ui.showPause();
      }
    });
    document.addEventListener('pointerlockerror', () => { if (this.onLockFail) this.onLockFail(); });
  }
  get active() {
    const g = this.game;
    return g.inWorld && !g.ui.screen && (this.locked || this.freeLook || TEST || this._touchActive() || this.gamepadActive);
  }
  _touchActive() {
    const m = this.game.settings.touchControls;
    return m === 'on' || (m === 'auto' && platform.touch);
  }
  syncTouchVisibility() {
    if (!this._touchEl) return;
    const show = this.game.inWorld && !this.game.ui.screen && this._touchActive();
    this._touchEl.classList.toggle('hidden', !show);
  }
  _initTouch() {
    const root = document.createElement('div');
    root.id = 'touch-controls';
    root.className = 'hidden';
    const pad = document.createElement('div');
    pad.className = 'touch-pad';
    const knob = document.createElement('div');
    knob.className = 'touch-knob';
    pad.appendChild(knob);
    const btns = document.createElement('div');
    btns.className = 'touch-btns';
    const mkBtn = (label, onDown, onUp) => {
      const b = document.createElement('div');
      b.className = 'touch-btn';
      b.textContent = label;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.game.audio.init(); onDown(); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); onUp(); }, { passive: false });
      b.addEventListener('touchcancel', () => onUp());
      btns.appendChild(b);
    };
    mkBtn('MINE', () => { this.mouse[0] = true; this.clicks[0]++; }, () => { this.mouse[0] = false; });
    mkBtn('USE', () => { this.mouse[2] = true; this.clicks[2]++; }, () => { this.mouse[2] = false; });
    mkBtn('JUMP', () => { this.virtualDown.add('jump'); this.virtualFresh.add('jump'); }, () => { this.virtualDown.delete('jump'); });
    mkBtn('SNEAK', () => { this.virtualDown.add('sneak'); }, () => { this.virtualDown.delete('sneak'); });
    mkBtn('INV', () => { this.game.ui.openContainer('inventory'); }, () => {});
    mkBtn('MENU', () => { this.game.ui.showPause(); }, () => {});
    root.appendChild(pad);
    root.appendChild(btns);
    document.body.appendChild(root);
    this._touchEl = root;

    let padId = null, padCx = 0, padCy = 0;
    pad.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.audio.init();
      const t = e.changedTouches[0];
      padId = t.identifier;
      const r = pad.getBoundingClientRect();
      padCx = r.left + r.width / 2; padCy = r.top + r.height / 2;
    }, { passive: false });
    pad.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== padId) continue;
        const dx = clamp((t.clientX - padCx) / 42, -1, 1);
        const dy = clamp((t.clientY - padCy) / 42, -1, 1);
        knob.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
        this.moveAxes.s = -dx;
        this.moveAxes.f = -dy;
        if (-dy > 0.25) this.virtualDown.add('forward'); else this.virtualDown.delete('forward');
      }
    }, { passive: false });
    const resetPad = () => {
      padId = null; knob.style.transform = '';
      this.moveAxes.f = 0; this.moveAxes.s = 0;
      this.virtualDown.delete('forward');
    };
    pad.addEventListener('touchend', resetPad);
    pad.addEventListener('touchcancel', resetPad);

    let lookId = null, lx = 0, ly = 0;
    this.game.canvas.addEventListener('touchstart', (e) => {
      if (!this.game.inWorld || this.game.ui.screen) return;
      this.game.audio.init();
      if (lookId === null) {
        const t = e.changedTouches[0];
        lookId = t.identifier; lx = t.clientX; ly = t.clientY;
      }
    }, { passive: true });
    this.game.canvas.addEventListener('touchmove', (e) => {
      if (!this.active) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== lookId) continue;
        const dx = t.clientX - lx, dy = t.clientY - ly;
        lx = t.clientX; ly = t.clientY;
        const p = this.game.player, sens = 0.005 * this.game.settings.sensitivity;
        p.yaw += dx * sens;
        p.pitch = clamp(p.pitch + dy * sens * (this.game.settings.invertY ? -1 : 1), -PI / 2 + 0.001, PI / 2 - 0.001);
      }
    }, { passive: true });
    const endLook = (e) => {
      for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
    };
    this.game.canvas.addEventListener('touchend', endLook);
    this.game.canvas.addEventListener('touchcancel', endLook);
  }
  pollGamepad(dt) {
    this.controller.poll(dt, this);
  }
  reset() {
    this.keys.clear(); this.fresh.clear();
    this.virtualDown.clear(); this.virtualFresh.clear();
    this.moveAxes.f = 0; this.moveAxes.s = 0;
    this.mouse = [false, false, false];
    this.clicks = [0, 0, 0];
    this.dragLooking = false;
    document.body.classList.remove('photo-dragging');
  }
  down(code) {
    return this.keys.has(code);
  }
  pressed(code) {
    return this.fresh.delete(code);
  }
  action(name) {
    const code = this.game.settings.keybinds?.[name] || KEYBIND_DEFAULTS[name];
    return this.keys.has(code) || this.virtualDown.has(name);
  }
  actionPressed(name) {
    const code = this.game.settings.keybinds?.[name] || KEYBIND_DEFAULTS[name];
    return this.fresh.delete(code) || this.virtualFresh.delete(name);
  }
  takeClick(b) {
    if (this.clicks[b] > 0) { this.clicks[b]--; return true; }
    return false;
  }
  clearClicks() {
    this.clicks = [0, 0, 0];
    this.fresh.clear();
    this.wheel = 0;
  }
  _keydown(e) {
    const g = this.game, ui = g.ui;
    if (ui.keybindTarget) {
      e.preventDefault();
      ui.handleRebindKey(e.code);
      return;
    }
    if (e.target && (e.target.tagName === 'INPUT')) return;
    g.audio.init();
    this.keys.add(e.code);
    const kb = g.settings.keybinds || KEYBIND_DEFAULTS;
    if (e.code === 'F11' || (e.code === kb.fullscreen && !ui.screen)) { e.preventDefault(); g.toggleFullscreen(); return; }
    if (ui.minimap && ui.minimap.isFullOpen()) {
      if (e.code === 'Escape' || e.code === kb.fullmap || e.code === kb.minimap) {
        e.preventDefault();
        ui.minimap.closeFull();
      }
      return;
    }
    if (e.code === kb.screenshot && !e.repeat && g.inWorld) {
      if (g.photoMode && g.photoMode.active) g.capturePhoto(g.photoMode.ssaaScale, g.photoMode.transparentSky);
      else g.takeScreenshot();
      return;
    }
    if (ui.screen) {
      if (ui.key(e)) e.preventDefault();
      return;
    }
    if (!g.inWorld) return;
    if (e.code !== 'F11' && e.code !== 'F12' && !(e.metaKey || (e.ctrlKey && e.code !== 'KeyW' && e.code !== 'ControlLeft'))) e.preventDefault();
    if (!e.repeat) {
      // F3 + <key> debug hotkeys (Controls.md)
      if (this.keys.has(kb.debug)) {
        if (e.code === 'KeyD') { for (const l of ui.chatLines) l.el.remove(); ui.chatLines.length = 0; return; }
        if (e.code === 'KeyA') { for (const c of g.world.chunks.values()) if (c.dirty < 2) c.dirty = 2; g.chat('Reloaded chunks'); return; }
        if (e.code === 'KeyC') {
          const cmd = `/tp ${g.player.x.toFixed(2)} ${g.player.y.toFixed(2)} ${g.player.z.toFixed(2)}`;
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cmd).catch(() => {});
          g.chat(`Copied position: ${cmd}`, '#55ff55');
          return;
        }
        if (e.code === 'F4' || (e.code === 'KeyN' && e.altKey)) {
          const p = g.player;
          p.mode = p.mode === 'creative' ? 'survival' : 'creative';
          if (p.mode === 'survival') p.flying = false;
          ui.dirty = true;
          g.chat(`Switched game mode to ${p.mode[0].toUpperCase() + p.mode.slice(1)} Mode`, '#55ff55');
          return;
        }
      }
      if (e.code === kb.photomode && g.settings.modPhotoMode !== false) {
        g.photoMode.toggle();
        return;
      }
      if (g.photoMode && g.photoMode.active) {
        if (e.code === 'Escape') { g.photoMode.exit(); return; }
        if (e.code === 'Enter') { g.photoMode.addKeyframe(); g.ui.refreshPhotoOverlay(); return; }
        if (e.code === 'Backspace') { g.photoMode.deleteLastKeyframe(); g.ui.refreshPhotoOverlay(); return; }
        if (e.code === 'KeyH' || e.code === 'Tab') { g.photoMode._panelOpen = !g.photoMode._panelOpen; g.ui.refreshPhotoOverlay(); return; }
      }
      if (e.code === kb.inventory) { ui.openContainer('inventory'); return; }
      if (e.code === kb.recipes) { ui.openContainer('inventory'); ui.toggleRecipeBook(true); return; }
      if (e.code === kb.journal) { ui.showJournal(); return; }
      if (e.code === kb.chat) { ui.openChat(''); return; }
      if (e.code === kb.command) { ui.openChat('/'); return; }
      if (e.code === 'Escape') { if (this.locked) document.exitPointerLock(); else ui.showPause(); return; }
      if (e.code === kb.hud) { ui.hudHidden = !ui.hudHidden; ui.showHud(true); return; }
      if (e.code === kb.debug) { ui.debug = !ui.debug; ui.debugEl.textContent = ''; return; }
      if (e.code === kb.perspective) { g.view = (g.view + 1) % 3; return; }
      if (e.code === kb.fullmap) {
        if (ui.minimap && ui.minimap.toggleFull(g.world, g.player, (g.meta && g.meta.waypoints) || [])) {
          g.releasePointer();
        }
        return;
      }
      if (e.code === kb.minimap) {
        g.settings.showMinimap = !g.settings.showMinimap;
        if (ui.minimap) ui.minimap.setVisible(!!g.settings.showMinimap && g.inWorld && !ui.hudHidden);
        g.saveSettings();
        return;
      }
      if (e.code === kb.shaders) {
        const nextId = activeShaderPackId(g.settings) === 'off-vanilla' ? 'moss-shader' : 'off-vanilla';
        applyShaderPack(g.settings, nextId);
        g.applySettings();
        g.saveSettings();
        g.notify(nextId === 'moss-shader' ? 'Shaders: Moss Shader v1.0.1' : 'Shaders: OFF');
        return;
      }
      this.fresh.add(e.code);
    }
    this.keys.add(e.code);
  }
}

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem('mosscraft.settings') || localStorage.getItem('fablecraft.settings') || '{}') || {}; } catch (e) { /* storage unavailable */ }
    this.settings = { ...DEFAULTS, ...stored };
    Object.assign(this.settings, sanitizeShaderSettings(this.settings), sanitizeOptions(this.settings)); // unknown saved values -> defaults
    this.settings.keybinds = sanitizeKeybinds(this.settings.keybinds);
    this.renderer = new Renderer(this.canvas);
    this._notices = [];
    this.renderer.pipeline.onNotice = (msg) => this.notify(msg);
    this.models = new Models(this.renderer);
    this.audio = new AudioSys();
    this.save = new Save();
    this.save.onError = (msg) => this.notify(msg);
    this.core = createGameCore();
    this.events = this.core.events;
    this.modapi = new ModManager(this);
    for (const ev of ['block:break', 'block:place', 'player:join', 'player:chat', 'tick', 'mob:spawn', 'mob:death', 'world:load', 'weather:change', 'season:change']) {
      this.events.on(ev, (payload) => this.modapi.emit(ev, payload));
    }
    this.photoMode = new PhotoMode(this);
    this.modapi.loadFromAppEndpoint('mods');
    this.particles = new Particles(this);
    this.entities = new EntityManager(this);
    this.world = null; this.player = null; this.meta = null;
    this.inWorld = false; this.loading = false;
    this.view = 0;
    this.target = null;
    this.eyeFluid = 0;
    this.frame = 0; this.fps = 0; this._fpsN = 0; this._fpsT = 0;
    this.acc = 0; this.last = performance.now();
    this.peaceful = false; this.difficultyScale = 1;
    this.hm = m4.create(); this.hm2 = m4.create();
    this.light = [1, 1, 1];
    this.autosave = 0;
    this.ui = new UI(this);
    this.input = new Input(this);
    this.applySettings();
    this._customPackFiles = null;
    this.customPackName = null;
    this.applyResourcePacks();
    this._menuWorld();
    this.ui.showTitle();
    window.addEventListener('beforeunload', (e) => {
      if (this.inWorld) {
        this.saveWorld();
        if (this.input.locked) { e.preventDefault(); e.returnValue = ''; }
      }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.inWorld) this.saveWorld(); });
    // Desktop app: the window waits for this before closing so the world is on disk.
    if (platform.shell === 'electron') {
      const desktop = window.fablecraftDesktop;
      desktop.onBeforeClose(async () => {
        try { this.saveWorld(); await this.save.flush(); } catch (e) { console.warn('save before close failed', e); }
        desktop.closeReady();
      });
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  // ---- settings --------------------------------------------------------------------------
  saveSettings() {
    try { localStorage.setItem('mosscraft.settings', JSON.stringify(this.settings)); } catch (e) { /* storage unavailable */ }
  }
  applyResourcePacks(customFiles = this._customPackFiles, customLabel = this.customPackName) {
    this._customPackFiles = customFiles || null;
    this.customPackName = customLabel || null;
    const extraTex = [...TEX, ...Object.values(items).filter(Boolean).map((d) => d.icon).filter(Boolean)];
    const finish = () => {
      this.renderer.reloadTextures();
      if (this.ui.icons) { this.ui.icons.urls.clear(); this.ui.icons.faces.clear(); }
      this.ui.dirty = true;
    };
    resetTextures();
    if (this._customPackFiles) {
      loadFolderPack(this._customPackFiles, finish, extraTex);
    } else {
      finish();
    }
  }
  applySettings() {
    const s = this.settings, r = this.renderer;
    r.settings.gamma = s.gamma;
    r.settings.clouds = s.clouds;
    r.settings.better3dBooks = !!s.modBetterBooks;
    this.audio.overhaul = s.modSounds !== false;
    this.audio.vol = { master: s.master, sfx: s.sfx, music: s.music };
    this.audio.applyVolume();
    r.setShaderSettings(s.shaderTier, s.shaderPreset, s.rtTier, s.upscaler);
    r.settings.renderScale = s.renderScale;                                   // resolution
    r.settings.fogStart = s.fogFar ? FOG_START.far : FOG_START.normal;       // where fog begins
    r.settings.colorExposure = s.colorExposure;
    r.settings.colorContrast = s.colorContrast;
    r.settings.colorSaturation = s.colorSaturation;
    r.settings.colorWarmth = s.colorWarmth;
    const xh = CROSSHAIR_SCALE[s.crosshair];
    document.documentElement.style.setProperty('--xh', String(xh || 1));
    document.body.classList.toggle('no-crosshair', xh === 0);
    this.peaceful = s.difficulty === 0;
    this.difficultyScale = [0, 0.6, 1, 1.5][s.difficulty];
    if (this.world) {
      this.world.seasonsEnabled = s.modSeasons !== false;
      if (s.modWeather === false && this.world.weather !== 'clear') this.world.weather = 'clear';
      if (this.world.renderDist !== s.renderDist && this.inWorld) this.world.setRenderDist(s.renderDist);
    }
    if (this.ui && this.ui.minimap) this.ui.minimap.setVisible(!!s.showMinimap && this.inWorld && !this.ui.hudHidden);
    if (this.input) this.input.syncTouchVisibility();
  }
  takeScreenshot() {
    this.audio.ui('photo_shutter');
    if (this.photoMode && this.photoMode.active) {
      this.capturePhoto(this.photoMode.ssaaScale, this.photoMode.transparentSky);
      return;
    }
    this._screenshot = true;
  }
  capturePhoto(scale = 1, transparentSky = false) {
    if (!this.inWorld || !this.world || !this.renderer) return;
    this.audio.ui('photo_shutter');
    const r = this.renderer, gl = r.gl, c = this.canvas;
    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
    const baseW = Math.max(1, c.clientWidth || c.width), baseH = Math.max(1, c.clientHeight || c.height);
    let w = baseW * scale, h = baseH * scale;
    if (w > maxTex || h > maxTex) {
      const k = Math.min(maxTex / w, maxTex / h);
      w = Math.max(1, Math.floor(w * k));
      h = Math.max(1, Math.floor(h * k));
    }
    r._forceSize = [w, h];
    this._forceTransparentSky = !!transparentSky;
    try {
      this.render(1);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const outC = document.createElement('canvas');
      outC.width = w; outC.height = h;
      const octx = outC.getContext('2d');
      const img = octx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const srcRow = (h - 1 - y) * w * 4;
        const dstRow = y * w * 4;
        img.data.set(px.subarray(srcRow, srcRow + w * 4), dstRow);
      }
      octx.putImageData(img, 0, 0);
      const cam = (this.photoMode && this.photoMode.active) ? this.photoMode.cam : this.player;
      const fname = `mosscraft-seed${this.meta ? this.meta.seed : 0}-x${Math.floor(cam.x)}_y${Math.floor(cam.y)}_z${Math.floor(cam.z)}-t${Math.floor(this.world.dayTime)}.png`;
      outC.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = fname; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.notify(`Saved ${fname} (${w}x${h})`);
      });
    } finally {
      r._forceSize = null;
      this._forceTransparentSky = false;
      r.resize();
    }
  }
  toggleFullscreen() {
    // Rust WebView2 shell: toggle native borderless fullscreen via IPC
    if (window.ipc && typeof window.ipc.postMessage === 'function') { window.ipc.postMessage('fullscreen'); return; }
    // desktop app: window-level fullscreen (same as F11), so Esc stays free for the pause menu
    if (platform.shell === 'electron') { window.fablecraftDesktop.toggleFullscreen(); return; }
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().then(() => navigator.keyboard && navigator.keyboard.lock && navigator.keyboard.lock().catch(() => {})).catch(() => {});
  }
  async quitGame() {
    if (this.inWorld) {
      this.saveWorld();
      await this.save.flush();
    }
    if (window.ipc && typeof window.ipc.postMessage === 'function') { window.ipc.postMessage('quit'); return; }
    if (platform.shell === 'electron' && window.fablecraftDesktop?.closeReady) { window.fablecraftDesktop.closeReady(); return; }
    window.close();
  }
  // Ask the browser to capture the mouse. If it refuses (no click yet, or the page is embedded
  // somewhere that forbids it) the game carries on in free-look mode instead of stalling.
  lockPointer(gesture = false) {
    if (TEST) return;
    const inp = this.input;
    let done = false;
    const fail = () => {
      if (done || inp.locked) return;
      done = true;
      inp.onLockFail = null;
      if (gesture && ++inp.lockFails >= 2) { inp.lockFails = 0; inp.lockRetryAt = performance.now() + 5000; }
      if (!inp.freeLook) {
        inp.freeLook = true;
        document.body.classList.add('freelook');
        if (this.inWorld) {
          this.chat('Click the game to capture the mouse.', '#ffff55');
          this.chat('Without capture: move the mouse to the screen edges or use the arrow keys to turn.', '#aaaaaa');
        }
      }
    };
    inp.onLockFail = fail;
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(fail);
    } catch (e) { fail(); }
    setTimeout(fail, 800); // no answer at all counts as a refusal
  }
  releasePointer() {
    this.input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---- world host callbacks ---------------------------------------------------------------
  uploadMesh(c, o, t) { this.renderer.uploadMesh(c, o, t); }
  freeMesh(c) { this.renderer.freeMesh(c); }
  dropItem(x, y, z, id, count, dmg = 0, dir = null) {
    const e = this.entities.add(new ItemEntity(this.world, x, y, z, { id, count, dmg: dmg || 0 }));
    if (dir) { e.vx = dir[0] * 0.3; e.vy = dir[1] * 0.3 + 0.1; e.vz = dir[2] * 0.3; e.pickupDelay = 40; }
    return e;
  }
  spawnFalling(x, y, z, id, meta) { this.entities.add(new FallingBlock(this.world, x, y, z, id, meta)); }
  spawnTNT(x, y, z, fuse) {
    this.entities.add(new PrimedTNT(this.world, x, y, z, fuse));
    this.audio.play('fuse', x + 0.5, y + 0.5, z + 0.5, 1);
  }
  sound(name, x, y, z, vol, pitch) { this.audio.play(name, x, y, z, vol, pitch); }
  smoke(x, y, z, n) { this.particles.smoke(x, y, z, n); }
  explosionEffects(x, y, z, power, source) {
    this.audio.play('explode', x, y, z, 4, 0.8 + Math.random() * 0.3);
    this.particles.explosion(x, y, z, power);
    const r = power * 2;
    const hit = (e) => {
      const dx = e.x - x, dy = e.y + e.h / 2 - y, dz = e.z - z;
      const d = Math.hypot(dx, dy, dz);
      if (d > r) return;
      const imp = 1 - d / r;
      const l = d || 1;
      if (e instanceof Living) e.hurt(Math.floor(((imp * imp + imp) / 2) * 8 * r + 1), e.kind === 'player' ? { type: 'explosion', def: source && source.def, x, z } : source || { x, z });
      e.vx += (dx / l) * imp; e.vy += (dy / l) * imp * 0.8 + 0.1; e.vz += (dz / l) * imp;
    };
    for (const e of this.entities.list) if (e !== source) hit(e);
    if (this.player && this.player.alive) hit(this.player);
  }
  chat(msg, color) { this.ui.chat(msg, color); }
  // One-off messages from the renderer (for example "shaders are not available"). Shown in chat
  // once the player is in a world; held until then.
  notify(msg) {
    if (this.inWorld) this.chat(msg, '#ffff55');
    else this._notices.push(msg);
  }
  _flushNotices() {
    for (const m of this._notices.splice(0)) this.chat(m, '#ffff55');
  }

  // ---- world lifecycle -----------------------------------------------------------------------
  _disposeWorld() {
    if (this.world) this.world.dispose();
    this.world = null;
    this.entities.clear();
    this.particles.clear();
  }
  _menuWorld() {
    this._disposeWorld();
    this.inWorld = false;
    this.player = null;
    this.world = new World(20240229, this, { renderDist: Math.min(8, this.settings.renderDist), dayTime: 3000 });
    const s = this._findSpawn(this.world);
    this.menuCam = { x: s.x, y: Math.max(s.y + 14, 82), z: s.z };
    this.ui.showHud(false);
  }
  _findSpawn(world) {
    const gen = world.gen;
    let best = null;
    for (let r = 0; r < 60 && !best; r++) {
      for (let i = 0; i < Math.max(1, r * 6); i++) {
        const a = (i / Math.max(1, r * 6)) * PI * 2;
        const x = Math.round(Math.cos(a) * r * 24), z = Math.round(Math.sin(a) * r * 24);
        const h = gen.column(x, z), b = gen.oBiome;
        if (h >= SEA + 1 && h < 90 && b !== BIOME.OCEAN && b !== BIOME.RIVER && b !== BIOME.BEACH && b !== BIOME.DESERT && gen.treeAt(x, z, b, h) === 0) { best = { x: x + 0.5, y: h + 1, z: z + 0.5 }; break; }
      }
    }
    return best || { x: 0.5, y: gen.column(0, 0) + 1, z: 0.5 };
  }
  async startWorld(meta) {
    this.ui.showLoading(meta.fresh ? 'Generating world' : 'Loading world');
    this._disposeWorld();
    this.meta = meta;
    this.modapi.setWorldMeta(meta);
    this.journal = new JournalTracker(meta.journal, (msg) => this.notify(msg));
    const saved = await this.save.chunkKeys(meta.id);
    const size = 16 * 16 * WH;
    this.world = new World(meta.seed, this, {
      renderDist: this.settings.renderDist, time: meta.time || 0, dayTime: meta.dayTime ?? 1000, seasonOverride: meta.seasonOverride ?? -1, savedChunks: saved,
      loadSaved: (cx, cz) => this.save.getChunk(meta.id, cx, cz, size),
      storeChunk: (c) => { this.save.putChunk(meta.id, c.cx, c.cz, c.blocks, c.meta); saved.add(c.cx + ',' + c.cz); },
    });
    if (meta.blockEntities) for (const [k, be] of meta.blockEntities) this.world.blockEntities.set(k, be);
    const p = (this.player = new Player(this, this.world));
    p.mode = meta.mode || 'survival';
    this.worldSpawn = meta.worldSpawn || this._findSpawn(this.world);
    if (meta.player) {
      const s = meta.player;
      p.setPos(s.x, s.y, s.z);
      p.yaw = s.yaw; p.pitch = s.pitch;
      p.health = s.health; p.food = s.food; p.saturation = s.saturation;
      p.xpLevel = s.xpLevel; p.xpProgress = s.xpProgress; p.xpTotal = s.xpTotal;
      p.inv.slots = s.slots; p.inv.armor = s.armor; p.inv.offhand = s.offhand || [null]; p.inv.selected = s.selected;
      p.spawn = s.spawn || null;
      p.flying = !!s.flying;
      p.mode = s.mode || p.mode;
    } else p.setPos(this.worldSpawn.x, this.worldSpawn.y, this.worldSpawn.z);
    this.loading = true;
    this.inWorld = false;
    this.view = 0;
    this.acc = 0;
  }
  _finishLoading() {
    this._flushNotices();
    const p = this.player, w = this.world, meta = this.meta;
    this.loading = false;
    if (!meta.player) {
      // settle the spawn point onto the real terrain
      let x = Math.floor(this.worldSpawn.x), z = Math.floor(this.worldSpawn.z);
      // prefer open ground over tree tops
      const ground = (id) => id === B.GRASS || id === B.DIRT || id === B.SAND || id === B.STONE || id === B.SNOW_BLOCK || id === B.GRAVEL;
      search: for (let r = 0; r <= 12; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const ty = w.topSolidY(x + dx, z + dz);
        if (ground(w.getBlock(x + dx, ty, z + dz)) && w.getLightRaw(x + dx, ty + 1, z + dz) >> 4 === 15) { x += dx; z += dz; break search; }
      }
      let y = w.topSolidY(x, z) + 1;
      while (y < WH - 2 && (SOLID[w.getBlock(x, y, z)] || FLUID[w.getBlock(x, y, z)])) y++;
      this.worldSpawn = { x: x + 0.5, y, z: z + 0.5 };
      p.setPos(x + 0.5, y, z + 0.5);
      if (p.mode === 'creative') {
        const give = [B.STONE, B.COBBLESTONE, B.PLANKS, B.LOG, B.GLASS, B.TORCH, B.BRICKS, B.OAK_STAIRS, B.TNT];
        give.forEach((id, i) => (p.inv.slots[i] = { id, count: 1, dmg: 0 }));
      }
      meta.worldSpawn = this.worldSpawn;
      delete meta.fresh;
    }
    this.inWorld = true;
    this.ui._clear();
    this.ui.screen = null;
    this.ui.showHud(true);
    this.ui.dirty = true;
    this.ui.onSelect();
    this.audio.init();
    this.lockPointer();
    this.modapi.syncToWorldWorkers();
    this.events.emit('world:load', { seed: meta.seed, name: meta.name });
    this.events.emit('player:join', { x: p.x, y: p.y, z: p.z, mode: p.mode });
  }
  saveWorld() {
    if (!this.inWorld || !this.meta) return;
    if (this.ui && this.ui.slots.length) this.ui._closeContainer();
    const p = this.player, w = this.world, m = this.meta;
    this.modapi.saveToWorldMeta(m);
    w.saveAll();
    m.lastPlayed = Date.now();
    m.time = w.time; m.dayTime = w.dayTime; m.seasonOverride = w.seasonOverride;
    if (this.journal) m.journal = this.journal.state;
    m.mode = p.mode;
    m.worldSpawn = this.worldSpawn;
    m.blockEntities = [...w.blockEntities.entries()];
    if (p.alive) {
      m.player = {
        x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, health: p.health, food: p.food, saturation: p.saturation,
        xpLevel: p.xpLevel, xpProgress: p.xpProgress, xpTotal: p.xpTotal, slots: p.inv.slots, armor: p.inv.armor, offhand: p.inv.offhand, selected: p.inv.selected,
        spawn: p.spawn, flying: p.flying, mode: p.mode,
      };
    }
    this.save.putWorld(JSON.parse(JSON.stringify(m)));
  }
  quitToTitle() {
    this.saveWorld();
    this.releasePointer();
    this.inWorld = false;
    this._menuWorld();
    this.ui.showTitle();
  }

  // ---- commands ---------------------------------------------------------------------------------
  command(text) {
    const p = this.player, w = this.world;
    if (!text.startsWith('/')) {
      this.chat(`<Player> ${text}`);
      this.events.emit('player:chat', { message: text });
      return;
    }
    const a = text.slice(1).trim().split(/\s+/), cmd = a[0].toLowerCase();
    const err = (m) => this.chat(m, '#ff5555');
    switch (cmd) {
      case 'help':
        this.chat('Commands: /gamemode <survival|creative>, /time set <day|noon|night|midnight|ticks>,', '#ffff55');
        this.chat('/tp <x> <y> <z>, /give <item> [count], /summon <mob> [count], /seed, /kill, /clear,', '#ffff55');
        this.chat('/difficulty <peaceful|easy|normal|hard>, /spawnpoint, /xp <amount>,', '#ffff55');
        this.chat('/weather <clear|rain|thunder>, /season <spring|summer|autumn|winter|auto>, /waypoint <add|list|remove>', '#ffff55');
        this.chat('/setblock <x> <y> <z> <block>, /fill <x1> <y1> <z1> <x2> <y2> <z2> <block>', '#ffff55');
        this.chat('/heal, /feed, /fly, /zoom <fov|reset>, /killall [mobs|items], /locate <biome|structure>, /photo, /gamerule', '#ffff55');
        break;
      case 'gamemode': case 'gm': {
        const m = (a[1] || '').toLowerCase();
        if (['creative', 'c', '1'].includes(m)) p.mode = 'creative';
        else if (['survival', 's', '0'].includes(m)) { p.mode = 'survival'; p.flying = false; }
        else return err('Usage: /gamemode <survival|creative>');
        this.chat(`Set own game mode to ${p.mode[0].toUpperCase() + p.mode.slice(1)} Mode`);
        this.ui.dirty = true;
        break;
      }
      case 'time': {
        const v = (a[2] || a[1] || '').toLowerCase();
        const t = { day: 1000, noon: 6000, sunset: 12000, night: 13000, midnight: 18000, sunrise: 23000 }[v] ?? parseInt(v, 10);
        if (Number.isNaN(t)) return err('Usage: /time set <day|noon|night|midnight|ticks>');
        w.dayTime = ((t % 24000) + 24000) % 24000;
        this.chat(`Set the time to ${w.dayTime}`);
        break;
      }
      case 'tp': {
        const c = a.slice(1, 4).map((v, i) => (v && v.startsWith('~') ? [p.x, p.y, p.z][i] + (parseFloat(v.slice(1)) || 0) : parseFloat(v)));
        if (c.length < 3 || c.some(Number.isNaN)) return err('Usage: /tp <x> <y> <z>');
        p.setPos(c[0], c[1], c[2]);
        p.vx = p.vy = p.vz = 0; p.fallDist = 0;
        this.chat(`Teleported to ${c[0].toFixed(1)}, ${c[1].toFixed(1)}, ${c[2].toFixed(1)}`);
        break;
      }
      case 'give': {
        const key = (a[1] || '').toLowerCase().replace(/^[a-z0-9_-]+:/, '');
        const id = itemByKey.get(key);
        if (id === undefined || items[id].hidden) return err(`Unknown item '${a[1] || ''}'`);
        const n = clamp(parseInt(a[2], 10) || 1, 1, 2304);
        const left = p.inv.add({ id, count: n });
        if (left > 0) this.dropItem(p.x, p.y + 1, p.z, id, left);
        this.chat(`Gave ${n} [${items[id].name}] to Player`);
        this.ui.dirty = true;
        break;
      }
      case 'summon': case 'spawn': {
        const t = (a[1] || '').toLowerCase();
        if (!MOBS[t]) return err(`Unknown mob. Try: ${Object.keys(MOBS).join(', ')}`);
        const n = clamp(parseInt(a[2], 10) || 1, 1, 50), d = p.lookDir();
        for (let i = 0; i < n; i++) this.entities.spawnMob(t, p.x + d[0] * 3 + (Math.random() - 0.5) * 2, p.y + 0.5, p.z + d[2] * 3 + (Math.random() - 0.5) * 2);
        this.chat(`Summoned ${n} ${t}`);
        break;
      }
      case 'seed': this.chat(`Seed: [${w.seed}]`, '#55ff55'); break;
      case 'kill': p.health = 0; p.onDeath({ type: 'generic' }); break;
      case 'clear': p.inv.clear(); this.ui.dirty = true; this.chat('Cleared the inventory'); break;
      case 'spawnpoint': p.spawn = { x: p.x, y: p.y, z: p.z }; this.chat('Spawn point set'); break;
      case 'xp': p.addXp(clamp(parseInt(a[1], 10) || 0, 0, 100000)); this.ui.dirty = true; break;
      case 'difficulty': {
        const i = ['peaceful', 'easy', 'normal', 'hard'].indexOf((a[1] || '').toLowerCase());
        if (i < 0) return err('Usage: /difficulty <peaceful|easy|normal|hard>');
        this.settings.difficulty = i; this.applySettings(); this.saveSettings();
        this.chat(`Set difficulty to ${a[1]}`);
        break;
      }
      case 'weather': {
        const v = (a[1] || '').toLowerCase();
        if (!['clear', 'rain', 'thunder'].includes(v)) return err('Usage: /weather <clear|rain|thunder>');
        w.weather = v;
        w.weatherTimer = 6000 + ((Math.random() * 6000) | 0);
        this.chat(`Set weather to ${v}`);
        break;
      }
      case 'season': {
        const v = (a[1] || '').toLowerCase();
        if (v === 'auto') {
          w.seasonOverride = -1;
          this.chat(`Season set to automatic (${w.getSeason().name})`, '#55ff55');
        } else {
          const idx = ['spring', 'summer', 'autumn', 'winter'].indexOf(v);
          if (idx < 0) return err('Usage: /season <spring|summer|autumn|winter|auto>');
          w.seasonOverride = idx;
          this.chat(`Set season to ${w.getSeason().name}`, '#55ff55');
        }
        break;
      }
      case 'waypoint': {
        const sub = (a[1] || 'list').toLowerCase();
        const wps = (this.meta.waypoints = this.meta.waypoints || []);
        if (sub === 'add') {
          const name = a.slice(2).join(' ') || `WP${wps.length + 1}`;
          wps.push({ name, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) });
          this.saveWorld();
          this.chat(`Added waypoint '${name}' at ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`, '#55ff55');
        } else if (sub === 'remove' || sub === 'del') {
          const name = a.slice(2).join(' ');
          const idx = wps.findIndex((wp) => wp.name.toLowerCase() === name.toLowerCase());
          if (idx < 0) return err(`Waypoint '${name}' not found`);
          wps.splice(idx, 1);
          this.saveWorld();
          this.chat(`Removed waypoint '${name}'`);
        } else {
          if (!wps.length) this.chat('No waypoints set. Use /waypoint add <name>');
          else for (const wp of wps) this.chat(`- ${wp.name}: ${wp.x}, ${wp.y}, ${wp.z}`, '#55ffff');
        }
        break;
      }
      case 'heal': {
        p.health = 20; p.food = 20; p.saturation = 5; p.air = 300;
        this.ui.dirty = true;
        this.chat('Restored health, hunger, and air', '#55ff55');
        break;
      }
      case 'feed': {
        p.food = 20; p.saturation = 5;
        this.ui.dirty = true;
        this.chat('Restored hunger', '#55ff55');
        break;
      }
      case 'fly': {
        p.flying = !p.flying;
        if (p.flying) p.vy = Math.max(0, p.vy);
        this.chat(`Flight ${p.flying ? 'enabled' : 'disabled'}`, '#55ff55');
        break;
      }
      case 'zoom': {
        const v = (a[1] || '').toLowerCase();
        if (v === 'reset') { this._zoomMag = 3.5; this.chat('Zoom reset to 3.5x'); }
        else {
          const mag = clamp(parseFloat(v) || 3.5, 1, 200);
          this._zoomMag = mag;
          this.chat(`Zoom set to ${mag}x (hold G and scroll 1x-200x)`);
        }
        break;
      }
      case 'rtx': {
        const v = (a[1] || '').toLowerCase();
        if (!v) {
          const next = RT_TIERS[(RT_TIERS.indexOf(this.settings.rtTier) + 1) % RT_TIERS.length];
          this.settings.rtTier = next;
          this.applySettings();
          this.saveSettings();
          this.chat(`Screen-Space RT: ${RT_LABELS[next]}`, '#55ff55');
        } else if (RT_TIERS.includes(v)) {
          this.settings.rtTier = v;
          this.applySettings();
          this.saveSettings();
          this.chat(`Screen-Space RT set to ${RT_LABELS[v]}`, '#55ff55');
        } else {
          err(`Usage: /rtx <${RT_TIERS.join('|')}>`);
        }
        break;
      }
      case 'killall': {
        const mode = (a[1] || 'mobs').toLowerCase();
        let n = 0;
        for (const e of this.entities.list) {
          if (mode === 'all' || (mode === 'items' && e.kind === 'item') || (mode === 'mobs' && e.kind === 'mob')) {
            e.dead = true;
            n++;
          }
        }
        this.chat(`Removed ${n} entities (${mode})`);
        break;
      }
      case 'setblock': {
        const parseRel = (v, cur) => (v && v.startsWith('~') ? Math.floor(cur) + (parseInt(v.slice(1), 10) || 0) : parseInt(v, 10));
        const x = parseRel(a[1], p.x), y = parseRel(a[2], p.y), z = parseRel(a[3], p.z);
        const key = (a[4] || '').toLowerCase().replace(/^[a-z0-9_-]+:/, '');
        const bid = itemByKey.get(key);
        if ([x, y, z].some(Number.isNaN) || bid === undefined || bid >= BLOCK_CAP) return err('Usage: /setblock <x|~> <y|~> <z|~> <block>');
        w.setBlock(x, y, z, bid, 0, true);
        this.chat(`Set block at ${x}, ${y}, ${z} to ${blocks[bid].name}`);
        break;
      }
      case 'fill': {
        if (a.length < 8) return err('Usage: /fill <x1> <y1> <z1> <x2> <y2> <z2> <block>');
        const parseRel = (v, cur) => (v && v.startsWith('~') ? Math.floor(cur) + (parseInt(v.slice(1), 10) || 0) : parseInt(v, 10));
        const x1 = parseRel(a[1], p.x), y1 = parseRel(a[2], p.y), z1 = parseRel(a[3], p.z);
        const x2 = parseRel(a[4], p.x), y2 = parseRel(a[5], p.y), z2 = parseRel(a[6], p.z);
        const key = (a[7] || '').toLowerCase().replace(/^[a-z0-9_-]+:/, '');
        const bid = itemByKey.get(key);
        if ([x1, y1, z1, x2, y2, z2].some(Number.isNaN) || bid === undefined || bid >= BLOCK_CAP) return err('Invalid coordinates or block');
        const xa = Math.min(x1, x2), xb = Math.max(x1, x2);
        const ya = Math.max(0, Math.min(y1, y2)), yb = Math.min(127, Math.max(y1, y2));
        const za = Math.min(z1, z2), zb = Math.max(z1, z2);
        const vol = (xb - xa + 1) * (yb - ya + 1) * (zb - za + 1);
        if (vol > 4096) return err(`Too many blocks (${vol} > 4096 max)`);
        for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) w.setBlock(x, y, z, bid, 0, true);
        this.chat(`Filled ${vol} blocks with ${blocks[bid].name}`);
        break;
      }
      case 'locate': {
        const q = (a[1] || '').toLowerCase();
        if (!q) return err('Usage: /locate <biome>');
        let best = null, bestD = 1e9;
        for (let dx = -384; dx <= 384; dx += 24) for (let dz = -384; dz <= 384; dz += 24) {
          const sx = Math.floor(p.x + dx), sz = Math.floor(p.z + dz);
          const bName = (w.gen.biomeName ? w.gen.biomeName(sx, sz) : '').toLowerCase();
          if (bName.includes(q)) {
            const d = dx * dx + dz * dz;
            if (d < bestD) { bestD = d; best = { x: sx, z: sz, name: bName }; }
          }
        }
        if (!best) return err(`Could not find biome matching '${q}' nearby`);
        this.chat(`Nearest ${best.name} is at ${best.x}, ~, ${best.z} (${Math.round(Math.sqrt(bestD))} blocks away)`, '#55ff55');
        break;
      }
      case 'photo': {
        if (this.photoMode) this.photoMode.toggle();
        break;
      }
      case 'gamerule': {
        const rules = (this.meta.gamerules = this.meta.gamerules || { keepInventory: false, doDaylightCycle: true, doWeatherCycle: true });
        const r = a[1];
        if (!r || !(r in rules)) return err(`Rules: ${Object.keys(rules).join(', ')}`);
        if (a[2] === undefined) { this.chat(`Gamerule ${r} is currently ${rules[r]}`); break; }
        rules[r] = a[2].toLowerCase() === 'true';
        this.saveWorld();
        this.chat(`Gamerule ${r} = ${rules[r]}`, '#55ff55');
        break;
      }
      default: {
        const ctx = { player: { x: p.x, y: p.y, z: p.z, mode: p.mode }, world: { time: w.time, weather: w.weather } };
        if (this.modapi && this.modapi.runCommand(cmd, ctx, a.slice(1))) break;
        err(`Unknown command: ${cmd}. Type /help for a list of commands`);
      }
    }
  }

  // ---- main loop -----------------------------------------------------------------------------------
  loop(t) {
    requestAnimationFrame((n) => this.loop(n));
    const cap = this.settings.maxFps;
    if (cap > 0) {
      if (!frameGate(t, this._gateAt || 0, cap)) return; // frame cap: skip this display frame
      const stepMs = 1000 / cap;
      this._gateAt = !this._gateAt || t - this._gateAt > stepMs * 2 ? t : this._gateAt + stepMs;
    }
    const dt = Math.min(0.25, (t - this.last) / 1000);
    this.last = t;
    this.frame++;
    this._fpsN++;
    if (t - this._fpsT >= 500) { this.fps = Math.round((this._fpsN * 1000) / (t - this._fpsT)); this._fpsN = 0; this._fpsT = t; }
    try {
      this.step(dt, t);
    } catch (e) {
      console.error(e);
      if (!this._fatal) {
        this._fatal = true;
        const f = document.getElementById('fatal');
        f.style.display = 'flex';
        f.textContent = 'MossCraft hit an error:\n\n' + (e && e.stack ? e.stack : e);
      }
    }
  }
  // title screen panorama
  _menuFrame(t) {
    if (this.freezeMenuTime != null) t = this.freezeMenuTime; // set by the smoke test for repeatable pictures
    const w = this.world, c = this.menuCam, a = t / 1000 * 0.035;
    if (!w) return;
    w.update(c.x, c.z);
    const r = this.renderer;
    r.begin({ world: w, cam: { x: c.x, y: c.y, z: c.z, yaw: a, pitch: 0.16, fov: 75 }, underwater: 0, time: t / 50, eyeLight: 1 });
    r.drawSky();
    r.drawTerrain(0);
    r.drawTerrain(1);
    r.drawClouds();
    r.endScene();
  }
  // Developer hook for desktop/smoke.cjs: draws the title panorama at a fixed time and returns a
  // fingerprint of the canvas pixels, so two builds can be compared byte for byte.
  captureMenuFrame(fixedMs = 4000) {
    if (this.inWorld || !this.world) return null;
    this._menuFrame(fixedMs);
    const gl = this.renderer.gl, c = this.canvas;
    const px = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // FNV-1a over the pixel bytes (synchronous; the page must read before the next composite)
    let h = 0x811c9dc5;
    for (let i = 0; i < px.length; i++) { h ^= px[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return { hash: h.toString(16).padStart(8, '0'), width: c.width, height: c.height };
  }
  step(dt, t) {
    const w = this.world;
    if (!w) return;
    if (this.loading) {
      const p = this.player;
      w.update(p.x, p.z, 28);
      const f = w.readiness(p.x, p.z, Math.min(3, w.renderDist - 1));
      this.ui.setProgress(f);
      if (f >= 1) this._finishLoading();
      return;
    }
    if (!this.inWorld) {
      this.input.pollGamepad(dt);
      if (!this.world || this.inWorld || this.loading) return;
      this._menuFrame(t);
      this.ui.update();
      return;
    }
    const pm = this.photoMode;
    const paused = this.ui.screen === 'pause' || this.ui.screen === 'options' || this.ui.screen === 'controls' || (pm && pm.active && pm.freezeWorld);
    if (!paused) {
      this.acc += dt * 20;
      let n = 0;
      while (this.acc >= 1 && n < 10) { this.tick(); this.acc -= 1; n++; }
      if (this.acc > 1) this.acc = 0;
    }
    const p = this.player;
    const inp = this.input;
    inp.syncTouchVisibility();
    inp.pollGamepad(dt);
    if (pm && pm.active) {
      pm.updateFrame(dt, inp);
      const sx = pm.streamCamera ? pm.cam.x : p.x;
      const sz = pm.streamCamera ? pm.cam.z : p.z;
      w.update(sx, sz);
      this.render(paused ? 1 : this.acc);
      this.ui.update();
      return;
    }
    if (inp.active && p.alive) {
      let tx = (inp.down('ArrowRight') ? 1 : 0) - (inp.down('ArrowLeft') ? 1 : 0), ty = (inp.down('ArrowDown') ? 1 : 0) - (inp.down('ArrowUp') ? 1 : 0);
      if (!inp.locked && inp.freeLook && inp.mouseIn) {
        const W = window.innerWidth, H = window.innerHeight, m = Math.min(W, H) * 0.14;
        const edge = (v, size) => (v < m ? -(((m - v) / m) ** 2) : v > size - m ? ((v - (size - m)) / m) ** 2 : 0);
        tx += edge(inp.mx, W) * 1.2;
        ty += edge(inp.my, H) * 0.9;
      }
      if (tx || ty) {
        p.yaw += tx * 2.2 * dt;
        p.pitch = clamp(p.pitch + ty * 1.6 * dt, -PI / 2 + 0.001, PI / 2 - 0.001);
      }
    }
    w.update(p.x, p.z);
    this.render(paused ? 1 : this.acc);
    this.ui.update();
  }

  tick() {
    const p = this.player, w = this.world;
    if (!w.isLoaded(Math.floor(p.x), Math.floor(p.z))) return;
    p.headYaw = p.yaw;
    p.tick(this.input);
    w.tick();
    const prevW = w.weather;
    const prevS = w.getSeason().name;
    if (--w.weatherTimer <= 0) {
      w.weather = w.weather === 'clear' ? (Math.random() < 0.25 ? 'thunder' : 'rain') : 'clear';
      w.weatherTimer = 6000 + ((Math.random() * 12000) | 0);
      if (w.weather !== prevW) this.events.emit('weather:change', { from: prevW, to: w.weather });
    }
    const nextS = w.getSeason().name;
    if (nextS !== prevS) this.events.emit('season:change', { from: prevS, to: nextS });
    if (w.weather === 'thunder' && Math.random() < 0.004) {
      const a = Math.random() * PI * 2, r = 18 + Math.random() * 28;
      if (w.strikeLightning(Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r))) {
        this.renderer._lightning = 1.0;
      }
    }
    this.entities.tick();
    this.particles.tick();
    this._ambient();
    this.events.emit('tick', { time: w.time });
    if (++this.autosave >= 20 * this.settings.autosave) { this.autosave = 0; this.saveWorld(); }
    if (w.time % 20 === 0) {
      this.audio.updateMusic(true);
      if (this.journal) {
        const px = Math.floor(p.x), pz = Math.floor(p.z);
        this.journal.unlockBiome(w.gen.biomeAt(px, pz));
        // Detect nearby generated structures
        const bUnder = w.getBlock(px, Math.floor(p.y) - 1, pz);
        if (bUnder === B.MOSSY_COBBLESTONE) this.journal.unlockStructure('mossy_ruin');
        else if (bUnder === B.SANDSTONE && w.gen.biomeAt(px, pz) === BIOME.DESERT) this.journal.unlockStructure('desert_well');
        else if (bUnder === B.STONE_BRICKS && w.gen.biomeAt(px, pz) === BIOME.MOUNTAINS) this.journal.unlockStructure('watchtower');
      }
    }
  }
  // random display ticks: torch flames, lava pops, fire smoke
  _ambient() {
    const p = this.player, w = this.world, pr = this.particles;
    const px = Math.floor(p.x), py = Math.floor(p.y), pz = Math.floor(p.z);
    for (let i = 0; i < 90; i++) {
      const x = px + ((Math.random() * 28) | 0) - 14, y = py + ((Math.random() * 20) | 0) - 10, z = pz + ((Math.random() * 28) | 0) - 14;
      const id = w.getBlock(x, y, z);
      if (id === B.TORCH) {
        const m = w.getMeta(x, y, z);
        let fx = x + 0.5, fy = y + 0.7, fz = z + 0.5;
        if (m >= 1 && m <= 4) { const d = m - 1; fx -= [0, -1, 0, 1][d] * 0.27; fz -= [1, 0, -1, 0][d] * 0.27; fy += 0.22; }
        pr.flame(fx, fy, fz);
        pr.smoke(fx, fy + 0.05, fz, 1, 0.02);
      } else if (id === B.LAVA && w.getBlock(x, y + 1, z) === 0) {
        if (Math.random() < 0.25) pr.spawn('p_lava', x + Math.random(), y + 1, z + Math.random(), (Math.random() - 0.5) * 0.1, 0.15 + Math.random() * 0.1, (Math.random() - 0.5) * 0.1, 20, 0.07, { grav: 0.8, bright: true });
      } else if (id === B.FIRE) {
        pr.smoke(x + Math.random(), y + 0.8, z + Math.random(), 1, 0.1);
      } else if (id === B.FURNACE_LIT) {
        const f = w.getMeta(x, y, z) & 3;
        const ox = [0, -1, 0, 1][f] * 0.52, oz = [1, 0, -1, 0][f] * 0.52, k = Math.random() * 0.6 - 0.3;
        pr.flame(x + 0.5 + ox + (oz ? k : 0), y + 0.3 + Math.random() * 0.2, z + 0.5 + oz + (ox ? k : 0));
        pr.smoke(x + 0.5 + ox, y + 0.5, z + 0.5 + oz, 1, 0.1);
      } else if ((id === B.LEAVES || id === B.BIRCH_LEAVES) && w.getSeason().index === 2 && Math.random() < 0.04) {
        pr.spawn('p_white', x + Math.random(), y - 0.1, z + Math.random(), (Math.random() - 0.5) * 0.03, -0.025, (Math.random() - 0.5) * 0.03, 45, 0.06, { r: 0.9, g: 0.45 + Math.random() * 0.3, b: 0.1, grav: 0.06, shrink: false });
      }
    }
    if (w.weather !== 'clear') {
      const count = w.weather === 'thunder' ? 28 : 18;
      for (let i = 0; i < count; i++) {
        const rx = p.x + (Math.random() - 0.5) * 26;
        const rz = p.z + (Math.random() - 0.5) * 26;
        const top = w.topSolidY(Math.floor(rx), Math.floor(rz));
        const ry = Math.max(p.y + 8, top + 6) + Math.random() * 6;
        const cold = w.gen.climate.temp(Math.floor(rx), Math.floor(rz)) < 0.22 || w.getSeason().index === 3;
        if (cold) {
          const wind = p.exposedToStorm ? 0.08 : 0.03;
          pr.spawn('p_white', rx, ry, rz, (Math.random() - 0.5) * wind, -0.08, (Math.random() - 0.5) * wind, 45, 0.07, { r: 0.95, g: 0.98, b: 1, bright: true, shrink: false });
        } else {
          pr.spawn('p_splash', rx, ry, rz, 0, -0.55, 0, 22, 0.06, { r: 0.6, g: 0.75, b: 1, bright: true, shrink: false });
        }
      }
    }
  }

  render(alpha) {
    const r = this.renderer, p = this.player, w = this.world, s = this.settings, pm = this.photoMode;
    const inPhoto = !!(pm && pm.active);
    const ex = lerp(p.px, p.x, alpha), ey = lerp(p.py, p.y, alpha) + lerp(p.peyeH, p.eyeH, alpha), ez = lerp(p.pz, p.z, alpha);
    const dir = p.lookDir();
    // target under the crosshair
    this.target = null;
    if (!inPhoto && ((p.alive && !this.ui.screen) || this.ui.screen === 'chat')) {
      const reach = p.creative ? 5 : 4.5;
      const hit = w.raycast(ex, ey, ez, dir[0], dir[1], dir[2], reach);
      const ent = this.entities.pick(ex, ey, ez, dir[0], dir[1], dir[2], p.creative ? 5 : 3);
      if (ent && (!hit || ent.dist < hit.dist)) this.target = { entity: ent.entity };
      else if (hit) this.target = hit;
    }
    // camera (with smooth 1x-200x G-key scroll zoom)
    const baseFov = s.fov * lerp(p.pfovMod, p.fovMod, alpha);
    const zoomHeld = !inPhoto && !this.ui.screen && this.input.action('zoom');
    if (this._zoomMag === undefined) this._zoomMag = 3.5;
    if (zoomHeld && this.input.wheel) {
      this._zoomMag = clamp(this._zoomMag * (this.input.wheel < 0 ? 1.28 : 0.78), 1, 200);
      this.input.wheel = 0;
      if (this.ui && this.ui.itemName) {
        this.ui.itemName.textContent = `Zoom: ${this._zoomMag >= 10 ? Math.round(this._zoomMag) : this._zoomMag.toFixed(1)}x`;
        this.ui.itemName.classList.remove('fadeout');
        void this.ui.itemName.offsetWidth;
        this.ui.itemName.classList.add('fadeout');
      }
    }
    const targetFov = zoomHeld ? clamp(baseFov / this._zoomMag, 0.35, baseFov) : baseFov;
    this._zoomFov = lerp(this._zoomFov || baseFov, targetFov, 0.25);
    const cam = inPhoto ? pm.cam : { x: ex, y: ey, z: ez, yaw: p.yaw, pitch: p.pitch, fov: this._zoomFov, roll: 0, bob: null };
    if (!inPhoto) {
      if (this.view !== 0) {
        const sgn = this.view === 1 ? -1 : 1;
        let d = 4;
        const h = w.raycast(ex, ey, ez, dir[0] * sgn, dir[1] * sgn, dir[2] * sgn, d + 0.3);
        if (h) d = Math.max(0.3, h.dist - 0.3);
        cam.x += dir[0] * sgn * d; cam.y += dir[1] * sgn * d; cam.z += dir[2] * sgn * d;
        if (this.view === 2) { cam.yaw += PI; cam.pitch = -cam.pitch; }
      } else {
        if (s.bobbing) {
          const f1 = -(p.pwalkDist + (p.walkDist - p.pwalkDist) * alpha), f2 = lerp(p.pbob, p.bob, alpha);
          cam.bob = [Math.sin(f1 * PI) * f2 * 0.5, -Math.abs(Math.cos(f1 * PI) * f2), Math.sin(f1 * PI) * f2 * 3 * (PI / 180), Math.abs(Math.cos(f1 * PI - 0.2) * f2) * 5 * (PI / 180)];
        }
        if (!p.alive) cam.roll = (40 - 8000 / (p.deathTime + alpha + 200)) * (PI / 180);
        else if (p.hurtTime > 0 && s.hurtTilt) { const f = Math.sin(Math.pow((p.hurtTime - alpha) / 10, 4) * PI); cam.roll = -f * 14 * (PI / 180); }
      }
    }
    // what is the camera inside of?
    const cb = w.getBlock(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z));
    this.eyeFluid = (this.view === 0 && !inPhoto) ? (p.eyeInFluid(1, ey) ? 1 : p.eyeInFluid(2, ey) ? 2 : 0) : FLUID[cb];
    if (this.eyeFluid === 1) cam.fov *= 60 / 70;
    const raw = w.getLightRaw(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z));
    const held = p.held(), off = p.inv.offhand[0];
    const heldEmit = Math.max(held ? itemLight(held.id) : 0, off ? itemLight(off.id) : 0);
    const rawHand = (raw & 0xf0) | Math.max(raw & 15, heldEmit);
    this.audio.setListener(cam.x, cam.y, cam.z, cam.yaw);
    this.audio.setUnderwater(this.eyeFluid === 1);

    r.begin({ world: w, cam, underwater: this.eyeFluid, transparentSky: !!this._forceTransparentSky, time: w.time + alpha, eyeLight: Math.max(raw >> 4, raw & 15, heldEmit) / 15, heldLight: heldEmit / 15 });
    r.drawSky();
    r.drawTerrain(0);
    this.entities.render(r, this.models, alpha);
    if (this.view !== 0 || inPhoto) this._drawPlayer(alpha);
    if (!inPhoto && !this.ui.hudHidden && this.target && !this.target.entity) r.drawSelection(this.target, p.breakProgress);
    r.drawParticles(this.particles.list, alpha);
    r.drawTerrain(1);
    r.drawClouds();
    if (!inPhoto && this.view === 0 && !this.ui.hudHidden && p.alive && s.showHand) this._drawHand(alpha, cam, rawHand);
    r.endScene();
    if (this._screenshot) {
      this._screenshot = false;
      this.canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mosscraft-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.chat('Saved screenshot!', '#55ff55');
      });
    }
  }

  _drawPlayer(alpha) {
    const r = this.renderer, p = this.player, cam = r.cam, m = this.hm;
    m4.identity(m);
    m4.translate(m, m, lerp(p.px, p.x, alpha) - cam.x, lerp(p.py, p.y, alpha) - cam.y, lerp(p.pz, p.z, alpha) - cam.z);
    m4.rotY(m, m, -p.yaw);
    if (!p.alive) m4.rotZ(m, m, Math.min(1, (p.deathTime + alpha) / 20) * PI / 2);
    const raw = this.world.getLightRaw(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z));
    const pose = this.models.poseFor('player', p, alpha);
    this.models.draw('player', m, pose, lightRGB(raw, r.sun, r.settings.gamma, this.light), p.hurtTime > 0 ? [1, 0, 0, 0.4] : null);
  }

  _drawHand(alpha, cam, raw) {
    const r = this.renderer, p = this.player, gl = r.gl;
    const proj = r.beginHand();
    const m = m4.identity(this.hm);
    if (cam.bob) {
      m4.translate(m, m, cam.bob[0], cam.bob[1], 0);
      m4.rotZ(m, m, cam.bob[2]);
      m4.rotX(m, m, cam.bob[3]);
    }
    const sw = p.swingAnim(alpha), sq = Math.sqrt(sw);
    const eq = 1 - lerp(p.pequip, p.equip, alpha);
    const st = p.inv.slots[p.inv.selected] && p.equipId === p.inv.slots[p.inv.selected].id ? p.inv.slots[p.inv.selected] : p.equipId ? { id: p.equipId } : null;
    const D = PI / 180;
    const light = lightRGB(raw, r.sun, r.settings.gamma, this.light);
    gl.enable(gl.CULL_FACE);
    if (!st || !items[st.id]) {
      // bare arm
      m4.translate(m, m, -0.3 * Math.sin(sq * PI), 0.4 * Math.sin(sq * PI * 2), -0.4 * Math.sin(sw * PI));
      m4.translate(m, m, 0.64, -0.6 - eq * 0.6, -0.72);
      m4.rotY(m, m, 45 * D);
      m4.rotY(m, m, Math.sin(sq * PI) * 70 * D);
      m4.rotZ(m, m, Math.sin(sw * sw * PI) * -20 * D);
      m4.translate(m, m, -1, 3.6, 3.5);
      m4.rotZ(m, m, 120 * D);
      m4.rotX(m, m, 200 * D);
      m4.rotY(m, m, -135 * D);
      m4.translate(m, m, 5.6, 0, 0);
      r.useModel();
      gl.uniformMatrix4fv(r.modelProg.u.u_vp, false, proj);
      gl.uniform2f(r.modelProg.u.u_fog, 1e9, 2e9);
      this.models.draw('arm1p', m, {}, light);
    } else {
      const using = p.usingItem > 0 ? p.usingItem + alpha : 0;
      m4.translate(m, m, -0.4 * Math.sin(sq * PI), 0.2 * Math.sin(sq * PI * 2), -0.2 * Math.sin(sw * PI));
      if (using && p.useKind === 'eat') {
        const t = Math.min(1, using / 6);
        m4.translate(m, m, -0.5 * t, (-0.1 + Math.abs(Math.sin(using * 0.9)) * 0.06) * t, 0.05 * t);
      } else if (using && p.useKind === 'bow') {
        const t = Math.min(1, using / 20);
        m4.translate(m, m, -0.22 * t, 0.08 * t, 0.12 * t + (t >= 1 ? Math.sin(using * 1.3) * 0.004 : 0));
      } else if (p.blocking && st.id === I.SHIELD) {
        m4.translate(m, m, -0.22, 0.14, 0.08);
      }
      m4.translate(m, m, 0.56, -0.52 - eq * 0.6, -0.72);
      m4.rotY(m, m, 45 * D);
      m4.rotY(m, m, Math.sin(sw * sw * PI) * -20 * D);
      m4.rotZ(m, m, Math.sin(sq * PI) * -20 * D);
      m4.rotX(m, m, Math.sin(sq * PI) * -80 * D);
      if (r.isFlatItem(st.id)) {
        m4.scale(m, m, 0.4, 0.4, 0.4);
        m4.translate(m, m, 0, 0.25, 0.125);
        m4.rotY(m, m, -135 * D);
        m4.rotZ(m, m, 25 * D);
        m4.scale(m, m, 1.7, 1.7, 1.7);
        r.useModel();
        gl.uniform2f(r.modelProg.u.u_fog, 1e9, 2e9);
        r.drawItem(st.id, m, raw, proj);
      } else {
        m4.scale(m, m, 0.4, 0.4, 0.4);
        r.drawItem(st.id, m, raw, proj);
      }
    }

    // Left hand (off-hand) rendering when holding an item
    const off = p.inv.offhand && p.inv.offhand[0];
    if (off && items[off.id]) {
      const ml = m4.identity(this.hm2);
      if (cam.bob) {
        m4.translate(ml, ml, cam.bob[0], cam.bob[1], 0);
        m4.rotZ(ml, ml, cam.bob[2]);
        m4.rotX(ml, ml, cam.bob[3]);
      }
      if (p.blocking && off.id === I.SHIELD) m4.translate(ml, ml, 0.22, 0.16, 0.1);
      m4.translate(ml, ml, -0.56, -0.52, -0.72);
      m4.rotY(ml, ml, -45 * D);
      if (r.isFlatItem(off.id)) {
        m4.scale(ml, ml, 0.4, 0.4, 0.4);
        m4.translate(ml, ml, 0, 0.25, 0.125);
        m4.rotY(ml, ml, 135 * D);
        m4.rotZ(ml, ml, -25 * D);
        m4.scale(ml, ml, 1.7, 1.7, 1.7);
        r.useModel();
        gl.uniform2f(r.modelProg.u.u_fog, 1e9, 2e9);
        r.drawItem(off.id, ml, raw, proj);
      } else {
        m4.scale(ml, ml, 0.4, 0.4, 0.4);
        r.drawItem(off.id, ml, raw, proj);
      }
    }
  }
}

let started = false;
async function start(data) {
  if (started) return;
  started = true;
  await installFont();
  try {
    const game = (window.game = new Game());
    if (data && data.worldId) {
      const worlds = await game.save.listWorlds();
      const meta = worlds.find((w) => w.id === data.worldId);
      if (meta) game.startWorld(meta);
    }
  } catch (e) {
    console.error(e);
    const f = document.getElementById('fatal');
    f.style.display = 'flex';
    f.textContent = 'MossCraft could not start:\n\n' + (e && e.stack ? e.stack : e);
  }
}
const hot = window.claude && window.claude.hot;
try {
  if (hot && hot.snapshot) {
    hot.snapshot(() => {
      const g = window.game;
      if (!g || !g.inWorld) return {};
      g.saveWorld();
      return { worldId: g.meta.id };
    });
  }
} catch (e) { /* not running inside a viewer */ }
try {
  if (hot && hot.ready) {
    hot.ready(start);
    setTimeout(() => start({}), 1500);
  } else start((hot && hot.data) || {});
} catch (e) {
  start({});
}

// Controllable-style gamepad support: virtual cursor, radial menu, button hints, and rumble.
import { clamp } from './math.js';

const PI = Math.PI;

const RADIAL_ACTIONS = [
  { id: 'perspective', label: 'Camera (F5)' },
  { id: 'minimap', label: 'Minimap' },
  { id: 'screenshot', label: 'Screenshot' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'chat', label: 'Chat' },
  { id: 'debug', label: 'Debug (F3)' },
];

export class ControllerSys {
  constructor(game) {
    this.game = game;
    this.connected = false;
    this.prev = {};
    this.cx = window.innerWidth / 2;
    this.cy = window.innerHeight / 2;
    this.radialOpen = false;
    this.radialIdx = -1;
    this._gp = null;

    this.cursorEl = document.createElement('div');
    this.cursorEl.id = 'gp-cursor';
    document.body.appendChild(this.cursorEl);

    this.hintsEl = document.createElement('div');
    this.hintsEl.id = 'gp-hints';
    this.hintsEl.className = 'hidden';
    document.body.appendChild(this.hintsEl);

    this.radialEl = document.createElement('div');
    this.radialEl.id = 'gp-radial';
    this._radEls = RADIAL_ACTIONS.map((act, i) => {
      const ang = (i / RADIAL_ACTIONS.length) * PI * 2 - PI / 2;
      const el = document.createElement('div');
      el.className = 'gp-rad-item';
      el.textContent = act.label;
      el.style.left = `${110 + Math.cos(ang) * 74}px`;
      el.style.top = `${110 + Math.sin(ang) * 74}px`;
      this.radialEl.appendChild(el);
      return el;
    });
    document.body.appendChild(this.radialEl);

    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      game.notify(`Controller connected: ${e.gamepad.id.slice(0, 36)}`);
      this._updateHints();
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.connected = false;
      this._hideAll();
      game.notify('Controller disconnected.');
    });
  }

  _hideAll() {
    this.cursorEl.style.display = 'none';
    this.radialEl.style.display = 'none';
    this.hintsEl.classList.add('hidden');
    this.radialOpen = false;
  }

  rumble(ms = 60, weak = 0.25, strong = 0.0) {
    if (!this.game.settings.controllerRumble || !this._gp || !this._gp.vibrationActuator) return;
    try {
      this._gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: ms,
        weakMagnitude: clamp(weak, 0, 1),
        strongMagnitude: clamp(strong, 0, 1),
      }).catch(() => {});
    } catch (e) { /* unsupported */ }
  }

  _updateHints() {
    const g = this.game;
    if (!this.connected || !g.settings.controllerHints) {
      this.hintsEl.classList.add('hidden');
      return;
    }
    this.hintsEl.classList.remove('hidden');
    const pmActive = !!(g.photoMode && g.photoMode.active);
    const pairs = pmActive
      ? [['L-Stick', 'Fly'], ['R-Stick', 'Look'], ['RB/LB', 'Speed'], ['A', 'Add Key'], ['X', 'Play/Pause'], ['Y', 'Capture'], ['B', 'Exit']]
      : g.ui.screen
      ? (g.ui.slots.length > 0
        ? [['L-Stick', 'Cursor'], ['A', 'Pick/Place'], ['X', 'Split'], ['Y', 'Quick Move'], ['B', 'Close']]
        : [['D-Pad', 'Navigate'], ['A', 'Select'], ['B', 'Back']])
      : [['L-Stick', 'Move'], ['R-Stick', 'Look'], ['RT', 'Mine'], ['LT', 'Place'], ['A', 'Jump'], ['B', 'Sneak'], ['Y', 'Inv'], ['View', 'Radial']];
    const key = pairs.map((p) => p[0]).join('|');
    if (this._hintKey === key) return;
    this._hintKey = key;
    this.hintsEl.innerHTML = pairs.map(([b, l]) => `<span class="gp-hint"><b>[${b}]</b> ${l}</span>`).join('');
  }

  _dispatchMouse(type, button = 0, shiftKey = false) {
    const el = document.elementFromPoint(this.cx, this.cy);
    if (!el) return;
    const ev = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: this.cx,
      clientY: this.cy,
      button,
      buttons: type === 'mousedown' ? (button === 2 ? 2 : 1) : 0,
      shiftKey,
    });
    el.dispatchEvent(ev);
    if (type === 'mouseup' && button === 0) {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: this.cx, clientY: this.cy, button: 0, shiftKey }));
    }
  }

  _runRadial(id) {
    const g = this.game, ui = g.ui;
    switch (id) {
      case 'perspective': g.view = (g.view + 1) % 3; break;
      case 'minimap':
        g.settings.showMinimap = !g.settings.showMinimap;
        if (ui.minimap) ui.minimap.setVisible(!!g.settings.showMinimap && g.inWorld && !ui.hudHidden);
        g.saveSettings();
        break;
      case 'screenshot': g.takeScreenshot(); break;
      case 'recipes': ui.openContainer('inventory'); ui.toggleRecipeBook(true); break;
      case 'chat': ui.openChat(''); break;
      case 'debug': ui.debug = !ui.debug; ui.debugEl.textContent = ''; break;
    }
  }

  poll(dt, input) {
    if (!navigator.getGamepads) { this.connected = false; this._hideAll(); return; }
    const pads = navigator.getGamepads();
    let gp = null;
    if (pads) for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) { gp = pads[i]; break; }
    this._gp = gp;
    if (!gp) {
      if (this.connected) { this.connected = false; this._hideAll(); }
      input.gamepadActive = false;
      return;
    }
    this.connected = true;
    input.gamepadActive = true;
    this._updateHints();

    const trigDz = this.game.settings.triggerDeadzone ?? 0.2;
    const btn = (i) => {
      const b = gp.buttons[i];
      if (b && (b.pressed || b.value > (i === 6 || i === 7 ? trigDz : 0.5))) return true;
      if (i === 7 && gp.axes.length > 5 && gp.axes[5] > trigDz) return true;
      if (i === 6 && gp.axes.length > 4 && gp.axes[4] > trigDz) return true;
      return false;
    };
    const edge = (i) => {
      const cur = btn(i), was = !!this.prev[i];
      this.prev[i] = cur;
      return cur && !was;
    };
    const dz = (v) => (Math.abs(v) < 0.16 ? 0 : ((Math.abs(v) - 0.16) / 0.84) * Math.sign(v));
    const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0);
    const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);

    const g = this.game, ui = g.ui;

    // 1. Container / Menu screen handling
    if (ui.screen) {
      this.radialOpen = false;
      this.radialEl.style.display = 'none';
      if (ui.slots.length > 0) {
        // Virtual cursor for inventory / crafting / chest / furnace / creative
        const elUnder = document.elementFromPoint(this.cx, this.cy);
        const hovering = !!(elUnder && (elUnder.closest('.slot') || elUnder.closest('.recipe-row')));
        const speed = (g.settings.controllerCursorSpeed ?? 520) * (hovering ? 0.45 : 1.0);
        this.cx = clamp(this.cx + lx * speed * dt, 0, window.innerWidth - 1);
        this.cy = clamp(this.cy + ly * speed * dt, 0, window.innerHeight - 1);
        this.cursorEl.style.display = 'block';
        this.cursorEl.style.left = `${this.cx}px`;
        this.cursorEl.style.top = `${this.cy}px`;
        if (lx || ly) this._dispatchMouse('mousemove', 0, false);

        if (edge(0)) { this._dispatchMouse('mousedown', 0, false); this._dispatchMouse('mouseup', 0, false); }
        if (edge(2)) { this._dispatchMouse('mousedown', 2, false); this._dispatchMouse('mouseup', 2, false); }
        if (edge(3)) { this._dispatchMouse('mousedown', 0, true); this._dispatchMouse('mouseup', 0, true); }
        if (edge(1) || edge(9)) ui.close();
        if (Math.abs(ry) > 0.25) {
          const target = elUnder && (elUnder.closest('.panel') || elUnder.closest('.recipe-list'));
          if (target) target.dispatchEvent(new WheelEvent('wheel', { deltaY: ry * 40, bubbles: true, cancelable: true }));
        }
      } else {
        this.cursorEl.style.display = 'none';
        if (edge(12) || (ly < -0.6 && !this._menuStickUp)) ui.key({ code: 'ArrowUp', ctrlKey: false, metaKey: false });
        if (edge(13) || (ly > 0.6 && !this._menuStickDown)) ui.key({ code: 'ArrowDown', ctrlKey: false, metaKey: false });
        this._menuStickUp = ly < -0.6; this._menuStickDown = ly > 0.6;
        if (edge(0)) ui.key({ code: 'Enter', ctrlKey: false, metaKey: false });
        if (edge(1) || edge(9)) ui.key({ code: 'Escape', ctrlKey: false, metaKey: false });
      }
      return;
    }

    this.cursorEl.style.display = 'none';
    if (!g.inWorld || g.loading) return;

    // 1.5 Photo mode controller controls
    if (g.photoMode && g.photoMode.active) {
      const pm = g.photoMode;
      if (lx || ly) { input.moveAxes.s = -lx; input.moveAxes.f = -ly; }
      else if (!input._touchActive()) { input.moveAxes.s = 0; input.moveAxes.f = 0; }
      if (rx || ry) {
        const curve = (v) => v * Math.abs(v);
        pm.cam.yaw += curve(rx) * 2.5 * dt * g.settings.sensitivity;
        pm.cam.pitch = clamp(pm.cam.pitch + curve(ry) * 2.0 * dt * g.settings.sensitivity * (g.settings.invertY ? -1 : 1), -PI / 2 + 0.001, PI / 2 - 0.001);
      }
      if (edge(5)) pm.speed = clamp(pm.speed * 1.25, 1.5, 60);
      if (edge(4)) pm.speed = clamp(pm.speed * 0.8, 1.5, 60);
      if (edge(0)) pm.addKeyframe();
      if (edge(2)) pm.togglePlay();
      if (edge(3)) g.capturePhoto(pm.ssaaScale, pm.transparentSky);
      if (edge(1)) pm.exit();
      return;
    }

    // 2. Radial menu (hold Select/View btn 8)
    const viewHeld = btn(8);
    if (viewHeld) {
      if (!this.radialOpen) {
        this.radialOpen = true;
        this.radialIdx = -1;
        this.radialEl.style.display = 'block';
      }
      const ax = Math.abs(rx) > 0.25 || Math.abs(ry) > 0.25 ? rx : lx;
      const ay = Math.abs(rx) > 0.25 || Math.abs(ry) > 0.25 ? ry : ly;
      if (Math.hypot(ax, ay) > 0.35) {
        let ang = Math.atan2(ay, ax) + PI / 2;
        if (ang < 0) ang += PI * 2;
        this.radialIdx = Math.floor((ang / (PI * 2)) * RADIAL_ACTIONS.length + 0.5) % RADIAL_ACTIONS.length;
      }
      this._radEls.forEach((el, i) => el.classList.toggle('sel', i === this.radialIdx));
      return;
    } else if (this.radialOpen) {
      this.radialOpen = false;
      this.radialEl.style.display = 'none';
      if (this.radialIdx >= 0) this._runRadial(RADIAL_ACTIONS[this.radialIdx].id);
      this.radialIdx = -1;
    }

    // 3. Gameplay input
    if (lx || ly) {
      input.moveAxes.s = -lx;
      input.moveAxes.f = -ly;
    } else if (!input._touchActive()) {
      input.moveAxes.s = 0; input.moveAxes.f = 0;
    }
    const p = g.player;
    if (p && (rx || ry)) {
      const curve = (v) => v * Math.abs(v);
      p.yaw += curve(rx) * 3.0 * dt * g.settings.sensitivity;
      p.pitch = clamp(p.pitch + curve(ry) * 2.2 * dt * g.settings.sensitivity * (g.settings.invertY ? -1 : 1), -PI / 2 + 0.001, PI / 2 - 0.001);
    }

    if (btn(0)) { if (!this.prev[0]) input.virtualFresh.add('jump'); input.virtualDown.add('jump'); }
    else if (!input._touchActive()) input.virtualDown.delete('jump');
    this.prev[0] = btn(0);

    if (btn(1)) input.virtualDown.add('sneak'); else if (!input._touchActive()) input.virtualDown.delete('sneak');
    this.prev[1] = btn(1);

    if (btn(10)) input.virtualDown.add('sprint'); else input.virtualDown.delete('sprint');

    const rt = btn(7), lt = btn(6);
    if (rt && !this.prev[7]) { input.mouse[0] = true; input.clicks[0]++; } else if (!rt && this.prev[7]) { input.mouse[0] = false; }
    if (lt && !this.prev[6]) { input.mouse[2] = true; input.clicks[2]++; } else if (!lt && this.prev[6]) { input.mouse[2] = false; }
    this.prev[7] = rt; this.prev[6] = lt;

    if (edge(5)) input.wheel += 1;
    if (edge(4)) input.wheel -= 1;
    if (edge(3)) ui.openContainer('inventory');
    if (edge(2)) { ui.openContainer('inventory'); ui.toggleRecipeBook(true); }
    if (edge(9)) ui.showPause();
    if (edge(12)) g.view = (g.view + 1) % 3;
    if (edge(13)) input.virtualFresh.add('drop');
    if (edge(14)) this._runRadial('minimap');
    if (edge(15)) ui.openChat('');
  }
}

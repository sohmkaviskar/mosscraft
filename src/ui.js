// DOM user interface: HUD, inventory & container screens, menus, chat and debug overlay.
import { B, blocks, BLOCK_CAP, SH, TEX } from './blocks.js';
import { items, I, CREATIVE, recipes, matchRecipe, maxStack, SMELT, fuelTime, itemName } from './items.js';
import { getTex, Img, mul } from './textures.js';
import { drawText, textWidth, glyphs } from './font.js';
import { BIOME_NAMES } from './worldgen.js';
import { mulberry32 } from './noise.js';
import { FPS_CAPS, AUTOSAVE_SECONDS, PARTICLE_NAMES, CROSSHAIR_NAMES, RENDER_SCALE } from './options.js';
import { KEYBIND_DEFAULTS, KEYBIND_ORDER, KEYBIND_LABELS, formatKeyCode } from './keybinds.js';
import { Minimap } from './minimap.js';
import { BIOME_INFO, MOB_TIPS, STRUCTURE_INFO } from './journal.js';
import { MOBS } from './mobs.js';
import { MODS, MOD_CATEGORIES, RESOURCE_PACKS, SHADER_PACKS, filterMods, isModEnabled, activeShaderPackId, applyShaderPack } from './mods.js';
import { getItemKnowledge } from './item_info.js';
import { PHOTO_GUIDES, PHOTO_SCALES, PHOTO_FILTERS, PHOTO_LETTERBOX, PHOTO_LETTERBOX_NAMES, EXPORT_FORMATS, exportCameraPath, sanitizeCameraPath, totalPathDuration, evaluateCameraPath } from './photomode.js';
import { RT_TIERS, RT_LABELS, UPSCALER_MODES, UPSCALER_BUDGETS } from './gfx/tiers.js';

const el = (tag, cls, parent, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};
const GRASS_TINT = 0x7fb84a, LEAF_TINT = 0x5fa82e;

// ---- item icons ----------------------------------------------------------------------
class Icons {
  constructor() {
    this.urls = new Map();
    this.faces = new Map();
  }
  _face(name, shade, tint = 0xffffff) {
    const k = name + '|' + shade + '|' + tint;
    let c = this.faces.get(k);
    if (c) return c;
    const src = getTex(name), im = new Img();
    const tr = ((tint >> 16) & 255) / 255, tg = ((tint >> 8) & 255) / 255, tb = (tint & 255) / 255;
    for (let i = 0; i < 1024; i += 4) {
      im.d[i] = src.d[i] * shade * tr; im.d[i + 1] = src.d[i + 1] * shade * tg; im.d[i + 2] = src.d[i + 2] * shade * tb; im.d[i + 3] = src.d[i + 3];
    }
    c = im.toCanvas();
    this.faces.set(k, c);
    return c;
  }
  _grassSide(shade) {
    const k = 'grass_side_full|' + shade;
    let c = this.faces.get(k);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    g.drawImage(this._face('grass_side', shade), 0, 0);
    g.drawImage(this._face('grass_side_overlay', shade, GRASS_TINT), 0, 0);
    this.faces.set(k, c);
    return c;
  }
  _block(id) {
    const d = blocks[id];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const p = 1 / 16;
    let boxes = [[0, 0, 0, 1, 1, 1]];
    switch (d.shape) {
      case SH.SLAB: boxes = [[0, 0, 0, 1, 0.5, 1]]; break;
      case SH.STAIRS: boxes = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 1, 1, 0.5]]; break;
      case SH.FENCE: boxes = [[6 * p, 0, 0, 10 * p, 1, 4 * p], [7 * p, 12 * p, 4 * p, 9 * p, 15 * p, 12 * p], [7 * p, 6 * p, 4 * p, 9 * p, 9 * p, 12 * p], [6 * p, 0, 12 * p, 10 * p, 1, 1]]; break;
      case SH.WALL: boxes = [[4 * p, 0, 4 * p, 12 * p, 1, 12 * p], [0, 0, 5 * p, 4 * p, 14 * p, 11 * p], [12 * p, 0, 5 * p, 1, 14 * p, 11 * p]]; break;
      case SH.PANE: boxes = [[7 * p, 0, 0, 9 * p, 1, 1]]; break;
      case SH.CARPET: boxes = [[0, 0, 0, 1, p, 1]]; break;
      case SH.TRAPDOOR: boxes = [[0, 0, 0, 1, 3 * p, 1]]; break;
      case SH.PRESSURE_PLATE: boxes = [[p, 0, p, 1 - p, p, 1 - p]]; break;
      case SH.BUTTON: boxes = [[5 * p, 0, 6 * p, 11 * p, 2 * p, 10 * p]]; break;
      case SH.CHAIN: boxes = [[6.5 * p, 0, 6.5 * p, 9.5 * p, 1, 9.5 * p]]; break;
      case SH.LANTERN: boxes = [[5 * p, 0, 5 * p, 11 * p, 7 * p, 11 * p], [6 * p, 7 * p, 6 * p, 10 * p, 9 * p, 10 * p]]; break;
      case SH.BOX: boxes = [d.selBox || [0, 0, 0, 1, 1, 1]]; break;
      case SH.CHEST: boxes = [[p, 0, p, 1 - p, 14 * p, 1 - p]]; break;
      case SH.CACTUS: boxes = [[p, 0, p, 1 - p, 1, 1 - p]]; break;
      case SH.SNOW: boxes = [[0, 0, 0, 1, 2 * p, 1]]; break;
    }
    const tint = d.tint === 2 ? LEAF_TINT : d.tint === 4 ? d.color : 0xffffff;
    const tex = (face, shade) => {
      if (id === B.GRASS) return face === 2 ? this._face('grass_top', shade, GRASS_TINT) : this._grassSide(shade);
      const layer = face === 4 && d.front >= 0 ? d.front : d.faces[face];
      return this._face(TEX[layer], shade, tint);
    };
    for (const [x0, y0, z0, x1, y1, z1] of boxes) {
      // top (y = y1)
      g.setTransform(28 / 16, 14 / 16, -28 / 16, 14 / 16, 32, 4 + (1 - y1) * 30);
      g.drawImage(tex(2, 1), x0 * 16, z0 * 16, (x1 - x0) * 16, (z1 - z0) * 16, x0 * 16, z0 * 16, (x1 - x0) * 16, (z1 - z0) * 16);
      // south (z = z1)
      g.setTransform(28 / 16, 14 / 16, 0, 30 / 16, 32 - z1 * 28, 4 + z1 * 14);
      g.drawImage(tex(4, 0.8), x0 * 16, (1 - y1) * 16, (x1 - x0) * 16, (y1 - y0) * 16, x0 * 16, (1 - y1) * 16, (x1 - x0) * 16, (y1 - y0) * 16);
      // east (x = x1)
      g.setTransform(28 / 16, -14 / 16, 0, 30 / 16, 32 + (x1 - 1) * 28, 4 + (x1 + 1) * 14);
      g.drawImage(tex(0, 0.6), (1 - z1) * 16, (1 - y1) * 16, (z1 - z0) * 16, (y1 - y0) * 16, (1 - z1) * 16, (1 - y1) * 16, (z1 - z0) * 16, (y1 - y0) * 16);
    }
    return c;
  }
  canvas(id) {
    const it = items[id];
    if (!it) return null;
    if (it.icon) {
      const tint = id < BLOCK_CAP && blocks[id].tint === 1 ? GRASS_TINT : 0xffffff;
      return this._face(it.icon, 1, tint);
    }
    return this._block(id);
  }
  url(id) {
    let u = this.urls.get(id);
    if (u === undefined) {
      const c = this.canvas(id);
      u = c ? c.toDataURL() : '';
      this.urls.set(id, u);
    }
    return u;
  }
  isFlat(id) {
    return !!(items[id] && items[id].icon);
  }
}

const sprite = (rows, pal) => {
  const im = new Img(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((ch, x) => pal[ch] !== undefined && im.set(x, y, pal[ch])));
  return im.toCanvas();
};
const HEART = ['.KK.KK...', 'KRRKRRK..', 'KRHRRRK..', 'KRRRRRK..', '.KRRRK...', '..KRK....', '...K.....'].map((r) => r.slice(0, 7));
const HEART_HALF = HEART.map((r) => [...r].map((c, x) => (x > 3 && (c === 'R' || c === 'H') ? 'E' : c)).join(''));
const FOOD = ['...KKK.', '..KBBBK', '.KBbBBK', '.KBBBBK', 'KKBBBK.', 'KWKKK..', 'KWWK...', '.KK....'];
const ARMOR = ['KK.K.KK', 'KGKGKGK', 'KGGGGGK', 'KGgGGGK', '.KGGGK.', '.KGgGK.', '..KGK..', '...K...'];
const BUBBLE = ['..KKK..', '.KbbbK.', 'KbWbbbK', 'KbbbbbK', 'KbbbbbK', '.KbbbK.', '..KKK..'];

export class UI {
  constructor(game) {
    this.game = game;
    this.icons = new Icons();
    this.dirty = true;
    this.screen = null; // name of the open screen
    this.slots = [];
    this.cursor = null;
    this.craft = new Array(4).fill(null);
    this.craftW = 2;
    this.result = [null];
    this.be = null;
    this.hover = null;
    this.debug = false;
    this.hudHidden = false;
    this.chatLines = [];
    this.creativeScroll = 0;
    this.creativeList = CREATIVE;
    this.drag = null; // click-and-drag distribution in progress
    this.shiftDrag = null;
    this._lastClick = null;
    this.chatHistory = [];
    this.chatPos = 0;
    this.mouse = { x: 0, y: 0 };
    this.hud = document.getElementById('hud');
    this.screens = document.getElementById('screens');
    this.tooltip = document.getElementById('tooltip');
    this.cursorEl = document.getElementById('cursor-stack');
    this.tint = document.getElementById('overlay-tint');
    this._initTextures();
    this._buildHud();
    this._initPhotoUI();
    this._events();
    this.setScale();
    window.addEventListener('resize', () => this.setScale());
  }

  _initTextures() {
    const r = mulberry32(4711);
    const mk = (base, w = 16, h = 16) => {
      const im = new Img(w, h);
      im.each(() => mul(base, 0.9 + r() * 0.2));
      return im.toCanvas().toDataURL();
    };
    const root = document.documentElement.style;
    root.setProperty('--btn-tex', `url(${mk(0x707070)})`);
    root.setProperty('--btn-hover', `url(${mk(0x7884c8)})`);
    root.setProperty('--btn-off', `url(${mk(0x2c2c2c)})`);
    root.setProperty('--dirt-tex', `url(${getTex('dirt').toCanvas().toDataURL()})`);
    this.spr = {
      heart: sprite(HEART, { K: 0x000000, R: 0xe01818, H: 0xff9a9a }),
      heartHalf: sprite(HEART_HALF, { K: 0x000000, R: 0xe01818, H: 0xff9a9a, E: 0x3a3a3a }),
      heartEmpty: sprite(HEART, { K: 0x000000, R: 0x3a3a3a, H: 0x3a3a3a }),
      heartFlash: sprite(HEART, { K: 0xffffff, R: 0xe01818, H: 0xff9a9a }),
      food: sprite(FOOD, { K: 0x000000, B: 0xb5651d, b: 0xd8904a, W: 0xf0e8d8 }),
      foodHalf: sprite(FOOD.map((row) => [...row].map((c, x) => (x < 3 && (c === 'B' || c === 'b') ? 'E' : c)).join('')), { K: 0x000000, B: 0xb5651d, b: 0xd8904a, W: 0xf0e8d8, E: 0x3a2a1a }),
      foodEmpty: sprite(FOOD, { K: 0x000000, B: 0x3a2a1a, b: 0x3a2a1a, W: 0x4a4038 }),
      armor: sprite(ARMOR, { K: 0x000000, G: 0xc8c8c8, g: 0xffffff }),
      armorHalf: sprite(ARMOR.map((row) => [...row].map((c, x) => (x > 3 && (c === 'G' || c === 'g') ? 'E' : c)).join('')), { K: 0x000000, G: 0xc8c8c8, g: 0xffffff, E: 0x3a3a3a }),
      armorEmpty: sprite(ARMOR, { K: 0x000000, G: 0x3a3a3a, g: 0x3a3a3a }),
      bubble: sprite(BUBBLE, { K: 0x1a3a8a, b: 0x5a9af0, W: 0xffffff }),
    };
  }

  setScale() {
    const s = this.game.settings.guiScale;
    let gs = 1;
    while (gs < 6 && window.innerWidth / (gs + 1) >= 320 && window.innerHeight / (gs + 1) >= 240) gs++;
    if (s > 0) gs = Math.min(gs, s);
    this.gs = gs;
    document.documentElement.style.setProperty('--gs', gs);
  }

  // ---- HUD ---------------------------------------------------------------------------
  _buildHud() {
    const h = this.hud;
    el('div', 'crosshair', h);
    const wrap = (this.hotWrap = el('div', 'hotwrap', h));
    this.bars = el('canvas', 'bars px', wrap);
    this.bars.width = 182; this.bars.height = 32;
    const hb = (this.hotbar = el('div', 'hotbar', wrap));
    const bg = document.createElement('canvas');
    bg.width = 182; bg.height = 22;
    const g = bg.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(0, 0, 182, 22);
    for (let i = 0; i < 9; i++) {
      g.clearRect(1 + i * 20, 1, 20, 20);
      g.fillStyle = 'rgba(120,120,120,0.75)'; g.fillRect(1 + i * 20, 1, 20, 20);
      g.clearRect(2 + i * 20, 2, 18, 18);
      g.fillStyle = 'rgba(20,20,20,0.5)'; g.fillRect(2 + i * 20, 2, 18, 18);
    }
    hb.style.backgroundImage = `url(${bg.toDataURL()})`;
    this.hotSlots = [];
    for (let i = 0; i < 9; i++) {
      const s = this._slotEl(hb, 'hslot');
      s.style.left = `calc(${2 + i * 20}px * var(--gs))`;
      this.hotSlots.push(s);
    }
    this.selector = el('div', 'selector', hb);
    this.offhandWrap = el('div', 'offhand-hud', wrap);
    this.offhandSlot = this._slotEl(this.offhandWrap, 'slot');
    this.itemName = el('div', 'itemname txt', h);
    this.chatLog = el('div', 'chatlog txt', h);
    this.debugEl = el('pre', 'debug txt', h);
    this.fpsEl = el('div', 'fps txt', h);
    this.minimap = new Minimap(h);
    this.minimap.setVisible(!!this.game.settings.showMinimap);
    this.minimap.wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = this.game;
      if (g.inWorld && this.minimap.toggleFull(g.world, g.player, (g.meta && g.meta.waypoints) || [])) {
        g.releasePointer();
      }
    });
    this.chatInput = el('input', 'chatinput txt', document.body);
    this.chatInput.type = 'text';
    this.chatInput.maxLength = 100;
    this.chatInput.spellcheck = false;
    this.chatInput.autocomplete = 'off';
  }
  _slotEl(parent, cls = 'slot') {
    const s = el('div', cls, parent);
    s._icon = el('div', 'icon', s);
    s._dur = el('div', 'dur', s);
    s._durIn = el('div', '', s._dur);
    s._count = el('div', 'count txt', s);
    return s;
  }
  _renderSlot(s, st) {
    if (s._id === (st ? st.id : 0) && s._n === (st ? st.count : 0) && s._d === (st ? st.dmg || 0 : 0)) return;
    s._id = st ? st.id : 0; s._n = st ? st.count : 0; s._d = st ? st.dmg || 0 : 0;
    if (!st) {
      s._icon.style.backgroundImage = '';
      s._count.textContent = '';
      s._dur.style.display = 'none';
      return;
    }
    s._icon.style.backgroundImage = `url(${this.icons.url(st.id)})`;
    s._icon.classList.toggle('flat', this.icons.isFlat(st.id));
    s._count.textContent = st.count > 1 ? st.count : '';
    const d = items[st.id];
    if (d && d.dur && st.dmg > 0) {
      const f = 1 - st.dmg / d.dur;
      s._dur.style.display = 'block';
      s._durIn.style.width = Math.round(f * 100) + '%';
      s._durIn.style.background = `hsl(${Math.round(f * 120)},100%,50%)`;
    } else s._dur.style.display = 'none';
  }
  onSelect() {
    this.dirty = true;
    const p = this.game.player;
    const s = p.held();
    this.itemName.textContent = s ? itemName(s.id) : '';
    this.game.audio.ui('hotbar_scroll', 0.85 + p.inv.selected * 0.035);
    this.itemName.classList.remove('fadeout');
    void this.itemName.offsetWidth;
    this.itemName.classList.add('fadeout');
  }
  _drawBars() {
    const p = this.game.player, g = this.bars.getContext('2d'), S = this.spr;
    g.clearRect(0, 0, 182, 32);
    if (p.creative) return;
    const hp = Math.ceil(p.health), flash = p.hurtTime > 0 && ((p.hurtTime / 3) | 0) % 2 === 1;
    for (let i = 0; i < 10; i++) {
      let y = 12;
      if (hp <= 4) y += ((this.game.frame + i * 3) >> 2) % 2 ? 1 : 0;
      const x = i * 8;
      g.drawImage(hp >= i * 2 + 2 ? (flash ? S.heartFlash : S.heart) : hp === i * 2 + 1 ? S.heartHalf : S.heartEmpty, x, y + 1);
    }
    const fd = p.food;
    for (let i = 0; i < 10; i++) {
      const x = 182 - 8 - i * 8;
      let y = 12;
      if (p.saturation <= 0 && this.game.frame % (fd * 3 + 4) === i) y += 1;
      g.drawImage(fd >= i * 2 + 2 ? S.food : fd === i * 2 + 1 ? S.foodHalf : S.foodEmpty, x, y);
    }
    const ar = p.inv.armorPoints();
    if (ar > 0) for (let i = 0; i < 10; i++) g.drawImage(ar >= i * 2 + 2 ? S.armor : ar === i * 2 + 1 ? S.armorHalf : S.armorEmpty, i * 8, 2);
    if (p.air < 300) {
      const n = Math.ceil(((p.air - 2) * 10) / 300);
      for (let i = 0; i < n; i++) g.drawImage(S.bubble, 182 - 8 - i * 8, 3);
    }
    // xp bar
    g.fillStyle = '#000'; g.fillRect(0, 24, 182, 5);
    g.fillStyle = '#2c3a14'; g.fillRect(1, 25, 180, 3);
    g.fillStyle = '#80ff20'; g.fillRect(1, 25, Math.round(180 * p.xpProgress), 3);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 1; i < 18; i++) g.fillRect(i * 10 + 1, 25, 1, 3);
    if (p.xpLevel > 0) {
      const t = String(p.xpLevel), w = textWidth(t), x = Math.round(91 - w / 2);
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawText(g, t, x + ox, 15 + oy, 1, '#000');
      drawText(g, t, x, 15, 1, '#80ff20');
    }
  }
  refresh() {
    const g = this.game, p = g.player;
    if (!p) return;
    this.dirty = false;
    for (let i = 0; i < 9; i++) this._renderSlot(this.hotSlots[i], p.inv.slots[i]);
    const oh = p.inv.offhand ? p.inv.offhand[0] : null;
    if (this.offhandWrap && this.offhandSlot) {
      this.offhandWrap.style.display = oh ? 'block' : 'none';
      this._renderSlot(this.offhandSlot, oh);
    }
    this.selector.style.left = `calc(${-1 + p.inv.selected * 20}px * var(--gs))`;
    this._drawBars();
    if (this.screen && this.slots.length) {
      this._renderContainer();
      if (this._previewCanvas && (this.screen === 'inventory' || this.screen === 'creative')) this._drawPreview(this._previewCanvas);
    }
  }
  // called every frame
  update() {
    const g = this.game, p = g.player;
    if (!p) return;
    if (this.dirty || p.hurtTime > 0 || p.health <= 4 || this.screen === 'furnace') this.refresh();
    if (this._previewCanvas && (this.screen === 'inventory' || this.screen === 'creative')) {
      this._drawPreview(this._previewCanvas);
    }
    if (this.debug) this._debugText();
    if (this.minimap) {
      const inPhoto = !!(g.photoMode && g.photoMode.active);
      this.minimap.setVisible(!!g.settings.showMinimap && g.inWorld && !this.hudHidden && !inPhoto);
      this.minimap.update(g.world, p, (g.meta && g.meta.waypoints) || []);
    }
    if (g.photoMode && g.photoMode.active) this._updatePhotoLive();
    // Options > Show FPS (the F3 screen already shows it)
    const fpsText = g.settings.showFps && !this.debug ? g.fps + ' FPS' : '';
    if (fpsText !== this._fpsText) { this._fpsText = fpsText; this.fpsEl.textContent = fpsText; }
    // chat fade
    const now = performance.now();
    for (const l of this.chatLines) {
      const age = now - l.t;
      const op = this.screen === 'chat' ? 1 : age > 10000 ? 0 : age > 9000 ? (10000 - age) / 1000 : 1;
      if (l._op !== op) { l._op = op; l.el.style.opacity = op; }
    }
    // screen tints
    let tint = '';
    if (p.hurtTime > 0 && p.alive) tint = `rgba(255,0,0,${(p.hurtTime / 10) * 0.28})`;
    else if (g.eyeFluid === 1) tint = 'rgba(20,60,200,0.22)';
    else if (g.eyeFluid === 2) tint = 'rgba(255,90,0,0.55)';
    else if (p.fire > 0) tint = 'rgba(255,120,0,0.18)';
    if (this._fade !== undefined) tint = `rgba(0,0,0,${this._fade})`;
    if (tint !== this._tint) { this._tint = tint; this.tint.style.background = tint || 'transparent'; }
    if (this._fadeDir) {
      this._fade = Math.max(0, Math.min(1, (this._fade || 0) + this._fadeDir * 0.03));
      if (this._fade === 0 && this._fadeDir < 0) { this._fade = undefined; this._fadeDir = 0; }
    }
  }
  fade(on) {
    this._fadeDir = on ? 1 : -1;
    if (on && this._fade === undefined) this._fade = 0;
  }
  showHud(v) {
    const pmActive = !!(this.game.photoMode && this.game.photoMode.active);
    this.hud.classList.toggle('hidden', !v || this.hudHidden || pmActive);
  }
  _initPhotoUI() {
    this.photoGuides = el('div', 'photo-guides', document.body);
    this.photoGuides.style.display = 'none';
    this.photoPill = el('div', 'btn txt photo-pill', document.body, 'Photo Studio (H)');
    this.photoPill.style.display = 'none';
    this.photoPill.addEventListener('click', (e) => {
      e.stopPropagation();
      const pm = this.game.photoMode;
      if (pm && pm.active) { pm._panelOpen = true; this.refreshPhotoOverlay(); }
    });
    this.photoPanel = el('div', 'photo-panel txt', document.body);
    this.photoPanel.style.display = 'none';
    this.photoPanel.addEventListener('mousedown', (e) => e.stopPropagation());
    this.photoPanel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this._photoHead = null;
    this._photoScrubber = null;
    this._photoPickMode = false;
    this.game.canvas.addEventListener('mousedown', (e) => {
      if (!this._photoPickMode) return;
      const pm = this.game.photoMode;
      this._photoPickMode = false;
      if (!pm || !pm.active) return;
      e.stopPropagation();
      const rect = this.game.canvas.getBoundingClientRect();
      const nx = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
      const ny = rect.height ? (e.clientY - rect.top) / rect.height : 0.5;
      const aspect = rect.height ? rect.width / rect.height : 16 / 9;
      const d = pm.pickFocusAt(nx, ny, aspect);
      if (d !== null) this.game.notify(`Focus distance: ${d.toFixed(1)}m`);
      this.refreshPhotoOverlay();
    }, true);
  }
  showPhotoOverlay(on) {
    const pm = this.game.photoMode;
    this.showHud(!on && !this.screen);
    if (!this.photoGuides || !this.photoPanel) return;
    if (!on || !pm) {
      this._photoPickMode = false;
      this.photoGuides.style.display = 'none';
      this.photoPanel.style.display = 'none';
      if (this.photoPill) this.photoPill.style.display = 'none';
      return;
    }
    this.photoGuides.style.display = 'block';
    this.refreshPhotoOverlay();
  }
  _updatePhotoLive() {
    const pm = this.game.photoMode;
    if (!pm) return;
    if (pm._domDirty) {
      this.refreshPhotoOverlay();
      return;
    }
    if (this._photoHead) {
      const next = `XYZ ${pm.cam.x | 0}, ${pm.cam.y | 0}, ${pm.cam.z | 0}  |  FOV ${Math.round(pm.cam.fov)}°`;
      if (next !== this._photoHeadLast) { this._photoHeadLast = next; this._photoHead.textContent = next; }
    }
    if (this._photoScrubber && pm.playing) {
      const total = totalPathDuration(pm.path.keys, pm.path.loop);
      const v = total > 0 ? Math.min(1, pm.playTime / total) : 0;
      this._photoScrubber.value = String(v);
    }
  }
  refreshPhotoOverlay() {
    const g = this.game, pm = g.photoMode, w = g.world;
    if (!pm || !this.photoGuides || !this.photoPanel) return;
    pm._domDirty = false;
    this.photoGuides.className = 'photo-guides' + (pm.guide !== 'none' ? ` guide-${pm.guide}` : '');
    if (!pm.active) {
      this.photoPanel.style.display = 'none';
      if (this.photoPill) this.photoPill.style.display = 'none';
      return;
    }
    if (!pm._panelOpen) {
      this.photoPanel.style.display = 'none';
      if (this.photoPill) this.photoPill.style.display = 'flex';
      return;
    }
    if (this.photoPill) this.photoPill.style.display = 'none';
    this.photoPanel.style.display = 'flex';
    this.photoPanel.innerHTML = '';
    this._photoScrubber = null;

    const top = el('div', 'photo-topbar', this.photoPanel);
    el('div', 'photo-head', top, 'PHOTO STUDIO');
    const topBtns = el('div', 'photo-row', top);
    this._button(topBtns, 'Hide (H)', () => { pm._panelOpen = false; this.refreshPhotoOverlay(); });
    this._button(topBtns, 'Exit', () => { pm.exit(); });

    this._photoHeadLast = '';
    this._photoHead = el('div', 'photo-hint', this.photoPanel, `XYZ ${pm.cam.x | 0}, ${pm.cam.y | 0}, ${pm.cam.z | 0}  |  FOV ${Math.round(pm.cam.fov)}°`);

    const tabRow = el('div', 'photo-tabs', this.photoPanel);
    for (const [k, label] of [['camera', 'Cam'], ['path', 'Path'], ['lens', 'DoF'], ['fx', 'FX'], ['world', 'World']]) {
      this._button(tabRow, label, () => { pm.tab = k; this.refreshPhotoOverlay(); }, pm.tab === k ? 'tab-on' : '');
    }

    const body = el('div', 'photo-body', this.photoPanel);
    const mkBtn = (parent, label, fn) => this._button(parent, label, () => { fn(); this.refreshPhotoOverlay(); });
    const mkRange = (parent, label, min, max, step, val, onInput, fmt) => {
      const wrap = el('label', 'photo-sld', parent);
      const txt = el('span', '', wrap, `${label}: ${fmt ? fmt(val) : val}`);
      const inp = el('input', '', wrap);
      inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val;
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        txt.textContent = `${label}: ${fmt ? fmt(v) : v}`;
        onInput(v);
      });
      return inp;
    };

    if (pm.tab === 'camera') {
      mkRange(body, 'FOV', 15, 110, 1, pm.cam.fov, (v) => { pm.cam.fov = v; }, (v) => `${Math.round(v)}°`);
      mkRange(body, 'Speed', 1.5, 60, 0.5, pm.speed, (v) => { pm.speed = v; }, (v) => v.toFixed(1));
      mkRange(body, 'Roll', -90, 90, 1, Math.round((pm.cam.roll || 0) * 180 / Math.PI), (v) => { pm.cam.roll = v * Math.PI / 180; }, (v) => `${v}°`);
      const r1 = el('div', 'photo-row', body);
      mkBtn(r1, 'Reset Roll', () => { pm.cam.roll = 0; });
      mkBtn(r1, `Guide: ${pm.guide}`, () => { pm.guide = PHOTO_GUIDES[(PHOTO_GUIDES.indexOf(pm.guide) + 1) % PHOTO_GUIDES.length]; });
      const r2 = el('div', 'photo-row', body);
      mkBtn(r2, `Orbit: ${pm.orbitMode ? 'ON' : 'OFF'}`, () => { pm.orbitMode = !pm.orbitMode; });
      mkBtn(r2, `Freeze: ${pm.freezeWorld ? 'ON' : 'OFF'}`, () => { pm.freezeWorld = !pm.freezeWorld; });
      mkBtn(r2, `Cam Chunks: ${pm.streamCamera ? 'ON' : 'OFF'}`, () => { pm.streamCamera = !pm.streamCamera; });
      el('div', 'photo-hint', body, 'WASD + Space/Shift: Move | Drag Mouse / Arrows: Look | Wheel: Speed | Q/E: Roll | Z/X: FOV');
    } else if (pm.tab === 'path') {
      const r1 = el('div', 'photo-row', body);
      mkBtn(r1, '+ Key (Enter)', () => { pm.addKeyframe(); });
      mkBtn(r1, '- Key (Bksp)', () => { pm.deleteLastKeyframe(); });
      const r2 = el('div', 'photo-row', body);
      mkBtn(r2, pm.playing ? 'Pause' : 'Play', () => { pm.togglePlay(); });
      mkBtn(r2, `Loop: ${pm.path.loop ? 'ON' : 'OFF'}`, () => { pm.path.loop = !pm.path.loop; pm._persistPath(); });
      const total = totalPathDuration(pm.path.keys, pm.path.loop);
      this._photoScrubber = mkRange(body, 'Timeline', 0, 1, 0.005, total > 0 ? Math.min(1, pm.playTime / total) : 0, (v) => {
        const dur = totalPathDuration(pm.path.keys, pm.path.loop);
        pm.playTime = v * dur;
        if (pm.path.keys.length >= 2) evaluateCameraPath(pm.path.keys, pm.playTime, pm.path.loop, pm.cam);
      }, (v) => `${Math.round(v * 100)}%`);
      const kList = el('div', 'photo-keys', body);
      if (!pm.path.keys.length) {
        el('div', 'photo-hint', kList, 'No keyframes yet. Frame a shot and click + Key.');
      } else {
        pm.path.keys.forEach((k, idx) => {
          const row = el('div', 'photo-keyrow', kList);
          el('span', '', row, `#${idx + 1} (${k.x | 0},${k.y | 0},${k.z | 0})`);
          el('span', '', row, `${k.duration}s ${k.easing}`);
          row.addEventListener('click', () => {
            Object.assign(pm.cam, { x: k.x, y: k.y, z: k.z, yaw: k.yaw, pitch: k.pitch, roll: k.roll || 0, fov: k.fov || 70 });
            this.refreshPhotoOverlay();
          });
        });
      }
      const r3 = el('div', 'photo-row', body);
      this._button(r3, 'Export JSON', () => {
        const blob = new Blob([exportCameraPath(pm.path)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'camera-path.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
      this._button(r3, 'Import JSON', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = async () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          try {
            const parsed = sanitizeCameraPath(JSON.parse(await f.text()));
            if (!parsed) { g.notify('Invalid camera path JSON'); return; }
            pm.path = parsed;
            pm.playTime = 0; pm.playing = false;
            pm._persistPath();
            this.refreshPhotoOverlay();
          } catch { g.notify('Could not parse camera path'); }
        };
        inp.click();
      });
    } else if (pm.tab === 'lens') {
      const applyDof = () => { if (g.renderer && g.renderer.pipeline) g.renderer.pipeline.setDof(pm.dof); };
      const r1 = el('div', 'photo-row', body);
      mkBtn(r1, `DoF: ${pm.dof.enabled ? 'ON' : 'OFF'}`, () => { pm.dof.enabled = !pm.dof.enabled; applyDof(); });
      mkBtn(r1, `Bokeh: ${pm.dof.bokeh ? 'ON' : 'OFF'}`, () => { pm.dof.bokeh = !pm.dof.bokeh; applyDof(); });
      mkRange(body, 'Focus Dist', 1, 80, 0.5, pm.dof.focusDist, (v) => { pm.dof.focusDist = v; applyDof(); }, (v) => `${v.toFixed(1)}m`);
      mkRange(body, 'Aperture', 0.2, 5, 0.1, pm.dof.aperture, (v) => { pm.dof.aperture = v; applyDof(); }, (v) => v.toFixed(1));
      mkRange(body, 'Max Blur', 0, 1, 0.05, pm.dof.maxBlur, (v) => { pm.dof.maxBlur = v; applyDof(); }, (v) => v.toFixed(2));
      const r2 = el('div', 'photo-row', body);
      this._button(r2, this._photoPickMode ? 'Click Any Block...' : 'Pick Focus (Click Scene)', () => {
        this._photoPickMode = true;
        g.notify('Click any block in the viewport to set DoF focus');
        this.refreshPhotoOverlay();
      });
    } else if (pm.tab === 'fx') {
      const fx = pm.fx;
      const sync = () => pm.syncFx();
      const pct = (v) => `${Math.round(v * 100)}%`;
      const r1 = el('div', 'photo-row', body);
      mkBtn(r1, `Filter: ${PHOTO_FILTERS[fx.filter] || 'None'}`, () => {
        fx.filter = (fx.filter + 1) % PHOTO_FILTERS.length;
        sync();
      });
      mkRange(body, 'Strength', 0, 1, 0.05, fx.intensity, (v) => { fx.intensity = v; sync(); }, pct);
      mkRange(body, 'Exposure', 0.5, 1.8, 0.05, fx.exposure, (v) => { fx.exposure = v; sync(); }, pct);
      mkRange(body, 'Contrast', 0.7, 1.6, 0.05, fx.contrast, (v) => { fx.contrast = v; sync(); }, pct);
      mkRange(body, 'Vignette', 0, 1, 0.05, fx.vignette, (v) => { fx.vignette = v; sync(); }, pct);
      mkRange(body, 'Grain', 0, 1, 0.05, fx.grain, (v) => { fx.grain = v; sync(); }, pct);
      mkRange(body, 'Aberration', 0, 1, 0.05, fx.aberration, (v) => { fx.aberration = v; sync(); }, pct);
      const r2 = el('div', 'photo-row', body);
      const lbIdx = PHOTO_LETTERBOX.indexOf(fx.letterbox);
      const lbCur = lbIdx >= 0 ? lbIdx : 0;
      mkBtn(r2, `Bars: ${PHOTO_LETTERBOX_NAMES[lbCur]}`, () => {
        fx.letterbox = PHOTO_LETTERBOX[(lbCur + 1) % PHOTO_LETTERBOX.length];
        sync();
      });
      mkBtn(r2, 'Reset FX', () => {
        Object.assign(fx, { filter: 0, intensity: 1, grain: 0, vignette: 0, aberration: 0, letterbox: 0, exposure: 1, contrast: 1 });
        sync();
      });
    } else {
      if (w) {
        mkRange(body, 'Time', 0, 23999, 100, w.dayTime, (v) => {
          w.dayTime = v | 0;
          w.time = Math.floor(w.time / 24000) * 24000 + w.dayTime;
        }, (v) => `${String((Math.floor(v / 1000) + 6) % 24).padStart(2, '0')}:00`);
        const weathers = ['clear', 'rain', 'thunder'];
        const r1 = el('div', 'photo-row', body);
        mkBtn(r1, `Weather: ${w.weather}`, () => {
          w.weather = weathers[(weathers.indexOf(w.weather) + 1) % weathers.length];
          w.weatherTimer = 12000;
        });
        const seasons = ['Auto', 'Spring', 'Summer', 'Autumn', 'Winter'];
        const curIdx = w.seasonOverride >= 0 ? w.seasonOverride + 1 : 0;
        mkBtn(r1, `Season: ${seasons[curIdx]}`, () => {
          const next = (curIdx + 1) % seasons.length;
          w.seasonOverride = next === 0 ? -1 : next - 1;
        });
        const rEnv = el('div', 'photo-row', body);
        mkBtn(rEnv, pm.appliedEnv ? 'Env Kept on Exit' : 'Keep Env on Exit', () => { pm.applyEnvironmentChanges(); });
      }
      const r2 = el('div', 'photo-row', body);
      mkBtn(r2, `Scale: ${pm.ssaaScale}x`, () => { pm.ssaaScale = PHOTO_SCALES[(PHOTO_SCALES.indexOf(pm.ssaaScale) + 1) % PHOTO_SCALES.length]; });
      mkBtn(r2, `Sky: ${pm.transparentSky ? 'Transparent' : 'Normal'}`, () => { pm.transparentSky = !pm.transparentSky; });
    }

    const rShot = el('div', 'photo-row', this.photoPanel);
    this._button(rShot, 'Take Photo (F2)', () => { g.capturePhoto(pm.ssaaScale, pm.transparentSky); }, 'photo-shot-btn');
    this._button(rShot, pm.recording ? 'Stop REC' : `Rec (${pm.videoFps}fps)`, () => {
      if (pm.recording) pm.stopVideoRecording();
      else pm.startVideoRecording(pm.videoFps, pm.videoMbps, pm.exportFormat === 'mp4' ? 'mp4' : 'webm');
      this.refreshPhotoOverlay();
    }, pm.recording ? 'tab-on' : '');
    const rVid = el('div', 'photo-row', this.photoPanel);
    mkBtn(rVid, `Fmt: ${pm.exportFormat.toUpperCase()}`, () => { pm.exportFormat = EXPORT_FORMATS[(EXPORT_FORMATS.indexOf(pm.exportFormat) + 1) % EXPORT_FORMATS.length]; });
    mkBtn(rVid, `FPS: ${pm.videoFps}`, () => { pm.videoFps = pm.videoFps === 30 ? 60 : 30; });
    mkBtn(rVid, `Export ${pm.exportFormat.toUpperCase()}`, () => { pm.exportSelected(); });
  }
  _debugText() {
    const g = this.game, p = g.player, w = g.world;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const raw = w.getLightRaw(bx, by, bz);
    const dirs = ['south (+Z)', 'west (-X)', 'north (-Z)', 'east (+X)'];
    const t = g.target;
    const lines = [
      `MossCraft 1.0 (${g.fps} fps, ${g.renderer.drawn} chunks drawn)`,
      `Chunks: ${w.chunks.size} loaded, ${w.pending.size} pending   Entities: ${g.entities.list.length}   Particles: ${g.particles.list.length}`,
      '',
      `XYZ: ${p.x.toFixed(3)} / ${p.y.toFixed(3)} / ${p.z.toFixed(3)}`,
      `Block: ${bx} ${by} ${bz}   Chunk: ${bx >> 4} ${bz >> 4}`,
      `Facing: ${dirs[p.facing()]}  (${((((p.yaw * 180) / Math.PI) % 360) + 360) % 360 | 0} / ${((p.pitch * 180) / Math.PI) | 0})`,
      `Light: ${w.getLight(bx, by, bz)} (${raw >> 4} sky, ${raw & 15} block)`,
      `Biome: ${BIOME_NAMES[w.gen.biomeAt(bx, bz)]}`,
      `Time: day ${Math.floor(w.time / 24000) + 1}, ${String((Math.floor(w.dayTime / 1000) + 6) % 24).padStart(2, '0')}:${String(Math.floor(((w.dayTime % 1000) / 1000) * 60)).padStart(2, '0')}`,
      `Seed: ${w.seed}   Mode: ${p.mode}${p.flying ? ' (flying)' : ''}`,
      t ? (t.entity ? `Target: ${t.entity.type} (${t.entity.health}/${t.entity.maxHealth})` : `Target: ${blocks[t.id].name} [${t.id}:${t.meta}] at ${t.x} ${t.y} ${t.z}`) : '',
    ];
    this.debugEl.textContent = lines.join('\n');
  }

  // ---- chat ------------------------------------------------------------------------------
  chat(msg, color) {
    const line = el('div', 'chatline', this.chatLog, msg);
    if (color) line.style.color = color;
    this.chatLines.push({ el: line, t: performance.now() });
    while (this.chatLines.length > 40) this.chatLines.shift().el.remove();
    this.chatLog.scrollTop = 1e6;
    if (this.game.inWorld) this.game.audio.ui('chat_pop');
  }
  openChat(prefix = '') {
    this.screen = 'chat';
    this.game.releasePointer();
    this.chatInput.style.display = 'block';
    this.chatInput.value = prefix;
    this.chatPos = this.chatHistory.length;
    setTimeout(() => this.chatInput.focus(), 0);
  }

  // ---- generic screen plumbing ---------------------------------------------------------
  _clear() {
    this.screens.innerHTML = '';
    this.screens.className = '';
    this.slots = [];
    this.hover = null;
    this.drag = null;
    this.shiftDrag = null;
    this.tooltip.style.display = 'none';
    this.chatInput.style.display = 'none';
    this.chatInput.blur();
  }
  _menu(cls = '') {
    this._clear();
    this.screens.className = 'active ' + cls;
    return el('div', 'menu', this.screens);
  }
  _button(parent, label, fn, cls = '') {
    const b = el('div', 'btn txt ' + cls, parent, label);
    b.addEventListener('mouseenter', () => {
      if (!b.classList.contains('disabled')) this.game.audio.ui('ui_hover');
    });
    b.addEventListener('click', () => {
      if (b.classList.contains('disabled')) return;
      this.game.audio.init();
      this.game.audio.ui('click');
      fn(b);
    });
    return b;
  }
  _slider(parent, label, min, max, step, get, set, fmt) {
    const s = el('div', 'btn slider txt', parent);
    const knob = el('div', 'knob', s);
    const txt = el('div', 'slabel', s);
    const show = () => {
      const v = get();
      knob.style.left = `calc(${((v - min) / (max - min)) * 100}% - ${((v - min) / (max - min)) * 8}px * var(--gs))`;
      txt.textContent = `${label}: ${fmt ? fmt(v) : v}`;
    };
    const at = (e) => {
      const r = s.getBoundingClientRect();
      let v = min + Math.max(0, Math.min(1, (e.clientX - r.left - 4 * this.gs) / (r.width - 8 * this.gs))) * (max - min);
      v = +((Math.round(v / step) * step).toFixed(4));
      if (v !== get()) this.game.audio.ui('ui_scroll', 0.88 + ((v - min) / Math.max(0.0001, max - min)) * 0.28);
      set(v);
      show();
    };
    s.addEventListener('pointerdown', (e) => {
      s.setPointerCapture(e.pointerId);
      at(e);
      const mv = (ev) => at(ev);
      const up = () => { s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', up); this.game.audio.ui('click'); this.game.saveSettings(); };
      s.addEventListener('pointermove', mv);
      s.addEventListener('pointerup', up);
    });
    show();
    return s;
  }

  // ---- menus -------------------------------------------------------------------------------
  showTitle() {
    this.screen = 'title';
    const m = this._menu('title');
    const logo = el('canvas', 'logo px', m);
    this._drawLogo(logo);
    const sp = el('div', 'splash txt', m, this._splash());
    sp.style.animationDelay = '0s';
    const col = el('div', 'col', m);
    this._button(col, 'Singleplayer', () => this.showWorlds());
    this._button(col, `Mods (${MODS.length})...`, () => this.showMods(() => this.showTitle()));
    this._button(col, 'Options...', () => this.showOptions(() => this.showTitle()));
    this._button(col, 'Controls', () => this.showControls(() => this.showTitle()));
    this._button(col, 'Quit Game', () => this.game.quitGame());
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches) {
      el('div', 'label txt', m, 'Needs a keyboard and mouse');
    }
    el('div', 'foot left txt', m, 'MossCraft 1.0');
    el('div', 'foot right txt', m, 'Every pixel & sound generated in code');
  }
  _splash() {
    const s = ['Made with Moss!', 'Mossy by math!', '100% procedural!', 'Punch a tree!', 'Now in your browser!', 'Watch out for creepers!', 'Sheep go baa!', 'Dig straight down! (don\'t)', 'Blocks all the way down!', 'Hand-painted by math!', 'Also try real life!'];
    return s[(Math.random() * s.length) | 0];
  }
  _drawLogo(c) {
    const text = 'MOSSCRAFT', px = 8, ex = 5;
    const cols = textWidth(text), rows = 7;
    const grid = [];
    for (let y = 0; y < rows; y++) grid.push(new Array(cols).fill(false));
    let cx = 0;
    for (const ch of text) {
      const gl = glyphs[ch];
      gl.rows.forEach((row, y) => row.forEach((on, x) => { if (on) grid[y][cx + x] = true; }));
      cx += gl.w + 1;
    }
    const on = (x, y) => y >= 0 && y < rows && x >= 0 && x < cols && grid[y][x];
    const w = cols * px + 4, h = rows * px + ex + 4;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const r = mulberry32(77);
    // outline + extruded underside
    g.fillStyle = '#000';
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (on(x, y)) g.fillRect(x * px, y * px, px + 4, px + ex + 4);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!on(x, y)) continue;
      for (let k = 0; k < ex; k++) { g.fillStyle = k < 2 ? '#3c3c3c' : '#2b2b2b'; g.fillRect(x * px + 2, y * px + 2 + px + k - 0, px, 1); }
    }
    // stone faces with bevels
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!on(x, y)) continue;
      for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
        let v = 128 + ((r() * 26) | 0) - (((i >> 1) + (j >> 1) + x) % 3 === 0 ? 12 : 0);
        if (j === 0 && !on(x, y - 1)) v += 58;
        else if (i === 0 && !on(x - 1, y)) v += 34;
        else if (j === px - 1 && !on(x, y + 1)) v -= 42;
        else if (i === px - 1 && !on(x + 1, y)) v -= 30;
        g.fillStyle = `rgb(${v},${v},${Math.min(255, v + 3)})`;
        g.fillRect(x * px + 2 + i, y * px + 2 + j, 1, 1);
      }
    }
    c.style.width = `calc(${w}px * var(--gs) / 2)`;
    c.style.height = `calc(${h}px * var(--gs) / 2)`;
  }
  showControls(back) {
    this.screen = 'controls';
    this.keybindTarget = null;
    this._controlsBack = back;
    const g = this.game, kb = g.settings.keybinds || KEYBIND_DEFAULTS;
    const m = this._menu('dirt');
    el('div', 'heading txt', m, 'Controls & Key Bindings');
    const grid = el('div', 'controls-grid txt', m);
    for (const action of KEYBIND_ORDER) {
      const row = el('div', 'kbind-row', grid);
      el('span', '', row, KEYBIND_LABELS[action]);
      const btn = this._button(row, formatKeyCode(kb[action]), () => {
        for (const b of grid.querySelectorAll('.listening')) b.classList.remove('listening');
        this.keybindTarget = { action, btn };
        btn.textContent = '> ? <';
        btn.classList.add('listening');
      });
      btn._action = action;
    }
    const r = el('div', 'row', m);
    this._button(r, 'Reset Defaults', () => {
      g.settings.keybinds = { ...KEYBIND_DEFAULTS };
      g.saveSettings();
      this.showControls(back);
    }, 'half');
    this._button(r, 'Done', () => { this.keybindTarget = null; back(); }, 'half');
  }
  handleRebindKey(code) {
    if (!this.keybindTarget) return;
    const { action, btn } = this.keybindTarget;
    this.keybindTarget = null;
    btn.classList.remove('listening');
    if (code !== 'Escape') {
      this.game.settings.keybinds[action] = code;
      this.game.saveSettings();
    }
    btn.textContent = formatKeyCode(this.game.settings.keybinds[action]);
  }
  // Classic two-column Options menu (dirt/dimmed 2-column grid + sub-screens + Done).
  showOptions(back, section = null) {
    if (section === 'video') return this.showVideoOptions(back);
    if (section === 'color') return this.showColorOptions(back);
    if (section === 'controls') return this.showControlsMenu(back);
    if (section === 'audio') return this.showAudioOptions(back);
    if (section === 'game') return this.showGameOptions(back);

    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Options');

    const topGrid = el('div', 'grid', m);
    this._slider(topGrid, 'FOV', 30, 110, 1, () => s.fov, (v) => { s.fov = v; g.saveSettings(); }, (v) => (v === 70 ? 'Normal' : v === 110 ? 'Quake Pro' : v));
    const DIFF = ['Peaceful', 'Easy', 'Normal', 'Hard'];
    this._button(topGrid, 'Difficulty: ' + DIFF[s.difficulty], (b) => {
      s.difficulty = (s.difficulty + 1) % 4;
      b.textContent = 'Difficulty: ' + DIFF[s.difficulty];
      g.applySettings(); g.saveSettings();
    });

    const spacer = el('div', '', m);
    spacer.style.height = 'calc(8px * var(--gs))';

    const grid = el('div', 'grid', m);
    this._button(grid, 'Video Settings...', () => this.showVideoOptions(() => this.showOptions(back)));
    this._button(grid, 'Music & Sounds...', () => this.showAudioOptions(() => this.showOptions(back)));
    this._button(grid, 'Controls...', () => this.showControlsMenu(() => this.showOptions(back)));
    this._button(grid, 'Color & Shaders...', () => this.showColorOptions(() => this.showOptions(back)));
    this._button(grid, 'Resource Packs...', () => this.showResourcePacks(() => this.showOptions(back)));
    this._button(grid, 'Shader Packs...', () => this.showShaderPacks(() => this.showOptions(back)));
    this._button(grid, `Mods (${MODS.length})...`, () => this.showMods(() => this.showOptions(back)));
    this._button(grid, 'Photo Mode & UI...', () => this.showGameOptions(() => this.showOptions(back)));

    const doneSpacer = el('div', '', m);
    doneSpacer.style.height = 'calc(8px * var(--gs))';
    this._button(m, 'Done', back, 'done-btn');
  }
  _optHelpers(g, s) {
    const apply = () => { g.applySettings(); g.saveSettings(); };
    const onoff = (v) => (v ? 'ON' : 'OFF');
    const pct = (v) => Math.round(v * 100) + '%';
    const volume = (v) => (v === 0 ? 'OFF' : pct(v));
    const toggle = (parent, label, key) => this._button(parent, `${label}: ${onoff(s[key])}`, (b) => {
      s[key] = !s[key];
      b.textContent = `${label}: ${onoff(s[key])}`;
      apply();
    });
    const stepper = (parent, label, key, values, shown) => this._button(parent, `${label}: ${shown(s[key])}`, (b) => {
      s[key] = values[(values.indexOf(s[key]) + 1) % values.length];
      b.textContent = `${label}: ${shown(s[key])}`;
      apply();
    });
    return { apply, onoff, pct, volume, toggle, stepper };
  }
  showVideoOptions(back) {
    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Video Settings');
    const grid = el('div', 'grid', m);
    const { apply, pct, toggle, stepper } = this._optHelpers(g, s);
    const TIERS = [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
    const LOOKS = [['vanilla', 'Vanilla Plus'], ['cinematic', 'Cinematic']];
    const nameOf = (list, key) => (list.find((e) => e[0] === key) || list[0])[1];
    const cycle = (list, key) => list[(list.findIndex((e) => e[0] === key) + 1) % list.length][0];
    const GS = ['Auto', 'Small', 'Normal', 'Large', 'Huge'];

    this._slider(grid, 'Render Distance', 2, 24, 1, () => s.renderDist, (v) => { s.renderDist = v; apply(); }, (v) => v + ' chunks');
    this._slider(grid, 'Resolution', RENDER_SCALE.min, RENDER_SCALE.max, RENDER_SCALE.step, () => s.renderScale, (v) => { s.renderScale = v; apply(); }, pct);
    stepper(grid, 'Max FPS', 'maxFps', FPS_CAPS, (v) => (v === 0 ? 'Unlimited' : v));
    this._slider(grid, 'Brightness', 0, 1, 0.05, () => s.gamma, (v) => { s.gamma = v; apply(); }, (v) => (v === 0 ? 'Moody' : v === 1 ? 'Bright' : '+' + Math.round(v * 100) + '%'));
    toggle(grid, 'Clouds', 'clouds');
    this._button(grid, 'Fog: ' + (s.fogFar ? 'Far' : 'Normal'), (b) => { s.fogFar = !s.fogFar; b.textContent = 'Fog: ' + (s.fogFar ? 'Far' : 'Normal'); apply(); });
    stepper(grid, 'Particles', 'particles', [0, 1, 2], (v) => PARTICLE_NAMES[v]);
    this._button(grid, 'Shaders: ' + nameOf(TIERS, s.shaderTier), (b) => { s.shaderTier = cycle(TIERS, s.shaderTier); b.textContent = 'Shaders: ' + nameOf(TIERS, s.shaderTier); apply(); });
    this._button(grid, 'Shader Look: ' + nameOf(LOOKS, s.shaderPreset), (b) => { s.shaderPreset = cycle(LOOKS, s.shaderPreset); b.textContent = 'Shader Look: ' + nameOf(LOOKS, s.shaderPreset); apply(); });
    this._button(grid, 'GUI Scale: ' + GS[s.guiScale], (b) => { s.guiScale = (s.guiScale + 1) % 5; b.textContent = 'GUI Scale: ' + GS[s.guiScale]; this.setScale(); g.saveSettings(); });
    this._button(grid, 'Fullscreen (F11)', () => g.toggleFullscreen());
    toggle(grid, 'Show FPS', 'showFps');

    this._button(m, 'Done', back, 'done-btn');
  }
  showAudioOptions(back) {
    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Music & Sounds');
    const grid = el('div', 'grid', m);
    const { volume, toggle } = this._optHelpers(g, s);
    this._slider(grid, 'Master Volume', 0, 1, 0.05, () => s.master, (v) => { s.master = v; g.applySettings(); g.saveSettings(); }, volume);
    this._slider(grid, 'Music', 0, 1, 0.05, () => s.music, (v) => { s.music = v; g.applySettings(); g.saveSettings(); }, volume);
    this._slider(grid, 'Sounds', 0, 1, 0.05, () => s.sfx, (v) => { s.sfx = v; g.applySettings(); g.saveSettings(); }, volume);
    toggle(grid, 'Sounds Overhaul', 'modSounds');
    this._button(m, 'Done', back, 'done-btn');
  }
  showControlsMenu(back) {
    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Controls');
    const grid = el('div', 'grid', m);
    const { pct, toggle, stepper } = this._optHelpers(g, s);

    this._slider(grid, 'Sensitivity', 0.1, 2, 0.05, () => s.sensitivity, (v) => { s.sensitivity = v; g.saveSettings(); }, pct);
    toggle(grid, 'Invert Mouse Y', 'invertY');
    toggle(grid, 'View Bobbing', 'bobbing');
    toggle(grid, 'Damage Tilt', 'hurtTilt');
    toggle(grid, 'Show Hand', 'showHand');
    stepper(grid, 'Crosshair', 'crosshair', [0, 1, 2, 3], (v) => CROSSHAIR_NAMES[v]);
    stepper(grid, 'Touch UI', 'touchControls', ['auto', 'on', 'off'], (v) => v[0].toUpperCase() + v.slice(1));
    toggle(grid, 'Button Hints', 'controllerHints');
    toggle(grid, 'Controller Rumble', 'controllerRumble');
    this._slider(grid, 'Cursor Speed', 250, 900, 30, () => s.controllerCursorSpeed, (v) => { s.controllerCursorSpeed = v; g.saveSettings(); }, (v) => `${v}px`);
    this._slider(grid, 'Trigger Deadzone', 0.05, 0.5, 0.05, () => s.triggerDeadzone, (v) => { s.triggerDeadzone = v; g.saveSettings(); }, pct);
    this._button(grid, 'Key Bindings...', () => this.showControls(() => this.showControlsMenu(back)));

    this._button(m, 'Done', back, 'done-btn');
  }
  showColorOptions(back) {
    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Color & Shader Options');
    const grid = el('div', 'grid', m);
    const { apply, pct, stepper } = this._optHelpers(g, s);

    const COLOR_PRESETS = [
      { id: 'default', label: 'Default', exp: 1.0, con: 1.0, sat: 1.0, warm: 0.0 },
      { id: 'vibrant', label: 'Vibrant', exp: 1.05, con: 1.10, sat: 1.25, warm: 0.04 },
      { id: 'sunset',  label: 'Warm Sunset', exp: 1.0, con: 1.12, sat: 1.15, warm: 0.14 },
      { id: 'crisp',   label: 'Cool Crisp', exp: 1.0, con: 1.08, sat: 1.05, warm: -0.10 },
      { id: 'cinema',  label: 'Moody Cinema', exp: 0.92, con: 1.22, sat: 0.95, warm: 0.06 },
    ];
    let presetIdx = COLOR_PRESETS.findIndex((p) =>
      Math.abs(p.exp - s.colorExposure) < 0.02 && Math.abs(p.con - s.colorContrast) < 0.02 &&
      Math.abs(p.sat - s.colorSaturation) < 0.02 && Math.abs(p.warm - s.colorWarmth) < 0.02);
    if (presetIdx < 0) presetIdx = 0;

    this._button(grid, 'Color Preset: ' + COLOR_PRESETS[presetIdx].label, (b) => {
      presetIdx = (presetIdx + 1) % COLOR_PRESETS.length;
      const p = COLOR_PRESETS[presetIdx];
      s.colorExposure = p.exp; s.colorContrast = p.con; s.colorSaturation = p.sat; s.colorWarmth = p.warm;
      apply();
      this.showColorOptions(back);
    });
    this._slider(grid, 'Exposure', 0.5, 1.8, 0.05, () => s.colorExposure, (v) => { s.colorExposure = v; apply(); }, pct);
    this._slider(grid, 'Contrast', 0.7, 1.5, 0.05, () => s.colorContrast, (v) => { s.colorContrast = v; apply(); }, pct);
    this._slider(grid, 'Saturation', 0, 1.8, 0.05, () => s.colorSaturation, (v) => { s.colorSaturation = v; apply(); }, pct);
    this._slider(grid, 'Warmth', -0.3, 0.3, 0.02, () => s.colorWarmth, (v) => { s.colorWarmth = v; apply(); }, (v) => (v === 0 ? 'Neutral' : (v > 0 ? '+' : '') + Math.round(v * 100) + '%'));
    this._slider(grid, 'Brightness', 0, 1, 0.05, () => s.gamma, (v) => { s.gamma = v; apply(); }, (v) => (v === 0 ? 'Moody' : v === 1 ? 'Bright' : '+' + Math.round(v * 100) + '%'));
    this._button(grid, 'Fog Distance: ' + (s.fogFar ? 'Far' : 'Normal'), (b) => { s.fogFar = !s.fogFar; b.textContent = 'Fog Distance: ' + (s.fogFar ? 'Far' : 'Normal'); apply(); });
    stepper(grid, 'Render Quality', 'rtTier', RT_TIERS, (v) => RT_LABELS[v] || 'Off');
    stepper(grid, 'Upscaler', 'upscaler', UPSCALER_MODES, (v) => (UPSCALER_BUDGETS[v] || UPSCALER_BUDGETS.off).label);
    this._button(grid, 'Reset Color', () => {
      s.colorExposure = 1; s.colorContrast = 1; s.colorSaturation = 1; s.colorWarmth = 0;
      apply();
      this.showColorOptions(back);
    });

    this._button(m, 'Done', back, 'done-btn');
  }
  showGameOptions(back) {
    this.screen = 'options';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Photo Mode & UI');
    const grid = el('div', 'grid', m);
    const { apply, toggle, stepper } = this._optHelpers(g, s);

    stepper(grid, 'Auto-save', 'autosave', AUTOSAVE_SECONDS, (v) => (v >= 60 ? v / 60 + ' min' : v + ' s'));
    toggle(grid, 'Show FPS', 'showFps');
    toggle(grid, 'Minimap', 'showMinimap');
    toggle(grid, 'Photo Mode', 'modPhotoMode');
    stepper(grid, 'Photo Scale', 'photoDefaultScale', PHOTO_SCALES, (v) => `${v}x`);
    stepper(grid, 'Photo Guide', 'photoGuide', PHOTO_GUIDES, (v) => v[0].toUpperCase() + v.slice(1));
    this._button(grid, 'Shader Packs...', () => this.showShaderPacks(() => this.showGameOptions(back)));
    this._button(grid, 'Resource Packs...', () => this.showResourcePacks(() => this.showGameOptions(back)));

    this._button(m, 'Done', back, 'done-btn');
  }

  showMods(back, query = '', cat = 'all', selId = null) {
    this.screen = 'mods';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, `Mods (${MODS.length} loaded)`);

    const top = el('div', 'row mod-topbar', m);
    const search = el('input', 'field txt mod-search', top);
    search.placeholder = 'Search mods...';
    search.value = query;
    const catRow = el('div', 'tabs mod-cats', m);
    for (const c of MOD_CATEGORIES) {
      const label = c[0].toUpperCase() + c.slice(1);
      const b = this._button(catRow, label, () => this.showMods(back, search.value, c, selId));
      if (c === cat) b.classList.add('tab-on');
    }

    const folderMods = [];
    if (g.modapi && g.modapi.mods) {
      for (const [id, fm] of g.modapi.mods) {
        folderMods.push({
          id: `ext:${id}`,
          extId: id,
          name: fm.manifest.name || id,
          version: fm.manifest.version || '?',
          author: fm.manifest.author || 'External',
          category: 'gameplay',
          badge: fm.status === 'error' ? 'Error' : 'JS Mod',
          description: fm.manifest.description || 'Sandboxed folder mod from mods/',
          required: false,
          isExt: true,
          ext: fm,
        });
      }
    }
    const baseFiltered = filterMods(query, cat);
    const list = [...baseFiltered, ...folderMods.filter((m) => !query || m.name.toLowerCase().includes(query.toLowerCase()))];
    const activeId = (selId && list.some((x) => x.id === selId)) ? selId : (list[0] ? list[0].id : null);
    const wrap = el('div', 'modmenu-wrap', m);
    const left = el('div', 'worldlist mod-list', wrap);
    const right = el('div', 'mod-detail', wrap);

    const renderListAndDetail = (q, currentSel) => {
      left.innerHTML = '';
      right.innerHTML = '';
      const filtered = [...filterMods(q, cat), ...folderMods.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()))];
      const picked = filtered.find((x) => x.id === currentSel) || filtered[0] || null;
      if (!filtered.length) {
        el('div', 'label txt', left, 'No matching mods');
      }
      for (const mod of filtered) {
        const enabled = mod.isExt ? mod.ext.enabled : isModEnabled(mod, s);
        const isErr = mod.isExt && mod.ext.status === 'error';
        const row = el('div', 'wrow mod-row' + (picked && mod.id === picked.id ? ' sel' : '') + (enabled ? '' : ' mod-off'), left);
        const head = el('div', 'mod-row-head', row);
        el('span', 'txt', head, mod.name);
        el('span', 'mod-badge txt' + (isErr ? ' err' : ''), head, mod.badge);
        el('div', 'label txt mod-sub', row, `v${mod.version} · ${isErr ? 'Error' : enabled ? 'Enabled' : 'Disabled'}`);
        row.addEventListener('click', () => renderListAndDetail(search.value, mod.id));
      }
      if (picked) {
        const enabled = picked.isExt ? picked.ext.enabled : isModEnabled(picked, s);
        el('div', 'heading txt', right, picked.name);
        el('div', 'label txt', right, `Version ${picked.version} · by ${picked.author}`);
        el('div', 'mod-desc txt', right, picked.description);
        if (picked.isExt && picked.ext.lastError) {
          el('div', 'mod-err txt', right, `Error: ${picked.ext.lastError}`);
        }
        el('div', 'label txt', right, `Status: ${picked.required ? 'Required (Always Active)' : (picked.isExt && picked.ext.status === 'error') ? 'Error (Disabled)' : enabled ? 'Enabled' : 'Disabled'}`);
        const acts = el('div', 'row mod-actions', right);
        if (picked.isExt) {
          this._button(acts, enabled ? 'Disable' : 'Enable', () => {
            picked.ext.enabled = !picked.ext.enabled;
            if (picked.ext.enabled && picked.ext.status === 'error') picked.ext.status = 'active';
            renderListAndDetail(search.value, picked.id);
          }, 'half');
          this._button(acts, 'Permissions...', () => this.showModPermissions(picked.ext, () => this.showMods(back, search.value, cat, picked.id)), 'half');
        } else if (!picked.required && picked.settingKey) {
          this._button(acts, enabled ? 'Disable Mod' : 'Enable Mod', () => {
            s[picked.settingKey] = !s[picked.settingKey];
            g.applySettings();
            g.saveSettings();
            renderListAndDetail(search.value, picked.id);
          }, 'half');
        }
        if (picked.configScreen === 'shaders') {
          this._button(acts, 'Shader Packs...', () => this.showShaderPacks(() => this.showMods(back, search.value, cat, picked.id)), 'half');
        } else if (picked.configScreen === 'packs') {
          this._button(acts, 'Resource Packs...', () => this.showResourcePacks(() => this.showMods(back, search.value, cat, picked.id)), 'half');
        } else if (picked.configScreen === 'video') {
          this._button(acts, 'Video Options...', () => this.showOptions(() => this.showMods(back, search.value, cat, picked.id), 'video'), 'half');
        }
      }
    };

    renderListAndDetail(query, activeId);
    search.addEventListener('input', () => renderListAndDetail(search.value, activeId));

    const modInput = el('input', 'hidden', m);
    modInput.type = 'file';
    modInput.setAttribute('webkitdirectory', '');
    modInput.multiple = true;
    modInput.addEventListener('change', async () => {
      if (!modInput.files || !modInput.files.length || !g.modapi) return;
      await g.modapi.loadFromFiles(Array.from(modInput.files));
      this.showMods(back, search.value, cat, activeId);
    });

    const bottom = el('div', 'row', m);
    this._button(bottom, 'Load Mods Folder...', () => modInput.click(), 'half');
    this._button(bottom, 'Reload Mods', async () => { if (g.modapi) await g.modapi.loadFromAppEndpoint('mods'); this.showMods(back, search.value, cat, activeId); }, 'half');
    this._button(bottom, 'Resource Packs...', () => this.showResourcePacks(() => this.showMods(back, search.value, cat, activeId)), 'half');
    this._button(bottom, 'Shader Packs...', () => this.showShaderPacks(() => this.showMods(back, search.value, cat, activeId)), 'half');
    this._button(el('div', 'col', m), 'Done', back);
  }

  showModPermissions(extMod, back) {
    this.screen = 'modperms';
    const m = this._menu(this.game.world && this.game.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, `Permissions: ${extMod.manifest.name}`);
    const list = el('div', 'worldlist pack-list', m);
    const declared = extMod.manifest.permissions || [];
    if (!declared.length) el('div', 'label txt', list, 'No special permissions requested.');
    for (const p of declared) {
      const has = extMod.approvedPerms.includes(p);
      const row = el('div', 'wrow pack-row' + (has ? ' sel' : ''), list);
      el('span', 'txt', row, p);
      this._button(row, has ? 'Approved' : 'Denied', () => {
        if (has) extMod.approvedPerms = extMod.approvedPerms.filter((x) => x !== p);
        else extMod.approvedPerms.push(p);
        this.showModPermissions(extMod, back);
      }, 'pack-toggle');
    }
    this._button(el('div', 'col', m), 'Back', back);
  }

  showResourcePacks(back) {
    this.screen = 'packs';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Resource Packs');
    const list = el('div', 'worldlist pack-list', m);

    for (const pack of RESOURCE_PACKS) {
      const active = pack.builtin ? true : !!s[pack.settingKey];
      const row = el('div', 'wrow pack-row' + (active ? ' sel' : ''), list);
      const info = el('div', 'pack-info', row);
      el('div', 'txt', info, `${pack.name} (v${pack.version})`);
      el('div', 'mod-desc txt', info, pack.description);
      if (pack.builtin) {
        el('span', 'mod-badge txt', row, 'Base');
      } else {
        this._button(row, active ? 'ON' : 'OFF', () => {
          s[pack.settingKey] = !s[pack.settingKey];
          g.applySettings();
          g.saveSettings();
          this.showResourcePacks(back);
        }, 'pack-toggle');
      }
    }
    if (g.customPackName) {
      const row = el('div', 'wrow pack-row sel', list);
      const info = el('div', 'pack-info', row);
      el('div', 'txt', info, `Custom Folder: ${g.customPackName}`);
      el('div', 'mod-desc txt', info, 'User-loaded local custom texture pack.');
      this._button(row, 'Unload', () => {
        g.applyResourcePacks(null, null);
        this.showResourcePacks(back);
      }, 'pack-toggle');
    }

    const fileInput = el('input', 'hidden', m);
    fileInput.type = 'file';
    fileInput.setAttribute('webkitdirectory', '');
    fileInput.multiple = true;
    fileInput.addEventListener('change', () => {
      if (!fileInput.files || !fileInput.files.length) return;
      const first = fileInput.files[0].webkitRelativePath || 'Custom Pack';
      const label = first.split('/')[0] || 'Custom Pack';
      g.applyResourcePacks(Array.from(fileInput.files), label);
      this.showResourcePacks(back);
    });

    const row = el('div', 'row', m);
    this._button(row, 'Load Pack Folder...', () => fileInput.click(), 'half');
    this._button(row, 'Done', back, 'half done-btn');
  }

  showShaderPacks(back) {
    this.screen = 'shaders';
    const g = this.game, s = g.settings;
    const m = this._menu(g.world && g.inWorld ? 'dim' : 'dirt');
    el('div', 'heading txt', m, 'Shaders');

    const split = el('div', 'shader-split', m);
    const list = el('div', 'worldlist shader-list', split);
    const activeId = activeShaderPackId(s);

    for (const pack of SHADER_PACKS) {
      const isOn = pack.id === activeId;
      const row = el('div', 'wrow shader-row' + (isOn ? ' sel' : ''), list);
      el('div', 'txt', row, pack.name);
      row.addEventListener('click', () => {
        applyShaderPack(s, pack.id);
        g.applySettings();
        g.saveSettings();
        this.showShaderPacks(back);
      });
    }

    const side = el('div', 'shader-side', split);
    const saveAndRedraw = () => { g.applySettings(); g.saveSettings(); this.showShaderPacks(back); };
    this._button(side, 'Quality: ' + (RT_LABELS[s.rtTier] || 'Off'), () => {
      s.rtTier = RT_TIERS[(RT_TIERS.indexOf(s.rtTier) + 1) % RT_TIERS.length];
      saveAndRedraw();
    });
    this._button(side, 'Upscaler: ' + (UPSCALER_BUDGETS[s.upscaler] || UPSCALER_BUDGETS.off).label.replace('CAS ', ''), () => {
      s.upscaler = UPSCALER_MODES[(UPSCALER_MODES.indexOf(s.upscaler) + 1) % UPSCALER_MODES.length];
      saveAndRedraw();
    });
    const EXPS = [0.75, 0.9, 1.0, 1.15, 1.3];
    this._button(side, `Exposure: ${Math.round(s.colorExposure * 100)}%`, () => {
      const i = EXPS.findIndex((v) => Math.abs(v - s.colorExposure) < 0.04);
      s.colorExposure = EXPS[(i + 1) % EXPS.length];
      saveAndRedraw();
    });
    const CONS = [0.85, 1.0, 1.15, 1.3];
    this._button(side, `Contrast: ${Math.round(s.colorContrast * 100)}%`, () => {
      const i = CONS.findIndex((v) => Math.abs(v - s.colorContrast) < 0.04);
      s.colorContrast = CONS[(i + 1) % CONS.length];
      saveAndRedraw();
    });
    const SATS = [0.8, 1.0, 1.2, 1.4];
    this._button(side, `Saturation: ${Math.round(s.colorSaturation * 100)}%`, () => {
      const i = SATS.findIndex((v) => Math.abs(v - s.colorSaturation) < 0.04);
      s.colorSaturation = SATS[(i + 1) % SATS.length];
      saveAndRedraw();
    });
    const WARMS = [-0.15, 0.0, 0.1, 0.2];
    this._button(side, 'Warmth: ' + (s.colorWarmth === 0 ? 'Neutral' : (s.colorWarmth > 0 ? '+' : '') + Math.round(s.colorWarmth * 100) + '%'), () => {
      const i = WARMS.findIndex((v) => Math.abs(v - s.colorWarmth) < 0.03);
      s.colorWarmth = WARMS[(i + 1) % WARMS.length];
      saveAndRedraw();
    });
    this._button(side, 'Reset Color', () => {
      s.colorExposure = 1; s.colorContrast = 1; s.colorSaturation = 1; s.colorWarmth = 0;
      saveAndRedraw();
    });

    const curPack = SHADER_PACKS.find((p) => p.id === activeId);
    el('div', 'shader-info txt', m, `WebGL2 · ${curPack ? curPack.name : 'OFF'} · ${curPack ? curPack.description : ''}`);

    const row = el('div', 'row', m);
    this._button(row, 'Done', back, 'half done-btn');
    this._button(row, 'Shader Options...', () => this.showColorOptions(() => this.showShaderPacks(back)), 'half');
  }
  async showWorlds() {
    this.screen = 'worlds';
    const g = this.game;
    const m = this._menu('dirt');
    el('div', 'heading txt', m, 'Select World');
    const list = el('div', 'worldlist', m);
    const worlds = (await g.save.listWorlds()).sort((a, b) => b.lastPlayed - a.lastPlayed);
    if (this.screen !== 'worlds') return;
    let sel = null;
    const row = el('div', 'row', m), row2 = el('div', 'row', m), row3 = el('div', 'row', m);
    const play = this._button(row, 'Play Selected World', () => sel && g.startWorld(sel), 'half disabled');
    this._button(row, 'Create New World', () => this.showCreate(worlds.length), 'half');
    const del = this._button(row2, 'Delete', async () => {
      if (!sel) return;
      if (!del._sure) { del._sure = true; del.textContent = 'Really delete?'; return; }
      await g.save.deleteWorld(sel.id);
      this.showWorlds();
    }, 'half disabled');
    const exp = this._button(row2, 'Export', async () => {
      if (!sel) return;
      const data = await g.save.exportWorld(sel.id);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(sel.name || 'world').replace(/[^a-z0-9_-]+/gi, '_')}.mosscraft.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'half disabled');
    this._button(row3, 'Import', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        try {
          const data = JSON.parse(await f.text());
          await g.save.importWorld(data);
          this.showWorlds();
        } catch (err) {
          console.warn('Import failed', err);
        }
      };
      inp.click();
    }, 'half');
    this._button(row3, 'Cancel', () => this.showTitle(), 'half');
    if (!worlds.length) el('div', 'empty txt', list, 'No worlds yet - create one!');
    for (const w of worlds) {
      const e = el('div', 'world txt', list);
      el('div', 'wname', e, w.name);
      el('div', 'wsub', e, `${new Date(w.lastPlayed).toLocaleString()}`);
      el('div', 'wsub', e, `${w.mode === 'creative' ? 'Creative' : 'Survival'} Mode, Seed: ${w.seed}`);
      e.addEventListener('click', () => {
        for (const c of list.children) c.classList.remove('sel');
        e.classList.add('sel');
        sel = w;
        play.classList.remove('disabled'); del.classList.remove('disabled'); exp.classList.remove('disabled');
        del._sure = false; del.textContent = 'Delete';
        g.audio.ui('click');
      });
      e.addEventListener('dblclick', () => g.startWorld(w));
    }
  }
  showCreate(n) {
    this.screen = 'create';
    const g = this.game;
    const m = this._menu('dirt');
    el('div', 'heading txt', m, 'Create New World');
    const col = el('div', 'col', m);
    el('div', 'label txt', col, 'World Name');
    const name = el('input', 'field txt', col);
    name.value = 'New World' + (n ? ' ' + (n + 1) : '');
    name.maxLength = 32;
    el('div', 'label txt', col, 'Seed for the World Generator');
    const seed = el('input', 'field txt', col);
    seed.placeholder = '';
    seed.maxLength = 32;
    el('div', 'hint txt', col, 'Leave blank for a random seed');
    let mode = 'survival';
    this._button(col, 'Game Mode: Survival', (b) => { mode = mode === 'survival' ? 'creative' : 'survival'; b.textContent = 'Game Mode: ' + (mode === 'survival' ? 'Survival' : 'Creative'); });

    const row = el('div', 'row', m);
    this._button(row, 'Create New World', () => {
      let sd = seed.value.trim();
      let sv;
      if (sd === '') sv = (Math.random() * 4294967296) | 0;
      else if (/^-?\d+$/.test(sd)) sv = parseInt(sd, 10) | 0;
      else { sv = 0; for (const ch of sd) sv = (Math.imul(sv, 31) + ch.charCodeAt(0)) | 0; }
      g.startWorld({ id: 'w' + Date.now().toString(36), name: name.value.trim() || 'New World', seed: sv, mode, created: Date.now(), lastPlayed: Date.now(), fresh: true });
    }, 'half');
    this._button(row, 'Cancel', () => this.showWorlds(), 'half');
    for (const f of [name, seed]) f.addEventListener('keydown', (e) => e.stopPropagation());
    setTimeout(() => name.select(), 0);
  }
  showLoading(text) {
    this.screen = 'loading';
    const m = this._menu('dirt');
    el('div', 'heading txt mid', m, text);
    this.loadSub = el('div', 'label txt', m, 'Building terrain');
    const bar = el('div', 'progress', m);
    this.loadBar = el('div', '', bar);
  }
  setProgress(f) {
    if (this.loadBar) this.loadBar.style.width = Math.round(f * 100) + '%';
  }
  showPause() {
    this.screen = 'pause';
    const g = this.game;
    const m = this._menu('dim');
    el('div', 'heading txt', m, 'Game Menu');
    const col = el('div', 'col', m);
    this._button(col, 'Back to Game', () => this.close());
    if (g.settings.modPhotoMode !== false) {
      const pmKb = formatKeyCode((g.settings.keybinds && g.settings.keybinds.photomode) || KEYBIND_DEFAULTS.photomode);
      this._button(col, `Photo Mode (${pmKb})`, () => {
        this._clear();
        this.screen = null;
        g.photoMode.enter();
      });
    }
    this._button(col, 'Bestiary & Journal (J)', () => this.showJournal());
    this._button(col, `Mods (${MODS.length})...`, () => this.showMods(() => this.showPause()));
    this._button(col, 'Options...', () => this.showOptions(() => this.showPause()));
    this._button(col, 'Save and Quit to Title', () => g.quitToTitle());
  }
  showJournal(tab = 'biomes', selIdx = 0) {
    const g = this.game, j = g.journal;
    if (!j) return;
    g.releasePointer();
    this.screen = 'journal';
    this._journalTab = tab;
    const m = this._menu('dim');
    const sum = j.summary();
    const season = g.world && g.world.getSeason ? g.world.getSeason() : null;

    const cover = el('div', 'book-cover' + (g.settings.modBetterBooks ? ' book-3d' : ''), m);
    const tabs = el('div', 'book-tabs', cover);
    for (const [k, label] of [
      ['biomes', `Biomes (${sum.biomes})`],
      ['mobs', `Bestiary (${sum.mobs})`],
      ['structures', `Structures (${sum.structures})`],
      ['recipes', `Recipes (${sum.recipes})`],
    ]) {
      const b = el('button', 'book-tab txt' + (k === tab ? ' active' : ''), tabs, label);
      b.addEventListener('click', () => {
        if (k !== tab) { g.audio.ui('ui_page'); this.showJournal(k, 0); }
      });
    }

    const spread = el('div', 'book-spread', cover);
    const left = el('div', 'book-page left', spread);
    const right = el('div', 'book-page right', spread);

    // Build items for active tab
    const entries = [];
    if (tab === 'biomes') {
      const SWATCH = { 0: '#2e5ea8', 1: '#62a842', 2: '#d8c47a', 3: '#7a7e84', 4: '#488832', 5: '#3d663c', 6: '#4e6830', 7: '#3a7cc4', 8: '#e2d49a', 9: '#eef4fa', 10: '#cddae4', 11: '#72b44a' };
      for (const b of BIOME_INFO) {
        const got = j.state.biomes.includes(b.id);
        entries.push({
          title: got ? b.name : '???',
          locked: !got,
          swatch: got ? (SWATCH[b.id] || '#668844') : '#777',
          badge: got ? 'Explored' : 'Undiscovered',
          stats: got ? 'Climate Recorded' : 'Visit this biome to unlock',
          body: got ? b.desc : 'Travel across the world to chart this biome in your codex.',
        });
      }
    } else if (tab === 'mobs') {
      const MOB_SWATCH = { pig: '#f0a5a5', cow: '#5a4434', sheep: '#e8e8e8', chicken: '#f5f5f5', zombie: '#4f8848', husk: '#9b8d63', skeleton: '#cccccc', stray: '#7a8a94', creeper: '#46a83a', spider: '#362e34', slime: '#58b846' };
      for (const type of Object.keys(MOBS)) {
        const def = MOBS[type];
        const rec = j.state.mobs[type];
        const name = type[0].toUpperCase() + type.slice(1);
        entries.push({
          title: rec ? name : `${name} (?)`,
          locked: !rec,
          swatch: rec ? (MOB_SWATCH[type] || '#666') : '#555',
          badge: rec ? `Defeated: ${rec.killed}` : 'Unseen',
          stats: rec ? `HP: ${def.hp} | ATK: ${def.dmg || 0} | Seen: ${rec.seen}` : 'HP: ?? | ATK: ??',
          body: rec ? (MOB_TIPS[type] || 'Creature recorded in bestiary.') : 'Encounter or defeat this creature in the wild to study its weaknesses.',
        });
      }
    } else if (tab === 'structures') {
      for (const s of STRUCTURE_INFO) {
        const got = j.state.structures.includes(s.id);
        entries.push({
          title: got ? s.name : '???',
          locked: !got,
          swatch: got ? '#8c9470' : '#666',
          badge: got ? 'Discovered' : 'Uncharted',
          stats: got ? 'World Landmark' : 'Explore biomes to locate',
          body: got ? s.desc : 'Search deserts, plains, forests, and mountain peaks to uncover this landmark.',
        });
      }
    } else {
      for (const id of j.state.recipes) {
        const info = getItemKnowledge(id);
        const lines = [];
        if (info && info.stats.length) lines.push(info.stats.join(' · '));
        if (info && info.sources.length) lines.push(info.sources[0]);
        if (info && info.uses.length) lines.push(`Used in: ${info.uses.slice(0, 4).join(', ')}${info.uses.length > 4 ? ` (+${info.uses.length - 4})` : ''}`);
        entries.push({
          title: itemName(id),
          locked: false,
          iconId: id,
          badge: info ? info.category : 'Crafted',
          stats: info ? info.key : 'Unlocked in Crafting Codex',
          body: lines.length ? lines.join('\n') : `You have crafted ${itemName(id)}. Use the Recipe Book (B) at a Crafting Table to autofill its ingredients.`,
        });
      }
      if (!entries.length) {
        entries.push({
          title: 'No Recipes Yet',
          locked: true,
          badge: 'Empty',
          stats: '0 Crafted',
          body: 'Craft items at a Crafting Table or inventory grid to record them into your Codex.',
        });
      }
    }

    let curIdx = Math.max(0, Math.min(entries.length - 1, selIdx));
    this._journalCount = entries.length;
    this._journalIdx = curIdx;

    const leftHead = el('div', 'book-page-head txt', left);
    const leftPageNum = el('span', '', leftHead, `Page ${curIdx + 1} of ${entries.length}`);
    el('span', '', leftHead, season ? season.name : 'Codex');
    el('div', 'book-title txt', left, 'MossCraft Codex');
    const entriesEl = el('div', 'book-entries', left);

    const prevBtn = el('button', 'book-arrow prev txt', left, '◄');
    const selectEntry = (idx) => {
      curIdx = Math.max(0, Math.min(entries.length - 1, idx));
      this._journalIdx = curIdx;
      leftPageNum.textContent = `Page ${curIdx + 1} of ${entries.length}`;
      prevBtn.disabled = curIdx <= 0;
      nextBtn.disabled = curIdx >= entries.length - 1;
      for (let k = 0; k < entriesEl.children.length; k++) {
        entriesEl.children[k].classList.toggle('sel', k === curIdx);
      }
      if (entriesEl.children[curIdx]) entriesEl.children[curIdx].scrollIntoView({ block: 'nearest' });
      renderRight(entries[curIdx]);
    };

    const nextBtn = el('button', 'book-arrow next txt', right, '►');
    prevBtn.addEventListener('click', () => { g.audio.ui('ui_page'); selectEntry(curIdx - 1); });
    nextBtn.addEventListener('click', () => { g.audio.ui('ui_page'); selectEntry(curIdx + 1); });
    this._journalFlip = (delta) => selectEntry(curIdx + delta);

    const renderRight = (ent) => {
      right.innerHTML = '';
      const rHead = el('div', 'book-page-head txt', right);
      el('span', '', rHead, season ? `Day ${season.day}` : 'Entry');
      const xBtn = el('button', 'book-x txt', rHead, 'x');
      xBtn.title = 'Close (J / Esc)';
      xBtn.addEventListener('click', () => this.close());
      el('div', 'book-title txt', right, ent.title);
      el('div', 'book-badge txt' + (ent.locked ? ' locked' : ''), right, ent.badge);
      if (ent.iconId) {
        const ic = el('div', 'book-detail-icon', right);
        ic.style.backgroundImage = `url(${this.icons.url(ent.iconId)})`;
      } else if (ent.swatch) {
        const sw = el('div', 'book-swatch', right);
        sw.style.background = ent.swatch;
      }
      el('div', 'book-stats txt', right, ent.stats);
      el('div', 'book-body txt', right, ent.body);
      right.appendChild(nextBtn);
      right.classList.remove('flip-anim');
      void right.offsetWidth;
      right.classList.add('flip-anim');
    };

    entries.forEach((ent, i) => {
      const row = el('div', 'book-entry txt' + (ent.locked ? ' locked' : '') + (i === curIdx ? ' sel' : ''), entriesEl, `${i + 1}. ${ent.title}`);
      row.addEventListener('click', () => {
        g.audio.ui('click');
        selectEntry(i);
      });
    });

    selectEntry(curIdx);
    this._button(cover, 'Close Book (J)', () => this.close(), 'half');
  }
  showDeath(msg) {
    this.screen = 'death';
    this.game.releasePointer();
    const m = this._menu('death');
    el('div', 'heading big txt', m, 'You died!');
    el('div', 'label txt', m, msg);
    el('div', 'label txt', m, `Score: ${this.game.player.xpTotal}`).style.color = '#ffff55';
    const col = el('div', 'col', m);
    this._button(col, 'Respawn', () => { this.game.player.respawn(); this.close(); });
    this._button(col, 'Title Screen', () => { this.game.player.respawn(); this.game.quitToTitle(); });
  }
  // close whatever is open and return to the game
  close() {
    if (!this.screen) return;
    const g = this.game;
    const hadContainer = this.slots.length > 0;
    const wasChest = this.screen === 'chest';
    if (hadContainer) this._closeContainer();
    if (hadContainer && !wasChest) g.audio.ui('ui_close');
    this._clear();
    this.screen = null;
    this.cursorEl.style.display = 'none';
    if (g.inWorld) g.lockPointer();
    this.dirty = true;
  }

  // ---- containers ----------------------------------------------------------------------
  openContainer(kind, be = null) {
    const g = this.game, p = g.player, inv = p.inv;
    if (kind === 'inventory' && p.creative) kind = 'creative';
    if (kind !== 'chest' && kind !== 'furnace') g.audio.ui('ui_open');
    this._clear();
    this.screen = kind;
    this.be = be;
    this.screens.className = 'active dim';
    g.releasePointer();
    const H = kind === 'creative' ? 224 : kind === 'chest' ? 168 : 166;
    const panel = (this.panel = el('div', 'panel', this.screens));
    panel.style.width = 'calc(176px * var(--gs))';
    panel.style.height = `calc(${H}px * var(--gs))`;
    const label = (t, x, y) => { const l = el('div', 'ptitle txt', panel, t); l.style.left = `calc(${x}px * var(--gs))`; l.style.top = `calc(${y}px * var(--gs))`; return l; };
    const add = (arr, idx, x, y, type) => {
      const e = this._slotEl(panel);
      e.style.left = `calc(${x - 1}px * var(--gs))`;
      e.style.top = `calc(${y - 1}px * var(--gs))`;
      const s = { arr, idx, type, el: e };
      e._slot = s;
      this.slots.push(s);
      return s;
    };
    const invY = H - 82;
    this.craftW = 0;
    if (kind === 'inventory') {
      this.craftW = 2; this.craft = new Array(4).fill(null);
      for (let i = 0; i < 4; i++) add(inv.armor, i, 8, 8 + i * 18, 'armor');
      const pv = (this._previewCanvas = el('canvas', 'preview px', panel));
      this._drawPreview(pv);
      add(inv.offhand, 0, 77, 62, 'offhand');
      label('Crafting', 88, 16);
      for (let i = 0; i < 4; i++) add(this.craft, i, 88 + (i % 2) * 18, 26 + ((i / 2) | 0) * 18, 'craft');
      el('div', 'arrow', panel).style.cssText = 'left:calc(125px * var(--gs));top:calc(37px * var(--gs))';
      add(this.result, 0, 144, 36, 'result');
    } else if (kind === 'crafting') {
      this.craftW = 3; this.craft = new Array(9).fill(null);
      label('Crafting', 28, 6);
      for (let i = 0; i < 9; i++) add(this.craft, i, 30 + (i % 3) * 18, 17 + ((i / 3) | 0) * 18, 'craft');
      el('div', 'arrow', panel).style.cssText = 'left:calc(90px * var(--gs));top:calc(35px * var(--gs))';
      add(this.result, 0, 124, 35, 'result');
    } else if (kind === 'furnace') {
      label('Furnace', 70, 6);
      add(be.items, 0, 56, 17, 'smelt');
      add(be.items, 1, 56, 53, 'fuel');
      add(be.items, 2, 116, 35, 'output');
      this.flame = el('div', 'flame', panel);
      this.flameIn = el('div', '', this.flame);
      this.prog = el('div', 'arrow', panel);
      this.prog.style.cssText = 'left:calc(79px * var(--gs));top:calc(35px * var(--gs))';
      this.progIn = el('div', 'arrowfill', this.prog);
    } else if (kind === 'chest') {
      label('Chest', 8, 6);
      for (let i = 0; i < 27; i++) add(be.items, i, 8 + (i % 9) * 18, 18 + ((i / 9) | 0) * 18, 'chest');
    } else if (kind === 'creative') {
      label('Creative', 8, 6);
      this.creativeScroll = 0;
      this.creativeList = CREATIVE;
      const search = el('input', 'csearch txt', panel);
      search.id = 'creative-search';
      search.type = 'text'; search.placeholder = 'Search...'; search.maxLength = 24; search.spellcheck = false; search.autocomplete = 'off';
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        this.creativeList = q ? CREATIVE.filter((id) => itemName(id).toLowerCase().includes(q)) : CREATIVE;
        this.creativeScroll = 0;
        this._renderContainer();
      });
      search.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { search.blur(); this.close(); } else if (e.key === 'Enter') search.blur();
      });
      search.addEventListener('mousedown', (e) => e.stopPropagation());
      for (let i = 0; i < 45; i++) add(null, i, 8 + (i % 9) * 18, 18 + ((i / 9) | 0) * 18, 'creative');
      const pv = (this._previewCanvas = el('canvas', 'preview px', panel));
      pv.style.cssText = 'left:calc(64px * var(--gs));top:calc(108px * var(--gs));width:calc(48px * var(--gs));height:calc(32px * var(--gs));padding:0';
      this._drawPreview(pv);
      add(inv.offhand, 0, 124, 114, 'offhand');
      const tr = add([null], 0, 152, 114, 'trash');
      tr.el.classList.add('trash');
      label('Scroll for more', 8, 118).style.color = '#707070';
      panel.addEventListener('wheel', (e) => {
        const rows = Math.ceil(this.creativeList.length / 9);
        this.creativeScroll = Math.max(0, Math.min(Math.max(0, rows - 5), this.creativeScroll + Math.sign(e.deltaY)));
        this._renderContainer();
        e.preventDefault();
      }, { passive: false });
    }
    if (kind !== 'creative' && kind !== 'inventory') label('Inventory', 8, invY - 11);
    for (let i = 0; i < 27; i++) add(inv.slots, 9 + i, 8 + (i % 9) * 18, invY + ((i / 9) | 0) * 18, 'inv');
    for (let i = 0; i < 9; i++) add(inv.slots, i, 8 + i * 18, invY + 58, 'inv');
    this.result[0] = null;
    this._recipeBook = null;
    if (kind === 'inventory' || kind === 'crafting') this._buildRecipeBook(panel);
    this._renderContainer();
  }
  toggleRecipeBook(force) {
    if (!this._recipeBook) return;
    const show = force !== undefined ? force : this._recipeBook.classList.contains('hidden');
    this._recipeBook.classList.toggle('hidden', !show);
  }
  _buildRecipeBook(panel) {
    const book = (this._recipeBook = el('div', 'recipe-book', panel));
    el('div', 'ptitle txt', book, 'Recipes').style.position = 'static';
    const search = el('input', 'recipe-search txt', book);
    search.type = 'text'; search.placeholder = 'Filter...'; search.spellcheck = false;
    search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.close(); });
    search.addEventListener('mousedown', (e) => e.stopPropagation());
    const list = el('div', 'recipe-list', book);
    const preview = el('div', 'recipe-preview', book);
    const pTitle = el('div', 'rname txt', preview, '');
    const pGrid = el('div', 'recipe-pgrid', preview);
    const pCells = el('div', 'recipe-cells', pGrid);
    const pOut = el('div', 'recipe-cell', pGrid);
    const pFill = el('div', 'recipe-fill-btn txt', preview, 'Fill Grid');
    let selectedEnt = null;

    const showPreview = (ent) => {
      selectedEnt = ent;
      preview.classList.add('show');
      pTitle.textContent = itemName(ent.id) + (ent.count > 1 ? ` x${ent.count}` : '');
      pOut.style.backgroundImage = `url(${this.icons.url(ent.id)})`;
      pCells.innerHTML = '';
      if (ent.kind === 'smelt') {
        pCells.style.gridTemplateColumns = 'repeat(1, calc(14px * var(--gs)))';
        const c = el('div', 'recipe-cell', pCells);
        c.style.backgroundImage = `url(${this.icons.url(ent.inId)})`;
        pFill.style.display = 'none';
        return;
      }
      pFill.style.display = 'block';
      pCells.style.gridTemplateColumns = `repeat(${this.craftW}, calc(14px * var(--gs)))`;
      const r = ent.r;
      const slots = new Array(this.craftW * this.craftW).fill(0);
      if (r.shapeless) {
        for (let i = 0; i < r.shapeless.length; i++) slots[i] = Array.isArray(r.shapeless[i]) ? r.shapeless[i][0] : r.shapeless[i];
      } else {
        for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
          const ing = r.grid[y * r.w + x];
          slots[y * this.craftW + x] = Array.isArray(ing) ? ing[0] : ing;
        }
      }
      for (const ingId of slots) {
        const c = el('div', 'recipe-cell', pCells);
        if (ingId) c.style.backgroundImage = `url(${this.icons.url(ingId)})`;
      }
    };

    pFill.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (selectedEnt && selectedEnt.kind === 'craft') {
        const ok = this._autofillRecipe(selectedEnt.r);
        pFill.textContent = ok ? 'Fill Grid' : 'Missing Items';
        if (!ok) setTimeout(() => { if (pFill) pFill.textContent = 'Fill Grid'; }, 1200);
      }
    });

    const entries = [];
    for (const r of recipes) {
      if (r.shapeless) entries.push({ id: r.out, count: r.count, kind: 'craft', r });
      else if (r.w <= this.craftW && r.h <= this.craftW) entries.push({ id: r.out, count: r.count, kind: 'craft', r });
    }
    for (const [inId, outId] of SMELT.entries()) {
      entries.push({ id: outId, count: 1, kind: 'smelt', inId });
    }
    const renderList = () => {
      const q = search.value.trim().toLowerCase();
      list.innerHTML = '';
      for (const ent of entries) {
        const nm = itemName(ent.id);
        if (q && !nm.toLowerCase().includes(q)) continue;
        const row = el('div', 'recipe-row', list);
        const ic = el('div', 'ricon', row);
        ic.style.backgroundImage = `url(${this.icons.url(ent.id)})`;
        el('div', 'rname txt', row, (ent.kind === 'smelt' ? 'Smelt: ' : '') + nm + (ent.count > 1 ? ` x${ent.count}` : ''));
        row.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          for (const ch of list.children) ch.classList.remove('sel');
          row.classList.add('sel');
          showPreview(ent);
          if (ent.kind === 'craft') this._autofillRecipe(ent.r);
        });
      }
    };
    search.addEventListener('input', renderList);
    renderList();
  }
  _autofillRecipe(r) {
    const p = this.game.player, inv = p.inv;
    this.craftGhost = null;

    const slots = new Array(this.craftW * this.craftW).fill(0);
    const needed = [];
    if (r.shapeless) {
      for (let i = 0; i < r.shapeless.length; i++) {
        const ing = Array.isArray(r.shapeless[i]) ? r.shapeless[i][0] : r.shapeless[i];
        slots[i] = ing;
        if (ing) needed.push({ slot: i, ing: r.shapeless[i] });
      }
    } else {
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        const raw = r.grid[y * r.w + x];
        const ing = Array.isArray(raw) ? raw[0] : raw;
        const idx = y * this.craftW + x;
        slots[idx] = ing;
        if (ing) needed.push({ slot: idx, ing: raw });
      }
    }

    if (p.creative) {
      for (let i = 0; i < this.craft.length; i++) this.craft[i] = null;
      for (const req of needed) {
        const id = Array.isArray(req.ing) ? req.ing[0] : req.ing;
        this.craft[req.slot] = { id, count: 1, dmg: 0 };
      }
      this._updateResult();
      this._renderContainer();
      this.dirty = true;
      return true;
    }

    // Check availability in inventory
    const invCounts = new Map();
    for (const st of inv.slots) if (st) invCounts.set(st.id, (invCounts.get(st.id) || 0) + st.count);
    for (const st of this.craft) if (st) invCounts.set(st.id, (invCounts.get(st.id) || 0) + st.count);

    let canFill = true;
    const tempCounts = new Map(invCounts);
    for (const req of needed) {
      let matched = false;
      const valid = Array.isArray(req.ing) ? req.ing : [req.ing];
      for (const id of valid) {
        if ((tempCounts.get(id) || 0) >= 1) {
          tempCounts.set(id, tempCounts.get(id) - 1);
          matched = true;
          break;
        }
      }
      if (!matched) { canFill = false; break; }
    }

    if (!canFill) {
      this.craftGhost = slots;
      this._renderContainer();
      return false;
    }

    for (let i = 0; i < this.craft.length; i++) {
      if (this.craft[i]) {
        const left = inv.add(this.craft[i]);
        if (left > 0) this.game.dropItem(p.x, p.y + 1, p.z, this.craft[i].id, left);
        this.craft[i] = null;
      }
    }

    for (const req of needed) {
      const valid = Array.isArray(req.ing) ? req.ing : [req.ing];
      for (let i = 0; i < inv.slots.length; i++) {
        const st = inv.slots[i];
        if (st && valid.includes(st.id)) {
          const id = st.id;
          if (--st.count <= 0) inv.slots[i] = null;
          this.craft[req.slot] = { id, count: 1, dmg: 0 };
          break;
        }
      }
    }

    this._updateResult();
    this._renderContainer();
    this.dirty = true;
    return true;
  }
  _drawPreview(c) {
    const W = 48, H = 72;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);

    const inv = this.game.player && this.game.player.inv;
    const armMat = (slot) => {
      const st = inv && inv.armor[slot];
      return st && items[st.id] && items[st.id].mat;
    };
    const ARMOR_COLS = {
      leather: { main: '#78462a', dark: '#5a341e', light: '#965a38' },
      iron: { main: '#d8dcde', dark: '#abb0b5', light: '#f0f4f6' },
      golden: { main: '#edd13b', dark: '#bda320', light: '#fae66e' },
      diamond: { main: '#3be3d4', dark: '#22a89c', light: '#6bf5e9' },
    };

    const rect = c.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const dx = this.mouse.x - cx, dy = this.mouse.y - cy;
    const lookYaw = Math.max(-0.7, Math.min(0.7, dx / 180));
    const lookPitch = Math.max(-0.4, Math.min(0.4, dy / 180));
    const bodyYaw = lookYaw * 0.35 + 0.25;
    const headYaw = lookYaw * 0.75 - bodyYaw;
    const headPitch = lookPitch;
    const breath = Math.sin(performance.now() * 0.0035) * 0.8;

    const cosB = Math.cos(bodyYaw), sinB = Math.sin(bodyYaw);
    const cosH = Math.cos(headYaw), sinH = Math.sin(headYaw);
    const cosP = Math.cos(headPitch), sinP = Math.sin(headPitch);

    const faces = [];
    const addBox = (x, y, z, w, h, d, colors, isHead = false, inflate = 0) => {
      const rx = x - inflate, ry = y, rz = z - inflate;
      const rw = w + inflate * 2, rh = h + inflate * 2, rd = d + inflate * 2;
      const localVerts = [
        [rx, ry, rz], [rx + rw, ry, rz], [rx + rw, ry + rh, rz], [rx, ry + rh, rz],
        [rx, ry, rz + rd], [rx + rw, ry, rz + rd], [rx + rw, ry + rh, rz + rd], [rx, ry + rh, rz + rd],
      ];
      const pVerts = localVerts.map(([vx, vy, vz]) => {
        let tx = vx, ty = vy, tz = vz;
        if (isHead) {
          ty -= 24;
          const pz = tz * cosP - ty * sinP;
          ty = tz * sinP + ty * cosP;
          const px = tx * cosH - pz * sinH;
          tz = tx * sinH + pz * cosH;
          tx = px;
          ty += 24 + breath;
        } else {
          ty += (y >= 12 ? breath * 0.5 : 0);
        }
        const bx = tx * cosB - tz * sinB;
        const bz = tx * sinB + tz * cosB;
        const scale = 1.75;
        const sx = W / 2 + bx * scale;
        const sy = H - 8 - ty * scale + bz * scale * 0.2;
        return { x: sx, y: sy, z: bz };
      });

      const faceDefs = [
        [0, 1, 2, 3, colors.front || colors.main, 0.95],
        [5, 4, 7, 6, colors.back || colors.dark, 0.75],
        [4, 0, 3, 7, colors.left || colors.dark, 0.70],
        [1, 5, 6, 2, colors.right || colors.main, 0.85],
        [3, 2, 6, 7, colors.top || colors.light, 1.10],
        [4, 5, 1, 0, colors.bottom || colors.dark, 0.60],
      ];

      for (const [v0, v1, v2, v3, col, shade] of faceDefs) {
        if (!col) continue;
        const p0 = pVerts[v0], p1 = pVerts[v1], p2 = pVerts[v2], p3 = pVerts[v3];
        const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
        if (cross >= 0) {
          const avgZ = (p0.z + p1.z + p2.z + p3.z) / 4;
          faces.push({ pts: [p0, p1, p2, p3], col, shade, z: avgZ });
        }
      }
    };

    const P = {
      skin: { main: '#c8946c', dark: '#a3724e', light: '#dca67d' },
      hair: { main: '#442e18', dark: '#302010', light: '#563c22' },
      shirt: { main: '#1fa8b8', dark: '#157580', light: '#35c4d5' },
      pants: { main: '#383896', dark: '#282870', light: '#4d4db8' },
      shoes: { main: '#555555', dark: '#3c3c3c', light: '#707070' },
    };

    addBox(-4, 0, -2, 4, 12, 4, P.pants);
    addBox(-4, 0, -2, 4, 3, 4, P.shoes);
    addBox(0, 0, -2, 4, 12, 4, P.pants);
    addBox(0, 0, -2, 4, 3, 4, P.shoes);

    addBox(-4, 12, -2, 8, 12, 4, P.shirt);

    addBox(-8, 12, -2, 4, 12, 4, P.shirt);
    addBox(-8, 12, -2, 4, 8, 4, P.skin);
    addBox(4, 12, -2, 4, 12, 4, P.shirt);
    addBox(4, 12, -2, 4, 8, 4, P.skin);

    addBox(-4, 24, -4, 8, 8, 8, P.skin, true);
    addBox(-4.1, 28, -4.1, 8.2, 4.2, 8.2, P.hair, true);

    const helm = armMat(0), chest = armMat(1), legs = armMat(2), boots = armMat(3);
    if (boots && ARMOR_COLS[boots]) {
      addBox(-4.2, -0.2, -2.2, 4.4, 4.4, 4.4, ARMOR_COLS[boots]);
      addBox(-0.2, -0.2, -2.2, 4.4, 4.4, 4.4, ARMOR_COLS[boots]);
    }
    if (legs && ARMOR_COLS[legs]) {
      addBox(-4.15, 3.8, -2.15, 4.3, 8.4, 4.3, ARMOR_COLS[legs]);
      addBox(-0.15, 3.8, -2.15, 4.3, 8.4, 4.3, ARMOR_COLS[legs]);
    }
    if (chest && ARMOR_COLS[chest]) {
      addBox(-4.3, 11.7, -2.3, 8.6, 12.6, 4.6, ARMOR_COLS[chest]);
      addBox(-8.3, 17.7, -2.3, 4.6, 6.6, 4.6, ARMOR_COLS[chest]);
      addBox(3.7, 17.7, -2.3, 4.6, 6.6, 4.6, ARMOR_COLS[chest]);
    }
    if (helm && ARMOR_COLS[helm]) {
      addBox(-4.3, 24, -4.3, 8.6, 8.6, 8.6, ARMOR_COLS[helm], true);
    }

    faces.sort((a, b) => a.z - b.z);

    for (const f of faces) {
      g.beginPath();
      g.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < f.pts.length; i++) g.lineTo(f.pts[i].x, f.pts[i].y);
      g.closePath();
      g.fillStyle = f.col;
      g.fill();
      if (f.shade !== 1.0) {
        g.fillStyle = f.shade > 1.0 ? `rgba(255,255,255,${(f.shade - 1) * 0.35})` : `rgba(0,0,0,${(1 - f.shade) * 0.4})`;
        g.fill();
      }
    }

    if (Math.abs(bodyYaw + headYaw) < 1.2) {
      const ex = W / 2 + Math.sin(bodyYaw + headYaw) * 12;
      const ey = H - 8 - (27 + breath) * 1.75 + Math.sin(headPitch) * 4;
      g.fillStyle = '#ffffff';
      g.fillRect(ex - 5, ey, 3, 2);
      g.fillRect(ex + 2, ey, 3, 2);
      g.fillStyle = '#4f3299';
      const eyeOff = Math.max(-1, Math.min(1, Math.round(lookYaw * 1.5)));
      g.fillRect(ex - 4 + eyeOff, ey, 2, 2);
      g.fillRect(ex + 3 + eyeOff, ey, 2, 2);
    }
  }
  _stackAt(s) {
    if (s.type === 'creative') {
      const id = this.creativeList[this.creativeScroll * 9 + s.idx];
      return id !== undefined ? { id, count: 1, dmg: 0 } : null;
    }
    return s.arr[s.idx];
  }
  _renderContainer() {
    for (const s of this.slots) {
      if (s.type === 'craft' && !this.craft[s.idx] && this.craftGhost && this.craftGhost[s.idx]) {
        const gid = this.craftGhost[s.idx];
        s.el._icon.style.backgroundImage = `url(${this.icons.url(gid)})`;
        s.el._icon.style.opacity = '0.38';
        s.el._count.textContent = '';
        s.el.classList.add('ghost');
      } else {
        if (s.type === 'craft') {
          s.el._icon.style.opacity = '';
          s.el.classList.remove('ghost');
        }
        this._renderSlot(s.el, this._stackAt(s));
      }
    }
    if (this.screen === 'furnace' && this.be) {
      const be = this.be;
      this.flameIn.style.height = be.burn > 0 ? Math.round((be.burn / Math.max(1, be.burnMax)) * 100) + '%' : '0%';
      this.progIn.style.width = Math.round((be.cook / 200) * 100) + '%';
    }
    this._renderCursor();
    this._tooltip();
  }
  _renderCursor() {
    const c = this.cursorEl;
    if (!this.cursor) { c.style.display = 'none'; return; }
    c.style.display = 'block';
    if (!c._icon) { c._icon = el('div', 'icon', c); c._dur = el('div', 'dur', c); c._durIn = el('div', '', c._dur); c._count = el('div', 'count txt', c); }
    c._id = -1;
    this._renderSlot(c, this.cursor);
    c.style.left = this.mouse.x + 'px';
    c.style.top = this.mouse.y + 'px';
  }
  _tooltip() {
    const t = this.tooltip, s = this.hover;
    const st = s && !this.cursor && !this.drag ? this._stackAt(s) : null;
    if (!st) { t.style.display = 'none'; return; }
    const info = getItemKnowledge(st.id, st.dmg);
    if (!info) { t.style.display = 'none'; return; }
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let html = `<div class="tip-head">${esc(info.name)} <span class="tip-id">${esc(info.key)}</span></div>`;
    html += `<div class="tip-cat">${esc(info.category)}</div>`;
    for (const line of info.stats) html += `<div class="sub">${esc(line)}</div>`;
    if (info.sources.length) {
      html += `<div class="tip-src">${esc(info.sources[0])}${info.sources.length > 1 ? ` (+${info.sources.length - 1} more)` : ''}</div>`;
    }
    if (info.uses.length) {
      const shown = info.uses.slice(0, 3).join(', ');
      html += `<div class="tip-use">Used in: ${esc(shown)}${info.uses.length > 3 ? ` (+${info.uses.length - 3})` : ''}</div>`;
    }
    t.innerHTML = html;
    t.style.display = 'block';
    const pad = 12 * this.gs / 2;
    let x = this.mouse.x + pad, y = this.mouse.y - pad;
    const rect = t.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 8) x = Math.max(8, this.mouse.x - rect.width - pad);
    if (y + rect.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - rect.height - 8);
    if (y < 8) y = 8;
    t.style.left = x + 'px';
    t.style.top = y + 'px';
  }
  _updateResult() {
    if (!this.craftW) return;
    const r = matchRecipe(this.craft.map((s) => (s ? s.id : 0)), this.craftW);
    this.result[0] = r ? { id: r.id, count: r.count, dmg: 0 } : null;
  }
  _consumeCraft() {
    if (this.result[0] && this.game.journal) this.game.journal.unlockRecipe(this.result[0].id);
    for (let i = 0; i < this.craft.length; i++) {
      const s = this.craft[i];
      if (s && --s.count <= 0) this.craft[i] = null;
    }
    this._updateResult();
  }
  _accepts(s, st) {
    switch (s.type) {
      case 'result': case 'output': case 'creative': return false;
      case 'armor': return !!(items[st.id].armor && items[st.id].armor.slot === s.idx);
      case 'fuel': return fuelTime(st.id) > 0;
      default: return true;
    }
  }
  // merge a stack into a list of slots; returns leftover count
  _merge(list, st) {
    let left = st.count;
    const max = maxStack(st.id);
    if (max > 1 && !st.dmg) {
      for (const s of list) {
        const t = s.arr[s.idx];
        if (left > 0 && t && t.id === st.id && !t.dmg && t.count < max && this._accepts(s, st)) {
          const n = Math.min(left, max - t.count);
          t.count += n; left -= n;
        }
      }
    }
    for (const s of list) {
      if (left > 0 && !s.arr[s.idx] && this._accepts(s, st)) {
        const n = Math.min(left, s.type === 'armor' ? 1 : max);
        s.arr[s.idx] = { id: st.id, count: n, dmg: st.dmg || 0 };
        left -= n;
      }
    }
    return left;
  }
  _click(s, button, shift) {
    const g = this.game, p = g.player;
    const cur = this.cursor;
    const st = this._stackAt(s);
    if (s.type === 'creative') {
      if (cur && (!st || button === 0) && !(st && cur.id === st.id)) this.cursor = null;
      else if (st) {
        const max = maxStack(st.id);
        if (shift) p.inv.add({ id: st.id, count: max });
        else if (cur && cur.id === st.id) cur.count = Math.min(max, cur.count + 1);
        else this.cursor = { id: st.id, count: button === 2 ? 1 : max, dmg: 0 };
      }
    } else if (s.type === 'trash') {
      this.cursor = null;
      if (shift) for (let i = 0; i < 36; i++) p.inv.slots[i] = null;
    } else if (s.type === 'result') {
      if (!st) return;
      if (shift) {
        const id = st.id;
        for (let n = 0; n < 64 && this.result[0] && this.result[0].id === id; n++) {
          if (p.inv.add(this.result[0]) > 0) break;
          this._consumeCraft();
        }
      } else if (!cur) { this.cursor = st; this.result[0] = null; this._consumeCraft(); }
      else if (cur.id === st.id && !cur.dmg && cur.count + st.count <= maxStack(st.id)) { cur.count += st.count; this._consumeCraft(); }
      g.audio.ui('pop');
    } else if (shift) {
      if (!st) return;
      const inInv = s.type === 'inv';
      let targets;
      if (!inInv) targets = [...this.slots.filter((t) => t.type === 'inv' && t.idx >= 9), ...this.slots.filter((t) => t.type === 'inv' && t.idx < 9)];
      else if (this.screen === 'chest') targets = this.slots.filter((t) => t.type === 'chest');
      else if (this.screen === 'furnace' && (SMELT.has(st.id) || fuelTime(st.id) > 0)) targets = this.slots.filter((t) => (t.type === 'smelt' && SMELT.has(st.id)) || (t.type === 'fuel' && fuelTime(st.id) > 0));
      else {
        targets = [];
        if (items[st.id].armor) targets.push(...this.slots.filter((t) => t.type === 'armor'));
        targets.push(...this.slots.filter((t) => t.type === 'inv' && (s.idx < 9 ? t.idx >= 9 : t.idx < 9)));
      }
      const left = this._merge(targets, st);
      if (left <= 0) s.arr[s.idx] = null;
      else st.count = left;
      if (s.type === 'output') this._takeXp();
    } else if (button === 0) {
      if (!cur) { if (st) { this.cursor = st; s.arr[s.idx] = null; if (s.type === 'output') this._takeXp(); } }
      else if (!this._accepts(s, cur)) {
        if (s.type === 'output' && st && st.id === cur.id && cur.count + st.count <= maxStack(cur.id)) { cur.count += st.count; s.arr[s.idx] = null; this._takeXp(); }
      } else if (!st) {
        if (s.type === 'armor' && cur.count > 1) { s.arr[s.idx] = { ...cur, count: 1 }; cur.count--; }
        else { s.arr[s.idx] = cur; this.cursor = null; }
      } else if (st.id === cur.id && !st.dmg && !cur.dmg && maxStack(st.id) > 1) {
        const n = Math.min(cur.count, maxStack(st.id) - st.count);
        st.count += n; cur.count -= n;
        if (cur.count <= 0) this.cursor = null;
      } else { s.arr[s.idx] = cur; this.cursor = st; }
    } else if (button === 2) {
      if (!cur) {
        if (st && s.type !== 'output') {
          const n = Math.ceil(st.count / 2);
          this.cursor = { id: st.id, count: n, dmg: st.dmg || 0 };
          st.count -= n;
          if (st.count <= 0) s.arr[s.idx] = null;
        } else if (st) { this.cursor = st; s.arr[s.idx] = null; this._takeXp(); }
      } else if (this._accepts(s, cur)) {
        if (!st) { s.arr[s.idx] = { id: cur.id, count: 1, dmg: cur.dmg || 0 }; if (--cur.count <= 0) this.cursor = null; }
        else if (st.id === cur.id && !st.dmg && st.count < maxStack(st.id)) { st.count++; if (--cur.count <= 0) this.cursor = null; }
        else if (st.id !== cur.id) { s.arr[s.idx] = cur; this.cursor = st; }
      }
    }
    const prevCur = cur ? cur.id : 0;
    const prevSt = st ? st.id : 0;
    this._updateResult();
    if (prevCur !== (this.cursor ? this.cursor.id : 0) || (cur && !this.cursor)) {
      const movedId = this.cursor ? this.cursor.id : (prevCur || prevSt);
      if (movedId) g.audio.playItem(this.cursor && !prevCur ? 'inv_pickup' : 'inv_place', items[movedId]);
    }
    this.dirty = true;
    this.refresh();
  }
  _takeXp() {
    const be = this.be;
    if (be && be.xp >= 1) { this.game.player.addXp(Math.floor(be.xp)); be.xp -= Math.floor(be.xp); }
  }
  _hotkey(n) {
    const s = this.hover;
    if (!s || s.type === 'creative' || s.type === 'trash') return;
    const inv = this.game.player.inv, a = this._stackAt(s), b = inv.slots[n];
    if (s.type === 'result') {
      if (a && !b) { inv.slots[n] = a; this.result[0] = null; this._consumeCraft(); }
    } else if (s.type === 'output') {
      if (a && !b) { inv.slots[n] = a; s.arr[s.idx] = null; this._takeXp(); }
    } else if (!b || this._accepts(s, b)) {
      if (s.arr === inv.slots && s.idx === n) return;
      s.arr[s.idx] = b; inv.slots[n] = a;
    }
    const moved = a || b;
    if (moved) this.game.audio.playItem('inv_place', items[moved.id]);
    this._updateResult();
    this.dirty = true;
    this.refresh();
  }
  _closeContainer() {
    const g = this.game, p = g.player;
    const give = (st) => {
      if (!st) return;
      const left = p.inv.add(st);
      if (left > 0) g.dropItem(p.x, p.y + 1.2, p.z, st.id, left, st.dmg);
    };
    if (this.craftW) { for (let i = 0; i < this.craft.length; i++) { give(this.craft[i]); this.craft[i] = null; } }
    give(this.cursor);
    this.cursor = null;
    this.result[0] = null;
    this.craftGhost = null;
    if (this.screen === 'chest' && this.be) g.audio.play('chest', this.be.x + 0.5, this.be.y + 0.5, this.be.z + 0.5, 0.6, 0.8);
    this.be = null;
  }

  // ---- mouse handling for item slots -------------------------------------------------------
  // Empty hand: the click acts immediately. Holding a stack: the action waits for the button
  // to be released, so dragging across several slots can spread the stack out instead
  // (left = split evenly, right = one each). Double-click gathers matching items.
  _press(s, button, shift) {
    const now = performance.now();
    const dbl = button === 0 && this._lastClick && this._lastClick.slot === s && now - this._lastClick.t < 300;
    this._lastClick = { slot: s, t: now };
    if (button === 1) {
      const st = this._stackAt(s);
      if (st && !this.cursor && this.game.player.creative) {
        this.cursor = { id: st.id, count: maxStack(st.id), dmg: 0 };
        this.refresh();
      }
      return;
    }
    if (button !== 0 && button !== 2) return;
    if (shift) {
      this._click(s, button, true);
      this.shiftDrag = { button, last: s };
      return;
    }
    const plain = s.type === 'inv' || s.type === 'craft' || s.type === 'chest' || s.type === 'armor' || s.type === 'offhand' || s.type === 'smelt' || s.type === 'fuel';
    if (this.cursor && plain) {
      this.drag = { button, slots: [s], orig: new Map([[s, s.arr[s.idx] ? { ...s.arr[s.idx] } : null]]), cursor: { ...this.cursor }, dbl };
      return;
    }
    this._click(s, button, false);
  }
  _dragOver(s) {
    if (!s) return;
    const sd = this.shiftDrag;
    if (sd) {
      if (s !== sd.last && s.type !== 'creative' && s.type !== 'trash' && s.type !== 'result' && this._stackAt(s)) this._click(s, sd.button, true);
      sd.last = s;
      return;
    }
    const d = this.drag;
    if (!d || d.slots.includes(s)) return;
    if (!(s.type === 'inv' || s.type === 'craft' || s.type === 'chest' || s.type === 'armor' || s.type === 'offhand' || s.type === 'smelt' || s.type === 'fuel')) return;
    const c = d.cursor, max = maxStack(c.id), st = s.arr[s.idx];
    if (c.count <= d.slots.length || !this._accepts(s, c)) return;
    if (st && (st.id !== c.id || st.dmg || c.dmg || st.count >= max)) return;
    d.slots.push(s);
    d.orig.set(s, st ? { ...st } : null);
    this._dragApply();
  }
  _dragApply() {
    const d = this.drag, c = d.cursor, max = maxStack(c.id), n = d.slots.length;
    for (const s of d.slots) {
      const o = d.orig.get(s);
      s.arr[s.idx] = o ? { ...o } : null;
      s.el.classList.toggle('dragging', n > 1);
    }
    let left = c.count;
    if (n > 1) {
      const per = d.button === 0 ? Math.floor(c.count / n) : 1;
      for (const s of d.slots) {
        const cur = s.arr[s.idx];
        const add = Math.min(per, (s.type === 'armor' ? 1 : max) - (cur ? cur.count : 0), left);
        if (add <= 0) continue;
        if (cur) cur.count += add;
        else s.arr[s.idx] = { id: c.id, count: add, dmg: c.dmg || 0 };
        left -= add;
      }
    }
    this.cursor = left > 0 ? { ...c, count: left } : null;
    if (n > 1) this.game.audio.playItem('inv_place', items[c.id]);
    this._updateResult();
    this.dirty = true;
    this.refresh();
  }
  _release(button) {
    this.shiftDrag = null;
    const d = this.drag;
    if (!d || d.button !== button) return;
    this.drag = null;
    for (const s of d.slots) s.el.classList.remove('dragging');
    if (d.slots.length > 1) return; // already distributed while dragging
    if (d.dbl && button === 0 && this._collect()) return;
    this._click(d.slots[0], button, false);
  }
  // double-click: pull matching items from every slot onto the held stack
  _collect() {
    const cur = this.cursor;
    if (!cur || cur.dmg) return false;
    const max = maxStack(cur.id);
    if (max <= 1) return false;
    for (let pass = 0; pass < 2; pass++) {
      for (const s of this.slots) {
        if (cur.count >= max) break;
        if (s.type === 'creative' || s.type === 'trash' || s.type === 'result') continue;
        const st = s.arr[s.idx];
        if (!st || st.id !== cur.id || st.dmg || (pass === 0) !== (st.count < max)) continue;
        const n = Math.min(st.count, max - cur.count);
        cur.count += n;
        st.count -= n;
        if (st.count <= 0) s.arr[s.idx] = null;
      }
    }
    this._updateResult();
    this.dirty = true;
    this.refresh();
    return true;
  }
  // Q over a slot throws one item out (Ctrl+Q: the whole stack)
  _dropHover(all) {
    const s = this.hover, g = this.game, p = g.player;
    if (!s || s.type === 'creative' || s.type === 'trash' || s.type === 'result') return;
    const st = s.arr[s.idx];
    if (!st) return;
    const n = all ? st.count : 1;
    g.dropItem(p.x, p.y + 1.3, p.z, st.id, n, st.dmg, p.lookDir());
    g.audio.playItem('inv_drop', items[st.id]);
    st.count -= n;
    if (st.count <= 0) s.arr[s.idx] = null;
    if (s.type === 'output') this._takeXp();
    this._updateResult();
    this.dirty = true;
    this.refresh();
  }

  // ---- events ------------------------------------------------------------------------------
  _events() {
    const scr = this.screens;
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (this.cursor) { this.cursorEl.style.left = e.clientX + 'px'; this.cursorEl.style.top = e.clientY + 'px'; }
      if (this.slots.length) {
        const t = e.target.closest ? e.target.closest('.slot') : null;
        const s = t && t._slot ? t._slot : null;
        if (s !== this.hover) {
          this.hover = s;
          if (e.buttons) this._dragOver(s);
        }
        this._tooltip();
      }
    });
    scr.addEventListener('mousedown', (e) => {
      if (!this.slots.length) return;
      e.preventDefault();
      if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
      const t = e.target.closest('.slot');
      if (t && t._slot) this._press(t._slot, e.button, e.shiftKey);
      else if (!e.target.closest('.panel') && this.cursor) {
        // dropped outside the window
        const g = this.game, p = g.player, c = this.cursor;
        const n = e.button === 2 ? 1 : c.count;
        g.dropItem(p.x, p.y + 1.3, p.z, c.id, n, c.dmg, p.lookDir());
        g.audio.playItem('inv_drop', items[c.id]);
        c.count -= n;
        if (c.count <= 0) this.cursor = null;
        this._renderCursor();
      }
    });
    window.addEventListener('mouseup', (e) => { if (this.slots.length) this._release(e.button); });
    scr.addEventListener('contextmenu', (e) => e.preventDefault());
    scr.addEventListener('auxclick', (e) => e.preventDefault());
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const h = this.chatHistory;
      if (e.key === 'Enter') {
        const v = this.chatInput.value.trim();
        this.close();
        if (v) {
          if (h[h.length - 1] !== v) h.push(v);
          this.game.command(v);
        }
      } else if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        this.chatPos = Math.max(0, Math.min(h.length, this.chatPos + (e.key === 'ArrowUp' ? -1 : 1)));
        this.chatInput.value = h[this.chatPos] ?? '';
        this.game.audio.ui('ui_scroll');
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        this.game.audio.ui('ui_backspace');
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        this.game.audio.ui('ui_type');
      }
    });
  }
  // keyboard handling while a screen is open; returns true if the key was consumed
  key(e) {
    if (!this.screen || this.screen === 'chat' || e.metaKey) return false;
    const container = this.slots.length > 0;
    if (container && e.code === 'KeyQ') { this._dropHover(e.ctrlKey); return true; }
    if (e.ctrlKey) return false;
    if (e.code === 'Escape') {
      if (this.screen === 'pause' || this.screen === 'journal' || container) this.close();
      else if (
        this.screen === 'options' || this.screen === 'controls' ||
        this.screen === 'shaders' || this.screen === 'mods' ||
        this.screen === 'modperms' || this.screen === 'packs'
      ) {
        const d = this.screens.querySelector('.done-btn, .col:last-child .btn');
        if (d) d.click();
      }
      else if (this.screen === 'worlds') this.showTitle();
      else if (this.screen === 'create') this.showWorlds();
      return true;
    }
    if (this.screen === 'journal') {
      if (e.code === (this.game.settings.keybinds?.journal || 'KeyJ')) { this.close(); return true; }
      if (e.code === 'ArrowLeft' && this._journalFlip) { this._journalFlip(-1); return true; }
      if (e.code === 'ArrowRight' && this._journalFlip) { this._journalFlip(1); return true; }
    }
    if (container) {
      if (e.code === 'KeyE') { this.close(); return true; }
      if (/^Digit[1-9]$/.test(e.code)) { this._hotkey(+e.code[5] - 1); return true; }
    } else {
      const btns = [...this.screens.querySelectorAll('.btn:not(.disabled)')];
      const dir = (e.code === 'ArrowDown' || (e.code === 'Tab' && !e.shiftKey)) ? 1 : (e.code === 'ArrowUp' || (e.code === 'Tab' && e.shiftKey)) ? -1 : 0;
      if (btns.length && dir !== 0) {
        const cur = btns.findIndex((b) => b.classList.contains('focused'));
        if (cur >= 0) btns[cur].classList.remove('focused');
        const next = (cur + dir + btns.length) % btns.length;
        btns[next].classList.add('focused');
        return true;
      }
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
        const f = this.screens.querySelector('.btn.focused');
        if (f) { f.click(); return true; }
      }
    }
    return false;
  }
}

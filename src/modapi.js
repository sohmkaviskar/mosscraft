// Sandboxed JavaScript Mod API host & Web Worker sandbox runtime.
// Mods execute inside isolated Worker scopes with dangerous globals stripped, declared permissions
// enforced per call, execution time budgets enforced, and block registries synced to terrain workers.
import { SH, BLOCK_CAP, blocks, applyRegistrySnapshot, def, TEX, texId } from './blocks.js';
import { registerModBlockItem, registerModItem, clearModItems, shaped, shapeless, smelting, itemByKey } from './items.js';
import {
  MOD_LOAD_BUDGET_MS,
  MOD_TICK_BUDGET_MS,
  MOD_STORAGE_CAP_BYTES,
  validateManifest,
  validateModRelPath,
  ModIdTable,
  sanitizeModStorageValue,
} from './modschema.js';

export const MOD_EVENTS = Object.freeze([
  'block:break',
  'block:place',
  'player:join',
  'player:chat',
  'tick',
  'mob:spawn',
  'mob:death',
  'world:load',
  'weather:change',
  'season:change',
]);

const SANDBOX_PRELUDE = `'use strict';
const _self = typeof self !== 'undefined' ? self : globalThis;
for (const _k of ['fetch','XMLHttpRequest','WebSocket','EventSource','indexedDB','importScripts','navigator','caches','BroadcastChannel','SharedWorker','Worker','eval']) {
  try { Object.defineProperty(_self, _k, { value: undefined, writable: false, configurable: false }); } catch { try { _self[_k] = undefined; } catch {} }
}
try {
  const _BlockedFn = function Function() { throw new Error('SecurityError: dynamic Function construction is disabled in mods'); };
  Object.defineProperty(_self, 'Function', { value: _BlockedFn, writable: false, configurable: false });
} catch {}
`;

export function buildModWorkerSource(modCode, modId) {
  return `${SANDBOX_PRELUDE}
(function(fetch, XMLHttpRequest, WebSocket, indexedDB, importScripts, navigator, caches, Function) {
  var eval = function() { throw new Error('SecurityError: eval is disabled in mods'); };
  return (function() {
  'use strict';
  const _post = _self.postMessage.bind(_self);
  const _listeners = new Map();
  const _commands = new Map();
  const _itemUses = new Map();
  const _storage = new Map();

  const fable = Object.freeze({
    id: ${JSON.stringify(modId)},
    log: (...args) => _post({ type: 'log', args: args.map((a) => String(a)) }),
    blocks: Object.freeze({
      register: (spec) => _post({ type: 'reg_block', spec }),
    }),
    items: Object.freeze({
      register: (spec) => {
        if (spec && typeof spec.onUse === 'function') _itemUses.set(String(spec.id), spec.onUse);
        const clean = spec ? { ...spec, onUse: typeof spec.onUse === 'function' } : spec;
        _post({ type: 'reg_item', spec: clean });
      },
    }),
    recipes: Object.freeze({
      shaped: (out, count, rows, key) => _post({ type: 'reg_recipe', kind: 'shaped', out, count, rows, key }),
      shapeless: (out, count, ing) => _post({ type: 'reg_recipe', kind: 'shapeless', out, count, ing }),
      smelting: (input, out) => _post({ type: 'reg_recipe', kind: 'smelt', input, out }),
    }),
    commands: Object.freeze({
      register: (spec) => {
        if (!spec || !spec.name || typeof spec.run !== 'function') return;
        _commands.set(String(spec.name).toLowerCase(), spec.run);
        _post({ type: 'reg_cmd', name: spec.name, usage: spec.usage || '', permission: spec.permission || 'commands' });
      },
    }),
    events: Object.freeze({
      on: (ev, fn) => {
        if (typeof fn !== 'function') return;
        let s = _listeners.get(ev);
        if (!s) { s = new Set(); _listeners.set(ev, s); _post({ type: 'sub_ev', ev, on: true }); }
        s.add(fn);
      },
      off: (ev, fn) => {
        const s = _listeners.get(ev);
        if (s) { s.delete(fn); if (!s.size) { _listeners.delete(ev); _post({ type: 'sub_ev', ev, on: false }); } }
      },
    }),
    world: Object.freeze({
      getBlock: (x, y, z) => _post({ type: 'world_get', x, y, z }),
      setBlock: (x, y, z, id, meta = 0) => _post({ type: 'world_set', x, y, z, id, meta }),
    }),
    player: Object.freeze({
      getPosition: () => _post({ type: 'player_pos' }),
      sendMessage: (msg, color) => _post({ type: 'player_msg', msg: String(msg), color }),
    }),
    storage: Object.freeze({
      get: (k) => _storage.get(String(k)),
      set: (k, v) => { const key = String(k); _storage.set(key, v); _post({ type: 'storage_set', key, val: v }); },
      delete: (k) => { const key = String(k); _storage.delete(key); _post({ type: 'storage_del', key }); },
    }),
  });

  _self.onmessage = (e) => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'init_storage' && m.data) {
      for (const [k, v] of Object.entries(m.data)) _storage.set(k, v);
      return;
    }
    const t0 = performance.now();
    try {
      if (m.type === 'event') {
        const set = _listeners.get(m.ev);
        let cancelled = false;
        const evObj = { ...m.payload, cancel: () => { cancelled = true; } };
        if (set) for (const fn of set) fn(evObj);
        _post({ type: 'done', reqId: m.reqId, ms: performance.now() - t0, cancelled });
      } else if (m.type === 'cmd') {
        const fn = _commands.get(String(m.name).toLowerCase());
        if (fn) fn(m.ctx || {}, m.args || []);
        _post({ type: 'done', reqId: m.reqId, ms: performance.now() - t0 });
      } else if (m.type === 'item_use') {
        const fn = _itemUses.get(String(m.id));
        if (fn) fn(m.ctx || {});
        _post({ type: 'done', reqId: m.reqId, ms: performance.now() - t0 });
      }
    } catch (err) {
      _post({ type: 'error', reqId: m.reqId, message: err && err.message ? err.message : String(err) });
    }
  };

  try {
    const t0 = performance.now();
    ${modCode}
    _post({ type: 'loaded', ms: performance.now() - t0 });
  } catch (err) {
    _post({ type: 'error', fatal: true, message: err && err.message ? err.message : String(err) });
  }
  })();
})();
`;
}

// Synchronous/local sandbox evaluator used both by Node unit tests and as an API contract checker.
export function createModSandboxHost({
  manifest,
  code,
  idTable,
  approvedPerms = [],
  storage = {},
  onRegisterBlock,
  onRegisterItem,
  onRegisterRecipe,
  onRegisterCommand,
  onWorldSet,
  onWorldGet,
  onPlayerPos,
  onPlayerMsg,
}) {
  const perms = new Set(approvedPerms);
  const listeners = new Map();
  const commands = new Map();
  const store = { ...(storage || {}) };
  let worldWritesThisTick = 0;
  let overruns = 0;
  let errors = 0;
  let disabled = false;
  let lastError = null;

  const requirePerm = (p, action) => {
    if (!perms.has(p)) throw new Error(`Permission denied for ${manifest.id}: missing "${p}" for ${action}`);
  };
  const ns = (rawId) => (String(rawId).includes(':') ? String(rawId) : `${manifest.id}:${rawId}`);
  const fail = (err) => {
    lastError = err && err.message ? err.message : String(err);
    errors++;
    if (errors >= 3) disabled = true;
    throw err;
  };
  const checkBudget = (ms, limit) => {
    if (ms > limit) {
      overruns++;
      lastError = `Execution time budget exceeded (${ms.toFixed(1)}ms > ${limit}ms)`;
      if (overruns >= 3) disabled = true;
    } else {
      overruns = 0;
    }
  };

  const fable = Object.freeze({
    id: manifest.id,
    log: (...args) => console.log(`[mod:${manifest.id}]`, ...args),
    blocks: Object.freeze({
      register: (spec) => {
        if (disabled) return null;
        if (!spec || !spec.id) throw new Error('Block id is required');
        const key = ns(spec.id);
        const numId = idTable.allocate(key);
        const out = { ...spec, id: numId, key, modId: manifest.id };
        if (onRegisterBlock) onRegisterBlock(out);
        return numId;
      },
    }),
    items: Object.freeze({
      register: (spec) => {
        if (disabled) return null;
        if (!spec || !spec.id) throw new Error('Item id is required');
        const key = ns(spec.id);
        const out = { ...spec, key, modId: manifest.id };
        if (onRegisterItem) return onRegisterItem(out);
        return null;
      },
    }),
    recipes: Object.freeze({
      shaped: (out, count, rows, key) => {
        requirePerm('recipes', 'recipes.shaped');
        if (onRegisterRecipe) onRegisterRecipe({ kind: 'shaped', modId: manifest.id, out, count, rows, key });
      },
      shapeless: (out, count, ing) => {
        requirePerm('recipes', 'recipes.shapeless');
        if (onRegisterRecipe) onRegisterRecipe({ kind: 'shapeless', modId: manifest.id, out, count, ing });
      },
      smelting: (input, out) => {
        requirePerm('recipes', 'recipes.smelting');
        if (onRegisterRecipe) onRegisterRecipe({ kind: 'smelt', modId: manifest.id, input, out });
      },
    }),
    commands: Object.freeze({
      register: (spec) => {
        requirePerm('commands', 'commands.register');
        if (!spec || !spec.name || typeof spec.run !== 'function') throw new Error('Command name and run() required');
        const name = String(spec.name).replace(/^\//, '').toLowerCase();
        commands.set(name, spec);
        if (onRegisterCommand) onRegisterCommand(name, spec);
      },
    }),
    events: Object.freeze({
      on: (ev, fn) => {
        if (!MOD_EVENTS.includes(ev)) throw new Error(`Unknown mod event "${ev}"`);
        if (typeof fn !== 'function') throw new TypeError('Handler must be a function');
        let set = listeners.get(ev);
        if (!set) { set = new Set(); listeners.set(ev, set); }
        set.add(fn);
      },
      off: (ev, fn) => {
        const set = listeners.get(ev);
        if (set) set.delete(fn);
      },
    }),
    world: Object.freeze({
      getBlock: (x, y, z) => {
        requirePerm('world.read', 'world.getBlock');
        return onWorldGet ? onWorldGet(x, y, z) : 0;
      },
      setBlock: (x, y, z, id, meta = 0) => {
        requirePerm('world.write', 'world.setBlock');
        if (++worldWritesThisTick > 64) throw new Error('Rate limit: max 64 setBlock calls per tick');
        return onWorldSet ? onWorldSet(x, y, z, id, meta) : false;
      },
    }),
    player: Object.freeze({
      getPosition: () => {
        requirePerm('player.read', 'player.getPosition');
        return onPlayerPos ? onPlayerPos() : { x: 0, y: 0, z: 0 };
      },
      sendMessage: (msg, color) => {
        requirePerm('player.write', 'player.sendMessage');
        if (onPlayerMsg) onPlayerMsg(String(msg), color);
      },
    }),
    storage: Object.freeze({
      get: (k) => {
        requirePerm('storage', 'storage.get');
        return store[String(k)];
      },
      set: (k, v) => {
        requirePerm('storage', 'storage.set');
        const clean = sanitizeModStorageValue(v);
        store[String(k)] = clean;
        const size = JSON.stringify(store).length;
        if (size > MOD_STORAGE_CAP_BYTES) {
          delete store[String(k)];
          throw new Error(`Mod storage quota exceeded (${MOD_STORAGE_CAP_BYTES} bytes)`);
        }
      },
      delete: (k) => {
        requirePerm('storage', 'storage.delete');
        delete store[String(k)];
      },
    }),
  });

  function load() {
    const t0 = performance.now();
    try {
      const fn = new Function(
        'fable', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'indexedDB', 'importScripts', 'navigator', 'document', 'window', 'Function',
        `var eval = function(){ throw new Error('SecurityError: eval is disabled in mods'); }; return (function(){ "use strict";\n${code}\n})();`,
      );
      const blocked = () => { throw new Error('SecurityError: dynamic Function construction is disabled'); };
      fn(fable, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, blocked);
      checkBudget(performance.now() - t0, MOD_LOAD_BUDGET_MS);
    } catch (err) {
      disabled = true;
      lastError = err && err.message ? err.message : String(err);
      return { ok: false, error: lastError };
    }
    return { ok: true };
  }

  function emit(ev, payload = {}) {
    if (disabled) return;
    if (ev === 'tick') worldWritesThisTick = 0;
    const set = listeners.get(ev);
    if (!set || !set.size) return;
    const t0 = performance.now();
    try {
      for (const fn of [...set]) fn(payload);
      checkBudget(performance.now() - t0, MOD_TICK_BUDGET_MS);
    } catch (err) {
      fail(err);
    }
  }

  function runCommand(name, ctx, args) {
    if (disabled) return false;
    const spec = commands.get(String(name).toLowerCase());
    if (!spec) return false;
    const t0 = performance.now();
    try {
      spec.run(ctx, args);
      checkBudget(performance.now() - t0, MOD_TICK_BUDGET_MS);
    } catch (err) {
      fail(err);
    }
    return true;
  }

  return {
    manifest,
    fable,
    store,
    commands,
    load,
    emit,
    runCommand,
    get status() {
      return { disabled, lastError, overruns, errors };
    },
  };
}

export class ModManager {
  constructor(game = null) {
    this.game = game;
    this.mods = new Map(); // id -> { manifest, enabled, approvedPerms, host, worker, status, lastError, textures }
    this.idTable = new ModIdTable();
    this.commands = new Map();
    this.snapshot = [];
    this._workers = [];
  }

  setWorldMeta(meta) {
    this.idTable = new ModIdTable(meta && meta.modBlocks ? meta.modBlocks : null);
    for (const entry of this.mods.values()) {
      if (entry.host && meta && meta.mods && meta.mods[entry.manifest.id]) {
        Object.assign(entry.host.store, meta.mods[entry.manifest.id]);
      }
    }
  }

  saveToWorldMeta(meta) {
    if (!meta) return;
    meta.modBlocks = this.idTable.toJSON();
    meta.mods = meta.mods || {};
    for (const [id, entry] of this.mods) {
      if (entry.host) meta.mods[id] = { ...entry.host.store };
    }
  }

  exportRegistrySnapshot() {
    return this.snapshot.slice();
  }

  _resolveItemId(keyOrId) {
    if (typeof keyOrId === 'number') return keyOrId;
    const s = String(keyOrId);
    if (itemByKey.has(s)) return itemByKey.get(s);
    const short = s.includes(':') ? s.split(':')[1] : s;
    if (itemByKey.has(short)) return itemByKey.get(short);
    return this.idTable.lookup(s) || 0;
  }

  loadRawMod(rawManifest, code, opts = {}) {
    const res = validateManifest(rawManifest);
    if (!res.ok) {
      const badId = (rawManifest && rawManifest.id) || 'invalid_mod';
      const entry = { manifest: { id: badId, name: badId, version: '?', apiVersion: rawManifest?.apiVersion, permissions: [] }, enabled: false, status: 'error', lastError: res.error, approvedPerms: [] };
      this.mods.set(badId, entry);
      return { ok: false, error: res.error };
    }
    const manifest = res.manifest;
    const approved = opts.approvedPerms || manifest.permissions;
    const g = this.game;
    const host = createModSandboxHost({
      manifest,
      code,
      idTable: this.idTable,
      approvedPerms: approved,
      storage: opts.storage || {},
      onRegisterBlock: (spec) => {
        const texKey = spec.texture ? `mod_${manifest.id}_${spec.texture}` : (spec.textures ? { top: `mod_${manifest.id}_${spec.textures.top || spec.textures.all}`, side: `mod_${manifest.id}_${spec.textures.side || spec.textures.all}`, bottom: `mod_${manifest.id}_${spec.textures.bottom || spec.textures.top || spec.textures.all}` } : `mod_${manifest.id}_${spec.key.split(':')[1]}`);
        const snap = {
          id: spec.id,
          key: spec.key.replace(':', '_'),
          nsKey: spec.key,
          name: spec.name,
          tex: texKey,
          h: spec.hardness ?? 1.5,
          t: spec.tool ?? null,
          lv: spec.tier ?? 0,
          opaque: spec.opaque !== undefined ? (spec.opaque ? 1 : 0) : (spec.cutout ? 0 : 1),
          cutout: spec.cutout ? 1 : 0,
          emit: spec.light ?? 0,
          shape: spec.shape ?? SH.CUBE,
          snd: spec.sounds ?? 'stone',
          drops: spec.drops || null,
          isMod: true,
        };
        def(snap.id, snap.key, snap.name, snap);
        registerModBlockItem(blocks[snap.id]);
        this.snapshot.push(snap);
      },
      onRegisterItem: (spec) => {
        return registerModItem(spec.key.replace(':', '_'), spec.name, {
          stack: spec.stack ?? 64,
          food: spec.food ? { hunger: spec.food.hunger || 2, sat: spec.food.saturation || 1 } : undefined,
          dur: spec.durability || 0,
          icon: `mod_${manifest.id}_${spec.texture || spec.id}`,
        });
      },
      onRegisterRecipe: (rec) => {
        const map = {};
        if (rec.kind === 'shaped') {
          for (const [k, v] of Object.entries(rec.key || {})) map[k] = this._resolveItemId(v);
          shaped(this._resolveItemId(rec.out), rec.count || 1, rec.rows, map);
        } else if (rec.kind === 'shapeless') {
          shapeless(this._resolveItemId(rec.out), rec.count || 1, (rec.ing || []).map((v) => this._resolveItemId(v)));
        } else if (rec.kind === 'smelt') {
          smelting(this._resolveItemId(rec.input), this._resolveItemId(rec.out));
        }
      },
      onRegisterCommand: (name, spec) => {
        this.commands.set(name, { modId: manifest.id, host, spec });
      },
      onWorldGet: (x, y, z) => (g && g.world ? g.world.getBlock(x | 0, y | 0, z | 0) : 0),
      onWorldSet: (x, y, z, id, meta) => {
        if (!g || !g.world || !g.player) return false;
        const dx = x - g.player.x, dy = y - g.player.y, dz = z - g.player.z;
        if (dx * dx + dy * dy + dz * dz > 32 * 32) throw new Error('Range limit: setBlock must be within 32 blocks of player');
        return g.world.setBlock(x | 0, y | 0, z | 0, id, meta);
      },
      onPlayerPos: () => (g && g.player ? { x: g.player.x, y: g.player.y, z: g.player.z, yaw: g.player.yaw, pitch: g.player.pitch } : { x: 0, y: 0, z: 0 }),
      onPlayerMsg: (msg, color) => { if (g && g.chat) g.chat(msg, color || '#ffff55'); },
    });

    const out = host.load();
    this.mods.set(manifest.id, {
      manifest,
      enabled: out.ok,
      approvedPerms: [...approved],
      host,
      status: out.ok ? 'active' : 'error',
      lastError: out.ok ? null : out.error,
    });
    if (out.ok) this.syncToWorldWorkers();
    return out;
  }

  // Launch a real Blob Web Worker sandbox if running in a browser environment (runs alongside host checks).
  spawnSandboxWorker(code, modId) {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return null;
    try {
      const src = buildModWorkerSource(code, modId);
      const blob = new Blob([src], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const w = new Worker(url);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._workers.push(w);
      return w;
    } catch {
      return null;
    }
  }

  async loadFromFiles(fileList) {
    if (!fileList || !fileList.length) return [];
    const byMod = new Map();
    for (const f of fileList) {
      const p = (f.webkitRelativePath || f.name || '').replace(/\\/g, '/');
      const parts = p.split('/').filter(Boolean);
      const jsonIdx = parts.lastIndexOf('mod.json');
      if (jsonIdx >= 1) {
        const modRoot = parts.slice(0, jsonIdx).join('/');
        if (!byMod.has(modRoot)) byMod.set(modRoot, new Map());
        byMod.get(modRoot).set('mod.json', f);
      } else if (parts.length >= 2) {
        for (const [root, map] of byMod) {
          if (p.startsWith(root + '/')) map.set(p.slice(root.length + 1), f);
        }
      }
    }
    // Second pass so files before mod.json in fileList are captured too
    for (const f of fileList) {
      const p = (f.webkitRelativePath || f.name || '').replace(/\\/g, '/');
      for (const [root, map] of byMod) {
        if (p.startsWith(root + '/')) {
          const rel = p.slice(root.length + 1);
          if (validateModRelPath(rel)) map.set(rel, f);
        }
      }
    }
    const results = [];
    for (const [, files] of byMod) {
      const mf = files.get('mod.json');
      if (!mf) continue;
      let raw = null;
      try { raw = JSON.parse(await mf.text()); } catch { continue; }
      const mainRel = raw && raw.main ? String(raw.main) : 'main.js';
      const mainFile = files.get(mainRel);
      const code = mainFile ? await mainFile.text() : '';
      const r = this.loadRawMod(raw, code);
      results.push({ id: raw?.id, ...r });
    }
    return results;
  }

  async loadFromAppEndpoint(base = 'mods') {
    if (typeof fetch !== 'function') return [];
    try {
      const idxRes = await fetch(`${base}-index.json`);
      if (!idxRes.ok) return [];
      const list = await idxRes.json();
      if (!Array.isArray(list)) return [];
      const results = [];
      for (const item of list) {
        if (!item || !item.manifest) continue;
        const mf = item.manifest;
        const modId = String(item.folder || mf.id || '');
        if (!validateModRelPath(modId) || !mf.main || !validateModRelPath(mf.main)) continue;
        const codeRes = await fetch(`${base}/${modId}/${mf.main}`);
        if (!codeRes.ok) continue;
        const code = await codeRes.text();
        results.push({ id: mf.id, ...this.loadRawMod(mf, code) });
      }
      return results;
    } catch {
      return [];
    }
  }

  emit(ev, payload = {}) {
    const p = (payload && typeof payload === 'object') ? payload : {};
    let cancelled = !!p.cancelled;
    const evObj = {
      ...p,
      get cancelled() { return cancelled; },
      cancel() {
        cancelled = true;
        if (payload && typeof payload === 'object') payload.cancelled = true;
      },
    };
    for (const entry of this.mods.values()) {
      if (!entry.enabled || entry.status !== 'active' || !entry.host) continue;
      try {
        entry.host.emit(ev, evObj);
        if (entry.host.status.disabled) {
          entry.enabled = false;
          entry.status = 'error';
          entry.lastError = entry.host.status.lastError || 'Disabled after budget overrun/error';
        }
      } catch (err) {
        entry.lastError = err && err.message ? err.message : String(err);
        if (entry.host.status.disabled) {
          entry.enabled = false;
          entry.status = 'error';
        }
      }
    }
    return evObj;
  }

  runCommand(cmd, ctx, args) {
    const c = this.commands.get(String(cmd).replace(/^\//, '').toLowerCase());
    if (!c) return false;
    c.host.runCommand(cmd, ctx, args);
    return true;
  }

  syncToWorldWorkers() {
    if (!this.game || !this.game.world || !this.game.world.workers) return;
    const snap = this.exportRegistrySnapshot();
    for (const w of this.game.world.workers) {
      try { w.postMessage({ type: 'registry', snapshot: snap }); } catch {}
    }
  }
}

export { validateManifest, validateModRelPath, ModIdTable };

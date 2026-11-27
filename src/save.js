// World persistence in IndexedDB: world metadata + run-length-encoded modified chunks.
const DB_NAME = 'fablecraft', DB_VER = 1;

export function rle(a) {
  const out = [];
  let i = 0;
  while (i < a.length) {
    const v = a[i];
    let n = 1;
    while (n < 255 && i + n < a.length && a[i + n] === v) n++;
    out.push(n, v);
    i += n;
  }
  return new Uint8Array(out);
}
export function unrle(a, size) {
  const out = new Uint8Array(size);
  let o = 0;
  for (let i = 0; i < a.length && o < size; i += 2) {
    const end = Math.min(size, o + a[i]);
    out.fill(a[i + 1], o, end);
    o = end;
  }
  return out;
}
export function rle16(a) {
  const out = [];
  let i = 0;
  while (i < a.length) {
    const v = a[i];
    let n = 1;
    while (n < 255 && i + n < a.length && a[i + n] === v) n++;
    out.push(n, v & 255, (v >> 8) & 255);
    i += n;
  }
  return new Uint8Array(out);
}
export function unrle16(a, size) {
  const out = new Uint16Array(size);
  let o = 0;
  for (let i = 0; i < a.length && o < size; i += 3) {
    const end = Math.min(size, o + a[i]);
    out.fill(a[i + 1] | (a[i + 2] << 8), o, end);
    o = end;
  }
  return out;
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class Save {
  constructor() {
    this.db = null;
    this.pending = new Map();
    this.ok = true;
    this.inflight = new Set(); // writes that have started but not finished
    this.onError = null;
    this._warned = new Set();
  }
  _fail(kind, msg, err) {
    console.warn(msg, err);
    if (this.onError && !this._warned.has(kind)) {
      this._warned.add(kind);
      this.onError(msg, err);
    }
  }
  _track(p) {
    this.inflight.add(p);
    const done = () => this.inflight.delete(p);
    p.then(done, done);
    return p;
  }
  // Resolves once every write started so far has finished (used before the desktop window closes).
  async flush() {
    while (this.inflight.size) await Promise.allSettled([...this.inflight]);
  }
  async open() {
    if (this.db || !this.ok) return this.db;
    try {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks');
      };
      this.db = await req(r);
    } catch (e) {
      this.ok = false;
      this._fail('open', 'World saving unavailable (IndexedDB blocked or disabled).', e);
    }
    return this.db;
  }
  async listWorlds() {
    const db = await this.open();
    if (!db) return [];
    return req(db.transaction('worlds').objectStore('worlds').getAll());
  }
  putWorld(meta) {
    return this._track((async () => {
      const db = await this.open();
      if (!db) return;
      try {
        return await req(db.transaction('worlds', 'readwrite').objectStore('worlds').put(meta));
      } catch (e) {
        this._fail('world', 'Failed to save world metadata (storage full or blocked).', e);
      }
    })());
  }
  async deleteWorld(id) {
    const db = await this.open();
    if (!db) return;
    const tx = db.transaction(['worlds', 'chunks'], 'readwrite');
    tx.objectStore('worlds').delete(id);
    tx.objectStore('chunks').delete(IDBKeyRange.bound(id + ':', id + ':￿'));
    return new Promise((res) => { tx.oncomplete = res; tx.onerror = res; });
  }
  async chunkKeys(id) {
    const db = await this.open();
    const set = new Set();
    if (!db) return set;
    const keys = await req(db.transaction('chunks').objectStore('chunks').getAllKeys(IDBKeyRange.bound(id + ':', id + ':￿')));
    for (const k of keys) set.add(k.slice(id.length + 1));
    return set;
  }
  async getChunk(id, cx, cz, size) {
    const k = `${id}:${cx},${cz}`;
    let rec = this.pending.get(k);
    if (!rec) {
      const db = await this.open();
      if (!db) return null;
      rec = await req(db.transaction('chunks').objectStore('chunks').get(k));
    }
    if (!rec) return null;
    const blocks = rec.v === 2 ? unrle16(rec.b, size) : new Uint16Array(unrle(rec.b, size));
    return { blocks, meta: unrle(rec.m, size) };
  }
  putChunk(id, cx, cz, blocks, meta) {
    const k = `${id}:${cx},${cz}`;
    const rec = { v: 2, b: rle16(blocks), m: rle(meta) };
    this.pending.set(k, rec);
    this._track(this.open().then((db) => {
      if (!db) return;
      return new Promise((resolve) => {
        const tx = db.transaction('chunks', 'readwrite');
        tx.objectStore('chunks').put(rec, k);
        tx.oncomplete = () => { if (this.pending.get(k) === rec) this.pending.delete(k); resolve(); };
        tx.onerror = tx.onabort = () => {
          this._fail('chunk', 'Failed to save chunk data (storage quota may be full).', tx.error);
          resolve();
        };
      });
    }));
  }
  async exportWorld(id) {
    const db = await this.open();
    if (!db) throw new Error('IndexedDB unavailable');
    const meta = await req(db.transaction('worlds').objectStore('worlds').get(id));
    if (!meta) throw new Error('World not found');
    const keys = await req(db.transaction('chunks').objectStore('chunks').getAllKeys(IDBKeyRange.bound(id + ':', id + ':')));
    const store = db.transaction('chunks').objectStore('chunks');
    const chunks = {};
    for (const k of keys) {
      const rec = await req(store.get(k));
      if (rec) {
        chunks[k.slice(id.length + 1)] = { b: Array.from(rec.b), m: Array.from(rec.m) };
      }
    }
    return { format: 'mosscraft-world-v1', meta, chunks };
  }
  async importWorld(data) {
    if (!data || (data.format !== 'mosscraft-world-v1' && data.format !== 'fablecraft-world-v1') || !data.meta || typeof data.chunks !== 'object') {
      throw new Error('Invalid world export file');
    }
    const db = await this.open();
    if (!db) throw new Error('IndexedDB unavailable');
    const id = 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const meta = { ...data.meta, id, name: (data.meta.name || 'Imported World') + ' (Imported)', lastPlayed: Date.now() };
    await this.putWorld(meta);
    const tx = db.transaction('chunks', 'readwrite');
    const store = tx.objectStore('chunks');
    for (const [coord, rec] of Object.entries(data.chunks)) {
      if (!rec || !Array.isArray(rec.b) || !Array.isArray(rec.m)) continue;
      store.put({ v: rec.v, b: new Uint8Array(rec.b), m: new Uint8Array(rec.m) }, `${id}:${coord}`);
    }
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    return meta;
  }
}

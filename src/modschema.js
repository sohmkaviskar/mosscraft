// Validation, permission model, ID-table allocation, and path safety for the sandboxed Mod API.
import { blocks, BLOCK_CAP } from './blocks.js';

export const MOD_API_VERSION = 1;
export const MOD_LOAD_BUDGET_MS = 50;
export const MOD_TICK_BUDGET_MS = 5;
export const MOD_STORAGE_CAP_BYTES = 65536;

export const MOD_PERMISSIONS = Object.freeze([
  'world.read',
  'world.write',
  'player.read',
  'player.write',
  'commands',
  'recipes',
  'storage',
]);

// Compute the real free block ID range below BLOCK_CAP from currently registered base blocks.
export function computeFreeBlockStart() {
  let maxBase = 239;
  for (let i = 0; i < BLOCK_CAP; i++) {
    const b = blocks[i];
    if (b && !b.isMod && i > maxBase) maxBase = i;
  }
  return maxBase + 1;
}

export function validateModRelPath(relPath) {
  if (typeof relPath !== 'string' || !relPath.length || relPath.length > 200) return false;
  if (relPath.includes('\0') || relPath.includes('\\')) return false;
  if (relPath.startsWith('/') || /^[a-zA-Z]:/.test(relPath)) return false;
  const parts = relPath.split('/');
  for (const seg of parts) {
    if (!seg || seg === '.' || seg === '..') return false;
  }
  return true;
}

export function validateManifest(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid mod.json: expected JSON object' };
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(id)) {
    return { ok: false, error: `Invalid mod id "${raw.id}": use 2-32 lowercase [a-z0-9_-]` };
  }
  if (raw.apiVersion !== MOD_API_VERSION) {
    return { ok: false, error: `Incompatible apiVersion ${raw.apiVersion} (expected ${MOD_API_VERSION})` };
  }
  const main = typeof raw.main === 'string' ? raw.main.trim() : 'main.js';
  if (!validateModRelPath(main) || !main.endsWith('.js')) {
    return { ok: false, error: `Invalid main entrypoint "${main}"` };
  }
  const rawPerms = Array.isArray(raw.permissions) ? raw.permissions : [];
  for (const p of rawPerms) {
    if (!MOD_PERMISSIONS.includes(p)) {
      return { ok: false, error: `Unknown permission "${p}"` };
    }
  }
  const perms = [...new Set(rawPerms)];
  return {
    ok: true,
    manifest: {
      id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 64) : id,
      version: typeof raw.version === 'string' && raw.version.trim() ? raw.version.trim().slice(0, 32) : '1.0.0',
      apiVersion: MOD_API_VERSION,
      main,
      description: typeof raw.description === 'string' ? raw.description.slice(0, 500) : '',
      author: typeof raw.author === 'string' ? raw.author.slice(0, 64) : 'Unknown',
      permissions: perms,
    },
  };
}

// Persistent namespace -> numeric block ID table (stored in meta.modBlocks).
// Guarantees numeric IDs never shift when mods are added, removed, or reordered.
export class ModIdTable {
  constructor(saved = null, minId = computeFreeBlockStart(), cap = BLOCK_CAP) {
    this.minId = minId;
    this.cap = cap;
    this.map = Object.create(null);
    this.used = new Set();
    if (saved && typeof saved === 'object') {
      for (const [ns, num] of Object.entries(saved)) {
        if (typeof ns === 'string' && Number.isInteger(num) && num >= this.minId && num < this.cap && !this.used.has(num)) {
          this.map[ns] = num;
          this.used.add(num);
        }
      }
    }
  }

  allocate(nsKey) {
    if (this.map[nsKey] !== undefined) return this.map[nsKey];
    for (let id = this.minId; id < this.cap; id++) {
      if (!this.used.has(id) && !blocks[id]) {
        this.map[nsKey] = id;
        this.used.add(id);
        return id;
      }
    }
    throw new Error(`Block ID space exhausted (cap ${this.cap}) while allocating ${nsKey}`);
  }

  lookup(nsKey) {
    return this.map[nsKey];
  }

  toJSON() {
    return { ...this.map };
  }

  static fromJSON(saved, minId = computeFreeBlockStart(), cap = BLOCK_CAP) {
    return new ModIdTable(saved, minId, cap);
  }
}

export function sanitizeModStorageValue(val) {
  const s = JSON.stringify(val);
  if (s === undefined) return null;
  if (s.length > MOD_STORAGE_CAP_BYTES) {
    throw new Error(`Mod storage limit exceeded (${MOD_STORAGE_CAP_BYTES} bytes max)`);
  }
  return JSON.parse(s);
}

// Data-driven Registry for blocks, items, mobs, abilities, and mod extensions.
export class Registry {
  constructor(name) {
    this.name = name;
    this._entries = new Map();
    this._tags = new Map();
  }

  /** Register or extend a named definition with optional tags and traits. */
  register(id, def) {
    if (!id || typeof id !== 'string') throw new TypeError(`${this.name}: id must be a non-empty string`);
    const entry = { id, tags: [], traits: {}, ...def };
    this._entries.set(id, entry);
    for (const tag of entry.tags) {
      let set = this._tags.get(tag);
      if (!set) {
        set = new Set();
        this._tags.set(tag, set);
      }
      set.add(entry);
    }
    return entry;
  }

  get(id) {
    return this._entries.get(id) || null;
  }

  has(id) {
    return this._entries.has(id);
  }

  byTag(tag) {
    const set = this._tags.get(tag);
    return set ? [...set] : [];
  }

  all() {
    return [...this._entries.values()];
  }

  get size() {
    return this._entries.size;
  }
}

// Lightweight publish/subscribe EventBus for decoupling simulation from audio, particles, UI, and mods.
export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  /** Subscribe to an event; returns an unsubscribe function. */
  on(event, fn) {
    if (typeof fn !== 'function') throw new TypeError('Listener must be a function');
    let list = this._listeners.get(event);
    if (!list) {
      list = new Set();
      this._listeners.set(event, list);
    }
    list.add(fn);
    return () => this.off(event, fn);
  }

  /** Subscribe to an event for a single emission. */
  once(event, fn) {
    const wrap = (payload) => {
      this.off(event, wrap);
      fn(payload);
    };
    return this.on(event, wrap);
  }

  off(event, fn) {
    const list = this._listeners.get(event);
    if (!list) return;
    list.delete(fn);
    if (list.size === 0) this._listeners.delete(event);
  }

  emit(event, payload) {
    const list = this._listeners.get(event);
    if (!list || list.size === 0) return 0;
    let count = 0;
    for (const fn of [...list]) {
      fn(payload);
      count++;
    }
    return count;
  }

  listenerCount(event) {
    const list = this._listeners.get(event);
    return list ? list.size : 0;
  }

  clear(event = null) {
    if (event === null) this._listeners.clear();
    else this._listeners.delete(event);
  }
}

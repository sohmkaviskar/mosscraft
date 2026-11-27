// Iterative, deduplicated, budgeted tick scheduler for signals, fluids, blocks, and abilities.
export class TickQueue {
  constructor(maxPerStep = 256) {
    this.maxPerStep = maxPerStep;
    this._tasks = new Map();
  }

  /** Schedule a keyed callback to run after `delay` ticks (minimum 1). */
  schedule(key, delay, fn) {
    const due = Math.max(1, delay | 0);
    const existing = this._tasks.get(key);
    if (existing && existing.due <= due) return;
    this._tasks.set(key, { key, due, fn });
  }

  /** Advance one simulation tick and run up to `maxPerStep` due tasks. */
  step() {
    if (this._tasks.size === 0) return 0;
    const ready = [];
    for (const task of this._tasks.values()) {
      task.due--;
      if (task.due <= 0) ready.push(task);
    }
    let ran = 0;
    for (const task of ready) {
      if (ran >= this.maxPerStep) {
        task.due = 1; // defer overflow to next tick
        continue;
      }
      this._tasks.delete(task.key);
      task.fn();
      ran++;
    }
    return ran;
  }

  get size() {
    return this._tasks.size;
  }

  clear() {
    this._tasks.clear();
  }
}

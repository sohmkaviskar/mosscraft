// Decides when to offer a lower shader tier because the game runs slowly. Pure logic, no timers.
import { lowerTier } from './tiers.js';

export const FRAME_WINDOW = 120;
export const FRAME_LIMIT_MS = 33;

export class FrameTimeMonitor {
  constructor({ window = FRAME_WINDOW, limitMs = FRAME_LIMIT_MS } = {}) {
    this.size = window;
    this.limitMs = limitMs;
    this.reset();
  }
  // Call whenever the tier changes: old samples describe a different workload.
  reset() {
    this.samples = new Float64Array(this.size);
    this.count = 0;
    this.next = 0;
    this.sum = 0;
  }
  // ms: real time since the previous frame. Frames while the tab is hidden or a world is loading are
  // not representative and are ignored.
  push(ms, { hidden = false, loading = false } = {}) {
    if (hidden || loading || !(ms >= 0) || !Number.isFinite(ms)) return;
    if (this.count === this.size) this.sum -= this.samples[this.next];
    else this.count++;
    this.samples[this.next] = ms;
    this.sum += ms;
    this.next = (this.next + 1) % this.size;
  }
  get average() {
    return this.count ? this.sum / this.count : 0;
  }
  // The tier to offer, or null. No offer until a full window has been collected.
  offer(tier) {
    if (tier === 'off') return null;
    if (this.count < this.size) return null;
    return this.average > this.limitMs ? lowerTier(tier) : null;
  }
}

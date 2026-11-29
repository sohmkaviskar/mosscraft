// Zero-allocation Keyframe & Bone Hierarchy Animation Engine base.
// Supports named clips, easing curves, crossfade blending, and reusable bone poses.

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

export const Easing = {
  linear: (t) => clamp01(t),
  step: (t) => (t >= 1 ? 1 : 0),
  smooth: (t) => { const u = clamp01(t); return u * u * (3 - 2 * u); },
  easeIn: (t) => { const u = clamp01(t); return u * u; },
  easeOut: (t) => { const u = clamp01(t); return 1 - (1 - u) * (1 - u); },
  easeInOut: (t) => { const u = clamp01(t); return u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2; },
  cubicBezier(x1, y1, x2, y2, t) {
    const u = clamp01(t);
    const inv = 1 - u;
    return 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u;
  },
};

export class AnimTrack {
  // keyframes: array of { t: seconds, v: [x, y, z], ease?: 'linear'|'smooth'|'easeIn'|'easeOut'|'easeInOut'|'step' }
  constructor(keyframes = []) {
    const sorted = [...keyframes].sort((a, b) => a.t - b.t);
    this.n = sorted.length;
    this.times = new Float32Array(this.n);
    this.values = new Float32Array(this.n * 3);
    this.eases = sorted.map((k) => Easing[k.ease] || Easing.linear);
    for (let i = 0; i < this.n; i++) {
      this.times[i] = sorted[i].t;
      const v = sorted[i].v || [0, 0, 0];
      this.values[i * 3] = v[0] || 0;
      this.values[i * 3 + 1] = v[1] || 0;
      this.values[i * 3 + 2] = v[2] || 0;
    }
  }
  sample(time, out) {
    const n = this.n;
    if (n === 0) { out[0] = 0; out[1] = 0; out[2] = 0; return out; }
    if (n === 1 || time <= this.times[0]) {
      out[0] = this.values[0]; out[1] = this.values[1]; out[2] = this.values[2];
      return out;
    }
    const last = n - 1;
    if (time >= this.times[last]) {
      const o = last * 3;
      out[0] = this.values[o]; out[1] = this.values[o + 1]; out[2] = this.values[o + 2];
      return out;
    }
    let lo = 0;
    for (let i = 0; i < last; i++) {
      if (time >= this.times[i] && time <= this.times[i + 1]) { lo = i; break; }
    }
    const t0 = this.times[lo], t1 = this.times[lo + 1];
    const span = t1 - t0;
    const u = span > 1e-6 ? this.eases[lo]((time - t0) / span) : 0;
    const o0 = lo * 3, o1 = (lo + 1) * 3;
    out[0] = this.values[o0] + (this.values[o1] - this.values[o0]) * u;
    out[1] = this.values[o0 + 1] + (this.values[o1 + 1] - this.values[o0 + 1]) * u;
    out[2] = this.values[o0 + 2] + (this.values[o1 + 2] - this.values[o0 + 2]) * u;
    return out;
  }
}

export class AnimClip {
  constructor(name, duration = 1, loop = true) {
    this.name = name;
    this.duration = Math.max(0.01, duration);
    this.loop = !!loop;
    this.bones = new Map();
  }
  track(bone, channel, keyframes) {
    let b = this.bones.get(bone);
    if (!b) { b = {}; this.bones.set(bone, b); }
    b[channel] = keyframes instanceof AnimTrack ? keyframes : new AnimTrack(keyframes);
    return this;
  }
}

const _tmpVec = [0, 0, 0];

export class Animator {
  constructor(clips = null) {
    this.clips = new Map();
    this.poses = new Map();
    this.current = null;
    this.prev = null;
    this.time = 0;
    this.prevTime = 0;
    this.fade = 0;
    this.fadeDur = 0;
    this.speed = 1;
    if (clips) for (const c of Object.values(clips)) this.addClip(c);
  }
  addClip(clip) {
    this.clips.set(clip.name, clip);
    for (const bone of clip.bones.keys()) {
      if (!this.poses.has(bone)) this.poses.set(bone, { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] });
    }
    return this;
  }
  play(name, fadeDur = 0.15, restart = false) {
    const next = this.clips.get(name);
    if (!next) return false;
    if (this.current === next && !restart) return true;
    this.prev = this.current;
    this.prevTime = this.time;
    this.current = next;
    this.time = 0;
    this.fadeDur = this.prev && fadeDur > 0 ? fadeDur : 0;
    this.fade = 0;
    return true;
  }
  _evalClip(clip, t, weight, reset) {
    const ct = clip.loop ? ((t % clip.duration) + clip.duration) % clip.duration : Math.min(t, clip.duration);
    for (const [bone, ch] of clip.bones) {
      const p = this.poses.get(bone);
      if (!p) continue;
      if (reset) {
        p.pos[0] = p.pos[1] = p.pos[2] = 0;
        p.rot[0] = p.rot[1] = p.rot[2] = 0;
        p.scale[0] = p.scale[1] = p.scale[2] = 1;
      }
      if (ch.pos) {
        ch.pos.sample(ct, _tmpVec);
        p.pos[0] += (_tmpVec[0] - p.pos[0]) * weight;
        p.pos[1] += (_tmpVec[1] - p.pos[1]) * weight;
        p.pos[2] += (_tmpVec[2] - p.pos[2]) * weight;
      }
      if (ch.rot) {
        ch.rot.sample(ct, _tmpVec);
        p.rot[0] += (_tmpVec[0] - p.rot[0]) * weight;
        p.rot[1] += (_tmpVec[1] - p.rot[1]) * weight;
        p.rot[2] += (_tmpVec[2] - p.rot[2]) * weight;
      }
      if (ch.scale) {
        ch.scale.sample(ct, _tmpVec);
        p.scale[0] += (_tmpVec[0] - p.scale[0]) * weight;
        p.scale[1] += (_tmpVec[1] - p.scale[1]) * weight;
        p.scale[2] += (_tmpVec[2] - p.scale[2]) * weight;
      }
    }
  }
  update(dt) {
    if (!this.current) return;
    const step = dt * this.speed;
    this.time += step;
    if (this.prev && this.fadeDur > 0) {
      this.prevTime += step;
      this.fade += dt / this.fadeDur;
      if (this.fade >= 1) {
        this.prev = null;
        this.fadeDur = 0;
        this._evalClip(this.current, this.time, 1, true);
      } else {
        this._evalClip(this.prev, this.prevTime, 1, true);
        this._evalClip(this.current, this.time, Easing.smooth(this.fade), false);
      }
    } else {
      this._evalClip(this.current, this.time, 1, true);
    }
  }
  getPose(bone) {
    return this.poses.get(bone) || null;
  }
}

// Built-in starter biped clips for player & mob rigs
export const BIPED_CLIPS = {
  idle: new AnimClip('idle', 2.4, true)
    .track('armL', 'rot', [{ t: 0, v: [0, 0, -0.04], ease: 'smooth' }, { t: 1.2, v: [0, 0, -0.08], ease: 'smooth' }, { t: 2.4, v: [0, 0, -0.04] }])
    .track('armR', 'rot', [{ t: 0, v: [0, 0, 0.04], ease: 'smooth' }, { t: 1.2, v: [0, 0, 0.08], ease: 'smooth' }, { t: 2.4, v: [0, 0, 0.04] }]),
  walk: new AnimClip('walk', 0.8, true)
    .track('legL', 'rot', [{ t: 0, v: [0.6, 0, 0], ease: 'smooth' }, { t: 0.4, v: [-0.6, 0, 0], ease: 'smooth' }, { t: 0.8, v: [0.6, 0, 0] }])
    .track('legR', 'rot', [{ t: 0, v: [-0.6, 0, 0], ease: 'smooth' }, { t: 0.4, v: [0.6, 0, 0], ease: 'smooth' }, { t: 0.8, v: [-0.6, 0, 0] }])
    .track('armL', 'rot', [{ t: 0, v: [-0.5, 0, 0], ease: 'smooth' }, { t: 0.4, v: [0.5, 0, 0], ease: 'smooth' }, { t: 0.8, v: [-0.5, 0, 0] }])
    .track('armR', 'rot', [{ t: 0, v: [0.5, 0, 0], ease: 'smooth' }, { t: 0.4, v: [-0.5, 0, 0], ease: 'smooth' }, { t: 0.8, v: [0.5, 0, 0] }]),
  attack: new AnimClip('attack', 0.35, false)
    .track('armR', 'rot', [{ t: 0, v: [0, 0, 0], ease: 'easeOut' }, { t: 0.14, v: [-1.45, 0.2, 0], ease: 'easeInOut' }, { t: 0.35, v: [0, 0, 0] }]),
};

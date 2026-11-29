// Photo Mode & Cinematic Camera: smooth frame-rate free-fly, Catmull-Rom + quaternion-slerp
// keyframe paths, CoC depth-of-field helpers, time/weather/season override, and state restore.
import { clamp, lerp } from './math.js';

export const PHOTO_GUIDES = ['none', 'thirds', 'spiral', 'cross'];
export const PHOTO_SCALES = [1, 2, 4];
export const EXPORT_FORMATS = ['webm', 'mp4', 'html', 'code', 'json'];
export const PHOTO_FILTERS = ['None', 'Charcoal', 'Silver Gelatin', 'Tintype', 'Red Pass', 'Kill Cam', 'Golden Hour', 'Western Noir'];
export const PHOTO_LETTERBOX = [0, 0.11, 0.06]; // Off, 2.35:1 Cinema, 1.85:1 Wide
export const PHOTO_LETTERBOX_NAMES = ['Off', '2.35:1 Cinema', '1.85:1 Wide'];
const MAX_PATH_KEYS = 256;

export function eulerToQuat(yaw, pitch, roll = 0, out = [0, 0, 0, 1]) {
  const hy = yaw * 0.5, hp = pitch * 0.5, hr = roll * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cp = Math.cos(hp), sp = Math.sin(hp);
  const cr = Math.cos(hr), sr = Math.sin(hr);
  // YXZ extrinsic matching renderer camera transform
  out[0] = cy * sp * cr + sy * cp * sr;
  out[1] = sy * cp * cr - cy * sp * sr;
  out[2] = cy * cp * sr - sy * sp * cr;
  out[3] = cy * cp * cr + sy * sp * sr;
  return out;
}

export function quatToEuler(q, out = [0, 0, 0]) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const sinp = clamp(2 * (w * x - y * z), -1, 1);
  out[1] = Math.asin(sinp); // pitch
  out[0] = Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)); // yaw
  out[2] = Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)); // roll
  return out;
}

export function slerpQuat(a, b, t, out = [0, 0, 0, 1]) {
  let ax = a[0], ay = a[1], az = a[2], aw = a[3];
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  let s0, s1;
  if (dot > 0.9995) {
    s0 = 1 - t;
    s1 = t;
  } else {
    const theta = Math.acos(clamp(dot, -1, 1));
    const sinT = Math.sin(theta);
    s0 = Math.sin((1 - t) * theta) / sinT;
    s1 = Math.sin(t * theta) / sinT;
  }
  const rx = s0 * ax + s1 * bx, ry = s0 * ay + s1 * by, rz = s0 * az + s1 * bz, rw = s0 * aw + s1 * bw;
  const inv = 1 / (Math.hypot(rx, ry, rz, rw) || 1);
  out[0] = rx * inv; out[1] = ry * inv; out[2] = rz * inv; out[3] = rw * inv;
  return out;
}

export function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export function applyEasing(t, easing = 'smooth') {
  const u = clamp(t, 0, 1);
  return easing === 'linear' ? u : u * u * (3 - 2 * u);
}

export function totalPathDuration(keys, loop = false) {
  if (!Array.isArray(keys) || keys.length < 2) return 0;
  let sum = 0;
  const end = loop ? keys.length : keys.length - 1;
  for (let i = 0; i < end; i++) sum += Math.max(0.1, keys[i].duration || 2);
  return sum;
}

// Reusable scratch buffers for zero-allocation per-frame camera path evaluation
const _qa = [0, 0, 0, 1], _qb = [0, 0, 0, 1], _qs = [0, 0, 0, 1], _eu = [0, 0, 0];

export function evaluateCameraPath(keys, time, loop = false, out = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 70 }) {
  if (!Array.isArray(keys) || !keys.length) return null;
  if (keys.length === 1) {
    const k = keys[0];
    out.x = k.x; out.y = k.y; out.z = k.z;
    out.yaw = k.yaw; out.pitch = k.pitch; out.roll = k.roll || 0; out.fov = k.fov || 70;
    return out;
  }
  const n = keys.length;
  const total = totalPathDuration(keys, loop);
  let t = total > 0 ? (loop ? ((time % total) + total) % total : clamp(time, 0, total)) : 0;

  if (!loop && t >= total) {
    const k = keys[n - 1];
    out.x = k.x; out.y = k.y; out.z = k.z;
    out.yaw = k.yaw; out.pitch = k.pitch; out.roll = k.roll || 0; out.fov = k.fov || 70;
    return out;
  }

  let seg = 0;
  const segCount = loop ? n : n - 1;
  while (seg < segCount - 1) {
    const d = Math.max(0.1, keys[seg].duration || 2);
    if (t < d) break;
    t -= d;
    seg++;
  }

  const d = Math.max(0.1, keys[seg].duration || 2);
  const rawU = clamp(t / d, 0, 1);
  const u = applyEasing(rawU, keys[seg].easing);

  const idx = (i) => loop ? ((i % n) + n) % n : clamp(i, 0, n - 1);
  const k0 = keys[idx(seg - 1)], k1 = keys[idx(seg)], k2 = keys[idx(seg + 1)], k3 = keys[idx(seg + 2)];

  out.x = catmullRom(k0.x, k1.x, k2.x, k3.x, u);
  out.y = catmullRom(k0.y, k1.y, k2.y, k3.y, u);
  out.z = catmullRom(k0.z, k1.z, k2.z, k3.z, u);
  out.fov = lerp(k1.fov || 70, k2.fov || 70, u);

  eulerToQuat(k1.yaw, k1.pitch, k1.roll || 0, _qa);
  eulerToQuat(k2.yaw, k2.pitch, k2.roll || 0, _qb);
  slerpQuat(_qa, _qb, u, _qs);
  quatToEuler(_qs, _eu);
  out.yaw = _eu[0];
  out.pitch = _eu[1];
  out.roll = _eu[2];
  return out;
}

export function sanitizeCameraPath(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
  if (!Array.isArray(raw.keys)) return null;
  const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : null);
  const keys = [];
  for (const k of raw.keys.slice(0, MAX_PATH_KEYS)) {
    if (!k || typeof k !== 'object') return null;
    const x = num(k.x, -1e7, 1e7), y = num(k.y, -256, 4096), z = num(k.z, -1e7, 1e7);
    const yaw = num(k.yaw, -100, 100), pitch = num(k.pitch, -Math.PI / 2, Math.PI / 2);
    if (x === null || y === null || z === null || yaw === null || pitch === null) return null;
    keys.push({
      x, y, z, yaw, pitch,
      roll: typeof k.roll === 'number' && Number.isFinite(k.roll) ? clamp(k.roll, -Math.PI, Math.PI) : 0,
      fov: typeof k.fov === 'number' && Number.isFinite(k.fov) ? clamp(k.fov, 15, 110) : 70,
      duration: typeof k.duration === 'number' && Number.isFinite(k.duration) ? clamp(k.duration, 0.1, 60) : 2,
      easing: k.easing === 'linear' ? 'linear' : 'smooth',
    });
  }
  return {
    version: 1,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 48) : 'Camera Path',
    loop: !!raw.loop,
    keys,
  };
}

export function exportCameraPath(pathObj) {
  return JSON.stringify({
    version: 1,
    name: (pathObj && pathObj.name) || 'Camera Path',
    loop: !!(pathObj && pathObj.loop),
    keys: (pathObj && pathObj.keys ? pathObj.keys : []).map((k) => ({
      x: +k.x.toFixed(3), y: +k.y.toFixed(3), z: +k.z.toFixed(3),
      yaw: +k.yaw.toFixed(4), pitch: +k.pitch.toFixed(4), roll: +(k.roll || 0).toFixed(4),
      fov: +(k.fov || 70).toFixed(1), duration: +(k.duration || 2).toFixed(2),
      easing: k.easing === 'linear' ? 'linear' : 'smooth',
    })),
  }, null, 2);
}

// Depth of Field Circle-of-Confusion calculator (0 at exact focus distance, monotonic away from it).
export function computeCoC(depthDist, focusDist, aperture = 1.5, maxBlur = 0.6) {
  if (!Number.isFinite(depthDist) || depthDist <= 0 || maxBlur <= 0 || aperture <= 0) return 0;
  const f = Math.max(0.5, focusDist);
  const diff = Math.abs(depthDist - f);
  return clamp((diff / f) * aperture, 0, 1) * maxBlur;
}

export class PhotoMode {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 70, bob: null };
    this.speed = 10;
    this.freezeWorld = true;
    this.streamCamera = true;
    this.guide = (game && game.settings && game.settings.photoGuide) || 'none';
    this.ssaaScale = (game && game.settings && game.settings.photoDefaultScale) || 1;
    this.transparentSky = false;
    this.orbitMode = false;
    this.orbitDist = 8;
    this.videoFps = 30;
    this.videoMbps = 12;
    this.exportFormat = 'webm';
    this.recording = false;
    this._recorder = null;
    this._recChunks = [];
    this._recStream = null;

    this.dof = { enabled: false, focusDist: 12, aperture: 1.5, maxBlur: 0.6, bokeh: true };
    this.fx = { enabled: false, filter: 0, intensity: 1.0, grain: 0.0, vignette: 0.0, aberration: 0.0, letterbox: 0.0, exposure: 1.0, contrast: 1.0 };

    this.path = { version: 1, name: 'Camera Path', loop: false, keys: [] };
    this.playing = false;
    this.playTime = 0;

    this._snapshot = null;
    this.appliedEnv = false;
    this._panelOpen = true;
    this.tab = 'camera';
    this._domDirty = true;
  }

  toggle() {
    if (this.active) this.exit();
    else this.enter();
  }

  syncFx() {
    const f = this.fx;
    f.enabled = f.filter > 0 || f.grain > 0.001 || f.vignette > 0.001 || f.aberration > 0.001 || f.letterbox > 0.001 || Math.abs(f.exposure - 1) > 0.005 || Math.abs(f.contrast - 1) > 0.005;
    const g = this.game;
    if (g && g.renderer && g.renderer.pipeline && g.renderer.pipeline.setPhotoFx) {
      g.renderer.pipeline.setPhotoFx(f);
    }
    return f.enabled;
  }

  enter() {
    const g = this.game;
    if (this.active || !g || !g.inWorld || !g.player || !g.world) return false;
    const p = g.player, w = g.world;
    this._snapshot = {
      px: p.x, py: p.y, pz: p.z,
      ppx: p.px, ppy: p.py, ppz: p.pz,
      yaw: p.yaw, pitch: p.pitch,
      view: g.view,
      hudHidden: g.ui ? g.ui.hudHidden : false,
      time: w.time,
      dayTime: w.dayTime,
      weather: w.weather,
      weatherTimer: w.weatherTimer,
      seasonOverride: w.seasonOverride,
    };
    this.appliedEnv = false;
    this.active = true;
    this.playing = false;
    this.cam.x = p.x;
    this.cam.y = p.y + p.eyeH;
    this.cam.z = p.z;
    this.cam.yaw = p.yaw;
    this.cam.pitch = p.pitch;
    this.cam.roll = 0;
    this.cam.fov = (g.settings && g.settings.fov) || 70;
    if (g.meta && Array.isArray(g.meta.cameraPaths) && g.meta.cameraPaths[0]) {
      const loaded = sanitizeCameraPath(g.meta.cameraPaths[0]);
      if (loaded) this.path = loaded;
    }
    if (g.input) {
      g.input.freeLook = false;
      g.input.dragLooking = false;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('freelook', 'photo-dragging');
      document.body.classList.add('photo-mode');
    }
    if (g.renderer && g.renderer.pipeline) {
      g.renderer.pipeline.setDof(this.dof);
      if (g.renderer.pipeline.setPhotoFx) this.syncFx();
    }
    this._panelOpen = true;
    this._domDirty = true;
    if (g.releasePointer) g.releasePointer();
    if (g.ui && g.ui.showPhotoOverlay) g.ui.showPhotoOverlay(true);
    return true;
  }

  exit() {
    const g = this.game;
    if (!this.active) return false;
    this.active = false;
    this.playing = false;
    const s = this._snapshot;
    if (s && g && g.player && g.world) {
      const p = g.player, w = g.world;
      p.x = s.px; p.y = s.py; p.z = s.pz;
      p.px = s.ppx; p.py = s.ppy; p.pz = s.ppz;
      p.yaw = s.yaw; p.pitch = s.pitch;
      g.view = s.view;
      if (!this.appliedEnv) {
        w.time = s.time;
        w.dayTime = s.dayTime;
        w.weather = s.weather;
        w.weatherTimer = s.weatherTimer;
        w.seasonOverride = s.seasonOverride;
      }
      if (g.ui) g.ui.hudHidden = s.hudHidden;
    }
    this._snapshot = null;
    if (g && g.input) {
      g.input.dragLooking = false;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('photo-mode', 'photo-dragging');
    }
    if (g && g.renderer && g.renderer.pipeline) {
      g.renderer.pipeline.setDof({ ...this.dof, enabled: false });
      if (g.renderer.pipeline.setPhotoFx) g.renderer.pipeline.setPhotoFx({ ...this.fx, enabled: false });
    }
    if (g && g.ui && g.ui.showPhotoOverlay) g.ui.showPhotoOverlay(false);
    if (g && g.inWorld && !(g.ui && g.ui.screen) && g.lockPointer) g.lockPointer();
    return true;
  }

  applyEnvironmentChanges() {
    this.appliedEnv = true;
  }

  pickFocusAt(nx = 0.5, ny = 0.5, aspect = 16 / 9) {
    const g = this.game;
    if (!g || !g.world) return null;
    const c = this.cam;
    const fovRad = ((c.fov || 70) * Math.PI) / 180;
    const tanHalf = Math.tan(fovRad * 0.5);
    const ndcX = clamp(nx, 0, 1) * 2 - 1;
    const ndcY = 1 - clamp(ny, 0, 1) * 2;
    // Camera-local ray components before yaw/pitch rotation
    const cr = Math.cos(c.roll || 0), sr = Math.sin(c.roll || 0);
    const rx0 = ndcX * tanHalf * aspect;
    const ry0 = ndcY * tanHalf;
    const rlx = rx0 * cr - ry0 * sr;
    const rly = rx0 * sr + ry0 * cr;
    // Forward = (-sin(yaw)*cos(pitch), -sin(pitch), cos(yaw)*cos(pitch))? Wait: let's match movement basis!
    // Right (+X screen) = (-cos(yaw), 0, -sin(yaw)), Up (+Y screen) = (-sin(yaw)*sin(pitch), cos(pitch), cos(yaw)*sin(pitch))
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    const sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
    const fx = -sy * cp, fy = -sp, fz = cy * cp;
    const rightX = cy, rightY = 0, rightZ = sy;
    const upX = -sy * sp, upY = cp, upZ = cy * sp;
    let dx = fx + rightX * rlx + upX * rly;
    let dy = fy + rightY * rlx + upY * rly;
    let dz = fz + rightZ * rlx + upZ * rly;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    const maxDist = Math.max(48, (g.renderer && g.renderer.far ? g.renderer.far : 160));
    const hit = g.world.raycast(c.x, c.y, c.z, dx, dy, dz, maxDist);
    if (!hit) return null;
    this.dof.focusDist = clamp(hit.dist, 0.5, 200);
    if (g.renderer && g.renderer.pipeline) g.renderer.pipeline.setDof(this.dof);
    this._domDirty = true;
    return this.dof.focusDist;
  }

  addKeyframe(duration = 2, easing = 'smooth') {
    if (this.path.keys.length >= MAX_PATH_KEYS) return false;
    this.path.keys.push({
      x: this.cam.x, y: this.cam.y, z: this.cam.z,
      yaw: this.cam.yaw, pitch: this.cam.pitch, roll: this.cam.roll,
      fov: this.cam.fov, duration, easing,
    });
    this._persistPath();
    this._domDirty = true;
    return true;
  }

  deleteLastKeyframe() {
    if (!this.path.keys.length) return false;
    this.path.keys.pop();
    this._persistPath();
    this._domDirty = true;
    return true;
  }

  _persistPath() {
    const g = this.game;
    if (g && g.meta) g.meta.cameraPaths = [this.path];
  }

  togglePlay() {
    if (this.path.keys.length < 2) { this.playing = false; return false; }
    this.playing = !this.playing;
    if (this.playing && this.playTime >= totalPathDuration(this.path.keys, this.path.loop)) {
      this.playTime = 0;
    }
    this._domDirty = true;
    return this.playing;
  }

  updateFrame(dt, input) {
    if (!this.active) return;
    if (this.playing && this.path.keys.length >= 2) {
      this.playTime += dt;
      const total = totalPathDuration(this.path.keys, this.path.loop);
      if (!this.path.loop && this.playTime >= total) {
        this.playTime = total;
        this.playing = false;
        this._domDirty = true;
      }
      evaluateCameraPath(this.path.keys, this.playTime, this.path.loop, this.cam);
      return;
    }

    if (!input) return;
    if (this.orbitMode && this.game && this.game.player) {
      const p = this.game.player;
      const tx = p.x, ty = p.y + p.eyeH * 0.7, tz = p.z;
      if (input.wheel) {
        this.orbitDist = clamp(this.orbitDist * (input.wheel > 0 ? 1.12 : 0.89), 2, 48);
        input.wheel = 0;
        this._domDirty = true;
      }
      const arrowX = (input.down('ArrowRight') ? 1 : 0) - (input.down('ArrowLeft') ? 1 : 0);
      const arrowY = (input.down('ArrowDown') ? 1 : 0) - (input.down('ArrowUp') ? 1 : 0);
      if (arrowX || arrowY) {
        this.cam.yaw += arrowX * 2.0 * dt;
        this.cam.pitch = clamp(this.cam.pitch + arrowY * 1.5 * dt, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
      }
      const sy = Math.sin(this.cam.yaw), cy = Math.cos(this.cam.yaw);
      const cp = Math.cos(this.cam.pitch), sp = Math.sin(this.cam.pitch);
      this.cam.x = tx + sy * cp * this.orbitDist;
      this.cam.y = ty + sp * this.orbitDist;
      this.cam.z = tz - cy * cp * this.orbitDist;
      return;
    }
    if (input.wheel) {
      this.speed = clamp(this.speed * (input.wheel < 0 ? 1.15 : 0.87), 1.5, 60);
      input.wheel = 0;
      this._domDirty = true;
    }

    const fwd = (input.moveAxes ? input.moveAxes.f : 0) || ((input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0));
    const str = (input.moveAxes ? input.moveAxes.s : 0) || ((input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0));
    const up = (input.down('Space') ? 1 : 0) - (input.down('ShiftLeft') || input.down('ShiftRight') ? 1 : 0);

    const rollDir = (input.down('KeyE') ? 1 : 0) - (input.down('KeyQ') ? 1 : 0);
    if (rollDir) this.cam.roll = clamp(this.cam.roll + rollDir * 1.2 * dt, -Math.PI / 2, Math.PI / 2);

    const fovDir = (input.down('KeyX') ? 1 : 0) - (input.down('KeyZ') ? 1 : 0);
    if (fovDir) this.cam.fov = clamp(this.cam.fov + fovDir * 35 * dt, 15, 110);

    const arrowX = (input.down('ArrowRight') ? 1 : 0) - (input.down('ArrowLeft') ? 1 : 0);
    const arrowY = (input.down('ArrowDown') ? 1 : 0) - (input.down('ArrowUp') ? 1 : 0);
    if (arrowX || arrowY) {
      this.cam.yaw += arrowX * 2.0 * dt;
      this.cam.pitch = clamp(this.cam.pitch + arrowY * 1.5 * dt, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);
    }

    if (fwd || str || up) {
      const sy = Math.sin(this.cam.yaw), cy = Math.cos(this.cam.yaw);
      const cp = Math.cos(this.cam.pitch), sp = Math.sin(this.cam.pitch);
      const vx = (-sy * cp * fwd) - (cy * str);
      const vy = (-sp * fwd) + up;
      const vz = (cy * cp * fwd) - (sy * str);
      const len = Math.hypot(vx, vy, vz) || 1;
      const spd = this.speed * dt;
      this.cam.x += (vx / len) * spd;
      this.cam.y += (vy / len) * spd;
      this.cam.z += (vz / len) * spd;
    }
  }

  startVideoRecording(fps = this.videoFps, mbps = this.videoMbps, format = this.exportFormat) {
    const g = this.game;
    const canvas = g && g.renderer && g.renderer.canvas;
    if (format === 'html' || format === 'code' || format === 'json') {
      return this.exportPathAs(format);
    }
    if (this.recording || !canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      if (g && g.notify) g.notify('Video recording not supported in this browser');
      return false;
    }
    let ext = 'webm';
    let mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : (MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm');
    if (format === 'mp4') {
      const mp4Mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=h264', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
      if (mp4Mime) { mime = mp4Mime; ext = 'mp4'; }
      else if (g && g.notify) g.notify('MP4 encoder unavailable; saving WebM instead');
    }
    try {
      this._recStream = canvas.captureStream(fps);
      this._recChunks = [];
      this._recorder = new MediaRecorder(this._recStream, { mimeType: mime, videoBitsPerSecond: mbps * 1_000_000 });
      this._recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) this._recChunks.push(e.data); };
      this._recorder.onstop = () => {
        const blob = new Blob(this._recChunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mosscraft-video-${Date.now()}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        if (this._recStream) for (const tr of this._recStream.getTracks()) tr.stop();
        this._recStream = null;
        this._recorder = null;
        this._recChunks = [];
        this.recording = false;
        this._domDirty = true;
        if (g && g.notify) g.notify(`Saved ${ext.toUpperCase()} video clip`);
      };
      this._recorder.start(250);
      this.recording = true;
      this._domDirty = true;
      return true;
    } catch (e) {
      this.recording = false;
      return false;
    }
  }

  exportPathAs(format = this.exportFormat) {
    const g = this.game;
    const exportPath = this.path.keys.length ? this.path : {
      version: 1,
      name: this.path.name || 'Camera Snapshot',
      loop: false,
      keys: [{ x: this.cam.x, y: this.cam.y, z: this.cam.z, yaw: this.cam.yaw, pitch: this.cam.pitch, roll: this.cam.roll || 0, fov: this.cam.fov || 70, duration: 2, easing: 'smooth' }],
    };
    const json = exportPathJSON(exportPath);
    const ts = Date.now();
    let content = json;
    let ext = 'json';
    let mime = 'application/json';
    if (format === 'code') {
      ext = 'js';
      mime = 'text/javascript';
      content = `// MossCraft Camera Path Export\nexport const CAMERA_PATH = ${json};\nexport const DOF_SETTINGS = ${JSON.stringify(this.dof)};\nexport const PHOTO_FX = ${JSON.stringify(this.fx)};\n`;
    } else if (format === 'html') {
      ext = 'html';
      mime = 'text/html';
      let shotUrl = '';
      try {
        if (g && typeof g.render === 'function') g.render(1);
        const c = g && g.renderer && g.renderer.canvas;
        if (c && typeof c.toDataURL === 'function') shotUrl = c.toDataURL('image/png');
      } catch (e) { /* ignore */ }
      content = `<!doctype html><html><head><meta charset="utf-8"><title>MossCraft Export</title><style>body{margin:0;background:#0d1117;color:#e6edf3;font:14px monospace;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;gap:12px;padding:16px;box-sizing:border-box}img,canvas{max-width:92vw;max-height:70vh;border:1px solid #30363d;background:#010409;border-radius:6px}.meta{color:#8b949e;font-size:12px}</style></head><body>${shotUrl ? `<img src="${shotUrl}" alt="MossCraft Frame">` : ''}<canvas id="c" width="640" height="220"></canvas><div class="meta" id="info"></div><script>const PATH=${json};const c=document.getElementById('c'),x=c.getContext('2d');let t=0;function draw(){const dur=Math.max(1,PATH.keys.reduce((a,k)=>a+(k.duration||2),0));t=(t+0.016)%dur;x.clearRect(0,0,640,220);x.strokeStyle='#39d353';x.lineWidth=2;x.beginPath();PATH.keys.forEach((k,i)=>{const px=320+(k.x-(PATH.keys[0]?.x||0))*8,py=110+(k.z-(PATH.keys[0]?.z||0))*8;i?x.lineTo(px,py):x.moveTo(px,py);x.fillStyle='#fff';x.fillRect(px-3,py-3,6,6);});x.stroke();document.getElementById('info').textContent='MossCraft | Keys: '+PATH.keys.length+' | FOV: '+(PATH.keys[0]?.fov||70)+' | t='+t.toFixed(2)+'s';requestAnimationFrame(draw);}draw();</script></body></html>`;
    }
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
      const url = URL.createObjectURL(new Blob([content], { type: mime }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `mosscraft-clip-${ts}.${ext}`;
      if (document.body) document.body.appendChild(a);
      a.click();
      if (a.parentNode) a.parentNode.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      if (g && g.notify) g.notify(`Exported ${ext.toUpperCase()} clip`);
    }
    return content;
  }

  stopVideoRecording() {
    if (!this.recording || !this._recorder) return false;
    try {
      if (this._recorder.state !== 'inactive') this._recorder.stop();
    } catch (e) { /* ignore */ }
    this.recording = false;
    this._domDirty = true;
    return true;
  }

  exportSelected() {
    if (this.exportFormat === 'html' || this.exportFormat === 'code' || this.exportFormat === 'json') {
      return this.exportPathAs(this.exportFormat);
    }
    if (this.recording) return this.stopVideoRecording();
    if (this.path.keys.length >= 2) return this.exportPathVideo();
    return this.startVideoRecording(this.videoFps, this.videoMbps, this.exportFormat);
  }

  exportPathVideo() {
    if (this.exportFormat === 'html' || this.exportFormat === 'code' || this.exportFormat === 'json') {
      return this.exportPathAs(this.exportFormat);
    }
    if (this.path.keys.length < 2) {
      if (this.game && this.game.notify) this.game.notify('Add at least 2 keyframes to export path video');
      return false;
    }
    this.playTime = 0;
    this.playing = true;
    const totalMs = Math.ceil(totalPathDuration(this.path.keys, false) * 1000) + 150;
    if (!this.startVideoRecording(this.videoFps, this.videoMbps, this.exportFormat)) return false;
    setTimeout(() => { this.stopVideoRecording(); }, totalMs);
    return true;
  }
}

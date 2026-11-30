// The extra game options (frame cap, resolution, particles, fog, FPS counter, mouse invert,
// auto-save, hand, damage tilt, crosshair). Pure data and functions so they can be tested.

export const FPS_CAPS = [0, 30, 60, 90, 120, 144, 240, 360, 500, 1000, 10000]; // 0 = as fast as the display allows
export const AUTOSAVE_SECONDS = [15, 30, 45, 60, 120, 300];
export const PARTICLE_NAMES = ['Minimal', 'Decreased', 'All'];
export const PARTICLE_KEEP = [0.15, 0.5, 1];                          // share of particles that are created
export const CROSSHAIR_NAMES = ['Off', 'Small', 'Normal', 'Large'];
export const CROSSHAIR_SCALE = [0, 0.6, 1, 1.6];
export const FOG_START = { normal: 0.68, far: 0.88 };                 // fraction of the view distance
export const RENDER_SCALE = { min: 0.5, max: 1, step: 0.05 };

export const OPTION_DEFAULTS = Object.freeze({
  maxFps: 0,
  renderScale: 1,
  particles: 2,
  fogFar: false,
  showFps: false,
  invertY: false,
  autosave: 45,
  showHand: true,
  hurtTilt: true,
  crosshair: 2,
  colorExposure: 1,
  colorContrast: 1,
  colorSaturation: 1,
  colorWarmth: 0,
  modBetterBooks: true,
  modSeasons: true,
  modWeather: true,
  modSounds: true,
  modPhotoMode: true,
  photoDefaultScale: 1,
  photoGuide: 'none',
  rtTier: 'off',
  upscaler: 'off',
});

// closest allowed value in a list (so an edited or corrupted save still lands on something valid)
export function nearest(list, value, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return list.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best), list[0]);
}

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const intIn = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const numIn = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? +Math.min(hi, Math.max(lo, v)).toFixed(2) : d);

export function sanitizeOptions(s) {
  const o = s || {};
  const D = OPTION_DEFAULTS;
  const scale = typeof o.renderScale === 'number' && Number.isFinite(o.renderScale)
    ? Math.min(RENDER_SCALE.max, Math.max(RENDER_SCALE.min, Math.round(o.renderScale / RENDER_SCALE.step) * RENDER_SCALE.step))
    : D.renderScale;
  return {
    maxFps: nearest(FPS_CAPS, o.maxFps, D.maxFps),
    renderScale: +scale.toFixed(2),
    particles: intIn(o.particles, 0, PARTICLE_NAMES.length - 1, D.particles),
    fogFar: bool(o.fogFar, D.fogFar),
    showFps: bool(o.showFps, D.showFps),
    invertY: bool(o.invertY, D.invertY),
    autosave: nearest(AUTOSAVE_SECONDS, o.autosave, D.autosave),
    showHand: bool(o.showHand, D.showHand),
    hurtTilt: bool(o.hurtTilt, D.hurtTilt),
    crosshair: intIn(o.crosshair, 0, CROSSHAIR_NAMES.length - 1, D.crosshair),
    colorExposure: numIn(o.colorExposure, 0.5, 1.8, D.colorExposure),
    colorContrast: numIn(o.colorContrast, 0.7, 1.5, D.colorContrast),
    colorSaturation: numIn(o.colorSaturation, 0, 1.8, D.colorSaturation),
    colorWarmth: numIn(o.colorWarmth, -0.3, 0.3, D.colorWarmth),
    modBetterBooks: bool(o.modBetterBooks, D.modBetterBooks),
    modSeasons: bool(o.modSeasons, D.modSeasons),
    modWeather: bool(o.modWeather, D.modWeather),
    modSounds: bool(o.modSounds, D.modSounds),
    modPhotoMode: bool(o.modPhotoMode, D.modPhotoMode),
    photoDefaultScale: nearest([1, 2, 4], o.photoDefaultScale, D.photoDefaultScale),
    photoGuide: ['none', 'thirds', 'spiral', 'cross'].includes(o.photoGuide) ? o.photoGuide : D.photoGuide,
    rtTier: ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme'].includes(o.rtTier) ? o.rtTier : D.rtTier,
    upscaler: ['off', 'ultra_quality', 'quality', 'balanced', 'performance', 'ultra_perf'].includes(o.upscaler) ? o.upscaler : D.upscaler,
  };
}

// Should this animation frame be drawn? With a cap, frames that arrive too early are skipped. The
// 1.5 ms allowance stops a 60 fps cap from landing on every second 16.7 ms display frame.
export function frameGate(nowMs, lastMs, capFps) {
  if (!(capFps > 0)) return true;
  return nowMs - lastMs >= 1000 / capFps - 1.5;
}

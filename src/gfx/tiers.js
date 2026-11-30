// Shader tiers and looks. Pure data and functions (no WebGL, no DOM) so node --test can import them.
//
// A tier decides how much work the renderer does. A preset (the "look") decides how the result is
// graded. They are independent: every tier works with every preset.

export const TIER_NAMES = ['off', 'low', 'medium', 'high'];
export const PRESET_NAMES = ['vanilla', 'cinematic'];
export const DEFAULT_TIER = 'off';
export const DEFAULT_PRESET = 'vanilla';

export const RT_TIERS = ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme'];
export const RT_LABELS = Object.freeze({
  off: 'Off', lite: 'Lite', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', extreme: 'Extreme',
});
export const RT_BUDGETS = Object.freeze({
  off:     Object.freeze({ steps: 0,  giSamples: 0,  giRadius: 0.00, ssr: false, contactShadow: false, scale: 1.00 }),
  lite:    Object.freeze({ steps: 6,  giSamples: 3,  giRadius: 0.04, ssr: false, contactShadow: true,  scale: 0.75 }),
  low:     Object.freeze({ steps: 10, giSamples: 4,  giRadius: 0.06, ssr: true,  contactShadow: true,  scale: 0.80 }),
  medium:  Object.freeze({ steps: 16, giSamples: 6,  giRadius: 0.08, ssr: true,  contactShadow: true,  scale: 0.85 }),
  high:    Object.freeze({ steps: 24, giSamples: 8,  giRadius: 0.11, ssr: true,  contactShadow: true,  scale: 1.00 }),
  ultra:   Object.freeze({ steps: 32, giSamples: 12, giRadius: 0.14, ssr: true,  contactShadow: true,  scale: 1.00 }),
  extreme: Object.freeze({ steps: 48, giSamples: 16, giRadius: 0.18, ssr: true,  contactShadow: true,  scale: 1.00 }),
});

export const UPSCALER_MODES = ['off', 'ultra_quality', 'quality', 'balanced', 'performance', 'ultra_perf'];
export const UPSCALER_BUDGETS = Object.freeze({
  off:           Object.freeze({ label: 'Off (Native)',       scale: 1.00, sharp: 0.00 }),
  ultra_quality: Object.freeze({ label: 'CAS Ultra Quality',  scale: 0.85, sharp: 0.45 }),
  quality:       Object.freeze({ label: 'CAS Quality',        scale: 0.75, sharp: 0.55 }),
  balanced:      Object.freeze({ label: 'CAS Balanced',       scale: 0.67, sharp: 0.65 }),
  performance:   Object.freeze({ label: 'CAS Performance',    scale: 0.58, sharp: 0.75 }),
  ultra_perf:    Object.freeze({ label: 'CAS Ultra Perf',     scale: 0.50, sharp: 0.85 }),
});

export const isRtTier = (v) => RT_TIERS.includes(v);
export const isUpscaler = (v) => UPSCALER_MODES.includes(v);
export function rtBudget(tier) { return RT_BUDGETS[isRtTier(tier) ? tier : 'off']; }
export function upscalerBudget(mode) { return UPSCALER_BUDGETS[isUpscaler(mode) ? mode : 'off']; }

// The only numbers the GPU code reads. Every cost is non-decreasing from low to medium to high.
//   scale       fraction of the canvas size the scene is rendered at
//   shadowRes   sun shadow map size in texels (0 = no shadows)
//   shadowDist  how far from the camera shadows reach, in blocks
//   pcfTaps     shadow-map samples per pixel
//   bloomMips   levels in the bloom chain (0 = no bloom)
//   shafts      samples for light shafts (0 = none)
export const TIERS = Object.freeze({
  off:    Object.freeze({ scale: 1.00, shadowRes: 0,    shadowDist: 0,  pcfTaps: 0, bloomMips: 0, shafts: 0,  waves: false, sway: false, waterLook: false, fxaa: false }),
  low:    Object.freeze({ scale: 0.75, shadowRes: 0,    shadowDist: 0,  pcfTaps: 0, bloomMips: 0, shafts: 0,  waves: false, sway: false, waterLook: false, fxaa: true }),
  medium: Object.freeze({ scale: 0.85, shadowRes: 1024, shadowDist: 48, pcfTaps: 4, bloomMips: 4, shafts: 0,  waves: true,  sway: true,  waterLook: true,  fxaa: true }),
  high:   Object.freeze({ scale: 1.00, shadowRes: 2048, shadowDist: 80, pcfTaps: 8, bloomMips: 6, shafts: 24, waves: true,  sway: true,  waterLook: true,  fxaa: true }),
});

// Looks. Both have exactly the same parameter names.
export const PRESETS = Object.freeze({
  vanilla:   Object.freeze({ exposure: 1.00, contrast: 1.05, saturation: 1.05, vignette: 0.15, bloomStrength: 0.25, bloomThreshold: 0.85, shadowStrength: 0.55, foamThreshold: 0.35, shaftIntensity: 0.00 }),
  cinematic: Object.freeze({ exposure: 1.05, contrast: 1.25, saturation: 1.15, vignette: 0.40, bloomStrength: 0.50, bloomThreshold: 0.72, shadowStrength: 0.75, foamThreshold: 0.45, shaftIntensity: 0.60 }),
});

export const isTier = (v) => TIER_NAMES.includes(v);
export const isPreset = (v) => PRESET_NAMES.includes(v);

// Anything that is not a known value falls back to the default for that setting.
export function sanitizeShaderSettings(s) {
  return {
    shaderTier: isTier(s && s.shaderTier) ? s.shaderTier : DEFAULT_TIER,
    shaderPreset: isPreset(s && s.shaderPreset) ? s.shaderPreset : DEFAULT_PRESET,
  };
}

export function tierBudget(tier) {
  return TIERS[isTier(tier) ? tier : DEFAULT_TIER];
}

// Preprocessor defines for a tier. Off returns an empty list, so the Off shader programs are
// compiled from exactly the same source as before this feature existed.
// (The preset is accepted so the signature matches the design, but preset values are passed as
// uniforms, never as defines, so changing the look never recompiles anything.)
export function tierDefines(tier, preset = DEFAULT_PRESET) {
  if (!isTier(tier) || tier === 'off') return [];
  const b = TIERS[tier];
  const d = ['SHADER_PIPELINE'];
  if (b.fxaa) d.push('SHADER_FXAA');
  if (b.bloomMips > 0) d.push(`SHADER_BLOOM_MIPS ${b.bloomMips}`);
  if (b.shadowRes > 0) d.push('SHADER_SHADOWS', `SHADER_PCF_TAPS ${b.pcfTaps}`);
  if (b.shafts > 0) d.push(`SHADER_SHAFTS ${b.shafts}`);
  if (b.waves) d.push('SHADER_WAVES');
  if (b.sway) d.push('SHADER_SWAY');
  if (b.waterLook) d.push('SHADER_WATER_LOOK');
  return d;
}

// The tier to offer when the game runs too slowly. Off has nothing lower.
export function lowerTier(tier) {
  const i = TIER_NAMES.indexOf(tier);
  return i > 0 ? TIER_NAMES[i - 1] : null;
}

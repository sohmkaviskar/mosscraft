// JavaScript mirror of the colour maths in the final shader (src/gfx/glsl/post.js). The GPU code
// uses the same expressions; keeping a copy here lets node --test check the properties that matter
// (black stays black, output stays in range, brighter input never gives darker output).

// Soft shoulder: values up to K pass through unchanged, brighter values roll off smoothly towards 1.
// Continuous with a continuous slope at K, never reaches 1.
export const TONE_KNEE = 0.85;

export function toneMap(x, exposure = 1) {
  const e = x * exposure;
  const K = TONE_KNEE;
  return Math.min(e, K) + (1 - K) * (1 - Math.exp(-Math.max(e - K, 0) / (1 - K)));
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// contrast pivots around mid-grey; saturation blends between the luma and the colour
export function grade(rgb, { contrast, saturation }) {
  const c = rgb.map((v) => (v - 0.5) * contrast + 0.5);
  const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return c.map((v) => clamp01(l + (v - l) * saturation));
}

// darkens towards the corners; d is the distance from the screen centre in 0..~0.707 units
export function vignette(d, strength) {
  const t = clamp01((d * 1.4142 - 0.35) / (1 - 0.35));
  const s = t * t * (3 - 2 * t);
  return 1 - strength * s;
}

// the whole per-pixel chain without FXAA: scene (+ bloom) -> tone map -> grade
export function shadePixel(scene, bloom, look) {
  const mixed = scene.map((v, i) => v + (bloom ? bloom[i] * look.bloomStrength : 0));
  return grade(mixed.map((v) => toneMap(v, look.exposure)), look);
}

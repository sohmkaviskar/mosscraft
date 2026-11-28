import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIER_NAMES, PRESET_NAMES, TIERS, PRESETS, tierDefines, sanitizeShaderSettings, lowerTier, tierBudget,
} from '../src/gfx/tiers.js';

test('Off produces no defines for any look', () => {
  for (const p of PRESET_NAMES) assert.deepEqual(tierDefines('off', p), []);
});

test('unknown tiers produce no defines', () => {
  assert.deepEqual(tierDefines('ultra', 'vanilla'), []);
  assert.deepEqual(tierDefines(undefined, 'vanilla'), []);
});

test('every non-Off tier and look combination yields defines that start with SHADER_PIPELINE', () => {
  for (const t of TIER_NAMES.filter((n) => n !== 'off')) {
    for (const p of PRESET_NAMES) {
      const d = tierDefines(t, p);
      assert.equal(d[0], 'SHADER_PIPELINE');
      assert.equal(new Set(d).size, d.length, 'no duplicate defines');
    }
  }
});

test('the look never changes the defines (looks are uniforms, so switching never recompiles)', () => {
  for (const t of TIER_NAMES) assert.deepEqual(tierDefines(t, 'vanilla'), tierDefines(t, 'cinematic'));
});

test('Low has tone mapping and FXAA but no bloom, shadows or shafts', () => {
  const d = tierDefines('low').join('|');
  assert.match(d, /SHADER_FXAA/);
  assert.doesNotMatch(d, /BLOOM|SHADOWS|SHAFTS|WAVES|SWAY|WATER_LOOK/);
});

test('Medium adds bloom, shadows, waves, sway and the water look but no shafts', () => {
  const d = tierDefines('medium').join('|');
  assert.match(d, /SHADER_BLOOM_MIPS 4/);
  assert.match(d, /SHADER_SHADOWS/);
  assert.match(d, /SHADER_PCF_TAPS 4/);
  assert.match(d, /SHADER_WAVES/);
  assert.match(d, /SHADER_SWAY/);
  assert.match(d, /SHADER_WATER_LOOK/);
  assert.doesNotMatch(d, /SHAFTS/);
});

test('High adds light shafts', () => {
  assert.match(tierDefines('high').join('|'), /SHADER_SHAFTS 24/);
});

test('every cost is non-decreasing from Low to Medium to High', () => {
  for (const key of ['shadowRes', 'shadowDist', 'pcfTaps', 'bloomMips', 'shafts', 'scale']) {
    assert.ok(TIERS.low[key] <= TIERS.medium[key], `${key}: low <= medium`);
    assert.ok(TIERS.medium[key] <= TIERS.high[key], `${key}: medium <= high`);
  }
});

test('render scale is always between 0.5 and 1', () => {
  for (const t of TIER_NAMES) assert.ok(TIERS[t].scale >= 0.5 && TIERS[t].scale <= 1);
});

test('both looks use exactly the same parameter names', () => {
  assert.deepEqual(Object.keys(PRESETS.vanilla).sort(), Object.keys(PRESETS.cinematic).sort());
});

test('Cinematic is stronger than Vanilla Plus on bloom, vignette and contrast', () => {
  for (const k of ['bloomStrength', 'vignette', 'contrast']) assert.ok(PRESETS.cinematic[k] > PRESETS.vanilla[k], k);
});

test('all look values are finite numbers in a sane range', () => {
  for (const p of PRESET_NAMES) {
    for (const [k, v] of Object.entries(PRESETS[p])) {
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 3, `${p}.${k} = ${v}`);
    }
  }
});

test('sanitizeShaderSettings keeps valid values', () => {
  assert.deepEqual(sanitizeShaderSettings({ shaderTier: 'high', shaderPreset: 'cinematic' }), { shaderTier: 'high', shaderPreset: 'cinematic' });
});

test('sanitizeShaderSettings falls back to Off and Vanilla Plus for missing or invalid values', () => {
  const def = { shaderTier: 'off', shaderPreset: 'vanilla' };
  assert.deepEqual(sanitizeShaderSettings({}), def);
  assert.deepEqual(sanitizeShaderSettings(undefined), def);
  assert.deepEqual(sanitizeShaderSettings({ shaderTier: 'ultra', shaderPreset: 7 }), def);
  assert.deepEqual(sanitizeShaderSettings({ shaderTier: null, shaderPreset: '' }), def);
});

test('lowerTier steps down one at a time and Off has nothing lower', () => {
  assert.equal(lowerTier('high'), 'medium');
  assert.equal(lowerTier('medium'), 'low');
  assert.equal(lowerTier('low'), 'off');
  assert.equal(lowerTier('off'), null);
  assert.equal(lowerTier('nonsense'), null);
});

test('tierBudget falls back to Off for unknown tiers', () => {
  assert.equal(tierBudget('nope'), TIERS.off);
});

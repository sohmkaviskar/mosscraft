import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RT_TIERS, RT_LABELS, RT_BUDGETS, UPSCALER_MODES, UPSCALER_BUDGETS,
  isRtTier, isUpscaler, rtBudget, upscalerBudget,
} from '../src/gfx/tiers.js';
import { rtDefines, finalDefines, PASS_SOURCES } from '../src/gfx/pipeline.js';
import { RT_RESOLVE_FS, RT_DENOISE_FS } from '../src/gfx/glsl/rt.js';
import { buildBlockPaletteData, VOX_X, VOX_Y, VOX_Z, MAX_RT_LIGHTS } from '../src/gfx/voxel_rt.js';
import { POST_FS } from '../src/gfx/glsl/post.js';
import { buildPbrArrayData } from '../src/textures.js';
import { TEX, texId } from '../src/blocks.js';
import { OPTION_DEFAULTS, sanitizeOptions } from '../src/options.js';

test('RT_TIERS covers Off through Extreme with monotonically non-decreasing cost', () => {
  assert.deepEqual(RT_TIERS, ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme']);
  for (const t of RT_TIERS) {
    assert.ok(RT_LABELS[t]);
    assert.ok(RT_BUDGETS[t]);
    assert.equal(isRtTier(t), true);
  }
  assert.equal(isRtTier('godmode'), false);
  for (let i = 1; i < RT_TIERS.length; i++) {
    const prev = rtBudget(RT_TIERS[i - 1]);
    const cur = rtBudget(RT_TIERS[i]);
    assert.ok(cur.steps >= prev.steps);
    assert.ok(cur.giSamples >= prev.giSamples);
    assert.ok(cur.giRadius >= prev.giRadius);
  }
});

test('rtDefines configures SSR, SSGI, and temporal reprojection per tier', () => {
  assert.deepEqual(rtDefines('off'), []);
  const lite = rtDefines('lite');
  assert.ok(lite.some((d) => d.startsWith('SHADER_RT_STEPS ')));
  assert.ok(lite.some((d) => d.startsWith('SHADER_RT_GI ')));
  assert.ok(!lite.includes('SHADER_RT_SSR'));
  assert.ok(!lite.includes('SHADER_RT_TEMPORAL'));
  for (const t of ['low', 'medium', 'high', 'ultra', 'extreme']) {
    const d = rtDefines(t);
    assert.ok(d.includes('SHADER_RT_SSR'));
    assert.ok(d.includes('SHADER_RT_TEMPORAL'));
  }
});

test('CAS upscaler modes expose scaling and sharpening budgets and wire SHADER_CAS', () => {
  assert.deepEqual(UPSCALER_MODES, ['off', 'ultra_quality', 'quality', 'balanced', 'performance', 'ultra_perf']);
  for (const m of UPSCALER_MODES) {
    assert.equal(isUpscaler(m), true);
    const b = upscalerBudget(m);
    assert.ok(b.scale > 0 && b.scale <= 1);
  }
  const withCas = finalDefines('high', 'cinematic', true, false, false, 'quality');
  assert.ok(withCas.includes('SHADER_CAS'));
  const offCas = finalDefines('high', 'cinematic', true, false, false, 'off');
  assert.ok(!offCas.includes('SHADER_CAS'));
});

test('RT_RESOLVE_FS, RT_DENOISE_FS and POST_FS include DDA/godrays/SVGF/CAS/ACES symbols', () => {
  assert.ok(PASS_SOURCES.rt_resolve);
  assert.ok(PASS_SOURCES.rt_denoise);
  for (const sym of ['reconstructViewPos', 'traceSSR', 'traceVoxelDDA', 'computeVolumetricShafts', 'computeSSGI', 'u_reproj', 'u_gbuf', 'SHADER_RT_TEMPORAL']) {
    assert.ok(RT_RESOLVE_FS.includes(sym), `RT_RESOLVE_FS missing ${sym}`);
  }
  assert.ok(RT_DENOISE_FS.includes('u_step'));
  assert.ok(POST_FS.includes('SHADER_CAS'));
  assert.ok(POST_FS.includes('SHADER_ACES'));
  assert.ok(POST_FS.includes('u_casSharp'));
  const rtFinal = finalDefines('off', 'vanilla', true, false, false, 'off', true);
  assert.ok(rtFinal.includes('SHADER_ACES'));
  const pal = buildBlockPaletteData();
  assert.equal(pal.length, 2048 * 4);
  assert.equal(VOX_X, 96);
  assert.equal(VOX_Y, 96);
  assert.equal(VOX_Z, 96);
  assert.equal(MAX_RT_LIGHTS, 32);
});

test('OPTION_DEFAULTS keeps RT and upscaler off by default and sanitizes cleanly', () => {
  assert.equal(OPTION_DEFAULTS.rtTier, 'off');
  assert.equal(OPTION_DEFAULTS.upscaler, 'off');
  assert.equal(sanitizeOptions({ rtTier: 'extreme', upscaler: 'balanced' }).rtTier, 'extreme');
  assert.equal(sanitizeOptions({ rtTier: 'extreme', upscaler: 'balanced' }).upscaler, 'balanced');
  assert.equal(sanitizeOptions({ rtTier: 'bad', upscaler: 'nope' }).rtTier, 'off');
  assert.equal(sanitizeOptions({ rtTier: 'bad', upscaler: 'nope' }).upscaler, 'off');
});

test('buildPbrArrayData produces MER+Height RGBA data matching TEX layers', () => {
  const data = buildPbrArrayData();
  const stride = 16 * 16 * 4;
  assert.equal(data.length, TEX.length * stride);
  const ironOff = texId('iron_block') * stride;
  const glowOff = texId('glowstone') * stride;
  const waterOff = texId('water_0') * stride;
  assert.ok(data[ironOff] > 180, 'iron_block should be metallic');
  let maxGlow = 0;
  for (let i = 0; i < stride; i += 4) maxGlow = Math.max(maxGlow, data[glowOff + i + 1]);
  assert.ok(maxGlow > 80, 'glowstone should have emissive pixels');
  assert.ok(data[waterOff + 2] < 30, 'water_0 should have low roughness');
});

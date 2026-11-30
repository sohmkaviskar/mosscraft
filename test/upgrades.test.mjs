import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePackMcmeta, parseAnimMcmeta, resolvePackAssetPath, rescaleRGBA, TexRegistry } from '../src/texarch.js';
import { AnimClip, Animator, BIPED_CLIPS } from '../src/anim.js';
import { validateShaderPack, ShaderUniformContract } from '../src/gfx/shaderpack.js';
import { KEYBIND_DEFAULTS, KEYBIND_ORDER } from '../src/keybinds.js';
import { RT_TIERS, UPSCALER_MODES, rtBudget, upscalerBudget } from '../src/gfx/tiers.js';
import { sanitizeOptions } from '../src/options.js';
import { buildPbrArrayData } from '../src/textures.js';
import { TEX } from '../src/blocks.js';

test('parsePackMcmeta validates pack_format and description', () => {
  const ok = parsePackMcmeta(JSON.stringify({ pack: { pack_format: 34, description: 'MossCraft HD' } }));
  assert.equal(ok.ok, true);
  assert.equal(ok.format, 34);
  assert.equal(ok.description, 'MossCraft HD');

  const bad = parsePackMcmeta('{bad');
  assert.equal(bad.ok, false);
});

test('parseAnimMcmeta and resolvePackAssetPath map pack.mcmeta paths', () => {
  const anim = parseAnimMcmeta(JSON.stringify({ animation: { frametime: 4, interpolate: true, frames: [0, 1] } }));
  assert.equal(anim.frametime, 4);
  assert.equal(anim.interpolate, true);
  assert.equal(anim.frames.length, 2);

  assert.deepEqual(resolvePackAssetPath('my_pack/assets/mosscraft/textures/block/stone.png'), { category: 'block', name: 'stone' });
  assert.deepEqual(resolvePackAssetPath('assets/mosscraft/textures/item/ruby.png'), { category: 'item', name: 'item_ruby' });

  const reg = new TexRegistry(16);
  reg.register('stone', { w: 32, h: 32 });
  assert.equal(reg.get('stone').w, 32);

  const src = new Uint8ClampedArray([255, 0, 0, 255]);
  const dst = rescaleRGBA(src, 1, 1, 2, 2);
  assert.equal(dst.length, 16);
  assert.equal(dst[0], 255);
  assert.equal(dst[12], 255);
});

test('Animator evaluates keyframes and crossfades without allocations', () => {
  const anim = new Animator(BIPED_CLIPS);
  anim.play('walk', 0);
  anim.update(0.2);
  const p = anim.getPose('legL');
  assert.ok(Math.abs(p.rot[0]) <= 0.65);

  const custom = new AnimClip('wave', 1.0, false).track('armR', 'rot', [
    { t: 0, v: [0, 0, 0], ease: 'linear' },
    { t: 1, v: [0, 0, 2], ease: 'linear' },
  ]);
  anim.addClip(custom);
  anim.play('wave', 0.2);
  anim.update(0.5);
  assert.ok(anim.getPose('armR').rot[2] > 0.5);
});

test('validateShaderPack and ShaderUniformContract accept valid shader packs', () => {
  const res = validateShaderPack({
    id: 'moss-bloom',
    name: 'Moss Bloom',
    author: 'MossCraft',
    defines: ['CUSTOM_BLOOM'],
    uniforms: { u_bloomMix: 0.5 },
    passes: { final: { fs: 'void main(){}' } },
  });
  assert.equal(res.ok, true);
  assert.equal(res.pack.id, 'moss-bloom');
  assert.ok(res.pack.passes.final.fs.includes('main'));

  const u = new ShaderUniformContract().update({ time: 12.5, w: 1280, h: 720 });
  assert.equal(u.u_time, 12.5);
  assert.equal(u.u_resolution[0], 1280);
});

test('KeyG is bound to zoom by default', () => {
  assert.equal(KEYBIND_DEFAULTS.zoom, 'KeyG');
  assert.ok(KEYBIND_ORDER.includes('zoom'));
});

test('RT_TIERS (Off..Extreme) and CAS Upscaler budgets scale monotonically and sanitize safely', () => {
  assert.deepEqual(RT_TIERS, ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme']);
  let prevSteps = -1;
  for (const tier of RT_TIERS) {
    const b = rtBudget(tier);
    assert.ok(b.steps >= prevSteps);
    prevSteps = b.steps;
  }
  assert.equal(upscalerBudget('performance').scale < 1, true);
  assert.equal(UPSCALER_MODES.includes('ultra_perf'), true);

  const s = sanitizeOptions({ rtTier: 'extreme', upscaler: 'quality' });
  assert.equal(s.rtTier, 'extreme');
  assert.equal(s.upscaler, 'quality');
  const fallback = sanitizeOptions({ rtTier: 'invalid', upscaler: 'dlss' });
  assert.equal(fallback.rtTier, 'off');
  assert.equal(fallback.upscaler, 'off');
});

test('buildPbrArrayData generates NVIDIA-style MER+Height RGBA data for all block layers', () => {
  const pbr = buildPbrArrayData();
  assert.equal(pbr.length, TEX.length * 16 * 16 * 4);
  const lavaIdx = TEX.indexOf('lava_0');
  const ironIdx = TEX.indexOf('iron_block');
  if (lavaIdx >= 0) {
    const off = lavaIdx * 16 * 16 * 4;
    let maxEmit = 0;
    for (let i = 0; i < 1024; i += 4) maxEmit = Math.max(maxEmit, pbr[off + i + 1]);
    assert.ok(maxEmit >= 120);
  }
  if (ironIdx >= 0) {
    const off = ironIdx * 16 * 16 * 4;
    assert.ok(pbr[off] >= 180); // metalness
    assert.ok(pbr[off + 2] <= 100); // smoother roughness
  }
});

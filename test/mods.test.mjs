import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODS, RESOURCE_PACKS, SHADER_PACKS, filterMods, isModEnabled, activeShaderPackId, applyShaderPack } from '../src/mods.js';
import { OPTION_DEFAULTS, sanitizeOptions } from '../src/options.js';

test('MODS, RESOURCE_PACKS, and SHADER_PACKS contain expected entries', () => {
  assert.ok(MODS.some((m) => m.id === 'modmenu'));
  assert.ok(MODS.some((m) => m.id === 'ferrite-core'));
  assert.ok(MODS.some((m) => m.id === 'better-3d-books'));
  assert.ok(RESOURCE_PACKS.some((p) => p.id === 'better-3d-books'));
  assert.ok(RESOURCE_PACKS.some((p) => p.id === 'moss-procedural'));
  assert.ok(SHADER_PACKS.some((p) => p.id === 'moss-shader'));
  assert.ok(SHADER_PACKS.some((p) => p.id === 'high-vanilla'));
  assert.equal(SHADER_PACKS.filter((p) => p.rtTier).length, 1);
});

test('filterMods filters by query and category', () => {
  const perf = filterMods('', 'performance');
  assert.ok(perf.length >= 2);
  assert.ok(perf.every((m) => m.category === 'performance'));

  const books = filterMods('3d books', 'all');
  assert.equal(books.length, 1);
  assert.equal(books[0].id, 'better-3d-books');
});

test('isModEnabled respects required flags and toggleable setting keys', () => {
  const core = MODS.find((m) => m.id === 'mosscraft-core');
  const books = MODS.find((m) => m.id === 'better-3d-books');
  assert.equal(isModEnabled(core, { modBetterBooks: false }), true);
  assert.equal(isModEnabled(books, { modBetterBooks: true }), true);
  assert.equal(isModEnabled(books, { modBetterBooks: false }), false);
});

test('activeShaderPackId and applyShaderPack round-trip shader settings', () => {
  const s = { shaderTier: 'off', shaderPreset: 'vanilla', rtTier: 'off' };
  assert.equal(activeShaderPackId(s), 'off-vanilla');
  assert.equal(applyShaderPack(s, 'moss-shader'), true);
  assert.equal(s.rtTier, 'high');
  assert.equal(activeShaderPackId(s), 'moss-shader');
  assert.equal(applyShaderPack(s, 'high-vanilla'), true);
  assert.equal(s.shaderTier, 'high');
  assert.equal(s.rtTier, 'off');
  assert.equal(activeShaderPackId(s), 'high-vanilla');
  assert.equal(applyShaderPack(s, 'nonexistent'), false);
});

test('sanitizeOptions preserves mod and resource pack toggles', () => {
  const s = sanitizeOptions({ modBetterBooks: false, modSeasons: false, modWeather: true, modSounds: false, modPhotoMode: false });
  assert.equal(s.modBetterBooks, false);
  assert.equal(s.modSeasons, false);
  assert.equal(s.modWeather, true);
  assert.equal(s.modSounds, false);
  assert.equal(s.modPhotoMode, false);
  assert.equal(OPTION_DEFAULTS.modBetterBooks, true);
});

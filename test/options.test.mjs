import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPTION_DEFAULTS, sanitizeOptions, nearest, frameGate, FPS_CAPS, AUTOSAVE_SECONDS, PARTICLE_KEEP, CROSSHAIR_SCALE,
  CROSSHAIR_NAMES, PARTICLE_NAMES, FOG_START,
} from '../src/options.js';

test('defaults keep today\'s behaviour (no cap, full resolution, all particles, normal fog)', () => {
  assert.equal(OPTION_DEFAULTS.maxFps, 0);
  assert.equal(OPTION_DEFAULTS.renderScale, 1);
  assert.equal(OPTION_DEFAULTS.particles, 2);
  assert.equal(OPTION_DEFAULTS.fogFar, false);
  assert.equal(OPTION_DEFAULTS.autosave, 45);
  assert.equal(OPTION_DEFAULTS.showHand, true);
  assert.equal(OPTION_DEFAULTS.hurtTilt, true);
  assert.equal(FOG_START.normal, 0.68);
});

test('sanitizing the defaults changes nothing', () => {
  assert.deepEqual(sanitizeOptions(OPTION_DEFAULTS), { ...OPTION_DEFAULTS });
});

test('missing, null and garbage values fall back to the defaults', () => {
  assert.deepEqual(sanitizeOptions(undefined), { ...OPTION_DEFAULTS });
  assert.deepEqual(sanitizeOptions({}), { ...OPTION_DEFAULTS });
  assert.deepEqual(sanitizeOptions({ maxFps: 'fast', renderScale: NaN, particles: 9, fogFar: 'yes', showFps: 1, invertY: null, autosave: Infinity, showHand: 0, hurtTilt: 'no', crosshair: -1 }), { ...OPTION_DEFAULTS });
});

test('valid values are kept', () => {
  const s = {
    maxFps: 144, renderScale: 0.75, particles: 0, fogFar: true, showFps: true, invertY: true, autosave: 120,
    showHand: false, hurtTilt: false, crosshair: 3, colorExposure: 1.2, colorContrast: 1.1, colorSaturation: 1.3, colorWarmth: 0.1,
    modBetterBooks: false, modSeasons: false, modWeather: false,
    modSounds: false, modPhotoMode: false, photoDefaultScale: 2, photoGuide: 'thirds',
    rtTier: 'high', upscaler: 'quality',
  };
  assert.deepEqual(sanitizeOptions(s), s);
});

test('numbers snap to the nearest allowed value', () => {
  assert.equal(sanitizeOptions({ maxFps: 100 }).maxFps, 90);
  assert.equal(sanitizeOptions({ maxFps: 61 }).maxFps, 60);
  assert.equal(sanitizeOptions({ autosave: 50 }).autosave, 45);
  assert.equal(sanitizeOptions({ autosave: 1 }).autosave, 15);
});

test('render scale is limited to 50%..100% in 5% steps', () => {
  assert.equal(sanitizeOptions({ renderScale: 0.1 }).renderScale, 0.5);
  assert.equal(sanitizeOptions({ renderScale: 7 }).renderScale, 1);
  assert.equal(sanitizeOptions({ renderScale: 0.77 }).renderScale, 0.75);
  assert.equal(sanitizeOptions({ renderScale: 0.83 }).renderScale, 0.85);
});

test('every allowed list is sorted and the defaults are members', () => {
  for (const list of [FPS_CAPS, AUTOSAVE_SECONDS]) assert.deepEqual([...list], [...list].sort((a, b) => a - b));
  assert.ok(FPS_CAPS.includes(OPTION_DEFAULTS.maxFps));
  assert.ok(AUTOSAVE_SECONDS.includes(OPTION_DEFAULTS.autosave));
});

test('particle and crosshair tables line up with their names', () => {
  assert.equal(PARTICLE_KEEP.length, PARTICLE_NAMES.length);
  assert.equal(CROSSHAIR_SCALE.length, CROSSHAIR_NAMES.length);
  assert.equal(PARTICLE_KEEP[PARTICLE_KEEP.length - 1], 1);   // "All" keeps everything
  assert.equal(CROSSHAIR_SCALE[0], 0);                         // "Off" hides it
  assert.equal(CROSSHAIR_SCALE[OPTION_DEFAULTS.crosshair], 1); // default is today's size
  for (let i = 1; i < PARTICLE_KEEP.length; i++) assert.ok(PARTICLE_KEEP[i] > PARTICLE_KEEP[i - 1]);
});

test('fog starts later when "far" is chosen but always before the end', () => {
  assert.ok(FOG_START.far > FOG_START.normal);
  assert.ok(FOG_START.far < 1);
});

test('nearest handles ties and bad input', () => {
  assert.equal(nearest([0, 10], 4, 7), 0);
  assert.equal(nearest([0, 10], 'x', 7), 7);
  assert.equal(nearest([0, 10], NaN, 7), 7);
});

test('frameGate: no cap draws every frame', () => {
  assert.equal(frameGate(100, 99.9, 0), true);
  assert.equal(frameGate(100, 100, 0), true);
});

test('frameGate: a 60 fps cap lets a 16.7 ms display frame through but skips a 8.3 ms one', () => {
  assert.equal(frameGate(16.7, 0, 60), true);
  assert.equal(frameGate(8.3, 0, 60), false);
});

test('frameGate: a 30 fps cap on a 60 Hz display draws every second frame', () => {
  let last = 0, drawn = 0;
  for (let i = 1; i <= 60; i++) {
    const now = i * (1000 / 60);
    if (frameGate(now, last, 30)) { drawn++; last = now; }
  }
  assert.ok(drawn >= 29 && drawn <= 31, `drew ${drawn} of 60`);
});

test('frameGate: a cap above the display rate changes nothing', () => {
  let last = 0, drawn = 0;
  for (let i = 1; i <= 60; i++) {
    const now = i * (1000 / 60);
    if (frameGate(now, last, 240)) { drawn++; last = now; }
  }
  assert.equal(drawn, 60);
});

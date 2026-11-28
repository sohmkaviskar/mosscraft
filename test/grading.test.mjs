import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneMap, grade, vignette, shadePixel, TONE_KNEE } from '../src/gfx/grading.js';
import { PRESETS, PRESET_NAMES } from '../src/gfx/tiers.js';
import { withDefines } from '../src/gfx/glslutil.js';

// a deterministic spread of inputs, from 0 through well above 1 (bloom can push values past 1)
const samples = [0, 1e-6, 0.01, 0.1, 0.25, 0.5, 0.7, 0.84, 0.85, 0.86, 1, 1.5, 2, 5, 20, 1000];

test('tone mapper: zero maps to zero for every look', () => {
  for (const p of PRESET_NAMES) assert.equal(toneMap(0, PRESETS[p].exposure), 0);
});

test('tone mapper: output stays within 0..1 for every finite non-negative input', () => {
  for (const p of PRESET_NAMES) {
    for (const x of samples) {
      const y = toneMap(x, PRESETS[p].exposure);
      assert.ok(y >= 0 && y <= 1, `${p}: toneMap(${x}) = ${y}`);
    }
  }
});

test('tone mapper: never decreases as the input rises', () => {
  for (const p of PRESET_NAMES) {
    let prev = -1;
    for (let x = 0; x <= 10; x += 0.01) {
      const y = toneMap(x, PRESETS[p].exposure);
      assert.ok(y >= prev - 1e-12, `${p}: dropped at ${x}`);
      prev = y;
    }
  }
});

test('tone mapper: values below the knee pass through unchanged at exposure 1', () => {
  for (const x of [0, 0.1, 0.5, TONE_KNEE]) assert.ok(Math.abs(toneMap(x, 1) - x) < 1e-12);
});

test('tone mapper: continuous at the knee', () => {
  const below = toneMap(TONE_KNEE - 1e-9, 1), above = toneMap(TONE_KNEE + 1e-9, 1);
  assert.ok(Math.abs(above - below) < 1e-6);
});

test('grade: output stays within 0..1 and black stays black', () => {
  for (const p of PRESET_NAMES) {
    assert.deepEqual(grade([0, 0, 0], PRESETS[p]), [0, 0, 0]);
    for (const a of samples.filter((s) => s <= 1)) {
      for (const c of grade([a, 1 - a, a / 2], PRESETS[p])) assert.ok(c >= 0 && c <= 1);
    }
  }
});

test('grade: contrast above 1 pushes values away from mid-grey', () => {
  const look = { contrast: 1.25, saturation: 1 };
  assert.ok(grade([0.7, 0.7, 0.7], look)[0] > 0.7);
  assert.ok(grade([0.3, 0.3, 0.3], look)[0] < 0.3);
  assert.ok(Math.abs(grade([0.5, 0.5, 0.5], look)[0] - 0.5) < 1e-12);
});

test('grade: saturation 0 gives grey', () => {
  const [r, g, b] = grade([0.9, 0.2, 0.4], { contrast: 1, saturation: 0 });
  assert.ok(Math.abs(r - g) < 1e-12 && Math.abs(g - b) < 1e-12);
});

test('vignette: no darkening at the centre, strongest in the corner, never negative', () => {
  assert.equal(vignette(0, 0.4), 1);
  assert.ok(vignette(0.7071, 0.4) < 1);
  assert.ok(vignette(0.7071, 0.4) >= 0);
  assert.ok(vignette(0.7071, 0.4) <= vignette(0.4, 0.4));
  assert.equal(vignette(0.7071, 0), 1);
});

test('shadePixel: black stays black even with bloom enabled', () => {
  for (const p of PRESET_NAMES) assert.deepEqual(shadePixel([0, 0, 0], [0, 0, 0], PRESETS[p]), [0, 0, 0]);
});

test('shadePixel: bloom never makes a pixel darker', () => {
  for (const p of PRESET_NAMES) {
    const base = shadePixel([0.6, 0.5, 0.4], null, PRESETS[p]);
    const lit = shadePixel([0.6, 0.5, 0.4], [0.8, 0.8, 0.8], PRESETS[p]);
    for (let i = 0; i < 3; i++) assert.ok(lit[i] >= base[i] - 1e-12);
  }
});

test('withDefines: no defines leaves the source untouched (this is why Off is unchanged)', () => {
  const src = '#version 300 es\nvoid main() {}\n';
  assert.equal(withDefines(src, []), src);
  assert.equal(withDefines(src, undefined), src);
});

test('withDefines: inserts the defines right after the version line', () => {
  const out = withDefines('#version 300 es\nprecision highp float;\n', ['A', 'B 4']);
  assert.equal(out, '#version 300 es\n#define A\n#define B 4\nprecision highp float;\n');
  assert.ok(out.startsWith('#version 300 es\n'));
});

test('withDefines: refuses a source that does not start with the version line', () => {
  assert.throws(() => withDefines('void main() {}', ['A']));
});

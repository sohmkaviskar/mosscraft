import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYBIND_DEFAULTS, KEYBIND_ORDER, KEYBIND_LABELS, sanitizeKeybinds, formatKeyCode } from '../src/keybinds.js';

test('every keybind in order has a default and label', () => {
  for (const k of KEYBIND_ORDER) {
    assert.ok(KEYBIND_DEFAULTS[k], `missing default for ${k}`);
    assert.ok(KEYBIND_LABELS[k], `missing label for ${k}`);
  }
});

test('sanitizeKeybinds preserves valid bindings and falls back on garbage', () => {
  const out = sanitizeKeybinds({ forward: 'KeyI', jump: '', screenshot: 123, bogus: 'KeyX' });
  assert.equal(out.forward, 'KeyI');
  assert.equal(out.jump, KEYBIND_DEFAULTS.jump);
  assert.equal(out.screenshot, KEYBIND_DEFAULTS.screenshot);
  assert.equal(out.bogus, undefined);
});

test('formatKeyCode formats common codes cleanly', () => {
  assert.equal(formatKeyCode('KeyW'), 'W');
  assert.equal(formatKeyCode('ShiftLeft'), 'L-Shift');
  assert.equal(formatKeyCode('Space'), 'Space');
});

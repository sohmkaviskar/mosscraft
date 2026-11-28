import test from 'node:test';
import assert from 'node:assert/strict';
import { rle, unrle, Save } from '../src/save.js';

test('rle and unrle round-trip arbitrary chunk data', () => {
  const size = 16 * 16 * 128;
  const src = new Uint8Array(size);
  src.fill(1, 0, 1000);
  src.fill(42, 1000, 1500);
  for (let i = 1500; i < 2000; i++) src[i] = i & 255;
  const encoded = rle(src);
  assert.ok(encoded.length < src.length, 'RLE should compress repetitive runs');
  const decoded = unrle(encoded, size);
  assert.deepEqual(decoded, src);
});

test('rle handles runs longer than 255 bytes', () => {
  const src = new Uint8Array(700).fill(7);
  const decoded = unrle(rle(src), 700);
  assert.deepEqual(decoded, src);
});

test('Save._fail notifies onError once per kind', () => {
  const s = new Save();
  const errs = [];
  s.onError = (msg) => errs.push(msg);
  s._fail('chunk', 'quota full', new Error('QuotaExceededError'));
  s._fail('chunk', 'quota full again', new Error('QuotaExceededError'));
  s._fail('world', 'world write failed', new Error('AbortError'));
  assert.equal(errs.length, 2);
  assert.equal(errs[0], 'quota full');
  assert.equal(errs[1], 'world write failed');
});

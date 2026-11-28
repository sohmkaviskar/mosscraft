import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bloomChain } from '../src/gfx/bloommath.js';
import { TIERS } from '../src/gfx/tiers.js';

test('level 0 is half the scene size, rounded down', () => {
  assert.deepEqual(bloomChain(1000, 600, 1), [{ width: 500, height: 300 }]);
  assert.deepEqual(bloomChain(1001, 601, 1), [{ width: 500, height: 300 }]);
});

test('every level is half of the previous one, rounded down', () => {
  const chain = bloomChain(1920, 1080, 6);
  assert.equal(chain.length, 6);
  for (let i = 1; i < chain.length; i++) {
    assert.equal(chain[i].width, Math.max(1, Math.floor(chain[i - 1].width / 2)));
    assert.equal(chain[i].height, Math.max(1, Math.floor(chain[i - 1].height / 2)));
  }
});

test('no level is ever smaller than one pixel', () => {
  for (const [w, h] of [[1, 1], [2, 2], [3, 5], [64, 8], [8, 64]]) {
    for (const l of bloomChain(w, h, 8)) assert.ok(l.width >= 1 && l.height >= 1, `${w}x${h}`);
  }
});

test('level 0 is never larger than half the scene (or 1 pixel)', () => {
  for (const [w, h] of [[1920, 1080], [2160, 1620], [640, 360], [1, 1], [7, 3]]) {
    const [first] = bloomChain(w, h, 3);
    assert.ok(first.width <= Math.max(1, w / 2));
    assert.ok(first.height <= Math.max(1, h / 2));
  }
});

test('zero levels gives an empty chain', () => {
  assert.deepEqual(bloomChain(1920, 1080, 0), []);
});

test('the tier mip counts give chains that fit a 1264x681 scene', () => {
  for (const t of ['medium', 'high']) {
    const chain = bloomChain(1264, 681, TIERS[t].bloomMips);
    assert.equal(chain.length, TIERS[t].bloomMips);
  }
});

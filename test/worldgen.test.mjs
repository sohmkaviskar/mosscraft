import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldGen } from '../src/worldgen.js';
import { B, CH, WH } from '../src/blocks.js';

test('WorldGen is deterministic for the same seed and chunk coordinates', () => {
  const g1 = new WorldGen(123456);
  const g2 = new WorldGen(123456);
  const c1 = g1.generate(0, 0);
  const c2 = g2.generate(0, 0);
  assert.equal(c1.blocks.length, CH * CH * WH);
  assert.deepEqual(c1.blocks, c2.blocks);
  assert.deepEqual(c1.meta, c2.meta);
});

test('WorldGen places bedrock at y=0 and air at sky top', () => {
  const g = new WorldGen(98765);
  const { blocks } = g.generate(1, -2);
  for (let x = 0; x < CH; x++) {
    for (let z = 0; z < CH; z++) {
      const idx0 = (x * CH + z) * WH + 0;
      const idxTop = (x * CH + z) * WH + (WH - 1);
      assert.equal(blocks[idx0], B.BEDROCK);
      assert.equal(blocks[idxTop], 0);
    }
  }
});

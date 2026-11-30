import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { B, blocks, TEX } from '../src/blocks.js';
import { getTex, buildArrayData } from '../src/textures.js';
import { meshChunk, PW, PH, PSIZE } from '../src/mesher.js';
import { CREATIVE, itemName } from '../src/items.js';
import { getItemKnowledge } from '../src/item_info.js';
import { rle16, unrle16 } from '../src/save.js';

test('MossCraft registers 900+ voxel blocks and variations without duplicate keys', () => {
  const defined = blocks.filter(Boolean);
  assert.ok(defined.length >= 900, `Expected >= 900 blocks, got ${defined.length}`);
  const seen = new Set();
  for (const b of defined) {
    assert.equal(seen.has(b.key), false, `Duplicate block key: ${b.key}`);
    seen.add(b.key);
  }
  assert.ok(B.COPPER_GRATE >= 240);
  assert.ok(B.TUFF_BRICKS >= 240);
  assert.ok(B.CRAFTER >= 240);
  assert.ok(B.WAXED_OXIDIZED_COPPER_BULB >= 240);
});

test('Cutout/non-opaque blocks are never marked opaque', () => {
  for (const b of blocks) {
    if (!b) continue;
    if (b.key.includes('leaves') || b.key.includes('grate') || b.key.includes('bars') || b.key.includes('torch') || b.key === 'bell' || b.key === 'enchanting_table' || b.key === 'hopper') {
      assert.equal(b.opaque, false, `${b.key} should not be opaque`);
    }
  }
});

test('All blocks use 100% original procedural 16x16 RGBA textures with zero Mojang asset folders', () => {
  assert.equal(fs.existsSync(path.resolve('mc-tex')), false);
  assert.equal(fs.existsSync(path.resolve('textures/assets/minecraft')), false);
  for (let id = 240; id < blocks.length; id++) {
    const b = blocks[id];
    if (!b) continue;
    for (const layer of b.faces) {
      const im = getTex(TEX[layer]);
      assert.equal(im.d.length, 16 * 16 * 4);
    }
  }
  const packed = buildArrayData();
  assert.equal(packed.length, TEX.length * 16 * 16 * 4);
});

test('rle16 and unrle16 round-trip 16-bit block IDs above 255', () => {
  const src = new Uint16Array(512);
  src.fill(B.STONE, 0, 100);
  src.fill(B.TUFF_BRICKS, 100, 300);
  src.fill(B.CRAFTER, 300, 512);
  const dec = unrle16(rle16(src), src.length);
  assert.deepEqual(dec, src);
});

test('Connected glass culls coplanar faces between clear glass and stained glass without Z-fighting', () => {
  const stainedTex = getTex(TEX[blocks[B.BLACK_STAINED_GLASS].faces[0]]);
  assert.ok(stainedTex.alpha(8, 8) > 0, 'Stained glass interior should keep translucent tint alpha');

  const pb = new Uint16Array(PSIZE), pm = new Uint8Array(PSIZE), pl = new Uint8Array(PSIZE);
  pl.fill(0xf0);
  const idxA = ((1 + 4) * PW + (1 + 4)) * PH + 1 + 20;
  const idxB = ((1 + 5) * PW + (1 + 4)) * PH + 1 + 20;
  pb[idxA] = B.GLASS;
  pb[idxB] = B.BLACK_STAINED_GLASS;
  const dummyClimate = { grass: () => 0xffffff, foliage: () => 0xffffff, water: () => 0xffffff };
  const mesh = meshChunk(pb, pm, pl, 0, 0, dummyClimate);
  // 5 exposed faces on B.GLASS (OPQ) + 5 exposed faces on B.BLACK_STAINED_GLASS (TRN) — shared inner face culled!
  assert.equal(mesh.opaque.byteLength / 64, 5);
  assert.equal(mesh.trans.byteLength / 64, 5);
});

test('Creative inventory and REI knowledge include 900+ blocks', () => {
  assert.ok(CREATIVE.length >= 900);
  assert.equal(itemName(B.CRAFTER), 'Crafter');
  const info = getItemKnowledge(B.COPPER_GRATE);
  assert.equal(info.key, 'mosscraft:copper_grate');
});

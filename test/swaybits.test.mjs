import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWAY, packFlags, unpackAnim, unpackNomip, unpackSway, unpackFreeEnd } from '../src/gfx/swaybits.js';

test('the old animation and no-mipmap bits survive any sway data', () => {
  for (let anim = 0; anim < 4; anim++) {
    for (const nomip of [false, true]) {
      for (const sway of [SWAY.NONE, SWAY.WATER, SWAY.LEAF, SWAY.PLANT]) {
        for (const free of [false, true]) {
          const f = packFlags(anim, nomip, sway, free);
          assert.equal(unpackAnim(f), anim);
          assert.equal(unpackNomip(f), nomip);
          assert.equal(unpackSway(f), sway);
          assert.equal(unpackFreeEnd(f), free);
          assert.ok(f >= 0 && f <= 255);
        }
      }
    }
  }
});

test('without sway data the byte equals the old encoding (anim | 4 for no-mip)', () => {
  for (let anim = 0; anim < 4; anim++) {
    assert.equal(packFlags(anim, false), anim);
    assert.equal(packFlags(anim, true), anim | 4);
  }
});

test('reserved bits 6-7 are never set', () => {
  for (let a = 0; a < 4; a++) for (const s of [0, 1, 2, 3]) assert.equal(packFlags(a, true, s, true) & 0xc0, 0);
});

test('the four sway types are distinct', () => {
  assert.equal(new Set(Object.values(SWAY)).size, 4);
});

test('the shader decode of bit 2 (mod(floor(f / 4), 2)) matches unpackNomip for every byte', () => {
  for (let f = 0; f < 256; f++) {
    const glsl = Math.floor(f / 4) % 2 === 1;
    assert.equal(glsl, unpackNomip(f), `flags ${f}`);
  }
});

test('the shader decode of the animation field (mod(f, 4)) matches unpackAnim for every byte', () => {
  for (let f = 0; f < 256; f++) assert.equal(f % 4, unpackAnim(f));
});

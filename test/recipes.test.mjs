import test from 'node:test';
import assert from 'node:assert/strict';
import { recipes, matchRecipe, SMELT, fuelTime, itemLight, I } from '../src/items.js';
import { B } from '../src/blocks.js';

test('recipes array contains shaped and shapeless crafting recipes', () => {
  assert.ok(recipes.length > 30);
  const planksMatch = matchRecipe([B.LOG, 0, 0, 0], 2);
  assert.ok(planksMatch);
  assert.equal(planksMatch.id, B.PLANKS);
  assert.equal(planksMatch.count, 4);

  // Shield recipe: W I W / W W W / 0 W 0
  const P = B.PLANKS;
  const shieldMatch = matchRecipe([
    P, I.IRON_INGOT, P,
    P, P, P,
    0, P, 0,
  ], 3);
  assert.ok(shieldMatch, 'shield recipe matches');
  assert.equal(shieldMatch.id, I.SHIELD);

  // Repeater recipe: T R T / S S S
  const repeaterMatch = matchRecipe([
    B.TORCH, I.REDSTONE, B.TORCH,
    B.STONE, B.STONE, B.STONE,
    0, 0, 0,
  ], 3);
  assert.ok(repeaterMatch, 'repeater recipe matches');
  assert.equal(repeaterMatch.id, B.REPEATER);
});

test('smelting and fuel tables return valid outputs', () => {
  assert.equal(SMELT.get(B.IRON_ORE), I.IRON_INGOT);
  assert.ok(fuelTime(I.COAL) > 0);
  assert.equal(fuelTime(B.STONE), 0);
});

test('itemLight returns Light.md levels for light-emitting held items', () => {
  assert.equal(itemLight(B.TORCH), 14);
  assert.equal(itemLight(B.GLOWSTONE), 15);
  assert.equal(itemLight(B.JACK_O_LANTERN), 15);
  assert.equal(itemLight(I.LAVA_BUCKET), 15);
  assert.equal(itemLight(B.STONE), 0);
  assert.equal(itemLight(0), 0);
});

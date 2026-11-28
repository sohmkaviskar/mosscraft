import { test } from 'node:test';
import assert from 'node:assert/strict';
import { B } from '../src/blocks.js';
import { I } from '../src/items.js';
import { getItemKnowledge } from '../src/item_info.js';

test('getItemKnowledge reports block hardness, tool, light, and uses', () => {
  const obs = getItemKnowledge(B.OBSIDIAN);
  assert.equal(obs.key, 'mosscraft:obsidian');
  assert.equal(obs.category, 'Block');
  assert.ok(obs.stats.some((s) => s.includes('Hardness: 50') && s.includes('Pickaxe')));
  assert.ok(obs.uses.some((u) => u.includes('Enchanting Table')));

  const glow = getItemKnowledge(B.GLOWSTONE);
  assert.equal(glow.category, 'Light Block');
  assert.ok(glow.stats.some((s) => s.includes('Block Light: 15')));
});

test('getItemKnowledge reports tool, fuel, and crafting source details', () => {
  const coal = getItemKnowledge(I.COAL);
  assert.equal(coal.category, 'Fuel / Material');
  assert.ok(coal.stats.some((s) => s.includes('Fuel: 8 items')));
  assert.ok(coal.uses.some((u) => u.includes('Torch')));

  const book = getItemKnowledge(I.BOOK);
  assert.ok(book.sources.some((s) => s.includes('Paper') && s.includes('Leather')));
  assert.ok(book.uses.some((u) => u.includes('Bookshelf')));

  const sword = getItemKnowledge(I.DIAMOND_SWORD, 10);
  assert.equal(sword.category, 'Weapon');
  assert.ok(sword.stats.some((s) => s.includes('Attack Damage')));
  assert.ok(sword.stats.some((s) => s.startsWith('Durability:')));
});

// Example Mod: registers ruby item, ruby_ore block, drop, crafting & smelting recipes
const rubyItem = fable.items.register({
  id: 'ruby',
  name: 'Ruby',
  texture: 'ruby',
  stack: 64,
});

const rubyOre = fable.blocks.register({
  id: 'ruby_ore',
  name: 'Ruby Ore',
  texture: 'ruby_ore',
  hardness: 3.0,
  tool: 'pickaxe',
  tier: 2,
  opaque: true,
  drops: { id: rubyItem, count: 1 },
});

const rubyBlock = fable.blocks.register({
  id: 'ruby_block',
  name: 'Block of Ruby',
  texture: 'ruby_block',
  hardness: 5.0,
  tool: 'pickaxe',
  tier: 2,
  opaque: true,
});

fable.recipes.shaped(rubyBlock, 1, ['RRR', 'RRR', 'RRR'], { R: rubyItem });
fable.recipes.shapeless(rubyItem, 9, [rubyBlock]);
fable.recipes.smelting(rubyOre, rubyItem);

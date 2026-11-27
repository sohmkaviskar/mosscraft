// REI-inspired Item & Block Knowledge Engine.
// Computes rich metadata (ID, category, block/tool/combat/fuel/light stats, crafting sources & uses)
// from blocks, items, recipes, and smelting tables without adding any extra HUD overlay.
import { blocks, BLOCK_CAP } from './blocks.js';
import { items, recipes, SMELT, fuelTime, itemLight, itemName } from './items.js';

const TOOL_LABEL = { pickaxe: 'Pickaxe', pick: 'Pickaxe', axe: 'Axe', shovel: 'Shovel', sword: 'Sword', shears: 'Shears', hoe: 'Hoe' };
const TIER_LABEL = ['Hand', 'Wood', 'Stone', 'Iron', 'Diamond', 'Netherite'];
const ARMOR_SLOT = ['Helmet', 'Chestplate', 'Leggings', 'Boots'];

let _srcIdx = null;
let _useIdx = null;

function _recipeIngredients(r) {
  const counts = new Map();
  const list = r.shapeless ? r.shapeless : r.grid;
  for (const cell of list) {
    if (!cell) continue;
    const id = Array.isArray(cell) ? cell[0] : cell;
    if (!id) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function _ensureIndex() {
  if (_srcIdx) return;
  _srcIdx = new Map();
  _useIdx = new Map();
  const push = (map, k, v) => {
    let arr = map.get(k);
    if (!arr) { arr = []; map.set(k, arr); }
    arr.push(v);
  };

  for (const r of recipes) {
    const counts = _recipeIngredients(r);
    const parts = [];
    for (const [id, n] of counts) {
      parts.push(n > 1 ? `${n}x ${itemName(id)}` : itemName(id));
      push(_useIdx, id, itemName(r.out));
    }
    if (parts.length) push(_srcIdx, r.out, `Craft: ${parts.join(' + ')}${r.count > 1 ? ` (-> ${r.count})` : ''}`);
  }
  for (const [inId, outId] of SMELT.entries()) {
    push(_srcIdx, outId, `Smelt: ${itemName(inId)}`);
    push(_useIdx, inId, `${itemName(outId)} (Smelt)`);
  }
}

export function getItemCategory(id) {
  const b = id < BLOCK_CAP ? blocks[id] : null;
  const d = items[id];
  if (!d) return 'Unknown';
  if (d.tool === 'sword') return 'Weapon';
  if (d.tool) return 'Tool';
  if (d.armor) return 'Armor';
  if (d.food) return 'Food';
  if (b) {
    if (b.emit > 0) return 'Light Block';
    if (b.fluid) return 'Fluid';
    if (!b.solid) return 'Decoration';
    return 'Block';
  }
  if (fuelTime(id) > 0) return 'Fuel / Material';
  return 'Material';
}

export function getItemKnowledge(id, dmg = 0) {
  _ensureIndex();
  const d = items[id];
  if (!d) return null;
  const b = id < BLOCK_CAP ? blocks[id] : null;
  const key = d.key ? `mosscraft:${d.key}` : `mosscraft:id_${id}`;
  const name = itemName(id);
  const category = getItemCategory(id);
  const stats = [];

  if (d.tool && d.dmg) stats.push(`+${d.dmg} Attack Damage`);
  if (d.tool && d.speed) stats.push(`Mining Speed: ${d.speed}x`);
  if (d.armor) stats.push(`+${d.armor.pts} Armor (${ARMOR_SLOT[d.armor.slot] || 'Gear'})`);
  if (d.food) stats.push(`Food: +${d.food.hunger / 2} hunger`);
  if (d.dur) stats.push(`Durability: ${Math.max(0, d.dur - (dmg || 0))} / ${d.dur}`);

  if (b) {
    if (b.hard < 0) stats.push('Unbreakable');
    else {
      const toolStr = b.tool ? (TOOL_LABEL[b.tool] || b.tool) : 'Any';
      const tierStr = b.level > 0 ? ` (${TIER_LABEL[b.level] || b.level}+${b.need ? ' req' : ''})` : '';
      stats.push(`Hardness: ${b.hard} | Tool: ${toolStr}${tierStr}`);
    }
    if (b.emit > 0) stats.push(`Block Light: ${b.emit}`);
    const tags = [];
    if (b.flammable) tags.push('Flammable');
    if (b.gravity) tags.push('Gravity');
    if (b.climb) tags.push('Climbable');
    if (b.transl) tags.push('Transparent');
    if (tags.length) stats.push(tags.join(' · '));
  }

  const heldLight = itemLight(id);
  if (heldLight > 0 && (!b || b.emit !== heldLight)) stats.push(`Held Light: ${heldLight}`);

  const fuel = fuelTime(id);
  if (fuel > 0) {
    const smelts = +(fuel / 200).toFixed(1);
    stats.push(`Fuel: ${smelts} item${smelts === 1 ? '' : 's'} (${Math.round(fuel / 20)}s)`);
  }

  const rawSources = _srcIdx.get(id) || [];
  const rawUses = _useIdx.get(id) || [];
  const sources = [...new Set(rawSources)];
  const uses = [...new Set(rawUses)];

  return { id, key, name, category, stats, sources, uses };
}

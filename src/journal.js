// Bestiary & Discovery Journal: tracks biomes visited, structures found, mob encounters/weaknesses, and recipes crafted.
import { BIOME } from './worldgen.js';
import { MOBS } from './mobs.js';
import { itemName, recipes } from './items.js';

export const BIOME_INFO = [
  { id: BIOME.PLAINS, name: 'Plains', desc: 'Open grasslands ideal for farming and building.' },
  { id: BIOME.FOREST, name: 'Forest', desc: 'Dense oak woods rich in timber and passive wildlife.' },
  { id: BIOME.BIRCH_FOREST, name: 'Birch Forest', desc: 'Bright groves of white-barked birch trees.' },
  { id: BIOME.TAIGA, name: 'Taiga', desc: 'Cool spruce forests bordering northern highlands.' },
  { id: BIOME.SNOWY_TUNDRA, name: 'Snowy Tundra', desc: 'Frozen plains where blizzards slow exposed travelers.' },
  { id: BIOME.SNOWY_TAIGA, name: 'Snowy Taiga', desc: 'Snow-dusted spruce woods prowled by Strays.' },
  { id: BIOME.DESERT, name: 'Desert', desc: 'Arid dunes home to Husks, cacti, and Desert Wells.' },
  { id: BIOME.MOUNTAINS, name: 'Mountains', desc: 'Towering stone peaks concealing Watchtowers and coal.' },
  { id: BIOME.SWAMP, name: 'Swamp', desc: 'Murky wetlands where Slimes spawn at night.' },
  { id: BIOME.BEACH, name: 'Beach', desc: 'Sandy shores between land and sea.' },
  { id: BIOME.RIVER, name: 'River', desc: 'Flowing waterways cutting through continents.' },
  { id: BIOME.OCEAN, name: 'Ocean', desc: 'Deep cobalt seas best crossed by boat.' },
];

export const MOB_TIPS = {
  pig: 'Passive. Drops Porkchops; panics when struck.',
  cow: 'Passive. Drops Beef and Leather for early armor.',
  sheep: 'Passive. Shear for Wool without harming it.',
  chicken: 'Passive. Glides gently and drops Feathers for arrows.',
  zombie: 'Hostile. Burns in direct sunlight; weak to Shield + Sword.',
  husk: 'Hostile (Desert). Immune to sunlight!',
  skeleton: 'Hostile Archer. Burns in sunlight; block arrows with a Shield.',
  stray: 'Hostile Archer (Snow). Fires arrows in freezing biomes.',
  creeper: 'Explosive! Strikes from lightning supercharge its blast.',
  spider: 'Climbs walls; neutral in bright daylight unless provoked.',
  slime: 'Hostile (Swamp). Drops Slimeballs for Sticky Pistons.',
};

export const STRUCTURE_INFO = [
  { id: 'desert_well', name: 'Desert Well', desc: 'Sandstone oasis found in arid Deserts.' },
  { id: 'mossy_ruin', name: 'Mossy Ruins', desc: 'Ancient cobblestone remnants in Plains & Forests.' },
  { id: 'watchtower', name: 'Mountain Watchtower', desc: 'Tall stone-brick outposts atop Mountain peaks.' },
];

export function createJournalState(raw = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    biomes: Array.isArray(src.biomes) ? [...src.biomes] : [],
    structures: Array.isArray(src.structures) ? [...src.structures] : [],
    mobs: src.mobs && typeof src.mobs === 'object' ? { ...src.mobs } : {},
    recipes: Array.isArray(src.recipes) ? [...src.recipes] : [],
  };
}

export class JournalTracker {
  constructor(state = null, onUnlock = null) {
    this.state = createJournalState(state);
    this.onUnlock = onUnlock;
  }

  unlockBiome(biomeId) {
    if (this.state.biomes.includes(biomeId)) return false;
    this.state.biomes.push(biomeId);
    const info = BIOME_INFO.find((b) => b.id === biomeId);
    if (info && this.onUnlock) this.onUnlock(`Discovered Biome: ${info.name}`);
    return true;
  }

  unlockStructure(structId) {
    if (this.state.structures.includes(structId)) return false;
    this.state.structures.push(structId);
    const info = STRUCTURE_INFO.find((s) => s.id === structId);
    if (info && this.onUnlock) this.onUnlock(`Discovered Structure: ${info.name}`);
    return true;
  }

  recordMob(type, killed = false) {
    if (!MOBS[type]) return false;
    const prev = this.state.mobs[type];
    const first = !prev;
    const entry = prev ? { ...prev } : { seen: 0, killed: 0 };
    entry.seen++;
    if (killed) entry.killed++;
    this.state.mobs[type] = entry;
    if (first && this.onUnlock) this.onUnlock(`Bestiary Updated: ${type[0].toUpperCase() + type.slice(1)}`);
    return first;
  }

  unlockRecipe(outId) {
    if (!outId || this.state.recipes.includes(outId)) return false;
    this.state.recipes.push(outId);
    return true;
  }

  summary() {
    return {
      biomes: `${this.state.biomes.length}/${BIOME_INFO.length}`,
      mobs: `${Object.keys(this.state.mobs).length}/${Object.keys(MOBS).length}`,
      structures: `${this.state.structures.length}/${STRUCTURE_INFO.length}`,
      recipes: `${this.state.recipes.length}/${recipes.length}`,
      itemName,
    };
  }
}

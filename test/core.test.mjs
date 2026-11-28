import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus, Registry, TickQueue, createGameCore } from '../src/core/index.js';
import { I, maxStack } from '../src/items.js';
import { B, SOLID } from '../src/blocks.js';
import { World } from '../src/world.js';
import { Inventory } from '../src/player.js';
import { JournalTracker } from '../src/journal.js';
import { WorldGen, BIOME } from '../src/worldgen.js';
import { sampleSurface } from '../src/minimap.js';
import { itemSoundMat } from '../src/audio.js';

test('EventBus supports on, once, off, and emit', () => {
  const bus = new EventBus();
  const log = [];
  const unsub = bus.on('hit', (d) => log.push('on:' + d));
  bus.once('hit', (d) => log.push('once:' + d));

  assert.equal(bus.emit('hit', 1), 2);
  assert.equal(bus.emit('hit', 2), 1);
  unsub();
  assert.equal(bus.emit('hit', 3), 0);
  assert.deepEqual(log, ['on:1', 'once:1', 'on:2']);
});

test('Registry stores definitions and queries by tag', () => {
  const reg = new Registry('abilities');
  reg.register('dash', { tags: ['movement', 'stamina'], cost: 15 });
  reg.register('parry', { tags: ['combat', 'stamina'], window: 6 });

  assert.equal(reg.size, 2);
  assert.equal(reg.get('dash').cost, 15);
  assert.equal(reg.byTag('stamina').length, 2);
  assert.equal(reg.byTag('combat')[0].id, 'parry');
});

test('TickQueue deduplicates tasks and enforces per-step budget', () => {
  const tq = new TickQueue(2);
  let a = 0, b = 0, c = 0;
  tq.schedule('a', 1, () => a++);
  tq.schedule('a', 5, () => a += 10); // ignored because earlier task due at 1
  tq.schedule('b', 1, () => b++);
  tq.schedule('c', 1, () => c++);

  assert.equal(tq.step(), 2); // budget 2: runs a & b, defers c
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(c, 0);
  assert.equal(tq.step(), 1); // runs deferred c
  assert.equal(c, 1);
});

test('createGameCore initializes registries, events, and tickQueue', () => {
  const core = createGameCore();
  assert.ok(core.events instanceof EventBus);
  assert.ok(core.tickQueue instanceof TickQueue);
  assert.ok(core.registries.blocks instanceof Registry);
  assert.ok(core.registries.items instanceof Registry);
  assert.ok(core.registries.mobs instanceof Registry);
  assert.ok(core.registries.abilities instanceof Registry);
});

test('Shield is non-stackable (stack size 1)', () => {
  assert.equal(maxStack(I.SHIELD), 1);
});

test('Repeater loop in updateRedstone does not overflow stack and preserves facing', () => {
  const blocksMap = new Map();
  const metaMap = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const fakeWorld = {
    getBlock: (x, y, z) => blocksMap.get(key(x, y, z)) || 0,
    setBlock: (x, y, z, id, m = 0) => { blocksMap.set(key(x, y, z), id); metaMap.set(key(x, y, z), m); },
    getMeta: (x, y, z) => metaMap.get(key(x, y, z)) || 0,
    setMeta: (x, y, z, m) => { metaMap.set(key(x, y, z), m); },
    host: { sound() {}, spawnTNT() {} },
  };
  // Two repeaters pointing at each other: (0,10,0) facing +X (dir=3) and (1,10,0) facing -X (dir=1)
  fakeWorld.setBlock(0, 10, 0, B.REPEATER, 3);
  fakeWorld.setBlock(1, 10, 0, B.REPEATER, 1);

  World.prototype.updateRedstone.call(fakeWorld, -1, 10, 0, true);
  assert.equal(fakeWorld.getMeta(0, 10, 0) & 3, 3, 'repeater 0 direction preserved');
  assert.equal(fakeWorld.getMeta(1, 10, 0) & 3, 1, 'repeater 1 direction preserved');
  assert.equal(fakeWorld.getMeta(0, 10, 0) & 4, 4, 'repeater 0 powered bit set');

  World.prototype.updateRedstone.call(fakeWorld, -1, 10, 0, false);
  assert.equal(fakeWorld.getMeta(0, 10, 0) & 4, 0, 'repeater 0 unpowers cleanly');
});

test('Piston does not overwrite 13th solid block when push limit is exceeded', () => {
  const blocksMap = new Map();
  const metaMap = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const fakeWorld = {
    getBlock: (x, y, z) => blocksMap.get(key(x, y, z)) || 0,
    setBlock: (x, y, z, id, m = 0) => { blocksMap.set(key(x, y, z), id); metaMap.set(key(x, y, z), m); },
    getMeta: (x, y, z) => metaMap.get(key(x, y, z)) || 0,
    setMeta: (x, y, z, m) => { metaMap.set(key(x, y, z), m); },
    host: { sound() {}, spawnTNT() {} },
  };
  fakeWorld.setBlock(0, 10, 0, B.PISTON, 0); // pushes +Y
  for (let i = 1; i <= 13; i++) fakeWorld.setBlock(0, 10 + i, 0, B.STONE, 0);
  assert.equal(SOLID[B.STONE], 1);

  World.prototype.updateRedstone.call(fakeWorld, 0, 9, 0, true);
  assert.equal(fakeWorld.getBlock(0, 11, 0), B.STONE, 'piston did not extend past 12-block limit');
  assert.equal(fakeWorld.getBlock(0, 23, 0), B.STONE, '13th block remained intact');
});

test('Inventory initializes offhand slot and clear resets it', () => {
  const inv = new Inventory();
  assert.equal(inv.offhand.length, 1);
  assert.equal(inv.offhandItem(), null);
  inv.offhand[0] = { id: I.SHIELD, count: 1, dmg: 0 };
  assert.equal(inv.offhandItem().id, I.SHIELD);
  inv.clear();
  assert.equal(inv.offhandItem(), null);
});

test('JournalTracker tracks biomes, mobs, structures, and recipes', () => {
  const notices = [];
  const j = new JournalTracker(null, (m) => notices.push(m));
  assert.equal(j.unlockBiome(BIOME.FOREST), true);
  assert.equal(j.unlockBiome(BIOME.FOREST), false);
  assert.equal(j.recordMob('zombie', true), true);
  assert.equal(j.state.mobs.zombie.killed, 1);
  assert.equal(j.unlockStructure('watchtower'), true);
  assert.equal(j.unlockRecipe(I.SHIELD), true);
  assert.equal(notices.length, 3);
});

test('World.getSeason cycles across days and supports override', () => {
  const fake = { time: 0, seasonOverride: -1 };
  assert.equal(World.prototype.getSeason.call(fake).name, 'Spring');
  fake.time = 24000 * 3;
  assert.equal(World.prototype.getSeason.call(fake).name, 'Summer');
  fake.time = 24000 * 6;
  assert.equal(World.prototype.getSeason.call(fake).name, 'Autumn');
  fake.time = 24000 * 9;
  assert.equal(World.prototype.getSeason.call(fake).name, 'Winter');
  fake.seasonOverride = 2;
  assert.equal(World.prototype.getSeason.call(fake).name, 'Autumn');
});

test('sampleSurface fills unloaded columns deterministically from WorldGen', () => {
  const gen = new WorldGen(12345);
  const mockWorld = { isLoaded: () => false, gen };
  assert.equal(sampleSurface(mockWorld, 42, -17, false), null);
  const col = sampleSurface(mockWorld, 42, -17, true);
  assert.ok(col && col.y > 0 && col.id > 0);
});

test('itemSoundMat classifies items and blocks into acoustic material groups', () => {
  assert.equal(itemSoundMat({ key: 'iron_pickaxe', mat: 'iron' }), 'metal');
  assert.equal(itemSoundMat({ key: 'oak_planks' }), 'wood');
  assert.equal(itemSoundMat({ key: 'book' }), 'paper');
  assert.equal(itemSoundMat({ key: 'glass_bottle' }), 'glass');
  assert.equal(itemSoundMat({ key: 'cooked_beef' }), 'organic');
  assert.equal(itemSoundMat({ key: 'white_wool' }), 'cloth');
  assert.equal(itemSoundMat({ key: 'cobblestone' }), 'stone');
});

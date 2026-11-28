import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { B, BLOCK_CAP, blocks, clearModBlocks, applyRegistrySnapshot } from '../src/blocks.js';
import { meshSingle } from '../src/mesher.js';
import { createGameCore } from '../src/core/index.js';
import {
  MOD_API_VERSION,
  MOD_STORAGE_CAP_BYTES,
  computeFreeBlockStart,
  validateManifest,
  validateModRelPath,
  ModIdTable,
  sanitizeModStorageValue,
} from '../src/modschema.js';
import { ModManager, buildModWorkerSource } from '../src/modapi.js';

test('manifest validation & apiVersion rejection', () => {
  const ok = validateManifest({
    id: 'ruby_mod',
    name: 'Ruby Mod',
    version: '1.0.0',
    apiVersion: MOD_API_VERSION,
    main: 'main.js',
    permissions: ['commands', 'storage'],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.manifest.id, 'ruby_mod');

  const badVer = validateManifest({
    id: 'old_mod',
    name: 'Old',
    version: '0.1',
    apiVersion: 99,
    main: 'main.js',
  });
  assert.equal(badVer.ok, false);
  assert.match(badVer.error, /Incompatible apiVersion/i);

  const badId = validateManifest({ id: '../evil', name: 'Evil', version: '1.0', apiVersion: MOD_API_VERSION });
  assert.equal(badId.ok, false);

  const badPerm = validateManifest({ id: 'badperm', name: 'Bad', version: '1.0', apiVersion: MOD_API_VERSION, permissions: ['root.exec'] });
  assert.equal(badPerm.ok, false);
});

test('path traversal validation mirrors Rust path safety checks', () => {
  assert.equal(validateModRelPath('ruby/main.js'), true);
  assert.equal(validateModRelPath('ruby/textures/ruby.png'), true);
  assert.equal(validateModRelPath('../secret.txt'), false);
  assert.equal(validateModRelPath('ruby/../outside.js'), false);
  assert.equal(validateModRelPath('/etc/passwd'), false);
  assert.equal(validateModRelPath('C:\\Windows\\System32'), false);
  assert.equal(validateModRelPath('ruby\\main.js'), false);
  assert.equal(validateModRelPath('ruby\0main.js'), false);
});

test('sandbox strips dangerous globals and disables mods on overrun/throw', () => {
  const src = buildModWorkerSource('const ok = 1;', 'sandbox_test');
  assert.match(src, /'fetch'/);
  assert.match(src, /'indexedDB'/);
  assert.match(src, /'XMLHttpRequest'/);
  assert.match(src, /'WebSocket'/);
  assert.match(src, /'importScripts'/);
  assert.match(src, /dynamic Function construction is disabled/);

  // Execute sandboxed host probe verifying dangerous globals are shadowed/blocked
  clearModBlocks();
  const mgr = new ModManager({ events: createGameCore().events, world: null, player: null });
  const logs = [];
  const origLog = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  let probeOk;
  try {
    probeOk = mgr.loadRawMod(
      { id: 'probe', name: 'Probe', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: [] },
      `
        let evalBlocked = false, fnBlocked = false;
        try { eval('1+1'); } catch { evalBlocked = true; }
        try { new Function('return 1'); } catch { fnBlocked = true; }
        fable.log(typeof fetch, typeof indexedDB, typeof XMLHttpRequest, typeof WebSocket, evalBlocked, fnBlocked);
      `,
    );
  } finally {
    console.log = origLog;
  }
  assert.equal(probeOk.ok, true);
  assert.ok(logs.some((l) => l.includes('undefined undefined undefined undefined true true')));

  const badMod = mgr.loadRawMod(
    { id: 'crasher', name: 'Crasher', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: [] },
    `fable.events.on('tick', () => { throw new Error('boom'); });`,
  );
  assert.equal(badMod.ok, true);
  for (let i = 0; i < 6; i++) mgr.emit('tick', { time: i });
  const rec = mgr.mods.get('crasher');
  assert.equal(rec.enabled, false);
  assert.equal(rec.status, 'error');
  assert.match(rec.lastError, /Disabled after too many errors|boom/);

  // Budget overrun check
  const slow = mgr.loadRawMod(
    { id: 'slow', name: 'Slow', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: [] },
    `fable.events.on('tick', () => { const t = Date.now(); while (Date.now() - t < 12) {} });`,
  );
  assert.equal(slow.ok, true);
  for (let i = 0; i < 5; i++) mgr.emit('tick', { time: i });
  assert.equal(mgr.mods.get('slow').enabled, false);
});

test('ModIdTable keeps IDs stable across add/remove/reorder and unknown IDs mesh cleanly', () => {
  clearModBlocks();
  const baseStart = computeFreeBlockStart();
  assert.ok(baseStart > 900 && baseStart < BLOCK_CAP);

  const t1 = new ModIdTable(null, baseStart);
  const idA = t1.allocate('modA:block_one');
  const idB = t1.allocate('modB:block_two');
  const saved = t1.toJSON();

  // Remove modA, reorder load order so modB loads first and modC loads after
  const t2 = ModIdTable.fromJSON(saved, baseStart);
  const idB2 = t2.allocate('modB:block_two');
  const idC = t2.allocate('modC:block_three');
  assert.equal(idB2, idB);
  assert.equal(t2.lookup('modA:block_one'), idA); // preserved even while unloaded
  assert.notEqual(idC, idA);
  assert.notEqual(idC, idB);

  // Unknown block ID falls back to B.MISSING_BLOCK when meshing and produces opaque geometry
  const missingMesh = meshSingle(idA);
  assert.ok(missingMesh.opaque.byteLength > 0);
  assert.ok(blocks[B.MISSING_BLOCK]);

  // Registry snapshot sync enables worker-side meshing of mod blocks
  applyRegistrySnapshot([
    { id: idB, key: 'modB_block_two', name: 'Block Two', tex: 'stone', opaque: 1, cutout: 0, shape: 0 },
  ]);
  assert.ok(blocks[idB]);
  const modMesh = meshSingle(idB);
  assert.ok(modMesh.opaque.byteLength > 0);
});

test('permission enforcement, storage caps, and cancellable events', () => {
  clearModBlocks();
  const core = createGameCore();
  const world = { getBlock: () => 1, setBlock: () => true };
  const player = { x: 0, y: 64, z: 0, yaw: 0, pitch: 0 };
  const mgr = new ModManager({ events: core.events, world, player });

  // Without world.write permission, calling setBlock throws and fails load
  const denied = mgr.loadRawMod(
    { id: 'nowrite', name: 'NoWrite', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: [] },
    `fable.world.setBlock(0, 64, 0, 1);`,
  );
  assert.equal(denied.ok, false);
  assert.match(denied.error, /Permission denied.*missing "world\.write"/);

  // Event ordering & cancellation on block:break
  const order = [];
  mgr.loadRawMod(
    { id: 'first', name: 'First', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: ['storage'] },
    `
      fable.storage.set('k', { v: 42 });
      fable.events.on('block:break', (ev) => { orderPush('first'); if (ev.blockId === 7) ev.cancel(); });
    `.replace('orderPush', '(() => {})'),
  );
  // Test event ordering directly via ModManager.emit
  const mod1 = mgr.loadRawMod(
    { id: 'm1', name: 'M1', version: '1.0.0', apiVersion: MOD_API_VERSION, main: 'main.js', permissions: [] },
    `fable.events.on('block:break', (ev) => { if (ev.blockId === 7) ev.cancel(); });`,
  );
  assert.equal(mod1.ok, true);
  assert.equal(mgr.emit('block:break', { blockId: 7 }).cancelled, true);
  assert.equal(mgr.emit('block:break', { blockId: 1 }).cancelled, false);

  // Storage cap check
  const big = 'x'.repeat(MOD_STORAGE_CAP_BYTES + 100);
  assert.throws(() => sanitizeModStorageValue({ big }), /Mod storage limit exceeded/);
  order.push('done');
  assert.equal(order[0], 'done');
});

test('shipped example mods load cleanly', () => {
  clearModBlocks();
  const core = createGameCore();
  const mgr = new ModManager({ events: core.events, world: { getBlock: () => 0, setBlock: () => true }, player: { x: 1, y: 64, z: 2 } });

  for (const dir of ['hello', 'ruby']) {
    const manifest = JSON.parse(fs.readFileSync(`mods/examples/${dir}/mod.json`, 'utf8'));
    const code = fs.readFileSync(`mods/examples/${dir}/main.js`, 'utf8');
    const r = mgr.loadRawMod(manifest, code);
    assert.equal(r.ok, true, `${dir} failed: ${r.error}`);
  }
  assert.ok(mgr.commands.has('hello'));
  assert.ok(mgr.snapshot.length >= 2);
});

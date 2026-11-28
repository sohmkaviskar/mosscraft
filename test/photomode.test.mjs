import test from 'node:test';
import assert from 'node:assert/strict';
import {
  eulerToQuat,
  slerpQuat,
  evaluateCameraPath,
  sanitizeCameraPath,
  exportCameraPath,
  totalPathDuration,
  computeCoC,
  PHOTO_FILTERS,
  PhotoMode,
} from '../src/photomode.js';
import { finalDefines } from '../src/gfx/pipeline.js';

test('Catmull-Rom + quaternion slerp interpolate smoothly and hit endpoints', () => {
  const keys = [
    { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 70, duration: 2, easing: 'linear' },
    { x: 10, y: 74, z: 0, yaw: Math.PI / 2, pitch: 0.2, roll: 0.1, fov: 50, duration: 2, easing: 'linear' },
    { x: 20, y: 64, z: 10, yaw: Math.PI, pitch: -0.1, roll: 0, fov: 90, duration: 2, easing: 'linear' },
  ];
  assert.equal(totalPathDuration(keys, false), 4);
  assert.equal(totalPathDuration(keys, true), 6);

  const start = evaluateCameraPath(keys, 0, false);
  assert.ok(Math.abs(start.x - 0) < 1e-6 && Math.abs(start.y - 64) < 1e-6 && Math.abs(start.fov - 70) < 1e-6);

  const mid = evaluateCameraPath(keys, 2, false);
  assert.ok(Math.abs(mid.x - 10) < 1e-4 && Math.abs(mid.y - 74) < 1e-4 && Math.abs(mid.fov - 50) < 1e-4);

  const end = evaluateCameraPath(keys, 4, false);
  assert.ok(Math.abs(end.x - 20) < 1e-4 && Math.abs(end.z - 10) < 1e-4 && Math.abs(end.fov - 90) < 1e-4);

  // Monotonic progression along x
  let prevX = -Infinity;
  for (let t = 0; t <= 4; t += 0.25) {
    const p = evaluateCameraPath(keys, t, false);
    assert.ok(p.x >= prevX - 1e-4);
    prevX = p.x;
  }

  // Closed loop wraps cleanly back to start
  const loop0 = evaluateCameraPath(keys, 0, true);
  const loopEnd = evaluateCameraPath(keys, 6, true);
  assert.ok(Math.abs(loop0.x - loopEnd.x) < 1e-4);

  // Quaternion slerp takes shortest path across +/- PI wrap
  const qa = eulerToQuat(Math.PI - 0.1, 0, 0);
  const qb = eulerToQuat(-Math.PI + 0.1, 0, 0);
  const qmid = slerpQuat(qa, qb, 0.5);
  const dot = qa[0] * qmid[0] + qa[1] * qmid[1] + qa[2] * qmid[2] + qa[3] * qmid[3];
  assert.ok(Math.abs(dot) > 0.99);
});

test('camera path import/export sanitization rejects invalid data', () => {
  assert.equal(sanitizeCameraPath(null), null);
  assert.equal(sanitizeCameraPath({ version: 2, keys: [] }), null);
  assert.equal(sanitizeCameraPath({ version: 1, keys: [{ x: NaN, y: 0, z: 0 }] }), null);

  const bigKeys = Array.from({ length: 500 }, () => ({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, fov: 200 }));
  const clean = sanitizeCameraPath({ version: 1, name: 'Test', loop: true, keys: bigKeys });
  assert.ok(clean);
  assert.equal(clean.keys.length, 256);
  assert.equal(clean.keys[0].fov, 110); // clamped to 15..110

  const json = exportCameraPath(clean);
  const round = sanitizeCameraPath(JSON.parse(json));
  assert.equal(round.name, 'Test');
  assert.equal(round.loop, true);
});

test('DoF CoC calculator is 0 at focus distance and rises monotonically away', () => {
  assert.equal(computeCoC(12, 12, 1.5, 0.6), 0);
  const near = computeCoC(8, 12, 1.5, 0.6);
  const farther = computeCoC(24, 12, 1.5, 0.6);
  assert.ok(near > 0);
  assert.ok(farther >= near);
  assert.equal(computeCoC(12, 12, 0, 0.6), 0);
});

test('PhotoMode restores exact player & world state on exit unless Apply Env used', () => {
  const world = { time: 5000, dayTime: 5000, weather: 'clear', weatherTimer: 1000, seasonOverride: -1 };
  const player = { x: 12, y: 65, z: -4, px: 12, py: 65, pz: -4, eyeH: 1.62, yaw: 0.7, pitch: -0.2 };
  const game = { inWorld: true, view: 0, settings: { fov: 75 }, world, player, meta: {}, ui: { hudHidden: false } };

  const pm = new PhotoMode(game);
  assert.equal(pm.enter(), true);
  pm.cam.x = 50;
  pm.addKeyframe();
  world.dayTime = 18000;
  world.weather = 'thunder';
  pm.exit();
  assert.equal(player.x, 12);
  assert.equal(player.yaw, 0.7);
  assert.equal(world.dayTime, 5000);
  assert.equal(world.weather, 'clear');

  // With Apply Env, time/weather changes persist
  pm.enter();
  world.dayTime = 18000;
  world.weather = 'rain';
  pm.applyEnvironmentChanges();
  pm.exit();
  assert.equal(world.dayTime, 18000);
  assert.equal(world.weather, 'rain');
});

test('ShaderPipeline defines leave Low unchanged when DoF disabled and enable SHADER_DOF and SHADER_PHOTO_FX when enabled', () => {
  const base = finalDefines('low', 'vanilla', false, false);
  const withDof = finalDefines('low', 'vanilla', false, true);
  assert.ok(!base.includes('SHADER_DOF'));
  assert.ok(withDof.includes('SHADER_DOF'));
  assert.deepEqual(finalDefines('off', 'vanilla', false, true), ['SHADER_PIPELINE', 'SHADER_DOF']);
  assert.deepEqual(finalDefines('off', 'vanilla', false, false, true), ['SHADER_PIPELINE', 'SHADER_PHOTO_FX']);
  assert.ok(PHOTO_FILTERS.includes('Charcoal') && PHOTO_FILTERS.includes('Tintype') && PHOTO_FILTERS.includes('Red Pass'));
  const pm = new PhotoMode(null);
  assert.equal(pm.syncFx(), false);
  pm.fx.filter = 3;
  assert.equal(pm.syncFx(), true);
});

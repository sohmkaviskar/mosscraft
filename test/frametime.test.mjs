import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameTimeMonitor } from '../src/gfx/frametime.js';

const feed = (m, ms, n, opts) => { for (let i = 0; i < n; i++) m.push(ms, opts); };

test('no offer before 120 samples, even if every frame is slow', () => {
  const m = new FrameTimeMonitor();
  feed(m, 100, 119);
  assert.equal(m.offer('high'), null);
  feed(m, 100, 1);
  assert.equal(m.offer('high'), 'medium');
});

test('offers a lower tier when the average is above 33 ms', () => {
  const m = new FrameTimeMonitor();
  feed(m, 40, 120);
  assert.equal(m.offer('medium'), 'low');
});

test('no offer at exactly 33 ms or below', () => {
  const m = new FrameTimeMonitor();
  feed(m, 33, 120);
  assert.equal(m.offer('high'), null);
  const f = new FrameTimeMonitor();
  feed(f, 16.7, 120);
  assert.equal(f.offer('high'), null);
});

test('the rule is the mean of the last 120 frames, not one slow frame', () => {
  const m = new FrameTimeMonitor();
  feed(m, 16, 119);
  m.push(500);
  assert.ok(m.average < 33);
  assert.equal(m.offer('high'), null);
});

test('old samples roll out of the window', () => {
  const m = new FrameTimeMonitor();
  feed(m, 80, 120);
  assert.equal(m.offer('high'), 'medium');
  feed(m, 10, 120);
  assert.equal(m.offer('high'), null);
});

test('reset discards all samples (used on every tier change)', () => {
  const m = new FrameTimeMonitor();
  feed(m, 80, 120);
  m.reset();
  assert.equal(m.count, 0);
  assert.equal(m.offer('high'), null);
});

test('Low offers Off and Off offers nothing', () => {
  const m = new FrameTimeMonitor();
  feed(m, 80, 120);
  assert.equal(m.offer('low'), 'off');
  assert.equal(m.offer('off'), null);
});

test('frames while hidden or loading are ignored', () => {
  const m = new FrameTimeMonitor();
  feed(m, 500, 300, { hidden: true });
  feed(m, 500, 300, { loading: true });
  assert.equal(m.count, 0);
  assert.equal(m.offer('high'), null);
});

test('invalid values are ignored', () => {
  const m = new FrameTimeMonitor();
  m.push(NaN); m.push(-5); m.push(Infinity); m.push(undefined);
  assert.equal(m.count, 0);
});

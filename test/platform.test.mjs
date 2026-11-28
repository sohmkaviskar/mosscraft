import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatform } from '../src/platform.js';

const UA = {
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
};

test('plain desktop browser is web with no touch', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.win, maxTouchPoints: 0 } });
  assert.deepEqual(r, { platform: 'web', shell: 'browser', os: 'windows', touch: false });
});

test('Electron shell is desktop and takes its OS from the preload API', () => {
  for (const [node, os] of [['win32', 'windows'], ['darwin', 'mac'], ['linux', 'linux']]) {
    const r = detectPlatform({ navigator: { userAgent: UA.win, maxTouchPoints: 0 }, fablecraftDesktop: { platform: node } });
    assert.equal(r.platform, 'desktop');
    assert.equal(r.shell, 'electron');
    assert.equal(r.os, os);
  }
});

test('Electron with a touch screen still reports touch', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.win, maxTouchPoints: 10 }, fablecraftDesktop: { platform: 'win32' } });
  assert.equal(r.touch, true);
  assert.equal(r.platform, 'desktop');
});

test('Android Chrome is android with touch', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.android, maxTouchPoints: 5 } });
  assert.equal(r.platform, 'android');
  assert.equal(r.os, 'android');
  assert.equal(r.touch, true);
});

test('iPhone is ios', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.iphone, maxTouchPoints: 5 } });
  assert.equal(r.platform, 'ios');
  assert.equal(r.os, 'ios');
});

test('iPadOS reports a Mac user agent but has multi-touch, so it is ios', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.mac, maxTouchPoints: 5 } });
  assert.equal(r.platform, 'ios');
  assert.equal(r.touch, true);
});

test('a real Mac without touch stays web', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.mac, maxTouchPoints: 0 } });
  assert.equal(r.platform, 'web');
  assert.equal(r.os, 'mac');
});

test('Capacitor on an iPad is the capacitor shell on ios', () => {
  const r = detectPlatform({
    navigator: { userAgent: UA.mac, maxTouchPoints: 5 },
    Capacitor: { isNativePlatform: () => true },
  });
  assert.equal(r.shell, 'capacitor');
  assert.equal(r.platform, 'ios');
});

test('Capacitor object in a plain browser does not count as native', () => {
  const r = detectPlatform({ navigator: { userAgent: UA.win }, Capacitor: { isNativePlatform: () => false } });
  assert.equal(r.shell, 'browser');
});

test('missing navigator does not throw', () => {
  const r = detectPlatform({});
  assert.equal(r.platform, 'web');
  assert.equal(r.touch, false);
});

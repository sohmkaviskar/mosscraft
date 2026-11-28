import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import policy from '../desktop/policy.cjs';

const { ORIGIN, CSP, isAppUrl, isAllowedPermission, resolveAppFile, mimeFor } = policy;
const root = path.resolve('some', 'web-root');

test('the app origin is fixed', () => {
  assert.equal(ORIGIN, 'app://fablecraft');
});

test('isAppUrl accepts only app://fablecraft', () => {
  assert.equal(isAppUrl('app://fablecraft/'), true);
  assert.equal(isAppUrl('app://fablecraft/game.js'), true);
  assert.equal(isAppUrl('app://evil/'), false);
  assert.equal(isAppUrl('https://fablecraft/'), false);
  assert.equal(isAppUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(isAppUrl('javascript:alert(1)'), false);
  assert.equal(isAppUrl('not a url'), false);
  assert.equal(isAppUrl(''), false);
  assert.equal(isAppUrl(undefined), false);
});

test('only fullscreen, pointer lock and keyboard lock permissions are allowed', () => {
  for (const ok of ['fullscreen', 'pointerLock', 'keyboardLock']) assert.equal(isAllowedPermission(ok), true);
  for (const no of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'midi', '']) {
    assert.equal(isAllowedPermission(no), false);
  }
});

test('resolveAppFile maps urls to files inside the root', () => {
  assert.equal(resolveAppFile(root, 'app://fablecraft/'), path.join(root, 'index.html'));
  assert.equal(resolveAppFile(root, 'app://fablecraft/game.js'), path.join(root, 'game.js'));
  assert.equal(resolveAppFile(root, 'app://fablecraft/sub/dir/a.png'), path.join(root, 'sub', 'dir', 'a.png'));
  assert.equal(resolveAppFile(root, 'app://fablecraft/game.js?x=1#y'), path.join(root, 'game.js'));
});

test('resolveAppFile rejects traversal and foreign urls', () => {
  const bad = [
    'app://fablecraft/../secret.txt',
    'app://fablecraft/%2e%2e/secret.txt',
    'app://fablecraft/%2e%2e%2f%2e%2e%2fsecret.txt',
    'app://fablecraft/..%5c..%5csecret.txt',
    'app://fablecraft/a/../../secret.txt',
    'app://fablecraft/game.js%00.png',
    'app://evil/game.js',
    'https://fablecraft/game.js',
    'file:///etc/passwd',
  ];
  for (const url of bad) {
    const file = resolveAppFile(root, url);
    // a normalised "/../x" may legitimately collapse inside the root; it must never leave it
    if (file !== null) assert.ok(file === root || file.startsWith(root + path.sep), `${url} escaped to ${file}`);
  }
  assert.equal(resolveAppFile(root, 'app://evil/game.js'), null);
  assert.equal(resolveAppFile(root, 'https://fablecraft/game.js'), null);
  assert.equal(resolveAppFile(root, 'file:///etc/passwd'), null);
  assert.equal(resolveAppFile(root, 'app://fablecraft/game.js%00.png'), null);
  assert.equal(resolveAppFile(root, 'app://fablecraft/..%5c..%5csecret.txt'), null);
  assert.equal(resolveAppFile(root, 'app://fablecraft/%2e%2e%2f%2e%2e%2fsecret.txt'), null);
});

test('CSP keeps scripts on the app origin and blocks frames and plugins', () => {
  assert.match(CSP, /script-src 'self'(;|$)/);
  assert.doesNotMatch(CSP, /script-src[^;]*unsafe-inline/);
  assert.doesNotMatch(CSP, /script-src[^;]*unsafe-eval/);
  assert.match(CSP, /worker-src 'self' blob:/);
  assert.match(CSP, /frame-src 'none'/);
  assert.match(CSP, /object-src 'none'/);
  assert.match(CSP, /connect-src 'self'/);
});

test('mimeFor knows the file types the build produces', () => {
  assert.match(mimeFor('index.html'), /^text\/html/);
  assert.match(mimeFor('game.js'), /^text\/javascript/);
  assert.match(mimeFor('style.css'), /^text\/css/);
  assert.match(mimeFor('build-manifest.json'), /^application\/json/);
  assert.equal(mimeFor('mystery.bin'), 'application/octet-stream');
});

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'web');

before(() => {
  execFileSync(process.execPath, [join(root, 'tools', 'build-web.mjs')], { cwd: root, stdio: 'pipe' });
});

test('build writes the expected files', () => {
  for (const f of ['index.html', 'style.css', 'game.js', 'worker-source.js', 'build-manifest.json']) {
    assert.ok(existsSync(join(out, f)), `${f} is missing`);
  }
});

test('index.html loads plain scripts (no module, no inline script) so the CSP can be strict', () => {
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(html, /<script src="worker-source\.js"><\/script>/);
  assert.match(html, /<script src="game\.js"><\/script>/);
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.match(html, /viewport-fit=cover/);
});

test('the worker source is handed to the game as a string', () => {
  const js = readFileSync(join(out, 'worker-source.js'), 'utf8');
  assert.ok(js.startsWith('globalThis.FABLECRAFT_WORKER_SOURCE = "'));
  // it must parse as JavaScript and evaluate to a non-empty string
  const sandbox = {};
  new Function('globalThis', js)(sandbox);
  assert.equal(typeof sandbox.FABLECRAFT_WORKER_SOURCE, 'string');
  assert.ok(sandbox.FABLECRAFT_WORKER_SOURCE.length > 1000);
});

test('the game bundle has no leftover module syntax', () => {
  const js = readFileSync(join(out, 'game.js'), 'utf8');
  assert.doesNotMatch(js, /^\s*import\s/m);
  assert.doesNotMatch(js, /\bimport\.meta\b/);
});

test('build-manifest.json lists every file with a matching checksum', () => {
  const manifest = JSON.parse(readFileSync(join(out, 'build-manifest.json'), 'utf8'));
  assert.equal(manifest.name, 'fablecraft');
  assert.ok(manifest.files.length >= 4);
  for (const f of manifest.files) {
    const data = readFileSync(join(out, f.path));
    assert.equal(data.length, f.size, `${f.path} size`);
    assert.equal(createHash('sha256').update(data).digest('hex'), f.sha256, `${f.path} sha256`);
  }
  assert.ok(manifest.files.some((f) => f.path === 'game.js'));
  assert.ok(!manifest.files.some((f) => f.path === 'build-manifest.json'), 'manifest must not list itself');
});

// Runs the desktop smoke check: builds the web files, starts the real Electron app with a throwaway
// profile, lets desktop/smoke.cjs inspect it, then prints the result.
//
//   npm run smoke                      shell checks only
//   npm run smoke -- --golden write    also record the title-screen frame (do this BEFORE a rendering change)
//   npm run smoke -- --golden check    also require the frame to be byte-identical to the recorded one
//   npm run smoke -- --out result.json keep the full JSON (screenshots go next to it)
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const golden = opt('--golden');
const outArg = opt('--out');

const build = spawnSync(process.execPath, [join(root, 'tools', 'build-web.mjs')], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status || 1);

const electron = createRequire(import.meta.url)('electron');
const work = mkdtempSync(join(tmpdir(), 'fablecraft-smoke-'));
const out = outArg ? join(root, outArg) : join(work, 'result.json');
const env = { ...process.env, FABLECRAFT_SMOKE: '1', FABLECRAFT_SMOKE_OUT: out };
if (golden) env.FABLECRAFT_GOLDEN = golden;
// --timing: run frames unthrottled so the frame times reflect the real cost of each tier
if (args.includes('--timing')) env.FABLECRAFT_UNTHROTTLED = '1';

const run = spawnSync(electron, ['.', `--user-data-dir=${join(work, 'profile')}`], { cwd: root, env, stdio: 'ignore', timeout: 180000 });

let result = null;
if (existsSync(out)) result = JSON.parse(readFileSync(out, 'utf8'));
if (!result) {
  console.error('Smoke check produced no result (exit code ' + run.status + ').');
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
}

const page = result.page || {};
console.log('\nSmoke result: ' + (result.ok ? 'OK' : 'FAILED'));
if (result.error) {
  console.log('  error: ' + result.error + (result.stage ? `  (stage: ${result.stage})` : ''));
  for (const e of result.events || []) console.log('  event: ' + e);
}
if (result.menuFrame) console.log(`  title frame: ${result.menuFrame.hash} (${result.menuFrame.width}x${result.menuFrame.height})`);
if (result.golden) console.log('  golden: ' + JSON.stringify(result.golden.written ? { written: result.golden.written } : { match: result.golden.match }));
if (result.shaders) {
  const s = result.shaders;
  console.log(`  shader variants compiled: ${s.compile.total - s.compile.failed}/${s.compile.total}`);
  for (const t of s.tiers) console.log(`    ${t.tier.padEnd(6)} ${t.look.padEnd(9)} running=${t.effective.padEnd(6)} ${String(t.frameMs).padStart(6)} ms/frame  colours=${t.colours}`);
  for (const f of s.failures) console.log('  FAIL: ' + f);
}
if (result.options) {
  const o = result.options;
  console.log('  options tabs: ' + o.tabs.map((t) => `${t.tab}=${t.buttons}`).join(' ') + `   frame cap: 30->${o.fps[30]} 60->${o.fps[60]} none->${o.fps[0]} fps`);
  for (const f of o.failures) console.log('  FAIL: ' + f);
}
console.log(`  origin=${page.origin} webgl2=${page.webgl2} titleScreen=${page.titleScreenShown} errors=${(result.consoleErrors || []).length} closeMs=${result.closeMs}`);
for (const e of result.consoleErrors || []) console.log('  console: ' + e);

if (!outArg) rmSync(work, { recursive: true, force: true });
process.exit(result.ok ? 0 : 1);

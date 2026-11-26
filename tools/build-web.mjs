// Builds the shared Web_Build that every package ships: the Electron desktop app, and later the
// Capacitor Android/iOS shells and the PWA.
//
//   node tools/build-web.mjs        -> dist/web/
//
// dist/web contains plain files (no inline scripts, so a strict Content-Security-Policy works):
//   index.html, style.css, game.js, worker-source.js, build-manifest.json
//
// The world-generation worker is bundled and handed to the game as a string
// (globalThis.FABLECRAFT_WORKER_SOURCE), which src/world.js turns into a Blob worker. That works
// from any origin, including the custom app:// protocol the desktop shell uses.
//
// esbuild comes from devDependencies (pinned), so this runs the same on Windows, macOS and Linux.
// dist/fablecraft.html (tools/build-single.mjs) is a separate, untouched build.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'web');

let currentStep = 'start';
function step(name, fn) {
  currentStep = name;
  console.log(`- ${name}`);
  return fn();
}

async function bundle(entry) {
  const result = await build({
    entryPoints: [join(root, entry)],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2020',
    define: { 'import.meta.url': '""' },
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

function listFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files.push(...listFiles(p));
    else files.push(p);
  }
  return files;
}

try {
  step('clean dist/web', () => {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
  });

  const game = await step('bundle src/main.js', () => bundle('src/main.js'));
  const worker = await step('bundle src/worker.js', () => bundle('src/worker.js'));

  step('write scripts', () => {
    writeFileSync(join(out, 'game.js'), game);
    // JSON.stringify yields a valid JS string literal; the escapes keep it safe in any context
    const literal = JSON.stringify(worker).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    writeFileSync(join(out, 'worker-source.js'), `globalThis.FABLECRAFT_WORKER_SOURCE = ${literal};\n`);
  });

  step('write index.html and style.css', () => {
    let html = readFileSync(join(root, 'index.html'), 'utf8');
    const moduleTag = '<script type="module" src="src/main.js"></script>';
    if (!html.includes(moduleTag)) throw new Error('index.html no longer contains the expected module script tag');
    html = html.replace(moduleTag, '<script src="worker-source.js"></script>\n<script src="game.js"></script>');
    // draw behind notches and rounded corners; the GUI keeps itself inside the safe area
    html = html.replace('initial-scale=1, user-scalable=no', 'initial-scale=1, user-scalable=no, viewport-fit=cover');
    writeFileSync(join(out, 'index.html'), html);
    cpSync(join(root, 'style.css'), join(out, 'style.css'));
  });

  step('write build-manifest.json', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const files = listFiles(out)
      .map((p) => {
        const data = readFileSync(p);
        return {
          path: relative(out, p).split('\\').join('/'),
          size: data.length,
          sha256: createHash('sha256').update(data).digest('hex'),
        };
      })
      .sort((a, b) => a.path.localeCompare(b.path));
    const manifest = { name: pkg.name, version: pkg.version, files };
    writeFileSync(join(out, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    const total = files.reduce((n, f) => n + f.size, 0);
    console.log(`Web_Build: ${files.length} files, ${(total / 1024).toFixed(0)} KB -> ${relative(root, out)}`);
  });
} catch (err) {
  console.error(`\nBuild failed at step "${currentStep}":\n${err && err.message ? err.message : err}`);
  process.exit(1);
}

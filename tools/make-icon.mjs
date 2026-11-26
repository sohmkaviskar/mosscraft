// Draws the FableCraft app icon (a 16x16 pixel-art grass block scaled up) and writes build/icon.png.
// electron-builder turns this one PNG into the .ico (Windows), .icns (macOS) and Linux icons.
//
//   node tools/make-icon.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GRID = 16;
const SCALE = 32; // 16 * 32 = 512
const SIZE = GRID * SCALE;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRASS = [[86, 148, 52], [104, 170, 60], [74, 128, 44], [120, 186, 72]];
const DIRT = [[134, 96, 67], [121, 85, 58], [150, 108, 76], [105, 73, 50]];
const rand = rng(1337);
const pick = (list) => list[Math.floor(rand() * list.length)];

// 16x16 grid of RGB, with a ragged grass edge over dirt
const grid = [];
for (let y = 0; y < GRID; y++) {
  for (let x = 0; x < GRID; x++) {
    const edge = 4 + (rand() < 0.45 ? 1 : 0) + (rand() < 0.15 ? 1 : 0);
    grid.push(y < edge ? pick(GRASS) : pick(DIRT));
  }
}

// RGBA pixels: rounded square plate with a soft dark border so the icon reads on any background
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
const margin = 24, radius = 56;
function inside(px, py) {
  const x0 = margin, y0 = margin, x1 = SIZE - margin - 1, y1 = SIZE - margin - 1;
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const cx = px < x0 + radius ? x0 + radius : px > x1 - radius ? x1 - radius : px;
  const cy = py < y0 + radius ? y0 + radius : py > y1 - radius ? y1 - radius : py;
  return (px - cx) ** 2 + (py - cy) ** 2 <= radius * radius;
}
for (let py = 0; py < SIZE; py++) {
  const row = py * (SIZE * 4 + 1);
  raw[row] = 0; // PNG filter: none
  for (let px = 0; px < SIZE; px++) {
    const o = row + 1 + px * 4;
    if (!inside(px, py)) { raw[o + 3] = 0; continue; }
    const gx = Math.min(GRID - 1, Math.floor(px / SCALE));
    const gy = Math.min(GRID - 1, Math.floor(py / SCALE));
    let [r, g, b] = grid[gy * GRID + gx];
    const nearEdge = !inside(px - 10, py) || !inside(px + 10, py) || !inside(px, py - 10) || !inside(px, py + 10);
    if (nearEdge) { r *= 0.55; g *= 0.55; b *= 0.55; }
    raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
  }
}

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = join(root, 'build', 'icon.png');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`icon: ${out} (${SIZE}x${SIZE}, ${(png.length / 1024).toFixed(0)} KB)`);

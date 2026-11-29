// Lightweight top-down minimap + interactive 3D Isometric Diorama / 2D Full Map + waypoints overlay.
import { blocks, B, SEA } from './blocks.js';
import { BIOME } from './worldgen.js';

const MAP_SIZE = 60;
const HALF = MAP_SIZE >> 1;
const FULL_2D_SIZE = 320;
const FULL_2D_HALF = FULL_2D_SIZE >> 1;
const DIO_W = 860;
const DIO_H = 560;

function blockMapColor(id) {
  if (!id) return [20, 26, 38];
  if (id === B.WATER) return [34, 78, 204];
  if (id === B.LAVA) return [230, 96, 22];
  if (id === B.SAND || id === B.SANDSTONE) return [224, 210, 156];
  if (id === B.SNOW || id === B.SNOW_BLOCK || id === B.SNOW_LAYER || id === B.ICE) return [240, 246, 252];
  if (id === B.GRASS) return [96, 168, 64];
  if (id === B.LEAVES || id === B.BIRCH_LEAVES || id === B.SPRUCE_LEAVES) return [52, 114, 42];
  if (id === B.LOG || id === B.BIRCH_LOG || id === B.SPRUCE_LOG || id === B.PLANKS) return [138, 98, 60];
  if (id === B.DIRT || id === B.FARMLAND) return [128, 92, 64];
  if (id === B.STONE || id === B.COBBLESTONE || id === B.STONE_BRICKS) return [132, 136, 142];
  const d = blocks[id];
  if (d && d.color && d.color !== 0xffffff) {
    return [(d.color >> 16) & 255, (d.color >> 8) & 255, d.color & 255];
  }
  return [136, 136, 136];
}

function shadeRGB(col, f) {
  const r = Math.max(0, Math.min(255, (col[0] * f) | 0));
  const g = Math.max(0, Math.min(255, (col[1] * f) | 0));
  const b = Math.max(0, Math.min(255, (col[2] * f) | 0));
  return `rgb(${r},${g},${b})`;
}

// Sample a surface column from loaded chunks, falling back seamlessly to deterministic WorldGen for unloaded chunks.
export function sampleSurface(world, wx, wz, fillUnloaded = true) {
  if (world.isLoaded(wx, wz)) {
    const y = world.topSolidY(wx, wz);
    let id = world.getBlock(wx, y, wz);
    if (world.getBlock(wx, y + 1, wz) === B.SNOW_LAYER) id = B.SNOW_LAYER;
    let depth = 0;
    if (id === B.WATER) {
      let sy = y - 1;
      while (sy > 1 && world.getBlock(wx, sy, wz) === B.WATER && depth < 10) {
        sy--;
        depth++;
      }
    }
    return { y, id, depth };
  }
  if (!fillUnloaded || !world.gen) return null;
  const gh = world.gen.column(wx, wz);
  const b = world.gen.oBiome;
  if (gh < SEA) {
    return { y: SEA - 1, id: B.WATER, depth: Math.min(10, Math.max(1, SEA - 1 - gh)) };
  }
  if (b === BIOME.DESERT || b === BIOME.BEACH) {
    return { y: gh, id: B.SAND, depth: 0 };
  }
  if (b === BIOME.SNOWY_TUNDRA || b === BIOME.SNOWY_TAIGA || (b === BIOME.MOUNTAINS && gh > 98)) {
    return { y: gh, id: B.SNOW_LAYER, depth: 0 };
  }
  if (b === BIOME.MOUNTAINS && gh > 86) {
    return { y: gh, id: B.STONE, depth: 0 };
  }
  if (world.gen.treeAt && world.gen.treeAt(wx, wz, b, gh) > 0) {
    return { y: gh + 3, id: b === BIOME.BIRCH_FOREST ? B.BIRCH_LEAVES : (b === BIOME.TAIGA ? B.SPRUCE_LEAVES : B.LEAVES), depth: 0 };
  }
  return { y: gh, id: B.GRASS, depth: 0 };
}

function renderMap2D(ctx, img, size, half, world, player, waypoints, withLabels = false, zoom = 1, panX = 0, panZ = 0, fillUnloaded = true) {
  const px = Math.floor(player.x + panX);
  const pz = Math.floor(player.z + panZ);
  const data = img.data;
  const scale = withLabels ? Math.max(0.2, 1 / Math.max(0.15, zoom)) : 1;

  for (let py = 0; py < size; py++) {
    const dz = (py - half) * scale;
    const wz = Math.floor(pz + dz);
    for (let px0 = 0; px0 < size; px0++) {
      const dx = (px0 - half) * scale;
      const wx = Math.floor(px + dx);
      const idx = (py * size + px0) * 4;
      const colData = sampleSurface(world, wx, wz, fillUnloaded);
      if (!colData) {
        data[idx] = 18; data[idx + 1] = 20; data[idx + 2] = 26; data[idx + 3] = 255;
        continue;
      }
      const { y, id } = colData;
      const col = blockMapColor(id);
      const north = sampleSurface(world, wx, wz - 1, fillUnloaded);
      const ny = north ? north.y : y;
      const shade = Math.max(0.7, Math.min(1.25, 1 + (y - ny) * 0.08));
      data[idx] = Math.min(255, (col[0] * shade) | 0);
      data[idx + 1] = Math.min(255, (col[1] * shade) | 0);
      data[idx + 2] = Math.min(255, (col[2] * shade) | 0);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  for (const wp of waypoints) {
    const rx = Math.round((wp.x - px) / scale) + half;
    const rz = Math.round((wp.z - pz) / scale) + half;
    if (rx >= 1 && rx < size - 1 && rz >= 1 && rz < size - 1) {
      ctx.fillStyle = '#ff55ff';
      ctx.fillRect(rx - 1, rz - 1, 3, 3);
      if (withLabels && wp.name) {
        ctx.font = '8px monospace';
        ctx.fillStyle = '#000';
        ctx.fillText(wp.name, rx + 4, rz + 3);
        ctx.fillStyle = '#ffff88';
        ctx.fillText(wp.name, rx + 3, rz + 2);
      }
    }
  }

  const plRx = Math.round((player.x - px) / scale) + half;
  const plRz = Math.round((player.z - pz) / scale) + half;
  if (plRx >= -4 && plRx <= size + 4 && plRz >= -4 && plRz <= size + 4) {
    ctx.save();
    ctx.translate(plRx + 0.5, plRz + 0.5);
    ctx.rotate(-player.yaw + Math.PI);
    ctx.fillStyle = '#ffff55';
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(3, 3);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-3, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// 3D Isometric Diorama renderer (supports full zoom 0.15x..5x, panning, and seamless worldgen chunks)
function renderDiorama3D(ctx, w, h, world, player, waypoints, rot = 0, zoom = 1, panX = 0, panZ = 0, fillUnloaded = true) {
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, w, h);

  const px = Math.floor(player.x + panX);
  const py = Math.floor(player.y);
  const pz = Math.floor(player.z + panZ);

  // Adaptive step when zoomed far out so full zoom covers ~480x480 blocks cleanly at 60 FPS
  const step = zoom < 0.35 ? 3 : zoom < 0.65 ? 2 : 1;
  const halfBlocks = Math.min(240, Math.max(20, Math.round((w * 0.43) / (4.6 * zoom))));
  const rad = Math.floor(halfBlocks / step);
  const tw = 4.6 * zoom * step;
  const th = 2.3 * zoom * step;
  const ty = 3.2 * zoom;
  const baseY = py;
  const cx = w * 0.5;
  const cy = h * 0.54;

  const rotCoord = (dx, dz) => {
    if (rot === 1) return [-dz, dx];
    if (rot === 2) return [-dx, -dz];
    if (rot === 3) return [dz, -dx];
    return [dx, dz];
  };
  const invRot = (rx, rz) => {
    if (rot === 1) return [rz, -rx];
    if (rot === 2) return [-rx, -rz];
    if (rot === 3) return [-rz, rx];
    return [rx, rz];
  };

  const dim = rad * 2 + 1;
  const heights = new Int16Array(dim * dim);
  const ids = new Uint16Array(dim * dim);
  const depths = new Uint8Array(dim * dim);

  for (let rz = -rad; rz <= rad; rz++) {
    for (let rx = -rad; rx <= rad; rx++) {
      const [dx, dz] = invRot(rx * step, rz * step);
      const wx = px + dx, wz = pz + dz;
      const gi = (rz + rad) * dim + (rx + rad);
      const colData = sampleSurface(world, wx, wz, fillUnloaded);
      if (!colData) {
        heights[gi] = -1;
        continue;
      }
      heights[gi] = colData.y;
      ids[gi] = colData.id;
      depths[gi] = colData.depth;
    }
  }

  for (let sum = -rad * 2; sum <= rad * 2; sum++) {
    for (let rx = -rad; rx <= rad; rx++) {
      const rz = sum - rx;
      if (rz < -rad || rz > rad) continue;
      const gi = (rz + rad) * dim + (rx + rad);
      const y = heights[gi];
      if (y < 0) continue;
      const id = ids[gi];
      let col = blockMapColor(id);

      if (id === B.WATER) {
        const d = depths[gi];
        const t = Math.min(1, d / 7);
        col = [
          (64 * (1 - t) + 26 * t) | 0,
          (126 * (1 - t) + 64 * t) | 0,
          (222 * (1 - t) + 190 * t) | 0,
        ];
      }

      const yFrontL = rz < rad ? heights[(rz + 1 + rad) * dim + (rx + rad)] : y - 4;
      const yFrontR = rx < rad ? heights[(rz + rad) * dim + (rx + 1 + rad)] : y - 4;
      const yBackNW = (rx > -rad && rz > -rad) ? heights[(rz - 1 + rad) * dim + (rx - 1 + rad)] : y;

      const sx = cx + (rx - rz) * tw;
      const sy = cy + (rx + rz) * th - (y - baseY) * ty;

      const ao = yBackNW > y ? Math.max(0.76, 1 - (yBackNW - y) * 0.06) : 1.0;
      const elev = Math.max(0.86, Math.min(1.16, 0.96 + (y - 64) * 0.004));
      const topShade = ao * elev;

      const dropL = Math.max(0, y - (yFrontL >= 0 ? yFrontL : y - 3));
      if (dropL > 0) {
        const hL = dropL * ty + 0.6;
        const sideCol = id === B.GRASS ? [118, 86, 58] : col;
        ctx.fillStyle = shadeRGB(sideCol, 0.76);
        ctx.beginPath();
        ctx.moveTo(sx - tw - 0.5, sy);
        ctx.lineTo(sx + 0.5, sy + th + 0.5);
        ctx.lineTo(sx + 0.5, sy + th + hL);
        ctx.lineTo(sx - tw - 0.5, sy + hL);
        ctx.closePath();
        ctx.fill();
      }

      const dropR = Math.max(0, y - (yFrontR >= 0 ? yFrontR : y - 3));
      if (dropR > 0) {
        const hR = dropR * ty + 0.6;
        const sideCol = id === B.GRASS ? [118, 86, 58] : col;
        ctx.fillStyle = shadeRGB(sideCol, 0.56);
        ctx.beginPath();
        ctx.moveTo(sx - 0.5, sy + th + 0.5);
        ctx.lineTo(sx + tw + 0.5, sy);
        ctx.lineTo(sx + tw + 0.5, sy + hR);
        ctx.lineTo(sx - 0.5, sy + th + hR);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = shadeRGB(col, topShade);
      ctx.beginPath();
      ctx.moveTo(sx, sy - th - 0.65);
      ctx.lineTo(sx + tw + 0.65, sy);
      ctx.lineTo(sx, sy + th + 0.65);
      ctx.lineTo(sx - tw - 0.65, sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Draw waypoints in 3D space
  for (const wp of waypoints) {
    const [rxB, rzB] = rotCoord(wp.x - px, wp.z - pz);
    const rx = rxB / step, rz = rzB / step;
    if (Math.abs(rx) > rad || Math.abs(rz) > rad) continue;
    const sx = cx + (rx - rz) * tw;
    const sy = cy + (rx + rz) * th - (wp.y - baseY) * ty;
    ctx.fillStyle = '#ff55ff';
    ctx.fillRect(sx - 2, sy - 10, 4, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 12, 6, 4);
    if (wp.name) {
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillText(wp.name, sx + 5, sy - 7);
      ctx.fillStyle = '#ffff88';
      ctx.fillText(wp.name, sx + 4, sy - 8);
    }
  }

  // Player marker
  const [pRxB, pRzB] = rotCoord(player.x - px, player.z - pz);
  const pRx = pRxB / step, pRz = pRzB / step;
  const plSx = cx + (pRx - pRz) * tw;
  const plSy = cy + (pRx + pRz) * th - 3;
  ctx.fillStyle = '#ffff55';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(plSx, plSy, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

export class Minimap {
  constructor(parent) {
    this.wrap = document.createElement('div');
    this.wrap.className = 'minimap-wrap';
    this.wrap.title = 'Click or press N for 3D / 2D Map';
    this.canvas = document.createElement('canvas');
    this.canvas.width = MAP_SIZE;
    this.canvas.height = MAP_SIZE;
    this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(MAP_SIZE, MAP_SIZE);
    this.coords = document.createElement('div');
    this.coords.className = 'minimap-coords txt';
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.coords);
    parent.appendChild(this.wrap);
    this._tick = 0;
    this._visible = true;
    this.mode3d = true;
    this.rot = 0;
    this.zoom = 1.0;
    this.panX = 0;
    this.panZ = 0;
    this.fullGen = true;

    this.fullWrap = document.createElement('div');
    this.fullWrap.id = 'fullmap-overlay';
    const card = document.createElement('div');
    card.className = 'fullmap-card';

    const bar = document.createElement('div');
    bar.className = 'fullmap-bar';
    const mkBtn = (label, fn) => {
      const b = document.createElement('button');
      b.className = 'fullmap-btn txt';
      b.textContent = label;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
      bar.appendChild(b);
      return b;
    };
    this._modeBtn = mkBtn('View: 3D Diorama', (b) => {
      this.mode3d = !this.mode3d;
      b.textContent = this.mode3d ? 'View: 3D Diorama' : 'View: 2D Top-Down';
      this._renderFullNow();
    });
    mkBtn('Rotate 90°', () => {
      this.rot = (this.rot + 1) & 3;
      this._renderFullNow();
    });
    mkBtn('Zoom +', () => {
      this.zoom = Math.min(5.0, +(this.zoom * 1.28).toFixed(2));
      this._renderFullNow();
    });
    mkBtn('Zoom -', () => {
      this.zoom = Math.max(0.15, +(this.zoom * 0.78).toFixed(2));
      this._renderFullNow();
    });
    mkBtn('Reset View', () => {
      this.zoom = 1.0;
      this.panX = 0;
      this.panZ = 0;
      this._renderFullNow();
    });
    mkBtn('Full Chunks: ON', (b) => {
      this.fullGen = !this.fullGen;
      b.textContent = this.fullGen ? 'Full Chunks: ON' : 'Full Chunks: Loaded Only';
      this._renderFullNow();
    });
    mkBtn('Close (N)', () => this.closeFull());
    card.appendChild(bar);

    this.fullCanvas = document.createElement('canvas');
    this.fullCanvas.width = DIO_W;
    this.fullCanvas.height = DIO_H;
    this.fullCtx = this.fullCanvas.getContext('2d');
    this.fullImg2d = this.fullCtx.createImageData(FULL_2D_SIZE, FULL_2D_SIZE);
    this.fullCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.18 : 0.85;
      this.zoom = Math.max(0.15, Math.min(5.0, +(this.zoom * f).toFixed(2)));
      this._renderFullNow();
    }, { passive: false });

    // Drag-to-pan across full map
    let dragging = false, lx = 0, ly = 0;
    this.fullCanvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      dragging = true; lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging || !this.isFullOpen()) return;
      const rect = this.fullCanvas.getBoundingClientRect();
      const scaleX = this.fullCanvas.width / Math.max(1, rect.width);
      const dx = (e.clientX - lx) * scaleX;
      const dy = (e.clientY - ly) * scaleX;
      lx = e.clientX; ly = e.clientY;
      if (this.mode3d) {
        const s = 1 / Math.max(0.15, this.zoom);
        const rxD = (-dx / 9.2 - dy / 4.6) * s;
        const rzD = (dx / 9.2 - dy / 4.6) * s;
        let wx = rxD, wz = rzD;
        if (this.rot === 1) { wx = rzD; wz = -rxD; }
        else if (this.rot === 2) { wx = -rxD; wz = -rzD; }
        else if (this.rot === 3) { wx = -rzD; wz = rxD; }
        this.panX += wx; this.panZ += wz;
      } else {
        const s = 1 / Math.max(0.15, this.zoom);
        this.panX -= dx * s;
        this.panZ -= dy * s;
      }
      this._renderFullNow();
    });
    window.addEventListener('mouseup', () => { dragging = false; });

    this.fullInfo = document.createElement('div');
    this.fullInfo.className = 'fullmap-hint';
    card.appendChild(this.fullCanvas);
    card.appendChild(this.fullInfo);
    this.fullWrap.appendChild(card);
    document.body.appendChild(this.fullWrap);
    this.fullWrap.addEventListener('click', (e) => {
      if (e.target === this.fullWrap) this.closeFull();
    });
    this._lastArgs = null;
  }

  _renderFullNow() {
    if (!this._lastArgs) return;
    const { world, player, waypoints } = this._lastArgs;
    if (this.mode3d) {
      const vw = Math.max(DIO_W, (window.innerWidth - 20) | 0);
      const vh = Math.max(DIO_H, (window.innerHeight - 76) | 0);
      if (this.fullCanvas.width !== vw || this.fullCanvas.height !== vh) {
        this.fullCanvas.width = vw;
        this.fullCanvas.height = vh;
      }
      renderDiorama3D(this.fullCtx, vw, vh, world, player, waypoints, this.rot, this.zoom, this.panX, this.panZ, this.fullGen);
    } else {
      const side = Math.max(FULL_2D_SIZE, Math.min(720, Math.min(window.innerWidth - 20, window.innerHeight - 76) | 0));
      if (this.fullCanvas.width !== side || this.fullCanvas.height !== side) {
        this.fullCanvas.width = side;
        this.fullCanvas.height = side;
        this.fullImg2d = this.fullCtx.createImageData(side, side);
      }
      renderMap2D(this.fullCtx, this.fullImg2d, side, side >> 1, world, player, waypoints, true, this.zoom, this.panX, this.panZ, this.fullGen);
    }
    const season = world.getSeason ? ` | ${world.getSeason().name} (Day ${world.getSeason().day})` : '';
    this.fullInfo.textContent = `Pos: ${Math.floor(player.x)}, ${Math.floor(player.y)}, ${Math.floor(player.z)}${season} | Zoom: ${this.zoom.toFixed(2)}x | Drag: Pan | Wheel: Zoom | N/Esc: Close`;
  }

  isFullOpen() {
    return this.fullWrap.classList.contains('open');
  }

  closeFull() {
    this.fullWrap.classList.remove('open');
  }

  toggleFull(world, player, waypoints = []) {
    if (this.isFullOpen()) {
      this.closeFull();
      return false;
    }
    if (!world || !player) return false;
    this._lastArgs = { world, player, waypoints };
    this.fullWrap.classList.add('open');
    this._renderFullNow();
    return true;
  }

  setVisible(v) {
    const b = !!v;
    if (this._visible === b) return;
    this._visible = b;
    this.wrap.classList.toggle('hidden', !b);
  }

  update(world, player, waypoints = []) {
    if (this.isFullOpen() && (this._tick & 7) === 0 && world && player) {
      this._lastArgs = { world, player, waypoints };
      this._renderFullNow();
    }
    if (this.wrap.classList.contains('hidden') || !world || !player) return;
    if ((this._tick++ & 3) !== 0) return;

    renderMap2D(this.ctx, this.img, MAP_SIZE, HALF, world, player, waypoints, false, 1, 0, 0, this.fullGen);
    this.coords.textContent = `${Math.floor(player.x)}, ${Math.floor(player.y)}, ${Math.floor(player.z)}`;
  }
}

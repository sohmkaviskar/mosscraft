// Lightweight top-down minimap + interactive 3D Isometric Diorama / 2D Full Map + waypoints overlay.
import { blocks, B, SEA } from './blocks.js';
import { BIOME } from './worldgen.js';

const MAP_SIZE = 60;
const HALF = MAP_SIZE >> 1;
const DIO_W = 860;
const DIO_H = 560;

let _dioCap = 0;
let _dioHeights = new Int16Array(0);
let _dioIds = new Uint16Array(0);
let _dioDepths = new Uint8Array(0);
function ensureDioBuffers(len) {
  if (len <= _dioCap) return;
  _dioCap = len;
  _dioHeights = new Int16Array(len);
  _dioIds = new Uint16Array(len);
  _dioDepths = new Uint8Array(len);
}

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

function renderMap2D(ctx, img, w, h, world, player, waypoints, withLabels = false, zoom = 1, panX = 0, panZ = 0, fillUnloaded = true, destCtx = null, destW = 0, destH = 0) {
  const cxW = player.x + panX;
  const czW = player.z + panZ;
  const px = Math.floor(cxW);
  const pz = Math.floor(czW);
  const fracX = cxW - px;
  const fracZ = czW - pz;
  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const data = img.data;
  const scale = withLabels ? Math.max(0.2, 1 / Math.max(0.15, zoom)) : 1;

  for (let py = 0; py < h; py++) {
    const dz = (py - halfH) * scale + fracZ;
    const wz = Math.floor(pz + dz);
    for (let px0 = 0; px0 < w; px0++) {
      const dx = (px0 - halfW) * scale + fracX;
      const wx = Math.floor(px + dx);
      const idx = (py * w + px0) * 4;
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

  const outCtx = destCtx || ctx;
  const outW = destCtx ? destW : w;
  const outH = destCtx ? destH : h;
  const sx = outW / w;
  const sy = outH / h;
  if (destCtx) {
    destCtx.imageSmoothingEnabled = true;
    destCtx.drawImage(ctx.canvas, 0, 0, outW, outH);
  }

  for (const wp of waypoints) {
    const rx = ((wp.x - cxW) / scale + halfW) * sx;
    const rz = ((wp.z - czW) / scale + halfH) * sy;
    if (rx >= 2 && rx < outW - 2 && rz >= 2 && rz < outH - 2) {
      outCtx.fillStyle = '#ff55ff';
      outCtx.fillRect(rx - (withLabels ? 3 : 1), rz - (withLabels ? 3 : 1), withLabels ? 6 : 3, withLabels ? 6 : 3);
      if (withLabels && wp.name) {
        outCtx.font = 'bold 11px monospace';
        outCtx.fillStyle = '#000';
        outCtx.fillText(wp.name, rx + 7, rz + 4);
        outCtx.fillStyle = '#ffff88';
        outCtx.fillText(wp.name, rx + 6, rz + 3);
      }
    }
  }

  const plRx = ((player.x - cxW) / scale + halfW) * sx;
  const plRz = ((player.z - czW) / scale + halfH) * sy;
  if (plRx >= -8 && plRx <= outW + 8 && plRz >= -8 && plRz <= outH + 8) {
    const ms = withLabels ? 1.8 : 1;
    outCtx.save();
    outCtx.translate(plRx, plRz);
    outCtx.rotate(-player.yaw + Math.PI);
    outCtx.fillStyle = '#ffff55';
    outCtx.strokeStyle = '#000';
    outCtx.lineWidth = withLabels ? 1.5 : 0;
    outCtx.beginPath();
    outCtx.moveTo(0, -4 * ms);
    outCtx.lineTo(3 * ms, 3 * ms);
    outCtx.lineTo(0, 1.5 * ms);
    outCtx.lineTo(-3 * ms, 3 * ms);
    outCtx.closePath();
    outCtx.fill();
    if (withLabels) outCtx.stroke();
    outCtx.restore();
  }
}

// 3D Isometric Diorama renderer (supports full zoom 0.15x..5x, smooth sub-block panning, and edge-to-edge fill)
function renderDiorama3D(ctx, w, h, world, player, waypoints, rot = 0, zoom = 1, panX = 0, panZ = 0, fillUnloaded = true) {
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, w, h);

  const cxW = player.x + panX;
  const czW = player.z + panZ;
  const px = Math.floor(cxW);
  const py = Math.floor(player.y);
  const pz = Math.floor(czW);
  const fracX = cxW - px;
  const fracZ = czW - pz;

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

  // Size radius to cover all 4 screen corners with zero cut borders, adapting step to stay 60 FPS
  const baseTw = 4.6 * zoom;
  const baseTh = 2.3 * zoom;
  const neededBlocks = Math.ceil(w / (2 * baseTw) + h / (2 * baseTh)) + 10;
  const step = Math.max(1, Math.ceil(neededBlocks / 72));
  const rad = Math.min(78, Math.ceil(neededBlocks / step));
  const tw = baseTw * step;
  const th = baseTh * step;
  const ty = 3.2 * zoom;
  const baseY = py;
  const [fRx, fRz] = rotCoord(fracX, fracZ);
  const cx = w * 0.5 - (fRx - fRz) * baseTw;
  const cy = h * 0.54 - (fRx + fRz) * baseTh;

  const dim = rad * 2 + 1;
  ensureDioBuffers(dim * dim);
  const heights = _dioHeights;
  const ids = _dioIds;
  const depths = _dioDepths;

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
    this.targetZoom = 1.0;
    this.panX = 0;
    this.panZ = 0;
    this.targetPanX = 0;
    this.targetPanZ = 0;
    this._animId = 0;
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
      this.targetZoom = Math.min(5.0, this.targetZoom * 1.28);
      this._scheduleAnim();
    });
    mkBtn('Zoom -', () => {
      this.targetZoom = Math.max(0.15, this.targetZoom * 0.78);
      this._scheduleAnim();
    });
    mkBtn('Reset View', () => {
      this.targetZoom = 1.0;
      this.targetPanX = 0;
      this.targetPanZ = 0;
      this._scheduleAnim();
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
    this._off2d = document.createElement('canvas');
    this._off2dCtx = this._off2d.getContext('2d');
    this.fullImg2d = null;
    this.fullCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.18 : 0.85;
      this.targetZoom = Math.max(0.15, Math.min(5.0, this.targetZoom * f));
      this._scheduleAnim();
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
        this.targetPanX += wx; this.targetPanZ += wz;
      } else {
        const s = Math.max(0.2, 1 / Math.max(0.15, this.zoom)) * 0.5;
        this.targetPanX -= dx * s;
        this.targetPanZ -= dy * s;
      }
      this._scheduleAnim();
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('resize', () => {
      if (this.isFullOpen()) this._renderFullNow();
    });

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

  _scheduleAnim() {
    if (this._animId || !this.isFullOpen()) return;
    const step = () => {
      this._animId = 0;
      if (!this.isFullOpen()) return;
      const dz = this.targetZoom - this.zoom;
      const dx = this.targetPanX - this.panX;
      const dy = this.targetPanZ - this.panZ;
      if (Math.abs(dz) > 0.002 || Math.abs(dx) > 0.02 || Math.abs(dy) > 0.02) {
        this.zoom += dz * 0.25;
        this.panX += dx * 0.38;
        this.panZ += dy * 0.38;
        this._renderFullNow();
        this._animId = requestAnimationFrame(step);
      } else {
        this.zoom = this.targetZoom;
        this.panX = this.targetPanX;
        this.panZ = this.targetPanZ;
        this._renderFullNow();
      }
    };
    this._animId = requestAnimationFrame(step);
  }

  _renderFullNow() {
    if (!this._lastArgs) return;
    const { world, player, waypoints } = this._lastArgs;
    const vw = Math.max(320, (this.fullCanvas.clientWidth || window.innerWidth) | 0);
    const vh = Math.max(240, (this.fullCanvas.clientHeight || window.innerHeight) | 0);
    if (this.fullCanvas.width !== vw || this.fullCanvas.height !== vh) {
      this.fullCanvas.width = vw;
      this.fullCanvas.height = vh;
    }
    if (this.mode3d) {
      renderDiorama3D(this.fullCtx, vw, vh, world, player, waypoints, this.rot, this.zoom, this.panX, this.panZ, this.fullGen);
    } else {
      const rw = Math.max(160, Math.round(vw * 0.5));
      const rh = Math.max(120, Math.round(vh * 0.5));
      if (this._off2d.width !== rw || this._off2d.height !== rh || !this.fullImg2d) {
        this._off2d.width = rw;
        this._off2d.height = rh;
        this.fullImg2d = this._off2dCtx.createImageData(rw, rh);
      }
      renderMap2D(this._off2dCtx, this.fullImg2d, rw, rh, world, player, waypoints, true, this.zoom, this.panX, this.panZ, this.fullGen, this.fullCtx, vw, vh);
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

    renderMap2D(this.ctx, this.img, MAP_SIZE, MAP_SIZE, world, player, waypoints, false, 1, 0, 0, this.fullGen);
    this.coords.textContent = `${Math.floor(player.x)}, ${Math.floor(player.y)}, ${Math.floor(player.z)}`;
  }
}

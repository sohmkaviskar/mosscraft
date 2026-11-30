// 3D Voxel Volume + Block Palette + Analytic Point-Light Buffer for WebGL2 Ray Tracing.
// Enables off-screen 3D Voxel DDA reflections/GI and colored analytic point lights (NVIDIA BlockLightDefaults palette).
import { BLOCK_CAP, blocks, LEMIT, OPAQUE, FLUID, TEX } from '../blocks.js';
import { getTex } from '../textures.js';

export const VOX_X = 96;
export const VOX_Y = 96;
export const VOX_Z = 96;
export const MAX_RT_LIGHTS = 32;

function lightRgbForKey(key) {
  // Complementary Shaders blocklightColors.glsl palette (normalized linear ratios)
  if (/soul_/.test(key)) return [0.14, 0.91, 1.0];
  if (/redstone/.test(key)) return [1.0, 0.05, 0.05];
  if (/sea_lantern|conduit|beacon/.test(key)) return [0.67, 0.83, 1.0];
  if (/portal|crying_obsidian|amethyst/.test(key)) return [0.82, 0.18, 1.0];
  if (/lava|magma|shroomlight/.test(key)) return [1.0, 0.28, 0.06];
  if (/glowstone|redstone_lamp/.test(key)) return [1.0, 0.53, 0.24];
  if (/glow_lichen/.test(key)) return [0.55, 0.85, 0.75];
  return [1.0, 0.37, 0.12]; // Torch / Lantern / Campfire
}

export function buildBlockPaletteData() {
  const out = new Uint8Array(BLOCK_CAP * 4);
  for (let id = 1; id < BLOCK_CAP; id++) {
    const b = blocks[id];
    if (!b) continue;
    const layer = b.faces ? b.faces[0] : 0;
    const name = TEX[layer] || '';
    const img = getTex(name);
    let r = 0, g = 0, bl = 0, n = 0;
    if (img && img.d) {
      const d = img.d;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 20) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; }
      }
    }
    const o = id * 4;
    if (n > 0) {
      out[o] = (r / n) | 0;
      out[o + 1] = (g / n) | 0;
      out[o + 2] = (bl / n) | 0;
    } else {
      out[o] = 180; out[o + 1] = 180; out[o + 2] = 180;
    }
    if (LEMIT[id] > 0) out[o + 3] = Math.min(255, 130 + LEMIT[id] * 8);
    else if (FLUID[id] === 1) out[o + 3] = 2;
    else if (OPAQUE[id]) out[o + 3] = 100;
    else out[o + 3] = 60;
  }
  return out;
}

export class VoxelRTVolume {
  constructor(gl) {
    this.gl = gl;
    this.voxBuf = new Uint16Array(VOX_X * VOX_Y * VOX_Z);
    this.lightBuf = new Float32Array(MAX_RT_LIGHTS * 2 * 4);
    this.cachedLights = [];
    this.lightCount = 0;
    this.originX = 0;
    this.originY = 0;
    this.originZ = 0;
    this._lastCX = 1e9;
    this._lastCY = 1e9;
    this._lastCZ = 1e9;
    this._frameTick = 0;
    this._lastChunks = -1;

    this.voxelTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.voxelTex);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R16UI, VOX_X, VOX_Y, VOX_Z);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

    this.palTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, BLOCK_CAP, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildBlockPaletteData());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.lightsTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.lightsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX_RT_LIGHTS, 2, 0, gl.RGBA, gl.FLOAT, this.lightBuf);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindTexture(gl.TEXTURE_3D, null);
  }

  refreshPalette() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BLOCK_CAP, 1, gl.RGBA, gl.UNSIGNED_BYTE, buildBlockPaletteData());
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  update(world, cam) {
    if (!world || !cam) return;
    const gl = this.gl;
    this._frameTick++;
    const moved = Math.abs(cam.x - this._lastCX) > 10 || Math.abs(cam.y - this._lastCY) > 10 || Math.abs(cam.z - this._lastCZ) > 10;
    const needRebuild = moved || this._lastChunks !== world.chunks.size || (this._frameTick % 24 === 1);

    if (needRebuild) {
      this._lastCX = cam.x;
      this._lastCY = cam.y;
      this._lastCZ = cam.z;
      this._lastChunks = world.chunks.size;
      const ox = Math.floor(cam.x) - (VOX_X >> 1);
      const oy = Math.max(0, Math.min(128 - VOX_Y, Math.floor(cam.y) - (VOX_Y >> 1)));
      const oz = Math.floor(cam.z) - (VOX_Z >> 1);
      this.originX = ox;
      this.originY = oy;
      this.originZ = oz;
      this.voxBuf.fill(0);

      const candidates = [];
      const cx0 = ox >> 4, cx1 = (ox + VOX_X - 1) >> 4;
      const cz0 = oz >> 4, cz1 = (oz + VOX_Z - 1) >> 4;
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const ch = world.chunkAt(cx, cz);
          if (!ch || !ch.blocks) continue;
          const cb = ch.blocks;
          const wxBase = cx << 4, wzBase = cz << 4;
          const lx0 = Math.max(0, ox - wxBase), lx1 = Math.min(15, ox + VOX_X - 1 - wxBase);
          const lz0 = Math.max(0, oz - wzBase), lz1 = Math.min(15, oz + VOX_Z - 1 - wzBase);
          for (let lz = lz0; lz <= lz1; lz++) {
            const vz = wzBase + lz - oz;
            const zOff = vz * VOX_X * VOX_Y;
            for (let lx = lx0; lx <= lx1; lx++) {
              const vx = wxBase + lx - ox;
              const colBase = (lx << 11) | (lz << 7);
              const dstBase = zOff + vx;
              for (let vy = 0; vy < VOX_Y; vy++) {
                const wy = oy + vy;
                const id = cb[colBase | wy];
                if (id) {
                  this.voxBuf[dstBase + vy * VOX_X] = id;
                  const emit = LEMIT[id];
                  if (emit > 0) {
                    const wx = wxBase + lx + 0.5, wyC = wy + 0.5, wz = wzBase + lz + 0.5;
                    const d2 = (wx - cam.x) ** 2 + (wyC - cam.y) ** 2 + (wz - cam.z) ** 2;
                    if (d2 < 44 * 44) {
                      candidates.push({ x: wx, y: wyC, z: wz, emit, id, d2 });
                    }
                  }
                }
              }
            }
          }
        }
      }

      candidates.sort((a, b) => a.d2 - b.d2);
      const count = Math.min(MAX_RT_LIGHTS, candidates.length);
      this.cachedLights.length = count;
      for (let i = 0; i < count; i++) {
        const c = candidates[i];
        const blk = blocks[c.id];
        const rgb = lightRgbForKey(blk ? blk.key : '');
        this.cachedLights[i] = {
          x: c.x, y: c.y, z: c.z,
          radius: 4.0 + c.emit * 0.5,
          r: rgb[0], g: rgb[1], b: rgb[2],
          intensity: (c.emit / 15) * 1.45,
        };
      }
      this.lightCount = count;

      gl.bindTexture(gl.TEXTURE_3D, this.voxelTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, VOX_X, VOX_Y, VOX_Z, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.voxBuf);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.bindTexture(gl.TEXTURE_3D, null);
    }

    // Update camera-relative analytic light positions every frame
    if (this.lightCount > 0) {
      const lb = this.lightBuf;
      const row2 = MAX_RT_LIGHTS * 4;
      for (let i = 0; i < this.lightCount; i++) {
        const L = this.cachedLights[i];
        const o = i * 4;
        lb[o] = L.x - cam.x;
        lb[o + 1] = L.y - cam.y;
        lb[o + 2] = L.z - cam.z;
        lb[o + 3] = L.radius;
        lb[row2 + o] = L.r;
        lb[row2 + o + 1] = L.g;
        lb[row2 + o + 2] = L.b;
        lb[row2 + o + 3] = L.intensity;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.lightsTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_RT_LIGHTS, 2, gl.RGBA, gl.FLOAT, lb);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  dispose() {
    const gl = this.gl;
    if (this.voxelTex) gl.deleteTexture(this.voxelTex);
    if (this.palTex) gl.deleteTexture(this.palTex);
    if (this.lightsTex) gl.deleteTexture(this.lightsTex);
    this.voxelTex = this.palTex = this.lightsTex = null;
  }
}

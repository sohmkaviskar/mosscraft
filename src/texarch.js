// Modular Texture Architecture: pack.mcmeta parser, flipbook .mcmeta descriptors,
// resolution-independent RGBA rescaling, procedural bevel/relief shading, and TexRegistry.

export function parsePackMcmeta(raw) {
  if (!raw) return { ok: false, format: 0, description: '', supportedFormats: null, error: 'Empty pack.mcmeta' };
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { ok: false, format: 0, description: '', supportedFormats: null, error: 'Invalid JSON in pack.mcmeta' };
    }
  }
  const pack = data && typeof data === 'object' ? data.pack : null;
  if (!pack || typeof pack !== 'object') {
    return { ok: false, format: 0, description: '', supportedFormats: null, error: 'Missing "pack" object in pack.mcmeta' };
  }
  const format = Number.isInteger(pack.pack_format) ? pack.pack_format : 0;
  const description = typeof pack.description === 'string'
    ? pack.description.slice(0, 240)
    : (pack.description && typeof pack.description.text === 'string' ? pack.description.text.slice(0, 240) : '');
  const sf = pack.supported_formats;
  let supportedFormats = null;
  if (Array.isArray(sf) && sf.length >= 2) supportedFormats = [sf[0] | 0, sf[1] | 0];
  else if (sf && typeof sf === 'object' && 'min_inclusive' in sf && 'max_inclusive' in sf) {
    supportedFormats = [sf.min_inclusive | 0, sf.max_inclusive | 0];
  } else if (Number.isInteger(sf)) {
    supportedFormats = [sf, sf];
  }
  return { ok: format > 0, format, description, supportedFormats, error: format > 0 ? '' : 'Missing valid pack_format' };
}

export function parseAnimMcmeta(raw) {
  if (!raw) return null;
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  const anim = data && typeof data === 'object' ? data.animation : null;
  if (!anim || typeof anim !== 'object') return null;
  const frametime = Math.max(1, (anim.frametime | 0) || 1);
  const interpolate = !!anim.interpolate;
  const frames = Array.isArray(anim.frames)
    ? anim.frames.map((f) => (typeof f === 'number' ? { index: f | 0, time: frametime } : { index: (f && f.index) | 0, time: Math.max(1, (f && f.time) | 0 || frametime) }))
    : null;
  return { frametime, interpolate, frames };
}

export function resolvePackAssetPath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const texIdx = norm.indexOf('textures/');
  const sub = texIdx >= 0 ? norm.slice(texIdx + 'textures/'.length) : norm;
  if (!sub.endsWith('.png')) return null;
  const noExt = sub.slice(0, -4);
  if (noExt.startsWith('block/')) return { category: 'block', name: noExt.slice(6) };
  if (noExt.startsWith('blocks/')) return { category: 'block', name: noExt.slice(7) };
  if (noExt.startsWith('item/')) return { category: 'item', name: `item_${noExt.slice(5)}` };
  if (noExt.startsWith('items/')) return { category: 'item', name: `item_${noExt.slice(6)}` };
  if (noExt.startsWith('entity/')) return { category: 'entity', name: noExt.slice(7) };
  const slash = noExt.lastIndexOf('/');
  return { category: 'unknown', name: slash >= 0 ? noExt.slice(slash + 1) : noExt };
}

export function rescaleRGBA(src, sw, sh, dw, dh) {
  if (sw === dw && sh === dh) return new Uint8ClampedArray(src);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = ((y * sh) / dh) | 0;
    for (let x = 0; x < dw; x++) {
      const sx = ((x * sw) / dw) | 0;
      const si = (sy * sw + sx) * 4;
      const di = (y * dw + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

export function applyBevelRelief(rgba, w = 16, h = 16, strength = 0.08) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] === 0) continue;
      let mul = 1;
      if (x === 0 || y === 0) mul += strength;
      else if (x === w - 1 || y === h - 1) mul -= strength;
      rgba[i] = Math.min(255, Math.max(0, (rgba[i] * mul) | 0));
      rgba[i + 1] = Math.min(255, Math.max(0, (rgba[i + 1] * mul) | 0));
      rgba[i + 2] = Math.min(255, Math.max(0, (rgba[i + 2] * mul) | 0));
    }
  }
  return rgba;
}

export class TexRegistry {
  constructor(tileSize = 16) {
    this.tileSize = tileSize;
    this.layers = new Map();
  }
  register(name, opts = {}) {
    const desc = {
      name,
      category: opts.category || (name.startsWith('item_') ? 'item' : 'block'),
      w: opts.w || this.tileSize,
      h: opts.h || this.tileSize,
      frames: opts.frames || 1,
      frametime: opts.frametime || 1,
      interpolate: !!opts.interpolate,
      emissive: !!opts.emissive,
    };
    this.layers.set(name, desc);
    return desc;
  }
  get(name) {
    return this.layers.get(name) || null;
  }
}

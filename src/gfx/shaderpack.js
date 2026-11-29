// Shader Pack & Custom Shader Base: manifest validation, Iris/OptiFine-style pass slot
// overrides, standard shader uniform contract, and folder pack loading.

export const ALLOWED_SHADER_PASSES = Object.freeze(['final', 'composite_bright', 'composite_down', 'composite_up']);
const MAX_GLSL_BYTES = 65536;

export function validateShaderPack(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Shader pack manifest must be an object' };
  const id = typeof raw.id === 'string' && /^[a-z0-9_-]{2,40}$/i.test(raw.id) ? raw.id.toLowerCase() : '';
  if (!id) return { ok: false, error: 'Shader pack requires a valid alphanumeric id' };
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 64) : id;
  const author = typeof raw.author === 'string' ? raw.author.trim().slice(0, 64) : 'Unknown';
  const version = typeof raw.version === 'string' ? raw.version.trim().slice(0, 24) : '1.0.0';
  const defines = Array.isArray(raw.defines)
    ? raw.defines.filter((d) => typeof d === 'string' && /^[A-Z0-9_ ]{1,64}$/.test(d))
    : [];
  const passes = {};
  if (raw.passes && typeof raw.passes === 'object') {
    for (const key of ALLOWED_SHADER_PASSES) {
      const p = raw.passes[key];
      if (!p || typeof p !== 'object') continue;
      const fs = typeof p.fs === 'string' && p.fs.length <= MAX_GLSL_BYTES ? p.fs : null;
      const vs = typeof p.vs === 'string' && p.vs.length <= MAX_GLSL_BYTES ? p.vs : null;
      if (fs || vs) passes[key] = { vs, fs };
    }
  }
  const uniforms = {};
  if (raw.uniforms && typeof raw.uniforms === 'object') {
    for (const [k, v] of Object.entries(raw.uniforms)) {
      if (/^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/.test(k) && typeof v === 'number' && Number.isFinite(v)) {
        uniforms[k] = v;
      }
    }
  }
  return { ok: true, pack: { id, name, author, version, defines, passes, uniforms } };
}

export class ShaderUniformContract {
  constructor() {
    this.u_time = 0;
    this.u_frameTime = 0.016;
    this.u_sunAngle = 0;
    this.u_sunDir = new Float32Array(3);
    this.u_rainStrength = 0;
    this.u_fogColor = new Float32Array(3);
    this.u_camPos = new Float32Array(3);
    this.u_resolution = new Float32Array(2);
  }
  update({ time = 0, frameTime = 0.016, sunAngle = 0, sunDir = null, rain = 0, fogColor = null, cam = null, w = 1, h = 1 }) {
    this.u_time = time;
    this.u_frameTime = frameTime;
    this.u_sunAngle = sunAngle;
    this.u_rainStrength = rain;
    if (sunDir) this.u_sunDir.set(sunDir);
    if (fogColor) this.u_fogColor.set(fogColor);
    if (cam) { this.u_camPos[0] = cam.x; this.u_camPos[1] = cam.y; this.u_camPos[2] = cam.z; }
    this.u_resolution[0] = w;
    this.u_resolution[1] = h;
    return this;
  }
}

export async function parseShaderFolder(fileList) {
  if (!fileList) return { ok: false, error: 'No files selected' };
  const byName = new Map();
  for (const f of fileList) {
    const p = (f.webkitRelativePath || f.name || '').replace(/\\/g, '/').toLowerCase();
    const base = p.split('/').pop();
    if (base) byName.set(base, f);
  }
  const mf = byName.get('shaderpack.json');
  if (!mf || typeof mf.text !== 'function') return { ok: false, error: 'Missing shaderpack.json' };
  let raw;
  try { raw = JSON.parse(await mf.text()); } catch { return { ok: false, error: 'Invalid shaderpack.json' }; }
  const passes = {};
  for (const slot of ALLOWED_SHADER_PASSES) {
    const fsh = byName.get(`${slot}.fsh`) || byName.get(`${slot}.glsl`);
    const vsh = byName.get(`${slot}.vsh`);
    if (fsh && typeof fsh.text === 'function') {
      passes[slot] = { fs: await fsh.text(), vs: vsh && typeof vsh.text === 'function' ? await vsh.text() : null };
    }
  }
  if (Object.keys(passes).length) raw.passes = { ...(raw.passes || {}), ...passes };
  return validateShaderPack(raw);
}

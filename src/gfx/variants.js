// Builds shader programs from a pass name plus the preprocessor defines of a tier, compiles each
// combination once and reuses it. The actual compiling is done by the renderer (so uniform lookup
// works exactly like for the original programs); this class only decides what to compile.
import { withDefines } from './glslutil.js';

export class VariantManager {
  // compile(vs, fs) -> { p, u }  (Renderer._program)
  constructor(compile, sources) {
    this.compile = compile;
    this.sources = sources;      // { passName: { vs, fs } }
    this.cache = new Map();
  }
  get(pass, defines = []) {
    const key = pass + '|' + defines.join(',');
    let program = this.cache.get(key);
    if (program) return program;
    const src = this.sources[pass];
    if (!src) throw new Error(`unknown shader pass "${pass}"`);
    const all = src.defs ? src.defs.concat(defines) : defines; // a pass may carry its own defines
    program = this.compile(withDefines(src.vs, all), withDefines(src.fs, all));
    this.cache.set(key, program);
    return program;
  }
  // Compiles every pass in "plan" ({ pass, defines }[]) and reports problems instead of throwing,
  // so the smoke test can list every broken variant at once.
  tryAll(plan) {
    return plan.map(({ name, pass, defines }) => {
      try {
        this.get(pass, defines);
        return { name, ok: true, log: '' };
      } catch (e) {
        return { name, ok: false, log: String(e && e.message ? e.message : e) };
      }
    });
  }
  // after a lost context every handle is invalid
  clear() {
    this.cache.clear();
  }
}

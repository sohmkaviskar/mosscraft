// The shader pipeline: owns the chosen tier, the offscreen targets and the full-screen passes.
//
// The renderer keeps its original Direct_Path. This class is only "active" for Low/Medium/High; while it
// is inactive (Off, a failed setup, a lost context) the renderer draws exactly as it always did.
//
// Passes are named like Iris/OptiFine passes so a pack loader could later fill the same slots.
import { PRESETS, TIER_NAMES, PRESET_NAMES, isTier, tierBudget, tierDefines, isRtTier, isUpscaler, rtBudget, upscalerBudget } from './tiers.js';
import { VariantManager } from './variants.js';
import { RenderTargets } from './targets.js';
import { bloomChain } from './bloommath.js';
import { POST_VS, POST_FS } from './glsl/post.js';
import { BLOOM_FS } from './glsl/bloom.js';
import { ShaderUniformContract } from './shaderpack.js';

// Shader sources by pass name. "composite" passes build the bloom chain; "final" shows the result.
// The gbuffers_* passes reuse the renderer's own programs and are added as the tiers need them.
export const PASS_SOURCES = {
  final: { vs: POST_VS, fs: POST_FS },
  composite_bright: { vs: POST_VS, fs: BLOOM_FS, defs: ['BLOOM_MODE 0'] },
  composite_down: { vs: POST_VS, fs: BLOOM_FS, defs: ['BLOOM_MODE 1'] },
  composite_up: { vs: POST_VS, fs: BLOOM_FS, defs: ['BLOOM_MODE 2'] },
};

const BLOOM_PASSES = ['composite_bright', 'composite_down', 'composite_up'];

// Sky pixels only glow when almost white (the sun and moon); the pale haze must not.
const SKY_BLOOM_THRESHOLD = 0.97;

// Which passes a tier needs (each is compiled up front, when the tier is selected).
export function passesFor(tier) {
  if (!isTier(tier) || tier === 'off') return [];
  const list = ['final'];
  if (tierBudget(tier).bloomMips > 0) list.push(...BLOOM_PASSES);
  return list;
}

// The defines of the final pass, with or without bloom/dof/photoFx/rt/upscaler.
export function finalDefines(tier, preset, withBloom, withDof = false, withPhotoFx = false, rtTier = 'off', upscaler = 'off') {
  let d = tier === 'off' ? ['SHADER_PIPELINE'] : tierDefines(tier, preset);
  if (!withBloom) d = d.filter((x) => !x.startsWith('SHADER_BLOOM_MIPS'));
  else if (!d.some((x) => x.startsWith('SHADER_BLOOM_MIPS'))) d.push('SHADER_BLOOM_MIPS 4');
  if (withDof) d = [...d, 'SHADER_DOF'];
  if (withPhotoFx) d = [...d, 'SHADER_PHOTO_FX'];
  if (isRtTier(rtTier) && rtTier !== 'off') {
    const rb = rtBudget(rtTier);
    d = [...d, 'SHADER_RT', `SHADER_RT_STEPS ${rb.steps}`, `SHADER_RT_GI ${rb.giSamples}`];
    if (rb.ssr) d.push('SHADER_RT_SSR');
  }
  if (isUpscaler(upscaler) && upscaler !== 'off') {
    d = [...d, 'SHADER_CAS'];
  }
  return d;
}

export class ShaderPipeline {
  constructor(renderer, onNotice = null) {
    this.r = renderer;
    this.gl = renderer.gl;
    this.onNotice = onNotice;
    this.variants = new VariantManager((vs, fs) => renderer._program(vs, fs), PASS_SOURCES);
    this.targets = new RenderTargets(this.gl);
    this.requested = 'off';       // what the player chose
    this.effective = 'off';       // what is actually running (Off after a failure)
    this.preset = 'vanilla';
    this.lost = false;
    this.bloomOn = false;         // bloom can be switched off on its own if its targets fail
    this.bloomKey = '';
    this.dof = { enabled: false, focusDist: 12, aperture: 1.5, maxBlur: 0.6, bokeh: true };
    this.photoFx = { enabled: false, filter: 0, intensity: 1, grain: 0, vignette: 0, aberration: 0, letterbox: 0, exposure: 1, contrast: 1 };
    this.rtTier = 'off';
    this.upscaler = 'off';
    this.noticed = new Set();
    this.programs = {};
    this.stats = { setups: 0, failures: 0 };
    this.customPack = null;
    this.uniforms = new ShaderUniformContract();
  }

  applyShaderPack(pack) {
    if (!pack || !pack.passes) return false;
    this.customPack = pack;
    const sources = { ...PASS_SOURCES };
    for (const [slot, ov] of Object.entries(pack.passes)) {
      if (!sources[slot]) continue;
      sources[slot] = {
        ...sources[slot],
        vs: ov.vs || sources[slot].vs,
        fs: ov.fs || sources[slot].fs,
      };
    }
    this.variants.clear();
    this.variants = new VariantManager((vs, fs) => this.r._program(vs, fs), sources);
    if (this.requested === 'off') this.requested = 'low';
    this._setup();
    return this.effective !== 'off';
  }

  clearShaderPack() {
    this.customPack = null;
    this.variants.clear();
    this.variants = new VariantManager((vs, fs) => this.r._program(vs, fs), PASS_SOURCES);
    this._setup();
  }

  get active() {
    return (this.effective !== 'off' || this.dof.enabled || this.photoFx.enabled || this.rtTier !== 'off' || this.upscaler !== 'off') && !this.lost;
  }
  get budget() {
    return tierBudget(this.effective);
  }
  get look() {
    return PRESETS[this.preset];
  }

  // Called from applySettings(). Cheap when nothing changed. Changing only the look just stores it
  // (the values are uniforms); changing the tier rebuilds the targets and programs for that tier.
  setSettings(tier, preset, rtTier = this.rtTier, upscaler = this.upscaler) {
    if (PRESET_NAMES.includes(preset)) this.preset = preset;
    if (!isTier(tier)) tier = 'off';
    const nextRt = isRtTier(rtTier) ? rtTier : 'off';
    const nextUp = isUpscaler(upscaler) ? upscaler : 'off';
    if (tier === this.requested && nextRt === this.rtTier && nextUp === this.upscaler) return;
    this.requested = tier;
    this.rtTier = nextRt;
    this.upscaler = nextUp;
    this._setup();
  }

  setDof(dof) {
    const prev = this.dof.enabled;
    Object.assign(this.dof, dof || {});
    if (this.dof.enabled !== prev) this._setup();
  }

  setPhotoFx(fx) {
    const prev = this.photoFx.enabled;
    Object.assign(this.photoFx, fx || {});
    if (this.photoFx.enabled !== prev) this._setup();
  }

  _setup() {
    this.targets.releaseAll();
    this.programs = {};
    this.effective = 'off';
    this.bloomOn = false;
    this.bloomKey = '';
    this.stats.setups++;
    if ((this.requested === 'off' && !this.dof.enabled && !this.photoFx.enabled && this.rtTier === 'off' && this.upscaler === 'off') || this.lost) return;
    try {
      const rtBloom = this.rtTier !== 'off' && this.rtTier !== 'lite';
      const wantBloom = (this.requested !== 'off' && this.budget_of(this.requested).bloomMips > 0) || rtBloom;
      const passes = new Set(passesFor(this.requested));
      if (wantBloom) { passes.add('composite_bright'); passes.add('composite_down'); passes.add('composite_up'); }
      for (const pass of passes) {
        if (pass === 'final') continue;
        this.programs[pass] = this.variants.get(pass, []);
      }
      this.programs.final = this.variants.get('final', finalDefines(this.requested, this.preset, wantBloom, !!this.dof.enabled, !!this.photoFx.enabled, this.rtTier, this.upscaler));
      this.effective = this.requested;
      this.bloomOn = wantBloom;
    } catch (err) {
      this._fail('compile', 'Shaders are not available on this device, using the standard renderer.', err);
    }
  }

  budget_of(tier) {
    return tierBudget(tier);
  }

  // Falls back to the Direct_Path. The saved setting (this.requested) is left alone.
  _fail(kind, message, err) {
    this.stats.failures++;
    console.warn(`[shaders] ${kind} failed:`, err && err.message ? err.message : err);
    this.targets.releaseAll();
    this.programs = {};
    this.effective = 'off';
    this.bloomOn = false;
    this._notice(kind, message);
  }

  _notice(key, message) {
    if (this.noticed.has(key)) return;
    this.noticed.add(key);
    if (this.onNotice) this.onNotice(message);
  }

  // Bloom failed on its own: keep everything else, draw the final pass without the bloom term.
  _disableBloom(err) {
    console.warn('[shaders] bloom targets failed:', err);
    this.targets.releaseBloom();
    this.bloomOn = false;
    try {
      this.programs.final = this.variants.get('final', finalDefines(this.effective, this.preset, false));
    } catch (e) {
      this._fail('compile', 'Shaders are not available on this device, using the standard renderer.', e);
      return;
    }
    this._notice('bloom', 'Bloom is not available on this device and was turned off.');
  }

  // Called at the start of every frame with the canvas size. Makes sure the offscreen targets exist
  // and match; returns true when this frame should go through the pipeline.
  prepare(canvasW, canvasH) {
    if (!this.active) return false;
    const scale = this.upscaler !== 'off'
      ? upscalerBudget(this.upscaler).scale
      : (this.effective !== 'off' ? this.budget.scale : rtBudget(this.rtTier).scale);
    const w = Math.max(1, Math.floor(canvasW * scale)), h = Math.max(1, Math.floor(canvasH * scale));
    const s = this.targets.scene;
    if (!s || s.width !== w || s.height !== h) {
      if (!this.targets.allocScene(w, h)) {
        this._fail('framebuffer', 'Shaders are not available on this device, using the standard renderer.', new Error('framebuffer status 0x' + (this.targets.lastStatus || 0).toString(16)));
        return false;
      }
      this.bloomKey = ''; // the chain depends on the scene size
    }
    if (this.bloomOn) {
      const mips = this.requested !== 'off' && this.budget.bloomMips > 0 ? this.budget.bloomMips : 5;
      const key = w + 'x' + h + ':' + mips;
      if (key !== this.bloomKey) {
        if (!this.targets.allocBloom(bloomChain(w, h, mips))) this._disableBloom(new Error('incomplete bloom framebuffer'));
        else this.bloomKey = key;
      }
    }
    return this.active;
  }

  // Direct the following scene draws into the offscreen target.
  bindScene() {
    const gl = this.gl, s = this.targets.scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
    gl.viewport(0, 0, s.width, s.height);
  }

  _tri() {
    const gl = this.gl;
    gl.bindVertexArray(this.r.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  // scene -> bright pass -> down chain -> up chain; level 0 then holds the glow
  _bloom() {
    const gl = this.gl, L = this.targets.bloom, s = this.targets.scene, look = this.look;
    gl.activeTexture(gl.TEXTURE0);
    const run = (prog, src, srcW, srcH, dst) => {
      gl.useProgram(prog.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.width, dst.height);
      gl.bindTexture(gl.TEXTURE_2D, src);
      gl.uniform1i(prog.u.u_src, 0);
      gl.uniform2f(prog.u.u_px, 1 / srcW, 1 / srcH);
      gl.uniform1f(prog.u.u_threshold, this.rtTier !== 'off' && this.effective === 'off' ? 0.62 : look.bloomThreshold);
      gl.uniform1f(prog.u.u_skyThreshold, SKY_BLOOM_THRESHOLD);
      if (prog.u.u_depth) gl.uniform1i(prog.u.u_depth, 1); // bright pass: scene depth on unit 1
      this._tri();
    };
    gl.disable(gl.BLEND);
    // the bright pass also reads the scene depth (texture unit 1)
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, s.depth);
    gl.activeTexture(gl.TEXTURE0);
    run(this.programs.composite_bright, s.color, s.width, s.height, L[0]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    for (let i = 1; i < L.length; i++) run(this.programs.composite_down, L[i - 1].tex, L[i - 1].width, L[i - 1].height, L[i]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = L.length - 2; i >= 0; i--) run(this.programs.composite_up, L[i + 1].tex, L[i + 1].width, L[i + 1].height, L[i]);
    gl.disable(gl.BLEND);
  }

  // Runs the post chain and writes the result to the canvas.
  finish() {
    if (!this.active || !this.targets.scene) return;
    const gl = this.gl, r = this.r, c = r.canvas, s = this.targets.scene, look = this.look;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    const bloom = this.bloomOn && this.targets.bloom;
    if (bloom) this._bloom();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, c.width, c.height);
    const p = this.programs.final;
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.color);
    gl.uniform1i(p.u.u_scene, 0);
    if (bloom) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.bloom[0].tex);
      gl.uniform1i(p.u.u_bloom, 1);
      gl.uniform1f(p.u.u_bloomStrength, this.effective === 'off' ? 0.36 : look.bloomStrength);
    }
    const needDepth = this.dof.enabled || this.rtTier !== 'off';
    if (needDepth && p.u.u_depth) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, s.depth);
      gl.uniform1i(p.u.u_depth, 2);
      if (this.dof.enabled && p.u.u_dof) {
        gl.uniform4f(p.u.u_dof, this.dof.focusDist, this.dof.aperture, this.dof.maxBlur, Math.max(48, (r.far || 160) * 2));
        if (p.u.u_dofBokeh) gl.uniform1f(p.u.u_dofBokeh, this.dof.bokeh ? 1 : 0);
      }
      if (this.rtTier !== 'off' && p.u.u_rt) {
        const rb = rtBudget(this.rtTier);
        gl.uniform4f(p.u.u_rt, rb.giRadius, 0.38 + rb.giSamples * 0.025, rb.ssr ? 0.68 : 0.0, Math.max(48, (r.far || 160) * 2));
        if (p.u.u_rtSun && r.sunDir && r.vp) {
          const sd = r.sunDir, vp = r.vp;
          const cx = vp[0] * sd[0] + vp[4] * sd[1] + vp[8] * sd[2];
          const cy = vp[1] * sd[0] + vp[5] * sd[1] + vp[9] * sd[2];
          const cw = vp[3] * sd[0] + vp[7] * sd[1] + vp[11] * sd[2];
          const sx = Math.abs(cw) > 1e-4 ? (cx / Math.abs(cw)) * 0.5 + 0.5 : 0.5;
          const sy = Math.abs(cw) > 1e-4 ? (cy / Math.abs(cw)) * 0.5 + 0.5 : 0.75;
          gl.uniform4f(p.u.u_rtSun, sx, sy, cw > 0 ? 1 : -1, r.sun || 0);
        }
      }
    }
    if (this.upscaler !== 'off' && p.u.u_casSharp) {
      gl.uniform1f(p.u.u_casSharp, upscalerBudget(this.upscaler).sharp);
    }
    gl.uniform2f(p.u.u_px, 1 / s.width, 1 / s.height);
    const baseExp = this.effective === 'off' ? 1.0 : look.exposure;
    const baseCon = this.effective === 'off' ? 1.0 : look.contrast;
    const baseSat = this.effective === 'off' ? 1.0 : look.saturation;
    const baseVig = this.effective === 'off' ? 0.0 : look.vignette;
    gl.uniform1f(p.u.u_exposure, baseExp * (this.photoFx.enabled ? this.photoFx.exposure : 1.0));
    gl.uniform1f(p.u.u_contrast, baseCon * (this.photoFx.enabled ? this.photoFx.contrast : 1.0));
    gl.uniform1f(p.u.u_saturation, baseSat);
    gl.uniform1f(p.u.u_vignette, Math.min(1.0, baseVig + (this.photoFx.enabled ? this.photoFx.vignette : 0.0)));
    if (this.photoFx.enabled && p.u.u_photoFx) {
      gl.uniform4f(p.u.u_photoFx, this.photoFx.filter, this.photoFx.intensity, this.photoFx.grain, this.photoFx.aberration);
      if (p.u.u_letterbox) gl.uniform1f(p.u.u_letterbox, this.photoFx.letterbox);
    }
    this._tri();
    if (this.dof.enabled || this.rtTier !== 'off') {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    if (bloom) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    r._boundModel = false;
  }

  // ---- context loss ---------------------------------------------------------------------------
  onContextLost() {
    this.lost = true;
    this.targets.forget();
    this.programs = {};
    this.variants.clear();
  }
  onContextRestored() {
    this.lost = false;
    this._setup();
    this._notice('context', 'Graphics were interrupted. If the picture looks wrong, go back to the title screen and reopen your world.');
  }

  // ---- diagnostics (desktop/smoke.cjs) ----------------------------------------------------------
  // Compiles every pass of every tier and look and reports each result.
  compileAll() {
    const plan = [];
    for (const tier of TIER_NAMES) {
      for (const preset of PRESET_NAMES) {
        for (const pass of passesFor(tier)) {
          const defines = pass === 'final' ? finalDefines(tier, preset, tierBudget(tier).bloomMips > 0) : [];
          plan.push({ name: `${pass}|${tier}|${preset}`, pass, defines });
        }
        if (tierBudget(tier).bloomMips > 0) {
          plan.push({ name: `final-no-bloom|${tier}|${preset}`, pass: 'final', defines: finalDefines(tier, preset, false) });
        }
      }
    }
      for (const rt of ['lite', 'low', 'medium', 'high', 'ultra', 'extreme']) {
        plan.push({ name: `rt|${rt}|cas`, pass: 'final', defines: finalDefines('off', 'cinematic', rt !== 'lite', false, false, rt, 'quality') });
      }
      return this.variants.tryAll(plan);
  }
}

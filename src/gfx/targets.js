// GPU render targets for the shader pipeline. They are created when a tier is selected or the
// canvas is resized, never while a frame is being drawn, and released when the tier goes back to Off.

export class RenderTargets {
  constructor(gl) {
    this.gl = gl;
    this.scene = null;   // { fbo, color, depth, width, height }
    this.history = null; // [texA, texB] for temporal SSGI/SSR reprojection
    this.denoise = null; // scratch target for SVGF A-Trous denoiser
    this.histFbo = null;
    this.histIdx = 0;
    this.hasFloat = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_color_buffer_float'));
  }

  _createColorDepthTarget(width, height, withDepth = true, withGbuf = false) {
    const gl = this.gl;
    const mkTex = (fmt) => {
      const color = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, color);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      let gbuf = null;
      if (withGbuf) {
        gbuf = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, gbuf);
        gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      let depth = null;
      if (withDepth) {
        depth = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, depth);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      if (gbuf) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, gbuf, 0);
      if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        this.lastStatus = status;
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(color);
        if (gbuf) gl.deleteTexture(gbuf);
        if (depth) gl.deleteTexture(depth);
        return null;
      }
      return { fbo, color, gbuf, depth, width, height };
    };
    if (this.hasFloat && gl.RGBA16F) {
      const hdr = mkTex(gl.RGBA16F);
      if (hdr) return hdr;
    }
    return mkTex(gl.RGBA8);
  }

  // Colour uses RGBA16F when EXT_color_buffer_float is available (true HDR), falling back cleanly to RGBA8.
  allocScene(width, height, withGbuf = false) {
    this.releaseScene();
    this.scene = this._createColorDepthTarget(width, height, true, withGbuf);
    return !!this.scene;
  }

  allocHistory(width, height) {
    const gl = this.gl;
    this.releaseHistory();
    const a = this._createColorDepthTarget(width, height, false);
    const b = this._createColorDepthTarget(width, height, false);
    if (!a || !b) {
      if (a) { gl.deleteFramebuffer(a.fbo); gl.deleteTexture(a.color); }
      if (b) { gl.deleteFramebuffer(b.fbo); gl.deleteTexture(b.color); }
      return false;
    }
    this.history = [a, b];
    this.histIdx = 0;
    return true;
  }

  releaseHistory() {
    const gl = this.gl;
    if (!this.history) return;
    for (const h of this.history) {
      gl.deleteFramebuffer(h.fbo);
      gl.deleteTexture(h.color);
    }
    this.history = null;
  }

  allocDenoise(width, height) {
    this.releaseDenoise();
    this.denoise = this._createColorDepthTarget(width, height, false, false);
    return !!this.denoise;
  }

  releaseDenoise() {
    const gl = this.gl, d = this.denoise;
    if (!d) return;
    gl.deleteFramebuffer(d.fbo);
    gl.deleteTexture(d.color);
    this.denoise = null;
  }

  releaseScene() {
    const gl = this.gl, s = this.scene;
    if (!s) return;
    gl.deleteFramebuffer(s.fbo);
    gl.deleteTexture(s.color);
    if (s.gbuf) gl.deleteTexture(s.gbuf);
    gl.deleteTexture(s.depth);
    this.scene = null;
  }

  // The bloom chain: one small colour-only target per level (sizes from bloomChain()).
  // Returns false (and keeps nothing) if any level cannot be created.
  allocBloom(sizes) {
    const gl = this.gl;
    this.releaseBloom();
    const levels = [];
    let ok = true;
    for (const { width, height } of sizes) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      levels.push({ tex, fbo, width, height });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.bloom = levels;
    if (!ok) { this.releaseBloom(); return false; }
    return true;
  }

  releaseBloom() {
    const gl = this.gl;
    for (const l of this.bloom || []) {
      gl.deleteFramebuffer(l.fbo);
      gl.deleteTexture(l.tex);
    }
    this.bloom = null;
  }

  releaseAll() {
    this.releaseScene();
    this.releaseHistory();
    this.releaseDenoise();
    this.releaseBloom();
  }

  // after a lost context the handles are gone; just forget them
  forget() {
    this.scene = null;
    this.history = null;
    this.denoise = null;
    this.bloom = null;
  }
}

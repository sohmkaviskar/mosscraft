// GPU render targets for the shader pipeline. They are created when a tier is selected or the
// canvas is resized, never while a frame is being drawn, and released when the tier goes back to Off.

export class RenderTargets {
  constructor(gl) {
    this.gl = gl;
    this.scene = null;   // { fbo, color, depth, width, height }
    this.hasFloat = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_color_buffer_float'));
  }

  // Colour uses RGBA16F when EXT_color_buffer_float is available (true HDR), falling back cleanly to RGBA8.
  // Returns false if the framebuffer is not complete.
  allocScene(width, height) {
    const gl = this.gl;
    this.releaseScene();
    const mkTarget = (fmt, internalFmt, type) => {
      const color = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, color);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internalFmt, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const depth = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        this.lastStatus = status;
        gl.deleteFramebuffer(fbo); gl.deleteTexture(color); gl.deleteTexture(depth);
        return null;
      }
      return { fbo, color, depth, width, height, fmt };
    };
    if (this.hasFloat && gl.RGBA16F) {
      this.scene = mkTarget('rgba16f', gl.RGBA16F, gl.HALF_FLOAT);
    }
    if (!this.scene) {
      this.scene = mkTarget('rgba8', gl.RGBA8, gl.UNSIGNED_BYTE);
    }
    return !!this.scene;
  }

  releaseScene() {
    const gl = this.gl, s = this.scene;
    if (!s) return;
    gl.deleteFramebuffer(s.fbo);
    gl.deleteTexture(s.color);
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
    this.releaseBloom();
  }

  // after a lost context the handles are gone; just forget them
  forget() {
    this.scene = null;
    this.bloom = null;
  }
}

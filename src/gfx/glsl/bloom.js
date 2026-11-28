// Bloom passes. One fragment shader with three modes, chosen by the BLOOM_MODE define:
//   0  bright pass   scene -> level 0 (half size), keeps only what is brighter than the threshold
//   1  downsample    level i-1 -> level i, a soft 5-tap filter
//   2  upsample      level i+1 -> level i, a soft 8-tap tent filter, added on top (blend ONE, ONE)
// The vertex shader is the full-screen triangle from post.js.

export const BLOOM_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_px;          // size of one SOURCE texel in uv units
uniform sampler2D u_depth;  // mode 0: scene depth, so the bright sky can be told apart from lamps
uniform float u_threshold;  // mode 0: brightness above which geometry glows
uniform float u_skyThreshold; // mode 0: sky pixels only glow when almost white (the sun)
in vec2 v_uv;
out vec4 o;
void main() {
#if BLOOM_MODE == 0
  vec3 c = (texture(u_src, v_uv + u_px * vec2(-0.5, -0.5)).rgb
          + texture(u_src, v_uv + u_px * vec2( 0.5, -0.5)).rgb
          + texture(u_src, v_uv + u_px * vec2(-0.5,  0.5)).rgb
          + texture(u_src, v_uv + u_px * vec2( 0.5,  0.5)).rgb) * 0.25;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // the sky is cleared to the far plane (depth 1.0); the scene is 8-bit, so its pale haze is almost
  // as bright as a torch and needs its own, much higher threshold
  float t = texture(u_depth, v_uv).r >= 0.99999 ? u_skyThreshold : u_threshold;
  // 0 at the threshold, 1 for pure white, so a pixel just over the line barely glows
  float k = max(l - t, 0.0) / max(l, 0.0001) / max(1.0 - t, 0.001);
  o = vec4(c * k, 1.0);
#elif BLOOM_MODE == 1
  vec3 c = texture(u_src, v_uv).rgb * 4.0;
  c += texture(u_src, v_uv + u_px * vec2(-1.0, -1.0)).rgb;
  c += texture(u_src, v_uv + u_px * vec2( 1.0, -1.0)).rgb;
  c += texture(u_src, v_uv + u_px * vec2(-1.0,  1.0)).rgb;
  c += texture(u_src, v_uv + u_px * vec2( 1.0,  1.0)).rgb;
  o = vec4(c / 8.0, 1.0);
#else
  vec2 h = u_px * 0.5;
  vec3 c = texture(u_src, v_uv + vec2(-h.x * 2.0, 0.0)).rgb;
  c += texture(u_src, v_uv + vec2(-h.x,  h.y)).rgb * 2.0;
  c += texture(u_src, v_uv + vec2(0.0,  h.y * 2.0)).rgb;
  c += texture(u_src, v_uv + vec2( h.x,  h.y)).rgb * 2.0;
  c += texture(u_src, v_uv + vec2( h.x * 2.0, 0.0)).rgb;
  c += texture(u_src, v_uv + vec2( h.x, -h.y)).rgb * 2.0;
  c += texture(u_src, v_uv + vec2(0.0, -h.y * 2.0)).rgb;
  c += texture(u_src, v_uv + vec2(-h.x, -h.y)).rgb * 2.0;
  o = vec4(c / 12.0, 1.0);
#endif
}`;

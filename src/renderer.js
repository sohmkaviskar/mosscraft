// WebGL2 renderer: terrain, sky, clouds, entities, particles, overlays and the first-person hand.
import { m4, Frustum, clamp, lerp } from './math.js';
import { TEX, texId, ANIM_FRAMES, B, blocks, BLOCK_CAP, SHAPE, SH, WH, getBoxes } from './blocks.js';
import { buildArrayData, buildPbrArrayData, getTex, sunImage, moonImage } from './textures.js';
import { meshSingle, FACE_SHADE } from './mesher.js';
import { items, I } from './items.js';
import { mulberry32, Perlin } from './noise.js';
import { ShaderPipeline } from './gfx/pipeline.js';
import { VoxelRTVolume } from './gfx/voxel_rt.js';

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in float a_layer;
layout(location=2) in vec2 a_uv;
layout(location=5) in float a_flags;
uniform mat4 u_vp;
uniform vec3 u_offset;
uniform vec3 u_frames;
out vec3 v_uvl;
out float v_nomip;
void main() {
  vec3 p = a_pos / 256.0 - 1.0 + u_offset;
  gl_Position = u_vp * vec4(p, 1.0);
  float anim = mod(a_flags, 4.0);
  float layer = a_layer + (anim > 2.5 ? u_frames.z : anim > 1.5 ? u_frames.y : anim > 0.5 ? u_frames.x : 0.0);
  v_nomip = mod(floor(a_flags / 4.0), 2.0);
  v_uvl = vec3(a_uv / 128.0, layer);
}`;
const SHADOW_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray u_tex;
in vec3 v_uvl;
in float v_nomip;
void main() {
  vec4 t = v_nomip > 0.5 ? textureLod(u_tex, v_uvl, 0.0) : texture(u_tex, v_uvl);
  if (t.a < 0.5) discard;
}`;
const CHUNK_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in float a_layer;
layout(location=2) in vec2 a_uv;
layout(location=3) in vec2 a_light;
layout(location=4) in vec3 a_color;
layout(location=5) in float a_flags;
uniform mat4 u_vp;
uniform vec3 u_offset;
uniform vec3 u_frames;
uniform vec2 u_lightOverride;
uniform float u_fogDist;
out vec3 v_uvl;
out vec3 v_ao;
out vec2 v_light;
out vec3 v_pos;
out float v_dist;
out float v_nomip;
out float v_anim;
void main() {
  vec3 p = a_pos / 256.0 - 1.0 + u_offset;
  gl_Position = u_vp * vec4(p, 1.0);
  float anim = mod(a_flags, 4.0);
  float layer = a_layer + (anim > 2.5 ? u_frames.z : anim > 1.5 ? u_frames.y : anim > 0.5 ? u_frames.x : 0.0);
  v_nomip = mod(floor(a_flags / 4.0), 2.0); // bit 2 only; bits 3-7 carry sway data
  v_anim = anim;
  v_uvl = vec3(a_uv / 128.0, layer);
  v_ao = a_color;
  v_light = u_lightOverride.x >= 0.0 ? u_lightOverride : a_light;
  v_pos = p;
  v_dist = u_fogDist >= 0.0 ? u_fogDist : length(p);
}`;
const CHUNK_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray u_tex;
uniform sampler2DArray u_pbrTex;
uniform sampler2D u_shadowTex;
uniform sampler2D u_lightsTex;
uniform int u_lightCount;
uniform mat4 u_shadowVp;
uniform mat4 u_view;
uniform float u_sun;
uniform float u_gamma;
uniform float u_heldLight;
uniform vec2 u_lightOverride;
uniform vec3 u_fogColor;
uniform vec2 u_fog;
uniform float u_alphaTest;
uniform vec4 u_overlay;
uniform float u_alpha;
uniform vec4 u_colorCorrect;
uniform vec4 u_rtChunk; // x=rtLevel (0..6), yzw=sunDir
uniform float u_time;
in vec3 v_uvl;
in vec3 v_ao;
in vec2 v_light;
in vec3 v_pos;
in float v_dist;
in float v_nomip;
in float v_anim;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o_gbuf;
vec3 lightColor(float sky, float blk) {
  float s = sky / (4.0 - 3.0 * sky);
  float b = blk / (4.0 - 3.0 * blk);
  float f1 = u_sun * 0.95 + 0.05;
  float f2 = s * f1;
  float f3 = b * 1.5;
  float k = u_sun * 0.65 + 0.35;
  vec3 c = vec3(f2 * k + f3, f2 * k + f3 * ((f3 * 0.6 + 0.4) * 0.6 + 0.4), f2 + f3 * (f3 * f3 * 0.6 + 0.4));
  c = clamp(c * 0.96 + 0.03, 0.0, 1.0);
  vec3 inv = 1.0 - c;
  c = mix(c, 1.0 - inv * inv * inv * inv, u_gamma);
  return clamp(c * 0.96 + 0.03, 0.0, 1.0);
}
float sampleShadow(vec3 pos, vec3 geoN, vec3 lightDir) {
  vec4 sp = u_shadowVp * vec4(pos, 1.0);
  vec3 sc = sp.xyz / max(1e-4, sp.w) * 0.5 + 0.5;
  float edge = max(max(abs(sc.x - 0.5), abs(sc.y - 0.5)), abs(sc.z - 0.5));
  if (edge >= 0.495) return 1.0;
  float fade = 1.0 - smoothstep(0.41, 0.495, edge);
  float bias = 0.0014 + 0.0022 * (1.0 - max(0.0, dot(geoN, lightDir)));
  vec2 texel = vec2(1.0) / vec2(textureSize(u_shadowTex, 0));
  float vis = 0.0;
  vis += (sc.z - bias <= texture(u_shadowTex, sc.xy).r) ? 1.0 : 0.0;
  vis += (sc.z - bias <= texture(u_shadowTex, sc.xy + vec2(texel.x, 0.0)).r) ? 1.0 : 0.0;
  vis += (sc.z - bias <= texture(u_shadowTex, sc.xy - vec2(texel.x, 0.0)).r) ? 1.0 : 0.0;
  vis += (sc.z - bias <= texture(u_shadowTex, sc.xy + vec2(0.0, texel.y)).r) ? 1.0 : 0.0;
  vis += (sc.z - bias <= texture(u_shadowTex, sc.xy - vec2(0.0, texel.y)).r) ? 1.0 : 0.0;
  return mix(1.0, vis * 0.2, fade);
}
void main() {
  vec4 t = v_nomip > 0.5 ? textureLod(u_tex, v_uvl, 0.0) : texture(u_tex, v_uvl);
  if (t.a < u_alphaTest) discard;
  vec2 l = v_light;
  if (u_heldLight > 0.0 && u_lightOverride.x < 0.0) {
    float d = length(v_pos);
    l.y = max(l.y, max(0.0, u_heldLight - d / 15.0));
  }
  vec3 albedo;
  float outAlpha = t.a * u_alpha;
  vec4 gbufOut = vec4(0.0, 0.0, 1.0, 1.0);
  vec3 fogTarget = u_fogColor;

  if (u_rtChunk.x > 0.5) {
    vec4 pbr = v_nomip > 0.5 ? textureLod(u_pbrTex, v_uvl, 0.0) : texture(u_pbrTex, v_uvl);
    float metal = pbr.r;
    float emit = pbr.g;
    float rough = pbr.b;
    vec3 geoN = normalize(cross(dFdx(v_pos), dFdy(v_pos)));
    if (dot(geoN, -v_pos) < 0.0) geoN = -geoN;
    vec3 N = geoN;

    bool isWater = v_anim > 0.5 && t.a < 0.95 && rough < 0.12;
    if (isWater) {
      float w1 = sin(v_pos.x * 4.2 + u_time * 1.6 + v_pos.z * 1.9) * 0.006
               + sin(v_pos.z * 8.5 - u_time * 2.1 - v_pos.x * 3.1) * 0.004;
      float w2 = cos(v_pos.z * 4.6 - u_time * 1.4 + v_pos.x * 2.1) * 0.006
               + cos(v_pos.x * 8.2 + u_time * 1.9 + v_pos.z * 2.7) * 0.004;
      N = normalize(geoN + vec3(w1, 0.0, w2));
    } else {
      float h = pbr.a;
      float hx = textureLod(u_pbrTex, vec3(v_uvl.xy + vec2(1.0 / 16.0, 0.0), v_uvl.z), 0.0).a - h;
      float hy = textureLod(u_pbrTex, vec3(v_uvl.xy + vec2(0.0, 1.0 / 16.0), v_uvl.z), 0.0).a - h;
      vec3 bump = normalize(vec3(-hx * 1.35, -hy * 1.35, 1.0));
      vec3 dpx = dFdx(v_pos), dpy = dFdy(v_pos);
      vec2 duvx = dFdx(v_uvl.xy), duvy = dFdy(v_uvl.xy);
      float det = duvx.x * duvy.y - duvx.y * duvy.x;
      if (abs(det) > 1e-7) {
        vec3 T = normalize((dpx * duvy.y - dpy * duvx.y) / det);
        vec3 B = normalize((-dpx * duvy.x + dpy * duvx.x) / det);
        N = normalize(T * bump.x + B * bump.y + geoN * bump.z);
      }
    }

    vec3 sunBase = normalize(u_rtChunk.yzw + vec3(0.0, 0.001, 0.0));
    vec3 sunD = normalize(u_rtChunk.z > 0.05 ? vec3(sunBase.x, max(0.14, sunBase.y), sunBase.z) : vec3(-sunBase.x, 0.45, max(0.25, sunBase.z)));
    vec3 V = normalize(-v_pos);
    float sunH = clamp(u_rtChunk.z, 0.0, 1.0);
    float sunVis = clamp(u_rtChunk.z * 2.8, 0.0, 1.0) * u_sun;
    float sunLow = clamp(1.0 - abs(u_rtChunk.z) * 2.2, 0.0, 1.0) * u_sun;

    // Un-bake Minecraft FACE_SHADE from v_ao so real NdotL + shadow controls directional lighting
    float baked = abs(geoN.x) * 0.6 + (geoN.y > 0.5 ? 1.0 : geoN.y < -0.5 ? 0.5 : 0.0) + abs(geoN.z) * 0.85;
    vec3 cleanAO = clamp(v_ao / max(0.45, baked), 0.0, 1.35);
    vec3 linAO = pow(cleanAO, vec3(1.38));
    vec3 linTex = pow(max(t.rgb, vec3(0.0)), vec3(2.2));

    // NVIDIA SkyLightRenderer.directAtmosphereTransmittance air-mass Rayleigh + Mie curve
    float zDeg = acos(clamp(sunH, 0.0, 1.0)) * 57.29578;
    float airMass = sunH > 0.01 ? 1.0 / (sunH + 0.15 * pow(max(1.0, 93.885 - zDeg), -1.253)) : 12.0;
    vec3 sunTrans = exp(-(vec3(0.145, 0.340, 0.580) + 0.080) * airMass);

    float sh = u_lightOverride.x < 0.0 ? sampleShadow(v_pos, geoN, sunD) : 1.0;
    float NdotL = max(0.0, dot(N, sunD));
    // Zero direct sun inside caves/closed interiors (l.x == 0)
    float skyOcc = smoothstep(0.06, 0.48, l.x);
    float directFactor = sh * NdotL * skyOcc * (u_rtChunk.z > 0.05 ? sunVis : 0.09);

    // Complementary lightAndAmbientColors.glsl balanced daylight + bright readable sky-blue shadow fill
    vec3 noonCol = vec3(1.18, 1.12, 0.96);
    vec3 sunsetCol = vec3(1.42, 0.72, 0.34);
    vec3 nightCol = vec3(0.16, 0.18, 0.28);
    vec3 sunTint = mix(mix(nightCol, mix(noonCol, sunsetCol, sunLow * 0.85), clamp(sunH * 2.4, 0.0, 1.0)), sunTrans * 1.15, 0.25);
    vec3 skyTint = mix(vec3(0.03, 0.045, 0.095), vec3(0.38, 0.48, 0.72), clamp(u_sun, 0.0, 1.0));
    float hemi = 0.70 + 0.30 * N.y;

    // NVIDIA BlockLightDefaults.TORCH_COLOR (1.0, 0.35, 0.1) + WARM (1.0, 0.57, 0.30) + held-torch directional NdotL
    float blkBaseMul = u_lightCount > 0 ? 1.15 : 2.1;
    vec3 blockCol = vec3(1.00, 0.42, 0.12) * (pow(l.y, 1.65) * blkBaseMul);
    if (u_lightOverride.x < 0.0 && u_lightCount > 0) {
      for (int li = 0; li < 32; li++) {
        if (li >= u_lightCount) break;
        vec4 lPosR = texelFetch(u_lightsTex, ivec2(li, 0), 0);
        vec3 toL = lPosR.xyz - v_pos;
        float d2 = dot(toL, toL);
        float rad = lPosR.w;
        if (d2 < rad * rad) {
          float dist = sqrt(max(1e-4, d2));
          float ndl = max(0.0, dot(N, toL / dist));
          float att = clamp(1.0 - dist / rad, 0.0, 1.0);
          att = (att * att) / (1.0 + d2 * 0.35);
          vec4 lColI = texelFetch(u_lightsTex, ivec2(li, 1), 0);
          blockCol += lColI.rgb * (lColI.a * att * (0.25 + 0.75 * ndl));
        }
      }
    }
    if (u_heldLight > 0.0) {
      float hd = length(v_pos);
      float hAtt = max(0.0, u_heldLight - hd / 15.0);
      float hNdotL = 0.35 + 0.65 * max(0.0, dot(N, V));
      blockCol += vec3(1.00, 0.48, 0.15) * (hAtt * hAtt * hNdotL * 1.4);
    }

    vec3 directLum = sunTint * (directFactor * 1.12);
    vec3 ambLum = skyTint * (0.015 + 0.60 * l.x * hemi);
    vec3 totalLit = linAO * (directLum + ambLum + blockCol * mix(1.0, 0.30, clamp(directFactor, 0.0, 1.0)));

    // NVIDIA DEFAULT_WATER_TRANSMITTANCE = vec3(0.60, 0.90, 0.89), IOR = 1.33, Glass IOR = 1.52
    bool isGlass = !isWater && t.a < 0.96 && rough < 0.08;
    vec3 surfTex = isWater ? pow(vec3(0.14, 0.48, 0.56), vec3(2.2)) * vec3(0.60, 0.90, 0.89) : linTex;
    albedo = surfTex * totalLit;
    // Keep grass & foliage lush emerald-green
    if (!isWater && v_ao.g > v_ao.r * 1.05) {
      albedo *= vec3(0.95, 1.10, 0.95);
    }

    // Foliage thin-SSS (NVIDIA LabPBR DIFFUSION_SSS, DEFAULT_CUTOUT_SSS_ALBEDO = 0.5)
    if (v_ao.g > v_ao.r * 1.08 && t.a > 0.99) {
      float backLit = pow(max(0.0, dot(V, -sunD)), 2.5) * sunVis * skyOcc * sh;
      albedo += linTex * vec3(0.35, 0.85, 0.12) * backLit * 0.72;
    }

    // Specular + Fresnel + Emissives
    float smoothK = clamp(1.0 - rough, 0.0, 1.0);
    vec3 H = normalize(sunD + V);
    float specPow = mix(16.0, 192.0, smoothK * smoothK);
    float spec = pow(max(0.0, dot(N, H)), specPow) * smoothK * directFactor;
    if (u_heldLight > 0.0) {
      float hd = length(v_pos);
      float hAtt = max(0.0, u_heldLight - hd / 15.0);
      spec += pow(max(0.0, dot(N, V)), mix(12.0, 96.0, smoothK)) * smoothK * hAtt * hAtt * 0.65;
    }
    // Complementary ggx.glsl soft highlight rolloff prevents harsh white clipping
    spec = spec / (0.125 * spec + 1.0);
    vec3 F0 = mix(isWater ? vec3(0.0204) : (isGlass ? vec3(0.0426) : vec3(0.04)), linTex, metal);
    float fres = pow(1.0 - max(0.0, dot(N, V)), 4.5);
    vec3 linFog = pow(max(u_fogColor, vec3(0.0)), vec3(2.2));
    vec3 envRefl = mix(linFog * 0.85, vec3(0.24, 0.46, 0.92) * (0.08 + 0.92 * u_sun), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
    albedo += (F0 + (1.0 - F0) * fres) * envRefl * (isWater ? 0.55 : isGlass ? 0.16 : smoothK * 0.32 * l.x)
            + mix(sunTint, linTex, metal) * spec * (isWater ? 1.8 : isGlass ? 0.25 : 0.65 + metal * 0.85);
    albedo += linTex * emit * (1.55 + u_rtChunk.x * 0.25);

    if (isWater) {
      outAlpha = clamp(mix(0.30, 0.88, fres), 0.26, 0.90) * u_alpha;
    } else if (isGlass) {
      outAlpha = clamp(max(t.a, fres * 0.55), 0.15, 0.98) * u_alpha;
    }

    // Warm Mie sun scattering into distant horizon fog
    float cosFog = dot(-V, sunD);
    float mieFog = pow(max(0.0, cosFog), 4.5) * sunVis;
    fogTarget = mix(linFog, vec3(1.15, 0.48, 0.16), clamp(mieFog * (0.45 + sunLow * 0.45), 0.0, 0.78));

    vec3 viewN = normalize(mat3(u_view) * N);
    gbufOut = vec4(viewN, isWater ? -0.96 : (isGlass ? 0.92 : smoothK));
  } else {
    vec3 lit = v_ao * lightColor(l.x, l.y);
    albedo = t.rgb * lit;
  }

  vec3 c = mix(albedo, u_overlay.rgb, u_overlay.a);
  float f = clamp((v_dist - u_fog.x) / (u_fog.y - u_fog.x), 0.0, 1.0);
  vec3 col = mix(c, fogTarget, f);
  // Color correction (exposure, contrast, saturation, warmth)
  col *= u_colorCorrect.x;
  col = (col - 0.5) * u_colorCorrect.y + 0.5;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, u_colorCorrect.z);
  col.r += u_colorCorrect.w * 0.18;
  col.b -= u_colorCorrect.w * 0.18;
  float maxOut = u_rtChunk.x > 0.5 ? 8.0 : 1.0;
  o = vec4(clamp(col, 0.0, maxOut), outAlpha);
  o_gbuf = gbufOut;
}`;
const MODEL_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec2 a_uv;
layout(location=2) in float a_shade;
uniform mat4 u_vp;
uniform mat4 u_model;
out vec2 v_uv;
out float v_shade;
out float v_dist;
out vec3 v_wpos;
void main() {
  vec4 p = u_model * vec4(a_pos, 1.0);
  gl_Position = u_vp * p;
  v_uv = a_uv;
  v_shade = a_shade;
  v_dist = length(p.xyz);
  v_wpos = p.xyz;
}`;
const MODEL_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_color;
uniform vec3 u_light;
uniform vec4 u_overlay;
uniform vec3 u_fogColor;
uniform vec2 u_fog;
uniform float u_alphaTest;
uniform vec4 u_rtModel; // x=0(off)|1(lit)|2(emissive sky), yzw=sunDir
in vec2 v_uv;
in float v_shade;
in float v_dist;
in vec3 v_wpos;
out vec4 o;
void main() {
  vec4 t = texture(u_tex, v_uv);
  if (t.a < u_alphaTest) discard;
  vec3 c;
  vec3 fogT = u_fogColor;
  if (u_rtModel.x > 1.5) {
    c = pow(max(t.rgb * u_color.rgb, vec3(0.0)), vec3(2.2)) * 1.9;
  } else if (u_rtModel.x > 0.5) {
    vec3 mN = normalize(cross(dFdx(v_wpos), dFdy(v_wpos)));
    if (dot(mN, -v_wpos) < 0.0) mN = -mN;
    vec3 sunD = normalize(u_rtModel.yzw + vec3(0.0, 0.001, 0.0));
    float dirL = 0.58 + 0.65 * max(0.0, dot(mN, sunD));
    vec3 linT = pow(max(t.rgb * u_color.rgb, vec3(0.0)), vec3(2.2));
    vec3 linL = pow(max(u_light, vec3(0.0)), vec3(2.2));
    c = linT * linL * dirL * (0.65 + 0.55 * v_shade) * 1.55;
    fogT = pow(max(u_fogColor, vec3(0.0)), vec3(2.2));
  } else {
    c = t.rgb * u_color.rgb * u_light * v_shade;
  }
  c = mix(c, u_overlay.rgb, u_overlay.a);
  float f = clamp((v_dist - u_fog.x) / (u_fog.y - u_fog.x), 0.0, 1.0);
  o = vec4(mix(c, fogT, f), t.a * u_color.a);
}`;
const SKY_VS = `#version 300 es
out vec2 v_ndc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  v_ndc = p;
  gl_Position = vec4(p, 1.0, 1.0);
}`;
const SKY_FS = `#version 300 es
precision highp float;
uniform mat4 u_inv;
uniform vec3 u_zenith;
uniform vec3 u_horizon;
uniform vec3 u_sunDir;
uniform vec4 u_sunset;
uniform float u_rtSky;
in vec2 v_ndc;
out vec4 o;
void main() {
  vec4 p = u_inv * vec4(v_ndc, 1.0, 1.0);
  vec3 dir = normalize(p.xyz / p.w);
  float h = dir.y;
  vec3 col = mix(u_horizon, u_zenith, smoothstep(0.122, 0.55, h));
  if (u_rtSky > 0.5) {
    // Physical Rayleigh + Mie atmosphere inspired by NVIDIA rtx-remix-minecraft sky_atmosphere.comp (linear HDR)
    vec3 sunD = normalize(u_sunDir + vec3(0.0, 0.0001, 0.0));
    float dayElev = clamp(sunD.y * 2.2, 0.0, 1.0);
    float cosT = dot(dir, sunD);
    float g = 0.88;
    float g2 = g * g;
    float phaseM = 0.119366 * ((1.0 - g2) * (1.0 + cosT * cosT)) / ((2.0 + g2) * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosT), 1.5));
    float rayleighZenith = smoothstep(0.02, 0.65, max(0.0, h));
    vec3 daySky = mix(vec3(0.32, 0.58, 0.96), vec3(0.03, 0.14, 0.68), rayleighZenith);
    vec3 nightSky = mix(vec3(0.005, 0.012, 0.036), vec3(0.002, 0.004, 0.016), rayleighZenith);
    col = mix(nightSky, daySky, dayElev);
    float lowSun = clamp(1.0 - abs(sunD.y) * 2.4, 0.0, 1.0) * smoothstep(-0.15, 0.25, sunD.y);
    vec3 horizonGlow = mix(vec3(0.45, 0.68, 0.92) * dayElev, vec3(1.45, 0.36, 0.08), lowSun * 0.85);
    col = mix(horizonGlow, col, smoothstep(0.0, 0.34, max(0.0, h)));
    col += vec3(1.65, 0.85, 0.34) * clamp(phaseM * 0.22, 0.0, 2.8) * smoothstep(-0.12, 0.25, sunD.y);
  } else {
    vec2 a = normalize(dir.xz + vec2(1e-5)), b = normalize(u_sunDir.xz + vec2(1e-5));
    float sd = max(dot(a, b), 0.0);
    float glow = u_sunset.a * sd * sd * sd * (1.0 - smoothstep(0.0, 0.5, abs(h)));
    col = mix(col, u_sunset.rgb, glow);
  }
  o = vec4(col, 1.0);
}`;
const PART_VS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_uvl;
layout(location=2) in vec4 a_color;
uniform mat4 u_vp;
out vec3 v_uvl;
out vec4 v_color;
out float v_dist;
void main() {
  gl_Position = u_vp * vec4(a_pos, 1.0);
  v_uvl = a_uvl;
  v_color = a_color;
  v_dist = length(a_pos);
}`;
const PART_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray u_tex;
uniform vec3 u_fogColor;
uniform vec2 u_fog;
uniform float u_rtPart;
in vec3 v_uvl;
in vec4 v_color;
in float v_dist;
out vec4 o;
void main() {
  vec4 t = textureLod(u_tex, v_uvl, 0.0);
  if (t.a * v_color.a < 0.1) discard;
  vec3 c = t.rgb * v_color.rgb;
  vec3 fogT = u_fogColor;
  if (u_rtPart > 0.5) {
    c = pow(max(c, vec3(0.0)), vec3(2.2)) * 1.35;
    fogT = pow(max(u_fogColor, vec3(0.0)), vec3(2.2));
  }
  float f = clamp((v_dist - u_fog.x) / (u_fog.y - u_fog.x), 0.0, 1.0);
  o = vec4(mix(c, fogT, f), t.a * v_color.a);
}`;

// JS mirror of the shader's light curve (for entities, particles, hand)
export function lightRGB(raw, sun, gamma, out) {
  const sky = (raw >> 4) / 15, blk = (raw & 15) / 15;
  const s = sky / (4 - 3 * sky), b = blk / (4 - 3 * blk);
  const f2 = s * (sun * 0.95 + 0.05), f3 = b * 1.5, k = sun * 0.65 + 0.35;
  const c = [f2 * k + f3, f2 * k + f3 * ((f3 * 0.6 + 0.4) * 0.6 + 0.4), f2 + f3 * (f3 * f3 * 0.6 + 0.4)];
  for (let i = 0; i < 3; i++) {
    let v = clamp(c[i] * 0.96 + 0.03, 0, 1);
    const inv = 1 - v;
    v = v * (1 - gamma) + (1 - inv * inv * inv * inv) * gamma;
    out[i] = clamp(v * 0.96 + 0.03, 0, 1);
  }
  return out;
}

// Push a box (6 quads, 36 verts of [x,y,z,u,v,shade]) into a flat array.
// uv(face) -> [u0,v0,u1,v1]; faces: 0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z
const BOX_SHADE = [0.68, 0.68, 1.0, 0.5, 0.85, 0.85];
export function pushBox(out, x0, y0, z0, x1, y1, z1, uv, shadeMul = 1) {
  const quads = [
    [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
  ];
  for (let f = 0; f < 6; f++) {
    const r = uv ? uv(f) : [0, 0, 1, 1];
    if (!r) continue;
    const [u0, v0, u1, v1] = r;
    const q = quads[f], s = BOX_SHADE[f] * shadeMul;
    const uvs = f === 3 ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(q[i][0], q[i][1], q[i][2], uvs[i][0], uvs[i][1], s);
  }
}

const WHITE3 = [1, 1, 1];
const WHITE4 = [1, 1, 1, 1];
const PART_CORNERS = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, -1, 0, 1], [1, 1, 1, 0], [-1, 1, 0, 0]];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not supported by this browser');
    this.gl = gl;
    this.chunkProg = this._program(CHUNK_VS, CHUNK_FS);
    this.shadowProg = this._program(SHADOW_VS, SHADOW_FS);
    this.modelProg = this._program(MODEL_VS, MODEL_FS);
    this.skyProg = this._program(SKY_VS, SKY_FS);
    this.partProg = this._program(PART_VS, PART_FS);
    // Optional shader pipeline (Low/Medium/High). While it is inactive everything below draws exactly
    // as before; see src/gfx/pipeline.js.
    this.pipeline = new ShaderPipeline(this);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.shadowFbo = null; this.shadowTex = null; this.shadowSize = 0;
      this.pipeline.onContextLost();
    });
    canvas.addEventListener('webglcontextrestored', () => this.pipeline.onContextRestored());
    this.proj = m4.create(); this.view = m4.create(); this.vp = m4.create(); this.inv = m4.create();
    this.invView = m4.create();
    this.voxelRt = new VoxelRTVolume(gl);
    this.shadowVp = m4.create(); this.shadowFbo = null; this.shadowTex = null; this.shadowSize = 0;
    this.prevVp = m4.create(); this.invProj = m4.create(); this.reproj = m4.create(); this.deltaMat = m4.create();
    this._prevCam = { x: 0, y: 0, z: 0, valid: false };
    this.rtSun = new Float32Array([0.5, 0.5, -1, 0]);
    this.skyVp = m4.create(); this.skyInv = m4.create();
    this.tmp = m4.create(); this.tmp2 = m4.create();
    this.frustum = new Frustum();
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    this.settings = { fov: 70, gamma: 0.35, clouds: true, bobbing: true, renderScale: 1, fogStart: 0.68, better3dBooks: true };
    this.fogColor = new Float32Array([0.7, 0.8, 1]);
    this.zenith = new Float32Array([0.471, 0.655, 1.0]);
    this._skyZenith = new Float32Array([0.471, 0.655, 1.0]);
    this._skyFog = new Float32Array([0.753, 0.847, 1.0]);
    this._targetZ = new Float32Array(3);
    this._targetFog = new Float32Array(3);
    this._cloudCol = new Float32Array(4);
    this.sunset = new Float32Array(4);
    this.sunDir = new Float32Array(3);
    this._lightning = 0;
    this._lastBeginMs = performance.now();
    this.fog = new Float32Array([100, 160]);
    this.sun = 1;
    this.frames = [0, 0, 0];
    this.drawn = 0;
    this.visible = [];
    this._initTextures();
    this._initBuffers();
    this._buildSky();
    this._buildClouds();
    this.blockMeshes = new Map();
    this.flatMeshes = new Map();
    this._light = [1, 1, 1];
    this.resize();
  }

  // Shaders option from the settings screen: tier = off|low|medium|high, preset = vanilla|cinematic.
  setShaderSettings(tier, preset, rtTier = 'off', upscaler = 'off') {
    this.pipeline.setSettings(tier, preset, rtTier, upscaler);
  }
  // Runs the post chain and shows the frame. Does nothing when the pipeline is inactive.
  endScene() {
    this.pipeline.finish();
  }

  _program(vs, fs) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  _initTextures() {
    const gl = this.gl;
    const data = buildArrayData();
    this.blockTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blockTex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, TEX.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 4);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const pbrData = buildPbrArrayData();
    this.pbrTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pbrTex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, TEX.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, pbrData);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.whiteTex = this.texture2D(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const sun = sunImage(), moon = moonImage();
    this.sunTex = this.texture2D(sun.d, 32, 32);
    this.moonTex = this.texture2D(moon.d, 32, 32);
    this._buildItemAtlas();
    this._initBook3D();
  }
  _buildItemAtlas() {
    const flat = [];
    for (const it of items) if (it && it.icon) flat.push(it);
    const cols = 32, rows = Math.ceil(flat.length / cols);
    const aw = cols * 16, ah = rows * 16;
    const atlas = new Uint8Array(aw * ah * 4);
    this.flatUV = new Map();
    this.flatImg = new Map();
    flat.forEach((it, i) => {
      const im = getTex(it.icon);
      const cx = (i % cols) * 16, cy = ((i / cols) | 0) * 16;
      for (let y = 0; y < 16; y++) atlas.set(im.d.subarray(y * 64, y * 64 + 64), ((cy + y) * aw + cx) * 4);
      this.flatUV.set(it.id, [cx / aw, cy / ah, 16 / aw, 16 / ah]);
      this.flatImg.set(it.id, im);
    });
    if (this.itemTex) this.gl.deleteTexture(this.itemTex);
    this.itemTex = this.texture2D(atlas, aw, ah);
  }
  _initBook3D() {
    // Procedural 64x64 atlas for Punched's Better 3D Books:
    // TL: front cover, TR: back/spine, BL: pages, BR: gold clasp (top) + red ribbon (bottom)
    const S = 64, d = new Uint8Array(S * S * 4);
    const put = (x, y, hex) => {
      const i = (y * S + x) * 4;
      d[i] = (hex >> 16) & 255; d[i + 1] = (hex >> 8) & 255; d[i + 2] = hex & 255; d[i + 3] = 255;
    };
    const fill = (x0, y0, w, h, fn) => {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, fn(x - x0, y - y0));
    };
    // Front cover (0..31, 0..31)
    fill(0, 0, 32, 32, (x, y) => {
      const edge = x < 2 || x > 29 || y < 2 || y > 29;
      const trim = (x < 5 && y < 5) || (x > 26 && y < 5) || (x < 5 && y > 26) || (x > 26 && y > 26);
      const crest = Math.abs(x - 16) + Math.abs(y - 14) <= 4;
      if (trim || crest) return (x + y) & 1 ? 0xe8c84a : 0xd4aa32;
      if (edge) return 0x4b200d;
      return ((x * 7 + y * 13) % 11 === 0) ? 0x6b2e14 : 0x7d391b;
    });
    // Back cover & spine (32..63, 0..31)
    fill(32, 0, 32, 32, (x, y) => {
      if (x < 2 || x > 29 || y < 2 || y > 29) return 0x4b200d;
      if (y === 7 || y === 8 || y === 15 || y === 16 || y === 23 || y === 24) return 0x52230f;
      return ((x * 5 + y * 11) % 9 === 0) ? 0x652b12 : 0x763419;
    });
    // Pages (0..31, 32..63)
    fill(0, 32, 32, 32, (x, y) => {
      if (y % 3 === 0) return 0xd2c29d;
      return ((x + y) & 3) === 0 ? 0xe8dcc0 : 0xf4ecd6;
    });
    // Gold clasp (32..63, 32..47) + Crimson ribbon (32..63, 48..63)
    fill(32, 32, 32, 16, (x, y) => (x < 3 || y < 2 || x > 28 || y > 13 ? 0xb5881a : 0xf0cf52));
    fill(32, 48, 32, 16, (x, y) => (y > 12 && (x < 8 || x > 23) ? 0x7a0c0c : (x & 1 ? 0xc92222 : 0xb01919)));
    this.book3dTex = this.texture2D(d, S, S);

    const out = [];
    const q = (pts, u0, v0, u1, v1, shade) => {
      const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
      for (const i of [0, 1, 2, 0, 2, 3]) out.push(pts[i][0], pts[i][1], pts[i][2], uvs[i][0], uvs[i][1], shade);
    };
    const box = (x0, y0, z0, x1, y1, z1, u0, v0, u1, v1) => {
      q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], u0, v0, u1, v1, 1.0);   // +Z front
      q([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], u0, v0, u1, v1, 0.85);  // -Z back
      q([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], u0, v0, u1, v1, 0.78);  // +X right
      q([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], u0, v0, u1, v1, 0.72);  // -X left
      q([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], u0, v0, u1, v1, 0.95);  // +Y top
      q([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], u0, v0, u1, v1, 0.58);  // -Y bottom
    };
    box(-0.30, -0.38, -0.11, 0.30, 0.38, -0.07, 0.52, 0.02, 0.98, 0.48);  // Back cover
    box(-0.33, -0.38, -0.11, -0.25, 0.38, 0.11, 0.52, 0.02, 0.98, 0.48);  // Ribbed spine
    box(-0.26, -0.35, -0.07, 0.27, 0.35, 0.07, 0.02, 0.52, 0.48, 0.98);   // Recessed pages
    box(-0.30, -0.38, 0.07, 0.30, 0.38, 0.11, 0.02, 0.02, 0.48, 0.48);    // Front cover
    box(0.27, -0.08, -0.04, 0.32, 0.08, 0.04, 0.52, 0.52, 0.98, 0.73);    // Gold clasp
    box(0.02, -0.47, -0.02, 0.09, -0.34, 0.02, 0.52, 0.77, 0.98, 0.98);   // Bookmark ribbon
    this._book3dMesh = this.createMesh(out);
  }
  texture2D(data, w, h) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (data instanceof HTMLCanvasElement) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _initBuffers() {
    const gl = this.gl;
    this.quadIndex = gl.createBuffer();
    this.quadCap = 0;
    this._growIndex(32768);
    this.dynVbo = gl.createBuffer();
    this.dynVao = this._modelVao(this.dynVbo);
    // particles
    this.partVbo = gl.createBuffer();
    this.partVao = gl.createVertexArray();
    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null);
    this.partData = new Float32Array(6 * 10 * 1024);
    // crack / dynamic chunk-format buffer
    this.crackVbo = gl.createBuffer();
    this.crackVao = this._chunkVao(this.crackVbo);
    this.emptyVao = gl.createVertexArray();
  }
  _growIndex(quads) {
    const gl = this.gl;
    if (quads <= this.quadCap) return;
    let cap = Math.max(this.quadCap, 32768);
    while (cap < quads) cap *= 2;
    const idx = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) {
      const v = i * 4, o = i * 6;
      idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIndex);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.quadCap = cap;
  }
  _chunkVao(vbo) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, 16, 6);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, 16, 8);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, true, 16, 10);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, false, 16, 15);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIndex);
    gl.bindVertexArray(null);
    return vao;
  }
  _modelVao(vbo) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
    gl.bindVertexArray(null);
    return vao;
  }
  // static model mesh from a flat [x,y,z,u,v,shade] array
  createMesh(arr) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    const vao = this._modelVao(vbo);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr instanceof Float32Array ? arr : new Float32Array(arr), gl.STATIC_DRAW);
    return { vao, vbo, count: arr.length / 6 };
  }

  resize() {
    const c = this.canvas;
    if (this._forceSize) {
      const [fw, fh] = this._forceSize;
      if (c.width !== fw || c.height !== fh) { c.width = fw; c.height = fh; }
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.settings.renderScale;
    const w = Math.max(1, Math.floor(c.clientWidth * dpr)), h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  }

  // ---- chunk meshes ---------------------------------------------------------------
  _upload(part, ab) {
    const gl = this.gl;
    const quads = ab.byteLength / 64;
    if (!quads) {
      if (part.vbo) { gl.deleteBuffer(part.vbo); gl.deleteVertexArray(part.vao); part.vbo = null; part.vao = null; }
      part.quads = 0;
      return;
    }
    this._growIndex(quads);
    if (!part.vbo) {
      part.vbo = gl.createBuffer();
      part.vao = this._chunkVao(part.vbo);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, part.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, ab, gl.STATIC_DRAW);
    part.quads = quads;
  }
  uploadMesh(chunk, opaque, trans) {
    if (!chunk.mesh) chunk.mesh = { opaque: { vbo: null, vao: null, quads: 0 }, trans: { vbo: null, vao: null, quads: 0 } };
    this._upload(chunk.mesh.opaque, opaque);
    this._upload(chunk.mesh.trans, trans);
  }
  freeMesh(chunk) {
    const gl = this.gl;
    if (!chunk.mesh) return;
    for (const p of [chunk.mesh.opaque, chunk.mesh.trans]) {
      if (p.vbo) { gl.deleteBuffer(p.vbo); gl.deleteVertexArray(p.vao); }
    }
    chunk.mesh = null;
  }

  // ---- item meshes ------------------------------------------------------------------
  blockMesh(id, meta = 0) {
    const k = id * 16 + meta;
    let m = this.blockMeshes.get(k);
    if (!m) {
      const r = meshSingle(id, meta);
      const ab = new Uint8Array(r.opaque.byteLength + r.trans.byteLength);
      ab.set(new Uint8Array(r.opaque), 0);
      ab.set(new Uint8Array(r.trans), r.opaque.byteLength);
      m = { vbo: null, vao: null, quads: 0 };
      this._upload(m, ab.buffer);
      this.blockMeshes.set(k, m);
    }
    return m;
  }
  // extruded sprite mesh for flat items
  flatMesh(id) {
    let m = this.flatMeshes.get(id);
    if (m) return m;
    const im = this.flatImg.get(id), uv = this.flatUV.get(id);
    if (!im) return null;
    const out = [];
    const [u0, v0, us, vs] = uv;
    const t = 1 / 32;
    const q = (pts, uvs, s) => { for (const i of [0, 1, 2, 0, 2, 3]) out.push(pts[i][0], pts[i][1], pts[i][2], uvs[i][0], uvs[i][1], s); };
    q([[-0.5, -0.5, t], [0.5, -0.5, t], [0.5, 0.5, t], [-0.5, 0.5, t]], [[u0, v0 + vs], [u0 + us, v0 + vs], [u0 + us, v0], [u0, v0]], 1);
    q([[0.5, -0.5, -t], [-0.5, -0.5, -t], [-0.5, 0.5, -t], [0.5, 0.5, -t]], [[u0 + us, v0 + vs], [u0, v0 + vs], [u0, v0], [u0 + us, v0]], 0.85);
    for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
      if (im.alpha(px, py) < 128) continue;
      const x0 = px / 16 - 0.5, x1 = x0 + 1 / 16, y1 = 0.5 - py / 16, y0 = y1 - 1 / 16;
      const cu = u0 + ((px + 0.5) / 16) * us, cv = v0 + ((py + 0.5) / 16) * vs;
      const uvs = [[cu, cv], [cu, cv], [cu, cv], [cu, cv]];
      if (im.alpha(px - 1, py) < 128) q([[x0, y0, -t], [x0, y0, t], [x0, y1, t], [x0, y1, -t]], uvs, 0.7);
      if (im.alpha(px + 1, py) < 128) q([[x1, y0, t], [x1, y0, -t], [x1, y1, -t], [x1, y1, t]], uvs, 0.7);
      if (im.alpha(px, py - 1) < 128) q([[x0, y1, t], [x1, y1, t], [x1, y1, -t], [x0, y1, -t]], uvs, 0.95);
      if (im.alpha(px, py + 1) < 128) q([[x0, y0, -t], [x1, y0, -t], [x1, y0, t], [x0, y0, t]], uvs, 0.55);
    }
    m = this.createMesh(out);
    this.flatMeshes.set(id, m);
    return m;
  }
  isFlatItem(id) {
    return this.flatUV.has(id);
  }

  // ---- sky / clouds ---------------------------------------------------------------------
  reloadTextures() {
    const gl = this.gl;
    const data = buildArrayData();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blockTex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, TEX.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    if (this.pbrTex) {
      const pbrData = buildPbrArrayData();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pbrTex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, TEX.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, pbrData);
    }
    if (this.voxelRt) this.voxelRt.refreshPalette();
    this.flatMeshes.clear();
    this._buildItemAtlas();
  }
  _buildSky() {
    const r = mulberry32(10842);
    const stars = [];
    for (let i = 0; i < 1400; i++) {
      let x = r() * 2 - 1, y = r() * 2 - 1, z = r() * 2 - 1;
      const l = Math.hypot(x, y, z);
      if (l > 1 || l < 0.01) continue;
      x /= l; y /= l; z /= l;
      const s = 0.0016 + r() * 0.0026;
      // tangent basis
      let ax = -z, ay = 0, az = x;
      const al = Math.hypot(ax, az) || 1;
      ax /= al; az /= al;
      const bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax;
      const rot = r() * Math.PI, c = Math.cos(rot), sn = Math.sin(rot);
      const px = (ax * c + bx * sn) * s, py = (ay * c + by * sn) * s, pz = (az * c + bz * sn) * s;
      const qx = (bx * c - ax * sn) * s, qy = (by * c - ay * sn) * s, qz = (bz * c - az * sn) * s;
      const P = [[x - px - qx, y - py - qy, z - pz - qz], [x + px - qx, y + py - qy, z + pz - qz], [x + px + qx, y + py + qy, z + pz + qz], [x - px + qx, y - py + qy, z - pz + qz]];
      const b = 0.55 + r() * 0.45;
      for (const k of [0, 1, 2, 0, 2, 3]) stars.push(P[k][0], P[k][1], P[k][2], 0.5, 0.5, b);
    }
    this.starMesh = this.createMesh(stars);
    const quad = [];
    const s = 0.3;
    const P = [[-s, 1, -s], [s, 1, -s], [s, 1, s], [-s, 1, s]], U = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) quad.push(P[k][0], P[k][1], P[k][2], U[k][0], U[k][1], 1);
    this.celestialMesh = this.createMesh(quad);
  }
  _buildClouds() {
    const gl = this.gl;
    const N = 256;
    const n = new Perlin(90210);
    const data = new Uint8Array(N * N * 4);
    const wrapNoise = (x, z) => {
      const fx = x / N, fz = z / N;
      const s = (ox, oz) => n.fbm2((x + ox) / 36, (z + oz) / 36, 4);
      return (s(0, 0) * (1 - fx) + s(-N, 0) * fx) * (1 - fz) + (s(0, -N) * (1 - fx) + s(-N, -N) * fx) * fz;
    };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const v = wrapNoise(x, z);
      const t = clamp((v - 0.02) / 0.34, 0, 1);
      const alpha = t * t * (3 - 2 * t); // smoothstep feathering
      const shade = Math.round(238 + alpha * 17);
      const i = (z * N + x) * 4;
      data[i] = shade;
      data[i + 1] = shade;
      data[i + 2] = Math.min(255, shade + 4);
      data[i + 3] = Math.round(alpha * 210);
    }
    this.cloudTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    this.cloudSize = 576;
    const S = this.cloudSize;
    const out = [
      0, 0, 0, 0, 0, 1,
      S, 0, 0, 1, 0, 1,
      S, 0, S, 1, 1, 1,
      0, 0, 0, 0, 0, 1,
      S, 0, S, 1, 1, 1,
      0, 0, S, 0, 1, 1,
    ];
    this.cloudMesh = this.createMesh(out);
  }

  // ---- frame ----------------------------------------------------------------------------
  // env: { world, cam:{x,y,z,yaw,pitch,fov,roll,bob:[tx,ty,rz,rx]}, underwater:0|1|2, time }
  begin(env) {
    const gl = this.gl, c = this.canvas, world = env.world;
    this.resize();
    const piped = this.pipeline.prepare(c.width, c.height); // false: draw straight to the canvas as always
    gl.viewport(0, 0, c.width, c.height);
    const cam = env.cam;
    this.cam = cam;
    const nowMs = performance.now();
    const dtSky = clamp((nowMs - this._lastBeginMs) / 1000, 0.001, 0.1);
    this._lastBeginMs = nowMs;
    const ang = world.celestialAngle();
    const cosA = Math.cos(ang * Math.PI * 2);
    const dayF = clamp(cosA * 2 + 0.5, 0, 1);

    // Biome-dependent daytime sky color (Sky.md Section 3)
    const bx = Math.floor(cam.x), bz = Math.floor(cam.z);
    const temp = world.gen.climate.temp(bx, bz);
    const humid = world.gen.climate.humid(bx, bz);
    const isDry = temp > 0.72 && humid < 0.35;
    const bzR = temp > 0.7 ? 0.431 : temp < 0.25 ? 0.506 : 0.471;
    const bzG = temp > 0.7 ? 0.694 : temp < 0.25 ? 0.627 : 0.655;
    const targetZ = this._targetZ;
    const targetFog = this._targetFog;
    targetZ[0] = bzR * dayF; targetZ[1] = bzG * dayF; targetZ[2] = dayF;
    const fogDay = dayF * 0.94 + 0.06;
    targetFog[0] = 0.753 * fogDay; targetFog[1] = 0.847 * fogDay; targetFog[2] = dayF * 0.91 + 0.09;
    let sunScale = 1.0;

    // Weather sky & fog overlays (Sky.md Section 2 & 4.2)
    const wx = world.weather || 'clear';
    this._hideCelestial = wx !== 'clear' && !isDry;
    if (wx === 'rain' || wx === 'thunder') {
      if (!isDry) {
        const rainV = 0.404 * dayF;
        targetZ[0] = rainV; targetZ[1] = rainV; targetZ[2] = rainV;
        const rFog = dayF * 0.9 + 0.1;
        targetFog[0] = 0.36 * rFog; targetFog[1] = 0.38 * rFog; targetFog[2] = 0.42 * rFog;
        sunScale = 0.78;
      }
      if (wx === 'thunder') {
        const thV = 0.2 * dayF;
        targetZ[0] = lerp(targetZ[0], thV, 0.75); targetZ[1] = lerp(targetZ[1], thV, 0.75); targetZ[2] = lerp(targetZ[2], thV, 0.75);
        targetFog[0] = lerp(targetFog[0], thV, 0.75); targetFog[1] = lerp(targetFog[1], thV, 0.75); targetFog[2] = lerp(targetFog[2], thV, 0.75);
        sunScale = 0.62;
        if (this._lightning > 0) this._lightning = Math.max(0, this._lightning - dtSky * 3.5);
        else if (Math.random() < dtSky * 0.15) this._lightning = 1.0;
        if (this._lightning > 0) {
          const lf = 0.45 * this._lightning;
          targetZ[0] = lerp(targetZ[0], 0.8, lf); targetZ[1] = lerp(targetZ[1], 0.8, lf); targetZ[2] = lerp(targetZ[2], 1.0, lf);
          targetFog[0] = lerp(targetFog[0], 0.8, lf); targetFog[1] = lerp(targetFog[1], 0.8, lf); targetFog[2] = lerp(targetFog[2], 1.0, lf);
        }
      } else {
        this._lightning = 0;
      }
    } else {
      this._lightning = 0;
    }

    // Smooth 2-second color transition (Sky.md Section 4.4)
    const seasonTint = world.getSeason ? world.getSeason().tint : null;
    if (seasonTint) {
      for (let i = 0; i < 3; i++) {
        targetZ[i] *= seasonTint[i];
        targetFog[i] *= seasonTint[i];
      }
    }
    const blend = Math.min(1, dtSky / 2.0);
    for (let i = 0; i < 3; i++) {
      this._skyZenith[i] = lerp(this._skyZenith[i], targetZ[i], blend);
      this._skyFog[i] = lerp(this._skyFog[i], targetFog[i], blend);
      this.zenith[i] = this._skyZenith[i];
      this.fogColor[i] = this._skyFog[i];
    }

    this.sun = (clamp(cosA * 2 + 0.2, 0, 1) * 0.8 + 0.2) * sunScale;
    const far = Math.max(48, world.renderDist * 16 - 6);
    this.fog[0] = far * this.settings.fogStart;
    this.fog[1] = far;
    this.far = far;
    if (env.underwater === 1) {
      const wc = world.gen.climate.water(Math.floor(cam.x), Math.floor(cam.z));
      const k = 0.14 + 0.6 * dayF * env.eyeLight;
      this.fogColor[0] = ((wc >> 16) & 255) / 255 * k;
      this.fogColor[1] = ((wc >> 8) & 255) / 255 * k;
      this.fogColor[2] = (wc & 255) / 255 * k;
      this.fog[0] = -4;
      this.fog[1] = 34 + 26 * env.eyeLight;
    } else if (env.underwater === 2) {
      this.fogColor[0] = 0.6; this.fogColor[1] = 0.1; this.fogColor[2] = 0.0;
      this.fog[0] = 0; this.fog[1] = 2.2;
    }
    this.sunset[0] = 0; this.sunset[1] = 0; this.sunset[2] = 0; this.sunset[3] = 0;
    if (Math.abs(cosA) <= 0.4 && !this._hideCelestial) {
      const f3 = (cosA / 0.4) * 0.5 + 0.5;
      let f4 = 1 - (1 - Math.sin(f3 * Math.PI)) * 0.99;
      f4 *= f4;
      this.sunset[0] = f3 * 0.3 + 0.7;
      this.sunset[1] = f3 * f3 * 0.7 + 0.2;
      this.sunset[2] = 0.2;
      this.sunset[3] = f4;
    }
    const sinA = Math.sin(ang * Math.PI * 2);
    if (this.pipeline.rtActive) {
      // NVIDIA SkyLightState.SUN_PATH_ROTATION_DEG = 30.0
      const cr = 0.8660254, sr = 0.5;
      this.sunDir[0] = -sinA; this.sunDir[1] = cosA * cr; this.sunDir[2] = cosA * sr;
    } else {
      this.sunDir[0] = -sinA; this.sunDir[1] = cosA; this.sunDir[2] = 0;
    }
    this.starB = this._hideCelestial ? 0 : (() => { const f = clamp(1 - (cosA * 2 + 0.25), 0, 1); return f * f * 0.5; })();
    this.celAngle = ang;

    // camera matrices (camera-relative: translation is handled per draw)
    const aspect = c.width / c.height;
    m4.perspective(this.proj, (cam.fov * Math.PI) / 180, aspect, 0.05, Math.max(far, 400) * 2);
    // pure rotation matrix for infinite skybox/celestials (no view-bobbing translation)
    const sv = m4.identity(this.tmp);
    if (cam.roll) m4.rotZ(sv, sv, cam.roll);
    m4.rotX(sv, sv, cam.pitch);
    m4.rotY(sv, sv, cam.yaw + Math.PI);
    m4.mul(this.skyVp, this.proj, sv);
    m4.invert(this.skyInv, this.skyVp);

    const v = m4.identity(this.view);
    if (cam.roll) m4.rotZ(v, v, cam.roll);
    if (cam.bob) {
      m4.translate(v, v, cam.bob[0], cam.bob[1], 0);
      m4.rotZ(v, v, cam.bob[2]);
      m4.rotX(v, v, cam.bob[3]);
    }
    m4.rotX(v, v, cam.pitch);
    m4.rotY(v, v, cam.yaw + Math.PI);
    m4.mul(this.vp, this.proj, v);
    m4.invert(this.inv, this.vp);
    m4.invert(this.invView, this.view);
    this.frustum.set(this.vp);

    m4.invert(this.invProj, this.proj);
    if (this._prevCam.valid) {
      m4.identity(this.deltaMat);
      m4.translate(this.deltaMat, this.deltaMat, cam.x - this._prevCam.x, cam.y - this._prevCam.y, cam.z - this._prevCam.z);
      m4.mul(this.tmp, this.deltaMat, this.inv);
      m4.mul(this.reproj, this.prevVp, this.tmp);
    } else {
      m4.identity(this.reproj);
    }
    this.prevVp.set(this.vp);
    this._prevCam.x = cam.x; this._prevCam.y = cam.y; this._prevCam.z = cam.z; this._prevCam.valid = true;
    const sx = this.sunDir[0] * 100, sy = this.sunDir[1] * 100, sz = this.sunDir[2] * 100;
    const cw = this.vp[3] * sx + this.vp[7] * sy + this.vp[11] * sz + this.vp[15];
    const scx = this.vp[0] * sx + this.vp[4] * sy + this.vp[8] * sz + this.vp[12];
    const scy = this.vp[1] * sx + this.vp[5] * sy + this.vp[9] * sz + this.vp[13];
    const invW = 1 / Math.max(0.001, Math.abs(cw));
    this.rtSun[0] = (scx * invW) * 0.5 + 0.5;
    this.rtSun[1] = (scy * invW) * 0.5 + 0.5;
    this.rtSun[2] = cw > 0.001 ? 1 : -1;
    this.rtSun[3] = this._hideCelestial ? 0 : clamp(this.sunDir[1] * 1.4 + 0.25, 0, 1);

    const t = env.time;
    this.frames = [Math.floor(t / 2.5) % ANIM_FRAMES, Math.floor(t / 6) % ANIM_FRAMES, Math.floor(t / 1.2) % ANIM_FRAMES];
    if (piped) this.pipeline.bindScene();
    if (env.transparentSky) gl.clearColor(0, 0, 0, 0);
    else gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.activeTexture(gl.TEXTURE0);
    this.env = env;
    this.drawn = 0;
    this._boundModel = false;
  }

  drawSky() {
    const gl = this.gl, env = this.env;
    if (env.underwater || env.transparentSky) return;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    const s = this.skyProg;
    gl.useProgram(s.p);
    gl.uniformMatrix4fv(s.u.u_inv, false, this.skyInv);
    gl.uniform3fv(s.u.u_zenith, this.zenith);
    gl.uniform3fv(s.u.u_horizon, this.fogColor);
    gl.uniform3fv(s.u.u_sunDir, this.sunDir);
    gl.uniform4fv(s.u.u_sunset, this.sunset);
    if (s.u.u_rtSky) gl.uniform1f(s.u.u_rtSky, this.pipeline.rtActive ? 1.0 : 0.0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // celestial bodies (hidden during precipitation in non-dry biomes per Sky.md)
    if (!this._hideCelestial) {
      this.useModel();
      const p = this.modelProg;
      if (p.u.u_rtModel) gl.uniform4f(p.u.u_rtModel, this.pipeline.rtActive ? 2.0 : 0.0, this.sunDir[0], this.sunDir[1], this.sunDir[2]);
      gl.uniformMatrix4fv(p.u.u_vp, false, this.skyVp);
      gl.uniform2f(p.u.u_fog, 1e9, 2e9);
      gl.uniform1f(p.u.u_alphaTest, 0.0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      const m = m4.identity(this.tmp);
      if (this.pipeline.rtActive) m4.rotX(m, m, -Math.PI / 6);
      m4.rotZ(m, m, this.celAngle * Math.PI * 2);
      if (this.starB > 0.01) {
        gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
        this._drawModel(this.starMesh, m, [1, 1, 1, this.starB * 2], [1, 1, 1]);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.sunTex);
      this._drawModel(this.celestialMesh, m, WHITE4, WHITE3);
      m4.rotZ(m, m, Math.PI);
      gl.bindTexture(gl.TEXTURE_2D, this.moonTex);
      this._drawModel(this.celestialMesh, m, WHITE4, WHITE3);
      gl.disable(gl.BLEND);
      gl.uniformMatrix4fv(p.u.u_vp, false, this.vp);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  _chunkUniforms() {
    const gl = this.gl, p = this.chunkProg;
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blockTex);
    gl.uniform1i(p.u.u_tex, 0);
    if (this.pbrTex && p.u.u_pbrTex) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pbrTex);
      gl.uniform1i(p.u.u_pbrTex, 3);
      gl.activeTexture(gl.TEXTURE0);
    }
    const rtLvl = ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme'].indexOf(this.pipeline.rtTier);
    if (p.u.u_rtChunk) gl.uniform4f(p.u.u_rtChunk, Math.max(0, rtLvl), this.sunDir[0], this.sunDir[1], this.sunDir[2]);
    if (p.u.u_time) gl.uniform1f(p.u.u_time, this.env ? this.env.time : 0);
    if (p.u.u_view) gl.uniformMatrix4fv(p.u.u_view, false, this.view);
    if (p.u.u_shadowVp) gl.uniformMatrix4fv(p.u.u_shadowVp, false, this.shadowVp);
    if (p.u.u_shadowTex) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex || this.whiteTex);
      gl.uniform1i(p.u.u_shadowTex, 4);
      gl.activeTexture(gl.TEXTURE0);
    }
    if (p.u.u_lightsTex) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, (this.voxelRt && this.voxelRt.lightsTex) || this.whiteTex);
      gl.uniform1i(p.u.u_lightsTex, 5);
      gl.activeTexture(gl.TEXTURE0);
    }
    if (p.u.u_lightCount) {
      gl.uniform1i(p.u.u_lightCount, this.pipeline.rtActive && this.voxelRt ? this.voxelRt.lightCount : 0);
    }
    gl.uniformMatrix4fv(p.u.u_vp, false, this.vp);
    gl.uniform3fv(p.u.u_frames, this.frames);
    gl.uniform1f(p.u.u_sun, this.sun);
    gl.uniform1f(p.u.u_gamma, this.settings.gamma);
    gl.uniform3fv(p.u.u_fogColor, this.fogColor);
    gl.uniform2fv(p.u.u_fog, this.fog);
    gl.uniform2f(p.u.u_lightOverride, -1, -1);
    gl.uniform1f(p.u.u_heldLight, this.env.heldLight || 0);
    gl.uniform1f(p.u.u_fogDist, -1);
    gl.uniform4f(p.u.u_overlay, 0, 0, 0, 0);
    gl.uniform1f(p.u.u_alpha, 1);
    gl.uniform4f(
      p.u.u_colorCorrect,
      this.settings.colorExposure ?? 1,
      this.settings.colorContrast ?? 1,
      this.settings.colorSaturation ?? 1,
      this.settings.colorWarmth ?? 0
    );
    this._boundModel = false;
    return p;
  }

  _ensureShadowMap(size) {
    if (this.shadowTex && this.shadowSize === size) return true;
    const gl = this.gl;
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowTex) gl.deleteTexture(this.shadowTex);
    this.shadowSize = size;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (!ok) {
      gl.deleteFramebuffer(this.shadowFbo);
      gl.deleteTexture(this.shadowTex);
      this.shadowFbo = null; this.shadowTex = null; this.shadowSize = 0;
    }
    return ok;
  }

  _renderShadowMap(world, cam, rtLvl) {
    const size = rtLvl >= 4 ? 2048 : rtLvl >= 2 ? 1024 : 512;
    if (!this._ensureShadowMap(size)) return;
    const gl = this.gl;
    const day = this.sunDir[1] > 0.05;
    let lx = day ? this.sunDir[0] : -this.sunDir[0];
    let ly = day ? Math.max(0.16, this.sunDir[1]) : 0.45;
    let lz = day ? this.sunDir[2] : Math.max(0.25, this.sunDir[2]);
    const ll = Math.hypot(lx, ly, lz) || 1;
    lx /= ll; ly /= ll; lz /= ll;

    // Right = normalize(cross(up, L)), Up = cross(L, Right)
    const ux = Math.abs(ly) > 0.98 ? 1 : 0, uy = Math.abs(ly) > 0.98 ? 0 : 1;
    let rx = -(uy * lz), ry = ux * lz, rz = -(ux * ly);
    if (ux === 0) { rx = lz; ry = 0; rz = -lx; }
    else { rx = 0; ry = -lz; rz = ly; }
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const uux = ry * lz - rz * ly, uuy = rz * lx - rx * lz, uuz = rx * ly - ry * lx;

    const radius = rtLvl >= 4 ? 64 : 44;
    const texel = (radius * 2) / size;
    const cx = cam.x * rx + cam.y * ry + cam.z * rz;
    const cy = cam.x * uux + cam.y * uuy + cam.z * uuz;
    const tx = Math.round(cx / texel) * texel - cx;
    const ty = Math.round(cy / texel) * texel - cy;
    const invR = 1 / radius, invZ = -1 / 110;
    const m = this.shadowVp;
    m[0] = rx * invR; m[4] = ry * invR; m[8]  = rz * invR; m[12] = tx * invR;
    m[1] = uux * invR; m[5] = uuy * invR; m[9]  = uuz * invR; m[13] = ty * invR;
    m[2] = lx * invZ; m[6] = ly * invZ; m[10] = lz * invZ; m[14] = 0;
    m[3] = 0;         m[7] = 0;         m[11] = 0;         m[15] = 1;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, size, size);
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.0, 4.0);

    const sp = this.shadowProg;
    gl.useProgram(sp.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blockTex);
    gl.uniform1i(sp.u.u_tex, 0);
    gl.uniformMatrix4fv(sp.u.u_vp, false, this.shadowVp);
    gl.uniform3fv(sp.u.u_frames, this.frames);

    const maxR2 = (radius + 20) * (radius + 20);
    for (const c of world.chunks.values()) {
      const mesh = c.mesh && c.mesh.opaque;
      if (!mesh || !mesh.quads) continue;
      const dx = c.cx * 16 + 8 - cam.x, dz = c.cz * 16 + 8 - cam.z;
      if (dx * dx + dz * dz > maxR2) continue;
      gl.uniform3f(sp.u.u_offset, c.cx * 16 - cam.x, -cam.y, c.cz * 16 - cam.z);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.quads * 6, gl.UNSIGNED_INT, 0);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    const s = this.pipeline.targets.scene;
    if (s) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
      gl.viewport(0, 0, s.width, s.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  drawTerrain(pass) {
    const gl = this.gl, world = this.env.world, cam = this.cam;
    const rtActive = this.pipeline.rtActive;
    if (pass === 0 && rtActive) {
      const rtLvl = ['off', 'lite', 'low', 'medium', 'high', 'ultra', 'extreme'].indexOf(this.pipeline.rtTier);
      this._renderShadowMap(world, cam, Math.max(1, rtLvl));
      if (this.voxelRt) this.voxelRt.update(world, cam);
    }
    if (rtActive) {
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    const p = this._chunkUniforms();
    if (pass === 0) {
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.uniform1f(p.u.u_alphaTest, 0.5);
      this.visible.length = 0;
      const maxD = (world.renderDist + 1) * 16;
      const maxD2 = (maxD + 8) * (maxD + 8);
      for (const c of world.chunks.values()) {
        if (!c.mesh) continue;
        const ox = c.cx * 16 - cam.x, oz = c.cz * 16 - cam.z;
        const dx = ox + 8, dz = oz + 8;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxD2) continue;
        if (!this.frustum.box(ox, -cam.y, oz, ox + 16, WH - cam.y, oz + 16)) continue;
        this.visible.push(c);
        c._d = d2;
      }
      this.visible.sort((a, b) => a._d - b._d);
      for (const c of this.visible) {
        const m = c.mesh.opaque;
        if (!m.quads) continue;
        gl.uniform3f(p.u.u_offset, c.cx * 16 - cam.x, -cam.y, c.cz * 16 - cam.z);
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
        this.drawn++;
      }
    } else {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (this.env && this.env.underwater) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);
      // When RT/SSR is active, write water surface depth & G-buffer normals so traceSSR reflects off water
      gl.depthMask(rtActive);
      gl.uniform1f(p.u.u_alphaTest, 0.02);
      for (let i = this.visible.length - 1; i >= 0; i--) {
        const c = this.visible[i], m = c.mesh && c.mesh.trans;
        if (!m || !m.quads) continue;
        gl.uniform3f(p.u.u_offset, c.cx * 16 - cam.x, -cam.y, c.cz * 16 - cam.z);
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }
    gl.bindVertexArray(null);
    if (rtActive) {
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    }
  }

  // ---- models -----------------------------------------------------------------------------
  useModel() {
    const gl = this.gl, p = this.modelProg;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.u_vp, false, this.vp);
    gl.uniform3fv(p.u.u_fogColor, this.fogColor);
    gl.uniform2fv(p.u.u_fog, this.fog);
    gl.uniform1f(p.u.u_alphaTest, 0.1);
    gl.uniform4f(p.u.u_overlay, 0, 0, 0, 0);
    if (p.u.u_rtModel) gl.uniform4f(p.u.u_rtModel, this.pipeline.rtActive ? 1.0 : 0.0, this.sunDir[0], this.sunDir[1], this.sunDir[2]);
    this._boundModel = true;
    return p;
  }
  _drawModel(mesh, model, color, light, overlay) {
    const gl = this.gl, p = this.modelProg;
    gl.uniformMatrix4fv(p.u.u_model, false, model);
    gl.uniform4fv(p.u.u_color, color);
    gl.uniform3fv(p.u.u_light, light);
    if (overlay) gl.uniform4fv(p.u.u_overlay, overlay);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    if (overlay) gl.uniform4f(p.u.u_overlay, 0, 0, 0, 0);
  }
  // draw a model-format mesh with a 2D texture. model matrix is camera-relative.
  drawMesh(mesh, model, tex, light, color = WHITE4, overlay = null) {
    const gl = this.gl;
    if (!this._boundModel) this.useModel();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    this._drawModel(mesh, model, color, light, overlay);
  }
  // draw a block (chunk-format mesh) with a camera-relative model matrix; block centred at origin
  drawBlock(id, meta, model, lightRaw, flash = 0, vp = this.vp, fogDist = null) {
    const gl = this.gl;
    const m = this.blockMesh(id, meta);
    if (!m.quads) return;
    const p = this._chunkUniforms();
    m4.mul(this.tmp2, vp, model);
    gl.uniformMatrix4fv(p.u.u_vp, false, this.tmp2);
    gl.uniform3f(p.u.u_offset, -0.5, -0.5, -0.5);
    gl.uniform2f(p.u.u_lightOverride, (lightRaw >> 4) / 15, (lightRaw & 15) / 15);
    gl.uniform1f(p.u.u_fogDist, fogDist ?? Math.hypot(model[12], model[13], model[14]));
    gl.uniform1f(p.u.u_alphaTest, 0.1);
    if (flash > 0) gl.uniform4f(p.u.u_overlay, 1, 1, 1, flash);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.quads * 6, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
  // draw any item (block or flat sprite) centred at the model origin, 1 unit in size
  drawItem(id, model, lightRaw, vp = this.vp) {
    if (this.settings.better3dBooks && id === I.BOOK && this._book3dMesh) {
      const gl = this.gl;
      if (!this._boundModel) this.useModel();
      if (vp !== this.vp) gl.uniformMatrix4fv(this.modelProg.u.u_vp, false, vp);
      gl.bindTexture(gl.TEXTURE_2D, this.book3dTex);
      this._drawModel(this._book3dMesh, model, WHITE4, lightRGB(lightRaw, this.sun, this.settings.gamma, this._light));
      if (vp !== this.vp) gl.uniformMatrix4fv(this.modelProg.u.u_vp, false, this.vp);
      return;
    }
    if (this.isFlatItem(id)) {
      const mesh = this.flatMesh(id);
      const gl = this.gl;
      if (!this._boundModel) this.useModel();
      if (vp !== this.vp) gl.uniformMatrix4fv(this.modelProg.u.u_vp, false, vp);
      gl.bindTexture(gl.TEXTURE_2D, this.itemTex);
      gl.disable(gl.CULL_FACE);
      this._drawModel(mesh, model, WHITE4, lightRGB(lightRaw, this.sun, this.settings.gamma, this._light));
      gl.enable(gl.CULL_FACE);
      if (vp !== this.vp) gl.uniformMatrix4fv(this.modelProg.u.u_vp, false, this.vp);
    } else if (id < BLOCK_CAP && blocks[id]) {
      this.drawBlock(id, 0, model, lightRaw, 0, vp, vp !== this.vp ? 0 : null);
    }
  }

  // ---- overlays -----------------------------------------------------------------------------
  drawSelection(target, progress) {
    if (!target) return;
    const gl = this.gl, cam = this.cam, world = this.env.world;
    const boxes = getBoxes(target.id, target.meta, true, target.id === B.FENCE ? (dx, dz) => world.getBlock(target.x + dx, target.y, target.z + dz) : null);
    if (!boxes.length) return;
    // crack overlay
    if (progress > 0) {
      const layer = texId('crack_0') + Math.min(9, Math.floor(progress * 10));
      const needBytes = boxes.length * 6 * 4 * 16;
      if (!this._crackBuf || this._crackBuf.byteLength < needBytes) {
        this._crackBuf = new ArrayBuffer(Math.max(needBytes, 4096));
        this._crackU16 = new Uint16Array(this._crackBuf);
        this._crackU8 = new Uint8Array(this._crackBuf);
      }
      const u16 = this._crackU16, u8 = this._crackU8;
      let n = 0;
      const e = 0.003;
      for (const b of boxes) {
        const x0 = b[0] - e, y0 = b[1] - e, z0 = b[2] - e, x1 = b[3] + e, y1 = b[4] + e, z1 = b[5] + e;
        const quads = [
          [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
          [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
          [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
        ];
        quads.forEach((q, f) => {
          for (const v of q) {
            const o = n * 16, h = o >> 1;
            u16[h] = Math.round((v[0] + 1) * 256); u16[h + 1] = Math.round((v[1] + 1) * 256); u16[h + 2] = Math.round((v[2] + 1) * 256); u16[h + 3] = layer;
            const uu = f < 2 ? v[2] : v[0], vv = f === 2 || f === 3 ? v[2] : 1 - v[1];
            u8[o + 8] = clamp(Math.round(uu * 128), 0, 128); u8[o + 9] = clamp(Math.round(vv * 128), 0, 128);
            u8[o + 10] = 255; u8[o + 11] = 255; u8[o + 12] = 255; u8[o + 13] = 255; u8[o + 14] = 255; u8[o + 15] = 4;
            n++;
          }
        });
      }
      this._growIndex(n / 4);
      const p = this._chunkUniforms();
      gl.uniform3f(p.u.u_offset, target.x - cam.x, target.y - cam.y, target.z - cam.z);
      gl.uniform1f(p.u.u_alphaTest, 0.05);
      gl.uniform2f(p.u.u_lightOverride, 1, 1);
      gl.uniform1f(p.u.u_alpha, 0.75);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -2);
      gl.depthMask(false);
      gl.bindVertexArray(this.crackVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crackVbo);
      gl.bufferData(gl.ARRAY_BUFFER, u8.subarray(0, n * 16), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, (n / 4) * 6, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }
    // outline
    const out = this._selOut || (this._selOut = []);
    out.length = 0;
    const d = Math.hypot(target.x + 0.5 - cam.x, target.y + 0.5 - cam.y, target.z + 0.5 - cam.z);
    const w = 0.0018 * Math.max(1.5, d), e = 0.004;
    for (const b of boxes) {
      const x0 = b[0] - e, y0 = b[1] - e, z0 = b[2] - e, x1 = b[3] + e, y1 = b[4] + e, z1 = b[5] + e;
      for (const y of [y0, y1]) for (const z of [z0, z1]) pushBox(out, x0 - w, y - w, z - w, x1 + w, y + w, z + w, null);
      for (const x of [x0, x1]) for (const z of [z0, z1]) pushBox(out, x - w, y0 - w, z - w, x + w, y1 + w, z + w, null);
      for (const x of [x0, x1]) for (const y of [y0, y1]) pushBox(out, x - w, y - w, z0 - w, x + w, y + w, z1 + w, null);
    }
    if (!this._selF32 || this._selF32.length < out.length) this._selF32 = new Float32Array(Math.max(out.length, 4096));
    this._selF32.set(out);
    const p = this.useModel();
    gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
    gl.bindVertexArray(this.dynVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._selF32.subarray(0, out.length), gl.DYNAMIC_DRAW);
    const m = m4.identity(this.tmp);
    m4.translate(m, m, target.x - cam.x, target.y - cam.y, target.z - cam.z);
    gl.uniformMatrix4fv(p.u.u_model, false, m);
    gl.uniform4f(p.u.u_color, 0, 0, 0, 0.55);
    gl.uniform3f(p.u.u_light, 1, 1, 1);
    gl.uniform2f(p.u.u_fog, 1e9, 2e9);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, out.length / 6);
    gl.disable(gl.BLEND);
    gl.uniform2fv(p.u.u_fog, this.fog);
    gl.bindVertexArray(null);
  }

  drawParticles(list, alpha) {
    if (!list.length) return;
    const gl = this.gl, cam = this.cam;
    const need = list.length * 60;
    if (this.partData.length < need) this.partData = new Float32Array(need * 2);
    const d = this.partData;
    // camera right/up vectors from the view matrix
    const v = this.view;
    const rx = v[0], ry = v[4], rz = v[8], ux = v[1], uy = v[5], uz = v[9];
    let o = 0;
    for (const p of list) {
      const x = lerp(p.px, p.x, alpha) - cam.x, y = lerp(p.py, p.y, alpha) - cam.y, z = lerp(p.pz, p.z, alpha) - cam.z;
      const s = p.size * (p.shrink ? 1 - p.age / p.life : 1);
      for (let i = 0; i < 6; i++) {
        const c = PART_CORNERS[i];
        d[o++] = x + (rx * c[0] + ux * c[1]) * s; d[o++] = y + (ry * c[0] + uy * c[1]) * s; d[o++] = z + (rz * c[0] + uz * c[1]) * s;
        d[o++] = p.u + c[2] * p.us; d[o++] = p.v + c[3] * p.us; d[o++] = p.layer;
        d[o++] = p.r; d[o++] = p.g; d[o++] = p.b; d[o++] = p.a;
      }
    }
    const pr = this.partProg;
    gl.useProgram(pr.p);
    this._boundModel = false;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.blockTex);
    gl.uniformMatrix4fv(pr.u.u_vp, false, this.vp);
    gl.uniform3fv(pr.u.u_fogColor, this.fogColor);
    gl.uniform2fv(pr.u.u_fog, this.fog);
    if (pr.u.u_rtPart) gl.uniform1f(pr.u.u_rtPart, this.pipeline.rtActive ? 1.0 : 0.0);
    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, o), gl.DYNAMIC_DRAW);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, o / 10);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  drawClouds() {
    const env = this.env;
    if (!this.settings.clouds || env.underwater || env.transparentSky) return;
    const gl = this.gl, cam = this.cam;
    const p = this.useModel();
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    const dayF = clamp(Math.cos(this.celAngle * Math.PI * 2) * 2 + 0.5, 0, 1);
    const col = this._cloudCol;
    col[0] = dayF * 0.88 + 0.12; col[1] = col[0]; col[2] = dayF * 0.85 + 0.15; col[3] = 0.9;
    gl.uniform2f(p.u.u_fog, 160, 460);
    gl.uniform1f(p.u.u_alphaTest, 0.01);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const S = this.cloudSize;
    const scroll = env.time * 0.04;
    const baseX = cam.x + scroll, baseZ = cam.z;
    const tx = Math.floor(baseX / S), tz = Math.floor(baseZ / S);
    const fx = baseX - tx * S, fz = baseZ - tz * S;
    const y = 130.0 - cam.y;
    gl.disable(gl.CULL_FACE);
    for (const ix of fx < S / 2 ? [-1, 0] : [0, 1]) for (const iz of fz < S / 2 ? [-1, 0] : [0, 1]) {
      const m = m4.identity(this.tmp);
      m4.translate(m, m, ix * S - fx, y, iz * S - fz);
      this._drawModel(this.cloudMesh, m, col, WHITE3);
    }
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.uniform2fv(p.u.u_fog, this.fog);
    gl.uniform1f(p.u.u_alphaTest, 0.1);
  }

  // first-person projection used for the hand (fixed 70 degree fov, fresh depth)
  beginHand() {
    const gl = this.gl, c = this.canvas;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.handProj = this.handProj || m4.create();
    m4.perspective(this.handProj, (70 * Math.PI) / 180, c.width / c.height, 0.05, 10);
    return this.handProj;
  }
  // full-screen tint (damage flash, underwater, etc.) is done in DOM; nothing here.
}

// The "final" pass: one full-screen triangle that reads the offscreen scene (plus bloom) and writes
// the picture the player sees. The colour maths is mirrored in src/gfx/grading.js for testing.
//
// Defines (added by the variant manager):
//   SHADER_FXAA          smooth jagged edges
//   SHADER_BLOOM_MIPS n  add the bloom texture (u_bloom) before tone mapping

export const POST_VS = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D u_scene;
#ifdef SHADER_BLOOM_MIPS
uniform sampler2D u_bloom;
uniform float u_bloomStrength;
#endif
uniform vec2 u_px;          // size of one scene pixel in uv units
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_vignette;
in vec2 v_uv;
out vec4 o;

const float KNEE = 0.85;

vec3 toneMap(vec3 x) {
  vec3 e = x * u_exposure;
  return min(e, vec3(KNEE)) + (1.0 - KNEE) * (1.0 - exp(-max(e - KNEE, 0.0) / (1.0 - KNEE)));
}
vec3 grade(vec3 c) {
  c = (c - 0.5) * u_contrast + 0.5;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(l), c, u_saturation), 0.0, 1.0);
}
#ifdef SHADER_DOF
uniform sampler2D u_depth;
uniform vec4 u_dof;      // x=focusDist, y=aperture, z=maxBlur, w=far
uniform float u_dofBokeh;
float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * 0.05 * u_dof.w) / max(0.0001, u_dof.w + 0.05 - z * (u_dof.w - 0.05));
}
float calcCoC(vec2 uv) {
  float dist = linDepth(texture(u_depth, uv).r);
  return clamp(abs(dist - u_dof.x) / max(0.5, u_dof.x) * u_dof.y, 0.0, 1.0) * u_dof.z;
}
#endif

#ifdef SHADER_RT
#ifndef SHADER_DOF
uniform sampler2D u_depth;
#endif
uniform vec4 u_rt;       // x=giRadius, y=giStrength, z=ssrStrength, w=far
uniform vec4 u_rtSun;    // xy=sunUV, z=inFront(1/-1), w=sunStrength
float rtLinDepth(float d) {
  float z = d * 2.0 - 1.0;
  float farP = max(48.0, u_rt.w);
  return (2.0 * 0.05 * farP) / max(0.0001, farP + 0.05 - z * (farP - 0.05));
}
vec3 rtNormal(vec2 uv, float centerZ) {
  float dzx = rtLinDepth(texture(u_depth, clamp(uv + vec2(u_px.x, 0.0), 0.0, 1.0)).r) - centerZ;
  float dzy = rtLinDepth(texture(u_depth, clamp(uv + vec2(0.0, u_px.y), 0.0, 1.0)).r) - centerZ;
  return normalize(vec3(-dzx, -dzy, max(0.012, centerZ * 0.0035)));
}
vec3 applyScreenSpaceRT(vec2 uv, vec3 baseCol) {
  float rawD = texture(u_depth, uv).r;
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (rawD >= 0.9999) {
    // Atmospheric volumetric sun scatter on sky pixels
    if (u_rtSun.z > 0.0 && u_rtSun.w > 0.05) {
      float sd = max(0.0, 1.0 - length(uv - u_rtSun.xy) * 1.4);
      baseCol += vec3(1.0, 0.72, 0.42) * pow(sd, 3.0) * 0.35 * u_rtSun.w;
    }
    return baseCol;
  }
  float cz = rtLinDepth(rawD);
  vec3 n = rtNormal(uv, cz);
  vec3 gi = vec3(0.0);
  float occ = 0.0;
  float wsum = 0.0;
  int taps = SHADER_RT_GI;
  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    float fi = float(i) + noise;
    float ang = fi * 2.3999632;
    float r = sqrt((fi + 0.5) / float(taps)) * u_rt.x;
    vec2 suv = clamp(uv + vec2(cos(ang), sin(ang)) * r, 0.001, 0.999);
    float sz = rtLinDepth(texture(u_depth, suv).r);
    float dz = cz - sz;
    float rangeW = 1.0 - smoothstep(0.3, 4.5, abs(dz));
    vec3 sc = texture(u_scene, suv).rgb;
    float lum = dot(sc, vec3(0.299, 0.587, 0.114));
    float radW = rangeW * (0.7 + lum * 1.4);
    if (dz > 0.03 && dz < 3.6) occ += rangeW;
    gi += sc * radW;
    wsum += radW;
  }
  float ao = 1.0 - clamp((occ / max(1.0, float(taps))) * 1.15, 0.0, 0.58);
  vec3 bounce = gi / max(1.0, wsum);
  // Directional screen-space contact shadows + volumetric god-rays toward sun
  float sunShadow = 1.0;
  float godRay = 0.0;
  if (u_rtSun.w > 0.05) {
    vec2 sunVec = u_rtSun.xy - uv;
    vec2 sunDir2 = normalize(sunVec + vec2(1e-4)) * u_rtSun.z;
    int sSteps = min(16, SHADER_RT_STEPS);
    float hits = 0.0;
    for (int s = 1; s <= 16; s++) {
      if (s > sSteps) break;
      vec2 suv = uv + sunDir2 * (0.005 * (float(s) + noise));
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;
      float sz = rtLinDepth(texture(u_depth, suv).r);
      if (cz - sz > 0.08 && cz - sz < 4.5) hits += 1.0;
    }
    sunShadow = mix(1.0, 0.36, clamp(hits / 2.5, 0.0, 1.0) * u_rtSun.w);
    if (u_rtSun.z > 0.0) {
      vec2 grStep = sunVec * (1.0 / 12.0);
      for (int g = 1; g <= 10; g++) {
        vec2 guv = clamp(uv + grStep * (float(g) - 0.5 + noise * 0.5), 0.0, 1.0);
        if (texture(u_depth, guv).r >= 0.9999) godRay += 0.1;
      }
      godRay *= max(0.0, 1.0 - length(sunVec) * 0.85) * u_rtSun.w;
    }
  }
  vec3 outCol = baseCol * ao * sunShadow + baseCol * bounce * (u_rt.y * 1.25) + vec3(1.0, 0.78, 0.45) * (godRay * 0.32);
#ifdef SHADER_RT_SSR
  // Screen-space reflection ray march (realism-effects inspired)
  vec3 viewDir = normalize(vec3(uv * 2.0 - 1.0, -1.0));
  vec3 refl = reflect(viewDir, n);
  float fresnel = pow(clamp(1.0 - max(0.0, dot(-viewDir, n)), 0.0, 1.0), 2.4);
  if (fresnel > 0.06 && u_rt.z > 0.01) {
    vec2 stepUv = vec2(refl.x, abs(refl.y) * 0.7 + refl.y * 0.3) * (u_rt.x * 0.16);
    int steps = SHADER_RT_STEPS;
    for (int s = 1; s <= 48; s++) {
      if (s > steps) break;
      vec2 ruv = uv + stepUv * (float(s) + noise * 0.5);
      if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) break;
      float rz = rtLinDepth(texture(u_depth, ruv).r);
      float rayZ = cz + refl.z * float(s) * 0.42;
      float diff = rayZ - rz;
      if (diff > 0.03 && diff < 1.6) {
        vec3 hitCol = texture(u_scene, ruv).rgb;
        float edge = 1.0 - max(abs(ruv.x * 2.0 - 1.0), abs(ruv.y * 2.0 - 1.0));
        outCol = mix(outCol, hitCol, clamp(fresnel * u_rt.z * edge, 0.0, 0.58));
        break;
      }
    }
  }
#endif
  // Subtle warm atmospheric haze in distance toward the sun
  float haze = smoothstep(14.0, 96.0, cz) * 0.22 * u_rtSun.w;
  outCol = mix(outCol, outCol + vec3(1.0, 0.78, 0.52) * 0.45, haze);
  return clamp(outCol, 0.0, 4.0);
}
#endif

#ifdef SHADER_CAS
uniform float u_casSharp;
vec3 sampleSceneCAS(vec2 uv) {
  vec3 e = texture(u_scene, uv).rgb;
  vec3 b = texture(u_scene, uv + vec2(0.0, -u_px.y)).rgb;
  vec3 d = texture(u_scene, uv + vec2(-u_px.x, 0.0)).rgb;
  vec3 f = texture(u_scene, uv + vec2(u_px.x, 0.0)).rgb;
  vec3 h = texture(u_scene, uv + vec2(0.0, u_px.y)).rgb;
  vec3 mn = min(e, min(min(b, d), min(f, h)));
  vec3 mx = max(e, max(max(b, d), max(f, h)));
  vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.0001)), 0.0, 1.0);
  float w = -0.18 * u_casSharp;
  vec3 res = (e + (b + d + f + h) * (w * dot(amp, vec3(0.3333)))) / (1.0 + 4.0 * w * dot(amp, vec3(0.3333)));
  return clamp(res, 0.0, 4.0);
}
#endif

vec3 shade(vec2 uv) {
#ifdef SHADER_DOF
  float coc = calcCoC(uv);
  vec3 c;
  if (coc > 0.002) {
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    vec2 rad = coc * u_px * 10.0;
    for (int i = 0; i < 12; i++) {
      float ang = float(i) * 2.3999632;
      float r = sqrt((float(i) + 0.5) / 12.0);
      vec2 suv = clamp(uv + vec2(cos(ang), sin(ang)) * r * rad, vec2(0.0), vec2(1.0));
      vec3 s = texture(u_scene, suv).rgb;
      float w = 1.0 + u_dofBokeh * smoothstep(0.7, 1.3, dot(s, vec3(0.299, 0.587, 0.114)));
      acc += s * w;
      wsum += w;
    }
    c = mix(texture(u_scene, uv).rgb, acc / max(0.001, wsum), clamp(coc * 1.4, 0.0, 1.0));
  } else {
    c = texture(u_scene, uv).rgb;
  }
#else
  #ifdef SHADER_CAS
  vec3 c = sampleSceneCAS(uv);
  #else
  vec3 c = texture(u_scene, uv).rgb;
  #endif
#endif
#ifdef SHADER_RT
  c = applyScreenSpaceRT(uv, c);
#endif
#ifdef SHADER_BLOOM_MIPS
  c += texture(u_bloom, uv).rgb * u_bloomStrength;
#endif
  return grade(toneMap(c));
}

#ifdef SHADER_PHOTO_FX
uniform vec4 u_photoFx;  // x=filterIdx, y=intensity, z=grain, w=aberration
uniform float u_letterbox;
vec3 applyRdr2Filter(vec3 c, int fid) {
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  if (fid == 1) { // Charcoal (high-contrast monochrome chiaroscuro)
    float m = smoothstep(0.08, 0.92, lum);
    return vec3(pow(m, 1.15) * 0.96);
  }
  if (fid == 2) { // Silver Gelatin
    return clamp(vec3(lum) * 1.1 - 0.04, 0.0, 1.0);
  }
  if (fid == 3) { // Tintype (1899 warm sepia plate)
    vec3 sep = vec3(lum * 1.07 + 0.05, lum * 0.88 + 0.01, lum * 0.64);
    return clamp(mix(vec3(lum), sep, 0.92), 0.0, 1.0);
  }
  if (fid == 4) { // Red Pass (RDR2 selective crimson)
    float redAmt = smoothstep(0.12, 0.36, c.r - max(c.g, c.b));
    return mix(vec3(lum * 0.85), c * vec3(1.18, 0.92, 0.92), redAmt);
  }
  if (fid == 5) { // Kill Cam (amber highlight + deep emerald shadow)
    vec3 sh = vec3(lum * 0.72, lum * 0.94, lum * 0.78);
    vec3 hi = vec3(lum * 1.18, lum * 0.92, lum * 0.55);
    return clamp(mix(sh, hi, smoothstep(0.25, 0.82, lum)), 0.0, 1.0);
  }
  if (fid == 6) { // Golden Hour
    return clamp(c * vec3(1.18, 1.02, 0.80) + vec3(0.03, 0.01, 0.0), 0.0, 1.0);
  }
  if (fid == 7) { // Western Noir
    float n = clamp((lum - 0.5) * 1.55 + 0.5, 0.0, 1.0);
    return vec3(n * 0.92, n * 0.96, min(1.0, n * 1.04));
  }
  return c;
}
#endif

#ifdef SHADER_FXAA
// A compact FXAA: it only touches pixels on strong luminance edges, so flat colours and the blocky
// texture detail stay crisp while jagged silhouettes are smoothed.
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 fxaa(vec2 uv) {
  vec3 m  = shade(uv);
  vec3 nw = shade(uv + vec2(-1.0, -1.0) * u_px);
  vec3 ne = shade(uv + vec2( 1.0, -1.0) * u_px);
  vec3 sw = shade(uv + vec2(-1.0,  1.0) * u_px);
  vec3 se = shade(uv + vec2( 1.0,  1.0) * u_px);
  float lM = luma(m), lNW = luma(nw), lNE = luma(ne), lSW = luma(sw), lSE = luma(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  // flat area or weak edge: leave the pixel alone
  if (lMax - lMin < max(0.0625, lMax * 0.2)) return m;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir * rcp, vec2(-4.0), vec2(4.0)) * u_px;
  vec3 a = 0.5 * (shade(uv + dir * (1.0 / 3.0 - 0.5)) + shade(uv + dir * (2.0 / 3.0 - 0.5)));
  vec3 b = a * 0.5 + 0.25 * (shade(uv + dir * -0.5) + shade(uv + dir * 0.5));
  float lB = luma(b);
  return (lB < lMin || lB > lMax) ? a : b;
}
#endif

void main() {
#ifdef SHADER_FXAA
  vec3 c = fxaa(v_uv);
#else
  vec3 c = shade(v_uv);
#endif
#ifdef SHADER_PHOTO_FX
  if (u_photoFx.w > 0.001) {
    vec2 dir = (v_uv - 0.5) * u_photoFx.w * 0.012;
    float r = texture(u_scene, clamp(v_uv + dir, vec2(0.0), vec2(1.0))).r;
    float b = texture(u_scene, clamp(v_uv - dir, vec2(0.0), vec2(1.0))).b;
    c.r = mix(c.r, r * u_exposure, 0.75);
    c.b = mix(c.b, b * u_exposure, 0.75);
  }
  int fid = int(u_photoFx.x + 0.5);
  if (fid > 0) c = mix(c, applyRdr2Filter(c, fid), clamp(u_photoFx.y, 0.0, 1.0));
  if (u_photoFx.z > 0.001) {
    float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c = clamp(c + g * u_photoFx.z * 0.16, 0.0, 1.0);
  }
#endif
  float d = length(v_uv - 0.5) * 1.4142;
  c *= 1.0 - u_vignette * smoothstep(0.35, 1.0, d);
#ifdef SHADER_PHOTO_FX
  if (u_letterbox > 0.001) {
    float bar = min(0.22, u_letterbox);
    if (v_uv.y < bar || v_uv.y > 1.0 - bar) c = vec3(0.0);
  }
#endif
  o = vec4(c, 1.0);
}`;

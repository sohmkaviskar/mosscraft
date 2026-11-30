// Screen-Space Ray Tracing Pass (SSR + SSGI + Variance-Guided Temporal Reprojection + G-Buffer).
// Inspired by:
//   - 0beqz/realism-effects (SSGI + variance-guided temporal reprojection)
//   - Domenicobrz/WebGL2-Screen-space-reflections (view-space projection marching + binary search)
//   - agostbiro/screen-space-reflections (depth-buffer ray marching)

export const RT_RESOLVE_FS = `#version 300 es
precision highp float;

uniform sampler2D u_scene;
uniform sampler2D u_depth;
uniform sampler2D u_gbuf;     // xyz = view-space normal, w = (<0: water mirror, >=0: smoothness 1-roughness)
#ifdef SHADER_RT_TEMPORAL
uniform sampler2D u_prevFrame;
uniform mat4 u_reproj;      // prevVp * deltaCamTrans * invVp
uniform float u_histValid;  // 1.0 after first frame, 0.0 on reset
#endif
uniform mat4 u_proj;
uniform mat4 u_invProj;
uniform vec2 u_px;
uniform vec4 u_rt;          // x=giRadius, y=giStrength, z=ssrStrength, w=far
uniform vec4 u_rtSun;       // xy=sunUV, z=inFront(1/-1), w=sunStrength

in vec2 v_uv;
out vec4 o;

float hash12(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 reconstructViewPos(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 v = u_invProj * clip;
  return v.xyz / max(1e-5, v.w);
}

vec3 reconstructViewNormal(vec2 uv, vec3 vPos) {
  float dR = texture(u_depth, min(vec2(1.0), uv + vec2(u_px.x, 0.0))).r;
  float dU = texture(u_depth, min(vec2(1.0), uv + vec2(0.0, u_px.y))).r;
  vec3 pR = reconstructViewPos(min(vec2(1.0), uv + vec2(u_px.x, 0.0)), dR);
  vec3 pU = reconstructViewPos(min(vec2(1.0), uv + vec2(0.0, u_px.y)), dU);
  vec3 n = normalize(cross(pR - vPos, pU - vPos));
  if (dot(n, -vPos) < 0.0) n = -n;
  return n;
}

vec2 projectViewToUV(vec3 vPos, out float ndcZ) {
  vec4 clip = u_proj * vec4(vPos, 1.0);
  vec3 ndc = clip.xyz / max(1e-4, abs(clip.w));
  ndcZ = ndc.z * 0.5 + 0.5;
  return ndc.xy * 0.5 + 0.5;
}

#ifdef SHADER_RT_SSR
vec4 traceSSR(vec2 uv, vec3 vPos, vec3 vNorm, float gMask, float noise) {
  bool isWater = gMask < -0.1;
  float smoothness = isWater ? 0.98 : clamp(gMask, 0.0, 1.0);
  if (!isWater && smoothness < 0.42) return vec4(0.0);

  vec3 V = normalize(vPos);
  vec3 R = reflect(V, vNorm);
  float ndotv = clamp(dot(-V, vNorm), 0.0, 1.0);
  // Water uses NVIDIA IOR=1.33 Schlick Fresnel boosted slightly at moderate viewing angles for crisp lakes
  float schlickW = 0.0204 + 0.9796 * pow(1.0 - ndotv, 4.2);
  float fresnel = isWater
    ? clamp(max(0.18, schlickW * 1.15), 0.0, 0.96)
    : (0.04 + 0.76 * pow(1.0 - ndotv, 3.0)) * smoothstep(0.40, 0.95, smoothness);
  if (fresnel < 0.03 || R.z > 0.45) return vec4(0.0);

  float stepLen = max(isWater ? 0.14 : 0.18, (-vPos.z) * 0.042);
  vec3 ray = vPos + vNorm * 0.03 + R * (stepLen * (0.35 + noise * 0.55));
  int maxSteps = SHADER_RT_STEPS;
  vec2 hitUv = vec2(0.0);
  bool hit = false;
  vec3 prevRay = vPos;

  for (int i = 0; i < 48; i++) {
    if (i >= maxSteps) break;
    float rayD;
    vec2 ruv = projectViewToUV(ray, rayD);
    if (ruv.x < 0.002 || ruv.x > 0.998 || ruv.y < 0.002 || ruv.y > 0.998 || ray.z > -0.05) break;
    float sceneD = texture(u_depth, ruv).r;
    if (sceneD < 0.9999) {
      vec3 sceneV = reconstructViewPos(ruv, sceneD);
      float diff = sceneV.z - ray.z;
      if (diff > 0.01 && diff < stepLen * 3.2) {
        vec3 lo = prevRay, hi = ray;
        for (int b = 0; b < 5; b++) {
          vec3 mid = 0.5 * (lo + hi);
          float md;
          vec2 muv = projectViewToUV(mid, md);
          vec2 cmuv = clamp(muv, 0.001, 0.999);
          float msD = texture(u_depth, cmuv).r;
          vec3 msV = reconstructViewPos(cmuv, msD);
          if (msV.z - mid.z > 0.0) hi = mid;
          else lo = mid;
        }
        float fd;
        hitUv = projectViewToUV(hi, fd);
        hit = true;
        break;
      }
    }
    prevRay = ray;
    ray += R * stepLen;
    stepLen *= 1.08;
  }

  if (!hit) {
    if (!isWater) return vec4(0.0);
    // Sky reflection fallback along reflected ray horizon so lakes reflect sky smoothly near edges
    float skyFade = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec2 skyUv = vec2(clamp(uv.x + R.x * 0.25, 0.05, 0.95), clamp(0.65 + R.y * 0.28, 0.05, 0.95));
    vec3 skyCol = mix(texture(u_scene, skyUv).rgb, vec3(0.55, 0.72, 0.95) * (0.25 + 0.75 * u_rtSun.w), skyFade * 0.35);
    return vec4(skyCol, clamp(fresnel * u_rt.z * 0.65, 0.0, 0.75));
  }

  float edgeFade = smoothstep(0.0, 0.08, hitUv.x) * smoothstep(1.0, 0.92, hitUv.x) *
                   smoothstep(0.0, 0.08, hitUv.y) * smoothstep(1.0, 0.92, hitUv.y);
  vec3 reflCol = texture(u_scene, hitUv).rgb;
  float alpha = clamp(fresnel * u_rt.z * edgeFade * (isWater ? 1.15 : 0.85), 0.0, isWater ? 0.92 : 0.72);
  return vec4(reflCol, alpha);
}
#endif

vec3 computeSSGI(vec2 uv, vec3 vPos, vec3 vNorm, vec3 baseCol, float noise, bool isWater) {
  vec3 up = abs(vNorm.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, vNorm));
  vec3 B = cross(vNorm, T);

  vec3 indirect = vec3(0.0);
  float occ = 0.0;
  float wsum = 0.0;
  int taps = isWater ? 0 : SHADER_RT_GI;

  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    float fi = float(i) + noise;
    float phi = fi * 2.3999632;
    float rFrac = sqrt((fi + 0.5) / float(taps));
    float cosTheta = sqrt(max(0.05, 1.0 - rFrac * rFrac * 0.85));
    float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
    vec3 hemiDir = T * (cos(phi) * sinTheta) + B * (sin(phi) * sinTheta) + vNorm * cosTheta;

    float radius = (0.35 + rFrac * u_rt.x);
    vec3 sampleV = vPos + hemiDir * radius;
    float sd;
    vec2 suv = projectViewToUV(sampleV, sd);
    if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) continue;

    float sceneD = texture(u_depth, suv).r;
    if (sceneD >= 0.9999) {
      wsum += 0.25;
      continue;
    }
    vec3 hitV = reconstructViewPos(suv, sceneD);
    float dist = length(hitV - vPos);
    float rangeW = 1.0 - smoothstep(radius * 0.45, radius * 2.2, dist);
    if (hitV.z > sampleV.z + 0.04) occ += rangeW;
    vec3 sc = texture(u_scene, suv).rgb;
    float lum = dot(sc, vec3(0.299, 0.587, 0.114));
    indirect += sc * rangeW * (0.75 + lum * 1.4);
    wsum += rangeW;
  }

  float ao = isWater ? 1.0 : (1.0 - clamp((occ / max(1.0, float(taps))) * 0.45, 0.0, 0.24));
  vec3 bounce = wsum > 0.01 ? (indirect / wsum) : vec3(0.0);

  // Volumetric sun shafts & warm Mie horizon scatter
  float godRay = 0.0;
  if (u_rtSun.w > 0.05 && u_rtSun.z > 0.0) {
    vec2 sunVec = u_rtSun.xy - uv;
    vec2 grStep = sunVec * (1.0 / 12.0);
    for (int g = 1; g <= 10; g++) {
      vec2 guv = clamp(uv + grStep * (float(g) - 0.5 + noise * 0.5), 0.0, 1.0);
      if (texture(u_depth, guv).r >= 0.9999) godRay += 0.10;
    }
    godRay *= max(0.0, 1.0 - length(sunVec) * 0.78) * u_rtSun.w;
  }

  return baseCol * ao + baseCol * bounce * (u_rt.y * 1.45) + bounce * (u_rt.y * 0.08) + vec3(1.05, 0.78, 0.42) * (godRay * 0.55);
}

void main() {
  float depth = texture(u_depth, v_uv).r;
  vec3 baseCol = texture(u_scene, v_uv).rgb;
  float noise = hash12(gl_FragCoord.xy);

  if (depth >= 0.9999) {
    if (u_rtSun.z > 0.0 && u_rtSun.w > 0.05) {
      float sd = max(0.0, 1.0 - length(v_uv - u_rtSun.xy) * 1.35);
      baseCol += vec3(1.15, 0.78, 0.42) * pow(sd, 2.6) * 0.45 * u_rtSun.w;
    }
    o = vec4(baseCol, 1.0);
    return;
  }

  vec3 vPos = reconstructViewPos(v_uv, depth);
  vec4 gbuf = texture(u_gbuf, v_uv);
  vec3 vNorm = length(gbuf.xyz) > 0.1 ? normalize(gbuf.xyz) : reconstructViewNormal(v_uv, vPos);
  bool isWater = gbuf.a < -0.1;

  vec3 cur = computeSSGI(v_uv, vPos, vNorm, baseCol, noise, isWater);

#ifdef SHADER_RT_SSR
  vec4 refl = traceSSR(v_uv, vPos, vNorm, gbuf.a, noise);
  if (refl.a > 0.005) {
    cur = mix(cur, refl.rgb, refl.a);
  }
#endif

#ifdef SHADER_RT_TEMPORAL
  if (u_histValid > 0.5 && !isWater) {
    vec4 prevClip = u_reproj * vec4(v_uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec2 prevUv = (prevClip.xy / max(1e-4, abs(prevClip.w))) * 0.5 + 0.5;
    if (prevClip.w > 0.0 && prevUv.x >= 0.002 && prevUv.x <= 0.998 && prevUv.y >= 0.002 && prevUv.y <= 0.998) {
      vec3 m1 = cur, m2 = cur * cur;
      for (int dx = -1; dx <= 1; dx++) for (int dy = -1; dy <= 1; dy++) {
        if (dx == 0 && dy == 0) continue;
        vec3 s = texture(u_scene, clamp(v_uv + vec2(float(dx), float(dy)) * u_px, 0.0, 1.0)).rgb;
        m1 += s;
        m2 += s * s;
      }
      vec3 mean = m1 / 9.0;
      vec3 stdDev = sqrt(max(vec3(0.0), m2 / 9.0 - mean * mean));
      vec3 prevCol = texture(u_prevFrame, prevUv).rgb;
      prevCol = clamp(prevCol, mean - stdDev * 1.4, mean + stdDev * 1.4);
      cur = mix(cur, prevCol, 0.58);
    }
  }
#endif

  o = vec4(clamp(cur, 0.0, 8.0), 1.0);
}
`;
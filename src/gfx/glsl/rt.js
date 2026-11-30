// Screen-Space Ray Tracing Pass (SSR + SSGI + Variance-Guided Temporal Reprojection).
// Inspired by:
//   - 0beqz/realism-effects (SSGI + variance-guided temporal reprojection)
//   - Domenicobrz/WebGL2-Screen-space-reflections (view-space projection marching + binary search)
//   - agostbiro/screen-space-reflections (depth-buffer ray marching)

export const RT_RESOLVE_FS = `#version 300 es
precision highp float;

uniform sampler2D u_scene;
uniform sampler2D u_depth;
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
vec4 traceSSR(vec2 uv, vec3 vPos, vec3 vNorm, float noise) {
  vec3 V = normalize(vPos);
  vec3 R = reflect(V, vNorm);
  float fresnel = pow(clamp(1.0 - max(0.0, dot(-V, vNorm)), 0.0, 1.0), 2.5);
  if (fresnel < 0.04 || R.z > 0.35) return vec4(0.0);

  float stepLen = max(0.18, (-vPos.z) * 0.045);
  vec3 ray = vPos + R * (stepLen * (0.4 + noise * 0.6));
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
      float diff = sceneV.z - ray.z; // positive when ray passed behind surface
      if (diff > 0.01 && diff < stepLen * 2.8) {
        // Binary search refinement (Domenicobrz / agostbiro style)
        vec3 lo = prevRay, hi = ray;
        for (int b = 0; b < 4; b++) {
          vec3 mid = 0.5 * (lo + hi);
          float md;
          vec2 muv = projectViewToUV(mid, md);
          float msD = texture(u_depth, clamp(muv, 0.001, 0.999)).r;
          vec3 msV = reconstructViewPos(clamp(muv, 0.001, 0.999), msD);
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
    stepLen *= 1.07;
  }
  if (!hit) return vec4(0.0);
  float edgeFade = smoothstep(0.0, 0.12, hitUv.x) * smoothstep(1.0, 0.88, hitUv.x) *
                   smoothstep(0.0, 0.12, hitUv.y) * smoothstep(1.0, 0.88, hitUv.y);
  return vec4(texture(u_scene, hitUv).rgb, clamp(fresnel * u_rt.z * edgeFade, 0.0, 0.72));
}
#endif

vec3 computeSSGI(vec2 uv, vec3 vPos, vec3 vNorm, vec3 baseCol, float noise) {
  vec3 up = abs(vNorm.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, vNorm));
  vec3 B = cross(vNorm, T);

  vec3 indirect = vec3(0.0);
  float occ = 0.0;
  float wsum = 0.0;
  int taps = SHADER_RT_GI;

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
    float rangeW = 1.0 - smoothstep(radius * 0.5, radius * 2.2, dist);
    if (hitV.z > sampleV.z + 0.04) occ += rangeW;
    vec3 sc = texture(u_scene, suv).rgb;
    float lum = dot(sc, vec3(0.299, 0.587, 0.114));
    indirect += sc * rangeW * (0.65 + lum * 1.2);
    wsum += rangeW;
  }

  float ao = 1.0 - clamp((occ / max(1.0, float(taps))) * 1.1, 0.0, 0.55);
  vec3 bounce = indirect / max(1.0, wsum);

  // Directional contact shadows + subtle sun shafts
  float sunShadow = 1.0;
  float godRay = 0.0;
  if (u_rtSun.w > 0.05) {
    vec2 sunVec = u_rtSun.xy - uv;
    vec2 sunDir2 = normalize(sunVec + vec2(1e-4)) * u_rtSun.z;
    int sSteps = min(14, SHADER_RT_STEPS);
    float hits = 0.0;
    float cz = -vPos.z;
    for (int s = 1; s <= 14; s++) {
      if (s > sSteps) break;
      vec2 suv = uv + sunDir2 * (0.0045 * (float(s) + noise));
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;
      float sd = texture(u_depth, suv).r;
      float sz = -reconstructViewPos(suv, sd).z;
      if (cz - sz > 0.08 && cz - sz < 4.5) hits += 1.0;
    }
    sunShadow = mix(1.0, 0.40, clamp(hits / 2.5, 0.0, 1.0) * u_rtSun.w);
    if (u_rtSun.z > 0.0) {
      vec2 grStep = sunVec * (1.0 / 10.0);
      for (int g = 1; g <= 8; g++) {
        vec2 guv = clamp(uv + grStep * (float(g) - 0.5 + noise * 0.5), 0.0, 1.0);
        if (texture(u_depth, guv).r >= 0.9999) godRay += 0.125;
      }
      godRay *= max(0.0, 1.0 - length(sunVec) * 0.85) * u_rtSun.w;
    }
  }

  return baseCol * ao * sunShadow + baseCol * bounce * u_rt.y + vec3(1.0, 0.78, 0.45) * (godRay * 0.28);
}

void main() {
  float depth = texture(u_depth, v_uv).r;
  vec3 baseCol = texture(u_scene, v_uv).rgb;
  float noise = hash12(gl_FragCoord.xy);

  if (depth >= 0.9999) {
    if (u_rtSun.z > 0.0 && u_rtSun.w > 0.05) {
      float sd = max(0.0, 1.0 - length(v_uv - u_rtSun.xy) * 1.4);
      baseCol += vec3(1.0, 0.72, 0.42) * pow(sd, 3.0) * 0.32 * u_rtSun.w;
    }
    o = vec4(baseCol, 1.0);
    return;
  }

  vec3 vPos = reconstructViewPos(v_uv, depth);
  vec3 vNorm = reconstructViewNormal(v_uv, vPos);

  vec3 cur = computeSSGI(v_uv, vPos, vNorm, baseCol, noise);

#ifdef SHADER_RT_SSR
  vec4 refl = traceSSR(v_uv, vPos, vNorm, noise);
  if (refl.a > 0.005) {
    cur = mix(cur, refl.rgb, refl.a);
  }
#endif

#ifdef SHADER_RT_TEMPORAL
  if (u_histValid > 0.5) {
    vec4 prevClip = u_reproj * vec4(v_uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec2 prevUv = (prevClip.xy / max(1e-4, abs(prevClip.w))) * 0.5 + 0.5;
    if (prevClip.w > 0.0 && prevUv.x >= 0.002 && prevUv.x <= 0.998 && prevUv.y >= 0.002 && prevUv.y <= 0.998) {
      // Variance-guided 3x3 neighborhood AABB clamping (0beqz/realism-effects style)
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
      prevCol = clamp(prevCol, mean - stdDev * 1.35, mean + stdDev * 1.35);
      cur = mix(cur, prevCol, 0.62);
    }
  }
#endif

  o = vec4(clamp(cur, 0.0, 4.0), 1.0);
}
`;

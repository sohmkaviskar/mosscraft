# Design Document: Shader Pipeline

## Overview

This design adds an optional, original shader pipeline to FableCraft. It keeps the current renderer as an untouched **Direct_Path** (used when the tier is Off) and adds a second path that renders into an offscreen **Scene_Framebuffer** and runs a short chain of full-screen passes before showing the result.

The work is organised so that almost everything that can go wrong numerically lives in small **pure modules** that `node --test` can import (tier tables, shadow-box maths, bloom sizes, tone mapping, mesher flag packing, the frame-time rule). The WebGL code is a thin layer on top that applies those numbers.

The passes use Iris/OptiFine names (`gbuffers_terrain`, `gbuffers_water`, `shadow`, `composite`, `final`, and so on) and live in a small registry. A limited shader-pack loader could later fill that registry from a pack instead of from our own sources. Building that loader is out of scope.

### Findings from the code that shape the design

| Finding | Where | Consequence |
| --- | --- | --- |
| The renderer draws straight to the canvas; there are no framebuffers. | `src/renderer.js` | The Scene_Framebuffer, Depth_Copy, shadow and bloom targets are all new. |
| The chunk vertex is 16 bytes with no normals. The last byte is `flags`: bits 0-1 animation, bit 2 no-mipmap. | `src/mesher.js` header, `vert()` | Shadows need Derivative_Normals. Sway data goes in bits 3-7. |
| The chunk vertex shader decodes flags with `mod(a_flags, 4.0)` (animation) and `a_flags >= 4.0` (no-mipmap). | `CHUNK_VS` | **`a_flags >= 4.0` breaks as soon as bits 3-7 are used**: every swaying leaf would lose mipmaps even on Off. It must become a bit test on bit 2 only (Requirement 10.7). |
| Leaves are `cube` blocks (`isLeaves`: ids 16, 55, 58). Plants are `SH.CROSS` (grass, flowers, saplings, dead bush) and wheat is `SH.CROP`. Water uses `fluid()` with `anim = 1`. | `src/blocks.js`, `src/mesher.js` | The mesher call sites for `cube`, `cross`, `crop` and `fluid` each build their `fl` value and can OR in the sway bits. |
| Light is computed in the vertex shader from `a_light` and blended through a non-linear curve, so the sky and block parts are no longer separable in the fragment shader. | `lightColor()` in `CHUNK_VS` | To shade only the sky term (Requirement 7.9) the shader tiers split the curve: the vertex shader outputs the linear sky and block terms, and the fragment shader applies the shadow factor and then the final curve. |
| Per frame order is `begin`, `drawSky`, `drawTerrain(0)`, entities, selection, particles, `drawTerrain(1)` (water and glass), `drawClouds`, hand. The menu background uses a shorter version of it. | `Game.render`, title path in `loop` | The new calls are `endScene()` (post chain) at the end of both paths, and the Depth_Copy lives inside `drawTerrain(1)`. `main.js` changes by two lines. |
| All geometry is drawn **camera-relative** (`u_offset`, `u_vp`). | `drawTerrain`, `_chunkUniforms` | The shadow matrix is built in absolute world space (needed for texel snapping) and converted to camera-relative each frame. |
| `settings.renderScale` exists and `resize()` multiplies the device pixel ratio by it. | `Renderer.resize` | The tier's scale multiplies into the Scene_Framebuffer size; the canvas stays at its own size. |
| The HUD and menus are DOM; settings live in `localStorage` as `fablecraft.settings`, merged over `DEFAULTS`. | `src/ui.js`, `Game` constructor | Requirement 16 is satisfied by construction. Two new settings keys are added. |
| `window.game` exists and `desktop/smoke.cjs` can run JavaScript in the page and capture screenshots. | `src/main.js`, `desktop/smoke.cjs` | The smoke test can drive tiers, compile variants and measure frame times. |

## Architecture

### Passes and where they come from

| Iris pass name | FableCraft draw call it wraps | Notes |
| --- | --- | --- |
| `shadow` | new: chunk meshes from the sun's point of view | Medium and High, sun above the horizon. |
| `gbuffers_sky` | `drawSky()` | Unchanged except it writes into the Scene_Framebuffer. |
| `gbuffers_terrain` | `drawTerrain(0)` | Opaque chunk geometry. Sway and shadow lookup are added here. |
| `gbuffers_entities` | `entities.render(...)`, `_drawPlayer` | Model program, unchanged. |
| `gbuffers_particles` | `drawParticles()` | Unchanged. |
| `gbuffers_water` | `drawTerrain(1)` | Waves, depth tint, reflection and foam. The Depth_Copy is taken right before it. |
| `gbuffers_clouds` | `drawClouds()` | Unchanged. |
| `gbuffers_hand` | `_drawHand()` after `beginHand()` | Still last, still after a depth clear, but inside the Scene_Framebuffer. |
| `prepare`, `deferred` | not used yet | Registered as empty slots so a pack loader has somewhere to attach. |
| `composite` | bloom chain, light shafts | Full-screen passes reading the Scene_Framebuffer. |
| `final` | the Resolve_Pass | Tone map, grade, vignette, FXAA, written to the canvas. |

### Frame flow

```mermaid
flowchart TD
  A[begin: camera, sun, fog] --> B{effective tier}
  B -- Off --> D1[Direct_Path: draw straight to canvas]
  B -- Low/Medium/High --> S{Medium or High and sun up?}
  S -- yes --> SH[shadow pass into Shadow_Map]
  S -- no --> SF
  SH --> SF[bind Scene_Framebuffer and clear]
  SF --> G1[gbuffers_sky]
  G1 --> G2[gbuffers_terrain opaque]
  G2 --> G3[gbuffers_entities, selection, particles]
  G3 --> DC{Medium or High?}
  DC -- yes --> CP[blit depth into Depth_Copy]
  DC -- no --> G4
  CP --> G4[gbuffers_water]
  G4 --> G5[gbuffers_clouds]
  G5 --> G6[clear depth, gbuffers_hand]
  G6 --> E[endScene]
  E --> BL{Medium or High?}
  BL -- yes --> BC[composite: bloom chain]
  BL -- no --> F
  BC --> SHAFT{High?}
  SHAFT -- yes --> LS[composite: light shafts]
  SHAFT -- no --> F
  LS --> F[final: tone map, grade, vignette, FXAA to canvas]
```

### Why water needs a separate Depth_Copy

The water shader needs the depth of the opaque scene behind the water. Water is drawn into the same framebuffer whose depth attachment holds that depth. Reading a texture that is also the active depth attachment is a feedback loop, which WebGL2 forbids. So the opaque pass is followed by a `blitFramebuffer` of the depth buffer into a second depth texture (the Depth_Copy), and the water shader samples that copy. The copy is taken inside `drawTerrain(1)` so `main.js` does not need to know about it.

### Module layout

Pure modules (no WebGL, no DOM, importable by `node --test`):

| File | Contents |
| --- | --- |
| `src/gfx/tiers.js` | `TIERS`, `PRESETS`, `tierDefines(tier, preset)`, `sanitizeShaderSettings`, `lowerTier`, `tierBudget`. |
| `src/gfx/shadowmath.js` | `fitShadowBox`, `snapToTexel`, `normalOffsetBias`, light-space basis helpers. |
| `src/gfx/bloommath.js` | `bloomChain(width, height, levels)`. |
| `src/gfx/grading.js` | `toneMap`, `grade`, `vignette`: JavaScript mirrors of the shader maths. |
| `src/gfx/swaybits.js` | `SWAY` constants, `packFlags(anim, nomip, sway)`, `unpackAnim`, `unpackNomip`, `unpackSway`. Also imported by `mesher.js`. |
| `src/gfx/frametime.js` | `FrameTimeMonitor`. |

GPU modules:

| File | Contents |
| --- | --- |
| `src/gfx/pipeline.js` | `ShaderPipeline`: owns the effective tier, targets, pass sequencing, fallback and context-loss handling. Created by `Renderer`. |
| `src/gfx/variants.js` | `VariantManager`: builds and caches programs from `(pass, defines)`; `compileAll()` for the smoke test. |
| `src/gfx/targets.js` | `RenderTargets`: creates and releases the Scene_Framebuffer, Depth_Copy, Shadow_Map and Bloom_Chain. |
| `src/gfx/passes.js` | The pass registry (`PASSES`), keyed by Iris name. |
| `src/gfx/glsl/*.js` | Shader sources as exported template strings (`post.js`, `bloom.js`, `shadow.js`, `shafts.js`, `water.js`). The existing chunk, model, sky and particle sources stay in `renderer.js`, with `#ifdef` sections added. |

`Renderer` gains one field (`this.pipeline`) and three small hooks: `begin()` hands the camera and sun to the pipeline, `drawTerrain(1)` asks it for the Depth_Copy, and `endScene()` runs the post chain.

### Preparation for a later pack loader (not built now)

- `PASSES` is a table from Iris pass name to `{ program, target, order }`. A loader would write into the same table.
- `ProgramRegistry.get(passName)` is the only way the pipeline asks for a program, so it never reaches for a hard-coded shader.
- `uniformProvider` is a plain object of named values (sun direction, camera position, frame time, view size, shadow matrices). Its keys are chosen so they can be aliased to the Iris names later (`sunPosition`, `cameraPosition`, `frameTimeCounter`, `viewWidth`, `shadowModelView`).

## Components and Interfaces

### Tier and preset tables (`tiers.js`)

```js
export const TIER_NAMES = ['off', 'low', 'medium', 'high'];
export const PRESET_NAMES = ['vanilla', 'cinematic'];

// Budgets are the only numbers the GPU code reads. Each cost is non-decreasing Low -> Medium -> High.
export const TIERS = {
  off:    { scale: 1.00, shadowRes: 0,    shadowDist: 0,  pcfTaps: 0, bloomMips: 0, shafts: 0,  waves: false, sway: false, waterLook: false, fxaa: false },
  low:    { scale: 0.75, shadowRes: 0,    shadowDist: 0,  pcfTaps: 0, bloomMips: 0, shafts: 0,  waves: false, sway: false, waterLook: false, fxaa: true  },
  medium: { scale: 0.85, shadowRes: 1024, shadowDist: 48, pcfTaps: 4, bloomMips: 4, shafts: 0,  waves: true,  sway: true,  waterLook: true,  fxaa: true  },
  high:   { scale: 1.00, shadowRes: 2048, shadowDist: 80, pcfTaps: 8, bloomMips: 6, shafts: 24, waves: true,  sway: true,  waterLook: true,  fxaa: true  },
};

export const PRESETS = {
  vanilla:   { exposure: 1.00, contrast: 1.05, saturation: 1.05, vignette: 0.15, bloomStrength: 0.20, bloomThreshold: 0.85, shadowStrength: 0.55, foamThreshold: 0.35, shaftIntensity: 0.00 },
  cinematic: { exposure: 1.05, contrast: 1.25, saturation: 1.15, vignette: 0.40, bloomStrength: 0.45, bloomThreshold: 0.70, shadowStrength: 0.75, foamThreshold: 0.45, shaftIntensity: 0.60 },
};

// Off returns [] (no defines at all). Others return strings such as 'SHADER_BLOOM_MIPS 4'.
export function tierDefines(tier, preset) { /* pure */ }
```

`tierDefines('off', anything)` returns an empty array, which is what keeps the Off programs identical to today's (Requirement 2.4, 3.1).

The three Weak_GPU levers are, in order of cost: the scene scale (pixels shaded), the shadow map (draw calls plus a texture), and the bloom/PCF taps (fragment work). Reasoning for Medium:
- 0.85 scale on a 2160x1620 iPad canvas shades about 2.5 million pixels instead of 3.5 million.
- A 1024 map over 48 blocks gives about 0.09 block per texel, which is finer than one 16-pixel block texel for the nearest 30 blocks, and costs about 49 chunk draws.
- Four PCF taps and four bloom mips (starting at half scene size) keep the fragment work to a handful of texture reads per pixel.

These numbers are starting values; Task 13 records real frame times so they can be adjusted in one table.

### Variant manager (`variants.js`)

```js
class VariantManager {
  constructor(gl, onNotice)
  // Returns { p, u } like Renderer._program, compiled on first use and cached by (pass, defines).
  get(passName, defines)            // defines: array from tierDefines
  compileAll()                       // [{ name, ok, log }] for every pass x tier x preset
}
```

- The source passed in starts with `#version 300 es`. The manager splits off that line and inserts `#define` lines after it (Requirement 3.3, 3.4).
- A compile or link failure throws to `ShaderPipeline`, which falls back (Requirement 15.1).
- `Renderer._program` stays as is for the Off path. `VariantManager` reuses it internally so uniform collection is identical.

### Pipeline (`pipeline.js`)

```js
class ShaderPipeline {
  constructor(renderer)
  setTier(tier, preset)       // called from applySettings; allocates or releases targets
  get effectiveTier()         // 'off' after a fallback, without touching the saved tier
  get active()                // effectiveTier !== 'off' && !lost
  beginScene(env, camState)   // shadow pass (if due), bind + clear Scene_Framebuffer
  copyDepth()                 // blit into Depth_Copy (Medium/High)
  endScene()                  // bloom, shafts, final pass
  onContextLost(); onContextRestored()
}
```

Rules:
- Targets are created in `setTier` and `resize`, never in a frame function (Requirement 13.3, 13.4).
- Switching to Off calls `targets.releaseAll()` (Requirement 2.5).
- On any failure the pipeline logs the compile log or framebuffer status to the console, sets `effectiveTier = 'off'`, calls `onNotice` once, and the **current frame is drawn through the Direct_Path** by the caller checking `active` again after `beginScene` (Requirement 15.1-15.5). The saved setting is not touched (Requirement 15.4).
- `endScene()` returns immediately when `!active`, so Off costs one boolean test per frame.

### Direct_Path stays the same for Off

- `Renderer.begin` computes everything it does today. If `pipeline.active` is false nothing else runs.
- Draw functions are unchanged; they draw into whatever framebuffer is bound, which is the canvas when the pipeline is inactive.
- Shader sources gain `#ifdef` blocks that are removed by the preprocessor when no defines are present. The only edit that runs on the Off path is the **flag decode fix**: `v_nomip = a_flags >= 4.0 ? 1.0 : 0.0` becomes `v_nomip = mod(floor(a_flags / 4.0), 2.0)`, which gives the same result for all flag values that exist today (0-7) and ignores bits 3-7 (Requirement 10.7).
- Off pixel equality is verified against a golden image (see Testing).

### Scene_Framebuffer, resize and the hand

- Colour: `RGBA8` texture. Depth: `DEPTH_COMPONENT24` texture, so it can be copied and sampled. `RGBA8` is used because it works on every WebGL2 device; HDR is approximated by keeping the scene in the 0-1 range and applying tone mapping afterwards.
- Size is `floor(canvas.width * scale)` by `floor(canvas.height * scale)`, recreated when either changes (Requirement 4.3, 4.7). `gl.viewport` is set to the target size while the scene renders and back to the canvas size for `final`.
- `beginHand()` already calls `gl.clear(DEPTH_BUFFER_BIT)`; with the Scene_Framebuffer bound it clears that depth buffer, so the hand is drawn last and before the post chain (Requirement 4.5).

### Sun shadows

#### Fitting the box (`shadowmath.js`)

```js
// All positions are absolute world coordinates. Returns what the GPU code needs.
export function fitShadowBox({ camPos, camForward, fov, aspect, near, shadowDist, sunDir, mapSize }) {
  // 1. Bounding sphere of the camera frustum slice [near, shadowDist]. A sphere does not change size
  //    when the camera turns, so the box does not "breathe" and texel snapping stays stable.
  // 2. Build a light-space basis from sunDir (up vector chosen to avoid the poles).
  // 3. texel = (2 * radius) / mapSize. Snap the sphere centre in light space to whole texels.
  // 4. Return { center, radius, texel, basis, depthRange }
}
export function snapToTexel(value, texel) { return Math.round(value / texel) * texel; }
export function normalOffsetBias(normal, texelWorld, scale = 1.5) { /* normal * texelWorld * scale */ }
```

Snapping is done in absolute coordinates because the render itself is camera-relative: if the box were snapped in camera-relative space it would always be at the origin and would shimmer as the camera moves. Each frame the absolute shadow matrix is multiplied by a translation by the camera position to get `u_shadowVP`, which maps camera-relative positions to shadow clip space.

#### Shadow pass

- Program `shadow`: the chunk vertex decoding without lighting, `gl_Position = u_shadowVP * vec4(p, 1.0)`. The fragment shader samples the block texture array and discards when alpha is below 0.5, so leaves cast cutout shadows.
- Draws every loaded chunk whose bounding box intersects the box (not the camera frustum), using the existing chunk VAOs (opaque part only).
- Slope-scale `polygonOffset` plus the normal offset in the lookup control acne. Back-face culling is left off because plants are single-sided crossed quads.
- Skipped entirely when the sun is below the horizon (Requirement 7.11). `shadowFade = smoothstep(0.0, 0.15, sunDir.y)` fades the shadow term in at dawn and out at dusk so it does not pop.
- Entities are not drawn into the Shadow_Map in this version. The requirements describe terrain; entity shadows are listed as a possible later addition because they would add one draw per mob per frame to the Medium budget.

#### Lookup and sky-only shading

Because the vertex has no normals, the fragment shader computes `n = normalize(cross(dFdx(v_pos), dFdy(v_pos)))`, flips it to face the camera, then samples at `v_pos + n * normalOffset`. A lookup outside the box returns fully lit (Requirement 7.10).

To shade only the sky light, the shader tiers split the existing curve:

```glsl
// vertex shader, only when SHADER_SHADOWS is defined
v_skyTerm = vec3(f2 * k, f2 * k, f2);          // linear sky contribution, as in lightColor()
v_blkTerm = vec3(f3, /* ... same expression ... */);   // linear block contribution
// fragment shader
vec3 c = v_skyTerm * mix(1.0, shadow, u_shadowStrength * u_shadowFade) + v_blkTerm;
c = finishLight(c);                             // the clamp and gamma part of lightColor()
```

Torch and lava light (`v_blkTerm`) is therefore untouched by shadows (Requirement 7.9). When `SHADER_SHADOWS` is not defined the original `lightColor()` runs unchanged.

### Post chain

- **Bloom** (Medium and High): a bright-pass from the Scene_Framebuffer colour into level 0 (at most half the scene size), then a down-sampling chain with a 13-tap-style small filter and an up-sampling chain with a tent filter, added before tone mapping. Sizes come from `bloomChain(w, h, levels)`: each level is `max(1, floor(prev / 2))` (Requirement 6.4, 6.5).
- **Light shafts** (High, sun up): a radial blur of the bright sky towards the sun's screen position, `shafts` samples, masked by the scene depth so terrain blocks the rays, scaled by how close the view direction is to the sun (Requirement 8.3).
- **Final**: `colour = scene + bloom * bloomStrength`, tone map, grade (exposure, contrast, saturation), vignette, gamma from the existing brightness setting, then FXAA on the result. FXAA runs inside the same shader on the tone-mapped colour using the neighbouring samples of the Scene_Framebuffer so no extra target is needed.

`grading.js` mirrors the tone mapper and grade in JavaScript:

```js
export function toneMap(x, preset) { // x >= 0, returns 0..1
  const e = x * preset.exposure;
  return e / (1 + e);                // simple Reinhard-style curve: f(0)=0, monotonic, < 1
}
```

The GLSL uses the identical expression; a test pins the JavaScript version, and the smoke screenshots catch any drift in the GLSL.

### Water waves, sway and the water look

#### Flag layout (`swaybits.js`)

| Bits | Meaning | Values |
| --- | --- | --- |
| 0-1 | animation (existing) | 0 none, 1 water, 2 lava, 3 fire |
| 2 | no-mipmap (existing) | 0 or 1 |
| 3-4 | sway type | 0 none, 1 water surface, 2 leaf, 3 plant |
| 5 | free end | 1 on the upper vertices of a plant, so the base stays fixed |
| 6-7 | reserved | 0 |

`packFlags(anim, nomip, swayType, freeEnd)` returns a byte, and `unpackAnim`, `unpackNomip`, `unpackSway` do the inverse. `mesher.js` imports the pack function; the vertex size stays 16 bytes and the worker bundle is unchanged apart from this import.

#### Mesher changes

- **Leaves** (`cube()` when `isLeaves(id)`): every vertex gets type 2.
- **Plants** (`cross()` and `crop()`): all vertices get type 3; the upper vertices of each quad also get bit 5. A unit test asserts the lower vertices never have bit 5.
- **Water** (`fluid()`, water only, not lava): vertices that lie on the water surface (the top face, and the top edge of side faces) get type 1. Vertices of the same block that are below the surface stay at 0, so a displaced surface never separates from the side faces.
- Every other block keeps the sway field at zero (Requirement 10.9).

#### Shader side

All three displacements are a pure function of **world position and time**, so two chunks that share an edge compute the same value for the same point (Requirement 9.5). Amplitudes are clamped by constants: water 0.1 blocks, leaves and plants 0.08 blocks. Plants multiply the displacement by the free-end bit so only the upper vertices move. The code is compiled in only when `SHADER_WAVES` or `SHADER_SWAY` is defined, so Off and Low are unaffected.

#### Water look

- The Depth_Copy is sampled at the fragment's screen position and converted to a view-space distance.
- `depthDiff = sceneDepth - waterDepth` drives a colour tint (deeper is darker and more opaque).
- A sky reflection blends the zenith/horizon colours already in the renderer using a Fresnel factor `pow(1 - dot(n, v), 5)`.
- Foam adds white where `depthDiff` is below `foamThreshold` (from the preset).
- If the Depth_Copy cannot be created, the water program is compiled without the look define and a notice is shown once (Requirement 11.6).

### Settings and UI

- `DEFAULTS` gains `shaderTier: 'off'` and `shaderPreset: 'vanilla'`. `sanitizeShaderSettings` is applied after merging stored values so an unknown value falls back to the default (Requirement 1.6-1.8).
- The default tier is Off for every device, which also satisfies the touch-primary rule (Requirement 13.5).
- `showOptions` gets two buttons next to the existing Clouds toggle, following the same pattern: `Shaders: Off|Low|Medium|High` and `Shader Look: Vanilla Plus|Cinematic`. A click calls `g.applySettings()` and `g.saveSettings()`; `applySettings` calls `renderer.pipeline.setTier(...)`, so the change appears on the next frame without a reload (Requirement 1.4).
- Changing the preset only updates uniforms, never recompiles (Requirement 12.4).

### Automatic fallback offer (`frametime.js`)

```js
class FrameTimeMonitor {
  constructor({ window = 120, limitMs = 33 })
  reset()                                   // on every tier change
  push(ms, { hidden, loading })             // ignored when hidden or loading
  offer(tier)                               // returns the lower tier to offer, or null
}
```

- A ring buffer of the last 120 valid frames; no offer until it is full; average strictly above 33 ms triggers an offer; Low offers Off; Off never offers.
- `Game.loop` pushes the real frame delta (not the clamped one) after `render()`. Hidden and loading frames are flagged by the caller.
- The offer is shown once per tier as a small DOM banner with *Switch to Low* and *Keep* buttons. Accepting sets the setting and saves it; declining remembers the answer for the session.

### Errors, context loss and notices

- `onNotice(message)` is wired in `Game`: in a world it posts to chat, otherwise it is held and posted when the player enters a world. Each distinct cause shows once.
- `canvas` listeners for `webglcontextlost` (calls `preventDefault`, sets `lost = true`) and `webglcontextrestored` (recreates the pipeline resources for the effective tier). While lost, `pipeline.active` is false and no pipeline draw calls are issued.
- **Known limit, outside this feature:** the existing renderer does not rebuild its own textures, buffers and chunk meshes after a context loss. After a restore the pipeline is rebuilt as required, and the notice tells the player to reopen the world if the picture looks wrong. Making the whole renderer survive a context loss is a separate piece of work.

## Data Models

```js
// Saved with the existing settings object
{ shaderTier: 'off' | 'low' | 'medium' | 'high', shaderPreset: 'vanilla' | 'cinematic' }

// What the pure fitting function returns
{ center: [x, y, z], radius: number, texel: number, basis: { right, up, forward }, depthRange: [near, far] }

// Compile report used by the smoke test
{ name: 'gbuffers_terrain|medium|vanilla', ok: boolean, log: string }
```

## Testing Strategy

### Unit tests (`node --test`, no GPU)

| Area | What is checked |
| --- | --- |
| `tiers.js` | Defines for all 4 tiers x 2 presets; Off returns no defines; budgets are non-decreasing Low to High; unknown saved values fall back; preset parameter names match. |
| `shadowmath.js` | The box encloses the frustum slice; snapping returns whole multiples of the texel; the box size does not change when the camera rotates; bias scales with texel size and points along the normal. |
| `bloommath.js` | Each level is half of the previous, rounded down, minimum 1; the first level is at most half the scene. |
| `grading.js` | `toneMap(0) = 0`; output within 0..1 for finite non-negative input; non-decreasing in the input. |
| `swaybits.js` and `mesher.js` | Leaves get type 2; plants get type 3 with the free-end bit only on the upper vertices; water type 1 only at the surface; other blocks stay 0; bits 0-2 are unchanged for every existing block; the vertex stays 16 bytes. |
| `frametime.js` | No offer before 120 samples; offer when the average is above 33 ms; none at or below 33 ms; reset on a tier change; hidden and loading frames ignored; Low offers Off; Off offers nothing. |

### Smoke test (extends `desktop/smoke.cjs`)

1. **Compile everything:** call `game.renderer.pipeline.compileAll()` and fail with the variant name on any error.
2. **Per tier and preset:** set the setting through `game.settings` and `game.applySettings()`, wait a few frames, capture a screenshot. Fail if a screenshot is a single colour (checked in the main process from the captured bitmap).
3. **Frame times:** record the average frame time over 120 frames for each tier.
4. **Off equality:** a deterministic frame is rendered (a fixed menu-camera time injected by the smoke test) and compared byte for byte with a golden image captured **before the first renderer change**. The golden image is generated locally and kept out of version control, because GPU output can differ between machines.
5. The existing desktop-shell checks stay.

## Correctness Properties

1. **Tone mapper zero:** for every preset, `toneMap(0) = 0` on every channel. (Req 5.5)
2. **Tone mapper range:** for every preset and finite `x >= 0`, `0 <= toneMap(x) <= 1`. (Req 5.6)
3. **Tone mapper monotonic:** for a fixed preset and `a <= b`, `toneMap(a) <= toneMap(b)`. (Req 5.7)
4. **Texel snapping:** for any centre and texel size, `snapToTexel(v, t) / t` is an integer, and the result is within `t / 2` of `v`. (Req 7.6)
5. **Box encloses the slice:** for any camera pose, every corner of the frustum slice lies inside the fitted box. (Req 7.5)
6. **Box is rotation-stable:** rotating the camera in place does not change `radius` or `texel`. (Req 7.6)
7. **Bias:** `normalOffsetBias` scales linearly with texel size and is parallel to the normal. (Req 7.8)
8. **Bloom chain:** for any scene size, each level equals `max(1, floor(previous / 2))` and level 0 is at most half the scene. (Req 6.4, 6.5)
9. **Budgets monotonic:** `scale`, `shadowRes`, `shadowDist`, `pcfTaps`, `bloomMips` and `shafts` never decrease from Low to Medium to High. (Req 13.2)
10. **Off has no defines:** `tierDefines('off', p)` is empty for every preset. (Req 2.4, 3.1)
11. **Flag packing keeps the old bits:** for every `anim` in 0..3, `nomip` in 0..1 and sway fields, `unpackAnim(pack(...)) = anim` and `unpackNomip(pack(...)) = nomip`. (Req 10.2, 10.7)
12. **Plant base is fixed:** for every emitted plant quad, vertices without the free-end bit are the lowest vertices. (Req 10.5)
13. **Frame-time rule:** an offer is made if and only if at least 120 samples exist and their mean is strictly greater than 33 ms. (Req 14.2, 14.5)
14. **Preset ordering:** Cinematic `bloomStrength`, `vignette` and `contrast` are each greater than Vanilla Plus. (Req 12.3)

## Error Handling Summary

| Situation | Response |
| --- | --- |
| A shader variant fails to compile or link | Log the compile log; effective tier becomes Off; one notice; the current frame is drawn with the Direct_Path. |
| Scene_Framebuffer incomplete | Same as above. |
| Shadow_Map framebuffer incomplete | Disable shadows only; keep the other effects; one notice. |
| Bloom targets cannot be created | Disable bloom only; one notice. |
| Depth_Copy cannot be created | Water without depth tint and foam; one notice. |
| WebGL context lost | No pipeline draws until restored; on restore the pipeline is rebuilt. |
| Unknown saved setting | Use the default for that setting. |

## Decisions and Open Items

- **Default tier is Off everywhere** (Requirement 1.6). Players opt in; the touch rule in Requirement 13.5 is satisfied by the same default.
- **The fallback offer asks first** instead of switching silently, so the player stays in control.
- **Entity shadows are not part of this version.** They can be added later at a cost of one extra draw per mob.
- **Tier numbers are starting values.** They live in one table and Task 13 records real frame times for adjustment.
- **Whole-renderer context-loss recovery is out of scope** (see Errors, context loss and notices).

# Implementation Plan: Shader Pipeline

Each task builds on the one before it and ends in something you can run or look at. Tests are plain `node --test` files in `test/`; GPU behaviour is checked with the Electron smoke test.

## Tasks

- [x] 1. Capture the Off baseline and add the pure foundations
  - Before touching the renderer, add a smoke-test option that renders one deterministic frame (the title panorama at a fixed time) and saves it as a golden PNG outside version control (add the folder to `.gitignore`). Capture it now so later tasks can prove Off is unchanged.
  - Create `src/gfx/tiers.js` with `TIERS`, `PRESETS`, `tierDefines`, `sanitizeShaderSettings`, `lowerTier` and the budget table from the design.
  - Create `src/gfx/swaybits.js` (flag constants, `packFlags`, `unpackAnim`, `unpackNomip`, `unpackSway`).
  - Create `src/gfx/frametime.js` (`FrameTimeMonitor`).
  - Write `test/tiers.test.mjs`, `test/swaybits.test.mjs` and `test/frametime.test.mjs`, including: Off has no defines, budgets never decrease from Low to High, Cinematic is stronger than Vanilla Plus on bloom, vignette and contrast, old flag bits survive packing, and the 120-sample and 33 ms rule.
  - _Requirements: 1.8, 2.4, 3.1, 12.1, 12.2, 12.3, 13.2, 14.2, 14.4, 14.5, 14.6, 14.7, 14.8, 17.1, 17.2, 17.8_

- [x] 2. Add the Shaders and Shader Look settings
  - Add `shaderTier: 'off'` and `shaderPreset: 'vanilla'` to `DEFAULTS` in `src/main.js` and run `sanitizeShaderSettings` after the stored settings are merged.
  - Add the two cycle buttons to `showOptions` in `src/ui.js`, following the Clouds button pattern, and save through `saveSettings()`.
  - Call a no-op `renderer.pipeline`-style hook from `applySettings()` so the plumbing exists before the pipeline does.
  - Extend `test/tiers.test.mjs` for unknown saved values falling back to the defaults.
  - Check by hand: the options screen shows both buttons, the values persist after a restart, and the game looks exactly the same.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 13.5_

- [x] 3. Variant manager and shader sources with `#ifdef` sections
  - Create `src/gfx/variants.js` (`VariantManager`: insert defines after `#version 300 es`, compile on first use, cache, `compileAll()` returning `{ name, ok, log }`).
  - Create `src/gfx/passes.js` with the Iris-named pass registry and an empty-slot entry for `prepare` and `deferred`.
  - In `src/renderer.js`, change the chunk vertex shader flag decode from `a_flags >= 4.0` to a test of bit 2 only (`mod(floor(a_flags / 4.0), 2.0)`) so future sway bits cannot disable mipmaps. Leave every other line of the existing shaders unchanged.
  - Expose `compileAll()` on the renderer and call it from the smoke test; fail with the variant name on any error.
  - Re-run the golden comparison from Task 1 and confirm the Off frame is byte-identical.
  - _Requirements: 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 10.7, 15.1, 18.1, 18.4_

- [x] 4. Offscreen scene pipeline and resolve pass
  - Create `src/gfx/targets.js` (Scene_Framebuffer with an RGBA8 colour texture and a depth texture, resize, release) and `src/gfx/pipeline.js` (`ShaderPipeline`: `setTier`, `beginScene`, `endScene`, effective tier, fallback, `onNotice`).
  - Hook `Renderer.begin()`, and add `r.endScene()` at the end of both render paths in `src/main.js` (in-world and title panorama). Everything else in `Game.render` stays as it is.
  - Write the `final` pass as a plain copy for now (no effects yet) at the tier's render scale, and scale the viewport correctly.
  - Add the canvas `webglcontextlost` and `webglcontextrestored` handlers for the pipeline resources.
  - Fall back to the Direct_Path with one notice on a compile failure or an incomplete framebuffer, drawing the current frame normally. Wire `onNotice` to chat (held until the player is in a world).
  - Release all targets when the tier returns to Off.
  - Check: Low looks like Off apart from the scale; the Off golden frame is still identical; forcing a failure (a temporary bad define) shows the notice once and keeps the picture.
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 13.3, 13.4, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 16.1, 16.2, 16.3_

- [x] 5. Tone mapping, colour grading, vignette and FXAA
  - Create `src/gfx/grading.js` with `toneMap`, `grade` and `vignette`, and `test/grading.test.mjs` for zero maps to zero, output in 0..1, and monotonic input.
  - Create `src/gfx/glsl/post.js` with the final shader using the same expressions, the preset uniforms, the existing gamma/brightness setting, and FXAA on the tone-mapped result.
  - Preset changes only update uniforms; switching preset must not compile anything.
  - Check: Low, Medium and High show smoother edges and the preset switch changes the mood without a hitch.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 12.4, 12.5, 17.6_

- [x] 6. Bloom
  - Create `src/gfx/bloommath.js` and `test/bloommath.test.mjs` (each level half the previous, minimum 1, first level at most half the scene).
  - Create `src/gfx/glsl/bloom.js` (bright pass, down-sample and up-sample) and add the Bloom_Chain targets to `targets.js`, sized by the tier's mip count.
  - Add the bloom result to the final pass before tone mapping with the preset's strength and threshold.
  - If the chain cannot be created, disable bloom only and show one notice.
  - Check: torches, lava and the sun glow on Medium and High; Low has no bloom.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 17.5_

- [ ] 7. Sun shadows
  - Create `src/gfx/shadowmath.js` and `test/shadowmath.test.mjs`: box encloses the frustum slice, texel snapping returns whole multiples, the box does not change size when the camera turns, the bias scales with texel size and follows the normal.
  - Add the Shadow_Map target, the `shadow` program (chunk vertex decode, alpha-tested fragment for leaves), and the shadow pass over the chunks inside the box, run once per frame when the sun is up on Medium and High.
  - In the chunk shaders, add the `SHADER_SHADOWS` path: split the light curve into a sky term and a block term, compute the derivative normal, look up the map with PCF and the normal offset, and apply the shadow to the sky term only. Treat positions outside the box as lit and fade the effect near the horizon.
  - Disable only shadows if the Shadow_Map framebuffer is incomplete.
  - Check at noon and at sunset: trees and cliffs cast steady soft shadows, torch light is unaffected, nothing shimmers as you walk.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 17.3, 17.4_

- [ ] 8. Light shafts
  - Create `src/gfx/glsl/shafts.js`: radial blur towards the sun's screen position, masked by the scene depth, with the tier's sample count and the preset's intensity, fading out as the view turns away from the sun.
  - Run it as a composite pass on High only, while the sun is up.
  - Check: at sunrise and sunset on High with the Cinematic look, rays are visible through trees; Low and Medium show none.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

- [ ] 9. Mesher sway bits
  - Make `src/mesher.js` import `packFlags` and set the sway type at the existing call sites: leaves in `cube()`, plants in `cross()` and `crop()` (with the free-end bit on the upper vertices only), and the water surface vertices in `fluid()` (water only, not lava).
  - Add `test/mesher-sway.test.mjs`: leaves get type 2; plants get type 3 and only upper vertices have the free-end bit; water type 1 appears only at the surface; other blocks stay at 0; bits 0-2 are unchanged for every block; the vertex is still 16 bytes.
  - Run the golden comparison again: Off must still be identical because the decode now ignores bits 3-7.
  - _Requirements: 9.3, 10.1, 10.2, 10.3, 10.4, 10.5, 10.7, 10.9, 17.7_

- [ ] 10. Water waves and plant and leaf sway in the shaders
  - Add the `SHADER_WAVES` and `SHADER_SWAY` code to the chunk vertex shader: a time- and world-position-based displacement for the three sway types, capped at 0.1 blocks for water and 0.08 for leaves and plants, with the free-end bit scaling plant movement.
  - Enable them from the tier table on Medium and High only.
  - Check: trees and grass sway, plant roots stay put, water ripples without gaps between the surface and the side faces, and no cracks appear between neighbouring chunks.
  - _Requirements: 9.1, 9.2, 9.4, 9.5, 10.6, 10.8_

- [ ] 11. Water look
  - Add the Depth_Copy target and take it with `blitFramebuffer` at the start of `drawTerrain(1)` on Medium and High.
  - Create `src/gfx/glsl/water.js`: depth tint, sky reflection with a Fresnel factor, and shoreline foam using the preset's threshold. Keep the existing water shader on Off and Low.
  - If the Depth_Copy cannot be created, draw water without tint and foam and show one notice.
  - Check: shallow water is clearer than deep water, the sky reflects at shallow angles, foam appears at shorelines, and underwater fog still looks as it does today.
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

- [ ] 12. Automatic fallback offer
  - Feed `FrameTimeMonitor` from `Game.loop` with the real frame delta, flagging hidden-tab and world-loading frames, and reset it on every tier change.
  - Add the small DOM offer banner (Switch / Keep), shown once per tier. Accepting changes and saves the setting; declining is remembered for the session.
  - Check by temporarily lowering the threshold: the offer appears once after 120 slow frames and not again.
  - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8_

- [ ] 13. Smoke test: screenshots, frame times and tuning
  - Extend `desktop/smoke.cjs`: for each tier and preset, apply it, wait, capture a screenshot, and fail if the image is a single colour; record the average frame time over 120 frames per tier; run the Off golden comparison; keep the existing desktop-shell checks; exit non-zero on any failure.
  - Look at the screenshots and the frame-time table, then adjust the numbers in `TIERS` if needed (one table, no other code changes).
  - _Requirements: 13.1, 13.2, 16.3, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_

- [ ] 14. Final checks and documentation
  - Run the full `npm test` and the full smoke test; confirm there are no console errors on any tier.
  - Confirm `node tools/build-single.mjs` still produces a working `dist/fablecraft.html`, `npm run build:web` still works, and `npm run dist:win` still builds.
  - Add a short "Shaders" section to the README: the tiers, the two looks, the fallback behaviour, and that Minecraft shader packs are not loaded (the pass names are laid out so a limited loader could be added later).
  - _Requirements: 3.7, 3.8, 3.9, 17.9_

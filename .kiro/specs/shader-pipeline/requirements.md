# Requirements Document

## Introduction

This feature adds original, optional shaders to FableCraft, a zero-dependency browser voxel sandbox written in plain JavaScript ES modules, rendered with WebGL2 and packaged for desktop with Electron. The shaders are authored in-house as inline GLSL ES 3.00 strings. The renderer is reorganised around an Iris/OptiFine-style pass structure (gbuffers terrain, water, entities, hand, sky, clouds and particles; shadow; prepare, deferred and composite; final) so that a limited Minecraft shader pack loader can be added later. Loading real Minecraft shader packs is out of scope, and the Android and iOS ports remain on hold.

A Shader_Tier setting (Off, Low, Medium, High) controls how much work the renderer performs. A separate Shader_Preset setting (Vanilla_Plus or Cinematic) controls the look and is independent of the tier. Effects are delivered in priority order, with lighting first: shader setting and variant manager, offscreen scene framebuffer and resolve pass, tone mapping, colour grading, vignette and FXAA, bloom, sun shadow map with PCF, light shafts on High, water waves, leaf and plant sway, water look, presets, automatic tier fallback, and verification. Medium must hold 30 fps on a weaker GPU, and the design must be tablet-safe from the start.

The current renderer lives in `src/renderer.js` and draws directly to the canvas. The chunk vertex is 16 bytes with no normals, and the flags byte currently uses bits 0-1 for animation and bit 2 for the no-mipmap marker. The HUD and menus are DOM elements outside the canvas.

## Glossary

- **FableCraft**: The voxel sandbox application, running in a browser or inside Electron.
- **Renderer**: The module in `src/renderer.js` that owns the WebGL2 context and draws the world.
- **Shader_Pipeline**: The set of Renderer passes and shader programs introduced by this feature.
- **Shader_Tier**: The user setting with the values Off, Low, Medium and High that selects which effects the Shader_Pipeline runs.
- **Shader_Preset**: The user setting with the values Vanilla_Plus and Cinematic that selects the look. The Shader_Preset is independent of the Shader_Tier.
- **Vanilla_Plus**: The Shader_Preset that keeps the original game palette with mild contrast, bloom and shadow strength.
- **Cinematic**: The Shader_Preset with stronger contrast, warmer sun colour, a stronger vignette and stronger bloom.
- **Direct_Path**: The existing draw path that renders straight to the default framebuffer with no offscreen render target and no post-processing.
- **Scene_Framebuffer**: The offscreen framebuffer with an RGBA8 colour texture and a depth texture that receives the scene when the Shader_Tier is not Off.
- **Resolve_Pass**: The full-screen pass that reads the Scene_Framebuffer and writes the final image to the default framebuffer.
- **Variant_Manager**: The component that maps a Shader_Tier, Shader_Preset and pass to a shader program, compiles it once and caches it.
- **Shader_Variant**: One compiled shader program produced from a pass source and a set of preprocessor defines.
- **Tier_Defines**: The set of preprocessor defines and numeric budgets that the Variant_Manager derives from a Shader_Tier.
- **Post_Chain**: The ordered full-screen passes after scene rendering: bloom, tone mapping, colour grading, vignette and FXAA.
- **Tone_Mapper**: The pass that maps linear HDR-range colour to display range.
- **Shadow_Map**: The depth texture rendered from the sun's point of view.
- **Shadow_Box**: The orthographic box, fitted around the camera view, that the Shadow_Map covers.
- **PCF**: Percentage-closer filtering, which averages several Shadow_Map comparisons.
- **Texel_Snapping**: Rounding the Shadow_Box origin to whole Shadow_Map texel increments so shadow edges do not shimmer when the camera moves.
- **Normal_Offset_Bias**: A shadow-lookup bias that moves the sample position along the surface normal.
- **Derivative_Normal**: A surface normal computed in the fragment shader from screen-space derivatives of the world position, used because the vertex has no normals.
- **Bloom_Chain**: The sequence of progressively smaller render targets used to blur bright areas.
- **Light_Shafts**: The screen-space radial sun shafts effect, available on High only.
- **Mesher**: The module in `src/mesher.js` that builds packed chunk vertex buffers.
- **Flags_Byte**: The last byte of the 16-byte chunk vertex.
- **Sway_Bits**: Bits 3-7 of the Flags_Byte, which carry the water-wave and leaf/plant-sway markers added by this feature.
- **Depth_Copy**: A copy of the Scene_Framebuffer depth texture, taken after the opaque pass, that the water shader samples.
- **Frame_Time_Monitor**: The component that measures per-frame time and applies the automatic tier fallback rule.
- **Fallback_Notice**: A single message shown to the player that the Renderer has switched to the Direct_Path or to a lower Shader_Tier.
- **HUD**: The DOM-based heads-up display and menus drawn above the canvas.
- **Hand_Pass**: The first-person hand and held-item draw, executed last after the depth buffer is cleared.
- **Smoke_Test**: The Electron-based script `desktop/smoke.cjs`.
- **Unit_Test_Suite**: The tests under `test/` run with `node --test`.
- **Weak_GPU**: An integrated or tablet-class GPU, used as the reference for the Medium frame-rate budget.

## Requirements

### Requirement 1: Shader tier and preset settings

**User Story:** As a player, I want to choose a shader tier and a look separately, so that I can balance performance and appearance on my device.

#### Acceptance Criteria

1. THE FableCraft SHALL provide a Shader_Tier setting with the values Off, Low, Medium and High.
2. THE FableCraft SHALL provide a Shader_Preset setting with the values Vanilla_Plus and Cinematic.
3. THE FableCraft SHALL apply the Shader_Preset independently of the Shader_Tier, so that every combination of the two settings is valid.
4. WHEN a player changes the Shader_Tier or the Shader_Preset, THE FableCraft SHALL apply the new value on the next rendered frame without reloading the page.
5. WHEN a player changes the Shader_Tier or the Shader_Preset, THE FableCraft SHALL save the value with the existing player settings.
6. WHEN FableCraft starts and no saved Shader_Tier exists, THE FableCraft SHALL set the Shader_Tier to Off.
7. WHEN FableCraft starts and no saved Shader_Preset exists, THE FableCraft SHALL set the Shader_Preset to Vanilla_Plus.
8. IF a saved Shader_Tier or Shader_Preset value is not one of the defined values, THEN THE FableCraft SHALL use the default value for that setting.
9. THE FableCraft SHALL expose the Shader_Tier and the Shader_Preset in the existing settings menu.

### Requirement 2: Off tier matches current behaviour

**User Story:** As a player on a low-end device, I want the Off tier to behave and perform exactly like the game does today, so that enabling the feature in the code base costs me nothing.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Off, THE Renderer SHALL render through the Direct_Path.
2. WHILE the Shader_Tier is Off, THE Renderer SHALL create no Scene_Framebuffer, no Shadow_Map and no Bloom_Chain render targets.
3. WHILE the Shader_Tier is Off, THE Renderer SHALL issue the same sequence of draw calls per frame as the Renderer issues before this feature.
4. WHILE the Shader_Tier is Off, THE Renderer SHALL use the existing shader programs without Shader_Pipeline preprocessor defines.
5. WHEN the Shader_Tier changes to Off, THE Renderer SHALL release the Scene_Framebuffer, Shadow_Map, Depth_Copy and Bloom_Chain GPU resources.
6. WHEN the Shader_Tier is Off, THE Renderer SHALL produce an image whose pixels equal the pixels produced before this feature for the same world state and camera.

### Requirement 3: Shader variant manager

**User Story:** As a developer, I want one place that maps settings to compiled shader programs, so that each tier gets exactly the code it needs.

#### Acceptance Criteria

1. THE Variant_Manager SHALL derive the Tier_Defines for each Shader_Tier from a pure function that takes the Shader_Tier and Shader_Preset as inputs and returns the defines.
2. THE Variant_Manager SHALL compile each Shader_Variant on first use and reuse the compiled program on later frames.
3. THE Variant_Manager SHALL author every shader source as an inline GLSL ES 3.00 string whose first line is `#version 300 es`.
4. THE Variant_Manager SHALL insert the Tier_Defines after the `#version` line of each shader source.
5. THE Shader_Pipeline SHALL name its passes gbuffers_terrain, gbuffers_water, gbuffers_entities, gbuffers_hand, gbuffers_sky, gbuffers_clouds, gbuffers_particles, shadow, prepare, deferred, composite and final.
6. WHEN the Shader_Tier changes, THE Variant_Manager SHALL select the Shader_Variant set for the new Shader_Tier without recompiling variants that are already cached.
7. THE Shader_Pipeline SHALL add no runtime dependency to `package.json`.
8. THE Shader_Pipeline SHALL keep the single-file build produced by `tools/build-single.mjs` working.
9. THE Shader_Pipeline SHALL keep the Electron build produced by `npm run dist:win` working.

### Requirement 4: Offscreen scene framebuffer and resolve pass

**User Story:** As a player, I want the scene rendered offscreen and resolved to the screen, so that post-processing effects can be applied to the whole scene.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Low, Medium or High, THE Renderer SHALL render the scene into a Scene_Framebuffer that has an RGBA8 colour texture and a depth texture.
2. WHILE the Shader_Tier is Low, Medium or High, THE Resolve_Pass SHALL write the final image to the default framebuffer once per frame.
3. WHEN the canvas size changes, THE Renderer SHALL resize the Scene_Framebuffer and every dependent render target before the next frame is drawn.
4. WHILE the Shader_Tier is Low, Medium or High, THE Renderer SHALL render the sky, terrain, water, entities, particles, clouds and the Hand_Pass into the Scene_Framebuffer.
5. WHILE the Shader_Tier is Low, Medium or High, THE Renderer SHALL draw the Hand_Pass last, after clearing the depth buffer of the Scene_Framebuffer, and before the Post_Chain runs.
6. THE Renderer SHALL leave the HUD untouched by the Post_Chain, because the HUD is DOM and is drawn outside the canvas.
7. THE Renderer SHALL set the render-target scale for each Shader_Tier through the Tier_Defines.
8. IF the Scene_Framebuffer is not framebuffer-complete after creation, THEN THE Renderer SHALL fall back to the Direct_Path and show the Fallback_Notice once.

### Requirement 5: Tone mapping, colour grading, vignette and FXAA

**User Story:** As a player, I want better contrast and smoother edges, so that the game looks polished without losing its voxel character.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Low, Medium or High, THE Tone_Mapper SHALL map scene colour from linear values to display range using a tone-mapping curve defined by the active Shader_Preset.
2. WHILE the Shader_Tier is Low, Medium or High, THE Resolve_Pass SHALL apply colour grading parameters (exposure, contrast and saturation) from the active Shader_Preset.
3. WHILE the Shader_Tier is Low, Medium or High, THE Resolve_Pass SHALL apply a vignette whose strength comes from the active Shader_Preset.
4. WHILE the Shader_Tier is Low, Medium or High, THE Resolve_Pass SHALL apply FXAA to the tone-mapped image.
5. WHEN the Tone_Mapper receives an input of zero for every colour channel, THE Tone_Mapper SHALL output zero for every colour channel.
6. THE Tone_Mapper SHALL output channel values in the range 0.0 to 1.0 inclusive for every finite non-negative input.
7. THE Tone_Mapper SHALL produce output values that are non-decreasing as the input value of a channel increases, for a fixed preset.
8. WHEN the existing gamma setting changes, THE Resolve_Pass SHALL apply the change to the final image.

### Requirement 6: Bloom

**User Story:** As a player, I want bright areas such as the sun, lava and torches to glow softly, so that scenes feel atmospheric.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Medium or High, THE Renderer SHALL render a Bloom_Chain from the Scene_Framebuffer colour and add the result to the image before tone mapping.
2. WHILE the Shader_Tier is Low, THE Renderer SHALL render no Bloom_Chain.
3. THE Renderer SHALL set the Bloom_Chain mip count for each Shader_Tier through the Tier_Defines, with the Medium count not greater than the High count.
4. THE Renderer SHALL size each Bloom_Chain level at half the width and half the height of the previous level, rounded down and clamped to a minimum of 1 pixel on each axis.
5. THE Renderer SHALL start the Bloom_Chain at a size not larger than half the Scene_Framebuffer width and half the Scene_Framebuffer height.
6. THE Renderer SHALL take the bloom strength and threshold from the active Shader_Preset.
7. IF the Bloom_Chain render targets cannot be created, THEN THE Renderer SHALL disable bloom, continue with the remaining effects and show the Fallback_Notice once.

### Requirement 7: Sun shadow map

**User Story:** As a player, I want the sun to cast soft shadows from terrain, trees and entities, so that lighting gives the world depth.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Medium or High, THE Renderer SHALL render a Shadow_Map from the sun's direction each frame the sun is above the horizon.
2. WHILE the Shader_Tier is Low, THE Renderer SHALL render no Shadow_Map.
3. THE Renderer SHALL set the Shadow_Map resolution for each Shader_Tier through the Tier_Defines, with the Medium resolution not greater than the High resolution.
4. THE Renderer SHALL set the number of PCF taps for each Shader_Tier through the Tier_Defines, with the Medium count not greater than the High count.
5. THE Renderer SHALL fit the Shadow_Box around the camera view frustum out to a shadow distance defined for each Shader_Tier.
6. WHEN the camera moves, THE Renderer SHALL apply Texel_Snapping so that the Shadow_Box origin moves only in whole Shadow_Map texel increments.
7. THE Renderer SHALL compute the surface normal in the fragment shader as a Derivative_Normal, because the chunk vertex carries no normals.
8. THE Renderer SHALL apply a Normal_Offset_Bias to each shadow lookup, scaled by the Shadow_Map texel size in world units.
9. THE Renderer SHALL use shadows only to reduce the sky light contribution, so that block light from torches and lava is unchanged by shadows.
10. WHEN a shadow lookup falls outside the Shadow_Box, THE Renderer SHALL treat the position as fully lit.
11. WHILE the sun is below the horizon, THE Renderer SHALL skip the Shadow_Map pass and treat every position as fully lit by the shadow term.
12. IF the Shadow_Map framebuffer is not framebuffer-complete after creation, THEN THE Renderer SHALL disable shadows, continue with the remaining effects and show the Fallback_Notice once.

### Requirement 8: Light shafts

**User Story:** As a player on a capable device, I want visible sun shafts, so that sunrise and sunset scenes look dramatic.

#### Acceptance Criteria

1. WHILE the Shader_Tier is High and the sun is above the horizon, THE Renderer SHALL render Light_Shafts in the composite stage.
2. WHILE the Shader_Tier is Low or Medium, THE Renderer SHALL render no Light_Shafts.
3. WHILE the sun is outside the camera view, THE Renderer SHALL scale the Light_Shafts intensity towards zero as the angle between the view direction and the sun direction increases.
4. THE Renderer SHALL set the Light_Shafts sample count through the Tier_Defines.
5. THE Renderer SHALL take the Light_Shafts intensity from the active Shader_Preset.

### Requirement 9: Water waves

**User Story:** As a player, I want water to move gently, so that lakes and oceans feel alive.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Medium or High, THE gbuffers_water shader SHALL displace water surface vertices vertically with a time-based wave function.
2. THE gbuffers_water shader SHALL limit the vertical wave displacement to 0.1 blocks.
3. THE Mesher SHALL mark water vertices that receive wave displacement with a bit in the Sway_Bits.
4. WHILE the Shader_Tier is Off or Low, THE Renderer SHALL leave water vertices undisplaced.
5. WHEN the wave function is evaluated at the same world position and time, THE gbuffers_water shader SHALL return the same displacement for every chunk that contains that position.

### Requirement 10: Leaf and plant sway

**User Story:** As a player, I want leaves and plants to sway in the wind, so that vegetation feels natural.

#### Acceptance Criteria

1. THE Mesher SHALL assign each sway type a distinct value in Sway_Bits, which occupy bits 3-7 of the Flags_Byte.
2. THE Mesher SHALL keep bits 0-1 of the Flags_Byte as the animation field and bit 2 as the no-mipmap marker, unchanged in meaning and position.
3. THE Mesher SHALL keep the vertex at 16 bytes.
4. WHEN the Mesher emits a vertex for a leaf block, THE Mesher SHALL set the leaf-sway value in the Sway_Bits.
5. WHEN the Mesher emits a vertex for a plant block such as grass, flowers or saplings, THE Mesher SHALL set the plant-sway value in the Sway_Bits and keep the lower vertices attached to the ground, so that the block base does not move.
6. WHILE the Shader_Tier is Medium or High, THE gbuffers_terrain shader SHALL displace vertices whose Sway_Bits are set by a time-based function whose amplitude does not exceed 0.08 blocks.
7. WHILE the Shader_Tier is Off, THE Renderer SHALL decode only bits 0-2 of the Flags_Byte and ignore the Sway_Bits, so that the Direct_Path output is unchanged.
8. WHILE the Shader_Tier is Low, THE Renderer SHALL leave leaf and plant vertices undisplaced.
9. IF a block type has no sway marker, THEN THE Mesher SHALL leave the Sway_Bits equal to zero for that block's vertices.

### Requirement 11: Water look

**User Story:** As a player, I want water that shows depth, reflects the sky and meets the shore with foam, so that water looks believable.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Medium or High, THE Renderer SHALL take a Depth_Copy of the Scene_Framebuffer depth after the opaque pass and before the water pass.
2. WHILE the Shader_Tier is Medium or High, THE gbuffers_water shader SHALL tint water colour based on the difference between the scene depth in the Depth_Copy and the water surface depth.
3. WHILE the Shader_Tier is Medium or High, THE gbuffers_water shader SHALL blend a sky reflection into the water colour with a Fresnel factor that increases as the view angle to the surface becomes shallower.
4. WHILE the Shader_Tier is Medium or High, THE gbuffers_water shader SHALL add shoreline foam where the depth difference is below a foam threshold taken from the active Shader_Preset.
5. WHILE the Shader_Tier is Off or Low, THE Renderer SHALL draw water with the existing water shader behaviour and take no Depth_Copy.
6. IF the Depth_Copy cannot be created, THEN THE Renderer SHALL draw water without depth tint and foam and show the Fallback_Notice once.

### Requirement 12: Presets

**User Story:** As a player, I want two ready-made looks, so that I can pick the style I prefer without tuning individual values.

#### Acceptance Criteria

1. THE Shader_Pipeline SHALL define the Vanilla_Plus parameter set: exposure, contrast, saturation, vignette strength, bloom strength, bloom threshold, shadow strength, foam threshold and Light_Shafts intensity.
2. THE Shader_Pipeline SHALL define the Cinematic parameter set with the same parameter names as Vanilla_Plus.
3. THE Shader_Pipeline SHALL define the Cinematic bloom strength, vignette strength and contrast greater than the Vanilla_Plus values.
4. WHEN the Shader_Preset changes, THE Shader_Pipeline SHALL update the preset uniforms without recompiling any Shader_Variant.
5. THE Shader_Pipeline SHALL keep every preset parameter within the numeric range its shader code accepts.

### Requirement 13: Performance budget

**User Story:** As a player on a tablet or weaker GPU, I want the Medium tier to stay playable, so that I do not have to choose between shaders and smooth play.

#### Acceptance Criteria

1. WHILE the Shader_Tier is Medium on a Weak_GPU, THE Renderer SHALL sustain a frame rate of at least 30 frames per second.
2. THE Renderer SHALL define, for each Shader_Tier, a render-target scale, a Shadow_Map resolution, a Bloom_Chain mip count and a PCF tap count, such that each cost is non-decreasing from Low to Medium to High.
3. THE Renderer SHALL allocate no per-frame GPU resources or JavaScript objects in the Shader_Pipeline draw path.
4. THE Renderer SHALL create all Scene_Framebuffer, Shadow_Map, Depth_Copy and Bloom_Chain resources at tier selection or canvas resize, not during frame drawing.
5. WHERE the device is a touch-primary device, THE FableCraft SHALL default the Shader_Tier to Off until the player selects another value.

### Requirement 14: Automatic tier fallback

**User Story:** As a player, I want the game to lower shader quality when it runs slowly, so that the game stays playable without my intervention.

#### Acceptance Criteria

1. WHILE the Shader_Tier is not Off, THE Frame_Time_Monitor SHALL measure the frame time of every frame.
2. WHEN the average frame time over the most recent 120 frames exceeds 33 ms, THE Frame_Time_Monitor SHALL offer a lower Shader_Tier to the player.
3. WHEN the Frame_Time_Monitor offers a lower Shader_Tier, THE FableCraft SHALL show the offer once per Shader_Tier and apply the lower tier only if the player accepts.
4. WHEN the Shader_Tier changes, THE Frame_Time_Monitor SHALL discard all previous frame-time samples.
5. THE Frame_Time_Monitor SHALL make no offer until it has collected 120 samples for the current Shader_Tier.
6. WHILE the Shader_Tier is Low, THE Frame_Time_Monitor SHALL offer Off as the lower tier.
7. WHILE the Shader_Tier is Off, THE Frame_Time_Monitor SHALL make no offer.
8. THE Frame_Time_Monitor SHALL ignore frame times measured while the tab is hidden or the world is loading.

### Requirement 15: Safe fallback to the direct path

**User Story:** As a player, I want the game to stay visible even if the shaders fail on my device, so that I never get a black screen.

#### Acceptance Criteria

1. IF a Shader_Variant fails to compile or link, THEN THE Renderer SHALL fall back to the Direct_Path and show the Fallback_Notice once.
2. IF Scene_Framebuffer creation fails, THEN THE Renderer SHALL fall back to the Direct_Path and show the Fallback_Notice once.
3. WHEN the Renderer falls back to the Direct_Path, THE Renderer SHALL write the shader compile log or framebuffer status to the browser console.
4. WHEN the Renderer falls back to the Direct_Path, THE Renderer SHALL set the effective Shader_Tier to Off without overwriting the player's saved Shader_Tier.
5. WHEN the Renderer falls back to the Direct_Path, THE Renderer SHALL render the current frame with the Direct_Path so that the canvas shows the scene.
6. IF the WebGL context is lost, THEN THE Renderer SHALL stop issuing Shader_Pipeline draw calls until the context is restored.
7. WHEN the WebGL context is restored, THE Renderer SHALL recreate all Shader_Pipeline resources for the effective Shader_Tier.

### Requirement 16: HUD and menu isolation

**User Story:** As a player, I want the HUD and menus to stay crisp and unchanged, so that readability does not depend on the shader setting.

#### Acceptance Criteria

1. THE Renderer SHALL apply the Post_Chain only to the canvas content.
2. THE FableCraft SHALL draw the HUD and menus as DOM elements above the canvas for every Shader_Tier.
3. WHEN the menu background scene is displayed, THE Renderer SHALL render it through the same path as the in-world scene for the effective Shader_Tier.

### Requirement 17: Unit test verification

**User Story:** As a developer, I want pure-function tests for the shader maths, so that regressions are caught without a GPU.

#### Acceptance Criteria

1. THE Shader_Pipeline SHALL implement the Tier_Defines mapping, Shadow_Box fitting, Texel_Snapping, shadow bias, Bloom_Chain sizing, colour-grading maths, mesher flag packing and the frame-time rule as pure functions with no WebGL dependency.
2. THE Unit_Test_Suite SHALL include tests that verify the Tier_Defines for each Shader_Tier and Shader_Preset combination, including that Off produces no effect defines.
3. THE Unit_Test_Suite SHALL include tests that verify the Shadow_Box encloses the fitted frustum slice and that Texel_Snapping returns an origin that is a whole multiple of the texel size.
4. THE Unit_Test_Suite SHALL include tests that verify the Normal_Offset_Bias scales with texel size and moves the sample along the surface normal.
5. THE Unit_Test_Suite SHALL include tests that verify each Bloom_Chain level size equals half of the previous level, rounded down, with a minimum of 1 pixel.
6. THE Unit_Test_Suite SHALL include tests that verify the colour-grading and tone-mapping properties in Requirement 5.
7. THE Unit_Test_Suite SHALL include tests that verify the Mesher sets the Sway_Bits for leaves and plants, leaves bits 0-2 unchanged, and keeps the vertex at 16 bytes.
8. THE Unit_Test_Suite SHALL include tests that verify the Frame_Time_Monitor offers a lower tier when the 120-frame average exceeds 33 ms, makes no offer below 120 samples, makes no offer at or below 33 ms, and resets on a tier change.
9. WHEN `npm test` runs, THE Unit_Test_Suite SHALL run with `node --test` and report no failures.

### Requirement 18: Smoke test verification

**User Story:** As a developer, I want the desktop smoke test to exercise every shader variant, so that shader errors surface before release.

#### Acceptance Criteria

1. WHEN the Smoke_Test runs, THE Smoke_Test SHALL compile every Shader_Variant for every Shader_Tier and Shader_Preset combination and report any compile or link error with the variant name.
2. WHEN the Smoke_Test runs, THE Smoke_Test SHALL capture one screenshot for each Shader_Tier and each Shader_Preset.
3. WHEN the Smoke_Test runs, THE Smoke_Test SHALL record the average frame time for each Shader_Tier.
4. IF any Shader_Variant fails to compile in the Smoke_Test, THEN THE Smoke_Test SHALL exit with a non-zero status.
5. IF a captured screenshot is entirely a single colour, THEN THE Smoke_Test SHALL report a failure for that Shader_Tier and Shader_Preset.
6. THE Smoke_Test SHALL keep its existing checks for the desktop shell.

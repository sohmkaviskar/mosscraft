# MossCraft Architecture

This document describes MossCraft's directory layout, module responsibilities, runtime data flow, IPC boundaries, and core architectural decisions.

---

## 1. Directory Structure

```text
.
├── index.html              # Web entry shell (loads style.css + src/main.js)
├── style.css               # HUD, open-book UI, animations, font rendering rules
├── server.js               # Local Node.js static HTTP dev server (port 8080)
├── package.json            # Scripts, Electron-builder config, devDependencies
├── Context.md              # Living architectural context and milestone log
├── docs/
│   ├── MODDING.md          # Sandboxed Mod API (apiVersion: 1) documentation
│   └── activity.svg        # Repository commit activity heatmap
├── mods/examples/
│   ├── hello/              # Example command + persistent storage mod
│   └── ruby/               # Example custom block, item, and recipe mod
├── src/
│   ├── main.js             # Game bootstrap, rAF/20 TPS loop, Input, commands
│   ├── core/               # Decoupled simulation kernel
│   │   ├── index.js        # createGameCore()
│   │   ├── events.js       # EventBus (on, once, off, emit)
│   │   ├── registry.js     # Registry with tag queries
│   │   └── scheduler.js    # TickQueue with deduplication and step budgets
│   ├── gfx/                # Post-processing shader pipeline
│   │   ├── glsl/           # bloom.js, post.js (GLSL ES 3.00 sources)
│   │   ├── pipeline.js     # ShaderPipeline orchestrator (shadows, bloom, DoF, grading)
│   │   ├── targets.js      # Offscreen framebuffer/renderbuffer RenderTargets
│   │   ├── tiers.js        # Off / Low / Medium / High tier budgets & defines
│   │   ├── frametime.js    # Rolling 120-frame average monitor
│   │   ├── bloommath.js    # Bloom mip chain sizing helpers
│   │   ├── grading.js      # Tone mapping & color grading math
│   │   ├── shaderpack.js   # Shader pack manifest validation & uniform contract
│   │   ├── glslutil.js     # Preprocessor #define injector
│   │   ├── swaybits.js     # Vertex flag packing for foliage sway
│   │   └── variants.js     # Shader variant key helpers
│   ├── world.js            # Chunk streaming, lighting, fluids, redstone, seasons
│   ├── worldgen.js         # Deterministic terrain, biomes, caves, ores, structures
│   ├── light.js            # Initial chunk sky & block light propagation
│   ├── mesher.js           # Chunk meshing with smooth lighting, AO, CTM glass
│   ├── worker.js           # Web Worker entrypoint for WorldGen + initLight + meshChunk
│   ├── renderer.js         # WebGL2 renderer (terrain, sky, clouds, entities, hand)
│   ├── blocks.js           # Core block registry (BLOCK_CAP = 2048), shapes, opacity
│   ├── blocks_mc.js        # Extended procedural block catalog (732 blocks/variations)
│   ├── items.js            # Item registry, crafting recipes, smelting, fuel, drops
│   ├── item_info.js        # REI-inspired item knowledge & recipe index
│   ├── player.js           # Player physics, inventory, off-hand, combat, mining
│   ├── entity.js           # Living base entity class
│   ├── mobs.js             # Mob AI, BoatEntity, ItemEntity, FallingBlock, PrimedTNT
│   ├── models.js           # Procedural 3D box models and limb animations
│   ├── particles.js        # World & weather particles
│   ├── textures.js         # 100% procedural 16x16 textures + folder pack loader
│   ├── texarch.js          # pack.mcmeta & flipbook .mcmeta parsers
│   ├── anim.js             # Keyframe & bone hierarchy animation engine base
│   ├── audio.js            # Synthesized WebAudio SFX and ambient music
│   ├── font.js             # Procedural FablePixel bitmap font generator
│   ├── ui.js               # DOM HUD, open-book Settings/Journal, Mod Menu, crafting UI
│   ├── journal.js          # Bestiary & Codex discovery tracker
│   ├── minimap.js          # Top-right minimap + 3D isometric/2D full map
│   ├── controller.js       # Gamepad polling, virtual cursor, radial menu, rumble
│   ├── keybinds.js         # Rebindable keybind registry & sanitization
│   ├── options.js          # Video/gameplay option defaults, FPS cap gating
│   ├── photomode.js        # Free-cam, Catmull-Rom paths, DoF, SSAA & video export
│   ├── mods.js             # Mod Menu, Resource Packs, and Shader Packs metadata
│   ├── modschema.js        # Mod manifest validation & ModIdTable namespace mapper
│   ├── modapi.js           # Sandboxed ModManager & worker isolation host
│   ├── save.js             # IndexedDB v2 RLE16 persistence & JSON export/import
│   ├── math.js             # Vector/matrix math (m4, Frustum, clamp, lerp)
│   ├── noise.js            # Deterministic PRNG (mulberry32) & Perlin noise
│   └── platform.js         # Runtime environment detection (browser vs desktop)
├── desktop/                # Electron 45 desktop wrapper (main.cjs, preload.cjs, policy.cjs)
├── rust-app/               # Native Windows WebView2 host (Cargo.toml, src/main.rs)
├── rust-engine/            # Cargo.lock stub (no active Rust engine source)
├── tools/                  # build-web.mjs, build-single.mjs, make-icon.mjs, smoke.mjs
├── test/                   # 19+ *.test.mjs suites using node:test
└── wiki docs/              # Design notes (Controls.md, Glass.md, Light.md, Sky.md)
```

---

## 2. Major Components

### Simulation Kernel (`src/core/`)
- **`EventBus` (`events.js`):** Central publish/subscribe bus supporting `on`, `once`, `off`, and cancellable events (`block:break`, `block:place`) shared between the engine and `ModManager`.
- **`Registry` (`registry.js`):** Tag-indexed definition store.
- **`TickQueue` (`scheduler.js`):** Deduplicated task queue enforcing per-tick execution budgets.

### World & Worker Pipeline (`src/world.js`, `src/worker.js`, `src/worldgen.js`, `src/light.js`, `src/mesher.js`)
- `World` manages active chunks in a `Map`, `Uint16Array` block buffers (`16 × 128 × 16 = 32,768` voxels per chunk), a lazy `Uint8Array(256)` column heightmap (`Chunk.hmap`), fluid updates, redstone BFS propagation, weather, and seasons.
- Heavy chunk generation (`WorldGen`), initial light flood-fill (`initLight`), and greedy/smooth-lit geometry building (`meshChunk`) run in Web Workers (`src/worker.js`) with a `LocalWorker` fallback if workers are unavailable.

### Rendering & Post-Processing (`src/renderer.js`, `src/gfx/`)
- `Renderer` compiles WebGL2 programs (`CHUNK_VS`/`CHUNK_FS`, sky, clouds, entities), uploads all procedural textures into a `TEXTURE_2D_ARRAY`, and draws opaque terrain, cutout foliage, translucent CTM glass (`depthMask(false)`), entities, and the first-person hand/item.
- `ShaderPipeline` (`src/gfx/pipeline.js`) wraps offscreen `RenderTargets` when `shaderTier !== 'off'` or `dof.enabled` is true, executing sun shadow passes, bloom mip down/upsampling, light shafts, Depth of Field (`SHADER_DOF`), FXAA, and color grading.

### UI, Input & Photo Mode (`src/ui.js`, `src/controller.js`, `src/photomode.js`, `src/minimap.js`)
- `UI` manages the DOM-based HUD, open-book Settings and Bestiary Journal (`KeyJ`), Creative/Survival inventories with 3D player preview, Recipe Book with REI tooltips, Mod Menu, and Resource/Shader Pack selectors.
- `Input` (`src/main.js`) unifies keyboard/mouse, touch controls, and `ControllerSys` (gamepad virtual cursor, radial menu, rumble).
- `PhotoMode` (`src/photomode.js`) decouples camera state from the player, evaluates Catmull-Rom + quaternion slerp paths, drives `ShaderPipeline.setDof()`, and handles 1×–4× SSAA PNG and `MediaRecorder` WebM/MP4 exports.

---

## 3. Data Flow

```text
[Input / Controller / Touch]
        │
        ▼
[Game Loop (src/main.js)] ──(20 TPS fixed tick)──► [World / Player / Mobs / EventBus]
        │                                                   │              │
        │ (chunk needed / dirty)                            │ (events)     │ (modified chunks)
        ▼                                                   ▼              ▼
[Web Worker Pool (src/worker.js)]                    [ModManager]    [Save (IndexedDB)]
  WorldGen ─► initLight ─► meshChunk                  (sandboxed       rle16(Uint16Array)
        │                                              workers)
        │ (Transferable Float32/Uint16 buffers)
        ▼
[Renderer (WebGL2)] ──► [ShaderPipeline (src/gfx/)] ──► [Canvas / PhotoMode Export]
```

### Worker Registry Sync
Whenever a mod registers custom blocks (`fable.blocks.register()`), `ModManager.syncToWorldWorkers()` posts `{ type: 'registry', snapshot }` to every world worker so `applyRegistrySnapshot()` updates worker-local `blocks[]`, `OPAQUE`, and `SHAPE` tables before meshing.

---

## 4. API & IPC Communication

- **Main Thread ↔ World Workers:** Structured-cloned messages and transferable `ArrayBuffer`s (`init`, `registry`, `gen`, `mesh`) via `postMessage`.
- **Main Thread ↔ Mod Workers (`src/modapi.js`):** Isolated worker scopes with stripped network/DOM/eval globals (`fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `importScripts`, `eval`, `Function` removed). Enforces `50 ms` load and `5 ms` per-tick CPU budgets and `64 KiB` storage caps.
- **WebView ↔ Native Desktop Shell:**
  - **Rust (`rust-app/src/main.rs`):** Custom `app://fablecraft/` protocol serves embedded `dist/web/` bytes plus local `resourcepacks/` overrides and `mods-index.json` / `mods/*` (with symlink and path-traversal checks). `window.ipc.postMessage` handles `'fullscreen'`, `'quit'`, and `'list-mods'`.
  - **Electron (`desktop/main.cjs`, `preload.cjs`):** Serves `dist/web/` over `app://fablecraft` with a strict CSP and context-isolated preload IPC for close/save confirmation and fullscreen.

---

## 5. Key Technical Decisions

1. **100% Procedural Assets:** Eliminates external asset loading latency and copyright/licensing dependencies by generating all textures, fonts, 3D skins, and WebAudio tracks at startup, while keeping folder-based resource pack overrides optional.
2. **2,048-Block `Uint16Array` Engine + `v2` RLE16 Saves:** Expanded `BLOCK_CAP` from 256 to `2048` using `Uint16Array` chunk arrays and 3-byte-per-run `rle16`/`unrle16` encoding in IndexedDB, with automatic `v1` 8-bit save migration.
3. **Stable Mod Block IDs (`ModIdTable`):** Maps `<modid>:<block>` namespaces to free numeric IDs below `BLOCK_CAP` and persists the table in `meta.modBlocks`. Removing a mod preserves chunk data and renders missing IDs as `B.MISSING_BLOCK` (`239`).
4. **Blob-Inlined Worker Source:** `tools/build-web.mjs` and `tools/build-single.mjs` bundle `src/worker.js` into a string (`globalThis.FABLECRAFT_WORKER_SOURCE`), allowing `src/world.js` to spawn workers via `URL.createObjectURL(new Blob(...))` under strict `app://` CSPs and `file://` single-file HTML builds.
5. **Lazy `O(1)` Heightmap & Zero-Alloc Hot Paths:** `Chunk.hmap` (`Uint8Array(256)` with `255` dirty sentinel) makes `topSolidY()` O(1); pooled `_ngrid` neighbor caches, pre-allocated `Float32Array` scratch vectors, and reused `visible` arrays minimize GC pauses.
6. **Clean VSync `requestAnimationFrame`:** Avoids unthrottled `MessageChannel` loops and `--disable-gpu-vsync`, preventing GPU swapchain saturation and input lag while supporting optional FPS gating (`frameGate`).

# MossCraft

A from-scratch open-world voxel sandbox built with **WebGL2**, **WebAudio**, **Web Workers**, and **IndexedDB**—with zero external runtime libraries and 100% procedurally generated assets. Every default block/item texture, pixel font glyph, 3D entity model, sound effect, and ambient music track is synthesized in code at startup.

MossCraft runs directly in modern browsers, as a single self-contained HTML file, or as a native desktop application via **Rust (`tao` + `wry` WebView2)** or **Electron**.

---

## Documentation Index

- **[FEATURES.md](FEATURES.md)** — Complete catalog of implemented, partial, and planned features, controls, and user workflows.
- **[TECH-STACK.md](TECH-STACK.md)** — Languages, desktop shells, Web APIs, build tooling, and storage technologies.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Directory structure, module responsibilities, data flow, IPC, and key engineering decisions.
- **[docs/MODDING.md](docs/MODDING.md)** — Sandboxed JavaScript Modding API (`apiVersion: 1`) reference and examples.

---

## Problem & Solution

### Problem
Browser-based voxel sandboxes often struggle with three constraints:
1. **Asset & Licensing Overhead:** Relying on external texture packs, audio files, or copyrighted assets bloats bundle sizes and creates distribution/licensing issues.
2. **Main-Thread Stuttering:** Terrain generation, lighting propagation, and chunk meshing on the UI thread cause frame drops and input lag.
3. **Extensibility vs. Safety:** Supporting custom blocks, commands, and resource packs in a web/WebView runtime risks unsafe DOM/network access or broken world saves when mods are added or removed.

### Solution
MossCraft solves these with a self-contained, zero-dependency engine:
- **100% Procedural Assets:** Startup generators produce 16×16 RGBA textures (`src/textures.js`), a custom bitmap pixel font (`src/font.js`), 3D box models (`src/models.js`), and WebAudio SFX/music (`src/audio.js`), while still supporting optional user-loaded resource pack folders.
- **Worker-Offloaded World Pipeline:** Terrain generation (`src/worldgen.js`), initial light propagation (`src/light.js`), and smooth-lit chunk meshing (`src/mesher.js`) run in background Web Workers (`src/worker.js`), keeping the 20 TPS simulation and WebGL2 render loop responsive.
- **Sandboxed Modding & Stable IDs:** A capability-based JS Mod API (`src/modapi.js`, `src/modschema.js`) runs mods in isolated scopes with strict CPU budgets and per-world persistent namespace-to-`Uint16Array` ID mapping (`ModIdTable`).

---

## Main Features

- **Infinite Procedural World:** Multiple biomes (oceans, rivers, beaches, plains, forests, birch forests, taiga, snowy biomes, deserts, savanna, swamps, mountains), caves, ores, deterministic structures (Desert Wells, Mossy Ruins, Mountain Watchtowers), and a 4-season cycle (`Spring`, `Summer`, `Autumn`, `Winter`).
- **960+ Blocks & 100+ Items:** 967 registered blocks (`BLOCK_CAP = 2048`, `Uint16Array` chunk storage) including slabs, stairs, fences, walls, panes, lanterns, doors, chests, furnaces, crafting tables, and redstone components (wires, levers, buttons, pressure plates, lamps, repeaters, pistons, sticky pistons).
- **Survival & Creative Modes:** Health, hunger, oxygen, fall damage, XP, armor, tool durability, off-hand slot (`F`), shields, bows, shaped/shapeless crafting, smelting, and an REI-inspired item knowledge/recipe autofill system.
- **Mobs & Entities:** Passive and hostile mobs (pigs, cows, sheep, chickens, zombies, husks, skeletons, strays, creepers, spiders, slimes) with hazard-avoidance AI, plus rideable boats, falling blocks, item drops, and primed TNT.
- **WebGL2 Rendering & Shader Pipeline:** Smooth lighting & ambient occlusion, 16-variant Connected Glass (CTM), dynamic held-item lighting, biome-tinted sky/fog, Perlin cloud layer, and optional multi-tier post-processing (`Off`, `Low`, `Medium`, `High` with shadow maps, bloom, light shafts, FXAA, and color grading).
- **Photo Mode & Video Export:** Free-fly camera (`P`), Catmull-Rom/quaternion keyframe paths, Depth of Field (`SHADER_DOF`), 1×/2×/4× supersampled PNG capture, and WebM/MP4/HTML/JSON/code export.
- **Input, UI & Navigation:** Keyboard/mouse, touch controls, Controllable-style gamepad support (virtual cursor, radial menu, rumble), rebindable keys, open-book Settings & Bestiary Journal (`J`), top-right Minimap & 3D Isometric/2D Full Map (`N`), and chat slash commands (`/help`).
- **World Persistence & Modding:** IndexedDB (`v2` RLE16) saves with `v1` auto-migration, JSON world export/import, Resource Pack folder loading, and sandboxed JS mods (`apiVersion: 1`).

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Core Engine** | Vanilla JavaScript (ES Modules, ES2020), zero external runtime libraries |
| **Rendering** | WebGL2, GLSL ES 3.00 (`src/renderer.js`, `src/gfx/`) |
| **Audio** | Web Audio API procedural synthesis (`src/audio.js`) |
| **Concurrency** | Web Workers with Blob/module loading (`src/worker.js`, `src/world.js`) |
| **Persistence** | IndexedDB (`rle16`/`unrle16` chunk compression), JSON export/import (`src/save.js`) |
| **Desktop Shells** | Native Rust (`tao` 0.30 + `wry` 0.47 WebView2 in `rust-app/`), Electron 45 (`desktop/`) |
| **Build & Test** | Node.js, `esbuild` 0.25.10 (`tools/`), `node --test` (`test/*.test.mjs`) |

See [TECH-STACK.md](TECH-STACK.md) for the complete breakdown.

---

## How the Application Works

1. **Startup & Asset Synthesis:** `index.html` loads `src/main.js`, which initializes the WebGL2 `Renderer`, generates all 16×16 textures into a `TEXTURE_2D_ARRAY`, synthesizes the `FablePixel` font, and prepares the `AudioSys` and `Save` (IndexedDB) subsystems.
2. **Title Screen & World Selection:** Players can create/load/export/import worlds, configure open-book options, toggle built-in or folder-based mods/resource packs/shader packs, or launch straight into a live panorama background.
3. **Simulation & Worker Loop:**
   - The main thread runs a fixed **20 TPS** simulation tick (`World`, `Player`, `EntityManager`, `EventBus`) with `requestAnimationFrame` interpolation for rendering.
   - Unloaded chunks around the player are queued to background Web Workers (`src/worker.js`), which run `WorldGen`, `initLight`, and `meshChunk` and transfer typed vertex/index buffers back to the main thread for GPU upload.
4. **Persistence:** Modified chunks are RLE16-compressed and flushed to IndexedDB alongside player state, inventory, journal discoveries, waypoints, and mod storage.

---

## Architecture Overview

```text
index.html / style.css
 └── src/main.js (Game loop, Input, Camera, Commands)
      ├── src/core/          (EventBus, Registry, TickQueue)
      ├── src/world.js       (Chunk streaming, Lighting, Fluids, Redstone, Seasons)
      │    └── src/worker.js (WorldGen + initLight + meshChunk in Web Workers)
      ├── src/renderer.js    (WebGL2 terrain/sky/clouds/entities) + src/gfx/ (ShaderPipeline)
      ├── src/player.js      (Physics, Inventory, Off-hand, Combat, Mining/Placing)
      ├── src/mobs.js        (Mob AI, Boats, TNT, FallingBlock, ItemEntity)
      ├── src/ui.js          (HUD, Open-Book Settings/Journal, Mod Menu, Crafting)
      ├── src/photomode.js   (Free-cam, Keyframe paths, DoF, SSAA & Video Export)
      ├── src/modapi.js      (Sandboxed ModManager & Worker runtime)
      └── src/save.js        (IndexedDB v2 RLE16 persistence)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed module maps, data flow diagrams, and technical decisions.

---

## Installation & Setup

### Prerequisites
- **Node.js** (with ES module support; `npm install` needed for `esbuild` / Electron builds)
- **Rust toolchain** (`stable-x86_64-pc-windows-gnullvm`) + `WebView2Loader.dll` (only if building the native Windows `rust-app/` executable)

### 1. Run in Browser (Development)
MossCraft uses ES modules and Web Workers, so it must be served over `http://` (not `file://`):

```bash
node server.js
# Open http://localhost:8080
```

*(Any static HTTP server, such as `python3 -m http.server`, also works.)*

### 2. Build Single-File HTML
Bundle the entire game into a single self-contained HTML file that can be opened directly from disk:

```bash
node tools/build-single.mjs
# Output: dist/mosscraft.html
```

### 3. Build Web Bundle (`dist/web/`)
Requires `esbuild` installed (`npm install`):

```bash
node tools/build-web.mjs
# Output: dist/web/ (index.html, style.css, game.js, worker-source.js, build-manifest.json)
```

### 4. Run Desktop Shells
- **Electron:**
  ```bash
  node tools/build-web.mjs
  npx electron .
  ```
- **Native Rust WebView2 (`rust-app/`):**
  ```powershell
  node tools/build-web.mjs
  Set-Location rust-app
  cargo +stable-x86_64-pc-windows-gnullvm build --release
  ```
  Ensure `WebView2Loader.dll` (x64) is placed beside `rust-app/target/release/fablecraft-rust.exe`.

### 5. Run Unit Tests
```bash
node --test test/*.test.mjs
```

---

## Current Development Status

- **Stage:** Active feature development (rebranded from FableCraft to MossCraft).
- **Capabilities:** Playable single-player Survival and Creative modes with 967 registered blocks, 100+ items, mobs, redstone, seasons/weather, multi-tier WebGL2 shaders, Photo Mode with video/SSAA export, gamepad support, and a sandboxed JS Modding API (`apiVersion: 1`).
- **Verification:** In the current workspace snapshot (without `node_modules` installed), **134 of 139** unit tests in `test/*.test.mjs` pass; the 5 tests in `test/build-web.test.mjs` require `esbuild` from `node_modules`.
- **Known Gaps:** `rust-engine/` contains only a `Cargo.lock` stub; no gameplay screenshots are currently stored in the repository (only `build/icon.png` and `docs/activity.svg`).

<!-- ACTIVITY:START -->
## Update Activity

![MossCraft Commit Activity](docs/activity.svg)

**Hover any green day** to preview what changed, or click to open the commit on GitHub:

[🟩 `2026-11-30`](https://github.com/sohmkaviskar/mosscraft/commit/fa5e786ad80115e5f3cf1751ba04de5aeda43f37 "2026-11-30: fix: eliminate stained-glass Z-fighting shuttering with translucent CTM, coplanar culling, and depthMask(false) | docs: refresh activity heatmap | fix: give stained & tinted glass translucent CTM fills instead of cutout | docs: refresh activity heatmap | feat: add 1x-200x G-scroll zoom, 144Hz frame pacing, and zero-alloc object stutter fixes | docs: refresh activity heatmap | fix: render live frame before HTML export and attach download link | docs: refresh activity heatmap | fix: make Photo Mode Export button export selected format immediately") [🟩 `2026-11-29`](https://github.com/sohmkaviskar/mosscraft/commit/276d57b8d6e0275d2e0a828f931e837e4765fd12 "2026-11-29: docs: refresh activity heatmap | feat: add mp4/html/code/json video export, connected glass CTM, stutter & mouse fixes, and fullscreen map | docs: add GitHub-style activity heatmap and hoverable changelog to README | chore: remove .kiro spec folder and ignore it | fix: use input.action('zoom') in Game.render | feat: add texture architecture, 3D geometry, animation & shader bases, video export, G zoom, and commands") [🟩 `2026-11-28`](https://github.com/sohmkaviskar/mosscraft/commit/4cf3809270abb172f86d29ffc75195a6126ff275 "2026-11-28: feat: add shader pipeline, photo mode, sandboxed mod API, 100% procedural textures, and optimizations") [🟩 `2026-11-27`](https://github.com/sohmkaviskar/mosscraft/commit/3676d86f703cdc3eb3a9dc485db65990810f9feb "2026-11-27: feat: expand engine to 2048 blocks, core event bus, controller, journal, and audio overhaul") [🟩 `2026-11-26`](https://github.com/sohmkaviskar/mosscraft/commit/b4b34cb2d1eb642131f699f35bcb1908f571a462 "2026-11-26: chore: setup native Rust/Electron shells, build tools, and MossCraft docs") [🟩 `2026-10-09`](https://github.com/sohmkaviskar/mosscraft/commit/da0de38697694bd6d035aaf645a3c18f30089f9f "2026-10-09: FableCraft: from-scratch voxel sandbox for the browser")

<details>
<summary>📅 Full Daily Changelog (19 commits)</summary>

| Date | Commits | Updates |
| :--- | :---: | :--- |
| `2026-11-30` | 9 | [`fa5e786`](https://github.com/sohmkaviskar/mosscraft/commit/fa5e786ad80115e5f3cf1751ba04de5aeda43f37) fix: eliminate stained-glass Z-fighting shuttering with translucent CTM, coplanar culling, and depthMask(false)<br>[`9e4c186`](https://github.com/sohmkaviskar/mosscraft/commit/9e4c1860cc04cf50e6f35ce78259e25995a065e6) docs: refresh activity heatmap<br>[`422cff5`](https://github.com/sohmkaviskar/mosscraft/commit/422cff5f00bcb708d9665fb9a9663234c844a06d) fix: give stained & tinted glass translucent CTM fills instead of cutout<br>[`2429de5`](https://github.com/sohmkaviskar/mosscraft/commit/2429de53867fe9e585f497fbd8ee1e09eb1ef6ba) docs: refresh activity heatmap<br>[`78b6082`](https://github.com/sohmkaviskar/mosscraft/commit/78b608229b7779e1d2598d1789b1dec6d10dce4b) feat: add 1x-200x G-scroll zoom, 144Hz frame pacing, and zero-alloc object stutter fixes<br>[`983fff8`](https://github.com/sohmkaviskar/mosscraft/commit/983fff8f2a25b2aca2c8ada2c6c334e48b2778e7) docs: refresh activity heatmap<br>[`23c9858`](https://github.com/sohmkaviskar/mosscraft/commit/23c9858902d738531a209d1c476f7e22f0b8f252) fix: render live frame before HTML export and attach download link<br>[`ba2dcda`](https://github.com/sohmkaviskar/mosscraft/commit/ba2dcda5f9f30ddc345cec18508aef262c840105) docs: refresh activity heatmap<br>[`ca4a41c`](https://github.com/sohmkaviskar/mosscraft/commit/ca4a41c0d0633374696126b2ae99b116dcb56942) fix: make Photo Mode Export button export selected format immediately |
| `2026-11-29` | 6 | [`276d57b`](https://github.com/sohmkaviskar/mosscraft/commit/276d57b8d6e0275d2e0a828f931e837e4765fd12) docs: refresh activity heatmap<br>[`fa2d70b`](https://github.com/sohmkaviskar/mosscraft/commit/fa2d70b4e64d0a577c4a1ae7201404a3bd49800) feat: add mp4/html/code/json video export, connected glass CTM, stutter & mouse fixes, and fullscreen map<br>[`83a01e6`](https://github.com/sohmkaviskar/mosscraft/commit/83a01e60ae5228dcf205499f990b0e45e967f729) docs: add GitHub-style activity heatmap and hoverable changelog to README<br>[`cebd10a`](https://github.com/sohmkaviskar/mosscraft/commit/cebd10a3245b040b4c5ee225e8aab3c4ec368650) chore: remove .kiro spec folder and ignore it<br>[`5a897a2`](https://github.com/sohmkaviskar/mosscraft/commit/5a897a22b023073dc4f27c54707878000d57e6ab) fix: use input.action('zoom') in Game.render<br>[`dd64767`](https://github.com/sohmkaviskar/mosscraft/commit/dd64767a02009170401fb6a4f91fb97af4812693) feat: add texture architecture, 3D geometry, animation & shader bases, video export, G zoom, and commands |
| `2026-11-28` | 1 | [`4cf3809`](https://github.com/sohmkaviskar/mosscraft/commit/4cf3809270abb172f86d29ffc75195a6126ff275) feat: add shader pipeline, photo mode, sandboxed mod API, 100% procedural textures, and optimizations |
| `2026-11-27` | 1 | [`3676d86`](https://github.com/sohmkaviskar/mosscraft/commit/3676d86f703cdc3eb3a9dc485db65990810f9feb) feat: expand engine to 2048 blocks, core event bus, controller, journal, and audio overhaul |
| `2026-11-26` | 1 | [`b4b34cb`](https://github.com/sohmkaviskar/mosscraft/commit/b4b34cb2d1eb642131f699f35bcb1908f571a462) chore: setup native Rust/Electron shells, build tools, and MossCraft docs |
| `2026-10-09` | 1 | [`da0de38`](https://github.com/sohmkaviskar/mosscraft/commit/da0de38697694bd6d035aaf645a3c18f30089f9f) FableCraft: from-scratch voxel sandbox for the browser |

</details>
<!-- ACTIVITY:END -->

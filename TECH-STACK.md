# MossCraft Technology Stack

MossCraft is engineered with **zero third-party runtime JavaScript dependencies**. All rendering, physics, procedural asset generation, audio synthesis, and UI run directly on standard browser APIs, optionally wrapped in lightweight desktop shells.

---

## 1. Programming Languages

| Language | Where Used | Purpose |
| :--- | :--- | :--- |
| **JavaScript (ES2020 / ES Modules)** | `src/`, `tools/`, `test/`, `server.js` | Core game engine, 20 TPS simulation, Web Workers, procedural textures/fonts/audio, DOM UI, build scripts, and unit tests. |
| **GLSL ES 3.00** | `src/renderer.js`, `src/gfx/glsl/` | WebGL2 vertex and fragment shaders for terrain, smooth lighting, sky/clouds, shadow mapping, bloom, FXAA, Depth of Field (`SHADER_DOF`), and color grading. |
| **Rust (Edition 2021)** | `rust-app/src/main.rs` | Native Windows desktop host (`fablecraft-rust`) embedding `dist/web/` and serving `app://fablecraft/` over WebView2. |
| **HTML5 & CSS3** | `index.html`, `style.css` | Page shell, canvas host, HUD/menu overlays, open-book styling, and animations. |
| **CommonJS** | `desktop/*.cjs` | Electron main process, preload bridge, security policy, and smoke test runner. |

---

## 2. Desktop Shells & Frameworks

| Technology | Version | Purpose |
| :--- | :--- | :--- |
| **tao** | `0.30` | Cross-platform windowing and event loop for the native Rust desktop shell (`rust-app/`). |
| **wry** | `0.47` | Native WebView2 rendering host for `rust-app/`, providing the `app://fablecraft/` custom protocol and IPC (`window.ipc`). |
| **Electron** | `45.0.0` | Alternative desktop wrapper (`desktop/main.cjs`) with sandboxed `BrowserWindow`, single-instance lock, and `app://fablecraft` protocol handling. |
| **electron-builder** | `26.15.3` | Packaging configuration (`package.json`) for Windows NSIS/portable, macOS DMG, and Linux AppImage targets. |

---

## 3. Libraries & Build/Test Tooling

| Tool / Package | Version | Purpose |
| :--- | :--- | :--- |
| **Runtime JS Libraries** | None | Zero external runtime libraries; math (`src/math.js`), Perlin noise (`src/noise.js`), UI, and rendering are implemented from scratch. |
| **esbuild** | `0.25.10` | Bundles `src/main.js` and `src/worker.js` into IIFE scripts for `dist/web/` (`tools/build-web.mjs`) and `dist/mosscraft.html` (`tools/build-single.mjs`). |
| **Node.js Built-ins** | `node:test`, `node:http`, `node:fs`, `node:crypto` | Dev static server (`server.js`), SHA-256 build manifest generation, and unit testing (`test/*.test.mjs`). |

---

## 4. Browser & Web APIs

| API | Module(s) | Purpose |
| :--- | :--- | :--- |
| **WebGL2 (`webgl2`)** | `src/renderer.js`, `src/gfx/` | Hardware-accelerated 3D rendering with `TEXTURE_2D_ARRAY`, VAOs, offscreen `RenderTargets`, shadow maps, and post-processing shaders. |
| **Web Workers** | `src/world.js`, `src/worker.js`, `src/modapi.js` | Offloads chunk terrain generation, initial lighting, and meshing; isolates untrusted mod scripts with stripped globals. |
| **Web Audio API** | `src/audio.js` | Procedural synthesis of ambient reverb music and material-classified SFX (`AudioContext`, `BiquadFilterNode`, `GainNode`, noise buffers). |
| **IndexedDB** | `src/save.js` | Client-side persistence (`fablecraft` DB v1) storing world metadata and RLE16-compressed chunk data. |
| **Gamepad API** | `src/controller.js` | Controllable-style controller polling, virtual cursor, radial menu, and dual-rumble (`vibrationActuator`). |
| **Pointer Lock & Fullscreen APIs** | `src/main.js` | First-person mouse capture (with `freeLook` fallback) and `F11` fullscreen toggling. |
| **MediaRecorder & Canvas Capture** | `src/photomode.js`, `src/main.js` | `canvas.captureStream` + `MediaRecorder` for WebM/MP4 video clips, plus `toBlob`/`readPixels` for `F2` and Photo Mode SSAA PNG exports. |
| **2D Canvas** | `src/textures.js`, `src/font.js`, `src/minimap.js`, `src/ui.js` | Procedural 16×16 texture generation, bitmap font atlas generation, minimap/3D isometric diorama rendering, and item icon previews. |

---

## 5. Backend, Server & Database Technologies

- **Remote Backend:** None. MossCraft is a 100% client-side / local desktop application with no remote servers or multiplayer backend.
- **Development Server:** `server.js` — a minimal Node.js HTTP static file server (`http://localhost:8080`) with path-traversal protection and `Cache-Control: no-cache`.
- **Client Database:** IndexedDB (`DB_NAME = 'fablecraft'`, `DB_VER = 1` in `src/save.js`) storing world metadata (`meta`), modified chunks (`v2` `rle16` 16-bit run-length encoding with `v1` 8-bit auto-migration), and per-mod persistent storage (`meta.mods[modid]`).
- **Desktop Custom Protocol:** `app://fablecraft/` served by `rust-app/src/main.rs` (from `include_bytes!` embedded assets + local `mods/` and `resourcepacks/` directories) and `desktop/main.cjs` (from `dist/web/` ASAR).

---

## 6. AI Models & External Services

- **None.** MossCraft does not use any AI models, LLM APIs, telemetry endpoints, or external cloud services.

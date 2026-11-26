# MossCraft — AI Agent Context & Timeline

> **Purpose:** Living architectural context, build/test reference, and chronological change timeline for AI agents working on MossCraft. Keep this file updated whenever major features, fixes, or build changes are made.

---

## 1. Project Overview
- **What it is:** An original open-world voxel sandbox running in **WebGL2** + **WebAudio** + **Web Workers** + **IndexedDB**, packaged as both a web build (`dist/web/`) and a native Windows desktop app (`rust-app/` via `tao` + `wry` WebView2), alongside the original Electron wrapper (`desktop/`).
- **Zero copyrighted assets:** Every default block/item texture, pixel font glyph, 3D model skin, and synthesized sound/music track is **100% procedurally generated in code** (`src/textures.js`, `src/font.js`, `src/models.js`, `src/audio.js`). Users can optionally load their own custom folders via **Load Pack Folder...**, while no external copyrighted assets exist anywhere in the repo or public builds.
- **Rendering:** WebGL2 (`powerPreference: 'high-performance'`) with an optional multi-tier post-processing shader pipeline (`src/gfx/`).
- **Simulation:** 20 TPS main-thread game loop (`src/main.js`, `src/player.js`, `src/world.js`, `src/mobs.js`), with terrain generation (`src/worldgen.js`), initial lighting (`src/light.js`), and chunk meshing (`src/mesher.js`) offloaded to background Web Workers (`src/worker.js`).

---

## 2. Build, Test & Run Commands
*(Note: On Windows PowerShell with restricted script execution policy, invoke `node` directly instead of `npm`.)*

- **Run unit tests:**
  ```powershell
  node --test test/*.test.mjs
  ```
- **Build web bundle (`dist/web/`):**
  ```powershell
  node tools/build-web.mjs
  ```
- **Run Electron smoke check:**
  ```powershell
  node tools/smoke.mjs
  ```
- **Build native Rust desktop app (`rust-app/target/release/fablecraft-rust.exe`):**
  ```powershell
  $env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
  Set-Location rust-app
  cargo +stable-x86_64-pc-windows-gnullvm build --release
  ```
  - `rust-app/src/main.rs` embeds `dist/web/` (`index.html`, `style.css`, `game.js`, `worker-source.js`) via `include_bytes!` over `app://fablecraft/`, plus optional user `resourcepacks/` and `mods/` folders relative to CWD or the executable.
  - **Important:** Always run `node tools/build-web.mjs` *before* `cargo build --release` so the embedded web assets are up to date.
  - **Runtime dependency:** `WebView2Loader.dll` (x64) must sit next to `fablecraft-rust.exe` in `rust-app/target/release/`.

---

## 3. Key Module Map
| File | Responsibility |
| :--- | :--- |
| `src/main.js` | Game loop (`rAF`), `Input` (keyboard/mouse/touch), `Game` lifecycle, commands (`/weather`, `/waypoint`, etc.), screenshot capture (`F2`) |
| `src/controller.js` | Controllable-style gamepad support: gameplay + menu navigation, virtual cursor (`#gp-cursor`), radial menu (`#gp-radial`), button hints (`#gp-hints`), dual-rumble |
| `src/keybinds.js` | Rebindable action registry (`KEYBIND_DEFAULTS`, `sanitizeKeybinds`, `formatKeyCode`) |
| `src/options.js` | Video/gameplay option defaults & sanitization (`FPS_CAPS`, `frameGate`, `AUTOSAVE_SECONDS`) |
| `src/blocks.js` | Block registry (`BLOCK_CAP = 2048`, `B.*`), shapes (`SH.*`), opacity, light emission (`LEMIT`), CTM texture ids |
| `src/blocks_mc.js` | Extended procedural voxel block & variation catalog (`732` extra blocks/variations, IDs `240..971`) |
| `src/items.js` | Item registry (`I.*`, `nextId = BLOCK_CAP`), `itemLight(id)`, crafting `recipes`, `SMELT`, `fuelTime`, `getDrops` |
| `src/item_info.js` | REI-inspired item & block knowledge engine (`getItemKnowledge`, `getItemCategory`, recipe/smelt source & use index) |
| `src/journal.js` | Bestiary & Codex discovery tracker (`JournalTracker`, `BIOME_INFO`, `MOB_TIPS`, `STRUCTURE_INFO`) |
| `src/mods.js` | Mod Menu, Resource Packs, and Shader Packs metadata & helpers (`MODS`, `RESOURCE_PACKS`, `SHADER_PACKS`) |
| `src/modschema.js` | Mod manifest validation (`MOD_API_VERSION = 1`), permission list, relative path validator, `ModIdTable`, storage cap sanitizer |
| `src/modapi.js` | Sandboxed JS Mod API runtime (`ModManager`, `buildModWorkerSource`, `createModSandboxHost`, budgets, `fable.*`, worker snapshot sync) |
| `src/photomode.js` | Free-fly camera controller, Catmull-Rom + quaternion slerp path evaluator, JSON path sanitizer, DoF CoC helper (`PhotoMode`) |
| `src/core/` | Decoupled simulation kernel: `events.js` (`EventBus`), `registry.js` (`Registry`), `scheduler.js` (`TickQueue`), `index.js` (`createGameCore`) |
| `src/textures.js` | 100% original procedural 16×16 textures & semantic fallback painters, `loadFolderPack()`, `resetTextures()`, `glass_ctm_0..15`, pooled `buildArrayData()` |
| `src/models.js` | 3D entity/mob/player/boat/arrow models & limb animation (`Models`) |
| `src/worldgen.js` | Deterministic climate, heightmap, biomes, caves, ores, trees, structures (Desert Wells, Mossy Ruins, Mountain Watchtowers) |
| `src/mesher.js` | Chunk mesher (`Uint16Array` blocks) with smooth lighting, AO, `SH.LANTERN`/`SH.BOX`/`SH.WALL`/`SH.PANE`, and CTM glass |
| `src/world.js` | Chunk streaming (`Uint16Array` blocks, lazy O(1) `Chunk.hmap`), lighting, fluids, block ticks, seasons, `weather`, `updateRedstone` |
| `src/renderer.js` | WebGL2 renderer: `u_heldLight`, `Sky.md` sky, smooth Perlin `cloudTex`, `_book3dMesh`, zero-alloc scratch buffers |
| `src/player.js` | Player physics, mining/placing, off-hand (`swapHands`), boat riding, redstone activation, rumble triggers |
| `src/mobs.js` | Entities (`ItemEntity`, `FallingBlock`, `PrimedTNT`, `BoatEntity`, `Mob` with lava/cliff avoidance) |
| `src/minimap.js` | Top-right canvas minimap (`topSolidY`) + 3D isometric diorama & 2D full map (`KeyN`) |
| `src/ui.js` | DOM HUD, open-book Settings & Journal (`KeyJ`), Mod Menu, Resource/Shader Packs, REI tooltips, 3D player preview |
| `src/save.js` | IndexedDB persistence (`v2` `rle16`/`unrle16` + `v1` auto-migration), `onError` surfacing, `exportWorld`/`importWorld` |
| `rust-app/src/main.rs` | Native Windows WebView2 host (`tao` + `wry`) embedding `dist/web/` + serving user `resourcepacks/`, `mods/` |

---

## 4. Timeline of Changes

### Milestone 1 — 10 Feature Additions & 5 Refinements `(date unknown)`
- **Added:**
  1. Touch controls (virtual joystick, look-drag, action buttons) & initial Gamepad polling (`src/main.js`, `style.css`).
  2. In-game searchable Recipe Book with click-to-autofill for crafting & smelting (`src/ui.js`).
  3. World Export / Import (`fablecraft-world-v1` JSON) in Select World (`src/save.js`, `src/ui.js`).
  4. Dynamic Weather (`clear`, `rain`, `thunder`), biome-aware rain/snow particles, `/weather` command (`src/world.js`, `src/main.js`).
  5. Deterministic Generated Structures: Desert Wells, Plains/Forest Mossy Ruins, Mountain Watchtowers (`src/worldgen.js`).
  6. Custom Keybindings (`src/keybinds.js`, `src/ui.js`, `src/player.js`).
  7. Rideable Boats (`I.BOAT`, `BoatEntity` buoyancy & steering in `src/mobs.js`, `src/player.js`).
  8. Redstone Basics (`LEVER`, `STONE_BUTTON`, `PRESSURE_PLATE`, `REDSTONE_WIRE`, `REDSTONE_LAMP` / `_ON`, `World.updateRedstone`).
  9. Top-right Minimap & `/waypoint <add|list|remove>` (`src/minimap.js`, `src/main.js`).
  10. Screenshot Capture (`F2` → PNG download in `src/main.js`).
- **Refined:**
  1. Added unit test suites (`test/save.test.mjs`, `test/worldgen.test.mjs`, `test/recipes.test.mjs`, `test/keybinds.test.mjs`; current suite total: **120** passing tests).
  2. Mob AI hazard avoidance for lava and >3-block cliffs (`src/mobs.js`).
  3. Save error surfacing via `Save.onError` → `game.notify` (`src/save.js`, `src/main.js`).
  4. Reused `temps`/`mounts` scratch buffers in `WorldGen` (`src/worldgen.js`).
  5. Options hover tooltips & keyboard menu navigation (`src/ui.js`).

### Milestone 2 — Native Rust Desktop App (`rust-app/`) `(date unknown)`
- Fixed `world.topY` → `world.topSolidY` crash in `src/minimap.js`.
- Created `rust-app/` (`tao 0.30` + `wry 0.47`) compiled with `stable-x86_64-pc-windows-gnullvm` and bundled `WebView2Loader.dll` next to `fablecraft-rust.exe`.

### Milestone 3 — Dynamic Held-Item Lighting (`Light.md`) `(date unknown)`
- Added `itemLight(id)` in `src/items.js` (Torch `14`, Glowstone / Jack o'Lantern / Fire / Lava / Lava Bucket / Lit Redstone Lamp `15`, Lit Furnace `13`).
- Added `u_heldLight` taxicab-distance falloff in `CHUNK_VS` (`src/renderer.js`) + first-person hand & nearby entity illumination (`src/main.js`, `src/mobs.js`).

### Milestone 4 — Connected Glass (`Glass.md`) & Input/Performance Fixes `(date unknown)`
- Implemented 16-variant CTM Connected Glass (`glass_ctm_0..15` in `src/textures.js`, `src/blocks.js`, `CTM_NB` in `src/mesher.js`).
- Fixed `freeLook` staying `true` after pointer lock + clamped `e.movementX/Y` spikes (`src/main.js`).
- Removed `MessageChannel` loop & `--disable-frame-rate-limit --disable-gpu-vsync` after confirming 1000+ FPS saturated the GPU swapchain and caused input/frame-pacing lag; restored clean VSync `requestAnimationFrame`.
- Guarded `Minimap.setVisible` and `ui.update` chat opacity writes to avoid per-frame DOM style churn.

### Milestone 5 — Sky Polish (`Sky.md`) & Sun Fix `(date unknown)`
- Added biome-dependent daytime sky zenith colors with ~2s smooth transitions, rain/thunder sky & fog overlays, lightning flashes, celestial hiding during precipitation, and `7°` horizon fade (`src/renderer.js`).
- Fixed "dancing sun/moon/stars" by adding bob-free `skyVp` / `skyInv` matrices for `drawSky()` (`src/renderer.js`).

### Milestone 6 — Controls & Controllable-Style Gamepad Support (`Controls.md` & Controllable) `(date unknown)`
- Extracted `src/controller.js` (`ControllerSys`):
  - Gameplay controls (Left Stick move, Right Stick curved look, `A` jump/fly, `B` sneak, `L3` sprint, `RT`/`LT` analog+axis triggers, `LB`/`RB` hotbar, `Y` inventory, `X` recipe book, `Start` pause, D-Pad shortcuts).
  - Virtual cursor (`#gp-cursor`) for Inventory/Crafting/Chest/Furnace/Creative screens with `0.45x` slot hover slowdown, `A` click, `X` split, `Y` quick-move, and Right Stick scroll.
  - 6-slice Radial Menu (`#gp-radial`) on `View/Select` (`btn(8)`), context-aware button hints (`#gp-hints`), dual-rumble on block break, and Options → Controls settings (`Button Hints`, `Controller Rumble`, `Cursor Speed`, `Trigger Deadzone`).
- Added `F11` fullscreen, `Tab`/`Shift+Tab` menu focus, and `F3 + D/A/C` debug hotkeys (`src/main.js`, `src/ui.js`).
- Fixed `TypeError: Cannot read properties of null (reading 'update')` in `_menuFrame` when starting a world from a menu via controller (`src/main.js`).

### Milestone 7 — Fullscreen, Full Map View, Player Armor Preview, Recipe Preview & UI Animations `(date unknown)`
- **F11 Fullscreen:** Enabled `F11` everywhere (menus, title screen, in-game) in `src/main.js` and `rust-app/src/main.rs`.
- **Full Map View:** Added `fullmap` (`KeyN` / clicking the minimap) in `src/minimap.js`, `src/keybinds.js`, `src/main.js`, and `src/ui.js` displaying a `240×240` top-down world map with named waypoints.
- **Inventory Player Character:** Updated `_drawPreview` (`src/ui.js`) to render equipped armor (`inv.armor[0..3]`) and mouse-tracking eyes.
- **Crafting Recipe Preview:** Added a visual 2×2/3×3 & smelting recipe preview card + `Fill Grid` button inside `_buildRecipeBook` (`src/ui.js`) whenever a recipe is clicked.
- **UI Animations:** Added `uiFadeIn`, `panelPop`, `slideLeftIn`, smooth hotbar selector sliding, and button press micro-animations in `style.css`.

### Milestone 8 — Smooth Lighting, 3D Player Preview, Redstone Pistons/Repeaters, Combat Shields & Mod Loader `(date unknown)`
- **Smooth Lighting & Ambient Occlusion (`src/mesher.js`):** Extended 4-corner per-vertex lighting and ambient occlusion (`smoothQuad`) to all `box()` faces (snow layers, slabs, stairs, etc.). Completely eliminated stepped flat square lighting on snow and non-cube blocks.
- **F3 + F4 Game Mode Switcher (`src/main.js`):** Fixed modifier key tracking in `_keydown` so `kb.debug` (`F3`) is registered immediately before early returns, making `F3 + F4` switch seamlessly between Creative and Survival.
- **True 3D Interactive Player Character Preview (`src/ui.js`, `style.css`):** Replaced static 2D rectangle preview with a dynamic 3D isometric humanoid model with mouse-following head rotation, tracking eyes, idle breathing animation, and equipped 3D armor overlays (leather, iron, golden, diamond). Enabled in both Survival and Creative inventories. Fixed header text and search box overlap in Creative inventory.
- **Crafting Table & Recipe Interaction Polish (`src/ui.js`, `style.css`):** Clicking any recipe in the recipe book displays ghost/phantom items in the 3x3 crafting grid if materials are missing. In Creative mode, clicking a recipe or `Fill Grid` instantly autofills the grid with 1 of each required item. In Survival mode, autofill accurately checks inventory and fills without leaving gaps.
- **Redstone Pistons & Repeaters (`src/blocks.js`, `src/textures.js`, `src/items.js`, `src/world.js`):**
  - Added `B.PISTON`, `B.STICKY_PISTON`, `B.REPEATER`, and `B.PISTON_HEAD`.
  - Added procedural textures (`piston_top`, `piston_top_sticky`, `piston_side`, `repeater`).
  - Added redstone logic: repeaters boost signals forward to 15; pistons push up to 12 blocks forward (stopping at bedrock/obsidian); sticky pistons pull blocks back on unpower.
- **Shield & Combat Blocking + Mob Variants (`src/items.js`, `src/player.js`, `src/mobs.js`, `src/models.js`):**
  - Added `I.SHIELD` with right-click active blocking. Blocks 100% of frontal attack damage, knocks back attackers, plays anvil block sounds, and incurs durability damage.
  - Added Husk (desert zombie that does not burn in sunlight), Stray (snow skeleton), and Slime mobs with dedicated procedural textures and models.
- **Native Resource Pack & Mod Loader (`rust-app/src/main.rs`):** Auto-creates `resourcepacks/` and `mods/` directories next to `fablecraft-rust.exe` with a README. Any local file overrides (textures, CSS, audio, scripts) are served directly over `app://fablecraft/` from disk.
- **All 98 Unit Tests Passing & Rebuilt:** Verified with `node --test test/*.test.mjs`, bundled with `node tools/build-web.mjs`, and compiled into `rust-app/target/release/fablecraft-rust.exe`.

### Milestone 9 — Bug Fixes & Base Logic Architecture (`src/core/`) `(date unknown)`
- **Bug Fixes:**
  - **Shield (`src/player.js`, `src/items.js`):** Fixed 180° inverted blocking angle using `lookDir()` dot product, made `I.SHIELD` non-stackable (`stack: 1`), and suppressed `_use()` while blocking.
  - **Repeater (`src/world.js`):** Replaced recursive `updateRedstone` call with single-BFS-queue `frontDir` propagation + shared `seen` set (preventing stack overflow on loops), preserved lower 2 direction bits, and handled unpowering (`powered = false`).
  - **Piston (`src/world.js`, `src/player.js`):** Added directional placement `meta` (up/down/horizontal) and fixed 12-block push overflow so the 13th solid block is never overwritten; blocked pushing into `B.PISTON_HEAD`.
  - **Stray (`src/mobs.js`):** Enabled ranged arrow AI for `stray` alongside `skeleton`.
- **Base Logic Architecture (`src/core/`):**
  - Created `EventBus` (`src/core/events.js`), `Registry` (`src/core/registry.js`), `TickQueue` (`src/core/scheduler.js`), and `createGameCore()` (`src/core/index.js`), wired into `Game.core` / `Game.events` in `src/main.js`.
  - Added `test/core.test.mjs` covering `EventBus`, `Registry`, `TickQueue`, Shield stacking, Repeater loop safety/unpowering, and Piston 12-block push limit.

### Milestone 10 — Left Hand (Off-Hand) & Procedural Texture Polish `(date unknown)`
- **Off-Hand / Left Hand (`src/player.js`, `src/keybinds.js`, `src/ui.js`, `src/main.js`, `style.css`):**
  - Added `Inventory.offhand` slot, `swapHands` keybind (`KeyF`, replacing `da0de38`'s original `KeyF` fullscreen binding while keeping `fullscreen` on `F11`), and `Player.swapHands()`.
  - Added HUD off-hand slot beside the hotbar and off-hand slot in Survival (`(77, 62)`) & Creative (`(124, 114)`) inventories with full drag/click/save persistence.
  - Enabled off-hand Shield blocking, off-hand dynamic light emission (`itemLight`), off-hand block/item use fallback, and first-person left-hand 3D rendering in `_drawHand()`.
- **Procedural Texture Polish (`src/textures.js`):** Enhanced `stone` strata and `cobblestone` bevel/mortar contrast.

### Milestone 11 — Dynamic Seasons, Weather Hazards, 3D Isometric Diorama Map & Bestiary Journal `(date unknown)`
- **Dynamic Seasons (`src/world.js`, `src/renderer.js`, `src/main.js`):** Added 4-season cycle (`Spring`, `Summer`, `Autumn`, `Winter`) every 3 in-game days (plus `/season <spring|summer|autumn|winter|auto>`), applying sky/fog tint shifts, autumn falling leaf particles, winter snow precipitation, and seasonal crop growth rates (`1.4x` to `0.45x`).
- **Weather Hazards & Sheltering (`src/world.js`, `src/player.js`, `src/mobs.js`, `src/main.js`):** Added real thunderbolt `strikeLightning(x, z)` igniting flammable blocks and supercharging Creepers (`charged = true`, power `6`), plus exposed snow/winter blizzard movement slowdown (`0.78x`) when unsheltered (`skyLight >= 14`).
- **3D Isometric Diorama + 2D Map (`src/minimap.js`, `style.css`):** Upgraded Full Map (`N` or click minimap) with an orthographic **3D Isometric Diorama** view featuring directional sunlight, NW occlusion, exposed vertical cliff sides, depth-tinted water, 3D waypoints, 90° rotation, wheel zoom, and a toggle to 2D Top-Down view.
- **Bestiary & Discovery Journal (`src/journal.js`, `src/keybinds.js`, `src/ui.js`, `src/player.js`, `src/main.js`):** Added `KeyJ` Journal UI tracking visited Biomes, encountered/defeated Mobs (stats & tips), discovered Structures, and crafted Recipes, persisted in `meta.journal`.
- **Quit Game Button (`src/ui.js`, `src/main.js`, `rust-app/src/main.rs`):** Added `Quit Game` on the Title Screen sending `'quit'` over IPC to `ControlFlow::Exit`.

### Milestone 12 — Open Book Fix, Resource Pack Texture Integration (`textures/`) & New Blocks/Items `(date unknown)`
- **Open Book Layout Fix (`style.css`):** Fixed sideways flex overflow in `.book-page` by enforcing `flex: 1 1 50%; width: 50%; min-width: 0; max-width: 50%;` and `overflow-wrap: anywhere` on `.book-body`/`.book-stats`.
- **Resource Pack PNG Loader (`rust-app/src/main.rs`, `src/textures.js`, `src/renderer.js`, `src/main.js`):** Added user folder pack loading via `loadFolderPack()` + `Renderer.reloadTextures()` to hot-swap custom block/item PNG textures live onto the WebGL `TEXTURE_2D_ARRAY` and UI icon cache.
- **New Blocks & Items (`src/blocks.js`, `src/items.js`, `src/textures.js`):** Added `Amethyst Block`, `Deepslate`, `Block of Copper`, `Basalt`, `Cherry Planks`, `Bamboo Planks`, `Barrel`, `Lantern` (light `15`), `Prismarine`, `Campfire` (light `15`), `Amethyst Shard`, `Copper Ingot`, `Baked Potato`, and `Beetroot` with crafting recipes and Creative palette entries.

### Milestone 13 — Procedural Cloud Layer & Color Correction (`2026-11-29`)
- **Smooth Clouds (`src/renderer.js`):** Replaced blocky cloud slab geometry with a smooth 256×256 Perlin `cloudTex` sky layer.
- **Color Correction (`src/options.js`, `src/renderer.js`, `src/ui.js`):** Added `colorExposure`, `colorContrast`, `colorSaturation`, and `colorWarmth` sliders and fragment-shader grading uniforms.

### Milestone 14 — FerriteCore-Inspired FPS & GC Optimizations (`2026-11-29`)
- **O(1) Chunk Column Heightmap (`src/world.js`):** Added lazy `Uint8Array(256)` `Chunk.hmap` (`255` = dirty sentinel) invalidated in `setBlock()`, making `World.topSolidY(x, z)` O(1).
- **Zero-Allocation Render Buffers (`src/renderer.js`):** Pre-allocated `Float32Array` scratch vectors (`_targetZ`, `_targetFog`, `_cloudCol`, `fogColor`, `zenith`, `fog`, `sunset`, `sunDir`) in `Renderer.begin()` and `drawClouds()`.

### Milestone 15 — Mod Menu, Resource Packs, Shader Packs & Better 3D Books (`2026-11-29`)
- **Mod Menu (`src/mods.js`, `src/ui.js`, `test/mods.test.mjs`):** Added `Mods (10)...` screen on Title & Pause menus with search, category tabs (`All`, `Performance`, `Visual`, `Gameplay`, `UI`), and live toggles (`modBetterBooks`, `modSeasons`, `modWeather`, `showMinimap`).
- **Resource Packs & Shader Packs (`src/ui.js`, `src/textures.js`, `src/main.js`):** Added Resource Packs screen (toggle `Punched's Better Fresher 3D Books`, `MossCraft Procedural Classic`, plus `Load Pack Folder...` via `loadFolderPack` and `resetTextures()`) and Shader Packs screen (`Off` / `Vanilla Plus` / `Cinematic` × `Low/Med/High` + `Color Correction...`).
- **Punched's Better 3D Books (`src/renderer.js`, `style.css`):** Added multi-part 3D voxel book model (`_initBook3D` / `_book3dMesh`) with stitched leather cover, ribbed spine, gold clasp, recessed pages, and crimson ribbon for `I.BOOK`, plus 3D cover styling on `.book-cover.book-3d`.

### Milestone 16 — Open-Book Settings Journal & Crisp Pixel Font (`2026-11-29`)
- **Open-Book Options (`src/ui.js`, `style.css`):** Converted `showOptions` to the same two-page `.book-cover` / `.book-spread` interface as `showJournal`, with stone-brick + dirt frame, beveled dark stone tabs, grey-highlighted list items, black-track scrollbar, and `bookPop` fade.
- **Pixel Font Sharpness (`style.css`):** Added `button, input { font-family: inherit; -webkit-font-smoothing: none; font-smooth: never; font-synthesis: none; }` and removed CSS `scale()` transforms on book animations so `FablePixel` stays razor-sharp.

### Milestone 17 — REI-Inspired Item & Block Knowledge (`2026-11-29`)
- **Knowledge Engine (`src/item_info.js`, `test/item_info.test.mjs`):** Added `getItemKnowledge(id, dmg)` and `getItemCategory(id)` computing `fablecraft:<key>`, category, hardness/tool/tier, attack/armor/food/durability, block/held light, fuel capacity, and cached crafting/smelting sources & uses.
- **Tooltips & Codex (`src/ui.js`, `style.css`):** Wired rich REI-style metadata into `_tooltip()` (with viewport clamping) and `Journal → Recipes`.

### Milestone 18 — 900+ Procedural Blocks & Variations (`967` Total) + Lantern & Partial-Block Fixes (`2026-11-29`)
- **2,048-Block Engine & `v2` Saves (`src/blocks.js`, `src/items.js`, `src/world.js`, `src/worldgen.js`, `src/mesher.js`, `src/save.js`):** Raised `BLOCK_CAP = 2048`, upgraded chunk/mesher arrays to `Uint16Array`, and added `rle16`/`unrle16` (`v2`) with automatic `v1` 8-bit save migration.
- **Extended Block Catalog (`src/blocks_mc.js`, `test/blocks_900.test.mjs`):** Added `732` procedural blocks & variations (IDs `240..971`; total `967` blocks including Air `0`, `966` non-air, `5` ID gaps `[82, 93, 94, 95, 239]`, `892` texture layers), rendered procedurally with `_paintProceduralFallback`.
- **3D Lantern, `SH.BOX` & Texture Fixes (`src/blocks.js`, `src/mesher.js`, `src/textures.js`, `src/main.js`, `src/ui.js`):** Added `SH.LANTERN`, `SH.WALL`, `SH.PANE`, `SH.CARPET`, `SH.TRAPDOOR`, `SH.PRESSURE_PLATE`, `SH.BUTTON`, `SH.CHAIN`, and `SH.BOX` (custom model bounds for `enchanting_table`, `anvil`, `bell`, `dirt_path`, `end_portal_frame`, `stonecutter`, `cake`, etc.). Fixed missing procedural entries, leaf `cutout: 1` flags, `observer`/`dispenser`/`dropper` front faces, and `imageSmoothingEnabled = false`.

### Milestone 19 — Sandboxed JavaScript Mod API (`apiVersion: 1`) (`2026-11-29`)
- **Schema, ID Stability & Missing Block (`src/modschema.js`, `src/blocks.js`, `src/items.js`, `src/mesher.js`, `src/textures.js`, `src/worker.js`):** Added `validateManifest` (`MOD_API_VERSION = 1`), `validateModRelPath` (blocking traversal/absolute/backslash paths), `ModIdTable` mapping `modid:block` to free IDs below `BLOCK_CAP` persisted in `meta.modBlocks`, and `B.MISSING_BLOCK` (`239`) with magenta/black checkerboard texture fallback. Added `{ type: 'registry', snapshot }` worker sync and `applyRegistrySnapshot()`. Raised `ITEM_CAP = BLOCK_CAP + 1024`.
- **Sandboxed Runtime & Budgets (`src/modapi.js`, `src/main.js`, `src/player.js`, `src/mobs.js`, `docs/MODDING.md`, `test/modapi.test.mjs`):** Built `ModManager` + `buildModWorkerSource` / `createModSandboxHost` stripping/blocking `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `importScripts`, `navigator`, `eval`, and `Function`; enforcing `50 ms` load / `5 ms` tick budgets, declared permissions, `32`-block `setBlock` radius / per-tick rate limits, and `64 KiB` per-mod storage (`meta.mods[modid]`). Wired `EventBus` emits for all 10 mod events including cancellable `block:break` and `block:place`, integrated slash commands, added Mod Menu folder-mod status/permissions/reload UI (`src/ui.js`), added safe `mods/` listing & `app://fablecraft/mods/` protocol handling in `rust-app/src/main.rs`, and shipped examples in `mods/examples/hello` and `mods/examples/ruby`.

### Milestone 20 — Photo Mode & Cinematic Camera (`2026-11-29`)
- **Free Camera & Keyframe Paths (`src/photomode.js`, `src/keybinds.js`, `src/options.js`, `src/mods.js`, `src/controller.js`, `src/main.js`):** Added `photomode` keybind (`KeyP`), smooth per-frame free-fly (`WASD+Space/Shift`, mouse look, wheel speed, `Q/E` roll, `Z/X` FOV `15–110`), `Freeze World`, `Cam Chunks`, exact player/world restore on exit (unless `Apply Env`), Catmull-Rom position + quaternion slerp rotation + linear FOV path evaluator (`Enter`/`Backspace`/Play/Loop/scrubber), sanitized versioned JSON import/export (`meta.cameraPaths`), gamepad bindings, and `modPhotoMode` Mod Menu toggle.
- **Depth of Field, SSAA Capture & Overlay UI (`src/gfx/glsl/post.js`, `src/gfx/pipeline.js`, `src/renderer.js`, `src/ui.js`, `style.css`, `test/photomode.test.mjs`):** Added `#ifdef SHADER_DOF` 12-tap bokeh disc blur sampling `RenderTargets.scene.depth` (`ShaderPipeline.setDof()`, active even when `shaderTier === 'off'` if DoF is enabled; zero overhead when off), Click-to-Focus raycast picker (`pickFocusAt`), 1x/2x/4x supersampled PNG + optional transparent sky capture (`capturePhoto`), and composition guide overlays (`thirds`/`spiral`/`cross`).

### Milestone 21 — MossCraft Rebrand, Zero-Copyright Procedural Assets & Hot-Path Optimizations (`2026-11-29`)
- **100% Original Assets (`src/textures.js`, `src/mods.js`, `src/options.js`, `src/ui.js`, `rust-app/src/main.rs`, `test/blocks_900.test.mjs`):** Removed all copyrighted asset loaders, `mc-tex/` HTTP routes, `packMcTex`, and `vanilla-mc` entries. Added `_pickMatColor` + `_paintProceduralFallback` in `src/textures.js` to procedurally paint rich original 16×16 textures for all 900+ block definitions while preserving user-selected `Load Pack Folder...` support.
- **Chunk / Mesher / Noise / Renderer Optimizations (`src/world.js`, `src/mesher.js`, `src/renderer.js`, `src/noise.js`, `src/textures.js`):**
  - Pooled 9-chunk neighbor cache `_ngrid` (`324 -> 9` Map lookups per mesh) and `_qs`/`_qb` scratch arrays in `src/world.js`, plus `_streamDirty`/`_urgentDirty` idle-frame tracking (re-dirtied cleanly on chunk edits, worker arrivals, player chunk changes, and `setRenderDist`).
  - Eliminated temporary JS array literal allocations in `src/mesher.js` (`QUNIT_UV`, `setQp`, `setQuv`, bitwise `| 0` packing in `P`/`UV`), hoisted `g2`/`g3` outside `Perlin.noise2`/`noise3` (`src/noise.js`), pooled `_packTmp` in `buildArrayData()` (`src/textures.js`), and reused `this.visible` (`length = 0`) + radial-first culling in `Renderer.drawTerrain()` (`src/renderer.js`).

---

## 5. Known Gotchas for Future Agents
1. **Never pass `MessageChannel` 0ms loops or `--disable-gpu-vsync` in `rust-app/src/main.rs`:** It floods the WebGL2 swapchain (1000+ FPS) and causes severe input lag and UI starvation.
2. **Always check `if (!this.world || this.inWorld || this.loading) return;` after `pollGamepad` in `!this.inWorld`:** Menu actions triggered by a controller can dispose the menu world synchronously before `_menuFrame` runs.
3. **PowerShell `npm` blocked:** Always use `node --test`, `node tools/build-web.mjs`, and `cargo +stable-x86_64-pc-windows-gnullvm build --release`.
4. **Rust + Scriptable Mods:** Keep gameplay, rendering, and future animation/mod scripting in JS (`src/models.js` / `src/blocks.js`); use `rust-app/` as the native WebView2 + filesystem/IPC shell.
5. **Block ID Capacity (`BLOCK_CAP = 2048`):** Never hardcode `256` for block ID checks or `Uint8Array` for chunk block buffers; import `BLOCK_CAP` from `src/blocks.js`, use `Uint16Array` for chunk blocks, and run `node tools/build-web.mjs` before building the native Rust shell when blocks change.
6. **`Chunk.hmap` Sentinel (`255`):** `Chunk.hmap` uses `Uint8Array(256)` with `255` as the uncomputed/dirty sentinel; this is safe only while `WH <= 254` (currently `WH = 128`). If `WH` is ever raised to `>= 256`, switch `hmap` to `Uint16Array` or a separate dirty bitset.
7. **Worker Block Registry Sync (`applyRegistrySnapshot`):** Terrain generation and chunk meshing run in `src/worker.js` using worker-local `blocks[]`/`OPAQUE`/`SHAPE` tables. Always post `{ type: 'registry', snapshot }` via `ModManager.syncToWorldWorkers()` whenever mods register or reload blocks before dispatching chunk builds.
8. **Stable Mod Namespace IDs (`ModIdTable`):** Custom mod blocks allocate numeric IDs from `computeFreeBlockStart()..< BLOCK_CAP` persisted in `meta.modBlocks` so chunks never shift IDs when mods are added, removed, or reordered; unknown IDs mesh cleanly as `B.MISSING_BLOCK` (`239`) and survive saves untouched.
9. **Photo Mode DoF & SSAA Constraints:** When `dof.enabled` is false and `shaderTier === 'off'`, `ShaderPipeline` skips offscreen passes completely (`active === false`). Enabling DoF activates `SHADER_DOF` cleanly, and `capturePhoto(scale, transparentSky)` clamps scaled dimensions to WebGL `MAX_TEXTURE_SIZE`/`MAX_RENDERBUFFER_SIZE` and always resets `_forceSize`/`_forceTransparentSky` in `finally`.

# MossCraft Features

This document catalogs MossCraft's implemented features, user workflows, partially implemented foundations, and planned targets verified against the codebase.

---

## 1. World Generation & Environment

- **Infinite Procedural Terrain (`src/worldgen.js`):** Deterministic seed-based generation of 16×128×16 chunks across multiple biomes: oceans, rivers, beaches, plains, forests, birch forests, taiga, snowy biomes, deserts, savanna, swamps, and mountains. Includes caves, lava pools, ore veins, trees, and biome-tinted grass, foliage, and water.
- **Deterministic Structures (`src/worldgen.js`):** Procedural placement of Desert Wells, Plains/Forest Mossy Ruins, and Mountain Watchtowers.
- **Dynamic Seasons (`src/world.js`, `src/renderer.js`):** 4-season cycle (`Spring`, `Summer`, `Autumn`, `Winter`) advancing every 3 in-game days (or overridden via `/season <spring|summer|autumn|winter|auto>`). Affects sky/fog color tints, autumn falling leaf particles, winter snow precipitation, and seasonal crop growth rates (`1.4×` in Spring down to `0.45×` in Winter).
- **Dynamic Weather & Hazards (`src/world.js`, `src/player.js`, `src/mobs.js`):** `clear`, `rain`, and `thunder` states with biome-aware rain/snow particles, lightning bolts (`strikeLightning`) that ignite flammable blocks and supercharge Creepers, and exposed-sky winter blizzard movement slowdown (`0.78×` when `skyLight >= 14`).
- **Fluid & Physics Simulation (`src/world.js`):** Flowing water and lava (with obsidian/cobblestone generation on contact), falling sand and gravel, primed TNT explosions, fire spread, leaf decay, sapling growth, crops, sugar cane, and cactus.

---

## 2. Blocks, Items, Crafting & Redstone

- **967 Registered Blocks (`src/blocks.js`, `src/blocks_mc.js`):** Engine capacity of `BLOCK_CAP = 2048` using `Uint16Array` chunk storage. Includes full cubes, slabs, stairs, fences, walls, panes, lanterns, chains, carpets, trapdoors, doors, pressure plates, buttons, ladders, torches, beds, chests, furnaces, crafting tables, deepslate, copper, basalt, amethyst, prismarine, cherry/bamboo planks, barrels, campfires, and custom `SH.BOX` models (enchanting table, anvil, bell, end portal frame, stonecutter, cake).
- **100+ Items & Tools (`src/items.js`):** Material-tiered tools with durability and mining-speed scaling, armor sets (leather, iron, golden, diamond), bows/arrows, buckets, bone meal, food items, and `I.SHIELD` for active combat blocking.
- **Shaped/Shapeless Crafting & Smelting (`src/items.js`, `src/ui.js`):** 2×2 inventory grid, 3×3 crafting table, and fuel-driven furnace smelting.
- **REI-Inspired Item Knowledge & Recipe Autofill (`src/item_info.js`, `src/ui.js`):** Hover tooltips display namespaced IDs (`fablecraft:<key>`), category, hardness/tool/tier, combat/armor/food/durability stats, light emission, fuel capacity, and crafting/smelting sources and uses. Clicking a recipe in the searchable Recipe Book previews ghost items or fills the crafting grid (instant fill in Creative; inventory-checked fill in Survival).
- **Redstone System (`src/world.js`, `src/blocks.js`):** Levers, stone buttons, pressure plates, redstone wire, redstone lamps, repeaters (loop-safe BFS signal boost to 15), and directional pistons / sticky pistons (pushing up to 12 blocks, stopping at bedrock/obsidian/piston heads, and pulling on unpower).

---

## 3. Player, Survival & Combat

- **Tick-Accurate Movement (`src/player.js`):** 20 TPS physics with frame interpolation—walking, sprinting (double-tap `W`, `R`, or `Ctrl`), sneaking with edge protection, jumping, swimming, ladder climbing, step-up, Creative flying, and view bobbing.
- **Survival Stats & Modes (`src/player.js`, `src/main.js`):** Health, hunger, oxygen/air, fall damage, XP, and difficulty settings. Instant switching between Survival and Creative via `F3 + F4` or `/gamemode`.
- **Off-Hand Slot & Combat (`src/player.js`, `src/ui.js`):** Dedicated off-hand slot (`KeyF` to swap hands) supporting off-hand shield blocking, off-hand dynamic held-item lighting, off-hand item/block use fallback, and first-person left-hand 3D rendering. Active shield blocking mitigates 100% of frontal attack damage, knocks back attackers, and consumes shield durability.

---

## 4. Mobs & Entities

- **Passive & Hostile Mobs (`src/mobs.js`, `src/models.js`):** Pigs, cows, sheep (shearable), chickens, zombies, husks (sunlight-immune desert zombies), skeletons, strays (snowy ranged skeletons), creepers (including lightning-charged variant), spiders, and slimes, with hazard-avoidance AI for lava and >3-block cliffs.
- **Interactive Entities (`src/mobs.js`):** Rideable boats (`I.BOAT`, `BoatEntity` with water buoyancy and steering), `ItemEntity`, `FallingBlock`, `PrimedTNT`, and arrows.

---

## 5. Rendering, Lighting & Shader Pipeline

- **WebGL2 Terrain & Sky (`src/renderer.js`, `src/mesher.js`):**
  - Smooth per-vertex lighting and 4-corner ambient occlusion across full cubes and partial `box()` geometry (slabs, stairs, snow layers).
  - 16-variant Connected Glass CTM (`glass_ctm_0..15`) with translucent coplanar culling and `depthMask(false)` to prevent Z-fighting.
  - Dynamic held-item lighting (`u_heldLight`) for torches, glowstone, lanterns, campfires, lava, and lit furnaces.
  - Biome-dependent sky zenith transitions, sunset gradients, sun/moon/stars (bob-free sky matrices), and a smooth 256×256 Perlin cloud layer.
  - Multi-part 3D voxel book model (`_book3dMesh`) when "Punched's Better Fresher 3D Books" is enabled.
- **Multi-Tier Post-Processing Pipeline (`src/gfx/`):**
  - Independent **Tiers** (`Off`, `Low`, `Medium`, `High`) controlling render scale (`0.75–1.0`), FXAA, sun shadow maps (`1024`/`2048` with PCF taps), bloom mip chains, water waves/look, and light shafts.
  - **Looks** (`Vanilla`, `Cinematic`) and live **Color Correction** sliders (`Exposure`, `Contrast`, `Saturation`, `Warmth`) in Options.
  - Automatic frame-time monitor (`src/gfx/frametime.js`) offering a lower shader tier if mean frame time exceeds 33 ms over 120 frames.

---

## 6. Photo Mode, Zoom & Video Export

- **1×–200× Smooth Zoom (`src/main.js`):** Hold `G` (rebindable `zoom` action) and scroll the mouse wheel to smoothly zoom between `1×` and `200×`, with scaled mouse sensitivity and `/zoom <fov|reset>`.
- **Photo Mode (`src/photomode.js`, `KeyP`):**
  - Free-fly camera (`WASD + Space/Shift`, drag look, wheel speed, `Q/E` roll, `Z/X` FOV `15–110`), `Freeze World`, and `Cam Chunks`.
  - Keyframe camera path editor using Catmull-Rom position interpolation, quaternion slerp rotation, and linear FOV interpolation (`Enter`/`Backspace`/Play/Loop/scrubber), with JSON path import/export persisted in `meta.cameraPaths`.
  - **Depth of Field (`SHADER_DOF`):** 12-tap bokeh disc blur with Click-to-Focus raycast picker (`pickFocusAt`), usable even when `shaderTier === 'off'`.
  - **Capture & Export:** 1×/2×/4× supersampled PNG screenshots (with optional transparent sky), composition guides (`thirds`, `spiral`, `cross`), and `MediaRecorder`-based **WebM / MP4** video clip recording plus **HTML / JSON / code** path exports.
  - **Quick Screenshot (`F2`):** Captures the live canvas directly to a PNG download.

---

## 7. UI, Controls, Gamepad & Navigation

- **Open-Book Settings & Bestiary Journal (`src/ui.js`, `src/journal.js`):** Two-page open-book interface for Options (`Esc` -> Options) and the Bestiary & Codex Journal (`KeyJ`), tracking discovered biomes, defeated/encountered mobs, structures, and recipes.
- **Minimap & Full Map (`src/minimap.js`):** Top-right live minimap plus Full Map (`KeyN` or clicking the minimap) featuring an orthographic **3D Isometric Diorama** view (90° rotation, wheel zoom, directional sunlight, 3D waypoints) and a **2D Top-Down** toggle.
- **Input & Accessibility (`src/main.js`, `src/keybinds.js`, `src/controller.js`):**
  - Keyboard & mouse with rebindable keybinds (`src/keybinds.js`) and arrow-key camera fallback.
  - Touch controls (virtual joystick, look-drag, action buttons).
  - Controllable-style gamepad support: gameplay movement/look/triggers, virtual cursor (`#gp-cursor`) with slot-hover slowdown in inventories, 6-slice radial menu (`#gp-radial`), context-aware button hints (`#gp-hints`), and dual-rumble feedback.
- **Chat & Slash Commands (`T` or `/`):** Includes `/help`, `/tp`, `/gamemode`, `/weather`, `/season`, `/time`, `/waypoint <add|list|remove>`, `/heal`, `/feed`, `/fly`, `/zoom`, `/killall`, `/locate`, `/photo`, `/gamerule`, and mod-registered commands.

---

## 8. Audio, Persistence & Modding

- **Procedural WebAudio (`src/audio.js`):** Synthesizes ambient music with reverb and tactile SFX (block breaking/placing, footsteps, combat, UI/inventory material-classified sounds via `itemSoundMat`).
- **World Persistence (`src/save.js`):** IndexedDB (`fablecraft`) storing `v2` RLE16-compressed chunks with automatic `v1` 8-bit migration, plus JSON world export/import (`fablecraft-world-v1`).
- **Resource Packs & Modding (`src/textures.js`, `src/mods.js`, `src/modapi.js`, `docs/MODDING.md`):**
  - **Resource Packs:** Load custom PNG folders live via **Load Pack Folder...** (`loadFolderPack`), or place overrides in `resourcepacks/` beside the native executable.
  - **Sandboxed JS Mod API (`apiVersion: 1`):** Isolated worker/scope execution with 50 ms load / 5 ms tick CPU budgets, declared permissions, `64 KiB` per-mod storage, cancellable events (`block:break`, `block:place`), custom blocks/items/recipes/commands, and two shipped examples (`mods/examples/hello`, `mods/examples/ruby`).

---

## 9. Important User Workflows

### Inventory & Crafting Workflow
- Press `E` to open Survival/Creative inventory.
- Drag a held stack across slots to split evenly (right-drag places 1 per slot); double-click to gather matching items; `Shift+click` (or `Shift+drag`) to quick-move stacks; `1`–`9` to swap with the hotbar; `Q` to throw hovered items; `F` to swap with the off-hand slot.
- Open the Recipe Book, click any recipe to preview ghost ingredients or click **Fill Grid** to populate the 2×2 or 3×3 grid.

### Photo Mode & Export Workflow
1. Press `P` to enter Photo Mode and toggle `Freeze World` if needed.
2. Fly with `WASD + Space/Shift`, adjust roll (`Q/E`) and FOV (`Z/X`), or click in the scene to set DoF focus.
3. Add camera keyframes (`Enter`), scrub/preview the path, and click **Capture** (1×/2×/4× PNG) or **Export** (WebM, MP4, HTML, JSON, or code).

### Mod & Resource Pack Workflow
- **Web:** Open **Mod Menu** or **Resource Packs** from the Title or Pause menu to toggle built-in mods/packs or load a local folder via **Load Pack Folder...**.
- **Native Windows (`rust-app/`):** Place mods in `mods/<modid>/` and texture/CSS/audio overrides in `resourcepacks/` next to `fablecraft-rust.exe`.

---

## 10. Implementation Status Breakdown

| Status | Area | Details |
| :--- | :--- | :--- |
| **Completed** | Core Voxel Engine | 20 TPS simulation, worker chunk gen/meshing, 967 blocks, fluids, redstone, seasons, weather, structures, mobs, survival/creative modes. |
| **Completed** | Rendering & Photo Mode | WebGL2 renderer, smooth AO, CTM glass, 4-tier shader pipeline, DoF, SSAA PNG & WebM/MP4/HTML/JSON export, 1×–200× zoom. |
| **Completed** | UI, Controls & Saves | Open-book UI, Bestiary Journal, 3D/2D map, keyboard/mouse/touch/gamepad, IndexedDB `v2` RLE16 + JSON export/import. |
| **Completed** | Sandboxed Mod API | `apiVersion: 1` manifest validation, worker isolation, CPU/storage budgets, `ModIdTable`, example mods. |
| **Partial / Base** | `src/anim.js`, `src/texarch.js`, `src/gfx/shaderpack.js` | Foundational animation keyframe/bone classes, `pack.mcmeta`/flipbook parsers, and shader pack manifest/uniform contracts are implemented and unit-tested, providing extensibility bases for custom packs. |
| **Partial / Stub** | `rust-engine/` | Contains only `Cargo.lock`; active native desktop host is `rust-app/` (`tao` + `wry`). |
| **Planned** | Mobile / PWA Shells | `tools/build-web.mjs` notes Capacitor Android/iOS shells and PWA packaging as future targets for `dist/web/`. |

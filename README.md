# MossCraft

A from-scratch open-world voxel sandbox that runs entirely in the browser.
No external assets and no libraries: every texture, model skin, sound effect, the music
and even the pixel font are generated in code at startup.

## Play

```bash
node server.js        # then open http://localhost:8080
```

Any static file server works too (e.g. `python3 -m http.server`). The game uses ES modules
and web workers, so it must be served over http(s) rather than opened from `file://`.

For a version that is one self-contained HTML file (it opens straight from disk):

```bash
node tools/build-single.mjs   # writes dist/mosscraft.html
```

## Controls

| Key | Action |
| --- | --- |
| `W A S D` | Move |
| `Space` | Jump / swim up (double-tap to fly in Creative) |
| `Left Shift` | Sneak / fly down |
| Double-tap `W`, `R` or `Ctrl` | Sprint |
| Left / right mouse | Mine & attack / place & use |
| Middle mouse | Pick block |
| `1`-`9`, scroll | Hotbar |
| `E` | Inventory (2x2 crafting, armor) |
| Arrow keys | Turn the camera (also works when the mouse cannot be captured) |
| `Q` | Drop item |
| `T` or `/` | Chat & commands (`/help`) |
| `F1` / `F3` / `F5` | Hide HUD / debug overlay / third-person camera |
| `F` | Fullscreen |
| `Esc` | Pause menu |

Inventory screens support intuitive stack management: drag a held stack across slots to split it evenly
(right-drag places one per slot), double-click to gather matching items, shift-click to move
stacks (hold shift and drag to move several), `1`-`9` to swap with the hotbar, `Q` to throw the
hovered item out, and click outside the window to drop what you are holding.

## What's in it

- Infinite terrain: oceans, rivers, beaches, plains, forests, birch forests, taiga, snowy
  biomes, deserts, savanna, swamps and mountains, with caves, lava, ores and biome-tinted
  grass, foliage and water.
- Survival and Creative modes: health, hunger, air, fall damage, XP, armor, tools with
  durability and material-based mining speeds; saving and loading of multiple worlds (IndexedDB).
- Tick-accurate movement physics (20 TPS with interpolation): walking, sprinting, sneaking
  with edge protection, jumping, swimming, ladders, step-up, flying, view bobbing.
- Sky and block lighting with smooth lighting and ambient occlusion, day/night cycle, sun,
  moon, stars, sunsets, clouds, fog and underwater effects.
- Flowing water and lava (with obsidian/cobblestone generation), falling sand and gravel,
  TNT and explosions, fire, leaf decay, growing saplings, crops, sugar cane and cactus.
- 110+ blocks including slabs, stairs, fences, doors, ladders, torches, beds, chests,
  furnaces and crafting tables; 100+ items; shaped and shapeless crafting, smelting.
- Mobs with AI and procedurally generated sounds: pigs, cows, sheep (shearable), chickens,
  zombies, skeletons (with arrows), creepers and spiders. Bows, buckets, bone meal, farming.
- Voxel sandbox GUI: title screen with live panorama, world list, options, inventory,
  crafting, furnace, chest and creative screens, chat with commands, debug overlay.

## Layout

```
index.html, style.css   page shell and GUI styling
server.js               tiny static server
src/main.js             game loop, input, camera, commands
src/world.js            chunks, lighting updates, fluids, block ticks, explosions, ray casts
src/worldgen.js         terrain, biomes, caves, ores, trees (runs in workers)
src/mesher.js           chunk meshing with smooth lighting (runs in workers)
src/renderer.js         WebGL2 renderer
src/textures.js         procedural pixel art for all blocks and items
src/player.js           player physics, survival stats, mining, placing, item use
src/mobs.js, models.js  entities, mob AI, box models and skins
src/ui.js, font.js      GUI and the generated pixel font
src/audio.js            synthesised sound effects and music
src/save.js             world persistence
```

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
| `2026-11-29` | 6 | [`276d57b`](https://github.com/sohmkaviskar/mosscraft/commit/276d57b8d6e0275d2e0a828f931e837e4765fd12) docs: refresh activity heatmap<br>[`fa2d70b`](https://github.com/sohmkaviskar/mosscraft/commit/fa2d70b4e64d0a577c4a1ae17201404a3bd49800) feat: add mp4/html/code/json video export, connected glass CTM, stutter & mouse fixes, and fullscreen map<br>[`83a01e6`](https://github.com/sohmkaviskar/mosscraft/commit/83a01e60ae5228dcf205499f990b0e45e967f729) docs: add GitHub-style activity heatmap and hoverable changelog to README<br>[`cebd10a`](https://github.com/sohmkaviskar/mosscraft/commit/cebd10a3245b040b4c5ee225e8aab3c4ec368650) chore: remove .kiro spec folder and ignore it<br>[`5a897a2`](https://github.com/sohmkaviskar/mosscraft/commit/5a897a22b023073dc4f27c54707878000d57e6ab) fix: use input.action('zoom') in Game.render<br>[`dd64767`](https://github.com/sohmkaviskar/mosscraft/commit/dd64767a02009170401fb6a4f91fb97af4812693) feat: add texture architecture, 3D geometry, animation & shader bases, video export, G zoom, and commands |
| `2026-11-28` | 1 | [`4cf3809`](https://github.com/sohmkaviskar/mosscraft/commit/4cf3809270abb172f86d29ffc75195a6126ff275) feat: add shader pipeline, photo mode, sandboxed mod API, 100% procedural textures, and optimizations |
| `2026-11-27` | 1 | [`3676d86`](https://github.com/sohmkaviskar/mosscraft/commit/3676d86f703cdc3eb3a9dc485db65990810f9feb) feat: expand engine to 2048 blocks, core event bus, controller, journal, and audio overhaul |
| `2026-11-26` | 1 | [`b4b34cb`](https://github.com/sohmkaviskar/mosscraft/commit/b4b34cb2d1eb642131f699f35bcb1908f571a462) chore: setup native Rust/Electron shells, build tools, and MossCraft docs |
| `2026-10-09` | 1 | [`da0de38`](https://github.com/sohmkaviskar/mosscraft/commit/da0de38697694bd6d035aaf645a3c18f30089f9f) FableCraft: from-scratch voxel sandbox for the browser |

</details>
<!-- ACTIVITY:END -->

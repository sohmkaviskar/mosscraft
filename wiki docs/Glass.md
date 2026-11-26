# Connected Textures (CTM) - OptiDocs

**Source:** https://optifine.readthedocs.io/ctm.html  
**File Location:** `/assets/minecraft/optifine/ctm/**/*.properties`  
**Video Settings:** Video Settings > Quality > Connected Textures (OFF / Fast / Fancy)

Connected Textures (CTM) connects matching blocks together, making them appear unified. Different types of connected texture methods are available with different requirements and restrictions.

---

## General Properties

These properties apply to all CTM methods.

### `method`
* **Type:** String
* **Required:** Yes
* **Values:**
  * `ctm`: Standard 8-way method, 47 tiles.
  * `ctm_compact`: Compact 8-way method, uses 5 tiles. Cannot be combined with any overlay method.
  * `horizontal`: Connect to blocks on left and right only.
  * `vertical`: Connect to blocks above and below only.
  * `horizontal+vertical`: Connect horizontally, then connect vertically.
  * `vertical+horizontal`: Connect vertically, then connect horizontally.
  * `top`: Connect to block above only.
  * `random`: Pick a tile at random.
  * `repeat`: Repeat a fixed pattern over large areas.
  * `fixed`: Use a single fixed tile, equivalent to `random` with only one tile.
  * `overlay`: Overlay for block transitions, uses 17 tiles.
  * `overlay_ctm`: Overlay variant of `ctm` method.
  * `overlay_random`: Overlay variant of `random` method.
  * `overlay_repeat`: Overlay variant of the `repeat` method.
  * `overlay_fixed`: Overlay variant of `fixed` method.

> **Note:** The `overlay` method can be combined with other methods if it comes *before* the other methods in alphabetical order.  
> **Warning:** The `ctm_compact` method cannot be combined with any overlay method.

### `tiles`
* **Type:** List of strings
* **Values:** Space-separated tile IDs
* **Required:** Yes

List of replacement tiles to use. Different methods require a different number of tiles (from 1 up to 47). Each tile must be a separate PNG image, just like terrain and item textures.

Tiles can be specified in several ways:
* `name` → `name.png`
* `name.png` → `name.png`
* `8-11` → `8.png`, `9.png`, `10.png`, `11.png`
* `<skip>` → Skip this tile, continue with next CTM properties.
* `<default>` → Use the default texture for that block/tile.
* `full/path/name.png` → `full/path/name.png`

In all cases except the full path, the PNG file must be in the same directory as the `.properties` file itself. Formats can be mixed and matched (e.g., `tiles=0-4 5 some/other/name.png`).

> **Important:** The `overlay` methods may use `<skip>` for empty tiles to be skipped, but cannot use `<default>`.

**Tile Index Ordering:**
* Zero-indexed (starts from `0`) and ordered *after* expansion. For example, `0 1 3-5 6` counts as 7 tiles, not 4.
* Index ordering is independent of the tile names. Example for `1 2 3 0 name 30-35`:

| Tile index | Tile name |
| :--- | :--- |
| 0 | 1 |
| 1 | 2 |
| 2 | 3 |
| 4 | 0 |
| 5 | name |
| 6 | 30 |
| 7 | 31 |
| 8 | 32 |
| 9 | 33 |
| 10 | 34 |
| 11 | 35 |

### `matchTiles`
* **Type:** List of strings
* **Values:** Space-separated tile IDs
* **Optional:** Yes

List of tiles this method should apply to. Multiple `.properties` files can refer to the same block/tile and are processed in alphabetical order by filename. All tile-based entries are checked before block ID-based ones; the first match wins.

### `matchBlocks`
* **Type:** List of strings
* **Values:** Space-separated block IDs
* **Default:** Implied from filename
* **Optional:** Yes

List of blocks this method should apply to.
* Vanilla Minecraft: use its name in `textures/block` (e.g., `matchBlocks=dirt`).
* Modded blocks: include namespace (e.g., `matchBlocks=botania:blazeblock`).
* CTM output tiles: use full path (e.g., `matchBlocks=optifine/ctm/mygrass/1.png`).

**Block Format:** `[namespace:]name[:property1=value1,value2...:property2=value1,value2...]`
* Short name: `oak_stairs`
* Full name: `minecraft:oak_stairs`
* Full name + properties: `minecraft:oak_stairs:facing=east,west:half=bottom`

If omitted and applicable, inferred from filename: `~/ctm/xxx/block_<name>.properties` ⇒ `matchBlocks=<name>`.

### `connect`
* **Type:** String
* **Values:** `block`, `tile`, or `state`
* **Default:** `block` for blocks, `tile` for tiles
* **Optional:** Yes

Conditions under which two adjacent blocks should connect:
* `block`: Connect if this block's name == neighbor block's name.
* `tile`: Connect if this block's tile texture == neighbor tile's texture.
* `state`: Connect if this block's full state (block + properties) == neighbor block's state.

### `faces`
* **Type:** List of strings
* **Values:** Any of `bottom`, `top`, `north`, `south`, `east`, `west`, `sides`, or `all`
* **Optional:** Yes

Limit CTM to certain faces of the block (works regardless of shape):
* `bottom`: Bottom face (negative Y)
* `top`: Top face (positive Y)
* `north`: North face (negative Z)
* `south`: South face (positive Z)
* `east`: East face (positive X)
* `west`: West face (negative X)
* `sides`: Shorthand for `north south east west`
* `all`: All sides

> **Note:** If the block has the `axis` block state property, the face to check is appropriately rotated.

### `biomes`
* **Type:** List of strings
* **Values:** Space-separated biome IDs (modded biomes supported)
* **Optional:** Yes

Biome restrictions. If the first character is `!`, the whole list is inverted:
```properties
biomes=!jungle deep_ocean birch_forest
```
Matches any biome that is *neither* Jungle, Deep Ocean, nor Birch Forest.
> **Note:** Prefixing each individual biome name with `!` does nothing.

### `heights`
* **Type:** List of integers or integer ranges
* **Optional:** Yes

Height restriction (no limit by default).

### `minHeight` / `maxHeight`
* **Type:** Integer
* **Optional:** Yes

Legacy properties for `heights`.

### `name`
* **Type:** String
* **Optional:** Yes

Connect to containers which bear this name. Only applies to blocks that can be named (e.g., Beacon, Brewing Stand, Enchanting Table, Furnace, Dispenser, Dropper, Hopper, Command Blocks).

---

## Method Properties

### `ctm`: Standard 8-way
*Implies `method=ctm`.*
> **Important:** The 47th tile is unused (marked in black on templates).

* **`tiles`** *(Required, List of strings)*: Space-separated 47 tile IDs to use when connecting.
* **`innerSeams`** *(Optional, Boolean, Default: `false`)*: Whether to show seams on inner edges when connecting to adjacent blocks.

### `ctm_compact`: Compact 8-way
*Implies `method=ctm_compact`.*

* **`tiles`** *(Required, List of strings)*: Space-separated 5 tile IDs to use when connecting.
* **`innerSeams`** *(Optional, Boolean, Default: `false`)*: Whether to show seams on inner edges when connecting to adjacent blocks.
* **`ctm.<N>`** *(Optional, Integer)*: Compact CTM tile replacement. Allows defining a replacement tile for a specific CTM case where `<N>` is the index from the full 47-tile `ctm` template (`0` to `46`). Allows defining more than 5 tiles for special-case overrides.

### `horizontal`: Horizontal Only
*Implies `method=horizontal`.*
* **`tiles`** *(Required, List of strings)*: Space-separated 4 tile IDs.

### `vertical`: Vertical Only
*Implies `method=vertical`.*
* **`tiles`** *(Required, List of strings)*: Space-separated 4 tile IDs.

### `horizontal+vertical`: Horizontal then Vertical
*Implies `method=horizontal+vertical`.*
* **`tiles`** *(Required, List of strings)*: Space-separated 7 tile IDs.

### `vertical+horizontal`: Vertical then Horizontal
*Implies `method=vertical+horizontal`.*
* **`tiles`** *(Required, List of strings)*: Space-separated 7 tile IDs.

### `top`: Top Face Only
*Implies `method=top`.*
* **`tiles`** *(Required, String)*: The single tile ID to use when connecting.

### `random`: Random Connect
*Implies `method=random`.*

* **`tiles`** *(Required, List of strings)*: Space-separated tile IDs (any length).
* **`weights`** *(Optional, List of integers)*: Weights applied to random choices. Weights do not need to sum to any specific value (e.g., `tiles=1 2 3 4`, `weights=10 1 10 5` gives tiles 1 and 3 ~38% each).
  * If fewer weights than tiles: missing weights default to the average of defined weights.
  * If more weights than tiles: extra weights are ignored.
* **`randomLoops`** *(Optional, Integer, `0`–`9`, Default: `0`)*: Repeats the random function to increase randomness and make different textures use different patterns.
  > **Warning:** High `randomLoops` values may decrease chunk loading speed.
* **`symmetry`** *(Optional, String, Default: `none`)*: Applies to standard 6-sided blocks only (e.g., dirt, glass; not fences).
  * `none`: All 6 faces are textured independently.
  * `opposite`: 2-way symmetry; opposing faces share a texture.
  * `all`: All 6 faces share the same texture.
* **`linked`** *(Optional, Boolean, Default: `false`)*: If `true`, OptiFine uses the same random seed for all blocks in a contiguous column (e.g., top and bottom halves of tall grass). Requires multiple `.properties` files with `linked=true`, the same number of replacement textures, and the same weights.
  ```properties
  # Example: double_plant_top.properties
  method=random
  tiles=grass_top1 grass_top2 grass_top3
  weights=1 2 3
  ```

### `repeat`: Repeated
*Implies `method=repeat`.*

* **`width`** *(Required, Integer)*: Width of the repeating pattern.
* **`height`** *(Required, Integer)*: Height of the repeating pattern.
* **`tiles`** *(Required, List of strings)*: Space-separated tile IDs. Count must equal `width * height`.

### `fixed`: One Texture
*Implies `method=fixed`.*

* **`tiles`** *(Required, String)*: Single tile ID to use.

### `overlay`: Texture Atop
*Implies `method=overlay`.*
> **Important:** 17th, 18th, 19th, and 20th tiles are unused.

* **`tiles`** *(Required, List of strings)*: Space-separated tile IDs or `<skip>`. Cannot use `<default>`.
* **`connectTiles`** *(Optional, List of strings)*: Connect only to blocks using the specified tile IDs.
* **`connectBlocks`** *(Optional, List of strings)*: List of block IDs to connect to.
* **`tintIndex`** *(Optional, Integer, Default: `-1`)*: Tint index to use for the tile texture (`-1` disables tinting).
* **`tintBlock`** *(Optional, String)*: Block ID used for tile texture tinting.
* **`layer`** *(Optional, String, Default: `cutout`)*: Render layer for the overlay texture:
  * `cutout`: Transparent textures with mipmaps.
  * `translucent`: Translucent textures with mipmaps.

---

## External Links & Metadata
* **External Resource:** Ewan Howell's CTM Converter
* **Documentation Repo:** https://gitlab.com/whoatemybutter/optifinedocs
* **Last Updated:** February 9, 2026 (Commit `83d482c3`)
* **License:** CC0 (Public Domain)

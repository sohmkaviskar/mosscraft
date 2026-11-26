# Light – Minecraft Wiki

> **Source:** https://minecraft.fandom.com/wiki/Light  
> *Note: This article is about the game mechanic. For the block called "Light" in Java Edition and "Light Block" in Bedrock Edition, see Light Block.*

**Light** (or **lighting**) in *Minecraft* affects visibility, mob spawning, and plant growth. There are three aspects of *Minecraft*'s lighting system: **light level**, **internal light level**, and **rendered brightness**.

---

## 1. Light Level

Light levels can be found on the debug screen in *Java Edition*. Light may come from two sources: the **sky** and **certain blocks**. There are 16 light levels, specified by an integer from `0` (minimum) through `15` (maximum).

### Block Light

Block light comes from light-emitting blocks and spreads using a **flood fill** algorithm.

The block light level decreases by `1` for each meter (block) of **taxicab distance** from the light source along each of the 3 coordinate axes. Diagonally, the light level decreases by the sum of the distances along each axis:

* If a torch (light level 14) is placed on the floor, adjacent floor blocks in all four cardinal directions have a light level of **13**, while diagonal blocks have a light level of **12** (`14 - 1 south - 1 east`).
* If a torch (light level 14) is placed on a wall one block above the floor, the floor block one block southeast and below the torch has a light level of **11** (`14 - 1 south - 1 east - 1 down`).

On a flat surface, this produces a **diamond-shaped pattern** of illumination around the light source.

* **Bedrock Edition:** Light-filtering blocks can reduce more than 1 level of block light.
* **Java Edition:** Certain block shapes have directional opacity when calculating lighting: pistons, daylight detectors, enchanting tables, farmland, lecterns, stonecutters, dirt paths, snow, end portal frames, slabs, and stairs. For example, dirt paths prevent light from propagating downward, while allowing it in other directions.

### Sky Light

The sky light level for blocks exposed to broad daylight is **15**. Sky light spreads to darker areas using a flood fill algorithm. Sky light is **not** reduced at night; rather, mob spawning is determined by internal light values.

* **Opaque blocks** prevent the spread of sky light.
* **Transparent blocks** (such as glass and iron bars) have no effect on sky light level.
* **Light-filtering blocks** reduce the spread of sky light.

**Propagation rules:**
* When sky light of level `15` spreads **downward** through a transparent block, the level remains `15`.
* When it spreads **horizontally or upward**, it decreases by `1` light level.
* When it spreads through a **light-filtering block**, it attenuates by specific light levels.
* Sky light with a level **less than 15** spreads like block light—attenuating by 1 for each adjacent block (including top and bottom) until it reaches `0`.

*(In Java Edition, the same shaped blocks listed under Block Light also have directional opacity for sky light.)*

### Light-Filtering Blocks

#### Java Edition
All of the following blocks decrease **sky light** by `1` level (and do not affect block light):

* Water
* All transparent waterlogged blocks
* Bubble Column
* Ice & Frosted Ice
* Cobweb
* Leaves
* Slime Block & Honey Block
* Monster Spawner
* Lava
* Beacon
* End Gateway
* Chorus Plant & Chorus Flower
* Shulker Box

#### Bedrock Edition
Light-filtering blocks can reduce both block and sky light by the following amounts:

| Block | Amount of Decrease |
| :--- | :---: |
| Beacon | 14 |
| Anvil, Hopper, Brewing Stand, Cauldron, Ice, Frosted Ice | 3 |
| Water | 2 |
| Cobweb, Leaves, Powder Snow, Slabs (except double slabs) | 1 |

### Light-Emitting Blocks

| Light Level | Blocks |
| :---: | :--- |
| **15** | Beacon, Conduit, End Gateway, End Portal, Fire, Four waterlogged Sea Pickles, Froglight, Glowstone, Jack o'Lantern, Lantern, Lava, Lava Cauldron, Lit Campfire, Lit Redstone Lamp, Respawn Anchor (fully charged), Sea Lantern, Shroomlight |
| **14** | Colored Torches *(Edu & BE)*, Cave Vines with berries, End Rod, Torch, Underwater Torch *(Edu & BE)* |
| **13** | Blast Furnace (lit), Furnace (lit), Smoker (lit) |
| **12** | Four lit Candles, Glowing Obsidian *(Edu & BE)*, Three waterlogged Sea Pickles |
| **11** | Nether Portal, Respawn Anchor (3/4 charged) |
| **10** | Crying Obsidian, Lit Soul Campfire, Soul Fire, Soul Lantern, Soul Torch |
| **9** | Three lit Candles, Lit Deepslate Redstone Ore, Lit Redstone Ore, Two waterlogged Sea Pickles |
| **7** | Enchanting Table, Ender Chest, Glow Lichen, Lit Redstone Torch, Respawn Anchor (1/2 charged) |
| **6** | One waterlogged Sea Pickle, Sculk Catalyst, Two lit Candles |
| **5** | Amethyst Cluster |
| **4** | Large Amethyst Bud |
| **3** | Magma Block, One lit Candle, Respawn Anchor (1/4 charged) |
| **2** | Medium Amethyst Bud |
| **1** | Brewing Stand, Brown Mushroom, Dragon Egg, End Portal Frame, Sculk Sensor, Small Amethyst Bud |
| **0–15** | Light Block |

---

## 2. Internal Light Level

The **internal light level** is used for in-game calculations including mob spawning, plant growth, and daylight detector outputs.

The game computes an **internal sky light** value (also known as *darkening sky light*) from sky light, time, and weather, then calculates internal light using:

```text
internal light = max(internal sky light, block light)
```

This value is an integer with a maximum of `15` (and can be negative).

To obtain an internal sky light for a sky light level $s < 15$, take the internal level $L$ at sky light 15 and subtract $(15 - s)$:

```text
internal sky light = L - (15 - s)
```

### Quick Reference (at Sky Light 15)

| Time & Weather | Internal Sky Light |
| :--- | :---: |
| Noon, clear weather | 15 |
| Noon, rain or snowfall | 12 |
| Noon, thunderstorm | 10 *(hostile mobs spawn as if level 5)* |
| Midnight, clear weather | 4 |

### Internal Sky Light vs. Time & Weather (at Sky Light 15)

| Internal Sky Light | Clear (Rising / Falling) | Rain or Snowfall (Rising / Falling) | Thunder (Rising / Falling) |
| :---: | :--- | :--- | :--- |
| **4** | 13,670–(Midnight/18,000)–22,330 (8,660 Gtk / 7:13) | 13,670–22,330 | 13,670–22,330 |
| **5** | 22,331–22,491 / 13,509–13,669 | 22,331–22,565 / 13,436–13,669 | 22,331–22,671 / 13,330–13,669 |
| **6** | 22,492–22,652 / 13,348–13,508 | 22,566–22,798 / 13,203–13,435 | 22,672–23,010 / 12,990–13,329 |
| **7** | 22,653–22,812 (JE) / 22,813 (BE) \| 13,188–13,347 | 22,799–23,031 / 12,969–13,202 | 23,011–23,352 / 12,648–12,989 |
| **8** | 22,813 (JE) / 22,814 (BE)–22,973 \| 13,027–13,187 | 23,032–23,266 / 12,734–12,968 | 23,353–23,700 / 12,300–12,647 |
| **9** | 22,974–23,134 / 12,867–13,026 | 23,267–23,504 / 12,497–12,733 | 23,701–(Dawn/0)–59 / 11,941 (JE) or 11,942 (BE)–12,299 |
| **10** | 23,135–23,296 / 12,705–12,866 | 23,505–23,745 / 12,256–12,496 | 60–(Noon/6,000)–11,940 (JE) / 11,941 (BE) |
| **11** | 23,297–23,459 / 12,542–12,704 | 23,746–23,991 / 12,010–12,255 | N/A |
| **12** | 23,460–23,623 (JE) / 23,624 (BE) \| 12,377–12,541 | 23,992–(Dawn/Noon/Dusk)–12,009 | N/A |
| **13** | 23,624 (JE) / 23,625 (BE)–23,790 \| 12,210–12,376 | N/A | N/A |
| **14** | 23,791–23,960 / 12,041–12,209 | N/A | N/A |
| **15** | 23,961–(Dawn/Noon/Dusk)–12,040 | N/A | N/A |

### Effects of Internal Light

#### Mobs
* **Bats:** Spawn at `y: 0–62` in low light (higher threshold from Oct 20 to Nov 3 in JE).
* **Blazes, Wither Skeletons, Zombified Piglins:** Spawn in Nether Fortresses / the Nether at low-to-medium light levels.
* **Slimes:** Spawn in slime chunks (`y: -64–40`) at any light level; in swamp biomes (`y: 50–70`) only in low light.
* **Zombies, Skeletons, Chicken Jockeys:** Spawn in the Overworld in darkness; skeletons also spawn in the Nether; burn in sunlight at high light levels.
* **Drowned:** Spawn in oceans and rivers in darkness; burn in sunlight and ignore players outside water in sunlight.
* **Creepers, Witches:** Spawn in the Overworld in darkness.
* **Phantoms:** Spawn in the Overworld if the player hasn't entered a bed in over 3 in-game days; burn in sunlight.
* **Spiders, Cave Spiders, Spider Jockeys:** Spawn in the Overworld in darkness; become neutral unless provoked at high light levels.
* **Silverfish:** Spawn from monster spawners in the Overworld.
* **Endermen:** Spawn in all three dimensions in darkness (and in the Nether); teleport randomly in the Overworld in high light.

#### Blocks
* **Snow & Ice:** Form at low light levels, neither form nor melt in middle levels (snow at block light 11, ice at block light 10), and melt at higher block light levels. *(Sunlight does not affect snow or ice melting.)*
* **Mushrooms:** Spread in low light; uproot in high light unless placed on mycelium, podzol, or nylium.
* **Saplings, Pumpkin/Melon Stems, Bamboo:** Grow at higher light levels (checked in the block above the plant/stem).
* **Wheat, Carrots, Potatoes, Beetroots:** Uproot in very low light (checked at the plant block), do not grow in medium-low light, and grow in higher light (checked in the block above).
* **Grass Block & Mycelium:** Become dirt in low light if an opaque or partially transparent block is on top; spread to nearby dirt at higher light levels (checked in the air block above).
* **Dirt:** Accepts grass/mycelium spread at higher light levels if there is no opaque or semi-transparent block on top.
* **Daylight Detector:** Outputs redstone signal based on internal sky light.

---

## 3. Rendered Brightness

The game uses the **light level** (not internal light level), time, and weather to compute rendered brightness. Light is completely monochromatic and cannot be truly colored.

* **Shadows:** Entities cast circular shadows (*Java Edition*) or tridecagonal shadows (*Bedrock Edition*), unrelated to block rendering.
* **Block vs. Sky Light:** Block light tends toward orange in middle ranges (effectively starting at 14 outside the source block), while Overworld daytime sky light is white (15 outdoors).
* **Overworld ("Moody" brightness):**
  * Full daylight: ~98% brightness (luma)
  * Night: ~17% brightness (shaded blue)
  * Full darkness: ~5% brightness
* **The Nether ("Moody" brightness):**
  * No sky light; full darkness is ~25% brightness (shaded orange, similar to block light level 7 in the Overworld).
* **The End ("Moody" brightness):**
  * Sky light plays no role (even lightning produces no flash); full darkness is ~28% brightness (shaded bluish-green).
* **Java Edition 20w14∞:** Easter egg dimensions feature unique lighting systems (e.g., fully bright dimensions, `gallery` with brighter blue night lighting, `blacklight` with inverted lighting, and tinted dimensions like `colors`, `red`, `green`, `blue`).

### Smooth Lighting

**Smooth lighting** blends light levels across block faces and darkens corners using **ambient occlusion (AO)** for semi-realistic shadows and glow. It only affects rendered brightness (not mob spawning or crop growth) and is enabled by default. In *Java Edition*, paintings, item frames, and water surfaces are unaffected.

### Ambient Occlusion in Minecraft

Unlike modern GPU-based dynamic AO, *Minecraft* computes AO in code based on voxel placement and brightness levels, overlaying translucent AO textures onto block faces (AO mapping).

The vertex opacity function based on adjacent side and corner voxels is:

```javascript
function vertexAO(side1, side2, corner) {
  return 3 - (side1 + side2 + corner)
}
```

This generates a 2×2 pixel pattern per face that gradates when scaled with anti-aliasing.

---

## 4. History (Key Milestones)

* **Java Edition pre-Classic (Cave game tech test):** Only two light levels (bright and dark); sunlight emitted from top edge of map.
* **Java Edition Indev (0.31):** Added 10 linear degrees of brightness (0–9), later expanded to 16 degrees (0–15). Sunlight capped at 15, decreasing to 4 at night (moonlight).
* **Java Edition Alpha:** Lighting became non-linear (each level below 15 is 80% as bright as the one above; 10% decrease per level in the Nether).
* **Java Edition Beta 1.3:** Added Smooth Lighting engine (with help from MrMessiah).
* **Java Edition Beta 1.8:** New lighting engine with source-based tinting, smooth day/night transitions without chunk updates, and subtle artificial light flicker.
* **Java Edition 1.4.2 – 1.8:** Fixed black patches in world generation; added directional lighting and Smooth Lighting levels (Off, Minimum, Maximum).
* **Java Edition 1.14:** Lighting system rewritten; added support for directional opacity of blocks.
* **Java Edition 1.17:** Added Light Blocks; fixed underwater smooth lighting.
* **Java Edition 1.19.3:** Merged Minimum and Maximum smooth lighting settings.
* **Pocket Edition (Alpha v0.7.0 – 1.1.0):** Added, removed, and later re-added toggleable Smooth Lighting.

---

## 5. Trivia

* In *Minecraft*'s source code, luminescences are defined as floating-point fractions of `16` and multiplied by `15` to get the integer light value—meaning both `0/16` (`0.0`) and `1/16` (`0.0625`) correspond to integer light level `0`.

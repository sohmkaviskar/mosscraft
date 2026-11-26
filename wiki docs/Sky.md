# Minecraft Sky — Technical Reference & Developer Logic

> **Source:** Minecraft Wiki (`https://minecraft.wiki/w/Sky`)  
> **Scope:** Extracted visual specifications, biome color tables, edition differences (Java Edition vs. Bedrock Edition), version history, and developer implementation logic.

---

## 1. Overview & Rendering Conditions

The **sky** is a visual feature rendered behind all objects in *Minecraft* worlds. Its color dynamically shifts based on:
- **Time of day** (daylight cycle)
- **Biome**
- **Weather** (rain, snow, thunderstorms, lightning)
- **Altitude** *(Bedrock Edition only)*

### Rendering Preconditions
The sky technically only renders when **all** of the following conditions are met:
1. Dimension is the **Overworld**.
2. **Vibrant Visuals** is disabled.
3. **"Beautiful Skies"** setting is enabled.
4. The camera is **not** submerged in **lava**, **water**, or **powder snow**.

In all other circumstances, the surrounding atmosphere consists of **fog** (plus the **End sky** cubemap texture in the End).

### Visual Behavior & Horizon Fade
- The sky is a uniform color across the atmosphere that fades into transparency from the **zenith** toward the **horizon**, reaching **full transparency at 7° above the horizon**.
- Because the sky is rendered **before fog**, objects in the sky that are faded by fog remain distinguishable from the sky, and near the horizon the fog color takes over the atmosphere.

### Celestial & Atmospheric Objects
The following visual objects appear in or around the sky:
- **Sun:** Rotates with the daylight cycle; has additional visual effects *(BE only)*. Not visible during precipitation (except dry biomes) *(BE only)* or at night *(BE only)*. Not faded by fog.
- **Moon:** Rotates opposite the sun with gameplay-affecting phases. Not visible during precipitation (except dry biomes) *(BE only)* or during daytime *(BE only)*. Not faded by fog.
- **Stars:** Rotate with the sun and moon. Fade in during sunset, disappear during sunrise, and are hidden during precipitation. Not faded by fog.
- **Clouds:** In-world objects slowly moving westward. Faded with render distance *(BE only)* or environmental fog *(JE only)*. Transparency and color vary with the daylight cycle and weather.

---

## 2. Color Mechanics

### Base Night & Transitions
- **Nighttime base color:** `#000000` (`rgb(0, 0, 0)`)
- **Sunrise / Sunset:** Gradually interpolates between `#000000` and the biome-dependent daytime sky color.
- **Smooth Transitions:** Whenever the target sky color changes (e.g., crossing biome borders or weather changes), it visually fades from the previous color to the next over a few seconds.

### Weather & Entity Overlays *(Bedrock Edition)*
During precipitation or specific events in **Bedrock Edition**, set colors are blended on top of the base biome color:

| Condition | Overlay Color | Blend Rule |
| :--- | :--- | :--- |
| **Rainfall / Snowfall** (day, non-dry biomes) | `rgb(103, 103, 103)` (`#676767`) | 100% override |
| **Thunderstorm** or **Nearby Wither** (day) | `rgb(51, 51, 51)` (`#333333`) | 75% blend with regular biome color (or rainfall color if also raining) |
| **Lightning Strike** | `rgb(204, 204, 255)` (`#CCCCFF`) | 45% blend with all previous colors (multiple flashes; disabled via *"Hide Sky Flashes"*) |

### Altitude Effects *(Bedrock Edition)*
In non-flat worlds (when camera is not in lava or powder snow):
- **Between `Y = 32` and `Y = -11`:** Sky brightness gradually decreases while the screen **vignette** fades in.
- **Below `Y = -11`:** Sky abruptly turns pure black (`#000000`) and the vignette reaches full opacity (`1.0`).
- **Above `Y = 32`:** Sky gradually brightens and shifts toward a purple tint (visibly noticeable above roughly `Y = 2000`).

---

## 3. Daytime Biome Sky Colors

| Biomes | Daytime Color | Rain Color *(JE only)* |
| :--- | :--- | :--- |
| Desert, Badlands, Eroded Badlands, Wooded Badlands, Windswept Savanna, Nether Wastes\*, Soul Sand Valley\*, Crimson Forest\*, Warped Forest\*, Basalt Deltas\*, Savanna *(JE)*, Savanna Plateau *(JE)*, Desert Hills *(BE)*, Desert Lakes *(BE)*, Shattered Savanna Plateau *(BE)*, Badlands Plateau *(BE)*, Modified Badlands Plateau *(BE)*, Modified Wooded Badlands Plateau *(BE)* | `#6EB1FF` | `#66768A` |
| Savanna *(BE)* | `#77AAFF` | — |
| Stony Peaks, Savanna Plateau *(BE)* | `#76A8FF` | `#677389` |
| Jungle, Bamboo Jungle, Sparse Jungle, Mushroom Fields, Lush Caves *(BE)*, Jungle Hills *(BE)*, Modified Jungle *(BE)*, Bamboo Jungle Hills *(BE)*, Modified Jungle Edge *(BE)*, Mushroom Field Shore *(BE)* | `#77A8FF` | `#677389` |
| Plains, Sunflower Plains, Beach, Swamp, Mangrove Swamp, Deep Dark, Sulfur Caves, Dripstone Caves *(JE)*, Swamp Hills *(BE)* | `#78A7FF` | `#677389` |
| Forest, Flower Forest, Dark Forest, Wooded Hills *(BE)*, Tall Birch Hills *(BE)*, Dark Forest Hills *(BE)* | `#79A6FF` | `#677289` |
| Birch Forest, Old Growth Birch Forest, Birch Forest Hills *(BE)* | `#7AA5FF` | `#677289` |
| Ocean, Deep Ocean, Warm Ocean, Lukewarm Ocean, Deep Lukewarm Ocean, Cold Ocean, Deep Cold Ocean, Deep Frozen Ocean, River, Lush Caves *(JE)*, Meadow *(JE)*, Cherry Grove *(JE)*, The Void *(JE)*, Deep Warm Ocean *(BE)* | `#7BA4FF` | `#677289` |
| Old Growth Pine Taiga, Dappled Forest, Meadow *(BE)*, Cherry Grove *(BE)*, Giant Tree Taiga Hills *(BE)*, Giant Spruce Taiga Hills *(BE)* | `#7CA3FF` | `#677188` |
| Windswept Hills, Windswept Forest, Windswept Gravelly Hills, Stony Shore, Dripstone Caves *(BE)*, Gravelly Mountains+ *(BE)*, Mountain Edge *(BE)* | `#7DA2FF` | `#687188` |
| Taiga, Old Growth Spruce Taiga, Taiga Hills *(BE)*, Taiga Mountains *(BE)* | `#7DA3FF` | `#687188` |
| Snowy Plains, Ice Spikes, Frozen Ocean, Frozen River, Snowy Beach, Ice Caves *(upcoming: Deep Freeze)*, Snowy Mountains *(BE)*, Legacy Frozen Ocean *(BE)* | `#7FA1FF` | `#687188` |
| Grove | `#81A0FF` | `#697088` |
| Snowy Slopes | `#829FFF` | `#697088` |
| Snowy Taiga, Snowy Taiga Hills *(BE)*, Snowy Taiga Mountains *(BE)* | `#839EFF` | `#697088` |
| Jagged Peaks, Frozen Peaks | `#859DFF` | `#696F88` |
| Pale Garden | `#B9B9B9` | `#818181` |
| The End\*, Small End Islands *(JE)*\*, End Barrens *(JE)*\*, End Midlands *(JE)*\*, End Highlands *(JE)*\* | `#000000` | — |

*\*Note: Not seen in normal gameplay because the sky effect is not applied in the Nether or the End; only visible in the Overworld in single-biome worlds.*

---

## 4. Developer Logic & Implementation Reference

Below is reference logic for game engines, shaders, mods, or resource-pack tooling that need to replicate Minecraft's sky rendering pipeline.

### 4.1 Render Gate & Horizon Alpha Logic

```python
def should_render_sky(
    dimension: str,
    vibrant_visuals: bool,
    beautiful_skies: bool,
    camera_medium: str,  # "air", "water", "lava", "powder_snow"
) -> bool:
    """Determines whether the Overworld sky dome should be rendered."""
    if dimension != "overworld":
        return False
    if vibrant_visuals or not beautiful_skies:
        return False
    if camera_medium in ("lava", "water", "powder_snow"):
        return False
    return True


def sky_alpha_at_elevation(elevation_deg: float) -> float:
    """
    Computes sky opacity from zenith (90 deg) to horizon (0 deg).
    Reaches full transparency (0.0) at 7 degrees above the horizon.
    """
    if elevation_deg <= 7.0:
        return 0.0
    if elevation_deg >= 90.0:
        return 1.0
    return (elevation_deg - 7.0) / (90.0 - 7.0)
```

### 4.2 Color Blending & Weather Pipeline *(Bedrock Edition Logic)*

```python
from typing import Tuple

RGB = Tuple[int, int, int]

def hex_to_rgb(hex_color: str) -> RGB:
    hex_color = hex_color.lstrip("#")
    return tuple(int(hex_color[i:i+2], 16) for i in (0, 2, 4))

def lerp_rgb(base: RGB, overlay: RGB, alpha: float) -> RGB:
    """Linearly blends overlay onto base by factor alpha in [0.0, 1.0]."""
    return tuple(
        round(base[i] * (1.0 - alpha) + overlay[i] * alpha)
        for i in range(3)
    )

def compute_bedrock_sky_color(
    biome_hex: str,
    daylight_factor: float,        # 0.0 = night, 1.0 = full day
    is_dry_biome: bool = False,
    is_precipitating: bool = False,
    is_thunderstorm: bool = False,
    wither_nearby: bool = False,
    lightning_flash: bool = False,
    hide_sky_flashes: bool = False,
) -> RGB:
    """Computes final Bedrock Edition sky RGB before altitude adjustments."""
    night_color: RGB = (0, 0, 0)
    day_color: RGB = hex_to_rgb(biome_hex)

    # 1. Base daylight interpolation
    color = lerp_rgb(night_color, day_color, max(0.0, min(1.0, daylight_factor)))

    # 2. Precipitation (daytime, non-dry biomes): 100% rgb(103, 103, 103)
    if daylight_factor > 0.0 and is_precipitating and not is_dry_biome:
        color = lerp_rgb(color, (103, 103, 103), 1.0)

    # 3. Thunderstorm or nearby Wither: 75% blend with rgb(51, 51, 51)
    if daylight_factor > 0.0 and (is_thunderstorm or wither_nearby):
        color = lerp_rgb(color, (51, 51, 51), 0.75)

    # 4. Lightning flash: 45% blend with rgb(204, 204, 255)
    if lightning_flash and not hide_sky_flashes:
        color = lerp_rgb(color, (204, 204, 255), 0.45)

    return color
```

### 4.3 Altitude Brightness & Vignette Logic *(Bedrock Edition)*

```python
def compute_altitude_modifiers(
    y: float,
    is_flat_world: bool,
    camera_medium: str,
) -> dict:
    """
    Returns brightness multiplier, vignette opacity, and high-altitude purple shift
    for Bedrock Edition non-flat worlds.
    """
    if is_flat_world or camera_medium in ("lava", "powder_snow"):
        return {"brightness": 1.0, "vignette_opacity": 0.0, "purple_shift": 0.0}

    if y < -11.0:
        return {"brightness": 0.0, "vignette_opacity": 1.0, "purple_shift": 0.0}

    if -11.0 <= y <= 32.0:
        # Linearly scales from Y=-11 (0.0 brightness, 1.0 vignette) to Y=32 (1.0 brightness, 0.0 vignette)
        t = (y - (-11.0)) / (32.0 - (-11.0))
        return {
            "brightness": t,
            "vignette_opacity": 1.0 - t,
            "purple_shift": 0.0,
        }

    # Above Y=32: gradual brightening and purple shift (noticeable above ~Y=2000)
    purple_shift = min(1.0, max(0.0, (y - 32.0) / (2000.0 - 32.0)))
    return {
        "brightness": 1.0 + 0.25 * purple_shift,
        "vignette_opacity": 0.0,
        "purple_shift": purple_shift,
    }
```

### 4.4 Smooth Color Transition (Per-Frame Update)

```python
def update_sky_color_smooth(
    current_rgb: RGB,
    target_rgb: RGB,
    dt_seconds: float,
    transition_duration: float = 2.0,
) -> RGB:
    """Exponentially smooths sky color transitions over a few seconds."""
    alpha = min(1.0, dt_seconds / max(transition_duration, 1e-6))
    return lerp_rgb(current_rgb, target_rgb, alpha)
```

---

## 5. Version History Summary

### Java Edition
- **pre-Classic (Cave game tech test):** Added the sky.
- **Classic `0.0.14a`:** Added clouds to the sky.
- **Classic `0.24_SURVIVAL_TEST`:** Changed sky color from `#7FCCFF` to `#99CCFF`.
- **Indev `20100211-2327`:** Added the sun and moon.
- **Infdev `20100227-1414` / `20100313`:** Added and later removed a `1536×1536` solid-blue test skybox.
- **Infdev `20100618`:** Changed the sky model.
- **Alpha `v1.2.0` (preview):** Added red glow during sunrise/sunset; made sky color dependent on biome temperature/humidity.
- **Java Edition `1.10` (`pre1`):** Bottom half of the sky is no longer deep blue (`MC-257056`).
- **Java Edition `1.21.11` (`25w45a`):** Sunrise and sunset sky colors are now affected by rain and thunder.
- **Upcoming Java Edition `26.4` (`snap2`):** With *"Improved Transparency"* enabled, sky background and clouds behind terrain blend into terrain render-distance fog; bottom half of the Overworld skybox now occludes celestial objects (sun, moon, stars).

### Bedrock Edition
- **Pocket Edition Alpha `Demo`:** Added the sky.
- **Pocket Edition Alpha `v0.6.0`:** Added clouds.
- **Pocket Edition Alpha `0.7.3`:** Added sun, moon, and stars.

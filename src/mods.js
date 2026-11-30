// Mod Menu, Resource Packs, and Shader Packs metadata & helpers.
// Pure data + functions so they can be unit-tested without DOM/WebGL.

export const MOD_CATEGORIES = ['all', 'performance', 'visual', 'gameplay', 'ui'];

export const MODS = Object.freeze([
  {
    id: 'mosscraft-core',
    name: 'MossCraft Engine',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'performance',
    badge: 'Core',
    description: 'Core WebGL2 voxel engine, chunk worker meshing, lighting propagation, and procedural WebAudio synthesis.',
    required: true,
  },
  {
    id: 'ferrite-core',
    name: 'FerriteCore Optimizer',
    version: '7.0.0',
    author: 'malte0811 / MossCraft',
    category: 'performance',
    badge: 'Library',
    description: 'Reduces memory allocations and GC stutter with O(1) cached chunk column heightmaps and pre-allocated render scratch buffers.',
    required: true,
    configScreen: 'video',
  },
  {
    id: 'modmenu',
    name: 'Mod Menu',
    version: '11.0.3',
    author: 'Prospector / MossCraft',
    category: 'ui',
    badge: 'UI',
    description: 'Adds a dedicated Mods screen to browse installed engine modules, packs, and toggleable gameplay features.',
    required: true,
  },
  {
    id: 'iris-shaders',
    name: 'Iris Shader Pipeline',
    version: '1.8.0',
    author: 'coderbot / MossCraft',
    category: 'visual',
    badge: 'Shaders',
    description: 'Multi-tier post-processing pipeline featuring ACES tone mapping, FXAA, bloom, shadows, water waves, and volumetric light shafts.',
    required: true,
    configScreen: 'shaders',
  },
  {
    id: 'better-3d-books',
    name: "Punched's Better 3D Books",
    version: '1.2.0',
    author: 'Punched / MossCraft',
    category: 'visual',
    badge: 'Resource',
    description: 'Replaces flat book sprites with a detailed 3D voxel book model featuring a stitched leather cover, ribbed spine, gold clasp, recessed pages, and silk ribbon.',
    required: false,
    settingKey: 'modBetterBooks',
    configScreen: 'packs',
  },
  {
    id: 'dynamic-seasons',
    name: 'Dynamic Seasons',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'gameplay',
    badge: 'Gameplay',
    description: 'Cycles through Spring, Summer, Autumn, and Winter with seasonal foliage tints, sky shifts, and crop growth rates.',
    required: false,
    settingKey: 'modSeasons',
  },
  {
    id: 'weather-hazards',
    name: 'Weather Hazards',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'gameplay',
    badge: 'Gameplay',
    description: 'Adds rainstorms, thunderstorms with lightning flashes, and cold-biome blizzard wind & slowdown.',
    required: false,
    settingKey: 'modWeather',
  },
  {
    id: 'bestiary-journal',
    name: 'Bestiary & Codex',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'gameplay',
    badge: 'Gameplay',
    description: 'Tracks discovered biomes, mobs, structures, and unlocked crafting recipes inside an interactive open-book journal (J).',
    required: true,
  },
  {
    id: 'offhand-system',
    name: 'Dual Wield / Off-Hand',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'gameplay',
    badge: 'Gameplay',
    description: 'Adds an off-hand slot (F to swap) supporting held torch dynamic light and directional shield blocking.',
    required: true,
  },
  {
    id: 'xaeros-minimap',
    name: 'Minimap & 3D Diorama',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'ui',
    badge: 'UI',
    description: 'Real-time 2D surface terrain minimap and toggleable 3D isometric diorama preview (M).',
    required: false,
    settingKey: 'showMinimap',
  },
  {
    id: 'photo-mode',
    name: 'Photo Mode & Cinematic Camera',
    version: '1.0.0',
    author: 'MossCraft',
    category: 'visual',
    badge: 'Camera',
    description: 'Detached free-fly camera (P), Catmull-Rom + slerp keyframe paths, Depth of Field, time/weather control, and 1x-4x supersampled screenshots.',
    required: false,
    settingKey: 'modPhotoMode',
  },
  {
    id: 'sounds',
    name: 'Sounds Overhaul',
    version: '2.0.0',
    author: 'IMB11 / MossCraft',
    category: 'ui',
    badge: 'Audio',
    description: 'Adds tactile UI hover/scroll/typing sounds, hotbar detents, material-aware inventory handling, chest/craft/anvil interactions, and subtle spatial reverb.',
    required: false,
    settingKey: 'modSounds',
  },
]);

export const RESOURCE_PACKS = Object.freeze([
  {
    id: 'better-3d-books',
    name: "Punched's Better Fresher 3D Books",
    version: '1.21',
    description: '3D voxel book model (leather cover, ribbed spine, gold clasp, recessed pages, bookmark ribbon) for held & dropped books.',
    settingKey: 'modBetterBooks',
  },
  {
    id: 'moss-procedural',
    name: 'MossCraft Procedural Classic',
    version: '1.0.0',
    description: '100% original math-generated 16x16 pixel-art textures with zero external copyrighted assets.',
    builtin: true,
  },
]);

export const SHADER_PACKS = Object.freeze([
  {
    id: 'off-vanilla',
    name: 'None (Internal Vanilla)',
    tier: 'off',
    preset: 'vanilla',
    description: 'Maximum FPS. Classic MossCraft WebGL2 lighting with zero post-processing overhead.',
  },
  {
    id: 'low-vanilla',
    name: 'MossCraft Vanilla+ (Low)',
    tier: 'low',
    preset: 'vanilla',
    description: 'Lightweight ACES tone mapping and FXAA anti-aliasing with minimal GPU cost.',
  },
  {
    id: 'med-vanilla',
    name: 'MossCraft Vanilla+ (Medium)',
    tier: 'medium',
    preset: 'vanilla',
    description: 'Adds soft bloom, terrain shadows, animated water waves, and foliage sway.',
  },
  {
    id: 'high-vanilla',
    name: 'MossCraft Vanilla+ (High)',
    tier: 'high',
    preset: 'vanilla',
    description: 'Full Vanilla+ pipeline including volumetric sun light shafts.',
  },
  {
    id: 'low-cinematic',
    name: 'MossCraft Cinematic (Low)',
    tier: 'low',
    preset: 'cinematic',
    description: 'Filmic contrast, subtle vignette, and ACES tone mapping.',
  },
  {
    id: 'med-cinematic',
    name: 'MossCraft Cinematic (Medium)',
    tier: 'medium',
    preset: 'cinematic',
    description: 'Warm cinematic bloom, shadows, water reflections, and foliage sway.',
  },
  {
    id: 'high-cinematic',
    name: 'MossCraft Cinematic (High)',
    tier: 'high',
    preset: 'cinematic',
    description: 'Ultra atmospheric cinematic preset with volumetric light shafts.',
  },
  {
    id: 'rtx-lite',
    name: 'Moss Shader v1.0.1 (Lite)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'lite',
    description: 'Moss Shader v1.0.1: Entry Screen-Space GI + 512px shadows + LabPBR & ACES.',
  },
  {
    id: 'rtx-low',
    name: 'Moss Shader v1.0.1 (Low)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'low',
    description: 'Moss Shader v1.0.1: SSR mirror water, temporal SSGI, 1024px shadows & point lights.',
  },
  {
    id: 'rtx-medium',
    name: 'Moss Shader v1.0.1 (Medium)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'medium',
    description: 'Moss Shader v1.0.1: 3D Voxel DDA reflections, 3D shadow god rays & SVGF denoiser.',
  },
  {
    id: 'rtx-high',
    name: 'Moss Shader v1.0.1 (High)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'high',
    description: 'Moss Shader v1.0.1: 2048px soft shadows, native-res SSR+SSGI, 3D DDA & sunbeams.',
  },
  {
    id: 'rtx-ultra',
    name: 'Moss Shader v1.0.1 (Ultra)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'ultra',
    description: 'Moss Shader v1.0.1: High-sample 3D hemisphere GI, mirror water & full LabPBR.',
  },
  {
    id: 'rtx-extreme',
    name: 'Moss Shader v1.0.1 (Extreme)',
    tier: 'off',
    preset: 'vanilla',
    rtTier: 'extreme',
    description: 'Moss Shader v1.0.1: Maximum 48-step ray march & 16-tap SSGI quality.',
  },
]);

export function filterMods(query = '', category = 'all') {
  const q = String(query || '').trim().toLowerCase();
  return MODS.filter((m) => {
    if (category && category !== 'all' && m.category !== category) return false;
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q) || m.author.toLowerCase().includes(q);
  });
}

export function isModEnabled(mod, settings) {
  if (!mod || mod.required || !mod.settingKey) return true;
  return !!(settings && settings[mod.settingKey]);
}

export function activeShaderPackId(settings) {
  const rt = (settings && settings.rtTier) || 'off';
  if (rt !== 'off') {
    const rtxPack = SHADER_PACKS.find((p) => p.rtTier === rt);
    if (rtxPack) return rtxPack.id;
  }
  const tier = (settings && settings.shaderTier) || 'off';
  const preset = (settings && settings.shaderPreset) || 'vanilla';
  const found = SHADER_PACKS.find((p) => !p.rtTier && p.tier === tier && p.preset === preset);
  return found ? found.id : 'off-vanilla';
}

export function applyShaderPack(settings, packId) {
  const pack = SHADER_PACKS.find((p) => p.id === packId);
  if (!pack || !settings) return false;
  settings.shaderTier = pack.tier;
  settings.shaderPreset = pack.preset;
  settings.rtTier = pack.rtTier || 'off';
  return true;
}

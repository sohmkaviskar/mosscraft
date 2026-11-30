// Rebindable keyboard controls: defaults, labels and sanitization.

export const KEYBIND_ORDER = [
  'forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint',
  'inventory', 'recipes', 'journal', 'drop', 'swapHands', 'chat', 'command',
  'minimap', 'fullmap', 'perspective', 'zoom', 'shaders', 'screenshot', 'photomode', 'hud', 'debug', 'fullscreen',
];

export const KEYBIND_LABELS = {
  forward: 'Walk Forward',
  back: 'Walk Backward',
  left: 'Strafe Left',
  right: 'Strafe Right',
  jump: 'Jump / Swim Up',
  sneak: 'Sneak / Fly Down',
  sprint: 'Sprint',
  inventory: 'Inventory',
  recipes: 'Recipe Book',
  journal: 'Bestiary & Journal',
  drop: 'Drop Item',
  swapHands: 'Swap Hands',
  chat: 'Open Chat',
  command: 'Open Command',
  minimap: 'Toggle Minimap',
  fullmap: 'Full Map View',
  perspective: 'Switch Camera',
  zoom: 'Zoom Camera',
  shaders: 'Toggle Shaders',
  screenshot: 'Take Screenshot',
  photomode: 'Photo Mode',
  hud: 'Toggle HUD',
  debug: 'Debug Overlay',
  fullscreen: 'Fullscreen',
};

export const KEYBIND_DEFAULTS = Object.freeze({
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sneak: 'ShiftLeft',
  sprint: 'KeyR',
  inventory: 'KeyE',
  recipes: 'KeyB',
  journal: 'KeyJ',
  drop: 'KeyQ',
  swapHands: 'KeyF',
  chat: 'KeyT',
  command: 'Slash',
  minimap: 'KeyM',
  fullmap: 'KeyN',
  perspective: 'F5',
  zoom: 'KeyG',
  shaders: 'KeyV',
  screenshot: 'F2',
  photomode: 'KeyP',
  hud: 'F1',
  debug: 'F3',
  fullscreen: 'F11',
});

export function sanitizeKeybinds(raw) {
  const out = {};
  const src = raw && typeof raw === 'object' ? raw : {};
  for (const k of KEYBIND_ORDER) {
    const v = src[k];
    out[k] = typeof v === 'string' && v.length > 0 && v.length <= 24 ? v : KEYBIND_DEFAULTS[k];
  }
  return out;
}

export function formatKeyCode(code) {
  if (!code) return 'None';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    Slash: '/',
    Backquote: '`',
    Tab: 'Tab',
  };
  return map[code] || code;
}

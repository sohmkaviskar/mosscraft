// Reports where the game is running. The game code is identical on every platform; only the
// thin shells differ (desktop/ for Electron, Capacitor for Android and iOS), and this module is
// the one place that tells them apart.
//
//   platform: 'desktop' | 'android' | 'ios' | 'web'
//   shell:    'electron' | 'capacitor' | 'browser'
//   os:       'windows' | 'mac' | 'linux' | 'android' | 'ios' | 'unknown'
//   touch:    true when the device has a touch screen
//
// detectPlatform takes the global object as a parameter so it can be tested in Node.
export function detectPlatform(env = globalThis) {
  const nav = env.navigator || {};
  const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const points = nav.maxTouchPoints || 0;
  const touch = points > 0 || (typeof env.ontouchstart !== 'undefined');

  // iPadOS 13+ reports itself as a Mac, so a "Mac" with a multi-touch screen is an iPad.
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && points > 1);
  const isAndroid = /Android/.test(ua);

  const desktopApi = env.fablecraftDesktop;
  const cap = env.Capacitor;
  const native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());

  let shell = 'browser';
  if (desktopApi) shell = 'electron';
  else if (native) shell = 'capacitor';

  let os = 'unknown';
  if (desktopApi && desktopApi.platform) {
    os = { win32: 'windows', darwin: 'mac', linux: 'linux' }[desktopApi.platform] || 'unknown';
  } else if (isIOS) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (/Windows/.test(ua)) os = 'windows';
  else if (/Macintosh/.test(ua)) os = 'mac';
  else if (/Linux|X11/.test(ua)) os = 'linux';

  let platform = 'web';
  if (shell === 'electron') platform = 'desktop';
  else if (isIOS) platform = 'ios';
  else if (isAndroid) platform = 'android';

  return { platform, shell, os, touch };
}

export const platform = detectPlatform();

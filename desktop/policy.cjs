'use strict';
// Pure rules for the desktop shell, kept apart from Electron so they can be unit tested in Node.
const path = require('node:path');

const SCHEME = 'app';
const HOST = 'fablecraft';
// Fixed on purpose: IndexedDB (the saved worlds) is stored per origin, so this must never change
// between launches or releases, or players would lose sight of their worlds.
const ORIGIN = `${SCHEME}://${HOST}`;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

// True only for URLs on the app origin. Everything else (http, file, other app:// hosts) is foreign.
function isAppUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === `${SCHEME}:` && u.hostname === HOST;
  } catch {
    return false;
  }
}

// Only what the game needs. Camera, microphone, notifications, clipboard and the rest stay denied.
const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'pointerLock', 'keyboardLock']);
function isAllowedPermission(permission) {
  return ALLOWED_PERMISSIONS.has(permission);
}

// Maps an app:// URL to a file inside root. Returns null for anything that is not an app URL or
// that would escape root (path traversal, encoded dots, NUL bytes, backslash tricks).
function resolveAppFile(root, url) {
  if (!isAppUrl(url)) return null;
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const base = path.resolve(root);
  const file = path.resolve(base, '.' + pathname.replace(/\\/g, '/'));
  if (file !== base && !file.startsWith(base + path.sep)) return null;
  return file;
}

module.exports = { SCHEME, HOST, ORIGIN, CSP, isAppUrl, isAllowedPermission, resolveAppFile, mimeFor };

/**
 * Saved settings of the local helper servers (data only, no DOM): the photo-to-3D model server
 * (TRELLIS.2 by trellis.cpp) that 📦 Objects' "A photo to 3D" and modelFromPhoto use, and that the
 * config page edits beside the assistant and the floor plan / map helpers. Kept in this browser
 * under fireEditor.helpers; the floor plan and map helpers' settings are in assistantWorld.js
 * (fireEditor.worldTools).
 */
export const HELPERS_KEY = 'fireEditor.helpers';
export const TRELLIS_DEFAULTS = { server: 'http://127.0.0.1:8080', allowRemote: false };

const mem = {};
const store = (storage) => storage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v) });

/** { trellis: { server, allowRemote } } merged over the defaults (a bad saved value falls back). */
export function loadHelperConfig(storage) {
  const S = store(storage);
  let raw = {};
  try {
    raw = JSON.parse(S.getItem?.(HELPERS_KEY) ?? '{}') ?? {};
  } catch {
    raw = {};
  }
  const t = raw.trellis ?? {};
  let server = typeof t.server === 'string' && /^https?:\/\//i.test(t.server) ? t.server.trim() : TRELLIS_DEFAULTS.server;
  server = server.replace(/\/+$/, '');
  return { trellis: { server, allowRemote: !!t.allowRemote } };
}
export function saveHelperConfig(storage, cfg) {
  const S = store(storage);
  const clean = { trellis: { server: String(cfg?.trellis?.server ?? TRELLIS_DEFAULTS.server).replace(/\/+$/, '') || TRELLIS_DEFAULTS.server, allowRemote: !!cfg?.trellis?.allowRemote } };
  S.setItem?.(HELPERS_KEY, JSON.stringify(clean));
  return clean;
}

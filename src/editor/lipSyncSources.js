/**
 * The proposed tools for AI-powered lip reading / face capture (lip sync): the editor's tool table
 * (editor/assistantTools.js), its methods (editor/assistantLipsync.js) and the browser capture
 * (rig/faceMocapRun.js) share these keys. Docs: docs/engine/lip-sync-and-lip-reading-tools.md.
 *
 * The capture runs in the browser by default (MediaPipe Face Landmarker, no install). The other
 * entries are external programs a user may point at; they are not installed by default.
 */
export const LIPSYNC_SOURCES = [
  { key: 'mediapipe', label: 'MediaPipe Face Landmarker (browser)', licence: 'Apache-2.0 (code and model)', input: 'a video file (MP4, WebM, MOV, GIF)', gives: 'per-frame ARKit 52 blendshapes, head pose and eye gaze: a track', runs: 'in the browser, loaded from a CDN at a fixed version (no install, no server)', env: 'none' },
  { key: 'openface', label: 'OpenFace 2.0', licence: 'research / free', input: 'a video file', gives: 'action units, gaze and head pose: CSV', runs: 'a separate C++ program; set OPENFACE_CMD', env: 'OPENFACE_CMD' },
  { key: 'v2bm', label: 'VideoIntoBlenderModel', licence: 'commercial-free (Blender extension)', input: 'a monocular video', gives: '52 ARKit blendshapes, head pose and hand articulation: GLB/CSV', runs: 'a Blender 4.2+ extension; set V2BM_CMD', env: 'V2BM_CMD' },
  { key: 'captureforge', label: 'CaptureForge (Blender)', licence: 'GPL-3.0 (external only)', input: 'a video or webcam', gives: 'ARKit 52 shape keys and head pose, baked onto a rig', runs: 'a Blender extension (needs Blender installed); set CAPTUREFORGE_CMD', env: 'CAPTUREFORGE_CMD' },
  { key: 'lipnet', label: 'LipNet (visual speech recognition)', licence: 'research', input: 'a silent video', gives: 'a transcript (words), not animation', runs: 'a separate Python model; set LIPNET_CMD', env: 'LIPNET_CMD' },
];
export const LIPSYNC_SOURCE_KEYS = LIPSYNC_SOURCES.map((s) => s.key);
export const LIPSYNC_KEY = 'fireEditor.lipSync';
export const LIPSYNC_TRACKS_KEY = 'fireEditor.lipSyncTracks';
export const LIPSYNC_DEFAULTS = {
  source: 'mediapipe',
  model: 'full',
  fps: 30,
  maxSeconds: 30,
  smoothing: 0.3,
  server: '',
};

const memStore = {};
const storageOf = (storage) => storage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : { getItem: (k) => memStore[k] ?? null, setItem: (k, v) => (memStore[k] = v) });

export function loadLipSyncConfig(storage) {
  const S = storageOf(storage);
  let raw = {};
  try { raw = JSON.parse(S.getItem?.(LIPSYNC_KEY) ?? '{}') ?? {}; } catch { raw = {}; }
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  const num = (v, def, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
  };
  return {
    source: pick(raw.source, LIPSYNC_SOURCE_KEYS, LIPSYNC_DEFAULTS.source),
    model: pick(raw.model, ['lite', 'full', 'heavy'], LIPSYNC_DEFAULTS.model === 'full' ? 'full' : raw.model ?? LIPSYNC_DEFAULTS.model),
    fps: num(raw.fps, LIPSYNC_DEFAULTS.fps, 5, 60),
    maxSeconds: num(raw.maxSeconds, LIPSYNC_DEFAULTS.maxSeconds, 1, 30),
    smoothing: num(raw.smoothing, LIPSYNC_DEFAULTS.smoothing, 0, 1),
    server: typeof raw.server === 'string' ? raw.server.trim() : LIPSYNC_DEFAULTS.server,
  };
}
export function saveLipSyncConfig(storage, cfg) {
  const S = storageOf(storage);
  const clean = {
    source: LIPSYNC_SOURCE_KEYS.includes(cfg?.source) ? cfg.source : LIPSYNC_DEFAULTS.source,
    model: ['lite', 'full', 'heavy'].includes(cfg?.model) ? cfg.model : 'full',
    fps: Math.max(5, Math.min(60, Number(cfg?.fps) || LIPSYNC_DEFAULTS.fps)),
    maxSeconds: Math.max(1, Math.min(30, Number(cfg?.maxSeconds) || LIPSYNC_DEFAULTS.maxSeconds)),
    smoothing: Math.max(0, Math.min(1, Number(cfg?.smoothing) || 0)),
    server: String(cfg?.server ?? '').trim(),
  };
  S.setItem?.(LIPSYNC_KEY, JSON.stringify(clean));
  return clean;
}

export function loadLipSyncTracks(storage) {
  const S = storageOf(storage);
  try {
    const raw = JSON.parse(S.getItem?.(LIPSYNC_TRACKS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
export function saveLipSyncTracks(storage, tracks) {
  const S = storageOf(storage);
  S.setItem?.(LIPSYNC_TRACKS_KEY, JSON.stringify(tracks ?? []));
  return tracks ?? [];
}

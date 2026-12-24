/**
 * Head presets (FEAT-248): a realistic head to start from, chosen from a few (a man, a woman, older, younger, broader,
 * leaner), each a 📦 library object of data only (public/library/objects/anatomy/heads/<id>/entry.json, its
 * `headPreset`), written by tools/authoring/headPresets.mjs from the ICT head's identity modes:
 *
 *   { "headPreset": { "v": 1, "base": "anatomy/heads/ict-face", "woman": false, "about": "…", "fit": 0.97, "c": [32 numbers] } }
 *
 * A face names one (looks.face.head: 'female' or 'anatomy/heads/female'); its coefficients replace the default man's
 * look under the face sliders (operator/ictHead.js ictCoeffs), so the sliders lie on top of the preset.
 *
 *   HEAD_PRESET_IDS          the presets shipped (anatomy/heads/…)
 *   headPresetId(x)          → a preset's id ('female' → 'anatomy/heads/female'), or null
 *   headPreset(id)           → { id, name, c, woman, body, about } now, or null (the browser: not read yet, its read started);
 *                              body: the matching body it brings (a build of sim/bodyLayers.js LAYER_PRESETS: the woman's
 *                              head the woman's body, FEAT-268 (3)), null: the body left as it is
 *   headPresetReady(id)      is it read (or known missing)?
 *   loadHeadPreset(id)       → Promise of it (null: not found)
 *   registerHeadPreset(E)    an entry known (tests, the editor's own)
 *
 * Pure: no three.js, no DOM.
 */
import { objectPath } from './libraryIds.js';

export const HEAD_FOLDER = 'anatomy/heads';
/** The presets in the library (public/library/objects/anatomy/heads/). */
export const HEAD_PRESET_IDS = ['male', 'female', 'older', 'younger', 'broader', 'leaner'].map((n) => `${HEAD_FOLDER}/${n}`);

/** A preset's id from its name or id; null for anything else (the ICT head's own folder is not a preset). */
export function headPresetId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  const id = s.includes('/') ? s : `${HEAD_FOLDER}/${s}`;
  return /^anatomy\/heads\/[a-z0-9][a-z0-9-]*$/.test(id) && id !== `${HEAD_FOLDER}/ict-face` ? id : null;
}

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/** id → its entry, or null (not found); absent: not read yet. */
const RAW = new Map();
const LOADING = new Map();

export function registerHeadPreset(E) {
  const id = headPresetId(E?.id);
  if (id) RAW.set(id, E);
  return id;
}
function entryOf(id) {
  if (RAW.has(id)) return RAW.get(id);
  if (!isNode) return undefined;
  let E = null;
  try {
    const fs = process.getBuiltinModule('node:fs');
    E = JSON.parse(fs.readFileSync(new URL(`../../public/library/objects/${objectPath(id)}/entry.json`, import.meta.url), 'utf8'));
  } catch {
    E = null;
  }
  RAW.set(id, E);
  return E;
}
const resolve = (id, E) => {
  const P = E?.headPreset;
  if (!P || !Array.isArray(P.c) || !P.c.every(Number.isFinite)) return null;
  return { id, name: E.name ?? id, c: P.c, woman: !!P.woman, body: typeof P.body === 'string' ? P.body : null, about: P.about ?? '' };
};

export function headPresetReady(id0) {
  const id = headPresetId(id0);
  return !id || entryOf(id) !== undefined;
}
export async function loadHeadPreset(id0, { fetch: F = globalThis.fetch, base = 'library/objects/' } = {}) {
  const id = headPresetId(id0);
  if (!id) return null;
  if (entryOf(id) === undefined) {
    if (!LOADING.has(id))
      LOADING.set(id, (async () => {
        try {
          const r = await F(`${base}${objectPath(id)}/entry.json`);
          RAW.set(id, r.ok ? await r.json() : null);
        } catch {
          RAW.set(id, null);
        }
        LOADING.delete(id);
      })());
    await LOADING.get(id);
  }
  return resolve(id, entryOf(id));
}
export function headPreset(id0) {
  const id = headPresetId(id0);
  if (!id) return null;
  const E = entryOf(id);
  if (E === undefined) {
    loadHeadPreset(id).catch(() => {});
    return null;
  }
  return resolve(id, E);
}

/**
 * Animal heads (WP-HUMANPAGE, FEAT-354; the user, 2026-12-30: "use a dog head object, library we can use. Even when low
 * poly this allows us later to update it"): an animal's head as a 📦 library object
 * (public/library/objects/anatomy/animal-heads/<id>/entry.json, its `animalHead`), whose skin the head's cloth moves
 * (sim/headCloth.js; the cloth's behaviour stays in src/files/rules/headCloth.json presets.<cloth>, which names its object):
 *
 *   { "animalHead": { "v": 1, "cloth": "dog",
 *       "model": null | "head.glb",     a mesh file in the object's folder (listed in its files), drawn in place of the sculpt:
 *                                       head-local metres (x his left, y up, z forward; the origin the skull's middle, as
 *                                       the cloth's regions and pins are); its vertex colours (COLOR_0) the coat's, its
 *                                       _FUR (m) and _BARE (0..1, over 1.5 wet) attributes the hair's (none: fur and bare
 *                                       below); its first mesh's first primitive
 *       "fur": 0.006, "bare": 0,        the hair's length and the bare skin where the model has no _FUR, _BARE
 *       "sculpt": { "size", "sculptCell", "shells", "colours", "prims" },   the head built of masses (render/sculpt.js)
 *                                       when there is no model (the shipped low-poly one); shells the coat's too
 *       "clothOver": { … }              the cloth preset's fields this mesh needs otherwise (its regions, pins: a better
 *                                       model whose flews sit elsewhere), over the rules' } }
 *
 * So a better model replaces the shipped one without a change of code: its .glb in the folder, "model" naming it.
 *
 *   ANIMAL_HEAD_IDS          the heads shipped (anatomy/animal-heads/…)
 *   animalHeadId(x)          → a head's id ('dog' → 'anatomy/animal-heads/dog'), or null
 *   animalHead(id)           → { id, name, cloth, model (its url, or null), sculpt, fur, bare, clothOver } now, or null
 *                              (the browser: not read yet, its read started; node reads the disk)
 *   animalHeadReady(id)      is it read (or known missing)?
 *   loadAnimalHead(id)       → Promise of it (null: not found)
 *   registerAnimalHead(E)    an entry known (tests, the editor's own)
 *
 * Pure: no three.js, no DOM.
 */
import { objectPath } from './libraryIds.js';

export const ANIMAL_HEAD_FOLDER = 'anatomy/animal-heads';
/** The heads in the library (public/library/objects/anatomy/animal-heads/). */
export const ANIMAL_HEAD_IDS = ['dog'].map((n) => `${ANIMAL_HEAD_FOLDER}/${n}`);
const BASE = 'library/objects/';

/** A head's id from its name or id; null for anything else. */
export function animalHeadId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  const id = s.includes('/') ? s : `${ANIMAL_HEAD_FOLDER}/${s}`;
  return /^anatomy\/animal-heads\/[a-z0-9][a-z0-9-]*$/.test(id) ? id : null;
}

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/** id → its entry, or null (not found); absent: not read yet. */
const RAW = new Map();
const LOADING = new Map();
/** id → the base its files are read from (the browser's library url). */
const BASES = new Map();

export function registerAnimalHead(E, base = BASE) {
  const id = animalHeadId(E?.id);
  if (id) RAW.set(id, E), BASES.set(id, base);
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
  const A = E?.animalHead;
  if (!A || typeof A.cloth !== 'string') return null;
  const S = A.sculpt && Array.isArray(A.sculpt.prims) ? A.sculpt : null;
  const model = typeof A.model === 'string' && A.model ? `${BASES.get(id) ?? BASE}${objectPath(id)}/${A.model.split('/').map(encodeURIComponent).join('/')}` : null;
  if (!S && !model) return null;
  return {
    id, name: E.name ?? id, cloth: A.cloth, model, sculpt: S,
    fur: Number.isFinite(A.fur) ? A.fur : 0, bare: Number.isFinite(A.bare) ? A.bare : 0,
    clothOver: A.clothOver && typeof A.clothOver === 'object' ? A.clothOver : null,
    // (WP-FURBRUSH: its coat groomed with the people's brushes, kept on the entry: models/dogHead.js groomDogHead)
    groom: E.groom && typeof E.groom === 'object' ? E.groom : null,
  };
};

export function animalHeadReady(id0) {
  const id = animalHeadId(id0);
  return !id || entryOf(id) !== undefined;
}
export async function loadAnimalHead(id0, { fetch: F = globalThis.fetch, base = BASE } = {}) {
  const id = animalHeadId(id0);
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
        BASES.set(id, base);
        LOADING.delete(id);
      })());
    await LOADING.get(id);
  }
  return resolve(id, entryOf(id));
}
export function animalHead(id0) {
  const id = animalHeadId(id0);
  if (!id) return null;
  const E = entryOf(id);
  if (E === undefined) {
    loadAnimalHead(id).catch(() => {});
    return null;
  }
  return resolve(id, E);
}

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
 *                                       model whose flews sit elsewhere), over the rules'
 *       "groom": { v, regions, cells, h, zones }   its coat as groomed with the people's brushes (WP-FURBRUSH; sim/groom.js, a
 *                                       dog's: the head's ✂ Groom panel, ui/headClothLab.js), saved here (WP-APEFUR, FEAT-377:
 *                                       saveAnimalHeadGroom) so it ships with the object; an older entry's top-level groom
 *                                       read the same } }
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
 *   entryWithHeadGroom(E, groom) → a copy of the entry with its coat's groom in animalHead.groom (null: none; the old
 *                              top-level groom taken off)
 *   saveAnimalHeadGroom(id, groom, { fetch, base, endpoint }) → Promise of the dev server's answer: its entry read again,
 *                              its groom put in (entryWithHeadGroom) and written as an object save is (POST /__dev/objects,
 *                              scripts/devObjects.mjs; objects/projectLibrary.js saveToProject's), then known here
 *
 * Pure: no three.js, no DOM (the save's read and write by fetch).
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
    // (WP-FURBRUSH: its coat groomed with the people's brushes, kept on the entry: render/dogHead.js groomDogHead; WP-APEFUR: in
    // its animalHead, an old entry's top-level groom read the same)
    groom: isObj(A.groom) ? A.groom : isObj(E.groom) ? E.groom : null,
  };
};

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};

export function entryWithHeadGroom(E, groom) {
  const { groom: _old, ...rest } = E ?? {};
  const A = { ...(isObj(rest.animalHead) ? rest.animalHead : {}) };
  if (isObj(groom)) A.groom = JSON.parse(JSON.stringify(groom));
  else delete A.groom;
  return { ...rest, animalHead: A };
}

export async function saveAnimalHeadGroom(id0, groom, { fetch: F = globalThis.fetch, base = BASE, endpoint = '/__dev/objects' } = {}) {
  const id = animalHeadId(id0);
  if (!id) throw new Error(`not an animal head: ${id0}`);
  let E = null;
  try {
    const r = await F(`${base}${objectPath(id)}/entry.json?fresh=${Date.now()}`, { cache: 'no-store' });
    E = r.ok ? await r.json() : null;
  } catch {
    E = null;
  }
  if (!E?.animalHead) throw new Error(`${id}: its entry could not be read`);
  const entry = entryWithHeadGroom(E, groom);
  // (its picture kept: its file named by its url, scripts/devObjects.mjs keptThumbFile; its files (a model's .glb) sent back as
  // they are, so the index still lists them)
  if (E.thumbFile && !entry.thumb) entry.thumb = `${BASE}${objectPath(id)}/${E.thumbFile}`;
  const files = [];
  for (const name of Array.isArray(E.files) ? E.files : []) {
    const n = typeof name === 'string' ? name : name?.name;
    if (!n) continue;
    const fr = await F(`${base}${objectPath(id)}/${n.split('/').map(encodeURIComponent).join('/')}`);
    if (!fr.ok) throw new Error(`${id}/${n}: ${fr.status}`);
    files.push({ name: n, data: b64(new Uint8Array(await fr.arrayBuffer())) });
  }
  let r;
  try {
    r = await F(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry, files }) });
  } catch (e) {
    throw new Error(`The dev server did not answer (${e?.message ?? e}): saving to the project needs npm run dev (or npm run serve -- --dev-save).`);
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('This server does not save to the project: run npm run dev (or npm run serve -- --dev-save).');
  if (!r.ok) throw new Error(`Saving to the project: ${j.error ?? r.status}`);
  RAW.set(id, entry);
  return j;
}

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

/**
 * Outfits as library objects (FEAT-198: what a figure wears is the library's objects; FEAT-234 SL-1b): an outfit is
 * a data-only 📦 entry, public/library/objects/kit/outfits/<name>/entry.json, its `outfit` block naming the garment
 * objects it is made of and the colours a seed chooses among. Read once at start (this module waits for them at
 * its end, so its importers do: files/publicFiles.js, as ai/kitPresets.js and rig/rigFiles.js read theirs).
 *
 *   { "outfit": { "v": 1, "id": "sailor", "mix": 1, "skin": "medium", "barefoot": false,
 *       "garments": { "cloth": "kit/garments/shirt", …, "hat": { "knit": "kit/headgear/cap", … } },
 *       "choices": { "cloth": { "of": [[r, g, b], …], "shift": 0, "add": 0 }, … } } }
 *
 *   a choice's pick for a seed k (|k| as an integer): of[((k >> shift) + add) % of.length]
 *
 *   OUTFIT_IDS               the outfits read (kit/outfits/…)
 *   OUTFITS                  { <id>: the entry's outfit block } (filled by loadOutfits)
 *   readOutfit(entry)        an entry read and checked → its outfit block (throws with the reason)
 *   dressFor(id, seed, o)    → the figure's outfit for that seed: { id, mix, <choice>: pick, skin, barefoot, …o }
 *   seamanOutfit(seed, o)    → dressFor('kit/outfits/seaman', seed, o): a seaman's clothes for the bare body
 *                              (operator/rig.js 'sailor' outfit; used by world/transport/sea/voyages.js, render/people.js,
 *                              render/bareFigure.js, render/boatCrew.js)
 *   loadOutfits()            read them again (OUTFITS filled in place)
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson } from '../../files/publicFiles.js';

export const OUTFITS_DIR = 'library/objects/';
export const OUTFIT_IDS = ['kit/outfits/seaman'];
export const SEAMAN = 'kit/outfits/seaman';

/** The outfits by id (filled by loadOutfits). */
export const OUTFITS = {};

/** An entry read and checked: → its outfit block. */
export function readOutfit(E) {
  const O = E?.outfit;
  if (!O || typeof O !== 'object' || O.v !== 1) throw new Error(`${E?.id ?? '?'}: not an outfit (no outfit block of v 1)`);
  if (typeof O.id !== 'string' || !O.id) throw new Error(`${E.id}: an outfit has its id`);
  for (const [k, c] of Object.entries(O.choices ?? {})) {
    if (!Array.isArray(c?.of) || !c.of.length) throw new Error(`${E.id}: choice ${k} has nothing to choose from`);
    if (!Number.isInteger(c.shift ?? 0) || !Number.isInteger(c.add ?? 0)) throw new Error(`${E.id}: choice ${k}: shift and add are integers`);
  }
  return O;
}

/** The figure's outfit from outfit `id` for a seed; `o` overrides any field. */
export function dressFor(id, seed = 0, o = {}) {
  const O = OUTFITS[id];
  if (!O) throw new Error(`outfit ${id}: not read`);
  const k = Math.abs(seed | 0);
  const out = { id: O.id, mix: O.mix ?? 1 };
  for (const [key, c] of Object.entries(O.choices ?? {})) out[key] = c.of[((k >> (c.shift ?? 0)) + (c.add ?? 0)) % c.of.length];
  out.skin = o.skin ?? O.skin ?? 'medium';
  out.barefoot = !!(o.barefoot ?? O.barefoot);
  return { ...out, ...o };
}

/** A seaman's clothes for the bare body, the seed choosing among the usual ones. */
export const seamanOutfit = (seed = 0, o = {}) => dressFor(SEAMAN, seed, o);

/** The outfits read (one that will not read is left out with a warning). → [id]. */
export async function loadOutfits() {
  const read = await Promise.all(OUTFIT_IDS.map(async (id) => {
    try { return [id, readOutfit(await readPublicJson(`${OUTFITS_DIR}${id}/entry.json`))]; }
    catch (e) { console.warn(`outfit ${id}: ${e.message}`); return null; }
  }));
  for (const k of Object.keys(OUTFITS)) delete OUTFITS[k];
  for (const r of read) if (r) OUTFITS[r[0]] = r[1];
  return Object.keys(OUTFITS);
}

await loadOutfits();

/**
 * Animal species as presets of the groom (FEAT-180, PLAN3 GS): each species and coat a groom (sim/groom.js) whose
 * regions carry the coat's colours (root, tip) and its markings (pattern, patCol), as data, not a look in code.
 *
 *   the creatures' entries                       the presets that come with the project: each creature's 📦 library
 *                                                entry its species' coats (FEAT-275; files/creatureCoats.js)
 *   loadSpeciesPresets()                         → the project's presets, read once (async); the calls below that
 *                                                need them (speciesPreset, coatOfSpecies, keepGroomPreset) answer
 *                                                from what is read (nothing yet: null, or a throw to keep)
 *   speciesPreset(species, coat)                 the one to start from: this browser's kept one, else the entry's
 *   keepGroomPreset(species, coat, groom)        saved (the Rig: Groom, Save as species preset; the creature's entry
 *                                                written too, rig/groomPanel.js): every animal of that species and
 *                                                coat without a groom of its own is drawn with it
 *   groomPresetOf(species, coat)                 the kept one or null (render/animals.js, each frame: two map
 *                                                lookups, nothing made)
 *   forgetGroomPreset, keptGroomPresets          undone; listed
 *   coatEntryId(species)                         the creature's entry its coats are in (to save one there)
 *   featherTractsOf(species)                     a bird's feather tracts in its entry (FEAT-334: sim/featherCoat.js)
 *
 * A preset not kept is not drawn on the world's animals: the coat shaders (render/animals.js, library/models/animal.json
 * COATS) draw markings of their own that the groom's patterns (spots, stripes, brindle, saddle, tipped) only come
 * near; a preset is drawn once it is chosen and kept.
 */
import { normalizeGroom } from './groom.js';
import { loadCreatureCoats } from '../files/creatureCoats.js';

export const GROOM_PRESETS_FORMAT = 'fireSim.groomPresets';
export const GROOM_PRESETS_KEY = 'fireSim.groomPresets';
export const presetKey = (species, coat) => `${species}/${coat}`;

/* ---------- the project's: the creatures' entries ---------- */
// (species → { id, name, coats: [coat] }; 'sp/coat' → { species, coat, label, groom, id }; every coat key)
let CAT = null;
let loading = null;
const NONE = Object.freeze({});

/** The project's presets read from the creatures' entries (once; fresh: again). → { 'species/coat': preset }. */
export function loadSpeciesPresets(opts = {}) {
  if (CAT && !opts.fresh) return Promise.resolve(CAT.presets);
  if (loading && !opts.fresh) return loading;
  const p = loadCreatureCoats(opts).then((c) => {
    const presets = {};
    for (const [k, P] of Object.entries(c.presets)) {
      const groom = normalizeGroom(P.groom, 'animal');
      if (groom && c.species[P.species]) presets[k] = { species: P.species, coat: P.coat, label: String(P.label).slice(0, 80), groom, id: P.id };
    }
    CAT = { species: c.species, presets, coats: new Set(Object.values(c.species).flatMap((S) => S.coats)), tracts: c.tracts ?? {} };
    if (loading === p) loading = null;
    return presets;
  }, (e) => {
    if (loading === p) loading = null;
    throw e;
  });
  loading = p;
  return p;
}
/** The project's presets as read (none yet: empty). */
export const builtinGroomPresets = () => CAT?.presets ?? NONE;
/** A bird species' feather tracts as its entry has them (FEAT-334: sim/featherCoat.js normalizeTracts), or null (none read yet). */
export const featherTractsOf = (species) => CAT?.tracts?.[species] ?? null;
/** The species with coats (read): [key]. */
export const presetSpecies = () => Object.keys(CAT?.species ?? NONE);
/** A species' coats (read), its first the one it wears by default: [coat]. */
export const speciesCoats = (species) => CAT?.species[species]?.coats ?? [];
/** The creature's entry a species' coats are in, or null. */
export const coatEntryId = (species) => CAT?.species[species]?.id ?? null;
const labelOf = (species, coat) => CAT?.presets[presetKey(species, coat)]?.label ?? `${CAT?.species[species]?.name ?? species} — ${coat}`;

/** The coat a species' animal wears: its own when the species has it, else the species' first (none read: null). */
export function coatOfSpecies(species, coat) {
  const coats = speciesCoats(species);
  return coats.includes(coat) ? coat : coats[0] ?? null;
}

/** A presets file cleaned: { format, v: 1, presets: { 'species/coat': { species, coat, label, groom } } } (unknown species dropped). */
export function normalizePresetsFile(j) {
  const presets = {};
  for (const [k, p] of Object.entries(j?.presets ?? {})) {
    const [s0, c0] = String(k).split('/');
    const species = CAT?.species[p?.species] ? p.species : CAT?.species[s0] ? s0 : null;
    if (!species) continue;
    const coat = coatOfSpecies(species, p?.coat ?? c0);
    const groom = normalizeGroom(p?.groom, 'animal');
    if (!coat || !groom) continue;
    presets[presetKey(species, coat)] = { species, coat, label: String(p?.label ?? labelOf(species, coat)).slice(0, 80), groom };
  }
  return { format: GROOM_PRESETS_FORMAT, v: 1, presets };
}

/* ---------- kept in this browser ---------- */
let KEPT = null; // species → coat → groom (the renderer's lookup)
let keptFrom = null;
const store = (s) => s ?? globalThis.localStorage ?? null;
function load(storage) {
  const S = store(storage);
  if (KEPT && keptFrom === S) return KEPT;
  KEPT = new Map();
  keptFrom = S;
  let j = null;
  try {
    j = JSON.parse(S?.getItem(GROOM_PRESETS_KEY) ?? 'null');
  } catch {
    j = null;
  }
  // (as kept: its species and coat were checked when it was kept; the project's may not be read yet)
  for (const [k, p] of Object.entries(j?.presets ?? {})) {
    const [s0, c0] = String(k).split('/');
    const species = String(p?.species ?? s0), coat = String(p?.coat ?? c0);
    const groom = normalizeGroom(p?.groom, 'animal');
    if (!species || !coat || !groom) continue;
    if (!KEPT.has(species)) KEPT.set(species, new Map());
    KEPT.get(species).set(coat, groom);
  }
  // (one kept: the species' coats read, for an animal of no coat of its own: its first)
  if (KEPT.size && !CAT) loadSpeciesPresets().catch(() => {});
  return KEPT;
}
function write(storage) {
  const S = store(storage);
  const presets = {};
  for (const [sp, m] of load(storage)) for (const [coat, groom] of m) presets[presetKey(sp, coat)] = { species: sp, coat, label: labelOf(sp, coat), groom };
  try {
    S?.setItem(GROOM_PRESETS_KEY, JSON.stringify({ format: GROOM_PRESETS_FORMAT, v: 1, presets }));
  } catch {
    // (storage full or absent: kept for this page only)
  }
}
/** The kept preset of a species and coat (its first coat where it has not that one), or null. Each frame: no allocation. */
export function groomPresetOf(species, coat, storage) {
  const m = load(storage).get(species);
  if (!m) return null;
  const g = m.get(coat);
  if (g) return g;
  if (!CAT || CAT.coats.has(coat)) return null;
  return m.get(coatOfSpecies(species, coat)) ?? null;
}
/** A species and coat's preset kept (every animal of them without a groom of its own drawn so). → the groom kept. */
export function keepGroomPreset(species, coat, groom, storage) {
  if (!CAT) throw new Error('The species’ coats are not read yet (loadSpeciesPresets)');
  if (!CAT.species[species]) throw new Error(`No species “${species}”`);
  const c = coatOfSpecies(species, coat);
  const g = normalizeGroom(groom, 'animal');
  if (!c || !g) throw new Error('Nothing to keep: the groom is empty');
  const K = load(storage);
  if (!K.has(species)) K.set(species, new Map());
  K.get(species).set(c, g);
  write(storage);
  return g;
}
export function forgetGroomPreset(species, coat, storage) {
  const m = load(storage).get(species);
  const c = m?.has(coat) ? coat : coatOfSpecies(species, coat);
  const had = !!m?.delete(c);
  if (m && !m.size) KEPT.delete(species);
  if (had) write(storage);
  return had;
}
/** The kept presets: [{ species, coat, groom }]. */
export function keptGroomPresets(storage) {
  const out = [];
  for (const [species, m] of load(storage)) for (const [coat, groom] of m) out.push({ species, coat, groom });
  return out;
}
/** The preset to start from: { species, coat, label, groom, kept } (this browser's kept one, else the creature's entry's), or null. */
export function speciesPreset(species, coat, storage) {
  if (!CAT?.species[species]) return null;
  const c = coatOfSpecies(species, coat);
  const kept = groomPresetOf(species, c, storage);
  const B = CAT.presets[presetKey(species, c)];
  if (kept) return { species, coat: c, label: labelOf(species, c), groom: kept, kept: true };
  return B ? { species: B.species, coat: B.coat, label: B.label, groom: B.groom, kept: false } : null;
}
/** The project's preset of a species and coat set as read (a coat saved into its creature's entry: rig/groomPanel.js). */
export function setProjectPreset(species, coat, groom) {
  const g = normalizeGroom(groom, 'animal');
  const B = CAT?.presets[presetKey(species, coat)];
  if (B && g) B.groom = g;
  return !!(B && g);
}
/** (Tests: the kept presets read again from storage.) */
export function reloadGroomPresets() {
  KEPT = null;
  keptFrom = null;
}

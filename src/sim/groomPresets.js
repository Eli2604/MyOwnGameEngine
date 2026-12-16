/**
 * Animal species as presets of the groom (FEAT-180, PLAN3 GS): each species and coat a groom (sim/groom.js) whose
 * regions carry the coat's colours (root, tip) and its markings (pattern, patCol), as data, not a look in code.
 *
 *   public/examples/grooms/species.groom.json   the presets that come with the project (`fireSim.groomPresets`
 *                                                v1: presets { 'species/coat': { species, coat, label, groom } })
 *   speciesPreset(species, coat)                 the one to start from: this browser's kept one, else the file's
 *   keepGroomPreset(species, coat, groom)        saved (the Rig: Groom, Save as species preset): every animal of
 *                                                that species and coat without a groom of its own is drawn with it
 *   groomPresetOf(species, coat)                 the kept one or null (render/animals.js, each frame: two map
 *                                                lookups, nothing made)
 *   forgetGroomPreset, keptGroomPresets, groomPresetsFile(kept)   undone; listed; written as a file
 *
 * A preset not kept is not drawn on the world's animals: the coat shaders (render/animals.js, models/animal.js
 * COATS) draw markings of their own that the groom's patterns (spots, stripes, brindle, saddle, tipped) only come
 * near; a preset is drawn once it is chosen and kept.
 */
import { SPECIES, COATS } from '../models/animal.js';
import { normalizeGroom } from './groom.js';
import BUILTIN from '../../public/examples/grooms/species.groom.json' with { type: 'json' };

export const GROOM_PRESETS_FORMAT = 'fireSim.groomPresets';
export const GROOM_PRESETS_KEY = 'fireSim.groomPresets';
export const presetKey = (species, coat) => `${species}/${coat}`;
/** The coat a species' animal wears: its own when the species has it, else the species' first. */
export function coatOfSpecies(species, coat) {
  const coats = SPECIES[species]?.coats ?? [];
  return coats.includes(coat) && COATS[coat] ? coat : coats.find((c) => COATS[c]) ?? null;
}

/** A presets file cleaned: { format, v: 1, presets: { 'species/coat': { species, coat, label, groom } } } (unknown species dropped). */
export function normalizePresetsFile(j) {
  const presets = {};
  for (const [k, p] of Object.entries(j?.presets ?? {})) {
    const [s0, c0] = String(k).split('/');
    const species = SPECIES[p?.species] ? p.species : SPECIES[s0] ? s0 : null;
    if (!species) continue;
    const coat = coatOfSpecies(species, p?.coat ?? c0);
    const groom = normalizeGroom(p?.groom, 'animal');
    if (!coat || !groom) continue;
    presets[presetKey(species, coat)] = { species, coat, label: String(p?.label ?? `${SPECIES[species].label} — ${coat}`).slice(0, 80), groom };
  }
  return { format: GROOM_PRESETS_FORMAT, v: 1, presets };
}
export const BUILTIN_GROOM_PRESETS = normalizePresetsFile(BUILTIN).presets;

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
  for (const p of Object.values(normalizePresetsFile(j).presets)) {
    if (!KEPT.has(p.species)) KEPT.set(p.species, new Map());
    KEPT.get(p.species).set(p.coat, p.groom);
  }
  return KEPT;
}
function write(storage) {
  const S = store(storage);
  const presets = {};
  for (const [sp, m] of load(storage)) for (const [coat, groom] of m) presets[presetKey(sp, coat)] = { species: sp, coat, label: BUILTIN_GROOM_PRESETS[presetKey(sp, coat)]?.label ?? `${SPECIES[sp].label} — ${coat}`, groom };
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
  return m.get(coat) ?? (COATS[coat] ? null : m.get(coatOfSpecies(species, coat))) ?? null;
}
/** A species and coat's preset kept (every animal of them without a groom of its own drawn so). → the groom kept. */
export function keepGroomPreset(species, coat, groom, storage) {
  if (!SPECIES[species]) throw new Error(`No species “${species}”`);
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
  const c = coatOfSpecies(species, coat);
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
/** The preset to start from: { species, coat, label, groom, kept } (this browser's kept one, else the project's file's), or null. */
export function speciesPreset(species, coat, storage) {
  if (!SPECIES[species]) return null;
  const c = coatOfSpecies(species, coat);
  const kept = groomPresetOf(species, c, storage);
  const B = BUILTIN_GROOM_PRESETS[presetKey(species, c)];
  if (kept) return { species, coat: c, label: B?.label ?? `${SPECIES[species].label} — ${c}`, groom: kept, kept: true };
  return B ? { ...B, kept: false } : null;
}
/** The project's presets with the kept ones over them, as a file (to put in public/examples/grooms/). */
export function groomPresetsFile(storage) {
  const presets = { ...BUILTIN_GROOM_PRESETS };
  for (const p of keptGroomPresets(storage)) presets[presetKey(p.species, p.coat)] = { species: p.species, coat: p.coat, label: BUILTIN_GROOM_PRESETS[presetKey(p.species, p.coat)]?.label ?? `${SPECIES[p.species].label} — ${p.coat}`, groom: p.groom };
  return { format: GROOM_PRESETS_FORMAT, v: 1, note: BUILTIN.note, presets };
}
/** (Tests: the kept presets read again from storage.) */
export function reloadGroomPresets() {
  KEPT = null;
  keptFrom = null;
}

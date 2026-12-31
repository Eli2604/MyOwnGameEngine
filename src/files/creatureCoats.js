/**
 * The creatures' coats (FEAT-275): each species' coats, a groom preset each (sim/groom.js regions with the coat's
 * colours at the root and tip and its markings), kept in its creature's 📦 library entry, not in a file of their own:
 *
 *   public/library/objects/creatures/<group>/<name>/entry.json
 *     species   the species key the coats are of (library/models/animal.json SPECIES: 'grassSnake' in grass-snake/)
 *     coats     { <coat>: { species?, label, colours?, groom, featherTracts? } }, in the species' order (its first the one it
 *               wears by default); a coat of another species names it (the leopard, a coat of the tiger's entry; the
 *               magpie on the crow's, its featherTracts its own)
 *               colours: the coat shaders' colours (WP-COATS2: library/models/animal.json COATS, read through files/coatColours.js)
 *     groomFlow the way its coats lie by region in its rest frame (WP-FUR, sim/kindGroom.js; each coat's `flow`)
 *
 *   loadCreatureCoats({ read, fresh })   → the catalog (read once, cached): every creatures/ entry of
 *                                          library/objects/index.json read, those with coats kept:
 *                                          { species: { sp: { id, name, coats: [coat] } },
 *                                            presets: { 'sp/coat': { species, coat, label, groom, id } },
 *                                            tracts: { sp: a bird's featherTracts (sim/featherCoat.js, FEAT-334) } }
 *   catalogOfEntries(entries)            the same from entries in hand (tests, the dev server)
 *   coatsOfEntry(E)                      → [{ species, coat, label, groom }] an entry's coats
 *   entryWithCoat(E, species, coat, groom)  → a copy of the entry with that coat's groom (to save it: an object save; the
 *                                          coat's other fields, its colours, featherTracts, kept)
 *   isCoatColours(v)                     whether v is a coat's colours (an object, its base an rgb triple)
 *
 * Pure but for the read (files/publicFiles.js): no three.js, no DOM.
 */
import { readPublicJson } from './publicFiles.js';

const BASE = 'library/objects/';
const isCreature = (id) => String(id ?? '').startsWith('creatures/');

/** Whether v is a coat's colours (coats.<coat>.colours: an object, its base an rgb triple; WP-COATS2). */
export const isCoatColours = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.base) && v.base.length === 3 && v.base.every((x) => typeof x === 'number');

/** An entry's coats: [{ species, coat, label, groom, flow }] (none: []; flow its entry's groomFlow or null). */
export function coatsOfEntry(E) {
  const C = E?.coats;
  if (!C || typeof C !== 'object' || typeof E.species !== 'string') return [];
  const out = [];
  for (const [coat, v] of Object.entries(C)) {
    if (!v || typeof v !== 'object' || !v.groom || typeof v.groom !== 'object') continue;
    out.push({ species: typeof v.species === 'string' ? v.species : E.species, coat, label: String(v.label ?? coat), groom: v.groom, flow: E.groomFlow && typeof E.groomFlow === 'object' ? E.groomFlow : null });
  }
  return out;
}

/** The catalog from entries (see the top); the first entry naming a species and coat has it. */
export function catalogOfEntries(entries) {
  const species = {};
  const presets = {};
  const tracts = {};
  for (const E of entries ?? []) {
    for (const c of coatsOfEntry(E)) {
      const key = `${c.species}/${c.coat}`;
      if (presets[key]) continue;
      const S = (species[c.species] ??= { id: E.id, name: c.species === E.species ? String(E.name ?? c.species) : c.label, coats: [] });
      S.coats.push(c.coat);
      presets[key] = { ...c, id: E.id };
    }
  }
  // (a bird's feather tracts, FEAT-334: its entry's, by its species; a coat of another species' its own, WP-BIRDS3: the
  // magpie's on the crow's entry, the mallard's on the gull's)
  for (const E of entries ?? []) if (typeof E?.species === 'string' && E.featherTracts && typeof E.featherTracts === 'object') tracts[E.species] ??= E.featherTracts;
  for (const E of entries ?? []) for (const v of Object.values(E?.coats ?? {})) if (typeof v?.species === 'string' && v.featherTracts && typeof v.featherTracts === 'object') tracts[v.species] ??= v.featherTracts;
  return { species, presets, tracts };
}

let cached = null;
/** The catalog: the creatures' entries read through the library's index (cached; fresh: read again). */
export function loadCreatureCoats({ read = readPublicJson, fresh = false } = {}) {
  if (cached && !fresh) return cached;
  const p = (async () => {
    const I = await read(`${BASE}index.json`);
    const ids = (I?.items ?? []).map((it) => it?.id).filter(isCreature);
    const entries = await Promise.all(ids.map((id) => read(`${BASE}${id}/entry.json`).catch(() => null)));
    return catalogOfEntries(entries.filter(Boolean));
  })();
  cached = p;
  p.catch(() => cached === p && (cached = null));
  return p;
}

/** A copy of a creature's entry with a coat's groom (the coat added if it had not it; another species' named on it). */
export function entryWithCoat(E, species, coat, groom, label = null) {
  if (!E || typeof E !== 'object') throw new Error('No entry');
  const was = E.coats?.[coat];
  const sp = E.species ?? species;
  // (its other fields kept: its colours, a bird's own tracts; WP-COATS2)
  const { species: _s, label: _l, groom: _g, ...rest } = was ?? {};
  const c = { ...(species !== sp ? { species } : {}), label: String(label ?? was?.label ?? coat), ...JSON.parse(JSON.stringify(rest)), groom: JSON.parse(JSON.stringify(groom)) };
  return { ...E, species: sp, coats: { ...(E.coats ?? {}), [coat]: c } };
}

/**
 * An object's looks, as a picker offers them (PLAN3 HL): an object with entry.looks (the frigate's flags, GW: her
 * parts' maps a look's files) or a figure with variants (a dog's breed, an ape's build, a cat's species: FEAT-200,
 * PLAN3 GY, drawn from its figure by render/importedModels.js). Either is named '<id>#<look>' where it is placed.
 *
 *   objectLooks(E)          → { kind: 'look' | 'variant', default, list: [{ key, label }] }, or null (it has none)
 *   lookedId(E, key)        → '<id>#<key>' (its default, or none: its id)
 *   splitLook('a/b#c')      → ['a/b', 'c'] (no look: [id, null])
 *   FIGURE_VARIANTS         by object id: the creature pick's kind (objects/creatures.js) and its variants, the first its default
 *   objectCoats(E)          → a creature's coats as its looks (FEAT-275: entry.coats, each a groom preset of its species):
 *                             { default, list: [{ key, label, species }] }, or null; beside its looks or variants
 *   coatColors(E, key)      → { part: '#rrggbb' } its parts tinted with the coat's colours (the stage's preview of it)
 *   coatPlacement(E, key)   → the animal it is placed as in that coat: { species, coat, body } (body: its id, rigged)
 *
 * Pure: node and the page.
 */
import { BREEDS } from '../files/creatures.js';
import { tackKind, tackOffer } from '../sim/animalTack.js';

const cap = (s) => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** The figures whose variants an id may name (render/importedModels.js variantModel builds each). */
export const FIGURE_VARIANTS = {
  'creatures/animals/dog-shepherd': { pick: 'dog', list: Object.keys(BREEDS).map((k) => ({ key: k, label: BREEDS[k].label ?? cap(k) })) },
  // (render/animals.js PARTS_FIGURES: the felines drawn from the cat's figure)
  'creatures/animals/cat': { pick: 'sp', list: ['cat', 'tiger', 'leopard', 'lion'].map((k) => ({ key: k, label: cap(k) })) },
  // (render/apeAnatomy.js APE_BUILDS)
  'creatures/animals/gorilla-silverback': { pick: 'ape', list: ['silverback', 'blackback', 'female', 'young'].map((k) => ({ key: k, label: cap(k) })) },
  'creatures/animals/chimpanzee': { pick: 'ape', list: ['chimpanzee', 'chimpanzeeFemale', 'chimpanzeeYoung'].map((k) => ({ key: k, label: cap(k) })) },
};

/** An id and the look it names ('<id>#<look>'). */
export function splitLook(id) {
  const s = String(id ?? '');
  const k = s.indexOf('#');
  return k < 0 ? [s, null] : [s.slice(0, k), s.slice(k + 1) || null];
}

/** Its looks (see the top), or null. */
export function objectLooks(E) {
  if (!E?.id) return null;
  const V = E.looks?.variants;
  if (V && Object.keys(V).length) {
    const list = Object.entries(V).map(([key, L]) => ({ key, label: L?.name ?? cap(key) }));
    return { kind: 'look', default: V[E.looks.default] ? E.looks.default : list[0].key, list };
  }
  const F = FIGURE_VARIANTS[E.id];
  return F ? { kind: 'variant', default: F.list[0].key, list: F.list.slice() } : null;
}

/** The id it is placed under in that look: '<id>#<key>'; its default, an unknown key or none: its id. */
export function lookedId(E, key) {
  const id = splitLook(E?.id)[0];
  const L = objectLooks(E);
  if (!L || !key || key === L.default || !L.list.some((l) => l.key === key)) return id;
  return `${id}#${key}`;
}

/** A creature's coats (entry.coats: FEAT-275), as a picker offers them; null without any. */
export function objectCoats(E) {
  const C = E?.coats;
  if (!E?.id || !C || typeof C !== 'object' || typeof E.species !== 'string') return null;
  const list = Object.entries(C)
    .filter(([, v]) => v?.groom)
    .map(([key, v]) => ({ key, label: String(v.label ?? cap(key)), species: typeof v.species === 'string' ? v.species : E.species }));
  return list.length ? { default: list[0].key, list } : null;
}

// (a part's name to the groom region whose colours it shows: sim/groom.js CREATURE_REGIONS; eyes, beaks, hooves untinted)
const UNTINTED = /eye|pupil|beak|bill|claw|talon|hoof|horn|antler|tusk|teeth|tooth|tongue|nail/i;
const regionOfPart = (n) => (/tail/i.test(n) ? 'tail' : /leg|foot|feet|paw|arm/i.test(n) ? 'leg' : /head|neck|jaw|ear|muzzle|snout|face/i.test(n) ? 'head' : 'trunk');
/** Its parts tinted with a coat's colours (each part its region's root colour): { part: '#rrggbb' }; none: {}. */
export function coatColors(E, key) {
  const R = E?.coats?.[key]?.groom?.regions;
  if (!R) return {};
  const out = {};
  for (const p of E.parts ?? []) {
    const part = String(p?.name ?? '').replace(/^object \/ /, '');
    if (!part || UNTINTED.test(part)) continue;
    const c = R[regionOfPart(part)]?.root ?? R.trunk?.root;
    if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) out[part] = c;
  }
  return out;
}

/**
 * The tack a creature of the library may be placed wearing (FEAT-461): its entry's wears.tack (a horse's saddle, bridle,
 * reins; a dog's collar, leash) and the cloth of its wears.cloth that is a kit object (a knight's horse's barding and
 * caparison, FEAT-465), its kind's (sim/animalTack.js tackOffer) → { kind ('dog' | 'horse'), breed, list: [{ key, label }] }
 * or null.
 */
export function objectTack(E) {
  const W = E?.wears?.tack;
  if (!E?.id || !Array.isArray(W) || typeof E.species !== 'string') return null;
  const kind = E.species === 'dog' ? 'dog' : tackKind({ species: E.species });
  const C = Array.isArray(E.wears.cloth) ? E.wears.cloth : [];
  const list = tackOffer(kind).filter((t) => (t.table === 'tack' && W.includes(t.key)) || (t.table === 'cloth' && t.object && kind !== 'dog' && C.includes(t.key))).map((t) => ({ key: t.key, label: t.label }));
  if (!list.length) return null;
  const breed = kind === 'dog' ? Object.keys(BREEDS).find((b) => E.id.endsWith('-' + b)) ?? 'shepherd' : null;
  return { kind, breed, list };
}

/** The animal a creature is placed as in one of its coats: { species, coat, body } (body: its id when it is rigged to move as one), or null. */
export function coatPlacement(E, key) {
  const L = objectCoats(E)?.list.find((l) => l.key === key);
  if (!L) return null;
  return { species: L.species, coat: key, body: E.rig?.kind === 'quadruped' ? E.id : '' };
}

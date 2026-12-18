/**
 * An object's looks, as a picker offers them (PLAN3 HL): an object with entry.looks (the frigate's flags, GW: her
 * parts' maps a look's files) or a figure with variants (a dog's breed, an ape's build, a cat's species: FEAT-200,
 * PLAN3 GY, drawn from its figure by render/importedModels.js). Either is named '<id>#<look>' where it is placed.
 *
 *   objectLooks(E)          → { kind: 'look' | 'variant', default, list: [{ key, label }] }, or null (it has none)
 *   lookedId(E, key)        → '<id>#<key>' (its default, or none: its id)
 *   splitLook('a/b#c')      → ['a/b', 'c'] (no look: [id, null])
 *   FIGURE_VARIANTS         by object id: the creature pick's kind (objects/creatures.js) and its variants, the first its default
 *
 * Pure: node and the page.
 */
import { BREEDS } from '../models/dog.js';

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

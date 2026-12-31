/**
 * The names Edit world shows for a placed creature or person (FEAT-294): in the objects list (the outliner), its
 * right-click menu's title and the selection's title. An animal by its species and its own name ("Red deer",
 * "Horse 2", "Bella (Horse)"), with its species' icon, not "Animal"; a dog by its name and breed; a soldier, a squad,
 * a group by theirs. And the kind of every object, for the list's filter (animals, people, vehicles, buildings…).
 *
 *   plainName(label)                 a label without what is in brackets ("Red deer (a herd…)" → "Red deer")
 *   creatureName(ob)                 → { name, icon, tag, own } for an animal, a dog, a person; else null
 *   objectNames(nodes)               → one per node (null: not a creature or person): { name, label, icon, tag, own },
 *                                      the same name twice or more numbered in the list's order ("Horse 1", "Horse 2")
 *   OBJECT_KINDS                     the filter's kinds: [[id, label]]
 *   objectKind(ob, category)         its kind (category: the outliner's branch, editor.js outlinerCategory)
 *
 * Pure: no DOM, no three.js (test/animalList.test.js).
 */
import { SPECIES } from '../files/creatures.js';
import { BREEDS } from '../files/creatures.js';
import { MODELS } from '../models/index.js';
import { GROUP_KINDS } from '../ai/groups.js';

/** A label without what is in brackets at its end. */
export const plainName = (label) => String(label ?? '').replace(/\s*\(.*\)\s*$/, '').trim();

/** The species' icons (a species not named: its kind's). */
const SPECIES_ICONS = { horse: '🐎', deer: '🦌', boar: '🐗', fox: '🦊', cattle: '🐄', sheep: '🐑', goat: '🐐', elephant: '🐘', cat: '🐈', tiger: '🐅', leopard: '🐆', lion: '🦁', squirrel: '🐿', rabbit: '🐇', mouse: '🐁', eagle: '🦅', owl: '🦉', bat: '🦇', chicken: '🐔', gull: '🕊', pigeon: '🕊', mallard: '🦆' };
const KIND_ICONS = { feline: '🐈', squirrel: '🐿', rabbit: '🐇', mouse: '🐁', snake: '🐍', ungulate: '🐾', fox: '🦊', bird: '🐦' };
/** The people's and the other creatures' icons, by their object's type. */
const TYPE_ICONS = { enemy: '🧍', squad: '🪖', campPatrol: '🪖', cavalry: '🏇', actor: '🎭', dragon: '🐉', agentGroup: '👥' };
/** The objects that are people (no voxels of their own: rigged figures). */
const PEOPLE = new Set(['enemy', 'squad', 'campPatrol', 'cavalry', 'actor']);

/** An animal's, a dog's or a person's name, icon and tag; null for any other object. own: its own name (renamed, a dog's). */
export function creatureName(ob) {
  if (!ob) return null;
  const p = ob.params ?? {};
  const own = typeof ob.label === 'string' && ob.label.trim() ? ob.label.trim() : null;
  if (ob.type === 'animal') {
    const S = SPECIES[p.species] ?? SPECIES.cat;
    const species = plainName(S.label);
    const n = Math.max(1, Math.round(p.count ?? 1));
    const tag = [own ? species : null, n > 1 ? `×${n}` : null, p.dead ? 'dead' : null].filter(Boolean).join(' ');
    return { name: own ? `${own}` : species, icon: SPECIES_ICONS[p.species] ?? KIND_ICONS[S.kind] ?? '🐾', tag, own: !!own, species };
  }
  if (ob.type === 'dog') {
    const B = BREEDS[p.breed] ?? BREEDS.shepherd;
    const breed = plainName(B.label);
    const name = own ?? (typeof p.name === 'string' && p.name.trim() ? p.name.trim() : null);
    return { name: name ?? breed, icon: p.breed === 'wolf' ? '🐺' : '🐕', tag: name ? breed : '', own: !!name, species: breed };
  }
  if (ob.type === 'agentGroup') {
    const G = GROUP_KINDS[p.kind];
    const name = own ?? (typeof p.name === 'string' && p.name.trim() ? p.name.trim() : null);
    return { name: name ?? plainName(G?.label ?? 'Group'), icon: G?.icon ?? '👥', tag: name ? plainName(G?.label ?? '') : '', own: !!name };
  }
  if (PEOPLE.has(ob.type) || ob.type === 'dragon') {
    const kind = plainName(MODELS[ob.type]?.label ?? ob.type);
    // (his own name: renamed, a squad's, a soldier of the Rig's library: its agent's)
    const name = own ?? (typeof p.name === 'string' && p.name.trim() ? p.name.trim() : null) ?? (typeof p.agent === 'string' && p.agent ? p.agent : null) ?? (ob.type === 'squad' && p.unit ? `Squad ${p.unit}` : null);
    const n = Math.round(p.count ?? 1);
    const tag = [name ? kind : null, n > 1 ? `×${n}` : null].filter(Boolean).join(' ');
    return { name: name ?? kind, icon: TYPE_ICONS[ob.type] ?? '🧍', tag, own: !!name };
  }
  return null;
}

/** One per node: its name numbered among the others of that name ("Horse 1", "Horse 2"), null for any other object. */
export function objectNames(nodes) {
  return numberDuplicates(nodes.map(creatureName));
}

/** The items (null or { name, own }) labelled: a name not their own that comes twice or more numbered in order. */
export function numberDuplicates(items) {
  const counts = new Map();
  for (const it of items) if (it && !it.own) counts.set(it.name, (counts.get(it.name) ?? 0) + 1);
  const seen = new Map();
  return items.map((it) => {
    if (!it) return null;
    if (it.own || counts.get(it.name) < 2) return { ...it, label: it.name };
    const n = (seen.get(it.name) ?? 0) + 1;
    seen.set(it.name, n);
    return { ...it, label: `${it.name} ${n}` };
  });
}

/** The list's filter: its kinds, in order. */
export const OBJECT_KINDS = [
  ['all', 'All kinds'],
  ['animals', '🐾 Animals'],
  ['people', '🧍 People'],
  ['vehicles', '🚗 Vehicles'],
  ['buildings', '🏠 Buildings & places'],
  ['nature', '🌳 Nature & ground'],
  ['lights', '💡 Lights & cameras'],
  ['other', '▦ Other'],
];
/** The outliner's branches (editor.js OUTLINER_CATS) by kind. */
const CATEGORY_KIND = {
  Animals: 'animals',
  People: 'people',
  Groups: 'people',
  Characters: 'people',
  Vehicles: 'vehicles',
  Voyages: 'vehicles',
  Railway: 'vehicles',
  'Cover & buildings': 'buildings',
  'Military base': 'buildings',
  Places: 'buildings',
  'Places & rooms': 'buildings',
  'Port & highway': 'buildings',
  'Camp & power': 'buildings',
  Nature: 'nature',
  Trees: 'nature',
  'World & ground': 'nature',
  'Water & air': 'nature',
  Lights: 'lights',
  'Cameras & film': 'lights',
};
/** An object's kind for the filter: an animal, a dog, a herd, a flock, a dragon are animals; the rest by its branch. */
export function objectKind(ob, category) {
  if (ob?.type === 'animal' || ob?.type === 'dog' || ob?.type === 'dragon') return 'animals';
  if (ob?.type === 'agentGroup') return GROUP_KINDS[ob.params?.kind]?.cat === 'animals' ? 'animals' : 'people';
  return CATEGORY_KIND[category] ?? 'other';
}

/**
 * Every rig of every rig file as a Rig workbench item (WP-F: FEAT-170, FEAT-206), and the Rig's Object list built from
 * them: each rig listed once. The folder's index (public/examples/rigs/index.json `items`) names an item for each rig,
 * file#rig (the first item naming a rig is its own; others are aliases: heli → helicopter). The Rig's own kinds (the
 * dragon, the helicopter, a car …) and the picks of rig/objects.js (a dog, the tank, the shark …) carry the item of their
 * rig; every other rig (the volcano, the feast, the smithy, the cenote, the climbing gym, the catapult, the naval
 * launcher, the doors, the cranes …) is listed in the group of what it is: places, vehicles, weapons, doors … One way
 * opens them all: rigPickTarget, and the workbench has the same sections for each (rig/rigWorkbench.js RIG_SECTIONS).
 *
 *   rigFileItems()              [{ item, value: 'rig:<item>', file, id, label, object, driver, tuning, groups, layout }]
 *                               every rig, in the index's order (a file's rigs in the file's)
 *   rigItemOf(item)             one of them by its item id (or an alias), or null
 *   itemOfRig(file, id)         the item id that names file#rig (the first), or null
 *   rigFilesWithoutItem()       the files none of whose rigs has an item ([] when every file is in the workbench)
 *   rigObjectList({ kinds, creatures })   the Object list: [{ group (null: the Rig's own kinds, at the top), items:
 *                               [{ value, label, item? }] }], each rig's item once (kinds: rig/objects.js RIG_OBJECTS,
 *                               creatures: its rigCreatures())
 *   listedRigItems(list)        [item] of a list (a rig twice: twice here)
 *   objectHasRigItem(id)        a 📦 object some rig file rigs: listed as that rig, not again as a rigged object
 *   rigPickTarget(value, o)     what the Rig shows for a pick of the list ('dragon', 'cr:shark', 'rig:volcano', 'obj:<id>')
 *   rigTargetForRigItem(item, { getEntry, forCreature, forEntry })
 *                               what the Rig shows for a rig: its own kind (the dragon), the parts rig on the parts' stage,
 *                               a stand-in of its kind (the tank, a dog, the shark), its 📦 object rigged (the frigate on
 *                               her pivots), else a stand-in of its own ('rigItem': its object drawn from its file, or a
 *                               marker when it has none); bench: item, the workbench kept on its rig (not for the Rig's
 *                               own kinds: their stage finds it)
 *   rigItemStandInKind(item)    WP-RIGCLOSEUP: the workbench kind of a rig item that is a dog's or an animal's own entry
 *                               (horse → 'animal', dog → 'dog'), else null
 *   closeUpRouteOf(pick)        WP-RIGCLOSEUP: how ?closeUp= is opened for a ?pick=: 'beast' (dog:, sp:), 'creature' (cr:),
 *                               else 'person'
 *   rigAskedByUrl(search)       WP-RIGCLOSEUP: the Rig object a page address asks for (?obj=, ?pick=, ?dragon, ?phoenix,
 *                               ?tab=dragon|phoenix|heli), or null (editor/editor.js)
 *
 * Pure: no three.js, no DOM.
 */
import { RIG_FILE_NAMES, RIG_FILE_EXT, ITEM_RIG_FILES, rigFile, rigsOfObject } from './rigFiles.js';

/** A pick's prefix in the Rig's Object list ('rig:volcano'). */
export const RIG_ITEM_PICK = 'rig:';

/** The item id naming file#id in the index (the first), or null. */
export function itemOfRig(file, id) {
  for (const [item, [f, r]] of Object.entries(ITEM_RIG_FILES)) if (f === file && r === id) return item;
  return null;
}

/** Every rig of every file the index reads, with its item (null: none names it). */
export function rigFileItems() {
  const out = [];
  for (const file of RIG_FILE_NAMES) {
    const F = rigFile(file);
    for (const [id, r] of Object.entries(F?.rigs ?? {})) {
      const item = itemOfRig(file, id);
      const T = r.tuning && typeof r.tuning === 'object' ? Object.keys(r.tuning) : [];
      const groups = [...new Set(T.map((k) => (k.indexOf('.') > 0 ? k.slice(0, k.indexOf('.')) : '')))].filter(Boolean);
      out.push({
        item, value: item ? RIG_ITEM_PICK + item : null, file, id,
        label: `${r.label ?? id} · ${file}${RIG_FILE_EXT}`,
        object: typeof r.object === 'string' && r.object ? r.object : null,
        driver: r.driver ?? null,
        tuning: T.length, groups,
        layout: !!(r.layout && Object.keys(r.layout).length),
      });
    }
  }
  return out;
}
/** A rig by its item id, or by an alias of it (heli → the helicopter's), or null. */
export function rigItemOf(item) {
  const k = String(item ?? '');
  const all = rigFileItems();
  const own = all.find((x) => x.item === k);
  if (own) return own;
  const m = ITEM_RIG_FILES[k];
  return m ? all.find((x) => x.file === m[0] && x.id === m[1]) ?? null : null;
}
/** The files none of whose rigs the workbench has an item for. */
export function rigFilesWithoutItem() {
  const has = new Set(rigFileItems().filter((x) => x.item).map((x) => x.file));
  return RIG_FILE_NAMES.filter((f) => !has.has(f));
}

/* ---------------------------------------------------------------- the Object list: each rig once */
/** The Rig's own kinds (rig/objects.js RIG_OBJECTS) that play a rig: its item. */
const KIND_ITEM = { human: 'human', dragon: 'dragon', phoenix: 'phoenix', helicopter: 'helicopter', car: 'car', jet: 'jet', boat: 'boat', rowBoat: 'rowBoat' };
const ITEM_KIND = Object.fromEntries(Object.entries(KIND_ITEM).map(([k, i]) => [i, k]));
/** The picks of rig/objects.js rigCreatures() that are a rig's own entry: its item (the other breeds and species are agents, no rig of their own). */
const ITEM_PICK = {
  tank: 'veh:tank', suv: 'veh:suv', motorcycle: 'veh:motorcycle',
  dog: 'dog:shepherd', horse: 'sp:horse',
  octopus: 'cr:octopus', shark: 'cr:shark', ray: 'cr:ray', dolphin: 'cr:dolphin', whale: 'cr:whale', ape: 'cr:gorilla', monkey: 'cr:macaque', giantSpider: 'cr:giantSpider',
};
const PICK_ITEM = Object.fromEntries(Object.entries(ITEM_PICK).map(([i, p]) => [p, i]));
/** rigCreatures' groups as the list names them (merged with the rigs of the same kind). */
const GROUP_NAME = { 'Vehicles (stand-in)': 'Vehicles', 'Creatures (to key)': 'Creatures' };
/** The group of what a rig is, by its file (and, for a file of several kinds, by the rig). */
const FILE_GROUP = {
  heli: 'Vehicles', vehicles: 'Vehicles', 'rocket-truck': 'Vehicles', jet: 'Vehicles', airliner: 'Vehicles', car: 'Vehicles', 'shaped-cars': 'Vehicles', bus: 'Vehicles', train: 'Vehicles', motorcycle: 'Vehicles', tank: 'Vehicles', suv: 'Vehicles',
  parts: 'Vehicle parts & boarding', vehicle: 'Vehicle parts & boarding',
  boats: 'Ships & boats', frigate: 'Ships & boats', submarine: 'Ships & boats',
  doors: 'Doors & gates', door: 'Doors & gates',
  catapult: 'Weapons', 'naval-launcher': 'Weapons', artillery: 'Weapons', 'gun-rest': 'Weapons', ninja: 'Weapons', blowpipe: 'Weapons',
  // (the hand weapons and shields, WP-W: ai/gearRigs.js)
  blades: 'Weapons', axes: 'Weapons', polearms: 'Weapons', maces: 'Weapons', bows: 'Weapons', firearms: 'Weapons', shields: 'Weapons',
  cranes: 'Machines & props', 'film-camera': 'Machines & props', 'health-crate': 'Machines & props', 'power-up': 'Machines & props', tea: 'Machines & props', tools: 'Machines & props', 'ground-props': 'Machines & props',
  volcano: 'Places & routines', feast: 'Places & routines', smithy: 'Places & routines', cenote: 'Places & routines', 'climb-gym': 'Places & routines', fairground: 'Places & routines', 'city-building': 'Places & routines',
  kraken: 'Creatures', fish: 'Creatures', animals: 'Creatures', 'sea-creatures': 'Creatures', bat: 'Creatures', cetaceans: 'Creatures', primates: 'Creatures', 'giant-spider': 'Creatures', beasts: 'Creatures', horse: 'Creatures', dragon: 'Creatures', phoenix: 'Creatures',
  'palm-tree': 'Plants', human: 'People',
  // (the kinds with digits of their own and no figure yet, WP-DIGITS: a marker in the Rig)
  alien: 'Creatures', robot: 'Machines & props',
  // (the beasts' own rig files: their ragdolls, WP-RAGDOLL5)
  deer: 'Creatures', cattle: 'Creatures', sheep: 'Creatures', goat: 'Creatures', boar: 'Creatures', fox: 'Creatures', elephant: 'Creatures',
  // (the big cats', the rabbit's and the squirrel's, WP-RAGDOLL6)
  tiger: 'Creatures', leopard: 'Creatures', lion: 'Creatures', rabbit: 'Creatures', squirrel: 'Creatures',
};
const RIG_GROUP = { 'transit#tram': 'Vehicles', 'transit#ferry': 'Ships & boats', 'transit#departureBoard': 'Machines & props', 'parts#door': 'Doors & gates', 'parts#doorSliding': 'Doors & gates', 'parts#doorDouble': 'Doors & gates', 'parts#gate': 'Doors & gates' };
export const OTHER_RIGS = 'Other rigs';
/** The group a rig is listed in (by what it is). */
export const rigGroupOf = (R) => RIG_GROUP[`${R.file}#${R.id}`] ?? FILE_GROUP[R.file] ?? OTHER_RIGS;
/** The groups' order after rigCreatures' own. */
const GROUP_ORDER = ['People', 'Vehicles', 'Vehicle parts & boarding', 'Ships & boats', 'Doors & gates', 'Weapons', 'Machines & props', 'Places & routines', 'Creatures', 'Plants', OTHER_RIGS];

/**
 * The Rig's Object list, each rig once: the Rig's own kinds (group null) and rigCreatures' picks, those that are a rig's
 * entry with its item; then every rig no entry has, in the group of what it is (merged into a group of that name).
 */
export function rigObjectList({ kinds = [], creatures = [] } = {}) {
  const seen = new Set();
  const tag = (it, item) => {
    const R = item ? rigItemOf(item) : null;
    if (!R || seen.has(R.item)) return it;
    seen.add(R.item);
    return { ...it, item: R.item };
  };
  const top = { group: null, items: kinds.map((k) => tag({ value: k.kind, label: k.label }, KIND_ITEM[k.kind])) };
  const groups = [top];
  const groupOf = (name) => groups.find((g) => g.group === name) ?? (groups.push({ group: name, items: [] }), groups.at(-1));
  for (const g of creatures) {
    const G = groupOf(GROUP_NAME[g.group] ?? g.group);
    for (const it of g.items) G.items.push(tag({ value: it.value, label: it.label }, PICK_ITEM[it.value]));
  }
  const rest = rigFileItems().filter((R) => R.item && !seen.has(R.item));
  for (const name of GROUP_ORDER)
    for (const R of rest) if (rigGroupOf(R) === name) groupOf(name).items.push(tag({ value: R.value, label: R.label }, R.item));
  return groups.filter((g) => g.items.length);
}
/** The rig items of a list, in its order (a rig listed twice comes twice). */
export const listedRigItems = (list) => list.flatMap((g) => g.items.filter((i) => i.item).map((i) => i.item));
/** A 📦 object a rig file rigs (its rig is in the list already: not listed again as a rigged object). */
export const objectHasRigItem = (id) => rigsOfObject(id).some((x) => itemOfRig(x.file, x.id));

/* ---------------------------------------------------------------- what a pick shows */
/**
 * What the Rig shows for a rig item, or null (no such item). o.forCreature (rig/objects.js rigTargetForCreature),
 * o.forEntry (rigTargetForEntry) and o.getEntry (the 📦 library's) are passed in, so this module stays below them.
 */
export function rigTargetForRigItem(item, o = {}) {
  const R = rigItemOf(item);
  if (!R) return null;
  // (the Rig's own kinds: their stage finds their rig; no pin)
  if (ITEM_KIND[R.item]) return { kind: ITEM_KIND[R.item] };
  let T = null;
  // (a vehicle's parts, doors and boarding: the parts' stage on that rig)
  if (R.file === 'parts') T = { kind: 'parts', rig: R.id };
  else if (ITEM_PICK[R.item]) T = o.forCreature?.(ITEM_PICK[R.item]) ?? null;
  // (a rig whose joints carry its object's pieces, the container crane's: its object posed by them, rig/jointPieces.js: FEAT-243)
  const jointed = Object.values(rigFile(R.file)?.rigs?.[R.id]?.joints ?? {}).some((J) => J?.pieces?.length);
  if (!T && R.object && o.getEntry && o.forEntry && !jointed) {
    const E = o.getEntry(R.object);
    T = E ? o.forEntry(E) : null;
  }
  T ??= { kind: 'human', standIn: { kind: 'rigItem', name: R.label.replace(/ · .*$/, ''), rigItem: { item: R.item, file: R.file, id: R.id, object: R.object } } };
  if (T.standIn) T.standIn = { ...T.standIn, pick: ITEM_PICK[R.item] ?? R.value };
  return { ...T, bench: R.item };
}
/**
 * What the Rig shows for a pick of its Object list (the one way every entry opens): a rig item ('rig:volcano'), an
 * entry that is a rig's (the dragon's kind, the shark's pick: by its item), a rigged 📦 object ('obj:<id>'), another
 * pick of rig/objects.js (a breed, a species: o.forCreature), else one of the Rig's own kinds ({ kind }). null: nothing.
 */
export function rigPickTarget(value, o = {}) {
  const v = String(value ?? '');
  if (!v) return null;
  if (v.startsWith(RIG_ITEM_PICK)) return rigTargetForRigItem(v.slice(RIG_ITEM_PICK.length), o);
  if (v.startsWith('obj:')) {
    const E = o.getEntry?.(v.slice(4));
    return E ? o.forEntry?.(E) ?? null : null;
  }
  const item = KIND_ITEM[v] ?? PICK_ITEM[v];
  if (item) return rigTargetForRigItem(item, o);
  return o.forCreature?.(v) ?? { kind: v };
}

/**
 * WP-RIGCLOSEUP: the workbench kind of a rig item that is a dog's or an animal's own entry (its pick a breed's or a species':
 * dog → 'dog', horse → 'animal'), else null. The stage gave the horse's item a machine's kind ('parts'), so its workbench had no
 * animal close-ups and ?pick=sp:horse&closeUp=animalHead waited for one in vain.
 */
export function rigItemStandInKind(item) {
  const p = ITEM_PICK[String(item ?? '')] ?? '';
  return p.startsWith('dog:') ? 'dog' : p.startsWith('sp:') ? 'animal' : null;
}
/** WP-RIGCLOSEUP: how the stage opens ?closeUp= for a ?pick=: on a dog's or an animal's workbench ('beast'), framed on a creature's stand-in ('creature'), else a person's. */
export function closeUpRouteOf(pick) {
  const v = String(pick ?? '');
  return /^(dog|sp):/.test(v) ? 'beast' : /^cr:/.test(v) ? 'creature' : 'person';
}
/**
 * WP-RIGCLOSEUP: the Rig's object a page's address asks for (rig/stage.js reads ?obj=, ?pick=, ?dragon, ?phoenix,
 * ?tab=dragon|phoenix|heli), or null: then the editor puts no selection of its own over it (editor/editor.js; WP-ANIMALEYES:
 * ?pick=cr:gorilla had opened Soldier 1).
 */
export function rigAskedByUrl(search = '') {
  const q = new URLSearchParams(search);
  return q.get('obj') || q.get('pick') || (q.get('dragon') || q.get('tab') === 'dragon' ? 'dragon' : q.get('phoenix') || q.get('tab') === 'phoenix' ? 'phoenix' : q.get('tab') === 'heli' ? 'helicopter' : null);
}
/** A rig item's rows in its stand-in's side panel (rig/standIn.js skillRows). */
export function rigItemRows(I) {
  const R = rigItemOf(I?.item) ?? (I?.file ? rigFileItems().find((x) => x.file === I.file && x.id === I.id) : null);
  if (!R) return [{ label: 'Rig', value: '–' }];
  return [
    { label: 'Rig file', value: `${R.file}${RIG_FILE_EXT} (${R.id})` },
    { label: 'Driver', value: R.driver ?? '–', hint: 'The code that plays it in the world; its numbers are the file’s (Tuning)' },
    { label: 'Object', value: R.object ?? 'none (a place or a routine: a marker stands for it)' },
    { label: 'Tuning', value: R.tuning ? `${R.tuning} values${R.groups.length ? ` in ${R.groups.length} groups` : ''}` : '–', hint: 'Open the workbench’s Tuning section' },
    { label: 'Layout', value: R.layout ? 'yes' : '–' },
  ];
}

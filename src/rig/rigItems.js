/**
 * Every rig of every rig file as a Rig workbench item (WP-F: FEAT-170, FEAT-206). The folder's index
 * (public/examples/rigs/index.json `items`) names an item for each rig, file#rig; the Rig's Object list has them under
 * "Every rig file" (rig/stage.js), so the volcano, the feast, the naval launcher, the catapult, the smithy, the cenote
 * and the climbing gym, which have no object on the stage of their own, open in the workbench as the dragon does: the
 * same sections (rig/rigWorkbench.js RIG_SECTIONS), their tuning under one header per group, their layout, events
 * and hit zones.
 *
 *   rigFileItems()              [{ item, value: 'rig:<item>', file, id, label, object, driver, tuning, groups, layout }]
 *                               in the index's order (a file's rigs in the file's)
 *   rigItemOf(item)             one of them by its item id, or null
 *   itemOfRig(file, id)         the item id that names file#rig (the first), or null
 *   rigFilesWithoutItem()       the files none of whose rigs has an item ([] when every file is in the workbench)
 *   rigItemGroup()              the Object list's group: { group, items: [{ value, label }] }
 *   rigTargetForRigItem(item, { getEntry, forCreature, forEntry })
 *                               what the Rig shows for it: its own kind (the dragon), a stand-in of its kind (the tank, a
 *                               dog, the shark), its 📦 object rigged (the frigate on her pivots), else a stand-in of its
 *                               own ('rigItem': its object as drawn from its file, or a marker when it has none); with
 *                               bench: item, the workbench kept on its rig
 *
 * Pure: no three.js, no DOM.
 */
import { RIG_FILE_NAMES, RIG_FILE_EXT, ITEM_RIG_FILES, rigFile } from './rigFiles.js';

/** A pick's prefix in the Rig's Object list ('rig:volcano'). */
export const RIG_ITEM_PICK = 'rig:';
export const RIG_ITEM_GROUP = 'Every rig file (its workbench)';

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
export const rigItemOf = (item) => rigFileItems().find((x) => x.item === String(item ?? '')) ?? null;
/** The files none of whose rigs the workbench has an item for. */
export function rigFilesWithoutItem() {
  const has = new Set(rigFileItems().filter((x) => x.item).map((x) => x.file));
  return RIG_FILE_NAMES.filter((f) => !has.has(f));
}
/** The Object list's group of them (rig/stage.js beside rig/objects.js rigCreatures()). */
export function rigItemGroup() {
  return { group: RIG_ITEM_GROUP, items: rigFileItems().filter((x) => x.item).map((x) => ({ value: x.value, label: x.label })) };
}

/** Items the Rig shows as one of its own kinds (rig/objects.js RIG_OBJECTS). */
const ITEM_KIND = { dragon: 'dragon', phoenix: 'phoenix', helicopter: 'helicopter', heli: 'helicopter', car: 'car', jet: 'jet', boat: 'boat', rowBoat: 'rowBoat', human: 'human' };
/** Items the Rig shows on a stand-in of their kind (rig/objects.js rigTargetForCreature's picks). */
const ITEM_PICK = {
  tank: 'veh:tank', suv: 'veh:suv', motorcycle: 'veh:motorcycle', bicycle: 'veh:motorcycle',
  dog: 'dog:shepherd', animal: 'sp:horse', horse: 'sp:horse',
  octopus: 'cr:octopus', shark: 'cr:shark', ray: 'cr:ray', dolphin: 'cr:dolphin', whale: 'cr:whale', ape: 'cr:gorilla', monkey: 'cr:macaque', giantSpider: 'cr:giantSpider',
};
/**
 * What the Rig shows for a rig item, with bench: its item id (the workbench kept on its rig), or null (no such item).
 * o.forCreature (rig/objects.js rigTargetForCreature), o.forEntry (rigTargetForEntry) and o.getEntry (the 📦 library's)
 * are passed in, so this module stays below them.
 */
export function rigTargetForRigItem(item, o = {}) {
  const R = rigItemOf(item);
  if (!R) return null;
  let T = null;
  if (ITEM_KIND[R.item]) T = { kind: ITEM_KIND[R.item] };
  else if (ITEM_PICK[R.item]) T = o.forCreature?.(ITEM_PICK[R.item]) ?? null;
  if (!T && R.object && o.getEntry && o.forEntry) {
    const E = o.getEntry(R.object);
    T = E ? o.forEntry(E) : null;
  }
  T ??= { kind: 'human', standIn: { kind: 'rigItem', name: R.label.replace(/ · .*$/, ''), rigItem: { item: R.item, file: R.file, id: R.id, object: R.object } } };
  if (T.standIn) T.standIn = { ...T.standIn, pick: R.value };
  return { ...T, bench: R.item };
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

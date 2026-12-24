/**
 * The Rig's View › Overlays (FEAT-255): what is drawn over the figure, switched off and on from the top bar's View menu
 * so the figure can be seen, remembered per user (localStorage, `rig.overlays`):
 *
 *   boxes   the collision boxes (the workbench's physics parts); the hit areas are View › Show › Hit areas (FEAT-317)
 *   ik      the IK handles (the workbench's IK targets, the clip editors' hand and foot balls)
 *   bones   the skeleton's lines
 *   ghosts  the clip as made over him and the onion skins
 *   paths   the motion paths of the clip being edited
 *
 * Over the workbench's own View section (each item's choice): an overlay off here is off whatever the item says;
 * on here, the item's choice stands.
 *
 *   RIG_OVERLAYS                 [{ key, label, hint }]
 *   loadOverlays(storage?)       → { boxes, ik, bones, ghosts, paths } (all on unless the user switched one off)
 *   saveOverlays(o, storage?)
 *   maskView(view, overlays)     → the workbench view with the overlays switched off taken out
 *
 * Pure but for the storage given (default: the page's localStorage, none in node).
 */
export const RIG_OVERLAYS = [
  { key: 'boxes', label: 'Boxes', hint: 'The collision boxes: its physics parts (its hit areas: View › Show › Hit areas)' },
  { key: 'ik', label: 'IK handles', hint: 'The IK targets and the hand and foot balls' },
  { key: 'bones', label: 'Bones', hint: 'The skeleton’s lines' },
  { key: 'ghosts', label: 'Ghosts', hint: 'The clip as made over him, the onion skins' },
  { key: 'paths', label: 'Motion paths', hint: 'The paths of the hands, feet and head through the clip' },
];
export const OVERLAY_KEYS = RIG_OVERLAYS.map((o) => o.key);
const KEY = 'rig.overlays';
const pageStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function loadOverlays(storage = pageStorage()) {
  let s = null;
  try {
    s = JSON.parse(storage?.getItem(KEY) ?? 'null');
  } catch {
    s = null;
  }
  return Object.fromEntries(OVERLAY_KEYS.map((k) => [k, s?.[k] !== false]));
}
export function saveOverlays(o, storage = pageStorage()) {
  try {
    storage?.setItem(KEY, JSON.stringify(Object.fromEntries(OVERLAY_KEYS.map((k) => [k, o?.[k] !== false]))));
  } catch {
    /* (a private window: not kept) */
  }
  return o;
}
export function maskView(view = {}, o = {}) {
  const v = { ...view };
  // (the hit areas are their own switch, View › Show › Hit areas = the item's View › Zones: not hidden by Boxes, FEAT-317)
  if (o.boxes === false) v.physics = false;
  if (o.ik === false) v.ik = false;
  if (o.bones === false) v.skeleton = false;
  return v;
}

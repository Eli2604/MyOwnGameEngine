/**
 * The Rig's close-up editing by region (WP-RIGLAYOUT2, FEAT-446 stage 2; the user's Rig check 2026-12-30: "most of Looks
 * belongs in close-up editing by region, like human.html's Focus on; Gear & loadout too: jewellery, footwear, head and face;
 * so do Skeleton & IK and the item's tuning"). Its rules: src/files/rules/rigLayout.json closeUp.
 *
 * A region (face, head, body, hands, feet; 'all' the whole of him) picked in the right pane's 🔍 Close-up row frames the
 * stage's camera on it (rig/stage.js frameCloseUp, with closeUpFrame's maths) and the right pane shows only that region's
 * settings, of the agent's Looks, Gear & loadout and Body and the workbench's Skeleton & IK and Tuning, one under the other
 * (rig/rigWorkbenchPanel.js closeUpBlock). Nothing is taken away: Whole shows every section by its tab as before, and a
 * part no rule names shows in every region.
 *
 *   CLOSE_UP                        the rules
 *   closeUpOffered(layoutId)        whether an item of that layout (rig/rigWorkbench.js rigLayoutOf) has close-ups
 *   closeUpRegion(id)               a region's rules ({ id, label, note, at, half, halfW, lift, spread, yaw, pitch, classes }), 'all' for any other id
 *   nameClass(name)                 a bone's, attach point's, digit's, muscle's or tuning group's class: face, hands, feet, head or body
 *   regionShowsName(region, name)   whether the region shows that name's class
 *   keyRegions(key)                 the regions a part (kit:…, head:…, wear:…, tag:…, css:…) shows in (null: every region)
 *   keySelector(key)                the CSS selector of a part's elements
 *   closeUpCss(scope)               the CSS that hides, inside scope[data-closeup-region=R], each part not in R (re-rendered
 *                                   panes keep it: the kit panel draws itself again on every change)
 *   filterNames(root, region)       a section's rows by name hidden when not in the region (Skeleton & IK, Tuning: data-bone,
 *                                   data-ik-limb, data-attach, data-detail, data-oppose, data-tuning, data-tuning-group,
 *                                   data-tuning-rows) → how many hidden
 *   closeUpFrame(points, front, o)  the camera for a region: { target, position, dist, near } (pure; arrays)
 *   CLOSE_UP_OUTLINES               the outlines' rules (WP-RIGCLOSE): label, note, hideIn, backFor
 *   closeUpOutlines(region, o)      whether the Rig's outlines are drawn in that close-up (o: { on: the row's ✏ Outlines,
 *                                   section: a section open now, editing: a Skeleton & IK row being edited }): Whole always
 *   outlinesBackFor(section)        whether opening that section brings them back in a close-up
 *
 * WP-ANIMALTOOLS (FEAT-466, the user's rule "animals use the same tools and brushes as people"): an animal's close-ups
 * (rigLayout.json closeUp.creature): its own regions (Whole, its head, its body, its front and its hind paws or hooves),
 * framed at its own bones by their names, its sizes × its shoulder height, its names sorted by its own classes and its
 * Looks' and Gear's parts by its own keys. Each region carries its layout (R.layout: 'person' or 'animal'), so a region
 * found by its id sorts names by its layout's classes.
 *   closeUpRegions(layoutId)        the regions of a layout's close-ups (Whole first), the person's for any other
 *   closeUpLayoutOf(layoutId)       'animal' for the creature's layouts, else 'person'
 *   creatureCloseUpPoints(named, R, groundY)  the points an animal's region frames: R.at's bones found by name in named
 *                                   ({ name: [x, y, z] } world), each let down toward groundY by R.drop (pure)
 *   closeUpOpts(R, size)            closeUpFrame's half, halfW, lift, spread, yaw, pitch for a region (× size when perSize)
 *
 * WP-ANIMALFIX (FEAT-466, the lead's shot: ?pick=sp:cat&closeUp=animalHead framed the whole cat): the stage's orbit held
 * every close-up at least its 1 m off (a cat's head wants ~0.25 m); now the orbit's least distance follows the close-up.
 *   creatureCloseUpFrame(named, R, o)  an animal's close-up camera from its bones' places (pure; arrays): o { ground, front,
 *                                   size (its shoulder height), fov, aspect } → closeUpFrame's { target, position, dist, near } or null
 *   closeUpOrbitMin(dist, min)      the orbit's least distance in a close-up dist m off (rules orbitIn × dist, at most min)
 *
 * Pure but for filterNames (it takes DOM elements): no three.js.
 */
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

export const CLOSE_UP = NAV.closeUp;
export const CLOSE_UP_REGIONS = CLOSE_UP.regions.map((r) => ({ ...r, layout: 'person' }));
/** WP-ANIMALTOOLS: an animal's close-ups (rules closeUp.creature). */
export const CREATURE_CLOSE_UP = CLOSE_UP.creature ?? { layouts: [], regions: [], aliases: {}, classes: [], keys: {} };
export const CREATURE_CLOSE_UP_REGIONS = (CREATURE_CLOSE_UP.regions ?? []).map((r) => ({ ...r, layout: 'animal' }));
/** The close-ups' layout for an item's layout: 'animal' for the creature's (rules creature.layouts), else 'person'. */
export const closeUpLayoutOf = (layoutId) => ((CREATURE_CLOSE_UP.layouts ?? []).includes(layoutId) || layoutId === 'animal' ? 'animal' : 'person');
/** The regions of a layout's close-ups (Whole first). */
export const closeUpRegions = (layoutId = 'person') => (closeUpLayoutOf(layoutId) === 'animal' ? CREATURE_CLOSE_UP_REGIONS : CLOSE_UP_REGIONS);
const LAYOUT = {
  person: { regions: CLOSE_UP_REGIONS, classes: CLOSE_UP.classes, keys: CLOSE_UP.keys },
  animal: { regions: CREATURE_CLOSE_UP_REGIONS, classes: CREATURE_CLOSE_UP.classes ?? [], keys: CREATURE_CLOSE_UP.keys ?? {} },
};
export const CLOSE_UP_IDS = CLOSE_UP_REGIONS.map((r) => r.id);
/** The outlines in a close-up (WP-RIGCLOSE): hidden in the regions of hideIn, back for the sections of backFor. */
export const CLOSE_UP_OUTLINES = CLOSE_UP.outlines ?? { hideIn: [], backFor: [] };
/** Whether opening this section (its id) brings the outlines back in a close-up. */
export const outlinesBackFor = (section) => (CLOSE_UP_OUTLINES.backFor ?? []).includes(section);
/**
 * Whether the Rig draws its outlines (collision boxes, bones, IK handles, hit areas) over him in the close-up of a region:
 * Whole and a region not in hideIn as View › Overlays says (true); else only with the row's ✏ Outlines on, a section of
 * backFor open or a Skeleton & IK row being edited.
 */
export function closeUpOutlines(region, { on = false, section = null, editing = false } = {}) {
  const R = closeUpRegion(region);
  if (R.id === 'all' || !(CLOSE_UP_OUTLINES.hideIn ?? []).includes(R.id)) return true;
  return !!on || !!editing || outlinesBackFor(section);
}
/** The sections a close-up shows, in their order. */
export const CLOSE_UP_SECTIONS = CLOSE_UP.sections.slice();

/** Whether an item of this layout (person, animal, creature …) has close-ups. */
export const closeUpOffered = (layoutId) => (CLOSE_UP.only ?? []).includes(layoutId);

/**
 * A region's rules; any id not a region's: the whole ('all'). layoutId given: among that layout's regions (an animal's: a
 * person's region asked for is its alias, rules creature.aliases); none: the person's, then the animal's (their ids differ).
 */
export function closeUpRegion(id, layoutId = null) {
  if (layoutId != null) {
    const L = closeUpLayoutOf(layoutId), list = LAYOUT[L].regions;
    const want = L === 'animal' && !list.some((r) => r.id === id) ? CREATURE_CLOSE_UP.aliases?.[id] ?? id : id;
    return list.find((r) => r.id === want) ?? list.find((r) => r.id === 'all');
  }
  return CLOSE_UP_REGIONS.find((r) => r.id === id) ?? CREATURE_CLOSE_UP_REGIONS.find((r) => r.id === id && id !== 'all') ?? CLOSE_UP_REGIONS.find((r) => r.id === 'all');
}

/** The class of a name by its start (the layout's rules classes, in their order); none matching: body. */
export function nameClass(name, layoutId = 'person') {
  const n = String(name ?? '').toLowerCase();
  for (const C of LAYOUT[closeUpLayoutOf(layoutId)].classes) if (C.match.some((m) => n.startsWith(m.toLowerCase()))) return C.id;
  return 'body';
}
/** Whether a region shows a name (its class, by the region's layout, among the region's); the whole shows all. */
export function regionShowsName(region, name) {
  const R = closeUpRegion(region);
  return R.id === 'all' || (R.classes ?? []).includes(nameClass(name, R.layout));
}

/** The regions a part shows in (the layout's rules keys), or null: every region (a part no rule names is never lost). */
export const keyRegions = (key, layoutId = 'person') => LAYOUT[closeUpLayoutOf(layoutId)].keys[key] ?? null;

const attr = (v) => String(v).replace(/["\\]/g, '\\$&');
/** A part's elements: kit:<group> [data-kit-group], head:<row> [data-head], wear:<slot> [data-wear-slot], tag:<id> [data-closeup], css:<selector>. */
export function keySelector(key) {
  const i = key.indexOf(':');
  const kind = key.slice(0, i), v = key.slice(i + 1);
  if (kind === 'kit') return `[data-kit-group="${attr(v)}"]`;
  if (kind === 'head') return `[data-head="${attr(v)}"]`;
  if (kind === 'wear') return `[data-wear-slot="${attr(v)}"]`;
  if (kind === 'tag') return `[data-closeup="${attr(v)}"]`;
  if (kind === 'css') return v;
  return null;
}

/**
 * The CSS that hides, in a close-up of region R (scope[data-closeup-region="R"]), each part the rules do not show in R.
 * One rule a region and part; the whole ('all') hides nothing.
 */
export function closeUpCss(scope = '.wbCloseUp') {
  const out = [];
  // (each layout's regions by its own keys: an animal's regions by the creature's, WP-ANIMALTOOLS)
  for (const R of [...CLOSE_UP_REGIONS, ...CREATURE_CLOSE_UP_REGIONS]) {
    if (R.id === 'all') continue;
    const sels = [];
    for (const [key, regions] of Object.entries(LAYOUT[R.layout].keys)) {
      if (regions.includes(R.id)) continue;
      const s = keySelector(key);
      if (s) sels.push(`${scope}[data-closeup-region="${R.id}"] ${s}`);
    }
    if (sels.length) out.push(`${sels.join(',\n')}{display:none !important}`);
  }
  return out.join('\n');
}

/** The rows of a section named by a bone, a point, a digit or a tuning key, and the class each is read from. */
const NAMED = [
  ['data-bone', (v) => v],
  ['data-ik-limb', (v) => v],
  ['data-attach', (v) => v],
  ['data-detail', (v) => v.slice(v.indexOf(':') + 1)],
  ['data-oppose', () => 'hand'],
  ['data-tuning', (v) => (v.indexOf('.') > 0 ? v.slice(0, v.indexOf('.')) : v)],
  ['data-tuning-group', (v) => v],
  ['data-tuning-rows', (v) => v],
];
/** A section's named rows hidden when the region does not show their class (Skeleton & IK, Tuning). → how many hidden. */
export function filterNames(root, region) {
  if (!root?.querySelectorAll || closeUpRegion(region).id === 'all') return 0;
  let n = 0;
  // (every element once, its attributes read as set: el() sets them as attributes)
  for (const e of root.querySelectorAll('*')) {
    for (const [a, nameOf] of NAMED) {
      const v = e.getAttribute?.(a);
      if (v == null) continue;
      if (!regionShowsName(region, nameOf(v))) (e.style.display = 'none'), n++;
      break;
    }
  }
  return n;
}

/**
 * WP-ANIMALTOOLS: the points an animal's region frames (pure; arrays): the region's at names looked up in named ({ name:
 * [x, y, z] }, its bones' world places; a name it has not: skipped), each let down toward groundY (its root's height) by
 * R.drop of its height above it (a leg's lowest bone is at its knee or fetlock, the paw below). → [[x, y, z]] (none: []).
 */
export function creatureCloseUpPoints(named, R, groundY = 0) {
  const out = [];
  const drop = Math.max(0, Math.min(1, R?.drop ?? 0));
  for (const n of R?.at ?? []) {
    const p = named?.[n];
    if (!Array.isArray(p) || p.length < 3) continue;
    out.push([p[0], p[1] - (p[1] - groundY) * drop, p[2]]);
  }
  return out;
}
/** closeUpFrame's options for a region: its half, halfW and lift × size when the region is perSize (an animal's: its shoulder height). */
export function closeUpOpts(R, size = 1) {
  const k = R?.perSize ? Math.max(1e-3, +size || 1) : 1;
  return { half: (R?.half ?? 0.3) * k, halfW: (R?.halfW ?? 0.3) * k, lift: (R?.lift ?? 0) * k, spread: R?.spread ?? 0, yaw: R?.yaw ?? 0, pitch: R?.pitch ?? 0 };
}

/**
 * WP-ANIMALFIX: an animal's close-up camera (pure; arrays): its region's points (creatureCloseUpPoints over named, let down
 * toward o.ground) framed by closeUpFrame from o.front, the region's sizes × o.size (its shoulder height). → null: none of
 * its names found.
 */
export function creatureCloseUpFrame(named, R, { ground = 0, front = [0, 0, 1], size = 1, fov = 36, aspect = 1 } = {}) {
  return closeUpFrame(creatureCloseUpPoints(named, R, ground), front, { fov, aspect, ...closeUpOpts(R, size), near: CLOSE_UP.near });
}
/** WP-ANIMALFIX: the orbit's least distance in a close-up dist m off: orbitIn × dist, at most the stage's own (min). */
export function closeUpOrbitMin(dist, min = 1) {
  const d = +dist;
  if (!(d > 0)) return min;
  return Math.max(0.005, Math.min(min, d * (CLOSE_UP.orbitIn ?? 0.5)));
}

/**
 * The camera for a close-up (pure; arrays): points the region's bones' places (world), front the way he faces (its level
 * part; none: +z), o: { fov (vertical, deg), aspect, half, halfW (m shown above and below, and each side), lift (m: the
 * middle raised), spread (× how far apart the points are, added to halfW: both hands, both feet in view), yaw (deg round
 * him, + toward his left), pitch (deg, up), near (the near plane's share of the distance) } → { target, position, dist,
 * near } (near: m, at most the rules' nearDefault).
 */
export function closeUpFrame(points, front, o = {}) {
  const P = (points ?? []).filter((p) => Array.isArray(p) && p.length >= 3);
  if (!P.length) return null;
  const { fov = 36, aspect = 1, half = 0.3, halfW = 0.3, lift = 0, spread = 0, yaw = 0, pitch = 0, near = CLOSE_UP.near } = o;
  const mid = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
  let apart = 0;
  for (const a of P) for (const b of P) apart = Math.max(apart, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  const hw = halfW + apart * spread * 0.5;
  const tanH = Math.tan(((fov || 36) * Math.PI) / 360);
  const dist = Math.max(half / tanH, hw / (tanH * Math.max(1e-3, aspect || 1)));
  const target = [mid[0], mid[1] + lift, mid[2]];
  let fx = front?.[0] ?? 0, fz = front?.[2] ?? 1;
  const n = Math.hypot(fx, fz);
  if (n < 1e-6) (fx = 0), (fz = 1);
  else (fx /= n), (fz /= n);
  const a = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  const hx = fx * Math.cos(a) + fz * Math.sin(a), hz = -fx * Math.sin(a) + fz * Math.cos(a);
  const dir = [hx * Math.cos(p), Math.sin(p), hz * Math.cos(p)];
  return {
    target,
    position: [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist],
    dist,
    near: Math.max(0.005, Math.min(CLOSE_UP.nearDefault ?? 0.05, dist * near)),
  };
}

import { fileShapes, loadFileShapes } from './fileShapes.js';
import { fileModel, fileModelNow } from './fileModels.js';

/**
 * A place's drawn parts as library files, by the placement's parameters (FEAT-491 stage 2, WP-PLACEPARTS2): the castle's
 * court and great hall (render/castleCourt.js, render/greatHall.js) are shaped by their model's numbers (where the pond
 * is, how long the hall), so their fixed geometry is a file a parameter set:
 * public/library/objects/buildings/parts/castle/<place>-<key>/, made by tools/authoring/makeCastleParts.mjs for every
 * set the scenes place and the model's defaults. Its pieces (render/fileShapes.js) are the geometry; its entry's
 * `generator` (written with it) says what it was made for and how its pieces are drawn (`drawing`: the parts' tints and
 * voxel boxes, the meshes' places, which material each takes).
 *
 *   placePartsId(place, params)  → the file's id for a placement's drawn parameters (pr.params)
 *   placeParts(id)               → { shapes: Map(piece → geometry), drawing } once read, else null (its reading started);
 *                                  a file no maker wrote: { shapes: empty, drawing: null } (the place draws what
 *                                  follows the sim only, and says so)
 *   loadPlaceParts(id)           → a promise, when it is read
 *
 * The office's fixed trims and fittings are such a file too (FEAT-491 stage 4, WP-PLACEPARTS4: render/officeDress.js,
 * buildings/parts/office/office-<key>, made by tools/authoring/makeOfficeParts.mjs). The camp's fixed housings are one
 * kit for every camp, turbine and solar park (stage 5: render/campPower.js, buildings/parts/camp/kit, made by
 * tools/authoring/makeCampParts.mjs; its arrangement the entry's drawing), read through placeParts(CAMP_KIT) alike.
 * The docks' fixed drawing too (stage 7, WP-PLACEPARTS5: render/docks.js, buildings/parts/docks/docks-<key>, its parts
 * list the entry's drawing; the shapes it repeats one kit, buildings/parts/docks/kit; made by
 * tools/authoring/makeDocksParts.mjs). The frigate's hull too (stage 6a, WP-PLACEPARTS6: render/frigateHull.js; what every
 * seed draws alike one file, ships/parts/frigate/hull, its parts list the entry's drawing; the shapes it repeats
 * ships/parts/frigate/kit; a seed's tints and carvings ships/parts/frigate/hull-<key>; made by
 * tools/authoring/makeFrigateParts.mjs). Her rig too (stage 6b, WP-PLACEPARTS8: render/frigate.js's fixed spars one file,
 * ships/parts/frigate/rig, its parts list the entry's drawing; the shapes her rig, boats and damage repeat
 * ships/parts/frigate/rig-kit; made by tools/authoring/makeFrigateRig.mjs).
 *
 * Asked for when a place is drawn, not when its module loads (not every scene has a castle): the scene's readiness
 * waits for them (render/fileShapes.js fileShapesSettled).
 */

/** The file folder of the castle's places. */
export const CASTLE_PARTS = 'buildings/parts/castle';
/** The file folder of the office's places (render/officeDress.js). */
export const OFFICE_PARTS = 'buildings/parts/office';
/** The camp's kit: one file for every camp, turbine and solar park (render/campPower.js). */
export const CAMP_KIT = 'buildings/parts/camp/kit';
/** The file folder of the docks (render/docks.js). */
export const DOCKS_PARTS = 'buildings/parts/docks';
/** The docks' kit: the shapes their drawing repeats (coping, flags, bollards, fenders, keel blocks, planks, baulks), one file for every set. */
export const DOCKS_KIT = 'buildings/parts/docks/kit';
/** The file folder of the frigate's hull (render/frigateHull.js). */
export const FRIGATE_PARTS = 'ships/parts/frigate';
/** The frigate's hull as every seed draws it (her pieces, the shapes her drawing repeats, the parts list). */
export const FRIGATE_HULL = 'ships/parts/frigate/hull';
/** The shapes her hull's drawing repeats (deck planks, beams, knees, pillars, pins, coils, balusters, shot …), one file. */
export const FRIGATE_KIT = 'ships/parts/frigate/kit';
/** The frigate's rig as every seed draws it (render/frigate.js: masts, tops, crosstrees, caps, bowsprit; a mast's stump), its parts list the entry's drawing. */
export const FRIGATE_RIG = 'ships/parts/frigate/rig';
/** The shapes her rig, boats and damage repeat (a yard, a block, a deadeye, an oar, a shot hole, stove-in planking), one file. */
export const FRIGATE_RIG_KIT = 'ships/parts/frigate/rig-kit';
/** Each place's folder. */
export const PLACE_DIR = { court: CASTLE_PARTS, hall: CASTLE_PARTS, office: OFFICE_PARTS, docks: DOCKS_PARTS, hull: FRIGATE_PARTS };

/** What a place's parameters say that its fixed drawing does not follow (the sim's own: a jet's rate, the bridge up). */
export const PLACE_FREE = { court: ['spoutRate', 'raised', 'rate'], hall: [], office: [], docks: [], hull: [] };

/** The parameters a place's fixed drawing is made from, as one string (numbers to 1e-5 m: the same set read again alike). */
export function drawnKey(place, params) {
  const free = new Set(PLACE_FREE[place] ?? []);
  return JSON.stringify(params ?? {}, (k, v) => (free.has(k) ? undefined : typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v));
}

/** FNV-1a, 32 bits, as 8 hex digits. */
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const placePartsId = (place, params) => `${PLACE_DIR[place] ?? CASTLE_PARTS}/${place}-${fnv(drawnKey(place, params))}`;

const DRAWING = new Map(); // id → its entry's generator.drawing (null: none)
const WAIT = new Map();

export function placeParts(id) {
  const S = fileShapes(id);
  if (S && !DRAWING.has(id)) {
    const M = fileModelNow(id);
    if (M) DRAWING.set(id, M.entry.generator?.drawing ?? null);
    else if (!S.size) DRAWING.set(id, null); // (no file: fileShapes gave up on it)
  }
  if (!S || !DRAWING.has(id)) {
    loadPlaceParts(id);
    return null;
  }
  return { shapes: S, drawing: DRAWING.get(id) };
}

export function loadPlaceParts(id) {
  if (DRAWING.has(id) && fileShapes(id)) return Promise.resolve();
  if (!WAIT.has(id))
    WAIT.set(
      id,
      Promise.all([
        loadFileShapes(id),
        fileModel(id).then(
          (M) => DRAWING.set(id, M.entry.generator?.drawing ?? null),
          () => DRAWING.set(id, null),
        ),
      ]),
    );
  return WAIT.get(id);
}

const DONE = new WeakMap(); // a shared geometry → what it was made into (once: every drawing of it shares it)

/**
 * A piece's geometry as the code drew it: uv turned back (the file keeps glTF's, v down) or dropped where the drawing
 * had none; o.plain: unindexed, position and normal only (a village part's: render/villageDrawing.js merges its arrays).
 */
export function drawnPiece(g, { uv = true, plain = false } = {}) {
  if (!g) return null;
  const key = `${uv}|${plain}`;
  const had = DONE.get(g);
  if (had?.has(key)) return had.get(key);
  let out = g.clone();
  out.userData = { ...g.userData };
  if (plain) {
    if (out.index) out = out.toNonIndexed();
    for (const n of Object.keys(out.attributes)) if (n !== 'position' && n !== 'normal') out.deleteAttribute(n);
  } else if (!uv) out.deleteAttribute('uv');
  else if (out.attributes.uv) {
    const A = out.attributes.uv;
    for (let i = 0; i < A.count; i++) A.setY(i, 1 - A.getY(i));
  }
  out.userData.shared = true;
  out.dispose = g.dispose; // (as the file's: never freed by a drawing let go)
  if (!had) DONE.set(g, new Map());
  DONE.get(g).set(key, out);
  return out;
}

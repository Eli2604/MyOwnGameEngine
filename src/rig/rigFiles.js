import { libraryId, resolveObjectId } from '../objects/libraryIds.js';
/**
 * The rigs as files (PLAN3 GR, `rigFiles`): each item's rig — what it does (its acts), its moving parts
 * and their pivots, its clips, its tunables, its animations and the events that trigger them — is a rig
 * file in public/examples/rigs/<name>.rig.json, attached to its 📦 library object (`object`), and not
 * code. The code in src/rig/ is the driver that plays a rig (rig/dragonStage.js the dragon's acts,
 * rig/rigParts.js the parts' pivots and clips, rig/doors.js the doors' rules …): it reads its tables here.
 *
 * The file (one format for all, the rig events' own: rig/rigEvents.js):
 *   { kind: 'fireSim.rigEvents', version: 1, note,
 *     defaults: { … }            (what the file's rigs share, optional)
 *     rigs: { <id>: { id, label, object (the 📦 library object it rigs), driver (the code that plays it),
 *                    animations: [rig animation], events: [rig event]   (rig/rigEvents.js),
 *                    contacts: { id: contact }, forces: { clip: { length, tracks } }   (FEAT-201: sim/rigForces.js),
 *                    ragdoll: { mass, parts: { part: { bone, a, b, radius | shape box, half, center, rest, mass,
 *                               parent, joint: { type, at, axis, cone, twist | lower, upper }, drag } }, limbs, chains,
 *                               wings }   (FEAT-203: physics/ragdoll.js, what goes limp),
 *                    bones, digits, chains, poses, muscles: its detail by the level of detail, each item's lod (FEAT-202:
 *                    rig/rigDetail.js), grip: { radius } on a held object's rig,
 *                    … the driver's own tables: acts, params, parts, joints, boarding, clips, … } } }
 *
 * The built-in files are bundled (imported below, so the page and the tests read the same); a file opened
 * and saved in the editor (the Rig's 🎬 Rig events: Open rig file / Save rig file) is kept in this browser
 * (fireSim.rigFiles) and read in its place the next time the page loads, until it is reset.
 *
 *   rigFile('dragon')            the file (the browser's copy, else the built-in)
 *   rigOf('dragon')              its first rig (or rigOf('parts', 'suv'): a named one)
 *   readRigFile(text)            a file read and checked (throws with the reason)
 *   rigFileText(file)            its text, as the examples are written
 *   keepRigFile(name, file) / forgetRigFile(name)   the browser's copy
 *   jointsPose(joints, nodes, state)   a rig's joints driven by a state (FEAT-176: pivots from the file)
 *
 * Pure: no three.js, no DOM (the storage is passed or the page's).
 */
import DRAGON from '../../public/examples/rigs/dragon.rig.json' with { type: 'json' };
import PHOENIX from '../../public/examples/rigs/phoenix.rig.json' with { type: 'json' };
import HELI from '../../public/examples/rigs/heli.rig.json' with { type: 'json' };
import VEHICLES from '../../public/examples/rigs/vehicles.rig.json' with { type: 'json' };
import PARTS from '../../public/examples/rigs/parts.rig.json' with { type: 'json' };
import DOORS from '../../public/examples/rigs/doors.rig.json' with { type: 'json' };
import VEHICLE from '../../public/examples/rigs/vehicle.rig.json' with { type: 'json' };
import BEASTS from '../../public/examples/rigs/beasts.rig.json' with { type: 'json' };
import MOTORCYCLE from '../../public/examples/rigs/motorcycle.rig.json' with { type: 'json' };
import SUV from '../../public/examples/rigs/suv.rig.json' with { type: 'json' };
import TANK from '../../public/examples/rigs/tank.rig.json' with { type: 'json' };
import ROCKET_TRUCK from '../../public/examples/rigs/rocket-truck.rig.json' with { type: 'json' };
import CRANES from '../../public/examples/rigs/cranes.rig.json' with { type: 'json' };
import FILM_CAMERA from '../../public/examples/rigs/film-camera.rig.json' with { type: 'json' };
import DOOR from '../../public/examples/rigs/door.rig.json' with { type: 'json' };
import HORSE from '../../public/examples/rigs/horse.rig.json' with { type: 'json' };
import NINJA from '../../public/examples/rigs/ninja.rig.json' with { type: 'json' };
import HEALTH from '../../public/examples/rigs/health-crate.rig.json' with { type: 'json' };
import POWER from '../../public/examples/rigs/power-up.rig.json' with { type: 'json' };
import PALM from '../../public/examples/rigs/palm-tree.rig.json' with { type: 'json' };
import KRAKEN from '../../public/examples/rigs/kraken.rig.json' with { type: 'json' };
import CETACEANS from '../../public/examples/rigs/cetaceans.rig.json' with { type: 'json' };
import JET from '../../public/examples/rigs/jet.rig.json' with { type: 'json' };
import CAR from '../../public/examples/rigs/car.rig.json' with { type: 'json' };
import SHAPED_CARS from '../../public/examples/rigs/shaped-cars.rig.json' with { type: 'json' };
import HUMAN from '../../public/examples/rigs/human.rig.json' with { type: 'json' };

export const RIG_FILE_KIND = 'fireSim.rigEvents';
export const RIG_FILE_VERSION = 1;
export const RIG_FILE_EXT = '.rig.json';
/** The folder they are served from (public/examples/rigs/). */
export const RIG_FILES_DIR = 'examples/rigs/';

/** The built-in rig files by name (<name>.rig.json), in the order the editor lists them. */
export const BUILTIN_RIG_FILES = {
  dragon: DRAGON,
  phoenix: PHOENIX,
  heli: HELI,
  vehicles: VEHICLES,
  parts: PARTS,
  suv: SUV,
  tank: TANK,
  motorcycle: MOTORCYCLE,
  'rocket-truck': ROCKET_TRUCK,
  vehicle: VEHICLE,
  doors: DOORS,
  beasts: BEASTS,
  cranes: CRANES,
  'film-camera': FILM_CAMERA,
  door: DOOR,
  horse: HORSE,
  ninja: NINJA,
  'health-crate': HEALTH,
  'power-up': POWER,
  // (FEAT-181: an object prepared for rigging from its parts in the 📦 Objects editor, objects/rigPrep.js)
  'palm-tree': PALM,
  // (FEAT-200, GW: the kraken drawn from its library object, its body's frame and sizes here)
  kraken: KRAKEN,
  // (FEAT-200, GW: the dolphins and the whale drawn from their library objects, their bodies' frames and fins' shading here)
  cetaceans: CETACEANS,
  // (FEAT-200, PLAN3 GX: the vehicles drawn from their files, moved by these)
  jet: JET,
  car: CAR,
  'shaped-cars': SHAPED_CARS,
  // (FEAT-198: the human figure's attach points, where what he wears goes: rig/attachPoints.js; FEAT-201: his contacts and
  // the force clips of his strikes and kicks, sim/rigForces.js)
  human: HUMAN,
};
export const RIG_FILE_NAMES = Object.keys(BUILTIN_RIG_FILES);

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** A rig file read (text or its JSON) and checked: → the file. Throws with the reason when it is not one. */
export function readRigFile(text) {
  let d;
  try {
    d = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error(`Not a rig file (not JSON: ${e.message})`);
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Not a rig file (not an object)');
  if (d.kind !== RIG_FILE_KIND) throw new Error(`Not a rig file (kind ${JSON.stringify(d.kind ?? null)}, not ${RIG_FILE_KIND})`);
  if (!Number.isInteger(d.version) || d.version < 1) throw new Error('Not a rig file (no version)');
  if (d.version > RIG_FILE_VERSION) throw new Error(`A newer rig file (version ${d.version}; this editor reads up to ${RIG_FILE_VERSION})`);
  if (!d.rigs || typeof d.rigs !== 'object' || Array.isArray(d.rigs) || !Object.keys(d.rigs).length) throw new Error('A rig file has its rigs (rigs: { id: rig })');
  for (const [id, r] of Object.entries(d.rigs)) if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`Rig “${id}” is not an object`);
  return clone(d);
}

/** JSON indented by two, a short list (of numbers, words, or such lists: a pivot, a clip's keys) on one line. */
function pretty(v, ind = '') {
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== 'object') return flat;
  const shallow = Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object' || (Array.isArray(x) && x.every((y) => y === null || typeof y !== 'object')));
  if (shallow && flat.length <= 100) return flat;
  const next = ind + '  ';
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => next + pretty(x, next)).join(',\n')}\n${ind}]` : '[]';
  const ks = Object.keys(v).filter((k) => v[k] !== undefined);
  return ks.length ? `{\n${ks.map((k) => `${next}${JSON.stringify(k)}: ${pretty(v[k], next)}`).join(',\n')}\n${ind}}` : '{}';
}
/** A rig file's text (as the examples are written: two spaces, short lists on a line). */
export const rigFileText = (file) => pretty(file) + '\n';

/** A file name's rig name (dragon.rig.json → dragon). */
export const rigFileName = (name) => String(name ?? '').split(/[\\/]/).pop().replace(/(\.rig)?\.json$/i, '');

/* ---------------------------------------------------------------- the browser's copies */
export const RIG_FILES_KEY = 'fireSim.rigFiles';
const pageStorage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};
function keptAll(storage = pageStorage()) {
  try {
    const all = JSON.parse(storage?.getItem(RIG_FILES_KEY) ?? '{}');
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}
/** The file kept in this browser under name, or null. */
export function keptRigFile(name, storage = pageStorage()) {
  const f = keptAll(storage)[name];
  if (!f) return null;
  try {
    return readRigFile(f);
  } catch {
    return null;
  }
}
/** A file kept in this browser (read in place of the built-in from the next load). → true when kept. */
export function keepRigFile(name, file, storage = pageStorage()) {
  const all = keptAll(storage);
  all[name] = readRigFile(file);
  try {
    storage?.setItem(RIG_FILES_KEY, JSON.stringify(all));
    CACHE.delete(name);
    return !!storage;
  } catch {
    return false;
  }
}
/** The browser's copy forgotten (the built-in read again). */
export function forgetRigFile(name, storage = pageStorage()) {
  const all = keptAll(storage);
  delete all[name];
  try {
    storage?.setItem(RIG_FILES_KEY, JSON.stringify(all));
  } catch {
    /* (kept as it was) */
  }
  CACHE.delete(name);
}
/** The names of the files kept in this browser. */
export const keptRigFileNames = (storage = pageStorage()) => Object.keys(keptAll(storage));

/* ---------------------------------------------------------------- reading */
const CACHE = new Map();
/** The rig file by name: this browser's copy (when one was saved), else the built-in. null: none. */
export function rigFile(name, storage = undefined) {
  if (storage === undefined && CACHE.has(name)) return CACHE.get(name);
  const f = keptRigFile(name, storage === undefined ? pageStorage() : storage) ?? (BUILTIN_RIG_FILES[name] ? clone(BUILTIN_RIG_FILES[name]) : null);
  if (storage === undefined) CACHE.set(name, f);
  return f;
}
/** The built-in file by name (as shipped), cloned. */
export const builtinRigFile = (name) => (BUILTIN_RIG_FILES[name] ? clone(BUILTIN_RIG_FILES[name]) : null);

/** A rig of a file: by id, else the file's first. Throws when the file or the rig is missing (a driver needs it). */
export function rigOf(name, id = null) {
  const f = rigFile(name);
  if (!f) throw new Error(`No rig file “${name}” (${RIG_FILE_NAMES.join(', ')})`);
  const r = id == null ? Object.values(f.rigs)[0] : f.rigs[id];
  if (!r) throw new Error(`No rig “${id}” in ${name}${RIG_FILE_EXT} (${Object.keys(f.rigs).join(', ')})`);
  return r;
}
/** The file's shared values (defaults), or {}. */
export const rigDefaults = (name) => rigFile(name)?.defaults ?? {};

/** Acts as a file has them ([{ id, name, … }]) → { id: name } (the drivers' button lists). */
export const actLabels = (acts = []) => Object.fromEntries(acts.map((a) => [a.id, a.name]));
/** The ids of the acts with a flag set (a Set). */
export const actsWith = (acts = [], flag) => new Set(acts.filter((a) => a[flag]).map((a) => a.id));
/** { id: act[field] } of the acts that have it. */
export const actField = (acts = [], field) => Object.fromEntries(acts.filter((a) => a[field] !== undefined).map((a) => [a.id, a[field]]));

/** Every rig of every file (built-in or kept) attached to library object id: [{ file, id, rig }]. An old id (a kept file's, PLAN3 HC) names the object it is now. */
export function rigsOfObject(objectId0) {
  const objectId = resolveObjectId(objectId0);
  const out = [];
  // (the built-in files, and those made and kept in this browser: an object rigged in the Objects editor)
  for (const name of new Set([...RIG_FILE_NAMES, ...keptRigFileNames()])) {
    const f = rigFile(name);
    for (const [id, r] of Object.entries(f?.rigs ?? {})) if (resolveObjectId(r.object) === objectId) out.push({ file: name, id, rig: r });
  }
  return out;
}

/**
 * Which rig file (and which rig in it) an item of the Rig is in, by the workbench's item id (rig/stage.js
 * benchItem): the dragon's, a vehicle's parts, the tank's turret… [file, rig id].
 */
export const ITEM_RIG_FILES = {
  dragon: ['dragon', 'dragon'],
  phoenix: ['phoenix', 'phoenix'],
  helicopter: ['heli', 'heli'],
  heli: ['heli', 'heli'],
  car: ['parts', 'car'],
  suv: ['suv', 'suv'],
  van: ['parts', 'van'],
  tank: ['tank', 'tank'],
  jet: ['parts', 'jet'],
  boat: ['parts', 'boat'],
  rowBoat: ['vehicle', 'boatEnter'],
  motorcycle: ['motorcycle', 'motorcycle'],
  bicycle: ['motorcycle', 'motorcycle'],
  rocketTruck: ['rocket-truck', 'rocketTruck'],
  door: ['door', 'door'],
  doorSliding: ['parts', 'doorSliding'],
  doorDouble: ['parts', 'doorDouble'],
  gate: ['parts', 'gate'],
  horse: ['horse', 'horse'],
  dog: ['beasts', 'beasts'],
  animal: ['beasts', 'beasts'],
  stsCrane: ['cranes', 'stsCrane'],
  straddleCarrier: ['cranes', 'straddleCarrier'],
  camera: ['film-camera', 'filmCamera'],
  human: ['human', 'human'],
};
/** The rig file of an item: { file, id, rig } by its item id, else by its 📦 object (its id, or its plain name: objects/libraryIds.js libraryId); null: none. */
export function rigFileOfItem(item) {
  const k = String(item ?? '');
  const m = ITEM_RIG_FILES[k];
  if (m && rigFile(m[0])?.rigs?.[m[1]]) return { file: m[0], id: m[1], rig: rigFile(m[0]).rigs[m[1]] };
  const hit = rigsOfObject(k)[0] ?? rigsOfObject(libraryId(k))[0];
  return hit ?? null;
}
/** What the editor changes on a rig (the rest is the file's own tables, kept as they are). */
export const RIG_EDIT_KEYS = ['label', 'object', 'animations', 'events', 'hitZones', 'joints', 'skeleton', 'acts', 'clips', 'attach', 'contacts', 'forces', 'ragdoll', 'bones', 'digits', 'chains', 'poses', 'muscles'];
/**
 * A rig file with the editor's changes laid over it: edits { rigId: def } (the 🎬 Rig events' or the workbench's
 * store), only the rigs the file has and only RIG_EDIT_KEYS. → a new file (checked).
 */
export function withRigEdits(file, edits = {}) {
  const f = readRigFile(file);
  for (const [id, r] of Object.entries(f.rigs)) {
    const E = edits[id];
    if (!E) continue;
    for (const k of RIG_EDIT_KEYS) if (E[k] !== undefined) r[k] = clone(E[k]);
  }
  return f;
}

/* ---------------------------------------------------------------- joints (FEAT-176) */
const AXIS = { x: 'x', y: 'y', z: 'z' };
/** The value at a dotted path of a state ('rl.el'), or undefined. */
export function pathValue(state, path) {
  let v = state;
  for (const k of String(path).split('.')) {
    if (v == null) return undefined;
    v = v[k];
  }
  return v;
}
/**
 * A rig's joints made ready to drive: joints { id: { axis: 'x'|'y'|'z', type: 'hinge' (default) | 'slide',
 * drive: 'path.in.state' or [paths: the first one there], scale, offset, rest, min, max, pivot } } and
 * nodes { id: Object3D-like (rotation, position) } → the list jointsPose plays (the paths split once).
 * A joint without a drive, or without its node, is left to the code (a stand swung by a rule).
 */
export function compileJoints(joints = {}, nodes = {}) {
  const out = [];
  for (const [id, J] of Object.entries(joints ?? {})) {
    const n = nodes[id];
    if (!n || !J?.drive) continue;
    const a = AXIS[J.axis] ?? 'y';
    out.push({
      id, node: n, axis: a, slide: J.type === 'slide', base: J.type === 'slide' ? n.position[a] : 0,
      paths: (Array.isArray(J.drive) ? J.drive : [J.drive]).map((p) => String(p).split('.')),
      scale: J.scale ?? 1, offset: J.offset ?? 0, rest: J.rest ?? 0, min: J.min ?? -Infinity, max: J.max ?? Infinity,
    });
  }
  return out;
}
/**
 * The joints (compileJoints') set from a state: each turned about its axis (or moved along it from where it
 * was built) by its drive's value × scale + offset, within its limits; its rest when the state has none.
 * Allocation-free: run each frame.
 */
export function jointsPose(list, state) {
  for (let i = 0; i < list.length; i++) {
    const J = list[i];
    let v;
    for (let p = 0; p < J.paths.length && (v === undefined || v === null); p++) {
      const P = J.paths[p];
      v = state;
      for (let k = 0; k < P.length && v != null; k++) v = v[P[k]];
    }
    if (v === undefined || v === null) v = J.rest;
    v = +v * J.scale + J.offset;
    if (v < J.min) v = J.min;
    else if (v > J.max) v = J.max;
    if (J.slide) J.node.position[J.axis] = J.base + v;
    else J.node.rotation[J.axis] = v;
  }
}
/** A joint's pivot ([x, y, z] in its parent's frame), or the fallback. */
export const jointPivot = (rig, id, fallback = [0, 0, 0]) => rig?.joints?.[id]?.pivot ?? fallback;

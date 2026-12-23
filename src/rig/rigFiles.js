import { libraryId, resolveObjectId } from '../objects/libraryIds.js';
import { parentFrameOf } from './rigSkeleton.js';
/**
 * The rigs as files (PLAN3 GR, `rigFiles`): each item's rig — what it does (its acts), its moving parts
 * and their pivots, its clips, its tunables, its animations and the events that trigger them — is a rig
 * file in public/examples/rigs/<name>.rig.json, attached to its 📦 library object (`object`), and not
 * code. The code in src/rig/ is the driver that plays a rig (rig/dragonStage.js the dragon's acts,
 * rig/rigParts.js the parts' pivots and clips, rig/doors.js the doors' rules …): it reads its tables here.
 *
 * The file (one format for all, the rig events' own: rig/rigEvents.js):
 *   { kind: 'fireSim.rigEvents', version: 2, note,
 *     defaults: { … }            (what the file's rigs share, optional)
 *     rigs: { <id>: { id, label, object (the 📦 library object it rigs), driver (the code that plays it),
 *                    animations: [rig animation], events: [rig event]   (rig/rigEvents.js),
 *                    contacts: { id: contact }, forces: { clip: { length, tracks } }   (FEAT-201: sim/rigForces.js),
 *                    ragdoll: { mass, parts: { part: { bone, a, b, radius | shape box, half, center, rest, mass,
 *                               parent, joint: { type, at, axis, cone, twist | lower, upper }, drag } }, limbs, chains,
 *                               wings }   (FEAT-203: physics/ragdoll.js, what goes limp),
 *                    skeleton, clips, weights: its own skeleton (FEAT-175: rig/rigSkeleton.js), its clips keyed on its bones,
 *                    its skin's painted weights (rig/skinWeights.js encodeWeights), the bat's (its bones' pivots each
 *                    in its parent's frame: version 2; a version 1 file's skeleton is in the object's frame and is
 *                    converted when read: upgradeRigFile),
 *                    bones, digits, chains, poses, muscles: its detail by the level of detail, each item's lod (FEAT-202:
 *                    rig/rigDetail.js), grip: { radius } on a held object's rig,
 *                    … the driver's own tables: acts, params, parts, joints, boarding, clips, … } } }
 *
 * The built-in files are read by the folder's index (public/examples/rigs/index.json, PLAN3 HH; the page fetches
 * them before its drivers start, node reads them from the disk, so the page and the tests read the same); a file opened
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
export const RIG_FILE_KIND = 'fireSim.rigEvents';
export const RIG_FILE_VERSION = 2;
export const RIG_FILE_EXT = '.rig.json';
/** The folder they are served from (public/examples/rigs/). */
export const RIG_FILES_DIR = 'examples/rigs/';
/** The folder's index (PLAN3 HH, R2): { kind: 'fireSim.rigIndex', version, files: [name], items: { itemId: 'file#rig' } }. */
export const RIG_INDEX_FILE = 'index.json';
export const RIG_INDEX_KIND = 'fireSim.rigIndex';

// (node, a fake DOM installed or not: tests install one; the page has no process)
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/**
 * Where the page is served from: the document's base; in a module worker (sim/prebuild.worker.js) its own
 * address less /src/… (the dev server) or /assets/… (the build), the page's folder either way.
 */
export const servedBase = (href) => String(href ?? '').replace(/\/(src|assets)\/[^?#]*(?:[?#].*)?$/, '/');
const pageBase = () => globalThis.document?.baseURI ?? servedBase(globalThis.location?.href);
/** A file of the rigs' folder read as JSON: from the disk in node (tests, scripts), else fetched. */
async function readRigJson(name) {
  if (isNode) {
    const fs = process.getBuiltinModule('node:fs');
    return JSON.parse(fs.readFileSync(new URL(`../../public/${RIG_FILES_DIR}${name}`, import.meta.url), 'utf8'));
  }
  const r = await fetch(new URL(`${RIG_FILES_DIR}${name}`, pageBase()));
  if (!r.ok) throw new Error(`${RIG_FILES_DIR}${name}: ${r.status}`);
  return r.json();
}
/** The index read and checked: → { files: [name], items: { id: [file, rig] } }. Throws with the reason. */
export function readRigIndex(d) {
  if (!d || typeof d !== 'object' || d.kind !== RIG_INDEX_KIND) throw new Error(`Not a rig index (kind ${JSON.stringify(d?.kind ?? null)}, not ${RIG_INDEX_KIND})`);
  if (!Array.isArray(d.files) || !d.files.every((f) => typeof f === 'string' && f)) throw new Error('A rig index lists its files (files: [name])');
  const items = {};
  for (const [k, v] of Object.entries(d.items ?? {})) {
    const [file, rig] = String(v).split('#');
    if (!file || !rig) throw new Error(`Rig index item “${k}”: ${JSON.stringify(v)} is not file#rig`);
    items[k] = [file, rig];
  }
  return { files: d.files.slice(), items };
}

/** The built-in rig files by name (<name>.rig.json), in the order the editor lists them (the index's). */
export const BUILTIN_RIG_FILES = {};
/** Their names, in that order. */
export const RIG_FILE_NAMES = [];
/**
 * Which rig file (and which rig in it) an item of the Rig is in, by the workbench's item id (rig/stage.js
 * benchItem): the dragon's, a vehicle's parts, the tank's turret… [file, rig id]. From the index's items.
 */
export const ITEM_RIG_FILES = {};

/**
 * The folder's files read by its index (PLAN3 HH, R2: no file is imported by the code, a new kind needs no code
 * edit), before any driver reads them (this module waits for them at its end, so its importers do). A file the
 * index names that will not read is left out with a warning (its driver then throws when it asks for it).
 */
export async function loadRigFiles() {
  const I = readRigIndex(await readRigJson(RIG_INDEX_FILE));
  const read = await Promise.all(
    I.files.map(async (name) => {
      try {
        return [name, upgradeRigFile(await readRigJson(`${name}${RIG_FILE_EXT}`))];
      } catch (e) {
        console.warn(`[rig] ${name}${RIG_FILE_EXT} not read:`, e?.message ?? e);
        return null;
      }
    }),
  );
  for (const k of Object.keys(BUILTIN_RIG_FILES)) delete BUILTIN_RIG_FILES[k];
  RIG_FILE_NAMES.length = 0;
  for (const r of read) if (r) (BUILTIN_RIG_FILES[r[0]] = r[1]), RIG_FILE_NAMES.push(r[0]);
  for (const k of Object.keys(ITEM_RIG_FILES)) delete ITEM_RIG_FILES[k];
  Object.assign(ITEM_RIG_FILES, I.items);
  CACHE.clear();
  return RIG_FILE_NAMES;
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * A rig file brought to this version, in place (WP-C): its skeletons' pivots each in its parent's frame. A version 1
 * file's skeleton is in the object's frame (unless it says `frame: 'parent'`); any skeleton that says
 * `frame: 'object'` is too. Each is converted (rig/rigSkeleton.js parentFrameOf: the bones' places in the object
 * kept) and its `frame` field dropped. → the file.
 */
export function upgradeRigFile(d) {
  if (!d || typeof d !== 'object' || !d.rigs || typeof d.rigs !== 'object') return d;
  const old = Number.isInteger(d.version) && d.version < 2;
  for (const r of Object.values(d.rigs)) {
    const S = r?.skeleton;
    if (!S || typeof S !== 'object' || !Array.isArray(S.bones)) continue;
    if (S.frame === 'object' || (old && S.frame !== 'parent')) r.skeleton = parentFrameOf(S);
    else delete S.frame;
  }
  if (old) d.version = RIG_FILE_VERSION;
  return d;
}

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
  return upgradeRigFile(clone(d));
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

/** The rig file of an item: { file, id, rig } by its item id, else by its 📦 object (its id, or its plain name: objects/libraryIds.js libraryId); null: none. */
export function rigFileOfItem(item) {
  const k = String(item ?? '');
  const m = ITEM_RIG_FILES[k];
  if (m && rigFile(m[0])?.rigs?.[m[1]]) return { file: m[0], id: m[1], rig: rigFile(m[0]).rigs[m[1]] };
  const hit = rigsOfObject(k)[0] ?? rigsOfObject(libraryId(k))[0];
  return hit ?? null;
}

/* ---------------------------------------------------------------- a rig named by data (PLAN3 HH, R2) */
/**
 * A rig named by a reference: 'file#rig', 'file' (its first rig), { file, rig | id, driver } or a rig itself (an
 * object with no file: as it is) → { file, id, rig, driver } (driver: the reference's, else the rig's); null when
 * the file or the rig is not there.
 */
export function rigRef(ref) {
  if (ref == null || ref === '') return null;
  let file, id, driver;
  if (typeof ref === 'string') [file, id] = ref.split('#');
  else if (typeof ref === 'object' && !Array.isArray(ref)) {
    if (ref.file == null) return { file: null, id: ref.id ?? null, rig: ref, driver: ref.driver ?? null };
    ({ file, driver } = ref);
    id = ref.rig ?? ref.id;
  } else return null;
  const f = rigFile(file);
  if (!f) return null;
  const rid = id || Object.keys(f.rigs)[0];
  const rig = f.rigs[rid];
  return rig ? { file, id: rid, rig, driver: driver ?? rig.driver ?? null } : null;
}
/**
 * The rig a scene object plays: its own (`rig: 'file#rig'`, `driver`: a scene object names them), else its model's
 * (MODELS[type].rig, the kind's default). → rigRef's answer, or null (the object has none).
 */
export function sceneObjectRig(obj, model = null) {
  const ref = obj?.rig ?? model?.rig ?? null;
  if (ref == null) return null;
  const R = rigRef(ref);
  if (R && obj?.driver) R.driver = obj.driver;
  return R;
}
/** The drivers by name (the code that plays a rig: a module registers its own, registerRigDriver). */
export const RIG_DRIVERS = {};
/** A driver registered under name (its rigs' `driver`): { step?, build?, … }, as the driver's module has it. */
export function registerRigDriver(name, impl) {
  if (!name || typeof name !== 'string') throw new Error('A rig driver has a name');
  RIG_DRIVERS[name] = impl;
  return impl;
}
/** The driver a rig (or a rigRef's answer) names, or null when none is registered under it. */
export const rigDriver = (r) => RIG_DRIVERS[typeof r === 'string' ? r : r?.driver ?? r?.rig?.driver] ?? null;
/** What the editor changes on a rig (the rest is the file's own tables, kept as they are). */
export const RIG_EDIT_KEYS = ['label', 'object', 'animations', 'events', 'hitZones', 'joints', 'skeleton', 'acts', 'clips', 'attach', 'contacts', 'forces', 'ragdoll', 'bones', 'digits', 'chains', 'poses', 'muscles', 'tuning', 'layout', 'munitions', 'weights'];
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

// (the files read before this module's importers run: PLAN3 HH, R2)
await loadRigFiles();

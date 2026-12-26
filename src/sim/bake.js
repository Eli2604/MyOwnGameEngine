/**
 * A scene's bake (PLAN3 DH): what it needs to start, built ahead and kept, so that opening it
 * again starts from it instead of building it.
 *
 * What is baked, per place (the scene's start place, or every place of a world): the place's world
 * as createSimulation builds it (models/voxelizer.js buildScene: the voxels, their materials,
 * owners, fuel and temperatures, the doors, the heaters, the characters and vehicles as they are
 * put down), and the drivers' map of its ground (ai/carDriver.js navGrid: kept on the world). Not
 * baked: what the renderer makes from the world (its meshes: they come from the world in the
 * page, render/voxels.js, in a worker for the smooth surface), the textures (render/pbr.js keeps
 * its own cache), the simulation's start (the fires lit, the air settled: quick, and they depend on
 * the weather of the day).
 *
 * A place's bake is the snapshot of its built world (sim/snapshot.js: snapshotGraph; read back
 * with readGraph, its buffers unpacked once). It is keyed by what the build depends on (bakeKey):
 * the place's world (size, voxels), its objects (their parameters as the build sees them, the
 * defaults filled in), the place it is in (within) and the air temperature it starts at, with
 * BAKE_VERSION, the engine's. A place edited since (an object moved, the voxels made finer by the
 * quality setting) has another key: its bake is stale, not used, and the place is built as ever.
 * Bump BAKE_VERSION when what the voxelizer or a model builds changes, so old bakes are stale.
 *
 * The container (a scene's .bake beside its .scene.json, or in the browser's own store):
 *   'FSBK' · u32 version · u32 JSON length · JSON { format, version, scene, start, pack?, places: [{ place,
 *   key, at, len, size?, ms }] } · (padding to 8) · each place's snapshot, padded to 8
 * In memory as it is baked (bakeScene) the snapshots are as they are; in a file (bakeFile, bakeSceneFile) each
 * place's is gzipped on its own (pack: 'gzip'; len its packed length, size its own), so a world of many places
 * (the Port city's every place) is never read whole: reading the file reads its header, and a place is
 * unpacked when it is wanted (unpackPlace: the start place as the file is read, a place the page builds ahead
 * as it comes near, main.js wantPlace), at most rules/sceneBake.json `unpacked` of them kept unpacked at once.
 * (ENG-20. An older file, gzipped whole, still reads: unpacked whole.)
 *
 *   bakeKey(desc)                       → string: what a build of desc depends on, hashed
 *   bakePlaces(scene, { places })       → [{ place, desc }]: what to build (createSimulation's descriptions)
 *   bakeScene(scene, opts)              → Uint8Array: the container (unpacked)
 *   bakeSceneFile(scene, opts)          → Promise<Uint8Array>: the file (each place packed as it is built: the
 *                                         places' snapshots never all held unpacked)
 *   readBake(bytes)                     → { meta, entries: Map(key → Uint8Array), packed: Map(key → gzipped), raw, stale }
 *   unpackPlace(bake, key)              → Promise<whether it holds that place unpacked now>
 *   takeBaked(bake, desc)               → { world, ignitions, spawn } (a fresh copy) or null (stale, none, packed)
 *   bakeFile(bytes) / readBakeFile(b)   → the file (each place packed) / the bake read from a file (its start unpacked)
 *   BakeStore: the bakes of the scene open (main.js: load, zoneSim), take(desc) → a built world or null;
 *              want(desc): its place unpacked in the background
 *
 * No DOM, no three.js (the tests and scripts/scenes.mjs bake in node).
 */
import { buildWorld, prepareScene } from './createSimulation.js';
import { snapshotGraph, readGraph, gzip, gunzip } from './snapshot.js';
import { World } from './world.js';
import { navGrid } from '../ai/carDriver.js';
import { defaultParams } from '../models/index.js';
import { liftPlaces } from '../models/composite.js';
import RULES from '../files/rules/sceneBake.json' with { type: 'json' };

/** The engine's bake version: a bake of another is stale. Bump it when what a build makes changes. */
export const BAKE_VERSION = 2; // (2: generated vegetation seeded by its place among it, models/voxelizer.js seedAt: PLAN3 GB)
export const BAKE_FORMAT = 'fireSim.bake';
const MAGIC = [0x46, 0x53, 0x42, 0x4b]; // 'FSBK'

/** A string's 53-bit hash (cyrb53), as 14 hex digits. */
export function hashText(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/**
 * What a build of desc (createSimulation's description: a scene, a zone's) depends on, hashed: its
 * world, objects, the place it is in, the air temperature (to the hundredth of a degree), and the
 * engine's BAKE_VERSION.
 */
export function bakeKey(desc) {
  const { scene: sc, weather } = prepareScene(desc);
  const text = JSON.stringify({ v: BAKE_VERSION, world: sc.world, objects: sc.objects ?? [], within: sc.within ?? null, ambient: Math.round((weather.ambient ?? 15) * 100) / 100 });
  return `${BAKE_VERSION}-${hashText(text)}`;
}

/** A zone's objects (or the scene's) with their parameters' defaults filled in, as main.js load / useZone do. */
function withDefaults(objects) {
  for (const o of objects ?? []) o.params = { ...defaultParams(o.type), ...(o.params ?? {}) };
}

/**
 * The places to bake of a scene (a copy of it is made: the scene is not changed): its start place
 * (places: 'start', the default) or every place of a world ('all'), each as the description the
 * page builds it from when the scene loads in that place (main.js load: the scene, its zone
 * current). voxelScale: the voxels' factor (the quality setting: main.js state.voxelScale).
 */
export function bakePlaces(scene, { places = 'start', voxelScale = 1 } = {}) {
  const sc = liftPlaces(JSON.parse(JSON.stringify(scene)));
  sc.voxelScale = voxelScale;
  if (!sc.zones) {
    withDefaults(sc.objects);
    return [{ place: null, desc: sc }];
  }
  const start = sc.startZone ?? Object.keys(sc.zones)[0];
  const names = places === 'all' ? Object.keys(sc.zones) : Array.isArray(places) ? places : [start];
  return names
    .filter((n) => sc.zones[n])
    .map((name) => {
      const zd = sc.zones[name];
      withDefaults(zd.objects);
      return { place: name, desc: { ...sc, zone: name, world: zd.world, objects: zd.objects, view: zd.view ?? sc.view } };
    });
}

/** A built world's drivers' map (ai/carDriver.js navGrid) made now, kept on it: unless a door starts open (its state changes the map). */
function bakeNav(world) {
  if ((world.doors ?? []).some((d) => d.startOpen)) return;
  try {
    navGrid(world);
  } catch {
    delete world._carNav; // (made when it is first needed instead)
  }
}

/**
 * The scene baked: each place built (buildWorld, as createSimulation builds it) and kept as its
 * snapshot. → Uint8Array (the container, uncompressed). opts: { places, voxelScale, id, onPlace(place, ms) }.
 */
export function bakeScene(scene, opts = {}) {
  const parts = [];
  const places = [];
  for (const { place, key, snap, ms } of builtPlaces(scene, opts)) {
    places.push({ place, key, len: snap.length, ms });
    parts.push(snap);
  }
  return packBake(bakeMeta(scene, opts, places), parts);
}

/**
 * The scene baked for a file: as bakeScene, each place gzipped as soon as it is built (a world of many places
 * is never held unpacked whole). → Promise<Uint8Array> (the file: readBakeFile reads it).
 */
export async function bakeSceneFile(scene, opts = {}) {
  const parts = [];
  const places = [];
  for (const { place, key, snap, ms } of builtPlaces(scene, opts)) {
    const z = await gzip(snap);
    places.push({ place, key, len: z.length, size: snap.length, ms });
    parts.push(z);
  }
  return packBake({ ...bakeMeta(scene, opts, places), pack: 'gzip' }, parts);
}

/** Each place of the scene built and snapshotted, one at a time: { place, key, snap, ms }. */
function* builtPlaces(scene, opts) {
  for (const { place, desc } of bakePlaces(scene, opts)) {
    const t0 = now();
    const built = buildWorld(desc);
    bakeNav(built.world);
    const ms = Math.round(now() - t0);
    const snap = snapshotGraph({ world: built.world, ignitions: built.ignitions, spawn: built.spawn });
    opts.onPlace?.(place, ms);
    yield { place, key: bakeKey(desc), snap, ms };
  }
}

/** The container's header: the scene, its start place's key (unpacked first as a file is read), its places. */
function bakeMeta(scene, opts, places) {
  const startName = scene.zones ? scene.startZone ?? Object.keys(scene.zones)[0] : null;
  const start = (places.find((p) => p.place === startName) ?? places[0])?.key ?? null;
  return { format: BAKE_FORMAT, version: BAKE_VERSION, scene: opts.id ?? scene.name ?? null, start, places };
}

function packBake(meta, parts) {
  let at = 0;
  for (let k = 0; k < parts.length; k++) {
    meta.places[k].at = at;
    at += (parts[k].length + 7) & ~7;
  }
  const json = new TextEncoder().encode(JSON.stringify(meta));
  const start = (12 + json.length + 7) & ~7;
  const out = new Uint8Array(start + at);
  out.set(MAGIC, 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(4, BAKE_VERSION, true);
  dv.setUint32(8, json.length, true);
  out.set(json, 12);
  parts.forEach((p, k) => out.set(p, start + meta.places[k].at));
  return out;
}

/** Is it a bake container (uncompressed)? */
export const isBake = (b) => b?.length > 12 && MAGIC.every((m, k) => b[k] === m);

/**
 * The container read: { meta, entries: Map(key → the place's snapshot, unpacked) (views of the bytes, not copies),
 * packed: Map(key → the place's snapshot gzipped: a file's, unpacked by unpackPlace), raw: the bytes, stale:
 * another engine's }.
 */
export function readBake(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isBake(b)) throw new Error('not a bake');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = dv.getUint32(8, true);
  const meta = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + n)));
  if (meta.format !== BAKE_FORMAT) throw new Error('not a bake');
  const start = (12 + n + 7) & ~7;
  const entries = new Map();
  const packed = new Map();
  const into = meta.pack === 'gzip' ? packed : entries;
  for (const p of meta.places ?? []) into.set(p.key, b.subarray(start + p.at, start + p.at + p.len));
  return { meta, entries, packed, unpacked: [], raw: b, stale: meta.version !== BAKE_VERSION };
}

/** Whether a bake (read) holds desc's place as it is now (its key), unpacked or packed, and is of this engine. */
export function bakeFits(bake, desc) {
  if (!bake || bake.stale) return false;
  const key = bakeKey(desc);
  return bake.entries.has(key) || !!bake.packed?.has(key);
}

/**
 * A place of a file's bake unpacked (by its key), kept unpacked with the others most recently wanted (at most
 * rules/sceneBake.json `unpacked`: the least recently wanted let go, unpacked again when it is wanted).
 * → whether the bake holds it unpacked now.
 */
export async function unpackPlace(bake, key, limit = RULES.unpacked) {
  if (!bake || bake.stale || !key) return false;
  const order = (bake.unpacked ??= []);
  const k = order.indexOf(key);
  if (k >= 0) order.splice(k, 1);
  const trim = () => {
    while (order.length > Math.max(1, limit)) bake.entries.delete(order.shift());
  };
  if (bake.entries.has(key)) {
    if (bake.packed?.has(key)) order.push(key);
    trim();
    return true;
  }
  const z = bake.packed?.get(key);
  if (!z) return false;
  // (asked again while it unpacks: the one unpacking waited for)
  const pending = (bake.pending ??= new Map());
  if (pending.has(key)) return pending.get(key);
  const p = gunzip(z).then((snap) => {
    pending.delete(key);
    bake.entries.set(key, snap);
    const j = order.indexOf(key);
    if (j >= 0) order.splice(j, 1);
    order.push(key);
    trim();
    return true;
  }, () => {
    pending.delete(key);
    return false;
  });
  pending.set(key, p);
  return p;
}

/**
 * desc's place from the bake: a fresh copy of its built world (createSimulation(desc, taken)), or
 * null when the bake does not hold it as it is now (stale: edited since, another engine), or holds it
 * packed still (unpackPlace first: BakeStore.want).
 */
export function takeBaked(bake, desc, key = null) {
  if (!bake || bake.stale) return null;
  const snap = bake.entries.get(key ?? bakeKey(desc));
  if (!snap) return null;
  const { root } = readGraph(snap, { classes: { World } });
  return root?.world instanceof World ? root : null;
}

/** For a file: each place gzipped on its own (a container already so, as it is). → Promise<Uint8Array>. */
export async function bakeFile(bytes) {
  const B = readBake(bytes);
  if (B.meta.pack === 'gzip') return B.raw;
  const parts = [];
  const places = [];
  for (const p of B.meta.places ?? []) {
    const snap = B.entries.get(p.key);
    const z = await gzip(snap);
    const { at, ...rest } = p;
    places.push({ ...rest, len: z.length, size: snap.length });
    parts.push(z);
  }
  return packBake({ ...B.meta, places, pack: 'gzip' }, parts);
}

/**
 * A bake's file → the bake read, its start place unpacked (want: the keys to unpack now, as well). An older
 * file, gzipped whole, is unpacked whole.
 */
export async function readBakeFile(bytes, { want = [] } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const B = readBake(b[0] === 0x1f && b[1] === 0x8b ? await gunzip(b) : b);
  for (const key of [B.meta.start, ...want]) if (key) await unpackPlace(B, key);
  return B;
}

/** The bake's file bytes (each place packed), for a file or the browser's store: a file read as it was, else packed now. */
export const bakeFileOf = (bake) => (bake?.meta?.pack === 'gzip' ? Promise.resolve(bake.raw) : bakeFile(bake.raw));

/**
 * The bakes of the scene open (main.js): set with a bake read (readBake / readBakeFile); take(desc)
 * gives a place's world built from it when it holds that place as it is now, else null (built as
 * ever). stats: what it did (hits, misses: stale places, ms spent reading).
 */
export class BakeStore {
  constructor() {
    this.bake = null;
    this.stats = { hits: 0, misses: 0, ms: 0, last: null };
  }
  set(bake) {
    this.bake = bake ?? null;
  }
  clear() {
    this.bake = null;
  }
  has(desc) {
    return bakeFits(this.bake, desc);
  }
  /**
   * desc's place unpacked now, in the background (a file's bake holds its places packed: main.js wantPlace,
   * as a place is built ahead). → Promise<whether it is ready to take>; quietly false when the bake has none.
   */
  want(desc) {
    const B = this.bake;
    if (!B || B.stale || !B.packed?.size) return Promise.resolve(!!B && bakeFits(B, desc));
    let key;
    try {
      key = bakeKey(desc);
    } catch {
      return Promise.resolve(false);
    }
    return unpackPlace(B, key).catch(() => false);
  }
  take(desc) {
    if (!this.bake) return null;
    const t0 = now();
    let built = null;
    try {
      built = takeBaked(this.bake, desc);
    } catch (e) {
      console.warn('bake', e);
    }
    const ms = Math.round(now() - t0);
    if (built) {
      this.stats.hits++;
      this.stats.ms += ms;
    } else this.stats.misses++;
    this.stats.last = { hit: !!built, ms };
    return built;
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

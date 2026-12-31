/**
 * The Story's actions with the 📦 Objects library (story/runner.js, on a choice taken): an object put
 * into the running world, or taken out of it.
 *
 *   { spawnObject: '<id or name>', at: [x, y, z] | [x, z] | 'player', rot: degrees, tag? }
 *        built where it is said as Edit world would place it (an `imported` object of its library id:
 *        library/models/imported.json; at: the world's metres, y above the ground, none: standing on what is
 *        there; 'player': two metres ahead of him), its voxels its regions' materials, its mesh drawn
 *        over them (render/props.js takes props that come later)
 *   { removeObject: '<id, name or tag>' }
 *        every placed or spawned object of that library id, name (its own, or its entry's) or tag:
 *        its voxels gone, its mesh with them
 *
 * Both push an event into the world (objectSpawned, objectRemoved) so a story can wait for them, and
 * keep world.objectTree whole (a spawned object is numbered after the scene's own: the voxels'
 * owner), so the Story's condition { object, state } sees a spawned object as a placed one.
 */
import { placeObject } from '../models/voxelizer.js';
import { importedParams } from '../models/importedObject.js';
import { getEntry, libraryEntries } from '../objects/modelLibrary.js';

/** A library entry by its id, else its name (no case). */
export function entryByIdOrName(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const E = getEntry(s);
  if (E) return E;
  const low = s.toLowerCase();
  return libraryEntries().find((e) => String(e.name).toLowerCase() === low) ?? null;
}

/** Where a spawn's `at` says, in the world: { x, y (a number above the ground, or 'auto'), z }. */
export function spawnPlace(w, at, { player = null, yaw = 0 } = {}) {
  if (at === 'player' && player) return { x: player[0] + Math.sin(yaw) * 2, y: 'auto', z: player[2] + Math.cos(yaw) * 2 };
  if (Array.isArray(at) && at.length >= 3) return { x: +at[0] || 0, y: Number.isFinite(+at[1]) ? +at[1] : 'auto', z: +at[2] || 0 };
  if (Array.isArray(at) && at.length === 2) return { x: +at[0] || 0, y: 'auto', z: +at[1] || 0 };
  // (none: the middle of the world)
  return { x: (w.size?.[0] ?? 10) / 2, y: 'auto', z: (w.size?.[2] ?? 10) / 2 };
}

/**
 * An object of the library put into the running world. → its index in world.objectTree, or -1 (not
 * in the library: nothing built, an event says so).
 */
export function spawnObject(w, a, ctx = {}) {
  const E = entryByIdOrName(a.spawnObject);
  const time = w.time ?? 0;
  (w.events ??= []);
  if (!E) {
    w.events.push({ type: 'objectMissing', object: String(a.spawnObject), time });
    return -1;
  }
  const P = spawnPlace(w, a.at, ctx);
  const rec = { type: 'imported', params: importedParams(E, Number.isFinite(a.scale) && a.scale > 0 ? a.scale : 1), x: P.x, z: P.z, y: P.y, rotation: +a.rot || 0 };
  w.objectTree ??= [];
  const k = w.objectTree.length;
  const res = placeObject(w, rec, k);
  w.objectTree.push({ path: [k], depth: 0, parent: -1, end: k + 1, rec, pose: null, spawned: true, ...(a.tag ? { tag: String(a.tag) } : {}) });
  if (res?.ignite) (w.storyIgnitions ??= []).push(res.ignite);
  w.rebuildLists?.();
  w.events.push({ type: 'objectSpawned', object: E.name, id: E.id, index: k, ...(a.tag ? { tag: String(a.tag) } : {}), p: w.origins?.[k] ?? [P.x, 0, P.z], time });
  return k;
}

/** Which objects of the world a removeObject names: their indices in world.objectTree. */
export function objectsNamed(w, v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return [];
  const out = [];
  (w.objectTree ?? []).forEach((e, k) => {
    const r = e?.rec;
    if (!r || e.removed || r.type !== 'imported') return;
    const id = String(r.params?.id ?? '').toLowerCase();
    const name = String(r.params?.name || getEntry(r.params?.id)?.name || '').toLowerCase();
    if (id === s || name === s || String(e.tag ?? '').toLowerCase() === s) out.push(k);
  });
  return out;
}

/** The objects a removeObject names taken out of the world (their voxels, their drawn meshes). → how many. */
export function removeObject(w, v) {
  return removeObjectsAt(w, objectsNamed(w, v), String(v));
}
/** Objects of the world taken out by their indices (their voxels, their drawn meshes; FEAT-316: a crate lifted by a man playing a Rig bench clip). → how many. */
export function removeObjectsAt(w, ks, what = '') {
  if (!ks.length) return 0;
  const own = new Set(ks);
  const n = w.solidCount ?? w.solids?.length ?? 0;
  const gone = [];
  for (let q = 0; q < n; q++) {
    const i = w.solids[q];
    if (own.has(w.owner[i])) gone.push(i);
  }
  for (const i of gone) w.clearVoxel(i);
  for (const pr of w.props ?? []) if (own.has(pr.owner)) pr.gone = true;
  for (const k of ks) w.objectTree[k].removed = true;
  w.rebuildLists?.();
  (w.events ??= []).push({ type: 'objectRemoved', object: what, count: ks.length, voxels: gone.length, time: w.time ?? 0 });
  return ks.length;
}

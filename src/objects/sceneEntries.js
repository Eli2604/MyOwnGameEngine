/**
 * A scene's own 📦 library objects known before it is built (WP-PARKS2, FEAT-479). A placed library object (type
 * 'imported': models/importedObject.js) is built from its entry in the world's registry (objects/modelLibrary.js
 * getEntry); without it, and without a copy of its shape kept in the scene (params.def), it stands as the missing-model
 * sign, a magenta and black checkered cube. The page reads the whole library's entries in the background as it starts
 * (objects/projectLibrary.js loadProjectLibrary: some 1 100 entry files, 8 at a time, in a fresh browser half a minute
 * and more) and builds a scene that waited for them again when they are in; so a scene opened in a browser that had not
 * kept them (a new profile, the bench's) stood with its library objects as checkered cubes all that while: the Port
 * city's park shrubs and flower beds (its parks' library objects are placed by id only: src/world/gen/city/parks.js
 * parkObjects). Now the page reads the entries the scene names first (their entry.json only, a few dozen at most), as
 * it reads its city buildings' and lands' files (main.js load), and a place built ahead in a worker (sim/prebuild.js) is
 * sent the entries it names, for a worker has no registry of its own (its library objects were all checkered cubes).
 *
 *   sceneEntryIds(scene)      → [id]: the library objects the scene places (its objects', every zone's and place's, deep)
 *   sceneEntriesReady(scene)  → whether every one is known (or was asked for already: one not in the project stays as
 *                               the browser's library has it)
 *   loadSceneEntries(scene)   → Promise<[id] read>: those not known read from the project (objects/projectLibrary.js
 *                               fetchEntries) and made known quietly (a scene listening for entries is not built again
 *                               for them: it is about to be built); one the browser's library has already is kept
 *   entriesOf(desc)           → [entry]: the entries a description's objects name, as a worker is sent them (their
 *                               pictures left out)
 */
import { getEntry, registerEntries } from './modelLibrary.js';
import { fetchEntries } from './projectLibrary.js';

const asked = new Set();

/** The library objects a scene (or a zone, or a description) places: its objects', its zones', deep. */
export function sceneEntryIds(scene) {
  const ids = new Set();
  // (deep: an object's children, a place's objects; as models/composite.js eachNode walks them)
  const take = (list) => {
    for (const n of list ?? []) {
      if (!n) continue;
      if (n.type === 'imported' && n.params?.id) ids.add(n.params.id);
      take(n.children);
      if (n.type === 'place') take(n.objects);
    }
  };
  take(scene?.objects);
  for (const z of Object.values(scene?.zones ?? {})) take(z?.objects);
  return [...ids];
}

export function sceneEntriesReady(scene) {
  return sceneEntryIds(scene).every((id) => asked.has(id) || getEntry(id));
}

export async function loadSceneEntries(scene, { fetch: F = globalThis.fetch } = {}) {
  const want = sceneEntryIds(scene).filter((id) => !asked.has(id) && !getEntry(id));
  for (const id of want) asked.add(id);
  if (!want.length || typeof F !== 'function') return [];
  const got = await fetchEntries(want, { fetch: F }).catch(() => []);
  // (one the browser's library made known meanwhile, maybe as edited here, kept)
  const fresh = got.filter((e) => !getEntry(e.id));
  registerEntries(fresh, { quiet: true });
  return fresh.map((e) => e.id);
}

export function entriesOf(desc) {
  const out = [];
  for (const id of sceneEntryIds(desc)) {
    const E = getEntry(id);
    if (!E) continue;
    const { thumb: _t, ...e } = E;
    out.push(e);
  }
  return out;
}

/**
 * The meshes of imported models (PLAN2 L: models/imported.js) for the world's drawing: read from
 * their files in the browser's model library (editor/modelStore.js) and stood as their entry says
 * (turned, scaled, the pivot at the origin: models/meshTools.js placedModel). Read once per entry
 * and transform; render/statue.js draws one over its voxels as a scanned object.
 */
import { getEntry } from '../models/modelLibrary.js';
import { placedModel } from '../models/meshTools.js';
import { modelStore } from '../editor/modelStore.js';

const cache = new Map();

/** An imported model's mesh (a group, as in its entry's frame), or a rejection without its files. */
export function loadImportedModel(id) {
  const S = modelStore();
  return (async () => {
    const e = getEntry(id) ?? (await S.get(id));
    if (!e) throw new Error(`model ${id} is not in the library`);
    const key = `${id}:${e.rev ?? 0}:${JSON.stringify(e.transform)}`;
    if (!cache.has(key))
      cache.set(
        key,
        S.model(id).then((root) => {
          if (!root) throw new Error(`the files of model ${id} are not in this browser`);
          return placedModel(root, e);
        }),
      );
    const p = cache.get(key);
    p.catch(() => cache.delete(key));
    return p;
  })();
}

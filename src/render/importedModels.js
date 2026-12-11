/**
 * The meshes of imported models (PLAN2 L: models/imported.js) for the world's drawing: read from
 * their files in the browser's model library (editor/modelStore.js) and stood as their entry says
 * (turned, scaled, the pivot at the origin: models/meshTools.js placedModel). Read once per entry
 * and transform; render/statue.js draws one over its voxels as a scanned object. A designed object's
 * regions are drawn with their looks (PLAN3 FZ, objects/looks.js: a look of its own, else its sim
 * material's kind in its colour), as the Objects module draws them.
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
          return withLooks(placedModel(root, e), e);
        }),
      );
    const p = cache.get(key);
    p.catch(() => cache.delete(key));
    return p;
  })();
}

/** A designed object's regions (its glb's materials, named as them) drawn with their looks. */
async function withLooks(g, e) {
  if (!['designed', 'scan', 'photo'].includes(e.source) || !e.parts?.length) return g;
  const { regionLook, lookMaterial } = await import('../objects/looks.js');
  const byName = new Map(e.parts.map((p) => [String(p.name).replace(/^object \/ /, ''), p]));
  const made = new Map();
  const swap = async (m) => {
    const p = m?.isMaterial ? byName.get(m.name) : null;
    if (!p) return m;
    if (!made.has(m)) {
      const L = await lookMaterial(regionLook(p), { color: p.color, map: m.map ?? null, tint: m.map ? `#${m.color.getHexString()}` : null, vertexColors: !!m.vertexColors, side: m.side });
      L.name = m.name;
      // (its other maps as its file has them: normal, roughness, metalness, occlusion, emissive)
      // (its tiling and offset, the material's extras: glTF's loader puts them in userData)
      const tex = m.userData?.tex;
      const tiled = (t, slot) => {
        if (!t || !tex) return t;
        const c = t.clone();
        c.wrapS = c.wrapT = 1000; // (THREE.RepeatWrapping)
        // (a slot's own tiling over the region's: PLAN3 GE)
        const own = tex.slots?.[slot];
        c.repeat.set(...(own?.repeat ?? tex.repeat ?? [1, 1]));
        c.offset.set(...(own?.offset ?? tex.offset ?? [0, 0]));
        c.needsUpdate = true;
        return c;
      };
      const slots = {};
      // (a region's material layers baked, PLAN3 GE: its maps as they are, in its uv, not tiled)
      const SLOT = { map: 'map', normalMap: 'normal', roughnessMap: 'rough', metalnessMap: 'metal', aoMap: 'ao', emissiveMap: 'emissive' };
      for (const k of Object.keys(SLOT)) if (m[k]) slots[k] = m.userData?.baked ? m[k] : tiled(m[k], SLOT[k]);
      const put = (q) => {
        Object.assign(q, slots);
        if (m.roughnessMap) q.roughness = m.roughness;
        if (m.metalnessMap) q.metalness = m.metalness;
        if (m.emissiveMap) q.emissive.copy(m.emissive);
        q.needsUpdate = true;
        return q;
      };
      put(L);
      // (render/statue.js clones it: the clone with its maps too)
      const own = L.clone.bind(L);
      L.clone = () => put(own());
      made.set(m, L);
    }
    return made.get(m);
  };
  const meshes = [];
  g.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) o.material = Array.isArray(o.material) ? await Promise.all(o.material.map(swap)) : await swap(o.material);
  return g;
}

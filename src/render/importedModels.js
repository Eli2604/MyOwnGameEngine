/**
 * The meshes of imported models (PLAN2 L: models/imported.js) for the world's drawing: read from
 * their files in the browser's model library (editor/modelStore.js) and stood as their entry says
 * (turned, scaled, the pivot at the origin: models/meshTools.js placedModel). Read once per entry
 * and transform; render/statue.js draws one over its voxels as a scanned object. A designed object's
 * regions are drawn with their looks (PLAN3 FZ, objects/looks.js: a look of its own, else its sim
 * material's kind in its colour), as the Objects module draws them.
 */
import { getEntry } from '../models/modelLibrary.js';
import { objectVariant } from '../objects/libraryIds.js';
import { placedModel } from '../models/meshTools.js';
import { modelStore } from '../editor/modelStore.js';
import { createAnimatedTexture, rectangle } from './animTextures.js';

const cache = new Map();
/** The objects whose figure has variants an old id may name (PLAN3 GY): their creature pick's kind (objects/creatures.js). */
const VARIANT_PICKS = { 'creatures/animals/dog-shepherd': 'dog', 'creatures/animals/cat': 'sp' };
/**
 * A creature in one look as an object's mesh: its figure built in its variant (its coat its fur's: render/dogs.js,
 * render/animals.js), standing, in the object's frame as objects/creatures.js creatureMesh makes it (centred on x
 * and z, its feet at 0, its head towards +z).
 */
async function variantModel(pick) {
  const THREE = await import('three');
  const [kind, k] = pick.split(':');
  let F;
  if (kind === 'dog') {
    const D = await import('./dogs.js');
    await D.dogFigureReady();
    F = D.buildDog(k, 1);
    D.poseDog(F, { anim: 'stand', speed: 0 }, 0, 1 / 60);
  } else {
    const A = await import('./animals.js');
    await A.animalFiguresReady([k]);
    F = A.buildAnimal(k, undefined, 1);
    A.poseAnimal(F, { species: k, anim: 'stand', speed: 0, p: [0, 0, 0], yaw: 0 }, 0, 1 / 60);
  }
  if (!F) throw new Error(`no figure for ${pick}`);
  F.root.updateMatrixWorld(true);
  const b = new THREE.Box3();
  F.root.traverse((o) => o.isMesh && o.visible && b.union(new THREE.Box3().setFromObject(o)));
  const g = new THREE.Group();
  g.name = pick;
  F.root.position.sub(new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2));
  g.add(F.root);
  return g;
}
// (an entry's animated textures, by entry and file: created once, played while the world runs)
const ANIMS = new Map();

/**
 * An imported model's mesh (a group, as in its entry's frame), or a rejection without its files.
 * level: 0 its full mesh, 1… an LOD level of objects/lod.js (its file from the entry).
 */
export function loadImportedModel(id, level = 0) {
  const S = modelStore();
  return (async () => {
    const e = getEntry(id) ?? (await S.get(id));
    if (!e) throw new Error(`model ${id} is not in the library`);
    // (one look of a shared figure: an old breed's or species' id, FEAT-200: built from the figure in its variant)
    const variant = objectVariant(id);
    if (variant && VARIANT_PICKS[e.id]) {
      const key = `${e.id}#${variant}:${e.rev ?? 0}:${JSON.stringify(e.transform)}`;
      if (!cache.has(key)) cache.set(key, variantModel(`${VARIANT_PICKS[e.id]}:${variant}`).then((root) => placedModel(root, e)));
      const p = cache.get(key);
      p.catch(() => cache.delete(key));
      return p;
    }
    const lv = level > 0 ? e.lod?.levels?.[level - 1] : null;
    if (level > 0 && !lv) return loadImportedModel(id, 0);
    const file = lv?.file ?? null;
    const key = `${id}:${e.rev ?? 0}:${JSON.stringify(e.transform)}:${level}:${file ?? ''}`;
    if (!cache.has(key))
      cache.set(
        key,
        (async () => {
          const root = await S.model(id, file);
          if (!root) throw new Error(`the files of model ${id} are not in this browser`);
          // (its animated textures' bytes, kept as files of the entry beside its .glb)
          const names = new Set((e.parts ?? []).map((p) => p?.anim?.file).filter(Boolean));
          let anims = null;
          if (names.size) {
            anims = new Map();
            for (const f of await S.files(id)) if (names.has(f.name)) anims.set(f.name, f.data);
          }
          return withLooks(placedModel(root, e), e, anims);
        })(),
      );
    const p = cache.get(key);
    p.catch(() => cache.delete(key));
    return p;
  })();
}

/** A designed object's regions (its glb's materials, named as them) drawn with their looks. */
async function withLooks(g, e, animFiles = null) {
  if (!['designed', 'scan', 'photo'].includes(e.source) || !e.parts?.length) return g;
  const { regionLook, lookMaterial } = await import('../objects/looks.js');
  const byName = new Map(e.parts.map((p) => [String(p.name).replace(/^object \/ /, ''), p]));
  const made = new Map();
  const swap = async (m) => {
    const p = m?.isMaterial ? byName.get(m.name) : null;
    if (!p) return m;
    if (!made.has(m)) {
      // (an animated texture: a movie or a GIF playing where its map is, self-lit; its tiling from its own tex)
      const data = p.anim?.file ? animFiles?.get(p.anim.file) : null;
      let animHandle = null;
      if (data) {
        const key = `${e.id}:${p.anim.file}:${p.anim.loop !== false}:${p.anim.speed ?? 1}`;
        animHandle = ANIMS.get(key) ?? null;
        if (!animHandle) {
          animHandle = createAnimatedTexture({ ...p.anim, data });
          if (animHandle) ANIMS.set(key, animHandle);
        }
      }
      const L = await lookMaterial(regionLook(p), { color: p.color, map: animHandle?.texture ?? m.map ?? null, tint: m.map ? `#${m.color.getHexString()}` : null, vertexColors: !!m.vertexColors, side: m.side });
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
      // (its animated map: shown in full whatever the light, tinted as its tex says)
      const applyAnim = (q) => {
        if (!animHandle) return q;
        const t = rectangle(animHandle.texture, p.tex?.repeat, p.tex?.offset);
        q.map = t;
        q.emissiveMap = t;
        if (q.emissive) q.emissive.set(p.tex?.tint ?? '#ffffff');
        if (q.color) q.color.set(0x000000);
        q.roughness = 1;
        q.metalness = 0;
        q.needsUpdate = true;
        return q;
      };
      applyAnim(L);
      // (render/statue.js clones it: the clone with its maps too)
      const own = L.clone.bind(L);
      L.clone = () => applyAnim(put(own()));
      made.set(m, L);
    }
    return made.get(m);
  };
  const meshes = [];
  g.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) o.material = Array.isArray(o.material) ? await Promise.all(o.material.map(swap)) : await swap(o.material);
  return g;
}

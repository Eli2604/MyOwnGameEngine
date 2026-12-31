/**
 * The meshes of imported models (PLAN2 L: library/models/imported.json) for the world's drawing: read from
 * their files in the browser's model library (objects/modelStore.js) and stood as their entry says
 * (turned, scaled, the pivot at the origin: models/meshTools.js placedModel). Read once per entry
 * and transform; render/statue.js draws one over its voxels as a scanned object. A designed object's
 * regions are drawn with their looks (PLAN3 FZ, objects/looks.js: a look of its own, else its sim
 * material's kind in its colour), as the Objects module draws them. An object with looks (entry.looks: the frigate's
 * flags) drawn in the one its id names ('<id>#<look>', else its default): its parts' maps its look's files.
 */
import { getEntry } from '../objects/modelLibrary.js';
import { objectVariant } from '../objects/libraryIds.js';
import { placedModel } from '../models/meshTools.js';
import { modelStore } from '../objects/modelStore.js';
import { createAnimatedTexture, rectangle } from './animTextures.js';
import { FIGURE_VARIANTS } from '../objects/objectLooks.js';

const cache = new Map();
/** A short stamp of a stored groom (its mesh's cache key). */
function groomStamp(g) {
  const s = JSON.stringify(g);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length;
}
/** A short stamp of a stored head face (its mesh's cache key). */
function headFaceStamp(h) {
  const s = JSON.stringify(h);
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return (x >>> 0).toString(36) + s.length;
}
/** The objects whose figure has variants an old id may name (PLAN3 GY): their creature pick's kind (objects/creatures.js). */
const VARIANT_PICKS = Object.fromEntries(Object.entries(FIGURE_VARIANTS).map(([id, F]) => [id, F.pick]));
/** An ape's size against a silverback's as the world draws it (render/apes.js), its library object made so. */
const APE_SIZE = (build) => (/^chimpanzee/.test(build) ? 0.92 : 1);
/**
 * A creature in one look as an object's mesh: its figure built in its variant (its coat its fur's: render/dogs.js,
 * render/animals.js; an ape's build sculpted from its figure's prims at the library object's grid, its skin's colours
 * by vertex: render/creatureSculpt.js), standing, in the object's frame as objects/creatures.js creatureMesh makes it (centred on x
 * and z, its feet at 0, its head towards +z).
 */
async function variantModel(pick) {
  const THREE = await import('three');
  const [kind, k] = pick.split(':');
  let F;
  if (kind === 'ape') {
    const { apeFiguresReady } = await import('./apeAnatomy.js');
    await apeFiguresReady([k]);
    const { sculptNow } = await import('./sculptClient.js');
    const M = sculptNow('ape', k, 1.6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(M.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(M.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(M.color, 3));
    g.setIndex(new THREE.BufferAttribute(M.index, 1));
    const root = new THREE.Group();
    const { bakeMaterial } = await import('../objects/library.js');
    root.add(new THREE.Mesh(g, bakeMaterial({ vertexColors: true, roughness: 0.9 })));
    root.scale.setScalar(APE_SIZE(k));
    F = { root };
  } else if (kind === 'dog') {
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
    // (a generated tree: built live from the vendored module so its wind can move it, FEAT-214)
    if (e.design?.tree) {
      const key = `${id}:${e.rev ?? 0}:tree:${JSON.stringify(e.transform ?? {})}`;
      if (!cache.has(key))
        cache.set(
          key,
          (async () => {
            const { generateTreeGroup, registerTreeWind } = await import('../objects/treeGen.js');
            const tree = await generateTreeGroup(e.design.tree);
            registerTreeWind(tree);
            return placedModel(tree, e);
          })(),
        );
      const p = cache.get(key);
      p.catch(() => cache.delete(key));
      return p;
    }
    // (one look of a shared figure: an old breed's or species' id, FEAT-200: built from the figure in its variant)
    const variant = objectVariant(id);
    if (variant && VARIANT_PICKS[e.id]) {
      const key = `${e.id}#${variant}:${e.rev ?? 0}:${JSON.stringify(e.transform)}`;
      if (!cache.has(key)) cache.set(key, variantModel(`${VARIANT_PICKS[e.id]}:${variant}`).then((root) => placedModel(root, e)));
      const p = cache.get(key);
      p.catch(() => cache.delete(key));
      return p;
    }
    // (one of its looks, '<id>#<look>': its files the object's, its parts' maps the look's)
    const look = e.looks?.variants?.[variant] ? variant : null;
    const fid = look ? e.id : id;
    const lv = level > 0 ? e.lod?.levels?.[level - 1] : null;
    if (level > 0 && !lv) return loadImportedModel(id, 0);
    const file = lv?.file ?? null;
    const key = `${id}:${e.rev ?? 0}:${JSON.stringify(e.transform)}:${level}:${file ?? ''}:${e.groom ? groomStamp(e.groom) : ''}:${e.headFace ? headFaceStamp(e.headFace) : ''}`;
    if (!cache.has(key))
      cache.set(
        key,
        (async () => {
          const root = await S.model(fid, file);
          if (!root) throw new Error(`the files of model ${id} are not in this browser`);
          // (its hair piece as a groom, brushed in Objects: objects/hairGroom.js, operator/objectGroom.js, FEAT-212)
          if (e.groom && !file) {
            try {
              const [{ loadDesign }, { piecesOf }, HG, OG] = await Promise.all([import('../objects/library.js'), import('../objects/pieces.js'), import('../objects/hairGroom.js'), import('../operator/objectGroom.js')]);
              const D = await loadDesign(S, e.id);
              const pieces = piecesOf(e, D.mesh);
              // (and the hair painted on any piece, FEAT-422: objectHairOf)
              const H = HG.objectHairOf(e, pieces, D.mesh, e.groom);
              if (H) {
                const grp = OG.buildObjectGroom(D.mesh, H.G, H.hf);
                if (grp) root.add(grp);
              }
            } catch (err) {
              console.warn('object groom', id, err);
            }
          }
          // (its head piece as a face that speaks, FEAT-213: objects/headFace.js, operator/objectHead.js)
          if (e.headFace && !file) {
            try {
              const [{ loadDesign }, { piecesOf }, HF, OH] = await Promise.all([import('../objects/library.js'), import('../objects/pieces.js'), import('../objects/headFace.js'), import('../operator/objectHead.js')]);
              const D = await loadDesign(S, e.id);
              const pieces = piecesOf(e, D.mesh);
              if (HF.headPiecesOf(e, pieces).size) {
                const H = HF.resolveObjectHead(e, pieces, D.mesh, e.headFace);
                OH.attachHeadPlayback(root, H, { loop: true, jaw: HF.jawVertices(e, pieces, D.mesh) });
              }
            } catch (err) {
              console.warn('object head', id, err);
            }
          }
          // (its animated textures' bytes, kept as files of the entry beside its .glb)
          const names = new Set((e.parts ?? []).map((p) => p?.anim?.file).filter(Boolean));
          let anims = null;
          if (names.size) {
            anims = new Map();
            for (const f of await S.files(fid)) if (names.has(f.name)) anims.set(f.name, f.data);
          }
          const g = await withLooks(placedModel(root, e), e, anims);
          // (a lighter rung with the full mesh's detail baked into it, FEAT-464: its maps over its look by its place in the ladder)
          if (file && lv?.bake) {
            try {
              const { applyRungBake } = await import('./lodDetail.js');
              let all = null;
              await applyRungBake(g, e, level, async (n) => (all ??= await S.files(fid)).find((f) => f.name === n)?.data ?? null);
            } catch (err) {
              console.warn('lod bake', id, err);
            }
          }
          // (its edge decals, FEAT-366: the parts' edge-decal layers' strips, drawn near only; the full mesh's, not a level's)
          if (!file && e.parts?.some((p) => p?.layers?.some((l) => l?.kind === 'edgeDecal'))) {
            try {
              const { addModelEdgeDecals } = await import('./edgeDecals.js');
              addModelEdgeDecals(g, e);
            } catch (err) {
              console.warn('edge decals', id, err);
            }
          }
          // (its default look too: its parts untinted by their colours under the map, a level without uv in the look's colour)
          return e.looks?.variants ? inLook(g, e.looks.variants[look ?? e.looks.default] ?? {}, await S.files(fid)) : g;
        })(),
      );
    const p = cache.get(key);
    p.catch(() => cache.delete(key));
    return p;
  })();
}

/**
 * An object drawn in one of its looks: each part its look names its map from the look's file (where its mesh has uv; else
 * the look's colour); a part with a colour and no map in it (a container's line colour, FEAT-243) that colour.
 */
async function inLook(g, L, files) {
  const THREE = await import('three');
  const tex = new Map();
  for (const [part, file] of Object.entries(L.maps ?? {})) {
    const f = files.find((q) => q.name === file);
    if (!f || typeof createImageBitmap !== 'function') continue;
    const T = new THREE.Texture(await createImageBitmap(new Blob([f.data], { type: 'image/png' })));
    // (as glTF's maps: rows from the top, sRGB)
    T.flipY = false;
    T.colorSpace = THREE.SRGBColorSpace;
    T.needsUpdate = true;
    tex.set(part, T);
  }
  g.traverse((o) => {
    if (!o.isMesh) return;
    const uv = !!o.geometry?.getAttribute('uv');
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      const part = m?.name;
      if (!part || !(part in (L.maps ?? {}) || part in (L.colors ?? {}))) continue;
      const T = uv ? tex.get(part) : null;
      m.map = T ?? null;
      m.color?.set(T ? '#ffffff' : L.colors?.[part] ?? '#ffffff');
      m.needsUpdate = true;
    }
  });
  return g;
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

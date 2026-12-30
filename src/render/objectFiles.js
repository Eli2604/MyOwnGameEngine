import * as THREE from 'three';
import { fileModel, fileModelNow, objectFileBytes } from './fileModels.js';
import { mat, matUnique, MATERIAL_KINDS } from './materials.js';
import { lod as lodManager } from './lod.js';
import { material as pbrMaterial } from './pbr.js';
import { makeRegion, partGens, plainPartName } from '../objects/procedural.js';

/**
 * The library's objects drawn from their files (FEAT-200, PLAN3 GX): the world draws a vehicle (and whatever else
 * moves over to it) from its 📦 object, public/library/objects/<id>/ — entry.json, object.glb and its levels
 * (lod1.glb …, FEAT-199) — and moves it by its rig file (rig/rigFiles.js), not from a builder in code. What the
 * user edits in the Objects module and saves to the project is what the world draws.
 *
 *   await loadObjectFiles(['vehicles/air/jet-detailed'])   its files read once by render/fileModels.js fileModel (the
 *                                                     shared reader: node or a page, a page's newer 📦 copy) and
 *                                                     made ready to draw: its regions' geometry (each
 *                                                     region its own points and index), their looks, its
 *                                                     pieces; shared by every copy drawn
 *   wantObjectFile(id)                                the same, not waited for (→ the promise); objectFileReady(id)
 *   const M = objectModel(id, o)                      a copy to draw (its file read already, else null; node reads
 *                                                     it at once: render/fileModels.js fileModelNow):
 *     M.group                                         the object, in its file's frame
 *     M.pieces.get('Wing L')                          a piece's group (a mesh a region of it, a level each)
 *     M.nodes.get('canopy')                           a pivot's group (rig.pivots of its entry, or joints given in
 *                                                     o.joints: { id: { pivot: [x, y, z], pieces: [names] } }):
 *                                                     turn it about its pivot; its pieces move with it
 *     M.materials                                     the materials it draws with (o.unique: its own, to darken
 *                                                     or recolour; else the library's shared ones, render/materials.js)
 *     M.setLevel(lv) / M.lodAt(x, y, z)               its level of detail: by its entry's thresholds (render/lod.js)
 *     M.dispose()                                     its own materials freed (the geometry is the file's, shared)
 *   o: { unique, apart: [piece names whose materials are their own (darkened alone)], tint: { kind, from, to }
 *        (the regions of a look kind recoloured: their colour × to / from), joints, shadows (default true) }
 *
 * A region's look is the one its builder drew it with (objects/bakedObjects.js keeps a render/materials.js kind and
 * its options in the file: glTF material extras.look), so a file drawn here looks as the code did; a region without
 * one shows its sim material's kind in its colour.
 */

const FILES = new Map(); // id → { entry, levels: [{ regions: [{ name, look, sim, color, colored, geometry }] }], box, radius, pieceOf }
const LOADING = new Map();

const noDispose = function () {};

/**
 * A level as render/fileModels.js reads it ({ pos, nrm, col, regions }) made into its regions' geometries: each region
 * its own points, only those its triangles use (a copy of a piece, deformed in a crash, a merge of a place's meshes,
 * its bounds, all see that region's alone), a 16-bit index where it fits.
 */
export function regionGeometries(mesh) {
  const regions = [];
  for (const R of mesh.regions) {
    const idx0 = R.index;
    const map = new Map();
    const idx = new Uint32Array(idx0.length);
    for (let i = 0; i < idx0.length; i++) {
      let k = map.get(idx0[i]);
      if (k === undefined) map.set(idx0[i], (k = map.size));
      idx[i] = k;
    }
    const used = [...map.keys()];
    const pick = (src, size) => {
      const out = new Float32Array(used.length * size);
      for (let j = 0; j < used.length; j++) for (let c = 0; c < size; c++) out[j * size + c] = src[used[j] * size + c];
      return out;
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pick(mesh.pos, 3), 3));
    if (mesh.nrm) g.setAttribute('normal', new THREE.BufferAttribute(pick(mesh.nrm, 3), 3));
    if (mesh.col) g.setAttribute('color', new THREE.BufferAttribute(pick(mesh.col, 3), 3));
    if (mesh.uv) g.setAttribute('uv', new THREE.BufferAttribute(pick(mesh.uv, 2), 2));
    // (a lighter rung's own atlas: its baked maps' uv, FEAT-464)
    if (mesh.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(pick(mesh.uv1, 2), 2));
    g.setIndex(new THREE.BufferAttribute(used.length < 65536 ? Uint16Array.from(idx) : idx, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    // (the file's, shared by every copy drawn and kept while the page is open: a copy's dispose leaves it)
    g.dispose = noDispose;
    regions.push({ name: R.name, look: R.look ?? null, sim: R.material ?? null, color: R.color ?? '#999999', colored: !!mesh.col, image: R.image ?? null, geometry: g });
  }
  return regions;
}

/** An object's files read (entry, main file, its levels): → its record. */
async function load(id) {
  const F = record(id, await fileModel(id));
  // (its lighter rungs' baked maps read before it is drawn, FEAT-464: render/lodDetail.js; none here, the rungs as before)
  if (F.entry.lod?.levels?.some((l) => l?.bake) && typeof createImageBitmap === 'function')
    try {
      const D = await import('./lodDetail.js');
      F.bakes = [];
      for (let lv = 1; lv < F.levels.length; lv++) {
        const B = D.rungBake(F.entry, lv);
        const T = B ? await D.bakeTextures((n) => objectFileBytes(id, n), B).catch(() => null) : null;
        if (T) F.bakes[lv] = { U: D.bakeUniforms(F.entry, lv, T), withLodBake: D.withLodBake };
      }
    } catch (e) {
      console.warn('lod bake', id, e);
    }
  return F;
}
/** Its record made from its model as render/fileModels.js reads it. */
function record(id, model) {
  const entry = model.entry;
  const levels = model.levels.map((m) => ({ regions: regionGeometries(m) }));
  const box = new THREE.Box3();
  for (const r of levels[0].regions) box.union(r.geometry.boundingBox);
  const F = { id, entry, levels, box, radius: box.getSize(new THREE.Vector3()).length() / 2, pieceOf: pieceMap(entry, levels[0].regions), gens: partGens(entry) };
  FILES.set(id, F);
  return F;
}

/** Each region's piece (by name): the entry's pieces list region indices of its parts (named 'object / <region>'). */
function pieceMap(entry, regions) {
  const byRegion = new Map();
  const parts = entry.parts ?? [];
  (entry.pieces ?? []).forEach((p) => (p.regions ?? []).forEach((k) => byRegion.set(String(parts[k]?.name ?? '').replace(/^object \/ /, ''), p.name)));
  const out = new Map();
  for (const r of regions) out.set(r.name, byRegion.get(r.name) ?? byRegion.get(r.name.replace(/ \d+$/, '')) ?? 'Body');
  return out;
}

/** Its files read, once (shared requests). → its record. */
export function wantObjectFile(id) {
  if (FILES.has(id)) return Promise.resolve(FILES.get(id));
  if (!LOADING.has(id))
    LOADING.set(
      id,
      load(id).catch((e) => {
        LOADING.delete(id);
        throw e;
      }),
    );
  return LOADING.get(id);
}
/** Several objects' files read. */
export const loadObjectFiles = (ids) => Promise.all([...new Set(ids)].map(wantObjectFile));

/** The objects the world's renderers draw from their files (each module says so as it is loaded): read before a scene opens (main.js). */
const WORLD = new Set();
export const drawsFrom = (...ids) => ids.forEach((id) => WORLD.add(id));
export const worldObjectFiles = () => [...WORLD];
export const objectFileReady = (id) => FILES.has(id);
/** Its record (read already), or null. */
export const objectFile = (id) => FILES.get(id) ?? null;

/** A region's material: its look's (render/materials.js kind and options), else its sim material's kind in its colour. */
const SIM_KIND = { wood: 'wood', oak: 'woodDark', pine: 'woodPale', plastic: 'plastic', rubber: 'rubber', foam: 'plasticMatte', fabric: 'fabric', cotton: 'fabric', polyester: 'fabric', paper: 'paper', wax: 'organic', steel: 'steel', aluminium: 'aluminium', copper: 'copper', brass: 'brass', glass: 'glass', ceramic: 'ceramic', stone: 'stone', sandstone: 'stone', concrete: 'concrete', brick: 'brick', plaster: 'plaster', skin: 'organic' };
const PBRS = new Map(); // look → its render/pbr.js material (shared, as render/railKit.js railMat shares its palette's)
function regionMaterial(r, o) {
  const L = r.look;
  // (a look of the textured library, render/pbr.js: its layer and options)
  if (L?.pbr) {
    const k = JSON.stringify(L);
    const make = () => {
      const m = pbrMaterial(L.pbr, { ...L.draw });
      m.name = L.name;
      return m;
    };
    // (drawn by another renderer, an editor stage: its own copies of the baked layers, o.pbrContext: render/pbr.js)
    if (o.pbrContext) {
      const m = pbrMaterial(L.pbr, { ...L.draw, context: o.pbrContext });
      m.name = L.name;
      return m;
    }
    if (o.unique) return make();
    if (!PBRS.has(k)) PBRS.set(k, make());
    return PBRS.get(k);
  }
  const kind = L?.kind && MATERIAL_KINDS[L.kind] ? L.kind : SIM_KIND[r.sim] ?? 'paint';
  const opts = L?.draw ? { ...L.draw } : { color: r.color };
  if (L && !L.draw && L.color) opts.color = L.color;
  // (its vertex colours, where it has no look of its own: a look's colour is the look's, the glb's colours a bake's stand-in)
  if (r.colored && !L?.draw) (opts.vertexColors = true), (opts.color = '#ffffff');
  const T = o.tint;
  if (T && kind === T.kind && opts.color) {
    const c = new THREE.Color(opts.color);
    const f = new THREE.Color(T.from), t = new THREE.Color(T.to);
    c.r *= t.r / Math.max(1e-4, f.r);
    c.g *= t.g / Math.max(1e-4, f.g);
    c.b *= t.b / Math.max(1e-4, f.b);
    opts.color = '#' + c.getHexString();
  }
  if (opts.side != null) opts.side = +opts.side;
  // (its own map, and its bump from it: the image the file keeps for it, objects/bakedObjects.js bakedTextures)
  if (opts.map === 'own' || opts.bumpMap === 'own' || opts.emissiveMap === 'own') {
    const t = r.image ? imageTexture(r.image) : null;
    for (const key of ['map', 'bumpMap', 'emissiveMap']) if (opts[key] === 'own') t ? (opts[key] = t) : delete opts[key];
  }
  return o.unique ? matUnique(kind, opts) : mat(kind, opts);
}

/** Whether a piece is recoloured by o.tint (its pieces: only those; else every one). */
const tinted = (o, piece) => !!o.tint && (!o.tint.pieces || o.tint.pieces.includes(piece));

const IMAGE_IDS = new WeakMap();
const imageKey = (im) => {
  if (!im) return null;
  if (!IMAGE_IDS.has(im)) IMAGE_IDS.set(im, ++imageCount);
  return IMAGE_IDS.get(im);
};
let imageCount = 0;
const TEXTURES = new WeakMap();
/** A region's own map (its PNG's bytes) as a texture, once per image: decoded in a page (not in node: no pixels there). */
function imageTexture(im) {
  if (TEXTURES.has(im)) return TEXTURES.get(im);
  const t = new THREE.Texture();
  t.name = im.name;
  // (as glTF keeps it: its uv's v down the image, not turned over)
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (typeof createImageBitmap === 'function')
    createImageBitmap(new Blob([im.data], { type: im.mime }), { imageOrientation: 'none' })
      .then((bm) => {
        t.image = bm;
        t.needsUpdate = true;
      })
      .catch((e) => console.warn('object texture', im.name, e?.message ?? e));
  TEXTURES.set(im, t);
  return t;
}

/**
 * A copy of the object to draw (see the top). null: its files are not read yet (wantObjectFile(id) first).
 */
export function objectModel(id, o = {}) {
  let F = FILES.get(id);
  if (!F) {
    // (node: read at once, the tests drawing a figure's kit; a page reads it first: drawsFrom, wantObjectFile)
    const now = fileModelNow(id);
    if (!now) return null;
    F = record(id, now);
  }
  const group = new THREE.Group();
  group.name = `object:${id}`;
  const shadows = o.shadows ?? true;
  // the pivots: the entry's (rig.pivots: at, parts) and those given (joints: the rig file's, { pivot, pieces })
  const pivots = [];
  for (const P of F.entry.rig?.pivots ?? []) pivots.push({ name: P.name, at: P.at, pieces: P.parts ?? [], parent: P.parent && P.parent !== 'body' ? P.parent : null });
  for (const [name, J] of Object.entries(o.joints ?? {})) {
    const i = pivots.findIndex((p) => p.name === name);
    const P = { name, at: J.pivot ?? [0, 0, 0], pieces: J.pieces ?? pivots[i]?.pieces ?? [], parent: J.parent ?? null };
    if (i >= 0) pivots[i] = P;
    else pivots.push(P);
  }
  const nodes = new Map();
  const nodeOf = new Map(); // piece → its pivot
  const make = (P) => {
    if (nodes.has(P.name)) return nodes.get(P.name);
    const n = new THREE.Group();
    n.name = P.name;
    const up = P.parent ? pivots.find((q) => q.name === P.parent) : null;
    const parent = up ? make(up) : group;
    const base = up ? up.at : [0, 0, 0];
    n.position.set(P.at[0] - base[0], P.at[1] - base[1], P.at[2] - base[2]);
    n.userData.at = P.at;
    parent.add(n);
    nodes.set(P.name, n);
    for (const p of P.pieces) nodeOf.set(p, P);
    return n;
  };
  pivots.forEach(make);
  const pieces = new Map();
  const pieceGroup = (name) => {
    if (pieces.has(name)) return pieces.get(name);
    const g = new THREE.Group();
    g.name = name;
    g.userData.levels = [];
    const P = nodeOf.get(name);
    if (P) {
      g.position.set(-P.at[0], -P.at[1], -P.at[2]);
      nodes.get(P.name).add(g);
    } else group.add(g);
    pieces.set(name, g);
    return g;
  };
  for (const p of F.entry.pieces ?? []) pieceGroup(p.name);
  let whole0 = null;
  const wholeGroup = () => {
    if (whole0) return whole0;
    whole0 = new THREE.Group();
    whole0.name = '(whole)';
    whole0.userData.levels = [];
    group.add(whole0);
    pieces.set('(whole)', whole0);
    return whole0;
  };
  const materials = new Map(); // region look key → material (one per look: shared by its levels)
  const apart = new Set(o.apart ?? []);
  const matOf = (r, piece) => {
    const k = JSON.stringify([r.look, r.sim, r.color, r.colored, apart.has(piece) ? piece : null, imageKey(r.image), tinted(o, piece)]);
    if (!materials.has(k)) materials.set(k, regionMaterial(r, tinted(o, piece) ? o : { ...o, tint: null }));
    return materials.get(k);
  };
  let level = -1;
  const built = [];
  // (level|material → its rung's material with the baked maps, FEAT-464: shared by the copies drawn in the library's materials)
  const baked = o.unique ? new Map() : (F.bakedMats ??= new Map());
  const build = (lv) => {
    if (built[lv]) return;
    built[lv] = true;
    // (a level whose materials were merged, FEAT-199 `materials`: its regions are no longer its pieces'; drawn whole)
    const whole = lv > 0 && (F.entry.lod?.levels?.[lv - 1]?.materials ?? 0) > 0;
    for (const r of F.levels[lv].regions) {
      const g = whole ? wholeGroup() : pieceGroup(F.pieceOf.get(r.name) ?? 'Body');
      // (a procedural region: its generator makes it, from the entry's parameters and the placement's,
      // instead of the file's stored mesh: objects/procedural.js)
      const gen = !whole ? F.gens.get(plainPartName(r.name)) : null;
      if (gen) {
        const made = makeRegion(gen, { params: o.params ?? {}, region: r, entry: F.entry, unique: !!o.unique });
        if (made) {
          made.name = r.name;
          g.add(made);
          continue;
        }
      }
      let mat = matOf(F.levels[0].regions.find((q) => q.name === r.name) ?? r, g.name);
      // (a lighter rung with the full mesh's detail baked into it, FEAT-464: its look's material with the maps over it)
      const bk = F.bakes?.[lv];
      if (bk && r.geometry.getAttribute('uv1') && mat?.isMeshStandardMaterial) {
        const k = `${lv}|${mat.uuid}`;
        if (!baked.has(k)) baked.set(k, bk.withLodBake(mat.clone(), bk.U));
        mat = baked.get(k);
      }
      const m = new THREE.Mesh(r.geometry, mat);
      m.name = r.name;
      m.castShadow = shadows;
      m.receiveShadow = shadows;
      (g.userData.levels[lv] ??= []).push(m);
      g.add(m);
    }
  };
  const setLevel = (lv) => {
    lv = Math.max(0, Math.min(F.levels.length - 1, lv | 0));
    if (lv === level) return level;
    build(lv);
    level = lv;
    for (const g of pieces.values()) g.userData.levels.forEach((list, k) => list?.forEach((m) => (m.visible = k === lv)));
    return lv;
  };
  setLevel(o.level ?? 0);
  const state = {};
  const thresholds = F.entry.lod?.thresholds ?? [];
  const M = {
    id,
    entry: F.entry,
    group,
    pieces,
    nodes,
    radius: F.radius,
    get level() {
      return level;
    },
    setLevel,
    /** Its level for where it is (world-local, as the view's level of detail measures). */
    lodAt(x, y, z) {
      if (!thresholds.length) return level;
      return setLevel(lodManager.level(state, x, y, z, F.radius, thresholds));
    },
    /** Every mesh of a piece (each level's). */
    meshesOf(name) {
      const out = [];
      pieces.get(name)?.traverse((m) => m.isMesh && out.push(m));
      return out;
    },
    dispose() {
      if (o.unique) for (const m of materials.values()) m.dispose();
      if (o.unique) for (const m of baked.values()) m.dispose();
    },
  };
  // (the materials made as its levels are built)
  Object.defineProperty(M, 'materials', { get: () => [...new Set(materials.values())] });
  return M;
}

/**
 * Some of an object's pieces as one thing of their own (what came off a vehicle: world.carParts), centred on their
 * middle: the file's geometries and looks (shared, never disposed by it). o: objectModel's (tint), scale [x, y, z]
 * (a car sized by its rig). null: its files not read yet, or none of those pieces.
 */
export function pieceDebris(id, names, o = {}) {
  const M = objectModel(id, { tint: o.tint ?? null });
  if (!M) return null;
  const meshes = names.flatMap((n) => M.meshesOf(n));
  if (!meshes.length) return null;
  const box = new THREE.Box3();
  for (const m of meshes) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox);
  }
  const c = box.getCenter(new THREE.Vector3());
  const g = new THREE.Group();
  g.name = `debris:${id}`;
  const inner = new THREE.Group();
  if (o.scale) inner.scale.set(...o.scale);
  g.add(inner);
  for (const m of meshes) {
    const k = new THREE.Mesh(m.geometry, m.material);
    k.position.set(-c.x, -c.y, -c.z);
    k.castShadow = k.receiveShadow = true;
    inner.add(k);
  }
  return g;
}

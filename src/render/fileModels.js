/**
 * The library's objects drawn from their files (FEAT-200, PLAN3 GZ): an object of the 📦 Objects library
 * (public/library/objects/<id>/: entry.json, object.glb and its levels lod1.glb, …) read as it is, not
 * built in code. Its .glb (objects/glb.js writeGlb: one mesh, a primitive per region, its points shared)
 * is read here without three.js' loader, so node (the tests, the scripts) reads it as the browser does.
 *
 *   fileModel(id)                    → Promise of the object: { id, entry, levels: [mesh, …], thresholds }
 *                                      (a mesh: { pos, nrm, col, uv, regions: [{ name, color, material, index, look,
 *                                      image }] }; look: the render/materials.js kind and options it was made in, or
 *                                      null; uv as the file keeps it (glTF's: v down the image); image the region's
 *                                      own map, { data, mime, name } (its PNG's bytes), or null);
 *                                      fetched once, shared by every drawing of it (a page's own 📦 copy when
 *                                      it was edited there after the project's was saved)
 *   fileModelNow(id)                 → the same at once where the files can be read so (node: the project's public/;
 *                                      the tests), else null (a page: fileModel)
 *   pieceGeometry(model, pieces, o)  → one BufferGeometry of its pieces (by name, from the entry's pieces;
 *                                      null: all of it), in its regions' colours per vertex (one draw call
 *                                      for an instanced machine), moved by o.at (the piece's rest put at
 *                                      its joint's origin), o.level its level of detail, o.only / o.except
 *                                      region names (a beacon lit apart)
 *   cachedPieceGeometry(model, …)    the same, made once and shared by every drawing (not disposed)
 *   levelFor(model, metres)          → the level to draw at that distance (its entry's thresholds, FEAT-199)
 *
 * The file is the source: the user edits the object in the Objects module and the world draws the edit.
 */
import * as THREE from 'three';
import { readGlb } from '../objects/glb.js';
import { resolveObjectId, objectPath } from '../objects/libraryIds.js';

export const LIBRARY_PATH = 'library/objects/';

const enc = encodeURIComponent;
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';

/** A file of an object's folder (its id its path: vehicles/road/suv), its bytes (or its text). Node reads public/ from the disk. */
async function readBytes(id, name) {
  if (isNode) {
    const fs = await import('node:fs/promises');
    const url = new URL(`../../public/${LIBRARY_PATH}${objectPath(id)}/${enc(name)}`, import.meta.url);
    return new Uint8Array(await fs.readFile(url));
  }
  const r = await fetch(`${LIBRARY_PATH}${objectPath(id)}/${enc(name)}`);
  if (!r.ok) throw new Error(`${id}/${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/* ---- what a page's file reads are doing (the scene's files status names them: main.js filesPending) ---- */
const STAGES = new Map(); // 'id/name' (a model: 'id') → { stage, at }
const stage = (key, s) => STAGES.set(key, { stage: s, at: STAGES.get(key)?.at ?? Date.now() });
/** The file reads out now: [{ file: 'id/name' | 'id', stage: 'store' | 'entry' | 'fetch' | 'levels', s: seconds out }]. */
export function filesPending(now = Date.now()) {
  return [...STAGES].map(([file, { stage: st, at }]) => ({ file, stage: st, s: Math.round((now - at) / 100) / 10 }));
}

/**
 * How long a page waits on its 📦 copy (IndexedDB) before it reads the project's file: the copy is only asked whether the
 * user edited the object here; a store that does not answer (busy, stalled) must not hold a scene's files for ever.
 */
export const STORE_WAIT_MS = 3000;
const TIMED_OUT = Symbol('timed out');
function bounded(p, ms) {
  let t;
  return Promise.race([p, new Promise((ok) => (t = setTimeout(() => ok(TIMED_OUT), ms)))]).finally(() => clearTimeout(t));
}
const warned = new Set();
const storeSlow = (key, ms) => {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`${key}: this browser's 📦 library did not answer in ${ms} ms: the project's file read`);
};
const parseJson = (b) => JSON.parse(new TextDecoder().decode(b));

/**
 * The page's 📦 copy of an object's file when it is newer than the project's (its entry's rev or savedAt), else null.
 * S: the store (editor/modelStore.js: get(id), files(id)); entry: () → Promise of the project's entry.
 */
export async function storeCopyBytes(S, id, name, entry) {
  const mine = await S.get(id);
  if (!mine?.files?.some((f) => f.name === name)) return null;
  const prj = await entry().catch(() => null);
  if (prj && !((mine.rev ?? 0) > (prj.rev ?? 0) || (mine.savedAt ?? '') > (prj.savedAt ?? ''))) return null;
  const f = (await S.files(id)).find((q) => q.name === name);
  return f?.data ?? null;
}

/**
 * A file of an object's folder, its bytes: the page's 📦 copy when the user edited the object there after the
 * project's was saved (as fileModel), else the project's. (A creature's figure.glb: objects/figureFile.js.)
 * o: { store (a page's library; node: none asked unless given), wait (ms the store is waited on: STORE_WAIT_MS) }.
 */
export async function fileBytes(id, name, { store = null, wait = STORE_WAIT_MS } = {}) {
  const key = `${id}/${name}`;
  try {
    if (!isNode || store)
      try {
        stage(key, 'store');
        const S = store ?? (await import('../editor/modelStore.js')).modelStore();
        const mine = await bounded(storeCopyBytes(S, id, name, () => readBytes(id, 'entry.json').then(parseJson)), wait);
        if (mine === TIMED_OUT) storeSlow(key, wait);
        else if (mine) return mine;
      } catch {
        // (no library in this page: the project's)
      }
    stage(key, 'fetch');
    return await readBytes(id, name);
  } finally {
    STAGES.delete(key);
  }
}

const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/**
 * A .glb written by objects/glb.js read as plain arrays: { pos, nrm, col (or null), uv (or null), regions: [{ name,
 * color (hex), material (its sim material), look, image (its own map's bytes, or null), index }] }. null: not such a file.
 */
export function readGlbMesh(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) return null;
  const { json: J, bin } = G;
  const acc = (i) => {
    const a = J.accessors?.[i];
    if (!a) return null;
    const v = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    const n = a.count * SIZE[a.type];
    const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    // (copied out: the file's bytes are not kept, and a view needs its type's alignment)
    return new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  };
  const prims = J.meshes?.[0]?.primitives ?? [];
  if (!prims.length) return null;
  const A = prims[0].attributes;
  const pos = acc(A.POSITION), nrm = A.NORMAL != null ? acc(A.NORMAL) : null, col = A.COLOR_0 != null ? acc(A.COLOR_0) : null;
  const uv = A.TEXCOORD_0 != null ? acc(A.TEXCOORD_0) : null;
  // (a region's own map: its image's bytes, one record per image, shared by the regions that use it)
  const images = new Map();
  const imageOf = (ti) => {
    const im = J.images?.[J.textures?.[ti]?.source];
    if (im?.bufferView == null) return null;
    if (!images.has(im)) {
      const v = J.bufferViews[im.bufferView], off = bin.byteOffset + (v.byteOffset ?? 0);
      images.set(im, { data: new Uint8Array(bin.buffer.slice(off, off + v.byteLength)), mime: im.mimeType ?? 'image/png', name: im.name ?? 'texture' });
    }
    return images.get(im);
  };
  const regions = prims.map((p) => {
    const M = J.materials?.[p.material] ?? {};
    const f = M.pbrMetallicRoughness?.baseColorFactor;
    const color = M.extras?.color ?? (f ? `#${new THREE.Color().setRGB(f[0], f[1], f[2], THREE.LinearSRGBColorSpace).getHexString()}` : '#999999');
    const ix = acc(p.indices);
    const ti = M.extras?.regionMap ? M.pbrMetallicRoughness?.baseColorTexture?.index : null;
    return { name: M.name ?? `region ${p.material}`, color, material: M.extras?.simMaterial ?? null, look: M.extras?.look ?? null, image: uv && ti != null ? imageOf(ti) : null, index: ix instanceof Uint32Array ? ix : Uint32Array.from(ix ?? []) };
  });
  return { pos, nrm, col, uv, regions };
}

const MODELS = new Map();

/** An object of the library read at once from the project's files (node only: the tests draw a figure's kit at once), else null. */
export function fileModelNow(id0) {
  if (!isNode) return null;
  const id = resolveObjectId(id0);
  try {
    const fs = process.getBuiltinModule('node:fs');
    const read = (n) => new Uint8Array(fs.readFileSync(new URL(`../../public/${LIBRARY_PATH}${objectPath(id)}/${enc(n)}`, import.meta.url)));
    const entry = JSON.parse(new TextDecoder().decode(read('entry.json')));
    const names = [entry.main ?? 'object.glb', ...(entry.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];
    const levels = names.map((n) => readGlbMesh(read(n)));
    if (!levels[0]) return null;
    return { id, entry, levels: levels.filter(Boolean), thresholds: entry.lod?.thresholds ?? [] };
  } catch {
    return null;
  }
}

/** An object of the library read from its files (its entry, its mesh and its levels), once. An old id: the one it names now. */
export function fileModel(id0) {
  const id = resolveObjectId(id0);
  if (!MODELS.has(id)) {
    const p = (async () => {
      stage(id, 'entry');
      let entry = parseJson(await readBytes(id, 'entry.json'));
      let read = (n) => readBytes(id, n);
      // (edited in this page's 📦 Objects after the project's was saved: that one, as the user left it; as
      // the kraken's look reads it so too: render/kraken.js. A store that does not answer: the project's, STORE_WAIT_MS)
      if (!isNode)
        try {
          stage(id, 'store');
          const S = (await import('../editor/modelStore.js')).modelStore();
          const mine = await bounded(
            (async () => {
              const m = await S.get(id);
              if (!(m && ((m.rev ?? 0) > (entry.rev ?? 0) || (m.savedAt ?? '') > (entry.savedAt ?? '')))) return null;
              const all = await S.files(id);
              return all.some((f) => f.name === (m.main ?? 'object.glb')) ? { m, all } : null;
            })(),
            STORE_WAIT_MS,
          );
          if (mine === TIMED_OUT) storeSlow(id, STORE_WAIT_MS);
          else if (mine) {
            entry = mine.m;
            read = async (n) => mine.all.find((f) => f.name === n)?.data ?? readBytes(id, n);
          }
        } catch {
          // (no library in this page: the project's)
        }
      stage(id, 'levels');
      const names = [entry.main ?? 'object.glb', ...(entry.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];
      const levels = await Promise.all(names.map(async (n) => readGlbMesh(await read(n))));
      if (!levels[0]) throw new Error(`${id}: its ${names[0]} is not a mesh`);
      return { id, entry, levels: levels.filter(Boolean), thresholds: entry.lod?.thresholds ?? [] };
    })();
    p.finally(() => STAGES.delete(id)).catch(() => {});
    MODELS.set(id, p);
    p.catch(() => MODELS.delete(id));
  }
  return MODELS.get(id);
}

/** The level to draw at a distance: past its first threshold (metres) its first level, and so on. */
export function levelFor(model, metres) {
  const T = model?.thresholds ?? [];
  let k = 0;
  // (FEAT-199's thresholds: the share of the screen it fills, largest first; read here as metres for a
  // machine of its own size: its height over the share)
  const h = model?.entry?.shape?.size?.[1] ?? 1;
  for (const t of T) if (metres > (h * 100) / Math.max(1, t)) k++;
  return Math.min(k, (model?.levels?.length ?? 1) - 1);
}

/** The regions (indices) of the named pieces of an object (its entry's pieces); null names: every region. */
export function regionsOf(model, pieces = null) {
  const n = model.levels[0].regions.length;
  if (!pieces) return [...Array(n).keys()];
  const want = new Set([pieces].flat());
  const out = new Set();
  for (const p of model.entry.pieces ?? []) if (want.has(p.name)) for (const r of p.regions ?? []) out.add(r);
  return [...out].sort((a, b) => a - b);
}

/**
 * One geometry of an object's pieces: their triangles, each region's points its own (so its colour is its
 * own), coloured per vertex (its file's colours, else its region's), moved by -at (its rest at the origin
 * of the joint that moves it). o: { level, at: [x, y, z], only / except: region names (a beacon drawn apart) }.
 * A region a level dropped (a thin rotor decimated away) is drawn from the level before it.
 */
export function pieceGeometry(model, pieces = null, { level = 0, at = null, only = null, except = null } = {}) {
  const k0 = Math.max(0, Math.min(level, model.levels.length - 1));
  // (a level's regions are the full mesh's, by name: a decimated level keeps them)
  let names = regionsOf(model, pieces).map((r) => model.levels[0].regions[r]?.name);
  if (only) names = names.filter((n) => only.includes(n));
  if (except) names = names.filter((n) => !except.includes(n));
  const regs = [];
  for (const n of names)
    for (let k = k0; k >= 0; k--) {
      const r = model.levels[k].regions.find((q) => q.name === n && q.index.length);
      if (r) {
        regs.push({ ...r, L: model.levels[k] });
        break;
      }
    }
  let nv = 0, ni = 0;
  for (const r of regs) (nv += new Set(r.index).size), (ni += r.index.length);
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  // (its uv too where every region's level has them: a texture laid on it, render/fileShapes.js)
  const hasUv = regs.length > 0 && regs.every((r) => r.L.uv);
  const uv = hasUv ? new Float32Array(nv * 2) : null;
  const c = new THREE.Color();
  const [ax, ay, az] = at ?? [0, 0, 0];
  let v = 0, i = 0;
  for (const r of regs) {
    const L = r.L;
    c.set(r.color);
    const map = new Map();
    for (const j of r.index) {
      let k = map.get(j);
      if (k === undefined) {
        k = v++;
        map.set(j, k);
        pos[k * 3] = L.pos[j * 3] - ax;
        pos[k * 3 + 1] = L.pos[j * 3 + 1] - ay;
        pos[k * 3 + 2] = L.pos[j * 3 + 2] - az;
        if (L.nrm) nrm.set(L.nrm.subarray(j * 3, j * 3 + 3), k * 3);
        if (L.col) col.set(L.col.subarray(j * 3, j * 3 + 3), k * 3);
        else col.set([c.r, c.g, c.b], k * 3);
        if (uv) uv.set(L.uv.subarray(j * 2, j * 2 + 2), k * 2);
      }
      idx[i++] = k;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (regs.every((r) => r.L.nrm)) g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  else g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData.fileModel = model.id;
  return g;
}

const GEOS = new WeakMap();
/** pieceGeometry made once per object, pieces and options, shared by every drawing of it (not to be disposed). */
export function cachedPieceGeometry(model, pieces = null, o = {}) {
  if (!GEOS.has(model)) GEOS.set(model, new Map());
  const C = GEOS.get(model);
  const k = JSON.stringify([pieces, o]);
  if (!C.has(k)) C.set(k, pieceGeometry(model, pieces, o));
  return C.get(k);
}

import * as THREE from 'three';
import { readGlb } from '../objects/glb.js';
import { mat, matUnique, MATERIAL_KINDS } from './materials.js';
import { lod as lodManager } from './lod.js';

/**
 * The library's objects drawn from their files (FEAT-200, PLAN3 GX): the world draws a vehicle (and whatever else
 * moves over to it) from its 📦 object, public/library/objects/<id>/ — entry.json, object.glb and its levels
 * (lod1.glb …, FEAT-199) — and moves it by its rig file (rig/rigFiles.js), not from a builder in code. What the
 * user edits in the Objects module and saves to the project is what the world draws.
 *
 *   await loadObjectFiles(['example-jet-detailed'])   its files fetched (a browser: next to the page; node: read
 *                                                     from public/) and read once: its regions' geometry (each
 *                                                     region its own points and index), their looks, its
 *                                                     pieces; shared by every copy drawn
 *   wantObjectFile(id)                                the same, not waited for (→ the promise); objectFileReady(id)
 *   const M = objectModel(id, o)                      a copy to draw (its file read already, else null):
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

const BASE = 'library/objects/';
const FILES = new Map(); // id → { entry, levels: [{ regions: [{ name, look, sim, color, geometry }] }], bounds } | Promise
const LOADING = new Map();

const noDispose = function () {};
const isNode = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;

async function readFileBytes(id, name) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const url = new URL(`../../public/${BASE}${encodeURIComponent(id)}/${encodeURIComponent(name)}`, import.meta.url);
    return new Uint8Array(await readFile(url));
  }
  const r = await fetch(`${BASE}${encodeURIComponent(id)}/${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error(`${id}/${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

const TYPED = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** A .glb written by objects/glb.js read into its regions: a geometry each (its own points), its look, its sim material. */
export function readObjectGlb(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) throw new Error('not a .glb');
  const { json: J, bin } = G;
  const arr = (ai) => {
    const A = J.accessors[ai];
    const V = J.bufferViews[A.bufferView];
    const T = TYPED[A.componentType];
    const n = A.count * SIZE[A.type];
    const off = bin.byteOffset + (V.byteOffset ?? 0) + (A.byteOffset ?? 0);
    // (aligned in the file: a view of it; else a copy)
    return off % T.BYTES_PER_ELEMENT === 0 ? new T(bin.buffer, off, n) : new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  };
  const arrays = new Map();
  const shared = (ai) => (arrays.has(ai) ? arrays.get(ai) : (arrays.set(ai, arr(ai)), arrays.get(ai)));
  const regions = [];
  for (const mesh of J.meshes ?? [])
    for (const p of mesh.primitives) {
      const M = J.materials?.[p.material] ?? {};
      // (each region its own points, only those its triangles use: a copy of a piece, deformed in a crash, a merge of
      // a place's meshes, its bounds, all see that region's alone)
      const idx0 = arr(p.indices);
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
      g.setAttribute('position', new THREE.BufferAttribute(pick(shared(p.attributes.POSITION), 3), 3));
      if (p.attributes.NORMAL != null) g.setAttribute('normal', new THREE.BufferAttribute(pick(shared(p.attributes.NORMAL), 3), 3));
      if (p.attributes.COLOR_0 != null) g.setAttribute('color', new THREE.BufferAttribute(pick(shared(p.attributes.COLOR_0), 3), 3));
      g.setIndex(new THREE.BufferAttribute(used.length < 65536 ? Uint16Array.from(idx) : idx, 1));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      // (the file's, shared by every copy drawn and kept while the page is open: a copy's dispose leaves it)
      g.dispose = noDispose;
      const X = M.extras ?? {};
      regions.push({ name: M.name ?? `Region ${regions.length + 1}`, look: X.look ?? null, sim: X.simMaterial ?? null, color: X.color ?? '#999999', colored: p.attributes.COLOR_0 != null, geometry: g });
    }
  return regions;
}

/** An object's files read (entry, main file, its levels): → its record. */
async function load(id) {
  const entry = JSON.parse(new TextDecoder().decode(await readFileBytes(id, 'entry.json')));
  const levels = [{ regions: readObjectGlb(await readFileBytes(id, entry.main ?? 'object.glb')) }];
  for (const L of entry.lod?.levels ?? []) {
    try {
      levels.push({ regions: readObjectGlb(await readFileBytes(id, L.file)) });
    } catch (e) {
      console.warn('object level', id, L.file, e?.message ?? e);
      break;
    }
  }
  const box = new THREE.Box3();
  for (const r of levels[0].regions) box.union(r.geometry.boundingBox);
  const F = { id, entry, levels, box, radius: box.getSize(new THREE.Vector3()).length() / 2, pieceOf: pieceMap(entry, levels[0].regions) };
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
function regionMaterial(r, o) {
  const L = r.look;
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
  return o.unique ? matUnique(kind, opts) : mat(kind, opts);
}

/**
 * A copy of the object to draw (see the top). null: its files are not read yet (wantObjectFile(id) first).
 */
export function objectModel(id, o = {}) {
  const F = FILES.get(id);
  if (!F) return null;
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
    const k = JSON.stringify([r.look, r.sim, r.color, r.colored, apart.has(piece) ? piece : null]);
    if (!materials.has(k)) materials.set(k, regionMaterial(r, o));
    return materials.get(k);
  };
  let level = -1;
  const built = [];
  const build = (lv) => {
    if (built[lv]) return;
    built[lv] = true;
    // (a level whose materials were merged, FEAT-199 `materials`: its regions are no longer its pieces'; drawn whole)
    const whole = lv > 0 && (F.entry.lod?.levels?.[lv - 1]?.materials ?? 0) > 0;
    for (const r of F.levels[lv].regions) {
      const g = whole ? wholeGroup() : pieceGroup(F.pieceOf.get(r.name) ?? 'Body');
      const m = new THREE.Mesh(r.geometry, matOf(F.levels[0].regions.find((q) => q.name === r.name) ?? r, g.name));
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
    },
  };
  // (the materials made as its levels are built)
  Object.defineProperty(M, 'materials', { get: () => [...new Set(materials.values())] });
  return M;
}

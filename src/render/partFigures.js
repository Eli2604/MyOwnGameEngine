import * as THREE from 'three';
import { FIGURE_FILE, figureFile, figureFileNow, readFigure } from '../objects/figureFile.js';

/**
 * A creature of parts drawn from its file (FEAT-200, PLAN3 GY): the dogs and wolves, the cats, the rabbit, the
 * squirrel, the mouse are bodies of parts in a hierarchy (the chest, the loins, the neck, the head with its muzzle,
 * jaw, ears and eyes, the tail in pieces, the legs), each part posed by its group. Their shapes are files, not code:
 * figure.glb beside the 📦 library object (objects/figureFile.js: a glTF binary any reader opens), holding
 *
 *  - each part's geometry once, at the creature's unit size (its shoulder's, a breed's withers: scaled when drawn,
 *    so a big dog and a small one of a breed share it, and the breeds of one shape share it: a shepherd, a malinois,
 *    a husky and a wolf are one mesh, only their coats differ, which are looks: their materials, by their breed);
 *  - per variant (one the same as another written as { as: its key }; a breed's tail carriage, a species' build, a coat that changes the shape: a red squirrel's tufts)
 *    its tree in the scene's extras (data.variants[key].nodes): each node its parent, place (× the size), turn,
 *    scale, its geometry and material if it is a part drawn; the materials as what they are (a fur's part, length and
 *    pattern, a plain colour, a library material), made by the creature's renderer (its fur's shader is its look);
 *  - the figure's handles (data.variants[key].refs): which node is the body, the neck, the head, each leg's upper
 *    and lower part, the tail's pieces, an ear, an eye (what its poses turn: { o: node }), its materials ({ m: k }),
 *    and the numbers its poses read (a leg's length: { l: [at 0, per unit] }, × the size).
 *
 * A length that grows with the size is kept as [at size 0, per unit of size] (the fur stays as long on a big dog);
 * a geometry is kept at size 1 and scaled. Read in node from the project's folder at once; a page asks for it and
 * draws the creature when it has come (partFigure: null till then; partFiguresReady).
 *
 *   partFigure(id)                 → the figure read, or null while it is coming (asked for here)
 *   partFiguresReady(ids)          → Promise (every one read, or given up on)
 *   buildParts(fig, key, x, { material(desc, k), part(geo, material, node) })  → { root, refs, nodes }
 */

const FIGURES = new Map(); // id → its figure read | a Promise of it | Error (asked again after RETRY_MS)
const RETRY_MS = 5000;

/** A creature's figure of parts (public/library/objects/<id>/figure.glb), or null while it is coming. */
export function partFigure(id) {
  const f = FIGURES.get(id);
  if (f && !(f instanceof Promise) && !(f instanceof Error)) return f;
  if (f instanceof Error && !(Date.now() - (f.at ?? 0) > RETRY_MS)) return null;
  if (!f || f instanceof Error) {
    const now = figureFileNow(id, FIGURE_FILE);
    if (now) {
      const r = readFigure(now);
      FIGURES.set(id, r);
      return r;
    }
    FIGURES.set(
      id,
      figureFile(id, FIGURE_FILE)
        .then((b) => {
          const r = readFigure(b);
          FIGURES.set(id, r);
          return r;
        })
        .catch((e) => {
          console.warn(`[creatures] ${id}/${FIGURE_FILE} was not read`, e);
          const E = e instanceof Error ? e : new Error(String(e));
          E.at = Date.now();
          FIGURES.set(id, E);
          return null;
        }),
    );
  }
  return null;
}

/** Is it read, or given up on for now (a scene does not wait on a file that failed)? */
export const partFigureSettled = (id) => {
  const f = FIGURES.get(id);
  return !!f && !(f instanceof Promise);
};

/** These figures read (a scene's creatures asked for at once). → Promise. */
export function partFiguresReady(ids) {
  return Promise.all([...new Set(ids)].map((id) => (partFigure(id), FIGURES.get(id))));
}

/** A value kept as [at 0, per unit] or { l: [at 0, per unit] } (a length that grows with the size), at scale x. */
export const lin = (v, x) => (Array.isArray(v) ? v[0] + v[1] * x : Array.isArray(v?.l) ? v.l[0] + v.l[1] * x : v);

/** A part's geometry from the file at scale x (its own arrays: the caller may change it). */
function geometryOf(G, x) {
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(G.attributes)) {
    let arr = a.array;
    if (n === 'position') {
      arr = new Float32Array(arr.length);
      for (let i = 0; i < arr.length; i++) arr[i] = a.array[i] * x;
    } else arr = arr.slice();
    g.setAttribute(n, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array.slice(), 1));
  return g;
}

/**
 * The creature's parts built from its figure: variant key (else the default), at scale x (1: the figure's unit).
 * o.material(desc, k) → its k-th material (the file's desc); o.part(geo, material, node) → the drawn part (a furred
 * one's shells: the renderer's), else a plain mesh. → { root, refs (the handles resolved), nodes, variant }.
 */
export function buildParts(fig, key, x, o = {}) {
  let V = fig.data.variants[key] ?? fig.data.variants[fig.data.default];
  if (V.as) V = fig.data.variants[V.as]; // (a variant the same as another: written once, { as: its key })
  const mats = (V.materials ?? []).map((d, k) => o.material?.(d, k) ?? new THREE.MeshStandardMaterial());
  const nodes = [];
  for (const N of V.nodes) {
    let ob;
    if (N.g != null) {
      const geo = geometryOf(fig.geometries[N.g], x);
      const m = mats[N.m];
      ob = o.part?.(geo, m, N) ?? new THREE.Mesh(geo, m);
      if (N.cs != null) ob.castShadow = !!N.cs;
      if (N.rs != null) ob.receiveShadow = !!N.rs;
    } else ob = new THREE.Group();
    if (N.name) ob.name = N.name;
    if (N.t) ob.position.set(N.t[0] * x, N.t[1] * x, N.t[2] * x);
    if (N.r) ob.rotation.set(N.r[0], N.r[1], N.r[2], N.r[3] ?? 'XYZ');
    if (N.s) ob.scale.set(N.s[0], N.s[1], N.s[2]);
    if (N.v === 0) ob.visible = false;
    if (N.p >= 0) nodes[N.p].add(ob);
    nodes.push(ob);
  }
  const resolve = (v) => {
    if (Array.isArray(v)) return v.map(resolve);
    if (v && typeof v === 'object') {
      const one = Object.keys(v).length === 1;
      if (one && 'o' in v) return nodes[v.o];
      if (one && 'm' in v) return mats[v.m];
      if (one && 'l' in v) return lin(v.l, x);
      return Object.fromEntries(Object.entries(v).map(([k, q]) => [k, resolve(q)]));
    }
    return v;
  };
  return { root: nodes[0], refs: resolve(V.refs ?? {}), nodes, variant: V };
}

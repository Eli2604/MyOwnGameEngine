import * as THREE from 'three';
import { wornParts, onWornReady } from '../operator/wornObjects.js';
import { TACK, tackKind, tackWorn } from '../sim/animalTack.js';
import { BREEDS } from '../models/dog.js';

/**
 * Tack drawn on animals (FEAT-461, WP-TACK; sim/animalTack.js says what each wears): each item a 📦 library object
 * (kit/tack/*: operator/wornObjects.js wornParts, the library's version, an edit in 📦 Objects included; else its file),
 * its pieces named "<name> @<bone>" (several bones "@a~b": blended by their distance) and "(small)" (its full level
 * only), skinned to the creature's own skeleton:
 *
 *  - a dog (render/dogs.js): its parts' nodes (body, neck, head) the bones, each piece authored in its node's frame on the
 *    shepherd at size 1, fitted to its breed and size (dogFit: its scale; about the node's axis, its neck or chest by the
 *    breed and grown by its fur, src/files/rules/animalTack.json kinds.dog.fit);
 *  - a horse (render/beasts.js): its figure's skeleton, each piece in its bind pose (its root scaled by its size).
 *
 * One SkinnedMesh per item and material (its geometry shared by every creature of the same fit: GEOS), under the
 * creature's root. By its rung (rules lod): its level (0 its full mesh and small pieces, 1 its lod1.glb), shadows near
 * only, past an item's far m not drawn; the lead's strap and the resting reins not drawn while their line is
 * (e.tackLine: sim/animalTack.js draws them as lines of the one line simulation). Each frame it is drawn the anchors'
 * posed places are put on the creature (e.tackPose: the leash's ring, the bit's rings, the rider's hands, the withers),
 * for the simulation's lines to hang from.
 *
 *   wearTack(F, e)                  its tack (again when what it wears changes) → the state or null
 *   updateTack(F, e, { rung, dist }) each frame, after its pose
 *   dropTack(F)                     taken off (its meshes out of its root)
 *   tackPiece(name)                 → { label, bones: [..], small }
 *   dogFit(bone, breed, s)          → Matrix4 (a dog's piece fitted to its breed and size)
 */
const IDENT = new THREE.Matrix4();
let VERSION = 0;
onWornReady(() => VERSION++);
/** The fitted geometries, by object, its revision and level, the fit and the part (shared by every creature fitted alike). */
const GEOS = new Map();
const GEOS_MAX = 400;

/** A piece's name: its label, its bones, small. */
export function tackPiece(name) {
  const m = /^(.*?)(?:\s+@([\w~]+))?(\s+\(small\))?$/.exec(String(name ?? ''));
  return { label: m[1], bones: m[2] ? m[2].split('~') : [], small: !!m[3] };
}

/** A dog's breed's fur (m, its coat's length). */
const furOf = (breed) => (BREEDS[breed] ?? BREEDS.shepherd).fur ?? 0.03;
/**
 * A dog's piece on a node (body, neck, head) fitted to its breed at scale s (its withers over the shepherd's × its size):
 * the shepherd's at size 1 scaled by s, grown about the node's axis (its z, through the rules' centre) by its breed's neck
 * or chest and its fur (furK of its length: the collar sits in the coat). → Matrix4.
 */
export function dogFit(bone, breed, s) {
  const K = TACK.kinds.dog;
  const f = K.fit[bone] ?? K.fit.neck;
  const by = K.breeds[breed]?.[f.by] ?? 1;
  const k = (f.R * s * by + furOf(breed) * f.furK) / (f.R * s);
  const [cx, cy] = f.centre;
  return new THREE.Matrix4().makeTranslation(cx * s, cy * s, 0).multiply(new THREE.Matrix4().makeScale(s * k, s * k, s)).multiply(new THREE.Matrix4().makeTranslation(-cx, -cy, 0));
}

/** The creature's bones for its tack: [{ name, o (the Object3D posed), bind (Vector3 | null) }] and its skeleton. */
function bonesOf(F, kind) {
  if (kind === 'dog') {
    const list = TACK.kinds.dog.bones.map((n) => ({ name: n, o: F[n], bind: null })).filter((b) => b.o);
    return { list, skeleton: new THREE.Skeleton(list.map((b) => b.o), list.map(() => new THREE.Matrix4())), own: true };
  }
  const sk = F.skeleton;
  const pos = new Map((F.T?.bones ?? []).map((b) => [b.name, b.pos]));
  const list = sk.bones.map((o) => ({ name: o.name, o, bind: pos.has(o.name) ? new THREE.Vector3(...pos.get(o.name)) : null }));
  return { list, skeleton: sk, own: false };
}

/** A part's geometry fitted and skinned: positions (a dog's: its fit; a horse's: as they are), its bones' weights. */
function fitPart(part, piece, S, F) {
  const src = part.geometry;
  const g = new THREE.BufferGeometry();
  const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
  // (its own vertices: the part's index into its shared points)
  const I = src.index ? src.index.array : null;
  const used = I ? [...new Set(I)].sort((a, b) => a - b) : Array.from({ length: P.count }, (_, i) => i);
  const remap = new Map(used.map((v, k) => [v, k]));
  const n = used.length;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const idx = I ? Uint32Array.from(I, (v) => remap.get(v)) : null;
  const names = piece.bones.length ? piece.bones : [S.kind === 'dog' ? 'neck' : 'body'];
  const bi = names.map((b) => S.bones.list.findIndex((q) => q.name === b)).filter((k) => k >= 0);
  if (!bi.length) bi.push(0);
  const M = S.kind === 'dog' ? dogFit(names[0], S.breed, S.s) : null;
  const NM = M ? new THREE.Matrix3().getNormalMatrix(M) : null;
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const i = used[k];
    v.fromBufferAttribute(P, i);
    if (N) nv.fromBufferAttribute(N, i);
    else nv.set(0, 1, 0);
    if (M) v.applyMatrix4(M), nv.applyMatrix3(NM).normalize();
    pos.set([v.x, v.y, v.z], k * 3);
    nrm.set([nv.x, nv.y, nv.z], k * 3);
    if (U) uv.set([U.getX(i), U.getY(i)], k * 2);
    // (on one bone; on several (a horse's '@a~b'): the nearest two by distance in the bind pose, weighted 1/d²)
    if (bi.length === 1 || S.kind === 'dog') {
      si[k * 4] = bi[0];
      sw[k * 4] = 1;
    } else {
      const w = bi.map((b) => {
        const B = S.bones.list[b].bind;
        return { b, w: B ? 1 / (v.distanceToSquared(B) + 1e-4) : 0 };
      }).sort((a, c) => c.w - a.w).slice(0, 2);
      const sum = w.reduce((a, c) => a + c.w, 0) || 1;
      w.forEach((q, j) => ((si[k * 4 + j] = q.b), (sw[k * 4 + j] = q.w / sum)));
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
/** Geometries of one material joined (their indices moved along). */
function joined(geos) {
  if (geos.length === 1) return geos[0];
  const g = new THREE.BufferGeometry();
  let nv = 0, ni = 0;
  for (const q of geos) (nv += q.attributes.position.count), (ni += q.index ? q.index.count : q.attributes.position.count);
  for (const [name, size, Arr] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['uv', 2, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]]) {
    const a = new Arr(nv * size);
    let o = 0;
    for (const q of geos) a.set(q.attributes[name].array, o), (o += q.attributes[name].array.length);
    g.setAttribute(name, name === 'skinIndex' ? new THREE.Uint16BufferAttribute(a, size) : new THREE.BufferAttribute(a, size));
  }
  const idx = new Uint32Array(ni);
  let o = 0, base = 0;
  for (const q of geos) {
    const c = q.attributes.position.count;
    if (q.index) for (let i = 0; i < q.index.count; i++) idx[o++] = q.index.array[i] + base;
    else for (let i = 0; i < c; i++) idx[o++] = base + i;
    base += c;
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Its tack (see the top): built again when what it wears, its breed or its size change. → the state or null. */
export function wearTack(F, e) {
  const kind = tackKind(e);
  if (!F || !kind || (kind !== 'dog' && !F.skeleton)) return dropTack(F), null;
  const worn = tackWorn(e);
  const s = kind === 'dog' ? F.s ?? 1 : 1;
  const fit = kind === 'dog' ? `${e.breed}|${s.toFixed(3)}` : `${F.T?.sp ?? e.species}`;
  const key = worn.map((t) => t.key + ':' + t.object).join(',') + '|' + fit;
  if (F.tack?.key === key) return F.tack;
  dropTack(F);
  if (!worn.length) return null;
  const bones = bonesOf(F, kind);
  F.tack = { key, kind, worn, fit, breed: e.breed, s, bones, meshes: [], level: -1, version: -1, pending: false };
  return F.tack;
}

/** Its meshes at a level (each item's parts by material; the lead's strap and the reins marked as drawn by their line). */
function build(F, S, level) {
  for (const m of S.meshes) F.root.remove(m.mesh);
  S.meshes = [];
  S.pending = false;
  const sphere = F.merged?.[0]?.boundingSphere ?? (F.T?.radius ? new THREE.Sphere(new THREE.Vector3(0, F.T.radius * 0.4, 0), F.T.radius) : null);
  for (const t of S.worn) {
    const W = (level > 0 ? wornParts(t.object, { level }) : null) ?? wornParts(t.object);
    if (!W?.parts?.length) {
      S.pending = true; // (its file or the library's version still coming: built again when it is in)
      continue;
    }
    const groups = new Map();
    for (const part of W.parts) {
      const piece = tackPiece(part.name);
      if (piece.small && level > 0) continue;
      const strap = (t.key === 'leash' && !/hook/i.test(piece.label)) || t.key === 'reins';
      const gk = `${t.object}|${W.source}|${W.rev}|${W.level}|${S.fit}|${part.name}`;
      let g = GEOS.get(gk);
      if (!g) {
        g = fitPart(part, piece, S, F);
        GEOS.set(gk, g);
        while (GEOS.size > GEOS_MAX) GEOS.delete(GEOS.keys().next().value);
      }
      const key = `${part.material.uuid}|${strap ? 1 : 0}`;
      const G = groups.get(key) ?? groups.set(key, { material: part.material, strap, geos: [] }).get(key);
      G.geos.push(g);
    }
    for (const G of groups.values()) {
      const mesh = new THREE.SkinnedMesh(joined(G.geos), G.material);
      mesh.bind(S.bones.skeleton, IDENT);
      mesh.name = `tack:${t.key}`;
      mesh.receiveShadow = true;
      if (sphere) mesh.boundingSphere = sphere.clone();
      mesh.userData.tack = t.key;
      F.root.add(mesh);
      S.meshes.push({ mesh, item: t.key, far: t.far, strap: G.strap });
    }
  }
  S.level = level;
  S.version = VERSION;
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3();
/** The anchors' posed places on the creature (its bones' last world matrices, brought up to date). */
function publish(F, S, e) {
  const A = TACK.anchors[S.kind];
  if (!A) return;
  const out = (e.tackPose ??= {});
  for (const [name, a] of Object.entries(A)) {
    if (name === '_') continue;
    const B = S.bones.list.find((b) => b.name === a.bone);
    if (!B) continue;
    B.o.updateWorldMatrix(true, false);
    if (S.kind === 'dog') _m.multiplyMatrices(B.o.matrixWorld, dogFit(a.bone, S.breed, S.s));
    else _m.copy(B.o.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(-(B.bind?.x ?? 0), -(B.bind?.y ?? 0), -(B.bind?.z ?? 0)));
    _v.set(a.at[0], a.at[1], a.at[2]).applyMatrix4(_m);
    const P = (out[name] ??= [0, 0, 0]);
    P[0] = _v.x;
    P[1] = _v.y;
    P[2] = _v.z;
  }
}

/** Each frame, after its pose (see the top). rung: its rung (0 close); dist: from the eye (m). */
export function updateTack(F, e, { rung = 0, dist = 0 } = {}) {
  const S = F?.tack;
  if (!S) return;
  const L = TACK.lod;
  const level = L.level[Math.min(rung, L.level.length - 1)] ?? 0;
  if (S.level !== level || S.version !== VERSION || (S.pending && S.version !== VERSION)) build(F, S, level);
  else if (S.pending && S.tries !== VERSION) (S.tries = VERSION), build(F, S, level);
  const size = e.size ?? 1;
  const line = !!e.tackLine;
  const shadow = L.shadow.includes(rung);
  for (const m of S.meshes) {
    const vis = (m.far == null || dist <= m.far * size) && !(m.strap && line);
    m.mesh.visible = vis;
    m.mesh.castShadow = vis && shadow;
  }
  // (only where a line hangs from it, or will: the simulation reads them)
  if (S.worn.some((t) => t.key === 'leash' || t.key === 'reins')) publish(F, S, e);
}

/** Taken off: its meshes out of its root (their geometries shared, kept), a dog's own skeleton disposed. */
export function dropTack(F) {
  const S = F?.tack;
  if (!S) return;
  for (const m of S.meshes) F.root.remove(m.mesh);
  if (S.bones.own) S.bones.skeleton.dispose();
  F.tack = null;
}

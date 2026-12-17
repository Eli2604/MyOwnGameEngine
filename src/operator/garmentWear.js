import * as THREE from 'three';
import { getEntry } from '../models/modelLibrary.js';
import { wornParts, wornFarLevel } from './wornObjects.js';
import { normalizeGarment, garmentTagFor, garmentSlot, slotOfTemplate, GARMENT_KINDS, boxOf } from '../objects/garmentTag.js';
import { fitGarment, splitFitted, rigidFit, vertexNormals } from '../sim/garmentFit.js';
import { growOf } from '../sim/clothDrape.js';
import { layersKey } from '../sim/bodyLayers.js';
import { drapeGeometry, clothMaterial } from './clothFigure.js';

/**
 * A garment of another figure worn by this one (FEAT-204, PLAN3 HD): a 📦 library object tagged as a garment
 * (objects/garmentTag.js: the pirate's hat, jacket, boots, saved from his pieces in Objects) put on a man from his kit
 * (ai/agentKit.js gear.garments; operator/kitGear.js wearKitGear calls wearGarment for each):
 *
 *  - **rigid** (headwear, eyewear): at its attach point (the human's rig file: the head's), its place on the source's
 *    head kept, scaled to his and lifted off his crown (sim/garmentFit.js rigidFit); merged into his kit's skinned mesh
 *    on that bone as any worn object (FEAT-198); his helmet and the outfit's headgear hidden under it.
 *  - **cloth** (a jacket, trousers, boots, a belt…): fitted to his body (sim/garmentFit.js fitGarment: moved from the
 *    source's pose bone by bone, by its offset over his skin, his build's tissue; skinned to his bones), one skinned
 *    mesh a part, its cloth's material (operator/clothFigure.js clothMaterial: the weave, the seams, wet and mud by
 *    his weather masks and his trace map, FEAT-197), so it bends with him, goes limp with his ragdoll (FEAT-203: his
 *    bones), and a blade cuts it (applyClothCuts: its D has the live cloth's net). The fit is shared by every figure of
 *    the same build that wears it (FITS); its far level (FEAT-199) fitted too and shown past the near rung.
 *  - **what it replaces**: his own garments of the same slot (his pattern clothes, fig.cloth's) hidden; a top hides his
 *    plate carrier (the jacket on his shirt, not over the plates); headwear his helmet.
 *
 *   wearGarment(fig, K, put, item, { wears, points, pointMatrix }) → true when it is on him (false: its parts not read yet)
 *   garmentFrame(fig)    each frame (kitLadder): the weather on its cloth, what it covers kept hidden
 *   garmentOf(id)        the object's garment tag (its entry's; else proposed from its name)
 *   GARMENT_STATS        fits made, their time, vertices
 */

export const GARMENT_STATS = { fits: 0, fitMs: 0, verts: 0, shared: 0 };
/** (the fits made: key → [{ D, geo }] a part; shared by every figure of the same build wearing the same revision) */
const FITS = new Map();
const FITS_MAX = 24;

/** The object's garment tag: its entry's, else proposed by its name (a kit object, a scan named "Boots"), or null. */
export function garmentOf(id) {
  const E = getEntry(id);
  if (!E) return null;
  return normalizeGarment(E.garment) ?? garmentTagFor(E.name, null, null, {});
}

/** The parts of a worn object as plain arrays, each compacted to the vertices it uses: [{ pos, idx, nrm, part }]. */
function partArrays(parts) {
  return parts.map((part) => {
    const g = part.geometry;
    const P = g.attributes.position;
    const I = g.index ? g.index.array : Uint32Array.from({ length: P.count }, (_, i) => i);
    const map = new Map(), pos = [], nrm = [], idx = [];
    const N = g.attributes.normal;
    for (let k = 0; k < I.length; k++) {
      const v = I[k];
      let j = map.get(v);
      if (j === undefined) {
        map.set(v, (j = map.size));
        pos.push(P.getX(v), P.getY(v), P.getZ(v));
        if (N) nrm.push(N.getX(v), N.getY(v), N.getZ(v));
      }
      idx.push(j);
    }
    return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), nrm: N ? Float32Array.from(nrm) : null, part };
  });
}
/**
 * Back into the frame of the figure it was taken from: the object's file is in its own frame (its entry's transform:
 * its base at the origin, scaled), the tag's box is where its mesh was on him. → a function on Float32Array xyz.
 */
function toSourceFrame(A, garment) {
  if (!garment?.box) return (p) => p;
  const all = new Float32Array(A.reduce((s, a) => s + a.pos.length, 0));
  let o = 0;
  for (const a of A) all.set(a.pos, o), (o += a.pos.length);
  const B = boxOf(all), T = garment.box;
  if (!B) return (p) => p;
  const r = [0, 1, 2].map((k) => (B[1][k] - B[0][k] > 1e-4 ? (T[1][k] - T[0][k]) / (B[1][k] - B[0][k]) : NaN)).filter(Number.isFinite);
  const s = r.length ? r.reduce((x, y) => x + y, 0) / r.length : 1;
  const c = [0, 1, 2].map((k) => (B[0][k] + B[1][k]) / 2), c2 = [0, 1, 2].map((k) => (T[0][k] + T[1][k]) / 2);
  return (p) => {
    const q = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) q[i + k] = (p[i + k] - c[k]) * s + c2[k];
    return q;
  };
}

/**
 * What he wears under a garment there (m out from his skin, bind pose): his figure's own clothes, drawn on his body
 * (his boots' toes and soles, bloused trousers below the knee, his shirt and trousers above; his carrier is taken off under a top).
 */
const UNDER = (p) => (p[1] < 0.14 ? 0.04 : p[1] < 0.56 ? 0.03 : 0.012);

/** The fit of a garment's parts (one level) on a build: made once, shared. → [{ D, geo }] (null: its parts not read). */
function fitFor(fig, id, garment, W, level) {
  const L = fig.flesh?.B?.layers ?? null;
  const key = `${id}@${W.rev ?? 'code'}|${level}|${JSON.stringify(garment)}|${L ? layersKey(L) : 'avg'}`;
  const had = FITS.get(key);
  if (had) {
    GARMENT_STATS.shared++;
    return had;
  }
  const A = partArrays(W.parts);
  const back = toSourceFrame(A, garment);
  const n = A.reduce((s, a) => s + a.pos.length / 3, 0);
  const pos = new Float32Array(n * 3), idx = [];
  const ranges = [];
  let v0 = 0;
  for (const a of A) {
    pos.set(back(a.pos), v0 * 3);
    for (const i of a.idx) idx.push(i + v0);
    ranges.push([v0, a.pos.length / 3]);
    v0 += a.pos.length / 3;
  }
  const t0 = performance.now();
  const D = fitGarment({ pos, idx: Uint32Array.from(idx) }, garment, { grow: growOf(L), under: UNDER });
  GARMENT_STATS.fits++;
  GARMENT_STATS.fitMs += performance.now() - t0;
  GARMENT_STATS.verts += D.n;
  const out = splitFitted(D, ranges).map((d) => ({ D: d, geo: drapeGeometry(d, fig.skel) }));
  out.stats = D.stats;
  if (FITS.size >= FITS_MAX) {
    const [k0, v] = FITS.entries().next().value;
    FITS.delete(k0);
    for (const p of v) p.geo.dispose();
  }
  FITS.set(key, out);
  return out;
}
/** The hex colour of a part's material (its look's). */
/**
 * A part's colour: the entry's own for that part (a library file's material is often white over its vertex colours),
 * else its vertex colours' average, else its material's.
 */
/**
 * A rigid garment's material: its own, or where its colour is in its vertex colours (a library file's), a copy in
 * its colour (the kit's merged mesh keeps no vertex colours); one a garment's part, shared by every wearer.
 */
const RIGID_MATS = new Map();
function rigidMaterial(id, part) {
  const m = part.material;
  if (!m?.vertexColors) return m;
  const key = id + '|' + m.uuid;
  let c = RIGID_MATS.get(key);
  if (!c) {
    c = m.clone();
    c.vertexColors = false;
    c.color.set(colourOf(id, part));
    RIGID_MATS.set(key, c);
  }
  return c;
}
function colourOf(id, part) {
  const m = part.material;
  const name = String(m?.name ?? '');
  const P = getEntry(id)?.parts?.find((q) => name && (q.look?.name === name || q.name === name || String(q.name ?? '').endsWith('/ ' + name)));
  if (P?.color ?? P?.look?.color) return P.color ?? P.look.color;
  const C = part.geometry?.attributes?.color;
  if (C?.count) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < C.count; i++) (r += C.getX(i)), (g += C.getY(i)), (b += C.getZ(i));
    return '#' + new THREE.Color().setRGB(r / C.count, g / C.count, b / C.count, THREE.LinearSRGBColorSpace).getHexString();
  }
  return m?.color ? '#' + m.color.getHexString() : '#808080';
}
/** A part that is not cloth (a brass buckle, a lens): its own material, not the cloth's. */
// (by its name and see-through only: a library file's material is metal unless it says (glTF's default))
const hardPart = (m) => !!m && ((m.transparent && m.opacity < 0.9) || /glass|lens|brass|buckle|steel|gold|iron|metal/i.test(m.name ?? ''));

/**
 * A garment on him (item: { object, name }). Rigid: through put at its point (merged into his kit's skinned mesh);
 * cloth: his own skinned meshes. → true when it is on him.
 */
export function wearGarment(fig, K, put, item, { wears, points, pointMatrix }) {
  const id = item.object;
  K.objects.push(id);
  wears?.(fig, id);
  const garment = garmentOf(id);
  const W = wornParts(id);
  if (!garment || !W?.parts?.length) return false;
  const G = (K.garments ??= []);
  const slot = garmentSlot(garment.kind);
  (K.garmentSlots ??= new Set()).add(slot);
  if (garment.kind === 'headwear') (K.coverHead = true), (K.garmentHead = true);
  if (garment.kind === 'top' || garment.kind === 'dress') K.garmentTop = true;
  const far = wornFarLevel(id);
  const WF = far ? wornParts(id, { level: far }) : null;
  // (its revision, and whether its far level is in yet: the kit's shared buffers are by these)
  K.revs = (K.revs ?? '') + `${id}@${W.rev ?? 'code'}#g${WF?.parts?.length ? 'f' : ''};`;
  if (garment.fit === 'rigid') {
    // at its point: the head's (headwear), the eyes' (glasses), in the head's frame
    const P = points[GARMENT_KINDS[garment.kind]?.at ?? 'head'] ?? points.head;
    const M = pointMatrix(P);
    for (const [set, tag] of WF?.parts?.length ? [[W, 'near'], [WF, 'far']] : [[W, null]]) {
      const A = partArrays(set.parts);
      const back = toSourceFrame(A, garment);
      for (const a of A) {
        const src = back(a.pos);
        const r = rigidFit(src, a.nrm ?? vertexNormals(src, a.idx), garment, P.at);
        const g = new THREE.BufferGeometry();
        // (the fit is in the point's frame: its matrix puts it in its bone's, as a worn object's)
        g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
        g.setIndex(new THREE.BufferAttribute(a.idx, 1));
        g.computeVertexNormals();
        const o = new THREE.Mesh(g, rigidMaterial(id, a.part));
        o.applyMatrix4(M);
        put(o, P.bone, null, { silhouette: true, tag });
      }
    }
    G.push({ id, kind: garment.kind, fit: 'rigid' });
    return true;
  }
  // cloth: fitted to his body, skinned to his bones, one mesh a part
  const body = fig.lod?.[0]?.[0];
  if (!fig.skel || !body?.parent) return false;
  const made = { id, kind: garment.kind, fit: 'cloth', near: [], far: [], mats: [] };
  for (const [set, tag, level] of WF?.parts?.length ? [[W, 'near', 0], [WF, 'far', far]] : [[W, null, 0]]) {
    const fits = fitFor(fig, id, garment, set, level);
    made.stats ??= fits.stats;
    if (tag !== 'far') coverOf(K, garment, fits);
    fits.forEach(({ geo }, k) => {
      const pm = set.parts[k].material;
      let mat;
      if (hardPart(pm)) mat = pm;
      else {
        mat = clothMaterial({ t: garment.kind, mat: garment.cloth, col: colourOf(id, set.parts[k]), col2: colourOf(id, set.parts[k]), print: 'plain', thick: 1.5 });
        made.mats.push(mat);
        (K.traceMats ??= []).push(mat.userData.cloth);
      }
      const m = new THREE.SkinnedMesh(geo, mat);
      m.name = 'garment:' + garment.kind;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.userData.cloth = garment.kind;
      m.userData.garment = id;
      body.parent.add(m);
      m.bind(fig.skel, new THREE.Matrix4());
      K.parts.push(m);
      K.silhouette.push(m);
      if (tag === 'near') (K.near.push(m), made.near.push(m));
      if (tag === 'far') (K.far.push(m), made.far.push(m), (m.castShadow = false));
    });
  }
  G.push(made);
  return true;
}

/**
 * What a cloth garment covers of him (his bind pose, m): his own drawn clothes are cut away there (operator/shader.js
 * coverCut), not left to show through (his boots' toes through the boots, his knees between coat and boots). Boots:
 * all below their tops; trousers: his legs between their hem and waist; a coat or shirt with sleeves: his uniform
 * between its hem and collar, his arms too. A little inside its edges, where it overlaps him.
 */
function coverOf(K, garment, fits) {
  let lo = Infinity, hi = -Infinity;
  for (const { geo } of fits) {
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  }
  if (!(hi > lo)) return;
  const C = (K.cover ??= { feet: 0, legs: null, torso: null });
  const k = garment.kind;
  if (k === 'footwear') C.feet = Math.max(C.feet, hi - 0.04);
  else if (k === 'trousers' || k === 'skirt') C.legs = C.legs ? [Math.min(C.legs[0], lo + 0.03), Math.max(C.legs[1], hi - 0.03)] : [lo + 0.03, hi - 0.03];
  else if (GARMENT_KINDS[k]?.covers?.includes('arms')) C.torso = C.torso ? [Math.min(C.torso[0], lo + 0.04), Math.max(C.torso[1], hi - 0.05)] : [lo + 0.04, hi - 0.05];
}
/** His cover cut set on his material (each frame: a new material keeps it), 0 where nothing is worn. */
function setCover(fig, C) {
  const U = fig.mat?.userData;
  if (!U?.uCover) return;
  U.uCover.value.set(C?.feet ?? 0, C?.legs?.[0] ?? 0, C?.legs?.[1] ?? 0, 0);
  U.uCover2.value.set(C?.torso?.[0] ?? 0, C?.torso?.[1] ?? 0, 0, 0);
}

/** (the weather's regions each body part covers: operator/clothFigure.js PART_WX) */
const KIND_WX = { top: [2, 3, 4, 5, 6, 7, 8, 9], shirt: [2, 3, 4, 5, 6, 7, 8, 9], vest: [2, 3, 4, 5], cloak: [2, 3, 4, 5], dress: [2, 3, 4, 5, 12, 13], trousers: [12, 13, 14, 15], skirt: [12, 13], footwear: [16, 17], handwear: [8, 9], belt: [4, 5], scarf: [1] };
/**
 * Each frame (operator/kitGear.js kitLadder): his weather on the garments' cloth (his masks, read per region of each
 * vertex as his own clothes do), and what they replace kept hidden (his loadout shows his carrier and helmet again
 * when it is set: hidden again here).
 */
export function garmentFrame(fig) {
  const K = fig.kitGear;
  if (!K?.garments?.length) return;
  if (K.garmentTop && fig.parts?.carrier?.visible) {
    K.carrierWas ??= true;
    fig.parts.carrier.visible = false;
  }
  if (K.garmentHead && fig.parts?.helmet?.visible) {
    K.helmetWasG ??= true;
    fig.parts.helmet.visible = false;
  }
  setCover(fig, K.cover);
  // his own garments of the same slot (fig.cloth: cut by patterns) hidden under them
  const slots = K.garmentSlots;
  for (const it of fig.cloth?.items ?? []) {
    if (!slots?.has(slotOfTemplate(it.g.t))) continue;
    if (it.mesh.visible) it.mesh.visible = false;
    if (it.liveMesh?.visible) it.liveMesh.visible = false;
  }
  const U = fig.mat?.userData;
  const Wx = U?.uWx?.value, WE = U?.uWxE?.value;
  if (!Wx) return;
  for (const g of K.garments) {
    if (!g.mats?.length) continue;
    let wet = 0, snow = 0;
    for (const r of KIND_WX[g.kind] ?? []) (wet = Math.max(wet, Wx[r * 4])), (snow = Math.max(snow, Wx[r * 4 + 2]));
    for (const m of g.mats) {
      const C = m.userData.cloth;
      C.uWx.value.set(wet, snow, 1);
      C.uWxR.value = Wx;
      if (WE) C.uWxE.value = WE;
      if (U.uWxS) C.uWxS.value = U.uWxS.value;
    }
  }
}

/** What wearGarment hid, shown again (removeKitGear). */
export function unwearGarments(fig, K) {
  if (K.carrierWas && fig.parts?.carrier && fig.armour) fig.parts.carrier.visible = true;
  if (K.helmetWasG && fig.parts?.helmet) fig.parts.helmet.visible = true;
  for (const g of K.garments ?? []) for (const m of g.mats ?? []) m.dispose();
  setCover(fig, null);
}
/** Forget the fits (a test). */
export function clearGarmentFits() {
  for (const v of FITS.values()) for (const p of v) p.geo.dispose();
  FITS.clear();
}

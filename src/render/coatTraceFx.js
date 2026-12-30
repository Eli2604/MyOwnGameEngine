import * as THREE from 'three';
import { traceTiers } from '../sim/traceMap.js';
import { relink } from '../sim/surfaceTrace.js';
import { coatMap, startCoat, feedCoat, foldCoat } from '../sim/coatTrace.js';
import { CT_BLANK, coatUniforms } from './furGroom.js';
import { copyPatches } from './shaderPatch.js';
import { traceQuality } from './traceFx.js';

/**
 * The animals' coats keep what touched them (FEAT-197), by the LOD as the men's trace maps (render/traceFx.js):
 * the nearest dogs, animals and birds (the quality's traceNear and traceMax, as a man's) get a map of their coat
 * (sim/coatTrace.js: their fur's vertices in its rest frame, a bird's merged feathers and body as posed), started
 * from their one value (sim/bodyWeather.js stepCreatureWeather: wet, snow, mud), fed by their weather (rain on what
 * faces it, snow on the back, wading to the water line, mud and sand from the ground at their feet, the shake-off)
 * and what is thrown at them (a.splats: { fluid, amount, from, at } in the world), stepped, uploaded when changed,
 * drops off them where it runs off; freed (going off) into their one value.
 *  - the fur (render/furGroom.js): each vertex its texel (aCtUv), the map read in its vertex stage (wet clumping
 *    and darker, mud, sand, stains, snow); while it has a map its one value is not drawn (furGroom updateCreatureFur);
 *  - the hoofed beasts' hide (render/beasts.js: shared by every one of a kind): its rest vertices the coat's points, their
 *    texels one attribute of the kind's shared geometry (the same for each of them: the layout is made the same way),
 *    and a near one its own copy of the hide's material while it has a map (its own uCt, uCtOn);
 *  - the feathers (render/feathers.js cardTrace): each card its texel (by its root): its own wet, mud, sand, snow and
 *    stain (WP-FEATHERS);
 *  - the apes' and monkeys' coat (render/apes.js coatMaterial: their skin and hair shells, shared by every one of a
 *    kind): its points one level's rest skin (the first one mapped of its kind: the same layout for each of them),
 *    each level's skin and hair its texels by the nearest cell, and a near one its own copy of the coat while it
 *    has a map (FEAT-243).
 *
 *   attachCoat(F, { N, st })   → F.coatTrace ({ map, tex, … }) or null (nothing to map)
 *   stepCoat(F, dt)            stepped, uploaded when changed → the map
 *   detachCoat(F)              → the map (its fur's material back on its one value)
 *   coatAt(F, worldP)          its values at a point of it (the feathers' cards, a test)
 */
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const MAX_POINTS = 9000;

/**
 * Its coat's points in its own frame (its root's): its merged fur's rest vertices (furGroom's groomRest) and which
 * mesh each is; else (a bird, a creature not merged) its meshes' vertices as posed now, at most MAX_POINTS.
 * → { pts, nrm, parts: [{ mesh, from, n }] } (parts: the fur meshes whose vertices get their texel).
 */
export function coatPoints(F) {
  const parts = [];
  // (an ape's or a monkey's coat: one level of its kind's rest skin, the same for each of them)
  if (F.ape && F.mesh?.geometry?.attributes?.position) {
    const g = (F.T.ctSrc ??= F.mesh.geometry);
    const P = g.attributes.position, Nm = g.attributes.normal;
    const step = Math.max(1, Math.ceil(P.count / MAX_POINTS));
    const n = Math.ceil(P.count / step), pts = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    for (let v = 0, i = 0; v < P.count; v += step, i++) {
      pts.set([P.getX(v), P.getY(v), P.getZ(v)], i * 3);
      if (Nm) nrm.set([Nm.getX(v), Nm.getY(v), Nm.getZ(v)], i * 3);
    }
    return { pts, nrm, parts, ape: g };
  }
  // (a hoofed beast's hide: the kind's rest geometry, render/beasts.js template)
  const hideGeo = F.beast ? F.T?.lods?.[0] : null;
  if (hideGeo?.attributes?.position) {
    const P = hideGeo.attributes.position, Nm = hideGeo.attributes.normal;
    return { pts: Float32Array.from(P.array.subarray(0, P.count * 3)), nrm: Nm ? Float32Array.from(Nm.array.subarray(0, P.count * 3)) : null, parts, hide: hideGeo };
  }
  const fur = (F.shells ?? []).filter((m) => m.geometry?.userData?.groomRest);
  if (fur.length) {
    let n = 0;
    for (const m of fur) n += m.geometry.userData.groomRest.part.length;
    const pts = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let o = 0;
    for (const m of fur) {
      const R = m.geometry.userData.groomRest, k = R.part.length;
      pts.set(R.rest.subarray(0, k * 3), o * 3);
      nrm.set(R.nrm.subarray(0, k * 3), o * 3);
      parts.push({ mesh: m, from: o, n: k });
      o += k;
    }
    return { pts, nrm, parts };
  }
  // (as posed: each vertex through its bone (a merged mesh's) or its mesh, into the root's frame)
  const root = F.root;
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const meshes = [];
  root.traverse((o) => o.isMesh && o.visible && o.geometry?.attributes?.position && meshes.push(o));
  let total = 0;
  for (const o of meshes) total += o.geometry.attributes.position.count;
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const P = [], N = [];
  for (const o of meshes) {
    const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex;
    const bones = o.isSkinnedMesh ? o.skeleton?.bones : null;
    for (let v = 0; v < pos.count; v += step) {
      const k = bones && si ? si.getX(v) : -1, b = k >= 0 ? bones[k] : null;
      _m.multiplyMatrices(_inv, (b ?? o).matrixWorld);
      // (with its bone's inverse: a part's own is identity, a digit bone's its place in the part, render/creatureDigits.js)
      if (b) _m.multiply(o.skeleton.boneInverses[k]);
      _p.fromBufferAttribute(pos, v).applyMatrix4(_m);
      P.push(_p.x, _p.y, _p.z);
      if (nor) {
        _n3.getNormalMatrix(_m);
        _q.fromBufferAttribute(nor, v).applyMatrix3(_n3).normalize();
        N.push(_q.x, _q.y, _q.z);
      } else N.push(0, 0, 0);
    }
  }
  return { pts: Float32Array.from(P), nrm: Float32Array.from(N), parts };
}

/** Its fur's materials (each merged fur's own uniforms: render/furGroom.js coatUniforms). */
const furUniforms = (F) => [...(F.shells ?? []).map((m) => m.material?.userData?.furU), F.coatHide?.mat.userData.coatU, F.coatMat?.userData.coatU].filter((U) => U?.uCt);

/**
 * An ape's skin and hair (the levels it is drawn at now) their texels in its kind's layout (key: the map's N and the
 * skin it was laid out on), each vertex its nearest cell; once a geometry and a layout. → geometries written.
 */
export function apeTexels(F, map) {
  const key = F.T.ctKey;
  let n = 0;
  for (const g of [F.mesh?.geometry, F.fur?.geometry]) {
    if (!g?.attributes?.position || g.userData.ctKey === key) continue;
    const P = g.attributes.position, N = key.N;
    const A = new THREE.BufferAttribute(new Float32Array(P.count * 2), 2);
    const p = [0, 0, 0];
    for (let v = 0; v < P.count; v++) {
      p[0] = P.getX(v), p[1] = P.getY(v), p[2] = P.getZ(v);
      const t = map.texelAt(p);
      A.array[v * 2] = t % N;
      A.array[v * 2 + 1] = Math.floor(t / N);
    }
    g.setAttribute('aCtUv', A);
    g.userData.ctKey = key;
    n++;
  }
  return n;
}

/** Its coat's map (made from its points), bound to its fur; st: its one value to start from. → F.coatTrace, or null. */
export function attachCoat(F, o = {}) {
  if (F.coatTrace) return F.coatTrace;
  // (a coat that draws a map: a merged fur's (dogs, the groomed animals), a bird's feathers, a hoofed beast's hide,
  // an ape's or a monkey's coat (the last two: a near one's own copy of its kind's material))
  if (!(F.shells ?? []).some((m) => m.geometry?.userData?.groomRest) && F.kind !== 'bird' && !(F.beast && F.T?.hideMat) && !(F.ape && F.mesh)) return null;
  const N = o.N ?? 48;
  const { pts, nrm, parts, hide, ape } = coatPoints(F);
  if (pts.length < 9) return null;
  const map = coatMap(N, pts, nrm, o.seed);
  F.root.updateMatrixWorld(true);
  relink(map.L, F.root.matrixWorld.elements);
  startCoat(map, o.st ?? null);
  const data = new Uint8Array(N * 2 * N * 2 * 4);
  const tex = new THREE.DataTexture(data, N * 2, N * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  // (read at its texels' middles in the vertex stage: never blended with a texel beside it, another part of the coat)
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  map.encode(data);
  map.rows.fill(0);
  map.rowList.length = 0;
  tex.needsUpdate = true;
  // each fur vertex its texel
  for (const { mesh, from, n } of parts) {
    const A = mesh.geometry.attributes.aCtUv;
    if (!A) continue;
    for (let v = 0; v < n; v++) {
      const t = map.L.cellOf[from + v];
      A.array[v * 2] = t % N;
      A.array[v * 2 + 1] = Math.floor(t / N);
    }
    A.needsUpdate = true;
  }
  // a beast's hide: its kind's texel attribute (once a kind and a size), its own copy of the hide's material
  if (hide) {
    const K = F.T;
    if (K.ctUv?.N !== N) {
      const A = new THREE.BufferAttribute(new Float32Array(hide.attributes.position.count * 2), 2);
      for (let v = 0; v < A.count; v++) {
        const t = map.L.cellOf[v];
        A.array[v * 2] = t % N;
        A.array[v * 2 + 1] = Math.floor(t / N);
      }
      for (const g of K.lods) g.setAttribute('aCtUv', A);
      K.ctUv = { N, A };
    }
    // (an animal's hide of its own groom, WP-GROOM2 render/beasts.js setBeastGroom: its levels take the kind's texels too)
    for (const g of F.lods ?? []) if (g.attributes.aCtUv !== K.ctUv.A) g.setAttribute('aCtUv', K.ctUv.A);
    const mesh = F.merged?.find((m) => m.material === K.hideMat);
    if (mesh) {
      const mat = copyPatches(K.hideMat, K.hideMat.clone());
      mat.userData = { ...K.hideMat.userData, coatU: coatUniforms() };
      mesh.material = mat;
      F.coatHide = { mesh, own: K.hideMat, mat };
    }
  }
  // an ape's or a monkey's coat: its kind's layout, its skin's and hair's texels, its own copy of the coat
  if (ape) {
    const K = F.T;
    if (K.ctKey?.N !== N || K.ctKey.src !== ape) K.ctKey = { N, src: ape };
    apeTexels(F, map);
    const own = F.mesh.material;
    const mat = copyPatches(own, own.clone());
    mat.userData = { ...own.userData, coatU: coatUniforms() };
    F.coatMat = mat;
    F.coatApe = { own };
    F.mesh.material = mat;
    if (F.fur) F.fur.material = mat;
  }
  for (const U of furUniforms(F)) {
    U.uCt.value = tex;
    U.uCtOn.value.set(1, N, 0, 0);
  }
  F.coatTrace = { map, tex, data, N, version: map.version, uploads: 0, relinkT: 0 };
  return F.coatTrace;
}

/** Stepped by dt; uploaded when it changed. → the map. */
export function stepCoat(F, dt) {
  const T = F.coatTrace;
  if (!T) return null;
  T.map.step(dt);
  // (an ape's level changed: that level's skin and hair their texels)
  if (F.coatApe) apeTexels(F, T.map);
  if (T.map.version !== T.version) {
    T.version = T.map.version;
    T.map.encode(T.data);
    for (const r of T.map.rowList) T.map.rows[r] = 0;
    T.map.rowList.length = 0;
    T.tex.needsUpdate = true;
    T.uploads++;
  }
  return T.map;
}

/** Its map off its fur (its one value drawn again). → the map. */
export function detachCoat(F) {
  const T = F.coatTrace;
  if (!T) return null;
  F.coatTrace = null;
  for (const U of furUniforms(F)) {
    U.uCt.value = CT_BLANK;
    U.uCtOn.value.set(0, 1, 0, 0);
  }
  // (an ape's coat: its kind's shared material again)
  if (F.coatApe) {
    F.mesh.material = F.coatApe.own;
    if (F.fur) F.fur.material = F.coatApe.own;
    F.coatMat.dispose();
    F.coatMat = F.coatApe = null;
  }
  // (a beast's hide: the kind's shared material again)
  if (F.coatHide) {
    F.coatHide.mesh.material = F.coatHide.own;
    F.coatHide.mat.dispose();
    F.coatHide = null;
  }
  T.tex.dispose();
  return T.map;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _S = new THREE.Matrix4(), _ab = new THREE.Vector3();
/**
 * An ape's points (its root's frame, as posed) into its rest frame, where its coat's map is laid out (its skin is
 * sculpted in a T-pose): through the bone nearest the first of them (the nearest of its bones' segments, parent to
 * child: F.R.list), its skinning undone. pts: [x, y, z] arrays (undefined kept). → the same, in its rest frame.
 */
export function apeToRest(F, pts) {
  const ref = pts.find(Boolean);
  const bones = F.skeleton?.bones;
  if (!ref || !bones?.length) return pts;
  _inv.copy(F.root.matrixWorld).invert();
  const at = (i, v) => v.setFromMatrixPosition(bones[i].matrixWorld).applyMatrix4(_inv);
  _q.set(ref[0], ref[1], ref[2]);
  let best = Infinity, k = 0;
  for (const { i, p } of F.R?.list ?? bones.map((_, i) => ({ i, p: -1 }))) {
    at(i, _b);
    let d;
    if (p >= 0) {
      at(p, _a);
      _ab.subVectors(_b, _a);
      const L2 = _ab.lengthSq();
      const t = L2 > 1e-9 ? Math.max(0, Math.min(1, _p.subVectors(_q, _a).dot(_ab) / L2)) : 0;
      d = _p.copy(_a).addScaledVector(_ab, t).distanceToSquared(_q);
    } else d = _b.distanceToSquared(_q);
    if (d < best) (best = d), (k = p >= 0 ? p : i);
  }
  // (its skinning: the root's inverse × the bone's world × its bind inverse; undone)
  _S.multiplyMatrices(_inv, bones[k].matrixWorld).multiply(F.skeleton.boneInverses[k]).invert();
  return pts.map((v) => (v ? _p.set(v[0], v[1], v[2]).applyMatrix4(_S).toArray() : v));
}

/** Its coat's values at a world point (its nearest texel): { wet, mud, snow, … } or null. */
export function coatAt(F, p) {
  const T = F.coatTrace;
  if (!T) return null;
  F.root.updateMatrixWorld(true);
  _p.set(p[0], p[1], p[2]).applyMatrix4(_inv.copy(F.root.matrixWorld).invert());
  const q = F.coatApe ? apeToRest(F, [[_p.x, _p.y, _p.z]])[0] : [_p.x, _p.y, _p.z];
  return T.map.read(T.map.texelAt(q));
}

export class CoatTraceFx {
  constructor() {
    this.held = new Set();
    this.stats = { maps: 0, near: 0, texels: 0, uploads: 0, drips: 0, ms: 0, freed: 0 };
  }

  /**
   * list: [{ a (the creature), F (its figure), st (its weather: sim/bodyWeather.js createCreatureWeather), d (m to
   * the camera), env (its weather's last sample), height (its back's, m), always }]; o: { drips (a BodyDrips),
   * parent (their frame), quality }.
   */
  update(dt, list, o = {}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const S = this.stats;
    S.near = S.texels = 0;
    const q = o.quality ?? traceQuality();
    const tiers = traceTiers(list.map((x) => x.d), q, list.map((x, i) => (x.always ? i : -1)).filter((i) => i >= 0));
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const x = list[i], F = x.F;
      if (!F?.root) continue;
      if (tiers[i] !== 2) {
        if (x.a?.splats?.length) x.a.splats.length = 0;
        continue;
      }
      // (the figure pool hands figures on: another creature's map is its own)
      if (F.coatTrace && F.coatTrace.owner !== (x.st ?? null)) this.free(F, F.coatTrace.owner);
      if (!F.coatTrace && !attachCoat(F, { N: Math.min(64, Math.max(16, q.N >= 128 ? 64 : 48)), st: x.st })) continue;
      F.coatTrace.owner = x.st ?? null;
      seen.add(F);
      this.held.add(F);
      S.near++;
      const T = F.coatTrace;
      // (which way is down now: once a second, as it moves, lies down, swims)
      if ((T.relinkT += dt) > 1) {
        T.relinkT = 0;
        F.root.updateMatrixWorld(true);
        relink(T.map.L, F.root.matrixWorld.elements);
      }
      feedCoat(T.map, x.env ?? null, x.st ?? null, dt, { height: x.height, ground: x.a?.p?.[1] ?? 0, speed: x.speed ?? 0, splats: this.splatsOf(F, x.a) });
      const map = stepCoat(F, dt);
      S.texels += map.cost.texels;
      map.cost.texels = 0;
      if (map.drips.length && o.drips) this.dripsOff(F, map, o.drips, o.parent, x.a?.p?.[1] ?? 0);
      map.drips.length = 0;
    }
    for (const F of this.held) if (!seen.has(F)) this.free(F, F.coatTrace?.owner ?? null);
    S.maps = this.held.size;
    S.uploads = [...this.held].reduce((s, F) => s + (F.coatTrace?.uploads ?? 0), 0);
    S.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    return S;
  }

  /** What was thrown at it (a.splats: from, at in the world) into its own frame. */
  splatsOf(F, a) {
    if (!a?.splats?.length) return null;
    F.root.updateMatrixWorld(true);
    _inv.copy(F.root.matrixWorld).invert();
    const loc = (v) => (v ? _p.set(v[0], v[1], v[2]).applyMatrix4(_inv).toArray() : undefined);
    return a.splats.splice(0).map((s) => {
      let P = [loc(s.from), loc(s.at), loc(s.p)];
      // (an ape's coat is laid out on its rest skin: the throw through the bone it hits, as it was at rest)
      if (F.coatApe) P = apeToRest(F, [P[1] ?? P[2], ...P]).slice(1);
      return { ...s, from: P[0], at: P[1], p: P[2] };
    });
  }

  /** The drops off it where a run left it (its belly, its chin, a paw), falling to its feet. */
  dripsOff(F, map, drips, parent, floor) {
    for (const d of map.drips) {
      if (d.a < 0.003) continue;
      _p.set(d.p[0], d.p[1], d.p[2]).applyMatrix4(F.root.matrixWorld);
      if (parent) parent.worldToLocal(_p);
      const col = d.col ? [d.col[0] ** 2.2 * 0.8, d.col[1] ** 2.2 * 0.8, d.col[2] ** 2.2 * 0.8] : null;
      if (drips.spawn([_p.x, _p.y, _p.z], [0, -0.15, 0], floor, 0.007 + Math.min(0.012, d.a * 0.08), 1.4, col ? 0.9 : 0.6, 1, col)) this.stats.drips++;
    }
  }

  /** Its map freed: what it had left on its one value (the most of each). */
  free(F, st) {
    const map = detachCoat(F);
    this.held.delete(F);
    this.stats.freed++;
    if (!map || !st) return;
    const f = foldCoat(map);
    st.wet = Math.max(st.wet ?? 0, f.wet);
    st.snow = Math.max(st.snow ?? 0, f.snow);
    st.mud = Math.max(st.mud ?? 0, f.mud);
    if (st.wx) (st.wx.wet = Math.max(st.wet, 0.7 * st.mud)), (st.wx.snow = st.snow);
    st.version = (st.version ?? 0) + 1;
  }

  clear() {
    for (const F of this.held) detachCoat(F);
    this.held.clear();
  }
}

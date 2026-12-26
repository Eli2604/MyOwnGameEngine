import * as THREE from 'three';
import KIT_FIT from '../files/rules/kitFit.json' with { type: 'json' };

/**
 * The kit fitted to his sculpted body as drawn (FEAT-257, WP-FIT3): what hangs rigid on a bone of his trunk or legs (the knife's leg strap, a rope coil across his chest, a disc on a breastplate, a pouch) was placed for the
 * average man, and on the sculpted builds went into him by up to 4 cm (0.4–3.1 % of its vertices). Fitted as his
 * garments are (sim/clothDrape.js fitDrapes), but rigid: each piece by its own transform, its geometry untouched and
 * shared unless it is laid on him (src/files/rules/kitFit.json):
 *
 *  - his surface where he is drawn now: his body (skinned), his garments, his ICT head; each vertex's nearest point of
 *    it within `reach` and how far out from it along its normal;
 *  - a piece that goes round him (the normals of his surface under it point every way, their mean under `wrap`: a strap
 *    round the thigh, a coil round the chest) laid on him as a garment is: a copy of its geometry, each vertex out
 *    along his skin by the most any vertex within `conform` of it lacks (the strap's section moves as one);
 *  - any other (a pouch, a canteen) pushed out along his skin whole, a few passes, till every vertex is `gap` clear,
 *    at most `maxMove`;
 *  - its place and geometry as put kept (userData.kitFitAt), so a fit again (another build, his garments fitted again)
 *    starts from them; put back by unfitKit.
 *
 *   fitKit(fig, surfaces) → { pieces, moved, conformed, worst (m: the deepest left) }   unfitKit(fig)   kitPieces(fig)
 */
export const KIT_FIT_RULES = KIT_FIT;
const SKIP = new RegExp(KIT_FIT.skip, 'i');
const BONES = new Set(KIT_FIT.bones);
const SKINNED = new RegExp(KIT_FIT.skinned);

/** The bone a piece hangs on (its nearest bone above it), or null. */
function boneOf(o) {
  for (let p = o.parent; p; p = p.parent) if (p.isBone) return p;
  return null;
}
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

/** The pieces of his kit that are fitted: rigid meshes on his trunk's and legs' bones, shown, not his weapons, hair or body. */
export function kitPieces(fig, skip = []) {
  const out = [];
  const not = new Set(skip);
  for (const [m] of fig.lod ?? []) not.add(m);
  fig.group?.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || not.has(o) || !o.geometry?.attributes?.position?.count) return;
    // (not his hair, his beard and body parts (aId), his garments; a kit garment skinned to his bones (a linothorax, a
    // lorica) is laid on him as it is skinned)
    if (o.userData.cloth || o.userData.hair || o.geometry.attributes.aId) return;
    if (SKIP.test(o.name ?? '') || SKIP.test(o.parent?.name ?? '')) return;
    const skinned = o.isSkinnedMesh && !o.isRigidSkin;
    // (skinned: only his kit merged onto his bones (operator/kitGear.js 'kit'), not his eyes, teeth or anything else so drawn)
    if (skinned && !SKINNED.test(o.name ?? '')) return;
    const b = boneOf(o);
    if ((!skinned && (!b || !BONES.has(b.name))) || !shown(o)) return;
    out.push(o);
  });
  return out;
}

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _m3 = new THREE.Matrix3();
/** A vertex where it is drawn (the mesh's frame): skinned only while its geometry has its skin (a geometry filled in place may be without it for a moment: three's bone transform would read a missing attribute). */
function vertexAt(m, i, t) {
  const at = m.geometry.attributes;
  return m.isSkinnedMesh && at.skinIndex && at.skinWeight && m.skeleton ? m.getVertexPosition(i, t) : t.fromBufferAttribute(at.position, i);
}
/** A mesh's surface where it is drawn now (world): positions and normals (a skinned mesh's normal turned by its strongest bone). */
function surfaceOf(m, P, N) {
  const g = m.geometry, n = g.attributes.position.count, na = g.attributes.normal;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const skinned = m.isSkinnedMesh && si && sw && m.skeleton;
  const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  for (let i = 0; i < n; i++) {
    vertexAt(m, i, _v);
    _v.applyMatrix4(m.matrixWorld);
    P.push(_v.x, _v.y, _v.z);
    if (!na) {
      N.push(0, 1, 0);
      continue;
    }
    _n.fromBufferAttribute(na, i);
    if (skinned) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
      const b = si.getComponent(i, best), bone = m.skeleton.bones[b];
      if (bone) _n.applyMatrix3(_m3.setFromMatrix4(_m.multiplyMatrices(bone.matrixWorld, m.skeleton.boneInverses[b])));
    } else _n.applyMatrix3(nm);
    _n.normalize();
    N.push(_n.x, _n.y, _n.z);
  }
}
/** His surface hashed by place (cells of reach / 2): the nearest point to (x, y, z) within reach → its index or -1. */
function surfaceGrid(P) {
  const C = KIT_FIT.reach / 2, H = new Map();
  const key = (x, y, z) => ((Math.floor(x / C) + 4096) * 8192 + (Math.floor(y / C) + 4096)) * 8192 + (Math.floor(z / C) + 4096);
  for (let i = 0; i < P.length / 3; i++) {
    const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const L = H.get(k);
    if (L) L.push(i);
    else H.set(k, [i]);
  }
  return (x, y, z) => {
    let best = -1, bd = KIT_FIT.reach * KIT_FIT.reach;
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let c = -2; c <= 2; c++) {
          const L = H.get(((cx + a + 4096) * 8192 + (cy + b + 4096)) * 8192 + (cz + c + 4096));
          if (!L) continue;
          for (const j of L) {
            const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2;
            if (d < bd) (bd = d), (best = j);
          }
        }
    return best;
  };
}

/** A skinned mesh's vertex's skin (bind space to its mesh's space as posed now): its bones' blend. */
const _s = new THREE.Matrix4(), _sk = new THREE.Matrix4(), _b = new THREE.Matrix4();
function skinAt(m, i) {
  const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, S = m.skeleton;
  _sk.multiplyScalar(0);
  const e = _sk.elements;
  for (let k = 0; k < 4; k++) {
    const wt = sw.getComponent(i, k);
    if (!wt) continue;
    const b = si.getComponent(i, k);
    _b.multiplyMatrices(S.bones[b].matrixWorld, S.boneInverses[b]);
    for (let q = 0; q < 16; q++) e[q] += _b.elements[q] * wt;
  }
  return _sk.premultiply(m.bindMatrixInverse).multiply(m.bindMatrix);
}
/** A piece as it was put (before any fit): its place and its own geometry (a conformed copy dropped). */
function putBack(o) {
  const A = o.userData.kitFitAt;
  if (!A) return;
  o.position.copy(A.p);
  if (A.geo && o.geometry !== A.geo) {
    o.geometry.dispose();
    o.geometry = A.geo;
  }
  o.updateMatrixWorld(true);
}
/** Every piece of his kit back as it was put. */
export function unfitKit(fig) {
  fig.group?.traverse((o) => o.userData?.kitFitAt && putBack(o));
}

/**
 * His kit's pieces fitted to the surfaces given (his body, his garments, his ICT head: meshes drawn now). → { pieces,
 * moved (pieces moved), conformed (pieces laid on him), worst (m: the deepest a vertex is still in, past gap) }.
 */
export function fitKit(fig, surfaces, pieces = kitPieces(fig, surfaces)) {
  const R = KIT_FIT, res = { pieces: pieces.length, moved: 0, conformed: 0, worst: 0 };
  if (!pieces.length || !surfaces.length) return res;
  fig.group.updateMatrixWorld(true);
  fig.skel?.update?.();
  const P = [], N = [];
  for (const s of surfaces) if (s?.geometry?.attributes?.position) surfaceOf(s, P, N);
  if (!P.length) return res;
  const near = surfaceGrid(P);
  const o = new THREE.Vector3(), w = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const m of pieces) {
    m.userData.kitFitAt ??= { p: m.position.clone(), geo: m.geometry };
    putBack(m);
    const pos = m.geometry.attributes.position, n = pos.count;
    const skinned = m.isSkinnedMesh && !m.isRigidSkin;
    const W = new Float32Array(n * 3), J = new Int32Array(n), D = new Float32Array(n);
    /** each vertex where it is (world), its nearest point of his surface (J: -1 none) and how far out from it (D) */
    const measure = () => {
      let sx = 0, sy = 0, sz = 0, cnt = 0, worst = 0;
      for (let i = 0; i < n; i++) {
        (skinned ? vertexAt(m, i, w) : w.fromBufferAttribute(pos, i)).applyMatrix4(m.matrixWorld).toArray(W, i * 3);
        const j = (J[i] = near(w.x, w.y, w.z));
        if (j < 0) continue;
        const nx = N[j * 3], ny = N[j * 3 + 1], nz = N[j * 3 + 2];
        (sx += nx), (sy += ny), (sz += nz), cnt++;
        D[i] = (w.x - P[j * 3]) * nx + (w.y - P[j * 3 + 1]) * ny + (w.z - P[j * 3 + 2]) * nz;
        worst = Math.max(worst, R.gap - D[i]);
      }
      return { worst, spread: cnt ? Math.hypot(sx, sy, sz) / cnt : 1 };
    };
    let { worst, spread } = measure();
    if (worst <= 0) continue;
    if (skinned || spread < R.wrap) {
      // round him (a strap round the thigh, a coil round the chest): laid on him as a garment is, each vertex out by the
      // most any vertex within `conform` of it lacks (so the strap's section moves as one), along his skin under it
      const G = m.geometry.clone(), gp = G.attributes.position;
      const out = new Float32Array(n * 3);
      // (the vertices that lack, hashed by place: the ones within conform of a vertex)
      const C = R.conform, H = new Map(), hk = (x, y, z) => ((Math.floor(x / C) + 4096) * 8192 + (Math.floor(y / C) + 4096)) * 8192 + (Math.floor(z / C) + 4096);
      for (let k = 0; k < n; k++) {
        if (J[k] < 0 || D[k] >= R.gap) continue;
        const key = hk(W[k * 3], W[k * 3 + 1], W[k * 3 + 2]);
        const L = H.get(key);
        if (L) L.push(k);
        else H.set(key, [k]);
      }
      const found = [];
      const mine = (x, y, z) => {
        found.length = 0;
        const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          const L = H.get(((cx + a + 4096) * 8192 + (cy + b + 4096)) * 8192 + (cz + c + 4096));
          if (L) for (const k of L) found.push(k);
        }
        return found;
      };
      for (let i = 0; i < n; i++) {
        if (J[i] < 0) continue;
        let need = 0;
        const x = W[i * 3], y = W[i * 3 + 1], z = W[i * 3 + 2];
        for (const k of mine(x, y, z)) {
          if (J[k] < 0 || R.gap - D[k] <= need) continue;
          if ((W[k * 3] - x) ** 2 + (W[k * 3 + 1] - y) ** 2 + (W[k * 3 + 2] - z) ** 2 < R.conform * R.conform) need = R.gap - D[k];
        }
        need = Math.min(need, R.maxMove);
        const j = J[i];
        (out[i * 3] = N[j * 3] * need), (out[i * 3 + 1] = N[j * 3 + 1] * need), (out[i * 3 + 2] = N[j * 3 + 2] * need);
      }
      inv.copy(m.matrixWorld).invert();
      for (let i = 0; i < n; i++) {
        if (!skinned) {
          w.set(W[i * 3] + out[i * 3], W[i * 3 + 1] + out[i * 3 + 1], W[i * 3 + 2] + out[i * 3 + 2]).applyMatrix4(inv);
          gp.setXYZ(i, w.x, w.y, w.z);
          continue;
        }
        // (skinned: the push taken back through its skin to its bind pose, by the vertex's blend of bones)
        if (!out[i * 3] && !out[i * 3 + 1] && !out[i * 3 + 2]) continue;
        w.set(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]).transformDirection(inv).multiplyScalar(Math.hypot(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]));
        w.applyMatrix4(_s.copy(skinAt(m, i)).invert().setPosition(0, 0, 0));
        gp.setXYZ(i, gp.getX(i) + w.x, gp.getY(i) + w.y, gp.getZ(i) + w.z);
      }
      G.computeVertexNormals();
      G.computeBoundingSphere();
      G.computeBoundingBox();
      m.geometry = G;
      res.conformed++;
    } else {
      // on him (a pouch, a canteen, a disc): pushed out along his skin, a few passes, at most maxMove
      const moveBy = new THREE.Vector3();
      for (let pass = 0; pass < R.passes && worst > 0; pass++) {
        const dir = new THREE.Vector3();
        for (let i = 0; i < n; i++) {
          const e = R.gap - D[i], j = J[i];
          if (j >= 0 && e > 0) dir.x += e * N[j * 3], (dir.y += e * N[j * 3 + 1]), (dir.z += e * N[j * 3 + 2]);
        }
        if (dir.lengthSq() < 1e-12) break;
        dir.normalize();
        let a = 0;
        for (let i = 0; i < n; i++) {
          const e = R.gap - D[i], j = J[i];
          if (j >= 0 && e > 0) a = Math.max(a, e / Math.max(0.3, dir.x * N[j * 3] + dir.y * N[j * 3 + 1] + dir.z * N[j * 3 + 2]));
        }
        const t = dir.multiplyScalar(a);
        if (moveBy.clone().add(t).length() > R.maxMove) t.setLength(Math.max(0, R.maxMove - moveBy.length()));
        if (t.lengthSq() < 1e-10) break;
        moveBy.add(t);
        m.getWorldPosition(o).add(t);
        m.parent.worldToLocal(o);
        m.position.copy(o);
        m.updateMatrixWorld(true);
        worst = measure().worst;
      }
      if (moveBy.lengthSq() > 0) res.moved++;
    }
    res.worst = Math.max(res.worst, worst);
  }
  return res;
}

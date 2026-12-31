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
const ICT_BONES = new Set(KIT_FIT.ictBones);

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
/**
 * A mesh's surface where it is drawn now (world): positions and normals (a skinned mesh's normal turned by its strongest
 * bone). His ICT head (named ictHead): only its vertices whose strongest bone is one of kitFit.json ictBones (the foot of
 * its neck, skinned as his chest, lies inside him; WP-FIT5).
 */
function surfaceOf(m, P, N) {
  const g = m.geometry, n = g.attributes.position.count, na = g.attributes.normal;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const skinned = m.isSkinnedMesh && si && sw && m.skeleton;
  const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  const ict = m.name === 'ictHead' && skinned;
  for (let i = 0; i < n; i++) {
    if (ict) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
      if (!ICT_BONES.has(m.skeleton.bones[si.getComponent(i, best)]?.name)) continue;
    }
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
/**
 * His surfaces hashed by place (cells of reach / 2), each apart (ranges: [from, to) of P's points a surface): the point
 * (x, y, z) is deepest in, of each surface's nearest within reach → its index or -1. (WP-FIT5: the nearest of all had
 * decided; a necklace between his ICT neck and his painted body's under it was read as out of the one it was nearest,
 * inside the other, and laid no further out.)
 */
function surfaceGrid(P, N, ranges = [[0, P.length / 3]]) {
  const C = KIT_FIT.reach / 2;
  const key = (x, y, z) => ((Math.floor(x / C) + 4096) * 8192 + (Math.floor(y / C) + 4096)) * 8192 + (Math.floor(z / C) + 4096);
  const Hs = ranges.map(([from, to]) => {
    const H = new Map();
    for (let i = from; i < to; i++) {
      const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      const L = H.get(k);
      if (L) L.push(i);
      else H.set(k, [i]);
    }
    return H;
  });
  return (x, y, z) => {
    let out = -1, od = Infinity;
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
    for (const H of Hs) {
      let best = -1, bd = KIT_FIT.reach * KIT_FIT.reach;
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
      if (best < 0) continue;
      const D = (x - P[best * 3]) * N[best * 3] + (y - P[best * 3 + 1]) * N[best * 3 + 1] + (z - P[best * 3 + 2]) * N[best * 3 + 2];
      if (D < od) (od = D), (out = best);
    }
    return out;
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
  const ranges = [];
  for (const s of surfaces) {
    if (!s?.geometry?.attributes?.position) continue;
    const from = P.length / 3;
    surfaceOf(s, P, N);
    if (P.length / 3 > from) ranges.push([from, P.length / 3]);
  }
  if (!P.length) return res;
  const near = surfaceGrid(P, N, ranges);
  const o = new THREE.Vector3(), w = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const m of pieces) {
    m.userData.kitFitAt ??= { p: m.position.clone(), geo: m.geometry };
    putBack(m);
    let pos = m.geometry.attributes.position;
    const n = pos.count;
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
      // (laid on him again from where the last pass left it, up to passes times: WP-FIT5, a necklace on a man in his painted
      // clothes, his neck and chest's normals parting under it, still 3 cm in after one)
      for (let pass = 0; pass < R.passes && worst > 0; pass++) {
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
      if (m.geometry !== m.userData.kitFitAt.geo) m.geometry.dispose();
      m.geometry = G;
      pos = G.attributes.position;
      m.updateMatrixWorld(true);
      ({ worst } = measure());
      }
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
/**
 * His kit fitted when he wears no clothes by patterns (WP-FIT5, FEAT-257; kitFit.json bare): the fit ran only in his
 * ClothRig, with his bare body under garments, so a man in his painted clothes (or bare, nothing by patterns) kept his
 * pieces where they were placed for the average man. From operator/rig.js each frame while he is near (fig.detail):
 * his body as drawn and his ICT head, the same fit; again only when his pieces or those surfaces change.
 */
export function kitBare(fig) {
  if (!fig.detail || fig.cloth?.items?.length) return null;
  if (fig.kitBareKey != null && (fig.kitBareTick = (fig.kitBareTick ?? 0) + 1) % KIT_FIT.every) return fig.kitBareFit;
  const body = fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0];
  if (!body?.geometry?.attributes?.position) return null;
  const surf = [body];
  const ict = fig.ictOn ? fig.ictMesh : null;
  if (ict?.visible && ict.geometry?.attributes?.position?.count) surf.push(ict);
  const pieces = kitPieces(fig, surf);
  const key = pieces.map((m) => m.id).join(',') + '|' + surf.map((m) => m.geometry.id).join(',');
  if (key === fig.kitBareKey) return fig.kitBareFit;
  fig.kitBareKey = key;
  return (fig.kitBareFit = fitKit(fig, surf, pieces));
}

/* ---------- his hair laid on his clothes (WP-FIT5, FEAT-257) ---------- */
export const HAIR_FIT = KIT_FIT.hair;
const HAIR_KINDS = new Set(HAIR_FIT.kinds);

/** The vertices on a mesh's open edges (an edge of one triangle): kept per geometry. */
const BORDER = new WeakMap();
function borderOf(g) {
  let B = BORDER.get(g);
  if (B) return B;
  const I = g.index?.array, n = g.attributes.position.count;
  B = new Uint8Array(n);
  if (I) {
    const E = new Map();
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[t + e], b = I[t + ((e + 1) % 3)], k = a < b ? a * n + b : b * n + a;
        E.set(k, (E.get(k) ?? 0) + 1);
      }
    for (const [k, c] of E) if (c === 1) (B[Math.floor(k / n)] = 1), (B[k % n] = 1);
  }
  BORDER.set(g, B);
  return B;
}

/**
 * His hair's meshes the fit lays on his clothes: the kinds of HAIR_FIT, drawn now or not (the cards hidden at one level
 * and the strands at another: fitted once, not again each time his level of detail turns one on).
 */
export function hairPieces(fig) {
  return (fig.hair?.meshes ?? []).filter((m) => m?.isMesh && HAIR_KINDS.has(m.userData?.hair) && m.geometry?.attributes?.position?.count);
}
/** A hair mesh as it was before the fit (its own geometry, or its positions less the push where they are its own). */
function hairBack(m) {
  const S = m.userData.hairFit;
  if (!S) return;
  if (S.own) {
    // (the beard's cards: their positions its own, written each frame by beardFollow and the push added after)
    if (m.geometry === S.geo && S.off) {
      const a = m.geometry.attributes.position, A = a.array;
      for (let i = 0; i < Math.min(A.length, S.off.length); i++) A[i] -= S.off[i];
      a.needsUpdate = true;
    }
  } else if (S.src) {
    // (its geometry made again by his hair meanwhile (another head, another level): the fit's own let go all the same)
    if (m.geometry === S.geo) m.geometry = S.src;
    S.geo.dispose();
  }
  if (m.userData.src === S.geo && S.src) m.userData.src = S.src;
  m.userData.hairFit = null;
}
/** Every hair mesh of his as it was before the fit (his garments off, the fit's meshes gone). */
export function unfitHair(fig) {
  for (const m of fig.hairFitted ?? []) hairBack(m);
  fig.hairFitted = null;
}

/**
 * His hanging hair and long beard laid on his garments (HAIR_FIT): each hair vertex more than gap inside a garment as
 * drawn (over its face: the nearest of its vertices off its open edges within reach, and within tangent across its
 * normal) pushed out along that normal till gap out, the hair within conform round it by the push tapering to none;
 * the push taken back through its skin to its bind pose. garments: the garment meshes drawn now. → { meshes, moved
 * (vertices), worst (m: the deepest a vertex was in, past gap) }.
 */
export function fitHair(fig, garments, meshes = hairPieces(fig)) {
  const R = HAIR_FIT, res = { meshes: 0, moved: 0, worst: 0 };
  // (the meshes fitted before and gone now, or not drawn: put back)
  for (const m of fig.hairFitted ?? []) if (!meshes.includes(m)) hairBack(m);
  fig.hairFitted = new Set();
  if (!meshes.length || !garments.length) return res;
  fig.group.updateMatrixWorld(true);
  fig.skel?.update?.();
  // his garments' surface (their open edges left out: a collar's top), hashed by place in cells of reach
  const P = [], N = [];
  for (const g of garments) {
    if (!g?.geometry?.attributes?.position) continue;
    const p0 = P.length;
    surfaceOf(g, P, N);
    const B = borderOf(g.geometry);
    for (let i = 0; i < B.length; i++) if (B[i]) P[p0 + i * 3 + 1] = NaN;
  }
  const C = R.reach, h = C / 2, H = new Map(), key = (x, y, z) => ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (Number.isNaN(y)) continue;
    (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)), (z1 = Math.max(z1, z));
    const k = key(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h));
    const L = H.get(k);
    if (L) L.push(i);
    else H.set(k, [i]);
  }
  if (!H.size) return res;
  // (the cells within reach in order of how near a point in them can be: the search stops at the first that cannot beat
  // the nearest found)
  const OFF = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) OFF.push([a, b, c, ((Math.max(0, Math.abs(a) - 1) ** 2 + Math.max(0, Math.abs(b) - 1) ** 2 + Math.max(0, Math.abs(c) - 1) ** 2) * h * h)]);
  OFF.sort((p, q) => p[3] - q[3]);
  // (the cells with a point of his garments within two cells: any other has none within reach)
  const REACH = new Set();
  for (const k of H.keys()) {
    const cz = (k % 8192) - 4096, cy = (Math.floor(k / 8192) % 8192) - 4096, cx = Math.floor(k / 8192 / 8192) - 4096;
    for (const [a, b, c] of OFF) REACH.add(key(cx + a, cy + b, cz + c));
  }
  const near = (x, y, z) => {
    let best = -1, bd = C * C;
    const cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
    if (!REACH.has(key(cx, cy, cz))) return -1;
    for (const [a, b, c, lo] of OFF) {
      if (lo >= bd) break;
      const L = H.get(key(cx + a, cy + b, cz + c));
      if (L)
        for (const j of L) {
          const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2;
          if (d < bd) (bd = d), (best = j);
        }
    }
    return best;
  };
  const w = new THREE.Vector3(), inv = new THREE.Matrix4(), CF = R.conform;
  for (const m of meshes) {
    hairBack(m);
    const g = m.geometry, n = g.attributes.position.count;
    const W = new Float32Array(n * 3), lack = new Float32Array(n), J = new Int32Array(n);
    // each vertex where it is drawn (world)
    const near0 = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      vertexAt(m, i, w).applyMatrix4(m.matrixWorld).toArray(W, i * 3);
      if (!(w.x < x0 - 2 * C || w.x > x1 + 2 * C || w.y < y0 - 2 * C || w.y > y1 + 2 * C || w.z < z0 - 2 * C || w.z > z1 + 2 * C)) near0[i] = 1;
    }
    const out = new Float32Array(n * 3), push = new Float32Array(n * 3), was = new Uint8Array(n);
    // a few passes (pushed out of a shirt, a strand may lie under the waistcoat over it)
    // (measured at every stride-th vertex, the rest take their cell's push; after the first pass only those just pushed)
    const look = new Uint8Array(n);
    for (let i = 0; i < n; i += R.stride) look[i] = near0[i];
    for (let pass = 0; pass < R.passes; pass++) {
    // how far each lacks of gap out of the garment over it
    const LK = [];
    lack.fill(0);
    J.fill(-1);
    for (let i = 0; i < n; i++) {
      if (!look[i]) continue;
      const x = W[i * 3], y = W[i * 3 + 1], z = W[i * 3 + 2];
      const j = near(x, y, z);
      if (j < 0) continue;
      const dx = x - P[j * 3], dy = y - P[j * 3 + 1], dz = z - P[j * 3 + 2];
      const d = dx * N[j * 3] + dy * N[j * 3 + 1] + dz * N[j * 3 + 2];
      if (d >= R.gap || dx * dx + dy * dy + dz * dz - d * d > R.tangent * R.tangent) continue;
      lack[i] = Math.min(R.maxMove, R.gap - d);
      J[i] = j;
      LK.push(i);
      if (pass === 0) res.worst = Math.max(res.worst, R.gap - d);
    }
    if (!LK.length) break;
    // the push spread round each: the most a vertex within conform lacks, tapering to none at conform, along its normal
    // (on a grid of cells cell (m): each cell the most of its own vertices, spread to the cells within conform tapering by
    // the distance between them; a hair vertex takes its cell's: a strand's 50 k vertices in a hand's width of each other)
    const CS = R.cell, CR = Math.ceil(CF / CS), src = new Map(), cellOf = (v) => Math.floor(v / CS);
    for (const i of LK) {
      const k = key(cellOf(W[i * 3]), cellOf(W[i * 3 + 1]), cellOf(W[i * 3 + 2]));
      const e = src.get(k);
      if (!e || lack[i] > lack[e]) src.set(k, i);
    }
    const NEED = new Map();
    for (const i of src.values()) {
      const cx = cellOf(W[i * 3]), cy = cellOf(W[i * 3 + 1]), cz = cellOf(W[i * 3 + 2]);
      for (let a = -CR; a <= CR; a++)
        for (let b = -CR; b <= CR; b++)
          for (let c = -CR; c <= CR; c++) {
            const dd = Math.hypot(a, b, c) * CS;
            if (dd >= CF) continue;
            const v = lack[i] * (1 - dd / CF), k = key(cx + a, cy + b, cz + c), e = NEED.get(k);
            if (!e || v > e[0]) NEED.set(k, [v, J[i]]);
          }
    }
    push.fill(0);
    for (let i = 0; i < n; i++) {
      if (!near0[i]) continue;
      const e = NEED.get(key(cellOf(W[i * 3]), cellOf(W[i * 3 + 1]), cellOf(W[i * 3 + 2])));
      // (its own lack where it is in, at least; along its own garment's normal there, else the cell's)
      const need = Math.max(lack[i], e ? e[0] : 0);
      if (!(need > 0)) continue;
      const j = J[i] >= 0 ? J[i] : e[1];
      (push[i * 3] = N[j * 3] * need), (push[i * 3 + 1] = N[j * 3 + 1] * need), (push[i * 3 + 2] = N[j * 3 + 2] * need);
      was[i] = 1;
    }
    for (let q = 0; q < n * 3; q++) (W[q] += push[q]), (out[q] += push[q]);
    for (let i = 0; i < n; i += R.stride) look[i] = look[i] && (push[i * 3] || push[i * 3 + 1] || push[i * 3 + 2]) ? 1 : 0;
    }
    let moved = 0;
    for (let i = 0; i < n; i++) moved += was[i];
    if (!moved) continue;
    // back through its skin to its bind pose (a skinned mesh: by the vertex's blend of bones)
    const skinned = m.isSkinnedMesh && g.attributes.skinIndex && g.attributes.skinWeight && m.skeleton;
    inv.copy(m.matrixWorld).invert();
    const off = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const L = Math.hypot(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
      if (!(L > 0)) continue;
      w.set(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]).transformDirection(inv).multiplyScalar(L);
      if (skinned) w.applyMatrix4(_s.copy(skinAt(m, i)).invert().setPosition(0, 0, 0));
      (off[i * 3] = w.x), (off[i * 3 + 1] = w.y), (off[i * 3 + 2] = w.z);
    }
    // the beard's cards' positions are their own (written each frame by beardFollow, the push added after it): pushed in
    // place; any other's geometry is the hair cache's, shared: a geometry of its own with its positions pushed, the rest
    // of its attributes shared
    const own = m.userData.hair === 'beardCards';
    let geo = g;
    if (own) {
      const a = g.attributes.position, A = a.array;
      for (let i = 0; i < off.length; i++) A[i] += off[i];
      a.needsUpdate = true;
    } else {
      geo = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) geo.setAttribute(k, a);
      const a = g.attributes.position, A = a.array.slice();
      for (let i = 0; i < off.length; i++) A[i] += off[i];
      geo.setAttribute('position', new THREE.BufferAttribute(A, a.itemSize, a.normalized));
      geo.setIndex(g.index);
      geo.drawRange = { ...g.drawRange };
      for (const gr of g.groups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
      geo.userData = g.userData;
      geo.boundingSphere = g.boundingSphere;
      geo.boundingBox = g.boundingBox;
      m.geometry = geo;
    }
    m.userData.hairFit = { own, src: own ? null : g, geo, off };
    fig.hairFitted.add(m);
    res.meshes++;
    res.moved += moved;
  }
  return res;
}

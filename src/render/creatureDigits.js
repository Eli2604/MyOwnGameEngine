import * as THREE from 'three';
import { rigRef } from '../rig/rigFiles.js';
import { prepared, poseCurl, lodOn, rungIndex } from '../rig/rigDetail.js';
import { LIVE } from './quality.js';
import RULES from '../files/rules/creatureDigits.json' with { type: 'json' };

/**
 * The creatures' digits posed up close (FEAT-202, WP-CREATUREDIGITS; docs/engine/people/body.md#the-creatures-digits-posed-up-close):
 * a dog's and a big cat's toes, a bird's toes and wing digits, a horse's and a deer's hoof, from the tables of their rig
 * files (animals.rig.json dog, parted, bird; horse.rig.json horse: scripts/kindDigits.mjs) by the same tools as the
 * human's fingers (rig/rigDetail.js poseCurl, lodOn: each digit's lod, the quality's figureLadder.digits lowering it).
 * The numbers that move them: src/files/rules/creatureDigits.json.
 *
 *   layPartDigits(F, ref, groups)   a body of parts' digits laid (before render/animals.js mergeCreature): a bone a joint
 *                                   under the part mesh nearest it, the part's vertices skinned to them (userData.digitSkin:
 *                                   two bones a vertex, blended across each joint); → the state, F.digits
 *   layQuadDigits(F, kind)          a dog's or a big cat's: its paws' toes and its dewclaws, its legs' places matched to its
 *                                   rig file's (render/dogs.js buildDog, render/animals.js buildParted)
 *   layBirdDigits(F)                a bird's toes on its toes' meshes, its wings' alula on a bone of its own over the hand
 *                                   panel's leading edge, the major digit on the feather rays (render/animals.js buildBird)
 *   hoofDigitTemplate(bones, geos)  a hoofed beast's pastern and coffin bones and its hide's and hooves' skin to them, once a
 *                                   template (render/beasts.js template)
 *   creatureRung(kind, dist)        its rung by its distance (the rules' rungs × the tier's creatureLod)
 *   stepDigits(F, rung, want, dt)   each frame after its pose: the live digits to want(id, digit) (smoothed), the chains held
 *                                   whole once nearer than the rules' wholeFarthest, at their bind past it (once)
 *   quadWant, birdWant, hoofWant    what each kind's digits want this frame
 *
 * Far off nothing is done a frame: the bones held at their bind (the meshes as they were made) and a key compared. The
 * alien's and the robot's figures and the dragon's wing (its own fingers posed by render/dragon.js) are not here.
 */
export const CREATURE_DIGITS = RULES;
/** What the digits cost (the animals' stats): creatures stepped, joints posed, ms. */
export const DIGIT_COST = { steps: 0, joints: 0, ms: 0, laid: 0 };

const RUNG = { close: 0, near: 1, figure: 2, crowd: 3 };
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/** Its rung (0 close … 3 crowd) by its distance from the eye: the rules' rungs of its kind × the tier's creatureLod; no eye: noEye. */
export function creatureRung(kind, dist) {
  if (dist == null || !Number.isFinite(dist)) return rungIndex(RULES.rungs.noEye, RUNG.figure);
  const R = RULES.rungs[kind] ?? RULES.rungs.dog, k = LIVE.creatureLod ?? 1;
  return dist < R.close * k ? RUNG.close : dist < R.near * k ? RUNG.near : dist < R.figure * k ? RUNG.figure : RUNG.crowd;
}
/** The quality's cap on the digits (render/quality.js figureLadder.digits, as the human's: 2 every joint, 1 the pose whole only, 0 none). */
export function digitCaps() {
  const d = LIVE.figureLadder?.digits ?? 2;
  return { digits: d >= 2 ? RUNG.crowd : -1, chains: d >= 1 ? RUNG.crowd : -1 };
}

/** A rig file's tables (normalized once), or null. */
function tables(ref) {
  const R = rigRef(ref)?.rig;
  return R?.digits ? { R, N: prepared(R) } : null;
}
/** p in the root's frame (the figure at rest). */
const rootPos = (o, rootInv, out = new THREE.Vector3()) => out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(rootInv);
/**
 * A figure's frame against its rig file's (its places × k + d, in the root's frame): from two of its parts at their rig
 * bones' places (pairs: [[rig bone, part], [rig bone, part]]). null when either is missing.
 */
export function frameOf(N, pairs, rootInv) {
  const [a, b] = pairs;
  const A = N.bones[a?.[0]]?.at, B = N.bones[b?.[0]]?.at;
  if (!A || !B || !a[1] || !b[1]) return null;
  const pa = rootPos(a[1], rootInv), pb = rootPos(b[1], rootInv);
  const lr = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) || 1;
  const k = pa.distanceTo(pb) / lr;
  return { k, d: pa.sub(new THREE.Vector3(...A).multiplyScalar(k)) };
}
/** The mesh (of these) nearest a point (root frame): by its box at rest, the smaller of two it is within. */
function nearestMesh(meshes, p, rootInv) {
  let best = null, bd = Infinity, bv = Infinity;
  for (const o of meshes) {
    const g = o.geometry;
    if (!g?.attributes?.position) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const box = g.boundingBox.clone().applyMatrix4(_m.multiplyMatrices(rootInv, o.matrixWorld));
    const d = box.distanceToPoint(p), s = box.getSize(_w), vol = s.x * s.y * s.z;
    if (d < bd - 1e-6 || (Math.abs(d - bd) <= 1e-6 && vol < bv)) (best = o), (bd = d), (bv = vol);
  }
  return best;
}
/** The distance from p to the segment a b and how far along it (unclamped, 0 at a, 1 at b). */
function segDist(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const L2 = abx * abx + aby * aby + abz * abz || 1e-12;
  const t = ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / L2;
  const c = Math.max(0, Math.min(1, t));
  return [Math.hypot(p.x - a.x - abx * c, p.y - a.y - aby * c, p.z - a.z - abz * c), t, Math.sqrt(L2)];
}

/**
 * A host mesh's vertices on its digits' bones: each within reach of a digit's bone that bone's, blended with the bone
 * before it (the host itself before the first) across the joint's plane. → { bones, a: Uint8Array(n × 2) (0 the host, j + 1
 * bones[j]), w: Float32Array(n × 2), count, any } (count: the vertices mostly off the host; any: one at least partly).
 */
export function skinToDigits(host, digits, rootInv, k = 1, o = RULES.skin) {
  const g = host.geometry, P = g.attributes.position, n = P.count;
  const H = new THREE.Matrix4().multiplyMatrices(rootInv, host.matrixWorld);
  const bones = [];
  const segs = [];
  for (const D of digits) {
    const base = bones.length;
    D.bones.forEach((b) => bones.push(b));
    for (let j = 0; j < D.P.length - 1; j++) segs.push({ a: D.P[j], b: D.P[j + 1], r: D.r[j], bone: base + j + 1, prev: j ? base + j : 0 });
  }
  const a = new Uint8Array(n * 2), w = new Float32Array(n * 2);
  let count = 0, any = false;
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(H);
    let best = null, bq = Infinity, bt = 0, bl = 1;
    for (const s of segs) {
      const [d, t, L] = segDist(_v, s.a, s.b);
      const reach = o.reach * s.r * k + o.pad * k;
      if (d < reach && d / reach < bq) (best = s), (bq = d / reach), (bt = t), (bl = L);
    }
    if (!best) {
      w[i * 2] = 1;
      continue;
    }
    // (across the joint at the segment's root: the bone before (or the part) behind it, this bone past it)
    const band = Math.max(1e-4, o.band * best.r * k);
    const on = ss(-band, band, bt * bl);
    a[i * 2] = best.prev;
    w[i * 2] = 1 - on;
    a[i * 2 + 1] = best.bone;
    w[i * 2 + 1] = on;
    if (on > 0.5) count++;
    if (on > 0) any = true;
  }
  return { bones, a, w, count, any };
}

/**
 * A body of parts' digits laid (at rest, before mergeCreature): groups [{ ids (digit ids), frame (frameOf), meshes (where
 * their vertices are), leg? (a tag the kind's want reads) }]. Each digit a chain of bones under the mesh nearest its root,
 * at its rig file's places; each such mesh's vertices skinned to its digits' bones (userData.digitSkin). → the state
 * (F.digits) or null when the rig has no digits.
 */
export function layPartDigits(F, ref, groups) {
  const T = tables(ref);
  if (!T) return null;
  F.root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  const S = { ref, R: T.R, N: T.N, digits: {}, ids: [], byHost: new Map(), cur: {}, key: null, posed: false, poses: new Map() };
  for (const G of groups) {
    if (!G.frame) continue;
    for (const id of G.ids) {
      const d = T.N.digits[id];
      if (!d?.joints.length) continue;
      const P = [...d.joints.map((j) => j.at), d.tip].map((p) => new THREE.Vector3(...p).multiplyScalar(G.frame.k).add(G.frame.d));
      // (its host by its middle: a bird's toes all start at one point)
      const mid = P.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / P.length);
      const host = nearestMesh(G.meshes, mid, rootInv);
      if (!host) continue;
      const Hm = new THREE.Matrix4().multiplyMatrices(rootInv, host.matrixWorld);
      const Hi = Hm.clone().invert();
      const flip = Hm.determinant() < 0 ? -1 : 1;
      const local = P.map((p) => p.clone().applyMatrix4(Hi));
      const bones = [];
      let parent = host;
      d.joints.forEach((j, k) => {
        const b = new THREE.Bone();
        b.name = j.name;
        b.position.copy(local[k]);
        if (k) b.position.sub(local[k - 1]);
        parent.add(b);
        parent = b;
        bones.push(b);
      });
      // (each hinge in the part's frame: the bones lie unturned in it)
      const lin = new THREE.Matrix3().setFromMatrix4(Hi);
      const axes = d.joints.map((_, k) => new THREE.Vector3(...(d.axes?.[k] ?? d.axis)).applyMatrix3(lin).normalize());
      const up = new THREE.Vector3(0, 1, 0).applyMatrix3(lin).normalize();
      const D = { id, d, host, bones, axes, up, flip, P, r: d.joints.map((j) => j.r), leg: G.leg ?? null, side: 0 };
      S.digits[id] = D;
      S.ids.push(id);
      if (!S.byHost.has(host)) S.byHost.set(host, []);
      S.byHost.get(host).push(D);
    }
  }
  // (a paw's toes' sides: each toe's root from the middle of its paw's, -1 … 1, for the spread under its weight)
  for (const list of S.byHost.values()) {
    const toes = list.filter((D) => D.d.role === 'toe');
    if (toes.length < 2) continue;
    const xs = toes.map((D) => D.P[0].x), mid = xs.reduce((s, x) => s + x, 0) / xs.length;
    const half = Math.max(...xs.map((x) => Math.abs(x - mid))) || 1;
    toes.forEach((D, i) => (D.side = (xs[i] - mid) / half));
  }
  // (the hosts' vertices on their digits' bones: render/animals.js mergeCreature draws them so)
  const k = groups.find((G) => G.frame)?.frame.k ?? 1;
  for (const [host, list] of S.byHost) {
    const sk = skinToDigits(host, list, rootInv, k);
    // (none on them (a dog's dewclaw: no shape of its own on the leg's mesh): its bones posed, the mesh as it was)
    if (sk.any) host.userData.digitSkin = sk;
    DIGIT_COST.laid += sk.count;
  }
  if (!S.ids.length) return null;
  F.digits = S;
  return S;
}

/** The mesh children of a part (its own meshes: a leg's lower part and its paw, a bird's foot's toes). */
const meshesOf = (o) => (o ? [...(o.isMesh ? [o] : []), ...o.children.filter((c) => c.isMesh && !c.isSkinnedMesh)] : []);

/**
 * A dog's or a big cat's paws' toes and its dewclaws (kind: 'dog' | 'cat', the rules' quad.refs): each leg's digits (its
 * rig file's, their parent its paw or its lower leg) laid on the meshes of its lower leg, its places matched by its top's
 * and its lower leg's (frameOf). → F.digits.
 */
export function layQuadDigits(F, kind) {
  const ref = RULES.quad.refs[kind];
  const T = ref ? tables(ref) : null;
  if (!T || !F.legs) return null;
  F.root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  const groups = Object.entries(F.legs).map(([leg, L]) => ({
    leg,
    ids: Object.keys(T.N.digits).filter((id) => T.N.digits[id].parent === leg + 'paw' || T.N.digits[id].parent === leg + 'low'),
    frame: frameOf(T.N, [[leg + 'top', L.top], [leg + 'low', L.low]], rootInv),
    meshes: meshesOf(L.low),
  }));
  const S = layPartDigits(F, ref, groups);
  if (S) S.kind = kind;
  return S;
}

/**
 * A bird's digits: its toes on its feet's toe meshes (each foot matched to the rig file's by its side), its wings' digits
 * on its hand panel (the alula a bone of its own over the panel's leading edge from the wrist; the major digit's joints the
 * feather rays nearest them, render/animals.js birdBones; the minor fused beside it). → F.digits.
 */
export function layBirdDigits(F) {
  const ref = RULES.bird.ref;
  const T = tables(ref);
  if (!T || !F.legs) return null;
  F.root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  const sideOf = (o) => (rootPos(o, rootInv).x >= 0 ? 'L' : 'R');
  const rigSide = (name) => ((T.N.bones[name]?.at?.[0] ?? 0) >= 0 ? 'L' : 'R');
  const groups = F.legs.map((l, i) => {
    const s = sideOf(l.hip);
    const hip = ['hipL', 'hipR'].find((n) => rigSide(n) === s), foot = ['footL', 'footR'].find((n) => rigSide(n) === s);
    return {
      leg: i,
      ids: Object.keys(T.N.digits).filter((id) => T.N.digits[id].parent === foot && T.N.digits[id].kind === 'toe'),
      frame: frameOf(T.N, [[hip, l.hip], [foot, l.foot]], rootInv),
      meshes: meshesOf(l.foot),
    };
  });
  const S = layPartDigits(F, ref, groups) ?? { ref, R: T.R, N: T.N, digits: {}, ids: [], byHost: new Map(), cur: {}, key: null, posed: false, poses: new Map() };
  S.kind = 'bird';
  // the wings: the alula's bone and its share of the panel; the major digit's joints on the rays (none in a penguin's
  // stiff flipper, its build's flipper: WP-SEABIRDS)
  for (const w of F.B?.flipper ? [] : F.wings ?? []) {
    if (!w.rays?.length || !w.handM?.userData?.vertexBones) continue;
    const s = sideOf(w.hand);
    const wrist = ['wristL', 'wristR'].find((n) => rigSide(n) === s), shoulder = ['shoulderL', 'shoulderR'].find((n) => rigSide(n) === s);
    const fr = frameOf(T.N, [[shoulder, w.shoulder], [wrist, w.hand]], rootInv);
    if (!fr) continue;
    const Hm = new THREE.Matrix4().multiplyMatrices(rootInv, w.handM.matrixWorld), Hi = Hm.clone().invert();
    const lin = new THREE.Matrix3().setFromMatrix4(Hi);
    const flip = Hm.determinant() < 0 ? -1 : 1;
    const at = (p) => new THREE.Vector3(...p).multiplyScalar(fr.k).add(fr.d).applyMatrix4(Hi);
    for (const id of Object.keys(T.N.digits).filter((x) => T.N.digits[x].parent === wrist)) {
      const d = T.N.digits[id];
      const axes = d.joints.map((_, k) => new THREE.Vector3(...(d.axes?.[k] ?? d.axis)).applyMatrix3(lin).normalize());
      let bones;
      if (d.role === 'alula') {
        // (a bone at its root, under the first ray; the panel's leading edge from the wrist out to alulaU of its span its own)
        const b = new THREE.Bone();
        b.name = d.joints[0].name;
        b.position.copy(at(d.joints[0].at)).sub(w.rays[0].position);
        w.rays[0].add(b);
        const VB = w.handM.userData.vertexBones, U = w.handM.geometry.attributes.uv;
        const j = VB.bones.length;
        VB.bones = [...VB.bones, b];
        let n = 0;
        for (let i = 0; i < U.count; i++) if (U.getX(i) <= RULES.bird.alulaU + 1e-6 && U.getY(i) <= RULES.bird.alulaV + 1e-6) (VB.of[i] = j), n++;
        DIGIT_COST.laid += n;
        bones = [b];
      } else if (d.role === 'major') {
        // (its joints the rays nearest their places along the span: a turn added to each, render/animals.js flexRays)
        bones = d.joints.map((jt) => {
          const x = Math.abs(at(jt.at).x);
          let bi = 0, bd = Infinity;
          w.rayX.forEach((rx, i) => Math.abs(Math.abs(rx) - x) < bd && ((bd = Math.abs(Math.abs(rx) - x)), (bi = i)));
          return w.rays[bi];
        });
      } else bones = d.joints.map(() => null); // (the minor digit: fused beside the major, no vertices of its own)
      S.digits[id] = { id, d, host: w.handM, bones, axes, up: null, flip, P: null, r: d.joints.map((x) => x.r), leg: null, side: 0, wing: w, add: d.role === 'major' };
      S.ids.push(id);
    }
  }
  if (!S.ids.length) return null;
  F.digits = S;
  return S;
}

/**
 * A hoofed beast's hoof bones and skin, once a template (render/beasts.js template): bones [{ name, parent, pos }] its
 * skeleton's (the figure's frame, bind at rest); geos { hide, plain }: { position, skinIndex, skinWeight } arrays. Each leg
 * (its digit in horse.rig.json: parent bone 3) gains the pastern and the coffin joint as bones under its bone 3, at the
 * table's places from the fetlock scaled by its cannon against the horse's; the vertices on bone 3 shared with them
 * across each joint's plane. → { bones (to add), digits: { leg: { id, names } }, skin: { hide, plain }: { skinIndex,
 * skinWeight } (new arrays) } or null.
 */
export function hoofDigitTemplate(bones, geos) {
  const T = tables(RULES.hoof.ref);
  if (!T) return null;
  const by = Object.fromEntries(bones.map((b, i) => [b.name, { ...b, i }]));
  const add = [];
  const legs = {};
  for (const [id, d] of Object.entries(T.N.digits)) {
    const leg = d.parent?.replace(/\d$/, '');
    const b3 = by[d.parent], b2 = by[leg + '2'];
    const r3 = T.N.bones[d.parent]?.at, r2 = T.N.bones[leg + '2']?.at;
    if (!b3 || !b2 || !r3 || !r2 || d.joints.length < 2) continue;
    const k = Math.hypot(b3.pos[0] - b2.pos[0], b3.pos[1] - b2.pos[1], b3.pos[2] - b2.pos[2]) / (Math.hypot(r3[0] - r2[0], r3[1] - r2[1], r3[2] - r2[2]) || 1);
    const at = (p) => [b3.pos[0] + (p[0] - d.joints[0].at[0]) * k, b3.pos[1] + (p[1] - d.joints[0].at[1]) * k, b3.pos[2] + (p[2] - d.joints[0].at[2]) * k];
    const P = [...d.joints.map((j) => at(j.at)), at(d.tip)];
    // (the first joint, the fetlock, is bone 3 itself; a bone for each joint after it)
    const names = [null];
    let parent = d.parent;
    for (let j = 1; j < d.joints.length; j++) {
      const name = d.parent + d.joints[j].name.replace(leg, '');
      add.push({ name, parent, pos: P[j] });
      names.push(name);
      parent = name;
    }
    legs[leg] = { id, names, i3: b3.i, P, r: d.joints.map((x) => x.r * k) };
  }
  if (!add.length) return null;
  const first = bones.length;
  add.forEach((b, i) => (b.index = first + i));
  const idx = Object.fromEntries(add.map((b) => [b.name, b.index]));
  const skin = {};
  for (const [key, G] of Object.entries(geos)) skin[key] = G ? hoofSkin(G, legs, idx) : null;
  return { bones: add, legs, skin };
}
/** One geometry's skin with the hooves' bones (a vertex on bone 3 shared with the pastern's and the coffin's). */
function hoofSkin(G, legs, idx) {
  const P = G.position, SI = Uint16Array.from(G.skinIndex), SW = Float32Array.from(G.skinWeight), n = P.length / 3;
  const L = Object.values(legs);
  const p = new THREE.Vector3(), A = [0, 1, 2].map(() => new THREE.Vector3());
  let moved = 0;
  for (let v = 0; v < n; v++) {
    for (const leg of L) {
      let s3 = -1;
      for (let s = 0; s < 4; s++) if (SI[v * 4 + s] === leg.i3 && SW[v * 4 + s] > 0) s3 = s;
      if (s3 < 0) continue;
      p.set(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      // (past each joint by its plane: the bisector of the bones meeting there)
      const share = [1];
      for (let j = 1; j < leg.names.length; j++) {
        const a = A[0].fromArray(leg.P[j - 1]), b = A[1].fromArray(leg.P[j]), c = A[2].fromArray(leg.P[j + 1]);
        const u = new THREE.Vector3().subVectors(b, a).normalize().add(new THREE.Vector3().subVectors(c, b).normalize()).normalize();
        const band = Math.max(1e-4, RULES.hoof.band * leg.r[j]);
        share.push(ss(-band, band, p.clone().sub(b).dot(u)));
      }
      // (how far past each joint, never more past a later joint than an earlier one: bone j's share what is past its joint
      // and not past the next)
      const past = [1];
      for (let j = 1; j < share.length; j++) past.push(Math.min(past[j - 1], share[j]));
      past.push(0);
      const parts = share.map((_, j) => past[j] - past[j + 1]);
      if (parts[0] > 0.999) break;
      const w3 = SW[v * 4 + s3];
      const want = parts.map((x, j) => ({ bone: j ? idx[leg.names[j]] : leg.i3, w: x * w3 })).filter((x) => x.w > 1e-4);
      // (into bone 3's slot and the free ones; past four, the least dropped and the rest scaled back to its weight)
      const free = [s3, ...[0, 1, 2, 3].filter((s) => s !== s3 && !(SW[v * 4 + s] > 0))];
      want.sort((x, y) => y.w - x.w);
      const keep = want.slice(0, free.length), sum = keep.reduce((m, x) => m + x.w, 0) || 1;
      for (const s of free) (SI[v * 4 + s] = 0), (SW[v * 4 + s] = 0);
      keep.forEach((x, i) => ((SI[v * 4 + free[i]] = x.bone), (SW[v * 4 + free[i]] = (x.w * w3) / sum)));
      moved++;
      break;
    }
  }
  return { skinIndex: SI, skinWeight: SW, moved };
}

/* ─────────────────────────── posing ─────────────────────────── */

/** A pose's bends for a digit (its rig file's, cached on the state). */
export function poseOf(S, pose, id) {
  const key = pose + '|' + id;
  let c = S.poses.get(key);
  if (!c) {
    c = poseCurl(S.R, pose, id);
    if (!c.length) c = S.N.digits[id].bind.slice();
    S.poses.set(key, c);
  }
  return c;
}
/** a to b by t into out (as long as b). */
function mix(a, b, t, out) {
  for (let k = 0; k < b.length; k++) out[k] = (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * t;
  out.length = b.length;
  return out;
}
/** One digit's bones turned to its curl (each about its own hinge by how far from its bind; the root spread about the part's up). */
function setDigit(D, c, spread = 0) {
  const d = D.d;
  for (let k = 0; k < D.bones.length; k++) {
    const b = D.bones[k];
    if (!b) continue;
    const th = D.flip * ((c[k] ?? d.bind[k]) - d.bind[k]);
    _q.setFromAxisAngle(D.axes[k], th);
    if (D.add) b.quaternion.multiply(_q); // (a ray: its turn by the wingbeat already set, render/animals.js flexRays)
    else b.quaternion.copy(_q);
    if (!k && spread && D.up) b.quaternion.premultiply(_q2.setFromAxisAngle(D.up, D.flip * spread));
  }
}
/** Every bone back at its bind (once, when it leaves the rungs that pose it). */
function restDigits(S) {
  for (const id of S.ids) {
    const D = S.digits[id];
    if (D.add) continue; // (the rays: the wingbeat's own each frame)
    for (const b of D.bones) b?.quaternion.identity();
  }
  S.cur = {};
  S.posed = false;
}

/**
 * Whether its digits do anything at this rung (a key compared a frame; what is on found again when the rung or the
 * quality's cap changes): false far off, its bones put back at their bind once as it leaves. The kinds ask it before
 * making their wants, so a far creature costs nothing more.
 */
export function digitsActive(F, rung) {
  const S = F?.digits;
  if (!S) return false;
  const C = digitCaps();
  const key = `${rung}|${C.digits}|${C.chains}`;
  if (S.key !== key) {
    S.key = key;
    S.live = S.ids.filter((id) => lodOn(S.N.digits[id].lod, rung, C.digits));
    const whole = rung <= rungIndex(RULES.wholeFarthest, RUNG.near);
    S.whole = whole ? Object.values(S.N.chains).filter((c) => c.whole && lodOn(c.whole, rung, C.chains)).flatMap((c) => c.digits).filter((id) => S.digits[id] && !S.live.includes(id)) : [];
    S.wholeSet = false;
  }
  if (!S.live.length && !S.whole.length) {
    if (S.posed) restDigits(S);
    return false;
  }
  return true;
}
/**
 * Its digits this frame (after its pose and its ground fit): at its rung the live ones (their lod, the quality's cap) to
 * want(id, D) → { curl, spread? } (rad a joint, smoothed at the rules' rate; dt 0: at once); the chains whole nearer than
 * the rules' wholeFarthest held at want(id, D, true) (set once a rung); farther all at their bind (once). → the joints posed.
 */
export function stepDigits(F, rung, want, dt) {
  if (!digitsActive(F, rung)) return 0;
  const S = F.digits;
  const t0 = performance.now();
  let joints = 0;
  // (the whole ones: their still pose, set once; the rays' added turn every frame, the wingbeat sets them again)
  if (S.whole.length && (!S.wholeSet || S.whole.some((id) => S.digits[id].add))) {
    if (!S.wholeSet) restDigits(S);
    for (const id of S.whole) {
      const D = S.digits[id], c = want(id, D, true);
      if (c) setDigit(D, c.curl, c.spread);
    }
    S.wholeSet = true;
    S.posed = true;
  }
  const k = dt > 0 ? Math.min(1, 1 - Math.exp(-dt * RULES.rate)) : 1;
  for (const id of S.live) {
    const D = S.digits[id], c = want(id, D, false);
    if (!c) continue;
    let cur = S.cur[id];
    if (!cur) cur = S.cur[id] = { curl: c.curl.slice(), spread: c.spread ?? 0 };
    else {
      for (let j = 0; j < c.curl.length; j++) cur.curl[j] += (c.curl[j] - cur.curl[j]) * k;
      cur.spread += ((c.spread ?? 0) - cur.spread) * k;
    }
    setDigit(D, cur.curl, cur.spread);
    joints += D.bones.length;
  }
  S.posed = true;
  DIGIT_COST.steps++;
  DIGIT_COST.joints += joints;
  DIGIT_COST.ms += performance.now() - t0;
  return joints;
}

/* ─────────────────────────── what each kind wants ─────────────────────────── */

const TAU = Math.PI * 2;
/**
 * A quadruped's legs this frame from its stride (phases: its gait's offsets a leg, as its code swings them; gait null
 * standing): { [leg]: { lift (0..1: the paw up as it swings forward), push (0..1: the end of the stance), load (0..1) } }.
 */
export function quadLegs(F, phases, gait, Q, out = {}) {
  for (const leg of Object.keys(F.legs)) {
    const L = (out[leg] ??= { lift: 0, push: 0, load: 1 });
    if (!gait || !phases) {
      L.lift = 0;
      L.push = 0;
      L.load = 1;
      continue;
    }
    const ph = TAU * ((F.phase + (phases[leg] ?? 0)) % 1);
    const c = Math.cos(ph), s = Math.sin(ph);
    L.lift = Math.max(0, -c);
    L.push = c > 0 ? ss(Q.pushFrom, 1, s) : 0;
    L.load = c > 0 ? 1 - L.push : 0;
  }
  return out;
}
const _c = [], _c2 = [];
/**
 * A dog's or a big cat's digits' wants (kind 'dog' | 'cat'; legs: quadLegs's; anim: its act, asleep): the act's pose (the
 * rules' anims) or the stand pose, the toes pushed off, curled as they swing and spread under the weight.
 */
export function quadWant(F, kind, legs, anim, asleep = false) {
  const Q = RULES.quad[kind];
  const act = (asleep && Q.anims.sleep) || Q.anims[anim] || null;
  const S = F.digits;
  return (id, D, whole) => {
    const pose = whole ? Q.pose : act ?? Q.pose;
    const base = poseOf(S, pose, id);
    if (whole || act || D.d.role !== 'toe') return { curl: base, spread: 0 };
    const L = legs[D.leg] ?? { lift: 0, push: 0, load: 1 };
    const out = (S._w ??= {})[id] ?? (S._w[id] = { curl: [], spread: 0 });
    for (let j = 0; j < base.length; j++) out.curl[j] = Math.max(D.d.min[j], Math.min(D.d.max[j], base[j] + (Q.push[j] ?? 0) * L.push + (Q.swing[j] ?? 0) * L.lift));
    out.curl.length = base.length;
    out.spread = Q.spread * L.load * D.side;
    return out;
  };
}
/**
 * A bird's digits' wants (a: the animal: air, anim, perch, swimming; F.phase the wingbeat's, F.walkPh, F.hopPh): the wing
 * digits spread on the downstroke and swept back on the upstroke, landing, at their bind on the ground; its toes by stand,
 * perch, tuck, land and its steps.
 */
export function birdWant(F, a) {
  const B = RULES.bird, S = F.digits;
  const air = !!a.air, anim = a.anim ?? 'stand';
  const up = air && F.flapping ? Math.max(0, Math.cos(TAU * F.phase)) : 0;
  // (its steps: render/animals.js poseBird, F.stepGait, F.walkPh, F.hopPh)
  const g = air ? null : F.stepGait;
  const walk = g && g !== 'hop' && F.walkPh != null ? TAU * F.walkPh : null;
  const hop = g === 'hop' && F.hopPh != null ? Math.max(0, Math.sin(TAU * F.hopPh)) : 0;
  return (id, D, whole) => {
    const kind = D.d.kind;
    if (D.wing) {
      if (!air) return B.ground ? { curl: poseOf(S, B.ground, id) } : { curl: D.d.bind };
      if (anim === 'land') return { curl: poseOf(S, 'land', id) };
      if (whole || !F.flapping) return { curl: poseOf(S, 'spread', id) };
      return { curl: mix(poseOf(S, 'spread', id), poseOf(S, 'stand', id), up * B.upstroke, (S._w ??= {})[id] ?? (S._w[id] = [])) };
    }
    if (kind !== 'toe') return null;
    if (air) return { curl: poseOf(S, anim === 'land' ? 'land' : B.tuck, id) };
    if (a.swimming) return { curl: poseOf(S, 'land', id) };
    if (a.perch) return { curl: poseOf(S, 'perch', id) };
    if (whole) return { curl: poseOf(S, 'stand', id) };
    let lift = hop;
    if (walk != null) lift = D.leg === 0 ? Math.max(0, -Math.cos(walk)) : Math.max(0, Math.cos(walk));
    if (!lift) return { curl: poseOf(S, 'stand', id) };
    return { curl: mix(poseOf(S, 'stand', id), poseOf(S, B.tuck, id), lift * B.walkClose, (S._w ??= {})[id] ?? (S._w[id] = [])) };
  };
}
/**
 * A hoofed beast's hooves' wants (F.legF: each leg's fold from its stride, F.legS its stance's progress, render/beasts.js
 * legCycle; anim its act): the stand pose on the ground, the pastern let down under the weight through the stance, toward lift as it folds, a dozing horse's hind hoof on its toe, folded lying; at contact the
 * pastern and the coffin joint turning the hoof back level against the leg's pitch (its bones' turns from the root down).
 */
export function hoofWant(F, anim) {
  const H = RULES.hoof, S = F.digits;
  const act = H.anims[anim] ?? null;
  return (id, D, whole) => {
    if (anim === 'dead') return { curl: D.d.bind };
    const leg = D.leg;
    const doze = anim === 'doze' ? H.doze[leg] : null;
    if (whole) return { curl: poseOf(S, 'stand', id) };
    if (act || doze) return { curl: poseOf(S, act ?? doze, id) };
    const f = Math.max(0, Math.min(1, F.legF?.[leg] ?? 0));
    const out = (S._w ??= {})[id] ?? (S._w[id] = { curl: [] });
    mix(poseOf(S, 'stand', id), poseOf(S, 'lift', id), f, out.curl);
    // (the weight on it through its stance (F.legS: 0 landing … 1 lifting): the pastern let down, the coffin against it)
    const st = F.legS?.[leg] ?? -1;
    if (st >= 0) {
      const w = Math.sin(Math.PI * Math.min(1, st));
      for (let j = 1; j < out.curl.length; j++) out.curl[j] = Math.max(D.d.min[j], Math.min(D.d.max[j], out.curl[j] + (H.load[j] ?? 0) * w));
    }
    // (on the ground: the hoof level against the leg's pitch: the turns about x from its root down to its bone 3)
    const c = (1 - f) * H.flat;
    if (c > 0 && D.chain) {
      let th = 0;
      for (const o of D.chain) th += o.rotation.x;
      const d = D.d, n = out.curl.length;
      const need = -th - (out.curl[1] - d.bind[1]) - (out.curl[n - 1] - d.bind[n - 1]);
      const p = Math.max(d.min[1], Math.min(d.max[1], out.curl[1] + need * H.pastern * c));
      const rest = need * c - (p - out.curl[1]);
      out.curl[1] = p;
      out.curl[n - 1] = Math.max(d.min[n - 1], Math.min(d.max[n - 1], out.curl[n - 1] + rest));
    }
    return out;
  };
}

/**
 * A hoofed beast's state for stepDigits (render/beasts.js buildBeast): its legs' pastern and coffin bones (its skeleton's,
 * by name), the fetlock its bone 3 (the gait's; not turned here), the chain from its root to bone 3 for its pitch.
 */
export function beastDigitState(F, TD, by) {
  const T = tables(RULES.hoof.ref);
  if (!T || !TD) return null;
  const S = { ref: RULES.hoof.ref, R: T.R, N: T.N, digits: {}, ids: [], byHost: new Map(), cur: {}, key: null, posed: false, poses: new Map(), kind: 'hoof' };
  for (const [leg, L] of Object.entries(TD.legs)) {
    const d = T.N.digits[L.id];
    const bones = L.names.map((n) => (n ? by[n] ?? null : null));
    if (!bones.some(Boolean)) continue;
    const chain = [];
    for (let o = by[d.parent]; o && o !== F.root; o = o.parent) if (o.isBone) chain.push(o);
    S.digits[L.id] = { id: L.id, d, host: by[d.parent], bones, axes: d.joints.map((_, k) => new THREE.Vector3(...(d.axes?.[k] ?? d.axis)).normalize()), up: null, flip: 1, P: null, r: L.r, leg, side: 0, chain };
    S.ids.push(L.id);
  }
  if (!S.ids.length) return null;
  F.digits = S;
  return S;
}

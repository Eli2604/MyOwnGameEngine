/**
 * The figure's detail by the level of detail (FEAT-202, PLAN3 HA): his fingers, thumbs and toes, his muscles that work,
 * as his rig file says (public/examples/rigs/human.rig.json: digits, chains, poses, muscles, each with its `lod`;
 * rig/rigDetail.js) and the ladder allows (render/people.js RUNG; the quality's figureLadder.digits, muscles can only
 * lower it). OperatorFigure.update (operator/rig.js) calls detailStep after his pose is final.
 *
 *  - **Close** (a digit's lod 'close'): each digit's joints are bones of their own (made the first time he is that near:
 *    children of his hand and foot bones, his hands' and feet's vertices skinned to them, rig/rigDetail.js's segments),
 *    turned each frame to the pose his hands are in (what they hold: the rifle's grips as sculpted, a knife's handle by
 *    its radius, a carried load; a fist unarmed or in a fight; a climber's crimp; relaxed; or fig.handPose: the Rig's,
 *    a clip's), blended; the toes bent at the ball to keep them on the ground (tiptoe, push-off). His meshes swap to a
 *    skinning with those bones and back (one geometry swap; the skinning's cost per vertex is the same: four weights).
 *  - **Near** (a chain's `whole`): no digit bone at all. His hands are drawn in their pose as a whole: the hands' mesh
 *    swapped for one baked in that pose (made once a pose and mesh, shared by every figure with that mesh).
 *  - **Figure, crowd**: nothing; a figure there costs one comparison a frame.
 *  - **Muscles** (a muscle's lod, 'close'): the torque each joint holds (the weight beyond it on its lever, what the hand
 *    carries, the ground's answer under a foot, FEAT-201's forces from his clip's tracks and fig.loads) over the most
 *    the muscle gives (its maxTorque × his strength) is its load: it swells (uMus: operator/jiggleShader.js), hardens
 *    (his jiggle's lumps stiffen: jiggleStep reads fig.musTense), the veins rise (uVn: skinShader.js) and, working hard,
 *    his face strains (faceAnim.js 'strain' over his own).
 *
 *  - **A grip on the mesh**: what a hand holds (the knife, a carried object) closes its fingers on its own mesh (rig/
 *    rigDetail.js gripOnMesh: each bone stops where its flesh meets it), solved once when it is put in the hand and again
 *    only when it moves there; the pose 'mesh:<s>:<hash>' (the near rung's bake too). Nothing of it in reach: its radius.
 *  - **The fingers' contacts** (FEAT-201): a contact with `digits` acts on their joints (the chain punch's knuckles); each
 *    digit's grip force on what the hand holds (kind 'grip', internal) in forcesNow, the forearm working with them.
 *
 *   detailStep(fig, dt)       each frame (operator/rig.js update)
 *   forcesNow(fig)            the forces on him now: [{ kind, label, bone, at, dir (world), F (N), area (m²), pressure (Pa) }]
 *   detailStats(fig)          what he has on now: { rung, digits, joints, bones, whole, muscles, loads }
 *   wholeDigitMatrix(fig, j)  a digit joint's matrix in his hands' baked pose (bind frame) while drawn whole, else null
 *   DETAIL_COST               figures stepped and ms (the tools', the measurements')
 *   humanDetailRig()          the human's rig (his file's)
 *   digitSkinOf(g, rig)       (tests) a mesh's skin with the digit bones, as a figure's close up (kept between opens:
 *                             WP-SCULPTCACHE2, operator/figureCache.js builder 'fine')
 *   warmGripSolve(rig)        the mesh grip's solve run once on a made-up handle (the JIT warmed, the rig's tables made),
 *                             so the first grip in play is no hitch; scheduled while the page loads (warmGripSoon)
 */
import * as THREE from 'three';
import { BONES, BI, REST, rigLayout, MELEE_CLIP } from './rig.js';
import { rigFile } from '../rig/rigFiles.js';
import { prepared, poseCurl, poseOppose, lodOn, jointTorque, muscleLoad, MUSCLE_SLOTS, VEIN_SLOTS, digitJointList, gripOnMesh, gripForces, digitPoints } from '../rig/rigDetail.js';
import { compileRigForces, sampleRigForces } from '../sim/rigForces.js';
import { bodyStats } from '../sim/body.js';
import { RUNG } from '../render/people.js';
import { LIVE } from '../render/quality.js';
import { tuned } from '../rig/rigTuning.js';
import { heldGripRadius, gunGrip } from './heldItems.js';
import { drawHandPose } from './bowRig.js';
import { handState, shapedRig, clearPalm, handsMesh } from './handSculpt.js';
import { defineBuilder, cacheSlot, inputHash, describe, takeCached, keepCached, loadStat } from './figureCache.js';
import { dqSkeleton } from './dqSkin.js';

export const DETAIL_COST = { figures: 0, ms: 0, attach: 0, bakes: 0, bakeMs: 0, skins: 0, skinMs: 0, grips: 0, gripMs: 0, warmMs: 0 };
const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The human's rig of his rig file (this browser's copy or the built-in), its tables prepared. */
export function humanDetailRig() {
  const r = rigFile('human')?.rigs?.human ?? null;
  if (r) prepared(r);
  return r;
}

/* ---------------------------------------------------------------- the skin with digit bones (shared per mesh) */
/**
 * How far a digit's bones take the hand's skin (human.rig.json tuning, group digitSkin; FEAT-284): a vertex within reach × the
 * segment's radius + pad wholly, fading to none at fade × radius + pad (the rest to the hand: the knuckles' flesh no longer
 * torn off at a hard edge); before: how far behind a finger's first joint it begins (no end past its tip: the tip's rounded
 * end and a bent joint's outer corner were left on the hand bone and stretched back to the grip as the finger curled); apart:
 * a vertex is a digit's own past this share of its bones (a triangle joining two digits' own is folded: apartDigits); smooth:
 * passes of the weights over the mesh (smoothDigitSkin); band (FEAT-284, WP-HANDS3): on a rigid hand (digitsRigid) a joint's
 * skin is split by the plane halving its bend in the bind, blended over ± band × its radius × its bend (a right angle 1,
 * straight 0.25) across that plane (split at the pivot, the back of each joint folded inside out as the fingers
 * straightened from the grip they were sculpted round, and a thumb's nail was torn: its middle on the bone before).
 */
export const DIGIT_SKIN = tuned('human#human', { reach: 1.45, pad: 0.0035, fade: 2.3, before: -0.12, apart: 0.5, smooth: 2, band: 1.3 }, { group: 'digitSkin' });
const FINE = new WeakMap(); // base geometry → { geo (fine skin) | null, hand, foot } per rig
const BAKED = new WeakMap(); // base geometry → Map(pose key → geometry)

/** The digits' segments by the bone they hang from: { [bone index]: [{ j (fine index), prev (fine index), a, b, r, k }] }. */
function segmentsOf(S) {
  const H = {}, T = {};
  for (const [id, d] of Object.entries(S.N.digits)) {
    const host = BI[d.parent];
    if (host == null) continue;
    if (d.kind === 'toe') {
      (T[host] ??= []).push({ j: S.index[d.joints[0].name], at: d.joints[0].at });
      continue;
    }
    const pts = [...d.joints.map((x) => x.at), d.tip];
    const list = d.joints.map((x, k) => ({ j: S.index[x.name], prev: k ? S.index[d.joints[k - 1].name] : host, a: x.at, b: pts[k + 1], r: x.r, k, id, thumb: d.kind === 'thumb' }));
    // (each segment's neighbours, and the plane halving its root joint's bend: its normal, the two bones' directions added)
    list.forEach((s, k) => {
      s.next = list[k + 1] ?? null;
      s.before = list[k - 1] ?? null;
      if (s.before) {
        const u = [0, 1, 2].map((q) => (s.b[q] - s.a[q]) / (Math.hypot(...[0, 1, 2].map((e) => s.b[e] - s.a[e])) || 1) + (s.a[q] - s.before.a[q]) / (Math.hypot(...[0, 1, 2].map((e) => s.a[e] - s.before.a[e])) || 1));
        const l = Math.hypot(...u) || 1;
        s.u = u.map((x) => x / l);
        // (its bend in the bind, 0 straight .. 1 a right angle: the band across it as wide as the fold it would make)
        s.bend = Math.min(1, (2 * Math.acos(Math.min(1, l / 2))) / (Math.PI / 2));
      }
      (H[host] ??= []).push(s);
    });
  }
  return { H, T };
}
const _p = [0, 0, 0];
function segDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const L2 = abx * abx + aby * aby + abz * abz || 1;
  const t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / L2;
  const c = Math.max(0, Math.min(1, t));
  return [Math.hypot(p[0] - a[0] - abx * c, p[1] - a[1] - aby * c, p[2] - a[2] - abz * c), t];
}
/**
 * The triangles that join two digits (FEAT-284): the gloved hand's sculpt blends its fingers and the thumb's tip into the
 * finger it rests on, so the surface runs on between them; posed apart, those triangles stretched into webs (a fist: up
 * to 9 cm from 1 mm). Each such triangle (its corners mostly two different digits' bones) folded to a point, so the
 * fingers part (the groups' ranges kept). → a new index, or null when none join.
 */
function apartDigits(index, SI, SW, n, H) {
  if (!index) return null;
  const digitOf = new Map();
  for (const list of Object.values(H)) for (const s of list) digitOf.set(s.j, s.id);
  const own = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const m = new Map();
    for (let k = 0; k < 4; k++) {
      const d = digitOf.get(SI[i * 4 + k]);
      if (d != null && SW[i * 4 + k] > 0) m.set(d, (m.get(d) ?? 0) + SW[i * 4 + k]);
    }
    for (const [d, x] of m) if (x > DIGIT_SKIN.apart) own[i] = d;
  }
  const I = index.array;
  let out = null;
  for (let t = 0; t < I.length; t += 3) {
    const a = own[I[t]], b = own[I[t + 1]], c = own[I[t + 2]];
    if ((a && b && a !== b) || (a && c && a !== c) || (b && c && b !== c)) {
      out ??= I.slice();
      out[t + 1] = out[t + 2] = out[t];
    }
  }
  return out ? new THREE.BufferAttribute(out, 1) : null;
}
/**
 * The digits' weights smoothed over the mesh (FEAT-284): passes of each hand vertex's weights halfway to its neighbours'
 * mean (along the index's edges, a folded triangle none), so a knuckle's crease is not one edge from all hand to all
 * finger (a fist stretched such an edge 2.4 mm → 2.2 cm). Only vertices on a digit's bones or next to one change.
 */
function smoothDigitSkin(index, SI, SW, n, H, passes, keep = null) {
  if (!index || !(passes > 0)) return;
  const dig = new Set();
  for (const list of Object.values(H)) for (const s of list) dig.add(s.j);
  const I = index.array, nb = Array.from({ length: n }, () => null);
  const on = new Uint8Array(n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (SW[i * 4 + k] > 0 && dig.has(SI[i * 4 + k])) on[i] = 1;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (a === b || b === c || a === c || !(on[a] || on[b] || on[c])) continue;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) ((nb[p] ??= new Set()).add(q), (nb[q] ??= new Set()).add(p));
  }
  const list = [];
  for (let i = 0; i < n; i++) if (nb[i] && !keep?.[i]) list.push(i);
  for (let pass = 0; pass < passes; pass++) {
    const next = list.map((i) => {
      const m = new Map();
      const add = (v, k) => {
        for (let j = 0; j < 4; j++) if (SW[v * 4 + j] > 0) m.set(SI[v * 4 + j], (m.get(SI[v * 4 + j]) ?? 0) + SW[v * 4 + j] * k);
      };
      add(i, 0.5);
      for (const v of nb[i]) add(v, 0.5 / nb[i].size);
      const top = [...m].filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const s = top.reduce((a, e) => a + e[1], 0) || 1;
      return top.map(([b, x]) => [b, x / s]);
    });
    list.forEach((i, j) => {
      for (let k = 0; k < 4; k++) (SI[i * 4 + k] = next[j][k]?.[0] ?? 0), (SW[i * 4 + k] = next[j][k]?.[1] ?? 0);
    });
  }
}
/**
 * (WP-SCULPTCACHE2, FEAT-453) fineSkin's weights kept in this browser between opens (operator/figureCache.js, builder 'fine':
 * its own functions; v bumped by hand when something they call changes). Its inputs: the mesh's positions, skin and index,
 * its nails' plates, whether its digits are rigid, the rig's digit segments and the digit skin's numbers as tuned now.
 */
defineBuilder('fine', { v: 1, parts: [fineSkinBuild, fineSkinOf, segmentsOf, segDist, apartDigits, smoothDigitSkin, sm01] });
/** (fineSkin's) the rig's segments as plain data (their neighbours by joint): for the inputs' hash; once a rig. */
function segsText(S) {
  if (S.segText) return S.segText;
  const seg = (s) => [s.j, s.prev, s.a, s.b, s.r, s.k, s.id, s.thumb, s.u ?? null, s.bend ?? null, s.next?.j ?? null, s.before?.j ?? null];
  const H = Object.fromEntries(Object.entries(S.segs.H).map(([b, L]) => [b, L.map(seg)]));
  return (S.segText = describe([H, S.segs.T]));
}
/** A geometry's skin with the digit bones (its hands' vertices on the fingers' joints, its feet's toes on the ball's). null: none of it moves. */
function fineSkin(g, S) {
  const per = FINE.get(g) ?? new Map();
  FINE.set(g, per);
  if (per.has(S.R)) return per.get(S.R);
  const t0 = performance.now();
  const A = g.attributes;
  if (!A.skinIndex || !A.position) return per.set(S.R, null), null;
  // (WP-SCULPTCACHE2: as an earlier open made it for the same inputs, else made and kept)
  const own = g.userData?.digitOwn;
  let inH = null;
  if (cacheSlot('fine', 'x')) {
    try {
      const ownList = own ? [...own].map(([i, j]) => [i, S.index[j] ?? null]) : null;
      inH = inputHash([A.position.array, A.skinIndex.array, A.skinWeight.array, g.index?.array ?? null], describe([!!g.userData?.digitsRigid, ownList, segsText(S), DIGIT_SKIN]));
    } catch {
      inH = null;
    }
  }
  const slot = inH ? cacheSlot('fine', inH) : null;
  const hit = slot ? takeCached(slot, inH) : null;
  let r;
  if (hit) {
    r = hit.none ? null : hit;
    loadStat('fineKept', performance.now() - t0);
  } else {
    r = fineSkinBuild(g, S);
    loadStat('fine', performance.now() - t0);
    if (slot) keepCached(slot, inH, r ?? { none: true });
  }
  const out = r ? fineSkinOf(g, r) : null;
  per.set(S.R, out);
  DETAIL_COST.skins++;
  DETAIL_COST.skinMs += performance.now() - t0;
  return out;
}
/** (fineSkin's) the digit skin's mesh from its arrays (r: { SI, SW, idx (an index: the joined digits folded) | null, hand, foot, verts }). */
function fineSkinOf(g, r) {
  const A = g.attributes;
  const f = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(A)) f.setAttribute(k, a);
  f.setAttribute('skinIndex', new THREE.BufferAttribute(r.SI, 4));
  f.setAttribute('skinWeight', new THREE.BufferAttribute(r.SW, 4));
  f.setIndex(r.idx ? new THREE.BufferAttribute(r.idx, 1) : g.index);
  for (const gr of g.groups) f.addGroup(gr.start, gr.count, gr.materialIndex);
  f.boundingSphere = g.boundingSphere;
  f.userData = g.userData;
  f.name = `${g.name || 'part'}+digits`;
  return { geo: f, hand: r.hand, foot: r.foot, verts: r.verts };
}
/** (fineSkin's) the digit skin's arrays (fineSkinOf makes the mesh), or null: none of it moves. */
function fineSkinBuild(g, S) {
  const A = g.attributes;
  const pos = A.position.array, si = A.skinIndex.array, sw = A.skinWeight.array, n = A.position.count;
  const { H, T } = S.segs;
  // (a mesh whose digits are capsule chains on their own bones, each joint a sphere on its pivot (sculpt.js handsBare,
  // WP-HANDS2): a vertex is wholly its segment's past the knuckle, as a bone's flesh; blended there, the joints pinched
  // into grooves as the fingers straightened from the grip they were sculpted in)
  const rigid = !!g.userData?.digitsRigid;
  // (FEAT-378: a long nail's plate, operator/handSculpt.js: wholly its last joint's)
  const own = g.userData?.digitOwn;
  const keep = rigid ? new Uint8Array(n) : null;
  const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  let changed = 0, hand = false, foot = false;
  const w = [];
  for (let i = 0; i < n; i++) {
    _p[0] = pos[i * 3], _p[1] = pos[i * 3 + 1], _p[2] = pos[i * 3 + 2];
    w.length = 0;
    let moved = false;
    const oj = own?.get(i);
    if (oj != null && S.index[oj] != null) {
      for (let k = 0; k < 4; k++) (SI[i * 4 + k] = k ? 0 : S.index[oj]), (SW[i * 4 + k] = k ? 0 : 1);
      if (keep) keep[i] = 1;
      changed++;
      hand = true;
      continue;
    }
    for (let k = 0; k < 4; k++) {
      const b = si[i * 4 + k], x = sw[i * 4 + k];
      if (x <= 0) continue;
      const hs = H[b], ts = T[b];
      if (hs) {
        const DS = DIGIT_SKIN;
        let best = null, bd = Infinity, bt = 0;
        for (const s of hs) {
          const [d, t] = segDist(_p, s.a, s.b);
          if (s.k === 0 && t < DS.before) continue;
          const e = d - s.r;
          if (e < bd && d < s.r * DS.fade + DS.pad) (bd = e), (best = s), (bt = t);
        }
        if (best) {
          // (rigid: the thumb's first knuckle too is blended, the ball of the thumb round it no sphere on its pivot; behind a
          // joint's pivot a vertex is the bone before's)
          // (rigid, WP-HANDS3: past a segment's end, on the next one: a bent joint's outer side nearer the bone before's end
          // sphere was that bone's, and stayed behind when the joint turned)
          if (rigid && bt > 1 && best.next && !(best.next.k === 1 && best.next.thumb)) {
            best = best.next;
            const q = segDist(_p, best.a, best.b);
            (bt = q[1]), (bd = q[0] - best.r);
          }
          // (the joint this vertex is by: its segment's root, or its end's when past its middle; split by the plane halving the
          // bend in the bind, blended over ± band × the radius across it)
          const J = rigid ? (bt < 0.5 ? (best.before ? best : null) : best.next) : null;
          const jt = J && !(J.k === 1 && J.thumb);
          const rig1 = rigid && (best.k > 0 || jt) && !(best.k === 1 && best.thumb && !jt);
          let sh, toJ = best.j, toP = best.prev;
          if (jt) {
            const side = (_p[0] - J.a[0]) * J.u[0] + (_p[1] - J.a[1]) * J.u[1] + (_p[2] - J.a[2]) * J.u[2];
            sh = sm01(0.5 + side / (2 * Math.max(1e-6, DS.band * J.r * Math.max(0.25, J.bend))));
            toJ = J.j;
            toP = J.before.j;
          } else sh = best.k === 0 ? sm01((bt - DS.before) / 0.32) : rig1 ? (bt >= 0 ? 1 : 0) : 0.5 + 0.5 * sm01(bt / 0.25);
          // (wholly the digit's within reach, fading to the hand's out to fade)
          const r0 = best.r * DS.reach + DS.pad, r1 = best.r * DS.fade + DS.pad, on = rig1 ? (bd < DS.pad * 0.3 ? 1 : 0) : 1 - sm01((bd + best.r - r0) / Math.max(1e-6, r1 - r0));
          // (kept from the smoothing: a rigid segment's vertices, a blended one's past its middle)
          if (rigid && on > 0.999 && (rig1 || bt > 0.5) && (sh <= 0 || sh >= 1)) keep[i] = 1;
          w.push([toJ, x * sh * on], [toP, x * (1 - sh) * on], [b, x * (1 - on)]);
          moved = hand = true;
          continue;
        }
      } else if (ts) {
        const t = ts.find((q) => Math.abs(_p[0] - q.at[0]) < 0.075 && _p[1] < q.at[1] + 0.07);
        const sh = t ? sm01((_p[2] - t.at[2] + 0.012) / 0.03) : 0;
        if (sh > 0) {
          w.push([t.j, x * sh], [b, x * (1 - sh)]);
          moved = foot = true;
          continue;
        }
      }
      w.push([b, x]);
    }
    if (moved) {
      changed++;
      // (the same bone once, the heaviest four, to one)
      const m = new Map();
      for (const [b, x] of w) m.set(b, (m.get(b) ?? 0) + x);
      const top = [...m].filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const s = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let k = 0; k < 4; k++) (SI[i * 4 + k] = top[k]?.[0] ?? 0), (SW[i * 4 + k] = top[k] ? top[k][1] / s : 0);
    } else for (let k = 0; k < 4; k++) (SI[i * 4 + k] = si[i * 4 + k]), (SW[i * 4 + k] = sw[i * 4 + k]);
  }
  if (!changed) return null;
  // (the bare hand's digits are apart in its sculpt: only the webs at their roots join them, stretched, not cut open)
  const idx = rigid ? null : apartDigits(g.index, SI, SW, n, H);
  smoothDigitSkin(idx ?? g.index, SI, SW, n, H, DIGIT_SKIN.smooth, keep);
  return { SI, SW, idx: idx?.array ?? null, hand, foot, verts: changed };
}

/** (tests, WP-SCULPTCACHE2) a mesh's skin with the digit bones for a rig, as a figure's (fineSkin: kept per mesh and rig, and between opens). */
const TEST_S = new Map();
export function digitSkinOf(g, R = humanDetailRig()) {
  if (!TEST_S.has(R)) TEST_S.set(R, setup(null, R));
  return fineSkin(g, TEST_S.get(R));
}

/* ---------------------------------------------------------------- the figure's state */
const NOT_FIT = Symbol('not fitted');
function setup(fig, R) {
  const N = prepared(R);
  const list = digitJointList(R);
  const index = {};
  list.forEach((j, k) => (index[j.name] = BONES.length + k));
  const S = { R, N, list, index, bones: null, skel: null, attached: false, meshes: [], cur: {}, key: null, on: null, whole: null, poses: { L: null, R: null }, mus: {}, musLive: false, fitFor: NOT_FIT };
  S.segs = segmentsOf(S);
  S.hands = { L: Object.keys(N.digits).filter((id) => N.digits[id].parent === 'handL'), R: Object.keys(N.digits).filter((id) => N.digits[id].parent === 'handR') };
  S.toes = Object.keys(N.digits).filter((id) => N.digits[id].kind === 'toe');
  // (WP-BANDAGE2: for operator/bandages.js, which rig.js loads before this file: no import of it there)
  S.wholeMatrix = (joint) => wholeDigitMatrix(fig, joint);
  S.chainOf = {};
  for (const [id, c] of Object.entries(N.chains)) for (const d of c.digits) S.chainOf[d] = id;
  return S;
}
/** The digit bones made (once a figure and rig). */
function build(fig, S) {
  const B = (S.bones = {});
  for (const j of S.list) {
    const b = new THREE.Bone();
    b.name = j.name;
    B[j.name] = b;
  }
  const inv = S.list.map(() => new THREE.Matrix4());
  S.inv = inv;
  S.skel = new THREE.Skeleton([...BONES.map((b) => fig.bones[b[0]]), ...S.list.map((j) => B[j.name])], [...fig.skel.boneInverses, ...inv]);
  // (skinned as his body is at the wrist and ankle, FEAT-494: operator/dqSkin.js; the digits' own joints linear)
  if (fig.skinOn) dqSkeleton(S.skel, fig.skinOn);
  fit(fig, S);
}
/** The digit bones laid on his body (sim/body.js: his hand's and foot's maps) and their inverses. */
function fit(fig, S) {
  if (S.fitFor === fig.body) return;
  S.fitFor = fig.body;
  const Lo = fig.body ? rigLayout(fig.body) : null;
  S.list.forEach((j, k) => {
    const host = S.N.digits[j.digit].parent;
    const M = Lo?.M[host] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const P = j.k ? S.list[k - 1].at : REST[host].toArray();
    const o = [j.at[0] - P[0], j.at[1] - P[1], j.at[2] - P[2]];
    S.bones[j.name].position.set(M[0] * o[0] + M[1] * o[1] + M[2] * o[2], M[3] * o[0] + M[4] * o[1] + M[5] * o[2], M[6] * o[0] + M[7] * o[1] + M[8] * o[2]);
    const R = j.at;
    S.inv[k].set(M[0], M[1], M[2], -(M[0] * R[0] + M[1] * R[1] + M[2] * R[2]), M[3], M[4], M[5], -(M[3] * R[0] + M[4] * R[1] + M[5] * R[2]), M[6], M[7], M[8], -(M[6] * R[0] + M[7] * R[1] + M[8] * R[2]), 0, 0, 0, 1);
  });
}
/** His skinned meshes (the person's: body, legs, face, hands) and the geometry each was given by someone else. */
function trackMeshes(fig, S) {
  if (!S.meshes.length) for (const r of fig.lod ?? []) if (r[1] === 'person' && r[0].isSkinnedMesh) S.meshes.push({ m: r[0], base: r[0].geometry, cur: r[0].geometry });
  for (const e of S.meshes) {
    if (e.m.geometry !== e.cur) (e.base = e.m.geometry), (e.cur = e.base), (e.wholeKey = null);
  }
}
const setGeo = (e, g) => {
  if (e.m.geometry !== g) e.m.geometry = g;
  e.cur = g;
};
function attach(fig, S) {
  if (!S.bones) build(fig, S);
  fit(fig, S);
  if (!S.attached) {
    for (const j of S.list) (S.bones[j.parent] ?? fig.bones[j.parent])?.add(S.bones[j.name]);
    S.attached = true;
    S.cur = {};
    DETAIL_COST.attach++;
  }
  for (const e of S.meshes) {
    if (!e.base) continue;
    const F = fineSkin(e.base, S);
    if (F) {
      setGeo(e, F.geo);
      if (e.m.skeleton !== S.skel) e.m.skeleton = S.skel;
    }
  }
}
function detach(fig, S) {
  if (S.attached) {
    for (const j of S.list) S.bones[j.name].parent?.remove(S.bones[j.name]);
    S.attached = false;
  }
  for (const e of S.meshes) {
    if (e.m.skeleton !== fig.skel) e.m.skeleton = fig.skel;
    if (e.base && e.cur !== e.base && !e.wholeKey) setGeo(e, e.base);
  }
}

/* ---------------------------------------------------------------- the hands' poses */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
const GRIP_R = { knife: 0.012, carry: 0.02 };
/** Whether his hand is on the weapon's grip: where the weapon's bone puts the sculpted grip, the hand within 5 cm of it. */
function onGrip(fig, s) {
  const rifle = fig.parts?.rifle, W = fig.bones.weapon, h = fig.bones['hand' + s];
  if (!rifle || rifle.parent !== W || rifle.visible === false || fig.weapon === 'fists' || fig.loadout === 'unarmed') return false;
  // (the knife in his right hand: that hand is on it, not on the rifle)
  if (s === 'R' && fig.parts?.knife?.parent === h && fig.parts.knife.visible !== false) return false;
  _a.copy(REST['hand' + s]).sub(REST.weapon).applyMatrix4(W.matrixWorld);
  h.getWorldPosition(_b);
  const k = Math.hypot(fig.group.matrixWorld.elements[0], fig.group.matrixWorld.elements[1], fig.group.matrixWorld.elements[2]) || 1;
  return _a.distanceTo(_b) < 0.05 * k;
}
/** What a hand holds now (the knife in his right hand, a carried object in one or both): its object, else null. */
export function heldObject(fig, s) {
  const k = fig.parts?.knife;
  if (s === 'R' && k?.parent === fig.bones?.handR && k.visible !== false) return k;
  for (const h of fig.carried ?? []) {
    const g = h.userData?.carry?.grip;
    if (h.parent && (g === 'two' || (s === 'R' && (g === 'shoulder' || g === 'one')))) return h;
  }
  return null;
}
/**
 * The pose of a hand now: its name and the grip's radius ('grip:bind': the sculpted rifle grip; 'mesh:…': closed on the
 * held object's mesh; 'grip:<r>': wrapped round what it holds, by its rig file's grip: a weapon, the bow, a tool, the
 * crutch, the shield's grip, another firearm's grips; WP-ARMS2, operator/heldItems.js heldGripRadius, gunGrip).
 */
const GOWN_CLIP = { gownIdle: 1, gownWalk: 1 };
export function handPoseOf(fig, s) {
  const own = fig.handPose?.[s];
  if (own) return own;
  if (fig.ikHand?.[s]) return fig.ikHand[s];
  // (the bow's string in the right hand: a fist hooked on it, the draw grip close up, a plain fist further: WP-BOW3)
  if (s === 'R') {
    const d = drawHandPose(fig, !fig.detail ? RUNG.FIGURE : fig.rung ?? RUNG.NEAR);
    if (d) return d;
  }
  if (onGrip(fig, s)) {
    const r = gunGrip(fig.styleKind ?? fig.primaryKind, s);
    return r ? `grip:${r}` : 'grip:bind';
  }
  const kit = heldGripRadius(fig, s);
  if (kit) return `grip:${kit}`;
  const held = heldObject(fig, s);
  if (held) {
    const m = fig.dd ? meshGripPose(fig, fig.dd, s, held) : null;
    if (m) return m;
    return held === fig.parts?.knife ? `grip:${GRIP_R.knife}` : `grip:${held.userData.carry?.radius ?? GRIP_R.carry}`;
  }
  // (a calm person's empty hands hang relaxed, not as fists, at rest and walking: FEAT-495, WP-SCRIPTRUN2)
  if (MELEE_CLIP[fig.shown] || (fig.weapon === 'fists' && !fig.calmNow?.())) return 'fist';
  // (FEAT-495, WP-SCRIPTRUN4: in a gown's rest and walk her fingers gently curled and together, not half curled and fanned:
  // her rig's pose calm, where it has one)
  if (GOWN_CLIP[fig.clipName?.(fig.shown) ?? fig.shown] && (fig.detailRig ?? humanDetailRig())?.poses?.calm) return 'calm';
  return 'relaxed';
}

/* ---------------------------------------------------------------- a grip closed on the held object's mesh */
let WARMED = null;
/**
 * The mesh grip's solve warmed (FEAT-202): both hands of rig (the human's by default) closed on a made-up handle across
 * their fingers, a few times, so the JIT has compiled gripOnMesh, solveGrip and their loops and the rig's tables are
 * made before the first real grip (cold, that one took ~230 ms in a loading page; warm, ~4 ms). Its curls are not
 * kept (nothing in MESH_CURL, DETAIL_COST.grips unchanged). Once a rig. → { ms, digits, touched } (the first call's).
 */
export function warmGripSolve(rig = humanDetailRig(), { rounds = 3 } = {}) {
  if (!rig) return null;
  if (WARMED?.rig === rig) return WARMED.out;
  const t0 = performance.now();
  const N = prepared(rig);
  let digits = 0, touched = 0;
  for (const s of ['R', 'L']) {
    const ids = Object.keys(N.digits).filter((id) => N.digits[id].parent === 'hand' + s);
    const fingers = ids.filter((id) => N.digits[id].kind !== 'thumb');
    if (!fingers.length) continue;
    // (the handle: where the fingers' middle joints come in a fist, halfway to the palm; across the fingers' roots)
    const c = [0, 0, 0];
    for (const id of fingers) {
      const d = N.digits[id];
      const fist = poseCurl(N, 'fist', id, { raw: true });
      const P = digitPoints(d, fist.length ? fist : d.max);
      const m = P[Math.min(1, P.length - 1)], r0 = d.joints[0].at;
      for (let k = 0; k < 3; k++) c[k] += (m[k] + r0[k]) / 2 / fingers.length;
    }
    const a0 = N.digits[fingers[0]].joints[0].at, a1 = N.digits[fingers.at(-1)].joints[0].at;
    let ax = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
    const L = Math.hypot(...ax) || 1;
    ax = ax.map((v) => v / L);
    // (two directions across it)
    const t = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = [ax[1] * t[2] - ax[2] * t[1], ax[2] * t[0] - ax[0] * t[2], ax[0] * t[1] - ax[1] * t[0]];
    const ul = Math.hypot(...u) || 1;
    for (let k = 0; k < 3; k++) u[k] /= ul;
    const v = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
    const R = 0.016, pts = [];
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 24; j++) {
        const along = (i / 15 - 0.5) * 0.12, a = (j / 24) * Math.PI * 2, cs = Math.cos(a) * R, sn = Math.sin(a) * R;
        for (let k = 0; k < 3; k++) pts.push(c[k] + ax[k] * along + u[k] * cs + v[k] * sn);
      }
    const F = new Float32Array(pts);
    for (let n = 0; n < rounds; n++) {
      const sol = gripOnMesh(rig, ids, F);
      if (n === 0) {
        digits += Object.keys(sol).length;
        touched += Object.values(sol).filter((x) => x.touch.length).length;
        gripForces(rig, ids, 0.3, { squeeze: 4, touching: Object.keys(sol).filter((id) => sol[id].touch.length) });
      }
    }
  }
  const out = { ms: performance.now() - t0, digits, touched };
  DETAIL_COST.warmMs += out.ms;
  WARMED = { rig, out };
  return out;
}
/** warmGripSolve when the page is idle (while it loads; in a browser only, once). */
export function warmGripSoon() {
  if (typeof window === 'undefined' || WARMED) return;
  const go = () => {
    try {
      warmGripSolve();
    } catch (e) {
      console.warn('the grip solve not warmed', e);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 5000 });
  else setTimeout(go, 1500);
}
// (the human's grip warmed while the page loads: rig.js imports this module with the figures)
warmGripSoon();
const MESH_CURL = new Map(); // 'mesh:<s>:<hash>' → { [digit id]: curl } (the same grip shared by every figure)
const MESH_PTS = 500; // (the most of its points the fingers are closed on)
const _hi = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _v = new THREE.Vector3(), _mi = new THREE.Matrix3();
/** The held object's points near the hand, in the rig's bind frame (the hand bone's frame, his body's map undone). */
function heldPoints(fig, S, s, obj) {
  const host = 'hand' + s, hand = fig.bones[host];
  obj.updateWorldMatrix(true, true);
  _hi.copy(hand.matrixWorld).invert();
  const Lo = fig.body ? rigLayout(fig.body) : null;
  const M = Lo?.M[host] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  _mi.set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8]).invert();
  const R0 = REST[host];
  // (the palm: the middle of its digits' roots; what is further than a hand's span from it is not held)
  const roots = S.hands[s].map((id) => S.N.digits[id].joints[0].at);
  const c = roots.reduce((a, p) => [a[0] + p[0] / roots.length, a[1] + p[1] / roots.length, a[2] + p[2] / roots.length], [0, 0, 0]);
  const meshes = [];
  obj.traverse((o) => o.isMesh && o.visible !== false && o.geometry?.attributes?.position && meshes.push(o));
  const total = meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0);
  const stride = Math.max(1, Math.floor(total / 6000));
  const out = [];
  for (const m of meshes) {
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i += stride) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).applyMatrix4(_hi).applyMatrix3(_mi);
      const x = _v.x + R0.x, y = _v.y + R0.y, z = _v.z + R0.z;
      if (Math.hypot(x - c[0], y - c[1], z - c[2]) < 0.13) out.push(x, y, z);
    }
  }
  if (out.length / 3 <= MESH_PTS) return new Float32Array(out);
  const k = Math.ceil(out.length / 3 / MESH_PTS), few = [];
  for (let i = 0; i < out.length / 3; i += k) few.push(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
  return new Float32Array(few);
}
/**
 * A hand's fingers closed on what it holds, solved on its mesh (rig/rigDetail.js gripOnMesh) when it is first held there
 * and again only when it moves in the hand (a centimetre, a few degrees). → 'mesh:<s>:<hash>' (its curls in MESH_CURL),
 * or null (nothing of it within the hand's reach: the grip by its radius instead).
 */
function meshGripPose(fig, S, s, obj) {
  if (obj.userData?.carry?.solve === false || obj.userData?.gripSolve === false) return null;
  const hand = fig.bones['hand' + s];
  _rel.copy(hand.matrixWorld).invert().multiply(obj.matrixWorld);
  const G = (S.meshGrip ??= {});
  const was = G[s];
  if (was && was.obj === obj && was.body === fig.body && was.rel.every((x, i) => Math.abs(x - _rel.elements[i]) < 0.01)) return was.pose;
  const t0 = performance.now();
  const pts = heldPoints(fig, S, s, obj);
  let pose = null, touch = null;
  if (pts.length >= 9) {
    const sol = gripOnMesh(S.R, S.hands[s], pts);
    const curls = {};
    let h = 0;
    for (const [id, r] of Object.entries(sol)) {
      // (a thumb closed on a mesh: no opposition)
      curls[id] = S.N.digits[id]?.axis2 ? [...r.curl, 0] : r.curl;
      for (const x of r.curl) h = (Math.imul(h, 31) + Math.round(x * 50)) | 0;
    }
    pose = `mesh:${s}:${(h >>> 0).toString(36)}`;
    if (MESH_CURL.size > 256) MESH_CURL.clear();
    MESH_CURL.set(pose, curls);
    touch = Object.fromEntries(Object.entries(sol).map(([id, r]) => [id, r.touch]));
  }
  G[s] = { obj, body: fig.body, rel: _rel.elements.slice(), pose, touch };
  DETAIL_COST.grips++;
  DETAIL_COST.gripMs += performance.now() - t0;
  return pose;
}

const CURL = new WeakMap(); // rig → Map(key → curl)
function targetCurl(S, pose, id) {
  if (pose.startsWith('mesh:')) {
    const c = MESH_CURL.get(pose)?.[id];
    if (c) return c;
    pose = 'grip';
  }
  let M = CURL.get(S.R);
  if (!M) CURL.set(S.R, (M = new Map()));
  const key = `${pose}|${id}`;
  let c = M.get(key);
  if (!c) {
    const [name, r] = pose.split(':');
    c = poseCurl(S.R, name, id, r === 'bind' ? { bindGrip: true } : r ? { radius: +r } : {});
    if (!c.length) c = S.N.digits[id].bind.slice();
    // (FEAT-378: his long fingers kept off his palm, operator/handSculpt.js)
    c = clearPalm(S.R, id, c, name);
    // (a thumb's opposition after its bends: blended with them, poseDigit turns its root by it)
    if (S.N.digits[id].axis2) c = [...c, r === 'bind' ? 0 : poseOppose(S.R, name, id)];
    M.set(key, c);
  }
  return c;
}
/**
 * A digit's bones turned to its curl (each about its own hinge, d.axes, by how far it is from its sculpted bend); a thumb's root then
 * swung about its axis2 by its opposition (c after the bends: across the palm to the fingers; FEAT-284 WP-HANDS2).
 */
const _q2 = new THREE.Quaternion(), _ax2 = new THREE.Vector3();
function poseDigit(S, id, c) {
  const d = S.N.digits[id];
  d.joints.forEach((j, k) => S.bones[j.name].quaternion.setFromAxisAngle(_ax.set(...(d.axes?.[k] ?? d.axis)), c[k] - d.bind[k]));
  const o = d.axis2 ? c[d.joints.length] ?? 0 : 0;
  if (o) S.bones[d.joints[0].name].quaternion.premultiply(_q2.setFromAxisAngle(_ax2.set(d.axis2[0], d.axis2[1], d.axis2[2]), o));
}

/* ---------------------------------------------------------------- the whole hand at the near rung: baked */
/** The digits' skinning matrices in the bind (each joint's chain of turns), for a pose of each hand. */
function bakeMatrices(S, poses) {
  const out = {};
  for (const s of ['L', 'R']) {
    for (const id of S.hands[s]) {
      const d = S.N.digits[id], c = targetCurl(S, poses[s], id);
      const W = new THREE.Matrix4();
      let prev = null;
      d.joints.forEach((j, k) => {
        const o = prev ? [j.at[0] - prev[0], j.at[1] - prev[1], j.at[2] - prev[2]] : j.at;
        W.multiply(_m.makeTranslation(o[0], o[1], o[2]));
        // (a thumb's opposition at its root, before its bend: as poseDigit)
        if (!k && d.axis2 && c[d.joints.length]) W.multiply(_m.makeRotationAxis(_ax2.set(d.axis2[0], d.axis2[1], d.axis2[2]), c[d.joints.length]));
        W.multiply(_m.makeRotationAxis(_ax.set(...(d.axes?.[k] ?? d.axis)), c[k] - d.bind[k]));
        out[S.index[j.name]] = W.clone().multiply(_m.makeTranslation(-j.at[0], -j.at[1], -j.at[2]));
        prev = j.at;
      });
    }
  }
  return out;
}
/**
 * (WP-BANDAGE2: a finger's bandage at the near rung, operator/bandages.js) while his hands are drawn whole in a pose (no
 * digit bone: the hands' mesh baked in it), a digit joint's matrix in that pose: a bind-pose point on its segment to where
 * the baked mesh has it (the bind frame, on his hand's bone), the same as bakeWhole moves the skin by; null when his hands
 * are not drawn whole now (his digits bones, or the sculpt's bind hands).
 */
export function wholeDigitMatrix(fig, joint) {
  const S = fig?.dd;
  if (!S?.wholeOn || !S.poses || S.index?.[joint] == null) return null;
  const key = `L:${S.poses.L}|R:${S.poses.R}#${S.R?.id ?? ''}`;
  if (S.wholeMx?.key !== key) S.wholeMx = { key, M: bakeMatrices(S, S.poses) };
  return S.wholeMx.M[S.index[joint]] ?? null;
}
function bakeWhole(e, S, poses, key) {
  let per = BAKED.get(e.base);
  if (!per) BAKED.set(e.base, (per = new Map()));
  const k = `${key}#${S.R.id ?? ''}`;
  if (per.has(k)) return per.get(k);
  const F = fineSkin(e.base, S);
  if (!F?.hand) return per.set(k, null), null;
  const t0 = performance.now();
  const Mx = bakeMatrices(S, poses);
  const g = e.base, A = F.geo.attributes, n = A.position.count;
  const P = new Float32Array(A.position.array), Nm = A.normal ? new Float32Array(A.normal.array) : null;
  const si = A.skinIndex.array, sw = A.skinWeight.array;
  const v = new THREE.Vector3(), acc = new THREE.Vector3(), nv = new THREE.Vector3(), nacc = new THREE.Vector3(), t = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (let i = 0; i < n; i++) {
    let any = false;
    for (let q = 0; q < 4; q++) if (sw[i * 4 + q] > 0 && Mx[si[i * 4 + q]]) any = true;
    if (!any) continue;
    v.fromArray(P, i * 3);
    if (Nm) nv.fromArray(Nm, i * 3);
    acc.set(0, 0, 0);
    nacc.set(0, 0, 0);
    for (let q = 0; q < 4; q++) {
      const x = sw[i * 4 + q];
      if (x <= 0) continue;
      const M = Mx[si[i * 4 + q]];
      if (!M) {
        acc.addScaledVector(v, x);
        if (Nm) nacc.addScaledVector(nv, x);
        continue;
      }
      acc.addScaledVector(t.copy(v).applyMatrix4(M), x);
      if (Nm) nacc.addScaledVector(t.copy(nv).applyMatrix3(nm.setFromMatrix4(M)), x);
    }
    acc.toArray(P, i * 3);
    if (Nm) nacc.normalize().toArray(Nm, i * 3);
  }
  const out = new THREE.BufferGeometry();
  for (const [key2, a] of Object.entries(g.attributes)) out.setAttribute(key2, a);
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (Nm) out.setAttribute('normal', new THREE.BufferAttribute(Nm, 3));
  // (the fine skin's index: the triangles joining two digits folded, apartDigits)
  out.setIndex(F.geo.index);
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.boundingSphere = g.boundingSphere;
  out.userData = g.userData;
  out.name = `${g.name || 'hands'}@${key}`;
  per.set(k, out);
  DETAIL_COST.bakes++;
  DETAIL_COST.bakeMs += performance.now() - t0;
  return out;
}

/* ---------------------------------------------------------------- each frame */
/** The quality's caps (render/quality.js figureLadder.digits: 2 joints and the whole hand, 1 the whole hand only, 0 none; muscles 1 / 0). */
function caps() {
  const FL = LIVE.figureLadder ?? {};
  const d = FL.digits ?? 2;
  return { digits: d >= 2 ? RUNG.CROWD : -1, chains: d >= 1 ? RUNG.CROWD : -1, muscles: (FL.muscles ?? 1) ? RUNG.CROWD : -1 };
}
/** What is on at his rung (cached by the rung, the caps and the rig). */
function onAt(S, rung, C) {
  const key = `${rung}|${C.digits}|${C.chains}|${C.muscles}`;
  if (S.key === key) return S.on;
  S.key = key;
  const N = S.N;
  const digits = Object.keys(N.digits).filter((id) => lodOn(N.digits[id].lod, rung, C.digits));
  const whole = Object.keys(N.chains).filter((id) => {
    const c = N.chains[id];
    return c.whole && !c.digits.some((x) => digits.includes(x)) && lodOn(c.whole, rung, C.chains) && c.digits.some((x) => S.hands.L.includes(x) || S.hands.R.includes(x));
  });
  const muscles = Object.keys(N.muscles).filter((id) => lodOn(N.muscles[id].lod, rung, C.muscles));
  return (S.on = { digits, whole, muscles, hands: { L: digits.filter((id) => S.hands.L.includes(id)), R: digits.filter((id) => S.hands.R.includes(id)) }, toes: digits.filter((id) => S.toes.includes(id)) });
}

/** His detail this frame (after his pose is final). */
export function detailStep(fig, dt) {
  // (FEAT-378: his hands sculpted, operator/handSculpt.js: the digit bones of his fingers, his hands' mesh, the nails' polish)
  // (WP-HANDSPLIT: by his rung, hands.json lod: his own hands' design and their relief close up, the sculpt's far)
  const rung = !fig.detail ? RUNG.FIGURE : fig.rung ?? RUNG.NEAR;
  const st = handState(fig, rung);
  const R0 = fig.detailRig ?? humanDetailRig();
  // (his bones shaped by the design of the hands' mesh he will wear: bare or gloves (WP-HANDS3); the sculpt's while his
  // design's mesh is being made in the worker or past the cache's budget, so mesh and bones always agree)
  const H = handsMesh(fig, fig.dd, st, R0, { apply: false });
  const R = shapedRig(R0, H?.h ?? null);
  if (!R || !fig.bones || !fig.skel) return;
  let S = fig.dd;
  if (!S || S.R !== R) {
    if (S) detach(fig, S);
    S = fig.dd = setup(fig, R);
  }
  if (fig.body !== S.fitFor && S.bones) fit(fig, S);
  if (H?.want && H.m.geometry !== H.want) H.m.geometry = H.want;
  const on = onAt(S, rung, caps());
  if (!on.digits.length && !on.whole.length && !on.muscles.length && !S.attached && !S.wholeOn && !S.musLive) return;
  const t0 = performance.now();
  // (time held (a frame shown in the Rig, a paused stage: dt 0): what he would settle into, at once)
  if (!(dt > 0)) dt = 1;
  trackMeshes(fig, S);
  if (on.digits.length) {
    attach(fig, S);
    S.wholeOn = false;
    const k = Math.min(1, 1 - Math.exp(-dt * 14));
    for (const s of ['L', 'R']) {
      if (!on.hands[s].length) continue;
      const pose = handPoseOf(fig, s);
      S.poses[s] = pose;
      for (const id of on.hands[s]) {
        const c = targetCurl(S, pose, id);
        let cur = S.cur[id];
        if (!cur) cur = S.cur[id] = c.slice();
        else for (let j = 0; j < c.length; j++) cur[j] += (c[j] - cur[j]) * k;
        poseDigit(S, id, cur);
      }
    }
    for (const id of on.toes) toeStep(fig, S, id, dt);
  } else {
    if (S.attached) detach(fig, S);
    if (on.whole.length) {
      S.wholeOn = true;
      const poses = { L: handPoseOf(fig, 'L'), R: handPoseOf(fig, 'R') };
      S.poses = poses;
      const key = `L:${poses.L}|R:${poses.R}`;
      for (const e of S.meshes) {
        if (!e.base || e.wholeKey === key) continue;
        const F = fineSkin(e.base, S);
        if (!F?.hand) continue;
        const bind = poses.L === 'grip:bind' && poses.R === 'grip:bind';
        const g = bind ? e.base : bakeWhole(e, S, poses, key) ?? e.base;
        setGeo(e, g);
        e.wholeKey = key;
      }
    } else if (S.wholeOn) {
      S.wholeOn = false;
      for (const e of S.meshes) if (e.wholeKey) (e.wholeKey = null), setGeo(e, e.base);
    }
  }
  muscleStep(fig, S, on.muscles, dt);
  DETAIL_COST.figures++;
  DETAIL_COST.ms += performance.now() - t0;
}

/** The toes bent up at the ball as far as the foot is pitched down with its ball on the ground (tiptoe, push-off). */
function toeStep(fig, S, id, dt) {
  const d = S.N.digits[id], j = d.joints[0], b = S.bones[j.name], foot = fig.bones[d.parent];
  const e = foot.matrixWorld.elements, G = fig.group.matrixWorld.elements;
  const k = Math.hypot(G[0], G[1], G[2]) || 1;
  const fy = e[9] / (Math.hypot(e[8], e[9], e[10]) || 1);
  b.getWorldPosition(_a);
  const ground = G[13];
  let want = 0;
  if ((_a.y - ground) / k < 0.06 && fy < -0.04) want = -Math.asin(Math.min(0.95, -fy));
  want = Math.max(d.min[0], Math.min(d.max[0], want));
  const cur = (S.cur[id] ??= [0]);
  cur[0] += (want - cur[0]) * Math.min(1, 1 - Math.exp(-dt * 20));
  poseDigit(S, id, cur);
}

/* ---------------------------------------------------------------- forces and muscles */
const SEG = { upperArmR: 0.028, upperArmL: 0.028, foreArmR: 0.016, foreArmL: 0.016, handR: 0.006, handL: 0.006, thighR: 0.1, thighL: 0.1, shinR: 0.0465, shinL: 0.0465, footR: 0.0145, footL: 0.0145, head: 0.081 };
const CHILD = { upperArmR: 'foreArmR', foreArmR: 'handR', upperArmL: 'foreArmL', foreArmL: 'handL', thighR: 'shinR', shinR: 'footR', thighL: 'shinL', shinL: 'footL' };
const END = { handR: [0, -0.07, 0], handL: [0, -0.07, 0], footR: [0, -0.06, 0.05], footL: [0, -0.06, 0.05], head: [0, 0.09, 0.01] };
const RIG_F = new WeakMap();
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
/** A segment's centre of mass in the world. */
function comOf(fig, n) {
  const b = fig.bones[n];
  if (CHILD[n]) return wp(b).lerp(wp(fig.bones[CHILD[n]]), 0.45);
  const o = END[n] ?? [0, 0, 0];
  return b.localToWorld(new THREE.Vector3(o[0], o[1], o[2]));
}
const KNIFE_KG = 0.25;
/** A digit joint's place in the world: its bone when his digits are bones now, else where it would be on its hand. */
function jointWorld(fig, S, d, k) {
  const j = d.joints[Math.max(0, Math.min(d.joints.length - 1, k))];
  if (S?.attached && S.bones?.[j.name]) return { bone: j.name, at: wp(S.bones[j.name]) };
  return { bone: d.parent, at: bindToWorld(fig, d.parent, j.at) };
}
/** A point of the rig's bind frame on a bone (his body's map on it) in the world. */
export function bindToWorld(fig, host, p) {
  const Lo = fig.body ? rigLayout(fig.body) : null;
  const M = Lo?.M[host] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], R = REST[host];
  const o = [p[0] - R.x, p[1] - R.y, p[2] - R.z];
  return fig.bones[host].localToWorld(new THREE.Vector3(M[0] * o[0] + M[1] * o[1] + M[2] * o[2], M[3] * o[0] + M[4] * o[1] + M[5] * o[2], M[6] * o[0] + M[7] * o[1] + M[8] * o[2]));
}
/**
 * Where a contact of his rig file acts now: on its digits' joints when it has `digits` (the knuckles: u 0 their roots, 1
 * their tips; on the bones when his fingers are bones, else where they are on his hand), else at its offset on its bone.
 */
function contactWorld(fig, c) {
  const b = fig.bones[c.bone];
  const R = fig.detailRig ?? humanDetailRig();
  const N = R ? prepared(R) : null;
  const ds = (c.digits ?? []).map((id) => N?.digits[id]).filter(Boolean);
  if (ds.length) {
    const at = new THREE.Vector3();
    let bone = c.bone;
    for (const d of ds) {
      const w = jointWorld(fig, fig.dd, d, Math.round((c.u ?? 0) * (d.joints.length - 1)));
      at.addScaledVector(w.at, 1 / ds.length);
      bone = w.bone;
    }
    return { bone: ds.length === 1 ? bone : c.bone, at };
  }
  return { bone: c.bone, at: c.at ? b.localToWorld(new THREE.Vector3(c.at[0], c.at[1], c.at[2])) : wp(b) };
}
/**
 * Each digit's grip on what a hand holds (kg; hook: hanging from it, the fingers take the weight): the force it presses
 * with (rig/rigDetail.js gripForces, the friction of his rig file's grip contact), where it touches (the mesh grip's
 * contacts, else its middle joint) and into what (the point it rests on, else the palm). Only up close, his digits bones.
 * Internal: they hold the thing, they do not push him.
 */
function digitGrip(fig, s, kg, hook, out) {
  const S = fig.dd;
  if (!S?.attached || !S.on?.hands[s]?.length) return;
  const R = S.R, N = S.N;
  const gc = Object.values(R.contacts ?? {}).find((c) => c.limb === 'grip' && c.bone === 'hand' + s);
  const pose = String(S.poses[s] ?? '');
  const mg = pose.startsWith('mesh:') ? S.meshGrip?.[s] : null;
  const touching = mg?.touch ? Object.keys(mg.touch).filter((id) => mg.touch[id].length) : null;
  const ids = S.on.hands[s];
  const Fs = gripForces(R, ids, kg, { mu: gc?.mu ?? 0.6, hook: hook || /^crimp/.test(pose), squeeze: 4, touching: touching?.length ? touching : null });
  const area = gc?.size ? Math.PI * gc.size[0] * gc.size[0] : 1.5e-4;
  const palm = new THREE.Vector3();
  for (const id of ids) palm.addScaledVector(jointWorld(fig, S, N.digits[id], 0).at, 1 / ids.length);
  for (const [id, F] of Object.entries(Fs)) {
    if (!(F > 0)) continue;
    const d = N.digits[id], t = mg?.touch?.[id]?.at(-1);
    const w = jointWorld(fig, S, d, t ? t.seg : 1);
    const at = t ? bindToWorld(fig, d.parent, t.on) : w.at;
    const into = t ? bindToWorld(fig, d.parent, t.at) : palm;
    const dir = into.clone().sub(at);
    if (dir.lengthSq() < 1e-10) dir.set(0, -1, 0);
    out.push({ kind: 'grip', internal: true, label: `${d.label}: grip`, bone: w.bone, digit: id, at: t ? at : w.at, dir: dir.normalize(), F, area, pressure: F / area });
  }
}
/**
 * The forces on him now (world): his clip's force tracks (FEAT-201: the human's rig file, sim/rigForces.js), the ground's
 * answer under each foot that bears him (his weight shared; on his toes the ball's small patch: its pressure up), what
 * each hand carries (the rifle on its grips, a carried load), fig.loads ([{ bone, F: [x, y, z] N, at?: [x, y, z] }]).
 * → [{ kind, label, bone, at: Vector3, dir: Vector3, F (N), area (m²), pressure (Pa) }].
 */
export function forcesNow(fig) {
  const out = [];
  const g = fig.group;
  if (!g || !fig.bones) return out;
  const G = g.matrixWorld.elements, k = Math.hypot(G[0], G[1], G[2]) || 1;
  const mass = massOf(fig), W = mass * 9.81;
  const ground = G[13];
  // the clip's own forces (its tracks on his contacts)
  const R = fig.detailRig ?? humanDetailRig();
  if (R?.forces && fig.current && fig.shown && R.forces[fig.shown]) {
    let C = RIG_F.get(R);
    if (!C) RIG_F.set(R, (C = compileRigForces(R)));
    const t = fig.current.time ?? 0;
    const n = sampleRigForces(C, fig.shown, Math.max(0, t - 0.05), t);
    const q = g.getWorldQuaternion(new THREE.Quaternion());
    for (let i = 0; i < n; i++) {
      const s = C.samples[i], c = s.contact;
      const b = c?.bone ? fig.bones[c.bone] : null;
      if (!b || !(s.F > 0)) continue;
      const on = contactWorld(fig, c);
      out.push({ kind: s.kind, label: `${c.id} ${s.kind}`, bone: on.bone, at: on.at, dir: new THREE.Vector3(s.dir[0], s.dir[1], s.dir[2]).applyQuaternion(q).normalize(), F: s.F, area: c.area, pressure: s.pressure });
    }
  }
  // the ground under his feet
  const feet = [];
  for (const s of ['L', 'R']) {
    const f = fig.bones['foot' + s];
    const p = wp(f);
    if ((p.y - ground) / k < 0.17) feet.push({ s, p });
  }
  const hanging = !feet.length;
  for (const { s, p } of feet) {
    const toe = fig.dd?.cur?.['toes' + s]?.[0] ?? 0;
    const tip = toe < -0.15;
    const at = tip ? (fig.dd?.bones?.['toes' + s] ? wp(fig.dd.bones['toes' + s]) : p) : p.clone().add(new THREE.Vector3(0, 0, 0.05 * k).applyQuaternion(fig.bones['foot' + s].getWorldQuaternion(new THREE.Quaternion())));
    at.y = ground;
    const F = W / feet.length, area = tip ? 0.006 : 0.022;
    out.push({ kind: 'ground', label: tip ? `ball of the ${s === 'L' ? 'left' : 'right'} foot` : `${s === 'L' ? 'left' : 'right'} foot`, bone: 'foot' + s, at, dir: new THREE.Vector3(0, 1, 0), F, area, pressure: F / area });
  }
  // what each hand carries
  for (const s of ['L', 'R']) {
    let m = 0;
    if (onGrip(fig, s)) m += 1.75;
    if (s === 'R' && heldObject(fig, s) === fig.parts?.knife) m += KNIFE_KG;
    for (const h of fig.carried ?? []) {
      const gr = h.userData?.carry?.grip, kg = h.userData?.carry?.kg ?? 10;
      if (gr === 'two') m += kg / 2;
      else if (s === 'R' && (gr === 'one' || gr === 'shoulder')) m += kg;
    }
    // (hanging by his hands: his weight on those that hold)
    if (hanging && fig.ikHand?.[s]) m += mass / (fig.ikHand.L && fig.ikHand.R ? 2 : 1);
    if (m > 0) {
      const F = m * 9.81, up = hanging && fig.ikHand?.[s];
      out.push({ kind: up ? 'hold' : 'load', label: up ? `${s === 'L' ? 'left' : 'right'} hand holds him` : `in the ${s === 'L' ? 'left' : 'right'} hand`, bone: 'hand' + s, at: wp(fig.bones['hand' + s]), dir: new THREE.Vector3(0, up ? 1 : -1, 0), F, area: 0.008, pressure: F / 0.008 });
      digitGrip(fig, s, m, !!up, out);
    }
  }
  for (const L of fig.loads ?? []) {
    const b = fig.bones[L.bone];
    if (!b) continue;
    const v = new THREE.Vector3(...(L.F ?? [0, 0, 0]));
    const F = v.length();
    if (!(F > 0)) continue;
    out.push({ kind: L.kind ?? 'push', label: L.label ?? `on the ${L.bone}`, bone: L.bone, at: L.at ? new THREE.Vector3(...L.at) : wp(b), dir: v.normalize(), F, area: L.area ?? 0.01, pressure: F / (L.area ?? 0.01) });
  }
  return out;
}
function massOf(fig) {
  if (fig.dd && fig.dd.mass != null && fig.dd.massFor === fig.body) return fig.dd.mass;
  const st = bodyStats(fig.body ?? null);
  if (fig.dd) (fig.dd.massFor = fig.body), (fig.dd.mass = st.mass || 80), (fig.dd.strength = st.strength || 1);
  return st.mass || 80;
}
// (the bones a muscle's chain reaches past its joint: the forces on them count)
const BELOW = { foreArmR: ['foreArmR', 'handR'], foreArmL: ['foreArmL', 'handL'], handR: ['handR'], handL: ['handL'], shinR: ['shinR', 'footR'], shinL: ['shinL', 'footL'], footR: ['footR'], footL: ['footL'], head: ['head'] };
const SQUEEZE = { fist: 0.35, crimp: 0.55, grip: 0.15, mesh: 0.15, pinch: 0.2 };
function muscleStep(fig, S, ids, dt) {
  const U = fig.mat?.userData?.uMus?.value, V = fig.mat?.userData?.uVn?.value;
  if (!U) return;
  if (!ids.length) {
    if (S.musLive) {
      U.fill(0);
      V?.fill(0);
      fig.musTense = null;
      fig.musLoad = null;
      S.mus = {};
      S.musLive = false;
    }
    return;
  }
  // (15 times a second: the loads are smoothed over a sixth of a second anyway, the uniforms kept between)
  S.musDt = (S.musDt ?? 1) + dt;
  if (S.musLive && S.musDt < 1 / 15) return;
  dt = S.musDt;
  S.musDt = 0;
  const G = fig.group.matrixWorld.elements, k = Math.hypot(G[0], G[1], G[2]) || 1;
  const F = forcesNow(fig);
  massOf(fig);
  const strength = S.strength ?? 1;
  const loads = (fig.musLoad ??= {});
  U.fill(0);
  if (V) V.fill(0);
  let most = 0;
  const sm = Math.min(1, 1 - Math.exp(-dt * 6));
  for (const id of ids) {
    const m = S.N.muscles[id];
    const jb = fig.bones[m.joint];
    if (!jb) continue;
    const j = wp(jb);
    const below = BELOW[m.joint] ?? m.chain;
    const parts = (m.chain.length ? m.chain : below).filter((n) => SEG[n]).map((n) => ({ m: SEG[n] * S.mass, at: comOf(fig, n).toArray() }));
    const fs = F.filter((f) => !f.internal && below.includes(f.bone)).map((f) => ({ at: f.at.toArray(), F: [f.dir.x * f.F, f.dir.y * f.F, f.dir.z * f.F] }));
    let tq = jointTorque(j.toArray(), parts, 9.81, fs) / k;
    // (a hand closed hard on something: the forearm's flexors at work whatever the lever)
    if (/^hand/.test(m.joint)) {
      const pose = String(S.poses[m.joint.slice(-1)] ?? '').split(':')[0];
      // (the fingers' grip on what it holds: their flexors' tendons pull past the wrist, ~2 cm a finger's lever)
      const s = m.joint.slice(-1);
      const grip = F.reduce((a, f) => a + (f.kind === 'grip' && f.internal && S.hands[s]?.includes(f.digit) && S.N.digits[f.digit].kind === 'finger' ? f.F : 0), 0);
      tq += Math.max((SQUEEZE[pose] ?? 0) * m.maxTorque, grip * 0.02);
    }
    const want = Math.max(muscleLoad({ maxTorque: m.maxTorque * strength }, tq), (fig.tense ?? 0) * 0.5);
    const cur = (S.mus[id] = (S.mus[id] ?? 0) + (want - (S.mus[id] ?? 0)) * sm);
    loads[id] = cur;
    if (!m.face) most = Math.max(most, cur);
  }
  // (the neck works with the rest: a hard lift strains it and the face with it)
  for (const id of ids) {
    const m = S.N.muscles[id];
    if (m.face) loads[id] = S.mus[id] = Math.max(S.mus[id] ?? 0, 0.85 * most);
    const L = loads[id] ?? 0;
    const sl = MUSCLE_SLOTS.indexOf(m.slot);
    if (sl >= 0) U[sl] = Math.max(U[sl], m.bulge * L);
    const vs = VEIN_SLOTS.indexOf(m.veins);
    if (V && vs >= 0) V[vs] = Math.max(V[vs], Math.min(1, L * 1.1));
    if (m.face && L > 0.5 && fig.face && !(fig.face.vocalExpr && fig.face.vocalExpr.expr !== 'strain')) fig.face.vocalExpr = { expr: 'strain', until: (fig.face.t ?? 0) + 0.25 };
  }
  U[11] = 1;
  fig.musTense = { armR: loads.bicepsR ?? 0, armL: loads.bicepsL ?? 0, thighR: loads.quadR ?? 0, thighL: loads.quadL ?? 0 };
  S.musLive = true;
}

/** What he has on now: { rung, digits, joints (digit bones attached), bones (in the skeleton his meshes use), whole (the near rung's baked hands), poses, muscles, loads }. */
export function detailStats(fig) {
  const S = fig?.dd;
  const meshes = (fig?.lod ?? []).filter((r) => r[1] === 'person' && r[0].isSkinnedMesh).map((r) => r[0]);
  const bones = meshes.reduce((a, m) => Math.max(a, m.skeleton?.bones.length ?? 0), 0);
  const fine = meshes.filter((m) => m.skeleton === S?.skel).reduce((a, m) => a + (m.geometry.attributes.position?.count ?? 0), 0);
  return {
    rung: fig?.rung ?? null, digits: S?.attached ? S.on?.digits.length ?? 0 : 0, joints: S?.attached ? S.list.length : 0, bones, fineVerts: fine,
    whole: S?.wholeOn ? `L:${S.poses.L}|R:${S.poses.R}` : null, poses: S ? { ...S.poses } : null, muscles: S?.musLive ? S.on?.muscles.length ?? 0 : 0, loads: fig?.musLoad ? { ...fig.musLoad } : null,
  };
}

/** View › LOD's input for a figure (rig/rigBench.js drawViewLod): his rig, where each bone and digit joint is now (a digit
 * joint not made yet: where it would be on its hand), the rung he is at, the tier's reaches and the quality's caps. */
export function figureLodInfo(fig) {
  const rig = fig.detailRig ?? humanDetailRig();
  if (!rig || !fig.bones) return null;
  const N = prepared(rig), S = fig.dd;
  const G = fig.group.matrixWorld.elements;
  const boneAt = (n, o) => {
    if (fig.bones[n]) return wp(fig.bones[n]);
    if (S?.attached && S.bones?.[n]) return wp(S.bones[n]);
    const d = o?.digit ? N.digits[o.digit] : null;
    if (d && fig.bones[d.parent]) return fig.bones[d.parent].localToWorld(new THREE.Vector3(...o.joint.at).sub(REST[d.parent]));
    return null;
  };
  const parents = Object.fromEntries(BONES.map((b) => [b[0], b[1]]));
  return { rig, boneAt, parentOf: (n) => parents[n] ?? null, head: wp(fig.bones.head), scale: Math.hypot(G[0], G[1], G[2]) || 1, rung: fig.rung ?? null, caps: caps() };
}

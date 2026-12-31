import * as THREE from 'three';
import { FACE_MARKS, markStage } from '../sim/faceMarks.js';
import { fromHead, regionAt } from '../sim/traceMap.js';
import { shapePulls, pullAt } from '../sim/headShape.js';
import { bloodColour } from '../sim/hitMarks.js';
import { ictHeadReady, ictAnchors, neckFrameOf } from './ictHead.js';

/**
 * Close combat's marks on his face drawn (FEAT-476, WP-FACEMARKS; the marks: sim/faceMarks.js, faceMarksOf), up close only
 * and with nothing new in the skin's program (it is nearly full: test/bodyFix.test.js, test/figureCompile.test.js):
 *  - a black eye: a bruise in the skin's scar slots (operator/skinShader.js uScA, uScB: a width < 0, its age the colour: dark
 *    red-purple, purple, yellow-green over its days) round the eye socket, and a split lip a wound there (its freshness: open
 *    and wet red closing to a line; a thin split, soft-edged: WP-FACEMARKS2), the lip round it a little darker and swollen
 *    while it swells (a small bruise slot after the others: faceMarks.json splitLip.tint): operator/rig.js showBruises puts
 *    them after his wounds, before his bruises, at rungs ≤ faceMarks.json lod.slots (faceMarkSlots);
 *  - the swelling (the black eye's puffy lids, the split lip's, the nose's): moves of his own moving ICT head
 *    (operator/ictHead.js IctHead: the close rung's), by pulls as sim/headShape.js's, put on when the marks' swelling
 *    moved a step (FaceSwell; IctHead.mix puts them back after a reset to rest); the near rung's shared still head none;
 *  - the black eye's lid shut partly by its swelling: the face's droop (operator/faceAnim.js setSwellLids; faceMarkLids);
 *  - the blood (the nosebleed's streak from the nostril over the lip and chin, fresh drops while it flows, more leaning
 *    forward; the split lip's at the cut and the corner of the mouth) on his trace map (sim/traceMap.js FLUIDS.blood; the
 *    near figures have one, render/traceFx.js): painted as it is (TraceMap.paint: WP-FACEMARKS2, the streak's stain by the
 *    rules, faceMarks.json paint, not thrown splats' faint share) along its path every paint.step m with a soft brush (no
 *    texel blocks: WP-FACEMARKS3), its colour bright arterial red (paint.fresh) to dried, kept as dry as its stage (TraceMap.keepDry: the map's own drying would brown a fresh nosebleed in a minute
 *    and a half); painted again at its stage when the marks moved a step (the old wiped and faded off first), so the Rig's
 *    age slider shows it fresh, dried and gone (faceMarksOn).
 * The points are the rules' head-local ones snapped to his head as it is (his face's shape): the nearest skin vertex of his
 * ICT head at rest.
 *
 *   faceMarkSlots(fig, marks)      → [[a4, b4]] the skin's slots for his marks (figure bind space; [] past lod.slots)
 *   faceMarkLids(marks)            → [his left lid, his right lid] shut by a black eye's swelling
 *   faceSwellStep(fig)             his own ICT head's swelling for fig.faceMarks (rig.js updateFace, at the close rung)
 *   faceMarksOn(fig, marks, now, o)   the blood on his trace map (o.lean 0..1, else his head's; nothing without a map)
 *   faceMarksBleed(marks)          → true when some mark has blood on him now (a map worth making: the Rig, human.html)
 *   stageColour(dry)               → the face's blood colour (sRGB) at that dryness (faceMarks.json paint.fresh .. dried)
 *   new FaceSwell(head)            .set(list, key) the swelling's moves on an IctHead; .reapply(); .key
 */
const K = FACE_MARKS.kinds;
const mirror = (p, side) => (side === 'R' ? [-p[0], p[1], p[2]] : [p[0], p[1], p[2]]);
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/** His head at rest (his own copy's, else the near rung's shared one): { H head-local, P0 figure bind space } or null. */
function restOf(fig) {
  const R = fig?.ictHead?.rest ?? fig?.ictNear ?? fig?.ictNearKept ?? null;
  return R?.H && R?.P0 ? R : null;
}
const SNAP = new WeakMap();
/**
 * A head-local point (the rules') on his skin in the figure's bind space: the nearest vertex of his head's skin at rest
 * within 1.2 cm (his face's own shape), else the point by the head's frame (sim/traceMap.js fromHead). Kept per rest head.
 */
export function snapHead(fig, h) {
  const R = restOf(fig), D = ictHeadReady();
  if (!R || !D) return fromHead(h);
  let C = SNAP.get(R);
  if (!C) SNAP.set(R, (C = new Map()));
  const key = h.join(',');
  const got = C.get(key);
  if (got) return got;
  const face = D.parts.find((p) => p.name === 'face');
  const H = R.H, n = face ? face.s + face.c : 0;
  let best = 0.012 * 0.012, bi = -1;
  for (let i = face?.s ?? 0; i < n; i++) {
    const d = (H[i * 3] - h[0]) ** 2 + (H[i * 3 + 1] - h[1]) ** 2 + (H[i * 3 + 2] - h[2]) ** 2;
    if (d < best) (best = d), (bi = i);
  }
  const p = bi < 0 ? fromHead(h) : [R.P0[bi * 3], R.P0[bi * 3 + 1], R.P0[bi * 3 + 2]];
  C.set(key, p);
  return p;
}

/** The skin's slots for his marks: a split lip's cut as a wound, a black eye as a bruise (figure bind space). */
export function faceMarkSlots(fig, marks) {
  const out = [], tints = [];
  if (!marks?.length || (fig.rung ?? 0) > FACE_MARKS.lod.slots) return out;
  for (const m of marks) {
    const S = markStage(m);
    if (!S) continue;
    if (m.kind === 'splitLip') {
      const C = K.splitLip.cut, c = mirror(C.at, m.side), P = snapHead(fig, c);
      // (its way across the lip, head-local to the figure's by the head's frame)
      const half = (C.len * (0.7 + 0.3 * m.sev)) / 2, L = Math.hypot(...C.along) || 1;
      const a0 = fromHead(c), a1 = fromHead([c[0] + (C.along[0] / L) * half, c[1] + (C.along[1] / L) * half, c[2] + (C.along[2] / L) * half]);
      const t = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
      out.push([[P[0] - t[0], P[1] - t[1], P[2] - t[2], C.width], [P[0] + t[0], P[1] + t[1], P[2] + t[2], Math.max(0.02, S.fresh)]]);
      // (WP-FACEMARKS2: the lip round it darker while it swells: a small bruise, after the others (the slots are four))
      const T = K.splitLip.tint;
      if (T && S.swell >= T.min) tints.push([[P[0], P[1], P[2], -T.radius * (0.5 + 0.5 * S.swell)], [P[0], P[1] + 0.001, P[2], clamp(T.age + T.ageBy * clamp((m.s ?? (m.age ?? 0) * K.splitLip.healS) / K.splitLip.healS))]]);
    } else if (m.kind === 'blackEye') {
      const Bz = K.blackEye.bruise, P = snapHead(fig, mirror(Bz.at, m.side));
      out.push([[P[0], P[1], P[2], -Bz.radius * (0.7 + 0.3 * m.sev)], [P[0], P[1] + 0.001, P[2], S.bruiseAge]]);
    }
  }
  return out.concat(tints);
}

/** [his left lid, his right lid] shut by a black eye's swelling (sim/faceMarks.js markStage lid). */
export function faceMarkLids(marks) {
  let l = 0, r = 0;
  for (const m of marks ?? []) {
    if (m.kind !== 'blackEye') continue;
    const v = markStage(m).lid;
    if (m.side === 'R') r = Math.max(r, v);
    else l = Math.max(l, v);
  }
  return [+l.toFixed(3), +r.toFixed(3)];
}

/** The swelling wanted: [{ kind, side, k }] (k in steps of a twentieth, none below one) and its key. */
function swellOf(marks) {
  const list = [];
  for (const m of marks ?? []) {
    if (!K[m.kind]?.swell?.pulls) continue;
    const k = Math.round(markStage(m).swell * 20) / 20;
    if (k > 0) list.push({ kind: m.kind, side: m.side, k });
  }
  return { list, key: list.map((q) => q.kind + q.side + q.k).join(',') };
}

/** (FaceSwell's) a kind's pulls for one side as sim/headShape.js's rules: his right's mirrored (x), from his right eye. */
const SIDE_RULES = new Map();
function sideRules(kind, side) {
  const key = kind + side;
  if (!SIDE_RULES.has(key)) {
    const pulls = K[kind].swell.pulls.map((P) => (side === 'R' ? { ...P, at: P.at && [-P.at[0], P.at[1], P.at[2]], move: P.move && [-P.move[0], P.move[1], P.move[2]] } : P));
    SIDE_RULES.set(key, { fields: { [kind]: { pulls } } });
  }
  return SIDE_RULES.get(key);
}

/**
 * The marks' swelling on an IctHead's own copy (operator/ictHead.js): head-local moves by the pulls (sim/headShape.js pullAt)
 * on his face's skin, turned to the figure's bind space by each vertex's frame (ictHead.js neckFrameOf), the normals by how
 * the moved triangles' normals changed. set() takes the last moves off and puts the new on; reapply() after a reset to rest.
 */
export class FaceSwell {
  constructor(head) {
    this.head = head;
    this.key = '';
    this.idx = new Uint32Array(0);
    this.d = new Float32Array(0);
    this.dn = new Float32Array(0);
  }
  /** The swelling for list [{ kind, side, k }] (key: its key). → true when the mesh changed. */
  set(list, key = '') {
    const I = this.head, H = I.H, P0 = I.P0, D = I.D, end = I.skinEnd ?? 0;
    const g = I.geometry, PA = g.getAttribute('position'), NA = g.getAttribute('normal');
    if (!PA || !H) return false;
    this.key = key;
    // the pulls, each side's anchors (his right's mark from his right eye: sideRules mirrors the rest)
    const A = ictAnchors(D, H), Qs = [];
    for (const q of list) {
      const anchors = q.side === 'R' ? { ...A, eye: [A.eye[1], A.eye[0]] } : A;
      for (const Q of shapePulls({ [q.kind]: q.k }, anchors, sideRules(q.kind, q.side))) Qs.push(Q);
    }
    const idx = [], dl = [];
    const m = [0, 0, 0], tmp = [0, 0, 0], F = {};
    if (Qs.length) for (let i = 0; i < end; i++) {
      const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
      m[0] = m[1] = m[2] = 0;
      for (const Q of Qs) pullAt(Q, x, y, z, m, tmp);
      if (Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2]) < 2e-6) continue;
      neckFrameOf(y, z, F);
      idx.push(i);
      for (let k = 0; k < 3; k++) dl.push(F.x[k] * m[0] + F.y[k] * m[1] + F.z[k] * m[2]);
    }
    // the last moves off, the new on (positions; the normals by the moved triangles')
    const p = PA.array, nn = NA?.array;
    this.offMesh(p, nn);
    this.idx = Uint32Array.from(idx);
    this.d = Float32Array.from(dl);
    this.dn = nn ? this.normalDeltas(P0, D.idx) : new Float32Array(this.d.length);
    this.reapply();
    for (const X of [PA, NA]) if (X) X.needsUpdate = true;
    return true;
  }
  /** (set's) the last moves taken off the mesh. */
  offMesh(p, nn) {
    for (let j = 0; j < this.idx.length; j++) {
      const i = this.idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p[i + k] -= this.d[j * 3 + k];
        if (nn) nn[i + k] -= this.dn[j * 3 + k];
      }
    }
  }
  /** Its moves again on a mesh put back to rest (IctHead.mix's). */
  reapply() {
    const g = this.head.geometry, p = g.getAttribute('position')?.array, nn = g.getAttribute('normal')?.array;
    if (!p) return;
    for (let j = 0; j < this.idx.length; j++) {
      const i = this.idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p[i + k] += this.d[j * 3 + k];
        if (nn) nn[i + k] += this.dn[j * 3 + k];
      }
    }
  }
  /** Its moves taken off (his marks gone, his own copy kept). */
  dispose() {
    const g = this.head.geometry, PA = g.getAttribute('position'), NA = g.getAttribute('normal');
    if (PA) this.offMesh(PA.array, NA?.array);
    for (const X of [PA, NA]) if (X) X.needsUpdate = true;
    this.idx = new Uint32Array(0);
    this.d = new Float32Array(0);
    this.dn = new Float32Array(0);
    this.key = '';
  }
  /** (set's) the moved vertices' normals' change: their triangles' area-weighted normals with the moves less without. */
  normalDeltas(P, I) {
    const n = this.idx.length, at = new Map();
    for (let j = 0; j < n; j++) at.set(this.idx[j], j);
    const N0 = new Float32Array(n * 3), N1 = new Float32Array(n * 3);
    const q = (v, k, moved) => P[v * 3 + k] + (moved && at.has(v) ? this.d[at.get(v) * 3 + k] : 0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (!at.has(a) && !at.has(b) && !at.has(c)) continue;
      for (const [moved, N] of [[false, N0], [true, N1]]) {
        const ux = q(b, 0, moved) - q(a, 0, moved), uy = q(b, 1, moved) - q(a, 1, moved), uz = q(b, 2, moved) - q(a, 2, moved);
        const vx = q(c, 0, moved) - q(a, 0, moved), vy = q(c, 1, moved) - q(a, 1, moved), vz = q(c, 2, moved) - q(a, 2, moved);
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const v of [a, b, c]) {
          const j = at.get(v);
          if (j === undefined) continue;
          N[j * 3] += nx;
          N[j * 3 + 1] += ny;
          N[j * 3 + 2] += nz;
        }
      }
    }
    const dn = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) {
      const l0 = Math.hypot(N0[j * 3], N0[j * 3 + 1], N0[j * 3 + 2]) || 1, l1 = Math.hypot(N1[j * 3], N1[j * 3 + 1], N1[j * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) dn[j * 3 + k] = N1[j * 3 + k] / l1 - N0[j * 3 + k] / l0;
    }
    return dn;
  }
}

/** His own ICT head's swelling for his marks now (operator/rig.js updateFace, at the close rung, his own copy shown). */
export function faceSwellStep(fig) {
  const I = fig?.ictHead;
  if (!I) return false;
  const W = swellOf(fig.faceMarks);
  if ((I.swell?.key ?? '') === W.key) return false;
  if (!W.list.length) {
    I.swell?.dispose();
    I.swell = null;
    return true;
  }
  return (I.swell ??= new FaceSwell(I)).set(W.list, W.key);
}

/** True when some mark has blood on him now (a nosebleed's or a split lip's, not yet faded). */
export function faceMarksBleed(marks) {
  for (const m of marks ?? []) if ((m.kind === 'nosebleed' || m.kind === 'splitLip') && markStage(m).blood > 0.02) return true;
  return false;
}

const PAINT = FACE_MARKS.paint;
const r5 = (x) => Math.round(x * 1e5) / 1e5;
/** The face's blood colour (sRGB) at dryness dry: paint.fresh (bright arterial red; else the wounds') to paint.dried. */
export function stageColour(dry = 0) {
  const fresh = PAINT.fresh ?? bloodColour(), D = PAINT.dried, k = clamp(dry);
  return [0, 1, 2].map((c) => fresh[c] + (D[c] - fresh[c]) * k);
}
/**
 * (faceMarksOn's) each mark's blood: [{ p (bind), stain, radius, dry, colour }] at its stage: the split lip's at its points,
 * the nosebleed's along its path every paint.step m to its reach (paint.reachMin + the rest × sev: to the chin when heavy).
 */
function bloodSpots(fig, m) {
  const S = markStage(m), out = [];
  if (!S || S.blood <= 0.02) return out;
  const Bl = m.kind === 'nosebleed' ? K.nosebleed.blood : m.kind === 'splitLip' ? K.splitLip.blood : null;
  if (!Bl) return out;
  const k = Bl.stain * S.blood * (PAINT.sevBase + (1 - PAINT.sevBase) * m.sev);
  const colour = stageColour(S.dry);
  const put = (q) => out.push({ p: snapHead(fig, mirror(q, m.side)), stain: clamp(k * q[3]), radius: Bl.radius, dry: S.dry, colour });
  if (m.kind === 'splitLip') {
    for (const q of Bl.at) put(q);
    return out;
  }
  const path = K.nosebleed.path;
  const seg = (i) => Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  let total = 0;
  for (let i = 1; i < path.length; i++) total += seg(i);
  let left = total * (PAINT.reachMin + (1 - PAINT.reachMin) * clamp(m.sev));
  put(path[0]);
  for (let i = 1; i < path.length && left > 1e-6; i++) {
    const A = path[i - 1], B = path[i], d = seg(i), n = Math.max(1, Math.ceil(d / PAINT.step));
    for (let j = 1; j <= n && (j / n) * d <= left + 1e-6; j++) put([0, 1, 2, 3].map((c) => r5(A[c] + (B[c] - A[c]) * (j / n))));
    left -= d;
  }
  return out;
}

const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** How far his head leans forward now (0 upright .. 1 face down): his head bone's skinning of his nose's line. */
function leanOf(fig) {
  const sk = fig.skel, i = sk?.bones?.findIndex((b) => b.name === 'head') ?? -1;
  if (i < 0) return 0;
  _m.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]);
  _a.fromArray(fromHead([0, 0, 0])).applyMatrix4(_m);
  _b.fromArray(fromHead([0, 0, 0.1])).applyMatrix4(_m);
  const d = _b.sub(_a).normalize();
  return clamp(-d.y / 0.7);
}

/**
 * The blood of his marks on his trace map (fig.traces: nothing without one): painted at their stage when they moved a step
 * (the old faded off first), fresh drops at the nostril while a nosebleed flows (every flow.every s at full flow, more
 * leaning forward: o.lean, else his head's). now: the clock the drops are counted by (the world's, the Rig's). → true when
 * something was painted.
 */
export function faceMarksOn(fig, marks, now = 0, o = {}) {
  const map = fig?.traces?.map;
  if (!map) return false;
  const st = map.faceBlood ?? (map.faceBlood = { key: '', painted: [], held: [], t: now, acc: 0, holdT: now });
  const list = marks ?? [];
  const key = list
    .filter((m) => m.kind !== 'blackEye')
    .map((m) => {
      const S = markStage(m);
      return m.kind + m.side + m.sev.toFixed(2) + ':' + Math.round(S.blood * 10) + ':' + Math.round(S.dry * 4);
    })
    .join(',');
  let did = false;
  fig.faceBloodOn = list.length > 0;
  if (key !== st.key) {
    // the old off (its texels, and a little wider: its runs), the new at its stage, painted as it is (TraceMap.paint)
    for (const H of st.held) map.wipe(H.g);
    for (const q of st.painted) map.fade(q.p, Math.max(q.radius * 3, 0.012), 1, 0);
    st.painted = [];
    st.held = [];
    for (const m of list) {
      const g = [], S = markStage(m);
      for (const q of bloodSpots(fig, m)) {
        if (regionAt(q.p) < 0) continue;
        map.paint(0, q.p, { fluid: 'blood', stain: q.stain, radius: q.radius, dry: q.dry, colour: q.colour, flow: S.flow > 0 ? PAINT.flow * S.flow : 0, soft: PAINT.soft ?? 0, minTexels: PAINT.minTexels, grain: PAINT.grain, out: g });
        st.painted.push(q);
        did = true;
      }
      if (g.length) st.held.push({ kind: m.kind, side: m.side, g: Int32Array.from(new Set(g)) });
    }
    st.key = key;
    st.holdT = now;
  }
  // kept as dry as its stage (not the map's own drying: a thin film's minute and a half), every paint.hold s
  if (st.held.length && Math.abs(now - st.holdT) >= PAINT.hold) {
    st.holdT = now;
    for (const H of st.held) {
      const m = list.find((q) => q.kind === H.kind && q.side === H.side);
      if (m && map.keepDry(H.g, markStage(m).dry)) did = true;
    }
  }
  // while a nosebleed flows: fresh drops at the nostril
  const dt = clamp(now - st.t, 0, 1);
  st.t = now;
  const NB = K.nosebleed, FL = NB.flow;
  for (const m of list) {
    if (m.kind !== 'nosebleed') continue;
    const S = markStage(m);
    if (!(S.flow > 0) || !(dt > 0)) continue;
    const lean = o.lean ?? leanOf(fig);
    st.acc += ((dt * S.flow) / FL.every) * (1 + lean * FL.lean);
    if (st.acc < 1) continue;
    st.acc = 0;
    const p = snapHead(fig, mirror(NB.nostril, m.side));
    map.splat(0, p, { fluid: 'blood', amount: FL.amount * (0.5 + 0.5 * m.sev), radius: FL.radius, dry: 0, colour: stageColour(S.dry), grain: PAINT.dropGrain });
    st.painted.push({ p, radius: FL.radius * 2 });
    if (st.painted.length > 64) st.painted.splice(0, st.painted.length - 64);
    did = true;
  }
  return did;
}

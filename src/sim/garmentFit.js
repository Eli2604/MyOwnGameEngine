/**
 * A garment taken off one figure fitted to another (FEAT-204, PLAN3 HD): the pirate's jacket, made from a picture and
 * split into pieces in 📦 Objects, on the soldier. Pure arrays (no three.js), so node fits it as the page does.
 *
 *  1. **The source's skeleton** from the figure it was taken from (its box, objects/garmentTag.js `source.box`): the
 *     average man's (the bind pose of operator/rig.js, which every garment of sim/clothDrape.js is cut on) scaled to
 *     his height, standing as a figure made from a picture stands, his arms hanging out at the angle his box's width
 *     says (an A-pose; a T-pose when they reach out level).
 *  2. **Moved bone by bone**: each vertex by the bones nearest it (their distance over each one's own girth: the
 *     torso's side is the torso's, the sleeve round the arm the arm's), at its place along the bone and its offset
 *     round it turned with the bone from his pose into the soldier's (his arms bent on his rifle), blended between
 *     bones where they meet (the armpit, the elbow).
 *  3. **Fitted by its offset over the skin** (sim/clothDrape.js bodyDistance, his own tissue by growOf): what was
 *     inside the new body pushed out to its stand-off (the kind's `off`, over what he wears under it: `under`), what
 *     stood further off than its ease drawn in to it (a fat pirate's jacket taken in on a lean soldier), a loose hem
 *     (a coat's skirts, a cloak) left to hang; the displacement smoothed over the mesh so it bends, not crumples.
 *  4. **Skinned to the new body's bones** (clothDrape.js weightsAt: the weights every garment of his has: a sleeve on
 *     his arm, a coat's skirts half with his thighs), a boot's sole wholly his foot's (rigid where it is stiff). A
 *     sleeve is what step 2 moved by an arm's bone (sleeveSide): skinned as his sleeves are (weightsAt's arm part), not
 *     as the trunk's cloth, which never takes the forearm's weights (WP-FIT4; the pirate's sleeves had kept his chest's
 *     from the elbow down, and the cuff stayed by his belly as he raised his arm: WP-FIX11).
 *
 *   fitGarment(mesh { pos, idx }, garment, { grow, under }) → D: the drape's form (operator/clothFigure.js
 *       drapeGeometry draws it, sim/clothDrape.js LiveCloth simulates or cuts it): { n, pos, nrm, idx, uv, depth,
 *       live, si, sw, edges, rest, bends, bendRest, off, kind, stats }
 *   rigidFit(pos, nrm, garment) → its positions in the frame of its attach point (headwear: the head's point)
 *   sourceFrame(garment) / toBind(p, F) / BIND / SOURCE_SEGMENTS
 */
import { SC } from '../operator/sculpt.js';
import { bodyDistance, weightsAt, BONE_NAMES } from './clothDrape.js';
import { GARMENT_KINDS } from '../objects/garmentTag.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrmz = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const sm01 = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};

/** The height of the average man's bind pose (his soles to the top of his head, m). */
export const FIG_H = 1.755;

/* ---------- the bind pose (operator/rig.js BONES, sculpt.js SC: the skeleton every garment is skinned on) ---------- */
const ARM = [0, 1].map((i) => ({ S: SC.ARMS[i].S ?? (i ? SC.P.SL : SC.P.SR), E: SC.ARMS[i].E, W: i ? SC.P.WL : SC.P.WR, side: i ? 'L' : 'R' }));
const LEG = [-1, 1].map((sx) => ({ hip: [sx * 0.1, 0.95, 0], knee: [sx * 0.115, 0.52, 0.045], ank: [sx * 0.125, 0.12, 0.005], side: sx < 0 ? 'R' : 'L' }));
const HAND = 0.17;
/** The bind pose's joints (m, figure space: +x his left, +y up, +z ahead). */
export const BIND = (() => {
  const J = { pelvis: [0, 0.84, 0], hips: [0, 0.97, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.47, 0.005], head: [0, 1.6, 0.01], top: [0, FIG_H, 0] };
  for (const A of ARM) {
    J['S' + A.side] = A.S.slice();
    J['E' + A.side] = A.E.slice();
    J['W' + A.side] = A.W.slice();
    J['H' + A.side] = add(A.W, mul(nrmz(sub(A.W, A.E)), HAND));
  }
  for (const L of LEG) {
    J['hip' + L.side] = L.hip.slice();
    J['knee' + L.side] = L.knee.slice();
    J['ank' + L.side] = L.ank.slice();
    J['toe' + L.side] = [L.ank[0], 0.03, L.ank[2] + 0.17];
  }
  return J;
})();
/** The head's frame in the bind pose (sculpt.js SC.P.H: origin, axes). */
export const HEAD_FRAME = SC.P.H;

/**
 * The bones a vertex is moved by: [name, from, to, girth x, girth z (m: the torso an ellipse, a limb round), the
 * body's part for its weights]. The trunk a chain up the middle; each arm and leg three.
 */
export const SOURCE_SEGMENTS = [
  ['pelvis', 'pelvis', 'hips', 0.18, 0.13],
  ['belly', 'hips', 'spine', 0.165, 0.12],
  ['chest', 'spine', 'chest', 0.165, 0.12],
  ['upperChest', 'chest', 'neck', 0.17, 0.12],
  ['neck', 'neck', 'head', 0.06, 0.06],
  ['head', 'head', 'top', 0.09, 0.1],
  ...['R', 'L'].flatMap((s) => [
    ['upperArm' + s, 'S' + s, 'E' + s, 0.055, 0.055],
    ['foreArm' + s, 'E' + s, 'W' + s, 0.045, 0.045],
    ['hand' + s, 'W' + s, 'H' + s, 0.04, 0.04],
    ['thigh' + s, 'hip' + s, 'knee' + s, 0.085, 0.085],
    ['shin' + s, 'knee' + s, 'ank' + s, 0.06, 0.06],
    ['foot' + s, 'ank' + s, 'toe' + s, 0.05, 0.05],
  ]),
];

/**
 * The source figure's joints (in the average man's units, his pose): the bind pose's trunk and legs, his arms
 * straight, hanging out at angle (°, from straight down; 90 a T-pose).
 */
export function sourceJoints(angle = 15) {
  const J = { ...BIND };
  const a = (angle * Math.PI) / 180;
  for (const A of ARM) {
    const s = A.side === 'L' ? 1 : -1;
    const d = [s * Math.sin(a), -Math.cos(a), 0];
    const L1 = len(sub(A.E, A.S)), L2 = len(sub(A.W, A.E));
    const S = A.S.slice();
    J['S' + A.side] = S;
    J['E' + A.side] = add(S, mul(d, L1));
    J['W' + A.side] = add(S, mul(d, L1 + L2));
    J['H' + A.side] = add(S, mul(d, L1 + L2 + HAND));
  }
  return J;
}
const ARM_REACH = (() => {
  const A = ARM[1];
  return len(sub(A.E, A.S)) + len(sub(A.W, A.E)) + HAND;
})();

/**
 * The frame of the figure a garment was taken from: { base (his soles' middle), s (his height over the average
 * man's), turn (rad about y: his facing), angle (°: his arms'), J (his joints) }. The angle from his box's width
 * (where his hands reach out to), unless the garment says it.
 */
export function sourceFrame(garment) {
  // (made on the bind pose itself, his arms bent as they are: a kit cloak draped on him, WP-D; nothing to move)
  if (garment?.source?.pose === 'bind') return { base: [0, 0, 0], s: 1, turn: 0, angle: null, J: BIND };
  const B = garment?.source?.box ?? garment?.box;
  if (!B) return { base: [0, 0, 0], s: 1, turn: 0, angle: 15, J: sourceJoints(15) };
  const H = B[1][1] - B[0][1];
  const s = H > 0.2 ? H / FIG_H : 1;
  const base = [(B[0][0] + B[1][0]) / 2, B[0][1], (B[0][2] + B[1][2]) / 2];
  let angle = garment?.source?.armAngle;
  if (angle == null) {
    const half = (B[1][0] - B[0][0]) / 2 / s;
    const sa = (half - 0.035 - Math.abs(ARM[1].S[0])) / ARM_REACH;
    angle = Math.max(4, Math.min(90, (Math.asin(Math.max(0, Math.min(1, sa))) * 180) / Math.PI));
  }
  return { base, s, turn: ((garment?.turn ?? 0) * Math.PI) / 180, angle, J: sourceJoints(angle) };
}
/** A point of the source's frame in the average man's units, his facing undone (still in his pose). */
export function toUnits(p, F) {
  const x = (p[0] - F.base[0]) / F.s, y = (p[1] - F.base[1]) / F.s, z = (p[2] - F.base[2]) / F.s;
  if (!F.turn) return [x, y, z];
  const c = Math.cos(-F.turn), sn = Math.sin(-F.turn);
  return [c * x + sn * z, y, -sn * x + c * z];
}

/** The smallest turn taking unit u to unit v, as a function on vectors. */
function turnBetween(u, v) {
  const c = dot(u, v);
  const ax = cross(u, v);
  const sn = len(ax);
  if (sn < 1e-8) {
    if (c > 0) return (r) => r;
    // (half a turn: about any axis square to u)
    const k = nrmz(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0]));
    return (r) => sub(mul(k, 2 * dot(k, r)), r);
  }
  const k = mul(ax, 1 / sn);
  return (r) => add(add(mul(r, c), mul(cross(k, r), sn)), mul(k, dot(k, r) * (1 - c)));
}
/** The segments of a pose pair (source joints J, target joints T): their ends, axes, lengths and turns. */
/** (bones that meet: a joint shared, or a limb's root and the trunk it hangs from: the shoulder, the hip) */
const MEET = [['upperArmL', 'chest'], ['upperArmL', 'upperChest'], ['upperArmR', 'chest'], ['upperArmR', 'upperChest'], ['thighL', 'pelvis'], ['thighL', 'belly'], ['thighR', 'pelvis'], ['thighR', 'belly']];
function segmentsOf(J, T = BIND) {
  const S = SOURCE_SEGMENTS.map(([name, a, b, rx, rz]) => {
    const A = J[a], B = J[b], A2 = T[a], B2 = T[b];
    const ab = sub(B, A), ab2 = sub(B2, A2);
    const L = len(ab) || 1e-6;
    return { name, a, b, A, ab, L2: L * L, u: mul(ab, 1 / L), A2, ab2, rx, rz, trunk: GROUP[name] === 'trunk', R: turnBetween(mul(ab, 1 / L), nrmz(ab2)) };
  });
  // each bone's neighbours (the only ones it is blended with: a forearm never with the belly it hangs beside)
  for (const s of S) s.meets = new Set(S.map((o, k) => (o === s || o.a === s.a || o.a === s.b || o.b === s.a || o.b === s.b || MEET.some(([x, y]) => (x === s.name && y === o.name) || (y === s.name && x === o.name)) ? k : -1)).filter((k) => k >= 0));
  return S;
}

/** Which part of the body each bone is (a garment's piece that is mostly one limb's keeps to that limb). */
const GROUP = { pelvis: 'trunk', belly: 'trunk', chest: 'trunk', upperChest: 'trunk', neck: 'trunk', head: 'trunk' };
for (const s of ['L', 'R']) for (const [b, g] of [['upperArm', 'arm'], ['foreArm', 'arm'], ['hand', 'arm'], ['thigh', 'leg'], ['shin', 'leg'], ['foot', 'leg']]) GROUP[b + s] = g + s;
/** (a cloth's room round a bone: a sleeve stands off the arm, a coat off the chest) */
const SLACK = 0.03;
/**
 * How near a point is to each bone: its distance over the bone's girth (and a cloth's room round it): the trunk's
 * an ellipse in x and z (its overshoot past an end too), a limb's round. → { nd (each bone's), t (along each) }.
 */
export function nearness(q, segs) {
  const n = segs.length;
  const nd = new Float64Array(n), tt = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const S = segs[i];
    const d = sub(q, S.A);
    const t = dot(d, S.ab) / S.L2;
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const r = sub(d, mul(S.ab, tc));
    nd[i] = S.trunk ? Math.hypot(r[0] / (S.rx + SLACK), r[2] / (S.rz + SLACK), r[1] / (Math.max(S.rx, S.rz) + SLACK)) : len(r) / (S.rx + SLACK);
    tt[i] = t;
  }
  return { nd, tt };
}
/**
 * Where a point of the source (in units, his pose) goes on the bind pose: by its nearest bone (of those allowed it: a
 * mask, else all) and the bones that meet it, blended by how near each is. → [x, y, z].
 */
/** The bone a point is moved by (the nearest of those allowed it: mapPoint's), its index in segs, or -1. */
function nearestBone(N, allow = null) {
  let bi = -1;
  for (let i = 0; i < N.nd.length; i++) if ((!allow || allow[i]) && (bi < 0 || N.nd[i] < N.nd[bi])) bi = i;
  return bi;
}
export function mapPoint(q, segs, allow = null, N = nearness(q, segs)) {
  const { nd, tt } = N;
  const n = segs.length;
  const bi = nearestBone(N, allow);
  if (bi < 0) return q.slice();
  const best = nd[bi], near = segs[bi].meets;
  let W = 0;
  const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const e = nd[i] - best;
    if (e > 1.2 || !near.has(i) || (allow && !allow[i])) continue;
    const w = Math.exp(-8 * e);
    const S = segs[i];
    const t = Math.max(-1, Math.min(2, tt[i]));
    const r = sub(sub(q, S.A), mul(S.ab, t));
    const p = add(add(S.A2, mul(S.ab2, t)), S.R(r));
    out[0] += w * p[0];
    out[1] += w * p[1];
    out[2] += w * p[2];
    W += w;
  }
  return W > 0 ? mul(out, 1 / W) : q.slice();
}

/**
 * The bones each vertex may follow, by the piece of mesh it is in (its connected part): a part that is mostly one
 * limb's (a sleeve made apart, a boot) keeps to that limb and the trunk where it meets it; a part mostly the trunk's (a
 * coat's body, or a coat and its sleeves made as one) takes a limb only outside the trunk's girth (its sleeves beyond
 * his sides), so the coat's side by his arm stays the coat's. → per vertex a mask over segs (welded ids'), or null.
 */
function allowedBones(N, W, idx, segs) {
  const n = W.length;
  // its connected parts (on the welded ids)
  const root = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(W[idx[t]]), b = find(W[idx[t + 1]]), c = find(W[idx[t + 2]]);
    root[b] = a;
    root[find(c)] = a;
  }
  const groups = segs.map((s) => GROUP[s.name]);
  const count = new Map();
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const { nd } = N[i];
    let bi = 0;
    for (let k = 1; k < nd.length; k++) if (nd[k] < nd[bi]) bi = k;
    const r = find(i);
    let C = count.get(r);
    if (!C) count.set(r, (C = { all: 0 }));
    C.all++;
    C[groups[bi]] = (C[groups[bi]] ?? 0) + 1;
  }
  const masks = new Map();
  const trunkIdx = segs.map((s, k) => (s.trunk ? k : -1)).filter((k) => k >= 0);
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const r = find(i);
    const C = count.get(r);
    let dom = null;
    for (const [g, c] of Object.entries(C)) if (g !== 'all' && c > 0.6 * C.all) dom = g;
    if (dom && dom !== 'trunk') {
      // (a limb's own part: its bones, and the trunk's that meet them)
      let m = masks.get(dom);
      if (!m) {
        m = segs.map((s, k) => groups[k] === dom || [...s.meets].some((o) => groups[o] === dom));
        masks.set(dom, m);
      }
      out[i] = m;
    } else {
      // (the trunk's part: a limb only where the vertex is outside his trunk's girth)
      const { nd } = N[i];
      const inTrunk = Math.min(...trunkIdx.map((k) => nd[k])) < 1.1;
      out[i] = inTrunk ? segs.map((s, k) => s.trunk || groups[k].startsWith('leg')) : null;
    }
  }
  return out;
}

/** The mesh's vertices welded by place (a part's split normals, its pieces' shared edges): → Int32Array (vertex → its first). */
function weld(pos, q = 1e-5) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / q)},${Math.round(pos[i * 3 + 1] / q)},${Math.round(pos[i * 3 + 2] / q)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, (out[i] = i));
    else out[i] = j;
  }
  return out;
}
/** Each welded vertex's neighbours along the mesh's edges (on the welded ids). */
function neighbours(idx, W, n) {
  const N = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = W[idx[t + k]], b = W[idx[t + ((k + 1) % 3)]];
      if (a === b) continue;
      if (!N[a].includes(b)) N[a].push(b);
      if (!N[b].includes(a)) N[b].push(a);
    }
  return N;
}
/** Area-weighted vertex normals of a mesh (each vertex its own triangles': a split crease stays sharp). */
export function vertexNormals(pos, idx) {
  const nrm = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
    const e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const f = cross(e1, e2);
    for (const v of [a, b, c]) (nrm[v] += f[0]), (nrm[v + 1] += f[1]), (nrm[v + 2] += f[2]);
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l;
    nrm[i + 1] /= l;
    nrm[i + 2] /= l;
  }
  return nrm;
}

/** The body part a vertex of a kind is skinned as (clothDrape.js weightsAt's parts); sleeve: moved by an arm's bone. */
function partOf(kind, p, sleeve = false) {
  if (kind === 'footwear') return 'feet';
  // (a sleeve its arm's, by the side it is on now, as clothDrape.js skins a garment's hands and sleeves)
  if (sleeve && kind !== 'trousers') return p[0] < 0 ? 'armR' : 'armL';
  if (kind === 'headwear' || kind === 'eyewear') return 'head';
  if (kind === 'scarf') return p[1] > 1.47 ? 'neck' : 'torso';
  // (a trouser leg its leg's; a skirt the torso's, its hem half with his thighs)
  if (kind === 'trousers' && p[1] < 0.95) return p[0] < 0 ? 'legR' : 'legL';
  return 'torso';
}

/**
 * The garment (its mesh in the source figure's frame: { pos, idx }) fitted to the bind pose and its body. opts:
 * grow (p, d, n → m: his tissue over the average man's, clothDrape.js growOf), under (p → m: what he wears under it
 * there, out from his skin: a carrier, his own boots), extra (p → m: the distance of what it hangs over besides his
 * body, a breastplate: kept its stand-off from the nearer, as sim/clothDrape.js drapeGarment's extra), smooth (passes,
 * 3). → D (see the head of this file).
 */
export function fitGarment(mesh, garment, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const K = GARMENT_KINDS[garment?.kind] ?? GARMENT_KINDS.top;
  const F = sourceFrame(garment);
  const segs = segmentsOf(F.J);
  const src = mesh.pos, idx = mesh.idx;
  const n = src.length / 3;
  const W = weld(src);
  // 1–2: into the bind pose, bone by bone (once a welded place), each part of the mesh by the bones it may follow
  const Q = new Array(n), NN = new Array(n);
  for (let i = 0; i < n; i++) if (W[i] === i) (Q[i] = toUnits([src[i * 3], src[i * 3 + 1], src[i * 3 + 2]], F)), (NN[i] = nearness(Q[i], segs));
  const allow = allowedBones(NN, W, idx, segs);
  const mapped = new Float64Array(n * 3);
  // (a sleeve: moved by an arm's bone, so skinned as his arm's in 4)
  const sleeve = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const w = W[i];
    sleeve[i] = GROUP[segs[nearestBone(NN[w], allow[w])]?.name]?.startsWith('arm') ? 1 : 0;
    if (w !== i) {
      mapped[i * 3] = mapped[w * 3];
      mapped[i * 3 + 1] = mapped[w * 3 + 1];
      mapped[i * 3 + 2] = mapped[w * 3 + 2];
      continue;
    }
    const p = mapPoint(Q[i], segs, allow[i], NN[i]);
    mapped[i * 3] = p[0];
    mapped[i * 3 + 1] = p[1];
    mapped[i * 3 + 2] = p[2];
  }
  // 3: its offset over his skin: pushed out to its stand-off, drawn in to its ease; a loose hem left to hang
  const off = (garment?.off ?? K.off ?? 0.01) + (opts.extraOff ?? 0);
  const ease = garment?.ease ?? K.ease ?? 0.03;
  const under = opts.under ?? null;
  const out = [0, 0, 0];
  const disp = new Float64Array(n * 3);
  const looseAt = (p) => (K.loose ? sm01((0.94 - p[1]) / 0.12) : 0);
  // (his body's distance, or what it hangs over's when that is nearer: its way out that one's)
  const X = opts.extra ?? null;
  const distance = (p, o3) => {
    let d = bodyDistance(p, opts.grow ?? null, o3);
    if (X) {
      const e = X(p);
      if (e < d) {
        d = e;
        const h = 1e-3;
        const gx = X([p[0] + h, p[1], p[2]]) - X([p[0] - h, p[1], p[2]]), gy = X([p[0], p[1] + h, p[2]]) - X([p[0], p[1] - h, p[2]]), gz = X([p[0], p[1], p[2] + h]) - X([p[0], p[1], p[2] - h]);
        const l = Math.hypot(gx, gy, gz) || 1;
        (o3[0] = gx / l), (o3[1] = gy / l), (o3[2] = gz / l);
      }
    }
    return d;
  };
  const target = (p) => {
    const d = distance(p, out);
    const o = off + (under ? under(p) : 0);
    const loose = looseAt(p);
    let d2;
    if (d < o) d2 = o;
    else d2 = o + ease * Math.tanh((d - o) / ease);
    // (a loose hem: kept as it hung, only out of him)
    d2 = d2 * (1 - loose) + Math.max(d, o) * loose;
    return [d2 - d, out[0], out[1], out[2]];
  };
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const p = [mapped[i * 3], mapped[i * 3 + 1], mapped[i * 3 + 2]];
    const [k, nx, ny, nz] = target(p);
    disp[i * 3] = nx * k;
    disp[i * 3 + 1] = ny * k;
    disp[i * 3 + 2] = nz * k;
  }
  // (smoothed over the mesh: the fit bends the cloth, it does not crumple it; then nothing left inside him)
  const N = neighbours(idx, W, n);
  const passes = opts.smooth ?? 3;
  for (let s = 0; s < passes; s++) {
    const nx = new Float64Array(disp);
    for (let i = 0; i < n; i++) {
      if (W[i] !== i || !N[i].length) continue;
      let x = 0, y = 0, z = 0;
      for (const j of N[i]) (x += disp[j * 3]), (y += disp[j * 3 + 1]), (z += disp[j * 3 + 2]);
      const m = N[i].length;
      nx[i * 3] = 0.5 * disp[i * 3] + 0.5 * (x / m);
      nx[i * 3 + 1] = 0.5 * disp[i * 3 + 1] + 0.5 * (y / m);
      nx[i * 3 + 2] = 0.5 * disp[i * 3 + 2] + 0.5 * (z / m);
    }
    disp.set(nx);
  }
  const pos = new Float32Array(n * 3);
  const depth = new Float32Array(n);
  let pushed = 0, inside = 0;
  for (let i = 0; i < n; i++) {
    const w = W[i];
    if (w !== i) {
      pos[i * 3] = pos[w * 3];
      pos[i * 3 + 1] = pos[w * 3 + 1];
      pos[i * 3 + 2] = pos[w * 3 + 2];
      depth[i] = depth[w];
      continue;
    }
    let p = [mapped[i * 3] + disp[i * 3], mapped[i * 3 + 1] + disp[i * 3 + 1], mapped[i * 3 + 2] + disp[i * 3 + 2]];
    let d = distance(p, out);
    const o = off + (under ? under(p) : 0);
    if (d < o) {
      if (d < 0) inside++;
      pushed++;
      // (the field is sampled on a grid: a few steps along its way out)
      for (let k = 0; k < 4 && d < o - 0.001; k++) {
        p = add(p, mul([out[0], out[1], out[2]], o - d));
        d = distance(p, out);
      }
    }
    pos[i * 3] = p[0];
    pos[i * 3 + 1] = p[1];
    pos[i * 3 + 2] = p[2];
    depth[i] = d;
  }
  // 4: skinned to his bones (a boot's sole wholly his foot's); its loose hem live
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), live = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const L = looseAt(p);
    let w;
    if (garment?.kind === 'footwear' && p[1] < 0.1) w = [[BONE_NAMES.indexOf(p[0] < 0 ? 'footR' : 'footL'), 1]];
    else w = weightsAt(p, partOf(garment?.kind, p, sleeve[i] === 1), L > 0.3);
    for (let k = 0; k < 4; k++) {
      si[i * 4 + k] = w[k]?.[0] ?? 0;
      sw[i * 4 + k] = w[k]?.[1] ?? 0;
    }
    live[i] = L > 0.3 && depth[i] > off + 0.015 ? 0.6 * L : 0;
  }
  const nrm = vertexNormals(pos, idx);
  // its cloth's coordinates (m): each vertex projected along its normal's main axis (the weave's scale and the seams)
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const ax = Math.abs(nrm[i * 3]), ay = Math.abs(nrm[i * 3 + 1]), az = Math.abs(nrm[i * 3 + 2]);
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (ax >= ay && ax >= az) (uv[i * 2] = z), (uv[i * 2 + 1] = y);
    else if (ay >= az) (uv[i * 2] = x), (uv[i * 2 + 1] = z);
    else (uv[i * 2] = x), (uv[i * 2 + 1] = y);
  }
  // its edges and bends (the live cloth's net, a blade's cut: clothDrape.js LiveCloth)
  const E = new Map(), opp = new Map(), bendsTmp = [];
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)], c = idx[t + ((k + 2) % 3)];
      const key = a < b ? a * n + b : b * n + a;
      if (!E.has(key)) E.set(key, [Math.min(a, b), Math.max(a, b)]);
      const o = opp.get(key);
      if (o === undefined) opp.set(key, c);
      else if (o !== -1) {
        bendsTmp.push(o, c);
        opp.set(key, -1);
      }
    }
  const edges = new Uint32Array(E.size * 2), rest = new Float32Array(E.size);
  let e = 0;
  for (const [a, b] of E.values()) {
    edges[e * 2] = a;
    edges[e * 2 + 1] = b;
    rest[e] = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
    e++;
  }
  const bends = Uint32Array.from(bendsTmp), bendRest = new Float32Array(bends.length / 2);
  for (let k = 0; k < bendRest.length; k++) {
    const a = bends[k * 2], b = bends[k * 2 + 1];
    bendRest[k] = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  }
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return {
    n, pos, nrm, idx: Uint32Array.from(idx), uv, depth, live, si, sw, edges, rest, bends, bendRest, off, pin: null, panel: null,
    kind: garment?.kind ?? 'top',
    stats: { verts: n, pushed, inside, scale: +F.s.toFixed(3), armAngle: F.angle == null ? null : +F.angle.toFixed(1), ms: +ms.toFixed(1) },
  };
}

/**
 * A rigid garment (a hat, glasses: GARMENT_KINDS fit 'rigid') in the frame of its attach point on the head (the
 * human's rig file's `head` point: [0, 0.064, -0.012] in the head's frame): its place on the source's head kept,
 * scaled to the new one, lifted off his crown where the old head was smaller (its outer surface only: a hat's
 * underside, made by the picture, sits inside any head). pos, nrm in the source's frame; at: the point's offset in
 * the head's frame. → { pos (Float32Array, in the point's frame), lift (m) }.
 */
export function rigidFit(pos, nrm, garment, at = [0, 0.064, -0.012]) {
  const F = sourceFrame(garment);
  const O = add(HEAD_FRAME.o, at);
  const n = pos.length / 3;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const q = sub(toUnits([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], F), O);
    P[i * 3] = q[0];
    P[i * 3 + 1] = q[1];
    P[i * 3 + 2] = q[2];
  }
  // (his head an ellipsoid in its frame, clothDrape.js's: its centre from the point)
  const C = sub([0, 0.028, -0.012], at), R = [0.083, 0.098, 0.106];
  let lift = 0;
  if (garment?.kind === 'headwear')
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] - C[0], y = P[i * 3 + 1] - C[1], z = P[i * 3 + 2] - C[2];
      if (y < 0) continue;
      // (the outer surface: its normal away from his head)
      if (nrm && nrm[i * 3] * x + nrm[i * 3 + 1] * y + nrm[i * 3 + 2] * z <= 0) continue;
      const k = Math.hypot(x / R[0], y / R[1], z / R[2]);
      if (k >= 1.04) continue;
      // (how far up till it is out of him)
      const r2 = 1.04 * 1.04 - (x / R[0]) ** 2 - (z / R[2]) ** 2;
      if (r2 <= 0) continue;
      lift = Math.max(lift, Math.sqrt(r2) * R[1] - y);
    }
  lift = Math.min(0.06, lift);
  if (lift > 0) for (let i = 0; i < n; i++) P[i * 3 + 1] += lift;
  return { pos: P, lift };
}

/**
 * A fitted garment cut back into its parts (each a run of its vertices: [start, count] — the parts of a library
 * object, one material each, fitted as one so they move as one): each its own D (its triangles, edges and bends
 * those within it). → [D…].
 */
export function splitFitted(D, ranges) {
  return ranges.map(([v0, nv]) => {
    const v1 = v0 + nv;
    const inR = (v) => v >= v0 && v < v1;
    const idx = [];
    for (let t = 0; t < D.idx.length; t += 3) if (inR(D.idx[t]) && inR(D.idx[t + 1]) && inR(D.idx[t + 2])) idx.push(D.idx[t] - v0, D.idx[t + 1] - v0, D.idx[t + 2] - v0);
    const edges = [], rest = [], bends = [], bendRest = [];
    for (let e = 0; e < D.rest.length; e++) if (inR(D.edges[e * 2]) && inR(D.edges[e * 2 + 1])) edges.push(D.edges[e * 2] - v0, D.edges[e * 2 + 1] - v0), rest.push(D.rest[e]);
    for (let e = 0; e < D.bendRest.length; e++) if (inR(D.bends[e * 2]) && inR(D.bends[e * 2 + 1])) bends.push(D.bends[e * 2] - v0, D.bends[e * 2 + 1] - v0), bendRest.push(D.bendRest[e]);
    return {
      n: nv,
      pos: D.pos.slice(v0 * 3, v1 * 3), nrm: D.nrm.slice(v0 * 3, v1 * 3), uv: D.uv.slice(v0 * 2, v1 * 2),
      depth: D.depth.slice(v0, v1), live: D.live.slice(v0, v1), si: D.si.slice(v0 * 4, v1 * 4), sw: D.sw.slice(v0 * 4, v1 * 4),
      idx: Uint32Array.from(idx), edges: Uint32Array.from(edges), rest: Float32Array.from(rest), bends: Uint32Array.from(bends), bendRest: Float32Array.from(bendRest),
      off: D.off, pin: null, panel: null, kind: D.kind,
    };
  });
}

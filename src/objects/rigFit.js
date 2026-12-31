/**
 * A four-legged animal's skeleton fitted to a mesh of the library (a camel made from a photo), so it
 * walks, trots, canters, grazes and lies down as the horse does: the same bones, by the same names,
 * as render/beasts.js (its BONES, PARENT), posed by its poseBeast; render/fittedBeast.js skins the
 * object's own mesh to them. An entry's rig (objects/modelLibrary.js):
 *
 *   { kind: 'quadruped', like: 'horse', forward: '+x' | '-x' | '+z' | '-z', yaw (rad, turns its frame
 *     to the bones': its head along +z), scale (× its entry's size), shoulder, width, length, height
 *     (m, as fitted), bones: { name: [x, y, z] } (in the bones' frame: x its left, y up, z its head) }
 *
 * The fit, from its vertices alone:
 *  - its long way (x or z) is its body; its head the end that stands higher (a tail hangs), unless told;
 *  - its feet: what is near the ground, in four (front and hind by 2-means along it, left and right);
 *  - its belly and back: the lowest and highest of its middle (between the feet, where no leg is);
 *  - its legs' joints as the horse's are (render/beasts.js BODIES.horse: fore and hind), to its length;
 *  - its neck and head: its middle line ahead of the shoulders; its tail: behind the hips, hanging.
 * Its skin weights (rigWeights): each vertex to the bones nearest it (a leg's only on its own side,
 * fore or hind, and below the body), its body spread between hips, body and chest by where it is.
 */

import { normalizeSkeleton } from '../rig/rigSkeleton.js';
import { boneSegments, autoWeights } from '../rig/skinWeights.js';
import { normalizeHuman, humanWeights, humanSummary, describeHuman, HUMAN_BONES, HUMAN_PARENT, HUMAN_CLIPS } from './humanFit.js';
import TRUNK from '../files/rules/trunkFit.json' with { type: 'json' };

export const RIG_BONES = ['body', 'hips', 'chest', 'neck', 'neck2', 'head', 'jaw', 'earL', 'earR', 'tail0', 'tail1', 'tail2', 'tail3'];
export const RIG_LEGS = ['LF', 'RF', 'LH', 'RH'];
for (const L of RIG_LEGS) for (let k = 0; k < 4; k++) RIG_BONES.push(L + k);
RIG_BONES.push('trunk0', 'trunk1', 'trunk2', 'trunk3', 'lance', 'shield');
export const RIG_PARENT = { trunk0: 'head', trunk1: 'trunk0', trunk2: 'trunk1', trunk3: 'trunk2', lance: 'body', shield: 'body', body: null, hips: 'body', chest: 'body', neck: 'chest', neck2: 'neck', head: 'neck2', jaw: 'head', earL: 'head', earR: 'head', tail0: 'hips', tail1: 'tail0', tail2: 'tail1', tail3: 'tail2' };
for (const L of RIG_LEGS) for (let k = 0; k < 4; k++) RIG_PARENT[L + k] = k ? L + (k - 1) : L[1] === 'F' ? 'chest' : 'hips';

/**
 * The animals a rig can move as (their gaits and acts: render/beasts.js poseBeast, sim/animals.js); a boar, an
 * elephant, a goat and a fox their own (FEAT-215: not a sheep's, a cow's, a sheep's and a deer's; their gait numbers in
 * rigs/animals.rig.json hoofed).
 */
export const RIG_LIKE = ['horse', 'deer', 'cattle', 'sheep', 'boar', 'elephant', 'goat', 'fox'];

// the horse's legs (render/beasts.js BODIES.horse fore.j, hind.j): each joint's height as a share of
// the leg's (hoof 0, top 1) and how far ahead of the hoof it is (× the leg's length)
const LEG_SHAPE = {
  F: [[1, 0.047], [0.685, -0.016], [0.323, 0], [0, 0]],
  H: [[1, 0.082], [0.673, 0.19], [0.32, -0.027], [0, 0]],
};

const YAW = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };

/** Points turned about y by yaw (radians), as THREE.Matrix4().makeRotationY(yaw) turns them. */
export function turnY(pos, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const out = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 3) {
    const x = pos[k], z = pos[k + 2];
    out[k] = c * x + s * z;
    out[k + 1] = pos[k + 1];
    out[k + 2] = -s * x + c * z;
  }
  return out;
}

const pct = (arr, q) => {
  if (!arr.length) return NaN;
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};
const mean = (arr) => arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
const midOf = (arr) => (Math.min(...arr) + Math.max(...arr)) / 2;

/**
 * Of the points near the ground (ks: their indices; X, Z: a point's across and along), those of its feet (FEAT-215):
 * the points in pieces (touching cells of a grid seen from above, 2 % of its length), and only the pieces of a fifth of
 * the biggest's points or more: a hoof, a sole, each toe of a cloven hoof; not a trunk's tip, a tail's or an ear's
 * that reaches down (a few points apart). All of them when that would leave none.
 */
export function feetOnly(ks, X, Z, len) {
  if (ks.length < 8) return ks;
  const c = 0.02 * Math.max(1e-3, len);
  const cell = new Map();
  for (const k of ks) {
    const key = Math.floor(X(k) / c) + ',' + Math.floor(Z(k) / c);
    if (!cell.has(key)) cell.set(key, []);
    cell.get(key).push(k);
  }
  const seen = new Set(), pieces = [];
  for (const start of cell.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const todo = [start], pts = [];
    while (todo.length) {
      const key = todo.pop();
      pts.push(...cell.get(key));
      const [i, j] = key.split(',').map(Number);
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          const nk = i + di + ',' + (j + dj);
          if (cell.has(nk) && !seen.has(nk)) seen.add(nk), todo.push(nk);
        }
    }
    pieces.push(pts);
  }
  const most = Math.max(...pieces.map((p) => p.length));
  const out = pieces.filter((p) => p.length >= 0.2 * most).flat();
  return out.length ? out : ks;
}
const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000);

/** Which way its head is (in its entry's frame): '+x' | '-x' | '+z' | '-z'. */
export function headOf(pos) {
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pos.length; k += 3) for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], pos[k + a])), (mx[a] = Math.max(mx[a], pos[k + a]));
  const ax = mx[0] - mn[0] >= mx[2] - mn[2] ? 0 : 2;
  const L = mx[ax] - mn[ax];
  // the top of each end (its outer fifth): a head and neck stand up, a tail hangs
  let lo = -Infinity, hi = -Infinity;
  for (let k = 0; k < pos.length; k += 3) {
    const u = pos[k + ax];
    if (u < mn[ax] + 0.2 * L) lo = Math.max(lo, pos[k + 1]);
    if (u > mx[ax] - 0.2 * L) hi = Math.max(hi, pos[k + 1]);
  }
  return (hi >= lo ? '+' : '-') + (ax === 0 ? 'x' : 'z');
}

/**
 * Fit the skeleton to a mesh's vertices (pos: xyz in its entry's frame, y up, its feet on the ground).
 * o: { forward ('+x' … : where its head is; else found), like ('horse'), height (m: its size then; else as it is) }.
 * → its rig (see above).
 */
export function fitQuadruped(pos, o = {}) {
  const forward = YAW[o.forward] != null ? o.forward : headOf(pos);
  const yaw = YAW[forward];
  let P = turnY(pos, yaw);
  const n = P.length / 3;
  if (n < 8) throw new Error('Too few vertices to fit a skeleton to.');
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) (y0 = Math.min(y0, P[k * 3 + 1])), (y1 = Math.max(y1, P[k * 3 + 1]));
  const scale = o.height > 0 ? o.height / Math.max(1e-6, y1 - y0) : 1;
  if (scale !== 1) P = P.map((v) => v * scale);
  y0 *= scale;
  y1 *= scale;
  const H = y1 - y0;
  let zMin = Infinity, zMax = -Infinity, xMid = 0;
  for (let k = 0; k < n; k++) (zMin = Math.min(zMin, P[k * 3 + 2])), (zMax = Math.max(zMax, P[k * 3 + 2])), (xMid += P[k * 3] / n);
  const len = zMax - zMin;
  const X = (k) => P[k * 3] - xMid, Y = (k) => P[k * 3 + 1], Z = (k) => P[k * 3 + 2];

  // its feet: what is near the ground, front and hind (2-means along it), left and right; only the soles of its legs
  // (FEAT-215: an elephant's trunk tip on the ground is not a foot: a small piece apart, see feetOnly)
  const low = feetOnly(
    Array.from({ length: n }, (_, k) => k).filter((k) => Y(k) < y0 + 0.08 * H),
    X,
    Z,
    len,
  );
  let cF = zMax - 0.3 * len, cH = zMin + 0.3 * len;
  for (let it = 0; it < 12; it++) {
    const f = [], h = [];
    for (const k of low) (Math.abs(Z(k) - cF) < Math.abs(Z(k) - cH) ? f : h).push(Z(k));
    if (f.length) cF = mean(f);
    if (h.length) cH = mean(h);
  }
  if (cF < cH) [cF, cH] = [cH, cF];
  if (cF - cH < 0.2 * len) (cF = zMax - 0.3 * len), (cH = zMin + 0.3 * len); // (its feet together: as a horse stands)
  const zMid = (cF + cH) / 2;
  const feet = {};
  for (const id of RIG_LEGS) {
    const front = id[1] === 'F', left = id[0] === 'L';
    const ks = low.filter((k) => (Math.abs(Z(k) - cF) < Math.abs(Z(k) - cH)) === front && X(k) > 0 === left);
    // (its sole's middle: the middle of its extent, not the mean of its points, which a sole's dense toe pulls ahead)
    const zs = ks.map(Z), xs = ks.map(X);
    feet[id] = [ks.length ? midOf(xs) : (left ? 1 : -1) * 0.08 * len, y0 + 0.02 * H, ks.length ? midOf(zs) : front ? cF : cH];
  }
  // (the shoulders and the hips over the feet's middles)
  if (low.length) (cF = (feet.LF[2] + feet.RF[2]) / 2), (cH = (feet.LH[2] + feet.RH[2]) / 2);

  // its belly and back, in the middle (between its legs); its back over the shoulders and the hips
  const span = Math.abs(cF - cH);
  const slab = (z, w) => {
    const ys = [];
    for (let k = 0; k < n; k++) if (Math.abs(Z(k) - z) < w) ys.push(Y(k));
    return ys;
  };
  const mid = slab(zMid, 0.12 * span);
  const belly = mid.length ? pct(mid, 0.03) : y0 + 0.55 * H;
  const back = mid.length ? pct(mid, 0.98) : y1;
  const backAt = (z) => {
    const ys = slab(z, 0.1 * span).filter((y) => y > belly);
    return ys.length ? pct(ys, 0.97) : back;
  };
  const backF = backAt(cF), backH = backAt(cH);
  const torsoY = belly + 0.42 * (back - belly);
  const topF = belly + 0.3 * (backF - belly), topH = belly + 0.3 * (backH - belly);
  const B = {};
  B.body = [0, torsoY, zMid];
  B.hips = [0, belly + 0.5 * (backH - belly), cH];
  B.chest = [0, belly + 0.5 * (backF - belly), cF];
  for (const id of RIG_LEGS) {
    const front = id[1] === 'F';
    const f = feet[id];
    const top = front ? topF : topH;
    const L = top - f[1];
    LEG_SHAPE[front ? 'F' : 'H'].forEach(([h, dz], j) => (B[id + j] = [f[0] * (j ? 1 : 0.85), f[1] + h * L, f[2] + dz * L]));
  }
  // its neck and head: the middle line ahead of its shoulders (above its legs' tops)
  const ahead = (z0, z1, minY) => {
    const xs = [], ys = [], zs = [];
    for (let k = 0; k < n; k++) if (Z(k) >= z0 && Z(k) <= z1 && Y(k) > minY) xs.push(X(k)), ys.push(Y(k)), zs.push(Z(k));
    return ys.length ? [mean(xs), mean(ys), mean(zs)] : null;
  };
  const d = Math.max(1e-3, zMax - cF);
  const headC = ahead(zMax - 0.25 * d, zMax, topF) ?? [0, backF, zMax - 0.1 * d];
  B.neck = ahead(cF + 0.05 * d, cF + 0.25 * d, topF) ?? [0, backF, cF + 0.15 * d];
  B.neck2 = ahead(cF + 0.4 * d, cF + 0.6 * d, topF) ?? [0, (B.neck[1] + headC[1]) / 2, cF + 0.5 * d];
  // (the head's bone at its back, the poll: the head turns about it; its jaw under its middle)
  B.head = [0, headC[1] + 0.02 * H, Math.max(B.neck2[2] + 0.05 * d, headC[2] - 0.2 * d)];
  B.jaw = [0, headC[1] - 0.04 * H, headC[2]];
  B.nose = [0, headC[1], zMax];
  B.earL = [0.03 * H, B.head[1] + 0.05 * H, B.head[2] - 0.02 * d];
  B.earR = [-0.03 * H, B.head[1] + 0.05 * H, B.head[2] - 0.02 * d];
  B.neck[0] = B.neck2[0] = 0;
  // its tail: from the back of its rump (the rearmost of its upper hindquarters) to its tip (the rearmost of all)
  const upper = belly + 0.45 * (backH - belly);
  let zRump = Infinity;
  for (let k = 0; k < n; k++) if (Y(k) > upper && Z(k) < cH) zRump = Math.min(zRump, Z(k));
  if (!Number.isFinite(zRump)) zRump = zMin;
  const rumpYs = [];
  for (let k = 0; k < n; k++) if (Y(k) > upper && Z(k) < zRump + 0.06 * len) rumpYs.push(Y(k));
  const tailY = rumpYs.length ? pct(rumpYs, 0.4) : backH;
  let tip = [0, tailY - 0.3 * H, zRump - 0.05 * len];
  if (zMin < zRump - 0.02 * len) {
    let best = Infinity;
    for (let k = 0; k < n; k++) if (Z(k) < best) (best = Z(k)), (tip = [0, Y(k), Z(k)]);
  }
  B.tail0 = [0, tailY, zRump + 0.03 * len];
  for (let j = 1; j < 4; j++) B['tail' + j] = [0, B.tail0[1] + ((tip[1] - B.tail0[1]) * j) / 4, B.tail0[2] + ((tip[2] - B.tail0[2]) * j) / 4];
  for (let j = 0; j < 4; j++) B['trunk' + j] = [...B.head];
  B.lance = [...B.body];
  B.shield = [...B.body];
  // its half width at the middle (lying on its side: how far it lifts)
  let wx = 0;
  for (let k = 0; k < n; k++) if (Math.abs(Z(k) - zMid) < 0.12 * span && Y(k) > belly) wx = Math.max(wx, Math.abs(X(k)));
  const bones = {};
  for (const name of RIG_BONES) bones[name] = r3([B[name][0] + xMid, B[name][1], B[name][2]]);
  // (an elephant's trunk: its four bones down it, found from its points, FEAT-215; else they sit at its head)
  const trunk = o.like === 'elephant' ? fitTrunk(P, { bones, length: len, height: H }) : null;
  if (trunk) for (let j = 0; j < 4; j++) bones['trunk' + j] = r3(trunk.bones[j]);
  return {
    kind: 'quadruped',
    like: RIG_LIKE.includes(o.like) ? o.like : 'horse',
    forward,
    yaw,
    scale: Math.round(scale * 1e4) / 1e4,
    shoulder: Math.round((backF - y0) * 1000) / 1000,
    width: Math.round((wx || 0.1 * H) * 1000) / 1000,
    length: Math.round(len * 1000) / 1000,
    height: Math.round(H * 1000) / 1000,
    // (its belly over the ground: lying down, the body drops by it; render/beasts.js poseBeast 'lie')
    belly: Math.round((belly - y0) * 1000) / 1000,
    bones,
    nose: r3([xMid, B.nose[1], B.nose[2]]),
    tailTip: r3([xMid, tip[1], tip[2]]),
    ...(trunk ? { trunkTip: r3(trunk.tip) } : {}),
  };
}

/**
 * An elephant's trunk in its fit (FEAT-215: a fitted elephant's trunk had no bones of its own, it moved with its head):
 * pos its vertices in the bones' frame (as fitQuadruped has them: turned, scaled), rig its fit so far ({ bones: its head,
 * jaw, body, front feet; length, height }). The trunk: the points ahead of its front feet, near its middle line, below
 * its jaw (src/files/rules/trunkFit.json); its tip the lowest of them (objects/rigFit.js feetOnly already keeps it from
 * the feet); then up it, four bones at even heights from the jaw to the tip, each the middle of the trunk's points at
 * its height near the one below. → { bones: [trunk0..trunk3 as [x, y, z]], tip: [x, y, z] }, or null (no trunk hangs
 * there). Its bones swung and curled: render/beasts.js swingTrunk; its weights: rigWeights.
 */
export function fitTrunk(pos, rig) {
  const B = rig.bones, H = rig.height ?? 1, len = rig.length ?? 1, T = TRUNK;
  const xMid = B.body[0], rootY = B.jaw[1];
  const z0 = Math.max(B.LF3[2], B.RF3[2]) + T.ahead * len;
  const n = pos.length / 3, zone = [];
  for (let k = 0; k < n; k++) if (pos[k * 3 + 2] > z0 && Math.abs(pos[k * 3] - xMid) < T.across * len && pos[k * 3 + 1] < rootY) zone.push(k);
  if (zone.length < 8) return null;
  let lo = zone[0];
  for (const k of zone) if (pos[k * 3 + 1] < pos[lo * 3 + 1]) lo = k;
  const tip = [pos[lo * 3], pos[lo * 3 + 1], pos[lo * 3 + 2]];
  if (rootY - tip[1] < T.hang * H) return null;
  // (up from its tip: each bone the middle of the trunk at its height, near the one below it: not the tusks, the chin)
  const out = [];
  let prev = [tip[0], tip[2]];
  for (let j = 3; j >= 0; j--) {
    const y = rootY + ((tip[1] - rootY) * j) / 4;
    let sx = 0, sz = 0, c = 0;
    for (const k of zone) {
      const x = pos[k * 3], z = pos[k * 3 + 2];
      if (Math.abs(pos[k * 3 + 1] - y) < T.slab * H && Math.hypot(x - prev[0], z - prev[1]) < T.reach * H) (sx += x), (sz += z), c++;
    }
    if (c) prev = [sx / c, sz / c];
    out[j] = [prev[0], y, prev[1]];
  }
  return { bones: out, tip };
}

/**
 * A rig made whole (an entry's: objects/modelLibrary.js), or null: a four-legged one, an octopus's (its arms in
 * chains: objects/rigFit.js fitOctopus) or one of named pivots (a ship's rudder, wheel, yards, guns: normalizePivots).
 */
export function normalizeRig(r) {
  if (r?.kind === 'octopus') return normalizeOctopus(r);
  if (r?.kind === 'skeleton') return normalizeSkeletonRig(r);
  // (a person's: objects/humanFit.js, FEAT-166)
  if (r?.kind === 'human') return normalizeHuman(r);
  if (r?.kind === 'pivots') return normalizePivots(r);
  if (!r || r.kind !== 'quadruped' || !r.bones || typeof r.bones !== 'object') return null;
  for (const b of RIG_BONES) if (!Array.isArray(r.bones[b]) || r.bones[b].length !== 3 || !r.bones[b].every(Number.isFinite)) return null;
  const pos = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);
  return {
    kind: 'quadruped',
    like: RIG_LIKE.includes(r.like) ? r.like : 'horse',
    forward: YAW[r.forward] != null ? r.forward : '+z',
    yaw: Number.isFinite(r.yaw) ? r.yaw : YAW[r.forward] ?? 0,
    scale: pos(r.scale, 1),
    shoulder: pos(r.shoulder, 1),
    width: pos(r.width, 0.2),
    length: pos(r.length, 1),
    height: pos(r.height, 1),
    ...(Number.isFinite(r.belly) && r.belly > 0 ? { belly: r.belly } : {}),
    ...(Array.isArray(r.nose) && r.nose.length === 3 ? { nose: r.nose.map(Number) } : {}),
    ...(Array.isArray(r.tailTip) && r.tailTip.length === 3 ? { tailTip: r.tailTip.map(Number) } : {}),
    ...(Array.isArray(r.trunkTip) && r.trunkTip.length === 3 && r.trunkTip.every(Number.isFinite) ? { trunkTip: r.trunkTip.map(Number) } : {}),
    bones: Object.fromEntries(RIG_BONES.map((b) => [b, r.bones[b].map(Number)])),
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Distance² from p to the segment a–b. */
function segD2(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const t = Math.min(1, Math.max(0, dot(ap, ab) / Math.max(1e-12, dot(ab, ab))));
  const q = [a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1], a[2] + ab[2] * t - p[2]];
  return dot(q, q);
}

/**
 * The skin weights of vertices (pos: xyz in the bones' frame: turned by its yaw, scaled) for a rig:
 * → { index: Uint16Array (4 a vertex, RIG_BONES' order), weight: Float32Array (4 a vertex, summing to 1) }.
 */
export function rigWeights(pos, rig, o = {}) {
  // (an octopus's and a rig of pivots' bones: rigBoneList's order; o.part: the part these vertices are, for pivots)
  if (rig?.kind === 'octopus') return octopusWeights(pos, rig);
  if (rig?.kind === 'human') return humanWeights(pos, rig);
  if (rig?.kind === 'pivots') return pivotWeights(pos, rig, o.part);
  if (rig?.kind === 'skeleton') return autoWeights(pos, boneSegments(rig.skeleton));
  const B = rig.bones;
  const BI = Object.fromEntries(RIG_BONES.map((b, k) => [b, k]));
  const H = rig.height ?? 1;
  const xMid = (B.body[0] + B.hips[0] + B.chest[0]) / 3;
  const zMid = B.body[2];
  const legTop = Math.max(B.LF0[1], B.RF0[1], B.LH0[1], B.RH0[1]);
  const legR2 = (0.085 * (rig.length ?? 1)) ** 2; // (a leg: within this of its own line, seen from above)
  // the segments: each bone from where it is to where its child is (the last of a chain: on a little)
  const seg = [];
  const on = (a, b, k = 0.5) => [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k];
  for (const L of RIG_LEGS) {
    for (let j = 0; j < 3; j++) seg.push({ bone: L + j, a: B[L + j], b: B[L + (j + 1)], leg: L });
    seg.push({ bone: L + 3, a: B[L + 3], b: [B[L + 3][0], B[L + 3][1] - 0.05 * H, B[L + 3][2]], leg: L });
  }
  seg.push({ bone: 'torso', a: B.hips, b: B.chest });
  seg.push({ bone: 'chest', a: B.chest, b: B.neck });
  seg.push({ bone: 'neck', a: B.neck, b: B.neck2 });
  seg.push({ bone: 'neck2', a: B.neck2, b: B.head });
  seg.push({ bone: 'head', a: B.head, b: rig.nose ?? on(B.neck2, B.head, 0.8) });
  // (a tail is thin: only what is close to it, not the rump it hangs over)
  const tailR2 = (0.035 * (rig.length ?? 1)) ** 2;
  for (let j = 0; j < 3; j++) seg.push({ bone: 'tail' + j, a: B['tail' + j], b: B['tail' + (j + 1)], thin: tailR2 });
  seg.push({ bone: 'tail3', a: B.tail3, b: rig.tailTip ?? on(B.tail2, B.tail3, 0.5), thin: tailR2 });
  // (an elephant's trunk where its fit found one, FEAT-215: only what is close to its line, ahead, below its root, not its legs)
  const trunk = hasTrunk(rig);
  if (trunk) {
    const tr2 = (TRUNK.thin * (rig.length ?? 1)) ** 2;
    for (let j = 0; j < 4; j++) seg.push({ bone: 'trunk' + j, a: B['trunk' + j], b: j < 3 ? B['trunk' + (j + 1)] : rig.trunkTip, thin: tr2, trunk: true });
  }
  const trunkZ = trunk ? Math.min(B.trunk0[2], B.trunk1[2], B.trunk2[2], B.trunk3[2], rig.trunkTip[2]) - TRUNK.behind * (rig.length ?? 1) : 0;
  const trunkY = trunk ? B.trunk0[1] + TRUNK.over * H : 0;
  const inLeg = (L, p) => {
    const a = B[L + 0], f = B[L + 3];
    if (p[1] > a[1]) return false;
    const t = Math.min(1, Math.max(0, (a[1] - p[1]) / Math.max(1e-6, a[1] - f[1])));
    return (p[0] - (a[0] + (f[0] - a[0]) * t)) ** 2 + (p[2] - (a[2] + (f[2] - a[2]) * t)) ** 2 <= legR2 * (1 + t);
  };
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  const soft = (0.03 * H) ** 2;
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const p = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    p[0] = pos[k * 3];
    p[1] = pos[k * 3 + 1];
    p[2] = pos[k * 3 + 2];
    const left = p[0] > xMid, front = p[2] > zMid;
    let best = [];
    for (const s of seg) {
      if (s.leg) {
        // (a leg's own side and end only, and not up in the body)
        if ((s.leg[0] === 'L') !== left || (s.leg[1] === 'F') !== front) continue;
        if (p[1] > legTop + 0.06 * H) continue;
        // (beside its line: its upper leg's top to its hoof)
        const a = B[s.leg + 0], f = B[s.leg + 3];
        const t = Math.min(1, Math.max(0, (a[1] - p[1]) / Math.max(1e-6, a[1] - f[1])));
        const lx = a[0] + (f[0] - a[0]) * t, lz = a[2] + (f[2] - a[2]) * t;
        if ((p[0] - lx) ** 2 + (p[2] - lz) ** 2 > legR2 * (1 + t)) continue;
      }
      if (s.trunk && (p[2] < trunkZ || p[1] > trunkY || inLeg('LF', p) || inLeg('RF', p))) continue;
      const d2 = segD2(p, s.a, s.b);
      if (s.thin && d2 > s.thin) continue;
      best.push([s.bone, d2]);
    }
    best.sort((a, b) => a[1] - b[1]);
    best = best.slice(0, 2);
    const w = {};
    let tot = 0;
    for (const [bone, d2] of best) {
      const v = 1 / (d2 + soft) ** 2;
      tot += v;
      if (bone === 'torso') {
        // (along the body: the hips behind, the chest in front, the body between)
        const t = (p[2] - B.hips[2]) / Math.max(1e-6, B.chest[2] - B.hips[2]);
        const hip = 1 - smooth(0.1, 0.45, t), ch = smooth(0.55, 0.9, t);
        w.hips = (w.hips ?? 0) + v * hip;
        w.chest = (w.chest ?? 0) + v * ch;
        w.body = (w.body ?? 0) + v * (1 - hip - ch);
      } else w[bone] = (w[bone] ?? 0) + v;
    }
    const list = Object.entries(w)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = list.reduce((s, [, v]) => s + v, 0) || tot || 1;
    list.forEach(([bone, v], j) => {
      index[k * 4 + j] = BI[bone];
      weight[k * 4 + j] = v / sum;
    });
  }
  return { index, weight };
}

/** Whether a four-legged rig has a trunk of its own (its fit found one: its tip, its bones off its head), FEAT-215. */
export function hasTrunk(rig) {
  const B = rig?.bones, t = rig?.trunkTip;
  if (!Array.isArray(t) || !B?.trunk0 || !B.head) return false;
  return Math.hypot(B.trunk3[0] - B.head[0], B.trunk3[1] - B.head[1], B.trunk3[2] - B.head[2]) > 1e-3;
}

/**
 * How much of it goes with each part (a check): { legs, body, neck, head, tail } shares of its vertices; given its rig,
 * an octopus's { arms, head, mantle } and a rig of pivots' { body, moving }.
 */
export function rigSummary(w, rig = null) {
  if (rig?.kind === 'human') return humanSummary(w);
  if (rig?.kind === 'octopus' || rig?.kind === 'pivots') {
    const names = rigBoneList(rig).map((b) => b.name);
    const n = w.index.length / 4;
    const out = rig.kind === 'octopus' ? { arms: 0, head: 0, mantle: 0 } : { body: 0, moving: 0 };
    for (let k = 0; k < n; k++) {
      const b = names[w.index[k * 4]];
      out[rig.kind === 'octopus' ? (/^arm\d+_\d+$/.test(b) ? 'arms' : /^mantle/.test(b) ? 'mantle' : 'head') : b === 'body' ? 'body' : 'moving']++;
    }
    for (const k of Object.keys(out)) out[k] = Math.round((out[k] / Math.max(1, n)) * 100) / 100;
    return out;
  }
  const n = w.index.length / 4;
  const part = (b) => (/^[LR][FH]\d$/.test(b) ? 'legs' : /^(body|hips|chest)$/.test(b) ? 'body' : /^neck/.test(b) ? 'neck' : /^(head|jaw|ear)/.test(b) ? 'head' : /^tail/.test(b) ? 'tail' : 'other');
  const out = { legs: 0, body: 0, neck: 0, head: 0, tail: 0 };
  for (let k = 0; k < n; k++) {
    const p = part(RIG_BONES[w.index[k * 4]]);
    if (out[p] != null) out[p]++;
  }
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / Math.max(1, n)) * 100) / 100;
  return out;
}

/* ------------------------------------------------------------------ an octopus: its arms in chains */

/**
 * An octopus's rig (the kraken of the intro movie as an object: its file, public/library/objects/creatures/fantasy/kraken; anything many-armed fitted by
 * fitOctopus), in the bones' frame (x its left, y up, z where its eyes look):
 *
 *   { kind: 'octopus', like: 'octopus', forward, yaw, scale, height, length (m: across its arms), width (its head's),
 *     arms (8), segs (bones an arm: 6), bones: { body (its mouth, where the arms meet), head (its eyes), mantle,
 *     mantle1 (the sack behind and over its head), arm<i>_<k> (arm i, bone k from its root) }, tips: [[x, y, z] an arm]
 *     (where each arm ends), mantleTip [x, y, z] }
 *
 * Each arm is a chain (bone k the parent of bone k + 1, its root's the body); the head on the body, the mantle on the
 * head. Its IK handles (rig/beastClips.js ikHandles, from rigChains): each arm to its tip, the mantle to its end.
 */
export const OCTOPUS = { arms: 8, segs: 6 };
export const armBone = (i, k) => `arm${i}_${k}`;
const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.round(Number(v)) || a));
const ok3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x));

/** An octopus's bones by name, parents first. */
export function octopusBoneNames(arms = OCTOPUS.arms, segs = OCTOPUS.segs) {
  const out = ['body', 'head', 'mantle', 'mantle1'];
  for (let i = 0; i < arms; i++) for (let k = 0; k < segs; k++) out.push(armBone(i, k));
  return out;
}
function octopusParent(name) {
  if (name === 'body') return null;
  if (name === 'head') return 'body';
  if (name === 'mantle') return 'head';
  if (name === 'mantle1') return 'mantle';
  const m = /^arm(\d+)_(\d+)$/.exec(name);
  return m && +m[2] > 0 ? armBone(+m[1], +m[2] - 1) : 'body';
}

/** An arm's name as the Rig shows it: its number, and where it is (front left…) from its root. */
export function armLabel(rig, i) {
  const a = rig.bones[armBone(i, Math.min(1, rig.segs - 1))], b = rig.bones.body;
  const x = a[0] - b[0], z = a[2] - b[2];
  const side = Math.abs(x) < 0.25 * Math.abs(z) ? '' : x > 0 ? 'left' : 'right';
  const end = Math.abs(z) < 0.25 * Math.abs(x) ? '' : z > 0 ? 'front' : 'back';
  return `Arm ${i + 1}${side || end ? ` (${[end, side].filter(Boolean).join(' ')})` : ''}`;
}

/** Points along a polyline, n of them evenly by its length (its ends kept). */
function resample(pts, n) {
  const L = [0];
  for (let k = 1; k < pts.length; k++) L.push(L[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
  const tot = L.at(-1) || 1;
  const out = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const s = (tot * k) / (n - 1);
    while (j < pts.length - 1 && L[j] < s) j++;
    const f = Math.min(1, Math.max(0, (s - L[j - 1]) / Math.max(1e-9, L[j] - L[j - 1])));
    out.push([0, 1, 2].map((a) => pts[j - 1][a] + (pts[j][a] - pts[j - 1][a]) * f));
  }
  return out;
}

/**
 * An octopus's skeleton fitted to a mesh's vertices (xyz in its entry's frame, y up, resting on the ground: its arms
 * spread round it on the ground, its head and mantle standing over them). o: { forward ('+x' …: where it looks; else
 * found: its mantle leans back from its head), arms (8), segs (6), height (m: its size then) }.
 *  - its head: the middle of what stands between 30 and 50 % of its height; its mantle: higher up;
 *  - its arms: what lies low beyond its head, found in rings outward from it: the first ring split by the angle
 *    round it into its arms (k-means), each arm then followed ring by ring (each point to the arm it is nearest),
 *    its tip the furthest of it; each arm's line cut into its bones evenly along it.
 * → its rig (see above).
 */
export function fitOctopus(pos, o = {}) {
  const arms = clampInt(o.arms ?? OCTOPUS.arms, 2, 12), segs = clampInt(o.segs ?? OCTOPUS.segs, 2, 12);
  const n0 = pos.length / 3;
  if (n0 < arms * 8) throw new Error('Too few vertices to fit an octopus to.');
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n0; k++) (y0 = Math.min(y0, pos[k * 3 + 1])), (y1 = Math.max(y1, pos[k * 3 + 1]));
  const H0 = Math.max(1e-6, y1 - y0);
  // (the middle of a slab of its height, lo..hi shares: [x, y, z] or null)
  const slabOf = (P, lo, hi, ya, H) => {
    let x = 0, y = 0, z = 0, c = 0;
    for (let k = 0; k < P.length / 3; k++) {
      const v = P[k * 3 + 1];
      if (v >= ya + lo * H && v <= ya + hi * H) (x += P[k * 3]), (y += v), (z += P[k * 3 + 2]), c++;
    }
    return c ? [x / c, y / c, z / c] : null;
  };
  let forward = YAW[o.forward] != null ? o.forward : null;
  if (!forward) {
    // (its mantle leans back: from its top to its head is the way it looks)
    const head = slabOf(pos, 0.3, 0.5, y0, H0), top = slabOf(pos, 0.8, 1.01, y0, H0);
    const dx = head && top ? head[0] - top[0] : 0, dz = head && top ? head[2] - top[2] : 0;
    forward = Math.hypot(dx, dz) < 0.03 * H0 ? '+z' : Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? '+x' : '-x') : dz > 0 ? '+z' : '-z';
  }
  const yaw = YAW[forward];
  let P = turnY(pos, yaw);
  const scale = o.height > 0 ? o.height / H0 : 1;
  if (scale !== 1) P = P.map((v) => v * scale);
  const n = n0;
  y0 *= scale;
  y1 *= scale;
  const H = y1 - y0;
  const head = slabOf(P, 0.3, 0.5, y0, H) ?? slabOf(P, 0, 1.01, y0, H);
  const [cx, , cz] = head;
  const D = (k) => Math.hypot(P[k * 3] - cx, P[k * 3 + 2] - cz);
  // its head's reach round (what stands there), and the furthest of it all (its arms' tips)
  const headD = [];
  let Rmax = 0;
  for (let k = 0; k < n; k++) {
    const y = P[k * 3 + 1];
    if (y >= y0 + 0.3 * H && y <= y0 + 0.55 * H) headD.push(D(k));
    Rmax = Math.max(Rmax, D(k));
  }
  const rb = headD.length ? pct(headD, 0.9) : 0.15 * Rmax;
  // (its arms lie low: how high the far half of them stands, and what is that low beyond its head)
  const farY = [];
  for (let k = 0; k < n; k++) if (D(k) > 0.6 * Rmax) farY.push(P[k * 3 + 1] - y0);
  const armTop = y0 + Math.max(0.04 * H, 1.6 * (farY.length ? pct(farY, 0.95) : 0.1 * H));
  const r0 = Math.min(rb, 0.6 * Rmax);
  const low = [];
  for (let k = 0; k < n; k++) if (P[k * 3 + 1] <= armTop && D(k) > r0) low.push(k);
  if (low.length < arms * 4) throw new Error('No arms found: an octopus lies with its arms spread round it.');
  const nb = 24, dr = (Rmax - r0) / nb;
  const bandOf = (k) => Math.min(nb - 1, Math.floor((D(k) - r0) / dr));
  const bands = Array.from({ length: nb }, () => []);
  for (const k of low) bands[bandOf(k)].push(k);
  // the first rings split into its arms by the angle round it (k-means, from evenly spread starts at the densest)
  const first = [...bands[0], ...bands[1]];
  const ang = (k) => Math.atan2(P[k * 3] - cx, P[k * 3 + 2] - cz);
  const hist = new Float64Array(72);
  for (const k of first) hist[Math.floor(((ang(k) + Math.PI) / (2 * Math.PI)) * 72) % 72]++;
  let top = 0;
  for (let b = 1; b < 72; b++) if (hist[b] > hist[top]) top = b;
  let C = Array.from({ length: arms }, (_, j) => -Math.PI + ((top + 0.5) / 72) * 2 * Math.PI + (j * 2 * Math.PI) / arms);
  const dAng = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  let of = new Map();
  for (let it = 0; it < 30; it++) {
    of = new Map();
    const sx = new Float64Array(arms), sz = new Float64Array(arms);
    for (const k of first) {
      const a = ang(k);
      let best = 0;
      for (let j = 1; j < arms; j++) if (dAng(a, C[j]) < dAng(a, C[best])) best = j;
      of.set(k, best);
      sx[best] += Math.sin(a);
      sz[best] += Math.cos(a);
    }
    C = C.map((c, j) => (sx[j] || sz[j] ? Math.atan2(sx[j], sz[j]) : c));
  }
  // each arm followed outward ring by ring: a point to the arm whose last middle is nearest
  const A = Array.from({ length: arms }, () => ({ pts: [], last: null, members: [] }));
  const mid = (ks) => {
    const m = [0, 0, 0];
    for (const k of ks) for (let a = 0; a < 3; a++) m[a] += P[k * 3 + a] / ks.length;
    return m;
  };
  for (let j = 0; j < arms; j++) {
    const ks = first.filter((k) => of.get(k) === j);
    A[j].members.push(...ks);
    if (ks.length) A[j].pts.push((A[j].last = mid(ks)));
  }
  for (let b = 2; b < nb; b++) {
    const by = Array.from({ length: arms }, () => []);
    for (const k of bands[b]) {
      let best = -1, bd = Infinity;
      for (let j = 0; j < arms; j++) {
        const L = A[j].last;
        if (!L) continue;
        const d = (P[k * 3] - L[0]) ** 2 + (P[k * 3 + 1] - L[1]) ** 2 + (P[k * 3 + 2] - L[2]) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      if (best >= 0) by[best].push(k);
    }
    for (let j = 0; j < arms; j++)
      if (by[j].length) {
        A[j].members.push(...by[j]);
        A[j].pts.push((A[j].last = mid(by[j])));
      }
  }
  const bodyY = mean(A.filter((a) => a.pts.length).map((a) => a.pts[0][1]));
  const body = [cx, Number.isFinite(bodyY) ? bodyY : y0 + 0.1 * H, cz];
  // (in order round it from the front, turning to its left)
  const found = A.map((a) => {
    if (!a.pts.length) throw new Error('An arm was not found: an octopus lies with its arms spread round it.');
    let tip = a.last, td = -1;
    for (const k of a.members) if (D(k) > td) (td = D(k)), (tip = [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]);
    const root = [0, 1, 2].map((q) => body[q] + (a.pts[0][q] - body[q]) * 0.55);
    const line = resample([root, ...a.pts, tip], segs + 1);
    const th = Math.atan2(a.pts[0][0] - cx, a.pts[0][2] - cz);
    return { line, th: (th + 2 * Math.PI) % (2 * Math.PI) };
  }).sort((p, q) => p.th - q.th);
  const B = { body, head };
  const at = (lo, hi, d) => slabOf(P, lo, hi, y0, H) ?? [cx, y0 + d * H, cz];
  B.mantle = at(0.6, 0.75, 0.68);
  B.mantle1 = at(0.78, 0.92, 0.85);
  // (its mantle's end: the highest of it)
  let mt = null;
  for (let k = 0; k < n; k++) if (!mt || P[k * 3 + 1] > mt[1]) mt = [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
  found.forEach((f, i) => f.line.slice(0, segs).forEach((p, k) => (B[armBone(i, k)] = p)));
  const bones = {};
  for (const name of octopusBoneNames(arms, segs)) bones[name] = r3(B[name]);
  return {
    kind: 'octopus',
    like: 'octopus',
    forward,
    yaw,
    scale: Math.round(scale * 1e4) / 1e4,
    height: Math.round(H * 1000) / 1000,
    length: Math.round(2 * Rmax * 1000) / 1000,
    width: Math.round(2 * rb * 1000) / 1000,
    arms,
    segs,
    bones,
    tips: found.map((f) => r3(f.line[segs])),
    mantleTip: r3(mt),
  };
}

function normalizeOctopus(r) {
  const arms = Math.round(+r.arms), segs = Math.round(+r.segs);
  if (!(arms >= 2 && arms <= 12 && segs >= 2 && segs <= 12) || !r.bones || typeof r.bones !== 'object') return null;
  const names = octopusBoneNames(arms, segs);
  for (const b of names) if (!ok3(r.bones[b])) return null;
  if (!Array.isArray(r.tips) || r.tips.length !== arms || !r.tips.every(ok3)) return null;
  const pos = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);
  const bones = Object.fromEntries(names.map((b) => [b, r.bones[b].map(Number)]));
  const m = bones.mantle, m1 = bones.mantle1;
  return {
    kind: 'octopus',
    like: 'octopus',
    forward: YAW[r.forward] != null ? r.forward : '+z',
    yaw: Number.isFinite(r.yaw) ? r.yaw : YAW[r.forward] ?? 0,
    scale: pos(r.scale, 1),
    height: pos(r.height, 1),
    length: pos(r.length, 1),
    width: pos(r.width, 0.3),
    arms,
    segs,
    bones,
    tips: r.tips.map((t) => t.map(Number)),
    mantleTip: ok3(r.mantleTip) ? r.mantleTip.map(Number) : [0, 1, 2].map((a) => m1[a] + (m1[a] - m[a])),
  };
}

const segD = (p, a, b) => segD2(p, a, b);
/** An octopus's skin weights (pos in its bones' frame): each vertex to its nearest bone's segment, and one beside it on the same arm (or its body). */
function octopusWeights(pos, rig) {
  const B = rig.bones;
  const names = octopusBoneNames(rig.arms, rig.segs);
  const BI = Object.fromEntries(names.map((b, k) => [b, k]));
  const seg = [
    { bone: 'body', a: B.body, b: B.head, g: 'c', i: 0 },
    { bone: 'head', a: B.head, b: B.mantle, g: 'c', i: 1 },
    { bone: 'mantle', a: B.mantle, b: B.mantle1, g: 'c', i: 2 },
    { bone: 'mantle1', a: B.mantle1, b: rig.mantleTip, g: 'c', i: 3 },
  ];
  for (let i = 0; i < rig.arms; i++) for (let k = 0; k < rig.segs; k++) seg.push({ bone: armBone(i, k), a: B[armBone(i, k)], b: k < rig.segs - 1 ? B[armBone(i, k + 1)] : rig.tips[i], g: 'a' + i, i: k });
  const near = (s, q) => (s.g === q.g && Math.abs(s.i - q.i) <= 1) || (s.g === 'c' && q.g !== 'c' && q.i === 0 && s.i <= 1) || (q.g === 'c' && s.g !== 'c' && s.i === 0 && q.i <= 1);
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  const soft = (0.02 * (rig.height ?? 1)) ** 2;
  const p = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    p[0] = pos[k * 3];
    p[1] = pos[k * 3 + 1];
    p[2] = pos[k * 3 + 2];
    let s1 = null, d1 = Infinity;
    const d = seg.map((s) => {
      const v = segD(p, s.a, s.b);
      if (v < d1) (d1 = v), (s1 = s);
      return v;
    });
    let s2 = null, d2 = Infinity;
    seg.forEach((s, j) => s !== s1 && near(s1, s) && d[j] < d2 && ((d2 = d[j]), (s2 = s)));
    const w1 = 1 / (d1 + soft) ** 2, w2 = s2 ? 1 / (d2 + soft) ** 2 : 0;
    index[k * 4] = BI[s1.bone];
    weight[k * 4] = w1 / (w1 + w2);
    if (s2) {
      index[k * 4 + 1] = BI[s2.bone];
      weight[k * 4 + 1] = w2 / (w1 + w2);
    }
  }
  return { index, weight };
}

/* ------------------------------------------------------------------ pivots: a ship's moving parts */

/**
 * A rig of named pivots (a ship's moving parts: objects/shipObject.js; a door, a gun, any vehicle): its parts (regions)
 * turned about their own axes, nothing bent. In the entry's own frame (its mesh as it is):
 *
 *   { kind: 'pivots', like ('ship' …), height, length, width, body: [x, y, z] (the root bone),
 *     pivots: [{ name, label, role ('rudder' | 'wheel' | 'capstan' | 'yard' | 'gaff' | 'gun' | 'hinge' | …), parent
 *       (another pivot's name, or 'body'), at: [x, y, z] (where it turns), axis: [x, y, z] (about what: + by the right
 *       hand), min, max (rad), parts: [the regions it turns: a part's name], joint ('slide': it moves along its axis
 *       instead, min and max in metres: a hoist, a spreader, a drawer; else it turns) }] }
 *
 * Each pivot is a bone (its parent the body or another pivot); a vertex goes wholly with the pivot of its part (of
 * several pivots of one part, the nearest: each gun's barrel its own trunnions), else with the body.
 */
export const PIVOT_ROLES = ['rudder', 'wheel', 'capstan', 'yard', 'gaff', 'gun', 'hinge', 'boat', 'hoist', 'other'];
/** How a pivot moves: it turns about its axis, or slides along it (min, max: metres). */
export const PIVOT_JOINTS = ['turn', 'slide'];

const partKey = (s) => String(s ?? '').replace(/^object \/ /, '').trim().toLowerCase();
function normalizePivots(r) {
  if (!Array.isArray(r.pivots)) return null;
  const seen = new Set(['body']);
  const pivots = [];
  for (const q of r.pivots.slice(0, 128)) {
    const name = String(q?.name ?? '').replace(/[^\w.-]/g, '').slice(0, 40);
    if (!name || seen.has(name) || !ok3(q.at)) continue;
    let axis = ok3(q.axis) ? q.axis.map(Number) : [0, 1, 0];
    const l = Math.hypot(...axis);
    axis = l > 1e-6 ? axis.map((v) => Math.round((v / l) * 1e5) / 1e5) : [0, 1, 0];
    const slide = q.joint === 'slide';
    let min = Number.isFinite(+q.min) ? +q.min : slide ? 0 : -Math.PI, max = Number.isFinite(+q.max) ? +q.max : slide ? 1 : Math.PI;
    if (min > max) [min, max] = [max, min];
    pivots.push({
      name,
      label: String(q.label ?? name).slice(0, 60),
      role: PIVOT_ROLES.includes(q.role) ? q.role : 'other',
      parent: seen.has(q.parent) ? q.parent : 'body',
      at: q.at.map(Number),
      axis,
      min,
      max,
      parts: (Array.isArray(q.parts) ? q.parts : []).map((s) => String(s).slice(0, 60)),
      ...(slide ? { joint: 'slide' } : {}),
    });
    seen.add(name);
  }
  if (!pivots.length) return null;
  const pos = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);
  return {
    kind: 'pivots',
    like: String(r.like ?? 'vehicle').replace(/[^\w -]/g, '').slice(0, 24) || 'vehicle',
    forward: YAW[r.forward] != null ? r.forward : '+z',
    yaw: Number.isFinite(r.yaw) ? r.yaw : 0,
    scale: pos(r.scale, 1),
    height: pos(r.height, 1),
    length: pos(r.length, 1),
    width: pos(r.width, 1),
    body: ok3(r.body) ? r.body.map(Number) : [0, 0, 0],
    pivots,
  };
}

/** A rig of pivots' skin weights: every vertex (of the part named) wholly to its pivot (the nearest of the part's), else to the body. */
function pivotWeights(pos, rig, part) {
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  const key = partKey(part);
  const mine = [];
  rig.pivots.forEach((q, j) => q.parts.some((s) => partKey(s) === key) && mine.push([q, j + 1]));
  for (let k = 0; k < n; k++) {
    let best = 0, bd = Infinity;
    for (const [q, j] of mine) {
      const d = (pos[k * 3] - q.at[0]) ** 2 + (pos[k * 3 + 1] - q.at[1]) ** 2 + (pos[k * 3 + 2] - q.at[2]) ** 2;
      if (d < bd) (bd = d), (best = j);
    }
    index[k * 4] = best;
    weight[k * 4] = 1;
  }
  return { index, weight };
}

/* ------------------------------------------------------------------ a skeleton of its own (FEAT-175) */

/**
 * A rig of its own skeleton (FEAT-175: made or adapted in the Rig's Skeleton & IK, kept in its rig file, the bat's):
 *   { kind: 'skeleton', file: 'bat#bat' (the rig file it is from), skeleton (rig/rigSkeleton.js: bones with their
 *     pivot, axis, hinge or slide, limits, tip; IK chains), clips: { id: { label, len, loop, keys: [{ t, pose: { bone:
 *     value (rad about its axis, or m along it) } }] } }, weights (rig/skinWeights.js encodeWeights: painted; none: by
 *     the bones' nearness), height, length, width (m) }
 * Its bones' frame is the object's own (yaw 0, scale 1). From a rig file's rig: skeletonRigOf.
 */
export function normalizeSkeletonRig(r) {
  const skeleton = normalizeSkeleton(r?.skeleton);
  if (!skeleton.bones.length) return null;
  const pos = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);
  const clips = {};
  for (const [id, c] of Object.entries(r.clips ?? {})) {
    const keys = (Array.isArray(c?.keys) ? c.keys : []).filter((k) => Number.isFinite(+k?.t) && k.pose && typeof k.pose === 'object').map((k) => ({ t: +k.t, pose: Object.fromEntries(Object.entries(k.pose).filter(([, v]) => Number.isFinite(+v)).map(([b, v]) => [b, +v])) })).sort((a, b) => a.t - b.t);
    clips[id] = { label: String(c?.label ?? id).slice(0, 80), len: pos(+c?.len, Math.max(1, keys.at(-1)?.t ?? 1)), loop: c?.loop !== false, keys };
  }
  if (!clips.stand) clips.stand = { label: 'At rest', len: 2, loop: true, keys: [] };
  return {
    kind: 'skeleton',
    like: String(r.like ?? 'skeleton').replace(/[^\w -]/g, '').slice(0, 24) || 'skeleton',
    forward: '+z',
    yaw: 0,
    scale: 1,
    file: r.file ? String(r.file) : null,
    height: pos(r.height, 1),
    length: pos(r.length, 1),
    width: pos(r.width, 1),
    skeleton,
    clips,
    ...(r.weights?.data ? { weights: r.weights } : {}),
  };
}
/** A rig file's rig with a skeleton (FEAT-175) as an object's rig: its size the entry's (E.shape.size). null: none. */
export function skeletonRigOf(fileRig, E = null, file = null) {
  if (!fileRig?.skeleton?.bones?.length) return null;
  const sz = E?.shape?.size ?? [1, 1, 1];
  return normalizeSkeletonRig({ ...fileRig, kind: 'skeleton', file, width: sz[0], height: sz[1], length: sz[2] });
}
/** A skeleton rig's clip at t (s): { bone: value } (keys eased between, looped over its len). */
export function sampleSkeletonClip(clip, t) {
  const out = {};
  const K = clip?.keys ?? [];
  if (!K.length) return out;
  const len = clip.len || 1;
  const u = clip.loop ? ((t % len) + len) % len : Math.min(len, Math.max(0, t));
  const bones = new Set(K.flatMap((k) => Object.keys(k.pose)));
  for (const b of bones) {
    // (the keys that set this bone; before the first: the last (looped) or the first)
    const ks = K.filter((k) => b in k.pose);
    let i = ks.findIndex((k) => k.t > u);
    if (i === -1) i = ks.length;
    const A = i > 0 ? ks[i - 1] : clip.loop ? { t: ks.at(-1).t - len, pose: ks.at(-1).pose } : ks[0];
    const B = i < ks.length ? ks[i] : clip.loop ? { t: ks[0].t + len, pose: ks[0].pose } : ks.at(-1);
    const span = B.t - A.t;
    let f = span > 0 ? (u - A.t) / span : 0;
    f = f * f * (3 - 2 * f);
    out[b] = A.pose[b] + (B.pose[b] - A.pose[b]) * f;
  }
  return out;
}

/* ------------------------------------------------------------------ any rig: its bones, chains, clips */

/** A rig's bones in order (parents first): [{ name, parent, pos (its rest place in the bones' frame) }]; their index is the skin's. */
export function rigBoneList(rig) {
  if (rig?.kind === 'human') return HUMAN_BONES.map((name) => ({ name, parent: HUMAN_PARENT[name], pos: rig.bones[name] }));
  if (rig?.kind === 'octopus') return octopusBoneNames(rig.arms, rig.segs).map((name) => ({ name, parent: octopusParent(name), pos: rig.bones[name] }));
  if (rig?.kind === 'pivots') return [{ name: 'body', parent: null, pos: rig.body ?? [0, 0, 0] }, ...rig.pivots.map((q) => ({ name: q.name, parent: q.parent ?? 'body', pos: q.at, pivot: q }))];
  if (rig?.kind === 'skeleton') {
    // (its bones parents first, each at its pivot in the object's frame; its joint: its axis, hinge or slide, limits)
    const segs = new Map(boneSegments(rig.skeleton).map((s) => [s.name, s]));
    const S = rig.skeleton.bones, done = new Set(), out = [];
    const add = (b, d = 0) => {
      if (done.has(b.name) || d > 64) return;
      const p = b.parent && S.find((x) => x.name === b.parent);
      if (p) add(p, d + 1);
      done.add(b.name);
      out.push({ name: b.name, parent: p ? p.name : null, pos: segs.get(b.name).a, joint: b });
    };
    for (const b of S) add(b);
    return out;
  }
  return RIG_BONES.map((name) => ({ name, parent: RIG_PARENT[name] ?? null, pos: rig.bones[name] }));
}

/** Its chains for IK (rig/beastClips.js ikHandles): [{ id, label, bones: [names, root first], tip: [x, y, z] (where it ends) }]. */
export function rigChains(rig) {
  if (rig?.kind === 'skeleton') {
    // (its IK chains, rig/rigSkeleton.js: each from its chain's root to its end bone's tip)
    const segs = new Map(boneSegments(rig.skeleton).map((s) => [s.name, s]));
    return rig.skeleton.ik.map((c) => ({ id: c.id, label: c.label, bones: [...c.chain, c.end], tip: segs.get(c.end).b }));
  }
  if (rig?.kind !== 'octopus') return [];
  const out = [];
  for (let i = 0; i < rig.arms; i++) out.push({ id: 'arm' + i, label: armLabel(rig, i), bones: Array.from({ length: rig.segs }, (_, k) => armBone(i, k)), tip: rig.tips[i] });
  out.push({ id: 'mantle', label: 'Mantle', bones: ['mantle', 'mantle1'], tip: rig.mantleTip });
  return out;
}

/** What each kind of rig is, as the panels say it. */
export const RIG_KIND_LABELS = { quadruped: 'a four-legged animal', human: 'a person (the Rig’s clips on it)', octopus: 'an octopus (its arms in chains)', pivots: 'its moving parts on pivots', skeleton: 'its own skeleton (its rig file’s bones, IK and painted weights)', mapped: 'its motion map (its parts’ forces, in the weather)' };

/**
 * The moves each kind of rig has by code (render/riggedObject.js poseRigged; the Rig's clips for a rigged object of
 * that kind, its 🦴 Keys baked from them): id → { label, len (s: one loop) }. A four-legged one moves as its animal.
 */
export const RIG_CLIPS = {
  // (a person's: the operator's clips, unarmed, on its bones: render/fittedPerson.js)
  human: Object.fromEntries(Object.entries(HUMAN_CLIPS).map(([k, c]) => [k, { label: c.label, len: c.len }])),
  octopus: {
    stand: { label: 'At rest (as fitted)', len: 2 },
    idle: { label: 'Idle: its arms stirring', len: 4 },
    swim: { label: 'Swim: jetting up, its arms trailing', len: 2 },
    grab: { label: 'Grab: its front arms reach and curl', len: 3 },
    strike: { label: 'Strike: an arm rears and lashes down', len: 2.4 },
  },
  pivots: {
    stand: { label: 'At rest', len: 2 },
    steer: { label: 'Steer: the wheel and the rudder', len: 6 },
    brace: { label: 'Brace the yards round', len: 8 },
    guns: { label: 'Elevate the guns', len: 3 },
    capstan: { label: 'Heave at the capstan', len: 6 },
    hoist: { label: 'Hoist: raise and lower (its sliding parts)', len: 8 },
    all: { label: 'Everything at once', len: 8 },
  },
  // (a mapped object, FEAT-169: its parts sway by their forces, objects/motionMap.js stepSway; the wind each says)
  mapped: {
    stand: { label: 'Still air', len: 4 },
    weather: { label: 'In the Rig’s weather (its wind)', len: 8 },
    breeze: { label: 'A breeze (5 m/s)', len: 8 },
    wind: { label: 'A strong wind (12 m/s)', len: 8 },
    gale: { label: 'A gale (24 m/s, gusting)', len: 8 },
    hit: { label: 'Hit: a push from the side', len: 4 },
  },
};

/** A rig in a line (the Objects' Physics, the Rig's lists). */
export function describeRig(rig) {
  if (!rig) return 'Not rigged';
  if (rig.kind === 'human') return describeHuman(rig);
  const m = (v) => `${(+v).toFixed(v < 10 ? 2 : 1)} m`;
  if (rig.kind === 'skeleton') return `Rigged by its own skeleton (${rig.file ?? 'its rig file'}): ${rig.skeleton.bones.length} bones, ${rig.skeleton.ik.length} IK chains, ${Object.keys(rig.clips).length} clips${rig.weights ? ', painted weights' : ''}`;
  if (rig.kind === 'octopus') return `Rigged as an octopus: ${rig.arms} arms of ${rig.segs} bones each, its head and mantle; ${m(rig.height)} high, ${m(rig.length)} across its arms`;
  if (rig.kind === 'pivots') {
    const roles = {};
    for (const q of rig.pivots) roles[q.role] = (roles[q.role] ?? 0) + 1;
    const slides = rig.pivots.filter((q) => q.joint === 'slide').length;
    return `Rigged by its moving parts (a ${rig.like}): ${rig.pivots.length} pivots (${Object.entries(roles).map(([r, k]) => (k > 1 ? `${k} ${r}s` : r)).join(', ')})${slides ? `, ${slides} sliding` : ''}`;
  }
  return `Rigged as a four-legged animal (moves as a ${rig.like})`;
}

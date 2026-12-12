/**
 * A four-legged animal's skeleton fitted to a mesh of the library (a camel made from a photo), so it
 * walks, trots, canters, grazes and lies down as the horse does: the same bones, by the same names,
 * as render/beasts.js (its BONES, PARENT), posed by its poseBeast; render/fittedBeast.js skins the
 * object's own mesh to them. An entry's rig (models/modelLibrary.js):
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

export const RIG_BONES = ['body', 'hips', 'chest', 'neck', 'neck2', 'head', 'jaw', 'earL', 'earR', 'tail0', 'tail1', 'tail2', 'tail3'];
export const RIG_LEGS = ['LF', 'RF', 'LH', 'RH'];
for (const L of RIG_LEGS) for (let k = 0; k < 4; k++) RIG_BONES.push(L + k);
RIG_BONES.push('trunk0', 'trunk1', 'trunk2', 'trunk3', 'lance', 'shield');
export const RIG_PARENT = { trunk0: 'head', trunk1: 'trunk0', trunk2: 'trunk1', trunk3: 'trunk2', lance: 'body', shield: 'body', body: null, hips: 'body', chest: 'body', neck: 'chest', neck2: 'neck', head: 'neck2', jaw: 'head', earL: 'head', earR: 'head', tail0: 'hips', tail1: 'tail0', tail2: 'tail1', tail3: 'tail2' };
for (const L of RIG_LEGS) for (let k = 0; k < 4; k++) RIG_PARENT[L + k] = k ? L + (k - 1) : L[1] === 'F' ? 'chest' : 'hips';

/** The animals a rig can move as (their gaits and acts: render/beasts.js poseBeast, sim/animals.js). */
export const RIG_LIKE = ['horse', 'deer', 'cattle', 'sheep'];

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

  // its feet: what is near the ground, front and hind (2-means along it), left and right
  const low = [];
  for (let k = 0; k < n; k++) if (Y(k) < y0 + 0.08 * H) low.push(k);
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
    const zs = ks.map(Z), xs = ks.map(X);
    feet[id] = [ks.length ? mean(xs) : (left ? 1 : -1) * 0.08 * len, y0 + 0.02 * H, ks.length ? mean(zs) : front ? cF : cH];
  }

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
  };
}

/** A rig made whole (an entry's: models/modelLibrary.js), or null. */
export function normalizeRig(r) {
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
export function rigWeights(pos, rig) {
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

/** How much of it goes with each part (a check): { legs, body, neck, head, tail } shares of its vertices. */
export function rigSummary(w) {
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

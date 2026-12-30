/**
 * The anatomy view's parts registered to the blank person (WP-ANATOMY stage 1, FEAT-439; docs/engine/people/anatomy-view.md).
 * Plain JS, nothing from three: scripts/fetchAnatomy.mjs (the bake) and operator/anatomyLayers.js (the view) both use it,
 * test/anatomy.test.js tests it. The numbers: src/files/rules/anatomy.json.
 *
 * The parts (BodyParts3D's bones and muscles, CC BY 4.0, fetched into the git-ignored local-assets/anatomy/) are kept in
 * their source's frame (m, the figure's axes: x his left, y up, z forward) with the source's own joints (landmarks, found
 * from its bones by the bake). Here they are mapped onto the figure's rest pose (operator/rig.js REST: the average man,
 * his arms holding a rifle) and skinned to his rig:
 *  - the trunk (hips, spine, chest, neck, head) piece by piece up its height (trunkMap): the source's hip, shoulder,
 *    neck-base, skull-base and crown heights onto the rig's; across, so the hip and shoulder joints land on his thighs'
 *    and upper arms'; in depth by the whole man's scale;
 *  - each limb bone from the source's joints onto the rig's (limbFrame): along by their lengths' ratio, across by the
 *    whole man's scale, turned the least way from the source's (hanging) onto the rig's, then the rules' roll;
 *  - a bone is bound whole to one rig bone (by its name, rules bones.rig; else the nearest);
 *  - a muscle vertex to the rig bones of the skeleton's nearest bones (two at most, blended where they are about as
 *    near), among its group's candidates: so a muscle spanning a joint bends with both bones.
 * His own body (height, proportions, sex, age) then fits them as it fits his skin: the skinned meshes are bound to his
 * skeleton, whose bind (operator/rig.js setBody: each bone's map about its joint) is his body's. His muscle stands them
 * out along their normals (anatomyLayers.js).
 *
 *   refusedLicence(lic)                         → true for a non-commercial or no-derivatives licence (never used)
 *   parseAnatomyIndex(json)                     → the index with its parts, any refused licence's dropped
 *   encodeRung(parts) / decodeRung(bytes, rung) → a rung's binary (positions f32, normals i8, local indices u16)
 *   landmarkOf(points, spec) / landmarksOf(parts, rules)  → the source's joints
 *   rigTargets(joints, { handMid })             → the rig's joints and the hand's and foot's ends
 *   anatomyFrames(lm, rest)                     → { trunk, limbs } the maps from the source onto the rig
 *   rigBoneOf(part, frames)                     → a bone's rig bone (name)
 *   fitAnatomy(index, rung, data, rest, opts)   → { bone, muscle } merged meshes in the rig's rest frame, skinned
 */
import RULES from '../files/rules/anatomy.json' with { type: 'json' };

export const ANATOMY = RULES;
export const SIDE_WORD = { L: 'left', R: 'right' };
export const LIMB_BONES = ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot'];
const TRUNK_BONES = ['hips', 'spine', 'chest', 'neck', 'head'];

/* ------------------------------------------------------------------ licences and the index */

/** A licence the project never uses (rules source.refuse: NC, ND; 'NonCommercial', 'NoDerivatives' spelt out). */
export function refusedLicence(lic, rules = RULES) {
  const s = String(lic ?? '').toUpperCase();
  if (!s.trim()) return true;
  if (/NONCOMMERCIAL|NO ?DERIVATIVES/.test(s)) return true;
  return rules.source.refuse.some((k) => new RegExp(`(^|[^A-Z])${k}([^A-Z]|$)`).test(s));
}

/**
 * The index (local-assets/anatomy/index.json) checked: its format, each part's fields; a part whose licence is
 * refused is dropped (listed in .dropped). → { ...json, parts, dropped }.
 */
export function parseAnatomyIndex(json, rules = RULES) {
  const J = typeof json === 'string' ? JSON.parse(json) : json;
  if (!J || J.format !== 'fireSim.anatomy') throw new Error('anatomy: not an anatomy index');
  const parts = [], dropped = [];
  for (const p of J.parts ?? []) {
    const lic = p.licence ?? J.licence;
    if (refusedLicence(lic, rules)) {
      dropped.push(p.id);
      continue;
    }
    if (p.kind !== 'bone' && p.kind !== 'muscle') throw new Error(`anatomy: part ${p.id} is neither a bone nor a muscle`);
    parts.push({ ...p, licence: lic, side: p.side === 'L' || p.side === 'R' ? p.side : 'C' });
  }
  return { ...J, parts, dropped };
}

/* ------------------------------------------------------------------ the rungs' binary */

const pad4 = (n) => (n + 3) & ~3;

/**
 * parts: [{ pos: Float32Array (m), nrm: Float32Array (unit), idx: Uint32Array|Array (the part's own vertices) }] →
 * { bytes: Uint8Array, layout: { nv, nt, pos, nrm, idx: [byte offset, count] }, ranges: [{ v: [v0, nv], t: [t0, nt] }] }.
 * Positions float32, normals int8 (× 127), indices uint16 local to their part (a part under 65536 vertices).
 */
export function encodeRung(parts) {
  let nv = 0, nt = 0;
  const ranges = parts.map((p) => {
    const v = p.pos.length / 3, t = p.idx.length / 3;
    if (v > 65535) throw new Error('anatomy: a part over 65535 vertices');
    const r = { v: [nv, v], t: [nt, t] };
    nv += v;
    nt += t;
    return r;
  });
  const oPos = 0, oNrm = nv * 12, oIdx = oNrm + pad4(nv * 3), size = oIdx + pad4(nt * 6);
  const bytes = new Uint8Array(size);
  const P = new Float32Array(bytes.buffer, oPos, nv * 3), N = new Int8Array(bytes.buffer, oNrm, nv * 3), I = new Uint16Array(bytes.buffer, oIdx, nt * 3);
  parts.forEach((p, k) => {
    const [v0] = ranges[k].v, [t0] = ranges[k].t;
    P.set(p.pos, v0 * 3);
    for (let i = 0; i < p.pos.length; i++) N[v0 * 3 + i] = Math.max(-127, Math.min(127, Math.round((p.nrm?.[i] ?? 0) * 127)));
    for (let i = 0; i < p.idx.length; i++) I[t0 * 3 + i] = p.idx[i];
  });
  return { bytes, layout: { nv, nt, pos: [oPos, nv * 3], nrm: [oNrm, nv * 3], idx: [oIdx, nt * 3] }, ranges };
}

/** A rung's binary read (rung: the index's rungs[name], its layout) → { pos, nrm (Float32, unit), idx (Uint16, local) }. */
export function decodeRung(bytes, rung) {
  const b = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  const L = rung.layout;
  const buf = b.byteOffset % 4 ? b.slice().buffer : b.buffer;
  const off = b.byteOffset % 4 ? 0 : b.byteOffset;
  const pos = new Float32Array(buf, off + L.pos[0], L.pos[1]);
  const n8 = new Int8Array(buf, off + L.nrm[0], L.nrm[1]);
  const nrm = new Float32Array(n8.length);
  for (let i = 0; i < n8.length; i += 3) {
    const x = n8[i], y = n8[i + 1], z = n8[i + 2], l = Math.hypot(x, y, z) || 1;
    nrm[i] = x / l;
    nrm[i + 1] = y / l;
    nrm[i + 2] = z / l;
  }
  return { pos, nrm, idx: new Uint16Array(buf, off + L.idx[0], L.idx[1]) };
}

/* ------------------------------------------------------------------ the source's joints */

/** The centroid of points (xyz flat) picked by spec { end: 'all'|'top'|'bottom'|'max', share, medial } (rules landmarks). */
export function landmarkOf(points, spec) {
  const n = points.length / 3;
  if (!n) return null;
  let ids = Array.from({ length: n }, (_, i) => i);
  const y = (i) => points[i * 3 + 1];
  if (spec.end === 'max') {
    let best = 0;
    for (const i of ids) if (y(i) > y(best)) best = i;
    return [points[best * 3], points[best * 3 + 1], points[best * 3 + 2]];
  }
  if (spec.end === 'top' || spec.end === 'bottom') {
    ids.sort((a, b) => (spec.end === 'top' ? y(b) - y(a) : y(a) - y(b)));
    ids = ids.slice(0, Math.max(1, Math.round(n * (spec.share ?? 0.05))));
  }
  if (spec.medial) {
    ids.sort((a, b) => Math.abs(points[a * 3]) - Math.abs(points[b * 3]));
    ids = ids.slice(0, Math.max(1, Math.round(ids.length * spec.medial)));
  }
  const c = [0, 0, 0];
  for (const i of ids) for (let k = 0; k < 3; k++) c[k] += points[i * 3 + k];
  return c.map((v) => v / ids.length);
}

/** The points of the parts whose name matches (case ignored), joined. parts: [{ name, pos }]. */
function pointsOf(parts, re) {
  const R = new RegExp(re, 'i');
  const hit = parts.filter((p) => R.test(p.name));
  const out = new Float32Array(hit.reduce((s, p) => s + p.pos.length, 0));
  let o = 0;
  for (const p of hit) out.set(p.pos, o), (o += p.pos.length);
  return out;
}

/** The source's joints from its bones (parts: [{ name, pos }], m, the figure's axes) → { L: {…}, R: {…}, neckBase, skullBase, crown }; a missing one null. */
export function landmarksOf(parts, rules = RULES) {
  const L = rules.landmarks;
  const out = { L: {}, R: {} };
  for (const s of ['L', 'R']) for (const [k, spec] of Object.entries(L.sided)) out[s][k] = landmarkOf(pointsOf(parts, spec.part.replaceAll('{side}', SIDE_WORD[s])), spec);
  for (const [k, spec] of Object.entries(L.middle)) out[k] = landmarkOf(pointsOf(parts, spec.part), spec);
  return out;
}

/** Every joint the fit needs is there (a fetch that lost a bone would leave one null). */
export function landmarksComplete(lm) {
  const miss = [];
  for (const s of ['L', 'R']) for (const k of Object.keys(RULES.landmarks.sided)) if (!lm?.[s]?.[k]) miss.push(s + '.' + k);
  for (const k of Object.keys(RULES.landmarks.middle)) if (!lm?.[k]) miss.push(k);
  return miss;
}

/* ------------------------------------------------------------------ the rig's joints and the maps onto them */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const mid = (a, b) => mul(add(a, b), 0.5);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The rig's targets: joints { name: [x, y, z] } (operator/rig.js REST, the rest pose), handMid { L, R } (the figure's
 * hand's middle at rest: sculpt.js P.WLc / P.WRc; its way from the wrist the hand's). → { J, handDir, footDir }.
 */
export function rigTargets(joints, { handMid = null } = {}, rules = RULES) {
  const J = Object.fromEntries(Object.entries(joints).map(([k, v]) => [k, [v[0], v[1], v[2]]]));
  const handDir = {}, footDir = {};
  for (const s of ['L', 'R']) {
    const fa = sub(J['hand' + s], J['foreArm' + s]);
    handDir[s] = unit(handMid?.[s] ? sub(handMid[s], J['hand' + s]) : fa);
    const f = rules.limbs.footDir;
    footDir[s] = unit([s === 'L' ? f[0] : -f[0], f[1], f[2]]);
  }
  return { J, handDir, footDir };
}

/** The least turn taking unit u onto unit v, then roll (rad) about v: a 3×3 (row-major). */
function turn(u, v, roll = 0) {
  const c = dot(u, v), w = cross(u, v), s = len(w);
  let M;
  if (s < 1e-8) {
    if (c > 0) M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    else {
      // (half a turn about any axis across u)
      const a = unit(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0]));
      M = [2 * a[0] * a[0] - 1, 2 * a[0] * a[1], 2 * a[0] * a[2], 2 * a[1] * a[0], 2 * a[1] * a[1] - 1, 2 * a[1] * a[2], 2 * a[2] * a[0], 2 * a[2] * a[1], 2 * a[2] * a[2] - 1];
    }
  } else M = axisAngle(mul(w, 1 / s), Math.atan2(s, c));
  if (roll) M = matMul(axisAngle(v, roll), M);
  return M;
}
function axisAngle(a, t) {
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c, [x, y, z] = a;
  return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
}
function matMul(A, B) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
}
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];

/** A limb bone's map: source joints a → b onto the rig's A → B; k the whole man's scale across. */
export function limbFrame(a, b, A, B, k, roll = 0) {
  const d = sub(b, a), D = sub(B, A);
  const u = unit(d), U = unit(D);
  return { kind: 'limb', a, b, A, B, u, U, s: len(D) / (len(d) || 1), k, R: turn(u, U, roll) };
}

/**
 * The maps from the source (lm: landmarksOf) onto the rig (rest: rigTargets): { k, trunk, limbs: { upperArmL, … } }.
 * k: the whole man's scale (the rig's hips-to-crown over the source's).
 */
export function anatomyFrames(lm, rest, rules = RULES) {
  const miss = landmarksComplete(lm);
  if (miss.length) throw new Error('anatomy: the source lacks ' + miss.join(', '));
  const J = rest.J;
  const hipS = mid(lm.L.hip, lm.R.hip), shS = mid(lm.L.shoulder, lm.R.shoulder);
  const hipR = mid(J.thighL, J.thighR), shR = mid(J.upperArmL, J.upperArmR);
  const crownR = rules.trunk.crown;
  const k = (crownR - hipR[1]) / (lm.crown[1] - hipS[1]);
  // (knots up the trunk: the source's height → the rig's; across and the midline's x; depth's offset)
  const halfW = (L, R) => (Math.abs(L[0] - R[0]) / 2) || 1;
  const knots = [
    { y: hipS[1], Y: hipR[1], kx: halfW(J.thighL, J.thighR) / halfW(lm.L.hip, lm.R.hip), x0: hipS[0], X0: hipR[0], off: hipR[2] - k * hipS[2] },
    { y: shS[1], Y: shR[1], kx: halfW(J.upperArmL, J.upperArmR) / halfW(lm.L.shoulder, lm.R.shoulder), x0: shS[0], X0: shR[0], off: shR[2] - k * shS[2] },
    { y: lm.neckBase[1], Y: rules.trunk.neckBase ?? J.neck[1], kx: k, x0: lm.neckBase[0], X0: J.neck[0], off: null },
    { y: lm.skullBase[1], Y: rules.trunk.skullBase ?? J.head[1], kx: k, x0: lm.skullBase[0], X0: J.head[0], off: null },
    { y: lm.crown[1], Y: crownR, kx: k, x0: lm.skullBase[0], X0: J.head[0], off: null },
  ];
  // (the knots kept rising in both: a source whose neck's base were below its shoulders would fold)
  const K = [knots[0]];
  for (const n of knots.slice(1)) if (n.y > K[K.length - 1].y + 1e-4 && n.Y > K[K.length - 1].Y + 1e-4) K.push(n);
  for (const n of K) if (n.off == null) n.off = K[1]?.off ?? K[0].off;
  const trunk = { kind: 'trunk', k, knots: K };
  const roll = rules.limbs.roll ?? {};
  const limbs = {};
  for (const s of ['L', 'R']) {
    const S = lm[s];
    const hl = len(sub(S.handEnd, S.wrist)) * k, fl = len(sub(S.toe, S.ankle)) * k;
    limbs['upperArm' + s] = limbFrame(S.shoulder, S.elbow, J['upperArm' + s], J['foreArm' + s], k, roll.upperArm ?? 0);
    limbs['foreArm' + s] = limbFrame(S.elbow, S.wrist, J['foreArm' + s], J['hand' + s], k, roll.foreArm ?? 0);
    limbs['hand' + s] = limbFrame(S.wrist, S.handEnd, J['hand' + s], add(J['hand' + s], mul(rest.handDir[s], hl)), k, roll.hand ?? 0);
    limbs['thigh' + s] = limbFrame(S.hip, S.knee, J['thigh' + s], J['shin' + s], k, roll.thigh ?? 0);
    limbs['shin' + s] = limbFrame(S.knee, S.ankle, J['shin' + s], J['foot' + s], k, roll.shin ?? 0);
    limbs['foot' + s] = limbFrame(S.ankle, S.toe, J['foot' + s], add(J['foot' + s], mul(rest.footDir[s], fl)), k, roll.foot ?? 0);
  }
  return { k, trunk, limbs };
}

/** The trunk's knot pair about source height y and t between them (outside: the end one, t past 0..1). */
function knotAt(K, y) {
  if (K.length === 1) return [K[0], K[0], 0];
  let i = 0;
  while (i < K.length - 2 && y > K[i + 1].y) i++;
  return [K[i], K[i + 1], (y - K[i].y) / (K[i + 1].y - K[i].y)];
}

/** A source point through the trunk's map → [x, y, z] on the rig (out: an array to fill). */
export function trunkMap(T, p, out = [0, 0, 0]) {
  const K = T.knots, [a, b, t] = knotAt(K, p[1]);
  const tc = Math.max(0, Math.min(1, t));
  // (height: linear within, the whole man's scale outside)
  let Y;
  if (t < 0 && a === K[0]) Y = a.Y + (p[1] - a.y) * T.k;
  else if (t > 1 && b === K[K.length - 1]) Y = b.Y + (p[1] - b.y) * T.k;
  else Y = lerp(a.Y, b.Y, t);
  const kx = lerp(a.kx, b.kx, tc), x0 = lerp(a.x0, b.x0, tc), X0 = lerp(a.X0, b.X0, tc), off = lerp(a.off, b.off, tc);
  out[0] = X0 + (p[0] - x0) * kx;
  out[1] = Y;
  out[2] = T.k * p[2] + off;
  return out;
}
/** A normal through the trunk's map (its scales' inverse), unit. */
function trunkNormal(T, p, n) {
  const K = T.knots, [a, b, t] = knotAt(K, p[1]);
  const tc = Math.max(0, Math.min(1, t));
  const kx = lerp(a.kx, b.kx, tc);
  const ky = t < 0 || t > 1 || a === b ? T.k : (b.Y - a.Y) / (b.y - a.y);
  return unit([n[0] / kx, n[1] / ky, n[2] / T.k]);
}

/** A source point through a limb bone's map. */
export function limbMap(F, p, out = [0, 0, 0]) {
  const d = sub(p, F.a), along = dot(d, F.u);
  const perp = mv(F.R, sub(d, mul(F.u, along)));
  out[0] = F.A[0] + F.U[0] * along * F.s + perp[0] * F.k;
  out[1] = F.A[1] + F.U[1] * along * F.s + perp[1] * F.k;
  out[2] = F.A[2] + F.U[2] * along * F.s + perp[2] * F.k;
  return out;
}
function limbNormal(F, n) {
  const along = dot(n, F.u);
  const perp = sub(n, mul(F.u, along));
  return unit(mv(F.R, add(mul(F.u, along / F.s), mul(perp, 1 / F.k))));
}

/** A rig bone's map (a limb's, else the trunk's). */
export const frameOf = (frames, bone) => frames.limbs[bone] ?? frames.trunk;
export const mapPoint = (F, p, out) => (F.kind === 'limb' ? limbMap(F, p, out) : trunkMap(F, p, out));
export const mapNormal = (F, p, n) => (F.kind === 'limb' ? limbNormal(F, n) : trunkNormal(F, p, n));

/** The rig's trunk bone at rig height Y (the one with the most of rules trunk.weights there). */
export function trunkBoneAt(Y, rules = RULES) {
  let bone = 'hips';
  for (const [y0, over, lo, hi] of rules.trunk.weights) {
    if (Y < y0) return bone === 'hips' ? lo : bone;
    bone = Y < y0 + over / 2 ? lo : hi;
  }
  return bone;
}

/** The distance from p to a limb frame's source segment, and t along it. */
function segDist(F, p) {
  const d = sub(p, F.a), ab = sub(F.b, F.a), L2 = dot(ab, ab) || 1;
  const t = Math.max(0, Math.min(1, dot(d, ab) / L2));
  return len(sub(p, add(F.a, mul(ab, t))));
}

/**
 * A bone's rig bone: by its name (rules bones.rig, the limbs' with its side), else the nearest limb segment within
 * reach, else the trunk's bone at its height. part: { name, side, centre (source) }.
 */
export function rigBoneOf(part, frames, rules = RULES) {
  for (const [re, bone] of rules.bones.rig) {
    if (!new RegExp(re, 'i').test(part.name)) continue;
    if (LIMB_BONES.includes(bone)) return part.side === 'C' ? null : bone + part.side;
    return bone;
  }
  let best = null, bd = rules.muscleBones.cell * 2;
  for (const [n, F] of Object.entries(frames.limbs)) {
    const d = segDist(F, part.centre);
    if (d < bd) (bd = d), (best = n);
  }
  return best ?? trunkBoneAt(trunkMap(frames.trunk, part.centre)[1], rules);
}

/** A muscle's group's candidate rig bones (rules muscleBones; {side} its own, the middle's both). */
export function muscleCandidates(group, side, rules = RULES) {
  const M = rules.muscleBones;
  const list = M[group] ?? M.trunk;
  const out = [];
  for (const n of list) {
    if (!n.includes('{side}')) out.push(n);
    else for (const s of side === 'C' ? ['L', 'R'] : [side]) out.push(n.replace('{side}', s));
  }
  return out;
}

/* ------------------------------------------------------------------ the nearest bones */

/** A grid over labelled points (the skeleton's vertices, each its rig bone's index), cell m. */
export function boneGrid(pos, label, cell) {
  const map = new Map();
  const key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
  for (let v = 0; v < label.length; v++) {
    const i = Math.floor(pos[v * 3] / cell), j = Math.floor(pos[v * 3 + 1] / cell), k = Math.floor(pos[v * 3 + 2] / cell);
    const K = key(i, j, k);
    let a = map.get(K);
    if (!a) map.set(K, (a = []));
    a.push(v);
  }
  return { map, key, cell, pos, label };
}

/**
 * The nearest two rig bones to p among allowed (a Set of indices): [[bone, d], [bone, d]] by distance (fewer if fewer
 * within maxRing cells).
 */
export function nearestBones(G, p, allowed, blend, maxRing = 8) {
  const fx = p[0] / G.cell, fy = p[1] / G.cell, fz = p[2] / G.cell;
  const ci = Math.floor(fx), cj = Math.floor(fy), ck = Math.floor(fz);
  // (how far the scanned cells reach at least, past the ring: the point's nearest cell wall)
  const wall = Math.min(fx - ci, 1 - fx + ci, fy - cj, 1 - fy + cj, fz - ck, 1 - fz + ck);
  const has = allowed instanceof Set ? (b) => allowed.has(b) : (b) => !!allowed[b];
  const best = BEST.fill(Infinity);
  let seen = -1;
  const top2 = () => {
    let b1 = -1, b2 = -1;
    for (let b = 0; b < best.length; b++) {
      if (best[b] === Infinity) continue;
      if (b1 < 0 || best[b] < best[b1]) (b2 = b1), (b1 = b);
      else if (b2 < 0 || best[b] < best[b2]) b2 = b;
    }
    const out = [];
    if (b1 >= 0) out.push([b1, best[b1]]);
    if (b2 >= 0) out.push([b2, best[b2]]);
    return out;
  };
  for (let r = 0; r <= maxRing; r++) {
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) {
      // (only the shell new at this ring)
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) <= seen) continue;
      const a = G.map.get(G.key(i, j, k));
      if (!a) continue;
      for (const v of a) {
        const b = G.label[v];
        if (!has(b)) continue;
        const d = Math.hypot(G.pos[v * 3] - p[0], G.pos[v * 3 + 1] - p[1], G.pos[v * 3 + 2] - p[2]);
        if (d < best[b]) best[b] = d;
      }
    }
    seen = r;
    // (done once the scanned reach covers the second's chance: the first's distance and the blend)
    const s = top2();
    if (s.length && s[0][1] + blend <= (r + wall) * G.cell) return s;
  }
  return top2();
}
const BEST = new Float64Array(64);

/** The second bone's weight: half where it is as near as the first, none from blend further. */
export function blendWeight(d1, d2, blend) {
  const t = Math.max(0, Math.min(1, (d2 - d1) / blend));
  return 0.5 * (1 - t * t * (3 - 2 * t));
}

/* ------------------------------------------------------------------ the fit */

/**
 * The rung's parts mapped onto the rig's rest pose and skinned. index: parseAnatomyIndex's; rung: its name; data:
 * decodeRung's; rest: rigTargets'; opts: { boneIndex: { name: the skeleton's index } (operator/rig.js BI), frames
 * (anatomyFrames', else made), ref: { rung, data } the rung whose skeleton the muscles look for their nearest bones in
 * (default this one) }. → { frames, bone, muscle }: each { pos, nrm (Float32, the rig's rest), idx (Uint32),
 * skinIndex (Uint16 ×4), skinWeight (Float32 ×4), part (Uint16 a vertex: its index in the index's parts), shade
 * (Float32 a vertex: the muscles' fibres, 1 none) }.
 */
export function fitAnatomy(index, rung, data, rest, opts = {}, rules = RULES) {
  const BI = opts.boneIndex;
  const names = [];
  for (const [nm, i] of Object.entries(BI)) names[i] = nm;
  const frames = opts.frames ?? anatomyFrames(index.landmarks, rest, rules);
  const parts = index.parts;
  const rigOf = parts.map((p) => (p.kind === 'bone' ? rigBoneOf({ ...p, centre: p.centre }, frames, rules) : null));
  // (the skeleton the muscles look in: the reference rung's bones, each vertex its rig bone's index)
  const ref = opts.ref ?? { rung, data };
  let n = 0;
  for (const p of parts) if (p.kind === 'bone' && p.rungs[ref.rung]) n += p.rungs[ref.rung].v[1];
  const gPos = new Float32Array(n * 3), gLab = new Int32Array(n);
  let o = 0;
  parts.forEach((p, k) => {
    const R = p.rungs[ref.rung];
    if (p.kind !== 'bone' || !R || !rigOf[k]) return;
    const [v0, nv] = R.v;
    gPos.set(ref.data.pos.subarray(v0 * 3, (v0 + nv) * 3), o * 3);
    gLab.fill(BI[rigOf[k]], o, o + nv);
    o += nv;
  });
  const G = boneGrid(gPos.subarray(0, o * 3), gLab.subarray(0, o), rules.muscleBones.cell);
  const out = {};
  const M = rules.look.muscle;
  for (const kind of ['bone', 'muscle']) {
    const list = parts.map((p, k) => [p, k]).filter(([p]) => p.kind === kind && p.rungs[rung]);
    const nv = list.reduce((s, [p]) => s + p.rungs[rung].v[1], 0), nt = list.reduce((s, [p]) => s + p.rungs[rung].t[1], 0);
    const O = { pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), idx: new Uint32Array(nt * 3), skinIndex: new Uint16Array(nv * 4), skinWeight: new Float32Array(nv * 4), part: new Uint16Array(nv), shade: new Float32Array(nv).fill(1) };
    let vo = 0, to = 0;
    const p3 = [0, 0, 0], q = [0, 0, 0], q2 = [0, 0, 0];
    for (const [p, k] of list) {
      const [v0, pv] = p.rungs[rung].v, [t0, pt] = p.rungs[rung].t;
      for (let i = 0; i < pt * 3; i++) O.idx[to * 3 + i] = data.idx[t0 * 3 + i] + vo;
      const cand = kind === 'muscle' ? muscleCandidates(p.group, p.side, rules).map((b) => BI[b]).filter((b) => b != null) : [];
      const allowed = new Uint8Array(64);
      for (const b of cand) allowed[b] = 1;
      const rb = rigOf[k];
      for (let v = 0; v < pv; v++) {
        const s = (v0 + v) * 3, d = vo + v;
        p3[0] = data.pos[s];
        p3[1] = data.pos[s + 1];
        p3[2] = data.pos[s + 2];
        const n3 = [data.nrm[s], data.nrm[s + 1], data.nrm[s + 2]];
        let b1, b2 = -1, w2 = 0;
        if (kind === 'bone') b1 = rb ? BI[rb] : BI.chest;
        else {
          const near = nearestBones(G, p3, allowed, rules.muscleBones.blend);
          b1 = near[0]?.[0] ?? cand[0] ?? BI.chest;
          if (near[1]) (b2 = near[1][0]), (w2 = blendWeight(near[0][1], near[1][1], rules.muscleBones.blend));
        }
        const name1 = names[b1];
        const F1 = frameOf(frames, name1);
        mapPoint(F1, p3, q);
        let nn = mapNormal(F1, p3, n3);
        if (w2 > 0) {
          const F2 = frameOf(frames, names[b2]);
          mapPoint(F2, p3, q2);
          const n2 = mapNormal(F2, p3, n3);
          for (let c = 0; c < 3; c++) q[c] = q[c] * (1 - w2) + q2[c] * w2;
          nn = unit(add(mul(nn, 1 - w2), mul(n2, w2)));
        }
        O.pos.set(q, d * 3);
        O.nrm.set(nn, d * 3);
        O.skinIndex[d * 4] = b1;
        O.skinWeight[d * 4] = 1 - w2;
        if (w2 > 0) (O.skinIndex[d * 4 + 1] = b2), (O.skinWeight[d * 4 + 1] = w2);
        O.part[d] = k;
        if (kind === 'muscle') O.shade[d] = fibre(F1, p3, M);
      }
      vo += pv;
      to += pt;
    }
    out[kind] = O;
  }
  return { frames, ...out };
}

/** A muscle's fibres: stripes round its bone's axis (the trunk's: the vertical through his middle), darkening by depth. */
function fibre(F, p, M) {
  let u, a;
  if (F.kind === 'limb') (u = F.u), (a = F.a);
  else (u = [0, 1, 0]), (a = [F.knots[0].x0, 0, 0]);
  const d = sub(p, a), perp = sub(d, mul(u, dot(d, u)));
  const e1 = unit(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 0, 1])), e2 = cross(u, e1);
  const th = Math.atan2(dot(perp, e2), dot(perp, e1));
  const f = 0.5 + 0.5 * Math.cos(th * M.stripes);
  return 1 - M.depth * f * f;
}

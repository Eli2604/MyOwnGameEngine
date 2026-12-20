import { BI, BONES } from './apeAnatomy.js';
import { tuned } from '../rig/rigTuning.js';
/** The apes' gaits' numbers and limits: their rig file's tuning (public/examples/rigs/primates.rig.json ape, live; PLAN3 GY part 5). */
const AT = tuned('primates#ape');

/**
 * A great ape's poses (render/apes.js; sim/apes.js gives each its anim, phase, speed, look,
 * carry). A pose is a handful of aims, not angles: where its pelvis is and how its trunk leans,
 * where its wrists and its ankles are (each limb then solved to reach them: two bones and the
 * way its elbow or knee points), how its hands are turned and its fingers curled, its neck, head
 * and jaw. So its knuckles are on the ground under its shoulders when it walks, its feet planted
 * while the body passes over them, its hand at its mouth when it feeds, on the trunk when it climbs.
 *
 *   knuckle-walking  on all fours, the back at a slope from the high shoulders down to the hips,
 *                    the weight on the knuckles (the fingers curled under, the backs of their
 *                    middle joints on the ground), the legs short and bent; the limbs in a
 *                    diagonal sequence (left hind, right fore, right hind, left fore);
 *   run              a gallop: the forelimbs reach and land together, then the hind;
 *   sit / eat / groom / gather   on its haunches, knees up and out; a hand to the mouth, the jaw
 *                    chewing; both hands picking through another's fur; pulling stems up;
 *   carry            on three limbs, its load held to its chest in the other hand;
 *   climb            upright against the trunk, hand over hand, the feet gripping;
 *   rise / beat      up on its legs, the chest out; the cupped hands drumming on it in turn, the
 *                    head back, hooting;
 *   throw            the arm drawn back and up, then flung forward with the trunk;
 *   slap             on all fours, the hands beating the ground;
 *   alert, call      head up, still; hooting at the water's edge;
 *   dead             down on its side.
 *
 *   poseOf(m, time)        the aims for an ape now (size-1 metres, its own frame: +z ahead, y up)
 *   blendPose(A, B, k)     A towards B (in place)
 *   solvePose(rest, P, out) the bones' places and turns: out.pos[i] [x, y, z], out.quat[i] [x, y, z, w]
 */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (x) => x * x * (3 - 2 * x);

/* ── quaternions [x, y, z, w] ── */
export const qmul = (a, b, o = [0, 0, 0, 1]) => {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
};
export const qrot = (q, v, o = [0, 0, 0]) => {
  const x = v[0], y = v[1], z = v[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + qy * tz - qz * ty;
  o[1] = y + qw * ty + qz * tx - qx * tz;
  o[2] = z + qw * tz + qx * ty - qy * tx;
  return o;
};
export const qaxis = (ax, ang) => {
  const s = Math.sin(ang / 2), L = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  return [(ax[0] / L) * s, (ax[1] / L) * s, (ax[2] / L) * s, Math.cos(ang / 2)];
};
/** The least turn that takes unit u to unit v. */
export const qalign = (u, v) => {
  const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (d < -0.99999) {
    const a = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const c = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]];
    return qaxis(c, Math.PI);
  }
  const q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0], 1 + d];
  const L = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / L, q[1] / L, q[2] / L, q[3] / L];
};
const QX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const QY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const QZ = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const unit = (a) => {
  const L = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / L, a[1] / L, a[2] / L];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/* ───────────────────────────── the aims ───────────────────────────── */

/** A limb's place in its stride: z (+0.5 reached forward .. −0.5 pushed back), lift (0 on the ground .. 1 at the top of its swing). */
function stride(ph, duty) {
  ph -= Math.floor(ph);
  if (ph < duty) return { z: 0.5 - ph / duty, lift: 0 };
  const s = (ph - duty) / (1 - duty);
  return { z: -0.5 + sm(s), lift: Math.sin(Math.PI * s) };
}

/** The base aims in the rig file (primates.rig.json ape poses): a fresh copy, arrays copied too. */
const BASE = AT.poses;
const copy = (o) => JSON.parse(JSON.stringify(o));
/** On all fours, standing: the pose the walks start from. */
function fours() {
  return copy(BASE.fours);
}
/** Sitting on its haunches. */
function seated() {
  const P = fours();
  Object.assign(P, copy(BASE.seated));
  return P;
}
/** Up on its legs. */
function upright() {
  const P = fours();
  Object.assign(P, copy(BASE.upright));
  return P;
}

/* ───────────────────────────── the acts in the rig file ───────────────────────────── */
/**
 * The acts' aims are data (primates.rig.json ape poses.acts): an entry is { base, extends?, steps }, its steps a
 * small program over the aims: ['let', name, expr]; ['set', path, expr]; ['add', path, expr] (path: a key, or
 * [key, index]). An expr is a number, a name (ph, t, TAU, PI, a tuning number, a let), a vector [x, y, z] of exprs
 * (its first element a number or an expr), or ['+', a, b], ['-', a, b], ['neg', a], ['*', a, b], ['/', a, b],
 * ['%', a, b], ['sin' | 'cos' | 'abs' | 'sm', a], ['max' | 'min', a, b], ['clamp', x, a, b], ['<', a, b], ['>', a, b],
 * ['if', cond, a, b], ['stride', phase, duty] ({ z, lift }, the limb's place in its stride), ['get', name, field].
 */
const TUNE = Object.fromEntries(Object.entries(AT).filter(([, v]) => typeof v === 'number'));
const BASE_OF = { fours, seated, upright };
function ev(e, env) {
  if (typeof e === 'number') return e;
  if (typeof e === 'string') {
    if (!(e in env)) throw new Error(`apePose: unknown name “${e}”`);
    return env[e];
  }
  if (!Array.isArray(e)) throw new Error(`apePose: bad expression ${JSON.stringify(e)}`);
  const op = e[0];
  if (typeof op !== 'string') return e.map((x) => ev(x, env));
  const a = (i) => ev(e[i], env);
  switch (op) {
    case '+': return a(1) + a(2);
    case '-': return a(1) - a(2);
    case 'neg': return -a(1);
    case '*': return a(1) * a(2);
    case '/': return a(1) / a(2);
    case '%': return a(1) % a(2);
    case 'sin': return Math.sin(a(1));
    case 'cos': return Math.cos(a(1));
    case 'abs': return Math.abs(a(1));
    case 'sm': { const x = a(1); return x * x * (3 - 2 * x); }
    case 'max': return Math.max(a(1), a(2));
    case 'min': return Math.min(a(1), a(2));
    case 'clamp': return clamp(a(1), a(2), a(3));
    case '<': return a(1) < a(2);
    case '>': return a(1) > a(2);
    case 'if': return a(1) ? a(2) : a(3);
    case 'stride': return stride(a(1), a(2));
    case 'get': return env[e[1]][e[2]];
    default: throw new Error(`apePose: unknown operation “${op}”`);
  }
}
const setAim = (P, path, v) => (Array.isArray(path) ? (P[path[0]][path[1]] = v) : (P[path] = v));
const addAim = (P, path, v) => (Array.isArray(path) ? (P[path[0]][path[1]] += v) : (P[path] += v));
/** One act's aims from its data entry and the names (ph, t, …): its base pose and its steps. */
function actPose(D, env) {
  const P = BASE_OF[D.base]();
  let steps = D.steps ?? [];
  if (D.extends) {
    const E = AT.poses.acts[D.extends];
    if (!E) throw new Error(`apePose: no act “${D.extends}” to extend`);
    steps = [...actSteps(E), ...steps];
  }
  for (const [cmd, k, v] of steps) {
    if (cmd === 'let') env[k] = ev(v, env);
    else if (cmd === 'set') setAim(P, k, ev(v, env));
    else if (cmd === 'add') addAim(P, k, ev(v, env));
    else throw new Error(`apePose: unknown step “${cmd}”`);
  }
  return P;
}
function actSteps(D) {
  return D.extends ? [...actSteps(AT.poses.acts[D.extends]), ...(D.steps ?? [])] : (D.steps ?? []);
}

/** The aims for an ape now. */
export function poseOf(m, time = 0) {
  const ph = m.phase ?? 0;
  const anim = m.anim ?? 'stand';
  const t = time + (m.seed ?? 0) * 10;
  const D = AT.poses.acts?.[anim] ?? AT.poses.acts?.stand;
  const P = actPose(D, { ...TUNE, ph, t, TAU, PI: Math.PI });

  // breathing (the chest), a blink of the head now and then
  P.breath = 0.5 + 0.5 * Math.sin(t * 1.5);
  // what it looks at: the head turned to it (its neck taking a part)
  if (m.look && m.p && anim !== 'dead') {
    const dx = m.look[0] - m.p[0], dz = m.look[2] - m.p[2];
    const yaw = Math.atan2(dx, dz) - (m.yaw ?? 0);
    const a = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -AT.headTurn, AT.headTurn);
    P.head = [P.head[0], P.head[1] + a];
  }
  return P;
}

/** A towards B by k (0..1), in place: every aim eased, so one pose runs into the next. */
export function blendPose(A, B, k) {
  for (const key of Object.keys(B)) {
    const b = B[key], a = A[key];
    if (b !== null && typeof b === 'object' && !Array.isArray(b)) A[key] = b; // (the face's: its own easing, render/apeFace.js)
    else if (a === undefined) A[key] = Array.isArray(b) ? b.slice() : b;
    else if (Array.isArray(b)) for (let i = 0; i < b.length; i++) a[i] += (b[i] - a[i]) * k;
    else A[key] = a + (b - a) * k;
  }
  return A;
}

/* ───────────────────────────── the solve ───────────────────────────── */

/** The face's bones and what each hangs from (render/apeAnatomy.js BONES' last). */
const FACE_BONES = ['browL', 'browR', 'lidL', 'lidR', 'lipUp', 'lipLo', 'cornerL', 'cornerR', 'eyeL', 'eyeR'].map((n) => [n, BI[BONES[BI[n]][1]]]);

/** A limb of two bones from S to the target T (reached for as far as it goes), its middle joint out towards pole: the joint's place. */
function twoBone(S, T, l1, l2, pole) {
  let d = sub(T, S);
  let L = Math.hypot(d[0], d[1], d[2]);
  const max = (l1 + l2) * 0.999, min = Math.abs(l1 - l2) * 1.02 + 0.01;
  const Lc = clamp(L, min, max);
  d = L > 1e-6 ? [d[0] / L, d[1] / L, d[2] / L] : [0, -1, 0];
  const a = (l1 * l1 - l2 * l2 + Lc * Lc) / (2 * Lc);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  // (the pole square to the limb's line)
  const pd = pole[0] * d[0] + pole[1] * d[1] + pole[2] * d[2];
  const p = unit([pole[0] - d[0] * pd, pole[1] - d[1] * pd, pole[2] - d[2] * pd]);
  const J = [S[0] + d[0] * a + p[0] * h, S[1] + d[1] * a + p[1] * h, S[2] + d[2] * a + p[2] * h];
  const E = [S[0] + d[0] * Lc, S[1] + d[1] * Lc, S[2] + d[2] * Lc];
  return { J, E };
}

/**
 * The bones' places and turns for a pose (its own frame): rest the bones' places at rest
 * (render/apeAnatomy.js restOf). out: { pos: [[x, y, z]], quat: [[x, y, z, w]] } (made if not given).
 */
export function solvePose(rest, P, out = null) {
  out ??= { pos: BONES.map(() => [0, 0, 0]), quat: BONES.map(() => [0, 0, 0, 1]) };
  const { pos, quat } = out;
  const off = (i) => sub(rest[i], rest[BI[BONES[i][1]]]);
  const set = (i, p, q) => {
    pos[i][0] = p[0];
    pos[i][1] = p[1];
    pos[i][2] = p[2];
    quat[i][0] = q[0];
    quat[i][1] = q[1];
    quat[i][2] = q[2];
    quat[i][3] = q[3];
  };
  const child = (i, parent, q) => add(pos[parent], qrot(q, off(i)));
  set(BI.root, [0, 0, 0], [0, 0, 0, 1]);
  // the trunk: the pelvis leant, the spine bent on over it, the neck and the head brought back up
  const qPel = qmul(qmul(QY(P.twist * 0.3), QZ(P.roll)), QX(P.pitch));
  set(BI.pelvis, P.hip, qPel);
  const q1 = qmul(qPel, qmul(QY(P.twist * 0.3), QX(P.bend * 0.5)));
  set(BI.spine1, child(BI.spine1, BI.pelvis, qPel), q1);
  const q2 = qmul(q1, qmul(qmul(QY(P.twist * 0.4), QZ(-P.roll * 1.6)), QX(P.bend * 0.5 + 0.02 * (P.breath ?? 0))));
  set(BI.spine2, child(BI.spine2, BI.spine1, q1), q2);
  const qN = qmul(q2, qmul(QY(P.head[1] * 0.4), QX(P.neck)));
  set(BI.neck, child(BI.neck, BI.spine2, q2), qN);
  const qH = qmul(qN, qmul(QY(P.head[1] * 0.6), QX(P.head[0])));
  set(BI.head, child(BI.head, BI.neck, qN), qH);
  set(BI.jaw, child(BI.jaw, BI.head, qH), qmul(qH, QX(P.jaw)));
  // the face (render/apeFace.js faceBones: P.face): the brows, the lips and the corners moved, the lids turned down over the eyes
  const F = P.face;
  const qJ = quat[BI.jaw];
  for (const [name, par] of FACE_BONES) {
    const i = BI[name];
    const qp = par === BI.jaw ? qJ : qH;
    const f = F?.[name];
    let p = child(i, par, qp);
    if (Array.isArray(f)) p = add(p, qrot(qp, f));
    // (a lid: turned down by its number; an eye: turned to its gaze, { yaw, pitch })
    set(i, p, typeof f === 'number' ? qmul(qp, QX(f)) : f && f.yaw !== undefined ? qmul(qp, qmul(QY(f.yaw), QX(-f.pitch))) : qp);
  }
  // the arms and the legs: each reached to its aim
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const clav = BI['clav' + S], ua = BI['upperArm' + S], fa = BI['foreArm' + S], ha = BI['hand' + S], fA = BI['fingA' + S], fB = BI['fingB' + S], th = BI['thumb' + S];
    set(clav, child(clav, BI.spine2, q2), q2);
    const sh = child(ua, clav, q2);
    const restArm = unit(sub(rest[fa], rest[ua]));
    const l1 = Math.hypot(...sub(rest[fa], rest[ua])), l2 = Math.hypot(...sub(rest[ha], rest[fa]));
    const { J, E } = twoBone(sh, P['h' + S], l1, l2, P['e' + S]);
    const d1 = unit(sub(J, sh)), d2 = unit(sub(E, J));
    // (its turn about its own line: the palm brought round to face back, on the knuckles)
    const pron = P['pron' + S] * (Math.PI / 2) * s;
    const qU = qmul(qaxis(d1, pron * 0.35), qalign(restArm, d1));
    set(ua, sh, qU);
    const qF = qmul(qaxis(d2, pron), qalign(restArm, d2));
    set(fa, J, qF);
    // the hand: bent at the wrist (about the palm's width), the fingers' two joints curled towards the palm
    const qHa = qmul(qF, QZ(-s * P['wr' + S]));
    set(ha, E, qHa);
    const qA = qmul(qHa, QZ(-s * P['cA' + S]));
    set(fA, add(E, qrot(qHa, sub(rest[fA], rest[ha]))), qA);
    const qB = qmul(qA, QZ(-s * P['cB' + S]));
    set(fB, add(pos[fA], qrot(qA, sub(rest[fB], rest[fA]))), qB);
    set(th, add(E, qrot(qHa, sub(rest[th], rest[ha]))), qmul(qHa, QZ(-s * P['cA' + S] * 0.5)));
    // the leg
    const tg = BI['thigh' + S], sn = BI['shin' + S], ft = BI['foot' + S], to = BI['toes' + S];
    const hipJ = child(tg, BI.pelvis, qPel);
    const restT = unit(sub(rest[sn], rest[tg])), restS = unit(sub(rest[ft], rest[sn]));
    const t1 = Math.hypot(...sub(rest[sn], rest[tg])), t2 = Math.hypot(...sub(rest[ft], rest[sn]));
    const leg = twoBone(hipJ, P['f' + S], t1, t2, P['k' + S]);
    set(tg, hipJ, qalign(restT, unit(sub(leg.J, hipJ))));
    set(sn, leg.J, qalign(restS, unit(sub(leg.E, leg.J))));
    // (the foot flat, toed out a little; pitched as it leaves the ground)
    const qFt = qmul(QY(s * 0.25), QX(-P['toe' + S]));
    set(ft, leg.E, qFt);
    set(to, add(leg.E, qrot(qFt, sub(rest[to], rest[ft]))), qFt);
  }
  return out;
}

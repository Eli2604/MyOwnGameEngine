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

/** On all fours, standing: the pose the walks start from. */
function fours() {
  return {
    hip: [0, 0.62, -0.36], pitch: 0.9, twist: 0, roll: 0, bend: 0.06, neck: -0.42, head: [-0.42, 0], jaw: 0, rootRoll: 0,
    // the wrists (the knuckles on the ground under them), the ankles
    hL: [0.27, 0.195, 0.12], hR: [-0.27, 0.195, 0.12], fL: [0.19, 0.085, -0.44], fR: [-0.19, 0.085, -0.44],
    // its hands: pron (turned palm-back, on the knuckles), curlA / curlB (the fingers' two joints), wrist (bent back)
    pronL: 1, pronR: 1, cAL: 0.35, cBL: 1.75, cAR: 0.35, cBR: 1.75, wrL: 0, wrR: 0,
    // which way the elbows and knees point (out, up, forward): the limb's plane
    eL: [0.55, 0, -1], eR: [-0.55, 0, -1], kL: [0.7, 0.2, 1], kR: [-0.7, 0.2, 1], toeL: 0, toeR: 0,
  };
}
/** Sitting on its haunches. */
function seated() {
  const P = fours();
  Object.assign(P, {
    hip: [0, 0.2, -0.08], pitch: 0.28, bend: 0.3, neck: -0.12, head: [-0.05, 0],
    hL: [0.3, 0.4, 0.3], hR: [-0.3, 0.4, 0.3], fL: [0.27, 0.085, 0.34], fR: [-0.27, 0.085, 0.34],
    pronL: 0.6, pronR: 0.6, cAL: 0.5, cBL: 0.6, cAR: 0.5, cBR: 0.6,
    eL: [1, -0.6, -0.4], eR: [-1, -0.6, -0.4], kL: [0.9, 1, 0.3], kR: [-0.9, 1, 0.3],
  });
  return P;
}
/** Up on its legs. */
function upright() {
  const P = fours();
  Object.assign(P, {
    hip: [0, 0.6, 0], pitch: 0.1, bend: -0.06, neck: -0.05, head: [-0.08, 0],
    hL: [0.5, 0.52, 0.08], hR: [-0.5, 0.52, 0.08], fL: [0.2, 0.085, -0.02], fR: [-0.2, 0.085, -0.02],
    pronL: 0.3, pronR: 0.3, cAL: 0.5, cBL: 0.7, cAR: 0.5, cBR: 0.7,
    eL: [1, 0.2, -0.6], eR: [-1, 0.2, -0.6], kL: [0.6, 0, 1], kR: [-0.6, 0, 1],
  });
  return P;
}

/** The aims for an ape now. */
export function poseOf(m, time = 0) {
  const ph = m.phase ?? 0;
  const anim = m.anim ?? 'stand';
  const t = time + (m.seed ?? 0) * 10;
  let P;
  switch (anim) {
    case 'walk':
    case 'carry': {
      P = fours();
      // the diagonal sequence: left hind, right fore, right hind, left fore; each planted most of its stride
      const duty = AT.walkDuty, reachH = AT.walkReachHind, reachF = AT.walkReachFore;
      const lh = stride(ph, duty), rf = stride(ph + 0.75, duty), rh = stride(ph + 0.5, duty), lf = stride(ph + 0.25, duty);
      P.fL = [0.19, 0.085 + 0.1 * lh.lift, -0.44 + reachF * lh.z];
      P.fR = [-0.19, 0.085 + 0.1 * rh.lift, -0.44 + reachF * rh.z];
      P.hL = [0.27, 0.195 + 0.13 * lf.lift, 0.12 + reachH * lf.z];
      P.hR = [-0.27, 0.195 + 0.13 * rf.lift, 0.12 + reachH * rf.z];
      P.toeL = -0.5 * lh.lift;
      P.toeR = -0.5 * rh.lift;
      // (a swinging hand uncurls a little; the shoulders roll over the planted arm, the hips sway)
      P.cBL = 1.75 - 0.5 * lf.lift;
      P.cBR = 1.75 - 0.5 * rf.lift;
      P.roll = 0.05 * Math.sin(TAU * ph);
      P.twist = 0.07 * Math.sin(TAU * (ph + 0.12));
      P.hip[1] += 0.012 * Math.cos(2 * TAU * ph);
      P.hip[0] = 0.02 * Math.sin(TAU * ph);
      P.head = [-0.42 + 0.03 * Math.sin(2 * TAU * ph), 0];
      if (anim === 'carry') {
        // its load held to its chest in the right hand: on three limbs, the trunk a little more upright
        P.pitch = 0.8;
        P.hip[1] += 0.03;
        P.hR = [-0.16, 0.66, 0.36];
        P.pronR = 0.2;
        P.cAR = 1.1;
        P.cBR = 1.2;
        P.eR = [-1, -0.4, -0.3];
      }
      break;
    }
    case 'run': {
      P = fours();
      // a gallop: the fore pair reach and land (the left a moment before the right), then the hind
      const duty = AT.runDuty;
      const lf = stride(ph, duty), rf = stride(ph + 0.9, duty), lh = stride(ph + 0.5, duty), rh = stride(ph + 0.42, duty);
      const g = Math.sin(TAU * (ph + 0.05)); // (+: gathered under it; −: stretched out)
      P.hL = [0.26, 0.195 + 0.22 * lf.lift, 0.2 + 0.85 * lf.z];
      P.hR = [-0.26, 0.195 + 0.22 * rf.lift, 0.2 + 0.85 * rf.z];
      P.fL = [0.2, 0.085 + 0.2 * lh.lift, -0.4 + 0.75 * lh.z];
      P.fR = [-0.2, 0.085 + 0.2 * rh.lift, -0.4 + 0.75 * rh.z];
      P.toeL = -0.7 * lh.lift;
      P.toeR = -0.7 * rh.lift;
      P.pitch = 0.95 + 0.14 * g;
      P.bend = 0.1 + 0.22 * g;
      P.hip[1] = 0.6 + 0.06 * Math.sin(TAU * (ph + 0.3));
      P.hip[2] = -0.34;
      P.neck = -0.5 - 0.1 * g;
      P.cBL = 1.75 - 0.9 * lf.lift;
      P.cBR = 1.75 - 0.9 * rf.lift;
      break;
    }
    case 'sit':
    case 'groomed': {
      P = seated();
      P.bend += 0.02 * Math.sin(t * 1.3);
      if (anim === 'groomed') (P.head = [0.35, 0]), (P.neck = 0.15);
      break;
    }
    case 'eat': {
      P = seated();
      // the right hand from its lap up to its mouth and down again; the jaw chewing while it is down
      const u = ph * 2 % 1, up = ph < 0.5 ? sm(clamp(u * 2.2, 0, 1)) * (1 - sm(clamp((u - 0.75) * 4, 0, 1))) : 0;
      P.hR = [-0.26 + 0.2 * up, 0.38 + 0.46 * up, 0.3 - 0.02 * up];
      P.pronR = 0.6 - 0.5 * up;
      P.cAR = 1.0;
      P.cBR = 1.1;
      P.eR = [-1, -0.7, -0.2];
      P.head = [0.05 + 0.12 * up, -0.08 * up];
      P.jaw = up > 0.8 ? 0.35 : 0.1 + 0.1 * Math.max(0, Math.sin(t * 9));
      break;
    }
    case 'gather': {
      P = seated();
      // leant forward, pulling at the stems before it with both hands in turn
      const a = Math.sin(TAU * ph * 3), b2 = Math.sin(TAU * ph * 3 + Math.PI);
      P.pitch = 0.62;
      P.hip = [0, 0.24, -0.12];
      P.hL = [0.14, 0.16 + 0.12 * Math.max(0, a), 0.56 - 0.08 * Math.max(0, a)];
      P.hR = [-0.14, 0.16 + 0.12 * Math.max(0, b2), 0.56 - 0.08 * Math.max(0, b2)];
      P.cAL = P.cAR = 1.1;
      P.cBL = P.cBR = 1.2;
      P.pronL = P.pronR = 0.2;
      P.head = [0.3, 0];
      break;
    }
    case 'groom': {
      P = seated();
      // both hands out to the other's coat, parting it and picking; the head bent to them
      const a = Math.sin(TAU * ph * 2), b2 = Math.cos(TAU * ph * 3);
      P.pitch = 0.45;
      P.hL = [0.1 + 0.03 * a, 0.52 + 0.03 * b2, 0.52];
      P.hR = [-0.1 + 0.03 * b2, 0.5 - 0.03 * a, 0.5];
      P.pronL = P.pronR = 0.1;
      P.cAL = 0.6 + 0.3 * a;
      P.cAR = 0.6 + 0.3 * b2;
      P.cBL = P.cBR = 0.8;
      P.head = [0.4, 0.05 * a];
      P.neck = 0.1;
      break;
    }
    case 'climb': {
      P = upright();
      // against the trunk: hand over hand, the feet walking up it
      const a = Math.sin(TAU * ph), b2 = Math.sin(TAU * ph + Math.PI);
      P.hip = [0, 0.46, -0.06];
      P.pitch = 0.16;
      P.bend = 0.12;
      P.hL = [0.16, 1.06 + 0.16 * a, 0.2];
      P.hR = [-0.16, 1.06 + 0.16 * b2, 0.2];
      P.fL = [0.15, 0.2 + 0.1 * b2, 0.14];
      P.fR = [-0.15, 0.2 + 0.1 * a, 0.14];
      P.kL = [1, 0.4, 0.5];
      P.kR = [-1, 0.4, 0.5];
      P.eL = [1, -0.5, -0.3];
      P.eR = [-1, -0.5, -0.3];
      P.pronL = P.pronR = 0;
      P.cAL = P.cAR = 1.2;
      P.cBL = P.cBR = 1.3;
      P.toeL = P.toeR = 0.5;
      P.neck = -0.2;
      P.head = [-0.3, 0];
      break;
    }
    case 'rise': {
      P = upright();
      P.bend = -0.08 + 0.02 * Math.sin(t * 2);
      P.head = [-0.12, 0];
      break;
    }
    case 'beat': {
      P = upright();
      // the chest out, the cupped hands drumming on it in turn (fast), the head back, hooting
      const a = Math.sin(t * 34), k = Math.max(0, a), k2 = Math.max(0, -a);
      P.pitch = 0.02;
      P.bend = -0.16;
      P.hL = [0.15 + 0.12 * k, 1.04 + 0.03 * k, 0.27 + 0.1 * k];
      P.hR = [-0.15 - 0.12 * k2, 1.04 + 0.03 * k2, 0.27 + 0.1 * k2];
      P.eL = [1, 0.1, -0.2];
      P.eR = [-1, 0.1, -0.2];
      P.pronL = P.pronR = -0.2;
      P.cAL = P.cAR = 0.5;
      P.cBL = P.cBR = 0.5;
      P.neck = -0.2;
      P.head = [-0.3, 0];
      P.jaw = 0.3 + 0.1 * Math.sin(t * 7);
      break;
    }
    case 'throw': {
      P = upright();
      // drawn back and up over the shoulder, then flung forward and down with the trunk (ph 0..1)
      const u = clamp(ph, 0, 1), back = sm(clamp(u / 0.45, 0, 1)), fwd = sm(clamp((u - 0.45) / 0.3, 0, 1));
      P.pitch = 0.1 - 0.2 * back + 0.55 * fwd;
      P.twist = -0.5 * back + 0.9 * fwd;
      P.hR = [-0.42 + 0.2 * fwd, 0.7 + 0.62 * back - 0.5 * fwd, -0.25 * back + 0.8 * fwd];
      P.eR = [-1, 0.3, -0.5];
      P.pronR = 0;
      P.cAR = fwd > 0.6 ? 0.2 : 1.1;
      P.cBR = fwd > 0.6 ? 0.3 : 1.2;
      P.hL = [0.42, 0.6 + 0.2 * back, 0.25 * back];
      P.jaw = 0.3 * fwd;
      break;
    }
    case 'slap': {
      P = fours();
      // the hands beating the ground in turn, the body bouncing with it
      const a = Math.sin(TAU * ph * 2);
      P.hL = [0.3, 0.195 + 0.3 * Math.max(0, a), 0.26];
      P.hR = [-0.3, 0.195 + 0.3 * Math.max(0, -a), 0.26];
      P.cBL = P.cBR = 0.4;
      P.cAL = P.cAR = 0.1;
      P.pronL = P.pronR = 1;
      P.wrL = P.wrR = -0.5;
      P.hip[1] = 0.58 + 0.03 * Math.abs(a);
      P.neck = -0.6;
      P.head = [-0.5, 0];
      P.jaw = 0.35;
      break;
    }
    case 'call': {
      P = fours();
      // at the water's edge: the head up, the lips pushed out, hooting
      P.pitch = 0.84;
      P.neck = -0.62;
      P.head = [-0.62, 0];
      P.jaw = 0.18 + 0.16 * Math.max(0, Math.sin(t * 11));
      break;
    }
    case 'alert': {
      P = fours();
      P.pitch = 0.86;
      P.neck = -0.58;
      P.head = [-0.5, 0];
      break;
    }
    case 'dead': {
      P = seated();
      P.rootRoll = 1.45;
      P.hip = [0, 0.3, 0];
      P.pitch = 0.5;
      P.head = [0.4, 0.3];
      P.hL = [0.3, 0.3, 0.45];
      P.hR = [-0.25, 0.25, 0.4];
      break;
    }
    default: {
      // standing on all fours: breathing, the weight shifting
      P = fours();
      P.hip[1] += 0.006 * Math.sin(t * 1.4);
      P.bend += 0.015 * Math.sin(t * 1.4);
    }
  }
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

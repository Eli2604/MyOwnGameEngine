import { solvePose, qmul, qrot, blendPose } from './apePose.js';
import { MBONES, MBI, TAIL } from './monkeyAnatomy.js';
import { tuned } from '../rig/rigTuning.js';
/** The monkeys' gaits' numbers and limits: their rig file's tuning (public/examples/rigs/primates.rig.json monkey, live; PLAN3 GY part 5). */
const MT = tuned('primates#monkey');

/**
 * A monkey's poses by aims (render/monkeys.js; sim/monkeys.js gives each its anim, phase, speed,
 * look, pitch), as the great apes' (render/apePose.js: where its pelvis is and how its trunk
 * leans, where its wrists and its ankles are, how its hands turn and its fingers curl, its neck,
 * head and jaw; each limb then solved to reach them) and its tail's (lifted from its root, curled
 * along it, swaying: each of its five bones in turn).
 *
 *   walk / run     on all fours, the back level, the palms flat on the bough (the wrist bent back,
 *                  the fingers forward), the diagonal pairs; a run a bound (the fore pair, then the
 *                  hind); the tail held up in an arch (a macaque's stub up, a capuchin's or a
 *                  langur's long one arched back and down);
 *   climb          upright against the trunk (it faces it), hand over hand, the feet pushing;
 *   leap           stretched out, the arms reaching forward, the legs trailing, the tail out behind;
 *   hang           under the bough by its arms, the legs drawn up, swinging;
 *   sit / alert / call / eat / groom / groomed   on its haunches, its feet before it, its hands on
 *                  its knees; up and looking round; the head up, hooting; a hand to its mouth; both
 *                  hands picking through the other's fur, the head bent to it; its head down;
 *   dead           on its side.
 *
 *   monkeyPoseOf(m, time)     the aims (size-1 metres, its own frame: +z ahead, y up)
 *   solveMonkey(rest, P, out) the bones' places and turns (apePose.js solvePose, and the tail)
 *   rootPitch(m)              the turn of its whole frame about x the sim's pitch asks for (a slope, a leap's arc, a swing)
 */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (x) => x * x * (3 - 2 * x);
const QX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const QY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

function stride(ph, duty) {
  ph -= Math.floor(ph);
  if (ph < duty) return { z: 0.5 - ph / duty, lift: 0 };
  const s = (ph - duty) / (1 - duty);
  return { z: -0.5 + sm(s), lift: Math.sin(Math.PI * s) };
}

/** On all fours: the back level, the palms flat, the tail up. */
function fours() {
  return {
    hip: [0, 0.245, -0.12], pitch: 1.45, twist: 0, roll: 0, bend: 0.05, neck: -0.85, head: [-0.55, 0], jaw: 0, rootRoll: 0,
    hL: [0.058, 0.016, 0.115], hR: [-0.058, 0.016, 0.115], fL: [0.05, 0.048, -0.15], fR: [-0.05, 0.048, -0.15],
    // the palms flat on the bough: turned back, the wrist bent back (the fingers forward), the fingers straight
    pronL: 1, pronR: 1, wrL: -1.45, wrR: -1.45, cAL: 0.05, cBL: 0.1, cAR: 0.05, cBR: 0.1,
    eL: [0.25, 0, -1], eR: [-0.25, 0, -1], kL: [0.35, 0.15, 1], kR: [-0.35, 0.15, 1], toeL: 0, toeR: 0,
    tail: { lift: 0.5, curl: -0.28, sway: 0, wave: 0.08, rate: 1.3 },
  };
}
/** On its haunches: the pelvis down on the bough, the trunk up, the feet before it, the hands on its knees. */
function seated() {
  const P = fours();
  Object.assign(P, {
    hip: [0, 0.055, -0.02], pitch: 0.28, bend: 0.12, neck: -0.05, head: [-0.12, 0],
    hL: [0.065, 0.13, 0.12], hR: [-0.065, 0.13, 0.12], fL: [0.05, 0.048, 0.1], fR: [-0.05, 0.048, 0.1],
    pronL: 0.6, pronR: 0.6, wrL: -0.4, wrR: -0.4, cAL: 0.5, cBL: 0.5, cAR: 0.5, cBR: 0.5,
    eL: [0.7, -0.6, -0.3], eR: [-0.7, -0.6, -0.3], kL: [0.5, 1, 0.4], kR: [-0.5, 1, 0.4],
    tail: { lift: -1.35, curl: 0.06, sway: 0.15, wave: 0.04, rate: 0.6 },
  });
  return P;
}

/** The aims for a monkey now. */
export function monkeyPoseOf(m, time = 0) {
  const ph = m.phase ?? 0;
  const anim = m.dead ? 'dead' : m.anim ?? 'sit';
  const t = time + (m.seed ?? 0) * 10;
  let P;
  switch (anim) {
    case 'walk':
    case 'run': {
      P = fours();
      if (anim === 'walk') {
        // the diagonal sequence: left hind, right fore, right hind, left fore
        const duty = MT.walkDuty;
        const lh = stride(ph, duty), rf = stride(ph + 0.75, duty), rh = stride(ph + 0.5, duty), lf = stride(ph + 0.25, duty);
        P.fL = [0.05, 0.048 + 0.04 * lh.lift, -0.15 + 0.13 * lh.z];
        P.fR = [-0.05, 0.048 + 0.04 * rh.lift, -0.15 + 0.13 * rh.z];
        P.hL = [0.058, 0.016 + 0.05 * lf.lift, 0.115 + 0.12 * lf.z];
        P.hR = [-0.058, 0.016 + 0.05 * rf.lift, 0.115 + 0.12 * rf.z];
        P.wrL = -1.45 + 0.9 * lf.lift;
        P.wrR = -1.45 + 0.9 * rf.lift;
        P.toeL = -0.6 * lh.lift;
        P.toeR = -0.6 * rh.lift;
        P.roll = 0.04 * Math.sin(TAU * ph);
        P.twist = 0.06 * Math.sin(TAU * (ph + 0.12));
        P.hip[1] += 0.006 * Math.cos(2 * TAU * ph);
      } else {
        // a bound: the fore pair reach and land, then the hind; the back flexing with it
        const duty = MT.runDuty;
        const lf = stride(ph, duty), rf = stride(ph + 0.92, duty), lh = stride(ph + 0.5, duty), rh = stride(ph + 0.44, duty);
        const g = Math.sin(TAU * (ph + 0.05));
        P.hL = [0.056, 0.016 + 0.08 * lf.lift, 0.13 + 0.2 * lf.z];
        P.hR = [-0.056, 0.016 + 0.08 * rf.lift, 0.13 + 0.2 * rf.z];
        P.fL = [0.05, 0.048 + 0.07 * lh.lift, -0.13 + 0.2 * lh.z];
        P.fR = [-0.05, 0.048 + 0.07 * rh.lift, -0.13 + 0.2 * rh.z];
        P.wrL = -1.45 + 1.1 * lf.lift;
        P.wrR = -1.45 + 1.1 * rf.lift;
        P.toeL = -0.8 * lh.lift;
        P.toeR = -0.8 * rh.lift;
        P.pitch = 1.42 + 0.1 * g;
        P.bend = 0.05 + 0.25 * g;
        P.hip[1] = 0.235 + 0.025 * Math.sin(TAU * (ph + 0.3));
        P.neck = -0.95 - 0.08 * g;
        P.tail = { lift: 0.25, curl: -0.12, sway: 0, wave: 0.15, rate: 3 };
      }
      break;
    }
    case 'climb': {
      // upright against the trunk before it, hand over hand, the feet walking up it
      P = seated();
      const a = Math.sin(TAU * ph), b = Math.sin(TAU * ph + Math.PI);
      Object.assign(P, {
        hip: [0, 0.2, -0.04], pitch: 0.12, bend: 0.1, neck: -0.25, head: [-0.3, 0],
        hL: [0.05, 0.5 + 0.06 * a, 0.075], hR: [-0.05, 0.5 + 0.06 * b, 0.075],
        fL: [0.055, 0.09 + 0.05 * b, 0.07], fR: [-0.055, 0.09 + 0.05 * a, 0.07],
        pronL: 0.1, pronR: 0.1, wrL: 0, wrR: 0, cAL: 1.1, cBL: 1.2, cAR: 1.1, cBR: 1.2,
        eL: [1, -0.4, -0.3], eR: [-1, -0.4, -0.3], kL: [1, 0.5, 0.4], kR: [-1, 0.5, 0.4], toeL: 0.6, toeR: 0.6,
        tail: { lift: -1.45, curl: 0.04, sway: 0.1, wave: 0.06, rate: 1.2 },
      });
      break;
    }
    case 'leap': {
      // stretched out: the arms reaching forward, the legs trailing, the tail out behind
      P = fours();
      Object.assign(P, {
        hip: [0, 0.2, -0.1], pitch: 1.4, bend: -0.1, neck: -0.9, head: [-0.5, 0],
        hL: [0.07, 0.25, 0.36], hR: [-0.07, 0.25, 0.36], fL: [0.05, 0.13, -0.38], fR: [-0.05, 0.13, -0.38],
        pronL: 1, pronR: 1, wrL: -0.6, wrR: -0.6, cAL: 0.2, cBL: 0.3, cAR: 0.2, cBR: 0.3,
        eL: [0.4, -0.5, -0.5], eR: [-0.4, -0.5, -0.5], kL: [0.3, -0.5, -0.3], kR: [-0.3, -0.5, -0.3], toeL: -0.8, toeR: -0.8,
        tail: { lift: 0.1, curl: 0.04, sway: 0, wave: 0.05, rate: 2 },
      });
      break;
    }
    case 'hang': {
      // by its arms from the bough above (m.hold, 0.55 m up), the legs drawn up
      P = seated();
      const k = 0.55;
      Object.assign(P, {
        hip: [0, k - 0.5, -0.01], pitch: 0.05, bend: -0.05, neck: -0.3, head: [-0.25, 0],
        hL: [0.06, k - 0.02, 0.0], hR: [-0.06, k - 0.02, 0.0], fL: [0.06, k - 0.48, 0.12], fR: [-0.06, k - 0.48, 0.12],
        pronL: 0, pronR: 0, wrL: 0, wrR: 0, cAL: 1.3, cBL: 1.3, cAR: 1.3, cBR: 1.3,
        eL: [1, 0, -0.2], eR: [-1, 0, -0.2], kL: [0.4, 0.5, 1], kR: [-0.4, 0.5, 1],
        tail: { lift: -1.4, curl: 0.12, sway: 0.2, wave: 0.15, rate: 2 },
      });
      break;
    }
    case 'eat': {
      P = seated();
      // the right hand from its knee up to its mouth and down again; chewing
      const k = 0.5 + 0.5 * Math.sin(t * 2.2);
      P.hR = [-0.05 + 0.04 * k, 0.13 + 0.25 * k, 0.12 + 0.02 * k];
      P.pronR = 0.6 - 0.5 * k;
      P.wrR = -0.2;
      P.cAR = 1.1;
      P.cBR = 1.1;
      P.eR = [-1, -0.7, -0.1];
      P.head = [0.05 + 0.1 * k, -0.05 * k];
      P.jaw = 0.06 + 0.06 * Math.max(0, Math.sin(t * 9));
      break;
    }
    case 'groom': {
      P = seated();
      // both hands out to the other's coat, parting it and picking; the head bent to them
      const a = Math.sin(t * 3.1), b2 = Math.cos(t * 4.3);
      P.pitch = 0.5;
      P.hL = [0.03 + 0.01 * a, 0.22 + 0.01 * b2, 0.2];
      P.hR = [-0.03 + 0.01 * b2, 0.21 - 0.01 * a, 0.19];
      P.pronL = P.pronR = 0.2;
      P.wrL = P.wrR = -0.2;
      P.cAL = 0.6 + 0.3 * a;
      P.cAR = 0.6 + 0.3 * b2;
      P.head = [0.45, 0.05 * a];
      P.neck = 0.15;
      break;
    }
    case 'groomed': {
      P = seated();
      P.neck = 0.35;
      P.head = [0.5, 0];
      P.bend = 0.25;
      break;
    }
    case 'call': {
      P = seated();
      P.pitch = 0.15;
      P.neck = -0.2;
      P.head = [-0.45, 0];
      P.jaw = 0.12 + 0.1 * Math.max(0, Math.sin(t * 11));
      break;
    }
    case 'alert': {
      P = seated();
      P.pitch = 0.08;
      P.bend = 0;
      P.head = [-0.1, 0.25 * Math.sin(t * 0.9)];
      break;
    }
    case 'dead': {
      P = seated();
      P.rootRoll = 1.45;
      P.hip = [0, 0.08, 0];
      P.pitch = 0.9;
      P.head = [0.3, 0.3];
      P.hL = [0.08, 0.1, 0.2];
      P.hR = [-0.06, 0.08, 0.17];
      P.tail = { lift: -0.1, curl: 0.05, sway: 0.3, wave: 0, rate: 0 };
      break;
    }
    default: {
      // sitting: looking round now and then
      P = seated();
      P.bend += 0.02 * Math.sin(t * 1.3);
      P.head = [P.head[0], 0.35 * Math.sin(t * 0.37)];
    }
  }
  // (sat on the ground, not a bough: the tail laid out behind on it, not hanging down through it)
  if (P.tail.lift < -0.8 && m.troop?.G?.nodes?.[m.node]?.kind === 'foot' && !m.edge) P.tail = { lift: -0.32, curl: 0.06, sway: 0.25, wave: 0.03, rate: 0.6 };
  P.breath = 0.5 + 0.5 * Math.sin(t * 2.6);
  P.tailT = t;
  if (m.look && m.p && anim !== 'dead') {
    const dx = m.look[0] - m.p[0], dz = m.look[2] - m.p[2];
    const yaw = Math.atan2(dx, dz) - (m.yaw ?? 0);
    const a = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -MT.headTurn, MT.headTurn);
    P.head = [P.head[0], P.head[1] * 0.3 + a];
  }
  return P;
}

/** The turn about x of its whole frame (sim/monkeys.js m.pitch: up or down a bough, a leap's arc, a swing): not up a trunk (the pose is upright there). */
export const rootPitch = (m) => (m.dead || m.anim === 'climb' ? 0 : m.anim === 'hang' ? clamp(m.pitch ?? 0, -MT.hangPitchMax, MT.hangPitchMax) : clamp(m.pitch ?? 0, -MT.pitchMax, MT.pitchMax));

/** A pose eased towards another (apePose.js blendPose; the tail's aims too). */
export function blendMonkey(A, B, k) {
  const tA = A.tail, tB = B.tail;
  blendPose(A, B, k);
  if (tA && tB && tA !== tB) {
    for (const key of Object.keys(tB)) tA[key] += (tB[key] - tA[key]) * k;
    A.tail = tA;
  }
  return A;
}

/** The bones' places and turns (MBONES: the apes' solved by apePose.js, then the tail from the pelvis). */
export function solveMonkey(rest, P, out = null) {
  out ??= { pos: MBONES.map(() => [0, 0, 0]), quat: MBONES.map(() => [0, 0, 0, 1]) };
  solvePose(rest, P, out);
  const T = P.tail ?? { lift: 0, curl: 0, sway: 0, wave: 0, rate: 1 };
  const tt = P.tailT ?? 0;
  const pel = MBI.pelvis;
  let q = qmul(QY(T.sway + T.wave * Math.sin(tt * T.rate)), QX(T.lift));
  let p = [0, 0, 0];
  for (let i = 0; i < TAIL.length; i++) {
    const b = MBI[TAIL[i]];
    if (i === 0) {
      const o = [rest[b][0] - rest[pel][0], rest[b][1] - rest[pel][1], rest[b][2] - rest[pel][2]];
      const r = qrot(out.quat[pel], o);
      p = [out.pos[pel][0] + r[0], out.pos[pel][1] + r[1], out.pos[pel][2] + r[2]];
    } else {
      const a = MBI[TAIL[i - 1]];
      const o = [rest[b][0] - rest[a][0], rest[b][1] - rest[a][1], rest[b][2] - rest[a][2]];
      const r = qrot(q, o);
      p = [p[0] + r[0], p[1] + r[1], p[2] + r[2]];
      // (each joint bent on by the curl, the wave running down it a little later at each)
      q = qmul(q, qmul(QX(T.curl), QY(T.wave * 0.6 * Math.sin(tt * T.rate - i * 0.7))));
    }
    out.pos[b][0] = p[0];
    out.pos[b][1] = p[1];
    out.pos[b][2] = p[2];
    out.quat[b][0] = q[0];
    out.quat[b][1] = q[1];
    out.quat[b][2] = q[2];
    out.quat[b][3] = q[3];
  }
  return out;
}

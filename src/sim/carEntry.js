/**
 * Getting into a shaped car step by step (FEAT-328, no three.js): the getting-in clip's phases
 * (rig/rigParts.js car.getIn, parts.rig.json) with his hands, feet and hips on the car's own points
 * (its door's hinge, handles and sill, the door frame and the seat: sim/carDoors.js, sim/carShape.js):
 *
 *   reach   the near hand out to the outside handle (both feet planted outside, beyond the door's sweep)
 *   open    the hand on the handle swinging it open; the door goes where the hand takes it (doorFromHand)
 *   step    a step and a step into the opening, the hand off the handle onto the door frame
 *   leg1    the leg nearest the seat lifted over the sill into the footwell, his hips down and in
 *   sit     his hips down and in onto the seat's edge, his head ducked under the frame, the feet planted
 *   leg2    the other leg lifted over the sill in, his hips across onto the seat, his other hand to the
 *           wheel (a driver) or his lap
 *   close   the outer hand to the inside handle, the door pulled shut by it
 *   settle  the hands to the wheel or the lap: the figure's own seated clip takes over
 *
 * Getting out is the same backwards (the car.getOut clip's phases: reach, open, leg2, stand, leg1, step,
 * close, release): the door pushed open from inside, the outer leg out, up, the other leg out, out of
 * the opening, the door pushed shut by its outside handle. Its numbers are the rig file's
 * (parts.rig.json defaults.carEntry, a rig's `entry` over them).
 *
 *   entryPlan({ D, S, at, kind, drive })  the plan for door D of shape S, the seat at `at` (car frame), or null
 *   entryPlanFor(o)                       the same, kept per door and seat (the world asks every step)
 *   sampleEntry(P, c, t)                  the clip c at t: { phase, k, root, heading, hips, feet, knees, hands,
 *                                         lean, door, w, planted, sit, held } (car frame, y up from the ground;
 *                                         heading: the angle of his front, 0 forward (+x), +π/2 to the car's
 *                                         right (+z)); null if the clip has no such phases
 *   doorFromHand(D, hand, handle)         the door's openness that puts its handle (shut: `handle`) at the hand
 *   frameTop(S, x)                        the door frame's top at x (the roof's edge, down the pillars)
 *   kneeAt(hip, ankle, hint, a, b)        a two-bone leg's knee
 */
import { rigFile } from '../rig/rigFiles.js';
import { lerpKeys } from './carShape.js';
import { doorPoint } from './carDoors.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const fwdOf = (h) => [Math.cos(h), 0, Math.sin(h)];
/** His left for heading h (up × forward). */
const leftOf = (h) => [Math.sin(h), 0, -Math.cos(h)];
const angDiff = (a, b) => {
  let d = b - a;
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  return d;
};

/** The phases of getting in, in order; getting out's, each the getting-in phase it plays backwards. */
export const ENTRY_PHASES = ['reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle'];
export const EXIT_PHASES = { reach: 'settle', open: 'close', leg2: 'leg2', stand: 'sit', leg1: 'leg1', step: 'step', close: 'open', release: 'reach' };

/** The numbers (parts.rig.json defaults.carEntry, a rig's `entry` over them). */
export function entryNumbers(kind = 'car') {
  const f = rigFile('parts');
  const E = f?.defaults?.carEntry ?? null;
  if (!E) return null;
  const own = f.rigs?.[kind]?.entry;
  return own ? { ...E, ...own, body: { ...E.body, ...(own.body ?? {}) } } : E;
}

/** A two-bone leg's knee: thigh a from the hip, shin b to the ankle, bent towards hint. */
export function kneeAt(hip, ankle, hint, a, b) {
  const v = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]];
  const d0 = Math.hypot(v[0], v[1], v[2]);
  const hl = Math.hypot(hint[0], hint[1], hint[2]) || 1;
  if (d0 < 1e-9) return [hip[0] + (hint[0] / hl) * a, hip[1] + (hint[1] / hl) * a, hip[2] + (hint[2] / hl) * a];
  const u = [v[0] / d0, v[1] / d0, v[2] / d0];
  const d = clamp(d0, Math.abs(a - b) + 1e-6, a + b - 1e-6);
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  const hu = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2];
  let p = [hint[0] - hu * u[0], hint[1] - hu * u[1], hint[2] - hu * u[2]];
  let pl = Math.hypot(p[0], p[1], p[2]);
  if (pl < 1e-6) {
    // (any way square to the leg)
    p = Math.abs(u[1]) < 0.9 ? [-u[2], 0, u[0]] : [1, 0, 0];
    pl = Math.hypot(p[0], p[1], p[2]);
  }
  return [0, 1, 2].map((i) => hip[i] + u[i] * along + (p[i] / pl) * h);
}

/** The door frame's top at x: the roof's edge over the cabin, down the windscreen's and the rear pillar's lines. */
export function frameTop(S, x) {
  const g = S.roofLine?.y0 ?? S.H - 0.07;
  const down = (P) => (x - P.top[0]) / (P.foot[0] - P.top[0]);
  if (S.ws && x > S.ws.top[0]) return x >= S.ws.foot[0] ? S.ws.foot[1] : S.ws.top[1] + (S.ws.foot[1] - S.ws.top[1]) * down(S.ws);
  if (S.rear && S.rear.foot[0] < S.rear.top[0] && x < S.rear.top[0]) return x <= S.rear.foot[0] ? S.rear.foot[1] : S.rear.top[1] + (S.rear.foot[1] - S.rear.top[1]) * down(S.rear);
  return g;
}

/** The openness of door D that puts its handle (the point `handle`, shut) where the hand is: the door goes with the hand. */
export function doorFromHand(D, hand, handle = D.handle) {
  if (D.type === 'slide') return clamp((handle[0] - hand[0]) / D.open, 0, 1);
  const a0 = Math.atan2(handle[2] - D.hinge[2], handle[0] - D.hinge[0]);
  const a1 = Math.atan2(hand[2] - D.hinge[2], hand[0] - D.hinge[0]);
  // (doorPoint turns it by side·open·u about y: its angle in the x–z plane goes down by that)
  return clamp((-angDiff(a0, a1) * D.side) / D.open, 0, 1);
}

/** Along a path of points, k 0..1 of its length. */
function along(Pts, k) {
  const L = [];
  let tot = 0;
  for (let i = 1; i < Pts.length; i++) tot += L[i - 1] = dist(Pts[i - 1], Pts[i]);
  if (!(tot > 1e-9)) return Pts[Pts.length - 1].slice();
  let s = clamp(k, 0, 1) * tot;
  for (let i = 1; i < Pts.length; i++) {
    if (s <= L[i - 1] || i === Pts.length - 1) return lerp(Pts[i - 1], Pts[i], L[i - 1] > 0 ? clamp(s / L[i - 1], 0, 1) : 1);
    s -= L[i - 1];
  }
  return Pts[Pts.length - 1].slice();
}

/**
 * The plan for getting in at door D (sim/carDoors.js) of shape S to the seat at `at` (car frame): the
 * places he stands, his hips' and his feet's key points, which hand does what. null without a door or numbers.
 */
export function entryPlan({ D, S, at, kind = 'car', drive = false }) {
  const E = entryNumbers(kind);
  if (!D || !S || !at || !E) return null;
  const s = D.side, B = E.body;
  const hwAt = (x) => lerpKeys(S.hw, x);
  const ank = B.ankle;
  // (opened no further than his hand reaches its inside handle seated, to pull it shut again)
  const closeSide = D.side < 0 ? 'L' : 'R';
  const shSeat = shoulderAt({ E }, [at[0] + E.seatHips[0], at[1] + E.seatHips[1], at[2]], 0, 0, closeSide);
  let uOpen = clamp((D.type === 'slide' ? E.openSlide : E.openTo) ?? 1, 0.2, 1);
  while (uOpen > 0.4 && dist(doorPoint(D, D.inside, uOpen), shSeat) > B.reach) uOpen -= 0.01;
  // (pulled shut, the hand goes with it while it is in his reach; the rest of the way (a long slide run
  // forward past him) is the door's own: uHold the least openness his hand is on it at)
  let uHold = 0;
  while (uHold < uOpen && dist(doorPoint(D, D.inside, uHold), shSeat) > B.reach) uHold += 0.01;
  // A: outside, beyond the door's sweep, facing the handle's way; the door swung open from there
  let A;
  if (D.type === 'hinge') {
    const R = D.x1 - D.x0 + E.outside.beyond, phi = D.open * uOpen * E.outside.at;
    A = [D.hinge[0] - R * Math.cos(phi), 0, D.hinge[2] + s * R * Math.sin(phi)];
  } else {
    const hm = doorPoint(D, D.handle, uOpen * 0.5);
    A = [hm[0], 0, s * (Math.abs(hm[2]) + E.outside.slide)];
  }
  const hMid = doorPoint(D, D.handle, uOpen * 0.5);
  const hA = Math.atan2(hMid[2] - A[2], hMid[0] - A[0]);
  // the near hand: on the handle's side of him
  const toH = [D.handle[0] - A[0], 0, D.handle[2] - A[2]];
  const lA = leftOf(hA);
  const near = lA[0] * toH[0] + lA[2] * toH[2] > 0 ? 'L' : 'R';
  const other = near === 'L' ? 'R' : 'L';
  // the hand that pulls the door shut seated: the one on the door's side (facing forward, his left is −z)
  const closeHand = s < 0 ? 'L' : 'R';
  const seatHand = closeHand === 'L' ? 'R' : 'L';
  // Bp: in the opening, by the seat, a little out from the skin, turned out from straight ahead
  // (a slide's opening: the part of it the door has slid back from)
  const x0 = D.type === 'slide' ? Math.max(D.x0, D.x1 - D.open * uOpen) : D.x0;
  const xB = clamp(at[0] - E.opening.back, x0 + E.opening.edge, D.x1 - 0.35);
  const Bp = [xB, 0, s * (hwAt(xB) + E.opening.out)];
  const hB = s * E.opening.turn;
  const lB = leftOf(hB);
  // (his inner foot at the opening: the one towards the car's middle)
  const inner = lB[2] * -s > 0 ? 'L' : 'R';
  const outer = inner === 'L' ? 'R' : 'L';
  const sgn = (side, l) => (side === 'L' ? 1 : -1) * l;
  const footAt = (p, h, side) => add([p[0], ank, p[2]], leftOf(h), sgn(side, B.hipW / 2));
  // seated (heading 0: his left is −z)
  const seatHips = [at[0] + E.seatHips[0], at[1] + E.seatHips[1], at[2]];
  const seatFoot = (side) => [at[0] + E.seatFeet[0], at[1] + E.seatFeet[1], at[2] - sgn(side, E.seatFeet[2])];
  const seatRoot = [at[0], at[1] - E.seatDrop, at[2]];
  const H = {
    A: [A[0], B.stand, A[2]],
    B: [Bp[0], B.stand, Bp[2]],
    L: [Bp[0] + (E.legIn[2] ?? 0), Math.max(B.stand - E.legIn[0], seatHips[1] + 0.12), Bp[2] - s * E.legIn[1]],
    E: null,
    S: seatHips,
  };
  const F = {
    A: { L: footAt(A, hA, 'L'), R: footAt(A, hA, 'R') },
    B: { L: footAt(Bp, hB, 'L'), R: footAt(Bp, hB, 'R') },
    S: { L: seatFoot('L'), R: seatFoot('R') },
  };
  // (his hips on the seat's edge: far enough out that his outer foot, still outside on the ground, is in his leg's reach)
  const legs = B.thigh + B.shin - 0.01;
  // (in through the opening: a seat behind it (a van's box behind its sliding door) is slid back to inside)
  const xE = clamp(seatHips[0], x0 + 0.25, D.x1 - 0.25), hwE = hwAt(xE);
  for (let e = E.seatEdge; ; e += 0.02) {
    H.E = [xE, seatHips[1], at[2] + s * e];
    const hipOut = add(H.E, leftOf(0), sgn(outer, B.hipW / 2));
    if (dist(hipOut, F.B[outer]) <= legs || s * H.E[2] > hwE - 0.2) break;
  }
  // the sill: a foot over it at the skin, from outside to inside (x: where it crosses, within the opening)
  const sillY = D.y0 + E.sillClear + ank;
  const overSill = (from, to) => {
    const x = clamp((from[0] + to[0]) / 2, x0 + 0.15, D.x1 - 0.15);
    const hw = hwAt(x);
    return [
      from,
      [from[0], Math.max(from[1], sillY), from[2]],
      [x, sillY, s * (hw + 0.1)],
      [x, sillY, s * (hw - D.depth - 0.1)],
      [to[0], Math.max(to[1], sillY), to[2]],
      to,
    ];
  };
  const rail = (() => {
    const x = clamp(at[0] + E.rail[0], D.x0 + 0.1, D.x1 - 0.1);
    return [x, Math.min(frameTop(S, x) + E.rail[1], Math.max(B.stand, seatHips[1]) + (E.rail[3] ?? 0.8)), s * (hwAt(x) - E.rail[2])];
  })();
  const seatPt = (which, side) => {
    const N = which === 'wheel' ? E.wheel : E.lap;
    return [seatRoot[0] + N[0], seatRoot[1] + N[1], seatRoot[2] - sgn(side, N[2])];
  };
  const hold = drive ? 'wheel' : 'lap';
  // (the steps from A into the opening: as many as his stride needs, the inner foot first)
  // (each foot's move no longer than his stride: the feet never further apart than it)
  const steps = 2 * Math.max(1, Math.ceil(Math.hypot(Bp[0] - A[0], Bp[2] - A[2]) / B.stride));
  return {
    steps, uHold,
    D, S, at, E, kind, drive, s, uOpen, A, Bp, hA, hB, near, other, closeHand, seatHand, inner, outer, H, F, overSill, rail, seatPt, hold, seatRoot,
    legs: [B.thigh, B.shin],
  };
}

const PLANS = new WeakMap();
/** entryPlan, kept per door (sim/carDoors.js keeps a shape's doors) and seat. */
export function entryPlanFor(o) {
  if (!o?.D) return null;
  let M = PLANS.get(o.D);
  if (!M) PLANS.set(o.D, (M = new Map()));
  const key = `${o.at?.join(',')}|${o.kind ?? 'car'}|${o.drive ? 1 : 0}`;
  if (!M.has(key)) M.set(key, entryPlan(o));
  return M.get(key);
}

/**
 * The top of his head (crown) and its middle (head) over hip joints p at heading h, his back bent forward by
 * lean (rad; − back) as the figure bends it (operator/rig.js applyIKPose: the spine by a share of it, the
 * chest by the rest): the rig file's body.torso [hips to the spine's bend, spine to chest, chest to crown].
 */
export function headAt(P, p, h, lean) {
  const [a, b, c] = P.E.body.torso, k = P.E.body.bend ?? 0.45;
  const f = fwdOf(h);
  const l1 = lean * k, l2 = lean;
  const fw = b * Math.sin(l1) + c * Math.sin(l2), up = a + b * Math.cos(l1) + c * Math.cos(l2);
  const fh = b * Math.sin(l1) + (c - 0.12) * Math.sin(l2), uh = a + b * Math.cos(l1) + (c - 0.12) * Math.cos(l2);
  return { crown: [p[0] + f[0] * fw, p[1] + up, p[2] + f[2] * fw], head: [p[0] + f[0] * fh, p[1] + uh, p[2] + f[2] * fh] };
}

/** How far he bends forward (rad) at hips p, heading h, so his head clears the door frame (0 well outside it). */
function duckFor(P, p, h) {
  const { S, E, s } = P;
  const hw = lerpKeys(S.hw, p[0]);
  // (only near the opening: faded in from 35 cm out from the skin, full 15 cm out, his hips going in)
  const near = clamp((hw + 0.35 - s * p[2]) / 0.2, 0, 1);
  if (!(near > 0)) return 0;
  for (let l = 0; l <= E.duckMax + 1e-9; l += 0.02) {
    const { crown } = headAt(P, p, h, l);
    if (crown[1] <= frameTop(S, crown[0]) - E.headClear) return l * near;
  }
  return E.duckMax * near;
}

/** His shoulder (side 'L' | 'R') over hips p at heading h, leant forward by lean. */
export function shoulderAt(P, p, h, lean, side) {
  const [o, up] = P.E.body.shoulder;
  const l = leftOf(h), f = fwdOf(h), lo = side === 'L' ? o : -o;
  const a = Math.max(0, lean);
  return [p[0] + l[0] * lo + f[0] * up * Math.sin(a), p[1] + up * Math.cos(a), p[2] + l[2] * lo + f[2] * up * Math.sin(a)];
}

/** A free hand by his side (hips p, heading h). */
function restHand(P, p, h, side) {
  const R = P.E.rest;
  const l = leftOf(h), f = fwdOf(h);
  return [p[0] + l[0] * (side === 'L' ? R[0] : -R[0]) + f[0] * R[2], p[1] + R[1], p[2] + l[2] * (side === 'L' ? R[0] : -R[0]) + f[2] * R[2]];
}

/**
 * The body at getting-in phase `ph`, k 0..1 through it (car frame; see sampleEntry). Feet planted unless
 * the phase moves them; the door's openness from the hand on its handle.
 */
export function entryAt(P, ph, k, o = {}) {
  const { D, E, F, H, s, uOpen, near, other, closeHand, seatHand, inner, outer, hold } = P;
  // (getting in, a sliding door whose last run is out of his reach seated: pulled to that and let run on, slideRun)
  const run = !o.out && o.dur > 0 ? slideRun(P) : null;
  const K = smooth(k);
  let hips, heading, feet = { L: null, R: null }, hands = { L: null, R: null }, door = 0, w = { hands: 1, feet: 1, seat: 1 }, lean = 0;
  let held = null; // ('outside' | 'inside': a hand on the door's handle, moving it)
  const planted = { L: true, R: true };
  const lean0 = 0.12;
  const swing = (from, to, kk) => {
    // (a step: the foot lifted off the ground and put down again)
    const p = lerp(from, to, smooth(kk));
    p[1] += E.step * Math.sin(Math.PI * clamp(kk, 0, 1));
    return p;
  };
  if (ph === 'reach' || ph === 'open') {
    hips = H.A.slice();
    heading = P.hA;
    feet = { L: F.A.L, R: F.A.R };
    lean = ph === 'reach' ? lean0 * K : lean0;
    if (ph === 'reach') {
      w = { hands: K, feet: K, seat: K };
      hands[near] = lerp(restHand(P, hips, heading, near), D.handle, K);
      if (k >= 1) held = 'outside';
    } else {
      hands[near] = doorPoint(D, D.handle, uOpen * K);
      door = doorFromHand(D, hands[near]);
      held = 'outside';
    }
    hands[other] = restHand(P, hips, heading, other);
  } else if (ph === 'step') {
    door = uOpen;
    heading = P.hA + angDiff(P.hA, P.hB) * K;
    // step by step, the inner foot first: each foot from where it was put down to its next place
    const n = P.steps, j = Math.min(n - 1, Math.floor(k * n)), kk = k * n - j;
    const moves = { [inner]: Math.ceil(n / 2), [outer]: Math.floor(n / 2) };
    for (const X of [inner, outer]) {
      const first = X === inner ? 0 : 1;
      const done = j < first ? 0 : Math.floor((j - first) / 2) + ((j - first) % 2 === 0 ? 0 : 1);
      const moving = j >= first && (j - first) % 2 === 0;
      const plant = (m) => lerp(F.A[X], F.B[X], Math.min(1, m / moves[X]));
      feet[X] = moving ? swing(plant(done), plant(done + 1), kk) : plant(done);
      planted[X] = !moving || kk <= 0 || kk >= 1;
    }
    // (his hips over his feet, a little lower as each step goes)
    hips = [(feet.L[0] + feet.R[0]) / 2, H.A[1] - 0.04 * Math.sin(Math.PI * kk), (feet.L[2] + feet.R[2]) / 2];
    lean = lean0;
    const handle = doorPoint(D, D.handle, uOpen);
    const letGo = clamp(k / 0.25, 0, 1);
    if (letGo < 1) held = 'outside';
    hands[near] = letGo < 1 ? handle : lerp(handle, P.rail, smooth((k - 0.25) / 0.6));
    hands[other] = restHand(P, hips, heading, other);
  } else if (ph === 'leg1' || ph === 'sit' || ph === 'leg2') {
    door = uOpen;
    if (ph === 'leg1') {
      // (down first, then in and forward: his head low before it comes under the door frame)
      const down = smooth(k / 0.6), inw = smooth((k - 0.3) / 0.7);
      hips = [H.B[0] + (H.L[0] - H.B[0]) * inw, H.B[1] + (H.L[1] - H.B[1]) * down, H.B[2] + (H.L[2] - H.B[2]) * inw];
      heading = P.hB;
      feet[outer] = F.B[outer];
      feet[inner] = along(P.overSill(F.B[inner], F.S[inner]), K);
      planted[inner] = k <= 0 || k >= 1;
    } else if (ph === 'sit') {
      hips = lerp(H.L, H.E, K);
      heading = P.hB * (1 - 0.5 * K);
      feet = { [outer]: F.B[outer], [inner]: F.S[inner] };
    } else {
      hips = lerp(H.E, H.S, K);
      heading = P.hB * 0.5 * (1 - K);
      feet[inner] = F.S[inner];
      feet[outer] = along(P.overSill(F.B[outer], F.S[outer]), K);
      planted[outer] = k <= 0 || k >= 1;
    }
    // (leant forward as he goes in, as far as his head needs under the frame; back against the seat in it)
    const back = ph === 'leg2' ? -E.recline * K : 0;
    lean = Math.max(ph === 'leg1' ? lean0 * (1 - K) : 0, duckFor(P, hips, heading)) + back;
    hands[near] = ph === 'leg2' && near === seatHand ? lerp(P.rail, P.seatPt(hold, seatHand), K) : P.rail;
    const free = near === 'L' ? 'R' : 'L';
    hands[free] = restHand(P, hips, heading, free);
    if (ph === 'leg2' && free === seatHand) hands[free] = lerp(restHand(P, hips, heading, free), P.seatPt(hold, seatHand), K);
  } else {
    // close, settle: seated
    hips = H.S.slice();
    heading = 0;
    feet = { L: F.S.L, R: F.S.R };
    lean = -E.recline;
    hands[seatHand] = P.seatPt(hold, seatHand);
    const rest = near === closeHand ? P.rail : restHand(P, hips, heading, closeHand);
    if (ph === 'close') {
      const inside0 = doorPoint(D, D.inside, uOpen);
      if (k < 0.35) {
        hands[closeHand] = lerp(rest, inside0, smooth(k / 0.35));
        door = uOpen;
      } else if (run) {
        // (pulled from the open to the last of his reach, his hand's speed there the door's own to the latch)
        const sg = (k - 0.35) / 0.65, g = Math.min(3, (run.v * sg0(o.dur)) / run.dh);
        const f = -2 * sg ** 3 + 3 * sg ** 2 + g * (sg ** 3 - sg ** 2);
        hands[closeHand] = doorPoint(D, D.inside, uOpen - (uOpen - P.uHold) * f);
        door = doorFromHand(D, hands[closeHand], D.inside);
        held = 'inside';
      } else {
        const u = uOpen * (1 - smooth((k - 0.35) / 0.65));
        hands[closeHand] = doorPoint(D, D.inside, Math.max(u, P.uHold));
        door = u >= P.uHold ? doorFromHand(D, hands[closeHand], D.inside) : u;
        if (u >= P.uHold) held = 'inside';
      }
    } else {
      hands[closeHand] = lerp(doorPoint(D, D.inside, P.uHold), P.seatPt(hold, closeHand), K);
      w = { hands: 1 - K, feet: 1 - K, seat: 1 - K };
      // (the sliding door running on by itself to the latch: by the clip's end at the latest)
      if (run) door = Math.min(run.at(k * o.dur), P.uHold * (1 - k));
    }
  }
  // his root: under his hips standing, the seat's root seated (sim/cars.js placeAboard's)
  const B = E.body;
  // (on his feet until the first leg goes in; then as far down from standing to the seat as his hips are)
  const standing = ph === 'reach' || ph === 'open' || ph === 'step';
  const sit = standing ? 0 : clamp((B.stand - hips[1]) / (B.stand - H_S(P)[1] || 1), 0, 1);
  const f = fwdOf(heading);
  const root = [hips[0] - f[0] * E.seatHips[0] * sit, (P.seatRoot[1]) * sit, hips[2] - f[2] * E.seatHips[0] * sit];
  // his hip joints, knees (bent forward and up; the outer one out over the sill seated with that foot outside)
  const l = leftOf(heading);
  const hipJ = { L: add(hips, l, B.hipW / 2), R: add(hips, l, -B.hipW / 2) };
  const knees = {};
  for (const sd of ['L', 'R']) {
    // (standing at the opening his knees forward and in, clear of the open door; seated with that foot outside, out over the sill)
    const out = sd === outer && (ph === 'sit' || ph === 'leg2') ? [0, 0, s * 0.5] : ph === 'leg1' || ph === 'step' ? [0, 0, -s * 0.4] : [0, 0, 0];
    const hint = [f[0] + out[0], 0.6, f[2] + out[2]];
    knees[sd] = kneeAt(hipJ[sd], feet[sd], hint, B.thigh, B.shin);
  }
  // (leaning out to a handle his arm alone does not reach: only for the door's handles, not the frame or the wheel)
  const reach = ph === 'reach' || ph === 'open' || ph === 'close' || (ph === 'step' && held != null);
  return { phase: ph, k, root, heading, hips, hipJ, feet, knees, hands, lean, door, w, planted, sit, held, reach };
}
const H_S = (P) => P.H.S;
/** The share of the close phase his hand pulls the door in (after reaching the inside handle: entryAt's 0.35). */
const sg0 = (dur) => 0.65 * dur;

/**
 * A sliding door's last run shut, out of his reach seated (P.uHold > 0), as a real one's: let go of at uHold with
 * the speed v (m/s) that carries it on, slowing by drag to the latch at latch m/s (parts.rig.json carEntry.slideRun).
 * { v, dh (m his hand pulls it), dc (m it runs on its own), tau (s of its own run), at(t) (its openness t s after
 * he lets go) }, or null (a hinged door, or one he pulls shut all the way).
 */
export function slideRun(P) {
  const { D, E, uOpen, uHold } = P;
  const R = E.slideRun;
  if (!R || D.type !== 'slide' || !(uHold > 1e-3)) return null;
  const dc = uHold * D.open, dh = Math.max(1e-3, (uOpen - uHold) * D.open);
  const drag = Math.max(0, R.drag ?? 0), latch = Math.max(0, R.latch ?? 0);
  const v = Math.sqrt(latch * latch + 2 * drag * dc);
  const tau = drag > 0 ? (v - latch) / drag : dc / Math.max(v, 1e-3);
  const at = (t) => (t >= tau ? 0 : Math.max(0, uHold - (v * t - 0.5 * drag * t * t) / D.open));
  return { v, dh, dc, drag, latch, tau, at };
}

/**
 * Clip c (a getting-in or -out clip with ENTRY_PHASES or EXIT_PHASES named) at t: the body (entryAt),
 * getting out each phase its getting-in one backwards. null: the clip has no such phases.
 */
export function sampleEntry(P, c, t) {
  const Ph = c?.phases;
  if (!P || !Ph?.length) return null;
  const out = c.end === 'out';
  let i = 0;
  while (i + 1 < Ph.length && Ph[i + 1][0] <= t + 1e-9) i++;
  const t0 = Ph[i][0], t1 = i + 1 < Ph.length ? Ph[i + 1][0] : c.length;
  const name = Ph[i][1];
  const ph = out ? EXIT_PHASES[name] : ENTRY_PHASES.includes(name) ? name : null;
  if (!ph) return null;
  const k = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 1;
  const S = entryAt(P, ph, out ? 1 - k : k, { dur: t1 - t0, out });
  S.clipPhase = name;
  return S;
}
/** Does clip c play by the phases (sampleEntry)? */
export const phasedClip = (c) => !!c?.phases?.length && c.phases.every(([, n]) => (c.end === 'out' ? n in EXIT_PHASES : ENTRY_PHASES.includes(n)));

import { PhysicsWorld, Box, Compound, ConvexHull } from '../physics/index.js';
import { createRagdoll, rigRagdoll } from '../physics/ragdoll.js';
import { BallJoint } from '../physics/joints.js';
import { vehicleCollider } from '../physics/vehicleCore.js';
import { qmul, qaxis, qrot } from '../physics/math.js';
import { carToWorld, carRot } from './carPhysics.js';
import { windscreenOf, windscreenPoint } from './crashGlass.js';
import { crushAll, dimsOf } from './crashDeform.js';
import { blow, graze, outcome, injuryList, dashInjuries, PART_MASS } from './injury.js';
import { zonePhysics } from './timeZones.js';
import { waterForces } from './waterBody.js';
import { groundAt } from './ground.js';
import { startFlung, BODY as POINT } from '../ai/thrown.js';
import { flungHit, applyHarm, holdBody, restoreBody, FLUNG } from './flung.js';

/**
 * A man's body thrown by the sim as an articulated ragdoll (physics/ragdoll.js: his pelvis, torso,
 * head, upper and fore arms, thighs and shins, capsules held by joints with limits: the hips, the
 * shoulders, the spine and the neck balls in a cone, the elbows and knees hinges), in a physics
 * world of the sim's own (sim/simulation.js steps it): the voxel world as the vehicles meet it
 * (physics/vehicleCore.js vehicleCollider: the ground, a wall; not the cars' own voxels) and the
 * car he was in as a kinematic body of its cabin (carHull: the floor, the seats, the dash, the
 * steering wheel, the doors, the roof, the windscreen's frame, the bonnet), moved as the car moves.
 *
 * Out through a windscreen (sim/occupants.js eject; throwBody): an unbelted man in a hard frontal
 * crash is, at the end of its pulse, on his way out through the windscreen (his knees met the knee
 * bolster, his chest folded the wheel, his body pivoted up over the dash, his head burst the glass:
 * those blows are done to him), every part still moving at what it kept of the car's Δv against
 * the car (the car stopped, he goes on). From there nothing but physics: out through the opening
 * (its frame, the A-pillars and the top rail, catching what meets them), over the bonnet, into what
 * the car hit, down onto the ground, tumbling, sliding and rolling to rest by friction, his limbs
 * swinging by their own inertia within their joints' limits. The glass is torn open where his head
 * goes into it (sim/crashGlass.js windscreenThrough: c.windscreenOpening) and he goes out through
 * the hole; the cabin's frame round it and the bonnet are as the crash left them (sim/crashDeform.js
 * crushAll: the nose stoved in, the pillars pushed back).
 *
 * Each contact is on a part (the physics world's impacts: the part's body, the speed it closed at,
 * the impulse): sim/injury.js turns it into that part's injuries (the head, the neck, the chest,
 * the pelvis, the femurs, the tibias, the arms), and sliding along the ground grazes the skin. His
 * state follows (outcome: dead, critical, serious...): dead, he goes on as a dead body; at rest, a
 * man critically hurt lies where he came to rest, stirring weakly now and then (a hand, his head);
 * one less hurt gets up after a while.
 *
 * What the rest of the sim and the drawing see (plain data on the man): m.body = { bones: { bone:
 * { p, q } } (each part's bone frame in the world: the rig's rest pose is the identity, as
 * render/enemies.js and operator/ragdoll.js pose a figure), t, still, state }, m.p under his
 * pelvis, m.injuries (sim/injury.js). The physics stays in a WeakMap by the world (a scene saved or
 * cloned carries none of it).
 *
 *   throwBody(sim, m, { car, seat, dv, onGlass }) → the body (m.body)
 *   jointsAt(sim, m, { c, v, spin, tilt, yaw })   a flung man in the open taken over (sim/flung.js's hand-off)
 *   stepThrownBodies(sim, dt)                     every simulation step (once a step; cheap with none)
 *
 * The jointed body of sim/flung.js (PLAN3 EK): its impacts go through flung.js flungHit (the one
 * rule of harm); one in the open (E.open: blasted, thrown, knocked off near the camera) keeps his
 * point record (m.thrown, tier 'joints') where its pelvis is, its walls and landings counted on it,
 * and come to rest hands him back to it lying (sim/flung.js standUp gets him up); a crash victim at
 * rest, not dead nor critically hurt, is handed to the same lying record (up after RAG.upAfter s).
 */

/** The operator rig's rest bone positions (operator/rig.js REST, its feet at the origin, facing +z; test/bodyRagdoll.test.js keeps them the same; the wrists moved back with WP-HANDS3's longer palm). */
export const REST = {
  hips: [0, 0.97, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.47, 0.005], head: [0, 1.6, 0.01],
  upperArmR: [-0.215, 1.42, 0.01], foreArmR: [-0.3488, 1.1831, 0.1102], handR: [-0.1373, 1.2288, 0.2481],
  upperArmL: [0.215, 1.42, 0.02], foreArmL: [0.2717, 1.1591, 0.1333], handL: [0.0743, 1.051, 0.2823],
  thighR: [-0.1, 0.95, 0], shinR: [-0.115, 0.52, 0.045], footR: [-0.125, 0.1, 0],
  thighL: [0.1, 0.95, 0], shinL: [0.115, 0.52, 0.045], footL: [0.125, 0.1, 0],
};
/** His ragdoll: the human rig file's (human.rig.json ragdoll, FEAT-203), built on these rest positions. */
export const BODY_SPEC = rigRagdoll('human');
/** The world's settings; a body at rest (every part slower than restSpeed for restTime s, or after maxAge s). */
export const RAG = { mass: 80, substeps: 4, iterations: 10, fixedDt: 1 / 60, restSpeed: 0.15, restTime: 1, maxAge: 15, upAfter: 6 };
/**
 * Ramping: the car's nose dives as it stops (its tail up) and the cushion tips him forward and up
 * off it: his speed against the car takes RAMP.up + RAMP.k·Δv m/s upwards too.
 */
export const RAMP = { up: 1.5, k: 0.12 };
/** Tearing through the windscreen takes `slows` m/s off his head (laminated: it bulges, then tears). */
export const WINDSCREEN = { slows: 2 };
/**
 * Postures (rad, each bone's turn about his left-right axis from the rig's rest pose; + pitches
 * forward) and where his hips are (car frame). SEATED: his back against the seat back, the thighs
 * forward, the shins down to the pedals. THROUGH: the end of an unbelted man's crash pulse, going
 * out through the windscreen: his hips up on the dash's top (moved in towards the middle of the
 * glass, `inward` of his seat's offset), his chest and head out over the cowl, his arms flung
 * forward, his legs trailing back over the seat; keep: the share of the Δv each part still has
 * against the car (the dash stopped the legs first).
 */
export const SEATED = { pelvis: -0.35, spine: -0.3, neck: -0.1, thigh: -1.4, shin: -0.3, upperArm: -0.15, foreArm: -0.15, hipsAt: (c, s) => [s.at[0] - 0.02, s.at[1] + 0.15, s.at[2]] };
export const THROUGH = {
  pelvis: 0.9, spine: 1.15, neck: 0.95, thigh: 1.2, shin: 1.6, upperArm: 1.4, foreArm: 1.6, inward: 0.55,
  hipsAt: (c, s) => {
    const K = cabinOf(c);
    // (in line with the hole in the glass where it is: sim/crashGlass.js c.windscreenOpening)
    const z = c.windscreenOpening?.open ? c.windscreenOpening.at[2] : s.at[2] * THROUGH.inward;
    return [K.cowl[0] - 0.3, K.cowl[1] - 0.03 + 0.16, z];
  },
  keep: { spine: 0.92, neck: 0.95, upperArm: 0.95, foreArm: 0.97, hips: 0.85, thigh: 0.75, shin: 0.7 },
  tumble: 0.35, // rad/s of forward pitch per m/s of Δv (his legs stopped by the dash, his body going on over it)
};

const STATE = new WeakMap();
const X = [1, 0, 0], Y = [0, 1, 0];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);

/** A car's turn as a quaternion (sim/carPhysics.js carRot: Ry(yaw)·Rz(pitch)·Rx(roll)). */
export function carQuat(c) {
  const qy = qaxis([0, 0, 0, 1], Y, c.yaw ?? 0), qz = qaxis([0, 0, 0, 1], [0, 0, 1], c.pitch ?? 0), qx = qaxis([0, 0, 0, 1], X, c.roll ?? 0);
  return qmul([0, 0, 0, 1], qmul([0, 0, 0, 1], qy, qz), qx);
}
/** A figure's turn in a car (his +z along its +x): the car's, then a quarter turn about its up. */
const figQuat = (c) => qmul([0, 0, 0, 1], carQuat(c), qaxis([0, 0, 0, 1], Y, Math.PI / 2));

const stepped = new WeakMap(); // (the bodies' physics stepped once a simulation step: sim/flung.js and sim/occupants.js both call)

/** The world of bodies of a sim's world: its physics, its collider, the bodies in it. */
function stateOf(sim) {
  const w = sim.world;
  let S = STATE.get(w);
  if (S) return S;
  const grid = w.mat && w.nx ? vehicleCollider(w, { edges: false }) : null;
  const pw = new PhysicsWorld({ collider: grid, substeps: RAG.substeps, iterations: RAG.iterations, fixedDt: RAG.fixedDt, minImpactSpeed: 1, seed: 11, timing: false, sleep: { linear: 0.08, angular: 0.15, time: 0.6 } });
  // (no voxel world, a test's: flat ground at y = 0)
  if (!grid) pw.createBody({ type: 'static', shape: new Box(500, 0.5, 500), position: [0, -0.5, 0], material: 'soil' });
  S = { pw, grid, list: [], hits: [], acc: 0 };
  pw.onImpact((ev) => S.hits.push(ev));
  STATE.set(w, S);
  return S;
}

/**
 * A car's cabin in its own frame (x forward, y up from its ground, z to its right): where the
 * windscreen runs (from its foot at the cowl to its top at the roof's front), the roof, the floor,
 * the dash, the bonnet, the doors' inside. The windscreen's lines are sim/crashGlass.js's; the rest
 * of the luxury SUV's from its body lines (rig/suvMesh.js BODY: test/bodyRagdoll.test.js checks
 * them); a car's from its size (library/models/car.json).
 */
export function cabinOf(c) {
  const S = c.spec ?? {};
  const G = windscreenOf(c); // (the pane's foot and top, as sim/crashGlass.js has them)
  if (S.dyn === 'multibody' || c.kind === 'suv') {
    return { cowl: G.foot.slice(), header: G.top.slice(), roof: 1.67, rear: -2.2, floor: 0.24, half: 0.86, halfRoof: 0.68, halfOut: 0.97, front: 2.42, bonnet: 0.98, dash: 0.78, dashLow: 0.84, knee: 0.74, kneeLow: 0.6 };
  }
  const L = S.L ?? 4.2, W = S.W ?? 1.8, H = S.H ?? 1.45;
  return { cowl: G.foot.slice(), header: G.top.slice(), roof: H, rear: -0.3 * L, floor: 0.14, half: W / 2 - 0.11, halfRoof: W / 2 - 0.2, halfOut: W / 2 - 0.03, front: L / 2 - 0.05, bonnet: 0.86, dash: 0.2 * L - 0.04, dashLow: 0.7, knee: 0.2 * L - 0.08, kneeLow: 0.48 };
}

/** The cabin as boxes (car frame): [{ c: centre, h: half sizes, rz: turn about z }]; wheel: false without the steering wheel (his chest has folded its column). */
export function cabinBoxes(c, { wheel = true } = {}) {
  const K = cabinOf(c);
  const B = [];
  const box = (x0, x1, y0, y1, z0, z1, rz = 0) => B.push({ c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h: [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2], rz });
  const [gx0, gy0] = K.cowl, [gx1, gy1] = K.header;
  box(K.rear, gx0, K.floor - 0.12, K.floor, -K.half, K.half); // the floor
  box(K.dash, gx0 + 0.05, K.dashLow, gy0 - 0.03, -K.half, K.half); // the dash
  box(K.knee, gx0 + 0.05, K.kneeLow, K.dashLow, -K.half, K.half); // the knee bolster under it (where the knees meet it, his shins and feet go under)
  box(gx0, K.front, 0.5, K.bonnet, -K.halfOut, K.halfOut); // the bonnet
  box(K.rear, gx1 + 0.05, K.roof, K.roof + 0.1, -K.halfRoof - 0.12, K.halfRoof + 0.12); // the roof
  box(gx1 - 0.08, gx1 + 0.1, gy1 - 0.02, K.roof + 0.05, -K.halfRoof - 0.12, K.halfRoof + 0.12); // the windscreen's top rail
  for (const s of [-1, 1]) {
    // the A-pillars along the windscreen's sides; the doors' inside
    const zp = s * ((K.half + K.halfRoof) / 2 + 0.04), L = Math.hypot(gx1 - gx0, gy1 - gy0);
    B.push({ c: [(gx0 + gx1) / 2, (gy0 + gy1) / 2, zp], h: [L / 2 + 0.05, 0.05, 0.07], rz: Math.atan2(gy1 - gy0, gx1 - gx0) });
    box(K.rear, gx0, K.floor, K.roof, s * K.half, s * (K.half + 0.12));
  }
  for (const st of c.seats ?? []) {
    const [x, y, z] = st.at;
    box(x - 0.27, x + 0.25, K.floor, y - 0.02, z - 0.25, z + 0.25); // the cushion
    // the back, tilted back
    B.push({ c: [x - 0.36, y + 0.36, z], h: [0.06, 0.38, 0.25], rz: 0.2 });
    // the steering wheel on its column, before the driver's chest
    if (st.drive && wheel) B.push({ c: [x + 0.48, y + 0.42, z], h: [0.03, 0.18, 0.18], rz: -0.45 });
  }
  return B;
}

/** The cabin as a kinematic body (steel) in a physics world, at the car's pose. */
function carHull(pw, c, o = {}) {
  const hits = c.wreck?.hits ?? [];
  const dims = dimsOf(c);
  const kids = cabinBoxes(c, o).map((b) => {
    const q = qaxis([0, 0, 0, 1], [0, 0, 1], b.rz);
    if (!hits.length) return { shape: new Box(...b.h), pos: b.c, quat: q };
    // crushed (sim/crashDeform.js crushAll: the bonnet stoved in and buckled, the pillars pushed
    // back): the box's points, three slices along it, moved as the body's are; their hull
    const pts = [];
    let moved = 0;
    for (const sx of [-1, -1 / 3, 1 / 3, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const p = qrot([0, 0, 0], q, [sx * b.h[0], sy * b.h[1], sz * b.h[2]]);
      const o = [b.c[0] + p[0], b.c[1] + p[1], b.c[2] + p[2]];
      const x = crushAll(o, hits, dims);
      moved = Math.max(moved, Math.hypot(x[0] - o[0], x[1] - o[1], x[2] - o[2]));
      pts.push(x);
    }
    if (moved < 0.005) return { shape: new Box(...b.h), pos: b.c, quat: q }; // (clear of the crush)
    try {
      const shape = new ConvexHull(pts);
      if (shape.massProps(1000).volume > 1e-5) return { shape, pos: [0, 0, 0] };
    } catch {
      // (flattened past a hull: the box where its middle went)
    }
    const m = crushAll(b.c, hits, dims);
    return { shape: new Box(...b.h.map((x) => Math.max(0.02, x * 0.6))), pos: m, quat: q };
  });
  const hull = pw.createBody({ type: 'kinematic', shape: new Compound(kids), position: [c.x, c.y ?? 0, c.z], quaternion: carQuat(c), material: 'steel', userData: { car: c.id ?? c.label ?? 'car' } });
  hull.setPose([c.x, c.y ?? 0, c.z], carQuat(c));
  return hull;
}

/**
 * The bone frames of a man in seat s of car c in a posture (SEATED, THROUGH: each bone's turn from
 * the rig's rest pose about his left-right axis, + pitching forward; where his hips are in the car's
 * frame), as physics/ragdoll.js createRagdoll takes them: pose(bone) → { position, quaternion } in
 * the world. The bones placed down his chain from the hips (forward kinematics on REST).
 */
export function posture(c, s, P0 = SEATED) {
  const ax = (a) => qaxis([0, 0, 0, 1], X, a);
  const Q = { hips: ax(P0.pelvis), spine: ax(P0.spine), neck: ax(P0.neck) };
  for (const k of ['L', 'R']) for (const b of ['thigh', 'shin', 'upperArm', 'foreArm']) Q[b + k] = ax(P0[b]);
  // (down the chain: each bone where its parent's turn puts its rest offset; the chest turns with the spine)
  const P = { hips: REST.hips.slice() };
  const from = (b, parent, q) => add3(P[parent], qrot([0, 0, 0], q, sub3(REST[b], REST[parent])));
  P.spine = from('spine', 'hips', Q.hips);
  P.chest = from('chest', 'spine', Q.spine);
  P.neck = from('neck', 'chest', Q.spine);
  for (const k of ['L', 'R']) {
    P['upperArm' + k] = from('upperArm' + k, 'chest', Q.spine);
    P['foreArm' + k] = from('foreArm' + k, 'upperArm' + k, Q['upperArm' + k]);
    P['thigh' + k] = from('thigh' + k, 'hips', Q.hips);
    P['shin' + k] = from('shin' + k, 'thigh' + k, Q['thigh' + k]);
  }
  const F = figQuat(c);
  const hips = carToWorld(c, P0.hipsAt(c, s));
  const o = sub3(hips, qrot([0, 0, 0], F, REST.hips));
  return (bone) => ({ position: add3(o, qrot([0, 0, 0], F, P[bone] ?? REST[bone])), quaternion: qmul([0, 0, 0, 1], F, Q[bone] ?? [0, 0, 0, 1]) });
}

/**
 * Throw man m out of seat `seat` of car `car` through its windscreen, at the end of the crash's
 * pulse (Δv dv m/s). The pulse and what he did in it (~0.1 s: the knees into the bolster, the chest
 * over the wheel, the body pivoting up over the dash, the head into the glass) is taken as it ends
 * (THROUGH, its blows on him: sim/injury.js dashInjuries, the glass's on his head); from there on
 * physics alone. Each part at the car's velocity now plus what it kept of the Δv against it
 * (THROUGH.keep: the upper body most, the legs, stopped by the dash, least: he tumbles forward),
 * and up (RAMP). onGlass(at, v): the windscreen torn where his head goes through (sim/occupants.js:
 * sim/crashGlass.js windscreenThrough, its crumbs), before he is placed, in line with the hole.
 * → m.body.
 */
export function throwBody(sim, m, { car: c, seat: s, dv = 0, onGlass = null }) {
  const S = stateOf(sim);
  const w = sim.world;
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const fwd = [R[0], R[3], R[6]], upC = [R[1], R[4], R[7]];
  const vCar = [c.vx ?? 0, c.vy ?? 0, c.vz ?? 0];
  const up = RAMP.up + RAMP.k * dv;
  // the glass: torn open where his head goes into it (sim/crashGlass.js windscreenThrough), first,
  // so that he goes out through the hole
  const P = windscreenPoint(c, s.at[1] + 0.72, s.at[2] * THROUGH.inward);
  const vHead = [vCar[0] + fwd[0] * dv * THROUGH.keep.neck + upC[0] * up, vCar[1] + fwd[1] * dv * THROUGH.keep.neck + upC[1] * up, vCar[2] + fwd[2] * dv * THROUGH.keep.neck + upC[2] * up];
  if (onGlass) onGlass(carToWorld(c, P.at), vHead);
  else c.windscreen = 'shattered';
  const pose = posture(c, s, THROUGH);
  // (the tumble: pitching forward over the dash, about his left-right axis through his hips; a
  // little roll too, towards the car's middle)
  const left = [-R[2], -R[5], -R[8]];
  const side = Math.sign(s.at[2]) || -1;
  const spin = THROUGH.tumble * dv;
  const om = [left[0] * spin + fwd[0] * spin * 0.15 * side, left[1] * spin + fwd[1] * spin * 0.15 * side, left[2] * spin + fwd[2] * spin * 0.15 * side];
  const hipsP = pose('hips').position;
  const vOf = (bone) => {
    const k = (THROUGH.keep[bone.replace(/[LR]$/, '')] ?? 0.85) * dv;
    const r = sub3(pose(bone).position, hipsP);
    const t = [om[1] * r[2] - om[2] * r[1], om[2] * r[0] - om[0] * r[2], om[0] * r[1] - om[1] * r[0]];
    return [vCar[0] + fwd[0] * k + upC[0] * up + t[0], vCar[1] + fwd[1] * k + upC[1] * up + t[1], vCar[2] + fwd[2] * k + upC[2] * up + t[2]];
  };
  const rd = createRagdoll(S.pw, BODY_SPEC, { pose, velocity: vOf, mass: m.mass ?? RAG.mass });
  for (const b of Object.values(rd.bodies)) b.userData.person = m;
  const hull = carHull(S.pw, c, { wheel: false });
  const E = { m, rd, hull, car: c, t: 0, quiet: 0, grounded: false, next: 0 };
  S.list.push(E);
  holdBody(m);
  m.body = { bones: bonesOf(rd), t: 0, still: false, state: 'unhurt', car: c.id ?? c.label ?? 'car', v0: vOf('spine'), flung: true, inPhysics: true };
  // the pulse's blows: his knees, his chest; his head through the glass where it is now
  const now = w.time ?? 0;
  hurt(sim, E, dashInjuries(m, dv, { drive: !!s.drive, t: now, head: false }));
  const head = rd.bodies.head;
  hurt(sim, E, blow(m, 'head', { v: dv * THROUGH.keep.neck, J: head.mass * WINDSCREEN.slows, surface: 'glass', along: 0.2, at: head.pos.slice(), t: now }));
  return m.body;
}

/**
 * A man flung in the open taken over by the jointed body (sim/flung.js's hand-off): his rest pose
 * turned to his facing (yaw) and pitched `tilt` towards where he goes (dir) about his left-right
 * axis, his middle (hips) at c, every part moving at v and turning at `spin` about that axis.
 * → the entry (E.open), m.body his bones.
 */
export function jointsAt(sim, m, { c, v, spin = 0, tilt = 0, dir = null, yaw = 0 }) {
  const S = stateOf(sim);
  const { axis, q } = turnOf(tilt, dir, yaw);
  const hips = [c[0], c[1], c[2]];
  const pose = (bone) => ({ position: add3(hips, qrot([0, 0, 0], q, sub3(REST[bone] ?? REST.hips, REST.hips))), quaternion: q.slice() });
  const om = axis.map((a) => a * spin);
  const vOf = (bone) => {
    const r = sub3(pose(bone).position, hips);
    return [v[0] + om[1] * r[2] - om[2] * r[1], v[1] + om[2] * r[0] - om[0] * r[2], v[2] + om[0] * r[1] - om[1] * r[0]];
  };
  // (not into the ground: lifted out of it as far as any part is in it)
  let under = 0;
  for (const b of Object.keys(REST)) {
    const p = pose(b).position;
    under = Math.max(under, groundUnder(S, sim.world, p) + 0.12 - p[1]);
  }
  if (under > 0) hips[1] += under;
  const rd = createRagdoll(S.pw, BODY_SPEC, { pose, velocity: vOf, mass: m.mass ?? RAG.mass });
  for (const b of Object.values(rd.bodies)) b.userData.person = m;
  const E = { m, rd, hull: null, car: null, open: true, t: 0, quiet: 0, grounded: false, air: true, next: 0, heard: -Infinity };
  S.list.push(E);
  holdBody(m);
  m.body = { bones: bonesOf(rd), t: 0, still: false, state: m.injuries?.length ? outcome(m).state : 'unhurt', flung: true, inPhysics: true };
  return E;
}

/** His turn: facing yaw, pitched tilt towards dir about his left-right axis (up × dir). */
function turnOf(tilt, dir, yaw) {
  const d = dir ?? [Math.sin(yaw), Math.cos(yaw)];
  const axis = [d[1], 0, -d[0]];
  return { axis, q: qmul([0, 0, 0, 1], qaxis([0, 0, 0, 1], axis, tilt), qaxis([0, 0, 0, 1], Y, yaw)) };
}

/**
 * A point body's bones (no physics: his rest pose turned to his tilt and facing round his middle),
 * as m.body.bones are, for the stand-ins that pose from bones (render/enemies.js: while the figures
 * load a man thrown no longer flies upright). null when he is not flung as a point body.
 */
export function pointBones(m) {
  const T = m?.thrown;
  if (!T?.c || T.tier === 'joints' || T.phase === 'held') return null;
  const { q } = turnOf(T.tilt ?? 0, T.dir, m.yaw ?? 0);
  const out = {};
  for (const [bone, r] of Object.entries(REST)) out[bone] = { p: add3(T.c, qrot([0, 0, 0], q, sub3(r, REST.hips))), q };
  return out;
}

/** The jointed bodies of a sim (with m: his entry, or null). */
export function jointsOf(sim, m) {
  const L = STATE.get(sim.world)?.list ?? [];
  return m === undefined ? L : L.find((E) => E.m === m) ?? null;
}

/**
 * The point body takes him back from the physics (sim/flung.js: the camera gone, water ahead, at
 * rest): his record from the pelvis (phase: as given, or by whether he is on the ground; 'lying'
 * come to rest), the ragdoll out of the physics (its bones kept on m.body while he lies).
 */
export function toPointFrom(sim, E, phase = null) {
  const m = E.m, w = sim.world, now = w.time ?? 0;
  const S = STATE.get(w);
  const pel = E.rd.bodies.pelvis, p = pel.pos, v = pel.vel;
  const floor = groundUnder(S, w, p);
  const ph = phase ?? (E.grounded && Math.abs(v[1]) < 1 && p[1] - floor < 0.5 ? 'ground' : 'air');
  const T = m.thrown ?? startFlung(m, { cause: 'crash', stun: RAG.upAfter }, now);
  T.tier = 'point';
  T.phase = ph;
  T.c = [p[0], Math.max(p[1], floor + POINT.lie), p[2]];
  T.v = ph === 'lying' ? [0, 0, 0] : v.slice();
  T.from = floor;
  if (ph === 'lying') {
    T.lieUntil = Math.max(now + 1.2, T.downUntil ?? now);
    T.spin = 0;
  }
  m.limp = { v: T.v.slice() };
  m.body.bones = bonesOf(E.rd);
  m.body.inPhysics = false;
  drop(sim, E);
  return T;
}

/** Each part's bone frame now (plain arrays, for the drawing and the tests). */
function bonesOf(rd) {
  const out = {};
  for (const [bone, f] of rd.bones(1)) out[bone] = { p: f.position.map((x) => +x.toFixed(4)), q: f.quaternion.map((x) => +x.toFixed(5)) };
  return out;
}

/** Bodies in the world of sim (being thrown, or lying stirring). */
export const bodiesOf = (sim) => STATE.get(sim.world)?.list ?? [];

/** Every simulation step: the bodies' physics, what it does to them, their rest. */
export function stepThrownBodies(sim, dt) {
  const S = STATE.get(sim.world);
  if (!S || !S.list.length || dt <= 0) return;
  const w = sim.world, pw = S.pw;
  if (stepped.get(S) === (w.time ?? 0)) return;
  stepped.set(S, w.time ?? 0);
  // (in a gravity zone the limbs float or are pulled its way; in a time zone they move at its rate: sim/timeZones.js)
  if (w.gravityZones || w.timeZones) zonePhysics(pw, w);
  // (in the water: Archimedes and its drag on each part, the splash going in: sim/waterBody.js)
  waterForces(pw, w);
  S.acc += dt;
  let n = 0;
  while (S.acc >= RAG.fixedDt - 1e-9 && n++ < 15) { // (up to a quarter second a step: a test's or a slow frame's)
    S.acc -= RAG.fixedDt;
    // the cars' cabins where the cars are (kinematic: moved to their pose over the step)
    for (const E of S.list) if (E.hull) E.hull.setKinematicTarget([E.car.x, E.car.y ?? 0, E.car.z], carQuat(E.car), RAG.fixedDt);
    pw.stepFixed();
  }
  if (S.acc > RAG.fixedDt) S.acc = 0;
  // the blows: each on the part that took it
  for (const ev of S.hits.splice(0)) {
    for (const [mine, other] of [[ev.a, ev.b], [ev.b, ev.a]]) {
      const part = mine?.userData?.part;
      const m = mine?.userData?.person;
      if (!part || !m) continue;
      const E = S.list.find((q) => q.m === m);
      if (!E) continue;
      if (other?.userData?.person === m) continue; // (his own parts against each other: no blow)
      const surface = other?.userData?.car ? 'steel' : other ? ev.materials[other === ev.a ? 0 : 1] : ev.materials.find((x) => x !== 'flesh') ?? 'stone';
      if (!other?.userData?.car) E.grounded = true;
      let along = 0;
      if (part === 'head') {
        // crown first: the blow along his spine (from the torso to the head)
        const d = sub3(E.rd.bodies.head.pos, E.rd.bodies.torso.pos);
        along = Math.abs(dot3(d, ev.normal)) / (len3(d) || 1);
      }
      // (the one rule, sim/flung.js: the part's injuries, the trunk's bruising; onto the ground a fall, else a blow against a wall)
      const floorish = Math.abs(ev.normal?.[1] ?? 1) > 0.6;
      const now = w.time ?? 0;
      const heard = ev.speed >= FLUNG.eventSpeed && now - (E.heard ?? -Infinity) >= FLUNG.eventGap;
      if (heard) E.heard = now;
      const trunk = part === 'torso' || part === 'pelvis' || part === 'head';
      const own = trunk && floorish && E.own ? E.own : 0;
      const r = flungHit(sim, m, { part, v: ev.speed, J: ev.impulse, surface, along, at: ev.point, normal: ev.normal, kind: floorish ? 'fall' : 'throw', mass: PART_MASS[part.replace(/[LR]$/, '')] ?? 5, contact: 0.12, own, bruise: trunk, event: heard, name: floorish ? 'a body flung down' : 'a body flung against a wall' });
      // (one in the open: his walls and landings on his record, as the point body counts them)
      const T = E.open ? m.thrown : null;
      if (T && trunk && ev.speed > 0.6) {
        if (floorish && E.air) {
          T.landings = (T.landings ?? 0) + 1;
          T.landHurt = (T.landHurt ?? 0) + r.harm;
          E.air = false;
          E.own = 0;
        } else if (!floorish && !other?.userData?.car) {
          T.walls = (T.walls ?? 0) + 1;
          T.hitWall = (T.hitWall ?? 0) + 1;
        }
      }
    }
  }
  for (const E of S.list.slice()) settle(sim, S, E, dt);
}

/** Injuries done (sim/flung.js applyHarm: his health and state from them all; dead, the news of it). */
function hurt(sim, E, injuries) {
  if (injuries.length) applyHarm(sim, E.m, 0, injuries, E.rd.bodies.pelvis.pos);
}

/** After the physics: where he is now (his bones, m.p), the skin grazed sliding, his rest. */
function settle(sim, S, E, dt) {
  const m = E.m, w = sim.world, rd = E.rd;
  E.t += dt;
  m.body.t = E.t;
  m.body.bones = bonesOf(rd);
  const pel = rd.bodies.pelvis.pos;
  const floor = groundUnder(S, w, pel);
  m.p = [pel[0], floor, pel[2]];
  const hp = rd.bodies.head.pos;
  if (!E.open) m.yaw = Math.atan2(hp[0] - pel[0], hp[2] - pel[2]);
  // (one in the open: his record where his pelvis is; in the air again off a ledge)
  if (E.open && m.thrown) {
    m.thrown.c = pel.slice();
    m.thrown.v = rd.bodies.pelvis.vel.slice();
    if (m.limp) m.limp.v = m.thrown.v.slice();
    if (pel[1] - floor > 0.6) E.air = true;
    m.thrown.phase = E.air ? 'air' : 'ground';
    if (!E.air) m.thrown.rolled = (m.thrown.rolled ?? 0) + Math.hypot(m.thrown.v[0], m.thrown.v[2]) * dt;
  }
  if (m.ejected) {
    m.ejected.t = E.t;
    if (E.grounded && !m.ejected.landed) {
      m.ejected.landed = true;
      m.ejected.landSpeed = Math.hypot(rd.bodies.pelvis.vel[0], rd.bodies.pelvis.vel[2]);
    }
  }
  // sliding along the ground: the skin of what slides
  for (const [part, b] of Object.entries(rd.bodies)) {
    const r = b.shape.radius ?? 0.1;
    if (b.pos[1] - r - groundUnder(S, w, b.pos) > 0.06) continue;
    const vh = Math.hypot(b.vel[0], b.vel[2]);
    if (vh > 3) hurt(sim, E, graze(m, part, vh, w.time ?? 0));
  }
  if (m.body.still) return stir(sim, E);
  E.quiet = rd.maxSpeed() < RAG.restSpeed ? E.quiet + dt : 0;
  if (E.quiet < RAG.restTime && E.t < RAG.maxAge) return;
  // one in the open at rest: back to his point record, lying (sim/flung.js standUp gets him up, or not)
  if (E.open) {
    m.body.still = true;
    m.body.restAt = w.time ?? 0;
    m.body.state = m.injuries?.length ? outcome(m).state : 'unhurt';
    toPointFrom(sim, E, 'lying');
    return;
  }
  // at rest: the cabin's body goes (unless he lies on the car); how he is decides what next
  m.body.still = true;
  m.body.restAt = w.time ?? 0;
  if (E.hull && !onCar(E)) {
    S.pw.removeBody(E.hull);
    E.hull = null;
  }
  const O = outcome(m);
  m.body.state = O.state;
  if (m.ejected) m.ejected.landed = true;
  if (!m.dead) {
    m.down = O.state === 'critical' || O.state === 'serious';
    m.anim = 'woundedDown';
    if (O.state !== 'unhurt') (w.events ??= []).push({ type: 'injured', pos: m.p.slice(), time: w.time ?? 0, name: m.name ?? 'a man', state: O.state, iss: O.iss, injuries: injuryList(m) });
  }
  if (m.dead || O.state === 'critical') E.next = (w.time ?? 0) + 2;
  else {
    // (well enough to get up: handed to the point record lying, up after RAG.upAfter s by the one rule: sim/flung.js standUp)
    startFlung(m, { cause: 'crash', phase: 'lying', at: [pel[0], floor + POINT.lie, pel[2]], from: floor, stun: RAG.upAfter }, w.time ?? 0);
    m.limp = null;
    if (!E.hull) toPointFrom(sim, E, 'lying');
    else E.upAt = (w.time ?? 0) + RAG.upAfter; // (lying on the car: in the physics on its cabin till he is up)
  }
}

/**
 * At rest: the dead lie still (the body leaves the physics, its pose kept); a man critically hurt
 * stirs weakly now and then (a hand lifted a little, his head turned); one less hurt gets up.
 */
function stir(sim, E) {
  const m = E.m, w = sim.world, now = w.time ?? 0;
  if (m.dead) return E.hull ? undefined : drop(sim, E); // (lying on the car: in the physics still, on its cabin)
  if (E.upAt != null && (now >= E.upAt || !m.thrown)) {
    // (up off the car: sim/flung.js standUp has him, his body out of the physics)
    m.body.inPhysics = false;
    drop(sim, E);
    if (!m.thrown) restoreBody(m);
    return;
  }
  if (now < E.next) return;
  const parts = ['foreArmL', 'foreArmR', 'head', 'shinL'];
  const k = Math.floor(now * 7.3) % parts.length;
  const b = E.rd.bodies[parts[k]];
  b.applyImpulse([0, b.mass * 0.6, 0], b.toWorld([0, 0.08, 0]));
  E.next = now + 2.5 + (Math.floor(now * 13.7) % 3);
}

/** Is any of him over the car (in its box, a little round it)? */
function onCar(E) {
  const c = E.car, R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const L = (c.spec?.L ?? 4.5) / 2 + 0.15, W = (c.spec?.W ?? 1.9) / 2 + 0.15, H = (c.spec?.H ?? 1.7) + 0.3;
  return Object.values(E.rd.bodies).some((b) => {
    const d = [b.pos[0] - c.x, b.pos[1] - (c.y ?? 0), b.pos[2] - c.z];
    const x = R[0] * d[0] + R[3] * d[1] + R[6] * d[2], y = R[1] * d[0] + R[4] * d[1] + R[7] * d[2], z = R[2] * d[0] + R[5] * d[1] + R[8] * d[2];
    return Math.abs(x) < L && Math.abs(z) < W && y < H && y > 0.3;
  });
}

/** One in the open taken from the flight by something else (seized, held, his record gone): out of the physics. */
export function dropJoints(sim, E) {
  drop(sim, E);
}

/** The body out of the physics (lying where it is; its pose kept on m.body). */
function drop(sim, E) {
  const S = STATE.get(sim.world);
  if (!S) return;
  if (E.m.body?.bones) E.m.body.inPhysics = false;
  if (E.hull) S.pw.removeBody(E.hull);
  E.rd.remove();
  S.list.splice(S.list.indexOf(E), 1);
}

/** The top of the ground under p (sim/ground.js groundAt, as anything that lands finds it; no voxel world: y = 0). */
function groundUnder(S, w, p) {
  if (!S?.grid || !w.mat) return 0;
  // (the car's own voxels seen through, as the physics' collider does: its cabin is the kinematic hull)
  return groundAt(w, p[0], p[2], { from: p[1] + 0.05, through: 'vehicles,trees,plants,grass', load: RAG.mass })?.y ?? 0;
}

/** For the tests: the physics of a body (its parts' bodies by name). */
export function bodyPartsOf(sim, m) {
  return bodiesOf(sim).find((E) => E.m === m)?.rd.bodies ?? null;
}

/* ------------------------------------------------------------------ ragdolls in a moving frame (ENG-134) */

/**
 * A man's body falling in a moving frame (a ship's decks, PLAN3 EK; a train's, a lift's): its own
 * physics world in the frame's coordinates, its floors and walls static boxes there, gravity turned
 * into the frame as it rolls and heels (what lies on a deck slides to the low side); each body at rest
 * (or too old) settles out of the physics with its bones kept. And a body held to a moving point (an
 * arm's tip: the kraken's, sim/kraken.js), in the world's frame, let go to fall.
 *
 *   makeFrameWorld({ boxes })          the frame's physics: boxes [{ at, half, material }] (frame)
 *   standingRagdoll(pw, at, yaw, v)    a body standing at `at` facing yaw, pushed v (m/s, frame)
 *   frameBones(rd)                     its bones now (plain arrays): m.body.bones
 *   stepFrameWorld(S, dt, R, after)    a step: gravity by R (frame → world rotation, 9; null: upright), after() once stepped
 *   settleFrameBody(S, E, force)       out of the physics at rest (or forced: made room for)
 *   snatchMan / releaseMan / stepSnatched / snatchedOf   held to a moving point, let go, stepped
 */
export const FRAME_RAG = { fixedDt: 1 / 30, restSpeed: 0.15, restTime: 0.5, maxAge: 5 };

const fqYaw = (y) => [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
const frotY = (y, v) => [Math.cos(y) * v[0] + Math.sin(y) * v[2], v[1], -Math.sin(y) * v[0] + Math.cos(y) * v[2]];

export function makeFrameWorld({ boxes = [], seed = 5, substeps = 1, iterations = 6, sleep = { linear: 0.1, angular: 0.18, time: 0.5 } } = {}) {
  const pw = new PhysicsWorld({ substeps, iterations, fixedDt: FRAME_RAG.fixedDt, minImpactSpeed: 1, seed, timing: false, sleep });
  for (const b of boxes) pw.createBody({ type: 'static', shape: new Box(b.half[0], b.half[1], b.half[2]), position: b.at.slice(), material: b.material ?? 'oak' });
  const S = { pw, list: [], acc: 0, hits: [] };
  pw.onImpact((ev) => S.hits.push(ev));
  return S;
}

export function frameBones(rd) {
  const out = {};
  for (const [bone, f] of rd.bones(1)) out[bone] = { p: [f.position[0], f.position[1], f.position[2]], q: [f.quaternion[0], f.quaternion[1], f.quaternion[2], f.quaternion[3]] };
  return out;
}

export function standingRagdoll(pw, at, yaw, v, spin = 0) {
  const q = fqYaw(yaw);
  const pose = (bone) => {
    const r = frotY(yaw, REST[bone] ?? [0, 1, 0]);
    return { position: [at[0] + r[0], at[1] + r[1], at[2] + r[2]], quaternion: q };
  };
  // (the push on his upper body: he goes over backwards from it, his feet stay)
  const vel = (bone) => {
    const h = (REST[bone]?.[1] ?? 1) / 1.5;
    return [v[0] * h + spin * 0.3 * h, v[1] * h, v[2] * h];
  };
  return createRagdoll(pw, BODY_SPEC, { pose, velocity: vel, mass: 75 });
}

export function settleFrameBody(S, E, force = false) {
  if (!force && E.quiet < FRAME_RAG.restTime && E.t < FRAME_RAG.maxAge) return false;
  E.m.body.bones = frameBones(E.rd);
  E.m.body.still = true;
  E.rd.remove();
  S.list.splice(S.list.indexOf(E), 1);
  return true;
}

export function stepFrameWorld(S, dt, R = null, after = null) {
  if (!S.list.length || !(dt > 0)) return;
  // gravity in the frame (it rolls, heels and pitches: what lies on its floor slides)
  const g = S.pw.gravity;
  g[0] = R ? -9.81 * R[3] : 0;
  g[1] = R ? -9.81 * R[4] : -9.81;
  g[2] = R ? -9.81 * R[5] : 0;
  // (tilted more than a little since they settled: they wake and slide)
  const gs = S.g0 ? Math.hypot(g[0] - S.g0[0], g[2] - S.g0[2]) : 9;
  if (gs > 0.6) {
    S.g0 = g.slice();
    for (const E of S.list) for (const b of Object.values(E.rd.bodies)) b.wake?.();
  }
  S.acc += dt;
  let n = 0;
  while (S.acc >= FRAME_RAG.fixedDt - 1e-9 && n++ < 6) {
    S.acc -= FRAME_RAG.fixedDt;
    S.pw.stepFixed();
  }
  if (S.acc > FRAME_RAG.fixedDt) S.acc = 0;
  // (what the step did, before the bodies are read: its contacts, the caller's)
  after?.();
  for (const E of S.list.slice()) {
    E.t += dt;
    E.m.body.t = E.t;
    E.m.body.bones = frameBones(E.rd);
    E.quiet = E.rd.maxSpeed() < FRAME_RAG.restSpeed ? E.quiet + dt : 0;
    settleFrameBody(S, E);
  }
}

// ------------------------------------------------------------------ held to a moving point

const HELD = new WeakMap(); // world → { pw, list, acc }
function heldWorld(w) {
  let S = HELD.get(w);
  if (S) return S;
  const pw = new PhysicsWorld({ substeps: 2, iterations: 8, fixedDt: FRAME_RAG.fixedDt, minImpactSpeed: 1, seed: 7, timing: false, sleep: { linear: 0.05, angular: 0.1, time: 2 } });
  S = { pw, list: [], acc: 0 };
  HELD.set(w, S);
  return S;
}

/**
 * Held (by the kraken's arm): his body in the world's physics, his chest held to tip() (the tip,
 * world, read each step) by a ball joint to a kinematic point; from his place now (p world, yaw).
 */
export function snatchMan(sim, m, p, yaw, tip) {
  const S = heldWorld(sim.world);
  const rd = standingRagdoll(S.pw, [p[0], p[1], p[2]], yaw, [0, 3, 0]);
  const t0 = tip();
  const anchor = S.pw.createBody({ type: 'kinematic', shape: new Box(0.05, 0.05, 0.05), position: t0.slice(), material: 'flesh', group: 0, mask: 0 });
  const chest = rd.bodies.torso;
  const joint = new BallJoint(anchor, chest, chest.pos.slice(), {});
  S.pw.addJoint(joint);
  const E = { m, rd, anchor, joint, tip, t: 0, held: true };
  S.list.push(E);
  m.body = { bones: frameBones(rd), on: null, still: false, t: 0, frame: 'world' };
  m.snatched = E;
  return m.body;
}

/** Let go (v: a fling, world m/s): he falls free. */
export function releaseMan(sim, m, v = null) {
  const S = HELD.get(sim.world);
  const E = S?.list.find((q) => q.m === m);
  if (!E || !E.held) return false;
  E.held = false;
  S.pw.removeJoint(E.joint);
  S.pw.removeBody(E.anchor);
  if (v) for (const b of Object.values(E.rd.bodies)) b.vel = [b.vel[0] + v[0], b.vel[1] + v[1], b.vel[2] + v[2]];
  return true;
}

/**
 * The held bodies: their anchors moved to their tips, the physics stepped; one let go that reaches
 * the water (level) is in it: out of the physics, his body gone, onWater(m, p) told.
 */
export function stepSnatched(sim, dt, level = 0, onWater = null) {
  const S = HELD.get(sim.world);
  if (!S || !S.list.length || !(dt > 0)) return;
  for (const E of S.list) if (E.held) {
    const p = E.tip();
    E.anchor.setKinematicTarget(p, [0, 0, 0, 1], Math.max(dt, FRAME_RAG.fixedDt));
    for (const b of Object.values(E.rd.bodies)) b.wake?.();
  }
  S.acc += dt;
  let n = 0;
  while (S.acc >= FRAME_RAG.fixedDt - 1e-9 && n++ < 6) {
    S.acc -= FRAME_RAG.fixedDt;
    S.pw.stepFixed();
  }
  if (S.acc > FRAME_RAG.fixedDt) S.acc = 0;
  for (const E of S.list.slice()) {
    E.t += dt;
    E.m.body.t = E.t;
    E.m.body.bones = frameBones(E.rd);
    const pel = E.rd.bodies.pelvis.pos;
    E.m.body.p = pel.slice();
    if (!E.held && pel[1] < level - 0.5) {
      E.rd.remove();
      S.list.splice(S.list.indexOf(E), 1);
      E.m.body = null;
      E.m.snatched = null;
      onWater?.(E.m, pel.slice());
    }
  }
}

/** For the tests: the held bodies. */
export const snatchedOf = (w) => HELD.get(w)?.list ?? [];

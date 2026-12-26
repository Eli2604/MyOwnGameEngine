import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { seatDoor, doorPoint, doorOpenness } from '../src/sim/carDoors.js';
import { carShapeOf, lerpKeys } from '../src/sim/carShape.js';
import { entryPlan, sampleEntry, frameTop, entryNumbers, shoulderAt, phasedClip, headAt, slideRun } from '../src/sim/carEntry.js';
import { partClip, phaseAt } from '../src/rig/rigParts.js';
import { rigKindOf } from '../src/sim/boarding.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { openScenario } from './scenes.js';
import { defaultParams } from '../src/models/index.js';
import { carRot } from '../src/sim/carPhysics.js';

// FEAT-328. The user, 2026-12-24 (?scenario=winterMorning, after WP-GETIN and WP-SCENEFIX): "the animation
// of human getting in or out of the car is still wrong. He needs to grab the handle of the door, open it,
// put a leg in, get a seat, put other leg in, then close door." Before: the door swung on the clip's timer
// with the hand following it and letting go before it was open; then he stood ducking 0.55 m out from the
// car for a second, and his root slid in a straight line through the sill to the seat in 0.8 s while
// turning 90°, both legs folding at once (the figure clip's lerp), his feet sliding with it. Getting out he
// turned 180° in the seat and slid out backwards. Now it is one clip in phases, each with his hand, feet and
// hips on the car's own points (sim/carEntry.js, its numbers in parts.rig.json defaults.carEntry).

const SIZES = { sedan: [4.2, 1.8, 1.45], suv: [4.4, 1.85, 1.8], van: [5.2, 2, 2], truck: [7.5, 2.4, 3] };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Every shaped family's seats that have a door, with the plan and the clips the world uses for it. */
function cases() {
  const out = [];
  for (const [fam, [L, W, H]] of Object.entries(SIZES)) {
    const c = newCar({ length: L, width: W, height: H });
    const S = carShapeOf(c);
    for (const s of c.seats) {
      const D = seatDoor(c, s);
      if (!D) continue;
      const kind = rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car';
      const P = entryPlan({ D, S, at: s.at, kind, drive: !!s.drive });
      out.push({ fam, c, S, s, D, P, kind, id: `${fam} ${D.id}${s.drive ? ' (driver)' : ''}` });
    }
  }
  return out;
}

/** What of the car's body point p is in (null: nothing): the door at openness u, the body's side round the opening, the roof, the seat. */
function clash(K, p, u) {
  const { S, D, s: seat } = K;
  const at = seat.at, sd = D.side;
  const hw = lerpKeys(S.hw, p[0]);
  const top = frameTop(S, p[0]);
  const zo = sd * p[2]; // (out from the middle on the door's side)
  // the door, swung to u: a slab along its line from the hinge (or slid back)
  if (D.type === 'hinge') {
    const a = D.side * D.open * u;
    const dir = [-Math.cos(a), Math.sin(a)]; // (from the hinge to its rear edge, in x, z: sim/carDoors.js doorPoint)
    const rx = p[0] - D.hinge[0], rz = p[2] - D.hinge[2];
    const t = rx * dir[0] + rz * dir[1], n = rx * dir[1] - rz * dir[0];
    if (t > 0 && t < D.x1 - D.x0 && p[1] > D.y0 - 0.05 && p[1] < top && Math.abs(n) < 0.04) return 'door';
  } else {
    const off = D.open * u, outZ = Math.min(1, u * 4) * 0.07;
    if (p[0] > D.x0 - off && p[0] < D.x1 - off && p[1] > D.y0 - 0.05 && p[1] < top && Math.abs(zo - (hw + outZ)) < 0.04) return 'door';
  }
  // the body's side round the opening: the sill under it, the pillars before and behind it, the roof's edge over it
  if (zo > hw - D.depth && zo < hw) {
    const open = p[0] > D.x0 && p[0] < D.x1 && p[1] > D.y0 && p[1] < top;
    if (!open && p[1] > 0.15 && p[1] < S.H) return 'body';
  }
  // the roof over the cabin
  if (zo < hw - D.depth && Math.abs(p[2]) < hw && p[1] > top && p[1] < S.H + 0.05) return 'roof';
  // the seat: its cushion, its back (leant back)
  if (Math.abs(p[2] - at[2]) < 0.24) {
    if (p[0] > at[0] - 0.25 && p[0] < at[0] + 0.25 && p[1] > at[1] - 0.35 && p[1] < at[1] - 0.12) return 'seat';
    const xf = at[0] - 0.18 - (p[1] - (at[1] - 0.1)) * Math.tan(0.3);
    if (p[1] > at[1] - 0.1 && p[1] < at[1] + 0.6 && p[0] < xf && p[0] > xf - 0.15) return 'seat back';
  }
  return null;
}

/** His body's lines at a moment (car frame): thighs, shins, feet, his back, his head. */
function limbs(K, F) {
  const f = [Math.cos(F.heading), 0, Math.sin(F.heading)];
  const H = headAt(K.P, F.hips, F.heading, F.lean), mid = headAt(K.P, F.hips, F.heading, F.lean * 0.45);
  const L = [['back', F.hips.map((v, i) => v + (i === 1 ? 0.12 : 0)), lerp(F.hips, mid.head, 0.7)], ['head', H.head, H.crown]];
  for (const sd of ['L', 'R']) {
    L.push([`thigh${sd}`, F.hipJ[sd], F.knees[sd]], [`shin${sd}`, F.knees[sd], F.feet[sd]]);
    L.push([`foot${sd}`, F.feet[sd], [F.feet[sd][0] + f[0] * 0.15, F.feet[sd][1] - 0.07, F.feet[sd][2] + f[2] * 0.15]]);
  }
  return L;
}

function play(K, dir) {
  const c = partClip(`${K.kind}.${dir === 'in' ? 'getIn' : 'getOut'}`);
  assert.ok(phasedClip(c), `${K.kind}.${dir}: its phases (parts.rig.json)`);
  const dt = 1 / 60;
  const frames = [];
  for (let t = 0; t <= c.length + 1e-9; t += dt) frames.push(sampleEntry(K.P, c, Math.min(t, c.length)));
  return { c, frames };
}

test('the getting-in and -out clips are in phases, their timings and reach in the rig file', () => {
  const E = entryNumbers('car');
  assert.ok(E?.openTo > 0 && E.body?.reach > 0 && E.body.thigh > 0 && E.sillClear > 0, 'parts.rig.json defaults.carEntry');
  for (const k of ['car', 'suv', 'van']) {
    const i = partClip(`${k}.getIn`), o = partClip(`${k}.getOut`);
    assert.deepEqual(i.phases.map((p) => p[1]), ['reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle'], `${k}.getIn`);
    assert.deepEqual(o.phases.map((p) => p[1]), ['reach', 'open', 'leg2', 'stand', 'leg1', 'step', 'close', 'release'], `${k}.getOut`);
  }
});

test('getting in, every car family, both sides, drivers and passengers: each phase\'s hand, feet and hips on the car\'s points', () => {
  for (const K of cases()) {
    const { P, D } = K;
    const { c, frames } = play(K, 'in');
    const end = (name) => frames.filter((F) => F.clipPhase === name).at(-1);
    const start = frames[0];
    // (1) the near hand to the outside handle, the door shut; then held on it while it swings open
    const r = end('reach');
    assert.ok(dist(r.hands[P.near], D.handle) < 0.03 && r.door === 0, `${K.id}: his ${P.near} hand on the outside handle (${dist(r.hands[P.near], D.handle).toFixed(3)} m)`);
    const o = end('open');
    assert.ok(Math.abs(o.door - P.uOpen) < 0.01 && P.uOpen > 0.5, `${K.id}: the door opened to ${o.door.toFixed(2)}`);
    // (2) the leg nearest the seat into the footwell; the other foot still outside on the ground
    const l1 = end('leg1');
    assert.ok(dist(l1.feet[P.inner], P.F.S[P.inner]) < 0.03, `${K.id}: his ${P.inner} foot in the footwell`);
    assert.ok(Math.abs(l1.feet[P.outer][1] - P.E.body.ankle) < 0.01 && D.side * l1.feet[P.outer][2] > Math.abs(D.hinge[2]), `${K.id}: the other on the ground outside`);
    // (3) the hips down onto the seat
    const st = end('sit');
    assert.ok(Math.abs(st.hips[1] - (K.s.at[1] + P.E.seatHips[1])) < 0.03 && Math.abs(st.hips[2] - K.s.at[2]) < 0.35, `${K.id}: his hips on the seat (${st.hips.map((v) => v.toFixed(2))})`);
    assert.ok(D.side * st.feet[P.outer][2] > Math.abs(D.hinge[2]), `${K.id}: his outer foot still outside as he sits`);
    // (4) the other leg in: both feet in the footwell, the hips across onto the seat
    const l2 = end('leg2');
    for (const sd of ['L', 'R']) assert.ok(dist(l2.feet[sd], P.F.S[sd]) < 0.03, `${K.id}: his ${sd} foot in`);
    assert.ok(dist(l2.hips, P.H.S) < 0.03, `${K.id}: his hips in the seat`);
    // (5) the door pulled shut by the inside handle, then the hands to the wheel or his lap, his root the seat's
    // (a sliding door: pulled as far as his hand reaches seated, then its own run on to the latch: WP-PORTGETIN)
    const cl = end('close'), run = slideRun(P);
    if (run) assert.ok(Math.abs(cl.door - P.uHold) < (2 * run.v) / 60 / D.open + 0.005 && frames.at(-1).door < 1e-6, `${K.id}: let go at ${P.uHold.toFixed(2)} and latched by its own run`);
    else assert.ok(cl.door < 0.01, `${K.id}: the door shut (${cl.door.toFixed(2)})`);
    const last = frames.at(-1);
    assert.ok(last.w.hands < 0.01 && dist(last.root, P.seatRoot) < 0.01 && Math.abs(last.heading) < 1e-6, `${K.id}: seated, the figure\'s own seated clip`);
    assert.ok(dist(start.root, [P.A[0], 0, P.A[2]]) < 0.02, `${K.id}: he starts where the walk up brings him`);
    check(K, frames, 'in');
  }
});

test('getting out, every car family: the door opened from inside, the outer leg out, up, the other leg out, the door pushed shut from outside', () => {
  for (const K of cases()) {
    const { P, D } = K;
    const { frames } = play(K, 'out');
    const end = (name) => frames.filter((F) => F.clipPhase === name).at(-1);
    const first = frames.find((F) => F.held === 'inside');
    assert.ok(first && first.door < 0.05 + P.uHold, `${K.id}: his hand on the inside handle with the door (nearly) shut`);
    assert.ok(Math.abs(end('open').door - P.uOpen) < 0.01, `${K.id}: pushed open`);
    const l2 = end('leg2');
    assert.ok(D.side * l2.feet[P.outer][2] > Math.abs(D.hinge[2]) && Math.abs(l2.feet[P.outer][1] - P.E.body.ankle) < 0.01, `${K.id}: the outer leg out on the ground`);
    assert.ok(dist(l2.feet[P.inner], P.F.S[P.inner]) < 0.03, `${K.id}: the other still in`);
    const up = end('stand');
    assert.ok(up.hips[1] > K.s.at[1] + P.E.seatHips[1] + 0.1, `${K.id}: up off the seat`);
    const l1 = end('leg1');
    for (const sd of ['L', 'R']) assert.ok(Math.abs(l1.feet[sd][1] - P.E.body.ankle) < 0.01, `${K.id}: both feet out on the ground`);
    const cl = end('close');
    assert.ok(cl.door < 0.01, `${K.id}: pushed shut`);
    assert.ok(frames.some((F) => F.held === 'outside' && F.door > 0.3), `${K.id}: by its outside handle`);
    assert.ok(dist(frames.at(-1).root, [P.A[0], 0, P.A[2]]) < 0.02, `${K.id}: standing clear of it`);
    check(K, frames, 'out');
  }
});

/** Over the whole clip: the door where the hand has it, the feet planted, the legs and arms in reach, nothing through the car. */
function check(K, frames, dir) {
  const { P, D } = K;
  const E = P.E, legs = E.body.thigh + E.body.shin;
  let prev = null, worst = { slide: 0, door: 0, leg: 0, arm: 0 };
  const clashes = [];
  for (const F of frames) {
    // the door's angle follows the hand on its handle
    if (F.held) {
      const pt = doorPoint(D, F.held === 'inside' ? D.inside : D.handle, F.door);
      const hand = F.hands[F.held === 'inside' ? P.closeHand : P.near];
      worst.door = Math.max(worst.door, dist(pt, hand));
    }
    // the legs and arms within their reach
    for (const sd of ['L', 'R']) worst.leg = Math.max(worst.leg, dist(F.hipJ[sd], F.feet[sd]) - legs);
    if (F.w.hands > 0.5)
      for (const sd of ['L', 'R']) if (F.hands[sd]) worst.arm = Math.max(worst.arm, dist(F.hands[sd], shoulderAt(P, F.hips, F.heading, F.lean, sd)) - E.body.reach);
    // the feet planted while they bear his weight
    if (prev) for (const sd of ['L', 'R']) if (F.planted[sd] && prev.planted[sd]) worst.slide = Math.max(worst.slide, dist(F.feet[sd], prev.feet[sd]));
    // no part of him through the door, the sill, the pillars, the roof or the seat
    for (const [name, a, b] of limbs(K, F))
      for (let i = 0; i <= 8; i++) {
        const what = clash(K, lerp(a, b, i / 8), F.door);
        if (what) clashes.push(`${name} in the ${what} (${F.clipPhase} ${F.k.toFixed(2)})`);
      }
    prev = F;
  }
  assert.ok(worst.door < 0.01, `${K.id} ${dir}: the door ${worst.door.toFixed(3)} m off his hand`);
  assert.ok(worst.slide < 1e-3, `${K.id} ${dir}: a planted foot slid ${worst.slide.toFixed(4)} m`);
  assert.ok(worst.leg < 0.02, `${K.id} ${dir}: a leg ${worst.leg.toFixed(3)} m longer than his`);
  assert.ok(worst.arm < 0.02, `${K.id} ${dir}: a hand ${worst.arm.toFixed(3)} m past his reach`);
  assert.deepEqual([...new Set(clashes)].slice(0, 6), [], `${K.id} ${dir}`);
}

test('winterMorning: the driver gets in and out by these phases, his figure\'s hands, feet and hips on the car\'s points', () => {
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  sim.step(0.1);
  const w = sim.world;
  const m = w.enemies.find((e) => e.civilian);
  const c = w.cars[0];
  const toCar = (p) => {
    const R = carRot(c.yaw, c.pitch, c.roll);
    const d = [p[0] - c.x, p[1] - c.y, p[2] - c.z];
    return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
  };
  const D = seatDoor(c, c.seats.find((s) => s.drive));
  const seen = new Set();
  let held = 0, onHandle = 0, lastFeet = null, slid = 0;
  while (w.time < 200 && !w.events.some((e) => e.type === 'boarded')) {
    sim.step(1 / 30);
    const K = m.carIK;
    if (!K) {
      lastFeet = null;
      continue;
    }
    seen.add(K.phase);
    // (his hand where the door's handle is, the door where the sim has it)
    if (K.held) {
      held++;
      const pt = doorPoint(D, K.held === 'inside' ? D.inside : D.handle, doorOpenness(c, D.id));
      if (dist(toCar(K.hands[K.hand]), pt) < 0.02) onHandle++;
    }
    if (lastFeet) for (const sd of ['L', 'R']) if (K.planted[sd] && lastFeet.planted[sd]) slid = Math.max(slid, dist(K.feet[sd], lastFeet.feet[sd]));
    lastFeet = { feet: { L: K.feet.L.slice(), R: K.feet.R.slice() }, planted: { ...K.planted } };
  }
  assert.ok(w.events.some((e) => e.type === 'boarded'), 'in and driving');
  for (const ph of ['reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle']) assert.ok(seen.has(ph), `the ${ph} phase played`);
  assert.ok(held > 20 && onHandle >= held - 2, `his hand on the handle as the door moved (${onHandle} of ${held} steps)`);
  assert.ok(slid < 0.002, `a planted foot slid ${slid.toFixed(4)} m`);
  assert.equal(m.carIK, null, 'seated: his own clip');
});

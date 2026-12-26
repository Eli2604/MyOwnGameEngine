import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, sendResident } from '../src/world/life/life.js';
import { GET_IN } from '../src/world/transport/routes/traffic.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { stepCars, newCar } from '../src/sim/cars.js';
import { stepOccupants } from '../src/sim/occupants.js';
import { seatDoor } from '../src/sim/carDoors.js';
import { carShapeOf } from '../src/sim/carShape.js';
import { entryPlan, sampleEntry, slideRun, entryNumbers } from '../src/sim/carEntry.js';
import { boardingClip } from '../src/rig/rigParts.js';

// FEAT-328 (WP-PORTGETIN). Left after WP-GETIN2: "Port City's residents still appear in and out of their cars (the
// traffic's cars, not the world's, until near: no getting in there yet); a sliding door's last run shut is its own
// (out of his reach seated)". Now a resident near the camera whose car is within the world cars' reach has it
// handed over to the world where it stands and gets in step by step; arrived near, out the same; far, the car is the
// traffic's again. And a sliding door pulled shut from the seat is let run on to its latch.

/** Port City's city (seed 7, 300 m), a few residents, at 11:00; the camera (the player) by the first owner's parked car. */
function city() {
  const player = [0, 0, 0];
  const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 11, day: 100, year: 2026, clock: 'fixed' }, ai: { player: { p: player } } };
  const C = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 60, cars: 30, seed: 3, police: false, buses: false, timeSpeed: 1 });
  setCityTime(C, 11, Math.floor(C.t / 86400));
  const r = C.residents.find((q) => q.car && q.car.state === 'parked' && !q.trip);
  const c = r.car;
  player[0] = c.x + 8;
  player[2] = c.z + 8;
  // off to the far side of the city: by car
  let far = null, fd = 0;
  for (const q of C.cars) {
    const d = Math.hypot(q.x - c.x, q.z - c.z);
    if (d > fd) [fd, far] = [d, q];
  }
  sendResident(C, r, { kind: 'out', p: [far.x, C.S.y, far.z], yaw: 0, anim: 'idle' }, 'shop', 3600);
  assert.deepEqual(r.trip.legs.map((L) => L.kind), ['walk', 'drive', 'walk'], 'by car');
  return { sim, C, r, c, player };
}
const dt = 1 / 30;
function step(sim) {
  stepCity(sim, dt);
  stepCars(sim, dt);
  stepOccupants(sim, dt);
  sim.world.time += dt;
}

test('Port City: a resident near the camera gets into his car step by step, drives off in the world\'s car, gets out the same', () => {
  const { sim, C, r, c, player } = city();
  const seen = { in: [], out: [] };
  let P = null, slot = null, jump = 0, prev = null, prevRec = null, standErr = 0, poseErr = 0, carStep = 0, lastP = null, parkedErr = null, seatedAtOff = false, heldOut = false, walkFrom = null;
  for (let k = 0; k < 30 * 400 && r.trip; k++) {
    step(sim);
    const L = r.trip?.legs[r.trip.li], e = r.rec;
    if (L?.phase === 'getIn') {
      P ??= c.phys;
      slot ??= [c.x, c.z, c.yaw];
      assert.equal(c.phys, P, 'one world car for it');
      assert.ok(sim.world.cars.includes(P) && c.held === 'in', 'the world\'s, held while he gets in');
      // (standing in its bay while he gets in)
      standErr = Math.max(standErr, Math.hypot(P.x - slot[0], P.z - slot[1]));
      if (e.boarding && seen.in.at(-1) !== e.boarding.phase) seen.in.push(e.boarding.phase);
    }
    if (c.state === 'out' && c.phys && !seatedAtOff) {
      assert.equal(c.phys, P, 'the same world car drives off');
      seatedAtOff = c.phys.seats.some((s) => s.drive && s.who === e) && c.driver === e;
    }
    // (pulling out of and into its bay: the world car where the lane model has it, give or take its own step)
    // (eased onto it where it stopped off its path, not snapped: GET_IN.catchUp)
    if (c.phys && c.man) {
      if (lastP) carStep = Math.max(carStep, Math.hypot(c.phys.x - lastP[0], c.phys.z - lastP[1]));
      lastP = [c.phys.x, c.phys.z];
      poseErr = Math.max(poseErr, c.man.s > 2 ? Math.hypot(c.phys.x - c.x, c.phys.z - c.z) : 0);
    } else lastP = null;
    if (L?.phase === 'getOut' && parkedErr == null) parkedErr = Math.hypot(c.phys.x - c.x, c.phys.z - c.z);
    if (L?.phase === 'getOut') {
      heldOut ||= c.held === 'out';
      if (e.alighting && seen.out.at(-1) !== e.alighting.phase) seen.out.push(e.alighting.phase);
    }
    if (L?.kind === 'walk' && r.trip.li === 2 && !walkFrom) walkFrom = { at: prevRec, now: e?.p.slice() };
    // (seen: no jump of him from one step to the next, getting in, driving or out)
    if (e && e === prev) jump = Math.max(jump, Math.hypot(e.p[0] - prevRec[0], e.p[2] - prevRec[2]) - (L?.kind === 'drive' && !L.phase ? 20 * dt : 2.5 * dt));
    prev = e;
    prevRec = e?.p.slice();
    // (the camera with him while he drives)
    if (c.state === 'drive' && c.phys) {
      player[0] = c.x + 5;
      player[2] = c.z + 5;
    }
  }
  assert.ok(P, 'his car handed over to the world');
  assert.deepEqual(seen.in.filter((p) => p !== 'walk'), ['reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle'], 'in step by step: the handle, the door, a leg, the seat, the other leg, the door shut');
  assert.ok(standErr < 0.1, `the car stood in its bay while he got in (${standErr.toFixed(3)} m)`);
  assert.ok(seatedAtOff, 'at its wheel as it pulls out');
  assert.ok(poseErr < 0.1 && parkedErr < 0.1, `the world car on the lane model's way in and out of its bays (${poseErr.toFixed(3)} m; parked ${parkedErr?.toFixed(3)} m)`);
  assert.ok(carStep < (2.2 + GET_IN.catchUp) * dt + 0.01, `and never snapped there (${carStep.toFixed(3)} m in a step)`);
  assert.ok(heldOut, 'held the world\'s while he gets out');
  assert.deepEqual(seen.out, ['reach', 'open', 'leg2', 'stand', 'leg1', 'step', 'close', 'release'], 'out step by step');
  assert.ok(jump < 0.05, `no jump of him (${jump.toFixed(3)} m over his pace)`);
  assert.ok(walkFrom?.now && Math.hypot(walkFrom.now[0] - walkFrom.at[0], walkFrom.now[2] - walkFrom.at[2]) < 0.2, 'walks on from where he got out');
  assert.equal(r.cur?.kind, 'shop', 'there');
  assert.ok(Object.values(c.phys?.doorOpen ?? {}).every((u) => u === 0), 'its doors shut');
  assert.ok(!c.phys.seats.some((s) => s.who), 'nobody left in it');
  // the camera away: the car the traffic's again
  player[0] = c.x + 300;
  for (let k = 0; k < 30; k++) step(sim);
  assert.equal(c.phys, null, 'back to the traffic when far');
  assert.ok(!sim.world.cars.includes(P), 'its world car gone');
  assert.equal(c.state, 'parked');
});

test('Port City: a resident far from the camera still gets into his car at once (the traffic\'s), and a get-in given up lets the car go', () => {
  // far: no world car
  {
    const { sim, r, c, player } = city();
    player[0] = c.x + 400;
    let handed = false;
    for (let k = 0; k < 30 * 200 && r.trip?.legs[r.trip.li]?.kind !== 'drive'; k++) {
      step(sim);
      handed ||= !!c.phys;
    }
    assert.ok(!handed && r.trip.legs[r.trip.li].kind === 'drive' && !r.trip.legs[r.trip.li].phase, 'far: in it at once, the traffic\'s');
  }
  // given up half way in: out of its seat, the car let go
  {
    const { sim, C, r, c } = city();
    let k = 0;
    for (; k < 30 * 400 && !(r.rec?.boarding?.phase === 'leg2'); k++) step(sim);
    const P = c.phys, e = r.rec;
    assert.ok(P && e.boarding, 'half way in');
    const slot = r.trip.legs[1].slot;
    sendResident(C, r, { kind: 'out', p: [c.x + 20, C.S.y, c.z], yaw: 0, anim: 'idle' }, 'idle', 600);
    assert.ok(!e.boarding && !P.seats.some((s) => s.who === e || s.coming === e), 'out of it');
    assert.equal(c.held, null, 'let go');
    assert.notEqual(slot.car, c, 'the bay kept for it freed');
    for (let j = 0; j < 30; j++) step(sim);
    assert.equal(c.state, 'parked', 'still in its bay');
  }
});

test('a sliding door pulled shut from the seat runs on by itself to its latch (parts.rig.json carEntry.slideRun)', () => {
  const R = entryNumbers('car').slideRun;
  assert.ok(R?.drag > 0 && R.latch > 0, 'its numbers in the rig file');
  const c = newCar({ length: 5.2, width: 2, height: 2 });
  const s = c.seats.find((q) => seatDoor(c, q)?.type === 'slide');
  assert.ok(s, 'the van\'s seat behind its sliding door');
  const D = seatDoor(c, s), cl = boardingClip('car', 'in');
  const P = entryPlan({ D, S: carShapeOf(c), at: s.at, kind: 'car', drive: false });
  const run = slideRun(P);
  assert.ok(P.uHold > 0.05 && run, 'its last run out of his reach seated');
  // its own run: from the last of his reach, slowing at drag, latched at the latch speed
  assert.ok(Math.abs(run.v * run.v - R.latch * R.latch - 2 * R.drag * run.dc) < 1e-9, 'let go at the speed that carries it to the latch');
  const h = 1 / 240;
  let last = null, released = null, maxDiff = 0;
  const u = [];
  for (let t = cl.phases.find((p) => p[1] === 'close')[0]; t <= cl.length + 1e-9; t += h) {
    const F = sampleEntry(P, cl, Math.min(t, cl.length));
    u.push([t, F.door, F.held]);
    if (last && last[2] === 'inside' && !F.held) released = u.length - 1;
    if (last) maxDiff = Math.max(maxDiff, F.door - last[1]);
    last = u.at(-1);
  }
  assert.ok(maxDiff <= 1e-9, 'it only ever closes');
  assert.ok(released, 'his hand lets go of it');
  const speed = (i) => ((u[i - 1][1] - u[i][1]) * D.open) / h;
  const vHand = speed(released - 1), vOwn = speed(released + 1);
  assert.ok(Math.abs(vHand - run.v) < 0.15 && Math.abs(vOwn - run.v) < 0.15, `the hand's speed the door's own at the let-go (${vHand.toFixed(2)}, ${vOwn.toFixed(2)}, ${run.v.toFixed(2)} m/s)`);
  const shut = u.findIndex((q) => q[1] <= 1e-9);
  assert.ok(shut > released && shut < u.length, 'latched by the clip\'s end');
  assert.ok(Math.abs(speed(shut - 1) - R.latch) < 0.05, `at the latch speed (${speed(shut - 1).toFixed(2)} m/s)`);
  assert.ok(run.tau <= cl.length - cl.phases.find((p) => p[1] === 'settle')[0] + 1e-9, 'its run within the clip');
});

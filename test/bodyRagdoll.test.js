import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { REST as RIG_REST } from '../src/operator/rig.js';
import { BODY } from '../src/rig/suvMesh.js';
import { newCar, initCars, boardCar, stepCars } from '../src/sim/cars.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { driveTo } from '../src/ai/carDriver.js';
import { crashOccupants, stepOccupants, EJECT_DV } from '../src/sim/occupants.js';
import { REST, cabinOf, bodyPartsOf, BODY_SPEC } from '../src/sim/bodyRagdoll.js';
import { blow, outcome, beltInjuries, dashInjuries } from '../src/sim/injury.js';
import { recordCrush } from '../src/sim/crashDeform.js';
import { EnemyRenderer } from '../src/render/enemies.js';
import { CROWD_FIG } from '../src/render/crowdFigures.js';

/**
 * A man thrown out through a windscreen as an articulated ragdoll in the sim's physics
 * (sim/bodyRagdoll.js), hurt part by part (sim/injury.js): the report was a body that moved "as a
 * bad animation" (its hips pinned to a ball the sim threw, the limbs posed round it) and came out
 * hardly hurt. Here: the flight is ballistic from the car's Δv, then he tumbles and slides to rest
 * on the ground; the limbs move against each other within their joints' limits; at the track's
 * crash speed into a wall he is dead or critically hurt, a slow bump does nothing, the belt keeps
 * him to light injuries.
 */
const LONG = { timeout: 10 * 60 * 1000 };
const FRAME = 1 / 60;

test("the sim's ragdoll is the rig's (its rest bones) and the SUV's cabin its body's lines", () => {
  for (const [b, p] of Object.entries(REST)) {
    const q = RIG_REST[b].toArray();
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 2e-3, `${b}: ${p} against the rig's ${q.map((x) => x.toFixed(4))}`);
  }
  const K = cabinOf(newCar({}, { suv: true }));
  assert.ok(Math.abs(K.cowl[0] - BODY.g0) < 0.02 && Math.abs(K.cowl[1] - BODY.roof(BODY.g0)) < 0.02, 'the windscreen from the cowl');
  assert.ok(Math.abs(K.header[1] - BODY.roof(K.header[0])) < 0.02, "to the roof's front");
  assert.ok(Math.abs(K.roof - BODY.roof(-0.5)) < 0.02 && Math.abs(K.half - BODY.gBelt(0.5) + 0.04) < 0.06, 'the roof, the doors');
  assert.ok(Math.abs(K.bonnet - BODY.top(1.9)) < 0.05, 'the bonnet');
  assert.equal(BODY_SPEC.parts.length, 11, 'pelvis, torso, head, two arms in two parts, two legs in two parts');
});

/** The SUV at the origin facing +x, stopped by a crash of Δv dv; its unbelted passenger thrown out on open ground (no voxel world: flat at y = 0). */
function thrown(dv = 10.6) {
  const c = Object.assign(newCar({}, { suv: true }), { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, label: 'SUV' });
  const m = { name: 'passenger', health: 100, belted: false };
  c.seats[1].who = m;
  const sim = { world: { time: 0, events: [], shards: [], enemies: [m], cars: [c] }, ai: null };
  crashOccupants(sim, c, { dv, u0: dv, dir: 1 });
  return { sim, c, m };
}
const qUp = (q) => new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(...q));
const relAngle = (a, b) => {
  const r = new THREE.Quaternion(...a).invert().multiply(new THREE.Quaternion(...b));
  return 2 * Math.acos(Math.min(1, Math.abs(r.w)));
};

test('thrown out at the car\'s Δv: ballistic through the air, then tumbling and sliding to rest on the ground', () => {
  const { sim, m } = thrown();
  const P = bodyPartsOf(sim, m);
  assert.ok(m.ejected && P, 'out, a body of parts');
  const v0 = P.pelvis.vel.slice();
  assert.ok(v0[0] > 0.75 * 10.6 && v0[0] < 1.05 * 10.6, `on at the car's Δv against it (${v0[0].toFixed(1)} m/s)`);
  const S = { world: sim.world, ai: null };
  const air = [], after = [];
  let landed = null, spin = 0, up0 = qUp(m.body.bones.spine.q), upPrev = up0;
  for (let t = 0; t < 12 && !m.body.still; t += FRAME) {
    stepOccupants(S, FRAME);
    S.world.time += FRAME;
    const p = m.body.bones.hips.p;
    const v = P.pelvis.vel ? P.pelvis.vel.slice() : [0, 0, 0];
    if (m.ejected?.landed && landed == null) landed = t;
    (landed == null ? air : after).push({ t, p: p.slice(), v });
    const up = qUp(m.body.bones.spine.q);
    spin += up.angleTo(upPrev);
    upPrev = up;
  }
  assert.ok(m.body.still, 'at rest in the end');
  assert.ok(air.length > 15, `a flight (${air.length} steps)`);
  // in the air (past the first moment, out over the bonnet): its horizontal speed kept, its vertical one taken by gravity
  const A = air.slice(6, -2);
  const h0 = Math.hypot(A[0].v[0], A[0].v[2]), h1 = Math.hypot(A.at(-1).v[0], A.at(-1).v[2]);
  assert.ok(Math.abs(h1 - h0) / h0 < 0.12, `the horizontal speed kept in the air (${h0.toFixed(2)} → ${h1.toFixed(2)} m/s)`);
  const g = -(A.at(-1).v[1] - A[0].v[1]) / (A.at(-1).t - A[0].t);
  assert.ok(Math.abs(g - 9.81) < 1.5, `falling at g (${g.toFixed(2)} m/s²)`);
  // then on the ground: sliding and rolling on, slowed by friction to a stop
  const p0 = after[0].p, p1 = after.at(-1).p;
  assert.ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.5, `slid on along the ground (${Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(2)} m)`);
  const sp = after.map((q) => Math.hypot(q.v[0], q.v[2]));
  assert.ok(sp.at(-1) < 0.3 && Math.max(...sp.slice(-30)) < Math.max(...sp.slice(0, 10)), 'and slowed to a stop');
  assert.ok(m.p[0] > 5, `metres on from the car (${m.p[0].toFixed(1)} m)`);
  // tumbling: his trunk turned over, not carried along upright
  assert.ok(spin > Math.PI / 2, `tumbling (his trunk turned through ${((spin * 180) / Math.PI).toFixed(0)}°)`);
});

test('its limbs swing against each other by their own inertia, within their joints\' limits (not one rigid pose)', () => {
  const { sim, m } = thrown();
  const S = { world: sim.world, ai: null };
  const span = { arm: [Infinity, -Infinity], leg: [Infinity, -Infinity], knee: [Infinity, -Infinity] };
  const thighAxis = new THREE.Vector3(0, -1, 0);
  let worstThigh = 0;
  for (let t = 0; t < 3; t += FRAME) {
    stepOccupants(S, FRAME);
    S.world.time += FRAME;
    const B = m.body.bones;
    const put = (k, a) => ((span[k][0] = Math.min(span[k][0], a)), (span[k][1] = Math.max(span[k][1], a)));
    put('arm', relAngle(B.spine.q, B.upperArmR.q));
    put('leg', relAngle(B.hips.q, B.thighL.q));
    put('knee', relAngle(B.thighL.q, B.shinL.q));
    // the hip's swing: the thigh's axis against the pelvis's, inside its cone (1.2 rad) and a little give
    const r = new THREE.Quaternion(...B.hips.q).invert().multiply(new THREE.Quaternion(...B.thighL.q));
    worstThigh = Math.max(worstThigh, thighAxis.clone().applyQuaternion(r).angleTo(thighAxis));
  }
  for (const [k, [a, b]] of Object.entries(span)) assert.ok(b - a > 0.3, `${k}: moved against its parent through ${(b - a).toFixed(2)} rad`);
  assert.ok(worstThigh < 1.2 + 0.35, `the hip within its limit (${worstThigh.toFixed(2)} rad)`);
});

test('injuries by body part from each blow: thresholds', () => {
  const m = {};
  assert.equal(blow(m, 'head', { v: 2, surface: 'concrete' }).length, 0, 'a head bumped at 2 m/s: nothing');
  assert.match(blow(m, 'head', { v: 6, surface: 'concrete' })[0].what, /skull fracture/);
  assert.ok(blow(m, 'head', { v: 12, surface: 'brick', along: 0.9 }).some((q) => q.ais === 6), 'head first into brick at 12 m/s: unsurvivable');
  assert.equal(outcome(m).state, 'dead');
  const k = {};
  assert.match(blow(k, 'thighL', { v: 10, J: 400, surface: 'steel' })[0].what, /left femur broken/, 'a knee into the dash at 10 m/s: ~8 kN');
  assert.equal(blow({}, 'thighL', { v: 3, J: 1e4, surface: 'steel' }).length, 0, "a contact solver's impulse is not a blow (bounded by the part's mass and speed)");
  assert.equal(dashInjuries({}, 4.5).length, 0, 'unbelted, a slow bump (4.5 m/s): nothing');
  const b = {};
  beltInjuries(b, 10.6, { bags: true });
  assert.ok(b.injuries.length > 0 && b.injuries.every((q) => q.ais <= 2) && outcome(b).state === 'minor', `belted at the track's Δv: light (${b.injuries.map((q) => q.what).join(', ')})`);
});

/** The SUV on flat ground driven into a brick wall at `speed`, its driver belted or not. */
function wallRun({ belted = false, speed = 11 } = {}) {
  const sim = createSimulation({
    world: { size: [40, 4, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true,
    objects: [{ type: 'suv', params: { belts: belted ? 'on' : 'off' }, x: 8, z: 10 }, { type: 'wall', params: { length: 8, height: 1.6, thickness: 0.6, material: 'brick' }, x: 30, y: 'auto', z: 10, rotation: 90 }],
  });
  const w = sim.world;
  const [c] = initCars(w);
  const m = { name: 'driver', p: [c.x, 0, c.z], health: 100, belted };
  w.enemies.push(m);
  boardCar(c, m, 0);
  driveTo(c, [31, 0, 10], { speed, direct: true, through: true });
  const crash = () => w.events.find((e) => e.type === 'crash');
  for (let t = 0; t < 14 && !crash(); t += FRAME) {
    stepCars(sim, FRAME);
    stepOccupants(sim, FRAME);
    w.time += FRAME;
  }
  for (let t = 0; t < 8; t += FRAME) {
    stepCars(sim, FRAME);
    stepOccupants(sim, FRAME);
    w.time += FRAME;
  }
  return { w, c, m, crash: crash() };
}

test('unbelted into a wall at ~40 km/h: thrown out, dead or critically hurt, injured part by part (the head, the chest, the legs...)', LONG, () => {
  const { w, m, crash } = wallRun({ speed: 11.5 });
  assert.ok(crash && crash.dv >= EJECT_DV, `a hard crash (${crash?.dv?.toFixed(1)} m/s)`);
  assert.ok(m.ejected && m.body, 'thrown out as a body');
  const O = outcome(m);
  assert.ok(O.state === 'dead' || O.state === 'critical', `${O.state} (ISS ${O.iss}): ${m.injuries.map((q) => `${q.what} [${q.surface} ${q.v} m/s]`).join(', ')}`);
  assert.ok(m.dead || m.body.still, 'lying where he came to rest');
  const regions = new Set(m.injuries.map((q) => q.region));
  for (const r of ['head', 'chest', 'legs']) assert.ok(regions.has(r), `hurt in the ${r}`);
  assert.ok(w.events.some((e) => e.type === (m.dead ? 'killed' : 'injured') && e.injuries?.length), 'the news of it, with his injuries');
});

test('a slow bump, unbelted: no injuries; belted at the same hard crash: light ones, held in his seat', LONG, () => {
  const slow = wallRun({ speed: 2.5 });
  assert.ok(!(slow.m.injuries ?? []).length && !slow.m.ejected, `a bump at 2.5 m/s: none (${(slow.m.injuries ?? []).map((q) => q.what)})`);
  const b = wallRun({ belted: true, speed: 11.5 });
  assert.ok(b.crash && b.crash.dv >= EJECT_DV, `as hard a crash (${b.crash?.dv?.toFixed(1)} m/s)`);
  assert.ok(b.c.seats[0].who === b.m && !b.m.ejected, 'held in his seat');
  assert.ok((b.m.injuries ?? []).every((q) => q.ais <= 2) && b.m.health > 80, `light (${(b.m.injuries ?? []).map((q) => q.what).join(', ') || 'none'})`);
});

test('drawn where the sim has him: the plain stand-in and the crowd one posed from the ragdoll', () => {
  const { sim, m } = thrown();
  const S = { world: sim.world, ai: null };
  for (let t = 0; t < 0.4; t += FRAME) {
    stepOccupants(S, FRAME);
    S.world.time += FRAME;
  }
  const R = new EnemyRenderer(new THREE.Scene(), null);
  R.update({ enemies: [m], time: 0 }, 0);
  const P = R.figures[0];
  P.g.updateMatrixWorld(true);
  const hips = P.hips.getWorldPosition(new THREE.Vector3()).toArray(), want = m.body.bones.hips.p;
  assert.ok(Math.hypot(hips[0] - want[0], hips[1] - want[1], hips[2] - want[2]) < 1e-3, 'the plain figure: its hips at the pelvis');
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(P.torso.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(up.angleTo(qUp(m.body.bones.spine.q)) < 1e-3, 'its trunk turned as his is');
  R.standIns([m], 0);
  const M = new THREE.Matrix4();
  R.crowd.mesh.getMatrixAt(0, M);
  const h = new THREE.Vector3(0, CROWD_FIG.hip, 0).applyMatrix4(M).toArray();
  assert.ok(Math.hypot(h[0] - want[0], h[1] - want[1], h[2] - want[2]) < 1e-3, 'the crowd figure: its hips at the pelvis');
});

test('out through the hole his head tears in the windscreen (sim/crashGlass.js), past the frame and the crushed nose', () => {
  const { sim, c, m } = thrown();
  const O = c.windscreenOpening;
  assert.ok(c.windscreen === 'shattered' && O?.open && O.r > 0.2, 'the glass torn open');
  // his chest crosses the pane's plane within the hole (car frame: the car at the origin facing +x)
  const S = { world: sim.world, ai: null };
  let crossed = null;
  const side = (p) => (p[0] - O.at[0]) * O.n[0] + (p[1] - O.at[1]) * O.n[1];
  let prev = side(m.body.bones.spine.p);
  for (let t = 0; t < 0.5 && !crossed; t += FRAME) {
    stepOccupants(S, FRAME);
    S.world.time += FRAME;
    const p = m.body.bones.spine.p, d = side(p);
    if (prev < 0 && d >= 0) crossed = p.slice();
    prev = d;
  }
  if (crossed) assert.ok(Math.hypot(crossed[1] - O.at[1], crossed[2] - O.at[2]) < O.r + 0.3, `through the hole (${crossed.map((x) => x.toFixed(2))}, the hole at ${O.at.map((x) => x.toFixed(2))})`);
  else assert.ok(side(m.body.bones.spine.p) > 0 && Math.abs(m.body.bones.spine.p[2] - O.at[2]) < O.r + 0.2, 'his chest already out, in line with the hole');
  // a crushed nose: the cabin's hull built from the crushed shape (sim/crashDeform.js)
  const hard = Object.assign(newCar({}, { suv: true }), { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, label: 'SUV2' });
  hard.wreck = {};
  recordCrush(hard, { d: 12, dir: 1 });
  assert.ok(hard.wreck?.hits?.length, 'its nose crushed');
  const m2 = { name: 'b', health: 100, belted: false };
  hard.seats[0].who = m2;
  const sim2 = { world: { time: 0, events: [], shards: [], enemies: [m2], cars: [hard] }, ai: null };
  crashOccupants(sim2, hard, { dv: 10, u0: 10, dir: 1 });
  assert.ok(m2.body, 'thrown out of a crushed car too');
});

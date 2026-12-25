import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { addGroundProp, stepGroundProps, kickBall, ballPhysics, BALL_PHYSICS, PROP_RIGS } from '../src/sim/groundProps.js';
import { coreOfRig, coreShape } from '../src/physics/rigCore.js';
import { sharedWorld } from '../src/physics/vehicleCore.js';
import { MAT } from '../src/sim/materials.js';

// ENG-16 stage 1 (WP-RIGID1): the first user moved onto the one rigid-body core: the football of FEAT-258 (sim/groundProps.js),
// a sphere from its rig file's core in the world's one PhysicsWorld, against its old point model ('legacy') kept to compare.

function world(ground, { snow = false, size = [120, 4, 16] } = {}) {
  const weather = snow ? { ambient: -6, snowCover: 0.25, sunshine: 0, windSpeed: 0 } : { ambient: 15, windSpeed: 0 };
  const sim = createSimulation({ world: { size, h: 0.2, ground }, weather, noFire: true });
  if (snow) sim.world.snow.rho.fill(100);
  return sim;
}
/** A ball kicked along +x on a ground, stepped for T s at dt: where it went, when it stopped, its first landing, its peak and its bounces. */
function kick(physics, ground, { snow = false, speed = 9, loft = 0, dt = 1 / 30, T = 16, wall = null } = {}) {
  const sim = world(ground, { snow });
  const w = sim.world;
  const b = addGroundProp(w, { kind: 'ball', p: [6, 0.2, 8] });
  b.physics = physics;
  stepGroundProps(sim, dt);
  if (wall != null) {
    const gy = Math.round(b.p[1] / w.h);
    for (let y = gy; y < gy + 5; y++) for (let z = 30; z < 50; z++) w.setVoxel(w.idx(Math.round(wall / w.h), y, z), MAT.brick);
  }
  kickBall(w, b, Math.PI / 2, speed, { loft });
  let stop = null, land = null, peak = 0, maxX = 0, wasUp = false, peaks = [], top = 0;
  for (let t = 0; t < T; t += dt) {
    w.time = (w.time ?? 0) + dt;
    stepGroundProps(sim, dt);
    peak = Math.max(peak, b.y);
    maxX = Math.max(maxX, b.p[0]);
    if (b.y > 0) (wasUp = true), (top = Math.max(top, b.y));
    else if (wasUp) {
      if (land == null) land = b.p[0] - 6;
      peaks.push(top);
      wasUp = false;
      top = 0;
    }
    if (stop == null && b.v[0] === 0 && b.v[1] === 0) stop = t;
  }
  return { x: b.p[0] - 6, z: b.p[2] - 8, stop, land, peak, peaks, maxX, b, w };
}

test('the football\'s rig file has its core: a sphere of its radius, a thin shell\'s inertia; its body in the world\'s one PhysicsWorld', () => {
  const [file, id] = PROP_RIGS.ball.split('#');
  const C = coreOfRig(file, id);
  assert.equal(C?.shape, 'sphere');
  assert.ok(C.inertiaK > 0.6 && C.inertiaK < 0.7, 'a shell');
  assert.equal(coreShape(C, { radius: 0.2 }).r, 0.2, 'its radius from prop.radius over the file\'s');
  assert.equal(BALL_PHYSICS.default, 'core');
  const r = kick('core', 'mud', { speed: 3, T: 0.5 });
  assert.equal(ballPhysics(r.b, r.w), 'core');
  const PW = sharedWorld(r.w);
  const B = PW.bodies.find((x) => x.userData?.prop === r.b);
  assert.ok(B && B.userData.vehicle === 'prop', 'one body of the shared world, stepped in the frame as the vehicles\' are');
  assert.ok(Math.abs(B.mass - 0.43) < 1e-9, 'its mass the rig\'s');
  assert.ok(Math.abs(B.Ilocal[0] - C.inertiaK * 0.43 * 0.11 * 0.11) < 1e-9, 'its inertia k·m·r²');
  assert.ok(!Object.keys(r.b).includes('_body'), 'its body not saved with the prop');
  // a prop without a voxel world (the drawing's test) stays on the old model
  assert.equal(ballPhysics({ ref: PROP_RIGS.ball }, { groundProps: [] }), 'legacy');
});

test('rolling on the ground: the same distance and stopping time as the old model, within 2 % (soil, mud, snow)', () => {
  for (const [ground, o] of [['soil', { speed: 4 }], ['mud', { speed: 9 }], ['soil', { speed: 9, snow: true }]]) {
    const L = kick('legacy', ground, o), C = kick('core', ground, o);
    const tag = `${ground}${o.snow ? ' in snow' : ''} at ${o.speed} m/s`;
    assert.ok(L.stop != null && C.stop != null, `${tag}: both stop`);
    assert.ok(Math.abs(C.x - L.x) < 0.02 * L.x, `${tag}: ${C.x.toFixed(2)} m on the core, ${L.x.toFixed(2)} m before`);
    assert.ok(Math.abs(C.stop - L.stop) < 0.15, `${tag}: stops at ${C.stop.toFixed(2)} s, ${L.stop.toFixed(2)} s before`);
    assert.ok(Math.abs(C.z) < 1e-3, `${tag}: straight on`);
  }
});

test('a lofted kick: the same flight to its first landing; its bounces the materials\' (lower on mud than the old fixed 0.55)', () => {
  const o = { speed: 12, loft: 0.25, dt: 1 / 120, T: 4 };
  const L = kick('legacy', 'mud', o), C = kick('core', 'mud', o);
  assert.ok(Math.abs(C.land - L.land) < 0.03 * L.land, `lands at ${C.land.toFixed(2)} m, ${L.land.toFixed(2)} m before`);
  assert.ok(Math.abs(C.peak - L.peak) < 0.05 * L.peak, `its peak ${C.peak.toFixed(2)} m, ${L.peak.toFixed(2)} m before`);
  assert.ok((C.peaks[1] ?? 0) < (L.peaks[1] ?? 0), `its first bounce ${(C.peaks[1] ?? 0).toFixed(3)} m, ${(L.peaks[1] ?? 0).toFixed(3)} m before (rubber on mud)`);
});

test('a wall: it comes back off it, as before; deterministic', () => {
  for (const physics of ['legacy', 'core']) {
    const r = kick(physics, 'mud', { speed: 6, T: 6, wall: 12 });
    assert.ok(r.maxX < 12 && r.maxX > 11.5, `${physics}: up to the wall (${r.maxX.toFixed(2)} m)`);
    assert.ok(r.x + 6 < r.maxX - 0.3, `${physics}: back off it (${(r.x + 6).toFixed(2)} m)`);
  }
  const a = kick('core', 'mud', { speed: 6, T: 6, wall: 12 }), b = kick('core', 'mud', { speed: 6, T: 6, wall: 12 });
  assert.deepEqual([a.x, a.z, a.stop], [b.x, b.z, b.stop], 'the same run twice');
});

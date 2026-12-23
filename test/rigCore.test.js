// FEAT-176: the car's, the boats' and the frigate's pivots are their rig files' joints, driven by the simulation's state
// (car.rig.json, boats.rig.json, frigate.rig.json; rig/rigFiles.js jointsPose); FEAT-203: the vehicles' and boats'
// physics cores from their rig files (physics/rigCore.js: car.rig.json, heli.rig.json, boats.rig.json), the same bodies
// as the code built (the old builders kept here as the golden).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { rigOf } from '../src/rig/rigFiles.js';
import { skeletonFromJoints } from '../src/rig/rigSkeleton.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { buildCarMesh, buildBoatMesh, CAR_OBJECT } from '../src/rig/vehicleMeshes.js';
import { coreOfRig, coreShape, coreBodyOptions, hullPoints } from '../src/physics/rigCore.js';
import { CAR_CORE } from '../src/physics/carCore.js';
import { heliShape, HELI_CORE } from '../src/physics/heliCore.js';
import { hullShape, BOAT_CORE } from '../src/physics/boatCore.js';
import { chassisClearance } from '../src/physics/carCore.js';
import { rowBoatHull } from '../src/sim/buoyancy.js';

await loadObjectFiles([CAR_OBJECT]);

test('FEAT-176: the plain car’s wheels steer and roll by its file’s joints', () => {
  const m = buildCarMesh({});
  assert.equal(m.joints.length, 8, 'four steers and four wheels driven');
  m.pose({ steer: 0.3, spinF: 2, spinR: 5 });
  for (const w of m.wheels) {
    assert.equal(w.steer.rotation.y, w.front ? 0.3 : 0, 'the front steered, the rear straight');
    assert.equal(w.spin.rotation.z, w.front ? -2 : -5, 'each rolls the way it did (scale -1)');
  }
  m.pose({ steer: 0.1, steerRear: -0.05, spinF: 0, spinR: 0 });
  assert.equal(m.wheels.find((w) => !w.front).steer.rotation.y, -0.05, 'a rear steer when the state has one');
  // (the file's joints are its skeleton in the Rig: editable, saved back)
  const S = skeletonFromJoints(rigOf('car').joints);
  assert.ok(S.bones.find((b) => b.name === 'wheelFL').parent === 'steerFL');
  m.dispose();
});

test('FEAT-176: the motor boat’s outboard and propeller, the row boats’ oars, boom, tiller and outboard by boats.rig.json', async () => {
  const B = buildBoatMesh({});
  const J = rigOf('boats', 'motorBoat').joints;
  assert.deepEqual(B.motor.position.toArray(), J.motor.pivot, 'at the file’s pivot');
  B.pose({ steer: 0.4, prop: 3 });
  assert.equal(B.motor.rotation.y, -0.4);
  assert.equal(B.prop.rotation.x, 3);
  B.pose({ steer: 2 });
  assert.equal(B.motor.rotation.y, J.motor.min, 'within its limits');
  B.dispose();
  // (WP-E: drawn from its library object, named by its rig file; its hull's paint its own colour, its glass wet)
  assert.equal(rigOf('boats', 'motorBoat').object, 'ships/boats/motor-launch');
  const C = buildBoatMesh({ color: '#2050a0' });
  assert.equal(C.model.id, 'ships/boats/motor-launch');
  for (const n of ['Hull', 'Strake', 'Cabin', 'Glass', 'Outboard', 'Propeller']) assert.ok(C.model.pieces.has(n), n);
  assert.ok(C.model.meshesOf('Hull').every((m) => m.material === C.hullMat));
  assert.equal(C.hullMat.color.getHexString(), new THREE.Color('#2050a0').getHexString());
  assert.ok(C.prop.parent === C.motor, 'the propeller on the outboard');
  assert.deepEqual(C.prop.position.toArray().map((v) => +v.toFixed(6)), J.prop.pivot, 'at the file’s pivot under it');
  assert.ok(C.model.meshesOf('Propeller').length && C.model.meshesOf('Propeller').every((m) => C.prop.children.includes(m.parent) || m.parent.parent === C.prop));
  C.dispose();
  const { buildRowBoatMesh } = await import('../src/render/rowBoatMesh.js');
  const R = buildRowBoatMesh({ length: 4.3, beam: 1.45, depth: 0.62, thwarts: 3, oars: true });
  const row = { oars: [{ out: true, sweep: 0.4, dip: 0.5 }, { out: true, sweep: 0.4, dip: 0.5 }] };
  R.setOars(row);
  const piv = R.group.children.filter((c) => c.visible && c.children.length === 1 && c.children[0].type === 'Group');
  const sweeps = piv.map((p) => p.rotation.y).sort((a, b) => a - b);
  assert.deepEqual(sweeps, [-0.4, 0.4], 'each oar swept about its rowlock (the port one the other way)');
  const dips = piv.map((p) => Math.abs(p.children[0].rotation.x));
  for (const d of dips) assert.ok(Math.abs(d - 0.28 * 0.5) < 1e-12, 'dipped by the file’s scale');
});

test('FEAT-176: the frigate’s wheel, capstan, rudder, yards, boom, gaff and guns are her file’s joints', async () => {
  const J = rigOf('frigate').joints;
  for (const k of ['wheel', 'capstan', 'rudder', 'foreYard', 'mainYard', 'boom', 'gaff', 'guns']) assert.ok(J[k], k);
  const { jointValue } = await import('../src/render/frigate.js');
  assert.equal(jointValue(J.wheel, -0), -0, 'a joint of no scale or limits: the value as it is (her drawing the same)');
  assert.equal(jointValue(J.gaff, 0.5), 0.4, 'the gaff 0.8 of the boom');
  assert.equal(jointValue(J.rudder, 1), (35 * Math.PI) / 180, 'the rudder within her 35°');
  const { frigateLayout } = await import('../src/vehicles/water/frigateLayout.js');
  const L = frigateLayout();
  assert.deepEqual(J.wheel.pivot, L.wheel.centre);
  assert.deepEqual(J.capstan.pivot, L.capstan.at);
  assert.deepEqual(J.rudder.stock, L.rudder.axis);
  const S = skeletonFromJoints(J);
  assert.equal(S.bones.length, Object.keys(J).length, 'her skeleton in the Rig');
});

/* ---------------- FEAT-203: the cores as the code built them (the old builders, kept as the golden) ---------------- */
const oldChassis = (S, clear) => {
  const top = Math.max(clear + 0.35, S.H * 0.96);
  const hl = S.L / 2 - 0.02, hw = S.W / 2 - 0.02;
  const bev = Math.min(0.3, (top - clear) * 0.3);
  const pts = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    pts.push([x * (hl - bev), clear, z * (hw - bev * 0.7)]);
    pts.push([x * hl, clear + bev, z * hw], [x * hl, top, z * hw]);
  }
  return pts;
};
const oldHull = (hull) => {
  const pts = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const x = hull.x0 + ((hull.x1 - hull.x0) * i) / n;
    const xi = Math.max(hull.x0 + 1e-3, Math.min(hull.x1 - 1e-3, x));
    const k = hull.keel(xi), s = hull.sheer(xi);
    for (const t of [0, 0.35, 1]) {
      const y = k + (s - k) * t;
      const hb = hull.half(xi, Math.min(s - 1e-4, Math.max(k + 1e-4, y)));
      pts.push([x, y, hb], [x, y, -hb]);
    }
  }
  return pts;
};
const verts = (shape) => JSON.stringify(shape.verts ?? shape.points ?? shape.vertices ?? null);

test('FEAT-203: the car’s chassis, the helicopter’s airframe and a boat’s hull from their rig files: the bodies the code built', async () => {
  const { ConvexHull } = await import('../src/physics/shapes.js');
  assert.equal(coreOfRig('car', 'carPlain'), CAR_CORE);
  for (const S of [{ L: 4.2, W: 1.8, H: 1.45, maxStep: 0.18 }, { L: 6.8, W: 2.4, H: 2.9, maxStep: 0.3 }, { L: 3.1, W: 1.5, H: 1.2, maxStep: 0.12 }]) {
    const clear = chassisClearance(S, 0.2);
    const a = coreShape(CAR_CORE, { spec: S, clear }), b = new ConvexHull(oldChassis(S, clear));
    assert.equal(verts(a), verts(b), `the chassis of a ${S.L} m car`);
  }
  assert.deepEqual(coreBodyOptions(CAR_CORE, { mass: 1000 }), { material: 'steel', linearDamping: 0, angularDamping: 0.05, mass: 1000 });
  assert.equal(2 * Math.PI * CAR_CORE.suspension.hz, 2 * Math.PI * 1.6);
  // the helicopter: the same four parts at the same places
  const H = heliShape();
  assert.equal(H.type, 'compound');
  const parts = (H.children ?? H.parts).map((c) => [c.shape.type, c.shape.r ?? null, JSON.stringify(c.pos ?? c.position)]);
  assert.deepEqual(parts.map((p) => p[0]), ['box', 'capsule', 'capsule', 'capsule']);
  assert.deepEqual(parts.map((p) => p[1]), [null, 0.32, 0.06, 0.06]);
  assert.deepEqual(coreBodyOptions(HELI_CORE), { material: 'aluminium', linearDamping: 0.02, angularDamping: 0.1, gravityScale: 0 });
  assert.equal(HELI_CORE.mass, 7000);
  // a boat: its hull's points as before, its stuff by its spec
  const hull = rowBoatHull({ length: 4.3, beam: 1.45, depth: 0.62 });
  assert.deepEqual(hullPoints(BOAT_CORE, hull), oldHull(hull));
  assert.equal(verts(hullShape(hull)), verts(new ConvexHull(oldHull(hull))));
  assert.equal(coreBodyOptions(BOAT_CORE, { material: 'aluminium' }).material, 'aluminium');
  assert.equal(coreBodyOptions(BOAT_CORE, { material: 'steel' }).material, 'wood', 'what its core allows, else wood');
  void THREE;
});

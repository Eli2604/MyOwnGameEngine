import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { newCar, SEAT_DROP } from '../src/sim/cars.js';
import { carToWorld } from '../src/sim/carPhysics.js';
import { carDoors, seatDoor, doorOpenness, doorPoint, inDoor, standX } from '../src/sim/carDoors.js';
import { carShapeOf } from '../src/sim/carShape.js';
import { exitSequence, setDoor, DOOR_OPEN, doorOf } from '../src/sim/occupants.js';
import { buildShapedCar, poseShapedDoors, SHAPED_OBJECTS } from '../src/render/carShape.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { carEntryIK } from '../src/render/enemies.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { boardingClip } from '../src/rig/rigParts.js';
import { openScenario } from './scenes.js';
import { defaultParams } from '../src/models/index.js';

// FEAT-260. The user, 2026-12-24 (?scenario=winterMorning): "the driver getting into the car isn't using a
// proper rigged animation with opening the door and taking place at the seat!" A shaped car's doors are
// rigged parts of its body (their numbers in its rig file), and getting in and out goes by them: to the
// handle, the hand on it, the door swung open, in and down onto the seat, the door pulled shut; out the
// same way back.

await loadObjectFiles(SHAPED_OBJECTS);
const SIZES = { sedan: [4.2, 1.8, 1.45], suv: [4.4, 1.85, 1.8], van: [5.2, 2, 2], truck: [7.5, 2.4, 3] };

test('the doors are the rig file\'s: hinged on the front edge clear of the arches, the handles by the rear edge; a van\'s back doors slide', () => {
  for (const fam of ['sedan', 'suv', 'van', 'truck']) assert.ok(rigOf('shaped-cars', fam).doors?.list, `${fam}: its doors in shaped-cars.rig.json`);
  for (const [fam, [L, W, H]] of Object.entries(SIZES)) {
    const c = newCar({ length: L, width: W, height: H });
    const S = carShapeOf(c), D = carDoors(c);
    assert.equal(S.family, fam);
    assert.ok(D.doorFL && D.doorFR, `${fam}: front doors`);
    for (const d of Object.values(D)) {
      assert.ok(d.x1 - d.x0 > 0.8 && d.x1 - d.x0 < 1.6, `${fam} ${d.id}: ${(d.x1 - d.x0).toFixed(2)} m long`);
      // its handle outside its skin on its side, under the belt; shut, inDoor's skin is its
      assert.equal(Math.sign(d.handle[2]), d.side);
      assert.ok(d.handle[1] < S.belt && d.handle[1] > S.belt - 0.2);
      const mid = (d.x0 + d.x1) / 2, y = (d.y0 + Math.min(d.y1, S.belt)) / 2;
      assert.ok(inDoor(d, mid, y, d.side * (W / 2 - 0.02), S), `${fam} ${d.id}: its skin`);
      assert.ok(!inDoor(d, mid, y, -d.side * (W / 2 - 0.02), S), 'not the other side');
      // open: a hinge swings its handle out from the body and forward round the hinge, a slide back along it
      const o = doorPoint(d, d.handle, 1);
      if (d.type === 'hinge') {
        assert.ok(Math.abs(o[2]) > Math.abs(d.handle[2]) + 0.6 && o[0] > d.handle[0], `${fam} ${d.id}: swung out (${o.map((v) => v.toFixed(2))})`);
        assert.ok(Math.abs(Math.hypot(o[0] - d.hinge[0], o[2] - d.hinge[2]) - Math.hypot(d.handle[0] - d.hinge[0], d.handle[2] - d.hinge[2])) < 1e-9, 'round its hinge');
      } else assert.ok(o[0] < d.handle[0] - 0.9 && Math.abs(o[2]) > Math.abs(d.handle[2]), `${fam} ${d.id}: slid back`);
    }
    // the front seats' doors are the front doors; he stands at the opening, outside it
    for (const s of c.seats.slice(0, 2)) {
      const d = seatDoor(c, s);
      assert.equal(d.id, s.at[2] < 0 ? 'doorFL' : 'doorFR');
      const x = standX(d, s.at[0]);
      assert.ok(x > d.x0 - 0.25 && x < d.x1, `${fam}: he stands at its opening (${x.toFixed(2)} in ${d.x0.toFixed(2)}..${d.x1.toFixed(2)})`);
      assert.equal(doorOf(c, s).id, d.id);
    }
  }
  assert.equal(carDoors(newCar({ length: 5.2, width: 2, height: 2 })).doorRL.type, 'slide');
  // the getting-in clip has his hand on the handle outside, then on the inside one as he pulls it shut
  const K = boardingClip('car', 'in');
  assert.ok(K.hand?.outside?.length && K.hand?.inside?.length, 'car.getIn: its hand tracks (parts.rig.json)');
});

test('drawn: the paint over each door swings on its hinge in its shader, its side glass on its pivot, no triangle torn across a door\'s edge', () => {
  for (const [fam, [L, W, H]] of Object.entries(SIZES)) {
    const c = newCar({ length: L, width: W, height: H });
    const m = buildShapedCar(c);
    const g = m.paint.geometry, A = g.attributes.aDoor.array, I = g.index.array;
    assert.ok(m.doors.length >= 2, `${fam}: its doors`);
    // each triangle wholly the body's or one door's
    let mixed = 0;
    const n = new Array(m.doors.length + 1).fill(0);
    for (let t = 0; t < I.length; t += 3) {
      if (A[I[t]] !== A[I[t + 1]] || A[I[t]] !== A[I[t + 2]]) mixed++;
      n[A[I[t]]]++;
    }
    assert.equal(mixed, 0, `${fam}: no triangle across a door's edge`);
    for (let k = 1; k < n.length; k++) assert.ok(n[k] > 10, `${fam} ${m.doors[k - 1].id}: ${n[k]} triangles of skin`);
    assert.equal(g.attributes.position.count, g.attributes.color.count, 'every point its colour');
    // shut: nothing turned; open: the door's angle in the shader, the glass's pivot turned the same way
    assert.equal(poseShapedDoors(m, c), 0);
    setDoor(c, 'doorFL', DOOR_OPEN);
    assert.equal(poseShapedDoors(m, c), 1);
    const d = m.doors.find((q) => q.id === 'doorFL');
    const V = m.doorU.uDoor.value[d.k];
    assert.ok(Math.abs(V.z - d.D.side * d.D.open) < 1e-9 && V.w === 0, `${fam}: the left front door at its open angle (${V.z.toFixed(2)})`);
    if (d.glass) {
      // a point of its glass where the sim has the door's point
      m.body.updateMatrixWorld(true);
      const p = new THREE.Vector3().fromBufferAttribute(d.glass.geometry.attributes.position, d.glass.geometry.index.array[0]);
      const want = doorPoint(d.D, [p.x, p.y, p.z], 1);
      p.applyMatrix4(d.glass.matrixWorld).applyMatrix4(new THREE.Matrix4().copy(m.body.matrixWorld).invert());
      assert.ok(p.distanceTo(new THREE.Vector3(...want)) < 1e-6, `${fam}: its glass with it`);
    }
    // the shader's turn and the sim's are one (DOOR_GLSL carDoorMove: about the hinge by the angle)
    const q = [d.D.x0 + 0.05, 0.6, d.D.side * W / 2];
    const a = V.z, dx = q[0] - V.x, dz = q[2] - V.y;
    const sh = [V.x + Math.cos(a) * dx + Math.sin(a) * dz, q[1], V.y - Math.sin(a) * dx + Math.cos(a) * dz];
    const sim = doorPoint(d.D, q, 1);
    assert.ok(Math.hypot(sh[0] - sim[0], sh[2] - sim[2]) < 1e-9);
    setDoor(c, 'doorFL', 0);
    m.dispose();
  }
});

/** A shaped car standing in a yard, its driver to walk up and get in. */
function yard() {
  const sim = createSimulation({ world: { size: [40, 4, 24], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'car', params: { crewMen: 1, crewKind: 'civilian', crewBoard: 'walk in', driveToX: 30, driveToZ: 12 }, x: 10, z: 12 }] });
  return { sim, w: sim.world };
}

test('a man getting in by the door: his hand on its handle, the door swung open and shut again, he ends at the seat point, at the wheel', () => {
  const { sim, w } = yard();
  let open = 0, outside = 0, inside = 0, near = 0;
  const phases = [];
  while (w.time < 25 && !(w.events ?? []).some((e) => e.type === 'boarded')) {
    sim.step(sim.dt);
    const c = w.cars?.[0], m = w.enemies?.[0];
    if (!c || !m?.boarding) continue;
    if (phases.at(-1) !== m.boarding.phase) phases.push(m.boarding.phase);
    open = Math.max(open, doorOpenness(c, 'doorFL'));
    // (step by step, FEAT-328: his hand on the door's handle while it moves the door, sim/carEntry.js)
    const K = m.carIK;
    if (K?.held) {
      // his hand's target the handle where the door has it (outside, his right; inside, his left)
      const D = carDoors(c).doorFL;
      const inn = K.held === 'inside', H = K.hands[K.hand];
      const p = carToWorld(c, doorPoint(D, inn ? D.inside : D.handle, doorOpenness(c, 'doorFL')));
      if (Math.hypot(p[0] - H[0], p[1] - H[1], p[2] - H[2]) < 0.02) near++;
      if (inn) (inside++, assert.equal(K.hand, 'L'));
      else (outside++, assert.equal(K.hand, 'R'));
      const ik = carEntryIK(m);
      assert.ok(ik.hands[K.hand] instanceof THREE.Vector3 && ik.w.hands > 0.5 && ik.seat && ik.feet.L && ik.feet.R, 'the figure\'s hand, hips and feet IK to the car\'s points');
    }
  }
  const c = w.cars[0], m = w.enemies[0], s = c.seats.find((q) => q.drive);
  assert.deepEqual(phases, ['walk', 'reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle']);
  assert.ok(open > 0.8, `the door swung open (${open.toFixed(2)})`);
  assert.ok(outside >= 2 && inside >= 2 && near >= outside + inside, `his hand on the handle outside (${outside} steps) and inside (${inside}), on it ${near}`);
  assert.equal(doorOpenness(c, 'doorFL'), 0, 'and shut');
  assert.equal(s.who, m, 'in the driver\'s seat');
  const seat = carToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]);
  assert.ok(Math.hypot(m.p[0] - seat[0], m.p[1] - seat[1], m.p[2] - seat[2]) < 0.02, 'at the seat point');
  assert.equal(m.anim, 'carDrive', 'his hands to the wheel');
  assert.equal(m.doorHand, null);
  assert.equal(m.carIK, null);
});

test('out by the door, the way in backwards: the inside handle, the door open, out and turned back, the door pushed shut', () => {
  const { sim, w } = yard();
  while (w.time < 25 && !(w.events ?? []).some((e) => e.type === 'boarded')) sim.step(sim.dt);
  const c = w.cars[0], m = w.enemies[0];
  c.drive = null;
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  assert.ok(exitSequence(c, m));
  const phases = [];
  let open = 0, inside = 0, outside = 0;
  while (m.alighting && w.time < 40) {
    sim.step(sim.dt);
    if (m.alighting && phases.at(-1) !== m.alighting.phase) phases.push(m.alighting.phase);
    open = Math.max(open, doorOpenness(c, 'doorFL'));
    if (m.carIK?.held) m.carIK.held === 'inside' ? inside++ : outside++;
  }
  assert.deepEqual(phases, ['reach', 'open', 'leg2', 'stand', 'leg1', 'step', 'close', 'release']);
  assert.ok(open > 0.8 && doorOpenness(c, 'doorFL') === 0, 'opened and shut');
  assert.ok(inside >= 2 && outside >= 2, `the inside handle (${inside}), then the outside one (${outside})`);
  assert.equal(c.seats.find((q) => q.drive).who, null);
  // on his feet at the door's opening
  const D = carDoors(c).doorFL;
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), ox = m.p[0] - c.x, oz = m.p[2] - c.z;
  const lx = ox * cy - oz * sy, lz = ox * sy + oz * cy;
  assert.ok(lz < -(c.spec.W / 2) && lx > D.x0 - 0.3 && lx < D.x1, `beside it, at its opening (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
});

test('winterMorning: the driver gets in by the door to start the engine and out again, clears the glass, then gets in by it and drives', () => {
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  sim.step(0.1);
  const w = sim.world;
  const man = w.enemies.find((e) => e.civilian);
  const c = man.boarding.car;
  const steps = [];
  let openForKey = 0, seatedForKey = false, startedSeated = false;
  while (w.time < 200 && !w.events.some((e) => e.type === 'boarded')) {
    sim.step(0.1);
    const J = man.boarding?.jobs?.[0];
    if (J?.kind === 'start' && J.step && steps.at(-1) !== J.step) steps.push(J.step);
    if (J?.kind === 'start' && J.step === 'in') openForKey = Math.max(openForKey, doorOpenness(c, 'doorFL'));
    if (J?.kind === 'start' && J.step === 'key') {
      seatedForKey = man.anim === 'carDrive';
      if (c.running) startedSeated = true;
    }
  }
  assert.deepEqual(steps, ['in', 'key', 'out'], 'in by the door, the key, out by it');
  assert.ok(openForKey > 0.8 && seatedForKey && startedSeated, 'the door opened, seated at the wheel when the engine started');
  assert.ok(w.events.some((e) => e.type === 'boarded'), 'then in to drive');
  const s = c.seats.find((q) => q.drive);
  assert.equal(s.who, man);
  assert.equal(doorOpenness(c, 'doorFL'), 0, 'the door shut');
  const seat = carToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]);
  assert.ok(Math.hypot(man.p[0] - seat[0], man.p[2] - seat[2]) < 0.05, 'at his seat');
});

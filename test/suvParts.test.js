import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suvSpec, makeSuv, stepSuv } from '../src/sim/suvDynamics.js';
import { suvImpact, partsOf, partAt, stepSuvParts, stepCarParts, springLatch } from '../src/sim/suvParts.js';
import { setMode } from '../src/sim/carPhysics.js';

const fresh = () => {
  const c = makeSuv(suvSpec(), {});
  c.world = { time: 0, events: [] };
  c.label = 'Luxury SUV';
  return c;
};
/** A car of m1 kg closing at v m/s on the SUV (2.1 t): the impulse (restitution 0.2, as sim/cars.js). */
const impulse = (v, m1 = 1500, m2 = 2100) => (1.2 * v) / (1 / m1 + 1 / m2);

test('the part at a point: a door before the shell under it, the bumper at the front', () => {
  const c = fresh();
  assert.equal(partAt(c, [0.5, 0.7, -0.99]).id, 'doorFL');
  assert.equal(partAt(c, [-0.5, 0.7, 0.99]).id, 'doorRR');
  assert.equal(partAt(c, [2.47, 0.4, 0]).id, 'bumperF');
  assert.equal(partAt(c, [0, 1.6, 0]).id, 'cabin');
});

test('a 50 km/h side impact on the front door dents it and leaves it on; at 90 km/h the door comes off as its own body', () => {
  const c = fresh();
  const mass0 = c.spec.mass;
  // from the left, into the front left door: the push into the car along +z
  const r50 = suvImpact(c, [0.5, 0.7, -1.0], impulse(50 / 3.6), [0, 0, 1]);
  assert.equal(r50.part, 'doorFL');
  assert.equal(r50.off, false);
  const st = partsOf(c).doorFL;
  assert.ok(st.attached && st.dents.length === 1 && st.dents[0].depth > 0.1, `dented ${st.dents[0]?.depth.toFixed(2)} m`);
  assert.ok(st.dents[0].n[2] > 0.9, 'inwards');
  assert.equal(st.latched, false, 'the knock sprang its latch');
  const d = fresh();
  const r90 = suvImpact(d, [0.5, 0.7, -1.0], impulse(90 / 3.6), [0, 0, 1]);
  assert.equal(r90.off, true);
  assert.equal(partsOf(d).doorFL.attached, false);
  assert.equal(d.spec.mass, mass0 - 32, 'lighter by the door');
  const q = d.world.carParts[0];
  assert.equal(q.id, 'doorFL');
  assert.ok(q.v[2] > 0, 'flung the way it was hit');
  // it falls and comes to rest on the ground
  for (let i = 0; i < 600; i++) stepCarParts(d.world, 1 / 120);
  assert.ok(q.rest && q.p[1] < 0.3, `at rest on the ground: y ${q.p[1].toFixed(2)}`);
  assert.ok(d.world.events.some((e) => e.type === 'carPartOff'));
  // and a second blow there finds the shell, which does not come off
  assert.equal(suvImpact(d, [0.5, 0.7, -0.9], impulse(25), [0, 0, 1]).part, 'body');
});

test('a sprung door swings open in a turn away from it and slams back; hard against its stop it tears off', () => {
  const c = fresh();
  springLatch(c, 'doorFR');
  const st = partsOf(c).doorFR;
  // turning left (the right door is on the outside): the body's acceleration to the left (ay < 0)
  c.ay = -6;
  for (let i = 0; i < 120; i++) stepSuvParts(c, 1 / 120);
  assert.ok(st.open > 0.3, `swung open ${st.open.toFixed(2)} rad`);
  c.ay = 6;
  for (let i = 0; i < 240; i++) stepSuvParts(c, 1 / 120);
  assert.ok(st.open < 0.1, 'slammed back');
  // flung against its stop
  st.open = 1.15;
  st.w = 6;
  c.ay = -9;
  stepSuvParts(c, 1 / 60);
  assert.equal(st.attached, false, 'torn off');
});

test('in a world: driven into a wall at ~10 km/h it dents its front bumper; the parts state is saved with the car', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({ world: { size: [24, 6, 12], h: 0.2, ground: 'concrete' }, objects: [{ type: 'suv', params: {}, x: 10, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const c = sim.world.cars[0];
  c.running = true;
  c.md.we = 800 / 9.549;
  setMode(c, 'D');
  c.player = true;
  let hit = null;
  for (let i = 0; i < 120 * 8 && !hit; i++) {
    const v = c.u;
    c.input = { throttle: v < 2.8 ? 0.25 : 0, brake: 0, steer: 0, handbrake: false };
    sim.step(sim.dt);
    hit = sim.world.events.find((e) => e.type === 'carDent' || e.type === 'carPartOff');
  }
  assert.ok(hit, 'it hit the wall');
  assert.equal(hit.part, 'bumperF');
  assert.ok(partsOf(c).bumperF.dents.length >= 1 || !partsOf(c).bumperF.attached);
  void stepSuv;
});

test('dents at mesh level: the vertices at a dent pushed in, smoothly to its edge; the rest where they were; a part off: its meshes hidden', async () => {
  const THREE = await import('three');
  const { applyDents, hideParts } = await import('../src/render/suvParts.js');
  const root = new THREE.Group();
  root.position.set(5, 0, 3);
  root.rotation.y = 0.7; // (the car's frame turned in the world: the dent is in the car's)
  // the left side panel: a plane at z = -1 (car frame), facing out (-z), finely divided
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 40, 20), new THREE.MeshBasicMaterial());
  panel.position.set(0.5, 0.7, -1);
  panel.rotation.y = Math.PI;
  root.add(panel);
  const other = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial());
  other.position.set(2, 0.5, 0);
  root.add(other);
  const dent = { at: [0.5, 0.7, -1], n: [0, 0, 1], depth: 0.12, r: 0.4 };
  applyDents(root, [dent]);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const pos = panel.geometry.attributes.position;
  let deepest = 0, far = 0;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(panel.matrixWorld).applyMatrix4(inv);
    const d = Math.hypot(v.x - 0.5, v.y - 0.7);
    const into = v.z + 1;
    if (d < 0.03) deepest = Math.max(deepest, into);
    if (d > 0.45) far = Math.max(far, Math.abs(into));
  }
  assert.ok(Math.abs(deepest - 0.12) < 0.01, `in at its middle: ${deepest.toFixed(3)}`);
  assert.ok(far < 1e-6, 'untouched outside it');
  assert.deepEqual(Array.from(other.geometry.attributes.position.array), Array.from(new THREE.BoxGeometry(0.5, 0.5, 0.5).attributes.position.array), 'the box away from it unchanged');
  // laid on afresh: no dents, back as it was
  applyDents(root, []);
  for (let i = 0; i < pos.count; i++) assert.ok(Math.abs(pos.getZ(i)) < 1e-9);
  hideParts(root, [[[1.6, 0, -0.5], [2.4, 1, 0.5]]]);
  assert.equal(other.visible, false);
  assert.equal(panel.visible, true);
});

test('its mesh: a part each (doors, bonnet, tailgate on hinges); a sprung door swings out to its side, a part gone is not drawn', async () => {
  const THREE = await import('three');
  const { buildSuvMesh, poseSuvParts, SUV_OBJECT } = await import('../src/rig/suvMesh.js');
  // (drawn from its file, FEAT-200: read first)
  await (await import('../src/render/objectFiles.js')).loadObjectFiles([SUV_OBJECT]);
  const m = buildSuvMesh({});
  for (const id of ['body', 'cabin', 'doorFL', 'doorFR', 'doorRL', 'doorRR', 'bonnet', 'tailgate', 'bumperF', 'bumperR']) assert.ok(m.parts[id], id);
  assert.equal(m.wheels.length, 4);
  const c = { parts: { doorFL: { attached: true, open: 0.8 }, doorFR: { attached: true, open: 0.8 }, bonnet: { attached: true, open: 0.6 }, tailgate: { attached: true, open: 1.4 }, bumperR: { attached: false } } };
  poseSuvParts(m, c);
  m.group.updateMatrixWorld(true);
  const edge = (id) => {
    const p = m.parts[id];
    const b = new THREE.Box3().setFromObject(p.children[0]);
    return b;
  };
  assert.ok(edge('doorFL').min.z < -1.3, `the left door out to the left: ${edge('doorFL').min.z.toFixed(2)}`);
  assert.ok(edge('doorFR').max.z > 1.3, 'the right door out to the right');
  assert.ok(edge('bonnet').max.y > 1.5, 'the bonnet up');
  assert.ok(edge('tailgate').min.y > 0.8, 'the tailgate up');
  assert.equal(m.parts.bumperR.visible, false);
  m.dispose();
});

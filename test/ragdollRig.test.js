// FEAT-203 (PLAN3 HB): a ragdoll is the rig file's, for any rigged thing: the loader (physics/ragdoll.js
// ragdollSpec, rigRagdoll), the horse going limp from its own file (horse.rig.json), the LOD (far off a limb one
// capsule), and the workbench's drawing of the bodies and the joints' cones (rig/ragdollView.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll, rigRagdoll, ragdollSpec, limpRigs } from '../src/physics/ragdoll.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { ragdollLines, ragdollSummary } from '../src/rig/ragdollView.js';
import { qaxis } from '../src/physics/math.js';

const floor = () => new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false });
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const massOf = (rd) => Object.values(rd.bodies).reduce((s, b) => s + b.mass, 0);

test('the rigs that can go limp: the dragon, the human and the horse, each from its own file', () => {
  const L = limpRigs().map((r) => r.file);
  for (const f of ['dragon', 'human', 'horse']) assert.ok(L.includes(f), `${f} has a ragdoll section`);
  assert.equal(rigRagdoll('phoenix'), null, 'a rig without one cannot go limp');
});

test('the horse goes limp from horse.rig.json: falls in a heap, its joints hold, its knees bend their way', () => {
  const spec = rigRagdoll('horse');
  assert.equal(spec.parts.length, 13, 'hindquarters, barrel, neck, head, tail and four legs in two');
  const w = new PhysicsWorld({ collider: floor(), substeps: 3 });
  // standing, tipped a little to its left and pushed: it falls over
  const q = qaxis([], [0, 0, 1], 0.15);
  const rd = createRagdoll(w, spec, { pose: (b) => ({ position: spec.rest[b].slice(), quaternion: q }), velocity: [1.2, 0, 0] });
  assert.ok(Math.abs(massOf(rd) - 500) < 1e-6, '500 kg');
  let maxV = 0, gap = 0, over = 0;
  for (let i = 0; i < 360; i++) {
    w.step(1 / 60);
    maxV = Math.max(maxV, rd.maxSpeed());
    for (const j of rd.joints) {
      const a = j.a.toWorld(j.la), b = j.b.toWorld(j.lb);
      gap = Math.max(gap, len([a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
      if (j.type === 'hinge') over = Math.max(over, j.angle() - j.upper, j.lower - j.angle());
    }
  }
  assert.ok(maxV < 8, `nothing flies off (${maxV.toFixed(2)} m/s)`);
  assert.ok(gap < 0.05, `the joints hold (${gap.toFixed(3)} m)`);
  assert.ok(over < 0.12, `knees and hocks bend only their way (${over.toFixed(3)} rad past)`);
  const B = rd.bones();
  assert.ok(B.get('chest').position[1] < 0.75, `it lies down (barrel at ${B.get('chest').position[1].toFixed(2)} m)`);
  for (const b of Object.values(rd.bodies)) assert.ok(b.pos[1] > -0.05, `${b.userData.part} above the ground`);
  // the read-back: its legs where the ragdoll has them
  const R = rd.read();
  assert.ok(R.limbs.foreL && R.limbs.hindR && R.limbs.foreL.foot[1] < 1.2);
  rd.remove();
  assert.equal(w.bodies.length, 0);
});

test('size and age scale it: lengths by k, mass by k³ and its age', () => {
  const S1 = rigRagdoll('horse'), S2 = rigRagdoll('horse', { k: 1.25 });
  assert.ok(Math.abs(S2.mass - 500 * 1.25 ** 3) < 1e-9);
  assert.ok(Math.abs(S2.parts[0].radius - 1.25 * S1.parts[0].radius) < 1e-12);
  const D = rigRagdoll('dragon', { k: 13 / 9, age: 'ancient' });
  assert.ok(Math.abs(D.mass - 3000 * (13 / 9) ** 3 * 1.15) < 1e-6, 'an ancient 13 m dragon');
  assert.ok(Math.abs(D.frictionScale - 5 * (13 / 9)) < 1e-12);
  const wing = D.parts.find((p) => p.name === 'wingLIn');
  assert.ok(Math.abs(wing.drag - 3.3 * 1.8 * (13 / 9) ** 2) < 1e-9, 'its wing plate’s area by k²');
});

test('by the LOD: far off a limb is one capsule (fewer bodies, the same mass), its lower bone still posed', () => {
  const near = rigRagdoll('human'), far = rigRagdoll('human', { lod: 'far' });
  assert.equal(near.parts.length, 11);
  assert.equal(far.parts.length, 7, 'pelvis, torso, head, two arms, two legs');
  assert.equal(rigRagdoll('dragon', { lod: 'far' }).parts.length, 18, 'the dragon: its four legs one capsule each');
  assert.equal(rigRagdoll('horse', { lod: 'far' }).parts.length, 9);
  const w = new PhysicsWorld({ collider: floor() });
  const rd = createRagdoll(w, far, { pose: (b) => ({ position: [far.rest[b][0], far.rest[b][1] + 0.1, far.rest[b][2]], quaternion: [0, 0, 0, 1] }) });
  assert.ok(Math.abs(massOf(rd) - 80) < 1e-6, '80 kg still');
  for (let i = 0; i < 120; i++) w.step(1 / 60);
  const B = rd.bones();
  for (const b of ['foreArmL', 'shinR', 'upperArmL', 'thighR']) assert.ok(B.has(b), `${b} posed`);
  assert.deepEqual(B.get('shinR').quaternion, B.get('thighR').quaternion, 'the shin turns with the thigh');
});

test('a section edited (the workbench) builds its own ragdoll', () => {
  const sec = JSON.parse(JSON.stringify(rigOf('horse').ragdoll));
  sec.mass = 300;
  sec.parts.tail.radius = 0.1;
  const S = ragdollSpec(sec);
  assert.equal(S.mass, 300);
  assert.equal(S.parts.find((p) => p.name === 'tail').radius, 0.1);
});

test('drawn: its bodies and its joints’ cones and arcs as lines (View › Physics parts)', () => {
  for (const f of ['human', 'dragon', 'horse']) {
    const spec = rigRagdoll(f);
    const L = ragdollLines(spec);
    const S = ragdollSummary(spec);
    assert.ok(L.bodies.length > S.bodies * 6 * 20, `${f}: every body drawn`);
    assert.ok(L.joints.length > S.joints * 6 * 4, `${f}: every joint drawn`);
    assert.ok(L.bodies.every(Number.isFinite) && L.joints.every(Number.isFinite));
  }
});

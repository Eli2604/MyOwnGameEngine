import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockSpec, extractHolds } from '../src/models/climbRock.js';
import { surfaceNets, rockFaceMesh } from '../src/render/climbRock.js';
import { startHolds, nextMove, climbLevel, handAllows, rockFrame } from '../src/walk/rockClimb.js';
import { newClimber, settle } from '../src/ai/climb.js';

test('surface nets: a sphere meshed closely, its triangles facing out', () => {
  const s = surfaceNets((x, y, z) => Math.hypot(x, y, z) - 0.5, (i, j, k) => [-1 + i * 0.1, -1 + j * 0.1, -1 + k * 0.1], 21, 21, 21);
  const P = s.positions, I = s.indices;
  let out = 0;
  for (let v = 0; v < P.length; v += 3) assert.ok(Math.abs(Math.hypot(P[v], P[v + 1], P[v + 2]) - 0.5) < 0.012);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const w = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * P[a] + n[1] * P[a + 1] + n[2] * P[a + 2] > 0) out++;
  }
  assert.equal(out, I.length / 3, 'all facing out');
});

test("a rock's face meshed: the holds stand out of it", () => {
  const S = rockSpec({ lean: 0, width: 1, height: 1, features: [{ type: 'jug', u: 0, v: 0.5 }] });
  const m = rockFaceMesh(S, 0.02);
  let maxOut = 0;
  for (let v = 0; v < m.positions.length; v += 3) if (Math.abs(m.positions[v]) < 0.08 && Math.abs(m.positions[v + 1] - 0.5) < 0.05) maxOut = Math.max(maxOut, m.positions[v + 2]);
  assert.ok(maxOut > 0.035, `the jug out of the face: ${maxOut.toFixed(3)} m`);
  assert.ok(m.indices.length > 1000);
});

test('your level and what your hands may take, from your skills', () => {
  const all = () => true;
  const only = (...acts) => (a) => acts.includes(a);
  assert.equal(climbLevel(only()), null, 'not learnt: you cannot');
  assert.equal(climbLevel(only('rockClimb')), 'regular');
  assert.equal(climbLevel(only('rockClimb', 'crimp')), 'veteran');
  assert.equal(climbLevel(all), 'elite');
  const crimp = { kind: 'crimp' }, jug = { kind: 'jug' };
  assert.equal(handAllows(only('rockClimb'))(crimp, 'handL'), false);
  assert.equal(handAllows(only('rockClimb'))(crimp, 'footL'), true, 'a foot on a crimp: anyone');
  assert.equal(handAllows(only('rockClimb'))(jug, 'handL'), true);
});

test('on from the foot of the face, and up it with W (each limb in turn): hands, then feet', () => {
  const S = rockSpec({ kind: 'cliff', width: 3, height: 5, grade: 'easy', seed: 4 });
  const H = extractHolds(S);
  const st = startHolds(H, [0, 0, 0]);
  assert.ok(st.handL && st.handR && st.footL && st.footR);
  assert.ok(st.handL.p[1] > 1.3 && st.footL.p[1] < 1, 'hands up, feet low');
  const cl = newClimber(H, st);
  const y0 = cl.com[1];
  const moved = [];
  for (let i = 0; i < 10; i++) {
    const m = nextMove(cl, [0, 1, 0], () => true);
    if (!m) break;
    cl.limbs[m.limb] = { hold: m.hold };
    moved.push(m.limb);
    const b = settle(cl);
    assert.ok(b.ok);
  }
  assert.ok(moved.some((l) => l.startsWith('hand')) && moved.some((l) => l.startsWith('foot')), `both: ${moved.join(' ')}`);
  assert.ok(cl.com[1] > y0 + 0.6, 'up');
  // on an overhang the start holds are found on its face (further out higher up)
  const O = rockSpec({ kind: 'overhang', width: 3, height: 4, grade: 'easy', seed: 2 });
  const so = startHolds(extractHolds(O), [0, 0, 0]);
  assert.ok(so.handL && so.handL.p[2] > 0.5, 'a hand hold out on the overhang');
});

test("the rock's frame: local and world, turned", () => {
  const f = rockFrame({ origin: [10, 1, 5], R: [0, 0, 1, 0, 1, 0, -1, 0, 0] });
  const w = f.toWorld([1, 2, 3]);
  assert.deepEqual(w, [13, 3, 4]);
  assert.deepEqual(f.toLocal(w).map((v) => +v.toFixed(9)), [1, 2, 3]);
});


test('your fall off the rock: pushed off the face, limp (a ragdoll on the rock and the ground), at rest in front of it; hurt by the height', async () => {
  const THREE = await import('three');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { operatorClips, OperatorFigure, solve, pose0, weaponKit } = await import('../src/operator/rig.js');
  const { FigureRagdoll } = await import('../src/operator/ragdoll.js');
  const { PhysicsWorld, VoxelGridCollider } = await import('../src/physics/index.js');
  const { fallStart, fallHurt } = await import('../src/walk/rockClimb.js');
  const sim = createSimulation({ world: { size: [16, 8, 22], h: 0.2, ground: 'grass' }, objects: [{ type: 'climbRock', params: { kind: 'cliff', width: 10, height: 5, depth: 4, grade: 'easy', seed: 4 }, x: 8, z: 10 }], noFire: true });
  sim.step(sim.dt);
  const rec = sim.world.climbRocks[0];
  rec.holds ??= extractHolds(rec.spec);
  const W = rockFrame(rec);
  // up the face 3.5 m: his hips there, the climber's frame
  const st = startHolds(rec.holds, [0, 0, 0], () => true);
  const cl = newClimber(rec.holds, st, { level: 'elite' });
  for (let k = 0; k < 40 && cl.com[1] < 3.5; k++) {
    const m = nextMove(cl, [0, 1, 0], () => true);
    if (!m) break;
    cl.limbs[m.limb] = { hold: m.hold };
    settle(cl);
  }
  const F = fallStart(cl, W);
  assert.ok(F.h > 2, `a fall of ${F.h.toFixed(1)} m`);
  const out = W.dirToWorld(cl.F.N);
  assert.ok(F.v[0] * out[0] + F.v[2] * out[2] > 0.8 && F.v[1] > 0, 'pushed off the face, a little up');
  assert.equal(fallHurt(1.5), 0);
  assert.ok(fallHurt(6) > 40 && fallHurt(30) === 150);
  // the figure there, limp on the voxels (as walk/rockClimb.js does it)
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({ person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(), cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(), slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips() }, weaponKit());
  const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.play('idle');
  fig.group.position.set(F.start[0], F.start[1] - 0.97, F.start[2]);
  fig.group.rotation.set(0, Math.atan2(-out[0], -out[2]), 0);
  fig.update(1 / 30);
  fig.group.updateMatrixWorld(true);
  const rag = new PhysicsWorld({ collider: VoxelGridCollider.fromWorld(sim.world), substeps: 3 });
  fig.ragdoll = new FigureRagdoll(fig, rag, { velocity: F.v, blend: 0.1 });
  let t = 0;
  while (t < 6 && !(t > 1.2 && fig.ragdoll.rd.atRest())) {
    rag.step(1 / 30);
    fig.update(1 / 30);
    fig.ragdoll.apply(1 / 30);
    t += 1 / 30;
  }
  const hips = fig.ragdoll.rd.bones().get('hips').position;
  const ground = W.toWorld([0, 0, 0])[1];
  assert.ok(hips[1] < ground + 0.6, `down on the ground (hips ${(hips[1] - ground).toFixed(2)} m up)`);
  const away = (hips[0] - F.from[0]) * out[0] + (hips[2] - F.from[2]) * out[2];
  assert.ok(away > 0.2, `in front of the face, not in it (${away.toFixed(2)} m out)`);
  fig.ragdoll.dispose();
});

test('your own climb: your route read from where you get on (shown with the routes), W up it move by move with each hold’s grip; off it, read again', async () => {
  const THREE = await import('three');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { RockClimb } = await import('../src/walk/rockClimb.js');
  const { LIMBS } = await import('../src/ai/climb.js');
  globalThis.document ??= { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} } };
  const sim = createSimulation({ world: { size: [16, 8, 22], h: 0.2, ground: 'grass' }, objects: [{ type: 'climbRock', params: { kind: 'cliff', width: 10, height: 5, depth: 4, grade: 'easy', seed: 4 }, x: 8, z: 10 }], noFire: true });
  sim.step(sim.dt);
  const rec = sim.world.climbRocks[0];
  rec.holds ??= extractHolds(rec.spec);
  const said = [];
  const view = { camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene() };
  const walk = { view, say: (t) => said.push(t), endFlight() {} };
  const R = new RockClimb(walk, sim, { rec, local: [0, 0, 0] }, { knows: () => true });
  assert.ok(!R.failed, R.failed);
  const keys = new Set();
  R.update(0.05, keys);
  assert.ok(R.plan?.res?.ok, 'your route read');
  assert.equal(sim.world.playerClimbPlan?.res, R.plan.res, 'shown with the routes');
  keys.add('KeyW');
  let onIt = 0;
  for (let k = 0; k < 400 && R.plan && R.plan.i < 6; k++) {
    const i0 = R.plan.i;
    R.update(0.05, keys);
    if (R.plan && R.plan.i === i0 + 1) {
      const s = R.plan.res.steps[i0];
      assert.equal(R.cl.limbs[s.limb]?.hold, s.hold, 'its move: that limb on that hold');
      onIt++;
    }
  }
  assert.ok(onIt >= 6, `${onIt} moves up the route`);
  const hands = ['handL', 'handR'].filter((l) => R.cl.limbs[l]?.hold);
  assert.ok(hands.length && hands.every((l) => typeof R.cl.limbs[l].grip === 'string'), 'each hand its grip');
  // a move of your own off it: the rest read again from where you are
  keys.clear();
  keys.add('KeyD');
  const before = R.plan.res;
  for (let k = 0; k < 40 && R.plan?.res === before; k++) R.update(0.05, keys);
  keys.clear();
  R.update(0.05, keys);
  assert.ok(R.plan?.res && R.plan.res !== before && LIMBS.every((l) => (R.plan.res.start[l]?.hold ?? null) === (R.cl.limbs[l]?.hold ?? null)), 'read again from where you are');
  R.dispose();
  assert.equal(sim.world.playerClimbPlan, null);
});

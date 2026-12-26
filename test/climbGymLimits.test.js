// The climbing gym's limits held (FEAT-267, WP-CLIMB2): a climber's hips within their range in the frames that turned
// them past it (the drawn IK, operator/jointLimits.js hingeIK: the thigh turned back within the hip's range, the foot
// short of its hold for it), and a fallen climber's ragdoll on the mats and the floors, not in them (the gym's walk
// bodies marked `ground` as the ragdolls' heightfield: physics/voxelCollider.js fromWorld { floors }).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { floorAt } from '../src/sim/climbGym.js';
import { groundBodyTop } from '../src/sim/walkBodies.js';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll, rigRagdoll } from '../src/physics/ragdoll.js';
import { qaxis } from '../src/physics/math.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { jointReport, jointLimits, clampBall } from '../src/operator/jointLimits.js';
import { climbIK } from '../src/render/enemies.js';
import FRAMES from './fixtures/climbHipFrames.json' with { type: 'json' };

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/climbGymBodies.test.js). */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  f.play('idle');
  return f;
}

test('a ball joint clamped: a turn past the range brought back to its edge, one within it kept', () => {
  const Bl = jointLimits().hip.L;
  const pq = new THREE.Quaternion();
  const swingAxis = new THREE.Vector3(1, 0, 0);
  // (a thigh swung 150° forward off its rest line, the cone 125°)
  const far = new THREE.Quaternion().setFromAxisAngle(swingAxis, (150 * Math.PI) / 180);
  const r = clampBall(pq, far, Bl);
  assert.ok(r.over > 0.3, `it was past: ${r.over.toFixed(2)} rad`);
  const d = new THREE.Quaternion().copy(r.q);
  const back = clampBall(pq, d, Bl);
  assert.ok(back.over < 1e-6, 'clamped: within the range');
  const near = new THREE.Quaternion().setFromAxisAngle(swingAxis, 0.4);
  const k = clampBall(pq, near, Bl);
  assert.equal(k.over, 0);
  assert.ok(k.q.angleTo(near) < 1e-9, 'within it: kept as it was');
});

test('the frames that turned a hip past its range (a high step, a heel hook): drawn within it, the foot near its hold', () => {
  const f = figure();
  const v = new THREE.Vector3();
  let worst = 0, worstMiss = 0;
  for (const fr of FRAMES.frames) {
    f.group.position.set(...fr.p);
    f.group.rotation.set(0, fr.yaw, 0);
    f.setIKPose(climbIK(fr.pose));
    f.update(1 / 30);
    f.group.updateMatrixWorld(true);
    const J = jointReport(f.bones);
    for (const s of ['L', 'R']) {
      worst = Math.max(worst, J['hip' + s].over, J['hip' + s].twistOver, J['knee' + s].over, J['knee' + s].side);
      const T = fr.pose.feet[s];
      if (T) worstMiss = Math.max(worstMiss, f.bones['foot' + s].getWorldPosition(v).distanceTo(new THREE.Vector3(...T)));
    }
  }
  // (before WP-CLIMB2: these hips 15–33° past their range; the foot then on its point)
  assert.ok(worst < 0.5, `hips and knees within range: worst ${worst.toFixed(1)}° past`);
  assert.ok(worstMiss < FRAMES.footShort, `the foot short of its point by at most ${(worstMiss * 100).toFixed(1)} cm`);
});

test('a climber off the wall lies on the mats and the floors as drawn, not in them (0.3 m voxels under them)', () => {
  const sc = openScenario('crag');
  const zd = sc.zones.climbGym;
  for (const ob of zd.objects) if (ob.type === 'climbGym') ob.params = { ...ob.params, members: 0 };
  const sim = createSimulation({ world: zd.world, objects: zd.objects, weather: { ...sc.weather, ...zd.weather }, noFire: true });
  sim.step(sim.dt);
  const w = sim.world, G = w.climbGyms[0];
  const spots = G.mats.map((M) => [`the mat ${M.h} m`, (M.r[0] + M.r[2]) / 2, (M.r[1] + M.r[3]) / 2]);
  spots.push(['the rope walls’ rubber', G.nodes.rC[0], G.nodes.rC[2]], ['the pavement', G.nodes.outL[0] + 6, G.nodes.outL[2]]);
  const spec = rigRagdoll('human');
  const bb = [0, 0, 0, 0, 0, 0];
  for (const [name, x, z] of spots) {
    const top = floorAt(G, x, z);
    assert.ok(Math.abs(groundBodyTop(w, x, z) - top) < 1e-9, `the ragdolls' floor as the people's on ${name}`);
    const lowest = (floors) => {
      const pw = new PhysicsWorld({ collider: VoxelGridCollider.fromWorld(w, { floors }), substeps: 3 });
      // (face down, dropped from 0.6 m over it)
      const q = qaxis([], [1, 0, 0], -Math.PI / 2);
      const rd = createRagdoll(pw, spec, { pose: (b) => { const r = spec.rest[b]; return { position: [x + r[0], top + 0.6 + r[2], z - r[1] + 0.9], quaternion: q }; } });
      for (let i = 0; i < 240; i++) pw.step(1 / 60);
      let lo = Infinity;
      for (const b of Object.values(rd.bodies)) lo = Math.min(lo, b.shape.aabb(b.shapePos(), b.R, bb)[1]);
      return lo;
    };
    const depth = top - lowest(true);
    // (before: 5 cm into the 0.35 m mat, 2 cm into the system board's, 12 cm into the pavement: the voxels' floor)
    assert.ok(Math.abs(depth) < 0.01, `on ${name}: ${(depth * 100).toFixed(1)} cm in it`);
    if (name === 'the mat 0.35 m') assert.ok(top - lowest(false) > 0.03, 'the voxels alone: in it (what the walk bodies fix)');
  }
});

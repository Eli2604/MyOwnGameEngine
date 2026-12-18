import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { seaPoses } = await import('../scripts/creatureFigures/seaGolden.mjs');
const { SeaLifeRenderer, OCTO_BONES } = await import('../src/render/seaLife.js');
const BC = await import('../src/rig/beastClips.js');

// FEAT-208 (c), PLAN3 HM: the sea's octopus a skeleton (its mantle, head, eyes, each arm's six segments: 52 bones),
// skinned (its body and arms one mesh, its eyes another: 2 draws, were 10); a clip by keys saved under species:octopus
// over its pose, its arms chains. (scripts/creatureFigures/cmpOctopusSkin.mjs: every vertex within 0.03 µm.)
const at = async () => {
  let last = null;
  await seaPoses(SeaLifeRenderer, 12, (r) => {
    const F = [...r.octopi.values()][0];
    F.root.updateMatrixWorld(true);
    last = { F, q: F.b.arm0_0.quaternion.clone(), tip: F.b.arm0_5.getWorldPosition(new THREE.Vector3()), other: F.b.arm3_5.getWorldPosition(new THREE.Vector3()) };
  });
  return last;
};

test('the octopus skinned on its bones, its arms chains; a clip by keys over its pose', async () => {
  const A = await at();
  assert.equal(OCTO_BONES.length, 52);
  assert.deepEqual(A.F.meshes.map((m) => m.isSkinnedMesh), [true, true]);
  assert.equal(A.F.root.children.filter((c) => c.isMesh).length, 2);
  // (its arms as IK chains, by their bones' names: arm<i>_<j>)
  const H = BC.ikHandles(A.F).filter((h) => h.chain);
  assert.equal(H.length, 8, H.map((h) => h.id).join(" "));
  // (an arm's root turned 0.6 rad by an added clip at rest: its tip carried, another arm as it was)
  BC.saveClip('species:octopus', { id: 'rest', len: 1, loop: true, blend: 'add', keys: [{ t: 0, q: { arm0_0: [0, 0, 0, 1] } }, { t: 0.02, q: { arm0_0: [0, 0, Math.sin(0.3), Math.cos(0.3)] } }, { t: 1, q: { arm0_0: [0, 0, Math.sin(0.3), Math.cos(0.3)] } }] });
  const B = await at();
  BC.removeClip('species:octopus', 'rest');
  assert.ok(Math.abs(B.q.angleTo(A.q) - 0.6) < 2e-3, `the arm's root turned ${B.q.angleTo(A.q)}`);
  assert.ok(B.tip.distanceTo(A.tip) > 0.05 && B.other.distanceTo(A.other) < 1e-9, `its tip carried ${B.tip.distanceTo(A.tip)} m`);
});

// the shark: a bone every so far down its spine, its tail's wave carried by them (was the vertex shader's, its phase
// hashed from its place: jumping as it swam), by its beat's phase run on as it swims; a clip by keys over it
test("the shark's tail's wave on its spine's bones, by its beat's phase", async () => {
  const { SHARK_BONES, SEA_TUNING } = await import('../src/render/seaLife.js');
  const S = SEA_TUNING.shark;
  let worst = 0, steps = 0, last = null, jump = 0, bones = 0;
  const v = new THREE.Vector3(), r = new THREE.Vector3();
  await seaPoses(SeaLifeRenderer, 16, (R) => {
    for (const [a, mesh] of R.sharks) {
      const F = mesh.userData.F, P = mesh.geometry.attributes.position;
      mesh.updateMatrixWorld(true);
      mesh.skeleton.update();
      bones = mesh.skeleton.bones.length;
      const amp = Math.min(mesh.material.userData.U.uWag.value, 2);
      for (let i = 0; i < P.count; i += 7) {
        r.fromBufferAttribute(P, i);
        const x = Math.min(1, Math.max(0, (r.z - 0.35) / -0.85));
        r.x += Math.sin(F.ph - r.z * S.wave) * (S.swayHead + S.swayTail * x * x * (3 - 2 * x)) * amp;
        worst = Math.max(worst, mesh.getVertexPosition(i, v).distanceTo(r) * mesh.userData.F.root.scale.x);
      }
      if (last != null) jump = Math.max(jump, Math.abs(Math.atan2(Math.sin(F.ph - last), Math.cos(F.ph - last))) - 0.2 * S.beat * amp);
      last = F.ph;
      steps++;
      void a;
    }
  });
  assert.equal(bones, SHARK_BONES);
  assert.ok(steps > 10 && worst < 0.01, `its skin within ${(worst * 1000).toFixed(2)} mm of the wave`);
  assert.ok(jump <= 1e-9, 'its phase runs on by its beat, no jumps');
});

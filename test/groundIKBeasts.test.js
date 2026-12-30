// AAA-23 stage 2 (WP-ANIM2): the beasts' legs within their joints' ranges on uneven ground (the rig file's ragdoll
// hinges and cones, rig/beastGround.js beastLimits), and the animals of parts (a dog, a cat) with their paws on a slope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setGroundIKSetting } from '../src/operator/groundIK.js';
import { groundBeast, groundParted, beastLimits, partedLimits } from '../src/rig/beastGround.js';
import { buildBeast, poseBeast } from '../src/render/beasts.js';
import { buildDog, poseDog } from '../src/render/dogs.js';
import { buildAnimal, poseAnimal } from '../src/render/animals.js';
import { ikHandles } from '../src/rig/beastClips.js';
import { rigOf } from '../src/rig/rigFiles.js';

/** A plane through (0, 0, 0) rising `deg` towards dir (x, z). */
function slope(deg, dir = [1, 0]) {
  const t = Math.tan((deg * Math.PI) / 180);
  const n = new THREE.Vector3(-t * dir[0], 1, -t * dir[1]).normalize();
  return { y: (x, z) => t * (x * dir[0] + z * dir[1]), probe: (x, z) => ({ y: t * (x * dir[0] + z * dir[1]), n: n.toArray(), kind: 'ground' }), n };
}
const hinge = (q) => {
  let a = 2 * Math.atan2(q.x, q.w);
  if (a > Math.PI) a -= 2 * Math.PI;
  return a;
};
const ball = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w)));

test('the beasts\' ranges: the horse\'s rig file\'s ragdoll (its lower legs\' hinges, its upper legs\' cones); each beast its own, one with none the horse\'s', () => {
  const P = rigOf('horse').ragdoll.parts;
  const L = beastLimits('horse');
  assert.deepEqual([L.F[2].lo, L.F[2].hi], [P.foreLLo.joint.lower, P.foreLLo.joint.upper], 'the fore knee: its hinge');
  assert.deepEqual([L.H[2].lo, L.H[2].hi], [P.hindLLo.joint.lower, P.hindLLo.joint.upper], 'the hock: its hinge');
  assert.equal(L.F[0].cone, P.foreLUp.joint.cone);
  // (WP-ANIM3, round 295: every joint's range its rig file's, beside the joint: the elbow too, no longer the rules')
  const J = rigOf('horse').jointRanges;
  assert.deepEqual([L.F[1].lo, L.F[1].hi], [J.LF1.lower, J.LF1.upper], 'the elbow: the horse\'s rig file\'s');
  // (WP-RAGDOLL5: a deer has its own rig file's ranges; a beast with no rig file of its own the horse's)
  assert.notDeepEqual(beastLimits('deer'), L, 'a deer: its own, not the horse\'s');
  assert.deepEqual(beastLimits('unicorn'), L, 'a beast with no rig file: the horse\'s');
});

for (const [sp, deg, dir] of [['horse', 22, [1, 0]], ['horse', 25, [0, 1]], ['deer', 22, [0, -1]], ['cattle', 20, [1, 0]]]) {
  test(`a ${sp} standing on a ${deg}° slope (${dir.join(', ')}): its hooves on it, every leg joint within its range`, () => {
    setGroundIKSetting('on');
    const F = buildBeast(sp, undefined, 1, { seed: 0.3 });
    assert.ok(F, `the ${sp}'s figure file read`);
    const a = { species: sp, anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0, pitch: 0 };
    poseBeast(F, a, 0, 1 / 60);
    F.root.updateMatrixWorld(true);
    const ids = ['LF', 'RF', 'LH', 'RH'];
    const rest = Object.fromEntries(ids.map((id) => [id, F.b[id + '3'].getWorldPosition(new THREE.Vector3()).y]));
    const P = slope(deg, dir);
    F.root.position.set(5, P.y(5, 5), 5);
    for (let i = 0; i < 40; i++) {
      poseBeast(F, a, i / 60, 1 / 60);
      F.root.updateMatrixWorld(true);
      groundBeast(F, a, P.probe, 1 / 60);
    }
    F.root.updateMatrixWorld(true);
    const L = beastLimits(sp);
    for (const id of ids) {
      const p = F.b[id + '3'].getWorldPosition(new THREE.Vector3());
      const over = p.y - P.y(p.x, p.z);
      assert.ok(Math.abs(over - rest[id]) < 0.04, `${id} hoof ${(over * 100).toFixed(1)} cm over the slope (standing ${(rest[id] * 100).toFixed(1)})`);
      const lim = L[id[1] === 'F' ? 'F' : 'H'];
      const b0 = ball(F.b[id + '0'].quaternion), b1 = hinge(F.b[id + '1'].quaternion), b2 = hinge(F.b[id + '2'].quaternion);
      assert.ok(b0 <= lim[0].cone + 1e-4, `${id} upper leg ${b0.toFixed(2)} within its cone ${lim[0].cone}`);
      assert.ok(b1 >= lim[1].lo - 1e-4 && b1 <= lim[1].hi + 1e-4, `${id} bone 1 ${b1.toFixed(2)} within [${lim[1].lo}, ${lim[1].hi}]`);
      assert.ok(b2 >= lim[2].lo - 1e-4 && b2 <= lim[2].hi + 1e-4, `${id} knee/hock ${b2.toFixed(2)} within [${lim[2].lo}, ${lim[2].hi}]`);
      // (a hinge bends about its own axis only: no sideways bend)
      for (const n of [1, 2]) {
        const q = F.b[id + n].quaternion;
        assert.ok(Math.hypot(q.y, q.z) < 1e-6, `${id}${n} bends about its hinge only`);
      }
    }
  });
}

/** An animal of parts on a slope, posed and fitted for a while: its paws' heights over it against its standing ones. */
function standOn(F, P, pose, frames = 40, near = true) {
  pose(0);
  F.root.updateMatrixWorld(true);
  const legs = ikHandles(F).filter((h) => F.legs?.[h.id]);
  const rest = Object.fromEntries(legs.map((h) => [h.id, h.end.getWorldPosition(new THREE.Vector3()).y - F.root.position.y]));
  F.root.position.set(5, P.y(5, 5), 5);
  F.root.updateMatrixWorld(true);
  for (let i = 0; i < frames; i++) {
    pose(i);
    F.root.updateMatrixWorld(true);
    groundParted(F, { anim: 'stand', speed: 0 }, P.probe, 1 / 60, near);
  }
  F.root.updateMatrixWorld(true);
  return { legs, rest };
}

for (const [label, dir] of [['up it', [0, 1]], ['across it', [1, 0]]]) {
  test(`a dog standing on a 15° slope (${label}): its four paws on it within 1.5 cm, its legs within their ranges, its body pitched`, () => {
    setGroundIKSetting('on');
    const F = buildDog('shepherd', 1);
    assert.ok(F, 'the dog\'s figure read');
    const P = slope(15, dir);
    const { legs, rest } = standOn(F, P, (i) => poseDog(F, { anim: 'stand', speed: 0 }, i / 60, 1 / 60));
    assert.equal(legs.length, 4);
    const LIM = partedLimits('dog');
    for (const h of legs) {
      const p = h.end.getWorldPosition(new THREE.Vector3());
      const over = p.y - P.y(p.x, p.z);
      assert.ok(Math.abs(over - rest[h.id]) < 0.015, `${h.id} paw ${(over * 100).toFixed(1)} cm over the slope (standing ${(rest[h.id] * 100).toFixed(1)})`);
      const J = LIM[h.id];
      const t = F.legs[h.id].top.rotation.x, l = F.legs[h.id].low.rotation.x;
      assert.ok(t >= J.top[0] && t <= J.top[1], `${h.id} top ${t.toFixed(2)} in range`);
      assert.ok(l >= J.low[0] && l <= J.low[1], `${h.id} low ${l.toFixed(2)} in range`);
    }
    if (dir[1]) assert.ok(F._gik.pitch > 0.1, `its body pitched up the slope (${F._gik.pitch.toFixed(2)} rad)`);
  });
}

test('a cat on a 15° slope: its paws on it; far off (not near) or sitting: none', () => {
  setGroundIKSetting('on');
  const F = buildAnimal('cat', 'tabby', 1, { seed: 0.5 });
  const a = { species: 'cat', anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0 };
  const P = slope(15, [0, 1]);
  const { legs, rest } = standOn(F, P, (i) => poseAnimal(F, a, i / 60, 1 / 60));
  for (const h of legs) {
    const p = h.end.getWorldPosition(new THREE.Vector3());
    const over = p.y - P.y(p.x, p.z);
    assert.ok(Math.abs(over - rest[h.id]) < 0.01, `${h.id} paw ${(over * 100).toFixed(1)} cm over the slope (standing ${(rest[h.id] * 100).toFixed(1)})`);
  }
  const G = buildAnimal('cat', 'tabby', 1, { seed: 0.5 });
  let n = 0;
  poseAnimal(G, a, 0, 1 / 60);
  assert.equal(groundParted(G, a, (x, z) => (n++, P.probe(x, z)), 1 / 60, false), false, 'far: none');
  assert.equal(groundParted(G, { ...a, anim: 'sit' }, (x, z) => (n++, P.probe(x, z)), 1 / 60, true), false, 'sitting: none');
  assert.equal(n, 0);
});

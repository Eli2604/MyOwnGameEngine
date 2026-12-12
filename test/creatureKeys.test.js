import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
const { buildDog, poseDog } = await import('../src/render/dogs.js');
const BC = await import('../src/rig/beastClips.js');

// Any creature's moves by keys and IK (rig/beastClips.js; the Rig's 🦴 Keys: rig/beastClipPanel.js): the same for a
// skinned beast (a horse), a jointed one (a cat), a dog; saved, and played in the world in place of the built-in move.

const figs = () => [
  ['horse', buildAnimal('horse'), (F, id, t, dt) => poseAnimal(F, { species: 'horse', anim: id, speed: id === 'walk' ? 1.5 : 0 }, t, dt)],
  ['cat', buildAnimal('cat'), (F, id, t, dt) => poseAnimal(F, { species: 'cat', anim: id, speed: id === 'walk' ? 0.8 : 0 }, t, dt)],
  ['dog', buildDog('shepherd'), (F, id, t, dt) => poseDog(F, { anim: id, speed: id === 'walk' ? 1.2 : 0 }, t, dt)],
];

test('every creature: its bones and IK handles found, a gait baked over one stride, a jump keyed by dragging a foot', () => {
  for (const [name, F, pose] of figs()) {
    const B = BC.bonesOf(F);
    assert.ok(Object.keys(B).length >= 6, `${name}: ${Object.keys(B).length} bones`);
    assert.ok(B.body && B.head, `${name}: a body and a head`);
    const H = BC.ikHandles(F);
    assert.ok(H.filter((h) => h.chain && /foot/.test(h.label)).length >= 4, `${name}: four feet to drag (${H.map((h) => h.id).join(', ')})`);
    assert.ok(H.some((h) => h.id === 'head') && H.some((h) => h.body), `${name}: its head and its body`);
    assert.match(F.clipKey, name === 'dog' ? /^dog:shepherd$/ : new RegExp(`^species:${name}$`));
    // a walk baked: one stride, looped, its first and last keys near alike (the stride closes)
    const walk = BC.bakeClip(F, (id, t, dt) => pose(F, id, t, dt), 'walk', { gait: true, step: 0.05 });
    assert.ok(walk.len > 0.2 && walk.len < 3 && walk.keys.length >= 4, `${name}: walk ${walk.len.toFixed(2)} s, ${walk.keys.length} keys`);
    assert.ok(walk.keys.some((k) => Object.values(k.q).some((q) => Math.abs(q[3]) < 0.9999)), `${name}: its bones turn in the walk`);
    // a foot dragged up 10 % of its height: the leg reaches it, keyed at that frame
    const foot = H.find((h) => /fore/.test(h.label));
    pose(F, 'stand', 0, 0);
    F.root.updateMatrixWorld(true);
    const p0 = foot.end.getWorldPosition(new THREE.Vector3());
    const h = new THREE.Box3().setFromObject(F.root).getSize(new THREE.Vector3()).y;
    const target = p0.clone().add(new THREE.Vector3(0, 0.1 * h, 0.05 * h));
    const left = BC.ikChain(foot.chain, foot.end, target);
    assert.ok(left < 0.35 * p0.distanceTo(target), `${name}: the foot comes to the hand (${left.toFixed(3)} m left of ${p0.distanceTo(target).toFixed(3)})`);
    const c = BC.normalizeClip({ id: 'jump', len: 1, loop: false, keys: [] }) ?? { id: 'jump', len: 1, loop: false, keys: [] };
    BC.setKey(c, 0.5, F);
    pose(F, 'stand', 0, 0);
    BC.setKey(c, 0, F);
    assert.equal(c.keys.length, 2);
    // played back: at its key, the foot where it was dragged
    BC.applyPose(F, BC.sampleClip(c, 0.5), F.root);
    F.root.updateMatrixWorld(true);
    assert.ok(foot.end.getWorldPosition(new THREE.Vector3()).distanceTo(target) <= left + 1e-3, `${name}: its key plays the pose it was given`);
    // saved: the world plays it in place of its built-in jump
    BC.saveClip(F.clipKey, c);
    pose(F, 'jump', 0.5, 0);
    F.root.updateMatrixWorld(true);
    assert.ok(foot.end.getWorldPosition(new THREE.Vector3()).distanceTo(target) <= left + 1e-3, `${name}: the world's jump is its keys`);
    BC.removeClip(F.clipKey, 'jump');
    assert.equal(BC.clipFor(F.clipKey, 'jump'), null, `${name}: its built-in jump again`);
  }
});

test('clips cleaned and sampled: keys in order, looped from the last back to the first, held at the ends when once', () => {
  assert.equal(BC.normalizeClip(null), null);
  assert.equal(BC.normalizeClip({ keys: [] }), null);
  const qa = [0, 0, 0, 1], qb = [Math.sin(0.5), 0, 0, Math.cos(0.5)];
  const c = BC.normalizeClip({ id: 'x y!', len: 2, keys: [{ t: 1, q: { neck: qb }, body: [0, 0.1, 0], lift: 0.2 }, { t: 0, q: { neck: qa } }] });
  assert.equal(c.id, 'xy');
  assert.deepEqual(c.keys.map((k) => k.t), [0, 1]);
  assert.ok(Math.abs(BC.sampleClip(c, 1).lift - 0.2) < 1e-9, 'at its key');
  assert.ok(Math.abs(BC.sampleClip(c, 1.5).lift - 0.1) < 1e-9, 'half way back to the first (looped)');
  c.loop = false;
  assert.ok(Math.abs(BC.sampleClip(c, 1.8).lift - 0.2) < 1e-9, 'held at its last');
  assert.equal(BC.keyAt(c, 0.99), 0 + 1);
});

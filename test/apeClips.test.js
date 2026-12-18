import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { ApeRenderer, keyedOver } = await import('../src/render/apes.js');
const { MonkeyRenderer } = await import('../src/render/monkeys.js');
const { BI } = await import('../src/render/apeAnatomy.js');
const { MBI } = await import('../src/render/monkeyAnatomy.js');
const { flatRig, flatToLocal, localToFlat } = await import('../src/render/boneRig.js');
const BC = await import('../src/rig/beastClips.js');

// FEAT-208 (c), PLAN3 HM: the apes and the monkeys (skinned on a skeleton solved flat each frame) keyable: a clip by
// keys saved under the species plays over the solve (playClip: replaced, layered or added), a cyclic one by the sim's
// phase; each bone turned under its parent, so a keyed shoulder carries the arm and the hand.

const snap = (F) => F.bones.map((b) => [...b.position.toArray(), ...b.quaternion.toArray()]);
const far = (a, b) => Math.max(...a.flatMap((r, i) => r.map((v, j) => Math.abs(v - b[i][j]))));

function scene(kind) {
  const R = kind === 'ape' ? new ApeRenderer(new THREE.Group()) : new MonkeyRenderer(new THREE.Group());
  R.setQuality({ name: 'lowest' });
  const m = kind === 'ape'
    ? { species: 'gorilla', role: 'blackback', size: 1, p: [0, 0, 0], yaw: 0, anim: 'walk', phase: 0.2, speed: 1, seed: 0.3, look: [0, 1, 5] }
    : { species: 'macaque', size: 1, p: [0, 0, 0], yaw: 0, anim: 'walk', phase: 0.2, speed: 1, seed: 0.3 };
  const w = kind === 'ape' ? { apes: [m] } : { monkeys: [m] };
  const eye = new THREE.Vector3(0, 1.5, 40);
  const at = (t, phase) => ((m.phase = phase), R.update(w, t, 1 / 60, eye), snap(R.figs.get(m)));
  return { R, m, at, F: () => R.figs.get(m) };
}

test('a hierarchy over the flat bones: the solve through it and back is the solve', () => {
  const { at, F } = scene('ape');
  at(0, 0.2);
  const f = F(), before = snap(f);
  flatToLocal(f.R, f.bones);
  localToFlat(f.R, f.bones);
  assert.ok(far(before, snap(f)) < 1e-6, `${far(before, snap(f))}`);
  // (its parents first)
  const seen = new Set();
  for (const { i, p } of f.R.list) (assert.ok(p < 0 || seen.has(p)), seen.add(i));
  assert.equal(Object.keys(flatRig(['a', 'b', 'c'], (n) => ({ b: 'a', c: 'b' })[n]).b).length, 3);
});

for (const kind of ['ape', 'monkey']) {
  test(`a ${kind}'s walk keyed: by the sim's phase, the arm carrying the hand, layered by its weight; none saved: the solve as it was`, () => {
    const { at, F, R, m } = scene(kind);
    const I = kind === 'ape' ? BI : MBI;
    const S0 = at(1, 0.4), f = F();
    // (the solve put back on its bones, then what plays over it at the sim's phase and the world's time)
    const over = (phase, t) => {
      f.bones.forEach((b, i) => (b.position.fromArray(S0[i]), b.quaternion.fromArray(S0[i], 3)));
      const played = keyedOver(f, { ...m, phase }, t);
      return [played, snap(f)];
    };
    // (none saved: nothing plays, the solve as it was)
    const [none, N] = over(0.5, 1);
    assert.ok(!none && far(N, S0) === 0);
    const turn = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
    const arm = (q) => ({ upperArmL: q });
    // (added: the arm swung 0.8 rad forward half way through the stride, back by its end)
    BC.saveClip(f.clipKey, { id: 'walk', len: 1, loop: true, blend: 'add', keys: [{ t: 0, q: arm(turn(0)) }, { t: 0.5, q: arm(turn(0.8)) }, { t: 1, q: arm(turn(0)) }] });
    assert.equal(BC.syncOf(BC.clipFor(f.clipKey, 'walk')), 'phase');
    const [played, A] = over(0.5, 1);
    assert.ok(played);
    assert.ok(far(A, over(0.5, 7.3)[1]) < 1e-12, 'by the phase, not the time');
    assert.ok(far(over(0, 3)[1], S0) < 1e-6, 'at its first key nothing added');
    const ang = (s, n) => new THREE.Quaternion(...s[I[n]].slice(3)).angleTo(new THREE.Quaternion(...S0[I[n]].slice(3)));
    const dist = (s, n) => new THREE.Vector3(...s[I[n]].slice(0, 3)).distanceTo(new THREE.Vector3(...S0[I[n]].slice(0, 3)));
    assert.ok(Math.abs(ang(A, 'upperArmL') - 0.8) < 1e-3, `the arm ${ang(A, 'upperArmL')}`);
    assert.ok(Math.abs(ang(A, 'handL') - 0.8) < 1e-3 && dist(A, 'handL') > 0.05, `the hand carried: ${ang(A, 'handL')} rad, ${dist(A, 'handL')} m`);
    assert.ok(dist(A, 'upperArmL') < 1e-6 && dist(A, 'handR') < 1e-9 && dist(A, 'head') < 1e-9, 'the shoulder in place, the rest as solved');
    // (layered at 0.5 toward a key of no turn under the clavicle: half the solve's own turn there)
    over(0.5, 1);
    BC.saveClip(f.clipKey, { id: 'walk', len: 1, loop: true, blend: 'layer', weight: 0.5, keys: [{ t: 0, q: arm(turn(0)) }] });
    f.bones.forEach((b, i) => (b.position.fromArray(S0[i]), b.quaternion.fromArray(S0[i], 3)));
    flatToLocal(f.R, f.bones);
    const want = f.b.upperArmL.quaternion.clone().slerp(new THREE.Quaternion(), 0.5);
    over(0.3, 2);
    flatToLocal(f.R, f.bones);
    assert.ok(f.b.upperArmL.quaternion.angleTo(want) < 1e-6, 'layered half way to the key');
    // (in the world: a frame with the clip saved plays it over the solve)
    const W = at(4, 0.5);
    flatToLocal(f.R, f.bones);
    assert.ok(f.b.upperArmL.quaternion.angleTo(new THREE.Quaternion()) > 1e-3 && W.length === S0.length);
    BC.removeClip(f.clipKey, 'walk');
    R.dispose();
  });
}

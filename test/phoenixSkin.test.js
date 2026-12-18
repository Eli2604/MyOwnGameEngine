import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhoenixRenderer, phoenixFigureReady } from '../src/render/phoenix.js';
import { createPhoenixStage } from '../src/rig/phoenixStage.js';
import { bonesOf, ikHandles, saveClip, removeClip, _resetClipCache } from '../src/rig/beastClips.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

// FEAT-208 (c), PLAN3 HM: the phoenix a skeleton, a bone a part and a feather, drawn as one skinned mesh a material (87
// draws → 4); its clips by keys over its pose, a 'wingbeat' by the beat's phase. (scripts/creatureFigures/
// cmpPhoenixSkin.mjs: every vertex where its parts had it, through every act.)
test('its parts bones, drawn as one skinned mesh a material; its wings chains', async () => {
  await phoenixFigureReady();
  const R = new PhoenixRenderer(new THREE.Group(), null);
  const st = createPhoenixStage();
  st.play('fly');
  for (let k = 0; k < 10; k++) st.step(1 / 30);
  R.update(st.world, st.world.time, 1 / 30, null);
  const b = R.birds[0];
  const drawn = [];
  b.g.traverse((o) => o.isMesh && o.visible && drawn.push(o));
  assert.equal(drawn.length, 4);
  assert.ok(drawn.every((m) => m.isSkinnedMesh && m.parent === b.g));
  const feathers = drawn.find((m) => m.material === R.featherMat);
  assert.ok(feathers.geometry.attributes.aSeed, 'each feather its seed');
  assert.equal(feathers.renderOrder, 2);
  const B = bonesOf(b.rig);
  for (const n of ['body', 'head', 'armL', 'forearmL', 'handL', 'featherL0', 'featherR23', 'streamer0']) assert.ok(B[n], n);
  assert.deepEqual(ikHandles(b.rig).filter((h) => /^wing/.test(h.id)).map((h) => h.id).sort(), ['wingL', 'wingR']);
});

test('a wingbeat clip over its wings by the beat’s phase', async () => {
  await phoenixFigureReady();
  _resetClipCache();
  const R = new PhoenixRenderer(new THREE.Group(), null);
  const st = createPhoenixStage();
  st.play('fly');
  for (let k = 0; k < 40; k++) st.step(1 / 30);
  R.update(st.world, st.world.time, 1 / 30, null);
  const b = R.birds[0], f = st.bird;
  assert.ok(f.flapRate > 0 && (f.wing ?? 0) > 0.5, 'flying');
  const up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1).toArray();
  saveClip('species:phoenix', { id: 'wingbeat', len: 1, loop: true, blend: 'layer', keys: [{ t: 0, q: { armL: [0, 0, 0, 1] } }, { t: 0.5, q: { armL: up } }, { t: 1, q: { armL: [0, 0, 0, 1] } }] });
  try {
    for (const t of [3, 11]) {
      f.flap = Math.PI; // (half a beat: the clip's middle, whatever the time)
      R.pose(b, f, t, 0);
      assert.ok(b.rig.b.armL.quaternion.angleTo(new THREE.Quaternion(...up)) < 0.03, `at ${t}`);
    }
  } finally {
    removeClip('species:phoenix', 'wingbeat');
    _resetClipCache();
  }
});

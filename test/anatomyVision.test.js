import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AnatomyVision, VISIONS } from '../src/render/anatomyVision.js';
import { SEGMENTS } from '../src/sim/anatomy.js';

test('vision: off draws nothing; x-ray a skeleton per man near the camera, echo his vessels and organs; his wounds marked', () => {
  const root = new THREE.Group();
  const v = new AnatomyVision(root);
  const near = { p: [2, 0, 2], yaw: 0.4 };
  const lying = { p: [4, 0, 2], yaw: 0, crawling: true, woundList: [{ at: [0.08, 0.2, 0.3], bone: true, bleed: 2.5, type: 'penetrating' }] };
  const far = { p: [200, 0, 2], yaw: 0 };
  v.setWorld({ enemies: [near, lying, far] });
  assert.deepEqual(VISIONS, ['off', 'xray', 'echo']);
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.size, 0, 'off');
  v.setMode('xray');
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.size, 2, 'the two near, not the far one');
  const bones = v.figure('xray', 'stand').children.filter((m) => m.material === v.mats.bone);
  assert.equal(bones.length, SEGMENTS.length, 'a bone per segment');
  assert.equal(v.items.get(lying).stance, 'lie');
  assert.equal(v.items.get(lying).marks.children.length, 1, 'the broken bone marked');
  v.setMode('echo');
  v.update(0.016, [0, 1.6, 0]);
  const echo = v.figure('echo', 'stand').children;
  assert.ok(echo.filter((m) => m.material === v.mats.artery || m.material === v.mats.vein).length > 10, 'vessels');
  assert.ok(echo.filter((m) => m.material === v.mats.organ).length >= 8, 'organs');
  assert.equal(v.items.get(lying).marks.children.length, 1, 'the bleed marked');
  // it moves with him
  near.p = [3, 0, 1];
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.get(near).obj.position.x, 3);
});

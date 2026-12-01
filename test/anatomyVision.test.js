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
  // (off from the start: the group holds the screen's 96 % dark overlay; it was visible before any
  // setMode, and every scene was drawn under it, on every tier)
  assert.equal(v.group.visible, false, 'a new vision is off: nothing drawn, the overlay hidden');
  v.setMode('xray');
  assert.equal(v.group.visible, true);
  v.setMode('off');
  assert.equal(v.group.visible, false);
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.size, 0, 'off');
  v.setMode('xray');
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.size, 2, 'the two near, not the far one');
  // (one mesh a material: userData.parts the pieces merged into it)
  const parts = (g, ...mats) => g.children.filter((m) => mats.includes(m.material)).reduce((n, m) => n + m.userData.parts, 0);
  assert.equal(v.figure('xray', 'stand').children.length, 2, 'x-ray: two draws a man');
  assert.equal(parts(v.figure('xray', 'stand'), v.mats.bone), SEGMENTS.length, 'a bone per segment');
  assert.equal(v.items.get(lying).stance, 'lie');
  assert.equal(v.items.get(lying).marks.children.length, 1, 'the broken bone marked');
  v.setMode('echo');
  v.update(0.016, [0, 1.6, 0]);
  const echo = v.figure('echo', 'stand');
  assert.ok(echo.children.length <= 5, `echo: ${echo.children.length} draws a man`);
  assert.ok(parts(echo, v.mats.artery, v.mats.vein) > 10, 'vessels');
  assert.ok(parts(echo, v.mats.organ) >= 8, 'organs');
  assert.equal(v.items.get(lying).marks.children.length, 1, 'the bleed marked');
  // it moves with him
  near.p = [3, 0, 1];
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(v.items.get(near).obj.position.x, 3);
});

test('vision: cheap on a squad: one mesh a material a man, and the far build coarser beyond LOD_FAR', async () => {
  const { LOD_FAR } = await import('../src/render/anatomyVision.js');
  const v = new AnatomyVision(new THREE.Group());
  const men = [0, 1, 2, 3].map((k) => ({ p: [2 + k, 0, 2], yaw: 0 }));
  const far = { p: [LOD_FAR + 10, 0, 0], yaw: 0 };
  v.setWorld({ enemies: [...men, far] });
  const tris = (g) => g.children.reduce((n, m) => n + m.geometry.index.count / 3, 0);
  for (const mode of ['xray', 'echo']) {
    v.setMode(mode);
    v.update(0.016, [0, 1.6, 0]);
    let draws = 0;
    v.group.traverse((o) => o.isMesh && draws++);
    assert.ok(draws <= 5 * (mode === 'xray' ? 2 : 5) + 2, `${mode}: ${draws} draws for five men (was 34 / 67 each)`);
    assert.equal(v.items.get(men[0]).lod, 0);
    assert.equal(v.items.get(far).lod, 1, 'the far one coarser');
    assert.ok(tris(v.figure(mode, 'stand', null, 1)) < tris(v.figure(mode, 'stand', null, 0)) * 0.6, `${mode}: far ${tris(v.figure(mode, 'stand', null, 1))} triangles, near ${tris(v.figure(mode, 'stand', null, 0))}`);
  }
});

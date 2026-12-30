import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RIG_OVERLAYS, OVERLAY_KEYS, loadOverlays, saveOverlays, maskView } from '../src/rig/viewToggles.js';

// FEAT-255 (WP-HEADP): the Rig's View › Overlays: the boxes, the IK handles, the bones, the ghosts and the motion paths
// switched off over the figure, remembered per user.

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('the overlays: all on at first; a choice kept in the user\'s storage and read again; a broken one ignored', () => {
  assert.deepEqual(OVERLAY_KEYS, ['boxes', 'ik', 'bones', 'ghosts', 'paths']);
  for (const o of RIG_OVERLAYS) assert.ok(o.label && o.hint);
  const S = memory();
  assert.deepEqual(loadOverlays(S), { boxes: true, ik: true, bones: true, ghosts: true, paths: true });
  saveOverlays({ ...loadOverlays(S), boxes: false, ik: false }, S);
  assert.deepEqual(loadOverlays(S), { boxes: false, ik: false, bones: true, ghosts: true, paths: true });
  S.setItem('rig.overlays', '{not json');
  assert.equal(loadOverlays(S).boxes, true);
  assert.equal(loadOverlays(null).ik, true, 'no storage: all on');
});

test('over the workbench\'s view: an overlay off takes its parts out, on leaves the item\'s choice', () => {
  const v = { object: true, skeleton: true, zones: true, ik: true, physics: true, forces: false };
  assert.deepEqual(maskView(v, { boxes: false }), { ...v, physics: false }, 'the hit areas their own switch (FEAT-317)');
  assert.deepEqual(maskView(v, { ik: false, bones: false }), { ...v, ik: false, skeleton: false });
  assert.deepEqual(maskView({ ...v, ik: false }, { ik: true }), { ...v, ik: false }, 'on: the item\'s own choice');
  assert.deepEqual(maskView(v, {}), v);
});

test('the bench keeps the item\'s view and draws it less the overlays off; the stage offers them in its View menu', async () => {
  const { RigBench } = await import('../src/rig/rigBench.js');
  const B = Object.create(RigBench.prototype);
  B.view = { object: true, skeleton: false, zones: false, ik: false, physics: false };
  B.showObject = () => {};
  B.clearLayer = () => {};
  B.setView({ skeleton: true, ik: true, physics: true });
  assert.ok(B.view.ik && B.view.physics && B.view.skeleton);
  B.setOverlays({ boxes: false, ik: false, bones: true });
  assert.ok(!B.view.ik && !B.view.physics && B.view.skeleton, 'boxes and IK handles off');
  B.setOverlays({ boxes: true, ik: true, bones: true });
  assert.ok(B.view.ik && B.view.physics, 'back as the item had them');
  const stage = readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(stage, /title: 'Overlays'/);
  // (Boxes reaches the bench's physics parts through setOverlays; the hit areas are their own switch, FEAT-317)
  for (const k of ['rigOverlays.ik', 'rigOverlays.ghosts', 'rigOverlays.paths', 'bench.setOverlays(overlaysNow())', 'setHitAreas(']) assert.ok(stage.includes(k), k);
});

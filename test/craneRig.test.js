// FEAT-243: Port City's container cranes as rigged 📦 objects (their rig file's joints carry the object's pieces, its
// animations keyed: rig/jointPieces.js, the Rig's rig item), the containers as library objects (their looks the lines'
// colours and markings: world/transport/port/containers.js LINE_COLOURS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sampleKeys, keyedAnimations, jointPoser } from '../src/rig/jointPieces.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { objectModel } from '../src/render/objectFiles.js';
import { LINE_COLOURS, LINE_LOOKS } from '../src/world/transport/port/containers.js';
import { rigTargetForRigItem } from '../src/rig/rigItems.js';
import { animationGroups } from '../src/editor/animations.js';

test('keys sampled: linear between, held at the ends', () => {
  const K = { a: [[0, 0], [10, 20]], b: [[2, 5]] };
  assert.deepEqual(sampleKeys(K, 5), { a: 10, b: 5 });
  assert.deepEqual(sampleKeys(K, -1), { a: 0, b: 5 });
  assert.deepEqual(sampleKeys(K, 99), { a: 20, b: 5 });
});

test('the crane\'s rig: its joints carry its object\'s pieces, its animations keyed; played on its object', () => {
  const R = rigOf('cranes', 'stsCrane');
  assert.deepEqual(R.joints.trolley.pieces, ['Trolley']);
  assert.deepEqual(R.joints.hoist.pieces, ['Spreader']);
  const A = keyedAnimations(R);
  assert.ok(['anim-gantry', 'anim-trolley-out', 'anim-hoist-down'].every((id) => A.some((a) => a.id === id)));
  const M = objectModel(R.object, { joints: R.joints });
  assert.ok(M?.group, 'the crane\'s object read');
  const play = jointPoser(R, M.group);
  assert.ok(play, 'its joints found in the object');
  const at = (name) => {
    M.group.updateMatrixWorld(true);
    const o = M.group.getObjectByName(name);
    return new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  };
  play('stand', 0);
  const t0 = at('Trolley'), s0 = at('Spreader'), p0 = at('Portal');
  // the trolley out over the ship: 25 m along its boom, the spreader with it
  play('anim-trolley-out', 11.999);
  const t1 = at('Trolley'), s1 = at('Spreader');
  assert.ok(Math.abs(t1.z - t0.z - 25) < 0.1 && Math.abs(s1.z - s0.z - 25) < 0.1, `trolley ${(t1.z - t0.z).toFixed(2)}, spreader ${(s1.z - s0.z).toFixed(2)}`);
  assert.ok(at('Portal').distanceTo(p0) < 1e-6, 'the portal stays');
  // the spreader lowered on its ropes, the trolley still out
  play('anim-hoist-down', 13.999);
  assert.ok(at('Spreader').y < s0.y - 13.9 && Math.abs(at('Trolley').z - t1.z) < 0.1);
  // the gantry along the quay: all of it
  play('anim-gantry', 19.999);
  assert.ok(Math.abs(at('Portal').x - p0.x - 15) < 0.1 && Math.abs(at('Trolley').x - t0.x - 15) < 0.1);
});

test('the Rig shows the crane as its rig item, its keyed animations its clips', () => {
  const T = rigTargetForRigItem('stsCrane', { getEntry: () => ({ id: 'x', rig: { kind: 'pivots' } }), forEntry: () => ({ kind: 'human', standIn: { kind: 'rigged' } }) });
  assert.equal(T?.standIn?.kind, 'rigItem', 'its rig item, not its 📦 pivots');
  const clips = animationGroups({ kind: 'rigItem', rigItem: T.standIn.rigItem })[0].clips.map((c) => c.id);
  assert.ok(clips.includes('anim-trolley-out') && clips.includes('stand'), clips.join(', '));
});

test('the containers\' looks: a line\'s colour and markings each; the Port city\'s boxes take them', () => {
  for (const ft of [20, 40]) {
    const e = JSON.parse(fs.readFileSync(`public/library/objects/props/containers/container-${ft}/entry.json`, 'utf8'));
    const V = e.looks.variants;
    assert.ok(Object.keys(V).length >= 13 && V.reefer, `${ft} ft: its looks`);
    for (const v of Object.values(V)) assert.ok(/^#[0-9a-f]{6}$/i.test(v.colors.Container) && /^[A-Z]{3}U$/.test(v.marking.owner));
  }
  assert.equal(LINE_COLOURS.length, 12);
  assert.equal(LINE_COLOURS[0], '#2f6fb0', 'the same colours as before, in their order');
  assert.equal(LINE_LOOKS.length, 12);
});

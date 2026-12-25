// FEAT-268 (7): the container crane's boom key: the direction it moves the boom is checked, not left to a guess.
// The boom reaches out to the waterside (+z from its pivot); its key growing raises its tip (the boom lifted to
// clear the ship), on the crane's 📦 object posed by its rig file's joints (rig/jointPieces.js) and by the
// object's own drawing (render/riggedObject.js poseJoints takes the same axis, a name or a vector).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bindJointNodes, poseJointNodes } from '../src/rig/jointPieces.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { objectModel } from '../src/render/objectFiles.js';

test('the crane\'s boom: its tip rises as its key grows, within its limits', () => {
  const R = rigOf('cranes', 'stsCrane');
  const J = R.joints.boom;
  assert.ok(J && J.max > J.min, 'the boom joint with its limits');
  const M = objectModel(R.object, { joints: R.joints });
  assert.ok(M?.group, 'the crane\'s object read');
  const B = bindJointNodes(M.group, R.joints);
  assert.ok(B.nodes.some((n) => n.id === 'boom'), 'the boom\'s node found in the object');
  const tipY = (v) => {
    poseJointNodes(B, { boom: v });
    M.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(M.group.getObjectByName('Boom'));
    return box.max.y;
  };
  const steps = [0, 0.25, 0.5, 1, J.max].filter((v) => v >= J.min && v <= J.max);
  const ys = steps.map(tipY);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] > ys[i - 1] + 0.5, `the tip at ${steps[i]} rad (${ys[i].toFixed(2)} m) above ${steps[i - 1]} rad (${ys[i - 1].toFixed(2)} m)`);
  assert.ok(ys.at(-1) - ys[0] > 15, `raised at its max: ${(ys.at(-1) - ys[0]).toFixed(1)} m`);
});

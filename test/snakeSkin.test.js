import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal, poseAnimal } from '../src/render/animals.js';

// FEAT-208 (PLAN3 HM): a snake's body is a skin on its spine's bones (a bone at each ring), posed along its track
// each frame; its rings no longer written (scripts/creatureFigures/cmpSnakeSkin.mjs compares against the commit before).

test('a snake skinned on its spine: a bone a ring, following its track as it slithers and coils', () => {
  for (const sp of ['adder', 'grassSnake']) {
    const F = buildAnimal(sp);
    assert.ok(F.mesh.isSkinnedMesh, `${sp}: its body skinned`);
    assert.equal(F.bones.length, F.ringS.length, `${sp}: a bone at each ring`);
    const a = { species: sp, p: [0, 0, 0], yaw: 0, anim: 'move', speed: 0.4, wave: 0 };
    for (let i = 0; i < 90; i++) {
      a.p = [0, 0, a.p[2] + 0.4 / 30];
      a.wave += 0.4 / 30;
      poseAnimal(F, { ...a }, i / 30, 1 / 30);
    }
    F.root.updateMatrixWorld(true);
    F.mesh.skeleton.update();
    // its head's ring at the head, its tail's behind it (moving +z), the skin round each bone at its ring's radius
    const head = new THREE.Vector3().setFromMatrixPosition(F.bones[0].matrixWorld), tail = new THREE.Vector3().setFromMatrixPosition(F.bones.at(-1).matrixWorld);
    assert.ok(Math.abs(head.z - a.p[2]) < 0.05 && tail.z < head.z - 0.5 * F.L, `${sp}: along its track (head ${head.z.toFixed(2)}, tail ${tail.z.toFixed(2)})`);
    const v = new THREE.Vector3(), i = Math.floor(F.ringS.length / 2), RS = F.mesh.geometry.attributes.position.count / F.ringS.length - 1;
    F.mesh.getVertexPosition(i * (RS + 1), v);
    const c = new THREE.Vector3().setFromMatrixPosition(F.bones[i].matrixWorld);
    assert.ok(Math.abs(v.distanceTo(c) - F.radius[i]) < 1e-5, `${sp}: its skin round its bone`);
  }
});

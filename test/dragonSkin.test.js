import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { DragonRenderer } from '../src/render/dragon.js';

// FEAT-208 (PLAN3 HM): the dragon's body and fins are a skin on its spine's bones (a bone at each ring), posed from
// the simulation's trail; the skinned vertices are where the tube rebuilt each frame had them
// (scripts/creatureFigures/cmpDragonSkin.mjs compares the whole figure against the commit before).

const KINDS = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
const PAL = { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] };

test('the dragon skinned on its spine: a bone a ring, its skin where the tube was', () => {
  const sim = createSimulation({ world: { size: [60, 3, 60], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start: 'ground' }, x: 30, z: 30, rotation: 90 }], noFire: true });
  const w = sim.world, d = w.dragons[0];
  d.colours = 'bronze';
  const R = new DragonRenderer(new THREE.Group(), null);
  R.mats = { bronze: { pal: PAL, ...Object.fromEntries(KINDS.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) } };
  R.mats.bronze.body.userData.glow = { value: 0 };
  R.stainTex = new THREE.Texture();
  for (let i = 0; i < 40; i++) (w.time += 0.05), sim.dragonAI.step(0.05);
  R.update(w, w.time, 0.5);
  const f = R.figures[0];
  assert.ok(f, 'its figure built');
  assert.ok(f.body.isSkinnedMesh && f.crest.isSkinnedMesh, 'its body and fins skinned');
  assert.equal(f.bones.length, f.rings, 'a bone at each ring');
  assert.equal(f.body.skeleton, f.crest.skeleton, 'one skeleton');
  // each ring's vertices: its frame's point, out along its side and up by the ring's outline
  R.scene.updateMatrixWorld(true);
  f.skeleton.update();
  const { ring, belly } = f.BD, RS = f.RS, v = new THREE.Vector3();
  let worst = 0;
  for (let m = 0; m < f.rings; m += 3)
    for (let j = 0; j <= RS; j += 2) {
      const fr = f.frames[m], [c, s] = ring[j];
      const x = fr.rx * c, y = fr.ry * (s < 0 ? belly : 1) * s;
      const want = fr.p.clone().addScaledVector(fr.s, x).addScaledVector(fr.u, y);
      f.body.getVertexPosition(m * (RS + 1) + j, v).applyMatrix4(f.body.matrixWorld);
      worst = Math.max(worst, v.distanceTo(want));
    }
  assert.ok(worst < 1e-4, `the skin on the rings (${worst} m off)`);
  // its spine follows the trail: the first bone at the snout's end of the spine, the last at the tail's
  const e = f.bones.at(-1).matrixWorld.elements;
  assert.ok(Math.hypot(e[12] - d.spine.at(-1)[0], e[13] - d.spine.at(-1)[1], e[14] - d.spine.at(-1)[2]) < 1e-4, 'the last bone at the tail');
});

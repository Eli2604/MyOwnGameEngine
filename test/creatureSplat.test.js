// FEAT-243: the Rig's Splat on a creature stand-in (rig/creatureSplat.js): a throw at its coat's own trace map
// (render/coatTraceFx.js), a man's preset scaled to it, a side at its middle, stepped, the readout, reset, let go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal } from '../src/render/animals.js';
import { ApeRenderer } from '../src/render/apes.js';
import { CreatureSplat, creatureThrow } from '../src/rig/creatureSplat.js';
import { coatAt } from '../src/render/coatTraceFx.js';
import { TOOLS } from '../src/editor/assistantTools.js';

test('a horse splashed with mud from its left: its coat keeps it on that side; reset clean; let go', () => {
  const F = buildAnimal('horse');
  const S = new CreatureSplat();
  const r = S.throw(F, { fluid: 'mud', amount: 1, spread: 0.2, side: 'left' }, 32);
  assert.ok(r.hits > 0 && /mud/.test(r.readout), r.readout);
  S.step(0.2);
  const box = new THREE.Box3().setFromObject(F.root), mid = box.getCenter(new THREE.Vector3());
  // (its left: +x in its frame, the root unturned)
  const L = coatAt(F, [box.max.x, mid.y, mid.z]), R = coatAt(F, [box.min.x, mid.y, mid.z]);
  assert.ok(L.mud > 0.05 && R.mud < 0.01, `left ${L.mud.toFixed(2)}, right ${R.mud.toFixed(2)}`);
  assert.equal(S.reset(), 'Clean and dry.');
  S.release();
  assert.ok(!F.coatTrace, 'its map let go');
});

test('a man\'s preset scaled to a creature: a bucket over it comes from above, at its height', () => {
  const F = buildAnimal('horse');
  const t = creatureThrow(F, { preset: 'bucket' });
  const box = new THREE.Box3().setFromObject(F.root);
  assert.equal(t.fluid, 'water');
  assert.ok(t.from[1] > t.at[1] + 0.3, 'from above');
  assert.ok(t.at[1] > box.min.y + (box.max.y - box.min.y) * 0.7, 'high on it, as on his head');
  assert.throws(() => creatureThrow(F, { preset: 'nope' }), /No throw/);
  // (a click's point kept as given: the world)
  const w = creatureThrow(F, { world: true, at: [1, 1, 1], from: [2, 1, 1], fluid: 'wine' });
  assert.deepEqual(w.at, [1, 1, 1]);
});

test('an ape on the stage: wine thrown at it lands on its coat', () => {
  const R = new ApeRenderer(new THREE.Group());
  const apes = [{ species: 'chimpanzee', role: 'adult', size: 1, p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, seed: 0.3 }];
  for (let i = 0; i < 3; i++) R.update({ apes }, i / 60, 1 / 60, new THREE.Vector3(0, 1.2, 2));
  const F = R.figs.get(apes[0]);
  const S = new CreatureSplat();
  const r = S.throw(F, { fluid: 'wine', amount: 0.6, side: 'front' }, 32);
  assert.ok(r.hits > 0 && /stain/.test(r.readout), r.readout);
  S.release();
});

test('the assistant\'s splat names the animal', () => {
  const T = TOOLS.find((t) => t.name === 'splat');
  assert.ok(T.input.properties.animal, 'splat { animal }');
});

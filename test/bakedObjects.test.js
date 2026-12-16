// FEAT-177: objects the world draws with its own builders, baked as example files (objects/bakedObjects.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAKED_RECIPES } from '../src/objects/bakedObjects.js';
import { CODE_OBJECT_EXAMPLES } from '../src/objects/codeObjects.js';

const recipe = (id) => BAKED_RECIPES.find((r) => r.id === id);

test('the baked recipes are code object examples, with ids of their own', () => {
  const ids = CODE_OBJECT_EXAMPLES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
  for (const R of BAKED_RECIPES) {
    assert.ok(ids.includes(R.id), R.id);
    assert.ok(R.name && R.category && R.kind && typeof R.build === 'function', R.id);
  }
});

test('a shaped car: its body, glass and four wheels as pieces, the wheels on pivots, on its base', async () => {
  const B = await recipe('example-sedan').build();
  const names = B.pieces.map((p) => p.name);
  for (const n of ['Body', 'Glass', 'Wheel FL', 'Wheel RR']) assert.ok(names.includes(n), n);
  assert.equal(B.rig.kind, 'pivots');
  assert.equal(B.rig.pivots.length, 4);
  for (const P of B.rig.pivots) assert.ok(Math.abs(P.at[1] - 0.33) < 0.05, `${P.name} at its axle: ${P.at}`);
  let lo = Infinity;
  for (let i = 1; i < B.mesh.pos.length; i += 3) lo = Math.min(lo, B.mesh.pos[i]);
  assert.ok(Math.abs(lo) < 1e-4, 'its lowest point on the ground');
  assert.ok(B.hitZones.length > 0 && B.hitZones.every((z) => B.pieces.some((p) => p.name === z.linkedPart)));
});

test('a village prop from its Parts and a creature from its figure', async () => {
  const W = await recipe('example-village-well').build();
  assert.ok(W.pieces.length > 5 && W.mesh.regions.length < 256);
  assert.ok(W.pieces.some((p) => p.name === 'Bucket'));
  for (let i = 0; i < W.mesh.pos.length; i++) assert.ok(Number.isFinite(W.mesh.pos[i]));
  const C = await recipe('example-dog-wolf').build();
  assert.equal(C.rig?.kind, 'quadruped');
  assert.ok(C.pieces.some((p) => p.name === 'Head'));
  const H = await recipe('example-whale').build();
  assert.equal(H.physics.environment, 'sea');
  assert.equal(H.rig.pivots.length, 2, 'its pectorals on pivots');
});

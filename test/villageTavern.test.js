import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene, zoneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { FurnitureRenderer, woodTint, WOOD_REF } from '../src/render/furniture.js';

test("the harbour village: the king's procession leaves the tavern's people alone (no charge at civilians); the king stays in his howdah", () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'village'));
  const w = sim.world;
  for (let k = 0; k < 150; k++) sim.step(0.2);
  const L = w.voyageLocals ?? [];
  assert.ok(L.length >= 3, 'the keeper and his locals');
  for (const q of L) {
    assert.ok(!q.e.dead && q.e.health > 90, `${q.e.name} alive and well (${q.e.health})`);
    if (!q.keeper) assert.ok(q.e.seated, `${q.e.name} at a table`);
  }
  for (const G of w.mounts ?? []) assert.notEqual(G.mode, 'charge', 'nobody to charge in the square');
  // (the king: not the white figure lying by the tavern, shot by his own archers in the howdah)
  const king = w.enemies.find((e) => e.archetype === 'king');
  assert.ok(king && !king.dead && king.health > 90 && king.p[1] > 5, 'the king alive, up in his howdah');
});

test('the furniture: its wooden parts drawn with the wood texture, their colour over it; upholstery and metal parts by their material', () => {
  assert.deepEqual(woodTint(WOOD_REF).map((v) => +v.toFixed(3)), [1, 1, 1]);
  assert.ok(woodTint([0.3, 0.2, 0.1]).every((v) => v < 0.3), 'a dark wood stays dark');
  const R = new FurnitureRenderer(new THREE.Group());
  const box = (material, round = false) => ({ c: [0, 0, 0], s: [0.1, 0.1, 0.1], material, color: [0.42, 0.3, 0.18], round });
  const P = { def: { parts: [box('wood'), box('wood', true), box('fabric'), box('steel', true)] }, parts: [0, 1, 2, 3].map(() => ({ char: 0 })), body: { sleeping: false, interpolated: (a, o) => o }, state: 'ok' };
  R.build({ furniture: [P] });
  assert.equal(P._slots[0].mesh, R.woodBox);
  assert.equal(P._slots[1].mesh, R.woodRound);
  assert.equal(P._slots[2].mesh, R.softBox);
  assert.equal(P._slots[3].mesh, R.metalRound);
  assert.equal(R.softBox.material.userData.matKind, 'fabric');
  assert.equal(R.metalRound.material.userData.matKind, 'steel');
  assert.equal(R.woodBox.count, 1);
});

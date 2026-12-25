import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PRIMARY, fullKit } from '../src/ai/loadout.js';
import { archetypeKit } from '../src/ai/archetypes.js';
import { OperatorFigure } from '../src/operator/rig.js';
import { seed } from './seed.js';

const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};
/** Two teams of two face to face, 6 m apart: Alpha (blue) as `a`, Bravo (red) as `b`. */
function duel(a, b) {
  const sim = createSimulation({
    world: { size: [20, 3, 10], h: 0.2, ground: 'soil' },
    objects: [
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 2, archetype: a, threatX: 6, threatZ: 0, skill: 'veteran' }, x: 7, z: 5 },
      { type: 'squad', params: { unit: 'Bravo', side: 'red', size: 2, archetype: b, threatX: -6, threatZ: 0, skill: 'veteran' }, x: 13, z: 5 },
    ],
    noFire: true,
  });
  return sim;
}

test('swords: the knight carries a longsword, the samurai a katana; as weapons they cut', () => {
  assert.equal(fullKit('rifleman', archetypeKit('knight')).primary, 'longsword');
  assert.equal(fullKit('rifleman', archetypeKit('samurai')).primary, 'katana');
  assert.equal(PRIMARY.katana.sword, 'katana');
});

test('a knight closes in on a soldier and cuts him: wounds where the plates are not', () => {
  // (seeded: the simulation's stream is seeded from Math.random at load, src/sim/rng.js; the fight
  // played out differently each run, now and then with no cut in its 12 s)
  seed(1);
  const sim = duel('knight', 'soldier');
  const w = sim.world;
  // (the soldiers do not shoot here: an old rifle with no rounds, so the knights get to them)
  for (const m of w.enemies.filter((x) => x.unit === 'Bravo')) {
    m.kit = { ...m.kit, primary: 'none' };
    m.noKnife = true;
  }
  run(sim, 12);
  const cut = w.enemies.filter((x) => x.unit === 'Bravo').flatMap((x) => x.woundList ?? []).filter((r) => r.kind === 'longsword');
  assert.ok(cut.length >= 1, `cuts: ${cut.length}`);
  assert.ok(cut.every((r) => r.type === 'cut'));
  assert.ok(w.events.some((e) => e.type === 'impact' && e.kind === 'slash'), 'the sound of it');
});

test('samurai against samurai: some cuts parried (a clash of steel)', () => {
  let parries = 0;
  let cuts = 0;
  for (let k = 0; k < 3 && parries === 0; k++) {
    const sim = duel('samurai', 'samurai');
    run(sim, 14);
    parries += sim.world.events.filter((e) => e.type === 'parry').length;
    cuts += sim.world.enemies.flatMap((x) => x.woundList ?? []).filter((r) => r.kind === 'katana').length;
  }
  assert.ok(parries > 0, `parries ${parries}, cuts ${cuts}`);
});

test('the figure holds its sword: a longsword straight and long, a katana curved, none for a soldier', () => {
  const handR = new THREE.Object3D();
  const f = Object.assign(Object.create(OperatorFigure.prototype), { bones: { handR }, A: { knifeHand: { p: new THREE.Vector3(), q: new THREE.Quaternion() } } });
  f.setSword('longsword');
  assert.equal(f.sword.parent, handR);
  const box = new THREE.Box3().setFromObject(f.sword);
  assert.ok(box.max.y - box.min.y > 1, 'over a metre');
  f.setSword('katana');
  assert.equal(handR.children.length, 1, 'one sword at a time');
  assert.equal(f.sword.userData.kind, 'katana');
  f.setSword(null);
  assert.equal(handR.children.length, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wiredAt, wireAcross, wireTopping } from '../src/sim/wire.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('wire along a wall top: where it runs, and a way across it', () => {
  const w = { wires: [{ a: [0, 2, 5], b: [10, 2, 5], kind: 'barbed', height: 0.45 }] };
  assert.ok(wiredAt(w, 5, 5.2));
  assert.equal(wiredAt(w, 5, 7), null);
  assert.ok(wireAcross(w, [5, 0, 3], [5, 0, 7]), 'over it');
  assert.equal(wireAcross(w, [12, 0, 3], [12, 0, 7]), null, 'round its end');
  assert.deepEqual(wireTopping('none', 4, 2), []);
  assert.equal(wireTopping('razor wire', 4, 2)[0].kind, 'razor');
});

// a low wall across the way (x 15, along z), a squad on one side, its threat on the other
function crossings(topping) {
  const sim = createSimulation({
    world: { size: [30, 6, 16], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'wall', params: { length: 16, height: 1.0, thickness: 0.3, material: 'concrete', topping }, x: 15, z: 8, y: 'auto', rotation: 90 },
      { type: 'squad', params: { unit: 'Alpha', size: 2, threatX: 12, threatZ: 0 }, x: 9, z: 8 },
    ],
  });
  for (let k = 0; k < 3; k++) sim.step(sim.dt);
  const S = sim.squads?.[0];
  assert.ok(S, 'its squad AI');
  S.rebuildNav();
  if (!S.links) S.buildParkour();
  let n = 0;
  for (const [k, L] of S.links ?? []) {
    const a = S.cellPos(k);
    for (const l of L) {
      const b = S.cellPos(l.to);
      if ((a[0] - 15) * (b[0] - 15) < 0 || Math.abs(a[0] - 15) < 0.4 || Math.abs(b[0] - 15) < 0.4) n++;
    }
  }
  return { n, wires: sim.world.wires?.length ?? 0 };
}

test('the agents vault a plain low wall; the same wall with barbed wire on it they do not', () => {
  const plain = crossings('none');
  const wired = crossings('barbed wire');
  assert.equal(plain.wires, 0);
  assert.equal(wired.wires, 1);
  assert.ok(plain.n > 0, `moves over the plain wall (${plain.n})`);
  assert.equal(wired.n, 0, 'none over the wire');
});

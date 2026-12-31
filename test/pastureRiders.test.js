import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { seatsOf, onAnimal } from '../src/sim/mounts.js';
import { rideSeats, RIDE } from '../src/sim/animalRide.js';

// FEAT-297: in Edit world the sim is made and not stepped: the knights and the king's party must sit
// on their mounts from the start (not stand inside them where the cavalry object spawned them).

test('the pasture\'s riders sit at their saddles and howdah places before any step', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('pasture'))), noFire: true });
  const riders = sim.world.enemies.filter((e) => e.rides != null);
  assert.ok(riders.length >= 5, `riders ${riders.length}`);
  for (const e of riders) {
    const a = e.mount;
    assert.ok(a, `${e.name} on his mount`);
    const q = onAnimal(a, seatsOf(a)[Math.min(e.seat ?? 0, seatsOf(a).length - 1)]);
    // (FEAT-480: the travellers' elephant's howdah, the kit's: each on his seat, his feet the rules' drop under it)
    const drop = a.species === 'horse' ? 0.45 : rideSeats(a) ? RIDE.sit.drop : 0;
    assert.ok(Math.hypot(e.p[0] - q[0], e.p[2] - q[2]) < 0.01, `${e.name} over his seat`);
    assert.ok(Math.abs(e.p[1] - (q[1] - drop)) < 0.01, `${e.name} at its height`);
    assert.ok(e.p[1] > a.p[1] + 1, `${e.name} above his mount's feet`);
    assert.equal(e.state, 'mounted');
  }
  // and where the first step puts them: the same
  const before = riders.map((e) => e.p.slice());
  sim.step(0.02);
  riders.forEach((e, k) => assert.ok(Math.hypot(e.p[0] - before[k][0], e.p[1] - before[k][1], e.p[2] - before[k][2]) < 0.1, `${e.name} kept his seat`));
});

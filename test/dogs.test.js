import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { gaitOf, smellRange, commandDog, GAITS } from '../src/sim/dogs.js';

test('its gaits by speed', () => {
  assert.equal(gaitOf(0), 'stand');
  assert.equal(gaitOf(GAITS.walk), 'walk');
  assert.equal(gaitOf(GAITS.trot), 'trot');
  assert.equal(gaitOf(GAITS.gallop), 'gallop');
});

test('smell: downwind of a man it has him from far off; upwind only close', () => {
  const d = { p: [0, 0, 0], skills: { tracking: 1 } };
  const man = { p: [-30, 0, 0] };
  const down = smellRange(d, man, [4, 0]); // (the wind from him to the dog: +x)
  const up = smellRange(d, man, [-4, 0]);
  assert.ok(down > 40 && up < 10, `downwind ${down.toFixed(0)} m, upwind ${up.toFixed(0)} m`);
  assert.ok(smellRange({ ...d, skills: { tracking: 0.2 } }, man, [4, 0]) < down);
});

// a field with a wall at x 40 (z 20..30): a man walks out along z 10 and goes to ground behind it
function field(objects = []) {
  const sim = createSimulation({
    world: { size: [60, 6, 34], h: 0.5, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'wall', params: { length: 10, height: 2.5, thickness: 0.5, material: 'concrete' }, x: 40, z: 25, y: 'auto', rotation: 90 }, ...objects],
  });
  return sim;
}
const floorY = (sim) => sim.ai.floorAt(5, 5, 4) ?? 0.5;

test('tracking: it follows a man out of sight along his scent to where he hides, and indicates', () => {
  const sim = field([{ type: 'dog', params: { start: 'heel', side: 'red', hunting: 0 }, x: 5, z: 10 }]);
  const w = sim.world;
  const d = w.dogs[0];
  const y = floorY(sim);
  // the man walks from where the dog is, out along z 10, round behind the wall (x 42, z 25), and lies there
  const path = [[5, 10], [30, 10], [44, 14], [42, 25]];
  const P = { p: [5, y, 10], isPlayer: true };
  for (let k = 0; k + 1 < path.length; k++) {
    const [a, b] = [path[k], path[k + 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s < L; s += 1.4 * sim.dt) {
      P.p = [a[0] + ((b[0] - a[0]) * s) / L, y, a[1] + ((b[1] - a[1]) * s) / L];
      sim.ai.player = P;
      sim.step(sim.dt);
    }
  }
  // then the dog is set on his track from where he was
  commandDog(d, 'track', [5, y, 10]);
  let found = null;
  while (w.time < 120 && !found) {
    sim.ai.player = P;
    sim.step(sim.dt);
    found = w.events.find((e) => e.type === 'dogFound');
  }
  assert.ok(found, 'found him');
  assert.ok(Math.hypot(d.p[0] - 42, d.p[2] - 25) < 4, `at him (${d.p.map((v) => v.toFixed(1))})`);
  assert.ok(w.events.some(() => true) && w.noises.some((n) => n.kind === 'bark'), 'barking at him');
});

test('hunting: it runs a man down, bites and holds him; called out, it comes back to heel', () => {
  const sim = field([{ type: 'dog', params: { start: 'heel', side: 'red', hunting: 1 }, x: 5, z: 10 }]);
  const w = sim.world;
  const d = w.dogs[0];
  const y = floorY(sim);
  const handler = { p: [5, y, 8], home: [5, y, 8], health: 100, yaw: 0, state: 'patrol', unit: 'K9', guardCtl: true };
  const man = { p: [25, y, 12], home: [25, y, 12], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true };
  w.enemies.push(handler, man);
  d.handler = handler;
  commandDog(d, 'hunt', man);
  let maxSpeed = 0;
  for (let t = 0; t < 8; t += sim.dt) {
    sim.step(sim.dt);
    maxSpeed = Math.max(maxSpeed, d.speed);
  }
  assert.ok(maxSpeed > 7, `at a gallop (${maxSpeed.toFixed(1)} m/s)`);
  assert.ok(man.health < 90, `bitten (${man.health.toFixed(0)})`);
  assert.ok(man.stunnedUntil > w.time - 1 && d.biting === man, 'held');
  commandDog(d, 'out');
  for (let t = 0; t < 10; t += sim.dt) sim.step(sim.dt);
  assert.ok(Math.hypot(d.p[0] - handler.p[0], d.p[2] - handler.p[2]) < 2, 'back at heel');
});

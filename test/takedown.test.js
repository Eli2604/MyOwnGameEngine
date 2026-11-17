import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTakedown, behind } from '../src/ai/takedown.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};

test('takedown: only from behind, within reach, on one who has not noticed him, if he has learnt it and has his knife', () => {
  // h faces +z (yaw 0); m behind him (at -z) is behind, in front is not
  const h = { p: [0, 0, 0], yaw: 0 };
  const back = { p: [0, 0, -1], yaw: 0 };
  const front = { p: [0, 0, 1], yaw: Math.PI };
  assert.ok(behind(back, h));
  assert.ok(!behind(front, h));
  assert.ok(canTakedown(back, h), 'a soldier with no tree: he can');
  assert.ok(!canTakedown(front, h), 'not from in front');
  assert.ok(!canTakedown({ ...back, p: [0, 0, -2] }, h), 'not from 2 m');
  assert.ok(!canTakedown({ ...back, noKnife: true }, h), 'not without his knife');
  assert.ok(!canTakedown({ ...back, skills: ['knife', 'firearms'] }, h), 'not without having learnt it');
  const wary = { ...h, aware: new Map() };
  wary.aware.set(back, { a: 0.9 });
  assert.ok(!canTakedown(back, wary), 'not one who has noticed him');
});

test('the AI takes a man down from behind: dead, a cut throat, hardly a sound', () => {
  const sim = createSimulation({
    world: { size: [14, 3, 8], h: 0.2, ground: 'soil' },
    objects: [
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 2, threatX: 0, threatZ: 6 }, x: 5, z: 2 },
      { type: 'squad', params: { unit: 'Bravo', side: 'red', size: 2, threatX: 0, threatZ: 6, fov: 120 }, x: 9, z: 2 },
    ],
    noFire: true,
  });
  sim.step(sim.dt);
  const [a] = sim.world.enemies.filter((m) => m.unit === 'Alpha');
  const [b] = sim.world.enemies.filter((m) => m.unit === 'Bravo');
  // b faces +z (away), a right behind him
  b.p = [9, b.p[1], 4];
  b.yaw = 0;
  b.aimAt = null;
  b.lookAt = [9, b.p[1], 10];
  a.p = [9, a.p[1], 3.1];
  b.aware = new Map();
  const S = sim.squads.find((s) => s.unit === 'Alpha');
  S.host.takedown(a, b);
  assert.ok(b.dead, 'down for good');
  assert.ok(b.woundList?.some((r) => r.type === 'stab' && r.vessels.some((v) => /carotid/.test(v))), 'his throat cut (the carotids)');
  const n = sim.world.noises.find((x) => x.kind === 'takedown');
  assert.ok(n && n.dB <= 30, 'hardly a sound');
  assert.ok(sim.world.events.some((e) => e.type === 'takedown'));
});

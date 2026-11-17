import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castSpell, stepMagic, whyNotSpell, blinkSpot, SPELLS, FOCUS_MAX, BLINK_R } from '../src/ai/magic.js';
import { grab, release, stepTelekinesis, holdPoint, MAX_KG, tkLevel } from '../src/ai/telekinesis.js';
import { airStirAt } from '../src/sim/stirrers.js';
import { PhysicsWorld, Box, VoxelGridCollider } from '../src/physics/index.js';

const mage = (skills) => ({ p: [0, 0, 0], yaw: Math.PI / 2, ...(skills ? { skills } : {}) }); // (facing +x)
/** A world with a wall at x ≥ 6 (solid), what was set alight. */
const host = () => {
  const lit = [];
  const w = { time: 0, events: [], projectiles: [] };
  return { world: w, solid: (x) => x >= 6, ignite: (p, r) => lit.push({ p, r }), lit, casters: () => [] };
};

test('a spell needs its skill, the focus for it, and its cooldown past; both arms hurt: none', () => {
  const m = mage(['gust']);
  assert.equal(whyNotSpell(m, 'fireBolt'), 'not learnt');
  assert.equal(whyNotSpell(m, 'gust'), '');
  m.focus = 5;
  assert.equal(whyNotSpell(m, 'gust'), 'not enough focus');
  m.focus = FOCUS_MAX;
  const H = host();
  assert.ok(castSpell(H, m, 'gust').ok);
  assert.equal(m.focus, FOCUS_MAX - SPELLS.gust.cost);
  assert.equal(whyNotSpell(m, 'gust', 0.5), 'not ready');
  assert.equal(whyNotSpell(m, 'gust', 9), '');
  m.wounds = { armL: 1, armR: 1 };
  assert.equal(whyNotSpell(m, 'gust', 9), 'cannot raise his hands');
});

test('a fire bolt flies where he aims and lights the wall it strikes (nothing short of it)', () => {
  const H = host();
  const m = mage();
  assert.ok(castSpell(H, m, 'fireBolt', { dir: [1, 0, 0] }).ok);
  for (let i = 0; i < 60 && H.world.bolts.length; i++) {
    H.world.time += 1 / 60;
    stepMagic(H, 1 / 60);
  }
  assert.equal(H.lit.length, 1);
  assert.ok(Math.abs(H.lit[0].p[0] - 6) < 0.2, `at the wall: x ${H.lit[0].p[0].toFixed(2)}`);
  assert.ok(H.world.events.some((e) => e.type === 'boltStrike' && e.hit));
});

test('a gust: a blast of air from his hands for a moment, then gone', () => {
  const H = host();
  const m = mage();
  castSpell(H, m, 'gust', { dir: [1, 0, 0] });
  const a = airStirAt(H.world, [3, 1.2, 0]);
  assert.ok(a[0] > 4, `the air at 3 m: ${a[0].toFixed(1)} m/s`);
  assert.ok(Math.abs(airStirAt(H.world, [3, 1.2, 3])[0]) < 0.5, 'not off to the side');
  H.world.time = SPELLS.gust.duration + 0.1;
  stepMagic(H, 0.1);
  assert.equal(H.world.stirrers.length, 0, 'spent');
});

test('a ward: a wall of mist across where he points; blink: as far as is free, not through the wall', () => {
  const H = host();
  const m = mage();
  castSpell(H, m, 'ward', { dir: [1, 0, 0] });
  const smoke = H.world.projectiles.filter((g) => g.type === 'smoke');
  assert.equal(smoke.length, 5);
  const zs = smoke.map((g) => g.p[2]);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 4 && smoke.every((g) => Math.abs(g.p[0] - 4) < 0.1), 'across, 4 m out');
  const to = blinkSpot(H, m, [20, 0, 0]);
  assert.ok(to && to[0] < 6 && to[0] > 5, `up to the wall: ${to?.[0]}`);
  const b = mage();
  assert.ok(castSpell(H, b, 'blink', { at: [4, 0, 0] }).ok);
  assert.ok(Math.abs(b.p[0] - 4) < 0.3);
  assert.ok(BLINK_R > 5);
});

test('telekinesis: a crate lifted and held in front of him; one too heavy stays; let go with a throw it flies along his aim; out of focus it drops', () => {
  const W = new PhysicsWorld({ collider: new VoxelGridCollider({ h: 0.1, nx: 120, ny: 40, nz: 120, solid: (x, y) => y === 0, material: () => 0 }) });
  const crate = W.createBody({ shape: new Box(0.2, 0.2, 0.2), position: [6, 0.3, 6], density: 400 }); // (~26 kg)
  const block = W.createBody({ shape: new Box(0.5, 0.5, 0.5), position: [4, 0.62, 6], density: 2400 }); // (2.4 t)
  const m = { p: [3, 0.1, 6], yaw: Math.PI / 2, pitch: 0, skills: ['gust', 'telekinesis'] };
  assert.equal(tkLevel(m), 'regular');
  assert.match(grab(m, block).why, /too heavy/);
  assert.ok(grab(m, crate).ok);
  for (let i = 0; i < 180; i++) {
    stepTelekinesis(m, 1 / 60);
    W.step(1 / 60);
  }
  const h = holdPoint(m);
  assert.ok(Math.hypot(crate.pos[0] - h[0], crate.pos[1] - h[1], crate.pos[2] - h[2]) < 0.3, `held: ${crate.pos.map((v) => v.toFixed(2))} vs ${h.map((v) => v.toFixed(2))}`);
  assert.ok(m.focus < FOCUS_MAX, 'it costs him');
  release(m, { throw: 12 });
  W.step(1 / 60);
  assert.ok(crate.vel[0] > 8, `thrown along his aim: ${crate.vel[0].toFixed(1)} m/s`);
  // held until his focus is gone: then it drops
  assert.ok(grab(m, crate).ok);
  m.focus = 0.01;
  stepTelekinesis(m, 1 / 60);
  assert.equal(m.tk, null);
  assert.ok(MAX_KG.elite > MAX_KG.novice * 10);
});

test('in the simulation: a fire bolt at a wooden wall sets it alight', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [12, 4, 6], h: 0.1, ground: 'stone' },
    objects: [{ type: 'wall', params: { length: 4, height: 2.5, thickness: 0.2, material: 'wood' }, x: 8, z: 3, rotation: 90 }],
    noFire: true,
  });
  const w = sim.world;
  const me = { p: [2, 0.1, 3], focus: 100 };
  const r = sim.castSpell(me, 'fireBolt', { dir: [1, 0, 0] });
  assert.ok(r.ok, r.why);
  for (let i = 0; i < 40; i++) sim.step(sim.dt);
  const strike = w.events.find((e) => e.type === 'boltStrike');
  assert.ok(strike?.hit, 'it struck the wall');
  assert.ok(strike.lit > 3, `it set ${strike.lit} of its voxels alight`);
  assert.ok(Math.abs(strike.pos[0] - 7.9) < 0.4, `at the wall: ${strike.pos[0].toFixed(2)}`);
});

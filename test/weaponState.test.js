import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { GUN, reloadPlan, newGun, fireRound, beginReload, stepGun, pickUpMag, roundsOf, whyNotFire, phasesCrossed } from '../src/ai/weaponState.js';
import { ejectCase, dropMag, stepBrass, pickUpMag as pickMagOffGround, brassCount, brassOf, portOf } from '../src/sim/brass.js';
import { kit, manage, TIMES } from '../src/ai/soldier.js';
import { EXPERIENCE } from '../src/ai/experience.js';

/** A concrete floor, 4 × 4 m. */
function floor(mat = MAT.concrete) {
  const w = new World({ size: [4, 2, 4], h: 0.1, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), mat, { anchored: true });
  w.rebuildLists();
  w.events = [];
  w.time = 0;
  return w;
}
const run = (w, s, dt = 1 / 60) => {
  for (let t = 0; t < s; t += dt) {
    w.time += dt;
    stepBrass(w, dt);
  }
};

test('rounds come out of the magazine one by one; each spent case is a thing that falls, bounces, ticks and settles on the floor', () => {
  const g = newGun('rifle', { mags: 3 });
  assert.equal(g.mag, 30);
  const w = floor();
  const muzzle = [1, 1.4, 2.6], dir = [0, 0, -1];
  for (let i = 0; i < 5; i++) {
    const r = fireRound(g);
    assert.ok(r.ok && r.case === 'c556');
    const P = portOf(muzzle, dir);
    ejectCase(w, P.port, P.right, r.case, { back: P.back, rand: () => 0.5 });
  }
  assert.equal(g.mag, 25, 'five rounds fewer');
  assert.equal(brassCount(w).cases, 5);
  assert.ok(brassOf(w).awake === 5, 'they are moving');
  run(w, 3);
  const C = brassOf(w).items;
  assert.equal(brassOf(w).awake, 0, 'all settled');
  for (const c of C) {
    assert.ok(c.rest && Math.abs(c.p[1] - (0.1 + 0.0048)) < 0.01, `on the floor (y ${c.p[1].toFixed(3)})`);
    assert.ok(c.p[0] > 1.5 && c.p[0] < 4, `out to the right of the gun (x ${c.p[0].toFixed(2)})`);
  }
  assert.ok(w.events.some((e) => e.type === 'brassTick' && e.hard), 'heard landing on the concrete');
  // settled, nothing more to do: stepBrass returns at once
  const ver = brassOf(w).ver;
  assert.equal(stepBrass(w, 1 / 60), 0);
  assert.equal(brassOf(w).ver, ver, 'no redraw while all lie still');
  // bounded: the oldest go first
  brassOf(w).cap = 8;
  for (let i = 0; i < 6; i++) ejectCase(w, [1, 1, 1], [1, 0, 0], 'c762');
  assert.equal(brassCount(w).cases, 8);
  assert.equal(brassOf(w).items.filter((c) => c.type === 'c556').length, 2, 'the oldest cases went');
});

test('a reload blocks firing for its time (the weapon and his experience) and drops the empty magazine', () => {
  const g = newGun('rifle', { mags: 2 });
  while (g.mag) fireRound(g);
  assert.equal(whyNotFire(g), 'empty');
  const plan = beginReload(g, 10);
  assert.ok(plan && plan.phases.map((p) => p.name).join() === 'release,draw,insert,bolt', 'an empty gun: the bolt worked at the end');
  assert.ok(Math.abs(plan.total - TIMES.reload) < 1e-9, `a regular's empty reload ${plan.total} s`);
  const ev = [];
  for (let t = 10; t < 10 + plan.total - 0.05; t += 0.05) {
    ev.push(...stepGun(g, t));
    assert.equal(fireRound(g).ok, false, `no shot while reloading (t ${(t - 10).toFixed(2)})`);
  }
  ev.push(...stepGun(g, 10 + plan.total + 0.01));
  const types = ev.map((e) => e.type);
  assert.deepEqual(types, ['magOut', 'draw', 'magIn', 'bolt', 'done']);
  assert.equal(ev[0].kept, false, 'the empty one is not kept: it drops');
  assert.equal(g.mag, 30);
  assert.equal(g.spares.length, 1);
  assert.ok(fireRound(g).ok);
  // an elite is quicker, a recruit slower; a suppressor and a launcher (heavier, longer) a little slower
  const E = reloadPlan('rifle', { skillK: EXPERIENCE.elite.reload }).total, R = reloadPlan('rifle', { skillK: EXPERIENCE.recruit.reload }).total;
  assert.ok(E < plan.total && R > plan.total);
  assert.ok(reloadPlan('rifle', { attach: { muzzle: 'suppressor', under: 'gl', glRounds: 6 } }).total > plan.total);
  // the magazine drops as a thing and lies; with rounds left it can be picked up
  const w = floor();
  dropMag(w, [2, 1, 2], [0.3, -0.5, 0], 'rifle', 0);
  dropMag(w, [2.5, 1, 2], [0, -0.5, 0.2], 'rifle', 12);
  run(w, 2);
  assert.equal(brassOf(w).awake, 0);
  assert.ok(brassOf(w).items.every((m) => m.rest && m.p[1] < 0.2));
  assert.ok(w.events.some((e) => e.type === 'brassTick' && e.kind === 'mag'), 'the magazine knocks on the floor');
  const got = pickMagOffGround(w, [2.4, 0.1, 2]);
  assert.deepEqual(got, { gun: 'rifle', rounds: 12 }, 'the one with rounds in it');
  assert.equal(pickMagOffGround(w, [2, 0.1, 2]), null, 'the empty one is not worth picking up');
  assert.ok(pickUpMag(g, got.rounds) && g.spares.includes(12));
});

test('a tactical reload keeps the part-used magazine: back in the pouch, still part-used', () => {
  const g = newGun('rifle', { mags: 2 });
  for (let i = 0; i < 18; i++) fireRound(g);
  assert.equal(g.mag, 12);
  const plan = beginReload(g, 0, { tactical: true });
  assert.ok(plan.tactical && !plan.phases.some((p) => p.name === 'bolt'), 'a round still in the chamber: no bolt to work');
  const ev = stepGun(g, plan.total + 0.01);
  assert.deepEqual(ev.find((e) => e.type === 'magOut'), { type: 'magOut', rounds: 12, kept: true });
  assert.equal(g.mag, 30);
  assert.deepEqual(g.spares.slice().sort((a, b) => a - b), [12, 30], 'the part-used one is in the pouch');
  assert.equal(roundsOf(g), 72);
  // the next reload takes the fullest first
  for (let i = 0; i < 30; i++) fireRound(g);
  const p2 = beginReload(g, 5);
  stepGun(g, 5 + p2.total + 0.01);
  assert.equal(g.mag, 30);
  assert.deepEqual(g.spares, [12]);
  // a pump shotgun is loaded shell by shell
  const s = newGun('shotgun', { mags: 2 });
  for (let i = 0; i < 3; i++) fireRound(s);
  const sp = beginReload(s, 0);
  assert.equal(sp.shells, 3);
  const se = stepGun(s, sp.total + 0.01);
  assert.equal(se.filter((e) => e.type === 'shell').length, 3);
  assert.equal(s.mag, 7);
});

test('the AI soldier reloads by the same plan: blocked for its time, the empty magazine dropped through the host', () => {
  const drops = [];
  const said = [];
  const sq = { time: 0, unit: 'Alpha', setAnim: () => {}, say: (m, t) => said.push(t), name: () => 'rifleman one', host: { magDrop: (m, gun, rounds) => drops.push({ gun, rounds, t: sq.time }) }, face: () => {}, busy: () => false };
  const m = { p: [0, 0, 0], yaw: 0, skill: 'regular', squad: 'R1' };
  kit(m);
  m.mag = 0;
  const dt = 0.05;
  assert.equal(manage(sq, m, dt, []), true, 'the reload starts');
  const plan = m.reloadPlan.plan;
  let blocked = 0;
  for (sq.time = dt; sq.time < plan.total + 0.2; sq.time += dt) if (manage(sq, m, dt, [])) blocked += dt;
  assert.ok(Math.abs(blocked - plan.total) < 0.11, `his hands taken for the reload (${blocked.toFixed(2)} of ${plan.total.toFixed(2)} s)`);
  assert.equal(drops.length, 1, 'one magazine dropped');
  assert.ok(drops[0].t <= plan.phases[1].at + dt, 'dropped at the release, before the new one is drawn');
  assert.equal(m.mag, 30);
  // the phases crossed are each reported once
  assert.deepEqual(phasesCrossed(plan, -1e-9, 0).map((p) => p.name), ['release']);
  assert.ok(Math.abs(GUN.mg.full - TIMES.reload * 1.6) < 1e-9);
});

test('spent cases and a dropped magazine rest on the voxel column\'s top, even with a long sim step: the ground, a deeper ground, a roof', () => {
  // (the browser check: cases lay at y ≈ 0.005, under the drawn ground: a long step took them through the one row of soil)
  for (const dt of [1 / 60, 0.1, 0.25]) {
    const w = floor(MAT.soil);
    ejectCase(w, [1, 1.6, 2], [1, 0, 0], 'c556', { rand: () => 0.5 });
    dropMag(w, [1.5, 1.2, 2], [0.4, -0.6, 0], 'rifle', 0, { rand: () => 0.5 });
    run(w, 4, dt);
    const [c, m] = brassOf(w).items;
    assert.ok(c.rest && Math.abs(c.p[1] - (0.1 + 0.0048)) < 0.005, `the case on the soil's top at dt ${dt} (y ${c.p[1].toFixed(3)})`);
    assert.ok(m.rest && Math.abs(m.p[1] - (0.1 + 0.015)) < 0.005, `the magazine on its side on the soil at dt ${dt} (y ${m.p[1].toFixed(3)})`);
  }
  // an open bottom row: the ground layer's top all the same (walk.js floorAt's)
  const open = new World({ size: [4, 2, 4], h: 0.1, ambient: 15 });
  open.events = [];
  open.time = 0;
  ejectCase(open, [1, 1.6, 2], [1, 0, 0], 'c556', { rand: () => 0.5 });
  run(open, 4, 0.2);
  assert.ok(Math.abs(open.brass.items[0].p[1] - 0.1048) < 0.005, `on the ground layer (y ${open.brass.items[0].p[1].toFixed(3)})`);
  // a roof slab one row thick at 1 m: the case lies on it, not under it
  const roof = floor();
  for (let z = 0; z < roof.nz; z++) for (let x = 0; x < roof.nx; x++) roof.setVoxel(roof.idx(x, 10, z), MAT.concrete, { anchored: true });
  roof.rebuildLists();
  ejectCase(roof, [1, 1.9, 2], [1, 0, 0], 'c762', { rand: () => 0.5 });
  run(roof, 4, 0.25);
  assert.ok(Math.abs(roof.brass.items[0].p[1] - (1.1 + 0.006)) < 0.006, `on the roof (y ${roof.brass.items[0].p[1].toFixed(3)})`);
});

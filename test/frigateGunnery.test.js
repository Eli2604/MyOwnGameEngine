import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { Crew } from '../src/ai/crews/crew.js';
import { damageOf } from '../src/vehicles/core/shipDamage.js';
import { wadFire, startFire, stepShipFire, SHIPFIRE } from '../src/vehicles/water/shipFire.js';
import { aimFor, rollRight, springTo, BATTLE, captainOrder } from '../src/ai/commanders/battle.js';
import { rot } from '../src/sim/buoyancy.js';
import { DECK_Y } from '../src/vehicles/water/frigateLayout.js';

/** A frigate on her own at sea (her crew, no world), and a sim of nothing but the time and its events. */
function alone(o = {}) {
  const s = new Frigate({ sails: 'furled' });
  const F = { ship: s, level: 0, mode: 'underWay', crew: o.crew === false ? null : new Crew(s, { size: 20, seed: 4 }), pr: { params: { seed: 2 } } };
  const sim = { world: { time: 0, events: [], frigates: [F] } };
  return { s, F, sim };
}
const step = (sim, F, dt = 0.1) => {
  sim.world.time += dt;
  F.crew?.step(dt);
  stepShipFire(sim, F, dt);
};

test('a gun’s wad starts a fire now and then: at sea a fire of hers, fought by a party of her men and put out', () => {
  const { s, F, sim } = alone();
  const e = { p: s.toWorld([0, 2.4, 5.6]), dir: [0, 0, 1], gun: 'gun.port.5' };
  // (not every shot: a small chance)
  let n = 0;
  for (let k = 0; k < 400; k++) if (wadFire(sim, F, e)) n++;
  assert.ok(n > 0 && n < 12, `${n} fires in 400 shots`);
  F.fires = [];
  const f = wadFire(sim, F, e, { chance: 1 });
  assert.ok(f && F.fires.length === 1, 'a fire aboard');
  assert.ok(Math.abs(f.q[2]) < 5 && f.q[1] > DECK_Y.gun, 'on her deck by the gun');
  let biggest = 0;
  for (let k = 0; k < 600 && F.fires.length; k++) {
    step(sim, F);
    biggest = Math.max(biggest, F.fires[0]?.size ?? 0);
  }
  assert.ok(biggest > SHIPFIRE.start, 'it grew before they had water on it');
  assert.equal(F.fires.length, 0, 'put out');
  assert.ok(sim.world.events.some((q) => /put out/.test(q.name)));
  assert.ok(F.crew.men.every((m) => !m.fire && m.task?.kind !== 'fire'), 'the party back to their work');
  assert.ok(damageOf(F).hull < 1, 'it burnt her a little');
});

test('a fire nobody fights grows into her rigging and, at her magazine, blows her up', () => {
  const { F, sim } = alone({ crew: false });
  startFire(sim, F, [-3, DECK_Y.gun + 0.2, 0], 'test');
  let rig = false;
  for (let k = 0; k < 3000 && !F.exploded; k++) {
    step(sim, F);
    rig ||= F.fires[0]?.inRig;
  }
  assert.ok(rig, 'in her rigging');
  assert.ok(F.exploded, 'blown up');
  assert.ok(damageOf(F).sunk);
  assert.ok(sim.world.events.some((q) => q.type === 'explosion'));
});

test('in a gale with every hand at work, a wad fire does not blow her up in seconds: men are called off to it', () => {
  const { s, F, sim } = alone();
  // (a full gale over her deck; every man of hers in a task)
  s.trueWind = () => [0, 0, -23];
  const busy = { kind: 'trim', done: false, men: [] };
  for (const m of F.crew.men) m.task = busy;
  startFire(sim, F, [-3, DECK_Y.upper + 0.2, 3], 'test');
  let biggest = 0, called = 0;
  for (let k = 0; k < 300 && F.fires.length; k++) {
    sim.world.time += 0.1;
    stepShipFire(sim, F, 0.1);
    biggest = Math.max(biggest, F.fires[0]?.size ?? 0);
    called = Math.max(called, F.crew.men.filter((m) => m.fire).length);
  }
  assert.ok(!F.exploded, 'not blown up within 30 s');
  assert.ok(biggest < SHIPFIRE.magazine, `still a deck fire (${biggest.toFixed(2)} m)`);
  assert.ok(called > 0, 'a party called off their work to fight it');
});

test('at her berth the wad’s fire is the fire simulation’s: her voxels catch', () => {
  const { s, F, sim } = alone();
  F.mode = 'berth';
  const lit = [];
  sim.ignite = (p, r) => (lit.push([p, r]), 7);
  sim.world.mat = new Uint8Array(1);
  const r = startFire(sim, F, [2, DECK_Y.upper + 0.2, 3]);
  assert.equal(lit.length, 1, 'sim.ignite');
  assert.ok(r.voxels === 7 && !F.fires?.length);
  void s;
});

test('close aboard, a burning wad may lodge in his side', () => {
  const { s, F, sim } = alone();
  const G = alone();
  G.F.ship.body.Z = -30;
  sim.world.frigates.push(G.F);
  const e = { p: s.toWorld([0, 2.4, -5.6]), dir: [0, 0, -1], gun: 'gun.starboard.5' };
  const f = wadFire(sim, F, e, { chance: 0, closeChance: 1 });
  assert.ok(f && G.F.fires?.length === 1, 'his side alight');
});

test('what she aims at: his hull, or his rig (he runs; a pirate or a Frenchman; ordered to dismast him)', () => {
  const F = { nation: 'britain' }, G = { nation: 'spain', battle: { state: 'engaged' } };
  assert.equal(aimFor(F, G, {}), 'hull');
  assert.equal(aimFor(F, { ...G, battle: { state: 'flight' } }, {}), 'rig');
  assert.equal(aimFor({ nation: 'france' }, G, {}), 'rig');
  assert.equal(aimFor({ nation: 'pirates' }, G, {}), 'rig');
  assert.equal(aimFor(F, G, { forced: 'dismast' }), 'rig');
  assert.ok(typeof captainOrder === 'function');
});

test('waiting for the roll: fired as her engaged side comes down through level (his hull) or rises (his rig); in a smooth sea, at once', () => {
  const { s } = alone({ crew: false });
  const F = { ship: s };
  const B = {};
  const at = (roll, t) => {
    s.body.R = rot(0, roll, 0);
    s.t = t;
  };
  // (which way her port side goes with her roll)
  const up = (roll) => (at(roll, 0), Math.asin(s.body.R[5]));
  const sg = up(0.1) > 0 ? 1 : -1;
  // her port side going down through level
  at(0.05 * sg, 0);
  rollRight(F, 1, 'hull', B);
  at(0.005 * sg, 0.5);
  let r = rollRight(F, 1, 'hull', B);
  assert.ok(r.rate < 0 && r.ok, `down through level: fire at his hull (${r.up.toFixed(3)}, ${r.rate.toFixed(3)})`);
  r = rollRight(F, 1, 'rig', { _roll: { up: 0.05, t: 0 } });
  assert.ok(!r.ok, 'not at his rig going down');
  // rising
  at(-0.03 * sg, 1);
  rollRight(F, 1, 'rig', B);
  at(0.02 * sg, 1.5);
  r = rollRight(F, 1, 'rig', B);
  assert.ok(r.rate > 0 && r.ok, 'rising: at his rig');
  // at the top of the roll: neither
  at(0.09 * sg, 2);
  rollRight(F, 1, 'hull', B);
  at(0.1 * sg, 2.5);
  assert.ok(!rollRight(F, 1, 'hull', B).ok, 'not at the top of a roll');
  // a smooth sea
  at(0.002, 3);
  rollRight(F, 1, 'hull', B);
  at(0.002, 3.5);
  assert.ok(rollRight(F, 1, 'hull', B).ok);
  assert.ok(BATTLE.rollWait > 0 && BATTLE.rigAim > 5);
});

test('at anchor, a spring on her cable turns her where she lies to bring him onto her broadside', () => {
  const s = new Frigate({ sails: 'furled' });
  const F = { ship: s };
  const want = s.body.yaw + 1.2;
  let e = 1.2;
  for (let k = 0; k < 900; k++) {
    e = springTo(F, want, 0.1);
    s.step(0.1, { wind: { speed: 0, dir: 0 }, t: k * 0.1 });
  }
  assert.ok(Math.abs(e) < 0.12, `come round to within ${(Math.abs(e) * 57.3).toFixed(0)}°`);
  const b = s.body;
  assert.ok(Math.hypot(b.X, b.Z) < 15, `where she lay (${Math.hypot(b.X, b.Z).toFixed(1)} m)`);
});

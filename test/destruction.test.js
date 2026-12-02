import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fireGun, TANK } from '../src/sim/tankDynamics.js';
import { ROUNDS } from '../src/sim/tankGun.js';
import { ROUND_MASS, roundImpulse, pushVehicle, trailRecoil, V_GAS } from '../src/sim/reaction.js';
import { GUNS, freeRecoil, recoilSpec, riseFor, shotReaction, stepClimb } from '../src/ai/recoil.js';

// Forces, damage and destruction (PLAN3 DC): action and reaction, fragments that hit, walls that
// fall under their own weight, tanks that crush what they drive over.

/** A tank alone on flat ground (h 1), facing +x. */
function tankAlone(extra = [], size = [60, 10, 40]) {
  const sim = createSimulation({
    world: { size, h: 1, ground: 'soil' },
    weather: { windSpeed: 0 },
    objects: [{ type: 'tank', params: { fireAtX: 0, fireAtZ: 200 }, x: 15, z: 20, y: 'auto' }, ...extra],
  });
  sim.step(sim.dt);
  return sim;
}
const run = (sim, s, each) => {
  for (let k = 0; k < Math.round(s / sim.dt); k++) {
    sim.step(sim.dt);
    each?.();
  }
};

test('recoil: a round’s momentum and its gases’ go back into what fired it (rifle, tank, mounted gun, artillery)', () => {
  // the rifle: I = m_b v + m_c v_gas, the gun back at I / M, the shoulder a little less (the arms with it)
  const g = GUNS.rifle;
  const R = shotReaction('rifle');
  assert.ok(Math.abs(R.impulse - (g.bullet * g.v + g.charge * V_GAS)) < 1e-9);
  assert.ok(Math.abs(R.gunV * g.mass - R.impulse) < 1e-9, 'the gun’s momentum back is the round’s');
  assert.ok(R.shoulderV < R.gunV && R.bodyV < R.shoulderV);
  assert.ok(shotReaction('rifle', { bipod: true }).shoulderV < R.shoulderV / 3, 'on a bipod the body takes it');
  // the rise: one rule for the AI and the player (aimed: the weapon's own; the hip more, a bipod less)
  const S = recoilSpec('rifle');
  assert.equal(riseFor(S), S.rise);
  assert.ok(riseFor(S, { hip: true }) > S.rise && riseFor(S, { bipod: true }) < S.rise);
  const m = {};
  stepClimb(m, S, 0, true);
  assert.ok(Math.abs(m.climb - S.rise) < 1e-12 && m.recoilPush > 0 && Math.abs(m.recoilImpulse - freeRecoil('rifle').impulse) < 1e-12);
  // a mounted gun's round into a vehicle's body: Δv = I / M
  const body = { invMass: 1 / 2500, vel: [0, 0, 0], angVel: [0, 0, 0], applyImpulse(J) { for (let a = 0; a < 3; a++) this.vel[a] += J[a] * this.invMass; } };
  const I = roundImpulse({ m: ROUND_MASS.hmg.m, v: 890, charge: ROUND_MASS.hmg.charge });
  pushVehicle({ core: { body } }, [-I, 0, 0], [0, 2, 0]);
  assert.ok(Math.abs(body.vel[0] * 2500 + I) < 1e-9, `the jeep takes the 12.7 mm’s ${I.toFixed(1)} N·s`);
  // an artillery piece: the barrel runs back, its spade holds most of it: it slides centimetres, not metres
  const T = trailRecoil({ mass: 6900, recoilMass: 2600, stroke: 1.3, spadeGrip: 3.5e5, trail: 4.5, trunnionH: 1.4 }, roundImpulse(ROUND_MASS.howitzers));
  assert.ok(T.runBack > 10 && T.runBack < 30, `run back ${T.runBack.toFixed(1)} m/s`);
  assert.ok(T.slide > 0.02 && T.slide < 0.6, `slid ${T.slide.toFixed(2)} m`);
});

test('the tank’s hull: surges back by the round’s momentum, nods back on its torsion bars, rolls from a shot to the side', () => {
  const sim = tankAlone();
  const c = sim.world.cars[0];
  c.td.every = 0;
  run(sim, 1);
  c.td.turret = 0;
  c.td.gunEl = 0;
  c.td.reload = 0;
  const v0 = [c.vx, c.vz];
  const r = fireGun(sim, c, 'he');
  const I = ROUND_MASS.he.m * ROUNDS.he.v0 + ROUND_MASS.he.charge * V_GAS;
  assert.ok(Math.abs(c.td.lastImpulse - I) < 1e-6, `I = ${c.td.lastImpulse.toFixed(0)} N·s`);
  const dv = Math.hypot(c.vx - v0[0], c.vz - v0[1]);
  assert.ok(Math.abs(dv * TANK.mass - I * Math.hypot(r.dir[0], r.dir[2])) < 1, `its momentum back ${(dv * TANK.mass).toFixed(0)} = the round’s ${I.toFixed(0)} N·s`);
  // (back: against the shot)
  assert.ok((c.vx - v0[0]) * r.dir[0] + (c.vz - v0[1]) * r.dir[2] < 0);
  let pmax = 0, rmax = 0;
  run(sim, 1.5, () => {
    pmax = Math.max(pmax, Math.abs(c.pitchS ?? 0));
    rmax = Math.max(rmax, Math.abs(c.rollS ?? 0));
  });
  assert.ok(pmax > 0.006 && pmax < 0.05, `it nods ${(pmax * 57.3).toFixed(2)}°`);
  assert.ok(rmax < 1e-3, 'straight ahead: no roll');
  assert.ok(Math.abs(c.pitchS) < pmax * 0.3, 'and settles');
  // the turret to the side: it rolls
  c.td.turret = Math.PI / 2;
  c.td.reload = 0;
  fireGun(sim, c, 'apfsds');
  rmax = 0;
  run(sim, 1, () => (rmax = Math.max(rmax, Math.abs(c.rollS ?? 0))));
  assert.ok(rmax > 0.01, `a shot to the side rolls it ${(rmax * 57.3).toFixed(2)}°`);
});

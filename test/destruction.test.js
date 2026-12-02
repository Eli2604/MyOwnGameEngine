import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fireGun, TANK } from '../src/sim/tankDynamics.js';
import { ROUNDS } from '../src/sim/tankGun.js';
import { ROUND_MASS, roundImpulse, pushVehicle, trailRecoil, V_GAS } from '../src/sim/reaction.js';
import { GUNS, freeRecoil, recoilSpec, riseFor, shotReaction, stepClimb } from '../src/ai/recoil.js';
import { explode } from '../src/sim/explosions.js';
import { fragmentSpec, blastImpulse, FRAG } from '../src/sim/fragments.js';
import { markDamaged, digOut } from '../src/sim/collapse.js';
import { MAT } from '../src/sim/materials.js';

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

test('fragments: a grenade’s pieces wound by the anatomy, the blast’s momentum knocks men down, walls chipped, cover holds', () => {
  const sim = createSimulation({
    world: { size: [20, 4, 14], h: 0.25, ground: 'soil' },
    noFire: true,
    objects: [
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 7, z: 6 },
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 10.8, z: 6 },
      { type: 'wall', params: { length: 4, height: 2.5, thickness: 0.5, material: 'brick' }, x: 10, z: 9, y: 'auto' },
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 10, z: 11 },
    ],
  });
  sim.step(sim.dt);
  const w = sim.world;
  const [far, near, behind] = w.enemies;
  for (const e of w.enemies) e.stunnedUntil = 1e9;
  far.p = [7, 0.25, 6];
  near.p = [10.7, 0.25, 6];
  behind.p = [10, 0.25, 11];
  // the spec: a grenade's ~700 pieces at ~1500 m/s, slowed over ~40 m
  const F = fragmentSpec(8e5, 'grenade');
  assert.ok(F.N > 400 && F.N < 1200 && F.V0 > 1200 && F.V0 < 1800 && F.L > 25 && F.L < 60, JSON.stringify(F));
  assert.equal(fragmentSpec(1e7, 'meteor'), null, 'a meteor is not cased');
  // the push: knocked down close in, not at 4 m (Δv = i A / m)
  assert.ok((blastImpulse(8e5, 0.8) * 0.7) / 85 >= 1.5);
  assert.ok((blastImpulse(8e5, 4) * 0.7) / 85 < 0.6);
  explode(sim, [10, 0.4, 6], 8e5, { name: 'grenade' });
  run(sim, 1);
  const S = w.fragStats;
  assert.ok(S.tracked > 0 && S.tracked <= FRAG.perBlast, `tracked ${S.tracked}`);
  assert.ok(w.blastFrags.length === 0, 'the tracked ones all landed or stopped');
  // wounds by the anatomy (a segment, the fragment's kind) on the men in the open
  for (const e of [far, near]) assert.ok((e.woundList ?? []).some((r) => r.kind === 'fragment' && r.seg), `wounded: ${(e.woundList ?? []).map((r) => r.seg).join(' ')}`);
  assert.ok(near.dead || near.knockedDown, 'the man beside it knocked down (or killed)');
  assert.ok(!(far.knockedDown > 0), 'not the man 3 m off');
  // behind the wall: no fragment reached him
  assert.ok(!(behind.woundList ?? []).some((r) => r.kind === 'fragment'), 'the wall took them');
  let cracked = 0;
  for (let k = 0; k < w.N; k++) if (w.mat[k] === MAT.brick && w.crack[k] > 0) cracked++;
  assert.ok(S.chips > 0 && cracked > 0, `the wall chipped (${S.chips}, ${cracked} cracked)`);
});

/** A brick wall 5 m long, 3 m high, a breach shot through its foot (1.5 m wide, 1.75 m high), a man in it. */
function breach(rigidBodies = false) {
  const sim = createSimulation({
    world: { size: [16, 5, 10], h: 0.25, ground: 'soil' },
    noFire: true,
    rigidBodies,
    objects: [
      { type: 'wall', params: { length: 5, height: 3, thickness: 0.5, material: 'brick' }, x: 8, z: 5, y: 'auto' },
      { type: 'enemy', params: { count: 1, spread: 0 }, x: 8, z: 5 },
    ],
  });
  const w = sim.world;
  for (let x = 29; x < 35; x++) for (let y = 1; y < 8; y++) for (let z = 0; z < w.nz; z++) if (w.mat[w.idx(x, y, z)] === MAT.brick) w.clearVoxel(w.idx(x, y, z));
  w.rebuildLists();
  const e = w.enemies[0];
  e.p = [8, 0.25, 5];
  e.stunnedUntil = 1e9;
  markDamaged(w, [8, 1, 5], 0.5);
  return { sim, w, e };
}

test('a wall shot through: what hangs over the breach sags and comes down on the man in it (crushed, buried, dug out)', () => {
  for (const rigid of [false, true]) {
    const { sim, w, e } = breach(rigid);
    const above = () => {
      let n = 0;
      for (let x = 31; x < 33; x++) for (let y = 8; y < 12; y++) for (let z = 0; z < w.nz; z++) if (w.mat[w.idx(x, y, z)] === MAT.brick && !(w.flags[w.idx(x, y, z)] & 2)) n++;
      return n;
    };
    assert.ok(above() > 0);
    run(sim, 6);
    const St = w.collapse.stats;
    assert.ok(St.sagged > 0 && St.fell > 0, JSON.stringify(St));
    assert.equal(above(), 0, `${rigid ? 'rigid' : 'voxels'}: nothing hangs over the gap`);
    assert.ok(w.events.some((v) => v.type === 'wallCracks'), 'it cracked first (it sags before it goes)');
    assert.ok(e.crushWounds?.length > 0 && (e.dead || e.health < 60), `${rigid ? 'rigid' : 'voxels'}: crushed (${e.health?.toFixed?.(0)}): ${(e.crushWounds ?? []).map((c) => c.zone + ' ' + c.E.toFixed(0) + ' J').join(', ')}`);
    assert.ok(e.buried, 'buried under the rubble');
    // dug out: the rubble off him, he is free of it
    for (let k = 0; k < 10 && e.buried; k++) {
      digOut(sim, e, 8);
      run(sim, 0.6);
    }
    assert.equal(e.buried, null, 'dug out');
  }
  // the rest of the wall stands (held by its ends)
  const { sim, w } = breach();
  run(sim, 4);
  let side = 0;
  for (let y = 8; y < 12; y++) if (w.mat[w.idx(24, y, 20)] === MAT.brick) side++;
  assert.ok(side >= 3, 'the wall either side of the breach still stands');
});

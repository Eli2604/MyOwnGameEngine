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
import { MAT, MATERIALS } from '../src/sim/materials.js';
import { breaksInBending, TANK_PUSH } from '../src/sim/tankCrush.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { natureAction } from '../src/sim/nature.js';
import { RIGID_DEFAULTS } from '../src/physics/simPhysics.js';
import { seed } from './seed.js';
import { LANDINGS } from '../src/sim/vessels.js';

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
  // (its draws the same each run: which of the 24 tracked pieces finds the far man is the stream's; unseeded, about one
  // seed in five sent none his way and the test failed by chance, on main as on the branches)
  seed(1);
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

test('a tank crushes what it drives over by its weight against its strength: a car, crates, a fence, a sapling; not a bunker', () => {
  const sim = createSimulation({
    world: { size: [90, 10, 30], h: 0.5, ground: 'soil' },
    noFire: true,
    objects: [
      { type: 'tank', params: {}, x: 8, z: 15, y: 'auto' },
      { type: 'car', params: { bodyColor: '#a8322f' }, x: 22, z: 15, rotation: 90 },
      { type: 'crate', params: { size: 1.1 }, x: 32, z: 15 },
      { type: 'looseProps', params: { kind: 'drum', count: 3, spacing: 1.1 }, x: 37, z: 15, rotation: 90 },
      { type: 'fence', params: { length: 6 }, x: 42, z: 15, rotation: 90 },
      { type: 'tree', params: { species: 'birch', height: 4, crownRadius: 1.2, seed: 5 }, x: 48, z: 15.5, y: 'auto' },
      { type: 'wall', params: { length: 6, height: 3, thickness: 2, material: 'concrete' }, x: 70, z: 15, y: 'auto', rotation: 90 },
    ],
  });
  sim.step(sim.dt);
  const w = sim.world;
  const c = w.cars.find((q) => q.spec.tracked);
  const car = w.cars.find((q) => q !== c);
  c.player = true; // (driven by hand: straight on)
  const conc = () => {
    let n = 0;
    for (let k = 0; k < w.N; k++) if (w.mat[k] === MAT.concrete) n++;
    return n;
  };
  const c0 = conc();
  let maxY = 0;
  run(sim, 26, () => {
    c.input = { throttle: 0.4, steer: 0 };
    maxY = Math.max(maxY, c.y);
  });
  // the car: shoved, its roof down to the sills, its glass out, wrecked; the tank rode up over it
  assert.ok(car.crushed && car.crushed.flat > 0.5 && car.wrecked, JSON.stringify(car.crushed));
  assert.ok(car.ws?.state || Object.keys(car.sideWindows ?? {}).length, 'its glass burst');
  assert.ok(maxY > 0.6, `it rode up over the car (${maxY.toFixed(2)})`);
  // the drums flattened; the crate, the fence and the sapling gone down
  assert.ok(w.loose.every((o) => o.broken), 'the drums flattened');
  assert.ok(w.trees.every((t) => t.fall), 'the sapling snapped');
  // the bunker stopped it, and stands
  assert.ok(c.td.blocked && c.x < 67, `stopped at the bunker (x ${c.x.toFixed(1)})`);
  assert.ok(conc() >= c0 * 0.97, `the bunker stands (${c0} → ${conc()})`);
  // the law: a 0.4 m brick wall breaks under its push, 2 m of concrete does not
  assert.ok(breaksInBending(MATERIALS[MAT.brick], 0.4, TANK_PUSH * 0.15, 1));
  assert.ok(!breaksInBending(MATERIALS[MAT.concrete], 2, TANK_PUSH * 0.15, 1));
});

test('a meteor strike on the shaking-ground scene: its cost bounded (no stall), its rigid bodies and its landings’ sounds budgeted', () => {
  const sc = cloneScene(SCENARIOS.shakeLand);
  sc.rigidBodies = true;
  const sim = createSimulation(sc);
  for (let k = 0; k < 3; k++) sim.step(sim.dt);
  const w = sim.world;
  natureAction(sim, { meteor: { at: [30, 38], size: 0.5, flight: 0.2 } });
  let total = 0, worst = 0, maxNew = 0, maxSounds = 0;
  let chunks = sim.rigid.stats.chunks;
  for (let k = 0; k < 20; k++) {
    const nEv = w.events.length;
    const a = performance.now();
    sim.step(sim.dt);
    const ms = performance.now() - a;
    total += ms;
    worst = Math.max(worst, ms);
    maxNew = Math.max(maxNew, sim.rigid.stats.chunks - chunks);
    chunks = sim.rigid.stats.chunks;
    maxSounds = Math.max(maxSounds, w.events.slice(nEv).filter((e) => e.type === 'impact' && e.kind === 'debris').length);
  }
  assert.ok(w.events.some((e) => e.type === 'meteorImpact'), 'it struck');
  assert.ok(maxNew <= RIGID_DEFAULTS.perStep, `new rigid bodies a step ${maxNew}`);
  assert.ok(maxSounds <= LANDINGS, `debris landings heard a step ${maxSounds}`);
  // (a loaded machine: generous; the page froze ~20 s before)
  assert.ok(worst < 4000 && total < 30000, `worst step ${worst.toFixed(0)} ms, 20 steps ${total.toFixed(0)} ms`);
});

test('a building of many stuffs bears its floors by each row’s own: plaster on its walls, concrete slabs, brick walls (not all of the first voxel’s plaster: crushed by a check)', async () => {
  const { loadCheck } = await import('../src/sim/collapse.js');
  const sim = createSimulation({ world: { size: [10, 10, 10], h: 0.2, ground: 'concrete' }, objects: [] });
  const w = sim.world;
  const O = 7;
  const put = (x, y, z, m) => {
    const i = w.idx(x, y, z);
    w.setVoxel(i, m);
    w.owner[i] = O;
  };
  // three storeys, 8 m square: a 0.4 m slab under each, brick walls 0.4 m thick round it and across it, a plaster skim outside
  for (let s = 0; s < 3; s++) {
    const y0 = 1 + s * 15;
    for (let x = 5; x < 45; x++) for (let z = 5; z < 45; z++) for (let y = y0; y < y0 + 2; y++) put(x, y, z, MAT.concrete);
    for (let y = y0 + 2; y < y0 + 15; y++)
      for (let x = 5; x < 45; x++)
        for (let z = 5; z < 45; z++) {
          const edge = x < 7 || x >= 43 || z < 7 || z >= 43 || (x >= 24 && x < 26);
          if (edge) put(x, y, z, MAT.brick);
        }
  }
  for (let y = 1; y < 46; y++) for (let x = 5; x < 45; x++) put(x, y, 4, MAT.plaster);
  w.rebuildLists?.();
  const r = loadCheck(sim, O, [5, 6, 1]);
  assert.ok(r, 'looked at');
  assert.equal(r.crushed, 0, `nothing crushed (${r.why})`);
  assert.equal(r.fell, 0);
});

test('a building stands as it was built: the office block looked at anywhere is neither crushed nor sagging (plaster partitions under slabs, a 4 m lintel); a row of it shot mostly away is crushed; a concrete slab spans by its depth', async () => {
  const { loadCheck, spanOf } = await import('../src/sim/collapse.js');
  const { makeOfficeStage } = await import('../src/office/officeStage.js');
  const { OFFICE_PLACE } = await import('../src/office/officeScene.js');
  const sim = makeOfficeStage().sim(OFFICE_PLACE);
  const w = sim.world;
  const at = [21.875, 5.375, 16.125]; // (the upstairs corridor's wall, where the guard's rounds go in the film)
  const O = w.owner[w.voxelAt(...at)];
  for (const p of [at, [20, 1.5, 18], [30, 1.5, 17], [36, 5, 12], [26, 5, 21]]) {
    const r = loadCheck(sim, O, p);
    assert.deepEqual([r.crushed, r.sagging, r.fell], [0, 0, 0], `stands at ${p} (${r.why})`);
  }
  // a row of the upper floor's walls round it shot away but for one voxel in five: crushed
  const h = w.h;
  const [ax, , az] = w.coords(w.voxelAt(...at));
  for (let x = ax - 16; x <= ax + 16; x++)
    for (let dz = -16; dz <= 16; dz++) {
      const i = w.idx(x, Math.floor(5.1 / h), az + dz);
      if (w.mat[i] === MAT.plaster && (x + dz) % 5) w.clearVoxel(i);
    }
  w.rebuildLists?.();
  assert.ok(loadCheck(sim, O, at).crushed > 0, 'what is left of the row crushed');
  assert.equal(spanOf(MATERIALS[MAT.concrete]), 1.2);
  assert.equal(spanOf(MATERIALS[MAT.concrete], 0.25), 5);
  assert.equal(spanOf(MATERIALS[MAT.brick], 2), 0.6, 'masonry by its stuff alone');
});

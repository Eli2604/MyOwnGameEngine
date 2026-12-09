import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_FALLING, F_ANCHOR } from '../src/sim/world.js';
import { ramStructure, RAM_SHARE, breakWork, DEBRIS_TIERS, setDebrisTier } from '../src/sim/crush.js';
import { loadCheck, COLLAPSE } from '../src/sim/collapse.js';
import { stateOf } from '../src/sim/collapseMarks.js';
import { dustStats } from '../src/sim/groundDust.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';
import { WALLS, wallAhead, chargeEnergy, sweepEnergy, planBreach, startBreach, heatWall, slam } from '../src/ai/dragonWalls.js';
import { DRAGON_KG, parseRoute } from '../src/ai/dragon.js';

/** A flat field with a dragon at (8, 15) facing +x and a wall across its way at x = 30. */
function yard({ route = '', length = 9, material = 'brick', thickness = 0.4, height = 3.2, objects = [], noFire = true, rigidBodies = false, start = 'route' } = {}) {
  return createSimulation({
    world: { size: [48, 10, 30], h: 0.4, ground: 'soil' },
    rigidBodies,
    objects: [
      { type: 'dragon', params: { length, route, start }, x: 8, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 10, height, thickness, material }, x: 30, z: 15, rotation: 90 },
      ...objects,
    ],
    noFire,
  });
}
const run = (sim, until, each, dt = 0.05) => {
  const w = sim.world;
  let guard = 0;
  while (!until(w) && guard++ < 4000) {
    sim.step(dt);
    each?.(w);
  }
  return guard;
};
const count = (w, name) => {
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) if (MATERIALS[w.mat[w.solids[k]]]?.name === name && w.owner[w.solids[k]] >= 0 && !(w.flags[w.solids[k]] & F_FALLING)) n++;
  return n;
};
const events = (w, type) => w.events.filter((e) => e.type === type);

test('a ram pushed straight down (a fall on a roof) breaks what is under it by its energy, not the ground', () => {
  const sim = createSimulation({ world: { size: [12, 8, 12], h: 0.4, ground: 'soil' }, objects: [{ type: 'wall', params: { length: 4, height: 2.4, thickness: 0.4, material: 'brick' }, x: 6, z: 6 }], noFire: true });
  const w = sim.world;
  const top = 0.4 + 2.4;
  const one = breakWork(w, w.voxelAt(6, top - 0.2, 6));
  assert.ok(one > 1000, `a brick voxel takes ${one.toFixed(0)} J`);
  const r = ramStructure(sim, [6, top, 6], [0, -1, 0], one * 6.5, { width: 1.2, height: 1.2, depth: 1.2, speed: 4 });
  assert.equal(r.broke, 6, 'six voxels’ worth broken out');
  assert.ok(r.cracked === 1 && r.used > one * 6.4, 'the rest cracks the next');
  // the same on bare ground: nothing
  const g = ramStructure(sim, [2, 0.4, 2], [0, -1, 0], 1e6, { width: 1.2, height: 1.2, depth: 1 });
  assert.equal(g.broke + g.cracked, 0, 'the ground does not give');
});

test('a charge: its energy against the wall’s strength (a 9 m dragon through a garden wall, hurt by it; stopped dead by a stout one and dazed)', () => {
  // thin brick, a fourteen-metre dragon: through it, and on
  let sim = yard({ route: '30,15 charge; 42,15 rest', length: 14 });
  let w = sim.world, d = w.dragons[0];
  const brick0 = count(w, 'brick');
  let vMax = 0;
  run(sim, (W) => events(W, 'dragonRam').length > 0, () => (vMax = Math.max(vMax, d.speed)));
  const ram = events(w, 'dragonRam')[0];
  assert.ok(ram, 'it rammed the wall');
  assert.ok(vMax > 8 && vMax <= WALLS.speed * Math.sqrt(d.k) + 0.01, `at a run (${vMax.toFixed(1)} m/s)`);
  // what it gave the wall is its share of ½ m v², and no more was used
  const E = 0.5 * DRAGON_KG * d.k ** 3 * ram.speed ** 2;
  assert.equal(ram.through, true, 'through the garden wall');
  assert.ok(d.speed > 0 && !(d.dazed > 0), 'and on, slower');
  assert.ok(d.lastRam.used <= E * RAM_SHARE.dragon + 1, 'no more than its share of its energy');
  assert.ok(ram.broke >= 4 && ram.broke <= Math.ceil((E * RAM_SHARE.dragon) / breakWork(w, w.voxelAt(30, 2, 12))), `broke ${ram.broke} voxels, within what its energy pays for`);
  assert.ok(count(w, 'brick') <= brick0 - ram.broke, 'they are out of the wall');
  assert.ok(ram.damage > 5 && d.health < d.maxHealth, `ramming it hurt (${ram.damage.toFixed(0)})`);
  assert.ok(stateOf(w).marks.length > 0 || stateOf(w).stats.checks > 0, 'the place marked for the load check');
  assert.ok(dustStats(w).kg > 0 || dustStats(w).raised > 0 || w.groundDust, 'dust off the break');
  assert.ok(events(w, 'impact').some((e) => e.materials?.includes('scales')), 'its impact heard (scales on brick)');

  // a metre of stone: it does not get through, stops dead, stands dazed, hurt more
  sim = yard({ route: '30,15 charge; 42,15 rest', material: 'concrete', thickness: 1 });
  w = sim.world;
  d = w.dragons[0];
  run(sim, (W) => events(W, 'dragonRam').length > 0);
  const hard = events(w, 'dragonRam')[0];
  assert.equal(hard.through, false, 'the stout wall holds');
  assert.ok(d.dazed > 0.5 && d.speed === 0, 'stopped dead and dazed');
  // (stopped dead, its body takes all the wall did not: more of its energy than going through took)
  const Eh = 0.5 * DRAGON_KG * hard.speed ** 2;
  assert.ok(Math.abs(hard.damage - (Eh - d.lastRam.used) / WALLS.jPerHp) < 0.5, 'hurt by what its body took');
  assert.ok(hard.damage / Eh > ram.damage / E, `a larger share of its energy than through the thin wall (${hard.damage.toFixed(0)} of ${(Eh / 1000).toFixed(0)} kJ against ${ram.damage.toFixed(0)} of ${(E / 1000).toFixed(0)} kJ)`);
  assert.ok(d.lastRam.cracked >= 1 || d.lastRam.broke > 0, 'the wall cracked where it hit');
});

test('a tail sweep: the tail’s energy knocks the wall’s top off and flings the man behind it; the tail slows by what it spends', () => {
  // a pier of brick with a man standing to each side of it: the tail meets one of them, then the pier
  const sim = createSimulation({
    world: { size: [48, 10, 30], h: 0.4, ground: 'soil' },
    objects: [
      { type: 'dragon', params: { route: '30,15 sweep; 14,15 rest', start: 'route' }, x: 8, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 0.8, height: 2, thickness: 0.4, material: 'brick' }, x: 30, z: 15, rotation: 90 },
      { type: 'enemy', params: { count: 1, spread: 0.5, weapon: 'unarmed' }, x: 29.8, z: 13.8 },
      { type: 'enemy', params: { count: 1, spread: 0.5, weapon: 'unarmed', seed: 2 }, x: 29.8, z: 16.2 },
    ],
    noFire: true,
  });
  const w = sim.world, d = w.dragons[0];
  const men = w.enemies.slice(0, 2);
  const man = men[0];
  const brick0 = count(w, 'brick');
  let swing = 0, straight = 0;
  run(sim, (W) => events(W, 'dragonSweep').length > 0, () => {
    // (he stands his ground by the wall until it comes)
    men.forEach((m, n) => {
      if (m.thrown || m.body || m.dead) return;
      m.p[0] = 29.8;
      m.p[2] = n ? 16.2 : 13.8;
    });
    swing = Math.max(swing, Math.abs(d.tailSwing ?? 0));
    straight = Math.max(straight, d.tailStraight ?? 0);
  });
  const s = events(w, 'dragonSweep')[0];
  assert.ok(s, 'it swept');
  assert.ok(swing > 1 && straight === 1, 'its tail wound to a side, held out, and whipped through');
  assert.ok(s.broke > 0 && count(w, 'brick') < brick0, `bricks knocked out (${s.broke})`);
  assert.ok(d.lastSweep.used <= d.lastSweep.E + 1 && d.lastSweep.E === sweepEnergy(d), 'no more than the sweep’s ½ I ω²');
  assert.ok(s.flung >= 1 && events(w, 'flung').some((e) => e.cause === 'tail'), 'the man flung by it (sim/flung.js)');
  assert.ok(men.some((m) => m.thrown || m.body || m.dead || m.health < 100), 'he is down or hurt');
  void man;
  // the tail comes back behind it
  run(sim, () => !d.breach);
  assert.ok(!d.tailSwing && !d.tailLift && !d.tailStraight, 'its tail at rest again');
});

test('its fire on stone: the face cracks (thermal shock) up to a limit, takes less to break and bears less; the place is marked and watched', () => {
  const sim = yard({ material: 'concrete', thickness: 0.8, start: 'rest' });
  const w = sim.world, d = w.dragons[0];
  sim.step(0.05);
  const ai = sim.dragonAI ?? sim.dragons ?? Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI');
  assert.ok(ai, 'the dragon AI');
  const p = [29.7, 1.6, 15];
  const i = w.voxelAt(29.8, 1.6, 15);
  assert.equal(MATERIALS[w.mat[i]].name, 'concrete');
  d.headDir = [1, 0, 0];
  const before = wallAhead(sim, [26, 1.6, 15], [1, 0, 0], 6, 1.6, 1.6);
  for (let n = 0; n < 60; n++) heatWall(ai, d, w, 0.05, { s: 3, p });
  const c3 = w.crack[i];
  assert.ok(c3 > 0.1 && c3 < 0.4, `three seconds of it: cracked ${c3.toFixed(2)}`);
  const after = wallAhead(sim, [26, 1.6, 15], [1, 0, 0], 6, 1.6, 1.6);
  assert.ok(after.work < before.work, 'it takes less to break now');
  for (let n = 0; n < 2000; n++) heatWall(ai, d, w, 0.05, { s: 3, p });
  assert.ok(Math.abs(w.crack[i] - WALLS.heatMax) < 1e-6, 'heat alone does not bring it down');
  assert.ok(!(w.flags[i] & F_FALLING));
  assert.ok(stateOf(w).marks.length > 0, 'marked for the load check');
  assert.equal(w.dragonBurns.length, 1, 'the place kept as one that burns');
  assert.ok(events(w, 'spall').length > 0, 'flakes burst off it (heard)');
  // further from the middle: less
  assert.ok(w.crack[w.voxelAt(29.8, 1.6, 15.6)] <= w.crack[i]);
});

test('charred timber bears and spans less: a burnt beam’s far end comes down by the load check', () => {
  const sim = createSimulation({ world: { size: [14, 8, 10], h: 0.25, ground: 'soil' }, objects: [], noFire: true });
  const w = sim.world;
  // a post and a beam across its top, 1.25 m out to each side (within timber's 3 m span)
  const wood = MATERIALS.findIndex((m) => m.name === 'wood');
  const O = 7;
  const put = (x, y, z) => {
    const i = w.idx(x, y, z);
    w.mat[i] = wood;
    w.owner[i] = O;
    w.dens[i] = 1;
    return i;
  };
  const y0 = Math.round(0.25 / w.h) + 1;
  for (let y = y0 - 1; y < y0 + 8; y++) put(10, y, 20);
  const beam = [];
  for (let x = 5; x <= 15; x++) beam.push(put(x, y0 + 7, 20));
  w.listDirty = true;
  sim.step(0.05);
  const at = w.center(10, y0 + 7, 20);
  let r = loadCheck(sim, O, at);
  assert.equal(r.sagging + r.fell + r.crushed, 0, 'sound, it stands');
  // burnt most of the way through along its length
  for (const i of beam) w.char[i] = 0.9;
  let fell = 0;
  for (let n = 0; n < 6; n++) {
    r = loadCheck(sim, O, at);
    fell += r.fell;
  }
  assert.ok(fell > 0, `its far end came down (${fell} voxels)`);
  assert.ok(w.flags[beam[0]] & F_FALLING && w.flags[beam[10]] & F_FALLING, 'both ends');
  assert.ok(!(w.flags[beam[5]] & F_FALLING) && !(w.flags[beam[4]] & F_FALLING), 'what is on its post still holds');
  assert.ok(COLLAPSE.char > 0.5 && COLLAPSE.char < 1);
});

test('its plan against a wall between it and its prey: a charge at what it can break, its fire on timber and on stout stone first, its tail at men up on a wall; not when badly hurt', () => {
  const ai = (sim) => sim.dragonAI ?? Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI');
  const prey = (p) => ({ kind: 'enemy', ref: { p }, p, head: [p[0], p[1] + 1.6, p[2]], seen: false, lastSeen: 0 });
  // a thin brick wall: the charge
  let sim = yard({ start: 'rest' });
  let w = sim.world, d = w.dragons[0];
  sim.step(0.05);
  d.p[0] = 20;
  d.crouch = 0;
  let b = planBreach(ai(sim), d, w, prey([34, 0.4, 15]));
  assert.equal(b?.kind, 'charge');
  assert.ok(Math.abs(b.at[0] - 30) < 0.6, 'at the wall');
  // badly hurt: it does not ram
  d.breach = null;
  d.health = d.maxHealth * 0.3;
  d.fuel = 0;
  assert.equal(planBreach(ai(sim), d, w, prey([34, 0.4, 15])), null);
  // a metre of concrete: its fire first, then its weight
  sim = yard({ start: 'rest', material: 'concrete', thickness: 1 });
  w = sim.world;
  d = w.dragons[0];
  sim.step(0.05);
  d.p[0] = 20;
  assert.ok(chargeEnergy(d) / breakWork(w, w.voxelAt(30, 1.6, 15)) < 6, 'a charge would not open it');
  b = planBreach(ai(sim), d, w, prey([34, 0.4, 15]));
  assert.equal(b?.kind, 'burn');
  assert.equal(b.then, 'charge');
  // a man up on a wall its tail reaches: the tail
  sim = yard({ start: 'rest', thickness: 0.8, height: 2.4 });
  w = sim.world;
  d = w.dragons[0];
  sim.step(0.05);
  d.p[0] = 22;
  b = planBreach(ai(sim), d, w, prey([30, 0.4 + 2.4, 15]));
  assert.equal(b?.kind, 'sweep');
  // no wall: nothing to break
  d.breach = null;
  assert.equal(planBreach(ai(sim), d, w, prey([26, 0.4, 15])), null);
  // the route's orders are read
  const R = parseRoute('30,15 burn high long; 30,15 charge; 28,12 sweep');
  assert.ok(R[0].acts.has('burn') && R[0].acts.has('high') && R[1].acts.has('charge') && R[2].acts.has('sweep'));
  assert.ok(startBreach(d, 'charge', [30, 1, 15]).phase === 'go');
});

test('its weight coming down (a landing, a fall) breaks a roof by its speed: slow, the boards crack; from a height, it goes through', () => {
  const mk = () => createSimulation({ world: { size: [20, 10, 14], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: {}, x: 4, z: 7 }, { type: 'wall', params: { length: 6, height: 2.8, thickness: 1, material: 'brick' }, x: 12, z: 7 }], noFire: true });
  let sim = mk();
  let w = sim.world, d = w.dragons[0];
  sim.step(0.05);
  const ai = Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI') ?? sim.dragonAI;
  const top = [12, 0.4 + 2.8, 7];
  const soft = slam(ai, d, w, top, 2, 1);
  sim = mk();
  w = sim.world;
  d = w.dragons[0];
  sim.step(0.05);
  const hard = slam(Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI') ?? sim.dragonAI, d, w, top, 16, 1);
  assert.ok(hard.broke > soft.broke && hard.broke >= 8, `a fall at 16 m/s breaks ${hard.broke}, a landing at 2 m/s ${soft.broke}`);
  assert.ok(hard.used <= 0.5 * DRAGON_KG * 16 * 16 * RAM_SHARE.dragon + 1);
  assert.ok(events(w, 'dragonSlam').length === 1);
});

test('the debris is capped by the quality tier (rigid lumps at once, voxels a blow), one table', () => {
  for (const L of QUALITY_LEVELS) assert.ok(DEBRIS_TIERS[L].chunks > 0 && DEBRIS_TIERS[L].perRam > 0, L);
  assert.ok(DEBRIS_TIERS.ultra.chunks > DEBRIS_TIERS.lowest.chunks && DEBRIS_TIERS.ultra.perRam > DEBRIS_TIERS.lowest.perRam);
  assert.equal(DEBRIS_TIERS.high.chunks, 90, 'high as it was');
  const blow = (tier) => {
    const sim = yard({ start: 'rest', material: 'brick', thickness: 1.2, height: 3.6, rigidBodies: true });
    const w = sim.world;
    sim.step(0.05);
    if (tier) setDebrisTier(w, tier);
    const r = ramStructure(sim, [29.4, 2, 15], [1, 0, 0], 5e7, { width: 6, height: 3, depth: 1.6, speed: 8 });
    return { r, chunks: sim.rigid.chunks.length };
  };
  const lo = blow('lowest'), hi = blow('ultra');
  assert.equal(lo.r.broke, DEBRIS_TIERS.lowest.perRam, 'a blow breaks no more than the tier’s voxels');
  assert.ok(hi.r.broke > lo.r.broke && hi.r.broke <= DEBRIS_TIERS.ultra.perRam);
  assert.ok(lo.chunks <= DEBRIS_TIERS.lowest.chunks + 1 && hi.chunks <= DEBRIS_TIERS.ultra.chunks + 1, `rigid lumps ${lo.chunks} / ${hi.chunks}`);
});

test('the castle with its stone unfixed stands as built (walls, battlements, stairs, hoarding), and a breach in its curtain wall brings down what was over it', () => {
  const sc = cloneScene(SCENARIOS.dragonSiege);
  sc.objects = sc.objects.filter((o) => o.type === 'castle');
  sc.noFire = true;
  const sim = createSimulation(sc);
  const w = sim.world;
  for (let n = 0; n < 20; n++) sim.step(0.05);
  let falling = 0;
  for (let k = 0; k < w.solidCount; k++) if (w.flags[w.solids[k]] & F_FALLING) falling++;
  assert.equal(falling, 0, 'nothing falls of itself');
  const O = w.owner[w.voxelAt(30, 2, 28.6)];
  assert.ok(O >= 0);
  assert.ok(!(w.flags[w.voxelAt(30, 2, 28.6)] & F_ANCHOR), 'the curtain wall is not fixed');
  // looked at all along the south wall, the stairs and the hoarding: sound
  for (let x = 24; x <= 44; x += 2)
    for (const z of [27.4, 28.6, 29.6])
      for (const y of [2, 5]) {
        const r = loadCheck(sim, O, [x, y, z]);
        assert.ok(!r || r.sagging + r.crushed + r.fell === 0, `at ${x},${y},${z}: ${JSON.stringify(r)}`);
      }
  assert.ok(count(w, 'wood') > 100 && count(w, 'shingles') > 50, 'its hoarding');
  // a breach low in the wall: the masonry over it comes down
  const stone0 = count(w, 'stone');
  const r = ramStructure(sim, [30, 1.6, 29.1], [0, 0, -1], 6e6, { width: 2.4, height: 2.2, depth: 1.4, speed: 6 });
  assert.ok(r.broke > 40, `breached (${r.broke})`);
  let fell = 0;
  for (let n = 0; n < 8; n++) fell += loadCheck(sim, O, [30, 1.6, 28.6])?.fell ?? 0;
  assert.ok(fell > 10, `what hung over the gap came down (${fell})`);
  assert.ok(count(w, 'stone') < stone0 - r.broke);
});

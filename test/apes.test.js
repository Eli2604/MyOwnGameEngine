import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { APE, spawnApeTroop, stepApes } from '../src/sim/apes.js';
import { emitSound } from '../src/ai/perception.js';
import { MAT } from '../src/sim/materials.js';
import { depthAt } from '../src/sim/waterShy.js';
// (the apes' model is a file since WP-MODELFILES4: public/library/models/apes.json)
import { MODELS } from '../src/models/index.js';
const apesModel = MODELS.apes;
import { costOf, budgetNow, PARALLEL_SLACK } from './costBudget.js';

/**
 * The great apes (sim/apes.js; PLAN3 BY): a glade with trees, a river along its east
 * side (x 44..50, 0.75 m of water), the apes stepped by themselves.
 */
const RIVER = [44, 50];
const TREES = [[14, 12], [20, 26], [28, 14], [33, 28], [24, 20], [38, 18], [12, 30], [56, 20]];
function glade(objects = [], river = true) {
  const sim = createSimulation({
    world: { size: [64, 12, 40], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [...TREES.map(([x, z], k) => ({ type: 'tree', params: { species: 'oak', height: 8, crownRadius: 2.6, seed: k + 1 }, x, z, y: 'auto' })), ...objects],
  });
  const w = sim.world;
  if (river) {
    const grass = w.mat[w.idx(2, 0, 2)];
    for (let z = 0; z < w.nz; z++)
      for (let x = 0; x < w.nx; x++) {
        const wet = x >= Math.round(RIVER[0] / w.h) && x < Math.round(RIVER[1] / w.h);
        for (let y = 1; y <= 3; y++) w.setVoxel(w.idx(x, y, z), wet ? MAT.water : grass);
      }
    w.rebuildLists();
    w.updateDerived();
  }
  return sim;
}
const DT = 0.05;
function run(sim, secs, each) {
  const w = sim.world;
  for (let t = 0; t < secs; t += DT) {
    w.time = (w.time ?? 0) + DT;
    w.noises = (w.noises ?? []).filter((n) => w.time - n.time < 2);
    if (each?.(t) === false) return t;
    stepApes(sim, DT);
  }
  return secs;
}
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const depth = (sim, p) => depthAt(sim, p[0], p[2], p[1]).depth;
const troopAt = (sim, x, z, o = {}) => spawnApeTroop(sim, { at: [x, 2, z], species: 'gorilla', count: 7, range: 16, seed: 3, ...o });
const finite = (T) => T.members.forEach((m) => assert.ok([...m.p, m.yaw, m.phase, m.speed].every(Number.isFinite), 'finite'));

test('the model and the troop: a prop the simulation makes the troop of; one silverback, females, young', () => {
  const built = apesModel.build({ species: 'gorilla', count: 7, range: 18, seed: 1 });
  assert.equal(built.props[0].type, 'apes');
  const sim = glade([{ type: 'apes', params: { species: 'gorilla', count: 8, range: 16, seed: 2 }, x: 24, z: 18, y: 'auto' }]);
  run(sim, 0.2);
  const w = sim.world;
  assert.equal(w.apeTroops.length, 1);
  const T = w.apeTroops[0];
  assert.equal(T.members.length, 8);
  assert.equal(w.apes.length, 8);
  const roles = T.members.map((m) => m.role);
  assert.equal(roles.filter((r) => r === 'silverback').length, 1);
  assert.equal(T.leader.role, 'silverback');
  assert.ok(roles.filter((r) => r === 'female').length >= 3 && roles.includes('young') && roles.includes('blackback'), roles.join(' '));
  // the silverback the biggest; the young small, each by a mother
  for (const m of T.members) if (m !== T.leader) assert.ok(m.size < T.leader.size);
  for (const m of T.members.filter((q) => q.role === 'young')) assert.ok(m.size < 0.7 && m.mother?.role === 'female');
  assert.ok(APE.species.gorilla.waterShy > 0.1 && APE.species.chimpanzee.waterShy > 0);
  finite(T);
});

test('the troop follows its silverback: he moves on, they go with him and settle round him', () => {
  const sim = glade();
  const T = troopAt(sim, 22, 20);
  const L = T.leader;
  const at0 = L.p.slice();
  let walked = false, far = 0, travelled = 0;
  run(sim, 150, () => {
    if (T.mode === 'travel') walked = true;
    travelled = Math.max(travelled, hd(L.p, at0));
    for (const m of T.members) if (m.up < 0.3) far = Math.max(far, hd(m.p, L.p));
  });
  assert.ok(walked && T.travels >= 2, `he moved on (${T.travels} times)`);
  assert.ok(travelled > 6, `to another spot (${travelled.toFixed(1)} m)`);
  assert.ok(far < 16, `none left far behind (${far.toFixed(1)} m at most)`);
  // sent to a spot across the glade: when he is there, they are round him
  T.mode = 'travel';
  T.goal = [12, L.p[1], 12];
  T.modeUntil = sim.world.time + 60;
  const anims = new Set();
  run(sim, 40, () => {
    if (T.mode === 'travel') for (const m of T.members) anims.add(m.anim);
    else T.modeUntil = sim.world.time + 30;
  });
  assert.ok(hd(L.p, [12, 0, 12]) < 3, `he is there (${hd(L.p, [12, 0, 12]).toFixed(1)} m off)`);
  for (const m of T.members) if (m.up < 0.3 && m.act?.kind !== 'climb') assert.ok(hd(m.p, L.p) < 9, `${m.role} with him (${hd(m.p, L.p).toFixed(1)} m)`);
  assert.ok(anims.has('walk'), `knuckle-walking (${[...anims].join(' ')})`);
  finite(T);
});

test('their days: sitting and feeding, grooming, carrying, the young up a tree and down', () => {
  const sim = glade();
  const T = troopAt(sim, 20, 17, { count: 9 });
  const seen = new Set();
  let highest = 0, carried = 0;
  run(sim, 400, () => {
    for (const m of T.members) {
      seen.add(m.anim);
      highest = Math.max(highest, m.up);
      if (m.anim === 'carry' && m.carry) carried++;
    }
  });
  for (const a of ['sit', 'eat', 'walk', 'groom', 'gather', 'carry', 'climb']) assert.ok(seen.has(a), `${a} (${[...seen].join(' ')})`);
  assert.ok(T.climbs >= 1 && T.perched >= 1 && highest > 1.2, `up a tree (${highest.toFixed(1)} m; ${T.climbs} climbs)`);
  assert.ok(carried > 5 && T.carries >= 1, 'food carried in a hand');
  // the gorillas climb little: the silverback never
  assert.ok(T.leader.up < 0.3);
  finite(T);
});

test('the threat display: he rises and beats his chest, throws, charges and stops short', () => {
  const sim = glade([], false);
  const T = troopAt(sim, 20, 17);
  const w = sim.world;
  run(sim, 2);
  const L = T.leader;
  const man = { p: [L.p[0] + 11, L.p[1], L.p[2] + 1], isPlayer: true, speed: 0 };
  sim.ai.player = man;
  const seen = new Set();
  let nearest = Infinity, fastest = 0;
  run(sim, 30, () => {
    seen.add(L.anim);
    nearest = Math.min(nearest, hd(L.p, man.p));
    fastest = Math.max(fastest, L.speed);
  });
  assert.equal(T.mode, 'alarm');
  for (const a of ['rise', 'beat', 'throw', 'run', 'slap']) assert.ok(seen.has(a), `${a} (${[...seen].join(' ')})`);
  assert.ok(T.displays >= 1 && T.charges >= 1 && T.throws >= 1);
  assert.ok(w.events.some((e) => e.type === 'apeCall' && e.call === 'chestbeat'), 'the chest beat is heard');
  assert.ok(fastest > APE.species.gorilla.run * 0.6, `a charge flat out (${fastest.toFixed(1)} m/s)`);
  assert.ok(nearest > 1.6 && nearest < 4.5, `stopped short (${nearest.toFixed(2)} m from him)`);
  // what he threw flew and landed
  assert.ok(w.apeThrown.length >= 1 && w.apeThrown.some((q) => q.landed), 'the branch landed');
  // the troop drew in behind him: the man is nearer to him than to any of them (once he is back at his post)
  run(sim, 6, () => L.act?.kind !== 'watch');
  const c = [0, 0];
  let n = 0;
  for (const m of T.members) if (m !== L) (c[0] += m.p[0]), (c[1] += m.p[2]), n++;
  assert.ok(Math.hypot(c[0] / n - man.p[0], c[1] / n - man.p[2]) > hd(L.p, man.p) - 0.5, 'he is between');
  // the man leaves: they calm down and take up their day
  sim.ai.player = null;
  run(sim, 12);
  assert.equal(T.mode === 'forage' || T.mode === 'travel', true, T.mode);
  finite(T);
});

test('afraid of water: their range ends at the river; a charge ends at the bank; they flee along it', () => {
  const sim = glade();
  const T = troopAt(sim, 36, 20, { range: 18 });
  const w = sim.world;
  const shy = APE.species.gorilla.waterShy;
  let wettest = 0, east = 0;
  const look = () => {
    for (const m of T.members) {
      if (m.up > 0.3) continue;
      wettest = Math.max(wettest, depth(sim, m.p) / m.size);
      east = Math.max(east, m.p[0]);
    }
  };
  run(sim, 200, look);
  assert.ok(T.travels >= 2);
  assert.ok(wettest <= shy + 0.02, `their days: no deeper than their shins (${wettest.toFixed(2)} m)`);
  assert.ok(east < RIVER[0] + 0.6, `on their own bank (x ${east.toFixed(1)})`);
  // a man on the far bank: the silverback's charge ends at the water's edge
  const L = T.leader;
  T.mode = 'forage';
  T.modeUntil = w.time + 100;
  T.goal = null;
  for (const m of T.members) (m.p = [40 - m.slot[0] * 0.3, sim.ai.floorAt(40, 20, 3), 20 + m.slot[1] * 0.5]), (m.act = null), (m.up = 0);
  const man = { p: [RIVER[1] + 2.5, L.p[1], 20], isPlayer: true };
  sim.ai.player = man;
  let hoots = 0;
  run(sim, 30, look);
  hoots = w.events.filter((e) => e.type === 'apeCall' && e.call === 'hoot').length;
  assert.ok(T.charges >= 1, 'he charged');
  assert.ok(east < RIVER[0] + 0.6 && wettest <= shy + 0.02, `and stopped at the bank (x ${east.toFixed(1)}, ${wettest.toFixed(2)} m of water)`);
  assert.ok(hoots >= 1, 'hooting at the edge');
  // a shot from the west: away is the river: along the bank, not through it
  sim.ai.player = null;
  const at0 = T.members.map((m) => m.p.slice());
  let along = 0;
  run(sim, 12, (t) => {
    if (Math.round(t / DT) % 30 === 0 && t < 8) emitSound(w, { pos: [26, 2, 20], loudness_dB: 150, kind: 'gunshot' });
    look();
  });
  assert.equal(T.mode, 'flee');
  T.members.forEach((m, k) => (along = Math.max(along, Math.abs(m.p[2] - at0[k][2]))));
  assert.ok(east < RIVER[0] + 0.6 && wettest <= shy + 0.02, `fleeing: not into the river (x ${east.toFixed(1)}, ${wettest.toFixed(2)} m)`);
  assert.ok(along > 4, `along the bank (${along.toFixed(1)} m)`);
  finite(T);
});

test('chimpanzees: smaller, quicker up the trees', () => {
  const sim = glade();
  const T = troopAt(sim, 20, 17, { species: 'chimpanzee', count: 6 });
  let highest = 0;
  run(sim, 300, () => {
    for (const m of T.members) highest = Math.max(highest, m.up);
  });
  assert.ok(T.climbs >= 1 && highest > 1.2, `up the trees (${highest.toFixed(1)} m)`);
  assert.ok(APE.species.chimpanzee.climb > APE.species.gorilla.climb && APE.species.chimpanzee.shoulder < APE.species.gorilla.shoulder);
  finite(T);
});

test('the cost: a troop a step, bounded; far from the eye it thinks seldom', () => {
  const sim = glade();
  const T = troopAt(sim, 20, 17, { count: 10 });
  const w = sim.world;
  w.eye = [24, 3, 10];
  run(sim, 5);
  const N = 2000;
  // (the best of rounds, against the budget on the machine as it is now: test/costBudget.js)
  const near = costOf(() => run(sim, N * DT), { rounds: 6 }) / N;
  const nearBudget = budgetNow(0.25 * PARALLEL_SLACK);
  assert.ok(near < nearBudget, `${near.toFixed(4)} ms a step for a troop of ${T.members.length} near the eye (budget ${nearBudget.toFixed(3)}: 0.25 × ${PARALLEL_SLACK} for the suite's parallel load)`);
  w.eye = [24, 3, -400];
  run(sim, N * DT);
  const far = costOf(() => run(sim, N * DT), { rounds: 6 }) / N;
  const farBudget = budgetNow(0.1 * PARALLEL_SLACK);
  assert.ok(far < farBudget, `${far.toFixed(4)} ms a step far off (budget ${farBudget.toFixed(3)}: 0.1 × ${PARALLEL_SLACK} for the suite's parallel load)`);
  finite(T);
});

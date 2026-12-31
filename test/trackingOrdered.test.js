// WP-TRACK2 follow-up (FEAT-338): the tracking order from a scene field (the Enemies object's Tracking), from the editor's
// outliner (🐾 Track…; the assistant's trackOrder: test/assistant.test.js); a dog's or an animal's tracking override given to
// the beast spawned from it; the big cats tracking other beasts (tracking.json beasts.prey).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { tread } from '../src/sim/trails.js';
import { presetTree } from '../src/ai/skills.js';
import { trackTarget, trackFrom, startTrack } from '../src/ai/tracker.js';
import { TRACKING, signSkill, readSigns, scentBeasts, layScent } from '../src/sim/tracking.js';
import { preyOf, preyWant } from '../src/sim/animals.js';
import { smellRange as dogSmellRange } from '../src/sim/dogs.js';
import { companionSpec, squadFromAgents, normalizeAgent } from '../src/ai/agents.js';
import { companionCreature } from '../src/sim/companions.js';
import { expandGroup } from '../src/models/groupExpand.js';
import { trackSpecOf } from '../src/ai/guardMen.js';
const enemy = (await import('../src/models/fileModel.js')).fileModel('enemy');
const dog = (await import('../src/models/fileModel.js')).fileModel('dog');
const animal = (await import('../src/models/fileModel.js')).fileModel('animal');
import { seed } from './seed.js';

installFakeDom();

const floorY = (w, x, z) => {
  for (let k = w.ny - 1; k >= 0; k--) if (w.mat[w.voxelAt(x, (k + 0.5) * w.h, z)]) return (k + 1) * w.h;
  return 0;
};
const defaults = (M) => Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, s.value]));

test('the scene\'s tracking order: the Enemies object\'s Tracking fields; after N s he takes up the named one\'s trail nearest him and finds him', () => {
  // the fields as the guards carry them
  assert.deepEqual(trackSpecOf({ trackWho: '' }), {});
  assert.deepEqual(trackSpecOf({ trackWho: ' Bob ', trackAfter: 12, trackRun: true }), { trackSpec: { who: 'Bob', after: 12, run: true } });
  const built = enemy.build({ ...defaults(enemy), count: 2, trackWho: 'player', trackAfter: 5 }, { rng: () => 0.5 });
  assert.ok(built.enemies.every((e) => e.trackSpec?.who === 'player' && e.trackSpec.after === 5));
  assert.ok(!enemy.build({ ...defaults(enemy), count: 1 }, { rng: () => 0.5 }).enemies[0].trackSpec, 'none: no order');
  // into the world through the scene (models/voxelizer.js)
  const sim = createSimulation({ world: { size: [40, 6, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'enemy', params: { ...defaults(enemy), count: 1, spread: 0.5, trackWho: 'Bob', trackAfter: 3 }, x: 4, z: 14 }] });
  const w = sim.world;
  const scout = w.enemies[0];
  assert.deepEqual({ ...scout.trackSpec }, { who: 'Bob', after: 3, run: false });
  scout.skills = presetTree('horseArcher', 'elite');
  // Bob walked east through the grass and stands at its end
  const bob = { name: 'Bob', p: [5, 0, 12], side: 'blue', health: 100 };
  w.time = 0;
  for (let x = 5; x <= 30; x += 0.14) {
    tread(w, [x, floorY(w, x, 12) - w.h * 0.4, 12], Math.PI / 2, 0.14, { source: bob });
    w.time += 0.1;
  }
  bob.p = [30, floorY(w, 30, 12), 12];
  Object.assign(bob, { home: bob.p.slice(), yaw: 0, state: 'patrol', guardCtl: true, civilian: true });
  w.enemies.push(bob);
  assert.equal(trackTarget(w, 'bob'), bob);
  assert.equal(trackTarget(w, 'you'), 'player');
  assert.equal(trackTarget(w, 'Nobody'), null);
  const t0 = w.time;
  let startedAt = null, maxX = 0;
  for (let k = 0; k < 1200 && !scout.trackResult; k++) {
    bob.p = bob.home.slice();
    sim.step(sim.dt);
    if (startedAt == null && scout.trackOrder) startedAt = w.time - t0;
    maxX = Math.max(maxX, scout.p[0]);
  }
  assert.ok(startedAt != null && startedAt >= 3 - 1e-6 && startedAt < 3.5, `set on after 3 s (${startedAt})`);
  assert.equal(scout.trackSpec, null, 'the scene\'s order taken up');
  assert.equal(scout.trackResult?.why, 'found', `why: ${scout.trackResult?.why}`);
  assert.equal(scout.trackResult.who, bob);
  assert.ok(maxX > 24, `along the trail (${maxX.toFixed(1)})`);
});

test('the scene\'s order waits for the signs: none near yet, he looks again every `retry` s; one who reads none is refused', () => {
  const sim = createSimulation({ world: { size: [96, 6, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  const y = floorY(w, 4, 4);
  const scout = { p: [4, y, 4], home: [4, y, 4], health: 100, yaw: 0, state: 'patrol', side: 'red', skills: presetTree('horseArcher', 'elite'), trackSpec: { who: 'Bob', after: 0, run: true } };
  const bob = { name: 'Bob', p: [90, y, 20], home: [90, y, 20], yaw: 0, state: 'patrol', side: 'red', health: 100, guardCtl: true, civilian: true };
  w.enemies.push(scout, bob);
  for (let k = 0; k < 30; k++) {
    bob.p = bob.home.slice();
    sim.step(sim.dt);
  }
  assert.ok(scout.trackSpec && !scout.trackOrder, 'no signs of his within seek m: still waiting');
  assert.ok(scout.trackSpec.nextT > w.time && scout.trackSpec.nextT <= w.time + TRACKING.order.retry);
  assert.equal(trackFrom(sim, scout, bob), null);
  assert.equal(startTrack(sim, { p: [0, 0, 0], skills: presetTree('kungfu', 'elite') }, { target: bob }).ok, false);
  // a name nobody has: dropped
  const lost = { ...scout, trackSpec: { who: 'Nobody', after: 0 } };
  w.enemies.push(lost);
  sim.step(sim.dt);
  assert.equal(lost.trackSpec, null);
});

test('the editor\'s 🐾 Track…: whom he may track (you first, the nearest), and one picked sets him on', async () => {
  const { trackChoices, orderTrackChoice } = await import('../src/editor/trackMenu.js');
  const quarry = { name: 'Bob', p: [20, 0, 5], side: 'blue' };
  const rex = { name: 'Rex', breed: 'shepherd', p: [3, 0, 5] };
  const deer = { name: 'Doe', species: 'deer', p: [40, 0, 5] };
  const scout = { name: 'Ann', p: [0, 0, 5], side: 'red', health: 100, skills: presetTree('horseArcher', 'elite') };
  const decals = Array.from({ length: 5 }, (_, k) => ({ kind: 'blood', p: [8 + k, 0, 5], n: [0, 1, 0], t: 10 + k, who: quarry }));
  const w = { time: 20, enemies: [scout, quarry], dogs: [rex], animals: [deer, { species: 'deer', p: [1, 0, 1] }], decals };
  const C = trackChoices(w, scout, { p: [0, 0, 30] });
  assert.deepEqual(C.map((c) => c.label), ['You (the player)', 'Rex (dog)', 'Bob', 'Doe (deer)'], 'the unnamed left out');
  const ed = { ctx: { sim: { world: w, ai: {} } } };
  const r = orderTrackChoice(ed, scout, C[2], true);
  assert.ok(r.ok);
  assert.deepEqual(r.from, [8, 0, 5]);
  assert.equal(scout.trackOrder.target, quarry);
  assert.equal(scout.trackOrder.run, true);
});

test('a dog\'s or an animal\'s own tracking given to the beast spawned from it: at heel, in a squad, in a group', () => {
  const rexA = normalizeAgent({ name: 'Rex', kind: 'dog', dog: { breed: 'husky', tracking: 0.9 }, tracking: { scent: 0.3, cast: 0, tracks: 0.6 } });
  const catA = normalizeAgent({ name: 'Tom', kind: 'animal', animal: { species: 'cat' }, tracking: { scent: 0.95, blood: 0.5 } });
  // at a man's heel (sim/companions.js)
  const man = { p: [0, 0, 0], yaw: 0, side: 'red' };
  const ds = companionSpec({ pick: 'agent:Rex' }, [rexA]);
  assert.deepEqual(ds.tracking, rexA.tracking);
  const dc = companionCreature(ds, man).c;
  assert.deepEqual(dc.tracking, { scent: 0.3, cast: 0, tracks: 0.6 });
  assert.equal(signSkill(dc, 'scent'), 0.3, 'its own, over its tracking skill (0.9)');
  assert.equal(signSkill(dc, 'tracks'), 0.6);
  assert.equal(dogSmellRange(dc, { p: [10, 0, 0] }, [4, 0]), dogSmellRange({ p: dc.p, skills: { tracking: 0.3 } }, { p: [10, 0, 0] }, [4, 0]), 'its nose by its own scent');
  const ac = companionCreature(companionSpec({ pick: 'agent:Tom' }, [catA]), man).c;
  assert.equal(signSkill(ac, 'scent', { nose: 0.2 }), 0.95);
  assert.equal(signSkill(ac, 'blood'), 0.5);
  // without one: as before
  const plain = companionCreature(companionSpec({ pick: 'dog:shepherd' }), man).c;
  assert.equal(plain.tracking, undefined);
  // in a squad (its children: library/models/dog.json, library/models/animal.json)
  const sq = squadFromAgents({ members: [normalizeAgent({ name: 'A' }), rexA, catA] });
  const dogP = sq.children.find((c) => c.type === 'dog').params, anP = sq.children.find((c) => c.type === 'animal').params;
  assert.deepEqual(dog.build({ ...defaults(dog), ...dogP }).dogs[0].tracking, rexA.tracking);
  assert.equal(dog.build({ ...defaults(dog), ...dogP }).dogs[0].skills.tracking, 0.9, 'its tracking skill kept');
  assert.deepEqual(animal.build({ ...defaults(animal), ...anP }).animals[0].tracking, catA.tracking);
  // in a group (library/models/agentGroup.json)
  const out = expandGroup({ def: { name: 'Pack', kind: 'pack', members: [{ agent: 'Rex', agentDef: rexA, count: 1 }, { agent: 'Tom', agentDef: catA, count: 1 }] } });
  assert.deepEqual(out.dogs[0].tracking, rexA.tracking);
  assert.deepEqual(out.animals[0].tracking, catA.tracking);
});

/** A meadow: a tiger at x = 5, a deer standing at x = 60 whose scent lies between, a man as far the other way. */
function catAndDeer({ manAt = null } = {}) {
  seed(7);
  const sim = createSimulation({ world: { size: [70, 12, 40], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'animal', params: { species: 'tiger', hunts: true, hunger: 0.5, range: 4, seed: 1 }, x: 5, z: 20 }, { type: 'animal', params: { species: 'deer', range: 4, seed: 2 }, x: 60, z: 20 }] });
  const w = sim.world;
  const T = w.animals.find((a) => a.species === 'tiger'), Dr = w.animals.find((a) => a.species === 'deer');
  T.p = [5, sim.ai.floorAt(5, 20, 2) ?? 0.25, 20];
  T.home = T.p.slice();
  const y = sim.ai.floorAt(60, 20, 2) ?? 0.25;
  Dr.p = [60, y, 20];
  Dr.home = Dr.p.slice();
  w.time = 2000;
  const L = [];
  for (let x = 5; x <= 60; x += 0.6) L.push({ p: [x, y, 20], t: w.time - 60 - (60 - x) / 1.4, k: 1, m: 0, w0: 0 });
  w.scent = new Map([[Dr, L]]);
  if (manAt) w.enemies.push({ p: manAt, home: manAt.slice(), health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true, civilian: true });
  sim.ai.sees = () => false;
  return { sim, w, T, Dr };
}

test('the big cats hunt the beasts of their prey kinds too: on a deer\'s scent to it, the herd away when it charges, its kill', () => {
  const B = TRACKING.beasts;
  // who it may take, and how much it would rather
  const { sim, w, T, Dr } = catAndDeer();
  const P = preyOf(sim, T);
  assert.ok(P.includes(Dr) && !P.includes(T), 'the deer, not itself');
  assert.equal(preyWant(Dr), B.prey.kinds.deer);
  assert.equal(preyWant({ p: [0, 0, 0] }), B.prey.man);
  assert.ok(!preyOf(sim, T).some((a) => a.species === 'tiger'));
  // the hunted kinds lay scent only while a big cat hunts in the world
  assert.deepEqual(scentBeasts(sim), [Dr]);
  T.hunts = false;
  assert.deepEqual(scentBeasts(sim), []);
  T.hunts = true;
  // a beast's crumbs are nobody's side: a soldier's nose does not follow them unless he is after it
  const sniffer = { p: [30, Dr.p[1], 20], side: 'red', tracking: { scent: 1 } };
  assert.equal(readSigns(sim, sniffer, { sources: ['scent'] }).length, 0);
  assert.ok(readSigns(sim, sniffer, { sources: ['scent'], target: Dr }).length > 0);
  // on its scent to it (it neither sees nor hears it till close)
  let trailed = false, minD = Infinity, phase = null;
  for (let k = 0; k < 1600; k++) {
    Dr.p = Dr.home.slice(); // (it stands: grazing upwind)
    Dr.fear = null;
    sim.step(sim.dt);
    if (T.trailing) trailed = true;
    minD = Math.min(minD, Math.hypot(T.p[0] - Dr.p[0], T.p[2] - Dr.p[2]));
    if (T.huntPhase === 'charge' || T.huntPhase === 'bite') phase = T.huntPhase;
    if (Dr.dead) break;
  }
  assert.equal(T.prey, Dr, 'the deer its prey');
  assert.ok(trailed, 'on its scent');
  assert.ok(minD < 3, `to it (${minD.toFixed(1)} m)`);
  assert.ok(phase, 'the charge');
  assert.ok(Dr.dead, 'pulled down');
  assert.ok(w.events.some((e) => e.type === 'animalCaught' && e.name === 'tiger' && e.prey === 'deer'));
});

test('a big cat takes the one it would rather have: a deer before a man as near; a herd runs from a big cat charging', async () => {
  const { sim, w, T, Dr } = catAndDeer({ manAt: [5, 0.25, 26] });
  // both within its hearing: the deer (× 1.5) at 7 m before the man at 6 m
  Dr.p = [5, Dr.p[1], 13];
  Dr.home = Dr.p.slice();
  w.scent = new Map();
  sim.step(sim.dt);
  assert.equal(T.prey, Dr);
  // the herd sees it charge within its fleeing distance × alarm (sim/animalLife.js wildThreat)
  const { wildThreat } = await import('../src/sim/animalLife.js');
  const S = { fleeAt: 20 };
  T.huntPhase = 'stalk';
  w.time += 1;
  assert.equal(wildThreat(sim, Dr, S), null, 'the stalk unseen');
  T.huntPhase = 'charge';
  w.time += 1;
  assert.equal(wildThreat(sim, Dr, S)?.cat, T);
  T.p = [Dr.p[0] + S.fleeAt * TRACKING.beasts.prey.alarm + 1, T.p[1], Dr.p[2]];
  w.time += 1;
  assert.equal(wildThreat(sim, Dr, S), null, 'too far');
  layScent(sim, 0);
});

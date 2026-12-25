// The tracking core (FEAT-338, sim/tracking.js): any agent reading and following another's path, by sign sources
// (scent, tracks, trail, blood, brush), each gated by the Tracking discipline of the skill tree (ai/skills.js) and
// scaled by its proficiency; the dogs as they were; a scout on footprints over mud, losing them on rock; a squad on
// trodden grass through the core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { footfall } from '../src/sim/groundMarks.js';
import { tread } from '../src/sim/trails.js';
import { SquadAI } from '../src/ai/squad.js';
import { DISCIPLINES, NODES, presetTree, proficiency } from '../src/ai/skills.js';
import { stepDogs, commandDog, smellRange as dogSmellRange } from '../src/sim/dogs.js';
import {
  TRACKING, SIGN_SOURCES, signSkill, canRead, readSigns, findSigns, followSigns, trackStep, layScent, signsNear, smellRange, airReach, bestTracker, trailReading,
} from '../src/sim/tracking.js';

const blue = () => ({ p: [0, 0, 0], side: 'blue', health: 100 });

test('the Tracking discipline: its nodes tiered with what they need; every source has a node and its numbers in the rules file', () => {
  const D = DISCIPLINES.tracking;
  assert.ok(D && D.label === 'Tracking');
  for (const [src, node] of Object.entries(TRACKING.nodes)) assert.ok(NODES[node] && NODES[node].d === 'tracking', `${src}: ${node}`);
  for (const src of SIGN_SOURCES) assert.ok(TRACKING[src]?.reachK && TRACKING[src]?.faint, src);
  assert.equal(NODES.trailTrace.tier, 1);
  assert.deepEqual(NODES.trackTrace.requires, ['trailTrace']);
  assert.ok(NODES.scentTrace.tier === 4 && NODES.castLost.requires.includes('trackTrace'));
});

test('who reads what: no node no reading; a man without a tree the grass as before; a hunter high, a soldier the grass; a dog by its tracking; a beast by its nose', () => {
  const kungfu = { skills: presetTree('kungfu', 'elite') };
  for (const s of SIGN_SOURCES) assert.equal(signSkill(kungfu, s), 0, `kung-fu: no ${s}`);
  const plain = {};
  assert.equal(signSkill(plain, 'trail'), 1, 'no tree: the grass, as before');
  for (const s of ['tracks', 'scent', 'blood', 'brush', 'cast']) assert.equal(signSkill(plain, s), 0, `no tree: no ${s}`);
  const hunter = { skills: presetTree('horseArcher', 'elite') };
  assert.equal(proficiency(hunter, 'tracking'), 1);
  assert.equal(signSkill(hunter, 'tracks'), 1);
  assert.ok(canRead(hunter, 'cast'));
  assert.ok(signSkill(hunter, 'scent') > 0 && signSkill(hunter, 'scent') <= TRACKING.skill.humanNose, 'a man\'s nose: weak');
  const recruit = { skills: presetTree('horseArcher', 'recruit') };
  assert.ok(signSkill(recruit, 'trail') > 0 && signSkill(recruit, 'trail') < signSkill(hunter, 'trail'), 'proficiency scales it');
  assert.equal(signSkill(recruit, 'tracks'), 0, 'a recruit: not yet the prints');
  const soldier = { skills: presetTree('soldier', 'regular') };
  assert.ok(canRead(soldier, 'trail') && !canRead(soldier, 'tracks'));
  const dog = { skills: { tracking: 0.9 } };
  assert.equal(signSkill(dog, 'scent'), 0.9);
  assert.equal(signSkill({ breed: 'husky' }, 'scent'), TRACKING.scent.skillDefault);
  assert.equal(signSkill(dog, 'tracks'), 0);
  assert.equal(signSkill({ species: 'bigCat' }, 'scent', { nose: 0.8 }), 0.8);
  assert.equal(signSkill({ ...plain, tracking: { tracks: 0.7 } }, 'tracks'), 0.7, 'its own over its kind\'s');
  assert.equal(bestTracker([kungfu, soldier, hunter]), hunter);
  assert.equal(bestTracker([kungfu]), null);
  // the grass as a host without the core reads it: a man without a tree exactly as before
  assert.deepEqual(trailReading(plain, 20), { r: 2, minPress: 0.2, findPress: 0.25, reach: 20 });
});

test('the dogs as they were: the scent in the air by the old numbers; a dog put on a track follows a man\'s scent to him', () => {
  const d = { p: [10, 0, 0], skills: { tracking: 0.8 } }, man = { p: [0, 0, 0] };
  const old = (k, down, U) => (0.5 + 0.5 * k) * (down > 0 ? 10 + 45 * down * Math.min(1, U / 3) : 8 + 4 * down);
  assert.equal(dogSmellRange(d, man, [4, 0]), old(0.8, 1, 4));
  assert.equal(dogSmellRange(d, man, [-4, 0]), old(0.8, -1, 4));
  assert.equal(dogSmellRange({ p: d.p }, man, [4, 0]), old(0.5, 1, 4), 'no skills: tracking 0.5');
  assert.equal(smellRange(d, man, [4, 0]), dogSmellRange(d, man, [4, 0]), 'the core\'s, with the dog\'s skill');
  assert.equal(airReach(d, man, [0, 0]), 8);
  // a field: the man walks off east and north, the dog is put on his track where he started
  const DT = 1 / 20;
  const dog = { p: [2, 0, 10], yaw: 0, side: 'red', mode: 'hold', cmd: 'hold', skills: { tracking: 0.8, hunting: 0, guarding: 0, search: 0.5 } };
  const m = { p: [2, 0, 10], yaw: 0, side: 'blue', health: 100 };
  const w = { time: 0, dogs: [dog], enemies: [m], events: [], noises: [], dogEvents: [], groundKindAt: () => 'plain' };
  const sim = { world: w, weather: { windSpeed: 0 } };
  for (const [a, b] of [[[2, 10], [20, 10]], [[20, 10], [20, 25]]]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s <= L; s += 1.4 * DT) {
      m.p = [a[0] + ((b[0] - a[0]) * s) / L, 0, a[1] + ((b[1] - a[1]) * s) / L];
      w.time += DT;
      stepDogs(sim, DT);
    }
  }
  commandDog(dog, 'track', [2, 0, 10]);
  for (let k = 0; k < 40 / DT && Math.hypot(dog.p[0] - m.p[0], dog.p[2] - m.p[2]) > 4; k++) {
    w.time += DT;
    stepDogs(sim, DT);
  }
  assert.ok(Math.hypot(dog.p[0] - m.p[0], dog.p[2] - m.p[2]) <= 4, `the dog at him (${dog.p.map((v) => v.toFixed(1))})`);
  // the same scent read by the core: a dog's nose finds his crumbs, a man without a tree none
  const sigs = readSigns(sim, { p: [10, 0, 10], skills: { tracking: 0.8 }, side: 'red' }, { sources: ['scent'] });
  assert.ok(sigs.length > 0 && sigs.every((g) => g.source === 'scent' && g.who === m));
  assert.ok(sigs[0].t >= sigs[sigs.length - 1].t, 'freshest first');
  assert.equal(readSigns(sim, { p: [10, 0, 10], side: 'red' }, { sources: ['scent'] }).length, 0, 'a man without a tree: no scent');
});

/** A strip of mud 60 m long, rock from x = 30 on. */
function mudThenRock() {
  const sim = createSimulation({ world: { size: [60, 4, 12], h: 0.2, ground: 'mud' }, weather: { ambient: 15, windSpeed: 0 }, objects: [], noFire: true });
  const w = sim.world;
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = 0.6;
  for (let z = 0; z < w.nz; z++)
    for (let y = 0; y < w.ny; y++)
      for (let x = Math.floor(30 / w.h); x < w.nx; x++) {
        const i = x + w.nx * (y + w.ny * z);
        if (w.mat[i]) w.mat[i] = MAT.bedrock;
      }
  return { sim, w };
}

test('tracks: a man\'s prints in the mud, his own; a scout follows them over the mud and loses them on the rock, then casts round', () => {
  const { sim, w } = mudThenRock();
  w.time = 0;
  const man = blue();
  const st = {};
  for (let x = 4; x < 50; x += 0.05) {
    w.time += 0.05 / 1.4;
    man.p = [x, 0.2, 6];
    footfall(w, st, [x, 0.2, 6], Math.PI / 2, 0.05, 0.05 / 1.4, { by: 'person', src: man, weight: 90, sole: 'boot' });
  }
  const prints = w.groundMarks.prints;
  assert.ok(prints.length > 20, `prints (${prints.length})`);
  assert.ok(prints.every((p) => p.who === man), 'each its maker');
  assert.ok(prints.every((p) => p.x < 30.5), 'none on the rock');
  assert.ok(signsNear(sim, 'tracks', [10, 0.2, 6], 2).length > 0);
  // a man without a tree does not read prints; the scout does
  assert.equal(readSigns(sim, { p: [10, 0.2, 6], side: 'red' }, { sources: ['tracks'] }).length, 0);
  const scout = { p: [4, 0.2, 6], yaw: Math.PI / 2, side: 'red', skills: presetTree('horseArcher', 'elite') };
  const first = findSigns(sim, scout, scout.p, { sources: ['tracks'] });
  assert.ok(first && first.source === 'tracks' && Math.abs(first.dir - Math.PI / 2) < 0.3, 'the way he went');
  let farOn = 0, lostAt = null, casts = 0;
  for (let k = 0; k < 400; k++) {
    const r = trackStep(sim, scout, { sources: ['tracks'] });
    if (r.state === 'on') farOn = Math.max(farOn, r.goal[0]);
    if (r.state === 'lost') {
      lostAt ??= scout.p[0];
      if (r.goal) casts++;
      else break;
    }
    if (r.goal) scout.p = [r.goal[0], 0.2, r.goal[2]];
    if (casts > 6) break;
  }
  assert.ok(farOn > 27 && farOn < 31, `on his prints to the rock's edge (${farOn.toFixed(1)})`);
  assert.ok(lostAt != null && lostAt > 26 && lostAt < 31, `lost where the rock begins (${lostAt})`);
  assert.ok(casts > 0, 'casting round ahead');
  assert.ok(w.trackEvents.some((e) => e.kind === 'trailLost'));
  // without the cast node he stands where he lost them
  const novice = { p: [4, 0.2, 6], side: 'red', skills: ['trailTrace', 'trackTrace'] };
  let last = null;
  for (let k = 0; k < 400 && last?.state !== 'end'; k++) {
    last = trackStep(sim, novice, { sources: ['tracks'] });
    if (last.goal) novice.p = [last.goal[0], 0.2, last.goal[2]];
  }
  assert.equal(last.state, 'end');
  assert.ok(novice.p[0] > 25 && novice.p[0] < 31, `the novice too to the rock (${novice.p[0].toFixed(1)})`);
});

const meadow = () => createSimulation({ world: { size: [40, 6, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, objects: [], noFire: true });
const floorY = (w, x, z) => {
  for (let k = w.ny - 1; k >= 0; k--) if (w.mat[w.voxelAt(x, (k + 0.5) * w.h, z)]) return (k + 1) * w.h;
  return 0;
};
function walkLine(w, a, b, source, dt = 0.1) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (let s = 0; s <= L; s += 1.4 * dt) {
    const x = a[0] + ((b[0] - a[0]) * s) / L, z = a[1] + ((b[1] - a[1]) * s) / L;
    tread(w, [x, floorY(w, x, z) - w.h * 0.4, z], dir, 1.4 * dt, { source });
    w.time += dt;
  }
}

test('trail, blood and brush: the trodden grass followed to its end; drops of blood and broken twigs read the way they lead', () => {
  const sim = meadow();
  const w = sim.world;
  w.time = 0;
  const man = blue();
  walkLine(w, [5, 12], [30, 12], man);
  const reader = { p: [6, floorY(w, 6, 12), 12], side: 'red' };
  const f = followSigns(sim, reader, reader.p, { reach: 40 });
  assert.ok(f && f.source === 'trail' && Math.hypot(f.p[0] - 30, f.p[2] - 12) < 2, `the grass to its end (${f?.p.map((v) => v.toFixed(1))})`);
  assert.equal(followSigns(sim, { ...reader, skills: presetTree('kungfu', 'elite') }, reader.p, { reach: 40 }), null, 'no node: nothing');
  // blood: a wounded man's drops on the ground, fresher eastwards
  w.decals = [];
  const hurt = blue();
  for (let k = 0; k < 10; k++) w.decals.push({ p: [5 + k * 1.5, 0.5, 18], n: [0, 1, 0], kind: 'blood', t: 100 + k * 5, who: hurt });
  w.decals.push({ p: [8, 1.5, 18], n: [1, 0, 0], kind: 'blood', t: 200, who: hurt }); // (on a wall: no sign)
  w.time = 200;
  const tracker = { p: [5, 0.5, 18], side: 'red', skills: presetTree('horseArcher', 'elite') };
  const b = followSigns(sim, tracker, tracker.p, { sources: ['blood'], reach: 40 });
  assert.ok(b && b.source === 'blood' && b.p[0] > 17, `the blood to its last drop (${b?.p[0].toFixed(1)})`);
  assert.equal(readSigns(sim, { p: [5, 0.5, 18], side: 'red' }, { sources: ['blood'] }).length, 0, 'no node: no blood read');
  // brush: twigs snapped along his way
  w.twigSigns = [];
  for (let k = 0; k < 8; k++) w.twigSigns.push({ p: [5 + k * 2, 0.5, 4], t: 150 + k * 4, who: hurt });
  const tw = followSigns(sim, tracker, [5, 0.5, 4], { sources: ['brush'], reach: 40 });
  assert.ok(tw && tw.p[0] > 17, `the broken twigs (${tw?.p[0].toFixed(1)})`);
  // his own side's signs: not followed
  assert.equal(readSigns(sim, { ...tracker, side: 'blue' }, { sources: ['blood', 'brush'] }).length, 0);
  // a target: only his
  assert.ok(readSigns(sim, tracker, { sources: ['blood'], target: hurt }).length > 0);
  assert.equal(readSigns(sim, tracker, { sources: ['blood'], target: man }).length, 0);
});

test('scent laid by the core: a crumb every 0.6 m; a man with the scent node reads it close, weaker than a dog', () => {
  const man = { p: [0, 0, 0], side: 'blue' };
  const w = { time: 0, enemies: [man], groundKindAt: () => 'plain' };
  const sim = { world: w, weather: {} };
  for (let x = 0; x <= 6; x += 0.1) {
    man.p = [x, 0, 0];
    w.time += 0.1;
    layScent(sim, 0.1);
  }
  const L = w.scent.get(man);
  assert.ok(L.length >= 9 && L.length <= 11, `crumbs (${L.length})`);
  const hunter = { p: [3, 0, 0], side: 'red', skills: presetTree('horseArcher', 'elite') };
  assert.ok(readSigns(sim, hunter, { sources: ['scent'] }).length > 0, 'the hunter\'s nose, close');
  const dogS = signSkill({ skills: { tracking: 0.8 } }, 'scent');
  assert.ok(signSkill(hunter, 'scent') < dogS);
});

test('a squad on trodden grass through the core: soldiers without a tree as before; a team that cannot read a trail does not follow one', () => {
  function team(w, sim, skills = null) {
    const solid = (x, y, z) => y < floorY(w, x, z) - 0.01;
    const ms = [['CMD', 6, 4], ['MG', 7, 4], ['R1', 8, 4], ['R2', 9, 4]].map(([r, x, z]) => ({ p: [x, floorY(w, x, z), z], yaw: 0, squad: r, unit: 'Alpha', health: 100, mag: 30, mags: 5, side: 'red', skills }));
    const log = [];
    const sq = new SquadAI({
      unit: 'Alpha', members: () => ms, solid, lineOfSight: () => true, floor: (x, z) => floorY(w, x, z), bounds: [1, 1, 39, 23],
      radio: (m, t) => log.push(t), shout: () => {}, event: (ev) => w.events.push(ev),
      findSigns: (m, p, o) => findSigns(sim, m, p, o), followSigns: (m, p, o) => followSigns(sim, m, p, o),
    });
    sq.useStrategy = false;
    return { sq, ms, log };
  }
  const chase = (skills) => {
    const sim = meadow();
    const w = sim.world;
    w.time = 0;
    const T = team(w, sim, skills);
    walkLine(w, [10, 12], [32, 15], 'player');
    T.sq.time = 100;
    T.sq.threat = [10, T.ms[0].p[1], 12];
    T.sq.lastSeen = 95;
    T.sq.contacted = true;
    T.sq.readTrails(T.ms);
    return T;
  };
  const a = chase(null);
  assert.ok(Math.hypot(a.sq.threat[0] - 32, a.sq.threat[2] - 15) < 2.5, `on his trail (${a.sq.threat.map((v) => v.toFixed(1))})`);
  assert.ok(a.sq.tracking && a.log.some((t) => /tracks in the grass/.test(t)));
  const b = chase(presetTree('kungfu', 'elite'));
  assert.deepEqual([b.sq.threat[0], b.sq.threat[2]], [10, 12], 'none of them reads a trail');
  assert.ok(!b.sq.tracking);
  const c = chase(presetTree('horseArcher', 'elite'));
  assert.ok(Math.hypot(c.sq.threat[0] - 32, c.sq.threat[2] - 15) < 2.5, 'hunters: on his trail');
});

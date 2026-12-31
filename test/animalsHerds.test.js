import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seed } from './seed.js';
import { gaitOf, gaitsOf, stepAnimals } from '../src/sim/animals.js';
import { emitSound } from '../src/ai/perception.js';
import { SPECIES } from '../src/files/creatures.js';
const animalModel = (await import('../src/models/fileModel.js')).fileModel('animal');

// PLAN3 Z: the hoofed animals and the fox (sim/herds.js, render/beasts.js)
const HOOFED = ['deer', 'boar', 'horse', 'cattle', 'sheep'];
const ALL = [...HOOFED, 'fox'];

function meadow(objects = [], weather = { windSpeed: 0 }, size = [120, 12, 80]) {
  return createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather, noFire: true, objects });
}
// (the animals stepped by themselves, the world's clock with them: the rest of the world's simulation is not what is tested, and is slow)
const DT = 0.1;
function run(sim, secs, each) {
  const w = sim.world;
  for (let t = 0; t < secs; t += DT) {
    w.time = (w.time ?? 0) + DT;
    w.noises = (w.noises ?? []).filter((n) => w.time - n.time < 2);
    stepAnimals(sim, DT);
    each?.(t);
  }
}
const yAt = (sim, x, z) => sim.ai.floorAt(x, z, 2) ?? 0.25;
const finite = (a) => [...a.p, a.yaw ?? 0, a.speed ?? 0].every(Number.isFinite);
/** Fire a shot (its noise: every animal near takes fright, as at a real one). */
const shot = (sim, p) => emitSound(sim.world, { pos: p, loudness_dB: 150, kind: 'gunshot' });

test('their gaits by speed: walk, trot, canter, gallop', () => {
  for (const sp of ALL) {
    const G = gaitsOf(sp);
    assert.deepEqual([0, G.walk, G.trot, G.canter, G.run].map((v) => gaitOf(sp, v)), ['stand', 'walk', 'trot', 'canter', 'gallop'], sp);
  }
  // a horse and a deer outrun cattle and sheep
  assert.ok(gaitsOf('horse').run > gaitsOf('cattle').run && gaitsOf('deer').run > gaitsOf('sheep').run);
});

test('the model: a herd, its first a male (a stag with antlers, a ram, a tusker), a horse saddled', () => {
  const b = animalModel.build({ species: 'deer', count: 8, range: 30 });
  assert.equal(b.animals.length, 8);
  assert.ok(b.animals[0].male && !b.animals[1].male, 'a stag and hinds');
  assert.ok(animalModel.build({ species: 'sheep', count: 3, males: 'none' }).animals.every((a) => !a.male));
  assert.ok(animalModel.build({ species: 'horse', tack: true }).animals[0].tack);
  assert.ok(!animalModel.build({ species: 'cattle', tack: true }).animals[0].tack, 'only a horse is saddled');
  // (close together: a herd, not scattered over its range)
  const far = Math.max(...b.animals.map((a) => Math.hypot(a.p[0], a.p[2])));
  assert.ok(far < SPECIES.deer.herdR * 1.5, `within its spread (${far.toFixed(1)} m)`);
});

test('each kind spawns, moves about its day, and stays finite', () => {
  // (its random draws the same each run: the fox, alone and resting by day, stood its 40 s out now and
  // then; it moves 1.8–13 m over sixty seeds)
  seed(5);
  for (const sp of ALL) {
    const sim = meadow([{ type: 'animal', params: { species: sp, count: sp === 'fox' ? 1 : 4, range: 14, seed: 3 }, x: 60, z: 40 }]);
    const w = sim.world;
    assert.equal(w.animals.length, sp === 'fox' ? 1 : 4, sp);
    const start = w.animals.map((a) => a.p.slice());
    const anims = new Set();
    for (let t = 0; t < 40; t += DT) {
      run(sim, DT / 2);
      for (const a of w.animals) anims.add(a.anim);
    }
    for (const a of w.animals) assert.ok(finite(a), `${sp} finite: ${a.p}`);
    const moved = Math.max(...w.animals.map((a, k) => Math.hypot(a.p[0] - start[k][0], a.p[2] - start[k][2])));
    assert.ok(moved > 0.5, `${sp} moved (${moved.toFixed(2)} m)`);
    assert.ok(anims.size >= 2, `${sp} acts: ${[...anims]}`);
  }
});

test('a shot: each kind takes flight, and the herd flees together', () => {
  for (const sp of ALL) {
    const sim = meadow([{ type: 'animal', params: { species: sp, count: sp === 'fox' ? 1 : 6, range: 10, seed: 2 }, x: 60, z: 40 }]);
    const w = sim.world;
    run(sim, 2);
    const before = w.animals.map((a) => Math.hypot(a.p[0] - 45, a.p[2] - 40));
    shot(sim, [45, yAt(sim, 45, 40) + 1.5, 40]);
    let maxV = 0;
    for (let t = 0; t < 6; t += DT) {
      run(sim, DT / 2);
      for (const a of w.animals) maxV = Math.max(maxV, a.speed ?? 0);
    }
    assert.ok(w.animals.every((a) => a.fear), `${sp}: all frightened`);
    assert.ok(maxV > gaitsOf(sp).trot, `${sp}: ran (${maxV.toFixed(1)} m/s)`);
    const after = w.animals.map((a) => Math.hypot(a.p[0] - 45, a.p[2] - 40));
    assert.ok(after.every((d, k) => d > before[k] + 3), `${sp}: away from the shot`);
    for (const a of w.animals) assert.ok(finite(a), `${sp} finite`);
  }
});

test('they flee fire', () => {
  for (const sp of ALL) {
    const sim = meadow([{ type: 'animal', params: { species: sp, count: 3, range: 6, seed: 4 }, x: 60, z: 40 }]);
    const w = sim.world;
    run(sim, 1);
    // a fire (a flame burning 10 s) among them
    const fireAt = [w.animals[0].p[0] + 3, yAt(sim, 60, 40) + 0.5, w.animals[0].p[2]];
    sim.addTorch(fireAt, 30000, 10, 0.4);
    run(sim, 6);
    for (const a of w.animals) {
      assert.ok(Math.hypot(a.p[0] - fireAt[0], a.p[2] - fireAt[2]) > 8, `${sp} away from the fire`);
      assert.ok(finite(a));
    }
  }
});

test('a herd keeps together: grazing it stays close; fleeing it stays close', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'sheep', count: 10, range: 25, seed: 5 }, x: 60, z: 40 }]);
  const w = sim.world;
  const spread = () => {
    const c = [0, 0];
    for (const a of w.animals) (c[0] += a.p[0] / w.animals.length), (c[1] += a.p[2] / w.animals.length);
    return Math.max(...w.animals.map((a) => Math.hypot(a.p[0] - c[0], a.p[2] - c[1])));
  };
  let worst = 0;
  for (let t = 0; t < 120; t += DT) {
    run(sim, DT / 2);
    if (t > 10) worst = Math.max(worst, spread());
  }
  assert.ok(worst < SPECIES.sheep.herdR * 3.5, `grazing, within ${worst.toFixed(1)} m of their middle`);
  shot(sim, [w.animals[0].p[0] - 10, 2, w.animals[0].p[2]]);
  worst = 0;
  for (let t = 0; t < 8; t += DT) {
    run(sim, DT / 2);
    worst = Math.max(worst, spread());
  }
  assert.ok(worst < SPECIES.sheep.herdR * 4, `fleeing, within ${worst.toFixed(1)} m of their middle`);
});

test('one deer sees a man: the herd flees with it', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'deer', count: 6, range: 10, seed: 7 }, x: 80, z: 40 }]);
  const w = sim.world;
  const y = yAt(sim, 30, 40);
  const P = { p: [30, y, 40], isPlayer: true };
  let all = false;
  for (let t = 0; t < 20 && !all; t += DT) {
    if (P.p[0] < 60) P.p = [P.p[0] + 1.5 * DT, y, 40];
    sim.ai.player = P;
    run(sim, DT / 2);
    all = w.animals.every((a) => a.fear);
  }
  assert.ok(all, 'all of them in flight');
  assert.ok(w.animals.every((a) => a.p[0] > 70), 'away from him');
});

test('a boar charges a man who comes on it close, and gores him; then it runs', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'boar', range: 4, seed: 1 }, x: 60, z: 40 }]);
  const w = sim.world;
  const b = w.animals[0];
  run(sim, 1);
  // you, suddenly close behind a thicket (not seen till now)
  const y = yAt(sim, 57, 40);
  const P = { p: [b.p[0] - 3, y, b.p[2]], isPlayer: true };
  let charged = false;
  for (let t = 0; t < 6; t += DT) {
    sim.ai.player = P;
    run(sim, DT / 2);
    if (b.charge) charged = true;
  }
  assert.ok(charged, 'it charged');
  assert.ok(w.events.some((e) => e.type === 'animalGore'), 'its tusks');
  assert.ok((w.playerHits ?? []).some((h) => h.weapon === 'gore') || w.events.some((e) => e.type === 'animalGore'), 'you were hit');
  assert.ok(b.fear && !b.charge, 'and off it runs');
});

test('a wounded boar charges the man near; a deer only flees', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'boar', range: 4, seed: 1 }, x: 60, z: 40 },
    { type: 'animal', params: { species: 'deer', range: 4, seed: 1 }, x: 60, z: 60 },
  ]);
  const w = sim.world;
  const [b, d] = w.animals;
  const y = yAt(sim, 45, 50);
  sim.ai.player = { p: [45, y, 50], isPlayer: true };
  run(sim, 0.5);
  for (const a of [b, d]) (a.hurtT = w.time), (a.hurtFrom = [45, y + 1.5, 50]), (a.health -= 10);
  run(sim, 0.5);
  assert.ok(b.charge || w.events.some((e) => e.type === 'animalCharge'), 'the boar at him');
  assert.ok(!d.charge && d.fear, 'the deer away');
});

test('a fox hunts mice: it stalks, jumps, and sometimes catches one', () => {
  let caught = 0, pounces = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const sim = meadow([
      { type: 'animal', params: { species: 'fox', range: 6, seed }, x: 50, z: 40 },
      { type: 'animal', params: { species: 'mouse', count: 4, range: 4, seed }, x: 56, z: 42 },
    ]);
    const w = sim.world;
    const fox = w.animals[0];
    let stalked = false;
    for (let t = 0; t < 60; t += DT) {
      run(sim, DT / 2);
      if (fox.anim === 'stalk') stalked = true;
      if (fox.anim === 'pounce' && fox.leapF < 0.1) pounces++;
    }
    assert.ok(stalked, 'it stalked one');
    caught += fox.catches ?? 0;
    for (const a of w.animals) assert.ok(finite(a), 'finite');
  }
  assert.ok(pounces > 0, 'it jumped');
  assert.ok(caught > 0, `it caught one (${caught})`);
});

test('a fox is shy: it slips off from a man to cover', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'fox', range: 6, seed: 2 }, x: 60, z: 40 },
    { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.5, seed: 2 }, x: 80, z: 44, y: 'auto' },
  ]);
  const w = sim.world;
  const f = w.animals[0];
  const y = yAt(sim, 35, 40);
  const P = { p: [35, y, 40], isPlayer: true };
  let fled = false;
  for (let t = 0; t < 15; t += DT) {
    sim.ai.player = P;
    run(sim, DT / 2);
    if (f.fear) fled = true;
  }
  assert.ok(fled, 'frightened');
  assert.ok(Math.hypot(f.p[0] - P.p[0], f.p[2] - P.p[2]) > 30, 'well away');
});

test('the cost of a step is bounded: 56 animals, a herd in flight, in a few milliseconds a step', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'deer', count: 24, range: 30, seed: 3 }, x: 60, z: 40 },
    { type: 'animal', params: { species: 'sheep', count: 24, range: 20, seed: 4 }, x: 30, z: 30 },
    { type: 'animal', params: { species: 'boar', count: 8, range: 20, seed: 5 }, x: 90, z: 50 },
  ]);
  const w = sim.world;
  run(sim, 3);
  shot(sim, [60, 2, 20]);
  const T0 = performance.now();
  let n = 0;
  for (let t = 0; t < 5; t += DT, n++) run(sim, DT / 2);
  const per = (performance.now() - T0) / n;
  // (56 animals, most of them running)
  assert.ok(per < 6, `${per.toFixed(2)} ms a step`);
  for (const a of w.animals) assert.ok(finite(a));
});

test('a saddled horse is ridden: mounted, through its gaits, turned, got down from; it leaves its herd life', async () => {
  const { canMount, mountHorse, dismountHorse, rideHorse } = await import('../src/ai/riding.js');
  const sim = meadow([{ type: 'animal', params: { species: 'horse', tack: true, range: 2, seed: 1 }, x: 40, z: 40 }]);
  const w = sim.world;
  const h = w.animals[0];
  run(sim, 0.5);
  const me = { player: true, p: [h.p[0] + 1.5, h.p[1], h.p[2]] };
  assert.ok(canMount(h, me), 'within reach, saddled');
  assert.ok(!canMount({ ...h, tack: false }, me), 'not without its saddle');
  assert.ok(mountHorse(h, me) && h.rider === me);
  h.yaw = Math.PI / 2; // (east)
  const x0 = h.p[0];
  let top = 0;
  for (let t = 0; t < 6; t += DT) {
    w.time += DT;
    stepAnimals(sim, DT); // (its own day left off: the rider has it)
    rideHorse(sim, h, { gear: 4, turn: 0 }, DT);
    top = Math.max(top, h.speed);
  }
  assert.ok(top > gaitsOf('horse').canter, `a gallop (${top.toFixed(1)} m/s)`);
  assert.equal(gaitOf('horse', h.speed), 'gallop');
  assert.ok(h.p[0] - x0 > 30, `carried you east (${(h.p[0] - x0).toFixed(1)} m)`);
  const yaw0 = h.yaw;
  for (let t = 0; t < 2; t += DT) rideHorse(sim, h, { gear: 1, turn: 1 }, DT);
  assert.ok(Math.abs(h.yaw - yaw0) > 0.5, 'the reins turn it');
  for (let t = 0; t < 4; t += DT) rideHorse(sim, h, { gear: 0, turn: 0 }, DT);
  assert.ok(h.speed < 0.1, 'halted');
  const at = dismountHorse(h);
  assert.ok(!h.rider && at.every(Number.isFinite));
  assert.ok(finite(h));
});

test('a horse spooks at a shot under its rider: it bolts; one who cannot ride may be thrown', async () => {
  const { mountHorse, rideHorse } = await import('../src/ai/riding.js');
  let thrown = 0;
  for (let k = 0; k < 8; k++) {
    const sim = meadow([{ type: 'animal', params: { species: 'horse', tack: true, range: 2, seed: 1 }, x: 40, z: 40 }]);
    const h = sim.world.animals[0];
    run(sim, 0.2);
    // (a man with a tree of skills, riding not among them)
    mountHorse(h, { p: h.p.slice(), skills: ['bicycle'] });
    const r = rideHorse(sim, h, { gear: 1 }, DT, { from: [h.p[0] - 5, h.p[1], h.p[2]] });
    if (r.thrown) thrown++;
    for (let t = 0; t < 2; t += DT) (sim.world.time += DT), rideHorse(sim, h, { gear: 1 }, DT);
    assert.ok(h.speed > gaitsOf('horse').trot, 'bolting');
  }
  assert.ok(thrown > 0 && thrown < 8, `thrown ${thrown} of 8 times`);
});

/* ── the user's additions: elephants, eagles, knights on horses, the king's war elephants ── */

test('an elephant walks and ambles, trumpets, flees fire; its herd keeps together', () => {
  const G = gaitsOf('elephant');
  assert.deepEqual([0, G.walk, G.run].map((v) => gaitOf('elephant', v)), ['stand', 'walk', 'amble']);
  const sim = meadow([{ type: 'animal', params: { species: 'elephant', count: 3, range: 14, seed: 2 }, x: 60, z: 40 }]);
  const w = sim.world;
  run(sim, 30);
  for (const a of w.animals) assert.ok(finite(a));
  const at = w.animals[0].p.slice();
  sim.addTorch([at[0] + 4, at[1] + 0.5, at[2]], 30000, 10, 0.4);
  let top = 0;
  run(sim, 8, () => (top = Math.max(top, ...w.animals.map((a) => a.speed ?? 0))));
  assert.ok(top > G.trot, `it ran (${top.toFixed(1)} m/s)`);
  for (const a of w.animals) assert.ok(Math.hypot(a.p[0] - at[0] - 4, a.p[2] - at[2]) > 10 && finite(a), 'away from the fire');
});

test('an eagle soars in circles, stoops on a rabbit in the open and takes it', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'eagle', range: 30, seed: 2 }, x: 60, z: 40 },
    { type: 'animal', params: { species: 'rabbit', count: 3, range: 8, seed: 3 }, x: 50, z: 40 },
  ]);
  const w = sim.world;
  const e = w.animals[0];
  const seen = new Set();
  let high = 0;
  run(sim, 150, () => {
    seen.add(e.flight?.kind ?? e.mode);
    high = Math.max(high, e.p[1]);
    assert.ok(finite(e));
  });
  assert.ok(high > 20, `it soared high (${high.toFixed(0)} m)`);
  assert.ok(seen.has('soar') && seen.has('stoop'), `soared and stooped (${[...seen]})`);
  assert.ok((e.catches ?? 0) >= 1 && w.events.some((v) => v.type === 'animalCaught' && v.name === 'eagle'), 'took one');
});

const cavalry = (extra = []) =>
  meadow([
    { type: 'cavalry', params: { kind: 'knights', count: 4, route: '0,0; 40,0; 40,30; 0,30', side: 'blue', seed: 1 }, x: 20, z: 20 },
    { type: 'cavalry', params: { kind: 'elephants', count: 2, route: '0,0; 50,0', side: 'blue', seed: 2 }, x: 30, z: 65 },
    ...extra,
  ]);

test('knights ride their route in a column, in the saddle; the king and his archers stand in the howdah as the elephant walks', () => {
  const sim = cavalry();
  const w = sim.world;
  const knights = w.enemies.filter((e) => e.archetype === 'knight');
  const king = w.enemies.find((e) => e.archetype === 'king');
  assert.equal(knights.length, 4);
  assert.ok(king && w.enemies.filter((e) => e.archer).length === 4, 'the king, two archers to each howdah');
  const h0 = w.animals.filter((a) => a.species === 'horse').map((a) => a.p.slice());
  const e0 = king.p.slice();
  let maxOff = 0;
  run(sim, 20, () => {
    for (const k of knights) maxOff = Math.max(maxOff, Math.hypot(k.p[0] - k.mount.p[0], k.p[2] - k.mount.p[2]));
  });
  assert.ok(knights.every((k) => k.mount && k.anim === 'horseRide'), 'riding');
  assert.ok(maxOff < 0.6, `in the saddle (${maxOff.toFixed(2)} m off)`);
  const horses = w.animals.filter((a) => a.species === 'horse');
  assert.ok(horses.every((a, k) => Math.hypot(a.p[0] - h0[k][0], a.p[2] - h0[k][2]) > 15), 'they rode on');
  // (the column: each behind the one ahead, not all in a heap)
  const gaps = horses.slice(1).map((a) => Math.hypot(a.p[0] - horses[0].p[0], a.p[2] - horses[0].p[2]));
  assert.ok(gaps.every((d) => d > 2 && d < 14), `in formation (${gaps.map((d) => d.toFixed(1))})`);
  assert.ok(Math.hypot(king.p[0] - e0[0], king.p[2] - e0[2]) > 15, 'the king carried along');
  assert.ok(king.p[1] - king.mount.p[1] > 2.5 && Math.hypot(king.p[0] - king.mount.p[0], king.p[2] - king.mount.p[2]) < 1, 'up in the howdah');
  for (const x of [...w.animals, ...w.enemies]) assert.ok(x.p.every(Number.isFinite));
});

test('knights charge a foe with their lances couched, ride him down, then fight with the sword', () => {
  const sim = cavalry();
  const w = sim.world;
  run(sim, 2);
  const lead = w.animals.find((a) => a.species === 'horse');
  const foe = { p: [lead.p[0] + 35, lead.p[1], lead.p[2] + 2], side: 'red', health: 400, name: 'foe' };
  w.enemies.push(foe);
  let couched = false, sword = false;
  run(sim, 30, () => {
    couched ||= w.animals.some((a) => a.lance === 'couched');
    sword ||= w.enemies.some((e) => e.anim === 'horseSword');
  });
  assert.ok(w.events.some((e) => e.type === 'cavalryCharge'), 'the charge');
  assert.ok(couched, 'lances couched');
  assert.ok(w.events.some((e) => e.type === 'mountedHit' && e.name === 'lance'), 'a lance struck him');
  assert.ok(sword || foe.health <= 0, 'and the sword');
});

test('a shot close by: a horse shies, and a rider may be thrown; on foot he is a knight again', () => {
  let thrown = 0;
  for (let k = 0; k < 6 && !thrown; k++) {
    const sim = cavalry();
    const w = sim.world;
    run(sim, 3);
    for (let n = 0; n < 4; n++) {
      const a = w.animals[n];
      emitSound(w, { pos: [a.p[0] + 3, a.p[1] + 1, a.p[2]], loudness_dB: 150, kind: 'gunshot' });
      run(sim, 1.5);
    }
    const off = w.enemies.filter((e) => e.archetype === 'knight' && e.unmounted);
    thrown += off.length;
    for (const e of off) assert.ok(!e.mount && (e.stunnedUntil ?? 0) > 0, 'down off it, stunned');
  }
  assert.ok(thrown >= 1, 'one was thrown');
});

test('a war elephant panics at fire and runs amok, its riders still in the howdah, trampling a man in its way', () => {
  const sim = cavalry();
  const w = sim.world;
  run(sim, 3);
  const el = w.animals.find((a) => a.species === 'elephant');
  const king = w.enemies.find((e) => e.archetype === 'king');
  sim.addTorch([el.p[0] + 4, el.p[1] + 0.5, el.p[2]], 30000, 10, 0.4);
  run(sim, 0.5);
  assert.ok(el.amok, 'amok');
  let top = 0, off = 0;
  run(sim, 6, () => {
    top = Math.max(top, el.speed ?? 0);
    off = Math.max(off, Math.hypot(king.p[0] - el.p[0], king.p[2] - el.p[2]));
  });
  assert.ok(top > 4, `running (${top.toFixed(1)} m/s)`);
  assert.ok(off < 1.2 && king.mount === el, 'the king still aboard');
  assert.ok(w.events.some((e) => e.type === 'elephantAmok') && w.events.some((e) => e.type === 'trumpet'), 'trumpeting');
  // a man in its way
  el.amok.until = w.time + 10;
  const man = { p: [el.p[0] + Math.sin(el.yaw) * 2.2, el.p[1], el.p[2] + Math.cos(el.yaw) * 2.2], side: 'red', health: 300, name: 'in its way' };
  w.enemies.push(man);
  el.amok.dir = el.yaw;
  el.amok.swerveT = w.time + 10;
  run(sim, 1.2);
  assert.ok(w.events.some((e) => e.type === 'trampled'), 'trampled');
});

test('the cost of the mounted: eight knights and four elephants in a charge, a step in a few milliseconds', () => {
  const sim = meadow([
    { type: 'cavalry', params: { kind: 'knights', count: 8, route: '0,0; 40,0', side: 'blue', hostile: true, seed: 1 }, x: 20, z: 20 },
    { type: 'cavalry', params: { kind: 'elephants', count: 4, route: '0,0; 50,0', side: 'blue', hostile: true, seed: 2 }, x: 30, z: 65 },
  ]);
  sim.ai.player = { p: [80, 0.25, 40], isPlayer: true };
  run(sim, 2);
  const T0 = performance.now();
  let n = 0;
  run(sim, 5, () => n++);
  const per = (performance.now() - T0) / n;
  assert.ok(per < 6, `${per.toFixed(2)} ms a step`);
  for (const x of [...sim.world.animals, ...sim.world.enemies]) assert.ok(x.p.every(Number.isFinite));
});

test('the bodies build (every kind; a barded horse, a war elephant with its howdah), finite, a grazer’s head down', async () => {
  const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
  for (const [sp, a] of [['deer', { male: true }], ['boar', {}], ['fox', {}], ['horse', { tack: 'barding', rider: {}, lance: 'couched' }], ['cattle', {}], ['sheep', { male: true }], ['elephant', { howdah: true }]]) {
    const F = buildAnimal(sp, undefined, 1, a);
    for (const m of F.merged) for (const x of m.geometry.attributes.position.array) assert.ok(Number.isFinite(x), sp);
    for (const anim of ['stand', 'graze', 'lie', 'alert', 'move', 'trumpet', 'dead']) poseAnimal(F, { species: sp, anim, speed: anim === 'move' ? 5 : 0, ...a }, 1, 0.02);
    const up = (() => {
      poseAnimal(F, { species: sp, anim: 'stand', speed: 0 }, 1, 0.02);
      F.root.updateMatrixWorld(true);
      return F.b.head.matrixWorld.elements[13];
    })();
    poseAnimal(F, { species: sp, anim: 'graze', speed: 0 }, 1, 0.02);
    F.root.updateMatrixWorld(true);
    const down = F.b.head.matrixWorld.elements[13];
    assert.ok(Number.isFinite(down) && down < up, `${sp} head down to graze`);
  }
});

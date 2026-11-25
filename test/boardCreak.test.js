import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBoard, boardAt, creakOf, stepOnBoard, setBoard, boardCell, LOOSE_SHARE } from '../src/sim/boards.js';
import { creakVoice } from '../src/audio/footsteps.js';
import { rangeFromDb, stepNoise, hears, senses } from '../src/ai/perception.js';
import { SquadAI } from '../src/ai/squad.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { bodyLanding } from '../src/sim/impact.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};
const always = () => 0; // (the roll: it creaks if it can at all)
const never = () => 0.999;

test('which ground creaks: wooden floors, decks and planks; not stone, earth, steel decks or the forest floor', () => {
  for (const s of ['wood', 'oak', 'pine', 'willow', 'planks', 'parquet']) assert.ok(isBoard(s), s);
  for (const s of ['stone', 'concrete', 'soil', 'grass', 'gravel', 'deckSteel', 'steel', 'deadWood', 'bark', 'leaves', 'water', 'mud', 'snow']) assert.ok(!isBoard(s), s);
  const w = { h: 0.25, time: 0, events: [] };
  for (const s of ['stone', 'soil', 'grass', 'concrete']) assert.equal(stepOnBoard(w, [1, 0, 1], s, { pace: 'run', rand: always }), null, `no creak on ${s}`);
  assert.equal(w.noises?.length ?? 0, 0);
});

test('a step on wood makes a noise even sneaking: quieter and rarer, never silent', () => {
  const w = { h: 0.25 };
  let minSneak = 1, n = 0, sneakDb = Infinity;
  for (let i = 0; i < 300; i++) {
    const B = boardAt(w, [i * 1.6 + 0.4, 1, 3.1]);
    const walk = creakOf(B, { pace: 'walk' }), sneak = creakOf(B, { pace: 'sneak' }), crawl = creakOf(B, { pace: 'crawl' });
    assert.ok(sneak.chance > 0 && crawl.chance > 0, 'never silent');
    assert.ok(sneak.chance <= walk.chance && sneak.dB < walk.dB, 'sneaking: rarer and quieter');
    assert.ok(rangeFromDb(sneak.dB) > 0.5, 'still heard close by');
    minSneak = Math.min(minSneak, sneak.chance);
    sneakDb = Math.min(sneakDb, sneak.dB);
    if (B.loose > 0.55) n++;
  }
  assert.ok(n > 300 * LOOSE_SHARE * 0.5 && n < 300 * LOOSE_SHARE * 1.8, `some boards loose (${n} of 300)`);
  // a world step: a sneaking man on the boards, the roll on his side: still a creak on the list
  const W = { h: 0.25, time: 0, events: [] };
  const c = stepOnBoard(W, [3, 1, 3], 'wood', { pace: 'sneak', rand: always });
  assert.ok(c && W.noises.length === 1 && W.noises[0].kind === 'creak' && W.noises[0].dB === c.dB, 'a creak noise, its level');
  assert.ok(W.events.some((e) => e.type === 'creak' && e.voice), 'and a creak for the mix');
  assert.deepEqual(W.noises[0].p, [3, 1, 3], 'where he stepped');
});

test('a loose board: louder, creaks every time at a walk, the same way each time; a sneaking man who knows it treads its edge', () => {
  const w = { h: 0.25, time: 0, events: [] };
  setBoard(w, [5, 1, 5], { loose: 0.9, age: 0.8 });
  const L = boardAt(w, [5.3, 1, 5.05]);
  assert.equal(L.key, boardAt(w, [5, 1, 5]).key, 'one board under both feet');
  // a tight new board for comparison
  let T = null;
  for (let i = 0; !T; i++) { const B = boardAt(w, [i * 1.6 + 0.2, 1, 9.1]); if (B.loose < 0.1) T = B; }
  const lw = creakOf(L, { pace: 'walk' }), tw = creakOf(T, { pace: 'walk' });
  assert.equal(lw.chance, 1, 'a loose board creaks at every step');
  assert.ok(lw.dB > tw.dB + 8, `louder: ${lw.dB.toFixed(0)} against ${tw.dB.toFixed(0)} dB`);
  // the same voice each time (its character is the board's)
  const a = stepOnBoard(w, [5, 1, 5], 'wood', { pace: 'walk', rand: Math.random });
  const b = stepOnBoard(w, [5.2, 1, 5.1], 'wood', { pace: 'walk', rand: Math.random });
  assert.ok(a && b, 'it creaked both times');
  assert.deepEqual(a.voice, b.voice, 'the same creak');
  // sneaking over it: it gives him away (heard further than his step), until he has learnt it
  const sneakStep = stepNoise({ pace: 'sneak', surface: 'wood', stealth: true }).dB;
  const ls = creakOf(L, { pace: 'sneak' });
  assert.ok(ls.chance > 0.8 && rangeFromDb(ls.dB) > 2 * rangeFromDb(sneakStep), `a loose board sneaking: ${rangeFromDb(ls.dB).toFixed(1)} m against his step's ${rangeFromDb(sneakStep).toFixed(1)} m`);
  const knows = new Set();
  stepOnBoard(w, [5, 1, 5], 'wood', { pace: 'sneak', knows, rand: always });
  assert.ok(knows.has(L.key), 'he felt it give: he knows it');
  const careful = creakOf(L, { pace: 'sneak', careful: true });
  assert.ok(careful.chance < ls.chance * 0.5 && careful.dB < ls.dB - 5, 'on its nailed edge: rarer, quieter');
  assert.ok(careful.chance > 0, '(but never quite silent)');
});

test('the board and the load: wet boards tighter, frozen ones sharper; more weight, a run, a landing louder', () => {
  const w = { h: 0.25 };
  setBoard(w, [1, 1, 1], { loose: 0.4, age: 0.6 });
  const dry = boardAt(w, [1, 1, 1]), wet = boardAt(w, [1, 1, 1], { wet: 1 }), cold = boardAt(w, [1, 1, 1], { temp: -8 });
  assert.ok(creakOf(wet).dB < creakOf(dry).dB, 'wet: swollen tight, quieter');
  assert.ok(creakOf(cold).voice.band > creakOf(dry).voice.band && creakOf(cold).voice.crack > 0, 'frozen: sharper, a tick');
  const man = creakOf(dry, { weight: 85 }), loaded = creakOf(dry, { weight: 85 + 35 }), dog = creakOf(dry, { weight: 25 });
  assert.ok(loaded.dB > man.dB && dog.dB < man.dB && loaded.voice.pitch < man.voice.pitch, 'heavier: louder, lower');
  assert.ok(creakOf(dry, { pace: 'run' }).dB > man.dB && creakOf(dry, { pace: 'land', speed: 4 }).dB > creakOf(dry, { pace: 'run' }).dB, 'a run, a landing louder');
  assert.ok(creakOf(dry, { pace: 'shift' }).dB < man.dB, 'shifting his weight standing: quieter than a step');
  // a landing on a wooden floor (sim/impact.js bodyLanding): the boards creak under it
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.25, ground: 'wood' }, objects: [], noFire: true });
  const W = sim.world;
  setBoard(W, [4, 0.25, 4], { loose: 0.8 });
  const before = (W.noises ?? []).length;
  bodyLanding(sim, { p: [4, 0.25, 4], name: 'a man' }, { height: 1.5 });
  assert.ok((W.noises ?? []).slice(before).some((n) => n.kind === 'creak'), 'a creak under the landing');
});

test('a guard hears a loose board under a sneaking man and goes to look; on stone the same man is not heard', () => {
  const mk = (ground) => createSimulation({ world: { size: [24, 3, 8], h: 0.1, ground }, objects: [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 4 }], noFire: true });
  const sim = mk('wood');
  const w = sim.world, g = w.enemies[0];
  run(sim, 0.5);
  const at = [15, g.p[1], 4]; // 9 m off, out of his sight behind him? his ears only
  setBoard(w, at, { loose: 0.95, age: 0.9 });
  const step = stepNoise({ pace: 'sneak', surface: 'wood', stealth: true });
  const prof = senses(g, 'guard');
  assert.equal(hears(g, { p: at, dB: step.dB }, { prof, at: [g.p[0], g.p[1] + 1.6, g.p[2]] }), null, 'his sneaking step alone: not heard 9 m off');
  const c = stepOnBoard(w, at, 'wood', { pace: 'sneak', source: 'player', rand: always });
  assert.ok(c, 'the board creaked');
  run(sim, 1);
  assert.equal(g.state, 'investigate', 'he goes to look');
  assert.ok(Math.hypot(g.goal[0] - at[0], g.goal[2] - at[2]) < 4, 'where it creaked (roughly)');
  // stone: no creak at all
  const s2 = mk('stone');
  run(s2, 0.5);
  assert.equal(stepOnBoard(s2.world, at, 'stone', { pace: 'sneak', source: 'player', rand: always }), null);
  run(s2, 1);
  assert.notEqual(s2.world.enemies[0].state, 'investigate', 'nothing heard on stone');
});

test('soldiers on boards: their steps and their weight shifting creak, sneaking too; their own side does not look into it', () => {
  const members = [];
  for (const [squad, x] of [['CMD', -1], ['R1', 1]]) members.push({ p: [x, 0, 10], yaw: Math.PI, squad, unit: 'Alpha', stealth: true, loadKg: 25 });
  const creaks = [];
  const sq = new SquadAI({
    unit: 'Alpha', members: () => members, solid: () => false, floor: () => 0, bounds: [-16, -16, 16, 16], threat: [0, 0, -11],
    surface: () => 'wood', sound: () => {}, creak: (p, surface, o) => creaks.push({ p: p.slice(), surface, ...o }),
    noises: () => creaks.map((c) => ({ p: c.p, dB: 50, kind: 'creak', time: 1, source: c.source })),
  });
  for (let t = 0; t < 40; t += 0.05) sq.step(0.05);
  const steps = creaks.filter((c) => c.pace !== 'shift'), shifts = creaks.filter((c) => c.pace === 'shift');
  assert.ok(steps.length > 5, `their steps on the boards (${steps.length})`);
  assert.ok(steps.every((c) => c.surface === 'wood' && c.weight > 85), `on wood, their weight with the load (${[...new Set(steps.map((c) => c.weight))]})`);
  assert.ok(steps.some((c) => c.pace === 'sneak'), 'sneaking too');
  assert.ok(steps.every((c) => c.knows instanceof Set), 'each with what he knows of the boards');
  // standing still (no threat, nowhere to go): now and then his weight shifts
  const still = [{ p: [0, 0, 0], yaw: 0, squad: 'CMD', unit: 'Bravo' }];
  const sc = [];
  const s2 = new SquadAI({ unit: 'Bravo', members: () => still, solid: () => false, floor: () => 0, bounds: [-16, -16, 16, 16], surface: () => 'wood', creak: (p, s, o) => sc.push(o) });
  for (let t = 0; t < 30; t += 0.05) s2.step(0.05);
  assert.ok(sc.length >= 2 && sc.every((o) => o.pace === 'shift'), `his weight shifting (${sc.length} in 30 s)`);
  assert.ok(!sq.inv || sq.inv.why !== 'noise', 'their own creaks: nothing to look into');
});

test('the creak drawn by the tier: more layers on a stronger machine, a bounded cost per step', () => {
  const w = { h: 0.25 };
  setBoard(w, [1, 1, 1], { loose: 0.9, age: 0.9, squeak: 0.8 });
  const v = creakOf(boardAt(w, [1, 1, 1], { temp: -5 }), { pace: 'walk' }).voice;
  const n = [0, 1, 2, 3].map((d) => creakVoice(v, d).length);
  assert.ok(n[0] === 1 && n[1] === 1 && n[1] < n[2] && n[2] < n[3] && n[3] <= 6, `layers by detail: ${n}`);
  for (const k of ['ultra', 'high', 'medium', 'low', 'lowest']) assert.ok(Number.isInteger(QUALITY_PRESETS[k].creakDetail) && QUALITY_PRESETS[k].creakVoices > 0, k);
  assert.ok(QUALITY_PRESETS.ultra.creakVoices > QUALITY_PRESETS.lowest.creakVoices && QUALITY_PRESETS.ultra.creakDetail > QUALITY_PRESETS.lowest.creakDetail);
  // the cost: a step on boards is a hash and a lookup
  const W = { h: 0.25, time: 0, events: [] };
  const t0 = performance.now();
  for (let i = 0; i < 20000; i++) stepOnBoard(W, [(i % 200) * 0.37, 1, (i % 37) * 0.21], 'wood', { pace: 'walk', rand: never });
  const us = ((performance.now() - t0) / 20000) * 1000;
  assert.ok(us < 20, `${us.toFixed(2)} µs a step`);
  assert.equal(boardCell(W, [0.1, 1, 0.1]).length, 3);
});

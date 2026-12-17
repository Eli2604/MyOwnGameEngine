// FEAT-201 for the beasts (PLAN3 GY): a boar's charge and its gore, run as scenes, their results recorded from the
// code before its reach, its harm and the man's stun moved onto the beasts' rig file (public/examples/rigs/
// beasts.rig.json: the tusks' contact and the gore clip). test/beastForces.test.js runs the same scenes after and
// compares with test/fixtures/beastForcesGolden.json (`node test/beastForcesGolden.mjs --write` before the move).
import { writeFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepAnimals } from '../src/sim/animals.js';
import { seedRandom } from '../src/sim/rng.js';

const r6 = (x) => (typeof x === 'number' ? +x.toPrecision(9) : x);
const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : v)));
const DT = 0.1;
function run(sim, secs, each) {
  const w = sim.world;
  for (let t = 0; t < secs - 1e-9; t += DT) {
    w.time = (w.time ?? 0) + DT;
    w.noises = (w.noises ?? []).filter((n) => w.time - n.time < 2);
    stepAnimals(sim, DT);
    each?.(t);
  }
}
const meadow = (objects) => createSimulation({ world: { size: [120, 12, 80], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects });
const pick = (w) => w.events.filter((e) => e.type === 'animalCharge' || e.type === 'animalGore').map((e) => ({ type: e.type, time: e.time, pos: e.pos, why: e.why ?? null }));

/** You, come on a boar suddenly at close quarters: it charges and gores you (a hit on your legs), then runs. */
function onPlayer(size = 1) {
  seedRandom(11);
  const sim = meadow([{ type: 'animal', params: { species: 'boar', range: 4, seed: 1, size }, x: 60, z: 40 }]);
  const w = sim.world, b = w.animals[0];
  run(sim, 1);
  const P = { p: [b.p[0] - 3, sim.ai.floorAt(57, 40, 2) ?? 0.25, b.p[2]], isPlayer: true };
  for (let t = 0; t < 6; t += DT) {
    sim.ai.player = P;
    run(sim, DT / 2);
  }
  return { events: pick(w), hits: (w.playerHits ?? []).map((h) => ({ zone: h.zone, time: h.time, weapon: h.weapon, from: h.from })), boar: { p: b.p, fear: !!b.fear, charged: b.charged ?? null } };
}

/** A man of the world (not you) at it: gored, his health down by its tusks, knocked off his feet a moment. */
function onMan() {
  seedRandom(12);
  const sim = meadow([{ type: 'animal', params: { species: 'boar', range: 4, seed: 1 }, x: 60, z: 40 }]);
  const w = sim.world, b = w.animals[0];
  run(sim, 1);
  const m = { p: [b.p[0] - 1.6, b.p[1], b.p[2]], health: 100, name: 'Hunter' };
  sim.ai.player = null;
  b.charge = { man: m, t0: w.time, why: 'cornered', stuck: 0 };
  const out = [];
  run(sim, 3, () => out.push(r6(m.health)));
  return { events: pick(w), health: m.health, stunnedUntil: m.stunnedUntil ?? null, healthOver: out.filter((x, i, a) => a.indexOf(x) === i), boar: { charged: b.charged ?? null } };
}

export function scenes() {
  return round({ onPlayer: onPlayer(1), onPlayerBig: onPlayer(1.3), onMan: onMan() });
}

if (process.argv.includes('--write')) {
  writeFileSync(new URL('./fixtures/beastForcesGolden.json', import.meta.url), JSON.stringify(scenes(), null, 1) + '\n');
  console.log('written');
} else console.log(JSON.stringify(scenes()).slice(0, 1500));

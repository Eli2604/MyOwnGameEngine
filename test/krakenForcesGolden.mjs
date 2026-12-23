// FEAT-201 for the kraken (PLAN3 GW): its grip and pull on a ship (each arm's pull to its cap, on a hull or a mast,
// dragging her down: a spring on the arm's stretch), its bulk bearing down on her rail, her timbers giving way under
// its arms. Recorded from the old hand-coded numbers (`node test/krakenForcesGolden.mjs --write`, before the move):
//  - the forces themselves: each pull's cap, the spring's stiffness and damping, the lean over time, a crack's
//    energy, hole and interval, evaluated as the old code did (`forces`);
//  - what they did in the scenes (the frigate's attack, ?scenario=kraken, and a boat's): the states it went through,
//    the masts it broke, her timbers stove in, she foundered and went under (`frigate`, `boat`).
// Each scene runs on a seeded stream (sim/rng.js seedRandom(1) … restore(): simRandom() is otherwise seeded from
// Math.random when the module loads, so each process drew a different one, ai/commanders/battle.js and frigateWorld.js among
// its users), so it is the same bit for bit from run to run, and compared exactly: its track (every 25 steps the
// kraken's state, place and arms' pulls, her roll, the cracks) and what happened. test/krakenForces.test.js runs both
// on the rig file's contacts and force tracks (public/examples/rigs/kraken.rig.json, sim/rigForces.js).
import { writeFileSync } from 'node:fs';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { damageOf } from '../src/vehicles/core/shipDamage.js';
import { seedRandom } from '../src/sim/rng.js';

/** fn run on the simulation's stream seeded (and Math.random), given back after. */
export function seeded(fn, seed = 1) {
  const S = seedRandom(seed);
  try {
    return fn();
  } finally {
    S.restore();
  }
}

/** The lean at these times into crushing her (s), and the crack's interval at these draws of its random (0..1). */
export const LEAN_T = [0, 0.5, 1, 2.5, 4.9, 5, 7, 20];
export const CRACK_R = [0, 0.25, 0.5, 0.75, 1];

/** The forces as the old code had them (KRAKEN's numbers and its formulas). */
export function oldForces(K) {
  return {
    caps: { grip: K.Tmax, gripMast: K.Tmast, drag: K.Tdrag },
    stiffness: K.k,
    damping: 0.25,
    lean: LEAN_T.map((t) => -K.lean * Math.min(1, t / 5)),
    dragLean: -K.lean * 1.25,
    crack: { E: K.crushE, hole: K.crushHole, every: CRACK_R.map((r) => K.crackEvery * (0.7 + 0.6 * r)) },
  };
}

/** The frigate's attack: what it did. */
export const frigateAttack = () => seeded(frigateAttack0);
function frigateAttack0() {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  const w = sim.world;
  sim.step(sim.dt);
  const K = w.krakens[0], F = w.frigates[0];
  const states = [];
  let maxRoll = 0, maxT = 0;
  const track = [];
  for (let k = 0; k < 1500 && (K.state !== 'lurk' || k < 50); k++) {
    sim.step(sim.dt);
    if (k % 25 === 0) track.push([k, K.state, ...K.p, F.ship.body.roll, K.cracks, ...K.arms.map((a) => a.T)]);
    if (states.at(-1) !== K.state) states.push(K.state);
    if (K.state === 'crush' || K.state === 'drag') maxRoll = Math.max(maxRoll, Math.abs(F.ship.body.roll));
    for (const a of K.arms) maxT = Math.max(maxT, a.T);
  }
  const D = damageOf(F);
  const kinds = [...new Set(w.events.filter((e) => e.type === 'kraken').map((e) => e.kind ?? e.name))].sort();
  return { states, masts: Object.keys(F.ship.mastLost ?? {}).filter((m) => F.ship.mastLost[m]).sort(), cracks: K.cracks, sunk: !!D.sunk, under: !!K.under, maxRoll, maxT, kinds, track };
}

/** A boat taken (the kraken's own test's boat): seized, stove in, pulled under. */
export const boatAttack = () => seeded(boatAttack0);
function boatAttack0() {
  const sc = cloneScene(SCENARIOS.kraken);
  sc.objects[1] = { type: 'rowBoat', params: { length: 5.5, beam: 1.9, depth: 0.9, crew: 0, moored: false }, x: 30, z: 30, y: 7.5 };
  sc.objects[2].params.attack = 'none';
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  const w = sim.world;
  for (let k = 0; k < 11; k++) sim.step(sim.dt);
  const f = w.floats[0], K = w.krakens[0];
  K.p[0] = 55;
  K.p[2] = 40;
  K.p[1] = w.sea.level - 30;
  K.attack(f);
  const states = [];
  const caps = new Set();
  const track = [];
  for (let k = 0; k < 900 && K.state !== 'lurk'; k++) {
    sim.step(sim.dt);
    if (k % 25 === 0) track.push([k, K.state, ...K.p, f.body.X, f.body.Y, f.body.Z, f.body.roll, K.cracks, ...K.arms.map((a) => a.T)]);
    if (states.at(-1) !== K.state) states.push(K.state);
    for (const a of K.arms) if (a.T > 0) caps.add(+a.cap.toPrecision(6));
  }
  return { states, cracks: K.cracks, stove: (f.stove ?? 0) > 0, flooded: !!(f.body.sunk || f.body.swamped || f.body.water > 0.2), caps: [...caps].sort((a, b) => a - b), track };
}

// (only when run itself: imported by another golden, its --write is not this one's)
if (process.argv.includes('--write') && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { KRAKEN } = await import('../src/sim/kraken.js');
  const g = { forces: oldForces(KRAKEN), frigate: frigateAttack(), boat: boatAttack() };
  writeFileSync(new URL('./fixtures/krakenForcesGolden.json', import.meta.url), JSON.stringify(g, null, 1) + '\n');
  console.log(JSON.stringify(g).slice(0, 1200));
}

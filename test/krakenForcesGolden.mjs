// FEAT-201 for the kraken (PLAN3 GW): its grip and pull on a ship (each arm's pull to its cap, on a hull or a mast,
// dragging her down: a spring on the arm's stretch), its bulk bearing down on her rail, her timbers giving way under
// its arms. Recorded from the old hand-coded numbers (`node test/krakenForcesGolden.mjs --write`, before the move):
//  - the forces themselves: each pull's cap, the spring's stiffness and damping, the lean over time, a crack's
//    energy, hole and interval, evaluated as the old code did (`forces`);
//  - what they did in the scenes (the frigate's attack, ?scenario=kraken, and a boat's): the states it went through,
//    the masts it broke, her timbers stove in, she foundered and went under (`frigate`, `boat`).
// The scenes are not bit for bit the same from run to run (the ship's and the kraken's coupled step drifts in the
// last digits on its own, with no change to the code: two runs of the old code part after ~90 steps), so they are
// compared by what happened; the forces are compared exactly. test/krakenForces.test.js runs both on the rig file's
// contacts and force tracks (public/examples/rigs/kraken.rig.json, sim/rigForces.js).
import { writeFileSync } from 'node:fs';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { damageOf } from '../src/ship/shipDamage.js';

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
export function frigateAttack() {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  const w = sim.world;
  sim.step(sim.dt);
  const K = w.krakens[0], F = w.frigates[0];
  const states = [];
  let maxRoll = 0, maxT = 0;
  for (let k = 0; k < 1500 && (K.state !== 'lurk' || k < 50); k++) {
    sim.step(sim.dt);
    if (states.at(-1) !== K.state) states.push(K.state);
    if (K.state === 'crush' || K.state === 'drag') maxRoll = Math.max(maxRoll, Math.abs(F.ship.body.roll));
    for (const a of K.arms) maxT = Math.max(maxT, a.T);
  }
  const D = damageOf(F);
  const kinds = [...new Set(w.events.filter((e) => e.type === 'kraken').map((e) => e.kind ?? e.name))].sort();
  return { states, masts: Object.keys(F.ship.mastLost ?? {}).filter((m) => F.ship.mastLost[m]).sort(), cracks: K.cracks, sunk: !!D.sunk, under: !!K.under, maxRoll, maxT, kinds };
}

/** A boat taken (the kraken's own test's boat): seized, stove in, pulled under. */
export function boatAttack() {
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
  for (let k = 0; k < 900 && K.state !== 'lurk'; k++) {
    sim.step(sim.dt);
    if (states.at(-1) !== K.state) states.push(K.state);
    for (const a of K.arms) if (a.T > 0) caps.add(+a.cap.toPrecision(6));
  }
  return { states, cracks: K.cracks, stove: (f.stove ?? 0) > 0, flooded: !!(f.body.sunk || f.body.swamped || f.body.water > 0.2), caps: [...caps].sort((a, b) => a - b) };
}

if (process.argv.includes('--write')) {
  const { KRAKEN } = await import('../src/sim/kraken.js');
  const g = { forces: oldForces(KRAKEN), frigate: frigateAttack(), boat: boatAttack() };
  writeFileSync(new URL('./fixtures/krakenForcesGolden.json', import.meta.url), JSON.stringify(g, null, 1) + '\n');
  console.log(JSON.stringify(g).slice(0, 1200));
}

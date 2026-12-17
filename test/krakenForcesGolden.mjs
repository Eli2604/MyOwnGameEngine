// FEAT-201 for the kraken (PLAN3 GW): its grip and pull on a ship (each arm's pull to its cap, on a hull or a mast,
// dragging her down), its bulk bearing down on her rail, her timbers giving way under its arms, run as scenes and
// recorded: the frigate's attack (?scenario=kraken) and a boat's. test/krakenForces.test.js runs the same scenes after
// they moved onto the rig file's contacts and force tracks (public/examples/rigs/kraken.rig.json) and compares with
// test/fixtures/krakenForcesGolden.json, recorded from the old code (`node test/krakenForcesGolden.mjs --write`
// before the move).
import { writeFileSync } from 'node:fs';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { damageOf } from '../src/ship/shipDamage.js';

const r6 = (x) => (typeof x === 'number' ? +x.toPrecision(6) : x);
const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : v)));

/** The frigate's attack: sampled every 2 s of the simulation while it holds her, its events, her damage. */
export function frigateAttack() {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  const w = sim.world;
  sim.step(sim.dt);
  const K = w.krakens[0], F = w.frigates[0];
  const samples = [];
  let next = 0;
  const first = {};
  for (let k = 0; k < 1500 && (K.state !== 'lurk' || k < 50); k++) {
    sim.step(sim.dt);
    first[K.state] ??= +w.time.toFixed(2);
    if ((K.state === 'crush' || K.state === 'drag' || K.state === 'seize') && w.time >= next) {
      next = w.time + 2;
      const b = F.ship.body;
      samples.push({ t: w.time, state: K.state, roll: b.roll, y: b.Y, T: K.arms.map((a) => a.T), caps: K.arms.map((a) => a.cap), F: K.F.slice(), cracks: K.cracks });
    }
  }
  const D = damageOf(F);
  const ev = w.events.filter((e) => e.type === 'kraken' || (e.type === 'frigate' && /founders|mast goes/.test(e.name ?? ''))).map((e) => [e.type, e.kind ?? '', e.name ?? '', +(e.time ?? 0).toFixed(2)]);
  return round({ first, samples, cracks: K.cracks, masts: { ...(F.ship.mastLost ?? {}) }, sunk: !!D.sunk, leaks: D.leaks.length, water: D.water ?? null, events: ev, end: K.state, t: w.time });
}

/** A boat taken (the kraken's own test's boat): its arms' caps, the boat stove in and pulled under. */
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
  const out = [];
  let next = 0;
  for (let k = 0; k < 900 && K.state !== 'lurk'; k++) {
    sim.step(sim.dt);
    if (w.time >= next) {
      next = w.time + 2;
      out.push({ t: w.time, state: K.state, T: K.arms.map((a) => a.T), caps: K.arms.map((a) => a.cap), boat: [f.body.Y, f.body.water ?? 0] });
    }
  }
  return round({ samples: out, cracks: K.cracks, stove: f.stove ?? 0, end: K.state, events: w.events.filter((e) => e.type === 'kraken').map((e) => [e.kind ?? '', e.name ?? '', +(e.time ?? 0).toFixed(2)]) });
}

if (process.argv.includes('--write')) {
  const g = { frigate: frigateAttack(), boat: boatAttack() };
  writeFileSync(new URL('./fixtures/krakenForcesGolden.json', import.meta.url), JSON.stringify(g, null, 1) + '\n');
  console.log('written', g.frigate.samples.length, 'frigate samples,', g.boat.samples.length, 'boat samples; cracks', g.frigate.cracks, g.boat.cracks, 'masts', Object.keys(g.frigate.masts));
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { shoot } from '../src/sim/wounds.js';
import { candleOnSegment } from '../src/sim/candleHits.js';
import { MODELS } from '../src/models/index.js';

// (the candle's model file, library/models/candle.json: WP-MODELFILES5)
const candle = MODELS.candle;

/** A stone floor and a stone stand 1.1 m high at (3, 3) with a candle on it (and one that is out at (3, 1.5)). */
function room() {
  const w = new World({ size: [6, 3, 6], h: 0.1, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.concrete, { anchored: true });
  for (let y = 1; y < 11; y++) w.setVoxel(w.idx(30, y, 30), MAT.stone, { anchored: true });
  for (let y = 1; y < 11; y++) w.setVoxel(w.idx(30, y, 15), MAT.stone, { anchored: true });
  w.rebuildLists();
  const sim = new Simulation(w, defaultWeather());
  const put = (x, z, on) => {
    const c = candle.build({ height: 0.2, radius: 0.025, wax: 'paraffin', color: '#fff', wickLength: 0.012, holder: true }, { h: 0.2 }).heaters[0];
    const ht = { ...c, pos: [x, 1.1 + c.pos[1], z], on };
    w.heaters.push(ht);
    return ht;
  };
  return { sim, w, lit: put(3.05, 3.05, true), out: put(3.05, 1.55, false) };
}
const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};

test('candles meet projectiles: a segment through one finds it, one past it does not', () => {
  const { w, lit } = room();
  const y = lit.pos[1] - 0.05;
  assert.equal(candleOnSegment(w, [0.5, y, 3.05], [5.5, y, 3.05])?.ht, lit);
  assert.equal(candleOnSegment(w, [0.5, y, 3.4], [5.5, y, 3.4]), null);
});

test('an arrow into a candle knocks it off its stand to the floor (mostly out); the arrow, spent, drops', () => {
  const { sim, w, lit } = room();
  const y = lit.pos[1] - 0.05;
  sim.shootArrow([0.5, y, 3.05], [40, 0.6, 0]);
  run(sim, 1.5);
  assert.equal(lit.fallen, true, 'knocked off');
  assert.ok(lit.pos[1] < 0.3, `on the floor: ${lit.pos[1].toFixed(2)} m`);
  assert.ok(w.events.some((e) => e.type === 'candleKnocked'));
  const arrow = w.projectiles.find((g) => g.type === 'arrow');
  assert.ok(!arrow || arrow.p[0] < 4.5, 'the arrow went no further than just past it');
});

test('a fire arrow passing close by a candle that is out lights it; a round knocks one off', () => {
  const { sim, w, out, lit } = room();
  // (beside the wick, 10 cm off: close enough for its rag to light it, not into it)
  sim.shootArrow([0.5, out.pos[1], 1.65], [40, 0, 0]);
  run(sim, 0.6);
  assert.equal(out.on, true, 'lit by the passing arrow');
  shoot(sim, [0.5, lit.pos[1] - 0.05, 3.05], [1, 0, 0], { weapon: 'rifle' });
  assert.equal(lit.fallen, true, 'a round knocks it off too');
  assert.ok(w.events.some((e) => e.type === 'shot'));
});

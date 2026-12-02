import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { bleedIntoWater, stepBloodWater, bloodTotal, bloodCloud, bloodAt, BLOOD } from '../src/sim/bloodWater.js';
import { stepWounds } from '../src/sim/wounds.js';

// a channel across the world (z 4..8), water 0.75 m deep over the soil; its current along +x (0: a long still pond)
function channel(speed = 0) {
  const sim = createSimulation({ world: { size: [24, 4, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  let g = 0;
  for (let k = w.ny - 1; k >= 0; k--)
    if (w.mat[w.voxelAt(10, (k + 0.5) * w.h, 6)]) {
      g = k + 1;
      break;
    }
  for (let x = 0; x < w.nx; x++) for (let z = 16; z < 32; z++) for (let y = g; y < g + 3; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  if (speed) {
    const stations = [];
    for (let x = 0.25; x < 24; x += 0.5) stations.push({ p: [x, (g + 3) * w.h, 6], t: [1, 0, 0], half: 2 });
    w.rivers = [{ stations, v: stations.map(() => speed) }];
  }
  return { sim, w, surface: (g + 3) * w.h };
}

const run = (sim, secs, opts) => {
  for (let t = 0; t < secs; t += 0.05) {
    sim.world.time = (sim.world.time ?? 0) + 0.05;
    stepBloodWater(sim, 0.05, opts);
  }
};

test('blood in a still pond: a cloud that spreads and thins, all of it kept until it fades; the bank holds it', () => {
  const { sim, w } = channel(0);
  w.time = 0;
  assert.ok(bleedIntoWater(w, 8, 6, 0.5), 'into the water');
  assert.equal(bleedIntoWater(w, 8, 1, 0.5), false, 'not onto the land');
  const m0 = bloodTotal(w);
  assert.ok(Math.abs(m0 - 0.5) < 1e-6);
  const c0 = bloodAt(w, 8, 6);
  run(sim, 30, { settle: false });
  const C1 = bloodCloud(w);
  run(sim, 60, { settle: false });
  const C2 = bloodCloud(w);
  assert.ok(C2.r > C1.r && C1.r > 0.3, `it spreads (${C1.r.toFixed(2)} m → ${C2.r.toFixed(2)} m)`);
  assert.ok(bloodAt(w, 8, 6) < 0.2 * c0, 'thinner where it went in');
  assert.ok(Math.abs(bloodTotal(w) + w.bloodWater.lost - m0) < 1e-4 * m0, `kept (${bloodTotal(w).toFixed(5)} l + ${w.bloodWater.lost.toExponential(1)} gone)`);
  assert.ok(w.bloodWater.lost < 0.01 * m0, 'little yet too thin to see');
  assert.ok(Math.abs(C2.x - 8.25) < 0.3 && Math.abs(C2.z - 6.25) < 0.3, `still water: it stays where it went in (${C2.x.toFixed(2)}, ${C2.z.toFixed(2)})`);
  // nothing on the land beside it
  assert.equal(bloodAt(w, 8, 3.5), 0);
  assert.equal(bloodAt(w, 8, 8.5), 0);
  // fading: settling and thinning out, until it is gone and the field let go
  for (let k = 0; k < 120 && w.bloodWater; k++) run(sim, 60);
  assert.ok(w.bloodWater == null, 'gone in the end');
});

test('blood in a river: carried downstream at its speed, spreading as it goes', () => {
  const { sim, w } = channel(0.6);
  w.time = 0;
  bleedIntoWater(w, 3, 6, 0.4);
  run(sim, 10, { settle: false });
  const C = bloodCloud(w);
  assert.ok(C.x > 3 + 0.6 * 10 * 0.7 && C.x < 3 + 0.6 * 10 * 1.2, `downstream (${C.x.toFixed(2)} m, from 3)`);
  assert.ok(Math.abs(C.z - 6) < 0.4, 'along the river');
  assert.ok(Math.abs(bloodTotal(w) + w.bloodWater.lost - 0.4) < 1e-3, 'kept');
  // the river spreads it more than the pond does in the same time
  const p = channel(0);
  p.w.time = 0;
  bleedIntoWater(p.w, 3, 6, 0.4);
  run(p.sim, 10, { settle: false });
  assert.ok(C.r > bloodCloud(p.w).r, `the river's eddies spread it (${C.r.toFixed(2)} against ${bloodCloud(p.w).r.toFixed(2)} m)`);
});

test('a wounded man in the water bleeds into it; drops falling into it too; none of it with no blood about', () => {
  const { sim, w, surface } = channel(0);
  w.time = 0;
  w.drops = [];
  // no blood: nothing made, nothing stepped
  stepBloodWater(sim, 0.5);
  assert.ok(w.bloodWater == null);
  const man = { p: [8, surface - 0.75, 6], bleed: 3, dead: true, stains: [{ at: [0, 0.3, 0] }] }; // (his wound under the water)
  w.enemies = [man];
  const s = { world: w, rand: Math.random, ai: null };
  for (let t = 0; t < 4; t += 0.05) {
    w.time += 0.05;
    stepWounds(s, 0.05);
  }
  assert.ok(bloodTotal(w) > BLOOD.drop * 3, `in the water round him (${bloodTotal(w).toFixed(3)} l)`);
  assert.equal(w.drops.length, 0, 'no drops falling (under the water)');
  // a drop falling from a man on the bank's edge into the water
  w.enemies = [];
  const before = bloodTotal(w);
  w.drops.push({ p: [12, surface + 1, 6], v: [0, 0, 0], life: 3 });
  for (let t = 0; t < 1; t += 0.02) stepWounds(s, 0.02);
  assert.ok(bloodTotal(w) > before + BLOOD.drop * 0.99, 'the drop went in');
  // wine is not blood
  const b2 = bloodTotal(w);
  w.drops.push({ p: [14, surface + 1, 6], v: [0, 0, 0], life: 3, colour: [0.4, 0.05, 0.1] });
  for (let t = 0; t < 1; t += 0.02) stepWounds(s, 0.02);
  assert.equal(bloodTotal(w), b2);
});

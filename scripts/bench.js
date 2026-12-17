// Time a scenario's steps headless: node scripts/bench.js <scenario> [warmSteps=50] [steps=20] [dt=0.2]
// Prints build time, warm-up time, the median / mean / max of the timed steps and where they go.
import { sceneOf } from './sceneFiles.mjs';
import { createSimulation } from '../src/sim/createSimulation.js';
const [name = 'greatForest', warmA = 50, stepsA = 20, dtA = 0.2] = process.argv.slice(2);
const warm = +warmA, steps = +stepsA, dt = +dtA;
const t0 = performance.now();
const scene = await sceneOf(name); // (its file: public/examples/scenes/, PLAN3 HE)
const t0b = performance.now();
const sim = createSimulation(scene);
const tBuild = performance.now() - t0b;
const tRead = t0b - t0;
// (a camera in the place, as the app has: without one every ship counts as near it, and a frigate cruising
// kilometres off (the Fantasy bay's British one) had her sails stepped as cloth: 5 ms a step that no frame pays)
sim.world.eye ??= [sim.world.size[0] / 2, sim.world.size[1], sim.world.size[2] / 2];
const parts = {};
const wrap = (obj, key, label = key) => {
  const f = obj[key];
  if (typeof f !== 'function') return;
  obj[key] = function (...a) {
    const s = performance.now();
    try { return f.apply(this, a); } finally { parts[label] = (parts[label] ?? 0) + performance.now() - s; }
  };
};
for (const k of ['thermoStep', 'motionStep', 'solidPassA', 'solidPassB', 'structure', 'applyHeaters', 'applyWater']) wrap(sim, k);
wrap(sim.airSolver, 'step', 'air');
const t1 = performance.now();
const warmTimes = [];
for (let i = 0; i < warm; i++) { const s = performance.now(); sim.step(dt); warmTimes.push(performance.now() - s); }
const tWarm = performance.now() - t1;
for (const k in parts) parts[k] = 0;
const times = [];
for (let i = 0; i < steps; i++) { const s = performance.now(); sim.step(dt); times.push(performance.now() - s); }
const sorted = [...times].sort((a, b) => a - b);
const med = sorted[sorted.length >> 1], mean = times.reduce((a, b) => a + b, 0) / times.length;
const w = sim.world;
console.log(`${name}: read ${tRead.toFixed(0)} ms, build ${tBuild.toFixed(0)} ms, warm ${warm} steps ${tWarm.toFixed(0)} ms (max ${Math.max(...warmTimes).toFixed(0)}), steps median ${med.toFixed(1)} mean ${mean.toFixed(1)} max ${sorted.at(-1).toFixed(1)} ms`);
console.log('  parts/step:', Object.entries(parts).map(([k, v]) => `${k} ${(v / steps).toFixed(1)}`).join(', '));
console.log(`  grid ${w.nx}x${w.ny}x${w.nz} air ${w.anx}x${w.any}x${w.anz} solids ${w.solidCount}${w.awake ? '' : ''}`);
if (process.env.BENCH_JSON) console.log(JSON.stringify({ name, tBuild, tWarm, med, mean, max: sorted.at(-1), times }));

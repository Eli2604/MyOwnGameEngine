// FEAT-26 stage 1: the voxel water's own velocity (sim/voxelFlow.js): a breach floods with a front, the flow pushes
// what floats in it (the one current, sim/stirrers.js waterStirAt; physics/forces.js buoyancy's drag), a parked car
// floats off in deep water and not in shallow (sim/waterForce.js carWater: its hull's volume), the water is moved and
// never made, and what it costs a step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { stepVoxelFlow, voxelFlowAt, inertialFlux, VOXEL_FLOW } from '../src/sim/voxelFlow.js';
import { waterStirAt } from '../src/sim/stirrers.js';
import { waterForces } from '../src/sim/waterBody.js';
import { smallWaterFlow } from '../src/render/smallWater.js';
import { PhysicsWorld, Box } from '../src/physics/index.js';
import { costOf, budgetNow, PARALLEL_SLACK } from './costBudget.js';

/** A channel 20 × 4 m (h 0.25) on a concrete floor: a reservoir 4 m long and 1 m deep behind a dam at x = 4 m. */
function channel({ off = false } = {}) {
  const sim = createSimulation({ world: { size: [20, 3, 4], h: 0.25, ground: 'none' }, weather: { windSpeed: 0, rainRate: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) w.setVoxel(w.idx(x, 0, z), MAT.concrete, { variation: 0 });
  for (let z = 0; z < w.nz; z++)
    for (let y = 1; y <= 6; y++) {
      w.setVoxel(w.idx(16, y, z), MAT.concrete, { variation: 0 });
      for (let x = 0; x < 16; x++) if (y <= 4) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true, variation: 0 });
    }
  w.rebuildLists();
  if (off) w.voxelFlowOff = true;
  const breach = () => {
    for (let z = 0; z < w.nz; z++) for (let y = 1; y <= 6; y++) w.clearVoxel(w.idx(16, y, z));
    w.rebuildLists();
  };
  // (the front: the furthest water on the floor, m)
  const front = () => {
    let f = 0;
    for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) if (w.mat[w.idx(x, 1, z)] === MAT.water) f = Math.max(f, x);
    return (f + 1) * w.h;
  };
  return { sim, w, breach, front, dt: sim.computeDt() };
}

const waterOf = (w) => {
  let n = 0, fill = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === MAT.water) (n++, (fill += w.fuel[i]));
  return { n, fill };
};

test('the face law: the local inertial discharge, slowed by its roughness, capped by the wave speed', () => {
  // from rest, a 10 cm drop over a 0.25 m face in 1 m of water: q = g·hf·dt·Δη/dx
  const q = inertialFlux(0, 1, -0.1, 0.25, 0.01, VOXEL_FLOW.manning);
  assert.ok(Math.abs(q - 9.81 * 0.01 * 0.4) < 1e-9, `${q}`);
  assert.equal(inertialFlux(1, 0, -0.1, 0.25, 0.01, 0.03), 0, 'no depth, no flow');
  const cap = 0.5 * VOXEL_FLOW.capFroude * Math.sqrt(9.81 * 0.5);
  assert.ok(Math.abs(inertialFlux(0, 0.5, -100, 0.25, 1, 0.03) - cap) < 1e-9, 'no faster than the waves');
  assert.ok(inertialFlux(1, 0.2, 0, 0.25, 0.05, 0.03) < 1, 'friction slows it');
});

test('a breach floods with a front: the water runs out at metres a second, not cell by cell', () => {
  const run = (off) => {
    const C = channel({ off });
    for (let t = 0; t < 1; t += C.dt) C.sim.step(C.dt);
    C.breach();
    let U = null, drawn = null;
    for (let s = 0; s < 15; s++) {
      C.sim.step(C.dt);
      if (s === 5 && !off) {
        U = waterStirAt(C.w, 5, 2, [0, 0]);
        drawn = smallWaterFlow(C.w, 5, 2, [0, 0]);
      }
    }
    return { front: C.front(), U, drawn, w: C.w };
  };
  const on = run(false), off = run(true);
  const speed = (on.front - 4) / 3, cellular = (off.front - 4) / 3;
  assert.ok(speed > 1.2, `the front at ${speed.toFixed(2)} m/s`);
  assert.ok(speed > 2 * cellular, `faster than the cellular water's ${cellular.toFixed(2)} m/s`);
  // its velocity the one current's, downstream, and drawn
  assert.ok(on.U[0] > 0.3, `the current over the breach ${on.U.map((v) => v.toFixed(2))}`);
  assert.ok(on.drawn[0] > 0.3, `the drawn flow reads it (${on.drawn.map((v) => v.toFixed(2))})`);
  assert.deepEqual(voxelFlowAt(off.w, 5, 2, [0, 0]), [0, 0], 'off: no flow');
});

test('the water is moved, never made: its voxels and their fill the same over 60 steps of the flood', () => {
  const C = channel();
  const w0 = waterOf(C.w);
  C.breach();
  let moved = 0;
  for (let s = 0; s < 60; s++) {
    // (the cellular liquid and the flow only: no soaking, no evaporation)
    C.sim.structure(C.dt);
    moved += stepVoxelFlow(C.sim, C.dt, C.sim.movers).moved;
  }
  const w1 = waterOf(C.w);
  assert.ok(moved > 200, `${moved} voxels moved by the flow`);
  assert.equal(w1.n, w0.n, 'as many water voxels');
  assert.ok(Math.abs(w1.fill - w0.fill) < 1e-6, `${w0.fill} → ${w1.fill}`);
  // and the solids' list kept in step with the moved voxels
  let listed = 0;
  for (let k = 0; k < C.w.solidCount; k++) if (C.w.mat[C.w.solids[k]] === MAT.water) listed++;
  assert.equal(listed, w1.n, 'every water voxel in the solids list');
});

test('a floating box is carried by the flow out of the breach (and not without the flow)', () => {
  const run = (off) => {
    const C = channel({ off });
    const pw = new PhysicsWorld();
    const box = pw.createBody({ shape: new Box(0.15, 0.15, 0.15), mass: 12, position: [2.5, 1.3, 2] });
    waterForces(pw, C.w);
    const floor = C.w.h + 0.15;
    const go = (s) => {
      for (let k = 0; k < s; k++) {
        C.sim.step(C.dt);
        for (let j = 0; j < 12; j++) {
          pw.step(C.dt / 12);
          // (no voxel floor in this physics world: the channel's held by hand)
          if (box.pos[1] < floor) (box.pos[1] = floor), (box.vel[1] = Math.max(0, box.vel[1]));
        }
      }
    };
    go(5);
    const x0 = box.pos[0];
    C.breach();
    go(15);
    return box.pos[0] - x0;
  };
  const on = run(false), off = run(true);
  assert.ok(on > 1, `carried ${on.toFixed(2)} m`);
  assert.ok(Math.abs(off) < 0.5 && on > 2 * Math.abs(off), `without the flow ${off.toFixed(2)} m`);
});

/** A parked car in a walled basin of water `depth` m deep (concrete), its east wall 2.6 m ahead of its nose; breached at 3 s. */
function carInBasin(depth) {
  const sim = createSimulation({ world: { size: [24, 4, 12], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0, rainRate: 0 }, noFire: true, objects: [{ type: 'car', params: {}, x: 8, z: 6, y: 'auto', rotation: 0 }] });
  const w = sim.world;
  const dt = sim.computeDt();
  for (let k = 0; k < 5; k++) sim.step(dt);
  const c = w.cars[0];
  let g = 0;
  while (w.mat[w.idx(2, g, 2)]) g++;
  const n = Math.round(depth / w.h), X0 = 2, X1 = 48, Z0 = 2, Z1 = 45;
  for (let x = X0; x <= X1; x++)
    for (let z = Z0; z <= Z1; z++)
      for (let y = g; y < g + 8; y++) {
        const i = w.idx(x, y, z);
        if (w.mat[i]) continue;
        if (x === X0 || x === X1 || z === Z0 || z === Z1) w.setVoxel(i, MAT.concrete, { variation: 0 });
        else if (y < g + n) w.setVoxel(i, MAT.water, { liquid: true, variation: 0 });
      }
  w.rebuildLists();
  const y0 = c.y, x0 = c.x;
  let rise = 0;
  for (let t = 0; t < 8; t += dt) {
    if (Math.abs(t - 3) < dt / 2) {
      rise = c.y - y0;
      for (let z = Z0 + 1; z < Z1; z++) for (let y = g; y < g + 8; y++) w.clearVoxel(w.idx(X1, y, z));
      w.rebuildLists();
    }
    sim.step(dt);
  }
  return { rise, dx: c.x - x0, c };
}

test('a parked car floats off in a metre of water (its hull\'s lift), and stays parked in 40 cm', () => {
  const deep = carInBasin(1);
  assert.ok(deep.rise > 0.2, `afloat in still water: lifted ${deep.rise.toFixed(2)} m`);
  assert.ok(deep.dx > 0.5, `carried off by the breach's flow ${deep.dx.toFixed(2)} m`);
  const shallow = carInBasin(0.4);
  assert.ok(Math.abs(shallow.rise) < 0.05, `on its wheels in 40 cm (${shallow.rise.toFixed(3)} m)`);
  assert.ok(Math.abs(shallow.dx) < 0.2, `not shoved (${shallow.dx.toFixed(2)} m)`);
});

test('the cost: the flood\'s steps and a still pond\'s looks within the step\'s budget', () => {
  // the flood: the channel's breach, the flow's own time a step (its stats), the best of rounds
  // (a loaded machine or the full suite in parallel only ever slows one: test/costBudget.js)
  let flood = Infinity;
  for (let r = 0; r < 12; r++) {
    const C = channel();
    C.breach();
    let sum = 0, n = 0;
    for (let s = 0; s < 30; s++) {
      C.sim.structure(C.dt);
      sum += stepVoxelFlow(C.sim, C.dt, C.sim.movers).last;
      n++;
    }
    flood = Math.min(flood, sum / n);
  }
  const floodBudget = budgetNow(2 * PARALLEL_SLACK);
  assert.ok(flood < floodBudget, `${flood.toFixed(2)} ms a step while ~600 columns run (budget ${floodBudget.toFixed(2)}: 2 × ${PARALLEL_SLACK} for the suite's parallel load)`);
  // a still pond 40 × 40 m, a metre deep (100 k water voxels): asleep, a look at its voxels every idleSurvey s
  const sim = createSimulation({ world: { size: [40, 1.5, 40], h: 0.25, ground: 'none' }, weather: { windSpeed: 0, rainRate: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  for (let x = 0; x < w.nx; x++)
    for (let z = 0; z < w.nz; z++) {
      w.setVoxel(w.idx(x, 0, z), MAT.concrete, { variation: 0 });
      for (let y = 1; y <= 4; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true, variation: 0 });
    }
  w.rebuildLists();
  sim.structure(0.2);
  const ks = sim.movers.slice();
  stepVoxelFlow(sim, 0.2, ks);
  assert.equal(w.voxelFlow.awake, false, 'a level pond sleeps');
  const look = costOf(() => {
    w.voxelFlow.sleepUntil = -Infinity;
    stepVoxelFlow(sim, 0.2, ks);
  }, { n: 8, rounds: 12 });
  const asleep = costOf(() => stepVoxelFlow(sim, 0.2, ks), { n: 100, rounds: 5 });
  const perStep = look * (0.2 / VOXEL_FLOW.idleSurvey) + asleep;
  const pondBudget = budgetNow(2.5 * PARALLEL_SLACK);
  assert.ok(perStep < pondBudget, `${look.toFixed(2)} ms a look, ${perStep.toFixed(2)} ms a step on average (budget ${pondBudget.toFixed(2)}: 2.5 × ${PARALLEL_SLACK} for the suite's parallel load)`);
  console.log(`# flood ${flood.toFixed(2)} ms/step; still pond 100k voxels: ${look.toFixed(2)} ms a look, ${asleep.toFixed(4)} ms asleep`);
});

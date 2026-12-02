import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { Simulation } from '../src/sim/simulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { quakePgv, mmiOf, groundShakeAt, cameraShake, stepShake } from '../src/sim/shake.js';
import { startQuake } from '../src/sim/quake.js';
import { stepNature, natureAction } from '../src/sim/nature.js';

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A field of soil (solid from the floor up to `top` voxels), h m voxels. */
function field(size, h, top, mat = MAT.soil) {
  const w = new World({ size, h });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) for (let y = 0; y <= top; y++) w.setVoxel(w.idx(x, y, z), mat);
  w.rebuildLists();
  w.time = 0;
  return w;
}
const run = (sim, secs, dt = 0.05) => {
  const w = sim.world;
  for (let t = 0; t < secs; t += dt) {
    w.time += dt;
    stepNature(sim, dt);
    stepShake(sim, dt);
  }
};

test('an earthquake shakes by its magnitude and the distance, more on soft ground', () => {
  assert.ok(quakePgv(7, 20) > 3 * quakePgv(6, 20), 'a magnitude more: several times the shaking');
  assert.ok(quakePgv(6, 10) > quakePgv(6, 40) * 5, 'it falls off with distance');
  assert.ok(Math.abs(mmiOf(43) - 8) < 0.1, 'VIII at ~43 cm/s (Wald 1999)');
  const w = field([40, 4, 40], 1, 0);
  // sand on one side
  for (let z = 0; z < 40; z++) for (let x = 30; x < 40; x++) w.setVoxel(w.idx(x, 0, z), MAT.desertSand);
  w.rebuildLists();
  const sim = { world: w, rand: rng(2) };
  const q = startQuake(sim, { magnitude: 6, epicentre: [20, 20], depth: 10, aftershocks: false });
  // before its waves arrive: nothing; then the P waves, then the S waves' strong phase
  assert.equal(groundShakeAt(w, [10, 0, 10]).ppv, 0, 'the waves take R / v to arrive');
  run(sim, 10 / 3.5 + 2);
  const soil = groundShakeAt(w, [10, 0, 10]).ppv, sand = groundShakeAt(w, [35, 0, 10]).ppv;
  assert.ok(soil > 50, `strong shaking (${soil.toFixed(0)} mm/s)`);
  assert.ok(sand > soil * 1.1, 'soft sand shakes more than soil');
  assert.equal(groundShakeAt(w, [10, 0, 10]).kind, 'quake');
  assert.ok(cameraShake(w, [10, 1.7, 10]) > 0.3, 'the camera shakes');
  // a weaker one, the same place: less
  const w2 = field([40, 4, 40], 1, 0);
  const s2 = { world: w2, rand: rng(2) };
  startQuake(s2, { magnitude: 4.5, epicentre: [20, 20], depth: 10, aftershocks: false });
  run(s2, 10 / 3.5 + 2);
  assert.ok(groundShakeAt(w2, [10, 0, 10]).ppv < soil / 5, 'an M 4.5 shakes far less');
  // it dies away and is gone
  run(sim, q.end - w.time + 1, 0.25);
  assert.equal(w.nature.quakes.length, 0);
  assert.equal(groundShakeAt(w, [10, 0, 10]).ppv, 0);
  assert.ok(w.events.some((e) => e.type === 'earthquake') && w.events.some((e) => e.type === 'earthquakeOver'));
});

test('a strong quake cracks the ground open and steep loose slopes slide', () => {
  const h = 0.5;
  const w = field([40, 12, 40], h, 3);
  // a steep mound of loose soil: 6 m high, its sides near vertical
  for (let z = 30; z < 50; z++) for (let x = 30; x < 50; x++) for (let y = 4; y < 16; y++) w.setVoxel(w.idx(x, y, z), MAT.soil);
  w.rebuildLists();
  const sim = { world: w, rand: rng(3) };
  const before = w.colTop.slice();
  const steep = (C) => {
    let m = 0;
    for (let z = 28; z < 52; z++) for (let x = 28; x < 52; x++) m = Math.max(m, C[x + w.nx * z] - C[x + 1 + w.nx * z], C[x + 1 + w.nx * z] - C[x + w.nx * z]);
    return m;
  };
  const q = startQuake(sim, { magnitude: 7, epicentre: [20, 20], depth: 6, aftershocks: false });
  assert.ok(q.peakMmi >= 8.5, `violent (MMI ${q.peakMmi.toFixed(1)})`);
  run(sim, 30, 0.1);
  assert.ok(q.opened > 10, `fissures opened (${q.opened} columns)`);
  // a fissure's column is lower than it was, the ground's shell kept under it (no hole)
  let lowered = 0;
  for (let c = 0; c < w.nx * w.nz; c++) if (w.colTop[c] < before[c]) lowered++;
  assert.ok(lowered > 10);
  assert.ok(q.slid > 20, `the mound's sides slid (${q.slid} voxels)`);
  assert.ok(steep(w.colTop) < steep(before), `its sides are gentler (${steep(before)} → ${steep(w.colTop)} voxels a step)`);
  assert.ok(w.events.some((e) => e.type === 'groundCracks') && w.events.some((e) => e.type === 'landslide'));
  // a gentle quake far off: nothing cracks or slides
  const w2 = field([40, 12, 40], h, 3);
  for (let z = 30; z < 50; z++) for (let x = 30; x < 50; x++) for (let y = 4; y < 16; y++) w2.setVoxel(w2.idx(x, y, z), MAT.soil);
  w2.rebuildLists();
  const s2 = { world: w2, rand: rng(3) };
  const q2 = startQuake(s2, { magnitude: 4.5, epicentre: [20, 20], depth: 15, aftershocks: false });
  run(s2, 20, 0.1);
  assert.equal(q2.opened, 0);
  assert.equal(q2.slid, 0);
});

test('a weak building crumbles in a quake, a strong one stands', () => {
  const w = new World({ size: [24, 14, 12], h: 0.5 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) for (let y = 0; y < 2; y++) w.setVoxel(w.idx(x, y, z), MAT.soil);
  const tower = (x0, mat) => {
    for (let y = 2; y < 22; y++)
      for (let z = 8; z < 14; z++)
        for (let x = x0; x < x0 + 6; x++) {
          const wall = x === x0 || x === x0 + 5 || z === 8 || z === 13 || y % 6 === 1;
          if (wall) w.setVoxel(w.idx(x, y, z), mat);
        }
  };
  tower(6, MAT.brick);
  tower(34, MAT.steel);
  const sim = new Simulation(w, defaultWeather());
  const count = (mat) => {
    let n = 0;
    for (let i = 0; i < w.N; i++) if (w.mat[i] === mat) n++;
    return n;
  };
  const brick0 = count(MAT.brick), steel0 = count(MAT.steel);
  const q = startQuake(sim, { magnitude: 6.5, epicentre: [12, 6], depth: 10, aftershocks: false });
  const end = w.time + 40;
  while (w.time < end) sim.step(sim.dt);
  const brick = count(MAT.brick), steel = count(MAT.steel);
  // (the brick on the ground counts too: what stands is what is still above its first floor)
  let standing = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === MAT.brick && Math.floor(i / w.nx) % w.ny >= 8) standing++;
  assert.ok(q.broken > brick0 * 0.2, `the brick cracked and crumbled (${q.broken} of ${brick0})`);
  assert.ok(standing < brick0 * 0.35, `the brick tower is down (${standing} voxels still up of ${brick0}, ${brick} left in all)`);
  assert.ok(steel >= steel0 * 0.97, `the steel tower stands (${steel} of ${steel0})`);
});

test('a quake has its aftershocks, and the Story action starts one', () => {
  const w = field([40, 4, 40], 1, 0);
  const sim = { world: w, rand: rng(4) };
  const [q] = natureAction(sim, { earthquake: { magnitude: 7, depth: 10 } });
  assert.equal(q.kind, 'quake');
  assert.ok(q.after.length >= 3, `aftershocks to come (${q.after.length})`);
  assert.ok(q.after[0].M <= 7 - 1.1, 'the largest ~1.2 under it (Båth)');
  run(sim, q.after[0].at - w.time + 1, 0.5);
  assert.ok(w.events.some((e) => e.type === 'aftershock'), 'the first aftershock came');
});

test('people stumble, take cover indoors and run out after', () => {
  const w = field([40, 12, 40], 0.5, 1);
  // a roof over one of them
  for (let z = 30; z < 50; z++) for (let x = 30; x < 50; x++) w.setVoxel(w.idx(x, 10, z), MAT.concrete);
  w.rebuildLists();
  const inside = { p: [20, 1, 20], name: 'in' }, outside = { p: [5, 1, 5], name: 'out' };
  w.enemies = [inside, outside];
  const sim = { world: w, rand: rng(5) };
  startQuake(sim, { magnitude: 7.2, epicentre: [20, 20], depth: 8, aftershocks: false });
  let covered = false, staggered = false;
  for (let t = 0; t < 40; t += 0.1) {
    w.time += 0.1;
    stepNature(sim, 0.1);
    covered ||= !!inside.coverQuake;
    staggered ||= !!(outside.staggered || outside.knockedDown);
  }
  assert.ok(covered, 'indoors he took cover while it shook');
  assert.ok(staggered, 'outdoors he stumbled or fell');
  assert.ok(inside.refuge && inside.refuge.why === 'quake', 'then he ran out into the open');
  assert.ok(Math.hypot(inside.refuge.p[0] - 20, inside.refuge.p[2] - 20) > 5);
});

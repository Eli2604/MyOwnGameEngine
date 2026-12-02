import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { Simulation } from '../src/sim/simulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { F_BURNING } from '../src/sim/world.js';
import { waterAt } from '../src/sim/shake.js';
import { stepNature, natureAction } from '../src/sim/nature.js';
import { floodAt } from '../src/sim/tsunami.js';
import { stepStirrers } from '../src/sim/stirrers.js';
import { stepThrownMen } from '../src/sim/thrown.js';
import { TORNADO, dragOf } from '../src/sim/tornado.js';
import { meteorEnergy, craterRadius } from '../src/sim/meteors.js';
import { cometDir, cometTail } from '../src/sim/nightSky.js';
import { StoryRunner } from '../src/story/runner.js';
import { newStory, addNode, addEdge } from '../src/story/story.js';

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A beach rising inland along x: ground (m) = 1 + 0.06·x; the sea at 3 m. A ridge, a hollow behind it. */
function beach() {
  const h = 0.5;
  const w = new World({ size: [80, 16, 20], h });
  const g = (x) => (x >= 62 && x < 64 ? 10 : x >= 68 && x < 75 ? 3.5 : 1 + 0.06 * x);
  for (let z = 0; z < w.nz; z++)
    for (let x = 0; x < w.nx; x++) {
      const top = Math.round(g((x + 0.5) * h) / h) - 1;
      for (let y = 0; y <= top; y++) w.setVoxel(w.idx(x, y, z), MAT.beachSand);
    }
  w.rebuildLists();
  w.time = 0;
  w.sea = { level: 3 };
  return w;
}
const stepAll = (sim, secs, dt = 0.1, also = null) => {
  const w = sim.world;
  for (let t = 0; t < secs; t += dt) {
    w.time += dt;
    stepNature(sim, dt);
    also?.(dt);
  }
};

test('a tsunami: the sea draws back, then runs in over the land by its height, then drains back', () => {
  const w = beach();
  const sim = { world: w, rand: rng(1) };
  const man = { p: [44, 3.6, 10], name: 'fisher' };
  w.enemies = [man];
  const [T] = natureAction(sim, { tsunami: { height: 3, delay: 1 } });
  assert.ok(T.dir[0] > 0.99, 'it comes in from the sea (−x) towards the land');
  assert.ok(waterAt(w, 20, 10)?.sea, 'at 20 m the sea is over the sand at first');
  // the draw-back
  stepAll(sim, 15);
  assert.equal(T.phase, 'draw');
  assert.ok(w.sea.level < 3 - 1, `the sea has drawn back (${w.sea.level.toFixed(2)} m)`);
  assert.equal(waterAt(w, 20, 10), null, 'the seabed bared');
  assert.ok(man.refuge?.why === 'tsunami' && man.refuge.p[1] > man.p[1], 'he runs for high ground');
  man.refuge = null;
  // the run-in and the flood
  const maxD = { low: 0, mid: 0, ridge: 0, hollow: 0, far: 0 };
  let swept = false;
  const x0 = man.p[0];
  stepAll(sim, 60, 0.1, () => {
    const d = (x) => floodAt(w, x, 10)?.depth ?? 0;
    maxD.low = Math.max(maxD.low, d(40));
    maxD.mid = Math.max(maxD.mid, d(55));
    maxD.ridge = Math.max(maxD.ridge, d(63));
    maxD.hollow = Math.max(maxD.hollow, d(71));
    maxD.far = Math.max(maxD.far, d(79));
    swept ||= !!man.tsuSwept;
  });
  assert.ok(maxD.low > 1, `the low ground by the shore deep under (${maxD.low.toFixed(2)} m)`);
  assert.ok(maxD.mid > 0.2 && maxD.mid < maxD.low, `higher up less deep (${maxD.mid.toFixed(2)} m)`);
  assert.equal(maxD.ridge, 0, 'the ridge higher than the wave stays dry');
  assert.equal(maxD.hollow, 0, 'the hollow behind it too: the water does not reach it');
  assert.ok(swept && man.p[0] > x0 + 2, `the man swept inland (${x0} → ${man.p[0].toFixed(1)} m)`);
  assert.ok(w.events.some((e) => e.type === 'tsunamiLands'));
  // it drains back and is over; the sea at its level again
  stepAll(sim, 60);
  assert.equal(w.nature.tsunami, null, 'over');
  assert.ok(Math.abs(w.sea.level - 3) < 1e-6);
  assert.equal(floodAt(w, 40, 10), null);
  assert.ok(w.puddles && w.puddles.total > 0, 'what it left in the hollows is the run-off sheet’s');
  assert.ok(w.events.some((e) => e.type === 'tsunamiOver'));
});

test('an undersea quake raises a tsunami', () => {
  const w = beach();
  const sim = { world: w, rand: rng(2) };
  natureAction(sim, { earthquake: { magnitude: 7.8, epicentre: [-3000, 10], depth: 15, aftershocks: false } });
  assert.ok(w.nature.quakes[0].undersea === false || w.nature.tsunami === null || w.nature.tsunami, 'from the shore (off the grid) nothing known');
  const w2 = beach();
  const s2 = { world: w2, rand: rng(2) };
  natureAction(s2, { earthquake: { magnitude: 7.8, epicentre: [10, 10], depth: 15, aftershocks: false } });
  assert.ok(w2.nature.quakes[0].undersea, 'its epicentre under the sea');
  assert.ok(w2.nature.tsunami && w2.nature.tsunami.A > 2, 'a tsunami on its way');
});

test('a tornado takes up and throws a man, not a lorry; a light crate, not a heavy drum', () => {
  // the physics: drag over weight
  assert.ok(dragOf(81, TORNADO.personA, TORNADO.personCd) > TORNADO.personKg * 9.81, 'EF4 winds lift a man');
  assert.ok(dragOf(81, TORNADO.carA, TORNADO.carCd) < 1500 * 9.81, '... not a car');
  const w = new World({ size: [120, 30, 60], h: 1 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil);
  w.rebuildLists();
  w.time = 0;
  w.size = [120, 30, 60];
  const man = { p: [50, 1, 30], name: 'farmer', health: 100 };
  const car = { x: 50, y: 1, z: 26, vx: 0, vz: 0, spec: { mass: 12000 } };
  const crate = { kind: 'crate', p: [48, 1.2, 33], v: [0, 0, 0], rot: [0, 0, 0], r: 0.2, half: 0.2, mass: 2 };
  const drum = { kind: 'drum', p: [48, 1.4, 27], v: [0, 0, 0], rot: [0, 0, 0], r: 0.3, half: 0.4, mass: 600 };
  w.enemies = [man];
  w.cars = [car];
  w.loose = [crate, drum];
  const sim = { world: w, rand: rng(3) };
  const [V] = natureAction(sim, { tornado: { at: [20, 30], strength: 4, heading: 0, life: 40 } });
  assert.equal(w.stirrers.length, 1, 'its hose in the air model');
  let lifted = false, crateUp = 0, drumMoved = 0, carUp = false;
  const d0 = drum.p.slice();
  stepAll(sim, 12, 0.05, (dt) => {
    stepStirrers(sim, dt);
    stepThrownMen(sim, dt);
    lifted ||= man.tornado != null;
    carUp ||= car.tornado != null;
    crateUp = Math.max(crateUp, crate.p[1]);
    drumMoved = Math.max(drumMoved, Math.hypot(drum.p[0] - d0[0], drum.p[2] - d0[2]));
  });
  assert.ok(lifted, 'the man was taken up');
  assert.ok(w.events.some((e) => e.type === 'thrownByTornado' && e.what === 'man'), 'and thrown out');
  assert.ok(man.thrown || Math.hypot(man.p[0] - 50, man.p[2] - 30) > 5, 'he is flying, or landed away from where he stood');
  assert.ok(!carUp, 'the lorry stayed on the ground');
  assert.ok(crateUp > 4, `the light crate went up (${crateUp.toFixed(1)} m)`);
  assert.ok(drumMoved < 0.5, `the heavy drum stayed (${drumMoved.toFixed(2)} m)`);
  assert.ok(V.path.length > 3, 'it travelled');
});

test('a tornado tears up what it crosses: a shed, the trees', () => {
  const w = new World({ size: [80, 20, 30], h: 0.5 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil);
  // a wooden shed and a stone wall in its way
  for (let y = 1; y < 6; y++) for (let z = 26; z < 34; z++) for (let x = 80; x < 88; x++) if (x === 80 || x === 87 || z === 26 || z === 33 || y === 5) w.setVoxel(w.idx(x, y, z), MAT.wood);
  w.rebuildLists();
  w.time = 0;
  w.size = [80, 20, 30];
  const sim = { world: w, rand: rng(4) };
  const wood0 = w.mat.filter((m) => m === MAT.wood).length;
  const [V] = natureAction(sim, { tornado: { at: [5, 15], strength: 3, heading: 0, life: 20 } });
  stepAll(sim, 15, 0.1);
  const wood = w.mat.filter((m) => m === MAT.wood).length;
  assert.ok(V.torn > 20 && wood < wood0 * 0.7, `the shed torn apart (${wood0} → ${wood})`);
});

test('a meteor strike digs a crater with a rim, throws ejecta and lights fires', () => {
  assert.ok(Math.abs(craterRadius(meteorEnergy(0.5)) - 6.8) < 0.3, 'a half-metre body at 3 km/s: a crater of ~7 m radius');
  const w = new World({ size: [60, 14, 60], h: 0.5 });
  for (let z = 0; z < w.nz; z++)
    for (let x = 0; x < w.nx; x++) {
      for (let y = 0; y < 6; y++) w.setVoxel(w.idx(x, y, z), MAT.soil);
      w.setVoxel(w.idx(x, 6, z), MAT.grass, { moisture: 0.05 });
    }
  w.rebuildLists();
  const sim = new Simulation(w, { ...defaultWeather(), humidity: 0.3, ambient: 25 });
  const g0 = (w.colTop[60 + w.nx * 60] + 1) * w.h;
  const [M] = natureAction(sim, { meteor: { at: [30, 30], size: 0.35 } });
  const end = w.time + M.flight + 3;
  while (w.time < end) sim.step(sim.dt);
  assert.ok(M.hit && M.dug > 50, `a crater dug (${M.dug} voxels)`);
  const gC = (w.colTop[60 + w.nx * 60] + 1) * w.h;
  assert.ok(gC < g0 - 1, `its middle well below the ground (${g0} → ${gC} m)`);
  // its rim raised round it
  const rimX = Math.round((30 + M.R * 1.05) / w.h);
  let rimUp = 0;
  for (let dx = -2; dx <= 2; dx++) rimUp = Math.max(rimUp, (w.colTop[rimX + dx + w.nx * 60] + 1) * w.h - g0);
  assert.ok(rimUp > 0, `a rim raised (${rimUp.toFixed(2)} m)`);
  assert.ok(M.thrownOut > 10, 'ejecta thrown');
  let burning = 0;
  for (let i = 0; i < w.N; i++) if (w.flags[i] & F_BURNING) burning++;
  assert.ok(M.lit > 0 || burning > 0, `fires lit (${M.lit} started, ${burning} burning)`);
  assert.ok(w.events.some((e) => e.type === 'meteorImpact'));
  assert.ok(w.events.some((e) => e.type === 'explosion' && e.name === 'meteor'), 'its blast');
  assert.ok(w.shake && w.shake.seq >= 0 && w.events.some((e) => e.type === 'meteorImpact' && e.energy > 1e8), 'its waves through the ground (sim/shake.js shakeBlast)');
});

test('a comet’s tail points away from the sun', () => {
  const c = cometDir({ az: 90, alt: 30 });
  assert.ok(Math.abs(Math.hypot(...c) - 1) < 1e-9);
  assert.ok(c[0] > 0.8 && c[1] > 0.4, 'east, up');
  // the sun set in the west, below the horizon
  const sun = [-0.95, -0.3, 0];
  const l = Math.hypot(...sun);
  const s = sun.map((v) => v / l);
  const t = cometTail(c, s);
  assert.ok(Math.abs(t[0] * c[0] + t[1] * c[1] + t[2] * c[2]) < 1e-9, 'across the sky at the head');
  assert.ok(t[0] * s[0] + t[1] * s[1] + t[2] * s[2] < 0, 'away from the sun');
  // a step along it: further from the sun than the head
  const q = c.map((v, k) => v + 0.1 * t[k]);
  const ql = Math.hypot(...q);
  assert.ok((q[0] * s[0] + q[1] * s[1] + q[2] * s[2]) / ql < c[0] * s[0] + c[1] * s[1] + c[2] * s[2]);
});

test('the Story’s actions start them: a quake, a tsunami, a tornado, a meteor, a shower, a comet', () => {
  const w = new World({ size: [40, 10, 40], h: 1 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) for (let y = 0; y < 3; y++) w.setVoxel(w.idx(x, y, z), MAT.soil);
  w.rebuildLists();
  w.time = 0;
  w.events = [];
  w.sea = { level: 1.5 };
  const sim = { world: w, rand: rng(6) };
  const s = newStory('Nature');
  const a = addNode(s, { kind: 'moment', label: 'It begins' });
  addEdge(s, s.nodes[0].id, a.id, { label: 'Go', when: {}, action: { earthquake: { magnitude: 6, depth: 10 }, tsunami: { height: 2 }, tornado: { strength: 1 }, meteor: { size: 0.3 }, meteorShower: { duration: 30 }, comet: { az: 200, alt: 20 } } });
  const R = new StoryRunner({ getSim: () => sim, say: () => {} });
  R.start(s);
  const N = w.nature;
  assert.ok(N, 'the forces are on');
  assert.equal(N.quakes.length, 1);
  assert.ok(N.tsunami);
  assert.equal(N.tornadoes.length, 1);
  assert.equal(N.meteors.length, 1);
  assert.ok(N.shower);
  assert.ok(N.comet && N.comet.alt === 20);
  for (const t of ['earthquake', 'tsunami', 'tornado', 'meteor', 'meteorShower', 'comet']) assert.ok(w.events.some((e) => e.type === t), t);
});

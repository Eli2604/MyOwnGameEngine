import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudLayer, cloudTarget, newCloudLife, stepCloudLife, cloudStage, cloudDensity, cloudField, rainShaftAt, rainShaftParams, stormCoreNear, CLOUD_LIFE } from '../src/sim/clouds.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { windAt } from '../src/sim/wind.js';
import { windSamples, arrowShapes, streamlines, streamShapes, windColor, windLegend, WIND_RAMP } from '../src/editor/windMap.js';
import { scatter, FORESTS } from '../src/models/vegetation.js';
import { TREE_KINDS, grownSize } from '../src/sim/treeKinds.js';
// (the tree: its model file, its build models/tree.js's treeBuild; FEAT-490 WP-AUDITPORT4)
import { MODELS } from '../src/models/index.js';
const tree = MODELS.tree;
import { treeGroup } from '../src/editor/topoMap.js';
import { PHENOLOGY } from '../src/sim/foliage.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';

/**
 * PLAN3 DE: the clouds by the weather (forming, growing and merging from cumulus to cumulonimbus,
 * darkening, rain shafts, lightning in their cores), the wind on the Terrain editor's map, bamboo.
 */

// a humid summer afternoon turning to a thunderstorm
const STORM = { humidity: 0.9, ambient: 27, sunshine: 0.6, rain: 25, lightning: 3, windSpeed: 9, windDir: 0 };
const FAIR = { humidity: 0.45, ambient: 24, sunshine: 1, windSpeed: 3 };

test('the clouds grow with the weather: fair cumulus to congestus to cumulonimbus, merging, deepening, darkening', () => {
  const life = newCloudLife(FAIR);
  const fair = cloudLayer(FAIR, 0, life);
  assert.equal(cloudStage(life), 'cumulus');
  assert.equal(fair.merge, 0, 'small heaps, apart');
  const seen = [];
  let last = fair;
  for (let t = 0; t <= 1800; t += 30) {
    stepCloudLife(life, STORM, 30);
    const L = cloudLayer(STORM, t, life);
    // (never jumps: each half minute a little more)
    assert.ok(L.thick >= last.thick - 1e-6 && L.dark >= last.dark - 1e-6 && L.merge >= last.merge - 1e-9 && L.base <= last.base + 1e-6, `grows steadily at ${t} s`);
    last = L;
    if (seen.at(-1) !== cloudStage(life)) seen.push(cloudStage(life));
  }
  assert.deepEqual(seen, ['cumulus', 'congestus', 'cumulonimbus'], 'through the stages in order');
  assert.ok(last.thick > 5 * fair.thick, `towering: ${fair.thick.toFixed(0)} → ${last.thick.toFixed(0)} m deep`);
  assert.ok(last.dark > fair.dark + 0.4, 'darker as it thickens');
  assert.ok(last.merge > 0.95, 'the heaps run together into one mass');
  assert.ok(last.cover > 0.9 && last.base < fair.base - 300);
  // (the steady state is the weather's own: a scene starts with its sky grown)
  assert.ok(Math.abs(last.thick - cloudLayer(STORM).thick) < 30);
  // it rains itself out more slowly than it built
  const up = newCloudLife(FAIR), down = newCloudLife(STORM);
  stepCloudLife(up, STORM, CLOUD_LIFE.grow);
  stepCloudLife(down, FAIR, CLOUD_LIFE.grow);
  assert.ok(1 - up.growth < down.growth - cloudTarget(FAIR).growth, 'decay slower than growth');
  // the sky's clock running fast: the clouds keep pace with the light
  const fast = newCloudLife(FAIR);
  stepCloudLife(fast, { ...STORM, clock: 'running', timeSpeed: 60 }, 30);
  assert.equal(cloudStage(fast), 'cumulonimbus');
});

test('clouds form with the humidity (dry air: a few; moist: more, heaped higher); steady rain from a sheet', () => {
  const dry = cloudTarget({ humidity: 0.3, ambient: 20 }), moist = cloudTarget({ humidity: 0.85, ambient: 20 }), sat = cloudTarget({ humidity: 0.97, ambient: 20 });
  assert.ok(dry.cover < 0.2 && moist.cover > dry.cover + 0.2 && sat.cover > moist.cover, `cover ${dry.cover.toFixed(2)} → ${moist.cover.toFixed(2)} → ${sat.cover.toFixed(2)}`);
  assert.ok(moist.growth > dry.growth + 0.2, 'heaped higher in moist, warm air');
  assert.ok(cloudTarget({ humidity: 0.85, ambient: 2 }).growth < moist.growth / 3, 'little convection in cold air');
  assert.equal(cloudTarget({ rain: 3, ambient: 8, humidity: 0.6 }).sheet, 1, 'steady rain: nimbostratus');
  assert.ok(cloudTarget({ rain: 3, ambient: 28, humidity: 0.92 }).sheet < 0.5, 'warm, moist: showers from heaps');
  assert.equal(cloudTarget({ cloudKind: 'storm' }).growth, 1, 'a storm called grows into one');
  assert.equal(cloudTarget({ clouds: 0.2, humidity: 1 }).cover, 0.2, 'the cover as set');
});

test('rain shafts: under the cores only, leaning downwind, short of the ground in dry air; none without rain', () => {
  const L = cloudLayer(STORM, 0);
  assert.deepEqual(rainShaftParams(cloudLayer(FAIR)), [0, 0, 0, 0], 'no rain, no shafts');
  let n = 0, wet = 0, inCloud = 0;
  for (let x = 0; x < 30000; x += 131)
    for (let z = 0; z < 30000; z += 127) {
      n++;
      const s = rainShaftAt(L, x, 100, z);
      if (s > 0.2) {
        wet++;
        // (it rains out of the cloud over it, from its thickest)
        const b = L.base - 100;
        if (cloudDensity(L, x - L.lean[0] * b, z - L.lean[1] * b) > 0.9) inCloud++;
      }
    }
  assert.ok(wet / n > 0.15 && wet / n < 0.7, `shafts under part of the sky (${(wet / n).toFixed(2)})`);
  assert.equal(inCloud, wet, 'every shaft under the thick of a cloud');
  // leaning: the shaft at the ground is downwind (+x) of where it leaves the base
  assert.ok(L.lean[0] > 1 && Math.abs(L.lean[1]) < 1e-9, 'a 9 m/s wind: ~1.3 m along for each m fallen');
  let x0 = -1;
  for (let x = 0; x < 30000 && x0 < 0; x += 23) if (rainShaftAt(L, x, L.base - 10, 500) > 0.3 && rainShaftAt(L, x - 40, L.base - 10, 500) < 0.05) x0 = x;
  assert.ok(x0 > 0, 'a shaft edge under the base');
  assert.ok(rainShaftAt(L, x0 + L.lean[0] * (L.base - 20), 10, 500) > 0.25, 'the same shaft further downwind near the ground');
  // virga: light rain into dry air dries before the ground
  const V = cloudLayer({ rain: 1.5, humidity: 0.3, ambient: 28, clouds: 0.8, cloudKind: 'cumulus' });
  assert.ok(V.virga > 0.5);
  let high = 0, low = 0;
  for (let x = 0; x < 20000; x += 97) (high += rainShaftAt(V, x, V.base * 0.95, 300) > 0 ? 1 : 0), (low += rainShaftAt(V, x, 20, 300) > 0 ? 1 : 0);
  assert.ok(high > 0 && low === 0, `virga: ${high} under the base, none at the ground`);
});

test('lightning flashes inside the cores: the deepest of the places looked at', () => {
  const L = cloudLayer(STORM, 0);
  let s = 7;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const mean = Array.from({ length: 200 }, () => cloudField(L, rand() * 3000, rand() * 3000)).reduce((a, b) => a + b, 0) / 200;
  for (let k = 0; k < 10; k++) {
    const c = stormCoreNear(L, 0, 0, 300, 2500, rand);
    const r = Math.hypot(c[0], c[1]);
    assert.ok(r >= 299 && r <= 2501 && c[2] > mean, 'in range, deeper in the cloud than the mean');
  }
});

test('the simulation grows its clouds as the weather changes', () => {
  const sim = createSimulation({ world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, weather: { ...FAIR }, noFire: true });
  sim.advance(1, 1e9);
  assert.equal(cloudStage(sim.cloudLife), 'cumulus');
  Object.assign(sim.weather, STORM, { lightning: 0 });
  const g0 = sim.cloudLife.growth;
  // (a few minutes of its time: big steps, the world small)
  for (let k = 0; k < 6; k++) stepCloudLife(sim.cloudLife, sim.weather, 60);
  assert.ok(sim.cloudLife.growth > g0 + 0.3, 'grown');
  const t0 = performance.now();
  for (let k = 0; k < 10000; k++) stepCloudLife(sim.cloudLife, sim.weather, 0.05);
  const us = ((performance.now() - t0) / 10000) * 1000;
  assert.ok(us < 20, `a step's cost: ${us.toFixed(2)} µs`);
});

/* ---------------- the wind on the map ---------------- */
const windSim = (W) => createSimulation({ world: { size: [30, 8, 30], h: 0.25, ground: 'soil' }, weather: { ambient: 15, windSpeed: 8, windDir: 90, ...W }, noFire: true });

test('the wind on the map: arrows along the wind, longer and warmer-coloured where it is stronger', () => {
  const sim = windSim();
  sim.advance(2, 1e9);
  const o = { width: 24, depth: 24, spacing: 3, above: 2, toWorld: (x, y, z) => [x + 15, y, z + 15] };
  const t0 = performance.now();
  const S = windSamples(sim, o);
  const ms = performance.now() - t0;
  assert.ok(S.pts.length === 64, `${S.pts.length} arrows`);
  assert.ok(ms < 50, `sampled in ${ms.toFixed(1)} ms`);
  // the wind towards +z (90°): the arrows point that way
  const mean = S.pts.reduce((m, q) => [m[0] + q.v[0], m[1] + q.v[2]], [0, 0]);
  assert.ok(mean[1] > 5 * Math.abs(mean[0]), `towards +z (${mean.map((v) => v.toFixed(1))})`);
  assert.ok(S.max > 4 && S.max < 14, `about the weather's 8 m/s (${S.max.toFixed(1)})`);
  const A = arrowShapes(S, { flat: true });
  assert.equal(A.tris.length, S.pts.length * 27, 'a shaft (two triangles) and a head each');
  // each from upwind to downwind, the head's tip at the downwind end
  for (let k = 0; k < A.tris.length; k += 27) assert.ok(A.tris[k + 20] > A.tris[k + 2]);
  // the colours: calm blue, a gale red
  assert.ok(windColor(0)[2] > windColor(0)[0] && windColor(22)[0] > 0.9 && windColor(22)[2] < 0.3);
  assert.ok(windLegend(10).length >= 4 && windLegend(10).length < WIND_RAMP.length);
  // tilted (the 3D view): the arrows follow the air's rise and fall
  const A3 = arrowShapes({ pts: [{ p: [0, 2, 0], v: [3, 3, 0], speed: Math.hypot(3, 3) }], max: 5, cell: 2 }, { flat: false });
  assert.ok(A3.tris[19] > A3.tris[1], 'rising');
  // outside the air's grid: the weather's wind by its height (stronger up)
  const lo = windAt(sim, 500, 1, 500), hi = windAt(sim, 500, 20, 500);
  assert.ok(hi.speed > lo.speed && Math.abs(lo.vz) > 10 * Math.abs(lo.vx));
});

test('streamlines follow the wind round what stands in it', () => {
  const sim = windSim({ windDir: 0 });
  sim.advance(2, 1e9);
  const t0 = performance.now();
  const lines = streamlines(sim, { width: 24, depth: 24, seedEvery: 6, step: 1, steps: 30, above: 2, toWorld: (x, y, z) => [x + 15, y, z + 15], toLocal: (x, y, z) => [x - 15, y, z - 15] });
  const ms = performance.now() - t0;
  assert.ok(lines.length >= 8, `${lines.length} lines`);
  assert.ok(ms < 400, `traced in ${ms.toFixed(0)} ms`);
  for (const L of lines) {
    const a = L.pts[0], b = L.pts.at(-1);
    assert.ok(b[0] - a[0] > 2 * Math.abs(b[2] - a[2]), 'downwind is +x');
  }
  const S = streamShapes(lines);
  assert.ok(S.lines.length > 0 && S.tris.length === lines.length * 9);
  // a turned terrain: its own frame, the wind still the world's
  const c = Math.SQRT1_2;
  const turned = streamlines(sim, { width: 12, depth: 12, seedEvery: 6, steps: 10, toWorld: (x, y, z) => [15 + c * x - c * z, y, 15 + c * x + c * z], toLocal: (x, y, z) => [c * (x - 15) + c * (z - 15), y, -c * (x - 15) + c * (z - 15)] });
  for (const L of turned) assert.ok(L.pts.at(-1)[0] - L.pts[0][0] > 2 * Math.abs(L.pts.at(-1)[2] - L.pts[0][2]), 'still downwind in the world');
});

/* ---------------- bamboo ---------------- */
const params = (o) => ({ ...Object.fromEntries(Object.entries(tree.params).map(([k, v]) => [k, v.value])), ...o });

test('a bamboo clump: jointed, hollow culms, branches from the upper nodes, sprays of leaves', () => {
  let s = 3;
  const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const b = tree.build(params({ species: 'bamboo', height: 12, crownRadius: 1.8, trunkRadius: 0.05, branches: 9, deadBranches: 0 }), { h: 0.2, rng });
  const sk = b.tree.skeleton;
  const culms = sk.filter((g) => g.culm);
  assert.equal(b.tree.species, 'bamboo');
  assert.ok(culms.length >= 9 * 8, `${culms.length} culm segments (three internodes each)`);
  // nine culms rising from a small clump, up to its height
  const feet = culms.filter((g) => g.a[1] === 0);
  assert.equal(feet.length, 9);
  for (const g of feet) assert.ok(Math.hypot(g.a[0], g.a[2]) < 0.6, 'from one clump');
  const top = Math.max(...culms.map((g) => g.b[1]));
  assert.ok(top > 9 && top <= 12, `${top.toFixed(1)} m tall`);
  // the internodes longer at mid height than at the foot; the culm thinner up top
  const lens = (g) => Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]);
  const low = culms.filter((g) => g.a[1] < 1), mid = culms.filter((g) => g.a[1] > 4 && g.a[1] < 7);
  assert.ok(mid.reduce((a, g) => a + lens(g), 0) / mid.length > 1.4 * (low.reduce((a, g) => a + lens(g), 0) / low.length));
  assert.ok(Math.min(...low.map((g) => g.r)) > Math.max(...culms.filter((g) => g.a[1] > 9).map((g) => g.r)));
  // hollow: less wood than a solid stem of its size
  const wood = b.prims.filter((p) => p.material === 'willow' && p.r > 0.02);
  assert.ok(wood.every((p) => p.density < 0.3), 'hollow culms');
  // branches only from the upper part, and leaves on them
  const br = sk.filter((g) => !g.culm);
  assert.ok(br.length > 30 && br.every((g) => g.a[1] > 0.3 * 9), `${br.length} branches from the upper nodes`);
  assert.ok(b.prims.filter((p) => p.material === 'leaves').length > br.length, 'leaf sprays');
  assert.ok(b.ignite);
  // the kind: evergreen, quick-growing, in the map's legend, a forest of its own
  assert.ok(PHENOLOGY.bamboo.evergreen);
  assert.ok(grownSize('bamboo', 8).height > 10 && grownSize('bamboo', 1).height > 4, 'full height within a few years');
  assert.equal(treeGroup('bamboo'), 'bamboo');
  assert.equal(TREE_KINDS.bamboo.render, 'bamboo');
  const grove = scatter(FORESTS.bamboo, () => true, [0, 0, 20, 20], (x, z) => ({ x, z })).filter((o) => o.type === 'tree');
  const clumps = grove.filter((o) => o.params.species === 'bamboo');
  assert.ok(clumps.length >= 40 && clumps.length > 0.8 * grove.length, `${clumps.length} clumps on 400 m²`);
});

test('a bamboo grove burns: lit in its leaves, the fire runs through the clumps, charring the culms', () => {
  const objects = [0, 1, 2].map((k) => ({ type: 'tree', params: { species: 'bamboo', height: 8, crownRadius: 1.4, trunkRadius: 0.05, branches: 6, seed: k + 1, deadBranches: 1 }, x: 3 + k * 1.5, z: 4 }));
  const sim = createSimulation({ world: { size: [10, 10, 8], h: 0.2, ground: 'soil' }, weather: { ambient: 28, humidity: 0.25, windSpeed: 2 }, objects });
  const w = sim.world;
  assert.equal(w.trees.length, 3);
  // (a dry spell: the leaves and the culms dried)
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.trees.some((t) => t.owner === w.owner[i])) w.moist[i] = Math.min(w.moist[i], 0.1);
  }
  const lit = sim.ignite([3, 4.5, 4], 1);
  assert.ok(lit > 0, 'caught');
  sim.advance(12, 1e9);
  let burning = 0, burnt = 0, culms = 0, far = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (!w.trees.some((t) => t.owner === w.owner[i])) continue;
    if (w.flags[i] & F_BURNING) burning++;
    if (w.char[i] > 0.3) burnt++;
    if (w.char[i] > 0.3 && MATERIALS[w.mat[i]].name === 'willow') culms++;
    if (w.char[i] > 0.3 && w.coords(i)[0] * w.h > 5.5) far++;
  }
  assert.ok(burning > 200 && burnt > 500, `the clumps burn (${burning} burning, ${burnt} charred)`);
  assert.ok(culms > 20, `${culms} culm voxels charred`);
  assert.ok(far > 20, `to the third clump (${far})`);
});

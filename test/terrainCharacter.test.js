import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation, buildWorld } from '../src/sim/createSimulation.js';
import { buildScene } from '../src/models/voxelizer.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { SURFACES, SURFACE_KEYS, newArea, terrainField } from '../src/world/gen/terrain/terrain.js';
import { LAVA_AT, duneProfile } from '../src/world/gen/terrain/terrainCharacter.js';
import { scatter, FORESTS, VEG_MIXES, SHRUB_MIXES } from '../src/models/vegetation.js';
import { TREE_KINDS } from '../src/sim/treeKinds.js';
// (the tree: its model file, its build models/tree.js's treeBuild; FEAT-490 WP-AUDITPORT4)
const tree = MODELS.tree;
import { topoGrid, contourLines, legendItems, treeGroup } from '../src/editor/topoMap.js';
import { takeOverGround } from '../src/world/gen/terrain/groundTakeover.js';
import { flattenObjects } from '../src/models/composite.js';
import { regroundTerrain, changedBox } from '../src/world/gen/terrain/terrainRebuild.js';
import { sandThreshold } from '../src/sim/sand.js';

import { F_ANCHOR } from '../src/sim/world.js';
import { layerFor, encodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { groundSampler } from '../src/editor/terrainMode.js';

/**
 * The Terrain editor, more (PLAN3 CW): the topographic map's contours, areas with a character
 * (volcanic, eternal snow, boulder fields), the forests, the new grounds, saved and rebuilt.
 */
const H = 0.2;
const scene = (areas, extra = {}, params = {}) => ({
  world: { size: [24, 8, 24], h: H },
  weather: { ambient: 15, windSpeed: 0, rain: 0 },
  noFire: true,
  objects: [{ type: 'terrain', x: 12, z: 12, params: { width: 24, depth: 24, base: 1, surface: 'grass', areas, ...params } }],
  ...extra,
});
/** The top voxel (and the one under it) of the world column at terrain point (x, z), optionally under the water. */
function column(world, x, z, skipWater = false) {
  const cx = Math.floor((x + 12) / H), cz = Math.floor((z + 12) / H);
  for (let y = world.ny - 1; y > 0; y--) {
    const i = world.idx(cx, y, cz);
    const m = world.mat[i];
    if (m && !(skipWater && m === MAT.water)) return { y, i, mat: MATERIALS[m].name, below: MATERIALS[world.mat[i - world.nx]].name };
  }
  return { y: 0, i: -1, mat: 'air' };
}

test('the topographic map: contour lines lie at their heights, every fifth an index contour', () => {
  // a slope rising 0.37 m a metre along x, and a dome on it
  const nx = 40, nz = 30, cell = 0.5;
  const G = { nx, nz, cell, x0: -10, z0: -7.5, H: new Float32Array(nx * nz) };
  const f = (x, z) => 2 + 0.37 * (x + 10) + 3 * Math.exp(-((x - 2) ** 2 + z * z) / 8);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) G.H[i + nx * k] = f(G.x0 + i * cell, G.z0 + k * cell);
  const lines = contourLines(G, 1);
  assert.ok(lines.length >= 7, `${lines.length} levels`);
  // each end of each segment: the grid's bilinear height there is the level
  const bil = (x, z) => {
    const fx = (x - G.x0) / cell, fz = (z - G.z0) / cell;
    const i = Math.min(nx - 2, Math.floor(fx)), k = Math.min(nz - 2, Math.floor(fz));
    const tx = fx - i, tz = fz - k;
    const g = (a, b) => G.H[a + nx * b];
    // (on a cell's edge one of tx, tz is 0 or 1: the interpolation along that edge, exact)
    return (g(i, k) * (1 - tx) + g(i + 1, k) * tx) * (1 - tz) + (g(i, k + 1) * (1 - tx) + g(i + 1, k + 1) * tx) * tz;
  };
  let n = 0, worst = 0;
  for (const L of lines) {
    assert.equal(L.index, Math.round(L.level) % 5 === 0, `level ${L.level}: index every fifth`);
    for (let s = 0; s < L.seg.length; s += 2) {
      worst = Math.max(worst, Math.abs(bil(L.seg[s], L.seg[s + 1]) - L.level));
      n++;
    }
  }
  assert.ok(n > 200, `${n} points`);
  assert.ok(worst < 1e-4, `the lines at their levels (worst ${worst.toExponential(2)} m)`);
  // a finer interval: more levels; none outside the range
  const fine = contourLines(G, 0.25);
  assert.ok(fine.length > lines.length * 3);
  const lo = Math.min(...G.H), hi = Math.max(...G.H);
  assert.ok(fine.every((L) => L.level >= lo && L.level <= hi));
  // a terrain's field as the map's grid, the legend of what is there
  const F = terrainField(resolveParams(MODELS.terrain, { width: 20, depth: 20, areas: [newArea({ x: 0, z: 0, width: 8, depth: 8, height: 3, slope: 3, surface: 'rock' }), newArea({ x: 6, z: 6, width: 4, depth: 4, surface: 'whiteSand', height: 0, slope: 0 })] }), H);
  const T = topoGrid(F);
  assert.ok(Math.abs(T.max - 4) < 0.01 && Math.abs(T.min - 1) < 0.01, `heights ${T.min}..${T.max}`);
  const leg = legendItems(T, 'materials', SURFACE_KEYS, ['spruce', 'oak', 'palm', 'fern']).map(([, l]) => l);
  for (const l of ['Grass', 'Rock', 'White sand', 'Needle trees', 'Broadleaf trees', 'Jungle and palms', 'Undergrowth (shrubs, ferns)']) assert.ok(leg.includes(l), `the legend has ${l}: ${leg}`);
  assert.equal(treeGroup('fir'), 'needle');
  assert.equal(treeGroup('jungleGiant'), 'jungle');
});

test('each new ground lays its material: sands, pebbles (loose), desert dunes, a beach into the water, sea grass, kelp, coral, seaweed, a hot spring, a glacier', () => {
  const at = { whiteSand: [-8, -8], blackSand: [-2, -8], pebbles: [4, -8], desert: [-8, -2], beach: [-2, -2], seagrass: [4, -2], kelp: [-8, 4], coral: [-2, 4], seaweed: [4, 4], hotSpring: [8, 8], glacier: [9, -2], hotGround: [-8, 9] };
  const wet = new Set(['beach', 'seagrass', 'kelp', 'coral', 'seaweed', 'hotSpring']);
  const areas = Object.entries(at).map(([s, [x, z]]) => newArea({ name: s, shape: 'rectangle', x, z, width: 4.4, depth: 4.4, height: wet.has(s) ? -2 : 0, slope: 0, surface: s, level: -0.2, dunes: 1.5, beachDrop: 1 }));
  const { world: w } = buildScene(scene(areas, {}, { base: 3 }));
  const want = { whiteSand: 'whiteSand', blackSand: 'blackSand', pebbles: 'pebbles', desert: 'desertSand', beach: 'beachSand', seagrass: 'seagrass', kelp: 'hillRock', coral: 'coral', seaweed: 'seaweed', hotSpring: 'sinter', glacier: 'glacierIce', hotGround: 'tephra' };
  for (const [s, [x, z]] of Object.entries(at)) {
    const top = column(w, x, z, true);
    assert.equal(top.mat, want[s], `${s}: ${top.mat} on top (${top.below} under it)`);
    if (wet.has(s) && s !== 'beach') assert.equal(column(w, x, z).mat, 'water', `${s}: under water`);
    assert.ok(SURFACES[s].label, `${s}: a label`);
  }
  // kelp: stipes standing up towards the surface here and there
  let kelp = 0, coralHeads = 0;
  for (let i = 0; i < w.N; i++) {
    if (w.mat[i] === MAT.kelp) kelp++;
    if (w.mat[i] === MAT.coral) coralHeads++;
  }
  assert.ok(kelp > 20, `${kelp} kelp voxels`);
  // pebbles lie loose (not anchored: a blast throws them, they roll), the rest anchored
  const peb = column(w, 4, -8, true);
  assert.ok(MATERIALS[MAT.pebbles].granular);
  assert.equal(w.flags[peb.i] & F_ANCHOR, 0, 'the pebbles not anchored');
  // the desert's dunes: its ground rises and falls by more than a metre
  let lo = Infinity, hi = -Infinity;
  for (let x = -10; x <= -6; x += 0.2) {
    const c = column(w, x, -2, true);
    lo = Math.min(lo, c.y);
    hi = Math.max(hi, c.y);
  }
  assert.ok((hi - lo) * H >= 0.2, `the dunes rise and fall: ${((hi - lo) * H).toFixed(2)} m over 4 m`);
  const prof = Array.from({ length: 300 }, (_, k) => duneProfile(k * 0.1 - 15, 0, 0, 3));
  assert.ok(Math.max(...prof) - Math.min(...prof) > 0.6, 'whole dunes over 30 m: crest to trough');
  // the beach falls towards its +z side into the water
  assert.ok(column(w, -2, -3.8, true).y > column(w, -2, -0.2, true).y, 'the beach falls to its waterline');
  // the hot spring's water is laid hot; the hot ground warm
  assert.ok(w.temp[column(w, 8, 8).i] >= 60, `the spring's water ${w.temp[column(w, 8, 8).i]} °C`);
  assert.ok(w.temp[column(w, -8, 9, true).i] >= 150, 'the hot ground laid hot');
  // the sands blow as their grains do: the desert's at the least wind, the black basalt grains at the most
  const t = (k) => sandThreshold(0, 9.81, k);
  assert.ok(t('desertSand') < t('beachSand') && t('beachSand') < t('whiteSand') && t('whiteSand') < t('blackSand'), 'thresholds by grain');
  // and the coral is hard, the sea plants do not burn
  assert.ok(MATERIALS[MAT.coral].brittle && MATERIALS[MAT.coral].density > 1500);
  for (const m of ['kelp', 'seagrass', 'seaweed']) assert.ok(!MATERIALS[MAT[m]].combustible, m);
  void coralHeads;
});

test('a volcanic area is hot: basalt and ash, lava where it is hot enough, steam vents; held hot by the sim', () => {
  const areas = [newArea({ name: 'v', shape: 'ellipse', x: 0, z: 0, width: 16, depth: 16, height: 0.5, slope: 3, surface: 'keep', character: 'volcanic', heat: 1200, vents: 4 })];
  const F = terrainField(resolveParams(MODELS.terrain, { width: 24, depth: 24, areas }), H);
  const keys = new Set();
  let lava = 0;
  for (let c = 0; c < F.surf.length; c++) {
    if (F.heat[c] > 0) keys.add(SURFACE_KEYS[F.surf[c]]);
    if (SURFACE_KEYS[F.surf[c]] === 'lava') {
      lava++;
      assert.ok(F.heat[c] >= LAVA_AT, 'lava only where it is hot enough');
    }
  }
  assert.ok(lava > 0, 'some lava');
  for (const k of ['volcanic', 'lava']) assert.ok(keys.has(k), `${k} in it: ${[...keys]}`);
  assert.ok(keys.has('ash') || keys.has('blackSand'), 'cooler ash or black sand');
  assert.ok(F.vents.length >= 2, `${F.vents.length} vents`);
  const sim = createSimulation(scene(areas, { weather: { ambient: 5, windSpeed: 0, rain: 4, sunshine: 0 } }));
  const w = sim.world;
  const kinds = new Set(w.geothermal.map((g) => g.kind));
  for (const k of ['vent', 'ground', 'lava']) assert.ok(kinds.has(k), `a ${k} source`);
  while (w.time < 15) sim.step(sim.dt);
  // in the cold rain the ground stays hot: its top voxels at their heat
  let hot = 0, n = 0;
  for (let x = -3; x <= 3; x += 0.6)
    for (let z = -3; z <= 3; z += 0.6) {
      n++;
      if (w.temp[column(w, x, z, true).i] > 60) hot++;
    }
  assert.ok(hot / n > 0.8, `${hot} of ${n} columns hot`);
  // the lava stays molten (basalt above its melting point)
  const L = w.geothermal.find((g) => g.kind === 'lava');
  const molten = [...L.voxels].filter((i) => w.mat[i] === MAT.basalt && w.temp[i] > MATERIALS[MAT.basalt].meltingPoint).length;
  assert.ok(molten > 0, 'molten lava held');
  // the vents breathe steam into the air
  assert.ok(sim.stats.steam > 0 || w.steam.some((v) => v > 0), 'steam in the air');
});

test('a hot spring heats its water and the air over it', () => {
  const areas = [newArea({ name: 'h', shape: 'ellipse', x: 0, z: 0, width: 5, depth: 5, height: -0.8, slope: 0, surface: 'hotSpring', level: -0.2 })];
  const sim = createSimulation(scene(areas, { weather: { ambient: 2, windSpeed: 0, rain: 0, sunshine: 0 } }));
  const w = sim.world;
  const spring = w.geothermal.filter((g) => g.kind === 'spring');
  assert.ok(spring.length > 0);
  const air0 = w.airT[sim.airCellAt(12, column(w, 0, 0).y * H + H * 2, 12)];
  while (w.time < 20) sim.step(sim.dt);
  const top = column(w, 0, 0);
  assert.equal(top.mat, 'water');
  assert.ok(w.temp[top.i] >= 69, `the water held hot: ${w.temp[top.i].toFixed(1)} °C`);
  const a = sim.airCellAt(12, (top.y + 1) * H + H * 1.5, 12);
  assert.ok(w.airT[a] > air0 + 2, `the air over it warmed: ${air0.toFixed(1)} → ${w.airT[a].toFixed(1)} °C`);
  assert.ok(w.steam.some((v) => v > 0), 'steam over it');
});

test('eternal snow: the snow line holds in the sun and warmth, while ordinary snow melts; a glacier above it', () => {
  const areas = [
    newArea({ name: 'peak', shape: 'rectangle', x: -5, z: 0, width: 9, depth: 9, height: 5, slope: 1, surface: 'rock', character: 'eternalSnow', snowLine: 2, glacier: 2, snow: 0.4 }),
    newArea({ name: 'field', shape: 'rectangle', x: 6, z: 0, width: 8, depth: 8, height: 0, slope: 0, surface: 'snow', snow: 0.4 }),
  ];
  const F = terrainField(resolveParams(MODELS.terrain, { width: 24, depth: 24, areas }), H);
  const c = (x, z) => Math.round(x / H) + F.hx + F.nx * (Math.round(z / H) + F.hz);
  assert.equal(SURFACE_KEYS[F.surf[c(-5, 0)]], 'glacier', 'glacier on the top');
  assert.ok(F.keep[c(-5, 0)] > 0.3);
  assert.equal(F.keep[c(6, 0)], 0, 'the field: no keep');
  const sim = createSimulation(scene(areas, { weather: { ambient: 20, windSpeed: 1, rain: 0, sunshine: 1, snowSpeed: 300 } }));
  const w = sim.world;
  const S = w.snow;
  const j = (x, z) => Math.floor((x + 12) / S.sh) + S.sx * Math.floor((z + 12) / S.sh);
  const peak0 = S.depth[j(-5, 0)], field0 = S.depth[j(6, 0)];
  assert.ok(peak0 > 0.3 && field0 > 0.3, `snow lying: ${peak0}, ${field0}`);
  while (w.time < 30) sim.step(sim.dt);
  assert.ok(S.depth[j(-5, 0)] >= 0.39, `the eternal snow holds: ${S.depth[j(-5, 0)].toFixed(3)} m`);
  assert.ok(S.depth[j(6, 0)] < field0 - 0.01, `the ordinary snow melts: ${field0.toFixed(2)} → ${S.depth[j(6, 0)].toFixed(3)} m`);
  assert.equal(column(w, -5, 0).mat, 'glacierIce');
});

test('a boulder field scatters boulders of varied sizes by its density', () => {
  const area = newArea({ name: 'b', shape: 'rectangle', x: 0, z: 0, width: 20, depth: 20, height: 0, slope: 0, surface: 'keep', character: 'boulders', boulders: 10, boulderSize: 1, boulderSpread: 0.8 });
  const s = scene([area]);
  s.world.size = [24, 8, 24];
  const { world } = buildScene(s);
  const owners = new Set();
  for (let i = 0; i < world.N; i++) if (world.mat[i] && world.owner[i] > 0) owners.add(world.owner[i]);
  assert.ok(owners.size >= 25 && owners.size <= 60, `${owners.size} boulders on 400 m² at 10 per 100 m²`);
  const sizes = world.objectTree.filter((o) => o.rec?.type === 'boulder').map((o) => o.rec.params.size);
  assert.ok(Math.max(...sizes) > 1.6 * Math.min(...sizes), `sizes varied: ${Math.min(...sizes)}..${Math.max(...sizes)}`);
});

test('each forest plants its species: needle (spruce, fir, pine), broadleaf (oak, beech, maple, birch), jungle (giants with buttresses and lianas, palms, ferns, banana)', () => {
  const kinds = (f) => {
    const o = scatter(f, () => true, [0, 0, 40, 40], (x, z) => ({ x, z }));
    const trees = o.filter((t) => t.type === 'tree');
    return { all: new Set(trees.map((t) => t.params.species)), n: trees.length };
  };
  const need = { needle: ['spruce', 'fir', 'pine'], broadleaf: ['oak', 'beech', 'maple', 'birch'], jungle: ['jungleGiant', 'palm', 'treeFern', 'fern', 'banana'], bamboo: ['bamboo', 'fern'] };
  for (const [k, f] of Object.entries(FORESTS)) {
    const { all, n } = kinds(f);
    for (const s of need[k]) assert.ok(all.has(s), `${k}: ${s} among ${[...all]}`);
    const allowed = new Set([...VEG_MIXES[k].map(([s]) => s), ...SHRUB_MIXES[k].map(([s]) => s)]);
    for (const s of all) assert.ok(allowed.has(s), `${k}: ${s} belongs`);
    assert.ok(n < 4000 / 4, `${k}: ${n} plants on 1600 m² (within the scatter's budget)`);
    for (const s of all) assert.ok(TREE_KINDS[s], s);
  }
  // the jungle giant: buttress roots flaring out low, lianas hanging from its limbs
  const p = { ...Object.fromEntries(Object.entries(tree.params).map(([k, v]) => [k, v.value])), species: 'jungleGiant', height: 26, crownRadius: 7, trunkRadius: 0.6 };
  let s = 1;
  const b = tree.build(p, { h: 0.25, rng: () => (s = (s * 16807) % 2147483647) / 2147483647 });
  const sk = b.tree.skeleton;
  const roots = sk.filter((g) => Math.min(g.a[1], g.b[1]) < 0.2 && Math.hypot(g.b[0], g.b[2]) > 1.5 && Math.hypot(g.b[0], g.b[2]) < 4);
  assert.ok(roots.length >= 6, `${roots.length} buttress fins at its foot`);
  const lianas = sk.filter((g) => Math.abs(g.a[0] - g.b[0]) < 1.2 && g.a[1] - g.b[1] > 3 && g.r < 0.04);
  assert.ok(lianas.length >= 3, `${lianas.length} lianas hanging`);
});

test('areas with a character are saved with the terrain and rebuilt; on a taken-over ground in place (only where they changed)', () => {
  const areas = [
    newArea({ name: 'v', shape: 'ellipse', x: -5, z: -5, width: 8, depth: 8, height: 0, slope: 2, surface: 'keep', character: 'volcanic', heat: 1150, vents: 3 }),
    newArea({ name: 's', shape: 'rectangle', x: 5, z: 5, width: 8, depth: 8, height: 4, slope: 1, surface: 'rock', character: 'eternalSnow', snowLine: 2 }),
  ];
  // saved: through the scene's JSON and back, the same ground voxel for voxel
  const s0 = scene(areas);
  const s1 = JSON.parse(JSON.stringify(s0));
  const A = buildScene(s0).world, B = buildScene(s1).world;
  let diff = 0;
  for (let i = 0; i < A.N; i++) if (A.mat[i] !== B.mat[i] || A.temp[i] !== B.temp[i]) diff++;
  assert.equal(diff, 0, 'saved and loaded: the same');
  assert.equal(s1.objects[0].params.areas[0].character, 'volcanic');
  assert.equal(A.geothermal.length, B.geothermal.length);
  // a taken-over ground (a plain scene's): a volcanic area and a hot spring painted, laid in place
  const base = { world: { size: [20, 6, 20], h: 0.25, ground: 'soil' }, weather: { ambient: 12 }, objects: [{ type: 'boulder', x: 4, z: 4, params: { size: 1 } }] };
  const W0 = buildWorld(base).world;
  const TK = takeOverGround(W0, { name: 'plain' });
  const S1 = { ...base, objects: [...base.objects, JSON.parse(JSON.stringify(TK.object))] };
  const TI = flattenObjects(S1.objects).length - 1;
  const o = S1.objects[S1.objects.length - 1];
  const before = JSON.parse(JSON.stringify(o.params));
  const W = buildWorld(S1).world;
  o.params.areas = [newArea({ name: 'v', shape: 'ellipse', x: -3, z: -3, width: 6, depth: 6, height: 0.5, slope: 1.5, surface: 'keep', character: 'volcanic', heat: 700, vents: 4 })];
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  applyStroke(D, { tool: 'paint', points: [[4, -4]], radius: 1.5, falloff: 0, surface: 'hotSpring' }, groundSampler(terrainField(p, 0.25)));
  o.params.layer = encodeLayer(D);
  const box = changedBox(resolveParams(MODELS.terrain, before), resolveParams(MODELS.terrain, o.params), 0.25);
  assert.ok(box && box !== 'all', 'a box');
  const r = regroundTerrain(W, o, TI, before, { nOwn: TI + 1 });
  assert.ok(r.ok, r.why);
  const full = buildWorld(S1).world;
  let d2 = 0;
  for (let i = 0; i < W.N; i++) if (W.mat[i] !== full.mat[i] || W.owner[i] !== full.owner[i]) d2++;
  assert.equal(d2, 0, `${d2} voxels differ from the whole scene rebuilt`);
  const kinds = (G) => G.filter((g) => g.owner === TI).map((g) => g.kind).sort().join(',');
  assert.equal(kinds(W.geothermal), kinds(full.geothermal), 'its geothermal sources as a full build has them');
  assert.ok(W.geothermal.some((g) => g.kind === 'spring') && W.geothermal.some((g) => g.kind === 'vent'));
});
test('a volcano’s ash and cinders are drawn as ground, dark: not the fire’s pale ash standing in flat slabs (PLAN3 FO)', async () => {
  const { pbrOfMaterial, TINT_OF_MAT, PBR_BASE_LINEAR, PBR } = await import('../src/render/pbr.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  // (render/worldSurface.js lays its ground layers (soil, grass, sand, gravel...) onto the smooth height field;
  // 'ash' was not one of them)
  assert.equal(pbrOfMaterial('tephra'), 'gravel');
  const i = MATERIALS.findIndex((m) => m?.name === 'tephra');
  const k = TINT_OF_MAT[i];
  // its drawn albedo: the layer's mean times (1 - k) + k · its own colour over the mean (worldSurface.js)
  const own = MATERIALS[i].color.map((c) => c ** 2.2);
  const base = PBR_BASE_LINEAR[PBR.gravel];
  const drawn = base.map((b, c) => b * (1 - k) + k * own[c]);
  assert.ok(drawn[1] < 0.09, `dark cinders (green ${drawn[1].toFixed(3)} linear)`);
  assert.equal(pbrOfMaterial('ash'), 'ash', 'a fire’s ash is still its own grey powder');
});

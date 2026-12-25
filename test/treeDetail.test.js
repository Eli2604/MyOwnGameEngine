import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { TREE_KINDS } from '../src/models/treeKinds.js';
import { MODELS } from '../src/models/index.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';
import {
  BARK_LOOKS, BARK_OF, barkOf, treeSeed, treeGrowth, deadWoodGrowth, growthCounts, trunkLine, onTrunk, northShare, rungOf, barkShare, closeShare, closeSet,
  climberSeason, litterSeason, barkWeather, trailPoint, woodPoint, TREE_DETAIL_TIERS,
} from '../src/sim/treeDetail.js';
import { antWeather } from '../src/sim/insects.js';
import { trunkAt } from '../src/sim/giantSpider.js';
import { barkKey, barkPbr, barkLookUniforms, setBarkTier, setBarkWeather, BARK_U, BARK_LOOK_GLSL, BARK_LOOK_HEAD } from '../src/render/barkLook.js';

const SUMMER = { windSpeed: 1, ambient: 20, season: 'summer', time: 12, rain: 0, sunshine: 1, humidity: 0.6 };
const TREES_AND_MARKERS = [
  { type: 'oakTree', params: { height: 12, trunkRadius: 0.4, seed: 3 }, x: 6, z: 10 },
  { type: 'treeGrowth', params: { ivy: 1, climber: 'creeper', fungi: 1, ants: 1, beetles: 0.5, nest: 1, moss: 1, lichen: 1 }, x: 6.3, z: 10 },
  { type: 'birchTree', params: { seed: 2 }, x: 12, z: 10 },
  { type: 'pineTree', params: { seed: 5 }, x: 18, z: 10 },
  { type: 'treeGrowth', params: { resin: 1, ivy: 0, fungi: 0, ants: 0, beetles: 0 }, x: 18.2, z: 10 },
  { type: 'beechTree', params: { height: 9, seed: 4 }, x: 24, z: 10 },
  { type: 'treeGrowth', params: { ivy: 0, fungi: 0, ants: 0, beetles: 0, moss: 0, lichen: 0, mistletoe: 0, nest: 0 }, x: 24.2, z: 10 },
  { type: 'appleTree', params: { seed: 2 }, x: 30, z: 10 },
  { type: 'treeGrowth', params: { mistletoe: 1 }, x: 30.2, z: 10 },
  { type: 'deadWood', params: { kind: 'stump', length: 3, radius: 0.3, decay: 0.8, seed: 2 }, x: 6, z: 16 },
  { type: 'deadWood', params: { kind: 'log', length: 3, radius: 0.2, decay: 0.8, seed: 2 }, x: 14, z: 16, rotation: 30 },
  { type: 'tree', params: { species: 'shrub', height: 1.6, crownRadius: 1, seed: 3 }, x: 30, z: 16 },
];
// (the markers last: an object's random stream is its place in the list, so a marker before a tree would change that tree)
const TREES = [...TREES_AND_MARKERS.filter((o) => o.type !== 'treeGrowth'), ...TREES_AND_MARKERS.filter((o) => o.type === 'treeGrowth')];
function wood(weather = {}, objects = TREES) {
  return createSimulation({ world: { size: [36, 14, 22], h: 0.25, ground: 'grass' }, weather: { ...SUMMER, ...weather }, noFire: true, objects });
}
const tree = (w, kind) => w.trees.find((t) => t.kind === kind);

test('every kind of tree has a bark look; the looks the task names', () => {
  for (const k of Object.keys(TREE_KINDS)) {
    assert.ok(BARK_OF[k], `${k} has its bark`);
    const L = barkOf(k);
    assert.ok(BARK_LOOKS[L.name] && L.id === BARK_LOOKS[L.name].id);
  }
  assert.equal(barkOf('oak').name, 'furrowed');
  assert.equal(barkOf('beech').name, 'smooth');
  assert.equal(barkOf('birch').name, 'peeling');
  assert.equal(barkOf('pine').name, 'plated');
  assert.equal(barkOf('spruce').name, 'scaly');
  assert.equal(barkOf('plane').name, 'flaking');
  assert.equal(barkOf('conifer').name, barkOf('pine').name, 'an old scene’s kind by its new name');
  const ids = Object.values(BARK_LOOKS).map((L) => L.id);
  assert.equal(new Set(ids).size, ids.length, 'each look its own id in the shader');
  assert.ok(barkOf('pine').resin > 0 && barkOf('oak').resin === 0, 'resin on the conifers only');
});

test('the material: which trees share a bark material, the look’s uniforms, the tier’s reach, the weather', () => {
  // an oak, a shrub and a palm keep their family’s texture and their batch; a beech, a birch, a spruce get their own
  assert.equal(barkKey('oak', 'oak'), 'own');
  assert.equal(barkKey('oak', 'shrub'), 'own');
  assert.equal(barkKey('willow', 'palm'), 'own');
  assert.equal(barkKey('oak', 'beech'), 'smooth');
  assert.equal(barkKey('willow', 'birch'), 'peeling');
  assert.equal(barkKey('pine', 'spruce'), 'scaly');
  assert.equal(barkKey('pine', 'pine'), 'plated');
  assert.equal(barkKey('sakura', 'sakura'), 'own');
  assert.equal(barkPbr('oak', 'oak'), null, 'the family’s texture');
  assert.equal(barkPbr('willow', 'birch')[0], 'bark');
  assert.equal(barkPbr('pine', 'spruce')[0], 'barkPine');
  const u = barkLookUniforms('willow', 'birch');
  assert.equal(u.uBarkLook.value.x, BARK_LOOKS.peeling.id);
  assert.equal(barkLookUniforms('oak', 'beech').uBarkLod, u.uBarkLod, 'the reach shared by every bark');
  assert.equal(barkLookUniforms('bamboo', 'bamboo').uBarkLook.value.y, 0, 'no moss on a bamboo culm');
  assert.ok(u.uMatWx, 'the scene’s wetness: the material library’s own uniform');
  for (const L of QUALITY_LEVELS) {
    setBarkTier(L);
    assert.equal(BARK_U.uBarkLod.value.x, TIER_SECTIONS.treeDetail[L].bark);
  }
  setBarkTier('medium');
  // the wind blows towards +x (windDir 0): the rain strikes the west side (-x); north is -z
  const B = setBarkWeather({ windDir: 0, windSpeed: 8, humidity: 0.9, ambient: 10 });
  assert.deepEqual(B.north, [0, -1]);
  assert.ok(B.wind[0] < -0.9 && Math.abs(B.wind[1]) < 1e-6);
  assert.equal(B.damp, 0.9);
  assert.equal(barkWeather({ ambient: -3 }).frost, 1);
  assert.ok(Math.hypot(...barkWeather({ windSpeed: 0 }).wind) === 0, 'no wind: no side');
  // the chunk: skipped whole past the reach, every look in it, the char over it
  assert.match(BARK_LOOK_GLSL, /uBarkLod\.x > 0\.0/);
  assert.match(BARK_LOOK_GLSL, /1\.0 - tCh/);
  for (const L of Object.values(BARK_LOOKS)) if (L.id < 7) assert.ok(BARK_LOOK_GLSL.includes(`id < ${L.id}.5`), `look ${L.id} drawn`);
  assert.match(BARK_LOOK_HEAD, /uniform vec4 uMatWx/);
});

test('the tier table: one ladder, further and more the better the tier, nothing on the lowest', () => {
  const S = TIER_SECTIONS.treeDetail;
  assert.equal(TREE_DETAIL_TIERS.high, S.high);
  for (let k = 1; k < QUALITY_LEVELS.length; k++) {
    const a = S[QUALITY_LEVELS[k - 1]], b = S[QUALITY_LEVELS[k]];
    for (const key of ['bark', 'close', 'trees', 'ivy', 'litter', 'ants', 'antNear']) assert.ok(a[key] >= b[key], `${key}: ${QUALITY_LEVELS[k - 1]} ≥ ${QUALITY_LEVELS[k]}`);
    assert.ok(a.close <= a.bark, 'the growths start inside the bark’s reach');
  }
  assert.deepEqual([S.lowest.bark, S.lowest.close, S.lowest.trees], [0, 0, 0]);
});

test('the ladder by distance: far, mid, close; no flicker at an edge; the shares fade in', () => {
  const T = TIER_SECTIONS.treeDetail.medium;
  assert.equal(rungOf(T.bark + 5, T), 'far');
  assert.equal(rungOf(T.bark - 1, T), 'mid');
  assert.equal(rungOf(T.close - 1, T), 'close');
  // (it leaves a rung 12 % further out than it enters it)
  assert.equal(rungOf(T.close * 1.05, T, 'close'), 'close');
  assert.equal(rungOf(T.close * 1.05, T, 'mid'), 'mid');
  assert.equal(rungOf(T.close * 1.2, T, 'close'), 'mid');
  assert.equal(rungOf(5, TIER_SECTIONS.treeDetail.lowest), 'far', 'the lowest tier: as it always was');
  assert.equal(barkShare(T.bark, T), 0);
  assert.equal(barkShare(T.bark * 0.5, T), 1);
  assert.ok(barkShare(T.bark * 0.9, T) > 0 && barkShare(T.bark * 0.9, T) < 1, 'faded in over the outer third');
  assert.equal(closeShare(T.close, T), 0);
  assert.equal(closeShare(T.close * 0.7, T), 1);
  let last = -1;
  for (let d = T.close; d >= 0; d -= 0.25) {
    const s = closeShare(d, T);
    assert.ok(s >= last, 'never smaller as you come nearer');
    last = s;
  }
});

test('the close set: the nearest trees first, the tier’s number of them, kept a little past the edge', () => {
  const T = { close: 10, trees: 3 };
  const list = [0, 3, 6, 9, 9.5, 11, 20].map((x) => ({ p: [x, 0, 0] }));
  const S = closeSet(list, [0, 0, 0], T);
  assert.equal(S.length, 3);
  assert.deepEqual(S.map((e) => e.item.p[0]), [0, 3, 6]);
  assert.ok(S[0].fade === 1 && S[2].fade === 1);
  const all = closeSet(list, [0, 0, 0], { close: 10, trees: 9 });
  assert.equal(all.length, 5, 'only those within reach');
  assert.ok(all[4].fade < 0.5 && all[4].fade >= 0.125, 'one at the edge is small, never nothing');
  assert.equal(all[4].fade * 8, Math.round(all[4].fade * 8), 'in eighths: filled again only on a step');
  const held = new Set([list[5]]);
  assert.equal(closeSet(list, [0, 0, 0], { close: 10, trees: 9 }, held).length, 6, 'one that had it keeps it to 12 % further');
  assert.equal(closeSet(list, [0, 0, 0], TIER_SECTIONS.treeDetail.lowest).length, 0);
  assert.equal(closeSet(list, null, T).length, 0);
});

test('a tree’s growths: its own (the same every time), by its kind, what a marker says', () => {
  const w = wood().world;
  assert.equal(w.treeGrowth.length, 4, 'the markers recorded');
  assert.equal(w.deadWood.length, 2, 'the dead wood recorded');
  const oak = tree(w, 'oak');
  assert.equal(oak.seed, 3, 'the tree’s own seed kept');
  const G = treeGrowth(oak, w);
  assert.equal(treeGrowth(oak, w), G, 'made once');
  const n = growthCounts(G);
  assert.ok(n.roots >= 4, 'roots flare');
  assert.ok(n.brackets >= 2 && G.brackets.every((b) => b.kind === 'shelf'), 'bracket fungi in tiers');
  assert.ok(n.leaves > 400 && n.stems >= 3 && G.climber.kind === 'creeper', 'the climber the marker names');
  assert.ok(n.pads >= 3 && n.lichen >= 3 && n.nest === 1 && n.trail === 1 && n.beetles === 2);
  assert.ok(n.litter > 100, 'fallen leaves at a broadleaf’s foot');
  // moss cushions on the north side (-z), every thing on the bark
  const T = trunkLine(oak);
  for (const p of G.pads) assert.ok(p.n[2] < 0.35, 'a cushion faces north, east or west, never south');
  // (the bole's: those out along the limbs, AAA-12, are on the limbs' bark: test/treeClose.test.js)
  for (const l of G.climber.leaves.filter((q) => !q.limb).slice(0, 200)) {
    const c = onTrunk(T, l.p[1], Math.atan2(l.n[2], l.n[0]), 0, {});
    const d = Math.hypot(l.p[0] - c.p[0], l.p[2] - c.p[2]);
    assert.ok(d < 0.06, 'a leaf on the bark');
  }
  // the same tree built again: the same growths
  const w2 = wood().world;
  assert.deepEqual(growthCounts(treeGrowth(tree(w2, 'oak'), w2)), n);
  assert.deepEqual(treeGrowth(tree(w2, 'oak'), w2).brackets, G.brackets);
  assert.equal(treeSeed(tree(w2, 'oak')), treeSeed(oak));
  assert.notEqual(treeSeed(tree(w, 'birch')), treeSeed(oak));
  // the pine: resin, no litter (needles), nothing the marker forbids
  const P = growthCounts(treeGrowth(tree(w, 'pine'), w));
  assert.ok(P.resin >= 2 && P.litter === 0 && P.leaves === 0 && P.brackets === 0 && P.trail === 0);
  // the beech with everything off: only its roots and its fallen leaves
  const B = growthCounts(treeGrowth(tree(w, 'beech'), w));
  assert.deepEqual([B.brackets, B.leaves, B.pads, B.lichen, B.mistletoe, B.nest, B.trail, B.beetles], [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.ok(B.roots > 0 && B.litter > 0);
  // the apple: a short bole still counts; mistletoe on its boughs, up in the crown
  const apple = tree(w, 'apple');
  const A = treeGrowth(apple, w);
  assert.ok(A, 'an apple’s short bole carries growths');
  assert.ok(A.mistletoe.length >= 1 && A.mistletoe.every((m) => m.p[1] > A.base + 1));
  // a shrub has no trunk to speak of
  assert.equal(treeGrowth(tree(w, 'shrub'), w), null);
});

test('by the seed alone: fungi on the old and the dead, rarely on the young; a nest is rare', () => {
  const objects = [];
  for (let k = 0; k < 60; k++) objects.push({ type: 'oakTree', params: { height: 7, trunkRadius: 0.2, seed: k + 1 }, x: 3 + (k % 10) * 3, z: 3 + Math.floor(k / 10) * 3 });
  const w = createSimulation({ world: { size: [34, 10, 22], h: 0.25, ground: 'grass' }, weather: SUMMER, noFire: true, objects }).world;
  let fungi = 0, nests = 0, ivy = 0, trails = 0;
  for (const t of w.trees) {
    const G = treeGrowth(t, w);
    assert.ok(G && !G.old);
    fungi += G.brackets.length ? 1 : 0;
    nests += G.nest ? 1 : 0;
    ivy += G.climber ? 1 : 0;
    trails += G.trail ? 1 : 0;
  }
  assert.ok(fungi <= 12, `fungi on few young oaks (${fungi} of 60)`);
  assert.ok(nests <= 7, `a wasp nest is rare (${nests} of 60)`);
  assert.ok(ivy >= 3 && ivy <= 40, `ivy on some (${ivy})`);
  assert.ok(trails >= 3 && trails <= 40, `an ants’ trail on some (${trails})`);
});

test('dead wood: brackets and moss on a stump and a log, on its surface', () => {
  const w = wood().world;
  for (const d of w.deadWood) {
    const G = deadWoodGrowth(d);
    assert.equal(deadWoodGrowth(d), G);
    assert.ok(G.brackets.length >= 1 && G.pads.length >= 2, `${d.kind}: fungi and moss`);
    for (const b of G.brackets) {
      if (d.kind === 'stump') assert.ok(Math.abs(Math.hypot(b.p[0] - d.p[0], b.p[2] - d.p[2]) - d.radius) < 0.01 && b.p[1] >= d.p[1] && b.p[1] <= d.p[1] + d.length);
      else assert.ok(Math.hypot(b.p[0] - d.p[0], b.p[2] - d.p[2]) <= d.length / 2 + d.radius + 0.01);
    }
  }
  const log = w.deadWood.find((d) => d.kind === 'log');
  const top = woodPoint(log, 0.25, 0);
  assert.ok(top.n[1] > 0.99 && top.p[1] > log.p[1] + log.radius, 'a log’s top: up');
  assert.ok(Math.abs(log.axis[0] - Math.cos(Math.PI / 6)) < 1e-6, 'its axis turned with it');
});

test('the seasons: ivy evergreen, a creeper crimson in autumn and bare in winter; the fallen leaves in autumn', () => {
  for (const s of ['spring', 'summer', 'autumn', 'winter']) assert.ok(climberSeason('ivy', s).share > 0.9, `ivy in ${s}`);
  const c = climberSeason('creeper', 'autumn');
  assert.ok(c.color[0] > c.color[1] * 3, 'crimson');
  assert.equal(climberSeason('creeper', 'winter').share, 0);
  assert.ok(climberSeason('creeper', 'summer').color[1] > climberSeason('creeper', 'summer').color[0]);
  assert.equal(litterSeason('autumn').share, 1);
  assert.ok(litterSeason('summer').share < 0.1 && litterSeason('winter').share < litterSeason('autumn').share);
  assert.deepEqual(climberSeason('ivy', 'monsoon'), climberSeason('ivy', 'summer'), 'an unknown season: summer');
});

test('north: the shaded side of a trunk faces -z', () => {
  assert.equal(northShare(-Math.PI / 2), 1);
  assert.equal(northShare(Math.PI / 2), 0);
  assert.ok(northShare(0) < 1e-9);
  const w = wood().world;
  const T = trunkLine(tree(w, 'oak'));
  const n = onTrunk(T, T.base + 1, -Math.PI / 2, 0, {});
  assert.ok(n.p[2] < T.foot[2] && n.n[2] === -1);
  // (the drawn trunk is 16 flat sides close by: a thing on it sits on the side, at most 2 % inside the round)
  const c = onTrunk(T, T.base + 1, 0.3, 0, {});
  // (from the trunk's middle at that height: a tree bends its own way, AAA-8, its stem off its foot up it)
  const m = trunkAt(T, T.base + 1);
  const round = Math.hypot(c.p[0] - m.x, c.p[2] - m.z) / c.r;
  assert.ok(Math.abs(round - 1) < 1e-9 && c.r > 0);
});

test('the ants: a trail from the ground up the bark; they run it both ways near the eye, none in winter or far off', () => {
  const sim = wood();
  const w = sim.world;
  const oak = tree(w, 'oak');
  const G = treeGrowth(oak, w);
  const Tr = G.trail;
  assert.ok(Tr.length > 2 && Tr.pts[0][1] < G.base + 0.05 && Tr.pts[Tr.pts.length - 1][1] > G.base + 1.5, 'from the ground up the trunk');
  const q = trailPoint(Tr, Tr.length * 0.7, {});
  assert.ok(Math.abs(Math.hypot(q.n[0], q.n[1], q.n[2]) - 1) < 1e-9 && Math.abs(q.n[1]) < 0.01, 'on the bark: the normal level');
  assert.ok(q.fwd[1] > 0.7, 'the way: up');
  assert.deepEqual(trailPoint(Tr, -5, {}).p, Tr.pts[0].slice(0, 3));
  // the eye at the oak: ants out on its trail, beetles on its bark and on the dead wood near
  w.eye = [G.foot[0] + 1.5, G.base + 1.5, G.foot[2] + 1.5];
  w.insectTier = 'high';
  for (let t = 0; t < 12; t += sim.dt) sim.step(sim.dt);
  const A = w.insects.ants;
  const ants = A.filter((a) => !a.beetle), beetles = A.filter((a) => a.beetle);
  assert.ok(ants.length >= 10 && ants.length <= TIER_SECTIONS.treeDetail.high.ants, `ants out (${ants.length})`);
  assert.ok(ants.some((a) => a.dir > 0) && ants.some((a) => a.dir < 0), 'up and down');
  assert.ok(beetles.length >= 2, 'beetles on the bark');
  for (const a of ants) {
    assert.ok(a.s >= 0 && a.s <= Tr.length);
    const on = trailPoint(Tr, a.s, {});
    assert.ok(Math.hypot(a.p[0] - on.p[0], a.p[1] - on.p[1], a.p[2] - on.p[2]) < 0.02, 'on its trail (its lane a few mm off it)');
  }
  // they move
  const a0 = ants.find((a) => !(a.pause > 0));
  const s0 = a0.s;
  for (let t = 0; t < 2; t += sim.dt) sim.step(sim.dt);
  assert.ok(A.includes(a0) ? a0.s !== s0 : true);
  // the eye far off: gone
  w.eye = [200, 2, 200];
  for (let t = 0; t < 2.5; t += sim.dt) sim.step(sim.dt);
  assert.equal(w.insects.ants.length, 0, 'none where no one looks');
  // back, in winter: none
  w.eye = [G.foot[0] + 1.5, G.base + 1.5, G.foot[2] + 1.5];
  sim.weather.season = 'winter';
  sim.weather.ambient = -2;
  for (let t = 0; t < 3; t += sim.dt) sim.step(sim.dt);
  assert.equal(w.insects.ants.length, 0, 'none in winter');
  assert.equal(antWeather({ weather: { ...SUMMER } , world: { time: 0 } }), 1);
  assert.equal(antWeather({ weather: { ...SUMMER, season: 'winter' }, world: { time: 0 } }), 0);
  assert.ok(antWeather({ weather: { ...SUMMER, rain: 2 }, world: { time: 0 } }) < 0.5, 'few in rain');
  assert.ok(antWeather({ weather: { ...SUMMER, ambient: 5 }, world: { time: 0 } }) === 0, 'none in the cold');
  // the lowest tier: none at all
  sim.weather.season = 'summer';
  sim.weather.ambient = 20;
  w.insectTier = 'lowest';
  for (let t = 0; t < 3; t += sim.dt) sim.step(sim.dt);
  assert.equal(w.insects.ants.length, 0);
});

test('the fire’s tree is untouched: the same voxels with and without a marker; the marker has none of its own', () => {
  const built = MODELS.treeGrowth.build({ ivy: 1 }, { h: 0.25 });
  assert.equal(built.prims.length, 0);
  const a = wood().world;
  const b = wood({}, TREES.filter((o) => o.type !== 'treeGrowth')).world;
  assert.equal(a.solidCount, b.solidCount, 'no voxel more or less');
  let same = true;
  for (let i = 0; i < a.mat.length && same; i++) same = a.mat[i] === b.mat[i];
  assert.ok(same, 'the same materials everywhere');
  assert.deepEqual(a.trees.map((t) => t.segs.length), b.trees.map((t) => t.segs.length));
});

test('the old wood: its trees, its markers on their trees, the growths the card promises', async () => {
  const { SCENARIOS } = await import('./scenes.js');
  const sc = SCENARIOS.oldWood;
  assert.ok(sc, 'the scene is there');
  const w = createSimulation({ ...sc, noFire: true }).world;
  const kinds = new Set(w.trees.map((t) => t.kind));
  for (const k of ['ancientOak', 'beech', 'birch', 'pine', 'spruce', 'plane', 'maple', 'apple', 'poplar', 'oak']) assert.ok(kinds.has(k), `a ${k}`);
  const looks = new Set(w.trees.map((t) => barkOf(t.kind).name));
  for (const l of ['furrowed', 'smooth', 'peeling', 'plated', 'scaly', 'flaking', 'ridged']) assert.ok(looks.has(l), `the ${l} bark`);
  // every marker stands by a tree
  for (const m of w.treeGrowth) assert.ok(w.trees.some((t) => trunkLine(t) && Math.hypot(trunkLine(t).foot[0] - m.p[0], trunkLine(t).foot[2] - m.p[2]) < 1.5), 'a marker by its tree');
  const G = (kind, k = 0) => treeGrowth(w.trees.filter((t) => t.kind === kind)[k], w);
  const oak = G('ancientOak');
  assert.ok(oak.brackets.length >= 4 && oak.trail && oak.climber && oak.pads.length >= 8 && oak.roots.length === 0, 'the ancient oak: fungi, ants, ivy, moss, on its own buttresses');
  assert.ok(oak.brackets.every((b) => b.y > oak.base + 0.8) && oak.trail.pts[0][1] > oak.base + 0.8, 'over its buttress roots');
  const old = G('oak');
  assert.ok(old.brackets.length >= 4 && old.trail && old.nest && old.beetles >= 2 && old.roots.length >= 4 && !old.climber, 'the old oak: fungi, ants, a nest, beetles, roots');
  assert.ok(old.trail.pts[0][1] < old.base + 0.05 && old.trail.length > 3, 'its ants come over the ground and up the bole');
  assert.ok(G('beech').climber.kind === 'ivy' && G('beech').climber.leaves.length > 1000, 'the ivy-clad beech');
  assert.ok(G('beech', 1).climber === null, 'the bare beech');
  assert.ok(G('birch').brackets.length && G('birch').brackets[0].kind === 'hoof', 'a birch polypore');
  assert.ok(G('pine').resin.length >= 2 && G('pine').trail, 'the pine: resin, ants');
  assert.ok(G('maple').climber.kind === 'creeper');
  assert.ok(G('apple').mistletoe.length >= 1);
  assert.ok(w.deadWood.some((d) => d.kind === 'stump' && d.length >= 4), 'the snag');
  for (const d of w.deadWood) assert.ok(deadWoodGrowth(d).brackets.length + deadWoodGrowth(d).pads.length > 0);
});

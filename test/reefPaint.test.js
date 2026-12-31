import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField, terrainSwarmRegions, newArea, SURFACE_KEYS } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { reefCell, reefLife, reefTerrain, reefSwarm, REEF_FISH, REEF_SURFACES } from '../src/world/gen/terrain/reef.js';
import { SWARM_SPECIES } from '../src/world/gen/terrain/swarmPaint.js';
import { placeObject } from '../src/models/voxelizer.js';
import { groundSampler, waterSampler, reefMessage, TOOLS } from '../src/editor/terrainMode.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSea, spawnNear, boxDistance, relaySeaSpawns } from '../src/sim/seaLife.js';

/**
 * A reef painted with the terrain editor (PLAN3 HG, FEAT-207): the Reef brush and the reef area act
 * only under water (on land: nothing, and said), shape the bed (lowered to a few metres, a crest at
 * the seaward edge, the slope to the deep), paint its zones, and bring its sea life (a population of
 * kind `reef`, scaled by its area, saved with the terrain's layer, laid out only near the eye).
 */
const H = 0.5;
// a coast: land in the north (z < -14), the sea (its level 7 m) over a 1 m deep bed, deep water in the south
const coast = (over = {}) =>
  resolveParams(MODELS.terrain, {
    width: 60, depth: 60, base: 6, surface: 'sand', sea: true, level: 1,
    areas: [
      newArea({ name: 'Land', shape: 'rectangle', x: 0, z: -22, width: 60, depth: 16, height: 2.5, slope: 4, surface: 'sand' }),
      newArea({ name: 'Deep', shape: 'rectangle', x: 0, z: 20, width: 60, depth: 20, height: -4, slope: 10, surface: 'keep' }),
    ],
    ...over,
  });
const samplers = (p) => {
  const F = terrainField(p, H);
  return [groundSampler(F), waterSampler(F, p)];
};

test('the Reef brush refuses on land: nothing painted, nothing kept, a warning', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  assert.ok(wt(0, -24) < g(0, -24), 'land there');
  const D = layerFor(p);
  const before = encodeLayer(D);
  const r = applyStroke(D, { tool: 'reef', points: [[0, -24], [10, -24]], radius: 4 }, g, wt);
  assert.equal(r.refused, 'land');
  assert.equal(r.size, 0);
  assert.ok(r.land > 50, `${r.land} cells on land`);
  assert.deepEqual(encodeLayer(D), before, 'the layer as it was');
  assert.match(reefMessage(r), /only under water/);
  assert.ok(TOOLS.some(([k]) => k === 'reef'), 'a Reef tool in the Terrain mode');
  // (and with no water sampler at all: nowhere is under water)
  assert.equal(applyStroke(layerFor(p), { tool: 'reef', points: [[0, 8]], radius: 4 }, g).refused, 'land');
});

test('the Reef brush in the sea: the bed lowered to its flat, a crest at the seaward edge, its zones, kept in the layer', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  // (across the shallows and over the drop-off to the deep water, past the shore onto land too)
  const r = applyStroke(D, { tool: 'reef', points: [[-10, 6], [10, 6]], radius: 9, falloff: 0.6, depth: 2.5, crest: 1.2 }, g, wt);
  assert.ok(!r.refused && r.size > 300, `${r.size} cells`);
  assert.equal(D.reefs.length, 1);
  const R = D.reefs[0];
  assert.equal(R.level, 7);
  assert.ok(R.area > 100, `${R.area} m²`);
  p.layer = encodeLayer(D);
  // saved and read back: its reef kept with it
  assert.deepEqual(decodeLayer(JSON.parse(JSON.stringify(p.layer))).reefs[0].box, R.box);
  const F = terrainField(p, H);
  const g2 = groundSampler(F);
  // the flat: ~2.5 m under the water (outcrops standing out of it here and there)
  assert.ok(Math.abs(7 - g2(0, 4) - 2.5) < 1.6, `flat ${g2(0, 4)}`);
  // nothing above the water, and the land untouched
  for (let x = -10; x <= 10; x += 2) for (let z = -2; z <= 14; z += 2) assert.ok(g2(x, z) < 7 - 0.3, `${x},${z} ${g2(x, z)}`);
  assert.equal(g2(0, -24), g(0, -24));
  // its zones painted: coral, and sea grass or reef sand on the flat
  const seen = new Set();
  for (let c = 0; c < F.surf.length; c++) seen.add(SURFACE_KEYS[F.surf[c]]);
  assert.ok(seen.has('coral'), [...seen].join());
  assert.ok(seen.has('seagrass') || seen.has('reefSand'));
  // water over its cells at the sea's level
  const i = Math.round(0 / H) + F.hx, k = Math.round(4 / H) + F.hz;
  assert.equal(F.fluid[i + F.nx * k], 7);
});

test('a reef cell: land refused; the crest rises seaward, over ground deeper than its flat', () => {
  assert.equal(reefCell({ x: 0, z: 0, g: 8, lv: 7, w: 1 }), null);
  assert.equal(reefCell({ x: 0, z: 0, g: 6.9, lv: 7, w: 1 }), null, 'too little water');
  // over the deep ground at the edge band: higher than the flat
  const edge = reefCell({ x: 0.3, z: 0.7, g: 1, lv: 7, w: 0.55, depth: 2.5, crest: 1.5 });
  assert.ok(edge.y > 7 - 2.5, `crest ${edge.y}`);
  assert.ok(edge.y <= 7 - 0.35);
  assert.equal(edge.zone, 'crest');
  // over shallow ground (landward): no crest, the flat
  const flat = reefCell({ x: 0.3, z: 0.7, g: 6, lv: 7, w: 0.55, depth: 2.5, crest: 1.5 });
  assert.ok(flat.y > 7 - 2.5 && flat.y < 6.01);
  assert.ok(REEF_SURFACES.every((s) => SURFACE_KEYS.includes(s)));
});

test('its life: a reef population scaled by its area, from the brush (its layer) and from a reef area', () => {
  const small = reefLife({ box: [0, 0, 10, 10], area: 100 });
  const big = reefLife({ box: [0, 0, 60, 30], area: 1800 });
  assert.equal(big.kind, 'reef');
  assert.ok(big.near > 0 && big.bed);
  assert.ok(big.schools > small.schools && big.crabs > small.crabs && big.octopi >= small.octopi);
  assert.equal(small.sharks, 0);
  assert.equal(big.sharks, 1);
  assert.equal(reefLife({ box: [0, 0, 60, 30], area: 1800, life: 0 }).schools, 0);
  // the brush's: the terrain's build gives its population, in the terrain's frame
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  applyStroke(D, { tool: 'reef', points: [[-10, 6], [10, 6]], radius: 9 }, g, wt);
  p.layer = encodeLayer(D);
  const out = MODELS.terrain.build(p, { h: H });
  assert.equal(out.seaLife.length, 1);
  assert.deepEqual(out.seaLife[0].box, D.reefs[0].box);
  assert.equal(out.seaLife[0].kind, 'reef');
  // an area with the reef character: the same, and none on land
  const pa = coast({ areas: [...coast().areas, newArea({ name: 'Reef', shape: 'ellipse', x: 0, z: 6, width: 30, depth: 16, height: 0, slope: 4, surface: 'keep', character: 'reef' })] });
  const oa = MODELS.terrain.build(pa, { h: H });
  assert.equal(oa.seaLife.length, 1);
  // (its small fish the GPU's swarm: no boid school without a shark to hunt it, WP-J)
  assert.equal(oa.seaLife[0].schools, 0);
  assert.ok(oa.seaLife[0].octopi + oa.seaLife[0].crabs >= 1);
  assert.ok(oa.swarms.some((s) => s.kind === 'fish' && s.count > 0), 'its small fish as a swarm');
  const pl = coast({ areas: [...coast().areas, newArea({ name: 'Reef on land', shape: 'ellipse', x: 0, z: -24, width: 20, depth: 6, height: 0, slope: 2, surface: 'keep', character: 'reef' })] });
  assert.equal(MODELS.terrain.build(pl, { h: H }).seaLife, undefined);
  assert.ok(terrainField(pl, H).reefs.land > 0, 'its land cells counted');
});

test('the reef coast terrain (the Reef scene): its flat, its crest along the drop-off, the deep water beyond', () => {
  const p = resolveParams(MODELS.terrain, reefTerrain({ width: 84, depth: 70, seaLevel: 9, land: 14, shallows: 22, deep: 8, slope: 12 }));
  const F = terrainField(p, 0.4);
  const g = groundSampler(F);
  assert.ok(g(0, -32) > 9, 'land in the north');
  assert.ok(9 - g(0, -4) > 1.5 && 9 - g(0, -4) < 3.5, `the flat ${9 - g(0, -4)} m under`);
  let crest = -Infinity;
  for (let z = 0; z <= 6; z += 0.4) crest = Math.max(crest, g(0, z));
  assert.ok(crest > g(0, -4) + 0.6 && crest < 9 - 0.3, `the crest ${crest}`);
  assert.ok(9 - g(0, 14) > 7, `deep water ${9 - g(0, 14)}`);
  assert.equal(F.reefs.length, 1);
});

test('the reef life is laid out only near the eye, and taken away again far off', () => {
  const sim = createSimulation({
    world: { size: [40, 12, 40], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'terrain', params: reefTerrain({ width: 40, depth: 40, seaLevel: 8.5, land: 8, shallows: 16, deep: 6, slope: 8 }), x: 20, z: 20 }],
  });
  const w = sim.world;
  assert.equal(w.seaSpawns.length, 1);
  const sp = w.seaSpawns[0];
  assert.equal(sp.kind, 'reef');
  w.eye = [20, 30, 400]; // (far off)
  stepSea(sim, sim.dt);
  const M = w.marine;
  const life = () => M.schools.length + M.fish.length + M.octopi.length + M.crabs.length;
  assert.equal(life(), 0, 'nothing laid out far from it');
  assert.ok(boxDistance(sp.box, 20, 400) > sp.near);
  // the eye comes over it: laid out, the renderer told (M.laid)
  w.eye = [20, 12, 25];
  assert.ok(spawnNear(w, M, [w.eye]));
  assert.ok(life() >= 1, `${life()} laid`);
  assert.ok([...M.fish, ...M.octopi, ...M.crabs].every((s) => s.spawn === 0));
  assert.equal(M.laid, 1);
  // further than 1½ × near: away again
  w.eye = [20, 12, 20 + sp.near * 2 + 40];
  assert.ok(spawnNear(w, M, [w.eye]));
  assert.equal(M.schools.length + M.fish.length + M.octopi.length + M.crabs.length, 0);
  assert.equal(M.laid, 2);
});

/* ---- FEAT-207, built on the Swarm brush (WP-J): the reef's small fish, its strength, its life laid again in place ---- */

test('its small fish: a swarm region of reef fish made from each reef (the brush\'s by its dabs, an area\'s by its box), none with no life', () => {
  const brush = reefSwarm({ id: 'reef-1', name: 'Reef 1', box: [-12, 0, 12, 14], area: 600, life: 1, seed: 5, points: [[-10, 6], [-6, 6], [0, 6], [10, 6]], radius: 9 });
  assert.equal(brush.kind, 'fish');
  assert.equal(brush.id, 'reef-1-fish');
  assert.ok(brush.discs.length >= 2 && brush.discs.every((d) => d[2] === 9), 'its dabs, every half radius');
  assert.deepEqual(Object.keys(brush.mix).sort(), Object.keys(REEF_FISH).sort());
  for (const sp of Object.keys(REEF_FISH)) assert.equal(SWARM_SPECIES[sp]?.kind, 'fish', `${sp} a fish of the swarms`);
  const area = reefSwarm({ name: 'Reef', box: [0, 0, 40, 20], area: 700, life: 2, seed: 3 });
  // (its box covered by its discs)
  for (const [x, z] of [[1, 1], [39, 19], [20, 10]]) assert.ok(area.discs.some(([cx, cz, r]) => Math.hypot(cx - x, cz - z) <= r), `${x}, ${z} covered`);
  assert.ok(area.density > brush.density, 'more life, more fish');
  assert.equal(reefSwarm({ box: [0, 0, 10, 10], area: 100, life: 0 }), null);
  assert.equal(reefSwarm({ box: [0, 0, 10, 10], area: 0 }), null);
});

test('the terrain builds its reefs\' small fish as swarms (in the water only), and they go with the reef', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  applyStroke(D, { tool: 'reef', points: [[-10, 6], [10, 6]], radius: 9 }, g, wt);
  p.layer = encodeLayer(D);
  const out = MODELS.terrain.build(p, { h: H });
  const fish = (out.swarms ?? []).find((s) => s.id === `${D.reefs[0].id}-fish`);
  assert.ok(fish, 'the reef\'s fish laid out');
  assert.equal(fish.kind, 'fish');
  assert.ok(fish.count > 20, `${fish.count} fish`);
  const kinds = Object.keys(fish.species);
  assert.ok(kinds.some((k) => k === 'chromis' || k === 'damselfish' || k === 'anthias'), kinds.join());
  // (each in the water: between the bed (the reef's) and the surface)
  const [g2] = samplers(p);
  for (const A of Object.values(fish.species))
    for (let o = 0; o < A.length; o += 12) {
      const y = A[o + 1] + A[o + 5];
      assert.ok(y < 7 && y > g2(A[o], A[o + 2]) - 0.05, `a fish at ${y.toFixed(2)}`);
    }
  // a Swarm brush's region kept beside them; the reef's not saved in the layer
  assert.ok(!(decodeLayer(p.layer).swarms ?? []).length);
  assert.ok(terrainSwarmRegions(p, terrainField(p, H)).some((R) => R.id.endsWith('-fish')));
  // no life: no fish
  const D0 = layerFor(coast());
  applyStroke(D0, { tool: 'reef', points: [[-10, 6], [10, 6]], radius: 9, life: 0 }, g, wt);
  assert.equal(MODELS.terrain.build({ ...coast(), layer: encodeLayer(D0) }, { h: H }).swarms, undefined);
  // erased: the reef gone, its fish too
  const D1 = layerFor(p);
  applyStroke(D1, { tool: 'erase', points: [[-14, 6], [14, 6]], radius: 16, strength: 1, falloff: 0 }, g, wt);
  assert.equal(D1.reefs.length, 0);
  assert.equal(MODELS.terrain.build({ ...p, layer: encodeLayer(D1) }, { h: H }).swarms, undefined);
});

test('the Reef brush\'s strength: a light stroke moves the bed part of the way, as the other brushes', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const full = layerFor(p), light = layerFor(p);
  applyStroke(full, { tool: 'reef', points: [[0, 6]], radius: 6, falloff: 0.2, depth: 4 }, g, wt);
  applyStroke(light, { tool: 'reef', points: [[0, 6]], radius: 6, falloff: 0.2, depth: 4, strength: 0.3 }, g, wt);
  let a = 0, b = 0;
  for (let c = 0; c < full.dh.length; c++) (a += Math.abs(full.dh[c])), (b += Math.abs(light.dh[c]));
  assert.ok(b > 0.05 * a && b < 0.6 * a, `light ${b.toFixed(1)} of full ${a.toFixed(1)}`);
});

test('a reef laid again in place: its sea-life areas replaced, not doubled, and its laid life taken back', () => {
  const rec = { type: 'terrain', params: reefTerrain({ width: 40, depth: 40, seaLevel: 8.5, land: 8, shallows: 16, deep: 6, slope: 8 }), x: 20, z: 20 };
  const sim = createSimulation({ world: { size: [40, 12, 40], h: 0.4, ground: 'none' }, weather: { windSpeed: 0 }, noFire: true, objects: [rec] });
  const w = sim.world;
  assert.equal(w.seaSpawns.length, 1);
  w.eye = [20, 12, 25];
  stepSea(sim, sim.dt);
  const M = w.marine;
  spawnNear(w, M, [w.eye]);
  const life = () => M.schools.length + M.fish.length + M.octopi.length + M.crabs.length;
  assert.ok(life() >= 1);
  const laid = M.laid;
  // (the ground laid again in a few columns, as world/gen/terrain/terrainRebuild.js does after a stroke)
  placeObject(w, rec, 0, { clip: [0, 0, 3, 3] });
  assert.equal(w.seaSpawns.length, 1, 'replaced, not doubled');
  assert.ok(relaySeaSpawns(w, 0));
  assert.equal(life(), 0, 'the old life taken back');
  assert.equal(M.lazy.length, 1);
  assert.equal(M.lazy[0].sp, w.seaSpawns[0]);
  assert.ok(M.laid > laid);
  // the eye still near: laid again
  assert.ok(spawnNear(w, M, [w.eye]));
  assert.ok(life() >= 1);
  // nothing of an owner's: nothing done
  assert.equal(relaySeaSpawns(w, 7), false);
});

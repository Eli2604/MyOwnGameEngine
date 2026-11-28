import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { edgeGround, edgeRing } from '../src/render/edgeGround.js';
import { roadIceTexels, frostEdges, RoadIceLayer, ROAD_ICE_UNIFORMS } from '../src/render/roadIce.js';
import { WorldSurface } from '../src/render/worldSurface.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { navGrid } from '../src/ai/carDriver.js';

/**
 * The winter pass (scenarios.js winterPass), as a browser check found it: its whole road and bridge
 * deck drawn as snow (the land round the box, raised by the snow along its edge, a plane through
 * the box over the road), the road's ice not drawn at all (render/roadIce.js), the cars stuck by
 * t ≈ 20 s (the bridge no way on the cars' map: a route ended at it, the car past its end at full
 * lock on the black ice into the parapet; the turning places too tight for a U-turn; the truck,
 * 18 t on, rolling back down the hill at full throttle).
 */
const LONG = { timeout: 15 * 60 * 1000 };
let S = null;
const scene = () => (S ??= createSimulation(cloneScene(SCENARIOS.winterPass)));

/** Does a triangle of the ring (pos, idx: x, z in its frame about the box's middle) cover (x, z)? */
function covers(ring, x, z) {
  const P = ring.pos;
  for (let t = 0; t < ring.idx.length; t += 3) {
    const [a, b, c] = [ring.idx[t], ring.idx[t + 1], ring.idx[t + 2]].map((i) => [P[i * 3], P[i * 3 + 2]]);
    const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = s(a, b, [x, z]), d2 = s(b, c, [x, z]), d3 = s(c, a, [x, z]);
    if ((d1 > 1e-9 && d2 > 1e-9 && d3 > 1e-9) || (d1 < -1e-9 && d2 < -1e-9 && d3 < -1e-9)) return true;
  }
  return false;
}

test('winter pass: its road is not drawn as snow (no snow lies on it; the land round the box does not cover it)', LONG, () => {
  const sim = scene();
  const w = sim.world;
  assert.equal(sim.weather.snowCover, 0);
  // the simulation: no snow on the road, the bridge's deck, the turning places; the fields under it
  const Sn = w.snow;
  const depth = (x, z) => Sn.depth[Sn.cell(x, z)];
  for (const [x, z] of [[30, 13], [60, 15], [80, 17], [115, 15], [140, 15]]) assert.ok(depth(x, z) < 0.005, `no snow on the road at ${x}, ${z}: ${depth(x, z)}`);
  assert.ok(depth(28, 5) > 0.2, 'the fields under snow');
  // the land round it: raised by the snow along the edge, over the road's top: so it must not reach into the box
  const e = edgeGround(w);
  const roadTop = 3.25;
  assert.ok(e.y + e.snow > roadTop, `(the edge's plane ${(e.y + e.snow).toFixed(2)} m over the road's top: what hid it)`);
  const [sx, , sz] = w.size;
  const ring = edgeRing(sx, sz, Math.hypot(...w.size) * 12);
  for (const [x, z] of [[30, 13], [115, 15], [140, 15], [1, 1], [sx - 1, sz - 1], [75, 15]]) assert.ok(!covers(ring, x - sx / 2, z - sz / 2), `the box's ground at ${x}, ${z} is its own`);
  for (const [x, z] of [[-5, 15], [sx + 5, 15], [75, -3], [75, sz + 3], [-500, -500]]) assert.ok(covers(ring, x - sx / 2, z - sz / 2), `the land round it at ${x}, ${z}`);
  // (the ring's faces up)
  for (let t = 0; t < ring.idx.length; t += 3) {
    const p = [0, 1, 2].map((k) => ring.pos.slice(ring.idx[t + k] * 3, ring.idx[t + k] * 3 + 3));
    const ny = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]);
    assert.ok(ny > 0, 'faces up');
  }
});

test('winter pass: the road ice drawn where sim/roadIce.js has it (wet road, black ice on the bridge, none under the snow)', LONG, () => {
  const sim = scene();
  const w = sim.world;
  if (!w.roadIce) sim.step(0.25);
  const R = w.roadIce;
  assert.ok(R, 'the road ice field');
  const edge = frostEdges(w, R);
  const out = new Float32Array(w.nx * w.nz * 4);
  const { tx } = roadIceTexels(w, R, 1, out, edge);
  const at = (x, z) => {
    const j = (Math.floor(x / w.h) + tx * Math.floor(z / w.h)) * 4;
    return { water: out[j], ice: out[j + 1], frost: out[j + 2], y: out[j + 3] };
  };
  const road = at(30, 13), deck = at(115, 15);
  assert.ok(road.water > 0.2 && Math.abs(road.ice) < 0.01, `the road wet (${road.water.toFixed(2)} mm), not frozen`);
  assert.ok(deck.ice > 0.2 && deck.water < 0.05, `black ice on the bridge (${deck.ice.toFixed(2)} mm, not a glaze: > 0)`);
  assert.ok(Math.abs(road.y - 3.25) < 0.01 && Math.abs(deck.y - 3.25) < 0.01, `drawn on the road's top (${road.y}, ${deck.y})`);
  const field = at(28, 5);
  assert.ok(field.water + Math.abs(field.ice) + field.frost < 1e-3, 'none under the snow of the fields');
  // the frost's edges: by the parapet, by the verge; not the middle of the road
  assert.ok(edge[Math.floor(115 / w.h) + w.nx * Math.floor(10.75 / w.h)] > 0.5, 'by the parapet: an edge');
  assert.equal(edge[Math.floor(60 / w.h) + w.nx * Math.floor(15 / w.h)] ?? 0, 0, 'the middle of the road: none');
  // the layer: its texture and uniforms, off for a tier at 0, off with no field
  const U = ROAD_ICE_UNIFORMS();
  const L = new RoadIceLayer(U);
  L.update(w, 2, null, 0);
  assert.ok(U.uRoadIce.value?.isDataTexture && U.uRoadIceQ.value === 2);
  assert.equal(U.uRoadIceSize.value.x, w.nx);
  assert.ok(Math.abs(U.uRoadIceMap.value.z - 1 / w.h) < 1e-9);
  L.update(w, 0, null, 1);
  assert.equal(U.uRoadIceQ.value, 0);
  L.update({ ...w, roadIce: null }, 2, null, 2);
  assert.equal(U.uRoadIce.value, null);
});

test('the road ice in the world surface\'s shader; a field per tier', () => {
  for (const [k, P] of Object.entries(QUALITY_PRESETS)) assert.ok(Number.isInteger(P.roadIce) && P.roadIce >= 0 && P.roadIce <= 3, `${k}: roadIce`);
  assert.ok(QUALITY_PRESETS.medium.roadIce >= 2, 'medium (the laptop): the pools and the crystals');
  assert.ok(QUALITY_PRESETS.ultra.roadIce >= QUALITY_PRESETS.high.roadIce && QUALITY_PRESETS.high.roadIce >= QUALITY_PRESETS.low.roadIce);
  const ws = new WorldSurface(new THREE.Group());
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  ws.material.onBeforeCompile(sh, null);
  const f = sh.fragmentShader;
  const fn = f.indexOf('void pbrRoadIce'), main = f.indexOf('PbrS pbrMain'), call = f.indexOf('pbrRoadIce(s, nw);');
  assert.ok(fn > 0 && fn < main && call > main, 'declared before pbrMain, called in it');
  assert.ok(sh.uniforms.uRoadIce && sh.uniforms.uRoadIceQ && sh.uniforms.uRoadIceMap, 'its uniforms');
});

test("winter pass: the bridge's deck is a way on the cars' map (not the gully's floor under it)", LONG, () => {
  const w = scene().world;
  const G = navGrid(w);
  for (let x = 108.5; x < 122; x += 1) {
    const c = Math.floor(x / G.cs) + G.nx * Math.floor(15 / G.cs);
    assert.ok(G.ok[c] && Math.abs(G.height[c] - 3.25) < 0.1, `on the deck at x ${x}: ${G.ok[c]} ${G.height[c]}`);
  }
});

test('winter pass: the cars are not stuck in its first 30 s (steps of 0.1 s, as a loaded laptop runs it)', LONG, () => {
  // (a scene of its own: the others above stepped this one)
  const sim = createSimulation(cloneScene(SCENARIOS.winterPass));
  const w = sim.world;
  sim.step(0.1);
  const laps = w.cars.filter((c) => c.lap);
  assert.equal(laps.length, 3, 'the car, the van, the truck');
  const st = laps.map((c) => ({ c, still: 0, worst: 0, path: 0, x: c.x, z: c.z, back: 0, byWall: 0 }));
  while (w.time < 30) {
    sim.step(0.1);
    for (const s of st) {
      const { c } = s;
      s.path += Math.hypot(c.x - s.x, c.z - s.z);
      s.x = c.x;
      s.z = c.z;
      // (standing: under 0.3 m/s; how long at most)
      s.still = Math.abs(c.u) < 0.3 ? s.still + 0.1 : 0;
      s.worst = Math.max(s.worst, s.still);
      s.back = Math.max(s.back, -c.u);
      // (stopped against a parapet of the bridge: z 10.35 / 19.65 over x 108..122)
      if (c.x > 107 && c.x < 123 && Math.min(Math.abs(c.z - 10.35), Math.abs(c.z - 19.65)) < c.spec.W / 2 + 0.6 && Math.abs(c.u) < 0.3) s.byWall += 0.1;
    }
  }
  for (const s of st) {
    const name = s.c.params.bodyColor;
    assert.ok(s.worst < 6, `${name}: stood ${s.worst.toFixed(1)} s at most (log: ${s.c.drive?.log?.join(',')})`);
    assert.ok(s.path > 60, `${name}: ${s.path.toFixed(0)} m in 30 s`);
    assert.ok(s.byWall < 2, `${name}: not wedged against the parapet (${s.byWall.toFixed(1)} s)`);
    assert.ok(s.back < 2, `${name}: not running away backwards (${s.back.toFixed(1)} m/s)`);
    // on the road (the paving), not out in the fields' snow
    assert.ok(s.c.z > 3 && s.c.z < 27, `${name}: on the road (z ${s.c.z.toFixed(1)})`);
  }
  // the car on winter tyres has been over the bridge's black ice (and lived): past it
  assert.ok(st[0].c.x > 125 || st[0].c.lap.i > 4, `the car past the bridge (x ${st[0].c.x.toFixed(0)}, leg ${st[0].c.lap.i})`);
});

test('winter pass: yours, parked in the lay-by, stands under the night\'s snow (the fields\' snow round it); the lapping cars do not', LONG, () => {
  // (a browser check: roof, bonnet and boot 0, 0, 0 after 80 s: the weather has no snowCover, the snow is the terrain's)
  const sim = scene();
  for (let t = 0; t < 3; t += 0.1) sim.step(0.1);
  const cars = sim.world.cars;
  const mine = cars.find((c) => !c.lap);
  assert.ok(mine?.winter, 'its winter state');
  const s = mine.winter.surf;
  assert.ok(s.roof.d > 0.05 && s.bonnet.d > 0.04 && s.boot.d > 0.04, `snow on it ${[s.roof.d, s.bonnet.d, s.boot.d].map((d) => d.toFixed(3))}`);
  for (const c of cars.filter((c) => c.lap)) assert.ok((c.winter?.surf.roof.d ?? 0) < 0.01, 'a car driving its lap: none');
});

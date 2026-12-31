import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField, SURFACES } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke, normalizeRiver, riverArrows } from '../src/world/gen/terrain/terrainLayer.js';
import { pathProfile, pathSpeeds, pathFlow, pathStations } from '../src/world/gen/terrain/waterPaths.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { stepRivers } from '../src/sim/river.js';
import { stepStirrers, flowAt } from '../src/sim/stirrers.js';
import { MAT } from '../src/sim/materials.js';

/**
 * Water paths in the terrain editor (FEAT-235 W1): the 〰 River tool's paths along waypoints (kind,
 * width, depth, banks, lining, level and fall, flow, source), the current they give the simulation
 * (sim/river.js: v = Q / A, round what stands in them) and what it does to things in the water
 * (sim/stirrers.js streamStep): an empty crate carried, a heavy rock staying and the stream going
 * round it, a loaded crate aground in the shallows.
 */
const H = 0.2;
const BASE = 2;
/** A 40 × 16 m terrain with water paths laid by the River tool's stroke (x along it −18 … 18, z 0). */
function pathScene(strokes, { layerOnly = false } = {}) {
  const tp = { width: 40, depth: 16, base: BASE, surface: 'grass', areas: [] };
  const p = resolveParams(MODELS.terrain, tp);
  const D = layerFor(p);
  for (const s of strokes) applyStroke(D, { tool: 'river', points: [[-18, 0], [18, 0]], width: 4, depth: 0.8, flow: 2, base: BASE, ...s }, groundSampler(terrainField(p, H)));
  tp.layer = encodeLayer(D);
  if (layerOnly) return { tp, D };
  const sim = createSimulation({ world: { size: [40, 6, 16], h: H }, weather: { ambient: 15, windSpeed: 0, rain: 0 }, noFire: true, objects: [{ type: 'terrain', x: 20, z: 8, params: tp }] });
  return { sim, w: sim.world, tp, D };
}
/** The rivers and what floats in them, stepped (only the water: the rest of the world is not needed). */
function run(sim, T, dt = 0.05) {
  for (let s = 0; s < T - 1e-9; s += dt) {
    stepRivers(sim, dt);
    stepStirrers(sim, dt);
    sim.world.time += dt;
  }
}
const crate = (x, z, extra = {}) => ({ kind: 'crate', p: [x, 3, z], r: 0.45, half: 0.45, mass: 25, rot: [0, 0, 0], v: [0, 0, 0], ...extra });
/** A block of rock standing up through the water at (x, z) (the world's frame), size m across. */
function rock(w, x, z, size = 1.2) {
  for (let a = x - size / 2 + H / 2; a < x + size / 2; a += H) for (let b = z - size / 2 + H / 2; b < z + size / 2; b += H) for (let y = 0.5; y < 3; y += H) w.mat[w.voxelAt(a, y, b)] = MAT.hillRock;
}

test('a water path: old river data loads as a stream; its fields, its waypoints kept through save and load', () => {
  // (a river as scenes saved it before W1: name, points, width, depth, flow, bank)
  const old = normalizeRiver({ id: 'river-1', name: 'Old', points: [[0, 0], [10, 0]], width: 3, depth: 0.6, flow: 4, bank: 'sand' });
  assert.equal(old.kind, 'stream');
  assert.equal(old.lining, 'earth');
  assert.equal(old.level, null, 'its water at the painted level, as before');
  assert.equal(old.fall, 0);
  assert.equal(old.source, 'spring');
  assert.equal(old.wp, undefined, 'no waypoint values of its own');
  assert.equal(old.bank, 'sand');
  // a new one: a stone channel falling 0.6 m, narrower at its middle waypoint, a pond its source
  const { tp } = pathScene([{ name: 'Race', kind: 'channel', points: [[-18, 0], [0, 0], [18, 0]], lining: 'stone', bankHeight: 0.4, level: 0.2, fall: 0.6, source: 'lake', sourceArea: 'Pond', mouth: 'sea', wp: [{}, { width: 2.5, depth: 0.6 }, {}] }], { layerOnly: true });
  const saved = JSON.parse(JSON.stringify(tp.layer));
  const back = decodeLayer(saved).rivers[0];
  assert.equal(back.kind, 'channel');
  assert.equal(back.lining, 'stone');
  assert.equal(back.level, 0.2);
  assert.equal(back.fall, 0.6);
  assert.equal(back.source, 'lake');
  assert.equal(back.sourceArea, 'Pond');
  assert.equal(back.mouth, 'sea');
  assert.deepEqual(back.wp[1], { width: 2.5, depth: 0.6 });
  // its profile: the level falls along it, the bed its depth under the water
  const prof = pathProfile(back);
  assert.ok(Math.abs(prof[0].level - 0.2) < 1e-9 && Math.abs(prof[2].level + 0.4) < 1e-9 && Math.abs(prof[1].level + 0.1) < 1e-9, prof.map((q) => q.level).join(' '));
  assert.ok(Math.abs(prof[1].bed - (prof[1].level - 0.6)) < 1e-9);
});

test('a water path: its channel dug to its depth under its falling level, lined, its banks raised; water in it', () => {
  // a stone channel falling 0.6 m, its water 0.2 m over the base ground at its start (higher than the land: banks hold it)
  const { w, D } = pathScene([{ kind: 'channel', lining: 'stone', bankHeight: 0.4, level: 0.2, fall: 0.6, depth: 0.8 }]);
  const cellAt = (x, z) => Math.floor((x - D.x0) / D.cell) + D.nx * Math.floor((z - D.z0) / D.cell);
  const g0 = BASE; // (the flat ground before it)
  for (const [x, lv] of [[-15, 0.2 - (0.6 * 3) / 36], [0, 0.2 - 0.3], [15, 0.2 - (0.6 * 33) / 36]]) {
    const c = cellAt(x, 0);
    const bed = g0 + D.dh[c];
    assert.ok(Math.abs(bed - (BASE + lv - 0.8)) < 0.03, `bed at x ${x}: ${bed.toFixed(2)} m (its level ${(BASE + lv).toFixed(2)} less 0.8)`);
    assert.equal(D.surfaces[D.surf[c] - 1], 'channelStone', 'a stone bed');
    // the wall beside it: at the bank height over the water where the land was lower
    const b = cellAt(x, 2.3);
    assert.ok(Math.abs(g0 + D.dh[b] - (BASE + lv + 0.4)) < 0.06, `bank at x ${x}: ${(g0 + D.dh[b]).toFixed(2)}`);
    assert.equal(D.surfaces[D.surf[b] - 1], 'masonry');
  }
  assert.ok(SURFACES.channelStone.fluid === 'water' && SURFACES.channelTimber.fluid === 'water');
  // in the world: water in the channel up to its level, falling along it
  const top = (x) => {
    const cx = Math.floor((20 + x) / H), cz = Math.floor(8 / H);
    for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(cx, y, cz)] === MAT.water) return (y + 1) * H;
    return null;
  };
  assert.ok(top(-15) != null && top(15) != null, 'water in it');
  assert.ok(top(-15) > top(15) + 0.3, `its water falls along it (${top(-15)} → ${top(15)} m)`);
  // the simulation's river along it: stations at its level, its flow downstream (+x)
  assert.equal(w.rivers.length, 1);
  const r = w.rivers[0];
  assert.ok(r.stations[0].p[1] > r.stations[r.stations.length - 1].p[1] + 0.3);
});

test('the flow along a path: downstream, faster where it is narrower, by its fall when no flow is given', () => {
  // narrower at the middle waypoint: 4 m wide, 2 m, 4 m
  const R = normalizeRiver({ points: [[-18, 0], [0, 0], [18, 0]], width: 4, depth: 0.8, flow: 2, wp: [{}, { width: 2 }, {}] });
  const v = pathSpeeds(R);
  assert.ok(v[1] > 1.8 * v[0], `faster in the narrows: ${v.map((x) => x.toFixed(2)).join(' → ')} m/s`);
  const ar = riverArrows(R, 2);
  assert.ok(ar.find((a) => Math.abs(a.x) < 1.01).speed > ar[0].speed, 'the arrows say so');
  // by its fall (flow 0): more fall, more flow; no source, still
  const f1 = pathFlow(normalizeRiver({ points: [[0, 0], [100, 0]], flow: 0, fall: 0.2 }));
  const f2 = pathFlow(normalizeRiver({ points: [[0, 0], [100, 0]], flow: 0, fall: 1 }));
  assert.ok(f1 > 0.3 && f2 > 2 * f1, `by the fall: ${f1.toFixed(2)} → ${f2.toFixed(2)} m³/s`);
  assert.equal(pathFlow(normalizeRiver({ points: [[0, 0], [100, 0]], source: 'none' })), 0);
  // in the world
  const { sim, w } = pathScene([{ points: [[-18, 0], [0, 0], [18, 0]], wp: [{}, { width: 2 }, {}] }]);
  run(sim, 1);
  const r = w.rivers[0];
  const k = (x) => r.stations.reduce((b, s, j) => (Math.abs(s.p[0] - (20 + x)) < Math.abs(r.stations[b].p[0] - (20 + x)) ? j : b), 0);
  assert.ok(r.v[k(0)] > 1.4 * r.v[k(-12)], `the simulation's v = Q / A: ${r.v[k(-12)].toFixed(2)} → ${r.v[k(0)].toFixed(2)} m/s`);
  const f = flowAt(w, 8, 8);
  assert.ok(f.v[0] > 0.3 && Math.abs(f.v[1]) < 0.2 * f.v[0], `downstream: ${f.v.map((x) => x.toFixed(2))}`);
  assert.ok(f.depth > 0.3, `deep: ${f.depth.toFixed(2)} m`);
  // a still canal: no current
  const still = pathScene([{ kind: 'canal', source: 'none' }]);
  run(still.sim, 1);
  assert.ok(Math.hypot(...flowAt(still.w, 20, 8).v) < 1e-6, 'no source: still water');
});

test('an old scene river (before W1) builds its running water: a current, and it pushes what floats', () => {
  const tp = { width: 40, depth: 16, base: BASE, surface: 'grass', areas: [] };
  const p = resolveParams(MODELS.terrain, tp);
  const D = layerFor(p);
  applyStroke(D, { tool: 'river', points: [[-18, 0], [18, 0]], width: 4, depth: 0.8, flow: 2, base: BASE }, groundSampler(terrainField(p, H)));
  const L = encodeLayer(D);
  // (its river as it was saved then: only these fields)
  L.rivers = [{ id: 'river-1', name: 'River 1', points: [[-18, 0], [18, 0]], width: 4, depth: 0.8, flow: 2, bank: 'mud' }];
  tp.layer = L;
  const sim = createSimulation({ world: { size: [40, 6, 16], h: H }, weather: { ambient: 15, windSpeed: 0, rain: 0 }, noFire: true, objects: [{ type: 'terrain', x: 20, z: 8, params: tp }] });
  assert.equal(sim.world.rivers?.length, 1);
  run(sim, 1);
  assert.ok(flowAt(sim.world, 20, 8).v[0] > 0.3);
});

test('an empty crate is carried downstream at about the water\'s speed, turning with the flow', () => {
  const { sim, w } = pathScene([{}]);
  run(sim, 1);
  const c = crate(6, 8.3);
  w.loose = [c];
  run(sim, 8);
  assert.ok(c.afloat, 'it floats');
  assert.ok(c.p[1] - 0.45 > flowAt(w, c.p[0], c.p[2]).surface - 0.06, 'high in the water (a draft of a few cm)');
  const x0 = c.p[0];
  run(sim, 5);
  const v = (c.p[0] - x0) / 5;
  const water = flowAt(w, c.p[0], c.p[2]).v[0];
  assert.ok(v > 0.8 * water && v <= 1.05 * water, `the crate drifts at ${v.toFixed(2)} m/s, the water ${water.toFixed(2)} m/s`);
  // a log (3 m of pine, 0.4 m across: 226 kg, a quarter of a metre deep in the water) let go across the stream:
  // slower to get going than a crate, and swung round to lie along the stream
  const log = { kind: 'log', p: [6, 3, 7.6], r: 0.2, half: 1.5, mass: 226, rot: [0, Math.PI / 2, 0], v: [0, 0, 0] };
  const e = crate(6, 8.6);
  w.loose = [log, e];
  run(sim, 2);
  assert.ok(log.afloat && log.v[0] < e.v[0], `after 2 s the log ${log.v[0].toFixed(2)}, the crate ${e.v[0].toFixed(2)} m/s`);
  run(sim, 10);
  const along = Math.abs(Math.cos(log.rot[1]));
  assert.ok(along > 0.9, `the log lies along the stream (|cos yaw| ${along.toFixed(2)})`);
});

test('a heavy rock stays and the stream splits round it: faster beside it, slack behind it, a crate drifts round', () => {
  const { sim, w } = pathScene([{}]);
  rock(w, 26, 8, 1.2);
  // a heavy loose stone on the bed further down (1.5 t/m³: it sinks), and its friction holds it
  const stone = { kind: 'stone', p: [32, 3, 8], r: 0.4, half: 0.4, mass: 800, rot: [0, 0, 0], v: [0, 0, 0] };
  w.loose = [stone];
  run(sim, 2);
  const r = w.rivers[0];
  assert.ok(r.obstacles.some((b) => Math.abs(b.x - 26) < 0.3 && Math.abs(b.z - 8) < 0.3 && b.R > 0.5), `the rock found in the stream: ${JSON.stringify(r.obstacles.map((b) => [b.x.toFixed(1), b.z.toFixed(1), b.R.toFixed(2)]))}`);
  assert.ok(r.obstacles.some((b) => b.loose === stone), 'the sunk stone too');
  const up = flowAt(w, 21, 8).v[0];
  const side = flowAt(w, 26, 9.05).v[0];
  const lee = flowAt(w, 27, 8).v[0];
  const lee2 = flowAt(w, 28.5, 8).v[0];
  const far = flowAt(w, 22.5, 8).v[0];
  assert.ok(side > 1.3 * up, `faster beside it: ${up.toFixed(2)} → ${side.toFixed(2)} m/s`);
  assert.ok(lee < 0.15 * up, `slack (an eddy) right behind it: ${lee.toFixed(2)} m/s`);
  assert.ok(lee2 < 0.6 * up, `slow in its lee: ${lee2.toFixed(2)} m/s`);
  assert.ok(far > 0.8 * up, 'the stream as it was further off');
  // split: the water goes out round it in front (away from its middle line on each side)
  assert.ok(flowAt(w, 24.8, 8.5).v[1] > 0.02 && flowAt(w, 24.8, 7.5).v[1] < -0.02, 'parting in front of it');
  // the stone did not move
  run(sim, 5);
  assert.ok(Math.hypot(stone.p[0] - 32, stone.p[2] - 8) < 0.01, `the stone stays (${stone.p[0].toFixed(3)}, ${stone.p[2].toFixed(3)})`);
  assert.ok(stone.onBed);
  // a crate let go upstream of the rock gets round it and on down
  const c = crate(18, 8.3);
  w.loose = [stone, c];
  let touched = false;
  for (let k = 0; k < 80 && c.p[0] < 30; k++) {
    run(sim, 0.5);
    touched ||= c.against;
  }
  assert.ok(c.p[0] > 30, `round the rock and on: x ${c.p[0].toFixed(2)} (it fetched up against it: ${touched})`);
});

test('in shallow water a loaded crate grounds and stays; the same in deep water floats on', () => {
  // a shallow stream (0.3 m) and a deep one (1.2 m)
  const shallow = pathScene([{ depth: 0.3, flow: 0.8 }]);
  run(shallow.sim, 1);
  const f = flowAt(shallow.w, 20, 8);
  assert.ok(f.depth < 0.45 && f.v[0] > 0.3, `shallow and running: ${f.depth.toFixed(2)} m, ${f.v[0].toFixed(2)} m/s`);
  // 400 kg in a 0.9 m crate: a draft of ~0.5 m
  const heavy = crate(10, 8, { mass: 400 });
  const light = crate(10, 9, { mass: 25 });
  shallow.w.loose = [heavy, light];
  run(shallow.sim, 6);
  assert.ok(heavy.aground && Math.abs(heavy.p[0] - 10) < 0.05, `the loaded crate aground, friction holds it (x ${heavy.p[0].toFixed(2)})`);
  assert.ok(light.afloat && light.p[0] > 11, `the empty one floats on (x ${light.p[0].toFixed(2)})`);
  const deep = pathScene([{ depth: 1.2, width: 4, flow: 3 }]);
  run(deep.sim, 1);
  const h2 = crate(10, 8, { mass: 400 });
  deep.w.loose = [h2];
  run(deep.sim, 6);
  assert.ok(h2.afloat && h2.p[0] > 11, `in deep water it floats on (x ${h2.p[0].toFixed(2)})`);
});

test('the cost of a river with what is in it, per step (the rivers and the loose things)', () => {
  const { sim, w } = pathScene([{}]);
  rock(w, 26, 8, 1.2);
  rock(w, 14, 7.5, 0.8);
  w.loose = Array.from({ length: 10 }, (_, k) => crate(4 + k * 2.5, 7.4 + (k % 3) * 0.6));
  run(sim, 2);
  const N = 200;
  const t0 = performance.now();
  run(sim, N * 0.05);
  const ms = (performance.now() - t0) / N;
  console.log(`water paths: ${ms.toFixed(3)} ms a step (one 36 m river, ${w.rivers[0].stations.length} stations, ${w.rivers[0].obstacles.length} rocks, 10 crates)`);
  assert.ok(ms < 3, `${ms.toFixed(2)} ms a step`);
  // and the stations: one every 0.5 m
  assert.equal(pathStations(normalizeRiver({ points: [[0, 0], [10, 0]] })).length, 21);
});

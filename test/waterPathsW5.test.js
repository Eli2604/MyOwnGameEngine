import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { followPaths, linkToPath, BANK_STRUCTURES, onPathKind } from '../src/world/gen/terrain/pathStructures.js';
import { stepRivers } from '../src/sim/river.js';
import { stepWaterForce } from '../src/sim/waterForce.js';
import { stepStirrers, flowAt, segClosest, knockLoose } from '../src/sim/stirrers.js';
import { MAT } from '../src/sim/materials.js';
import { LOOSE_FILES } from '../src/render/loose.js';
import RULES from '../src/files/rules/waterPaths.json' with { type: 'json' };

/**
 * FEAT-235, WP-W5 (water paths, continued): a spout and a tipping trough on a path's bank follow the path when it
 * moves; a reach's surface slopes with the flow through it and a gate let go sends a wave down the reach below; a
 * rock under the surface bends the stream by the share of the depth it takes; loose things in the stream knock
 * against each other; a loose log floats about half under and drifts.
 */
const H = 0.2;
/** A 40 × 16 m terrain with a path along x (−18 … 18 at z 0, the world's 2 … 38 at z 8.1), its middle waypoint bent. */
function terrainWith(stroke = {}, bend = 0) {
  const tp = { width: 40, depth: 16, base: 2, surface: 'grass', areas: [] };
  const p = resolveParams(MODELS.terrain, tp);
  const D = layerFor(p);
  applyStroke(D, { tool: 'river', kind: 'channel', name: 'Leat', points: [[-18, 0], [0, bend], [18, 0]], width: 3, depth: 0.8, flow: 1.2, base: 2, lining: 'stone', bankHeight: 0.6, ...stroke }, groundSampler(terrainField(p, H)));
  tp.layer = encodeLayer(D);
  return { type: 'terrain', x: 20, z: 8, params: tp, id: decodeLayer(tp.layer).rivers[0].id };
}
function scene(structures = [], stroke = {}, extra = []) {
  const T = terrainWith(stroke);
  const id = T.id;
  delete T.id;
  const sim = createSimulation({ world: { size: [40, 8, 16], h: H }, weather: { ambient: 15, windSpeed: 0, rain: 0 }, noFire: true, objects: [T, ...structures.map(([type, s, params]) => ({ type, params, onPath: { path: id, s } })), ...extra] });
  return { sim, w: sim.world, r: sim.world.rivers[0] };
}
function run(sim, T, dt = 0.05) {
  for (let s = 0; s < T - 1e-9; s += dt) {
    stepRivers(sim, dt);
    if (sim.world.sluices?.length) stepWaterForce(sim, dt);
    stepStirrers(sim, dt);
    sim.world.time += dt;
  }
}
const crate = (x, z, extra = {}) => ({ kind: 'crate', p: [x, 3, z], r: 0.45, half: 0.45, mass: 25, rot: [0, 0, 0], v: [0, 0, 0], ...extra });

test('a spout and a tipping trough on a path\'s bank follow the path when it is moved, on their side, their turn kept', () => {
  assert.ok(onPathKind('spout') && onPathKind('tipFrame') && onPathKind('sluice') && !onPathKind('crate'));
  assert.deepEqual(Object.keys(BANK_STRUCTURES), ['spout', 'tipFrame']);
  const T = terrainWith();
  delete T.id;
  // a spout dropped 2.5 m to the path's left (+z: its left looking down it), turned to pour across it, and 10° more
  const spout = { type: 'spout', params: {}, x: 26.3, z: 10.6, rotation: 100 };
  // a tipping trough's frame on its right bank further down, facing it
  const trough = { type: 'tipFrame', params: {}, x: 30.1, z: 5.1, rotation: -90 };
  const objects = [T, spout, trough];
  const a = linkToPath(objects, spout, H), b = linkToPath(objects, trough, H);
  assert.ok(a && Math.abs(a.s - 24.2) < 0.01 && Math.abs(a.lat - 2.5) < 0.01 && Math.abs(a.turn - 10) < 0.01, JSON.stringify(a));
  assert.ok(b && b.lat < -2.5 && !b.turn, JSON.stringify(b));
  assert.deepEqual([spout.x, spout.z, spout.rotation], [26.3, 10.6, 100], 'linked where it was let go');
  // too far off: let go
  const far = { type: 'spout', params: {}, x: 20, z: 15.9, onPath: { path: 'x', s: 1, lat: 3 } };
  assert.equal(linkToPath([T, far], far, H), null);
  assert.equal(far.onPath, undefined);
  // the path moved: its middle waypoint 3 m to the side (+z)
  const B = terrainWith({}, 3);
  delete B.id;
  objects[0] = B;
  assert.equal(followPaths(objects, H), 2);
  // (the path there 6.2 m past its bent middle: 1.97 m to the side; the spout 2.5 m to its left of that)
  assert.ok(spout.z > 12.3 && spout.z < 12.8, `the spout came with it, still 2.5 m to its left: z ${spout.z}`);
  assert.ok(trough.z > 6.5 && trough.z < 7.4, `the trough too, on its right bank: z ${trough.z}`);
  assert.ok(Math.abs(spout.rotation - 100) > 5 && Math.abs(trough.rotation + 90) > 5, `both turned with the bend (${spout.rotation}°, ${trough.rotation}°)`);
  // (the spout's turn beyond facing the path kept: 10° more than the trough's facing on the other side, both on the same leg)
  assert.ok(Math.abs(((spout.rotation - trough.rotation - 180 - 10 + 540) % 360) - 180) < 1e-6, `${spout.rotation} vs ${trough.rotation}`);
  // saved and loaded: the link is plain data
  assert.deepEqual(JSON.parse(JSON.stringify(spout.onPath)), spout.onPath);
});

test('a reach slopes with the flow through it (its volume kept) and lies level when still', () => {
  // a weir spilling what the path brings: its reach runs 1.2 m³/s through
  const { sim, r } = scene([['weir', 18, { height: 0.9 }]], { lining: 'earth', flow: 2.4, depth: 0.6 });
  run(sim, 60);
  const X = r.reach.R[0];
  const n = X.k1 - X.k0;
  assert.ok(X.off[0] > X.off[n - 1] + 1e-4, `its surface falls along it: ${X.off[0].toFixed(4)} → ${X.off[n - 1].toFixed(4)} m`);
  const mean = X.off.reduce((s, v, i) => s + v * X.a[i], 0) / X.A;
  assert.ok(Math.abs(mean) < 1e-9, 'its volume its level\'s');
  // the slope Manning's: S = (n·Q)² / (A²·R^(4/3)) at its middle
  const k = X.k0 + (n >> 1), s = r.stations[k];
  const y = X.level - s.bed, b = 2 * s.half, A = b * y, R = A / (b + 2 * y);
  const S = Math.min(RULES.reach.maxSlope, (RULES.manning.earth * r.reachQ[k]) ** 2 / (A * A * R ** (4 / 3)));
  const here = (X.off[(n >> 1) - 1] - X.off[(n >> 1) + 1]) / (X.ds[(n >> 1) - 1] + X.ds[n >> 1]);
  assert.ok(Math.abs(here - S) < 0.2 * S, `the slope at its middle ${here.toExponential(2)}, Manning's ${S.toExponential(2)}`);
  // a gate shut at its foot, nothing let in at its top (no source): the reach behind it still, one level
  const g = scene([['sluice', 18, { openAt: 0, latch: 400 }]], { source: 'none' });
  run(g.sim, 20);
  const L = g.r.reach.R[0];
  assert.ok(L.qin === 0 && L.qout === 0 && Math.max(...L.off) - Math.min(...L.off) < 1e-9, `still below the shut gate: one level (${Math.min(...L.off).toFixed(4)} … ${Math.max(...L.off).toFixed(4)})`);
});

test('a gate let go sends a wave down the reach below it at √(g·y) + v, spent at its foot', () => {
  const { sim, w, r } = scene([['sluice', 8, { openAt: 20, latch: 400 }]]);
  run(sim, 19.9);
  const X = r.reach.R[1];
  assert.equal(X.wave, null);
  const base = X.level;
  const y = base - X.floor;
  run(sim, 0.6);
  assert.ok(w.sluices[0].open && X.wave, 'let go: a wave started');
  const x0 = X.front, t0 = w.time;
  run(sim, 1.5);
  assert.ok(X.front > x0, `its front runs down: ${x0.toFixed(2)} → ${X.front.toFixed(2)} m`);
  const c = (X.front - x0) / (w.time - t0);
  assert.ok(c > Math.sqrt(9.81 * y) * 0.95 && c < Math.sqrt(9.81 * y) + 2.5, `at ${c.toFixed(2)} m/s (√(g·y) ${Math.sqrt(9.81 * y).toFixed(2)})`);
  // behind its front the water stands higher than ahead of it (the gate drawn up as it swings: the water coming on)
  run(sim, 2);
  const i = X.along.findIndex((s) => s > X.front);
  assert.ok(i > 1, 'stations ahead of it');
  assert.ok(X.off[0] > X.off[i + 1] + 0.01, `higher behind it (${X.off[0].toFixed(3)}) than ahead (${X.off[i + 1].toFixed(3)})`);
  assert.ok(r.stations[X.k0].p[1] >= r.stations[X.k0 + i + 1].p[1], 'the voxels follow');
  run(sim, X.len / c);
  assert.equal(X.wave, null, 'spent at the reach\'s foot');
});

/** A block of rock in the channel at (x, z), size m across, its top at y (the world's). */
function rock(w, x, z, size, top) {
  for (let a = x - size / 2 + H / 2; a < x + size / 2; a += H) for (let b = z - size / 2 + H / 2; b < z + size / 2; b += H) for (let y = 0.5; y < top; y += H) w.mat[w.voxelAt(a, y, b)] = MAT.hillRock;
}

test('a rock under the surface bends the stream by the share of the depth it takes, faster over it', () => {
  const run2 = (top) => {
    const { sim, w, r } = scene([], { depth: 1.2, flow: 2.4, width: 4 });
    run(sim, 1);
    const surf = flowAt(w, 20, 8.1).surface;
    rock(w, 26, 8.1, 1.2, top(surf));
    run(sim, 1.5);
    return { w, r, surf };
  };
  const sub = run2((s) => s - 0.5);
  const b = sub.r.obstacles.find((q) => Math.abs(q.x - 26) < 0.3);
  assert.ok(b && b.f > RULES.obstacles.submergedMin && b.f < 1, `found under the surface, taking ${b?.f.toFixed(2)} of the depth`);
  const up = flowAt(sub.w, 21, 8.1).v[0];
  const over = flowAt(sub.w, 26, 8.1).v[0];
  const lee = flowAt(sub.w, 27, 8.1).v[0];
  assert.ok(over > 1.1 * up, `faster over it: ${up.toFixed(2)} → ${over.toFixed(2)} m/s`);
  assert.ok(lee < 0.9 * up, `slower in its lee: ${lee.toFixed(2)} m/s`);
  // one up through the surface bends it more: stopped at it, slacker behind it
  const out = run2((s) => s + 0.6);
  assert.equal(out.r.obstacles.find((q) => Math.abs(q.x - 26) < 0.3)?.f, 1);
  assert.ok(flowAt(out.w, 27, 8.1).v[0] < lee, 'a rock through the surface leaves a slacker lee');
  // a low bump on the bed is its roughness, not a rock
  const low = run2((s) => s - 1.1);
  assert.ok(!low.r.obstacles.some((q) => Math.abs(q.x - 26) < 0.3), 'a bump under a third of the depth: no obstacle');
});

test('loose things in the stream knock against each other: pushed apart by their masses, carried on together', () => {
  // the closest points of two segments
  assert.deepEqual(segClosest(0, 0, 2, 0, 1, 1, 1, 3), [1, 0, 1, 1]);
  assert.deepEqual(segClosest(0, 0, 2, 0, 3, -1, 3, 1), [2, 0, 3, 0]);
  assert.deepEqual(segClosest(0, 0, 0, 0, 1, 1, 1, 1), [0, 0, 1, 1]);
  assert.deepEqual(segClosest(0, 0, 4, 0, 1, 0.5, 3, 0.5), [1, 0, 1, 0.5], 'parallel: a pair of the overlap');
  // a heavy log onto a light crate: the crate moves the more, their closing speed taken away
  const log = { kind: 'log', p: [0, 0, 0], r: 0.28, half: 1.4, mass: 350, rot: [0, 0, 0], v: [1, 0, 0] };
  const c = crate(0, 0, { p: [1.75, 0, 0], v: [0, 0, 0] });
  knockLoose([log, c]);
  assert.ok(c.p[0] > 1.83 && log.p[0] > -0.01, `the crate shoved on (${c.p[0].toFixed(3)}), the log hardly (${log.p[0].toFixed(3)})`);
  assert.ok(c.v[0] > log.v[0] && log.v[0] < 1 && log.v[0] > 0.8, `it pushes the crate on: ${log.v[0].toFixed(2)} / ${c.v[0].toFixed(2)} m/s`);
  assert.ok(log.knocked && c.knocked);
  // in a stream: crates let go on top of each other drift apart and down it, never through each other
  const { sim, w } = scene([], { depth: 1.0, flow: 2, width: 4 });
  run(sim, 1);
  w.loose = [crate(6, 8.1), crate(6.3, 8.1), crate(6.1, 8.5), { kind: 'log', p: [4, 3, 8.1], r: 0.28, half: 1.4, mass: 340, rot: [0, Math.PI / 2, 0], v: [0, 0, 0] }];
  const x0 = w.loose.map((o) => o.p[0]);
  let worst = 0;
  for (let k = 0; k < 100; k++) {
    run(sim, 0.1);
    const L = w.loose;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) worst = k > 2 ? Math.max(worst, 0.9 - Math.hypot(L[i].p[0] - L[j].p[0], L[i].p[2] - L[j].p[2])) : worst;
  }
  assert.ok(worst < 0.05, `the crates kept apart (the worst overlap after the first steps ${worst.toFixed(3)} m)`);
  assert.ok(w.loose.every((o, i) => o.p[0] > x0[i] + 1.5), `all carried down the stream: ${w.loose.map((o) => o.p[0].toFixed(1)).join(', ')}`);
});

test('a loose log from the library floats about half under and drifts down the stream along it', () => {
  assert.ok(MODELS.looseProps.params.kind.options.includes('log'));
  const built = MODELS.looseProps.build(resolveParams(MODELS.looseProps, { kind: 'log', count: 1 }));
  const L = built.loose[0];
  const { r, half, density } = RULES.log;
  assert.deepEqual([L.kind, L.r, L.half], ['log', r, half]);
  assert.ok(Math.abs(L.mass - density * Math.PI * r * r * 2 * half) < 1, `its mass its wood's: ${L.mass} kg`);
  // drawn from the library's dead log
  assert.ok(existsSync(new URL(`../public/library/objects/${LOOSE_FILES.log.id}/entry.json`, import.meta.url)), LOOSE_FILES.log.id);
  // put in the stream across it (turned 90°)
  const { sim, w } = scene([], { depth: 1.0, flow: 2, width: 4 }, [{ type: 'looseProps', params: { kind: 'log', count: 1 }, x: 6, z: 8.1, rotation: 90 }]);
  const log = w.loose.find((o) => o.kind === 'log');
  assert.ok(Math.abs(Math.abs(Math.sin(log.rot[1])) - 1) < 1e-6, `placed across the stream: yaw ${log.rot[1].toFixed(2)}`);
  run(sim, 3);
  assert.ok(log.afloat, 'it floats');
  const surf = flowAt(w, log.p[0], log.p[2]).surface;
  const under = (surf - (log.p[1] - r)) / (2 * r);
  assert.ok(Math.abs(under - density / 1000) < 0.15, `${(under * 100).toFixed(0)} % of it under the water (its wood ${density} kg/m³)`);
  const x0 = log.p[0];
  run(sim, 12);
  assert.ok(log.p[0] > x0 + 3, `drifted down the stream: ${x0.toFixed(1)} → ${log.p[0].toFixed(1)} m`);
  assert.ok(Math.abs(Math.cos(log.rot[1])) > 0.9, `swung to lie along it (|cos yaw| ${Math.abs(Math.cos(log.rot[1])).toFixed(2)})`);
});

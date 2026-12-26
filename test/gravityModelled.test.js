import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { launchVoxel } from '../src/sim/vessels.js';
import { basinSlope, GRAVITY_RULES } from '../src/sim/zoneModelled.js';
import { basinsOf, basinSheet } from '../src/render/waterSurface.js';

/**
 * FEAT-261 (WP-GRAV): the gravity lab without voxels where things move. Its crates are the library's loose crates
 * (rigid bodies of their file, moved by the zone's pull), what is knocked loose in a zone flies as rigid fragments,
 * its fountains are drawn from their file over hidden voxels and their water is one sheet lying across the pull.
 */
const LAB = JSON.parse(readFileSync(new URL('../public/examples/scenes/gravityLab/gravityLab.scene.json', import.meta.url), 'utf8')).scene;
const lab = () => createSimulation({ ...LAB, rigidBodies: true });

// (what may still be drawn as its voxels: what stands, never moves as a thing; the fountain's water is the water's)
const STANDING = new Set(['tree', 'brazier', 'wall', 'waterJet']);

/** The objects whose voxels are drawn as voxels: type → count (the ground: '-'). */
function shownVoxels(w) {
  if (w.listDirty) w.rebuildLists();
  const out = new Map();
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.flags[i] & F_HIDDEN) continue;
    const o = w.owner[i];
    const type = o < 0 ? '-' : w.objectTree[o]?.rec?.type ?? '?';
    const key = type === 'waterJet' && w.mat[i] !== MAT.water ? 'waterJet (its stone or bronze)' : type;
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

test('the gravity lab draws no movable thing as voxels; its crates are loose crates, moved by each bay\'s pull', () => {
  assert.ok(!LAB.objects.some((o) => o.type === 'crate'), 'no voxel crate in the scene');
  const sim = lab();
  const w = sim.world;
  const shown = shownVoxels(w);
  for (const type of shown.keys()) assert.ok(type === '-' || STANDING.has(type), `${type} drawn as voxels (${shown.get(type)})`);
  const crates = w.loose.filter((o) => o.kind === 'crate');
  assert.equal(crates.length, 9, 'three loose crates in each bay');
  const y0 = crates.map((o) => o.p[1]), x0 = crates.map((o) => o.p[0]);
  for (let t = 0; t < 5; t += 0.1) sim.step(0.1);
  assert.ok(crates.every((o) => o.rigid || o.gone), 'each a rigid body (or broken into its splinters)');
  const bay = (o, k) => (x0[k] < 12 ? 0 : x0[k] < 23 ? 1 : 2);
  const weightless = crates.filter((o, k) => bay(o, k) === 0);
  assert.ok(weightless.every((o) => o.p[1] > y0[crates.indexOf(o)] + 0.3), `weightless they lift off (${weightless.map((o) => o.p[1].toFixed(2))})`);
  const moon = crates.filter((o, k) => bay(o, k) === 1);
  assert.ok(moon.every((o) => Math.abs(o.p[1] - y0[crates.indexOf(o)]) < 0.3), 'on the moon they stay put');
  const side = crates.filter((o, k) => bay(o, k) === 2 && !o.gone);
  assert.ok(side.length && side.every((o) => o.p[0] > x0[crates.indexOf(o)] + 0.3 && o.p[0] < 34.65), `sideways they slide to the bay's wall (${side.map((o) => o.p[0].toFixed(2))})`);
  // (and still nothing movable drawn as voxels: no debris cubes, no voxel chunks in a zone)
  for (const type of shownVoxels(w).keys()) assert.ok(type === '-' || STANDING.has(type), `${type} drawn as voxels after 5 s`);
  assert.equal(w.rigidChunks.length, 0, 'no voxel chunk flying');
});

test('what is knocked loose in a zone flies as rigid fragments, not voxel cubes or voxel chunks', () => {
  // (a grenade's blast shatters a built thing's voxels into bits at this voxel size, sim/shatter.js: drawn as bits;
  // what is thrown out whole, a crater's ejecta, a falling piece, a dropped chunk, is what is meant here)
  const scene = {
    world: { size: [12, 8, 12], h: 0.2, ground: 'concrete' }, weather: { ambient: 15, humidity: 0.5, windSpeed: 0, rain: 0 }, rigidBodies: true,
    objects: [{ type: 'gravityZone', params: { shape: 'box', width: 10, height: 10, depth: 10, edge: 0.5, strength: 0 }, x: 6, z: 6, y: -2 }, { type: 'wall', params: { length: 3, height: 1.2, thickness: 0.2, material: 'brick' }, x: 6, z: 6 }],
  };
  const sim = createSimulation(scene);
  const w = sim.world;
  if (w.listDirty) w.rebuildLists();
  const brick = [];
  for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === 1) brick.push(w.solids[k]);
  // (six voxels thrown off its foot, and its top row knocked off as one piece)
  const top = Math.max(...brick.map((i) => w.coords(i)[1]));
  const low = brick.filter((i) => w.coords(i)[1] < top);
  for (const i of low.slice(0, 6)) launchVoxel(w, i, [0.5, 1, 0]);
  const row = brick.filter((i) => w.coords(i)[1] === top);
  sim.rigid.knockChunk(row, [0, 0.5, 0]);
  assert.ok(w.debris.length === 6 && w.rigidChunks.length === 1, 'thrown out as voxels and a chunk');
  sim.step(0.05);
  assert.equal(w.debris.length, 0, 'no voxel cube flying');
  assert.equal(w.rigidChunks.length, 0, 'no voxel chunk flying');
  const F = w.rigidFragments;
  assert.equal(F.filter((f) => f.name === 'zone debris').length, 6, 'each a fragment of its brick');
  const C = F.find((f) => f.name === 'zone chunk');
  assert.ok(C && Math.abs(C.mass - row.length * 1900 * 0.2 ** 3) < 0.3 * row.length * 1900 * 0.2 ** 3, `the chunk one hull of its mass (${C?.mass})`);
  const y = C.body.pos[1];
  for (let t = 0; t < 2; t += 0.05) sim.step(0.05);
  assert.ok(C.body.pos[1] > y + 0.5, `drifting up, weightless (${y.toFixed(2)} → ${C.body.pos[1].toFixed(2)})`);
});

test('a fountain basin\'s water lies across the pull: level weightless and on the moon, tilted sideways', () => {
  const R = GRAVITY_RULES.basin;
  assert.deepEqual(basinSlope([0, 0, 0], R, [9, 9]), [0, 0], 'weightless: level');
  assert.deepEqual(basinSlope([0, -1.62, 0], R), [0, 0]);
  const s = basinSlope([9.81, -3.924, 0], R);
  assert.ok(Math.abs(s[0] - 2.5) < 1e-6 && s[1] === 0, `sideways: ${s}`);
  assert.ok(Math.abs(Math.hypot(...basinSlope([9.81, 0, 9.81], R)) - R.maxSlope) < 1e-9, 'at most maxSlope');
  const sim = lab();
  const w = sim.world;
  for (let t = 0; t < 6; t += 0.1) sim.step(0.1);
  const J = [...w.waterJets].sort((a, b) => a.basin.c[0] - b.basin.c[0]);
  assert.ok(Math.hypot(...J[0].tilt) < 0.01 && Math.hypot(...J[1].tilt) < 0.01, 'level in the weightless and the moon bays');
  assert.ok(Math.abs(J[2].tilt[0] - 2.5) < 0.05, `eased to the sideways pull's slope (${J[2].tilt})`);
  // drawn: one round sheet each, the sideways one up its +x side to its brim, down its -x side
  const B = basinsOf(w).sort((a, b) => a.c[0] - b.c[0]);
  assert.equal(B.length, 3, 'each jet\'s basin a sheet');
  const sheet = basinSheet(B[2]);
  const ys = [];
  for (let q = 0; q < sheet.pos.length; q += 3) ys.push([sheet.pos[q] - B[2].c[0], sheet.pos[q + 1] - B[2].level]);
  const hi = Math.max(...ys.map((v) => v[1])), lo = Math.min(...ys.map((v) => v[1]));
  assert.ok(Math.abs(hi - B[2].brim) < 1e-6 && lo < -0.1, `tilted between its bed and its brim (${lo.toFixed(2)}..${hi.toFixed(2)})`);
  assert.ok(ys.filter((v) => v[0] > 0.3).every((v) => v[1] > 0), 'the water up the side it is pulled to');
  const flat = basinSheet(B[0]);
  for (let q = 1; q < flat.pos.length; q += 3) assert.equal(flat.pos[q], B[0].level);
});

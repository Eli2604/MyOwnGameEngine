// FEAT-363 WP-STUDS3: a rigid lump lifted and put back keeps its cells' studs (sim/movingBody.js: world.stud and
// world.studVoxel carried, as sim/vessels.js launchVoxel carries them for a flying piece); far (coarse) chunks of the
// smooth world surface draw a thin wall thin (render/mesher.js coarseThinCell, coarseThin; render/worldSurface.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { FAILURE, isSheet, isStudVoxel, studShareAt } from '../src/sim/failure.js';
import { makeMovingBody, restamp } from '../src/sim/movingBody.js';
import { launchVoxel } from '../src/sim/vessels.js';
import { meshChunk, meshFromSamples, thinFace, thinSpan, coarseThinCell, coarseThin, THIN_STEPS, THIN_SPAN, SPAN_STEPS } from '../src/render/mesher.js';
import { thinCode } from '../src/render/thinVoxels.js';
import { WorldSurface } from '../src/render/worldSurface.js';

const H = 0.1;
const SKIN = FAILURE.studWall.skin / H;
const wood = MAT[FAILURE.studWall.stud.material];
const empty = () => createSimulation({ noFire: true, world: { size: [10, 4, 8], h: H, ground: 'soil' }, objects: [] });

test('a lump of stud wall lifted and put back keeps its studs (sim/movingBody.js)', () => {
  const sim = empty(), w = sim.world;
  // a piece of wall: a skin cell with a stud's share, the gap's stud voxel, a bare skin cell
  const a = w.idx(50, 5, 40), b = w.idx(51, 5, 40), c = w.idx(52, 5, 40);
  w.setVoxel(a, MAT.plaster, { density: SKIN, stud: 0.28 });
  w.setVoxel(b, wood, { density: 0.45, studVoxel: true });
  w.setVoxel(c, MAT.plaster, { density: SKIN });
  const B = makeMovingBody(w, [a, b, c], null, { pose: { p: [5.1, 0.55, 4.05], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  assert.deepEqual(B.opt, ['stud', 'studVoxel'], 'its studs kept with it');
  // moved 1 m along z and put back
  const r = restamp(w, B, { p: [5.1, 0.55, 5.05], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  assert.equal(r.placed, 3);
  const a2 = w.idx(50, 5, 50), b2 = w.idx(51, 5, 50), c2 = w.idx(52, 5, 50);
  assert.equal(w.mat[a], 0, 'lifted');
  assert.equal(studShareAt(w, a), 0, 'the old cell has no stud left');
  assert.ok(!isStudVoxel(w, b), 'nor a stud voxel');
  assert.ok(Math.abs(studShareAt(w, a2) - 0.28) < 1e-6, 'the skin cell keeps its stud share where it is put back');
  assert.ok(isStudVoxel(w, b2) && !isSheet(w, b2), 'the stud voxel is a stud still, never a sheet');
  assert.equal(studShareAt(w, c2), 0, 'the bare skin stays bare');
  assert.ok(isSheet(w, c2), 'a sheet still');
  // the body as a rigid lump (physics/simPhysics.js knockChunk's way: its cells cleared, held off the grid, put back)
  for (const i of [a2, b2, c2]) w.clearVoxel(i);
  B.nCells = 0;
  B.copies.fill(0);
  B.at.fill(-1);
  B.cells.clear();
  restamp(w, B, { p: [5.1, 0.55, 3.05], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  assert.ok(Math.abs(studShareAt(w, w.idx(50, 5, 30)) - 0.28) < 1e-6 && isStudVoxel(w, w.idx(51, 5, 30)), 'held off the grid and stamped: the same');
});

test('a body with no studs carries none, and its world gets no stud arrays', () => {
  const w = new World({ size: [2, 2, 2], h: H });
  const i = w.idx(5, 5, 5);
  w.setVoxel(i, MAT.brick);
  const B = makeMovingBody(w, [i], null, { pose: { p: [0.55, 0.55, 0.55], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  assert.deepEqual(B.opt, []);
  restamp(w, B, { p: [0.55, 0.55, 0.85], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  assert.equal(w.stud, null);
  assert.equal(w.studVoxel, null);
});

test('a stud voxel thrown off lands as a stud (sim/vessels.js launchVoxel)', () => {
  const sim = empty(), w = sim.world;
  const i = w.idx(51, 5, 40);
  w.setVoxel(i, wood, { density: 0.45, studVoxel: true });
  launchVoxel(w, i, [1, 0, 0]);
  assert.equal(w.debris[w.debris.length - 1].studVoxel, true);
  assert.ok(!isStudVoxel(w, i), 'its cell cleared');
});

test('a coarse sample\'s slab from its 2³ fine ones (render/mesher.js coarseThinCell)', () => {
  // a stud wall's skins in cells side by side (x 51, 52), each on its outer face: the near one against its cell's
  // low side, the far one against its high side
  const sim = empty(), w = sim.world;
  for (let y = 1; y <= 24; y++)
    for (let z = 20; z <= 60; z++) {
      w.setVoxel(w.idx(51, y, z), MAT.plaster, { density: SKIN });
      w.setVoxel(w.idx(52, y, z), MAT.plaster, { density: SKIN });
    }
  const near = thinCode(w, w.idx(51, 10, 40));
  const t = Math.round(SKIN * THIN_STEPS) / THIN_STEPS;
  assert.ok(Math.abs(thinSpan(near).lo) < 1e-9 && Math.abs(thinSpan(near).hi - t) < 1e-9, 'the near skin against its cell\'s low side');
  // (fine: a face past its sample's middle as far in as the middle)
  assert.equal(thinFace(near, 0, 1), 0);
  // coarse 25 (fine 50, 51): the near skin in its high half; coarse 26 (52, 53): the far one in its low half
  const cell = (x0) => coarseThinCell((k) => !!w.mat[w.idx(x0 + (k & 1), 10 + ((k >> 1) & 1), 40 + ((k >> 2) & 1))], (k) => thinCode(w, w.idx(x0 + (k & 1), 10 + ((k >> 1) & 1), 40 + ((k >> 2) & 1))));
  const c25 = cell(50), c26 = cell(52);
  assert.ok(c25 >= THIN_SPAN && c26 >= THIN_SPAN, 'both thin');
  assert.equal(thinSpan(c25).a, 0);
  assert.ok(thinSpan(c25).lo === 0.5 && thinSpan(c25).hi <= 0.5 + t / 2 + 1 / SPAN_STEPS, `the near skin from its coarse cell's middle (${thinSpan(c25).hi})`);
  assert.ok(thinSpan(c26).hi === 0.5 && thinSpan(c26).lo >= 0.5 - t / 2 - 1 / SPAN_STEPS, 'the far skin up to its coarse cell\'s middle');
  assert.ok(Math.abs(thinFace(c26, 0, -1) - (0.5 - thinSpan(c26).lo)) < 1e-9 && thinFace(c26, 0, 1) === 0, 'its faces');
  assert.equal(thinFace(c26, 1, 1), -1, 'not thin up');
  // a skin at 50 too: 50 and 51 twins in one coarse cell, each on its outer face: a whole cube
  w.setVoxel(w.idx(50, 10, 40), MAT.plaster, { density: SKIN });
  assert.equal(cell(50), 0);
  w.clearVoxel(w.idx(50, 10, 40));
  // a sample thin another way (across z) among the wall's (across x) left out of the wall's span
  const across = (ax) => 1 + ax + 3 * 1 + 9 * 2;
  const mixed = coarseThinCell((k) => k < 3, (k) => (k < 2 ? across(0) : across(2)));
  assert.equal(thinSpan(mixed).a, 0, 'the axis most are thin across');
  assert.ok(thinSpan(mixed).lo > 0 && thinSpan(mixed).hi < 1, 'the other left out');
  // a whole cube among them: whole
  w.setVoxel(w.idx(53, 10, 41), MAT.brick);
  assert.equal(cell(52), 0);
});

test('a far chunk draws a thin wall thin, the same in a worker as in place (render/mesher.js coarseThin)', () => {
  // a one-voxel sheet (12.5 mm in a 10 cm cell, in its middle) at fine x = 17: coarse x 8, in its high half
  const code = 1 + 0 + 3 * 1 + 9 * (Math.round(SKIN * THIN_STEPS) - 1);
  const fineAt = (x, y, z) => (x === 17 && y >= 4 && y <= 24 && z >= 4 && z <= 24 ? MAT.plaster : 0);
  const box = [0, 0, 0, 16, 16, 16];
  const coarse = (X, Y, Z) => {
    for (let dy = 1; dy >= 0; dy--) for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) if (fineAt(2 * X + dx, 2 * Y + dy, 2 * Z + dz)) return MAT.plaster;
    return 0;
  };
  const cThin = (X, Y, Z) => coarseThinCell((k) => !!fineAt(2 * X + (k & 1), 2 * Y + ((k >> 1) & 1), 2 * Z + ((k >> 2) & 1)), (k) => (fineAt(2 * X + (k & 1), 2 * Y + ((k >> 1) & 1), 2 * Z + ((k >> 2) & 1)) ? code : 0));
  const xs = (m) => {
    const out = [];
    for (let v = 0; v < m.pos.length / 3; v++) {
      const y = m.pos[v * 3 + 1] / (2 * H) - 0.5, z = m.pos[v * 3 + 2] / (2 * H) - 0.5;
      if (y > 4 && y < 10 && z > 4 && z < 10) out.push(m.pos[v * 3] / (2 * H) - 0.5);
    }
    return out;
  };
  const opts = { sharpOf: () => 1, h: H, step: 2 };
  const whole = xs(meshChunk(coarse, box, opts));
  const thin = xs(meshChunk(coarse, box, { ...opts, thinAt: cThin }));
  assert.ok(whole.length && whole.every((x) => Math.abs(Math.abs(x - 8) - 0.5) < 0.05), 'a whole coarse cube without');
  const tq = Math.round(SKIN * THIN_STEPS) / THIN_STEPS;
  const hiFace = (Math.ceil(((1 + 0.5 + tq / 2) / 2) * SPAN_STEPS - 1e-6) / SPAN_STEPS) - 0.5;
  assert.ok(thin.length && thin.every((x) => x > 8 - 0.05 && x < 8 + hiFace + 0.05), `drawn from the middle to the sheet's face (${[...new Set(thin.map((x) => x.toFixed(3)))]})`);
  assert.ok(Math.max(...thin) - Math.min(...thin) < 0.4, 'under half a coarse cell, not a whole one');
  // the worker's job: the fine samples and their codes, made coarse there
  const o = [-6, -16, -6], n = [29, 49, 29];
  const fn = n.map((v) => 2 * v), fo = o.map((v) => 2 * v);
  const fine = new Uint8Array(fn[0] * fn[1] * fn[2]), fthin = new Uint8Array(fine.length);
  for (let z = 0, k = 0; z < fn[2]; z++) for (let y = 0; y < fn[1]; y++) for (let x = 0; x < fn[0]; x++, k++) {
    fine[k] = fineAt(fo[0] + x, fo[1] + y, fo[2] + z);
    if (fine[k]) fthin[k] = code;
  }
  assert.ok(coarseThin(fine, fthin, fn, n) instanceof Uint16Array);
  assert.equal(coarseThin(fine, new Uint8Array(fine.length), fn, n), null, 'none thin: none sent');
  const sharp = new Float32Array(256).fill(1), field = new Uint8Array(256);
  const r = meshFromSamples({ box, step: 2, h: H, sub: { o, n, data: fine, fine: fn, thin: fthin }, sharp, field });
  assert.deepEqual(xs(r.m), thin, 'the worker\'s mesh the one made in place');
});

test('the world surface\'s far chunks: a stud wall drawn thinner, a worker\'s the same (render/worldSurface.js)', async () => {
  const w = new World({ size: [6.4, 3.2, 6.4], h: H });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil);
  for (let y = 1; y < 24; y++) for (let z = 10; z < 50; z++) {
    w.setVoxel(w.idx(30, y, z), MAT.plaster, { density: SKIN });
    w.setVoxel(w.idx(32, y, z), MAT.plaster, { density: SKIN });
  }
  w.rebuildLists();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(300, 2, 300);
  const fakePool = () => ({ failed: null, jobs: 0, get free() { return 3; }, run(job) { this.jobs++; const copy = structuredClone(job); return Promise.resolve().then(() => meshFromSamples(copy)); } });
  const make = (pool) => {
    const s = new WorldSurface(new THREE.Scene());
    s.pool = pool;
    s.lodNear = 5;
    s.setWorld(w);
    s.setVisible(true);
    return s;
  };
  const xsOf = (s) => {
    const out = [];
    for (const b of s.batches) {
      if (!b.mesh) continue;
      const p = b.mesh.geometry.attributes.position.array;
      for (let v = 0; v < p.length / 3; v++) if (p[v * 3 + 1] > 0.6 && p[v * 3 + 1] < 1.8 && p[v * 3 + 2] > 2 && p[v * 3 + 2] < 4) out.push(p[v * 3]);
    }
    return out;
  };
  const here = make(null);
  for (let k = 0; k < 50 && !here.ready; k++) here.update(0, cam);
  for (let k = 0; k < 50 && (k < 3 || here.chunks.some((c) => c.dirty)); k++) here.update(0, cam);
  assert.ok(here.chunks.some((c) => c.lod === 1), 'coarse chunks');
  const xs = xsOf(here);
  // the two skins (3.0-3.0125 and 3.2875-3.3 m): coarse 15 (3.0-3.2) from 3.0 to its middle, 16 (3.2-3.4) from its middle
  assert.ok(xs.length && Math.min(...xs) > 2.99 && Math.max(...xs) < 3.31, `the wall within its skins' outer faces (${Math.min(...xs).toFixed(3)}-${Math.max(...xs).toFixed(3)}), not 2.9-3.4`);
  const pool = fakePool();
  const away = make(pool);
  for (let k = 0, quiet = 0; k < 300 && quiet < 3; k++) {
    quiet = away.ready && !away.chunks.some((c) => c.dirty || c.inFlight) && !away.landed.length ? quiet + 1 : 0;
    away.update(0, cam);
    await new Promise((r) => setImmediate(r));
  }
  assert.deepEqual(xsOf(away).sort(), xs.slice().sort(), 'in a worker the same');
});

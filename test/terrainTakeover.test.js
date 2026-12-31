import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, zoneScene } from './scenes.js';
import { buildWorld } from '../src/sim/createSimulation.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { encodeHeightmap, decodeHeightmap } from '../src/world/gen/terrain/terrainHeightmap.js';
import { takeOverGround, startTakeover, landOwners, groundRun, GROUND_SURFACE } from '../src/world/gen/terrain/groundTakeover.js';
import { groundSampler } from '../src/editor/terrainMode.js';

/**
 * Taking over the ground of a scene built in code (world/gen/terrain/groundTakeover.js): the docks of the
 * intro's world (the Fantasy world's frigate place: its land, quay, shipyard and the frigates).
 */
const docks = () => zoneScene(SCENARIOS.fantasy, 'frigate');
const copy = (o) => JSON.parse(JSON.stringify(o));
const withTerrain = (sc, object) => ({ ...sc, objects: [...sc.objects, copy(object)] });

// (built once: the docks as their generators lay them, and the take-over of them)
const S0 = docks();
const A = buildWorld(S0).world;
const TK = takeOverGround(A, { name: 'docks' });
const S1 = withTerrain(S0, TK.object);
const B = buildWorld(S1).world;
const TI = S1.objects.length - 1; // (the terrain's number: the last object)

/** The ground voxels of a world (world/gen/terrain/groundTakeover.js's rule): a Set of voxel indices. */
function groundSet(w) {
  const land = landOwners(w);
  const out = new Set();
  for (let z = 0; z < w.nz; z++)
    for (let x = 0; x < w.nx; x++) {
      const r = groundRun(w, x, z, land);
      if (r) for (let y = r.lo; y <= r.wtop; y++) out.add(x + w.nx * (y + w.ny * z));
    }
  return out;
}

test('take over: a terrain with a height map at the voxel size, its surfaces in a small palette', () => {
  const o = TK.object;
  assert.equal(o.type, 'terrain');
  const hm = o.params.heightmap;
  assert.equal(hm.cell, A.h, 'its height map at the voxel size');
  assert.equal(hm.nx, A.nx);
  assert.equal(hm.nz, A.nz);
  assert.ok(TK.stats.columns > A.nx * A.nz * 0.3, `ground in ${TK.stats.columns} columns`);
  assert.ok(hm.palette.length >= 3 && hm.palette.length < 32, `${hm.palette.length} kinds of ground`);
  for (const e of hm.palette) {
    for (const L of e.layers) assert.ok(MAT[L.m] !== undefined && L.color.length === 3, `${L.m}`);
    assert.equal(e.top, e.layers[0].m);
    assert.equal(e.surface, GROUND_SURFACE[e.top]);
  }
  // the docks' sand, the quay's and the road's gravel, the grass on soil
  const tops = new Set(hm.palette.map((e) => e.top));
  for (const m of ['beachSand', 'quarrySand', 'grass']) assert.ok(tops.has(m), m);
  assert.equal(TK.stats.over, 0);
  // what it is made of, saved: small text
  assert.ok(TK.stats.text < 64 * 1024, `${TK.stats.text} bytes`);
  // its working form and its saved one: the same
  const M = decodeHeightmap(hm);
  assert.deepEqual(encodeHeightmap(M), hm);
  // the terrain's field: on the voxel columns, the ground's tops as sampled
  const p = resolveParams(MODELS.terrain, o.params);
  const F = terrainField(p, A.h);
  let checked = 0;
  for (let z = 0; z < A.nz; z += 7)
    for (let x = 0; x < A.nx; x += 7) {
      const r = groundRun(A, x, z, landOwners(A));
      if (!r) continue;
      // (the field's cell of the column: its origin on the world's middle column)
      const i = x - A.nx / 2 + F.hx, k = z - A.nz / 2 + F.hz;
      assert.equal(Math.round(F.ground[i + F.nx * k] / A.h), r.top, `column ${x}, ${z}`);
      checked++;
    }
  assert.ok(checked > 100);
});

test('take over: the ground rebuilt from the terrain is the generator’s, voxel for voxel', () => {
  let diff = 0, tint = 0, solid = 0;
  const G = groundSet(A);
  let terr = 0;
  for (let i = 0; i < A.N; i++) {
    if (A.mat[i]) solid++;
    if (A.mat[i] !== B.mat[i]) diff++;
    else if (A.mat[i]) {
      const d = Math.max(...[0, 1, 2].map((k) => Math.abs(A.tint[i * 3 + k] - B.tint[i * 3 + k])));
      if (d > 1) tint++;
      if ((A.flags[i] & 4) !== (B.flags[i] & 4)) diff++;
    }
    if (G.has(i)) {
      assert.equal(B.owner[i], TI, 'the ground is the terrain’s now');
      terr++;
    }
  }
  assert.ok(terr > 10000, `${terr} ground voxels`);
  assert.equal(diff, 0, `${diff} of ${solid} voxels differ`);
  assert.equal(tint, 0, 'the colours as the generator gave them (within a step of 255)');
});

test('take over: the structures are untouched (the quay, the houses, the frigates, the shipyard)', () => {
  const G = groundSet(A);
  let n = 0;
  const kinds = new Set();
  for (let i = 0; i < A.N; i++) {
    if (!A.mat[i] || G.has(i)) continue;
    assert.equal(B.mat[i], A.mat[i]);
    assert.equal(B.owner[i], A.owner[i], 'the same object’s');
    kinds.add(MATERIALS[A.mat[i]].name);
    n++;
  }
  assert.ok(n > 20000, `${n} structure voxels`);
  for (const m of ['stone', 'oak', 'wood']) assert.ok(kinds.has(m), m);
});

/** A stroke into the taken-over terrain (as the Terrain mode does): its params with the layer. */
function strokeScene(sc, s) {
  const o = sc.objects[TI];
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  applyStroke(D, s, groundSampler(terrainField(p, A.h)));
  const out = copy(sc);
  out.objects[TI].params.layer = encodeLayer(D);
  return out;
}
/** The world point of a terrain point: its x, z (m). */
const toWorld = (o, x, z) => [x + o.x - A.h / 2, z + o.z - A.h / 2];
/** The top solid voxel's y of a world column (m, its top face), or 0. */
function topAt(w, wx, wz) {
  const cx = Math.floor(wx / w.h), cz = Math.floor(wz / w.h);
  for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(cx, y, cz)]) return (y + 1) * w.h;
  return 0;
}

test('a brush stroke on the taken-over ground changes the ground only; save and reload keeps it', () => {
  const o = S1.objects[TI];
  // a spot of the docks' land with nothing on it for 1.5 m round (the terrain's frame)
  const p = resolveParams(MODELS.terrain, o.params);
  const F = terrainField(p, A.h);
  let spot = null;
  for (let k = 8; k < F.nz - 8 && !spot; k += 3)
    for (let i = 8; i < F.nx - 8 && !spot; i += 3) {
      const c = i + F.nx * k;
      if (!F.spec[c]) continue;
      const x = (i - F.hx) * A.h, z = (k - F.hz) * A.h;
      const [wx, wz] = toWorld(o, x, z);
      // (bare: the top voxels round it the terrain's)
      const cx = Math.floor(wx / A.h), cz = Math.floor(wz / A.h);
      let bare = true;
      for (let dz = -6; dz <= 6 && bare; dz++)
        for (let dx = -6; dx <= 6 && bare; dx++) {
          let y = A.ny - 1;
          while (y > 0 && !B.mat[B.idx(cx + dx, y, cz + dz)]) y--;
          bare = B.owner[B.idx(cx + dx, y, cz + dz)] === TI;
        }
      if (bare) spot = [x, z, wx, wz];
    }
  assert.ok(spot, 'a bare spot');
  const S2 = strokeScene(S1, { tool: 'raise', points: [[spot[0], spot[1]]], radius: 1.5, strength: 1, falloff: 0.5 });
  const C = buildWorld(S2).world;
  const before = topAt(B, spot[2], spot[3]);
  const after = topAt(C, spot[2], spot[3]);
  assert.ok(after >= before + 0.75, `raised: ${before} → ${after}`);
  // only the ground changed (the terrain's voxels, or empty cells it filled); nothing else moved
  let changed = 0;
  for (let i = 0; i < B.N; i++) {
    if (B.mat[i] === C.mat[i] && B.owner[i] === C.owner[i]) continue;
    changed++;
    assert.ok(!B.mat[i] || B.owner[i] === TI, `voxel ${i}: ${MATERIALS[B.mat[i]].name} of ${B.owner[i]} changed`);
    assert.ok(!C.mat[i] || C.owner[i] === TI, `voxel ${i}: became ${MATERIALS[C.mat[i]].name} of ${C.owner[i]}`);
  }
  assert.ok(changed > 20, `${changed} voxels changed`);
  // lower digs into it (the generator's ground does not come back)
  const S3 = strokeScene(S1, { tool: 'lower', points: [[spot[0], spot[1]]], radius: 1.5, strength: 0.8, falloff: 0.5 });
  const D = buildWorld(S3).world;
  assert.ok(topAt(D, spot[2], spot[3]) <= before - 0.5, `lowered: ${before} → ${topAt(D, spot[2], spot[3])}`);
  // paint: mud there now, the surface's own materials
  const S4 = strokeScene(S1, { tool: 'paint', points: [[spot[0], spot[1]]], radius: 1.5, falloff: 0, surface: 'mud' });
  const E = buildWorld(S4).world;
  const cx = Math.floor(spot[2] / A.h), cz = Math.floor(spot[3] / A.h);
  let y = E.ny - 1;
  while (y > 0 && !E.mat[E.idx(cx, y, cz)]) y--;
  assert.equal(MATERIALS[E.mat[E.idx(cx, y, cz)]].name, 'mud');
  // saved (the scene's JSON) and loaded again: the same world, the terrain's ground, not the generator's
  const R = buildWorld(JSON.parse(JSON.stringify(S2))).world;
  let d = 0;
  for (let i = 0; i < C.N; i++) if (R.mat[i] !== C.mat[i]) d++;
  assert.equal(d, 0, 'reloaded as saved');
  assert.ok(topAt(R, spot[2], spot[3]) >= before + 0.75);
});

test('a raise over a house on the taken-over ground: the ground under it stays, it is added to, not lifted (PLAN3 DI)', () => {
  // (the docks' house at (48.2, 13.2), 5 × 3.5 m: the stroke over it and the ground round it)
  const o = S1.objects[TI];
  const S2 = strokeScene(S1, { tool: 'raise', points: [[49 - o.x + A.h / 2, 13.2 - o.z + A.h / 2]], radius: 3, strength: 1, falloff: 0.5 });
  const C = buildWorld(S2).world;
  let gone = 0, raised = 0, moved = 0;
  for (let i = 0; i < B.N; i++) {
    if (B.mat[i] && B.owner[i] === TI && !C.mat[i]) gone++;
    if (!B.mat[i] && C.mat[i] && C.owner[i] === TI) raised++;
    if (B.mat[i] && B.owner[i] !== TI && (C.mat[i] !== B.mat[i] || C.owner[i] !== B.owner[i])) moved++;
  }
  // (lifted whole, a raised column left a void under it: the ground under the house's floor went)
  assert.equal(gone, 0, `${gone} voxels of ground gone from under what was raised`);
  assert.ok(raised > 50, `${raised} voxels of ground added`);
  assert.equal(moved, 0, 'the house and all else as it was');
});

test('take over in steps (the editor spreads it over frames): the same terrain as at once', () => {
  const T = startTakeover(A, { name: 'docks' });
  let r, n = 0;
  do (r = T.step(5)), n++;
  while (!r.done);
  assert.ok(n > 10, `${n} steps`);
  assert.ok(r.progress === 1);
  const o = T.result().object;
  const { from: f1, ...a } = o.params.heightmap;
  const { from: f2, ...b } = TK.object.params.heightmap;
  void f1, void f2;
  assert.deepEqual(a, b);
});

test('a taken-over terrain at another voxel size: its ground where it was, near enough', () => {
  const o = TK.object;
  const p = resolveParams(MODELS.terrain, o.params);
  const fine = terrainField(p, A.h);
  const coarse = terrainField(p, A.h * 2);
  const at = groundSampler(fine);
  let n = 0, err = 0;
  for (let k = 0; k < coarse.nz; k += 3)
    for (let i = 0; i < coarse.nx; i += 3) {
      const c = i + coarse.nx * k;
      if (!coarse.spec[c]) continue;
      err += Math.abs(coarse.ground[c] - at((i - coarse.hx) * A.h * 2, (k - coarse.hz) * A.h * 2));
      n++;
    }
  assert.ok(n > 100);
  assert.ok(err / n < A.h, `mean error ${(err / n).toFixed(3)} m`);
});

test('a world without land: nothing to take; only its own ground layer: kept, and raised in its material', () => {
  const sc = { world: { size: [6, 4, 6], h: 0.25, ground: 'none' }, weather: { ambient: 15 }, objects: [{ type: 'crate', x: 3, z: 3 }] };
  const w = buildWorld(sc).world;
  assert.equal(takeOverGround(w).stats.columns, 0);
  // (the world's own ground layer, y = 0, is never taken: it stays as it is; its bare columns are
  // ground of height 0, so what a brush raises there is of its material)
  const sc2 = { ...sc, world: { ...sc.world, ground: 'soil' } };
  const w2 = buildWorld(sc2).world;
  const T = takeOverGround(w2);
  assert.ok(T.stats.columns > 0 && T.stats.columns < w2.nx * w2.nz, `${T.stats.columns} bare columns (not under the crate)`);
  assert.deepEqual(T.object.params.heightmap.palette.map((e) => e.top), ['soil']);
  const sc3 = { ...sc2, objects: [...sc2.objects, T.object] };
  const w3 = buildWorld(sc3).world;
  for (let i = 0; i < w2.N; i++) assert.equal(w3.mat[i], w2.mat[i]);
  const o = sc3.objects[1];
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  applyStroke(D, { tool: 'raise', points: [[1.5, 1.5]], radius: 0.8, strength: 1, falloff: 0 }, groundSampler(terrainField(p, 0.25)));
  o.params.layer = encodeLayer(D);
  const w4 = buildWorld(sc3).world;
  const [wx, wz] = [1.5 + o.x - 0.125, 1.5 + o.z - 0.125];
  assert.ok(topAt(w4, wx, wz) >= 0.9, `raised to ${topAt(w4, wx, wz)}`);
  const cx = Math.floor(wx / 0.25), cz = Math.floor(wz / 0.25);
  assert.equal(MATERIALS[w4.mat[w4.idx(cx, 2, cz)]].name, 'soil');
});

test('the city and the great forest: taken over voxel for voxel, the height maps small', () => {
  for (const [sk, zk, maxKB] of [['portCity', 'city', 96], ['fantasy', 'greatForest', 96]]) {
    const sc = zoneScene(SCENARIOS[sk], zk);
    let w0 = buildWorld(sc).world;
    const { object, stats } = takeOverGround(w0, { name: zk });
    assert.ok(stats.text < maxKB * 1024, `${zk}: ${stats.text} bytes saved`);
    assert.ok(stats.palette < 32, `${zk}: ${stats.palette} kinds`);
    const w1 = buildWorld(withTerrain(sc, object)).world;
    let diff = 0;
    for (let i = 0; i < w0.N; i++) if (w0.mat[i] !== w1.mat[i]) diff++;
    assert.equal(diff, 0, `${zk}: ${diff} voxels differ`);
    if (zk === 'city') {
      // (the streets' paving is ground, the buildings' slabs are not)
      const tops = new Set(object.params.heightmap.palette.map((e) => e.top));
      assert.ok(tops.has('concrete') && tops.has('soil'));
      const ents = sc.objects;
      let slabs = 0;
      for (let i = 0; i < w1.N; i++) if (w1.mat[i] === MAT.concrete && ents[w1.owner[i]]?.type === 'cityBuilding') slabs++;
      assert.ok(slabs > 1000, `${slabs} building voxels kept`);
    }
    w0 = null;
  }
});

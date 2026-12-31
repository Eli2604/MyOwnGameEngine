import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, zoneScene } from './scenes.js';
import { buildWorld } from '../src/sim/createSimulation.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { takeOverGround } from '../src/world/gen/terrain/groundTakeover.js';
import { flattenObjects } from '../src/models/composite.js';
import { regroundTerrain, changedBox } from '../src/world/gen/terrain/terrainRebuild.js';
import { groundSampler } from '../src/editor/terrainMode.js';

/**
 * A taken-over terrain rebuilt only where a brush stroke changed it (world/gen/terrain/terrainRebuild.js):
 * the city of the Port city, its ground taken over, a 3 m raise next to a building.
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const S0 = zoneScene(SCENARIOS.portCity, 'city');
const A = buildWorld(S0).world;
const TK = takeOverGround(A, { name: 'city' });
const S1 = { ...S0, objects: [...S0.objects, copy(TK.object)] };
const TI = flattenObjects(S1.objects).length - 1;
const NOWN = TI + 1;
const h = A.h;
A.mat = null; // (the generator's world: not needed any more)

/** The scene with a stroke on its terrain (and the terrain's params before it). */
function stroked(sc, s) {
  const out = copy(sc);
  const o = out.objects[out.objects.length - 1];
  const before = copy(o.params);
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  applyStroke(D, s, groundSampler(terrainField(p, h)));
  o.params.layer = encodeLayer(D);
  return { sc: out, o, before };
}

/** A column of the terrain's ground with a building's wall a column or two off. */
function besideBuilding(w) {
  const isBld = (i) => w.mat[i] && S1.objects[w.owner[i]]?.type === 'cityBuilding';
  for (let z = 20; z < w.nz - 20; z += 3)
    for (let x = 20; x < w.nx - 20; x += 3) {
      // (the column's top is the terrain's, and a building stands two columns along x)
      let y = w.ny - 1;
      while (y > 0 && !w.mat[w.idx(x, y, z)]) y--;
      if (w.owner[w.idx(x, y, z)] !== TI) continue;
      for (let yy = 1; yy < w.ny; yy++) if (isBld(w.idx(x + 2, yy, z))) return [x, z];
    }
  return null;
}

const B = buildWorld(S1).world;
const spot = besideBuilding(B);
const ox = Math.floor(TK.object.x / h), oz = Math.floor(TK.object.z / h);
const at = [(spot[0] - ox) * h, (spot[1] - oz) * h]; // (the terrain's frame)
const raise = stroked(S1, { tool: 'raise', points: [at], radius: 1.5, strength: 1.5, falloff: 0.3 });

test('terrain rebuild: a stroke laid in its box equals the whole scene rebuilt, and is fast', () => {
  assert.ok(spot, 'a spot beside a building');
  const full = buildWorld(raise.sc).world;
  const W = buildWorld(S1).world; // (the world as it stood before the stroke)
  const box = changedBox(resolveParams(MODELS.terrain, raise.before), resolveParams(MODELS.terrain, raise.o.params), h);
  assert.ok(box && box !== 'all', 'a box');
  assert.ok((box.i1 - box.i0 + 1) * (box.k1 - box.k0 + 1) < 200, `a small box: ${box.i1 - box.i0 + 1} × ${box.k1 - box.k0 + 1}`);
  const t0 = performance.now();
  const r = regroundTerrain(W, raise.o, TI, raise.before, { nOwn: NOWN });
  const ms = performance.now() - t0;
  assert.ok(r.ok, r.why);
  assert.ok(r.changed > 0, `${r.changed} voxels changed`);
  console.log(`# reground: ${ms.toFixed(0)} ms, box ${r.box.join(', ')}, ${r.changed} voxels changed`);
  assert.ok(ms < 1000, `${ms.toFixed(0)} ms`);
  let diff = 0;
  for (let i = 0; i < W.N; i++) if (W.mat[i] !== full.mat[i] || W.owner[i] !== full.owner[i] || W.tint[i * 3] !== full.tint[i * 3] || W.flags[i] !== full.flags[i]) diff++;
  assert.equal(diff, 0, `${diff} voxels differ from the full rebuild`);
  assert.equal(W.solidCount, full.solidCount);
  // undo: the old params laid back, the world as before the stroke
  const back = regroundTerrain(W, { ...raise.o, params: raise.before }, TI, raise.o.params, { nOwn: NOWN });
  assert.ok(back.ok);
  let d2 = 0;
  for (let i = 0; i < W.N; i++) if (W.mat[i] !== B.mat[i] || W.owner[i] !== B.owner[i]) d2++;
  assert.equal(d2, 0, 'undone');
});

test('terrain rebuild: raises beside the buildings leave the structure columns as they were', () => {
  // (a dab a column or two from every building wall the grid finds: the city's streets and yards)
  const pts = [];
  const isBld = (i) => B.mat[i] && S1.objects[B.owner[i]]?.type === 'cityBuilding';
  for (let z = 10; z < B.nz - 10; z += 7)
    for (let x = 10; x < B.nx - 10; x += 7) {
      let near = false;
      for (let y = 1; y < 6 && !near; y++) near = isBld(B.idx(x + 2, y, z));
      if (near) pts.push([(x - ox) * h, (z - oz) * h]);
    }
  assert.ok(pts.length > 50, `${pts.length} spots beside buildings`);
  const sc = copy(S1);
  const o = sc.objects[sc.objects.length - 1];
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  const g = groundSampler(terrainField(p, h));
  for (const q of pts) applyStroke(D, { tool: 'raise', points: [q], radius: 1.5, strength: 1.5, falloff: 0.3 }, g);
  o.params.layer = encodeLayer(D);
  const full = buildWorld(sc).world;
  let raised = 0, structure = 0, laid = 0;
  for (let z = 0; z < B.nz; z++)
    for (let x = 0; x < B.nx; x++) {
      let tb = 0, tc = 0, over = false;
      for (let y = 1; y < B.ny; y++) {
        const i = B.idx(x, y, z);
        if (B.mat[i] && B.owner[i] === TI) tb = y;
        if (full.mat[i] && full.owner[i] === TI) tc = y;
        if (B.mat[i] && B.owner[i] !== TI) {
          over = true;
          // (nothing not the terrain's changed)
          assert.ok(full.mat[i] === B.mat[i] && full.owner[i] === B.owner[i], `a structure's voxel at ${x}, ${y}, ${z} changed`);
        }
        // (no ground laid in or over a structure: above a voxel that is not the terrain's; without
        // the cap, 209 voxels of the street's concrete went into the buildings' rooms)
        if (over && !B.mat[i] && full.mat[i] && full.owner[i] === TI) laid++;
      }
      if (tc > tb) raised++;
      if (over) structure++;
    }
  assert.ok(raised > 40, `${raised} columns raised`);
  assert.ok(structure > 1000, `${structure} structure columns`);
  assert.equal(laid, 0, `${laid} ground voxels laid in or over a structure`);
});


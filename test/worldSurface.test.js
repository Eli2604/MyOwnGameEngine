import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World, F_HIDDEN } from '../src/sim/world.js';
import { MAT, MATERIALS } from '../src/sim/materials.js';
import { meshChunk, expandMesh, meshFromSamples } from '../src/render/mesher.js';
import { WorldSurface } from '../src/render/worldSurface.js';
import { PBR_NAMES, PBR_OF_MAT, PBR_LAYERS, pbrOfMaterial, material, PBR } from '../src/render/pbr.js';
import { canopyOf, floorLayer, litterAt } from '../src/render/forestFloor.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, presetOf, levelOf, AUTO_BEST } from '../src/render/quality.js';

/** Every edge shared by exactly two triangles (by vertex index). */
function closed(idx) {
  const e = new Map();
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      e.set(key, (e.get(key) ?? 0) + 1);
    }
  for (const n of e.values()) if (n !== 2) return false;
  return e.size > 0;
}

test('a cube meshes closed, its corners kept sharp where the material wants them', () => {
  const cube = (x, y, z) => (x >= 5 && x < 15 && y >= 5 && y < 15 && z >= 5 && z < 15 ? 1 : 0);
  const sharp = meshChunk(cube, [0, 0, 0, 20, 20, 20], { sharpOf: () => 1, h: 1 });
  assert.ok(closed(sharp.idx), 'watertight');
  // the faces where the voxels' faces are: x = 5 and x = 15 (to a few hundredths: the fit's pull)
  let xmin = Infinity, xmax = -Infinity;
  for (let v = 0; v < sharp.pos.length / 3; v++) {
    xmin = Math.min(xmin, sharp.pos[v * 3]);
    xmax = Math.max(xmax, sharp.pos[v * 3]);
  }
  assert.ok(Math.abs(xmin - 5) < 0.06 && Math.abs(xmax - 15) < 0.06, `${xmin} ${xmax}`);
  // a corner vertex at the cube's corner (sharp), not cut off (smooth)
  const corner = (m) => Math.min(...Array.from({ length: m.pos.length / 3 }, (_, v) => Math.hypot(m.pos[v * 3] - 5, m.pos[v * 3 + 1] - 5, m.pos[v * 3 + 2] - 5)));
  const smooth = meshChunk(cube, [0, 0, 0, 20, 20, 20], { sharpOf: () => 0, h: 1 });
  assert.ok(corner(sharp) < 0.12, `sharp corner ${corner(sharp)}`);
  assert.ok(corner(smooth) > 0.4, `smooth corner rounded ${corner(smooth)}`);
});

test('a sphere meshes smooth: on its radius, normals radial', () => {
  const sphere = (x, y, z) => ((x - 10) ** 2 + (y - 10) ** 2 + (z - 10) ** 2 <= 49 ? 1 : 0);
  const m = meshChunk(sphere, [0, 0, 0, 20, 20, 20], { h: 1 });
  assert.ok(closed(m.idx));
  const e = expandMesh(m);
  let worst = 1;
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[v * 3] - 10.5, y = m.pos[v * 3 + 1] - 10.5, z = m.pos[v * 3 + 2] - 10.5;
    const r = Math.hypot(x, y, z);
    assert.ok(r > 6.3 && r < 7.6, `radius ${r}`);
    worst = Math.min(worst, (x * m.nrm[v * 3] + y * m.nrm[v * 3 + 1] + z * m.nrm[v * 3 + 2]) / r);
  }
  assert.ok(worst > 0.98, `normals radial (worst cos ${worst})`);
  // triangles wound outwards
  for (let t = 0; t < e.count / 3; t++) {
    const p = (k) => [0, 1, 2].map((c) => e.position[(t * 3 + k) * 3 + c]);
    const [a, b, c] = [p(0), p(1), p(2)];
    const u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const ctr = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3 - 10.5);
    assert.ok(n[0] * ctr[0] + n[1] * ctr[1] + n[2] * ctr[2] > 0);
  }
});

test('terrain steps become a slope', () => {
  const terr = (x, y, z) => (y <= 4 + Math.floor(x / 4) ? 1 : 0);
  const m = meshChunk(terr, [0, 0, 0, 16, 16, 16], { h: 1 });
  // the top's normals all lean the same way (no flat treads and vertical risers)
  let up = 0, n = 0;
  for (let v = 0; v < m.pos.length / 3; v++) if (m.pos[v * 3 + 2] > 3 && m.pos[v * 3 + 2] < 13 && m.pos[v * 3] > 3 && m.pos[v * 3] < 13 && m.nrm[v * 3 + 1] > 0.5) {
    n++;
    if (m.nrm[v * 3] < -0.1) up++;
  }
  assert.ok(n > 10 && up / n > 0.8, `${up}/${n}`);
});

function village() {
  const w = new World({ size: [4, 2, 4], h: 0.1 });
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) for (let y = 0; y < 3; y++) w.setVoxel(w.idx(x, y, z), y === 2 ? MAT.grass : MAT.soil);
  for (let x = 10; x < 20; x++) for (let z = 10; z < 20; z++) for (let y = 3; y < 9; y++) if (x === 10 || x === 19 || z === 10 || z === 19) w.setVoxel(w.idx(x, y, z), MAT.brick);
  w.rebuildLists();
  return w;
}
function surfaceOf(w) {
  const s = new WorldSurface(new THREE.Scene());
  s.setWorld(w);
  s.setVisible(true);
  for (let k = 0; k < 20 && !s.ready; k++) s.update(0);
  return s;
}
/** The vertices (corners) of the surface whose voxels round them include voxel i. */
function cornersNear(s, w, x, y, z) {
  const out = [];
  for (const b of s.batches)
    if (b.mesh)
      for (const { ch, data: D } of b.parts) {
        for (let k = 0; k < D.e.count; k++) {
          const v = D.e.vert[k];
          const cx = D.m.cell[v * 3], cy = D.m.cell[v * 3 + 1], cz = D.m.cell[v * 3 + 2];
          if (x - cx >= 0 && x - cx <= 1 && y - cy >= 0 && y - cy <= 1 && z - cz >= 0 && z - cz <= 1) out.push({ geo: b.mesh.geometry, k: D.offset + k });
        }
        void ch;
      }
  return out;
}

test('the world surface: closed across chunks, rebuilt only where it changed', () => {
  const w = village();
  const s = surfaceOf(w);
  assert.ok(s.ready && s.stats.tris > 100);
  const before = new Map(s.chunks.map((c) => [c, c.data]));
  w.clearVoxel(w.idx(12, 5, 10)); // a hole in the wall
  w.rebuildLists();
  s.lastHash = -1e9; // (the occupancy is hashed again at most every 200 ms)
  s.update(1);
  for (let k = 0; k < 20 && s.chunks.some((c) => c.dirty); k++) s.update(1);
  const changed = s.chunks.filter((c) => c.data !== before.get(c));
  assert.ok(changed.length >= 1 && changed.length <= 8, `${changed.length} of ${s.chunks.length} chunks rebuilt`);
  // the surfaces of all chunks together: every edge of a triangle met by another (by position)
  const edges = new Map();
  for (const b of s.batches) {
    if (!b.mesh) continue;
    const p = b.mesh.geometry.attributes.position.array;
    const key = (i) => [0, 1, 2].map((c) => Math.round(p[i * 3 + c] * 1e4)).join(',');
    for (let t = 0; t < p.length / 9; t++)
      for (let e = 0; e < 3; e++) {
        const a = key(t * 3 + e), c = key(t * 3 + ((e + 1) % 3));
        const k = a < c ? `${a}|${c}` : `${c}|${a}`;
        edges.set(k, (edges.get(k) ?? 0) + 1);
      }
  }
  let open = 0;
  // (the world has no underside: its floor, y = 0, is open)
  for (const [k, n] of edges) if (n % 2 && k.split('|').some((q) => Number(q.split(',')[1]) > 10)) open++;
  assert.equal(open, 0, 'no cracks between chunks');
});

test('colour, char, wetness and heat carry over to the vertices', () => {
  const w = village();
  const s = surfaceOf(w);
  const i = w.idx(15, 8, 10); // the wall's top
  const near = cornersNear(s, w, 15, 8, 10);
  assert.ok(near.length > 0);
  const misc = (q) => q.geo.attributes.aPbrMisc.array;
  const glow = (q) => q.geo.attributes.aGlow.array;
  const col = (q) => q.geo.attributes.color.array;
  const c0 = near.map((q) => col(q)[q.k * 3]);
  w.char[i] = 1;
  w.moist[i] = 1;
  w.temp[i] = w.skin[i] = 1100; // glowing
  w.tint[i * 3] = 30; // painted dark
  s.shadeAll = true;
  s.update(2);
  assert.ok(near.every((q) => misc(q)[q.k * 4 + 2] > 0.05), 'char');
  assert.ok(near.every((q) => misc(q)[q.k * 4 + 3] > 0.05), 'wet');
  assert.ok(near.every((q) => glow(q)[q.k * 3] > 0.01), 'heat glow');
  assert.ok(near.some((q, k) => col(q)[q.k * 3] !== c0[k]), 'colour');
  // the thermal view: the voxels' heat map as the colour, the texture off
  s.mode = 'thermal';
  s.shadeAll = true;
  s.update(3);
  assert.equal(s.uniforms.uPbrOn.value, 0);
});

test('materials map from the simulation onto the library', () => {
  assert.equal(PBR_OF_MAT.length, MATERIALS.length);
  for (let m = 1; m < MATERIALS.length; m++) assert.ok(PBR_OF_MAT[m] < PBR_NAMES.length);
  assert.equal(pbrOfMaterial('brick'), 'brick');
  assert.equal(pbrOfMaterial('grass'), 'grass');
  assert.equal(pbrOfMaterial('stone'), 'stoneAshlar');
  assert.equal(pbrOfMaterial('wood'), 'timberPlanks');
  assert.equal(pbrOfMaterial('beachSand'), 'sand');
  assert.equal(pbrOfMaterial('shingles'), 'shingles');
  assert.equal(PBR_OF_MAT[MAT.tiles], PBR.roofTiles);
  for (const n of ['stoneAshlar', 'stoneRubble', 'brick', 'plaster', 'timberPlanks', 'timberBeam', 'bark', 'soil', 'grass', 'sand', 'wetSand', 'gravel', 'cobbles', 'moss', 'thatch', 'roofTiles', 'shingles', 'iron', 'steel', 'glass', 'cloth', 'waterEdge']) assert.ok(PBR_NAMES.includes(n), n);
  // a library material: shared program, its own uniforms
  const a = material('brick'), b = material('timberPlanks', { scale: 0.5, color: '#884422', space: 'object' });
  assert.ok(a.isMeshStandardMaterial && b.isMeshStandardMaterial);
  assert.equal(a.customProgramCacheKey(), material('stoneAshlar').customProgramCacheKey());
  assert.equal(b.userData.pbrUniforms.uPbrScale.value, 0.5);
  assert.throws(() => material('unobtainium'));
  assert.ok(PBR_LAYERS.every((l) => l.tile > 0 && l.base.length === 3));
});

test('quality presets: ordered, the low one cheap', () => {
  assert.deepEqual(QUALITY_LEVELS, ['ultra', 'high', 'medium', 'low', 'lowest']);
  const P = QUALITY_PRESETS;
  for (let k = 1; k < QUALITY_LEVELS.length; k++) {
    const a = P[QUALITY_LEVELS[k - 1]], b = P[QUALITY_LEVELS[k]];
    assert.ok(b.scale <= a.scale && b.shadowMap <= a.shadowMap && b.lodNear <= a.lodNear && b.tex <= a.tex, QUALITY_LEVELS[k]);
  }
  assert.equal(P.low.shadows, false);
  assert.equal(P.low.ao, false);
  assert.equal(P.low.hex, false);
  // (every level through the composer: the scene's programs one set, whatever the level; render/quality.js)
  for (const L of QUALITY_LEVELS) assert.equal(P[L].post, true, L);
  assert.equal(P.lowest.aa, 'none');
  assert.ok(P.ultra.ao && P.ultra.bloom && P.ultra.aa === 'smaa');
  assert.equal(presetOf(99).name, 'lowest');
  assert.equal(presetOf(-1).name, 'ultra');
  assert.equal(levelOf('medium'), 2);
  assert.equal(levelOf('auto'), null);
  assert.equal(AUTO_BEST, 1);
});

test('the surface shaded again within a budget a frame: a sweep goes on where it left off', () => {
  const w = village();
  const s = surfaceOf(w);

  assert.ok(s.batches.length >= 2, `${s.batches.length} batches`);
  // everything awake (rain on all of it): a sweep of one batch a frame at the smallest budget
  s.shadeMs = -1;
  s.shadeAt = 0; // (a sweep the build left half done on a slow machine: this one from the start)
  const done = [];
  for (let k = 0; k < s.batches.length + 2; k++) done.push(s.shade(k));
  assert.equal(done[0], false, 'not all in one frame');
  assert.ok(done.includes(true), 'the sweep comes round');
  assert.equal(done.indexOf(true), s.batches.length - 1, 'one batch a frame, every batch once');
  // a new mesh (shadeAll): all of it at once, whatever the budget
  s.shadeAll = true;
  assert.equal(s.shade(9), true);

});

test('a chunk meshed again: only its batch shaded with it, not the whole surface', () => {
  const w = village();
  const s = surfaceOf(w);
  assert.ok(s.batches.length >= 2);
  // the occupancy changes in one corner: that chunk meshed again
  w.clearVoxel(w.idx(12, 5, 10));
  w.rebuildLists();
  s.lastHash = -1e9;
  s.lastShade = performance.now() + 1e9; // (no sweep of the awake ones meanwhile)
  s.shadeAt = 0; // (nor the rest of one the build left half done on a slow machine)
  const geo0 = s.batches.map((b) => b.mesh?.geometry);
  const ver0 = s.batches.map((b) => b.mesh?.geometry.attributes.color.version);
  s.update(1);
  for (let k = 0; k < 20 && (s.chunks.some((c) => c.dirty) || s.shadeNew); k++) s.update(1);
  const rebuilt = s.batches.filter((b, i) => b.mesh?.geometry !== geo0[i]).length;
  const reshaded = s.batches.filter((b, i) => b.mesh?.geometry === geo0[i] && b.mesh.geometry.attributes.color.version !== ver0[i]).length;
  assert.ok(rebuilt >= 1 && rebuilt < s.batches.length, `${rebuilt} of ${s.batches.length} batches rebuilt`);
  assert.equal(reshaded, 0, 'the others not shaded again with it');
  assert.ok(s.batches.every((b) => !b.mesh || b.shaded), 'every batch shaded');
});

test('the forest floor: litter under the crowns, leaf or needle by the crown, the grass left out there', () => {
  // a meadow of 8 x 8 m (grass on soil), an oak's crown over its west half, a pine's over its east,
  // a rock in the shade of the oak
  const w = new World({ size: [8, 5, 8], h: 0.25 });
  const N = 32;
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) for (let y = 0; y < 3; y++) w.setVoxel(w.idx(x, y, z), y === 2 ? MAT.grass : MAT.soil);
  for (let x = 0; x < N; x++) for (let z = 8; z < 24; z++) for (let y = 6; y < 18; y++) w.setVoxel(w.idx(x, y, z), x < 14 ? MAT.leaves : x > 18 ? MAT.needles : MAT.air);
  for (let x = 4; x < 7; x++) for (let z = 14; z < 17; z++) for (let y = 3; y < 5; y++) w.setVoxel(w.idx(x, y, z), MAT.hillRock);
  w.trees = [{ owner: 1 }, { owner: 2 }];
  w.rebuildLists();
  const c = canopyOf(w);
  assert.ok(c.any);
  const j = (x, z) => x + w.nx * z;
  assert.ok(c.leaf[j(5, 16)] > 0.8 && c.needle[j(26, 16)] > 0.8, 'full cover under the crowns');
  assert.ok(c.leaf[j(5, 0)] < 0.25 && c.leaf[j(26, 16)] < 0.05, 'open past their edge');
  assert.equal(canopyOf(w), c, 'kept on the world');
  // under the oak: leaf litter, under the pine needles, both in patches (over a wide wood: about
  // three quarters of the ground under a full crown, the rest left to the grass); the open: grass
  const share = (C, x0, x1, z0, z1, from, L) => {
    let n = 0, k = 0;
    for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++, n++) if (floorLayer(C, from, x + 0.5, z + 0.5) === L) k++;
    return k / n;
  };
  const wood = (leaf, needle) => ({ any: true, nx: 160, nz: 160, h: 0.5, leaf: new Float32Array(160 * 160).fill(leaf), needle: new Float32Array(160 * 160).fill(needle) });
  const oaks = share(wood(1, 0), 0, 160, 0, 160, PBR.grass, PBR.leafLitter);
  assert.ok(oaks > 0.6 && oaks < 0.9, `leaf litter under the oaks ${oaks}`);
  assert.ok(share(wood(0.2, 1), 0, 160, 0, 160, PBR.grass, PBR.needleLitter) > 0.6, 'needles under the pines');
  assert.ok(share(wood(0.6, 0), 0, 160, 0, 160, PBR.grass, PBR.leafLitter) < oaks, 'less under a thinner crown');
  assert.ok(share(wood(1, 0), 0, 160, 0, 160, PBR.soil, PBR.leafLitter) >= oaks, 'bare soil takes it sooner than grass');
  assert.equal(share(c, 0, 32, 31, 32, PBR.grass, PBR.grass), 1, 'grass in the open');
  assert.ok(share(c, 0, 12, 10, 22, PBR.grass, PBR.leafLitter) > 0.2 && share(c, 21, 32, 10, 22, PBR.grass, PBR.needleLitter) > 0.2, 'litter in the little wood');
  assert.equal(floorLayer(c, PBR.brick, 5, 16), PBR.brick);
  // the rock: mossy on top under the crown, its sides not
  assert.equal(floorLayer(c, PBR.rock, 5.5, 15.5, true), PBR.moss);
  assert.equal(floorLayer(c, PBR.rock, 5.5, 15.5, false), PBR.rock);
  // the surface draws it: litter in the meshed ground's layers; the grass's tufts not under the crowns
  const s = surfaceOf(w);
  const ids = new Set();
  for (const b of s.batches) if (b.mesh) for (const v of b.mesh.geometry.attributes.aPbrIds.array) ids.add(v);
  assert.ok(ids.has(PBR.leafLitter) && ids.has(PBR.needleLitter) && ids.has(PBR.grass), [...ids].join(','));
  assert.ok(Math.max(...Array.from({ length: 144 }, (_, k) => litterAt(c, (k % 12) + 0.5, 10 + Math.floor(k / 12) + 0.5))) > 0.6 && litterAt(c, 16.5, 31.5) === 0);
  // a world without trees: no canopy, the layers its own
  const bare = village();
  assert.equal(canopyOf(bare).any, false);
  assert.equal(floorLayer(canopyOf(bare), PBR.grass, 5, 5), PBR.grass);
});

/** Rolling ground (the height field), a wall, a hidden voxel: meshed in place and from a worker's samples. */
function hills() {
  const w = new World({ size: [6, 3, 6], h: 0.1 });
  for (let x = 0; x < 60; x++)
    for (let z = 0; z < 60; z++) {
      const top = 4 + Math.round(3 * Math.sin(x / 7) * Math.cos(z / 9) + 2 * Math.sin((x + z) / 5));
      for (let y = 0; y <= top; y++) w.setVoxel(w.idx(x, y, z), y === top ? MAT.grass : MAT.soil);
    }
  for (let x = 20; x < 40; x++) for (let y = 8; y < 16; y++) w.setVoxel(w.idx(x, y, 30), MAT.brick);
  w.flags[w.idx(25, 10, 30)] |= F_HIDDEN;
  w.rebuildLists();
  return w;
}
/** A pool as render/meshPool.js's, in this thread: the job copied (as it is sent), answered a microtask later. */
function fakePool() {
  return {
    failed: null,
    jobs: 0,
    get free() {
      return 3;
    },
    run(job) {
      this.jobs++;
      const copy = structuredClone(job);
      return Promise.resolve().then(() => meshFromSamples(copy));
    },
  };
}
const positions = (s) => s.batches.filter((b) => b.mesh).map((b) => Array.from(b.mesh.geometry.attributes.position.array));

test('the surface meshed in workers (render/meshPool.js) is the one meshed in place, fine and coarse', async () => {
  for (const far of [false, true]) {
    const w = hills();
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(far ? 300 : 3, 2, far ? 300 : 3);
    const make = (pool) => {
      const s = new WorldSurface(new THREE.Scene());
      s.pool = pool;
      s.lodNear = far ? 5 : 60;
      s.setWorld(w);
      s.setVisible(true);
      return s;
    };
    const here = make(null);
    for (let k = 0; k < 50 && !here.ready; k++) here.update(0, cam);
    // (far off: built at full detail first, then each chunk again coarse)
    for (let k = 0; k < 50 && (k < 3 || here.chunks.some((c) => c.dirty)); k++) here.update(0, cam);
    const pool = fakePool();
    const away = make(pool);
    for (let k = 0, quiet = 0; k < 300 && quiet < 3; k++) {
      quiet = away.ready && !away.chunks.some((c) => c.dirty || c.inFlight) && !away.landed.length ? quiet + 1 : 0;
      away.update(0, cam);
      await new Promise((r) => setImmediate(r));
    }
    assert.ok(away.ready && pool.jobs >= away.chunks.length, `${pool.jobs} jobs`);
    if (far) assert.ok(away.chunks.some((c) => c.lod === 1) && here.chunks.some((c) => c.lod === 1), 'coarse chunks');
    assert.deepEqual(positions(away), positions(here), far ? 'coarse' : 'fine');
    assert.equal(away.stats.tris, here.stats.tris);
  }
});

test('meshed in workers: a chunk changed while its mesh is out is sent again, what comes back for the old one dropped', async () => {
  const w = hills();
  const s = new WorldSurface(new THREE.Scene());
  const pool = fakePool();
  s.pool = pool;
  s.hashMs = Infinity; // (every chunk hashed in the frame: findDirty spreads it over frames otherwise, PLAN3 FU)
  s.setWorld(w);
  s.setVisible(true);
  const settle = async () => {
    // (until nothing is out, nor waiting to be finished, for a few frames)
    for (let k = 0, quiet = 0; k < 300 && quiet < 3; k++) {
      quiet = s.ready && !s.chunks.some((c) => c.dirty || c.inFlight) && !s.landed.length ? quiet + 1 : 0;
      s.update(0);
      await new Promise((r) => setImmediate(r));
    }
  };
  await settle();
  const n0 = pool.jobs;
  // a hole in the wall; the chunk sent off; then another before it is back
  w.clearVoxel(w.idx(30, 12, 30));
  w.rebuildLists();
  s.lastHash = -1e9;
  s.update(0);
  const out = s.chunks.filter((c) => c.inFlight);
  assert.ok(out.length >= 1, 'sent');
  w.clearVoxel(w.idx(31, 12, 30));
  w.rebuildLists();
  s.lastHash = -1e9;
  s.update(0);
  await settle();
  assert.ok(pool.jobs > n0 + out.length - 1, 'sent again');
  // the same as a surface meshed in place now
  const here = surfaceOf(w);
  assert.deepEqual(positions(s), positions(here));
});

test('a job gathered over frames (a background place, the meshing budget): the same surface as meshed in place', async () => {
  for (const far of [false, true]) {
    const w = hills();
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(far ? 300 : 3, 2, far ? 300 : 3);
    const make = (pool) => {
      const s = new WorldSurface(new THREE.Scene());
      s.pool = pool;
      s.lodNear = far ? 5 : 60;
      s.setWorld(w);
      s.setVisible(true);
      return s;
    };
    const here = make(null);
    for (let k = 0; k < 50 && !here.ready; k++) here.update(0, cam);
    for (let k = 0; k < 50 && (k < 3 || here.chunks.some((c) => c.dirty)); k++) here.update(0, cam);
    const pool = fakePool();
    const away = make(pool);
    away.firstSendMs = 0; // (no time at all: a slab of a job a frame)
    away.assistMs = 0; // (as a background place: render/scenery.js)
    let spread = 0;
    for (let k = 0, quiet = 0; k < 20000 && quiet < 3; k++) {
      quiet = away.ready && !away.gathering && !away.chunks.some((c) => c.dirty || c.inFlight) && !away.landed?.length ? quiet + 1 : 0;
      away.update(0, cam);
      if (away.gathering) spread++;
      if (k % 50 === 0) await new Promise((r) => setImmediate(r));
      else await Promise.resolve();
    }
    assert.ok(away.ready && pool.jobs >= away.chunks.length, `${pool.jobs} jobs`);
    assert.ok(spread > pool.jobs, `jobs gathered over several frames each (${spread} frames gathering)`);
    assert.deepEqual(positions(away), positions(here), far ? 'coarse' : 'fine');
  }
});

test('under a roof the sky light comes in grey (roofShare): a room 1, the yard 0, under a crown 0', async () => {
  const { roofShare } = await import('../src/render/worldSurface.js');
  const w = new World({ size: [10, 4, 10], h: 0.5, ambient: 15 });
  const put = (x, y, z, m) => w.setVoxel(w.idx(x, y, z), m);
  for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) put(x, 0, z, MAT.soil);
  // a room's roof over x, z 2..9 at 2.5 m; a tree's crown over 14..18
  for (let x = 2; x < 10; x++) for (let z = 2; z < 10; z++) put(x, 5, z, MAT.plaster);
  for (let x = 13; x < 19; x++) for (let z = 13; z < 19; z++) put(x, 5, z, MAT.leaves);
  w.rebuildLists();
  w.updateDerived();

  const at = (x, z) => roofShare(w, [x * 0.5 + 0.25, 0.5, z * 0.5 + 0.25], [0, 1, 0], 1)[0];
  assert.equal(at(5, 5), 1, 'in the room');
  assert.equal(at(12, 2), 0, 'in the yard');
  assert.equal(at(15, 15), 0, 'under the crown');
  assert.match((await import('../src/render/pbr.js')).PBR_ROOF_GLSL, /vPbrRoof/);
});

test('a pane drawn on its own faces: a window two voxels wide all glass, the wall round it none (paneByFace)', () => {
  const w = new World({ size: [2, 2, 1], h: 0.1 });
  // a brick wall 3 voxels thick at z 4..6, a 2 x 2 window of glass through it at x 9..10, y 6..7
  for (let x = 0; x < 20; x++) for (let y = 0; y < 14; y++) for (let z = 4; z < 7; z++) w.setVoxel(w.idx(x, y, z), x >= 9 && x <= 10 && y >= 6 && y <= 7 ? MAT.glass : MAT.brick);
  w.rebuildLists();
  const s = surfaceOf(w);
  let glassOut = 0, glassIn = 0, paneTris = 0;
  for (const b of s.batches)
    if (b.mesh) {
      const g = b.mesh.geometry, P = g.attributes.position.array, I = g.attributes.aPbrIds.array;
      for (let t = 0; t < g.attributes.position.count; t += 3) {
        const cx = (P[t * 3] + P[t * 3 + 3] + P[t * 3 + 6]) / 3 / 0.1, cy = (P[t * 3 + 1] + P[t * 3 + 4] + P[t * 3 + 7]) / 3 / 0.1, cz = (P[t * 3 + 2] + P[t * 3 + 5] + P[t * 3 + 8]) / 3 / 0.1;
        if (cz > 3.95 && cz < 7.05 && Math.abs(cz - 4) > 0.05 && Math.abs(cz - 7) > 0.05) continue; // (the faces on the wall's front and back only)
        const onPane = cx > 9 && cx < 11 && cy > 6 && cy < 8;
        const anyGlass = [0, 1, 2, 3, 4, 5, 6, 7, 8].some((k) => I[t * 3 + k] === PBR.glass);
        const allGlass = [0, 1, 2, 3, 4, 5, 6, 7, 8].every((k) => I[t * 3 + k] === PBR.glass);
        if (onPane) (paneTris++, allGlass && glassIn++);
        else if (anyGlass) glassOut++;
      }
    }
  assert.ok(paneTris >= 8, `${paneTris} triangles on the panes`);
  assert.equal(glassIn, paneTris, 'every triangle on a pane all glass');
  assert.equal(glassOut, 0, 'no glass on the wall round it');
});

test('water seen through is left out of the surface: the bed and the banks drawn, not an opaque blob under the sheet', () => {
  const w = new World({ size: [4, 1, 4], h: 0.1 });
  for (let x = 0; x < 40; x++)
    for (let z = 0; z < 40; z++) {
      const r = Math.hypot(x - 20, z - 20);
      const bed = r < 8 ? 2 : r < 11 ? 3 + Math.floor(r - 8) : 5;
      for (let y = 0; y < 8; y++) {
        if (y <= bed) w.setVoxel(w.idx(x, y, z), y === bed ? MAT.grass : MAT.soil);
        else if (y <= 4) w.setVoxel(w.idx(x, y, z), MAT.water);
      }
    }
  w.rebuildLists();
  const glassCorners = (see) => {
    const s = new WorldSurface(new THREE.Scene());
    s.seeThroughWater = see;
    s.setWorld(w);
    s.setVisible(true);
    for (let k = 0; k < 20 && !s.ready; k++) s.update(0);
    let n = 0, low = Infinity;
    for (const b of s.batches)
      if (b.mesh) {
        const g = b.mesh.geometry, I = g.attributes.aPbrIds.array, P = g.attributes.position.array;
        for (let v = 0; v < g.attributes.position.count; v++) {
          if ([0, 1, 2].some((k) => I[v * 3 + k] === PBR.glass)) n++;
          if (Math.hypot(P[v * 3] - 2, P[v * 3 + 2] - 2) < 0.3) low = Math.min(low, P[v * 3 + 1]);
        }
      }
    return { n, low };
  };
  const drawn = glassCorners(false), seen = glassCorners(true);
  assert.ok(drawn.n > 0 && drawn.low > 0.45, 'without the refraction the water is drawn (the sheet hides it)');
  assert.equal(seen.n, 0, 'seen through: no water in the surface');
  assert.ok(seen.low < 0.31, `the bed drawn at the pond's middle (${seen.low.toFixed(2)} m)`);
});

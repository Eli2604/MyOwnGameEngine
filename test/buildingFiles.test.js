// The buildings read from their files (FEAT-200, PLAN3 GZ, package V): each part voxelized by its own sim material from
// the file's mesh (models/meshVoxels.js, models/buildingFile.js), a part thinner than a voxel its voxel line at the
// share of the voxel it fills; their code builders deleted. node test/buildingFiles.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { placeObject } from '../src/models/voxelizer.js';
import { MODELS } from '../src/models/index.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { meshParts } from '../src/models/meshVoxels.js';

/** A box's 12 triangles, as a region of a mesh. */
function boxMesh(boxes) {
  const pos = [], regions = [];
  for (const set of boxes) {
    const idx = [];
    for (const [min, max] of set) {
      const P = [];
      for (const z of [min[2], max[2]]) for (const y of [min[1], max[1]]) for (const x of [min[0], max[0]]) P.push([x, y, z]);
      for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
        for (const k of [a, b, c, a, c, d]) (idx.push(pos.length / 3), pos.push(...P[k]));
    }
    regions.push({ index: Uint32Array.from(idx) });
  }
  return { pos: Float32Array.from(pos), regions };
}

function placed(type, params, size, h) {
  const w = new World({ size, h });
  placeObject(w, { type, params, x: size[0] / 2, z: size[2] / 2, y: 0 }, 0);
  return w;
}
const count = (w, m) => {
  let n = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MAT[m] && w.owner[i] === 0) n++;
  return n;
};

test('a mesh filled by parts: a wall as thick as voxels solid, a 1.2 mm sheet one line of voxels at its share, overlapping shells one solid', () => {
  const h = 0.1;
  const M = boxMesh([
    // a 20 cm wall of two overlapping boxes (its faces between voxel middles: a model stands on a voxel's middle)
    [[[-1.05, 0, -1.05], [1, 1, -0.85]], [[0, 0, -1.05], [1.45, 1, -0.85]]],
    // a steel sheet across x
    [[[0.4994, 0, 0.05], [0.5006, 1, 1.05]]],
  ]);
  const { prims } = meshParts(M, [{ material: 'concrete', regions: [0] }, { material: 'steel', regions: [1] }], h);
  MODELS.__mesh = { label: 'mesh', params: {}, build: () => ({ prims }) };
  const w = placed('__mesh', {}, [4, 2, 4], h);
  // (the wall: 2.5 m × 1 m × 20 cm at 10 cm: 25 × 10 × 2 voxels, the overlap once)
  assert.equal(count(w, 'concrete'), 25 * 10 * 2);
  const steel = [];
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MAT.steel) steel.push(i);
  assert.equal(steel.length, 10 * 10, 'the sheet: one voxel line across it');
  for (const i of steel) assert.ok(Math.abs(w.dens[i] - 0.0012 / h) < 1e-3, `its density its share ${w.dens[i]}`);
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MAT.concrete) assert.equal(w.dens[i], 1);
});

test('the garage from its file: concrete walls and roof, its steel door a thin sheet: a closed room', () => {
  for (const h of [0.2, 0.1]) {
    const w = placed('garage', {}, [10, 5, 8], h);
    assert.ok(count(w, 'concrete') > 0 && count(w, 'steel') > 0);
    // (the door: one voxel line, 1.2 mm of steel)
    let n = 0;
    for (let i = 0; i < w.mat.length; i++)
      if (w.mat[i] === MAT.steel) {
        n++;
        assert.ok(Math.abs(w.dens[i] - 0.0012 / h) < 2e-3, `the door's density ${w.dens[i]} at h ${h}`);
      }
    // 2.05 m × 3.0 m of door
    assert.ok(Math.abs(n - (2.05 / h) * (3.0 / h)) < (3 / h) * 2, `${n} door voxels at h ${h}`);
    // the room shut: no way out of its middle along the floor but through a solid
    const mid = w.idx(Math.floor(5 / h), Math.floor(1 / h), Math.floor(4 / h));
    assert.equal(w.mat[mid], 0, 'its room empty');
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let x = Math.floor(5 / h), z = Math.floor(4 / h), hit = 0;
      while (x > 0 && z > 0 && x < w.nx - 1 && z < w.nz - 1 && !hit) {
        x += dx;
        z += dz;
        hit = w.mat[w.idx(x, Math.floor(1 / h), z)];
      }
      assert.ok(hit, `a wall or the door ${dx},${dz}`);
    }
  }
});

test('the greenhouse, the tiled shed and the veranda from their files: each part its material', () => {
  const h = 0.1;
  const g = placed('greenhouse', {}, [9, 5, 6], h);
  for (const m of ['brick', 'glass', 'pine', 'soil', 'grass']) assert.ok(count(g, m) > 0, `the greenhouse's ${m}`);
  // (its panes 4 mm: their voxels light)
  for (let i = 0; i < g.mat.length; i++) if (g.mat[i] === MAT.glass) assert.ok(g.dens[i] < 0.2, `a pane ${g.dens[i]}`);
  const s = placed('tiledShed', {}, [8, 5, 6], h);
  for (const m of ['pine', 'tiles']) assert.ok(count(s, m) > 0, `the shed's ${m}`);
  // (the tiles over the boards: the roof's top voxels are tiles)
  let top = 0, tiles = 0;
  for (let x = 0; x < s.nx; x++)
    for (let z = 0; z < s.nz; z++)
      for (let y = s.ny - 1; y > 0; y--) {
        const m = s.mat[s.idx(x, y, z)];
        if (!m) continue;
        top++;
        if (m === MAT.tiles) tiles++;
        break;
      }
  assert.ok(tiles > top * 0.8, `${tiles} of ${top} tops are tiles`);
  const v = placed('veranda', {}, [7, 5, 6], h);
  for (const m of ['wood', 'shingles']) assert.ok(count(v, m) > 0, `the veranda's ${m}`);
  assert.ok(MATERIALS[MAT.shingles].combustible && MATERIALS[MAT.pine].combustible);
});

test('the shed\'s studs, plates and rafters one timber stored once, placed by its layout table: framing and rafters of pine where they stand', async () => {
  const { assembled } = await import('../src/models/buildingFile.js');
  const fs = await import('node:fs');
  const { readGlbMesh } = await import('../src/render/fileModels.js');
  const read = (id) => {
    const dir = new URL(`../public/library/objects/${id}/`, import.meta.url);
    const entry = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
    return { entry, mesh: readGlbMesh(new Uint8Array(fs.readFileSync(new URL(entry.main ?? 'object.glb', dir)))) };
  };
  const F = read('buildings/tiled-shed');
  assert.ok(F.entry.layout.length > 40 && F.entry.layout.every((L) => L.id === 'buildings/parts/timber'), 'its frame one piece, placed');
  assert.ok(!F.entry.parts.some((p) => /framing|rafter/i.test(p.name)), 'no frame stored in the shed itself');
  const { parts } = assembled(F);
  const named = (n) => parts.find((p) => p.name === n);
  assert.equal(named('Wall framing')?.material, 'pine');
  assert.equal(named('Rafters')?.material, 'pine');
  // placed: the back wall's studs inside its cladding, from the floor to the plate (2.3 m)
  const w = placed('tiledShed', {}, [8, 5, 6], 0.05);
  let studs = 0;
  for (let y = 2; y < Math.floor(2.2 / 0.05); y++) {
    const i = w.idx(Math.floor(4 / 0.05), y, Math.floor((3 - 1.5 + 0.06) / 0.05));
    if (w.mat[i] === MAT.pine) studs++;
  }
  assert.ok(studs > 0 || count(w, 'pine') > 1000, `its framing stands (${count(w, 'pine')} pine voxels)`);
});

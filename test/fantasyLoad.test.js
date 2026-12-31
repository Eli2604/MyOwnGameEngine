import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';
import { buildWorld } from '../src/sim/createSimulation.js';
import { coarseSurface } from '../src/render/scenery.js';
import { FigurePool, FIGURE_BUILD } from '../src/render/figurePool.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';
import SCENERY from '../src/files/rules/scenery.json' with { type: 'json' };

/**
 * WP-FANTASYLOAD (FEAT-279): the user, in ?scenario=fantasy, saw the far house "not loading or lack of detail". From the
 * harbour village the island (its house, mill and tavern built of voxels, 0.4 m) is drawn at its coarse level
 * (render/scenery.js coarseSurface): every voxel was merged into 0.8 m cells, the house a lump of cells and the shore
 * in cell-high steps. Now only the ground is merged (src/files/rules/scenery.json coarse.merged); what is built is drawn
 * as its open faces at its own voxel size, and a cell open to the sky is as high as its top voxel. And the figures'
 * first dressing (their body baked, hair, hands, garments) is counted in the pool's budget for the frame.
 */
const MERGED = new Set(SCENERY.coarse.merged);
const built = (w, i) => !!w.mat[i] && !(w.flags[i] & F_HIDDEN) && !MERGED.has(MATERIALS[w.mat[i]].name);

function coarseOf(name) {
  const w = buildWorld(zoneScene(cloneScene(SCENARIOS.fantasy), name)).world;
  let mesh = null;
  const job = coarseSurface(w, w.sea?.level ?? 0, new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial(), (m) => (mesh = m));
  while (!job.next().done);
  return { w, mesh };
}

test('the fantasy island from the village: its house, mill and tavern at their own voxel size at the coarse level, not 0.8 m cells', () => {
  const { w, mesh } = coarseOf('island');
  assert.ok(mesh.userData.cell >= 2 * w.h - 1e-9, `the ground in cells of ${mesh.userData.cell} m`);
  assert.equal(mesh.userData.fineCell, w.h, 'what is built: faces of its own voxels');
  // every open side of a built voxel is drawn: one face each
  const { nx, ny, nz } = w;
  const shown = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && !!w.mat[x + nx * (y + ny * z)] && !(w.flags[x + nx * (y + ny * z)] & F_HIDDEN);
  let open = 0, house = 0;
  for (let i = 0; i < w.mat.length; i++) {
    if (!built(w, i)) continue;
    const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
    const n0 = open;
    for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]]) if (!shown(x + dx, y + dy, z + dz)) open++;
    if (open > n0 && ['ashlar', 'tiles'].includes(MATERIALS[w.mat[i]].name)) house++;
  }
  assert.ok(house > 1000, `the house's walls and roof seen (${house} voxels with an open side)`);
  const faces = mesh.userData.fine.reduce((t, f) => t + f.count, 0);
  assert.equal(faces, open, 'a face for each open side of what is built');
  assert.ok(faces <= SCENERY.coarse.maxFineFaces);
  // each face its voxel's size, on the voxel grid
  const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const f of mesh.userData.fine)
    for (let j = 0; j < f.count; j += 97) {
      f.getMatrixAt(j, M);
      M.decompose(p, q, s);
      assert.ok(Math.abs(s.x - w.h) < 1e-6 && Math.abs(s.y - w.h) < 1e-6, 'a voxel wide');
      assert.ok(Math.abs(p.x / w.h - Math.round(p.x / w.h)) < 1e-4 && Math.abs(p.y / w.h - Math.round(p.y / w.h)) < 1e-4, 'on the grid');
    }
  // no cell stands for a built voxel alone: every cell holds a voxel of the ground; the cells open to the sky no higher than their top voxel
  const k = Math.round(mesh.userData.cell / w.h);
  let tall = 0;
  for (let j = 0; j < mesh.count; j += 13) {
    mesh.getMatrixAt(j, M);
    M.decompose(p, q, s);
    const [x0, y0, z0] = [p.x, p.y, p.z].map((v) => Math.round(v / w.h));
    let ground = false, top = -1, over = false;
    for (let z = z0; z < Math.min(nz, z0 + k); z++)
      for (let y = y0; y < Math.min(ny, y0 + 2 * k); y++)
        for (let x = x0; x < Math.min(nx, x0 + k); x++) {
          const i = x + nx * (y + ny * z);
          if (!w.mat[i] || w.flags[i] & F_HIDDEN || !MERGED.has(MATERIALS[w.mat[i]].name)) continue;
          if (y >= y0 + k) over = true;
          else (ground = true), (top = Math.max(top, y));
        }
    assert.ok(ground, 'a cell of the ground');
    if (!over && p.y + s.y > (top + 1) * w.h + 1e-6) tall++; // (the ground over it in the cell above: a whole cell, as ever)
  }
  assert.equal(tall, 0, 'no cell higher than the ground in it');
});

test('the castle and the temple at the coarse level: built of voxels, drawn at their own size within the budget', () => {
  for (const name of ['castle', 'temple']) {
    const { w, mesh } = coarseOf(name);
    assert.equal(mesh.userData.fineCell, w.h, `${name}: its stone at ${w.h} m`);
    assert.ok(mesh.userData.fineFaces > 10000 && mesh.userData.fineFaces <= SCENERY.coarse.maxFineFaces, `${name}: ${mesh.userData.fineFaces} faces`);
  }
});

test("a new figure's first dressing counted in the frame's budget: dressed a few a frame, not every one in the first", () => {
  let clock = 0;
  const P = new FigurePool({ now: () => clock, build: () => ({ loadout: 'rifle' }) });
  const list = Array.from({ length: 9 }, (_, k) => ({ id: k, d: k }));
  const dressed = [];
  const first = (f, e) => {
    clock += FIGURE_BUILD.ms; // (his body baked, his hair and garments made)
    dressed.push(e.id);
  };
  const r = P.assign(list, (e) => e.d, first);
  assert.equal(r.built, 1, 'one costly dressing and the frame is done');
  assert.deepEqual(dressed, [0], 'the nearest first');
  let frames = 1;
  while (P.figs.size < list.length && frames < 50) P.assign(list, (e) => e.d, first), frames++;
  assert.equal(frames, list.length, 'one a frame');
  assert.equal(dressed.length, list.length, 'each dressed once');
  // (without the hook, as before: the builds alone timed)
  const Q = new FigurePool({ now: () => clock, build: () => ({ loadout: 'rifle' }) });
  assert.equal(Q.assign(list).built, FIGURE_BUILD.perFrame);
});

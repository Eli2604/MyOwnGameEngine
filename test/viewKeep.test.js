import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World, F_HIDDEN } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { WorldSurface, changedColumns, markChunks } from '../src/render/worldSurface.js';
import { buildScene } from '../src/models/voxelizer.js';
import { PropsRenderer } from '../src/render/props.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';

/** A small place: a field of grass over soil, a brick wall on it (`wall` voxels along x). */
function place(wall = 6) {
  const w = new World({ size: [4, 2, 4], h: 0.1 });
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) for (let y = 0; y < 3; y++) w.setVoxel(w.idx(x, y, z), y === 2 ? MAT.grass : MAT.soil);
  for (let x = 10; x < 10 + wall; x++) for (let y = 3; y < 8; y++) w.setVoxel(w.idx(x, y, 20), MAT.brick);
  w.rebuildLists();
  w.props = [{ type: 'mast', p: [1, 0.3, 1], h: 2 }];
  return w;
}
const settle = (s) => {
  for (let k = 0; k < 60 && (!s.ready || s.chunks.some((c) => c.dirty)); k++) s.update(0);
};
const meshes = (s) => s.batches.map((b) => b.mesh).filter(Boolean);

test("back to a place left (the intro's jump back to the docks): its surface shown again as built, only what changed meshed again", () => {
  const A = place(), B = place(3);
  const s = new WorldSurface(new THREE.Scene());
  s.pool = null; // (meshed here, not in workers)
  s.keep = 1;
  s.setVisible(true);
  s.setWorld(A);
  settle(s);
  assert.ok(s.ready);
  const built = meshes(s);
  assert.ok(built.length > 0);
  const tris = s.group.children.length;
  // away (to the sea): A's meshes out of the drawn group, B's built
  s.setWorld(B);
  for (const m of built) assert.ok(!s.group.children.includes(m), 'A hidden while away');
  settle(s);
  assert.ok(s.ready);
  // (a voxel of A changes while it is away: a hole in its wall)
  A.setVoxel(A.idx(12, 5, 20), 0);
  A.rebuildLists();
  // back: ready at once, the same meshes, one chunk's batch meshed again, not the whole place
  let meshed = 0;
  const build = s.buildChunk.bind(s);
  s.buildChunk = (ch) => (meshed++, build(ch));
  s.setWorld(A);
  assert.ok(s.ready, 'ready at once: no cubes while it is meshed again');
  assert.equal(s.group.children.length, tris);
  s.update(0);
  settle(s);
  assert.ok(meshed >= 1 && meshed <= 8, `only the changed chunks meshed again (${meshed} of ${s.chunks.length})`);
  assert.ok(built.filter((m) => s.group.children.includes(m)).length >= built.length - 1, 'the rest drawn as built');
  // and B kept in turn (keep 1), C would push it out
  assert.ok(s.kept.has(B));
  s.setWorld(place(2));
  assert.ok(!s.kept.has(B) && s.kept.has(A) && s.kept.size === 1);
});

test('nothing kept where the tier keeps no places: a world left is freed, built again on the way back', () => {
  const A = place(), B = place(3);
  const s = new WorldSurface(new THREE.Scene());
  s.pool = null;
  s.setVisible(true);
  s.setWorld(A);
  settle(s);
  s.setWorld(B);
  settle(s);
  s.setWorld(A);
  assert.equal(s.ready, false);
  assert.ok(!s.kept?.size);
  // (the tiers: the better ones keep one place or more, the lowest none)
  for (const L of QUALITY_LEVELS) assert.ok(Number.isInteger(QUALITY_PRESETS[L].keepPlaces) && QUALITY_PRESETS[L].groundRamp >= 12, L);
  assert.ok(QUALITY_PRESETS.high.keepPlaces >= 1 && QUALITY_PRESETS.lowest.keepPlaces === 0);
});

test("a place's props kept built while away: the same objects back, not built again", () => {
  const A = place(), B = place(3);
  const P = new PropsRenderer(new THREE.Scene());
  P.keep = 1;
  P.setWorld(A);
  const mast = P.group.children[0];
  assert.ok(mast);
  let built = 0;
  const b0 = P.build.bind(P);
  P.build = (pr) => (built++, b0(pr));
  P.setWorld(B);
  assert.equal(built, 1);
  assert.ok(!P.group.children.includes(mast));
  P.setWorld(A);
  assert.equal(built, 1, 'not built again');
  assert.equal(P.group.children[0], mast);
  assert.equal(P.lodItems.length, 1);
});

test('a place built again by an edit (world.rebuildOf): no voxel cubes, its meshes kept, only the chunks round what changed meshed again (PLAN3 GB)', () => {
  const A = place();
  const s = new WorldSurface(new THREE.Scene());
  s.pool = null;
  s.keep = 1;
  s.setVisible(true);
  s.setWorld(A);
  settle(s);
  assert.ok(s.ready);
  const built = meshes(s);
  // the same place built again (an object placed that adds no voxels): every mesh kept, nothing meshed again
  const B = place();
  B.rebuildOf = A;
  let meshed = 0;
  const build = s.buildChunk.bind(s);
  s.buildChunk = (ch) => (meshed++, build(ch));
  s.setWorld(B);
  assert.ok(s.ready, 'ready at once: no cubes');
  assert.equal(s.world, B);
  assert.equal(s.carried.changed, 0);
  assert.ok(!s.kept?.has(A), 'the old world not kept: it does not come back');
  for (let k = 0; k < 40; k++) s.update(0);
  assert.equal(meshed, 0, 'nothing meshed again');
  assert.deepEqual(meshes(s), built, 'the same meshes drawn');
  // built again with a change (a shorter wall): its chunks meshed again, the old meshes shown till then
  const C = place(3);
  C.rebuildOf = B;
  s.setWorld(C);
  assert.ok(s.ready);
  assert.ok(s.carried.changed >= 1 && s.carried.changed < s.chunks.length, `only round the change (${s.carried.changed} of ${s.chunks.length})`);
  assert.equal(meshes(s).length, built.length, 'the old meshes drawn while it is meshed again');
  settle(s);
  for (let k = 0; k < 40; k++) s.update(0);
  assert.ok(meshed >= 1 && meshed <= s.carried.changed + 2, `meshed again: ${meshed}`);
  // (the same surface as a place meshed from scratch)
  const f = new WorldSurface(new THREE.Scene());
  f.pool = null;
  f.setVisible(true);
  f.setWorld(place(3));
  settle(f);
  const tris = (S) => S.batches.reduce((n, b) => n + (b.mesh ? b.mesh.geometry.attributes.position.count : 0), 0);
  assert.equal(tris(s), tris(f));
  // another size: not carried, meshed anew
  const D = new World({ size: [3, 2, 3], h: 0.1 });
  D.rebuildOf = C;
  s.setWorld(D);
  assert.ok(!s.ready);
});

test('changedColumns: the columns where the voxels differ (material, hidden, colour), markChunks the chunks round them', () => {
  const A = place(), B = place();
  assert.equal(changedColumns(A, B).reduce((n, v) => n + v, 0), 0);
  B.tint[B.idx(3, 1, 7) * 3 + 2] ^= 1;
  B.flags[B.idx(30, 1, 33)] |= F_HIDDEN;
  B.setVoxel(B.idx(20, 4, 5), MAT.brick);
  const col = changedColumns(A, B);
  assert.deepEqual([...col.keys()].filter((c) => col[c]).sort((a, b) => a - b), [3 + 40 * 7, 20 + 40 * 5, 30 + 40 * 33].sort((a, b) => a - b));
  const chunks = [];
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) chunks.push({ x, y: 0, z, lod: 0, dirty: false });
  markChunks(chunks, changedColumns(A, place()), 40, 40, 16);
  assert.ok(chunks.every((c) => !c.dirty));
  const one = new Uint8Array(40 * 40);
  one[2 + 40 * 2] = 1;
  assert.equal(markChunks(chunks, one, 40, 40, 16), 1, 'a change in the corner: its chunk alone (the margin 6 voxels)');
  one[17 + 40 * 2] = 1;
  chunks.forEach((c) => (c.dirty = false));
  assert.equal(markChunks(chunks, one, 40, 40, 16), 2, 'one voxel over the border: both chunks');
  assert.equal(changedColumns(A, new World({ size: [3, 2, 3], h: 0.1 })), null);
});

test('an object added leaves the generated vegetation as it was (seeded by its place among it, not by its index after the objects)', () => {
  const scene = (extra) => ({ world: { size: [16, 8, 16], h: 0.25, ground: 'soil' }, objects: [{ type: 'vegetation', params: { width: 10, depth: 10, treeDensity: 6, shrubs: 0, flowers: 0, stones: 0, mushrooms: 0, grassTufts: 0, deadWood: 0 }, x: 6, z: 8 }, ...extra] });
  const A = buildScene(scene([])).world;
  const B = buildScene(scene([{ type: 'crate', params: { size: 0.8 }, x: 14.5, z: 14.5 }])).world;
  assert.ok(A.trees.length > 0, 'trees grown');
  let diff = 0, where = 0;
  for (let i = 0; i < A.mat.length; i++)
    if (A.mat[i] !== B.mat[i] || A.tint[i * 3] !== B.tint[i * 3]) {
      diff++;
      const x = i % A.nx, z = (i / (A.nx * A.ny)) | 0;
      if (x < 52 || z < 52) where++;
    }
  assert.ok(diff > 0, 'the crate is there');
  assert.equal(where, 0, 'nothing else changed');
});

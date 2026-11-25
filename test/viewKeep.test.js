import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { WorldSurface } from '../src/render/worldSurface.js';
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

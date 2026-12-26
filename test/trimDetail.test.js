import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World, F_HIDDEN } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { presetOf } from '../src/render/quality.js';
import { findPanes, findEaves, findGutters, findQuoins, streetOf, trimBoxes, BuildingTrim, TRIM_RULES, BOX_REFLECT_GLSL } from '../src/render/buildingTrim.js';
import { patchesOf } from '../src/render/shaderPatch.js';

// WP-TRIM2 (FEAT-345, AAA A13): the buildings that hold up close: gutters, downpipes and quoins, furniture cards in the
// rooms, the glass's box-projected reflection, the placed windows (sim/windows.js) drawn the same way.

// a small house's wall: brick across z = 19..20 (its outside +z), a window of glass in it, a roof over the inside whose
// tiles overhang the wall by two voxels; optionally the ground and a facing building across the street
function house({ street = false, hidden = false } = {}) {
  const w = new World({ size: [5, 4, 5], h: 0.125 });
  const set = (x, y, z, m) => w.setVoxel(w.idx(x, y, z), MAT[m]);
  for (let x = 4; x < 36; x++) for (let y = 0; y < 24; y++) for (const z of [19, 20]) set(x, y, z, x >= 14 && x < 22 && y >= 8 && y < 17 ? (z === 20 ? 'glass' : 'brick') : 'brick');
  for (let x = 14; x < 22; x++) for (let y = 8; y < 17; y++) w.mat[w.idx(x, y, 19)] = 0;
  for (let x = 4; x < 36; x++) for (let z = 4; z < 23; z++) set(x, 24, z, z >= 21 ? 'tiles' : 'concrete');
  if (street) {
    for (let x = 0; x < 40; x++) for (let z = 21; z < 40; z++) set(x, 0, z, 'concrete');
    for (let x = 0; x < 40; x++) for (let y = 1; y < 16; y++) set(x, y, 36, 'brick');
  }
  if (hidden) for (let x = 14; x < 22; x++) for (let y = 8; y < 17; y++) w.flags[w.idx(x, y, 20)] |= F_HIDDEN;
  w.rebuildLists();
  return w;
}

test('the gutters: along the eaves\' straight runs (not the verges\' steps), a downpipe down the wall at an end', () => {
  const w = house();
  const E = findEaves(w);
  const { gutters, pipes } = findGutters(w, E);
  const G = TRIM_RULES.gutters, P = TRIM_RULES.downpipes, h = 0.125;
  assert.equal(gutters.length, 1, 'the eaves\' edge along the wall; the verges two voxels long: none');
  const g = gutters[0];
  assert.ok(Math.abs(g.s[0] - 32 * h) < 1e-9 && Math.abs(g.s[2] - G.width) < 1e-9, JSON.stringify(g));
  // (hung on the fascia's face, out past the edge of the tiles at z = 23)
  assert.ok(g.c[2] - G.width / 2 > 23 * h && g.c[2] - G.width / 2 < 23 * h + 0.05);
  assert.ok(g.c[1] < 25 * h && g.c[1] > 24 * h);
  // one downpipe (the run under bothOver) and its neck; the pipe on the wall's face (z = 21 voxels), down to the ground
  assert.deepEqual(pipes.map((p) => p.kind).sort(), ['neck', 'pipe']);
  const pipe = pipes.find((p) => p.kind === 'pipe');
  assert.ok(Math.abs(pipe.c[2] - (21 * h + P.off + P.size / 2)) < 1e-9, JSON.stringify(pipe));
  assert.ok(pipe.c[1] - pipe.s[1] / 2 < 1e-9 && pipe.s[1] > P.minLength);
  // a run longer than bothOver: both ends
  const long = findGutters(w, E, { ...TRIM_RULES, downpipes: { ...P, bothOver: 1 } });
  assert.equal(long.pipes.filter((p) => p.kind === 'pipe').length, 2);
});

test('the quoins: on the masonry walls\' outside corners at least minH high, alternately long and short; not a jamb', () => {
  const w = house();
  const Q = findQuoins(w), R = TRIM_RULES.quoins, h = 0.125;
  assert.ok(Q.length > 0);
  // (the wall's four corners, 3 m high: a course every 26 cm; the window's reveal too short)
  const n = Math.floor((24 * h) / R.course);
  assert.equal(Q.length, 4 * n);
  for (const q of Q) {
    assert.equal(q.wall, 'brick');
    const x0 = q.c[0] - q.s[0] / 2, x1 = q.c[0] + q.s[0] / 2;
    assert.ok(x0 < 4 * h + 1e-9 || x1 > 36 * h - 1e-9, `at a corner: ${q.c}`);
  }
  // long and short by turns along each face
  const col = Q.filter((q) => q.c[0] > 2 && q.c[2] > 2.5).sort((a, b) => a.c[1] - b.c[1]);
  assert.ok(Math.abs(col[0].s[0] - (R.long + R.project)) < 1e-9 && Math.abs(col[1].s[0] - (R.short + R.project)) < 1e-9);
  // a wall too low for them (a door's jamb, a garden wall): none
  assert.equal(findQuoins(w, { ...TRIM_RULES, quoins: { ...R, minH: 3.5 } }).length, 0);
});

test('the street before a window: its ground and the facing building (depth, top), for the glass\'s box projection', () => {
  const w = house({ street: true }), h = 0.125;
  const p = findPanes(w)[0];
  const st = streetOf(w, (p.u0 + p.u1) / 2, (p.v0 + p.v1) / 2, p.face, 0, 1);
  assert.equal(st.ground, h);
  assert.ok(Math.abs(st.depth - (36 * h - p.face)) < 1e-9, JSON.stringify(st));
  assert.equal(st.top, 16 * h);
  // nothing across it: no building, the box out maxDepth
  const open = streetOf(house(), (p.u0 + p.u1) / 2, (p.v0 + p.v1) / 2, p.face, 0, 1);
  assert.equal(open.depth, -TRIM_RULES.reflect.maxDepth);
});

test('placed windows (sim/windows.js): their hidden glass gets the sill, lintel and room, not a frame of ours; other hidden glass nothing', () => {
  const w = house({ hidden: true });
  assert.equal(findPanes(w).length, 0, 'hidden glass of something else (a train, a church): its own object draws it');
  w.windows = [{ owner: 3 }];
  for (let x = 14; x < 22; x++) for (let y = 8; y < 17; y++) w.owner[w.idx(x, y, 20)] = 3;
  const P = findPanes(w);
  assert.equal(P.length, 1);
  assert.equal(P[0].sim, true);
  assert.deepEqual(trimBoxes(P).map((b) => b.kind).sort(), ['lintel', 'sill']);
  const T = new BuildingTrim(new THREE.Group());
  T.configure(presetOf(1));
  T.setWorld(w);
  T.update(0, 0);
  const rooms = T.meshes.find((m) => m.name === 'trim:rooms');
  const m = new THREE.Matrix4(), pos = new THREE.Vector3();
  rooms.getMatrixAt(0, m);
  pos.setFromMatrixPosition(m);
  assert.ok(pos.z < 20 * 0.125, 'its room behind its own translucent pane');
  assert.equal(rooms.geometry.getAttribute('aGlass').getW(0), 0, 'its pane reflects (render/windows.js), not the room');
});

test('drawn: the gutters, downpipes and quoins in the stone\'s and paint\'s draws (no draw more); the rooms\' cards and reflection in their one patch', () => {
  const T = new BuildingTrim(new THREE.Group());
  T.configure(presetOf(1));
  T.setWorld(house({ street: true }));
  T.update(0, 0);
  assert.deepEqual(T.meshes.map((m) => m.name).sort(), ['trim:paint', 'trim:rooms', 'trim:seams', 'trim:stone']);
  const stone = T.meshes.find((m) => m.name === 'trim:stone'), paint = T.meshes.find((m) => m.name === 'trim:paint');
  assert.equal(stone.count, 2 + T.quoins.length, 'the sill, the lintel and the quoins');
  assert.equal(paint.count, 3 + T.eaves.length + T.gutters.gutters.length + T.gutters.pipes.length);
  assert.ok(T.gutters.gutters.length === 1 && T.gutters.pipes.length === 2 && T.quoins.length > 0);
  const rooms = T.meshes.find((m) => m.name === 'trim:rooms');
  assert.deepEqual(patchesOf(rooms.material).filter((n) => n.startsWith('trim:')), ['trim:interior']);
  const G = rooms.geometry.getAttribute('aGlass');
  assert.deepEqual([G.getX(0), G.getZ(0), G.getW(0)], [0.125, 2, 1], 'the ground, the facing building\'s top, reflecting');
  assert.ok(G.getY(0) > 1.5 && G.getY(0) < 2);
  const F = TRIM_RULES.interior.furniture;
  assert.deepEqual(T.U.uRoomF.value.toArray(), [F.chance, F.person, F.depth[0], F.depth[1]]);
  assert.equal(T.U.uRoomL.value.z, F.roomH);
  // the patch: the cards and the box projection in the room's program (run on three's standard shader)
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  const before = sh.vertexShader.length + sh.fragmentShader.length;
  rooms.material.onBeforeCompile(sh, { capabilities: {}, extensions: { has: () => false } });
  assert.ok(sh.fragmentShader.includes('trimBoxDir( vRoomW') && sh.fragmentShader.includes('a standard lamp'));
  assert.ok(sh.vertexShader.includes('vGlass = aGlass'));
  assert.ok(sh.uniforms.uRoomFacade && sh.uniforms.uWSky);
  assert.ok(sh.vertexShader.length + sh.fragmentShader.length > before);
  assert.ok(BOX_REFLECT_GLSL.includes('ENVMAP_TYPE_PMREM'));
});

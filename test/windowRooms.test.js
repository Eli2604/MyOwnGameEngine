import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { presetOf } from '../src/render/quality.js';
import { findPanes, paneRects, roomCells, roomLight, BuildingTrim, TRIM_RULES } from '../src/render/buildingTrim.js';

// WP-ROOMS (AAA A13): the rooms behind the voxel windows on high cover the windows' glass cells only (not the wall a
// window's box takes in), and are lit as by day through the window over a floor that is never black.

const h = 0.125;

// a brick wall across z = 19..20 (its outside +z) under a roof; glass in z = 20 where glassAt(x, y), the inside layer open
function wall(glassAt) {
  const w = new World({ size: [5, 4, 5], h });
  const set = (x, y, z, m) => w.setVoxel(w.idx(x, y, z), MAT[m]);
  for (let x = 4; x < 36; x++) for (let y = 0; y < 24; y++) {
    set(x, y, 20, glassAt(x, y) ? 'glass' : 'brick');
    if (!glassAt(x, y)) set(x, y, 19, 'brick');
  }
  for (let x = 4; x < 36; x++) for (let z = 4; z < 23; z++) set(x, 24, z, 'concrete');
  w.rebuildLists();
  return w;
}

// an L of glass: x 14..21, y 8..16, less its top right corner (x 18..21, y 13..16): 56 of its box's 72 cells
const inL = (x, y) => x >= 14 && x < 22 && y >= 8 && y < 17 && !(x >= 18 && y >= 13);

test('paneRects: the mask\'s ones in rectangles, no zero covered, a full mask one rectangle', () => {
  const mask = Uint8Array.from([1, 1, 0, 1, 1, 1, 0, 1, 1]);
  const R = paneRects(mask, 3, 3);
  const cover = new Uint8Array(9);
  for (const r of R) for (let v = r.v0; v < r.v1; v++) for (let u = r.u0; u < r.u1; u++) cover[v * 3 + u]++;
  assert.deepEqual([...cover], [...mask], 'each glass cell once, no wall cell');
  assert.deepEqual(paneRects(new Uint8Array(12).fill(1), 4, 3), [{ u0: 0, u1: 4, v0: 0, v1: 3 }]);
});

test('the room quads cover only the window\'s glass cells (an L\'s box takes in wall: no room there)', () => {
  const w = wall(inL);
  const P = findPanes(w);
  assert.equal(P.length, 1);
  const cells = roomCells(P);
  let area = 0;
  for (const c of cells) {
    area += (c.u1 - c.u0) * (c.v1 - c.v0);
    for (let x = Math.round(c.u0 / h); x < Math.round(c.u1 / h); x++)
      for (let y = Math.round(c.v0 / h); y < Math.round(c.v1 / h); y++) assert.equal(w.mat[w.idx(x, y, 20)], MAT.glass, `a room over (${x}, ${y}): wall`);
  }
  assert.ok(Math.abs(area - 56 * h * h) < 1e-9, `the rooms' area ${area}: the glass's`);
  // drawn: one room quad a rectangle, each its rectangle's size and middle
  const T = new BuildingTrim(new THREE.Group());
  T.configure(presetOf(1));
  T.setWorld(w);
  T.update(0, 0);
  const rooms = T.meshes.find((m) => m.name === 'trim:rooms');
  assert.equal(rooms.count, cells.length);
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  cells.forEach((c, k) => {
    rooms.getMatrixAt(k, m);
    m.decompose(pos, q, sc);
    assert.ok(Math.abs(sc.x - (c.u1 - c.u0)) < 1e-6 && Math.abs(sc.y - (c.v1 - c.v0)) < 1e-6, `room ${k}: ${sc.toArray()}`);
    assert.ok(Math.abs(pos.x - (c.u0 + c.u1) / 2) < 1e-6 && Math.abs(pos.y - (c.v0 + c.v1) / 2) < 1e-6);
  });
  // a plain window: one room, its whole opening
  const full = findPanes(wall((x, y) => x >= 14 && x < 22 && y >= 8 && y < 17));
  assert.deepEqual(roomCells(full).map((c) => [c.u0, c.u1, c.v0, c.v1]), [[14 * h, 22 * h, 8 * h, 17 * h]]);
});

test('the room\'s shading: lit from the window\'s outside, over a non-zero ambient floor', () => {
  const L = TRIM_RULES.interior.light;
  assert.ok(L.floor > 0 && L.min > 0 && L.sky > 0, 'a floor: never black');
  assert.deepEqual(roomLight(), [L.sky, L.sun, L.floor, L.min]);
  const T = new BuildingTrim(new THREE.Group());
  assert.deepEqual(T.U.uRoomA.value.toArray(), roomLight());
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  T.roomM.onBeforeCompile(sh, { capabilities: {}, extensions: { has: () => false } });
  assert.ok(sh.uniforms.uRoomA === T.U.uRoomA);
  assert.ok(sh.fragmentShader.includes('uWSky * uRoomA.z + uRoomA.w'), 'the floor in the room\'s light');
  assert.ok(sh.fragmentShader.includes('reflectedLight.directDiffuse * uRoomA.y'), 'the sun through the window');
  assert.ok(!sh.fragmentShader.includes('normal = -normal'), 'not lit by the probe inside the building');
});

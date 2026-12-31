// An island group's far land and sea bed (FEAT-474, WP-ISLANDS2): the coast from OSM's coastline finer than the
// heights, the sea bed deeper than the places' voxel base (the scene's archipelago field), the far rung a heightfield.
// Made-up small fixtures only (no real data: OSM is ODbL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as GF from '../src/world/gen/geo/geoFrame.js';
import * as GO from '../src/world/gen/geo/geoOsm.js';
import * as GL from '../src/world/gen/geo/geoLand.js';
import * as GB from '../src/world/gen/geo/geoBuilt.js';
import * as GS from '../src/world/gen/geo/geoScene.js';
import { makeArchipelago, fieldHeight } from '../src/world/gen/terrain/archipelago.js';
import { farRung, farCost, farField } from '../src/render/farView.js';
import { ProxyRenderer } from '../src/render/proxies.js';
import * as THREE from 'three';

const R = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../src/files/rules/geoIslands.json'), 'utf8'));

// (a square island, x and z −100..100, its coastline drawn with the land on its left: on a map with north up
// (z runs south) anticlockwise)
const SQUARE = [[-100, 100], [100, 100], [100, -100], [-100, -100], [-100, 100]];

test('the coast side: + on the land (OSM: the land on the line\'s left), − on the sea, nothing past the band', () => {
  const G = GF.gridOver([-160, -160, 160, 160], 4);
  const S = GL.coastSide(G, [{ line: SQUARE }], 20);
  const at = (x, z) => S[Math.round((x - G.x0) / G.cell) + G.nx * Math.round((z - G.z0) / G.cell)];
  assert.ok(Math.abs(at(-88, 0) - 12) < 1e-3, `inside by 12 m: ${at(-88, 0)}`);
  assert.ok(Math.abs(at(112, 0) + 12) < 1e-3, `outside by 12 m: ${at(112, 0)}`);
  assert.ok(at(88, 88) > 0 && at(108, 108) < 0, 'at a corner the side holds');
  assert.ok(Number.isNaN(at(0, 0)) && Number.isNaN(at(150, 0)), 'past the band: none');
  // (drawn the other way round: the sea inside)
  const back = GL.coastSide(G, [{ line: SQUARE.slice().reverse() }], 20);
  assert.ok(back[Math.round((-88 - G.x0) / G.cell) + G.nx * Math.round((0 - G.z0) / G.cell)] < 0);
});

test('the coast followed finer than the heights: land raised by the line, sea sunk past it, OSM\'s land kept', () => {
  const G = GF.gridOver([-160, -160, 160, 160], 2);
  const N = G.nx * G.nz;
  // (the heights' own coast 20 m off OSM's on the east: land to x 120, and too far in on the west: land from x −80)
  const h = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const [x, z] = GF.nodeXZ(G, c);
    h[c] = x > -80 && x < 120 && Math.abs(z) < 100 ? 3 : -2;
  }
  const dry = new Uint8Array(N);
  const keep = Math.round((110 - G.x0) / G.cell) + G.nx * Math.round((40 - G.z0) / G.cell);
  dry[keep] = 1;
  const n = GL.followCoast(G, h, dry, [{ line: SQUARE }], R.coast.band, R.coast);
  assert.ok(n > 0, `${n} nodes changed`);
  const at = (x, z) => h[Math.round((x - G.x0) / G.cell) + G.nx * Math.round((z - G.z0) / G.cell)];
  assert.ok(at(-96, 0) > 0, 'west: OSM\'s land raised where the heights had sea');
  assert.ok(at(-96, 0) <= R.coast.landMax);
  assert.ok(at(110, 0) < 0, 'east: the heights\' land past the line sunk');
  assert.ok(at(110, 40) > 0, 'a building or OSM\'s land past it kept');
  assert.equal(at(0, 0), 3, 'inland past the band: as it was');
  assert.equal(at(150, 0), -2, 'out at sea past the band: as it was');
  assert.equal(GL.followCoast(G, h, dry, [], 20, R.coast), 0, 'no coastline: nothing');
});

test('the sea bed bounded softly: as it is to the knee, never past its deepest', () => {
  const S = R.seaBed;
  assert.equal(GL.boundDepth(12, S), 12);
  assert.ok(GL.boundDepth(S.knee + 30, S) < S.knee + 30 && GL.boundDepth(S.knee + 30, S) > S.knee);
  assert.ok(GL.boundDepth(5000, S) <= S.maxDepth);
  let last = 0;
  for (let d = 0; d < 1000; d += 7) {
    const b = GL.boundDepth(d, S);
    assert.ok(b >= last, 'deeper stays deeper');
    last = b;
  }
  assert.ok(S.maxDepth > R.sea.maxDepth && S.maxDepth > R.focus.base, 'deeper than the voxels\' base');
});

/** A made-up far grid: an island in the middle (to 40 m), the bed falling to 400 m at the edges; an islet at (2600, 2600). */
function madeUpFar() {
  const far = GF.gridOver([0, 0, 3000, 3000], 100);
  for (let c = 0; c < far.h.length; c++) {
    const [x, z] = GF.nodeXZ(far, c);
    const r = Math.hypot(x - 1500, z - 1500);
    far.h[c] = r < 500 ? 40 * (1 - r / 500) + 0.5 : -Math.min(400, (r - 500) * 0.8);
    if (Math.hypot(x - 2600, z - 2600) < 60) far.h[c] = 6;
  }
  return far;
}

test('the region\'s sea bed: deeper than the voxels\' base, sloping off the coast, bounded; land in the places sunk', () => {
  const far = madeUpFar();
  const FD = GB.farDistances(far);
  const place = [1000, 1000, 2000, 2000];
  const F = GL.seaBedField(far, FD.land, [place], [0, 0], R);
  assert.ok(F.nx >= 2 && F.nz >= 2 && F.cell >= R.seaBed.cell);
  assert.ok(F.deepest > R.focus.base, `deeper than the 10 m base: ${F.deepest} m`);
  assert.ok(F.deepest <= R.seaBed.maxDepth, `bounded: ${F.deepest} m`);
  const H = fieldHeight(F);
  assert.ok(Math.abs(H(1500, 1500) + R.seaBed.underPlace) < 0.05, `land in a place's box sunk under the sea: ${H(1500, 1500)}`);
  assert.ok(H(2600, 2600) > 0, 'an islet outside every place kept');
  // (off the coast: shallow first, deeper out)
  const near = H(1500, 2100), out = H(1500, 2900);
  assert.ok(near < 0 && near > out, `sloping off: ${near} near, ${out} out`);
  assert.ok(-near <= R.seaBed.shore + 200 * R.seaBed.slope + 1, 'near the coast: at most its slope');
  // (drawn round the place: the archipelago's floor is the field, the focus tile's shelf eased from its floor)
  const A = makeArchipelago({ field: { x0: F.x0, z0: F.z0, cell: F.cell, nx: F.nx, nz: F.nz, h: F.h }, zones: [{ box: [1400, 1950, 1600, 2050], floor: -10 }] });
  assert.ok(A.heightAt(1500, 2900) < -R.focus.base, 'the floor deeper than the voxels\' base out there');
  assert.ok(A.heightAt(1500, 2052) >= -10.1, 'beside the focus tile: its floor');
  assert.ok(Math.abs(A.heightAt(200, 2900) - H(200, 2900)) < 1e-6, 'elsewhere the field as it is');
});

/** A made-up place's land (a far place over the island's middle). */
function madeUpPlace(rect, kind = 'far') {
  const far = madeUpFar();
  const FD = GB.farDistances(far);
  const src = { height: (x, z) => GF.sampleGrid(far, x, z), far, farSea: FD.sea, farLand: FD.land };
  const P = GL.makePlaceLand(rect, kind, src, GO.noFeatures(), R, 'subpolar');
  P.objects = [];
  return P;
}

test('the far rung a heightfield: its land\'s hills, its cover\'s colours, the sea a plate under its level', () => {
  const P = madeUpPlace([600, 600, 2400, 2400]);
  assert.ok(P.hasSea, 'a coast');
  const Z = GS.zoneOf(P, 'far001', 'Far 1', [0, 0], R);
  const F = Z.proxy.field;
  assert.ok(F, 'its proxy carries its field');
  assert.equal(Math.max(F.nx, F.nz), R.farField.farN);
  const [sx, , sz] = Z.world.size;
  const read = farField(F, sx, sz);
  const mid = read.y[Math.floor(read.nx / 2) + read.nx * Math.floor(read.nz / 2)];
  const edge = read.y[0];
  // (its own frame: the ground at base + its height over the sea)
  assert.ok(mid > edge + 20, `the hill seen from afar: ${mid} in the middle, ${edge} at the corner`);
  assert.ok(mid > P.base + 30 && mid <= P.base + 40.5, `the middle near the hill's top over the base: ${mid}`);
  assert.ok(read.palette.every((c) => /^#[0-9a-f]{6}$/i.test(c)) && read.ci.every((i) => i >= 0 && i < read.palette.length));
  const boxes = farRung(Z);
  assert.ok(boxes.field, 'the far rung has its field');
  assert.equal(boxes.length, 1, 'no flat plate of land: only the sea\'s');
  assert.ok(boxes[0].y + boxes[0].h < Z.proxy.sea, 'the sea plate under the sea\'s level');
  const cost = farCost(boxes);
  assert.equal(cost.draws, 2);
  assert.equal(cost.triangles, 12 + 2 * (read.nx - 1) * (read.nz - 1));
  // (drawn: the boxes and one mesh of the field)
  const PR = new ProxyRenderer(new THREE.Scene());
  const obj = PR.farMesh(boxes);
  const meshes = [];
  obj.traverse((o) => o.isMesh && meshes.push(o));
  const fm = meshes.find((m) => m.name === 'far rung field');
  assert.ok(fm, 'its field a mesh');
  assert.equal(fm.geometry.attributes.position.count, read.nx * read.nz);
  assert.ok(fm.geometry.attributes.color, 'in its cover\'s colours');
  // (a place with no field: as before, a plate)
  const plain = farRung({ ...Z, proxy: { color: '#777777', height: 10 } });
  assert.ok(!plain.field && plain.length === 1);
  PR.drop({ obj });
});

test('a focus tile\'s field: fewer vertices than a far place\'s, inside its box', () => {
  const P = madeUpPlace([1200, 1200, 1800, 1800], 'focus');
  const Z = GS.zoneOf(P, 'focus001', 'Focus 1', [0, 0], R);
  assert.equal(Math.max(Z.proxy.field.nx, Z.proxy.field.nz), R.farField.focusN);
  const read = farField(Z.proxy.field, Z.world.size[0], Z.world.size[2]);
  assert.ok(read.y.every((v) => Number.isFinite(v) && v >= 0), 'every height known, over the place\'s floor');
});

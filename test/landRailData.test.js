// FEAT-205 (c), WP-LANDDATA: the Fantasy island's land as a heightmap file (public/library/lands/dragonIsle.*) that
// the sea, the frigate and the voyages sample; the Port city railway's line placed in its scene (railways.portLine),
// read from the copy `scenes.mjs export` writes (railLine.json), the same as the builder made it before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { landMap } from '../src/files/landMaps.js';
import { dragonIsleHeight } from '../tools/authoring/lands/dragonIsle.js';
import { makeArchipelago } from '../src/world/gen/terrain/archipelago.js';
import { landOf, landBed } from '../src/vehicles/ship/frigateWorld.js';
import { sceneVoyages } from '../src/world/transport/sea/voyages.js';
import { railLine, TRACK_Z, STATIONS } from '../src/world/transport/rail/line.js';
import { CITY, CITY2 } from '../src/models/portCoast.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));

test('the dragon isle\'s map: its points are the land\'s function, floor outside', () => {
  const L = landMap('dragonIsle');
  assert.ok(L, 'the map read (public/library/lands/dragonIsle.land.json)');
  const head = json('public/library/lands/dragonIsle.land.json');
  assert.equal(L.nx, head.nx);
  assert.equal(L.nz, head.nz);
  // (on the grid's points: the function's height to the file's step)
  for (let k = 0; k < 400; k++) {
    const i = (k * 7919) % L.nx;
    const j = (k * 104729) % L.nz;
    const x = L.origin[0] + i * L.cell;
    const z = L.origin[1] + j * L.cell;
    assert.ok(Math.abs(L.height(x, z) - Math.max(L.floor, dragonIsleHeight(x, z))) <= head.scale / 2 + 1e-4, `at ${x}, ${z}`);
  }
  // (between them on smooth ground: the village square, the valley, the bay, the great forest's slope)
  for (const [x, z] of [[85.3, 50.7], [110.2, 64.9], [39.1, 94.3], [140.7, 110.2], [-20.3, 40.1]]) {
    assert.ok(Math.abs(L.height(x, z) - Math.max(L.floor, dragonIsleHeight(x, z))) < 0.05, `at ${x}, ${z}`);
  }
  assert.equal(L.height(5000, 5000), L.floor);
});

test('the sea, the frigate and the voyages sample the map', () => {
  const L = landMap('dragonIsle');
  const A = makeArchipelago({ seed: 13, lands: ['dragonIsle'], islands: [] });
  // (on the land the drawn ground is the map's: the ocean floor is far under it)
  for (const [x, z] of [[85.3, 50.7], [128, 39], [39.1, 94.3]]) assert.ok(Math.abs(A.heightAt(x, z) - L.height(x, z)) < 1e-9, `the sea at ${x}, ${z}`);
  const F = landOf({ params: { land: 'dragonIsle', landX: 14, landZ: 70 } });
  assert.ok(F);
  assert.equal(F.height, L.height);
  assert.ok(Math.abs(landBed({ land: F, off: [0, 0, 0], level: 5.75 }, 25, 24) - (5.75 + L.height(39, 94))) < 1e-9);
  assert.equal(landOf({ params: { land: 'nowhere' } }), null);
  const svc = sceneVoyages({ voyages: [], voyageLand: 'dragonIsle' });
  assert.ok(Math.abs(svc.depthAt(39, 94) + L.height(39, 94)) < 1e-9);
});

test('the railway\'s line is its scene\'s, the same as built before', () => {
  const line = railLine();
  // (the builder's line at git 85bfb7119, src/world/transport/rail/line.js, as JSON)
  assert.equal(createHash('sha256').update(JSON.stringify(line)).digest('hex').slice(0, 16), 'b55df6f98ee1c69e');
  const scene = json('public/examples/scenes/portCity/portCity.scene.json').scene;
  const { trackZ, ...placed } = scene.railways.portLine;
  assert.deepEqual(placed, line);
  assert.deepEqual(trackZ, TRACK_Z);
  assert.deepEqual(json('public/examples/scenes/portCity/railLine.json').line, scene.railways.portLine);
  assert.deepEqual(STATIONS.city.P, CITY);
  assert.deepEqual(STATIONS.city2.P, CITY2);
  assert.deepEqual(line.tracks.map((t) => t.id), ['A@city', 'A@railway', 'A@city2', 'B@city2', 'B@railway', 'B@city', 'X@city', 'X@city2', 'Y@city', 'Y@city2']);
});

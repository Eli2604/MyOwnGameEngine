// FEAT-205: the Port city's places' frames and its land have one source, its scene (portCity.scene.json: its zones,
// its lands.portCoast); the coast file (coast.json, `placesFrom`, `landFrom`), which src/files/coastFile.js reads at start,
// is made from it (scripts/scenes.mjs export writes it, check says where they differ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFramesOf, derivedText, placeFrameFiles } from '../scripts/scenes.mjs';
import { CITY, CITY2, HARBOUR, HIGHWAY, RAILWAY } from '../src/files/coastFile.js';
import { diskScene } from '../src/files/sceneKeys.js';

test("the coast file's places are the scene's zones' frames", async () => {
  const files = await placeFrameFiles();
  // (WP-LANDDATA: the railway's line, railLine.json, is made from the scene too: railFrom)
  assert.deepEqual(files.map((F) => F.file), ['scenes/portCity/coast.json', 'scenes/portCity/railLine.json']);
  for (const F of files) assert.equal(F.text.replace(/\r\n/g, '\n'), F.want.replace(/\r\n/g, '\n'), `${F.file}: node scripts/scenes.mjs export`);
  const want = placeFramesOf(diskScene('portCity'));
  assert.deepEqual(Object.keys(want), ['harbour', 'highway', 'city', 'railway', 'city2']);
  assert.deepEqual({ harbour: HARBOUR, highway: HIGHWAY, city: CITY, railway: RAILWAY, city2: CITY2 }, want);
  assert.equal(CITY.size[1], 29, 'the city as high as its zone');
});

test('a frame moved in the scene is written into the file, its land the scene’s, its own keys kept', () => {
  const text = '{\r\n "format": "fireSim.data",\r\n "placesFrom": "s.scene.json",\r\n "landFrom": "l",\r\n "places": {\r\n  "x": { "origin": [0, 0, 0], "size": [1, 1, 1], "h": 1 }\r\n },\r\n "b": [1, 2]\r\n}\r\n';
  const out = derivedText(text, { zones: { x: { origin: [5, 1, 2], world: { size: [10, 4, 8], h: 0.5 } }, y: { type: 'place' } }, lands: { l: { b: [3], c: { d: 1 } } } });
  assert.deepEqual(JSON.parse(out), { format: 'fireSim.data', placesFrom: 's.scene.json', landFrom: 'l', places: { x: { origin: [5, 1, 2], size: [10, 4, 8], h: 0.5 } }, b: [3], c: { d: 1 } });
  assert.ok(!/[^\r]\n/.test(out), 'its line endings kept');
  assert.throws(() => derivedText(text, { zones: {} }), /no land "l"/);
});

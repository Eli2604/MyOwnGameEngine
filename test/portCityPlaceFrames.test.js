// FEAT-205: the Port city's places' frames have one source, its scene's zones (portCity.scene.json); the coast file
// (coast.json, `placesFrom`), which models/portCoast.js reads at start, keeps them as the scene has them
// (scripts/scenes.mjs export writes them there, check says where they differ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFramesOf, withPlaceFrames, placeFrameFiles } from '../scripts/scenes.mjs';
import { CITY, CITY2, HARBOUR, HIGHWAY, RAILWAY } from '../src/models/portCoast.js';
import { diskScene } from '../src/editor/sceneKeys.js';

test("the coast file's places are the scene's zones' frames", async () => {
  const files = await placeFrameFiles();
  assert.deepEqual(files.map((F) => F.file), ['scenes/portCity/coast.json']);
  for (const F of files) assert.equal(F.text.replace(/\r\n/g, '\n'), F.want.replace(/\r\n/g, '\n'), `${F.file}: node scripts/scenes.mjs export`);
  const want = placeFramesOf(diskScene('portCity'));
  assert.deepEqual(Object.keys(want), ['harbour', 'highway', 'city', 'railway', 'city2']);
  assert.deepEqual({ harbour: HARBOUR, highway: HIGHWAY, city: CITY, railway: RAILWAY, city2: CITY2 }, want);
  assert.equal(CITY.size[1], 29, 'the city as high as its zone');
});

test('a frame moved in the scene is written into the file, the rest of it as it was', () => {
  const text = '{\r\n "a": 1,\r\n "places": {\r\n  "x": {\r\n   "origin": [0, 0, 0],\r\n   "size": [1, 1, 1],\r\n   "h": 1\r\n  }\r\n },\r\n "b": [1, 2]\r\n}\r\n';
  const out = withPlaceFrames(text, placeFramesOf({ zones: { x: { origin: [5, 1, 2], world: { size: [10, 4, 8], h: 0.5 } }, y: { type: 'place' } } }));
  assert.deepEqual(JSON.parse(out), { a: 1, places: { x: { origin: [5, 1, 2], size: [10, 4, 8], h: 0.5 } }, b: [1, 2] });
  assert.ok(!/[^\r]\n/.test(out), 'its line endings kept');
});

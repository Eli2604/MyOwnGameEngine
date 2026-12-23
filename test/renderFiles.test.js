// WP-L (code-to-files): what src/render made in code, geometry by geometry, is library files (scripts/makeRenderFiles.mjs,
// its recipes scripts/renderFiles/<source>.mjs), read by the renderers (render/fileShapes.js); the stored files are as
// the old code made them (the same pieces and triangles, the old source fetched from git).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderRecipes, checkRenderObject } from '../scripts/makeRenderFiles.mjs';
import { fileShapes, fileShapesReady, fileShapesSettled } from '../src/render/fileShapes.js';
import { CityProps, CITY_PROP_FILES } from '../src/render/cityProps.js';

test('each render file read as shapes: a geometry a piece, its normals the file’s', async () => {
  for (const src of await renderRecipes())
    for (const O of src.objects) {
      const S = fileShapes(O.id);
      assert.ok(S?.size, `${O.id}: read`);
      for (const [name, g] of S) {
        assert.ok(g.attributes.position.count > 0 && g.attributes.normal, `${O.id} ${name}`);
        assert.ok(g.userData.shared, 'shared, never disposed');
      }
    }
  assert.ok(fileShapesSettled());
});

test('the stored render files are as the old code made them (pieces, triangles)', async () => {
  const bad = [];
  for (const src of await renderRecipes()) for (const O of src.objects) bad.push(...(await checkRenderObject(src, O)));
  assert.deepEqual(bad, []);
});

test('the city’s street furniture and roof plant drawn from their files', () => {
  const P = new CityProps(new THREE.Group());
  assert.ok(P.filesReady());
  assert.ok(fileShapesReady(Object.values(CITY_PROP_FILES)));
  const lamp = fileShapes(CITY_PROP_FILES.lamp);
  assert.deepEqual([...lamp.keys()], ['Post', 'Lens']);
  lamp.get('Post').computeBoundingBox();
  const b = lamp.get('Post').boundingBox;
  assert.ok(b.max.y > 5.9 && b.max.y < 6.2 && b.min.x < -1.2, 'a 6 m post, its arm out over the road (−x)');
});

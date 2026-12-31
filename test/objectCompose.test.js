// FEAT-303 (the user, File › Open: "The anatomy doesn't show pictures, apartments all show the same image"): the
// picture page (tools/objectThumbs.html, src/editor/objectThumb.js drawObject) pictured an object's own model file
// alone. A city building's file is its ground slab: its facades, windows, doors and roof are pieces of
// buildings/city/parts laid by its layout (models/buildingFile.js assembled), so every apartment block was the same grey
// slab. Now it is pictured composed (its pieces laid in for the whole building), and an object made by its design with
// no model file (a water prop's layout with parameters) built from its layout's shapes. The pictures themselves are
// made by the bake (node scripts/objectThumbs.mjs, a headless browser): the objects to bake again are listed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { pictureCtx, composedParts, composedBounds, designedModel } from '../src/editor/objectThumb.js';

const LIB = new URL('../public/library/objects/', import.meta.url);
const I = JSON.parse(fs.readFileSync(new URL('index.json', LIB), 'utf8'));
const entries = new Map();
const entryOf = (id) => {
  if (!entries.has(id)) {
    try {
      entries.set(id, JSON.parse(fs.readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8')));
    } catch {
      entries.set(id, null);
    }
  }
  return entries.get(id);
};
const boxOf = (id) => {
  const S = entryOf(id)?.shape;
  return S?.min && S?.max ? { min: S.min, max: S.max } : null;
};
const hasModel = (E) => (E.files ?? []).some((f) => /\.(glb|gltf|obj|fbx|ply|stl)$/i.test(f.name));

test('a city building is pictured composed: its bounds its height, not its slab\'s; the blocks differ', () => {
  const ids = I.items.map((it) => it.id).filter((id) => id.startsWith('buildings/city/') && !id.startsWith('buildings/city/parts/'));
  assert.ok(ids.length > 20);
  const sizes = new Set();
  for (const id of ids) {
    const E = entryOf(id);
    const floors = E.generator?.params?.floors ?? E.plan?.floors;
    const floorH = E.generator?.params?.floorH ?? E.plan?.floorH;
    assert.ok(floors > 0 && floorH > 0, `${id}: its storeys`);
    const P = composedParts(E);
    assert.ok(P.length >= 5, `${id}: its pieces laid (${P.length})`);
    for (const p of P) assert.ok(boxOf(p.object), `${id}: its piece ${p.object} in the library`);
    const B = composedBounds(E, boxOf);
    const H = B.max[1] - B.min[1];
    const slab = E.shape.max[1] - E.shape.min[1];
    assert.ok(slab < 0.5, `${id}: its own file a slab (${slab.toFixed(2)} m)`);
    assert.ok(H > floors * floorH * 0.95 && H < floors * floorH + 4.5, `${id}: composed ${H.toFixed(2)} m high for ${floors} × ${floorH} m (a house's pitched roof up to 4.2 m over its top storey)`);
    sizes.add([0, 1, 2].map((a) => (B.max[a] - B.min[a]).toFixed(1)).join('×'));
  }
  assert.ok(sizes.size > ids.length * 0.5, `the blocks' pictures differ (${sizes.size} sizes among ${ids.length})`);
  // (its storeys as the world builds it: world/gen/city/cityFiles.js fileCtx)
  const ctx = pictureCtx(entryOf(ids[0]));
  assert.equal(ctx.roofed, true);
  assert.equal(ctx.f0, true);
});

test('a design-made object with no model file (a water prop) is built from its layout\'s shapes', () => {
  const ids = I.items.map((it) => it.id).filter((id) => entryOf(id)?.design?.from === 'layout with parameters');
  assert.ok(ids.length >= 8);
  let built = 0;
  for (const id of ids) {
    const E = entryOf(id);
    assert.equal(hasModel(E), false, `${id}: no model file`);
    const g = designedModel(E);
    if (!g) {
      // (one that lays library objects, not shapes (the drone camp, WP-AUDITPORT2): composed from them, WP-PARKS3)
      if (composedParts(E).length) built++;
      continue;
    }
    built++;
    const b = new THREE.Box3().setFromObject(g);
    const s = b.getSize(new THREE.Vector3());
    assert.ok(s.x > 0.1 && s.y > 0.05 && s.z > 0.1 && Math.max(s.x, s.y, s.z) < 60, `${id}: built ${s.toArray().map((v) => v.toFixed(2)).join(' × ')}`);
    const B = composedBounds(E, boxOf);
    assert.ok(B && B.max[1] >= b.max.y - 0.01 && B.min[1] <= b.min.y + 0.01 && B.max[1] - B.min[1] < s.y + 1, `${id}: its bounds round its shapes`);
  }
  assert.ok(built >= ids.length - 1, `${built} of ${ids.length} built`);
});

test('the objects to bake again (FEAT-303): every composed one and every design-made one built now', () => {
  const again = I.items
    .map((it) => it.id)
    .filter((id) => {
      const E = entryOf(id);
      return E && (composedParts(E).length > 0 || (!hasModel(E) && designedModel(E)));
    });
  assert.ok(again.length > 80, `${again.length}`);
  console.log(`(bake again, ${again.length}: node scripts/objectThumbs.mjs --only ${again.join(',')})`);
});

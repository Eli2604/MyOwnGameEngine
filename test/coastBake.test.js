import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { registerEntries, normalizeEntry } from '../src/objects/modelLibrary.js';
import { isBakedCoast, unbakeCoastZone, bakeCoastZone } from '../src/world/gen/port/coastBake.js';
import { isTakeover } from '../src/world/gen/terrain/groundTakeover.js';
import { MODELS } from '../src/models/index.js';
// (the voxel coast: the authoring tool's since round 460, FEAT-488; the engine's portLand lays the sea only)
import { withCoastLand } from '../tools/authoring/lands/portCoast.js';

/**
 * The Port city's harbour, highway and railway on terrains, not the coast's land (FEAT-269, WP-PORTCITY2:
 * src/world/gen/port/coastBake.js, run by tools/authoring/makePortFiles.mjs terrain): each place's ground a terrain
 * with the coast's columns as its height map; the coast object kept for the sea (and the highway's ramp); the world
 * built from the terrain the coast's voxel for voxel.
 */
const scene = diskScene('portCity');
const ids = new Set();
for (const k of ['harbour', 'highway', 'railway']) for (const o of scene.zones[k].objects) if (o.type === 'imported') ids.add(o.params.id.split('#')[0]);
registerEntries([...ids].map((id) => normalizeEntry(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')))));
const copy = (o) => JSON.parse(JSON.stringify(o));

test('the harbour, the highway and the railway stand on terrains; the coast object is the sea', () => {
  for (const k of ['harbour', 'highway', 'railway']) {
    const zd = scene.zones[k];
    assert.ok(isBakedCoast(zd), `${k}: baked`);
    const T = zd.objects.filter((o) => o.type === 'terrain');
    assert.equal(T.length, 1, k);
    assert.ok(isTakeover(T[0]), `${k}: its ground a height map`);
    assert.equal(T[0].params.width, zd.world.size[0]);
    assert.equal(T[0].params.depth, zd.world.size[2]);
    const land = zd.objects.filter((o) => o.type === 'portLand');
    assert.equal(land.length, 1);
    assert.equal(land[0].params.seaOnly, true, `${k}: its coast object the sea only`);
    // (nothing stands on 'auto': there is no ground under it as the place's objects are put)
    assert.ok(!zd.objects.some((o) => o.y === 'auto'), `${k}: what stood on the coast put at its height`);
  }
  assert.equal(bakeCoastZone(scene.zones.harbour, null), scene.zones.harbour, 'baked already: as it is');
});

test('the world from the terrain is the coast land\'s, voxel for voxel; the sea and the ramp as they were', async () => {
  for (const k of ['harbour', 'highway', 'railway']) {
    const A = createSimulation({ ...copy(scene), zone: k, noFire: true }).world;
    const sc = copy(scene);
    sc.zones[k] = unbakeCoastZone(sc.zones[k]);
    assert.ok(!isBakedCoast(sc.zones[k]));
    const B = await withCoastLand(MODELS, () => createSimulation({ ...sc, zone: k, noFire: true }).world);
    let differ = 0, solid = 0, tint = 0;
    for (let i = 0; i < A.mat.length; i++) {
      if (B.mat[i]) solid++;
      if (A.mat[i] !== B.mat[i]) differ++;
      else if (A.mat[i] && A.tint[i * 3] !== B.tint[i * 3]) tint++;
    }
    assert.ok(solid > 30000, `${k}: ${solid} solid`);
    assert.equal(differ, 0, `${k}: ${differ} voxels differ`);
    assert.equal(tint, 0, `${k}: their colours`);
    assert.equal(A.sea.level, B.sea.level, `${k}: the sea`);
    assert.equal(A.walkBodies?.length ?? 0, B.walkBodies?.length ?? 0, `${k}: the walk boxes (the highway's ramp)`);
  }
});

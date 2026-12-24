import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openScenario, cloneScene } from './scenes.js';
import { liftPlaces } from '../src/models/composite.js';
import { prepareScene, createSimulation, buildWorld, spawnFloor } from '../src/sim/createSimulation.js';
import { toSceneFile, readSceneFile, sceneOfFile } from '../src/editor/sceneFile.js';
import { walkStartFromHit, setWalkStart, walkStartOf, floorBelow, coveredAt, WALK } from '../src/editor/walkStart.js';

// FEAT-263 (WP-BRUSH): the walk-in start settable in every scene, on any floor, kept in its place and saved.

const INDEX = JSON.parse(readFileSync(new URL('../public/examples/scenes/index.json', import.meta.url), 'utf8')).projects;

/** A scene as the page has it running: its places lifted, the start place's world and objects the scene's (main.js useZone). */
function asPage(id) {
  const sc = liftPlaces(cloneScene(openScenario(id)));
  if (sc.zones) {
    const z = sc.startZone ?? Object.keys(sc.zones)[0];
    sc.zone = z;
    sc.world = sc.zones[z].world;
    sc.objects = sc.zones[z].objects;
  }
  return sc;
}

test('every example scene: a walk-in start set is kept in its place, taken by the simulation and saved in the file', async () => {
  const ids = INDEX.filter((e) => !e.page).map((e) => e.id);
  assert.ok(ids.length > 100, `${ids.length} scenes`);
  for (const id of ids) {
    const sc = asPage(id);
    const [sx, sy, sz] = sc.world.size;
    const start = { p: [+(sx * 0.37).toFixed(2), +(sy * 0.1).toFixed(2), +(sz * 0.61).toFixed(2)], yaw: 0.7 };
    setWalkStart(sc, start);
    assert.deepEqual(walkStartOf(sc), start, `${id}: kept`);
    if (sc.zones) assert.deepEqual(sc.zones[sc.zone].walkStart, start, `${id}: in its place ${sc.zone}`);
    // (as the page builds it: the zone it runs, from the whole scene)
    assert.deepEqual(prepareScene(sc).scene.walkStart, start, `${id}: the simulation takes it`);
    // saved and opened again
    const back = await sceneOfFile(readSceneFile(JSON.stringify(toSceneFile(sc, { id }))));
    const again = liftPlaces(back);
    if (again.zones) again.zone = sc.zone;
    assert.deepEqual(walkStartOf(again), start, `${id}: saved in the scene file`);
  }
});

test('the catacombs: a click on the rock over the galleries puts you on their floor, under the roof; the start is used', () => {
  const sc = asPage('catacombs');
  assert.equal(sc.zone, 'catacombs');
  const { world: w } = buildWorld(sc);
  const h = w.h;
  // a column over a gallery: floor, air, the rock ceiling; the camera over it (the place's own view)
  let over = null, rock = null;
  for (let z = 2; z < w.nz - 2 && !(over && rock); z++)
    for (let x = 2; x < w.nx - 2; x++) {
      const X = (x + 0.5) * h, Z = (z + 0.5) * h;
      // (the top of what stands in the column: the rock, up to the place's top)
      let top = -1;
      for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(x, y, z)]) { top = (y + 1) * h; break; }
      if (top < 3) continue;
      const f = floorBelow(w, X, Z, top - h);
      if (!over && f != null && f < 1 && coveredAt(w, X, f, Z)) over = { X, Z, top };
      if (!rock && f == null) rock = { X, Z, top };
    }
  assert.ok(over && rock, 'a gallery under its rock and solid rock between galleries');
  const cam = [12, 16, -5];
  const a = walkStartFromHit(w, { point: [over.X, over.top, over.Z], normal: [0, 1, 0], voxel: 0 }, cam, { enclosed: true });
  assert.equal(a.on, 'under the roof');
  assert.ok(a.p[1] < 1, `on the galleries' floor (${a.p[1]} m), not the rock's top (${over.top} m)`);
  assert.ok(coveredAt(w, a.p[0], a.p[1], a.p[2]), 'under the rock');
  // over solid rock: the nearest gallery's floor within reach
  const b = walkStartFromHit(w, { point: [rock.X, rock.top, rock.Z], normal: [0, 1, 0], voxel: 0 }, cam, { enclosed: true });
  assert.ok(!b.refused && b.p[1] < rock.top - 1 && coveredAt(w, b.p[0], b.p[1], b.p[2]) && Math.hypot(b.p[0] - rock.X, b.p[2] - rock.Z) <= WALK.reach + 1e-6, `near the click, on a floor (${b.p})`);
  // the start in the place, then the scene built again: you start there
  setWalkStart(sc, a);
  const sim = createSimulation(sc);
  assert.deepEqual(sim.spawn.p, a.p, 'the simulation starts you there');
  assert.ok(Math.abs(spawnFloor(sim.world, sim.spawn.p) - a.p[1]) < h + 1e-6, 'on that floor');
});

test('a wall and a ceiling clicked: the floor at its foot, the floor under it; outdoors a roof is where you stand', () => {
  const sc = asPage('catacombs');
  const { world: w } = buildWorld(sc);
  const h = w.h;
  // a gallery's wall: a solid voxel beside an air voxel at 1 m, over a floor
  let wall = null;
  for (let z = 2; z < w.nz - 2 && !wall; z++)
    for (let x = 2; x < w.nx - 3 && !wall; x++) {
      const y = Math.floor(1 / h);
      if (w.mat[w.idx(x, y, z)] && !w.mat[w.idx(x + 1, y, z)] && coveredAt(w, (x + 1.5) * h, 1, (z + 0.5) * h) && floorBelow(w, (x + 1.5) * h, (z + 0.5) * h, 1) != null) wall = { x, y, z };
    }
  assert.ok(wall, 'a wall in the galleries');
  const r = walkStartFromHit(w, { point: [(wall.x + 1) * h, (wall.y + 0.5) * h, (wall.z + 0.5) * h], normal: [1, 0, 0], voxel: 0 }, [0, 1, 0], { enclosed: true });
  assert.equal(r.on, 'at the wall');
  assert.ok(r.p[0] > (wall.x + 1) * h && r.p[1] <= (wall.y + 0.5) * h && coveredAt(w, r.p[0], r.p[1], r.p[2]), `a step out, on the floor under the rock (${r.p})`);
  const c = walkStartFromHit(w, { point: [r.p[0], 2.5, r.p[2]], normal: [0, -1, 0], voxel: 0 }, [0, 1, 0], { enclosed: true });
  assert.equal(c.on, 'under the ceiling');
  assert.ok(c.p[1] < 2.5 && coveredAt(w, c.p[0], c.p[1], c.p[2]));
  // a deck drawn only (no voxel), facing up: where it was clicked
  const d = walkStartFromHit(w, { point: [5, 3, 5], normal: [0, 1, 0], voxel: -1 }, [0, 10, 0]);
  assert.deepEqual(d.p, [5, 3, 5]);
  // the forest of the Fantasy world, in the open: the ground clicked
  const fo = cloneScene(openScenario('fantasy'));
  liftPlaces(fo);
  fo.zone = 'forest';
  fo.world = fo.zones.forest.world;
  fo.objects = fo.zones.forest.objects;
  const { world: g } = buildWorld(fo);
  const X = 2.1, Z = 2.1;
  const top = floorBelow(g, X, Z, g.size[1]);
  const e = walkStartFromHit(g, { point: [X, top, Z], normal: [0, 1, 0], voxel: 0 }, [X, 20, Z + 5]);
  assert.equal(e.on, 'floor');
  assert.ok(Math.abs(e.p[1] - top) < 0.011, 'on the ground clicked');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScenario, cloneScene } from './scenes.js';
import { liftPlaces } from '../src/models/composite.js';
import { buildWorld, createSimulation } from '../src/sim/createSimulation.js';
import { SURFACE_TOOLS, OBJECT_TOOLS, SURFACE_OWNER, SURFACE_RULES, rayVoxels, coveredCol, floorRow, surfaceRefusal, strokeRefusal, swarmRegion, bouldersAlong, eraseSurfaceStrokes, surfaceStroke } from '../src/world/gen/terrain/surfacePaint.js';
import { coveredFloorHeight, enclosedPlace } from '../src/editor/surfaceBrush.js';
import { walkHost } from '../src/sim/walkStart.js';
import { TOOLS, TOOL_GROUPS } from '../src/editor/terrainMode.js';

// FEAT-264 (WP-BRUSH): every brush paints on whatever surface the cursor is on (an open terrain, the catacombs,
// an interior), or says why it does not; ivy and boulders are object brushes.

/** A scene as the page runs it (its place's world and objects the scene's). */
function placeOf(id, zone = null) {
  const sc = liftPlaces(cloneScene(openScenario(id)));
  if (sc.zones) {
    sc.zone = zone ?? sc.startZone;
    sc.world = sc.zones[sc.zone].world;
    sc.objects = sc.zones[sc.zone].objects;
  }
  return sc;
}

/** What a world is: its voxels, its snow, its swarms and ivy (a change in any shows). */
function print(w) {
  let a = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i]) a = (a * 31 + w.mat[i] * 7 + w.tint[i * 3] + Math.round(w.temp[i])) % 2147483647;
  let snow = 0;
  for (const v of w.snowDepth0 ?? []) snow += v;
  return { a, solids: w.solidCount, snow: +snow.toFixed(3), swarms: (w.swarms ?? []).filter((s) => s.owner === SURFACE_OWNER).length, ivy: w.ivy?.vines?.length ?? 0 };
}

/** A floor seen from above under the cut-away (covered in an enclosed place) and a wall beside it: the points a stroke goes over. */
function spots(w, enclosed) {
  const h = w.h;
  const maxY = enclosed ? coveredFloorHeight(w) + SURFACE_RULES.cutaway.aboveFloor : Infinity;
  const [sx, , sz] = w.size;
  let floor = null, wall = null;
  for (let fz = 0.1; fz < 0.9 && !(floor && wall); fz += 0.02)
    for (let fx = 0.1; fx < 0.9 && !(floor && wall); fx += 0.02) {
      const x = sx * fx, z = sz * fz;
      const hit = rayVoxels(w, [x, w.size[1] + 5, z], [0, -1, 0], { maxY });
      if (!hit || hit.normal[1] !== 1) continue;
      const [cx, cy, cz] = w.coords(hit.voxel);
      if (cy < 1 && !enclosed) continue;
      if (enclosed && (!coveredCol(w, cx, cy, cz) || Math.abs(hit.point[1] - (maxY - SURFACE_RULES.cutaway.aboveFloor)) > h * 0.5)) continue;
      // (room over it: a floor to stand and paint on)
      let room = 0;
      for (let q = cy + 1; q < w.ny && !w.mat[w.idx(cx, q, cz)]; q++) room++;
      if (room * h < Math.min(1.2, (maxY - (cy + 1) * h) * 0.9)) continue;
      floor ??= { p: hit.point, n: hit.normal };
      // a wall within 6 m of it, a little over the floor
      for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        const y = hit.point[1] + Math.min(0.5, room * h * 0.4);
        const wh = rayVoxels(w, [hit.point[0], y, hit.point[2]], d, { maxY, maxT: 6 });
        if (wh && Math.abs(wh.normal[1]) < 0.5) {
          wall ??= { p: wh.point, n: wh.normal };
          break;
        }
      }
    }
  return { floor, wall, maxY };
}

const PLACES = [
  ['an open terrain (the river bank)', 'riverBank', null],
  ['the catacombs (underground)', 'catacombs', null],
  ['an interior (the smithy)', 'fantasy', 'smithy'],
];

for (const [what, id, zone] of PLACES) {
  test(`every brush on ${what}: a stroke changes the scene, or says why it does not`, () => {
    const sc = placeOf(id, zone);
    const enclosed = enclosedPlace(sc.zones?.[sc.zone] ?? sc);
    assert.equal(enclosed, id !== 'riverBank', 'enclosed: underground and indoors');
    const base = buildWorld(sc).world;
    const p0 = print(base);
    const { floor, wall } = spots(base, enclosed);
    assert.ok(floor, 'a floor to paint on');
    assert.ok(wall, 'a wall beside it');
    const h = base.h;
    const r = Math.max(4 * h, 0.4);
    // a short stroke along the floor
    const line = [0, 1, 2].map((k) => [floor.p[0] + k * r * 0.4, floor.p[1], floor.p[2], ...floor.n]);
    const wallLine = [0, 1].map((k) => [wall.p[0], wall.p[1] + k * h * 2, wall.p[2], ...wall.n]);
    const host = walkHost(sc);
    const tried = [];
    for (const tool of SURFACE_TOOLS) {
      const covered = enclosed;
      const why = surfaceRefusal(tool, { covered });
      if (['vegetation', 'reef', 'dune', 'avalanche'].includes(tool)) {
        assert.ok(why && why.length > 20, `${tool}: says why (${why})`);
        tried.push(`${tool}: says why`);
        continue;
      }
      assert.equal(why, null, `${tool} paints here`);
      if (tool === 'erase') continue; // (below)
      const pts = OBJECT_TOOLS.has(tool) ? wallLine : line;
      const o = { radius: r, strength: tool === 'smooth' || tool === 'flatten' ? 1 : 0.6, falloff: 0.3, seed: 5 };
      if (tool === 'paint') o.surface = 'water';
      if (tool === 'lava') Object.assign(o, { width: r * 2, depth: 0.4 });
      if (tool === 'flatten') o.target = floor.p[1] + 4 * h;
      if (tool === 'swarm') Object.assign(o, { kind: 'insects', density: 4, near: 40, mix: { moth: 1, midge: 1 } });
      if (tool === 'ivy') Object.assign(o, { kind: 'ivy', density: 0.8 });
      const s = surfaceStroke(tool, pts, o);
      if (tool === 'swarm') {
        const R = swarmRegion(base, s);
        assert.ok(R.region, 'insects: a region');
        s.region = R.region;
        // fish over a dry floor: said
        const F = swarmRegion(base, { ...s, kind: 'fish' });
        // (dry here: said; over water (the smithy's slack tub): fish)
        assert.ok(F.refused === 'dry' || F.region, 'fish: over water only');
        assert.ok(surfaceRefusal('swarm', { kind: 'fish', water: false }).includes('water'));
      }
      if (tool === 'lower' && strokeRefusal(base, s)) {
        // (the floor is the world's bottom layer: said)
        assert.ok(strokeRefusal(base, s).includes('bottom'));
        tried.push(`${tool}: says why (the bottom)`);
        continue;
      }
      if (tool === 'boulders') {
        const recs = bouldersAlong(base, s);
        assert.ok(recs.length >= 1, 'boulders against the wall');
        for (const b of recs) assert.equal(b.type, 'boulder');
        const sc2 = { ...sc, objects: [...sc.objects, ...recs] };
        const p1 = print(buildWorld(sc2).world);
        assert.notDeepEqual(p1, p0, 'boulders: the scene changed');
        tried.push(`${tool}: ${recs.length}`);
        continue;
      }
      const strokes = tool === 'smooth' ? [surfaceStroke('raise', line.slice(0, 1), { radius: r, strength: 0.6, falloff: 0.1, seed: 2 }), s] : [s];
      const was = host.surfacePaint;
      host.surfacePaint = strokes;
      const w1 = buildWorld(sc).world;
      const p1 = print(w1);
      if (tool === 'smooth') {
        host.surfacePaint = strokes.slice(0, 1);
        const p2 = print(buildWorld(sc).world);
        assert.notDeepEqual(p1, p2, 'smooth: the raised floor smoothed');
      } else assert.notDeepEqual(p1, p0, `${tool}: the scene changed`);
      if (tool === 'snow') assert.ok(p1.snow > 0 && w1.snowPainted, 'snow lying');
      if (tool === 'swarm') assert.ok(p1.swarms >= 1, 'a swarm there');
      if (tool === 'ivy') assert.ok(p1.ivy >= 1, 'ivy grown');
      host.surfacePaint = was;
      tried.push(tool);
    }
    // erase: a snow stroke there, erased: gone
    const snow = surfaceStroke('snow', line, { radius: r, strength: 0.3, falloff: 0.3 });
    assert.equal(eraseSurfaceStrokes([snow], line.slice(0, 1), r).length, 0, 'erased');
    assert.ok(tried.length >= 14, tried.join(', '));
  });
}

test('the catacombs: snow painted on the galleries’ floor lies there, under the rock, in the running simulation', () => {
  const sc = placeOf('catacombs');
  const base = buildWorld(sc).world;
  const { floor } = spots(base, true);
  const host = walkHost(sc);
  host.surfacePaint = [surfaceStroke('snow', [[...floor.p, ...floor.n]], { radius: 1, strength: 0.3, falloff: 0.2 })];
  const sim = createSimulation(sc);
  const S = sim.world.snow;
  assert.ok(S, 'a snow field underground (painted)');
  const j = S.cell(floor.p[0], floor.p[2]);
  assert.ok(S.depth[j] > 0.05, `snow there (${S.depth[j]} m)`);
  assert.ok(Math.abs(S.base[j] - floor.p[1]) < 0.3, `on the floor (${S.base[j]} m), not the rock over it`);
  // the lava stream there: molten rock in the floor
  host.surfacePaint = [surfaceStroke('lava', [[...floor.p, ...floor.n], [floor.p[0] + 1, floor.p[1], floor.p[2], ...floor.n]], { radius: 0.6, width: 1.2, depth: 0.4 })];
  const w = buildWorld(sc).world;
  const [cx, , cz] = w.coords(w.voxelAt(floor.p[0], floor.p[1] - 0.1, floor.p[2]));
  const row = floorRow(w, cx, cz, floor.p[1], 1);
  assert.ok(w.temp[w.idx(cx, row, cz)] > 1000, 'molten lava where the floor was');
});

test('ivy and boulders are not Terrain brushes (FEAT-309: coatings painted in 📦 Objects, test/coatings.test.js); the walk-in start is a tool of the Terrain mode', () => {
  assert.ok(!TOOL_GROUPS.some(([g]) => g === 'objects'), 'no "On objects" group in the Terrain panel');
  assert.ok(!TOOL_GROUPS.some(([, , keys]) => keys.includes('ivy') || keys.includes('boulders')), 'ivy and boulders are not terrain brushes');
  // (what was painted before, a place's ivy strokes and boulder objects, still builds: the strokes below)
  assert.ok(OBJECT_TOOLS.has('ivy') && OBJECT_TOOLS.has('boulders'));
  assert.ok(TOOLS.some(([k]) => k === 'walkstart'));
});

test('the object brushes over a house (its menu in Edit world): ivy grows up its walls, boulders lie at its foot and on it', async () => {
  const { aroundBox, ivyOverSurface } = await import('../src/world/gen/terrain/surfacePaint.js');
  const sc = { world: { size: [16, 10, 16], h: 0.1 }, objects: [{ type: 'house', x: 8, z: 8 }] };
  const w = buildWorld(sc).world;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < w.N; i++)
    if (w.mat[i] && w.owner[i] === 0) {
      const c = w.center(...w.coords(i));
      for (let k = 0; k < 3; k++) (min[k] = Math.min(min[k], c[k] - w.h / 2)), (max[k] = Math.max(max[k], c[k] + w.h / 2));
    }
  assert.ok(max[1] - min[1] > 2, 'a house');
  const pts = aroundBox(min, max, 1.5);
  assert.ok(pts.length >= 8 && pts.every((p) => Math.abs(p[3]) + Math.abs(p[5]) === 1), 'points round its foot, facing out');
  const vines = ivyOverSurface(w, surfaceStroke('ivy', pts, { radius: 2.5, density: 0.8, seed: 3 }));
  assert.ok(vines.length >= 5, `${vines.length} vines`);
  const pad = 0.3;
  const onIt = vines.flatMap((v) => v.pts).filter(([x, y, z]) => x > min[0] - pad && x < max[0] + pad && z > min[2] - pad && z < max[2] + pad && y > min[1] + 1);
  assert.ok(onIt.length > 20, `up its walls: ${onIt.length} points over 1 m`);
  // every point of a vine on the surface: a solid voxel beside it, behind its normal
  for (const v of vines)
    for (const [x, y, z, nx, ny, nz] of v.pts) {
      let touch = false;
      for (let d = 0; d < 27 && !touch; d++) {
        const i = w.voxelAt(x + ((d % 3) - 1) * w.h, y + ((Math.floor(d / 3) % 3) - 1) * w.h, z + (Math.floor(d / 9) - 1) * w.h);
        touch = i >= 0 && !!w.mat[i];
      }
      assert.ok(touch && Math.hypot(nx, ny, nz) > 0.99, 'on the surface, facing out');
    }
  const recs = bouldersAlong(w, surfaceStroke('boulders', pts, { radius: 2, strength: 0.5, seed: 4 }));
  assert.ok(recs.length >= 5, `${recs.length} boulders`);
  const outside = recs.filter((b) => b.x < min[0] || b.x > max[0] || b.z < min[2] || b.z > max[2]);
  assert.ok(outside.length >= recs.length * 0.5, 'most at its foot, outside its walls');
  for (const b of recs) assert.ok(b.params.size >= SURFACE_RULES.boulders.size[0] && b.params.size <= SURFACE_RULES.boulders.size[1] && SURFACE_RULES.boulders.rocks.includes(b.params.rock), 'library boulders, sized by the rule');
  // built with them: the house's foot has rock beside it
  const w2 = buildWorld({ ...sc, objects: [...sc.objects, ...recs] }).world;
  assert.ok(w2.solidCount > w.solidCount, 'the boulders are in the scene');
});

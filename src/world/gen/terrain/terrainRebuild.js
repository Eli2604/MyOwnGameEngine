import { MODELS, resolveParams } from '../../../models/index.js';
import { terrainField, terrainSwarmRegions } from './terrain.js';
import { heatBand } from './terrainCharacter.js';
import { placeObject } from '../../../models/voxelizer.js';
import { decodeLayer } from './terrainLayer.js';
import { terrainSwarmLayouts, swarmsToWorld } from './swarmPaint.js';
import { pathRivers, pathRiversToWorld } from './waterPaths.js';
import { liftTrees, setTreesDown } from '../../../models/treeFoot.js';

/**
 * A terrain built again only where it changed (the Terrain mode's brush strokes, roads and undo on
 * a taken-over ground: editor/terrainMode.js). The whole scene's rebuild (C.restart: every
 * generator, the simulation, every renderer) took 50–85 s on the city and the great forest; a
 * stroke changes a few metres of ground.
 *
 *  1. The terrain's field before and after (world/gen/terrain/terrain.js terrainField: cheap, a few ms) and
 *     the cells whose column changed: its quantised top, surface, generator's make, depth, water,
 *     moisture or tall grass. A column's prims (terrainPrims) read its own cell and its four
 *     neighbours' tops, so the box is the changed cells and one cell round them.
 *  2. In the world, in those columns: the terrain's own voxels cleared (its owner's), and its
 *     prims laid again in those columns only (voxelizer.js placeObject with `clip`). What else
 *     stands there was never the terrain's, and stays; the cells it fills are the empty ones, as
 *     in the full build, so the box comes out voxel for voxel as a whole rebuild lays it.
 *  2b. The scene's own trees put down with y 'auto' whose trunk stands in those columns: taken up
 *     before and put down after on the ground as it is now (models/treeFoot.js: lowered, they hung in
 *     the air; raised, they were buried; nothing left under one: it is taken away), FEAT-217.
 *  3. The world's lists and derived fields brought up to date; the renderers re-mesh by their
 *     chunks' hashes (render/worldSurface.js), so only the chunks the box touches are meshed again.
 *
 * Not done here (the next full rebuild does them): the ground cover's tufts and mushrooms over a
 * raised or lowered spot keep their height; the snow field's depth from snowfields; vegetation a
 * stroke paints (it adds objects: the editor rebuilds the scene for those). The geothermal sources
 * (PLAN3 CW: hot ground, vents, hot springs) are the terrain's whole set again (voxelizer.js keeps
 * one set per owner), the snow that never melts is added to.
 */

const q = (v, h) => Math.round(v / h);

/**
 * The cells of the terrain's field whose columns differ between two of its parameter sets (at
 * voxel size h): { i0, k0, i1, k1 } (inclusive, with the one-cell margin), or null (none), or
 * 'all' (the field's size or frame changed: nothing to do in part).
 */
export function changedBox(pOld, pNew, h) {
  const A = terrainField(pOld, h);
  const B = terrainField(pNew, h);
  if (A.nx !== B.nx || A.nz !== B.nz || !!A.spec !== !!B.spec) return 'all';
  const { nx, nz } = A;
  let i0 = nx, k0 = nz, i1 = -1, k1 = -1;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + nx * k;
      const same =
        q(A.ground[c], h) === q(B.ground[c], h) &&
        A.surf[c] === B.surf[c] &&
        Math.round(A.moist[c] * 100) === Math.round(B.moist[c] * 100) &&
        q(A.tall[c], h) === q(B.tall[c], h) &&
        (A.fluid[c] === B.fluid[c] || q(A.fluid[c], h) === q(B.fluid[c], h)) &&
        A.snow[c] === B.snow[c] &&
        heatBand(A.heat[c]) === heatBand(B.heat[c]) &&
        A.keep[c] === B.keep[c] &&
        (!A.spec || (A.spec[c] === B.spec[c] && A.depth[c] === B.depth[c]));
      if (same) continue;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (k < k0) k0 = k;
      if (k > k1) k1 = k;
    }
  if (i1 < 0) return null;
  return { i0: Math.max(0, i0 - 1), k0: Math.max(0, k0 - 1), i1: Math.min(nx - 1, i1 + 1), k1: Math.min(nz - 1, k1 + 1), nx, nz, hx: A.hx, hz: A.hz };
}

/**
 * The terrain object `rec` (as the world placed it: an unturned terrain, its owner `oi`) laid again
 * in the world's voxel columns [x0, x1] × [z0, z1] (inclusive): its voxels there cleared, its prims
 * laid there (nOwn: the scene's own objects' count: a voxel of a later one there gives -1, nothing
 * done). → how many voxels changed.
 */
export function relayColumns(world, rec, oi, [x0, z0, x1, z1], nOwn = Infinity) {
  const { nx, ny, nz, mat, owner } = world;
  x0 = Math.max(0, x0);
  z0 = Math.max(0, z0);
  x1 = Math.min(nx - 1, x1);
  z1 = Math.min(nz - 1, z1);
  // (what is laid after the terrain in a full build, the vegetation its areas and brushes plant
  // (owners from nOwn on), stands on it: there the scene is built again whole)
  if (nOwn < Infinity)
    for (let z = z0; z <= z1; z++)
      for (let y = 1; y < ny; y++)
        for (let x = x0, i = x0 + nx * (y + ny * z); x <= x1; x++, i++) if (mat[i] && owner[i] >= nOwn) return -1;
  // (what was there, to count what changed)
  const before = new Map();
  for (let z = z0; z <= z1; z++)
    for (let y = 1; y < ny; y++)
      for (let x = x0, i = x0 + nx * (y + ny * z); x <= x1; x++, i++)
        if (mat[i] && owner[i] === oi) {
          before.set(i, mat[i]);
          world.clearVoxel(i);
        }
  placeObject(world, rec, oi, { clip: [x0, z0, x1, z1] });
  let changed = 0;
  for (let z = z0; z <= z1; z++)
    for (let y = 1; y < ny; y++)
      for (let x = x0, i = x0 + nx * (y + ny * z); x <= x1; x++, i++) {
        const was = before.get(i) ?? 0;
        const now = mat[i] && owner[i] === oi ? mat[i] : 0;
        if (was !== now) changed++;
      }
  return changed;
}

/**
 * The terrain `rec` (owner oi) rebuilt in the world where its parameters changed from `oldParams`
 * to its own (rec.params). → { ok, box (world voxel columns [x0, z0, x1, z1]), changed, ms } or
 * { ok: false, why } (turned, or its size changed: rebuild the scene).
 */
export function regroundTerrain(world, rec, oi, oldParams, { nOwn = Infinity } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  if (rec?.type !== 'terrain') return { ok: false, why: 'not a terrain' };
  if ((rec.rotation ?? 0) % 360 || rec.tiltX || rec.tiltZ) return { ok: false, why: 'turned' };
  const h = world.h;
  const pOld = resolveParams(MODELS.terrain, oldParams);
  const pNew = resolveParams(MODELS.terrain, rec.params);
  const B = changedBox(pOld, pNew, h);
  if (B === 'all') return { ok: false, why: 'its size or kind changed' };
  // (its water paths' running water again, FEAT-235 W1: sim/river.js; the field as the new layer lays it)
  const relayRivers = () => {
    const o = world.origins?.[oi];
    const D = decodeLayer(pNew.layer);
    if (!o || !(D?.rivers?.length || world.rivers?.some((r) => r.owner === oi))) return;
    pathRiversToWorld(world, D?.rivers?.length ? pathRivers(D, terrainField(pNew, h), pNew.base ?? 1) : [], o, oi);
  };
  if (!B) {
    // (no ground changed: a Swarm stroke, PLAN3 HM d; its regions laid out again, the world's for this terrain replaced)
    const o = world.origins?.[oi];
    // (with its reefs' small fish: world/gen/terrain/terrain.js terrainSwarmRegions, FEAT-207)
    if (o && (decodeLayer(pNew.layer)?.swarms?.length || world.swarms?.some((q) => q.owner === oi))) {
      const F = terrainField(pNew, h);
      swarmsToWorld(world, terrainSwarmLayouts(terrainSwarmRegions(pNew, F), F, pNew), (x, y, z) => [o[0] + x, o[1] + y, o[2] + z], oi);
    }
    relayRivers();
    return { ok: true, box: null, changed: 0, ms: now() };
  }
  // (the field's cell i is the world's column floor(x / h) + i − hx: the voxelizer snaps the origin to a column's centre)
  const cx = Math.floor((rec.x ?? world.size[0] / 2) / h) - B.hx;
  const cz = Math.floor((rec.z ?? world.size[2] / 2) / h) - B.hz;
  const box = [cx + B.i0, cz + B.k0, cx + B.i1, cz + B.k1];
  // (the trees on it taken up first, put down on the ground laid again: FEAT-217)
  const recOf = (k) => world.objectTree?.[k]?.rec;
  const lifted = liftTrees(world, box, (t) => t.owner !== oi && t.owner < nOwn && recOf(t.owner)?.y === 'auto');
  const changed = relayColumns(world, rec, oi, box, nOwn);
  if (changed < 0) {
    setTreesDown(world, lifted, { stay: true });
    world.rebuildLists();
    return { ok: false, why: 'vegetation planted there' };
  }
  const trees = setTreesDown(world, lifted);
  world.rebuildLists();
  // (the columns' tops and the air's view of the solids now, not at the simulation's next step: the
  // editor's world is not running, and the picking and the snow read them)
  if (world.derivedDirty) world.updateDerived();
  relayRivers();
  return { ok: true, box, changed, trees, ms: now() };
}

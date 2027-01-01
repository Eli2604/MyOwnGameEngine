import { spotsOf } from '../files/furniturePieces.js';
import { groundPropsToWorld } from '../sim/groundProps.js';
import { scatter, hasVegetation, patchInside, VEG_KEYS } from './vegetation.js';
import { areaInside, resolveArea, areaRadius, terrainField, terrainAt } from '../world/gen/terrain/terrain.js';
import { layerVegetation } from '../world/gen/terrain/terrainLayer.js';
import { boulderField } from '../world/gen/terrain/terrainCharacter.js';
import { MAT, materialId } from '../sim/materials.js';
import { wallSpanTurned } from '../sim/failure.js';
import { World, hash3, F_ANCHOR } from '../sim/world.js';
import { MODELS, resolveParams } from './index.js';
import { feastToWorld } from '../sim/feast.js';
import { gymToWorld } from '../sim/climbGym.js';
import { waterSurfaceAt } from '../sim/stirrers.js';
import { resolveTree, rotationMatrix, flattenObjects } from './composite.js';
import { landOwners, stripGround, isTakeover } from '../world/gen/terrain/groundTakeover.js';
import { placeSmithy } from '../sim/smithy.js';
import { placeGroundCover } from '../sim/groundCover.js';
import { spotToWorld, voyageToWorld } from '../world/transport/sea/spots.js';
import { addBuiltNets } from '../sim/hangingCloth.js';
import { addBuiltSofts } from '../sim/softBodies.js';
import { glassPatch } from '../sim/tyres.js';
import { companionCreature } from '../sim/companions.js';
import { sceneObjectRig } from '../rig/rigFiles.js';
import { swarmsToWorld } from '../world/gen/terrain/swarmPaint.js';
import { applySurfacePaint } from '../world/gen/terrain/surfacePaint.js';
import { withCoatings } from '../objects/coatings.js';
import { linkPlaces } from '../ai/placeAreas.js';
import { expandSetups, linkCamps } from '../world/gen/terrain/homeSetups.js';
import { followPaths } from '../world/gen/terrain/pathStructures.js';
import { footGround } from './treeFoot.js';
import { transitOf } from '../world/transport/routes/transitRoutes.js';
import { ferryVoyages } from '../world/transport/routes/ferryVoyages.js';
import { placeHolds } from '../sim/handHolds.js';

/**
 * Primitive shapes, defined in a model's local frame (metres, y up, origin at
 * the centre of the model's footprint on the ground):
 *
 *  { shape: 'box', min: [x,y,z], max: [x,y,z] }
 *  { shape: 'cylinder', a: [x,y,z], b: [x,y,z], r }      flat-ended, any axis
 *  { shape: 'capsule', a, b, r }                          rounded ends
 *  { shape: 'sphere', c, r }
 *  { shape: 'ellipsoid', c, r: [rx,ry,rz] }
 *  { shape: 'cone', base: [x,y,z], r, height }            vertical
 *  { shape: 'gable', x0, x1, y0, half, rise, shell?, along? }  roof prism along x (or z)
 *  { shape: 'prism', poly: [[x,z],...], y0, y1, hole? } polygon extruded upwards
 *  { shape: 'columns', x0, z0, cell, nx, nz, lo, hi }   a height field: a column per cell (terrain)
 *  { shape: 'custom', bounds: [min, max], test(x, y, z) }  any shape: inside where test says (a hull's planking)
 *
 * Common options:
 *  material   material name
 *  mode       'set' (default) | 'fill' (only empty cells) | 'carve' (make empty)
 *             | 'replace' (only occupied cells) | 'finish' (only the occupied cells' finish
 *             set: what their surface is drawn as, their material and state untouched; a
 *             room's plaster over the inner face of its brick: render/worldSurface.js; with a
 *             material, only that material's cells: not the glass in a wall's windows)
 *  fill       0..1 probability per voxel (foliage, grass)
 *  moisture   override default moisture
 *  temp       initial temperature
 *  color      [r,g,b] 0..1 paint/tint
 *  variation  colour noise amount
 *  anchored   never falls
 *  hidden     simulated, but drawn by a mesh of its own (wall torches)
 *  densityAt  (x, y, z) → its density there, in its own frame (a part from a file's mesh: models/meshVoxels.js)
 *  studAt     (x, y, z) → the share of the voxel there that is a stud's wood (a stud wall's skin: world.stud)
 *  studVoxel  true: its voxels are a stud's own in a wall's gap (world.studVoxel: never a sheet, WP-STUDS2)
 *  wallSpanAt (x, y, z) → a stud wall's two skins in the voxel there: its whole thickness (sim/failure.js wallSpanCode, in
 *             its own frame, turned into the world's: world.wallSpan; 0 none; WP-STUDS4)
 */

const EPS = 1e-6;

export function insideFn(p, h) {
  const minT = h * 0.72; // thin parts still produce at least one voxel line, even between voxel centres
  switch (p.shape) {
    case 'box': {
      const mn = p.min.slice();
      const mx = p.max.slice();
      for (let k = 0; k < 3; k++) {
        if (mx[k] - mn[k] < h) {
          const c = (mx[k] + mn[k]) / 2;
          mn[k] = c - h / 2;
          mx[k] = c + h / 2;
        }
      }
      return {
        bounds: [mn, mx],
        test: (x, y, z) =>
          x >= mn[0] - EPS && x <= mx[0] + EPS && y >= mn[1] - EPS && y <= mx[1] + EPS && z >= mn[2] - EPS && z <= mx[2] + EPS,
      };
    }
    case 'cylinder':
    case 'capsule': {
      const [ax, ay, az] = p.a;
      const [bx, by, bz] = p.b;
      const r = Math.max(p.r, minT);
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len2 = dx * dx + dy * dy + dz * dz || EPS;
      const capsule = p.shape === 'capsule';
      return {
        bounds: [
          [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r],
          [Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r],
        ],
        test: (x, y, z) => {
          let t = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / len2;
          if (!capsule && (t < -EPS || t > 1 + EPS)) return false;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = ax + dx * t - x;
          const qy = ay + dy * t - y;
          const qz = az + dz * t - z;
          return qx * qx + qy * qy + qz * qz <= r * r + EPS;
        },
      };
    }
    case 'sphere': {
      const [cx, cy, cz] = p.c;
      const r = Math.max(p.r, minT);
      return {
        bounds: [
          [cx - r, cy - r, cz - r],
          [cx + r, cy + r, cz + r],
        ],
        test: (x, y, z) => (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 <= r * r + EPS,
      };
    }
    case 'ellipsoid': {
      const [cx, cy, cz] = p.c;
      const [rx, ry, rz] = p.r.map((v) => Math.max(v, minT));
      return {
        bounds: [
          [cx - rx, cy - ry, cz - rz],
          [cx + rx, cy + ry, cz + rz],
        ],
        test: (x, y, z) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1 + EPS,
      };
    }
    case 'cone': {
      const [bx, by, bz] = p.base;
      const { r, height } = p;
      return {
        bounds: [
          [bx - r, by, bz - r],
          [bx + r, by + height, bz + r],
        ],
        test: (x, y, z) => {
          if (y < by - EPS || y > by + height + EPS) return false;
          const rr = Math.max(r * (1 - (y - by) / height), minT * 0.5);
          return (x - bx) ** 2 + (z - bz) ** 2 <= rr * rr + EPS;
        },
      };
    }
    case 'gable': {
      const { x0, x1, y0, half, rise } = p;
      const shell = p.shell ?? 0;
      const slope = half / rise; // horizontal per vertical
      const halfAt = (y) => half - (y - y0) * slope;
      const alongZ = p.along === 'z'; // ridge along z (x0, x1 are then z bounds)
      const test = (x, y, z) => {
        if (x < x0 - EPS || x > x1 + EPS || y < y0 - EPS) return false;
        const hw = halfAt(y);
        const az = Math.abs(z);
        if (az > hw + EPS) return false;
        return !(shell > 0 && az < hw - shell && y > y0 + shell * 0.25);
      };
      return alongZ
        ? { bounds: [[-half, y0, x0], [half, y0 + rise, x1]], test: (x, y, z) => test(z, y, x) }
        : { bounds: [[x0, y0, -half], [x1, y0 + rise, half]], test };
    }
    case 'prism': {
      // a polygon in the x-z plane (poly: [[x, z], ...]) extruded from y0 to y1, minus an
      // optional inner polygon (hole)
      const inPoly = (poly, x, z) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, zi] = poly[i];
          const [xj, zj] = poly[j];
          if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
        }
        return c;
      };
      const xs = p.poly.map((q) => q[0]);
      const zs = p.poly.map((q) => q[1]);
      return {
        bounds: [
          [Math.min(...xs), p.y0, Math.min(...zs)],
          [Math.max(...xs), p.y1, Math.max(...zs)],
        ],
        test: (x, y, z) => y >= p.y0 - EPS && y <= p.y1 + EPS && inPoly(p.poly, x, z) && !(p.hole && inPoly(p.hole, x, z)),
      };
    }
    case 'columns': {
      // a height field (a terrain, world/gen/terrain/terrain.js): nx × nz square cells of `cell` metres from
      // (x0, z0), each a column from lo[c] up to hi[c] (c = i + nx k; lo >= hi: none there)
      const { x0, z0, cell, nx, nz, lo, hi } = p;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let c = 0; c < nx * nz; c++)
        if (hi[c] > lo[c]) {
          if (lo[c] < y0) y0 = lo[c];
          if (hi[c] > y1) y1 = hi[c];
        }
      if (y1 < y0) y0 = y1 = 0;
      return {
        bounds: [
          [x0, y0, z0],
          [x0 + nx * cell, y1, z0 + nz * cell],
        ],
        test: (x, y, z) => {
          const i = Math.floor((x - x0) / cell);
          const k = Math.floor((z - z0) / cell);
          if (i < 0 || k < 0 || i >= nx || k >= nz) return false;
          const c = i + nx * k;
          return y > lo[c] - EPS && y < hi[c] + EPS && hi[c] > lo[c];
        },
      };
    }
    case 'custom':
      return { bounds: p.bounds, test: p.test };
    default:
      throw new Error(`Unknown shape '${p.shape}'`);
  }
}

/**
 * Build the voxel world for a scene description:
 *  { world: { size: [x,y,z], h, ground }, weather, objects: [{ type, params, x, z, rotation, children? }] }
 * Objects in objects (children, models/composite.js) are placed in their parent's frame, each an
 * object of its own (numbered depth first: world.origins, the voxels' owner); places in them are
 * worlds of their own (zones), not built here. world.objectTree: the numbered objects (their
 * records in this world and their poses). A portal to '..' leads to scene.within (the place this
 * one is in).
 * Returns { world, ignitions: [{ p, radius, materials }], heaters }.
 */
/**
 * The vegetation of a scene's terrains (their areas' fields) and patches as objects of their own
 * (models/vegetation.js), after its own objects (their indices, the editor's, stay as they are).
 */
export function expandVegetation(objects = [], h = 0.25) {
  const extra = [];
  const place = (o) => {
    const r = ((o.rotation ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return (x, z) => ({ x: +((o.x ?? 0) + c * x + s * z).toFixed(2), z: +((o.z ?? 0) - s * x + c * z).toFixed(2) });
  };
  for (const o of objects ?? []) {
    if (!o) continue;
    if (o.type === 'terrain') {
      // (its brush layer's painted vegetation: there it replaces the areas', world/gen/terrain/terrainLayer.js)
      const L = layerVegetation(o.params);
      for (const a0 of o.params?.areas ?? []) {
        const a = resolveArea(a0);
        if (a.enabled === false || !hasVegetation(a)) continue;
        const R = areaRadius(a);
        extra.push(...scatter(a, (x, z) => areaInside(a, x, z) >= 0 && !L?.painted(x, z), [a.x - R, a.z - R, a.x + R, a.z + R], place(o)));
      }
      if (L) extra.push(...L.objects(place(o)));
      // the boulder fields among its areas (world/gen/terrain/terrainCharacter.js)
      for (const a0 of o.params?.areas ?? []) {
        const a = resolveArea(a0);
        if (a.enabled === false || a.character !== 'boulders' || !(a.boulders > 0)) continue;
        const R = areaRadius(a);
        extra.push(...boulderField(a, (x, z) => areaInside(a, x, z) >= 0, [a.x - R, a.z - R, a.x + R, a.z + R], place(o)));
      }
    }
    if (o.type === 'vegetation') {
      const p = o.params ?? {};
      const v = Object.fromEntries(VEG_KEYS.map((k) => [k, p[k]]).filter(([, x]) => x !== undefined));
      if (!hasVegetation({ trees: 'mix: temperate', treeDensity: 2, ...v })) continue;
      extra.push(...scatter({ trees: 'mix: temperate', ...v }, patchInside({ shape: p.shape ?? 'ellipse', width: p.width ?? 20, depth: p.depth ?? 20 }), [-(p.width ?? 20) / 2, -(p.depth ?? 20) / 2, (p.width ?? 20) / 2, (p.depth ?? 20) / 2], place(o)));
    }
  }
  void h;
  // (each its own seed by its place among them, seedAt, not by its index after the scene's objects: by that
  // index, an object placed or removed re-rolled every tree and shrub of the forests, their shapes and
  // colours, and the whole world surface was meshed again for a group placed: PLAN3 GB)
  extra.forEach((o, k) => (o.seedAt = k));
  return extra.length ? [...objects, ...extra] : objects;
}

/**
 * The world's top is the limit of what of a tree is simulated: its crown past it is drawn there all the same
 * (overTop, FEAT-295: the leaves above it are not voxels, they do not burn on their own), its wood there anchored
 * (anchorCutTrees).
 * TREE_ROOM: how far the world is raised for its trees (FEAT-217): to the tallest tree's top and
 * `pad` m over it, but to at most `maxTop` m and `maxAdd` voxels more than the scene asked for (each
 * voxel, air too, is ~95 bytes of the world's fields: 2.5 M ~240 MB). What is still past it:
 * world.treeRoom.cut. `world.fitTrees: false` in a scene: its size as it is.
 */
export const TREE_ROOM = { pad: 1, maxTop: 64, maxAdd: 2.5e6 };

/**
 * The world's size for a scene's objects (expandVegetation's: its trees too): its own, raised so that
 * its trees stand whole (TREE_ROOM). A tree's foot: its numeric y over the ground layer, or ('auto') the
 * terrains' surface under it (world/gen/terrain/terrain.js terrainAt: the highest of them there). → { size, need,
 * cut } (need: the top the tallest tree asks, m; cut: whether a tree still reaches past the top).
 */
export function treeRoom(ws, objects = []) {
  const h = ws.h, size = ws.size.slice();
  // (the trees in composite objects too, FEAT-217: each its record in the world, models/composite.js resolveTree;
  // under a parent put down with y 'auto', on the ground under that parent)
  const all = resolveTree(objects, { h, size });
  const trees = [];
  for (const e of all) {
    if (e.node?.type !== 'tree') continue;
    let root = e;
    while (root.parent >= 0) root = all[root.parent];
    trees.push({ t: e.rec, root: root === e ? null : root.rec });
  }
  if (!trees.length) return { size, need: 0, cut: false };
  // (the terrains' surfaces: for the trees put on them, y 'auto')
  const grounds = [];
  for (const o of objects) {
    if (o?.type !== 'terrain') continue;
    // (a ground taken over from a scene built in code, world/gen/terrain/groundTakeover.js: counted as the generator's ground
    // it stands for is, not at all, so that the world it builds is the generator's voxel for voxel)
    if (o.params?.heightmap) continue;
    const p = resolveParams(MODELS.terrain, o.params);
    const F = terrainField(p, h);
    const oy = h + (typeof o.y === 'number' ? o.y : 0);
    const turned = (o.rotation ?? 0) % 360 || o.tiltX || o.tiltZ;
    let top = -Infinity;
    if (turned) for (let c = 0; c < F.ground.length; c++) top = Math.max(top, F.ground[c]);
    const ox = (Math.floor((o.x ?? size[0] / 2) / h) + 0.5) * h, oz = (Math.floor((o.z ?? size[2] / 2) / h) + 0.5) * h;
    grounds.push((x, z) => {
      const lx = x - ox, lz = z - oz;
      if (Math.abs(lx) > p.width / 2 + h || Math.abs(lz) > p.depth / 2 + h) return -Infinity;
      return oy + (turned ? top : terrainAt(p, h, lx, lz, F).y);
    });
  }
  let need = 0;
  const groundAt = (x, z) => {
    let y = h;
    for (const g of grounds) y = Math.max(y, g(x, z));
    return y;
  };
  for (const { t, root } of trees) {
    const x = t.x ?? size[0] / 2, z = t.z ?? size[2] / 2;
    let foot = h + (typeof t.y === 'number' ? t.y : 0);
    if (t.y === 'auto') foot = Math.max(foot, groundAt(x, z));
    else if (root?.y === 'auto') foot += groundAt(root.x ?? size[0] / 2, root.z ?? size[2] / 2) - h;
    need = Math.max(need, foot + (t.params?.height ?? MODELS.tree.params.height.value));
  }
  const want = Math.ceil((need + TREE_ROOM.pad) / h) * h;
  if (ws.fitTrees !== false && want > size[1]) {
    const cols = Math.ceil(size[0] / h) * Math.ceil(size[2] / h);
    const byAdd = size[1] + Math.floor(TREE_ROOM.maxAdd / cols) * h;
    size[1] = Math.max(size[1], Math.min(want, TREE_ROOM.maxTop, byAdd));
  }
  return { size, need, cut: need > size[1] };
}

export function buildScene(scene) {
  const ws = scene.world;
  // (the structures on water paths placed and fitted by their paths as they are now: FEAT-235 W2, world/gen/terrain/pathStructures.js)
  followPaths(scene.objects ?? [], ws.h);
  const grown = expandVegetation(scene.objects, ws.h);
  // (the groups' homes set up round their rally points, FEAT-251: library objects fitted to the ground, world/gen/terrain/homeSetups.js)
  const setups = expandSetups(grown, ws.h, { size: ws.size });
  const objects = setups.records.length ? [...grown, ...setups.records] : grown;
  // (raised for its trees, FEAT-217: a crown that reached past the world's top was cut flat there)
  const room = treeRoom(ws, objects);
  const world = new World({ size: room.size, h: ws.h, ambient: scene.weather?.ambient ?? 15 });
  world.treeRoom = { asked: ws.size[1], top: world.size[1], need: +room.need.toFixed(2), cut: room.need > world.size[1] };
  const { nx, nz } = world;
  // a ground layer (soil, concrete...), or none for a ship floating at sea
  if (ws.ground !== 'none') {
    const ground = materialId(ws.ground ?? 'soil');
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) world.setVoxel(world.idx(x, 0, z), ground, { anchored: true, variation: 0.12 });
  }

  const ignitions = [];
  let spawn = null;
  // a terrain that took over the ground of a scene built in code (world/gen/terrain/groundTakeover.js): laid
  // after the scene's own objects (they stand where they stood), the generator's ground stripped
  // first; before the vegetation its areas and brushes planted (that stands on it)
  const deferred = [];
  const nOwn = flattenObjects(scene.objects ?? []).length;
  const flush = () => {
    if (!deferred.length) return;
    const land = landOwners(world);
    for (const [oi, obj] of deferred.splice(0)) {
      stripGround(world, land);
      const res = placeObject(world, obj, oi, { scene });
      if (obj.ignite && res.ignite) ignitions.push(res.ignite);
    }
  };
  const tree = resolveTree(objects, {
    h: ws.h,
    size: ws.size,
    placed: (oi, obj) => {
      if (isTakeover(obj)) {
        deferred.push([oi, obj]);
        return ws.h + (typeof obj.y === 'number' ? obj.y : 0);
      }
      // (and before a thing put down after such a terrain with y 'auto': it stands on the terrain, not on the
      // generator's ground stripped under it; the Port City's baked coasts, FEAT-269)
      if (oi >= nOwn || (deferred.length && obj.y === 'auto' && oi > deferred[0][0])) flush();
      const res = placeObject(world, obj, oi, { scene });
      if (obj.ignite && res.ignite) ignitions.push(res.ignite);
      spawn ??= res.spawn;
      return world.origins[oi][1];
    },
  });
  flush();
  anchorCutTrees(world);
  placeGroundCover(world); // mushrooms, grass, wildflowers by their ecology; the webs in the trees (sim/groundCover.js)
  // the brushes painted on the place's surfaces where there is no terrain's open ground (a floor underground or
  // indoors, a deck, a roof, a wall; FEAT-264, world/gen/terrain/surfacePaint.js): laid on the world as built
  if (scene.surfacePaint?.length) applySurfacePaint(world, scene.surfacePaint);
  world.objectTree = tree.map(({ path, depth, parent, end, rec, pose }) => ({ path, depth, parent, end, rec, pose }));
  // the places in the world its patrols and groups name (a terrain's areas: ai/placeAreas.js, FEAT-232)
  linkPlaces(world);
  // the camps set up there: their fire, seats, beds and sentry posts for the group's routine (sim/homeCamp.js)
  if (setups.reports.length) {
    world.setupReports = setups.reports;
    linkCamps(world, setups.spots, (x, z) => surfaceY(world, x, z));
  }
  // the scene's lines on its drawn routes: the service that runs them (FEAT-238, world/transport/routes/transitRoutes.js; world/transport/routes/service.js)
  world.transit = transitOf(scene, world);
  // (its ferry lines sailed by the voyages' boats on the water, WP-TR2: world/transport/routes/ferryVoyages.js; not in a
  // world of places, whose voyages are its file's: scene.voyages; nor in a place of a world of places with lines, the
  // region's (FEAT-272): its lines cross from place to place, the service runs its ferries itself)
  if (world.transit && !scene.voyages?.length && !scene.zones && !scene.transitRoutes) {
    const F = ferryVoyages(world.transit);
    if (F.specs.length) {
      world.transit.voyageLines = F.lines;
      (world.voyageSpecs ??= []).push(...F.specs);
    }
  }
  if (scene.within) for (const pt of world.portals) if (pt.to === '..') pt.to = scene.within;
  world.rebuildLists();
  return { world, ignitions, spawn };
}

/** The top of what is solid (not water) in the column under (x, z), m. */
function surfaceY(world, x, z) {
  const h = world.h;
  const cx = Math.min(world.nx - 1, Math.max(0, Math.floor(x / h)));
  const cz = Math.min(world.nz - 1, Math.max(0, Math.floor(z / h)));
  for (let y = world.ny - 1; y >= 0; y--) {
    const m = world.mat[world.idx(cx, y, cz)];
    if (m && m !== MAT.water) return (y + 1) * h;
  }
  return h;
}

/**
 * A tree whose crown reaches over the world's side or top is cut there: the part of it outside
 * still holds what is inside (the world is a window of a larger land). Its voxels on the world's
 * bounds are anchored, so a crown piece whose branch runs outside does not come loose and fall
 * at the start.
 */
function anchorCutTrees(world) {
  if (!world.trees?.length) return;
  const owners = new Set(world.trees.map((t) => t.owner));
  const { nx, ny, nz, mat, owner, flags } = world;
  const at = (x, y, z) => {
    const i = x + nx * (y + ny * z);
    if (mat[i] && owners.has(owner[i])) flags[i] |= F_ANCHOR;
  };
  for (let z = 0; z < nz; z++)
    for (let y = 1; y < ny; y++) {
      at(0, y, z);
      at(nx - 1, y, z);
    }
  for (let x = 0; x < nx; x++)
    for (let y = 1; y < ny; y++) {
      at(x, y, 0);
      at(x, y, nz - 1);
    }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) at(x, ny - 1, z);
}

/**
 * A tree's crown past the world's top (FEAT-295): not cut flat there (the pasture's planes and birches, up
 * to 21 m in a world of 12 raised only to 16.25 by TREE_ROOM's budget, all stopped at one height). The
 * voxels its leaf primitive p would fill above the top, as placeObject's would below (its test, its fill
 * share by the same hash), kept as [x, y, z, ...] voxel columns and layers (y ≥ ny) on the tree's record,
 * world.trees[].over; render/trees.js draws a leaf card set at each, coloured and burnt as the leaves of
 * the crown's top layer under it. They are not simulated (the sim's world ends at its top).
 */
const OVER_LEAF = new Set(['leaves', 'needles']);
function overTop(world, over, p, { x0, x1, z0, z1, yTop, ox, oy, oz, R, test, salt }) {
  const { nx, ny, nz, h } = world;
  if (yTop < ny) return;
  const fill = p.fill ?? 1;
  over.mat ||= materialId(p.material);
  over.color ??= p.color ?? null;
  for (let z = z0; z <= z1; z++)
    for (let y = ny; y <= yTop; y++)
      for (let x = x0; x <= x1; x++) {
        const wx = (x + 0.5) * h - ox, wy = (y + 0.5) * h - oy, wz = (z + 0.5) * h - oz;
        if (!test(R[0] * wx + R[3] * wy + R[6] * wz, R[1] * wx + R[4] * wy + R[7] * wz, R[2] * wx + R[5] * wy + R[8] * wz)) continue;
        // (the same share as inside the world: its index as world.idx would give it)
        if (fill < 1 && hash3((x + nx * (y + ny * z)) * 13 + salt) > fill) continue;
        const key = (y - ny) * nx * nz + z * nx + x;
        if (over.seen.has(key)) continue;
        over.seen.add(key);
        over.at.push(x, y, z);
      }
}

// (the rotation of a scene object: models/composite.js, which places objects in objects)
export { rotationMatrix };

/**
 * A model's build alone, its params resolved as placeObject resolves them, nothing voxelised: { prims, floats, portals }
 * (world/transport/sea/voyages.js warmVoyages takes a boat's float spec from it ahead of putting it on the water; WP-ISLEFRAMES).
 */
export function buildModel(type, params, h, { resolveOnly = false } = {}) {
  const model = MODELS[type];
  if (!model) throw new Error(`Unknown model type '${type}'`);
  const P = resolveParams(model, params);
  return { P, built: resolveOnly ? null : model.build(P, { h, rng: () => 0.5, obj: { type, params }, y: 0 }) };
}

/** Voxelise one scene object into the world. */
export function placeObject(world, obj, ownerIndex = -1, opts = {}) {
  // (opts.clip: [x0, z0, x1, z1], voxel columns (inclusive): its prims laid only there; a terrain
  // laid again where a brush changed it, world/gen/terrain/terrainRebuild.js)
  const clip = opts.clip ?? null;
  const model = MODELS[obj.type];
  if (!model) throw new Error(`Unknown model type '${obj.type}'`);
  const params = resolveParams(model, obj.params);
  const h = world.h;
  // (generated vegetation: by its place among it, expandVegetation's seedAt, so that it stays as it was when an object is added)
  const seedIx = obj.seedAt != null ? 50000 + obj.seedAt : ownerIndex;
  let seed = (params.seed ?? 1) * 7919 + seedIx * 104729 + 17;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // (the rig it plays: the scene object's `rig`, else its model's: its tuning and layout, rig/rigFiles.js, PLAN3 HH)
  const rig = obj.rig != null || model.rig != null ? sceneObjectRig(obj, model) : null;
  // (its numeric y given too: a model read from files takes the one made for where it puts its frame between two
  // voxels' middles, models/primFile.js yPhase)
  // (the scene's copy's own coatings, painted on it in Edit world: ivy, boulders only where brushed, FEAT-326: objects/coatings.js)
  const built = withCoatings(model.build(params, { h, rng, rig, obj, y: typeof obj.y === 'number' ? obj.y : 0, scene: opts.scene ?? null }), obj.coatings);
  // Snap the origin to a voxel centre so thin, axis aligned parts (wicks,
  // bars) map onto exactly one voxel line.
  const ox = (Math.floor((obj.x ?? world.size[0] / 2) / h) + 0.5) * h;
  const oz = (Math.floor((obj.z ?? world.size[2] / 2) / h) + 0.5) * h;
  // y: metres above the ground layer, or 'auto' to stand on whatever surface is there (terrain)
  let oy = h + (typeof obj.y === 'number' ? obj.y : 0);
  if (obj.y === 'auto') {
    const cx = Math.min(world.nx - 1, Math.max(0, Math.floor(ox / h)));
    const cz = Math.min(world.nz - 1, Math.max(0, Math.floor(oz / h)));
    // (not on a tree's crown or trunk: a tree put under another's canopy stood on its leaves, and
    // the great forest's crowns were stacked up to the world's top, where they hung loose and fell)
    const nt = world.trees?.length ?? 0;
    if (nt && world.treeOwnerSet?.n !== nt) world.treeOwnerSet = { n: nt, set: new Set(world.trees.map((t) => t.owner)) };
    const trees = nt ? world.treeOwnerSet.set : null;
    // the ground's top in column (x, z), m (null: none)
    const col = (x, z) => {
      let lowestTree = -1; // (a tree's voxels put where the ground was: it stands on what was under them)
      // (down to the ground layer, y 0, too: a tree under another's crown on a scene's flat ground (no terrain
      // over it) found only the crown and stood on its underside, metres up in the air: FEAT-217, the wildlife copse)
      for (let y = world.ny - 1; y >= 0; y--) {
        const i = world.idx(x, y, z);
        const m = world.mat[i];
        if (!m || m === MAT.water) continue;
        if (trees && trees.has(world.owner[i])) {
          lowestTree = y;
          continue;
        }
        return (y + 1) * h;
      }
      return lowestTree > 0 ? lowestTree * h : null;
    };
    // (a tree: on the lowest ground its trunk covers, so that on a slope its downhill side does not stand a voxel
    // or two up in the air: models/treeFoot.js footGround, FEAT-217)
    const r = obj.type === 'tree' ? (params.trunkRadius ?? 0) : 0;
    const g = footGround(col, cx, cz, r, h, world.nx, world.nz);
    if (g != null) oy = g;
  }
  const rot = ((obj.rotation ?? 0) * Math.PI) / 180;
  // turned about the vertical (rotation), optionally tilted (tiltX, tiltZ: degrees, applied in
  // the model's own frame first, as three.js Euler order 'YXZ': R = Ry * Rx * Rz)
  const R = rotationMatrix(obj.rotation, obj.tiltX, obj.tiltZ);
  const toWorld = (lx, ly, lz) => [ox + R[0] * lx + R[1] * ly + R[2] * lz, oy + R[3] * lx + R[4] * ly + R[5] * lz, oz + R[6] * lx + R[7] * ly + R[8] * lz];
  const dirToWorld = (d) => (d ? [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2], R[6] * d[0] + R[7] * d[1] + R[8] * d[2]] : undefined);
  // where the model's origin went (the editor's gizmo sits there)
  if (ownerIndex >= 0) (world.origins ??= [])[ownerIndex] = [ox, oy, oz];

  const hullCandidates = [];
  // pick-up items (wall extinguisher, hose reel), sprinklers and the sea level of a ship
  for (const pk of built.pickups ?? []) world.pickups.push({ ...pk, p: toWorld(...pk.p), owner: ownerIndex, voxels: [], taken: false });
  // their senses and lights (ai/perception.js, ai/flashlight.js), only what the scene set
  const senseFields = (en) => Object.fromEntries(['sightRange', 'fov', 'hearing', 'nightSight', 'weaponLight', 'flashlight'].filter((k) => en[k] !== undefined).map((k) => [k, en[k]]));
  // their loadout, role, rank and temper (ai/loadout.js, ai/experience.js), looks, body (sim/body.js) and clips adjusted their way, only what the scene set
  // (the weapon in his hands too, `loadout`: a guard's was copied only for a squad's man, so an unarmed
  // guard, an actor, a climber, a shotgun's guard were drawn with a rifle and fired one: the spell hall)
  const personFields = (en) => Object.fromEntries(['loadout', 'kit', 'archetype', 'skills', 'squadSkills', 'climber', 'actor', 'throwPair', 'fightPair', 'wallRunner', 'bodyKg', 'catapultCrew', ...(en.catapultCrew ? ['side'] : []), 'guardCtl', 'squadRole', 'rank', 'skill', 'fitness', 'morale', 'discipline', 'aggression', 'looks', 'body', 'animAdjust', 'props', 'name', 'group', 'trackSpec', 'tracking', ...(en.rides != null ? ['rides', 'seat', 'side', 'archer'] : []), ...(en.drill && en.rides == null ? ['side'] : []), ...(en.actor && en.side && en.rides == null && !en.drill && !en.catapultCrew ? ['side'] : [])].filter((k) => en[k] !== undefined).map((k) => [k, k === 'kit' || k === 'trackSpec' || k === 'tracking' ? { ...en[k] } : en[k]]));
  for (const en of built.enemies ?? []) {
    const p = toWorld(...en.p);
    // the patrol area in world coordinates (its corners, so a rotated object rotates it)
    // (a drawn patrol, ai/patrol.js: its order, stops, sweep and leash as they are, its zone too)
    const area = en.area ? { ...en.area, corners: en.area.corners.map((c) => toWorld(...c)), ...(en.area.zone ? { zone: en.area.zone.map((c) => toWorld(...c)) } : {}) } : null;
    // a fire team on a drawn patrol (library/models/squad.json): guards of their own squad until contact (ai/enemies.js), no fires lit
    world.enemies.push({ p, home: p.slice(), objIndex: ownerIndex, health: 100, state: 'patrol', yaw: 0, area, leg: (en.routeStart ?? 0) % 4, ...(en.guard ? { guard: true, lureCooldown: Infinity } : {}), ...(en.key ? { key: en.key } : {}), ...(en.recoil != null ? { recoil: en.recoil } : {}), ...(en.fireMode ? { fireMode: en.fireMode } : {}), ...(en.squad ? { squad: en.squad, unit: en.unit, ...(en.side ? { side: en.side } : {}), loadout: en.loadout, threat: en.threat ? toWorld(...en.threat) : null, skill: en.skill, armour: en.armour, ...(en.retreat ? { retreat: { ...en.retreat, rally: en.retreat.rally ? toWorld(...en.retreat.rally) : null } } : {}), ...(en.ropes != null ? { ropes: en.ropes } : {}), ...(en.teamRope === false ? { teamRope: false } : {}), ...(en.flares ? { flares: en.flares } : {}), ...(en.illumFlares ? { illumFlares: en.illumFlares } : {}), ...(en.breakers ? { breakers: en.breakers } : {}), ...(en.windowEntry ? { windowEntry: en.windowEntry } : {}), ...(en.ambush ? { ambush: { ...en.ambush, zone: toWorld(...en.ambush.zone) } } : {}) } : {}), ...(!en.squad && en.soldier ? { unit: en.unit, skill: en.skill, armour: en.armour, soldier: true, lureCooldown: Infinity } : {}), ...(en.forceScale != null && en.forceScale !== 1 ? { forceScale: en.forceScale } : {}), ...senseFields(en), ...personFields(en), ...(en.clothWalk ? { clothWalk: { ...en.clothWalk, route: en.clothWalk.route.map(([x, z, wait]) => [toWorld(x, 0, z)[0], toWorld(x, 0, z)[2], wait ?? 0]) }, yaw: (en.yaw ?? 0) + rot } : {}), ...(en.drill ? { drill: { ...en.drill, at: toWorld(...en.drill.at), heading: en.drill.heading + rot, ...(en.drill.target ? { target: toWorld(...en.drill.target) } : {}) } } : {}) });
    // his companion at heel (the Rig's Agent › Companion: ai/agents.js companionSpec): a dog or an animal at his side, spawned with him (sim/companions.js)
    if (en.companion) {
      const C = companionCreature(en.companion, world.enemies[world.enemies.length - 1], ownerIndex);
      if (C) (world[C.list] ??= []).push(C.c);
    }
  }
  for (const dr of built.dragons ?? []) world.dragons.push({ ...dr, p: toWorld(...dr.p), yaw: (dr.yaw ?? 0) + rot, owner: ownerIndex });
  // hand holds (a railing's top, a table's edge, a ladder: sim/handHolds.js, AAA-23 WP-REACH): w.handHolds in the world
  if (built.handHolds?.length) placeHolds(world, built.handHolds, toWorld, dirToWorld, ownerIndex);
  // wire on walls' tops (sim/wire.js): segments in the world
  for (const wr of built.wires ?? []) (world.wires ??= []).push({ ...wr, a: toWorld(...wr.a), b: toWorld(...wr.b) });
  // working dogs (library/models/dog.json, sim/dogs.js)
  for (const dg of built.dogs ?? []) (world.dogs ??= []).push({ ...dg, p: toWorld(...dg.p), home: toWorld(...dg.p), yaw: (dg.yaw ?? 0) + rot, owner: ownerIndex });
  // animals: cats, squirrels, rabbits (library/models/animal.json, sim/animals.js); home: the object's centre
  for (const an of built.animals ?? []) (world.animals ??= []).push({ ...an, p: toWorld(...an.p), home: toWorld(...(an.home ?? an.p)), yaw: (an.yaw ?? 0) + rot, owner: ownerIndex });
  // carts, balls and crates that move over the ground and leave their traces (library/models/groundProp.json, sim/groundProps.js;
  // FEAT-258): a cart's horse into the animals with its round
  if (built.groundProps?.length) groundPropsToWorld(world, built.groundProps, toWorld, rot, ownerIndex);
  // sea life (library/models/seaLife.json): its area in the world, laid out on the bed when the world is ready (sim/seaLife.js)
  // (a terrain laid again where a brush changed it: its earlier areas replaced, not doubled; FEAT-207)
  if (clip && ownerIndex >= 0 && world.seaSpawns?.length) world.seaSpawns = world.seaSpawns.filter((s) => s.owner !== ownerIndex);
  for (const sl of built.seaLife ?? []) {
    const cs = [toWorld(sl.box[0], 0, sl.box[1]), toWorld(sl.box[2], 0, sl.box[1]), toWorld(sl.box[0], 0, sl.box[3]), toWorld(sl.box[2], 0, sl.box[3])];
    (world.seaSpawns ??= []).push({ ...sl, box: [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[2])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[2]))], owner: ownerIndex });
  }
  // insects and small fish schools painted on a terrain (world/gen/terrain/swarmPaint.js, PLAN3 HM d): their homes in the world, spawned near the eye (render/swarms.js)
  if (built.swarms?.length || world.swarms?.some((s) => s.owner === ownerIndex)) swarmsToWorld(world, built.swarms ?? [], toWorld, ownerIndex, (d) => dirToWorld(d));
  for (const fl of built.flights ?? []) world.flights.push({ ...fl, p: toWorld(...fl.p), target: toWorld(...fl.target), home: toWorld(...fl.home), owner: ownerIndex });
  for (const he of built.helis ?? []) world.helis.push({ ...he, p: toWorld(...he.p), lz: toWorld(...he.lz), yaw: (he.yaw ?? 0) + rot, owner: ownerIndex }); // ai/helicopter.js
  for (const ph of built.phoenixes ?? []) world.phoenixes.push({ ...ph, owner: ownerIndex, p: toWorld(...ph.p), yaw: (ph.yaw ?? 0) + rot, exit: toWorld(...ph.exit), flight: ph.flight.map((q) => toWorld(...q)) });
  for (const pt of built.portals ?? []) world.portals.push({ ...pt, p: toWorld(...pt.p), arrive: pt.arrive ? { p: toWorld(...pt.arrive.p), yaw: (pt.arrive.yaw ?? 0) + rot } : undefined });
  for (const lp of built.lookouts ?? []) world.lookouts.push(toWorld(...lp));
  // walk bodies (sim/walkBodies.js: a railway car's floor, walls and seats, a station's stairs): boxes in their own frame, placed and turned with the object
  for (const wb of built.walkBodies ?? []) (world.walkBodies ??= []).push({ ...wb, origin: toWorld(...(wb.origin ?? [0, 0, 0])), yaw: rot + (wb.yaw ?? 0), owner: ownerIndex });
  // gates that are run (sim/gates.js: a barrier a driver radios to have raised): their points in the world
  for (const g of built.gates ?? []) (world.gates ??= []).push({ ...g, p: toWorld(...g.p), pivot: toWorld(...g.pivot), tip: toWorld(...g.tip), control: g.control && toWorld(...g.control), booth: g.booth && toWorld(...g.booth), dir: dirToWorld(g.dir), owner: ownerIndex });
  // ropes and cables (library/models/rope.json; ai/rope.js): their ends in the world, a rappel rope's way out from the wall turned with the object
  (built.ropes ?? []).forEach((r, k) => {
    const out = r.out && dirToWorld([r.out[0], 0, r.out[1]]);
    (world.ropes ??= []).push({ ...r, id: r.id ?? `rope-${ownerIndex}-${k}`, top: toWorld(...r.top), bottom: toWorld(...r.bottom), ...(out ? { out: [out[0], out[2]] } : {}), ...(r.anchor ? { anchor: { ...r.anchor, p: toWorld(...r.anchor.p) } } : {}), owner: ownerIndex });
  });
  // lines and hanging cloth (sim/hangingCloth.js: the one line simulation's nets in world.lines): a washing line and its wash
  if (built.lines?.length || built.cloths?.length) addBuiltNets(world, built, toWorld, dirToWorld, ownerIndex);
  // soft bodies (sim/softBodies.js; PLAN3 FF): balloons on their strings, a ball, jelly, a water bed, sandbags
  if (built.softs?.length) addBuiltSofts(world, built, toWorld, ownerIndex);
  // a fairground's run (sim/fairground.js): its darts' throwers, its shooting gallery, its ball
  if (built.fairground) world.fairground = { ...built.fairground, owner: ownerIndex, toWorld: built.fairground.points ? Object.fromEntries(Object.entries(built.fairground.points).map(([k, p]) => [k, toWorld(...p)])) : {} };
  // what catches cloth (sim/lines.js snags: a nail in a post, a branch): its point in the world
  for (const s of built.snags ?? []) (world.snags ??= []).push({ ...s, p: toWorld(...s.p), owner: ownerIndex });
  for (const s of built.inertSystems ?? []) world.inertSystems.push({ ...s, p: toWorld(...s.p), fired: false });
  // a window (library/models/window.json): its params and its place (origin at its sill's middle, across it, out of it: sim/windows.js)
  // a weather zone (library/models/weatherZone.json): its settings and its place (sim/weatherZones.js)
  if (built.weatherZone) (world.weatherZones ??= []).push({ params: built.weatherZone, owner: ownerIndex, c: toWorld(0, 0, 0), across: dirToWorld([1, 0, 0]) });
  // a flood light, an alarm, a gravity zone (library/models/floodLight.json, alarm.json, gravityZone.json: sim/alarms.js, sim/gravity.js)
  // a catapult (library/models/catapult.json): its parts' places in the world, the way it throws (sim/catapult.js)
  if (built.catapult) {
    const C = built.catapult;
    (world.catapults ??= []).push({ ...C, pivot: toWorld(...C.pivot), pile: toWorld(...C.pile), brazier: toWorld(...C.brazier), windlass: toWorld(...C.windlass), fwd: dirToWorld([0, 0, 1]), across: dirToWorld([1, 0, 0]), owner: ownerIndex });
  }
  // flowers (library/models/flowerBed.json): each on the ground under it (drawn: render/flowers.js)
  if (built.flowers) {
    const F = (world.flowers ??= []);
    // (the ground: not a tree's crown or branches, not a blade of tall grass over the turf)
    const trees = new Set(world.trees.map((t) => t.owner));
    const G = MAT.grass;
    for (const [x, z, ci, s] of built.flowers.points) {
      const q = toWorld(x, 0, z);
      const cx = Math.floor(q[0] / world.h), cz = Math.floor(q[2] / world.h);
      if (cx < 0 || cz < 0 || cx >= world.nx || cz >= world.nz) continue;
      let y = 0;
      for (let k = world.ny - 1; k >= 0; k--) {
        const i = cx + world.nx * (k + world.ny * cz);
        const m = world.mat[i];
        if (!m || trees.has(world.owner[i]) || (m === G && k > 0 && world.mat[i - world.nx] === G)) continue;
        {
          y = (k + 1) * world.h;
          break;
        }
      }
      F.push({ p: [q[0], y, q[2]], c: built.flowers.colors[ci] ?? built.flowers.colors[0], s });
    }
  }
  // ground cover and forest webs (library/models/groundCover.json): kept, in the world's frame, till the whole
  // scene is built (sim/groundCover.js places them by what is round them)
  if (built.groundCover) {
    const G = built.groundCover;
    const pt = (x, z) => toWorld(x, 0, z);
    const r0 = pt(G.region[0], G.region[1]), r1 = pt(G.region[2], G.region[3]);
    (world.groundCoverRecs ??= []).push({ ...G, points: G.points.map(([x, z, t, s, a]) => { const q = pt(x, z); return a == null ? [q[0], q[2], t, s] : [q[0], q[2], t, s, a]; }), rings: G.rings.map(([x, z, r, s]) => { const q = pt(x, z); return [q[0], q[2], r, s]; }), region: [Math.min(r0[0], r1[0]), Math.min(r0[2], r1[2]), Math.max(r0[0], r1[0]), Math.max(r0[2], r1[2])] });
  }
  // a naval launcher (library/models/navalLauncher.json): its rack's place and way (sim/launchers.js)
  // a firing point on a range (library/models/gunRest.json): its muzzle and aim points (sim/gunRest.js)
  if (built.gunRest) (world.gunRests ??= []).push({ ...built.gunRest, p: toWorld(...built.gunRest.p), owner: ownerIndex });
  // a spike strip, a nail board on the road (its model file spikeStrip.json: sim/tyres.js w.tyreHazards); broken glass: lying
  // shards, the engine's own (sim/windows.js w.shards: they cut a tyre and a foot alike)
  if (built.tyreHazard) {
    const H = built.tyreHazard;
    const ax = dirToWorld([1, 0, 0]);
    const l = Math.hypot(ax[0], ax[2]) || 1;
    if (H.kind === 'glass') {
      const S = (world.shards ??= []);
      for (const q of glassPatch(H, rng)) S.push({ p: toWorld(q.x, 0.004, q.z), v: [0, 0, 0], rot: q.rot, spin: [0, 0, 0], size: q.size, kind: 'shard', bounce: 0.15, colour: q.colour, shape: q.shape, rest: true, age: 0, mass: 2500 * q.size * q.size * 0.5 * 0.005 });
      world.windowsVersion = (world.windowsVersion ?? 0) + 1;
    } else (world.tyreHazards ??= []).push({ ...H, c: toWorld(0, 0, 0), u: [ax[0] / l, ax[2] / l], owner: ownerIndex });
  }
  if (built.navalLauncher) (world.navalLaunchers ??= []).push({ ...built.navalLauncher, p: toWorld(...built.navalLauncher.p), fwd: dirToWorld([0, 0, 1]), across: dirToWorld([1, 0, 0]), left: 4, owner: ownerIndex });
  // the furniture as bodies (files/furniturePieces.js, sim/furniture.js): each piece where it stands, turned with the object
  if (built.furniture?.length) {
    const ax = dirToWorld([1, 0, 0]);
    const objYaw = Math.atan2(-ax[2], ax[0]);
    for (const f of built.furniture) {
      const P = { ...f, p: toWorld(...f.p), yaw: (f.yaw ?? 0) + objYaw, owner: ownerIndex };
      (world.furniture ??= []).push(P);
      // its seats and bed from the start (where they are now; the body moves them)
      const { seats, bed } = spotsOf(P);
      P.seats = seats;
      for (const st of seats) (world.seats ??= []).push(st);
      if (bed) (world.beds ??= []).push((P.bedSpot = bed));
    }
  }
  // voyages (library/models/voyage.json, campSite.json, tavern.json; src/world/transport/sea/voyages.js): a voyage's stops, a camp site's, a tavern's spots
  for (const v of built.voyages ?? []) (world.voyageSpecs ??= []).push({ ...voyageToWorld(v, toWorld, rot), owner: ownerIndex });
  for (const sp of built.voyageSpots ?? []) (world.voyageSpots ??= []).push({ ...spotToWorld(sp, toWorld, dirToWorld), owner: ownerIndex });
  // seats (a chair's, a couch's: sim/acts.js): where one sits, which way he faces
  for (const st of built.seats ?? []) (world.seats ??= []).push({ p: toWorld(...st.p), facing: dirToWorld(st.facing), owner: ownerIndex, by: null });
  if (built.lamp) (world.lamps ??= []).push({ ...built.lamp, p: toWorld(...built.lamp.p), dir: dirToWorld(built.lamp.dir), owner: ownerIndex, on: false });
  // scene lights (library/models/light.json): omni or directional, its colour, strength, reach, when it is on (render/sceneLights.js)
  if (built.light) (world.lights ??= []).push({ ...built.light, ...(obj.keys?.length ? { keys: obj.keys } : {}), p: toWorld(...built.light.p), dir: dirToWorld(built.light.dir), owner: ownerIndex });
  // light pieces of an object or building (rig/pieceLightWorld.js): each with its own schedule
  for (const L of built.lights ?? []) (world.lights ??= []).push({ ...L, p: toWorld(...L.p), dir: dirToWorld(L.dir), owner: ownerIndex });
  if (built.alarm) (world.alarms ??= []).push({ ...built.alarm, p: toWorld(...built.alarm.p), face: dirToWorld(built.alarm.face), button: toWorld(...built.alarm.button), across: dirToWorld([1, 0, 0]), owner: ownerIndex, active: false });
  // surveillance (library/models/cctv.json, powerCabinet, serverRack, monitorWall, mirror; sim/surveil.js): a camera, a power cabinet, a server, a monitor wall, a mirror
  if (built.cctv) (world.cctvs ??= []).push({ ...built.cctv, p: toWorld(...built.cctv.p), face: dirToWorld(built.cctv.face), owner: ownerIndex });
  if (built.cabinet) (world.cabinets ??= []).push({ ...built.cabinet, p: toWorld(...built.cabinet.p), front: dirToWorld(built.cabinet.front), mainA: toWorld(...built.cabinet.mainA), mainB: toWorld(...built.cabinet.mainB), owner: ownerIndex });
  if (built.server) (world.servers ??= []).push({ ...built.server, p: toWorld(...built.server.p), owner: ownerIndex });
  if (built.monitor) (world.monitors ??= []).push({ ...built.monitor, p: toWorld(...built.monitor.p), face: dirToWorld(built.monitor.face), seat: toWorld(...built.monitor.seat), across: dirToWorld([1, 0, 0]), owner: ownerIndex });
  // a command post (library/models/commandPost.json): the intel board's post (ai/intel.js w.commandPost), its monitor wall, its guns
  if (built.commandPost) {
    const C = built.commandPost;
    const cp = { ...C, p: toWorld(...C.p), wall: { ...C.wall, p: toWorld(...C.wall.p), face: dirToWorld(C.wall.face), across: dirToWorld([1, 0, 0]) }, owner: ownerIndex };
    (world.commandPosts ??= []).push(cp);
    world.commandPost ??= cp.p;
  }
  if (built.mirror) (world.mirrorSpecs ??= []).push({ ...built.mirror, c: toWorld(...built.mirror.c), n: dirToWorld(built.mirror.n), owner: ownerIndex });
  if (built.gravityZone) (world.gravityZones ??= []).push({ params: built.gravityZone, c: toWorld(0, built.gravityZone.shape === 'sphere' ? built.gravityZone.width / 2 : built.gravityZone.height / 2, 0), across: dirToWorld([1, 0, 0]), owner: ownerIndex });
  // a time zone (library/models/timeZone.json: sim/timeZones.js), its middle as a gravity zone's; a fountain's jet (library/models/waterJet.json: sim/zoneWater.js)
  if (built.timeZone) (world.timeZones ??= []).push({ params: built.timeZone, c: toWorld(0, built.timeZone.shape === 'sphere' ? built.timeZone.width / 2 : built.timeZone.height / 2, 0), across: dirToWorld([1, 0, 0]), owner: ownerIndex, ...(built.timeZone.delay > 0 ? { fade: 0 } : {}) });
  if (built.waterJet) (world.waterJets ??= []).push({ ...built.waterJet, p: toWorld(...built.waterJet.p), v: dirToWorld(built.waterJet.v), basin: { ...built.waterJet.basin, c: toWorld(...built.waterJet.basin.c) }, owner: ownerIndex, acc: 0 });
  if (built.window) (world.windows ??= []).push({ params: built.window, owner: ownerIndex, origin: toWorld(0, 0, 0), across: dirToWorld([1, 0, 0]), out: dirToWorld([0, 0, 1]) });
  if (built.vehicle) world.vehicles.push({ ...built.vehicle, seat: toWorld(...built.vehicle.seat), base: toWorld(0, 0, 0), heading: rot, owner: ownerIndex, obj });
  for (const sp of built.sprinklers ?? []) world.sprinklers.push({ actT: 68, rti: 50, rate: 1.0, radius: 2.0, ...sp, p: toWorld(...sp.p), bulb: world.ambient, active: false });
  if (built.vacuum) world.vacuum = true; // in space: no air outside the hull
  if (built.vacuum?.autoSeal === false) world.autoSeal = false; // (its doors do not close themselves on a pressure drop)
  // (a tree held in bloom: sim/foliage.js; an old tree's hollow: drawn by render/castleCourt.js)
  if (built.tree) world.trees.push({ owner: ownerIndex, species: built.tree.species, kind: built.tree.kind ?? built.tree.species, seed: built.tree.seed ?? 1, segs: built.tree.skeleton.map((s) => ({ ...s, a: toWorld(...s.a), b: toWorld(...s.b) })), ...(built.tree.bloom != null ? { bloom: built.tree.bloom } : {}), ...(built.tree.hollow ? { hollow: { ...built.tree.hollow, p: toWorld(...built.tree.hollow.p), n: dirToWorld(built.tree.hollow.n) } } : {}) });
  // dead wood and what a scene says grows on a tree (library/models/deadWood.json, library/models/treeGrowth.json; sim/treeDetail.js: its growths close up)
  if (built.deadWood) (world.deadWood ??= []).push({ ...built.deadWood, p: toWorld(0, 0, 0), axis: dirToWorld([1, 0, 0]), owner: ownerIndex });
  if (built.treeGrowth) (world.treeGrowth ??= []).push({ ...built.treeGrowth, p: toWorld(0, 0, 0) });
  // a shore's small things (tools/authoring/lands/beach.js beachShore; render/shore.js): marram tufts, wrack, shells: [x, y, z, size, turn]
  if (built.shore) {
    const S = (world.shore ??= { marram: [], wrack: [], shells: [] });
    for (const kind of ['marram', 'wrack', 'shells']) for (const q of built.shore[kind] ?? []) S[kind].push([...toWorld(q[0], q[1], q[2]), q[3], q[4] + rot]);
  }
  // the Ivy brush's climbing plants (world/gen/terrain/ivyPaint.js terrainIvy; render/ivy.js draws them): the vines
  // routed over the ground with their leaves in the world's frame; the steep cliffs' climbable faces
  // are climbRocks records (below), the renderer grows ivy up them from their spec.ivy
  if (built.ivy) {
    const I = (world.ivy ??= { vines: [] });
    for (const v of built.ivy.vines ?? [])
      I.vines.push({
        r: v.r,
        pts: v.pts.map((q) => {
          const p = toWorld(q[0], q[1], q[2]), n = dirToWorld([q[3], q[4], q[5]]);
          return [p[0], p[1], p[2], n[0], n[1], n[2]];
        }),
        leaves: v.leaves.map((l) => {
          const p = toWorld(...l.p), n = dirToWorld(l.n);
          return { p, n, s: l.s, v: l.v, yaw: l.yaw + rot };
        }),
      });
  }
  // the castle's court (library/models/castleCourt.json): its fountains and drawbridge (sim/castleCourt.js)
  for (const f of built.fountains ?? []) (world.fountains ??= []).push({ ...f, owner: ownerIndex, spouts: f.spouts.map((q) => ({ ...q, p: toWorld(...q.p), v: dirToWorld(q.v) })), pond: { ...f.pond, c: toWorld(...f.pond.c) } });
  // a great hall's feast (library/models/greatHall.json, sim/feast.js): its seats, the jester's floor, the servants' ways
  for (const f of built.feasts ?? []) (world.feasts ??= []).push(feastToWorld(f, toWorld, dirToWorld, ownerIndex));
  // a climbing gym's life (library/models/climbGym.json, sim/climbGym.js): its spots, its ways, its bar
  for (const g of built.climbGyms ?? []) (world.climbGyms ??= []).push(gymToWorld(g, toWorld, dirToWorld, ownerIndex));
  for (const b of built.drawbridges ?? []) (world.drawbridges ??= []).push({ ...b, owner: ownerIndex, hinge: toWorld(...b.hinge), out: dirToWorld(b.out), across: dirToWorld(b.across), lever: toWorld(...b.lever), chainTop: b.chainTop.map((q) => toWorld(...q)) });
  if (built.volcano) {
    const V = built.volcano;
    const sh = V.shape && { ...V.shape, base: toWorld(...V.shape.base), bowl: toWorld(...V.shape.bowl), ridges: V.shape.ridges.map((r) => ({ ...r, a: toWorld(...r.a), b: toWorld(...r.b) })) };
    world.volcanoes.push({ ...V, shape: sh, crater: toWorld(...V.crater), rim: oy + V.rim, state: 'dormant' });
  }
  // snow a terrain lays on its snowfields (world/gen/terrain/terrain.js): its depth (m) per voxel column of
  // the world, sampled in the model's frame; the snow field takes it when it starts (sim/snow.js)
  if (built.snow) {
    const S = (world.snowDepth0 ??= new Float32Array(world.nx * world.nz));
    for (let cz = 0; cz < world.nz; cz++)
      for (let cx = 0; cx < world.nx; cx++) {
        const wx = (cx + 0.5) * h - ox;
        const wz = (cz + 0.5) * h - oz;
        const d = built.snow(R[0] * wx + R[6] * wz, R[2] * wx + R[8] * wz);
        const c = cx + world.nx * cz;
        if (d > S[c]) S[c] = d;
      }
  }
  // the snow that never melts (a terrain's eternal snow, its glaciers: PLAN3 CW): per voxel column,
  // the depth the snow field keeps whatever the weather (sim/snow.js)
  if (built.snowKeep) {
    const S = (world.snowKeep0 ??= new Float32Array(world.nx * world.nz));
    for (let cz = 0; cz < world.nz; cz++)
      for (let cx = 0; cx < world.nx; cx++) {
        const wx = (cx + 0.5) * h - ox;
        const wz = (cz + 0.5) * h - oz;
        const d = built.snowKeep(R[0] * wx + R[6] * wz, R[2] * wx + R[8] * wz);
        const c = cx + world.nx * cz;
        if (d > S[c]) S[c] = d;
      }
    if (world.snow) world.snow.keepFrom?.(world);
  }
  // geothermal sources (a terrain's volcanic ground, its steam vents, hot springs, lava held molten:
  // sim/geothermal.js): this owner's replaced (a terrain laid again in part keeps one set)
  if (built.geothermal || (clip && world.geothermal?.some((g) => g.owner === ownerIndex))) {
    const G = (world.geothermal ??= []).filter((g) => g.owner !== ownerIndex);
    for (const g of built.geothermal ?? []) G.push({ ...g, p: toWorld(...g.p), owner: ownerIndex });
    world.geothermal = G;
  }
  for (const c of built.cups ?? []) world.cups.push({ ...c, p: toWorld(...c.p), owner: ownerIndex });
  // a smith's forge, the smith and his shop (sim/smithy.js): kept on their own, drawn by render/smithy.js
  for (const s of built.smithies ?? []) (world.smithies ??= []).push(placeSmithy(s, toWorld, rot, ownerIndex, world.ambient));
  // (a copy's own vertex paint goes with its drawn mesh: moss, dirt, damp, soot, FEAT-367: objects/vertexPaint.js, render/statue.js)
  for (const pr of built.props ?? []) world.props.push({ owner: ownerIndex, ...pr, p: toWorld(...pr.p), heading: rot + (pr.heading ?? 0), ...(obj.vpaint && pr.type === 'statueMesh' ? { vpaint: obj.vpaint } : {}) });
  // electric power (sim/power.js): generators (a wind turbine, a solar park) and loads (a camp) on a grid
  for (const g of built.generators ?? []) (world.generators ??= []).push({ ...g, owner: ownerIndex, p: toWorld(...g.p), check: g.check && toWorld(...g.check), ...(g.n ? { n: dirToWorld(g.n) } : {}), ...(g.panelChecks ? { panelChecks: g.panelChecks.map((q) => toWorld(...q)) } : {}), heading: rot });
  for (const ld of built.loads ?? []) (world.loads ??= []).push({ ...ld, owner: ownerIndex, p: toWorld(...ld.p) });
  // climbing rocks (models/climbRock.js; ai/climb.js): where the face is, which way it looks; its holds found when first climbed.
  // (a face a terrain's ivy makes: placed at cr.p of the terrain's frame, turned by its own cr.heading, radians)
  for (const cr of built.climbRocks ?? []) {
    const { p, heading: hd, ...rest } = cr;
    const at = Array.isArray(p), turn = typeof hd === 'number' && Number.isFinite(hd) ? hd : 0;
    const RR = at || turn ? rotationMatrix((obj.rotation ?? 0) + (turn * 180) / Math.PI, obj.tiltX, obj.tiltZ) : R;
    (world.climbRocks ??= []).push({ ...rest, owner: ownerIndex, origin: at ? toWorld(p[0], p[1], p[2]) : toWorld(0, 0, 0), heading: rot + turn, R: Array.from(RR) });
  }
  // spider webs (library/models/spiderWeb.json; sim/webs.js anchors them on what is round them)
  for (const wb of built.webs ?? []) (world.webs ??= []).push({ ...wb, owner: ownerIndex, p: toWorld(...wb.p), n: dirToWorld(wb.n) });
  // dust, sand or snow settled on the tops in an area (sim/dustLayer.js: laid when the world is whole), what lies hidden under it;
  // the scene's baked cover on everything that faces up
  const boxW = (min, max) => {
    const c = [toWorld(min[0], 0, min[1]), toWorld(max[0], 0, min[1]), toWorld(min[0], 0, max[1]), toWorld(max[0], 0, max[1])];
    return { min: [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[2]))], max: [Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[2]))] };
  };
  for (const dc of built.dustCovers ?? []) (world.dustCoversPending ??= []).push({ ...dc, ...boxW(dc.min, dc.max), y0: oy + (dc.y0 ?? 0), y1: oy + (dc.y1 ?? 3), owner: ownerIndex, under: (dc.under ?? []).map((u) => ({ ...u, ...boxW(u.min, u.max) })) });
  if (built.settle) world.settleCover = { ...(world.settleCover ?? {}), ...built.settle };
  // what stirs the water and the air (sim/stirrers.js), and the loose things it can carry
  for (const st of built.stirrers ?? []) world.stirrers.push({ ...st, owner: ownerIndex, p: toWorld(...st.p), ...(st.dir ? { dir: Array.isArray(st.dir) ? dirToWorld(st.dir) : st.dir } : {}), ...(st.kind === 'hose' ? { p0: toWorld(...st.p) } : {}) });
  // a waterfall's stream, its pool and the river down to the sea (sim/river.js), water mills on it
  for (const rv of built.rivers ?? []) {
    const F = rv.fall;
    (world.rivers ??= []).push({
      ...rv,
      owner: ownerIndex,
      stations: rv.stations.map((s) => ({ ...s, p: toWorld(...s.p), t: dirToWorld(s.t), bed: oy + s.bed })),
      fall: F && { ...F, lip: toWorld(...F.lip), dir: dirToWorld(F.dir), across: dirToWorld(F.across), pool: toWorld(...F.pool), ledge: F.ledge && { ...F.ledge, y: oy + F.ledge.y, ceil: oy + F.ledge.ceil, mid: toWorld(...F.ledge.mid) } },
    });
  }
  // a cenote (world/gen/terrain/cenote.js): its shaft, pool and passage in the world; the humid air in its shaft a weather zone of
  // its own (the mist the sun's shafts show in: sim/cenote.js drives it, render/media.js draws it)
  for (const cn of built.cenotes ?? []) {
    const P3 = (q) => toWorld(q[0], q[1], q[2]);
    const C = { ...cn, owner: ownerIndex, c: P3(cn.c), dir: dirToWorld(cn.dir), path: cn.path.map(P3), rim: oy + cn.rim, floor: oy + cn.floor, roof: oy + cn.roof, sea: oy + cn.sea };
    for (const k of ['mouth', 'middle', 'exit', 'jump', 'stairTop', 'stairFoot', 'stairLow']) C[k] = P3(cn[k]);
    C.zone = { cenote: true, owner: ownerIndex, c: [C.c[0], C.sea, C.c[2]], across: [1, 0, 0], params: { width: 2 * C.rBelow + 1, depth: 2 * C.rBelow + 1, edge: 1.2, rain: -1, hail: -1, hailSize: -1, fog: 0.12, fogHeight: C.rim - C.sea + 1.5, windSpeed: -1, temperature: -99, dust: -1, shafts: 1, base: C.sea, open: [C.rim, C.r] } };
    (world.weatherZones ??= []).push(C.zone);
    (world.cenotes ??= []).push(C);
  }
  // (on a water path: its path's id, for its reaches: sim/pathReaches.js)
  const onPath = obj.onPath?.path ? { path: obj.onPath.path, ...(Number.isInteger(obj.onPath.terrain) ? { terrain: obj.onPath.terrain } : {}) } : {};
  for (const m of built.mills ?? []) (world.mills ??= []).push({ omega: 0, angle: 0, ...m, ...onPath, owner: ownerIndex, p: toWorld(...m.p), axis: dirToWorld(m.axis) });
  // water with weight and force (their model files in library/models/; sim/waterForce.js): spouts pouring, hoses' jets, sluice gates and their
  // reservoirs' water (put on the ground's sheet when the world is whole)
  // (a flume's head: where it takes its water, a water path's end: FEAT-325)
  for (const s of built.spouts ?? []) (world.spouts ??= []).push({ ...s, owner: ownerIndex, p: toWorld(...s.p), v: dirToWorld(s.v), across: dirToWorld([0, 0, 1]), ...(s.head ? { head: toWorld(...s.head) } : {}) });
  for (const J of built.waterJets ?? []) (world.waterJets ??= []).push({ ...J, owner: ownerIndex, p: toWorld(...J.p), v: dirToWorld(J.v), basin: null, acc: 0 });
  const boxOf = (min, max) => {
    const c = [toWorld(min[0], min[1], min[2]), toWorld(max[0], max[1], max[2]), toWorld(min[0], max[1], max[2]), toWorld(max[0], min[1], min[2])];
    return { min: [0, 1, 2].map((a) => Math.min(...c.map((q) => q[a]))), max: [0, 1, 2].map((a) => Math.max(...c.map((q) => q[a]))) };
  };
  for (const q of built.weirs ?? []) (world.weirs ??= []).push({ ...q, ...onPath, owner: ownerIndex, p: toWorld(...q.p), crest: oy + q.crest });
  for (const L of built.locks ?? []) (world.locks ??= []).push({ ...L, ...onPath, owner: ownerIndex });
  for (const g of built.sluices ?? []) (world.sluices ??= []).push({ ...g, ...onPath, owner: ownerIndex, p: toWorld(...g.p), n: dirToWorld(g.n), axis: dirToWorld(g.axis), y0: oy + g.y0, leaf: boxOf(g.leaf.min, g.leaf.max) });
  for (const r of built.reservoirs ?? []) {
    const B = boxOf([r.min[0], 0, r.min[1]], [r.max[0], 0, r.max[1]]);
    (world.reservoirsPending ??= []).push({ min: [B.min[0], B.min[2]], max: [B.max[0], B.max[2]], level: oy + r.level, owner: ownerIndex });
  }
  // (a cistern: its box, floor, outlet and inlet in the world, sim/cisterns.js; FEAT-325)
  for (const c of built.cisterns ?? []) {
    const B = boxOf([c.min[0], 0, c.min[1]], [c.max[0], 0, c.max[1]]);
    (world.cisterns ??= []).push({ ...c, cistern: true, owner: ownerIndex, min: [B.min[0], B.min[2]], max: [B.max[0], B.max[2]], floor: oy + c.floor, top: oy + c.top, sill: oy + c.sill, outlet: toWorld(...c.outlet), inlet: toWorld(...c.inlet), shut: false, depth: 0, Qout: 0 });
  }
  for (const lo of built.loose ?? []) {
    const p = toWorld(...lo.p);
    if (lo.onWater) p[1] = (waterSurfaceAt(world, p[0], p[2]) ?? p[1]) + (lo.half ?? 0.3) * 0.3;
    // (a log lies along its x: turned with what it was placed by, WP-W5)
    const yaw = lo.kind === 'log' ? ((d) => Math.atan2(-d[2], d[0]))(dirToWorld([1, 0, 0])) : 0;
    (world.loose ??= []).push({ v: [0, 0, 0], held: false, flying: false, ...lo, rot: lo.rot ?? [0, yaw, 0], p });
  }
  for (const pq of built.plaques ?? []) world.plaques.push({ ...pq, p: toWorld(...pq.p), n: dirToWorld(pq.n) });
  for (const br of built.barrels ?? []) {
    const c = toWorld(br.c[0], 0, br.c[1]);
    world.barrels.push({ ...br, c: [c[0], c[2]], y0: c[1] + br.y0, y1: c[1] + br.y1 });
  }
  // floating things (a rowing boat: sim/buoyancy.js stepFloats): where its origin went, its heading; prims with float: k are its voxels (floatHull: its planking)
  const floatBase = (world.floats ??= []).length;
  for (const fl of built.floats ?? []) world.floats.push({ ...fl, at: toWorld(...(fl.at ?? [0, 0, 0])), yaw: rot + (fl.yaw ?? 0), owner: ownerIndex, voxels: [], own: [] });
  if (built.docks) for (const d of built.docks) world.docks.push({ ...d, p: toWorld(...d.p), dir: dirToWorld(d.dir), arrive: d.arrive ? toWorld(...d.arrive) : undefined });
  if (built.sea) {
    const a = toWorld(built.sea.box[0], 0, built.sea.box[1]);
    const b = toWorld(built.sea.box[2], 0, built.sea.box[3]);
    world.sea = { level: oy + built.sea.level, box: [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])] };
    if (built.sea.shelfFrom != null) world.sea.shelfFrom = built.sea.shelfFrom; // (a beach's banks: the made-up shelf starts beyond them)
    if (built.sea.deep) world.sea.deep = true; // (drawn as deep water all over: render/ocean.js updateDepth)
    // its tide's range and the wind's fetch over it (sim/seaState.js: the weather's own, if set, first)
    if (built.sea.tideRange > 0) world.sea.tideRange = built.sea.tideRange;
    if (built.sea.fetch > 0) world.sea.fetch = built.sea.fetch;
    // a ship that floats (it sinks deeper, lists and trims as water comes aboard: water.js)
    if (built.sea.ship) world.sea.ship = { ...built.sea.ship, keel: oy + (built.sea.ship.keel ?? 0), deck: oy + built.sea.ship.deck };
  }

  // pressure vessels declared by the model (fuel tanks, gas cylinders)
  const vesselIndex = {};
  for (const [name, spec] of Object.entries(built.vessels ?? {})) {
    vesselIndex[name] = world.vessels.length;
    // (a vessel that knows where it is: its foot and its valve in the world, sim/vessels.js)
    world.vessels.push({ ...spec, name, owner: ownerIndex, state: 'sealed', ...(spec.base ? { base: toWorld(...spec.base), top: toWorld(...spec.top) } : {}) });
  }

  // (a tree's crown past the world's top, FEAT-295: its leaf voxels there kept as places to draw, world.trees[].over)
  const over = built.tree && !clip ? { seen: new Set(), at: [], mat: 0 } : null;
  for (const p of built.prims) {
    // driftwood: drawn as a weathered log (render/shore.js driftLog), not as voxels (a log a voxel
    // thick meshed into a smooth, glossy pod): [x, y, z of its axis's middle, length, turn, radius]
    if (p.driftwood && p.shape === 'capsule') {
      const a = toWorld(...p.a), b = toWorld(...p.b);
      const S = (world.shore ??= { marram: [], wrack: [], shells: [] });
      (S.drift ??= []).push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.hypot(b[0] - a[0], b[2] - a[2]) + 2 * p.r, -Math.atan2(b[2] - a[2], b[0] - a[0]), p.r]);
      continue;
    }
    const { bounds, test } = insideFn(p, h);
    // world AABB of the rotated local AABB
    let mn = [Infinity, Infinity, Infinity];
    let mx = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) {
      const wp = toWorld(bounds[c & 1 ? 1 : 0][0], bounds[c & 2 ? 1 : 0][1], bounds[c & 4 ? 1 : 0][2]);
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], wp[k]);
        mx[k] = Math.max(mx[k], wp[k]);
      }
    }
    const x0 = Math.max(clip ? clip[0] : 0, Math.floor(mn[0] / h) - 1);
    const x1 = Math.min(clip ? clip[2] : world.nx - 1, Math.ceil(mx[0] / h) + 1);
    // (the world's bottom layer, its ground, is no model's: a primitive inGround may lay itself in it,
    // a road's surface, a verge's turf, kept anchored as the ground is)
    const y0 = Math.max(p.inGround ? 0 : 1, Math.floor(mn[1] / h) - 1);
    const y1 = Math.min(world.ny - 1, Math.ceil(mx[1] / h) + 1);
    const z0 = Math.max(clip ? clip[1] : 0, Math.floor(mn[2] / h) - 1);
    const z1 = Math.min(clip ? clip[3] : world.nz - 1, Math.ceil(mx[2] / h) + 1);
    if (clip && (x1 < x0 || z1 < z0)) continue;
    // (a tree's leaves past the world's top: drawn there, not cut, FEAT-295; overTop below)
    if (over && p.mode === 'fill' && p.fill != null && OVER_LEAF.has(p.material)) overTop(world, over, p, { x0, x1, z0, z1, yTop: Math.ceil(mx[1] / h) + 1, ox, oy, oz, R, test, salt: Math.floor((p.seed ?? 0) * 1000) + seedIx * 31 });
    const mode = p.mode ?? 'set';
    const id = mode === 'carve' || mode === 'finish' ? 0 : materialId(p.material);
    // (a finish over one material only: given, the others in its box are left as they are)
    const finishOnly = mode === 'finish' && p.material ? materialId(p.material) : null;
    const fill = p.fill ?? 1;
    const salt = Math.floor((p.seed ?? 0) * 1000) + seedIx * 31; // (a crown's leaves, fill < 1)
    const group = p.group ? ++world.groupCounter : 0; // one rigid panel per primitive
    const pipe = p.gasPipe ? { voxels: [], power: p.gasPipe.power ?? 150000, jetHeight: p.gasPipe.jetHeight ?? 1, dir: dirToWorld(p.gasPipe.dir), failTemp: p.gasPipe.failTemp ?? 450, owner: ownerIndex } : null;
    if (pipe) world.gasPipes.push(pipe);
    // a water main / sea-water line: bursts the same way (blast, heat at a joint) and floods
    const wpipe = p.waterPipe ? { voxels: [], water: true, rate: p.waterPipe.rate ?? 15, failTemp: p.waterPipe.failTemp ?? 250, label: p.waterPipe.label ?? 'water pipe', owner: ownerIndex } : null;
    if (wpipe) world.gasPipes.push(wpipe);
    // doors and pick-up items: voxels tagged with their registry index
    let doorTag = 0;
    if (p.door) {
      let d = world.doors.findIndex((x) => x.name === p.door && x.owner === ownerIndex);
      if (d < 0) {
        world.doors.push({ name: p.door, voxels: [], glass: [], owner: ownerIndex, open: false, startOpen: !!p.doorOpen, locked: !!p.doorLocked, key: p.doorKey, bars: !!p.doorBars, style: p.doorStyle ?? null, rig: p.doorRig ?? null, center: [0, 0, 0], n: 0 });
        d = world.doors.length - 1;
      }
      doorTag = d + 1;
    }
    let pickupTag = 0;
    if (p.pickup) {
      const k = world.pickups.findIndex((x) => x.id === p.pickup && x.owner === ownerIndex);
      if (k >= 0) pickupTag = k + 1;
    }
    // (a height field unturned: each column only from its bottom to its top, not the whole box:
    // a terrain over a big world is many prims as tall as its highest hill)
    const colFast = p.shape === 'columns' && R[0] === 1 && R[4] === 1 && R[8] === 1;
    const visit = (x, y, z) => {
          // world voxel centre -> local
          const wx = (x + 0.5) * h - ox;
          const wy = (y + 0.5) * h - oy;
          const wz = (z + 0.5) * h - oz;
          // (the inverse of a rotation: its transpose)
          const lx = R[0] * wx + R[3] * wy + R[6] * wz;
          const ly = R[1] * wx + R[4] * wy + R[7] * wz;
          const lz = R[2] * wx + R[5] * wy + R[8] * wz;
          if (!test(lx, ly, lz)) return;
          const i = world.idx(x, y, z);
          if (mode === 'fill' && world.mat[i]) return;
          if (mode === 'replace' && !world.mat[i]) return;
          if (fill < 1 && hash3(i * 13 + salt) > fill) return;
          if (mode === 'finish') {
            if (world.mat[i] && (finishOnly == null || world.mat[i] === finishOnly)) world.setFinish(i, p.finish);
            return;
          }
          if (mode === 'carve') {
            if (world.mat[i]) world.clearVoxel(i);
            return;
          }
          world.setVoxel(i, id, {
            moisture: p.moisture,
            temp: p.temp,
            color: p.color,
            variation: p.variation,
            anchored: y === 0 ? true : p.anchored,
            hidden: p.hidden,
            ground: p.ground,
            finish: p.finish,
            density: p.densityAt ? p.densityAt(lx, ly, lz) : p.density,
            ...(p.studAt ? { stud: p.studAt(lx, ly, lz) } : {}),
            ...(p.studVoxel ? { studVoxel: true } : {}),
            ...(p.wallSpanAt ? { wallSpan: wallSpanTurned(p.wallSpanAt(lx, ly, lz), R) } : {}),
            group,
            paint: p.paint,
            owner: ownerIndex,
            vesselTag: p.vessel !== undefined ? (p.vesselRole === 'contents' ? -1 : 1) * (vesselIndex[p.vessel] + 1) : 0,
            doorTag,
            pickupTag,
          });
          if (doorTag) {
            const d = world.doors[doorTag - 1];
            d.voxels.push(i);
            if (p.material === 'glass') d.glass.push(i);
            if (p.doorLocked) d.locked = true;
            const c = world.center(x, y, z);
            d.center = d.center.map((v, k2) => (v * d.n + c[k2]) / (d.n + 1));
            d.n++;
          }
          if (pickupTag) world.pickups[pickupTag - 1].voxels.push(i);
          if (p.hull) hullCandidates.push(i);
          if (p.float !== undefined) {
            const F = world.floats[floatBase + p.float];
            F?.own.push(i);
            if (p.floatHull) F?.voxels.push(i);
          }
          if (pipe) pipe.voxels.push(i);
          if (wpipe) wpipe.voxels.push(i);
    };
    if (colFast) {
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const ci = Math.floor(((x + 0.5) * h - ox - p.x0) / p.cell);
          const ck = Math.floor(((z + 0.5) * h - oz - p.z0) / p.cell);
          if (ci < 0 || ck < 0 || ci >= p.nx || ck >= p.nz) continue;
          const c = ci + p.nx * ck;
          if (!(p.hi[c] > p.lo[c])) continue;
          const ya = Math.max(y0, Math.floor((p.lo[c] + oy) / h - 0.5) - 1);
          let yb = Math.min(y1, Math.ceil((p.hi[c] + oy) / h - 0.5) + 1);
          if (p.cap) {
            // (a taken-over ground, world/gen/terrain/terrain.js: raised above its top as taken over, it rises
            // only to the first voxel not its own there: a building, a quay, a roof stands on it as
            // it stood, nothing laid in it or on it)
            const yc = Math.max(1, Math.round((p.cap[c] + oy) / h));
            for (let y = yc; y <= yb; y++) {
              const i = world.idx(x, y, z);
              if (world.mat[i] && world.owner[i] !== ownerIndex) {
                yb = y - 1;
                break;
              }
            }
          }
          for (let y = ya; y <= yb; y++) visit(x, y, z);
        }
    } else
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) visit(x, y, z);
  }

  if (built.tree) {
    const T = world.trees.findLast((t) => t.owner === ownerIndex);
    // (the trunk's radius its foot was found by, models/treeFoot.js treeFootR: a brush's stroke sets it down by the same)
    if (T && obj.type === 'tree') T.footR = params.trunkRadius ?? 0;
    if (T && over?.at.length) Object.assign(T, { over: over.at, overMat: over.mat, ...(over.color ? { overColor: over.color } : {}) });
  }
  // the hull plating that survived the carving: where it goes missing below the waterline, the sea comes in
  if (hullCandidates.length) {
    // only the outer plating: the candidates on the outside faces of the hull's bounding box
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const i of hullCandidates) {
      const [x, y, z] = world.coords(i);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const shell = new Set();
    for (const i of hullCandidates) {
      if (!world.mat[i] || world.owner[i] !== ownerIndex) continue;
      const [x, y, z] = world.coords(i);
      if (x === x0 || x === x1 || z === z0 || z === z1 || y === y0 || (world.vacuum && y === y1)) shell.add(i);
    }
    world.hull = [...(world.hull ?? []), ...shell];
  }

  for (const ht of built.heaters ?? []) {
    world.heaters.push({ ...ht, pos: toWorld(...ht.pos), dir: dirToWorld(ht.dir), on: ht.on ?? true, owner: ownerIndex, blast: ht.blast ? { ...ht.blast, p: toWorld(...ht.blast.p) } : undefined });
  }
  let ignite = null;
  if (built.ignite) {
    ignite = {
      p: toWorld(...built.ignite.p),
      radius: built.ignite.radius ?? h * 2,
      materials: built.ignite.materials ? built.ignite.materials.map((n) => MAT[n]) : null,
      power: built.ignite.power ?? 0, // W of a temporary ignition source (burning rag, fault...)
    };
  }
  // where a walk-through would start (yaw in the world frame)
  const spawn = built.spawn ? { p: toWorld(...built.spawn.p), yaw: (built.spawn.yaw ?? 0) + rot } : null;
  return { ignite, params, spawn };
}

import { MAT } from '../sim/materials.js';

/**
 * A tree's foot on the ground when the ground under it changes (FEAT-217). A tree put down with
 * y 'auto' stands where the voxelizer found the ground under its trunk when the scene was built
 * (models/voxelizer.js placeObject); a terrain laid again only where a brush changed it
 * (world/gen/terrain/terrainRebuild.js regroundTerrain) left the trees on it where they were: over a lowered
 * spot they hung in the air, in a raised one they were buried. Here such a tree is taken up before
 * the ground is laid again and put down after, on the new ground under its trunk, as a whole build
 * would put it: its voxels (their whole state), its skeleton and its origin moved by whole voxels.
 * A tree with nothing left under it at all is taken away (it does not hang there).
 *
 *   liftTrees(world, box, ok)   the trees whose trunk's foot is in the voxel columns box
 *                               [x0, z0, x1, z1] (ok(t): which may move): their voxels taken out
 *                               → lifted
 *   setTreesDown(world, lifted, { stay })   put down on the ground now under each (stay: where
 *                               they were) → [{ owner, dy (m) | removed: true }]
 *   treeFootOf(t)               its trunk's foot [x, y, z] (the lowest end of its lowest trunk segment)
 *   groundUnder(world, x, z, r) the first ground under the sky in that column, as 'auto' finds it
 *                               (not a tree's voxels, not water) → y (m) of its top, or null (none);
 *                               r: a trunk's radius, the lowest of the columns it covers (footGround)
 *   footGround(col, cx, cz, r, h, nx, nz)   the ground a trunk of radius r stands on (col(x, z): a
 *                               column's ground, m, or null): the lowest it covers, TREE_FOOT.maxSink
 *                               under the middle's at most (a tree at a cliff's edge does not drop down it)
 *
 * Cost: nothing while nothing changes; a brush stroke with trees in its box: one pass over the
 * world's solids and the trees' own voxels.
 */

// (every per-voxel field of the world, sim/world.js; tint 3 a voxel, finish / thin ones when there)
const FIELDS = ['mat', 'temp', 'skin', 'fuel', 'moist', 'melt', 'char', 'flags', 'dens', 'owner', 'paint', 'coat', 'crack', 'dE', 'tmax', 'wetSkin', 'skinMelt', 'group', 'vesselTag', 'pickupTag', 'doorTag', 'hrr'];

/** How far a trunk on a slope is set down under its middle's ground, at most (m), FEAT-217. */
export const TREE_FOOT = { maxSink: 0.75 };

export function footGround(col, cx, cz, r, h, nx = Infinity, nz = Infinity) {
  const mid = col(cx, cz);
  const n = Math.ceil(r / h - 1e-6);
  if (!(n > 0)) return mid;
  const reach = (r / h + 0.5) ** 2;
  let low = mid;
  for (let dz = -n; dz <= n; dz++)
    for (let dx = -n; dx <= n; dx++) {
      const x = cx + dx, z = cz + dz;
      if ((!dx && !dz) || dx * dx + dz * dz > reach || x < 0 || z < 0 || x >= nx || z >= nz) continue;
      const g = col(x, z);
      if (g != null && (low == null || g < low)) low = g;
    }
  return mid != null && low != null ? Math.max(low, mid - Math.floor(TREE_FOOT.maxSink / h + 1e-6) * h) : low;
}

/** Its trunk's radius at the foot (m): as it was put down by (models/voxelizer.js placeObject), else its lowest trunk segment's. */
export function treeFootR(t) {
  if (t.footR != null) return t.footR;
  let foot = null;
  for (const s of t.segs ?? []) if (s.trunk && (!foot || Math.min(s.a[1], s.b[1]) < Math.min(foot.a[1], foot.b[1]))) foot = s;
  return foot?.r ?? 0;
}

export function treeFootOf(t) {
  let foot = null;
  for (const s of t.segs ?? []) {
    if (!s.trunk) continue;
    const p = s.a[1] <= s.b[1] ? s.a : s.b;
    if (!foot || p[1] < foot[1]) foot = p;
  }
  if (foot) return foot;
  for (const s of t.segs ?? []) {
    const p = s.a[1] <= s.b[1] ? s.a : s.b;
    if (!foot || p[1] < foot[1]) foot = p;
  }
  return foot;
}

/** The ground's top under the sky at (x, z) (m), as a tree put down with y 'auto' finds it; null: nothing there. */
export function groundUnder(world, x, z, r = 0) {
  const { h, nx, ny, nz, mat, owner } = world;
  const cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) return null;
  const trees = new Set((world.trees ?? []).map((t) => t.owner));
  const col = (px, pz) => {
    for (let y = ny - 1; y >= 0; y--) {
      const i = px + nx * (y + ny * pz);
      if (!mat[i] || mat[i] === MAT.water || trees.has(owner[i])) continue;
      return (y + 1) * h;
    }
    return null;
  };
  return footGround(col, cx, cz, r, h, nx, nz);
}

export function liftTrees(world, [x0, z0, x1, z1], ok = () => true) {
  const { h } = world;
  const pick = new Map();
  for (const t of world.trees ?? []) {
    if (t.fall || !ok(t)) continue;
    const f = treeFootOf(t);
    if (!f) continue;
    const cx = Math.floor(f[0] / h), cz = Math.floor(f[2] / h);
    if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
    pick.set(t.owner, { t, foot: f, vox: [] });
  }
  if (!pick.size) return [];
  if (world.listDirty) world.rebuildLists();
  const { solids, solidCount, owner } = world;
  const idx = [];
  for (let k = 0; k < solidCount; k++) {
    const i = solids[k];
    const L = pick.get(owner[i]);
    if (!L) continue;
    const o = { i, tint0: world.tint[i * 3], tint1: world.tint[i * 3 + 1], tint2: world.tint[i * 3 + 2], fin: world.finish ? world.finish[i] : 0 };
    for (const f of FIELDS) o[f] = world[f][i];
    if (world.thinArea) o.thin = [world.thinArea[3 * i], world.thinArea[3 * i + 1], world.thinArea[3 * i + 2], world.thinContact[i]];
    L.vox.push(o);
    idx.push(i);
  }
  // (taken out with nothing of theirs left to call: clearVoxel's beforeClear is for a structure's damage)
  const keep = world.beforeClear;
  world.beforeClear = null;
  for (const i of idx) world.clearVoxel(i);
  world.beforeClear = keep;
  return [...pick.values()];
}

export function setTreesDown(world, lifted, { stay = false } = {}) {
  const { h, nx, ny } = world;
  const out = [];
  const gone = new Set();
  for (const L of lifted) {
    const { t, foot } = L;
    let dy = 0;
    if (!stay) {
      const g = groundUnder(world, foot[0], foot[2], treeFootR(t));
      if (g == null) {
        gone.add(t.owner);
        out.push({ owner: t.owner, removed: true });
        continue;
      }
      dy = Math.round((g - foot[1]) / h);
    }
    const step = dy * nx;
    for (const o of L.vox) {
      const y = Math.floor(o.i / nx) % ny;
      if (y + dy < 0 || y + dy >= ny) continue;
      const j = o.i + step;
      if (world.mat[j]) continue; // (the ground there now: its roots in it)
      for (const f of FIELDS) world[f][j] = o[f];
      world.tint[j * 3] = o.tint0;
      world.tint[j * 3 + 1] = o.tint1;
      world.tint[j * 3 + 2] = o.tint2;
      if (world.finish) world.finish[j] = o.fin;
      if (o.thin && world.thinArea) {
        world.thinArea[3 * j] = o.thin[0];
        world.thinArea[3 * j + 1] = o.thin[1];
        world.thinArea[3 * j + 2] = o.thin[2];
        world.thinContact[j] = o.thin[3];
      }
    }
    if (dy) {
      const m = dy * h;
      const up = (p) => (p ? [p[0], p[1] + m, p[2]] : p);
      // (a new record: what is made once from a tree and kept by it, sim/treeDetail.js's growths, made again for where it stands now)
      const k = world.trees.indexOf(t);
      // (its crown past the world's top, models/voxelizer.js overTop: moved with it, in voxels)
      const moved = { ...t, segs: t.segs.map((s) => ({ ...s, a: up(s.a), b: up(s.b) })), ...(t.hollow ? { hollow: { ...t.hollow, p: up(t.hollow.p) } } : {}), ...(t.over ? { over: t.over.map((v, k) => (k % 3 === 1 ? v + dy : v)) } : {}) };
      if (k >= 0) world.trees[k] = moved;
      const o = world.origins?.[t.owner];
      if (o) o[1] += m;
    }
    out.push({ owner: t.owner, dy: dy * h });
  }
  if (gone.size) {
    world.trees = world.trees.filter((t) => !gone.has(t.owner));
    world.treeOwnerSet = null;
  }
  world.listDirty = true;
  world.structureDirty = true;
  world.geomVersion++;
  return out;
}

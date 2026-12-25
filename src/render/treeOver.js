/**
 * A tree's leaves past the world's top (FEAT-295, models/voxelizer.js overTop: world.trees[].over, voxel
 * places [x, y, z, ...] with y ≥ ny) as render/trees.js draws them: each a leaf card set at its place, tied
 * to a leaf voxel of the crown (its proxy: the highest of the tree's leaves in its column, or in the nearest
 * column round it within `ring`, else its highest leaf of all; a crown wholly past the top: `spare`, the tree's
 * highest wood voxel), whose char and being there it takes (its colour too, when it is a leaf).
 *
 *   overLeaves(w, over, leaves, spare, ring)   w: { nx, ny, nz, h }; leaves: the tree's leaf voxel indices
 *                                       → [{ i: proxy index, key: its own (hash) key, past every voxel
 *                                       index, c: its centre [x, y, z] m }]
 */
export function overLeaves(w, over, leaves, spare = -1, ring = 4) {
  if (!over?.length || !(leaves?.length || spare >= 0)) return [];
  const { nx, ny, nz, h } = w;
  const yOf = (i) => Math.floor(i / nx) % ny;
  // (each column's highest leaf, and the highest of all)
  const col = new Map();
  let top = leaves.length ? leaves[0] : spare;
  for (const i of leaves) {
    const x = i % nx, z = Math.floor(i / (nx * ny));
    const k = x + z * nx, j = col.get(k);
    if (j == null || yOf(i) > yOf(j)) col.set(k, i);
    if (yOf(i) > yOf(top)) top = i;
  }
  const at = (x, z) => (x < 0 || z < 0 || x >= nx || z >= nz ? undefined : col.get(x + z * nx));
  const base = nx * ny * nz;
  const out = [];
  for (let n = 0; n + 2 < over.length; n += 3) {
    const x = over[n], y = over[n + 1], z = over[n + 2];
    let i = at(x, z);
    for (let r = 1; r <= ring && i == null; r++)
      for (let dz = -r; dz <= r && i == null; dz++)
        for (let dx = -r; dx <= r && i == null; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) i = at(x + dx, z + dz);
    out.push({ i: i ?? top, key: base + (y - ny) * nx * nz + z * nx + x, c: [(x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h] });
  }
  return out;
}

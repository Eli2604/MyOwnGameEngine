// The same triangles in any order (FEAT-330: the model pipeline reorders a library file's triangles for the vertex
// cache and quantises its points to a step of at most 0.5 mm; objects/meshOpt.js). For tests that compare a part read
// from its file with the part the old code made.

/**
 * null when the triangle soups A and B (flat, 9 numbers a triangle) hold the same triangles, each matched once,
 * in any order and any rotation of their corners (the winding kept), each point within tol; else what failed.
 */
export function triangleMismatch(A, B, tol = 1e-3) {
  if (A.length !== B.length) return `${A.length / 9} triangles against ${B.length / 9}`;
  const c = Math.max(tol * 4, 1e-3), key = (x, y, z) => `${x},${y},${z}`;
  const cell = (T, o) => [0, 1, 2].map((k) => Math.floor((T[o + k] + T[o + k + 3] + T[o + k + 6]) / 3 / c));
  const grid = new Map();
  for (let o = 0; o < B.length; o += 9) {
    const k = key(...cell(B, o));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(o);
  }
  const used = new Uint8Array(B.length / 9);
  const same = (o, p, r) => {
    for (let v = 0; v < 3; v++)
      for (let k = 0; k < 3; k++) if (Math.abs(A[o + v * 3 + k] - B[p + ((v + r) % 3) * 3 + k]) > tol) return false;
    return true;
  };
  for (let o = 0; o < A.length; o += 9) {
    const [x, y, z] = cell(A, o);
    let hit = -1;
    for (let dx = -1; dx <= 1 && hit < 0; dx++)
      for (let dy = -1; dy <= 1 && hit < 0; dy++)
        for (let dz = -1; dz <= 1 && hit < 0; dz++)
          for (const p of grid.get(key(x + dx, y + dy, z + dz)) ?? [])
            if (!used[p / 9] && (same(o, p, 0) || same(o, p, 1) || same(o, p, 2))) { hit = p; break; }
    if (hit < 0) return `triangle ${o / 9} (${A[o].toFixed(4)}, ${A[o + 1].toFixed(4)}, ${A[o + 2].toFixed(4)}) not found`;
    used[hit / 9] = 1;
  }
  return null;
}

/** A geometry's triangles as a flat soup (indexed or not). */
export function soup(g) {
  return [...(g.index ? g.toNonIndexed() : g).attributes.position.array];
}

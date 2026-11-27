/**
 * The lee of what stands in the wind, per voxel column (no three.js): the share of the free wind
 * (at about 2 m) that reaches the ground there, 0.15 right behind a wall to 1 in the open. A thing
 * of height H over a column shelters it for some ten heights downwind (the wake: the wind back to
 * its strength smoothly), as sim/sand.js has it for sand. Everything that stands counts: walls,
 * cars, fences, a tree's trunk and crown, a dune or a drift's crest, the ground's own rise.
 *
 *   windShelter(w, ux, uz)  → Float32Array (nx·nz), kept on w (w._shelter) for the same wind
 *                             (within ~4°) and the same shape of the scene, else made again
 *   shelterAt(w, x, z, ux, uz) the share at a point (the field's, made if it must be)
 *   leeHeight(w, x, z, ux, uz) the height (m) of the shelter's top over the ground there (0: in the open)
 *
 * The air's own grid (sim/airAt.js) has a lee only where its cells are fine enough to resolve the
 * thing; this is cheap, and what the snow's drift, the flakes and the leaves read.
 */
export const SHELTER = {
  lee: 10, // heights a thing shelters downwind
  reach: 8, // m: how far upwind a column looks
  min: 0.15, // the share right behind it
  rise: 0.2, // m a thing must stand over the column to count
};

function heights(w) {
  const { nx, nz, h, colTop } = w;
  const Y = new Float32Array(nx * nz);
  for (let c = 0; c < nx * nz; c++) Y[c] = colTop && colTop[c] >= 0 ? (colTop[c] + 1) * h : 0;
  return Y;
}

/** The field for the wind blowing along (ux, uz) (a unit vector). */
export function windShelter(w, ux, uz) {
  // (again when the wind turns by a few degrees; when the scene's shape changed, at most every 5 s:
  // a car moving changes it every step)
  // (a few kept, each for a way within 3° of its own: the drift and the flakes read the field at
  // winds a little apart, and one kept only made them rebuild it in turn every frame)
  const ang = Math.atan2(uz, ux);
  const key = Math.round((ang * 180) / Math.PI);
  const geom = w.geomVersion ?? 0, now = w.time ?? 0;
  const all = (w._shelters ??= []);
  for (const C of all) {
    let d = Math.abs(C.ang - ang);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < (3 * Math.PI) / 180 && (C.geom === geom || now - C.t < 5)) {
      w._shelter = C;
      return C.f;
    }
  }
  const { nx, nz, h } = w;
  const Y = heights(w);
  const f = new Float32Array(nx * nz).fill(1);
  const lee = new Float32Array(nx * nz);
  const steps = Math.ceil(SHELTER.reach / h);
  // (a big world: every few columns upwind past the first, ≤ ~6 M looks in all)
  const stride = Math.max(1, Math.ceil((nx * nz * steps) / 6e6));
  const n = Math.hypot(ux, uz) || 1;
  const dx = ux / n, dz = uz / n;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const c = cx + nx * cz;
      const y0 = Y[c];
      let s = 1, top = 0;
      for (let k = 1; k <= steps; k += k < 4 ? 1 : stride) {
        const jx = Math.floor(cx + 0.5 - dx * k), jz = Math.floor(cz + 0.5 - dz * k);
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) break;
        const H = Y[jx + nx * jz] - y0;
        if (H < SHELTER.rise) continue;
        const t = Math.min(1, (k * h) / (SHELTER.lee * H));
        const q = SHELTER.min + (1 - SHELTER.min) * t * t * (3 - 2 * t);
        if (q < s) s = q;
        if (t < 1 && H > top) top = H;
      }
      f[c] = s;
      lee[c] = top;
    }
  const C = { key, ang, geom, t: now, f, lee, ux: dx, uz: dz, Y };
  // (the one nearest the new way replaced if it was stale, else the oldest beyond three)
  const stale = all.findIndex((e) => Math.abs(e.ang - ang) < (3 * Math.PI) / 180);
  if (stale >= 0) all.splice(stale, 1);
  all.push(C);
  if (all.length > 3) all.shift();
  w._shelter = C;
  return f;
}

/** The shelter's share (0.15..1) at (x, z) for the wind along (ux, uz). */
export function shelterAt(w, x, z, ux, uz) {
  const f = windShelter(w, ux, uz);
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 1;
  return f[cx + w.nx * cz];
}

/** How high (m over the ground) the sheltering thing upwind of (x, z) stands (0 in the open). */
export function leeHeight(w, x, z, ux, uz) {
  windShelter(w, ux, uz);
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 0;
  return w._shelter.lee[cx + w.nx * cz];
}

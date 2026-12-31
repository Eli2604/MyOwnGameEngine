/**
 * Wire on top of walls (PLAN3 Y): barbed wire (strands on posts) or razor wire (a coil), along a
 * wall's top (library/models/wall.json, models/militaryBase.js blastWall: their \`topping\`). Not voxels: it
 * stops no bullet and is drawn as a mesh (render/wire.js); w.wires: [{ a, b, kind, height }] in the
 * world. The agents do not vault it or climb over it (ai/squad.js buildParkour: no top to stand on
 * where it runs, no move across it); you can, and it snags and cuts you (player/walk.js).
 */
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / L2));
  return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
};

/** Is there wire within r m of (x, z)? */
export function wiredAt(w, x, z, r = 0.5) {
  for (const W of w?.wires ?? []) if (segDist(x, z, W.a, W.b) < r) return W;
  return null;
}

/** Does the way from p to q (over what is there) cross wire? */
export function wireAcross(w, p, q, r = 0.45) {
  if (!w?.wires?.length) return null;
  const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
  const n = Math.max(2, Math.ceil(L / 0.2));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const W = wiredAt(w, p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t, r);
    if (W) return W;
  }
  return null;
}

/**
 * Where the way from p to q first crosses wire: { W (the run), at (the point on it), t (0..1 along
 * the way) }, or null.
 */
export function wireCrossing(w, p, q) {
  let best = null;
  for (const W of w?.wires ?? []) {
    // (the two segments in plan: p→q against a→b)
    const rx = q[0] - p[0], rz = q[2] - p[2], sx = W.b[0] - W.a[0], sz = W.b[2] - W.a[2];
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) continue;
    const ax = W.a[0] - p[0], az = W.a[2] - p[2];
    const t = (ax * sz - az * sx) / den, u = (ax * rz - az * rx) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    if (!best || t < best.t) best = { W, t, u, at: [W.a[0] + sx * u, W.a[1] + (W.b[1] - W.a[1]) * u, W.a[2] + sz * u] };
  }
  return best;
}

/**
 * A gap `gap` m wide cut in the wire at `at` (wire cutters: ai/wireCut.js): the run it is on
 * split in two either side of it (a stub shorter than 0.2 m dropped). Returns the gap's ends, or
 * null (no wire there).
 */
export function cutWire(w, at, gap = 1.4) {
  const W = wiredAt(w, at[0], at[2], 0.6);
  if (!W) return null;
  const dx = W.b[0] - W.a[0], dz = W.b[2] - W.a[2];
  const L = Math.hypot(dx, dz) || 1;
  const u = Math.max(0, Math.min(1, ((at[0] - W.a[0]) * dx + (at[2] - W.a[2]) * dz) / (L * L)));
  const lerp = (s) => [W.a[0] + dx * s, W.a[1] + (W.b[1] - W.a[1]) * s, W.a[2] + dz * s];
  const u0 = u - gap / 2 / L, u1 = u + gap / 2 / L;
  const i = w.wires.indexOf(W);
  const parts = [];
  if (u0 * L > 0.2) parts.push({ ...W, b: lerp(u0) });
  if ((1 - u1) * L > 0.2) parts.push({ ...W, a: lerp(u1) });
  w.wires.splice(i, 1, ...parts);
  w.wiresVersion = (w.wiresVersion ?? 0) + 1;
  return { a: lerp(Math.max(0, u0)), b: lerp(Math.min(1, u1)) };
}

/** The wire tops a wall's model builds: one run along its length at its top (its local frame). */
export function wireTopping(kind, length, top) {
  if (!kind || kind === 'none') return [];
  const L = length / 2;
  return [{ a: [-L, top, 0], b: [L, top, 0], kind: kind === 'razor wire' ? 'razor' : 'barbed', height: kind === 'razor wire' ? 0.6 : 0.45 }];
}
export const TOPPINGS = ['none', 'barbed wire', 'razor wire'];

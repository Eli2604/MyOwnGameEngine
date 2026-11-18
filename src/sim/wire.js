/**
 * Wire on top of walls (PLAN3 Y): barbed wire (strands on posts) or razor wire (a coil), along a
 * wall's top (models/wall.js, models/militaryBase.js blastWall: their \`topping\`). Not voxels: it
 * stops no bullet and is drawn as a mesh (render/wire.js); w.wires: [{ a, b, kind, height }] in the
 * world. The agents do not vault it or climb over it (ai/squad.js buildParkour: no top to stand on
 * where it runs, no move across it); you can, and it snags and cuts you (walk/walk.js).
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

/** The wire tops a wall's model builds: one run along its length at its top (its local frame). */
export function wireTopping(kind, length, top) {
  if (!kind || kind === 'none') return [];
  const L = length / 2;
  return [{ a: [-L, top, 0], b: [L, top, 0], kind: kind === 'razor wire' ? 'razor' : 'barbed', height: kind === 'razor wire' ? 0.6 : 0.45 }];
}
export const TOPPINGS = ['none', 'barbed wire', 'razor wire'];

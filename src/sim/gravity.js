/**
 * Gravity zones (PLAN2 F, models/gravityZone.js): the pull at a point, the world's (9.81 m/s² down)
 * with the zones over it blended in (a box or a sphere, its edge soft). What falls and flies asks
 * gravityAt: loose pieces and debris (sim/vessels.js), shards (sim/windows.js), leaves and petals
 * (sim/foliage.js), the rigid bodies (a force on each: sim/simulation.js), the walker (walk/walk.js).
 * w.gravityZones: [{ params, c (its middle), across }].
 */
export const G0 = [0, -9.81, 0];

/** How much zone Z holds at p (1 inside, 0 outside its edge). */
export function gravityWeight(Z, p) {
  const P = Z.params;
  const dx = p[0] - Z.c[0], dy = p[1] - Z.c[1], dz = p[2] - Z.c[2];
  let d; // how far outside it is (m; ≤ 0 inside)
  if (P.shape === 'sphere') d = Math.hypot(dx, dy, dz) - P.width / 2;
  else {
    const u = dx * Z.across[0] + dz * Z.across[2], v = -dx * Z.across[2] + dz * Z.across[0];
    d = Math.max(Math.abs(u) - P.width / 2, Math.abs(dy) - P.height / 2, Math.abs(v) - P.depth / 2);
  }
  const e = Math.max(1e-3, P.edge);
  if (d <= -e) return 1;
  if (d >= 0) return 0;
  const t = -d / e;
  return t * t * (3 - 2 * t);
}

/** The zone's own pull (m/s²): its strength along its direction. */
function zonePull(Z) {
  const P = Z.params;
  const n = Math.hypot(P.dirX, P.dirY, P.dirZ) || 1;
  return [(P.dirX / n) * P.strength, (P.dirY / n) * P.strength, (P.dirZ / n) * P.strength];
}

/** The pull at p (m/s², a vector; out: reused). */
export function gravityAt(w, p, out = [0, 0, 0]) {
  out[0] = G0[0];
  out[1] = G0[1];
  out[2] = G0[2];
  for (const Z of w?.gravityZones ?? []) {
    const f = gravityWeight(Z, p);
    if (f <= 0) continue;
    const g = (Z._pull ??= zonePull(Z));
    for (let a = 0; a < 3; a++) out[a] += (g[a] - out[a]) * f;
  }
  return out;
}

/** Is there any zone at all (the fast path: the plain 9.81 down everywhere)? */
export const hasGravityZones = (w) => !!w?.gravityZones?.length;

/**
 * The rigid bodies (physics/world.js gravity: the plain one) feel a zone: the difference as a
 * force on each body in one. Once per physics world.
 */
export function installGravity(physics, w) {
  if (!physics || physics._zoneGravity) return;
  physics._zoneGravity = true;
  const g = [0, 0, 0];
  physics.forceGenerators.push((b) => {
    if (!hasGravityZones(w) || !b.invMass || b.gravityScale === 0) return;
    gravityAt(w, b.pos, g);
    const m = (1 / b.invMass) * (b.gravityScale ?? 1);
    for (let a = 0; a < 3; a++) b.force[a] += m * (g[a] - physics.gravity[a]);
  });
}

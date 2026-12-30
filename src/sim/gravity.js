/**
 * Gravity zones (PLAN2 F, library/models/gravityZone.json): the pull at a point, the world's (9.81 m/s² down)
 * with the zones over it blended in (a box or a sphere, its edge soft). What falls and flies asks
 * gravityAt: loose pieces and debris (sim/vessels.js), shards (sim/windows.js), leaves and petals
 * (sim/foliage.js), the rigid bodies, the vehicles and the ragdolls (a force on each: installGravity
 * on their physics worlds), the walker (player/walk.js), grenades and arrows (sim/explosions.js), the
 * men, dogs and animals (sim/zoneBodies.js: floating, light, heavy), water drops and globes
 * (sim/zoneWater.js), the air's buoyancy: smoke, flames, gas (sim/timeZones.js zoneAir).
 * w.gravityZones: [{ params, c (its middle), across, fade? (0..1: a spell's zone coming on and
 * going), spell? }].
 *
 * A zone's pull is its strength along its direction, or (params.radial 'in' | 'out': the gravity
 * spell's well and push, ai/zoneMagic.js) towards or away from its middle.
 */
export const G0 = [0, -9.81, 0];
/** Under this pull (m/s²) a man, a dog, an animal cannot keep his feet: he floats (sim/zoneBodies.js). */
export const FLOAT_G = 1;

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
  const n = Math.hypot(P.dirX ?? 0, P.dirY ?? -1, P.dirZ ?? 0) || 1;
  return [((P.dirX ?? 0) / n) * P.strength, ((P.dirY ?? -1) / n) * P.strength, ((P.dirZ ?? 0) / n) * P.strength];
}

const RP = [0, 0, 0];
/**
 * A well's or a push's pull at p: towards (in) or away from (out) its middle, weaker in the last metre.
 * A push falls off with the distance as a blast spreading out does: its full strength to PUSH_CORE of its
 * circle's radius (params.circle, else its half width), then as 1 / d (at the circle 0.6 of it). (It was
 * as strong at the edge as in the middle, and the edge's fade took it: a man there hardly moved.)
 */
export const PUSH_CORE = 0.6;
function radialPull(Z, p) {
  const dx = Z.c[0] - p[0], dy = Z.c[1] - p[1], dz = Z.c[2] - p[2];
  const d = Math.hypot(dx, dy, dz);
  const out = Z.params.radial === 'out';
  const core = out ? PUSH_CORE * (Z.params.circle ?? Z.params.width / 2) : Infinity;
  const s = (out ? -1 : 1) * Z.params.strength * Math.min(1, d) * Math.min(1, core / (d || 1)) / (d || 1);
  RP[0] = dx * s;
  RP[1] = dy * s;
  RP[2] = dz * s;
  return RP;
}

/** The pull at p (m/s², a vector; out: reused). */
export function gravityAt(w, p, out = [0, 0, 0]) {
  out[0] = G0[0];
  out[1] = G0[1];
  out[2] = G0[2];
  const Zs = w?.gravityZones;
  if (!Zs) return out;
  for (let k = 0; k < Zs.length; k++) {
    const Z = Zs[k];
    const f = gravityWeight(Z, p) * (Z.fade ?? 1);
    if (f <= 0) continue;
    const g = Z.params.radial ? radialPull(Z, p) : (Z._pull ??= zonePull(Z));
    for (let a = 0; a < 3; a++) out[a] += (g[a] - out[a]) * f;
  }
  return out;
}

/** Is there any zone at all (the fast path: the plain 9.81 down everywhere)? */
export const hasGravityZones = (w) => !!w?.gravityZones?.length;

/**
 * The rigid bodies (physics/world.js gravity: the plain one) feel a zone: the difference as a
 * force on each body in one. Once per physics world. (The sim's rigid bodies, the vehicles' and
 * debris' shared world, the thrown men's ragdolls: sim/timeZones.js zonePhysics.)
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

/**
 * What a pull does to someone standing (g: the pull at his hips): 'float' (weightless, or pulled
 * up or sideways harder than down: off his feet), 'light' (under 6 m/s²: long bounding strides,
 * high jumps, slow falls), 'heavy' (over 13: slowed, over 25 pinned), or 'normal'. k: the pull
 * down over Earth's.
 */
export function footing(g) {
  const down = -g[1];
  const side = Math.hypot(g[0], g[2]);
  if (down < FLOAT_G || side > down) return { kind: 'float', k: Math.max(0, down) / 9.81 };
  const k = down / 9.81;
  if (down < 6) return { kind: 'light', k };
  if (down > 25) return { kind: 'pinned', k };
  if (down > 13) return { kind: 'heavy', k };
  return { kind: 'normal', k };
}

/**
 * What lifts the sea locally over something big coming up under it (the kraken's swell, sim/kraken.js
 * K.swell { x, z, r, h }): its height at a point, as render/ocean.js draws it (h·exp(−d²/r²)), so that
 * what floats rides it (ships: src/physics/floating/hullDynamics.js hullForces env.swell; boats: sim/buoyancy.js
 * stepFloats, their surface).
 *
 *   swellAt(w, x, z)   m over the sea's level there (0: none)
 *   swellFn(w)         a function (x, z) → m, or null when nothing swells now
 */
export function swellAt(w, x, z) {
  let y = 0;
  for (const K of w?.krakens ?? []) {
    const s = K.swell;
    if (!s || !(s.h > 0.01)) continue;
    const dx = x - s.x, dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 9 * s.r * s.r) continue;
    y += s.h * Math.exp(-d2 / (s.r * s.r));
  }
  return y;
}

/** The swells now as a function, or null (none: nothing to add). */
export function swellFn(w) {
  if (!w?.krakens?.some((K) => K.swell?.h > 0.01)) return null;
  return (x, z) => swellAt(w, x, z);
}

/** The highest swell now (m). */
export function swellMax(w) {
  let h = 0;
  for (const K of w?.krakens ?? []) if (K.swell?.h > h) h = K.swell.h;
  return h;
}

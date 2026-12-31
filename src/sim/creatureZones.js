/**
 * A four-legged creature's hit zones (a dog, a horse, a camel, a big cat…): where a round does what.
 * One table for every species, scaled by its shoulder height: the simulation (sim/wounds.js: a round
 * that meets an animal) and the Rig's Hit zones section (rig/creatureHitZones.js: drawn on its bones)
 * both read it.
 *
 * Each zone: c [forward, up] in shoulder heights from its feet under its middle (forward +), r its
 * radius in shoulder heights; mult the damage ×; effect what it does.
 */
import RULES from '../files/rules/creatureZones.json' with { type: 'json' };
export const CREATURE_ZONES = RULES.zones;
export const CREATURE_ZONE = Object.fromEntries(CREATURE_ZONES.map((z) => [z.k, z]));

/**
 * The zone a point is in, from where the creature stands: p and at [x, y, z] (y up), yaw (its forward
 * (sin yaw, cos yaw)), shoulder its height (m). → the zone (the nearest, by its radius), or null when
 * no zone holds it.
 */
export function creatureZoneAt(p, at, yaw, shoulder) {
  if (!(shoulder > 0)) return null;
  const dx = p[0] - at[0], dz = p[2] - at[2];
  const f = (dx * Math.sin(yaw ?? 0) + dz * Math.cos(yaw ?? 0)) / shoulder;
  const u = (p[1] - at[1]) / shoulder;
  let best = null, bd = Infinity;
  for (const z of CREATURE_ZONES) {
    for (const c of z.spread ?? [z.c]) {
      const d = Math.hypot(f - c[0], u - c[1]) / z.r;
      if (d < bd) (bd = d), (best = z);
    }
  }
  // (a round grazing its outline: within twice a zone's radius still counts, the body's ×1 past that)
  return bd <= 2 ? best : null;
}

/** The damage × of a hit at p on it (1 when no zone holds the point). */
export const creatureZoneMult = (p, at, yaw, shoulder) => creatureZoneAt(p, at, yaw, shoulder)?.mult ?? 1;

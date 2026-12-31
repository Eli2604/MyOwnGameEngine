/**
 * A person's hit zones as data (FEAT-172): the fixed table the Rig's zones of a human are seeded
 * from. operator/rig.js ZONES draws them on the figure's bones (its capsules: a, b, r there);
 * this is their key, label, bone, damage × and a box in his own frame (x his left, y up, z ahead;
 * m, standing) for the zone editor. The simulation's wounds (sim/wounds.js) name the anatomy's
 * segments (sim/anatomy.js): HUMAN_SEG_ZONE gives each its zone here.
 *
 * Pure: no three.js.
 */
import RULES from '../files/rules/humanZones.json' with { type: 'json' };
export const HUMAN_ZONES = RULES.zones;
export const HUMAN_ZONE = Object.fromEntries(HUMAN_ZONES.map((z) => [z.k, z]));

/** sim/anatomy.js segment id → the zone of HUMAN_ZONES it is in. */
export const HUMAN_SEG_ZONE = RULES.segZone;
/** A zone's (or a bone's) wound zone of the simulation (head, torso, armL/R, legL/R), torso when it names none. */
export function humanSimZone(k) {
  const z = HUMAN_ZONE[k] ?? HUMAN_ZONE[HUMAN_SEG_ZONE[k]];
  if (z) return z.sim;
  return ['head', 'torso', 'armL', 'armR', 'legL', 'legR'].includes(k) ? k : 'torso';
}

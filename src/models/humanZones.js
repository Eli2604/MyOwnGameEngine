/**
 * A person's hit zones as data (FEAT-172): the fixed table the Rig's zones of a human are seeded
 * from. operator/rig.js ZONES draws them on the figure's bones (its capsules: a, b, r there);
 * this is their key, label, bone, damage × and a box in his own frame (x his left, y up, z ahead;
 * m, standing) for the zone editor. The simulation's wounds (sim/wounds.js) name the anatomy's
 * segments (sim/anatomy.js): HUMAN_SEG_ZONE gives each its zone here.
 *
 * Pure: no three.js.
 */
export const HUMAN_ZONES = [
  { k: 'head', label: 'Head', bone: 'head', mult: 4, color: '#e0604a', sim: 'head', center: [0, 1.655, 0], size: [0.24, 0.3, 0.24] },
  { k: 'torso', label: 'Torso', bone: 'chest', mult: 1, color: '#e7c35a', sim: 'torso', center: [0, 1.31, 0], size: [0.42, 0.38, 0.3] },
  { k: 'pelvis', label: 'Pelvis', bone: 'hips', mult: 1, color: '#e7c35a', sim: 'torso', center: [0, 0.98, 0], size: [0.36, 0.28, 0.26] },
  { k: 'upperArmR', label: 'Upper arm R', bone: 'upperArmR', mult: 0.6, color: '#5aa9e6', sim: 'armR', center: [-0.23, 1.29, 0], size: [0.14, 0.3, 0.14] },
  { k: 'foreArmR', label: 'Forearm R', bone: 'foreArmR', mult: 0.6, color: '#5aa9e6', sim: 'armR', center: [-0.26, 1.02, 0.02], size: [0.12, 0.28, 0.12] },
  { k: 'upperArmL', label: 'Upper arm L', bone: 'upperArmL', mult: 0.6, color: '#5aa9e6', sim: 'armL', center: [0.23, 1.29, 0], size: [0.14, 0.3, 0.14] },
  { k: 'foreArmL', label: 'Forearm L', bone: 'foreArmL', mult: 0.6, color: '#5aa9e6', sim: 'armL', center: [0.26, 1.02, 0.02], size: [0.12, 0.28, 0.12] },
  { k: 'thighR', label: 'Thigh R', bone: 'thighR', mult: 0.7, color: '#7cc46a', sim: 'legR', center: [-0.11, 0.735, 0.02], size: [0.19, 0.43, 0.19] },
  { k: 'shinR', label: 'Shin R', bone: 'shinR', mult: 0.6, color: '#7cc46a', sim: 'legR', center: [-0.12, 0.29, 0.03], size: [0.15, 0.46, 0.15] },
  { k: 'thighL', label: 'Thigh L', bone: 'thighL', mult: 0.7, color: '#7cc46a', sim: 'legL', center: [0.11, 0.735, 0.02], size: [0.19, 0.43, 0.19] },
  { k: 'shinL', label: 'Shin L', bone: 'shinL', mult: 0.6, color: '#7cc46a', sim: 'legL', center: [0.12, 0.29, 0.03], size: [0.15, 0.46, 0.15] },
];
export const HUMAN_ZONE = Object.fromEntries(HUMAN_ZONES.map((z) => [z.k, z]));

/** sim/anatomy.js segment id → the zone of HUMAN_ZONES it is in. */
export const HUMAN_SEG_ZONE = {
  head: 'head', neck: 'head', chest: 'torso', abdomen: 'torso', pelvis: 'pelvis',
  upperArmL: 'upperArmL', upperArmR: 'upperArmR', foreArmL: 'foreArmL', foreArmR: 'foreArmR', handL: 'foreArmL', handR: 'foreArmR',
  thighL: 'thighL', thighR: 'thighR', shinL: 'shinL', shinR: 'shinR', footL: 'shinL', footR: 'shinR',
};
/** A zone's (or a bone's) wound zone of the simulation (head, torso, armL/R, legL/R), torso when it names none. */
export function humanSimZone(k) {
  const z = HUMAN_ZONE[k] ?? HUMAN_ZONE[HUMAN_SEG_ZONE[k]];
  if (z) return z.sim;
  return ['head', 'torso', 'armL', 'armR', 'legL', 'legR'].includes(k) ? k : 'torso';
}

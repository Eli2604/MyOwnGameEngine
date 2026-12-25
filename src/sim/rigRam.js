import { ramStructure } from './crush.js';
import { contactFace } from './rigForces.js';

/**
 * A rig's ram landed (FEAT-201): what is built at q, pushed along dir with E J over the contact's face (its width
 * and height at k, its least patch; o.width / o.height: the face given, a vehicle's for its size; o.into: how deep,
 * a wall's thickness), one sim/crush.js ramStructure (the voxels broken out nearest first by their work, the rest
 * cracked; the debris, the dust, the load check). o.skip: owners left alone (a vehicle's own voxels, the cars').
 * o.outline { width, height, up }: the rammer's whole front a sheet meets (a car's bumper to roof; a dragon's chest face
 * is its outline already): a sheet met first is punched out round it (FEAT-363).
 * → its { broke, cracked, used }
 *
 * Next to sim/crush.js, apart from sim/rigForceSinks.js (which re-exports it): the sinks' blow imports sim/flung.js,
 * whose imports come round to sim/cars.js, so a vehicle's ram (sim/vehicleForces.js) lands here without that cycle.
 */
export function rigRam(sim, contact, k, q, dir, E, o = {}) {
  const face = contactFace(contact, k, sim.world.h, o.into ?? 0, o);
  return ramStructure(sim, q, dir, E, { width: face.width, height: face.height, depth: face.depth, speed: o.speed, skip: o.skip, outline: o.outline ?? null });
}

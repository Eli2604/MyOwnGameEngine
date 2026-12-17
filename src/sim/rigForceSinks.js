import { flungHit } from './flung.js';
import { contactAt } from './rigForces.js';
export { rigRam } from './rigRam.js';

/**
 * Where a rig's forces land in the simulation (FEAT-201, PLAN3 GV): the shared damage and destruction paths a
 * contact of a rig file (sim/rigForces.js) is handed to. Nothing here breaks or hurts by itself:
 *
 *   rigRam(sim, contact, k, q, dir, E, o)    what is built at q, pushed along dir with E J over the contact's face
 *                                            (its width and height at k, its least patch; o.into: how deep, a
 *                                            wall's thickness): one sim/crush.js ramStructure (the voxels broken out
 *                                            nearest first by their work, the rest cracked; the debris, the dust,
 *                                            the load check; o.skip: owners left alone). → its { broke, cracked, used }
 *                                            (in sim/rigRam.js, next to sim/crush.js: no import cycle for a vehicle's)
 *   rigBlow(sim, man, contact, o)            a strike by the contact on a man: his part (o.part) struck at o.v m/s
 *                                            by the contact's mass, through the anatomy (sim/flung.js flungHit:
 *                                            the injuries, his harm). → its { harm, injuries }
 *   contactMass(contact, k)                  the kg behind a contact's strike at scale k
 */
export const contactMass = (contact, k = 1) => contactAt(contact, k).mass;

export function rigBlow(sim, man, contact, o = {}) {
  return flungHit(sim, man, { part: o.part, v: o.v, surface: o.surface ?? 'flesh', mass: contactMass(contact, o.k ?? 1) || 5, kind: o.kind ?? 'blow', bruise: o.bruise ?? false, event: o.event ?? false, at: o.at ?? null, name: o.name });
}

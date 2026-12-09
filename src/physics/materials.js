/**
 * Contact properties of the voxel materials (sim/materials.js) for the rigid bodies: Coulomb
 * friction μ and restitution e, from the material's mechanics (sim/materials.js mechanics():
 * shape class, hardness, loss factor) with a few measured overrides. A pair combines as
 * μ = √(μa·μb) and e = √(ea·eb) (a steel ball bounces off steel, not off soil), or as the pair's
 * own where it is measured as a pair (steel on ice).
 *
 * The one collision rule's (sim/contact.js, PLAN3 FD): its surfaces and pairs, here for the physics.
 *
 *   surfaceOf(m)          m: material id, name, or null → { name, friction, restitution }
 *   combine(sa, sb)       → { friction, restitution }
 */
export { surfaceOf, combine } from '../sim/contact.js';

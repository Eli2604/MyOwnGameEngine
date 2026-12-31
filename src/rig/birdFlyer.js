import { birdWing } from '../sim/animals.js';
import { birdLift } from '../sim/wingWash.js';
import { SPECIES } from '../files/creatures.js';

// (apart from rig/flyerEnv.js: sim/flyerLift.js imports that, and sim/animals.js through it made the import cycle
// sim/wingVortex.js keeps out of)
const frac = (x) => x - Math.floor(x);

/**
 * A bird of the library standing in on the Rig's stage (rig/standIn.js, FEAT-364 WP-WASH4): its wash only (rig/rigWash.js),
 * as a bird's in the world (sim/wingWash.js): its mass and span its species' at its size (sim/animals.js birdWing), its
 * lift's share by what its wings do and its beat's pulse (sim/wingWash.js birdLift). It flies on the spot: beating
 * (flying, taking off, landing) it hovers there, its wash as a hovering bird's; gliding or soaring its wings carry it
 * only flying on, at its species' speed (SPECIES fly: Glauert's wash, all but nothing at the ground). Not moved by the
 * environment (the stage's own flight, rig/rigBench.js stepFlight, is for the flyers of a rig file: it is no T.flyer
 * but T.washFlyer). B: {
 *   species(), size(),   its species and size (the agent's animal)
 *   act(),               what its wings do now (sim/animals.js's acts: 'flap' | 'takeoff' | 'land' | 'glide' | 'soar'),
 *                        null on the ground, held or not a bird's
 *   time(),              its clip's time (s: its beat's phase)
 *   pos(),               its body's place ([x, y, z] m, on the stage: the frame null, the stage's own)
 *   heading() }          its way ([x, 0, z], gliding)
 */
export function birdFlyer(B) {
  const wing = () => {
    const act = B.act?.();
    if (!act || SPECIES[B.species?.()]?.kind !== 'bird') return null;
    return birdWing({ air: true, species: B.species(), size: B.size?.() ?? 1, anim: act });
  };
  const gliding = () => {
    const act = B.act?.();
    return act === 'glide' || act === 'soar';
  };
  return {
    name: 'bird',
    spec: () => {
      const W = wing();
      return W ? { mass: W.kg, tracks: [] } : null;
    },
    span: () => wing()?.span ?? 0,
    airborne: () => !!wing(),
    pos: () => B.pos?.() ?? null,
    ground: () => 0,
    phase: () => {
      const W = wing();
      return W?.hz ? frac((B.time?.() ?? 0) * W.hz) : 0;
    },
    beat: () => ((wing()?.hz ?? 0) > 0 ? 1 : 0),
    // (its lift's share as the world's birds have it, in place of a rig file's lift clip)
    share: () => birdLift(B.act?.(), wing()?.hz ?? 0, B.time?.() ?? 0),
    // (gliding: flying on at its speed; beating: hovering on the spot, its speed from its place)
    vel: () => {
      if (!gliding()) return null;
      const V = SPECIES[B.species()]?.fly ?? 0;
      const d = B.heading?.() ?? [1, 0, 0];
      const n = Math.hypot(d[0], d[2]) || 1;
      return [(V * d[0]) / n, 0, (V * d[2]) / n];
    },
    frame: () => null,
    power: () => 1,
    off: () => !wing(),
    move: () => {},
  };
}

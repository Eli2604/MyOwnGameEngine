/**
 * A man's companion at his heel (the Rig's Agent › Companion: ai/agents.js companion, companionSpec): a dog
 * or an animal spawned with him when he is placed in the world (models/voxelizer.js placeObject: a guard
 * from the Rig, a squad's man, a group's member), walking at his side.
 *
 *  - A dog: a working dog of sim/dogs.js (w.dogs) with him as its handler (d.handler), at heel on his
 *    side (d.heelSide); in his squad (d.unit: his) it takes its orders from the squad as a squad's dog does
 *    (track, hunt, search), back at heel when nothing is going on; it sits when he stops.
 *  - An animal: one of sim/animals.js (w.animals) following him (a.handler: animals.js followStep): at heel
 *    at its gait for how far off it is, facing his way when it is there, sitting (a cat) when he has stood a
 *    moment; a big beast (a horse, a cow) further out to the side.
 */
import { BREEDS } from '../files/creatures.js';
import { SPECIES } from '../files/creatures.js';
import { normalizeGear } from '../ai/agentKit.js';
import { rides } from './animalTack.js';
import { normalizeLink, linkGear, linkLength, linkRadius } from './animalLink.js';

/**
 * The spot at a man's side (h { p, yaw }): `lat` m out to his left (or right) and `back` m behind; the
 * men's yaw: facing (sin, cos), his left (cos, -sin). The dogs' heel (sim/dogs.js) and the Rig's
 * (rig/standIn.js heelSpot) are this one.
 */
export function heelSpot(h, side = 'left', lat = 0.9, back = 0.3) {
  const s = side === 'right' ? -1 : 1, y = h.yaw ?? 0;
  return [h.p[0] + s * Math.cos(y) * lat - Math.sin(y) * back, h.p[1], h.p[2] - s * Math.sin(y) * lat - Math.cos(y) * back];
}
/** How far out to his side, and behind, an animal walks (a cat close, a horse led a body's width off). */
export function heelOffset(species) {
  const S = SPECIES[species] ?? SPECIES.cat;
  return { lat: Math.min(2.5, Math.max(0.7, 0.55 + S.shoulder * 0.6)), back: Math.min(1.5, 0.3 + S.shoulder * 0.25) };
}

/** Its agent's own tracking override (ai/agents.js companionSpec: spec.tracking), carried by it (sim/tracking.js signSkill; WP-TRACK2). */
const ownTracking = (spec) => (spec.tracking && typeof spec.tracking === 'object' ? { tracking: { ...spec.tracking } } : {});
/**
 * Its agent's tack, carried by it (ai/agents.js companionSpec: spec.gear, its kit's gear; FEAT-461, sim/animalTack.js): a dog's
 * scale for its collar's ring (its breed's withers over the figure's × its size), a saddled horse rideable (e.tack, ai/riding.js).
 */
function ownGear(spec, c) {
  const gear = spec.gear && typeof spec.gear === 'object' ? normalizeGear(spec.gear) : null;
  if (!gear) return c;
  c.gear = gear;
  if (c.breed) c.tackS = (BREEDS[c.breed].withers / 0.62) * (c.size ?? 1);
  else if (SPECIES[c.species]?.rideable && rides(c)) c.tack = true;
  return c;
}

/**
 * Its link to him (FEAT-481, sim/animalLink.js; spec.link: 'heel' as before, 'leash' on a lead from his hand, 'free'
 * running about him): on the creature (c.link; its lead's length c.linkLength, or its range c.linkRadius).
 */
function ownLink(spec, c) {
  const link = normalizeLink(spec.link);
  if (!link || link === 'heel') return c;
  c.link = link;
  if (link === 'leash') c.linkLength = linkLength({ linkLength: spec.length });
  else c.linkRadius = linkRadius({ linkRadius: spec.radius });
  return c;
}
/** A dog's spec with its tack for its link (a collar and the leash in his hand, or a collar and no lead: linkGear). */
const linkedSpec = (spec) => {
  const link = normalizeLink(spec.link);
  return link === 'leash' || link === 'free' ? { ...spec, gear: linkGear(spec.gear, link) } : spec;
};

/**
 * The creature a man's companion spec makes (companionSpec's), at his heel: { list: 'dogs' | 'animals', c }
 * to push into the world's list (the man the world's own: his p, yaw, side, unit); null for none. Its link to him
 * (spec.link: heel, leash, free; FEAT-481) on it: ownLink.
 */
export function companionCreature(spec, man, owner = -1) {
  if (!spec || !man?.p) return null;
  const C = companionOf(spec.kind === 'dog' ? linkedSpec(spec) : spec, man, owner);
  if (C) ownLink(spec, C.c);
  return C;
}
function companionOf(spec, man, owner) {
  const side = spec.side === 'right' ? 'right' : 'left';
  if (spec.kind === 'dog') {
    const breed = BREEDS[spec.breed] ? spec.breed : 'shepherd';
    const B = BREEDS[breed], size = spec.size ?? 1;
    const p = heelSpot(man, side);
    return {
      list: 'dogs',
      c: ownGear(spec, { p, home: p.slice(), yaw: man.yaw ?? 0, breed, size, name: spec.name ?? B.label, side: man.side ?? 'red', unit: man.unit ?? null, mode: 'heel', handler: man, heelSide: side, companion: true, skills: { tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6, ...(spec.skills ?? {}) }, health: Math.round(B.kg * 2.5), kg: B.kg * size ** 3, owner, ...(man.group ? { group: man.group } : {}), ...(spec.groom ? { groom: spec.groom } : {}), ...ownTracking(spec) }),
    };
  }
  if (spec.kind === 'animal' && SPECIES[spec.species]) {
    const S = SPECIES[spec.species];
    const O = heelOffset(spec.species);
    const p = heelSpot(man, side, O.lat, O.back);
    const size = spec.size ?? 1;
    const coat = spec.coat && S.coats.includes(spec.coat) ? spec.coat : S.coats[0];
    return {
      list: 'animals',
      c: ownGear(spec, { p, home: p.slice(), yaw: man.yaw ?? 0, species: spec.species, coat, size, range: 4, hunts: false, hunger: 0.3, health: Math.round(10 + S.kg * 1.5), kg: S.kg * size ** 3, seed: 0.5, name: spec.name ?? S.label, handler: man, heelSide: side, companion: true, owner, ...(man.group ? { group: man.group } : {}), ...(spec.groom ? { groom: spec.groom } : {}), ...ownTracking(spec) }),
    };
  }
  return null;
}

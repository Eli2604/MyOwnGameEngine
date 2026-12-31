import { rng } from '../gen/city/layout.js';
import { LINK } from '../../sim/animalLink.js';
import { releaseLink } from '../../sim/animalLink.js';
import { companionCreature } from '../../sim/companions.js';

/**
 * The city's dog walkers (FEAT-481 with FEAT-479, WP-LEASH; the numbers src/files/rules/animalLink.json crowd): some of
 * the residents own a dog, on a lead or running free; their time in a park is a walk with it (world/life/life.js
 * planPlace, dayPlan: the evening's walk, a day off's morning one), the place marked (place.dog), and the dog is with them
 * on the way there and home again (r.trip.dog, startTrip).
 *
 *   giveDogs(city)              who owns one (by his own seed: the others' days as they were): r.dog { breed, size, link }
 *   dogOut(r)                   his dog is out with him now: at a dog's place (a walk in the park) or on his way to or from one
 *   stepDogWalkers(city, sim)   each step after the near ones' records (life.js stepCity): an owner near (a person of the
 *                               world: r.rec) and out with it has his dog in world.dogs (sim/companions.js companionCreature:
 *                               its link, its tack; sim/animalLink.js walks it), else it is taken out (its lead too)
 *   dogWalkers(city)            the owners: [{ r, dog }]
 *
 * Far off (a resident not near) the dog is not in the world: its walker is drawn by the crowd's far figures alone
 * (docs/engine/known-limitations.md).
 */
const C = LINK.crowd;

/** Who owns a dog (the first of a household, not a child; by his own seed), and its breed, size and link. */
export function giveDogs(city) {
  for (const r of city.residents ?? []) {
    if (r.age === 'child' || r.hh !== 0) continue;
    const R = rng(((r.seed ?? 0) ^ 0x5bd1e995) >>> 0);
    if (R() >= C.owners) continue;
    const breed = C.breeds[Math.floor(R() * C.breeds.length)];
    const size = Math.round((C.size[0] + R() * (C.size[1] - C.size[0])) * 100) / 100;
    r.dog = { breed, size, link: R() < C.leashShare ? 'leash' : 'free' };
  }
}

/** The owners and their dogs. */
export const dogWalkers = (city) => (city.residents ?? []).filter((r) => r.dog).map((r) => ({ r, dog: r.dog }));

/** His dog is out with him now. */
export function dogOut(r) {
  if (!r?.dog || r.dead) return false;
  if (r.trip) return !!r.trip.dog;
  return !!r.cur?.place?.dog;
}

/** Each step (see the top). */
export function stepDogWalkers(city, sim) {
  const w = sim?.world;
  if (!w) return;
  for (const r of city.residents ?? []) {
    if (!r.dog) continue;
    const D = r.dogRec;
    // (a city attached to another simulation since: its dog was the old world's)
    if (D && r.dogW !== w) (r.dogRec = null), (r.dogW = null);
    const want = !!(r.near && r.rec && !r.rec.dead && !r.inside && dogOut(r));
    if (want && !r.dogRec) {
      const spec = { kind: 'dog', breed: r.dog.breed, size: r.dog.size, side: 'left', link: r.dog.link, name: `${r.name.split(' ')[0]}'s dog`, skills: { tracking: 0.3, hunting: 0, guarding: 0, search: 0 } };
      const made = companionCreature(spec, r.rec, -1);
      if (!made) continue;
      made.c.civilian = true;
      made.c.side = 'neutral';
      made.c.resident = r.id;
      (w.dogs ??= []).push(made.c);
      r.dogRec = made.c;
      r.dogW = w;
    } else if (!want && r.dogRec) dropDog(w, r);
    else if (r.dogRec && r.dogRec.handler !== r.rec) r.dogRec.handler = r.rec;
  }
}

/** His dog out of the world (its lead too). */
export function dropDog(w, r) {
  const d = r.dogRec;
  if (!d) return;
  releaseLink(w, d);
  const k = w.dogs?.indexOf(d) ?? -1;
  if (k >= 0) w.dogs.splice(k, 1);
  r.dogRec = null;
  r.dogW = null;
}

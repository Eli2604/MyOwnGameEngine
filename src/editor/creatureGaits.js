/**
 * A creature's gaits and clips played in Edit world (FEAT-294): a placed animal's or dog's walk, trot, canter,
 * gallop, its idle and its acts (graze, lie down, rear…), from its properties, plainly named, at a speed, in place,
 * without going to the Rig. A preview: the world does not run, the scene is not changed (no undo step, nothing to
 * save); Stop gives each creature back what it had.
 *
 *   gaitsOf(ob, saved?)        → { group, items: [{ id, label, gait, anim, speed }] }: its gaits first (slowest first),
 *                                then its idle and acts. The gaits are its body's rig's (public/examples/rigs/
 *                                animals.rig.json: hoofed, parted, dog: the gaits it has phases or strides for), each
 *                                one the species can go at (sim/animals.js gaitOf at one of its speeds), at that speed;
 *                                a dog's at its rig's speed.*. saved: its clips made in the Rig's 🦴 Keys ({ id: clip }).
 *   creaturesOf(world, owner)  the world's animals and dogs placed by the object at that index (alive)
 *   startPreview(world, owner, item, rate) → { item, rate, count, setRate(r), stop() }: each one's anim and speed set,
 *                                its own clock at rate × (a.preview: render/animals.js, render/dogs.js)
 *
 * Pure: no DOM, no three.js (test/animalList.test.js).
 */
import { SPECIES } from '../files/creatures.js';
import { gaitOf } from '../sim/animals.js';
import { rigOf } from '../rig/rigFiles.js';
import { animationGroups, DOG_CLIPS } from '../rig/animations.js';
import { plainName } from './objectNames.js';

/** The rig (of animals.rig.json) that drives a body (library/models/animal.json SPECIES kind; a dog's). */
const BODY_RIG = { ungulate: 'hoofed', fox: 'hoofed', feline: 'parted', squirrel: 'parted', rabbit: 'parted', mouse: 'parted', dog: 'dog' };
/** The clips that are moving ones, not acts: played as a gait (above), not again among the acts. */
const MOVING = new Set(['walk', 'trot', 'canter', 'gallop', 'run', 'bound', 'hop', 'scurry', 'amble', 'slither']);
/** Its states, not moves (dead: its Parameters' Dead). */
const NOT_PLAYED = new Set(['dead']);

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** The gaits a body's rig lists: its phases' and its strides' names (walkStride, strideWalk). */
export function rigGaits(rigId) {
  let R = null;
  try {
    R = rigOf('animals', rigId);
  } catch {
    return [];
  }
  const T = R?.tuning ?? {};
  const out = new Set(Object.keys(T.phases?.value ?? {}));
  for (const k of Object.keys(T)) {
    const m = /^([a-z]+)Stride$/.exec(k) ?? /^stride([A-Z][a-z]*)$/.exec(k);
    if (m) out.add(m[1].toLowerCase());
  }
  return [...out];
}

/** Its idle and acts (its kind's clips, the ones it can do), plainly named. */
const actsOf = (clips, gaitIds) =>
  clips.filter((c) => c.allowed !== false && !gaitIds.has(c.id) && !MOVING.has(c.id) && !NOT_PLAYED.has(c.id)).map((c) => ({ id: c.id, label: c.id === 'stand' ? 'Idle (standing)' : plainName(c.label), gait: false, anim: c.id, speed: 0 }));

/** Its clips saved in the Rig's 🦴 Keys that are none of the above (a move of its own). */
const savedOf = (saved, have) =>
  Object.entries(saved ?? {})
    .filter(([id]) => !have.has(id))
    .map(([id, c]) => ({ id, label: `${plainName(c?.label ?? id)} (its own)`, gait: false, anim: id, speed: 0 }));

export function gaitsOf(ob, saved = null) {
  const p = ob?.params ?? {};
  if (ob?.type === 'dog') {
    const R = (() => {
      try {
        return rigOf('animals', 'dog');
      } catch {
        return null;
      }
    })();
    const gaits = rigGaits('dog')
      .map((g) => ({ id: g, label: cap(g), gait: true, anim: g, speed: R?.tuning?.[`speed.${g}`]?.value ?? 0 }))
      .filter((g) => g.speed > 0)
      .sort((a, b) => a.speed - b.speed);
    const ids = new Set(gaits.map((g) => g.id));
    const acts = actsOf(Object.entries(DOG_CLIPS).map(([id, label]) => ({ id, label })), ids);
    const items = [...gaits, ...acts];
    return { group: 'Dog', items: [...items, ...savedOf(saved, new Set(items.map((i) => i.id)))] };
  }
  if (ob?.type === 'animal') {
    const sp = SPECIES[p.species] ? p.species : 'cat';
    const S = SPECIES[sp];
    const speeds = Object.values(S.gaits ?? {});
    const gaits = [];
    for (const g of rigGaits(BODY_RIG[S.kind])) {
      // (the speed it goes at in that gait: its own by that name, else the first of its speeds that is that gait)
      const v = [S.gaits?.[g], ...speeds].find((x) => Number.isFinite(x) && gaitOf(sp, x) === g);
      if (v != null) gaits.push({ id: g, label: cap(g), gait: true, anim: g, speed: v });
    }
    gaits.sort((a, b) => a.speed - b.speed);
    const ids = new Set(gaits.map((g) => g.id));
    const clips = animationGroups({ kind: 'animal', animal: { species: sp, hunts: !!p.hunts } })[0]?.clips ?? [];
    const items = [...gaits, ...actsOf(clips, ids)];
    return { group: plainName(S.label), items: [...items, ...savedOf(saved, new Set(items.map((i) => i.id)))] };
  }
  return { group: '', items: [] };
}

/** The living animals and dogs the object at index owner placed in the world. */
export function creaturesOf(world, owner) {
  if (!world || !(owner >= 0)) return [];
  return [...(world.animals ?? []), ...(world.dogs ?? [])].filter((c) => c && c.owner === owner && !c.dead);
}

/** Its gait or clip played in place on each of them, at rate × its own speed; stop() gives them back what they had. */
export function startPreview(world, owner, item, rate = 1) {
  const list = creaturesOf(world, owner);
  const had = list.map((c) => ({ c, anim: c.anim, speed: c.speed, preview: c.preview, has: { anim: 'anim' in c, speed: 'speed' in c, preview: 'preview' in c } }));
  const P = {
    item,
    rate,
    count: list.length,
    setRate(r) {
      P.rate = r;
      for (const c of list) if (c.preview) c.preview.rate = r;
    },
    stop() {
      for (const h of had) {
        for (const k of ['anim', 'speed', 'preview']) {
          if (h.has[k]) h.c[k] = h[k];
          else delete h.c[k];
        }
      }
      list.length = 0;
    },
  };
  for (const c of list) {
    c.anim = item.anim;
    c.speed = item.speed;
    c.preview = { rate, t: 0 };
  }
  return P;
}


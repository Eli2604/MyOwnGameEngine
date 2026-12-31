import { SPECIES, footOfSpecies } from '../files/creatures.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { emitSound } from '../ai/perception.js';
import { MAT } from './materials.js';
import { anyFire, fireNear, smokeAt, SMOKE_FLEE, predatorThreat, courageOf, hurtOf } from './fear.js';
import { shoot } from './wounds.js';
import { canShoot, spend, aimPoint, kit } from '../ai/soldier.js';
import { herdThink, foxThink, foxNear } from './herds.js';
import { stepMounts } from './mounts.js';
import { beastFoot, trackFeet, trackHooves, stampBody } from './groundMarks.js';
import { hoofSteps, hoofFeetOf, gaitMoving } from './hoofGait.js';
import TRACKS from '../files/rules/beastTracks.json' with { type: 'json' };
import { shyStep, dryWay } from './waterShy.js';
import { simRandom } from './rng.js';
import { groundAt as lookup } from './ground.js';
import { routeStep } from './nav.js';
import { timeOf } from './clock.js';
import { weatherWind } from './wind.js';
import { airReach, trackStep, readSigns, scentTick, signSkill, TRACKING } from './tracking.js';
import { wake, wildThreat, catAtBay } from './animalLife.js';
import { heelSpot, heelOffset } from './companions.js';
import { ledOffset } from './animalTack.js';
import { linkStep } from './animalLink.js';
/** A creature on its link nosing about (FEAT-481): its kind's clip for it (grazing, its nose down), else standing. */
const LINK_SNIFF = { ungulate: 'graze', rabbit: 'graze', mouse: 'sniff', squirrel: 'sniff', fox: 'graze' };
import { tuned } from '../rig/rigTuning.js';
import { randomInPoly } from '../ai/patrol.js';
import { groundLoadOf } from './groundProps.js';
import { waterSurfaceAt } from './stirrers.js';
import { perchSpot, downSpot, flutterLeap, flutterAt, floatY, PERCH_HOP, BIRD_SWIM } from './birdLife.js';

/** How each kind sleeps (sim/animalLife.js a.asleep): lying down, a snake coiled, a bird on its perch, a rabbit flat. */
const SLEEP_ANIM = { feline: 'lie', ungulate: 'lie', fox: 'lie', snake: 'coil', bird: 'stand', rabbit: 'freeze', mouse: 'freeze', squirrel: 'stand' };

/**
 * Animals (library/models/animal.json): cats and their kin (a house cat, a tiger, a leopard, a lion),
 * squirrels and rabbits, each with its senses, its fears and its day; drawn by render/animals.js.
 *
 *  - Their day: wandering in their range round home, grazing (a rabbit, nose in the grass), eating
 *    sitting up on the haunches (a squirrel), resting (sitting, lying), grooming (a cat, a paw to
 *    its face); a house cat jumps up onto low things (a crate, a wall) and sits there.
 *  - Their senses: sight (a line of sight, ai sees), hearing (w.noises: the footsteps, the voices
 *    of the people; anything loud: a shot, an explosion, a roar scatters them all), and smell with
 *    the wind (smellRange: downwind of a man far, upwind only close; a cat's nose by its species).
 *  - Their fear of people (alertAt: noticed; fleeAt: off): a rabbit sits up with its ears up,
 *    thumps, freezes, then flees zigzagging to cover (under a tree) and freezes there; a squirrel
 *    runs in bounds to the nearest tree (w.trees), darts up the trunk and out along a branch and
 *    sits there till it is calm; a house cat keeps its distance, or hides behind a trunk, crouched,
 *    watching; a big cat not hunting walks off.
 *  - A big cat set to hunt (a.hunts): picks the nearest man, stalks him (low and slow) from
 *    downwind (circling round to where the wind carries his scent to it, so he cannot smell it),
 *    charges from close, pounces and bites: you (w.playerHits) or an agent (sim.ai.damage), held.
 *  - Mice: they keep to the walls and under cover, scurry in darts and freeze between them,
 *    sniff, sit up to wash their faces; frightened, they run for their nest (home) and are gone
 *    into it (a.hidden) till it is quiet.
 *  - Snakes (an adder, a grass snake): they bask stretched out on their warm stones, lie coiled,
 *    slither (a travelling wave down the body, its speed and its sweep with the snake's speed:
 *    slither()); they feel a man's footsteps: they slither off into cover; a viper a man has come
 *    too close to coils, rises and strikes (its bite: you hit and slowed, an agent hurt), but it
 *    never follows him.
 *  - Birds (a crow, a gull, a pigeon, a buzzard): on the ground they walk (a crow hops), peck,
 *    preen; they perch on walls, roofs and branches; they take off, flap, glide, land; a buzzard
 *    soars in circles on the thermals. A flock (the birds of one object) lifts off together at a
 *    shot or a man come close, wheels round and settles again elsewhere (w.flocks).
 *  - Far from you and the camera (w.eye, set by the view) they think less often (LOD below): a
 *    bird in the air glides on along its way between.
 * w.animals: [{ p, home, yaw, species, coat, size, range, hunts, speed, anim, pitch, … }].
 */
const TAU = Math.PI * 2;
const LOUD_DB = 110; // (a shot, a blast, a roar: they all scatter)
const LOUD_KINDS = new Set(['gunshot', 'explosion', 'grenade', 'rocket', 'flashbang', 'eruption', 'crash', 'roar', 'canister', 'catapult']);
/**
 * The animals' own calls (a hind's alarm bark, a flock flushing, a snort, a stag's bellow, an
 * elephant's trumpet, a hoof's thump): heard far (72 dB carries 150 m), but no shot: the herd that
 * gave it is already alarmed (sim/herds.js alarm); the others only look up. Counted as loud they
 * set every herd in the pasture off at each bark, again and again, into the corners.
 */
export const ANIMAL_CALLS = new Set(['bark', 'howl', 'birds', 'snort', 'bellow', 'trumpet', 'thump', 'bleat', 'moo', 'neigh', 'whinny', 'call', 'song', 'squeal', 'grunt', 'hiss', 'caw']);

export const gaitsOf = (species) => (SPECIES[species] ?? SPECIES.cat).gaits;
/**
 * Its gait by its speed: a cat walks, trots, runs (bounds); a squirrel walks or bounds; a rabbit
 * hops or runs; a mouse walks or scurries (quick little steps) or runs (bounds); a snake slithers;
 * a bird walks, hops (a crow) or runs, and past its running speed it flies. A goat (FEAT-215: a species whose
 * gaits name a bound, src/files/rules/goat.json) walks, trots and bounds, and bounds up a slope steeper than its
 * boundUp (a: the animal, its a.upSlope: the rise over the run of its last step, set by move) once past a stroll.
 */
export function gaitOf(species, v, a = null) {
  const S = SPECIES[species] ?? SPECIES.cat;
  const G = S.gaits;
  if (S.kind === 'snake') return v < 0.02 ? 'stand' : 'slither';
  if (v < 0.08) return 'stand';
  if (S.kind === 'bird') return v > G.run * 1.2 ? 'fly' : v < (G.walk + G.trot) / 2 ? 'walk' : S.hops ? 'hop' : 'run';
  if (S.kind === 'mouse') return v < (G.walk + G.trot) / 2 ? 'walk' : v < (G.trot + G.run) / 2 ? 'scurry' : 'run';
  if (S.kind === 'rabbit') return v < (G.trot + G.run) / 2 ? 'hop' : 'run';
  if (S.kind === 'squirrel') return v < (G.walk + G.trot) / 2 ? 'walk' : 'bound';
  // an elephant walks and ambles (never trots, never gallops)
  if (S.body === 'elephant') return v < (G.walk + G.run) / 2 ? 'walk' : 'amble';
  // a goat: walk, trot, bound (and a bound up a steep slope)
  if (G.bound) {
    if (S.boundUp > 0 && (a?.upSlope ?? 0) > S.boundUp && v > G.walk * 0.6) return 'bound';
    return v < (G.walk + G.trot) / 2 ? 'walk' : v < (G.trot + G.bound) / 2 ? 'trot' : 'bound';
  }
  // the hoofed and the fox: walk, trot, canter, gallop
  if (G.canter) return v < (G.walk + G.trot) / 2 ? 'walk' : v < (G.trot + G.canter) / 2 ? 'trot' : v < (G.canter + G.run) / 2 ? 'canter' : 'gallop';
  return v < (G.walk + G.trot) / 2 ? 'walk' : v < (G.trot + G.run) / 2 ? 'trot' : 'run';
}

/**
 * How often an animal thinks by how far it is from the nearest eye (you, the camera): every step
 * near, every 2nd, 4th, 8th, 16th step farther off (its time saved up for when it does). No eye
 * (a test, a world nobody looks at): every step.
 */
export const LOD = [[30, 1], [60, 2], [100, 4], [160, 8], [Infinity, 16]];
export const lodOf = (d) => LOD.find(([r]) => d < r)[1];

/** Every step: each animal's senses, fears and acts (far ones less often). */
export function stepAnimals(sim, dt) {
  const w = sim.world;
  if (!w.animals?.length) return;
  const eyes = eyesOf(sim);
  // (the scent people leave, for a big cat on the hunt to follow: once a step, the dogs' too; sim/tracking.js)
  if (w.animals.some((a) => a.hunts && !a.dead)) scentTick(sim, dt);
  // (their feet after the mounted have moved too: a hoof's print where it is drawn, sim/hoofGait.js)
  const stepped = [];
  for (const a of w.animals) {
    if (a.dead) continue;
    // (afloat in a gravity zone: sim/zoneBodies.js has it; in a time zone its own step, held in stasis: sim/timeZones.js)
    if (a.zoneFloat || (a.timeRate !== undefined && a.timeRate < 0.02)) continue;
    a.lodDt = (a.lodDt ?? 0) + (a.timeRate === undefined ? dt : dt * a.timeRate);
    if (eyes.length) {
      let d = Infinity;
      for (const e of eyes) d = Math.min(d, Math.hypot(e[0] - a.p[0], e[1] - a.p[1], e[2] - a.p[2]));
      a.lod = lodOf(d);
      a.lodN = (a.lodN ?? 0) + 1;
      if (a.lodN < a.lod && !a.leap && !a.strike) {
        // (not its turn: a bird in the air glides on along its way)
        if (a.air && a.vel) for (let k = 0; k < 3; k++) a.p[k] += a.vel[k] * dt;
        continue;
      }
    } else a.lod = 1;
    const step = Math.min(a.lodDt, 0.5);
    a.lodDt = 0;
    a.lodN = 0;
    a.t = (a.t ?? 0) + step;
    think(sim, a, step);
    stepped.push(a, step);
    // lying animals leave a body trail
    const S = SPECIES[a.species];
    if (S && !a.air && !a.tree && a.anim === 'lie') {
      const size = a.size ?? 1;
      stampBody(w, { x: a.p[0], y: a.p[1], z: a.p[2], yaw: a.yaw ?? 0, weight: S.kg * size ** 3, len: (S.length ?? S.shoulder * 2) * 0.6 * size, wid: S.shoulder * 0.4 * size });
    }
  }
  // the mounted: knights on their horses, a king in his elephant's howdah (sim/mounts.js), every step
  stepMounts(sim, dt);
  for (let i = 0; i < stepped.length; i += 2) stepFeet(w, stepped[i], stepped[i + 1]);
}

/**
 * An animal's feet over its step: its own bare paw or hoof on soft ground and in snow (sim/groundMarks.js,
 * sim/snow.js). A hoofed one (sim/hoofGait.js): its stride's phase moved on (the one drawn) and a print where each
 * hoof lands as it lands; the others each foot a stride apart (trackFeet).
 */
function stepFeet(w, a, step) {
  if (a.dead) return;
  {
    const hoofed = !!hoofFeetOf(a.species), gait = gaitOf(a.species, a.speed ?? 0, a);
    const downs = hoofed ? hoofSteps(a, a.species, gait, a.speed ?? 0, step, gaitMoving(gait, a.anim ?? 'stand')) : null;
    // its feet: its own bare paw or hoof on soft ground and in snow (sim/groundMarks.js, sim/snow.js): its
    // foot's length and width and its weight (kg × size³) set the print's size and depth (cats and up;
    // no mice, snakes or birds)
    const S = SPECIES[a.species];
    const isBird = S?.kind === 'bird';
    if (S && (isBird ? S.kg >= 0.05 : S.kg >= 1) && !a.air && !a.tree && S.kind !== 'snake') {
      const size = a.size ?? 1;
      const legs = isBird ? 2 : 4;
      const foot = isBird ? beastFoot({ sole: 'paw', L: S.shoulder * 0.09, W: S.shoulder * 0.06, size }) : beastFoot(footOfSpecies(S, size));
      // (FEAT-278: four-legged, each foot its own print in the walk's order, fore and hind along its
      // body, files/rules/beastTracks.json; a bird left and right)
      const T = isBird ? TRACKS.biped : TRACKS.quadruped, sh = S.shoulder * size;
      const gauge = sh * T.gauge;
      const pace = isBird ? Math.max(TRACKS.minStep, sh * T.pace) : Math.max(TRACKS.minStep, (sh * T.stride) / T.order.length);
      // (FEAT-246: what it carries goes into its hooves too: its riders, the king's men in a howdah)
      let carried = 0;
      for (const r of a.riders ?? []) if (r && !r.dead && r.mount === a) carried += r.kg ?? 80;
      // (FEAT-258: a cart hitched to it, sim/groundProps.js: its shafts' weight on it, its rolling resistance pulled through its hooves)
      const H = groundLoadOf(a, w.time ?? 0);
      const o = { by: a.species, src: a, weight: S.kg * size ** 3 + carried, legs, foot, gauge, pace, along: isBird ? 0 : sh * T.along, order: isBird ? null : T.order, load: H.load, traction: H.traction / 2 };
      // (FEAT-323: a hoofed one's under each hoof as it lands, where it is drawn)
      if (downs) trackHooves(w, a, step, downs, o);
      else trackFeet(w, a, step, o);
    } else if (hoofed) a.pawAt = [a.p[0], a.p[1], a.p[2]];
  }
}

/** The eyes on the world: you (walking) and the camera (w.eye, from the view). */
function eyesOf(sim) {
  const out = [];
  const pl = sim.ai?.player;
  if (pl?.p) out.push(pl.p);
  if (sim.world.eye) out.push(sim.world.eye);
  return out;
}

/** The people: the soldiers and guards, and you. */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar) out.push(e);
  const pl = sim.ai?.player;
  if (pl) out.push(pl.ref ?? Object.assign(pl, { isPlayer: true }));
  return out;
}

const windOf = (sim) => {
  const v = weatherWind(sim.weather);
  return [v[0], v[2]];
};

/**
 * How far an animal smells a man from: downwind of him far, upwind only close (the tracking core's scent in the
 * air, sim/tracking.js airReach, as a dog's; × its species' nose).
 */
export function smellRange(a, man, wind = [0, 0]) {
  const S = SPECIES[a.species] ?? SPECIES.cat;
  return S.nose * airReach(a, man, wind);
}

/** The nearest man it senses: { man, d, how: 'sight' | 'smell' | 'hearing' }, or null. */
export function sense(sim, a) {
  const w = sim.world;
  const S = SPECIES[a.species] ?? SPECIES.cat;
  const wind = windOf(sim);
  const eye = a.p[1] + S.shoulder * 1.1;
  let best = null;
  for (const m of people(sim)) {
    const dist = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2]);
    let how = null;
    if (dist < smellRange(a, m, wind)) how = 'smell';
    else if (dist < S.sight && sim.ai?.sees?.([a.p[0], eye, a.p[2]], [m.p[0], m.p[1] + 1.2, m.p[2]], S.sight)) how = 'sight';
    if (how && (!best || dist < best.d)) best = { man: m, d: dist, how };
  }
  // what it hears: people's noises (footsteps, voices) within its hearing's reach of them
  if (!best)
    for (const n of w.noises ?? []) {
      if ((w.time ?? 0) - n.time > 1 || isBeast(w, n.source)) continue;
      const dist = Math.hypot(n.p[0] - a.p[0], n.p[2] - a.p[2]);
      if (dist < (n.loud ?? 10) * S.hear * 0.6) {
        const man = n.source && typeof n.source === 'object' && n.source.p ? n.source : { p: n.p.slice() };
        best = { man, d: Math.hypot(man.p[0] - a.p[0], man.p[2] - a.p[2]), how: 'hearing' };
        break;
      }
    }
  return best;
}
/** What it senses, looked at again at most five times a second (its sight lines are the costly part). */
function senseNow(sim, a) {
  const now = sim.world.time ?? 0;
  if (a.senseT != null && now >= a.senseT && now - a.senseT < 0.2) return a.sensed;
  a.senseT = now;
  return (a.sensed = sense(sim, a));
}
const isBeast = (w, s) => !!s && typeof s === 'object' && (!!s.species || (w.dogs ?? []).includes(s));

/**
 * Fire or smoke near it (sim/fear.js), looked at five times a second: { p (what it flees from),
 * calm (s it stays away after) } or null. A fire within its fleeing distance (at least 8 m; a big
 * cat's 15 m), smoke thick enough round its head (it flees from upwind of it: the fire is there,
 * or else back along the wind).
 */
export function envNow(sim, a, S) {
  const now = sim.world.time ?? 0;
  if (a.envT != null && now >= a.envT && now - a.envT < 0.2) return a.env;
  a.envT = now;
  a.env = null;
  if (!anyFire(sim) && !((sim.stats?.smoke ?? 0) > 0)) return null;
  const f = fireNear(sim, a.p, Math.max(8, Math.min(S.fleeAt ?? 8, 15)));
  if (f) return (a.env = { p: f.p, calm: S.calm, kind: 'fire' });
  if (smokeAt(sim, a.p, (S.shoulder ?? 0.2) + 0.3) > SMOKE_FLEE) {
    const W = windOf(sim);
    const U = Math.hypot(W[0], W[1]);
    const up = U > 0.3 ? [a.p[0] - (W[0] / U) * 6, a.p[1], a.p[2] - (W[1] / U) * 6] : [a.p[0] + Math.sin(a.yaw ?? 0) * 3, a.p[1], a.p[2] + Math.cos(a.yaw ?? 0) * 3];
    return (a.env = { p: up, calm: S.calm * 0.7, kind: 'smoke' });
  }
  return null;
}

/** A loud noise near enough (a shot, an explosion, a roar): where it was, or null. */
function loudNoise(sim, a) {
  const w = sim.world;
  let best = null;
  for (const n of w.noises ?? []) {
    if ((w.time ?? 0) - n.time > 0.5 || n.source === a) continue;
    if (ANIMAL_CALLS.has(n.kind)) continue;
    if (!((n.dB ?? 0) >= LOUD_DB || LOUD_KINDS.has(n.kind) || (n.loud ?? 0) >= 120)) continue;
    const dist = Math.hypot(n.p[0] - a.p[0], n.p[2] - a.p[2]);
    if (dist < Math.min(Math.max(n.loud ?? 0, 40), 300) && (!best || dist < best.d)) best = { p: n.p, d: dist };
  }
  return best;
}

/** Frightened of what is at `from`: it flees (each its own way) till `calm` seconds after. */
function scare(a, from, now, calm) {
  if (!a.fear) a.fear = { since: now };
  a.fear.from = from.slice();
  a.fear.until = Math.max(a.fear.until ?? 0, now + calm);
  a.alert = null;
  a.act = null;
}

function think(sim, a, dt) {
  const w = sim.world;
  const S = SPECIES[a.species] ?? SPECIES.cat;
  const now = w.time ?? 0;
  if (!a.grounded) {
    // (on the ground where it was placed)
    const fy = sim.ai?.floorAt?.(a.p[0], a.p[2], a.p[1] + (S.kind === 'mouse' ? 0.6 : 2.5)); // (a mouse set down indoors: the floor under it, not the roof)
    if (fy != null) a.p[1] = fy;
    a.grounded = true;
  }
  if (a.rider) return; // (a horse ridden: its rider has the reins, ai/riding.js rideHorse)
  a.speed = 0;
  a.upSlope = 0;
  a.pitch = 0;
  a.anim = 'stand';
  a.hidden = false;
  // its day and year (sim/animalLife.js): gone for the winter (hibernating, migrated) or a bat in its
  // roost; asleep, its senses dulled: a man close, a bang, a fire or a wound wakes it
  if (a.dormant) return void (a.hidden = true);
  // a horse in a cart's shafts (sim/groundProps.js, FEAT-258): its round at a walk, whatever else goes on
  if (a.drive?.route?.length) return driveStep(sim, a, S, dt);
  if (a.asleep && !a.air && !a.tree && !a.leap && !a.charge) {
    const t = senseNow(sim, a);
    if (loudNoise(sim, a) || (t && t.d < (S.alertAt ?? 10) * 0.4) || envNow(sim, a, S) || (a.hurtT ?? -9) > now - 2 || (a.herdKey && (w.herds?.[a.herdKey]?.alarm?.until ?? 0) > now) || (S.kind === 'ungulate' && wildThreat(sim, a, S))) wake(a, now);
    else return void (a.anim = SLEEP_ANIM[S.kind] ?? 'lie');
  }
  // a man's companion (sim/companions.js): at his heel wherever he goes
  if (a.handler) return a.leap ? leapStep(sim, a, S, dt) : followStep(sim, a, S, dt);
  if (S.kind === 'bird') {
    birdThink(sim, a, S, dt);
    // (a mallard on water: afloat, WP-BIRDS3)
    if (S.swims) floatOn(sim, a);
    return;
  }
  if (S.kind === 'snake') return snakeThink(sim, a, S, dt);
  if (S.kind === 'ungulate') return herdThink(sim, a, S, dt); // (deer, boar, horses, cattle, sheep: sim/herds.js)
  if (S.kind === 'fox') return foxThink(sim, a, S, dt);
  if (a.leap) return leapStep(sim, a, S, dt);
  if (a.tree) return treeStep(sim, a, S, dt);
  if (catAtBay(sim, a)) return; // (a dog at it: at bay, arched, hissing: sim/animalLife.js)
  if (a.hunts && huntThink(sim, a, S, dt)) return;
  const t = senseNow(sim, a);
  const boom = !a.hunts ? loudNoise(sim, a) : null;
  if (boom) scare(a, boom.p, now, S.calm * 1.5);
  // fire and smoke (sim/fear.js): fled as a man is, and kept from till it is out
  const env = envNow(sim, a, S);
  if (env) scare(a, env.p, now, env.calm);
  // a fox near a mouse or a rabbit (one stalking it is seen only close: sim/herds.js foxNear)
  const fox = S.kind === 'mouse' || S.kind === 'rabbit' ? foxNear(sim, a, S) : null;
  if (fox) scare(a, fox.p, now, S.calm * 0.6);
  if (t) {
    a.seen = { p: t.man.p.slice(), t: now };
    if (t.d < S.fleeAt || (a.fear && t.d < S.alertAt)) scare(a, t.man.p, now, S.calm);
    else if (t.d < S.alertAt && !a.fear) {
      if (!a.alert) a.alert = { start: now };
      a.alert.until = now + 4;
      a.alert.man = t.man;
    }
  }
  if (a.fear && now < a.fear.until) return flee(sim, a, S, dt, t);
  a.fear = null;
  if (a.alert && now < a.alert.until) return alertStep(sim, a, S, dt);
  a.alert = null;
  idle(sim, a, S, dt);
}

/** It has noticed a man, not yet close: a rabbit sits up ears up, thumps, freezes; a squirrel sits up flicking its tail; a cat crouches, watching. */
function alertStep(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const m = a.alert.man;
  const k = now - a.alert.start;
  if (S.kind !== 'rabbit' || k < 0.8) a.yaw = turnTo(a.yaw, Math.atan2(m.p[0] - a.p[0], m.p[2] - a.p[2]), dt * 4);
  if (S.kind === 'rabbit') {
    if (k < 0.9) a.anim = 'sitUp';
    else if (k < 1.5) {
      a.anim = 'thump';
      if (!a.alert.thumped) {
        a.alert.thumped = true;
        emitSound(w, { pos: a.p.slice(), loudness_dB: 62, kind: 'thump', source: a });
      }
    } else a.anim = 'freeze';
  } else if (S.kind === 'squirrel') a.anim = 'sitUp';
  else if (S.kind === 'mouse') a.anim = 'freeze';
  else a.anim = a.species === 'cat' ? 'crouch' : 'stand';
  a.flick = true;
}

/** Fleeing: each its own way (S.flee). */
function flee(sim, a, S, dt, t) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = a.fear;
  const from = F.from;
  const dx = a.p[0] - from[0], dz = a.p[2] - from[2];
  const dist = Math.hypot(dx, dz) || 1e-3;
  const away = [dx / dist, dz / dist];
  const run = S.gaits.run * (a.size ?? 1);
  if (S.flee === 'nest') return mouseFlee(sim, a, S, dt, t, away);
  if (S.flee === 'tree' && F.tree !== false) {
    // a squirrel: to the nearest tree, and up it
    if (F.tree === undefined) F.tree = nearestTree(w, a.p, 30) ?? false;
    if (F.tree) {
      const T = F.tree;
      const side = horiz(a.p[0] - T.axis[0], a.p[2] - T.axis[1]);
      const base = [T.axis[0] + side[0] * (T.r + 0.05), a.p[1], T.axis[1] + side[1] * (T.r + 0.05)];
      if (Math.hypot(base[0] - a.p[0], base[2] - a.p[2]) > 0.15) {
        move(sim, a, base, run, dt, S);
        a.anim = 'move';
        if (a.speed < 0.05) F.stuck = (F.stuck ?? 0) + dt;
        if ((F.stuck ?? 0) > 3) F.tree = false;
        return;
      }
      a.tree = { ...T, side, phase: 'up', ground: a.p[1] };
      return treeStep(sim, a, S, dt);
    }
  }
  if (S.flee === 'cover' || S.flee === 'tree' || S.flee === 'hide') {
    // to cover: behind a trunk, on its far side from the man; a rabbit zigzags there
    if (F.cover === undefined || (F.hidden && t && t.d < 4)) {
      F.cover = coverFrom(w, a.p, from, S.flee === 'hide' ? 12 : 40, F.hidden ? F.cover : null) ?? (S.flee === 'hide' ? null : [a.p[0] + away[0] * 25, a.p[1], a.p[2] + away[1] * 25]);
      F.hidden = false;
      // (not all on the very same spot)
      if (F.cover) F.cover = [F.cover[0] + ((a.seed ?? 0.5) - 0.5) * 0.9, F.cover[1], F.cover[2] + (((a.seed ?? 0.5) * 7) % 1 - 0.5) * 0.9];
    }
    if (F.cover) {
      const cx = F.cover[0] - a.p[0], cz = F.cover[2] - a.p[2], L = Math.hypot(cx, cz);
      if (L < 0.7 || F.hidden) {
        F.hidden = true;
        a.yaw = turnTo(a.yaw, Math.atan2(-away[0], -away[1]), dt * 3);
        a.anim = S.kind === 'rabbit' ? 'freeze' : S.kind === 'squirrel' ? 'sitUp' : S.kind === 'snake' ? 'coil' : 'crouch';
        if (t && t.d < S.alertAt) F.until = Math.max(F.until, now + S.calm * 0.5);
        return;
      }
      let ang = Math.atan2(cx, cz);
      if (S.kind === 'rabbit' && L > 2.5) {
        if (now >= (a.zigT ?? 0)) {
          a.zig = -(a.zig || 1);
          a.zigT = now + 0.3 + 0.35 * simRandom();
        }
        ang += a.zig * 0.6;
      }
      const sp = S.flee === 'hide' && dist > S.fleeAt ? S.gaits.trot : run;
      move(sim, a, [a.p[0] + Math.sin(ang) * Math.min(2, L), a.p[1], a.p[2] + Math.cos(ang) * Math.min(2, L)], sp, dt, S);
      a.anim = 'move';
      if (a.speed < 0.05) F.stuck = (F.stuck ?? 0) + dt;
      if ((F.stuck ?? 0) > 2) (F.cover = [a.p[0] + away[0] * 15, a.p[1], a.p[2] + away[1] * 15]), (F.stuck = 0);
      return;
    }
  }
  // away from it, to a safe distance; then it watches (a cat crouched)
  const keep = S.flee === 'hide' ? S.alertAt * 0.9 : S.alertAt * 1.5;
  if (dist < keep) {
    move(sim, a, [a.p[0] + away[0] * 2, a.p[1], a.p[2] + away[1] * 2], dist < S.fleeAt ? run * 0.7 : S.gaits.trot, dt, S);
    a.anim = 'move';
  } else {
    a.yaw = turnTo(a.yaw, Math.atan2(-away[0], -away[1]), dt * 3);
    a.anim = a.species === 'cat' ? 'crouch' : 'stand';
    a.flick = true;
  }
}

/** Its day, unafraid: wander, graze, eat, rest, groom; a house cat up onto something low. */
function idle(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.flick = false;
  if (!a.act || now >= a.act.until) a.act = nextAct(sim, a, S, now);
  const A = a.act;
  if (A.goal) {
    const dd = Math.hypot(A.goal[0] - a.p[0], A.goal[2] - a.p[2]);
    if (dd > (S.kind === 'mouse' ? 0.08 : 0.25) && !(A.kind === 'up' && Math.abs(A.goal[1] - a.p[1]) < 0.1 && dd < 0.6)) {
      // (a mouse in darts: a dash, then frozen still a moment, sniffing)
      if (S.kind === 'mouse' && dart(a, now)) {
        a.anim = 'freeze';
        return;
      }
      move(sim, a, A.goal, A.speed, dt, S);
      a.anim = S.kind === 'rabbit' && A.kind === 'graze' ? 'move' : 'move';
      if (a.speed < 0.02) A.stuck = (A.stuck ?? 0) + dt;
      if ((A.stuck ?? 0) > 2) A.goal = null;
      return;
    }
    A.goal = null;
    A.until = Math.min(A.until, now + (A.then ? A.stay ?? 6 : 0.5));
  }
  a.anim = A.then ?? 'stand';
  if (A.then === 'hide') a.hidden = true;
  if (A.then === 'stand' || A.then === 'sit') a.flick = Math.sin(a.t * 0.7 + (a.seed ?? 0) * 9) > 0.6;
}

/**
 * A man's companion following him (a.handler, a.heelSide: sim/companions.js): to its spot at his side
 * (further out for a big beast: heelOffset) at a pace for how far off it is (closing the gap: a walk
 * beside him, its run to catch up; a bird flies to catch up), round what is in its way (move); there,
 * it faces his way, and a cat sits when he has stood a moment. By him where he fell, if he is dead. A horse he leads by
 * its reins (sim/animalTack.js ledOffset, WP-TACKREINS) walks at his shoulder, its reins in his hand.
 */
export function followStep(sim, a, S, dt) {
  const h = a.handler;
  a.flick = false;
  if (h.dead) {
    a.anim = S.kind === 'feline' ? 'sit' : 'stand';
    return;
  }
  // (on a lead from his hand, or running free about him: its link to him, FEAT-481 sim/animalLink.js; a bird flies to him)
  if (a.link && S.kind !== 'bird' && linkStep(sim, a, dt, { move: (g, s) => ((a.anim = 'move'), move(sim, a, g, s, dt, S)), gaits: { walk: S.gaits.walk, trot: S.gaits.trot ?? S.gaits.walk * 2, run: S.gaits.run }, anim: (k) => (a.anim = k === 'walk' ? 'move' : k === 'sniff' ? LINK_SNIFF[S.kind] ?? 'stand' : k === 'sit' && S.kind !== 'feline' && S.kind !== 'fox' ? 'stand' : k) })) return;
  const O = ledOffset(a) ?? heelOffset(a.species);
  const want = heelSpot(h, O.side ?? a.heelSide, O.lat, O.back);
  const dd = Math.hypot(want[0] - a.p[0], want[2] - a.p[2]);
  const G = S.gaits;
  if (dd > 0.35) {
    const top = S.kind === 'bird' && dd > 6 ? Math.max(G.run, S.fly ?? 0) : G.run;
    move(sim, a, want, Math.min(top, Math.max(G.walk * 0.6, dd * 2.5)), dt, S);
    a.anim = 'move';
    a.heelStill = 0;
    return;
  }
  a.yaw = turnTo(a.yaw ?? 0, h.yaw ?? 0, dt * 4);
  a.heelStill = (a.heelStill ?? 0) + dt;
  a.anim = S.kind === 'feline' && a.heelStill > 1.5 && !h.moving ? 'sit' : 'stand';
}

/** Its round with a cart: on to each point of drive.route in turn (in the world: [x, z]), at drive.speed. */
function driveStep(sim, a, S, dt) {
  const D = a.drive;
  D.k = (D.k ?? 0) % D.route.length;
  let q = D.route[D.k];
  if (Math.hypot(q[0] - a.p[0], q[1] - a.p[2]) < (D.reach ?? 1.5)) (D.k = (D.k + 1) % D.route.length), (q = D.route[D.k]);
  move(sim, a, [q[0], a.p[1], q[1]], D.speed ?? S.gaits.walk, dt, S);
  a.anim = 'move';
}

function nextAct(sim, a, S, now) {
  const R = simRandom();
  const home = a.home ?? a.p;
  const range = a.range ?? 12;
  // (a water-shy one: a goal with a dry way to it, sim/waterShy.js; none in a few tries: where it is)
  const dry = (pick) => {
    if (S.waterShy == null) return pick();
    for (let k = 0; k < 5; k++) {
      const g = pick();
      if (dryWay(sim, a.p, g, S.waterShy * (a.size ?? 1))) return g;
    }
    return a.p.slice();
  };
  const roam = () =>
    dry(() => {
      // (its home a place in the world: a spot in its outline, ai/placeAreas.js)
      if (a.homeArea?.length >= 3) {
        const [x, z] = randomInPoly(a.homeArea, simRandom);
        return [x, a.p[1], z];
      }
      const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * range;
      return [home[0] + Math.cos(ang) * r, a.p[1], home[2] + Math.sin(ang) * r];
    });
  const near = (r) =>
    dry(() => {
      const ang = simRandom() * TAU;
      return [a.p[0] + Math.cos(ang) * r, a.p[1], a.p[2] + Math.sin(ang) * r];
    });
  const G = S.gaits;
  if (S.kind === 'mouse') {
    // along the walls (or under something), in darts; nosing about; washing its face; back into its nest a while
    if (R < 0.45) return { kind: 'scurry', goal: wallSpot(sim, a, Math.max(1.5, range)) ?? near(0.5 + simRandom() * 2), speed: simRandom() < 0.5 ? G.run * 0.7 : G.trot, then: 'sniff', stay: 1 + simRandom() * 2.5, until: now + 20 };
    if (R < 0.65) return { kind: 'forage', goal: near(0.2 + simRandom() * 0.8), speed: G.walk, then: 'graze', stay: 2 + simRandom() * 4, until: now + 15 };
    if (R < 0.78) return { kind: 'groom', then: 'groom', until: now + 2 + simRandom() * 3 };
    if (R < 0.9) return { kind: 'nest', goal: home.slice(), speed: G.trot, then: 'hide', stay: 6 + simRandom() * 14, until: now + 40 };
    return { kind: 'still', then: 'freeze', until: now + 0.8 + simRandom() * 1.5 };
  }
  if (S.kind === 'rabbit') {
    if (R < 0.5) return { kind: 'graze', goal: near(0.6 + simRandom() * 1.5), speed: G.walk, then: 'graze', stay: 4 + simRandom() * 6, until: now + 30 };
    if (R < 0.75) return { kind: 'hop', goal: roam(), speed: G.trot, then: 'sitUp', stay: 2, until: now + 30 };
    if (R < 0.9) return { kind: 'look', then: 'sitUp', until: now + 2 + simRandom() * 3 };
    return { kind: 'rest', then: 'lie', until: now + 6 + simRandom() * 8 };
  }
  if (S.kind === 'squirrel') {
    if (R < 0.45) return { kind: 'forage', goal: near(1 + simRandom() * 4), speed: G.trot, then: 'graze', stay: 2 + simRandom() * 3, until: now + 20 };
    if (R < 0.6) return { kind: 'roam', goal: roam(), speed: G.trot, then: 'sitUp', stay: 2, until: now + 30 };
    return { kind: 'eat', then: 'sitUp', until: now + 3 + simRandom() * 5 };
  }
  // the cats
  if (a.species === 'cat' && R < 0.12) {
    const up = highSpot(sim, a, S);
    if (up) return { kind: 'up', goal: up, speed: G.walk, then: simRandom() < 0.5 ? 'sit' : 'lie', stay: 10 + simRandom() * 15, until: now + 40 };
  }
  if (R < 0.45) return { kind: 'roam', goal: roam(), speed: G.walk * (a.size ?? 1), then: 'stand', stay: 2, until: now + 60 };
  if (R < 0.6) return { kind: 'sit', then: 'sit', until: now + 5 + simRandom() * 8 };
  if (R < 0.8) return { kind: 'rest', then: 'lie', until: now + 10 + simRandom() * 15 };
  return { kind: 'groom', then: 'groom', until: now + 4 + simRandom() * 6 };
}

/** Somewhere low and solid near a cat it can jump up onto (a crate, a wall's top): its top, or null. */
function highSpot(sim, a, S) {
  const fl = sim.ai?.floorAt;
  if (!fl) return null;
  let best = null;
  for (let k = 0; k < 24; k++) {
    const ang = simRandom() * TAU, r = 1 + simRandom() * 7;
    const x = a.p[0] + Math.cos(ang) * r, z = a.p[2] + Math.sin(ang) * r;
    const fy = fl.call(sim.ai, x, z, a.p[1] + S.jump + 0.2);
    if (fy == null) continue;
    const up = fy - a.p[1];
    if (up > 0.3 && up <= S.jump && !sim.ai.solidAt?.(x, fy + 0.1, z) && (!best || up > best[1] - a.p[1])) best = [x, fy, z];
  }
  return best;
}

/** The trees near p: the nearest one's trunk (its axis x, z, its foot, radius) and a branch to sit on. */
export function nearestTree(w, p, maxD = 30) {
  let best = null;
  for (const t of w.trees ?? []) {
    if (t.burnt || !t.segs?.length || t.kind === 'shrub') continue;
    const trunk = t.segs.filter((s) => s.trunk);
    const foot = (trunk.length ? trunk : t.segs).reduce((m, s) => (s.a[1] < m.a[1] ? s : m));
    const d = Math.hypot(foot.a[0] - p[0], foot.a[2] - p[2]);
    if (d > maxD || (best && d > best.d)) continue;
    const axis = [foot.a[0], foot.a[2]];
    const base = foot.a[1];
    const top = Math.max(...(trunk.length ? trunk : t.segs).map((s) => s.b[1]));
    if (top - base < 2.5 || Math.abs(base - p[1]) > 1.5) continue; // (a tree to climb: a trunk, and its foot where it is)
    // a branch off the trunk, 1.8..6 m up, more along than up: out along it a little
    let branch = null;
    for (const s of t.segs) {
      if (s.trunk) continue;
      const h = Math.min(s.a[1], s.b[1]) - base;
      const run = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
      if (h < 1.8 || h > 6 || run < Math.abs(s.b[1] - s.a[1]) * 0.6 || Math.hypot(s.a[0] - axis[0], s.a[2] - axis[1]) > 0.6) continue;
      if (!branch || s.a[1] < branch.a[1]) branch = s;
    }
    const perch = branch ? [branch.a[0] + (branch.b[0] - branch.a[0]) * 0.4, branch.a[1] + (branch.b[1] - branch.a[1]) * 0.4 + branch.r, branch.a[2] + (branch.b[2] - branch.a[2]) * 0.4] : null;
    best = { tree: t, d, axis, base, r: foot.r ?? 0.2, climbTo: branch ? branch.a[1] + branch.r : Math.min(base + 3.2, top - 0.3), perch };
  }
  return best;
}

/** Behind cover from `from`: a trunk within maxD not towards the man, the spot on its far side; or null. */
function coverFrom(w, p, from, maxD, not) {
  let best = null;
  const dMan = Math.hypot(p[0] - from[0], p[2] - from[2]);
  for (const t of w.trees ?? []) {
    if (!t.segs?.length) continue;
    const foot = t.segs.reduce((m, s) => (s.a[1] < m.a[1] ? s : m));
    const x = foot.a[0], z = foot.a[2];
    const d = Math.hypot(x - p[0], z - p[2]);
    if (d > maxD || Math.hypot(x - from[0], z - from[2]) < Math.max(4, dMan * 0.8)) continue;
    const aw = horiz(x - from[0], z - from[2]);
    const spot = [x + aw[0] * ((foot.r ?? 0.2) + 0.4), p[1], z + aw[1] * ((foot.r ?? 0.2) + 0.4)];
    if (not && Math.hypot(spot[0] - not[0], spot[2] - not[2]) < 1) continue;
    if (!best || d < best.d) best = { spot, d };
  }
  return best?.spot ?? null;
}

/** Up a tree (a squirrel): up the trunk, out along the branch, sitting there till calm; then down head first. */
function treeStep(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = a.tree;
  const climb = 2.4;
  a.yaw = Math.atan2(-T.side[0], -T.side[1]);
  const t = senseNow(sim, a);
  if (t && t.d < S.alertAt) a.calmAt = now + S.calm;
  if (loudNoise(sim, a)) a.calmAt = now + S.calm * 1.5;
  if (envNow(sim, a, S)) a.calmAt = Math.max(a.calmAt ?? 0, now + S.calm);
  a.fear = null;
  switch (T.phase) {
    case 'up': {
      a.p = [T.axis[0] + T.side[0] * (T.r + 0.05), Math.min(T.climbTo, a.p[1] + climb * dt), T.axis[1] + T.side[1] * (T.r + 0.05)];
      a.pitch = -Math.PI / 2;
      a.speed = climb;
      a.anim = 'climb';
      if (a.p[1] >= T.climbTo - 1e-3) T.phase = T.perch ? 'out' : 'cling';
      a.calmAt = Math.max(a.calmAt ?? 0, now + S.calm);
      return;
    }
    case 'out': {
      const P = T.perch;
      const dx = P[0] - a.p[0], dy = P[1] - a.p[1], dz = P[2] - a.p[2], L = Math.hypot(dx, dy, dz);
      const s = Math.min(L, 1.2 * dt);
      if (L > 0.02) {
        a.p = [a.p[0] + (dx / L) * s, a.p[1] + (dy / L) * s, a.p[2] + (dz / L) * s];
        a.yaw = Math.atan2(dx, dz);
        a.speed = 1.2;
        a.anim = 'move';
      } else T.phase = 'perch';
      return;
    }
    case 'perch':
    case 'cling': {
      if (T.phase === 'perch') a.yaw = Math.atan2(a.p[0] - T.axis[0], a.p[2] - T.axis[1]) + Math.PI * 0.5;
      else a.pitch = -Math.PI / 2;
      a.anim = T.phase === 'perch' ? 'sitUp' : 'cling';
      a.flick = true;
      if (now > (a.calmAt ?? 0)) T.phase = T.phase === 'perch' ? 'back' : 'down';
      return;
    }
    case 'back': {
      const q = [T.axis[0] + T.side[0] * (T.r + 0.05), T.climbTo, T.axis[1] + T.side[1] * (T.r + 0.05)];
      const dx = q[0] - a.p[0], dy = q[1] - a.p[1], dz = q[2] - a.p[2], L = Math.hypot(dx, dy, dz);
      if (L > 0.02) {
        const s = Math.min(L, 1.2 * dt);
        a.p = [a.p[0] + (dx / L) * s, a.p[1] + (dy / L) * s, a.p[2] + (dz / L) * s];
        a.yaw = Math.atan2(dx, dz);
        a.speed = 1.2;
        a.anim = 'move';
      } else T.phase = 'down';
      return;
    }
    case 'down': {
      a.p = [a.p[0], Math.max(T.ground, a.p[1] - climb * 0.7 * dt), a.p[2]];
      a.pitch = Math.PI / 2;
      a.speed = climb * 0.7;
      a.anim = 'climbDown';
      if (a.p[1] <= T.ground + 1e-3) {
        a.tree = null;
        a.yaw = Math.atan2(T.side[0], T.side[1]);
        a.act = null;
      }
      return;
    }
  }
}

/** A leap: up onto something (a cat), down off it, or a pounce (the big cats): along an arc. */
function leapStep(sim, a, S, dt) {
  const L = a.leap;
  L.t += dt;
  const f = Math.min(1, L.t / L.T);
  const lift = 4 * (L.h ?? 0.3) * f * (1 - f);
  if (L.chase && !L.chase.dead) L.to = [L.chase.p[0] - L.dir[0] * 0.9, L.chase.p[1], L.chase.p[2] - L.dir[1] * 0.9];
  a.p = [L.from[0] + (L.to[0] - L.from[0]) * f, L.from[1] + (L.to[1] - L.from[1]) * f + lift, L.from[2] + (L.to[2] - L.from[2]) * f];
  a.yaw = Math.atan2(L.to[0] - L.from[0], L.to[2] - L.from[2]);
  a.anim = L.kind;
  a.leapF = f;
  a.speed = Math.hypot(L.to[0] - L.from[0], L.to[2] - L.from[2]) / L.T;
  if (f >= 1) {
    a.p = L.to.slice();
    a.leap = null;
    a.leapF = 0;
  }
}

/**
 * A big cat's hunt: the nearest man (within 90 m); stalking low and slow, round to downwind of him
 * (where the wind carries his scent: he cannot smell it); a charge from close; a pounce; the bite
 * (a man held and hurt; you hit, held). true while it is hunting (the rest of its day waits).
 *
 * Unless it is scared off (sim/fear.js predatorThreat against its courage, courageOf: hungrier
 * bolder, hurt less): fire or a torch near it or in its prey's hand, a burning area, a shot or a
 * blast loud enough at it, a man shouting and standing his ground, men together, a wound. Then it
 * lets go, backs off facing the threat, snarling (scaredStep); circles off at a distance; and when
 * all has been quiet a while comes on again from where it has got round to (another side), up to
 * three times. A threat far over its courage, or a bad wound: it runs, and gives up on him a while.
 * Soldiers who see it coming shoot at it, or wave a torch, or shout (defendAgainst).
 */
function huntThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.hunger = Math.min(1, (a.hunger ?? 0.5) + dt / 1200); // (hungrier by the hour)
  if (a.prey?.isPlayer) a.prey = playerNow(sim); // (you: where you are now)
  let m = a.prey && !a.prey.dead ? a.prey : null;
  if (a.prey?.dead) {
    // its kill: it lies at it
    a.anim = Math.hypot(a.prey.p[0] - a.p[0], a.prey.p[2] - a.p[2]) < 2.5 ? 'lie' : 'stand';
    if (a.anim === 'stand') move(sim, a, a.prey.p, S.gaits.walk, dt, S), (a.anim = 'move');
    a.hunger = 0;
    a.scared = null;
    return true;
  }
  if (a.scared) {
    if (scaredStep(sim, a, S, dt)) return true;
    m = a.prey && !a.prey.dead ? a.prey : null;
  }
  if (!m) {
    // (one it senses within BEAST.pick m, or one whose scent lies under its nose: it does not know where the rest are,
    // FEAT-338 WP-TRACK2; looked for five times a second. A man or a beast it hunts (BEAST.prey): the least distance ÷
    // how much it would rather have it)
    if (now - (a.pickT ?? -1e9) < BEAST.think && now >= (a.pickT ?? -1e9)) return false;
    a.pickT = now;
    let best = null, smelt = null;
    for (const p of preyOf(sim, a)) {
      if ((a.spared?.get(preyKey(p)) ?? -1) > now || inDeepWater(sim, p)) continue; // (one it gave up on a while; a man swimming)
      const d = Math.hypot(p.p[0] - a.p[0], p.p[2] - a.p[2]);
      const k = d / preyWant(p);
      if (d >= BEAST.pick || (best && k >= best.k)) continue;
      smelt ??= scentUnder(sim, a, S);
      const how = knows(sim, a, S, p, d) ? 'sense' : smelt.has(p) || (p.isPlayer && smelt.has('player')) ? 'scent' : null;
      if (how) best = { m: p, d, k, how };
    }
    if (!best) return false;
    m = a.prey = best.m;
    a.huntPhase = 'stalk';
    a.knows = best.how === 'sense';
    a.knowT = now;
    a.preyT = a.knows ? now : -1e9;
    a.preyAt = a.knows ? m.p.slice() : null;
    a.trailing = null;
  }
  // does it know where he is now (it senses him, or did a moment ago)? else on his scent from where it last had him
  if (a.knowT == null || now - a.knowT >= BEAST.think || now < a.knowT) {
    a.knowT = now;
    a.knows = knows(sim, a, S, m);
    if (a.knows) {
      a.preyT = now;
      a.preyAt = m.p.slice();
      if (a.trailing) (w.events ??= []).push({ type: 'scentFound', pos: a.p.slice(), time: now, name: a.species, after: now - a.trailing.t0 });
      a.trailing = null;
    }
  }
  if (!a.knows && a.huntPhase !== 'bite' && !a.leap && now - (a.preyT ?? -1e9) > BEAST.memory) return trailPrey(sim, a, S, m, dt);
  const size = a.size ?? 1;
  const dx = m.p[0] - a.p[0], dz = m.p[2] - a.p[2];
  const dist = Math.hypot(dx, dz) || 1e-3;
  const dir = [dx / dist, dz / dist];
  // its nerve (five times a second): a threat over its courage turns it
  if (a.threatT == null || now - a.threatT >= 0.2 || now < a.threatT || (a.hurtT ?? -9) > a.threatT) {
    a.threatT = now;
    a.threat = predatorThreat(sim, a, m, people(sim));
  }
  if (a.threat && a.threat.score > courageOf(a, S)) {
    startScare(sim, a, S, a.threat, m);
    return scaredStep(sim, a, S, dt) || true;
  }
  // (seen coming: charging, or close; the men near drive it off: a man it is after, not a beast)
  if (!m.species && (a.huntPhase === 'charge' || a.huntPhase === 'bite' || dist < 12)) defendAgainst(sim, a, m);
  if (a.huntPhase === 'bite') {
    if (dist > 2.4 * size) a.huntPhase = 'charge';
    else return biteStep(sim, a, S, m, dir, dt);
  }
  if (dist < 5 * size) {
    // the pounce: up and onto him
    a.leap = { from: a.p.slice(), to: [m.p[0] - dir[0] * 0.9 * size, m.p[1], m.p[2] - dir[1] * 0.9 * size], t: 0, T: 0.45, h: 0.6 * size, kind: 'pounce', chase: m, dir };
    a.huntPhase = 'bite';
    return leapStep(sim, a, S, dt), true;
  }
  const wind = windOf(sim);
  const U = Math.hypot(wind[0], wind[1]);
  const wu = U > 0.3 ? [wind[0] / U, wind[1] / U] : null;
  // (where it is from him: downwind of him c > 0)
  const c = wu ? -(dir[0] * wu[0] + dir[1] * wu[1]) : 1;
  if (a.huntPhase === 'charge' || dist < 9 || (dist < 16 && c > 0.3)) {
    if (a.huntPhase !== 'charge') {
      a.huntPhase = 'charge';
      emitSound(w, { pos: [a.p[0], a.p[1] + S.shoulder, a.p[2]], loudness_dB: 112, kind: 'roar', source: a });
    }
    move(sim, a, m.p, S.gaits.run * size, dt, S);
    a.anim = 'move';
    return true;
  }
  // the stalk: low and slow; round to his downwind side first
  let goal = m.p;
  if (wu && c < 0.6) {
    // (round him on a wide circle: the bearing from him turned towards downwind, a step at a time)
    const ar = Math.atan2(-dir[0], -dir[1]), aw = Math.atan2(wu[0], wu[1]);
    let dA = aw - ar;
    while (dA > Math.PI) dA -= TAU;
    while (dA < -Math.PI) dA += TAU;
    if (Math.abs(dA) > Math.PI - 0.05) dA = Math.PI; // (dead upwind: round either side)
    const g = ar + Math.max(-0.8, Math.min(0.8, dA));
    const R = Math.max(14, dist * 0.95);
    goal = [m.p[0] + Math.sin(g) * R, a.p[1], m.p[2] + Math.cos(g) * R];
  }
  move(sim, a, goal, S.gaits.walk * 0.85 * size, dt, S);
  a.anim = 'stalk';
  return true;
}

/** You as the animals see you now (the walk-through sets a new sim.ai.player each frame), or null. */
export function playerNow(sim) {
  const pl = sim.ai?.player;
  return pl && !pl.dead ? pl.ref ?? Object.assign(pl, { isPlayer: true }) : null;
}
/** Who a prey is, kept from one step to the next (you: 'player'). */
export const preyKey = (m) => (m.isPlayer ? 'player' : m);

/** A big cat's hunt by scent (tracking.json beasts). */
const BEAST = TRACKING.beasts;
const PREY = BEAST.prey;

/**
 * Whom a big cat may hunt (FEAT-338, WP-TRACK2): the people, and the beasts of the kinds it hunts (PREY.kinds: alive, on
 * the ground, not ridden: a ridden horse's rider is the one; not another's companion at heel; not itself).
 */
export function preyOf(sim, a) {
  const out = people(sim);
  for (const b of sim.world.animals ?? []) if (b !== a && PREY.kinds[b.species] && !b.dead && !b.rider && !b.drive && !b.aloft && !b.dormant) out.push(b);
  return out;
}
/** How much a big cat would rather have it (PREY: a man's, a beast's by its kind). */
export const preyWant = (m) => (m.species ? PREY.kinds[m.species] ?? 0 : PREY.man) || 1e-6;
/** Whose scent lies under its nose now (one look for all of them: a Set of makers; you 'player'). */
function scentUnder(sim, a, S) {
  const out = new Set();
  for (const g of readSigns(sim, a, { sources: ['scent'], nose: S.nose, ignore: () => false })) out.add(g.who?.isPlayer ? 'player' : g.who);
  return out;
}

/**
 * Does a big cat sense him now: hears him close (BEAST.hear m × its hearing), smells him in the air (the tracking core's
 * cone downwind of him, swung and torn by gusts: w.scentAir), or sees him (its eyes' reach, a clear line)?
 */
export function knows(sim, a, S, m, d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2])) {
  if (d < BEAST.hear * (S.hear ?? 1)) return true;
  const w = sim.world;
  const air = w.scentAir ? { gust: w.scentAir.gust, t: w.time ?? 0 } : null;
  if (d < signSkill(a, 'scent', { nose: S.nose ?? 0.5 }) * airReach(a, m, windOf(sim), air)) return true;
  return d < S.sight && !!sim.ai?.sees?.([a.p[0], a.p[1] + S.shoulder * 1.1, a.p[2]], [m.p[0], m.p[1] + 1.2, m.p[2]], S.sight);
}
/** Is his scent on the ground under its nose (fresh enough for its species' nose: the dogs' crumbs, sim/tracking.js)? */
export function onScent(sim, a, S, m) {
  return readSigns(sim, a, { sources: ['scent'], target: m, nose: S.nose }).length > 0;
}

/**
 * On his scent (FEAT-338, WP-TRACK2): it has lost sight, sound and the air's scent of him; it goes to where it last had
 * him, then follows his crumbs on the ground (the tracking core's trackStep, its species' nose; no casting round) nose
 * down at a slow trot. Lost (washed out by rain, scattered by a strong wind, too old, into water, under smoke) for
 * BEAST.giveUp s: it gives up on him for BEAST.spare s (w.events scentLost). true while it hunts him.
 */
function trailPrey(sim, a, S, m, dt) {
  const w = sim.world, now = w.time ?? 0;
  let T = a.trailing;
  if (!T) {
    T = a.trailing = { t0: now, phase: a.preyAt ? 'last' : 'nose', goal: null, lostT: null };
    a.track = { target: m };
  }
  const speed = S.gaits.trot * BEAST.trot * (a.size ?? 1);
  if (T.phase === 'last') {
    if (Math.hypot(a.preyAt[0] - a.p[0], a.preyAt[2] - a.p[2]) > 1) {
      move(sim, a, a.preyAt, speed, dt, S);
      a.anim = 'move';
      return true;
    }
    T.phase = 'nose';
  }
  if (!T.goal || Math.hypot(T.goal[0] - a.p[0], T.goal[2] - a.p[2]) < BEAST.arrive) {
    const r = trackStep(sim, a, { sources: ['scent'], target: m, nose: S.nose });
    if (r.state === 'on') {
      T.goal = r.goal.slice();
      T.lostT = null;
    } else {
      T.goal = null;
      T.lostT ??= now;
      if (now - T.lostT > BEAST.giveUp) {
        (w.events ??= []).push({ type: 'scentLost', pos: a.p.slice(), time: now, name: a.species, after: now - T.t0 });
        (a.spared ??= new Map()).set(preyKey(m), now + BEAST.spare);
        a.prey = null;
        a.trailing = null;
        a.huntPhase = null;
        a.lostScent = { t: now, p: a.p.slice() };
        return false;
      }
    }
  }
  if (T.goal) {
    move(sim, a, T.goal, speed, dt, S);
    a.anim = 'move';
  } else a.anim = 'stand'; // (nose to the ground where it lost him, casting its head round)
  return true;
}

/** Is he in water too deep to stand in (swimming)? A big cat does not go in after him. */
function inDeepWater(sim, m) {
  if (m.swimming) return true;
  const w = sim.world;
  if (!w.sea && !w.colTop) return false;
  const y = m.p[1];
  if (w.sea && w.sea.level - y > 1.2) return true;
  return false;
}

/**
 * Turned by a threat (t: { score, from, kind }): it lets go of him, snarls (a growl the others
 * hear), and backs off from it; far over its courage, or badly hurt, it runs instead (and leaves
 * him be a while).
 */
function startScare(sim, a, S, t, m) {
  const w = sim.world;
  const now = w.time ?? 0;
  const C = courageOf(a, S);
  const run = t.score > C + 1.2 || hurtOf(a) > 0.5;
  if (a.biting) a.biting.heldByAnimal = null;
  a.biting = null;
  a.leap = null;
  const prev = a.scared;
  a.scared = { from: t.from.slice(), kind: t.kind, start: now, phase: run ? 'flee' : 'backoff', quiet: null, R: run ? 40 : 22, dir: prev?.dir ?? ((a.seed ?? 0.5) > 0.5 ? 1 : -1), tries: (prev?.tries ?? a.tries ?? 0) };
  a.huntPhase = 'scared';
  (w.events ??= []).push({ type: 'animalScared', pos: a.p.slice(), time: now, name: a.species, by: t.kind, run });
  if (!prev || now - (a.snarlT ?? -9) > 3) {
    a.snarlT = now;
    emitSound(w, { pos: [a.p[0], a.p[1] + S.shoulder, a.p[2]], loudness_dB: 88, kind: 'snarl', source: a });
  }
}

/**
 * Scared: backing off facing what scared it, snarling (2.5 s, or 7 m), then off round him at a
 * distance (circling); a run first if it was badly frightened. All quiet a while (the threat well
 * under its courage for 6 s; 15 s after a run), it comes on again from where it is now: true while
 * it is still scared, false when it is over (the hunt goes on).
 */
function scaredStep(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const K = a.scared;
  const m = a.prey && !a.prey.dead ? a.prey : null;
  const size = a.size ?? 1;
  // still frightening? (five times a second)
  if (a.threatT == null || now - a.threatT >= 0.2 || now < a.threatT || (a.hurtT ?? -9) > a.threatT) {
    a.threatT = now;
    a.threat = predatorThreat(sim, a, m, people(sim));
  }
  const C = courageOf(a, S);
  const T = a.threat;
  if (T && T.score > C * 0.6) {
    K.quiet = null;
    if (T.score > C) {
      K.from = T.from.slice();
      if (T.score > C + 1.2 || hurtOf(a) > 0.5) K.phase = 'flee';
      else if (K.phase === 'circle' && Math.hypot(T.from[0] - a.p[0], T.from[2] - a.p[2]) < 10) (K.phase = 'backoff'), (K.start = now);
    }
  } else K.quiet ??= now;
  const fx = a.p[0] - K.from[0], fz = a.p[2] - K.from[2];
  const fd = Math.hypot(fx, fz) || 1e-3;
  const away = [fx / fd, fz / fd];
  if (m && m.heldByAnimal === a) m.heldByAnimal = null;
  if (K.phase === 'backoff') {
    // backing away, facing it: head low, ears flat, the teeth bared, a paw up
    move(sim, a, [a.p[0] + away[0] * 2, a.p[1], a.p[2] + away[1] * 2], S.gaits.walk * 1.1 * size, dt, S);
    a.yaw = Math.atan2(-away[0], -away[1]);
    a.anim = 'snarl';
    a.backing = true;
    if (now - K.start > 2.5 || fd > 9) (K.phase = 'circle'), (K.start = now);
    return true;
  }
  a.backing = false;
  if (K.phase === 'flee') {
    // off at a run, well away
    if (fd < K.R) {
      move(sim, a, [a.p[0] + away[0] * 3, a.p[1], a.p[2] + away[1] * 3], S.gaits.run * 0.8 * size, dt, S);
      a.anim = 'move';
      return true;
    }
    K.phase = 'circle';
    K.start = now;
    if (m) (a.spared ??= new Map()).set(preyKey(m), now + 30); // (it leaves him be a while)
  }
  // off round him (or round what scared it) at a distance, trotting
  const c = m ?? { p: K.from };
  const cx = a.p[0] - c.p[0], cz = a.p[2] - c.p[2];
  const ang = Math.atan2(cx, cz) + K.dir * 0.35;
  const goal = [c.p[0] + Math.sin(ang) * K.R, a.p[1], c.p[2] + Math.cos(ang) * K.R];
  move(sim, a, goal, S.gaits.trot * 0.6 * size, dt, S);
  a.anim = 'move';
  const settle = K.R > 30 ? 15 : 6;
  if (K.quiet != null && now - K.quiet > settle && now - K.start > 4) {
    // all quiet: on again, from this side (or give it up after three tries)
    K.tries++;
    a.tries = K.tries;
    a.scared = null;
    a.threat = null;
    if (K.tries > 3 || !m) {
      if (m) (a.spared ??= new Map()).set(preyKey(m), now + 120);
      a.prey = null;
      a.tries = 0;
    }
    a.huntPhase = 'stalk';
    a.approach = Math.atan2(a.p[0] - (m?.p[0] ?? 0), a.p[2] - (m?.p[2] ?? 0)); // (the side it comes on from now)
    return false;
  }
  return true;
}

/**
 * The men near a predator coming at one of them (within 30 m of it, not you): each who can see it
 * (its eyes looked at twice a second) drives it off: a soldier with rounds shoots at it (aimed as
 * at a man: ai/soldier.js aimPoint; the round may hit it, sim/wounds.js); one with a torch (the
 * flame trooper's) waves it; the rest shout at it.
 */
export function defendAgainst(sim, a, prey) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const m of w.enemies ?? []) {
    if (m.dead || m.inCar || m.civilian || m.heldByAnimal || (m.stunnedUntil ?? 0) > now) continue;
    const d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2]);
    if (d > 30 || (m.beastT ?? -9) > now) continue;
    m.beastT = now + 0.35 + 0.25 * simRandom();
    const eye = [m.p[0], m.p[1] + 1.6, m.p[2]];
    const at = [a.p[0], a.p[1] + (a.bodyH ?? 0.6), a.p[2]];
    if (d > 4 && sim.ai?.sees && !sim.ai.sees(eye, at, 40)) continue;
    // (a moment to take it in: then he turns on it)
    if (m.sawBeast?.a !== a || now - m.sawBeast.last > 2) m.sawBeast = { a, t: now, last: now };
    m.sawBeast.last = now;
    if (now - m.sawBeast.t < 0.5) continue;
    m.yaw = Math.atan2(a.p[0] - m.p[0], a.p[2] - m.p[2]);
    if (m.squad || m.soldier || m.guard || m.state) {
      if (!m.kitted && m.squad) kit(m);
      const torch = m.weapon === 'torch' || m.loadout === 'torch';
      const gun = !torch && m.weapon !== 'fists' && m.weapon !== 'knife' && m.loadout !== 'unarmed' && !m.swimming && (!m.kitted || canShoot(m));
      if (gun) {
        const muzzle = [m.p[0] + Math.sin(m.yaw) * 0.6, m.p[1] + 1.4, m.p[2] + Math.cos(m.yaw) * 0.6];
        const T = aimPoint(m, [a.p[0], a.p[1] - 0.9 + (a.bodyH ?? 0.6), a.p[2]]);
        m.flashUntil = now + 0.06;
        m.aiming = true;
        shoot(sim, muzzle, [T[0] - muzzle[0], T[1] - muzzle[1], T[2] - muzzle[2]], { shooter: m, weapon: m.primary ?? 'rifle' });
        if (m.kitted) spend(m);
        continue;
      }
      if (torch) {
        m.waveTorch = now + 3;
        continue;
      }
    }
    // (no gun, no torch: he shouts at it, standing his ground)
    if ((m.shoutT ?? -9) < now - 2) {
      m.shoutT = now;
      w.events.push({ type: 'shout', pos: [m.p[0], m.p[1] + 1.6, m.p[2]], time: now, name: 'enemy: "Get back! Hey!"', voice: voiceOf(m), vs: vocalState(m) });
      emitSound(w, { pos: [m.p[0], m.p[1] + 1.6, m.p[2]], loudness_dB: 88, kind: 'shout', source: m });
    }
  }
}

function biteStep(sim, a, S, m, dir, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.anim = 'bite';
  a.yaw = Math.atan2(dir[0], dir[1]);
  a.biting = m;
  if (m.isPlayer) {
    if (now >= (a.biteT ?? -9)) {
      a.biteT = now + 0.7;
      (w.playerHits ??= []).push({ zone: simRandom() < 0.4 ? 'head' : 'torso', time: now, from: a.p.slice(), weapon: 'bite' });
      w.playerBitten = now + 1; // (held: player/walk.js slows you; not w.playerHeld, a dragon's jaws)
    }
  } else if (m.species) {
    // (a beast, FEAT-338 WP-TRACK2: its bite off its health; down, its kill)
    m.health = (m.health ?? 50) - (S.bite ?? 30) * dt;
    m.hurtT = now;
    m.hurtFrom = a.p.slice();
    m.heldByAnimal = a;
    if (m.health <= 0 && !m.dead) {
      Object.assign(m, { dead: true, health: 0, anim: 'lie', speed: 0, heldByAnimal: null });
      (w.events ??= []).push({ type: 'animalCaught', pos: m.p.slice(), time: now, name: a.species, prey: m.species });
    }
  } else {
    if (sim.ai?.damage) sim.ai.damage(m, (S.bite ?? 30) * dt);
    else m.health = (m.health ?? 100) - (S.bite ?? 30) * dt;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + 0.5);
    m.heldByAnimal = a;
  }
  return true;
}

/** Towards goal at speed (round what is in the way, along a path when it has to; a cat jumps up onto what is low). */
function move(sim, a, goal, speed, dt, S) {
  // (shot in a leg: it limps, slower: sim/wounds.js, sim/creatureZones.js)
  if (a.limp) speed *= 1 - a.limp;
  if (S.waterShy != null) {
    // afraid of water (sim/waterShy.js): along the bank in a fright, stopped at the edge on a stroll
    goal = shyStep(sim, a, goal, S, !!(a.fear || a.fleeing || a.hunts), speed, dt);
    if (!goal) return;
  }
  const dx = goal[0] - a.p[0], dz = goal[2] - a.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 0.03) return;
  const s = Math.min(L, speed * dt);
  const nx = a.p[0] + (dx / L) * s, nz = a.p[2] + (dz / L) * s;
  const ai = sim.ai;
  const step = S.step ?? (S.kind === 'feline' ? 0.45 : S.kind === 'snake' ? 0.6 : S.kind === 'mouse' ? 0.2 : 0.3); // (a snake slides up over a stone; a deer or a horse steps up its own: S.step)
  const clear = Math.min(0.45, S.shoulder * 0.7);
  const fy = ai?.floorAt ? ai.floorAt(nx, nz, a.p[1] + step + 0.05) : a.p[1];
  const blocked = fy == null || fy - a.p[1] > step || (ai?.solidAt && ai.solidAt(nx, (fy ?? a.p[1]) + clear, nz));
  if (blocked && S.jump > step && ai?.floorAt) {
    // something low ahead: up onto it in a leap (its top clear)
    const jx = a.p[0] + (dx / L) * Math.min(L, 0.5 + S.shoulder), jz = a.p[2] + (dz / L) * Math.min(L, 0.5 + S.shoulder);
    const jy = ai.floorAt(jx, jz, a.p[1] + S.jump + 0.1);
    if (jy != null && jy - a.p[1] > 0.2 && jy - a.p[1] <= S.jump && !(ai.solidAt && ai.solidAt(jx, jy + clear, jz))) {
      a.leap = { from: a.p.slice(), to: [jx, jy, jz], t: 0, T: 0.35 + 0.15 * (jy - a.p[1]), h: 0.25, kind: 'jump' };
      a.yaw = Math.atan2(dx, dz);
      return;
    }
  }
  if (blocked && !a.hunts && !a.fear && ai?.floorAt) {
    // in its way on a stroll: a step aside, round it (a path is planned only when it matters: fleeing, hunting)
    const head = Math.atan2(dx, dz);
    a.side ??= (a.seed ?? 0.5) > 0.5 ? 1 : -1;
    for (const turn of [0.6, 1.2, 1.8, -0.6, -1.2, -1.8]) {
      const g = head + turn * a.side;
      const sx = a.p[0] + Math.sin(g) * s, sz = a.p[2] + Math.cos(g) * s;
      const sy = ai.floorAt(sx, sz, a.p[1] + step + 0.05);
      if (sy == null || sy - a.p[1] > step || (ai.solidAt && ai.solidAt(sx, sy + clear, sz))) continue;
      a.p = [sx, sy, sz];
      a.yaw = g;
      a.speed = s / Math.max(dt, 1e-6);
      if (turn < 0) a.side = -a.side;
      return;
    }
    return;
  }
  if (blocked) {
    // in the way: along a path round it (planned now and then)
    // (not again within 2 s even when there was none: a search that fails is the costliest; a small creature's a shorter one)
    // (by its own profile, sim/nav.js: a deer or a horse wades deeper than a fox, a rabbit gets under
    // what a dog does not; the way followed round the others by the one steering)
    if (routeStep(sim, a, goal, s, { profile: S, maxNodes: S.kg < 3 ? 500 : 1500, speed })) a.speed = speed;
    return;
  }
  if (a.p[1] - fy > 0.5 && (S.kind === 'feline' || S.climbs)) {
    // down off something: a little leap (a cat; a goat off a rock, a wall, a ledge)
    a.leap = { from: a.p.slice(), to: [nx + (dx / L) * 0.3, fy, nz + (dz / L) * 0.3], t: 0, T: 0.35, h: 0.1, kind: 'jump' };
    return;
  }
  // (how steep its step was, up: a goat bounds up a slope, gaitOf)
  a.upSlope = fy != null && s > 1e-4 ? (fy - a.p[1]) / s : 0;
  a.p = [nx, fy ?? a.p[1], nz];
  a.yaw = Math.atan2(dx, dz);
  a.speed = s / Math.max(dt, 1e-6);
}

const horiz = (x, z) => {
  const L = Math.hypot(x, z);
  return L > 1e-6 ? [x / L, z / L] : [1, 0];
};
function turnTo(yaw, want, k) {
  let d = want - yaw;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return yaw + d * Math.min(1, k);
}

/* ─────────────────────────────── the mice ─────────────────────────────── */

/** A mouse on its way somewhere goes in darts: a dash, then still a moment. true: still now. */
function dart(a, now) {
  if (!a.dart || now >= a.dart.until) {
    const still = !(a.dart?.still ?? true);
    a.dart = { still, until: now + (still ? 0.25 + simRandom() * 0.7 : 0.35 + simRandom() * 1.1) };
  }
  return a.dart.still;
}

/** Up against a wall (something solid beside it at its height) or under something, within r of home: a spot, or null. */
function wallSpot(sim, a, r) {
  const ai = sim.ai;
  if (!ai?.floorAt || !ai.solidAt) return null;
  const home = a.home ?? a.p;
  for (let k = 0; k < 14; k++) {
    const ang = simRandom() * TAU, d = Math.sqrt(simRandom()) * r;
    const x = home[0] + Math.cos(ang) * d, z = home[2] + Math.sin(ang) * d;
    const fy = ai.floorAt(x, z, a.p[1] + 0.3);
    if (fy == null || Math.abs(fy - a.p[1]) > 0.35) continue;
    if (snug(ai, x, fy, z)) return [x, fy, z];
  }
  return null;
}
/** Something solid against it (a wall at its side) or over it (a bench, a shelf, the eaves). */
const snug = (ai, x, y, z) => [[0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]].some(([dx, dz]) => ai.solidAt(x + dx, y + 0.05, z + dz)) || [0.3, 0.7, 1.1].some((h) => ai.solidAt(x, y + h, z));

/** A mouse frightened: to its nest (home) if it is near, else to the nearest snug spot, and into it (gone: a.hidden). */
function mouseFlee(sim, a, S, dt, t, away) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = a.fear;
  if (F.cover === undefined) {
    const home = a.home ?? a.p;
    F.cover = Math.hypot(home[0] - a.p[0], home[2] - a.p[2]) < 25 ? home.slice() : wallSpot(sim, { p: a.p, home: a.p }, 5) ?? [a.p[0] + away[0] * 6, a.p[1], a.p[2] + away[1] * 6];
  }
  const L = Math.hypot(F.cover[0] - a.p[0], F.cover[2] - a.p[2]);
  if (L < 0.15 || F.hidden) {
    F.hidden = true;
    a.hidden = true;
    a.anim = 'hide';
    if (t && t.d < S.alertAt) F.until = Math.max(F.until, now + S.calm * 0.5);
    return;
  }
  move(sim, a, F.cover, S.gaits.run * (a.size ?? 1), dt, S);
  a.anim = 'move';
  if (a.speed < 0.02) F.stuck = (F.stuck ?? 0) + dt;
  if ((F.stuck ?? 0) > 1.5) (F.cover = wallSpot(sim, { p: a.p, home: a.p }, 2) ?? a.p.slice()), (F.stuck = 0);
}

/* ─────────────────────────────── the snakes ─────────────────────────────── */

/**
 * How a snake slithers at speed v: a wave travelling back down its body (its wavelength along the
 * body, amp its sweep to either side, hz how many waves a second pass a point of it): the wave goes
 * back as fast as the snake goes forward, so its body runs along its own track; the sweep wider the
 * faster it goes.
 */
export function slither(species, v) {
  const S = SPECIES[species] ?? SPECIES.adder;
  const L = S.length ?? 0.7;
  const k = Math.min(1, Math.max(0, v) / S.gaits.run);
  const wavelength = L * (0.42 + 0.08 * k);
  return { wavelength, amp: v < 0.02 ? 0 : L * (0.035 + 0.075 * k), hz: v / wavelength };
}

/** The nearest man to a snake (it feels his footsteps within alertAt, sees no farther than its sight): { man, d } or null. */
function feltMan(sim, a, S) {
  let best = null;
  for (const m of people(sim)) {
    const d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2]);
    if (d < Math.max(S.alertAt, S.sight) && Math.abs(m.p[1] - a.p[1]) < 3 && (!best || d < best.d)) best = { man: m, d };
  }
  return best;
}

/** A snake's day and its fear: bask, coil, slither; slither off from a man; a viper come too close coils, rises and strikes. */
function snakeThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.tongue = false;
  if (a.strike) return strikeStep(sim, a, S, dt);
  const t = feltMan(sim, a, S);
  const boom = loudNoise(sim, a);
  if (boom && !a.defend) scare(a, boom.p, now, S.calm);
  const env = envNow(sim, a, S);
  if (env && !a.defend) scare(a, env.p, now, env.calm);
  if (t && t.d < S.alertAt) {
    a.seen = { p: t.man.p.slice(), t: now };
    if (S.venom && (t.d < S.strikeAt || (a.defend && t.d < S.fleeAt))) {
      // too close to get away: it stands its ground, coiled, its head up, facing him
      if (!a.defend) a.defend = { since: now };
      a.defend.man = t.man;
      a.defend.until = now + 2.5;
      a.fear = null;
    } else if (t.d < S.fleeAt && !a.defend) scare(a, t.man.p, now, S.calm);
    else if (!a.fear && !a.defend) {
      if (!a.alert) a.alert = { start: now };
      a.alert.until = now + 3;
      a.alert.man = t.man;
    }
  }
  if (a.defend && now < a.defend.until) return defendStep(sim, a, S, dt, t);
  if (a.defend) {
    // he has backed off: now it slips away
    scare(a, a.defend.man.p, now, S.calm * 0.6);
    a.defend = null;
  }
  if (a.fear && now < a.fear.until) {
    flee(sim, a, S, dt, t);
    a.wave = (a.wave ?? 0) + a.speed * dt;
    return;
  }
  a.fear = null;
  if (a.alert && now < a.alert.until) {
    // still, its head a little up, the tongue flicking: tasting the air for him
    a.anim = 'alert';
    a.tongue = true;
    a.yaw = turnTo(a.yaw, Math.atan2(a.alert.man.p[0] - a.p[0], a.alert.man.p[2] - a.p[2]), dt * 0.8);
    return;
  }
  a.alert = null;
  snakeIdle(sim, a, S, dt);
  a.wave = (a.wave ?? 0) + a.speed * dt;
}

/** Coiled, the head up in an S, facing him; it strikes when he is within its reach (and does not follow him). */
function defendStep(sim, a, S, dt, t) {
  const now = sim.world.time ?? 0;
  const m = a.defend.man;
  a.anim = 'rise';
  a.tongue = Math.sin(now * 9) > 0.3;
  a.yaw = turnTo(a.yaw, Math.atan2(m.p[0] - a.p[0], m.p[2] - a.p[2]), dt * 5);
  const d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2]);
  if (d < S.strikeAt && now >= (a.strikeReady ?? 0) && now - a.defend.since > 0.35) {
    a.strike = { t: 0, T: 0.55, man: m, bit: false };
    emitSound(sim.world, { pos: a.p.slice(), loudness_dB: 50, kind: 'hiss', source: a });
  }
}

/** The strike: the head shot out at him and back (strikeF 0..1..0), a bite if he is within its reach. */
function strikeStep(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const K = a.strike;
  K.t += dt;
  const f = Math.min(1, K.t / K.T);
  a.strikeF = f < 0.35 ? f / 0.35 : 1 - (f - 0.35) / 0.65;
  a.anim = 'strike';
  const m = K.man;
  if (!K.bit && f >= 0.3) {
    K.bit = true;
    const d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2]);
    if (d < S.reach + 0.3 && !m.dead) {
      a.bites = (a.bites ?? 0) + 1;
      if (m.isPlayer) {
        (w.playerHits ??= []).push({ zone: 'legs', time: now, from: a.p.slice(), weapon: 'bite', venom: !!S.venom });
        w.playerBitten = now + 0.8; // (it slows you: player/walk.js; not w.playerHeld, a dragon's jaws)
      } else {
        if (sim.ai?.damage) sim.ai.damage(m, S.venom ?? 5);
        else m.health = (m.health ?? 100) - (S.venom ?? 5);
        m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + 0.6);
      }
    }
  }
  if (f >= 1) {
    a.strike = null;
    a.strikeF = 0;
    a.strikeReady = now + 1.1;
    a.anim = 'rise';
  }
}

/** A snake's day: basking stretched out on its warm stone, lying coiled, slithering about its range and back to its stone. */
function snakeIdle(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (!a.act || now >= a.act.until) {
    const R = simRandom();
    const home = a.home ?? a.p;
    const G = S.gaits;
    const sun = timeOf(sim).sunUp;
    const range = Math.min(a.range ?? 6, 8);
    if (R < (sun ? 0.4 : 0.15)) a.act = { kind: 'bask', goal: Math.hypot(home[0] - a.p[0], home[2] - a.p[2]) > 0.6 ? home.slice() : null, speed: G.walk, then: 'bask', stay: 20 + simRandom() * 40, until: now + 90 };
    else if (R < 0.65) a.act = { kind: 'coil', then: 'coil', until: now + 15 + simRandom() * 30 };
    else {
      const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * range;
      a.act = { kind: 'roam', goal: [home[0] + Math.cos(ang) * r, a.p[1], home[2] + Math.sin(ang) * r], speed: G.walk + simRandom() * (G.trot - G.walk), then: simRandom() < 0.5 ? 'coil' : 'bask', stay: 10 + simRandom() * 20, until: now + 60 };
    }
  }
  const A = a.act;
  if (A.goal) {
    const dd = Math.hypot(A.goal[0] - a.p[0], A.goal[2] - a.p[2]);
    if (dd > 0.15) {
      move(sim, a, A.goal, A.speed, dt, S);
      a.anim = 'move';
      if (a.speed < 0.01) A.stuck = (A.stuck ?? 0) + dt;
      if ((A.stuck ?? 0) > 3) A.goal = null;
      return;
    }
    A.goal = null;
    A.until = Math.min(A.until, now + (A.stay ?? 10));
  }
  a.anim = A.then ?? 'coil';
  a.tongue = Math.sin(a.t * 0.6 + (a.seed ?? 0) * 11) > 0.92;
}

/* ─────────────────────────────── the birds ─────────────────────────────── */

const G_ACC = 9.81;

/** The ground (or the roof, the wall's top) under x, z from y down: its top, or null (off the world, or water). */
export function groundAt(w, x, z, y = w.size[1]) {
  if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) return null;
  // (sim/ground.js: whatever is solid first (a roof, a crown, a car), ice that bears it; water: null)
  const g = lookup(w, x, z, { from: Math.min(y, w.size[1] - w.h * 0.5), through: 'none', liquid: true, load: 1 });
  return g && g.kind !== 'water' && g.kind !== 'liquid' && g.kind !== 'sea' ? g.y : null;
}

/** A bird's wingbeat's numbers: its rig file's tuning (public/examples/rigs/animals.rig.json bird, live; PLAN3 GY part 5). */
const WING = tuned('animals#bird');
/** How a bird's wings go: beats a second (0: held out, gliding or soaring; folded on the ground) and their sweep (rad). */
export function wingbeat(species, anim) {
  const S = SPECIES[species] ?? SPECIES.crow;
  // (its own sweep: a goose's slow, deep beat, birds.json sweep, WP-SEABIRDS)
  const k = S.sweep ?? 1;
  switch (anim) {
    case 'takeoff':
      return { hz: S.flap * WING.takeoffRate, amp: WING.takeoffSweep * k };
    case 'flap':
      return { hz: S.flap, amp: WING.flapSweep * k };
    case 'land':
      return { hz: S.flap * WING.landRate, amp: WING.landSweep * k };
    case 'glide':
    case 'soar':
      return { hz: 0, amp: 0 };
    default:
      return { hz: 0, amp: 0, folded: true };
  }
}

/**
 * A bird's wings for its wash (sim/wingWash.js, FEAT-364): null if it is not a bird in the air; else
 * { kg (its mass), span (m), hz (beats a second now: 0 gliding), flock (its flock's key) }, by its size.
 */
export function birdWing(a) {
  if (!a?.air || a.dead) return null;
  const S = SPECIES[a.species];
  if (S?.kind !== 'bird') return null;
  const k = a.size ?? 1;
  return { kg: S.kg * k ** 3, span: (S.span ?? S.length * 2) * k, hz: wingbeat(a.species, a.anim).hz, flock: a.flockKey ?? `${a.owner ?? 'x'}:${a.species}` };
}

/** The flock of a bird: the birds of its object, of its species (w.flocks). */
function flockOf(w, a) {
  const key = a.flockKey ?? (a.flockKey = `${a.owner ?? 'x'}:${a.species}`);
  const fl = (w.flocks ??= {});
  if (!fl[key]) fl[key] = { key, members: w.animals.filter((b) => !b.dead && !b.companion && `${b.owner ?? 'x'}:${b.species}` === key), alarm: -1e9, plan: null, nextMove: (w.time ?? 0) + 30 + simRandom() * 60 };
  return fl[key];
}

/** Keep p inside the world's ground plan (margin m). */
const inside = (w, x, z, m = 1.5) => [Math.max(m, Math.min(w.size[0] - m, x)), Math.max(m, Math.min(w.size[2] - m, z))];

/**
 * Somewhere for a bird (its flock) to settle: on the ground, or up high (a roof, a wall's top, a
 * branch: by how much it perches), within reach of `centre`, at least minD from `avoid`: { p, perch } or null.
 */
function birdSite(sim, a, S, centre, reach, avoid, minD) {
  const w = sim.world;
  const base = a.home?.[1] ?? a.p[1];
  // (a duck's flock settles on water most of the time, WP-BIRDS3: a spot on a pond or a river round where it was; a goose its own
  // share, birds.json waterShare: WP-FALKLANDS2)
  if (S.swims && simRandom() < (S.waterShare ?? BIRD_SWIM.waterShare)) {
    const ws = waterSite(w, centre, reach, avoid, minD);
    if (ws) return ws;
  }
  const high = simRandom() < (S.perches ?? 0.4);
  let best = null;
  if (high && w.trees?.length && simRandom() < 0.5) {
    // a branch in a crown
    for (const t of w.trees) {
      if (t.burnt || !t.segs?.length) continue;
      const foot = t.segs[0].a;
      const d = Math.hypot(foot[0] - centre[0], foot[2] - centre[2]);
      if (d > reach || (avoid && Math.hypot(foot[0] - avoid[0], foot[2] - avoid[2]) < minD)) continue;
      const br = t.segs.filter((s) => !s.trunk && s.a[1] - foot[1] > 2 && s.a[1] - foot[1] < 9);
      if (!br.length) continue;
      const s = br[Math.floor(simRandom() * br.length)];
      const f = 0.4 + 0.3 * simRandom();
      const p = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f + (s.r ?? 0.05), s.a[2] + (s.b[2] - s.a[2]) * f];
      const score = simRandom();
      if (!best || score > best.score) best = { p, perch: 'branch', score };
    }
    if (best) return best;
  }
  for (let k = 0; k < 24; k++) {
    const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * reach;
    const [x, z] = inside(w, centre[0] + Math.cos(ang) * r, centre[2] + Math.sin(ang) * r, 2);
    if (avoid && Math.hypot(x - avoid[0], z - avoid[2]) < minD) continue;
    const y = groundAt(w, x, z);
    if (y == null) continue;
    // (a roof, a wall's top: well above the ground near it)
    const up = y - Math.min(base, groundAt(w, x, z, y - 1.2) ?? y);
    const isHigh = up > 1.2;
    const score = (isHigh === high ? 1 : 0) + 0.3 * simRandom() - (avoid ? 0 : r / reach) * 0.2;
    if (!best || score > best.score) best = { p: [x, y, z], perch: isHigh ? 'high' : null, score };
  }
  return best;
}

/** Somewhere on water round centre (within reach, at least minD from avoid): { p (just over its surface), perch: null, water: true } or null. */
function waterSite(w, centre, reach, avoid, minD) {
  for (let k = 0; k < BIRD_SWIM.tries; k++) {
    const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * reach;
    const [x, z] = inside(w, centre[0] + Math.cos(ang) * r, centre[2] + Math.sin(ang) * r, 2);
    if (avoid && Math.hypot(x - avoid[0], z - avoid[2]) < minD) continue;
    const s = waterSurfaceAt(w, x, z);
    if (s != null && groundAt(w, x, z) == null) return { p: [x, s + 0.06, z], perch: null, water: true };
  }
  return null;
}

/** A swimming bird (S.swims) on water: its feet under the surface by its draft, bobbing; a.swimming (render/animals.js poseBird). */
function floatOn(sim, a) {
  if (a.mode === 'air' || a.air || a.leap || a.dead) return void (a.swimming = false);
  const w = sim.world;
  const s = waterSurfaceAt(w, a.p[0], a.p[2], a.p[1] + 1.5);
  a.swimming = s != null && groundAt(w, a.p[0], a.p[2], s + 0.05) == null;
  if (a.swimming) a.p[1] = floatY(s, a.size ?? 1, w.time ?? 0, a.seed ?? 0);
}

/** A flock member's own spot round the flock's site (on the same roof, the same branch's tree; on the same water). */
function memberSpot(sim, site, b, i) {
  const w = sim.world;
  if (site.water)
    for (const r of [0.6 + 0.4 * i, 0.4 + 0.2 * i, 0.3]) {
      const ang = i * 2.39996 + (b.seed ?? 0) * 3;
      const [x, z] = inside(w, site.p[0] + Math.cos(ang) * Math.min(r, 5), site.p[2] + Math.sin(ang) * Math.min(r, 5), 1);
      const s = waterSurfaceAt(w, x, z);
      if (s != null && groundAt(w, x, z) == null) return { p: [x, s + 0.06, z], perch: null };
    }
  if (site.perch === 'branch') return { p: [site.p[0] + Math.sin(i * 2.4) * 0.3 * Math.min(i, 3), site.p[1], site.p[2] + Math.cos(i * 2.4) * 0.3 * Math.min(i, 3)], perch: 'branch' };
  for (const r of [0.5 + 0.35 * i, 0.4 + 0.15 * i, 0.25]) {
    const ang = i * 2.39996 + (b.seed ?? 0) * 3;
    const [x, z] = inside(w, site.p[0] + Math.cos(ang) * Math.min(r, 4), site.p[2] + Math.sin(ang) * Math.min(r, 4), 1);
    const y = groundAt(w, x, z, site.p[1] + 0.6);
    if (y != null && Math.abs(y - site.p[1]) < 0.4) return { p: [x, y, z], perch: site.perch };
  }
  return { p: site.p.slice(), perch: site.perch };
}

/** Off the ground (or its perch): up and away, wings beating hard. */
function takeOff(a, S, away, then) {
  const up = 2.2 + simRandom();
  const v0 = 2 + simRandom();
  a.mode = 'air';
  a.air = true;
  a.vel = [away[0] * v0, up, away[1] * v0];
  a.flight = { kind: 'takeoff', t: 0, then };
  a.perch = null;
}

/** A bird's day and its fright (on the ground, perched, or in the air). */
function birdThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = flockOf(w, a);
  if (!a.mode) {
    a.vel = [0, 0, 0];
    a.nest = (a.home ?? a.p).slice(); // (where its flock keeps to: round where it was set down)
    if (a.aloft) {
      // in the air from the start: a buzzard on its thermal, the others on their way
      const g = groundAt(w, a.p[0], a.p[2]) ?? a.p[1];
      a.p[1] = g + (S.soars ? 28 + (a.seed ?? 0.5) * 14 : 10);
      a.mode = 'air';
      a.air = true;
      const yaw = a.yaw ?? 0;
      a.vel = [Math.sin(yaw) * S.fly * 0.8, 0, Math.cos(yaw) * S.fly * 0.8];
      a.flight = S.soars ? soarPlan(w, a, S, a.p) : { kind: 'go', goal: [a.p[0], a.p[1], a.p[2]] };
    } else a.mode = 'ground';
  }
  if (a.mode === 'air') return birdFly(sim, a, S, dt, F);
  // a hen fluttering up onto a perch or down off it (WP-BIRDS3)
  if (a.leap?.kind === 'flutter') return flutterStep(sim, a, S, dt);
  // an eagle on its kill: tearing at it (a man near, a shot: it leaves it)
  if (a.meal) {
    const M = a.meal;
    const t0 = senseNow(sim, a);
    if (loudNoise(sim, a) || (t0 && t0.d < S.fleeAt)) a.meal = null;
    else if (now < M.until) {
      a.yaw = turnTo(a.yaw ?? 0, Math.atan2(M.prey.p[0] - a.p[0], M.prey.p[2] - a.p[2]), dt * 3);
      a.anim = 'peck';
      return;
    } else {
      M.prey.hidden = true;
      M.prey.eaten = true;
      a.meal = null;
      a.landed = -1e9; // (fed: up to soar again, and not hungry a while)
      a.fedUntil = now + 90 + simRandom() * 90;
    }
  }
  // on the ground, on its perch: a fright lifts the flock; a man near enough is watched, walked away from
  a.air = false;
  const boom = loudNoise(sim, a);
  const t = senseNow(sim, a);
  const near = t && t.d < S.fleeAt * (a.perch ? 0.6 : 1);
  const env = envNow(sim, a, S); // (fire, smoke: the flock goes up from it)
  if (boom || near || env) {
    if (now - F.alarm > 3) {
      F.alarm = now;
      F.from = (boom ? boom.p : near ? t.man.p : env.p).slice();
      F.plan = null;
      // a man put them up (not a shot or a fire): the flock clattering up, its alarm calls, is a tell
      // of where he is (an ambush's: ai/squad.js hears it, 'birds', and the other side looks into it)
      if (!boom && near && !env) {
        emitSound(w, { pos: [a.p[0], a.p[1] + 1, a.p[2]], loudness_dB: 74, kind: 'birds', source: t.man });
        (w.events ??= []).push({ type: 'birdsFlushed', pos: a.p.slice(), time: now, name: `${F.members.length} ${a.species}`, by: t.man.name ?? (t.man.isPlayer ? 'you' : 'a man') });
      }
    }
  }
  if (S.grounded && now - F.alarm < 3 && F.from && !a.act?.fled && a.perch) {
    // poultry on a perch: down off it at a fright, away from it (WP-BIRDS3)
    const aw = horiz(a.p[0] - F.from[0], a.p[2] - F.from[2]);
    const to = downSpot(topOf(w), a.p, a.seed ?? 0.4, PERCH_HOP, aw);
    a.act = { kind: 'alert', then: 'alert', until: now + 3, fled: true };
    if (to) return void (a.leap = flutterLeap(a.p, to, PERCH_HOP, null));
  } else if (S.grounded && now - F.alarm < 3 && F.from && !a.act?.fled) {
    // poultry: no flight at a fright, a run away from it, wings flapping (render/animals.js)
    const aw = horiz(a.p[0] - F.from[0], a.p[2] - F.from[2]);
    const r = 3 + simRandom() * 3;
    a.act = { kind: 'walk', goal: [a.p[0] + aw[0] * r, a.p[1], a.p[2] + aw[1] * r], speed: S.gaits.run, then: 'alert', stay: 2, until: now + 5, fled: true };
  } else if (!S.grounded && now - F.alarm < 3 && (a.landed ?? -1e9) < F.alarm) {
    // the flock goes up: each a moment after the first (it sees the others go)
    a.lift ??= now + (a === F.members[0] ? 0 : 0.05 + simRandom() * 0.45);
    if (now >= a.lift) {
      a.lift = null;
      const aw = F.from ? horiz(a.p[0] - F.from[0], a.p[2] - F.from[2]) : [Math.sin(a.yaw ?? 0), Math.cos(a.yaw ?? 0)];
      return takeOff(a, S, aw, 'wheel');
    }
  }
  // a buzzard rested a while goes up to soar again
  if (S.soars && now - (a.landed ?? -1e9) > 30 + (a.seed ?? 0.5) * 40 && F.members.length === 1) return takeOff(a, S, [Math.sin(a.yaw ?? 0), Math.cos(a.yaw ?? 0)], 'soar');
  // the flock moves on now and then, all together (a short wheel, somewhere else)
  if (!S.grounded && now >= F.nextMove && a === F.members[0] && F.members.every((b) => b.mode !== 'air')) {
    F.nextMove = now + (S.moves?.[0] ?? 40) + simRandom() * (S.moves?.[1] ?? 80); // (a songbird flits more often)
    F.alarm = now;
    F.from = null;
    F.plan = null;
    F.calm = true;
  }
  if (t && t.d < S.alertAt) {
    // watching him: head up; on the ground it walks off a little way from him
    a.yaw = turnTo(a.yaw, Math.atan2(t.man.p[0] - a.p[0], t.man.p[2] - a.p[2]), dt * 3);
    a.anim = 'alert';
    if (!a.perch && t.d < S.fleeAt * 1.6) {
      const aw = horiz(a.p[0] - t.man.p[0], a.p[2] - t.man.p[2]);
      move(sim, a, [a.p[0] + aw[0], a.p[1], a.p[2] + aw[1]], S.grounded && t.d < S.fleeAt ? S.gaits.run : S.gaits.walk * 1.3, dt, S);
      a.anim = a.speed > 0.05 ? 'move' : 'alert';
    }
    return;
  }
  birdIdle(sim, a, S, dt);
}

/** Its day, at rest: walking about and pecking, hopping (a crow), preening, looking round; perched, it preens and looks. */
function birdIdle(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (!a.act || now >= a.act.until) {
    const R = simRandom();
    const G = S.gaits;
    // (poultry on its perch a while: down again now and then once awake, WP-BIRDS3)
    const P = PERCH_HOP;
    const down = S.grounded && !S.noPerch && a.perch && now - (a.perchedAt ?? -1e9) > P.stay && R > 1 - P.downChance && (a.life?.active ?? 1) > P.roostBelow ? downSpot(topOf(w), a.p, a.seed ?? 0.4, P) : null;
    // (poultry at rest: up onto a perch now and then, in its looking-round turns; mostly so at dusk, to roost)
    const sleepy = (a.life?.active ?? 1) < P.roostBelow;
    const up = S.grounded && !S.noPerch && !a.perch && (sleepy ? R < P.roostChance : R >= 0.85 && R < 0.85 + 0.15 * P.chance) ? perchSpot(topOf(w), a.p, a.seed ?? 0.4, P) : null;
    if (down || up) {
      a.leap = flutterLeap(a.p, down ?? up, P, up ? 'roost' : null);
      a.act = { kind: 'look', then: 'stand', until: now + 1 };
      return void (a.anim = 'takeoff');
    }
    if (a.perch) a.act = R < 0.35 ? { kind: 'preen', then: 'preen', until: now + 2 + simRandom() * 4 } : { kind: 'look', then: 'stand', until: now + 3 + simRandom() * 6 };
    else if (R < 0.45) {
      const ang = simRandom() * TAU, r = 0.4 + simRandom() * 2.5;
      const home = a.home ?? a.p;
      // (wandering, but drawn back towards where it settled)
      const back = Math.hypot(home[0] - a.p[0], home[2] - a.p[2]) > (a.range ?? 10) ? horiz(home[0] - a.p[0], home[2] - a.p[2]) : [0, 0];
      const hop = S.hops && simRandom() < 0.35;
      a.act = { kind: 'walk', goal: [a.p[0] + Math.cos(ang) * r + back[0] * 2, a.p[1], a.p[2] + Math.sin(ang) * r + back[1] * 2], speed: hop ? G.trot : G.walk, then: 'peck', stay: 1 + simRandom() * 3, until: now + 12 };
    } else if (R < 0.7) a.act = { kind: 'peck', then: 'peck', until: now + 1.5 + simRandom() * 4 };
    else if (R < 0.85) a.act = { kind: 'preen', then: 'preen', until: now + 2 + simRandom() * 4 };
    else a.act = { kind: 'look', then: 'stand', until: now + 2 + simRandom() * 4 };
  }
  const A = a.act;
  if (A.goal) {
    const dd = Math.hypot(A.goal[0] - a.p[0], A.goal[2] - a.p[2]);
    if (dd > 0.1) {
      move(sim, a, A.goal, A.speed, dt, S);
      a.anim = 'move';
      if (a.speed < 0.02) A.stuck = (A.stuck ?? 0) + dt;
      if ((A.stuck ?? 0) > 1.5) A.goal = null;
      return;
    }
    A.goal = null;
    A.until = Math.min(A.until, now + (A.stay ?? 2));
  }
  a.anim = A.then ?? 'stand';
}

/** The top of whatever is under (x, z) from y down, for the birds' perches (groundAt's, bound to the world). */
const topOf = (w) => (x, z, y) => groundAt(w, x, z, y);

/** A hen's flutter up onto a perch or down off it (sim/birdLife.js flutterAt): along its arc, its wings beating, then settled. */
function flutterStep(sim, a, S, dt) {
  const L = a.leap;
  L.t += dt;
  const at = flutterAt(L, PERCH_HOP);
  a.p = at.p;
  a.yaw = Math.atan2(L.to[0] - L.from[0], L.to[2] - L.from[2]);
  a.speed = Math.hypot(L.to[0] - L.from[0], L.to[2] - L.from[2]) / Math.max(1e-3, L.T);
  // (in the air for its wings and its feathers: render/animals.js poseBird's takeoff, then its landing flare)
  a.air = !at.done;
  a.anim = at.anim;
  if (at.done) {
    a.p = L.to.slice();
    a.leap = null;
    a.air = false;
    a.perch = L.perch ?? null;
    a.mode = a.perch ? 'perch' : 'ground';
    if (a.perch) a.perchedAt = sim.world.time ?? 0;
    else a.home = a.p.slice();
    a.act = { kind: 'settle', then: 'stand', until: (sim.world.time ?? 0) + 1 };
    a.anim = 'stand';
    a.speed = 0;
  }
}

/**
 * What an eagle soaring sees to stoop on: a rabbit in the open (not in cover, not up a tree) within
 * 60 m of it across the ground; or, over water (the sea, a river's), now and then a fish at the top.
 */
function eaglePrey(sim, a, Fl) {
  const w = sim.world;
  let best = null;
  for (const b of w.animals) {
    if (b.dead || b.hidden || b.tree || b.species !== 'rabbit') continue;
    const d = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
    if (d < 60 && (!best || d < best.d)) best = { b, d };
  }
  if (best) return best.b;
  const sea = w.sea?.level;
  if (sea != null && simRandom() < 0.12) {
    const ang = simRandom() * TAU, r = simRandom() * (Fl.R ?? 15);
    const [x, z] = inside(w, (Fl.c?.[0] ?? a.p[0]) + Math.cos(ang) * r, (Fl.c?.[2] ?? a.p[2]) + Math.sin(ang) * r, 2);
    const g = groundAt(w, x, z);
    if (g != null && g < sea - 0.5) return { fish: true, p: [x, sea, z] };
  }
  return null;
}

/** A buzzard's thermal: a circle round c (a wide one, high up), turning one way. */
function soarPlan(w, a, S, c) {
  const [x, z] = inside(w, c[0], c[2], 6);
  const g = groundAt(w, x, z) ?? a.home?.[1] ?? a.p[1];
  const R = Math.min(18, Math.max(8, Math.min(w.size[0], w.size[2]) / 2 - 2));
  return { kind: 'soar', c: [x, g + 26 + (a.seed ?? 0.5) * 16, z], R, dir: (a.seed ?? 0.5) > 0.5 ? 1 : -1, until: (w.time ?? 0) + 40 + simRandom() * 50 };
}

/** In the air: taking off, on its way, wheeling with its flock, soaring, landing. */
function birdFly(sim, a, S, dt, F) {
  const w = sim.world;
  const now = w.time ?? 0;
  const Fl = a.flight ?? (a.flight = { kind: 'go', goal: a.p.slice() });
  Fl.t = (Fl.t ?? 0) + dt;
  a.air = true;
  // (the ground under it, now and then)
  if (a.groundT == null || now >= a.groundT) {
    a.groundY = groundAt(w, a.p[0], a.p[2], a.p[1]) ?? (S.swims ? waterSurfaceAt(w, a.p[0], a.p[2], a.p[1]) : null) ?? a.groundY ?? a.home?.[1] ?? 0;
    a.groundT = now + 0.3;
  }
  const g = a.groundY;
  const cruise = S.fly * (a.size ?? 1);
  let goal, speed = cruise;
  switch (Fl.kind) {
    case 'takeoff': {
      // up steeply, beating hard, then on to what comes next
      goal = [a.p[0] + a.vel[0], a.p[1] + 3, a.p[2] + a.vel[2]];
      speed = Math.min(cruise * 0.6, 2 + Fl.t * 5);
      if (Fl.t > 0.8) a.flight = Fl.then === 'wheel' ? { kind: 'wheel' } : Fl.then === 'soar' ? soarPlan(w, a, S, a.p) : { kind: 'go', goal: Fl.goal ?? a.p.slice(), site: Fl.site };
      break;
    }
    case 'wheel': {
      // round together over where they were (away from what frightened them), then down somewhere else
      if (!F.plan) {
        const ms = F.members;
        const c = [0, 0, 0];
        for (const b of ms) for (let k = 0; k < 3; k++) c[k] += b.p[k] / ms.length;
        const aw = F.from ? horiz(c[0] - F.from[0], c[2] - F.from[2]) : [0, 0];
        const R = Math.min(F.calm ? 6 : 12, Math.max(5, Math.min(w.size[0], w.size[2]) / 2 - 3));
        const [cx, cz] = inside(w, c[0] + aw[0] * 6, c[2] + aw[1] * 6, R + 1);
        const cg = groundAt(w, cx, cz) ?? g;
        F.plan = { c: [cx, cg + (F.calm ? 5 : 8) + simRandom() * 4, cz], R, dir: simRandom() < 0.5 ? 1 : -1, until: now + (F.calm ? 2 + simRandom() * 2 : 7 + simRandom() * 5), from: F.from, old: c, site: null };
      }
      const P = F.plan;
      if (now >= P.until) {
        if (!P.site) P.site = birdSite(sim, a, S, a.nest ?? a.home ?? P.c, Math.max(8, Math.min(a.range ?? 20, 40)), P.from ?? P.old, P.from ? Math.max(S.fleeAt * 1.5, 12) : 6) ?? { p: a.home.slice(), perch: null };
        const i = F.members.indexOf(a);
        const spot = memberSpot(sim, P.site, a, Math.max(0, i));
        a.flight = { kind: 'land', goal: spot.p, perch: spot.perch };
        F.calm = false;
        return birdFly(sim, a, S, 0, F);
      }
      const i = Math.max(0, F.members.indexOf(a));
      const R = P.R * (0.85 + 0.3 * ((a.seed ?? 0.5) - 0.5)) + (i % 3) * 0.6;
      const ang = Math.atan2(a.p[2] - P.c[2], a.p[0] - P.c[0]) + P.dir * 0.5;
      goal = [P.c[0] + Math.cos(ang) * R, P.c[1] + ((i % 4) - 1.5) * 0.7, P.c[2] + Math.sin(ang) * R];
      speed = cruise * (0.95 + 0.1 * (a.seed ?? 0.5));
      break;
    }
    case 'stoop': {
      // an eagle's dive: wings half folded, down at its prey, fast; on it (a rabbit killed, a fish
      // snatched off the water) or it has gone (into cover): back up to soar
      const P = Fl.prey;
      if ((!P.fish && (P.dead || P.hidden)) || Fl.t > 12) {
        // (back up to soar: flown this step on its new plan, or it would have no goal to steer for)
        a.flight = soarPlan(w, a, S, a.p);
        return birdFly(sim, a, S, dt, F);
      }
      goal = [P.p[0], P.p[1] + 0.3, P.p[2]];
      speed = cruise * 2.4;
      if (Math.hypot(goal[0] - a.p[0], goal[2] - a.p[2]) < 1.1 && Math.abs(goal[1] - a.p[1]) < 1.5) {
        a.catches = (a.catches ?? 0) + 1;
        (w.events ??= []).push({ type: 'animalCaught', pos: P.p.slice(), time: now, name: a.species, prey: P.fish ? 'fish' : P.species });
        if (P.fish) {
          // (up again with it, to eat it on a perch)
          a.flight = { kind: 'takeoff', t: 0, then: 'soar' };
          a.fedUntil = now + 90 + simRandom() * 90;
          break;
        }
        P.dead = true;
        P.health = 0;
        P.anim = 'lie';
        P.speed = 0;
        a.meal = { prey: P, until: now + 20 + simRandom() * 10 };
        a.flight = { kind: 'land', goal: [P.p[0] + 0.25, P.p[1], P.p[2]], perch: null };
      }
      break;
    }
    case 'soar': {
      // round and round on the thermal, wings held out; now and then on to another, or down to a perch
      // (an eagle looks down for prey: a rabbit in the open, a fish at the water's top; and stoops)
      if (S.hunter && now >= (a.huntT ?? 0) && now >= (a.fedUntil ?? 0)) {
        a.huntT = now + 1;
        const prey = eaglePrey(sim, a, Fl);
        if (prey) {
          a.flight = { kind: 'stoop', prey, t: 0 };
          // (the rabbit may see it coming: it bolts for cover)
          if (!prey.fish && simRandom() < 0.4) scare(prey, a.p, now, 12);
          return birdFly(sim, a, S, dt, F);
        }
      }
      const ang = Math.atan2(a.p[2] - Fl.c[2], a.p[0] - Fl.c[0]) + Fl.dir * 0.35;
      goal = [Fl.c[0] + Math.cos(ang) * Fl.R, Fl.c[1] + 1.5 * Math.sin(now * 0.2 + (a.seed ?? 0) * 9), Fl.c[2] + Math.sin(ang) * Fl.R];
      speed = cruise * 0.8;
      if (now >= Fl.until) {
        if (simRandom() < 0.25) {
          const site = birdSite(sim, a, { ...S, perches: 1 }, a.home ?? a.p, Math.min(a.range ?? 30, 40), null, 0);
          if (site) a.flight = { kind: 'land', goal: site.p, perch: site.perch };
        } else {
          const home = a.home ?? a.p;
          const r = simRandom() * Math.min(a.range ?? 20, 30), q = simRandom() * TAU;
          a.flight = soarPlan(w, a, S, [home[0] + Math.cos(q) * r, 0, home[2] + Math.sin(q) * r]);
        }
      }
      break;
    }
    case 'land': {
      // down its glide slope to the spot, slowing; the last metres flaring, wings up, legs down
      const P = Fl.goal;
      const D = Math.hypot(P[0] - a.p[0], P[2] - a.p[2]);
      const dy = a.p[1] - P[1];
      goal = [P[0], P[1] + Math.min(Math.max(dy, 0.4), D * 0.45), P[2]];
      if (D > 6 && dy < 3) goal[1] = P[1] + Math.min(6, D * 0.3);
      speed = Math.min(cruise, 0.8 + D * 0.9 + Math.max(0, dy) * 0.3);
      if (D < 1.2 && Math.abs(dy) < 1.5) {
        // (the last of it: straight down onto the spot, fluttering)
        const L = Math.hypot(D, dy) || 1e-6;
        const s = Math.min(L, 1.6 * dt);
        a.vel = [((P[0] - a.p[0]) / L) * 1.6, ((P[1] - a.p[1]) / L) * 1.6, ((P[2] - a.p[2]) / L) * 1.6];
        for (let k = 0; k < 3; k++) a.p[k] += ((P[k] - a.p[k]) / L) * s;
        a.speed = 1.6;
        a.anim = 'land';
        a.pitch = -0.5;
        a.roll = (a.roll ?? 0) * 0.8;
      }
      if (Math.hypot(P[0] - a.p[0], P[2] - a.p[2]) < 0.05 && Math.abs(a.p[1] - P[1]) < 0.05) {
        // down
        a.p = P.slice();
        a.mode = Fl.perch ? 'perch' : 'ground';
        a.perch = Fl.perch ?? null;
        a.air = false;
        a.vel = [0, 0, 0];
        a.flight = null;
        a.act = { kind: 'settle', then: 'stand', until: now + 1 + simRandom() };
        a.landed = now;
        if (!a.perch) a.home = a.p.slice();
        a.anim = 'stand';
        a.speed = 0;
        a.roll = 0;
        a.pitch = 0;
        return;
      }
      if (Fl.t > 25) (Fl.goal = a.nest?.slice() ?? a.p.slice()), (Fl.perch = null), (Fl.t = 0); // (it cannot get down there: back where it began)
      if (D < 1.2 && Math.abs(dy) < 1.5) return;
      break;
    }
    default: {
      // on its way somewhere: at cruising height, then down to it
      const P = Fl.goal;
      const D = Math.hypot(P[0] - a.p[0], P[2] - a.p[2]);
      goal = [P[0], Math.max(P[1], g + 6), P[2]];
      if (D < 8) a.flight = Fl.site ? { kind: 'land', goal: Fl.site.p, perch: Fl.site.perch } : S.soars ? soarPlan(w, a, S, a.p) : { kind: 'wheel' };
    }
  }
  steer(a, goal, speed, dt, Fl.kind === 'takeoff' ? 6 : Fl.kind === 'land' ? 3.5 : 1.6);
  // never into the ground (but where it lands)
  if (a.flight?.kind !== 'land' && a.flight?.kind !== 'stoop' && a.p[1] < g + 1) (a.p[1] = g + 1), (a.vel[1] = Math.max(0, a.vel[1]));
  if (a.p[1] < g + 0.05) a.p[1] = g + 0.05;
  // its wings: beating hard to take off, flapping to climb or keep up its speed, gliding down, soaring
  const k = a.flight?.kind ?? 'go';
  if (k === 'takeoff') a.anim = 'takeoff';
  else if (k === 'land' && Math.hypot(a.flight.goal[0] - a.p[0], a.flight.goal[2] - a.p[2]) < 3) a.anim = 'land';
  else if (k === 'soar') a.anim = 'soar';
  else if (k === 'stoop') a.anim = 'glide';
  else if (a.vel[1] > 0.6 || a.speed < cruise * 0.7) a.anim = 'flap';
  else if (a.vel[1] < -0.8) a.anim = 'glide';
  else a.anim = ((a.t ?? 0) * 0.22 + (a.seed ?? 0)) % 1 < (S.glides ?? 0.3) ? 'glide' : 'flap';
}

/** Its velocity turned towards the goal at speed (turn: how quickly), it moved; its heading, its pitch, its bank. */
function steer(a, goal, speed, dt, turn) {
  const dx = goal[0] - a.p[0], dy = goal[1] - a.p[1], dz = goal[2] - a.p[2];
  const L = Math.hypot(dx, dy, dz) || 1e-6;
  const want = [(dx / L) * speed, (dy / L) * speed, (dz / L) * speed];
  const k = Math.min(1, turn * dt);
  const yaw0 = Math.atan2(a.vel[0], a.vel[2]);
  for (let i = 0; i < 3; i++) a.vel[i] += (want[i] - a.vel[i]) * k;
  // (not past the goal in one step)
  const v = Math.hypot(...a.vel);
  const s = Math.min(1, L / Math.max(1e-6, v * dt));
  for (let i = 0; i < 3; i++) a.p[i] += a.vel[i] * dt * s;
  const vh = Math.hypot(a.vel[0], a.vel[2]);
  a.speed = v;
  if (vh > 0.2) {
    a.yaw = Math.atan2(a.vel[0], a.vel[2]);
    let dyaw = a.yaw - yaw0;
    while (dyaw > Math.PI) dyaw -= TAU;
    while (dyaw < -Math.PI) dyaw += TAU;
    // (banked into the turn: tan(bank) = v ω / g)
    const bank = Math.atan((-(dyaw / Math.max(dt, 1e-3)) * vh) / G_ACC);
    a.roll = (a.roll ?? 0) + (Math.max(-1, Math.min(1, bank)) - (a.roll ?? 0)) * Math.min(1, dt * 4);
  }
  a.pitch = -Math.atan2(a.vel[1], Math.max(vh, 0.5)) * 0.6;
}

// (for sim/herds.js: the hoofed and the fox share the others' senses, fears and steps)
export { senseNow, loudNoise, scare, move, turnTo, people, flee, inside, leapStep, windOf };

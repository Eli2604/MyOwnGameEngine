import { hostile, sideOf } from '../ai/sides.js';
import { emitSound } from '../ai/perception.js';
import { simRandom } from './rng.js';
import { routeStep } from './nav.js';
import { wildDogStep, petDogStep, wake } from './animalLife.js';
import { heelSpot } from './companions.js';
import { linkStep } from './animalLink.js';
import { BREEDS } from '../files/creatures.js';
import { beastFoot, trackFeet, stampBody } from './groundMarks.js';
import { tuned } from '../rig/rigTuning.js';
import LIMP from '../files/rules/beastLimp.json' with { type: 'json' };
import {
  SCENT_GROUND, SCENT_RAIN, SCENT_SMOKE, GUST, groundKind, scentStrength, smokeAt, scentTick, scentPeople as people,
  windOf, smellRange as noseRange, scentAhead as noseAhead, castAhead as castOnRings, dryWay as dryWayFor, CAST, signSkill,
} from './tracking.js';

// (the scent and how it fades, the wind's cone and the cast for a lost trail are the tracking core's since FEAT-338:
// sim/tracking.js, its numbers src/files/rules/tracking.json; kept here under their old names)
export { SCENT_GROUND, SCENT_RAIN, SCENT_SMOKE, GUST, groundKind, scentStrength };

/**
 * Dogs (PLAN3 U): a working dog (a shepherd's build) with its handler, its senses and its skills.
 *
 *  - Its senses: smell first: every person leaves scent (w.scent: a breadcrumb every ~0.6 m, fading
 *    over half an hour), and gives off scent in the air that the wind carries: downwind of a man a
 *    dog smells him from tens of metres, upwind only close (its tracking skill scales it); hearing
 *    better than a man's; sight poorer (~25 m, and it picks up movement).
 *  - What fades the scent (SCENT_GROUND, groundKind, scentStrength): a crumb fades by the ground it
 *    lies on: mud and standing water wash it out in minutes, running water in half a minute; rain
 *    washes all of it (w.scentWash); flowers and strong-smelling plants mask it, road tar covers it,
 *    and smoke where the dog's nose is covers everything. Where the trail is gone the dog has lost
 *    it: it casts round ahead of where it lost it (castAhead: arcs widening to either side of the
 *    way it was going, on dry ground) and picks the trail up beyond the washed-out stretch.
 *  - Gusts and turbulence (scentAir, smellRange's air): in a steady wind the scent in the air is a
 *    clean cone downwind; in a gusty one it meanders and comes in pockets: the cone swings to and
 *    fro (so a dog off its axis has it one moment and not the next) and is torn thin (a shorter
 *    reach), the more the gustier.
 *  - Its gaits by speed: walk, trot, gallop (gaitOf); and its acts: sit, lie, sniff (nose down along
 *    a line), bark, bite and hold, shake, pant (render/dogs.js draws them).
 *  - Its skills (0..1 each): tracking (follows a man's scent trail to him, out of sight: over grass
 *    and stone alike), hunting (chases what it is set on, brings it down and holds it till called
 *    off), guarding (barks at what it hears or smells: the alarm), search (sweeps an area; finding
 *    someone it sits and barks: indicates).
 *  - Its orders (commandDog: heel, range, guard, search, track, hunt, hold, out): from its handler;
 *    in a squad (dog.unit: library/models/dog.json) its squad's state gives them: a lost man to track, a place
 *    being searched, a contact to go for; what it finds goes back to the squad (an investigation, the
 *    threat moved). With nothing going on it is back at heel, or (`range`: a patrol dog, its
 *    `patrol` order) ranging ahead of the file: quartering the ground a few metres in front of the
 *    point man, nose down, never further than RANGE_LEASH from its handler; it sits by its handler
 *    when the file stops.
 *  - Its handler (dog.handlerIndex: library/models/dog.json): which of its squad's men holds the lead (0 the
 *    first of them, the point man of their file; the next one if he is down).
 * w.dogs: [{ p, yaw, mode, state, skills, side, unit, speed, gait, anim, … }].
 */
/**
 * Its ground speeds (m/s) by gait: the dog's rig file's (animals.rig.json dog, speed.*; live), each within the band its
 * legs show that gait in (walkFrom, trotFrom, gallopFrom there: render/dogs.js), so its legs match the ground it covers
 * (FEAT-305).
 */
export const GAITS = tuned('animals#dog', { walk: 1.4, trot: 3.6, gallop: 9 }, { group: 'speed' });
const BANDS = tuned('animals#dog', { walkFrom: 0.15, trotFrom: 2.2, gallopFrom: 5.5 });
export const gaitOf = (v) => (v < BANDS.walkFrom ? 'stand' : v < BANDS.trotFrom ? 'walk' : v < BANDS.gallopFrom ? 'trot' : 'gallop');
/** Ranging ahead of a file: how far in front of the point man (m), how wide it quarters, its leash from its handler. */
export const RANGE_AHEAD = 5, RANGE_SWEEP = 3, RANGE_LEASH = 15;
const BITE_DPS = 9;
/**
 * A dog's bare paw (sim/groundMarks.js beastFoot, for its prints and the snow it presses): the breed's
 * build (its withers, library/models/dog.json BREEDS) and the individual's size.
 */
export function dogFoot(d) {
  const B = BREEDS[d.breed] ?? BREEDS.shepherd, s = d.size ?? 1;
  return beastFoot({ sole: 'paw', L: B.withers * 0.16, W: B.withers * 0.135, size: s });
}

/**
 * A dog's body for a round (sim/wounds.js shoot): a sphere of rules dogHit.r × its withers (its breed's × its size)
 * round dogHit.y × its withers over its feet (src/files/rules/beastLimp.json, WP-DOGLIMP). → { r, c }.
 */
export function dogHitBody(d) {
  const wd = (BREEDS[d.breed] ?? BREEDS.shepherd).withers * (d.size ?? 1), H = LIMP.dogHit ?? { r: 0.42, y: 0.72 };
  return { r: H.r * wd, c: [d.p[0], d.p[1] + H.y * wd, d.p[2]] };
}

/**
 * A dog hurt (a round: sim/wounds.js shoot): its health down, where it came from and when; dead at 0, the killing blow
 * kept (d.killHit: where it came from, its damage, when) for its fall (render/beastLimp.js, WP-DOGLIMP), as
 * sim/fear.js hurtAnimal keeps a beast's.
 */
export function hurtDog(w, d, dmg, from = null) {
  if (!d || d.dead) return;
  d.maxHealth ??= d.health ?? 80;
  d.health = (d.health ?? d.maxHealth) - dmg;
  d.hurtT = w.time ?? 0;
  d.hurtFrom = from ? from.slice() : d.hurtFrom ?? null;
  if (d.health <= 0) {
    d.health = 0;
    d.dead = true;
    d.speed = 0;
    d.killHit = { from: from ? from.slice() : null, dmg, t: w.time ?? 0 };
    (w.events ??= []).push({ type: 'animalDown', pos: d.p.slice(), time: w.time ?? 0, name: 'dog' });
  }
}

/** The deepest water a dog casting round (search, a lost scent) goes into (m): a stream's edge, not a river. */
const WADE = CAST.wade;
/** Its scent skill (0..1): its tracking. */
// (its tracking for scent: its own override if it has one, d.tracking from its agent file (WP-TRACK2), else its tracking skill)
const noseSkill = (d) => (typeof d.tracking?.scent === 'number' ? signSkill(d, 'scent') : d.skills?.tracking ?? 0.5);

/** Every step: the scent people leave; each dog's senses, orders, moves and acts. */
export function stepDogs(sim, dt) {
  const w = sim.world;
  if (!w.dogs?.length) return;
  scentTick(sim, dt); // (once a step: the beasts on the hunt ask for it too, sim/animals.js)
  for (const d of w.dogs) {
    if (d.dead) continue;
    // (afloat in a gravity zone: sim/zoneBodies.js has it; in a time zone its own step, held in stasis: sim/timeZones.js)
    if (d.zoneFloat || (d.timeRate !== undefined && d.timeRate < 0.02)) continue;
    const ddt = d.timeRate === undefined ? dt : dt * d.timeRate;
    d.t = (d.t ?? 0) + ddt;
    // (held by a film, cinema/scriptPlayer.js: walked and put by it; its gait from its speed, a man's clip names its stand)
    if (d.actTask === 'film') {
      if (d.anim === 'idle' || d.anim === 'walk' || d.anim === 'run') d.anim = 'stand';
      d.gait = gaitOf(d.speed ?? 0);
      continue;
    }
    squadOrders(sim, d);
    think(sim, d, ddt);
    // its bare paws on soft ground and in snow (sim/snow.js): the breed's build and its size, pressed by its weight
    trackFeet(w, d, ddt, { by: 'dog', src: d, weight: d.kg ?? 32, legs: 4, foot: dogFoot(d), gauge: 0.11 * (d.size ?? 1), pace: 0.3 * (d.size ?? 1) });
    // sitting or lying: its body on the ground leaves a trail too
    if (d.anim === 'sit' || d.anim === 'lie') stampBody(w, { x: d.p[0], y: d.p[1], z: d.p[2], yaw: d.yaw ?? 0, weight: d.kg ?? 32, len: 0.7 * (d.size ?? 1), wid: 0.3 * (d.size ?? 1) });
  }
}

/**
 * How far a dog smells a man from, by where the wind blows (downwind: far) and its skill (sim/tracking.js
 * smellRange: the scent in the air, its gusts; its tracking the nose's skill).
 */
export function smellRange(d, man, wind = [0, 0], air = null) {
  return noseRange(d, man, wind, air, noseSkill(d));
}

/** Who it is after (hostile to it): what it senses of them { man, d, how } (the nearest). */
function sense(sim, d) {
  const w = sim.world;
  const wind = windOf(sim);
  const air = { gust: w.scentAir?.gust ?? 0, t: w.time ?? 0 };
  // what hides a scent in the air where its nose is: smoke most of it, flowers and tar some
  d.noseK = 1 - Math.max(SCENT_SMOKE * smokeAt(sim, d.p), SCENT_GROUND[d.ground ?? 'plain']?.mask ?? 0);
  let best = null;
  for (const m of people(sim)) {
    if (m === d.handler || !hostile(d.side ?? 'red', sideOf(m))) continue;
    const dist = Math.hypot(m.p[0] - d.p[0], m.p[2] - d.p[2]);
    let how = null;
    if (dist < smellRange(d, m, wind, air) * d.noseK) how = 'smell';
    else if (dist < 25 && sim.ai?.sees?.([d.p[0], d.p[1] + 0.6, d.p[2]], [m.p[0], m.p[1] + 1.2, m.p[2]], 25)) how = 'sight';
    if (how && (!best || dist < best.d)) best = { man: m, d: dist, how };
  }
  // what it hears: hostile noises within 1.5 × their reach
  if (!best)
    for (const n of w.noises ?? []) {
      if ((w.time ?? 0) - n.time > 1 || !n.source || typeof n.source !== 'object' || n.source === d) continue;
      if (!hostile(d.side ?? 'red', sideOf(n.source))) continue;
      const dist = Math.hypot(n.p[0] - d.p[0], n.p[2] - d.p[2]);
      if (dist < (n.loud ?? 10) * 1.5) best = { man: n.source, d: dist, how: 'hearing', p: n.p };
    }
  return best;
}

/** An order: heel (to the handler's left), range (ahead of the file), guard (here: barks), search (round p), track (from p), hunt (man), hold, out (let go). */
export function commandDog(d, cmd, arg = null) {
  if (d.cmd === cmd && d.arg === arg) return;
  d.cmd = cmd;
  d.arg = arg;
  d.mode = cmd === 'out' ? (d.patrol === 'range' ? 'range' : 'heel') : cmd;
  d.state = null;
  d.goal = null;
  d.found = null;
  d.trailT = null;
  d.lost = null;
  d.onTrail = false;
  if (cmd === 'search') d.searchAt = Array.isArray(arg) ? arg.slice() : d.p.slice();
  if (cmd === 'track') d.trackFrom = Array.isArray(arg) ? arg.slice() : d.p.slice();
  if (cmd === 'hunt') d.target = arg;
  if (cmd === 'out' || cmd === 'heel') d.target = null;
}

/** In a squad: its orders from the squad's state; what it finds back to the squad. */
function squadOrders(sim, d) {
  if (!d.unit) return;
  const w = sim.world;
  if (!d.handler || d.handler.dead) {
    const men = (w.enemies ?? []).filter((e) => e.unit === d.unit && e.squad !== 'UAV');
    d.handler = men.slice(d.handlerIndex ?? 0).find((e) => !e.dead) ?? men.find((e) => !e.dead) ?? null;
  }
  const S = sim.squadMap?.get(d.unit);
  if (!S) return;
  if (d.found && (w.time ?? 0) - d.found.t < 1 && !d.found.told) {
    d.found.told = true;
    if (S.contacted && S.threat) S.setThreat(d.found.p);
    else S.investigate(d.found.p, 'the dog has found someone');
  }
  if (d.cmd === 'hunt' && d.target && !d.target.dead) return;
  if (S.threat && S.lastSeen > -Infinity && S.time - S.lastSeen > 3) commandDog(d, 'track', S.threat);
  else if (S.threat && S.time - S.lastSeen <= 3 && (d.skills?.hunting ?? 0) > 0.3) {
    const t = sense(sim, d);
    if (t && t.d < 30) commandDog(d, 'hunt', t.man);
  } else if (S.inv && !d.found) commandDog(d, 'search', S.inv.p);
  else if (!S.threat && !S.inv && d.mode !== 'guard') commandDog(d, d.patrol === 'range' ? 'range' : 'heel');
}

/**
 * The point man of the file its handler walks in (the guard AI's: ai/enemies.js, the one he
 * follows, and the one that one follows...), or the handler himself.
 */
function pointOf(h) {
  let p = h;
  for (let k = 0; k < 12 && p.follow && !p.follow.dead; k++) p = p.follow;
  return p;
}

function think(sim, d, dt) {
  const w = sim.world;
  d.speed = 0;
  d.anim = 'stand';
  // (the ground under its nose: what it masks; looked at twice a second)
  if ((w.time ?? 0) >= (d.groundT ?? -1)) {
    d.groundT = (w.time ?? 0) + 0.5;
    d.ground = groundKind(sim, d.p);
  }
  const t = sense(sim, d);
  const barking = () => {
    if ((w.time ?? 0) >= (d.barkT ?? -9)) {
      d.barkT = (w.time ?? 0) + 0.7;
      d.anim = 'bark';
      emitSound(w, { pos: [d.p[0], d.p[1] + 0.6, d.p[2]], loudness_dB: 88, kind: 'bark', source: d });
      (w.dogEvents ??= []).push({ kind: 'bark', p: d.p.slice(), time: w.time ?? 0 });
    } else d.anim = 'bark';
  };
  // a wolf of a pack, a pet in its yard: their days by the clock, their moods (sim/animalLife.js)
  if (d.mode === 'wild') return wildDogStep(sim, d, dt, move, GAITS, t);
  if (d.mode === 'pet') return petDogStep(sim, d, dt, move, GAITS, t, barking);
  switch (d.mode ?? 'heel') {
    case 'guard': {
      if (t) {
        d.yaw = Math.atan2(t.man.p[0] - d.p[0], t.man.p[2] - d.p[2]);
        if ((d.skills?.guarding ?? 0.5) > 0) {
          barking();
          d.found = d.found?.man === t.man ? d.found : { man: t.man, p: t.man.p.slice(), t: w.time ?? 0 };
        }
      } else d.anim = 'sit';
      return;
    }
    case 'search': {
      if (t && t.how !== 'hearing') return indicate(sim, d, t, barking);
      const c = d.searchAt ?? d.p;
      if (!d.goal || Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) < 1) d.goal = castGoal(sim, d, c, 3, 15);
      if (d.goal) move(sim, d, d.goal, GAITS.trot, dt);
      d.anim = 'sniff';
      return;
    }
    case 'track': {
      // close enough to smell him in the air, or see him: found
      if (t && t.how !== 'hearing' && t.d < 9) return (d.skills?.hunting ?? 0) > 0.5 && d.cmd !== 'search' ? huntStep(sim, d, t.man, dt, barking) : indicate(sim, d, t, barking);
      const next = scentAhead(sim, d);
      if (next) {
        if (d.lost) {
          (w.dogEvents ??= []).push({ kind: 'trailFound', p: d.p.slice(), time: w.time ?? 0, after: (w.time ?? 0) - d.lost.t });
          d.lost = null;
          d.goal = null;
        }
        if (Math.hypot(next[0] - d.p[0], next[2] - d.p[2]) > 0.3) d.heading = Math.atan2(next[0] - d.p[0], next[2] - d.p[2]);
        d.onTrail = true;
        move(sim, d, next, GAITS.trot * (0.6 + 0.5 * (d.skills?.tracking ?? 0.5)), dt);
        d.anim = 'sniff';
      } else if (d.onTrail || d.lost) {
        // the trail gone under its nose (washed out, faded, covered): it casts round ahead of where
        // it lost it, wider and wider, to pick it up beyond
        if (!d.lost) {
          d.lost = { p: d.p.slice(), yaw: d.heading ?? d.yaw ?? 0, t: w.time ?? 0, k: 0, why: d.ground ?? 'plain' };
          d.onTrail = false;
          d.goal = null;
          if (d.trailT != null) d.trailT += 1e-3; // (only what is fresher than where it lost it: the trail beyond)
          (w.dogEvents ??= []).push({ kind: 'trailLost', p: d.p.slice(), time: w.time ?? 0, ground: d.lost.why });
        }
        if (!d.goal || Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) < 0.8) d.goal = castAhead(sim, d);
        if (d.goal) move(sim, d, d.goal, GAITS.walk * 1.5, dt);
        d.anim = 'sniff';
      } else {
        // no scent yet where it was put on the track: cast round there
        const c = d.trackFrom ?? d.p;
        if (!d.goal || Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) < 1) d.goal = castGoal(sim, d, c, 4, 4);
        if (d.goal) move(sim, d, d.goal, GAITS.walk, dt);
        d.anim = 'sniff';
      }
      return;
    }
    case 'hunt': {
      const m = d.target && !d.target.dead ? d.target : t?.man;
      if (!m) {
        d.mode = 'track';
        d.trackFrom = d.p.slice();
        return;
      }
      return huntStep(sim, d, m, dt, barking);
    }
    case 'hold':
      d.anim = 'sit';
      return;
    case 'range': {
      // a patrol dog ranging ahead of the file: what it scents or sees, it goes to and indicates
      // (the squad told: squadOrders); the file stopped, it comes back and sits by its handler
      const h = d.handler;
      if (t && t.how !== 'hearing') return indicate(sim, d, t, barking);
      if (!h) {
        d.anim = 'sit';
        return;
      }
      const pt = pointOf(h);
      if (!h.moving && !pt.moving) {
        d.mode = 'heel';
        think(sim, d, dt);
        d.mode = 'range';
        return;
      }
      const py = pt.yaw ?? 0;
      const sw = Math.sin((d.t ?? 0) * 0.7) * RANGE_SWEEP;
      let want = [pt.p[0] + Math.sin(py) * RANGE_AHEAD + Math.cos(py) * sw, pt.p[1], pt.p[2] + Math.cos(py) * RANGE_AHEAD - Math.sin(py) * sw];
      const lh = Math.hypot(want[0] - h.p[0], want[2] - h.p[2]);
      if (lh > RANGE_LEASH) want = [h.p[0] + ((want[0] - h.p[0]) * RANGE_LEASH) / lh, want[1], h.p[2] + ((want[2] - h.p[2]) * RANGE_LEASH) / lh];
      const dd = Math.hypot(want[0] - d.p[0], want[2] - d.p[2]);
      if (dd > 0.6) move(sim, d, want, dd > 8 ? GAITS.trot : GAITS.walk * 1.4, dt);
      d.anim = dd > 8 ? d.anim : 'sniff';
      if (t && t.d < 15 && (d.skills?.guarding ?? 0) > 0.3) barking();
      return;
    }
    case 'heel':
    default: {
      const h = d.handler;
      if (!h) {
        if (t && d.asleep) wake(d, w.time ?? 0);
        d.anim = t && (d.skills?.guarding ?? 0) > 0.3 ? (barking(), 'bark') : d.asleep ? 'lie' : 'sit';
        return;
      }
      // (on a lead from his hand, or running free about him: its link to him, FEAT-481 sim/animalLink.js)
      if (d.link && linkStep(sim, d, dt, { move: (g, s) => move(sim, d, g, s, dt), gaits: { walk: GAITS.walk, trot: GAITS.trot, run: GAITS.gallop }, anim: (k) => (d.anim = k === 'walk' ? gaitOf(d.speed ?? 0) : k) })) {
        if (t && t.d < 15 && (d.skills?.guarding ?? 0) > 0.3) barking();
        return;
      }
      // at the handler's left (a man's companion: his side of it, d.heelSide: sim/companions.js), a metre and a bit; sits when he stops
      const hy = h.yaw ?? 0;
      const want = heelSpot(h, d.heelSide);
      const dd = Math.hypot(want[0] - d.p[0], want[2] - d.p[2]);
      if (dd > 0.5) move(sim, d, want, dd > 6 ? GAITS.gallop : dd > 2 ? GAITS.trot : GAITS.walk, dt);
      else {
        d.yaw = hy;
        d.anim = h.moving ? 'stand' : 'sit';
      }
      if (t && t.d < 15 && (d.skills?.guarding ?? 0) > 0.3) barking();
    }
  }
}

/**
 * Where to cast round next (searching round c, or round where a scent was lost): a spot r0..r1 m
 * from c on dry ground, the way to it dry too (a river by the place searched is not swum over
 * and back: the patrol dog on its own bank). None found in a few tries: it noses round where it is
 * for a moment (null; tried again in a second).
 */
function castGoal(sim, d, c, r0, r1) {
  const now = sim.world.time ?? 0;
  if (now < (d.castT ?? -Infinity)) return null;
  for (let k = 0; k < 8; k++) {
    const a = simRandom() * Math.PI * 2, r = r0 + simRandom() * (r1 - r0);
    const g = [c[0] + Math.cos(a) * r, d.p[1], c[2] + Math.sin(a) * r];
    if (dryWay(sim, d.p, g)) return g;
  }
  d.castT = now + 1;
  return null;
}

/** The next spot of its cast for a lost trail (d.lost: where, which way it was going): sim/tracking.js castAhead. */
const castAhead = (sim, d) => (d.tracking?.cast === 0 ? null : castOnRings(sim, d, d.p)); // (an override of cast 0: it does not)
/** The ground from p to g above water a dog would have to swim: sim/tracking.js dryWay. */
const dryWay = (sim, p, g) => dryWayFor(sim, p, g, WADE);

/** Found him (search, track): it sits facing him and barks (indicates); what it found goes to its squad. */
function indicate(sim, d, t, barking) {
  const w = sim.world;
  const dist = t.d;
  if (dist > 3) {
    move(sim, d, t.man.p, GAITS.trot, 1 / 30);
    return;
  }
  d.yaw = Math.atan2(t.man.p[0] - d.p[0], t.man.p[2] - d.p[2]);
  d.anim = 'sit';
  barking();
  if (!d.found || d.found.man !== t.man) {
    d.found = { man: t.man, p: t.man.p.slice(), t: w.time ?? 0 };
    w.events.push({ type: 'dogFound', pos: t.man.p.slice(), time: w.time, name: d.name ?? 'the dog' });
  }
}

/** Run him down, bite and hold: he is hurt and held (slowed) till the handler calls it out. */
function huntStep(sim, d, m, dt, barking) {
  const w = sim.world;
  const dist = Math.hypot(m.p[0] - d.p[0], m.p[2] - d.p[2]);
  if (dist > 1.1) {
    move(sim, d, m.p, dist > 3 ? GAITS.gallop : GAITS.trot, dt);
    if (dist < 12 && simRandom() < dt * 2) barking();
    return;
  }
  d.anim = 'bite';
  d.yaw = Math.atan2(m.p[0] - d.p[0], m.p[2] - d.p[2]);
  d.biting = m;
  if (m.isPlayer) {
    if ((w.time ?? 0) >= (d.biteT ?? -9)) {
      d.biteT = (w.time ?? 0) + 0.8;
      (w.playerHits ??= []).push({ zone: 'legs', time: w.time, from: d.p.slice(), weapon: 'bite' });
      w.playerBitten = (w.time ?? 0) + 1; // (held by the arm or the leg: player/walk.js slows you; not w.playerHeld, a dragon's jaws)
    }
  } else {
    if (sim.ai?.damage) sim.ai.damage(m, BITE_DPS * dt);
    else m.health = (m.health ?? 100) - BITE_DPS * dt;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, (w.time ?? 0) + 0.5);
    m.heldByDog = d;
  }
  if (!d.found || d.found.man !== m) d.found = { man: m, p: m.p.slice(), t: w.time ?? 0 };
}

/** The freshest scent a nose's reach ahead of it, of anyone it is after: sim/tracking.js scentAhead. */
const scentAhead = (sim, d) => noseAhead(sim, d, noseSkill(d));

/** Towards goal at speed (round what is in the way, along a path when it has to). */
function move(sim, d, goal, speed, dt) {
  const dx = goal[0] - d.p[0], dz = goal[2] - d.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 0.05) return;
  const s = Math.min(L, speed * dt);
  const nx = d.p[0] + (dx / L) * s, nz = d.p[2] + (dz / L) * s;
  const ai = sim.ai;
  const fy = ai?.floorAt ? ai.floorAt(nx, nz, d.p[1] + 0.6) : d.p[1];
  if (fy == null || fy - d.p[1] > 0.6 || (ai?.solidAt && ai.solidAt(nx, (fy ?? d.p[1]) + 0.45, nz))) {
    // in the way: along a path round it (planned now and then)
    // (a dog's way, by the dog's profile: sim/nav.js; followed round the others by the one steering)
    if (routeStep(sim, d, goal, s, { profile: 'dog', speed })) {
      d.speed = speed;
      d.anim = gaitOf(speed);
    }
    return;
  }
  d.p = [nx, fy ?? d.p[1], nz];
  d.yaw = Math.atan2(dx, dz);
  d.speed = s / Math.max(dt, 1e-6);
  d.anim = gaitOf(d.speed);
}

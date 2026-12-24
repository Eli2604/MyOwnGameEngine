import { hostile, sideOf } from '../ai/sides.js';
import { emitSound } from '../ai/perception.js';
import { waterAtFeet } from './wading.js';
import { mudAt } from './mud.js';
import { groundMaterial } from './impact.js';
import { simRandom } from './rng.js';
import { routeStep } from './nav.js';
import { weatherWind } from './wind.js';
import { wildDogStep, petDogStep, wake } from './animalLife.js';
import { heelSpot } from './companions.js';
import { BREEDS } from '../models/dog.js';
import { beastFoot, trackFeet, stampBody } from './groundMarks.js';
import { tuned } from '../rig/rigTuning.js';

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
 *    in a squad (dog.unit: models/dog.js) its squad's state gives them: a lost man to track, a place
 *    being searched, a contact to go for; what it finds goes back to the squad (an investigation, the
 *    threat moved). With nothing going on it is back at heel, or (`range`: a patrol dog, its
 *    `patrol` order) ranging ahead of the file: quartering the ground a few metres in front of the
 *    point man, nose down, never further than RANGE_LEASH from its handler; it sits by its handler
 *    when the file stops.
 *  - Its handler (dog.handlerIndex: models/dog.js): which of its squad's men holds the lead (0 the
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
const SCENT_EVERY = 0.6, SCENT_LIFE = 1800, NOSE = 2.2;
/**
 * The ground a scent lies on: how fast it fades there (× the plain rate: SCENT_LIFE / fade is how
 * long it lasts) and how much of it other smells hide (mask 0..1).
 */
export const SCENT_GROUND = {
  plain: { fade: 1, mask: 0 },
  mud: { fade: 8, mask: 0 }, // wet mud: gone in a few minutes
  still: { fade: 15, mask: 0 }, // standing water: a couple of minutes
  water: { fade: 60, mask: 0 }, // running water carries it off: half a minute
  flowers: { fade: 1.5, mask: 0.65 }, // flowers, herbs: their own smell over it
  tar: { fade: 3, mask: 0.55 }, // road tar (pitch): it covers a trail, and it fades fast on it
};
/** Rain at its heaviest washes a trail out this many times faster; smoke at the nose masks this much. */
export const SCENT_RAIN = 10, SCENT_SMOKE = 0.9;
/** Gusts: how far the cone swings (rad at full gustiness), how much reach the tearing costs, the swing's period (s). */
export const GUST = { swing: 0.9, thin: 0.45, period: 7 };
/** Ranging ahead of a file: how far in front of the point man (m), how wide it quarters, its leash from its handler. */
export const RANGE_AHEAD = 5, RANGE_SWEEP = 3, RANGE_LEASH = 15;
const BITE_DPS = 9;
/**
 * A dog's bare paw (sim/groundMarks.js beastFoot, for its prints and the snow it presses): the breed's
 * build (its withers, models/dog.js BREEDS) and the individual's size.
 */
export function dogFoot(d) {
  const B = BREEDS[d.breed] ?? BREEDS.shepherd, s = d.size ?? 1;
  return beastFoot({ sole: 'paw', L: B.withers * 0.16, W: B.withers * 0.135, size: s });
}

/** The deepest water a dog casting round (search, a lost scent) goes into (m): a stream's edge, not a river. */
const WADE = 0.3;

/** Every step: the scent people leave; each dog's senses, orders, moves and acts. */
export function stepDogs(sim, dt) {
  const w = sim.world;
  if (!w.dogs?.length) return;
  layScent(sim, dt);
  scentAir(sim, dt);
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
    trackFeet(w, d, ddt, { by: 'dog', weight: d.kg ?? 32, legs: 4, foot: dogFoot(d), gauge: 0.11 * (d.size ?? 1), pace: 0.3 * (d.size ?? 1) });
    // sitting or lying: its body on the ground leaves a trail too
    if (d.anim === 'sit' || d.anim === 'lie') stampBody(w, { x: d.p[0], y: d.p[1], z: d.p[2], yaw: d.yaw ?? 0, weight: d.kg ?? 32, len: 0.7 * (d.size ?? 1), wid: 0.3 * (d.size ?? 1) });
  }
}

/** The people who leave scent: the soldiers and guards, and you. */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar) out.push(e);
  const pl = sim.ai?.player;
  if (pl) out.push(pl.ref ?? Object.assign(pl, { isPlayer: true }));
  return out;
}

/**
 * The ground at p for a scent: 'water' (running: a current), 'still' (standing water over a
 * paddle), 'mud', 'flowers' (wildflowers or a planted bed within a step: w.flowers, w.scentMasks),
 * 'tar' (pitch underfoot, a tarred road: w.tarAt), else 'plain'.
 */
export function groundKind(sim, p) {
  const w = sim.world;
  if (w.groundKindAt) return w.groundKindAt(p[0], p[2], p[1]) ?? 'plain'; // (a scene's own ground: a painted map, a test)
  const W = w.nx ? waterAtFeet(w, p[0], p[2], p[1]) : null;
  if (W && W.depth > 0.04) return W.speed > 0.15 ? 'water' : 'still';
  if (w.mud && mudAt(w, p[0], p[2]) > 0.35) return 'mud';
  if (flowersNear(w, p)) return 'flowers';
  if (w.tarAt?.(p[0], p[2])) return 'tar';
  if (w.mat && w.idx) {
    const m = groundMaterial(w, p);
    if (m === 'mud') return 'mud';
    if (m === 'pitch') return 'tar';
    if (m === 'water') return 'still';
  }
  return 'plain';
}
/** Wildflowers within a step of p (a 1 m hash of w.flowers, made again when their number changes), or a scene's strong-smelling bed (w.scentMasks: [{ p, r }]). */
function flowersNear(w, p) {
  for (const b of w.scentMasks ?? []) if (Math.hypot(b.p[0] - p[0], b.p[2] - p[2]) < (b.r ?? 1.5)) return true;
  const F = w.flowers;
  if (!F?.length) return false;
  if (w.flowerHashN !== F.length) {
    w.flowerHashN = F.length;
    w.flowerHash = new Map();
    for (const f of F) {
      const q = f.p ?? f;
      if (!(q?.length >= 2)) continue;
      const k = Math.floor(q[0]) * 8192 + Math.floor(q[2] ?? q[1]);
      w.flowerHash.set(k, (w.flowerHash.get(k) ?? 0) + 1);
    }
  }
  const cx = Math.floor(p[0]), cz = Math.floor(p[2]);
  let n = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += w.flowerHash.get((cx + a) * 8192 + cz + b) ?? 0;
  return n >= 3; // (a patch of them, not one daisy)
}
/**
 * What is left of a crumb of scent now (0..1): it fades over SCENT_LIFE, faster by its ground
 * (c.k) and by the rain that has fallen on it since (w.scentWash), and what is left is partly hidden
 * by the smells of its ground (c.m).
 */
export function scentStrength(w, c, now = w.time ?? 0) {
  const age = (now - c.t + (w.scentWash ?? 0) - (c.w0 ?? 0)) * (c.k ?? 1);
  return Math.max(0, 1 - age / SCENT_LIFE) * (1 - (c.m ?? 0));
}
/** Smoke at the dog's nose (0..1: the air cell's smoke against a thick room's). */
function smokeAt(sim, p) {
  const w = sim.world;
  if (w.smokeAt) return Math.min(1, w.smokeAt(p[0], p[1] + 0.3, p[2]));
  if (!w.smoke || !sim.airCellAt) return 0;
  const c = sim.airCellAt(p[0], p[1] + 0.3, p[2]);
  return c >= 0 ? Math.min(1, (8700 * w.smoke[c]) / w.ah ** 3 / 0.4) : 0;
}
/** How faint a trail it still follows (a share of a fresh one): a keen nose to the last trace. */
const faintest = (d) => 0.25 * (1 - (d.skills?.tracking ?? 0.5));

/**
 * The wind's gustiness (0 steady .. 1 squally), kept in w.scentAir: how much its strength and
 * direction vary over the last half minute (the weather's own drift comes through as that), or
 * what the weather says outright (weather.gustiness; weather.turbulence adds to it).
 */
function scentAir(sim, dt) {
  const w = sim.world;
  const A = (w.scentAir ??= { u: null, v: 0, gust: 0 });
  const wind = windOf(sim);
  A.u ??= wind.slice();
  const a = Math.min(1, dt / 30);
  const du = Math.hypot(wind[0] - A.u[0], wind[1] - A.u[1]);
  A.u[0] += (wind[0] - A.u[0]) * a;
  A.u[1] += (wind[1] - A.u[1]) * a;
  A.v += (du * du - A.v) * a;
  const U = Math.hypot(A.u[0], A.u[1]);
  const measured = U > 0.3 ? Math.min(1, (Math.sqrt(A.v) / U) * 2.5) : 0;
  const W = sim.weather ?? {};
  A.gust = Math.max(0, Math.min(1, Math.max(measured, W.gustiness ?? 0) + 0.5 * (W.turbulence ?? 0)));
  return A;
}

function layScent(sim, dt = 0) {
  const w = sim.world;
  const S = (w.scent ??= new Map());
  const now = w.time ?? 0;
  // rain on the trails: seconds of fading added to every crumb laid before it
  const rain = Math.max(0, Math.min(1, sim.weather?.rain ?? 0));
  if (rain > 0) w.scentWash = (w.scentWash ?? 0) + rain * SCENT_RAIN * dt;
  for (const m of people(sim)) {
    const key = m.isPlayer ? 'player' : m;
    let L = S.get(key);
    if (!L) S.set(key, (L = []));
    const last = L[L.length - 1];
    if (!last || Math.hypot(m.p[0] - last.p[0], m.p[2] - last.p[2]) >= SCENT_EVERY) {
      const G = SCENT_GROUND[groundKind(sim, m.p)] ?? SCENT_GROUND.plain;
      L.push({ p: [m.p[0], m.p[1], m.p[2]], t: now, k: G.fade, m: G.mask, w0: w.scentWash ?? 0 });
    }
    while (L.length && now - L[0].t > SCENT_LIFE) L.shift();
  }
}

/**
 * How far a dog smells a man from, by where the wind blows (downwind: far) and its skill.
 * air ({ gust 0..1, t s }): a gusty wind's plume: it swings to and fro about the mean wind
 * (GUST.swing rad at full gustiness, over GUST.period s; each man's plume by its own phase) and is
 * torn into pockets (the downwind reach thinner by up to GUST.thin, pulsing). A steady wind (no
 * air, gust 0): the clean cone.
 */
export function smellRange(d, man, wind = [0, 0], air = null) {
  const dx = d.p[0] - man.p[0], dz = d.p[2] - man.p[2];
  const L = Math.hypot(dx, dz) || 1;
  const U = Math.hypot(wind[0], wind[1]);
  const g = Math.max(0, Math.min(1, air?.gust ?? 0));
  let wx = wind[0], wz = wind[1], thin = 1;
  if (g > 0 && U > 0.3) {
    const t = air.t ?? 0, ph = ((man.p[0] * 0.37 + man.p[2] * 0.61) % 6.283) + (air.phase ?? 0);
    // (two beats that never line up: a meander, not a pendulum)
    const sw = g * GUST.swing * (0.62 * Math.sin((6.283 * t) / GUST.period + ph) + 0.38 * Math.sin((6.283 * t) / (GUST.period * 0.37) + 2.1 * ph));
    const c = Math.cos(sw), s = Math.sin(sw);
    wx = wind[0] * c - wind[1] * s;
    wz = wind[0] * s + wind[1] * c;
    thin = 1 - g * GUST.thin * (0.5 + 0.5 * Math.sin((6.283 * t) / (GUST.period * 0.23) + 3.3 * ph));
  }
  // (the wind from him to the dog: cos of the angle between it and the line to the dog)
  const down = U > 0.3 ? (wx * dx + wz * dz) / (U * L) : 0;
  const k = 0.5 + 0.5 * (d.skills?.tracking ?? 0.5);
  return k * (down > 0 ? 10 + 45 * down * Math.min(1, U / 3) * thin : 8 + 4 * down);
}
const windOf = (sim) => {
  const v = weatherWind(sim.weather);
  return [v[0], v[2]];
};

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

/** The cast for a lost trail: the angles off the way it was going, tried in turn at each ring out. */
const CAST = { arcs: [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4, Math.PI], r0: 3, step: 2.5, rings: 6 };
/**
 * The next spot of its cast for a lost trail (d.lost: where, which way it was going): ahead first,
 * then to either side, then behind, on a ring CAST.r0 m out; the next ring CAST.step m wider, to
 * CAST.rings of them (then round again from the first). Only dry ground, by a dry way (dryWay): a
 * river the trail went into is cast along its bank, not swum. null: nowhere dry this second.
 */
function castAhead(sim, d) {
  const now = sim.world.time ?? 0;
  if (now < (d.castT ?? -Infinity)) return null;
  const Lo = d.lost, n = CAST.arcs.length;
  for (let tries = 0; tries < n * CAST.rings; tries++) {
    const k = Lo.k++ % (n * CAST.rings);
    const a = Lo.yaw + CAST.arcs[k % n], r = CAST.r0 + CAST.step * Math.floor(k / n);
    const g = [Lo.p[0] + Math.sin(a) * r, d.p[1], Lo.p[2] + Math.cos(a) * r];
    if (dryWay(sim, d.p, g)) return g;
  }
  d.castT = now + 1;
  return null;
}

/** The ground from p to g (every metre) above water a dog would have to swim (sim/wading.js: a river, the sea, a flood). */
function dryWay(sim, p, g) {
  const w = sim.world, ai = sim.ai;
  const L = Math.hypot(g[0] - p[0], g[2] - p[2]);
  const n = Math.max(1, Math.ceil(L));
  let y = p[1];
  for (let i = 1; i <= n; i++) {
    const x = p[0] + ((g[0] - p[0]) * i) / n, z = p[2] + ((g[2] - p[2]) * i) / n;
    const fy = ai?.floorAt ? ai.floorAt(x, z, y + 1.5) : y;
    if (fy == null) return false;
    const W = waterAtFeet(w, x, z, fy);
    if (W && W.depth > WADE) return false;
    y = fy;
  }
  return true;
}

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

/** The freshest scent a nose's reach ahead of it, of anyone it is after: the next step along the trail. */
function scentAhead(sim, d) {
  const w = sim.world;
  let best = null;
  for (const [key, L] of w.scent ?? []) {
    const who = key === 'player' ? sim.ai?.player : key;
    if (!who || who === d.handler || !hostile(d.side ?? 'red', key === 'player' ? 'blue' : sideOf(key))) continue;
    // the crumbs within its nose's reach; on to the freshest of them, a little past the one it is at
    // (not back along what it has already followed: d.trailT; nor a crumb too faint for it: faded
    // by its ground or the rain, masked by flowers or tar, or all of it lost in smoke at its nose)
    const need = faintest(d), now = w.time ?? 0, nose = d.noseK ?? 1;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      if (d.trailT != null && c.t < d.trailT) break;
      const dd = Math.hypot(c.p[0] - d.p[0], c.p[2] - d.p[2]);
      if (dd > NOSE) continue;
      if (scentStrength(w, c, now) * nose <= need) continue;
      if (!best || c.t > best.t) best = { ...c, i, L };
      break;
    }
  }
  if (!best) return null;
  d.trailT = Math.max(d.trailT ?? -Infinity, best.t);
  // (the crumb after it: the way he went)
  const nx = best.L[Math.min(best.L.length - 1, best.i + 2)];
  // (already there with nothing fresher in reach: the trail ends under its nose)
  if (best.i + 2 < best.L.length && Math.hypot(nx.p[0] - d.p[0], nx.p[2] - d.p[2]) < 0.3) return null;
  return nx.p;
}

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

import { timeOf } from './clock.js';
import { seasonOf } from './insects.js';
import { emitSound } from '../ai/perception.js';
import { simRandom } from './rng.js';
import { SPECIES } from '../files/creatures.js';
import { moultProgress } from './featherMoult.js';
import TRACKING from '../files/rules/tracking.json' with { type: 'json' };
import WOLF_RULES from '../files/rules/wolfPack.json' with { type: 'json' };

/**
 * The animals' days, years and moods (PLAN3 FE): one place the creatures of sim/animals.js (cats,
 * the hoofed, birds …), sim/herds.js and sim/dogs.js (dogs, wolves) ask "is it my time to sleep,
 * graze, hunt, sing; what season is it for me; how do I feel".
 *
 *  - **The day** (`dayParts`, through the one clock: sim/clock.js timeOf): dawn, day, dusk and night
 *    as weights 0..1 by the sun's height and side. Each species' rhythm (`RHYTHMS`: how active it
 *    is in each) gives its activity now (`activityOf`); under its own threshold (each animal its
 *    own, by its seed) it sleeps (`a.asleep`): lies down (a bird on its perch), its senses dulled
 *    (it wakes to a man close or a loud noise, and stays up a minute). Deer graze at dawn and dusk
 *    and lie up by day and at night; wolves hunt at dusk and through the night and rest by day; the
 *    birds sing hardest at dawn (the dawn chorus: `songRate`) and roost at night; owls hoot and bats
 *    fly at night; cattle and horses graze by day and lie down at night.
 *  - **The year** (`yearOf`): the season (sim/insects.js seasonOf), the coat (`coat` 0 summer .. 1
 *    winter: the winter coat longer and duller, moulted in spring, grown in autumn; drawn by every
 *    coat through render/furShade.js CREATURE_WX.z), the windows of each species (`in`): the rut
 *    (a stag's roar in autumn, a boar's in early winter), the young (born to the herd's hinds and
 *    sows in spring, growing over the year), hibernation (snakes, bats, a hedgehog's, a bear's:
 *    gone to their winter quarters, `a.dormant`), migration (swallows away for the winter), the herds
 *    down to their winter grazing (the lowest ground round their range: `homeOf`).
 *  - **Wolves** (`wildDogStep`: a dog whose start is 'wild', a pack of those of one name): they lie
 *    up at their den by day, gather and howl at dusk and through the night, roam their range at a
 *    trot in file behind the leader, and hunt: at dusk and night the pack goes for the nearest deer
 *    (or other hoofed beast), gallops it down, bites; the herd flees them (`wildThreat`). Shy of
 *    people: off from a man come close.
 *  - **Pets** (`petDogStep`, a dog started 'pet'): it pads round its yard, sleeps, comes to you
 *    wagging, barks at a stranger, and a bang sends it cowering to its corner.
 *  - **Moods** (`stepMoods`: a dog's, a wolf's, a cat's and its kin's, near an eye): what it hears
 *    (w.noises: each sound's level at its ears by its loudness and distance; the loudest of the last
 *    moments, `c.heard`), fear (a bang, its flight, a fire), anger (barking at a man, biting, a cat
 *    snarling), joy (a pet with you near and calm), alertness and sleep, eased in, give `c.mood`:
 *    the ears (turned towards the sound and pricked by its level; flat in fear or anger; drooping at
 *    rest), the tail (wagging, tucked, lashing, held high, low), hackles and fur up (a cat's arched
 *    back and bushed tail), the lips back off the teeth, the eyes wide, narrow or shut. The drawing
 *    (render/dogs.js, render/animals.js) shows them close up by the tier (render/quality.js
 *    TIER_SECTIONS.animalLife).
 *
 * Cost: the rhythms a scan of the creatures every LIFE_EVERY s (no allocation); the moods only for
 * those within MOOD_NEAR of an eye, a pass over the noises of the last second each.
 */
const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const LIFE_EVERY = 0.5; // s between the rhythm scans
export const MOOD_NEAR = 60; // m from an eye within which the moods are kept
export const WAKE_STAY = 60; // s a woken animal stays up
export const DEEP_SLEEP = 0.15; // with the clock standing still: asleep only under this activity (night for the day's animals, day for the night's)

/**
 * Each species' day and year. a: how active it is at [dawn, day, dusk, night] (0..1); sleep: under
 * this activity it sleeps (± its own share); graze: it grazes (dawn and dusk the most); hunts: when it
 * hunts; song: it sings (× by the part of the day); hoot: it calls at night; windows (days of the year,
 * the northern hemisphere's; wrapping over the new year): rut, young (born), hibernate, away
 * (migrated); coat: how much winter coat it grows (0..1); winterGround: the herd goes down to its
 * lowest ground for the winter.
 */
export const RHYTHMS = {
  deer: { a: [1, 0.3, 1, 0.5], sleep: 0.45, graze: true, rut: [258, 300], young: [152, 175], coat: 1, winterGround: true },
  boar: { a: [0.7, 0.2, 0.9, 0.95], sleep: 0.45, rut: [320, 355], young: [80, 115], coat: 0.8, winterGround: true },
  fox: { a: [0.85, 0.2, 0.9, 0.9], sleep: 0.4, coat: 1 },
  horse: { a: [0.85, 1, 0.85, 0.3], sleep: 0.4, graze: true, coat: 0.8 },
  cattle: { a: [0.85, 1, 0.85, 0.25], sleep: 0.4, graze: true, coat: 0.5 },
  sheep: { a: [0.85, 1, 0.85, 0.25], sleep: 0.4, graze: true, young: [75, 110], coat: 0.3 },
  goat: { a: [0.85, 1, 0.8, 0.2], sleep: 0.4, graze: true, young: [60, 120], coat: 0.5 },
  elephant: { a: [0.8, 1, 0.8, 0.4], sleep: 0.35, graze: true, coat: 0 },
  cat: { a: [0.9, 0.35, 0.9, 0.6], sleep: 0.45, coat: 0.4 },
  tiger: { a: [0.9, 0.3, 0.9, 0.8], sleep: 0.4, coat: 0.3 },
  leopard: { a: [0.9, 0.3, 0.9, 0.85], sleep: 0.4, coat: 0.2 },
  lion: { a: [0.85, 0.25, 0.9, 0.8], sleep: 0.4, coat: 0.1 },
  squirrel: { a: [0.9, 1, 0.6, 0], sleep: 0.4, coat: 0.8 },
  rabbit: { a: [1, 0.4, 1, 0.6], sleep: 0.4, graze: true, coat: 0.6, young: [90, 200] },
  mouse: { a: [0.6, 0.3, 0.8, 1], sleep: 0.4, coat: 0.3 },
  adder: { a: [0.3, 1, 0.3, 0], sleep: 0.4, hibernate: [290, 75] },
  grassSnake: { a: [0.3, 1, 0.3, 0], sleep: 0.4, hibernate: [285, 90] },
  songbird: { a: [1, 0.8, 0.7, 0], sleep: 0.3, song: [3, 1, 0.8, 0], coat: 0.2 },
  chicken: { a: [1, 1, 0.7, 0], sleep: 0.3, coat: 0.1 },
  starling: { a: [0.9, 1, 0.8, 0], sleep: 0.3, coat: 0.2 },
  crow: { a: [0.85, 1, 0.75, 0], sleep: 0.3 },
  gull: { a: [0.85, 1, 0.75, 0.05], sleep: 0.3 },
  pigeon: { a: [0.85, 1, 0.7, 0], sleep: 0.3 },
  // (WP-BIRDS3: a magpie's day a crow's; a mallard about at dawn and dusk and some of the night, on its water)
  magpie: { a: [0.9, 1, 0.75, 0], sleep: 0.3 },
  mallard: { a: [0.95, 0.85, 0.95, 0.3], sleep: 0.3 },
  buzzard: { a: [0.5, 1, 0.5, 0], sleep: 0.3 },
  eagle: { a: [0.5, 1, 0.5, 0], sleep: 0.3 },
  owl: { a: [0.6, 0, 0.9, 1], sleep: 0.3, hoot: true },
  bat: { a: [0, 0, 1, 0.9], sleep: 0.35, hibernate: [305, 95], roost: true },
  swallow: { a: [0.9, 1, 0.9, 0], sleep: 0.3, away: [275, 105], song: [1.5, 1, 0.6, 0] },
  wolf: { a: [1, 0.25, 1, 0.9], sleep: 0.45, hunts: true, howl: true, young: [115, 140], coat: 1 },
  dog: { a: [0.8, 0.8, 0.8, 0.25], sleep: 0.35, coat: 0.4 },
  // (not in the engine yet, their years ready for them: a bear and a hedgehog sleep the winter through)
  bear: { a: [0.9, 0.6, 0.9, 0.3], sleep: 0.45, hibernate: [320, 90], coat: 1 },
  hedgehog: { a: [0.2, 0, 0.9, 1], sleep: 0.4, hibernate: [300, 100] },
};
export const rhythmKey = (c) => (c.breed ? (c.breed === 'wolf' ? 'wolf' : 'dog') : c.species);
export const rhythmOf = (c) => RHYTHMS[rhythmKey(c)] ?? null;

/**
 * The parts of the day (0..1 each) by the sun: dawn and dusk round the horizon (from ~12° under it
 * to ~8° over, the morning's or the evening's by its side of the sky), day over that, night under.
 * No clock (a weather without a time): midday.
 */
export function dayParts(tm) {
  if (!tm || !tm.known) return { dawn: 0, day: 1, dusk: 0, night: 0, morning: true, unknown: true };
  const el = tm.elevation;
  const twi = sstep(-13, -7, el) * (1 - sstep(4, 10, el));
  const day = sstep(4, 10, el);
  const night = 1 - sstep(-13, -7, el);
  const morning = tm.hour < 12.5;
  return { dawn: morning ? twi : 0, day, dusk: morning ? 0 : twi, night, morning };
}

/** How active a creature of rhythm R is now (0..1): its weights by the day's parts. */
export function activityOf(R, P) {
  if (!R) return 1;
  const a = R.a;
  return clamp01(a[0] * P.dawn + a[1] * P.day + a[2] * P.dusk + a[3] * P.night);
}

/** Is day d of the year within [a, b] (wrapping over the new year)? */
export const inWindow = (d, W) => !!W && (W[0] <= W[1] ? d >= W[0] && d <= W[1] : d >= W[0] || d <= W[1]);

/**
 * The year now: { day (of the year, as the north's: the south's shifted half a year), season, coat
 * (0 the summer coat .. 1 the full winter one: grown through the autumn, moulted in the spring), moult
 * (0..1: how hard the coats change now) }.
 */
export function yearOf(sim) {
  const W = sim?.weather ?? {};
  const tm = timeOf(sim);
  const south = (W.latitude ?? 52) < 0;
  const day = south ? ((tm.day + 182 - 1) % 365) + 1 : tm.day;
  const c = Math.cos((TAU * (day - 10)) / 365);
  const coat = sstep(-0.6, 0.3, c);
  return { day, season: seasonOf({ ...W, day: tm.day }), coat, moult: clamp01(1 - Math.abs(coat * 2 - 1)) };
}

/** The dawn chorus: how much more often the songbirds sing now (× their own rate; 0 at night). */
export function songRate(sim, R = RHYTHMS.songbird) {
  const P = dayParts(timeOf(sim));
  const s = R.song ?? [1, 1, 1, 0];
  return s[0] * P.dawn + s[1] * P.day + s[2] * P.dusk + s[3] * P.night;
}

const isAnimalCreature = (c) => !!c.species;
/** Its own share of the threshold (each sleeps and wakes a little apart from the others). */
const ownShare = (c) => {
  if (c._share == null) {
    const s = Number.isFinite(c.seed) ? c.seed * 7.13 : c.p ? c.p[0] * 0.37 + c.p[2] * 0.61 : 0.5;
    c._share = ((s % 1) + 1) % 1;
  }
  return c._share;
};

/**
 * Every step (cheap: the scan itself every LIFE_EVERY s): each creature's rhythm and year (c.life),
 * its sleep, its winter quarters and its migration; the herds' young; the wolves' howls and the
 * owls' hoots. Sets w.coatSeason (the coats' winter share, drawn by render/furShade.js).
 */
export function stepAnimalLife(sim, dt) {
  const w = sim.world;
  if (!(dt > 0) || (!w.animals?.length && !w.dogs?.length)) return;
  const now = w.time ?? 0;
  if (w._lifeT != null && now - w._lifeT < LIFE_EVERY && now >= w._lifeT) return;
  w._lifeT = now;
  const tm = timeOf(sim);
  const P = dayParts(tm);
  P.fixed = !tm.running; // (a clock that stands still: only the deep of its sleeping time, so a scene set at 10 am is not a sleeping one)
  const Y = yearOf(sim);
  w.coatSeason = Y.coat;
  w.dayParts = P;
  w.year = Y;
  const born = [];
  for (const c of w.animals ?? []) lifeOf(sim, c, P, Y, now, born);
  for (const c of w.dogs ?? []) lifeOf(sim, c, P, Y, now, null);
  for (const b of born) w.animals.push(b);
}

function lifeOf(sim, c, P, Y, now, born) {
  if (c.dead) return;
  const R = rhythmOf(c);
  if (!R) return;
  // (no time of day in the weather: no day to keep; awake, as before the clock was asked)
  const act = P.unknown ? 1 : activityOf(R, P);
  const L = (c.life ??= {});
  L.active = act;
  L.part = P.night > 0.5 ? 'night' : P.dawn > 0.5 ? 'dawn' : P.dusk > 0.5 ? 'dusk' : 'day';
  L.graze = R.graze ? clamp01(P.dawn + P.dusk + 0.4 * P.day) : 0;
  L.hunt = R.hunts ? clamp01(P.dusk + P.night * 0.9 + P.dawn * 0.5) : 0;
  L.rut = inWindow(Y.day, R.rut);
  L.coat = (R.coat ?? 0) * Y.coat;
  // a bird's moult (WP-BIRDS3, sim/featherMoult.js): how far through it now, each bird a little apart by its share (its
  // object's moult param: c.moultSet, -1 none); drawn as the gaps in its wings, its tail and its body (render/feathers.js)
  if (SPECIES[c.species]?.kind === 'bird') c.moultK = c.moultSet ?? moultProgress(Y.day, c.species, ownShare(c));
  // winter quarters, migration (the animal gone: not drawn, not thinking, till its time comes round)
  const dorm = inWindow(Y.day, R.hibernate) ? 'hibernate' : inWindow(Y.day, R.away) ? 'away' : R.roost && act < 0.2 ? 'roost' : null;
  if (dorm !== (c.dormant ?? null)) {
    if (dorm && (c.fear || c.air) && dorm === 'roost') {
      // (a bat still out: it goes in when it lands)
    } else {
      c.dormant = dorm;
      if (dorm) (c.asleep = true), (c.speed = 0);
    }
  }
  if (c.dormant) return;
  // sleep: under its threshold (± its own share), not frightened, not woken lately; a bird only perched
  const thr = Math.min(P.fixed ? DEEP_SLEEP : 1, R.sleep + (ownShare(c) - 0.5) * 0.2);
  const woken = c.wokeT != null && now - c.wokeT < WAKE_STAY && now >= c.wokeT;
  const busy = c.fear || c.charge || c.leap || c.air || c.hunting || (c.mode && c.mode !== 'wild' && c.mode !== 'pet' && c.mode !== 'heel') || c.handler;
  const sleepy = act < thr && !woken && !busy;
  if (sleepy && !c.asleep) (c.asleep = true), (c.sleptT = now);
  else if (!sleepy && c.asleep && act > thr + 0.08) c.asleep = false;
  else if (busy) c.asleep = false;
  // the young: born in their window to the females of a herd that has a male (one each a year, half of them), as the running clock goes through it
  if (born && !P.fixed && R.young && isAnimalCreature(c) && !c.male && !c.young && inWindow(Y.day, R.young) && c.bornYear !== (sim.weather?.year ?? 0)) {
    c.bornYear = sim.weather?.year ?? 0;
    if (ownShare(c) < 0.55 && (SPECIES[c.species]?.kind === 'ungulate' || c.species === 'rabbit')) {
      const y = { ...c, p: [c.p[0] + 0.6, c.p[1], c.p[2] + 0.4], home: (c.home ?? c.p).slice(), size: (c.size ?? 1) * 0.42, young: true, mother: c, bornDay: Y.day, seed: (ownShare(c) * 7.31) % 1, life: { ...L }, act: null, fear: null, alert: null, feet: null, feetAt: null, seen: null, sensed: null, senseT: null, lodN: 0, lodDt: 0 };
      for (const key of ['groom', 'id', '_share', 'mood', 'asleep', 'wokeT']) delete y[key];
      born.push(y);
      if (c.herdKey && sim.world.herds?.[c.herdKey]) sim.world.herds[c.herdKey].members.push(y);
    }
  }
  // the young grow over their first year
  if (c.young && c.mother) {
    const age = (Y.day - (c.bornDay ?? Y.day) + 365) % 365;
    c.size = (c.mother.size ?? 1) * (0.42 + 0.5 * Math.min(1, age / 300));
  }
  // the calls of the night: a wolf pack's howl, an owl's hoot
  if (R.hoot && act > 0.5 && !c.air && now >= (c.hootT ?? 0)) {
    c.hootT = now + 6 + simRandom() * 14;
    callOut(sim, c, 'hoot', 78);
  }
}

/** A call heard (the sound: audio/forestSounds.js; for the others to hear: w.noises, a call of the wild). */
function callOut(sim, c, call, dB, extra = {}) {
  const w = sim.world;
  const pos = [c.p[0], c.p[1] + (c.species ? (SPECIES[c.species]?.shoulder ?? 0.3) : 0.7), c.p[2]];
  emitSound(w, { pos, loudness_dB: dB, kind: call === 'howl' ? 'howl' : 'call', source: c });
  (w.events ??= []).push({ type: 'wildCall', call, pos, time: w.time ?? 0, seed: ownShare(c), ...extra });
}

/** Wake it (a man close, a loud noise): it stays up a minute. */
export function wake(c, now) {
  c.asleep = false;
  c.wokeT = now;
}

/**
 * Where a herd keeps now: its home, or for the winter (its rhythm's winterGround, the coat's share
 * over a half) the lowest ground round it (found once: 12 ways out at 1.5 and 2.5 × its range).
 */
export function homeOf(sim, a, H) {
  const home = H.members[0]?.home ?? a.p;
  const R = rhythmOf(a);
  if (!R?.winterGround || !((a.life?.coat ?? 0) / (R.coat || 1) > 0.5)) return home;
  if (!H.winterHome) {
    const floorAt = sim.ai?.floorAt;
    let best = home, by = floorAt ? (floorAt(home[0], home[2], home[1] + 40) ?? home[1]) : home[1];
    const r0 = a.range ?? 12;
    const S = sim.world.size;
    if (floorAt)
      for (const k of [1.5, 2.5])
        for (let i = 0; i < 12; i++) {
          const x = home[0] + Math.cos((i * TAU) / 12) * r0 * k, z = home[2] + Math.sin((i * TAU) / 12) * r0 * k;
          if (S && (x < 2 || z < 2 || x > S[0] - 2 || z > S[2] - 2)) continue;
          const y = floorAt(x, z, home[1] + 60);
          if (y != null && y < by - 0.5) (by = y), (best = [x, y, z]);
        }
    H.winterHome = best;
  }
  return H.winterHome;
}

/**
 * A hunting wolf near a hoofed animal or a fox (within its fleeing distance × 1.3), or a big cat charging (or at the
 * bite) within its fleeing distance × tracking.json beasts.prey.alarm (FEAT-338, WP-TRACK2: the stalk unseen):
 * { p, d, dog | cat } or null.
 */
export function wildThreat(sim, a, S) {
  const w = sim.world;
  let best = null;
  const reach = (S.fleeAt ?? 20) * WOLF.preyFlees;
  for (const d of w.dogs ?? []) {
    if (d.dead || d.mode !== 'wild' || !d.hunting) continue;
    const dist = Math.hypot(d.p[0] - a.p[0], d.p[2] - a.p[2]);
    if (dist < reach && (!best || dist < best.d)) best = { p: d.p, d: dist, dog: d };
  }
  const catReach = (S.fleeAt ?? 20) * TRACKING.beasts.prey.alarm;
  for (const c of chargingCats(w)) {
    if (c === a) continue;
    const dist = Math.hypot(c.p[0] - a.p[0], c.p[2] - a.p[2]);
    if (dist < catReach && (!best || dist < best.d)) best = { p: c.p, d: dist, cat: c };
  }
  return best;
}
/** The big cats charging or at the bite now (looked for once a step). */
function chargingCats(w) {
  const now = w.time ?? 0;
  if (w.chargingCatsT !== now || !w.chargingCats) {
    w.chargingCatsT = now;
    w.chargingCats = (w.animals ?? []).filter((c) => c.hunts && !c.dead && c.prey && !c.prey.dead && !c.scared && (c.huntPhase === 'charge' || c.huntPhase === 'bite'));
  }
  return w.chargingCats;
}

/* ─────────────────────────────── wolves ─────────────────────────────── */

/** The pack of a wild dog: the wild dogs of its pack name (or all the unnamed together). */
export function packOf(w, d) {
  const key = d.pack || 'pack';
  const P = (w.packs ??= {});
  if (!P[key]) P[key] = { key, members: (w.dogs ?? []).filter((x) => x.mode === 'wild' && (x.pack || 'pack') === key), den: d.p.slice(), goal: null, goalT: -1, prey: null, howlT: -1 };
  return P[key];
}

/** A wolf pack's numbers (src/files/rules/wolfPack.json, moved from here unchanged: WP-GROUPFLOW2; the Groups editor's wolves graph reads them there too). */
export const WOLF = JSON.parse(JSON.stringify(WOLF_RULES.wolves));
const PACK_RANGE = WOLF.range, WOLF_SHY = WOLF.shy;
/**
 * A wolf's turn (sim/dogs.js think, mode 'wild'): sleeping at the den by day; with the pack at dusk
 * and night: howling, roaming, hunting the nearest hoofed beast; off from people come close.
 * move(sim, d, goal, speed, dt): the dogs' own steering.
 */
export function wildDogStep(sim, d, dt, move, GAITS, sensed) {
  const w = sim.world;
  const now = w.time ?? 0;
  const P = packOf(w, d);
  const lead = P.members.find((m) => !m.dead) ?? d;
  d.hunting = false;
  // people: shy, off from them (and up, if asleep): whoever it senses (sim/dogs.js), or any man close
  const man = sensed && sensed.how !== 'hearing' ? sensed : nearestMan(sim, d, d.asleep ? WOLF_SHY * WOLF.sleepyShy : WOLF_SHY);
  if (man && man.d < WOLF_SHY) {
    if (d.asleep) wake(d, now);
    d.fear = { from: man.man.p.slice(), until: now + WOLF.fear };
  }
  if (d.fear && now < d.fear.until) {
    const f = d.fear.from;
    const dx = d.p[0] - f[0], dz = d.p[2] - f[2], L = Math.hypot(dx, dz) || 1;
    move(sim, d, [d.p[0] + (dx / L) * 6, d.p[1], d.p[2] + (dz / L) * 6], L < 15 ? GAITS.gallop : GAITS.trot, dt);
    return;
  }
  d.fear = null;
  if (d.asleep) {
    // lying up at the den, curled
    const spot = denSpot(P, d);
    if (Math.hypot(spot[0] - d.p[0], spot[2] - d.p[2]) > 0.8) return void move(sim, d, spot, GAITS.walk, dt);
    d.anim = 'lie';
    return;
  }
  const L = d.life ?? {};
  // the howl: the pack gathered (at the den or round the leader), at night, now and then; the leader starts, the others join in
  if (d === lead && (L.part === 'night' || L.part === 'dusk') && now >= (P.howlT ?? 0)) {
    P.howlT = now + WOLF.howlEvery[0] + simRandom() * WOLF.howlEvery[1];
    P.howling = now;
    for (const m of P.members) if (!m.dead) m.howlAt = now + (m === lead ? 0 : 0.6 + simRandom() * 2.5);
  }
  if (d.howlAt != null && now >= d.howlAt) {
    d.howlAt = null;
    d.howlUntil = now + 3.5 + simRandom() * 2;
    callOut(sim, d, 'howl', 100, { voice: ownShare(d) });
  }
  if (d.howlUntil != null && now < d.howlUntil) {
    d.anim = 'howl';
    return;
  }
  // the hunt: the leader picks the prey (the nearest hoofed beast in the range), the others follow it in
  if ((L.hunt ?? 0) > WOLF.hunt) {
    if (d === lead && (!P.prey || P.prey.dead || now > (P.preyT ?? 0))) {
      P.prey = nearestPrey(w, P.den, PACK_RANGE * WOLF.preyReach);
      P.preyT = now + WOLF.preyFor;
    }
    const prey = P.prey;
    if (prey && !prey.dead) {
      d.hunting = true;
      const dist = Math.hypot(prey.p[0] - d.p[0], prey.p[2] - d.p[2]);
      if (dist < WOLF.bite) {
        d.anim = 'bite';
        d.yaw = Math.atan2(prey.p[0] - d.p[0], prey.p[2] - d.p[2]);
        prey.hurtT = now;
        prey.hurtFrom = d.p.slice();
        prey.bitten = (prey.bitten ?? 0) + dt;
        if (prey.bitten > WOLF.pullDown) prey.dead = true; // (pulled down)
        return;
      }
      // (in file behind the leader till close, then all at a gallop)
      const want = dist < WOLF.gallopAt || d === lead ? prey.p : behind(P, d, lead);
      move(sim, d, want, dist < WOLF.gallopAt ? GAITS.gallop : GAITS.trot, dt);
      return;
    }
  }
  // roaming the range (active), or resting near the den
  if ((L.active ?? 1) < WOLF.rest) {
    const spot = denSpot(P, d);
    if (Math.hypot(spot[0] - d.p[0], spot[2] - d.p[2]) > 1.5) move(sim, d, spot, GAITS.walk, dt);
    else d.anim = 'sit';
    return;
  }
  if (d === lead) {
    if (!P.goal || now > P.goalT || Math.hypot(P.goal[0] - d.p[0], P.goal[2] - d.p[2]) < 2) {
      const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * PACK_RANGE * WOLF.roam;
      const S = w.size;
      P.goal = [Math.max(3, Math.min((S?.[0] ?? 1e4) - 3, P.den[0] + Math.cos(ang) * r)), d.p[1], Math.max(3, Math.min((S?.[2] ?? 1e4) - 3, P.den[2] + Math.sin(ang) * r))];
      P.goalT = now + WOLF.roamFor;
    }
    move(sim, d, P.goal, GAITS.trot * 0.6, dt);
  } else {
    const want = behind(P, d, lead);
    const dd = Math.hypot(want[0] - d.p[0], want[2] - d.p[2]);
    if (dd > 0.8) move(sim, d, want, dd > 6 ? GAITS.trot : GAITS.trot * 0.6, dt);
    else (d.anim = lead.speed > 0.2 ? 'stand' : 'sit'), (d.yaw = lead.yaw ?? d.yaw);
  }
}
/** The nearest man (you, a soldier) within reach of c: { man, d } or null. */
export function nearestMan(sim, c, reach) {
  let best = null;
  const pl = sim.ai?.player;
  const men = (sim.world.enemies ?? []).filter((e) => !e.dead && !e.inCar);
  if (pl?.p) men.push(pl);
  for (const m of men) {
    const dist = Math.hypot(m.p[0] - c.p[0], m.p[2] - c.p[2]);
    if (dist < reach && (!best || dist < best.d)) best = { man: m, d: dist };
  }
  return best;
}
/** Its place in the file behind the leader (2.2 m apart). */
function behind(P, d, lead) {
  const i = Math.max(1, P.members.indexOf(d));
  const y = lead.yaw ?? 0;
  return [lead.p[0] - Math.sin(y) * WOLF.file * i, lead.p[1], lead.p[2] - Math.cos(y) * WOLF.file * i];
}
/** Its own spot round the den (lying up). */
function denSpot(P, d) {
  const i = Math.max(0, P.members.indexOf(d));
  const a = i * 2.1;
  return [P.den[0] + Math.cos(a) * (1.2 + i * 0.5), P.den[1], P.den[2] + Math.sin(a) * (1.2 + i * 0.5)];
}
function nearestPrey(w, p, reach) {
  let best = null, bd = reach;
  for (const a of w.animals ?? []) {
    if (a.dead || a.dormant || SPECIES[a.species]?.kind !== 'ungulate' || a.rider || a.species === 'elephant' || (a.species === 'horse' && a.tack)) continue;
    const d = Math.hypot(a.p[0] - p[0], a.p[2] - p[2]);
    if (d < bd) (bd = d), (best = a);
  }
  return best;
}

/* ─────────────────────────────── a pet dog ─────────────────────────────── */

/**
 * A pet (sim/dogs.js think, mode 'pet'): pads round its yard (6 m round where it started), sleeps
 * by its rhythm; comes to you and wags when you are near and calm; barks at a stranger (a man not of
 * its side) it senses; a bang (a sound over 100 dB at its ears) sends it to its corner, cowering.
 */
export function petDogStep(sim, d, dt, move, GAITS, sensed, barking) {
  const w = sim.world;
  const now = w.time ?? 0;
  d.home ??= d.p.slice();
  const M = d.mood;
  if (d.cowerT != null && now < d.cowerT) {
    const corner = d.corner ?? d.home;
    if (Math.hypot(corner[0] - d.p[0], corner[2] - d.p[2]) > 0.6) move(sim, d, corner, GAITS.trot, dt);
    else d.anim = 'stand'; // (cowering: crouched, ears flat, tail tucked: render/dogs.js)
    return;
  }
  if (sensed && sensed.how !== 'hearing' && sensed.d < 14) {
    if (d.asleep) wake(d, now);
    d.yaw = Math.atan2(sensed.man.p[0] - d.p[0], sensed.man.p[2] - d.p[2]);
    return void barking();
  }
  const pl = sim.ai?.player;
  const you = pl?.p ? pl : null;
  const dYou = you ? Math.hypot(you.p[0] - d.p[0], you.p[2] - d.p[2]) : Infinity;
  if (you && dYou < 7 && !(M?.fear > 0.3)) {
    if (d.asleep && dYou < 3) wake(d, now);
    if (!d.asleep) {
      d.happyT = now;
      if (dYou > 1.3) move(sim, d, you.p, dYou > 3 ? GAITS.trot * 0.7 : GAITS.walk, dt);
      else (d.yaw = Math.atan2(you.p[0] - d.p[0], you.p[2] - d.p[2])), (d.anim = 'stand');
      return;
    }
  }
  if (d.asleep) return void (d.anim = 'lie');
  // a cat in its yard: it goes for it, barking (a while, then it loses interest); the cat stands at bay (catAtBay)
  if (d.catT != null && now - d.catT > 40) d.catT = null;
  const cat = d.catT == null || now - d.catT < 10 ? nearestCat(w, d, 9) : null;
  if (cat) {
    d.catT ??= now;
    const dc = Math.hypot(cat.p[0] - d.p[0], cat.p[2] - d.p[2]);
    if (dc > 2.2) move(sim, d, cat.p, GAITS.trot * 0.8, dt);
    d.yaw = Math.atan2(cat.p[0] - d.p[0], cat.p[2] - d.p[2]);
    if (dc < 4) barking();
    return;
  }
  // a sound heard: it looks, stands, ears up
  if (M?.heard && now - M.heard.t < 2.5) {
    d.yaw += Math.max(-0.08, Math.min(0.08, angTo(d, M.heard.p) * 0.3));
    d.anim = 'stand';
    return;
  }
  if (!d.goal || now > (d.goalT ?? 0)) {
    const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * (d.range ?? 6);
    d.goal = [d.home[0] + Math.cos(ang) * r, d.p[1], d.home[2] + Math.sin(ang) * r];
    d.goalT = now + 6 + simRandom() * 10;
    d.restAnim = simRandom() < 0.5 ? 'sit' : simRandom() < 0.5 ? 'lie' : 'sniff';
  }
  if (Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) > 0.5) move(sim, d, d.goal, GAITS.walk * 0.8, dt);
  else d.anim = d.restAnim ?? 'sit';
}
/** The nearest house cat awake and about within reach of c. */
function nearestCat(w, c, reach) {
  let best = null, bd = reach;
  for (const a of w.animals ?? []) {
    if (a.species !== 'cat' || a.dead || a.hidden || a.dormant || a.asleep || a.tree || (a.p[1] - c.p[1]) > 0.8) continue;
    const d = Math.hypot(a.p[0] - c.p[0], a.p[2] - c.p[2]);
    if (d < bd) (bd = d), (best = a);
  }
  return best;
}
/**
 * A house cat with a dog come close (within 3.5 m, awake): it stands at bay, side-on, its back
 * arched and its fur up, hissing (anim 'snarl': its mood's arch), facing the dog; true while it does.
 */
export function catAtBay(sim, a) {
  if (a.species !== 'cat') return false;
  const w = sim.world;
  let dog = null, bd = 3.5;
  for (const d of w.dogs ?? []) {
    if (d.dead || d.asleep || d.cowerT > (w.time ?? 0)) continue;
    const dist = Math.hypot(d.p[0] - a.p[0], d.p[2] - a.p[2]);
    if (dist < bd && Math.abs(d.p[1] - a.p[1]) < 0.8) (bd = dist), (dog = d);
  }
  if (!dog) return false;
  if (a.asleep) wake(a, w.time ?? 0);
  a.yaw = Math.atan2(dog.p[0] - a.p[0], dog.p[2] - a.p[2]);
  a.anim = 'snarl';
  a.speed = 0;
  a.bayT = w.time ?? 0;
  if ((w.time ?? 0) >= (a.hissT ?? 0)) {
    a.hissT = (w.time ?? 0) + 2.5;
    emitSound(w, { pos: [a.p[0], a.p[1] + 0.3, a.p[2]], loudness_dB: 62, kind: 'hiss', source: a });
  }
  return true;
}
const angTo = (c, p) => {
  let a = Math.atan2(p[0] - c.p[0], p[2] - c.p[2]) - (c.yaw ?? 0);
  a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a;
};

/* ─────────────────────────────── moods ─────────────────────────────── */

/** Who has moods: the dogs and wolves, the cats and their kin, the fox. */
export const hasMood = (c) => !!c.breed || ['feline', 'fox'].includes(SPECIES[c.species]?.kind);
/** A sound's level at a creature's ears (dB): its loudness at 1 m less the spreading (20 log10 d). */
export const levelAt = (n, p) => (n.dB ?? 60) - 20 * Math.log10(Math.max(1, Math.hypot(n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2])));
const HEAR_DB = 20; // under this at its ears it does not turn to it
const BANG_DB = 98; // over this, a fright

/**
 * Every step: the moods of the creatures within MOOD_NEAR of an eye (all of them with no eye: a
 * test). Their hearing (each new sound's level at their ears: the loudest of the last moments
 * kept, a bang a fright), and their state eased into c.mood (see the top of the file).
 */
export function stepMoods(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  const eyes = [];
  if (sim.ai?.player?.p) eyes.push(sim.ai.player.p);
  if (w.eye) eyes.push(w.eye);
  const now = w.time ?? 0;
  const k = 1 - Math.exp(-dt * 5);
  for (const list of [w.dogs, w.animals]) {
    if (!list?.length) continue;
    for (const c of list) {
      if (c.dead || c.dormant || !hasMood(c)) continue;
      if (eyes.length) {
        let near = false;
        for (const e of eyes) if (Math.abs(e[0] - c.p[0]) < MOOD_NEAR && Math.abs(e[2] - c.p[2]) < MOOD_NEAR) near = true;
        if (!near) continue;
      }
      moodStep(sim, c, now, dt, k);
    }
  }
}

/** One creature's hearing and mood. */
export function moodStep(sim, c, now, dt, k = 1 - Math.exp(-dt * 5)) {
  const w = sim.world;
  const M = (c.mood ??= { fear: 0, anger: 0, joy: 0, alert: 0, rest: 0, earYaw: 0, prick: 0, flat: 0, droop: 0, tail: 'low', wag: 0, tuck: 0, lash: 0, high: 0, hackles: 0, arch: 0, snarl: 0, eyes: 0.5, heard: null, seenN: 0 });
  // what it hears: the new sounds (since it last listened), each at its level at its ears
  const head = [c.p[0], c.p[1] + 0.5, c.p[2]];
  const N = w.noises;
  let bang = 0;
  if (N?.length) {
    const since = M.heardUpTo != null && M.heardUpTo <= now ? M.heardUpTo : now - 0.5;
    for (let i = N.length - 1; i >= 0; i--) {
      const n = N[i];
      if (n.time <= since) break;
      if (n.source === c || !n.p) continue;
      const L = levelAt(n, head);
      if (L < HEAR_DB) continue;
      if (!M.heard || now - M.heard.t > 1.5 || L > M.heard.level) M.heard = { p: n.p.slice(), level: L, t: now, kind: n.kind };
      if (L > BANG_DB) bang = Math.max(bang, L);
    }
  }
  M.heardUpTo = now;
  if (bang) {
    M.fearT = now + 8 + (bang - BANG_DB) * 0.6;
    if (c.asleep) wake(c, now);
    if (c.mode === 'pet') (c.cowerT = M.fearT), (c.corner = c.corner ?? c.home);
  }
  // its state: what it is doing says how it feels
  const anim = c.anim ?? 'stand';
  const S = c.species ? SPECIES[c.species] : null;
  let fear = M.fearT != null && now < M.fearT ? 1 : 0;
  if (c.fear && (c.fear.until ?? Infinity) > now) fear = Math.max(fear, c.species ? 0.85 : 0.7);
  if (anim === 'crouch' && c.fear) fear = Math.max(fear, 0.7);
  let anger = 0;
  if (anim === 'bark' || anim === 'bite' || anim === 'snarl') anger = 1;
  if (c.mode === 'hunt' || c.charge) anger = Math.max(anger, 0.8);
  if (c.hunting) anger = Math.max(anger, 0.35);
  if (anim === 'snarl') fear = Math.max(fear, 0.6); // (a cat at bay: afraid and angry both: the arched back)
  const joy = c.happyT != null && now - c.happyT < 1.5 ? 1 : c.mode === 'wild' && c.howlUntil > now ? 0.4 : 0;
  const heardNow = M.heard && now - M.heard.t < 2.5 ? clamp01((M.heard.level - HEAR_DB) / 25) : 0;
  const stalking = anim === 'stalk' || (anim === 'crouch' && !c.fear);
  const alert = Math.max(heardNow, stalking ? 1 : 0, c.alert ? 0.8 : 0, anim === 'howl' ? 0.6 : 0);
  const rest = c.asleep ? 1 : anim === 'lie' || anim === 'sit' || anim === 'groom' ? 0.6 : 0;
  const ease = (key, v) => (M[key] += (v - M[key]) * k);
  ease('fear', fear);
  ease('anger', anger);
  ease('joy', joy);
  ease('alert', alert);
  ease('rest', rest);
  // the ears: towards the sound (its side of the head, clamped where ears turn), pricked by it; flat in fear and anger; drooping at rest
  const toward = M.heard && now - M.heard.t < 3 ? Math.max(-1.3, Math.min(1.3, angTo(c, M.heard.p))) : 0;
  ease('earYaw', toward);
  ease('prick', clamp01(M.alert * (1 - M.fear)));
  ease('flat', clamp01(Math.max(M.fear, M.anger * (S ? 1 : 0.6))));
  ease('droop', clamp01(M.rest * (1 - M.alert) * (1 - M.fear)));
  // the tail
  const cat = S?.kind === 'feline';
  ease('wag', clamp01(M.joy * (1 - M.fear)));
  ease('tuck', clamp01(M.fear * (1 - M.anger * 0.7)));
  ease('lash', cat ? clamp01(Math.max(M.anger, stalking ? 0.6 : 0, heardNow * 0.3)) : 0);
  ease('high', clamp01(Math.max(M.alert * 0.7, M.anger) * (1 - M.fear * 0.8)));
  M.tail = M.wag > 0.4 ? 'wag' : M.tuck > 0.4 ? 'tuck' : M.lash > 0.4 ? 'lash' : M.high > 0.4 ? 'high' : 'low';
  // the fur up (hackles: a dog's along its neck and back; a cat's all over, its tail bushed), the arched back
  ease('hackles', clamp01(Math.max(M.anger * 0.9, M.fear * (cat ? 1 : 0.6)) * (c.asleep ? 0 : 1)));
  ease('arch', cat ? clamp01(Math.min(1, (M.fear + M.anger) * 0.7) * (anim === 'snarl' || fear > 0.6 && anger > 0.3 ? 1 : 0.3)) : 0);
  // the face: the lips back off the teeth (anger), the eyes wide (fear, alert), narrow (content), shut (asleep)
  ease('snarl', clamp01(M.anger));
  M.eyes = c.asleep ? 0 : clamp01(0.5 + 0.5 * Math.max(M.fear, M.alert) - 0.3 * Math.max(M.joy, M.rest));
  return M;
}

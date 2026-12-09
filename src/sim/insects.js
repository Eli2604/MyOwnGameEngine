import { timeOf } from './clock.js';
import { windAt } from './wind.js';
import { tiersOf } from '../render/quality.js';
import { SPECIES } from '../models/animal.js';

/**
 * Insects round the flowers and the animals (TODO 27; PLAN3 FC): bees and flies, each one a small
 * thing of its own with a place, a speed and a purpose, drawn by render/insects.js and heard
 * through the scene's sound (audio/insectSounds.js, SoundScape.place).
 *
 *  - Bees: a colony at each entrance of a hive (models/villageProp.js 'hive': straw skeps on a
 *    bench; without a hive, bumblebees from a nest in the ground by each patch of flowers). They go
 *    out to the flowers (world.flowers: the planted beds and the wildflowers, a burnt or wilted one
 *    passed over), feed on each for a few seconds, go from flower to flower near it, and fly home
 *    when they have done their round: in through the entrance (w.insects.homecomings). How many are
 *    out is the day's (insectWeather): the season (spring and summer; a few in autumn; none in
 *    winter), the warmth (none under ~10 °C), the rain (none in it: those out fly home), the wind
 *    (fewer in a breeze, none over ~8 m/s, by sim/wind.js windAt at the colony) and the sun
 *    (sim/clock.js timeOf: none at night, fewer as it sinks: dusk and dawn).
 *  - Flies: round the cattle, the horses and the sheep (more round a cow than a sheep), round a
 *    dung heap (models/villageProp.js 'dung') and round the dead (a man, a dog or an animal killed:
 *    more and more come over the first minute and a half). More in the heat; none in winter or the
 *    cold; at night, in rain or a strong wind they sit on what they are round instead of flying.
 *  - Reacting: a cow or a horse swats with its tail at the flies on its hindquarters (a.swat, and
 *    a.tailSwish the tail's swing, the one render/beasts.js draws): those at the tail scatter, now
 *    and then one is killed; a man or a dog walking through scatters the flies round a host and the
 *    bees off the flowers at his feet; a blast or a shot (w.noises: loud) scatters every insect in
 *    its reach and sends the bees home. A man who lingers at a hive's entrance, or knocks at it, or a
 *    blast by it: the colony is roused, its guards fly out at him and sting (a small wound: a
 *    'sting' event, w.playerHits weapon 'sting' for you, a little health and a flinch for an agent;
 *    the bee dies of it).
 *
 * Level of detail and budgets (render/quality.js TIER_SECTIONS.insects, the tier in w.insectTier,
 * set by the view): at most `bees` and `flies` at once, given to the colonies and the hosts nearest
 * the eye (w.eye) first; past `sim` m from it a colony or a host has none out (counted, not flown);
 * their steps at most `hz` a second.
 *
 *   stepInsects(sim, dt)        (sim/simulation.js, after the animals)
 *   insectWeather(sim, p?)      { bees, flies, flying, heat, season, … } 0..1 shares by the day's weather
 *   seasonOf(W)                 'spring' | 'summer' | 'autumn' | 'winter' (the weather's, or by its day and latitude)
 *   insectsOf(w)                w.insects { colonies, hosts, bees, flies, visits, homecomings, swats, swatted, stings, scatters }
 *
 * Cost, every step, in w.insectCost { last, mean, max, n } (ms).
 */

export const INSECT_TIERS = tiersOf('insects');
const tierOf = (w) => INSECT_TIERS[w.insectTier ?? 'medium'] ?? INSECT_TIERS.medium;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const TAU = Math.PI * 2;
/**
 * The insects' own random stream (kept in w.insects.rs, so a save keeps it): deterministic, and apart
 * from the simulation's (sim/rng.js), so that a meadow's flies do not change what the rest of it draws.
 */
let RS = null;
function simRandom() {
  RS.rs = (Math.imul(RS.rs, 1664525) + 1013904223) >>> 0;
  return RS.rs / 4294967296;
}

const SEASON_BEES = { spring: 0.8, summer: 1, autumn: 0.3, winter: 0 };
const SEASON_FLIES = { spring: 0.6, summer: 1, autumn: 0.7, winter: 0 };
/** The flies a host draws at most (before the weather and the heat): by what it is. */
const FLIES_ON = { cattle: 12, horse: 9, sheep: 4, elephant: 10, deer: 3, boar: 3, dung: 26, deadMan: 16, dead: 12 };
const LOUD = new Set(['gunshot', 'explosion', 'grenade', 'rocket', 'flashbang', 'eruption', 'crash', 'canister', 'catapult']);

const BEE_SPEED = 4.5; // m/s, a honeybee's cruise
const FLY_SPEED = 2.2;
const FORAGE = 40; // m from the colony at most (a scene's, not the real 3 km)
const CELL = 4; // m, the flowers' grid
const SKEP_BEES = 40; // a skep's foragers at most at once (before the budget)
const NEST_BEES = 6; // a bumblebee nest's
const HEAR = { bee: 5, hive: 14, flies: 9 };
const ROUSE = 4; // the alarm (s at the entrance, more for haste) that rouses a colony

export function seasonOf(W) {
  if (W?.season && SEASON_BEES[W.season] != null) return W.season;
  const d = Number.isFinite(W?.day) ? W.day : 172;
  const south = (W?.latitude ?? 52) < 0;
  const n = d < 80 || d >= 355 ? 'winter' : d < 172 ? 'spring' : d < 266 ? 'summer' : 'autumn';
  return south ? { winter: 'summer', spring: 'autumn', summer: 'winter', autumn: 'spring' }[n] : n;
}

const _wind = {};
/**
 * The day's weather for insects at p (or the weather's own): bees 0..1 (the share of the foragers
 * out), flies 0..~1.9 (× a host's flies: the season, the warmth and the heat), flying 0..1 (the
 * share of those in the air, the rest sitting), heat (× in the heat), and what it was made of.
 */
export function insectWeather(sim, p = null) {
  const W = sim?.weather ?? {};
  const T = Number.isFinite(W.ambient) ? W.ambient : 15;
  const season = seasonOf(W);
  const el = timeOf(sim).elevation;
  const rain = (W.rain ?? 0) + (W.hail ?? 0) * 2;
  const wind = p ? windAt(sim, p[0], p[1] + 1, p[2], _wind, { above: 1.5 }).speed : W.windSpeed ?? 0;
  const day = clamp01(el / 12); // (none at night, fewer as the sun sinks: dusk and dawn)
  const dry = clamp01(1 - rain / 0.4);
  const calm = clamp01((8 - wind) / 3.5);
  const bees = (SEASON_BEES[season] ?? 0) * clamp01((T - 10) / 6) * (T > 38 ? 0.4 : 1) * dry * calm * day;
  const heat = 1 + 0.9 * clamp01((T - 20) / 12);
  const flies = (SEASON_FLIES[season] ?? 0) * clamp01((T - 6) / 10) * heat;
  const flying = clamp01(1 - rain / 1.5) * clamp01((10 - wind) / 4) * clamp01((el + 3) / 9);
  return { bees, flies, flying, heat, season, T, rain, wind, elevation: el };
}

export function insectsOf(w) {
  return (w.insects ??= { colonies: null, hosts: [], bees: [], flies: [], visits: 0, homecomings: 0, swats: 0, swatted: 0, stings: 0, scatters: 0, acc: 0, scanT: -1, noiseT: -1, buzzT: -1, gridN: -1, none: false, wx: null, rs: 0x9e3779b9 });
}

// ---------------------------------------------------------------- the world: colonies, hosts, flowers

/** (the flowers' grids, by world: kept off the world, out of its snapshot) */
const GRIDS = new WeakMap();
/** The flowers' grid (CELL m): key → indices, made again when their number changes. */
function flowerGrid(w, I) {
  const F = w.flowers ?? [];
  const old = GRIDS.get(w);
  if (old && I.gridN === F.length) return old;
  const G = new Map();
  F.forEach((f, k) => {
    if (!f?.p) return;
    const key = Math.floor(f.p[0] / CELL) * 65536 + Math.floor(f.p[2] / CELL);
    let a = G.get(key);
    if (!a) G.set(key, (a = []));
    a.push(k);
  });
  GRIDS.set(w, G);
  I.gridN = F.length;
  I.colonies = null; // (their reach of the flowers made again)
  return G;
}
const headOf = (f, out) => {
  out[0] = f.p[0];
  // (on top of its head: render/flowers.js's, a flattened ball of 0.025 + 0.05 s m)
  const sz = f.s ?? 0.3;
  out[1] = f.p[1] + sz * (1 - 0.4 * (f.wilt ?? 0)) + (f.k == null ? (0.025 + sz * 0.05) * 0.55 : 0.015) + 0.004;
  out[2] = f.p[2];
  return out;
};
const usable = (f) => f && !f.gone && (f.wilt ?? 0) < 0.5;

/** The colonies: a hive's entrances, else a bumblebee nest by each patch of flowers. */
function colonies(w, I, G) {
  const out = [];
  for (const pr of w.props ?? []) {
    if (pr.type !== 'village' || pr.kind !== 'hive') continue;
    const L = pr.params?.layout;
    const h = pr.heading ?? 0, c = Math.cos(h), s = Math.sin(h);
    for (const e of L?.entrances ?? []) out.push({ kind: 'hive', p: [pr.p[0] + c * e[0] + s * e[2], pr.p[1] + e[1], pr.p[2] - s * e[0] + c * e[2]], dir: [s, c], size: SKEP_BEES, prop: pr });
  }
  if (!out.length && G.size) {
    // (bumblebees: a nest in the ground at the edge of each of the three biggest patches)
    const big = [...G.entries()].filter(([, a]) => a.length >= 12).sort((a, b) => b[1].length - a[1].length).slice(0, 3);
    for (const [key, a] of big) {
      const f = w.flowers[a[0]];
      const cx = (Math.floor(key / 65536) + 0.5) * CELL, cz = ((key % 65536) + 0.5) * CELL;
      out.push({ kind: 'nest', p: [cx + CELL * 0.6, f.p[1] + 0.03, cz + CELL * 0.6], dir: [0, 1], size: NEST_BEES });
    }
  }
  for (const C of out) {
    Object.assign(C, { out: 0, want: 0, trips: 0, visits: 0, alarm: 0, angryUntil: -1, foe: null, guards: 0, nextOut: 0, cells: [] });
    // the flowers within its reach, by cell
    const r = Math.ceil(FORAGE / CELL);
    const kx = Math.floor(C.p[0] / CELL), kz = Math.floor(C.p[2] / CELL);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (G.has((kx + a) * 65536 + kz + b) && Math.hypot(a, b) * CELL <= FORAGE + CELL) C.cells.push((kx + a) * 65536 + kz + b);
  }
  return out;
}

/** The animal's body for its flies: centre, half extents along / up / across, its heading. */
function bodyOf(H, out) {
  const a = H.ref;
  if (H.kind === 'dung') return out;
  const S = SPECIES[a.species];
  const sh = (S?.shoulder ?? 1) * (a.size ?? 1);
  const dead = a.dead;
  out.yaw = a.yaw ?? 0;
  if (H.man) {
    out.c[0] = a.p[0];
    out.c[1] = a.p[1] + (dead ? 0.15 : 1.1);
    out.c[2] = a.p[2];
    out.e[0] = dead ? 0.9 : 0.25;
    out.e[1] = dead ? 0.18 : 0.8;
    out.e[2] = dead ? 0.3 : 0.25;
    return out;
  }
  out.c[0] = a.p[0];
  out.c[1] = a.p[1] + (dead ? sh * 0.25 : sh * 0.72);
  out.c[2] = a.p[2];
  out.e[0] = sh * 0.85;
  out.e[1] = dead ? sh * 0.25 : sh * 0.32;
  out.e[2] = sh * 0.34;
  return out;
}

/** The hosts of flies: the grazing herds' cattle, horses and sheep, the dung heaps, the dead. */
function scanHosts(sim, I) {
  const w = sim.world;
  const t = w.time ?? 0;
  const seen = new Set();
  const byRef = new Map(I.hosts.map((H) => [H.ref, H]));
  const add = (key, make) => {
    seen.add(key);
    let H = byRef.get(key);
    if (!H) I.hosts.push((H = { ...make(), since: t, n: 0, want: 0, swatNext: t + 1, body: { c: [0, 0, 0], e: [1, 1, 1], yaw: 0 } }));
    return H;
  };
  for (const pr of w.props ?? [])
    if (pr.type === 'village' && pr.kind === 'dung') {
      const L = pr.params?.layout ?? { r: 0.8, H: 0.4 };
      const H = add(pr, () => ({ kind: 'dung', ref: pr, base: FLIES_ON.dung * Math.min(1.6, L.r / 0.8) }));
      H.body.c = [pr.p[0], pr.p[1] + L.H * 0.45, pr.p[2]];
      H.body.e = [L.r, L.H * 0.6, L.r * 0.85];
      H.body.yaw = pr.heading ?? 0;
    }
  for (const a of w.animals ?? []) {
    const base = a.dead ? FLIES_ON.dead * Math.min(1.5, (SPECIES[a.species]?.kg ?? 50) / 80 + 0.3) : FLIES_ON[SPECIES[a.species]?.body ?? a.species] ?? FLIES_ON[a.species];
    if (!base || (a.dead && (SPECIES[a.species]?.kg ?? 1) < 3)) continue;
    add(a, () => ({ kind: a.dead ? 'dead' : a.species, ref: a, base, swats: !a.dead && (a.species === 'cattle' || a.species === 'horse') }));
  }
  for (const d of w.dogs ?? []) if (d.dead) add(d, () => ({ kind: 'dead', ref: d, base: FLIES_ON.dead }));
  for (const e of w.enemies ?? []) if (e.dead && !e.gone && e.p) add(e, () => ({ kind: 'dead', ref: e, man: true, base: FLIES_ON.deadMan }));
  I.hosts = I.hosts.filter((H) => {
    if (seen.has(H.ref) && !(H.kind !== 'dead' && H.kind !== 'dung' && H.ref.dead)) return true;
    // (gone, or died: its flies go, and it is made again as one of the dead)
    for (const f of I.flies) if (f.h === H) f.h = null;
    if (H.swats) H.ref.tailSwish = undefined;
    return false;
  });
}

/** The people (the men, you) and the dogs: who disturbs and whom the guards go for. */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && e.p) out.push(e);
  const pl = sim.ai?.player;
  if (pl?.p) out.push(pl.ref ?? Object.assign(pl, { isPlayer: true }));
  return out;
}

// ---------------------------------------------------------------- the step

/** Each step (sim/simulation.js): the colonies and hosts looked at once a second, then every insect. */
export function stepInsects(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  const I = insectsOf(w);
  RS = I;
  const t = w.time ?? 0;
  const T = tierOf(w);
  if (t - I.scanT >= 1 || t < I.scanT) {
    const t0 = now();
    I.scanT = t;
    const G = flowerGrid(w, I);
    if (!I.colonies) I.colonies = colonies(w, I, G);
    scanHosts(sim, I);
    I.none = !I.colonies.length && !I.hosts.length && !I.bees.length && !I.flies.length;
    if (!I.none) plan(sim, I, T);
    I.scanMs = now() - t0;
  }
  if (I.none) return;
  I.acc += dt;
  if (I.acc < 1 / T.hz) return;
  // (in steps of a tenth of a second at most: a long simulation step is cut in two or more, four at most)
  const n = Math.min(4, Math.ceil(I.acc / 0.1));
  const h = Math.min(0.1, I.acc / n);
  I.acc = 0;
  const t0 = now();
  const P = people(sim);
  moving(I, P, h * n);
  noises(sim, I);
  for (let k = 0; k < n; k++) {
    for (const C of I.colonies) colonyStep(sim, I, C, P, h, T);
    beesStep(sim, I, P, h);
    for (const H of I.hosts) hostStep(sim, I, H, P, h);
    fliesStep(sim, I, h);
  }
  buzz(sim, I);
  const ms = now() - t0 + (I.scanMs ?? 0);
  I.scanMs = 0;
  const C = (w.insectCost ??= { last: 0, mean: 0, max: 0, n: 0 });
  C.last = ms;
  C.n++;
  C.mean += (ms - C.mean) / Math.min(C.n, 600);
  if (C.n > 30 && ms > C.max) C.max = ms;
}

/** Once a second: how many out at each colony and round each host, by the weather and the budget (nearest the eye first). */
function plan(sim, I, T) {
  const w = sim.world;
  const eye = w.eye ?? sim.ai?.player?.p ?? null;
  const far = (p) => (eye ? Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) : 0);
  const t = w.time ?? 0;
  const W0 = (I.wx = insectWeather(sim));
  const cols = I.colonies.map((C) => ({ C, d: far(C.p) })).sort((a, b) => a.d - b.d);
  let left = T.bees;
  for (const { C, d } of cols) {
    const wx = insectWeather(sim, C.p);
    C.share = wx.bees;
    C.want = d > T.sim || !C.cells.length ? 0 : Math.min(left, Math.round(C.size * wx.bees));
    left -= C.want;
  }
  const hosts = I.hosts.map((H) => ({ H, d: far(H.kind === 'dung' ? H.body.c : H.ref.p) })).sort((a, b) => a.d - b.d);
  left = T.flies;
  for (const { H, d } of hosts) {
    const ramp = H.kind === 'dead' ? clamp01((t - H.since) / 90) : 1;
    H.want = d > T.sim ? 0 : Math.min(left, Math.round(H.base * W0.flies * ramp));
    left -= H.want;
  }
}

/** How fast each person moves (from where he was), for disturbing. */
function moving(I, P, h) {
  for (const m of P) {
    const q = m._insectP;
    const v = q ? Math.hypot(m.p[0] - q[0], m.p[2] - q[1]) / h : 0;
    m._insectP = [m.p[0], m.p[2]];
    m._insectV = v > 20 ? 0 : v; // (a teleport is no walk)
  }
}

/** A blast, a shot: every insect in its reach scattered, the bees sent home, a hive by it roused. */
function noises(sim, I) {
  const w = sim.world;
  const t = w.time ?? 0;
  for (const n of w.noises ?? []) {
    if (n.time <= I.noiseT || t - n.time > 1) continue;
    if (!((n.dB ?? 0) >= 110 || LOUD.has(n.kind))) continue;
    const R = (n.dB ?? 120) >= 130 || n.kind === 'explosion' || n.kind === 'grenade' ? 40 : 25;
    for (const f of I.flies) if (Math.hypot(f.p[0] - n.p[0], f.p[1] - n.p[1], f.p[2] - n.p[2]) < R) scatter(I, f, n.p, 4.5, 2 + simRandom());
    for (const b of I.bees) if (b.st !== 'guard' && Math.hypot(b.p[0] - n.p[0], b.p[2] - n.p[2]) < R) b.st = 'home';
    for (const C of I.colonies)
      if (C.kind === 'hive' && Math.hypot(C.p[0] - n.p[0], C.p[2] - n.p[2]) < R * 0.6) {
        C.angryUntil = t + 25;
        C.foe = nearest(people(sim), C.p, 15);
      }
  }
  I.noiseT = t;
}
const nearest = (P, p, r) => {
  let best = null, bd = r;
  for (const m of P) {
    const d = Math.hypot(m.p[0] - p[0], m.p[2] - p[2]);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
};

// ---------------------------------------------------------------- bees

function pickFlower(w, I, C, near = null) {
  const F = w.flowers;
  const G = GRIDS.get(w);
  let keys = C.cells;
  if (near) {
    const kx = Math.floor(near[0] / CELL), kz = Math.floor(near[2] / CELL);
    keys = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (G.has((kx + a) * 65536 + kz + b)) keys.push((kx + a) * 65536 + kz + b);
    if (!keys.length) keys = C.cells;
  }
  for (let tries = 0; tries < 6 && keys.length; tries++) {
    const cell = G.get(keys[Math.floor(simRandom() * keys.length)]);
    const k = cell[Math.floor(simRandom() * cell.length)];
    if (usable(F[k]) && (!near || Math.hypot(F[k].p[0] - near[0], F[k].p[2] - near[2]) < 5)) return k;
  }
  return -1;
}

function colonyStep(sim, I, C, P, h, T) {
  const w = sim.world;
  const t = w.time ?? 0;
  // the guard: a man at the entrance (longer, nearer, quicker: the more alarm), a knock on it
  if (C.kind === 'hive') {
    let raise = 0;
    for (const m of P) {
      const d = Math.hypot(m.p[0] - C.p[0], m.p[2] - C.p[2]);
      if (d < 2.2) raise += (d < 1 ? 2 : 1) * (1 + Math.min(3, m._insectV ?? 0));
    }
    C.alarm = Math.max(0, C.alarm + (raise ? raise * h : -0.5 * h));
    if (C.alarm > ROUSE && t > C.angryUntil) {
      C.angryUntil = t + 25;
      C.foe = nearest(P, C.p, 3);
      C.alarm = ROUSE * 0.5;
    }
    if (t < C.angryUntil && C.foe && !C.foe.dead && C.guards < 6 && t >= C.nextOut && I.bees.length < T.bees + 6) {
      I.bees.push(newBee(C, 'guard', C.foe));
      C.guards++;
      C.nextOut = t + 0.25;
    }
  }
  // the foragers: one out at a time till as many are out as the day allows; the extra called home
  if (C.out < C.want && t >= C.nextOut) {
    const f = pickFlower(w, I, C);
    if (f >= 0) {
      const b = newBee(C, 'out', null);
      b.f = f;
      I.bees.push(b);
      C.out++;
    }
    C.nextOut = t + 0.15 + simRandom() * 0.35;
  } else if (C.out > C.want) {
    let extra = C.out - C.want;
    for (const b of I.bees) if (b.col === C && b.st === 'home' && !b.foe) extra--; // (on their way in already)
    for (const b of I.bees) if (extra > 0 && b.col === C && (b.st === 'out' || b.st === 'feed')) (b.st = 'home'), extra--;
  }
}

function newBee(C, st, foe) {
  return { p: [C.p[0] + C.dir[0] * 0.05, C.p[1], C.p[2] + C.dir[1] * 0.05], v: [C.dir[0] * 1.5, 0.5, C.dir[1] * 1.5], col: C, st, foe, f: -1, t: 0, visits: 0, n: 3 + Math.floor(simRandom() * 6), seed: simRandom(), bumble: C.kind === 'nest' };
}

const _to = [0, 0, 0];
/** Fly a bee towards `to` (its cruise high over the way, slower as it comes in, a weave). */
function steer(b, to, speed, h, t, wobble = 0.6) {
  const dx = to[0] - b.p[0], dz = to[2] - b.p[2];
  const dh = Math.hypot(dx, dz);
  const cruise = to[1] + Math.min(1.4, dh * 0.3);
  const dy = cruise - b.p[1];
  const d = Math.hypot(dx, dy, dz) || 1;
  const s = speed * Math.min(1, 0.25 + d / 1.2);
  const ph = t * 7 + b.seed * 40;
  const wx = Math.sin(ph) * wobble, wz = Math.cos(ph * 1.3) * wobble;
  const k = Math.min(1, h * 6);
  b.v[0] += ((dx / d) * s + wx * Math.min(1, d) - b.v[0]) * k;
  b.v[1] += ((dy / d) * s - b.v[1]) * k;
  b.v[2] += ((dz / d) * s + wz * Math.min(1, d) - b.v[2]) * k;
  b.p[0] += b.v[0] * h;
  b.p[1] += b.v[1] * h;
  b.p[2] += b.v[2] * h;
  return Math.hypot(to[0] - b.p[0], to[1] - b.p[1], to[2] - b.p[2]);
}

function beesStep(sim, I, P, h) {
  const w = sim.world;
  const t = w.time ?? 0;
  const F = w.flowers ?? [];
  const B = I.bees;
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i];
    const C = b.col;
    let gone = false;
    switch (b.st) {
      case 'out': {
        const f = F[b.f];
        if (!usable(f)) {
          b.f = pickFlower(w, I, C, b.p);
          if (b.f < 0) b.st = 'home';
          break;
        }
        if (steer(b, headOf(f, _to), b.bumble ? 3.2 : BEE_SPEED, h, t, 0.5) < 0.07) {
          b.st = 'feed';
          b.t = t + 1.5 + simRandom() * 3.5;
          I.visits++;
          C.visits++;
        }
        break;
      }
      case 'feed': {
        const f = F[b.f];
        if (!usable(f)) {
          b.st = 'out';
          break;
        }
        // (on the flower's head, turning about on it)
        headOf(f, b.p);
        b.p[0] += Math.sin(t * 0.8 + b.seed * 9) * 0.012;
        b.p[2] += Math.cos(t * 0.7 + b.seed * 7) * 0.012;
        b.v[0] = Math.sin(t * 0.8 + b.seed * 9) * 0.1;
        b.v[1] = 0;
        b.v[2] = Math.cos(t * 0.8 + b.seed * 9) * 0.1;
        // (a man's foot at the flower: off it)
        let off = false;
        for (const m of P) if ((m._insectV ?? 0) > 0.4 && Math.hypot(m.p[0] - b.p[0], m.p[2] - b.p[2]) < 0.8) off = true;
        if (t >= b.t || off) {
          b.visits++;
          if (b.visits >= b.n) b.st = 'home';
          else {
            b.f = pickFlower(w, I, C, b.p);
            b.st = b.f < 0 ? 'home' : 'out';
          }
          b.v[1] = 0.8;
        }
        break;
      }
      case 'home': {
        if (steer(b, C.p, b.bumble ? 3.2 : BEE_SPEED, h, t, 0.3) < 0.08) {
          gone = true;
          C.trips++;
          I.homecomings++;
        }
        break;
      }
      case 'guard': {
        const m = b.foe;
        const away = m ? Math.hypot(m.p[0] - C.p[0], m.p[2] - C.p[2]) : Infinity;
        if (!m || m.dead || away > 30 || t > C.angryUntil) {
          b.st = 'home';
          break;
        }
        // round his head, darting in
        const ang = t * 5 + b.seed * TAU;
        _to[0] = m.p[0] + Math.cos(ang) * 0.25;
        _to[1] = m.p[1] + (m.isPlayer ? 1.6 : 1.55);
        _to[2] = m.p[2] + Math.sin(ang) * 0.25;
        const d = steer(b, _to, 7, h, t, 0.9);
        if (d < 0.32 && simRandom() < h * 0.8) {
          sting(sim, I, m, b);
          gone = true;
        }
        break;
      }
    }
    if (gone) {
      if (b.st === 'guard') C.guards--;
      else C.out--;
      B[i] = B[B.length - 1];
      B.pop();
    } else if (b.st === 'home' && b.foe) {
      // (a guard called off: a forager on its way in now, counted as one)
      b.foe = null;
      C.guards--;
      C.out++;
    }
  }
}

/** A guard's sting: a small wound and its pain for the man (you: w.playerHits, 'sting'); the bee dies of it. */
function sting(sim, I, m, b) {
  const w = sim.world;
  const t = w.time ?? 0;
  I.stings++;
  const zone = simRandom() < 0.6 ? 'head' : 'torso';
  w.events.push({ type: 'sting', pos: b.p.slice(), time: t, zone, player: !!m.isPlayer });
  if (m.isPlayer) (w.playerHits ??= []).push({ zone, time: t, from: b.p.slice(), weapon: 'sting' });
  else {
    if (sim.ai?.damage) sim.ai.damage(m, 0.5);
    else m.health = (m.health ?? 100) - 0.5;
    m.stungAt = t;
    m.stings = (m.stings ?? 0) + 1;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, t + 0.3); // (a flinch)
  }
}

// ---------------------------------------------------------------- flies

const _b = { c: [0, 0, 0], e: [1, 1, 1], yaw: 0 };
/** Where a fly aims, in the world: its host's body frame (along, up, across) × its aim. */
function aimAt(H, a, out) {
  const B = H.kind === 'dung' ? H.body : bodyOf(H, _b);
  const s = Math.sin(B.yaw), c = Math.cos(B.yaw);
  const x = a[0] * B.e[0], y = a[1] * B.e[1], z = a[2] * B.e[2];
  out[0] = B.c[0] + s * x + c * z;
  out[1] = B.c[1] + y;
  out[2] = B.c[2] + c * x - s * z;
  return out;
}
/** A new aim on (r 1: sitting on it) or round (r > 1) the host's body. */
function newAim(f, r) {
  const u = simRandom() * 2 - 1, ph = simRandom() * TAU;
  const q = Math.sqrt(1 - u * u);
  f.aim[0] = Math.cos(ph) * q * r;
  f.aim[1] = Math.abs(u) * r * (f.h?.kind === 'dung' ? 1 : u < -0.5 ? -0.6 : 1); // (over it: little under a body)
  f.aim[2] = Math.sin(ph) * q * r;
}

function scatter(I, f, from, speed, T) {
  const dx = f.p[0] - from[0], dy = f.p[1] - from[1], dz = f.p[2] - from[2];
  const d = Math.hypot(dx, dy, dz) || 1;
  f.v[0] = (dx / d) * speed + (simRandom() - 0.5);
  f.v[1] = Math.abs(dy / d) * speed + 1.2;
  f.v[2] = (dz / d) * speed + (simRandom() - 0.5);
  f.st = 'scatter';
  f.t = (f.tNow ?? 0) + T * 0.4;
  f.wary = (f.tNow ?? 0) + T;
  I.scatters++;
}

function hostStep(sim, I, H, P, h) {
  const w = sim.world;
  const t = w.time ?? 0;
  // come to it (from round about) as the day draws them; the extra fly off
  if (H.n < H.want && simRandom() < h * 4) {
    const f = { p: [0, 0, 0], v: [0, 0, 0], h: H, st: 'fly', t: 0, aim: [0, 0, 0], seed: simRandom(), wary: 0 };
    newAim(f, 3);
    aimAt(H, f.aim, f.p);
    newAim(f, 1.4);
    I.flies.push(f);
    H.n++;
  } else if (H.n > H.want) {
    for (const f of I.flies)
      if (f.h === H) {
        f.h = null;
        H.n--;
        break;
      }
  }
  // a passer-by through them
  const c = H.kind === 'dung' ? H.body.c : bodyOf(H, _b).c;
  for (const m of P) {
    if ((m._insectV ?? 0) < 0.6) continue;
    const d = Math.hypot(m.p[0] - c[0], m.p[2] - c[2]);
    if (d > 2.8) continue;
    const mp = [m.p[0], m.p[1] + 1, m.p[2]];
    for (const f of I.flies) if (f.h === H && f.st !== 'scatter' && Math.hypot(f.p[0] - m.p[0], f.p[2] - m.p[2]) < 1.6) scatter(I, f, mp, 2.5, 2.5 + simRandom() * 2);
  }
  // the tail at the flies on its hindquarters
  if (H.swats) {
    const a = H.ref;
    let rear = 0;
    for (const f of I.flies) if (f.h === H && f.aim[0] < -0.25 && (f.st === 'sit' || Math.hypot(f.aim[0], f.aim[1], f.aim[2]) < 1.3)) rear++;
    if (!a.swat && rear >= 2 && t >= H.swatNext && !(a.speed > 2.5)) {
      a.swat = { t0: t, side: simRandom() < 0.5 ? -1 : 1, hit: false };
      H.swatNext = t + 1.6 + simRandom() * 2.5;
      I.swats++;
    }
    const S = a.swat;
    if (S) {
      const u = (t - S.t0) / 0.7;
      if (!S.hit && u > 0.3) {
        S.hit = true;
        const B = bodyOf(H, _b);
        const tail = [B.c[0] - Math.sin(B.yaw) * B.e[0], B.c[1] - B.e[1] * 0.4, B.c[2] - Math.cos(B.yaw) * B.e[0]];
        for (let i = I.flies.length - 1; i >= 0; i--) {
          const f = I.flies[i];
          if (f.h !== H || f.aim[0] > -0.15) continue;
          if (simRandom() < 0.12) {
            // (swatted: killed)
            H.n--;
            I.swatted++;
            I.flies[i] = I.flies[I.flies.length - 1];
            I.flies.pop();
            continue;
          }
          scatter(I, f, tail, 2.8, 1.5 + simRandom() * 1.5);
        }
      }
      if (u >= 1) a.swat = null;
    }
    // the tail's swing (render/beasts.js): its idle sway, the swat's stroke to one side and back
    a.tailSwish = 0.25 * Math.sin(t * 1.3 + (a.seed ?? 0) * 9) + (a.swat ? 1.1 * a.swat.side * Math.sin(Math.PI * Math.min(1, (t - a.swat.t0) / 0.7)) : 0);
  }
}

const _aim = [0, 0, 0];
function fliesStep(sim, I, h) {
  const w = sim.world;
  const t = w.time ?? 0;
  const flying = I.wx?.flying ?? 1;
  const L = I.flies;
  for (let i = L.length - 1; i >= 0; i--) {
    const f = L[i];
    f.tNow = t;
    const H = f.h;
    if (!H) {
      // (off: away up and out, then gone)
      f.v[1] += 2 * h;
      f.p[0] += f.v[0] * h;
      f.p[1] += f.v[1] * h;
      f.p[2] += f.v[2] * h;
      if ((f.gone = (f.gone ?? 0) + h) > 2) {
        L[i] = L[L.length - 1];
        L.pop();
      }
      continue;
    }
    if (f.st === 'scatter') {
      f.v[0] *= 1 - h * 1.5;
      f.v[1] *= 1 - h * 1.5;
      f.v[2] *= 1 - h * 1.5;
      f.p[0] += f.v[0] * h;
      f.p[1] += f.v[1] * h;
      f.p[2] += f.v[2] * h;
      if (t >= f.t) {
        f.st = 'fly';
        newAim(f, 1.6 + simRandom());
        f.t = t + 0.4 + simRandom() * 0.6;
      }
      continue;
    }
    if (t >= f.t) {
      // a new aim: round it, or down on it (more of them sitting when the day keeps them down)
      const sit = simRandom() < 0.15 + 0.85 * (1 - flying) && t > f.wary;
      f.st = sit ? 'sit' : 'fly';
      newAim(f, sit ? 1 : t < f.wary ? 1.8 + simRandom() : 1.15 + simRandom() * 0.6);
      f.t = t + (sit ? 1 + simRandom() * 2.5 * (3 - 2 * flying) : 0.2 + simRandom() * 0.7);
    }
    aimAt(H, f.aim, _aim);
    if (f.st === 'sit') {
      const k = Math.min(1, h * 10);
      f.p[0] += (_aim[0] - f.p[0]) * k;
      f.p[1] += (_aim[1] - f.p[1]) * k;
      f.p[2] += (_aim[2] - f.p[2]) * k;
      f.v[0] = f.v[1] = f.v[2] = 0;
      continue;
    }
    // (quick, jerky: a straight dart at its aim, a hard turn at the end)
    const dx = _aim[0] - f.p[0], dy = _aim[1] - f.p[1], dz = _aim[2] - f.p[2];
    const d = Math.hypot(dx, dy, dz) || 1;
    const s = FLY_SPEED * Math.min(1, 0.3 + d / 0.5);
    const k = Math.min(1, h * 12);
    f.v[0] += ((dx / d) * s - f.v[0]) * k;
    f.v[1] += ((dy / d) * s - f.v[1]) * k;
    f.v[2] += ((dz / d) * s - f.v[2]) * k;
    f.p[0] += f.v[0] * h;
    f.p[1] += f.v[1] * h;
    f.p[2] += f.v[2] * h;
    if (d < 0.06) f.t = Math.min(f.t, t);
  }
}

// ---------------------------------------------------------------- the buzz

/** A few times a second: the buzz of the bees and the flies nearest the eye (audio/insectSounds.js). */
function buzz(sim, I) {
  const w = sim.world;
  const t = w.time ?? 0;
  if (t - I.buzzT < 0.25 && t >= I.buzzT) return;
  I.buzzT = t;
  const eye = w.eye ?? sim.ai?.player?.p;
  if (!eye) return;
  const out = [];
  const dist = (p) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
  // a bee going by (the nearest two in the air)
  let b1 = null, b2 = null, d1 = HEAR.bee, d2 = HEAR.bee;
  for (const b of I.bees) {
    if (b.st === 'feed') continue;
    const d = dist(b.p);
    if (d < d1) (b2 = b1), (d2 = d1), (b1 = b), (d1 = d);
    else if (d < d2) (b2 = b), (d2 = d);
  }
  for (const [b, d] of [[b1, d1], [b2, d2]]) if (b) out.push({ d, e: { type: 'insectBuzz', kind: b.bumble ? 'bumble' : 'bee', pos: b.p.slice(), n: 1, angry: b.st === 'guard', time: t, seed: b.seed } });
  // a hive's hum, louder roused
  for (const C of I.colonies) {
    if (C.kind !== 'hive') continue;
    const d = dist(C.p);
    if (d < HEAR.hive) out.push({ d, e: { type: 'insectBuzz', kind: 'hive', pos: C.p.slice(), n: 20 + C.out * 0.5 + (t < C.angryUntil ? 40 : 0), angry: t < C.angryUntil, time: t, seed: (C.trips % 97) / 97 } });
  }
  // the flies round a host
  for (const H of I.hosts) {
    if (!H.n) continue;
    const c = H.kind === 'dung' ? H.body.c : bodyOf(H, _b).c;
    const d = dist(c);
    if (d > HEAR.flies) continue;
    let n = 0;
    for (const f of I.flies) if (f.h === H && f.st !== 'sit') n++;
    if (n) out.push({ d, e: { type: 'insectBuzz', kind: 'flies', pos: c.slice(), n, time: t, seed: (t * 0.37) % 1 } });
  }
  out.sort((a, b) => a.d - b.d);
  for (const o of out.slice(0, 4)) w.events.push(o.e);
}

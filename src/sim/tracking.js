import RULES from '../files/rules/tracking.json' with { type: 'json' };
import { hostile, sideOf, PLAYER_SIDE } from '../ai/sides.js';
import { skillSet, proficiency } from '../ai/skills.js';
import { waterAtFeet } from './wading.js';
import { mudAt } from './mud.js';
import { groundMaterial } from './impact.js';
import { weatherWind } from './wind.js';
import { findTrail, followTrail } from './trails.js';
import { groundSignStrength } from './groundSigns.js';

/**
 * The tracking core (FEAT-338, the user: "The scent logic we built for dogs needs to be generalized to any agent can
 * trace the path of other agents as part of the skill tree"): how any agent reads the signs another left behind,
 * which way they lead and how fresh they are, and follows them, casting round where they are lost. Every number is
 * in src/files/rules/tracking.json.
 *
 * The sign sources (SIGN_SOURCES), each its own sense, fade and limits:
 *   scent   a crumb of a person's scent every 0.6 m (w.scent, laid here: layScent), fading over half an hour, faster
 *           on mud and in water, washed out by rain, masked by flowers, tar and smoke at the nose; and the scent in
 *           the air the wind carries (airReach, smellRange: a cone downwind, swung and torn by gusts). The dogs'
 *           (sim/dogs.js) as they were.
 *   tracks  footprints, paw and hoof prints in soft ground, mud, sand and snow (w.groundMarks.prints, sim/groundMarks.js;
 *           each print its maker: pr.who); none on rock, tarmac or ice, so a trail of them ends there.
 *   trail   trodden grass (w.trails, sim/trails.js findTrail / followTrail).
 *   blood   drops from a wound on the floor (w.decals kind 'blood', their maker: sim/wounds.js).
 *   brush   twigs broken where someone pushed through the undergrowth (w.twigSigns: sim/undergrowth.js).
 *   bent    grass bent the way he went where it stands tall; leaves  leaves on the ground kicked over; splash  mud
 *           thrown up by a hurrying step (w.groundSigns: sim/groundSigns.js, WP-TRACK2), read by the Trail, Brush and
 *           Track trace nodes.
 *
 * Who reads what (signSkill(m, source): 0 can't, 1 a master): a man with a skill tree by the Tracking discipline's
 * nodes (ai/skills.js: Trail trace, Track trace, Blood trace, Brush trace, Casting for a lost trail, Scent trace), his
 * proficiency in it scaling each; a man without one what he read before (the trodden grass); a dog its tracking skill
 * for scent; a beast its species' nose; anything its own `tracking` ({ scent, tracks, ... }) over that. A source's
 * skill scales how far off its signs are read (reachK) and how faint a sign still reads (faint).
 *
 * The answers: readSigns (what signs of a target, or of anyone not his side, he reads here: each its source, place,
 * the way it leads, its age and strength), findSigns (the freshest), nextSign (the next step along them), followSigns
 * (along them to their freshest end: a path), trackStep (following them step by step, casting ahead where they are
 * lost: castAhead), scentAhead (the dog's nose along a scent trail).
 */
export const TRACKING = RULES;
export const SIGN_SOURCES = RULES.sources;
const SC = RULES.scent;
/** The scent's ground: fade (× the plain rate) and mask (0..1) by the kind of ground under a crumb. */
export const SCENT_GROUND = SC.ground;
export const SCENT_EVERY = SC.every, SCENT_LIFE = SC.life, NOSE = SC.nose;
/** Rain at its heaviest washes a trail out this many times faster; smoke at the nose masks this much. */
export const SCENT_RAIN = SC.rain, SCENT_SMOKE = SC.smoke;
/** Gusts: how far the cone swings (rad at full gustiness), how much reach the tearing costs, the swing's period (s). */
export const GUST = SC.gust;
/** The cast for a lost trail: the angles off the way it was going, tried in turn at each ring out. */
export const CAST = RULES.cast;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** A reach factor at skill s ([at 0, at 1]). */
export const reachK = (a, s) => a[0] + (a[1] - a[0]) * s;
/** The faintest share of a fresh sign read at skill s ([at 0, at 1]). */
export const faintAt = (a, s) => a[0] * (1 - s) + a[1] * s;

/* ------------------------------------------------------------------ who reads what */

/** The kind a reader is for its defaults: 'human' (a man, you), 'dog', 'animal' (a beast of a species), 'creature' (its own trackKind). */
export function readerKind(m) {
  if (m?.trackKind) return m.trackKind;
  const s = m?.skills;
  if (s && typeof s === 'object' && !Array.isArray(s) && !(s instanceof Set)) return 'dog';
  if (m?.breed) return 'dog';
  if (m?.species) return 'animal';
  return 'human';
}
const hasTree = (m) => Array.isArray(m?.skills) || m?.skills instanceof Set;

/**
 * How well m reads a source (0: not at all .. 1), or 'cast' (casting round for a lost trail). o.nose: a beast's
 * species' nose (library/models/animal.json; the sim's caller passes it).
 */
export function signSkill(m, source, o = {}) {
  const own = m?.tracking?.[source];
  if (typeof own === 'number') return clamp01(own);
  const kind = readerKind(m);
  if (kind === 'human' && hasTree(m)) {
    const node = RULES.nodes[source];
    if (!node || !skillSet(m)?.has(node)) return 0;
    if (source === 'cast') return 1;
    const s = RULES.skill.node + RULES.skill.discipline * proficiency(m, 'tracking');
    return clamp01(source === 'scent' ? s * RULES.skill.humanNose : s);
  }
  const v = RULES.kinds[kind]?.[source] ?? 0;
  if (v === 'tracking') return clamp01(m?.skills?.tracking ?? SC.skillDefault);
  if (v === 'nose') return clamp01(o.nose ?? m?.nose ?? SC.skillDefault);
  return clamp01(v);
}
/** Can m read a source at all? */
export const canRead = (m, source, o) => signSkill(m, source, o) > 0;
/** The sources m reads (of those asked), each { source, s }. */
export function readable(m, sources = SIGN_SOURCES, o) {
  const out = [];
  for (const source of sources) {
    const s = signSkill(m, source, o);
    if (s > 0) out.push({ source, s });
  }
  return out;
}
/** The man of `men` who reads the sources best (the most skilled in any of them), or null: none of them reads any. */
export function bestTracker(men, sources = SIGN_SOURCES) {
  let best = null, bs = 0;
  for (const m of men ?? []) {
    if (!m || m.dead) continue;
    for (const source of sources) {
      const s = signSkill(m, source);
      if (s > bs) (bs = s), (best = m);
    }
  }
  return best;
}

/**
 * How m reads the trodden grass with the grass's own search (sim/trails.js findTrail / followTrail, a host that has
 * only those): { r (the radius to find a trail in, m), minPress (to find it), reach (m along it: `reach` × his
 * reach factor), followPress → followTrail's minPress }. A man without a tree: as before (2 m, 0.25, reach, 0.2).
 */
export function trailReading(m, reach = 25) {
  const T = RULES.trail, s = signSkill(m, 'trail');
  const k = reachK(T.reachK, s), f = faintAt(T.faint, s);
  return { r: T.find * k, minPress: T.followPress * f, findPress: T.minPress * f, reach: reach * k };
}

/* ------------------------------------------------------------------ scent (the dogs' logic, sim/dogs.js before FEAT-338) */

/** The people who leave scent: the soldiers and guards, and you. */
export function scentPeople(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar) out.push(e);
  const pl = sim.ai?.player;
  if (pl) out.push(pl.ref ?? Object.assign(pl, { isPlayer: true }));
  return out;
}

/**
 * The beasts that leave scent (FEAT-338, WP-TRACK2): the kinds a big cat hunts (tracking.json beasts.prey.kinds), alive,
 * not ridden nor in a cart's shafts, while a big cat that hunts is in the world (none: none, as before).
 */
export function scentBeasts(sim) {
  const A = sim.world.animals;
  if (!A?.length) return [];
  const K = RULES.beasts.prey.kinds;
  let hunter = false;
  for (const a of A) if (a.hunts && !a.dead) (hunter = true);
  if (!hunter) return [];
  return A.filter((a) => K[a.species] && !a.dead && !a.rider && !a.drive && !a.aloft);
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
/** Smoke at a nose (0..1: the air cell's smoke against a thick room's). */
export function smokeAt(sim, p) {
  const w = sim.world;
  if (w.smokeAt) return Math.min(1, w.smokeAt(p[0], p[1] + 0.3, p[2]));
  if (!w.smoke || !sim.airCellAt) return 0;
  const c = sim.airCellAt(p[0], p[1] + 0.3, p[2]);
  return c >= 0 ? Math.min(1, (8700 * w.smoke[c]) / w.ah ** 3 / 0.4) : 0;
}
/** What of a scent reaches a nose at p (0..1): smoke there hides most of it, flowers and tar under it some. ground: the kind under it, when known. */
export function noseAt(sim, p, ground = null) {
  return 1 - Math.max(SCENT_SMOKE * smokeAt(sim, p), SCENT_GROUND[ground ?? groundKind(sim, p)]?.mask ?? 0);
}

/**
 * The wind's gustiness (0 steady .. 1 squally), kept in w.scentAir: how much its strength and
 * direction vary over the last half minute (the weather's own drift comes through as that), or
 * what the weather says outright (weather.gustiness; weather.turbulence adds to it).
 */
export function scentAir(sim, dt) {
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

/** The scent people leave (a crumb every SCENT_EVERY m), faded by its ground; rain on the trails. */
export function layScent(sim, dt = 0) {
  const w = sim.world;
  const S = (w.scent ??= new Map());
  const now = w.time ?? 0;
  // rain on the trails: seconds of fading added to every crumb laid before it
  const rain = Math.max(0, Math.min(1, sim.weather?.rain ?? 0));
  if (rain > 0) w.scentWash = (w.scentWash ?? 0) + rain * SCENT_RAIN * dt;
  // a strong wind: the trails dried and scattered (none under SC.wind.from: the dogs' as before)
  const U = Math.hypot(...windOf(sim));
  if (U > SC.wind.from) w.scentWash = (w.scentWash ?? 0) + (U - SC.wind.from) * SC.wind.k * dt;
  for (const m of [...scentPeople(sim), ...scentBeasts(sim)]) {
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
 * The scent people leave and the air's gustiness, once a step whoever asks first (the dogs, sim/dogs.js; the beasts on
 * the hunt, sim/animals.js): layScent and scentAir.
 */
export function scentTick(sim, dt) {
  const w = sim.world, now = w.time ?? 0;
  if (w.scentTickT === now && dt > 0) return;
  w.scentTickT = now;
  layScent(sim, dt);
  scentAir(sim, dt);
}

/** The wind over the ground ([x, z] m/s). */
export const windOf = (sim) => {
  const v = weatherWind(sim.weather);
  return [v[0], v[2]];
};

/**
 * How far a man's scent in the air reaches a nose at `at` (m, before the nose's own skill or species × it):
 * downwind of him far, upwind only close. air ({ gust 0..1, t s, phase }): a gusty wind's plume: it swings to and
 * fro about the mean wind (GUST.swing rad at full gustiness, over GUST.period s; each man's plume by its own phase)
 * and is torn into pockets (the downwind reach thinner by up to GUST.thin, pulsing). A steady wind (no air, gust 0):
 * the clean cone.
 */
export function airReach(at, man, wind = [0, 0], air = null) {
  const A = SC.air;
  const dx = at.p[0] - man.p[0], dz = at.p[2] - man.p[2];
  const L = Math.hypot(dx, dz) || 1;
  const U = Math.hypot(wind[0], wind[1]);
  const g = Math.max(0, Math.min(1, air?.gust ?? 0));
  let wx = wind[0], wz = wind[1], thin = 1;
  if (g > 0 && U > A.calm) {
    const t = air.t ?? 0, ph = ((man.p[0] * 0.37 + man.p[2] * 0.61) % 6.283) + (air.phase ?? 0);
    // (two beats that never line up: a meander, not a pendulum)
    const sw = g * GUST.swing * (0.62 * Math.sin((6.283 * t) / GUST.period + ph) + 0.38 * Math.sin((6.283 * t) / (GUST.period * 0.37) + 2.1 * ph));
    const c = Math.cos(sw), s = Math.sin(sw);
    wx = wind[0] * c - wind[1] * s;
    wz = wind[0] * s + wind[1] * c;
    thin = 1 - g * GUST.thin * (0.5 + 0.5 * Math.sin((6.283 * t) / (GUST.period * 0.23) + 3.3 * ph));
  }
  // (the wind from him to the nose: cos of the angle between it and the line to it)
  const down = U > A.calm ? (wx * dx + wz * dz) / (U * L) : 0;
  return down > 0 ? A.down + A.downReach * down * Math.min(1, U / A.downWind) * thin : A.up + A.upK * down;
}
/** How far a nose of scent skill `skill` (0..1) smells a man in the air from (airReach × its reach factor). */
export function smellRange(at, man, wind = [0, 0], air = null, skill = signSkill(at, 'scent')) {
  return reachK(SC.reachK, skill) * airReach(at, man, wind, air);
}

/** The side a reader is on, and a sign's maker's ('player': you). */
// (a beast's: nobody's side, its signs followed only by one after it: a big cat on its prey, WP-TRACK2)
const sideOfMaker = (who) => (who === 'player' ? PLAYER_SIDE : who?.species ? 'neutral' : sideOf(who));

/**
 * The freshest scent a nose's reach ahead of it, of anyone it is after: the next step along the trail (the dog's,
 * now anyone's with a nose: d.trailT, what it has followed so far; d.noseK, what reaches its nose; d.handler, never
 * its handler's). skill: its scent skill (the faintest it still follows).
 */
export function scentAhead(sim, d, skill = signSkill(d, 'scent')) {
  const w = sim.world;
  let best = null;
  const side = d.side ?? sideOf(d);
  for (const [key, L] of w.scent ?? []) {
    const who = key === 'player' ? sim.ai?.player : key;
    if (!who || who === d || who === d.handler || !hostile(side, sideOfMaker(key))) continue;
    if (d.trackTarget && d.trackTarget !== who && !(key === 'player' && d.trackTarget?.isPlayer)) continue;
    // the crumbs within its nose's reach; on to the freshest of them, a little past the one it is at
    // (not back along what it has already followed: d.trailT; nor a crumb too faint for it: faded
    // by its ground or the rain, masked by flowers or tar, or all of it lost in smoke at its nose)
    const need = faintAt(SC.faint, skill), now = w.time ?? 0, nose = d.noseK ?? 1;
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

/* ------------------------------------------------------------------ casting for a lost trail */

/**
 * The next spot of a cast for a lost trail (st.lost: { p where, yaw which way it was going, k the cast's count }):
 * ahead first, then to either side, then behind, on a ring CAST.r0 m out; the next ring CAST.step m wider, to
 * CAST.rings of them (then round again from the first). Only dry ground, by a dry way (dryWay): a river the trail
 * went into is cast along its bank, not swum. null: nowhere dry this second (st.castT: tried again in a second).
 * p: where the caster is (st.p).
 */
export function castAhead(sim, st, p = st.p) {
  const now = sim.world.time ?? 0;
  if (now < (st.castT ?? -Infinity)) return null;
  const Lo = st.lost, n = CAST.arcs.length;
  for (let tries = 0; tries < n * CAST.rings; tries++) {
    const k = Lo.k++ % (n * CAST.rings);
    const a = Lo.yaw + CAST.arcs[k % n], r = CAST.r0 + CAST.step * Math.floor(k / n);
    const g = [Lo.p[0] + Math.sin(a) * r, p[1], Lo.p[2] + Math.cos(a) * r];
    if (dryWay(sim, p, g)) return g;
  }
  st.castT = now + 1;
  return null;
}

/** The ground from p to g (every metre) above water deeper than `wade` (sim/wading.js: a river, the sea, a flood). */
export function dryWay(sim, p, g, wade = CAST.wade) {
  const w = sim.world, ai = sim.ai;
  const L = Math.hypot(g[0] - p[0], g[2] - p[2]);
  const n = Math.max(1, Math.ceil(L));
  let y = p[1];
  for (let i = 1; i <= n; i++) {
    const x = p[0] + ((g[0] - p[0]) * i) / n, z = p[2] + ((g[2] - p[2]) * i) / n;
    const fy = ai?.floorAt ? ai.floorAt(x, z, y + 1.5) : y;
    if (fy == null) return false;
    const W = waterAtFeet(w, x, z, fy);
    if (W && W.depth > wade) return false;
    y = fy;
  }
  return true;
}

/* ------------------------------------------------------------------ the signs of every source */

/**
 * The signs of a source within r m of p (on the ground: x, z), each { source, p, t (when it was left), dir (the way
 * its maker went, rad: atan2(dx, dz), or null), strength (0..1 now, before the reader's skill), who (its maker, or
 * null: unknown) }.
 */
export function signsNear(sim, source, p, r) {
  const w = sim.world, now = w.time ?? 0, out = [];
  const near = (q) => Math.hypot(q[0] - p[0], q[2] - p[2]) <= r;
  if (source === 'scent') {
    for (const [key, L] of w.scent ?? []) {
      const who = key === 'player' ? sim.ai?.player?.ref ?? sim.ai?.player ?? 'player' : key;
      for (let i = 0; i < L.length; i++) {
        const c = L[i];
        if (!near(c.p)) continue;
        const nx = L[i + 1] ?? null;
        out.push({ source, p: c.p, t: c.t, dir: nx ? Math.atan2(nx.p[0] - c.p[0], nx.p[2] - c.p[2]) : null, strength: scentStrength(w, c, now), who });
      }
    }
  } else if (source === 'tracks') {
    const T = RULES.tracks;
    for (const pr of w.groundMarks?.prints ?? []) {
      if (now - pr.t > T.maxAge || Math.hypot(pr.x - p[0], pr.z - p[2]) > r) continue;
      const strength = Math.max(Math.min(1, pr.d / T.fullDepth), (pr.crush ?? 0) * T.crush);
      out.push({ source, p: [pr.x, pr.y, pr.z], t: pr.t, dir: pr.yaw ?? null, strength, who: pr.who ?? null });
    }
  } else if (source === 'trail') {
    const T = w.trails;
    if (!T?.active.size) return out;
    const h = w.h, n = Math.ceil(r / h);
    const take = (j) => {
      if (!(T.press[j] > 0) || now - T.t[j] > RULES.trail.maxAge) return;
      const x = ((j % w.nx) + 0.5) * h, z = (Math.floor(j / w.nx) + 0.5) * h;
      if (Math.hypot(x - p[0], z - p[2]) > r) return;
      out.push({ source, p: [x, p[1], z], t: T.t[j], dir: T.dir[j], strength: T.press[j], who: T.src.get(j) ?? null });
    };
    if (T.active.size < (2 * n + 1) ** 2) for (const j of T.active) take(j);
    else {
      const cx = Math.floor(p[0] / h), cz = Math.floor(p[2] / h);
      for (let z = Math.max(0, cz - n); z <= Math.min(w.nz - 1, cz + n); z++) for (let x = Math.max(0, cx - n); x <= Math.min(w.nx - 1, cx + n); x++) take(x + w.nx * z);
    }
  } else if (source === 'blood') {
    const B = RULES.blood;
    for (const dc of w.decals ?? []) {
      if (dc.kind !== 'blood' || (dc.n?.[1] ?? 1) < B.floor || !near(dc.p)) continue;
      const strength = 1 - (now - (dc.t ?? 0)) / B.life;
      if (strength > 0) out.push({ source, p: dc.p, t: dc.t ?? 0, dir: null, strength, who: dc.who ?? null });
    }
  } else if (source === 'brush') {
    const B = RULES.brush;
    for (const s of w.twigSigns ?? []) {
      if (!near(s.p)) continue;
      const strength = 1 - (now - s.t) / B.life;
      if (strength > 0) out.push({ source, p: s.p, t: s.t, dir: null, strength, who: s.who ?? null });
    }
  } else if (source === 'bent' || source === 'leaves' || source === 'splash') {
    // (sim/groundSigns.js: bent grass, disturbed leaves, mud splashes; worn by their age, the rain, a strong wind)
    for (const s of w.groundSigns ?? []) {
      if (s.kind !== source || !near(s.p)) continue;
      const strength = groundSignStrength(w, s, now);
      if (strength > 0) out.push({ source, p: s.p, t: s.t, dir: s.dir ?? null, strength, who: s.who ?? null });
    }
  }
  return out;
}

/** Are there any signs in this world to read (quick: before a man looks for them)? */
export function hasSigns(w) {
  return !!(w.trails?.active.size || w.groundMarks?.prints?.length || w.scent?.size || w.twigSigns?.length || w.decals?.length || w.groundSigns?.length);
}

/** Does a sign's maker count for this reader: the one it is after (o.target), else not ignored (o.ignore), else of a side hostile to it. */
function counts(m, who, o) {
  if (who != null && (who === m || who === m?.handler)) return false;
  if (o.target != null) return who === o.target || (o.target === 'player' && who?.isPlayer) || (o.target?.isPlayer && (who === 'player' || who?.isPlayer));
  if (o.ignore) return !o.ignore(who);
  if (who == null) return true; // (an unknown maker: worth a look)
  return hostile(m?.side ?? sideOf(m), sideOfMaker(who));
}

/**
 * What signs m reads round p (o.p, else where he is), freshest first: each { source, p, t, age, dir, strength (× his
 * nose for a scent), who }. o: sources (of SIGN_SOURCES; those he cannot read left out), target (the one he is after;
 * else anyone not his side: o.ignore(who) → true leaves a maker out instead), after (only signs left after this
 * time: not back along what he has followed), r (m: else each source's reach × his skill's reachK), nose (a beast's,
 * for its scent skill).
 */
export function readSigns(sim, m, o = {}) {
  const w = sim.world, now = w.time ?? 0;
  const p = o.p ?? m.p;
  const out = [];
  for (const { source, s } of readable(m, o.sources ?? SIGN_SOURCES, o)) {
    const S = RULES[source];
    const r = o.r != null ? o.r * reachK(S.reachK, s) : (source === 'scent' ? NOSE : (source === 'trail' ? RULES.trail.find : S.reach) * reachK(S.reachK, s));
    // how faint a sign it reads: the trail's by its pressing (minPress × its faint factor), the rest a share of a fresh one
    const need = source === 'trail' ? RULES.trail.minPress * faintAt(S.faint, s) : faintAt(S.faint, s);
    const nose = source === 'scent' ? m.noseK ?? noseAt(sim, p) : 1;
    for (const g of signsNear(sim, source, p, r)) {
      if (o.after != null && g.t <= o.after) continue;
      const k = g.strength * nose;
      if (source === 'trail' ? k < need : k <= need) continue;
      if (!counts(m, g.who, o)) continue;
      out.push({ ...g, strength: k, age: now - g.t });
    }
  }
  out.sort((a, b) => b.t - a.t);
  return out;
}

/** The freshest sign m reads round p (o as readSigns; o.r the radius), or null. */
export function findSigns(sim, m, p, o = {}) {
  const only = readable(m, o.sources ?? SIGN_SOURCES, o);
  // (only the trodden grass: the grass's own search, as a man without a tree had it)
  if (only.length === 1 && only[0].source === 'trail') {
    const s = only[0].s;
    const t = findTrail(sim.world, p, (o.r ?? RULES.trail.find) * reachK(RULES.trail.reachK, s), { ignore: o.ignore ?? ((who) => !counts(m, who, o)), maxAge: RULES.trail.maxAge, minPress: RULES.trail.minPress * faintAt(RULES.trail.faint, s) });
    return t ? { source: 'trail', ...t, t: (sim.world.time ?? 0) - t.age, strength: t.press, who: t.src } : null;
  }
  return readSigns(sim, m, { ...o, p })[0] ?? null;
}

/**
 * The next step along the signs m follows (from where he is): the freshest sign in his reach left after the last he
 * followed (m.track.trailT), or null where they end under his feet or are gone (lost). → { p, source, age, dir, who }.
 */
export function nextSign(sim, m, o = {}) {
  const st = (m.track ??= {});
  const p = o.p ?? m.p;
  const best = readSigns(sim, m, { ...o, p, after: st.trailT != null ? st.trailT - 1e-9 : undefined, target: o.target ?? st.target ?? undefined })[0];
  if (!best) return null;
  // (the freshest of them under his feet: nothing fresher in reach, the signs end here)
  if (Math.hypot(best.p[0] - p[0], best.p[2] - p[2]) < 0.3) {
    st.trailT = Math.max(st.trailT ?? -Infinity, best.t + 1e-6);
    return null;
  }
  st.trailT = Math.max(st.trailT ?? -Infinity, best.t);
  return best;
}

/**
 * Follow the signs m reads from `from` the way they get fresher (towards whoever left them), up to o.reach m (×
 * his reach factor): { p (their end), age (there), path [[x, z]…], length, source (the last read) } or null (no
 * signs at from). o: sources, ignore, target, reach. Only the trodden grass (a man without a tree): the grass's own
 * followTrail, as before.
 */
export function followSigns(sim, m, from, o = {}) {
  const w = sim.world, now = w.time ?? 0;
  const only = readable(m, o.sources ?? SIGN_SOURCES, o);
  if (!only.length) return null;
  const top = Math.max(...only.map((q) => q.s));
  const reach = (o.reach ?? 25) * reachK([0.5, 1], top);
  if (only.length === 1 && only[0].source === 'trail') {
    const s = only[0].s;
    const f = followTrail(w, from, { ignore: o.ignore ?? ((who) => !counts(m, who, o)), maxAge: RULES.trail.maxAge, reach: (o.reach ?? 25) * reachK(RULES.trail.reachK, s), minPress: RULES.trail.followPress * faintAt(RULES.trail.faint, s) });
    return f ? { ...f, source: 'trail' } : null;
  }
  const start = readSigns(sim, m, { ...o, p: from, r: 2.5 })[0];
  if (!start) return null;
  let cur = start, len = 0;
  const path = [[start.p[0], start.p[2]]];
  for (let k = 0; k < 400 && len < reach; k++) {
    const nx = readSigns(sim, m, { ...o, p: cur.p, after: cur.t })[0];
    if (!nx) break;
    len += Math.hypot(nx.p[0] - cur.p[0], nx.p[2] - cur.p[2]);
    cur = nx;
    path.push([cur.p[0], cur.p[2]]);
  }
  return { p: [cur.p[0], from[1], cur.p[2]], age: now - cur.t, path, length: len, source: cur.source };
}

/**
 * Following the signs step by step (any agent; the dogs have their own nose: sim/dogs.js): where to go next (goal)
 * and how it goes (state: 'on' along them, 'lost' where they went, casting round ahead if he can (castAhead; the
 * cast node, a dog's), 'end' lost and no cast, 'none' never had them). m.track: { trailT, lost, castT, heading,
 * target }. Events in w.trackEvents: trailLost (where, the ground), trailFound (after how long).
 */
export function trackStep(sim, m, o = {}) {
  const w = sim.world, now = w.time ?? 0;
  const st = (m.track ??= {});
  if (o.target !== undefined) st.target = o.target;
  const nx = nextSign(sim, m, o);
  if (nx) {
    if (st.lost) {
      (w.trackEvents ??= []).push({ kind: 'trailFound', p: m.p.slice(), time: now, after: now - st.lost.t, who: m });
      st.lost = null;
    }
    if (Math.hypot(nx.p[0] - m.p[0], nx.p[2] - m.p[2]) > 0.3) st.heading = Math.atan2(nx.p[0] - m.p[0], nx.p[2] - m.p[2]);
    st.on = true;
    return { goal: nx.p, state: 'on', sign: nx };
  }
  if (!st.on && !st.lost) return { goal: null, state: 'none' };
  if (!st.lost) {
    st.lost = { p: m.p.slice(), yaw: st.heading ?? m.yaw ?? 0, t: now, k: 0 };
    st.on = false;
    (w.trackEvents ??= []).push({ kind: 'trailLost', p: m.p.slice(), time: now, who: m });
  }
  if (!canRead(m, 'cast', o)) return { goal: null, state: 'end' };
  const g = castAhead(sim, st, m.p);
  return { goal: g, state: 'lost' };
}

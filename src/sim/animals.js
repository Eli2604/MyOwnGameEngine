import { SPECIES } from '../models/animal.js';
import { emitSound } from '../ai/perception.js';

/**
 * Animals (models/animal.js): cats and their kin (a house cat, a tiger, a leopard, a lion),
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
 * w.animals: [{ p, home, yaw, species, coat, size, range, hunts, speed, anim, pitch, … }].
 */
const TAU = Math.PI * 2;
const LOUD_DB = 110; // (a shot, a blast, a roar: they all scatter)
const LOUD_KINDS = new Set(['gunshot', 'explosion', 'grenade', 'rocket', 'flashbang', 'eruption', 'crash', 'roar', 'canister', 'catapult']);

export const gaitsOf = (species) => (SPECIES[species] ?? SPECIES.cat).gaits;
/** Its gait by its speed: a cat walks, trots, runs (bounds); a squirrel walks or bounds; a rabbit hops or runs. */
export function gaitOf(species, v) {
  const S = SPECIES[species] ?? SPECIES.cat;
  const G = S.gaits;
  if (v < 0.08) return 'stand';
  if (S.kind === 'rabbit') return v < (G.trot + G.run) / 2 ? 'hop' : 'run';
  if (S.kind === 'squirrel') return v < (G.walk + G.trot) / 2 ? 'walk' : 'bound';
  return v < (G.walk + G.trot) / 2 ? 'walk' : v < (G.trot + G.run) / 2 ? 'trot' : 'run';
}

/** Every step: each animal's senses, fears and acts. */
export function stepAnimals(sim, dt) {
  const w = sim.world;
  if (!w.animals?.length) return;
  for (const a of w.animals) {
    if (a.dead) continue;
    a.t = (a.t ?? 0) + dt;
    think(sim, a, dt);
  }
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
  const W = sim.weather ?? {};
  const u = W.windSpeed ?? 0, a = ((W.windDir ?? 0) * Math.PI) / 180;
  return [u * Math.cos(a), u * Math.sin(a)];
};

/** How far an animal smells a man from: downwind of him far, upwind only close (as a dog, sim/dogs.js; × its species' nose). */
export function smellRange(a, man, wind = [0, 0]) {
  const S = SPECIES[a.species] ?? SPECIES.cat;
  const dx = a.p[0] - man.p[0], dz = a.p[2] - man.p[2];
  const L = Math.hypot(dx, dz) || 1;
  const U = Math.hypot(wind[0], wind[1]);
  // (the wind from him to it: cos of the angle between it and the line to the animal)
  const down = U > 0.3 ? (wind[0] * dx + wind[1] * dz) / (U * L) : 0;
  return S.nose * (down > 0 ? 10 + 45 * down * Math.min(1, U / 3) : 8 + 4 * down);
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
const isBeast = (w, s) => !!s && typeof s === 'object' && (!!s.species || (w.dogs ?? []).includes(s));

/** A loud noise near enough (a shot, an explosion, a roar): where it was, or null. */
function loudNoise(sim, a) {
  const w = sim.world;
  let best = null;
  for (const n of w.noises ?? []) {
    if ((w.time ?? 0) - n.time > 0.5 || n.source === a) continue;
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
    const fy = sim.ai?.floorAt?.(a.p[0], a.p[2], a.p[1] + 2.5);
    if (fy != null) a.p[1] = fy;
    a.grounded = true;
  }
  a.speed = 0;
  a.pitch = 0;
  a.anim = 'stand';
  if (a.leap) return leapStep(sim, a, S, dt);
  if (a.tree) return treeStep(sim, a, S, dt);
  if (a.hunts && huntThink(sim, a, S, dt)) return;
  const t = sense(sim, a);
  const boom = !a.hunts ? loudNoise(sim, a) : null;
  if (boom) scare(a, boom.p, now, S.calm * 1.5);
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
        a.anim = S.kind === 'rabbit' ? 'freeze' : S.kind === 'squirrel' ? 'sitUp' : 'crouch';
        if (t && t.d < S.alertAt) F.until = Math.max(F.until, now + S.calm * 0.5);
        return;
      }
      let ang = Math.atan2(cx, cz);
      if (S.kind === 'rabbit' && L > 2.5) {
        if (now >= (a.zigT ?? 0)) {
          a.zig = -(a.zig || 1);
          a.zigT = now + 0.3 + 0.35 * Math.random();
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
    if (dd > 0.25 && !(A.kind === 'up' && Math.abs(A.goal[1] - a.p[1]) < 0.1 && dd < 0.6)) {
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
  if (A.then === 'stand' || A.then === 'sit') a.flick = Math.sin(a.t * 0.7 + (a.seed ?? 0) * 9) > 0.6;
}

function nextAct(sim, a, S, now) {
  const R = Math.random();
  const home = a.home ?? a.p;
  const range = a.range ?? 12;
  const roam = () => {
    const ang = Math.random() * TAU, r = Math.sqrt(Math.random()) * range;
    return [home[0] + Math.cos(ang) * r, a.p[1], home[2] + Math.sin(ang) * r];
  };
  const near = (r) => {
    const ang = Math.random() * TAU;
    return [a.p[0] + Math.cos(ang) * r, a.p[1], a.p[2] + Math.sin(ang) * r];
  };
  const G = S.gaits;
  if (S.kind === 'rabbit') {
    if (R < 0.5) return { kind: 'graze', goal: near(0.6 + Math.random() * 1.5), speed: G.walk, then: 'graze', stay: 4 + Math.random() * 6, until: now + 30 };
    if (R < 0.75) return { kind: 'hop', goal: roam(), speed: G.trot, then: 'sitUp', stay: 2, until: now + 30 };
    if (R < 0.9) return { kind: 'look', then: 'sitUp', until: now + 2 + Math.random() * 3 };
    return { kind: 'rest', then: 'lie', until: now + 6 + Math.random() * 8 };
  }
  if (S.kind === 'squirrel') {
    if (R < 0.45) return { kind: 'forage', goal: near(1 + Math.random() * 4), speed: G.trot, then: 'graze', stay: 2 + Math.random() * 3, until: now + 20 };
    if (R < 0.6) return { kind: 'roam', goal: roam(), speed: G.trot, then: 'sitUp', stay: 2, until: now + 30 };
    return { kind: 'eat', then: 'sitUp', until: now + 3 + Math.random() * 5 };
  }
  // the cats
  if (a.species === 'cat' && R < 0.12) {
    const up = highSpot(sim, a, S);
    if (up) return { kind: 'up', goal: up, speed: G.walk, then: Math.random() < 0.5 ? 'sit' : 'lie', stay: 10 + Math.random() * 15, until: now + 40 };
  }
  if (R < 0.45) return { kind: 'roam', goal: roam(), speed: G.walk * (a.size ?? 1), then: 'stand', stay: 2, until: now + 60 };
  if (R < 0.6) return { kind: 'sit', then: 'sit', until: now + 5 + Math.random() * 8 };
  if (R < 0.8) return { kind: 'rest', then: 'lie', until: now + 10 + Math.random() * 15 };
  return { kind: 'groom', then: 'groom', until: now + 4 + Math.random() * 6 };
}

/** Somewhere low and solid near a cat it can jump up onto (a crate, a wall's top): its top, or null. */
function highSpot(sim, a, S) {
  const fl = sim.ai?.floorAt;
  if (!fl) return null;
  let best = null;
  for (let k = 0; k < 24; k++) {
    const ang = Math.random() * TAU, r = 1 + Math.random() * 7;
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
  const t = sense(sim, a);
  if (t && t.d < S.alertAt) a.calmAt = now + S.calm;
  if (loudNoise(sim, a)) a.calmAt = now + S.calm * 1.5;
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
 */
function huntThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  let m = a.prey && !a.prey.dead ? a.prey : null;
  if (a.prey?.dead) {
    // its kill: it lies at it
    a.anim = Math.hypot(a.prey.p[0] - a.p[0], a.prey.p[2] - a.p[2]) < 2.5 ? 'lie' : 'stand';
    if (a.anim === 'stand') move(sim, a, a.prey.p, S.gaits.walk, dt, S), (a.anim = 'move');
    return true;
  }
  if (!m) {
    let best = null;
    for (const p of people(sim)) {
      const d = Math.hypot(p.p[0] - a.p[0], p.p[2] - a.p[2]);
      if (d < 90 && (!best || d < best.d)) best = { m: p, d };
    }
    if (!best) return false;
    m = a.prey = best.m;
    a.huntPhase = 'stalk';
  }
  const size = a.size ?? 1;
  const dx = m.p[0] - a.p[0], dz = m.p[2] - a.p[2];
  const dist = Math.hypot(dx, dz) || 1e-3;
  const dir = [dx / dist, dz / dist];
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

function biteStep(sim, a, S, m, dir, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.anim = 'bite';
  a.yaw = Math.atan2(dir[0], dir[1]);
  a.biting = m;
  if (m.isPlayer) {
    if (now >= (a.biteT ?? -9)) {
      a.biteT = now + 0.7;
      (w.playerHits ??= []).push({ zone: Math.random() < 0.4 ? 'head' : 'torso', time: now, from: a.p.slice(), weapon: 'bite' });
      w.playerBitten = now + 1; // (held: walk/walk.js slows you; not w.playerHeld, a dragon's jaws)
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
  const dx = goal[0] - a.p[0], dz = goal[2] - a.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 0.03) return;
  const s = Math.min(L, speed * dt);
  const nx = a.p[0] + (dx / L) * s, nz = a.p[2] + (dz / L) * s;
  const ai = sim.ai;
  const step = S.kind === 'feline' ? 0.45 : 0.3;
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
  if (blocked) {
    // in the way: along a path round it (planned now and then)
    if (ai?.path && (!a.route || (a.routeT ?? 0) < (sim.world.time ?? 0) - 2)) {
      a.route = ai.path(a.p, [goal[0], goal[1] ?? a.p[1], goal[2]], 1500) ?? null;
      a.routeT = sim.world.time ?? 0;
    }
    const nxt = a.route?.find((q) => Math.hypot(q[0] - a.p[0], q[2] - a.p[2]) > 0.4);
    if (nxt) {
      const ex = nxt[0] - a.p[0], ez = nxt[2] - a.p[2], E = Math.hypot(ex, ez) || 1;
      a.p = [a.p[0] + (ex / E) * Math.min(E, s), nxt[1], a.p[2] + (ez / E) * Math.min(E, s)];
      a.yaw = Math.atan2(ex, ez);
      a.speed = speed;
    }
    return;
  }
  if (a.p[1] - fy > 0.5 && S.kind === 'feline') {
    // down off something: a little leap
    a.leap = { from: a.p.slice(), to: [nx + (dx / L) * 0.3, fy, nz + (dz / L) * 0.3], t: 0, T: 0.35, h: 0.1, kind: 'jump' };
    return;
  }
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

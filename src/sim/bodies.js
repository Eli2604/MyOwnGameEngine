import { applyMelee } from '../ai/melee.js';
import { SPECIES } from '../files/creatures.js';

/**
 * Solid bodies (PLAN3 DX, "one engine": the bodies). Every man (a guard, a squad's soldier, a knight,
 * a samurai, a civilian, a climber in the gym, the people of a feast), the player and the animals are
 * one kind of body here: a disc on the ground (an upright capsule seen from above: its radius from
 * the shoulders, the kit and a shield; its height for who is above whom) with a mass (his own and
 * what he carries). Each step after everyone has moved (sim/simulation.js: stepBodies), once:
 *
 *  - the overlaps undone (resolveBodies): two closer than their radii pushed apart by their inverse
 *    masses, the one driving into the other leaning in (his mass counted heavier by his speed into
 *    him: a running man shoves a standing one along, shoulders and shields push), never into a wall
 *    or off a ledge (each body's `free`: the move that is not free goes to the other); one who
 *    holds his place (`anchor`: down, seated, at his spot in the gym, a sparring partner in his
 *    throw) is pushed by nobody, the other gives way. Pairs whose closeness is meant (a clinch, a
 *    throw pair, a man dragging or carrying another, a rider and his mount) are left alone.
 *  - the shove: a body run into hard (the impulse of the closing speed, J = μ·v, μ the reduced
 *    mass) staggers the one taking it (BODIES.stagger) or knocks him over (BODIES.knock: the melee
 *    knock-down's clip, ai/melee.js applyMelee), with the thud of it (an impact event: flesh or
 *    armour on flesh, by what each wears: audio/physics.js material pairs).
 *  - the steering (avoidOthers: the velocity obstacles of src/world/life/crowd.js, shared): a body on his
 *    way bends off the soonest and closest of those near him, all to the same side head on, and
 *    slows behind one standing in his way; the bodies near a point from the last step's grid
 *    (bodiesNear: ai/squad.js and ai/enemies.js move by it).
 *
 * Cost: a spatial hash of BODIES.cell m (every body in one cell, the pairs from the 3×3 around it),
 * BODIES.iters passes; the time and the counts in w.bodyStats ({ n, pairs, moved, shoves, ms }).
 * Pure logic (no three.js): the tests run it on plain objects.
 */
export const BODIES = {
  cell: 1.2, // m: the hash's cell (≥ the widest pair: two men with shields)
  iters: 2, // passes a step (the rest next step)
  dy: 1.2, // m: further apart in height than this, one is above the other (a floor, a ledge)
  human: { r: 0.27, m: 78 }, // a man's shoulders (half their width and a little), his mass bare
  shield: 0.13, // m: a shield on his arm widens him
  armour: { none: 0, soft: 6, plate: 25, heavy: 25 }, // kg
  lean: 1.5, // m/s: driving into him at this speed counts his mass double
  stagger: 95, // N·s: the impulse that staggers (a jog into a man standing: 80 kg at ~2.4 m/s)
  knock: 210, // N·s: the impulse that knocks him over (a sprint into him)
  cooldown: 1.2, // s: one shove a pair at a time
  maxStep: 0.2, // m: the most a body is moved in one pass (a deep overlap undone over a few steps)
  near: 2.2, // m: the steering looks this far
  horizon: 2.5, // s: and this far ahead in time
};

const SKIP_PAIR = ['clinchedBy', 'pinning', 'pinnedBy', 'carry', 'carrying', 'carriedBy', 'dragging', 'draggedBy', 'partner'];
/** Two whose closeness is meant: a clinch, a throw pair, one carrying or dragging the other, a rider and his mount. */
export function meantClose(a, b) {
  for (const k of SKIP_PAIR) if ((a[k] && a[k] === b) || (b[k] && b[k] === a)) return true;
  if (a.throwPair && b.throwPair && a.objIndex === b.objIndex) return true;
  if (a.fightPair && b.fightPair && a.objIndex === b.objIndex) return true; // (a fight pair: sim/closeCombat.js, library/models/fightPair.json) // (a sparring pair: the two of one object, library/models/throwPair.json)
  if (a.mount === b || b.mount === a || a.rider === b || b.rider === a) return true;
  return false;
}

/** A man's body: { r, m } from his kit (its mass, a shield, armour). */
export function manBody(e) {
  let r = BODIES.human.r;
  if (e.shield || e.kit?.shield) r += BODIES.shield;
  if (e.crawling) r += 0.08; // (lying along the ground: wider than his shoulders)
  const m = BODIES.human.m * (e.bodyScale ?? 1) + (e.kitKg ?? 8) + (BODIES.armour[e.kit?.armour] ?? 0);
  return { r, m };
}

/** An animal's body: { r, m } (a disc round its middle, from its shoulder height and its mass), or null (too small to matter, flying). */
export function animalBody(a) {
  const S = SPECIES[a.species];
  if (!S || S.kind === 'bird' || a.flying || a.hidden || a.inTree || a.dead) return null;
  const k = a.size ?? 1;
  const sh = (S.shoulder ?? 0.3) * k;
  if (sh < 0.3) return null; // (a cat, a rabbit, a squirrel: under the feet, round them)
  return { r: Math.min(1.4, 0.32 * sh + 0.05), m: (S.kg ?? 30) * k * k * k };
}

/* ------------------------------------------------------------------ the hash */

const key = (i, k) => (i + 32768) * 65536 + (k + 32768);
/** The bodies by cell (a Map of arrays, reused step to step: no garbage). */
export function buildGrid(list, G = { map: new Map(), used: [] }) {
  for (const L of G.used) L.length = 0;
  G.used.length = 0;
  const c = BODIES.cell;
  for (let n = 0; n < list.length; n++) {
    const b = list[n];
    const k = key(Math.floor(b.p[0] / c), Math.floor(b.p[2] / c));
    let L = G.map.get(k);
    if (!L) G.map.set(k, (L = []));
    if (!L.length) G.used.push(L);
    L.push(n);
  }
  G.list = list;
  return G;
}
/** Calls fn(body, index) for each body in the 3×3 cells round (x, z). */
export function forNear(G, x, z, fn) {
  if (!G?.list) return;
  const c = BODIES.cell, i0 = Math.floor(x / c), k0 = Math.floor(z / c);
  for (let di = -1; di <= 1; di++)
    for (let dk = -1; dk <= 1; dk++) {
      const L = G.map.get(key(i0 + di, k0 + dk));
      if (L) for (const n of L) fn(G.list[n], n);
    }
}

/* ------------------------------------------------------------------ the kernel */

/**
 * Undo the overlaps of a set of bodies: [{ p (its position, moved in place), r, m, v: [vx, vz] (its
 * velocity this step), anchor, free(x, z) → may it stand there, src (what it is: meantClose) }].
 * o.shove(a, b, J, n): a shove (b ran into a hard, or a into b: J the impulse, n from b to a), at
 * most one a body per BODIES.cooldown (o.now). Returns { pairs, moved, shoves }.
 */
export function resolveBodies(list, o = {}) {
  const G = (o.grid = buildGrid(list, o.grid));
  const out = { pairs: 0, moved: 0, shoves: 0, grid: null };
  const now = o.now ?? 0;
  const move = (b, dx, dz) => {
    const L = Math.hypot(dx, dz);
    if (L > BODIES.maxStep) (dx *= BODIES.maxStep / L), (dz *= BODIES.maxStep / L);
    const x = b.p[0] + dx, z = b.p[2] + dz;
    if (b.free && !b.free(x, z)) return false;
    b.p[0] = x;
    b.p[2] = z;
    if (b.moved) b.moved(dx, dz);
    out.moved++;
    return true;
  };
  // the candidate pairs once (the 3×3 cells round each, near enough to touch this step), then the passes over them
  const P = (G.pairs ??= []);
  P.length = 0;
  const c = BODIES.cell;
  for (let ia = 0; ia < list.length; ia++) {
    const a = list[ia];
    const i0 = Math.floor(a.p[0] / c), k0 = Math.floor(a.p[2] / c);
    for (let di = -1; di <= 1; di++)
      for (let dk = -1; dk <= 1; dk++) {
        const L = G.map.get(key(i0 + di, k0 + dk));
        if (!L) continue;
        for (const ib of L) {
          if (ib <= ia) continue;
          const b = list[ib];
          if (Math.abs(a.p[1] - b.p[1]) > BODIES.dy) continue;
          const dx = a.p[0] - b.p[0], dz = a.p[2] - b.p[2], R = a.r + b.r + 0.25;
          if (dx * dx + dz * dz >= R * R) continue;
          if (a.src && b.src && meantClose(a.src, b.src)) continue;
          P.push(ia, ib);
        }
      }
  }
  const pair = (it, ia, ib) => {
    const a = list[ia], b = list[ib];
    let dx = a.p[0] - b.p[0], dz = a.p[2] - b.p[2];
    const R = a.r + b.r;
    if (dx * dx + dz * dz >= R * R) return;
    if (it === 0) out.pairs++;
    let d = Math.hypot(dx, dz);
    if (d < 1e-6) {
      // (on one spot: apart by their order)
      dx = Math.cos(ia * 2.399);
      dz = Math.sin(ia * 2.399);
      d = 1;
    }
    const nx = dx / d, nz = dz / d; // from b to a
    const va = a.v ?? ZERO, vb = b.v ?? ZERO;
    // (his speed into the other: he leans in, his mass counts more)
    const driveA = Math.max(0, -(va[0] * nx + va[1] * nz)), driveB = Math.max(0, vb[0] * nx + vb[1] * nz);
    const wa = a.anchor ? 0 : 1 / (a.m * (1 + driveA / BODIES.lean));
    const wb = b.anchor ? 0 : 1 / (b.m * (1 + driveB / BODIES.lean));
    if (it === 0 && o.shove) {
      const closing = vb[0] * nx + vb[1] * nz - (va[0] * nx + va[1] * nz);
      const J = (closing * a.m * b.m) / (a.m + b.m);
      if (J > BODIES.stagger) {
        // (one shove a body at a time: its time kept on it, a number, so a saved game plays on the same)
        const s = a.src ?? a, t = b.src ?? b;
        if (now - (s.shoveAt ?? -Infinity) > BODIES.cooldown && now - (t.shoveAt ?? -Infinity) > BODIES.cooldown) {
          s.shoveAt = t.shoveAt = now;
          out.shoves++;
          o.shove(a, b, J, [nx, nz], driveA, driveB);
        }
      }
    }
    if (wa + wb <= 0) return;
    const over = R - d;
    const ka = wa / (wa + wb), kb = wb / (wa + wb);
    const okA = ka > 0 && move(a, nx * over * ka, nz * over * ka);
    const okB = kb > 0 && move(b, -nx * over * kb, -nz * over * kb);
    // (one against a wall: the other takes all of it)
    if (ka > 0 && !okA && okB && !b.anchor) move(b, -nx * over * ka, -nz * over * ka);
    else if (kb > 0 && !okB && okA && !a.anchor) move(a, nx * over * kb, nz * over * kb);
  };
  for (let it = 0; it < (o.iters ?? BODIES.iters); it++) for (let k = 0; k < P.length; k += 2) pair(it, P[k], P[k + 1]);
  out.grid = G;
  return out;
}
const ZERO = [0, 0];
/** A field of o kept off its enumerable keys (the snapshots, the saves: no cycles, no functions in them). */
function hidden(o, k, make) {
  if (!Object.prototype.hasOwnProperty.call(o, k)) Object.defineProperty(o, k, { value: make(), writable: true, enumerable: false, configurable: true });
  return o[k];
}

/* ------------------------------------------------------------------ steering (shared with src/world/life/crowd.js) */

/**
 * The others near a body on his way (velocity obstacles: src/world/life/crowd.js's, shared): for each one
 * near (`others`: fn(cb) calling cb(b) for each, b: { p, v? }), the time to the closest approach from
 * both velocities, and how close: the sooner and the closer, the harder he steers off (head on: all
 * to the same side, so that two who meet pass); slower while one stands close in his way. His way
 * (ux, uz) at speed v, his radius r (the other's b.r ?? r). Returns [ux, uz, slow] bent, or null.
 * o.skip(b): one not to avoid (the man he goes for). o.near, o.horizon: how far he looks; o.velOf(b),
 * o.rOf(b): the velocity and radius of another (b.v ?? b.vel, b.r ?? r).
 */
export function avoidOthers(a, ux, uz, v, others, o = {}) {
  const near = o.near ?? BODIES.near, horizon = o.horizon ?? BODIES.horizon, r = o.r ?? BODIES.human.r;
  let sx = 0, sz = 0, slow = 1;
  others((b) => {
    if (b === a || (o.skip && o.skip(b))) return;
    const rx = b.p[0] - a.p[0], rz = b.p[2] - a.p[2];
    const dist = Math.hypot(rx, rz);
    if (dist > near || dist < 1e-6) return;
    if (o.dy != null && Math.abs((b.p[1] ?? 0) - (a.p[1] ?? 0)) > o.dy) return;
    const bv = (o.velOf ? o.velOf(b) : b.v ?? b.vel) ?? ZERO;
    const rb = o.rOf ? o.rOf(b) : b.r ?? r;
    const vx = ux * v - bv[0], vz = uz * v - bv[1];
    const vv = vx * vx + vz * vz;
    if (vv < 1e-6) return;
    const tc = (rx * vx + rz * vz) / vv;
    if (tc <= 0 || tc > horizon) return;
    const cx = rx - vx * tc, cz = rz - vz * tc;
    const miss = Math.hypot(cx, cz);
    const R = r + rb + 0.15;
    if (miss >= R) return;
    const w = (1 - tc / horizon) * (1 - miss / R);
    // (off to the side the closest approach is not on; head on: all to the same side)
    let ox = -cx, oz = -cz;
    if (Math.hypot(ox, oz) < 0.05) (ox = uz), (oz = -ux);
    const on = Math.hypot(ox, oz);
    sx += (ox / on) * w * 1.6;
    sz += (oz / on) * w * 1.6;
    // (one standing close in his way ahead: slower, till he is past)
    if (dist < r + rb + 0.25 && rx * ux + rz * uz > 0) slow = Math.min(slow, 0.35);
  });
  if (!sx && !sz) return slow === 1 ? null : [ux, uz, slow];
  let nx = ux + sx, nz = uz + sz;
  const n = Math.hypot(nx, nz);
  if (n < 1e-6) return [ux, uz, slow];
  nx /= n;
  nz /= n;
  // (not back the way he came: sideways at most, and slower)
  const k = nx * ux + nz * uz;
  if (k < 0) {
    const px = nx - k * ux, pz = nz - k * uz, pn = Math.hypot(px, pz) || 1;
    nx = px / pn;
    nz = pz / pn;
    slow = Math.min(slow, 0.4);
  }
  return [nx, nz, slow];
}

/**
 * A mover's step bent round the bodies near him (the last step's grid, w.bodyGrid): [ux, uz, slow] or
 * null. goal: where he is going ([x, y, z]): a body at it is what he goes for, not one to go round.
 */
export function steerBodies(w, e, ux, uz, v, goal = null) {
  const G = w.bodyGrid;
  if (!G?.list || v < 0.05) return null;
  const me = e.solid ?? null;
  return avoidOthers(me ?? e, ux, uz, v, (cb) => forNear(G, e.p[0], e.p[2], (b) => b.src !== e && cb(b)), {
    dy: BODIES.dy,
    r: me?.r ?? BODIES.human.r,
    skip: (b) => (goal && Math.hypot(b.p[0] - goal[0], b.p[2] - goal[2]) < 0.9) || (b.src && meantClose(e, b.src)) || (b.src && e.meleeFoe === b.src),
  });
}

/* ------------------------------------------------------------------ the world's step */

/** Out of the bodies this step: in a car, on a mount, through the air, on a rope or a wall, mid-vault. */
const outOfIt = (e) => e.dead || !e.p || e.inCar || e.vehicle || e.mount || e.thrown || e.plunge || e.onRock || e.trav || e.rope || e.hidden || e.gone || e.zoneFloat;

/**
 * The shared step (sim/simulation.js, after the AI, the squads, the dogs and the animals moved):
 * every man in w.enemies, the player (sim.ai.player with its moveBy), the dogs and the animals big
 * enough to matter, as bodies; their overlaps undone, the shoves felt. `prev`: where each of
 * w.enemies was before this step (their velocities).
 */
export function stepBodies(sim, dt, prev = null) {
  const w = sim.world;
  const t0 = performance.now();
  // (its working state kept off the world's enumerable keys: a saved game is the same with or without it)
  const list = hidden(w, '_bodyList', () => []);
  const G0 = hidden(w, 'bodyGrid', () => ({ map: new Map(), used: [] }));
  list.length = 0;
  const ai = sim.ai;
  const floorAt = ai?.floorAt ? (x, z, y) => ai.floorAt(x, z, y) : null;
  const blocked = ai?.blocked ? (x, z, y) => ai.blocked(x, z, y) : null;
  const freeFor = (e) => (x, z) => {
    if (!floorAt) return true;
    if (x < 0.2 || z < 0.2 || x > w.size[0] - 0.2 || z > w.size[2] - 0.2) return false;
    const fy = floorAt(x, z, e.p[1] + 0.5);
    return fy !== null && Math.abs(fy - e.p[1]) <= 0.45 && !(blocked && blocked(x, z, fy));
  };
  const idt = dt > 1e-6 ? 1 / dt : 0;
  const now = w.time ?? 0;
  w.enemies.forEach((e, k) => {
    if (outOfIt(e)) return;
    const q = prev?.[k];
    const vx = q ? (e.p[0] - q[0]) * idt : 0, vz = q ? (e.p[2] - q[2]) * idt : 0;
    const B = manBody(e);
    const down = (e.knockedUntil ?? -Infinity) > now || e.down || e.downed;
    const b = hidden(e, 'solid', () => ({}));
    b.p = e.p;
    b.r = B.r;
    b.m = B.m;
    b.v = Math.hypot(vx, vz) < 12 ? [vx, vz] : [0, 0];
    // (held in his place: down, seated, at his spot in the gym, in a routine that puts him there)
    b.anchor = !!(down || e.seated || e.anchor || e.held || (e.gymId != null && !e.moving) || (e.guardCtl && !e.moving));
    b.free = freeFor(e);
    b.src = e;
    // (pushed up a step, onto it: a gym's walker off a mat's edge shoved back onto it stood 0.34 m in it, FEAT-306)
    b.moved = floorAt ? () => {
      const fy = floorAt(e.p[0], e.p[2], e.p[1] + 0.5);
      if (fy != null && fy > e.p[1]) e.p[1] = fy;
    } : null;
    list.push(b);
  });
  // the player (player/walk.js puts himself in: ai.player.moveBy moves him, if he may go there)
  const pl = ai?.player;
  if (pl?.p && pl.moveBy && !pl.noBody && !pl.inCar) {
    const b = hidden(w, '_playerBody', () => ({ src: null }));
    b.p = pl.p.slice();
    b.r = BODIES.human.r;
    b.m = pl.mass ?? 90;
    b.v = pl.v ?? [0, 0];
    b.anchor = false;
    b.free = null;
    b.src = pl;
    const p0 = b.p.slice();
    b.moved = () => {
      const ok = pl.moveBy(b.p[0] - p0[0], b.p[2] - p0[2]);
      if (!ok) (b.p[0] = p0[0]), (b.p[2] = p0[2]);
      else (p0[0] = b.p[0]), (p0[2] = b.p[2]);
    };
    list.push(b);
  }
  // the dogs and the animals (big enough to be in the way: a sheep, a horse, an elephant)
  for (const d of w.dogs ?? []) {
    if (!d.p || d.dead || d.carried) continue;
    const b = hidden(d, 'solid', () => ({}));
    Object.assign(b, { p: d.p, r: 0.22, m: d.kg ?? 30, v: d.v?.length === 2 ? d.v : [0, 0], anchor: false, free: null, src: d, moved: null });
    list.push(b);
  }
  for (const a of w.animals ?? []) {
    if (!a.p) continue;
    const A = animalBody(a);
    if (!A) continue;
    const b = hidden(a, 'solid', () => ({}));
    Object.assign(b, { p: a.p, r: A.r, m: A.m, v: [0, 0], anchor: !!a.rider || a.anim === 'lie' || a.anim === 'sleep', free: null, src: a, moved: null });
    list.push(b);
  }
  const st = resolveBodies(list, {
    grid: G0,
    now,
    shove: (a, b, J, n, driveA, driveB) => shove(sim, a, b, J, n, driveA, driveB),
  });
  buildGrid(list, G0);
  const ms = performance.now() - t0;
  const S = hidden(w, 'bodyStats', () => ({ n: 0, pairs: 0, moved: 0, shoves: 0, ms: 0, msMax: 0 }));
  S.n = list.length;
  S.pairs = st.pairs;
  S.moved = st.moved;
  S.shoves += st.shoves;
  S.ms = S.ms * 0.95 + ms * 0.05;
  S.msMax = Math.max(S.msMax * 0.999, ms);
  return st;
}

/** What a body wears where it is struck (the sound's material: audio/physics.js MATERIALS). */
export function bodyMaterial(e) {
  if (!e) return 'flesh';
  const o = e.outfit?.id ?? e.archetype;
  if (e.kit?.armour === 'plate' || e.kit?.armour === 'heavy' || o === 'knight' || o === 'king') return 'steel';
  if (e.shield || e.kit?.shield) return 'oak';
  return 'flesh';
}

/** A shove felt: the one taking it staggers or goes over (ai/melee.js applyMelee), the thud heard. */
function shove(sim, a, b, J, n, driveA, driveB) {
  const w = sim.world;
  // (the one taking it: the one not driving, or driving less)
  const [hit, by, dir] = driveA >= driveB ? [b, a, [-n[0], -n[1]]] : [a, b, n];
  const e = hit.src, by_ = by.src;
  const mid = [(a.p[0] + b.p[0]) / 2, Math.max(a.p[1], b.p[1]) + 1.25, (a.p[2] + b.p[2]) / 2];
  const mu = (a.m * b.m) / (a.m + b.m), v = J / mu;
  w.events.push({ type: 'impact', pos: mid, materials: [bodyMaterial(by_), bodyMaterial(e)], energy: 0.5 * mu * v * v, mass: mu, speed: v, radius: 0.12, size: 0.5, sizeA: 0.4, time: w.time, kind: 'body' });
  if (!e || e === sim.ai?.player || !Array.isArray(e.p) || hit.anchor) return;
  if (e.species || e.kg) return; // (an animal: shoved, not felled by a man)
  const now = e.squad ? sim.squadMap?.get(e.unit ?? 'Alpha')?.time ?? w.time : w.time;
  if ((e.knockedUntil ?? -Infinity) > now) return;
  // (facing the shove: he braces; from behind or the side: over more easily)
  const facing = Math.sin(e.yaw ?? 0) * -dir[0] + Math.cos(e.yaw ?? 0) * -dir[1];
  const k = J * (facing > 0.5 ? 0.8 : 1.15);
  if (k > BODIES.knock) {
    // knocked over backwards along the shove (his yaw turned to face it, so the clip's "back" is along it)
    e.yaw = Math.atan2(-dir[0], -dir[1]);
    applyMelee(e, { hit: true, dmg: 2, stun: 1.6, react: 'knockDown', down: true }, now, by_);
    w.events.push({ type: 'knockedDown', pos: e.p.slice(), time: w.time, by: 'body' });
  } else applyMelee(e, { hit: true, dmg: 0, stun: 0.35, react: 'hitBody' }, now, by_);
}

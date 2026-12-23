import { emitSound } from '../ai/perception.js';
import { pushSpray } from '../sim/hullSpray.js';
import { hullHit } from '../vehicles/water/frigateWorld.js';
import { hullRammed, hullStruck } from '../vehicles/core/shipDamage.js';
import { holeBoat, boatBlast, toLocal } from '../sim/boats.js';
import { inOuterHull } from '../vehicles/water/subLayout.js';
import { idCounter } from '../sim/ids.js';
import { tuned } from '../rig/rigTuning.js';
import { munition } from '../rig/munitions.js';

/**
 * Torpedoes (fired from a submarine's tubes: src/vehicles/water/subSim.js fire; on w.torpedoes).
 *
 * A WW2-type 53 cm torpedo, 7.2 m long, 1.5 t: out of the tube on the compressed air's push
 * (11 m/s, a burst of bubbles at the muzzle), its motor started after a second, up to its set
 * speed (20 m/s, ~40 knots) for its range (4.5 km). Its gyro takes it round to the course set (a
 * turn of ~170 m radius) and its depth gear to the depth set (a ship's draught: 3.5 m, a boat's 1
 * m, a submarine's where she is); a steam torpedo leaves its trail of exhaust bubbles (they come up
 * as a white track on the sea when it runs shallow). A homing one (an acoustic seeker: a cone of
 * ±35° ahead, ~450 m) turns for the loudest thing in its cone once it is armed.
 *
 * It is armed 30 m from the tube. It hits what its way passes through: a frigate's hull (her
 * shape, src/vehicles/water/frigateWorld.js hullHit), a boat's (within its hull's plan and draught), a
 * submarine's (her outer hull, src/vehicles/water/subLayout.js inOuterHull, its magnetic pistol firing within
 * a metre and a half). Its warhead (280 kg of TNT, ~1.2 GJ):
 *  - a column of water (the spray's column, render/waveSpray.js; and render/submarine.js draws the
 *    blast's own: the flash, the gas bubble, the dome and the plume), the boom heard far;
 *  - a frigate: her side stove in under the waterline (src/vehicles/core/shipDamage.js hullRammed: a breach
 *    of ~3 m², most of her soundness), splinters among her men (hullStruck), lifted bodily;
 *  - a boat: its planking blown in (sim/boats.js holeBoat, boatBlast): swamped and sunk;
 *  - a submarine: her pressure hull holed by the blast (Submarine.struck: near misses too, less by
 *    the distance), the shock throwing her.
 * Past its range it sinks (spent).
 *
 *   launchTorpedo(w, spec)   spec from Submarine.fire → the torpedo on w.torpedoes
 *   stepTorpedoes(sim, dt)   each step (src/vehicles/water/subWorld.js)
 *   TORPEDO                  its numbers
 *   TORPEDO_MUNITION         the torpedo as data (rig/munitions.js): submarine.rig.json's munitions.torpedo
 */
/** The torpedo as a munition (PLAN3 HH, FEAT-206 R5): its size, run, range, warhead and seeker. */
export const TORPEDO_MUNITION = munition('submarine#submarine', 'torpedo');
/** What the run reads of it: { length, radius, speed, range, homeRange, homeCone (rad: half its seeker's fov), E (J) }. */
export const torpedoOfMunition = (m) => ({
  length: m.length,
  radius: m.calibre / 2,
  speed: m.speed,
  range: m.range,
  homeRange: m.seeker?.range ?? 0,
  homeCone: ((m.seeker?.fov ?? 0) * Math.PI) / 360,
  E: (m.warhead?.tnt ?? 0) * 4.184e6,
});
/**
 * Its numbers: its munition's (its seeker's cone too: homeCone, from its fov), and its run's (accel, arm, turn, climb,
 * start, trailEvery) its rig's tuning
 * 'torpedo.*' (public/examples/rigs/submarine.rig.json; PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning).
 */
export const TORPEDO = tuned('submarine#submarine', torpedoOfMunition(TORPEDO_MUNITION), { group: 'torpedo' });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NEXT = idCounter('torpedo'); // (sim/ids.js: saved with a game)

/** A torpedo for the world: on w.torpedoes, its launch on w.subFx (the bubbles). */
export function launchTorpedo(w, spec) {
  const T = {
    id: ++NEXT.n,
    p: spec.p.slice(),
    v: spec.v.slice(),
    yaw: spec.yaw,
    pitch: 0,
    speed: Math.hypot(spec.v[0], spec.v[2]),
    set: { course: spec.course, depth: spec.depth, speed: spec.speed ?? TORPEDO.speed, homing: !!spec.homing, at: spec.at ?? null },
    from: spec.from ?? null,
    target: spec.target ?? null,
    t: 0,
    run: 0,
    state: 'run',
    trail: 0,
    level: spec.level ?? spec.from?.level ?? w.sea?.level ?? 0,
    steam: spec.steam !== false,
    lock: null,
  };
  (w.torpedoes ??= []).push(T);
  (w.subFx ??= []).push({ kind: 'launch', p: T.p.slice(), dir: [Math.cos(T.yaw), 0, -Math.sin(T.yaw)], t: w.time ?? 0 });
  emitSound(w, { pos: T.p, loudness_dB: 150, kind: 'impact' });
  w.events?.push({ type: 'torpedo', pos: T.p.slice(), time: w.time ?? 0, name: `torpedo away (${spec.tube ?? ''})` });
  return T;
}

/** Where a thing is (a frigate, a boat, a submarine): its point and its velocity. */
export function vesselState(o) {
  if (o.ship) {
    const b = o.ship.body;
    return { p: o.ship.toWorld([0, -1.5, 0]), v: [b.vx, b.vy, b.vz], kind: 'frigate' };
  }
  if (o.body?.hull) {
    const b = o.body;
    return { p: [b.X, b.Y, b.Z], v: [b.vx ?? 0, b.vy ?? 0, b.vz ?? 0], kind: 'boat' };
  }
  if (o.H && o.body) {
    const b = o.body;
    return { p: o.toWorld([0, -2, 0]), v: [b.vx, b.vy, b.vz], kind: 'submarine' };
  }
  return null;
}

/** What it could hit (afloat, not its own boat): [{ o, kind }]. */
function targetsOf(w, T) {
  const out = [];
  for (const F of w.frigates ?? []) if (!F.wreck && !F.damage?.sunk) out.push({ o: F, kind: 'frigate' });
  for (const f of w.floats ?? []) if (f.body && !f.body.sunk && f.row) out.push({ o: f, kind: 'boat' });
  for (const S of w.subs ?? []) if (S.sub !== T.from && !S.sub.damage.sunk) out.push({ o: S.sub, kind: 'submarine', S });
  return out;
}

/** The point of a segment p0 → p1 in its hull, or null (and how near it passed: a submarine's). */
function strikes(w, X, p0, p1) {
  if (X.kind === 'frigate') {
    const H = hullHit(X.o, p0, p1);
    return H ? { p: H.p, q: H.q } : null;
  }
  const n = Math.max(2, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / 0.5));
  if (X.kind === 'boat') {
    const b = X.o.body;
    const hull = b.hull;
    if (Math.hypot(b.X - p1[0], b.Z - p1[2]) > hull.L + 10) return null;
    for (let k = 0; k <= n; k++) {
      const p = [p0[0] + ((p1[0] - p0[0]) * k) / n, p0[1] + ((p1[1] - p0[1]) * k) / n, p0[2] + ((p1[2] - p0[2]) * k) / n];
      const l = toLocal(b, p);
      // (its plan, a torpedo's height round it: a shallow runner hits it; one set deep passes under)
      if (l[0] > hull.x0 - 0.3 && l[0] < hull.x1 + 0.3 && Math.abs(l[2]) < hull.B / 2 + 0.35 && l[1] > -1.4 && l[1] < hull.D) return { p, q: l };
    }
    return null;
  }
  const S = X.o;
  if (Math.hypot(S.body.X - p1[0], S.body.Z - p1[2]) > 45) return null;
  for (let k = 0; k <= n; k++) {
    const p = [p0[0] + ((p1[0] - p0[0]) * k) / n, p0[1] + ((p1[1] - p0[1]) * k) / n, p0[2] + ((p1[2] - p0[2]) * k) / n];
    const q = S.toShip(p);
    if (inOuterHull(q, 1.5)) return { p, q };
  }
  return null;
}

/** Each step: the torpedoes run, home, hit or are spent. */
export function stepTorpedoes(sim, dt) {
  const w = sim.world;
  const L = w.torpedoes;
  if (!L?.length || !(dt > 0)) return;
  for (const T of L) {
    if (T.state !== 'run') continue;
    stepOne(sim, T, dt);
  }
  // (done ones off the list after a while: their trail drawn out first)
  w.torpedoes = L.filter((T) => T.state === 'run' || (w.time ?? 0) - (T.doneT ?? 0) < 8);
}

function stepOne(sim, T, dt) {
  const w = sim.world;
  const C = TORPEDO;
  T.t += dt;
  const p0 = T.p.slice();
  // its motor: out of the tube coasting, then up to its speed
  const running = T.t > C.start;
  const want = running ? T.set.speed : 0;
  T.speed = running ? Math.min(want, T.speed + C.accel * dt) : Math.max(0, T.speed - 2 * dt);
  // its gyro: the course set, or (homing, armed) the loudest thing in its cone
  let course = T.set.course;
  // (a point set for it to run through: its gyro brought round onto the track there, then straight on)
  const A = T.set.at;
  if (A) {
    const dA = Math.hypot(A[0] - T.p[0], A[2] - T.p[2]);
    if (dA > 40 && !T.passed) course = Math.atan2(-(A[2] - T.p[2]), A[0] - T.p[0]);
    else {
      T.passed = true;
      T.set.course = T.yaw;
      course = T.yaw;
    }
  }
  if (T.set.homing && T.run > C.arm) {
    T.seek = (T.seek ?? 0) - dt;
    if (T.seek <= 0) {
      T.seek = 0.3;
      T.lock = seek(w, T);
    }
    if (T.lock) {
      const st = vesselState(T.lock.o);
      if (st) {
        // (a little lead: where it will be by the time it gets there)
        const d = Math.hypot(st.p[0] - T.p[0], st.p[2] - T.p[2]);
        const tt = d / Math.max(5, T.speed);
        const ax = st.p[0] + st.v[0] * tt * 0.5, az = st.p[2] + st.v[2] * tt * 0.5;
        course = Math.atan2(-(az - T.p[2]), ax - T.p[0]);
        T.set.depth = clamp(T.level - st.p[1], 1, 300);
      }
    }
  }
  if (running) T.yaw += clamp(wrap(course - T.yaw), -C.turn * dt, C.turn * dt);
  const depth = T.level - T.p[1];
  const vy = running ? clamp(0.5 * (depth - T.set.depth), -C.climb, C.climb) : -0.4;
  T.pitch = Math.atan2(vy, Math.max(1, T.speed));
  // (out of the tube: its own way from the push, slowing; then its own)
  const s = T.speed;
  const fx = Math.cos(T.yaw), fz = -Math.sin(T.yaw);
  if (!running) {
    T.v[0] *= 1 - 0.6 * dt;
    T.v[2] *= 1 - 0.6 * dt;
    T.v[1] = vy;
  } else {
    const k = Math.min(1, dt * 2);
    T.v[0] += (fx * s - T.v[0]) * k;
    T.v[2] += (fz * s - T.v[2]) * k;
    T.v[1] = vy;
  }
  T.p[0] += T.v[0] * dt;
  T.p[1] += T.v[1] * dt;
  T.p[2] += T.v[2] * dt;
  // (never out of the sea: a surface runner porpoises at it)
  if (T.p[1] > T.level - 0.4) T.p[1] = T.level - 0.4;
  const step = Math.hypot(T.p[0] - p0[0], T.p[2] - p0[2]);
  T.run += step;
  // its trail: the exhaust's bubbles (w.subFx: the drawing makes them rise and burst)
  if (T.steam && running) {
    T.trail += dt;
    if (T.trail >= C.trailEvery) {
      T.trail = 0;
      (w.subTrail ??= []).push({ p: [T.p[0] - fx * 3.8, T.p[1], T.p[2] - fz * 3.8], t: w.time ?? 0, id: T.id });
      if (w.subTrail.length > 1600) w.subTrail.splice(0, w.subTrail.length - 1600);
      // (shallow: its track on the sea a few seconds later)
      T.wakeT = (T.wakeT ?? 0) + C.trailEvery;
      if (depth < 7 && T.wakeT > 0.6 && w.sea) {
        T.wakeT = 0;
        pushSpray(w, { kind: 'wake', p: [T.p[0] - fx * 8, T.level, T.p[2] - fz * 8], s: 0.22, r: 0.9, spray: 0, energy: 0 });
      }
    }
  }
  // armed: does it strike anything?
  if (T.run > C.arm) {
    for (const X of targetsOf(w, T)) {
      const H = strikes(w, X, p0, T.p);
      if (H) return detonate(sim, T, H.p, X, H.q);
    }
  }
  if (T.run > C.range) {
    T.state = 'spent';
    T.doneT = w.time ?? 0;
    w.events?.push({ type: 'torpedo', pos: T.p.slice(), time: w.time ?? 0, name: 'a torpedo runs out and sinks' });
  }
}

/** The loudest thing in its seeker's cone (the nearest of them, not its own boat), or null. */
function seek(w, T) {
  const C = TORPEDO;
  let best = null, bd = Infinity;
  const fx = Math.cos(T.yaw), fz = -Math.sin(T.yaw);
  for (const X of targetsOf(w, T)) {
    const st = vesselState(X.o);
    if (!st) continue;
    const dx = st.p[0] - T.p[0], dy = st.p[1] - T.p[1], dz = st.p[2] - T.p[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > C.homeRange || d < 1) continue;
    const c = (dx * fx + dz * fz) / Math.max(1e-6, Math.hypot(dx, dz));
    if (c < Math.cos(C.homeCone)) continue;
    // (a quiet one stopped is harder to hear: nearer counts)
    const loud = Math.hypot(st.v[0], st.v[2]) > 0.8 ? 1 : 0.55;
    const score = d / loud;
    if (score < bd) {
      bd = score;
      best = X;
    }
  }
  return best;
}

/**
 * Its warhead goes off at p (world), in or by X ({ o, kind }) (or nothing: null). The water column,
 * the blast's drawing, the boom; the damage to what it struck and to what is near.
 */
export function detonate(sim, T, p, X = null, q = null) {
  const w = sim.world;
  const C = TORPEDO;
  T.state = 'hit';
  T.doneT = w.time ?? 0;
  T.hitP = p.slice();
  const level = T.level;
  const depth = Math.max(0, level - p[1]);
  // the column: the higher the shallower it goes off (a deep one: a dome and a boil)
  const shallow = Math.max(0, 1 - depth / 30);
  if (w.sea) {
    pushSpray(w, { kind: 'splash', shot: true, p: [p[0], level, p[2]], spray: 900 * shallow + 60, vUp: 14 + 34 * shallow, r: 2.5 + 3 * shallow, v: [0, 0, 0], energy: C.E });
    pushSpray(w, { kind: 'slam', p: [p[0], level, p[2]], v: [0, 0, 0], vc: 6, spray: 200 * shallow, width: 12, f: [1, 0, 0], energy: C.E * 0.01 });
  }
  (w.subFx ??= []).push({ kind: 'explosion', p: p.slice(), depth, level, t: w.time ?? 0, what: X?.kind ?? 'none' });
  emitSound(w, { pos: p, loudness_dB: 210, kind: 'explosion' });
  w.noises?.push({ p: p.slice(), loud: 200, time: w.time ?? 0, kind: 'explosion' });
  const name = X ? `torpedo hits the ${X.kind}` : 'a torpedo explodes';
  w.events?.push({ type: 'torpedoHit', pos: p.slice(), time: w.time ?? 0, name, what: X?.kind ?? null });
  T.struck = X?.kind ?? null;
  T.victim = X?.o ?? null;
  // what it struck
  if (X?.kind === 'frigate') {
    const F = X.o;
    // her side stove in under her waterline, her soundness gone, splinters among her men
    hullRammed(sim, F, q, 3.6e6, 2.8);
    hullStruck(sim, F, q, [0, 0, -Math.sign(q[2] || 1)], 2e5);
    // (the gas bubble under her lifts her bodily and drops her)
    F.ship.impulse?.(p, [0, 2.2e6, 0]);
    F.torpedoed = (F.torpedoed ?? 0) + 1;
    // (her lookouts: something under the sea, run from it: src/ai/commanders/battle.js seaMonsters)
    if (T.from) markThreat(w, T.from);
  } else if (X?.kind === 'boat') {
    holeBoat(X.o, p, 0.5);
    holeBoat(X.o, [p[0] + 0.3, p[1], p[2]], 0.3);
  } else if (X?.kind === 'submarine') {
    X.o.struck(p, C.E, 0);
  }
  // near it: the boats blown, the other submarines shaken and holed by the distance
  boatBlast(sim, p, 14);
  for (const S of w.subs ?? []) {
    const sub = S.sub;
    if (sub === X?.o || sub.damage.sunk) continue;
    const c = sub.toWorld([0, -2, 0]);
    const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    if (d < 40) {
      // (the nearest point of her hull: roughly, her length along the line)
      const lq = sub.toShip(p);
      const nearX = clamp(lq[0], -30, 30);
      const dd = Math.hypot(lq[0] - nearX, lq[1] + 2, lq[2]);
      if (dd < 18) sub.struck(p, C.E, Math.max(1.5, dd));
    }
  }
}

/** A submarine that has struck: the frigates' lookouts take her for a monster under the sea and run (src/ai/commanders/battle.js). */
function markThreat(w, sub) {
  const M = (w.seaMonsters ??= []).find((m) => m.sub === sub);
  if (M) return;
  w.seaMonsters.push({
    kind: 'submarine',
    sub,
    get p() {
      return sub.toWorld([0, 0, 0]);
    },
    get gone() {
      return sub.damage.sunk;
    },
  });
}

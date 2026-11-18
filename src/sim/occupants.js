import { boardCar, leaveCar, SEAT_DROP } from './cars.js';
import { carToWorld } from './carPhysics.js';
import { partsOf } from './suvParts.js';
import { SHARD_KINDS, MAX_SHARDS } from './windows.js';
import { impact } from './impact.js';
import { crashDamage, stepWreck } from './suvParts.js';
import { BODY, ROLL } from '../ai/thrown.js';
import { thrownHost } from './thrown.js';

/**
 * The people in a vehicle (PLAN3 W).
 *
 * Getting in (boardSequence): he walks to the door of his seat, reaches for the handle and pulls
 * the door open (the SUV's door on its hinge: sim/suvParts.js), turns and lowers himself into the
 * seat (operator/rig.js carEnter), reaches out and pulls the door shut (carDoorClose); then he is
 * in it (sim/cars.js boardCar: the drive seat's man drives).
 *
 * A crash (stepOccupants): the vehicle's speed along itself, watched over the last WINDOW s: a
 * drop of more than CRASH_DV in that time is a crash (a wall, a tree, another car), its Δv (the
 * whole pulse's, however many steps it takes) what the people in it feel and what the car takes
 * (sim/suvParts.js crashDamage: crushed, the radiator, the engine, the wheels, the airbags).
 * Belted, the belt holds them: hurt only by a hard one (whiplash, the belt across the chest; less
 * with the airbags). Unbelted, they hit the wheel, the dash, the seat in front; in a hard frontal
 * one (EJECT_DV) they go on at the speed the vehicle had, through the windscreen: it bursts (glass
 * flying with them: sim/windows.js shards), they fly as a thrown man's body does (ai/thrown.js,
 * sim/thrown.js: off what the car hit, landing, rolling on, hurt by each), and lie there hurt
 * (their figure a ragdoll meanwhile: m.limp, render/enemies.js), then up if they can.
 */
export const CRASH_DV = 4; // m/s lost in 0.4 s: a crash, not braking (the hardest stop: ~3.2)
export const EJECT_DV = 7; // m/s: unbelted, he goes on through the windscreen (~25 km/h)
const WINDOW = 0.4; // s: (a voxel car's crash pulse is softer than a real one's ~0.1 s: the wall gives, the bonnet crumples)

/** The door of seat s of car c: its part id (the SUV's), the point outside it to stand at (car frame), its side. */
export function doorOf(c, s) {
  const side = Math.sign(s.at[2]) || -1;
  const id = `door${s.at[0] > -0.2 ? 'F' : 'R'}${side < 0 ? 'L' : 'R'}`;
  return { id, side, stand: [s.at[0] - 0.15, 0, side * ((c.spec?.W ?? 1.9) / 2 + 0.55)] };
}

/** The phases of getting in (s, from its start): walk (as long as it takes), then these. */
export const BOARD = { reach: 0.5, open: 0.55, sit: 1.1, close: 0.8 };
/** Of the sit: the share he spends ducking at the door before he goes in (operator/rig.js carEnterPose ducks over it). */
export const SIT_DUCK = 0.3;

/** Start man m getting into car c, seat i ('drive' or an index): he walks to its door. */
export function boardSequence(c, m, i = 'drive') {
  const k = i === 'drive' ? c.seats.findIndex((s) => s.drive && !s.who) : i;
  const s = c.seats[k];
  if (!s || s.who) return null;
  s.coming = m; // (kept for him)
  m.boarding = { car: c, seat: k, phase: 'walk', t: 0 };
  m.guardCtl = true;
  return m.boarding;
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * The way from p round car c to its `side` (−1 left, +1 right): the world direction [dx, dz] to the
 * next corner he must pass (clear of it by CORNER m), or null when the door is in plain view (he is
 * on its side already).
 */
const CORNER = 0.6;
export function aroundCar(c, p, side) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const ox = p[0] - c.x, oz = p[2] - c.z;
  // (the car's frame: +x forward = (cos yaw, −sin yaw), +z = (sin yaw, cos yaw): sim/carPhysics.js carRot)
  const lx = ox * cy - oz * sy, lz = ox * sy + oz * cy;
  const hl = (c.spec?.L ?? 4.5) / 2, hw = (c.spec?.W ?? 1.9) / 2;
  if (Math.sign(lz) === side && Math.abs(lz) > hw + 0.3) return null; // (on the door's side)
  const sx = lx >= 0 ? 1 : -1;
  // beside the car on the far side: to the corner on his own side first; past its end: to the door side's
  const tz = Math.abs(lx) < hl + CORNER - 0.1 ? Math.sign(lz) || -side : side;
  const ax = sx * (hl + CORNER) - lx, az = tz * (hw + CORNER) - lz;
  return [ax * cy + az * sy, -ax * sy + az * cy];
}
function setDoor(c, id, open) {
  if (!c.spec?.suv && c.kind !== 'suv' && !c.parts && !c.label?.includes('SUV')) {
    (c.doorOpen ??= {})[id] = open; // (a car without hinged parts: drawn from this, if it can)
    return;
  }
  const st = partsOf(c)[id];
  if (st && st.attached) {
    st.open = open;
    st.w = 0;
  }
}

/** One step of a man getting in. Returns true while it goes on. */
function stepBoarding(sim, m, dt) {
  const B = m.boarding, c = B.car, s = c.seats[B.seat];
  if (!s || c.dead || m.dead) {
    if (s?.coming === m) s.coming = null;
    m.boarding = null;
    return false;
  }
  const D = doorOf(c, s);
  const at = carToWorld(c, D.stand);
  B.t += dt;
  const yawCar = c.yaw;
  if (B.phase === 'walk') {
    const dx = at[0] - m.p[0], dz = at[2] - m.p[2], d = Math.hypot(dx, dz);
    if (d < 0.08) {
      B.phase = 'reach';
      B.t = 0;
      B.from = m.p.slice();
    } else {
      // round the car, not through it: by its corners to the door's side
      const [wx, wz] = aroundCar(c, m.p, D.side) ?? [dx, dz];
      const wd = Math.hypot(wx, wz) || 1;
      const step = Math.min(d, 1.35 * dt);
      m.p[0] += (wx / wd) * step;
      m.p[2] += (wz / wd) * step;
      m.yaw = Math.atan2(wx, wz);
      m.anim = 'walk';
    }
    return true;
  }
  // facing the car (into it, across the seat), then turned to face along it as he sits
  const into = (() => {
    const q = carToWorld(c, [D.stand[0], 0, 0]);
    return Math.atan2(q[0] - at[0], q[2] - at[2]);
  })();
  const along = Math.atan2(Math.cos(yawCar), -Math.sin(yawCar)); // (the car's forward, as a man's yaw: atan2(dx, dz))
  const T1 = BOARD.reach, T2 = T1 + BOARD.open, T3 = T2 + BOARD.sit;
  if (B.phase === 'reach' || B.phase === 'open' || B.phase === 'sit') {
    const t = B.t;
    m.anim = 'carEnter';
    m.animPhase = Math.min(1, t / T3); // (the clip's place: operator/rig.js carEnter)
    if (t < T2) {
      m.p = at.slice();
      m.yaw = into;
      // the door: from the handle's pull (after the reach) to open
      setDoor(c, D.id, 1.15 * smooth((t - T1) / BOARD.open));
      B.phase = t < T1 ? 'reach' : 'open';
    } else if (t < T3) {
      B.phase = 'sit';
      // he ducks and bends his knees at the door first (the clip), then goes in under its frame and
      // down onto the seat
      const u = smooth(((t - T2) / BOARD.sit - SIT_DUCK) / (1 - SIT_DUCK));
      const seat = carToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]);
      m.p = [at[0] + (seat[0] - at[0]) * u, at[1] + (seat[1] - at[1]) * u, at[2] + (seat[2] - at[2]) * u];
      const dy = Math.atan2(Math.sin(along - into), Math.cos(along - into));
      m.yaw = into + dy * u;
    } else {
      // in his seat: the door pulled shut
      s.coming = null;
      if (boardCar(c, m, B.seat) < 0) {
        m.boarding = null;
        return false;
      }
      m.inCar = c;
      B.phase = 'close';
      B.t = 0;
    }
    return true;
  }
  if (B.phase === 'close') {
    m.anim = 'carDoorClose';
    m.animPhase = Math.min(1, B.t / BOARD.close);
    setDoor(c, D.id, 1.15 * (1 - smooth((B.t - 0.25) / (BOARD.close - 0.3))));
    if (B.t >= BOARD.close) {
      setDoor(c, D.id, 0);
      if (c.kind !== 'suv' && c.parts?.[D.id]) c.parts[D.id].latched = true;
      m.anim = s.drive ? 'carDrive' : 'carSit';
      m.animPhase = null;
      m.boarding = null;
      (sim.world.events ??= []).push({ type: 'boarded', pos: m.p.slice(), time: sim.world.time, name: m.name ?? 'a man' });
      return false;
    }
    return true;
  }
  return false;
}

/** Every step: people getting in; the vehicles' crashes on the people in them and on what makes them go; those thrown out. */
export function stepOccupants(sim, dt) {
  const w = sim.world;
  for (const m of w.enemies ?? []) if (m.boarding) stepBoarding(sim, m, dt);
  for (const c of w.cars ?? []) {
    crashWatch(sim, c, dt);
    if (c.wreck) stepWreck(sim, c, dt);
  }
  for (const m of w.enemies ?? []) if (m.ejected) stepEjected(sim, m, dt);
}

/**
 * The vehicle's speed along itself over the last moment: a sudden drop is a crash. Its Δv is the
 * whole pulse's: from the speed just before it (the fastest in the last PRE s) to where the drop
 * ends (the slowest, or bounced back: a wall gives a little back), not the first frame of it. (In
 * the browser a step is a frame, 1/60 s: a wall's pulse is two or three of them, and the first
 * alone is already past CRASH_DV; taken there, a 10 m/s ram counted as 4 and threw no one out.)
 */
const PRE = 0.15;
export function crashWatch(sim, c, dt) {
  if (dt <= 0) return null;
  const w = sim.world, now = w.time ?? 0;
  const p = [c.x, c.z];
  const fwd = [Math.cos(c.yaw), -Math.sin(c.yaw)];
  const H = (c.uHist ??= []);
  let u = null;
  if (c.lastP) {
    u = ((p[0] - c.lastP[0]) * fwd[0] + (p[1] - c.lastP[1]) * fwd[1]) / dt;
    H.push({ t: now, u });
    while (H.length && now - H[0].t > WINDOW) H.shift();
  }
  c.lastP = p;
  if (u == null) return null;
  // a pulse under way: on while the speed still falls (along the way it was going), then the crash
  const P = c.crashPulse;
  if (P) {
    const s = u * P.dir;
    if (s < P.sMin - 0.05 && now - P.t0 < WINDOW) {
      P.sMin = s;
      return null;
    }
    c.crashPulse = null;
    const hit = c.lastHit && (c.t ?? 0) - c.lastHit.t < 1 ? c.lastHit : null;
    const C = { dv: P.u0 * P.dir - P.sMin, u0: P.u0, dir: P.dir, hit };
    (w.events ??= []).push({ type: 'crash', pos: [c.x, c.y, c.z], time: now, dv: C.dv, name: c.label ?? 'a car' });
    C.wreck = crashDamage(c, C);
    crashOccupants(sim, c, C);
    return C;
  }
  if (H.length < 2 || now < (c.crashT ?? -9) + 1) return null;
  let peak = 0;
  for (const q of H) if (Math.abs(q.u) > Math.abs(peak)) peak = q.u;
  const dir = Math.sign(peak) || 1;
  if (Math.abs(peak) - u * dir < CRASH_DV) return null;
  // the start of one: the speed it had just before (the sample before this one at least)
  let u0 = H[H.length - 2].u * dir;
  for (let k = 0; k < H.length - 1; k++) if (now - H[k].t <= PRE + 1e-9) u0 = Math.max(u0, H[k].u * dir);
  c.crashT = now;
  c.crashPulse = { t0: now, u0: u0 * dir, dir, sMin: u * dir };
  return null;
}

/**
 * The people in c in a crash of Δv (m/s; u0 its speed before, dir: forwards or backwards):
 * jolted; belted, held (hurt only by a hard one, less with the airbags); unbelted, into the wheel,
 * the dash, the seat in front, and in a hard frontal one thrown out through the windscreen.
 */
export function crashOccupants(sim, c, { dv, u0, dir }) {
  const w = sim.world;
  const hurt = (m, amount) => (sim.ai?.damage ? sim.ai.damage(m, amount) : ((m.health = (m.health ?? 100) - amount), m.health <= 0 && (m.dead = true)));
  const out = [];
  const bags = !!c.wreck?.airbags && dir > 0;
  for (const s of c.seats ?? []) {
    const m = s.who;
    if (!m || m.dead) continue;
    const belted = m.belted ?? c.params?.belts !== 'off';
    m.jolt = { t: w.time ?? 0, g: dv / 0.1 / 9.81 };
    if (belted) {
      if (dv > 6) hurt(m, (dv - 6) * 3 * (bags ? 0.6 : 1));
      m.anim = s.drive ? 'carDrive' : 'carSit';
      continue;
    }
    // (a tank's crew: inside a hull, no windscreen to go through)
    if (dir > 0 && dv >= EJECT_DV && !c.spec?.tracked) {
      eject(sim, c, s, m, Math.abs(u0), dv);
      hurt(m, 10 + dv * 2.5); // (through the glass)
      out.push(m);
    } else hurt(m, dv * 4 * (bags ? 0.7 : 1)); // (into the wheel, the dash, the seat in front)
  }
  return out;
}

/**
 * Out through the windscreen: on at most of the speed the car had, a little up over the bonnet; a
 * body thrown (ai/thrown.js, stepped by sim/thrown.js: off the wall the car hit, landing, rolling
 * and sliding on, lying still, then up or not), drawn limp (m.limp: render/enemies.js's ragdoll).
 */
function eject(sim, c, s, m, u0, dv) {
  const w = sim.world, now = w.time ?? 0;
  leaveCar(c, m);
  m.inCar = null;
  const fwd = [Math.cos(c.yaw), -Math.sin(c.yaw)];
  const v0 = u0 * 0.85;
  // the glass where he goes through it; his body (a ball round his hips) from just out of it, over
  // the bonnet, clear of the car's own voxels (and anything else there: up till it is free)
  const ws = carToWorld(c, [(c.spec?.L ?? 4.5) * 0.18, (s.at[1] ?? 0.9) + 0.35, s.at[2] * 0.6]);
  const out = carToWorld(c, [(c.spec?.L ?? 4.5) * 0.3, (s.at[1] ?? 0.9) + 0.45, s.at[2] * 0.6]);
  const host = w.mat ? thrownHost(sim) : null;
  for (let k = 0; host && k < 12 && clash(host, out); k++) out[1] += 0.1;
  const v = [fwd[0] * v0, 1.5 + v0 * 0.12, fwd[1] * v0];
  m.p = [out[0], out[1] - BODY.hipsUp, out[2]];
  m.thrown = { kind: 'ejected', phase: 'air', start: now, at: now, dir: fwd.slice(), c: out.slice(), v: v.slice(), power: 1, from: c.y ?? 0, downUntil: now + 4, rolled: 0, walls: 0, landings: 0 };
  m.limp = { v: v.slice() };
  m.ejected = { car: c.id ?? c.label, t: 0, landed: false, seen: 0 };
  m.moving = false;
  m.speed = 0;
  burstWindscreen(sim, c, ws, v);
  (w.events ??= []).push({ type: 'ejected', pos: ws.slice(), time: now, name: m.name ?? 'a man', dv });
}

const clash = (host, c, r = BODY.r) => host.solid(c[0], c[1], c[2]) || host.solid(c[0] + r, c[1], c[2]) || host.solid(c[0] - r, c[1], c[2]) || host.solid(c[0], c[1], c[2] + r) || host.solid(c[0], c[1], c[2] - r) || host.solid(c[0], c[1] - r, c[2]);

/** The windscreen burst: its glass flying on with what went through it (laminated: in sheets and crumbs). */
function burstWindscreen(sim, c, at, v) {
  const w = sim.world;
  c.windscreen = 'burst';
  const K = SHARD_KINDS.tempered;
  const S = (w.shards ??= []);
  const n = 160;
  for (let j = 0; j < n; j++) {
    if (S.length >= MAX_SHARDS) S.shift();
    const r = () => Math.random() - 0.5;
    const k = 0.4 + Math.random() * 0.7;
    S.push({
      p: [at[0] + r() * 0.5, at[1] + r() * 0.35, at[2] + r() * 1.1],
      v: [v[0] * k + r() * 2, v[1] * k + Math.random() * 1.5, v[2] * k + r() * 2],
      rot: [Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3],
      spin: [r() * 30, r() * 30, r() * 30],
      size: K.size[0] + (K.size[1] - K.size[0]) * Math.random(), kind: K.kind, bounce: K.bounce, colour: null, shape: Math.floor(Math.random() * 4), rest: false, age: 0,
      mass: 2500 * 0.01 ** 3,
    });
  }
  w.windowsVersion = (w.windowsVersion ?? 0) + 1;
  impact(sim, { pos: at.slice(), mass: 4, velocity: v.slice(), materials: ['glass', 'glass'], kind: 'shatter', name: 'a windscreen bursting', radius: 0.05, size: 1.2, effects: { crush: false, damage: false, knock: false, shockwave: false } });
}

/**
 * A man thrown out, while his body flies and tumbles (sim/thrown.js steps it): the first landing
 * at that speed hurts by how fast he still goes along the ground (the tumble: skin, limbs, head),
 * beyond what the drop does (sim/thrown.js's impact); once he is up (or lies dead), done.
 */
function stepEjected(sim, m, dt) {
  const E = m.ejected, T = m.thrown;
  E.t += dt;
  if (!T) {
    m.ejected = null;
    return;
  }
  if (T.landings > E.seen) {
    if (!E.seen) {
      E.landed = true;
      E.landSpeed = Math.hypot(T.v[0], T.v[2]) / ROLL.keep;
      const harm = Math.max(0, E.landSpeed - 4) * 3;
      if (harm > 0 && sim.ai?.damage) sim.ai.damage(m, harm);
      else if (harm > 0) {
        m.health = (m.health ?? 100) - harm;
        if (m.health <= 0) m.dead = true;
      }
    }
    E.seen = T.landings;
  }
}

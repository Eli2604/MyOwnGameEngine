import { gravityAt, gravityWeight, footing, FLOAT_G } from './gravity.js';
import { STILL } from './timeZones.js';
import { impact, groundMaterial } from './impact.js';
import { BODY } from '../ai/thrown.js';
import { fling } from './flung.js';
import { simRandom } from './rng.js';

/**
 * The men, the dogs and the animals in a gravity zone (sim/gravity.js; the gravity spell,
 * ai/zoneMagic.js). Each step, for each of them (only while there is a zone, or someone is still
 * afloat from one), the pull at his hips decides his footing (gravity.js footing):
 *
 *  - float: weightless (under FLOAT_G), or pulled up or sideways harder than down. He is off his feet (m.zoneFloat:
 *    { v, hold, t }): he keeps the drift he had (his stride's speed, a little lift off the ground),
 *    the pull there acts on him, the air holds him back a little; he bumps off what he meets. Near
 *    anything solid (a wall, the floor, a crate: within HOLD_R; after his first second adrift) he grabs it (m.zoneFloat.hold) and
 *    pulls himself along it towards the way out of the zone (his drift damped, a push out). His
 *    own AI does not run (ai/enemies.js, ai/squad.js ownMove, sim/dogs.js, sim/animals.js skip
 *    him); his clip: treading the air (treadWater: the hands sculling, the legs loose), pulling
 *    along a hold (swim); his body turning slowly as he drifts (m.zoneFloat.rot, spin: a tumble
 *    head over heels and a roll, more after a knock; stopped on a hold), drawn by render/enemies.js.
 *    Out of it (the pull down again): he falls as the pull is, and lands (the speed down: a
 *    landing's thud; hard, it hurts: LAND_HURT), on his feet again, his AI on.
 *  - light (under 6 m/s²): m.gravK (the pull over Earth's): his jumps and drops scale by 1/k
 *    (ai/parkour.js ability: a jump climb, a drop he dares), a step down eased as slowly as he
 *    falls there (ai/enemies.js move), a long bounding stride (m.gravGait a little under 1).
 *  - heavy (over 13): slowed (m.gravGait √(1/k)); pinned (over 25): flat on the ground, he cannot
 *    move (m.pinned, gait 0, crawling).
 *
 * His AI knows a zone (ai/enemies.js blocked, ai/squad.js): a way into a zone he would float or be
 * pinned in is not taken (zoneHazard), unless he is in it already. The time zones' rate (m.timeRate,
 * sim/timeZones.js) is his own step's here too: afloat in a slow zone he drifts slowly.
 *
 *   stepZoneBodies(sim, dt)
 *   zoneHazard(w, p)       would a man at p (his feet) float or be pinned there?
 */
export const HOLD_R = 0.7;
export const LAND_HURT = 7; // m/s down: a landing harder than this hurts (8 hp a m/s over it)
/** m/s along the ground: landing faster than this he goes down and rolls on (sim/thrown.js), not on his feet. */
export const LAND_ROLL = 1.5;
const PUSH_OUT = 0.9; // m/s: a man on a hold pulling himself out
const LIFT0 = 0.35; // m/s up: what a man walking takes off with as his feet leave the ground
const DRAG = 0.08; // 1/s: the air on him

const G = [0, 0, 0];
const Q = [0, 0, 0];
const LISTS = ['enemies', 'dogs', 'animals'];
const busy = (m) => m.dead || m.rope || m.mount || m.inCar || m.aboard != null || m.heliCrew != null || m.tkHeld || m.thrown || m.ejected || m.onRock || m.climber || m.body?.bones;

/** The height of a body's middle over its feet (a man 1 m, a dog or an animal its own). */
const midOf = (m) => (m.species || m.kind ? 0.4 : 1);

/** Would a man standing at p (his feet) float or be pinned there? (his AI keeps out of it) */
export function zoneHazard(w, p) {
  if (!w.gravityZones?.length) return false;
  Q[0] = p[0];
  Q[1] = p[1] + 1;
  Q[2] = p[2];
  const k = footing(gravityAt(w, Q, G)).kind;
  return k === 'float' || k === 'pinned';
}

function solidFn(sim) {
  const w = sim.world;
  return sim.ai?.solidAt ? (x, y, z) => sim.ai.solidAt(x, y, z) : (x, y, z) => {
    const i = w.voxelAt?.(x, y, z) ?? -1;
    return i >= 0 && w.mat[i] > 0;
  };
}

/** The floor under (x, z) from y down (the top of the first solid), or 0. */
function floorUnder(sim, solid, x, y, z) {
  if (sim.ai?.floorAt) {
    const f = sim.ai.floorAt(x, z, y);
    if (f != null) return f;
  }
  const h = sim.world.h ?? 0.2;
  for (let q = y; q > -h; q -= h * 0.5) if (solid(x, q - h * 0.25, z)) return Math.floor((q - h * 0.25) / h) * h + h;
  return 0;
}

/** The zone holding him most (for the way out of it). */
function mainZone(w, p) {
  let best = null, bw = 0;
  for (const Z of w.gravityZones ?? []) {
    const f = gravityWeight(Z, p) * (Z.fade ?? 1);
    if (f > bw) (bw = f), (best = Z);
  }
  return best;
}

export function stepZoneBodies(sim, dt) {
  const w = sim.world;
  const on = !!w.gravityZones?.length;
  let floating = 0;
  const solid = solidFn(sim);
  for (const key of LISTS)
    for (const m of w[key] ?? []) {
      if (!m?.p) continue;
      if (m.zoneFloat) {
        if (m.dead) {
          m.zoneFloat = null;
          continue;
        }
        if (stepFloat(sim, m, dt, solid)) floating++;
        continue;
      }
      // (thrown into a weightless zone: he flies on as one afloat, not as a throw that never comes down; a ragdoll the zone floats itself: sim/timeZones.js zonePhysics)
      if (on && m.thrown?.phase === 'air' && m.thrown.c && m.thrown.v && m.thrown.tier !== 'joints') {
        const F = footing(gravityAt(w, m.thrown.c, G));
        if (F.kind === 'float') {
          m.p = [m.thrown.c[0], m.thrown.c[1] - 1, m.thrown.c[2]];
          m.zoneFloat = { v: m.thrown.v.slice(), hold: false, t: 0, from: m.p[1], rot: [0, 0], spin: tumble(Math.hypot(...m.thrown.v) * 2) };
          m.thrown = null;
          m.limp = null;
          m.anim = 'treadWater';
          floating++;
          continue;
        }
      }
      if (!on || busy(m)) {
        if (m.gravGait !== undefined) clearFooting(m);
        continue;
      }
      Q[0] = m.p[0];
      Q[1] = m.p[1] + midOf(m);
      Q[2] = m.p[2];
      const F = footing(gravityAt(w, Q, G));
      if (F.kind === 'normal') {
        if (m.gravGait !== undefined) clearFooting(m);
        continue;
      }
      m.gravK = F.k;
      if (F.kind === 'float') {
        // off his feet: his stride's drift, a little lift
        const yaw = m.yaw ?? 0;
        const sp = m.moving ? Math.min(2, m.speed || 1.2) : 0.15;
        m.zoneFloat = { v: [Math.sin(yaw) * sp + G[0] * 0.05, LIFT0 + G[1] * 0.05, Math.cos(yaw) * sp + G[2] * 0.05], hold: false, t: 0, from: m.p[1], rot: [0, 0], spin: tumble(sp) };
        m.gravGait = 0;
        m.moving = false;
        m.path = null;
        m.route = null;
        m.anim = 'treadWater';
        (w.events ??= []).push({ type: 'zoneFloat', pos: m.p.slice(), time: w.time ?? 0, name: `${m.name ?? m.species ?? 'someone'} off his feet` });
        floating++;
      } else if (F.kind === 'light') m.gravGait = 0.9;
      else if (F.kind === 'heavy') m.gravGait = Math.sqrt(1 / F.k);
      else if (F.kind === 'pinned') {
        m.gravGait = 0;
        if (!m.pinned) (w.events ??= []).push({ type: 'zonePinned', pos: m.p.slice(), time: w.time ?? 0 });
        m.pinned = true;
        m.moving = false;
        if (!m.species) m.anim = 'crawl';
      }
      if (F.kind !== 'pinned' && m.pinned) m.pinned = false;
    }
  w.zoneFloaters = floating;
}

/** The slow tumble he goes into as his feet leave the ground (rad/s: head over heels, a roll), the faster the faster he went. */
function tumble(sp) {
  const s = () => (simRandom() < 0.5 ? -1 : 1);
  const k = Math.min(2, 0.6 + sp * 0.5);
  return [(0.2 + 0.15 * simRandom()) * k * s(), (0.08 + 0.1 * simRandom()) * k * s()];
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * His body's turn afloat (m.zoneFloat.rot: [pitch, roll], rad, drawn by render/enemies.js about his
 * hips): adrift he tumbles slowly on the spin he left the ground with (a knock off something adds
 * to it); on a hold he stops it and comes round to face along it, as one pulling himself along.
 */
function stepTumble(Z, dt) {
  Z.rot ??= [0, 0];
  Z.spin ??= [0, 0];
  if (Z.hold) {
    const k = Math.exp(-2.5 * dt);
    for (let a = 0; a < 2; a++) {
      Z.spin[a] *= k;
      Z.rot[a] = wrap(Z.rot[a] - wrap(Z.rot[a]) * (1 - Math.exp(-1.5 * dt)));
    }
    return;
  }
  for (let a = 0; a < 2; a++) Z.rot[a] = wrap(Z.rot[a] + Z.spin[a] * dt);
}

function clearFooting(m) {
  m.gravGait = undefined;
  m.gravK = undefined;
  m.pinned = false;
}

/** A step afloat (true: still afloat). */
function stepFloat(sim, m, dt0, solid) {
  const w = sim.world;
  const Z = m.zoneFloat;
  const rate = m.timeRate ?? 1;
  if (rate < STILL) return true; // (held in stasis)
  const dt = dt0 * rate;
  Z.t += dt;
  const mid = midOf(m);
  Q[0] = m.p[0];
  Q[1] = m.p[1] + mid;
  Q[2] = m.p[2];
  gravityAt(w, Q, G);
  const F = footing(G);
  const v = Z.v;
  for (let a = 0; a < 3; a++) v[a] += G[a] * dt - v[a] * DRAG * dt;
  // a hold within reach (weightless: he grabs it and pulls himself along it, out)
  const weightless = Math.hypot(G[0], G[1], G[2]) < FLOAT_G * 1.5;
  Z.hold = false;
  if (weightless && F.kind === 'float' && Z.t > 1.2) {
    for (const [dx, dy, dz] of [[HOLD_R, 0, 0], [-HOLD_R, 0, 0], [0, 0, HOLD_R], [0, 0, -HOLD_R], [0, -mid - 0.1, 0], [0, 1, 0]])
      if (solid(Q[0] + dx, Q[1] + dy, Q[2] + dz)) {
        Z.hold = true;
        break;
      }
    if (Z.hold) {
      const k = Math.exp(-3 * dt);
      for (let a = 0; a < 3; a++) v[a] *= k;
      const zone = mainZone(w, Q);
      if (zone) {
        const ox = m.p[0] - zone.c[0], oz = m.p[2] - zone.c[2];
        const L = Math.hypot(ox, oz) || 1;
        v[0] += (ox / L) * PUSH_OUT * 2 * dt;
        v[2] += (oz / L) * PUSH_OUT * 2 * dt;
        const s = Math.hypot(v[0], v[2]);
        if (s > PUSH_OUT) (v[0] *= PUSH_OUT / s), (v[2] *= PUSH_OUT / s);
        m.yaw = Math.atan2(ox, oz);
      }
    }
  }
  // the move, a bump off what is in the way (each axis on its own)
  const p = m.p;
  for (let a = 0; a < 3; a++) {
    const n = p[a] + v[a] * dt;
    const q = [p[0], p[1], p[2]];
    q[a] = n;
    if (solid(q[0], q[1] + mid, q[2]) || solid(q[0], q[1] + 0.05, q[2]) || (mid > 0.5 && solid(q[0], q[1] + 1.7, q[2]))) {
      // (a knock off it sets him turning the more)
      if (Z.spin && Math.abs(v[a]) > 0.2) Z.spin[a === 1 ? 0 : 1] += (simRandom() - 0.5) * Math.min(1, Math.abs(v[a]));
      v[a] *= -0.25;
      continue;
    }
    p[a] = n;
  }
  const floor = floorUnder(sim, solid, p[0], p[1] + 0.3, p[2]);
  if (p[1] < floor) {
    p[1] = floor;
    if (v[1] < 0) v[1] *= F.kind === 'float' ? -0.2 : 0;
  }
  if (w.size && (p[1] > w.size[1] + 40 || p[0] < -50 || p[2] < -50 || p[0] > w.size[0] + 50 || p[2] > w.size[2] + 50)) {
    // gone off out of the place, drifting
    m.zoneFloat = null;
    m.gone = true;
    m.dead = true;
    return false;
  }
  stepTumble(Z, dt);
  m.anim = Z.hold ? 'swim' : 'treadWater';
  m.moving = false;
  // the pull down again and his feet on the floor: he lands
  // (within a voxel's bump of it: the move above stops him 5 cm over the floor, solid(q[1] + 0.05), so at
  // 4 cm a man pushed along the ground glided on over it, never landing, out of the place: the spell hall)
  if (F.kind !== 'float' && p[1] - floor < 0.08 && Z.t > 0.2) {
    const vd = Math.max(0, -v[1]);
    m.zoneFloat = null;
    m.gravGait = undefined;
    m.anim = 'idle';
    if (vd > 1.5) impact(sim, { pos: p.slice(), normal: [0, 1, 0], mass: m.mass ?? 80, velocity: [0, -vd, 0], materials: ['flesh', groundMaterial(w, p)], radius: 0.25, contactTime: 0.15, target: 'ground', kind: 'fall', name: 'a fall out of a gravity zone', effects: { damage: false, crush: false } });
    if (vd > LAND_HURT) {
      const hp = (vd - LAND_HURT) * 8;
      if (sim.ai?.damage && !m.species) sim.ai.damage(m, hp);
      else {
        m.health = (m.health ?? 100) - hp;
        if (m.health <= 0) m.dead = true;
      }
    }
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, (w.time ?? 0) + 0.6);
    // (coming down with a speed along the ground, a man thrown out of a push: not stopped dead on his feet,
    // he goes down and rolls and slides on as a thrown man does, the ground's grip taking it off: ai/thrown.js)
    const hs = Math.hypot(v[0], v[2]);
    if (hs > LAND_ROLL && !m.species && !m.kind && !m.dead) {
      const now = w.time ?? 0;
      m.knock = { v: [v[0], 0, v[2]], until: now + 2, down: true };
      fling(sim, m, { v: [v[0], 0, v[2]], phase: 'ground', at: [p[0], floor + BODY.lie, p[2]], from: floor, cause: 'fall', kind: 'blast', stun: 1.2 + Math.min(2, hs * 0.2) });
      m.anim = 'idle';
    }
    return false;
  }
  return true;
}

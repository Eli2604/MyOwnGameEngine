import { blow, outcome } from '../sim/injury.js';
import { railY } from './frigateLayout.js';

/**
 * What round shot does to a ship (src/ship/battle.js; the shot: src/ship/guns.js, its strike on a
 * hull: src/ship/frigateWorld.js strikeUnderWay or the voxels at her berth). Kept cheap: a few
 * numbers a ship and her crew's injuries, no extra simulation.
 *
 *  - the hull: each strike takes from her soundness (`hull`, 1 → 0: what the shot's energy broke
 *    of her, ~25 full-charge strikes to batter her to nothing); a strike under the waterline (or
 *    within 0.4 m of it, the sea washing in as she rolls) a hole of the ball's size (~0.014 m²):
 *    the sea comes in through each at Cd·A·√(2gh), h its depth under the sea now (heeled, the low
 *    side's deeper); the chain pumps take out what the men at them can (~0.03 m³/s); the water's
 *    weight a load low in her hold towards the holes (ship.loads): she settles and lists;
 *  - the rig: shot through it tears the sail nearest its way (`s.torn`: it draws that much less,
 *    src/ship/frigateSim.js), parts lines; three strikes on a mast and it goes over the side with
 *    its yards and sails (`s.lost`: they cannot be set);
 *  - her men: the splinters a strike drives off her side, in a fan inboard (within ~3 m of it, on
 *    its deck), and the ball itself through those in its way: each a blow (sim/injury.js `blow`, a
 *    chest struck by splinters at 4–14 m/s, by the ball at 25), his state from it (`outcome`): a
 *    minor hurt knocks him down for a while (crew.js m.hurt), a serious one keeps him down (out of
 *    the fight: m.hurt.lasting), dead (m.dead).
 *
 *   damageOf(F) → { hits, hull, rig, water, leaks, down, dead, masts, lines, sunk }
 *   hullStruck(sim, F, q, dirShip, E)  a strike at q (her frame), the shot's way dirShip, E J taken
 *   rigStruck(sim, F, a, b)            a shot's way a → b (her frame) through her rig
 *   stepDamage(sim, F, dt)             the sea coming in, the pumps, the water's weight
 */
export const DAMAGE = {
  sinkE: 25 * 2.0e5, // J of strikes that batter her hull to nothing
  hole: 0.014, // m²: an 18-pounder's hole
  wash: 0.6, // m over the waterline: still washed by the sea as she rolls
  Cd: 0.6,
  pump: 0.03, // m³/s: her chain pumps, manned
  founder: 520, // m³ of water aboard: she goes down
  splinter: 3.5, // m: the splinters' reach inboard
  mastHits: 3,
};
const G = 9.81;
const MASTS = { fore: 15.5, main: 1, mizzen: -14 };

export function damageOf(F) {
  return (F.damage ??= { hits: 0, hull: 1, rig: 1, water: 0, leaks: [], down: 0, dead: 0, masts: { fore: 0, main: 0, mizzen: 0 }, lines: 0, rigHits: 0, sunk: false });
}

/** A random of the ship's (repeatable in tests: seeded per ship). */
function rnd(F) {
  let s = (F._rs ??= 1234567 + (F.ship?.L ? 0 : 0) + Math.floor((F.pr?.params?.seed ?? 1) * 7919)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._rs = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A strike on her hull at q (her frame), the shot going dirShip (her frame, unit), E J broken out of her. */
export function hullStruck(sim, F, q, dirShip, E) {
  const D = damageOf(F);
  D.hits++;
  D.hull = Math.max(0, D.hull - E / DAMAGE.sinkE);
  if (q[1] < DAMAGE.wash) D.leaks.push({ q: q.slice(), A: DAMAGE.hole });
  splinters(sim, F, q, dirShip);
  return D;
}

/** The splinters off her side at q and the ball's way inboard (dirShip): the men they strike. */
function splinters(sim, F, q, d) {
  const C = F.crew;
  if (!C) return;
  const D = damageOf(F);
  const t = sim?.world?.time ?? 0;
  for (const m of C.men) {
    if (m.dead || m.aloft) continue;
    const p = m.p;
    // (on the deck the strike is on: its height within a deck's)
    if (Math.abs(p[1] + 1.0 - q[1]) > 1.8) continue;
    const r = [p[0] - q[0], p[1] + 1.0 - q[1], p[2] - q[2]];
    const along = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
    const off = Math.hypot(r[0] - d[0] * along, r[1] - d[1] * along, r[2] - d[2] * along);
    let v = 0;
    // the ball itself through him; the splinters in a fan inboard of the strike
    if (along > -0.3 && along < 14 && off < 0.45) v = 25;
    else {
      const dd = Math.hypot(r[0], r[1], r[2]);
      if (dd > DAMAGE.splinter || along < -0.5) continue;
      if (rnd(F) > 0.8 * (1 - dd / DAMAGE.splinter)) continue;
      v = 4 + 10 * rnd(F) * (1 - dd / DAMAGE.splinter);
    }
    blow(m, v > 20 ? 'chest' : rnd(F) < 0.3 ? 'head' : 'chest', { v, surface: 'wood', t });
    const o = outcome(m);
    if (o.state === 'unhurt') continue;
    const was = !!m.hurt?.lasting || m.dead;
    m.hurt = { t: 0, by: 'splinters', lasting: o.state !== 'minor' };
    if (o.state === 'dead') m.dead = true;
    if (!was && m.hurt.lasting) {
      D.down++;
      if (m.dead) D.dead++;
    }
  }
}

/** A shot's way a → b (her frame) through her rig: the sail nearest it torn, lines parted, a mast struck. */
export function rigStruck(sim, F, a, b) {
  const D = damageOf(F);
  const s = F.ship;
  // where it crosses her midships plane (z = 0), or its point nearest it
  const dz = b[2] - a[2];
  const t = Math.abs(dz) > 1e-6 ? Math.max(0, Math.min(1, -a[2] / dz)) : 0.5;
  const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + dz * t;
  if (y < railY(x) + 0.5 || y > 42 || x < -24 || x > 26 || Math.abs(z) > 9) return null;
  D.rigHits++;
  D.lines += 1 + Math.floor(rnd(F) * 3);
  // a mast in its way
  let hit = null;
  for (const [id, mx] of Object.entries(MASTS)) if (Math.abs(x - mx) < 0.5 && Math.abs(z) < 0.5) hit = id;
  if (hit && !s.mastLost?.[hit]) {
    D.masts[hit]++;
    if (D.masts[hit] >= DAMAGE.mastHits) {
      // over the side: her yards and sails on it
      (s.mastLost ??= {})[hit] = true;
      for (const q of Object.values(s.sails)) if (q.def.mast === hit) (q.lost = true), (q.torn = 1);
      sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${hit} mast goes over the side` });
    }
  }
  // the sail nearest its way: on the mast it passes, at the height it passes
  let best = null, bd = 6;
  for (const q of Object.values(s.sails)) {
    if (q.lost || !(q.set > 0.05)) continue;
    const mx = MASTS[q.def.mast] ?? 0;
    const yy = q.yard ? s.yards[q.yard].y - 2.5 : 12;
    const d = Math.hypot((x - mx) * 0.6, y - yy);
    if (d < bd) (bd = d), (best = q);
  }
  if (best) best.torn = Math.min(0.9, (best.torn ?? 0) + 0.1 + 0.15 * rnd(F));
  rigHealth(F);
  return { x, y, z, sail: best?.id ?? null, mast: hit };
}

function rigHealth(F) {
  const D = damageOf(F);
  const all = Object.values(F.ship.sails);
  const lost = all.reduce((a, q) => a + (q.lost ? 1 : q.torn ?? 0), 0);
  D.rig = Math.max(0, 1 - lost / all.length - 0.004 * D.lines);
  return D.rig;
}

/** The sea through her holes, the pumps, the water's weight on her (a load low in her hold, towards them). */
export function stepDamage(sim, F, dt) {
  const D = F.damage;
  if (!D || !D.leaks.length || D.sunk) return;
  const s = F.ship;
  const level = F.level ?? s.level;
  let inflow = 0, cx = 0, cz = 0;
  for (const L of D.leaks) {
    const p = s.toWorld(L.q);
    const h = level - p[1];
    if (h > -0.05) inflow += DAMAGE.Cd * L.A * Math.sqrt(2 * G * Math.max(0.05, h));
    cx += L.q[0];
    cz += L.q[2];
  }
  // (the pumps: manned while she has men standing)
  const able = F.crew ? F.crew.men.filter((m) => !m.dead && !m.hurt?.lasting).length : 0;
  const pump = able > 8 ? DAMAGE.pump : 0;
  D.water = Math.max(0, D.water + (inflow - (D.water > 0 ? pump : 0)) * dt);
  D.inflow = inflow;
  const n = D.leaks.length;
  const W = D.water * 1025 * G;
  s.loads = W > 0 ? [{ at: [cx / n * 0.5, -3.6, (cz / n) * 0.35], F: [0, -W, 0] }] : [];
  if (D.water > DAMAGE.founder && !D.sunk) {
    D.sunk = true;
    sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: 'the frigate founders' });
  }
}

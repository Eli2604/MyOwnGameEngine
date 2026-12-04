import { raySolid } from './wounds.js';
import { blowOutFlame, relight, flameHold } from './flameWind.js';
import { MATERIALS } from './materials.js';
import { simRandom } from './rng.js';

/**
 * Projectiles and small flames: a candle (or a wall torch) is drawn and burns as a heater, with
 * no voxels at a scene's coarse grid, so a round or an arrow would pass through it. Here they
 * meet it:
 *  - an arrow or a round that hits a candle knocks it off its holder: it falls to what is under
 *    it and lies there (`ht.fallen`, drawn on its side: render/torches.js); its flame mostly goes
 *    out as it falls, and one that stays lit sets what it lands on alight if that burns; an arrow
 *    stops there;
 *  - a fire arrow that passes close by a candle that is out lights it.
 * `candleOnSegment` finds the first one a segment meets.
 */
const HIT_R = 0.05; // m: a candle's or a torch head's reach (the flame, the wax)
const LIGHT_R = 0.12; // m: a burning rag that close lights a wick

/** The first candle (or torch) the segment a→b passes within r of, and how far along: { ht, t } or null. */
export function candleOnSegment(w, a, b, r = HIT_R) {
  let best = null;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  if (L2 < 1e-12) return null;
  for (const ht of w.heaters) {
    if (!flameHold(ht) || ht.fallen) continue;
    // (a candle stands under its flame: the heater's point is at the wick, the wax below it)
    const c = [ht.pos[0], ht.pos[1] - (ht.kind === 'candle' ? 0.06 : 0.1), ht.pos[2]];
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1] + (c[2] - a[2]) * d[2]) / L2));
    const q = [a[0] + d[0] * t - c[0], a[1] + d[1] * t - c[1], a[2] + d[2] * t - c[2]];
    const reach = r + (ht.kind === 'candle' ? 0.03 : 0.08);
    if (q[0] * q[0] + q[1] * q[1] * 0.25 + q[2] * q[2] < reach * reach && (!best || t < best.t)) best = { ht, t };
  }
  return best;
}

/** Knock a candle (or a torch) off: it falls to what is under it; mostly out; lit, it may set that alight. */
export function knockCandle(sim, ht, dir = [0, 0, 0], rand = simRandom) {
  const w = sim.world;
  if (ht.fallen) return false;
  ht.fallen = true;
  const from = ht.pos.slice();
  // where it lands: the first solid under it (a little along the way it was hit)
  const start = [from[0] + dir[0] * 0.15, from[1], from[2] + dir[2] * 0.15];
  const hit = raySolid(w, start, [0, -1, 0], 4);
  const land = hit ? hit.p : [start[0], Math.max(0, start[1] - 1), start[2]];
  ht.pos = [land[0], land[1] + 0.03, land[2]];
  ht.fallDir = [dir[0], 0, dir[2]];
  w.events.push({ type: 'candleKnocked', pos: from, to: ht.pos.slice(), time: w.time, kind: ht.kind ?? ht.label });
  w.events.push({ type: 'impact', pos: ht.pos.slice(), materials: [ht.kind === 'candle' ? 'wax' : 'wood', hit ? MATERIALS[w.mat[hit.i]]?.name ?? 'stone' : 'stone'], energy: 2, mass: 0.15, speed: 3, radius: 0.02, size: 0.1, time: w.time });
  if (ht.on) {
    if (rand() < 0.75) blowOutFlame(sim, ht, 'knocked');
    else if (hit && MATERIALS[w.mat[hit.i]]?.combustible) sim.ignite?.(ht.pos, w.h);
  }
  return true;
}

/**
 * A projectile's step from a to b (sim/explosions.js stepProjectiles: arrows; sim/wounds.js shoot:
 * rounds). A candle in the way is knocked off (returns { ht, t } so an arrow stops there); a
 * burning arrow lights a candle that is out as it passes.
 */
export function projectileCandles(sim, a, b, { burning = false, rand = simRandom } = {}) {
  const w = sim.world;
  if (!w.heaters.length) return null;
  if (burning) {
    const near = candleOnSegment(w, a, b, LIGHT_R);
    if (near && !near.ht.on && !near.ht.fallen) relight(sim, near.ht);
  }
  const hit = candleOnSegment(w, a, b, HIT_R);
  if (!hit) return null;
  const d = [b[0] - a[0], 0, b[2] - a[2]];
  const l = Math.hypot(d[0], d[2]) || 1;
  knockCandle(sim, hit.ht, [d[0] / l, 0, d[2] / l], rand);
  return hit;
}

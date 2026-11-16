import { airAt } from './airAt.js';

/**
 * Small open flames in moving air: candles lean and flicker in a draught and go out in a strong
 * one; a torch takes a gale.
 *
 * A flame stays lit while the air past it is slower than the speed its flame can hold against
 * (a candle's ~1 m/s: a breath blows it out; a pitch torch ~12 m/s). The air it feels is the
 * air at the wick (sim/airAt.js), followed over a fraction of a second (`TAU`): the grid's
 * turbulence flickers it, a door flung open on a windy day puts it out. Between 80 % and 100 %
 * of its limit a gust may take it (a chance per second that grows towards the limit).
 *
 * Each such heater keeps `ht.wind = [vx, vy, vz]` (the followed air, for the renderer's lean and
 * flicker, render/torches.js) and, once blown out, `ht.on = false` and `ht.out = 'wind'`; a
 * `flameOut` event goes into `world.events` (its detail patch puts its own flame out:
 * sim/patches.js), with a wisp of smoke into the air where it was. `relight(sim, ht)` lights it
 * again (a `flameLit` event).
 */

const TAU = 0.25; // s
/** The air speed (m/s) each kind of flame stays lit up to. */
export const FLAME_HOLDS = { candle: 1.0, guarded: 3.2, torch: 12 };

/** Which limit a heater has, or null (not a small open flame the wind can take). */
export function flameHold(ht) {
  if (ht.windHold) return ht.windHold;
  if (ht.kind === 'candle') return ht.guard ? FLAME_HOLDS.guarded : FLAME_HOLDS.candle;
  if (ht.label === 'torch' && ht.light) return FLAME_HOLDS.torch;
  return null;
}

const tmp = {};

export function stepFlameWind(sim, dt) {
  const w = sim.world;
  if (!w.heaters.length) return;
  const k = 1 - Math.exp(-dt / TAU);
  for (let n = 0; n < w.heaters.length; n++) {
    const ht = w.heaters[n];
    const hold = flameHold(ht);
    if (!hold) continue;
    const q = airAt(w, [ht.pos[0], ht.pos[1] + 0.03, ht.pos[2]], tmp);
    const v = (ht.wind ??= [0, 0, 0]);
    v[0] += (q.vx - v[0]) * k;
    v[1] += (q.vy - v[1]) * k;
    v[2] += (q.vz - v[2]) * k;
    if (!ht.on) continue;
    // (the flame's own rise is not wind: only the horizontal part, and what pushes down on it)
    const s = Math.hypot(v[0], v[2], Math.min(0, v[1]));
    const r = s / hold;
    let out = r >= 1;
    if (!out && r > 0.8) {
      // a gust near its limit may take it: a chance per second rising to 1 at the limit
      ht.gustSeed = ((ht.gustSeed ?? n * 2654435761 + 1) * 1103515245 + 12345) >>> 0;
      out = (ht.gustSeed / 4294967296) < ((r - 0.8) / 0.2) * dt * 3;
    }
    if (out) blowOutFlame(sim, ht, 'wind');
  }
}

/** Put a small flame out (the wind, a breath, a hand): it smokes a moment where it was. */
export function blowOutFlame(sim, ht, cause = 'wind') {
  const w = sim.world;
  if (ht.power > 0) ht.basePower = ht.power;
  ht.on = false;
  ht.out = cause;
  ht.power = 0;
  w.events.push({ type: 'flameOut', pos: ht.pos.slice(), time: w.time, cause, heater: ht, kind: ht.kind ?? ht.label });
  // the wisp from the wick (a few mg of soot and wax vapour)
  const a = sim.airCellAt?.(ht.pos[0], ht.pos[1] + 0.05, ht.pos[2]) ?? -1;
  if (a >= 0) {
    const sm = ht.kind === 'candle' ? 2e-6 : 2e-5;
    w.smoke[a] += sm;
    w.smokeR[a] += sm * 0.55;
    w.smokeG[a] += sm * 0.55;
    w.smokeB[a] += sm * 0.55;
  }
}

/** Light a blown-out (or unlit) flame again: a match, a taper, another flame. */
export function relight(sim, ht) {
  const w = sim.world;
  ht.on = true;
  ht.out = null;
  if (!(ht.power > 0)) ht.power = ht.kind === 'candle' ? (ht.basePower ?? 80) : (ht.basePower ?? 1500);
  w.events.push({ type: 'flameLit', pos: ht.pos.slice(), time: w.time, heater: ht, kind: ht.kind ?? ht.label });
}

/**
 * The scene's clock, its day and its sun: one place for "what time is it, and where is the sun".
 *
 * The weather carries the sky's clock (sim/sky.js: `time` hours, `day` of the year or a `season`,
 * `year`, `latitude`, `longitude`, `utcOffset`, `clock` 'fixed' or 'running', `timeSpeed`); sim/sky.js
 * has the real model (the sun by the date and the place). Everything that asks the time or the sun
 * asks here:
 *
 *   timeOf(src)    src: a simulation (its weather), or a weather itself. Returns
 *     { hour        the time of day (0..24; 12 when the weather has no clock)
 *       day, year   the day of the year (1..366) and the year
 *       t           seconds since the year's first midnight (null: no clock)
 *       known       false when the weather has no time of day (the sun then the season's midday one)
 *       running     the clock runs with the simulation; speed: its rate (sim s → clock s; 1 when fixed)
 *       sunDir      unit, towards the sun (y up, +z south, +x east)
 *       elevation, azimuth   the sun's (°, refraction included; azimuth from north, clockwise)
 *       sunUp       its upper edge over the horizon (elevation > -0.833°)
 *       daylight    0 (the sun 6° under: civil dusk) .. 1 (6° up): how light the day is
 *       twilight    'day' | 'golden hour' | 'civil twilight' | 'nautical twilight' | 'astronomical twilight' | 'night' }
 *   Cached per weather and moment (a step asks it often).
 *
 *   yearSeconds(W)  the clock as seconds since the year's first midnight (null: no clock)
 *   clockHours(W)   the hours the clock has run (day × 24 + time), null when it stands still
 *   hourOfDay(t)    seconds (any day) → the hour of the day
 */
import { dayOf, sunPosition, phaseOfDay, SKY_DEFAULTS } from './sky.js';

export const DAY = 86400;

const RAD = Math.PI / 180;
const NONE = {};
/** The weather of a simulation (anything with `weather` or a `world`), or the weather itself. */
function weatherOf(src) {
  if (!src || typeof src !== 'object') return NONE;
  if ('weather' in src || 'world' in src) return src.weather && typeof src.weather === 'object' ? src.weather : NONE;
  return src;
}

/** The seconds (any day, any sign) → the hour of the day (0..24). */
export const hourOfDay = (t) => (((t % DAY) + DAY) % DAY) / 3600;

/** The clock as seconds since the year's first midnight (null: the weather has no time of day). */
export function yearSeconds(W) {
  if (!W || !Number.isFinite(W.time)) return null;
  return (dayOf(W) - 1) * DAY + W.time * 3600;
}

/**
 * The hours the sky's clock has run (day × 24 + the time of day), or null when it stands still (the
 * weather's clock 'fixed', or no time of day): what a stop held till a time of day goes by.
 */
export function clockHours(W) {
  if (!W || W.clock !== 'running' || !Number.isFinite(W.time)) return null;
  return (Number.isFinite(W.day) ? W.day : 0) * 24 + W.time;
}

/** The season's midday sun a little east of south (no clock: what a panel or a bird assumes). */
function seasonSun(W) {
  const lat = Number.isFinite(W.latitude) ? Math.abs(W.latitude) : 52;
  const decl = { spring: 0, summer: 23.4, autumn: 0, winter: -23.4 }[W.season] ?? 10;
  const e = Math.min(89, 90 - lat + decl);
  const az = 160; // (from north, clockwise: 20° east of south, the late morning)
  const c = Math.cos(e * RAD);
  return { elevation: e, azimuth: az, dir: [c * Math.sin(az * RAD), Math.sin(e * RAD), -c * Math.cos(az * RAD)] };
}

const CACHE = new WeakMap();

/** The clock, the day and the sun now (see the top of the file). */
export function timeOf(src) {
  const W = weatherOf(src);
  const known = Number.isFinite(W.time);
  const key = `${W.time}|${W.day}|${W.season}|${W.year}|${W.latitude}|${W.longitude}|${W.utcOffset}|${W.clock}|${W.timeSpeed}`;
  const hit = CACHE.get(W);
  if (hit && hit.key === key) return hit.v;
  const running = W.clock === 'running' && known;
  const sun = known ? sunPosition(W) : seasonSun(W);
  const el = sun.elevation;
  const v = {
    hour: known ? ((W.time % 24) + 24) % 24 : 12,
    day: dayOf(W),
    year: Number.isFinite(W.year) ? W.year : SKY_DEFAULTS.year,
    t: yearSeconds(W),
    known,
    running,
    speed: W.clock === 'running' ? Math.max(0, Number.isFinite(W.timeSpeed) ? W.timeSpeed : SKY_DEFAULTS.timeSpeed) : 1,
    sunDir: sun.dir,
    elevation: el,
    azimuth: sun.azimuth,
    sunUp: el > -0.833,
    daylight: Math.max(0, Math.min(1, (el + 6) / 12)),
    twilight: phaseOfDay(el),
  };
  CACHE.set(W, { key, v });
  return v;
}

import CLOCK from '../files/rules/clock.json' with { type: 'json' };
import { clockAt } from './sky.js';
import { DAY } from './clock.js';

/**
 * The scene's clock run by hand (FEAT-301, the time pane: src/ui/timePane.js). The clock is the sky's (sim/sky.js:
 * the weather settings' `day`, `year`, `time`, `clock`, `timeSpeed`, and the seconds the simulation has run since
 * then, `elapsed`: main.js drift.clock); every schedule reads it (the service: world/transport/routes/service.js
 * stepTransit; a city's life: world/life/life.js; the travellers through the service). Pure: the settings object is
 * changed in place and the new `elapsed` (0) returned: the caller sets its counter to it.
 *
 *   clockSpeed(W, rate)            clock seconds a real second (rate: the simulation's own, main.js state.timeScale)
 *   setClockSpeed(W, elapsed, speed, rate)   run at that speed (0: paused); → 0
 *   setClockTo(W, elapsed, t)      the clock at t (seconds since the year's first midnight); → 0
 *   clockSeconds(W, elapsed)       the clock now in those seconds
 *   parseClock('08:00')            → hours, or null
 *   lifeClock(W, scene)            a scene opened: a running clock with no speed of its own at real time if it has life
 */
export const CLOCK_RULES = CLOCK;

/** The clock now, in seconds since the year's first midnight. */
export function clockSeconds(W, elapsed = 0) {
  const c = clockAt(W, elapsed);
  return (c.day - 1) * DAY + c.time * 3600;
}

/** Clock seconds a real second (0: standing still). */
export function clockSpeed(W, rate = 1) {
  if (W?.clock !== 'running') return 0;
  return Math.max(0, Number.isFinite(W.timeSpeed) ? W.timeSpeed : 60) * Math.max(0, rate);
}

/** The settings put at the moment shown (their start moved to now): the counter from 0 again. */
function snap(W, elapsed) {
  const c = clockAt(W, elapsed);
  W.year = c.year;
  W.day = c.day;
  W.time = c.time;
  return 0;
}

/** Run the clock at `speed` clock seconds a real second (0: paused), the simulation at `rate`. */
export function setClockSpeed(W, elapsed, speed, rate = 1) {
  snap(W, elapsed);
  W.clock = 'running';
  W.timeSpeed = speed > 0 ? speed / Math.max(1e-6, rate) : 0;
  return 0;
}

/** Put the clock at t (seconds since the year's first midnight; another year's day rolls over into it). */
export function setClockTo(W, elapsed, t) {
  snap(W, elapsed);
  const d = Math.floor(t / DAY);
  W.day = Math.max(1, d + 1);
  W.time = (t - d * DAY) / 3600;
  return 0;
}

/**
 * A scene opened (main.js load): a running clock that does not say how fast, in a scene with life (a city, its own or
 * a place's, or services), runs at `speed` (files/rules/clock.json `life`: real time), not the sky's default (sim/sky.js
 * timeSpeed 60, a minute a second): its people and cars would run at that (FEAT-319). A speed the scene names is kept,
 * and the time pane's buttons say what they do. → W
 */
export function lifeClock(W, scene, speed = CLOCK.life) {
  if (W && W.clock === 'running' && !Number.isFinite(W.timeSpeed) && (scene?.city || scene?.transport?.lines?.length > 0 || Object.values(scene?.zones ?? {}).some((z) => z?.city))) {
    W.timeSpeed = speed;
  }
  return W;
}

/** '08:00', '8:30', '21' → hours; null if it is not a time of day. */
export function parseClock(s) {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const h = +m[1], min = +(m[2] ?? 0);
  return h < 24 && min < 60 ? h + min / 60 : null;
}

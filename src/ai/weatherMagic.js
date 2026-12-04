import { sunPosition } from '../sim/sky.js';

/**
 * Weather and time spells (the magician's skill tree, ai/skills.js Magic: a branch of its own
 * under Gust). Each drives the real weather (the simulation's settings, sim/weather.js: what the
 * wind, the rain and its puddles, the snow, the fog, the clouds, the sky and its clock are made
 * from every step), so a fire is put out by the rain he calls, snow lies, the fog hides, the wind
 * drives smoke and fire: not a picture of weather.
 *
 *  - It comes on over WEATHER_RAMP s, not at once (the clouds gather, the wind rises): each step
 *    the settings eased from where they were towards the spell's (stepWeatherSpells).
 *  - Global by default (the scene's weather); o.local: a weather zone round the caster instead
 *    (sim/weatherZones.js: its rain, fog, wind and temperature; LOCAL_R m across), that comes on
 *    the same way. (The wind of a zone moves the trees and litter only: the air grid keeps the
 *    world's, so the wind spell is global.)
 *  - The spells: windStorm (a strong wind the way he points), rainCall (a downpour), fogCall
 *    (thick fog), hailCall (hail: the weather's `hail` field, see HAIL_HOOK), snowCall (cold, snow
 *    falling), clearSky (all of it gone), and timeShift (the clock on, or back, to dawn, noon,
 *    dusk or night: o.to; the sky with it).
 *
 *   WEATHER_SPELLS            each spell's target settings (or how it finds them)
 *   castWeather(host, m, spell, o)   start it (host.weather(): the live settings object)
 *   stepWeatherSpells(host, dt)      ease it in
 */
export const WEATHER_RAMP = 6;
/** The snow spell's fall (mm of water an hour: 10 mm is 10 cm of fresh snow). */
export const SNOW_FALL = 100;
export const LOCAL_R = 60;
export const TIMES = { dawn: 6.5, noon: 12, dusk: 19, night: 23.5 };

/**
 * The hour of the deep of the night for the place and the date: the sun at its lowest (searched
 * round midnight by the quarter hour). The night spell turns the clock to it: at 23:30 on a
 * summer's day the sun is still coming down through the last twilight, and the conjured night's
 * sky was not the one the clock's night has.
 */
export function deepNight(W = {}) {
  let best = TIMES.night;
  let low = Infinity;
  for (let t = 21; t <= 27; t += 0.25) {
    const el = sunPosition(W, t % 24).elevation;
    if (el < low - 1e-9) (low = el), (best = t % 24);
  }
  return best;
}

/*
 * HAIL HOOK: the hail spell drives the weather's real hail (sim/weather.js `hail`, mm/h of water,
 * and `hailSize`, the stones' diameter in mm; sim/hail.js throws them): a heavy fall of grape-sized
 * stones (30 mm/h, 30 mm: panes, tiles, leaves and men suffer; masonry does not), with a storm sky,
 * cold rain and gusts. Cast locally it is the zone's own hail (sim/weatherZones.js `hail`,
 * `hailSize`).
 */

export const WEATHER_SPELLS = {
  windStorm: { cost: 40, cooldown: 25, label: 'Storm wind', set: (W, d) => ({ windSpeed: 16, windDir: (Math.atan2(d[2], d[0]) * 180) / Math.PI, clouds: Math.max(0.6, W.clouds ?? 0), vary: 'gentle' }) },
  rainCall: { cost: 45, cooldown: 30, label: 'Call the rain', set: () => ({ rain: 90, humidity: 0.97, sunshine: 0.1, clouds: 1, cloudKind: 'storm' }) },
  fogCall: { cost: 35, cooldown: 25, label: 'Call the fog', set: () => ({ fog: 0.85, humidity: 1, sunshine: 0.35 }) },
  hailCall: { cost: 55, cooldown: 40, label: 'Call the hail', set: (W) => ({ hail: 30, hailSize: 30, rain: 25, ambient: Math.min(W.ambient ?? 15, 6), clouds: 1, cloudKind: 'storm', sunshine: 0.05, windSpeed: Math.max(W.windSpeed ?? 0, 8) }) },
  // (the snow spell's strength: SNOW_FALL mm of water an hour, a magic blizzard: ~1.5 cm of snow lies in a minute, a
  // dusting in the seconds after it comes on; at the light 6 mm/h it had, a few flakes and 0.2 mm in the time it is watched)
  snowCall: { cost: 50, cooldown: 40, label: 'Call the snow', set: () => ({ ambient: -6, rain: SNOW_FALL, clouds: 1, cloudKind: 'stratus', sunshine: 0.2, humidity: 0.9 }) },
  clearSky: { cost: 40, cooldown: 30, label: 'Clear the sky', set: (W) => ({ rain: 0, fog: 0, windSpeed: Math.min(W.windSpeed ?? 0, 2), sunshine: 1, clouds: 0.1, lightning: 0, cloudKind: 'auto', hail: 0 }) },
  timeShift: { cost: 60, cooldown: 60, label: 'Turn the day', set: (W, d, o) => ({ time: TIMES[o.to] && o.to !== 'night' ? TIMES[o.to] : deepNight(W) }) },
};
// (settings that are words, not numbers: set at once when it starts)
const WORDS = new Set(['cloudKind', 'vary']);

const lerpAngle = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;

/** Start a weather (or time) spell: its target and where it acts; eased in by stepWeatherSpells. */
export function castWeather(host, m, spell, o = {}) {
  const S = WEATHER_SPELLS[spell];
  const W = host.weather?.();
  if (!S || !W) return { ok: false, why: 'no weather here' };
  const w = host.world;
  const now = w.time ?? 0;
  const d = o.dir ?? [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
  const to = S.set(W, d, o);
  if (o.local && spell !== 'windStorm' && spell !== 'timeShift') {
    // a zone round him: its rain, fog, temperature, wind (sim/weatherZones.js), eased in
    // (aimed: on the place he points at, as wide as his circle, o.at and o.r: ai/magic.js)
    const LR = o.r ? 2 * o.r : LOCAL_R;
    const params = { width: LR, depth: LR, edge: LR * 0.25, rain: -1, fog: -1, windSpeed: -1, temperature: -99 };
    const Z = { params, c: (o.at ?? m.p).slice(), across: [1, 0, 0], spell };
    (w.weatherZones ??= []).push(Z);
    const target = { rain: to.rain ?? 0, fog: to.fog ?? 0, windSpeed: to.windSpeed ?? W.windSpeed ?? 0, temperature: to.ambient ?? W.ambient ?? 15 };
    const from = { rain: W.rain ?? 0, fog: W.fog ?? 0, windSpeed: W.windSpeed ?? 0, temperature: W.ambient ?? 15 };
    // (the hail spell's hail in the zone: its stones' size at once, the fall eased in; the clear sky's none)
    if (to.hail != null) (target.hail = to.hail), (from.hail = W.hail ?? 0), (params.hailSize = to.hailSize ?? -1);
    (w.weatherSpells ??= []).push({ spell, zone: Z, from, to: target, t0: now, by: m });
  } else {
    // (the one under way on the same settings gives way to this one)
    w.weatherSpells = (w.weatherSpells ?? []).filter((q) => q.zone || !Object.keys(to).some((k) => k in q.to));
    const from = {};
    for (const k of Object.keys(to)) {
      if (WORDS.has(k)) W[k] = to[k];
      else from[k] = W[k] ?? 0;
    }
    const target = Object.fromEntries(Object.entries(to).filter(([k]) => !WORDS.has(k)));
    // (the clock goes forward to it, round the day: dusk to dawn is the night through)
    if ('time' in target && target.time < from.time) target.time += 24;
    (w.weatherSpells ??= []).push({ spell, from, to: target, t0: now, by: m });
    if (spell === 'clearSky') w.weatherZones = (w.weatherZones ?? []).filter((Z) => !Z.spell);
  }
  (w.spellFx ??= []).push({ kind: spell === 'timeShift' ? 'time' : 'weather', spell, p: m.p.slice(), by: m, t0: now, dur: WEATHER_RAMP + 1 });
  return { ok: true };
}

/** Ease the weather spells under way in (each step). */
export function stepWeatherSpells(host, dt) {
  const w = host.world;
  if (!w.weatherSpells?.length) return;
  const W = host.weather?.();
  const now = w.time ?? 0;
  const keep = [];
  for (const q of w.weatherSpells) {
    const u = Math.min(1, (now - q.t0) / WEATHER_RAMP);
    const e = u * u * (3 - 2 * u);
    const into = q.zone ? q.zone.params : W;
    if (!into) continue;
    for (const [k, b] of Object.entries(q.to)) {
      const a = q.from[k] ?? 0;
      into[k] = k === 'windDir' ? lerpAngle(a, b, e) : a + (b - a) * e;
    }
    if (!q.zone && 'time' in q.to && into.time >= 24) into.time -= 24;
    if (q.zone) w.rainFieldKey = null; // (the rain per column again: sim/weatherZones.js)
    if (u < 1) keep.push(q);
  }
  w.weatherSpells = keep;
  host.weatherChanged?.();
}

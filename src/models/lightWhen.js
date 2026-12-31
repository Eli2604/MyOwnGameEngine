/**
 * When a light is on (request 2026-12-19): by time of day and season, for scene lights
 * (library/models/light.json), flood lights (library/models/floodLight.json) and light pieces (rig/pieceLights.js).
 *
 *   when is one of:
 *     'always' | 'off'
 *     'day' | 'night'                 by the sun (ctx.night / ctx.sunUp) or the hour
 *     'evening'                       the evening hours (17–22 h, EVENING_WINDOW)
 *     { mode, seasons? }              a period on some seasons only (e.g. winter evenings)
 *     { from, to, seasons? }          a window of the day in hours (from–to; wraps midnight),
 *                                      on some seasons only (e.g. 17–23 h in winter)
 *   seasons: ['spring' | 'summer' | 'autumn' | 'winter'] (empty: every season)
 *
 *   normalizeWhen(when)             clean schedule: a string for a plain period, else an object
 *   composeWhen({ when, from, to, season, seasons })  from a light model's parameters
 *   whenIsOn(when, ctx)             is it on now? ctx: { night?, sunUp?, hour?, time?, season? }
 *   whenText(when)                  short read-out ("night, winter", "17–23 h, winter")
 *
 * Pure: no three.js, no DOM, no imports.
 */
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const WHEN_MODES = ['always', 'day', 'night', 'evening', 'off'];
export const EVENING_WINDOW = [17, 22];
/** A placed light's kinds, its on-modes and seasons (library/models/light.json; were models/light.js's, FEAT-200 WP-MODELFILES4B: the editor's light tools read them). */
export const LIGHT_KINDS = { omni: 'Omni (a bulb: all round)', directional: 'Directional (a beam: aimed)' };
export const LIGHT_WHEN = [...WHEN_MODES, 'hours'];
export const LIGHT_SEASONS = ['all', ...SEASONS];
const MODE_SET = new Set(WHEN_MODES);
const CLOCK = (v) => typeof v === 'string' && (v === 'off' || v === 'always');

const clampHour = (v, d) => {
  const n = +v;
  if (!Number.isFinite(n)) return d;
  return Math.max(0, Math.min(24, n));
};
const normSeasons = (s) => {
  if (s == null) return [];
  const list = Array.isArray(s) ? s : [s];
  const out = [];
  for (const v of list) {
    const k = String(v ?? '').trim().toLowerCase();
    if (SEASONS.includes(k) && !out.includes(k)) out.push(k);
  }
  return out;
};
const normMode = (v) => {
  const k = String(v ?? '').trim().toLowerCase();
  if (k === 'on' || k === 'true') return 'always';
  if (k === 'never' || k === 'false') return 'off';
  if (k === 'hours' || k === 'custom' || k === 'range') return 'hours';
  return MODE_SET.has(k) ? k : null;
};

/** A light's schedule made clean: a string for a plain period, an object with seasons or hours. */
export function normalizeWhen(w = 'always') {
  if (w == null) return 'always';
  let mode = null;
  let from;
  let to;
  let seasons = [];
  if (typeof w === 'string') {
    const k = String(w).trim().toLowerCase();
    if (k === 'hours' || k === 'custom' || k === 'range') return 'always';
    if (k === 'off' || k === 'always') return k === 'off' ? 'off' : 'always';
    mode = normMode(k);
    return mode && mode !== 'hours' ? mode : 'always';
  }
  if (typeof w !== 'object') return 'always';
  // (a nested schedule: { when: 'night', seasons: ['winter'] } or a plain string)
  const r = w;
  const rawMode = r.mode ?? r.period ?? (typeof r.when === 'string' ? r.when : undefined);
  if (typeof r.when === 'object' && r.when) {
    const inner = normalizeWhen(r.when);
    if (typeof inner === 'object') {
      from = inner.from;
      to = inner.to;
      seasons = normSeasons(inner.seasons);
      mode = inner.mode ?? null;
    } else if (inner !== 'always') mode = rawMode != null ? normMode(rawMode) : inner;
  }
  if (rawMode != null && !(typeof r.when === 'object' && r.when)) mode = normMode(rawMode);
  if (r.night === true) mode = 'night';
  else if (r.night === false && mode == null) mode = 'day';
  // (a named time inside `time`, or an hour range there)
  if (r.time !== undefined) {
    if (typeof r.time === 'string') {
      const tm = normMode(r.time);
      if (tm && tm !== 'hours') mode = tm;
    } else if (Array.isArray(r.time)) {
      if (from === undefined) from = r.time[0];
      if (to === undefined) to = r.time[1];
      mode = 'hours';
    } else if (r.time && typeof r.time === 'object') {
      if (from === undefined) from = r.time.from ?? r.time.fromHour;
      if (to === undefined) to = r.time.to ?? r.time.toHour;
      mode = 'hours';
    }
  }
  const hours = r.hours ?? r.window;
  if (Array.isArray(hours)) {
    if (from === undefined) from = hours[0];
    if (to === undefined) to = hours[1];
    mode = 'hours';
  }
  if (from === undefined) from = r.from ?? r.fromHour;
  if (to === undefined) to = r.to ?? r.toHour;
  if (r.fromHour !== undefined && r.from === undefined) from = r.fromHour;
  if (r.toHour !== undefined && r.to === undefined) to = r.toHour;
  if (from !== undefined || to !== undefined) mode = mode === 'off' ? 'off' : 'hours';
  seasons = normSeasons(r.seasons ?? r.season);
  if (mode === 'off') return 'off';
  if (mode === 'hours') {
    const f = clampHour(from, 17);
    const t = clampHour(to, 23);
    if (f === t) return seasons.length ? { mode: 'always', seasons } : 'always';
    return { from: f, to: t, ...(seasons.length ? { seasons } : {}) };
  }
  if (!mode) mode = 'always';
  if (mode === 'always') return seasons.length ? { mode: 'always', seasons } : 'always';
  return seasons.length ? { mode, seasons } : mode;
}

/** A schedule from a light model's parameters: when ('hours' uses from/to) and a season. */
export function composeWhen({ when = 'always', from, to, season, seasons } = {}) {
  if (when && typeof when === 'object') {
    return normalizeWhen({
      ...when,
      ...(season !== undefined ? { season } : {}),
      ...(seasons !== undefined ? { seasons } : {}),
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
    });
  }
  const mode = normMode(when) ?? 'always';
  const S = normSeasons(seasons ?? (season && String(season).toLowerCase() !== 'all' ? season : null));
  if (mode === 'hours') return normalizeWhen({ from, to, seasons: S });
  return normalizeWhen({ mode, seasons: S });
}

const hourOf = (ctx) => {
  const h = Number.isFinite(+ctx?.hour) ? +ctx.hour : Number.isFinite(+ctx?.time) ? +ctx.time : null;
  return h == null ? null : ((h % 24) + 24) % 24;
};
const isNight = (ctx) => {
  if (typeof ctx?.night === 'boolean') return ctx.night;
  if (typeof ctx?.sunUp === 'boolean') return !ctx.sunUp;
  const h = hourOf(ctx);
  return h != null ? h >= 20 || h < 6 : false;
};
const inWindow = (hour, from, to) => {
  if (from === to) return true;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
};

/** Is the light on in the state ctx? ctx: { night?, sunUp?, hour?, time?, season? }. */
export function whenIsOn(when = 'always', ctx = {}) {
  const w = normalizeWhen(when);
  if (w === 'off') return false;
  if (w === 'always') return true;
  const S = typeof w === 'string' ? { mode: w } : w;
  if (S.mode === 'off') return false;
  if (S.seasons?.length) {
    const season = String(ctx?.season ?? '').trim().toLowerCase();
    if (!S.seasons.includes(season)) return false;
  }
  if (S.from !== undefined && S.to !== undefined) {
    let h = hourOf(ctx);
    // (no clock: a plain day/night flag still picks a sensible hour)
    if (h == null && typeof ctx?.night === 'boolean') h = ctx.night ? 22 : 12;
    if (h == null) return false;
    return inWindow(h, S.from, S.to);
  }
  const mode = S.mode ?? 'always';
  if (mode === 'always') return true;
  if (mode === 'day') return !isNight(ctx);
  if (mode === 'night') return isNight(ctx);
  if (mode === 'evening') {
    const h = hourOf(ctx);
    if (h == null) return false;
    return inWindow(h, EVENING_WINDOW[0], EVENING_WINDOW[1]);
  }
  return false;
}

/**
 * The light state from a simulation's sky and weather (robust to partial test worlds):
 * { night, hour, season, sunUp }, as whenIsOn reads it.
 */
export function lightCtxOf({ sky, weather, dark, time, season } = {}) {
  const night = sky ? sky.night > 0.3 || sky.elevation < 2 : !!dark;
  const hour = Number.isFinite(weather?.time) ? weather.time : Number.isFinite(time) ? time : undefined;
  return { night, hour, season: weather?.season ?? season, sunUp: sky ? sky.elevation > -0.833 : undefined };
}

/** A short read-out of a schedule: "night", "evening, winter", "17–23 h, winter". */
export function whenText(when = 'always') {
  const w = normalizeWhen(when);
  if (typeof w === 'string') {
    if (w === 'evening') return `evening (${EVENING_WINDOW[0]}–${EVENING_WINDOW[1]} h)`;
    return w;
  }
  const time = w.from !== undefined && w.to !== undefined
    ? `${w.from}–${w.to} h`
    : w.mode === 'evening' ? `evening (${EVENING_WINDOW[0]}–${EVENING_WINDOW[1]} h)` : w.mode ?? 'always';
  return w.seasons?.length ? `${time}, ${w.seasons.join('/')}` : time;
}

/**
 * What a link asks of the scene it opens, set up in its description before it is built (WP-PICFIX, FEAT-303): where it
 * starts (&zone=<key>, &place=<a named place: world/namedPlace.js>), the camera (&cam=x,y,z&look=x,y,z), the weather of the
 * place it starts in (&season=, &thaw=1, &frost=1, &freeze=1, &ice=, &dew=1, &dryGale=1) and the sky's clock (&time=21:30,
 * &date=2026-06-21 or &day=172, &year=, &clock=fixed|running, &timeSpeed=, &lat=, &lon=, &tz=, &kp=). Once main.js's
 * sceneOfQuery's alone (?scenario=<key>); now a project's scene too (?project=<id>[&scene=…], ?scene=…: opened by the
 * editor's files, editor/fileMenu.js openRead's `adjust`): those links' &zone=, &place=, &cam=, &look=, &time= were let go.
 *
 *   applySceneQuery(sc, qs, o)   the scene description sc set up as qs (URLSearchParams, or anything with get(k)) asks;
 *                                o: { warn } (a place not found: said, not thrown). → sc (pure on sc: no page, no three.js)
 *   askedStill(qs)               does the link put the camera somewhere (&place=, &cam=) and not ask to walk (&walk=1)? (a
 *                                project's own start may walk: then it stands, as ?scenario=…'s view's walk false does)
 *   DRY_GALE                     &dryGale=1's weather: a dry, sunny gale off the sea (from the south)
 */
import { namedPlace } from './namedPlace.js';
import { SEASONS } from '../sim/weather.js';
import { dayOfDate } from '../sim/sky.js';

export const DRY_GALE = { windSpeed: 12, windDir: 270, rain: 0, humidity: 0.45, fog: 0, sunshine: 0.9 };

/** Does the link put the camera somewhere (&place=, &cam=) and not ask to walk? */
export const askedStill = (qs) => !!qs && !!(qs.get('place') || qs.get('cam')) && !qs.get('walk');

/** The scene description sc set up as the link's query qs asks (see the head of this file). → sc. */
export function applySceneQuery(sc, qs, { warn = (m) => console.warn(m) } = {}) {
  if (!sc || !qs) return sc;
  const get = (k) => qs.get(k);
  const zone = get('zone');
  if (sc.zones && sc.zones[zone]) sc.startZone = zone;
  // ...&place=park: started at a named place (a zone by its key or name, a city's park, station or building:
  // world/namedPlace.js), the camera looking at it (FEAT-292: for the checks)
  if (get('place')) {
    const P = namedPlace(sc, get('place'));
    if (!P) warn(`place: no place "${get('place')}" in this scene`);
    else {
      if (P.zone && sc.zones?.[P.zone]) sc.startZone = P.zone;
      const zd = sc.zones?.[sc.startZone] ?? sc;
      if (P.camera) zd.view = { ...zd.view, camera: P.camera, ...(P.target ? { target: P.target } : {}), walk: false };
    }
  }
  // ...&cam=x,y,z&look=x,y,z: the camera (and what it looks at) in the place it starts in, its frame
  {
    const cam = (get('cam') ?? '').split(',').map(Number);
    const look = (get('look') ?? '').split(',').map(Number);
    const zd = sc.zones?.[sc.startZone] ?? sc;
    if (cam.length === 3 && cam.every(Number.isFinite)) zd.view = { ...zd.view, camera: cam, walk: false };
    if (look.length === 3 && look.every(Number.isFinite)) zd.view = { ...zd.view, target: look };
  }
  // (the weather of the place it starts in: its own, the one it shares, or the scene's)
  const startWeather = (o = {}) => {
    const zd = sc.zones?.[sc.startZone];
    const src = zd?.weather ? zd : sc.zones?.[zd?.weatherOf]?.weather ? sc.zones[zd.weatherOf] : sc;
    return (src.weather = { ...(src.weather ?? {}), ...o });
  };
  // ...&season=winter: a winter's day (snow lying, snow falling)
  if (SEASONS[get('season')]) startWeather({ ...SEASONS[get('season')], season: get('season') });
  // ...&thaw=1: the snow lying, a sunny day above freezing (it melts, the roofs drip)
  if (get('thaw')) startWeather({ ambient: 5, rain: 0, sunshine: 1, humidity: 0.7, fog: 0 });
  // ...&frost=1, &freeze=1, &ice=0.4: frozen; &dew=1: a still, misty morning, the air at its dew point
  if (get('frost')) startWeather({ ambient: -12, rain: 0, windSpeed: 3, sunshine: 0.6, iceCover: 0.15, season: 'winter', snowCover: 0.05 });
  if (get('freeze')) startWeather({ ambient: -15, rain: 0, windSpeed: 4, sunshine: 0.3, iceCover: 0, iceSpeed: 600, season: 'winter' });
  if (Number.isFinite(Number(get('ice'))) && get('ice')) startWeather({ iceCover: Number(get('ice')), ambient: Math.min(startWeather().ambient ?? 0, -2) });
  if (get('dew')) startWeather({ humidity: 0.99, fog: 0.2, windSpeed: 0.5, rain: 0 });
  // ...&dryGale=1: a dry, sunny gale off the sea (from the south): the beach's dry sand blows (sim/sand.js)
  if (get('dryGale')) startWeather(DRY_GALE);
  // ...&time=21:30&day=172 (or &date=2026-06-21)&clock=running&timeSpeed=60&lat=51.5: the sky's
  // clock (sim/sky.js): the time of day, the date, fixed or running and how fast, the latitude;
  // &kp=6: the sun's activity (the aurora: sim/aurora.js)
  {
    const o = {};
    const tm = /^(\d{1,2})(?::(\d{2}))?$/.exec(get('time') ?? '');
    if (tm) o.time = (Number(tm[1]) % 24) + Number(tm[2] ?? 0) / 60;
    const dt = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(get('date') ?? '');
    if (dt) Object.assign(o, { year: Number(dt[1]), day: dayOfDate(Number(dt[1]), Number(dt[2]), Number(dt[3])) });
    if (Number(get('day')) >= 1) o.day = Math.min(366, Math.round(Number(get('day'))));
    if (Number(get('year')) > 0) o.year = Math.round(Number(get('year')));
    if (['fixed', 'running'].includes(get('clock'))) o.clock = get('clock');
    if (Number(get('timeSpeed')) > 0) o.timeSpeed = Number(get('timeSpeed'));
    for (const [k, key] of [['lat', 'latitude'], ['lon', 'longitude'], ['tz', 'utcOffset'], ['kp', 'kp']]) if (get(k) !== null && get(k) !== undefined && Number.isFinite(Number(get(k)))) o[key] = Number(get(k));
    if (Object.keys(o).length) startWeather(o);
  }
  return sc;
}

/**
 * A city's own settings in the scene (FEAT-247 (6), (9)): its place's `city` (world/life/life.js cityLife reads it):
 *   flowNear   m from the focus beyond which its ordinary cars run as flow (world/transport/routes/traffic.js
 *              flowNearOf; unset: the rules file's city.near), within the rules file's city.flowNearRange
 *   buses      its buses' timetable: { every (min), first, last ('hh:mm') }; true: no timetable (20 s at each stop);
 *              false: no buses
 * Read and written here for the editor's ⛰ Terrain › City life rows and the assistant's getCityLife / setCityLife.
 *
 *   cityDefOf(scene)              the place's city (a world of places: the zone being edited's), or null
 *   readCityLife(scene)           { flowNear, flowNearDefault, range, buses: { on, every, first, last } | null } or null
 *   writeCityLife(scene, patch)   patch: { flowNear (null: the rules' again), buses: { every, first, last } | true | false,
 *                                 timetable (true: on from the rules' busTimetable; false: off) } → the settings, or null
 *
 * Pure: no three.js, no DOM.
 */
import { TRAFFIC_RULES } from '../transport/routes/flowSpec.js';
import { toSeconds, hhmm } from '../transport/routes/schedule.js';

const CITY = TRAFFIC_RULES.city;
export const FLOW_NEAR_RANGE = CITY.flowNearRange ?? [CITY.margin + 1, 10 * CITY.near];

export function cityDefOf(scene) {
  const zd = scene?.zones?.[scene.zone] ?? scene;
  return zd?.city?.layout ? zd.city : null;
}

export function readCityLife(scene) {
  const C = cityDefOf(scene);
  if (!C) return null;
  const B = C.buses;
  const tt = B && typeof B === 'object';
  return {
    flowNear: C.flowNear > 0 ? +C.flowNear : CITY.near,
    flowNearDefault: !(C.flowNear > 0),
    range: FLOW_NEAR_RANGE.slice(),
    buses: B === false ? null : { on: tt, every: tt ? +B.every : null, first: tt ? B.first ?? null : null, last: tt ? B.last ?? null : null },
  };
}

const time = (v) => {
  const s = toSeconds(v);
  if (s == null || !Number.isFinite(s)) throw new Error(`not a time of day (hh:mm): ${JSON.stringify(v)}`);
  return hhmm(s);
};

export function writeCityLife(scene, patch = {}) {
  const C = cityDefOf(scene);
  if (!C) return null;
  if ('flowNear' in patch) {
    if (patch.flowNear == null) delete C.flowNear;
    else {
      const v = +patch.flowNear;
      if (!(v > 0)) throw new Error('flowNear: metres (> 0)');
      C.flowNear = Math.round(Math.min(FLOW_NEAR_RANGE[1], Math.max(FLOW_NEAR_RANGE[0], v)));
    }
  }
  if (patch.timetable === true && !(C.buses && typeof C.buses === 'object')) C.buses = { ...CITY.busTimetable };
  if (patch.timetable === false) C.buses = true;
  if (patch.buses === true || patch.buses === false) C.buses = patch.buses;
  else if (patch.buses && typeof patch.buses === 'object') {
    const was = C.buses && typeof C.buses === 'object' ? C.buses : { ...CITY.busTimetable };
    const B = { ...was };
    if (patch.buses.every != null) {
      const e = +patch.buses.every;
      if (!(e > 0)) throw new Error('buses.every: minutes (> 0)');
      B.every = e;
    }
    if (patch.buses.first != null) B.first = time(patch.buses.first);
    if (patch.buses.last != null) B.last = time(patch.buses.last);
    if (toSeconds(B.first) > toSeconds(B.last)) throw new Error(`buses: the first (${B.first}) after the last (${B.last})`);
    C.buses = B;
  }
  return readCityLife(scene);
}

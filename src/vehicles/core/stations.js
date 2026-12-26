import { registerStations, station } from '../../ai/stations.js';

/**
 * A vehicle's crew stations (FEAT-245: any vehicle's, from its rig file's layout; the provider and
 * the stations themselves ai/stations.js's, PLAN3 GO, FEAT-190): what a group's formation slot
 * names as `station:<id>`, in her frame.
 *
 *   vehicleStations(test, list, shared)   a kind of vehicle's stations registered: test(obj) says it is one,
 *                                         list(L) makes them from her layout (obj.L); shared() the layout most
 *                                         of them share (its list made once)
 *   layoutPosts(posts)                    a layout's named posts ({ id: { at, face } }) as stations (kind 'post')
 *   stationOf(id, at, facing, extra)      one station (ai/stations.js station)
 *
 * The frigate's (gun crews, the sails' lines, the capstan, the helm, the pumps, the anchors):
 * src/vehicles/ship/stations.js; a sub's (her men's homes and her posts): src/ai/crews/subCrew.js.
 */
export const stationOf = station;

/** A kind of vehicle's stations from her layout (obj.L): the shared layout's list made once. */
export function vehicleStations(test, list, shared = null) {
  let cache = null, of = null;
  registerStations(test, (obj) => {
    if (!shared || obj.L !== shared()) return list(obj.L, obj);
    if (of !== obj.L) (of = obj.L), (cache = list(obj.L, obj));
    return cache;
  });
}

/** A layout's named posts ({ id: { at, face } }) as stations: each its own role. */
export function layoutPosts(posts) {
  return Object.entries(posts ?? {}).map(([id, q]) => ({ id, at: q.at, facing: [q.face[0], 0, q.face[2]], kind: 'post', role: id }));
}

/**
 * The assistant's road traffic and city life tools (FEAT-247 (6), (7), (9); editor/assistantApi.js mixes them in,
 * editor/assistantTools.js lists them in the 'transport' group):
 *
 *   setRoadTraffic   a road's traffic density (× its day's curve, 0: none), on or off, or its kind's default again,
 *                    by route id or name, or every road whose name has `match` in it ("Street": the side streets);
 *                    kept on the route in the terrain's layer (world/transport/routes/roadTrafficHook.js writeRoadTraffic)
 *   getCityLife      the place's city: where its cars become flow (m), its buses' hours and interval
 *   setCityLife      the same set (world/life/cityLifeSettings.js): flowNear, buses { every, first, last }, timetable
 *
 * The edits are previewed and applied as one undo step of the scene, as every edit is.
 */
import { writeRoadTraffic, readRoadTraffic } from '../world/transport/routes/roadTrafficHook.js';
import { decodeLayer } from '../world/gen/terrain/terrainLayer.js';
import { ROAD_KINDS, SCALE_MAX } from '../world/transport/routes/flowSpec.js';
import { readCityLife, writeCityLife } from '../world/life/cityLifeSettings.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });
const bool = (description) => ({ type: 'boolean', description });

export const CITY_TRAFFIC_TOOLS = [
  { name: 'setRoadTraffic', kind: 'edit', title: 'A road’s traffic density', description: 'A road’s traffic: density (× its day’s curve; 0 none), on/off, or reset (its kind’s default; side streets less). By route, or every road whose name has match.', input: obj({ route: str('Route id or name.'), match: str('Or every road named with this (e.g. "Street").'), density: num('× the curve.', { minimum: 0, maximum: SCALE_MAX }), on: bool('Off: none.'), reset: bool('Its kind’s default again.') }) },
  { name: 'getCityLife', kind: 'read', title: 'The city’s traffic and buses', description: 'The place’s city: where its cars become flow (m), its buses’ hours and interval.', input: obj() },
  { name: 'setCityLife', kind: 'edit', title: 'Set the city’s traffic and buses', description: 'The place’s city: flowNear (m: its cars as flow beyond; 0: the default), its buses’ every (min), first, last (hh:mm), timetable off/on.', input: obj({ flowNear: num('Metres (0: back to the default).', { minimum: 0 }), every: num('Minutes.', { minimum: 1 }), first: str('hh:mm.'), last: str('hh:mm.'), timetable: bool('false: none (20 s a stop).') }) },
];
export const CITY_TRAFFIC_TOOL_NAMES = CITY_TRAFFIC_TOOLS.map((t) => t.name);

/** The scene's roads (every terrain's layer, its place's objects): [{ id, name, kind }]. */
export function sceneRoads(scene) {
  const out = [];
  const walk = (list) => {
    for (const o of list ?? []) {
      if (o?.type === 'terrain' && o.params?.layer) for (const r of decodeLayer(o.params.layer)?.routes ?? []) if (ROAD_KINDS.has(r.kind ?? 'road')) out.push({ id: r.id, name: r.name, kind: r.kind ?? 'road' });
      if (o?.children?.length) walk(o.children);
    }
  };
  walk(scene?.objects);
  return out;
}

export const cityTrafficMethods = {
  async getCityLife() {
    const L = readCityLife(this.ed.ctx.scene);
    if (!L) return { city: null, note: 'No city in this place (its `city`: a baked city, FEAT-269).' };
    return L;
  },
};

export const cityTrafficPlans = {
  setRoadTraffic(a, T) {
    const roads = sceneRoads(T.scene);
    const pick = a.route != null ? roads.filter((r) => r.id === a.route || r.name === a.route) : a.match ? roads.filter((r) => String(r.name ?? '').toLowerCase().includes(String(a.match).toLowerCase())) : [];
    if (!pick.length) throw new Error(`No road ${a.route != null ? `“${a.route}”` : a.match ? `named with “${a.match}”` : '(route or match)'}: ${roads.slice(0, 12).map((r) => r.name ?? r.id).join(', ') || 'none in this place'}.`);
    if (a.density == null && a.on == null && !a.reset) throw new Error('density, on or reset.');
    for (const r of pick) writeRoadTraffic(T.scene, r.id, { ...(a.density != null ? { scale: Math.max(0, Math.min(SCALE_MAX, +a.density)) } : {}), ...(a.on != null ? { on: !!a.on } : {}), ...(a.reset ? { reset: true } : {}) });
    const now = pick.map((r) => ({ route: r.id, name: r.name, ...(({ scale, on, default: d }) => ({ density: scale, on, default: d }))(readRoadTraffic(T.scene, r.id)) }));
    const said = a.reset ? 'its kind’s default' : [a.density != null ? `density × ${now[0].density}` : '', a.on != null ? (a.on ? 'on' : 'off') : ''].filter(Boolean).join(', ');
    return { summary: `Traffic on ${pick.length === 1 ? `“${pick[0].name ?? pick[0].id}”` : `${pick.length} roads (${pick.map((r) => r.name ?? r.id).slice(0, 4).join(', ')}${pick.length > 4 ? '…' : ''})`}: ${said}`, result: { roads: now } };
  },
  setCityLife(a, T) {
    const patch = {};
    if ('flowNear' in a) patch.flowNear = a.flowNear || null; // (0 or null: the default)
    if (a.timetable != null) patch.timetable = !!a.timetable;
    if (a.every != null || a.first != null || a.last != null) patch.buses = { every: a.every, first: a.first, last: a.last };
    if (!Object.keys(patch).length) throw new Error('flowNear, every, first, last or timetable.');
    const L = writeCityLife(T.scene, patch);
    if (!L) throw new Error('No city in this place (its `city`: a baked city).');
    const B = L.buses;
    return { summary: `The city: its cars as flow beyond ${L.flowNear} m${L.flowNearDefault ? ' (the default)' : ''}; ${B?.on ? `a bus every ${B.every} min, ${B.first}–${B.last}` : B ? 'its buses on no timetable' : 'no buses'}`, result: L };
  },
};

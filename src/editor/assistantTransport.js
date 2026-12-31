/**
 * The assistant's transport tools (FEAT-238 RT4, FEAT-236 SR3; editor/assistantApi.js mixes them in,
 * editor/assistantTools.js lists TRANSPORT_TOOLS in its 'transport' group): lay a route of any kind (a road, a railway,
 * a sea or an air route) with named stations on it, make a line through stations with its timetable, list the
 * network, read a station's departures. The edits are previewed and applied as one undo step of the scene, as every
 * edit is; the route goes into the terrain's brush layer (world/gen/terrain/terrainLayer.js applyRoute), the line into
 * scene.transport (world/transport/routes/schedule.js), and the world is built again so the service runs it in Play.
 *
 * A sea route's points are snapped into water deep enough for a motor launch (world/transport/sea/drawnRoute.js, as
 * the ⛴ Sea route tool does); where a stretch still crosses land or shallows the result says so (a boat goes round by
 * the planner's way). Airports are stations of kind airport on an air route (their layouts: WP-RT5).
 */
import { decodeLayer, ROUTE_DEFAULTS } from '../world/gen/terrain/terrainLayer.js';
import { sceneTransitRoutes } from '../world/transport/routes/transitRoutes.js';
import { nearestOn, stationsOf, stopId, normalizeStop, kindsOfMode, polyline, MODE_OF_KIND, STOP_KINDS, VEHICLE_KINDS } from '../world/transport/routes/routes.js';
import { normalizeSceneTransport, toSeconds, hhmm, DAY_KINDS, PATTERNS, DAY } from '../world/transport/routes/schedule.js';
import { networkOf, previewService, departures, liveCounts, stationIdOf } from '../world/transport/routes/routing.js';
import { yearSeconds } from '../sim/clock.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });
const POINT = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z] m' };
const ROUTE_KINDS = ['road', 'railway', 'sea', 'air'];

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const TRANSPORT_TOOLS = [
  { name: 'layRoute', kind: 'edit', title: 'Lay a route', description: 'A road, railway, sea or air route on the terrain, with named stations snapped to it. Same name: laid again.', input: obj({ kind: str('Kind.', { enum: ROUTE_KINDS }), name: str('Name.'), points: { type: 'array', items: POINT, minItems: 2, description: 'Its line (world).' }, stations: { type: 'array', items: obj({ name: str('Name.'), at: POINT, kind: str('Kind [the mode’s].', { enum: Object.keys(STOP_KINDS) }), dwell: num('Least stop (s).') }, ['name', 'at']), description: 'Stations.' }, loop: { type: 'boolean', description: 'A loop.' }, altitude: num('Air: height (m).'), id: { type: 'integer', minimum: 0, description: 'Terrain id.' } }, ['kind', 'points']) },
  { name: 'makeLine', kind: 'edit', title: 'Make a line', description: 'A line through stations (ids or names, in order) with its timetable. Same name: replaced.', input: obj({ name: str('Name.'), stations: { type: 'array', items: { type: 'string' }, minItems: 2, description: 'Stations.' }, vehicle: str('Vehicle [the mode’s].', { enum: Object.keys(VEHICLE_KINDS) }), every: num('Minutes [10].'), first: str('hh:mm [06:00].'), last: str('hh:mm [22:00].'), times: { type: 'array', items: { type: 'string' }, description: 'Or these hh:mm.' }, days: str('[daily].', { enum: DAY_KINDS }), pattern: str('[there-and-back].', { enum: PATTERNS }), demand: num('Passengers/h a station.') }, ['stations']) },
  { name: 'listTransport', kind: 'read', title: 'Routes, stations, lines', description: 'Routes and their stations, lines and their timetables; in Play live counts.', input: obj() },
  { name: 'getDepartures', kind: 'read', title: 'Departures', description: 'A station’s next departures (line, to, time, delay min); live in Play.', input: obj({ station: str('Id or name [the first].'), time: str('hh:mm [now].'), n: num('How many [6].') }) },
];
export const TRANSPORT_TOOL_NAMES = TRANSPORT_TOOLS.map((t) => t.name);

/** Every stop id of a scene's terrains (a new station's kept unique in the scene). */
function takenIds(scene) {
  const out = new Set();
  for (const o of scene?.objects ?? []) {
    if (o?.type !== 'terrain' || !o.params?.layer) continue;
    for (const r of decodeLayer(o.params.layer)?.routes ?? []) for (const q of r.stops ?? []) out.add(q.id);
  }
  return out;
}
/** The scene's routes in the world's frame (world/transport/routes/transitRoutes.js), from the scene's own objects (a world of places: all its places'). */
const sceneRoutes = (scene) => sceneTransitRoutes(scene);

/** The editor's running service (Play), or null. */
function liveService(api) {
  const C = api.ed.ctx;
  return C.state?.running ? C.sim?.world?.transit?.svc ?? null : null;
}
/** The clock now (s), from the weather's day and time of day. */
function clockNow(api) {
  const W = api.ed.ctx.weather?.();
  return yearSeconds(W) ?? 8 * 3600;
}

export const transportMethods = {
  async listTransport() {
    const S = this.ed.ctx.scene;
    const N = networkOf(sceneRoutes(S), S?.transport);
    const live = liveService(this);
    return {
      routes: N.routes.map((r) => ({ id: r.id, name: r.name, kind: r.kind, length: r.length, ...(r.loop ? { loop: true } : {}), stations: r.stations.map((q) => `${q.name} [${q.id}]`) })),
      lines: N.lines.map((l) => ({ id: l.id, name: l.name, vehicle: l.vehicle, pattern: l.pattern, stations: l.stations, timetable: l.timetable, ...(l.missing.length ? { missing: l.missing } : {}) })),
      ...(live ? { live: liveCounts(live) } : {}),
      ...(N.routes.length ? {} : { note: 'No route yet: layRoute lays one with its stations.' }),
    };
  },
  async getDepartures(a = {}) {
    const S = this.ed.ctx.scene;
    const live = a.time ? null : liveService(this);
    let svc = live;
    let t = live?.t;
    if (!svc) {
      const now = clockNow(this);
      const tod = a.time != null ? toSeconds(a.time) : null;
      if (a.time != null && tod == null) throw new Error('time as hh:mm.');
      t = tod != null ? Math.floor(now / DAY) * DAY + tod : now;
      svc = previewService(sceneRoutes(S), S?.transport, t, this.ed.ctx.weather?.()?.year ?? 2026);
    }
    if (!svc.stations.size) return { departures: [], note: 'No station yet: layRoute puts them on a route.' };
    const id = a.station == null ? svc.stations.keys().next().value : stationIdOf(svc, a.station);
    if (!id) throw new Error(`No station "${a.station}" (listTransport lists them).`);
    const { stop } = svc.stations.get(id);
    const n = Math.max(1, Math.min(20, Math.round(a.n ?? 6)));
    return { station: stop.name, id, at: hhmm(t), live: !!live, departures: departures(svc, id, t, n) };
  },
};

export const transportPlans = {
  async layRoute(a, T) {
    const terrain = this.terrainIn(T.scene, a.id);
    const node = terrain.node;
    const kind = ROUTE_KINDS.includes(a.kind) ? a.kind : 'road';
    const mode = MODE_OF_KIND[kind];
    let P = (a.points ?? []).map(([x, z]) => this.toTerrain(node, x, z));
    if (P.length < 2) throw new Error('At least two points.');
    const notes = [];
    if (kind === 'sea') {
      // (each point into water deep enough for a motor launch, as the ⛴ Sea route tool snaps a click)
      const [{ terrainField }, { MODELS, resolveParams }, { groundSampler, waterSampler }, { snapToWater, checkSeaLine, needDepth, SEA_VESSELS }] = await Promise.all([import('../world/gen/terrain/terrain.js'), import('../models/index.js'), import('./terrainMode.js'), import('../world/transport/sea/drawnRoute.js')]);
      const p = resolveParams(MODELS.terrain, node.params);
      const F = terrainField(p, this.ed.ctx.sim?.world?.h ?? this.ed.ctx.scene.world?.h ?? 0.2);
      const ground = groundSampler(F), water = waterSampler(F, p);
      const depthAt = (x, z) => water(x, z) - ground(x, z);
      const need = needDepth(SEA_VESSELS.motor.draught);
      P = P.map((q) => {
        const s = snapToWater(q, depthAt, need);
        if (s.moved) notes.push(`a point moved ${s.moved} m off the shallows`);
        if (!s.ok) notes.push(`no water deep enough near [${q.join(', ')}]`);
        return s.p;
      });
      const c = checkSeaLine(P, depthAt, { need, loop: !!a.loop });
      if (!c.ok) notes.push(`${c.pieces.filter((q) => !q.ok).length} stretch(es) over land or shallows: a boat goes round them`);
    }
    // (its line as it will be kept, for the stations' places along it)
    const line = { kind, mode, points: P, loop: !!a.loop };
    const taken = takenIds(T.scene);
    const name = String(a.name ?? '').trim() || undefined;
    // (laid again: its stations of the same names keep their ids, so the lines through them still find them)
    const old = name ? (decodeLayer(node.params?.layer)?.routes ?? []).find((q) => q.name === name) : null;
    const oldId = new Map((old?.stops ?? []).map((q) => [q.name, q.id]));
    const stops = (a.stations ?? []).map((q, k) => {
      const [x, z] = this.toTerrain(node, q.at[0], q.at[1]);
      const at = nearestOn(line, x, z);
      if (at.d > 60) notes.push(`${q.name} is ${Math.round(at.d)} m from the line: put on it`);
      const half = ROUTE_DEFAULTS[kind].width / 2 + 3;
      const stop = normalizeStop({ name: q.name, kind: q.kind, s: at.s, lat: Math.max(-half, Math.min(half, at.lat)), platforms: q.platforms, dwell: q.dwell }, k, line);
      stop.id = oldId.get(stop.name) ?? stopId(stop.name, taken);
      taken.add(stop.id);
      return stop;
    });
    await this.strokeOn(node, { tool: 'route', kind, points: P, name, ...(a.loop != null ? { loop: !!a.loop } : {}), ...(a.altitude != null ? { altitude: a.altitude } : {}), ...(stops.length ? { stops } : {}), base: node.params?.base ?? 1 });
    const routes = decodeLayer(node.params.layer)?.routes ?? [];
    const r = (name && routes.find((q) => q.name === name && q.kind === kind)) || routes[routes.length - 1];
    const L = Math.round(polyline(r).length);
    const st = r.stops ?? [];
    return {
      summary: `${kind[0].toUpperCase() + kind.slice(1)} route “${r.name}” on terrain ${terrain.k}: ${L} m${r.loop ? ', a loop' : ''}${st.length ? `; stations ${st.map((q) => q.name).join(', ')}` : ''}${notes.length ? ` (${notes.join('; ')})` : ''}`,
      ghost: { rings: (a.stations ?? []).map((q) => [q.at[0], q.at[1], 4]) },
      select: node,
      result: { terrainId: terrain.k, route: r.id, name: r.name, length: L, stations: st.map((q) => ({ id: q.id, name: q.name, kind: q.kind, s: q.s })), ...(notes.length ? { notes } : {}) },
    };
  },
  async makeLine(a, T) {
    const st = stationsOf(sceneRoutes(T.scene));
    const byName = (key) => {
      if (st.has(key)) return key;
      const k = String(key).trim().toLowerCase();
      for (const [id, { stop }] of st) if (stop.name.toLowerCase() === k) return id;
      return null;
    };
    const ids = a.stations.map(byName);
    const bad = a.stations.filter((_, k) => !ids[k]);
    if (bad.length) throw new Error(`No station ${bad.map((q) => `"${q}"`).join(', ')} (listTransport lists them; layRoute puts them on a route).`);
    const modes = [...new Set(ids.map((id) => { const r = st.get(id).route; return r.mode ?? MODE_OF_KIND[r.kind]; }))];
    if (modes.length > 1) throw new Error(`Those stations are on routes of different kinds (${modes.join(', ')}): a line runs on one.`);
    const mode = modes[0];
    const kinds = kindsOfMode(mode);
    if (a.vehicle && !kinds.includes(a.vehicle)) throw new Error(`A ${a.vehicle} does not run on a ${mode} route: ${kinds.join(', ')}.`);
    const name = String(a.name ?? '').trim() || `${st.get(ids[0]).stop.name} – ${st.get(ids[ids.length - 1]).stop.name}`;
    const schedule = a.times?.length ? { days: a.days ?? 'daily', times: a.times } : { days: a.days ?? 'daily', every: a.every ?? 10, first: a.first ?? '06:00', last: a.last ?? '22:00' };
    for (const t of [schedule.first, schedule.last, ...(schedule.times ?? [])]) if (t != null && toSeconds(t) == null) throw new Error(`"${t}" is not a time (hh:mm).`);
    const Tn = normalizeSceneTransport(T.scene.transport);
    const was = Tn.lines.find((l) => l.name === name);
    const line = { ...(was ? { id: was.id } : {}), name, mode, vehicle: { kind: a.vehicle ?? kinds[0] }, stops: ids, pattern: a.pattern ?? 'there-and-back', schedules: [schedule], fleet: 0, demand: a.demand ?? 30 };
    T.scene.transport = normalizeSceneTransport({ ...Tn, lines: was ? Tn.lines.map((l) => (l === was ? line : l)) : [...Tn.lines, line] });
    const made = T.scene.transport.lines.find((l) => l.name === name);
    const when = schedule.times ? schedule.times.join(' ') : `every ${made.schedules[0]?.every} min ${made.schedules[0]?.first}–${made.schedules[0]?.last}`;
    return {
      summary: `${was ? 'Line replaced' : 'A new line'} “${name}”: ${ids.map((id) => st.get(id).stop.name).join(' → ')}, ${made.vehicle.kind}, ${when} (${schedule.days}, ${made.pattern})`,
      result: { line: made.id, name, stations: ids, vehicle: made.vehicle.kind },
    };
  },
};

/**
 * Stations on a moving object (PLAN3 GO, FEAT-190): a vehicle or an object names the places its
 * people stand to work it, in its own frame (its layout's, or its rig's pivots), and a group's
 * formation slot can be one of them (`station:<id>`): its member is posed and kept there in the
 * object's frame, so he goes where she goes and heels as she heels. Pure logic, no three.js.
 *
 * A station: { id, at: [x, y, z] (the object's frame), facing: [x, 0, z], kind, role?, of? }.
 * Where they come from (stationsOf, first found):
 *   obj.stationList()        a list the object makes itself
 *   obj.stations             a list or { id: { at, facing|face } } (a sub's layout's stations)
 *   a provider               registerStations(test, list): the frigate's (src/vehicles/water/shipStations.js:
 *                            her guns' crews, braces and lines, capstan bars, yards, helm, anchors),
 *                            the sub's (src/ai/crews/subCrew.js: each man's home below)
 *   obj.pivots               { name: { at, facing? } }: a rig's pivots, each a station 'pivot.<name>'
 * cached on the object (obj._stations) once made.
 *
 *   stationsOf(obj)                 Map id → station
 *   stationAt(obj, id)              one (null: none of that id)
 *   matchStations(obj, pattern)     the ids a pattern names ('gun.*.captain', 'brace.*': * any run of
 *                                   characters but a dot, ** any at all), in the object's order
 *   isStationSlot(s), stationIdOf(s)   a formation slot 'station:<id>' and its id
 *   slotStations(slots, obj, n)     the n members' stations from a group's slots (the patterns
 *                                   expanded, in order; dealt round when fewer than the members)
 *   stationWorld(obj, id)           where it is in the world now: { p, facing } (obj.toWorld; its
 *                                   facing turned by the object's heading and heel)
 *   holdStation(m, obj, dt, o)      a member kept at his station in the object's frame (m.p, m.yaw
 *                                   in her frame; walking back to it at o.speed if he was moved off)
 *   memberWorld(m, obj)             a member's place in the world (his p in her frame, through hers)
 */

export const STATION_PREFIX = 'station:';
export const isStationSlot = (s) => typeof s === 'string' && s.startsWith(STATION_PREFIX) && s.length > STATION_PREFIX.length;
export const stationIdOf = (s) => (isStationSlot(s) ? s.slice(STATION_PREFIX.length) : null);

const PROVIDERS = [];
/** A provider of stations: test(obj) says it knows this kind of object, list(obj) gives its stations. */
export function registerStations(test, list) {
  if (!PROVIDERS.some((P) => P.test === test)) PROVIDERS.push({ test, list });
}

const r3 = (x) => Math.round(x * 1000) / 1000;
const flatDir = (f) => {
  const x = +f?.[0] || 0, z = +f?.[2] || 0;
  const l = Math.hypot(x, z);
  return l > 1e-9 ? [r3(x / l), 0, r3(z / l)] : [1, 0, 0];
};
/** A station made sound: its id, its point, its facing (flat), what it is. */
export function station(id, at, facing, extra = {}) {
  return { id: String(id), at: [r3(+at[0] || 0), r3(+at[1] || 0), r3(+at[2] || 0)], facing: flatDir(facing), kind: extra.kind ?? 'stand', ...extra };
}

function listOf(obj) {
  if (!obj) return [];
  if (typeof obj.stationList === 'function') return obj.stationList();
  const S = obj.stations;
  if (Array.isArray(S)) return S;
  for (const P of PROVIDERS) if (P.test(obj)) return P.list(obj);
  if (S && typeof S === 'object') return Object.entries(S).filter(([, q]) => Array.isArray(q?.at)).map(([id, q]) => station(id, q.at, q.facing ?? q.face, { kind: q.kind ?? 'stand' }));
  return [];
}

/** The object's stations: Map id → station (made once, kept on it). */
export function stationsOf(obj) {
  if (!obj) return new Map();
  if (obj._stations) return obj._stations;
  const M = new Map();
  for (const q of listOf(obj)) if (q && Array.isArray(q.at) && !M.has(q.id)) M.set(q.id, q.facing && q.kind ? q : station(q.id, q.at, q.facing ?? q.face, q));
  // (a rig's pivots: each a station of its own, where a hand works it)
  for (const [name, P] of Object.entries(obj.pivots ?? {})) if (Array.isArray(P?.at) && !M.has(`pivot.${name}`)) M.set(`pivot.${name}`, station(`pivot.${name}`, P.at, P.facing ?? [1, 0, 0], { kind: 'pivot', pivot: name }));
  try {
    Object.defineProperty(obj, '_stations', { value: M, enumerable: false, configurable: true, writable: true });
  } catch {
    /* (a frozen object: made again next time) */
  }
  return M;
}
export const stationAt = (obj, id) => stationsOf(obj).get(id) ?? null;

const patternRe = new Map();
function reOf(pattern) {
  let re = patternRe.get(pattern);
  if (!re) {
    const src = String(pattern).split('**').map((part) => part.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^.]*')).join('.*');
    re = new RegExp(`^${src}$`);
    patternRe.set(pattern, re);
  }
  return re;
}
/** The ids of the object's stations a pattern names (a plain id: itself, if she has it). */
export function matchStations(obj, pattern) {
  const S = stationsOf(obj);
  const p = stationIdOf(pattern) ?? String(pattern ?? '');
  if (!p.includes('*')) return S.has(p) ? [p] : [];
  const re = reOf(p);
  return [...S.keys()].filter((id) => re.test(id));
}

/** The members' stations from a group's slots ('station:<id>' or patterns; other slots skipped): n ids (null where none). */
export function slotStations(slots, obj, n) {
  const ids = [];
  for (const s of slots ?? []) {
    if (!isStationSlot(s)) continue;
    for (const id of matchStations(obj, s)) if (!ids.includes(id)) ids.push(id);
  }
  return Array.from({ length: n }, (_, k) => (ids.length ? ids[k % ids.length] : null));
}

/** A point of the object's frame in the world (an object with no frame: as it is). */
export const toObjectWorld = (obj, p) => (typeof obj?.toWorld === 'function' ? obj.toWorld(p) : p.slice());

/** Where a station is in the world now: { p, facing } (its facing through the object's turn and heel, flattened). */
export function stationWorld(obj, id) {
  const q = stationAt(obj, id);
  if (!q) return null;
  const p = toObjectWorld(obj, q.at);
  const f = toObjectWorld(obj, [q.at[0] + q.facing[0], q.at[1], q.at[2] + q.facing[2]]);
  return { p, facing: flatDir([f[0] - p[0], 0, f[2] - p[2]]), station: q };
}

/** A member's place in the world: his p in the object's frame through it. */
export const memberWorld = (m, obj) => toObjectWorld(obj, m.p);

/**
 * A member kept at his station (m.station) in the object's frame: walked back to it (o.speed m/s,
 * along the deck) if he was moved off it, then stood there facing its way. Returns true when he is
 * at it. His yaw as the crew's figures take it (o.yawOf(facing); default atan2(x, z)).
 */
export function holdStation(m, obj, dt, o = {}) {
  const q = m.station ? stationAt(obj, m.station) : null;
  if (!q) return false;
  const speed = o.speed ?? 1.3;
  const near = o.near ?? 0.05;
  const dx = q.at[0] - m.p[0], dy = q.at[1] - m.p[1], dz = q.at[2] - m.p[2];
  const d = Math.hypot(dx, dy, dz);
  const yawOf = o.yawOf ?? ((f) => Math.atan2(f[0], f[2]));
  if (d <= near || d <= speed * dt) {
    m.p = q.at.slice();
    m.yaw = yawOf(q.facing);
    return true;
  }
  const k = (speed * dt) / d;
  m.p = [m.p[0] + dx * k, m.p[1] + dy * k, m.p[2] + dz * k];
  if (Math.abs(dx) + Math.abs(dz) > 1e-6) m.yaw = yawOf([dx, 0, dz]);
  return false;
}

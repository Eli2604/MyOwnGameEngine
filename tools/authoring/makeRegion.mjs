/**
 * The region scene (FEAT-272, WP-REGION; the user, 2026-12-24: "a scene with a terrain with several airports, which
 * are linked to each other ... merged with the city, as at those airports there will be cities with streets, and bus
 * stations, trains between them and a port. So all in one scene"): public/examples/scenes/region written once from
 * its design (src/files/rules/region.json), so nothing is generated when it opens.
 *
 *   node tools/authoring/makeRegion.mjs
 *
 * A world of places along a coast, three clusters side by side (x east, z south, the sea to the south):
 *  - each city a place of its own: the city generator run once and baked (src/world/gen/city/cityMake.js bakeCity,
 *    cityBake.js: its ground a terrain with its streets and railway as routes, its blocks as areas, its buildings placed
 *    objects with their insides); its building files written first if the library has not got them (makeCity.mjs
 *    writeSets); a bus stop on the avenue nearest its middle;
 *  - over each city its airport, a place of its own: a terrain with a procedural airport converted into objects
 *    (src/world/gen/airport/airportConvert.js: its runway, taxiways and apron paved, the library's terminal and parking
 *    tower, the landside road with its bus stop, the rail link with its station); its travellers' points (the zone's
 *    `travellers`: src/world/life/travellers.js) from the terminal's and the tower's entries, in the place's frame;
 *  - the country between the cities, and the coast under them (the land, then the sea; a port at the coastal ones);
 *  - the links: one air route, the airway, over the three airports (each its stop, the converted layout), the railways
 *    and roads between the cities and to the airports and ports (each cut where it crosses from one place into the next,
 *    each piece a route of that place's terrain; in a city only its record, its streets are not painted over), one sea
 *    lane along the coast with the ports on it;
 *  - the lines on them, `scene.transport` (flights, trains, buses, the ferry), run by the service in every place
 *    (world/transport/routes/transitRoutes.js placesTransitRoutes: a station in one place, the next in another).
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import RULES from '../../src/files/rules/region.json' with { type: 'json' };
import AIR from '../../src/files/rules/airports.json' with { type: 'json' };
import { cityPlace } from '../../src/world/gen/city/cityPlace.js';
import { bakeCity } from '../../src/world/gen/city/cityMake.js';
import { cityBuildingsOf } from '../../src/world/gen/city/cityFiles.js';
import { cityBuildingFileId, cityFabric } from '../../src/world/gen/city/cityBuildingDesign.js';
import { emptyLayer, encodeLayer, layerFor, applyRoute, normalizeRoute } from '../../src/world/gen/terrain/terrainLayer.js';
import { convertAirport } from '../../src/world/gen/airport/airportConvert.js';
import { airportLayout } from '../../src/world/transport/air/layout.js';
import { nearestOn, pointAt } from '../../src/world/transport/routes/routes.js';
import { writeSets } from './makeCity.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const DIR = join(ROOT, 'public', 'examples', 'scenes', 'region');
const R = RULES;
const P = R.pitch;
const r2 = (v) => Math.round(v * 100) / 100;
const flat = () => 0;
const entryOf = async (id) => JSON.parse(await readFile(join(ROOT, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'), 'utf8'));

const zones = {};
/** The outdoor places: { key, rect: [x0, z0, x1, z1] (world), kind, terrain (its object), origin }. */
const places = [];
const terrainOf = (key) => zones[key].objects.find((o) => o.type === 'terrain');
/** A place's terrain's centre in the world. */
const centreOf = (pl) => [pl.origin[0] + pl.terrain.x, pl.origin[2] + pl.terrain.z];
const ground = R.ground;

function place(key, { name, label, origin, size, h, ground: g = 'grass', view, proxy, objects, extra = {} }) {
  zones[key] = { name, label, group: 'region', origin, world: { size, h, ground: g }, view, proxy, ...extra, objects };
  const pl = { key, rect: [origin[0], origin[2], origin[0] + size[0], origin[2] + size[2]], origin, terrain: objects.find((o) => o.type === 'terrain') };
  places.push(pl);
  return pl;
}
const plainTerrain = (name, w, d, more = {}) => ({ type: 'terrain', x: w / 2, z: d / 2, params: { name, width: w, depth: d, base: ground.base, surface: ground.surface, moisture: ground.moisture, areas: [], ...more } });

/* ------------------------------------------------------------------ the cities */
const cities = [];
async function makeCities() {
  for (const [i, C] of R.cities.entries()) {
    const S = C.size;
    const cx = i * P + R.airport.at[0];
    const origin = [cx - S / 2, 0, R.rows.city[0]];
    const streets = { seed: C.seed, width: S, depth: S, rail: C.rail, station: C.station, ...(C.centre ? { centreX: C.centre[0], centreZ: C.centre[1] } : {}) };
    const zd = {
      name: C.name, label: C.name, group: 'region', origin, world: { size: [S, 30, S], h: R.voxel.city, ground: 'soil' },
      view: { camera: [S / 2, 140, S + 120], walk: true }, proxy: { color: '#9a8f80', height: 18, fill: 0.6 }, station: C.station,
      city: { seed: C.seed, residents: C.residents, cars: C.cars, buses: { ...R.buses }, insides: C.insides },
      objects: [{ type: 'cityStreets', params: streets, x: S / 2, z: S / 2 }],
    };
    // (its buildings' files first: the generator's plan of each, as cityOfZone lays it out; the library's kept)
    const built = cityPlace({ seed: C.seed, size: [S, S], origin, h: R.voxel.city, keyPrefix: C.insides, rail: { from: C.rail, name: C.station }, ...(C.centre ? { centre: C.centre } : {}) });
    const sets = new Map();
    for (const p of cityBuildingsOf(built.objects)) {
      const id = cityBuildingFileId(p);
      if (!sets.has(id)) sets.set(id, cityFabric(p));
    }
    const { written } = await writeSets(sets, { only: true });
    if (written.size) console.log(`${C.name}: ${written.size} building files written`);
    const { zone, interiors } = bakeCity(zd, C.key);
    zones[C.key] = zone;
    Object.assign(zones, interiors);
    const pl = { key: C.key, rect: [origin[0], origin[2], origin[0] + S, origin[2] + S], origin, terrain: zone.objects.find((o) => o.type === 'terrain' && o.baked === 'city'), city: true, C };
    places.push(pl);
    cities.push(pl);
    console.log(`${C.name}: ${zone.city.layout.buildings.length} buildings, ${Object.keys(interiors).length} insides`);
  }
}

/* ------------------------------------------------------------------ the airports */
const airports = [];
const AW = R.airport;
const awZ = R.rows.airport[0] + AW.at[1];
const xsA = R.cities.map((_, i) => i * P + AW.at[0]);
const airway = [[xsA[0] - AW.airway.beyond, awZ], [xsA[xsA.length - 1] + AW.airway.beyond, awZ]];
const stopOfAirport = (C) => `stop-${C.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-airport`;

async function makeAirports() {
  const term = await entryOf(AIR.convert.terminal.object);
  const tower = await entryOf(AIR.convert.parking.object);
  const depth = R.rows.airport[1] - R.rows.airport[0];
  for (const [i, C] of R.cities.entries()) {
    const key = `${C.key}Airport`;
    const origin = [i * P, 0, R.rows.airport[0]];
    const terrain = plainTerrain(`${C.name} Airport: the field`, P, depth);
    const pl = place(key, { name: `${C.name} Airport`, label: `${C.name} Airport`, origin, size: [P, R.height.airport, depth], h: R.voxel.airport, view: { camera: [AW.at[0] + 260, 90, depth + 120], walk: true }, proxy: { color: '#7d8a70', height: 4, fill: 0.3 }, objects: [terrain] });
    const tw = centreOf(pl);
    const local = ([x, z]) => [r2(x - tw[0]), r2(z - tw[1])];
    // the airport a stop on the airway (as it runs over this field), converted into objects here
    const id = stopOfAirport(C);
    const D = emptyLayer(terrain.params);
    applyRoute(D, { id: 'airway-here', name: AW.airway.name, kind: 'air', points: airway.map(local), altitude: AW.airway.altitude, stops: [{ id, name: C.name, kind: 'airport', s: xsA[i] - airway[0][0], lat: 0, platforms: AW.gates, dwell: AW.dwell, layout: { ...AW.layout } }] }, flat);
    terrain.params.layer = encodeLayer(D);
    const out = convertAirport(terrain, 'airway-here', id);
    if (!out) throw new Error(`${C.name}: the airport not converted`);
    const L = layerFor(out.terrain.params);
    const stop = L.routes.find((r) => r.id === 'airway-here').stops[0];
    L.routes = L.routes.filter((r) => r.id !== 'airway-here');
    terrain.params = { ...out.terrain.params, layer: encodeLayer(L) };
    pl.terrain = terrain;
    zones[key].objects.push(...out.objects);
    airports.push({ pl, C, stop, objects: out.objects, slug: id.replace(/^stop-/, ''), term, tower });
  }
  // the airway: one air route over the three, held by the middle field's terrain
  const mid = airports[Math.floor(airports.length / 2)].pl;
  const tw = centreOf(mid);
  const D = layerFor(mid.terrain.params);
  applyRoute(D, { id: 'coast-airway', name: AW.airway.name, kind: 'air', points: airway.map(([x, z]) => [r2(x - tw[0]), r2(z - tw[1])]), altitude: AW.airway.altitude, stops: airports.map((a) => a.stop) }, flat);
  mid.terrain.params.layer = encodeLayer(D);
}

/* ------------------------------------------------------------------ the country and the coast */
function makeCountry() {
  const [z0, z1] = R.rows.city;
  const xs = cities.map((c) => [c.rect[0], c.rect[2]]).sort((a, b) => a[0] - b[0]);
  const strips = [];
  let x = 0;
  for (const [a, b] of xs) {
    if (a > x) strips.push([x, z0, a, z1]);
    x = b;
  }
  if (x < R.cities.length * P) strips.push([x, z0, R.cities.length * P, z1]);
  // (under a city smaller than the row)
  for (const c of cities) if (c.rect[3] < z1) strips.push([c.rect[0], c.rect[3], c.rect[2], z1]);
  strips.forEach(([a, b, c, d], k) => {
    const w = c - a, dd = d - b;
    place(`country${k + 1}`, { name: `The country ${k + 1}`, label: `Country ${k + 1}`, origin: [a, 0, b], size: [w, R.height.country, dd], h: R.voxel.country, view: { camera: [w / 2, 60, dd + 80], walk: true }, proxy: { color: '#7f9a62', height: 2, fill: 0.2 }, objects: [plainTerrain(`The country ${k + 1}`, w, dd)] });
  });
}

const coastal = [];
function makeCoast() {
  const K = R.coast;
  const [z0, z1] = R.rows.coast;
  const d = z1 - z0;
  for (const [i, C] of R.cities.entries()) {
    const key = `${C.key}Coast`;
    const t = plainTerrain(`${C.name}: the coast`, P, d, {
      base: K.base, sea: true, level: K.sea.level, tideRange: 1,
      areas: [{ name: 'The sea', shape: 'rectangle', x: 0, z: (K.land - d / 2 + d / 2 + 20) / 2, width: P + 40, depth: d / 2 + 20 - (K.land - d / 2), height: K.sea.depth, slope: K.sea.slope, profile: 'linear', surface: 'sand' }],
    });
    const pl = place(key, { name: `${C.name}: the coast`, label: `${C.name} coast${C.coastal ? ' (harbour)' : ''}`, origin: [i * P, K.origin, z0], size: [P, R.height.coast, d], h: R.voxel.coast, view: { camera: [AW.at[0], 60, d], walk: true }, proxy: { color: '#c9b98a', height: 2, fill: 0.2, sea: 6 }, objects: [t] });
    if (C.coastal) coastal.push({ pl, C, x: i * P + AW.at[0] });
  }
  // the sea lane: one sea route along the coast, a port at each coastal city, held by the middle coast's terrain
  const zs = z0 + K.land + K.route.offset;
  const lane = [[-K.route.beyond, zs], [R.cities.length * P + K.route.beyond, zs]];
  const mid = places.find((q) => q.key === `${R.cities[Math.floor(R.cities.length / 2)].key}Coast`);
  const tw = centreOf(mid);
  const D = layerFor(mid.terrain.params);
  applyRoute(D, { id: 'coast-sea-lane', name: K.route.name, kind: 'sea', points: lane.map(([x, z]) => [r2(x - tw[0]), r2(z - tw[1])]), stops: coastal.map(({ C, x }) => ({ id: `stop-${C.key}-port`, name: `${C.name} Harbour`, kind: 'port', s: x - lane[0][0], lat: 0, platforms: K.port.berths, dwell: K.port.dwell })) }, flat);
  mid.terrain.params.layer = encodeLayer(D);
}

/* ------------------------------------------------------------------ the anchors and the links */
/** A place's routes in the world's frame. */
function worldRoutes(pl) {
  const [ox, oz] = centreOf(pl);
  return (pl.terrain.params.layer?.routes ?? []).map((r) => ({ ...r, points: r.points.map(([x, z]) => [x + ox, z + oz]) }));
}
const cityOf = (key) => cities.find((c) => c.key === key);
const airportOf = (key) => airports.find((a) => a.C.key === key);
const nearestOnRoutes = (routes, [x, z]) => {
  let best = null;
  for (const r of routes) {
    const q = nearestOn(r, x, z);
    if (!best || q.d < best.d) best = { ...q, r };
  }
  const p = pointAt(best.r, best.s);
  return [r2(p.x), r2(p.z)];
};
const streetsOf = (c) => worldRoutes(c).filter((r) => r.kind === 'road');
const trackOf = (c) => worldRoutes(c).find((r) => r.id === `${c.key}-rail-A`);
const endOf = (route, side) => (side === 'east' ? (route.points[0][0] > route.points[route.points.length - 1][0] ? route.points[0] : route.points[route.points.length - 1]) : route.points[0][0] < route.points[route.points.length - 1][0] ? route.points[0] : route.points[route.points.length - 1]);

function anchor(a, other = null) {
  if (typeof a === 'object' && a.nearest) {
    const [key, what] = a.nearest.split(':');
    const c = cityOf(key);
    return nearestOnRoutes(what === 'track' ? [trackOf(c)] : streetsOf(c), other);
  }
  const [key, what, side] = a.split(':');
  const c = cityOf(key);
  if (what === 'trackEnd') {
    // (the track's end at the city's edge: the one the line comes in at)
    const P0 = trackOf(c).points;
    return P0[P0.length - 1].slice();
  }
  if (what === 'street') {
    const [x0, z0, x1, z1] = c.rect;
    const mid = { east: [x1, (z0 + z1) / 2], west: [x0, (z0 + z1) / 2], north: [(x0 + x1) / 2, z0], south: [(x0 + x1) / 2, z1] }[side];
    return nearestOnRoutes(streetsOf(c), mid);
  }
  if (what === 'quay') return [r2((c.rect[0] + c.rect[2]) / 2), R.rows.coast[0] + R.coast.land - 2];
  const A = airportOf(key);
  if (what === 'airportRoad' || what === 'airportRailEnd') {
    const id = `${A.slug}-${what === 'airportRoad' ? 'landside' : 'rail'}`;
    return endOf(worldRoutes(A.pl).find((r) => r.id === id), side).slice();
  }
  throw new Error(`no anchor ${a}`);
}

/** A link's line: from, the elbow (along x first, or z), to; its corners cut by the chamfer. */
function linkLine(A, B, elbow) {
  const pts = [A];
  if (elbow === 'x' && A[1] !== B[1] && A[0] !== B[0]) pts.push([B[0], A[1]]);
  if (elbow === 'z' && A[1] !== B[1] && A[0] !== B[0]) pts.push([A[0], B[1]]);
  pts.push(B);
  if (pts.length < 3) return pts;
  const [p, c, q] = pts;
  const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]), l2 = Math.hypot(q[0] - c[0], q[1] - c[1]);
  const r = Math.min(R.chamfer, l1 / 2, l2 / 2);
  const a = [r2(c[0] + ((p[0] - c[0]) / l1) * r), r2(c[1] + ((p[1] - c[1]) / l1) * r)];
  const b = [r2(c[0] + ((q[0] - c[0]) / l2) * r), r2(c[1] + ((q[1] - c[1]) / l2) * r)];
  return [p, a, b, q];
}
const placeAt = ([x, z]) => places.find((q) => x >= q.rect[0] - 1e-6 && x <= q.rect[2] + 1e-6 && z >= q.rect[1] - 1e-6 && z <= q.rect[3] + 1e-6) ?? null;

/** A line cut where it crosses from one place into the next: [{ pl, points }]. */
function cutByPlaces(pts) {
  const xs = new Set(), zs = new Set();
  for (const q of places) (xs.add(q.rect[0]), xs.add(q.rect[2]), zs.add(q.rect[1]), zs.add(q.rect[3]));
  const out = [];
  let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const ts = [0, 1];
    for (const x of xs) if ((a[0] - x) * (b[0] - x) < 0) ts.push((x - a[0]) / (b[0] - a[0]));
    for (const z of zs) if ((a[1] - z) * (b[1] - z) < 0) ts.push((z - a[1]) / (b[1] - a[1]));
    ts.sort((p, q) => p - q);
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - ts[k - 1] < 1e-9) continue;
      const at = (t) => [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];
      const p0 = at(ts[k - 1]), p1 = at(ts[k]);
      const pl = placeAt(at((ts[k - 1] + ts[k]) / 2));
      if (!pl) throw new Error(`a link off the places at ${p0}`);
      if (cur && cur.pl === pl) cur.points.push(p1);
      else out.push((cur = { pl, points: [p0, p1] }));
    }
  }
  return out;
}

function layLink(id, name, kind, pts) {
  const pieces = cutByPlaces(pts);
  const ids = [];
  pieces.forEach(({ pl, points }, k) => {
    const [ox, oz] = centreOf(pl);
    const S = kind === 'railway' ? R.rail : R.road;
    const rec = { id: pieces.length > 1 ? `${id}-${k + 1}` : id, name, kind, points: points.map(([x, z]) => [r2(x - ox), r2(z - oz)]), width: S.width, shoulder: S.shoulder, surface: S.surface, lanes: S.lanes, ...(kind === 'road' ? { traffic: { limit: S.limit } } : {}) };
    const D = layerFor(pl.terrain.params);
    // (in a city: its record only, its streets and blocks not painted over)
    if (pl.city) (D.routes ??= []).push(normalizeRoute(rec, D.routes.length));
    else applyRoute(D, rec, flat);
    pl.terrain.params.layer = encodeLayer(D);
    ids.push(rec.id);
  });
  return ids;
}

function makeLinks() {
  for (const L of R.links) {
    const A = anchor(L.from, null);
    const B = anchor(L.to, A);
    layLink(L.id, L.name, L.kind, linkLine(A, B, L.elbow));
  }
  // each city's bus stop: on the avenue nearest its middle
  for (const c of cities) {
    const S = c.C.size;
    const mid = c.C.centre ?? [S / 2, S / 2];
    const D = layerFor(c.terrain.params);
    const t = [mid[0] - S / 2, mid[1] - S / 2];
    let best = null;
    for (const r of D.routes) {
      if (r.kind !== 'road' || !/-avenue-/.test(r.id)) continue;
      const q = nearestOn(r, t[0], t[1]);
      if (!best || q.d < best.q.d) best = { r, q };
    }
    best.r.stops = [...(best.r.stops ?? []), { id: `stop-${c.key}-centre`, name: `${c.C.name} Centre`, kind: 'busStop', s: best.q.s, lat: 0, platforms: 2, dwell: 30 }];
    c.terrain.params.layer = encodeLayer(D);
  }
}

/* ------------------------------------------------------------------ the travellers' points */
function travellersOf(A) {
  const pl = A.pl;
  const [term, tower] = A.objects;
  // (the ground's top: the world's first voxel and the terrain's base over it, where the terminal stands: y auto)
  const y0 = R.voxel.airport + ground.base;
  /** A point of an object's entry in the place's frame (its rotation about y, as the voxelizer turns it). */
  const at = (o, [x, y, z]) => {
    const th = ((o.rotation ?? 0) * Math.PI) / 180;
    const c = Math.cos(th), s = Math.sin(th);
    return [r2(o.x + c * x + s * z), r2(y0 + y), r2(o.z - s * x + c * z)];
  };
  const TP = A.term.layout.points, TS = A.term.layout.spaces;
  const named = (re) => Object.entries(TP).filter(([k]) => re.test(k)).map(([, v]) => at(term, v.at));
  // the gates of the airport's layout (the service's) to the terminal's gate doors nearest them
  const route = { id: 'x', kind: 'air', mode: 'air', points: airway.map(([x, z]) => [x - pl.origin[0], z - pl.origin[2]]) };
  const AP = airportLayout(A.stop, route);
  const doors = named(/^gate\d+$/);
  const gates = {};
  for (const g of AP.gates) {
    const p = [g.at[0], y0, g.at[1]];
    gates[g.id] = doors.reduce((b, q) => (!b || Math.hypot(q[0] - p[0], q[2] - p[2]) < Math.hypot(b[0] - p[0], b[2] - p[2]) ? q : b), null);
  }
  const th = ((term.rotation ?? 0) * Math.PI) / 180;
  const out = [r2(Math.sin(th)), r2(Math.cos(th))];
  // the shops: their rooms' middles on the ground floor
  const shops = Object.values(TS).filter((q) => q.use === 'shop').map((q) => at(term, [(q.min[0] + q.max[0]) / 2, q.min[1], (q.min[2] + q.max[2]) / 2]));
  // the stops at the terminal
  const wr = worldRoutes(pl);
  const stopAt = (id) => {
    for (const r of wr) for (const q of r.stops ?? []) if (q.id === id) {
      const p = pointAt(r, q.s, (r.width ?? 4) / 2 + 2);
      return { station: id, at: [r2(p.x - pl.origin[0]), y0, r2(p.z - pl.origin[2])] };
    }
    return null;
  };
  // the tower: its way in, its decks' lifts, the ramps up to each deck, its bays
  const TL = A.tower.layout, C = AIR.travellers.car;
  const decks = Object.entries(TL.boxes).filter(([k]) => /^deck\d+$/.test(k)).map(([, b]) => b).sort((a, b) => a.storey - b.storey);
  const ramps = Object.entries(TL.boxes).filter(([k]) => /^ramp\d+$/.test(k)).map(([k, b]) => ({ n: +k.slice(4), b })).sort((a, b) => a.n - b.n);
  const up = [[]];
  let way = [];
  for (const { b } of ramps) {
    const zc = (b.min[2] + b.max[2]) / 2;
    way = [...way, at(tower, [b.max[0] - 1, b.min[1], zc]), at(tower, [b.min[0] + 1, b.max[1], zc])];
    up.push(way.slice());
  }
  const bays = [];
  decks.forEach((d, k) => {
    for (const z of C.rows) for (let x = C.x[0]; x <= C.x[1] + 1e-6; x += C.bay) bays.push({ deck: k, at: at(tower, [r2(x), d.min[1], z]) });
  });
  const entry = at(tower, TL.points.entry.at), exit = at(tower, TL.points.exit.at);
  // the landside road: its far end (towards the city's road) to the tower's way in, and back out
  const road = wr.find((r) => r.id === `${A.slug}-landside`);
  const local = ([x, z]) => [r2(x - pl.origin[0]), y0, r2(z - pl.origin[2])];
  const link = R.links.find((L) => L.kind === 'road' && L.from === `${A.C.key}:airportRoad:east`) ? 'east' : 'west';
  const far = local(endOf(road, link));
  const onRoad = (p) => {
    const q = nearestOn(road, p[0] + pl.origin[0], p[2] + pl.origin[2]);
    const pp = pointAt(road, q.s);
    return local([pp.x, pp.z]);
  };
  return {
    airport: A.stop.id, name: A.stop.name, seed: R.cities.indexOf(A.C) + 1,
    doors: named(/^door\d+$/), checkin: named(/^checkin\d+$/), security: named(/^security\d+$/), shops, gates, out,
    bus: stopAt(`stop-${A.slug}-bus`), rail: stopAt(`stop-${A.slug}-rail`),
    tower: { entry, exit, foot: at(tower, TL.points.pedestrians.at), lifts: decks.map((_, k) => at(tower, TL.points[`lift${k}`].at)), up, bays },
    road: { in: [far, onRoad(entry), entry], out: [exit, onRoad(exit), far] },
  };
}

/* ------------------------------------------------------------------ the scene */
function linesOf() {
  const station = (a) => {
    const [key, what] = a.split(':');
    const C = R.cities.find((c) => c.key === key);
    const slug = stopOfAirport(C).replace(/^stop-/, '');
    return { rail: `stop-${key}-station-A`, bus: `stop-${key}-centre`, airport: stopOfAirport(C), airportBus: `stop-${slug}-bus`, airportRail: `stop-${slug}-rail`, port: `stop-${key}-port` }[what];
  };
  return R.lines.map((l) => ({ id: l.id, name: l.name, mode: l.mode, vehicle: { kind: l.vehicle }, stops: l.stops.map((a) => ({ station: station(a) })), pattern: l.pattern, schedules: [{ days: 'daily', every: l.every, first: l.first, last: l.last }], demand: l.demand }));
}

await makeCities();
await makeAirports();
makeCountry();
makeCoast();
makeLinks();
for (const A of airports) zones[A.pl.key].travellers = travellersOf(A);

const NAME = 'The region: three cities, their airports, railways, roads and a coast';
const DESCRIPTION = 'A region along a coast (FEAT-272): Port City, Eastgate and Saltmere, each a city of streets, blocks and buildings with their insides, its residents, its cars and its hourly buses, a railway station on its north edge and a bus stop at its centre; over each its airport (converted into objects: the terminal with its check-in, security, a shopping mall and six gates, the parking tower, the paved runway, taxiways and apron, the landside road with its bus stop and the rail link with its station); the country between them, the coast below with a harbour at Port City and Saltmere. One airway runs over the three airports (RA 100 Port City – Saltmere and RA 200 Port City – Eastgate hourly, RA 7 a helicopter every two hours), the Coast Line and the Saltmere Line link the cities by train, two airport lines run to the airports by train, the X buses to the airports and between the cities along the coast roads, a ferry between the harbours. At the airports the travellers come by car (into the parking tower), bus and train, through the terminal to the gates and onto their flights, and the ones off the flights go out the other way. Each place is a place of its own (zoomed out, a box): you start over Port City Airport.';
const S = R.start;
const scene = {
  name: NAME, description: DESCRIPTION,
  weather: { ambient: 18, humidity: 0.6, windSpeed: 4, windDir: 250, rain: 0, sunshine: 0.7, clouds: 0.3, cloudKind: 'cumulus', season: 'summer', day: S.day, year: 2026, time: S.time, latitude: 51.5, clock: 'running', timeSpeed: 1 },
  timeScale: 1, walkKit: 'civilian', startZone: S.zone, places: true,
  transport: { lines: linesOf() },
  zones,
};
zones[S.zone].view = { camera: S.camera, target: S.target, walk: false };
// (the cities' insides once, in their buildings: the lifted copies left out, as files/sceneFile.js toSceneFile does; FEAT-220)
for (const [k, z] of Object.entries(zones)) if (z?.type === 'place') delete zones[k];
const file = { format: 'fireSim.scene', version: 1, id: 'region', name: NAME, description: DESCRIPTION, start: { as: 'environment' }, scene };
await mkdir(DIR, { recursive: true });
const text = JSON.stringify(file) + '\r\n';
await writeFile(join(DIR, 'region.scene.json'), text);
const project = { format: 'fireSim.project', version: 1, id: 'region', title: NAME, description: DESCRIPTION, category: 'The world', start: { scene: 'region.scene.json', as: 'environment' }, scenes: ['region.scene.json'], thumbnail: 'thumbnail.svg' };
await writeFile(join(DIR, 'project.json'), JSON.stringify(project, null, 1).replace(/\n/g, '\r\n') + '\r\n');
// (written whole: `node scripts/scenes.mjs vary region portCity` makes it a world on the Port city again, FEAT-493)
console.log(`region: ${Object.keys(zones).length} places (${places.length} outdoors), ${scene.transport.lines.length} lines; ${(Buffer.byteLength(text) / 1048576).toFixed(2)} MB`);

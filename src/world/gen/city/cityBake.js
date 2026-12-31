import RULES from '../../../files/rules/cityRules.json' with { type: 'json' };
import { emptyLayer, encodeLayer, applyRoute, surfaceId, vegId, BARE, polylineNearest } from '../terrain/terrainLayer.js';
import { newArea } from '../terrain/terrain.js';
import { ROADS } from './layout.js';
import { STATION } from '../../transport/rail/plan.js';
import { kindScale } from '../../transport/routes/flowSpec.js';
import { parkGround } from './parks.js';

/**
 * A city baked into its scene (FEAT-269, WP-CITY): what the city generator made (src/world/gen/city/cityMake.js
 * cityOfZone: its layout, its buildings, trees and insides) written as the scene's own data, the city's ground a
 * terrain (world/gen/terrain/terrain.js) with its streets and railway modelled on it, so the editor's terrain tools, the routing
 * pane and the route network see and edit them:
 *
 *   bakeCityZone(zone, B?) → the zone with its city streets object (library/models/cityStreets.json, which laid the city's level
 *                            from the layout) replaced, in its place, by a terrain (`baked: 'city'`):
 *                              - its ground: the city's level (`base`), a lawn; the rail trough `trough` m under it;
 *                              - its streets as road routes (one per straight line of a kind through its junctions:
 *                                its width, lanes, its traffic as the rules say, its limit the road's speed), their
 *                                pavements painted paving, the car parks asphalt, the park a lawn of grass with its
 *                                paths (a park's plan: its layout file's walks, pond, pitches, playground and squares,
 *                                ./parks.js parkGround, FEAT-479), the station's platforms and forecourt paved;
 *                              - its railway's two tracks as rail routes through the trough, the station a stop on each;
 *                              - its blocks as the terrain's areas (`block`: { id, district, use, buildings: [ids] },
 *                                no height of their own), its parks the same (`park`);
 *                            and the zone's `city.baked` (what made it: the seed and the streets' params, to bake it
 *                            again), `city.blocks` (the blocks as data: id, district, use, rect, buildings).
 *   unbakeCityZone(zone)   → the zone as the generator takes it (its terrain back to the streets object it was made
 *                            from, by `city.baked`): what cityOfZone reads to make it again.
 *   bakedCityStreets(zone) → the streets' params a baked zone was made from (null: not baked)
 *   isBakedCity(zone)      → its city baked (a terrain of `baked: 'city'` in it)
 *
 * The buildings stay the generator's placed objects (library/models/cityBuilding.json: each its library file's id `file`, its door
 * a portal into its inside, moved and turned in the editor as any object); the life of the city (its residents, cars,
 * buses, police) reads `city.layout` as before. Pure: no DOM, no three.js.
 */
export const BAKE = RULES.bake;
const r2 = (v) => Math.round(v * 100) / 100;
const STREET_KEYS = ['seed', 'width', 'depth', 'lights', 'rail', 'station', 'centreX', 'centreZ'];

export const isBakedCity = (zone) => !!zone?.objects?.some((o) => o?.type === 'terrain' && o.baked === 'city');
export const bakedCityStreets = (zone) => (isBakedCity(zone) && zone.city?.baked ? { ...zone.city.baked } : null);

/** The roads of a layout as straight lines: each a run of edges of one kind along one axis, through its junctions. */
export function streetLines(L) {
  const N = L.roads.nodes;
  const groups = new Map();
  for (const e of L.roads.edges) {
    const [ax, az] = N[e.a].p, [bx, bz] = N[e.b].p;
    const alongX = Math.abs(bz - az) < 1e-6;
    const key = `${e.kind}|${alongX ? 'x' : 'z'}|${r2(alongX ? az : ax)}`;
    const [a, b] = (alongX ? ax <= bx : az <= bz) ? [e.a, e.b] : [e.b, e.a];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ e, a, b, lo: alongX ? Math.min(ax, bx) : Math.min(az, bz) });
  }
  const lines = [];
  for (const [key, list] of groups) {
    const [kind, axis] = key.split('|');
    list.sort((p, q) => p.lo - q.lo);
    let cur = null;
    for (const s of list) {
      if (cur && cur.nodes[cur.nodes.length - 1] === s.a) {
        cur.nodes.push(s.b);
        cur.edges.push(s.e.id);
      } else {
        cur = { kind, axis, nodes: [s.a, s.b], edges: [s.e.id], width: s.e.width, lanes: s.e.lanes, speed: s.e.speed };
        lines.push(cur);
      }
    }
  }
  // (a stable order: avenues first, then by axis and position)
  lines.sort((p, q) => (p.kind === q.kind ? 0 : p.kind === 'avenue' ? -1 : 1) || (p.axis < q.axis ? -1 : p.axis > q.axis ? 1 : 0) || pos(N, p) - pos(N, q));
  const count = {};
  for (const l of lines) {
    count[l.kind] = (count[l.kind] ?? 0) + 1;
    l.name = `${l.kind === 'avenue' ? 'Avenue' : 'Street'} ${count[l.kind]} (${l.axis === 'x' ? 'east–west' : 'north–south'})`;
    l.points = l.nodes.map((n) => N[n].p.slice());
  }
  return lines;
}
const pos = (N, l) => (l.axis === 'x' ? N[l.nodes[0]].p[1] : N[l.nodes[0]].p[0]);

/** The station's tracks as lines in the city's frame (x along the line, z of each track): [{ track, points }]. */
export function stationTracks(st, width) {
  if (!st?.plan) return [];
  const P = st.plan;
  const z = (t) => STATION[t === 'A' ? 'zA' : 'zB'];
  // (from the buffers to the edge the line comes in at)
  const x0 = P.buffer, x1 = P.edge ?? (P.from === 'e' ? width : 0);
  return ['A', 'B'].map((track) => ({ track, points: [[r2(x0), z(track)], [r2(x1), z(track)]] }));
}

/** The terrain a city's layout is baked into (in the place's frame: centred on it; L its layout, S its streets' params). */
export function cityTerrain(L, S, key = 'city', B = BAKE) {
  const W = S.width, Dp = S.depth;
  const cx = W / 2, cz = Dp / 2;
  const at = ([x, z]) => [r2(x - cx), r2(z - cz)];
  const D = emptyLayer({ width: W, depth: Dp }, B.cell);
  const flat = () => 0;
  const sid = (n) => surfaceId(D, n);
  const bare = vegId(D, BARE);
  /** Paint a rect (city frame) a surface (and a height delta). */
  const rect = ([x0, z0, x1, z1], surface, dh = null) => {
    const s = sid(surface);
    const i0 = Math.max(0, Math.floor((x0 - cx - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.ceil((x1 - cx - D.x0) / D.cell) - 1);
    const k0 = Math.max(0, Math.floor((z0 - cz - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.ceil((z1 - cz - D.z0) / D.cell) - 1);
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const c = i + D.nx * k;
        D.surf[c] = s;
        D.veg[c] = bare;
        if (dh !== null) D.dh[c] = dh;
      }
  };
  /** Paint a band either side of a line (from its half-width out to half-width + pavement). */
  const band = (P, inner, outer, surface) => {
    const s = sid(surface);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of P) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
    const i0 = Math.max(0, Math.floor((x0 - outer - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((x1 + outer - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((z0 - outer - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((z1 + outer - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const { d } = polylineNearest(P, D.x0 + (i + 0.5) * D.cell, D.z0 + (k + 0.5) * D.cell);
        if (d < inner || d >= outer) continue;
        const c = i + D.nx * k;
        D.surf[c] = s;
        D.veg[c] = bare;
      }
  };
  const lines = streetLines(L);
  const routes = [];
  // the pavements first, the carriageways over them (so the junctions are road)
  for (const l of lines) band(l.points.map(at), 0, ROADS[l.kind].width / 2 + ROADS[l.kind].pavement, B.surfaces.pavement);
  // the car parks, the park (a lawn of grass, its paths across), the station's paving and its trough
  for (const pk of L.parking ?? []) rect(pk.rect, B.surfaces.parking);
  /** Paint an ellipse (city frame: its middle c, half sizes) a surface (and a height delta). */
  const ellipse = (c, half, surface, dh = null) => {
    const s = sid(surface);
    const i0 = Math.max(0, Math.floor((c[0] - half[0] - cx - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((c[0] + half[0] - cx - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((c[1] - half[1] - cz - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((c[1] + half[1] - cz - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const dx = (D.x0 + (i + 0.5) * D.cell + cx - c[0]) / half[0], dz = (D.z0 + (k + 0.5) * D.cell + cz - c[1]) / half[1];
        if (dx * dx + dz * dz > 1) continue;
        const q = i + D.nx * k;
        D.surf[q] = s;
        D.veg[q] = bare;
        if (dh !== null) D.dh[q] = dh;
      }
  };
  for (const pk of L.parks ?? []) {
    // (a park laid out by its layout file: its lawn, its areas (a pond a metre down, the pitches, the playground's
    // sand), its walks and squares: ./parks.js parkGround; FEAT-479)
    if (pk.plan) {
      for (const g of parkGround(pk.plan, B.surfaces.park)) {
        if (g.shape === 'rect') rect(g.rect, g.surface, g.dh ?? null);
        else if (g.shape === 'ellipse') ellipse(g.c, g.half, g.surface, g.dh ?? null);
        else if (g.shape === 'line') band((g.closed ? [...g.points, g.points[0]] : g.points).map(at), 0, g.width / 2, g.surface);
      }
      continue;
    }
    const [x0, z0, x1, z1] = bbox(pk.poly);
    rect([x0, z0, x1, z1], B.surfaces.park);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, w = B.parkPath / 2;
    rect([x0, mz - w, x1, mz + w], B.surfaces.parkPath);
    rect([mx - w, z0, mx + w, z1], B.surfaces.parkPath);
  }
  const ST = L.stations?.[0];
  if (ST) {
    for (const pl of ST.platforms) rect(pl.rect, B.surfaces.platform);
    rect([ST.hall[0] - 4, ST.hall[1], ST.hall[2] + 4, ST.rect[3]], B.surfaces.forecourt);
    rect(ST.trough, B.surfaces.trough, B.trough);
  }
  // the streets: road routes (their carriageways laid over the pavements)
  for (const [n, l] of lines.entries()) {
    const T = B.traffic?.[l.kind];
    const route = {
      id: `${key}-${l.kind}-${n + 1}`,
      name: l.name,
      kind: 'road',
      points: l.points.map(at),
      width: ROADS[l.kind].width,
      shoulder: 0,
      surface: B.surfaces.road,
      lanes: l.lanes,
      crossing: !!B.crossings?.[l.kind],
      streetlight: B.lights?.[l.kind] ?? 'none',
      // (its kind's density when switched on: a side street less than an avenue, FEAT-247 (5))
      ...(T ? { traffic: { ...T, limit: Math.round(l.speed * 3.6), ...(kindScale(l.kind) !== 1 ? { scale: kindScale(l.kind) } : {}) } } : {}),
    };
    applyRoute(D, route, flat);
    routes.push({ id: route.id, edges: l.edges, kind: l.kind });
  }
  // the railway: its tracks through the trough, the station a stop on each (at its platforms' middle)
  if (ST) {
    for (const t of stationTracks(ST, W)) {
      const pts = t.points.map(at);
      const mid = (ST.plan.plat[0] + ST.plan.plat[1]) / 2;
      const s = Math.abs(mid - t.points[0][0]);
      const pl = ST.platforms.find((q) => q.track === t.track);
      applyRoute(D, { id: `${key}-rail-${t.track}`, name: `${ST.name}: track ${t.track}`, kind: 'railway', points: pts, width: B.rail.width, shoulder: B.rail.shoulder, surface: B.surfaces.trough, lanes: B.rail.lanes, stops: [{ id: `stop-${key}-station-${t.track}`, name: ST.name, kind: B.rail.stop, s, platforms: 1, dwell: B.rail.dwell, ...(pl ? { platform: pl.id } : {}) }] }, flat);
      // (the trough's level kept: the route flattened it to the ground as it was)
      rect(ST.trough, B.surfaces.trough, B.trough);
      routes.push({ id: `${key}-rail-${t.track}`, track: t.track });
    }
  }
  // the blocks and parks as the terrain's areas (no height: what is on them is the layer's and the objects')
  const blocks = L.blocks.map((b) => ({ id: b.id, district: b.district, use: b.use, rect: b.rect.slice(), buildings: L.buildings.filter((q) => q.block === b.id).map((q) => q.id) }));
  const areas = blocks.map((b) => {
    const [x0, z0, x1, z1] = b.rect;
    const [x, z] = at([(x0 + x1) / 2, (z0 + z1) / 2]);
    return newArea({ id: `${key}-block-${b.id}`, name: `Block ${b.id} (${b.district}${b.use !== 'buildings' ? `, ${b.use}` : ''})`, shape: 'rectangle', x, z, width: r2(x1 - x0), depth: r2(z1 - z0), height: 0, slope: 0, surface: 'keep', block: { id: b.id, district: b.district, use: b.use, buildings: b.buildings } });
  });
  for (const pk of L.parks ?? []) {
    const [x0, z0, x1, z1] = bbox(pk.poly);
    const [x, z] = at([(x0 + x1) / 2, (z0 + z1) / 2]);
    areas.push(newArea({ id: `${key}-park-${pk.id}`, name: `Park ${pk.id}${pk.size ? ` (${pk.size})` : ''}`, shape: 'rectangle', x, z, width: r2(x1 - x0), depth: r2(z1 - z0), height: 0, slope: 0, surface: 'keep', park: { id: pk.id, block: pk.block, ...(pk.size ? { size: pk.size } : {}) } }));
  }
  const terrain = {
    type: 'terrain',
    baked: 'city',
    x: cx,
    z: cz,
    params: { name: `${S.station || key}: the city's ground`, width: W, depth: Dp, base: B.base, surface: B.surfaces.ground, moisture: 0.2, edge: 0, shell: 1.2, areas, layer: encodeLayer(D) },
  };
  return { terrain, blocks, routes };
}
function bbox(poly) {
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/** The zone with its city baked (see the head of this file). */
export function bakeCityZone(zone, key = 'city', B = BAKE) {
  const at = zone.objects.findIndex((o) => o.type === 'cityStreets');
  if (at < 0) throw new Error('bakeCityZone: no city streets in the place');
  const st = zone.objects[at];
  const S = Object.fromEntries(STREET_KEYS.filter((k) => st.params[k] !== undefined).map((k) => [k, st.params[k]]));
  const L = zone.city.layout;
  const { terrain, blocks } = cityTerrain(L, S, key, B);
  const objects = zone.objects.slice();
  objects[at] = terrain;
  return { ...zone, city: { ...zone.city, baked: S, blocks }, objects };
}

/** The zone as the generator takes it: its baked terrain back to the streets object it came from. */
export function unbakeCityZone(zone) {
  const S = bakedCityStreets(zone);
  if (!S) return zone;
  const objects = zone.objects.map((o) => (o?.type === 'terrain' && o.baked === 'city' ? { type: 'cityStreets', params: { ...S }, x: S.width / 2, z: S.depth / 2 } : o));
  const { baked, blocks, ...city } = zone.city;
  return { ...zone, city, objects };
}

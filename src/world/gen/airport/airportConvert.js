import RULES from '../../../files/rules/airports.json' with { type: 'json' };
import { normalizeAirportLayout, airportLayout, laidOut } from '../../transport/air/layout.js';
import { stopPlace } from '../../transport/routes/routes.js';
import { layerFor, encodeLayer, applyRoute, surfaceId, vegId, BARE, polylineNearest } from '../../../models/terrainLayer.js';

/**
 * A procedural airport converted into objects (FEAT-269, WP-CITY; the user, 2026-12-24: "a nice procedural airport ...
 * which we should then also be able to convert to actual object to use for that airport and adjust it"). An airport is a
 * stop of kind airport on an air route of a terrain (world/transport/air/layout.js: laid out by its parameters as the
 * scene opens); converted:
 *
 *  - its layout its own (`custom`: the runway, the taxiway's nodes and edges, the gates, the apron and the terminal's
 *    footprint as its parameters laid them out, its heading fixed), its buildings an object's (`object`: the terminal;
 *    render/airports.js draws no box for it), so flights keep flying it as before;
 *  - its runways, taxiways and apron painted on the terrain as paved ground (its brush layer: the terrain's tools edit
 *    them);
 *  - its terminal (buildings/airport/terminal: check-in, security, gates, a shopping mall) and a parking tower
 *    (buildings/airport/parking-tower) placed as library objects on the landside, turned with the runway;
 *  - a landside road along the terminal's front with a bus stop at it and a rail link with its station there, as
 *    routes of the terrain (the routing pane lists them; WP-REGION joins them to the cities).
 *
 * Its numbers are src/files/rules/airports.json's `convert`.
 *
 *   airportsToConvert(terrain)               [{ route, stop }] the procedural airports on its air routes, within it
 *   convertAirport(terrain, routeId, stopId) → { terrain (a copy, its layer changed), objects: [terminal, tower] (the
 *                                             scene's frame: the terrain's x, z added) } or null
 *   convertSceneAirports(scene)              every terrain's procedural airports of a scene (or its zones) converted in
 *                                             place → [names]
 *
 * Pure: no DOM, no three.js.
 */
export const CONVERT = RULES.convert;
const r2 = (v) => Math.round(v * 100) / 100;
const DEG = 180 / Math.PI;

const airRoutes = (layer) => (layer?.routes ?? []).filter((r) => r.kind === 'air' && Array.isArray(r.points) && r.points.length >= 2);
const procedural = (q) => q?.kind === 'airport' && !q.layout?.custom && !q.layout?.object;

export function airportsToConvert(terrain) {
  const p = terrain?.params ?? {};
  const out = [];
  for (const route of airRoutes(p.layer))
    for (const stop of route.stops ?? []) {
      if (!procedural(stop)) continue;
      const P = stopPlace(route, stop);
      // (one beyond the terrain stays as it is: its ground and buildings would stand off it)
      if (Math.abs(P.x) <= (p.width ?? 30) / 2 && Math.abs(P.z) <= (p.depth ?? 30) / 2) out.push({ route, stop });
    }
  return out;
}

/** Point in a polygon ([x, z] corners). */
function inside(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
}

export function convertAirport(terrain, routeId, stopId, C = CONVERT) {
  const p = terrain.params;
  const route = airRoutes(p.layer).find((r) => r.id === routeId);
  const stop = route?.stops?.find((q) => q.id === stopId);
  if (!procedural(stop)) return null;
  const A = airportLayout(stop, route);
  const L = A.layout;
  const h = A.heading;
  const ux = Math.cos(h), uz = Math.sin(h), lx = uz, lz = -ux;
  const [px, pz] = A.place;
  const W = ([u, v]) => [r2(px + u * ux + v * lx), r2(pz + u * uz + v * lz)];
  // its layout its own: as its parameters laid it out, the terminal's footprint the object's
  const own = laidOut(L, Math.max(1, stop.platforms ?? 4));
  const T = C.terminal;
  const tu0 = T.u - T.length / 2, tu1 = T.u + T.length / 2, tv0 = T.v - T.depth / 2, tv1 = T.v + T.depth / 2;
  const us = own.gates.map((g) => g.at[0]);
  const au0 = Math.min(...us) - L.gateSpacing * 0.6, au1 = Math.max(...us) + L.gateSpacing * 0.6;
  const custom = { ...own, apron: [[au0, 12], [au1, 12], [au1, -L.pushback - 20], [au0, -L.pushback - 20]], terminal: [[tu0, tv0], [tu1, tv0], [tu1, tv1], [tu0, tv1]] };
  const { custom: _c, object: _o, ...params } = L;
  const layout = normalizeAirportLayout({ ...params, heading: h, custom, object: T.object });
  // the paved ground: the apron, the taxiways, the runways (painted over each other in that order)
  const D = layerFor(p);
  const flat = () => 0;
  const bare = vegId(D, BARE);
  const paint = (surface, test, box) => {
    const s = surfaceId(D, surface);
    const i0 = Math.max(0, Math.floor((box[0] - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.floor((box[2] - D.x0) / D.cell));
    const k0 = Math.max(0, Math.floor((box[1] - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.floor((box[3] - D.z0) / D.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = D.x0 + (i + 0.5) * D.cell, z = D.z0 + (k + 0.5) * D.cell;
        if (!test(x, z)) continue;
        D.surf[i + D.nx * k] = s;
        D.veg[i + D.nx * k] = bare;
      }
  };
  const bbox = (P, pad = 0) => [Math.min(...P.map((q) => q[0])) - pad, Math.min(...P.map((q) => q[1])) - pad, Math.max(...P.map((q) => q[0])) + pad, Math.max(...P.map((q) => q[1])) + pad];
  const apron = custom.apron.map(W);
  paint(C.surfaces.apron, (x, z) => inside(apron, x, z), bbox(apron));
  const N = Object.fromEntries(Object.entries(custom.taxi.nodes).map(([id, q]) => [id, W(q)]));
  for (const [a, b] of custom.taxi.edges) {
    const P = [N[a], N[b]];
    paint(C.surfaces.taxiway, (x, z) => polylineNearest(P, x, z).d <= C.taxiwayWidth / 2, bbox(P, C.taxiwayWidth));
  }
  for (const r of custom.runways) {
    const P = [W(r.start), W(r.end)];
    paint(C.surfaces.runway, (x, z) => polylineNearest(P, x, z).d <= r.width / 2, bbox(P, r.width));
  }
  // its stop changed in its route (its own layout)
  const routes = D.routes.map((r) => (r.id !== route.id ? r : { ...r, stops: r.stops.map((q) => (q.id === stop.id ? { ...q, layout } : q)) }));
  D.routes = routes;
  // the landside road with its bus stop, the rail link with its station (by the terminal)
  const R = C.road, Q = C.rail;
  const slug = stop.id.replace(/^stop-/, '');
  applyRoute(D, { id: `${slug}-landside`, name: `${stop.name}: landside road`, kind: 'road', points: [W([-R.half, R.v]), W([R.half, R.v])], width: R.width, shoulder: 1, surface: R.surface, lanes: R.lanes, stops: [{ id: `stop-${slug}-bus`, name: `${stop.name} Airport`, kind: R.stop, s: R.half + T.u, dwell: R.dwell }] }, flat);
  applyRoute(D, { id: `${slug}-rail`, name: `${stop.name}: rail link`, kind: 'railway', points: [W([-Q.half, Q.v]), W([Q.half, Q.v])], width: Q.width, shoulder: 1, stops: [{ id: `stop-${slug}-rail`, name: `${stop.name} Airport`, kind: Q.stop, s: Q.half + T.u, dwell: Q.dwell }] }, flat);
  // the buildings: the terminal (its airside, +z, to the apron), the parking tower (its way in, −z, to the road)
  const ox = terrain.x ?? 0, oz = terrain.z ?? 0;
  const at = (u, v) => {
    const [x, z] = W([u, v]);
    return { x: r2(x + ox), z: r2(z + oz) };
  };
  const deg = (a) => r2((((a % 360) + 540) % 360) - 180);
  const objects = [
    { type: 'imported', params: { id: T.object, name: `${stop.name}: terminal`, scale: 1 }, ...at(T.u, T.v), y: 'auto', rotation: deg(-h * DEG), ignite: false, airport: stop.id },
    { type: 'imported', params: { id: C.parking.object, name: `${stop.name}: parking tower`, scale: 1 }, ...at(C.parking.u, C.parking.v), y: 'auto', rotation: deg(-h * DEG + 180), ignite: false, airport: stop.id },
  ];
  return { terrain: { ...terrain, params: { ...p, layer: encodeLayer(D) } }, objects };
}

export function convertSceneAirports(scene) {
  const done = [];
  const lists = scene.zones ? Object.values(scene.zones).map((z) => z.objects ?? []) : [scene.objects ?? []];
  for (const objects of lists)
    for (let k = 0; k < objects.length; k++) {
      if (objects[k]?.type !== 'terrain') continue;
      // (one at a time: each converts the terrain the one before left)
      for (let left = airportsToConvert(objects[k]); left.length; left = airportsToConvert(objects[k])) {
        const { route, stop } = left[0];
        const out = convertAirport(objects[k], route.id, stop.id);
        if (!out) break;
        objects[k] = out.terrain;
        objects.push(...out.objects);
        done.push(stop.name);
      }
    }
  return done;
}

/**
 * The route network (world/transport/routes/routeNet.js): the routes of a terrain (world/gen/terrain/terrainLayer.js) and
 * of a city's roads (world/gen/city/layout.js) turned into one graph of waypoints and edges, used by:
 *
 *  - the AI's drivers (ai/carDriver.js: planRouteNet) to route along the waypoints;
 *  - the Terrain editor's Route and Railway tools (their waypoint features: lanes, height,
 *    station, roundabout, crossing, streetlight, waypoints, showcase object);
 *  - the city (world/life/life.js: routeNetFromCityLayout; world/transport/routes/traffic.js routes over it);
 *  - the HUD's mini map (ui/routeMinimap.js: minimapModel draws it).
 *
 * Pure (no three.js, no DOM).
 *
 * A route's points are its waypoints. Points within `snap` metres of each other are one node
 * (a junction when more than one route or edge meets there). Its features generate more of the
 * network procedurally (generateRouteNet):
 *   lanes          how many lanes an edge has (1: one way, 2 or more: both ways)
 *   height         metres above the base: above 0.5 is a bridge (over what passes under it),
 *                  below −0.5 an underground way; two routes that cross at different heights
 *                  pass over and under one another (no junction, listed in net.passes)
 *   station        'bus' or 'train': a station at the route's first and last waypoint
 *   roundabout     at its waypoints: a ring with one arm per route meeting there (x ways)
 *   crossing       the route is split in two with a pedestrian crossing waypoint in the middle
 *   streetlight    'right' (along its right side) or 'middle' (down its centre): lamps every
 *                  ~24 m
 *   waypoints      waypoints every ~15 m along it for the AI's routing
 *   showcase       a named showcase object at its first waypoint
 */
import { normalizeRoute, decodeLayer } from '../../gen/terrain/terrainLayer.js';
import { stopPlace } from './routes.js';

const hyp = Math.hypot;
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, [lo, hi], d) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : d));

/** How fast each route kind goes (m/s): the AI's routing cost and the city roads'. */
// (by the kinds world/gen/terrain/terrainLayer.js normalizeRoute gives now, road, railway, river; and their old names, highway, rail,
// canal, that the city layout's speeds still read: a road was routed at the fallback 10 m/s)
export const ROUTE_SPEEDS = { road: 13.9, highway: 13.9, street: 8.3, railway: 22.2, rail: 22.2, path: 3, river: 1, canal: 1 };

/** The showcase object a route's showcase name asks for (render/routeProps.js builds it, ui/routeMinimap.js
 *  draws its mark): busStop, trainStation, streetlight, sign, billboard, bench, fountain, statue, flag,
 *  kiosk, arch, planter, bin; anything else is a sign with its name on it. */
const SHOWCASE_KINDS = [
  [/bus/i, 'busStop'],
  [/train|rail|station/i, 'trainStation'],
  [/street\s*light|lamp/i, 'streetlight'],
  [/billboard|hoarding|advert/i, 'billboard'],
  [/sign|poster|board/i, 'sign'],
  [/bench|seat/i, 'bench'],
  [/fountain|well/i, 'fountain'],
  [/statue|monument/i, 'statue'],
  [/flag|banner/i, 'flag'],
  [/kiosk|booth|shelter/i, 'kiosk'],
  [/arch|gate|tower/i, 'arch'],
  [/planter|tree|flower/i, 'planter'],
  [/bin|litter/i, 'bin'],
];
export function showcaseKind(name = '') {
  const s = String(name ?? '');
  return SHOWCASE_KINDS.find(([re]) => re.test(s))?.[1] ?? 'sign';
}

/** Nearest node of a net to (x, z), or null. */
export function nearestNode(net, x, z, maxDist = Infinity) {
  let best = null;
  let bd = maxDist * maxDist;
  for (const n of net?.nodes ?? []) {
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d <= bd) (bd = d), (best = n);
  }
  return best;
}

/** Segment intersection of a-b and c-d: [x, z] or null. */
function cross2(a, b, c, d) {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + rx * t, a[1] + rz * t];
}

/** Points along a straight edge every `step` metres: [{ x, z, s }]. */
function sampleEdge(a, b, step) {
  const len = hyp(b.x - a.x, b.z - a.z);
  const out = [];
  if (len < 1e-6) return out;
  const n = Math.max(1, Math.floor(len / step));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    out.push({ x: r2(a.x + (b.x - a.x) * t), z: r2(a.z + (b.z - a.z) * t), s: r2(len * t) });
  }
  return out;
}

/**
 * The network of a set of routes (normalized routes of a terrain layer, or cityLayoutRoutes).
 * o: { snap (m, 1.5), waypointStep (m, 15), lightStep (m, 24), baseY (m, 0) }.
 * → { routes, nodes, edges, stations, roundabouts, crossings, lights, showcase, waypoints, passes,
 *     bounds }.
 */
export function routeNet(routes = [], o = {}) {
  const snap = o.snap ?? 1.5;
  const waypointStep = o.waypointStep ?? 15;
  const lightStep = o.lightStep ?? 24;
  const baseY = o.baseY ?? 0;
  // (sea routes, FEAT-236 SR1, are the boats': not in the network of the roads and rails)
  const R = routes.map((r, k) => normalizeRoute(r, k)).filter((r) => r.kind !== 'sea');
  const nodes = [];
  const edges = [];
  const stations = [];
  const waypoints = [];
  const lights = [];
  const showcase = [];
  const crossings = [];
  const trafficLights = [];
  const findNode = (x, z, y) => {
    for (const n of nodes) if (hyp(n.x - x, n.z - z) <= snap) return n;
    const n = {
      id: nodes.length, x: r2(x), z: r2(z), y: r2(y), routes: [], edges: [], neighbors: [], degree: 0,
      station: 'none', roundabout: false, crossing: false, streetlight: 'none', showcase: [], stationName: '',
    };
    nodes.push(n);
    return n;
  };
  const addEdge = (route, a, b) => {
    const len = r2(hyp(b.x - a.x, b.z - a.z));
    if (len < 0.05) return null;
    if (a.edges.some((e) => edges[e].route === route.id && edges[e].b === b.id)) return null;
    const lanes = Math.max(1, Math.round(route.lanes));
    const E = {
      id: edges.length, route: route.id, routeName: route.name, kind: route.kind,
      a: a.id, b: b.id, points: [[a.x, a.z], [b.x, b.z]], length: len,
      width: route.width, lanes, speed: ROUTE_SPEEDS[route.kind] ?? 10,
      height: route.height, bridge: route.height > 0.5, underground: route.height < -0.5,
      oneway: lanes <= 1 || !!route.oneway, painted: !!route.painted, station: route.station, streetlight: route.streetlight,
      crossing: route.crossing, trafficLights: route.trafficLights ?? route.trafficLight ?? false, roundabout: route.roundabout, showcase: route.showcase,
      waypoints: [],
    };
    edges.push(E);
    a.edges.push(E.id);
    b.edges.push(E.id);
    return E;
  };
  const markStation = (route, node) => {
    node.station = route.station;
    node.stationName = route.name;
    if (stations.some((s) => s.route === route.id && s.node === node.id)) return;
    stations.push({ kind: route.station, route: route.id, name: route.name, node: node.id, x: node.x, z: node.z, y: r2(node.y) });
  };
  for (const route of R) {
    const P = route.points;
    // (a sea or an air route is no way for the cars: world/transport/routes/routes.js, its services run it)
    if (P.length < 2 || route.kind === 'sea' || route.kind === 'air') continue;
    const N = P.map(([x, z]) => findNode(x, z, route.height));
    for (const n of N) if (!n.routes.includes(route.id)) n.routes.push(route.id);
    // (roundabout at its waypoints; a station at its ends; the showcase object at its first)
    for (const n of N) {
      if (route.roundabout) n.roundabout = true;
      if (route.streetlight !== 'none' && n.streetlight === 'none') n.streetlight = route.streetlight;
    }
    if (route.station !== 'none') {
      for (const n of [N[0], N[N.length - 1]]) markStation(route, n);
    }
    // (its stations placed on it, FEAT-238 RT1: a bus or tram stop drawn as a bus stop, a railway or metro station as a
    // train station, at the node of the route nearest each; world/transport/routes/routes.js)
    for (const q of route.mode === 'road' || route.mode === 'rail' ? route.stops ?? [] : []) {
      const at = stopPlace(route, q);
      let n = N[0];
      for (const m of N) if (hyp(m.x - at.x, m.z - at.z) < hyp(n.x - at.x, n.z - at.z)) n = m;
      stations.push({ kind: q.kind === 'railStation' || q.kind === 'metroStation' ? 'train' : 'bus', stop: q.id, stopKind: q.kind, route: route.id, name: q.name, node: n.id, x: at.x, z: at.z, y: r2(route.height) });
    }
    if (route.showcase) {
      const n = N[0];
      n.showcase.push(route.showcase);
      showcase.push({ type: route.showcase, route: route.id, name: route.name, x: n.x, z: n.z, y: r2(n.y) });
    }
    // (its edges; a crossing splits an edge in two with a crossing waypoint in the middle)
    for (let k = 1; k < N.length; k++) {
      const a = N[k - 1], b = N[k];
      let made = null;
      if (route.crossing && route.kind !== 'river' && hyp(b.x - a.x, b.z - a.z) > 6) {
        const m = findNode((a.x + b.x) / 2, (a.z + b.z) / 2, route.height);
        m.crossing = true;
        if (!m.routes.includes(route.id)) m.routes.push(route.id);
        const e1 = addEdge(route, a, m), e2 = addEdge(route, m, b);
        if (e1 || e2) {
          crossings.push({ route: route.id, node: m.id, x: m.x, z: m.z, y: r2(m.y), trafficLights: route.trafficLights ?? route.trafficLight ?? false, pedestrian: route.crossing });
          if (route.trafficLights ?? route.trafficLight) trafficLights.push({ route: route.id, node: m.id, x: m.x, z: m.z, y: r2(m.y), pedestrian: route.crossing });
          made = e2 ?? e1;
        }
      } else made = addEdge(route, a, b);
      if (made) {
        // (automatic waypoints for the AI along it, and its streetlights)
        if (route.waypoints) {
          for (const q of sampleEdge(a, b, waypointStep)) {
            made.waypoints.push(q);
            waypoints.push({ ...q, edge: made.id, route: route.id, y: r2(route.height) });
          }
        }
        if (route.streetlight !== 'none') {
          const dx = b.x - a.x, dz = b.z - a.z, L = Math.max(1e-6, hyp(dx, dz));
          const nx = -dz / L, nz = dx / L; // (right of the way a → b)
          const off = route.streetlight === 'middle' ? 0 : made.width / 2 + 1;
          for (const q of sampleEdge(a, b, lightStep)) {
            lights.push({ edge: made.id, route: route.id, x: r2(q.x + nx * off), z: r2(q.z + nz * off), y: r2(route.height), side: route.streetlight, s: q.s });
          }
          lights.push({ edge: made.id, route: route.id, x: r2(a.x + nx * off), z: r2(a.z + nz * off), y: r2(route.height), side: route.streetlight, s: 0 });
          // (and one at its far end: each edge lights its start, the last has no next to light its end)
          if (k === N.length - 1) lights.push({ edge: made.id, route: route.id, x: r2(b.x + nx * off), z: r2(b.z + nz * off), y: r2(route.height), side: route.streetlight, s: r2(L) });
        }
      }
    }
  }
  // the passes: edges of different routes that cross at different heights (over and under)
  const passes = [];
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const A = edges[i], B = edges[j];
      if (A.route === B.route) continue;
      if (Math.abs(A.height - B.height) <= 0.5) continue;
      const X = cross2(A.points[0], A.points[1], B.points[0], B.points[1]);
      if (X) passes.push({ a: A.id, b: B.id, upper: A.height > B.height ? A.id : B.id, lower: A.height > B.height ? B.id : A.id, x: r2(X[0]), z: r2(X[1]), y: r2(Math.max(A.height, B.height)) });
    }
  // the roundabouts: a ring and one arm per edge meeting there (x ways)
  const roundabouts = [];
  for (const n of nodes) {
    // (where three ways or more meet: a route's dead end or bend is no roundabout)
    if (!n.roundabout || n.edges.length < 3) {
      n.roundabout = false;
      continue;
    }
    const arms = n.edges.map((ei) => {
      const e = edges[ei];
      const q = e.a === n.id ? e.points[1] : e.points[0];
      return { edge: ei, route: e.route, to: e.a === n.id ? e.b : e.a, x: q[0], z: q[1], angle: Math.atan2(q[1] - n.z, q[0] - n.x), width: e.width };
    });
    const radius = r2(Math.max(3, 2 + Math.max(...arms.map((a) => a.width / 2))));
    const ring = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ring.push([r2(n.x + Math.cos(a) * radius), r2(n.z + Math.sin(a) * radius)]);
    }
    const rb = { node: n.id, x: n.x, z: n.z, y: n.y, radius, arms, ring };
    n.roundabout = rb;
    roundabouts.push(rb);
  }
  // adjacency
  for (const e of edges) {
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
      const n = nodes[from];
      if (e.oneway && from === e.b) continue;
      (n.neighbors ??= []).push({ edge: e.id, to, length: e.length, speed: e.speed, oneway: e.oneway });
    }
  }
  for (const n of nodes) n.degree = n.edges.length;
  const xs = nodes.map((n) => n.x), zs = nodes.map((n) => n.z);
  const bounds = nodes.length ? { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) } : { x0: 0, z0: 0, x1: 0, z1: 0 };
  return { routes: R, nodes, edges, stations, roundabouts, crossings, trafficLights, lights, showcase, waypoints, passes, bounds, baseY };
}

/**
 * The route from node fromId to node toId over a net (Dijkstra, time = length / speed):
 * [{ edge, from, to, route }] or null when there is no way.
 */
export function routePathEdges(net, fromId, toId) {
  if (!net?.nodes?.length) return null;
  if (fromId === toId) return [];
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  if (!byId.has(fromId) || !byId.has(toId)) return null;
  const dist = new Map([[fromId, 0]]);
  const prev = new Map();
  const done = new Set();
  for (;;) {
    let u = -1, ud = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < ud) (ud = d), (u = k);
    if (u < 0) break;
    if (u === toId) break;
    done.add(u);
    for (const nb of byId.get(u).neighbors ?? []) {
      const nd = ud + nb.length / Math.max(0.5, nb.speed);
      if (nd < (dist.get(nb.to) ?? Infinity)) {
        dist.set(nb.to, nd);
        prev.set(nb.to, { edge: nb.edge, from: u });
      }
    }
  }
  if (!prev.has(toId)) return null;
  const out = [];
  for (let cur = toId; cur !== fromId; ) {
    const p = prev.get(cur);
    if (!p) return null;
    out.push({ edge: p.edge, from: p.from, to: cur, route: net.edges[p.edge].route });
    cur = p.from;
  }
  return out.reverse();
}

/**
 * Where to find the ground for a point (x, z) on edge `edgeId` when that edge passes under a bridge there (the net's
 * passes: it the lower): [x, z] `near` m beyond the bridge's edge along it (the side the point is on), else null. A road
 * sampled by its column's top (render/routeTraffic.js) would find the deck over it (WP-PORTROUTES: the Port city's
 * carriageways under the crossroad's bridge).
 */
export function passGround(net, edgeId, x, z, near = 1.5) {
  if (!net) return null;
  if (!UNDER.has(net)) UNDER.set(net, underPasses(net));
  const P = UNDER.get(net).get(edgeId);
  if (!P) return null;
  for (const q of P) {
    const s = (x - q.x) * q.ux + (z - q.z) * q.uz;
    if (Math.abs(s) > q.r) continue;
    const d = s < 0 ? -(q.r + near) : q.r + near;
    return [q.x + q.ux * d, q.z + q.uz * d];
  }
  return null;
}
const UNDER = new WeakMap();
/** The passes by their lower edge: edge id → [{ x, z, ux, uz (along it), r (half the upper's width across it) }]. */
function underPasses(net) {
  const M = new Map();
  for (const p of net?.passes ?? []) {
    const lo = net.edges[p.lower], hi = net.edges[p.upper];
    if (!lo || !hi) continue;
    const [[ax, az], [bx, bz]] = lo.points, L = hyp(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    const [[cx, cz], [dx, dz]] = hi.points, H = hyp(dx - cx, dz - cz) || 1;
    // (the upper's half width measured along the lower: wider where they cross at a slant)
    const sin = Math.abs(ux * ((dz - cz) / H) - uz * ((dx - cx) / H)) || 1;
    if (!M.has(lo.id)) M.set(lo.id, []);
    M.get(lo.id).push({ x: p.x, z: p.z, ux, uz, r: r2((hi.width ?? 0) / 2 / sin) });
  }
  return M;
}

/**
 * The AI's route over the network from a point to a point: the polyline [[x, y, z], …] along the
 * waypoints from the nearest node to `from` to the nearest node to `to`, or null (no net, or one
 * further than o.maxSnap metres away). o: { maxSnap (35 m), baseY }.
 */
export function planRouteNet(net, from, to, o = {}) {
  const maxSnap = o.maxSnap ?? 35;
  const a = nearestNode(net, from[0], from[2], maxSnap);
  const b = nearestNode(net, to[0], to[2], maxSnap);
  if (!a || !b || !net?.edges?.length) return null;
  const path = routePathEdges(net, a.id, b.id);
  if (!path) return null;
  const baseY = o.baseY ?? from[1] ?? net.baseY ?? 0;
  const pts = [[from[0], from[1] ?? baseY, from[2]]];
  let cur = a.id;
  // (on its road already, part way along its first edge (or to be left part way along its last): not back to the node
  // behind it first (nor on past the end and back): a long road of two nodes, the Port city's highway; WP-PORTDECK)
  const on = (P, E, q) => {
    const [ax, az] = P[0], [bx, bz] = P[P.length - 1];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    if (!(L2 > 0)) return false;
    const t = ((q[0] - ax) * dx + (q[2] - az) * dz) / L2;
    return t > 0 && t < 1 && Math.abs((q[0] - ax) * dz - (q[2] - az) * dx) / Math.sqrt(L2) <= (E.width ?? 0) / 2 + 1.5;
  };
  for (const [k, { edge, from: n0, to: n1 }] of path.entries()) {
    const E = net.edges[edge];
    const y = baseY + (E.height ?? 0);
    const P0 = E.a === n0 && E.b === n1 ? E.points : [...E.points].reverse();
    const P = P0.slice(k === 0 && on(P0, E, from) ? 1 : 0, k === path.length - 1 && on(P0, E, to) ? -1 : undefined);
    for (const [x, z] of P) {
      const last = pts[pts.length - 1];
      if (hyp(x - last[0], z - last[2]) > 0.05) pts.push([x, y, z]);
    }
    cur = n1;
  }
  const last = pts[pts.length - 1];
  if (hyp(to[0] - last[0], to[2] - last[2]) > 0.05) pts.push([to[0], to[1] ?? baseY, to[2]]);
  return pts.length >= 2 ? pts : null;
}

/**
 * A city layout's roads (world/gen/city/layout.js: nodes and edges) as a route network, for routing and
 * the mini map. o: { origin: [x, y, z] (the place's origin added to the layout's coordinates) }.
 */
export function routeNetFromCityLayout(layout, o = {}) {
  const [ox, oy, oz] = o.origin ?? [0, 0, 0];
  const nodes = (layout?.roads?.nodes ?? []).map((n, i) => ({
    id: n.id ?? i, x: r2(n.p[0] + ox), z: r2(n.p[1] + oz), y: oy, routes: [], edges: [], neighbors: [], degree: 0,
    station: 'none', stationName: '', roundabout: false, crossing: false, streetlight: 'right', showcase: [],
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = [];
  const stations = [];
  for (const e of layout?.roads?.edges ?? []) {
    const A = byId.get(e.a), B = byId.get(e.b);
    if (!A || !B) continue;
    const kind = e.kind ?? 'street';
    const lanes = Math.max(1, e.lanes ?? (kind === 'avenue' ? 4 : 2));
    const width = e.width ?? lanes * 3.4;
    const len = r2(hyp(B.x - A.x, B.z - A.z));
    if (len < 0.1) continue;
    const E = {
      id: edges.length, cityEdge: e.id, route: `city-${e.id}`, routeName: `${kind} ${e.id}`, kind,
      a: A.id, b: B.id, points: [[A.x, A.z], [B.x, B.z]], length: len, width, lanes,
      speed: e.speed ?? ROUTE_SPEEDS[kind === 'avenue' ? 'highway' : 'street'],
      height: 0, bridge: false, underground: false, oneway: lanes <= 1, station: 'none', streetlight: 'right',
      crossing: kind === 'avenue', roundabout: false, showcase: '', waypoints: [],
    };
    edges.push(E);
    A.edges.push(E.id);
    B.edges.push(E.id);
    if (kind === 'avenue') {
      for (const q of sampleEdge(A, B, 15)) E.waypoints.push(q);
    }
  }
  // (the railway station: the node nearest its hall's front, marked as a train station)
  for (const st of layout?.stations ?? []) {
    const p = st.entrances?.[0]?.p ?? st.hall ?? st.rect;
    if (!p) continue;
    const n = nearestNode({ nodes }, p[0] + ox, p[1] + oz);
    if (!n) continue;
    n.station = 'train';
    n.stationName = st.name ?? 'Station';
    stations.push({ kind: 'train', route: null, name: st.name ?? 'Station', node: n.id, x: n.x, z: n.z, y: oy });
  }
  for (const e of edges) {
    const A = byId.get(e.a), B = byId.get(e.b);
    (A.neighbors ??= []).push({ edge: e.id, to: e.b, length: e.length, speed: e.speed, oneway: false });
    (B.neighbors ??= []).push({ edge: e.id, to: e.a, length: e.length, speed: e.speed, oneway: false });
  }
  for (const n of nodes) n.degree = n.edges.length;
  const xs = nodes.map((n) => n.x), zs = nodes.map((n) => n.z);
  const bounds = nodes.length ? { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) } : { x0: 0, z0: 0, x1: 0, z1: 0 };
  const waypoints = [];
  for (const e of edges) for (const q of e.waypoints) waypoints.push({ ...q, edge: e.id, route: e.route, y: 0 });
  return { routes: [], nodes, edges, stations, roundabouts: [], crossings: [], lights: [], showcase: [], waypoints, passes: [], bounds, baseY: oy, city: true };
}

/**
 * A city layout's roads as routes in the terrain's own format (world/gen/terrain/terrainLayer.js
 * normalizeRoute), so they can be drawn, routed over and shown on the mini map by the same code.
 */
export function cityLayoutRoutes(layout, o = {}) {
  const [ox, oy, oz] = o.origin ?? [0, 0, 0];
  const N = layout?.roads?.nodes ?? [];
  const out = [];
  for (const e of layout?.roads?.edges ?? []) {
    const A = N.find((n) => n.id === e.a), B = N.find((n) => n.id === e.b);
    if (!A || !B) continue;
    const kind = e.kind ?? 'street';
    const lanes = Math.max(1, e.lanes ?? (kind === 'avenue' ? 4 : 2));
    out.push(
      normalizeRoute(
        {
          id: `city-road-${e.id}`, name: `City ${kind} ${e.id}`, kind: 'road',
          points: [[A.p[0] + ox, A.p[1] + oz], [B.p[0] + ox, B.p[1] + oz]],
          width: e.width ?? lanes * 3.4, shoulder: 2, surface: 'paving', lanes,
          crossing: kind === 'avenue', streetlight: 'right', waypoints: false,
        },
        out.length,
      ),
    );
  }
  return out;
}

/** Source routes of a terrain's layer (its params.layer), or []. */
export function terrainRoutes(terrain) {
  const layer = terrain?.params?.layer ?? terrain?.layer;
  if (!layer || typeof layer !== 'object') return [];
  try {
    return decodeLayer(layer)?.routes ?? [];
  } catch {
    return [];
  }
}

/**
 * The route network of a world, for the AI and the mini map: the city's (its layout's roads), else
 * the world's own routeNet, else the routes drawn on its terrains. Kept on the world until its
 * routes change.
 */
/**
 * The procedural components generated at one node of a route network (a waypoint, a junction,
 * a crossing, a station, a roundabout, a traffic light, a showcase object, the street lights
 * standing by it): the same things render/routeProps.js builds from the network, returned as
 * plain data so the editor (and an AI agent) can turn them into real objects that can then be
 * refined and reused as stand-ins on this and other waypoints.
 *
 * `at` is a node id, a node object, or { x, z } (the nearest node is used). Returns
 * [{ kind, x, z, y, ... }]. Pure (no three.js, no DOM).
 */
export function waypointProps(net, at = null, o = {}) {
  if (!net?.nodes?.length) return [];
  const snap = o.snap ?? 1.5;
  let node = null;
  if (at && typeof at === 'object' && Number.isFinite(at.id)) node = net.nodes.find((n) => n.id === at.id) ?? null;
  else if (Number.isFinite(at)) node = net.nodes.find((n) => n.id === at) ?? null;
  else if (at && Number.isFinite(at.x) && Number.isFinite(at.z)) node = (net.nodes.reduce((b, n) => {
    const d = (n.x - at.x) ** 2 + (n.z - at.z) ** 2;
    return !b || d < b.d ? { n, d } : b;
  }, null)?.n ?? null);
  else if (at == null) node = net.nodes[0] ?? null;
  if (!node) return [];
  const out = [];
  const near = (x, z) => (x - node.x) ** 2 + (z - node.z) ** 2 <= (snap * 4) ** 2;
  for (const s of net.showcase ?? []) {
    if (s.node === node.id || near(s.x, s.z)) out.push({ kind: 'showcase', type: s.type, name: s.name, route: s.route, x: s.x, z: s.z, y: s.y, node: node.id });
  }
  for (const s of net.stations ?? []) {
    if (s.node === node.id) out.push({ kind: 'station', type: s.kind, name: s.name, route: s.route, x: s.x, z: s.z, y: s.y, node: node.id });
  }
  for (const c of net.crossings ?? []) {
    if (c.node === node.id) out.push({ kind: 'crossing', route: c.route, x: c.x, z: c.z, y: c.y, pedestrian: c.pedestrian ?? true, trafficLights: c.trafficLights ?? false, node: node.id });
  }
  for (const t of net.trafficLights ?? []) {
    if (t.node === node.id) out.push({ kind: 'trafficLight', route: t.route, x: t.x, z: t.z, y: t.y, pedestrian: t.pedestrian ?? false, node: node.id });
  }
  for (const rb of net.roundabouts ?? []) {
    if (rb.node === node.id) out.push({ kind: 'roundabout', x: rb.x, z: rb.z, y: rb.y, radius: rb.radius, arms: rb.arms, ring: rb.ring, node: node.id });
  }
  for (const l of net.lights ?? []) {
    if (near(l.x, l.z)) out.push({ kind: 'streetlight', route: l.route, side: l.side, x: l.x, z: l.z, y: l.y, s: l.s, node: node.id });
  }
  if (node.station && node.station !== 'none' && !out.some((p) => p.kind === 'station')) {
    out.push({ kind: 'station', type: node.station, name: node.stationName, x: node.x, z: node.z, y: node.y, node: node.id });
  }
  if (node.roundabout && typeof node.roundabout === 'object' && !out.some((p) => p.kind === 'roundabout')) {
    out.push({ kind: 'roundabout', x: node.x, z: node.z, y: node.y, node: node.id });
  }
  if (node.crossing && !out.some((p) => p.kind === 'crossing')) {
    out.push({ kind: 'crossing', x: node.x, z: node.z, y: node.y, node: node.id });
  }
  if (node.showcase?.length && !out.some((p) => p.kind === 'showcase')) {
    for (const name of node.showcase) out.push({ kind: 'showcase', type: showcaseKind(name), name, x: node.x, z: node.z, y: node.y, node: node.id });
  }
  return out;
}

// (each world's net and the key it was made for, kept beside it: nothing written into the world, a scene read by the
// assistant's read-only tools stays as it was)
const NETS = new WeakMap();
export function worldRouteNet(w) {
  if (!w) return null;
  if (w.city?.routeNet) return w.city.routeNet;
  if (w.routeNet) return w.routeNet;
  const recs = w.objectTree ? Object.values(w.objectTree) : [];
  const routes = [];
  const key = [];
  for (const r of recs) {
    const rec = r?.rec ?? r;
    const layer = rec?.params?.layer;
    if (!layer) continue;
    key.push(layer.h ?? layer, rec.x ?? 0, rec.z ?? 0);
    // (the routes are in the terrain's frame: moved to the terrain's place in the world)
    const ox = rec.x ?? 0, oz = rec.z ?? 0;
    for (const q of terrainRoutes({ layer })) routes.push({ ...q, points: (q.points ?? []).map(([x, z]) => [x + ox, z + oz]) });
  }
  // (the key must change when any route's properties change, not just their count or terrain position)
  const k = String(routes.length) + '|' + JSON.stringify(routes) + '|' + key.join('|');
  const was = NETS.get(w);
  if (was?.k === k) return was.net;
  const net = routeNet(routes, { baseY: w.h ?? 0 });
  NETS.set(w, { k, net });
  return net;
}

/**
 * The net as the mini map draws it: normalized points in a `width` × `height` box.
 * → { width, height, bounds, scale, ox, oz, lines: [{ points: [[x, y]…], kind, lanes, bridge,
 *     underground, route }], markers: [{ x, y, type, size }] }.
 */
export function minimapModel(net, o = {}) {
  const width = o.width ?? 200, height = o.height ?? 200, pad = o.pad ?? 8;
  if (!net?.nodes?.length) return { width, height, scale: 1, lines: [], markers: [] };
  const B = net.bounds ?? { x0: 0, z0: 0, x1: 1, z1: 1 };
  const sx = (width - 2 * pad) / Math.max(1, B.x1 - B.x0), sz = (height - 2 * pad) / Math.max(1, B.z1 - B.z0);
  const scale = Math.min(sx, sz);
  const ox = pad + ((width - 2 * pad) - (B.x1 - B.x0) * scale) / 2;
  const oz = pad + ((height - 2 * pad) - (B.z1 - B.z0) * scale) / 2;
  const P = (x, z) => [r2(ox + (x - B.x0) * scale), r2(oz + (z - B.z0) * scale)];
  const lines = [];
  const markers = [];
  for (const e of net.edges ?? []) {
    lines.push({
      points: e.points.map(([x, z]) => P(x, z)), kind: e.kind, lanes: e.lanes ?? 1,
      bridge: !!e.bridge, underground: !!e.underground, route: e.route,
    });
  }
  for (const st of net.stations ?? []) markers.push({ ...pt(P(st.x, st.z)), type: 'station', kind: st.kind, name: st.name });
  for (const rb of net.roundabouts ?? []) {
    markers.push({ ...pt(P(rb.x, rb.z)), type: 'roundabout', name: 'Roundabout' });
    if (rb.ring) lines.push({ points: rb.ring.map(([x, z]) => P(x, z)), kind: 'roundabout', lanes: 1, bridge: false, underground: false, route: null });
  }
  for (const c of net.crossings ?? []) markers.push({ ...pt(P(c.x, c.z)), type: 'crossing' });
  for (const p of net.passes ?? []) markers.push({ ...pt(P(p.x, p.z)), type: 'bridge' });
  for (const s of net.showcase ?? []) markers.push({ ...pt(P(s.x, s.z)), type: 'showcase', name: s.type, kind: showcaseKind(s.type) });
  for (const l of net.lights ?? []) markers.push({ ...pt(P(l.x, l.z)), type: 'light', side: l.side });
  for (const w of net.waypoints ?? []) markers.push({ ...pt(P(w.x, w.z)), type: 'waypoint' });
  return { width, height, scale, bounds: B, ox, oz, lines, markers };
}
function pt([x, y]) {
  return { x, y };
}

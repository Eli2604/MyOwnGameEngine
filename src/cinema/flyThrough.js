/**
 * The fly-through of a made city (FEAT-478, WP-FLYTHROUGH), without three.js (test/flyThrough.test.js): a camera flight
 * built from the city's files and written as scene data, a film camera with keys and a sequence of the place's 🎬 Movie
 * (Edit world › Movie cameras and keys), so it plays, edits and records as any other shot. The numbers:
 * src/files/rules/flyThrough.json. Docs: docs/engine/editor/films.md 'The fly-through of a city'.
 *
 * The flight: in from outside the city high over its roofs along one of its streets, down that street to street level at
 * its central square (looking at the centre's shops), along the streets to its parks (the largest first, at most the
 * rules' parksMost), in at a gate and round part of each park's walking round low over the walks (looking at what is
 * there: the playground, the pitch, the pond, the benches, the joggers on the track), out at another gate and on; places
 * far apart by the streets flown between high over the roofs (a climb and a descent along straight streets); at the end it
 * climbs and looks back over the city, or out past its harbour. Below the roofs it keeps to the streets' middles and the
 * parks' walks (clear of the buildings); a turn gets guards either side so its curve stays in the junction.
 *
 *   cityPlan(layout)                     a city layout's (src/world/gen/city/layout.js; parks[k].plan: parks.js) plan
 *   townPlan({ routes, houses, parks, centre, harbour, groundAt, bounds })   a town of a region scene (FEAT-474): its
 *                                        terrain's road routes as streets, its houses as buildings
 *   flightRoute(plan)                    → { pts: [{ p, look, speed, lens, h, label }], places }: the control points
 *   flightKeys(route, plan)              → { keys, duration, marks, samples }: the keys (a key every rules' keys.every s)
 *   flightCamera(flight, { name, origin, worldH })   → the film camera's scene object (move 'keys')
 *   flightSequence(flight, { name })     → the place's movie sequence (one clip, captions on its script track)
 *   addFlight(holder, flight)            the camera and the sequence put into a zone (or a scene without zones), replacing
 *                                        the ones of the same name
 *   makeCityFlight(layout, opts)         all of it from a city layout → { plan, route, flight, camera, sequence }
 *
 * Frames: a plan is in the place's own frame (a city layout's is its world's, cityLife's origin added at run time: the
 * camera object is put in that same frame); heights over the ground (plan.groundAt, 0 for a flat city).
 */
import RULES from '../files/rules/flyThrough.json' with { type: 'json' };
import { buildPath } from './path.js';

export const FLY_RULES = RULES;

const hyp = Math.hypot;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const unit2 = (dx, dz) => {
  const L = hyp(dx, dz);
  return L > 1e-9 ? [dx / L, dz / L] : [1, 0];
};
const rectOf = (pts) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  return [x0, z0, x1, z1];
};
/** The distance from (x, z) to an axis-aligned rect [x0, z0, x1, z1] (0 inside). */
export function rectDistance(r, x, z) {
  const dx = Math.max(r[0] - x, 0, x - r[2]), dz = Math.max(r[1] - z, 0, z - r[3]);
  return hyp(dx, dz);
}

/* ------------------------------------------------------------------ plans */

/** A park plan (parks.js parkPlan) as the flight sees it. */
function parkOf(plan) {
  const loopOf = (L) => (L?.points?.length >= 2 ? { pts: L.points.map((q) => q.slice()), closed: !!L.closed } : null);
  const spots = [...(plan.play ?? []).map((q) => ({ role: q.role, c: q.c })), ...(plan.water ?? []).map((q) => ({ role: q.role, c: q.c })), ...(plan.areas ?? []).filter((q) => q.role === 'plaza').map((q) => ({ role: q.role, c: q.c }))];
  const rect = plan.rect ?? rectOf((plan.paths ?? []).flatMap((p) => p.points));
  const area = (rect[2] - rect[0]) * (rect[3] - rect[1]);
  return {
    id: plan.id,
    size: plan.size ?? 'small',
    name: plan.name ?? null,
    rect,
    area,
    centre: plan.centre ?? [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2],
    gates: (plan.gates?.length ? plan.gates : [[(rect[0] + rect[2]) / 2, rect[1]], [(rect[0] + rect[2]) / 2, rect[3]]]).map((g) => g.slice()),
    loop: loopOf(plan.loops?.stroll) ?? loopOf(plan.loops?.jog) ?? loopOf((plan.paths ?? []).find((p) => p.closed)) ?? loopOf((plan.paths ?? [])[0]),
    spots,
  };
}

/** The streets as a graph: { nodes: [{ p }], edges: [{ a, b, len, width }], adj: [[{ e, to }]] } (indices). */
function graphOf(nodes, edges) {
  const adj = nodes.map(() => []);
  const E = [];
  for (const e of edges) {
    if (e.a === e.b || nodes[e.a] == null || nodes[e.b] == null) continue;
    const len = hyp(nodes[e.b].p[0] - nodes[e.a].p[0], nodes[e.b].p[1] - nodes[e.a].p[1]);
    if (!(len > 1e-6)) continue;
    const k = E.length;
    E.push({ a: e.a, b: e.b, len, width: e.width ?? 8 });
    adj[e.a].push({ e: k, to: e.b });
    adj[e.b].push({ e: k, to: e.a });
  }
  return { nodes, edges: E, adj };
}

/** A city layout's plan (src/world/gen/city/layout.js; its parks' plans: src/world/gen/city/parks.js). */
export function cityPlan(layout, { groundAt = null, harbour = null, R = RULES } = {}) {
  const L = layout ?? {};
  const idx = new Map();
  const nodes = (L.roads?.nodes ?? []).map((n, i) => (idx.set(n.id ?? i, i), { p: n.p.slice() }));
  const edges = (L.roads?.edges ?? []).map((e) => ({ a: idx.get(e.a), b: idx.get(e.b), width: e.width }));
  const buildings = (L.buildings ?? []).map((b) => ({ rect: b.rect ?? rectOf(b.footprint), height: b.height ?? (b.floors ?? 2) * (b.floorH ?? 3.5) }));
  const parks = (L.parks ?? []).filter((p) => p.plan).map((p) => parkOf(p.plan));
  const size = L.size ?? [200, 200];
  const cb = (L.centreBlocks ?? []).map((id) => (L.blocks ?? []).find((b) => b.id === id)).filter(Boolean);
  const centre = cb.length ? [cb.reduce((s, b) => s + (b.rect[0] + b.rect[2]) / 2, 0) / cb.length, cb.reduce((s, b) => s + (b.rect[1] + b.rect[3]) / 2, 0) / cb.length] : [size[0] / 2, size[1] / 2];
  return { kind: 'city', bounds: [0, 0, size[0], size[1]], graph: graphOf(nodes, edges), buildings, parks, centre, harbour, groundAt: groundAt ?? (() => 0), R };
}

/**
 * A town of a region scene (no city layout, FEAT-474): its road routes as streets (each a polyline: { points: [[x, z]],
 * width, kind }; ends within the rules' town.merge joined, long pieces cut so the streets have junctions to turn at), its
 * houses as buildings ({ x, z, w, d, rotation (degrees), height }), its parks' plans, its centre and harbour; all in the
 * place's frame; groundAt(x, z) its ground's height there.
 */
export function townPlan({ routes = [], houses = [], parks = [], centre = null, harbour = null, groundAt = null, bounds = null } = {}, R = RULES) {
  const T = R.town;
  const nodes = [];
  const at = (x, z) => {
    for (let i = 0; i < nodes.length; i++) if (hyp(nodes[i].p[0] - x, nodes[i].p[1] - z) <= T.merge) return i;
    nodes.push({ p: [x, z] });
    return nodes.length - 1;
  };
  const edges = [];
  const step = 40;
  for (const r of routes) {
    if (r.kind && !['road', 'path', 'street'].includes(r.kind)) continue;
    const P = r.points ?? [];
    for (let i = 1; i < P.length; i++) {
      const [x0, z0] = P[i - 1], [x1, z1] = P[i];
      const n = Math.max(1, Math.ceil(hyp(x1 - x0, z1 - z0) / step));
      let prev = at(x0, z0);
      for (let k = 1; k <= n; k++) {
        const cur = at(lerp(x0, x1, k / n), lerp(z0, z1, k / n));
        if (cur !== prev) edges.push({ a: prev, b: cur, width: r.width ?? 6 });
        prev = cur;
      }
    }
  }
  const buildings = houses.map((h) => {
    const w = h.w ?? T.houseFoot[0], d = h.d ?? T.houseFoot[1], a = ((h.rotation ?? 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
    return { rect: [h.x - hx, h.z - hz, h.x + hx, h.z + hz], height: h.height ?? T.houseHeight };
  });
  const all = [...nodes.map((n) => n.p), ...buildings.flatMap((b) => [[b.rect[0], b.rect[1]], [b.rect[2], b.rect[3]]])];
  const B = bounds ?? (all.length ? rectOf(all) : [0, 0, 100, 100]);
  return { kind: 'town', bounds: B, graph: graphOf(nodes, edges), buildings, parks: parks.map(parkOf), centre: centre ?? [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2], harbour, groundAt: groundAt ?? (() => 0), R };
}

/* ------------------------------------------------------------------ the route */

/** The shortest way between two nodes by the streets (Dijkstra): [node indices] or null. */
function shortest(G, from, to) {
  if (from === to) return [from];
  const n = G.nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[from] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) (best = dist[i]), (u = i);
    if (u < 0) return null;
    if (u === to) break;
    done[u] = 1;
    for (const { e, to: v } of G.adj[u]) {
      const d = dist[u] + G.edges[e].len;
      if (d < dist[v]) (dist[v] = d), (prev[v] = u);
    }
  }
  const out = [to];
  while (out[0] !== from) out.unshift(prev[out[0]]);
  return out;
}
/** Every node's distance from node a by the streets (Infinity: not joined). */
function distancesFrom(G, a) {
  const n = G.nodes.length, dist = new Float64Array(n).fill(Infinity), done = new Uint8Array(n);
  dist[a] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) (best = dist[i]), (u = i);
    if (u < 0) return dist;
    done[u] = 1;
    for (const { e, to } of G.adj[u]) dist[to] = Math.min(dist[to], dist[u] + G.edges[e].len);
  }
}
const wayLength = (G, way) => way.reduce((s, k, i) => (i ? s + hyp(G.nodes[k].p[0] - G.nodes[way[i - 1]].p[0], G.nodes[k].p[1] - G.nodes[way[i - 1]].p[1]) : 0), 0);

/** The node nearest a point (with streets): its index. */
function nearestNode(G, x, z, prefer = null) {
  let best = -1, bd = Infinity;
  G.nodes.forEach((n, i) => {
    if (!G.adj[i].length) return;
    const d = hyp(n.p[0] - x, n.p[1] - z) - (prefer?.(i) ?? 0);
    if (d < bd) (bd = d), (best = i);
  });
  return best;
}

/** The point on the streets nearest (x, z): { q: [x, z], e (edge), a, b (its nodes), d }. */
function nearestOnStreets(G, x, z) {
  let best = null;
  G.edges.forEach((E, e) => {
    const A = G.nodes[E.a].p, B = G.nodes[E.b].p;
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const u = clamp01(((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz));
    const q = [A[0] + dx * u, A[1] + dz * u];
    const d = hyp(q[0] - x, q[1] - z);
    if (!best || d < best.d) best = { q, e, a: E.a, b: E.b, d, u };
  });
  return best;
}

/**
 * A straight run of streets from node k going away along direction dir (a unit [dx, dz]): the nodes one after the other
 * (k first) while the street goes on straight (within ~10°), till it is at least len m long. → [node indices].
 */
function straightRun(G, k, dir, len) {
  const run = [k];
  let acc = 0, cur = k, d = dir;
  while (acc < len) {
    let next = null, bestDot = 0.985;
    for (const { to } of G.adj[cur]) {
      if (run.includes(to)) continue;
      const u = unit2(G.nodes[to].p[0] - G.nodes[cur].p[0], G.nodes[to].p[1] - G.nodes[cur].p[1]);
      const dot = u[0] * d[0] + u[1] * d[1];
      if (dot > bestDot) (bestDot = dot), (next = to);
    }
    if (next == null) break;
    acc += hyp(G.nodes[next].p[0] - G.nodes[cur].p[0], G.nodes[next].p[1] - G.nodes[cur].p[1]);
    d = unit2(G.nodes[next].p[0] - G.nodes[cur].p[0], G.nodes[next].p[1] - G.nodes[cur].p[1]);
    run.push(next);
    cur = next;
  }
  return run;
}

/** Its streets' directions from node k (unit vectors). */
const dirsFrom = (G, k) => G.adj[k].map(({ to }) => unit2(G.nodes[to].p[0] - G.nodes[k].p[0], G.nodes[to].p[1] - G.nodes[k].p[1]));

/** The street from node k pointing most towards (x, z), and the run along it of at least len m (straight on past k if short). */
function runTowards(G, k, x, z, len) {
  const want = unit2(x - G.nodes[k].p[0], z - G.nodes[k].p[1]);
  let best = null, bd = -2;
  for (const d of dirsFrom(G, k)) {
    const dot = d[0] * want[0] + d[1] * want[1];
    if (dot > bd) (bd = dot), (best = d);
  }
  if (!best) return { run: [k], dir: want, extra: len };
  const run = straightRun(G, k, best, len);
  const runLen = wayLength(G, run);
  return { run, dir: best, extra: Math.max(0, len - runLen) };
}

/**
 * The control points of the flight: { pts: [{ p: [x, y, z], look: [x, y, z] | null, speed, lens, mode, label? }],
 * places: [{ label, kind, i (its first point) }] }. y: over the ground (plan.groundAt) plus the height.
 */
export function flightRoute(plan, R = plan.R ?? RULES) {
  const G = plan.graph, H = R.heights, S = R.speeds, RO = R.route, LK = R.look, LN = R.lens;
  const ground = plan.groundAt;
  const maxRoof = plan.buildings.reduce((m, b) => Math.max(m, b.height), 0);
  const hOpen = maxRoof + H.openOverRoofs, hHigh = maxRoof + H.highOverRoofs;
  const pts = [], places = [];
  const eyeAt = (x, z) => [x, ground(x, z) + LK.eye, z];
  const MODES = { high: { speed: S.high, lens: LN.high }, street: { speed: S.street, lens: LN.street }, park: { speed: S.park, lens: LN.park } };
  const put = (x, z, h, mode, look = null, label = null) => {
    const last = pts.at(-1);
    if (last && hyp(last.p[0] - x, last.p[2] - z) < 0.5 && Math.abs(last.h - h) < 0.5) {
      if (look) last.look = look;
      return;
    }
    const M = h > H.street + 2 ? (h >= hHigh - 1 ? MODES.high : { speed: lerp(MODES.street.speed, MODES.high.speed, clamp01((h - H.street) / (hHigh - H.street))), lens: lerp(MODES.street.lens, MODES.high.lens, clamp01((h - H.street) / (hHigh - H.street))) }) : MODES[mode] ?? MODES.street;
    pts.push({ p: [x, ground(x, z) + h, z], h, look, speed: M.speed, lens: M.lens, mode: h >= hHigh - 1 ? 'high' : mode, ...(label ? { label } : {}) });
  };
  const mark = (label, kind) => places.push({ label, kind, i: pts.length });
  const P = (k) => G.nodes[k].p;
  if (!G.nodes.length || !G.edges.length) {
    // (no streets: a flight round the place high over its roofs, looking at its middle)
    const [x0, z0, x1, z1] = plan.bounds, c = plan.centre;
    mark('over the town', 'high');
    for (const [x, z] of [[x0 - RO.openBack, z0], [x1, z0], [x1, z1], [x0, z1]]) put(x, z, hOpen, 'high', eyeAt(...c));
    return { pts, places, maxRoof, hOpen, hHigh };
  }

  // the low way along streets (the turns' guards are put on the whole route at the end: guardTurns)
  const streetWay = (way, look = null) => {
    for (const k of way) put(P(k)[0], P(k)[1], H.street, 'street', look);
  };
  // points along a polyline every at most `step` m, each with its share of the way (0..1) → [[x, z, u]]
  const along = (line, step = 12) => {
    const L = line.reduce((acc, q, i) => (i ? acc + hyp(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0), 0);
    const out = [[line[0][0], line[0][1], 0]];
    let acc = 0;
    for (let i = 1; i < line.length; i++) {
      const [x0, z0] = line[i - 1], [x1, z1] = line[i], l = hyp(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / step));
      for (let k = 1; k <= n; k++) out.push([lerp(x0, x1, k / n), lerp(z0, z1, k / n), L > 0 ? (acc + (l * k) / n) / L : 1]);
      acc += l;
    }
    return out;
  };
  const ss = (u) => u * u * (3 - 2 * u);
  // (a run's line: its nodes, on straight past its last one when it is short, at the city's edge: out of the city)
  const runLine = (T) => {
    const far = P(T.run.at(-1));
    return [...T.run.map(P), ...(T.extra > 0 ? [[far[0] + T.dir[0] * T.extra, far[1] + T.dir[1] * T.extra]] : [])];
  };
  // down a straight run into node k (coming from the run's far end, high): from high to street level along it
  const descendInto = (k, fromX, fromZ) => {
    const line = runLine(runTowards(G, k, fromX, fromZ, RO.descent)).reverse();
    for (const [x, z, u] of along(line)) put(x, z, lerp(hHigh, H.street, ss(u)), 'street');
    return line[0];
  };
  // up a straight run from node k towards (x, z): street level to high
  const climbFrom = (k, toX, toZ) => {
    const line = runLine(runTowards(G, k, toX, toZ, RO.descent));
    for (const [x, z, u] of along(line)) put(x, z, lerp(H.street, hHigh, ss(u)), 'street');
    return line.at(-1);
  };
  // from the low node a to the low node b: by the streets, or (far, or not joined) a hop high over the roofs
  const goLow = (a, b, look = null) => {
    if (a === b) return;
    const way = shortest(G, a, b);
    if (way && wayLength(G, way) <= RO.hopOver) return streetWay(way.slice(1), look);
    const top = climbFrom(a, ...P(b));
    // (high over the roofs to above the descent's start)
    const start = runLine(runTowards(G, b, top[0], top[1], RO.descent)).at(-1);
    put((top[0] + start[0]) / 2, (top[1] + start[1]) / 2, hHigh, 'high', eyeAt(...P(b)));
    descendInto(b, top[0], top[1]);
  };
  // the end of an edge to come into a street point q from node a by (the nearer by the streets: no turning back)
  const endFrom = (a, Q) => {
    const cost = (e) => (shortest(G, a, e) ? wayLength(G, shortest(G, a, e)) : 1e9) + hyp(P(e)[0] - Q.q[0], P(e)[1] - Q.q[1]);
    return cost(Q.a) <= cost(Q.b) ? Q.a : Q.b;
  };
  // the end of an edge to leave a street point q by, towards (x, z)
  const endTowards = (Q, x, z) => (hyp(P(Q.a)[0] - x, P(Q.a)[1] - z) <= hyp(P(Q.b)[0] - x, P(Q.b)[1] - z) ? Q.a : Q.b);

  // the places: the square (the node nearest the centre, a junction preferred), the parks (largest first), the harbour
  const square = nearestNode(G, ...plan.centre, (i) => (G.adj[i].length >= 3 ? 10 : 0));
  const parks = plan.parks.filter((p) => p.loop).sort((a, b) => b.area - a.area).slice(0, RO.parksMost);
  const order = [];
  let here = P(square);
  const left = parks.slice();
  while (left.length) {
    left.sort((a, b) => hyp(a.centre[0] - here[0], a.centre[1] - here[1]) - hyp(b.centre[0] - here[0], b.centre[1] - here[1]));
    const p = left.shift();
    order.push(p);
    here = p.centre;
  }

  // 1. in from outside, high over the roofs, along a street into the square from the side away from the first park (so
  // it goes on forward, never back the way it came), the longer straight run of those
  const [bx0, bz0, bx1, bz1] = plan.bounds;
  const first = order[0]?.centre ?? hb0(plan) ?? null;
  const toFirst = first ? unit2(first[0] - P(square)[0], first[1] - P(square)[1]) : null;
  let inDir = null, inScore = -Infinity;
  for (const d of dirsFrom(G, square)) {
    const L = Math.min(RO.descent * 2, wayLength(G, straightRun(G, square, d, Infinity)));
    const score = (toFirst ? -(d[0] * toFirst[0] + d[1] * toFirst[1]) * RO.descent * 2 : 0) + L;
    if (score > inScore) (inScore = score), (inDir = d);
  }
  const inRun = straightRun(G, square, inDir, RO.descent);
  const far0 = P(inRun.at(-1));
  // (how far out along that line the city's bounds end)
  const toEdge = (q, d) => {
    let t = Infinity;
    if (d[0] > 1e-6) t = Math.min(t, (bx1 - q[0]) / d[0]);
    if (d[0] < -1e-6) t = Math.min(t, (bx0 - q[0]) / d[0]);
    if (d[1] > 1e-6) t = Math.min(t, (bz1 - q[1]) / d[1]);
    if (d[1] < -1e-6) t = Math.min(t, (bz0 - q[1]) / d[1]);
    return Number.isFinite(t) ? Math.max(0, t) : 0;
  };
  const out0 = toEdge(far0, inDir) + RO.openBack;
  mark('over the roofs', 'high');
  put(far0[0] + inDir[0] * out0, far0[1] + inDir[1] * out0, hOpen, 'high', eyeAt(...plan.centre));
  put(far0[0] + inDir[0] * out0 * 0.4, far0[1] + inDir[1] * out0 * 0.4, lerp(hOpen, hHigh, 0.5), 'high', eyeAt(...plan.centre));
  // 2. down the street to the square, looking at the centre's shops
  mark('down to the streets', 'street');
  descendInto(square, far0[0] + inDir[0] * out0, far0[1] + inDir[1] * out0);
  mark('the square and the shops', 'square');
  pts.at(-1).look = eyeAt(...plan.centre);
  let at = square;
  // (no parks: through the streets to the farthest corner within a street walk of the square, then on)
  if (!order.length) {
    const D = distancesFrom(G, square);
    let far = -1;
    D.forEach((d, i) => d <= RO.hopOver * 1.5 && (far < 0 || d > D[far]) && (far = i));
    if (far >= 0 && far !== square) {
      mark('through the streets', 'street');
      goLow(square, far);
      at = far;
    }
  }

  // 3. the parks: by the streets to the gate's street, in, round part of its walking round, out at another gate
  const hb = plan.harbour;
  const goalOf = (q) => hb ?? [2 * q[0] - plan.centre[0], 2 * q[1] - plan.centre[1]];
  for (const [pi, park] of order.entries()) {
    const loop = park.loop.pts;
    // (the gate nearest where it comes from; its street point)
    const from = P(at);
    const gIn = park.gates.slice().sort((a, b) => hyp(a[0] - from[0], a[1] - from[1]) - hyp(b[0] - from[0], b[1] - from[1]))[0];
    const qIn = nearestOnStreets(G, ...gIn);
    const nIn = endFrom(at, qIn);
    goLow(at, nIn);
    const label = park.name ?? `the ${park.size} park`;
    mark(label, 'park');
    put(qIn.q[0], qIn.q[1], H.street, 'street', eyeAt(...park.centre));
    put(gIn[0], gIn[1], H.park, 'park', eyeAt(...park.centre));
    // (round its walking round from the point nearest the gate, the rules' share of it)
    let k0 = 0;
    loop.forEach((q, i) => hyp(q[0] - gIn[0], q[1] - gIn[1]) < hyp(loop[k0][0] - gIn[0], loop[k0][1] - gIn[1]) && (k0 = i));
    const per = loop.reduce((s, q, i) => (i ? s + hyp(q[0] - loop[i - 1][0], q[1] - loop[i - 1][1]) : s), 0) + (park.loop.closed ? hyp(loop[0][0] - loop.at(-1)[0], loop[0][1] - loop.at(-1)[1]) : 0);
    const want = per * RO.parkLoopShare;
    // (what it looks at from a point of the round going dir: the nearest of the park's places ahead of it and not too near
    // (playground, pitch, court, pond, square), else the park's middle, else along its way)
    const spotNear = (x, z, dir) => {
      let best = null, bd = Infinity;
      for (const sp of [...park.spots, { c: park.centre }]) {
        const dx = sp.c[0] - x, dz = sp.c[1] - z, d = hyp(dx, dz);
        if (d < LK.spotMin || (dx * dir[0] + dz * dir[1]) / d < -0.2) continue;
        if (d < bd) (bd = d), (best = sp);
      }
      return best ? eyeAt(...best.c) : null;
    };
    // (the share of its round flown: from the point nearest the gate, on round it)
    const line = [loop[k0]];
    let acc = 0;
    for (let n = 1; n <= loop.length && acc < want; n++) {
      const kk = park.loop.closed ? (k0 + n) % loop.length : k0 + n;
      if (kk >= loop.length) break;
      const q = loop[kk], prev = line.at(-1);
      const seg = hyp(q[0] - prev[0], q[1] - prev[1]);
      const take = Math.min(seg, want - acc);
      line.push(seg > 0 ? [lerp(prev[0], q[0], take / seg), lerp(prev[1], q[1], take / seg)] : q.slice());
      acc += take;
    }
    const pieces = along(line, LK.parkEvery);
    pieces.forEach(([x, z], i) => {
      const nb = pieces[Math.min(pieces.length - 1, i + 1)], pb = pieces[Math.max(0, i - 1)];
      put(x, z, H.park, 'park', spotNear(x, z, unit2(nb[0] - pb[0], nb[1] - pb[1])));
    });
    const last = line.at(-1);
    // (out at the gate nearest where its round ended, another than the way in when there is one)
    const gOut = park.gates.filter((g) => g !== gIn).sort((a, b) => hyp(a[0] - last[0], a[1] - last[1]) - hyp(b[0] - last[0], b[1] - last[1]))[0] ?? gIn;
    const qOut = nearestOnStreets(G, ...gOut);
    put(gOut[0], gOut[1], H.park, 'park');
    put(qOut.q[0], qOut.q[1], H.street, 'street');
    const next = order[pi + 1]?.centre ?? goalOf(qOut.q);
    at = endTowards(qOut, ...next);
    put(P(at)[0], P(at)[1], H.street, 'street');
  }

  // 4. the end: up a straight street and on high, looking back over the city, or out past its harbour
  const goal = goalOf(P(at));
  mark(hb ? 'out to the harbour' : 'up over the city', 'high');
  const top = climbFrom(at, ...goal);
  if (hb) {
    const d = unit2(hb[0] - plan.centre[0], hb[1] - plan.centre[1]);
    put((top[0] + hb[0]) / 2, (top[1] + hb[1]) / 2, hHigh, 'high', eyeAt(...hb));
    put(hb[0] + d[0] * RO.harbourBack, hb[1] + d[1] * RO.harbourBack, hHigh + RO.endRise * 0.5, 'high', eyeAt(...hb));
  } else {
    const before = pts.at(-2)?.p ?? [plan.centre[0], 0, plan.centre[1]];
    const d = unit2(top[0] - before[0], top[1] - before[2]);
    // (a gentle rise: its pitch eased over two and a half descents' length)
    put(top[0] + d[0] * RO.descent, top[1] + d[1] * RO.descent, hHigh + RO.endRise * 0.25, 'high', eyeAt(...plan.centre));
    put(top[0] + d[0] * RO.descent * 2.5, top[1] + d[1] * RO.descent * 2.5, hHigh + RO.endRise, 'high', eyeAt(...plan.centre));
  }
  return guardTurns({ pts, places, maxRoof, hOpen, hHigh }, RO.turnGuard);
}

/**
 * Guards either side of each turn of the route below the roofs (a point where its way turns by more than ~20°): two points
 * g m before and after it on its two straight pieces in place of it, so the curve through them stays inside the junction
 * (or the park's corner) and does not swing out over the pavement into a building. The places' first points kept.
 */
export function guardTurns(route, g) {
  const { pts, places } = route;
  const out = [], at = [];
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i];
    at[i] = out.length;
    if (i === 0 || i === pts.length - 1 || q.h > route.maxRoof + 1) {
      out.push(q);
      continue;
    }
    const A = pts[i - 1].p, B = pts[i + 1].p, p = q.p;
    const lin = hyp(p[0] - A[0], p[2] - A[2]), lout = hyp(B[0] - p[0], B[2] - p[2]);
    const din = unit2(p[0] - A[0], p[2] - A[2]), dout = unit2(B[0] - p[0], B[2] - p[2]);
    if (lin < 1 || lout < 1 || din[0] * dout[0] + din[1] * dout[1] >= 0.94) {
      out.push(q);
      continue;
    }
    const gi = Math.min(g, lin / 3), go = Math.min(g, lout / 3);
    const yi = lerp(p[1], A[1], gi / lin), yo = lerp(p[1], B[1], go / lout);
    if (din[0] * dout[0] + din[1] * dout[1] < -0.5) {
      // (turning back: round in the junction, in on one side of the street and out on the other, its apex a little past it)
      const w = g * 0.35, left = [-din[1], din[0]];
      out.push({ ...q, p: [p[0] - din[0] * gi - left[0] * w, yi, p[2] - din[1] * gi - left[1] * w] });
      out.push({ ...q, p: [p[0] + din[0] * w * 0.5, p[1], p[2] + din[1] * w * 0.5], label: undefined });
      out.push({ ...q, p: [p[0] + dout[0] * go + left[0] * w, yo, p[2] + dout[1] * go + left[1] * w], label: undefined });
      continue;
    }
    out.push({ ...q, p: [p[0] - din[0] * gi, yi, p[2] - din[1] * gi] });
    out.push({ ...q, p: [p[0] + dout[0] * go, yo, p[2] + dout[1] * go], label: undefined });
  }
  return { ...route, pts: out, places: places.map((m) => ({ ...m, i: at[Math.min(m.i, pts.length - 1)] ?? out.length - 1 })) };
}

const hb0 = (plan) => plan.harbour ?? null;
const norm3 = (v) => {
  const L = hyp(v[0], v[1], v[2]);
  return L > 1e-9 ? [v[0] / L, v[1] / L, v[2] / L] : [0, -0.3, 1];
};
/** From p to q: its direction and length (at least 1 m). */
const dirLen = (p, q) => {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  return { d: norm3(d), L: Math.max(1, hyp(d[0], d[1], d[2])) };
};

/* ------------------------------------------------------------------ timing, looks, keys */

/**
 * The flight's keys: the route's curve (path.js: centripetal Catmull-Rom by arc length) timed by its speeds (smoothed,
 * eased in and out), a key every rules' keys.every s with its position, where it looks (smoothed) and its focal length.
 * → { keys: [{ t, pos, target, focal, ease }] (in the plan's frame, absolute), duration, marks: [{ t, label, kind }],
 * samples: [{ t, p }] (the curve, for the checks) }.
 */
export function flightKeys(route, plan, R = plan.R ?? RULES) {
  const pts = route.pts;
  const path = buildPath({ points: pts.map((q) => ({ p: q.p })), closed: false }, { per: 16 });
  const n = path.pts.length;
  // (each sample's control segment: speed, focal length and look interpolated between its two points)
  const seg = new Int32Array(n), segU = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    while (j < path.knots.length - 2 && path.s[i] >= path.knots[j + 1]) j++;
    seg[i] = j;
    const a = path.knots[j], b = path.knots[j + 1] ?? path.length;
    segU[i] = b > a ? clamp01((path.s[i] - a) / (b - a)) : 0;
  }
  const at = (i, f) => lerp(f(pts[seg[i]]), f(pts[Math.min(pts.length - 1, seg[i] + 1)]), segU[i]);
  let speed = Array.from({ length: n }, (_, i) => at(i, (q) => q.speed));
  // (smoothed: a window of smoothSec at the speed there, both ways)
  const smooth = (arr, sec) => {
    const out = arr.slice();
    for (let i = 0; i < n; i++) {
      const half = (sec * arr[i]) / 2;
      let sum = 0, cnt = 0;
      for (let k = i; k >= 0 && path.s[i] - path.s[k] <= half; k--) (sum += arr[k]), cnt++;
      for (let k = i + 1; k < n && path.s[k] - path.s[i] <= half; k++) (sum += arr[k]), cnt++;
      out[i] = sum / cnt;
    }
    return out;
  };
  speed = smooth(speed, R.speeds.smoothSec);
  // (eased in from still and out to still: constant acceleration over rampSec)
  const ramp = (v) => 0.5 * v * R.speeds.rampSec;
  const v0 = speed[0], v1 = speed[n - 1];
  for (let i = 0; i < n; i++) {
    const a = clamp01(path.s[i] / Math.max(1e-6, ramp(v0))), b = clamp01((path.length - path.s[i]) / Math.max(1e-6, ramp(v1)));
    speed[i] *= Math.max(0.12, Math.sqrt(Math.min(a, b)));
  }
  const time = new Float64Array(n);
  for (let i = 1; i < n; i++) time[i] = time[i - 1] + (path.s[i] - path.s[i - 1]) / Math.max(0.3, (speed[i] + speed[i - 1]) / 2);
  const duration = time[n - 1];
  const posAt = (t) => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (time[m] <= t) lo = m;
      else hi = m;
    }
    const u = time[hi] > time[lo] ? clamp01((t - time[lo]) / (time[hi] - time[lo])) : 0;
    const a = path.pts[lo], b = path.pts[hi];
    return { p: [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)], i: u < 0.5 ? lo : hi, s: lerp(path.s[lo], path.s[hi], u) };
  };
  // (a sample's look: its point's own, else ahead along the way: at eye height low, on the ground further ahead high)
  const ground = plan.groundAt;
  const sAt = (s) => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (path.s[m] <= s) lo = m;
      else hi = m;
    }
    const u = path.s[hi] > path.s[lo] ? clamp01((s - path.s[lo]) / (path.s[hi] - path.s[lo])) : 0;
    const a = path.pts[lo], b = path.pts[hi];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  };
  const lookOf = (q, s, p) => {
    if (q.look) return q.look;
    if (q.mode === 'high') {
      const f = sAt(Math.min(path.length, s + R.look.highAhead));
      return [f[0], ground(f[0], f[2]) + R.look.eye, f[2]];
    }
    const f = sAt(Math.min(path.length, s + R.look.ahead));
    const d = unit2(f[0] - p[0], f[2] - p[2]);
    const far = s + R.look.ahead > path.length ? [p[0] + d[0] * R.look.ahead, p[2] + d[1] * R.look.ahead] : [f[0], f[2]];
    return [far[0], ground(far[0], far[1]) + R.look.eye, far[1]];
  };
  const count = Math.max(2, Math.ceil(duration / R.keys.every) + 1);
  const every = duration / (count - 1);
  const raw = [];
  for (let k = 0; k < count; k++) {
    const t = k === count - 1 ? duration : k * every;
    const P = posAt(t);
    const i = P.i;
    const A = pts[seg[i]], B = pts[Math.min(pts.length - 1, seg[i] + 1)];
    const la = lookOf(A, P.s, P.p), lb = lookOf(B, P.s, P.p);
    // (between its two points' looks by direction, not by point: a blend of two looks either side never passes the camera)
    const da = dirLen(P.p, la), db = dirLen(P.p, lb), u = segU[i];
    raw.push({ t, pos: P.p, dir: norm3([lerp(da.d[0], db.d[0], u), lerp(da.d[1], db.d[1], u), lerp(da.d[2], db.d[2], u)]), dist: Math.exp(lerp(Math.log(da.L), Math.log(db.L), u)), focal: at(i, (q) => q.lens) });
  }
  // (the look eased both ways over the rules' smoothSec, its direction and its distance: it never snaps from one thing to
  // the next, and never comes nearer than the rules' spotMin / 2)
  const tc = R.look.smoothSec, kf = 1 - Math.exp(-every / Math.max(1e-6, tc));
  const both = (vals) => {
    const f = vals.map((v) => v.slice());
    for (let k = 1; k < count; k++) for (let c = 0; c < f[k].length; c++) f[k][c] = f[k - 1][c] + (vals[k][c] - f[k - 1][c]) * kf;
    for (let k = count - 2; k >= 0; k--) for (let c = 0; c < f[k].length; c++) f[k][c] = f[k + 1][c] + (f[k][c] - f[k + 1][c]) * kf;
    return f;
  };
  const dirs = both(raw.map((r) => r.dir)).map(norm3), dists = both(raw.map((r) => [Math.log(Math.max(R.look.spotMin / 2, r.dist))]));
  const keys = raw.map((r, k) => {
    const L = Math.exp(dists[k][0]);
    return { t: r3(r.t), pos: r.pos.map(r2), target: r.pos.map((v, c) => r2(v + dirs[k][c] * L)), focal: Math.round(r.focal), ease: 'linear' };
  });
  const marks = route.places.map((m) => {
    const ci = Math.min(m.i, pts.length - 1);
    const s = path.knots[ci] ?? 0;
    let k = 0;
    while (k < n - 1 && path.s[k] < s) k++;
    return { t: r3(time[k]), label: m.label, kind: m.kind };
  });
  const samples = [];
  for (let i = 0; i < n; i++) samples.push({ t: time[i], p: path.pts[i] });
  return { keys, duration: r3(duration), marks, samples };
}

/**
 * The film camera (library/models/camera.json) that flies it: move 'keys', its keys relative to its own place (the
 * first key's x and z; y 0 over the place's ground: its origin is the world's cell height over the floor, worldH).
 */
export function flightCamera(flight, { name = RULES.name, worldH = 0 } = {}) {
  const k0 = flight.keys[0];
  const ox = r2(k0.pos[0]), oz = r2(k0.pos[2]), oy = worldH;
  const rel = (p) => [r2(p[0] - ox), r2(p[1] - oy), r2(p[2] - oz)];
  return {
    type: 'camera',
    params: { name, lens: '24 mm', focal: k0.focal, move: 'keys', path: 'spline', look: 'forward', dof: false, focusMode: 'target', moveEase: 'linear', motionBlur: 'velocity', grade: 'Neutral', vignette: 0.2, grain: 0.04, bloom: 0.3 },
    x: ox,
    y: 0,
    z: oz,
    rotation: 0,
    keys: flight.keys.map((K) => ({ t: K.t, pos: rel(K.pos), target: rel(K.target), focal: K.focal, ease: K.ease })),
    flyThrough: { by: 'tools/authoring/makeFlyThrough.mjs', duration: flight.duration, places: flight.marks.map((m) => m.label) },
  };
}

/** The place's movie sequence that plays it: one clip of the camera, captions naming where it comes to. */
export function flightSequence(flight, { name = RULES.name, R = RULES } = {}) {
  const M = R.movie;
  const seq = { name, clips: [{ camera: name, start: 0, dur: flight.duration, from: 0, transition: 'cut', tdur: 0.6 }], clock: 'movie', simSpeed: M.simSpeed, fadeIn: M.fadeIn, fadeOut: M.fadeOut, restart: false };
  if (M.captions && flight.marks.length) {
    const marks = flight.marks.filter((m, i, a) => i === 0 || m.t - a[i - 1].t > 0.5);
    seq.script = {
      beats: marks.map((m, i) => {
        const end = marks[i + 1]?.t ?? flight.duration;
        return { id: `fly-${i + 1}`, title: m.label, dur: r3(Math.max(0.5, end - m.t)), cues: [{ at: 0, do: [{ act: 'caption', text: cap(m.label) }] }, { at: r3(Math.max(0.2, Math.min(4, end - m.t - 0.2))), do: [{ act: 'caption', text: null }] }] };
      }),
    };
  }
  return seq;
}
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

/**
 * The camera and the sequence put into a zone (or a scene of one place: its top level), the old ones of the same name
 * replaced; the movie made if it had none (then the flight is what Play movie plays). → the holder.
 */
export function addFlight(holder, camera, sequence) {
  holder.objects = (holder.objects ?? []).filter((o) => !(o.type === 'camera' && (o.params?.name ?? o.name) === camera.params.name));
  holder.objects.push(camera);
  const M = holder.movie && Array.isArray(holder.movie.sequences) ? holder.movie : { version: 2, active: 0, sequences: [] };
  const k = M.sequences.findIndex((s) => s.name === sequence.name);
  if (k >= 0) M.sequences[k] = sequence;
  else M.sequences.push(sequence);
  if (M.active == null || M.active >= M.sequences.length) M.active = 0;
  holder.movie = M;
  return holder;
}

/** All of it from a city layout: → { plan, route, flight, camera, sequence }. */
export function makeCityFlight(layout, { harbour = null, worldH = 0, name = RULES.name, R = RULES } = {}) {
  const plan = cityPlan(layout, { harbour, R });
  return makeFlight(plan, { worldH, name, R });
}
/** All of it from a plan (cityPlan's or townPlan's). */
export function makeFlight(plan, { worldH = 0, name = RULES.name, R = plan.R ?? RULES } = {}) {
  const route = flightRoute(plan, R);
  const flight = flightKeys(route, plan, R);
  return { plan, route, flight, camera: flightCamera(flight, { name, worldH }), sequence: flightSequence(flight, { name, R }) };
}

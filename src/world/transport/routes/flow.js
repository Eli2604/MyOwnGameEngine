/**
 * Traffic on the routes (FEAT-238 RT3): vehicles on the roads of a route network (world/transport/routes/routeNet.js routeNet: the
 * routes drawn in the Terrain editor), by each road's density over the day and its mix of vehicles, with jams that
 * form and clear by themselves. Its data (the kinds from their rig files, a road's curve and mix, how they are saved)
 * is world/transport/routes/flowSpec.js. Every road has traffic unless its setting says none (WP-TRAFFIC2). A city's own cars
 * (world/transport/routes/traffic.js) stay its records on its streets but drive by this model's rules: far off as flow
 * (farSpeed), near with MOBIL.
 *
 *  - The roads: the net's road edges (kind road | highway | street | avenue), each as one link a way (a two-way road:
 *    its lanes halved, one link each way; one lane: one way), its lanes, their width and its speed limit (the
 *    edge's, or the road's own `limit`). A link goes on into the links that leave its end node (not back the way it
 *    came, unless that is the only way). Not a second road graph: a directed view of the net's edges.
 *  - Demand: each road with traffic has an entry at each of its open ends (a node no other road meets: the
 *    network's edge); vehicles come in there as a Poisson stream at its curve's rate (vehicles an hour at the hour
 *    of the day, linearly between the hours), their kind kept to the mix's shares (the kind furthest behind its share
 *    next), and drive to a sink (another open end) by the quickest way (length / limit). A vehicle that cannot come
 *    in yet (its lane full) waits at the entry (counted as `waiting`).
 *  - Near (within `near` m of the focus, the camera): each vehicle on its own (micro): the intelligent driver model
 *    (IDM: its kind's cruise, a, b, T, s0 from its rig), lane changes by MOBIL (politeness, threshold, the braking it
 *    may ask of the one behind), a lane that ends at a lane drop is left before its end (its drivers merge in turn: a
 *    zip), red lights and amber ones it can stop for, give-way at a junction without lights (the narrower road gives
 *    way), incidents (a lane or the road blocked for a time) as a stopped obstacle.
 *  - Far: the same vehicles as flow (meso): no lanes, no car-following; each link's speed from its density (the
 *    triangular fundamental diagram one vehicle at a time: its speed the room to the one ahead times the lanes, less
 *    its length and gap, over its time gap; at most its cruise and the limit), none past the one ahead, leaving the
 *    link at most at its capacity (1 / (T + (length + gap) / v) a lane; at a lane drop its lanes out × `mergeCap`)
 *    and only into room (a link holds `jamDensity` vehicles a metre a lane). A queue at a bottleneck forms and drains
 *    here too.
 *  - LOD: a link is near when the focus is within `near` m of it, far again past `near + margin` (and at most
 *    `maxNear` vehicles near: the nearest links first). The vehicles are the same records either way (their place,
 *    speed, kind and way kept): a swap moves none, adds none, drops none. Going near, each is given the lane with
 *    the most room ahead of it; its drawn place eases across (lat).
 *
 *   const T = createFlow(net, { specs, defaults, lod, seed, hour })   specs: { routeId: spec } over the routes' own;
 *                                       defaults (true): a road whose traffic is not set has the defaults (false:
 *                                       none); a road set to none has none; lod 'auto' | 'near' | 'far'
 *   stepFlow(T, dt)                     dt s of the clock on (substeps of `substep` s, at most 60 a call)
 *   T.focus = [x, z]                    where the camera is (lod 'auto')
 *   setRouteTraffic(T, routeId, spec)   a road's curve and mix now (null: its traffic off; the ones on it drive on)
 *   routeTraffic(T, routeId)            its spec (normalized) or null
 *   flowCounts(T)                       live counts: vehicles, near, far, waiting, average speed, by kind, per road
 *                                       (vehicles, average speed, queue m), the queues
 *   addIncident(T, { link | route, s, lane, until }) / clearIncident(T, id)   a lane (lane -1: all) blocked at s
 *   vehiclePose(T, c, out)              { x, z, y, yaw } of a vehicle (y: its road's height over the net's base)
 *   farSpeed(room, gap, headway, vmax)  the far model's speed (the city's far cars run by it: world/transport/routes/traffic.js)
 *   queueOf({ vehs (front first), limit }) its longest queue [m, vehicles, head s] (the city's streets' counts too)
 *   attachRoadTraffic(world, net, o)    the world's traffic (world.roadTraffic) for a net, made once a net; null
 *                                       when no road has traffic (every road has the defaults unless it says none;
 *                                       world.roadTrafficDefaults false: only the roads set); the world step
 *                                       'roads' runs it on the sim's clock
 *
 * Pure: no three.js, no DOM. The numbers are files': src/files/rules/traffic.json (model, defaults) and the rigs.
 */
import { trafficKinds, normalizeTrafficSpec, effectiveTraffic, trafficSetting, curveAt, TRAFFIC_RULES } from './flowSpec.js';
import { onWorldStep } from '../../../sim/worldSteps.js';
import { timeOf } from '../../../sim/clock.js';
import { turnAt } from './turnAt.js';

const M = TRAFFIC_RULES.model;
const DAY = 86400;
const ROADS = new Set(['road', 'highway', 'street', 'avenue']);
const hyp = Math.hypot;

/** A small seeded random (mulberry32). */
function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ the links */

function buildLinks(net) {
  const links = [];
  const byNode = new Map(); // node id → { in: [link], out: [link], deg: road edges }
  const N = (id) => {
    let q = byNode.get(id);
    if (!q) byNode.set(id, (q = { id, in: [], out: [], deg: 0, edges: [] }));
    return q;
  };
  const nodes = new Map((net?.nodes ?? []).map((n) => [n.id, n]));
  for (const E of net?.edges ?? []) {
    if (!ROADS.has(E.kind)) continue;
    const A = nodes.get(E.a), B = nodes.get(E.b);
    if (!A || !B) continue;
    const len = hyp(B.x - A.x, B.z - A.z);
    if (len < 0.5) continue;
    const two = !E.oneway;
    const lanes = two ? Math.max(1, Math.floor((E.lanes ?? 2) / 2)) : Math.max(1, E.lanes ?? 1);
    const laneW = Math.max(2.2, (E.width ?? lanes * 3.4) / (two ? 2 * lanes : lanes));
    N(A.id).deg++, N(B.id).deg++;
    N(A.id).edges.push(E), N(B.id).edges.push(E);
    for (const dir of two ? [1, -1] : [1]) {
      const [P, Q] = dir > 0 ? [A, B] : [B, A];
      const L = {
        id: links.length, edge: E.id, route: E.route, routeName: E.routeName ?? E.route, from: P.id, to: Q.id, dir, len, lanes, laneW, two,
        x0: P.x, z0: P.z, ux: (Q.x - P.x) / len, uz: (Q.z - P.z) / len, y: E.height ?? 0, limit: E.speed ?? 13.9, limit0: E.speed ?? 13.9, edgeLanes: E.lanes ?? 2,
        vehs: [], lane: null, near: false, outTok: 0, inTok: 0, q: 0, out: [], dist: Infinity,
      };
      links.push(L);
      N(P.id).out.push(L);
      N(Q.id).in.push(L);
    }
  }
  // (on into the links leaving its end, not back along its own road: a dead end is a sink)
  for (const L of links) {
    L.out = byNode.get(L.to).out.filter((o) => o.edge !== L.edge);
    // (a lane drop at its end: its lanes out there, the fewest of the links it goes on into)
    L.outLanes = Math.min(L.lanes, ...L.out.map((o) => o.lanes));
    // (a lane drop: the road goes on as one with fewer lanes; at a junction (more than one way on) every lane goes
    // on into the lane of its turn: WP-TRAFFIC2)
    L.drop = L.out.length === 1 && L.outLanes < L.lanes;
  }
  // (each node's widest road coming in: the major road at a junction without lights)
  for (const q of byNode.values()) q.wide = Math.max(0, ...q.in.map((o) => o.edgeLanes));
  return { links, byNode };
}

/** The lanes of L that go on into nx: at a lane drop its lanes there, else all (each into its turn's lane of nx). */
const lanesOn = (L, nx) => (L.drop ? nx.lanes : L.lanes);

/** A link's capacity a lane (veh/s) at its limit: 1 / (T + (length + gap) / v), by the mean kind. */
function laneCap(T, L) {
  const v = Math.max(2, L.limit);
  return 1 / (T.meanK.headway + (T.meanK.len + T.meanK.gap) / v);
}

/* ------------------------------------------------------------------ making it */

export function createFlow(net, o = {}) {
  const kinds = trafficKinds();
  const K = Object.values(kinds);
  const meanK = { len: 0, gap: 0, headway: 0 };
  for (const k of K) for (const f of Object.keys(meanK)) meanK[f] += k[f] / K.length;
  const { links, byNode } = buildLinks(net);
  const T = {
    net, links, nodes: byNode, kinds, meanK, rand: rng(o.seed ?? 1), t: ((o.hour ?? 8) * 3600) % DAY, clock: 0,
    vehs: [], nid: 0, specs: new Map(), spawners: [], sinks: [], trees: new Map(), signals: new Map(),
    focus: o.focus ?? null, lod: o.lod ?? 'auto', lodT: -1, incidents: [], iid: 0, defaults: o.defaults ?? true, none: new Set(),
    stats: { spawned: 0, exited: 0, byKind: {}, spawnedByKind: {} }, model: { ...M, ...(o.model ?? {}) },
  };
  for (const L of links) L.q = laneCap(T, L);
  // the sinks: the network's open ends (a node only one road comes to); a closed network: every node
  for (const q of byNode.values()) if (q.deg === 1) T.sinks.push(q.id);
  if (!T.sinks.length) T.sinks = [...byNode.keys()];
  makeSignals(T, net);
  // the roads' traffic: every road has it unless its setting says none (WP-TRAFFIC2: its own `traffic`; not set:
  // the defaults, o.defaults false: none), then o.specs over them
  const roads = new Set(links.map((L) => L.route));
  const own = new Map((net?.routes ?? []).map((r) => [r.id, r.traffic]));
  // (a road left alone: its kind's density, FEAT-247 (5): a side street less than a main road)
  const kindOf = new Map((net?.routes ?? []).map((r) => [r.id, r.kind ?? 'road']));
  for (const id of roads) {
    const set = trafficSetting(own.get(id));
    if (set === null) T.none.add(id);
    else setRouteTraffic(T, id, effectiveTraffic(own.get(id), T.defaults, kindOf.get(id)));
  }
  for (const [id, s] of Object.entries(o.specs ?? {})) setRouteTraffic(T, id, s);
  setLod(T, true);
  return T;
}

/** The traffic lights: at a crossing with lights (vehicles stop while people cross); at a junction of three roads or more where a road has them (two phases, by the roads' axes). */
function makeSignals(T, net) {
  const lit = new Set((net?.routes ?? []).filter((r) => r.trafficLights || r.trafficLight).map((r) => r.id));
  for (const c of net?.trafficLights ?? []) if (T.nodes.has(c.node)) T.signals.set(c.node, { kind: 'crossing', off: (c.node * 13) % 60 });
  for (const q of T.nodes.values()) {
    if (q.deg < 3 || !q.in.length || T.signals.has(q.id) || !q.edges.some((E) => lit.has(E.route))) continue;
    const a0 = q.in[0];
    const phase = new Map(q.in.map((L) => [L.id, Math.abs(L.ux * a0.ux + L.uz * a0.uz) > 0.7 ? 0 : 1]));
    T.signals.set(q.id, { kind: 'junction', off: (q.id * 17) % 60, phase });
  }
}

/** A road's traffic now (spec null: off). Its entries: its open ends (else its first node's), each the road's rate over their number. */
export function setRouteTraffic(T, routeId, spec) {
  const S = normalizeTrafficSpec(spec);
  const old = T.spawners.filter((p) => p.route === routeId);
  T.spawners = T.spawners.filter((p) => p.route !== routeId);
  if (S) T.none?.delete(routeId);
  if (!S) {
    T.specs.delete(routeId);
    T.none?.add(routeId);
    for (const p of old) T.stats.waitingDropped = (T.stats.waitingDropped ?? 0) + p.queue.length;
    return null;
  }
  T.specs.set(routeId, S);
  const mine = T.links.filter((L) => L.route === routeId);
  if (!mine.length) return S;
  // (its own limit, else its kind's; the quickest ways found again)
  for (const L of mine) (L.limit = S.limit ? S.limit / 3.6 : L.limit0), (L.q = laneCap(T, L));
  T.trees.clear();
  let entries = mine.filter((L) => T.nodes.get(L.from).deg === 1);
  if (!entries.length) {
    const first = mine.reduce((a, L) => (L.edge < a.edge ? L : a), mine[0]);
    entries = mine.filter((L) => L.from === first.from);
  }
  for (const L of entries) {
    const was = old.find((p) => p.link === L);
    T.spawners.push({
      route: routeId, link: L, share: 1 / entries.length, acc: was?.acc ?? 0, need: was?.need ?? -Math.log(1 - T.rand()),
      counts: was?.counts ?? {}, n: was?.n ?? 0, queue: was?.queue ?? [],
    });
  }
  return S;
}
export const routeTraffic = (T, routeId) => T.specs.get(routeId) ?? null;

/* ------------------------------------------------------------------ routing */

/** The quickest ways from a link (Dijkstra over the links, cost length / limit): prev link of each link. */
function treeFrom(T, L0) {
  let tr = T.trees.get(L0.id);
  if (tr) return tr;
  const n = T.links.length;
  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[L0.id] = L0.len / L0.limit;
  for (;;) {
    let u = -1, ud = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < ud) (ud = dist[i]), (u = i);
    if (u < 0) break;
    done[u] = 1;
    for (const o of T.links[u].out) {
      const d = ud + o.len / o.limit;
      if (d < dist[o.id]) (dist[o.id] = d), (prev[o.id] = u);
    }
  }
  tr = { dist, prev, ends: [] };
  // (the sinks it reaches: the links into them)
  for (const s of T.sinks) {
    if (s === L0.from) continue;
    let best = null;
    for (const L of T.nodes.get(s).in) if (dist[L.id] < Infinity && (!best || dist[L.id] < dist[best.id])) best = L;
    if (best) tr.ends.push(best.id);
  }
  T.trees.set(L0.id, tr);
  return tr;
}
function pathTo(tr, end) {
  const p = [];
  for (let i = end; i >= 0; i = tr.prev[i]) p.push(i);
  return p.reverse();
}

/* ------------------------------------------------------------------ demand */

/** Its next kind: the one furthest behind its share of what this entry has sent (ties: at random). */
function pickKind(T, p, mix) {
  let best = null, bd = -Infinity;
  for (const [k, sh] of Object.entries(mix)) {
    if (!T.kinds[k]) continue;
    const d = sh * (p.n + 1) - (p.counts[k] ?? 0) + T.rand() * 1e-3;
    if (d > bd) (bd = d), (best = k);
  }
  return best;
}

function spawn(T, h) {
  const hour = (T.t / 3600) % 24;
  for (const p of T.spawners) {
    const S = T.specs.get(p.route);
    // (× its density slider: scale)
    const rate = (curveAt(S.curve, hour) * (S.scale ?? 1) * p.share) / 3600;
    p.acc += rate * h;
    while (p.acc >= p.need) {
      p.acc -= p.need;
      p.need = -Math.log(1 - T.rand());
      const kind = pickKind(T, p, S.mix);
      if (!kind) break;
      p.counts[kind] = (p.counts[kind] ?? 0) + 1;
      p.n++;
      p.queue.push(kind);
    }
    // in at the entry while there is room (one a substep)
    if (p.queue.length) {
      const c = newVehicle(T, p.queue[0], p.link);
      if (c && enter(T, c, p.link, 0, true)) {
        p.queue.shift();
        T.vehs.push(c);
        T.stats.spawned++;
        T.stats.spawnedByKind[c.kind] = (T.stats.spawnedByKind[c.kind] ?? 0) + 1;
      }
    }
  }
}

function newVehicle(T, kind, L) {
  const K = T.kinds[kind];
  const tr = treeFrom(T, L);
  let path;
  if (tr.ends.length) path = pathTo(tr, tr.ends[Math.floor(T.rand() * tr.ends.length)]);
  else path = [L.id];
  const id = ++T.nid;
  return { id, kind, K, path, pi: 0, link: null, s: 0, v: 0, a: 0, lane: 0, lat: 0, vf: 0.92 + ((id * 37) % 17) / 100, think: T.clock + T.rand() * M.think, born: T.clock };
}

/* ------------------------------------------------------------------ the driver model */

function idm(c, v0, gap, dv) {
  const K = c.K;
  const free = 1 - (c.v / Math.max(0.1, v0)) ** 4;
  if (gap === Infinity) return K.accel * free;
  if (gap <= 0.05) return -9;
  const ss = K.gap + Math.max(0, c.v * K.headway + (c.v * dv) / (2 * Math.sqrt(K.accel * K.decel)));
  return Math.max(-9, K.accel * (free - (ss / gap) ** 2));
}
const want = (c, L) => Math.min(c.K.cruise, L.limit) * c.vf;
const nextOf = (T, c) => (c.pi + 1 < c.path.length ? T.links[c.path[c.pi + 1]] : null);

/** May c go on from L into nx through their node now (its light, the give-way)? */
function mayGo(T, L, nx, c) {
  const S = T.signals.get(L.to);
  if (S) {
    const ph = (T.t + S.off) % 60;
    let st;
    if (S.kind === 'crossing') st = ph < 38 ? 'green' : ph < 41 ? 'amber' : 'red';
    else {
      const p = S.phase.get(L.id) ?? 0, q = (ph - p * 30 + 60) % 60;
      st = q < 27 ? 'green' : q < 30 ? 'amber' : 'red';
    }
    if (st === 'red') return false;
    if (st === 'amber') return c && L.len - c.s < (c.v * c.v) / 7 + 1;
    return true;
  }
  const q = T.nodes.get(L.to);
  if (q.in.length < 3 && q.deg < 3) return true;
  // (give way: the narrower road to the wider; after one has gone through from another road, a moment)
  const major = L.edgeLanes >= q.wide;
  const since = q.passT != null && q.passFrom !== L.id ? T.clock - q.passT : Infinity;
  // (the major road waits a moment for one that has just come out of the minor; the minor for anyone)
  if (major) return !(q.passMinor && since < 1);
  if (since < 2) return false;
  for (const o of q.in) {
    if (o === L || o.edgeLanes < q.wide || !o.vehs.length) continue;
    const f = o.vehs[0];
    const d = o.len - f.s;
    if (d < 50 && d / Math.max(f.v, 1) < 4) return false;
  }
  return true;
}

/** Room on link nx's start for c (in lane `lane`, or any lane: → the lane, or -1). */
function roomAt(T, nx, c, lane = -1) {
  if (!nx.near) {
    // (far: room by its storage, and behind its last)
    const last = nx.vehs[nx.vehs.length - 1];
    if (nx.vehs.length >= nx.len * nx.lanes * T.model.jamDensity) return -1;
    if (last && last.s < (last.K.len + c.K.gap) / nx.lanes) return -1;
    return lane >= 0 ? Math.min(lane, nx.lanes - 1) : (nx.vehs.length % nx.lanes);
  }
  let best = -1, room = -Infinity;
  for (let l = 0; l < nx.lanes; l++) {
    if (lane >= 0 && l !== Math.min(lane, nx.lanes - 1)) continue;
    const LA = nx.lane?.[l];
    const last = LA?.length ? LA[LA.length - 1] : null;
    const r = last ? last.s - (last.K.len + c.K.len) / 2 : Infinity;
    if (r > room) (room = r), (best = l);
  }
  return room >= c.K.gap + c.v * 0.3 ? best : -1;
}

/** c onto link L at s (its lane given or the one with room). False: no room. */
function enter(T, c, L, s, fresh = false) {
  const lane = roomAt(T, L, c, fresh ? -1 : Math.min(c.lane, L.lanes - 1));
  if (lane < 0) {
    if (fresh) return false;
    // (on into the lane it can: another lane of the link)
    const l2 = roomAt(T, L, c, -1);
    if (l2 < 0) return false;
    return put(T, c, L, s, l2);
  }
  if (fresh) {
    // (in at the speed the gap to the one ahead allows: its time gap kept)
    const A = L.near ? L.lane[lane] : L.vehs;
    const q = A.length ? A[A.length - 1] : null;
    const w = want(c, L);
    if (!L.near) c.v = Math.min(w, q ? q.v + 1 : Infinity);
    else {
      const room = q ? q.s - (q.K.len + c.K.len) / 2 : Infinity;
      const v = Math.min(w, q ? q.v + 1 : Infinity, Math.max(0, (room - c.K.gap) / c.K.headway));
      // (not in until it can come in at about the speed of the one ahead)
      if (v < 0.85 * Math.min(w, q ? q.v : w) - 0.1) return false;
      c.v = v;
    }
  }
  return put(T, c, L, s, lane);
}
function put(T, c, L, s, lane) {
  if (c.link) {
    const q = T.nodes.get(c.link.to);
    q.passT = T.clock;
    q.passFrom = c.link.id;
    q.passMinor = c.link.edgeLanes < (q.wide ?? 0);
  }
  c.lat += (c.link ? laneOff(c.link, c.lane) : laneOff(L, lane)) - laneOff(L, lane);
  c.link = L;
  c.s = s;
  c.lane = lane;
  L.vehs.push(c);
  if (L.near) insertLane(L, c);
  return true;
}

/** A lane's place right of the road's middle (m). */
const laneOff = (L, l) => (L.two ? (l + 0.5) * L.laneW : (l - (L.lanes - 1) / 2) * L.laneW);

function insertLane(L, c) {
  const A = L.lane[c.lane];
  let k = A.length;
  while (k > 0 && A[k - 1].s < c.s) k--;
  A.splice(k, 0, c);
}
function removeLane(L, c) {
  const A = L.lane[c.lane];
  const k = A.indexOf(c);
  if (k >= 0) A.splice(k, 1);
}

/** The obstacles ahead of c on its link in lane l: → [gap, dv] of the nearest (or [Infinity, 0]). */
function ahead(T, c, L, l, k, nx) {
  const A = L.lane[l];
  // the one in front in the lane (k: c's index in it; -1: c not in it, find its place)
  let q = null;
  if (k >= 0) q = k > 0 ? A[k - 1] : null;
  else for (let i = A.length - 1; i >= 0; i--) if (A[i].s > c.s && A[i] !== c) { q = A[i]; break; }
  let gap = Infinity, dv = 0;
  if (q) (gap = q.s - c.s - (q.K.len + c.K.len) / 2), (dv = c.v - q.v);
  const toEnd = L.len - c.s - c.K.len / 2;
  if (!q && toEnd < 150) {
    if (!nx) {
      /* the sink: it drives out */
    } else if (l >= lanesOn(L, nx) || !mayGo(T, L, nx, c)) (gap = toEnd), (dv = c.v);
    else {
      // the last on the next link (in the lane it goes on in; far: its last)
      let r = null;
      if (nx.near) {
        const B = nx.lane[Math.min(l, nx.lanes - 1)];
        r = B.length ? B[B.length - 1] : null;
      } else r = nx.vehs.length ? nx.vehs[nx.vehs.length - 1] : null;
      if (r) (gap = toEnd + r.s - r.K.len / 2), (dv = c.v - r.v);
      if (!nx.near && roomAt(T, nx, c) < 0 && toEnd < gap) (gap = toEnd), (dv = c.v);
    }
  } else if (nx && l >= lanesOn(L, nx) && toEnd < gap) (gap = toEnd), (dv = c.v);
  // an incident in the lane
  for (const I of L.incidents ?? []) {
    if ((I.lane < 0 || I.lane === l) && I.s > c.s) {
      const g = I.s - c.s - c.K.len / 2;
      if (g < gap) (gap = g), (dv = c.v);
    }
  }
  return [gap, dv];
}

/** The acceleration c wants in lane l (k: its index there, -1 when it is not in it). */
function accIn(T, c, L, l, k, nx) {
  const [gap, dv] = ahead(T, c, L, l, k, nx);
  let a = idm(c, want(c, L), gap, dv);
  // a zip at a lane drop: the frontmost of the ending lane beside it, ahead of it near the end, counts as in front
  // (only one wholly ahead of it: one alongside goes in behind it; the others of its lane drive on by their own)
  if (nx && L.drop && l === nx.lanes - 1 && L.len - c.s < 120) {
    const m = L.lane[l + 1][0];
    const g = m ? m.s - c.s - (m.K.len + c.K.len) / 2 : -1;
    if (g > 1 && L.len - m.s < 110) a = Math.min(a, idm(c, want(c, L), g, c.v - m.v));
  }
  return a;
}

/** The one behind c's place in lane l (null: none). */
function behind(L, l, c) {
  const A = L.lane[l];
  for (let i = 0; i < A.length; i++) if (A[i] !== c && A[i].s <= c.s) return A[i];
  return null;
}
function inFront(L, l, c) {
  const A = L.lane[l];
  let q = null;
  for (let i = 0; i < A.length; i++) {
    if (A[i] === c) continue;
    if (A[i].s > c.s) q = A[i];
    else break;
  }
  return q;
}

/**
 * The lane c keeps to for its turn at L's end (WP-TRAFFIC2: keep right, the left turn from the innermost lane, the
 * right from the outermost; turnAt.js), within `turnLane` m of it; null: any (straight, one lane, far from the end).
 */
function turnLaneOf(T, c, L, nx) {
  if (!nx || L.lanes < 2 || L.len - c.s > T.model.turnLane) return null;
  const r = turnAt(L.ux, L.uz, nx.ux, nx.uz, L.lanes);
  return r.lane;
}

/** MOBIL: does c change lane (to l2), and does it go (safe; worth it, or it must: its lane ends, or it turns)? */
function laneChange(T, c, L, nx) {
  const l = c.lane;
  const drop = nx && l >= lanesOn(L, nx);
  const turn = turnLaneOf(T, c, L, nx);
  const ends = drop || (turn != null && turn !== l);
  const P = T.model;
  let best = -1, bestGain = ends ? -Infinity : P.threshold;
  for (const l2 of [l - 1, l + 1]) {
    if (l2 < 0 || l2 >= L.lanes) continue;
    // (in its turn's lane near the end: it stays; else only towards it)
    if (turn != null && (turn === l || Math.sign(l2 - l) !== Math.sign(turn - l))) continue;
    // (not into a lane that ends ahead, unless leaving one that ends sooner)
    const ends2 = nx && l2 >= lanesOn(L, nx);
    if (ends2 && !drop) continue;
    if (drop && l2 > l) continue;
    const f = inFront(L, l2, c), b = behind(L, l2, c);
    if (f && f.s - c.s - (f.K.len + c.K.len) / 2 < (ends ? 0.5 : c.K.gap * 0.5)) continue;
    if (b && c.s - b.s - (b.K.len + c.K.len) / 2 < (ends ? 0.5 : b.K.gap * 0.5)) continue;
    // the braking it asks of the new one behind
    let bNew = 0, bOld = 0;
    if (b) {
      bOld = b.a;
      const g = c.s - b.s - (b.K.len + c.K.len) / 2;
      bNew = idm(b, want(b, L), g, b.v - c.v);
      if (bNew < -(ends ? P.mergeBrake : P.safeBrake)) continue;
    }
    const aNew = accIn(T, c, L, l2, -1, nx);
    const gain = aNew - c.a + P.politeness * (bNew - bOld);
    if (ends || gain > bestGain) {
      if (!ends || best < 0) (bestGain = gain), (best = l2);
    }
  }
  if (best < 0) return false;
  removeLane(L, c);
  c.lat += laneOff(L, l) - laneOff(L, best);
  c.lane = best;
  insertLane(L, c);
  c.a = accIn(T, c, L, best, L.lane[best].indexOf(c), nx);
  return true;
}

/* ------------------------------------------------------------------ stepping */

/** The traffic dt s of the clock on. */
export function stepFlow(T, dt) {
  if (!(dt > 0)) return;
  const h0 = T.model.substep;
  let n = Math.ceil(dt / h0 - 1e-9);
  // (at most 60 substeps a call: a clock run fast leaves the traffic behind it, not the frame)
  const h = n > 60 ? h0 : dt / n;
  n = Math.min(n, 60);
  for (let k = 0; k < n; k++) subStep(T, h);
  if (T.clock - T.lodT >= 0.5) setLod(T);
}

function subStep(T, h) {
  T.t = (T.t + h) % DAY;
  T.clock += h;
  for (const I of T.incidents.slice()) if (I.until <= T.clock) clearIncident(T, I.id);
  for (const L of T.links) {
    // (its capacity as tokens: out of its end and into its start, a lane's worth a substep at most banked)
    // (far: a lane drop lets its lanes out through at the merge's capacity, as the drivers near do)
    const out = L.drop ? L.outLanes * T.model.mergeCap : L.lanes;
    L.outTok = Math.min(L.lanes, L.outTok + out * L.q * h);
    L.inTok = Math.min(L.lanes, L.inTok + L.lanes * L.q * h);
    if (L.near) for (const A of L.lane) sortDesc(A);
    if (L.vehs.length > 1) sortDesc(L.vehs);
  }
  spawn(T, h);
  // near: accelerations, then lane changes
  for (const L of T.links) {
    if (!L.near || !L.vehs.length) continue;
    for (let l = 0; l < L.lanes; l++) {
      const A = L.lane[l];
      for (let k = 0; k < A.length; k++) {
        const c = A[k];
        c.a = accIn(T, c, L, l, k, nextOf(T, c));
      }
    }
    if (L.lanes > 1) {
      for (const c of L.vehs) {
        if (T.clock < c.think) continue;
        c.think = T.clock + T.model.think * (0.7 + 0.6 * T.rand());
        const nx = nextOf(T, c);
        // (a lane that ends ahead, or not its turn's: think of leaving it every substep)
        if (nx && (c.lane >= lanesOn(L, nx) || (turnLaneOf(T, c, L, nx) ?? c.lane) !== c.lane)) c.think = T.clock;
        const must = nx && !L.drop && (turnLaneOf(T, c, L, nx) ?? c.lane) !== c.lane;
        // (its turn's lane not to be had (one alongside): it eases off to fall in behind)
        if (!laneChange(T, c, L, nx) && must && c.v > 3) c.a = Math.min(c.a, -1.5);
      }
    }
  }
  // the moves (front to back on each link); off the end: on to the next link, or out at a sink
  const moved = [];
  for (const L of T.links) {
    if (!L.vehs.length) continue;
    if (L.near) moveNear(T, L, h, moved);
    else moveFar(T, L, h, moved);
  }
  for (const [c, L, over] of moved) {
    const nx = nextOf(T, c);
    const i = L.vehs.indexOf(c);
    if (!nx) {
      // out at its sink
      if (i >= 0) L.vehs.splice(i, 1);
      if (L.near) removeLane(L, c);
      T.vehs.splice(T.vehs.indexOf(c), 1);
      T.stats.exited++;
      continue;
    }
    const s0 = c.s, l0 = c.lane;
    if (i >= 0) L.vehs.splice(i, 1);
    if (L.near) removeLane(L, c);
    if (!L.near && !nx.near && !(nx.inTok >= 1)) {
      back(T, c, L, s0, l0);
      continue;
    }
    if (enter(T, c, nx, Math.min(over, nx.len * 0.5))) {
      c.pi++;
      if (!L.near && !nx.near) nx.inTok -= 1;
    } else back(T, c, L, s0, l0);
  }
  for (const c of T.vehs) if (c.lat) c.lat = Math.abs(c.lat) < 0.02 ? 0 : c.lat * Math.max(0, 1 - 1.5 * h);
}
/** Not on yet: back at its link's end, stopped. */
function back(T, c, L, s, l) {
  c.s = Math.min(s, L.len - 0.01);
  c.v = 0;
  c.lane = l;
  L.vehs.push(c);
  if (L.near) insertLane(L, c);
}

function sortDesc(A) {
  for (let i = 1; i < A.length; i++) {
    const c = A[i];
    let j = i - 1;
    if (A[j].s >= c.s) continue;
    while (j >= 0 && A[j].s < c.s) (A[j + 1] = A[j]), j--;
    A[j + 1] = c;
  }
}

function moveNear(T, L, h, moved) {
  for (let l = 0; l < L.lanes; l++) {
    const A = L.lane[l];
    let front = null;
    for (const c of A) {
      const v1 = Math.max(0, c.v + c.a * h);
      let s1 = c.s + (v1 > 0 ? ((c.v + v1) / 2) * h : (c.v * c.v) / (2 * Math.max(0.1, -c.a)));
      // (never into the one in front)
      if (front) s1 = Math.min(s1, front.s - (front.K.len + c.K.len) / 2 - 0.05);
      c.v = Math.max(0, Math.min(v1, (s1 - c.s) / h + 0.5));
      c.s = Math.max(c.s, s1);
      if (c.s >= L.len) moved.push([c, L, c.s - L.len]);
      front = c;
    }
  }
}

/**
 * The far model's speed, one vehicle at a time (the triangular fundamental diagram): its room ahead (m, bumper to
 * bumper; the lanes sharing it: × lanes) less its gap, over its time gap; at most vmax. The city's cars far off run
 * by it too (world/transport/routes/traffic.js, WP-TRAFFIC2).
 */
export function farSpeed(room, gap, headway, vmax) {
  return Math.min(vmax, Math.max(0, (room - gap) / headway));
}

function moveFar(T, L, h, moved) {
  const n = L.vehs.length;
  let block = Infinity;
  for (const I of L.incidents ?? []) if (I.lane < 0 || L.lanes === 1) block = Math.min(block, I.s);
  const capF = (L.incidents ?? []).reduce((f, I) => (I.lane >= 0 ? f * Math.max(0, 1 - 1 / L.lanes) : f), 1);
  let bound = L.len + 1e9, ahead = Infinity;
  for (let i = 0; i < n; i++) {
    const c = L.vehs[i];
    // (its speed by the room to the one ahead, the lanes sharing it: (room × lanes − its length and gap) / its time
    // gap — the triangular fundamental diagram, one vehicle at a time; the first free)
    const v = farSpeed((ahead - c.s) * L.lanes - c.K.len, c.K.gap, c.K.headway, want(c, L));
    ahead = c.s;
    let s1 = c.s + v * h;
    if (s1 > block - c.K.len / 2 && c.s <= block) s1 = Math.min(s1, block - c.K.len / 2);
    s1 = Math.min(s1, bound);
    if (s1 >= L.len) {
      const nx = nextOf(T, c);
      let go = L.outTok * capF >= 1 && (!nx || mayGo(T, L, nx, null));
      if (go && nx && roomAt(T, nx, c, c.lane) < 0 && roomAt(T, nx, c) < 0) go = false;
      if (go) {
        L.outTok -= 1;
        c.v = (s1 - c.s) / h;
        c.s = s1;
        moved.push([c, L, s1 - L.len]);
        continue;
      }
      s1 = L.len - 0.01;
    }
    c.v = Math.max(0, (s1 - c.s) / h);
    c.s = Math.max(c.s, s1);
    bound = c.s - (c.K.len + c.K.gap) / L.lanes;
  }
}

/* ------------------------------------------------------------------ near and far */

function segDist(L, x, z) {
  const t = Math.max(0, Math.min(L.len, (x - L.x0) * L.ux + (z - L.z0) * L.uz));
  return hyp(L.x0 + L.ux * t - x, L.z0 + L.uz * t - z);
}

function setLod(T, first = false) {
  T.lodT = T.clock;
  const P = T.model;
  const wantNear = new Set();
  if (T.lod === 'near') for (const L of T.links) wantNear.add(L);
  else if (T.lod === 'auto' && T.focus) {
    const cand = [];
    for (const L of T.links) {
      L.dist = segDist(L, T.focus[0], T.focus[1]);
      if (L.dist < P.near + (L.near ? P.margin : 0)) cand.push(L);
    }
    cand.sort((a, b) => a.dist - b.dist);
    let n = 0;
    for (const L of cand) {
      if (n + L.vehs.length > P.maxNear && n > 0) break;
      n += L.vehs.length;
      wantNear.add(L);
    }
  }
  for (const L of T.links) {
    const w = wantNear.has(L);
    if (w && !L.near) toNear(L);
    else if (!w && (L.near || first)) toFar(L);
  }
}

/** A link's vehicles one by one: each the lane with most room ahead of it (front to back), its place and speed kept. */
function toNear(L) {
  L.near = true;
  L.lane = Array.from({ length: L.lanes }, () => []);
  sortDesc(L.vehs);
  for (const c of L.vehs) {
    let best = 0, room = -Infinity;
    for (let l = 0; l < L.lanes; l++) {
      const A = L.lane[l];
      const q = A[A.length - 1];
      const r = q ? q.s - c.s - (q.K.len + c.K.len) / 2 : Infinity;
      if (r > room + 1e-6 || (r === room && l === c.lane)) (room = r), (best = l);
    }
    c.lat += laneOff(L, c.lane) - laneOff(L, best);
    c.lane = best;
    L.lane[best].push(c);
  }
}
/** As flow: the lanes forgotten (each keeps its own, where it is drawn). */
function toFar(L) {
  L.near = false;
  L.lane = null;
}

/* ------------------------------------------------------------------ incidents */

export function addIncident(T, o = {}) {
  const L = o.link != null ? T.links[o.link] : T.links.find((q) => q.route === o.route && (o.dir == null || q.dir === o.dir));
  if (!L) return null;
  const I = { id: ++T.iid, link: L.id, s: Math.max(0, Math.min(L.len, o.s ?? L.len / 2)), lane: o.lane ?? -1, until: T.clock + (o.duration ?? (o.until != null ? o.until - T.clock : 600)) };
  (L.incidents ??= []).push(I);
  T.incidents.push(I);
  return I;
}
export function clearIncident(T, id) {
  const k = T.incidents.findIndex((I) => I.id === id);
  if (k < 0) return false;
  const I = T.incidents[k];
  T.incidents.splice(k, 1);
  const L = T.links[I.link];
  L.incidents = L.incidents.filter((q) => q !== I);
  return true;
}

/* ------------------------------------------------------------------ what it shows */

/** Where a vehicle is drawn: { x, z, y (its road's height over the net's base), yaw }. */
export function vehiclePose(T, c, out = {}) {
  const L = c.link;
  const s = Math.min(c.s, L.len);
  const off = laneOff(L, Math.min(c.lane, L.lanes - 1)) + c.lat;
  out.x = L.x0 + L.ux * s - L.uz * off;
  out.z = L.z0 + L.uz * s + L.ux * off;
  out.y = L.y;
  out.yaw = Math.atan2(-L.uz, L.ux);
  return out;
}

/**
 * A link's queue: its longest close run of vehicles (each within 30 m of the one ahead) from a slow one (under 40 %
 * of the limit: at a light, a lane drop, an incident) back to the last slow one of the run (one moving off at its
 * head, or rolling in a stop-and-go wave, does not end it): [m, vehicles slow in it, where its head is (s)].
 */
export function queueOf(L) {
  const slow = Math.max(3, 0.4 * L.limit);
  let best = [0, 0, 0], head = null, n = 0, tail = 0, back = Infinity;
  const close = () => {
    if (head != null && head - tail > best[0]) best = [head - tail, n, head];
    (head = null), (n = 0);
  };
  for (const c of L.vehs) {
    const len = c.K?.len ?? c.len;
    const front = c.s + len / 2;
    if (back - front > 30) close();
    back = c.s - len / 2;
    if (c.v >= slow) continue;
    if (head == null) head = front;
    n++;
    tail = back;
  }
  close();
  return best;
}

/** Live counts (for the routing panel and the assistant). */
export function flowCounts(T) {
  const byKind = {};
  let near = 0, vs = 0;
  for (const c of T.vehs) {
    byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
    if (c.link.near) near++;
    vs += c.v;
  }
  const routes = {};
  const queues = [];
  const links = [];
  for (const L of T.links) {
    sortDesc(L.vehs);
    const [ql, qn, qs] = queueOf(L);
    let sv = 0;
    for (const c of L.vehs) sv += c.v;
    const n = L.vehs.length;
    links.push({ id: L.id, route: L.route, from: L.from, to: L.to, lanes: L.lanes, near: L.near, vehicles: n, density: (n / (L.len * L.lanes)) * 1000, speed: n ? sv / n : L.limit, queue: ql });
    if (ql > 0) queues.push({ route: L.route, link: L.id, length: ql, vehicles: qn, at: qs });
    const R = (routes[L.route] ??= { name: L.routeName, vehicles: 0, speedSum: 0, queue: 0, queued: 0, waiting: 0, on: T.specs.has(L.route) });
    R.vehicles += n;
    R.speedSum += sv;
    R.queue = Math.max(R.queue, ql);
    R.queued += qn;
  }
  let waiting = 0;
  for (const p of T.spawners) {
    waiting += p.queue.length;
    if (routes[p.route]) routes[p.route].waiting += p.queue.length;
  }
  for (const R of Object.values(routes)) {
    R.speed = R.vehicles ? R.speedSum / R.vehicles : null;
    delete R.speedSum;
  }
  return {
    hour: T.t / 3600, vehicles: T.vehs.length, near, far: T.vehs.length - near, waiting, avgSpeed: T.vehs.length ? vs / T.vehs.length : null,
    byKind, spawned: T.stats.spawned, exited: T.stats.exited, spawnedByKind: { ...T.stats.spawnedByKind }, routes, queues, links,
  };
}

/* ------------------------------------------------------------------ in a world */

/**
 * The world's road traffic for net (world.roadTraffic): made once a net (a route edited: a new net, the traffic made
 * again), null when no road has traffic. Every road has the defaults unless its setting says none (WP-TRAFFIC2;
 * o.defaults or world.roadTrafficDefaults false: only the roads whose traffic is set).
 */
export function attachRoadTraffic(world, net, o = {}) {
  if (!world) return null;
  if (!net?.edges?.length || net.city) return (world.roadTraffic = null);
  const was = world.roadTraffic;
  if (was?.net === net) return was;
  const defaults = o.defaults ?? world.roadTrafficDefaults !== false;
  const roads = new Set(net.edges.filter((E) => ROADS.has(E.kind)).map((E) => E.route));
  const any = (net.routes ?? []).some((r) => roads.has(r.id) && effectiveTraffic(r.traffic, defaults, r.kind ?? 'road')) || Object.keys(o.specs ?? {}).length;
  if (!any) return (world.roadTraffic = null);
  const T = createFlow(net, { ...o, defaults, focus: was?.focus ?? o.focus, hour: was ? was.t / 3600 : o.hour });
  // (the live specs set through the API kept over a rebuild)
  if (was) for (const [id, s] of was.specs) if (!T.specs.has(id) && !T.none.has(id)) setRouteTraffic(T, id, s);
  return (world.roadTraffic = T);
}

// the world step: on the sim's clock (the weather's, when it runs: its time of day followed)
onWorldStep('roads', 'routeTraffic', (sim, dt) => {
  const T = sim?.world?.roadTraffic;
  if (!T || !(dt > 0)) return;
  const tm = timeOf(sim);
  const rate = tm.running ? tm.speed : 1;
  if (tm.known && Number.isFinite(tm.hour)) {
    const want = tm.hour * 3600;
    let d = want - T.t;
    if (d > DAY / 2) d -= DAY;
    if (d < -DAY / 2) d += DAY;
    // (a jump of the clock: the traffic's time set, its vehicles where they are)
    if (Math.abs(d) > Math.max(600, dt * rate * 4)) T.t = ((want % DAY) + DAY) % DAY;
  }
  stepFlow(T, dt * rate);
});

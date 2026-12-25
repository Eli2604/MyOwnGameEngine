/**
 * The way over the route network between two routes (FEAT-238 RT4's last piece, WP-TR2; no three.js, no DOM): a line
 * whose stations stand on two different routes (a bus from one drawn road onto another, a ferry from one sea route to
 * the next) runs along the routes that join them, not straight across the fields between them.
 *
 * The network of a mode is the scene's routes of that mode (world/transport/routes/routes.js: a route's `mode`, else
 * its kind's), joined where they meet:
 *  - where two routes cross (their lines intersect): a junction on each, a link of no length between them;
 *  - where a route's end lies within `join` m of another's line (a road drawn up to another, a branch line): a
 *    junction on that line, linked to the end by the gap between them.
 * Along a route the way runs between its junctions and its ends (a loop route round past its first point, either way).
 *
 *   routeNetwork(routes, { mode, modes, join })   → net: { routes, nodes, adj, index (route → its number) }
 *   networkWay(net, a, b)                         a: { route, s } (a station's route and its place along it), b the same
 *                                                 → [[x, z], …] the shortest way along the network from a to b, or null
 *                                                 (no way: two routes that never meet)
 *   NETWORK                                       { join }: the default reach of a route's end to another's line (m)
 */
import { polyline, pointAt, nearestOn, MODE_OF_KIND } from './routes.js';

export const NETWORK = { join: 12 };

const modeOf = (r) => r?.mode ?? MODE_OF_KIND[r?.kind] ?? null;

/** Where segments p0–p1 and q0–q1 cross: [t along the first, u along the second] (0..1 each), or null. */
function crossing(p0, p1, q0, q1) {
  const rx = p1[0] - p0[0], rz = p1[1] - p0[1];
  const sx = q1[0] - q0[0], sz = q1[1] - q0[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = q0[0] - p0[0], qz = q0[1] - p0[1];
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

/** The network of a mode's routes (or of several modes: modes). */
export function routeNetwork(routes = [], { mode = null, modes = null, join = NETWORK.join } = {}) {
  const want = modes ?? (mode ? [mode] : null);
  const R = routes.filter((r) => r?.points?.length >= 2 && (!want || want.includes(modeOf(r))));
  const index = new Map(R.map((r, i) => [r, i]));
  const lines = R.map((r) => polyline(r));
  // each route's junctions: s along it → its node
  const marks = R.map(() => new Map());
  const nodes = [];
  const node = (i, s) => {
    const key = Math.round(s * 100) / 100;
    let n = marks[i].get(key);
    if (n == null) {
      n = nodes.length;
      const p = pointAt(R[i], key);
      nodes.push({ route: i, s: key, x: p.x, z: p.z });
      marks[i].set(key, n);
    }
    return n;
  };
  const links = [];
  R.forEach((r, i) => {
    node(i, 0);
    if (!r.loop) node(i, lines[i].length);
  });
  for (let i = 0; i < R.length; i++) {
    for (let j = 0; j < R.length; j++) {
      if (i === j) continue;
      // (j's ends near i's line: a road drawn up to another)
      if (!R[j].loop) {
        for (const sj of [0, lines[j].length]) {
          const p = pointAt(R[j], sj);
          const q = nearestOn(R[i], p.x, p.z);
          if (q.d <= join) links.push([node(i, q.s), node(j, sj), q.d]);
        }
      }
      // (their lines crossing: once each pair)
      if (j < i) continue;
      const A = lines[i], B = lines[j];
      for (let a = 1; a < A.pts.length; a++) {
        for (let b = 1; b < B.pts.length; b++) {
          const c = crossing(A.pts[a - 1], A.pts[a], B.pts[b - 1], B.pts[b]);
          if (!c) continue;
          const si = A.cum[a - 1] + (A.cum[a] - A.cum[a - 1]) * c[0];
          const sj = B.cum[b - 1] + (B.cum[b] - B.cum[b - 1]) * c[1];
          links.push([node(i, si), node(j, sj), 0]);
        }
      }
    }
  }
  const adj = nodes.map(() => []);
  for (const [a, b, d] of links) {
    if (a === b) continue;
    adj[a].push({ to: b, d, link: true });
    adj[b].push({ to: a, d, link: true });
  }
  // along each route, between its junctions in order (a loop: the last to the first round past its start)
  R.forEach((r, i) => {
    const list = [...marks[i].entries()].sort((p, q) => p[0] - q[0]);
    const L = lines[i].length;
    for (let k = 1; k < list.length; k++) {
      const [s0, a] = list[k - 1], [s1, b] = list[k];
      adj[a].push({ to: b, d: s1 - s0 });
      adj[b].push({ to: a, d: s1 - s0 });
    }
    if (r.loop && list.length > 1) {
      const [s0, a] = list[list.length - 1], [s1, b] = list[0];
      adj[a].push({ to: b, d: L - s0 + s1, wrap: true });
      adj[b].push({ to: a, d: L - s0 + s1, wrap: true });
    }
  });
  return { routes: R, lines, nodes, adj, marks, index };
}

/** The points of route r from s0 to s1 (forward: s rising; a loop's wrap past its first point when s1 < s0 going on). */
function along(net, i, s0, s1, forward) {
  const r = net.routes[i];
  const { pts, cum, length } = net.lines[i];
  const at = (s) => {
    const p = pointAt(r, s);
    return [p.x, p.z];
  };
  const out = [at(s0)];
  if (forward) {
    const end = s1 < s0 ? s1 + length : s1;
    for (let lap = 0; lap < 2; lap++) for (let k = 0; k < pts.length; k++) {
      const s = cum[k] + lap * length;
      if (s > s0 + 1e-6 && s < end - 1e-6) out.push(pts[k].slice());
    }
  } else {
    const end = s1 > s0 ? s1 - length : s1;
    for (let lap = 0; lap > -2; lap--) for (let k = pts.length - 1; k >= 0; k--) {
      const s = cum[k] + lap * length;
      if (s < s0 - 1e-6 && s > end + 1e-6) out.push(pts[k].slice());
    }
  }
  out.push(at(s1));
  return out;
}

/** The junctions next to s on route i: the one at or before it and the one after (a loop: round past its start). */
function neighbours(net, i, s) {
  const list = [...net.marks[i].entries()].sort((p, q) => p[0] - q[0]);
  const L = net.lines[i].length;
  const loop = !!net.routes[i].loop;
  const out = [];
  let lo = null, hi = null;
  for (const e of list) {
    if (e[0] <= s) lo = e;
    if (e[0] > s && !hi) hi = e;
  }
  if (lo) out.push({ node: lo[1], d: s - lo[0], forward: false });
  else if (loop && list.length) out.push({ node: list[list.length - 1][1], d: s + L - list[list.length - 1][0], forward: false });
  if (hi) out.push({ node: hi[1], d: hi[0] - s, forward: true });
  else if (loop && list.length) out.push({ node: list[0][1], d: L - s + list[0][0], forward: true });
  return out;
}

/**
 * The shortest way along the network from a ({ route, s }) to b: its points, or null. Two places on one route: along
 * it (the shorter way round a loop) unless the network is shorter.
 */
export function networkWay(net, a, b) {
  const ia = net.index.get(a.route), ib = net.index.get(b.route);
  if (ia == null || ib == null) return null;
  const N = net.nodes.length;
  // two extra nodes: the start (N) and the end (N + 1)
  const dist = new Float64Array(N + 2).fill(Infinity);
  const prev = new Array(N + 2).fill(null);
  const done = new Uint8Array(N + 2);
  const from = neighbours(net, ia, a.s);
  const into = new Map(neighbours(net, ib, b.s).map((q) => [q.node, q]));
  dist[N] = 0;
  const edges = (n) => {
    if (n === N) {
      const out = from.map((q) => ({ to: q.node, d: q.d, start: q }));
      // (both on one route with no junction between them: straight along it)
      if (ia === ib) {
        const L = net.lines[ia].length;
        const fwd = b.s >= a.s ? b.s - a.s : net.routes[ia].loop ? L - a.s + b.s : Infinity;
        const back = b.s <= a.s ? a.s - b.s : net.routes[ia].loop ? a.s + L - b.s : Infinity;
        out.push({ to: N + 1, d: Math.min(fwd, back), direct: fwd <= back });
      }
      return out;
    }
    if (n === N + 1) return [];
    const out = net.adj[n];
    const q = into.get(n);
    return q ? [...out, { to: N + 1, d: q.d, end: q }] : out;
  };
  for (;;) {
    let n = -1, best = Infinity;
    for (let k = 0; k < N + 2; k++) if (!done[k] && dist[k] < best) (best = dist[k]), (n = k);
    if (n < 0 || n === N + 1) break;
    done[n] = 1;
    for (const e of edges(n)) {
      const d = dist[n] + e.d;
      if (d < dist[e.to] - 1e-9) {
        dist[e.to] = d;
        prev[e.to] = { from: n, e };
      }
    }
  }
  if (!Number.isFinite(dist[N + 1])) return null;
  // the steps back from the end
  const steps = [];
  for (let n = N + 1; prev[n]; n = prev[n].from) steps.unshift({ ...prev[n], to: n });
  const pts = [];
  const push = (list) => {
    for (const p of list) {
      const q = pts[pts.length - 1];
      if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-3) pts.push(p);
    }
  };
  for (const st of steps) {
    const { from: f, e, to } = st;
    if (f === N && to === N + 1) push(along(net, ia, a.s, b.s, e.direct));
    else if (f === N) push(along(net, ia, a.s, net.nodes[to].s, e.start.forward));
    else if (to === N + 1) push(along(net, ib, net.nodes[f].s, b.s, !e.end.forward));
    else if (e.link) push([[net.nodes[f].x, net.nodes[f].z], [net.nodes[to].x, net.nodes[to].z]]);
    else {
      const A = net.nodes[f], B = net.nodes[to];
      const forward = e.wrap ? A.s > B.s : B.s > A.s;
      push(along(net, A.route, A.s, B.s, forward));
    }
  }
  return pts.length >= 2 ? pts : null;
}

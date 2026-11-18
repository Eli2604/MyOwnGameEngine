/**
 * The city's streets as its people and its traffic use them (no three.js, no DOM): built once
 * from the layout (src/city/layout.js cityLayout) in the world's frame (the layout's frame moved
 * by the city place's `origin`).
 *
 *  - Roads: each edge of the road graph a two-way road (`lanes` in all, half each way, the width
 *    shared out among them); traffic keeps right (+X east, +Z south: going north, east is on the
 *    right). A lane runs from its start node's stop line to its end node's; through a junction a
 *    car follows a turn (a cubic curve from one lane's end to the next lane's start).
 *  - Junctions (a node with 3 roads or more): traffic lights where 4 roads meet or an avenue
 *    crosses (two phases: the roads along one axis, then those across it; 24 s green, 3 s amber,
 *    2 s all red each; each junction's cycle offset by its place in the grid: a green wave of
 *    sorts), give way at a T of streets (the stem gives way to the through road). A crossing
 *    (zebra) across each road at a junction, where its pavements end; people cross a lit one when
 *    the cars across it are held (the other phase's green), a zebra when no car is close.
 *  - Pavements: a walking line down each side of each road (the middle of its pavement), joined
 *    round each corner and across each crossing: a graph to route people over (Dijkstra).
 *  - Parking: the car parks' bays (layout.parking) and kerb bays along the streets (cars half on
 *    the kerb, clear of the lane): each with the way in from its lane and out to it.
 *
 * Positions are [x, z] (y: the place's ground, S.y); a lane position is (edge, dir, lane, s): dir
 * +1 from the edge's node a to b, -1 back; lane 0 the inner (by the centre line); s the distance
 * along from its stop line at the start.
 */

export const CROSS_W = 3; // a crossing's width (m)
export const KERB_STEP = 6.5; // kerb bays this far apart (m)
export const CYCLE = { green: 24, amber: 3, allRed: 2 };
export const CYCLE_T = 2 * (CYCLE.green + CYCLE.amber + CYCLE.allRed);

const hyp = Math.hypot;

/** km/h or m/s (the layout's are m/s; a value over 40 is taken for km/h). */
const mps = (v) => (!(v > 0) ? 8.3 : v > 40 ? v / 3.6 : v);

export function buildStreets(layout, origin = [0, 0, 0]) {
  const [ox, oy, oz] = origin;
  const R = layout.roads;
  const nodes = R.nodes.map((n, i) => ({ id: n.id, i, x: n.p[0] + ox, z: n.p[1] + oz, edges: [], deg: 0 }));
  const nodeIdx = new Map(R.nodes.map((n, i) => [n.id, i]));
  const edges = [];
  for (const e of R.edges) {
    const a = nodeIdx.get(e.a), b = nodeIdx.get(e.b);
    if (a == null || b == null || a === b) continue;
    const A = nodes[a], B = nodes[b];
    const len = hyp(B.x - A.x, B.z - A.z);
    if (len < 1) continue;
    const lanes = Math.max(2, e.lanes ?? 2);
    const width = e.width ?? lanes * 3.4;
    const kind = e.kind ?? 'street';
    const E = {
      id: e.id, i: edges.length, a, b, kind, lanes, perDir: Math.max(1, Math.floor(lanes / 2)), width, halfW: width / 2,
      laneW: width / lanes, pave: e.pavement ?? (kind === 'avenue' ? 4 : 3), speed: mps(e.speed),
      ux: (B.x - A.x) / len, uz: (B.z - A.z) / len, len,
    };
    edges.push(E);
    A.edges.push(E.i);
    B.edges.push(E.i);
  }
  const edgeIdx = new Map(edges.map((e) => [e.id, e.i]));
  const S = { O: [ox, oy, oz], y: oy, nodes, edges, edgeIdx, layout };
  // ---- the junctions: their roads by angle, the crossings, the stop lines, the control
  for (const n of nodes) {
    n.deg = n.edges.length;
    n.out = new Map();
    for (const ei of n.edges) {
      const e = edges[ei];
      const s = e.a === n.i ? 1 : -1;
      n.out.set(ei, [e.ux * s, e.uz * s]);
    }
    n.edges.sort((p, q) => Math.atan2(n.out.get(p)[1], n.out.get(p)[0]) - Math.atan2(n.out.get(q)[1], n.out.get(q)[0]));
    n.cw = new Map(); // the crossing's (and the pavements' end) distance from the node along each road
    n.trim = new Map(); // the stop line's
    for (const ei of n.edges) {
      if (n.deg >= 3) {
        let m = 0;
        for (const oj of n.edges) if (oj !== ei) m = Math.max(m, edges[oj].halfW + edges[oj].pave / 2);
        n.cw.set(ei, m);
        n.trim.set(ei, m + CROSS_W / 2 + 1);
      } else {
        n.cw.set(ei, 0);
        n.trim.set(ei, n.deg === 1 ? 3 : 0.5);
      }
    }
    n.avenue = n.edges.some((ei) => edges[ei].kind === 'avenue');
    n.ctrl = n.deg >= 4 || (n.deg === 3 && n.avenue) ? 'signal' : n.deg === 3 ? 'giveway' : 'none';
    n.group = new Map();
    if (n.ctrl === 'signal') {
      const u0 = n.out.get(n.edges[0]);
      for (const ei of n.edges) {
        const u = n.out.get(ei);
        n.group.set(ei, Math.abs(u[0] * u0[0] + u[1] * u0[1]) > 0.7 ? 0 : 1);
      }
      if (![...n.group.values()].includes(1)) n.ctrl = n.deg === 3 ? 'giveway' : 'none';
      // (the cycle offset: a green wave of sorts along the x roads)
      n.offset = ((n.x - ox) / 9 + (n.z - oz) / 23) % CYCLE_T;
    }
    if (n.ctrl === 'giveway') {
      // the through road: the two most nearly opposite; the third gives way
      let best = 2, pair = null;
      for (let p = 0; p < n.deg; p++)
        for (let q = p + 1; q < n.deg; q++) {
          const u = n.out.get(n.edges[p]), v = n.out.get(n.edges[q]);
          const d = u[0] * v[0] + u[1] * v[1];
          if (d < best) {
            best = d;
            pair = [n.edges[p], n.edges[q]];
          }
        }
      n.major = new Set(pair ?? []);
    }
    n.box = 0; // cars in the junction now
  }
  for (const e of edges) {
    e.trimA = nodes[e.a].trim.get(e.i);
    e.trimB = nodes[e.b].trim.get(e.i);
    e.laneLen = Math.max(2, e.len - e.trimA - e.trimB);
    e.cwA = nodes[e.a].cw.get(e.i);
    e.cwB = nodes[e.b].cw.get(e.i);
  }
  buildPavements(S);
  buildParking(S);
  return S;
}

/* ------------------------------------------------------------------ lanes */

/** The point of lane (e, dir, lane) at s along it (out: [x, z, ux, uz], its direction too). */
export function lanePos(S, e, dir, lane, s, out = [0, 0, 0, 0]) {
  const E = S.edges[e];
  const ux = E.ux * dir, uz = E.uz * dir;
  const N0 = S.nodes[dir > 0 ? E.a : E.b];
  const t0 = dir > 0 ? E.trimA : E.trimB;
  const off = (Math.min(lane, E.perDir - 1) + 0.5) * E.laneW;
  out[0] = N0.x + ux * (t0 + s) - uz * off;
  out[1] = N0.z + uz * (t0 + s) + ux * off;
  out[2] = ux;
  out[3] = uz;
  return out;
}
/** The node a lane runs to (its end) and from. */
export const laneEnd = (S, e, dir) => (dir > 0 ? S.edges[e].b : S.edges[e].a);
export const laneStart = (S, e, dir) => (dir > 0 ? S.edges[e].a : S.edges[e].b);
/** The direction along edge e that leaves node n. */
export const dirFrom = (S, e, n) => (S.edges[e].a === n ? 1 : -1);

/**
 * The turn from the end of (e1, d1, l1) to the start of (e2, d2, l2): a cubic through the
 * junction, sampled ({ x[], z[], cum[], len }).
 */
export function turnPath(S, e1, d1, l1, e2, d2, l2) {
  const p = lanePos(S, e1, d1, l1, S.edges[e1].laneLen);
  const q = lanePos(S, e2, d2, l2, 0);
  const D = hyp(q[0] - p[0], q[1] - p[1]);
  const k = Math.max(D * 0.45, e1 === e2 ? 4 : 0);
  const c1 = [p[0] + p[2] * k, p[1] + p[3] * k], c2 = [q[0] - q[2] * k, q[1] - q[3] * k];
  const n = D < 1 ? 2 : 10;
  const x = [], z = [], cum = [0];
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t;
    const a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
    x.push(a * p[0] + b * c1[0] + c * c2[0] + d * q[0]);
    z.push(a * p[1] + b * c1[1] + c * c2[1] + d * q[1]);
    if (i) cum.push(cum[i - 1] + hyp(x[i] - x[i - 1], z[i] - z[i - 1]));
  }
  return { x, z, cum, len: cum[n] };
}

/** A point along a sampled path ({ x, z, cum }) at distance s (out: [x, z, ux, uz]). */
export function alongPath(P, s, out = [0, 0, 0, 0]) {
  const { x, z, cum } = P;
  const n = cum.length - 1;
  if (n <= 0) {
    out[0] = x[0];
    out[1] = z[0];
    return out;
  }
  s = Math.max(0, Math.min(cum[n], s));
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m;
    else hi = m;
  }
  const L = cum[hi] - cum[lo] || 1;
  const t = (s - cum[lo]) / L;
  out[0] = x[lo] + (x[hi] - x[lo]) * t;
  out[1] = z[lo] + (z[hi] - z[lo]) * t;
  out[2] = (x[hi] - x[lo]) / L;
  out[3] = (z[hi] - z[lo]) / L;
  return out;
}

/* ------------------------------------------------------------------ the lights */

/**
 * The light for the cars coming into node n along edge e at clock second t: 'green' | 'amber' |
 * 'red' ('green' where there are none).
 */
export function lightOf(S, n, e, t) {
  const N = S.nodes[n];
  if (N.ctrl !== 'signal') return 'green';
  const g = N.group.get(e) ?? 0;
  const c = CYCLE, half = c.green + c.amber + c.allRed;
  const ph = (((t + N.offset) % CYCLE_T) + CYCLE_T) % CYCLE_T - g * half;
  if (ph >= 0 && ph < c.green) return 'green';
  if (ph >= c.green && ph < c.green + c.amber) return 'amber';
  return 'red';
}
/** May people step onto the crossing over edge e at node n (lit: the cars across it held, with 5 s of the green left at least)? */
export function walkOf(S, n, e, t) {
  const N = S.nodes[n];
  if (N.ctrl !== 'signal') return true;
  const g = 1 - (N.group.get(e) ?? 0);
  const c = CYCLE, half = c.green + c.amber + c.allRed;
  const ph = (((t + N.offset) % CYCLE_T) + CYCLE_T) % CYCLE_T - g * half;
  return ph >= 0 && ph < c.green - 5;
}

/* ------------------------------------------------------------------ pavements */

// a pavement end: edge e, side (0 right of a→b, 1 left), end (0 at a, 1 at b)
const swId = (e, side, end) => e * 4 + side * 2 + end;

function buildPavements(S) {
  const { nodes, edges } = S;
  const nP = edges.length * 4;
  const px = new Float64Array(nP), pz = new Float64Array(nP);
  const adj = Array.from({ length: nP }, () => []);
  for (const e of edges) {
    const off = e.halfW + e.pave / 2;
    const rx = -e.uz, rz = e.ux; // right of a→b
    const A = nodes[e.a], B = nodes[e.b];
    for (const side of [0, 1]) {
      const sg = side === 0 ? 1 : -1;
      for (const end of [0, 1]) {
        const N = end ? B : A;
        const d = end ? -(e.cwB) : e.cwA;
        const k = swId(e.i, side, end);
        px[k] = N.x + e.ux * d + rx * off * sg;
        pz[k] = N.z + e.uz * d + rz * off * sg;
      }
    }
  }
  const link = (a, b, o = {}) => {
    const len = o.len ?? hyp(px[b] - px[a], pz[b] - pz[a]);
    adj[a].push({ to: b, len, via: o.via ?? null, cross: o.cross ?? null });
    adj[b].push({ to: a, len, via: o.via ? o.via.slice().reverse() : null, cross: o.cross ?? null });
  };
  for (const e of edges) for (const side of [0, 1]) link(swId(e.i, side, 0), swId(e.i, side, 1));
  for (const n of nodes) {
    const endOf = (ei) => (edges[ei].a === n.i ? 0 : 1);
    // across each road where it meets the others
    if (n.deg >= 3) for (const ei of n.edges) link(swId(ei, 0, endOf(ei)), swId(ei, 1, endOf(ei)), { cross: { node: n.i, edge: ei } });
    // round each corner (between roads next to each other by angle)
    if (n.deg >= 2)
      for (let k = 0; k < n.deg; k++) {
        const e1 = n.edges[k], e2 = n.edges[(k + 1) % n.deg];
        const s1 = edges[e1].a === n.i ? 0 : 1; // right of its outward direction
        const s2 = edges[e2].a === n.i ? 1 : 0; // left of the next one's
        const p = swId(e1, s1, endOf(e1)), q = swId(e2, s2, endOf(e2));
        // the corner: where the two walking lines meet (if it is near), else straight across
        const u1 = n.out.get(e1), u2 = n.out.get(e2);
        const det = u1[0] * u2[1] - u1[1] * u2[0];
        let via = null;
        if (Math.abs(det) > 0.2) {
          const dx = px[q] - px[p], dz = pz[q] - pz[p];
          const t = (dx * u2[1] - dz * u2[0]) / det;
          const cx = px[p] + u1[0] * t, cz = pz[p] + u1[1] * t;
          if (hyp(cx - n.x, cz - n.z) < 40 && hyp(cx - px[p], cz - pz[p]) > 0.3) via = [[cx, cz]];
        }
        const len = via ? hyp(via[0][0] - px[p], via[0][1] - pz[p]) + hyp(px[q] - via[0][0], pz[q] - via[0][1]) : undefined;
        link(p, q, { via, len });
      }
  }
  S.ped = { x: px, z: pz, adj, n: nP };
  // a grid of the pavement ends (for the nearest to a point)
  S.pedGrid = new Map();
  for (let k = 0; k < nP; k++) {
    const key = `${Math.floor(px[k] / 30)},${Math.floor(pz[k] / 30)}`;
    if (!S.pedGrid.has(key)) S.pedGrid.set(key, []);
    S.pedGrid.get(key).push(k);
  }
}

/**
 * Where a point (a building's entrance) meets the pavement of road edge e (its id or index; else
 * the nearest road): { e, side, t (along a→b), x, z }.
 */
export function footOf(S, x, z, edgeId = null) {
  let e = edgeId != null ? S.edgeIdx.get(edgeId) : null;
  if (e == null) e = nearestEdge(S, x, z);
  const E = S.edges[e], A = S.nodes[E.a];
  const t = Math.max(E.cwA, Math.min(E.len - E.cwB, (x - A.x) * E.ux + (z - A.z) * E.uz));
  const across = (x - A.x) * -E.uz + (z - A.z) * E.ux;
  const side = across >= 0 ? 0 : 1;
  const off = (E.halfW + E.pave / 2) * (side ? -1 : 1);
  return { e, side, t, x: A.x + E.ux * t - E.uz * off, z: A.z + E.uz * t + E.ux * off };
}
export function nearestEdge(S, x, z) {
  let best = 0, bd = Infinity;
  for (const E of S.edges) {
    const A = S.nodes[E.a];
    const t = Math.max(0, Math.min(E.len, (x - A.x) * E.ux + (z - A.z) * E.uz));
    const d = hyp(A.x + E.ux * t - x, A.z + E.uz * t - z);
    if (d < bd) {
      bd = d;
      best = E.i;
    }
  }
  return best;
}

/** The pavement ends near (x, z) (within r m, the nearest first). */
export function pedNear(S, x, z, r = 40) {
  const out = [];
  const c = Math.ceil(r / 30);
  const gx = Math.floor(x / 30), gz = Math.floor(z / 30);
  for (let i = -c; i <= c; i++)
    for (let j = -c; j <= c; j++) for (const k of S.pedGrid.get(`${gx + i},${gz + j}`) ?? []) {
      const d = hyp(S.ped.x[k] - x, S.ped.z[k] - z);
      if (d <= r) out.push([k, d]);
    }
  return out.sort((a, b) => a[1] - b[1]);
}

/** A binary heap of [cost, id] (the least first). */
class Heap {
  constructor() {
    this.c = [];
    this.v = [];
  }
  get size() {
    return this.c.length;
  }
  push(cost, id) {
    const c = this.c, v = this.v;
    let i = c.length;
    c.push(cost);
    v.push(id);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= cost) break;
      c[i] = c[p];
      v[i] = v[p];
      i = p;
    }
    c[i] = cost;
    v[i] = id;
  }
  pop() {
    const c = this.c, v = this.v;
    const top = v[0], tc = c[0];
    const lc = c.pop(), lv = v.pop();
    if (c.length) {
      let i = 0;
      const n = c.length;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && c[m + 1] < c[m]) m++;
        if (c[m] >= lc) break;
        c[i] = c[m];
        v[i] = v[m];
        i = m;
      }
      c[i] = lc;
      v[i] = lv;
    }
    this.lastCost = tc;
    return top;
  }
}

/**
 * The way on foot from one pavement foot (footOf) to another: { pts: [[x, z]…], marks: [{ i
 * (the point the crossing starts at), node, edge }] }. Cached by the two feet.
 */
export function pedRoute(S, fa, fb) {
  const key = `${fa.e},${fa.side},${fa.t.toFixed(1)}|${fb.e},${fb.side},${fb.t.toFixed(1)}`;
  const C = (S.pedCache ??= new Map());
  if (C.has(key)) return C.get(key);
  const out = { pts: [[fa.x, fa.z]], marks: [] };
  const E = S.edges;
  if (fa.e === fb.e && fa.side === fb.side) {
    out.pts.push([fb.x, fb.z]);
  } else {
    const { adj, n, x: px, z: pz } = S.ped;
    const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), via = new Array(n);
    const H = new Heap();
    const ea = E[fa.e];
    const a0 = swId(fa.e, fa.side, 0), a1 = swId(fa.e, fa.side, 1);
    dist[a0] = fa.t - ea.cwA;
    dist[a1] = ea.len - ea.cwB - fa.t;
    H.push(dist[a0], a0);
    H.push(dist[a1], a1);
    const eb = E[fb.e];
    const b0 = swId(fb.e, fb.side, 0), b1 = swId(fb.e, fb.side, 1);
    const tailB = (k) => (k === b0 ? fb.t - eb.cwA : eb.len - eb.cwB - fb.t);
    let best = Infinity, bestK = -1;
    while (H.size) {
      const k = H.pop();
      const d = H.lastCost;
      if (d > dist[k]) continue;
      if (d >= best) break;
      if (k === b0 || k === b1) {
        const tot = d + tailB(k);
        if (tot < best) {
          best = tot;
          bestK = k;
        }
      }
      for (const L of adj[k]) {
        // (not along the start's own pavement again: it is entered from the foot)
        const nd = d + L.len + (L.cross ? 4 : 0);
        if (nd < dist[L.to]) {
          dist[L.to] = nd;
          prev[L.to] = k;
          via[L.to] = L;
          H.push(nd, L.to);
        }
      }
    }
    if (bestK < 0) {
      out.pts.push([fb.x, fb.z]);
    } else {
      const chain = [];
      for (let k = bestK; k >= 0; k = prev[k]) chain.push(k);
      chain.reverse();
      for (let j = 0; j < chain.length; j++) {
        const k = chain[j];
        const L = via[k];
        if (j > 0 && L) {
          if (L.cross) out.marks.push({ i: out.pts.length - 1, node: L.cross.node, edge: L.cross.edge });
          if (L.via) for (const q of L.via) out.pts.push(q.slice());
        }
        out.pts.push([px[k], pz[k]]);
      }
      out.pts.push([fb.x, fb.z]);
    }
  }
  if (C.size > 20000) C.clear();
  C.set(key, out);
  return out;
}

/**
 * Away from a danger on foot: from every pavement end its next step towards safety (a pavement
 * end at least `r` m from p) and how far that is: { next: Int32Array, dist: Float64Array, via }.
 */
export function fleeField(S, p, r) {
  const { adj, n, x: px, z: pz } = S.ped;
  const dist = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1), via = new Array(n);
  const H = new Heap();
  for (let k = 0; k < n; k++)
    if (hyp(px[k] - p[0], pz[k] - p[2]) >= r) {
      dist[k] = 0;
      H.push(0, k);
    }
  while (H.size) {
    const k = H.pop();
    const d = H.lastCost;
    if (d > dist[k]) continue;
    for (const L of adj[k]) {
      // (towards the danger costs more: not past it)
      const toward = hyp(px[L.to] - p[0], pz[L.to] - p[2]) < hyp(px[k] - p[0], pz[k] - p[2]) ? 0 : 1;
      const nd = d + L.len * (1 + toward * 0.5);
      if (nd < dist[L.to]) {
        dist[L.to] = nd;
        next[L.to] = k;
        // (the link back, from L.to to k)
        via[L.to] = adj[L.to].find((q) => q.to === k) ?? null;
        H.push(nd, L.to);
      }
    }
  }
  return { next, dist, via };
}

/* ------------------------------------------------------------------ car routes */

/**
 * The way by car from lane (e0, d0) to lane (e1, d1): [[e, dir]…] from the first to the last
 * (Dijkstra over the lanes by their time, turns costing a little, lights more).
 */
export function carRoute(S, e0, d0, e1, d1) {
  const E = S.edges, N = S.nodes;
  const id = (e, d) => e * 2 + (d > 0 ? 0 : 1);
  const n = E.length * 2;
  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const H = new Heap();
  const s0 = id(e0, d0), t = id(e1, d1);
  dist[s0] = 0;
  H.push(0, s0);
  while (H.size) {
    const k = H.pop();
    const d = H.lastCost;
    if (d > dist[k]) continue;
    if (k === t) break;
    const e = k >> 1, dir = k & 1 ? -1 : 1;
    const nd = laneEnd(S, e, dir);
    const node = N[nd];
    const u = node.out.get(e);
    for (const e2 of node.edges) {
      if (e2 === e && node.deg > 1) continue;
      const d2 = dirFrom(S, e2, nd);
      const v = node.out.get(e2);
      // (the turn: straight on is cheapest; a left turn across the traffic dearer than a right)
      const cross = -u[0] * v[1] + u[1] * v[0];
      const dot = -(u[0] * v[0] + u[1] * v[1]);
      const turn = dot > 0.7 ? 0 : cross > 0 ? 3 : 6;
      const c = d + E[e2].laneLen / E[e2].speed + turn + (node.ctrl === 'signal' ? 8 : node.ctrl === 'giveway' ? 3 : 0);
      const k2 = id(e2, d2);
      if (c < dist[k2]) {
        dist[k2] = c;
        prev[k2] = k;
        H.push(c, k2);
      }
    }
  }
  if (!Number.isFinite(dist[t])) return null;
  const out = [];
  for (let k = t; k >= 0; k = prev[k]) {
    out.push([k >> 1, k & 1 ? -1 : 1]);
    if (k === s0) break;
  }
  return out.reverse();
}

/** Is the turn from (e1, d1) into (e2, d2) at their node a left (-1), right (1) or straight (0)? */
export function turnSide(S, e1, d1, e2, d2) {
  const node = S.nodes[laneEnd(S, e1, d1)];
  const u = node.out.get(e1), v = node.out.get(e2);
  if (e1 === e2) return -1;
  const dot = -(u[0] * v[0] + u[1] * v[1]);
  if (dot > 0.7) return 0;
  // (coming in along -u: v to its right is a cross product > 0 in this frame)
  const cross = -u[0] * v[1] + u[1] * v[0];
  return cross > 0 ? 1 : -1;
}

/* ------------------------------------------------------------------ parking */

function buildParking(S) {
  const slots = [];
  const { edges, nodes } = S;
  const [ox, , oz] = S.O;
  // the car parks' bays: in from the road beside the car park
  for (const lot of S.layout.parking ?? []) {
    let e = lot.road != null ? S.edgeIdx.get(lot.road) : null;
    const spaces = lot.spaces ?? (lot.p ? [{ p: lot.p, yaw: lot.yaw ?? 0 }] : []);
    if (!spaces.length) continue;
    const cx = spaces.reduce((a, q) => a + q.p[0], 0) / spaces.length + ox;
    const cz = spaces.reduce((a, q) => a + q.p[1], 0) / spaces.length + oz;
    if (e == null) e = nearestEdge(S, cx, cz);
    const E = edges[e], A = nodes[E.a];
    // the way in: the point of the road nearest the lot's middle, on the side it is on
    const t = Math.max(E.trimA + 6, Math.min(E.len - E.trimB - 6, (cx - A.x) * E.ux + (cz - A.z) * E.uz));
    const across = (cx - A.x) * -E.uz + (cz - A.z) * E.ux;
    const dir = across >= 0 ? 1 : -1; // (the lot on the right of that direction)
    const gx = A.x + E.ux * t - E.uz * Math.sign(across) * (E.halfW + E.pave * 0.6), gz = A.z + E.uz * t + E.ux * Math.sign(across) * (E.halfW + E.pave * 0.6);
    for (const sp of spaces) {
      const x = sp.p[0] + ox, z = sp.p[1] + oz;
      // a bay's yaw in the layout: degrees, 0 its open end (the aisle) to +z; parked nose in. (A car's
      // yaw has its nose along (cos, -sin).)
      const ya = ((sp.yaw ?? 0) * Math.PI) / 180;
      const nose = [-Math.sin(ya), -Math.cos(ya)];
      slots.push(slot(S, { kind: 'lot', x, z, yaw: Math.atan2(-nose[1], nose[0]), e, dir, t, gate: [gx, gz], lot: lot.id }));
    }
  }
  // kerb bays along the streets, both sides
  for (const E of edges) {
    if (E.kind !== 'street') continue;
    const A = nodes[E.a];
    for (const dir of [1, -1]) {
      const sg = dir; // (the right of the direction: + for a→b)
      const off = E.halfW + 0.45;
      for (let t = E.trimA + 5; t <= E.len - E.trimB - 5; t += KERB_STEP) {
        const x = A.x + E.ux * t - E.uz * off * sg, z = A.z + E.uz * t + E.ux * off * sg;
        slots.push(slot(S, { kind: 'kerb', x, z, yaw: Math.atan2(-E.uz * dir, E.ux * dir), e: E.i, dir, t }));
      }
    }
  }
  S.slots = slots;
  S.slotGrid = new Map();
  for (const q of slots) {
    const key = `${Math.floor(q.x / 40)},${Math.floor(q.z / 40)}`;
    if (!S.slotGrid.has(key)) S.slotGrid.set(key, []);
    S.slotGrid.get(key).push(q);
  }
  // (no bays in front of an entrance: kept clear)
  for (const b of S.layout.buildings ?? [])
    for (const en of b.entrances ?? []) {
      const x = en.p[0] + ox, z = en.p[1] + oz;
      for (const q of slotsNear(S, x, z, 6)) if (q.kind === 'kerb' && hyp(q.x - x, q.z - z) < 4.5) q.blocked = true;
    }
}

/**
 * A bay: its lane (e, dir) and the s along it where a car leaves the lane to go in (and comes
 * back out), the way in (`path`: from the lane to the bay, sampled).
 */
function slot(S, o) {
  const E = S.edges[o.e];
  const s = o.dir > 0 ? o.t - E.trimA : E.len - o.t - E.trimB;
  const kerb = o.kind === 'kerb';
  const q = { id: 0, ...o, s: Math.max(1, Math.min(E.laneLen - 1, s - (kerb ? 7 : 0))), car: null, blocked: false };
  // in: from its lane (7 m short of a kerb bay), past the car park's gate and the aisle in front of the bay
  const a = lanePos(S, o.e, o.dir, E.perDir - 1, q.s);
  const pts = [[a[0], a[1]]];
  const aisle = [];
  if (o.gate) aisle.push(o.gate);
  if (!kerb) {
    const ny = [Math.cos(o.yaw), -Math.sin(o.yaw)];
    aisle.push([o.x - ny[0] * 4.5, o.z - ny[1] * 4.5]);
  }
  pts.push(...aisle, [o.x, o.z]);
  q.path = sampled(pts);
  // out: a kerb bay forwards on to its lane 7 m on; a car park's bay backwards to the aisle, then out by the gate
  q.joinS = Math.max(1, Math.min(E.laneLen - 1, kerb ? s + 7 : q.s));
  const b = lanePos(S, o.e, o.dir, E.perDir - 1, q.joinS);
  q.out = sampled([[o.x, o.z], ...aisle.slice().reverse(), [b[0], b[1]]]);
  q.backOut = kerb ? 0 : 4.5;
  q.id = S.slotsN = (S.slotsN ?? 0) + 1;
  return q;
}
function sampled(pts) {
  const x = pts.map((p) => p[0]), z = pts.map((p) => p[1]), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(x[i] - x[i - 1], z[i] - z[i - 1]));
  return { x, z, cum, len: cum.at(-1) };
}

/** The bays within r m of (x, z). */
export function slotsNear(S, x, z, r) {
  const out = [];
  const c = Math.ceil(r / 40);
  const gx = Math.floor(x / 40), gz = Math.floor(z / 40);
  for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) for (const q of S.slotGrid.get(`${gx + i},${gz + j}`) ?? []) if (hyp(q.x - x, q.z - z) <= r) out.push(q);
  return out;
}
/** The nearest free bay to (x, z) (within r m, growing to the whole city), or null. */
export function freeSlot(S, x, z, r = 80) {
  for (let R = r; R < 4000; R *= 2) {
    let best = null, bd = Infinity;
    for (const q of slotsNear(S, x, z, R)) {
      if (q.car || q.blocked) continue;
      const d = hyp(q.x - x, q.z - z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best) return best;
  }
  return null;
}

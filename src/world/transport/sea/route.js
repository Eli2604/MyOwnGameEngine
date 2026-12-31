/**
 * Voyages' routes (no three.js, no simulation): a named round of stops (harbours: a landing stage,
 * a pier, a beach on an island's shore, an anchorage) and the way by sea between each and the
 * next, planned round the land and over water deep enough for the boat.
 *
 * A route is plain data (the world's frame: x east, z south, metres):
 *
 *   {
 *     name, loop (true: from the last stop back to the first),
 *     stops: [{
 *       name, place (the place it is in, a world of places: the Fantasy world's file; null: anywhere),
 *       kind: 'stage' | 'pier' | 'beach' | 'anchor',
 *       p: [x, z]          where the boat lies there (alongside, or run up on the beach),
 *       yaw                its heading there (rad, the boat's: bow along (cos, −sin)),
 *       moor: [x, y, z]    where its painter is made fast (a bollard, a stake on the beach),
 *       land: [x, y, z]    where its crew steps ashore (on the stage, the pier, the dry beach),
 *       stay               how long the crew stays ashore (s),
 *       ashore             'camp' | 'tavern' | 'auto' (by the time of day, the crew, what is there),
 *       camp, tavern       the ids of a camp site and a tavern there (library/models/campSite.json, tavern.json: their spots)
 *     }],
 *     keepOff: [{ c: [x, z], r }]   what to keep clear of (a ship at anchor, a rock)
 *   }
 *
 * Planning (planRoute): for each leg, A* over a grid of `cell` m on the water (a cell is water
 * where depthAt(x, z), the depth under the still sea, is at least the boat's draft and a margin,
 * there and `clear` m round it), from the stop to the next; the path then pulled tight (string
 * pulling: each point straight on to the furthest one it can see over deep water). Each leg:
 * { from, to, pts: [[x, z], ...], s: [cumulative length], length }.
 *
 * Steering (anything that sails: a rowing boat's helmsman, sim/voyages.js; the frigate's pilot,
 * src/ai/commanders/sailingMaster.js, later):
 *
 *   nextWaypoint(route, cur, [x, z])   the mark to steer for now: { p, radius, last, stop, leg }
 *                                      (cur { leg, i }: advanced as each mark is reached)
 *   pointAlong(leg, s)                 where on the leg s m along it is, its heading: the boats
 *                                      not simulated (another place's) go by this
 *   pilotLeg(route, k)                 a leg as a sailing master's orders: { route: marks, anchorAt }
 */

export const NAV = { cell: 2, margin: 30, clear: 1.6, depth: 0.5, maxNodes: 120000 };

/** The stops in a model's text ("name x,z kind stay ashore; ..."), in the model's frame. */
export function parseStops(text) {
  const out = [];
  for (const part of String(text ?? '').split(';')) {
    const tok = part.trim().split(/\s+/).filter(Boolean);
    if (tok.length < 2) continue;
    const xy = tok[1].split(',').map(Number);
    if (xy.length < 2 || !xy.every(Number.isFinite)) continue;
    const kinds = ['stage', 'pier', 'beach', 'anchor'];
    const ashore = ['camp', 'tavern', 'auto'];
    const s = { name: tok[0].replace(/_/g, ' '), p: [xy[0], xy[1]], kind: 'stage', stay: 120, ashore: 'auto' };
    if (xy.length >= 3) s.yawDeg = xy[2];
    for (const t of tok.slice(2)) {
      if (kinds.includes(t)) s.kind = t;
      else if (ashore.includes(t)) s.ashore = t;
      else if (/^\d+(\.\d+)?s$/.test(t)) s.stay = parseFloat(t);
      else if (/^land=/.test(t)) s.landRel = t.slice(5).split(',').map(Number);
    }
    out.push(s);
  }
  return out;
}

/** The stops written back as text (parseStops' inverse, for the editor). */
export function formatStops(stops) {
  return stops
    .map((s) => [s.name.replace(/\s+/g, '_'), `${+s.p[0].toFixed(2)},${+s.p[1].toFixed(2)}${s.yawDeg != null ? `,${s.yawDeg}` : ''}`, s.kind, `${s.stay}s`, s.ashore, ...(s.landRel ? [`land=${s.landRel.join(',')}`] : [])].join(' '))
    .join('; ');
}

/** A route with its stops filled in (headings, where to moor and to step ashore). */
export function makeRoute({ name = 'Voyage', stops = [], loop = true, keepOff = [] } = {}) {
  const S = stops.map((s, k) => {
    const yaw = s.yaw ?? (s.yawDeg != null ? (s.yawDeg * Math.PI) / 180 : 0);
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    return {
      name: s.name ?? `Stop ${k + 1}`,
      place: s.place ?? null,
      kind: s.kind ?? 'stage',
      p: s.p.slice(0, 2),
      yaw,
      moor: s.moor ?? [s.p[0] + fx * 2.5, null, s.p[1] + fz * 2.5],
      land: s.land ?? [s.p[0], null, s.p[1]],
      stay: s.stay ?? 120,
      ashore: s.ashore ?? 'auto',
      camp: s.camp ?? null,
      tavern: s.tavern ?? null,
      // (the station of a line it is, a ferry line's boat: world/transport/routes/ferryVoyages.js)
      ...(s.station ? { station: s.station } : {}),
    };
  });
  return { name, loop, stops: S, keepOff: keepOff.map((o) => ({ c: o.c.slice(), r: o.r })), legs: [] };
}

/** The leg from stop k (to the next). */
export function legOf(route, k) {
  return route.legs[((k % route.legs.length) + route.legs.length) % route.legs.length];
}

/** How many legs a round has. */
export function legCount(route) {
  return route.loop ? route.stops.length : Math.max(0, route.stops.length - 1);
}

/**
 * Every leg planned (see the top). depthAt(x, z): the water's depth there under the still sea (m;
 * ≤ 0 on land). opts: { cell, margin, clear, depth (the least depth: the boat's draft and some) }.
 */
export function planRoute(route, depthAt, opts = {}) {
  const o = { ...NAV, ...opts };
  const deep = (x, z) => {
    for (const k of route.keepOff) if (Math.hypot(x - k.c[0], z - k.c[1]) < k.r) return false;
    return depthAt(x, z) >= o.depth;
  };
  route.legs = [];
  const n = legCount(route);
  for (let k = 0; k < n; k++) {
    const a = route.stops[k], b = route.stops[(k + 1) % route.stops.length];
    // (no way within the box round the two stops: a wider one, the way round a headland, a quay)
    let pts = planLeg(a.p, b.p, deep, o);
    for (const m of [3, 8]) if (!pts) pts = planLeg(a.p, b.p, deep, { ...o, margin: o.margin * m });
    route.legs.push(legFrom(k, pts ?? [a.p.slice(), b.p.slice()], !pts));
  }
  return route;
}

/** A leg from its points (from: its stop's index; failed: no way by water was found). Also drawnRoute.js's. */
export function legFrom(k, pts, failed) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { from: k, pts, s, length: s[s.length - 1], failed };
}

/**
 * A* from a to b ([x, z]) over the water (deep(x, z) and `clear` m round it), then pulled tight.
 * The ends themselves may be shallow (a beach, alongside a stage): they are joined to the nearest
 * water cell within 12 m. → [[x, z], ...] or null (no way by water).
 */
export function planLeg(a, b, deep, o = NAV) {
  planLeg.lastFailed = false;
  const c = o.cell;
  const x0 = Math.min(a[0], b[0]) - o.margin, z0 = Math.min(a[1], b[1]) - o.margin;
  const x1 = Math.max(a[0], b[0]) + o.margin, z1 = Math.max(a[1], b[1]) + o.margin;
  const nx = Math.ceil((x1 - x0) / c) + 1, nz = Math.ceil((z1 - z0) / c) + 1;
  const N = nx * nz;
  const ok = new Uint8Array(N);
  const cx = (i) => x0 + i * c, cz = (k) => z0 + k * c;
  const r = o.clear;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = cx(i), z = cz(k);
      ok[i + nx * k] = deep(x, z) && deep(x + r, z) && deep(x - r, z) && deep(x, z + r) && deep(x, z - r) ? 1 : 0;
    }
  const cellOf = (p) => [Math.round((p[0] - x0) / c), Math.round((p[1] - z0) / c)];
  // (an end on shallow water: the nearest water cell to it)
  const near = (p) => {
    const [i0, k0] = cellOf(p);
    let best = -1, bd = Infinity;
    const R = Math.ceil(12 / c);
    for (let dk = -R; dk <= R; dk++)
      for (let di = -R; di <= R; di++) {
        const i = i0 + di, k = k0 + dk;
        if (i < 0 || k < 0 || i >= nx || k >= nz || !ok[i + nx * k]) continue;
        const d = Math.hypot(cx(i) - p[0], cz(k) - p[1]);
        if (d < bd) (bd = d), (best = i + nx * k);
      }
    return best;
  };
  const s = near(a), g = near(b);
  if (s < 0 || g < 0) {
    planLeg.lastFailed = true;
    return null;
  }
  // A* (8 neighbours; the heuristic the straight distance)
  const G = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = [];
  const push = (n, f) => {
    heap.push([f, n]);
    let j = heap.length - 1;
    while (j > 0) {
      const q = (j - 1) >> 1;
      if (heap[q][0] <= heap[j][0]) break;
      [heap[q], heap[j]] = [heap[j], heap[q]];
      j = q;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let j = 0;
      for (;;) {
        const l = 2 * j + 1, rr = l + 1;
        let m = j;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
        if (m === j) break;
        [heap[m], heap[j]] = [heap[j], heap[m]];
        j = m;
      }
    }
    return top;
  };
  const gx = g % nx, gz = (g / nx) | 0;
  const H = (n) => Math.hypot((n % nx) - gx, ((n / nx) | 0) - gz);
  G[s] = 0;
  push(s, H(s));
  let seen = 0;
  const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length && seen < o.maxNodes) {
    const [, n] = pop();
    if (closed[n]) continue;
    closed[n] = 1;
    seen++;
    if (n === g) break;
    const i = n % nx, k = (n / nx) | 0;
    for (const [di, dk, w] of D8) {
      const ii = i + di, kk = k + dk;
      if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      const m = ii + nx * kk;
      if (!ok[m] || closed[m]) continue;
      // (no corner cutting past land)
      if (di && dk && (!ok[i + di + nx * k] || !ok[i + nx * (k + dk)])) continue;
      const gg = G[n] + w;
      if (gg < G[m]) {
        G[m] = gg;
        from[m] = n;
        push(m, gg + H(m));
      }
    }
  }
  if (!closed[g]) {
    planLeg.lastFailed = true;
    return null;
  }
  const cells = [];
  for (let n = g; n >= 0; n = from[n]) cells.push([cx(n % nx), cz((n / nx) | 0)]);
  cells.reverse();
  const raw = [a.slice(), ...cells, b.slice()];
  // pulled tight: from each point straight on to the furthest one it sees over deep water
  const sees = (p, q) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.ceil(L / (c * 0.5)));
    for (let j = 1; j < n; j++) {
      const t = j / n;
      const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      const [i, k] = cellOf([x, z]);
      if (i < 0 || k < 0 || i >= nx || k >= nz || !ok[i + nx * k]) return false;
    }
    return true;
  };
  // (the first and last hops, from a shallow end to its water cell, are kept as they are)
  const out = [raw[0], raw[1]];
  let at = 1;
  while (at < raw.length - 2) {
    let j = raw.length - 2;
    while (j > at + 1 && !sees(raw[at], raw[j])) j--;
    out.push(raw[j]);
    at = j;
  }
  out.push(raw[raw.length - 1]);
  // (two points closer than half a metre: one; the ends kept)
  const tight = [out[0]];
  for (let k = 1; k < out.length; k++) {
    const q = out[k];
    const near = Math.hypot(q[0] - tight.at(-1)[0], q[1] - tight.at(-1)[1]) < 0.5;
    if (!near) tight.push(q);
    else if (k === out.length - 1) tight[tight.length - 1] = q;
  }
  if (tight.length < 2) tight.push(out.at(-1));
  return tight;
}

/** Where s m along a leg is ({ p, heading (rad, as a boat's yaw), done }). */
export function pointAlong(leg, s) {
  const { pts, s: S } = leg;
  if (s <= 0) return { p: pts[0].slice(), heading: headingOf(pts[0], pts[1] ?? pts[0]), i: 0, done: false };
  if (s >= leg.length) {
    const n = pts.length;
    return { p: pts[n - 1].slice(), heading: headingOf(pts[n - 2] ?? pts[n - 1], pts[n - 1]), i: n - 1, done: true };
  }
  let i = 1;
  while (i < S.length - 1 && S[i] < s) i++;
  const t = (s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]);
  const a = pts[i - 1], b = pts[i];
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: headingOf(a, b), i, done: false };
}

/** A boat's yaw for a bow pointing from a to b (its bow along (cos yaw, −sin yaw)). */
export function headingOf(a, b) {
  return Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
}

/** How far along a leg the point nearest p is (m): a boat taken off the water onto the leg's arithmetic. */
export function sAlong(leg, p) {
  let best = 0, bd = Infinity;
  for (let i = 1; i < leg.pts.length; i++) {
    const a = leg.pts[i - 1], b = leg.pts[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
    const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
    if (d < bd) (bd = d), (best = leg.s[i - 1] + t * Math.sqrt(L2));
  }
  return best;
}

/**
 * The mark to steer for now on the leg cur.leg (cur: { leg, i }, i the next mark's index; it is
 * moved on as each is reached, or passed: nearer the one after it). The last mark is the stop:
 * come up to it slowly, close (radius 1.2 m), the others are passed at `radius` m.
 */
export function nextWaypoint(route, cur, p, { radius = 4 } = {}) {
  const leg = legOf(route, cur.leg);
  const n = leg.pts.length;
  cur.i = Math.max(1, Math.min(n - 1, cur.i ?? 1));
  while (cur.i < n - 1) {
    const q = leg.pts[cur.i];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = leg.pts[cur.i + 1];
    // (reached it, or nearer to the one after it than this is to that: passed)
    const past = Math.hypot(nx[0] - p[0], nx[1] - p[1]) < Math.hypot(nx[0] - q[0], nx[1] - q[1]) - 0.5;
    if (d < radius || past) cur.i++;
    else break;
  }
  const last = cur.i === n - 1;
  const stop = route.stops[(leg.from + 1) % route.stops.length];
  return { p: leg.pts[cur.i].slice(), radius: last ? 1.2 : radius, last, stop, leg };
}

/** A leg as a sailing master's orders (src/ai/commanders/sailingMaster.js Pilot: its marks, where to anchor). */
export function pilotLeg(route, k) {
  const leg = legOf(route, k);
  const stop = route.stops[(leg.from + 1) % route.stops.length];
  return { route: leg.pts.slice(1, -1).map((q) => q.slice()), anchorAt: stop.p.slice(), stop };
}

/**
 * The depth under the still sea from a voxel world (a single scene: no land function): where the
 * column at (x, z) has ground (bottom(i): a voxel that is not water nor a boat's) at the sea's
 * level it is land (0); else the depth down to the first ground under it. The world's frame.
 */
export function voxelDepth(w, level, bottom) {
  const h = w.h;
  return (x, z) => {
    if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) return 0;
    const ix = Math.floor(x / h), iz = Math.floor(z / h);
    for (let y = Math.floor(level / h); y >= 0; y--) {
      const i = w.idx(ix, y, iz);
      if (bottom(i)) return Math.max(0, level - (y + 1) * h);
    }
    return level;
  };
}

import { makeRoute, planLeg, legFrom, pointAlong, sAlong, headingOf, NAV } from './route.js';

/**
 * Sea routes drawn in the terrain editor (FEAT-236 SR1; no three.js, no simulation): Terrain ›
 * Polyline › ⛴ Sea route (editor/seaRouteTool.js). The user clicks points over the water; each is
 * snapped off the land into water deep enough for the chosen vessel's draught, and the line is
 * checked as it is drawn (red where it runs over land or water too shallow, green otherwise).
 * Enter keeps it in the terrain layer's route list (world/gen/terrain/terrainLayer.js D.routes) as
 *
 *   { id, name, kind: 'sea', points: [[x, z], …] (the terrain's frame, m), loop (true: back to the
 *     first point; false: there and back), vessel (a SEA_VESSELS key), draught (m), width, surface }
 *
 * The way a boat sails (seaRoutePath): the drawn points, and where a drawn leg crosses land or
 * shallows the sea planner (route.js planLeg) fills a way round over deep water; nothing is
 * planned where the user's line is clear. A voyage (voyages.js) sails a drawn route between its
 * stops (drawnVoyageRoute, planDrawnRoute): its legs are the drawn line's sections from stop to
 * stop; a stop off the line is joined to it by the planner. Stops placed on the route and the
 * timetabled service are WP-TR's (FEAT-236 SR2).
 *
 *   SEA_VESSELS, needDepth(draught)          the vessels and the depth each needs
 *   normalizeSeaRoute(r, k)                  one sea route kept clean (terrainLayer.js normalizeRoute)
 *   snapToWater(p, depthAt, need)            a clicked point moved to the nearest water deep enough
 *   checkSeaLine(points, depthAt, o)         the depth check of a line: points and coloured pieces
 *   seaRoutePath(route, depthAt)             the way a boat sails it (gaps filled by the planner)
 *   worldSeaRoutes(w), withSeaRoutes(specs, w)  a world's drawn sea routes; voyage specs naming one
 *   drawnVoyageRoute(rec, o), planDrawnRoute(route, depthAt, o)   a voyage's route on a drawn one
 *   planViaRoute(route, depthAt, o)          a voyage's legs each along its drawn route (route.via[k]) or planned (WP-SEASTOP)
 *
 * depthAt(x, z): the water's depth there under the still surface (m; ≤ 0 or −Infinity: land).
 */

/** The vessels a sea route is drawn for: their draught (m, the depth of the keel under the water). */
export const SEA_VESSELS = {
  canoe: { label: 'Canoe', draught: 0.25 },
  row: { label: 'Rowing boat', draught: 0.3 },
  motor: { label: 'Motor boat', draught: 0.45 },
  sail: { label: 'Sailing dinghy', draught: 0.7 },
  launch: { label: 'Motor launch', draught: 1.2 },
  ferry: { label: 'Ferry', draught: 2.5 },
  frigate: { label: 'Frigate', draught: 4.8 },
};
/** underKeel: water under the keel (m); clear: the way kept this far from shallows on each side (m); reach: how far a click is snapped (m); step: the check's sampling (m). */
export const SEA_ROUTE = { underKeel: 0.3, clear: 1.6, reach: 30, step: 1, draught: [0.1, 12] };

/** The least depth a vessel of this draught sails in (m). */
export const needDepth = (draught) => Math.max(0.2, (+draught || 0) + SEA_ROUTE.underKeel);

const r2 = (v) => Math.round(v * 100) / 100;
const bool = (v) => v === true || v === 'true' || v === 'yes' || v === 1 || v === '1';

/** One sea route kept clean (see the top). */
export function normalizeSeaRoute(r = {}, k = 0) {
  const vessel = SEA_VESSELS[r.vessel] ? r.vessel : 'motor';
  const d = +r.draught;
  const draught = Number.isFinite(d) && d > 0 ? Math.min(SEA_ROUTE.draught[1], Math.max(SEA_ROUTE.draught[0], d)) : SEA_VESSELS[vessel].draught;
  const pts = (Array.isArray(r.points) ? r.points : []).map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [NaN, NaN])).filter((p) => p.every(Number.isFinite));
  const name = String(r.name ?? '').trim().slice(0, 60) || `Sea route ${k + 1}`;
  return {
    id: String(r.id ?? '').trim() || `sea-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    kind: 'sea',
    points: pts,
    loop: bool(r.loop),
    vessel,
    draught,
    width: Math.max(1, Math.round(draught * 4 * 10) / 10),
    surface: 'water',
  };
}

/** Is (x, z) water at least `need` deep, and `clear` m round it on four sides? */
function deepClear(depthAt, need, clear) {
  const dp = (x, z) => {
    const d = depthAt(x, z);
    return Number.isFinite(d) && d >= need;
  };
  return (x, z) => dp(x, z) && (!clear || (dp(x + clear, z) && dp(x - clear, z) && dp(x, z + clear) && dp(x, z - clear)));
}

/**
 * A clicked point snapped off the land into water deep enough (need m, `clear` m round it): the
 * nearest such point within `reach` m. → { p, moved (m), ok } (none within reach: p as clicked, ok false).
 */
export function snapToWater(p, depthAt, need, { reach = SEA_ROUTE.reach, step = SEA_ROUTE.step, clear = SEA_ROUTE.clear } = {}) {
  const ok = deepClear(depthAt, need, clear);
  if (ok(p[0], p[1])) return { p: [r2(p[0]), r2(p[1])], moved: 0, ok: true };
  for (let r = step; r <= reach + 1e-9; r += step) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / step));
    let best = null, bd = -Infinity;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r;
      if (!ok(x, z)) continue;
      // (of the ring's points, the deepest: off the shore, not along it)
      const d = depthAt(x, z);
      if (d > bd) (bd = d), (best = [x, z]);
    }
    if (best) return { p: [r2(best[0]), r2(best[1])], moved: r2(r), ok: true };
  }
  return { p: [r2(p[0]), r2(p[1])], moved: 0, ok: false };
}

/** Why a point fails (land | shallow), or null: deep enough. */
function why(depthAt, need, x, z) {
  const d = depthAt(x, z);
  if (!Number.isFinite(d) || d <= 0) return 'land';
  return d < need ? 'shallow' : null;
}

/**
 * The depth check of a line as it is drawn (points, and the closing leg when `loop`): each point
 * { p, depth, why: 'land' | 'shallow' | null }, and the line cut into pieces { a, b, ok, why } where
 * it goes in and out of deep enough water (sampled every `step` m). o: { draught | need, loop, step }.
 * → { points, pieces, ok, bad (points that fail), need }
 */
export function checkSeaLine(points, depthAt, { draught = SEA_VESSELS.motor.draught, need = needDepth(draught), loop = false, step = SEA_ROUTE.step } = {}) {
  const P = points.filter((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1]));
  const pts = P.map((p) => {
    const d = depthAt(p[0], p[1]);
    return { p: p.slice(0, 2), depth: Number.isFinite(d) ? r2(d) : null, why: why(depthAt, need, p[0], p[1]) };
  });
  const pieces = [];
  const segs = [];
  for (let i = 1; i < P.length; i++) segs.push([P[i - 1], P[i]]);
  if (loop && P.length >= 3) segs.push([P[P.length - 1], P[0]]);
  for (const [a, b] of segs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.min(2000, Math.ceil(L / step)));
    let start = a, state = why(depthAt, need, a[0], a[1]);
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const w = why(depthAt, need, q[0], q[1]);
      if (w !== state) {
        pieces.push({ a: start, b: q, ok: !state, why: state });
        (start = q), (state = w);
      }
    }
    if (start !== b) pieces.push({ a: start, b: b.slice(0, 2), ok: !state, why: state });
  }
  const bad = pts.filter((q) => q.why).length;
  return { points: pts, pieces, ok: !bad && pieces.every((q) => q.ok), bad, need };
}

/** Is the straight line a→b over water `need` deep and clear (sampled every half cell)? */
function seesClear(a, b, ok, step = NAV.cell * 0.5) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(L / step));
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    if (!ok(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
  }
  return true;
}

/** The planner's way a→b (route.js planLeg, a wider box if the first finds none), or null. */
function plannedWay(a, b, depthAt, need, o = {}) {
  const deep = (x, z) => {
    const d = depthAt(x, z);
    return Number.isFinite(d) && d >= need;
  };
  const opts = { ...NAV, ...o, depth: need };
  let pts = planLeg(a, b, deep, opts);
  for (const m of [3, 8]) if (!pts) pts = planLeg(a, b, deep, { ...opts, margin: opts.margin * m });
  return pts;
}

/**
 * The way a boat sails a drawn route (its points, closed when it loops): each drawn leg kept where
 * it runs over water deep enough and clear; where it crosses land or shallows, the planner's way
 * round instead (the user drew none that a boat can take). o: { draught (the least: the route's
 * own if deeper), clear }. → { pts, s, length, filled: [leg indices planned], failed: [legs with no way] }
 */
export function seaRoutePath(route, depthAt, o = {}) {
  const R = route.kind === 'sea' && Array.isArray(route.points) ? route : normalizeSeaRoute(route);
  const need = needDepth(Math.max(R.draught ?? 0, o.draught ?? 0));
  const clear = o.clear ?? SEA_ROUTE.clear;
  const ok = deepClear(depthAt, need, clear);
  const P = R.points.map((q) => q.slice(0, 2));
  if (R.loop && P.length >= 3) P.push(P[0].slice());
  const out = P.length ? [P[0]] : [];
  const filled = [], failed = [];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i];
    if (seesClear(a, b, ok)) {
      out.push(b);
      continue;
    }
    const way = plannedWay(a, b, depthAt, need, { clear });
    if (way) {
      filled.push(i - 1);
      for (const q of way.slice(1)) out.push(q.slice());
    } else {
      failed.push(i - 1);
      out.push(b);
    }
  }
  const leg = legFrom(0, out.length >= 2 ? out : [...out, ...out], false);
  return { pts: leg.pts, s: leg.s, length: leg.length, filled, failed };
}

/** The sea routes drawn on a world's terrains (their layers' routes of kind sea), moved into the world's frame. */
export function worldSeaRoutes(w) {
  const out = [];
  for (const e of w?.objectTree ?? []) {
    const rec = e?.rec ?? e;
    const L = rec?.params?.layer;
    if (!L || typeof L !== 'object') continue;
    const ox = rec.x ?? 0, oz = rec.z ?? 0;
    (L.routes ?? []).forEach((r, k) => {
      if (r?.kind !== 'sea') return;
      const R = normalizeSeaRoute(r, k);
      out.push({ ...R, points: R.points.map(([x, z]) => [x + ox, z + oz]) });
    });
  }
  return out;
}

/** Voyage specs whose `seaRoute` names a drawn route (or its id): the route itself put in its place. */
export function withSeaRoutes(specs, w) {
  if (!specs.some((s) => typeof s?.seaRoute === 'string')) return specs;
  const all = worldSeaRoutes(w);
  return specs.map((s) => {
    if (typeof s?.seaRoute !== 'string') return s;
    const r = all.find((q) => q.name === s.seaRoute || q.id === s.seaRoute);
    return r ? { ...s, seaRoute: r } : { ...s, seaRoute: null };
  });
}

/**
 * A voyage's route (route.js makeRoute's) on a drawn sea route: its stops (route.js stops; none:
 * the drawn line's ends: its first point, and on a there-and-back route its last) visited in turn,
 * and on a there-and-back route back the same way. Its legs are made by planDrawnRoute.
 */
export function drawnVoyageRoute(rec, { stops = null, name = null, keepOff = [] } = {}) {
  const R = normalizeSeaRoute(rec);
  const P = R.points;
  let S = (stops ?? []).filter((s) => s?.p);
  if (!S.length && P.length) {
    const end = (p, q, nm) => ({ name: nm, kind: 'stage', p: p.slice(), yaw: headingOf(p, q) });
    S = [end(P[0], P[1] ?? P[0], `${R.name} start`)];
    if (!R.loop && P.length >= 2) S.push(end(P[P.length - 1], P[P.length - 2], `${R.name} end`));
  }
  if (!R.loop && S.length === 1 && P.length >= 2) S.push({ name: `${R.name} end`, kind: 'stage', p: P[P.length - 1].slice(), yaw: 0 });
  // (there and back: out through the stops and back through them, the first not twice)
  const seq = R.loop ? S : [...S, ...S.slice(1, -1).reverse()];
  const route = makeRoute({ name: name ?? R.name, stops: seq, loop: true, keepOff });
  route.drawn = R;
  return route;
}

/** The points from s0 to s1 along a path (s1 < s0: back along it), their ends included. */
function section(path, s0, s1) {
  const out = [pointAlong(path, s0).p];
  if (s1 >= s0) {
    for (let i = 0; i < path.pts.length; i++) if (path.s[i] > s0 + 1e-6 && path.s[i] < s1 - 1e-6) out.push(path.pts[i].slice());
  } else {
    for (let i = path.pts.length - 1; i >= 0; i--) if (path.s[i] < s0 - 1e-6 && path.s[i] > s1 + 1e-6) out.push(path.pts[i].slice());
  }
  out.push(pointAlong(path, s1).p);
  return out;
}

/**
 * The legs of a voyage's route on a drawn sea route (route.drawn, drawnVoyageRoute's): each leg
 * the drawn way's section from its stop to the next (on a loop, on round past the first point; on
 * a there-and-back route, back along it), the stop joined to the line straight where that is
 * clear, by the planner where it is not. o: { depth (the least depth the boat needs, m), clear }.
 */
export function planDrawnRoute(route, depthAt, o = {}) {
  const R = route.drawn;
  const need = Math.max(o.depth ?? 0, needDepth(R.draught));
  const clear = o.clear ?? SEA_ROUTE.clear;
  const ok = deepClear(depthAt, need, clear);
  const way = seaRoutePath(R, depthAt, { clear, draught: need - SEA_ROUTE.underKeel });
  const path = legFrom(0, way.pts, false);
  const at = route.stops.map((s) => sAlong(path, s.p));
  const join = (from, to) => {
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.5 || seesClear(from, to, ok)) return [from.slice(), to.slice()];
    return plannedWay(from, to, depthAt, need, { clear }) ?? [from.slice(), to.slice()];
  };
  route.legs = [];
  const n = route.stops.length;
  for (let k = 0; k < n; k++) {
    const A = route.stops[k], B = route.stops[(k + 1) % n];
    const s0 = at[k], s1 = at[(k + 1) % n];
    let mid;
    if (R.loop) mid = s1 > s0 + 1e-6 ? section(path, s0, s1) : [...section(path, s0, path.length), ...section(path, 0, s1).slice(1)];
    else mid = section(path, s0, s1);
    const pts = [...join(A.p, mid[0]), ...mid.slice(1, -1), ...join(mid[mid.length - 1], B.p)];
    // (two points closer than half a metre: one; the ends kept)
    const tight = [pts[0]];
    for (let j = 1; j < pts.length; j++) {
      const q = pts[j];
      if (Math.hypot(q[0] - tight.at(-1)[0], q[1] - tight.at(-1)[1]) >= 0.5) tight.push(q);
      else if (j === pts.length - 1) tight[tight.length - 1] = q;
    }
    if (tight.length < 2) tight.push(B.p.slice());
    route.legs.push(legFrom(k, tight, way.failed.length > 0));
  }
  return route;
}

/** A line's points with those closer than half a metre to the one before dropped (its ends kept). */
function tighten(pts, last) {
  const tight = [pts[0]];
  for (let j = 1; j < pts.length; j++) {
    const q = pts[j];
    if (Math.hypot(q[0] - tight.at(-1)[0], q[1] - tight.at(-1)[1]) >= 0.5) tight.push(q);
    else if (j === pts.length - 1) tight[tight.length - 1] = q;
  }
  if (tight.length < 2) tight.push(last.slice());
  return tight;
}

/**
 * The legs of a voyage's route whose stops stand on several drawn sea routes, or on none (WP-SEASTOP: a line's boats,
 * world/transport/routes/ferryVoyages.js): route.via[k], the drawn route (its record, the world's frame) both ends of leg
 * k stand on, or null. A leg with one is that route's way (seaRoutePath: drawn, gaps filled) from the stop to the next,
 * each joined to it as planDrawnRoute's; a leg with none (its stops on two routes, the user drew no way between them)
 * the sea planner's. o: { depth, clear }.
 */
export function planViaRoute(route, depthAt, o = {}) {
  const clear = o.clear ?? SEA_ROUTE.clear;
  const ways = new Map();
  route.legs = [];
  const n = route.stops.length;
  const legs = route.loop ? n : Math.max(0, n - 1);
  for (let k = 0; k < legs; k++) {
    const A = route.stops[k], B = route.stops[(k + 1) % n];
    const R = route.via?.[k] ? normalizeSeaRoute(route.via[k]) : null;
    let pts, failed = false;
    if (R && R.points.length >= 2) {
      const need = Math.max(o.depth ?? 0, needDepth(R.draught));
      const ok = deepClear(depthAt, need, clear);
      const key = JSON.stringify([R.points, R.loop, need]);
      let W = ways.get(key);
      if (!W) {
        const way = seaRoutePath(R, depthAt, { clear, draught: need - SEA_ROUTE.underKeel });
        ways.set(key, (W = { path: legFrom(0, way.pts, false), failed: way.failed.length > 0 }));
      }
      const path = W.path;
      const s0 = sAlong(path, A.p), s1 = sAlong(path, B.p);
      const mid = R.loop && s1 < s0 - 1e-6 ? [...section(path, s0, path.length), ...section(path, 0, s1).slice(1)] : section(path, s0, s1);
      const join = (from, to) => {
        if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.5 || seesClear(from, to, ok)) return [from.slice(), to.slice()];
        return plannedWay(from, to, depthAt, need, { clear }) ?? [from.slice(), to.slice()];
      };
      pts = [...join(A.p, mid[0]), ...mid.slice(1, -1), ...join(mid[mid.length - 1], B.p)];
      failed = W.failed;
    } else {
      const need = Math.max(o.depth ?? 0, 0.2);
      const way = plannedWay(A.p, B.p, depthAt, need, { clear });
      pts = way ?? [A.p.slice(), B.p.slice()];
      failed = !way;
    }
    route.legs.push(legFrom(k, tighten(pts, B.p), failed));
  }
  return route;
}

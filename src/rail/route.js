import { railLine, pointAt, trackById } from './line.js';

/**
 * The trains' routes over the line (src/rail/line.js; no three.js): the way a train goes from
 * one terminus to the other, as one distance x along it (metres, from the departure platform's
 * buffer stop), over the tracks it runs on.
 *
 * Both stations are termini with one crossover in the throat (line.js X@city, X@city2). Its
 * diagonal leads from the track in from the line onto the other one, nearer the platforms: an
 * arriving train crosses over to the platform of the track the trains leave by, and leaves from
 * it again, straight out, the other way. So:
 *
 *   east: A@city (out of the Port city's platform 2, from its buffers) → A@railway → A@city2 as
 *         far as the crossover → X@city2 → B@city2 back towards its buffers: in at Eastgate's
 *         platform 1, running against B's own direction (s falling);
 *   west: B@city2 (out of Eastgate's platform 1) → B@railway → B@city to the crossover →
 *         X@city → A@city back to its buffers: in at the Port city's platform 2.
 *
 * A train in at a platform leaves it the other way: its driver walks to the other cab, the
 * last car is the first. Each route's x starts at its departure platform's buffer stop, so a
 * train in at a terminus (its head at `arr` on one route) stands at `dep` on the other.
 *
 *   ROUTES() -> { east, west }: { id, from, to, legs, length, dep, arr, limits, signals, crossings, places, blocks }
 *   routeAt(route, x) -> { track, s, p, dir (the way of travel, unit), grade (rise per m, that way) }
 */

export const TRAIN_LEN = 3 * 20.5; // (src/rail/trainData.js TRAIN: 3 cars at a pitch of 20.5 m)
/** How far short of a platform's end the head stops (line.js stations' stop: 2 m). */
const STOP_SHORT = 2;

let memo = null;
export function ROUTES() {
  if (memo) return memo;
  const L = railLine();
  memo = { east: build(L, 'east'), west: build(L, 'west') };
  return memo;
}

function build(L, id) {
  const chain = L.order[id]; // the tracks out of the departure city in their own direction
  const arrCity = id === 'east' ? 'city2' : 'city';
  const depCity = id === 'east' ? 'city' : 'city2';
  const X = L.crossovers.find((c) => c.place === arrCity);
  const legs = [];
  let x = 0;
  const leg = (track, s0, s1) => {
    const T = trackById(track);
    const len = Math.abs(s1 - s0);
    legs.push({ track, place: T.place, s0, s1, sign: s1 >= s0 ? 1 : -1, x0: x, len });
    x += len;
  };
  for (const tid of chain) {
    const T = trackById(tid);
    if (tid === X.from.track) {
      leg(tid, 0, X.from.at);
      break;
    }
    leg(tid, 0, T.length);
  }
  leg(X.track, 0, trackById(X.track).length);
  leg(X.to.track, X.to.at, 0); // (back towards its buffers)
  const length = x;
  const route = { id, from: depCity, to: arrCity, legs, length };
  // the platforms: the first leg's (out of it) and the last's (in at it)
  const depSt = L.stations.find((st) => st.track === legs[0].track);
  const arrSt = L.stations.find((st) => st.track === legs.at(-1).track);
  route.depStation = depSt.id;
  route.arrStation = arrSt.id;
  // in at the platform running towards the buffers: the head STOP_SHORT short of its buffer end
  route.arr = xOf(route, arrSt.track, arrSt.from + STOP_SHORT);
  // out of it: the train stands where it came in (the arrival's head at from + 2), its far end now its head
  route.dep = depSt.from + STOP_SHORT + TRAIN_LEN;
  // the speed limits along it (the least of each track's ranges over each piece)
  route.limits = limitsOf(route);
  // the signals facing the way it runs (on the legs run in their track's direction)
  route.signals = [];
  for (const sg of L.signals) {
    const x = xOf(route, sg.track, sg.at, true);
    if (x != null && x > route.dep - 1) route.signals.push({ id: sg.id, kind: sg.kind, x, track: sg.track, at: sg.at });
  }
  route.signals.sort((a, b) => a.x - b.x);
  route.crossings = [];
  for (const c of L.crossings) {
    const x = xOf(route, c.track, c.at);
    if (x != null) route.crossings.push({ id: c.id, x, half: c.half, track: c.track });
  }
  // the places it runs through: [{ place, x0, x1 }]
  route.places = [];
  for (const g of legs) {
    const last = route.places.at(-1);
    if (last?.place === g.place) last.x1 = g.x0 + g.len;
    else route.places.push({ place: g.place, x0: g.x0, x1: g.x0 + g.len });
  }
  // the blocks: from each signal to the next (the last to the buffers); each a set of pieces of track
  route.blocks = route.signals.map((sg, k) => {
    const x1 = k + 1 < route.signals.length ? route.signals[k + 1].x : length;
    return { id: `${id}:${sg.id}`, signal: sg.id, x0: sg.x, x1, pieces: pieces(route, sg.x, x1) };
  });
  return route;
}

/** x along the route of s on a track (null if the route does not run over it there; forward: only on legs run in the track's direction). */
export function xOf(route, track, s, forward = false) {
  for (const g of route.legs) {
    if (g.track !== track) continue;
    if (forward && g.sign < 0) continue;
    const lo = Math.min(g.s0, g.s1), hi = Math.max(g.s0, g.s1);
    if (s < lo - 1e-6 || s > hi + 1e-6) continue;
    return g.x0 + (s - g.s0) * g.sign;
  }
  return null;
}

/** The leg x falls on (clamped to the route). */
export function legAt(route, x) {
  const L = route.legs;
  if (x <= 0) return L[0];
  for (const g of L) if (x <= g.x0 + g.len) return g;
  return L.at(-1);
}

/** Where x along the route is: its track and s, the point, the way of travel, the grade that way. */
export function routeAt(route, x, out = {}) {
  const g = legAt(route, x);
  const s = g.s0 + g.sign * Math.max(0, Math.min(g.len, x - g.x0));
  const P = pointAt(g.track, s);
  out.track = g.track;
  out.place = g.place;
  out.s = s;
  out.p = P.p;
  out.dir = g.sign > 0 ? P.dir : [-P.dir[0], -P.dir[1], -P.dir[2]];
  out.grade = g.sign * P.grade;
  return out;
}

/** The pieces of track [{ track, lo, hi }] the route covers from x0 to x1. */
export function pieces(route, x0, x1, out = []) {
  out.length = 0;
  for (const g of route.legs) {
    const a = Math.max(x0, g.x0), b = Math.min(x1, g.x0 + g.len);
    if (b <= a) continue;
    const sa = g.s0 + g.sign * (a - g.x0), sb = g.s0 + g.sign * (b - g.x0);
    out.push({ track: g.track, lo: Math.min(sa, sb), hi: Math.max(sa, sb) });
  }
  return out;
}

/** Do two sets of pieces share any track (more than a few centimetres of it)? */
export function overlaps(A, B) {
  for (const a of A) for (const b of B) if (a.track === b.track && Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 0.05) return true;
  return false;
}

function limitsOf(route) {
  // cut the route at every range's ends, the least max over each cut
  const cuts = new Set([0, route.length]);
  const ranges = [];
  for (const g of route.legs) {
    const T = trackById(g.track);
    for (const r of T.speed ?? []) {
      const a = Math.max(Math.min(g.s0, g.s1), r.from), b = Math.min(Math.max(g.s0, g.s1), r.to);
      if (b <= a) continue;
      const xa = g.x0 + (a - g.s0) * g.sign, xb = g.x0 + (b - g.s0) * g.sign;
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
      ranges.push({ lo, hi, max: r.max });
      cuts.add(lo);
      cuts.add(hi);
    }
  }
  const xs = [...cuts].sort((a, b) => a - b);
  const out = [];
  for (let k = 0; k + 1 < xs.length; k++) {
    const a = xs[k], b = xs[k + 1];
    if (b - a < 1e-6) continue;
    const m = (a + b) / 2;
    let max = Infinity;
    for (const r of ranges) if (m >= r.lo && m <= r.hi) max = Math.min(max, r.max);
    if (!Number.isFinite(max)) max = 8.3;
    const last = out.at(-1);
    if (last && Math.abs(last.max - max) < 1e-6) last.x1 = b;
    else out.push({ x0: a, x1: b, max });
  }
  return out;
}

/** The limit at x. */
export function limitAt(route, x) {
  for (const r of route.limits) if (x < r.x1) return r.max;
  return route.limits.at(-1).max;
}

/** The other route (out the way this one came in). */
export const otherRoute = (id) => (id === 'east' ? 'west' : 'east');

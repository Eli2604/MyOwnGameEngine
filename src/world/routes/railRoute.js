import { railLine, pointAt, trackById } from './railLine.js';

/**
 * The trains' routes over the line (src/world/routes/railLine.js; no three.js): the way a train goes from
 * one terminus to the other, as one distance x along it (metres, from the departure platform's
 * buffer stop), over the tracks it runs on.
 *
 * Both stations are termini with a scissors crossover in the throat (line.js): X, the arrivals'
 * diagonal from the track in from the line onto the other one; Y, the departures' from the
 * other platform road (run against its track's direction) onto the track out. A train comes in at
 * either platform (straight on along its own track, or over X) and leaves from the one it came in
 * at, the other way (its driver walks to the other cab: the last car is the first): from the
 * platform of the track out straight along it, from the other back along its platform road and
 * over Y. The timetable gives each unit its platform (timetable.js PLATFORM: unit 1 platform 2 at
 * both ends, unit 2 platform 1), so a station's departures alternate between its two. Routes:
 *
 *   east2: A@city (out of the Port city's platform 2) → A@railway → A@city2 straight on to
 *          Eastgate's platform 2;
 *   east1: B@city back from its buffers (out of platform 1) → Y@city → A@city → A@railway →
 *          A@city2 to the crossover → X@city2 → B@city2 back to its buffers (Eastgate's platform 1);
 *   west2, west1: the same the other way (out of Eastgate's platform 2 over Y@city2, in at the
 *          Port city's platform 2 over X@city).
 *
 * Each route's x starts at its departure platform's buffer stop, so a train in at a terminus
 * (its head at `arr` on one route) stands at `dep` on the next one out of that platform.
 *
 *   ROUTES() -> { east2, east1, west2, west1 }: { id, dir, platform, from, to, legs, length, dep, arr, limits, signals, crossings, places, blocks }
 *   routeAt(route, x) -> { track, s, p, dir (the way of travel, unit), grade (rise per m, that way) }
 */

export const TRAIN_LEN = 3 * 20.5; // (src/vehicles/train/trainData.js TRAIN: 3 cars at a pitch of 20.5 m)
/** How far short of a platform's end the head stops (line.js stations' stop: 2 m). */
const STOP_SHORT = 2;

let memo = null;
export function ROUTES() {
  if (memo) return memo;
  const L = railLine();
  memo = {};
  for (const dir of ['east', 'west']) for (const p of [2, 1]) memo[dir + p] = build(L, dir, p);
  return memo;
}
/** A route's way: 'east' or 'west'. */
export const dirOf = (id) => (id.startsWith('east') ? 'east' : 'west');

/** Where a head running towards a platform's buffers stops (s on its track), and how far that is from them. */
function stopOf(st) {
  const T = trackById(st.track);
  return T.buffer === 'start' ? { s: st.from + STOP_SHORT, toBuffer: st.from + STOP_SHORT } : { s: st.to - STOP_SHORT, toBuffer: T.length - (st.to - STOP_SHORT) };
}

function build(L, dir, plat) {
  const chain = L.order[dir]; // the tracks out of the departure city in their own direction
  const arrCity = dir === 'east' ? 'city2' : 'city';
  const depCity = dir === 'east' ? 'city' : 'city2';
  const depSt = L.stations.find((st) => st.city === depCity && st.platform === plat);
  const arrSt = L.stations.find((st) => st.city === arrCity && st.platform === plat);
  const X = L.crossovers.find((q) => q.place === arrCity && !q.departures);
  const Y = L.crossovers.find((q) => q.place === depCity && q.departures);
  const legs = [];
  let x = 0;
  const leg = (track, s0, s1) => {
    const T = trackById(track);
    const len = Math.abs(s1 - s0);
    legs.push({ track, place: T.place, s0, s1, sign: s1 >= s0 ? 1 : -1, x0: x, len });
    x += len;
  };
  // out: straight along the track out, or back along the other platform road and over Y onto it
  if (depSt.track === chain[0]) leg(chain[0], 0, trackById(chain[0]).length);
  else {
    leg(depSt.track, trackById(depSt.track).length, Y.from.at);
    leg(Y.track, 0, trackById(Y.track).length);
    leg(chain[0], Y.to.at, trackById(chain[0]).length);
  }
  for (const tid of chain.slice(1, -1)) leg(tid, 0, trackById(tid).length);
  // in: straight on to the in-track's buffers, or over X and back along the other track to its buffers
  const last = chain.at(-1);
  if (arrSt.track === last) leg(last, 0, trackById(last).length);
  else {
    leg(last, 0, X.from.at);
    leg(X.track, 0, trackById(X.track).length);
    leg(X.to.track, X.to.at, 0);
  }
  const length = x;
  const id = dir + plat;
  const route = { id, dir, platform: plat, from: depCity, to: arrCity, legs, length };
  route.depStation = depSt.id;
  route.arrStation = arrSt.id;
  // in at the platform running towards the buffers: the head STOP_SHORT short of its buffer end
  route.arr = xOf(route, arrSt.track, stopOf(arrSt).s);
  // out of it: the train stands where it came in, its far end now its head
  route.dep = stopOf(depSt).toBuffer + TRAIN_LEN;
  // the speed limits along it (the least of each track's ranges over each piece)
  route.limits = limitsOf(route);
  // the signals facing the way it runs (on the legs run the way they face: dir −1 against the track's direction)
  route.signals = [];
  for (const sg of L.signals) {
    const x = xOf(route, sg.track, sg.at, sg.dir ?? 1);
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

/** x along the route of s on a track (null if the route does not run over it there; sign: only on legs run that way along the track). */
export function xOf(route, track, s, sign = 0) {
  for (const g of route.legs) {
    if (g.track !== track) continue;
    if (sign && g.sign !== sign) continue;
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

/** Do two sets of pieces share any track (more than a few centimetres of it)? A throat's two crossovers cross each other: as one. */
export function overlaps(A, B) {
  for (const a of A)
    for (const b of B) {
      if (a.track === b.track ? Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 0.05 : scissors(a.track, b.track)) return true;
    }
  return false;
}
const scissors = (a, b) => (a[0] === 'X' || a[0] === 'Y') && (b[0] === 'X' || b[0] === 'Y') && a.slice(1) === b.slice(1);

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

/** The route out of the platform this one comes in at. */
export const otherRoute = (id) => (dirOf(id) === 'east' ? 'west' : 'east') + id.slice(-1);

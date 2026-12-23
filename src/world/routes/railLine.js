import { SEA_Y, LAND, CITY, CITY2, RAILWAY } from '../../models/portCoast.js';
import { TRACK, STATION, stationPlan, RAILWAY_LEN, bedRise, CROSSING, BRIDGE, RAIL } from '../gen/railPlan.js';

/**
 * The railway of the Port city world as tracks (the contract the trains run by; no three.js):
 *
 *   railLine(world?) -> {
 *     tracks:    [{ id, place, dir, points: [[x, y, z], …], length, speed: [{ from, to, max }], next, prev, buffer? }],
 *     stations:  [{ id, name, place, track, platform, at, platformSide, platformLength, stop, from, to, city }],
 *     signals:   [{ id, track, at, kind }],
 *     crossings: [{ id, track, at, road, place, half }],
 *     crossovers:[{ id, place, track, from: { track, at }, to: { track, at } }],
 *     order:     { east: [track ids], west: [track ids] },
 *     cars, floor,
 *   }
 *   pointAt(track, s) -> { p: [x, y, z], dir: [dx, dy, dz] (unit), grade (rise per metre) }
 *
 * World coordinates (metres; x east, y up, z south), the points along each track's centreline
 * at the rails' top, every 5 m (and where the profile turns). `world` is not needed (the line is
 * the world's, whichever place is running); it is taken so a caller can pass what it has.
 *
 * The line is double track, left-hand running: track A (the northern) eastbound from the Port
 * city's station to Eastgate's, track B (the southern) westbound. Each is cut into one track per
 * place it runs through, in its direction of travel; `next` and `prev` chain them (s runs on from
 * one into the next: a train leaving one place's track enters the next one's at s = 0):
 *
 *   east: A@city (from the buffers) → A@railway → A@city2 (to the buffers)
 *   west: B@city2 (from the buffers) → B@railway → B@city (to the buffers)
 *
 * Both stations are termini, with a scissors crossover in the throat: two crossovers over the
 * same stretch, crossing each other in its middle, each a track of its own from one track to the
 * other (`from`/`to` where it leaves and joins them, in its own direction):
 *
 *   X@city, X@city2   the arrivals' diagonal: from the track in from the line onto the other one
 *                     (in the city from B to A, westbound; in Eastgate from A to B, eastbound): a
 *                     train coming in takes it to the platform of the other track, or runs on
 *                     straight to its own track's platform;
 *   Y@city, Y@city2   the departures' diagonal: from the platform road of the track in from the
 *                     line, run against that track's direction, onto the track out (in the city
 *                     from B to A, eastbound; in Eastgate from A to B, westbound).
 *
 * So a train can come in at either platform and goes out again from the one it came in at, the
 * other way (its driver walks to the other cab): from the platform of the track out straight
 * along it; from the other one back along its own track (against its direction: the platform
 * road, its starter facing that way) and over Y onto the track out (src/world/routes/railRoute.js).
 *
 * stations: one per platform (its track, the platform's middle `at` along it, its length; the
 * side the doors open on, relative to the track's direction: 'left'; `stop`: where the head of a
 * train running in the track's direction stops, its whole length then along the platform). The
 * platforms' top is the train's floor (level boarding: src/vehicles/train/trainData.js).
 * signals: at the platforms' line ends (starters, facing the trains leaving: `dir` −1 where that
 * is against the track's direction), before each station's throat (home), half way along
 * the line (block); `at` along the track, on its left. crossings: where a road crosses (the lane
 * in the railway place), `half` the road's half-width along the track.
 */

/** The cars of a train (src/vehicles/train/trainData.js TRAIN) and the floor over the rails, for the platforms. */
export const LINE_CARS = RAIL.line.cars;
/** The line's speeds (m/s), its stops' and signals' offsets (m): the railway's file's. */
const LN = RAIL.line;
const LAND_Y = SEA_Y + LAND; // (the polder's top, the cities' ground; the cities' level is a metre over it)
const R2 = (v) => Math.round(v * 1000) / 1000;

const zOf = (P, local) => P.origin[2] + local;
/** The two tracks' z (world): the cities' strips and the railway are lined up. */
export const TRACK_Z = { A: zOf(CITY, STATION.zA), B: zOf(CITY, STATION.zB) };

/** The station plans (each city's frame) and the cities. */
export const STATIONS = {
  city: { place: 'city', P: CITY, plan: stationPlan(CITY.size[0], LN.stations.city.from), name: LN.stations.city.name, id: LN.stations.city.id },
  city2: { place: 'city2', P: CITY2, plan: stationPlan(CITY2.size[0], LN.stations.city2.from), name: LN.stations.city2.name, id: LN.stations.city2.id },
};

/** The rails' top (world y) along the railway place at u (m from its west end); in the cities, on the ground. */
export function railTopAt(u) {
  return LAND_Y + bedRise(u) + TRACK.railTop;
}

/** A polyline along x (world) from x0 to x1 at z, its y from yOf(x), every 5 m. */
function along(x0, x1, z, yOf) {
  const n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 5));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    out.push([R2(x), R2(yOf(x)), z]);
  }
  return out;
}

function lengthOf(points) {
  let L = 0;
  for (let k = 1; k < points.length; k++) L += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1], points[k][2] - points[k - 1][2]);
  return L;
}

/** An S between the tracks (a crossover) from (xa, za) to (xb, zb) at the cities' rails' height. */
function sCurve(xa, za, xb, zb, y) {
  const out = [];
  const n = 12;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    out.push([R2(xa + (xb - xa) * t), y, R2(za + (zb - za) * (0.5 - 0.5 * Math.cos(Math.PI * t)))]);
  }
  return out;
}

let memo = null;
export function railLine(world) {
  void world;
  if (memo) return memo;
  const cityY = LAND_Y + TRACK.railTop; // (the cities' tracks lie on their ground)
  const C1 = STATIONS.city, C2 = STATIONS.city2;
  const x1 = (local) => CITY.origin[0] + local; // city frame → world x
  const x2 = (local) => CITY2.origin[0] + local;
  const rx = (u) => RAILWAY.origin[0] + u;
  const flat = () => cityY;
  const onRail = (x) => railTopAt(x - RAILWAY.origin[0]);
  const T = (o) => ({ ...o, points: o.points, length: R2(lengthOf(o.points)) });
  const tracks = [
    T({ id: 'A@city', line: 'A', place: 'city', dir: 'east', points: along(x1(C1.plan.buffer), x1(CITY.size[0]), TRACK_Z.A, flat), prev: null, next: 'A@railway', buffer: 'start' }),
    T({ id: 'A@railway', line: 'A', place: 'railway', dir: 'east', points: along(rx(0), rx(RAILWAY_LEN), TRACK_Z.A, onRail), prev: 'A@city', next: 'A@city2' }),
    T({ id: 'A@city2', line: 'A', place: 'city2', dir: 'east', points: along(x2(0), x2(C2.plan.buffer), TRACK_Z.A, flat), prev: 'A@railway', next: null, buffer: 'end' }),
    T({ id: 'B@city2', line: 'B', place: 'city2', dir: 'west', points: along(x2(C2.plan.buffer), x2(0), TRACK_Z.B, flat), prev: null, next: 'B@railway', buffer: 'start' }),
    T({ id: 'B@railway', line: 'B', place: 'railway', dir: 'west', points: along(rx(RAILWAY_LEN), rx(0), TRACK_Z.B, onRail), prev: 'B@city2', next: 'B@city' }),
    T({ id: 'B@city', line: 'B', place: 'city', dir: 'west', points: along(x1(CITY.size[0]), x1(C1.plan.buffer), TRACK_Z.B, flat), prev: 'B@railway', next: null, buffer: 'end' }),
  ];
  const byId = Object.fromEntries(tracks.map((t) => [t.id, t]));
  // s along a track of a world x (the tracks run straight along x)
  const sAt = (id, x) => R2(Math.abs(x - byId[id].points[0][0]));
  // the crossovers: in the city from B (in from the line) to A; in Eastgate from A to B
  const xo1 = C1.plan.xover, xo2 = C2.plan.xover;
  const X1 = T({ id: 'X@city', line: 'X', place: 'city', dir: 'west', points: sCurve(x1(xo1[1]), TRACK_Z.B, x1(xo1[0]), TRACK_Z.A, cityY), prev: 'B@city', next: 'A@city', crossover: true });
  const X2 = T({ id: 'X@city2', line: 'X', place: 'city2', dir: 'east', points: sCurve(x2(xo2[0]), TRACK_Z.A, x2(xo2[1]), TRACK_Z.B, cityY), prev: 'A@city2', next: 'B@city2', crossover: true });
  // the departures' diagonals (the scissors' other half): in the city from B (run eastward, out of
  // platform 1) to A; in Eastgate from A (run westward, out of platform 2) to B
  const Y1 = T({ id: 'Y@city', line: 'Y', place: 'city', dir: 'east', points: sCurve(x1(xo1[0]), TRACK_Z.B, x1(xo1[1]), TRACK_Z.A, cityY), prev: 'B@city', next: 'A@city', crossover: true });
  const Y2 = T({ id: 'Y@city2', line: 'Y', place: 'city2', dir: 'west', points: sCurve(x2(xo2[1]), TRACK_Z.A, x2(xo2[0]), TRACK_Z.B, cityY), prev: 'A@city2', next: 'B@city2', crossover: true });
  tracks.push(X1, X2, Y1, Y2);
  for (const X of [X1, X2, Y1, Y2]) byId[X.id] = X;
  const crossovers = [
    { id: 'X@city', place: 'city', track: 'X@city', from: { track: 'B@city', at: sAt('B@city', x1(xo1[1])) }, to: { track: 'A@city', at: sAt('A@city', x1(xo1[0])) } },
    { id: 'X@city2', place: 'city2', track: 'X@city2', from: { track: 'A@city2', at: sAt('A@city2', x2(xo2[0])) }, to: { track: 'B@city2', at: sAt('B@city2', x2(xo2[1])) } },
    { id: 'Y@city', place: 'city', track: 'Y@city', from: { track: 'B@city', at: sAt('B@city', x1(xo1[0])) }, to: { track: 'A@city', at: sAt('A@city', x1(xo1[1])) }, departures: true },
    { id: 'Y@city2', place: 'city2', track: 'Y@city2', from: { track: 'A@city2', at: sAt('A@city2', x2(xo2[1])) }, to: { track: 'B@city2', at: sAt('B@city2', x2(xo2[0])) }, departures: true },
  ];
  // speeds (m/s): 40 km/h in the cities, 30 over the crossovers and along the platforms; 100 on the line, 60 near its ends
  const city = (id) => {
    const t = byId[id];
    const C = t.place === 'city' ? C1 : C2;
    const xw = t.place === 'city' ? x1 : x2;
    const a = sAt(id, xw(C.plan.plat[0])), b = sAt(id, xw(C.plan.plat[1]));
    const [p0, p1] = [Math.min(a, b), Math.max(a, b)];
    const xa = sAt(id, xw(C.plan.xover[0])), xb = sAt(id, xw(C.plan.xover[1]));
    const [q0, q1] = [Math.min(xa, xb), Math.max(xa, xb)];
    return [{ from: 0, to: t.length, max: LN.speed.city }, { from: p0 - LN.speed.platformMargin, to: p1 + LN.speed.platformMargin, max: LN.speed.platform }, { from: q0, to: q1, max: LN.speed.crossover }].map((r) => ({ from: R2(Math.max(0, r.from)), to: R2(Math.min(t.length, r.to)), max: r.max }));
  };
  for (const id of ['A@city', 'A@city2', 'B@city2', 'B@city']) byId[id].speed = city(id);
  for (const id of ['A@railway', 'B@railway']) {
    const L = byId[id].length;
    const E = LN.speed.endLength;
    byId[id].speed = [{ from: 0, to: L, max: LN.speed.line }, { from: 0, to: E, max: LN.speed.ends }, { from: L - E, to: L, max: LN.speed.ends }];
  }
  for (const X of [X1, X2, Y1, Y2]) X.speed = [{ from: 0, to: X.length, max: LN.speed.crossover }];

  // the stations: one per platform (platform 1 the south, by the building: track B; 2 the north: track A)
  const train = LINE_CARS * RAIL.train.pitch;
  const stations = [];
  for (const [key, C] of Object.entries(STATIONS)) {
    const xw = key === 'city' ? x1 : x2;
    for (const [line, platform] of [['B', 1], ['A', 2]]) {
      const id = `${line}@${key}`;
      const a = sAt(id, xw(C.plan.plat[0])), b = sAt(id, xw(C.plan.plat[1]));
      const [p0, p1] = [Math.min(a, b), Math.max(a, b)];
      stations.push({
        id: `${C.id}-${platform}`,
        name: C.name,
        city: key,
        place: C.place,
        track: id,
        platform,
        at: R2((p0 + p1) / 2),
        from: p0,
        to: p1,
        platformSide: 'left',
        platformLength: STATION.platformLength,
        // (the head 2 m short of the platform's far end: the train's tail well inside its near end)
        stop: R2(p1 - LN.stopShort),
        trainLength: train,
      });
    }
  }
  // signals (on the left of their track): the starters at the platforms' far ends, the homes
  // before the throats, the block signals half way along the line
  const signals = [];
  // (the starters at the platforms' line ends: past it where the buffers are at the track's start; before it, facing the other way, where they are at its end)
  for (const st of stations) {
    const out = byId[st.track].buffer === 'start';
    signals.push({ id: `S-${st.id}`, track: st.track, at: R2(out ? st.to + LN.starter : st.from - LN.starter), kind: 'starter', ...(out ? {} : { dir: -1 }) });
  }
  for (const [id, x] of [['B@city', x1(xo1[1] + LN.home)], ['A@city2', x2(xo2[0] - LN.home)]]) signals.push({ id: `H-${id}`, track: id, at: sAt(id, x), kind: 'home' });
  signals.push({ id: 'B-A', track: 'A@railway', at: LN.block, kind: 'block' });
  signals.push({ id: 'B-B', track: 'B@railway', at: LN.block, kind: 'block' });
  // the signals approaching the level crossing (protecting it)
  signals.push({ id: 'C-A', track: 'A@railway', at: R2(CROSSING.u - LN.crossingSignal), kind: 'crossing' });
  signals.push({ id: 'C-B', track: 'B@railway', at: R2(RAILWAY_LEN - CROSSING.u - LN.crossingSignal), kind: 'crossing' });
  const crossings = [
    { id: 'lane-A', place: 'railway', track: 'A@railway', at: CROSSING.u, road: 'lane', half: CROSSING.width / 2 },
    { id: 'lane-B', place: 'railway', track: 'B@railway', at: R2(RAILWAY_LEN - CROSSING.u), road: 'lane', half: CROSSING.width / 2 },
  ];
  memo = {
    tracks,
    stations,
    signals,
    crossings,
    crossovers,
    order: { east: ['A@city', 'A@railway', 'A@city2'], west: ['B@city2', 'B@railway', 'B@city'] },
    bridge: { place: 'railway', u0: BRIDGE.u0, u1: BRIDGE.u1, x0: rx(BRIDGE.u0), x1: rx(BRIDGE.u1) },
    cars: LINE_CARS,
    floor: LAND_Y + 1, // (the platforms' top, the train's floor at the stations: the cities' level)
  };
  return memo;
}

/** A track by its id (from railLine()). */
export function trackById(id) {
  return railLine().tracks.find((t) => t.id === id) ?? null;
}

/** Where s (m) along a track is: its point, its direction (unit), its grade. s is clamped to the track. */
export function pointAt(track, s) {
  const t = typeof track === 'string' ? trackById(track) : track;
  const P = t.points;
  if (!t._cum) {
    const c = [0];
    for (let k = 1; k < P.length; k++) c.push(c[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]));
    Object.defineProperty(t, '_cum', { value: c, enumerable: false });
  }
  const c = t._cum;
  s = Math.max(0, Math.min(c[c.length - 1], s));
  let k = 1;
  // (binary search for the segment)
  let lo = 1, hi = c.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (c[m] < s) lo = m + 1;
    else hi = m;
  }
  k = lo;
  const a = P[k - 1], b = P[k];
  const L = c[k] - c[k - 1] || 1;
  const f = (s - c[k - 1]) / L;
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
  const hz = Math.hypot(d[0], d[2]) || 1;
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], dir: d, grade: d[1] / hz };
}

/** A world point in a place's frame (the line's points are the world's). */
export function toPlace(P, p) {
  return [p[0] - P.origin[0], p[1] - P.origin[1], p[2] - P.origin[2]];
}

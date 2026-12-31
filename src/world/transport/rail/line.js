import { railLineFile } from '../../../files/railLines.js';
import { stationPlan, RAIL } from './plan.js';
import { RAIL_PLACES } from '../../../files/coastFile.js';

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
 * The line is its scene's data (FEAT-205 (c), WP-LANDDATA): the Port city's portCity.scene.json `railways.portLine`
 * places its tracks, stations, signals, crossings and crossovers, read at start from the copy `scenes.mjs export`
 * writes beside it (files/railLines.js); nothing of it is built here (the builder that made it from the railway's
 * file and the coast's frames is at git 85bfb7119:src/world/transport/rail/line.js).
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
 * road, its starter facing that way) and over Y onto the track out (src/world/transport/rail/route.js).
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

/** The line as its scene places it (files/railLines.js) and its places' frames. */
const FILE = railLineFile('portLine');
/** The cars of a train (src/vehicles/train/trainData.js TRAIN) and the floor over the rails, for the platforms. */
export const LINE_CARS = RAIL.line.cars;
const LN = RAIL.line;
/** The two tracks' z (world): the cities' strips and the railway are lined up. */
export const TRACK_Z = { ...FILE.line.trackZ };
const CITY = FILE.places.city;
const CITY2 = FILE.places.city2;

/** The station plans (each city's frame) and the cities. */
export const STATIONS = {
  city: { place: 'city', P: CITY, plan: stationPlan(CITY.size[0], LN.stations.city.from), name: LN.stations.city.name, id: LN.stations.city.id },
  city2: { place: 'city2', P: CITY2, plan: stationPlan(CITY2.size[0], LN.stations.city2.from), name: LN.stations.city2.name, id: LN.stations.city2.id },
};

let memo = null;
let live = null;
/**
 * The line a scene being built or edited places (its `railways.portLine`, which the copy beside it is of until it is
 * exported again: a track followed in the editor, src/world/gen/city/cityFollow.js; WP-PORTROUTES); null or the same as
 * the copy: the copy. The next railLine() reads it (its tracks' measures found again).
 */
export function setRailLine(line) {
  const next = line && JSON.stringify(line) !== JSON.stringify(FILE.line) ? line : null;
  if (next === live || (next && live && JSON.stringify(next) === JSON.stringify(live))) return;
  live = next ? JSON.parse(JSON.stringify(next)) : null;
  memo = null;
}
/** The line (the scene's: its tracks, stations, signals, crossings, crossovers, order, bridge, cars, floor). */
export function railLine(world) {
  void world;
  if (memo) return memo;
  if (live) {
    const { trackZ: _z, ...line } = JSON.parse(JSON.stringify(live));
    return (memo = line);
  }
  const { trackZ, ...line } = JSON.parse(JSON.stringify(FILE.line));
  void trackZ;
  memo = line;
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

/**
 * A place's tracks in its frame (crossovers too): [{ id, points, … }], the line's points less the place's origin (its
 * frame the coast file's, src/files/coastFile.js RAIL_PLACES); render/rail.js draws them. (models/portCoast.js until
 * round 460: FEAT-488, WP-AUDITPORT3.)
 */
export function placeTracks(place) {
  const P = RAIL_PLACES[place];
  return railLine().tracks.filter((t) => t.place === place).map((t) => ({ ...t, points: t.points.map((q) => [q[0] - P.origin[0], q[1] - P.origin[1], q[2] - P.origin[2]]) }));
}

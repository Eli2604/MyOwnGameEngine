/**
 * The 40 m ferry afloat (FEAT-250, WP-FERRY; no three.js, no DOM): a ferry line (mode `sea`, its vehicle a `ferry`) is
 * run by the service (service.js: its timetable, its passengers, the boards, the time pane's departures), and in the
 * place that runs each of its ferries on that place's water is a float (sim/buoyancy.js: Archimedes on the waves;
 * sim/boats.js: its engines' thrust at the stern, turned to steer, the water's drag, the wind on its topsides):
 *  - its hull, its draught and its handling from public/examples/rigs/transit.rig.json (rig ferry): a ship's hull
 *    (sim/buoyancy.js shipHull) of the ferry's length and beam, `afloat.depth` deep, its run aft `afloat.run`; its
 *    weight that of the water it displaces at its `draught` (Archimedes: it floats there), its centre of mass
 *    `afloat.kg` over the keel; its engines `afloat.motorPower` kW; its master's helm, throttle and look-ahead;
 *  - its berth at each station alongside the station's quay: the quay's face looked for either side of the station's
 *    place on its route (what is solid at the waterline, `afloat.quay` m at most), the berth its half beam and a
 *    fender (`afloat.fender`) off it, along the route;
 *  - under way its master steers for the point of its way `afloat.lookahead` m ahead (off the berth to its lane, along
 *    the lane, in to the next berth over `afloat.approach` m), at its cruise (its best, `afloat.speed`, when it would be
 *    late), slowing for the berth as it could stop (`afloat.brake`) to come alongside at `afloat.slow`; within
 *    `afloat.dock` m of the berth its lines are made fast and bring it in (`afloat.warp`): it has arrived (the
 *    service's arrival, its passengers off and on), and it lies there till its time;
 *  - the service's vehicle follows it: its way along the leg (v.s) the ferry's (v.afloat: service.js stepVehicle), its
 *    place and heading the ferry's (what the boards, the time pane's follow and render/transit.js read);
 *  - out of the place's water (`afloat.edge` m inside its edge), or the clock run faster than the simulation (the time
 *    pane's 10× and on: over `afloat.rate`), the service's arithmetic as before; back in, afloat where that has it.
 * Its master is in the wheelhouse (at the helm: not drawn). It is drawn by render/transit.js (the library's ferry,
 * ships/ships/ferry) in the float's pose (render/floats.js leaves a float with `drawnBy` to it). WP-FERRY2:
 *  - its people (ferryPeople.js): its deckhands and a share of its riders out on its open decks, sitting on its
 *    benches, at its rails, strolling and up and down its stairs on its deck nav (ferryPlan.js), riding with it;
 *    people of the world near the eye;
 *  - its voxels near the eye (ferryVoxels.js): its hull, decks, saloons and benches, its float's own (they burn, are
 *    shot through, the sea comes in where its hull is holed);
 *  - its look-out (ferryAvoid.js): another ferry under way on a collision course, the give way of the collision
 *    regulations (the turn added to its mark's bearing, its speed cut); its master's helm law helmFor.
 * Its decks are a walk body (sim/walkBodies.js, WP-FALKLANDS2): its decks as drawn (ferryPlan.js planBoxes: floors, the
 * saloons, the rails the rig's `deck.*` high, the stairs, the benches), in the float's pose each step (heave, roll and
 * pitch: its R), `moving` so you ride on it (player/trainRide.js) and walk about on it; taken off with the float. A
 * vehicle the ferry start put on its last leg (`arriving`: ferryArrival.js, service.js arriveAt) comes straight in to
 * its berth, not off a berth it never lay at.
 *
 *   ferryAfloat()                the rig's numbers: { length, width, height, draught, cruise, …, afloat: {…}, fleet: {…} }
 *   ferrySpec()                  the float spec (sim/buoyancy.js bodyFromSpec): { hull, loads, windage, keelY }
 *   isFerryLine(line)            a line its ferries sail afloat (mode sea, a ferry; a boat line asking more places than the
 *                                voyages' launch has, transit.rig.json `launch.places`: WP-SEASTOP)
 *   ferryFleet(line)             the line's fleet when it gives none: two on a there-and-back line, one on a loop (fleet.*)
 *   quayBerth(world, st, F)      a station's berth alongside its quay: { p: [x, z], heading, quay (m off the station) | null }
 *   sAlongLine(line, x, z)       the way along a polyline (routes.js polyline's) of the point of it nearest (x, z)
 *   stepFerries(sim, T, by, dt)  each step after the service's (service.js stepTransit): the ferries afloat
 *   dropFerry(T, id), ferryDeck(T, id)   a ferry's float taken off the water; its deck (walk body) or null
 *   deckBoxes(F)                 its decks' walk boxes in its hull's frame (x forward, y up from the keel, z to port): { boxes, start }
 *   ferryFloat(F, v, x, z, yaw, level)   a ferry's float (sim/buoyancy.js initFloat puts it on the water)
 */
import { tuned } from '../../../rig/rigTuning.js';
import { bodyFromSpec, hydro, initFloat, G as GRAV } from '../../../sim/buoyancy.js';
import { boardSeat, row, castOff, startMotor, stopMotor, underPower } from '../../../sim/boats.js';
import { MATERIALS } from '../../../sim/materials.js';
import { polyline, pointAt } from './routes.js';
import { ABOARD, planBoxes } from './ferryPlan.js';
import { makeAboard, stepAboard, dropAboard } from './ferryPeople.js';
import { ferryVoxelsWanted, putFerryVoxels, dropFerryVoxels } from './ferryVoxels.js';
import { keepClear, helmFor } from './ferryAvoid.js';

const BASE = { length: 40, width: 10, height: 12.6, draught: 1.8, cruise: 5 };
const AFLOAT = { depth: 4.2, run: 0.5, kg: 3, motorPower: 1500, speed: 6, brake: 0.06, slow: 0.7, lookahead: 40, lead: 25, intercept: 8, turnSpeed: 0.3, turnPull: 0.35, round: 100, approach: 90, dock: 12, fender: 2, clear: 8, held: 20, quay: 40, warp: 0.1, helm: 1.6, damp: 3, keel: 0.025, throttle: 0.8, edge: 30, rate: 1.5 };
const FLEET = { thereAndBack: 2, loop: 1 };
const LAUNCH = { places: 12 };
const DECK = { thick: 0.4, rail: 1.1, railT: 0.12, startX: -18, startZ: 0 };

let RIG = null;
/** The ferry's numbers (its rig file's, kept live: the Rig workbench's edit, rigTuning.js retune, reaches them). */
export function ferryAfloat() {
  if (!RIG) {
    try {
      RIG = { base: tuned('transit#ferry', BASE), afloat: tuned('transit#ferry', AFLOAT, { group: 'afloat' }), fleet: tuned('transit#ferry', FLEET, { group: 'fleet' }), launch: tuned('transit#ferry', { places: LAUNCH.places }, { group: 'launch' }), deck: tuned('transit#ferry', DECK, { group: 'deck' }) };
    } catch (e) {
      console.warn('ferry rig', e?.message ?? e);
      RIG = { base: { ...BASE }, afloat: { ...AFLOAT }, fleet: { ...FLEET }, launch: { ...LAUNCH }, deck: { ...DECK } };
    }
  }
  return { ...RIG.base, afloat: RIG.afloat, fleet: RIG.fleet, deck: RIG.deck ?? DECK, launchPlaces: Math.max(1, Math.round(+RIG.launch.places || LAUNCH.places)) };
}

/**
 * Its decks' walk boxes in its hull's frame (x forward from amidships, y up from the keel, z across): its decks as drawn
 * (src/files/rules/ferryAboard.json plan, ferryPlan.js planBoxes: the main deck, the saloons on it, the upper deck on
 * the main saloon's roof, the wheelhouse, the rails round the open decks the rig's deck.rail high, the stairs between
 * the decks, the benches); and where you stand coming in aboard, on the open deck aft. → { boxes, start: [x, y, z] }.
 */
export function deckBoxes(F = ferryAfloat()) {
  const D = F.deck ?? DECK;
  const top = ABOARD.plan.decks.main.y;
  return { boxes: planBoxes(D), start: [D.startX ?? ABOARD.plan.start[0], top, D.startZ ?? ABOARD.plan.start[1]] };
}

/** A ferry's deck where it is: the float's frame (its keel amidships) and its whole rotation (sim/walkBodies.js R). */
function moveDeck(B) {
  const P = B.f.body.pose;
  const d = B.deck;
  if (!P || !d) return;
  d.origin[0] = P.p[0];
  d.origin[1] = P.p[1];
  d.origin[2] = P.p[2];
  const R = (d.R ??= new Array(9));
  for (let k = 0; k < 9; k++) R[k] = P.R[k];
  d.yaw = P.yaw;
}

const SPECS = new Map();
/**
 * The float spec of the ferry: its hull (a ship's, the rig's size), its weight at its centre of mass that of the sea
 * it displaces upright at its draught (so it floats at it), its topsides to the wind. Kept per numbers.
 */
export function ferrySpec(F = ferryAfloat()) {
  const A = F.afloat;
  const key = JSON.stringify([F.length, F.width, F.height, F.draught, A.depth, A.run, A.kg]);
  const had = SPECS.get(key);
  if (had) return had;
  const hull = { kind: 'ship', length: F.length, beam: F.width, depth: A.depth, run: A.run };
  const kg = Math.min(A.kg, A.depth);
  // (Archimedes: upright, its keel the draught under still water at 0, the weight it carries there)
  const b = bodyFromSpec({ hull, loads: [{ m: 1, p: [0, kg, 0], label: 'ship' }] });
  const F0 = hydro(b, { Y: b.G[1] - F.draught, roll: 0, pitch: 0 }, () => 0).F;
  const m = F0 / GRAV;
  const spec = {
    hull,
    loads: [{ m, p: [0, kg, 0], label: 'ship' }],
    windage: { area: F.length * Math.max(1, F.height - F.draught) * 0.5, height: F.draught + (F.height - F.draught) * 0.4 },
    keelY: -F.draught,
    mass: m,
  };
  SPECS.set(key, spec);
  return spec;
}

/**
 * A line its ferries sail afloat: a sea line whose vehicle is a ferry (a boat's line: the voyages' launch, ferryVoyages.js),
 * or a boat line asking more places than the launch has (WP-SEASTOP: a 7 m launch cannot carry it; the 40 m ferry does).
 */
export const isFerryLine = (line) => {
  if (line?.mode !== 'sea') return false;
  const kind = line.vehicle?.kind ?? 'ferry';
  return kind === 'ferry' || (kind === 'boat' && +line.vehicle?.capacity > ferryAfloat().launchPlaces);
};

/** The ferries on a line that gives no fleet: the rig's (two on a there-and-back line, one on a loop); others: no limit. */
export function ferryFleet(line) {
  if (!isFerryLine(line)) return undefined;
  const N = ferryAfloat().fleet;
  if (line.pattern === 'loop') return Math.max(1, Math.round(N.loop));
  if ((line.pattern ?? 'there-and-back') === 'there-and-back') return Math.max(1, Math.round(N.thereAndBack));
  return undefined;
}

/** sAlongLine: see the head of the file. */
export function sAlongLine(line, x, z) {
  const { pts, cum } = line;
  if (!pts || pts.length < 2) return 0;
  let best = Infinity, s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
    const px = ax + t * dx - x, pz = az + t * dz - z;
    const d2 = px * px + pz * pz;
    if (d2 < best) {
      best = d2;
      s = cum[i] + t * Math.sqrt(L2);
    }
  }
  return s;
}

/* ------------------------------------------------------------------ the berths */

const solidAt = (w, x, y, z) => {
  const h = w.h;
  const cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cy < 0 || cx >= w.nx || cy >= w.ny || cz >= w.nz) return false;
  const m = w.mat[w.idx(cx, cy, cz)];
  return !!m && !((MATERIALS[m]?.fluidity ?? 0) >= 0.95);
};

/**
 * A station's berth (st: the service's station, { x, z, route, s }): the quay's face either side of its route, what is
 * solid at the waterline nearest it within `afloat.quay` m; the berth its half beam and its fender off it. None found:
 * the station's place itself (it lies off there).
 */
export function quayBerth(w, st, F = ferryAfloat()) {
  const A = F.afloat;
  // (a stop's own heading, its boat's at its moor point (WP-SEASTOP), else the route's there)
  const heading = Number.isFinite(st.heading) ? st.heading : pointAt(st.route, st.s).heading;
  const nx = -Math.sin(heading), nz = Math.cos(heading);
  const level = w.sea?.level ?? 0;
  const step = Math.max(0.25, w.h / 2);
  let quay = null, side = 0;
  if (w.mat) {
    for (const sd of [1, -1]) {
      for (let r = 0; r <= A.quay && (quay == null || r < quay); r += step) {
        const x = st.x + sd * nx * r, z = st.z + sd * nz * r;
        if (solidAt(w, x, level - 0.3, z) || solidAt(w, x, level + 0.5, z)) {
          // (its face between the last sample in the water and this one: the nearer, so the fender is kept)
          const r0 = Math.max(0, r - step);
          if (quay == null || r0 < quay) (quay = r0), (side = sd);
          break;
        }
      }
    }
  }
  const off = quay == null ? 0 : quay - F.width / 2 - A.fender;
  return { p: [st.x + side * nx * off, st.z + side * nz * off], heading, quay };
}

/* ------------------------------------------------------------------ afloat */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);

/** The float of a ferry (drawn by render/transit.js; its voxels put on near the eye: ferryVoxels.js), at (x, z) on the water at `level`, its bow along yaw. */
export function ferryFloat(F, v, x, z, yaw, level) {
  const spec = ferrySpec(F);
  const A = F.afloat;
  return {
    model: 'ferry', drawnBy: 'transit', ferry: v.id, label: v.name, spec, physics: 'legacy', seamanship: false,
    params: { kind: 'motor', oars: false, length: F.length, beam: F.width, depth: A.depth, material: 'steel' },
    boatKind: 'motor', outboard: { power: A.motorPower }, moor: { moored: false },
    // (its master at the helm, in the wheelhouse forward of amidships)
    seats: [{ x: F.length * 0.15, y: A.depth + 2, z: 0, role: 'rower', drive: true }],
    at: [x, level, z], yaw, owner: -1, voxels: [], own: [],
  };
}

const inBox = (w, x, z, m) => x > m && z > m && x < w.size[0] - m && z < w.size[2] - m;

/** The afloat state of a world's service: its ferries' floats, their berths. */
function stateOf(sim, T) {
  const w = sim.world;
  let S = T.afloat;
  if (S && (S.svc !== T.svc || S.w !== w)) {
    for (const B of S.boats.values()) dropBoat(S, B);
    S = null;
  }
  if (!S) S = T.afloat = { svc: T.svc, w, boats: new Map(), berths: new Map() };
  return S;
}

/** A ferry's voxels' owner number (one a ferry of this place, down from the rules' voxels.owner). */
function ownerOf(S, B) {
  S.owners ??= new Map();
  if (!S.owners.has(B.id)) S.owners.set(B.id, ABOARD.voxels.owner - S.owners.size);
  return S.owners.get(B.id);
}

function dropBoat(S, B) {
  const w = S.w;
  // (its people off the world, its voxels out of the grid, its deck off the walk bodies with it)
  dropAboard(w, B.aboard);
  dropFerryVoxels(w, B.f);
  if (B.deck && w.walkBodies) w.walkBodies = w.walkBodies.filter((q) => q !== B.deck);
  const i = w.floats?.indexOf(B.f) ?? -1;
  if (i >= 0) {
    w.floats.splice(i, 1);
    w.floatsVersion = (w.floatsVersion ?? 0) + 1;
  }
  if (B.v) B.v.afloat = null;
  S.boats.delete(B.id);
}

/** A ferry's float taken off the water (put on it again next step where the service has it: the ferry start moved it). */
export function dropFerry(T, id) {
  const S = T?.afloat;
  const B = S?.boats.get(id);
  if (B) dropBoat(S, B);
  return !!B;
}

/** The deck (walk body) of a ferry afloat in this place, or null. */
export const ferryDeck = (T, id) => T?.afloat?.boats.get(id)?.deck ?? null;

function berthOf(S, st, F) {
  let b = S.berths.get(st.id);
  if (!b) S.berths.set(st.id, (b = quayBerth(S.w, st, F)));
  return b;
}

/** The station the vehicle is at (dwell, idle) or the stations of its leg: the service's station objects. */
const stationOf = (v, id) => v.L.st.find((q) => q.id === id) ?? null;

/** Its way for the leg: off its berth onto the lane, along it, in to the next berth (yaw: its heading now). */
function wayOf(S, v, F, yaw) {
  const trip = v.trip;
  const from = v.L.st[trip.ord[v.k]], to = v.L.st[trip.ord[v.k + 1]];
  const path = v.leg.path;
  const P = polyline(path);
  const a = Math.min(F.afloat.approach, P.length / 3);
  const start = berthOf(S, from, F);
  const pts = [start.p.slice()];
  const at = (s) => {
    const q = pointAt(path, s);
    return [q.x, q.z];
  };
  pts.push(at(a));
  for (let i = 0; i < P.pts.length; i++) if (P.cum[i] > a + 1 && P.cum[i] < P.length - a - 1) pts.push(P.pts[i].slice());
  pts.push(at(P.length - a));
  const end = berthOf(S, to, F);
  pts.push(end.p.slice());
  // (off its berth square to the quay, towards its station's place on the lane, before it turns for its way: `clear` m;
  // to turn round for a way that starts astern of it, far enough that its stern swings clear: half its length and a fender)
  const ox = from.x - start.p[0], oz = from.z - start.p[1];
  const od = Math.hypot(ox, oz);
  const h0 = pointAt(path, 0).heading;
  const round = Math.abs(wrap(yaw + h0)) > Math.PI / 2;
  const go = round ? Math.max(F.afloat.clear, F.length / 2 + F.afloat.fender) : Math.min(F.afloat.clear, od);
  const off = start.quay != null && od > 0.5 ? { berth: start, p: [start.p[0] + (ox / od) * go, start.p[1] + (oz / od) * go] } : null;
  return { path: { points: pts }, end, to, legLine: P, off, away: od > 0.5 && start.quay != null ? [ox / od, oz / od] : null };
}

/**
 * Lying at its berth: its lines bring it in and hold it there (its heading along the quay, the nearer way round), at
 * `warp` of the way left a second, at most at its `slow` speed; leaving, its thrusters the same way off it (p: where to).
 */
function holdAt(f, berth, A, dt, p = berth.p) {
  const b = f.body;
  const k = 1 - Math.exp(-2 * dt);
  const dx = p[0] - b.X, dz = p[1] - b.Z;
  const d = Math.hypot(dx, dz);
  const u = d > 0 ? Math.min(A.slow, d * A.warp) / d : 0;
  b.vx = (b.vx ?? 0) * (1 - k) + dx * u * k;
  b.vz = (b.vz ?? 0) * (1 - k) + dz * u * k;
  const y0 = -berth.heading;
  const want = Math.abs(wrap(y0 - b.yaw)) <= Math.PI / 2 ? y0 : y0 + Math.PI;
  const dy = wrap(want - b.yaw);
  b.wy = (b.wy ?? 0) * (1 - k) + clamp(dy * A.warp, -0.05, 0.05) * k;
  row(f, 0, 0);
  return d;
}

/** Put on the water of this world: where the service has it (under way: on its leg, at its speed; else at its berth). */
function putBoat(sim, S, v, F) {
  const w = sim.world;
  const level = w.sea.level;
  let x, z, yaw, berth = null;
  if (v.phase === 'run') {
    (x = v.x), (z = v.z), (yaw = -v.heading);
  } else {
    const st = stationOf(v, v.at);
    if (!st) return null;
    berth = berthOf(S, st, F);
    (x = berth.p[0]), (z = berth.p[1]), (yaw = -berth.heading);
  }
  const f = ferryFloat(F, v, x, z, yaw, level);
  (w.floats ??= []).push(f);
  w.floatsVersion = (w.floatsVersion ?? 0) + 1;
  initFloat(sim, f);
  if (!f.water) {
    w.floats.splice(w.floats.indexOf(f), 1);
    return null;
  }
  const master = { name: `${v.name} master`, mass: 80, ferryMaster: true };
  boardSeat(f, master, 0);
  const b = f.body;
  if (v.phase === 'run') {
    b.vx = Math.cos(yaw) * (v.v ?? 0);
    b.vz = -Math.sin(yaw) * (v.v ?? 0);
  }
  const B = { id: v.id, v, f, leg: null, way: null, docked: false, aboard: makeAboard(v.id, v.name), lost: null };
  // (its deck to walk on, riding with it: deckBoxes, moveDeck)
  const D = deckBoxes(F);
  B.deck = { boxes: D.boxes, start: D.start, origin: [x, level, z], yaw, moving: true, ferry: v.id, label: v.name };
  (w.walkBodies ??= []).push(B.deck);
  S.boats.set(v.id, B);
  return B;
}

/** Each step after the service's: the ferries of its ferry lines afloat in the place that runs (see the head). */
export function stepFerries(sim, T, by, dt) {
  const svc = T.svc;
  const w = sim.world;
  if (!svc) return;
  const lines = svc.lines.filter((L) => isFerryLine(L.line) && !svc.voyageLines?.has(L.line.id));
  if (!lines.length && !T.afloat) return;
  const S = stateOf(sim, T);
  const F = ferryAfloat();
  const A = F.afloat;
  // (the clock run faster than the simulation: the service's arithmetic; standing: its master holds it)
  const fast = by > dt * A.rate + 1e-6;
  const still = by <= 0;
  for (const v of svc.vehicles) {
    if (!lines.includes(v.L)) continue;
    let B = S.boats.get(v.id);
    if (B && B.v !== v) (dropBoat(S, B), (B = null));
    const b = B?.f?.body;
    let px, pz;
    if (b) (px = b.X), (pz = b.Z);
    else if (v.phase === 'run') (px = v.x), (pz = v.z);
    else {
      const st = stationOf(v, v.at);
      const q = st ? berthOf(S, st, F).p : [v.x, v.z];
      (px = q[0]), (pz = q[1]);
    }
    const margin = A.edge + (B ? 0 : F.length / 2 + 10);
    const here = !fast && !!w.sea && !!w.mat && inBox(w, px, pz, margin);
    if (!here) {
      if (B) dropBoat(S, B);
      v.afloat = null;
      continue;
    }
    if (!B) B = putBoat(sim, S, v, F);
    if (!B) {
      v.afloat = null;
      continue;
    }
    steer(S, B, v, F, still, dt, svc);
    const f = B.f;
    if (f.body.sunk) {
      dropBoat(S, B);
      continue;
    }
    const pose = f.body.pose;
    moveDeck(B);
    // (near the eye: its voxels in the grid; its people on its decks, drawn by the eye's distance)
    const eye = w.eye ?? sim.ai?.player?.p ?? null;
    const wantV = ferryVoxelsWanted(w, f, eye);
    if (wantV && !f.mb) putFerryVoxels(w, f, F, ownerOf(S, B), B.lost);
    else if (!wantV && f.mb) B.lost = dropFerryVoxels(w, f);
    stepAboard(sim, B.aboard, f, v, { docked: !!v.afloat?.docked, dt, eye });
    v.x = pose.p[0];
    v.z = pose.p[2];
    v.heading = -f.body.yaw;
  }
  // (vehicles gone with their lines: their floats taken off the water)
  for (const B of [...S.boats.values()]) if (!svc.vehicles.includes(B.v)) dropBoat(S, B);
}

function steer(S, B, v, F, still, dt, svc) {
  const A = F.afloat;
  const f = B.f, b = f.body;
  const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
  const us = b.vx * c - b.vz * sn;
  if (v.phase !== 'run' || !v.leg || !v.trip) {
    // (at its station: at its berth, its lines fast)
    const st = stationOf(v, v.at);
    if (st) holdAt(f, berthOf(S, st, F), A, dt);
    if (f.motor && underPower(f)) stopMotor(f);
    B.leg = null;
    v.afloat = { leg: null, s: 0, v: 0, docked: true, body: b };
    return;
  }
  if (B.leg !== v.leg) {
    // (its time: its lines cast off, the engines started, its way to the next berth)
    B.leg = v.leg;
    B.way = wayOf(S, v, F, b.yaw);
    // (put on its last leg by the ferry start: it never lay at the berth it would leave; started off its leg's line on
    // this place's water (arriveFrom), its way straight in to the berth from there: ferryArrival.js)
    if (v.arriving === v.leg) {
      B.way.off = null;
      if (v.arriveFrom) B.way.path = { points: [v.arriveFrom.slice(), B.way.end.p.slice()] };
    }
    B.docked = false;
    B.stuck = null;
    castOff(f);
  }
  const W = B.way;
  // (its hull's lift against leeway, as a keel's: the way it slides sideways taken off in proportion to its way ahead,
  // `keel` a metre run; sim/boats.js has the sideways drag of a flat plate only, a dinghy's)
  const uw = b.vx * sn + b.vz * c;
  const kw = 1 - Math.exp(-A.keel * Math.abs(us) * dt);
  b.vx -= uw * kw * sn;
  b.vz -= uw * kw * c;
  if (B.docked) {
    holdAt(f, W.end, A, dt);
  } else if (W.off && !still) {
    // (leaving: off its berth on its thrusters, its heading kept, till its stern is clear of the quay)
    if (holdAt(f, W.off.berth, A, dt, W.off.p) < 1) W.off = null;
  } else {
    if (f.motor && !underPower(f) && !b.sunk && !b.swamped) startMotor(f);
    const P = polyline(W.path);
    const sw = sAlongLine(P, b.X, b.Z);
    // (its mark the farther ahead the faster it goes, and the farther it is off its way (it closes it at `intercept`° at
    // most): it turns onto its way, not across it; a ship slides on through a turn)
    const on = pointAt(W.path, sw);
    const off = Math.hypot(b.X - on.x, b.Z - on.z);
    const q = pointAt(W.path, Math.min(P.length, sw + Math.max(A.lookahead, Math.abs(us) * A.lead, off / Math.tan((A.intercept * Math.PI) / 180))));
    const ex = W.end.p[0] - b.X, ez = W.end.p[1] - b.Z;
    const dEnd = Math.hypot(ex, ez);
    // (the mark: the way's point ahead, in its last stretch the berth itself)
    const dx = q.x - b.X, dz = q.z - b.Z;
    let a = Math.atan2(dx * sn + dz * c, dx * c - dz * sn); // (> 0: it lies to starboard)
    // (its way astern of it, as off its berth for the way back: round away from the quay, the side it came off to)
    // (once round, its mark ahead: steered for as any)
    if (Math.abs(a) < Math.PI / 2) W.away = null;
    if (Math.abs(a) > (A.round * Math.PI) / 180 && W.away) {
      const side = W.away[0] * sn + W.away[1] * c;
      if (side) a = Math.sign(side) * Math.abs(a);
    }
    // (its speed: its cruise, its best when it would be late; slowing for the berth as it could stop)
    const trip = v.trip;
    const due = trip.times[v.k + 1]?.arr ?? Infinity;
    const rest = Math.max(0, P.length - sw);
    const top = svc.t + rest / F.cruise > due ? A.speed : F.cruise;
    // (as it could stop at its brake by the time it is `dock` m off the berth: there at its `slow` speed)
    // (off its mark, slower: at most `turnSpeed` of it turning round, so it turns tighter)
    let vt = still ? 0 : Math.min(top, A.slow + Math.sqrt(2 * A.brake * Math.max(0, dEnd - A.dock))) * Math.max(A.turnSpeed, Math.cos(a));
    // (the other ferries under way: its look-out, the give way (ferryAvoid.js); not by its berth, nor theirs)
    B.dEnd = dEnd;
    const AV = ABOARD.avoid;
    B.avoid = null;
    if (!still && dEnd > AV.berth) {
      const others = [];
      for (const O of S.boats.values()) {
        const ob = O.f?.body;
        if (O === B || !ob || O.docked || !O.leg || O.way?.off || (O.dEnd ?? Infinity) <= AV.berth) continue;
        others.push({ id: O.id, x: ob.X, z: ob.Z, vx: ob.vx, vz: ob.vz, yaw: ob.yaw });
      }
      if (others.length) {
        const k = keepClear({ id: B.id, x: b.X, z: b.Z, vx: b.vx, vz: b.vz, yaw: b.yaw }, others, AV, B.giving);
        B.giving = k.with ? k : null;
        a += k.turn;
        vt *= k.slow;
        B.avoid = B.giving;
      } else B.giving = null;
    }
    helmFor(f, a, vt, A, still);
    // (held up near its berth, against the quay or another's side, for a while: its lines thrown there)
    const St = (B.stuck ??= { t: svc.t, x: b.X, z: b.Z });
    if (Math.hypot(b.X - St.x, b.Z - St.z) > 2 || still) Object.assign(St, { t: svc.t, x: b.X, z: b.Z });
    const held = svc.t - St.t > A.held && dEnd < 3 * A.dock;
    if ((dEnd < A.dock && Math.abs(us) < A.slow * 1.5) || held) {
      // (alongside: its lines made fast, its engines stopped)
      B.docked = true;
      if (f.motor) stopMotor(f);
      row(f, 0, 0);
    }
  }
  const s = sAlongLine(W.legLine, b.X, b.Z);
  v.afloat = { leg: v.leg, s, v: Math.max(0, us), docked: B.docked, body: b };
}

import { makeRoute, planRoute, nextWaypoint, pointAlong, sAlong, legOf, legCount, voxelDepth } from './route.js';
import { placeRowBoat, BOAT_PRESETS } from '../../../vehicles/boat/rowBoat.js';
import { boardSeat, leaveSeat, makeFast, castOff, row, stopMotor, startMotor, underPower } from '../../../sim/boats.js';
import { initFloat, floatOwns, bodyFromSpec, placeAt, restAhead, RHO_SEA, RHO_FRESH } from '../../../sim/buoyancy.js';
import { rowBoatSpec, rowBoatDraft } from '../../../vehicles/boat/rowBoat.js';
import { MODELS, resolveParams } from '../../../models/index.js';
import ISLE from '../../../files/rules/isleFrames.json' with { type: 'json' };
import { MATERIALS } from '../../../sim/materials.js';
import { placeObject } from '../../../models/voxelizer.js';
import { alive, copiesOf } from '../../../sim/movingBody.js';
import { clockHours, timeOf, yearSeconds } from '../../../sim/clock.js';
import { normalizeSchedule, departureTimes, dayKindOf, keepToTime, firstWeekdayOf, hhmm, DAY } from '../routes/schedule.js';
import { windHeading } from '../../../sim/wind.js';
import { landMap } from '../../../files/landMaps.js';
import { seamanOutfit } from '../../../people/kit/outfits.js';
import { stepShipRoutes } from './ships.js';
import { drawnVoyageRoute, planDrawnRoute, planViaRoute, withSeaRoutes } from './drawnRoute.js';
import { holdForPassenger, passengerArrived } from '../../../story/crewTalk.js';
import SEA_STOPS from '../../../files/rules/seaStops.json' with { type: 'json' };
import { planAshore, stepAshore, stepLocals, placeAshore, abstractAshore, campOf, tavernOf, heardUpTo, CREW_KIT } from './ashore.js';

/**
 * Boats on voyages (PLAN3 BK): a boat and its crew go round a route (src/world/transport/sea/route.js) from
 * harbour to harbour (a village's landing stage, an island's pier, a beach); at each the crew goes
 * ashore and either makes camp or goes to the tavern (src/world/transport/sea/ashore.js), then they come back,
 * board and sail on to the next.
 *
 * One service for a world of places (as the railway's: src/world/transport/rail/trains.js), stepped by whichever
 * place is the one running (only the place you are in is simulated: main.js activateZone);
 * attached to each place's simulation as it runs (world.voyages = { svc, place, origin, box }).
 * Level of detail:
 *  - on stage (in the place that runs: the boat's position in its box, the crew at a stop of it):
 *    the boat is a float of that world (vehicles/boat/rowBoat.js; sim/buoyancy.js: Archimedes on the
 *    waves; sim/boats.js: its helmsman rows, motors or sails it for each mark of the leg in turn,
 *    rowToward / sailToward), its crew real people of that world (world.enemies: they walk its
 *    voxels by the guards' paths, ai/enemies.js; they feel heat and flee fire, they run back to
 *    the boat from a fight; src/world/transport/sea/ashore.js), the camp's fire real fire (lit in its woodpile,
 *    doused when they leave);
 *  - off stage: arithmetic. Under way the boat is s m along its planned leg at its cruising speed
 *    (pointAlong; drawn there by render/voyages.js); ashore the crew's stay a clock (abstractAshore).
 *  Crossing into the place's box the boat is put on the water there (at the leg's point and
 *  heading, under way); out of it, back onto the leg's arithmetic (sAlong: where it got to).
 *
 * The phases of a voyage (V.phase): 'aboard' (at a stop, the crew in, about to leave) → 'underway'
 * (leg k) → 'moored' (made fast at the next stop) → 'landing' (the crew stepping ashore) → 'ashore'
 * (camp or tavern, `stay` s) → 'muster' (the fire out, back to the boat) → 'boarding' → 'aboard' …
 * A threat ashore (a fight, a blast, the dragon close, fire) cuts the stay short: they run back,
 * board and go.
 *
 *   makeVoyageService(specs, { depthAt, level })   specs: [{ name, route (route.js makeRoute's),
 *                           boat (rowBoat params: kind 'row' | 'motor' | 'sail' | 'canoe'),
 *                           crew: [{ name, role, cloth, looks }], start (stop index), wait (s),
 *                           seaRoute (a route drawn with Terrain › ⛴ Sea route, or its name in a world:
 *                           its line the way between the stops; drawnRoute.js); route.via (a line's boats on
 *                           stops of several drawn routes, WP-SEASTOP: per leg the route its ends are on, or null:
 *                           drawnRoute.js planViaRoute) }]
 *   attachVoyages(sim, svc, place, origin)   the service in that place's simulation
 *   stepVoyages(sim, dt)                     (sim/simulation.js, each step, while world.voyages is there)
 *   voyageLog(V)                             what it did: [{ t, what, stop }] (the tests)
 *
 * A voyage with a `timetable` (a ferry: { schedules: [{ days, every, first, last } | { days, times }], firstWeekday };
 * world/transport/routes/schedule.js, the one service model's) leaves its first stop at the scheduled times by the clock and
 * keeps to them as the trains do (keepToTime: early, it waits for its time; late, it leaves after its least wait); its
 * crew stays aboard at the stops (no camp, no tavern), a stop's `stay` (else VOYAGE.wait) its dwell there. The timetable's
 * firstWeekday absent: the calendar's for the world's year. A ferry line's boats (WP-TR2, world/transport/routes/
 * ferryVoyages.js: a spec's `line`) carry `ends` (the stops they keep to the timetable at: both ends of a there-and-back
 * line) and `group` (the line: its boats share its departures, each slot at a stop taken by one boat; one in late takes the
 * slot it missed when no other has, up to src/files/rules/seaStops.json `late` s after it: WP-SEASTOP).
 */
export const VOYAGE = {
  /** Cruising speeds through the water (m/s) by kind: the arithmetic's, and what a leg takes. */
  cruise: { row: 1.25, motor: 3.2, sail: 2.2, canoe: 1.3 },
  /** Put on the water this far inside the place's box (m); taken off this close to its edge. */
  inside: 6.5,
  edge: 3.4,
  /** Lying at a stop with the crew in before leaving (s); making fast (s); the crew stepping ashore and back (off stage, s). */
  wait: 12,
  moor: 2.5,
  land: 10,
  board: 8,
  /** Hardly moving this long under way (s): it backs off a few strokes. */
  stuck: 8,
  /** Lying off a stop whose berth another boat has (m short of it). */
  waitOff: 22,
  /** Its boat's voxels on stage (off: a float with none, holed by its hull's shape); their owner numbers, down from here, one a voyage. */
  voxels: true,
  owner: 32000,
};

let WATER = null;
let WATER_N = -1;
const waterMats = () => (WATER_N === MATERIALS.length ? WATER : ((WATER_N = MATERIALS.length), (WATER = new Set(MATERIALS.map((m, i) => (m.fluidity >= 0.95 ? i : -1)).filter((i) => i >= 0)))));

/* ------------------------------------------------------------------ the service */

export function makeVoyageService(specs = [], { depthAt = null, level = 0, ships = [] } = {}) {
  const svc = { voyages: [], ships: ships.map((r) => ({ ...r })), t: 0, place: null, origin: [0, 0, 0], box: null, depthAt, level, stats: { steps: 0, ms: 0, max: 0, last: 0 }, seq: 0 };
  specs.forEach((s, k) => svc.voyages.push(makeVoyage(svc, s, k)));
  // (a voyage made while it runs: a frigate's boat ashore from her anchorage, src/world/transport/sea/ships.js)
  svc.addVoyage = (spec) => addVoyage(svc, spec);
  return svc;
}

function makeVoyage(svc, s, k) {
  // (a sea route drawn in the terrain editor, FEAT-236 SR1: its line the way between the stops; drawnRoute.js)
  const route = s.seaRoute?.points ? drawnVoyageRoute(s.seaRoute, { stops: s.route?.stops ?? s.stops, name: s.name, keepOff: s.keepOff ?? [] }) : s.route?.stops?.[0]?.p ? (s.route.legs?.length ? s.route : makeRoute(s.route)) : makeRoute({ name: s.name, stops: s.stops ?? [], keepOff: s.keepOff ?? [] });
  // (a line's boats on stops of several drawn sea routes: each leg along the route its ends are on, else planned, WP-SEASTOP)
  if (!s.seaRoute?.points && Array.isArray(s.route?.via) && route.legs?.length !== legCount(route)) route.via = s.route.via;
  const kind = s.boat?.kind ?? 'row';
  const boat = { ...(BOAT_PRESETS[kind] ?? {}), ...(s.boat ?? {}), kind, moored: false };
  const crew = (s.crew?.length ? s.crew : [{ name: `${s.name} skipper`, role: 'skipper' }, { name: `${s.name} hand`, role: 'hand' }]).map((c, j) => ({
    name: c.name ?? `${s.name} ${j + 1}`,
    role: c.role ?? (j === 0 ? 'skipper' : j === 1 ? 'hand' : 'cook'),
    cloth: c.cloth ?? [[0.16, 0.22, 0.36], [0.5, 0.42, 0.3], [0.62, 0.6, 0.55], [0.3, 0.36, 0.28]][j % 4],
    looks: { skin: ['light', 'tan', 'medium', 'dark'][(j + k) % 4], hair: j === 0 ? 'beard' : ['short', 'long', 'ponytail'][(j + k) % 3], hairColour: ['#3a2a1c', '#7a5a3a', '#1c1c1c', '#a08060'][(j + 2 * k) % 4], ...(c.looks ?? {}) },
    archetype: c.archetype ?? 'sailor',
    st: {},
    outfit: seamanOutfit(j * 3 + k * 5, { cloth: c.cloth, skin: ['light', 'tan', 'medium', 'dark'][(j + k) % 4] }),
    e: null,
    ew: null,
  }));
  const start = Math.max(0, Math.min(route.stops.length - 1, s.start ?? 0));
  const V = {
    id: s.id ?? `voyage${k}`,
    name: s.name ?? route.name,
    route,
    boat,
    kind,
    cruise: s.cruise ?? VOYAGE.cruise[kind] ?? 1.3,
    crew,
    phase: 'aboard',
    stop: start,
    leg: start,
    s: 0,
    cur: { leg: start, i: 1 },
    until: s.wait ?? VOYAGE.wait,
    pos: route.stops[start].p.slice(),
    heading: route.stops[start].yaw,
    f: null,
    fw: null,
    physical: false,
    plan: null,
    leaveAt: 0,
    alarm: null,
    log: [],
    legs: 0,
    // (a ferry's timetable: its departures from its first stop by the clock; world/transport/routes/schedule.js)
    timetable: timetableOf(s.timetable),
    home: start,
    // (a ferry line's boat, WP-TR2: the line it runs, world/transport/routes/ferryVoyages.js)
    line: s.line ?? null,
    planned: false,
  };
  return V;
}

/**
 * A voyage added while the service runs (a frigate's boat sent ashore: src/world/transport/sea/ships.js):
 * planned, and put in the place that runs if it is there. Its `party` (spec.party): { done } set
 * when it is back at its first stop (her side) and taken off the water: the voyage is over.
 */
export function addVoyage(svc, spec) {
  const V = makeVoyage(svc, spec, svc.voyages.length + (svc.seq = (svc.seq ?? 0) + 1) * 7);
  V.id = spec.id ?? `party${svc.seq}`;
  V.party = spec.party ?? null;
  V.route.loop = true;
  svc.voyages.push(V);
  svc.warmed = false; // (its boat worked out ahead too, if it is not of a spec already: warmVoyages)
  if (svc.sim) {
    plan(svc, V, svc.sim);
    sync(svc.sim, svc, V);
  }
  note(svc, V, 'sent', { to: V.route.stops[1]?.name });
  return V;
}

/**
 * The service of a world of places with voyages (scene.voyages, its land scene.voyageLand: the
 * depths its routes are planned over, its heightmap: files/landMaps.js, FEAT-205 (c)): one for the scene, kept
 * while it is loaded (resetSceneVoyages: a restart).
 */
const SCENE_SVC = new WeakMap();
export function sceneVoyages(scene) {
  const key = scene.voyages;
  let svc = SCENE_SVC.get(key);
  if (!svc) {
    const L = landMap(scene.voyageLand);
    svc = makeVoyageService(key, { depthAt: L ? (x, z) => -L.height(x, z) : null, ships: scene.shipRoutes ?? [] });
    SCENE_SVC.set(key, svc);
  }
  return svc;
}
export function resetSceneVoyages(scene) {
  if (scene?.voyages) SCENE_SVC.delete(scene.voyages);
}

/** What a voyage did (the tests, the readout): [{ t, what, stop, place }]. */
export function voyageLog(V) {
  return V.log;
}
function note(svc, V, what, extra = {}) {
  V.log.push({ t: +svc.t.toFixed(2), what, stop: V.route.stops[V.stop]?.name, ...extra });
  if (V.log.length > 400) V.log.splice(0, V.log.length - 300);
}

/** The legs planned (once: the land function's, or the world's voxels in a single scene). */
function plan(svc, V, sim) {
  if (V.planned) return;
  V.planned = true;
  if (V.route.legs?.length === legCount(V.route)) return;
  let depthAt = svc.depthAt;
  if (!depthAt && sim) {
    const w = sim.world;
    const wat = waterMats();
    const level = w.sea?.level ?? svc.level;
    const own = (i) => (w.floats ?? []).some((f) => floatOwns(f, i));
    depthAt = voxelDepth(w, level, (i) => w.mat[i] && !wat.has(w.mat[i]) && !own(i));
  }
  const depth = Math.max(0.45, (V.boat.depth ?? 0.6) * 0.6 + 0.2);
  if (V.route.drawn) return void planDrawnRoute(V.route, depthAt ?? (() => 5), { depth });
  if (V.route.via) return void planViaRoute(V.route, depthAt ?? (() => 5), { depth });
  planRoute(V.route, depthAt ?? (() => 5), { depth });
}

/* ------------------------------------------------------------------ the place */

/**
 * The service in a place's simulation (world.voyages): place (its name in a world of places; null:
 * a scene of its own), origin (its origin in the world). What of the voyages is in it is put there
 * (their boats on its water, their crews ashore); what was left in it from before and is not there
 * now is taken out.
 */
export function attachVoyages(sim, svc, place = null, origin = [0, 0, 0]) {
  const w = sim.world;
  w.voyages = { svc, place, origin: origin ? origin.slice() : null };
  svc.place = place;
  // (a place with no origin of its own, under another: the catacombs, below deck: nothing of the
  // voyages is there, they go on as arithmetic while you are in it)
  svc.origin = origin ? origin.slice() : [0, 0, 0];
  svc.box = origin ? [origin[0], origin[2], origin[0] + w.size[0], origin[2] + w.size[2]] : null;
  svc.sim = sim;
  if (origin && (svc.level == null || svc.place == null)) svc.level = (w.sea?.level ?? 0) + origin[1];
  if (svc.clock == null) svc.clock = clockHours(sim.weather);
  for (const V of svc.voyages) {
    plan(svc, V, sim);
    sync(sim, svc, V);
  }
  return w.voyages;
}

/** In the place's box, `m` m inside its edge (the world's frame). */
function inBox(svc, p, m = 0) {
  const b = svc.box;
  return !!b && p[0] > b[0] + m && p[0] < b[2] - m && p[1] > b[1] + m && p[1] < b[3] - m;
}
/** A stop in the place that runs. */
export function stopHere(svc, stop) {
  if (!svc.box) return false;
  if (stop.place != null && svc.place != null) return stop.place === svc.place;
  return inBox(svc, stop.p, 0);
}
const toLocal = (svc, p) => [p[0] - svc.origin[0], p[1] - svc.origin[2]];
const toWorldXZ = (svc, p) => [p[0] + svc.origin[0], p[1] + svc.origin[2]];

/** Where things should be now, in this world: its boat on the water or not, its crew here or not. */
function sync(sim, svc, V) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  const boatHere = V.phase === 'underway' ? inBox(svc, V.pos, VOYAGE.inside) : stopHere(svc, at);
  if (V.f && V.fw !== w) dropFloat(V); // (the boat left that place: not in its scenery any more)
  if (boatHere && (!V.f || V.fw !== w)) putFloat(sim, svc, V);
  else if (!boatHere && V.f) dropFloat(V);
  V.physical = !!V.f;
  // the crew: aboard with the boat; ashore where the stop is
  const ashore = ['landing', 'ashore', 'muster', 'boarding'].includes(V.phase);
  for (const c of V.crew) {
    if (c.dead) continue;
    const here = ashore && !c.aboard ? stopHere(svc, at) : V.physical;
    if (c.e && c.ew !== w) dropMan(c);
    if (here && !c.e) putMan(sim, svc, V, c);
    else if (!here && c.e) dropMan(c);
  }
  if (V.physical) seatCrew(V);
  if (ashore && stopHere(svc, at)) placeAshore(sim, svc, V);
}

/**
 * The boat on this world's water: a float of vehicles/boat/rowBoat.js with its voxels (its planking:
 * they burn, round shot and blasts break them and the sea comes in through the holes,
 * sim/buoyancy.js), voxelised there under an owner number of the voyage's own (VOYAGE.owner − k);
 * what it lost before (V.lost: its voxels burnt or shot away, in its own frame) lost again.
 */
function putFloat(sim, svc, V) {
  const t0 = now();
  try {
    putFloatNow(sim, svc, V);
  } finally {
    // (what putting it on the water took, ms: the tests' counter, WP-ISLEFRAMES)
    const P = (svc.stats.puts ??= []);
    P.push({ ms: now() - t0, voyage: V.id, warm: !!V.warm?.done });
    if (P.length > 32) P.shift();
  }
}
function putFloatNow(sim, svc, V) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  const underway = V.phase === 'underway';
  const p = underway ? V.pos : at.p;
  const yaw = underway ? V.heading : at.yaw;
  const lp = toLocal(svc, p);
  const level = w.sea?.level ?? svc.level - svc.origin[1];
  const params = { ...V.boat, label: V.boat.label ?? V.name, moored: false };
  let f = null;
  V.owner ??= VOYAGE.owner - svc.voyages.indexOf(V);
  const inGrid = lp[0] > 3 && lp[1] > 3 && lp[0] < w.size[0] - 3 && lp[1] < w.size[2] - 3 && w.mat;
  if (inGrid && VOYAGE.voxels) {
    const n0 = (w.floats ??= []).length;
    placeObject(w, { type: 'rowBoat', params, x: lp[0], y: level - w.h, z: lp[1], rotation: (yaw * 180) / Math.PI }, V.owner);
    f = w.floats[n0] ?? null;
    if (f) w.floats.splice(n0);
    if (f) Object.assign(f, { physics: 'legacy', voyage: V.id, label: params.label });
  }
  if (!f) {
    const built = placeRowBoat(params, [0, 0, 0], w.h, 0).floats[0];
    f = { ...built, at: [lp[0], level, lp[1]], yaw, owner: -1, voxels: [], own: [], physics: 'legacy', voyage: V.id, label: params.label };
  }
  (w.floats ??= []).push(f);
  w.floatsVersion = (w.floatsVersion ?? 0) + 1;
  initFloat(sim, f);
  if (!f.water) {
    // (no water under it in this world: it is not put there)
    clearBoatVoxels(w, f);
    w.floats.splice(w.floats.indexOf(f), 1);
    return;
  }
  // (what it lost before, lost again)
  if (f.mb && V.lost?.length) {
    for (const k of V.lost) {
      for (const i of copiesOf(f.mb, k)) if (w.owner[i] === f.mb.owner) w.clearVoxel(i);
      f.mb.s.mat[k] = 0;
    }
  }
  const b = f.body;
  if (underway) {
    // (under way: its speed through the water along its heading)
    b.vx = Math.cos(yaw) * V.cruise * 0.8;
    b.vz = -Math.sin(yaw) * V.cruise * 0.8;
  } else if (at.moor) moorAt(svc, f, at);
  V.f = f;
  V.fw = w;
  V.stuck = null;
}
/** A boat's voxels out of the grid (it leaves the place): those its owner number has round it. */
function clearBoatVoxels(w, f) {
  const own = f.mb?.owner ?? (f.owner >= 0 ? f.owner : null);
  if (own == null || !w.mat || !f.body) return 0;
  const h = w.h, r = (f.spec?.hull?.length ?? 5) / 2 + 1.5;
  const b = f.body;
  let n = 0;
  const x0 = Math.max(0, Math.floor((b.X - r) / h)), x1 = Math.min(w.nx - 1, Math.ceil((b.X + r) / h));
  const z0 = Math.max(0, Math.floor((b.Z - r) / h)), z1 = Math.min(w.nz - 1, Math.ceil((b.Z + r) / h));
  const y0 = Math.max(0, Math.floor((b.Y - 3) / h)), y1 = Math.min(w.ny - 1, Math.ceil((b.Y + 3) / h));
  for (let x = x0; x <= x1; x++)
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++) {
        const i = w.idx(x, y, z);
        if (w.mat[i] && w.owner[i] === own) (w.clearVoxel(i), n++);
      }
  return n;
}

function dropFloat(V) {
  const f = V.f, w = V.fw;
  if (f && w?.floats) {
    // (what of it was lost here: kept, lost again wherever it is put on the water next)
    if (f.mb) {
      const lost = [];
      for (let k = 0; k < f.mb.n; k++) if (!alive(f.mb, k)) lost.push(k);
      V.lost = lost;
    }
    clearBoatVoxels(w, f);
    for (const c of V.crew) if (c.e && f.seats?.some((s) => s.who === c.e)) leaveSeat(f, c.e);
    const i = w.floats.indexOf(f);
    if (i >= 0) w.floats.splice(i, 1);
    w.floatsVersion = (w.floatsVersion ?? 0) + 1;
  }
  V.f = null;
  V.fw = null;
  V.physical = false;
}
function moorAt(svc, f, stop) {
  const m = toLocal(svc, [stop.moor[0], stop.moor[2]]);
  const y = (f.water?.level ?? 0) + 0.6;
  // (its painter to the bollard, the stake on the beach: drawn; slack, it is the lines fore and aft
  // that hold it in its berth: holdBerth)
  makeFast(f, [m[0], y, m[1]], Math.hypot(m[0] - f.body.X, m[1] - f.body.Z) + 0.6);
  // (held where it came to lie: alongside the stage; on the beach where its keel took the ground)
  const lp = toLocal(svc, stop.p);
  const here = [f.body.X, f.body.Z];
  f.berth = { p: stop.kind === 'beach' || Math.hypot(here[0] - lp[0], here[1] - lp[1]) > 2.5 ? here : lp, yaw: stop.kind === 'beach' ? f.body.yaw : stop.yaw };
}
/**
 * Lying at its berth: its lines fore and aft hold it there (alongside the stage, run up on the
 * beach): a soft spring back to its berth and its heading, the waves and the wind left to rock it.
 */
function holdBerth(f, dt) {
  const B = f.berth, b = f.body;
  if (!B || !b) return;
  const k = 1 - Math.exp(-1.2 * dt);
  const dx = B.p[0] - b.X, dz = B.p[1] - b.Z;
  b.vx = (b.vx ?? 0) * (1 - k) + dx * 0.8 * k;
  b.vz = (b.vz ?? 0) * (1 - k) + dz * 0.8 * k;
  const d = Math.atan2(Math.sin(B.yaw - b.yaw), Math.cos(B.yaw - b.yaw));
  b.wy = (b.wy ?? 0) * (1 - k) + Math.max(-0.4, Math.min(0.4, d * 0.9)) * k;
}

/** A crewman as a person of this world (a civilian: nobody's enemy; his own AI, src/world/transport/sea/ashore.js). */
function putMan(sim, svc, V, c) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  const lp = toLocal(svc, [at.land[0], at.land[2]]);
  c.e = {
    p: [lp[0], w.sea?.level ?? 0, lp[1]], yaw: 0, side: 'neutral', civilian: true, actTask: 'voyage', guardCtl: true, anim: 'idle', moving: false, speed: 0,
    // (a seaman: the bare body, render/bareFigure.js, in a seaman's clothes: shirt, breeches, kerchief, a cap or a hat)
    health: c.health ?? 100, name: c.name, unit: V.name, looks: { ...c.looks, hair: c.outfit.hat === 'none' ? c.looks.hair : 'none' }, outfit: c.outfit, body: 'bare', kitGiven: true, kit: CREW_KIT,
    loadout: 'unarmed', armour: false, helmet: false, mass: 78, kitKg: 0, voyageCrew: V.id, crewRole: c.role, state: 'patrol', careful: true,
  };
  c.ew = w;
  w.enemies.push(c.e);
}
function dropMan(c) {
  const e = c.e, w = c.ew;
  if (e && w) {
    if (e.boat) leaveSeat(e.boat, e);
    if (e.seated) {
      e.seated.by = null;
      e.seated = null;
    }
    const i = w.enemies.indexOf(e);
    if (i >= 0) w.enemies.splice(i, 1);
  }
  if (e) c.health = e.health;
  c.e = null;
  c.ew = null;
}
/** The crew who are aboard in their seats (the skipper at the helm, the oars, the tiller). */
function seatCrew(V) {
  const f = V.f;
  if (!f?.seats) return;
  seatInOrder(f, V.crew.filter((c) => c.aboard && c.e && !c.e.dead));
}
/** Crewmen (each with his man, c.e) boarded in their order: the skipper, else the first, in the drive seat (seatCrew; warmBoat's dummies). */
function seatInOrder(f, aboard) {
  // (the skipper, else the first: in the drive seat)
  const drive = f.seats.findIndex((s) => s.drive || s.role === 'rower' || s.role === 'helm');
  const order = [...aboard].sort((a, b) => (a.role === 'skipper' ? -1 : b.role === 'skipper' ? 1 : 0));
  for (const c of order) if (c.e.boat !== f) boardSeat(f, c.e, c === order[0] && drive >= 0 && !f.seats[drive].who ? drive : undefined);
}

/* ------------------------------------------------------------------ worked out ahead (WP-ISLEFRAMES, ENG-122) */

/**
 * A voyage's boat worked out before it is first put on the water: the first time a spec came into a place on the
 * Fantasy isle it took 40-150 ms of that frame (its hull's cells sampled, its draft, its rest, its tuning with its crew
 * aboard: sim/buoyancy.js, all kept by spec once made). Here one of those a step, while the service's step has room
 * (src/files/rules/isleFrames.json warm.msUnder), in the order putFloat needs them, with the very spec putFloat's
 * model build gives (models/index.js rowBoat) and its crew's weights boarded in seatCrew's order. A spec warmed once
 * is warm for every voyage of it. → whether a task ran.
 */
const WARMED = new Set();
export function warmVoyages(svc, { all = false } = {}) {
  let ran = false;
  for (const V of svc.voyages) {
    if (V.warm?.done) continue;
    const W = (V.warm ??= { step: 0, done: false });
    do {
      warmStep(svc, V, W);
      ran = true;
    } while (all && !W.done);
    if (!all) return ran;
  }
  return ran;
}
const WARM_STEPS = 4;
function warmStep(svc, V, W) {
  const M = MODELS.rowBoat;
  const params = { ...V.boat, label: V.boat.label ?? V.name, moored: false };
  const P = (W.P ??= resolveParams(M, params));
  const rho = P.water === 'fresh' ? RHO_FRESH : RHO_SEA;
  W.key ??= JSON.stringify([rowBoatSpec(P), rho, V.crew.length]);
  if (WARMED.has(W.key) && V.drawn) return void (W.done = true);
  const k = W.step++;
  // (1: its hull's cells sampled, kept by shape; 2: its draft (its rest at its build's weight); 3: its float as the
  // model builds it, put at rest, its first tuning with nobody aboard; 4: with its crew aboard, as seatCrew boards them)
  if (k === 0) bodyFromSpec(rowBoatSpec(P), rho);
  else if (k === 1) rowBoatDraft(P);
  else {
    const f = (W.f ??= M.build(P, { h: 0.25, rng: () => 0.5, obj: { type: 'rowBoat', params }, y: 0 }).floats[0]);
    // (what it is drawn by: render/floats.js makes its mesh ahead from these, render/view.js prepareAhead)
    V.drawn ??= f.params;
    if (!f.body) {
      f.body = bodyFromSpec(f.spec, rho);
      placeAt(f.body, 0, 0, 0, 0);
    }
    if (k === 2) restAhead(f.body, 0);
    else if (f.seats?.length) {
      seatInOrder(f, V.crew.filter((c) => !c.dead).map((c) => ({ role: c.role, e: { mass: 78, warm: true } })));
      restAhead(f.body, 0);
    }
  }
  if (W.step >= WARM_STEPS) {
    W.done = true;
    W.f = W.P = null;
    WARMED.add(W.key);
  }
}

/* ------------------------------------------------------------------ the step */

/** Every voyage one step (before the boats are stepped: sim/buoyancy.js stepFloats). */
export function stepVoyages(sim, dt) {
  const w = sim.world;
  // (a scene of its own: its voyage models' and spots' service, made the first time)
  if (!w.voyages && (w.voyageSpecs?.length || w.voyageSpots?.length)) attachVoyages(sim, makeVoyageService(withSeaRoutes(w.voyageSpecs ?? [], w)), null, [0, 0, 0]);
  const R = w.voyages;
  if (!R || !(dt > 0)) return;
  // (a place left, stepped as a neighbour near while another runs the voyages (main.js activateZone): not theirs
  // now. It took the service back at each of its steps and the place you are in took it again at the next: the
  // boats put on and taken off the water each time, 170 ms a step on the Fantasy isle; PLAN3 GF)
  if (R.idle) {
    // (a place stepped as a neighbour: the service's boats worked out ahead there too, one task a step, before they come into a place)
    if (R.svc && !R.svc.warmed) R.svc.warmed = !warmVoyages(R.svc);
    return;
  }
  const svc = R.svc;
  const t0 = now();
  if (svc.sim !== sim || svc.place !== R.place) attachVoyages(sim, svc, R.place, R.origin);
  if (!svc.box && !svc.voyages.length) return;
  svc.t += dt;
  svc.clock = clockHours(sim.weather);
  svc.tod = timeOf(sim).hour;
  for (const V of svc.voyages) stepVoyage(sim, svc, V, dt);
  stepLocals(sim, svc, dt);
  // the frigates on their routes' legs (src/world/transport/sea/ships.js)
  stepShipRoutes(sim, svc);
  heardUpTo(sim.world);
  // (its boats worked out ahead, one task a step while the step has room: WP-ISLEFRAMES)
  if (!svc.warmed && now() - t0 < (ISLE.warm.msUnder ?? 6)) svc.warmed = !warmVoyages(svc);
  const ms = now() - t0;
  const S = svc.stats;
  S.steps++;
  S.ms += ms;
  S.last = ms;
  S.max = Math.max(S.max * 0.999, ms);
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function stepVoyage(sim, svc, V, dt) {
  const t = svc.t;
  sim.world.voyageDt = dt;
  atBerth(V, sim);
  // the crew's dead are left where they fell; with nobody left the voyage is over
  for (const c of V.crew) if (c.e?.dead && !c.dead) {
    c.dead = true;
    c.aboard = false;
    if (c.e.boat) leaveSeat(c.e.boat, c.e);
  }
  if (V.crew.every((c) => c.dead)) {
    if (V.phase !== 'lost') note(svc, V, 'lost');
    V.phase = 'lost';
    if (V.f) row(V.f, 0, 0);
    return;
  }
  switch (V.phase) {
    case 'aboard': {
      for (const c of V.crew) if (!c.dead) c.aboard = true;
      sync(sim, svc, V);
      if (V.timetable && V.slot == null) keepTimetable(sim, svc, V);
      if (t < V.until) return;
      // (your passage booked: it waits at the stop till you are in the boat: src/story/crewTalk.js)
      if (holdForPassenger(svc, V)) return;
      depart(sim, svc, V);
      return;
    }
    case 'underway':
      underway(sim, svc, V, dt);
      return;
    case 'moored': {
      if (t < V.until) return;
      if (V.timetable) {
        // (a ferry: its crew aboard, its passengers off and on, then on by its timetable)
        V.phase = 'aboard';
        V.until = t + (V.route.stops[V.stop]?.stay ?? VOYAGE.wait);
        V.slot = null;
        return;
      }
      V.plan = planAshore(svc, V);
      V.phase = 'landing';
      V.until = t + VOYAGE.land;
      for (const c of V.crew) if (!c.dead) c.st = { task: 'land' };
      note(svc, V, 'landing', { plan: V.plan });
      sync(sim, svc, V);
      return;
    }
    case 'landing':
    case 'ashore':
    case 'muster':
    case 'boarding':
      ashorePhase(sim, svc, V, dt);
      return;
  }
}

/** At a stop on this water: held in its berth by its lines. */
function atBerth(V, sim) {
  const f = V.f;
  if (!f || V.fw !== sim.world || V.phase === 'underway') return;
  if (f.row) {
    f.row.goal = null;
    row(f, 0, 0);
  }
  holdBerth(f, sim.world.voyageDt ?? 0.05);
}

/** Off from the stop: the painter cast off, the next leg. */
function depart(sim, svc, V) {
  if (V.timetable && typeof V.slot === 'number') note(svc, V, 'timetable', { due: hhmm(V.slot), late: Math.round(Math.max(0, clockNow(sim, svc) - V.slot)) });
  V.slot = null;
  V.phase = 'underway';
  V.leg = V.stop % legCount(V.route);
  V.s = 0;
  V.cur = { leg: V.leg, i: 1 };
  const leg = legOf(V.route, V.leg);
  V.pos = leg.pts[0].slice();
  V.heading = pointAlong(leg, 0.5).heading;
  V.alarm = null;
  V.legT = svc.t;
  // (run up on a beach, bow to the land: backed off it first, then round and away)
  const from = V.route.stops[V.stop];
  V.backOff = from.kind === 'beach' ? { until: svc.t + 7, p: from.p.slice() } : null;
  if (V.f) {
    castOff(V.f);
    V.f.berth = null;
    // (its bow on the sand, its side against the stage: free to move off them till it is clear,
    // sim/buoyancy.js moveBoat f.jammed)
    V.f.jammed = true;
  }
  note(svc, V, 'depart', { to: V.route.stops[(V.stop + 1) % V.route.stops.length].name });
}

function underway(sim, svc, V, dt) {
  const leg = legOf(V.route, V.leg);
  const f = V.f;
  if (f && V.fw === sim.world && !f.body?.sunk) {
    // on the water here: the helmsman steers for the next mark
    const b = f.body;
    V.pos = toWorldXZ(svc, [b.X, b.Z]);
    V.heading = b.yaw;
    const wp = nextWaypoint(V.route, V.cur, V.pos);
    // (out of the place's box: back onto the leg's arithmetic, where it got to)
    if (!inBox(svc, V.pos, VOYAGE.edge) && !(wp.last && inBox(svc, wp.p, 0.5))) {
      V.s = sAlong(leg, V.pos);
      for (const c of V.crew) if (c.e) dropMan(c);
      dropFloat(V);
      return;
    }
    // backing off the beach (astern, straight out)
    if (V.backOff) {
      if (svc.t < V.backOff.until && Math.hypot(V.pos[0] - V.backOff.p[0], V.pos[1] - V.backOff.p[1]) < 3.2) {
        f.row.goal = null;
        if (f.motor && !underPower(f) && !f.body.swamped) startMotor(f);
        row(f, -0.85, 0);
        // (sliding off the sand: what its bow touches does not hold it, sim/buoyancy.js moveBoat)
        f.jammed = true;
        return;
      }
      V.backOff = null;
      V.stuck = null;
    }
    const lp = toLocal(svc, wp.p);
    const dist = Math.hypot(wp.p[0] - V.pos[0], wp.p[1] - V.pos[1]);
    // (its berth taken: it lies off, VOYAGE.waitOff m short of it, its helmsman holding it there)
    const endP = leg.pts[leg.pts.length - 1];
    if (Math.hypot(endP[0] - V.pos[0], endP[1] - V.pos[1]) < VOYAGE.waitOff + 4 && waitOff(svc, V)) {
      const hold = toLocal(svc, pointAlong(leg, Math.max(0, leg.length - VOYAGE.waitOff)).p);
      f.row.goal = { p: hold, radius: 3 };
      V.stuck = null;
      return;
    }
    if (wp.last && dist < wp.radius + 0.4) return arrive(sim, svc, V);
    // stuck (against a bank, a pile): back off a few strokes, then on
    const S = (V.stuck ??= { t: svc.t, x: b.X, z: b.Z, back: 0 });
    if (S.back > svc.t) {
      f.row.goal = null;
      row(f, -0.7, 0.4);
      // (its bow or its side against the bank: free to move off it till it is clear, as leaving a beach)
      f.jammed = true;
      return;
    }
    if (svc.t - S.t > VOYAGE.stuck) {
      if (Math.hypot(b.X - S.x, b.Z - S.z) < 0.5) {
        // (stuck within a few metres of its berth: aground on the beach, against the stage: there)
        if (wp.last && dist < 5.5) return arrive(sim, svc, V);
        S.back = svc.t + 3;
      }
      Object.assign(S, { t: svc.t, x: b.X, z: b.Z });
    }
    f.row.goal = { p: lp, radius: wp.radius };
    V.s = sAlong(leg, V.pos);
    return;
  }
  // not here: s along the leg at its cruising speed (a sailing boat's by the wind: offStageSpeed)
  V.s += offStageSpeed(svc, V) * dt;
  // (its berth taken by another boat: it lies off, VOYAGE.waitOff m short of it, till the berth is free)
  if (V.s > leg.length - VOYAGE.waitOff && waitOff(svc, V)) V.s = Math.min(V.s, Math.max(0, leg.length - VOYAGE.waitOff));
  const q = pointAlong(leg, V.s);
  V.pos = q.p;
  V.heading = q.heading;
  if (q.done) return arrive(sim, svc, V);
  // (come into the place's box: put on the water there)
  if (inBox(svc, V.pos, VOYAGE.inside)) {
    V.cur = { leg: V.leg, i: Math.max(1, q.i) };
    sync(sim, svc, V);
  }
}

/** Whether it must lie off (its next stop's berth taken): noted once each time. */
function waitOff(svc, V) {
  const next = V.route.stops[(V.stop + 1) % V.route.stops.length];
  const W = berthTaken(svc, V, next);
  if (W && !V.waiting) {
    V.waiting = W.id;
    note(svc, V, 'waitOff', { for: W.name });
    svc.sim?.world?.events?.push({ type: 'voyage', time: svc.sim.world.time ?? 0, name: `the ${V.name} lies off ${next.name}: the ${W.name} has its berth` });
  } else if (!W && V.waiting) {
    V.waiting = null;
    note(svc, V, 'berthFree');
  }
  return !!W;
}

/** A frigate's boat back at her side: its crew aboard her, the boat hoisted in; the voyage over. */
function partyHome(svc, V) {
  for (const c of V.crew) if (c.e) dropMan(c);
  if (V.f) dropFloat(V);
  V.phase = 'done';
  svc.voyages = svc.voyages.filter((q) => q !== V);
  if (V.party) V.party.done = true;
  note(svc, V, 'home');
  svc.sim?.world?.events?.push({ type: 'voyage', time: svc.sim.world.time ?? 0, name: `the ${V.name} back aboard` });
}

/**
 * A boat's speed along its leg off stage (m/s): rowed or motored at its cruising speed; a sailing
 * boat by the wind (the weather's: its speed and where it blows to, sim/weather.js): its speed
 * through the water on its heading's angle to the wind (a polar: nothing within 40° of it, close-
 * hauled at 45° ~0.55 of its best, a reach the best, running ~0.8), times the wind's strength
 * (its best at ~6 m/s and over, ~0.3 of it in a light air); to windward of its course it beats,
 * its way along the leg what it makes good close-hauled (× cos 45°); in a calm it is rowed at
 * a third of its cruise.
 */
export function offStageSpeed(svc, V) {
  if (V.kind !== 'sail') return V.cruise;
  const W = svc.sim?.weather ?? {};
  const U = W.windSpeed ?? 0;
  if (U < 0.8) return V.cruise * 0.33;
  const [ux, uz] = windHeading(W);
  // (its heading: x cos, z −sin; the wind from: −(ux, uz))
  const hx = Math.cos(V.heading ?? 0), hz = -Math.sin(V.heading ?? 0);
  const twa = Math.acos(clampN(-(hx * ux + hz * uz), -1, 1));
  const strength = clampN(0.3 + (0.7 * (U - 0.8)) / 5.2, 0.3, 1.15);
  const CLOSE = (45 * Math.PI) / 180;
  let f;
  if (twa < CLOSE) f = 0.55 * Math.cos(CLOSE) * Math.cos(twa); // (beating: made good along the leg)
  else if (twa < Math.PI / 2) f = 0.55 + 0.45 * ((twa - CLOSE) / (Math.PI / 2 - CLOSE));
  else f = 1 - 0.2 * ((twa - Math.PI / 2) / (Math.PI / 2));
  return Math.max(0.15, V.cruise * f * strength);
}
const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Its berth at a stop held by another voyage (alongside it, or its crew ashore from it): within 6 m of its berth. */
export function berthTaken(svc, V, stop) {
  for (const W of svc.voyages) {
    if (W === V || !['moored', 'landing', 'ashore', 'muster', 'boarding', 'aboard'].includes(W.phase)) continue;
    const at = W.route.stops[W.stop];
    if (at && Math.hypot(at.p[0] - stop.p[0], at.p[1] - stop.p[1]) < 6) return W;
  }
  return null;
}

/** At the next stop: made fast there. */
function arrive(sim, svc, V) {
  // (a frigate's boat back at her side: aboard, its voyage over)
  if (V.party && (V.stop + 1) % V.route.stops.length === 0) return partyHome(svc, V);
  V.stop = (V.stop + 1) % V.route.stops.length;
  V.phase = 'moored';
  V.until = svc.t + VOYAGE.moor;
  V.legs++;
  const at = V.route.stops[V.stop];
  V.pos = at.p.slice();
  V.heading = at.yaw;
  if (V.f) {
    const f = V.f;
    f.row.goal = null;
    row(f, 0, 0);
    if (f.motor) stopMotor(f);
    if (f.row) f.row.sheet = 1;
    moorAt(svc, f, at);
  }
  note(svc, V, 'arrive', { leg: V.leg, took: +(svc.t - (V.legT ?? svc.t)).toFixed(1) });
  passengerArrived(svc, V);
}

/** Ashore: on stage each man by his own AI; off stage the stay as a clock. */
function ashorePhase(sim, svc, V, dt) {
  const at = V.route.stops[V.stop];
  const here = stopHere(svc, at);
  const t = svc.t;
  sync(sim, svc, V);
  if (here) stepAshore(sim, svc, V, dt);
  else abstractAshore(svc, V, dt);
  const live = V.crew.filter((c) => !c.dead);
  if (V.phase === 'landing') {
    const done = here ? live.every((c) => c.st.task !== 'land') : t >= V.until;
    if (done) {
      V.phase = 'ashore';
      V.leaveAt = t + stayOf(svc, V, at);
      for (const c of live) c.aboard = false;
      note(svc, V, 'ashore', { plan: V.plan });
    }
  } else if (V.phase === 'ashore') {
    if (t >= V.leaveAt || V.alarm) {
      V.phase = 'muster';
      V.until = t + 25;
      note(svc, V, V.alarm ? 'alarm' : 'muster', V.alarm ? { why: V.alarm.why } : {});
    }
  } else if (V.phase === 'muster') {
    const done = here ? live.every((c) => c.st.task === 'waitBoat' || c.st.task === 'boarded') : t >= V.until && !campStillLit(svc, V);
    if (done) {
      V.phase = 'boarding';
      V.until = t + VOYAGE.board;
      for (const c of live) if (c.st.task === 'waitBoat') c.st = { task: 'board' };
    }
  } else if (V.phase === 'boarding') {
    const done = here ? live.every((c) => c.aboard) : t >= V.until;
    if (done) {
      for (const c of live) {
        c.aboard = true;
        c.st = {};
      }
      V.phase = 'aboard';
      V.until = t + (V.alarm ? 1 : VOYAGE.wait * 0.5);
      note(svc, V, 'boarded');
      sync(sim, svc, V);
    }
  }
}
function campStillLit(svc, V) {
  const C = V.camp;
  return !!C && C.lit && !C.out;
}
/** How long they stay: the stop's `stay`; a camp at night till the morning (the sky's clock running). */
function stayOf(svc, V, at) {
  let s = at.stay ?? 120;
  if (V.plan === 'camp' && svc.clock != null) {
    const h = svc.tod;
    if (h >= 20 || h < 6) s = Math.max(s, (((7 - h + 24) % 24) * 3600) / Math.max(1, rateOf(svc)));
  }
  return s;
}
function rateOf(svc) {
  const W = svc.sim?.weather;
  return W?.clock === 'running' ? Math.max(1, W.timeSpeed ?? 60) : 1;
}

/* ------------------------------------------------------------------ a ferry's timetable */

/** A voyage's timetable kept clean (world/transport/routes/schedule.js), or null. */
function timetableOf(T) {
  if (!T) return null;
  const schedules = (Array.isArray(T) ? T : T.schedules ?? []).map(normalizeSchedule).filter(Boolean);
  if (!schedules.length) return null;
  // (firstWeekday null: the calendar's for the world's year, WP-TR2; ends: the stops it keeps to the timetable at (none
  // given: its first); group: the boats that share its departures (a ferry line's), each slot taken by one of them)
  const ends = Array.isArray(T.ends) ? T.ends.filter((k) => Number.isInteger(k) && k >= 0) : null;
  return { schedules, firstWeekday: Number.isInteger(T.firstWeekday) ? T.firstWeekday : null, ...(ends?.length ? { ends } : {}), ...(T.group ? { group: String(T.group) } : {}) };
}
/** The clock (s since the year's first midnight): the sky's while it runs; a fixed one goes on with the service's own seconds. */
function clockNow(sim, svc) {
  const W = sim?.weather;
  if (W?.clock === 'running' && Number.isFinite(W.time)) return yearSeconds(W);
  svc.clock0 ??= (yearSeconds(W) ?? 8 * 3600) - svc.t;
  return svc.clock0 + svc.t;
}
/** The next departure from clock t by a timetable (today's or tomorrow's), or null (year: the world's, for its first weekday by the calendar). */
export function nextDeparture(T, t, year = 2026) {
  const d = Math.floor(t / DAY);
  const fw = firstWeekdayOf(T, year);
  for (let dd = d - 1; dd <= d + 7; dd++) {
    for (const tau of departureTimes(T.schedules, dayKindOf(dd * DAY + 1, fw))) if (dd * DAY + tau >= t) return dd * DAY + tau;
  }
  return null;
}
/**
 * At its first stop a ferry waits for its next departure (keepToTime: its time, or its least wait when late); at the
 * others it leaves when its dwell is over. Its wait in the service's seconds (the clock may run faster: rateOf).
 */
function keepTimetable(sim, svc, V) {
  const now = clockNow(sim, svc);
  const T = V.timetable;
  if (!(T.ends ?? [V.home]).includes(V.stop)) {
    V.slot = false;
    return;
  }
  const year = sim?.weather?.year ?? 2026;
  // (a line's boat in late takes the slot it missed when no other of them has, up to seaStops.json `late` s after it and
  // not before the voyages began: it leaves as soon as it can, as a late train does (the boards show it late, WP-SEASTOP:
  // world/transport/routes/voyageLine.js); a lone ferry's next within the minute)
  const begun = (svc.clockStart ??= now);
  let due = nextDeparture(T, T.group ? Math.min(now - 60, Math.max(now - SEA_STOPS.late, begun)) : now - 60, year);
  // (a line's boats share its departures: a slot another of them has taken at this stop is not this one's, WP-TR2)
  const claims = T.group ? (svc.claims ??= new Set()) : null;
  for (let k = 0; claims && due != null && claims.has(`${T.group}|${V.stop}|${due}`) && k < 500; k++) due = nextDeparture(T, due + 1, year);
  if (due == null) return;
  claims?.add(`${T.group}|${V.stop}|${due}`);
  V.slot = due;
  const leave = keepToTime(due, now, 0);
  V.until = Math.max(V.until, svc.t + (leave - now) / (sim?.weather?.clock === 'running' ? rateOf(svc) : 1));
}

/** A boat's world-frame helpers for ashore.js. */
export const voyageFrame = { toLocal, toWorldXZ, inBox, campOf, tavernOf };

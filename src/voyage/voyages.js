import { makeRoute, planRoute, nextWaypoint, pointAlong, sAlong, legOf, legCount, voxelDepth } from './route.js';
import { placeRowBoat, BOAT_PRESETS } from '../models/rowBoat.js';
import { boardSeat, leaveSeat, makeFast, castOff, row, stopMotor, startMotor, underPower } from '../sim/boats.js';
import { initFloat, floatOwns } from '../sim/buoyancy.js';
import { MATERIALS } from '../sim/materials.js';
import { clockHours } from '../ai/patrol.js';
import { LANDS } from '../models/fantasyIsland.js';
import { seamanOutfit } from './dress.js';
import { stepShipRoutes } from './ships.js';
import { planAshore, stepAshore, stepLocals, placeAshore, abstractAshore, campOf, tavernOf, heardUpTo, CREW_KIT } from './ashore.js';

/**
 * Boats on voyages (PLAN3 BK): a boat and its crew go round a route (src/voyage/route.js) from
 * harbour to harbour (a village's landing stage, an island's pier, a beach); at each the crew goes
 * ashore and either makes camp or goes to the tavern (src/voyage/ashore.js), then they come back,
 * board and sail on to the next.
 *
 * One service for a world of places (as the railway's: src/rail/trains.js), stepped by whichever
 * place is the one running (only the place you are in is simulated: main.js activateZone);
 * attached to each place's simulation as it runs (world.voyages = { svc, place, origin, box }).
 * Level of detail:
 *  - on stage (in the place that runs: the boat's position in its box, the crew at a stop of it):
 *    the boat is a float of that world (models/rowBoat.js; sim/buoyancy.js: Archimedes on the
 *    waves; sim/boats.js: its helmsman rows, motors or sails it for each mark of the leg in turn,
 *    rowToward / sailToward), its crew real people of that world (world.enemies: they walk its
 *    voxels by the guards' paths, ai/enemies.js; they feel heat and flee fire, they run back to
 *    the boat from a fight; src/voyage/ashore.js), the camp's fire real fire (lit in its woodpile,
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
 *                           crew: [{ name, role, cloth, looks }], start (stop index), wait (s) }]
 *   attachVoyages(sim, svc, place, origin)   the service in that place's simulation
 *   stepVoyages(sim, dt)                     (sim/simulation.js, each step, while world.voyages is there)
 *   voyageLog(V)                             what it did: [{ t, what, stop }] (the tests)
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
};

let WATER = null;
const waterMats = () => (WATER ??= new Set(MATERIALS.map((m, i) => (m.fluidity >= 0.95 ? i : -1)).filter((i) => i >= 0)));

/* ------------------------------------------------------------------ the service */

export function makeVoyageService(specs = [], { depthAt = null, level = 0, ships = [] } = {}) {
  const svc = { voyages: [], ships: ships.map((r) => ({ ...r })), t: 0, place: null, origin: [0, 0, 0], box: null, depthAt, level, stats: { steps: 0, ms: 0, max: 0, last: 0 }, seq: 0 };
  specs.forEach((s, k) => svc.voyages.push(makeVoyage(svc, s, k)));
  return svc;
}

function makeVoyage(svc, s, k) {
  const route = s.route?.stops?.[0]?.p ? (s.route.legs?.length ? s.route : makeRoute(s.route)) : makeRoute({ name: s.name, stops: s.stops ?? [], keepOff: s.keepOff ?? [] });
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
    planned: false,
  };
  return V;
}

/**
 * The service of a world of places with voyages (scene.voyages, its land scene.voyageLand: the
 * depths its routes are planned over, models/fantasyIsland.js LANDS): one for the scene, kept
 * while it is loaded (resetSceneVoyages: a restart).
 */
const SCENE_SVC = new WeakMap();
export function sceneVoyages(scene) {
  const key = scene.voyages;
  let svc = SCENE_SVC.get(key);
  if (!svc) {
    const L = LANDS[scene.voyageLand];
    svc = makeVoyageService(key, { depthAt: L ? (x, z) => -L.drawn(x, z) : null, ships: scene.shipRoutes ?? [] });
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
  planRoute(V.route, depthAt ?? (() => 5), { depth: Math.max(0.45, (V.boat.depth ?? 0.6) * 0.6 + 0.2) });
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

/** The boat on this world's water (a float of models/rowBoat.js, its voxels none: it is the voyage's). */
function putFloat(sim, svc, V) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  const underway = V.phase === 'underway';
  const p = underway ? V.pos : at.p;
  const yaw = underway ? V.heading : at.yaw;
  const lp = toLocal(svc, p);
  const level = w.sea?.level ?? svc.level - svc.origin[1];
  const built = placeRowBoat({ ...V.boat, label: V.boat.label ?? V.name, moored: false }, [0, 0, 0], w.h, 0).floats[0];
  const f = { ...built, at: [lp[0], level, lp[1]], yaw, owner: -1, voxels: [], own: [], physics: 'legacy', voyage: V.id, label: V.boat.label ?? V.name };
  (w.floats ??= []).push(f);
  w.floatsVersion = (w.floatsVersion ?? 0) + 1;
  initFloat(sim, f);
  if (!f.water) {
    // (no water under it in this world: it is not put there)
    w.floats.splice(w.floats.indexOf(f), 1);
    return;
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
function dropFloat(V) {
  const f = V.f, w = V.fw;
  if (f && w?.floats) {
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

/** A crewman as a person of this world (a civilian: nobody's enemy; his own AI, src/voyage/ashore.js). */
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
  const aboard = V.crew.filter((c) => c.aboard && c.e && !c.e.dead);
  // (the skipper, else the first: in the drive seat)
  const drive = f.seats.findIndex((s) => s.drive || s.role === 'rower' || s.role === 'helm');
  const order = [...aboard].sort((a, b) => (a.role === 'skipper' ? -1 : b.role === 'skipper' ? 1 : 0));
  for (const c of order) if (c.e.boat !== f) boardSeat(f, c.e, c === order[0] && drive >= 0 && !f.seats[drive].who ? drive : undefined);
}

/* ------------------------------------------------------------------ the step */

/** Every voyage one step (before the boats are stepped: sim/buoyancy.js stepFloats). */
export function stepVoyages(sim, dt) {
  const w = sim.world;
  // (a scene of its own: its voyage models' and spots' service, made the first time)
  if (!w.voyages && (w.voyageSpecs?.length || w.voyageSpots?.length)) attachVoyages(sim, makeVoyageService(w.voyageSpecs ?? []), null, [0, 0, 0]);
  const R = w.voyages;
  if (!R || !(dt > 0)) return;
  const svc = R.svc;
  const t0 = now();
  if (svc.sim !== sim || svc.place !== R.place) attachVoyages(sim, svc, R.place, R.origin);
  if (!svc.box && !svc.voyages.length) return;
  svc.t += dt;
  svc.clock = clockHours(sim.weather);
  svc.tod = timeOfDay(sim.weather);
  for (const V of svc.voyages) stepVoyage(sim, svc, V, dt);
  stepLocals(sim, svc, dt);
  // the frigates on their routes' legs (src/voyage/ships.js)
  stepShipRoutes(sim, svc);
  heardUpTo(sim.world);
  const ms = now() - t0;
  const S = svc.stats;
  S.steps++;
  S.ms += ms;
  S.last = ms;
  S.max = Math.max(S.max * 0.999, ms);
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The time of day (hours): the sky's clock, running or set. */
function timeOfDay(W) {
  const c = clockHours(W);
  if (c != null) return ((c % 24) + 24) % 24;
  return Number.isFinite(W?.time) ? W.time : 12;
}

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
      if (t < V.until) return;
      depart(sim, svc, V);
      return;
    }
    case 'underway':
      underway(sim, svc, V, dt);
      return;
    case 'moored': {
      if (t < V.until) return;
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
    if (wp.last && dist < wp.radius + 0.4) return arrive(sim, svc, V);
    // stuck (against a bank, a pile): back off a few strokes, then on
    const S = (V.stuck ??= { t: svc.t, x: b.X, z: b.Z, back: 0 });
    if (S.back > svc.t) {
      f.row.goal = null;
      row(f, -0.7, 0.4);
      return;
    }
    if (svc.t - S.t > VOYAGE.stuck) {
      if (Math.hypot(b.X - S.x, b.Z - S.z) < 0.5) {
        // (stuck within a few metres of its berth: aground on the beach, against the stage: there)
        if (wp.last && dist < 4.5) return arrive(sim, svc, V);
        S.back = svc.t + 3;
      }
      Object.assign(S, { t: svc.t, x: b.X, z: b.Z });
    }
    f.row.goal = { p: lp, radius: wp.radius };
    V.s = sAlong(leg, V.pos);
    return;
  }
  // not here: s along the leg at its cruising speed
  V.s += V.cruise * dt;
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

/** At the next stop: made fast there. */
function arrive(sim, svc, V) {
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

/** A boat's world-frame helpers for ashore.js. */
export const voyageFrame = { toLocal, toWorldXZ, inBox, campOf, tavernOf };

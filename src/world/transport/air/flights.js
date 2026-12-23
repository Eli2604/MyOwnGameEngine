/**
 * Flights on the service (FEAT-238 RT5; no three.js, no DOM): a line of mode 'air' (world/transport/routes/schedule.js)
 * between airports (stops of kind 'airport' on an air route, world/transport/routes/routes.js; their layout air/layout.js) is
 * run by the one service (world/transport/routes/service.js) like every other line — its timetable, its keeping to time, its
 * passengers boarding and leaving at the gates — and these hooks give its vehicle the phases of a flight
 * (air/flightPhases.js) and keep one aircraft on a runway at a time (air/runwayScheduler.js):
 *
 *   airLeg(svc, a, b, line)    a leg between two airports: { from, to, path, len, run, air } (run: its scheduled time,
 *                              the plan's gate to gate with the service's recovery, rounded up)
 *   parkAt(svc, v, stationId)  a vehicle put at a free gate of an airport (a new one, or one in)
 *   startFlight(svc, v)        off its gate at its time: the pushback and taxi out planned, the take-off booked
 *   stepFlight(svc, v, h)      on through its plan; the next stage planned as it gets to it (the take-off when at the
 *                              holding point, the landing at the top of descent: a hold or a go-around when the
 *                              runway is busy, the gate when it is off the runway) → true when it is in at its gate
 *   airState(svc)              svc.air: { airports: Map id → layout, runways (the scheduler), gates: Map id → Map gate → vehicle }
 *
 * A vehicle under way has `v.fl = { ctx, legs, stage, tEnd, offset, … }`: its plan in plan time (the clock less the
 * time it was held: holdVehicle), and its pose each step: v.x, v.z, v.y, v.heading, v.pitch, v.airPhase, v.ground.
 */
import { airportLayout } from './layout.js';
import { aircraftOf, AIR_RULES } from './aircraft.js';
import { RunwayScheduler } from './runwayScheduler.js';
import { departureGround, departureAir, arrival, taxiIn, planFlight, poseAt } from './flightPhases.js';
import { polyline, pointAt } from '../routes/routes.js';

const R = AIR_RULES;

export function airState(svc) {
  return (svc.air ??= {
    airports: new Map(),
    runways: new RunwayScheduler({ separationS: R.runway.separation, maxHoldS: R.runway.maxHold, goAroundS: R.runway.goAround }),
    gates: new Map(),
  });
}

/** An airport's layout (made once a service). */
function airportOf(svc, id) {
  const A = airState(svc);
  if (A.airports.has(id)) return A.airports.get(id);
  const S = svc.stations.get(id);
  if (!S) return null;
  const L = airportLayout(S.stop, S.route);
  A.airports.set(id, L);
  return L;
}

/** The air route's points strictly between two stations on it (none when they are on two routes). */
function between(a, b) {
  if (a.route !== b.route) return [];
  const { pts, cum } = polyline(a.route);
  const out = [];
  if (b.s >= a.s) for (let i = 0; i < pts.length; i++) (cum[i] > a.s + 1 && cum[i] < b.s - 1) && out.push(pts[i].slice());
  else for (let i = pts.length - 1; i >= 0; i--) (cum[i] < a.s - 1 && cum[i] > b.s + 1) && out.push(pts[i].slice());
  return out;
}

const ctxOf = (svc, line, a, b) => {
  const from = airportOf(svc, a.id), to = airportOf(svc, b.id);
  const route = a.route === b.route ? a.route : a.route;
  return { A: aircraftOf(line.vehicle.kind), from, to, route: between(a, b), cruiseAlt: route?.altitude || 900, rules: R };
};

export function airLeg(svc, a, b, line, { recovery = 0.06, round = 30 } = {}) {
  const air = ctxOf(svc, line, a, b);
  const P = planFlight({ from: air.from, to: air.to, gateFrom: air.from.gates[0].id, gateTo: air.to.gates[0].id, depart: 0, route: air.route, cruiseAlt: air.cruiseAlt }, air.A, { rules: R });
  const run = Math.max(round, Math.ceil((P.arriveAt * (1 + recovery)) / round) * round);
  const points = [[a.x, a.z], ...air.route, [b.x, b.z]];
  const path = { points };
  return { from: a.id, to: b.id, path, len: polyline(path).length, run, air, nominal: P.arriveAt };
}

/** The gates of an airport: Map gateId → vehicle id (or null). */
function gatesAt(svc, id) {
  const A = airState(svc);
  let G = A.gates.get(id);
  if (!G) {
    G = new Map();
    for (const g of airportOf(svc, id)?.gates ?? []) G.set(g.id, null);
    A.gates.set(id, G);
  }
  return G;
}
const freeGate = (svc, id) => {
  for (const [g, who] of gatesAt(svc, id)) if (!who) return g;
  return null;
};

/** The vehicle at a gate of airport stationId (a free one; none free: the first, sharing it). */
export function parkAt(svc, v, stationId, gateId = null) {
  const AP = airportOf(svc, stationId);
  if (!AP) return;
  const G = gatesAt(svc, stationId);
  const g = gateId ?? freeGate(svc, stationId) ?? AP.gates[0].id;
  G.set(g, v.id);
  const gate = AP.gates.find((q) => q.id === g);
  Object.assign(v, { gate: g, gateAt: stationId, x: gate.at[0], z: gate.at[1], y: AP.elev, heading: gate.heading, pitch: 0, airPhase: 'gate', ground: true, air: true });
}

function freeTheGate(svc, v) {
  if (v.gateAt == null) return;
  const G = gatesAt(svc, v.gateAt);
  if (G.get(v.gate) === v.id) G.set(v.gate, null);
  v.gateAt = null;
}

/** Off its gate: its pushback and taxi out planned, the take-off booked for when it gets to the holding point. */
export function startFlight(svc, v) {
  const leg = v.leg;
  const ctx = leg.air;
  const t = svc.t;
  if (v.gateAt !== leg.from) parkAt(svc, v, leg.from);
  const G = departureGround(ctx, v.gate, t);
  freeTheGate(svc, v);
  const fl = { ctx, legs: G.legs.slice(), stage: 'ground', tEnd: G.t, offset: 0, use: G.use, gate: G.gate, booking: null };
  if (!ctx.A.vtol) {
    // (its take-off booked now, for when it is at the holding point: the others see the runway taken)
    const D = departureAir(ctx, G.use, G.t, 0, G.gate);
    fl.booking = svc.air.runways.request(G.use.id, { flight: v.id, kind: 'takeoff', wantT: G.t, durationS: D.takeoff[1] - D.takeoff[0] + R.runway.clear });
  }
  v.fl = fl;
  svc.air.runways.prune?.(t - 3600);
  pose(v, t);
}

function pose(v, t) {
  const P = poseAt({ legs: v.fl.legs }, t - v.fl.offset);
  v.x = P.pos[0];
  v.y = P.pos[1];
  v.z = P.pos[2];
  v.heading = P.heading;
  v.pitch = P.pitch;
  v.v = P.speed;
  v.airPhase = P.phase === 'arrived' && v.fl.stage !== 'in' ? v.fl.legs[v.fl.legs.length - 1].phase : P.phase;
  v.ground = P.ground;
}

const logAir = (svc, v, what, extra = {}) => svc.log.push({ t: svc.t, what, line: v.L.line.id, vehicle: v.id, station: v.leg?.to ?? null, trip: v.trip?.id, flight: true, ...extra });

/** On through its plan; its next stage planned when it gets to it. → true when it is in at its gate. */
export function stepFlight(svc, v, h) {
  const fl = v.fl;
  const t = svc.t;
  // (held where it is: its plan later by as long)
  if (v.holdUntil > t) fl.offset += h;
  const now = t - fl.offset;
  const ctx = fl.ctx;
  for (let guard = 0; guard < 6 && now >= fl.tEnd; guard++) {
    if (fl.stage === 'ground') {
      // at the holding point: the take-off as booked, or booked again when it is late for it
      let hold = 0;
      const at = fl.tEnd + fl.offset;
      if (fl.booking) {
        if (fl.booking.start < at - 1) {
          svc.air.runways.release(v.id);
          const D0 = departureAir(ctx, fl.use, fl.tEnd, 0, fl.gate);
          fl.booking = svc.air.runways.request(fl.use.id, { flight: v.id, kind: 'takeoff', wantT: at, durationS: D0.takeoff[1] - D0.takeoff[0] + R.runway.clear });
        }
        hold = Math.max(0, fl.booking.start - at);
        if (hold > 1) logAir(svc, v, 'holdShort', { station: v.leg.from, runway: fl.use.id, held: Math.round(hold) });
      }
      const D = departureAir(ctx, fl.use, fl.tEnd, hold, fl.gate);
      fl.legs.push(...D.legs);
      fl.descent = D.descent;
      fl.stage = 'enroute';
      fl.tEnd = D.t;
      logAir(svc, v, 'takeoff', { station: v.leg.from, runway: fl.use?.id ?? null, at: fl.offset + D.takeoff[0], roll: fl.offset + D.takeoff[1] });
    } else if (fl.stage === 'enroute') {
      // at the top of descent: the landing asked for; a hold at the fix, or a go-around when it would wait too long
      let o = { descent: fl.descent };
      if (!ctx.A.vtol) {
        const R0 = arrival(ctx, fl.tEnd, o);
        const want = R0.touchdown + fl.offset - R.runway.clear;
        const B = svc.air.runways.request(R0.use.id, { flight: v.id, kind: 'landing', wantT: want, durationS: R0.t - R0.touchdown + 2 * R.runway.clear });
        fl.landing = B;
        if (B.goAround) {
          o = { ...o, goArounds: B.goArounds, approachAt: B.start + R.runway.clear - fl.offset };
          logAir(svc, v, 'goAround', { runway: R0.use.id, goArounds: B.goArounds, late: Math.round(B.heldS) });
        } else if (B.heldS > 1) {
          o = { ...o, holdS: B.heldS };
          logAir(svc, v, 'holding', { runway: R0.use.id, held: Math.round(B.heldS) });
        }
      }
      const A = arrival(ctx, fl.tEnd, o);
      fl.legs.push(...A.legs);
      fl.arrival = A;
      fl.stage = 'landing';
      fl.tEnd = A.t;
    } else if (fl.stage === 'landing') {
      // off the runway: to a free gate (none free: it waits on the taxiway)
      const to = v.leg.to;
      const g = freeGate(svc, to);
      if (!g) {
        const p = fl.legs[fl.legs.length - 1].points.at(-1);
        fl.legs.push({ phase: 'hold', t0: fl.tEnd, t1: fl.tEnd + 30, points: [p.slice(), p.slice()], len: 0, speed: 0, heading: v.heading });
        fl.tEnd += 30;
        continue;
      }
      gatesAt(svc, to).set(g, v.id);
      v.gate = g;
      v.gateAt = to;
      const I = taxiIn(ctx, fl.tEnd, fl.arrival, g);
      fl.legs.push(...I.legs);
      fl.stage = 'taxiIn';
      fl.tEnd = I.t;
      logAir(svc, v, 'landed', { runway: fl.arrival.use?.id ?? null, gate: g });
    } else if (fl.stage === 'taxiIn') {
      fl.stage = 'in';
      pose(v, t);
      v.airPhase = 'gate';
      v.fl = null;
      return true;
    } else break;
  }
  pose(v, t);
  return false;
}

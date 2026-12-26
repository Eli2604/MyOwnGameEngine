/**
 * A flight through its phases (FEAT-238 RT5; no three.js, no DOM): from its gate to the gate at the other airport —
 * pushback, taxi out along the taxiways to the runway's holding point, (holding short while the runway is busy), line
 * up, the take-off roll and climb-out, cruise along its air route, descent to the approach fix, (holding at the fix, or
 * a go-around when the landing would wait too long), the approach, the landing roll, taxi in to a free gate. A
 * helicopter (its aircraft `vtol`) goes straight up from its pad and down onto the other, no runway, no taxiing.
 *
 * A plan is a list of legs, contiguous in time and place, each a polyline of [x, y, z] points flown at one speed, or
 * from a speed at one acceleration (the take-off and landing rolls):
 *   leg = { phase, t0, t1, points, len, v0?, a?, speed?, heading? (when it does not move along: a hold, a vertical) }
 * The service (air/flights.js) builds a flight's plan in stages as it flies (the runway's bookings are asked for when
 * the flight gets to them); planFlight builds it whole with given holds (the tests, a flight's scheduled time).
 *
 *   PHASES                       the phases in their order
 *   GROUND                       the phases on the ground (drawn on it)
 *   approachFix(ctx)             { use, fix: [x, y, z] } where the approach of the flight's landing begins
 *   departureGround(ctx, gate, t)     the pushback and the taxi out: { legs, t, use (the take-off runway and its way) }
 *   departureAir(ctx, use, t, holdS)  hold?, line up, take-off, climb, cruise: { legs, t, descent (the leg to fly next),
 *                                      takeoff: [t0, t1] (the runway held), liftoff }
 *   arrival(ctx, t, { descent, holdS, goArounds, approachAt })   descent, holding?, approach, go-arounds?, landing:
 *                                      { legs, t, stop (where the roll ends), touchdown }
 *   taxiIn(ctx, t, from, gate)   from the end of the landing roll to the gate: { legs, t }
 *   planFlight(flight, aircraft, opts)  { legs, arriveAt, takeoff, touchdown } (opts.endOf: ctx.endOf)
 *   poseAt(plan, t)              { phase, pos: [x, y, z], heading (atan2(dz, dx), as the routes'), pitch, speed, ground }
 *   runwayUse(rw, way)           a runway used one way (a flight carried into another place's frame takes its runway
 *                                there: world/transport/routes/carryService.js)
 *
 * ctx = { A (air/aircraft.js aircraftOf), from, to (air/layout.js airportLayout), route: [[x, z], …] (the air route's
 *         points between them), cruiseAlt (m), rules (src/files/rules/airports.json),
 *         endOf (optional: AP → { id, way }, the runway end the airport has in use, the wind's: air/windRunway.js;
 *         none, or null for an airport: each flight takes off toward its way and lands from it) }
 * A take-off into the wind away from its way turns out to its side after 2 km; an arrival from ahead of the end in use
 * flies a downwind leg beside the runway to the fix; one whose end changed while it flew rounds to the new fix (the
 * phase 'circuit').
 */
import { shortestPath } from './taxiPath.js';
import { polylineLength, pointAtDistance } from './polyline.js';
import { verticalProfile } from './profile.js';
import { holdingCircle } from './holding.js';

export const PHASES = ['pushback', 'taxiOut', 'hold', 'lineUp', 'takeoff', 'climb', 'cruise', 'descent', 'circuit', 'holding', 'approach', 'goAround', 'landing', 'taxiIn', 'arrived'];
export const GROUND = new Set(['gate', 'pushback', 'taxiOut', 'hold', 'lineUp', 'takeoff', 'landing', 'taxiIn', 'arrived']);

const P3 = (xz, y) => [xz[0], y, xz[1]];
const add = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

/** A leg flown at one speed (len / speed s long). */
function legAt(phase, t0, points, speed, extra = {}) {
  const len = polylineLength(points);
  const dur = speed > 0 ? len / speed : 0;
  return { phase, t0, t1: t0 + dur, points, len, speed: dur > 0 ? len / dur : 0, ...extra };
}
/** A leg of a given time (its speed what it takes). */
function legFor(phase, t0, points, dur, extra = {}) {
  const len = polylineLength(points);
  return { phase, t0, t1: t0 + Math.max(0, dur), points, len, speed: dur > 0 ? len / dur : 0, ...extra };
}
/** Standing at a point for dur s. */
const waitAt = (phase, t0, p, dur, heading) => ({ phase, t0, t1: t0 + Math.max(0, dur), points: [p.slice(), p.slice()], len: 0, speed: 0, heading });

/** The taxi graph's way from node a to node b as points at the field's height (throws when there is none). */
function taxiWay(AP, a, b) {
  const ids = shortestPath(AP.taxi, a, b);
  if (!ids) throw new Error(`${AP.name ?? AP.id}: no taxiway from ${a} to ${b}`);
  return ids.map((id) => P3(AP.taxi.nodes[id], AP.elev));
}
/** Points joined, a repeated point dropped. */
function join(...lists) {
  const out = [];
  for (const L of lists) for (const p of L) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-9) out.push(p);
  }
  return out;
}

/**
 * A runway used one way: { rw, id, from (its threshold), to (its far end), dir, hold (the holding point's node at its
 * threshold), exits: [{ node, u (m from the threshold) }] in that way }. way: +1 from its start, −1 from its end.
 */
export function runwayUse(rw, way) {
  const from = way > 0 ? rw.start : rw.end, to = way > 0 ? rw.end : rw.start;
  const dir = way > 0 ? rw.dir.slice() : [-rw.dir[0], -rw.dir[1]];
  const exits = rw.exits.map((e) => ({ node: e.node, u: way > 0 ? e.u : rw.length - e.u })).sort((a, b) => a.u - b.u);
  return { rw, id: rw.id, way, from, to, dir, hold: way > 0 ? rw.ends.start : rw.ends.end, exits };
}
/** The end the airport has in use (the wind's choice, ctx.endOf: air/windRunway.js), or null (each flight its own way). */
function activeUse(ctx, AP) {
  const e = ctx?.endOf?.(AP);
  const rw = e && AP.runways.find((r) => r.id === e.id);
  return rw ? runwayUse(rw, e.way) : null;
}
/** The take-off: the end in use, else the runway and way that point most toward `target` ([x, z]). */
function takeoffUse(AP, target, ctx = null) {
  const on = activeUse(ctx, AP);
  if (on) return on;
  let best = null, score = -Infinity;
  for (const rw of AP.runways) for (const way of [1, -1]) {
    const U = runwayUse(rw, way);
    const s = dot(U.dir, sub(target, U.from));
    if (s > score) (score = s), (best = U);
  }
  if (!best) throw new Error(`${AP.name ?? AP.id}: no runway`);
  return best;
}
/** The landing: the end in use, else the runway and way whose approach comes from the side of `from` ([x, z]). */
function landingUse(AP, from, ctx = null) {
  const on = activeUse(ctx, AP);
  if (on) return on;
  let best = null, score = -Infinity;
  for (const rw of AP.runways) for (const way of [1, -1]) {
    const U = runwayUse(rw, way);
    const s = -dot(U.dir, sub(from, U.from));
    if (s > score) (score = s), (best = U);
  }
  if (!best) throw new Error(`${AP.name ?? AP.id}: no runway`);
  return best;
}

const gateOf = (AP, id) => {
  const g = AP.gates.find((q) => q.id === id) ?? (id == null ? AP.gates[0] : null);
  if (!g) throw new Error(`${AP.name ?? AP.id}: no gate ${id}`);
  return g;
};

/** The approach's fix and the landing's runway use (from the side the flight comes in from). */
export function approachFix(ctx) {
  const { to, rules } = ctx;
  const inFrom = ctx.route?.length ? ctx.route[ctx.route.length - 1] : ctx.from.place;
  if (ctx.A.vtol) return { use: null, fix: null, inFrom };
  const U = landingUse(to, inFrom, ctx);
  const fix = add(U.from, U.dir, -rules.approach.fixDistance);
  return { use: U, fix: P3(fix, to.elev + rules.approach.fixHeight), inFrom };
}

/** Pushback and taxi out to the take-off runway's holding point. */
export function departureGround(ctx, gateId, t) {
  const { A, from } = ctx;
  const g = gateOf(from, gateId);
  const target = ctx.route?.length ? ctx.route[0] : ctx.to.place;
  if (A.vtol) return { legs: [], t, use: null, gate: g, target };
  const U = takeoffUse(from, target, ctx);
  const legs = [];
  const at = P3(g.at, from.elev), back = P3(g.pushTo, from.elev);
  legs.push(legAt('pushback', t, [at, back], A.pushback, { reverse: true }));
  const way = join([back], taxiWay(from, g.node, U.hold));
  legs.push(legAt('taxiOut', legs[0].t1, way, A.taxi));
  return { legs, t: legs[1].t1, use: U, gate: g, target };
}

/** Holding short (holdS), lining up, the take-off roll, the climb and the cruise to the top of descent. */
export function departureAir(ctx, U, t, holdS = 0, gate = null) {
  const { A, from, to } = ctx;
  const legs = [];
  const AF = approachFix(ctx);
  let liftoff, dir, y0, takeoff;
  if (A.vtol) {
    const g = gate ?? from.gates[0];
    const pad = P3(g.at, from.elev);
    if (holdS > 0) legs.push(waitAt('hold', t, pad, holdS, g.heading));
    const t0 = legs.length ? legs[0].t1 : t;
    const up = [pad, P3(g.at, from.elev + A.departAlt)];
    legs.push(legAt('takeoff', t0, up, A.climbRate, { heading: g.heading }));
    liftoff = g.at;
    y0 = from.elev + A.departAlt;
    takeoff = [t0, legs[legs.length - 1].t1];
  } else {
    const hp = P3(from.taxi.nodes[U.hold], from.elev);
    if (holdS > 0) legs.push(waitAt('hold', t, hp, holdS, Math.atan2(U.from[1] - hp[2], U.from[0] - hp[0])));
    const t0 = legs.length ? legs[legs.length - 1].t1 : t;
    legs.push(legAt('lineUp', t0, [hp, P3(U.from, from.elev)], A.taxi / 2));
    const roll = (A.rotate * A.rotate) / (2 * A.takeoffAccel);
    liftoff = add(U.from, U.dir, roll);
    const tl = legs[legs.length - 1].t1;
    legs.push({ phase: 'takeoff', t0: tl, t1: tl + A.rotate / A.takeoffAccel, points: [P3(U.from, from.elev), P3(liftoff, from.elev)], len: roll, v0: 0, a: A.takeoffAccel });
    takeoff = [t0, legs[legs.length - 1].t1];
    dir = U.dir;
    y0 = from.elev;
  }
  // the way: straight out 2 km (a plane), the route's points, the fix (a helicopter: over its pad at the other end)
  const end = A.vtol ? (ctx.gateTo ?? to.gates[0]).at : [AF.fix[0], AF.fix[2]];
  const y1 = A.vtol ? to.elev + A.departAlt : AF.fix[1];
  const xz = [liftoff];
  if (!A.vtol) {
    xz.push(add(liftoff, dir, 2000));
    // (off into the wind, away from its way: a climbing turn out to the side its way is on, then round to it)
    const next = ctx.route?.[0] ?? end;
    const to2 = sub(next, liftoff);
    if (dot(dir, to2) < 0) {
      const right = [-dir[1], dir[0]];
      const side = Math.sign(dot(right, to2)) || 1;
      xz.push(add(add(liftoff, dir, 4000), right, side * 2500), add(liftoff, right, side * 4500));
    }
  }
  for (const p of ctx.route ?? []) xz.push(p);
  if (!A.vtol) xz.push(...downwind(AF.use, xz[xz.length - 1], ctx.rules));
  xz.push(end);
  const flat = join(xz.map((p) => [p[0], 0, p[1]]));
  const total = polylineLength(flat);
  const descSpeed = (A.cruise + A.approach) / 2;
  const prof = verticalProfile(total, y0, Math.max(ctx.cruiseAlt, y0, y1), y1, A.climbRate / A.climbSpeed, A.descentRate / descSpeed);
  // (the flat way cut at the top of climb and the top of descent; heights along it by the profile)
  const yAt = (d) => (d <= prof.dClimb ? y0 + ((prof.top - y0) * d) / Math.max(1e-9, prof.dClimb) : d >= prof.dTop ? prof.top + ((y1 - prof.top) * (d - prof.dTop)) / Math.max(1e-9, total - prof.dTop) : prof.top);
  const cut = (d0, d1) => {
    const pts = [];
    let acc = 0;
    const a = pointAtDistance(flat, d0).pos;
    pts.push([a[0], yAt(d0), a[2]]);
    for (let i = 1; i < flat.length; i++) {
      acc += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][2] - flat[i - 1][2]);
      if (acc > d0 + 1e-6 && acc < d1 - 1e-6) pts.push([flat[i][0], yAt(acc), flat[i][2]]);
    }
    const b = pointAtDistance(flat, d1).pos;
    pts.push([b[0], yAt(d1), b[2]]);
    return pts;
  };
  const tc = legs[legs.length - 1].t1;
  // (a leg's time by its flat length: its speed is along the ground)
  const flatLen = (d0, d1) => Math.max(0, d1 - d0);
  const climb = legFor('climb', tc, cut(0, prof.dClimb), flatLen(0, prof.dClimb) / A.climbSpeed);
  const cruise = legFor('cruise', climb.t1, cut(prof.dClimb, prof.dTop), flatLen(prof.dClimb, prof.dTop) / A.cruise);
  legs.push(climb, cruise);
  const descent = { points: cut(prof.dTop, total), dur: flatLen(prof.dTop, total) / descSpeed };
  return { legs, t: cruise.t1, descent, takeoff, liftoff, fix: AF, top: prof.top };
}

/**
 * Coming in from ahead of the runway end in use (the wind's end, the other way from its way): a downwind leg beside
 * the runway, 4 km out on the side it comes from, and round to the approach fix ([[x, z], …]; none when it comes from
 * behind the fix's side).
 */
function downwind(U, from, rules) {
  if (!U || !from) return [];
  const rel = sub(from, U.from);
  if (dot(U.dir, rel) <= 0) return [];
  const right = [-U.dir[1], U.dir[0]];
  const side = Math.sign(dot(right, rel)) || 1;
  return [add(add(U.from, U.dir, U.rw.length + 3000), right, side * 4000), add(add(U.from, U.dir, -rules.approach.fixDistance), right, side * 4000)];
}

/** A go-around from the approach's decision point: climb out over the runway, a circuit to the right, back to the fix. */
function goAroundWay(ctx, U, fix) {
  const { to, rules } = ctx;
  const right = [-U.dir[1], U.dir[0]];
  const len = U.rw.length;
  const fh = to.elev + rules.approach.fixHeight;
  const p0 = add(U.from, U.dir, -800);
  const pts = [
    P3(p0, to.elev + 60),
    P3(add(U.from, U.dir, len), to.elev + 300),
    P3(add(U.from, U.dir, len + 2500), fh),
    P3(add(add(U.from, U.dir, len + 2500), right, 3500), fh),
    P3(add(add(U.from, U.dir, -rules.approach.fixDistance), right, 3500), fh),
    fix.slice(),
  ];
  return pts;
}

/**
 * The arrival: the descent to the fix (a short hold flown as a slower descent, a longer one as a holding circle at the
 * fix), the approach, a go-around and a new approach for each `goArounds` (the next approach at `approachAt` when it is
 * given: the runway's booking), the landing roll.
 */
export function arrival(ctx, t, { descent, holdS = 0, goArounds = 0, approachAt = null } = {}) {
  const { A, to, rules } = ctx;
  const legs = [];
  const AF = approachFix(ctx);
  const last = () => legs[legs.length - 1];
  let dDur = descent.dur;
  // (a short hold: the descent flown slower; a longer one: a holding circle at the fix)
  if (holdS > 0 && holdS <= 0.3 * dDur) dDur += holdS;
  legs.push(legFor('descent', t, descent.points, dDur));
  let fixP = descent.points[descent.points.length - 1];
  let dirIn = (() => {
    const p = descent.points, n = p.length;
    const dx = p[n - 1][0] - p[n - 2][0], dz = p[n - 1][2] - p[n - 2][2];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  })();
  if (!A.vtol && AF.use && Math.hypot(AF.fix[0] - fixP[0], AF.fix[2] - fixP[2]) > 50) {
    // (the runway's end changed with the wind since it took off: round beside the field to the other end's fix)
    const way = [fixP.slice(), ...downwind(AF.use, [fixP[0], fixP[2]], rules).map((p) => P3(p, fixP[1])), AF.fix.slice()];
    legs.push(legAt('circuit', last().t1, way, A.approach * 1.3));
    fixP = AF.fix.slice();
    dirIn = AF.use.dir.slice();
  }
  const circle = (dur) => {
    const r = Math.max(800, Math.min(6000, (A.approach * 1.3 * dur) / (2 * Math.PI)));
    legs.push(legFor('holding', last().t1, holdingCircle(fixP, dirIn, r, 24), dur));
  };
  if (holdS > 0.3 * descent.dur) circle(holdS);
  if (A.vtol) {
    // (a helicopter: down onto its pad)
    const pad = fixP;
    legs.push(legAt('landing', last().t1, [pad, [pad[0], to.elev, pad[2]]], A.descentRate, { heading: Math.atan2(dirIn[1], dirIn[0]) }));
    return { legs, t: last().t1, stop: [pad[0], pad[2]], touchdown: last().t1, use: null };
  }
  const U = AF.use;
  const thr = P3(U.from, to.elev);
  const apDur = rules.approach.fixDistance / A.approach;
  for (let k = 0; k < goArounds; k++) {
    // the approach down to its decision point, then round again
    const dp = P3(add(U.from, U.dir, -800), to.elev + (800 * (rules.approach.fixHeight)) / rules.approach.fixDistance);
    legs.push(legAt('approach', last().t1, [fixP.slice(), dp], A.approach));
    const way = goAroundWay(ctx, U, fixP);
    way[0] = dp.slice();
    const lenG = polylineLength(way);
    // (the circuit flown to be back at the fix for the next approach: as fast as it must, holding for the rest)
    const tNext = approachAt != null && k === goArounds - 1 ? approachAt - apDur : null;
    const avail = tNext != null ? tNext - last().t1 : lenG / (A.approach * 1.6);
    const sp = Math.max(A.approach, Math.min(A.cruise, lenG / Math.max(1, avail)));
    legs.push(legAt('goAround', last().t1, way, sp));
    if (tNext != null && tNext - last().t1 > 1) circle(tNext - last().t1);
  }
  legs.push(legAt('approach', last().t1, [fixP.slice(), thr], A.approach));
  const touchdown = last().t1;
  // the landing roll: from its approach speed down to taxiing, braking at its rate (within the runway)
  const vt = Math.min(A.taxi, A.approach);
  let roll = (A.approach * A.approach - vt * vt) / (2 * A.landingDecel);
  let dur = (A.approach - vt) / A.landingDecel;
  if (roll > U.rw.length - 50) {
    // (a short runway: braking harder to stop on it)
    roll = Math.max(50, U.rw.length - 50);
    const a = (A.approach * A.approach - vt * vt) / (2 * roll);
    dur = (A.approach - vt) / a;
  }
  const stop = add(U.from, U.dir, roll);
  legs.push({ phase: 'landing', t0: touchdown, t1: touchdown + dur, points: [thr, P3(stop, to.elev)], len: roll, v0: A.approach, a: -(A.approach - vt) / dur });
  return { legs, t: last().t1, stop, touchdown, use: U, rollEnd: roll };
}

/** Taxi in: on along the runway to its next exit, off it to the taxiway and on to the gate (nose in). */
export function taxiIn(ctx, t, landing, gateId) {
  const { A, to } = ctx;
  const g = gateOf(to, gateId);
  if (A.vtol) {
    const pad = P3(g.at, to.elev);
    const from = P3(landing.stop, to.elev);
    const legs = [];
    if (Math.hypot(pad[0] - from[0], pad[2] - from[2]) > 0.5) legs.push(legAt('taxiIn', t, [from, pad], A.climbRate));
    const t1 = legs.length ? legs[0].t1 : t;
    legs.push(waitAt('arrived', t1, pad, 0, g.heading));
    return { legs, t: t1 };
  }
  const U = landing.use;
  const ex = U.exits.find((e) => e.u >= landing.rollEnd - 1) ?? U.exits[U.exits.length - 1];
  const abeam = add(U.from, U.dir, Math.max(landing.rollEnd, ex.u));
  const way = join([P3(landing.stop, to.elev), P3(abeam, to.elev)], taxiWay(to, ex.node, g.node), [P3(g.at, to.elev)]);
  const leg = legAt('taxiIn', t, way, A.taxi);
  return { legs: [leg, waitAt('arrived', leg.t1, P3(g.at, to.elev), 0, g.heading)], t: leg.t1 };
}

/**
 * A flight planned whole: flight = { from, to (airport layouts), gateFrom, gateTo (gate ids), depart (s: its pushback),
 * route ([[x, z], …]), cruiseAlt }; opts = { takeoffHold, landingHold, goArounds, rules }.
 */
export function planFlight(flight, A, opts = {}) {
  const ctx = { A, from: flight.from, to: flight.to, route: flight.route ?? [], cruiseAlt: flight.cruiseAlt ?? 900, rules: opts.rules ?? flight.rules, gateTo: gateOf(flight.to, flight.gateTo), endOf: opts.endOf ?? null };
  const G = departureGround(ctx, flight.gateFrom, flight.depart ?? 0);
  const D = departureAir(ctx, G.use, G.t, opts.takeoffHold ?? 0, G.gate);
  const R = arrival(ctx, D.t, { descent: D.descent, holdS: opts.landingHold ?? 0, goArounds: opts.goArounds ?? 0 });
  const I = taxiIn(ctx, R.t, R, flight.gateTo);
  const legs = [...G.legs, ...D.legs, ...R.legs, ...I.legs];
  return { legs, arriveAt: I.t, takeoff: D.takeoff, touchdown: R.touchdown, depart: flight.depart ?? 0 };
}

/** Where a plan has its aircraft at time t. */
export function poseAt(plan, t, out = {}) {
  const L = plan.legs;
  if (!L.length) return Object.assign(out, { phase: 'gate', pos: [0, 0, 0], heading: 0, pitch: 0, speed: 0, ground: true });
  let leg = null, tau = 0;
  if (t < L[0].t0) (leg = L[0]), (tau = 0), (out.phase = 'gate');
  else if (t >= L[L.length - 1].t1) (leg = L[L.length - 1]), (tau = leg.t1 - leg.t0), (out.phase = 'arrived');
  else {
    let lo = 0, hi = L.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (L[m].t0 <= t) lo = m;
      else hi = m - 1;
    }
    // (a zero-length leg at t: the next one)
    while (lo < L.length - 1 && L[lo].t1 <= t) lo++;
    leg = L[lo];
    tau = t - leg.t0;
    out.phase = leg.phase;
  }
  const dur = leg.t1 - leg.t0;
  let s, speed;
  if (leg.a != null) {
    const tt = Math.min(Math.max(0, tau), dur);
    s = Math.min(leg.len, leg.v0 * tt + (leg.a * tt * tt) / 2);
    speed = leg.v0 + leg.a * tt;
  } else {
    s = dur > 0 ? (leg.len * Math.min(Math.max(0, tau), dur)) / dur : 0;
    speed = leg.speed ?? 0;
  }
  if (out.phase === 'gate' || out.phase === 'arrived') speed = 0;
  // (a kinematic leg: its distance along its points by their share of its length)
  const pl = polylineLength(leg.points);
  const q = pointAtDistance(leg.points, leg.a != null && leg.len > 0 ? (s * pl) / leg.len : s);
  const a = leg.points[q.segment] ?? leg.points[0], b = leg.points[q.segment + 1] ?? a;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const hl = Math.hypot(dx, dz);
  let heading = hl > 1e-6 ? Math.atan2(dz, dx) : (leg.heading ?? out.heading ?? 0);
  if (leg.reverse && hl > 1e-6) heading += Math.PI;
  out.pos = q.pos;
  out.heading = heading;
  out.pitch = hl > 1e-6 ? Math.atan2(dy, hl) : 0;
  out.speed = speed;
  out.ground = GROUND.has(out.phase);
  return out;
}

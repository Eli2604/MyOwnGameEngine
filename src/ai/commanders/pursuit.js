import { sendCar } from '../../world/transport/routes/traffic.js';
import { lanePos } from '../../world/gen/city/streets.js';
import POLICE_RULES from '../../files/rules/police.json' with { type: 'json' };

/**
 * A stolen car chased on the road (PLAN3 AJ; no three.js): when a car theft is called in while the
 * thief is still at its wheel, the patrol car sent goes after the car itself instead of to where it
 * was taken (src/world/life/police.js dispatchUnit → startPursuit), lights and siren, on the road graph
 * of src/world/transport/routes/traffic.js: its way planned again to the stolen car's lane every PURSUIT.replan s,
 * through red lights, the cars ahead pulling over for it. The thief flees (the car `flee`: through
 * red lights, a little over the road's speed, pulling over for nobody, by the cars pulled over).
 *
 *  - Closing: behind it on its lane the patrol car follows close (traffic.js wantAcc: `pursuing`,
 *    a gap of 1 m + 0.35 s, not the 2.5 m + 1.3 s of the traffic); it is the quicker (1.25 × the
 *    road's speed to the thief's 1.15 ×).
 *  - Blocking: a second free patrol car is sent to a point on the stolen car's way ahead that it
 *    can reach first (PURSUIT.margin s before it, the road's length at its speed) and stops there
 *    across the road (`city.blocks`: every lane of that side held: traffic.js wantAcc); planned
 *    again further on if the thief gets past it first.
 *  - Boxed in: the stolen car stopped (at the roadblock, in a queue, at a red light it would not
 *    run) with the patrol car close behind it (PURSUIT.box m) or the roadblock close ahead.
 *  - The PIT: close behind it on a straight (both on their lanes, not near the end of one), both
 *    between PURSUIT.pitV m/s, held PURSUIT.pitHold s, once the chase has gone on PURSUIT.pitAfter
 *    s: the patrol car's nose to its rear quarter, it spins out (half round, to a stop; under the
 *    world's dynamics a yaw kick and a slide, sim/carPhysics.js wz) and is left across its lane.
 *  - Stopped (boxed in, the PIT, or parked where it was going): the thief out of it (on foot, the
 *    police's chase on foot and arrest as for any suspect: police.js onScene), the patrol car on
 *    the scene there, the roadblock back on patrol; the stolen car left where it stopped, towed
 *    away after PURSUIT.tow s.
 *  - Lost: further than PURSUIT.loseD m for PURSUIT.lose s, or over PURSUIT.maxT s: back on patrol.
 *  - A speeder (WP-GROUPFLOW3: police.js speederSeen, a crime 'speeding'): chased the same while he flees (T.speeding);
 *    one who pulls over (T.pulledOver) is stopped once he stands at the kerb ('pulledOver'); his car not towed: the
 *    ticket written, he drives on (police.js).
 *  - The crime's state on the way: H.crimeTo (police.js; its graph told the car lost, WP-GROUPFLOW3).
 *  - The roadblock and the PIT are the police graph's choices (WP-GROUPFLOW6): H.choose(city, C, 'roadblock' | 'pit')
 *    (police.js crimeChoice: a rule of its pursuit stage fires the order) before a second car is sent ahead, and before
 *    the PIT is done; refused, the chase goes on without (a PIT asked again after PURSUIT.pitHold s more). The PIT's
 *    push under the world's car dynamics: PURSUIT.pitKick (police.json).
 *
 * Events: 'pursuit', 'roadblock', 'pit', 'boxedIn', 'pursuitLost', 'pursuitEnd' (world.events and
 * city.events). The pursuit on the crime: C.pursuit = { car, lead, block, t0, state, how }.
 *
 *   startPursuit(city, u, C, H)       H: police.js's hooks { onScene, resumePatrol, freeUnit, leaveAt, log, event, crimeTo }
 *   stepPursuits(city, sim, dtc, H)   (stepPolice, each step)
 */
// (its numbers in src/files/rules/police.json pursuit, WP-GROUPFLOW2; a copy: a test may change one)
export const PURSUIT = JSON.parse(JSON.stringify(POLICE_RULES.pursuit));
const hyp = Math.hypot;

/** The patrol car after the stolen car T: its way to T's lane, PURSUIT.ahead m past it (not while turning). */
function chaseTo(city, c, T) {
  if (c.s < 0 && c.ri > 0) return false;
  const E = city.S.edges[T.e];
  if (!E) return false;
  const s = Math.max(2, Math.min(E.laneLen - 1, Math.max(0, T.s) + PURSUIT.ahead));
  if (T.e === c.e && T.dir === c.dir && c.s > s) return false;
  sendCar(city, c, { e: T.e, dir: T.dir, s });
  c.pursuing = T;
  return true;
}

/** The unit u after the stolen car of crime C (its thief at the wheel). Returns the pursuit. */
export function startPursuit(city, u, C, H) {
  const T = C.drivingCar;
  const P = (C.pursuit = { car: T, lead: u, block: null, t0: city.t, state: 'chase', how: null, pitT: 0, farT: 0, replanT: city.t });
  u.state = 'pursuit';
  u.crime = C;
  u.retire = false;
  C.unit = u;
  C.state = 'pursuit';
  C.waiting = false;
  const c = u.car;
  c.siren = c.emergency = true;
  T.flee = true;
  T.chased = P;
  chaseTo(city, c, T);
  (city.pursuits ??= []).push(C);
  H.log(`unit ${u.id} in pursuit of the stolen car ${T.id} (${hyp(c.x - T.x, c.z - T.z).toFixed(0)} m off)`);
  H.event({ type: 'pursuit', crime: C.kind, car: T.id, unit: u.id, pos: [T.x, city.S.y, T.z], name: `a patrol car in pursuit of a stolen car` });
  const b = H.freeUnit(city, [T.x, city.S.y, T.z]);
  if (b) blockAhead(city, b, P, C, H);
  return P;
}

/**
 * The second unit b to a point of the stolen car's way ahead that it can reach first; there, across
 * the road. False when there is none it can reach in time.
 */
function blockAhead(city, b, P, C, H) {
  const S = city.S, T = P.car;
  if (!T.route) return false;
  const vT = S.edges[T.e].speed * 1.15;
  let along = S.edges[T.e].laneLen - Math.max(0, T.s);
  const q = [0, 0, 0, 0];
  for (let k = T.ri + 1; k < Math.min(T.route.length, T.ri + 8); k++) {
    const [e, dir] = T.route[k];
    const E = S.edges[e];
    if (E.laneLen >= 30) {
      const s = E.laneLen * 0.55;
      lanePos(S, e, dir, 0, s, q);
      const tB = (hyp(q[0] - b.car.x, q[1] - b.car.z) * 1.4) / (E.speed * 1.25);
      const tT = (along + s) / vT;
      if (tB + PURSUIT.margin < tT) {
        // (the graph's choice: its pursuit stage's roadblock rule, WP-GROUPFLOW6)
        if (H.choose && !H.choose(city, C, 'roadblock', 'roadblock')) return false;
        b.state = 'block';
        b.crime = C;
        b.retire = false;
        b.car.siren = b.car.emergency = true;
        b.blockAt = { e, dir, s };
        sendCar(city, b.car, { e, dir, s }, { onArrive: () => roadblock(city, b, P, C, H) });
        P.block = b;
        H.log(`unit ${b.id} to block the stolen car's way ahead (${(along + s).toFixed(0)} m on)`);
        return true;
      }
    }
    along += E.laneLen + 8;
  }
  return false;
}
/** There: stopped across the road (every lane of its side held: traffic.js wantAcc, city.blocks). */
function roadblock(city, b, P, C, H) {
  if (P.state !== 'chase') return H.resumePatrol(city, b);
  const c = b.car;
  b.state = 'blocking';
  c.aside = 0;
  c.block = true;
  c.siren = false;
  (city.blocks ??= []).push(c);
  H.event({ type: 'roadblock', crime: C.kind, unit: b.id, pos: [c.x, city.S.y, c.z], name: 'a police car blocks the road' });
  H.log(`unit ${b.id}: roadblock`);
}
function liftBlock(city, b, H) {
  if (!b) return;
  const c = b.car;
  c.block = false;
  if (city.blocks) city.blocks = city.blocks.filter((q) => q !== c);
  if (['block', 'blocking'].includes(b.state)) H.resumePatrol(city, b);
}

/** Has the stolen car got past the roadblock's point (or is it no longer on its way)? */
function pastBlock(T, at) {
  if (!T.route) return true;
  const k = T.route.findIndex(([e, d], i) => i >= T.ri && e === at.e && d === at.dir);
  if (k < 0) return true;
  return k === T.ri && T.s > at.s - 2;
}

export function stepPursuits(city, sim, dtc, H) {
  const L = city.pursuits;
  if (L?.length) {
    city.pursuits = L.filter((C) => {
      const P = C.pursuit;
      if (!P || P.state !== 'chase') return false;
      stepPursuit(city, sim, C, P, dtc, H);
      return P.state === 'chase';
    });
  }
  // what is drawn: a roadblock across its road; a car spun out turning
  for (const c of city.blocks ?? []) if (c.state === 'scene' && !c.phys) c.yaw += Math.PI / 2;
  for (const c of city.cars) {
    if (c.spun && !c.phys) {
      const k = Math.min(1, (city.t - c.spun.t0) / PURSUIT.spin);
      c.yaw += c.spun.dir * (1 - (1 - k) ** 2) * PURSUIT.spinTurn;
    }
    if (c.towAt != null && city.t >= c.towAt && !c.thief) {
      c.towAt = null;
      H.remove(city, c);
    }
  }
}

function stepPursuit(city, sim, C, P, dtc, H) {
  const t = city.t, T = P.car, u = P.lead, c = u.car;
  // (the unit taken off it: its crew out on foot, gone in)
  if (!city.cars.includes(c) || u.state !== 'pursuit') return end(city, C, P, 'lost', H);
  // a speeder pulled over: stopped at the kerb (WP-GROUPFLOW3)
  if (T.pulledOver && T.state === 'stop') return stopped(city, sim, C, P, 'pulledOver', H);
  // parked where it was going (the thief out of it): the officers there
  if (T.state === 'in' || T.state === 'parked' || !(T.thief || T.speeding || T.pulledOver)) return stopped(city, sim, C, P, 'parked', H);
  // way after it
  if (t - P.replanT >= PURSUIT.replan || c.state !== 'drive' || c.e === T.e && c.dir === T.dir && c.s > T.s) {
    if (chaseTo(city, c, T)) P.replanT = t;
  }
  const d = hyp(c.x - T.x, c.z - T.z);
  // the roadblock: planned again further on if he is past it before it is there
  const B = P.block;
  if (B && B.state === 'block' && pastBlock(T, B.blockAt)) {
    B.state = 'patrol';
    P.block = null;
    if (!blockAhead(city, B, P, C, H)) H.resumePatrol(city, B);
  } else if (B && B.state === 'blocking' && pastBlock(T, B.blockAt) && !(T.e === B.car.e && T.dir === B.car.dir)) {
    liftBlock(city, B, H);
    P.block = null;
  }
  // boxed in: stopped, the patrol car close behind (or the roadblock close ahead)
  const sameRoad = (q) => q.e === T.e && q.dir === T.dir;
  if (T.v < 0.6 && T.state === 'drive') {
    const behind = sameRoad(c) && c.s < T.s && T.s - c.s < PURSUIT.box;
    const ahead = P.block?.state === 'blocking' && sameRoad(P.block.car) && P.block.car.s > T.s && P.block.car.s - T.s < PURSUIT.block;
    if (behind || ahead || d < PURSUIT.box * 0.6) {
      P.how = ahead ? 'roadblock' : 'boxed';
      H.event({ type: 'boxedIn', crime: C.kind, car: T.id, unit: u.id, pos: [T.x, city.S.y, T.z], name: ahead ? 'the stolen car stopped at the roadblock' : 'the stolen car boxed in' });
      return stopped(city, sim, C, P, P.how, H);
    }
  }
  // the PIT: close behind it on a straight at speed, for a moment
  const E = city.S.edges[T.e];
  const along = T.s - c.s;
  const close = sameRoad(c) && along > 0 && along - (T.len + c.len) / 2 < PURSUIT.pitGap;
  const straight = T.s >= 0 && c.s >= 0 && T.s < E.laneLen - 20;
  const fast = T.v > PURSUIT.pitV[0] && T.v < PURSUIT.pitV[1] && c.v > PURSUIT.pitV[0];
  if (close && straight && fast && t - P.t0 > PURSUIT.pitAfter) {
    P.pitT += dtc;
    if (P.pitT >= PURSUIT.pitHold) {
      // (the graph's choice: its pursuit stage's PIT rule, WP-GROUPFLOW6; refused: asked again pitHold s on)
      if (!H.choose || H.choose(city, C, 'pit', 'pit')) return pit(city, sim, C, P, H);
      P.pitT = 0;
    }
  } else P.pitT = Math.max(0, P.pitT - dtc);
  // lost
  P.farT = d > PURSUIT.loseD ? P.farT + dtc : 0;
  if (P.farT > PURSUIT.lose || t - P.t0 > PURSUIT.maxT) {
    H.event({ type: 'pursuitLost', crime: C.kind, car: T.id, unit: u.id, pos: [T.x, city.S.y, T.z], name: 'the stolen car got away' });
    return end(city, C, P, 'lost', H);
  }
}

/** The PIT: the stolen car spun out across its lane and to a stop. */
function pit(city, sim, C, P, H) {
  const T = P.car;
  const dir = (P.lead.car.lane ?? 0) <= (T.lane ?? 0) ? 1 : -1;
  T.spun = { t0: city.t, dir };
  if (T.phys) {
    // (its rear quarter pushed: a yaw kick and a slide; the brakes then: traffic.js followPhysics holds it)
    const Q = T.phys, K = PURSUIT.pitKick;
    Q.wz = (Q.wz ?? 0) + dir * K.yaw;
    Q.vx = (Q.vx ?? 0) * K.keep + Math.sin(Q.yaw) * dir * K.slide;
    Q.vz = (Q.vz ?? 0) * K.keep + Math.cos(Q.yaw) * dir * K.slide;
  }
  P.how = 'pit';
  H.event({ type: 'pit', crime: C.kind, car: T.id, unit: P.lead.id, pos: [T.x, city.S.y, T.z], name: 'the patrol car spins the stolen car out (a PIT)' });
  H.log(`unit ${P.lead.id}: the PIT on car ${T.id} at ${T.v.toFixed(0)} m/s`);
  return stopped(city, sim, C, P, 'pit', H);
}

/** It is stopped: the thief out, the officers out after him; the roadblock lifted. */
function stopped(city, sim, C, P, how, H) {
  const T = P.car, u = P.lead, c = u.car, r = C.suspect;
  // the stolen car where it stopped (held in its lane), towed away later
  if (T.state === 'drive') {
    T.state = 'stop';
    T.wait = Infinity;
    T.v = 0;
    T.onArrive = null;
  }
  T.flee = false;
  T.chased = null;
  // (a speeder's car is not towed: on his way after the ticket, police.js)
  T.towAt = C.kind === 'speeding' ? null : city.t + PURSUIT.tow;
  // the thief out of it, on foot (the police's chase on foot: police.js)
  if (r && r !== 'player' && r.drivingCar === T) {
    T.thief = null;
    r.drivingCar = null;
    const sx = Math.sin(T.yaw), sz = Math.cos(T.yaw);
    H.leaveAt(city, r, [T.x - sx * 1.4, city.S.y, T.z - sz * 1.4]);
  }
  // the patrol car stopped where it is: the officers out
  c.pursuing = null;
  c.state = 'scene';
  c.v = 0;
  c.wait = Infinity;
  c.dest = null;
  c.aside = 0;
  C.at = [T.x, city.S.y, T.z];
  H.onScene(city, u);
  liftBlock(city, P.block, H);
  P.state = 'stopped';
  P.how = how;
  P.t1 = city.t;
  H.event({ type: 'pursuitEnd', crime: C.kind, car: T.id, unit: u.id, how, pos: C.at.slice(), name: `the stolen car stopped (${how})` });
  H.log(`unit ${u.id}: the stolen car ${T.id} stopped (${how}) after ${(city.t - P.t0).toFixed(0)} s`);
}

function end(city, C, P, state, H) {
  const T = P.car;
  T.flee = false;
  T.chased = null;
  P.state = state;
  P.t1 = city.t;
  liftBlock(city, P.block, H);
  const u = P.lead;
  u.car.pursuing = null;
  if (u.state === 'pursuit') H.resumePatrol(city, u);
  if (H.crimeTo) H.crimeTo(city, C, state, 'pursuitLost', false);
  else C.state = state;
  H.log(`the pursuit of car ${T.id}: ${state}`);
}

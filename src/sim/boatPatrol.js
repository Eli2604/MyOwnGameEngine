import { boardSeat, row, initBoat } from './boats.js';
import { clockHours } from './clock.js';
import { hostile, sideOf, PLAYER_SIDE } from '../ai/sides.js';

/**
 * A boat on patrol (vehicles/boat/rowBoat.js: a route drawn for it, `lap`, and `crewMen` > 0): a soldier
 * at its helm takes it round its route and back to where it lay, over and over, through the day.
 *
 *  - Its route: the waypoints of `lap` (its own frame, as a car's: [x, z, …] from where it lies,
 *    turned with it; drawn and edited in the patrol panel, editor/patrolPanel.js), the first where it
 *    lies (a jetty). It goes round them in order and back to the first (on a river: up one side of
 *    it, back down the other), its helmsman motoring (or rowing) it there (sim/boats.js f.row.goal:
 *    he steers for each, slows as he comes up to it).
 *  - Its stops: at the first (its berth, by the jetty) it lies `pause` s; at the turn
 *    (the waypoint furthest from its berth) it lies to for `turnPause` s, its helmsman looking
 *    round. By the sky's clock (sim/sky.js, when it runs) it goes out only between `dayFrom` and
 *    `dayTo` (hours): outside them it goes back to its berth and stays there. Stuck under way (against a bank,
 *    its oars fouling it: hardly moving for UNSTICK_S s) he backs water a few strokes and goes on.
 *  - Its helmsman: a soldier of its side, seated and posed at the helm (sim/boatCrew.js); neither
 *    the guard AI nor a squad's moves him (ai/enemies.js leaves out `boatPatrol`). Under way he looks
 *    from one bank to the other and back (his eyes: `lookAt`, ai/perception.js).
 *  - Contact: he makes you out (the guards' perception, ai/enemies.js spots): he throttles back and
 *    lies to, reports it on the radio (the place, the bank) to the squads of his side (sim.squadMap:
 *    each looks into it, or moves its threat there if it is already in a fight; each answers in
 *    turn), and fires from his seat while he sees you. Out of his sight for a while, he takes the
 *    boat on again. Shot dead, the boat drifts.
 *
 * f.patrol (from the model): { lap, dayFrom, dayTo, pause, turnPause, unit, side }; its state on it
 * as it goes: { pts (world [x, z]), k (the waypoint it is making for), hold (until, s), turn (the
 * index of the turn), man, contact { t, p, said }, was / backUntil (stuck: backing off) }.
 */
export const BOAT_PATROL = { radius: 3, look: 4, lostAfter: 12, reportEvery: 25 };
/** Hardly moving this long under way (s): stuck; it backs water this long (s). */
export const UNSTICK_S = 6, BACK_S = 3;

/** Every boat on patrol, one step (after the AI, before the boats are stepped: sim/buoyancy.js). */
export function stepBoatPatrols(sim, dt) {
  const w = sim.world;
  for (const f of w.floats ?? []) if (f.patrol && f.body) stepBoatPatrol(sim, f, dt);
}

/** Its route in the world: the waypoints from where it lay, turned with it (as sim/cars.js does a car's lap). */
export function patrolPoints(f) {
  const P = f.patrol;
  const [x, , z] = f.at ?? [f.body.X, 0, f.body.Z];
  const c = Math.cos(f.yaw ?? 0), s = Math.sin(f.yaw ?? 0);
  return (P.lap ?? []).filter((q) => Array.isArray(q) && q.length >= 2).map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
}

/** The soldier at its helm (made once: a man of its side, put in its drive seat). */
function helmsman(sim, f) {
  const P = f.patrol;
  if (P.man) return P.man;
  if (!f.row) initBoat(f);
  const w = sim.world;
  const k = f.seats.findIndex((s) => s.drive || s.role === 'rower' || s.role === 'helm');
  const m = {
    p: [f.body.X, f.body.Y ?? 0, f.body.Z], home: [f.body.X, 0, f.body.Z], health: 100, state: 'patrol', yaw: 0,
    side: P.side ?? 'red', unit: P.unit ?? 'Boat', loadout: 'rifle', skill: 'regular', armour: true, helmet: true,
    // (held in his seat: no guard or squad AI moves him, ai/enemies.js; this does)
    guardCtl: true, actTask: 'boat', boatPatrol: true,
    name: `${P.unit ?? 'Boat'} helmsman`,
  };
  if (boardSeat(f, m, k < 0 ? undefined : k) < 0) return null;
  (w.enemies ??= []).push(m);
  f.manned = true; // (ai/battle.js: its crew is in)
  P.man = m;
  return m;
}

/** The waypoint furthest from the berth: where it turns. */
function turnOf(pts) {
  let best = 0, d = -1;
  pts.forEach((q, i) => {
    const dd = Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]);
    if (dd > d) [best, d] = [i, dd];
  });
  return best;
}

/** On the clock, within its hours (no running clock: always). */
function onDuty(sim, P) {
  const c = clockHours(sim.weather);
  if (c == null) return true;
  const t = ((c % 24) + 24) % 24;
  return t >= (P.dayFrom ?? 7) && t < (P.dayTo ?? 19);
}

export function stepBoatPatrol(sim, f, dt) {
  const w = sim.world;
  const P = f.patrol;
  if (!P.pts) {
    P.pts = patrolPoints(f);
    if (P.pts.length < 2) return;
    P.k = 0;
    P.turn = turnOf(P.pts);
    P.hold = 0;
    P.laps = 0;
    P.held = -1;
  }
  if (P.pts.length < 2) return;
  const m = helmsman(sim, f);
  if (!m || m.dead || f.body.sunk) {
    // (no one at the helm: it drifts where the water takes it)
    if (f.row?.goal) f.row.goal = null;
    return;
  }
  const now = w.time ?? 0;
  const b = f.body;
  // --- what he sees: you (to a side that fights you)
  const pl = sim.ai?.player;
  const seen = pl && !pl.dead && hostile(sideOf(m), PLAYER_SIDE) && sim.ai.spots?.(m, pl, dt);
  if (seen) {
    const first = !P.contact || now - P.contact.t > BOAT_PATROL.lostAfter;
    P.contact = { t: now, p: pl.p.slice(), said: first ? -Infinity : P.contact.said };
    if (now - P.contact.said > BOAT_PATROL.reportEvery) {
      P.contact.said = now;
      report(sim, f, m, pl.p, first);
    }
  }
  if (P.contact && now - P.contact.t < BOAT_PATROL.lostAfter) {
    // lie to (throttle back, nobody steering for anywhere) and fire while he sees you
    f.row.goal = null;
    row(f, 0, 0);
    m.lookAt = P.contact.p.slice();
    m.aimAt = seen ? pl.p.slice() : null;
    m.aiming = !!seen && !!sim.ai?.fireAt?.(m, pl, dt);
    P.state = 'contact';
    return;
  }
  m.aimAt = null;
  m.aiming = false;
  if (P.state === 'contact') {
    // (lost you: on to the waypoint it was making for)
    P.state = 'under way';
    if (P.hold <= now) f.row.goal = { p: P.pts[P.k].slice(), radius: radiusOf(P, P.k) };
  }
  // --- off duty (the clock outside its hours): back to the berth and kept there
  const duty = onDuty(sim, P);
  const at = P.pts[P.k];
  const dist = Math.hypot(at[0] - b.X, at[1] - b.Z);
  if (!duty && P.k !== 0) {
    P.k = 0;
    P.hold = 0;
    f.row.goal = { p: P.pts[0].slice(), radius: radiusOf(P, 0) };
  }
  // --- lying at a stop (its berth, the turn)
  if (P.hold > now || (!duty && P.k === 0 && P.state === 'berthed')) {
    // (lying at a stop: he holds her there with the oars, the wind and the drift taken off, and
    // brings her bow round the way she will go on: off the bank, no turn to make in the narrows)
    f.mooring = null;
    f.row.goal = null;
    row(f, 0, 0);
    holdWater(f, P.pts[(P.k + 1) % P.pts.length], dt);
    look(f, m, now, P.k === 0 ? 0.6 : 1);
    P.state = P.k === 0 ? 'berthed' : 'turn';
    return;
  }
  // --- stuck under way (against a bank, its oars fouling it): back water a few strokes, then on
  if (P.backUntil > now) {
    f.row.goal = null;
    row(f, -0.8, 0);
    return;
  }
  if (P.backUntil) {
    P.backUntil = 0;
    f.row.goal = { p: at.slice(), radius: radiusOf(P, P.k) };
  }
  // (where it was UNSTICK_S s ago: hardly moved and hardly turned since, under way, it is stuck)
  if (P.state === 'under way' && f.row.goal) {
    if (!P.was || now - P.was.t >= UNSTICK_S) {
      if (P.was && Math.hypot(b.X - P.was.x, b.Z - P.was.z) < 0.4 && Math.abs(b.yaw - P.was.yaw) < 0.2) {
        P.backUntil = now + BACK_S;
        P.unstuck = (P.unstuck ?? 0) + 1;
      }
      P.was = { t: now, x: b.X, z: b.Z, yaw: b.yaw };
    }
  } else P.was = null;
  // --- under way: arrived at the waypoint it was making for (sim/boats.js clears the goal)?
  if (P.state !== 'under way' && (duty || P.k !== 0)) {
    // (setting off: from the berth, or on from the turn; the stop over)
    P.state = 'under way';
    P.k = (P.k + 1) % P.pts.length;
    f.row.goal = { p: P.pts[P.k].slice(), radius: radiusOf(P, P.k) };
  } else if (!f.row.goal || dist < radiusOf(P, P.k)) {
    if (P.k === 0) {
      // back at its berth: it lies there a while (or the night)
      P.hold = now + (P.pause ?? 60);
      P.state = 'berthed';
      P.laps = (P.laps ?? 0) + 1;
      f.row.goal = null;
      return;
    }
    if (P.k === P.turn && P.held !== P.laps) {
      P.held = P.laps;
      P.hold = now + (P.turnPause ?? 20);
      P.state = 'turn';
      f.row.goal = null;
      return;
    }
    P.k = (P.k + 1) % P.pts.length;
    f.row.goal = { p: P.pts[P.k].slice(), radius: radiusOf(P, P.k) };
  }
  P.state = 'under way';
  look(f, m, now, 1);
}

/** How close it comes to a waypoint: its stops (the berth, the turn) closer. */
const radiusOf = (P, k) => (k === 0 || k === P.turn ? 1.5 : BOAT_PATROL.radius);


/** Held at a stop: her way taken off, her bow brought round towards q ([x, z]) at a slow turn. */
function holdWater(f, q, dt) {
  const b = f.body;
  const k = Math.exp(-1.5 * dt);
  b.vx = (b.vx ?? 0) * k;
  b.vz = (b.vz ?? 0) * k;
  // (her bow along (cos yaw, -sin yaw))
  let d = Math.atan2(-(q[1] - b.Z), q[0] - b.X) - b.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  b.wy = Math.max(-0.35, Math.min(0.35, d * 0.8));
}

/** His eyes from one bank to the other and back (a few seconds each), a little ahead of the boat. */
function look(f, m, now, k = 1) {
  const b = f.body;
  const a = b.yaw ?? 0;
  const fx = Math.cos(a), fz = -Math.sin(a); // (its bow)
  const rx = Math.sin(a), rz = Math.cos(a); // (its starboard side)
  const side = Math.floor(now / BOAT_PATROL.look) % 2 ? 1 : -1;
  m.lookAt = [b.X + fx * 6 + side * rx * 9 * k, (b.Y ?? m.p[1]) + 1.2, b.Z + fz * 6 + side * rz * 9 * k];
}

/** Where p is from the boat, in words: so far, which way, and on which bank of the river (the boat between them). */
function where(f, p) {
  const b = f.body;
  const dx = p[0] - b.X, dz = p[2] - b.Z;
  const BEARING = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const dir = BEARING[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
  return `${Math.round(Math.hypot(dx, dz))} metres ${dir}, on the ${dz < 0 ? 'north' : 'south'} bank`;
}

/**
 * On the radio (ai/squad.js: what a team says is a 'radio' event): the contact, to the squads of
 * his side; each looks into it (or, in a fight, has its threat there) and answers in turn.
 */
function report(sim, f, m, p, first) {
  const w = sim.world;
  const U = f.patrol.unit ?? 'Boat';
  const text = `${U}, ${first ? 'contact' : 'contact still'}, ${where(f, p)}, holding on the water`;
  w.events.push({ type: 'radio', pos: [m.p[0], m.p[1] + 1.2, m.p[2]], time: w.time, name: text, kind: 'contact', unit: U });
  m.signal = { text: text.toUpperCase(), until: (w.time ?? 0) + 3 };
  const teams = [...(sim.squadMap?.values() ?? [])].filter((S) => S.alive?.() !== false && (S.host?.side ?? 'red') === sideOf(m));
  teams.forEach((S, i) => {
    if (S.contacted && S.threat) S.setThreat(p);
    else if (!S.inv) S.investigate(p, `the boat reports someone`);
    S.radioQueue?.push({ at: (S.time ?? 0) + 2.8 + i * 2.6, text: `${S.unit}, copy ${U}, on our way, out`, kind: 'reply' });
  });
  (f.patrol.reports ??= []).push({ t: w.time, p: p.slice(), text, to: teams.map((S) => S.unit) });
}

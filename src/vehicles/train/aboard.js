import { TRAIN, carOf, carColliders, carSeats } from './trainData.js';
import { board, footprint } from '../../world/transport/rail/trains.js';
import { overlaps } from '../../world/transport/rail/route.js';
import { STATIONS } from '../../world/transport/rail/line.js';
import { departures as ttDepartures, hm, DAY } from '../../world/transport/rail/timetable.js';

/**
 * The trains in a place's world (no three.js): what the walk-through, the renderer and the
 * people there see of the service (src/world/transport/rail/trains.js), put into world.rail and the world's
 * lists each step, in the place's frame.
 *
 *   world.rail.clock          the clock (s since the year's first midnight: render/rail.js takes it mod a day)
 *   world.rail.aspects        { [signal id]: 'red' | 'yellow' | 'green' } (render/rail.js lights them)
 *   world.rail.crossings      { 'lane-A': { down 0..1, warning }, 'lane-B': … } (the barriers, the lights)
 *   world.rail.departures     [{ time (s of the day), to, platform, status, station, no }] (the boards)
 *   world.rail.units          the units ({ cars: [{ origin, yaw }], doors, … }: render/trains.js draws them)
 *   world.walkBodies          each car near the place a walk body (src/vehicles/train/trainData.js carColliders):
 *                             its floor, walls, seats, the doors (open on the platform's side when they are)
 *   world.seats               each car's seats (sim/acts.js seatNear: you sit down with E)
 *
 * A car's body and seats are the same objects from step to step (and from place to place: the
 * service keeps them), moved with the car: the walk-through, standing in one, goes with it
 * (player/walk.js rideBody).
 */

/** How far outside a place a car still has its body and seats there (m). */
const NEAR = 40;

export function syncWorld(sim, svc) {
  const w = sim.world;
  const R = w.rail;
  if (!R) return;
  const O = svc.origin;
  R.clock = svc.t;
  R.units = svc.units;
  R.lc = svc.lc;
  R.lane = svc.lane;
  // the signals' aspects
  R.aspects = aspects(svc, R.aspects ?? {});
  // the crossing: both tracks' halves of it the one barrier set
  const lc = svc.lc;
  R.crossings ??= {};
  for (const p of lc.parts) R.crossings[p.id] = { down: lc.k, warning: lc.lights, state: lc.state };
  // the boards (each second): what they show; its revision bumped only when that changes (the
  // screens redraw then: render/rail.js; Boarding, Doors closing, Departed, a delay at once)
  if (!(R.boardT > svc.t - 1 && R.boardT <= svc.t)) {
    R.boardT = svc.t;
    const was = R.departures;
    R.departures = [];
    for (const city of ['city', 'city2']) {
      const st = STATIONS[city];
      const B = board(svc, city, 5);
      const day = Math.floor(svc.t / DAY) * DAY;
      for (const q of B) {
        // (time of the day: the boards compare it with the clock's time of day)
        const tt = ttDepartures(city, svc.t - 120, 8).find((d) => hm(d.time) === q.time);
        const time = tt ? tt.time - day : 0;
        R.departures.push({ time, to: q.to, platform: q.platform, status: q.status, station: st.id, city, no: q.no, late: q.late });
      }
    }
    const sig = R.departures.map((q) => q.no + q.status + q.platform).join();
    if (!was || sig !== R.boardsSig) {
      R.boardsSig = sig;
      R.boardsRev = (R.boardsRev ?? 0) + 1;
    } else R.departures = was;
  }
  // the cars' walk bodies and seats (those in or near the place)
  const size = w.size;
  const keep = [];
  const seats = [];
  for (const u of svc.units) {
    bodiesOf(u);
    for (const c of u.cars) {
      const b = u.bodies[c.p];
      const near = c.origin[0] > -NEAR && c.origin[0] < size[0] + NEAR && c.origin[2] > -NEAR && c.origin[2] < size[2] + NEAR;
      // (moved: its pose; where the walk-through took it last, kept for it: rideBody)
      b.origin[0] = c.origin[0];
      b.origin[1] = c.origin[1];
      b.origin[2] = c.origin[2];
      b.yaw = c.yaw;
      b.place = svc.place;
      b.frame = O;
      const D = u.doors;
      const open = D.k > 0.8 && D.side;
      for (const id of b.doorIds) b.open[id] = !!open && id.startsWith(D.side);
      if (!near) continue;
      keep.push(b);
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      for (const s of b.seats) {
        const q = s.local;
        s.p[0] = c.origin[0] + cy * q[0] + sy * q[2];
        s.p[1] = c.origin[1] + q[1];
        s.p[2] = c.origin[2] - sy * q[0] + cy * q[2];
        s.facing[0] = cy * s.lf;
        s.facing[2] = -sy * s.lf;
        seats.push(s);
      }
    }
  }
  // (the world's own bodies and seats kept: the stations' stairs, the chairs)
  w.walkBodies = (w.walkBodies ?? []).filter((b) => !b.rail).concat(keep);
  w.seats = (w.seats ?? []).filter((s) => !s.rail).concat(seats);
}

/** A unit's cars' walk bodies (made once: their seats the ones the riders and you sit on). */
export function bodiesOf(u) {
  return (u.bodies ??= u.cars.map((c) => makeBody(u, c.p)));
}

function makeBody(u, p) {
  const car = carOf(p, TRAIN.cars);
  const boxes = carColliders(car);
  const seats = carSeats(car).map((s, i) => ({ p: [0, 0, 0], local: s.p.slice(), lf: s.facing[0], facing: [s.facing[0], 0, 0], by: null, usable: true, driver: !!s.driver, side: s.side, rail: { unit: u.k, car: p, i } }));
  return {
    id: `unit${u.k}-car${p}`,
    boxes,
    origin: [0, 0, 0],
    yaw: 0,
    open: {},
    doorIds: [...new Set(boxes.filter((q) => q.door).map((q) => q.door))],
    seats,
    rail: { unit: u.k, car: p, cab: car.cab },
  };
}

/**
 * The signals' aspects: red where its block is taken (a unit on it, or given to another),
 * green where it is given to the unit coming up to it (yellow if the next one is at red for
 * it); a clear block nobody is coming to: the line's block signals green, the starters and the
 * homes red (they clear for a train), the crossing's with its barriers down.
 */
function aspects(svc, out) {
  // (a signal on more than one route, e.g. the line's for both platforms' trains: the route whose
  // unit it is cleared for decides; else red if any route finds its block taken)
  const seen = {};
  for (const id of Object.keys(svc.routes)) {
    const R = svc.routes[id];
    R.blocks.forEach((B, k) => {
      const sg = R.signals[k];
      let a = sg.kind === 'starter' || sg.kind === 'home' ? 'red' : 'green';
      let holder = null;
      for (const u of svc.units) if (u.route === id && u.blocks.has(B.id)) holder = u;
      const held = !!holder && holder.x < B.x0 + 0.5;
      if (held) {
        a = 'green';
        if (sg.kind === 'crossing' && svc.lc.state !== 'down') a = 'red';
        const nx = R.blocks[k + 1];
        if (a === 'green' && nx && !holder.blocks.has(nx.id) && nx.x0 - holder.x < 900) a = 'yellow';
      } else if (holder || taken(svc, B)) a = 'red';
      else if (sg.kind === 'crossing' && svc.lc.state !== 'down') a = 'red';
      const was = seen[sg.id];
      if (!was || (held && !was.held) || (!was.held && a === 'red')) seen[sg.id] = { a, held };
    });
  }
  for (const [id, q] of Object.entries(seen)) out[id] = q.a;
  return out;
}
function taken(svc, B) {
  for (const u of svc.units) if (overlaps(B.pieces, footprint(svc, u))) return true;
  return false;
}

import { bodyAt, toBody, fromBody } from '../sim/walkBodies.js';
import { TRAIN } from '../vehicles/train/trainData.js';
import { limitNow, expectedIn } from '../world/transport/rail/trains.js';
import { trainNo, hm } from '../world/transport/rail/timetable.js';
import { aboardSpot } from '../world/transport/routes/ferryArrival.js';

/**
 * You and the trains (player/walk.js; the trains: src/world/transport/rail/trains.js, their bodies and seats in the
 * world: src/vehicles/train/aboard.js).
 *
 *  - riding: a train's car is a moving platform. Standing in one (its floor under you: a walk
 *    body of the service's), where you are in it is kept in the car's own frame from frame to
 *    frame: you go with it, and turn with it; you walk about in it as in a room (its walls, seats,
 *    doors stop you), sit down on a seat (E), look out of its windows. Out of one place into the
 *    next with it (main.js: the world changes place with the train), you are where you were in it;
 *  - boarding: walk in through an open door (the platforms are level with its floor), or E at
 *    one (in, and E inside by it: out onto the platform);
 *  - the cab: E at the driver's seat of the leading cab (of a train in the place you are in): you
 *    drive it. W / S (or ↑ / ↓) the controller (power up, the brake down: one lever), Space the
 *    emergency brake; the speedometer, the limit, the next signal, the vigilance's alarm on the
 *    desk's display (press any control within 60 s or it trips the brake). The train's
 *    protection is not yours: past a red signal the emergency brake. E again: back to the
 *    automatic driver.
 */

/**
 * The ferry start (world/transport/routes/ferryArrival.js, WP-FALKLANDS2): the ferry coming in afloat with its deck
 * ready (w.aboard 'ready'), you are put on its deck where the start says, facing its bow, riding with it. → whether.
 */
export function boardStart(walk, w) {
  const A = w?.aboard;
  if (A?.state !== 'ready' || !w.walkBodies?.includes(A.body)) return false;
  const S = aboardSpot(A);
  if (!S) return false;
  walk.pos.set(S.p[0], S.p[1] + 0.02, S.p[2]);
  walk.yaw = S.yaw;
  walk.onBody = { b: A.body, local: [A.local[0], A.local[1] + 0.02, A.local[2]], yaw: A.body.yaw };
  A.state = 'done';
  if (A.say) walk.say?.(A.say, 4);
  return true;
}

/** Carried with the car you stand in since the last frame (its new pose, where you were in it). */
export function rideBody(walk, w) {
  // (the ferry start: aboard its deck once it is afloat, ferryArrival.js)
  if (w?.aboard?.state === 'ready') boardStart(walk, w);
  const R = walk.onBody;
  if (!R) return;
  if (!w.walkBodies?.includes(R.b)) {
    walk.onBody = null;
    return;
  }
  const p = fromBody(R.b, R.local[0], R.local[1], R.local[2]);
  walk.pos.set(p[0], p[1], p[2]);
  walk.yaw += R.b.yaw - R.yaw;
  R.yaw = R.b.yaw;
}

/** Where you are in the car under you (if it is a train's), for the next frame. */
export function noteBody(walk, w) {
  if (!w.walkBodies?.length) {
    walk.onBody = null;
    return;
  }
  const b = bodyAt(w, walk.pos.x, walk.pos.y, walk.pos.z);
  // (a train's car, or a ship under way: src/vehicles/ship/frigateWorld.js)
  if (!b?.rail && !b?.moving) {
    walk.onBody = null;
    return;
  }
  walk.onBody = { b, local: toBody(b, walk.pos.x, walk.pos.y, walk.pos.z), yaw: b.yaw };
}

/** The unit a body is a car of. */
const unitOf = (w, b) => w.rail?.svc?.units?.[b.rail.unit] ?? null;

/** The doorway nearest p (an open one, within r m of its sill): { b, u, door, inside } or null. */
export function doorNear(w, p, r = 1.6) {
  let best = null, bd = r;
  for (const b of w.walkBodies ?? []) {
    if (!b.rail) continue;
    for (const id of b.doorIds) {
      if (!b.open[id]) continue;
      const side = id.startsWith('left') ? -1 : 1;
      const x = TRAIN.doors[Number(id.slice(-1))];
      const q = fromBody(b, x, TRAIN.floor, side * (TRAIN.width / 2));
      const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
      if (d < bd && Math.abs(q[1] - p[1]) < 1.2) {
        bd = d;
        const l = toBody(b, p[0], p[1], p[2]);
        best = { b, u: unitOf(w, b), door: id, x, side, inside: Math.abs(l[2]) < TRAIN.width / 2 - 0.05 };
      }
    }
  }
  return best;
}

/** E at an open door: in (to the vestibule), or out (onto the platform). */
export function throughDoor(walk, w, D) {
  const lz = D.inside ? D.side * (TRAIN.width / 2 + 0.9) : D.side * (TRAIN.width / 2 - 0.75);
  const q = fromBody(D.b, D.x, TRAIN.floor + 0.02, lz);
  walk.pos.set(q[0], walk.floorAt(q[0], q[2], q[1] + 0.45), q[2]);
  noteBody(walk, w);
  return D.inside ? 'You step out onto the platform' : `You board the train (${D.u?.route.startsWith('east') ? 'to Eastgate' : 'to Port City Central'})`;
}

/** The driver's seat of a leading cab within reach (of a unit under its dynamics here). */
export function cabNear(w, p, r = 1.3) {
  for (const s of w.seats ?? []) {
    if (!s.rail || !s.driver || s.by) continue;
    if (Math.hypot(s.p[0] - p[0], s.p[2] - p[2]) > r || Math.abs(s.p[1] - 0.5 - p[1]) > 1.2) continue;
    const u = w.rail?.svc?.units?.[s.rail.unit];
    if (!u) continue;
    // (the leading cab: car 0's front, or the last car's back when the unit is turned round)
    const lead = u.flip ? TRAIN.cars - 1 : 0;
    if (s.rail.car !== lead) continue;
    return { seat: s, u };
  }
  return null;
}

/** Take the controls (sat at the desk). */
export function takeControls(walk, C) {
  const u = C.u;
  C.seat.by = 'you';
  walk.seated = C.seat;
  walk.pos.x = C.seat.p[0];
  walk.pos.z = C.seat.p[2];
  walk.yaw = Math.atan2(-C.seat.facing[0], -C.seat.facing[2]);
  u.driver = 'player';
  u.lever = u.v > 0.5 ? 0 : -1;
  u.vigil = 0;
  walk.trainCab = { u, seat: C.seat, shown: '' };
  walk.cabEl ??= cabDisplay();
  walk.cabEl.hidden = false;
  return `You take the controls of ${u.name}: W/S the controller (power ↑, brake ↓), Space the emergency brake, E to hand back`;
}
export function leaveControls(walk) {
  const C = walk.trainCab;
  if (!C) return;
  C.u.driver = 'auto';
  C.u.lever = 0;
  C.u.emergency = false;
  walk.trainCab = null;
  if (walk.cabEl) walk.cabEl.hidden = true;
}

/** Each frame at the controls: the lever from the keys, the display. */
export function cabStep(walk, dt, keys) {
  const C = walk.trainCab;
  const u = C.u;
  if (u.driver !== 'player' || u.mode !== 'physics') {
    leaveControls(walk);
    return;
  }
  const up = keys.has('KeyW') || keys.has('ArrowUp'), dn = keys.has('KeyS') || keys.has('ArrowDown');
  if (up || dn) {
    u.lever = Math.max(-1, Math.min(1, (u.lever ?? 0) + (up ? 1 : -1) * dt * 0.7));
    // (a notch's dead zone round the middle: coasting)
    if (Math.abs(u.lever) < 0.04) u.lever = 0;
    u.vigil = 0;
  }
  if (keys.has('Space')) {
    u.emergency = true;
    u.lever = -1;
    u.vigil = 0;
  }
  const R = w0(walk)?.rail?.svc?.routes?.[u.route];
  const lim = R ? limitNow(R, u) : 0;
  const next = R?.signals.find((s) => s.x > u.x - 0.5);
  const asp = next ? w0(walk)?.rail?.aspects?.[next.id] ?? '?' : '';
  const lv = u.lever ?? 0;
  const lever = lv > 0 ? `POWER ${Math.round(lv * 100)}%` : lv < 0 ? `BRAKE ${Math.round(-lv * 100)}%` : 'COAST';
  const text = `${(u.v * 3.6).toFixed(0).padStart(3)} km/h   limit ${(lim * 3.6).toFixed(0)}   ${lever}${u.emergency ? '   EMERGENCY BRAKE' : ''}\n` + (next ? `next signal ${next.id} ${Math.max(0, next.x - u.x).toFixed(0)} m: ${asp.toUpperCase()}` : 'into the terminus') + `   doors ${u.doors.state}${u.phase === 'dwell' ? `   departs in ${Math.max(0, Math.round(u.dep - (w0(walk)?.rail?.svc?.t ?? u.dep)))} s` : ''}` + (u.vigilAlarm ? '\nVIGILANCE – touch a control!' : '') + (u.overspeed ? '\nOVERSPEED – braking' : '');
  if (text !== C.shown) {
    C.shown = text;
    walk.cabEl.textContent = text;
    walk.cabEl.style.borderColor = u.vigilAlarm || u.emergency ? '#f33' : '#3a6';
  }
}
const w0 = (walk) => walk.hooks.getSim()?.world;

function cabDisplay() {
  if (typeof document === 'undefined') return { hidden: true, style: {} };
  const el = document.createElement('div');
  el.id = 'trainCab';
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '90px', transform: 'translateX(-50%)', background: 'rgba(5,12,8,0.82)', color: '#9dffb0', font: '15px "Courier New", monospace', padding: '8px 14px', border: '2px solid #3a6', borderRadius: '6px', whiteSpace: 'pre', zIndex: 20, pointerEvents: 'none' });
  document.body.appendChild(el);
  return el;
}

/** The hint by an open door or the driver's seat. */
export function trainHint(w, p) {
  if (!w.rail) return null;
  if (cabNear(w, p)) return 'E: drive the train';
  const D = doorNear(w, p, 1.2);
  if (D) return D.inside ? 'E: step off the train' : `E: board the train (${D.u?.route.startsWith('east') ? 'to Eastgate' : 'to Port City Central'})`;
  return null;
}

/**
 * A passenger's readout (the walk-through's HUD when you wear no firefighter's kit: a city's
 * places): in a train, its number and where it goes, its speed, the next stop (its platform,
 * when it is expected in) or, standing at a platform, when it leaves; else nothing.
 */
export function riderReadout(walk, w) {
  const b = walk.onBody?.b;
  const svc = w.rail?.svc;
  if (!b?.rail || !svc) return '';
  const u = svc.units[b.rail.unit];
  const R = svc.routes[u.route];
  const to = R.to === 'city2' ? 'Eastgate' : 'Port City Central';
  const from = R.from === 'city2' ? 'Eastgate' : 'Port City Central';
  const no = trainNo(u.g, u.route);
  if (u.phase === 'dwell') return `TRAIN ${no} TO ${to.toUpperCase()} · at ${from}, platform ${R.platform} · departs ${hm(u.dep)}${u.doors.state === 'closing' ? ' · DOORS CLOSING' : ''}`;
  return `TRAIN ${no} TO ${to.toUpperCase()} · ${(u.v * 3.6).toFixed(0)} km/h · next stop ${to}, platform ${R.platform} · ${hm(expectedIn(svc, u))}`;
}

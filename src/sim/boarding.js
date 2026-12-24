/**
 * Getting in and out by the rigged clips (PLAN3 DA): a person and a vehicle's part played together
 * from a two-actor clip of rig/rigParts.js (open the door, step in, sit, close; open, step out,
 * close; up onto a tank and down its hatch; over a boat's side by its gunwale step; up onto a
 * helicopter's skid and in). The same clip the Rig shows and edits (its keys and its sound cues), so
 * an edit there changes how everyone gets in. Pure logic, no three.js.
 *
 *   const R = startRun({ kind, clip (or 'in' / 'out'), at (the seat, vehicle frame), toWorld(local),
 *                        setPart(id, open 0..1, value), onSeat(), onDone(), from (where he is: the
 *                        first moment eases from there), dims, by (the person, for the cues),
 *                        door (the seat's door when the vehicle says: a shaped car's, sim/carDoors.js),
 *                        sx (where he stands at it, along the vehicle) });
 *   stepRun(R, dt)  → true while it goes on; R.p (world), R.yaw (a man's: atan2(dx, dz) of his
 *                     front), R.anim and R.animPhase (his figure's clip and its phase), R.open
 *                     (the parts' openness), R.seated (after onSeat for 'in', before it for 'out'),
 *                     R.hand ({ outside, inside }: his hand on the door's handles, 0..1; null: the clip has none)
 *
 * The seat logic stays with the vehicle (sim/cars.js boardCar / leaveCar, sim/boats.js boardSeat,
 * the helicopter's crew): onSeat is called once, at the clip's seat time (rig/rigParts.js seatTime).
 */
import { RIGS, boardingClip, partClip, samplePartClip, anchors, personAt, seatTime } from '../rig/rigParts.js';
import { fireCues } from '../audio/cues.js';

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** The rig kind of a vehicle of the world (sim/cars.js car or SUV or tank, a helicopter, a boat). */
export function rigKindOf(V) {
  const x = V?.ref ?? V;
  const k = V?.kind;
  if (k === 'helicopter' || x?.rotor || x?.pilots) return 'helicopter';
  if (k === 'boat' || x?.hull || x?.row) return 'boat';
  if (x?.td || x?.spec?.tank || x?.kind === 'tank') return 'tank';
  if (x?.kind === 'van' || x?.spec?.van) return 'van';
  if (x?.kind === 'suv' || x?.spec?.suv || x?.spec?.dyn === 'multibody') return 'suv';
  if (k === 'car' || x?.spec) return 'car';
  return null;
}
/** Start a run (see the top). null when the kind has no boarding clip. */
export function startRun(o) {
  const c = typeof o.clip === 'object' && o.clip ? o.clip : o.clip && o.clip !== 'in' && o.clip !== 'out' ? partClip(o.clip) : boardingClip(o.kind, o.clip ?? 'in');
  if (!c?.person || !RIGS[c.kind]) return null;
  const A = anchors(c.kind, o.at, { dims: o.dims, W: o.W, drop: o.drop, sx: o.sx });
  const R = { c, A, t: 0, hand: null, ts: seatTime(c), seated: c.end === 'out', o, p: null, yaw: 0, anim: null, animPhase: null, open: {}, done: false, from: o.from ? o.from.slice() : null, ease: o.ease ?? 0.3, fromYaw: o.from ? o.fromYaw ?? o.by?.yaw ?? null : null, turnEase: 0 };
  stepRun(R, 0);
  return R;
}
/** One step of it (dt s). Returns true while it goes on. */
export function stepRun(R, dt) {
  if (R.done) return false;
  const c = R.c, o = R.o;
  const t0 = R.t;
  R.t = Math.min(c.length, R.t + dt);
  const S = samplePartClip(c, R.t, o.at, o.door ?? null);
  R.hand = S.hand;
  for (const [id, v] of Object.entries(S.parts)) {
    R.open[id] = S.open[id];
    o.setPart?.(id, S.open[id], v);
  }
  // his place and heading, in the vehicle's frame, to the world's
  const P = personAt(R.A, S.person.w, S.person.up, S.person.turn);
  let p = o.toWorld(P.p);
  const q = o.toWorld([P.p[0] + Math.cos(P.h), P.p[1], P.p[2] + Math.sin(P.h)]);
  R.yaw = Math.atan2(q[0] - p[0], q[2] - p[2]);
  // (and his heading: from the way he walked up, turned to the clip's at the clip's approachTurn (rad/s),
  // not snapped round in one frame: FEAT-299, he came round the car and spun 135° on the spot)
  if (R.fromYaw != null && Number.isFinite(R.fromYaw)) {
    let d = R.yaw - R.fromYaw;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    if (!R.turnEase) R.turnEase = Math.max(R.ease, c.approachTurn ? Math.abs(d) / c.approachTurn : R.ease);
    if (R.t < R.turnEase) R.yaw = R.fromYaw + d * smooth(R.t / R.turnEase);
  }
  // (the first moment: from where he was, so the walk up to it does not end in a jump)
  if (R.from && R.t < R.ease) {
    const k = smooth(R.t / R.ease);
    p = p.map((v, i) => R.from[i] + (v - R.from[i]) * k);
  }
  R.p = p;
  if (S.pose) {
    R.anim = S.pose.clip;
    R.animPhase = S.pose.u;
  }
  // the sound cues (the door's creak, the steps, the engine) as it passes them, where he is
  fireCues(c, R.fired ? t0 : -1, R.t, { at: p, by: o.by ?? null, loops: false });
  R.fired = true;
  // the seat: taken (in) or left (out) at its time
  if (R.ts != null && R.t >= R.ts - 1e-9 && !R.seatDone) {
    R.seatDone = true;
    R.seated = c.end !== 'out';
    o.onSeat?.(R);
  }
  if (R.t >= c.length - 1e-9) {
    R.done = true;
    o.onDone?.(R);
    return false;
  }
  return true;
}
/** How long the clip of a kind's boarding takes (s): its in or out clip's length (0: none). */
export function runLength(kind, dir = 'in') {
  return boardingClip(kind, dir)?.length ?? 0;
}

import RULES from '../files/rules/rescueGear.json' with { type: 'json' };

/**
 * Rescue and fire gear (FEAT-467, WP-RESCUEGEAR; no three.js, no DOM): the numbers of src/files/rules/rescueGear.json
 * and the geometry the paramedics' stretcher carry (world/life/ambulance.js) and the fire crew's hose
 * (world/life/fireCrew.js) share with their clips (operator/rig.js RESCUE_CLIPS) and their drawing (render/rescueGear.js).
 *
 * Frames: a figure's (and the stretcher's) yaw turns its +z to (sin yaw, cos yaw) on the ground [x, z]; its +x is its
 * left. The stretcher's +z is its head end: carried, the head end goes first (the head man leads), so the stretcher's
 * yaw is the way they walk; the hurt lies on it with his head to its +z (his own root turned about: yaw + π, a man lying
 * on his back has his head to his −z).
 *
 *   RESCUE                         the rules
 *   local(p, yaw, v)               a point v [x, y, z] of a frame at p [x, z] turned yaw → [x, y, z] (y as v's)
 *   bedLow(), bedHigh()            the canvas' height set down, carried (m)
 *   carryGap()                     the head man's root to the foot man's (m)
 *   carriersOf(st)                 the stretcher { p: [x, z], yaw } → { head: [x, z], foot: [x, z] } (the two men's roots)
 *   followCarry(head, foot)        the head man where he is, the foot man drawn after him → { foot, p, yaw }
 *   patientYaw(st)                 the hurt's root yaw on stretcher st
 *   carFace(car)                   a city car's heading as a figure's yaw (FEAT-471)
 *   vanSpot(car), vanBack(car)     the stretcher's centre in the van; the head man's stop at its back
 *   engineSpot(car, v)             a point v [x, y, z] of the engine's frame (carFace: +x its left, +z ahead) → [x, y, z]
 *   crewSpot(car, k)               where the k-th of the fire crew gets out and back in (fireCrew.getOut) → [x, z]
 *   hoseOutlet(H, car)             where the hose is coupled: a hydrant H's side outlet, else the engine's pump at its back → [x, y, z]
 *   addTrail(path, p, step)        the hose laid behind the hoseman: p [x, z] onto path when step m on from its last
 *   trailLength(path)              its length (m)
 *   waterTimes(hydrant)            { play (s the water plays), out (enough to put the fire out) }
 *   hoseKind()                     the line's kind (sim/lines.js makeLine)
 */
export const RESCUE = RULES;
const S = RULES.stretcher, C = RULES.carry, H = RULES.hose, W = RULES.water, FC = RULES.fireCrew;
const hyp = Math.hypot;

export function local(p, yaw, v) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [p[0] + v[0] * c + v[2] * s, v[1], p[1] - v[0] * s + v[2] * c];
}

export const bedLow = () => S.legH + S.bed.t;
export const bedHigh = () => C.handY - C.drop;
/** The head man's root to the foot man's (m): the stretcher's length and their reach beyond its ends. */
export const carryGap = () => S.len + C.headReach + C.footReach;

/** The two carriers' roots for the stretcher where it is (st: { p: [x, z] its centre, yaw }). */
export function carriersOf(st) {
  const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
  const h = S.len / 2 + C.headReach, f = S.len / 2 + C.footReach;
  return { head: [st.p[0] + fx * h, st.p[1] + fz * h], foot: [st.p[0] - fx * f, st.p[1] - fz * f] };
}

/**
 * The head man where he is, the foot man drawn after him (as a towed trailer: on the line from the head man back to
 * where the foot man was, the gap kept): the foot man's root, the stretcher's centre and yaw.
 */
export function followCarry(head, foot) {
  let dx = head[0] - foot[0], dz = head[1] - foot[1];
  const d = hyp(dx, dz);
  if (d < 1e-6) (dx = 0), (dz = 1);
  else (dx /= d), (dz /= d);
  const g = carryGap();
  const nf = [head[0] - dx * g, head[1] - dz * g];
  const h = S.len / 2 + C.headReach;
  return { foot: nf, p: [head[0] - dx * h, head[1] - dz * h], yaw: Math.atan2(dx, dz) };
}

/** The hurt's root yaw lying on stretcher st (his head to its head end). */
export const patientYaw = (st) => st.yaw + Math.PI;

/**
 * A city car's heading in the figures' frame (FEAT-471): a car of the traffic goes (cos yaw, −sin yaw) (traffic.js, the
 * drawn car's +x), a figure and the stretcher (sin yaw, cos yaw); so the car's way as a figure's yaw is its yaw + π/2.
 */
export const carFace = (car) => car.yaw + Math.PI / 2;
/** The stretcher's centre on the van's floor (its head end in first: toward the van's front). */
export function vanSpot(car) {
  return [car.x - Math.cos(car.yaw) * C.floorBack, car.z + Math.sin(car.yaw) * C.floorBack];
}
/** Where the head man stops at the van's back (backStop m clear of its back's end, facing it). */
export function vanBack(car) {
  const d = C.rear + C.backStop;
  return [car.x - Math.cos(car.yaw) * d, car.z + Math.sin(car.yaw) * d];
}

/** Where the hose is coupled ([x, y, z], the city's frame): hydrant H's side outlet, else the engine car's pump outlet. */
export function hoseOutlet(Hy, car, groundY = 0) {
  if (Hy) {
    // (the hydrant's frame as drawn: its +x toward the road, its hose nozzles at ±z; render/streetKit.js)
    const q = local([Hy.x, Hy.z], Hy.yaw ?? 0, H.outlet);
    return [q[0], groundY + q[1], q[2]];
  }
  // (the pump's outlet at the engine's back, in its frame by its real heading: carFace, FEAT-471 WP-FIRECREW)
  const q = engineSpot(car, H.engine);
  return [q[0], groundY + q[1], q[2]];
}

/**
 * A point v [x, y, z] of the fire engine's (or any city car's) frame → [x, y, z] (y as v's): the frame a figure's turned
 * to the car's real heading (carFace: +x its left, +z ahead; the car's yaw is not a figure's, FEAT-471 WP-FIRECREW).
 */
export const engineSpot = (car, v) => local([car.x, car.z], carFace(car), v);
/** Where the k-th of the fire crew gets out and back in ([x, z]): fireCrew.getOut, its sides by the cab and its back. */
export function crewSpot(car, k) {
  const q = engineSpot(car, FC.getOut[k % FC.getOut.length]);
  return [q[0], q[2]];
}

/** The hose laid behind the hoseman: p [x, z] added to the path once `step` m on from its last point. */
export function addTrail(path, p, step = 0.5) {
  const l = path[path.length - 1];
  if (!l || hyp(p[0] - l[0], p[1] - l[1]) >= step) path.push([p[0], p[1]]);
  return path;
}
export function trailLength(path) {
  let L = 0;
  for (let k = 1; k < path.length; k++) L += hyp(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
  return L;
}

/** How long the water plays (s) from the hydrant or the engine's tank, and whether that puts the fire out. */
export function waterTimes(hydrant) {
  const play = hydrant ? Math.max(W.knockDown, W.hydrant) : W.tank / W.flow;
  return { play, out: play >= W.knockDown, knockDown: W.knockDown };
}

/** The hose's line kind (sim/lines.js makeLine takes a kind object). */
export const hoseKind = () => ({ ...H.kind, heat: { ...H.kind.heat } });

import RULES from '../files/rules/shipWreck.json' with { type: 'json' };
import { bodyFromSpec, placeAt, stepBody, framePose, updateMass, waveHeight, G, RHO_SEA } from './buoyancy.js';
import { seaWaves } from './waveSpray.js';
import { swellAt, swellMax } from './swells.js';
import { waterStirAt } from './stirrers.js';

/**
 * A ship's boats and men leaving her as she goes down (FEAT-312: the kraken's wreck; any ship
 * abandoned: src/ai/commanders/naval.js stepAbandon), on the sea's waves, not on its still level:
 *
 *  - no boat pops into the water: hoisted out of her booms (hoistPoint: lifted, swung out over her
 *    lee side, lowered to the sea) over RULES.hoist s; the sea at her booms first, it is torn free
 *    and floats off where it lay;
 *  - afloat, a floating body (sim/buoyancy.js, the floats' model: Archimedes at its hull's points on
 *    the waves there, heave, roll and pitch), rowed or drifting on top of that (its x, z and heading
 *    the abandoning's; the swirl where she went down carries it: sim/stirrers.js waterStirAt);
 *  - the men in the water at the waves' height there; a dead one floats face down by his own
 *    buoyancy (floatDrowned: his body's volume, his depth in the waves, the water's drag), his pitch
 *    and roll the waves' slope under him, rising and falling with them, never through them.
 *
 * Its numbers: src/files/rules/shipWreck.json.
 *
 *   WRECK                                    the rules
 *   seaSurface(sim, level)                   { surf (x, z) → y, amp (m: the waves' most), t }
 *   hoistPoint(u, stow, lee, wl, out)        her frame's point of the boat's origin u (0..1) of the way out
 *   boatBody(Bt)                             its floating body (Bt: length, beam, depth)
 *   launchAt(Bt, p, yaw, sea)                afloat at p (world, its waterline amidships), heading yaw
 *   stepBoatAfloat(Bt, dt, sea)              its body on the waves, its men's weight; Bt.p, Bt.pose
 *   boatPose(b, out)                         { p (its waterline amidships), x, y, z (its axes) } in the world
 *   floatDrowned(o, dt, sea, yaw)            a dead man's body on the waves: o.fy, o.fvy, o.pitch, o.roll
 *   drift(w, p, dt)                          what the water's current moves a thing afloat at p by
 */
export const WRECK = RULES;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth01 = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

/** The sea's surface for a step: its level, the weather's waves, a swell over what comes up under it. */
export function seaSurface(sim, level = 0) {
  const w = sim.world ?? sim;
  const spec = w.sea ? seaWaves(w, sim.weather ?? {}) : null;
  const on = !!(spec?.waves?.length && spec.Hs > 0);
  const t = w.waveTime ? w.waveTime() : w.time ?? 0;
  let amp = swellMax(w);
  if (on) for (const q of spec.waves) amp += Math.abs(q.amp);
  const sw = w.krakens?.length;
  const surf = (x, z) => level + (on ? waveHeight(spec, x, z, t) : 0) + (sw ? swellAt(w, x, z) : 0);
  return { surf, amp, t, level };
}

/**
 * Where the boat's origin is (her frame), u of the way from her booms out to the sea: lifted off
 * them (the first 0.3), swung out over her side to RULES.out from her centreline on the lee side
 * (to 0.65), lowered to wl (her frame's height of the sea there). stow: its origin on the booms.
 */
export function hoistPoint(u, stow, lee, wl, out = [0, 0, 0]) {
  const up = stow[1] + RULES.lift;
  out[0] = stow[0];
  if (u < 0.3) {
    out[1] = stow[1] + RULES.lift * smooth01(u / 0.3);
    out[2] = stow[2];
  } else if (u < 0.65) {
    out[1] = up;
    out[2] = stow[2] + (lee * RULES.out - stow[2]) * smooth01((u - 0.3) / 0.35);
  } else {
    out[1] = up + (wl - up) * smooth01((u - 0.65) / 0.35);
    out[2] = lee * RULES.out;
  }
  return out;
}

/** The boat's floating body: a rowing boat's hull of its length, beam and depth, in wood. */
export function boatBody(Bt, rho = RHO_SEA) {
  return bodyFromSpec({ hull: { kind: 'rowBoat', length: Bt.length, beam: Bt.beam, depth: Bt.depth ?? 0.8, transom: RULES.boat.transom }, material: RULES.boat.material }, rho);
}

/** Its pose in the world: its waterline amidships (RULES.boat.draft over its keel) and its axes. */
export function boatPose(b, out = { p: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }) {
  const P = framePose(b), R = P.R, d = RULES.boat.draft;
  out.x[0] = R[0], out.x[1] = R[3], out.x[2] = R[6];
  out.y[0] = R[1], out.y[1] = R[4], out.y[2] = R[7];
  out.z[0] = R[2], out.z[1] = R[5], out.z[2] = R[8];
  for (let k = 0; k < 3; k++) out.p[k] = P.p[k] + out.y[k] * d;
  return out;
}

/** Afloat at p (its waterline amidships, world) heading yaw: its body put at rest there, then on the waves. */
export function launchAt(Bt, p, yaw, sea) {
  const b = (Bt.body ??= boatBody(Bt));
  placeAt(b, p[0], sea.level, p[2], yaw);
  Bt.yaw = yaw;
  Bt.pose = boatPose(b, Bt.pose);
  Bt.p = Bt.pose.p.slice();
  Bt._p = Bt.p.slice();
  return b;
}

/**
 * One step afloat: its way (Bt.p's x, z moved by the rowing since the last step, Bt.yaw) and the
 * water's current carried over to its body, its men's weight on it (at their places: men [{ x, y, z }]
 * its frame, y over its waterline), then the waves; Bt.p and Bt.pose from it.
 */
export function stepBoatAfloat(Bt, dt, sea, w = null, men = null) {
  const b = Bt.body;
  if (!b || !(dt > 0)) return;
  const P0 = Bt._p ?? Bt.p;
  const c = w ? drift(w, Bt.p, dt) : null;
  b.X += Bt.p[0] - P0[0] + (c?.[0] ?? 0);
  b.Z += Bt.p[2] - P0[2] + (c?.[1] ?? 0);
  b.yaw = Bt.yaw;
  if (men && men.length !== Bt._loads) {
    Bt._loads = men.length;
    b.loads = men.map((q) => ({ m: RULES.boat.man, p: [q.x, q.y + RULES.boat.draft, q.z] }));
    updateMass(b);
  }
  stepBody(b, dt, { level: sea.level, surface: sea.surf, ampMax: sea.amp, t: sea.t });
  Bt.pose = boatPose(b, Bt.pose);
  Bt.p = Bt.pose.p.slice();
  Bt._p = Bt.p.slice();
}

/** What the water's current (a swirl where something went down, a river) moves a thing at p by this step: [dx, dz]. */
export function drift(w, p, dt) {
  if (!w.seaSwirls?.length && !w.stirrers?.length && !w.rivers?.length) return null;
  const c = waterStirAt(w, p[0], p[2], [0, 0]);
  return [c[0] * dt, c[1] * dt];
}

/**
 * A dead man on the waves (o: o.p [x, ·, z] his middle's place; kept on it: fy his middle's height,
 * fvy, pitch, roll): face down, his buoyancy (his body's volume under the waves there) against his
 * weight, the water's drag; his pitch (along yaw) and roll the waves' slope under him.
 */
export function floatDrowned(o, dt, sea, yaw = 0) {
  const D = RULES.drowned;
  const x = o.p[0], z = o.p[2];
  const T = D.thick, A = D.volume / T;
  if (!Number.isFinite(o.fy)) {
    // (put at rest where he lies: the share of him under the sea his weight asks)
    const share = clamp(D.kg / (RHO_SEA * D.volume), 0, 1);
    o.fy = sea.surf(x, z) + T / 2 - share * T;
    o.fvy = 0;
    o.pitch = o.roll = 0;
  }
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  const s = sea.surf(x, z);
  for (let k = 0; k < n; k++) {
    const sub = clamp(s - (o.fy - T / 2), 0, T);
    const a = (RHO_SEA * G * A * sub) / D.kg - G - D.damp * o.fvy;
    o.fvy += a * h;
    o.fy += o.fvy * h;
  }
  // (never through the waves: a body lies in them, its back awash)
  if (o.fy + T / 2 < s) {
    o.fy = s - T / 2;
    if (o.fvy < 0) o.fvy = 0;
  }
  const ex = Math.cos(yaw), ez = -Math.sin(yaw), L = D.long / 2;
  const pitch = Math.atan2(sea.surf(x + ex * L, z + ez * L) - sea.surf(x - ex * L, z - ez * L), 2 * L);
  const roll = Math.atan2(sea.surf(x - ez * 0.4, z + ex * 0.4) - sea.surf(x + ez * 0.4, z - ex * 0.4), 0.8);
  const f = Math.min(1, D.follow * dt);
  o.pitch += (pitch - o.pitch) * f;
  o.roll += (roll - o.roll) * f;
  return o;
}

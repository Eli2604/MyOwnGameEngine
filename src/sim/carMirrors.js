import { carRot, carToWorld } from './carPhysics.js';
import { carShapeOf, lerpKeys } from './carShape.js';
import { SHARD_KINDS } from './windows.js';
import { spray, glassSound } from './crashGlass.js';
import { cursor } from './events.js';
import { simRandom } from './rng.js';
import { makeSurface } from '../ai/reflect.js';

/**
 * A vehicle's mirrors (no three.js): the two door mirrors and the inside rear-view mirror of every
 * car, SUV, van, truck and bus, shaped and placed by its body (sim/carShape.js: the side window's
 * front foot, the belt, the body's half width there; the SUV's own body, rig/suvMesh.js), each aimed
 * for the driver's eye, folding, adjustable, broken by what strikes it (PLAN3 EQ). Drawn by
 * render/carMirrors.js, their glass a reflecting surface of render/reflections.js; seen in by the
 * agents (ai/reflect.js carSurfaces: a sight line's one bounce).
 *
 * The car's frame: x forward, y up from the road, z across (the driver on −z: key 'L'; 'R' on +z;
 * 'I' the one inside under the windscreen's top).
 *
 *  - Aimed: a glass's normal halves the way back to the driver's eye and the way it shows (the lane
 *    alongside, a little out from the car's flank; the inside one straight back through the rear
 *    window). Adjusted by yaw and pitch (c.mirrors[k].yaw, .pitch: ± MIRROR_AIM.max rad), folded
 *    on its hinge at the door (fold 1: flat back along the door; a blow from ahead or behind under
 *    the snap's energy folds it on its detent: the breakaway mirrors of real cars, forward to −0.6).
 *  - Struck (strikeMirror: a round, a blow, a body, another car, a crash) by the energy that goes into
 *    it (J, MIRROR_BREAK): the glass cracks (a web from where it was struck) or bursts (its pieces
 *    flung: float glass, sim/windows.js shards, the bigger ones picked up as a mirror or a blade:
 *    sim/glassHurt.js); harder, the housing snaps off its mount and hangs on its cable (a pendulum,
 *    swung by the car's accelerations), harder still (or hanging at speed) it is torn off and falls
 *    (world.carParts, sim/suvParts.js stepCarParts). A round deposits only part of its energy in a
 *    plastic housing it goes through (ROUND_SHARE).
 *  - What strikes them each step (stepCarMirrors): the rounds' ways (the 'shot' events), blasts
 *    ('explosion'), a man brushed or run into (½ m v² of the housing at the speed between them), the
 *    flank of another car scraping by; a crash's side impact (crashMirrors, from sim/crashGlass.js).
 *
 *   mirrorLayout(c)          [{ key, side, mount, centre, w, h, arm, housing:[x,y,z], cable }] (car frame; cached per spec)
 *   mirrorsOf(c)             c.mirrors: { L, R, I } state { yaw, pitch, fold, glass: null|'cracked'|'burst', crack, housing: 'on'|'hanging'|'off', swing }
 *   mirrorPose(c, key)       { centre, n, u, v, mount, fold, hang } in the car's frame (null: gone)
 *   mirrorWorld(c, key)      the same in the world
 *   driverEye(c)             the driver's eyes (car frame)
 *   mirrorShows(c, key, eye) the way the glass shows from eye (world, unit): what is seen in it lies along it
 *   adjustMirror, foldMirrors, mirrorRayHit, strikeMirror, crashMirrors, stepCarMirrors
 */

/** The glass (w across, h up, m), how far its housing stands out from the body (arm), the housing's depth, by body. */
export const MIRROR_GLASS = {
  sedan: { w: 0.19, h: 0.11, arm: 0.09, depth: 0.08 },
  suv: { w: 0.21, h: 0.13, arm: 0.1, depth: 0.09 },
  van: { w: 0.22, h: 0.28, arm: 0.15, depth: 0.1 },
  truck: { w: 0.22, h: 0.38, arm: 0.28, depth: 0.1 },
  bus: { w: 0.26, h: 0.36, arm: 0.12, depth: 0.1 },
  inside: { w: 0.25, h: 0.07, arm: 0, depth: 0.035 },
};
/** Energy into a mirror (J): its glass cracks, bursts; a blow along the car folds it (breakaway); its housing snaps off (hangs on its cable), is torn off (falls). */
export const MIRROR_BREAK = { crack: 3, burst: 12, fold: 5, snap: 30, tear: 90 };
/** A round through the plastic housing leaves this much of its energy in it (and a little more: + ROUND_MIN J). */
export const ROUND_SHARE = 0.03;
export const ROUND_MIN = 15;
/** The housing's mass (kg), its cable's length (m), how it swings (damping 1/s), the speed (m/s) a hanging one is torn off at after tearS s. */
export const MIRROR_HANG = { mass: 0.9, cable: 0.18, damp: 1.6, tearV: 22, tearS: 2.5 };
/** Adjusting: rad either way at most, rad/s; folding: rad back at fold 1. */
export const MIRROR_AIM = { max: 0.35, rate: 0.5, fold: 1.2 };
/** The housing as a target: its radius over the glass's half size (m). */
const HIT_PAD = 0.03;

const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Rotate v about the y axis by a. */
const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
/** Rotate v about the unit axis k by a (Rodrigues). */
function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}

/** Which mirrors a vehicle has: none on a bike, a tank or a rocket truck (their own meshes). */
export const hasMirrors = (c) => !!c && !c.bk && !c.td && !c.rl && !c.spec?.tracked && c.spec?.dyn !== 'bike';

const layoutCache = new WeakMap();
/** The mirrors of car c, as its body places them (car frame). */
export function mirrorLayout(c) {
  if (!hasMirrors(c)) return [];
  const spec = c.spec ?? {};
  if (layoutCache.has(spec)) return layoutCache.get(spec);
  const out = [];
  const door = (fam, mount, hw, s) => {
    const G = MIRROR_GLASS[fam];
    const key = s < 0 ? 'L' : 'R';
    // the bus's: on a long arm from the roof's front corner, hanging forward of the windscreen
    if (fam === 'bus') {
      const centre = [mount[0] + 0.32, mount[1] - 0.55, s * (hw + G.arm)];
      out.push({ key, side: s, fam, mount, centre, w: G.w, h: G.h, arm: G.arm, housing: [G.depth, G.h + 0.04, G.w + 0.04], cable: MIRROR_HANG.cable, bus: true });
      return;
    }
    const centre = [mount[0] - 0.02, mount[1] + G.h / 2 + 0.03, s * (hw + G.arm + G.w / 2)];
    out.push({ key, side: s, fam, mount, centre, w: G.w, h: G.h, arm: G.arm, housing: [G.depth, G.h + 0.035, G.w + 0.035], cable: MIRROR_HANG.cable });
  };
  let inside = null;
  if (spec.dyn === 'multibody') {
    // the luxury SUV (rig/suvMesh.js: its belt's half width ~0.88 at the A pillar's foot, x 0.74)
    for (const s of [-1, 1]) door('suv', [0.74, 1.06, s * 0.88], 0.88, s);
    inside = [0.2, 1.47, 0];
  } else {
    const S = carShapeOf(c);
    const bus = S.family === 'truck' && S.L >= 9;
    const fam = bus ? 'bus' : S.family;
    for (const s of [-1, 1]) {
      if (bus) {
        const mx = S.L / 2 - 0.12, hw = lerpKeys(S.hw, mx);
        door('bus', [mx, S.H - 0.25, s * hw], hw, s);
        continue;
      }
      // at the side window's front foot (the A pillar's), on the belt
      const mx = S.side.x1f + (fam === 'sedan' || fam === 'suv' ? 0.06 : 0.04);
      const hw = Math.max(lerpKeys(S.hw, mx), S.side.zf);
      door(fam, [mx, S.side.y0 + 0.02, s * hw], hw, s);
    }
    // inside: under the windscreen's top in the middle (none in a truck's cab: no rear window to look through)
    if (S.family !== 'truck' || bus) inside = [S.ws.top[0] - 0.12, S.ws.top[1] - 0.08, 0];
  }
  if (inside) {
    const G = MIRROR_GLASS.inside;
    out.push({ key: 'I', side: 0, fam: 'inside', mount: [inside[0] + 0.03, inside[1] + 0.06, 0], centre: inside, w: G.w, h: G.h, arm: 0, housing: [G.depth, G.h + 0.02, G.w + 0.02], cable: 0 });
  }
  layoutCache.set(spec, out);
  return out;
}

/** The state of c's mirrors (made on first use). */
export function mirrorsOf(c) {
  if (c.mirrors) return c.mirrors;
  const M = {};
  for (const L of mirrorLayout(c)) M[L.key] = { yaw: 0, pitch: 0, fold: 0, glass: null, crack: null, housing: 'on', swing: null, hits: 0 };
  c.mirrors = M;
  return M;
}

/** The driver's eyes in the car's frame (his seat's cushion + 0.72 m: sim/crashGlass.js headPoint). */
export function driverEye(c) {
  const s = c.seats?.find((q) => q.drive);
  if (s) return [s.at[0] - 0.02, s.at[1] + 0.72, s.at[2]];
  // (no seats: sim/cars.js carSeats' driver's)
  const L = c.spec?.L ?? 4.2, W = c.spec?.W ?? 1.8, multi = c.spec?.dyn === 'multibody';
  return [multi ? 0.2 * L - 0.77 : 0.2 * L - 0.82, (multi ? 0.6 : 0.48) + 0.72, -Math.max(0.3, W * 0.24)];
}

/** The way a mirror is set to show (car frame, unit): the lane alongside, a little out; the inside one straight back. */
export function mirrorAimDir(L) {
  if (L.key === 'I') return norm([-1, -0.04, 0]);
  return norm([-1, -0.03, L.side * 0.14]);
}

/** Its glass's normal as set for the driver's eye (unadjusted): halfway between the way back to the eye and the way it shows. */
export function aimedNormal(c, L) {
  const E = driverEye(c);
  return norm(add(norm(sub(E, L.centre)), mirrorAimDir(L)));
}

/**
 * A mirror's pose in the car's frame: its glass's centre, normal (out of the glass), u (across it),
 * v (up it); null when it is gone. Folded about its hinge at the mount; hanging from the mount on its
 * cable (swing: the angles out from the vertical, about x and about z).
 */
export function mirrorPose(c, key) {
  const L = mirrorLayout(c).find((q) => q.key === key);
  const st = mirrorsOf(c)[key];
  if (!L || !st || st.housing === 'off') return null;
  let C = L.centre.slice();
  let n = aimedNormal(c, L);
  // adjusted: yaw about the vertical, pitch about its own horizontal axis
  if (st.yaw) n = rotY(n, st.yaw);
  if (st.pitch) n = rotAxis(n, norm(cross([0, 1, 0], n)), -st.pitch);
  if (st.housing === 'hanging') {
    // under its mount on the cable, turned glass down and outward, swinging
    const sw = st.swing ?? { a: 0, b: 0 };
    const r = MIRROR_HANG.cable + L.h / 2;
    let d = [0, -r, 0];
    d = rotAxis(d, [1, 0, 0], sw.a);
    d = rotAxis(d, [0, 0, 1], sw.b);
    C = add(L.mount, d);
    n = norm([-0.35, -0.75, L.side * 0.55]);
    n = rotAxis(rotAxis(n, [1, 0, 0], sw.a), [0, 0, 1], sw.b);
  } else if (st.fold && L.key !== 'I') {
    const a = -L.side * st.fold * MIRROR_AIM.fold;
    C = add(L.mount, rotY(sub(C, L.mount), a));
    n = rotY(n, a);
  }
  const u = norm(cross([0, 1, 0], n));
  const v = cross(n, u);
  return { key, centre: C, n, u, v, mount: L.mount, w: L.w, h: L.h, fold: st.fold, hang: st.housing === 'hanging', glass: st.glass, L };
}

const wdir = (R, l) => [R[0] * l[0] + R[1] * l[1] + R[2] * l[2], R[3] * l[0] + R[4] * l[1] + R[5] * l[2], R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
const ldir = (R, d) => [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
const rotOf = (c) => carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);

/** A mirror's pose in the world (null: gone). */
export function mirrorWorld(c, key, R = rotOf(c)) {
  const P = mirrorPose(c, key);
  if (!P) return null;
  return { ...P, centre: carToWorld(c, P.centre, R), n: wdir(R, P.n), u: wdir(R, P.u), v: wdir(R, P.v), mount: carToWorld(c, P.mount, R) };
}

/** The way the glass shows from the eye (world, unit): the line from the eye to its middle, reflected in it. */
export function mirrorShows(c, key, eye) {
  const P = mirrorWorld(c, key);
  if (!P) return null;
  const d = norm(sub(P.centre, eye));
  const k = 2 * dot(d, P.n);
  return norm([d[0] - k * P.n[0], d[1] - k * P.n[1], d[2] - k * P.n[2]]);
}

/** Adjust a mirror (the driver's switch, or by hand): its yaw and pitch by dyaw, dpitch rad, held within MIRROR_AIM.max. */
export function adjustMirror(c, key, dyaw = 0, dpitch = 0) {
  const st = mirrorsOf(c)[key];
  if (!st || st.housing !== 'on') return false;
  st.yaw = clamp(st.yaw + dyaw, -MIRROR_AIM.max, MIRROR_AIM.max);
  st.pitch = clamp(st.pitch + dpitch, -MIRROR_AIM.max, MIRROR_AIM.max);
  c.mirrorVer = (c.mirrorVer ?? 0) + 1;
  return true;
}

/** Fold the door mirrors in (true), out (false), or the other way (undefined). Returns the fold now. */
export function foldMirrors(c, to) {
  const M = mirrorsOf(c);
  const any = ['L', 'R'].some((k) => M[k]?.fold > 0.5);
  const want = to === undefined ? !any : !!to;
  for (const k of ['L', 'R']) if (M[k] && M[k].housing === 'on') M[k].foldTo = want ? 1 : 0;
  return want;
}

/** The nearest mirror housing a ray (world: from, unit d, max m) passes through: { key, t, p } or null. */
export function mirrorRayHit(c, from, d, max = Infinity) {
  if (!hasMirrors(c)) return null;
  const R = rotOf(c);
  let best = null;
  for (const L of mirrorLayout(c)) {
    const P = mirrorWorld(c, L.key, R);
    if (!P) continue;
    const r = Math.max(L.w, L.h) / 2 + HIT_PAD;
    const oc = sub(P.centre, from);
    const tc = dot(oc, d);
    const h2 = dot(oc, oc) - tc * tc;
    if (h2 > r * r) continue;
    const t = tc - Math.sqrt(r * r - h2);
    if (t < -r || t > max || (best && t >= best.t)) continue;
    best = { key: L.key, t: Math.max(0, t), p: [from[0] + d[0] * Math.max(0, t), from[1] + d[1] * Math.max(0, t), from[2] + d[2] * Math.max(0, t)] };
  }
  return best;
}

/**
 * Something strikes mirror `key` of car c with energy E (J) into it. o: { p (world: where), d (world:
 * the blow's way, unit), kind ('round' | 'blow' | 'body' | 'car' | 'crash' | 'blast'), by }.
 * Returns what it did: { glass, housing, folded } (null: nothing there).
 */
export function strikeMirror(sim, c, key, E, o = {}) {
  const st = mirrorsOf(c)[key];
  const L = mirrorLayout(c).find((q) => q.key === key);
  if (!st || !L || st.housing === 'off' || !(E > 0)) return null;
  const w = sim?.world ?? c.world ?? null;
  const B = MIRROR_BREAK;
  const R = rotOf(c);
  const P = mirrorWorld(c, key, R);
  const at = o.p ?? P.centre;
  const dW = o.d ? norm(o.d) : P.n.map((x) => -x);
  const dl = ldir(R, dW);
  const out = { key, E, glass: null, housing: null, folded: false };
  st.hits++;
  // a breakaway mirror: a blow from ahead or behind folds it on its detent rather than breaking it
  if (key !== 'I' && st.housing === 'on' && o.kind !== 'round' && o.kind !== 'blast' && E >= B.fold && E < B.snap && Math.abs(dl[0]) > 0.6) {
    st.fold = dl[0] < 0 ? 1 : -0.6;
    st.foldTo = st.fold > 0 ? 1 : 0;
    out.folded = true;
    E *= 0.35; // (the detent took most of it)
  }
  // the glass
  if (st.glass !== 'burst' && E >= B.crack) {
    const loc = sub(ldir(R, sub(at, P.centre)), [0, 0, 0]);
    const lu = ldir(R, P.u), lv = ldir(R, P.v);
    const cu = clamp(0.5 + dot(loc, lu) / L.w, 0.1, 0.9), cv = clamp(0.5 - dot(loc, lv) / L.h, 0.1, 0.9);
    if (E >= B.burst) {
      st.glass = 'burst';
      out.glass = 'burst';
      if (w) burstGlass(sim, w, c, P, dW, E);
    } else if (!st.glass) {
      st.glass = 'cracked';
      st.crack = { at: [cu, cv], seed: Math.floor(simRandom() * 1e6) };
      out.glass = 'cracked';
      if (sim?.world) glassSound(sim, at, dW.map((x) => x * 2), 0.3, "a car's mirror cracking");
    }
  }
  // the housing
  if (st.housing === 'on' && E >= B.snap) {
    if (E >= B.tear || key === 'I') {
      tearOff(w, c, L, P, dW, E);
      out.housing = 'off';
    } else {
      st.housing = 'hanging';
      // (swung off by the blow: across it about x, along it about z)
      const k = Math.min(9, Math.sqrt((2 * E) / MIRROR_HANG.mass) / (MIRROR_HANG.cable + L.h / 2)) * 0.25;
      st.swing = { a: 0.3 * L.side, b: 0, wa: -dl[2] * k + L.side * 1.5, wb: dl[0] * k, fast: 0 };
      out.housing = 'hanging';
    }
  }
  c.mirrorVer = (c.mirrorVer ?? 0) + 1;
  if (w) w.events?.push({ type: 'carMirror', pos: at.slice(), time: w.time ?? 0, name: `${c.label ?? 'car'}'s ${key === 'I' ? 'inside' : key === 'L' ? 'left' : 'right'} mirror ${out.housing === 'off' ? 'torn off' : out.housing === 'hanging' ? 'snapped off (hanging)' : out.glass ?? (out.folded ? 'folded' : 'struck')}`, key, how: o.kind ?? 'blow', E });
  return out;
}

/** The glass bursts: a few pieces big enough to pick up (a mirror, a blade: sim/glassHurt.js), crumbs, flung on the blow's way. */
function burstGlass(sim, w, c, P, dW, E) {
  const K = SHARD_KINDS.float;
  const sp = Math.min(6, 0.8 + Math.sqrt(E) * 0.25);
  const at = (s) => () => {
    const a = (simRandom() - 0.5) * P.w * s, b = (simRandom() - 0.5) * P.h * s;
    return [P.centre[0] + P.u[0] * a + P.v[0] * b, P.centre[1] + P.u[1] * a + P.v[1] * b, P.centre[2] + P.u[2] * a + P.v[2] * b];
  };
  const vel = () => [dW[0] * sp * (0.3 + 0.7 * simRandom()) + (simRandom() - 0.5) * 1.2 + (c.vx ?? 0), (simRandom() - 0.3) * 1.5, dW[2] * sp * (0.3 + 0.7 * simRandom()) + (simRandom() - 0.5) * 1.2 + (c.vz ?? 0)];
  // (a mirror's silvered glass: 2 mm float glass; the bigger pieces a hand's breadth, the rest crumbs)
  spray(w, 3, K, at(0.6), vel, { kind: 'shard', size: [0.06, Math.max(0.065, Math.min(P.w, P.h) * 0.85)] });
  spray(w, 22, K, at(0.9), vel, { kind: 'shard', size: [0.008, 0.03] });
  for (const q of w.shards.slice(-25)) {
    q.colour = [0.86, 0.88, 0.9];
    q.mirror = true;
  }
  if (sim?.world) glassSound(sim, P.centre, dW.map((x) => x * 3), 0.5, "a car's mirror bursting");
}

/** A crash tore its housing off (sim/crashDeform.js tearOff: the piece is its, flung with the blow): gone from the car. */
export function mirrorTorn(c, key) {
  const st = mirrorsOf(c)[key];
  if (!st || st.housing === 'off') return false;
  st.housing = 'off';
  st.swing = null;
  c.mirrorVer = (c.mirrorVer ?? 0) + 1;
  return true;
}

/** The housing torn off: a part of its own, falling (world.carParts: sim/suvParts.js stepCarParts; drawn by render/suvParts.js partMesh). */
function tearOff(w, c, L, P, dW, E) {
  const st = mirrorsOf(c)[L.key];
  st.housing = 'off';
  st.swing = null;
  if (!w) return;
  const v = Math.min(8, Math.sqrt((2 * Math.max(0, E - MIRROR_BREAK.tear * 0.5)) / MIRROR_HANG.mass) * 0.3);
  (w.carParts ??= []).push({
    car: c, id: 'mirror' + L.key, kind: 'mirror', mass: MIRROR_HANG.mass, size: L.housing.slice(), colour: null, glass: st.glass,
    p: P.centre.slice(), v: [(c.vx ?? 0) + dW[0] * v, (c.vy ?? 0) + 0.5 + dW[1] * v, (c.vz ?? 0) + dW[2] * v], yaw: c.yaw ?? 0, pitch: 0, roll: 0,
    spin: [(simRandom() - 0.5) * 8, (simRandom() - 0.5) * 6, (simRandom() - 0.5) * 8], ground: c.y ?? 0, rest: false, t: w.time ?? 0,
  });
  w.events?.push({ type: 'carPartOff', pos: P.centre.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: 'mirror' + L.key });
}

/**
 * A crash (sim/crashGlass.js crashGlass: its Δv, the side it hit) on the mirrors: a side impact
 * strikes that side's (the other car's flank: ½ m v² of the housing at the Δv, ×4 for the crush);
 * a hard frontal (≥ 11 m/s) shakes the glass of both (cracks) and the inside one off its mount.
 */
export function crashMirrors(sim, c, { dv = 0, side = 0, sideImpact = false } = {}) {
  if (!hasMirrors(c)) return [];
  const out = [];
  const R = rotOf(c);
  if (sideImpact && side) {
    const key = side < 0 ? 'L' : 'R';
    const P = mirrorWorld(c, key, R);
    if (P) out.push(strikeMirror(sim, c, key, 2 * MIRROR_HANG.mass * dv * dv, { kind: 'crash', d: wdir(R, [0, 0, -side]) }));
  } else if (dv >= 11) {
    for (const key of ['L', 'R']) if (mirrorsOf(c)[key]?.housing === 'on') out.push(strikeMirror(sim, c, key, MIRROR_BREAK.crack + 1, { kind: 'crash', d: wdir(R, [1, 0, 0]) }));
    if (mirrorsOf(c).I?.housing === 'on' && dv >= 14) out.push(strikeMirror(sim, c, 'I', MIRROR_BREAK.snap, { kind: 'crash', d: wdir(R, [1, 0, 0]) }));
  }
  return out.filter(Boolean);
}

/**
 * Its door mirrors as the agents see by them (ai/reflect.js: a convex 'carMirror' each, where it is and
 * as it is aimed; none folded, hanging or burst; a cracked one shows less).
 */
export function mirrorSurfaces(c) {
  const out = [];
  if (!hasMirrors(c)) return out;
  const R = rotOf(c);
  for (const key of ['L', 'R']) {
    const P = mirrorWorld(c, key, R);
    if (!P || P.hang || P.glass === 'burst' || P.fold > 0.5) continue;
    out.push(makeSurface('carMirror', P.centre, P.n, P.w, P.h, { car: c, key, ...(P.glass === 'cracked' ? { clear: 0.45 } : {}) }));
  }
  return out;
}

/** The point p (world) inside car q's body box (with a pad, m)? */
function insideCar(q, p, pad = 0.02) {
  const R = rotOf(q);
  const l = ldir(R, sub(p, [q.x, q.y, q.z]));
  const S = q.spec ?? {};
  return Math.abs(l[0]) < (S.L ?? 4.2) / 2 + pad && l[1] > 0.2 && l[1] < (S.H ?? 1.45) + pad && Math.abs(l[2]) < (S.W ?? 1.8) / 2 + pad;
}

/** The velocity of a point p (world) carried by car c (its own and its turning). */
function pointVel(c, p) {
  const wy = c.wz ?? 0;
  const rx = p[0] - c.x, rz = p[2] - c.z;
  // (ω about y: v = ω × r; yaw grows anticlockwise seen from above as in sim/carPhysics.js: forward (cos yaw, −sin yaw))
  return [(c.vx ?? 0) + wy * rz, c.vy ?? 0, (c.vz ?? 0) - wy * rx];
}

/** Segment a–b (world) against c's mirrors: the nearest { key, t (0..1), p } or null. */
function segmentHit(c, a, b) {
  const d = sub(b, a);
  const l = Math.hypot(d[0], d[1], d[2]);
  if (l < 1e-6) return null;
  const S = c.spec ?? {};
  const mid = [c.x, c.y + (S.H ?? 1.5) / 2, c.z];
  const R = Math.hypot(S.L ?? 4.5, S.W ?? 2, S.H ?? 1.5) / 2 + 0.6;
  // (quick: does the segment come near the car at all?)
  const du = d.map((x) => x / l);
  const tc = clamp(dot(sub(mid, a), du), 0, l);
  if (Math.hypot(...sub(mid, add(a, du.map((x) => x * tc)))) > R) return null;
  return mirrorRayHit(c, a, du, l);
}

const LAST_P = new WeakMap(), VEL = new WeakMap();

/** Every step: the mirrors folding and swinging, and what strikes them (rounds, blasts, people, other cars). */
export function stepCarMirrors(sim, dt) {
  const w = sim.world;
  const cars = (w.cars ?? []).filter(hasMirrors);
  if (!cars.length) return;
  const now = w.time ?? 0;
  // the rounds' ways and the blasts since the last step
  for (const e of cursor(w, 'carMirrors').read()) {
    if (e.type === 'shot' && e.pos && e.end) {
      const E = e.energy ?? 1750;
      for (const c of cars) {
        const h = segmentHit(c, e.pos, e.end);
        if (h) strikeMirror(sim, c, h.key, ROUND_MIN + ROUND_SHARE * E, { kind: 'round', p: h.p, d: norm(sub(e.end, e.pos)) });
      }
    } else if (e.type === 'explosion' && e.pos) {
      const Rb = e.radius ?? 3;
      for (const c of cars)
        for (const L of mirrorLayout(c)) {
          const P = mirrorWorld(c, L.key);
          if (!P) continue;
          const dd = Math.max(0.3, Math.hypot(...sub(P.centre, e.pos)));
          if (dd < Rb * 3) strikeMirror(sim, c, L.key, 40 * (Rb / dd) ** 2, { kind: 'blast', d: norm(sub(P.centre, e.pos)) });
        }
    }
  }
  const people = (w.enemies ?? []).filter((e) => !e.dead && !e.aboard && e.p);
  const player = sim.ai?.player;
  if (player?.p && !player.inCar) people.push(player);
  // (their velocities from where they were a step ago: walking, running, flung)
  for (const e of people) {
    const was = LAST_P.get(e);
    LAST_P.set(e, e.p.slice());
    VEL.set(e, was && dt > 0 ? [(e.p[0] - was[0]) / dt, (e.p[1] - was[1]) / dt, (e.p[2] - was[2]) / dt] : [0, 0, 0]);
  }
  for (const c of cars) {
    const M = mirrorsOf(c);
    const R = rotOf(c);
    const speed = Math.hypot(c.vx ?? 0, c.vz ?? 0);
    for (const L of mirrorLayout(c)) {
      const st = M[L.key];
      if (!st || st.housing === 'off') continue;
      // folding by its motor (foldMirrors), ~1.5 s from one end to the other
      if (st.foldTo !== undefined && st.housing === 'on') {
        const dF = st.foldTo - st.fold;
        if (Math.abs(dF) > 1e-3) {
          st.fold += clamp(dF, -dt * 0.7, dt * 0.7);
          c.mirrorVer = (c.mirrorVer ?? 0) + 1;
        }
      }
      // hanging on its cable: a pendulum swung by the car's accelerations (its frame is not inertial)
      if (st.housing === 'hanging' && st.swing) {
        const sw = st.swing;
        const g = 9.81, r = MIRROR_HANG.cable + L.h / 2;
        const ax = c.ax ?? 0, az = c.ay ?? 0;
        sw.wa += (-(g / r) * Math.sin(sw.a) + (az / r) * Math.cos(sw.a) - MIRROR_HANG.damp * sw.wa) * dt;
        sw.wb += (-(g / r) * Math.sin(sw.b) + (ax / r) * Math.cos(sw.b) - MIRROR_HANG.damp * sw.wb) * dt;
        // (against the door: it cannot swing in through it)
        sw.a += sw.wa * dt;
        sw.b += sw.wb * dt;
        if (L.side && sw.a * L.side < -0.05) {
          sw.a = -0.05 * L.side;
          sw.wa *= -0.3;
        }
        c.mirrorVer = (c.mirrorVer ?? 0) + 1;
        // flailing at speed, its cable gives
        sw.fast = speed > MIRROR_HANG.tearV ? (sw.fast ?? 0) + dt : 0;
        if (sw.fast > MIRROR_HANG.tearS) {
          const P = mirrorWorld(c, L.key, R);
          tearOff(w, c, L, P, wdir(R, [-1, 0, 0]), MIRROR_BREAK.tear);
          c.mirrorVer++;
          w.events?.push({ type: 'carMirror', pos: P.centre.slice(), time: now, name: `${c.label ?? 'car'}'s hanging mirror torn off by the wind`, key: L.key, how: 'wind' });
          continue;
        }
      }
      if (L.key === 'I' || (st.lastHit ?? -9) > now - 0.4) continue;
      const P = mirrorWorld(c, L.key, R);
      if (!P) continue;
      const vm = pointVel(c, P.centre);
      // a man in its way (his body: a column ~0.25 m round his middle), at the speed between them
      for (const e of people) {
        const dx = P.centre[0] - e.p[0], dz = P.centre[2] - e.p[2];
        const dy = P.centre[1] - e.p[1];
        if (dy < 0.3 || dy > 1.7 || dx * dx + dz * dz > 0.3 * 0.3) continue;
        const rel = sub(vm, VEL.get(e) ?? [0, 0, 0]);
        const vr = Math.hypot(rel[0], rel[2]);
        if (vr < 2) continue;
        st.lastHit = now;
        strikeMirror(sim, c, L.key, 0.5 * 2 * vr * vr, { kind: 'body', p: P.centre, d: norm(rel.map((x) => -x)), by: e });
        break;
      }
      if (st.lastHit === now) continue;
      // another car's flank scraping it
      for (const q of w.cars) {
        if (q === c || Math.abs(q.x - P.centre[0]) > 8 || Math.abs(q.z - P.centre[2]) > 8) continue;
        if (!insideCar(q, P.centre)) continue;
        const rel = sub(vm, pointVel(q, P.centre));
        const vr = Math.max(2.3, Math.hypot(rel[0], rel[2]));
        st.lastHit = now;
        strikeMirror(sim, c, L.key, 0.5 * 2 * vr * vr, { kind: 'car', p: P.centre, d: norm(rel.map((x) => -x)), by: q });
        break;
      }
    }
  }
}

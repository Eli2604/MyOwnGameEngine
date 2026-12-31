import { carRot, carToWorld } from './carPhysics.js';
import { carShapeOf } from './carShape.js';
import { SHARD_KINDS, MAX_SHARDS } from './windows.js';
import { impact } from './impact.js';
import { simRandom } from './rng.js';
import { crashMirrors } from './carMirrors.js';

/**
 * A vehicle's glass in a crash (sim/occupants.js crashWatch, after sim/suvParts.js crashDamage).
 *
 *  - The windscreen is laminated (two sheets on a plastic interlayer): it does not fall out, it
 *    cracks. A lighter frontal one (≥ 5 m/s) with someone unbelted in front: his head stars it
 *    (c.windscreen 'burst': render/cars.js's crazed, milky pane). A hard one (≥ 9 m/s, ~32 km/h
 *    into something that does not give: the frame twisting round it) or a body going through it:
 *    'shattered', a spider's web of cracks radiating from where it was struck (c.ws.at: the head's
 *    point), a few crumbs spalling off. A body through it (windscreenThrough): the inner layer
 *    bulges outwards round him, then tears open (c.ws.through, the hole's radius c.ws.hole), the
 *    crumbs flying on with him.
 *  - The side windows are tempered: struck or wrenched they burst at once into thousands of small
 *    cubes (sim/windows.js shards, 'cube'), flung on with the car's speed and out to that side,
 *    falling and lying glittering on the ground. A frontal ≥ 8 m/s bursts the front one on the
 *    side it hit (both ≥ 11: the doors' frames wrenched); a side impact ≥ 4 m/s, that side's.
 *  - Each its glass-breaking sound (sim/impact.js 'shatter').
 *
 * What it leaves for the people in it (sim/occupants.js, the driver's way out): c.windscreen ===
 * 'shattered' and c.windscreenOpening: { at (car frame, the point on the glass), n (out of it), r
 * (the hole's radius, 0 till torn), open (a body can pass), foot, top, hf, ht (the pane's lines:
 * its foot and top edge in x, y of the car's frame, their half widths) }.
 */
export const GLASS_DV = { burst: 5, shatter: 9, side: 8, sideBoth: 11, sideImpact: 4 };
const SIDE_CUBES = 900; // per window (a front door's ~0.4 m² of 4 mm tempered glass: a few thousand ~1 cm cubes; this many drawn)

/** Its windscreen's lines in its frame: the foot's and the top's (x, y), their half widths. */
export function windscreenOf(c) {
  const S = c.spec ?? {};
  if (S.dyn === 'multibody') return { foot: [1.075, 1.045], top: [0.27, 1.575], hf: 0.85, ht: 0.69 };
  // (a bike, a tank: the old upright face, from the belt to the roof: library/models/car.json)
  if (S.dyn === 'bike' || S.tracked || !c.spec) {
    const L = S.L ?? 4.5, W = S.W ?? 1.9, H = S.H ?? 1.45;
    const hw = W / 2 - 0.08;
    return { foot: [0.2 * L + 0.01, 0.98], top: [0.2 * L + 0.01, H - 0.04], hf: hw, ht: hw };
  }
  // (the plain car's: its shaped body's raked windscreen, sim/carShape.js: render/carShape.js draws it)
  const G = carShapeOf(c).ws;
  return { foot: G.foot.slice(), top: G.top.slice(), hf: G.hf, ht: G.ht };
}

/** The point of the windscreen at height y, across z (both clamped onto it), and its outward normal. */
export function windscreenPoint(c, y, z) {
  const G = windscreenOf(c);
  const t = Math.min(0.92, Math.max(0.08, (y - G.foot[1]) / (G.top[1] - G.foot[1])));
  const x = G.foot[0] + (G.top[0] - G.foot[0]) * t;
  const yy = G.foot[1] + (G.top[1] - G.foot[1]) * t;
  const hw = G.hf + (G.ht - G.hf) * t;
  const dx = G.top[0] - G.foot[0], dy = G.top[1] - G.foot[1], l = Math.hypot(dx, dy);
  return { at: [x, yy, Math.max(-hw + 0.1, Math.min(hw - 0.1, z))], n: [dy / l, -dx / l, 0], t, G };
}

/** Where the head of the man in the front seat on that side (or the driver's) meets the glass. */
function headPoint(c, seat = null) {
  const s = seat ?? c.seats?.find((q) => q.drive) ?? { at: [0, 0.6, -0.45] };
  return windscreenPoint(c, s.at[1] + 0.72, s.at[2] * 0.85);
}

function toLocal(c, q) {
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const d = [q[0] - c.x, q[1] - c.y, q[2] - c.z];
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}
const wdir = (c, l) => {
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  return [R[0] * l[0] + R[1] * l[1] + R[2] * l[2], R[3] * l[0] + R[4] * l[1] + R[5] * l[2], R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
};

let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** n pieces of glass of kind K from points pick(), flung with vel(); into w.shards (the oldest lying ones make room). The cars' mirrors' too (sim/carMirrors.js), a pot's and ice's (sim/contact.js: colour). */
export function spray(w, n, K, pick, vel, { kind = K.kind, size = K.size, colour = null } = {}) {
  const S = (w.shards ??= []);
  for (let j = 0; j < n; j++) {
    if (S.length >= MAX_SHARDS) {
      const r = S.findIndex((q) => q.rest);
      S.splice(r >= 0 ? r : 0, 1);
    }
    const sz = size[0] + (size[1] - size[0]) * rnd() ** 1.6;
    S.push({
      p: pick(), v: vel(), rot: [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], spin: [(rnd() - 0.5) * 30, (rnd() - 0.5) * 30, (rnd() - 0.5) * 30],
      size: sz, kind, bounce: K.bounce, colour: colour ?? (kind === 'cube' ? null : [0.8, 0.9, 0.92]), shape: Math.floor(rnd() * 4), rest: false, age: 0,
      mass: kind === 'cube' ? 2500 * sz ** 3 : 2500 * sz * sz * 0.5 * 0.005,
    });
  }
  w.windowsVersion = (w.windowsVersion ?? 0) + 1;
}

/** A pane breaking, heard (sim/impact.js 'shatter'): also the cars' mirrors' (sim/carMirrors.js). */
export const glassSound = (sim, pos, v, mass, name) =>
  impact(sim, { pos: pos.slice(), mass, velocity: v.slice(), materials: ['glass', 'glass'], kind: 'shatter', name, radius: 0.05, size: 1.2, effects: { crush: false, damage: false, knock: false, shockwave: false } });

/** The windscreen's state set (and what is drawn told: c.glassVer). */
function setScreen(c, state, P, now, extra = {}) {
  c.windscreen = state;
  c.ws = { ...(c.ws ?? {}), state, at: P.at, n: P.n, t0: c.ws?.t0 ?? now, seed: c.ws?.seed ?? Math.floor(rnd() * 1e6), ...extra };
  c.windscreenOpening = { at: P.at.slice(), n: P.n.slice(), r: c.ws.hole ?? 0, open: state === 'shattered', foot: P.G.foot, top: P.G.top, hf: P.G.hf, ht: P.G.ht };
  c.glassVer = (c.glassVer ?? 0) + 1;
}

/** The glass of c in a crash C ({ dv, u0, dir, hit }: sim/occupants.js crashWatch). */
export function crashGlass(sim, c, C) {
  const S = c.spec ?? {};
  if (c.bk || S.tracked) return;
  const w = sim.world, now = w.time ?? 0;
  const d = C.dv, front = (C.dir ?? 1) > 0;
  const u0 = Math.abs(C.u0 ?? d);
  // which side it hit: from the blow's direction (a side impact) or the hit point (an offset frontal)
  let lat = 0, sideImpact = false;
  if (C.hit?.p) lat = toLocal(c, C.hit.p)[2];
  if (C.hit?.n) {
    const nl = toLocal(c, [c.x + C.hit.n[0], c.y + C.hit.n[1], c.z + C.hit.n[2]]);
    if (Math.abs(nl[2]) > 0.7) {
      sideImpact = true;
      lat = Math.sign(nl[2]);
    }
  }
  const G = GLASS_DV;
  if (front && !sideImpact) {
    const loose = (c.seats ?? []).find((s) => s.who && !s.who.dead && s.at[0] > -0.2 && !(s.who.belted ?? c.params?.belts !== 'off'));
    if (d >= G.shatter && c.windscreen !== 'shattered') {
      // the frame wrenched round it (and whoever is loose in front into it): a web from the head's point
      const P = headPoint(c, loose);
      setScreen(c, 'shattered', P, now, { t0: now, through: false, hole: 0 });
      const at = carToWorld(c, P.at);
      const fwd = wdir(c, [1, 0, 0]);
      spray(w, 140, SHARD_KINDS.stained, () => [at[0] + (rnd() - 0.5) * 0.6, at[1] + (rnd() - 0.5) * 0.4, at[2] + (rnd() - 0.5) * 1.2], () => [fwd[0] * u0 * (0.2 + 0.5 * rnd()) + (rnd() - 0.5) * 2, 0.5 + rnd() * 2, fwd[2] * u0 * (0.2 + 0.5 * rnd()) + (rnd() - 0.5) * 2], { kind: 'piece', size: [0.006, 0.025] });
      glassSound(sim, at, fwd.map((x) => x * u0), 6, 'a windscreen shattering');
    } else if (d >= G.burst && loose && !c.windscreen) {
      // his head stars it
      const P = headPoint(c, loose);
      setScreen(c, 'burst', P, now, { t0: now });
      c.windscreenOpening.open = false;
      glassSound(sim, carToWorld(c, P.at), [0, 0, 0], 1, 'a windscreen cracking');
    }
  }
  // the side windows (tempered: they burst into cubes)
  const sides = [];
  if (sideImpact && d >= G.sideImpact) sides.push(lat < 0 ? 'L' : 'R');
  else if (front && d >= G.side) {
    const first = lat > 0.15 ? 'R' : 'L';
    sides.push(first);
    if (d >= G.sideBoth) sides.push(first === 'L' ? 'R' : 'L');
  }
  for (const s of sides) {
    burstSideWindow(sim, c, 'F' + s, u0);
    if (sideImpact) burstSideWindow(sim, c, 'R' + s, u0);
  }
  // the mirrors: the side struck takes its door mirror, a hard frontal shakes their glass (sim/carMirrors.js)
  crashMirrors(sim, c, { dv: d, side: sideImpact ? lat : 0, sideImpact });
}

/** A side window's pane in the car's frame: x from x0 to x1, y from y0 to y1, at z. */
export function sideWindowOf(c, key) {
  const S = c.spec ?? {};
  const s = key[1] === 'L' ? -1 : 1;
  const frontRow = key[0] === 'F';
  if (S.dyn === 'multibody') return frontRow ? { x0: 0.05, x1: 0.99, y0: 1.07, y1: 1.45, z: s * 0.9 } : { x0: -1.02, x1: -0.03, y0: 1.09, y1: 1.5, z: s * 0.9 };
  const L = S.L ?? 4.5, W = S.W ?? 1.9, H = S.H ?? 1.45;
  const cx1 = 0.2 * L, cx0 = -0.3 * L;
  return frontRow ? { x0: cx1 - 1.0, x1: cx1 - 0.05, y0: 1.0, y1: H - 0.06, z: s * (W / 2 - 0.06) } : { x0: cx0 + 0.05, x1: cx1 - 1.05, y0: 1.0, y1: H - 0.06, z: s * (W / 2 - 0.06) };
}

/** A side window bursts (key FL, FR, RL, RR): its cubes flung on with the car's speed (u0) and out to its side. */
export function burstSideWindow(sim, c, key, u0 = 0) {
  const w = sim.world;
  const SW = (c.sideWindows ??= {});
  if (SW[key]) return false;
  SW[key] = 'burst';
  c.glassVer = (c.glassVer ?? 0) + 1;
  const P = sideWindowOf(c, key);
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const fwd = wdir(c, [1, 0, 0]), out = wdir(c, [0, 0, Math.sign(P.z)]);
  const K = SHARD_KINDS.tempered;
  spray(
    w, SIDE_CUBES, K,
    () => carToWorld(c, [P.x0 + (P.x1 - P.x0) * rnd(), P.y0 + (P.y1 - P.y0) * rnd(), P.z + Math.sign(P.z) * 0.02], R),
    () => {
      const f = u0 * (0.25 + 0.55 * rnd()), o = 0.5 + 2.5 * rnd();
      return [fwd[0] * f + out[0] * o + (c.vx ?? 0), (rnd() - 0.2) * 1.8, fwd[2] * f + out[2] * o + (c.vz ?? 0)];
    },
  );
  glassSound(sim, carToWorld(c, [(P.x0 + P.x1) / 2, (P.y0 + P.y1) / 2, P.z], R), out.map((x) => x * 4), 3, 'a side window bursting');
  return true;
}

/** The rear window bursts (tempered, as the side windows): its cubes over the boot and down behind it. */
export function burstRearWindow(sim, c) {
  const w = sim.world;
  if (c.rearWindow) return false;
  c.rearWindow = 'burst';
  c.glassVer = (c.glassVer ?? 0) + 1;
  const G = carShapeOf(c).rear;
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const back = wdir(c, [-1, 0, 0]);
  spray(
    w, SIDE_CUBES, SHARD_KINDS.tempered,
    () => {
      const v = rnd(), hw = G.hf + (G.ht - G.hf) * v;
      return carToWorld(c, [G.foot[0] + (G.top[0] - G.foot[0]) * v, G.foot[1] + (G.top[1] - G.foot[1]) * v, (2 * rnd() - 1) * hw], R);
    },
    () => [back[0] * rnd() * 1.2 + (rnd() - 0.5) * 1.2 + (c.vx ?? 0), (rnd() - 0.6) * 1.5, back[2] * rnd() * 1.2 + (rnd() - 0.5) * 1.2 + (c.vz ?? 0)],
  );
  glassSound(sim, carToWorld(c, [(G.foot[0] + G.top[0]) / 2, (G.foot[1] + G.top[1]) / 2, 0], R), back.map((x) => x * 3), 3, 'a rear window bursting');
  return true;
}

/**
 * A hailstone of energy E (J) on a tempered pane (sim/hail.js): the rear window ('rear') or a side
 * window (FL, FR, RL, RR, struck by wind-driven stones). Tempered glass takes a blow far better than
 * float glass, but a stone that does break it bursts it whole into cubes: from ~15 J (a golf ball's
 * ~24 J now and then, a tennis ball's more often). Returns 'burst' or null.
 */
export const HAIL_TEMPERED = { E0: 15, per: 100, p0: 0.02 };
export function hailOnTempered(sim, c, which, E, rand = simRandom) {
  if (c.bk || c.spec?.tracked || c.spec?.dyn) return null;
  if (which === 'rear' ? c.rearWindow : c.sideWindows?.[which]) return null;
  if (E < HAIL_TEMPERED.E0 || rand() >= Math.min(1, (E - HAIL_TEMPERED.E0) / HAIL_TEMPERED.per + HAIL_TEMPERED.p0)) return null;
  if (which === 'rear') burstRearWindow(sim, c);
  else burstSideWindow(sim, c, which, 0);
  return 'burst';
}

/**
 * A body through the windscreen (at: world, where; v: his velocity): it shatters if it had not,
 * its inner layer bulging out round him, then tearing open (c.ws.through, c.ws.hole), the crumbs
 * flying on with him.
 */
export function windscreenThrough(sim, c, at, v) {
  const w = sim.world, now = w.time ?? 0;
  const l = toLocal(c, at);
  // (his chest and head go through it: not lower than half way up the glass)
  const G0 = windscreenOf(c);
  const P = windscreenPoint(c, Math.max(l[1], G0.foot[1] + 0.5 * (G0.top[1] - G0.foot[1])), l[2]);
  const was = c.windscreen;
  // (the web is where his head struck it first; the hole where he went through)
  setScreen(c, 'shattered', was === 'shattered' ? { ...P, at: c.ws.at } : P, now, { through: true, tThrough: now, holeAt: P.at, hole: 0.34 });
  c.windscreenOpening.at = P.at.slice();
  c.windscreenOpening.r = 0.34;
  c.windscreenOpening.open = true;
  const q = carToWorld(c, P.at);
  const K = SHARD_KINDS.stained;
  spray(w, 260, K, () => [q[0] + (rnd() - 0.5) * 0.5, q[1] + (rnd() - 0.5) * 0.35, q[2] + (rnd() - 0.5) * 0.5], () => {
    const k = 0.4 + rnd() * 0.7;
    return [v[0] * k + (rnd() - 0.5) * 2, v[1] * k + rnd() * 1.5, v[2] * k + (rnd() - 0.5) * 2];
  }, { kind: 'piece', size: [0.006, 0.03] });
  glassSound(sim, q, v, 4, 'a windscreen bursting');
}

/**
 * A hailstone of energy E (J) on the windscreen (sim/hail.js), across at z (car frame): the
 * laminated pane crazes (≥ 20 J: a golf ball, sometimes) and shatters (≥ 120 J: a stone the
 * size of a big apple), struck where it fell. Returns what it did ('burst' | 'shattered') or null.
 */
export function hailOnWindscreen(sim, c, E, z = 0, rand = simRandom) {
  if (c.bk || c.spec?.tracked || c.windscreen === 'shattered') return null;
  const now = sim.world.time ?? 0;
  const G = windscreenOf(c);
  const P = windscreenPoint(c, G.foot[1] + (G.top[1] - G.foot[1]) * (0.2 + 0.6 * rand()), z);
  if (E >= 120) {
    setScreen(c, 'shattered', P, now, { t0: now, through: false, hole: 0 });
    glassSound(sim, carToWorld(c, P.at), [0, -20, 0], 2, 'a windscreen shattered by hail');
    return 'shattered';
  }
  if (E >= 20 && !c.windscreen && rand() < Math.min(1, (E - 20) / 40 + 0.25)) {
    setScreen(c, 'burst', P, now, { t0: now });
    c.windscreenOpening.open = false;
    glassSound(sim, carToWorld(c, P.at), [0, -10, 0], 1, 'a windscreen cracked by hail');
    return 'burst';
  }
  return null;
}

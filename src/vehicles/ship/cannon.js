import { stepProjectile, sphereCd } from '../../sim/projectiles.js';
import { resolveImpact } from '../../sim/ballistics.js';
import { tuned } from '../../rig/rigTuning.js';
import { liveMunitions } from '../../rig/munitions.js';
/**
 * The frigate's guns (src/vehicles/ship/frigateLayout.js guns): 26 eighteen-pounders on the gun deck, ten
 * eight-pounders on the quarterdeck and forecastle, each on its truck carriage, held to the side
 * by its breeching and run in and out by its tackles.
 *
 * Each gun's drill, in order (a step out of order is refused, with the reason):
 *   openPort   the port lid hauled up (it opens over ~2 s at rate 0.5)
 *   runIn      the tackles hauling it in from the side (the loading place: its recoil's length in)
 *   sponge     the wet sponge down the bore (a fired gun is foul: the sponge puts out what smoulders)
 *   loadCartridge, (loadWad), loadShot, ram   the powder in its flannel bag, a wad, the ball, rammed home
 *   runOut     the gun crew heaving it out on the tackles until the carriage's front meets the side
 *              (the lid must be open)
 *   prime      the pricker through the vent into the cartridge, the vent filled with fine powder
 *   fire       the linstock's slow match (lit, held by a crewman at the touch-hole) set to the vent:
 *              the priming flashes (a puff from the vent), and a moment later the charge goes off
 * then: the flash and smoke at the muzzle, the ball away at its muzzle velocity (an 18-pounder
 * ~480 m/s; with the ship's own way on it), and the recoil: the gun and carriage (2.7 t) thrown
 * back with the shot's and the gases' momentum (~6.6 kN·s: ~2.4 m/s), rolling on its trucks
 * (rolling friction) until the breeching comes taut at its length and stops it as a stiff damped
 * spring (no farther than its recoil and a hand's breadth). The reaction kicks the ship: a gun
 * heels her a little, a broadside rocks her. The gun is left run in, foul, ready to sponge.
 *
 * The ball's flight (world frame): gravity and the air's drag, ½·ρ·Cd(M)·A·v² (Cd ~0.47 for a sphere
 * slow, ~0.9 past the speed of sound: an 18-pound ball at 480 m/s is at Mach 1.4), cut into short
 * pieces tested against what they meet: the sea (a splash; at a grazing angle under ~7° it skips:
 * ricochets, as round shot did along the water), the voxels (a solid shot: it breaks through what
 * its energy takes it through, throws the voxels on ahead, and stops in what it cannot).
 */

// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'gun.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const GUN = tuned('frigate#frigate', {}, { group: 'gun' });
/**
 * The round shot: her rig's munitions (FEAT-243: ball18, the gun deck's 18-pounders'; ball8, the upper deck's): its mass,
 * calibre (the bore less its windage), v0 at the muzzle and the powder's charge; each gun's layout names its own.
 */
export const SHOT = liveMunitions('frigate#frigate');
/** A gun's ball (its layout's munition; else its deck's). */
export const shotOf = (G) => SHOT[G.munition] ?? SHOT[G.deck === 'gun' ? 'ball18' : 'ball8'];
const GRAV = 9.81;
const RHO_AIR = 1.2;
const SOUND = 340;

/** The drag coefficient of a sphere at Mach M (sim/projectiles.js). */
export { sphereCd };

export function makeGun(G) {
  return {
    id: G.id, def: G, deck: G.deck,
    lid: 0, lidTarget: 0, lidRate: GUN.lidRate,
    x: 0, v: 0, runTarget: null, runRate: GUN.runRate, // x: m back from run out (0 out, recoil: run in)
    elevation: 0,
    loaded: { sponged: true, cartridge: false, wad: false, shot: false, rammed: false, primed: false },
    foul: false, firing: null, fired: 0, maxRecoil: 0, events: [],
  };
}

/** How far run out: 1 out against the side, 0 in by its recoil's length. */
export const runOf = (g) => 1 - Math.min(1, g.x / g.def.recoil);

const ok = (o = {}) => ({ ok: true, ...o });
const no = (reason) => ({ ok: false, reason });

/** The vent (the touch-hole) of a gun now (ship frame): on the breech's top, back with it as it is run in. */
export function ventOf(g) {
  const G = g.def;
  const s = G.axis[2];
  return [G.breech[0], G.breech[1] + G.calibre * 1.9, G.breech[2] + s * (0.32 - g.x)];
}

/** The muzzle now (ship frame), and the bore's axis (elevated). */
export function muzzleOf(g) {
  const G = g.def;
  const s = G.axis[2];
  const ce = Math.cos(g.elevation), se = Math.sin(g.elevation);
  const tr = G.trunnion;
  const L = Math.abs(G.muzzle[2] - G.trunnion[2]);
  return { p: [tr[0], tr[1] + L * se, tr[2] + s * (L * ce - g.x)], dir: [0, se, s * ce] };
}

// ------------------------------------------------------------------ the drill

export function openPort(g, rate = GUN.lidRate) {
  g.lidTarget = 1;
  g.lidRate = rate;
  return ok();
}

export function closePort(g, rate = GUN.lidRate) {
  if (g.x < g.def.recoil * 0.8) return no('the gun is run out through the port: run it in first');
  g.lidTarget = 0;
  g.lidRate = rate;
  return ok();
}

export function runIn(g, rate = GUN.runRate) {
  if (g.firing || Math.abs(g.v) > 0.05) return no('it is recoiling');
  g.runTarget = g.def.recoil;
  g.runRate = rate;
  return ok();
}

export function runOut(g, rate = GUN.runRate) {
  if (g.firing || Math.abs(g.v) > 0.05) return no('it is recoiling');
  if (g.lid < 0.9) return no('the port is shut: open it first');
  g.runTarget = 0;
  g.runRate = rate;
  return ok();
}

const inboard = (g) => g.x >= g.def.recoil * 0.85;

export function sponge(g) {
  if (!inboard(g)) return no('the muzzle is outboard: run the gun in to sponge it');
  if (g.loaded.cartridge) return no('it is loaded: the sponge would ram the charge');
  g.loaded.sponged = true;
  g.foul = false;
  return ok();
}

export function loadCartridge(g) {
  if (!inboard(g)) return no('run the gun in to load it');
  if (!g.loaded.sponged || g.foul) return no('sponge it first: a spark left in a foul bore fires the cartridge');
  if (g.loaded.cartridge) return no('a cartridge is in already');
  g.loaded.cartridge = true;
  return ok();
}

export function loadWad(g) {
  if (!inboard(g)) return no('run the gun in to load it');
  if (!g.loaded.cartridge) return no('the cartridge first');
  g.loaded.wad = true;
  return ok();
}

export function loadShot(g) {
  if (!inboard(g)) return no('run the gun in to load it');
  if (!g.loaded.cartridge) return no('no powder in it: the cartridge first');
  if (g.loaded.shot) return no('a ball is in already');
  g.loaded.shot = true;
  return ok();
}

export function ram(g) {
  if (!inboard(g)) return no('run the gun in to ram it');
  if (!g.loaded.cartridge || !g.loaded.shot) return no('nothing to ram home: cartridge and shot first');
  g.loaded.rammed = true;
  return ok();
}

export function prime(g) {
  if (!g.loaded.rammed) return no('the charge is not rammed home');
  g.loaded.primed = true;
  return ok();
}

/** The quoin: the gun's elevation (rad, + up), within its range. */
export function elevate(g, rad) {
  g.elevation = Math.max(GUN.elevation[0], Math.min(GUN.elevation[1], rad));
  return ok({ elevation: g.elevation });
}

/**
 * Fire: the match (linstock: { lit, at: [x, y, z] ship frame, by: who holds it }) to the vent.
 * Refused unless primed, run out, its port open, the match lit and held at the touch-hole.
 */
export function fire(g, linstock) {
  if (g.firing) return no('it is going off');
  if (!g.loaded.primed) return no(g.loaded.cartridge ? 'not primed' : 'not loaded');
  if (g.lid < 0.9) return no('the port is shut');
  if (g.x > 0.08) return no('not run out');
  if (!linstock || !linstock.lit) return no('no lit match');
  if (!linstock.by) return no('the linstock must be held by a crewman');
  const v = ventOf(g);
  const d = Math.hypot(linstock.at[0] - v[0], linstock.at[1] - v[1], linstock.at[2] - v[2]);
  if (d > GUN.touch) return no(`the match is ${d.toFixed(2)} m from the touch-hole`);
  g.firing = { t: 0, by: linstock.by };
  g.events.push({ kind: 'vent', p: v });
  return ok();
}

/**
 * One step of a gun: its lid, its run on the tackles, the priming burning down, the shot (returns
 * { shot: { p, dir, v0, mass, calibre }, impulse (N·s along −axis) } when it goes off) and the
 * recoil against the breeching.
 */
export function stepGun(g, dt) {
  g.events.length = 0;
  const G = g.def;
  // the lid
  if (g.lid !== g.lidTarget) {
    const d = g.lidTarget - g.lid;
    g.lid += Math.sign(d) * Math.min(Math.abs(d), g.lidRate * dt);
  }
  let out = null;
  if (g.firing) {
    g.firing.t += dt;
    if (g.firing.t >= GUN.ignition) {
      const deck = G.deck === 'gun' ? 'gun' : 'upper';
      const B = shotOf(G);
      const v0 = B.v0;
      const charge = B.charge;
      const m = muzzleOf(g);
      const J = B.mass * v0 + charge * GUN.gasV;
      const mass = G.weight + GUN.carriage[deck];
      g.v = J / mass;
      g.firing = null;
      g.fired++;
      for (const k of GUN.steps) g.loaded[k] = false;
      g.foul = true;
      g.runTarget = null;
      g.maxRecoil = 0;
      g.events.push({ kind: 'muzzle', p: m.p, dir: m.dir });
      out = { shot: { p: m.p, dir: m.dir, v0, mass: B.mass, calibre: B.calibre }, impulse: J };
    }
  }
  // the recoil: rolling back on its trucks, the breeching taking it up at its length
  if (g.v !== 0 || g.x > G.recoil + 1e-4) {
    const deck = G.deck === 'gun' ? 'gun' : 'upper';
    const mass = G.weight + GUN.carriage[deck];
    const B = GUN.breeching;
    const c = 2 * B.zeta * Math.sqrt(B.k * mass);
    let left = dt;
    while (left > 1e-7) {
      const h = Math.min(1 / 480, left);
      left -= h;
      let f = -Math.sign(g.v) * GUN.rollFriction * mass * GRAV;
      const ext = g.x - (G.recoil + B.slack);
      if (ext > 0) f += -B.k * ext - c * g.v;
      const v1 = g.v + (f / mass) * h;
      // (friction stops it, it does not drive it back)
      g.v = Math.sign(v1) !== Math.sign(g.v) && ext <= 0 ? 0 : v1;
      g.x += g.v * h;
      g.maxRecoil = Math.max(g.maxRecoil, g.x);
      if (Math.abs(g.v) < 0.03 && ext < 0.01) {
        g.v = 0;
        break;
      }
    }
    if (g.x > G.recoil && g.v === 0) g.x = G.recoil;
    if (g.v === 0) g.events.push({ kind: 'still' });
  } else if (g.runTarget != null) {
    const d = g.runTarget - g.x;
    g.x += Math.sign(d) * Math.min(Math.abs(d), g.runRate * dt);
    if (Math.abs(g.runTarget - g.x) < 1e-4) g.runTarget = null;
  }
  return out;
}

// ------------------------------------------------------------------ the ball in flight

/** A ball out of a muzzle (world p, unit dir, its speed, and the ship's velocity added). */
export function makeBall(shot, pW, dirW, shipV, from) {
  return {
    p: pW.slice(), v: [dirW[0] * shot.v0 + shipV[0], dirW[1] * shot.v0 + shipV[1], dirW[2] * shot.v0 + shipV[2]],
    m: shot.mass, d: shot.calibre, t: 0, from, bounces: 0, path: [pW.slice()], done: false, start: pW.slice(),
  };
}

/**
 * One step of a ball: pieces at most `seg` m long, each tested against the sea (water(x, z) its
 * height), and the world (hit(p0, p1) → { p, n, i } the first voxel in the way, or null). The
 * outcome's events into ev: splash, ricochet, strike, sunk.
 */
export function stepBall(b, dt, { water, hit = null, strike = null, seg = 8 }, ev) {
  if (b.done) return b;
  const A = (Math.PI * b.d * b.d) / 4;
  let left = dt;
  while (left > 1e-7 && !b.done) {
    const sp = Math.hypot(b.v[0], b.v[1], b.v[2]);
    const h = Math.min(left, seg / Math.max(sp, 1));
    left -= h;
    b.t += h;
    // (gravity and the drag on the speed along its path, a sphere's by its Mach number: exact for the
    // drag over the piece: sim/projectiles.js)
    const p0 = stepProjectile(b, h, A > 0 ? { drag: { m: b.m, A, law: 'sphere', c: SOUND }, gravity: GRAV } : { gravity: GRAV });
    // the world in the way
    if (hit) {
      const H = hit(p0, b.p);
      if (H) {
        b.p = H.p.slice();
        b.path.push(b.p.slice());
        const r = strike ? strike(b, H) : null;
        if (!r?.through) {
          b.done = true;
          ev.push({ kind: 'strike', p: H.p.slice(), n: H.n, v: sp, E: 0.5 * b.m * sp * sp, broke: r?.broke ?? 0, mat: r?.mat });
          break;
        }
        ev.push({ kind: 'strike', p: H.p.slice(), n: H.n, v: sp, E: 0.5 * b.m * sp * sp, broke: r.broke, through: true, mat: r.mat });
        continue;
      }
    }
    const wy = water(b.p[0], b.p[2]);
    if (b.p[1] <= wy) {
      // where it met the surface
      const f = (p0[1] - water(p0[0], p0[2])) / Math.max(1e-6, p0[1] - b.p[1]);
      const t = Math.max(0, Math.min(1, f));
      const at = [p0[0] + (b.p[0] - p0[0]) * t, wy, p0[2] + (b.p[2] - p0[2]) * t];
      const vh = Math.hypot(b.v[0], b.v[2]);
      const graze = Math.atan2(-b.v[1], vh);
      const speed = Math.hypot(vh, b.v[1]);
      b.path.push(at.slice());
      // (the engine's impact on water, sim/ballistics.js resolveImpact class waterShot: a heavy ball
      // grazing the sea under its critical angle skips off it, slower, a little flatter; steeper it
      // goes in; a spent one (under ~90 m/s) goes in. Its own draws, not the world's: ballRand)
      const E = 0.5 * b.m * speed * speed;
      const R = speed > 90 ? resolveImpact({ cls: 'waterShot', d: [b.v[0] / speed, b.v[1] / speed, b.v[2] / speed], n: [0, 1, 0], v: speed, E, rand: (b.rand ??= ballRand(b)) }) : null;
      if (R?.outcome === 'ricochet') {
        b.p = at;
        b.p[1] = wy + 0.05;
        for (let k = 0; k < 3; k++) b.v[k] = R.dir[k] * R.v;
        b.bounces++;
        ev.push({ kind: 'ricochet', p: at, v: speed, graze, E });
      } else {
        b.p = at;
        b.done = true;
        ev.push({ kind: 'splash', p: at, v: speed, graze, E: 0.5 * b.m * speed * speed });
      }
      continue;
    }
    if (b.t > 30) {
      b.done = true;
      ev.push({ kind: 'lost', p: b.p.slice() });
    }
  }
  b.path.push(b.p.slice());
  if (b.path.length > 64) b.path.splice(1, b.path.length - 64);
  return b;
}

/** A ball's own random draws (its skips' scatter): seeded from where it was fired, the world's untouched. */
function ballRand(b) {
  let a = (Math.floor((b.path?.[0]?.[0] ?? b.p[0]) * 997) ^ Math.floor((b.path?.[0]?.[2] ?? b.p[2]) * 613) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The range of a ball fired level-ish (no sea in the way: to height y0 − drop), for the test of its drag. */
export function flightRange({ v0 = 480, elevation = 0, y0 = 3, mass = 8.2, calibre = 0.1323, drag = true, dt = 0.005 }) {
  const b = { p: [0, y0, 0], v: [v0 * Math.cos(elevation), v0 * Math.sin(elevation), 0], m: mass, d: drag ? calibre : 0, t: 0, done: false, path: [], bounces: 0 };
  const ev = [];
  while (!b.done && !ev.length && b.t < 60) stepBall(b, dt, { water: () => 0, seg: 4 }, ev);
  return { range: Math.hypot(b.p[0], b.p[2]), t: b.t, v: ev[0]?.v ?? 0, ricochet: ev[0]?.kind === 'ricochet' };
}

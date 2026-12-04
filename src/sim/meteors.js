import { natureOf, natureRand, columnY } from './nature.js';
import { isGround, lowerColumn, raiseColumn, isGroundTop } from './groundEdit.js';
import { explode } from './explosions.js';
import { shakeBlast } from './shake.js';
import { shockwave } from './impact.js';
import { cometDir } from './nightSky.js';
import { MAT } from './materials.js';

/**
 * Meteors that strike, meteor showers and comets (PLAN3 CZ).
 *
 *  - A strike (startMeteor): a body `size` m across (stony-iron, ~5000 kg/m³) comes down at an
 *    angle, a fireball streak over TRAIL.flight s from high over the world (drawn by
 *    render/natureFx.js), slowed by the air to its ground speed (km/s; the small ones that reach the
 *    ground arrive at a few km/s, not their 11–70 in space). Its energy E = ½·m·v² digs a crater
 *    (a simple bowl, radius ≈ cbrt(E / 4.6 MJ) m: as sim/explosions.js digs, its depth ~0.35 of its
 *    radius, the ground's shell kept: sim/groundEdit.js), throws a share of what it dug out as
 *    ejecta (fragments flying out and up, landing round it: sim/vessels.js) and heaps the rest
 *    into a raised rim; the bowl's floor glows hot. The blast (sim/explosions.js explode, its
 *    fireball, its flash, what it throws and lights) at a radius of about twice the crater's; its
 *    waves through the ground and air (sim/shake.js shakeBlast, at its own energy: the camera
 *    shakes, loose things jump), people knocked down round it (sim/impact.js shockwave); fires lit
 *    round it in the grass and the trees.
 *  - A shower (startShower): visual meteors from a radiant at `rate` a minute for `duration` s
 *    (drawn: render/natureFx.js), and now and then one that reaches the ground (`strikes`: how
 *    many, on average, the shower brings down; by default a rare one).
 *  - A comet (setComet): where it stands in the sky (az, alt °), its tail's length (°): the tail
 *    points away from the sun (sim/nightSky.js cometTail), drawn at night (render/natureFx.js).
 *
 * Cost: nothing without one; a strike's crater once, its fireball a step each while it flies.
 */
export const METEOR = {
  density: 5000, // kg/m³
  speed: 3, // km/s at the ground (slowed by the air)
  flight: 2.6, // s its streak takes, high over the world to the ground
  start: 1600, // m up it is first seen
  depth: 0.35, // the bowl's depth over its radius
  rim: 0.12, // the rim's height over the radius
  eject: 0.45, // of what is dug out, the share thrown as ejecta (the rest heaps the rim)
  maxEject: 300,
  fires: 6,
};

/** The energy (J) of a body d m across, its ground speed v km/s. */
export const meteorEnergy = (d, v = METEOR.speed) => 0.5 * METEOR.density * (Math.PI / 6) * d ** 3 * (v * 1000) ** 2;
/** Its crater's radius (m). */
export const craterRadius = (E) => Math.cbrt(E / 4.6e6);

/**
 * A meteor strike now: { at ([x, z]; else at random in the world), size (m, 0.5), speed (km/s at
 * the ground, 3), angle (° from the horizontal, 45), heading (° it comes from) }. Returns it.
 */
export function startMeteor(sim, o = {}) {
  const w = sim.world;
  const N = natureOf(w);
  const R = natureRand(w);
  const now = w.time ?? 0;
  const W = w.nx * w.h, D = w.nz * w.h;
  const at = Array.isArray(o.at) ? (o.at.length === 2 ? [o.at[0], o.at[1]] : [o.at[0], o.at[2]]) : [W * (0.2 + 0.6 * R()), D * (0.2 + 0.6 * R())];
  const cx = Math.max(0, Math.min(w.nx - 1, Math.floor(at[0] / w.h))), cz = Math.max(0, Math.min(w.nz - 1, Math.floor(at[1] / w.h)));
  const gy = w.colTop ? columnY(w, cx, cz) : 0;
  const size = Math.max(0.05, +(o.size ?? 0.5));
  const E = meteorEnergy(size, o.speed ?? METEOR.speed);
  const ang = (Math.max(10, Math.min(90, o.angle ?? 45)) * Math.PI) / 180;
  const head = ((o.heading ?? R() * 360) * Math.PI) / 180;
  const L = METEOR.start / Math.sin(ang);
  const to = [at[0], gy, at[1]];
  const from = [to[0] + Math.cos(head) * Math.cos(ang) * L, gy + METEOR.start, to[2] + Math.sin(head) * Math.cos(ang) * L];
  const M = { id: ++N.seq, kind: 'meteor', size, E, from, to, p: from.slice(), t0: now, flight: o.flight ?? METEOR.flight, R: craterRadius(E), done: false, hit: false };
  N.meteors.push(M);
  (w.events ??= []).push({ type: 'meteor', pos: from.slice(), time: now, size, energy: E, name: 'fireball' });
  return M;
}

/** A meteor shower now: { duration (s, 180), rate (a minute, 40), strikes (on average, 0.4), radiant: { az, alt } }. */
export function startShower(sim, o = {}) {
  const w = sim.world;
  const N = natureOf(w);
  const R = natureRand(w);
  const now = w.time ?? 0;
  N.shower = { t0: now, duration: o.duration ?? 180, rate: o.rate ?? 40, strikes: o.strikes ?? 0.4, radiant: o.radiant ?? { az: R() * 360, alt: 35 + 40 * R() }, visual: [], seq: 0, struck: 0 };
  (w.events ??= []).push({ type: 'meteorShower', pos: [0, 0, 0], time: now, rate: N.shower.rate });
  return N.shower;
}

/** The comet in the sky: { az (°, 120), alt (°, 25), tail (° long, 18), bright (0..1) }, or null (gone). */
export function setComet(w, o) {
  const N = natureOf(w);
  N.comet = o ? { az: o.az ?? 120, alt: o.alt ?? 25, tail: o.tail ?? 18, bright: o.bright ?? 1 } : null;
  if (N.comet) N.comet.dir = cometDir(N.comet);
  (w.events ??= []).push({ type: o ? 'comet' : 'cometGone', pos: [0, 0, 0], time: w.time ?? 0 });
  return N.comet;
}

export function stepMeteors(sim, dt) {
  const w = sim.world;
  const N = w.nature;
  const now = w.time ?? 0;
  const R = natureRand(w);
  // the shower: its meteors at its rate, now and then one that comes down
  const S = N.shower;
  if (S) {
    const on = now - S.t0 < S.duration;
    if (on) {
      const n = poissonStep(R, (S.rate / 60) * dt);
      for (let k = 0; k < n; k++) {
        // a streak away from the radiant (az, alt °), 5–25° long, 0.3–1 s
        const a = R() * Math.PI * 2, d0 = 5 + 40 * R(), len = 5 + 20 * R();
        S.visual.push({ id: ++S.seq, az: S.radiant.az, alt: S.radiant.alt, a, d0, len, t0: now, dur: 0.3 + 0.7 * R(), mag: -1 + 4 * R() });
        // (a rare one big enough to reach the ground: the shower's strikes over its meteors)
        const per = S.strikes / Math.max(1, (S.rate / 60) * S.duration);
        if (R() < per) {
          S.struck++;
          startMeteor(sim, { size: 0.25 + 0.5 * R(), heading: S.radiant.az + 180, angle: Math.max(20, S.radiant.alt) });
        }
      }
    }
    if (S.visual.length && now - S.visual[0].t0 > 2) S.visual = S.visual.filter((m) => now - m.t0 <= m.dur + 0.2);
    if (!on && !S.visual.length) {
      N.shower = null;
      (w.events ??= []).push({ type: 'meteorShowerOver', pos: [0, 0, 0], time: now, struck: S.struck });
    }
  }
  for (const M of N.meteors) {
    const u = Math.min(1, (now - M.t0) / M.flight);
    // (faster as it comes: seen far off first)
    const k = u * u * (1.6 - 0.6 * u);
    for (let c = 0; c < 3; c++) M.p[c] = M.from[c] + (M.to[c] - M.from[c]) * k;
    M.u = u;
    if (u >= 1 && !M.hit) {
      M.hit = true;
      M.hitT = now;
      impactAt(sim, M);
    }
    if (M.hit && now - M.hitT > 6) M.done = true;
  }
  if (N.meteors.some((M) => M.done)) N.meteors = N.meteors.filter((M) => !M.done);
}

/** A Poisson count for an expectation lam (small). */
function poissonStep(R, lam) {
  let n = 0, p = Math.exp(-lam), s = p;
  const u = R();
  while (u > s && n < 20) {
    n++;
    p *= lam / n;
    s += p;
  }
  return n;
}

/** The strike: the crater, its ejecta and rim, the blast and its waves, the fires. */
export function impactAt(sim, M) {
  const w = sim.world;
  const R = natureRand(w);
  const [x, gy, z] = M.to;
  const Rc = M.R;
  const now = w.time ?? 0;
  let dug = 0, thrown = 0, rimmed = 0;
  if (w.colTop && w.mat) {
    const { nx, nz, h } = w;
    const taken = [];
    const r0 = Math.ceil((Rc * 1.6) / h);
    const c0x = Math.floor(x / h), c0z = Math.floor(z / h);
    // the bowl
    for (let dz = -r0; dz <= r0; dz++)
      for (let dx = -r0; dx <= r0; dx++) {
        const cx = c0x + dx, cz = c0z + dz;
        if (cx < 1 || cz < 1 || cx >= nx - 1 || cz >= nz - 1) continue;
        const r = Math.hypot((cx + 0.5) * h - x, (cz + 0.5) * h - z);
        if (r >= Rc) continue;
        const d = METEOR.depth * Rc * (1 - (r / Rc) ** 2);
        const k = Math.round(d / h);
        if (k > 0 && isGroundTop(w, cx, cz)) dug += lowerColumn(w, cx, cz, k, { taken });
        // the floor hot (it glows, then cools)
        const t = w.colTop[cx + nx * cz];
        if (t >= 0) {
          const i = cx + nx * (t + w.ny * cz);
          if (isGround(w.mat[i])) {
            w.temp[i] = w.skin[i] = Math.max(w.temp[i], 400 + 500 * (1 - r / Rc));
            w.char[i] = Math.max(w.char[i], 0.6);
          }
        }
      }
    // ejecta: a share of it thrown out and up (fragments that land round it)
    const nThrow = Math.min(METEOR.maxEject, Math.round(taken.length * METEOR.eject));
    for (let k = 0; k < nThrow; k++) {
      const q = taken[Math.floor(R() * taken.length)];
      const a = Math.atan2(q.p[2] - z, q.p[0] - x) + (R() - 0.5) * 0.6;
      const sp = Math.sqrt(9.81 * Rc * (1 + 2.5 * R()));
      w.debris.push({ p: [q.p[0], gy + h, q.p[2]], v: [Math.cos(a) * sp * 0.7, sp * (0.6 + 0.4 * R()), Math.sin(a) * sp * 0.7], mat: q.mat, temp: 200, skin: 300, fuel: 0, moist: 0, melt: 0, char: 0.5, tmax: 0, flags: 0, dens: 1, owner: -1, tint: q.tint, age: 0 });
      thrown++;
    }
    // the rim: the rest heaped round it, highest at its edge
    const vol = Math.max(0, taken.length - nThrow);
    const rimCols = [];
    for (let dz = -r0; dz <= r0; dz++)
      for (let dx = -r0; dx <= r0; dx++) {
        const cx = c0x + dx, cz = c0z + dz;
        if (cx < 1 || cz < 1 || cx >= nx - 1 || cz >= nz - 1) continue;
        const r = Math.hypot((cx + 0.5) * h - x, (cz + 0.5) * h - z);
        if (r < Rc || r > Rc * 1.6) continue;
        rimCols.push([cx, cz, Math.exp(-(((r - Rc) / (0.25 * Rc)) ** 2))]);
      }
    const wsum = rimCols.reduce((s, c) => s + c[2], 0) || 1;
    const rimMat = taken.length ? taken[0].mat : MAT.soil;
    const rimTint = taken.length ? taken[Math.floor(taken.length / 2)].tint : null;
    for (const [cx, cz, wt] of rimCols) {
      const k = Math.min(Math.round((METEOR.rim * Rc) / h + 0.4), Math.round((vol * wt) / wsum + R() * 0.6));
      if (k > 0 && isGroundTop(w, cx, cz)) rimmed += raiseColumn(w, cx, cz, k, rimMat, rimTint);
    }
    w.listDirty = true;
    w.structureDirty = true;
  }
  // the blast at its place (its fireball, flash, what it throws and lights), at a radius a little
  // past the crater's (what is further off is the shockwave's); its waves at its own energy;
  // people knocked down round it
  const Eb = 1000 * ((1.3 * Rc) / 0.4) ** 3;
  const c = [x, gy + 0.6, z];
  if (sim.ignite && w.solids) explode(sim, c, Eb, { name: 'meteor' });
  shakeBlast(sim, c, M.E, { kind: 'blast' });
  shockwave(sim, w, c, M.E, Rc * 5);
  // fires lit round it (the grass, the trees: what can burn)
  let lit = 0;
  if (sim.ignite)
    for (let k = 0; k < METEOR.fires; k++) {
      const a = R() * Math.PI * 2, r = Rc * (1.1 + 1.5 * R());
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const cx = Math.floor(px / w.h), cz = Math.floor(pz / w.h);
      if (!w.colTop || cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
      const py = columnY(w, cx, cz);
      if (sim.ignite([px, py - w.h * 0.5, pz], Math.max(1, w.h * 2))) lit++;
    }
  M.dug = dug;
  M.thrownOut = thrown;
  M.rim = rimmed;
  M.lit = lit;
  (w.events ??= []).push({ type: 'meteorImpact', pos: [x, gy, z], time: now, energy: M.E, crater: +Rc.toFixed(1), dug, lit });
}

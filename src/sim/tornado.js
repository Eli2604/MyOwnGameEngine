import { MATERIALS, MAT } from './materials.js';
import { F_LIQUID, F_FALLING } from './world.js';
import { airStirAt, swirlSpeed } from './stirrers.js';
import { launchVoxel } from './vessels.js';
import { knockBack } from './impact.js';
import { natureOf, natureRand, findRefuge, dustAt, columnY } from './nature.js';
import { isGround } from './groundEdit.js';
import { groundAt as lookup } from './ground.js';
import { timeOf } from './clock.js';
import { windHeading } from './wind.js';

/**
 * Tornadoes and dust devils (PLAN3 CZ): a wind hose (sim/stirrers.js 'hose': a Lamb–Oseen vortex
 * going round a vertical axis, inflow along the ground, an updraft in its core; into the air model,
 * so fire, smoke, foliage, sand and everything that reads sim/airAt.js feel it; drawn as its funnel
 * of dust and condensation by render/stirrers.js) that travels over the land on a wandering path
 * and lives its life (spinning up, then dying away). Here, besides:
 *
 *  - Its strength: the Enhanced Fujita scale's 3-second gusts, EF0 33 m/s to EF5 95; its core
 *    wider the stronger it is (TORNADO.ef); a dust devil (strength −1) 12 m/s round a 3 m core,
 *    40 m high, out of a hot, dry, still afternoon over bare dry ground.
 *  - Its path: a heading that wanders (a random walk on it) and drifts with the weather's wind, at
 *    its travel speed (10–15 m/s a tornado, 2–5 a dust devil), leaving the world or dying.
 *  - What it takes up: the air's drag on a body, ½·ρ·C_d·A·u², against its weight and its grip on
 *    the ground, its updraft's under it. A man (80 kg, ~0.7 m², C_d 1.2) is dragged off his feet
 *    past ~30 m/s and lifted past ~35; a car (1.5 t, ~4 m² side-on, C_d 0.8) slides past ~50 and
 *    is lifted past ~65 (EF3: "heavy cars lifted and thrown"); a lorry or a tank hardly ever. Lifted, they go round with it and up, then are thrown out along the wind
 *    (a man as a body: sim/thrown.js, his landing his harm; a car crashes down where it lands).
 *    Light loose things are whirled by sim/stirrers.js (the same drag, against their weight).
 *  - Damage along its path (four times a second): the columns under its core and round it: what
 *    is built and the trees' crowns, past what each stands (TORNADO.cap, m/s), torn off and thrown
 *    with the wind (fragments: sim/vessels.js); dust and leaves whipped up.
 *  - People near it run from it (away, into the open).
 *
 * Cost: nothing without one; with one, the hose in the air model, the columns under it and the
 * people and cars within its reach four times a second.
 */
export const TORNADO = {
  ef: [
    { spin: 33, radius: 15, height: 300 },
    { spin: 43, radius: 22, height: 350 },
    { spin: 55, radius: 30, height: 400 },
    { spin: 67, radius: 38, height: 450 },
    { spin: 81, radius: 46, height: 500 },
    { spin: 95, radius: 55, height: 550 },
  ],
  devil: { spin: 12, radius: 3, height: 40, travel: 3, life: 90 },
  travel: 12, // m/s
  life: 120, // s
  every: 0.25,
  // what a part stands (m/s of wind) before it is torn off
  cap: { leaves: 22, needles: 25, twigs: 30, shingles: 35, tiles: 38, plaster: 40, glass: 38, ceilingTile: 30, fabric: 25, paper: 15, wood: 48, pine: 50, oak: 55, bark: 50, deadWood: 40, brick: 70, stone: 80, ashlar: 85, sandstone: 70, concrete: 90, steel: 110, steelProfile: 110, aluminium: 80 },
  maxTear: 300,
  personKg: 80, personA: 0.7, personCd: 1.2,
  carA: 4, carCd: 0.8, mu: 0.6,
  // dust devils: on a hot, dry, still, sunny afternoon over dry bare ground
  devilEvery: 5, devilChance: 0.04, devilMax: 2, devilAmbient: 30, devilHumidity: 0.35,
};
const RHO = 1.225;
const G = 9.81;

/**
 * A tornado now: { at ([x, z]: where it touches down; else at the world's upwind edge), strength
 * (EF 0..5, 2; −1: a dust devil), heading (° the way it goes, 0 = +x, 90 = +z; else with the wind),
 * travel (m/s), life (s) }.
 */
export function startTornado(sim, o = {}) {
  const w = sim.world;
  const N = natureOf(w);
  const R = natureRand(w);
  const now = w.time ?? 0;
  const devil = (o.strength ?? 2) < 0;
  const ef = devil ? null : TORNADO.ef[Math.max(0, Math.min(5, Math.round(o.strength ?? 2)))];
  const S = devil ? TORNADO.devil : ef;
  const W = sim.weather ?? {};
  const size = [w.nx * w.h, 0, w.nz * w.h];
  // its way: given, or with the wind (towards the way the wind blows), or across the world
  let head = o.heading != null ? (o.heading * Math.PI) / 180 : W.windSpeed > 0.5 ? ((W.windDir ?? 0) * Math.PI) / 180 : R() * Math.PI * 2;
  let at = Array.isArray(o.at) ? (o.at.length === 2 ? [o.at[0], o.at[1]] : [o.at[0], o.at[2]]) : null;
  if (!at) {
    // (touching down on the upwind side, a little in)
    const m = Math.min(size[0], size[2]) * 0.15;
    at = [size[0] / 2 - Math.cos(head) * (size[0] / 2 - m), size[2] / 2 - Math.sin(head) * (size[2] / 2 - m)];
    if (devil) at = [size[0] * (0.2 + 0.6 * R()), size[2] * (0.2 + 0.6 * R())];
  }
  const scale = devil ? 0.6 + 0.8 * R() : 1;
  const gy = groundAt(w, at[0], at[1]);
  const s = {
    kind: 'hose', p0: [at[0], gy, at[1]], p: [at[0], gy, at[1]], radius: (o.radius ?? S.radius) * (devil ? scale : 1), height: S.height * (devil ? scale : 1), spin: 0.5,
    updraft: 0, dir: o.dir ?? 1, travel: 0, heading: 0, dust: true, nature: true,
  };
  (w.stirrers ??= []).push(s);
  const V = {
    id: ++N.seq, kind: devil ? 'dustDevil' : 'tornado', ef: devil ? -1 : TORNADO.ef.indexOf(ef), s, spin: S.spin * (devil ? scale : 1), head, travel: o.travel ?? (devil ? TORNADO.devil.travel : TORNADO.travel),
    t0: now, life: o.life ?? (devil ? TORNADO.devil.life : TORNADO.life), acc: TORNADO.every, torn: 0, lifted: 0, thrown: 0, held: [], path: [[at[0], at[1]]],
  };
  N.tornadoes.push(V);
  (w.events ??= []).push({ type: V.kind, pos: s.p.slice(), time: now, ef: V.ef, name: devil ? 'dust devil' : `EF${V.ef} tornado` });
  return V;
}

/** The ground's height under (x, z): its highest ground voxel (under a roof too). */
function groundAt(w, x, z) {
  if (!w.colTop) return 0;
  const cx = Math.max(0, Math.min(w.nx - 1, Math.floor(x / w.h))), cz = Math.max(0, Math.min(w.nz - 1, Math.floor(z / w.h)));
  // (sim/ground.js: the terrain only, under a roof too)
  return lookup(w, (cx + 0.5) * w.h, (cz + 0.5) * w.h, NATURAL)?.y ?? columnY(w, cx, cz);
}
const NATURAL = { natural: true, through: 'none', ice: false, bodies: false, sea: false };

export function stepTornadoes(sim, dt) {
  const w = sim.world;
  const N = w.nature;
  const now = w.time ?? 0;
  const R = natureRand(w);
  const W = sim.weather ?? {};
  const size = [w.nx * w.h, w.nz * w.h];
  for (const V of N.tornadoes) {
    const s = V.s;
    const age = now - V.t0;
    // its life: spinning up over 4 s, dying away over its last 8
    const k = Math.min(1, age / 4) * Math.max(0, Math.min(1, (V.life - age) / 8));
    s.spin = Math.max(0.5, V.spin * k);
    s.updraft = 0.45 * s.spin;
    // its way: wandering, drifting with the wind
    V.head += (R() - 0.5) * 0.6 * Math.sqrt(dt) + 0.02 * Math.sin(age * 0.3) * dt;
    if (W.windSpeed > 0.5) {
      const [ux, uz] = windHeading(W);
      V.head += Math.sin(Math.atan2(uz, ux) - V.head) * 0.05 * dt;
    }
    s.p0[0] += Math.cos(V.head) * V.travel * k * dt;
    s.p0[2] += Math.sin(V.head) * V.travel * k * dt;
    s.p0[1] = groundAt(w, s.p0[0], s.p0[2]);
    s.p = s.p0.slice();
    const last = V.path[V.path.length - 1];
    if (Math.hypot(s.p0[0] - last[0], s.p0[2] - last[1]) > 5) V.path.push([s.p0[0], s.p0[2]]);
    // out of the world (a margin of its reach), or its life over
    const out = s.p0[0] < -s.radius * 3 || s.p0[2] < -s.radius * 3 || s.p0[0] > size[0] + s.radius * 3 || s.p0[2] > size[1] + s.radius * 3;
    if (out || age >= V.life) V.done = true;
    hold(sim, V, dt, now);
    V.acc += dt;
    if (V.acc >= TORNADO.every && !V.done) {
      const span = V.acc;
      V.acc = 0;
      tear(sim, V, span);
      grab(sim, V, now);
      if (R() < span * (V.ef < 0 ? 3 : 8)) dustAt(w, [s.p0[0] + (R() - 0.5) * s.radius * 2, s.p0[1], s.p0[2] + (R() - 0.5) * s.radius * 2], [150, 128, 100], V.ef < 0 ? 2 : 5, 2 + s.spin * 0.08);
    }
  }
  const done = N.tornadoes.filter((V) => V.done);
  if (done.length) {
    for (const V of done) {
      for (const h of V.held) release(sim, V, h, now);
      V.held = [];
      const i = w.stirrers.indexOf(V.s);
      if (i >= 0) w.stirrers.splice(i, 1);
      (w.events ??= []).push({ type: V.kind + 'Over', pos: V.s.p0.slice(), time: now, torn: V.torn, lifted: V.lifted, path: V.path.length });
    }
    N.tornadoes = N.tornadoes.filter((V) => !V.done);
  }
}

/** What is built and the trees' crowns under it, past what each stands, torn off with the wind. */
function tear(sim, V, span) {
  const w = sim.world;
  if (!w.mat) return;
  const s = V.s;
  const { nx, ny, nz, h, mat, flags } = w;
  const R = natureRand(w);
  const reach = s.radius * 1.6;
  const x0 = Math.max(0, Math.floor((s.p0[0] - reach) / h)), x1 = Math.min(nx - 1, Math.floor((s.p0[0] + reach) / h));
  const z0 = Math.max(0, Math.floor((s.p0[2] - reach) / h)), z1 = Math.min(nz - 1, Math.floor((s.p0[2] + reach) / h));
  const y1 = Math.min(ny - 1, Math.floor((s.p0[1] + Math.min(s.height, 60)) / h));
  const u = [0, 0, 0];
  let torn = 0;
  const p = [0, 0, 0];
  for (let cz = z0; cz <= z1 && torn < TORNADO.maxTear; cz++)
    for (let cx = x0; cx <= x1 && torn < TORNADO.maxTear; cx++) {
      const top = w.colTop[cx + nx * cz];
      const r = Math.hypot((cx + 0.5) * h - s.p0[0], (cz + 0.5) * h - s.p0[2]);
      const v0 = swirlSpeed(r, s.radius, s.spin) + V.travel * 0.5;
      if (v0 < 20) continue;
      // the exposed parts of the column: its top few voxels, and its sides down to the ground
      for (let y = Math.min(top, y1); y > 0 && torn < TORNADO.maxTear; y--) {
        const i = cx + nx * (y + ny * cz);
        const m = mat[i];
        if (!m) continue;
        if (isGround(m) || flags[i] & (F_LIQUID | F_FALLING)) break;
        const cap = TORNADO.cap[MATERIALS[m].name] ?? 60;
        if (v0 < cap) continue;
        // (each part a chance a pass: the stronger the wind over what it stands, the sooner)
        if (R() > Math.min(1, ((v0 - cap) / cap) * 3 * span * 4)) continue;
        p[0] = (cx + 0.5) * h;
        p[1] = (y + 0.5) * h;
        p[2] = (cz + 0.5) * h;
        airStirAt(w, p, u);
        if (m === MAT.leaves || m === MAT.needles) w.clearVoxel(i); // (shredded: to the litter)
        else launchVoxel(w, i, [u[0] * 0.5, Math.max(2, u[1] * 0.5 + 3), u[2] * 0.5]);
        torn++;
      }
    }
  if (torn) {
    V.torn += torn;
    w.structureDirty = true;
    w.listDirty = true;
  }
}

/** The drag (N) of a wind u (m/s) on a body of area A, drag coefficient Cd. */
export const dragOf = (u, A, Cd) => 0.5 * RHO * Cd * A * u * u;

/** People and cars within its reach: dragged, lifted into it; the rest run from it. */
function grab(sim, V, now) {
  const w = sim.world;
  const s = V.s;
  const u = [0, 0, 0];
  const R = natureRand(w);
  const reach = s.radius * 6;
  for (const e of w.enemies ?? []) {
    if (e.dead || !e.p || e.thrown || e.tornado || e.vehicle || e.inCar) continue;
    const d = Math.hypot(e.p[0] - s.p0[0], e.p[2] - s.p0[2]);
    if (d > reach * 2) continue;
    // (run from it: away, into the open)
    if (!e.refuge || e.refuge.why !== 'tornado') {
      const spot = findRefuge(w, e.p, 'open', 50, s.p0);
      if (spot) e.refuge = { p: spot, why: 'tornado', until: now + 30 };
    }
    if (d > reach) continue;
    airStirAt(w, [e.p[0], e.p[1] + 1, e.p[2]], u);
    const sp = Math.hypot(u[0], u[2]);
    const F = dragOf(Math.hypot(u[0], u[1], u[2]), TORNADO.personA, TORNADO.personCd) + (u[1] > 0 ? dragOf(u[1], TORNADO.personA * 0.4, 1) : 0);
    const m = TORNADO.personKg + (e.kitKg ?? 0);
    if (F > m * G) {
      // taken up into it
      const a = Math.atan2(e.p[2] - s.p0[2], e.p[0] - s.p0[0]);
      V.held.push({ who: e, type: 'man', r: Math.max(s.radius * 0.6, Math.min(d, s.radius * 1.2)), a, y: e.p[1] - s.p0[1], t: 0, hold: 2.5 + 3 * R(), m });
      e.tornado = V.id;
      V.lifted++;
      (w.events ??= []).push({ type: 'liftedByTornado', pos: e.p.slice(), time: now, name: e.name ?? 'someone' });
    } else if (F > TORNADO.mu * m * G * 0.6 && sp > 1) {
      // dragged off his feet: stumbling along with it
      knockBack(w, e, { knock: F > TORNADO.mu * m * G ? 'knockdown' : 'stagger', dv: Math.min(3, F / m), dir: [u[0] / sp, 0.1, u[2] / sp] }, now);
      e.p[0] += (u[0] / sp) * Math.min(1.5, F / m) * TORNADO.every;
      e.p[2] += (u[2] / sp) * Math.min(1.5, F / m) * TORNADO.every;
    }
  }
  for (const c of w.cars ?? []) {
    if (c.tornado || c.dead) continue;
    const cp = [c.x ?? 0, c.y ?? 0, c.z ?? 0];
    const d = Math.hypot(cp[0] - s.p0[0], cp[2] - s.p0[2]);
    if (d > reach) continue;
    airStirAt(w, [cp[0], cp[1] + 1, cp[2]], u);
    const sp = Math.hypot(u[0], u[2]);
    const m = c.spec?.mass ?? c.mass ?? 1500;
    const F = dragOf(Math.hypot(u[0], u[1], u[2]), TORNADO.carA, TORNADO.carCd) + (u[1] > 0 ? dragOf(u[1], TORNADO.carA * 2, 1) : 0);
    if (F > m * G) {
      V.held.push({ who: c, type: 'car', r: Math.max(s.radius * 0.6, Math.min(d, s.radius)), a: Math.atan2(cp[2] - s.p0[2], cp[0] - s.p0[0]), y: cp[1] - s.p0[1], t: 0, hold: 2 + 2 * R(), m });
      c.tornado = V.id;
      V.lifted++;
      (w.events ??= []).push({ type: 'liftedByTornado', pos: cp, time: now, name: c.name ?? 'car' });
    } else if (F > TORNADO.mu * m * G && sp > 1) {
      // sliding: the wind's push over its tyres' grip
      const a = (F - TORNADO.mu * m * G) / m;
      c.vx = (c.vx ?? 0) + (u[0] / sp) * a * TORNADO.every;
      c.vz = (c.vz ?? 0) + (u[2] / sp) * a * TORNADO.every;
      c.windPushed = true;
    }
  }
}

/** Those it holds: round it and up, then thrown out. */
function hold(sim, V, dt, now) {
  if (!V.held.length) return;
  const s = V.s;
  const keep = [];
  for (const H of V.held) {
    H.t += dt;
    const vt = swirlSpeed(H.r, s.radius, s.spin) * 0.6;
    // (the way the hose turns: sim/stirrers.js hoseWind, (sin a, −cos a) for dir 1)
    H.a -= ((s.dir ?? 1) * vt * dt) / Math.max(1, H.r);
    H.y = Math.min(H.y + (H.type === 'car' ? 2 : 4) * dt, H.type === 'car' ? 12 : 25);
    const x = s.p0[0] + Math.cos(H.a) * H.r, z = s.p0[2] + Math.sin(H.a) * H.r;
    if (H.type === 'man') {
      const e = H.who;
      e.p[0] = x;
      e.p[2] = z;
      e.p[1] = s.p0[1] + H.y;
      e.limp = { v: [Math.sin(H.a) * vt, 4, -Math.cos(H.a) * vt] };
      e.stunnedUntil = Math.max(e.stunnedUntil ?? 0, now + 1);
      e.moving = false;
    } else {
      const c = H.who;
      c.x = x;
      c.z = z;
      c.y = s.p0[1] + H.y;
      c.vx = c.vz = 0;
    }
    if (H.t >= H.hold || V.done) release(sim, V, H, now);
    else keep.push(H);
  }
  V.held = keep;
}

/** Thrown out of it: along the wind going round, outwards and up. */
function release(sim, V, H, now) {
  const w = sim.world;
  const s = V.s;
  const vt = swirlSpeed(H.r, s.radius, s.spin) * (H.type === 'car' ? 0.25 : 0.45);
  const d = s.dir ?? 1;
  const tx = Math.sin(H.a) * d, tz = -Math.cos(H.a) * d;
  const ox = Math.cos(H.a), oz = Math.sin(H.a);
  const v = [tx * vt + ox * 4 + Math.cos(V.head) * V.travel, 3, tz * vt + oz * 4 + Math.sin(V.head) * V.travel];
  if (H.type === 'man') {
    const e = H.who;
    e.tornado = null;
    const L = Math.hypot(v[0], v[2]) || 1;
    e.thrown = { kind: 'tornado', phase: 'air', at: 0, start: now, dir: [v[0] / L, v[2] / L], c: [e.p[0], e.p[1] + 0.97, e.p[2]], v, power: 1, from: s.p0[1], downUntil: now + 3, rolled: 0, walls: 0, landings: 0 };
    e.limp = { v: v.slice() };
  } else {
    const c = H.who;
    c.tornado = null;
    // (it comes down where the throw takes it: crashed)
    const T = (v[1] + Math.sqrt(v[1] * v[1] + 2 * G * Math.max(0, c.y - s.p0[1]))) / G;
    c.x += v[0] * T * 0.6;
    c.z += v[2] * T * 0.6;
    c.y = groundAt(w, c.x, c.z);
    c.vx = v[0] * 0.2;
    c.vz = v[2] * 0.2;
    c.crashed = (c.crashed ?? 0) + 1;
    (w.events ??= []).push({ type: 'carDropped', pos: [c.x, c.y, c.z], time: now, name: c.name ?? 'car' });
  }
  V.thrown++;
  (w.events ??= []).push({ type: 'thrownByTornado', pos: H.type === 'man' ? H.who.p.slice() : [H.who.x, H.who.y, H.who.z], time: now, what: H.type });
}

/** A dust devil now and then: a hot, dry, still, sunny afternoon over dry bare ground. */
export function maybeDustDevil(sim, dt) {
  const w = sim.world;
  w._devilT = (w._devilT ?? 0) + dt;
  if (w._devilT < TORNADO.devilEvery) return;
  w._devilT = 0;
  const W = sim.weather;
  if (!W || w.indoor || w.vacuum || !w.colTop || w.noDustDevils) return;
  if (!((W.ambient ?? 15) >= TORNADO.devilAmbient && (W.humidity ?? 0.6) <= TORNADO.devilHumidity && (W.sunshine ?? 0) >= 0.6 && (W.windSpeed ?? 0) <= 6 && !(W.rain > 0))) return;
  const hr = timeOf(W).hour;
  if (hr < 11 || hr > 18) return;
  if ((w.nature?.tornadoes ?? []).filter((V) => V.ef < 0).length >= TORNADO.devilMax) return;
  const R = natureRand(w);
  if (R() > TORNADO.devilChance) return;
  // dry bare ground: sand, soil, ash (not grass, not wet)
  for (let k = 0; k < 20; k++) {
    const cx = Math.floor(w.nx * (0.15 + 0.7 * R())), cz = Math.floor(w.nz * (0.15 + 0.7 * R()));
    const y = w.colTop[cx + w.nx * cz];
    if (y < 0) continue;
    const i = cx + w.nx * (y + w.ny * cz);
    const n = MATERIALS[w.mat[i]]?.name ?? '';
    if (!/Sand|soil|ash|tephra/.test(n) || (w.moist?.[i] ?? 0) > 0.08) continue;
    startTornado(sim, { strength: -1, at: [(cx + 0.5) * w.h, (cz + 0.5) * w.h] });
    return;
  }
}

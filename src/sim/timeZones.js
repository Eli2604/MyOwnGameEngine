import { gravityWeight, gravityAt, installGravity, hasGravityZones } from './gravity.js';

/**
 * Time zones (models/timeZone.js; the time spell, ai/zoneMagic.js): a box or a sphere with a soft
 * edge whose time runs at its own rate: 0 stasis (frozen), under 1 slow, 1 as outside, over 1 fast.
 * w.timeZones: [{ params: { shape, width, height, depth, edge, rate }, c, across, fade?, spell? }]
 * (the same frame as the gravity zones: sim/gravity.js gravityWeight). Nothing here costs a thing
 * while there is no zone: every consumer checks w.timeZones (or the per-thing rate set here is gone).
 *
 * The rate at a point blends the zones over it by their weight (their edge's smoothstep times the
 * spell's fade), so what crosses an edge changes speed smoothly, never in a jump.
 *
 * Who runs at his rate, and how:
 *  - the men, dogs and animals: their AI steps with dt × e.timeRate (ai/enemies.js, ai/squad.js,
 *    sim/dogs.js, sim/animals.js), their clips too (render/enemies.js); in stasis (rate < STILL)
 *    they are held where they are, their AI not run;
 *  - the rigid bodies, vehicles and ragdolls: each body's own scaled step (physics/world.js
 *    b.timeRate, set by zonePhysics); in stasis a body is fixed (an immovable wall to the rest);
 *  - grenades, arrows, rockets (sim/explosions.js: each its scaled dt, the fuse too); bullets
 *    (sim/wounds.js shoot): a round's way into a slow zone ends at its edge and it goes on as a
 *    slow projectile ('round', crawling through, seen; hung in stasis), and out again as a shot;
 *  - debris, shards, leaves, water drops (their own steps: dt × the rate at each);
 *  - the voxels: the solids' heat and fire (sim/simulation.js solidPassA/B: dt × the rate of the
 *    air cell over each voxel), the air's heat, smoke, flames, steam, gas and oxygen (zoneAir:
 *    each zone cell's change in an air step scaled by its rate: frozen in stasis, twice as fast
 *    at 2), its flow (the air's velocity there × the rate);
 *  - sound: the events from inside carry their rate (audio/sound.js: pitched down or up).
 *
 *   hasTimeZones(w), timeRateAt(w, p), localDt(w, p, dt)
 *   zonePhysics(pw, w)            a physics world feels the gravity and time zones
 *   stepZoneRates(sim)            per motion step: the rates of the men, dogs, animals; the events stamped
 *                                 (and first stepZoneDelays(w): a placed zone with a delay coming on)
 *   zoneAirVelocity(w, windAt)    sim/air.js, after the velocity: buoyancy by the local gravity (the
 *                                 wind apart: windAt(a, out)), the flow × the rate
 *   zoneAirBegin(sim) / zoneAirEnd(sim)   round the air step: its change in the zone cells × their rate
 *   voxelRates(w)                 the rate per air cell (the solid passes' per-voxel dt), null without zones
 */
export const STILL = 0.02;

export const hasTimeZones = (w) => !!w?.timeZones?.length;

/** The rate of time at p (1 outside every zone). */
export function timeRateAt(w, p) {
  const Zs = w?.timeZones;
  if (!Zs) return 1;
  let r = 1;
  for (let k = 0; k < Zs.length; k++) {
    const Z = Zs[k];
    const f = gravityWeight(Z, p) * (Z.fade ?? 1);
    if (f <= 0) continue;
    r += (Math.max(0, Z.params.rate) - r) * f;
  }
  return r < 0 ? 0 : r;
}

/** The dt of something at p this step (dt itself without zones). */
export const localDt = (w, p, dt) => (w?.timeZones ? dt * timeRateAt(w, p) : dt);

/**
 * A physics world (physics/world.js) feels the zones: the gravity's difference as a force
 * (sim/gravity.js installGravity), and each body's time rate (b.timeRate; held still in stasis).
 * Once per world; nothing per body while there are no zones (a body's rate taken off once).
 */
export function zonePhysics(pw, w) {
  if (!pw) return;
  if (w.gravityZones) installGravity(pw, w);
  if (pw._zoneTime || !w.timeZones) return;
  pw._zoneTime = true;
  pw.forceGenerators.push((b) => {
    if (!w.timeZones?.length) {
      if (b.timeRate !== undefined) b.timeRate = undefined;
      return;
    }
    const r = timeRateAt(w, b.pos);
    b.timeRate = r === 1 ? undefined : r;
    if (r < STILL) b.im = 0; // (in stasis: fixed, what hits it stops on it)
  });
}

const PEOPLE = ['enemies', 'dogs', 'animals'];
const HIP = [0, 0, 0];

/** How long a placed zone with a delay takes to come on (s). */
export const DELAY_RAMP = 0.5;

/**
 * Placed zones with a delay (params.delay s: models/timeZone.js): off (fade 0) till then, coming on
 * over DELAY_RAMP s (a spell's zone has its own fade: ai/zoneMagic.js).
 */
export function stepZoneDelays(w) {
  const t = w.time ?? 0;
  for (const Zs of [w.timeZones, w.gravityZones]) {
    if (!Zs) continue;
    for (const Z of Zs) {
      const d = Z.params.delay;
      if (!(d > 0) || Z.spell) continue;
      const u = Math.max(0, Math.min(1, (t - d) / DELAY_RAMP));
      Z.fade = u * u * (3 - 2 * u);
    }
  }
}

/** Per motion step: the rate each man, dog and animal runs at; the new events stamped with theirs. */
export function stepZoneRates(sim) {
  const w = sim.world;
  if (w.timeZones || w.gravityZones) stepZoneDelays(w);
  const on = hasTimeZones(w);
  if (!on && !w._timeRates) return;
  w._timeRates = on;
  for (const key of PEOPLE)
    for (const e of w[key] ?? []) {
      if (!e?.p) continue;
      if (!on) {
        if (e.timeRate !== undefined) e.timeRate = undefined;
        continue;
      }
      HIP[0] = e.p[0];
      HIP[1] = e.p[1] + 1;
      HIP[2] = e.p[2];
      const r = timeRateAt(w, HIP);
      e.timeRate = r === 1 ? undefined : r;
    }
  // the events of this step from inside a zone: their rate (audio/sound.js pitches them)
  const ev = w.events ?? [];
  if ((w._rateEv ?? 0) > ev.length) w._rateEv = 0;
  for (let k = w._rateEv ?? 0; k < ev.length; k++) {
    const E = ev[k];
    const p = E?.pos ?? E?.p;
    if (on && p && p.length === 3 && E.rate === undefined) {
      const r = timeRateAt(w, p);
      if (r !== 1) E.rate = r;
    }
  }
  w._rateEv = ev.length;
}

// ------------------------------------------------------------------ the air in the zones

const zoneKey = (zones) => zones.map((Z) => {
  const P = Z.params;
  return [Z.c[0], Z.c[1], Z.c[2], P.width, P.height, P.depth, P.edge, P.shape, P.rate, P.strength, P.radial, P.dirX, P.dirY, P.dirZ, Math.round((Z.fade ?? 1) * 20)].join(',');
}).join(';');

/** The air cells under any zone: their index, time rate, and the way (and strength) up for buoyancy. */
export function buildZoneAir(w) {
  const { anx, any, anz, ah } = w;
  const zones = [...(w.gravityZones ?? []), ...(w.timeZones ?? [])];
  const key = zoneKey(zones);
  if (w.zoneAir && w.zoneAir.key === key) return w.zoneAir;
  const mark = (w._zoneMark ??= new Uint8Array(w.NA));
  const cells = [];
  const p = [0, 0, 0], g = [0, 0, 0];
  for (const Z of zones) {
    const P = Z.params;
    const r = P.shape === 'sphere' ? P.width / 2 : Math.hypot(P.width, P.depth) / 2;
    const ry = P.shape === 'sphere' ? P.width / 2 : P.height / 2;
    const x0 = Math.max(0, Math.floor((Z.c[0] - r) / ah)), x1 = Math.min(anx - 1, Math.floor((Z.c[0] + r) / ah));
    const y0 = Math.max(0, Math.floor((Z.c[1] - ry) / ah)), y1 = Math.min(any - 1, Math.floor((Z.c[1] + ry) / ah));
    const z0 = Math.max(0, Math.floor((Z.c[2] - r) / ah)), z1 = Math.min(anz - 1, Math.floor((Z.c[2] + r) / ah));
    for (let az = z0; az <= z1; az++)
      for (let ay = y0; ay <= y1; ay++)
        for (let ax = x0; ax <= x1; ax++) {
          const a = ax + anx * (ay + any * az);
          if (mark[a]) continue;
          p[0] = (ax + 0.5) * ah;
          p[1] = (ay + 0.5) * ah;
          p[2] = (az + 0.5) * ah;
          if (gravityWeight(Z, p) * (Z.fade ?? 1) <= 0) continue;
          mark[a] = 1;
          cells.push(a);
        }
  }
  const n = cells.length;
  const ZA = { key, n, cells: Int32Array.from(cells), rate: new Float32Array(n), bx: new Float32Array(n), by: new Float32Array(n), bz: new Float32Array(n), snap: null, armed: false };
  for (let k = 0; k < n; k++) {
    const a = cells[k];
    mark[a] = 0;
    const ax = a % anx, ayz = (a - ax) / anx, ay = ayz % any, az = (ayz - ay) / any;
    p[0] = (ax + 0.5) * ah;
    p[1] = (ay + 0.5) * ah;
    p[2] = (az + 0.5) * ah;
    ZA.rate[k] = timeRateAt(w, p);
    gravityAt(w, p, g);
    // (buoyancy is against the pull, its rise as the square root of its strength: none weightless)
    const G = Math.hypot(g[0], g[1], g[2]);
    const s = G > 1e-6 ? Math.sqrt(G / 9.81) / G : 0;
    ZA.bx[k] = -g[0] * s;
    ZA.by[k] = -g[1] * s;
    ZA.bz[k] = -g[2] * s;
  }
  w.zoneAir = ZA;
  return ZA;
}

/**
 * sim/air.js, after this step's velocity: in the zone cells the rise of hot gas turned the way the
 * local gravity is against (none weightless: a flame is a ball, its smoke hangs round it; sideways
 * in a sideways field), and the flow × the time rate there.
 */
export function zoneAirVelocity(w, windAt = null) {
  if (!w.gravityZones?.length && !w.timeZones?.length) return;
  const Z = buildZoneAir(w);
  const { vx, vy, vz } = w;
  const awake = w.airAwake ?? null;
  const grav = !!w.gravityZones?.length;
  const W = WIND;
  for (let k = 0; k < Z.n; k++) {
    const a = Z.cells[k];
    if (awake && !awake[a]) continue;
    if (grav) {
      // (the wind stays the wind's (windAt: sim/air.js); what the fire drives is the pull's: its
      // rise turned against the pull, the air it draws in and stirs as strong as the buoyancy
      // there: none weightless, so the flame stays a ball round what burns)
      if (windAt) windAt(a, W);
      else W[0] = W[1] = W[2] = 0;
      const bx = Z.bx[k], by = Z.by[k], bz = Z.bz[k];
      const kb = Math.min(1.5, Math.hypot(bx, by, bz));
      const dy = vy[a] - W[1];
      vx[a] = W[0] + (vx[a] - W[0]) * kb + dy * bx;
      vz[a] = W[2] + (vz[a] - W[2]) * kb + dy * bz;
      vy[a] = W[1] + dy * by;
    }
    const r = Z.rate[k];
    if (r !== 1) {
      vx[a] *= r;
      vy[a] *= r;
      vz[a] *= r;
    }
  }
}

const WIND = [0, 0, 0];

const AIR_FIELDS = ['airT', 'smoke', 'smokeR', 'smokeG', 'smokeB', 'steam', 'fgas', 'flame', 'o2', 'supp'];
const NONNEG = new Set(['smoke', 'smokeR', 'smokeG', 'smokeB', 'steam', 'fgas', 'flame', 'o2', 'supp']);

/** Before the air step: the zone cells' state (only where time runs at another rate). */
export function zoneAirBegin(sim) {
  const w = sim.world;
  if (!w.timeZones?.length) return;
  const Z = buildZoneAir(w);
  if (!Z.n) return;
  const snap = (Z.snap ??= Object.fromEntries(AIR_FIELDS.map((f) => [f, new Float32Array(Z.n)])));
  for (const f of AIR_FIELDS) {
    const A = w[f], S = snap[f];
    if (!A) continue;
    for (let k = 0; k < Z.n; k++) S[k] = A[Z.cells[k]];
  }
  Z.armed = true;
}

/** After it: each zone cell's change × its rate (0: as it was; 2: twice the change). */
export function zoneAirEnd(sim) {
  const w = sim.world;
  const Z = w.zoneAir;
  if (!Z?.armed) return;
  Z.armed = false;
  for (const f of AIR_FIELDS) {
    const A = w[f], S = Z.snap[f];
    if (!A) continue;
    const pos = NONNEG.has(f);
    for (let k = 0; k < Z.n; k++) {
      const r = Z.rate[k];
      if (r === 1) continue;
      const a = Z.cells[k];
      let v = S[k] + (A[a] - S[k]) * r;
      if (pos && v < 0) v = 0;
      if (f === 'flame' && v > 1) v = 1;
      A[a] = v;
    }
  }
}

/** The rate per air cell (the solid passes' per-voxel dt: the cell over each voxel), null without time zones. */
export function voxelRates(w) {
  if (!w.timeZones?.length) return null;
  const Z = buildZoneAir(w);
  if (w._voxRateKey === Z.key && w._voxRate) return w._voxRate;
  // (a table over the air cells: 1 everywhere but the zone cells; kept while the zones are as they are)
  const R = w._voxRate && w._voxRate.length === w.NA ? w._voxRate.fill(1) : new Float32Array(w.NA).fill(1);
  for (let k = 0; k < Z.n; k++) R[Z.cells[k]] = Z.rate[k];
  w._voxRate = R;
  w._voxRateKey = Z.key;
  return R;
}

/** Is there anything for the zones to do (either kind)? */
export const hasZones = (w) => hasGravityZones(w) || hasTimeZones(w);

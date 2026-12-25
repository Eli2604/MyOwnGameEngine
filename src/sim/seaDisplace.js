import RULES from '../files/rules/seaDisplace.json' with { type: 'json' };
import { G, wakeSource, wakeScale, wakeCellFor, WAKE } from './waterWake.js';
import { pushSpray } from './hullSpray.js';
import { splashAt } from './cetaceans.js';
import { releaseAir } from './waterBody.js';
import { emitSound } from '../ai/perception.js';

/**
 * Big bodies moving the sea (FEAT-265): anything big that goes into, out of or through the sea's
 * surface displaces the engine's one water simulation, by its volume and its speed, not by what
 * it is (the kraken rising and sinking, its arms slapping, a ship dragged under, a boat sinking):
 *
 *  - the near field (sim/waterWake.js, wakeSource): a body through the surface pushes out the
 *    water it takes the place of (Q = dV/dt m³/s, its submerged volume's change) onto a ring round
 *    its section: going in, the sea bulges round it; coming out, the water runs in under it and the
 *    ring falls. Under the surface, rising, the water over it is lifted in a dome (v²/2g, less the
 *    deeper it is); sinking, a hole is drawn down after it. Let go, the wave equation spreads them
 *    as rings: the hole's water rushing in over a sunk body meets in the middle and rings out.
 *    While a big body is near, the field takes a coarser cell (its window as wide as it needs).
 *  - the swell (what floats rides, sim/swells.js; drawn far off: render/ocean.js setSwells): the
 *    held dome over a body coming up, by its depth and speed (the body's `swell` object).
 *  - white water over it as it nears the surface (the boil), the columns and the rings where it
 *    breaks through or goes under (pushSpray, splashAt), the crack of it.
 *  - the water it brings up with it: a film over the skin that comes out of the sea, running and
 *    pouring off it in sheets round its waterline and dripping for seconds after (spray parcels,
 *    sim/hullSpray.js pushSpray: render/waveSpray.js), white where it falls.
 *  - a slender part (an arm) through the surface (partWater): spray lifted off it coming up, a
 *    wall of spray, rings and foam where it is slapped down, white water round it standing in it.
 *  - going down for good (a ship foundered: `air`): her air bubbling up after her (sim/waterBody.js
 *    releaseAir: the plumes and the patches they boil up in), the water swirling round where she
 *    went (w.seaSwirls: sim/stirrers.js waterStirAt carries what floats round), white water on it.
 *
 * Its numbers: src/files/rules/seaDisplace.json.
 *
 *   seaBody(w, b, dt)    a body this step: b { id, balls: [[x, y, z, r], …], v [vx, vy, vz], size (m),
 *                        surf (x, z) → y, level, swell (an object to keep: { x, z, r, h }), mid [x, z],
 *                        air (it holds air: bubbles going down), big (its swell, boil and breach), top (m: its
 *                        highest point, when the balls' is not it) }
 *                        → { top, under (m of sea over its top), surfaced, breached: 'up' | 'down' | null, V, Q }
 *   partWater(w, st, p, v, r, lvl, above, t)   a slender part's point (see above)
 *   stepSeaBodies(sim, dt)   (sim/waterWake.js stepWaterFx) the ships and boats going down; the field's scale
 *   capVolume(r, d), sectionRadius(r, d), domeHeight(vy, depthTop, r), runoffRate(r, vy)   pure
 */
export const DISPLACE = RULES;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The volume (m³) of a ball of radius r under the surface, its centre d m under it (< 0: over it). */
export function capVolume(r, d) {
  if (!(r > 0)) return 0;
  const h = clamp(r + d, 0, 2 * r);
  return (Math.PI * h * h * (3 * r - h)) / 3;
}

/** The radius (m) of a ball's section at the surface, its centre d m under it (0: not through it). */
export const sectionRadius = (r, d) => (Math.abs(d) < r ? Math.sqrt(r * r - d * d) : 0);

/**
 * The water over a ball of radius r moving up at vy m/s under the surface, its top depthTop m under
 * it (m): lifted in a dome rising (> 0), drawn down in a hole sinking (< 0); less the deeper it is,
 * at most RULES.press.most × r.
 */
export function domeHeight(vy, depthTop, r) {
  const P = RULES.press;
  if (!(depthTop >= 0) || !(r > 0)) return 0;
  const head = (vy * vy) / (2 * G);
  const h = (vy > 0 ? P.dome : -P.hole) * head * Math.exp(-depthTop / (P.reach * r));
  return clamp(h, -P.most * r, P.most * r);
}

/** The water a ball of radius r rising out of the sea at vy m/s brings up on its skin (kg/s). */
export const runoffRate = (r, vy) => (vy > 0 ? 1000 * RULES.runoff.film * 2 * Math.PI * r * vy : 0);

/** The field's cell for the biggest of these balls (sim/waterWake.js wakeCellFor). */
export const cellForBalls = (balls) => wakeCellFor(balls.reduce((m, q) => Math.max(m, q[3]), 0));

/** A body's own random (its run-off's and its air's: not its owner's stream, which its behaviour draws on). */
const rngOf = (seed) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** What this world keeps of each body: by its id. */
const stateOf = (w, id) => {
  const M = (w.seaBodies ??= new Map());
  let s = M.get(id);
  if (!s) M.set(id, (s = { rng: rngOf(M.size + 1), V: null, Vb: [], film: 0, runT: 0, boilT: 0, airT: 0, foamT: 0, surfaced: undefined, wentT: null, t: 0, seen: 0 }));
  return s;
};

/** A body this step (see the top). */
export function seaBody(w, b, dt) {
  const st = stateOf(w, b.id);
  const now = w.time ?? 0;
  st.seen = now;
  const surf = b.surf ?? (() => b.level ?? w.sea?.level ?? 0);
  const lvl = b.level ?? w.sea?.level ?? 0;
  const vy = b.v?.[1] ?? 0;
  const balls = b.balls;
  let V = 0, top = -Infinity, rMax = 0, best = -1, bestA = 0;
  const first = st.V == null;
  let Q = 0;
  // (the field: coarser while a big body is near)
  const cell = cellForBalls(balls);
  if (cell > WAKE.cell && cell >= (w.wakeCell ?? WAKE.cell)) {
    wakeScale(w, cell);
    w.wakeBigT = now;
  }
  for (let k = 0; k < balls.length; k++) {
    const [x, y, z, r] = balls[k];
    const s = surf(x, z);
    const d = s - y;
    const Vb = capVolume(r, d);
    V += Vb;
    top = Math.max(top, y + r);
    rMax = Math.max(rMax, r);
    const prev = st.Vb[k];
    st.Vb[k] = Vb;
    const a = sectionRadius(r, d);
    if (a > bestA) (bestA = a), (best = k);
    if (!(dt > 0) || prev == null) continue;
    const q = (Vb - prev) / dt;
    Q += q;
    if (a > 0) {
      if (Math.abs(q) > 1e-3) wakeSource(w, { p: [x, s, z], r, a, Q: q });
    } else if (d > r && Math.abs(vy) > 0.05) {
      const H = domeHeight(vy, d - r, r);
      if (Math.abs(H) > 0.005) wakeSource(w, { p: [x, s, z], r, a: 0, H });
    }
  }
  st.V = V;
  // (its top: the balls', or its own when it knows it better: the kraken's head and mantle's end)
  if (Number.isFinite(b.top)) top = b.top;
  const under = lvl - top;
  const out = { top, under, surfaced: false, breached: null, V, Q };
  if (b.swell) swellOf(b, st, under, vy, dt);
  if (b.big !== false && (b.size ?? 2 * rMax) >= RULES.breach.minSize) bigWater(w, b, st, under, vy, dt, lvl, out);
  if (!first) runoff(w, b, st, balls, best, surf, vy, dt);
  if (b.air) sinking(w, b, st, under, vy, dt, lvl, V);
  return out;
}

/** The held dome over it coming up (what floats rides: sim/swells.js). */
function swellOf(b, st, under, vy, dt) {
  const S = RULES.swell;
  const sw = b.swell;
  const size = b.size ?? 10;
  if (b.mid) {
    sw.x = b.mid[0];
    sw.z = b.mid[1];
  }
  sw.r = size * S.r;
  const k = vy > S.rising ? 1 : S.sinking;
  const want = under > 0 ? S.k * k * smooth(S.deep * size, 0, under) * Math.min(1, Math.abs(vy) / S.vRef + S.v0) : S.surfaced;
  sw.h += (want - sw.h) * (1 - Math.exp(-dt * S.rate));
  if (under > S.gone * size && sw.h < 0.02) sw.h = 0;
}

/** The boil over it, the columns and rings where it breaks through or goes under. */
function bigWater(w, b, st, under, vy, dt, lvl, out) {
  const Bo = RULES.boil, Br = RULES.breach;
  const rand = b.rand ?? Math.random;
  const mid = b.mid ?? [b.balls[0][0], b.balls[0][2]];
  const R = b.swell?.r ?? (b.size ?? 10) * RULES.swell.r;
  const surfaced = under < -Br.show;
  out.surfaced = surfaced;
  const near = under < Bo.near && under > -Bo.above;
  st.boilT -= dt;
  if (near && st.boilT <= 0 && (Math.abs(vy) > Bo.vy || surfaced)) {
    st.boilT = surfaced ? Bo.everySurfaced : Bo.every;
    const a = rand() * 6.283, r = R * (surfaced ? 0.75 + 0.35 * rand() : Math.sqrt(rand()) * Bo.spread);
    pushSpray(w, { kind: 'wake', p: [mid[0] + Math.cos(a) * r, lvl, mid[1] + Math.sin(a) * r], r: Bo.r0 + Bo.r1 * rand(), s: Bo.s });
  }
  if (surfaced !== st.surfaced) {
    if (st.surfaced !== undefined) {
      const up = surfaced;
      out.breached = up ? 'up' : 'down';
      const sp = Math.max(Br.vMin, Math.abs(vy));
      for (let k = 0; k < Br.columns; k++) {
        const a = (k / Br.columns) * 6.283 + rand(), r = R * (Br.within[0] + Br.within[1] * rand());
        pushSpray(w, { kind: 'splash', shot: true, p: [mid[0] + Math.cos(a) * r, lvl, mid[1] + Math.sin(a) * r], spray: Br.spray, vUp: (up ? Br.vUpUp : Br.vUpDown) + Br.vUpRand * rand(), r: Br.r, v: [0, 0, 0], energy: Br.energy, kraken: !!b.kraken, displaced: true });
      }
      splashAt(w, [mid[0], lvl, mid[1]], sp * Br.speed, b.size ?? 10, { kind: 'breach', flat: up ? Br.flatUp : Br.flatDown, source: b.source ?? null });
      emitSound(w, { pos: [mid[0], lvl, mid[1]], loudness_dB: Br.dB, kind: 'splash', source: b.source ?? null });
      if (!up) st.film = 0;
    }
    st.surfaced = surfaced;
  }
}

/** The water it brought up running off it: sheets falling off round its waterline, drips after. */
function runoff(w, b, st, balls, best, surf, vy, dt) {
  const R = RULES.runoff;
  // (each ball coming out of the sea: the band of its skin that came out this step, a film on it)
  let kgIn = 0;
  if (vy > 0)
    for (const [x, y, z, r] of balls) {
      const d = surf(x, z) - y;
      if (d < r && d > -r) kgIn += runoffRate(r, vy) * dt;
    }
  st.film += kgIn;
  if (st.film <= 0) return;
  // (it runs off over its drain time)
  const off = st.film * Math.min(1, dt / R.drain);
  st.film -= off;
  st.run = (st.run ?? 0) + off;
  st.runT -= dt;
  if (st.runT > 0 || st.run < R.min) {
    if (st.film < 0.05) st.film = 0;
    return;
  }
  st.runT = R.every;
  // where: round the section of the ball most through the surface (else the highest), up its side
  const rand = st.rng;
  let q = balls[best >= 0 ? best : 0];
  if (best < 0) for (const p of balls) if (p[1] + p[3] > q[1] + q[3]) q = p;
  const [x, y, z, r] = q;
  const s = surf(x, z);
  const a = Math.max(0.3 * r, sectionRadius(r, s - y));
  const ang = rand() * 6.283;
  const ex = Math.cos(ang), ez = Math.sin(ang);
  const hgt = Math.max(0, y + r - s) * R.up * rand();
  const kg = Math.min(R.max, st.run);
  st.run = 0;
  pushSpray(w, { kind: 'splash', runoff: true, p: [x + ex * a, s + hgt, z + ez * a], spray: kg, vUp: -R.fall, r: R.r, v: [ex * R.vOut, 0, ez * R.vOut], energy: 0.5 * kg * R.fall * R.fall });
  pushSpray(w, { kind: 'wake', p: [x + ex * (a + 0.5), s, z + ez * (a + 0.5)], r: R.foam, s: R.s });
  if (st.film < 0.05) st.film = 0;
}

/** Going down for good: her air bubbling up after her, the water swirling where she went. */
function sinking(w, b, st, under, vy, dt, lvl, V) {
  const S = RULES.sink;
  const now = w.time ?? 0;
  if (under > 0 && st.wentT == null && vy < -S.vy) st.wentT = now;
  if (st.wentT == null) return;
  const age = now - st.wentT;
  if (age > S.life) return;
  const mid = b.mid ?? [b.balls[0][0], b.balls[0][2]];
  const size = b.size ?? 10;
  // the swirl (one per body, kept up while it lasts; a small boat's is nothing)
  const SW = (w.seaSwirls ??= []);
  let sw = SW.find((q) => q.id === b.id);
  if (!sw) {
    sw = { id: b.id, kind: 'vortex', p: [mid[0], lvl, mid[1]], radius: S.radius * size, strength: S.strength, inflow: S.inflow, dir: 1, t0: now, life: S.life };
    if (size >= S.swirlMin) SW.push(sw);
  }
  sw.p[0] = mid[0];
  sw.p[2] = mid[1];
  sw.strength = S.strength * (1 - age / S.life);
  // the air (while she is within reach of the surface)
  st.airT -= dt;
  if (st.airT <= 0 && under < S.deep) {
    st.airT = S.every;
    const rand = st.rng;
    const q = b.balls[Math.floor(rand() * b.balls.length)];
    releaseAir(w, [q[0] + (rand() - 0.5) * q[3], Math.min(lvl - 0.5, q[1] + q[3]), q[2] + (rand() - 0.5) * q[3]], S.litres * Math.max(1, V) * (1 - age / S.life), { surface: lvl, spread: 0.5, src: b.source ?? null });
  }
  // the white water going round on it
  st.foamT -= dt;
  if (st.foamT <= 0) {
    st.foamT = S.foamEvery;
    const ang = age * S.turns * 6.283;
    for (const k of [0, 1, 2]) {
      const a = ang + (k * 6.283) / 3, r = sw.radius * (0.3 + 0.2 * k);
      pushSpray(w, { kind: 'wake', p: [mid[0] + Math.cos(a) * r, lvl, mid[1] + Math.sin(a) * r], r: S.foamR, s: S.foamS });
    }
  }
}

/**
 * A slender part's point through the surface this step (an arm's: the kraken's, sim/kraken.js
 * armWater): st its own clocks { splashT, ringT }; p, v its place and velocity; r its radius; lvl
 * the sea's level; above whether it is above the surface now, was whether it was; t its owner's
 * clock (ringT shared: one ring at a time). Returns what it threw ('up' | 'slap' | null).
 */
export function partWater(w, st, p, v, r, lvl, above, was, owner = null) {
  const P = RULES.part;
  if (above === was || st.splashT > 0) return null;
  const vy = v[1];
  const sp = Math.hypot(v[0], vy, v[2]);
  if (above && vy > P.up.vy) {
    const U = P.up;
    st.splashT = U.wait;
    pushSpray(w, { kind: 'splash', shot: true, p: [p[0], lvl, p[2]], spray: Math.min(U.most, U.k * r * r * vy), vUp: Math.min(U.vMax, U.v0 + U.v1 * vy), r: U.r * r, v: [0, 0, 0], energy: P.energy * r * r * vy * vy, kraken: true });
    return 'up';
  }
  if (!above && vy < P.slap.vy) {
    const S = P.slap;
    st.splashT = S.wait;
    const hard = Math.min(1, -vy / S.hard);
    pushSpray(w, { kind: 'splash', shot: true, p: [p[0], lvl, p[2]], spray: Math.min(S.most, S.k * r * r * -vy), vUp: Math.min(S.vMax, S.v0 + S.v1 * -vy), r: S.r * r, v: [0, 0, 0], energy: P.energy * r * r * vy * vy, kraken: true });
    const now = st.clock ?? w.time ?? 0;
    if (hard > S.ringAt && now - (st.ringT ?? -9) > S.ring) {
      st.ringT = now;
      splashAt(w, [p[0], lvl, p[2]], sp, P.size.k * r + P.size.c, { kind: 'slap', flat: 2, source: owner });
    }
    return 'slap';
  }
  return null;
}

/** White water round a slender part standing in the water (its clock st.wakeT). */
export function partWake(w, st, p, r, lvl) {
  const P = RULES.part.wake;
  if (st.wakeT > 0) return false;
  st.wakeT = P.every;
  pushSpray(w, { kind: 'wake', p: [p[0], lvl, p[2]], r: P.r * r + P.c, s: P.s });
  return true;
}

/**
 * Every step (sim/waterWake.js stepWaterFx, before the field's): the ships and boats going down
 * pressed in as bodies holding air (by duck typing: w.frigates' F.ship.H and her body, w.floats'
 * hulls: the engine imports no ship), the swirls let go when done, the field back to its finest
 * scale a while after the last big body.
 */
export function stepSeaBodies(sim, dt) {
  const w = sim.world ?? sim;
  const now = w.time ?? 0;
  for (const F of w.frigates ?? []) {
    const s = F.ship, H = s?.H, D = F.damage;
    if (!H || !D?.sunk || !s.toWorld) continue;
    if (F.wreck && now - F.wreck.t > RULES.sink.life) continue;
    const r = Math.max(1, (H.Bm ?? 10) / 2);
    const L = Math.max(2 * r, (H.x1 ?? 20) - (H.x0 ?? -20));
    const n = Math.max(2, Math.round(L / (2 * r)));
    const cy = H.B?.[1] ?? 0;
    const balls = [];
    for (let k = 0; k < n; k++) {
      const x = (H.x0 ?? -L / 2) + r + ((L - 2 * r) * k) / (n - 1);
      const q = s.toWorld([x, cy, 0]);
      balls.push([q[0], q[1], q[2], r]);
    }
    const c = s.toWorld([0, cy, 0]);
    const b = s.body;
    const lvl = F.level ?? s.level ?? w.sea?.level ?? 0;
    seaBody(w, { id: F, balls, v: [b.vx ?? 0, F.wreck ? 0 : b.vy ?? 0, b.vz ?? 0], size: L, mid: [c[0], c[2]], level: lvl, surf: () => lvl, air: true, big: false, source: F }, dt);
  }
  for (const f of w.floats ?? []) {
    const b = f.body;
    if (!b?.sunk || !b.hull || !f.water) continue;
    const st = w.seaBodies?.get(f);
    if (st?.wentT != null && now - st.wentT > RULES.sink.life) continue;
    const r = Math.max(0.3, b.hull.B / 2);
    const lvl = f.water.level ?? 0;
    seaBody(w, { id: f, balls: [[b.X, b.Y, b.Z, r]], v: [0, b.vy ?? 0, 0], size: b.hull.L, mid: [b.X, b.Z], level: lvl, surf: () => lvl, air: true, big: false, source: f }, dt);
  }
  // (the swirls done; the bodies not seen for a while forgotten)
  if (w.seaSwirls?.length) w.seaSwirls = w.seaSwirls.filter((q) => now - q.t0 < q.life);
  if (w.seaBodies?.size) for (const [id, st] of w.seaBodies) if (now - st.seen > RULES.sink.life + 5) w.seaBodies.delete(id);
  // (the field fine again after the last big body)
  if ((w.wakeCell ?? WAKE.cell) !== WAKE.cell && now - (w.wakeBigT ?? -Infinity) > RULES.field.keep) wakeScale(w, WAKE.cell);
}

import { emitSound } from '../ai/perception.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { knows as knowsAct } from '../ai/skills.js';
import { simRandom } from './rng.js';

/**
 * Gas in the air: a tear-gas (CS) cloud from a canister, spreading gradually through the air
 * and carried by what moves it (the weather's wind, a fan's jet, the draught through a doorway
 * where the world has the pressure solve: sim/airPressure.js); and coloured smoke from a smoke
 * grenade (that is the `smoke` field the fires use: it hides what is behind it, it does not hurt).
 *
 * The field `w.gas` (kg of agent per air cell) is made the first time a canister goes off, so a
 * world without gas has none to carry (and keeps the GPU air solver: sim/gpu/gpuAir.js).
 * Each air step (after air.js has the velocity) it is carried semi-Lagrangian along it, a
 * little heavier than air (it settles: pools on floors, runs down stairs), mixed through open
 * faces only (closed doors and walls hold it), broken down slowly, and lost through the
 * domain's open sides.
 *
 * Canisters (`w.projectiles` type 'gas' or 'smoke', thrown by a soldier or by you): a fuse, then
 * a burn of `burn` s putting out `rate` kg/s where the canister lies, with a hiss.
 *
 * Breathing it (`stepGasExposure`): every man's dose (mg·min/m³) in the air at his face, unless
 * he has his mask on; out of it the dose wears off over a couple of minutes. CS: past ~2 his
 * eyes stream and he coughs (heard: ai/perception.js), aims worse and notices slower (`m.gasK`);
 * past ~8 he can hardly see or breathe: he is out of the fight for a while (stunned, like a
 * flashbang) and gets out of the cloud. A man with a mask in his kit pulls it on (a few seconds)
 * as soon as he smells it; masked, it does nothing to him.
 */

export const CANISTERS = {
  gas: { rate: 2.5e-3, burn: 30, fuse: 1.6, label: 'tear gas (CS)' }, // 75 g of CS
  smoke: { rate: 5e-3, burn: 50, fuse: 1.2, label: 'smoke' }, // 250 g of a dense white smoke
};
const GAS_KEEP_T = 900; // s: the agent breaks down / deposits slowly
const SETTLE = 0.03; // m/s: an aerosol a little heavier than air
const IRRITANT = 2; // mg·min/m³: eyes streaming, coughing
const INCAPACITATE = 8; // mg·min/m³: out of the fight
const RECOVER_T = 120; // s
const MASK_T = 4; // s to pull a mask on

export function ensureGas(w) {
  if (!w.gas) {
    w.gas = new Float32Array(w.NA);
    w.gasTmp = new Float32Array(w.NA);
  }
  return w.gas;
}

/** A canister thrown (by `by`: a man, or null: you) from `from` with velocity `vel`. */
export function throwCanister(w, kind, from, vel, by = null, opts = {}) {
  const C = CANISTERS[kind] ?? CANISTERS.gas;
  w.projectiles.push({ type: kind === 'smoke' ? 'smoke' : 'gas', p: from.slice(), v: vel.slice(), fuse: opts.fuse ?? C.fuse, resting: false, by, from: from.slice(), color: opts.color ?? [0.85, 0.85, 0.85] });
}

/**
 * A canister's step (sim/explosions.js stepProjectiles hands it over): after its fuse, its burn.
 * Returns true while it is worth keeping.
 */
export function stepCanister(sim, g, dt) {
  const w = sim.world;
  const C = CANISTERS[g.type] ?? CANISTERS.gas;
  if (g.fuse > 0) return true;
  if (!g.burning) {
    g.burning = true;
    g.burnLeft = C.burn;
    w.events.push({ type: 'canister', pos: g.p.slice(), kind: g.type, time: w.time });
    emitSound(w, { pos: g.p, loudness_dB: 70, kind: 'canister', source: g.by ?? null });
  }
  g.burnLeft -= dt;
  if (g.burnLeft <= 0) return false;
  const a = sim.airCellAt(g.p[0], g.p[1] + 0.15, g.p[2]);
  if (a < 0) return true;
  const m = C.rate * dt;
  if (g.type === 'smoke') {
    const col = g.color ?? [0.85, 0.85, 0.85];
    w.smoke[a] += m;
    w.smokeR[a] += m * col[0];
    w.smokeG[a] += m * col[1];
    w.smokeB[a] += m * col[2];
  } else {
    ensureGas(w)[a] += m;
    // (it burns: the agent goes out in a white smoke, which is what you see of the cloud)
    const sm = m * 1.5;
    w.smoke[a] += sm;
    w.smokeR[a] += sm * 0.9;
    w.smokeG[a] += sm * 0.9;
    w.smokeB[a] += sm * 0.88;
  }
  return true;
}

/** The gas carried by the air (after stepAir: its velocity), mixed, settling, decaying. */
export function stepGas(w, dt, D) {
  const gas = w.gas;
  if (!gas) return;
  const { anx, any, anz, ah, vx, vy, vz, passX, passY, passZ, occ } = w;
  const sxy = anx * any;
  const out = w.gasTmp;
  const inv = dt / ah;
  let any0 = false;
  // what each closed space holds before: kept exactly (the backtrace does not keep mass by itself;
  // an open one loses what blows out of it), as the oxygen is (sim/oxygen.js)
  const region = w.region;
  const nR = w.regionOpen?.length ?? 0;
  const before = nR ? (w.gasRegion0 ??= new Float64Array(nR)).length === nR ? w.gasRegion0.fill(0) : (w.gasRegion0 = new Float64Array(nR)) : null;
  if (before) {
    for (let a = 0; a < w.NA; a++) {
      const k = region[a];
      if (k >= 0 && !w.regionOpen[k] && gas[a] > 0) before[k] += gas[a];
    }
  }
  // carried (semi-Lagrangian, trilinear), settling a little
  for (let az = 0; az < anz; az++)
    for (let ay = 0; ay < any; ay++)
      for (let ax = 0; ax < anx; ax++) {
        const a = ax + anx * (ay + any * az);
        let px = ax - vx[a] * inv;
        let py = ay - (vy[a] - SETTLE) * inv;
        let pz = az - vz[a] * inv;
        if (px < -0.5 || pz < -0.5 || px > anx - 0.5 || pz > anz - 0.5 || py > any - 0.5) {
          out[a] = 0;
          continue;
        }
        px = px < 0 ? 0 : px > anx - 1 ? anx - 1 : px;
        py = py < 0 ? 0 : py > any - 1 ? any - 1 : py;
        pz = pz < 0 ? 0 : pz > anz - 1 ? anz - 1 : pz;
        const x0 = px | 0;
        const y0 = py | 0;
        const z0 = pz | 0;
        const fx = px - x0;
        const fy = py - y0;
        const fz = pz - z0;
        const dx = x0 + 1 < anx ? 1 : 0;
        const dy = y0 + 1 < any ? anx : 0;
        const dz = z0 + 1 < anz ? sxy : 0;
        const i = x0 + anx * y0 + sxy * z0;
        out[a] =
          (gas[i] * (1 - fx) + gas[i + dx] * fx) * (1 - fy) * (1 - fz) +
          (gas[i + dy] * (1 - fx) + gas[i + dy + dx] * fx) * fy * (1 - fz) +
          (gas[i + dz] * (1 - fx) + gas[i + dz + dx] * fx) * (1 - fy) * fz +
          (gas[i + dz + dy] * (1 - fx) + gas[i + dz + dy + dx] * fx) * fy * fz;
      }
  // mixed through open faces (turbulent diffusion, more in wind), kept off solid cells
  const Dt = 0.01 + 0.01 * Math.hypot(D?.windX ?? 0, D?.windZ ?? 0);
  const k = Math.min(0.14, (Dt * dt) / (ah * ah));
  const keep = Math.exp(-dt / GAS_KEEP_T);
  for (let az = 0; az < anz; az++)
    for (let ay = 0; ay < any; ay++)
      for (let ax = 0; ax < anx; ax++) {
        const a = ax + anx * (ay + any * az);
        if (occ[a] > 0.95) {
          gas[a] = 0;
          continue;
        }
        const c = out[a];
        let s = 0;
        s += ((ax > 0 ? out[a - 1] : 0) - c) * (ax > 0 ? passX[a - 1] : 1);
        s += ((ax + 1 < anx ? out[a + 1] : 0) - c) * passX[a];
        if (ay > 0) s += (out[a - anx] - c) * passY[a - anx];
        s += ((ay + 1 < any ? out[a + anx] : 0) - c) * passY[a];
        s += ((az > 0 ? out[a - sxy] : 0) - c) * (az > 0 ? passZ[a - sxy] : 1);
        s += ((az + 1 < anz ? out[a + sxy] : 0) - c) * passZ[a];
        const v = (c + k * s) * keep;
        gas[a] = v > 1e-12 ? v : 0;
        if (v > 1e-9) any0 = true;
      }
  if (before) {
    const after = (w.gasRegion1 ??= new Float64Array(nR)).length === nR ? w.gasRegion1.fill(0) : (w.gasRegion1 = new Float64Array(nR));
    for (let a = 0; a < w.NA; a++) {
      const k = region[a];
      if (k >= 0 && !w.regionOpen[k]) after[k] += gas[a];
    }
    for (let a = 0; a < w.NA; a++) {
      const k = region[a];
      if (k >= 0 && !w.regionOpen[k] && after[k] > 0) gas[a] *= (before[k] * keep) / after[k];
    }
  }
  w.gasLive = any0;
}

/** Concentration at p (mg/m³). */
export function gasAt(sim, p) {
  const w = sim.world;
  if (!w.gas) return 0;
  const a = sim.airCellAt(p[0], p[1], p[2]);
  return a < 0 ? 0 : (w.gas[a] / w.ah ** 3) * 1e6;
}

/**
 * Every man breathing the gas: his dose, his mask, what it does to him. `m.gasK` (1: nothing;
 * more: his aim scatters that much more, he notices that much slower), `m.gasDose`.
 */
export function stepGasExposure(sim, dt) {
  const w = sim.world;
  if (!w.gas) return;
  for (const m of w.enemies) {
    if (m.dead) continue;
    const face = [m.p[0], m.p[1] + (m.crawling || m.anim === 'prone' ? 0.3 : 1.55), m.p[2]];
    const c = gasAt(sim, face);
    // a mask in his kit: on as soon as he smells it (and his hands are free of a rope, a casualty)
    if (c > 0.5 && m.kit?.mask && !m.maskOn && m.maskAt == null) m.maskAt = w.time + MASK_T * (m.kit?.maskDrill ? 0.6 : 1);
    if (m.maskAt != null && w.time >= m.maskAt) {
      m.maskOn = true;
      m.maskAt = null;
    }
    const breathing = m.maskOn ? 0 : c;
    m.gasDose = (m.gasDose ?? 0) * Math.exp(-dt / RECOVER_T) + (breathing * dt) / 60;
    const D = m.gasDose;
    m.gasK = D > IRRITANT ? 1 + Math.min(3, (D - IRRITANT) / 3) : 1;
    if (D > IRRITANT && (m.coughAt ?? 0) <= w.time) {
      // a cough: it gives him away
      m.coughAt = w.time + 1.5 + simRandom() * 2.5;
      emitSound(w, { pos: face, loudness_dB: 62, kind: 'cough', source: m });
      w.events.push({ type: 'cough', pos: face, time: w.time, voice: voiceOf(m), vs: vocalState(m) });
    }
    if (D > INCAPACITATE) {
      // can hardly see or breathe: out of it for a while (as a flashbang leaves him)
      m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, w.time + 1.5);
      m.gassed = true;
    } else if (D < IRRITANT * 0.5) m.gassed = false;
  }
}

/* ------------------------------------------------------------------ throwing it back */

/**
 * A canister thrown back (PLAN1 §2): picked up and lobbed back at whoever threw it (a throw: from
 * his hand, at ~35°, as far as THROW_BACK.speed carries it), or kicked away along the ground (a
 * kick: a low hop, a few metres). Its fuse and its burn go on as they were: it puts its gas out
 * where it lands next. Burning, it is hot: a bare hand is burnt a little (THROW_BACK.burn), and
 * whoever picks it up is in its cloud while he does.
 *
 *   returnCanister(w, g, m, to, how, from)   g (a w.projectiles canister) thrown ('throw') or
 *                                            kicked ('kick') by m (a man, or null: you, at from)
 *                                            towards to
 *   nearCanister(w, p, r)                    the nearest canister on the ground within r of p
 *   stepThrowBack(sim, dt)                   the elite men's drill: a gas canister landing by an
 *                                            elite man who knows it (ai/skills.js throwBack) and
 *                                            is fit to: he runs to it, picks it up and throws it
 *                                            back at its thrower (m.throwBack)
 */
export const THROW_BACK = { reach: 4, pick: 0.45, wind: 0.35, speed: 14, angle: (35 * Math.PI) / 180, kick: 7, burn: 3, maxTimes: 2, run: 4.2 };

export function nearCanister(w, p, r = 1.6) {
  let best = null, bd = r;
  for (const g of w.projectiles ?? []) {
    if (g.type !== 'gas' && g.type !== 'smoke') continue;
    if (g.burnLeft != null && g.burnLeft <= 0) continue;
    const d = Math.hypot(g.p[0] - p[0], g.p[2] - p[2]);
    if (d < bd && Math.abs(g.p[1] - p[1]) < 1.6) (bd = d), (best = g);
  }
  return best;
}

export function returnCanister(w, g, m, to, how = 'throw', from = null) {
  const T = THROW_BACK;
  const at = from ?? m?.p ?? g.p;
  const start = how === 'kick' ? [g.p[0], g.p[1] + 0.2, g.p[2]] : [at[0], at[1] + 1.5, at[2]];
  const dx = to[0] - start[0], dz = to[2] - start[2];
  const R = Math.hypot(dx, dz) || 1;
  let v;
  if (how === 'kick') v = [(dx / R) * T.kick, 2.2, (dz / R) * T.kick];
  else {
    // (the lob that carries it there, from his hand down to its ground: v² = g R² / (2 cos²θ (R tanθ − dy));
    // no more than an arm throws: short of it, if it is far)
    const dy = (to[1] ?? start[1] - 1.5) + 0.2 - start[1], c = Math.cos(T.angle);
    const den = 2 * c * c * (R * Math.tan(T.angle) - dy);
    const s = Math.min(T.speed, den > 0 ? Math.sqrt((9.81 * R * R) / den) : T.speed);
    v = [(dx / R) * s * Math.cos(T.angle), s * Math.sin(T.angle), (dz / R) * s * Math.cos(T.angle)];
  }
  g.p = start;
  g.v = v;
  g.resting = false;
  g.returned = (g.returned ?? 0) + 1;
  g.returnedBy = m ?? 'player';
  g.by = m ?? null;
  w.events.push({ type: 'canisterReturned', pos: start.slice(), time: w.time, how, name: m?.name ?? 'you', to: to.slice() });
  emitSound(w, { pos: start, loudness_dB: 60, kind: 'canister', source: m ?? null });
  return g;
}

const fitFor = (m, now) => !m.dead && !m.down && !m.crawling && !m.gassed && !(m.stunnedUntil > now) && m.aboard == null && !m.inCar && !m.onRock && !m.rope && !m.boarding && !m.alighting && !m.ejected && !m.limp && !m.thrown;

/** Does he do the drill: an elite man (or one taught it) who knows it (ai/skills.js throwBack)? */
export function throwsBack(m) {
  const taught = Array.isArray(m.skills) ? m.skills.includes('throwBack') : m.skills instanceof Set ? m.skills.has('throwBack') : false;
  return (taught || m.skill === 'elite') && knowsAct(m, 'throwBack');
}

export function stepThrowBack(sim, dt) {
  const w = sim.world;
  const now = w.time;
  const T = THROW_BACK;
  // the drill under way
  for (const m of w.enemies ?? []) {
    const K = m.throwBack;
    if (!K) continue;
    const g = K.g;
    if (!fitFor(m, now) || !w.projectiles.includes(g) || (g.burnLeft != null && g.burnLeft <= 0)) {
      if (g) g.claimed = null;
      m.throwBack = null;
      continue;
    }
    K.t += dt;
    if (K.phase === 'run') {
      const dx = g.p[0] - m.p[0], dz = g.p[2] - m.p[2], d = Math.hypot(dx, dz);
      if (d < 0.55 && g.resting) {
        K.phase = 'pick';
        K.t = 0;
        m.anim = 'throwGrenade';
        m.yaw = Math.atan2(K.to[0] - m.p[0], K.to[2] - m.p[2]);
      } else {
        const s = Math.min(d, T.run * dt);
        m.p[0] += (dx / (d || 1)) * s;
        m.p[2] += (dz / (d || 1)) * s;
        m.yaw = Math.atan2(dx, dz);
        m.anim = 'run';
        if (K.t > 4) {
          g.claimed = null;
          m.throwBack = null;
        }
      }
    } else if (K.phase === 'pick' && K.t >= T.pick + T.wind) {
      // a burning one in his bare hand: a little burnt (gloves: not)
      if (g.burning && !m.kit?.gloves) m.health = Math.max(1, (m.health ?? 100) - T.burn);
      returnCanister(w, g, m, K.to);
      g.claimed = null;
      m.throwBack = null;
      m.anim = 'idle';
    }
  }
  // a canister down by an elite man who knows the drill: he goes for it
  for (const g of w.projectiles ?? []) {
    if (g.type !== 'gas' || g.claimed || (g.returned ?? 0) >= T.maxTimes) continue;
    if (!(g.resting || Math.hypot(g.v[0], g.v[1], g.v[2]) < 1)) continue;
    if (g.burnLeft != null && g.burnLeft < 3) continue;
    const thrower = g.by ?? null;
    let best = null, bd = T.reach;
    for (const m of w.enemies ?? []) {
      if (m.throwBack || m === thrower || !fitFor(m, now) || !throwsBack(m)) continue;
      // (not one his own side threw: that one is meant for the enemy)
      if (thrower && thrower.side != null && thrower.side === m.side) continue;
      const d = Math.hypot(g.p[0] - m.p[0], g.p[2] - m.p[2]);
      if (d < bd) (bd = d), (best = m);
    }
    if (!best) continue;
    // back where it came from: its thrower, else where it was thrown from, else away from him
    const pl = sim.ai?.player?.p;
    const to = thrower?.p ? thrower.p.slice() : !thrower && pl ? [pl[0], pl[1], pl[2]] : g.from ? g.from.slice() : [g.p[0] + (g.p[0] - best.p[0]) * 4, g.p[1], g.p[2] + (g.p[2] - best.p[2]) * 4];
    g.claimed = best;
    best.throwBack = { g, to, phase: 'run', t: 0 };
    w.events.push({ type: 'throwBack', pos: g.p.slice(), time: now, name: best.name ?? 'a man' });
  }
}

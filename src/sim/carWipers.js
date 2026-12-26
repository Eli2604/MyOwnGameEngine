/**
 * A car's wipers (FEAT-356, no three.js): arms and blades rigged on its body, pivoting on the scuttle under the
 * windscreen (and on a hatchback's or a van's rear window), parked low along the glass's foot, run by the weather
 * on the glass or by the driver (or an agent), clearing what they cross.
 *
 *  - Where they are: each family's `wipers` in its rig file (public/examples/rigs/shaped-cars.rig.json: the
 *    layout, tandem or opposed; each blade's pivot on its pane, which way it parks, its arm and blade as shares
 *    of the pane's height, its sweep), laid on the car's own glass (sim/carWinter.js winterPanels: the shaped
 *    body's raked windscreen, the SUV of parts' own). How they run: src/files/rules/wipers.json.
 *  - How they move: a real wiper's: from park up through its sweep (eased like the crank that drives it, fastest
 *    mid-sweep), a short pause at the top, back down, a pause at park; intermittent waits longer at park, the
 *    longer the lighter the rain. The two arms on the one motor: the same share of their sweeps at once.
 *  - Their setting: auto (the default: by the rain on the glass, as a rain sensor sees it: the rain's rate,
 *    more at speed, snow too; off when dry, intermittent in drizzle, slow, then fast as it grows, with a little
 *    hysteresis; one sweep for a splash or spray on a screen it was not wiping; only with the ignition on or
 *    someone at the wheel), or off, int, slow, fast (manual: as set), or once (one sweep, then as before).
 *    The rear wiper: auto (every few seconds while the front ones run), off, on.
 *  - What they clear (with the car's glass state, sim/carWinter.js: made when they run in rain): a blade
 *    crossing a cell of the pane's grid leaves a share of its water film, carries its snow to the end of its
 *    sweep and piles it there (past the top of the sweep; at park in a band it rides over), smears soft frost
 *    and glaze and barely touches hard; snow too deep stalls them. Behind it the glass is clear (P.wipe: 1 just
 *    wiped, back to 0 as the rain beads it again: render/glassRain.js leaves the drops off where it is high).
 *
 *   wiperBlades(c)            its blades: [{ id, pane, front, pivot: [u, v], dir, arm, len (m), sweep, park (rad),
 *                             at: [x, y, z] (its pivot, car frame), U, V, N (the pane's across, up, out) }] ([]: none)
 *   wiperState(c)             c.wipers: { set, rear, mode, f, rf, … } (made the first time)
 *   setWiperMode(c, mode)     'auto' | 'off' | 'int' | 'slow' | 'fast' | 'once'; returns the setting
 *   setRearWiper(c, mode)     'auto' | 'off' | 'on'
 *   bladeAngle(c, b)          a blade's angle now (rad from its park line)
 *   wiperStatus(c)            { set, mode, rear, running, angle (°, the driver's blade) }
 *   stepCarWipers(sim, dt, D) each step: the world's cars (sim/simulation.js)
 *   stepWipersOf(c, dt, env)  one car: env { rain, snow (mm/h), powered? }
 *   advanceWiper(W, dt, run, sp, delay)   the motion (pure)
 *   autoWiperMode(rate, prev, A)          the automatic setting by the rain on the glass (pure)
 */
import RULES from '../files/rules/wipers.json' with { type: 'json' };
import { rigFile } from '../rig/rigFiles.js';
import { familyOf } from './carShape.js';
import { carWinter, winterPanels, cellClear, sightOf, roofedAt } from './carWinter.js';

export const WIPERS = RULES;
export const WIPER_MODES = ['auto', 'off', 'int', 'slow', 'fast', 'once'];
export const REAR_MODES = ['auto', 'off', 'on'];

const FILE = 'shaped-cars';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const RAD = Math.PI / 180;

let BY_FAMILY = null;
/** Each family's wipers as its rig file has them (the first rig of the family that has them). */
export function wiperRigs() {
  if (BY_FAMILY) return BY_FAMILY;
  BY_FAMILY = {};
  const f = rigFile(FILE);
  for (const r of Object.values(f?.rigs ?? {})) {
    const fam = r.family ?? r.id;
    if (r.wipers && !BY_FAMILY[fam]) BY_FAMILY[fam] = r.wipers;
  }
  return BY_FAMILY;
}
/** (tests, the Rig's edit) read the file again. */
export function resetWiperRigs() {
  BY_FAMILY = null;
  bladeCache = new WeakMap();
}

/** The blades of a rig on a car's panels (sim/carWinter.js winterPanels). */
export function bladesOn(G, R) {
  const out = [];
  if (!R || !G) return out;
  for (const [pane, list, front] of [['ws', R.front, true], ['rear', R.rear, false]]) {
    const P = G[pane];
    if (!P || !list) continue;
    const U = unit(P.eu), V = unit(P.ev), N = unit(P.n);
    for (const [id, b] of Object.entries(list)) {
      const [pu, pv] = b.pivot ?? [0.5, 0];
      out.push({
        id, pane, front,
        pivot: [pu, pv], dir: b.dir < 0 ? -1 : 1,
        arm: (b.arm ?? 0.6) * P.h, len: (b.blade ?? 0.7) * P.h,
        sweep: (b.sweep ?? 90) * RAD, park: (R.park ?? 2) * RAD,
        at: [0, 1, 2].map((k) => P.o[k] + P.eu[k] * pu + P.ev[k] * pv),
        U, V, N, w: P.w, h: P.h,
      });
    }
  }
  return out;
}

let bladeCache = new WeakMap();
/** Car c's wipers (see the top): [] for a bike, a tank, a car whose family has none. Cached per spec. */
export function wiperBlades(c) {
  if (!c || c.bk || c.td || c.spec?.tracked) return [];
  const spec = c.spec ?? {};
  if (bladeCache.has(spec)) return bladeCache.get(spec);
  const R = wiperRigs()[familyOf(spec)];
  const B = R ? bladesOn(c.winter?.geo ?? winterPanels(c), R) : [];
  bladeCache.set(spec, B);
  return B;
}

/**
 * The wiper's motion (pure): W { ph: 'park' | 'up' | 'top' | 'down', s (the share of the sweep), pt (s in a
 * pause), f (0 parked .. 1 at the top: out), n (sweeps done) } on by dt; run: go on cycling (else it finishes
 * its sweep and parks); sp { sweep, pauseTop, pausePark } s; delay: s more at park (intermittent).
 */
export function advanceWiper(W, dt, run, sp, delay = 0) {
  let t = dt;
  for (let k = 0; k < 16 && t >= 0; k++) {
    if (W.ph === 'park') {
      W.f = 0;
      if (!run) {
        W.pt = 0;
        return W;
      }
      const need = sp.pausePark + delay - W.pt;
      if (t < need) {
        W.pt += t;
        return W;
      }
      t -= Math.max(0, need);
      W.ph = 'up';
      W.s = 0;
    } else if (W.ph === 'up' || W.ph === 'down') {
      const s = W.s + t / sp.sweep;
      const e = (1 - Math.cos(Math.PI * Math.min(1, s))) / 2;
      W.f = W.ph === 'up' ? e : 1 - e;
      if (s < 1) {
        W.s = s;
        return W;
      }
      t = (s - 1) * sp.sweep;
      if (W.ph === 'up') (W.ph = 'top'), (W.f = 1);
      else (W.ph = 'park'), (W.f = 0), (W.n = (W.n ?? 0) + 1);
      W.pt = 0;
      W.s = 0;
    } else {
      // (the top: a short pause, then down: it finishes its sweep switched off or not)
      W.f = 1;
      const need = sp.pauseTop - W.pt;
      if (t < need) {
        W.pt += t;
        return W;
      }
      t -= Math.max(0, need);
      W.ph = 'down';
      W.s = 0;
    }
    if (t <= 0) return W;
  }
  return W;
}

/** The automatic setting (pure) by the rain on the glass (mm/h): thresholds A { int, slow, fast }, a lower one only below `down` × its own. */
export function autoWiperMode(rate, prev, A) {
  const plain = rate >= A.fast ? 'fast' : rate >= A.slow ? 'slow' : rate >= A.int ? 'int' : 'off';
  const order = ['off', 'int', 'slow', 'fast'];
  const p = order.indexOf(prev), q = order.indexOf(plain);
  if (p <= q) return plain;
  // (stepping down: each setting from prev's down to plain's kept while the rain stays over down × its threshold)
  for (let k = p; k > q; k--) if (rate >= A[order[k]] * A.down) return order[k];
  return plain;
}

/** Its wipers' state (c.wipers), made the first time: the setting from c.params.wipers, else auto. */
export function wiperState(c) {
  if (c.wipers) return c.wipers;
  const set = WIPER_MODES.includes(c.params?.wipers) ? c.params.wipers : 'auto';
  return (c.wipers = { set: set === 'once' ? 'auto' : set, rear: REAR_MODES.includes(c.params?.rearWiper) ? c.params.rearWiper : 'auto', mode: 'off', auto: 'off', autoT: 0, once: set === 'once' ? 1 : 0, ph: 'park', s: 0, pt: 0, f: 0, n: 0, prev: 0, R: { ph: 'park', s: 0, pt: 0, f: 0, n: 0 }, rprev: 0, rate: 0, wet0: null, carry: {} });
}

/** Set its wipers: auto, off, int, slow, fast, or once (one sweep). Returns the setting. */
export function setWiperMode(c, mode) {
  const S = wiperState(c);
  if (mode === true) mode = 'slow';
  if (mode === false || mode == null) mode = 'off';
  if (!WIPER_MODES.includes(mode)) throw new Error(`Wipers: ${mode}? (${WIPER_MODES.join(', ')})`);
  if (mode === 'once') S.once = Math.max(S.once, 1);
  else S.set = mode;
  return S.set;
}
/** The rear wiper: auto (with the front ones), off, on. */
export function setRearWiper(c, mode) {
  if (!REAR_MODES.includes(mode)) throw new Error(`Rear wiper: ${mode}? (${REAR_MODES.join(', ')})`);
  wiperState(c).rear = mode;
  return mode;
}
/** (as before FEAT-356: on is slow, off is off) */
export function setWipers(c, on) {
  setWiperMode(c, on ? 'slow' : 'off');
}
/** The washer: fluid sprayed on the windscreen for s seconds, and the wipers sweep (three times) after it. */
export function washer(c, s = 1.5) {
  const W = carWinter(c);
  W.washT = Math.max(W.washT, s);
  const S = wiperState(c);
  S.once = Math.max(S.once, RULES.once.washSweeps);
}
/** Water thrown on its windscreen (spray off a lorry, a puddle): kg/m² over it. In auto the wipers sweep once. */
export function splashGlass(c, kg = 0.02) {
  const P = carWinter(c).panes.ws;
  for (let i = 0; i < P.wet.length; i++) P.wet[i] = Math.min(0.08, P.wet[i] + kg * (0.6 + 0.8 * ((i * 0.618) % 1)));
  P.version++;
}

/** A blade's angle now (rad from its park line along the glass's foot). */
export function bladeAngle(c, b) {
  const S = c.wipers;
  const f = !S ? 0 : b.front ? S.f : S.R.f;
  return b.park + f * b.sweep;
}

/** Is its ignition on (or someone at the wheel)? */
const powered = (c) => !!(c.running || c.ice?.on || c.player || c.seats?.some((s) => s.drive && s.who && !s.who.dead));

/** What its wipers are doing: { set, mode, rear, running, angle (° of the driver's blade) }. */
export function wiperStatus(c) {
  const S = wiperState(c);
  const B = wiperBlades(c);
  const b = B.find((q) => q.front);
  return { set: S.set, mode: S.mode, rear: S.rear, running: S.mode !== 'off' || S.ph !== 'park' || S.once > 0, angle: b ? +((bladeAngle(c, b) / RAD).toFixed(1)) : 0, blades: B.map((q) => q.id), rate: +S.rate.toFixed(2) };
}

/* ------------------------------------------------------------------ the glass */

/**
 * Rain (mm/h) on its glass for dt: a wet film on the windscreen and the rear window (more on the windscreen at
 * speed: it drives into the drops), running off; the drops' beads back behind the blades (P.wipe falling).
 */
export function wetGlass(c, dt, rain = 0) {
  const W = c.winter;
  if (!W || !(rain > 0)) return;
  const sp = Math.abs(c.u ?? 0);
  const t3 = Math.floor((c.t ?? 0) * 3) * 977;
  for (const [id, k] of [['ws', 1 + sp / 8], ['rear', 0.4], ['sideL', 0.25], ['sideR', 0.25]]) {
    const P = W.panes[id];
    const add = rain * 2.2e-4 * k * dt;
    for (let i = 0; i < P.wet.length; i++) {
      const s = Math.sin((i + t3) * 12.9898 + 9 * 78.233) * 43758.5453;
      P.wet[i] = Math.min(0.06, P.wet[i] * (1 - 0.15 * dt) + add * (0.6 + 0.8 * (s - Math.floor(s))));
      P.clear[i] = cellClear(P, i);
    }
    if (P.wipe) {
      const back = (dt * rain * k) / RULES.clear.rebuild;
      for (let i = 0; i < P.wipe.length; i++) if (P.wipe[i] > 0) P.wipe[i] = Math.max(0, P.wipe[i] - back);
    }
    P.version++;
  }
}
/** (the film's own: its car's glass in the rain, cinema/worldActions.js) its glass state made: the world's step wets it. */
export function glassInRain(c) {
  carWinter(c);
}

/** The washer's fluid on the windscreen (its upper middle: it runs down). */
function stepWasher(W, dt) {
  const P = W.panes.ws;
  if (!(W.washT > 0)) return;
  const s = Math.min(dt, W.washT);
  W.washT -= s;
  for (let i = 0; i < P.wet.length; i++) {
    const v = Math.floor(i / P.nu) / (P.nv - 1);
    const m = 0.06 * s * (0.5 + 0.5 * v);
    const tot = P.wet[i] + m;
    P.anti[i] = (P.anti[i] * P.wet[i] + W.washAnti * m) / tot;
    P.wet[i] = tot;
  }
  P.version++;
}

/**
 * What blade b crossing from angle a0 to a1 clears on its pane (sim/carWinter.js's state W): the water film, the
 * snow (carried, piled at the end it goes to when it gets there), soft frost and glaze. stall: snow too deep.
 */
function wipeCells(W, S, b, a0, a1, stall) {
  const P = W.panes[b.pane];
  if (!P) return;
  P.wipe ??= new Float32Array(P.wet.length);
  const C = RULES.clear;
  const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
  const r0 = b.arm - b.len / 2, r1 = b.arm + b.len / 2;
  const band = C.pile * RAD;
  const px = b.pivot[0] * P.w, py = b.pivot[1] * P.h;
  let carry = S.carry[b.id] ?? 0;
  const moved = hi - lo > 1e-5;
  for (let r = 0; r < P.nv; r++)
    for (let q = 0; q < P.nu; q++) {
      const x = ((q + 0.5) / P.nu) * P.w - px, y = ((r + 0.5) / P.nv) * P.h - py;
      const d = Math.hypot(x, y);
      if (d < r0 || d > r1) continue;
      const th = Math.atan2(y, b.dir * x);
      const i = q + P.nu * r;
      if (moved && th >= lo && th <= hi) {
        P.wipe[i] = 1;
        P.wet[i] *= stall ? 0.8 : C.wet;
        // (rubber over frost: it smears what has softened, barely touches hard frost)
        const soft = P.T[i] > -1 || P.anti[i] > 0.2;
        P.frost[i] *= soft ? C.frostSoft : C.frostHard;
        P.ice[i] *= P.T[i] > -0.5 ? C.iceSoft : C.iceHard;
        // (its snow pushed along; not off the pile at park, which it rides over)
        if (th >= b.park + band && P.snow[i] > 0) {
          const k = stall ? 0.9 : C.snow;
          carry += P.snow[i] * (1 - k);
          P.snow[i] *= k;
        }
        P.clear[i] = cellClear(P, i);
      }
    }
  // (at an end of its sweep: what it pushed there is piled past it, or along the foot at park)
  const atTop = a1 >= b.park + b.sweep - 1e-4, atPark = a1 <= b.park + 1e-4;
  if (carry > 0 && (atTop || atPark)) {
    const cells = [];
    for (let r = 0; r < P.nv; r++)
      for (let q = 0; q < P.nu; q++) {
        const x = ((q + 0.5) / P.nu) * P.w - px, y = ((r + 0.5) / P.nv) * P.h - py;
        const d = Math.hypot(x, y);
        if (d < r0 || d > r1 + 0.05) continue;
        const th = Math.atan2(y, b.dir * x);
        if (atTop ? th > b.park + b.sweep && th <= b.park + b.sweep + band : th < b.park + band) cells.push(q + P.nu * r);
      }
    for (const i of cells) {
      P.snow[i] = Math.min(0.05, P.snow[i] + carry / cells.length);
      P.clear[i] = cellClear(P, i);
    }
    carry = 0;
  }
  S.carry[b.id] = carry;
  P.version++;
}

/* ------------------------------------------------------------------ the step */

/** The rain on its glass as its rain sensor sees it (mm/h): rain and snow, more as it drives into it. */
export function glassRate(c, rain = 0, snow = 0) {
  const A = RULES.auto;
  return (rain + snow * A.snow) * (1 + Math.abs(c.u ?? 0) / A.speedRef);
}

/** The intermittent's wait at park (s): long in a drizzle, short as the rain nears what slow is for. */
export function intDelay(rate, auto = true) {
  const [a, b] = RULES.intDelay, A = RULES.auto;
  if (!auto) return (a + b) / 2;
  return b + (a - b) * clamp((rate - A.int) / Math.max(1e-6, A.slow - A.int), 0, 1);
}

/**
 * One step of car c's wipers: env { rain, snow (mm/h falling on it), powered (its ignition: else from the car), Tamb, RH }.
 * The setting into a mode, the blades moved, what they crossed cleared (where it has a glass state).
 */
export function stepWipersOf(c, dt, env = {}) {
  const B = wiperBlades(c);
  if (!B.length || !(dt > 0)) return null;
  const S = wiperState(c);
  const rain = env.rain ?? 0, snow = env.snow ?? 0;
  const rate = glassRate(c, rain, snow);
  S.rate = rate;
  const on = env.powered ?? powered(c);
  // the glass's state: made once they run in the weather (their clearing is on it), wetted by the rain
  const W = c.winter ?? (rate > 0 && (on || S.set !== 'auto') ? carWinter(c, { Tamb: env.Tamb, RH: env.RH }) : null);
  if (W) {
    if (!env.wetted) wetGlass(c, dt, rain);
    stepWasher(W, dt);
  }
  // the setting into what they do
  const A = RULES.auto;
  S.autoT += dt;
  if (S.set === 'auto') {
    const want = on ? autoWiperMode(rate, S.auto, A) : 'off';
    if (want !== S.auto && (S.autoT >= A.hold || S.auto === 'off')) (S.auto = want), (S.autoT = 0);
    if (!on) S.auto = 'off';
    S.mode = S.auto;
    // (a splash on a screen it was not wiping: one sweep)
    if (W && on) {
      const P = W.panes.ws;
      let m = 0;
      for (let i = 0; i < P.wet.length; i++) m += P.wet[i];
      m /= P.wet.length;
      if (S.wet0 != null && S.mode === 'off' && m - S.wet0 > RULES.once.wet) S.once = Math.max(S.once, 1);
      S.wet0 = m;
    }
  } else S.mode = S.set;
  const runMode = S.mode !== 'off' ? S.mode : S.once > 0 ? 'slow' : null;
  const sp = RULES.speeds[runMode ?? 'slow'];
  const n0 = S.n;
  const a0 = S.f;
  // (heavy snow on the windscreen stalls them: they push it to the sides and barely move)
  let stall = false;
  if (W) {
    const P = W.panes.ws;
    let s = 0;
    for (let i = 0; i < P.snow.length; i++) s += P.snow[i];
    stall = s / P.snow.length > RULES.clear.stall;
  }
  advanceWiper(S, dt, !!runMode, sp, runMode === 'int' ? intDelay(rate, S.set === 'auto') : 0);
  if (S.n > n0 && S.once > 0) S.once = Math.max(0, S.once - (S.n - n0));
  // the rear: every few seconds while the front ones run (auto), always (on)
  const rear = B.some((b) => !b.front);
  const r0 = S.R.f;
  if (rear) {
    const RR = RULES.rear;
    const runRear = S.rear === 'on' || (S.rear === 'auto' && !!runMode && S.mode !== 'off');
    advanceWiper(S.R, dt, runRear, { sweep: RR.sweep, pauseTop: RR.pause, pausePark: RR.pause }, S.rear === 'on' ? 0 : RR.every);
  }
  if (W) {
    for (const b of B) {
      const f0 = b.front ? a0 : r0, f1 = b.front ? S.f : S.R.f;
      if (f0 === f1 && !(S.carry[b.id] > 0)) continue;
      wipeCells(W, S, b, b.park + f0 * b.sweep, b.park + f1 * b.sweep, stall);
    }
    W.wipers = S.mode !== 'off' || S.ph !== 'park';
    W.sight = sightOf(c);
  }
  return S;
}

/** Each step: the world's cars' wipers, by the weather where each is (under a roof: none on it). */
export function stepCarWipers(sim, dt, D = {}) {
  const w = sim.world;
  if (!w?.cars?.length || !(dt > 0)) return;
  const rain = Math.max(0, (D.rainRate ?? 0) * 3600), snow = Math.max(0, (D.snowRate ?? 0) * 3600);
  for (const c of w.cars) {
    if (c.bk || c.td || c.spec?.tracked || (c.dead && c.burning)) continue;
    // (nothing to do: dry, parked and never switched on)
    if (!c.wipers && !(rain + snow > 0) && !c.winter?.washT) continue;
    const roofed = rain + snow > 0 && roofedAt(w, c.x, c.y + (c.spec?.H ?? 1.5) + 0.3, c.z);
    stepWipersOf(c, dt, { rain: roofed ? 0 : rain, snow: roofed ? 0 : snow, Tamb: sim.weather?.ambient ?? w.ambient, RH: sim.weather?.humidity });
  }
}

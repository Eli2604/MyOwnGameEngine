import { carToWorld } from './carPhysics.js';

/**
 * Exhaust fumes: a running engine gives off warm, moist gas at its tailpipe into the air
 * simulation (sim/air.js), a heat, steam and smoke source like the heaters and the fires, so the
 * fumes drift with the wind, rise with their warmth, and fill a closed garage (its air's heat,
 * smoke and steam build up, its oxygen goes down).
 *
 * What comes out, per kg of fuel burnt (~1.35 kg of water vapour; a third of the fuel's 43 MJ
 * as heat in the gas): at idle a petrol car burns ~0.8 l/h (~0.16 g/s: ~0.2 g/s of water, ~2 kW),
 * on the road ten times that. The fuel flow is the engine's own (sim/carPhysics.js: its power
 * × its specific consumption, and what it burns idling).
 *
 *  - A cold engine fumes more: a rich mixture, and the water condensed in its cold pipes is
 *    spat out as droplets; its gas comes out cooler (~40 °C, warm: ~90 °C). It warms up
 *    (c.engineT, °C: its coolant) over minutes at idle, faster driven, and cools off over an
 *    hour stopped (the heater, sim/carWinter.js, runs off it).
 *  - What shows (plumeMist): the gas mixing into the air goes over saturation on its way if the
 *    air is cold and damp enough (render/breath.js mistOnMixing's reasoning): in freezing air a
 *    thick white plume, in mild dry air next to nothing, in damp air a little that lingers low.
 *  - A rev (the revs climbing fast) puffs; a diesel's soot under load (and on a rev) is dark,
 *    a petrol's next to none.
 *
 *   stepExhaust(sim, dt, D)   each thermo step: the world's cars (w.cars), the city traffic's
 *                             (w.trafficExhaust: [{ x, z, yaw, v, a, kind }], src/world/life/life.js)
 *   exhaustOf(c, Tamb)        what car c gives off now: { fuel, water, heat, soot, dark, Tex, puff }
 *   plumeMist(T, RH, o)       how much of its gas condenses (0..1)
 *   tailpipe(c)               its pipe's end in the car's frame, and the way it points
 */
export const EXHAUST = {
  water: 1.35, // kg of water a kg of fuel
  heatShare: 0.33, // of the fuel's energy, in the gas
  heatCoolant: 0.3, // into the coolant (the engine warms, the heater)
  lhv: 43e6, // J/kg
  warm: 85, // °C: the coolant warm (thermostat open)
  engineC: 35e3, // J/K: what warms first (the block round the cylinders, its coolant)
  engineUA: 25, // W/K lost stopped (a bonnet's insulation)
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Saturation vapour density (kg/m³) at T °C (Magnus). */
export const satDensity = (T) => (611.2 * Math.exp((17.67 * T) / (T + 243.5))) / (461.5 * (T + 273.15));

/** Has it an engine that burns fuel, running now? (an EV none; a hybrid when its engine is on) */
export function burning(c) {
  if (!c?.spec?.engine) return false;
  if (c.spec.hybrid) return !!c.ice?.on;
  return !!c.running;
}

/** The tailpipe's end (car frame) and its direction: out under the rear bumper, on the left. */
export function tailpipe(c) {
  const L = c.spec?.L ?? 4.2, W = c.spec?.W ?? 1.8;
  // (a truck's stack would be up behind the cab: a low pipe all the same here)
  return { at: [-L / 2 - 0.05, 0.3, -W * 0.28], dir: [-1, -0.08, 0] };
}

/**
 * How far over saturation the exhaust's gas goes on its way into the air (0..1): gas at Tex °C
 * with ~12 % water vapour by volume, and droplets lw kg/m³ (a cold pipe's condensate), mixing
 * into air at T °C and relative humidity RH.
 */
export function plumeMist(T, RH, { Tex = 90, lw = 0 } = {}) {
  if (!(Tex > T)) return 0;
  // mixed by the vapour's pressure (by moles, as the heat mixes), not by its density: the hot gas
  // shrinks as it cools into the air, so mixing densities lost most of its vapour (no plume at 0 °C)
  const es = (t) => satDensity(t) * 461.5 * (t + 273.15);
  const eb = Math.min(es(Tex), 0.12 * 101325) + lw * 461.5 * (Tex + 273.15);
  const ea = es(T) * clamp(RH, 0, 1);
  let worst = 0;
  for (let f = 0.01; f < 1; f += 0.02) {
    const Tm = T + (Tex - T) * f;
    const over = (ea + (eb - ea) * f) / es(Tm) - 1;
    if (over > worst) worst = over;
  }
  // damp air: the little that condenses does not evaporate again (it lingers)
  const damp = RH > 0.85 && T < 18 ? (0.25 * (RH - 0.85)) / 0.15 : 0;
  return clamp(worst + damp, 0, 1);
}

/** The exhaust's rise over the air at the tailpipe's mouth (K) for its rise at the engine: a hot gas loses most of what is over ~60 K along the pipe. */
const mouthRise = (d) => (d <= 60 ? d : 60 + (d - 60) * 0.3);

/** The engine's warmth (its coolant, °C), stepped: from c.engineT (else the air's). */
export function stepEngineHeat(c, dt, Tamb, heatIn = 0) {
  if (c.engineT == null) c.engineT = c.params?.engineWarm != null ? Number(c.params.engineWarm) : Tamb;
  const T = c.engineT;
  // (the thermostat opens at its warm point: the radiator takes the rest)
  const lose = EXHAUST.engineUA * (T - Tamb) * (1 + 0.04 * Math.hypot(c.u ?? 0, c.v ?? 0)) + (T > EXHAUST.warm ? (T - EXHAUST.warm) * 2000 : 0);
  c.engineT = T + ((heatIn - lose) * dt) / EXHAUST.engineC;
  if (c.engineT < Math.min(T, Tamb)) c.engineT = Math.min(T, Tamb);
  return c.engineT;
}

/** What car c gives off now, in air at Tamb (°C): kg/s of fuel, water, soot; W of heat; Tex; dark 0..1; puff 0..1. */
export function exhaustOf(c, Tamb = 10) {
  const out = c._exh ?? (c._exh = { fuel: 0, water: 0, heat: 0, soot: 0, dark: 0, Tex: Tamb, puff: 0, cold: 0, load: 0, on: false });
  out.on = burning(c);
  if (!out.on) {
    out.fuel = out.water = out.heat = out.soot = out.puff = 0;
    out.Tex = Tamb;
    return out;
  }
  const E = c.spec.engine;
  const P = Math.max(0, c.spec.hybrid ? c.ice?.power ?? c.power ?? 0 : c.power ?? 0);
  const fuel = P * (E.bsfc ?? 7e-8) + (E.idleFlow ?? 0.8 / 3600) * (E.rho ?? 0.74);
  const eT = c.engineT ?? Tamb;
  const cold = clamp((60 - eT) / 70, 0, 1);
  const load = clamp(c.loadK ?? 0, 0, 1);
  // a rev: the revs climbing fast (a blip of the throttle, pulling away)
  const rpm = c.spec.hybrid ? c.ice?.rpm ?? 0 : c.rpm ?? 0;
  const dr = c._exhRpm == null ? 0 : (rpm - c._exhRpm) / Math.max(1e-3, c._exhDt ?? 0.05);
  c._exhRpm = rpm;
  const puff = clamp(dr / 4000, 0, 1);
  out.puff = Math.max(puff, (out.puff ?? 0) * 0.85);
  const diesel = E.kind === 'diesel';
  out.fuel = fuel * (1 + 0.3 * cold); // (rich while cold)
  out.water = out.fuel * EXHAUST.water * (1 + 1.2 * cold); // (and its pipes' condensate spat out)
  out.heat = out.fuel * EXHAUST.lhv * EXHAUST.heatShare;
  out.Tex = Tamb + (1 - 0.6 * cold) * (60 + 140 * load);
  out.cold = cold;
  out.load = load;
  // soot: a diesel's under load and on a rev (black), a petrol's barely (a grey haze when cold)
  out.soot = out.fuel * (diesel ? 2e-3 * (0.15 + load * load * 3 + out.puff * 2) : 2e-5 * (1 + 3 * cold));
  out.dark = diesel ? clamp(0.25 + 0.75 * Math.max(load * load, out.puff), 0, 1) : 0.1;
  return out;
}

/** The air cell at world point p (−1 outside the grid). */
function airAt(w, p) {
  const ah = w.ah;
  const ax = Math.floor(p[0] / ah), ay = Math.floor(p[1] / ah), az = Math.floor(p[2] / ah);
  if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return -1;
  return w.airIdx(ax, ay, az);
}

/** Put what a source gives off into the air cell at p (and melt the snow under it a little). */
export function emitInto(sim, p, X, dt, dark = 0) {
  const w = sim.world;
  let a = airAt(w, p);
  if (a < 0) return -1;
  // (the pipe's end in a solid cell, the car's own voxels: the cell over it)
  if ((w.occ?.[a] ?? 0) > 0.75) {
    const up = airAt(w, [p[0], p[1] + w.ah, p[2]]);
    if (up >= 0) a = up;
  }
  w.airQ[a] += X.heat;
  w.steam[a] += X.water * dt;
  if (X.soot > 0) {
    const sm = X.soot * dt;
    const g = 0.55 - 0.47 * dark;
    w.smoke[a] += sm;
    w.smokeR[a] += sm * g;
    w.smokeG[a] += sm * g;
    w.smokeB[a] += sm * (g + 0.03);
  }
  // the oxygen it burns (Thornton's rule: sim/simulation.js consumeO2)
  if (sim.consumeO2 && X.fuel > 0) sim.consumeO2(a, X.fuel * EXHAUST.lhv, dt);
  return a;
}

/** The snow under a tailpipe melted by its gas (a share of its heat on ~0.5 m of it). */
function meltUnder(w, p, heat, dt) {
  const S = w.snow;
  if (!S || !(heat > 0)) return;
  const r = 0.45, n = Math.ceil(r / S.sh);
  const cx = Math.floor(p[0] / S.sh), cz = Math.floor(p[2] / S.sh);
  const cells = [];
  for (let dz = -n; dz <= n; dz++)
    for (let dx = -n; dx <= n; dx++) {
      if ((dx * dx + dz * dz) * S.sh * S.sh > r * r) continue;
      const X = cx + dx, Z = cz + dz;
      if (X < 0 || Z < 0 || X >= S.sx || Z >= S.sz) continue;
      const j = X + S.sx * Z;
      // (only the ground under the pipe, not a roof above it)
      if (S.depth[j] > 0 && S.base[j] + S.depth[j] < p[1] + 0.2) cells.push(j);
    }
  if (!cells.length) return;
  const per = (0.12 * heat * dt) / cells.length / 334e3; // kg each
  for (const j of cells) {
    const m = per / (S.sh * S.sh); // kg/m²
    S.depth[j] = Math.max(0, S.depth[j] - m / Math.max(50, S.rho[j]));
  }
  S.version++;
}

/**
 * Each thermo step: every car with its engine running gives off its exhaust into the air at its
 * tailpipe; every car's engine warms or cools. c.exhaust: what the renderer draws (render/carWinter.js).
 * o.air false (the place's air held by a film: sim/simulation.js thermoHold, stepped with the motion
 * then): only what it looks like, its puffs; nothing put into the air, which does not move to take it.
 */
export function stepExhaust(sim, dt, D = {}, o = {}) {
  const air = o.air !== false;
  const w = sim.world;
  if (!w || !(dt > 0)) return;
  const Tamb = sim.weather?.ambient ?? w.ambient ?? 10;
  const RH = D.rh ?? sim.weather?.humidity ?? 0.6;
  for (const c of w.cars ?? []) {
    if (!c.spec?.engine) continue;
    c._exhDt = dt;
    const X = exhaustOf(c, Tamb);
    stepEngineHeat(c, dt, Tamb, X.on ? X.fuel * EXHAUST.lhv * EXHAUST.heatCoolant : 0);
    if (!X.on) {
      if (c.exhaust) c.exhaust.on = false;
      continue;
    }
    const T = tailpipe(c);
    const p = carToWorld(c, T.at);
    const a = air ? emitInto(sim, p, X, dt, X.dark) : -1;
    const Ta = a >= 0 ? w.airT[a] : Tamb;
    if (air) meltUnder(w, p, X.heat, dt);
    const back = carToWorld(c, [T.at[0] + T.dir[0], T.at[1] + T.dir[1], T.at[2] + T.dir[2]]);
    c.exhaust = {
      on: true, p, dir: [back[0] - p[0], back[1] - p[1], back[2] - p[2]],
      // (the gas at the pipe's mouth: X.Tex is the engine's, its heat over ~60 K lost along the cold tailpipe)
      mist: plumeMist(Math.min(Ta, Tamb + 3), RH, { Tex: Tamb + mouthRise(X.Tex - Tamb), lw: 0.004 * X.cold }),
      rate: X.water, puff: X.puff, dark: X.dark, soot: X.soot, cold: X.cold, load: X.load,
      v: [c.vx ?? 0, 0, c.vz ?? 0],
    };
  }
  // the city's traffic further off (only lane positions: src/world/transport/routes/traffic.js), stepped by the city
  const far = w.trafficExhaust;
  if (air && far?.length) {
    const X = { fuel: 0, water: 0, heat: 0, soot: 0 };
    for (const q of far) {
      const heavy = q.kind === 'bus' || q.kind === 'fire' || q.kind === 'van';
      const load = clamp(Math.max(0, q.a ?? 0) / 1.5 + (q.v ?? 0) / 40, 0, 1);
      X.fuel = (heavy ? 3e-4 : 1.6e-4) * (1 + 6 * load);
      X.water = X.fuel * EXHAUST.water;
      X.heat = X.fuel * EXHAUST.lhv * EXHAUST.heatShare;
      X.soot = heavy ? X.fuel * 2e-3 * (0.15 + 3 * load * load) : 0;
      const len = q.len ?? 4.4;
      const p = [q.x - Math.cos(q.yaw) * (len / 2 + 0.05), (q.y ?? 0) + 0.3, q.z + Math.sin(q.yaw) * (len / 2 + 0.05)];
      emitInto(sim, p, X, dt, heavy ? 0.4 + 0.6 * load : 0);
    }
  }
}

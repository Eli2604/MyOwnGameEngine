import { aeroForces } from './carPhysics.js';
import { windProfile } from './airPressure.js';

/**
 * The wind a car meets (sim/cars.js carEnv, each frame): env.wind = [wx, wz] (world, m/s) for the
 * tyres' model (sim/carPhysics.js aeroForces: the drag, the side force at its centre of pressure,
 * the lift; physics/carCore.js puts them on its body), and c.wind for the driver, the HUD and the
 * sound.
 *
 *  - The weather's wind (sim.weather: its speed and direction, with the drift's gusts when it
 *    varies: sim/weather.js WeatherDrift) at the height of the car's side (the wind's profile:
 *    less near the ground), sheltered under a roof, in a tunnel, a garage (sim/air.js windShelter:
 *    the air cell over its roof).
 *  - Its own gusts: the turbulence of the wind near the ground, a few seconds long (an
 *    Ornstein-Uhlenbeck process per car: ±15 % of the wind's strength (±30 % when the weather is
 *    changeable), its direction ±10°), so two cars a little apart do not feel the same gust.
 *  - A test or a scene may give it: ctx.wind = [wx, wz] or (c, t) => [wx, wz] (then no gusts of its
 *    own unless ctx.gusts).
 *
 * c.wind: { x, z (the wind, m/s), speed, rel (the air past it, m/s), cross (the wind across its
 * way, + from its left), side (N: the side force; + right), beta (rad: the relative wind off its
 * nose), gust (−1..1: the gust now), lean (the side force as a share of what tips it over) }.
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A car's gust state (seeded by the car). */
function gustOf(c) {
  if (c._gust) return c._gust;
  let s = 0x9e3779b9;
  for (const ch of String(c.id ?? c.owner ?? Math.round((c.x ?? 0) * 7 + (c.z ?? 0) * 13))) s = Math.imul(s ^ ch.charCodeAt(0), 0x85ebca6b) >>> 0;
  c._gust = { g: 0, d: 0, t: c.t ?? 0, s: s || 1 };
  return c._gust;
}
function gauss(G) {
  const r = () => {
    let t = (G.s = (G.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}
const ou = (G, x, dt, tau) => {
  const a = Math.exp(-dt / tau);
  return x * a + Math.sqrt(1 - a * a) * gauss(G);
};

/** How much of the wind reaches the car (1 in the open; under a roof a little; out of the air grid: the open). */
function shelterAt(w, c) {
  const sh = w?.shelter;
  if (!sh || !w.ah) return 1;
  const ax = Math.floor(c.x / w.ah), ay = Math.floor((c.y + (c.spec.H ?? 1.5) + 0.4) / w.ah), az = Math.floor(c.z / w.ah);
  if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return 1;
  return sh[w.airIdx(ax, ay, az)];
}

/** The wind at car c now ([wx, wz]); c.wind set. ctx: sim/cars.js's ({ world, sim, wind?, gusts? }). */
export function windAtCar(c, ctx) {
  const t = c.t ?? 0;
  let wx = 0, wz = 0, gusty = true, k = 0.15;
  if (ctx.wind) {
    const W = typeof ctx.wind === 'function' ? ctx.wind(c, ctx.world?.time ?? t) : ctx.wind;
    wx = W?.[0] ?? 0;
    wz = W?.[1] ?? 0;
    gusty = !!ctx.gusts;
  } else {
    const W = ctx.sim?.weather;
    if (W && W.windSpeed > 0) {
      const rad = ((W.windDir ?? 0) * Math.PI) / 180;
      const p = windProfile(c.spec.cpH ?? 0.7) * shelterAt(ctx.world, c);
      wx = Math.cos(rad) * W.windSpeed * p;
      wz = Math.sin(rad) * W.windSpeed * p;
      if (W.vary === 'changeable') k = 0.3;
    }
  }
  const G = gustOf(c);
  const dt = clamp(t - G.t, 0, 1);
  G.t = t;
  let g = 0;
  if (gusty && (wx || wz)) {
    if (dt > 0) {
      G.g = ou(G, G.g, dt, 2.5);
      G.d = ou(G, G.d, dt, 4);
    }
    g = clamp(G.g, -2.2, 2.2);
    const f = Math.max(0, 1 + k * g), th = 0.17 * clamp(G.d, -2, 2);
    const ct = Math.cos(th), st = Math.sin(th);
    [wx, wz] = [(wx * ct - wz * st) * f, (wx * st + wz * ct) * f];
  }
  const wind = (c._windV ??= [0, 0]);
  wind[0] = wx;
  wind[1] = wz;
  const A = aeroForces(c, wind, (c._aeroOut ??= {}));
  const S = c.spec;
  const tip = (c.spec.mass + (c.load ?? 0)) * 9.81 * (S.track ?? 1.6) * 0.5;
  c.wind = Object.assign(c.wind ?? {}, {
    x: wx, z: wz, speed: Math.hypot(wx, wz), rel: A.rel, cross: A.cross, side: A.fy, drag: A.fx, beta: A.beta, gust: clamp(g / 2, -1, 1),
    lean: (Math.abs(A.fy) * (S.cpH ?? 0.7)) / Math.max(1, tip),
  });
  return wind;
}

import { satDensity } from './exhaust.js';
import { startEngine } from './carPhysics.js';
import { carShapeOf, shapePanels } from './carShape.js';

/**
 * A car in winter (no three.js): the snow on its roof, bonnet, boot and glass, the frost and
 * rime on its glass and paint after a clear freezing night, the mist on the inside of its glass,
 * and how all of that is cleared.
 *
 * Its glass (the windscreen, the rear window, the side windows) is a grid of cells over each
 * pane (WINTER_GRID; finer cells on a better GPU are only the drawing's: render/carWinter.js),
 * each with its temperature and what is on it: frost (hoar, outside), ice (a glaze: water
 * frozen on it), snow, a wet film (melt water, washer fluid, with its antifreeze), and mist
 * (condensed on the inside). Each step:
 *
 *  - The glass's heat: the air outside (faster with the wind and the car's speed), the clear
 *    sky (it takes ~75 W/m² from what faces it by night: the glass goes several degrees below
 *    the air, below its frost point), the sun, the cabin's air inside, and the heater: its warm
 *    air blown up the windscreen from the vents at its foot and at the ends of the dash, so the
 *    frost melts from the vents' side outwards; the heated rear window's lines.
 *  - Frost grows on glass below the frost point of the air (vapour deposited, as on the ground:
 *    sim/weather.js's clear night), sublimes off above it; dew where it is over 0 °C.
 *  - Melting (334 kJ/kg): frost, ice and then the snow on it, into a wet film that runs off;
 *    a film below its freezing point (water at 0 °C, washer fluid at its antifreeze's) freezes
 *    to ice again: water sprayed or poured on freezing glass glazes it.
 *  - The cabin (sim/carWinter.js's own: its air's temperature and vapour): the heater warms it
 *    off the engine's coolant (sim/exhaust.js c.engineT: a cold engine gives no heat), the
 *    people in it breathe into it; where its vapour is over the saturation at the glass's
 *    temperature it mists the glass, and clears where the glass is warmer.
 *  - The snow on the roof, bonnet and boot: falls on it while it stands, melts by the heat under
 *    it (the bonnet from the engine, the roof from the cabin), slides off forward onto the
 *    windscreen on a hard stop, off a warmed roof, and blows off at speed.
 *
 * What the driver sees (sightOf): the clear share of the windscreen in front of him, with a
 * little of the side windows'. An AI driver (ai/carDriver.js) goes slowly or waits half blind;
 * a man getting in clears it first (sim/occupants.js: the scrape).
 *
 *   stepCarWinter(sim, dt, D)    each thermo step (sim/simulation.js), the world's cars
 *   carWinter(c, env)            its state (made on first use)
 *   scrape(c, pane, u, v, r, dt) a scraper's stroke at (u, v) (0..1 over the pane), r metres
 *   pourWater(c, pane, litres, Tw)
 *   setWipers(c, on), washer(c, seconds), setHeater(c, on), setRearHeat(c, on)
 *   sightOf(c)                   0..1
 */
export const WINTER = {
  frostKg: 0.03, // kg/m² of hoar frost that is a full white (≈0.3 mm)
  iceKg: 0.25, // kg/m² of glaze: 1
  mistKg: 0.008, // kg/m² of condensed mist inside: 1
  snowOpaque: 0.006, // m of snow on glass that hides everything
  glassC: 9000, // J/(m²·K): 4 mm of glass
  latent: 334e3,
  sky: 75, // W/m²: what a clear sky takes from a surface facing it (by night)
  cabinC: 60e3, // J/K: the cabin's air, seats, trim
  cabinUA: 35, // W/K through its body
  cabinV: 3, // m³
  heaterMax: 6000, // W
  rearLine: 450, // W/m² under a line of the heated rear window
  breath: 1.2e-5, // kg/s of vapour a person breathes out
  freshSnow: 100, // kg/m³
};
/** The panes' grids (cells across, up). */
export const WINTER_GRID = { ws: [24, 12], rear: [20, 16], sideL: [16, 8], sideR: [16, 8] };
export const PANES = ['ws', 'rear', 'sideL', 'sideR'];
export const SURFACES = ['roof', 'bonnet', 'boot'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Saturation vapour density over ice (kg/m³) at T °C. */
const satIce = (T) => (T >= 0 ? satDensity(T) : (611.2 * Math.exp((22.46 * T) / (272.62 + T))) / (461.5 * (T + 273.15)));
const hash = (i, k) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The car's panes and the surfaces snow lies on, in its own frame (x forward, y up, z across, the
 * driver on −z): each { o, eu, ev, n } (a corner, its two sides as vectors, its outward normal)
 * and its size (m). The plain car's are its shaped body's glass (sim/carShape.js: a raked
 * windscreen and rear window, side windows leaning in; quad: a pane's four corners), the snow's
 * surfaces its roof, bonnet and boot (line: their height along them); the SUV's models/suv.js
 * SUV_PARTS cabin.
 */
export function winterPanels(c) {
  const S = c.spec ?? {};
  if (S.dyn !== 'multibody') return shapePanels(carShapeOf(c));
  const L = S.L ?? 4.2, W = S.W ?? 1.8, H = S.H ?? 1.45;
  let belt = 0.95, cx0 = -0.3 * L, cx1 = 0.2 * L, top = H, inset = 0.06;
  if (S.dyn === 'multibody') {
    const k = L / 4.93;
    cx0 = -1.6 * k;
    cx1 = 1.0 * k;
    belt = 1.0;
    top = 1.7 * (H / 1.7);
    inset = 0.08;
  }
  const hw = W / 2 - inset, gh = top - belt, gl = cx1 - cx0;
  const P = {
    ws: { o: [cx1 + 0.01, belt, -hw], eu: [0, 0, 2 * hw], ev: [0, gh, 0], n: [1, 0, 0], up: 0.6 },
    rear: { o: [cx0 - 0.01, belt, hw], eu: [0, 0, -2 * hw], ev: [0, gh, 0], n: [-1, 0, 0], up: 0.6 },
    sideL: { o: [cx0, belt, -hw - 0.01], eu: [gl, 0, 0], ev: [0, gh, 0], n: [0, 0, -1], up: 0.5 },
    sideR: { o: [cx1, belt, hw + 0.01], eu: [-gl, 0, 0], ev: [0, gh, 0], n: [0, 0, 1], up: 0.5 },
    roof: { o: [cx0, top, -hw], eu: [gl, 0, 0], ev: [0, 0, 2 * hw], n: [0, 1, 0], up: 1 },
    bonnet: { o: [cx1, belt, -W / 2 + 0.02], eu: [L / 2 - cx1 - 0.03, 0, 0], ev: [0, 0, W - 0.04], n: [0, 1, 0], up: 1 },
    boot: { o: [-L / 2 + 0.03, belt, -W / 2 + 0.02], eu: [cx0 + L / 2 - 0.03, 0, 0], ev: [0, 0, W - 0.04], n: [0, 1, 0], up: 1 },
  };
  for (const k in P) {
    P[k].w = Math.hypot(...P[k].eu);
    P[k].h = Math.hypot(...P[k].ev);
  }
  return P;
}

function makePane(id, geo) {
  const [nu, nv] = WINTER_GRID[id];
  const n = nu * nv;
  return {
    id, nu, nv, w: geo.w, h: geo.h, up: geo.up,
    frost: new Float32Array(n), ice: new Float32Array(n), snow: new Float32Array(n), mist: new Float32Array(n),
    wet: new Float32Array(n), anti: new Float32Array(n), T: new Float32Array(n), clear: new Float32Array(n).fill(1),
    scr: new Float32Array(n), // (where a scraper has been: its lines drawn there, render/carWinter.js)
    version: 0,
  };
}

/** Its winter state (made the first time: as the night left it, by the weather and c.params.frost / snowOnCar). */
export function carWinter(c, env = {}) {
  if (c.winter) return c.winter;
  const Tamb = env.Tamb ?? 5, RH = env.RH ?? 0.7;
  const geo = winterPanels(c);
  const W = {
    geo, panes: {}, Tc: Tamb, rhoC: satDensity(Tamb) * Math.min(1, RH + 0.1),
    surf: { roof: { d: 0, slide: 0 }, bonnet: { d: 0, slide: 0 }, boot: { d: 0, slide: 0 } },
    bodyFrost: 0, heater: false, rearHeat: false, rearUntil: 0, wipers: false, wiperT: 0, wiperA: 0, washT: 0,
    washAnti: c.params?.screenwash === 'water' ? 0 : c.params?.screenwash === 'summer' ? 0.05 : 0.45,
    chunks: [], events: [], sight: 1, version: 0, uPrev: 0,
  };
  for (const id of PANES) W.panes[id] = makePane(id, geo[id]);
  // as the night left it: frost after a clear frost, the snow that fell on it
  const pf = c.params?.frost ?? 'auto';
  let frost = 0;
  if (pf === 'heavy') frost = 1;
  else if (pf === 'light') frost = 0.45;
  else if (pf === 'auto' && Tamb <= 1) frost = clamp((1.5 - Tamb) / 5, 0, 1) * clamp((RH - 0.45) / 0.35, 0, 1) * (env.clear ?? 0.5);
  // (the night's snow: the weather's lying snow, else the snow lying on the ground round it (a
  // scene's snowfields: groundSnowNear) on a car that stood there, not one already driving its lap)
  const fromGround = env.groundSnow > 0 && Tamb < 3 && !c.params?.lap ? Math.min(0.12, env.groundSnow * 0.5) : 0;
  const snow = Number(c.params?.snowOnCar ?? (env.snowCover > 0 && Tamb < 1.5 ? env.snowCover * 0.6 : fromGround)) || 0;
  for (const id of PANES) {
    const P = W.panes[id];
    P.T.fill(Tamb - 2 * (env.clear ?? 0.5));
    for (let i = 0; i < P.frost.length; i++) {
      // (thicker towards the middle of a pane, feathered at its edges: the frame's warmth)
      const u = (i % P.nu) / (P.nu - 1), v = Math.floor(i / P.nu) / (P.nv - 1);
      const edge = Math.min(u, 1 - u, v, 1 - v);
      P.frost[i] = frost * (0.75 + 0.25 * Math.min(1, edge * 6)) * (0.85 + 0.3 * hash(i, 1));
      P.snow[i] = id === 'ws' || id === 'rear' ? Math.min(0.03, snow * 0.35 * (0.6 + 0.4 * v) * (0.8 + 0.4 * hash(i, 2))) : snow > 0.02 && v > 0.8 ? 0.004 : 0;
      P.mist[i] = frost > 0.3 ? 0.35 * frost * hash(i, 3) : 0;
    }
  }
  W.bodyFrost = frost;
  W.surf.roof.d = snow;
  W.surf.bonnet.d = snow * 0.9;
  W.surf.boot.d = snow * 0.9;
  // (the heater as it was left: on; and on in a car left running to warm up, as its driver leaves it, unless set off)
  if (c.params?.heater === 'on' || (c.params?.engine === 'running' && c.params?.heater !== 'off')) W.heater = true;
  // (its climate control's set point, °C: stepOneCar)
  W.setT = Number(c.params?.cabinT) || 21;
  if (c.params?.rearHeat === 'on') W.rearHeat = true;
  return (c.winter = W);
}

/* ------------------------------------------------------------------ the panes */

/** Clarity of a pane's cell (0 blind .. 1 clear). */
export function cellClear(P, i) {
  return (1 - Math.min(1, P.frost[i])) * (1 - 0.55 * Math.min(1, P.ice[i])) * (1 - Math.min(1, P.snow[i] / WINTER.snowOpaque)) * (1 - 0.85 * Math.min(1, P.mist[i])) * (1 - 0.25 * Math.min(1, P.wet[i] / 0.05));
}

/** The heater's air on a cell of a pane: 0..1 (the windscreen's vents at its foot and at both ends of the dash). */
function ventWeight(id, u, v) {
  // (the jets at its foot; their air runs on up the glass, cooling as it goes)
  if (id === 'ws') return Math.max((0.3 + 0.7 * Math.exp(-v / 0.3)) * (0.75 + 0.25 * Math.cos((u - 0.5) * Math.PI)), 0.8 * Math.exp(-(Math.min(u, 1 - u) + v * 0.6) / 0.12));
  // (the side windows: the dash's end vents aim at their front lower corner)
  if (id === 'sideL' || id === 'sideR') return 0.7 * Math.exp(-((1 - u) * 1.3 + v) / 0.3);
  return 0.06; // the rear: the cabin's air only
}

/** The rear window's heating lines: the rows a line runs along. */
const rearLine = (row, nv) => row % 2 === 1 && row < nv - 1;

/**
 * One step of a pane's heat and what is on it. env: { Tamb, RH, hOut, qSky, qSun, snowRate,
 * Tc, Tv, fan, rhoC, rear }. Returns the vapour (kg/m² over the pane, summed) it took from the
 * cabin's air.
 */
function stepPane(P, dt, e) {
  const { nu, nv } = P;
  const C = WINTER.glassC, Lh = WINTER.latent;
  const du = P.w / nu, dv = P.h / nv;
  const G = (1 * 0.004) / Math.max(1e-4, du * du), Gv = (1 * 0.004) / Math.max(1e-4, dv * dv);
  const rhoA = satDensity(e.Tamb) * e.RH;
  const hmOut = e.hOut / 1250;
  let tookIn = 0;
  const T0 = (P._T0 ??= new Float32Array(P.T.length));
  T0.set(P.T);
  const snowIn = e.snowRate > 0 ? (e.snowRate / WINTER.freshSnow) * P.up * (P.id === 'ws' || P.id === 'rear' ? 0.45 : 0.08) * dt : 0;
  const snowCap = P.id === 'ws' || P.id === 'rear' ? 0.04 : 0.008;
  for (let r = 0; r < nv; r++)
    for (let q = 0; q < nu; q++) {
      const i = q + nu * r;
      const u = (q + 0.5) / nu, v = (r + 0.5) / nv;
      const T = T0[i];
      const vw = e.fan > 0 ? ventWeight(P.id, u, v) : 0;
      const Tin = e.Tc + vw * (e.Tv - e.Tc);
      const hIn = 4 + 35 * e.fan * vw;
      // snow on it insulates it from the sky and the air
      const ins = 1 / (1 + P.snow[i] / 0.01);
      let q0 = (e.hOut * (e.Tamb - T) + e.qSky * P.up + e.qSun * P.up * 0.6) * ins + hIn * (Tin - T);
      if (e.rear && P.id === 'rear' && rearLine(r, nv)) q0 += WINTER.rearLine * 2;
      // along the glass (4 mm of it)
      if (q > 0) q0 += G * (T0[i - 1] - T);
      if (q < nu - 1) q0 += G * (T0[i + 1] - T);
      if (r > 0) q0 += Gv * (T0[i - nu] - T);
      if (r < nv - 1) q0 += Gv * (T0[i + nu] - T);
      let Tn = T + (q0 * dt) / C;
      // melting what is on it (at 0 °C it takes the heat before the glass warms past it)
      if (Tn > 0 && P.frost[i] + P.ice[i] + P.snow[i] > 0) {
        let J = Tn * C;
        let m = Math.min(P.frost[i] * WINTER.frostKg, J / Lh);
        P.frost[i] -= m / WINTER.frostKg;
        J -= m * Lh;
        let melt = m;
        m = Math.min(P.ice[i] * WINTER.iceKg, J / Lh);
        P.ice[i] -= m / WINTER.iceKg;
        J -= m * Lh;
        melt += m;
        // (the snow on it: from underneath, the glass's warmth; it slides off once its foot is wet)
        m = Math.min(P.snow[i] * 300, J / Lh);
        P.snow[i] -= m / 300;
        J -= m * Lh;
        melt += m;
        if (melt > 0 && P.snow[i] > 0 && P.id !== 'roof') P.snow[i] *= Math.exp(-dt * 0.02);
        P.wet[i] += melt;
        Tn = J / C;
      }
      // the film: freezes below its freezing point, runs off, dries
      if (P.wet[i] > 0) {
        const Tf = -45 * P.anti[i];
        if (Tn < Tf) {
          const m = Math.min(P.wet[i], ((Tf - Tn) * C) / Lh);
          P.wet[i] -= m;
          P.ice[i] += m / WINTER.iceKg;
          Tn += (m * Lh) / C;
        }
        // (washer fluid with antifreeze dissolves the frost under it)
        if (P.anti[i] > 0.1 && P.frost[i] > 0) {
          const m = Math.min(P.frost[i] * WINTER.frostKg, P.wet[i] * P.anti[i] * 2 * dt);
          P.frost[i] -= m / WINTER.frostKg;
          P.anti[i] *= P.wet[i] / (P.wet[i] + m); // (diluted by it)
          P.wet[i] += m;
        }
        // (what is over a thin film runs off; the film itself only dries)
        const film = 0.04;
        if (P.wet[i] > film) P.wet[i] = film + (P.wet[i] - film) * Math.exp(-dt * 0.08);
        P.wet[i] *= Math.exp(-dt * 0.0015 * e.hOut / 10);
        if (P.wet[i] < 1e-5) {
          P.wet[i] = 0;
          P.anti[i] = 0;
        }
      }
      // frost: deposited below the air's frost point, sublimed above it (under snow: neither)
      if (P.snow[i] < 0.002) {
        const flux = hmOut * (rhoA - satIce(Tn));
        if (Tn < 0) {
          if (flux > 0 || P.frost[i] > 0) P.frost[i] = Math.max(0, P.frost[i] + (flux * dt) / WINTER.frostKg);
        } else if (flux > 0) P.wet[i] += flux * dt; // dew
      }
      // snow falling on it
      if (snowIn > 0 && P.snow[i] < snowCap) P.snow[i] = Math.min(snowCap, P.snow[i] + snowIn * (Tn < 0.5 ? 1 : 0.3));
      // mist inside: the cabin's vapour on glass colder than its dew point (cleared where it is warmer)
      const hmIn = hIn / 1250;
      // (its inner face a little warmer than its outer, which the sky and the wind take)
      const Tface = Tn + 0.25 * (Tin - Tn);
      const fl = hmIn * (e.rhoC - satIce(Tface)) * dt;
      if (fl > 0 || P.mist[i] > 0) {
        const m0 = P.mist[i];
        P.mist[i] = Math.min(1.5, Math.max(0, m0 + fl / WINTER.mistKg));
        tookIn += (P.mist[i] - m0) * WINTER.mistKg;
      }
      P.T[i] = Tn;
      if (P.frost[i] < 0) P.frost[i] = 0;
      if (P.ice[i] < 0) P.ice[i] = 0;
      if (P.snow[i] < 1e-8) P.snow[i] = 0;
      if (P.frost[i] > 2) P.frost[i] = 2;
    }
  return (tookIn * P.w * P.h) / (nu * nv);
}

function updateClear(P) {
  for (let i = 0; i < P.clear.length; i++) P.clear[i] = cellClear(P, i);
  P.version++;
}

/* ------------------------------------------------------------------ the snow on it */

function stepSurfaces(c, W, dt, e) {
  const sp = Math.hypot(c.vx ?? 0, c.vz ?? 0);
  const u = c.u ?? sp;
  const acc = c._wPrevU == null ? 0 : (u - c._wPrevU) / Math.max(1e-3, dt);
  c._wPrevU = u;
  const out = [];
  for (const id of SURFACES) {
    const S = W.surf[id];
    const k = id === 'bonnet' ? 6 : id === 'roof' ? 2.2 : 0.6;
    const Tin = id === 'bonnet' ? e.Te : id === 'roof' ? W.Tc : (W.Tc + e.Tamb) / 2;
    const ins = 1 / (1 + S.d / 0.03);
    // the surface under the snow: between the air (and the sky), and what is under it
    const Ts = (e.hOut * e.Tamb * ins + e.qSky * ins + e.qSun * 0.5 * ins + k * Tin) / (e.hOut * ins + k);
    S.T = Ts;
    // (the snow at 0 °C: what comes up through the panel and in from the air above it melts it)
    const q = k * Tin + (e.hOut * e.Tamb + e.qSky + e.qSun * 0.5) * ins;
    if (S.d > 0 && q > 0) {
      S.d = Math.max(0, S.d - (q / WINTER.latent / 150) * dt);
      S.wetFoot = Math.min(1, (S.wetFoot ?? 0) + dt / 60);
    } else if (S.wetFoot) S.wetFoot = Math.max(0, S.wetFoot - dt / 600);
    if (e.snowRate > 0 && sp < 3 && Ts < 0.5) S.d += (e.snowRate / WINTER.freshSnow) * dt;
    if (id !== 'bonnet' && Ts < 0) W.bodyFrost = clamp(W.bodyFrost + (e.hOut / 1250) * (satDensity(e.Tamb) * e.RH - satIce(Ts - 2)) * dt / WINTER.frostKg, 0, 1);
    if (!(S.d > 0.004)) continue;
    // blown off at speed (in lumps), slid off on a hard stop or off a warmed roof
    if (sp > 12) {
      const f = 1 - Math.exp(-dt * 0.04 * ((sp - 12) / 4) ** 2);
      const m = S.d * f;
      S.d -= m;
      if (m > 0.002) out.push({ from: id, d: m, kind: 'blown' });
    }
    if (id === 'roof' && S.d > 0.015 && (-acc > 3.5 || ((S.wetFoot ?? 0) > 0.5 && sp > 1.5))) {
      const m = S.d * (-acc > 3.5 ? 0.85 : 0.6);
      S.d -= m;
      out.push({ from: id, d: m, kind: -acc > 3.5 ? 'forward' : 'off' });
      // onto the windscreen (its top first) and the bonnet: blind again
      if (-acc > 3.5) {
        const P = W.panes.ws;
        for (let i = 0; i < P.snow.length; i++) {
          const v = Math.floor(i / P.nu) / (P.nv - 1);
          P.snow[i] = Math.min(0.05, P.snow[i] + m * 0.5 * (0.4 + 0.6 * v));
        }
        W.surf.bonnet.d += m * 0.3;
      }
    }
  }
  for (const ev of out) {
    W.events.push({ ...ev, t: c.t ?? 0 });
    W.chunks.push({ from: ev.from, d: ev.d, kind: ev.kind, age: 0 });
  }
  if (W.events.length > 20) W.events.splice(0, W.events.length - 20);
  if (W.chunks.length > 12) W.chunks.splice(0, W.chunks.length - 12);
}

/* ------------------------------------------------------------------ a step */

/** The people in it (breathing into its cabin). */
const aboard = (c) => (c.seats ?? []).filter((s) => s.who && !s.who.dead).length;

/**
 * One step of car c's winter, env: { Tamb, RH, wind, clear, sunEl, solar, snowRate } (the air
 * round it, the sky). Substeps of at most 1 s (the glass's heat).
 */
export function stepOneCar(c, dt, env) {
  const W = carWinter(c, env);
  const Te = c.engineT ?? env.Tamb;
  const people = aboard(c);
  // the heater: on with the engine and someone in it (defrost: the fan up, fresh air), or set
  const heaterOn = W.heater || (W.autoHeater !== false && people > 0 && (c.running || c.ice?.on));
  W.heaterOn = heaterOn;
  if (W.rearHeat && W.rearUntil > 0 && (c.t ?? 0) > W.rearUntil) W.rearHeat = false;
  const sp = Math.hypot(c.vx ?? 0, c.vz ?? 0);
  const night = (env.sunEl ?? 30) < 5;
  const qSky = -WINTER.sky * (env.clear ?? 0.5) * (night ? 1 : 0.6);
  const qSun = env.solar ?? 0;
  const hOut = 6 + 4 * Math.sqrt(Math.hypot(env.wind ?? 0, sp));
  const n = Math.max(1, Math.ceil(dt / 1 - 1e-9)), h = dt / n;
  const e = { Tamb: env.Tamb, RH: env.RH, hOut, qSky, qSun, snowRate: sp < 3 ? env.snowRate ?? 0 : 0, Tc: W.Tc, Tv: W.Tc, fan: 0, rhoC: W.rhoC, rear: W.rearHeat && (c.running || c.ice?.on), Te };
  for (let s = 0; s < n; s++) {
    // the heater's air: off the coolant (a cold engine blows cold air), at most its core's; its
    // thermostat (climate control: W.setT, 21 °C) blends in fresh air to hold the cabin there, the
    // losses through the body and the fresh air fed forward and what it is off by made up (× 3); a
    // screen not yet clear has it held 8 °C warmer (defrost). With none the cabin went on to 45 °C in
    // 15 min.
    const fan = heaterOn ? 1 : 0;
    const TvMax = W.Tc + Math.max(0, Te - 4 - W.Tc) * 0.85;
    const setT = (W.setT ?? 21) + ((W.sight ?? 1) < 0.85 ? 8 : 0);
    const Tv = !heaterOn ? W.Tc : clamp(setT + ((WINTER.cabinUA + 25) * (setT - env.Tamb) - 90 * people) / 220 + 3 * (setT - W.Tc), Math.min(env.Tamb, TvMax), TvMax);
    let Ph = heaterOn ? Math.min(WINTER.heaterMax, 220 * (Tv - W.Tc)) : 0;
    if (Ph > 0 && c.engineT != null) c.engineT -= (Ph * h) / 60e3; // (the heat is the coolant's; blown cooler than the cabin: fresh air, none of it)
    e.Tc = W.Tc;
    e.Tv = Tv;
    e.fan = fan;
    e.rhoC = W.rhoC;
    let took = 0;
    for (const id of PANES) took += stepPane(W.panes[id], h, e);
    // the cabin: heated, losing heat through the body, the people's warmth and breath, fresh air
    W.Tc += ((Ph + 90 * people - WINTER.cabinUA * (W.Tc - env.Tamb) - (fan ? 25 : 0) * (W.Tc - env.Tamb)) * h) / WINTER.cabinC;
    const ach = fan ? 0.004 : 0.0006;
    const rhoOut = satDensity(env.Tamb) * env.RH;
    W.rhoC += (people * WINTER.breath * h - took) / WINTER.cabinV - (W.rhoC - rhoOut) * ach * h;
    // (more than its air can hold: it condenses on the glass, the coldest first)
    const sc = satDensity(W.Tc);
    if (W.rhoC > sc) {
      let ex = (W.rhoC - sc) * WINTER.cabinV, wsum = 0;
      for (const id of PANES) {
        const P = W.panes[id];
        for (let i = 0; i < P.T.length; i++) wsum += Math.max(0.1, W.Tc - P.T[i]) * (P.w * P.h) / P.T.length;
      }
      for (const id of PANES) {
        const P = W.panes[id];
        for (let i = 0; i < P.T.length; i++) P.mist[i] = Math.min(1.5, P.mist[i] + (ex * Math.max(0.1, W.Tc - P.T[i])) / wsum / WINTER.mistKg);
      }
      W.rhoC = sc;
    }
    if (W.rhoC < 0) W.rhoC = 0;
  }
  stepSurfaces(c, W, dt, { Tamb: env.Tamb, RH: env.RH, hOut, qSky, qSun, snowRate: env.snowRate ?? 0, Te });
  stepWipers(c, W, dt);
  for (const id of PANES) updateClear(W.panes[id]);
  W.sight = sightOf(c);
  W.version++;
  return W;
}

/** Is there something over (x, z) above height y (a roof, a tree)? */
export function roofedAt(w, x, y, z) {
  if (!w?.colTop || !w.h) return false;
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return false;
  const t = w.colTop[cx + w.nx * cz];
  return t >= 0 && (t + 1) * w.h > y;
}

/**
 * The snow lying on the ground round car c (m: the mean depth over the snow field's cells 2..8 m
 * from it that hold any), or 0 where less than a fifth of them do: what the night left on a car
 * standing there (its own spot may be a cleared lay-by).
 */
export function groundSnowNear(w, c) {
  const S = w?.snow;
  if (!S?.depth || !(S.sh > 0)) return 0;
  const R = 8, r0 = 2, n = Math.ceil(R / S.sh);
  const cx = Math.floor(c.x / S.sh), cz = Math.floor(c.z / S.sh);
  const st = Math.max(1, Math.floor(n / 16));
  let sum = 0, cnt = 0, all = 0;
  for (let dz = -n; dz <= n; dz += st)
    for (let dx = -n; dx <= n; dx += st) {
      const d2 = (dx * dx + dz * dz) * S.sh * S.sh;
      if (d2 > R * R || d2 < r0 * r0) continue;
      const X = cx + dx, Z = cz + dz;
      if (X < 0 || Z < 0 || X >= S.sx || Z >= S.sz) continue;
      const j = X + S.sx * Z;
      if (!S.cover[j]) continue;
      all++;
      if (S.depth[j] > 0.01) (sum += S.depth[j]), cnt++;
    }
  return all && cnt >= all * 0.2 ? sum / cnt : 0;
}

/** Each thermo step: the world's cars (sim/simulation.js). */
export function stepCarWinter(sim, dt, D = {}) {
  const w = sim.world;
  if (!w?.cars?.length || !(dt > 0)) return;
  const Wx = sim.weather ?? {};
  const Tamb0 = Wx.ambient ?? w.ambient ?? 10;
  // (warm weather and nothing on any car: nothing to do)
  if (Tamb0 > 8 && !w.cars.some((c) => c.winter)) return;
  for (const c of w.cars) {
    if (c.bk || c.spec?.tracked || c.dead && c.burning) continue;
    // (a scene's car left running from the start: params.engine)
    if (c.params?.engine === 'running' && !c._sceneStart && !c.dead) {
      c._sceneStart = true;
      c.keepRunning = true;
      startEngine(c);
    }
    const p = [c.x, c.y + 1, c.z];
    let Tamb = Tamb0;
    if (w.airT && w.ah) {
      const ax = Math.floor(p[0] / w.ah), ay = Math.floor(p[1] / w.ah), az = Math.floor(p[2] / w.ah);
      if (ax >= 0 && ay >= 0 && az >= 0 && ax < w.anx && ay < w.any && az < w.anz) Tamb = w.airT[w.airIdx(ax, ay, az)];
    }
    // (under a roof, a garage's: no sky over it, no snow on it)
    const roofed = roofedAt(w, c.x, c.y + (c.spec?.H ?? 1.5) + 0.3, c.z);
    stepOneCar(c, dt, {
      Tamb, RH: D.rh ?? Wx.humidity ?? 0.7, wind: Math.hypot(D.windX ?? 0, D.windZ ?? 0) * (roofed ? 0.1 : 1),
      clear: roofed ? 0 : D.clear ?? 0.5, sunEl: D.sunEl ?? 30, solar: roofed ? 0 : D.solar ?? 0, snowRate: roofed ? 0 : D.snowRate ?? 0,
      // (a car that stood the night under a roof: none of the night's snow on it)
      snowCover: roofed ? 0 : Wx.snowCover ?? 0,
      groundSnow: roofed || c.winter ? 0 : groundSnowNear(w, c),
    });
  }
}

/* ------------------------------------------------------------------ clearing it */

/** The wipers: on or off (they sweep each WIPER.period s). */
export const WIPER = { period: 1.3, sweep: 1.9, pivots: [0.08, 0.5], reach: 0.95 };
export function setWipers(c, on) {
  carWinter(c).wipers = !!on;
}
/** The washer: fluid sprayed on the windscreen for s seconds (and the wipers on). */
export function washer(c, s = 1.5) {
  const W = carWinter(c);
  W.washT = Math.max(W.washT, s);
  W.wipers = true;
}
export function setHeater(c, on) {
  const W = carWinter(c);
  W.heater = !!on;
  W.autoHeater = on ? true : false;
}
/** The heated rear window (off by itself after 15 minutes). */
export function setRearHeat(c, on) {
  const W = carWinter(c);
  W.rearHeat = !!on;
  W.rearUntil = on ? (c.t ?? 0) + 900 : 0;
}

/**
 * Rain on its glass (mm/h): a wet film on the windscreen and the rear window (more on the windscreen at
 * speed: it drives into the drops), running off; then the wipers (each heat step it is in
 * stepCarWinter; a director holding a place's heat steps it itself: src/office/officeScript.js).
 */
export function glassInRain(c, dt, rain = 0) {
  const W = carWinter(c);
  if (rain > 0) {
    const sp = Math.abs(c.u ?? 0);
    for (const [id, k] of [['ws', 1 + sp / 8], ['rear', 0.4], ['sideL', 0.25], ['sideR', 0.25]]) {
      const P = W.panes[id];
      const add = rain * 2.2e-4 * k * dt;
      for (let i = 0; i < P.wet.length; i++) P.wet[i] = Math.min(0.06, P.wet[i] * (1 - 0.15 * dt) + add * (0.6 + 0.8 * hash(i + Math.floor((c.t ?? 0) * 3) * 977, 9)));
      P.version++;
    }
  }
  stepWipers(c, W, dt);
  W.panes.ws.version++;
}

function stepWipers(c, W, dt) {
  const P = W.panes.ws;
  if (W.washT > 0) {
    const s = Math.min(dt, W.washT);
    W.washT -= s;
    for (let i = 0; i < P.wet.length; i++) {
      const v = Math.floor(i / P.nu) / (P.nv - 1);
      // (the jets hit its upper middle; it runs down)
      const m = 0.06 * s * (0.5 + 0.5 * v);
      const tot = P.wet[i] + m;
      P.anti[i] = (P.anti[i] * P.wet[i] + W.washAnti * m) / tot;
      P.wet[i] = tot;
    }
  }
  if (!W.wipers && W.wiperA <= 0.001) return;
  // the blades' angle: up from flat and back each period (they park flat when switched off)
  const a0 = W.wiperA;
  W.wiperT += dt;
  let a = (WIPER.sweep * (1 - Math.cos((2 * Math.PI * W.wiperT) / WIPER.period))) / 2;
  if (!W.wipers && a < a0 && a < 0.02) {
    a = 0;
    W.wiperT = 0;
  }
  W.wiperA = a;
  const lo = Math.min(a0, a), hi = Math.max(a0, a);
  if (hi - lo < 1e-4) return;
  // (heavy snow stops them: they push it to the sides and stall)
  const stall = W.panes.ws.snow.reduce((s, x) => s + x, 0) / P.snow.length > 0.03;
  for (const px of WIPER.pivots) {
    const R = WIPER.reach * P.h;
    for (let r = 0; r < P.nv; r++)
      for (let q = 0; q < P.nu; q++) {
        const x = ((q + 0.5) / P.nu - px) * P.w, y = ((r + 0.5) / P.nv) * P.h;
        const d = Math.hypot(x, y);
        if (d > R || d < 0.06 * P.h) continue;
        // (each blade parks flat along the foot of the glass, to its pivot's right, and sweeps up and over)
        const th = Math.atan2(y, x);
        if (th < lo || th > hi) continue;
        const i = q + P.nu * r;
        if (stall) {
          P.snow[i] *= 0.9;
          continue;
        }
        P.snow[i] *= 0.15;
        P.wet[i] *= 0.4;
        // (rubber over frost: it smears what has softened, barely touches hard frost)
        P.frost[i] *= P.T[i] > -1 || P.anti[i] > 0.2 ? 0.55 : 0.97;
        P.ice[i] *= P.T[i] > -0.5 ? 0.7 : 0.995;
      }
  }
}

/** Cells of pane P within r metres of (u, v): fn(i, closeness 0..1). */
function cellsNear(P, u, v, r, fn) {
  const q0 = Math.max(0, Math.floor((u - r / P.w) * P.nu)), q1 = Math.min(P.nu - 1, Math.ceil((u + r / P.w) * P.nu));
  const r0 = Math.max(0, Math.floor((v - r / P.h) * P.nv)), r1 = Math.min(P.nv - 1, Math.ceil((v + r / P.h) * P.nv));
  for (let rr = r0; rr <= r1; rr++)
    for (let q = q0; q <= q1; q++) {
      const d = Math.hypot(((q + 0.5) / P.nu - u) * P.w, ((rr + 0.5) / P.nv - v) * P.h);
      if (d <= r) fn(q + P.nu * rr, 1 - d / r);
    }
}

/** A scraper's stroke over pane `pane` at (u, v), radius r (m), for dt s: frost, glaze and snow off (a few streaks left). */
export function scrape(c, pane, u, v, r = 0.1, dt = 0.1) {
  const W = carWinter(c);
  const P = W.panes[pane];
  if (!P) return 0;
  let done = 0;
  cellsNear(P, u, v, r, (i, k) => {
    const f = Math.min(1, dt * 6 * (0.4 + k));
    const floor = 0.08 * hash(i, 7); // (streaks)
    const b = P.frost[i] + P.ice[i] + P.snow[i] * 30;
    P.frost[i] = Math.max(Math.min(P.frost[i], floor), P.frost[i] * (1 - f));
    P.ice[i] = Math.max(0, P.ice[i] - dt * 1.2 * (0.4 + k));
    P.snow[i] *= 1 - f;
    P.scr[i] = Math.min(1, P.scr[i] + f);
    done += b - (P.frost[i] + P.ice[i] + P.snow[i] * 30);
  });
  updateClear(P);
  W.sight = sightOf(c);
  return done;
}

/** Brush the snow off a surface (roof, bonnet, boot) or a pane: share f of it. */
export function brushSnow(c, where, f = 1) {
  const W = carWinter(c);
  if (W.surf[where]) W.surf[where].d *= 1 - f;
  else if (W.panes[where]) {
    const P = W.panes[where];
    for (let i = 0; i < P.snow.length; i++) P.snow[i] *= 1 - f;
    updateClear(P);
  }
}

/**
 * Warm water poured over a pane (litres at Tw °C, down its middle): it melts what is on it where
 * it runs and leaves a wet film at ~0 °C, which freezes again on glass below freezing (a glaze).
 */
export function pourWater(c, pane, litres = 2, Tw = 45) {
  const W = carWinter(c);
  const P = W.panes[pane];
  if (!P) return;
  const cells = [];
  for (let i = 0; i < P.frost.length; i++) {
    const u = ((i % P.nu) + 0.5) / P.nu;
    if (Math.abs(u - 0.5) < 0.32) cells.push(i);
  }
  const area = (P.w * P.h * cells.length) / P.frost.length;
  const perM2 = litres / area; // kg/m²
  for (const i of cells) {
    // its heat (down to 0 °C) melts what is there; the rest warms the glass
    let J = perM2 * 4186 * Math.max(0, Tw);
    for (const k of ['frost', 'ice']) {
      const kg = k === 'frost' ? WINTER.frostKg : WINTER.iceKg;
      const m = Math.min(P[k][i] * kg, J / WINTER.latent);
      P[k][i] -= m / kg;
      J -= m * WINTER.latent;
      P.wet[i] += m;
    }
    const ms = Math.min(P.snow[i] * 300, J / WINTER.latent);
    P.snow[i] -= ms / 300;
    J -= ms * WINTER.latent;
    // (most of the water runs off: a film stays)
    P.wet[i] += Math.min(0.12, perM2 * 0.15);
    P.anti[i] = 0;
    // (it runs over the glass in seconds: the glass takes a little of its warmth)
    P.T[i] = Math.min(Tw, P.T[i] + Math.min(6, (J * 0.25) / WINTER.glassC));
  }
  updateClear(P);
  W.sight = sightOf(c);
}

/* ------------------------------------------------------------------ what can be seen */

/**
 * What the driver sees out of it (0 blind .. 1 clear): the windscreen in front of him (its
 * driver's half and middle, eye height) most, his side window a little. (Outside or inside.)
 */
export function sightOf(c) {
  const W = c.winter;
  if (!W) return 1;
  const P = W.panes.ws;
  let s = 0, n = 0;
  for (let r = 0; r < P.nv; r++)
    for (let q = 0; q < P.nu; q++) {
      const u = (q + 0.5) / P.nu, v = (r + 0.5) / P.nv;
      const wgt = Math.exp(-(((u - 0.3) / 0.28) ** 2)) * Math.exp(-(((v - 0.55) / 0.35) ** 2));
      s += P.clear[q + P.nu * r] * wgt;
      n += wgt;
    }
  const front = s / n;
  const L = W.panes.sideL;
  let side = 0;
  for (let i = 0; i < L.clear.length; i++) side += L.clear[i];
  side /= L.clear.length;
  return clamp(0.85 * front + 0.15 * side, 0, 1);
}

/** The mean clarity of a pane (0..1). */
export function paneClear(c, pane) {
  const P = c.winter?.panes?.[pane];
  if (!P) return 1;
  let s = 0;
  for (let i = 0; i < P.clear.length; i++) s += P.clear[i];
  return s / P.clear.length;
}

/** The speed limit (m/s) a driver who sees `sight` keeps to: half blind he creeps. */
export function blindSpeed(sight) {
  if (sight >= 0.7) return Infinity;
  return 1.5 + 25 * Math.max(0, sight - 0.15) ** 1.5;
}

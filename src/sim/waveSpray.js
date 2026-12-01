import { waveSpectrum, G, RHO_SEA, RHO_AIR } from './buoyancy.js';
import { MAT } from './materials.js';
import { shoalFactor } from './seaState.js';
import { F_LIQUID } from './world.js';

/**
 * Waves breaking on what stands in the sea, and the spray they throw (the colossus on its
 * plinth, a sea stack, a quay, a pier's piles, a ship's side: any solid at the waterline).
 *
 *  - The waterline (findWaterline): the solid cells at the still level with open sea beside
 *    them (the sea: the empty cells of that layer joined to open sky, so a basement below the
 *    level is not sea and the water under a pier is), found once per place and cached until the
 *    voxels change. Grouped into segments ~1.5 m wide, each with its face's outward normal, its
 *    slope (how far the face stands back 1.5 m up), the depth at its toe and its freeboard (how
 *    high it stands over the still level). Faces gentler than ~27° are beaches: their swash is
 *    the ocean's surf (render/ocean.js), not spray.
 *  - The incoming wave (waveField): the same Gerstner components the ocean draws and the boats
 *    ride (sim/buoyancy.js waveSpectrum: their phases in the drawn waves' clock, w.waveTime),
 *    lower where it is shallow (shoaling, as the ocean's), and their kinematics in the water's
 *    depth h there: ω² = g·k·tanh(k·h), the phase speed c = √(g/k · tanh(k·h)), the orbital
 *    velocity at the surface u = a·ω / tanh(k·h) (it grows in the shallows).
 *  - The impact (waveImpact), when a crest reaches the face (η at a local maximum): the water
 *    runs into it at u_in = its orbital velocity into the face, plus, for a wave that breaks
 *    (H/h past ~0.5–0.78 at the toe, or H/L past ~0.08–0.14), the crest's own speed c. The
 *    momentum flux on the face ρ·u_in²·A (A = the segment's width × H; ×(1 + 2β) for a
 *    breaker's slam). The run-up: Hunt's on a slope, R = H·min(ξ, 2.2), ξ = tan α / √(H/L₀) the
 *    Iribarren number; and on a steep face the water deflected up it as a jet, (κ·u_in)²/2g with
 *    κ ~1.5–3 (flip-through), so a breaker on a vertical wall throws water several wave heights
 *    up while a slope lets it run up and back. The sheet goes up at √(2 g R) at the waterline;
 *    past ~3.5 m/s (a Weber number in the thousands) it tears into spray. Run-up over the face's
 *    top overtops: green water and a surge across what is behind (a causeway, a quay).
 *  - The spray (SprayCloud): parcels of drops, each of one radius, thrown from the face with the
 *    sheet's velocity (up, and out along the face's normal), the radii from ~3 mm drops down to
 *    ~10 µm mist. Gravity and drag (Schiller–Naumann C_d by the Reynolds number, integrated
 *    exactly over a step: the mist's response time is milliseconds), the wind (the air
 *    simulation's where there is one, else the weather's over the sea, by height), turbulence
 *    (curl noise: divergence-free eddies the mist follows and the big drops do not), and
 *    evaporation (d(r²)/dt = −2 D Δρ_v / ρ_w, ventilated by its speed, down to the salt left
 *    in it). Big drops fall back in a second or two and splash on the sea (rings, foam); mist
 *    drifts downwind, spreads (turbulent diffusion) and lingers, thinning into haze.
 *  - Over low ground behind a face (surgeAt): the overtopping water runs as a sheet, its depth
 *    and speed decaying inland: a man on the causeway in it feels it as a current
 *    (sim/wading.js wadeForces: knocked down past his footing's hold); not through a wall or a rise
 *    between him and the face (a house inland keeps its people dry).
 *
 * Drawn by render/waveSpray.js; heard by audio/physics.js waveImpactSound.
 */
export const SPRAY = {
  minJet: 3.5, // m/s: the run-up sheet's speed past which it breaks up into spray
  segment: 1.5, // m: the width of a waterline segment
  minTan: 0.5, // a face gentler than this (~27°) is a beach
  rebuild: 4, // s: at most this often the waterline is found again (when the voxels changed)
  keep: 3, // s: how long an impact stays listed (render, sound)
  far: 900, // m: impacts farther than this from the eye are not worked out
};
const RHO_W = 1000;
const MU_AIR = 1.8e-5;
const D_VAP = 2.5e-5; // m²/s: water vapour in air
const SALT = 0.25; // a sea drop dries to a quarter of its radius (35 ‰ salt)
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ the waves */

/** Linear dispersion in water h deep: { omega, c (phase speed), k }. */
export function dispersion(k, h = Infinity) {
  const th = Number.isFinite(h) ? Math.tanh(k * Math.max(0.05, h)) : 1;
  const omega = Math.sqrt(G * k * th);
  return { omega, c: omega / k, k, th };
}

/** How much of the waves is left in water `depth` deep (the ocean's shoaling: render/ocean.js oDamp). */
export function shoal(depth, Hs, Tp = null, slope = 0.03) {
  // (with the sea's period: shoaling and breaking by the depth, sim/seaState.js; without it the old rule)
  if (Tp > 0) return shoalFactor(depth, Hs, Tp, slope);
  return Math.min(1, Math.max(0.12, depth / Math.max(0.6, 1.3 * Hs)));
}

/**
 * The sea at (x, z) at time t, in water `depth` deep: { eta (m over the still level), deta (dη/dt),
 * u [ux, uz] (the surface's orbital velocity), k, L, T, c (the dominant wave's), dir [dx, dz] (the
 * way it runs), amp }. Into `out` if given.
 */
export function waveField(spec, x, z, t, depth = 30, out = {}) {
  const sh = shoal(depth, spec.Hs, spec.Tp);
  let eta = 0, de = 0, ux = 0, uz = 0, wk = 0, wkk = 0, wdx = 0, wdz = 0, wom = 0;
  for (const wv of spec.waves) {
    const a = wv.amp * sh;
    const th = wv.k * (wv.dx * x + wv.dz * z) - wv.omega * t + wv.phase;
    const s = Math.sin(th), c = Math.cos(th);
    eta += a * s;
    de -= a * wv.omega * c;
    const D = dispersion(wv.k, depth);
    // (the surface's horizontal orbital velocity: a·ω·cosh(kh)/sinh(kh), in phase with η)
    const uo = (a * D.omega * s) / D.th;
    ux += uo * wv.dx;
    uz += uo * wv.dz;
    const e = a * a;
    wk += e;
    wkk += e * wv.k;
    wdx += e * wv.dx;
    wdz += e * wv.dz;
    wom += e * D.omega;
  }
  const k = wk > 0 ? wkk / wk : 1;
  const om = wk > 0 ? wom / wk : 1;
  // (linear theory over-reaches in the shallows: the water moves no faster than the crest, √(g h) there)
  const um = Math.hypot(ux, uz), cmax = Math.sqrt(G * Math.max(0.05, depth));
  if (um > cmax) {
    ux *= cmax / um;
    uz *= cmax / um;
  }
  const dl = Math.hypot(wdx, wdz) || 1;
  out.eta = eta;
  out.deta = de;
  out.u = [ux, uz];
  out.k = k;
  out.L = (2 * Math.PI) / k;
  out.T = (2 * Math.PI) / om;
  out.c = om / k;
  out.dir = [wdx / dl, wdz / dl];
  out.amp = Math.sqrt(wk);
  return out;
}

/** The weather's waves (sim/buoyancy.js waveSpectrum), worked out again only when the wind or the chop changes. */
export function seaWaves(w, weather = {}) {
  // (w.seaOrigin: the place's origin in the world of places, [x, z]: one sea across the places)
  const o = w.seaOrigin ?? null;
  const key = `${weather.windSpeed ?? 0}|${weather.windDir ?? 0}|${weather.waterTurbulence ?? 0}|${weather.fetch ?? ''}|${o ? o[0] + ',' + o[1] : ''}`;
  if (w.waveSpec?.key !== key) w.waveSpec = { ...waveSpectrum(weather, o), key };
  return w.waveSpec;
}

/* ------------------------------------------------------------------ the impact */

/**
 * A crest of height H (m), wavelength L, period T, at a face in water h deep at its toe, the face's
 * slope tan α, the wave coming in at `incidence` (cos of its angle to the face's normal; 0: along it),
 * its orbital velocity into the face u (m/s), over `width` m of face standing `free` m over the
 * still level, `whitecap` the share of crests a gale breaks anyway (0..1): { c, steep, breaking (0..1), uIn, pressure (Pa), force (N), runup (m), vUp (m/s),
 * spray (kg), energy (J), overtop (m of run-up over the top), xi }.
 */
export function waveImpact({ H, L, T, h = 30, tan = 10, incidence = 1, u = 0, width = 1, free = Infinity, whitecap = 0 }) {
  const k = (2 * Math.PI) / Math.max(0.5, L);
  const { c } = dispersion(k, h);
  const steep = H / Math.max(0.5, L);
  // does it break here: depth-limited (H ~0.78 h), or too steep (Miche: H/L ~0.142·tanh kh)
  // (or a gale's crests breaking anyway: whitecaps, their share growing with the wind, ~U^3.4)
  const breaking = Math.max(smooth(0.45, 0.78, H / Math.max(0.1, h)), smooth(0.07, 0.13, steep), Math.max(0, Math.min(1, whitecap)));
  const inc = Math.max(0, Math.min(1, incidence));
  // (round the back of a pillar the waves still wrap round it: diffraction, a little of them)
  const reach = 0.15 + 0.85 * inc;
  const uIn = reach * (Math.max(0, u) + breaking * 0.7 * c * Math.max(inc, 0.2));
  const pressure = RHO_SEA * uIn * uIn * (1 + 2 * breaking);
  const force = pressure * width * H;
  const L0 = (G * T * T) / (2 * Math.PI);
  const xi = tan / Math.sqrt(Math.max(1e-4, H / Math.max(0.5, L0)));
  const wall = smooth(0.8, 3, tan);
  const kappa = 1.5 + 1.2 * breaking;
  // (the jet: up to ~3 H over the run-up, as the highest green water seen on lighthouses and breakwaters)
  const runup = H * Math.min(xi, 2.2) * reach + wall * Math.min(3 * H, (kappa * uIn) ** 2 / (2 * G));
  const vUp = Math.sqrt(2 * G * runup);
  // the share of the sheet torn into spray: a breaker on a steep face throws the most
  const tear = smooth(SPRAY.minJet, SPRAY.minJet * 2.2, vUp) * (0.04 + 0.16 * breaking) * (0.3 + 0.7 * wall);
  const spray = RHO_SEA * width * H * Math.min(runup, 3 * H) * 0.5 * tear;
  const energy = 0.5 * RHO_SEA * width * H * H * 0.5 * uIn * uIn + (RHO_SEA * G * H * H * width) / 16;
  return { c, steep, breaking, uIn, pressure, force, runup, vUp, spray, energy, overtop: Math.max(0, runup - free), xi };
}

/* ------------------------------------------------------------------ the waterline */

/**
 * The waterline of the world's solids against the sea (cached in w.waterline until the voxels
 * change; at most every SPRAY.rebuild s): { n, x, y, z, nx, nz, tan, depth, free, width } (typed
 * arrays per segment) or null without a sea.
 */
export function findWaterline(w, force = false) {
  if (!w.sea || w.vacuum) return null;
  const C = w.waterline;
  const now = w.time ?? 0;
  // (again when the tide has moved the level half a voxel: sim/seaState.js)
  if (C && !force && (C.version === w.geomVersion || now - C.at < SPRAY.rebuild) && !(Math.abs((C.level ?? w.sea.level) - w.sea.level) > w.h * 0.5 && now - C.at >= SPRAY.rebuild)) return C;
  const { nx, ny, nz, h, mat } = w;
  const level = w.sea.level;
  const yL = Math.floor((level - 1e-3) / h);
  if (yL < 0 || yL >= ny) return (w.waterline = { n: 0, version: w.geomVersion, at: now });
  const [bx0, bz0, bx1, bz1] = w.sea.box ?? [0, 0, 0, 0];
  const hull = bx1 - bx0 > 0.01 && bz1 - bz0 > 0.01;
  const L = nx * nz;
  const at = (x, y, z) => x + nx * (y + ny * z);
  // (what floats is not a face: a boat's voxels go where it goes, its waves are sim/hullSpray.js's)
  const fl = [];
  for (const f of w.floats ?? []) if (f.mb?.cells?.size) fl.push(f.mb.cells);
  const filled = fl.length ? (i) => mat[i] !== 0 && !fl.some((s) => s.has(i)) : (i) => mat[i] !== 0;
  // the sea in the layer at the still level: empty cells joined to one open to the sky (or the edge)
  const sea = new Uint8Array(L);
  const stack = [];
  const colTop = w.colTop;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const c = x + nx * z;
      if (filled(at(x, yL, z))) continue;
      if (hull && (x + 0.5) * h > bx0 && (x + 0.5) * h < bx1 && (z + 0.5) * h > bz0 && (z + 0.5) * h < bz1) continue;
      let open = x === 0 || z === 0 || x === nx - 1 || z === nz - 1;
      if (!open) {
        if (colTop) open = colTop[c] < yL;
        else {
          open = true;
          for (let y = yL + 1; y < ny; y++) if (mat[at(x, y, z)]) {
            open = false;
            break;
          }
        }
      }
      if (open) {
        sea[c] = 1;
        stack.push(c);
      }
    }
  while (stack.length) {
    const c = stack.pop();
    const x = c % nx, z = (c / nx) | 0;
    const nb = [x > 0 ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, z > 0 ? c - nx : -1, z < nz - 1 ? c + nx : -1];
    for (const d of nb) {
      if (d < 0 || sea[d]) continue;
      const dx = d % nx, dz = (d / nx) | 0;
      if (filled(at(dx, yL, dz))) continue;
      if (hull && (dx + 0.5) * h > bx0 && (dx + 0.5) * h < bx1 && (dz + 0.5) * h > bz0 && (dz + 0.5) * h < bz1) continue;
      sea[d] = 1;
      stack.push(d);
    }
  }
  const solid = (x, y, z) => x >= 0 && z >= 0 && x < nx && z < nz && y >= 0 && y < ny && filled(at(x, y, z));
  // the segments: cells binned by ~1.5 m and by the way their face looks (two sides of a thin wall apart)
  const B = Math.max(SPRAY.segment, 2 * h);
  const bins = new Map();
  const up = Math.max(1, Math.round(1.5 / h));
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      if (!filled(at(x, yL, z))) continue;
      let sx = 0, sz = 0;
      if (x > 0 && sea[x - 1 + nx * z]) sx -= 1;
      if (x < nx - 1 && sea[x + 1 + nx * z]) sx += 1;
      if (z > 0 && sea[x + nx * (z - 1)]) sz -= 1;
      if (z < nz - 1 && sea[x + nx * (z + 1)]) sz += 1;
      if (!sx && !sz) continue;
      const l = Math.hypot(sx, sz);
      const ux = sx / l, uz = sz / l;
      // its freeboard: solid up the column from the waterline
      let yT = yL;
      while (yT + 1 < ny && mat[at(x, yT + 1, z)]) yT++;
      const free = (yT + 1) * h - level;
      // its slope: going in from the face (half a cell at a time, up to ~6 m), how far until the
      // solid stands 1.5 m over the level (or as high as it gets there: a low causeway's side);
      // a ledge awash (nothing over the level within reach) is not a face
      let best = 0, dBest = 0;
      for (let s = 0; s < 24; s++) {
        const px = Math.floor(x + 0.5 + ux * 0.5 - ux * s * 0.5);
        const pz = Math.floor(z + 0.5 + uz * 0.5 - uz * s * 0.5);
        let top = yL - 1;
        while (top + 1 <= yL + up && solid(px, top + 1, pz)) top++;
        if (top - yL > best) {
          best = top - yL;
          dBest = Math.max(0.1, (s - 1) * 0.5 * h);
          if (best >= up) break;
        }
      }
      if (best <= 0) continue;
      const tan = Math.min(20, (best * h) / dBest);
      if (tan < SPRAY.minTan) continue;
      // the water's depth at its toe (down the sea column beside it)
      const sxC = Math.max(0, Math.min(nx - 1, x + Math.round(ux)));
      const szC = Math.max(0, Math.min(nz - 1, z + Math.round(uz)));
      let yb = yL;
      while (yb >= 0 && !mat[at(sxC, yb, szC)]) yb--;
      const depth = Math.min(40, level - (yb + 1) * h);
      const oct = (Math.round((Math.atan2(uz, ux) / Math.PI) * 4) + 8) % 8;
      const key = `${Math.floor((x * h) / B)},${Math.floor((z * h) / B)},${oct}`;
      let b = bins.get(key);
      if (!b) bins.set(key, (b = { n: 0, x: 0, z: 0, nx: 0, nz: 0, tan: 0, depth: 0, free: 0 }));
      b.n++;
      b.x += (x + 0.5) * h + ux * 0.5 * h;
      b.z += (z + 0.5) * h + uz * 0.5 * h;
      b.nx += ux;
      b.nz += uz;
      b.tan += tan;
      b.depth += depth;
      b.free += free;
    }
  const n = bins.size;
  const out = { n, version: w.geomVersion, at: now, level, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), tan: new Float32Array(n), depth: new Float32Array(n), free: new Float32Array(n), width: new Float32Array(n), prev: new Float32Array(n), last: new Float32Array(n).fill(-1e9) };
  let i = 0;
  for (const b of bins.values()) {
    const l = Math.hypot(b.nx, b.nz) || 1;
    out.x[i] = b.x / b.n;
    out.z[i] = b.z / b.n;
    out.y[i] = level;
    out.nx[i] = b.nx / l;
    out.nz[i] = b.nz / l;
    out.tan[i] = b.tan / b.n;
    out.depth[i] = Math.max(0.2, b.depth / b.n);
    out.free[i] = b.free / b.n;
    out.width[i] = Math.min(B * 1.5, b.n * h);
    i++;
  }
  // (the face's freeboard for what is behind it: kept so an overtopping surge knows its crest)
  w.waterline = out;
  return out;
}

/* ------------------------------------------------------------------ the step */

const FIELD = {};
/**
 * The waves on the world's waterline this step (sim/simulation.js motionStep): each crest that
 * reaches a face is an impact (w.waveImpacts: { id, t, p [x, y, z], n [nx, nz], H, ...waveImpact }),
 * a surge where it overtops (w.waveSurges), a sound (w.waveEvents: merged within ~10 m).
 */
export function stepWaveSpray(sim, dt) {
  const w = sim.world;
  if (!w.sea || w.vacuum || dt <= 0) return;
  const now = w.time ?? 0;
  if (w.waveImpacts?.length && now - w.waveImpacts[0].time > SPRAY.keep) w.waveImpacts = w.waveImpacts.filter((e) => now - e.time <= SPRAY.keep);
  if (w.waveSurges?.length) w.waveSurges = w.waveSurges.filter((s) => now - s.time < s.dur);
  if (w.waveEvents?.length && now - w.waveEvents[0].time > 2) w.waveEvents = w.waveEvents.filter((e) => now - e.time <= 2);
  const spec = seaWaves(w, sim.weather ?? {});
  if (!(spec.Hs > 0)) return;
  const WL = findWaterline(w);
  if (!WL?.n) return;
  const t = w.waveTime ? w.waveTime() : now;
  const whitecap = 0.7 * smooth(9, 22, spec.U ?? 0);
  if (WL.t === t) return; // (the drawn waves have not moved on: several steps in one frame)
  const first = WL.t == null;
  WL.t = t;
  const eye = w.eye;
  const F = FIELD;
  const merged = [];
  let cost = 0;
  for (let i = 0; i < WL.n; i++) {
    const x = WL.x[i], z = WL.z[i];
    if (eye && Math.hypot(x - eye[0], z - eye[2]) > SPRAY.far) continue;
    cost++;
    waveField(spec, x, z, t, WL.depth[i], F);
    const was = WL.prev[i];
    WL.prev[i] = F.deta;
    if (first || !(was > 0 && F.deta <= 0)) continue; // (a crest: η at its top now)
    const Hs = spec.Hs * shoal(WL.depth[i], spec.Hs, spec.Tp);
    if (F.eta < Math.max(0.04, 0.2 * Hs)) continue;
    if (t - WL.last[i] < 0.4 * F.T) continue;
    WL.last[i] = t;
    const nx = WL.nx[i], nz = WL.nz[i];
    const incidence = -(F.dir[0] * nx + F.dir[1] * nz);
    const H = Math.min(2 * F.eta, 0.78 * WL.depth[i] + F.eta * 0.4);
    const un = -(F.u[0] * nx + F.u[1] * nz);
    const I = waveImpact({ H, L: F.L, T: F.T, h: WL.depth[i], tan: WL.tan[i], incidence, u: un, width: WL.width[i], free: WL.free[i], whitecap });
    if (I.vUp < 1) continue;
    const id = (w.waveImpactId = (w.waveImpactId ?? 0) + 1);
    const e = { id, time: now, t, p: [x, WL.y[i] + Math.max(0, F.eta * 0.5), z], n: [nx, nz], H, L: F.L, T: F.T, width: WL.width[i], free: WL.free[i], tan: WL.tan[i], ...I };
    (w.waveImpacts ??= []).push(e);
    if (I.overtop > 0.05) {
      // green water over the top: a sheet across what is behind (Schüttrumpf: its depth ~0.3·(R−Rc),
      // its speed ~√(g·(R−Rc)) at the crest), for a quarter of the wave's period or so
      const o = I.overtop;
      (w.waveSurges ??= []).push({ time: now, x, z, y: WL.y[i] + WL.free[i], dx: -nx, dz: -nz, d0: Math.min(1.5, 0.3 * o + 0.05), v0: Math.min(12, Math.sqrt(G * o) * 1.2), width: WL.width[i] + 1, dur: Math.max(1.5, 0.35 * F.T), reach: 4 + 3 * o });
    }
    let m = null;
    for (const g of merged) if (Math.hypot(g.pos[0] - x, g.pos[2] - z) < 10) m = g;
    if (m) {
      m.energy += I.energy;
      m.spray += I.spray;
      m.runup = Math.max(m.runup, I.runup);
    } else merged.push({ kind: 'wave', time: now, pos: [x, WL.y[i], z], energy: I.energy, spray: I.spray, runup: I.runup, H, breaking: I.breaking, T: F.T });
  }
  if (merged.length) (w.waveEvents ??= []).push(...merged.filter((g) => g.energy > 200));
  w.waveStats = { segments: WL.n, worked: cost };
}

/* ------------------------------------------------------------------ the surge over low ground */

/**
 * The overtopping water at (x, z) over a floor at y (m): { depth, current [vx, vz], speed } or null.
 * Its depth and speed fall off inland (e-folding over the surge's reach) and over its time.
 */
export function surgeAt(w, x, z, y) {
  const S = w.waveSurges;
  if (!S?.length) return null;
  const now = w.time ?? 0;
  let best = null;
  for (const s of S) {
    const along = (x - s.x) * s.dx + (z - s.z) * s.dz;
    if (along < -0.8 || along > s.reach * 3) continue;
    const across = Math.abs((x - s.x) * -s.dz + (z - s.z) * s.dx);
    if (across > s.width * 0.5 + 0.2 * along + 0.5) continue;
    if (Math.abs(y - s.y) > 1.2) continue; // (on the crest's level: the causeway's top, the quay)
    const age = (now - s.time) / s.dur;
    if (age < 0 || age > 1) continue;
    const env = Math.sin(Math.PI * Math.min(1, age * 1.3)) ** 0.7; // (it comes over, runs, drains)
    const f = Math.exp(-Math.max(0, along) / s.reach);
    const depth = s.d0 * f * env;
    const v = s.v0 * Math.sqrt(f) * env;
    if (depth < 0.02) continue;
    if (best && depth * v * v <= best.depth * best.speed * best.speed) continue;
    if (surgeWalled(w, s, x, z, y, along)) continue;
    best = { depth, current: [s.dx * v, s.dz * v], speed: v };
  }
  return best;
}

/**
 * A wall or a rise in the ground between the face a surge came over and (x, z) at a floor y: the
 * sheet does not run through it (a house's walls a few dozen metres inland kept its people dry
 * while the water ran 30 m and more over the open beach round it). Looked for just over the floor,
 * back along the surge's way to the face (leaves, grass and water are no wall).
 */
function surgeWalled(w, s, x, z, y, along) {
  if (!w.mat || !w.nx || !(along > 0.6)) return false;
  const h = w.h, nx = w.nx, ny = w.ny, nz = w.nz;
  // (a voxel over his floor: knee height, or the next one up where the voxels are coarse)
  const iy = Math.floor((y + Math.max(0.35, h * 1.1)) / h);
  if (iy < 0 || iy >= ny) return false;
  const n = Math.ceil((along - 0.6) / h);
  for (let k = 0; k <= n; k++) {
    const t = Math.min(along - 0.6, k * h);
    const ix = Math.floor((x - s.dx * t) / h), iz = Math.floor((z - s.dz * t) / h);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
    const i = ix + nx * (iy + ny * iz);
    const m = w.mat[i];
    if (!m || (w.flags && w.flags[i] & F_LIQUID) || NOT_WALLS.has(m)) continue;
    return true;
  }
  return false;
}
const NOT_WALLS = new Set([MAT.water, MAT.leaves, MAT.needles, MAT.grass].filter((m) => m != null));

/**
 * The waves on a man standing `depth` m deep in the sea (the orbital velocity half-way down, its
 * peak: π H / T · cosh(k(h − d/2)) / sinh(kh)): the current to give sim/wading.js wadeForces.
 */
export function waveCurrent(H, T, h, depth = h) {
  const om = (2 * Math.PI) / T;
  // (k from ω² = g k tanh kh, a few Newton steps)
  let k = (om * om) / G;
  for (let i = 0; i < 20; i++) {
    const th = Math.tanh(k * h);
    const f = G * k * th - om * om;
    const df = G * th + G * k * h * (1 - th * th);
    k = Math.max(1e-4, k - f / df);
  }
  const zb = Math.max(0, h - depth / 2);
  return ((Math.PI * H) / T) * (Math.cosh(k * zb) / Math.sinh(k * h));
}

/* ------------------------------------------------------------------ the spray */

export const KIND = { DROP: 0, MIST: 1, SHEET: 2, FAR: 3, JET: 4 };

/** The drag coefficient of a sphere at Reynolds number Re (Schiller–Naumann; Newton's 0.44 past 1000). */
export function dragCd(Re) {
  if (Re < 1e-6) return 24e6;
  return Re < 1000 ? (24 / Re) * (1 + 0.15 * Re ** 0.687) : 0.44;
}

/** A drop's settling speed in still air (m/s), radius r (m): iterated on its own drag. */
export function terminalSpeed(r) {
  let v = 1;
  for (let i = 0; i < 40; i++) {
    const Re = (2 * r * v * RHO_AIR) / MU_AIR;
    const Cd = dragCd(Re);
    v = 0.5 * v + 0.5 * Math.sqrt((8 * RHO_W * G * r) / (3 * RHO_AIR * Cd));
  }
  return v;
}

/** The evaporation rate λ of a drop: d(r²)/dt = −λ (m²/s), at T °C and relative humidity rh, in still air. */
export function evaporation(T = 15, rh = 0.8) {
  const es = 611 * Math.exp((17.27 * T) / (T + 237.3)); // Pa (Tetens)
  const rhoV = es / (461.5 * (T + 273.15)); // kg/m³ saturated
  return (2 * D_VAP * rhoV * Math.max(0, 1 - rh)) / RHO_W;
}

let seedState = 1;
const rnd = () => {
  seedState = (seedState * 16807) % 2147483647;
  return (seedState - 1) / 2147483646;
};
/** A radius (m) out of a log-normal spread round `median`, between lo and hi. */
const lognormal = (median, sigma, lo, hi) => {
  const g = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  return Math.min(hi, Math.max(lo, median * Math.exp(sigma * g)));
};

/**
 * Curl noise: a divergence-free velocity (m/s per unit strength) at (x, y, z) at time t, eddies
 * ~4–9 m across, drifting with `drift` [x, z] (the wind's frame). Into out [3].
 */
export function curl(x, y, z, t, drift, out) {
  const X = x - drift[0] * t, Z = z - drift[1] * t;
  const a = 0.7, b = 1.13;
  // ψ = (sin(a y + t) cos(b Z), sin(a Z + 1.3 t) cos(b X), sin(a X + 0.7 t) cos(b y))
  const s1 = Math.sin(a * y + t), c1 = Math.cos(a * y + t), cb1 = Math.cos(b * Z), sb1 = Math.sin(b * Z);
  const s2 = Math.sin(a * Z + 1.3 * t), c2 = Math.cos(a * Z + 1.3 * t), cb2 = Math.cos(b * X), sb2 = Math.sin(b * X);
  const s3 = Math.sin(a * X + 0.7 * t), c3 = Math.cos(a * X + 0.7 * t), cb3 = Math.cos(b * y), sb3 = Math.sin(b * y);
  // curl ψ = (∂ψz/∂y − ∂ψy/∂z, ∂ψx/∂z − ∂ψz/∂x, ∂ψy/∂x − ∂ψx/∂y)
  out[0] = -b * s3 * sb3 - a * c2 * cb2;
  out[1] = -b * s1 * sb1 - a * c3 * cb3;
  out[2] = -b * s2 * sb2 - a * c1 * cb1;
  return out;
}

/**
 * The spray in the air: a capped pool of parcels (each: drops of one radius, a mass of water, a
 * spread). emit() throws them off an impact; step() moves them (drag, gravity, wind, eddies,
 * evaporation), turns drops that hit a face into a sheet washing down it, and lists where drops fell
 * back on the sea (this.splashes: [x, z, kg, ...]).
 */
export class SprayCloud {
  constructor(max = 6000) {
    this.max = max;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.px = f();
    this.py = f();
    this.pz = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.r = f(); // m: the drops' radius now
    this.r0 = f();
    this.m = f(); // kg of water in it
    this.age = f();
    this.life = f();
    this.sig = f(); // m: how far it has spread (its drawn size)
    this.seed = f();
    this.kind = new Uint8Array(max);
    this.splashes = [];
    this.tmp = [0, 0, 0];
    this.wind = [0, 0, 0];
  }

  clear() {
    this.n = 0;
  }

  add(kind, x, y, z, vx, vy, vz, r, m, sig, life) {
    if (this.n >= this.max) return -1;
    const k = this.n++;
    this.px[k] = x;
    this.py[k] = y;
    this.pz[k] = z;
    this.vx[k] = vx;
    this.vy[k] = vy;
    this.vz[k] = vz;
    this.r[k] = this.r0[k] = r;
    this.m[k] = m;
    this.age[k] = 0;
    this.life[k] = life;
    this.sig[k] = sig;
    this.seed[k] = rnd();
    this.kind[k] = kind;
    return k;
  }

  remove(k) {
    const j = --this.n;
    if (k === j) return;
    for (const a of [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.r, this.r0, this.m, this.age, this.life, this.sig, this.seed, this.kind]) a[k] = a[j];
  }

  /**
   * Throw an impact's spray (an entry of w.waveImpacts). lod: 1 near (all its parcels), less
   * further off; far: a few big billows only. Returns how many were added.
   */
  emit(I, { lod = 1, far = false, wind = [0, 0], budget = this.max } = {}) {
    if (!(I.spray > 0) || !(I.vUp > SPRAY.minJet)) return 0;
    const free = Math.min(this.max, budget) - this.n;
    if (free <= 0) return 0;
    const [nx, nz] = I.n;
    const tx = -nz, tz = nx;
    const R = I.runup;
    const [x0, y0, z0] = I.p;
    let added = 0;
    if (far) {
      const n = Math.min(free, 1 + Math.round(Math.min(3, I.spray / 300)));
      for (let i = 0; i < n; i++) {
        const y = y0 + R * (0.4 + 0.5 * rnd());
        if (this.add(KIND.FAR, x0 + tx * (rnd() - 0.5) * I.width + nx * 0.8, y, z0 + tz * (rnd() - 0.5) * I.width + nz * 0.8, nx * 0.15 * I.vUp + wind[0] * 0.3, 0.25 * I.vUp, nz * 0.15 * I.vUp + wind[1] * 0.3, 40e-6, I.spray / n, 1.2 + 0.25 * R, 5 + 3 * rnd()) >= 0) added++;
      }
      return added;
    }
    // the parcels: ~one per 4 kg of spray, the budget's share when it is filling up
    const want = Math.max(3, Math.min(70, Math.round(I.spray / 4))) * lod;
    const n = Math.max(1, Math.min(free, Math.round(want * Math.min(1, (free / this.max) * 2.5))));
    const m = I.spray / n;
    const wall = smooth(0.8, 3, I.tan ?? 10);
    const over = I.overtop > 0;
    const n0 = this.n;
    for (let i = 0; i < n; i++) {
      const u = rnd();
      const off = (rnd() - 0.5) * I.width;
      const bx = x0 + tx * off, bz = z0 + tz * off;
      if (u < 0.18) {
        // the jet: the sheet going up the face at its full speed, bursting at its top
        const v = I.vUp * (0.85 + 0.15 * rnd());
        this.add(KIND.JET, bx + nx * 0.25, y0, bz + nz * 0.25, nx * v * (0.05 + 0.25 * (1 - wall)), v, nz * v * (0.05 + 0.25 * (1 - wall)), lognormal(1.5e-3, 0.4, 5e-4, 4e-3), m, 0.35 + 0.1 * I.width, 6);
      } else if (u < 0.62) {
        // drops torn off along the sheet's height: up (what is left of its speed there), out from the face
        const hy = R * rnd() * 0.85;
        const v = Math.sqrt(Math.max(0, 2 * G * (R - hy))) * (0.6 + 0.4 * rnd());
        const out = v * (0.12 + 0.3 * rnd());
        const back = over && hy > I.free ? -out * 1.5 : out;
        this.add(KIND.DROP, bx + nx * 0.3, y0 + hy, bz + nz * 0.3, nx * back + tx * (rnd() - 0.5) * 0.3 * v, v, nz * back + tz * (rnd() - 0.5) * 0.3 * v, lognormal(9e-4, 0.6, 2e-4, 3e-3), m, 0.18 + 0.15 * rnd(), 8);
      } else {
        // mist: the finest, thrown with the shear and carried off by the air
        const hy = R * (0.2 + 0.7 * rnd());
        const v = Math.sqrt(Math.max(0, 2 * G * (R - hy))) * (0.3 + 0.4 * rnd());
        this.add(KIND.MIST, bx + nx * 0.5, y0 + hy, bz + nz * 0.5, nx * v * 0.4 + tx * (rnd() - 0.5) * v * 0.5, v, nz * v * 0.4 + tz * (rnd() - 0.5) * v * 0.5, lognormal(40e-6, 0.5, 10e-6, 150e-6), m * 0.3, 0.5 + 0.4 * rnd() + 0.05 * R, 8 + 6 * rnd());
      }
      added++;
    }
    // (off a moving hull, sim/hullSpray.js: they leave with most of its velocity, the water was going its way)
    if (I.v) for (let k = n0; k < this.n; k++) {
      this.vx[k] += I.v[0] * 0.8;
      this.vz[k] += I.v[2] * 0.8;
    }
    return added;
  }

  /**
   * A moving bow's sheet (sim/hullSpray.js 'bow'): drops and mist thrown out from the side at ~vS,
   * `elev` up, swept a little aft, on top of the hull's velocity. Returns how many.
   */
  emitFan(E, { lod = 1, budget = this.max } = {}) {
    const free = Math.min(this.max, budget) - this.n;
    if (free <= 0 || !(E.spray > 0)) return 0;
    const n = Math.max(1, Math.min(free, Math.round(Math.min(24, 3 + E.spray / 0.15) * lod)));
    const m = E.spray / n;
    const [nx, nz] = E.n, [fx, fz] = E.f;
    const [x0, y0, z0] = E.p;
    const v0 = E.v ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const vS = E.vS * (0.6 + 0.5 * rnd());
      const el = E.elev * (0.6 + 0.8 * rnd());
      const out = vS * Math.cos(el), up = vS * Math.sin(el);
      // (the sheet leaves the hull going aft in its frame: nearly still along it in the world)
      const along = -0.25 * vS * rnd();
      const vx = v0[0] * 0.9 + nx * out + fx * along, vz = v0[2] * 0.9 + nz * out + fz * along;
      const at = (rnd() - 0.3) * E.width;
      if (rnd() < 0.3) this.add(KIND.MIST, x0 - fx * at, y0 + 0.05, z0 - fz * at, vx, up * 0.6, vz, lognormal(50e-6, 0.5, 15e-6, 150e-6), m * 0.3, 0.25 + 0.2 * rnd(), 5 + 4 * rnd());
      else this.add(KIND.DROP, x0 - fx * at, y0 + 0.05, z0 - fz * at, vx, up, vz, lognormal(7e-4, 0.6, 2e-4, 2.5e-3), m, 0.12 + 0.12 * rnd(), 4);
    }
    return n;
  }

  /**
   * A splash (an oar's blade, a paddle, a man in the surf; 'slam': the forefoot coming down,
   * sim/hullSpray.js): a crown of drops round p, up at ~vUp, out, a little mist. Returns how many.
   */
  emitSplash(E, { lod = 1, budget = this.max } = {}) {
    const free = Math.min(this.max, budget) - this.n;
    if (free <= 0 || !(E.spray > 0)) return 0;
    const slam = E.kind === 'slam';
    const vUp = slam ? 1.2 * E.vc + 1 : E.vUp;
    const n = Math.max(1, Math.min(free, Math.round(Math.min(slam ? 40 : 10, 2 + E.spray / (slam ? 2.5 : 0.25)) * lod)));
    const m = E.spray / n;
    const [x0, y0, z0] = E.p;
    const v0 = E.v ?? [0, 0, 0];
    const r = slam ? E.width * 0.5 : E.r ?? 0.3;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const vo = (slam ? 0.8 * E.vc + 1 : 0.6 + vUp * 0.35) * (0.5 + 0.7 * rnd());
      const x = x0 + ca * r * rnd(), z = z0 + sa * r * rnd();
      if (rnd() < (slam ? 0.3 : 0.15)) this.add(KIND.MIST, x, y0 + 0.05, z, v0[0] * 0.8 + ca * vo, vUp * 0.5 * rnd(), v0[2] * 0.8 + sa * vo, lognormal(50e-6, 0.5, 15e-6, 150e-6), m * 0.3, 0.2 + 0.25 * rnd() + 0.1 * r, 4 + 3 * rnd());
      else this.add(KIND.DROP, x, y0 + 0.05, z, v0[0] * 0.8 + ca * vo, vUp * (0.5 + 0.6 * rnd()), v0[2] * 0.8 + sa * vo, lognormal(slam ? 9e-4 : 1.2e-3, 0.5, 3e-4, 3e-3), m, (slam ? 0.18 : 0.06) + 0.08 * rnd(), 3);
    }
    return n;
  }

  /**
   * A column of water thrown up where a round shot falls in (or a lower one where it skips): its
   * water in big blobs (the cavity's jet, not drops: they carry up ~vUp²/2g before the air
   * breaks them), bursting at the top into drops and mist, a ring of mist round its foot. Big
   * parcels (σ ~1 m) so it reads from a long way off. far: a few of them only (6 + 3 at the foot);
   * near, up to 20 + 8. Returns how many.
   */
  emitColumn(E, { lod = 1, far = false, budget = this.max } = {}) {
    const free = Math.min(this.max, budget) - this.n;
    if (free <= 0 || !(E.spray > 0)) return 0;
    const vUp = E.vUp ?? 12;
    const nJ = Math.max(2, Math.min(free, Math.round((far ? 6 : 20) * lod)));
    const nM = Math.max(1, Math.min(free - nJ, Math.round((far ? 3 : 8) * lod)));
    const m = E.spray / (nJ + nM * 0.5);
    const [x0, y0, z0] = E.p;
    const r = E.r ?? 0.6;
    let added = 0;
    for (let i = 0; i < nJ; i++) {
      const a = rnd() * Math.PI * 2;
      const o = r * Math.sqrt(rnd());
      const out = 0.06 * vUp * rnd();
      const v = vUp * (0.55 + 0.5 * rnd());
      if (this.add(KIND.JET, x0 + Math.cos(a) * o, y0 + 0.1, z0 + Math.sin(a) * o, Math.cos(a) * out, v, Math.sin(a) * out, lognormal(6e-3, 0.3, 3e-3, 1.2e-2), m, (far ? 0.9 : 0.45) + 0.15 * r + 0.2 * rnd(), 7) >= 0) added++;
    }
    for (let i = 0; i < nM; i++) {
      const a = (i / nM) * Math.PI * 2 + rnd();
      const vo = 1.5 + 0.12 * vUp * rnd();
      if (this.add(far ? KIND.FAR : KIND.MIST, x0 + Math.cos(a) * r, y0 + 0.3, z0 + Math.sin(a) * r, Math.cos(a) * vo, 0.8 + 0.1 * vUp * rnd(), Math.sin(a) * vo, lognormal(50e-6, 0.5, 15e-6, 150e-6), m * 0.5, (far ? 1.4 : 0.6) + 0.3 * r, 5 + 3 * rnd()) >= 0) added++;
    }
    return added;
  }

  /**
   * Move them dt. env: { wind(x, y, z, out[3]) (m/s), seaY(x, z) (the sea's surface), seaTop (its
   * highest: above it seaY is not asked), solid(x, y, z),
   * T, rh, t (s, for the eddies), turb (m/s: the eddies' strength), drift [x, z] (the mean wind) }.
   */
  step(dt, env) {
    if (!(dt > 0)) return;
    const S = this.splashes;
    S.length = 0;
    const lam0 = evaporation(env.T ?? 15, env.rh ?? 0.85);
    const W = this.wind, C = this.tmp;
    const t = env.t ?? 0;
    const drift = env.drift ?? [0, 0];
    const turb = env.turb ?? 0.5;
    for (let k = this.n - 1; k >= 0; k--) {
      this.age[k] += dt;
      const kind = this.kind[k];
      let x = this.px[k], y = this.py[k], z = this.pz[k];
      if (this.age[k] > this.life[k]) {
        this.remove(k);
        continue;
      }
      if (kind === KIND.SHEET) {
        // washing down the face: gravity against the face's friction (a film runs at ~1–3 m/s)
        this.vy[k] = Math.max(-2.5, this.vy[k] - G * 0.4 * dt);
        y += this.vy[k] * dt;
        this.sig[k] += 0.3 * dt;
        this.py[k] = y;
        if (y < env.seaY(x, z)) {
          S.push(x, z, this.m[k]);
          this.remove(k);
        }
        continue;
      }
      env.wind(x, y, z, W);
      // the eddies: the mist follows them, the drops (through the drag's response) hardly
      curl(x, y, z, t * 0.6 + this.seed[k] * 7, drift, C);
      const tb = turb * (1 + 1.5 * Math.exp(-this.age[k] / 1.2));
      W[0] += C[0] * tb;
      W[1] += C[1] * tb * 0.6;
      W[2] += C[2] * tb;
      const r = this.r[k];
      const rx = this.vx[k] - W[0], ry = this.vy[k] - W[1], rz = this.vz[k] - W[2];
      const vr = Math.hypot(rx, ry, rz);
      const Re = (2 * r * vr * RHO_AIR) / MU_AIR;
      // (the drag's rate k (1/s): a = −k (v − wind); integrated exactly over dt with gravity)
      const kk = Math.max(1e-3, Re < 1e-6 ? (9 * MU_AIR) / (2 * RHO_W * r * r) : (3 * RHO_AIR * dragCd(Re) * vr) / (8 * RHO_W * r));
      const e = Math.exp(-kk * dt);
      const gk = -G / kk;
      // v(t) = wind + g/k + (v0 − wind − g/k)·e^(−k t)
      const ax = rx, ay = ry - gk, az = rz;
      const f = (1 - e) / kk;
      x += W[0] * dt + ax * f;
      y += (W[1] + gk) * dt + ay * f;
      z += W[2] * dt + az * f;
      this.vx[k] = W[0] + ax * e;
      this.vy[k] = W[1] + gk + ay * e;
      this.vz[k] = W[2] + az * e;
      // evaporation: d(r²)/dt = −λ (1 + 0.3 √Re), down to its salt
      const r2 = r * r - lam0 * (1 + 0.3 * Math.sqrt(Re)) * dt;
      this.r[k] = Math.sqrt(Math.max(r2, (SALT * this.r0[k]) ** 2));
      // spreading: turbulent diffusion, σ² grows by 2K dt (K by the eddies' strength and size)
      const K = (kind === KIND.DROP || kind === KIND.JET ? 0.1 : 0.3) * (0.3 + turb);
      const s = this.sig[k];
      this.sig[k] = Math.min(kind === KIND.FAR ? 18 : 9, Math.sqrt(s * s + 2 * K * dt));
      // a face: a drop sticks and washes down it; mist piles up against it
      if (env.solid && env.solid(x, y, z)) {
        if (kind === KIND.DROP || kind === KIND.JET) {
          this.kind[k] = KIND.SHEET;
          this.vx[k] = this.vz[k] = 0;
          this.vy[k] = Math.min(0, this.vy[k] * 0.2);
          this.life[k] = this.age[k] + 6;
        } else {
          this.vx[k] = this.vy[k] = this.vz[k] = 0;
        }
        continue;
      }
      // the jet at its top: it bursts into drops and mist
      if (kind === KIND.JET && this.vy[k] < 0) {
        this.kind[k] = KIND.DROP;
        this.sig[k] *= 1.6;
        const v = Math.hypot(this.vx[k], this.vz[k]) + 1.5;
        for (let j = 0; j < 2; j++) {
          const a = rnd() * Math.PI * 2;
          this.add(KIND.MIST, x, y, z, this.vx[k] + Math.cos(a) * v, 0.5 * v * rnd(), this.vz[k] + Math.sin(a) * v, lognormal(35e-6, 0.5, 10e-6, 120e-6), this.m[k] * 0.15, this.sig[k] * 1.3, 8 + 5 * rnd());
        }
      }
      // (the sea's surface worked out only near it: under seaTop, its highest crest)
      const sy = y < (env.seaTop ?? Infinity) ? env.seaY(x, z) : -Infinity;
      if (y < sy) {
        if (kind === KIND.DROP || kind === KIND.JET || r > 1.5e-4) {
          S.push(x, z, this.m[k]);
          this.remove(k);
          continue;
        }
        y = sy + 0.05;
        if (this.vy[k] < 0) this.vy[k] = 0;
      }
      this.px[k] = x;
      this.py[k] = y;
      this.pz[k] = z;
    }
  }
}

/** The weather's wind over the sea at height y over it (m/s, towards windDir): the log profile from its 2 m speed. */
export function seaWind(weather, yOver, out = [0, 0, 0]) {
  const U = weather?.windSpeed ?? 0;
  const a = ((weather?.windDir ?? 0) * Math.PI) / 180;
  const z0 = 2e-4;
  const f = Math.log(Math.max(0.2, yOver) / z0) / Math.log(2 / z0);
  out[0] = Math.cos(a) * U * f;
  out[1] = 0;
  out[2] = Math.sin(a) * U * f;
  return out;
}

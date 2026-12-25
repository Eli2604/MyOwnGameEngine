import RULES from '../files/rules/sky.json' with { type: 'json' };

/**
 * The sky's air as Hillaire draws it (FEAT-345, AAA A13; *A Scalable and Production Ready Sky and Atmosphere Rendering
 * Technique*, EGSR 2020, written here from the paper: its sample UnrealEngineSkyAtmosphere, MIT, a reference for the
 * LUTs' mappings): pure maths, no three.js, baked on the CPU when the sun or the haze change (never each frame).
 *
 *   airOf(haze)                         the planet and its air (src/files/rules/sky.json atmosphere), Mie × the haze
 *   bakeTransmittance(A)                the transmittance LUT: what light gets through from a height up a direction to the top
 *   bakeMulti(A, T)                     the multi-scattering LUT (Ψms): the light scattered twice and more, by height and sun
 *   SkyViewBaker                        the sky-view LUT for the sun of the moment, a few rows at a time (render/sky.js)
 *   skyViewUV(A, r, cosZ, cosAz), skyViewDir(A, r, u, v)   its non-linear mapping (the horizon in the middle row)
 *   aerialExtinction(A, scale)          the air's extinction at the eye, per m (× scale): the aerial perspective's
 *
 * Units: km and 1/km; the radiance is per unit of the sun's illuminance (white): the sky's brightness is matched to the
 * keyed sky's by render/sky.js. Each LUT { W, H, data: Float32Array(W × H × 3) }, row 0 first.
 */
export const SKY_RULES = RULES;

export function raySphere(r, mu, R) {
  const d = r * r * (mu * mu - 1) + R * R;
  if (d < 0) return -1;
  const sqrtD = Math.sqrt(d);
  const t1 = -r * mu - sqrtD;
  const t2 = -r * mu + sqrtD;
  if (t1 >= 0) return t1;
  if (t2 >= 0) return t2;
  return -1;
}

export function rayleighPhase(c) {
  return (3 / (16 * Math.PI)) * (1 + c * c);
}

export function miePhase(c, g) {
  const k = ((3 / (8 * Math.PI)) * (1 - g * g)) / (2 + g * g);
  return (k * (1 + c * c)) / Math.pow(1 + g * g - 2 * g * c, 1.5);
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The air: the rules' atmosphere, its Mie scattering × (1 + mieHaze × haze 0..1). */
export function airOf(haze = 0, R = RULES.atmosphere) {
  const k = 1 + R.mieHaze * clamp(haze, 0, 1);
  return { Rg: R.bottomKm, Rt: R.topKm, ray: R.rayleigh, rayH: R.rayleighH, mieS: R.mieScatter * k, mieE: R.mieExtinct * k, mieH: R.mieH, g: R.mieG, oz: R.ozone, ozC: R.ozoneCentreKm, ozW: R.ozoneHalfKm, albedo: R.groundAlbedo, eye: R.eyeKm, haze: clamp(haze, 0, 1) };
}

// the medium at a height h (km) into out: [0..2] extinction, 3 Rayleigh's density, 4 Mie's
function medium(A, h, out) {
  const hh = h < 0 ? 0 : h;
  const rd = Math.exp(-hh / A.rayH), md = Math.exp(-hh / A.mieH), od = Math.max(0, 1 - Math.abs(hh - A.ozC) / A.ozW);
  for (let c = 0; c < 3; c++) out[c] = A.ray[c] * rd + A.mieE * md + A.oz[c] * od;
  out[3] = rd;
  out[4] = md;
  return out;
}

/** The air's extinction (per m, per channel) at the eye's height, × scale (render/aerialPerspective.js). */
export function aerialExtinction(A, scale = RULES.aerial.scale) {
  const m = medium(A, A.eye, [0, 0, 0, 0, 0]);
  return [m[0], m[1], m[2]].map((e) => (e / 1000) * scale);
}

// a LUT read with bilinear filtering at (u, v) in 0..1 (texel centres), into out
function sample(L, u, v, out) {
  const x = clamp(u * L.W - 0.5, 0, L.W - 1), y = clamp(v * L.H - 0.5, 0, L.H - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(L.W - 1, x0 + 1), y1 = Math.min(L.H - 1, y0 + 1);
  const tx = x - x0, ty = y - y0, d = L.data;
  const a = (y0 * L.W + x0) * 3, b = (y0 * L.W + x1) * 3, c = (y1 * L.W + x0) * 3, e = (y1 * L.W + x1) * 3;
  for (let k = 0; k < 3; k++) out[k] = (d[a + k] * (1 - tx) + d[b + k] * tx) * (1 - ty) + (d[c + k] * (1 - tx) + d[e + k] * tx) * ty;
  return out;
}
export const sampleLut = sample;

// ---- the transmittance LUT (Bruneton's mapping: the distance to the top between its least and its most, the height by ρ)
export function transmittanceUV(A, r, mu) {
  const H = Math.sqrt(A.Rt * A.Rt - A.Rg * A.Rg), rho = Math.sqrt(Math.max(0, r * r - A.Rg * A.Rg));
  const disc = r * r * (mu * mu - 1) + A.Rt * A.Rt;
  const d = Math.max(0, -r * mu + Math.sqrt(Math.max(0, disc)));
  const dMin = A.Rt - r, dMax = rho + H;
  return [(d - dMin) / Math.max(1e-6, dMax - dMin), rho / H];
}
export function transmittanceRMu(A, u, v) {
  const H = Math.sqrt(A.Rt * A.Rt - A.Rg * A.Rg), rho = H * v, r = Math.sqrt(rho * rho + A.Rg * A.Rg);
  const dMin = A.Rt - r, dMax = rho + H, d = dMin + u * (dMax - dMin);
  const mu = d === 0 ? 1 : clamp((H * H - rho * rho - d * d) / (2 * r * d), -1, 1);
  return [r, mu];
}

export function bakeTransmittance(A, [W, H] = RULES.luts.transmittance, steps = RULES.luts.transmittanceSteps) {
  const data = new Float32Array(W * H * 3), m = [0, 0, 0, 0, 0];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const [r, mu] = transmittanceRMu(A, (i + 0.5) / W, (j + 0.5) / H);
      const t = Math.max(0, raySphere(r, mu, A.Rt)), dt = t / steps;
      let o0 = 0, o1 = 0, o2 = 0;
      for (let s = 0; s < steps; s++) {
        const ts = (s + 0.5) * dt, h = Math.sqrt(r * r + ts * ts + 2 * r * mu * ts) - A.Rg;
        medium(A, h, m);
        o0 += m[0] * dt;
        o1 += m[1] * dt;
        o2 += m[2] * dt;
      }
      const k = (j * W + i) * 3;
      data[k] = Math.exp(-o0);
      data[k + 1] = Math.exp(-o1);
      data[k + 2] = Math.exp(-o2);
    }
  return { W, H, data };
}

/** The transmittance from radius r (km) along cos mu to the top (0 where the planet is in the way), into out. */
export function transmittanceAt(A, T, r, mu, out = [0, 0, 0]) {
  if (raySphere(r, mu, A.Rg) > 0 && mu < 0) return ((out[0] = out[1] = out[2] = 0), out);
  const [u, v] = transmittanceUV(A, r, mu);
  return sample(T, u, v, out);
}

const fib = (n) =>
  Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(a) * s, y, Math.sin(a) * s];
  });

// ---- the multi-scattering LUT (Hillaire §5.5): u the sun's cos zenith (−1..1), v the height (ground .. top)
export function bakeMulti(A, T, n = RULES.luts.multi, dirs = RULES.luts.multiDirs, steps = RULES.luts.multiSteps) {
  const data = new Float32Array(n * n * 3), m = [0, 0, 0, 0, 0], ts = [0, 0, 0], D = fib(dirs);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const muS = ((i + 0.5) / n) * 2 - 1, r = A.Rg + Math.max(0.01, ((j + 0.5) / n) * (A.Rt - A.Rg));
      const sx = Math.sqrt(Math.max(0, 1 - muS * muS)), sy = muS;
      const L = [0, 0, 0], F = [0, 0, 0];
      for (const [dx, dy, dz] of D) {
        const tG = dy < 0 ? raySphere(r, dy, A.Rg) : -1, tMax = tG > 0 ? tG : Math.max(0, raySphere(r, dy, A.Rt));
        const dt = tMax / steps, thr = [1, 1, 1];
        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) * dt, px = dx * t, py = r + dy * t, pz = dz * t, pr = Math.hypot(px, py, pz);
          medium(A, pr - A.Rg, m);
          const mu = (px * sx + py * sy) / pr;
          transmittanceAt(A, T, pr, mu, ts);
          for (let c = 0; c < 3; c++) {
            const sc = A.ray[c] * m[3] + A.mieS * m[4], ex = Math.max(1e-9, m[c]), tr = Math.exp(-ex * dt);
            const S = (sc * ts[c]) / (4 * Math.PI);
            L[c] += (thr[c] * (S - S * tr)) / ex;
            F[c] += (thr[c] * (sc - sc * tr)) / ex;
            thr[c] *= tr;
          }
        }
        if (tG > 0) {
          const px = dx * tG, py = r + dy * tG, pz = dz * tG, pr = Math.hypot(px, py, pz), mu = (px * sx + py * sy) / pr;
          transmittanceAt(A, T, pr, mu, ts);
          for (let c = 0; c < 3; c++) L[c] += (thr[c] * ts[c] * Math.max(0, mu) * A.albedo[c]) / Math.PI;
        }
      }
      const k = (j * n + i) * 3;
      for (let c = 0; c < 3; c++) {
        const f = F[c] / dirs;
        data[k + c] = L[c] / dirs / Math.max(1e-3, 1 - f);
      }
    }
  return { W: n, H: n, data };
}

function multiAt(A, M, r, muS, out) {
  return sample(M, muS * 0.5 + 0.5, clamp((r - A.Rg) / (A.Rt - A.Rg), 0, 1), out);
}

// ---- the sky-view LUT's mapping (Hillaire's: v 0 the zenith, 0.5 the horizon, 1 the nadir, squeezed to the horizon;
// u the azimuth from the sun 0..π, sqrt-mapped)
function horizonOf(A, r) {
  const beta = Math.acos(Math.sqrt(Math.max(0, r * r - A.Rg * A.Rg)) / r);
  return [Math.PI - beta, beta];
}
export function skyViewUV(A, r, cosZ, cosAz) {
  const [zh, beta] = horizonOf(A, r), z = Math.acos(clamp(cosZ, -1, 1));
  let v;
  if (z <= zh) v = (1 - Math.sqrt(Math.max(0, 1 - z / zh))) * 0.5;
  else v = Math.sqrt(clamp((z - zh) / beta, 0, 1)) * 0.5 + 0.5;
  return [Math.sqrt(clamp(-cosAz * 0.5 + 0.5, 0, 1)), v];
}
export function skyViewDir(A, r, u, v) {
  const [zh, beta] = horizonOf(A, r);
  let z;
  if (v < 0.5) {
    const c = 1 - 2 * v;
    z = zh * (1 - c * c);
  } else {
    const c = 2 * v - 1;
    z = zh + beta * c * c;
  }
  return [Math.cos(z), -(u * u * 2 - 1)];
}
/** The horizon's zenith angle and β at the eye (the dome's shader reads the LUT with them). */
export const skyViewHorizon = (A) => horizonOf(A, A.Rg + A.eye);

/** The radiance seen from radius r along view (unit, y up) with the sun along sun (unit): the in-scattered light. */
export function skyRadiance(A, T, M, r, view, sun, steps, out = [0, 0, 0]) {
  const [vx, vy, vz] = view;
  const tG = vy < 0 ? raySphere(r, vy, A.Rg) : -1, tT = raySphere(r, vy, A.Rt);
  const tMax = Math.min(tG > 0 ? tG : Infinity, tT > 0 ? tT : 0, 4000);
  out[0] = out[1] = out[2] = 0;
  if (!(tMax > 0)) return out;
  const cosT = vx * sun[0] + vy * sun[1] + vz * sun[2], pR = rayleighPhase(cosT), pM = miePhase(cosT, A.g);
  const m = (skyRadiance._m ??= [0, 0, 0, 0, 0]), ts = (skyRadiance._t ??= [0, 0, 0]), ms = (skyRadiance._s ??= [0, 0, 0]);
  let thr0 = 1, thr1 = 1, thr2 = 1, tPrev = 0;
  for (let s = 0; s < steps; s++) {
    const t1 = tMax * ((s + 1) / steps) ** 2, dt = t1 - tPrev, t = tPrev + 0.3 * dt;
    tPrev = t1;
    const px = vx * t, py = r + vy * t, pz = vz * t, pr = Math.hypot(px, py, pz);
    medium(A, pr - A.Rg, m);
    const muS = (px * sun[0] + py * sun[1] + pz * sun[2]) / pr;
    transmittanceAt(A, T, pr, muS, ts);
    multiAt(A, M, pr, muS, ms);
    for (let c = 0; c < 3; c++) {
      const rs = A.ray[c] * m[3], mieS = A.mieS * m[4], ex = Math.max(1e-9, m[c]), tr = Math.exp(-ex * dt);
      const S = ts[c] * (rs * pR + mieS * pM) + ms[c] * (rs + mieS);
      const thr = c === 0 ? thr0 : c === 1 ? thr1 : thr2;
      out[c] += (thr * (S - S * tr)) / ex;
      if (c === 0) thr0 *= tr;
      else if (c === 1) thr1 *= tr;
      else thr2 *= tr;
    }
  }
  return out;
}

/**
 * The sky-view LUT for a sun, baked a few rows at a time: begin(sunY), step(rows) → true when whole (its `data`, rows
 * of W × 3). The sun's azimuth is the LUT's 0: the dome reads it by the azimuth from the sun.
 */
export class SkyViewBaker {
  constructor(A, T, M, [W, H], steps) {
    Object.assign(this, { A, T, M, W, H, steps });
    this.data = new Float32Array(W * H * 3);
    this.row = H;
    this.sunY = 1;
  }
  begin(sunY) {
    this.sunY = clamp(sunY, -1, 1);
    this.row = 0;
  }
  get done() {
    return this.row >= this.H;
  }
  step(rows = this.H) {
    const { A, W, H } = this, r = A.Rg + A.eye, sun = [Math.sqrt(1 - this.sunY * this.sunY), this.sunY, 0], o = [0, 0, 0];
    const end = Math.min(H, this.row + rows);
    for (let j = this.row; j < end; j++)
      for (let i = 0; i < W; i++) {
        const [cz, ca] = skyViewDir(A, r, (i + 0.5) / W, (j + 0.5) / H);
        const sz = Math.sqrt(Math.max(0, 1 - cz * cz)), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
        skyRadiance(A, this.T, this.M, r, [sz * ca, cz, sz * sa], sun, this.steps, o);
        const k = (j * W + i) * 3;
        this.data[k] = o[0];
        this.data[k + 1] = o[1];
        this.data[k + 2] = o[2];
      }
    this.row = end;
    return this.done;
  }
  /** The baked LUT's radiance along a direction (y up) with the sun's azimuth `sunAz` (its x, z, unit) into out. */
  at(d, sunXZ, out = [0, 0, 0]) {
    const hl = Math.hypot(d[0], d[2]) || 1e-6, sl = Math.hypot(sunXZ[0], sunXZ[1]) || 1e-6;
    const ca = (d[0] * sunXZ[0] + d[2] * sunXZ[1]) / (hl * sl);
    const [u, v] = skyViewUV(this.A, this.A.Rg + this.A.eye, d[1], ca);
    return sample({ W: this.W, H: this.H, data: this.data }, u, v, out);
  }
}

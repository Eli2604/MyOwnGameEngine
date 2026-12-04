/**
 * The night sky by the date, the time and the place (pure: no three.js): the stars of a real
 * catalogue wheeling round the pole, the planets where they stand, the Milky Way's frame, how
 * faint a star still shows, the meteors (any night's few an hour, the showers on their dates).
 *
 *   starCatalogue()        the Yale Bright Star Catalogue (sim/starCatalogue.js), decoded once:
 *                          unit vectors (J2000), V magnitudes, B−V colour indices
 *   starMatrix(S)          J2000 equatorial → the scene (x east, y up, z south) for a sky state
 *                          (sim/sky.js skyState: its lst, T and lat): the precession (IAU 1976),
 *                          the Earth's turn (the sidereal time) and the place's latitude
 *   planets(T)             Venus, Mars, Jupiter, Saturn seen from the Earth (J2000 unit vectors,
 *                          α δ °, magnitude, colour): Standish's Keplerian elements (JPL, 1800–2050;
 *                          ~1′, the planets' own error well under the degree asked)
 *   galacticMatrix(M)      the scene → galactic coordinates (the Milky Way's band and its middle)
 *   limitingMag({...})     the faintest star seen: the twilight, the moon, a town's glow, the haze
 *   METEOR_SHOWERS, showerZHR, meteorRates, pickMeteor   the meteors
 */
import { STAR_COUNT, STAR_DATA, STAR_NAMES } from './starCatalogue.js';
import { sunApparent, julian, deltaT, dayOf } from './sky.js';
import { simRandom } from './rng.js';

const RAD = Math.PI / 180;
const sin = (d) => Math.sin(d * RAD);
const cos = (d) => Math.cos(d * RAD);
const norm360 = (a) => ((a % 360) + 360) % 360;

export { STAR_NAMES };

/** A unit vector (J2000 equatorial: x to the vernal equinox, z to the north pole) of α, δ (°). */
export const eqVector = (ra, dec) => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];

let CAT = null;
/** The catalogue decoded: { n, eq (Float32Array 3n), mag, bv (Float32Array n) }, brightest first. */
export function starCatalogue() {
  if (CAT) return CAT;
  const bin = typeof atob === 'function' ? Uint8Array.from(atob(STAR_DATA), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(STAR_DATA, 'base64'));
  const n = STAR_COUNT;
  const eq = new Float32Array(n * 3), mag = new Float32Array(n), bv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    const ra = ((bin[o] | (bin[o + 1] << 8)) / 65536) * 360;
    const dec = ((bin[o + 2] | (bin[o + 3] << 8)) / 65535) * 180 - 90;
    eq.set(eqVector(ra, dec), i * 3);
    mag[i] = bin[o + 4] / 20 - 2;
    bv[i] = bin[o + 5] / 80 - 0.5;
  }
  CAT = { n, eq, mag, bv };
  return CAT;
}

/**
 * A star's colour (r, g, b 0..1, its brightest channel 1) by its B−V index: the temperature
 * (Ballesteros 2012), then a black body's colour as the eye sees it (blue-white O and B, white A,
 * yellow-white F and G, orange K, orange-red M), kept pale: a star is a point, its colour subtle.
 */
export function bvToRgb(bv) {
  const b = Math.max(-0.4, Math.min(2.2, bv));
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  const t = T / 100;
  let r, g, bl;
  if (t <= 66) {
    r = 1;
    g = Math.max(0, Math.min(1, (99.4708025861 * Math.log(t) - 161.1195681661) / 255));
    bl = t <= 19 ? 0 : Math.max(0, Math.min(1, (138.5177312231 * Math.log(t - 10) - 305.0447927307) / 255));
  } else {
    r = Math.max(0, Math.min(1, (329.698727446 * (t - 60) ** -0.1332047592) / 255));
    g = Math.max(0, Math.min(1, (288.1221695283 * (t - 60) ** -0.0755148492) / 255));
    bl = 1;
  }
  const m = Math.max(r, g, bl);
  const pale = 0.45; // (toward white)
  return [r / m + (1 - r / m) * pale, g / m + (1 - g / m) * pale, bl / m + (1 - bl / m) * pale];
}

/** The precession J2000 → the mean equator of date T (TT centuries): a 3×3 matrix, rows (Meeus 21, IAU 1976). */
export function precessionMatrix(T) {
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) / 3600;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) / 3600;
  const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) / 3600;
  const cz = cos(zeta), sz = sin(zeta), cZ = cos(z), sZ = sin(z), ct = cos(th), st = sin(th);
  return [
    cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ,
    cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ,
    cz * st, -sz * st, ct,
  ];
}

const mul3 = (A, B) => {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return C;
};
/** A 3×3 matrix (rows) times a vector. */
export const apply3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const transpose3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];

/**
 * J2000 equatorial → the scene's directions (x east, y up, z south) at a place and moment: rows.
 * S: { lat (°), lst (the local apparent sidereal time °), T (TT centuries) } (sim/sky.js skyState).
 */
export function starMatrix({ lat = 51.5, lst = 0, T = 0 } = {}) {
  const P = precessionMatrix(T);
  const cl = cos(lst), sl = sin(lst);
  const Rz = [cl, sl, 0, -sl, cl, 0, 0, 0, 1]; // (to the meridian's frame: x the hour angle 0, y west…)
  const cp = cos(lat), sp = sin(lat);
  const H = [0, 1, 0, cp, 0, sp, sp, 0, -cp];
  return mul3(H, mul3(Rz, P));
}

/** The galactic frame (IAU 1958, J2000): rows, J2000 equatorial → galactic (x to the middle, in Sagittarius; z to its north pole). */
export const GALACTIC = [-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.44482963, 0.7469822445, -0.867666149, -0.1980763734, 0.4559837762];
/** The scene → galactic coordinates, for the star matrix M (rows). */
export function galacticMatrix(M) {
  return mul3(GALACTIC, transpose3(M));
}

// Standish's elements (JPL "Keplerian elements for approximate positions of the major planets",
// 1800–2050 AD): a (AU), e, I (°), L (°), ϖ (°), Ω (°), each with its rate per century
const ELEMENTS = {
  venus: [[0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]],
  earth: [[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]],
  mars: [[1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]],
  jupiter: [[5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]],
  saturn: [[9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]],
};
/** A planet's heliocentric position (AU, J2000 ecliptic) at T (centuries). */
function helio(name, T) {
  const [a, e, I, L, wb, Om] = ELEMENTS[name].map(([v, r]) => v + r * T);
  const w = wb - Om;
  let M = norm360(L - wb);
  if (M > 180) M -= 360;
  let E = M + (e / RAD) * sin(M);
  for (let k = 0; k < 8; k++) E -= (E - (e / RAD) * sin(E) - M) / (1 - e * cos(E));
  const xp = a * (cos(E) - e), yp = a * Math.sqrt(1 - e * e) * sin(E);
  const cw = cos(w), sw = sin(w), cO = cos(Om), sO = sin(Om), cI = cos(I), sI = sin(I);
  return [(cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp, (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp, sw * sI * xp + cw * sI * yp];
}
const EPS0 = 23.43928;
const eclToEq = ([x, y, z]) => [x, cos(EPS0) * y - sin(EPS0) * z, sin(EPS0) * y + cos(EPS0) * z];
const PLANET_LOOK = {
  venus: { mag: (rd, i) => -4.4 + 5 * Math.log10(rd) + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3, rgb: [1, 0.98, 0.9] },
  mars: { mag: (rd, i) => -1.52 + 5 * Math.log10(rd) + 0.016 * i, rgb: [1, 0.62, 0.42] },
  jupiter: { mag: (rd, i) => -9.4 + 5 * Math.log10(rd) + 0.005 * i, rgb: [1, 0.95, 0.85] },
  saturn: { mag: (rd) => -8.88 + 5 * Math.log10(rd), rgb: [1, 0.92, 0.72] },
};
export const PLANETS = Object.keys(PLANET_LOOK);

/** The bright planets seen from the Earth at T (TT centuries): [{ name, eq (J2000 unit), ra, dec (°), mag, rgb, dist (AU) }]. */
export function planets(T) {
  const E = helio('earth', T);
  return PLANETS.map((name) => {
    const h = helio(name, T);
    const g = [h[0] - E[0], h[1] - E[1], h[2] - E[2]];
    const r = Math.hypot(...h), d = Math.hypot(...g), R = Math.hypot(...E);
    const i = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - R * R) / (2 * r * d)))) / RAD;
    const q = eclToEq(g).map((v) => v / d);
    return { name, eq: q, ra: norm360(Math.atan2(q[1], q[0]) / RAD), dec: Math.asin(q[2]) / RAD, mag: PLANET_LOOK[name].mag(r * d, i), rgb: PLANET_LOOK[name].rgb, dist: d };
  });
}

const lerpTable = (tab, x) => {
  if (x >= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x >= tab[i][0]) return tab[i - 1][1] + ((tab[i][1] - tab[i - 1][1]) * (x - tab[i - 1][0])) / (tab[i][0] - tab[i - 1][0]);
  return tab[tab.length - 1][1];
};
// the faintest star seen overhead by the sun's depth (°): the first planets at sunset, the bright
// stars in the civil twilight, all the eye's at the end of the astronomical
const TWILIGHT_LM = [[0, -3.5], [-3, -0.5], [-6, 1.5], [-9, 3], [-12, 4.5], [-15, 5.6], [-18, 6.4]];
/**
 * The limiting magnitude overhead: the sky's elevation of the sun (el, °: in an eclipse its
 * twilight's), less for the moon's light up (moonLight: its illumination × up × its eclipse), a
 * town's glow (city 0..1), the haze and the weather's grey (grey 0..1).
 */
export function limitingMag({ el = -90, moonLight = 0, city = 0, grey = 0 } = {}) {
  return lerpTable(TWILIGHT_LM, el) - 1.6 * Math.max(0, Math.min(1, moonLight)) - 2.2 * Math.max(0, Math.min(1, city)) - 2.5 * Math.max(0, Math.min(1, grey));
}

/**
 * The yearly meteor showers (IMO's working list): the sun's longitude (°, J2000) at their peak,
 * the radiant (α δ °, J2000), the zenithal hourly rate at the peak, the speed (km/s), and how
 * sharply the rate falls off either side (ZHR × 10^(−B |Δλ|): the Quadrantids a few hours wide,
 * the Eta Aquariids and Orionids a week), the population index r (more bright ones lower).
 */
export const METEOR_SHOWERS = [
  { name: 'Quadrantids', peak: 283.15, ra: 230, dec: 49, zhr: 110, v: 41, B: 1.2, r: 2.1 },
  { name: 'Lyrids', peak: 32.32, ra: 271, dec: 34, zhr: 18, v: 49, B: 0.6, r: 2.1 },
  { name: 'Eta Aquariids', peak: 45.5, ra: 338, dec: -1, zhr: 50, v: 66, B: 0.2, r: 2.4 },
  { name: 'Perseids', peak: 140.0, ra: 48, dec: 58, zhr: 100, v: 59, B: 0.35, r: 2.2 },
  { name: 'Orionids', peak: 208, ra: 95, dec: 16, zhr: 20, v: 66, B: 0.15, r: 2.5 },
  { name: 'Leonids', peak: 235.27, ra: 152, dec: 22, zhr: 15, v: 71, B: 0.5, r: 2.5 },
  { name: 'Geminids', peak: 262.2, ra: 112, dec: 33, zhr: 150, v: 35, B: 0.4, r: 2.6 },
];
/** The sporadic meteors' zenithal rate (any night: a few an hour seen) and their population index. */
export const SPORADIC = { zhr: 6, r: 3 };

/** The sun's apparent longitude (°) at a date (year, day of the year) and hours UT. */
export function sunLongitudeAt(year, day, ut = 0) {
  const jd = julian(year, day, ut);
  return sunApparent((jd + deltaT(year) / 86400 - 2451545) / 36525).lam;
}
/** A shower's zenithal hourly rate at the sun's longitude lam (°). */
export function showerZHR(sh, lam) {
  const d = Math.abs(((lam - sh.peak + 540) % 360) - 180);
  return sh.zhr * 10 ** (-sh.B * d);
}

/**
 * The meteors to be seen now, per hour: the sporadic ones (more before dawn, the Earth's front
 * side), each active shower's (its ZHR × the sine of its radiant's height × r^(lm − 6.5): fewer
 * under a bright sky), all under the cloud. S: the sky state (skyState: its T, lat, lst, sun);
 * lm: the limiting magnitude; cover: the cloud cover. Returns { sporadic, showers: [{ name, zhr,
 * rate, radiant (scene unit), v, r }], total }.
 */
export function meteorRates(S, { lm = 6.5, cover = 0, W = {} } = {}) {
  const M = starMatrix(S);
  const clear = Math.max(0, 1 - Math.max(0, Math.min(1, cover)));
  const year = W.year ?? 2026;
  const lam = sunLongitudeAt(year, dayOf(W), (W.time ?? 0) - (W.utcOffset ?? 0));
  const hour = ((((W.time ?? 0) - (W.utcOffset ?? 0) + (W.longitude ?? 0) / 15) % 24) + 24) % 24;
  const dawn = 0.55 + 0.45 * Math.cos(((hour - 6) / 24) * 2 * Math.PI);
  const sporadic = SPORADIC.zhr * dawn * SPORADIC.r ** (Math.min(lm, 6.5) - 6.5) * clear;
  const showers = [];
  for (const sh of METEOR_SHOWERS) {
    const zhr = showerZHR(sh, lam);
    if (zhr < 0.5) continue;
    const radiant = apply3(M, eqVector(sh.ra, sh.dec));
    const rate = zhr * Math.max(0, radiant[1]) * sh.r ** (Math.min(lm, 6.5) - 6.5) * clear;
    showers.push({ name: sh.name, zhr, rate, radiant, v: sh.v, r: sh.r });
  }
  const total = sporadic + showers.reduce((s, x) => s + x.rate, 0);
  return { sporadic, showers, total, lam };
}

/**
 * One meteor drawn at random from the rates (rnd: a uniform 0..1): its shower (null: sporadic),
 * radiant (scene unit, or null), speed (km/s), magnitude (from the population index: most faint,
 * a bright one now and then) and whether it is a fireball (brighter than −3: ~1 in 60).
 */
export function pickMeteor(rates, rnd = simRandom) {
  let x = rnd() * Math.max(1e-9, rates.total);
  let src = null;
  for (const s of rates.showers) {
    if (x < s.rate) {
      src = s;
      break;
    }
    x -= s.rate;
  }
  const r = src?.r ?? SPORADIC.r;
  // magnitudes from the cumulative r^m: the faintest ~ +4, one in r^k k magnitudes brighter
  let mag = 4 - Math.log(1 / Math.max(1e-6, 1 - rnd())) / Math.log(r) * 1.6;
  const fireball = rnd() < 1 / 60;
  if (fireball) mag = -3 - rnd() * 4;
  return { shower: src?.name ?? null, radiant: src?.radiant ?? null, v: src?.v ?? 20 + rnd() * 45, mag, fireball };
}

/**
 * A comet (PLAN3 CZ, sim/meteors.js setComet): its head's direction in the scene (x east, y up,
 * z south) from where it stands, az (° from the north, through the east) and alt (°).
 */
export function cometDir({ az = 120, alt = 25 } = {}) {
  return [sin(az) * cos(alt), sin(alt), -cos(az) * cos(alt)];
}

/**
 * Which way its tail runs across the sky from its head c (a unit vector): away from the sun s (a
 * unit vector) — the sun's light and wind push the dust and the gas straight back from it, so on
 * the sky the tail lies along the great circle from the sun through the head, beyond it. The unit
 * tangent at c (perpendicular to c) pointing away from the sun.
 */
export function cometTail(c, s) {
  const d = c[0] * s[0] + c[1] * s[1] + c[2] * s[2];
  let t = [c[0] * d - s[0], c[1] * d - s[1], c[2] * d - s[2]];
  let l = Math.hypot(t[0], t[1], t[2]);
  if (l < 1e-6) {
    // (the sun right behind it or in front: any way across)
    t = Math.abs(c[1]) < 0.9 ? [-c[2], 0, c[0]] : [1, 0, 0];
    l = Math.hypot(t[0], t[1], t[2]);
  }
  return [t[0] / l, t[1] / l, t[2] / l];
}

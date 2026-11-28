/**
 * The sky's clock: where the sun and the moon stand for a date, a time of day and a place on
 * the Earth (pure: no three.js). The sun by Meeus 25 (~1"), the moon by Meeus 47 (ELP-2000/82's
 * main terms: ~10"), both with the nutation and ΔT (TT − UT), the moon seen from the ground, not
 * the Earth's centre (its parallax, ~1°: Meeus 40); the eclipses of the moment (solarEclipse,
 * lunarEclipse: good to an eclipse's track within ~20 km; finding them: sim/eclipses.js); the
 * aurora (sim/aurora.js); the light through the air (Haurwitz's clear-sky irradiance), sunrise,
 * sunset and the twilights.
 *
 * Directions in the scene: +X east, +Z south, +Y up (north is -Z); azimuth from north, clockwise
 * (east 90°, south 180°).
 *
 * The settings (in a scene's or a place's weather, outdoors):
 *   day       day of the year 1..366 (null: the season's typical day, SEASON_DAY)
 *   year      for the moon (its phase) and leap years
 *   time      local clock time in hours (10.5 = 10:30)
 *   latitude  ° north (south negative); longitude ° east; utcOffset the clock's time zone (h)
 *   clock     'fixed' (as planned) | 'running' (advancing with the simulated time × timeSpeed)
 *   timeSpeed × how fast the clock runs against the simulated time (60: a minute a second)
 *   seasonFollowsDate  the season (the leaves, the grass) set by the date
 *   kp        the sun's activity: the planetary K index 0..9 (the aurora: sim/aurora.js)
 */

import { auroraAt } from './aurora.js';

export const SKY_DEFAULTS = {
  day: null,
  year: 2026,
  time: 10,
  latitude: 51.5,
  longitude: 0,
  utcOffset: 0,
  clock: 'fixed',
  timeSpeed: 60,
  seasonFollowsDate: false,
  kp: 2,
};

/** A typical day of each season (northern hemisphere): mid-April, early July, early October, late January. */
export const SEASON_DAY = { spring: 105, summer: 190, autumn: 275, winter: 20 };

export const CLOCKS = { fixed: 'Fixed (as planned)', running: 'Running (advances with the simulation)' };

const RAD = Math.PI / 180;
const sin = (d) => Math.sin(d * RAD);
const cos = (d) => Math.cos(d * RAD);
const norm360 = (a) => ((a % 360) + 360) % 360;
const num = (v, d) => (Number.isFinite(v) ? v : d);

export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysIn = (y) => (isLeap(y) ? 366 : 365);

/** The day of the year the settings mean: the one set, else the season's (half a year on in the south). */
export function dayOf(W = {}) {
  if (Number.isFinite(W.day)) return W.day;
  const d = SEASON_DAY[W.season] ?? 172;
  return (W.latitude ?? SKY_DEFAULTS.latitude) < 0 ? ((d + 182 - 1) % 365) + 1 : d;
}

/** The season of a day of the year (meteorological: spring March–May ...; the other way round in the south). */
export function seasonOfDay(day, latitude = SKY_DEFAULTS.latitude) {
  const d = latitude < 0 ? ((day + 182 - 1) % 365) + 1 : day;
  if (d >= 60 && d < 152) return 'spring';
  if (d >= 152 && d < 244) return 'summer';
  if (d >= 244 && d < 335) return 'autumn';
  return 'winter';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Month and day of a day of the year: [month 0..11, day 1..31]. */
export function monthDay(day, year = SKY_DEFAULTS.year) {
  const len = [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let d = Math.max(1, Math.min(daysIn(year), Math.round(day)));
  let m = 0;
  while (d > len[m]) d -= len[m++];
  return [m, d];
}
/** '14 Nov' */
export function dateLabel(day, year) {
  const [m, d] = monthDay(day, year);
  return `${d} ${MONTHS[m]}`;
}
/** The day of the year of a date (month 1..12). */
export function dayOfDate(year, month, date) {
  const len = [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let n = date;
  for (let m = 0; m < month - 1; m++) n += len[m];
  return n;
}
/** 10.5 -> '10:30' */
export function hhmm(h) {
  if (!Number.isFinite(h)) return '--:--';
  let m = Math.round((((h % 24) + 24) % 24) * 60);
  if (m >= 1440) m -= 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Julian date of a moment: the year, the day of the year (1 = 1 January), hours UT. */
export function julian(year, day, ut) {
  // 0h UT on 1 January (Fliegel-Van Flandern, any Gregorian date)
  const a = Math.floor((14 - 1) / 12);
  const y = year + 4800 - a;
  const m = 1 + 12 * a - 3;
  const jdn = 1 + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  return jdn - 0.5 + (day - 1) + ut / 24;
}

/** The calendar date of a Julian date: { year, month 1..12, date, day (of the year), hours }. */
export function fromJulian(jd) {
  const z = Math.floor(jd + 0.5);
  const f = jd + 0.5 - z;
  const alpha = Math.floor((z - 1867216.25) / 36524.25);
  const A = z + 1 + alpha - Math.floor(alpha / 4);
  const B = A + 1524;
  const C = Math.floor((B - 122.1) / 365.25);
  const D = Math.floor(365.25 * C);
  const E = Math.floor((B - D) / 30.6001);
  const date = B - D - Math.floor(30.6001 * E);
  const month = E < 14 ? E - 1 : E - 13;
  const year = month > 2 ? C - 4716 : C - 4715;
  return { year, month, date, day: dayOfDate(year, month, date), hours: f * 24 };
}

/**
 * ΔT = TT − UT (s): the Earth's turning against the clocks the sun and the moon keep (the moon moves
 * its own width in an hour: a minute of it is ~30" on the sky, 50 km of an eclipse's track). The
 * measured values a decade apart (IERS), on from 2020 a slow rise; before 1900 and after 2100 the
 * long-term parabola (Espenak & Meeus).
 */
const DELTA_T = [[1900, -2.8], [1910, 10.4], [1920, 21.2], [1930, 24], [1940, 24.3], [1950, 29.1], [1960, 33.2], [1970, 40.2], [1980, 50.5], [1990, 56.9], [2000, 63.8], [2010, 66.1], [2020, 69.4], [2030, 70.5], [2050, 76], [2100, 100]];
export function deltaT(year) {
  if (year < DELTA_T[0][0] || year > DELTA_T[DELTA_T.length - 1][0]) {
    const u = (year - 1820) / 100;
    return -20 + 32 * u * u;
  }
  let i = 0;
  while (i < DELTA_T.length - 2 && year > DELTA_T[i + 1][0]) i++;
  const [y0, a] = DELTA_T[i];
  const [y1, b] = DELTA_T[i + 1];
  return a + ((b - a) * (year - y0)) / (y1 - y0);
}

/** The settings, filled in, and the moment: jd (UT), d (UT days since J2000.0), T (TT, centuries since J2000.0). */
function moment(W = {}, time = W.time) {
  const lat = num(W.latitude, SKY_DEFAULTS.latitude);
  const lon = num(W.longitude, SKY_DEFAULTS.longitude);
  const tz = num(W.utcOffset, SKY_DEFAULTS.utcOffset);
  const year = num(W.year, SKY_DEFAULTS.year);
  const day = dayOf(W);
  const t = num(time, SKY_DEFAULTS.time);
  const jd = julian(year, day, t - tz);
  return { lat, lon, jd, d: jd - 2451545.0, T: (jd + deltaT(year) / 86400 - 2451545.0) / 36525 };
}

/** The nutation (Δψ in longitude, Δε in obliquity, °) and the true obliquity ε (°) at T (Meeus 22, to ~0.5"). */
export function nutation(T) {
  const om = 125.04452 - 1934.136261 * T;
  const Ls = 280.4665 + 36000.7698 * T;
  const Lm = 218.3165 + 481267.8813 * T;
  const dpsi = (-17.2 * sin(om) - 1.32 * sin(2 * Ls) - 0.23 * sin(2 * Lm) + 0.21 * sin(2 * om)) / 3600;
  const deps = (9.2 * cos(om) + 0.57 * cos(2 * Ls) + 0.1 * cos(2 * Lm) - 0.09 * cos(2 * om)) / 3600;
  return { dpsi, deps, eps: 23.4392911 - 0.0130042 * T + deps };
}

/** The apparent sidereal time at Greenwich (°) at a Julian date (UT), with the nutation n. */
export function siderealTime(jd, n = null) {
  const d = jd - 2451545.0;
  const T = d / 36525;
  const g = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T;
  return norm360(n ? g + n.dpsi * cos(n.eps) : g);
}

/** Ecliptic (λ, β) to equatorial (α, δ), all °, with the obliquity ε. */
export function eclipticToEquatorial(lam, beta, eps) {
  const ra = norm360(Math.atan2(sin(lam) * cos(eps) - Math.tan(beta * RAD) * sin(eps), cos(lam)) / RAD);
  const dec = Math.asin(sin(beta) * cos(eps) + cos(beta) * sin(eps) * sin(lam)) / RAD;
  return { ra, dec };
}

/**
 * The sun seen from the Earth's centre at T (TT centuries): its apparent longitude λ (°, the true
 * equinox of date, with the aberration), its distance R (AU), α and δ (°). Meeus 25 (~1" over
 * 1950–2050).
 */
export function sunApparent(T, n = nutation(T)) {
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const v = M + C;
  const R = (1.000001018 * (1 - e * e)) / (1 + e * cos(v));
  const lam = norm360(L0 + C + n.dpsi - 20.4898 / 3600 / R);
  return { lam, R, ...eclipticToEquatorial(lam, 0, n.eps) };
}

// The moon's periodic terms (Meeus 47, from ELP-2000/82): [D, M, M', F, Σl (1e-6 °), Σr (1e-3 km)]
const MOON_LR = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403], [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056], [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884],
  [0, 1, 2, 0, -2120, 5751], [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130],
  [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0], [3, 0, -1, 0, -892, 3258],
  [2, 1, 1, 0, -810, 2616], [4, -1, -2, 0, 759, -1897], [0, 2, -1, 0, -713, -2117], [2, 2, -1, 0, -700, 2354],
  [2, 1, -2, 0, 691, 0], [2, -1, 0, -2, 596, 0], [4, 0, 1, 0, 549, -1423], [0, 0, 4, 0, 537, -1117],
  [4, -1, 0, 0, 520, -1571], [1, 0, -2, 0, -487, -1739], [2, 1, 0, -2, -399, 0], [0, 0, 2, -2, -381, -4421],
  [1, 1, 1, 0, 351, 0], [3, 0, -2, 0, -340, 0], [4, 0, -3, 0, 330, 0], [2, -1, 2, 0, 327, 0],
  [0, 2, 1, 0, -323, 1165], [1, 1, -1, 0, 299, 0], [2, 0, 3, 0, 294, 0], [2, 0, -1, -2, 0, 8752],
];
// [D, M, M', F, Σb (1e-6 °)]
const MOON_B = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211], [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475], [0, 1, 1, -1, -1410],
  [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107], [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833],
  [0, 0, 1, -3, 777], [4, 0, -2, 1, 671], [2, 0, 0, -3, 607], [2, 0, 2, -1, 596], [2, -1, 1, -1, 491],
  [2, 0, -2, 1, -451], [0, 0, 3, -1, 439], [2, 0, 2, 1, 422], [2, 0, -3, -1, 421], [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351], [4, 0, 0, 1, 331], [2, -1, 1, 1, 315], [2, -2, 0, -1, 302], [0, 0, 1, 3, -283],
  [2, 1, 1, -1, -229], [1, 1, 0, -1, 223], [1, 1, 0, 1, 223], [0, 1, -2, -1, -220], [2, 1, -1, -1, -220],
  [1, 0, 1, 1, -185], [2, -1, -2, -1, 181], [0, 1, 2, 1, -177], [4, 0, -2, -1, 176], [4, -1, -1, -1, 166],
  [1, 0, 1, -1, -164], [4, 0, 1, -1, 132], [1, 0, -1, -1, -119], [4, -1, 0, -1, 115], [2, -2, 0, 1, 107],
];

/**
 * The moon seen from the Earth's centre at T (TT centuries): its apparent ecliptic longitude λ and
 * latitude β (°, the true equinox of date), its distance (km, centre to centre), α and δ (°).
 * Meeus 47 (ELP-2000/82's main terms: ~10" in longitude, 4" in latitude): good enough for an
 * eclipse's track to within ~20 km.
 */
export function moonGeocentric(T, n = nutation(T)) {
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000;
  const A1 = 119.75 + 131.849 * T, A2 = 53.09 + 479264.29 * T, A3 = 313.45 + 481266.484 * T;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  let sl = 0, sr = 0, sb = 0;
  for (const [d, m, mp, f, l, r] of MOON_LR) {
    const a = d * D + m * M + mp * Mp + f * F;
    const e = m === 0 ? 1 : Math.abs(m) === 1 ? E : E * E;
    sl += l * e * sin(a);
    sr += r * e * cos(a);
  }
  for (const [d, m, mp, f, b] of MOON_B) {
    const e = m === 0 ? 1 : Math.abs(m) === 1 ? E : E * E;
    sb += b * e * sin(d * D + m * M + mp * Mp + f * F);
  }
  sl += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
  sb += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
  const lam = norm360(Lp + sl / 1e6 + n.dpsi);
  const beta = sb / 1e6;
  const dist = 385000.56 + sr / 1000;
  return { lam, beta, dist, ...eclipticToEquatorial(lam, beta, n.eps) };
}

export const EARTH_R = 6378.14; // km (equatorial)
export const SUN_R = 696000; // km
export const MOON_R = 1737.4; // km
export const AU = 149597870.7; // km

/**
 * A body at α, δ (°), dist (km) from the Earth's centre, seen from a place (latitude ° on the
 * ellipsoid, sea level) with the local sidereal time lst (°): its α, δ (°) and distance (km) from
 * there (the parallax: ~1° for the moon, 9" for the sun). Meeus 40, in rectangular coordinates.
 */
export function topocentric(ra, dec, dist, lat, lst) {
  const u = Math.atan(0.99664719 * Math.tan(lat * RAD));
  const rs = 0.99664719 * Math.sin(u) * EARTH_R, rc = Math.cos(u) * EARTH_R;
  const x = dist * cos(dec) * cos(ra) - rc * cos(lst);
  const y = dist * cos(dec) * sin(ra) - rc * sin(lst);
  const z = dist * sin(dec) - rs;
  const r = Math.hypot(x, y, z);
  return { ra: norm360(Math.atan2(y, x) / RAD), dec: Math.asin(z / r) / RAD, dist: r };
}

/** Right ascension / declination (°) to elevation / azimuth (°) at a latitude with the local sidereal time lst (°). */
export function horizontal(ra, dec, lat, lst) {
  const H = norm360(lst - ra);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)))) / RAD;
  const azimuth = norm360(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec * RAD) * cos(lat)) / RAD + 180);
  return { elevation, azimuth };
}

/** The bending of the light near the horizon (°, Sæmundsson): what to add to a true elevation. */
export function refraction(h) {
  if (h < -2) return 0;
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60;
}

/** The angle between two directions on the sky (°), each α, δ (°): haversine, exact at small angles. */
export function separation(ra1, dec1, ra2, dec2) {
  const a = Math.sin(((dec2 - dec1) * RAD) / 2) ** 2 + cos(dec1) * cos(dec2) * Math.sin(((ra2 - ra1) * RAD) / 2) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(a)))) / RAD;
}

/**
 * The sun and the moon at a moment, all at once: geocentric (sunG, moonG), from the place (sunT,
 * moonT, distances km), the sidereal time (lst °), the nutation.
 */
export function bodies(W = {}, time = W.time) {
  const { lat, lon, jd, T } = moment(W, time);
  const n = nutation(T);
  const lst = norm360(siderealTime(jd, n) + lon);
  const sunG = sunApparent(T, n);
  sunG.dist = sunG.R * AU;
  const moonG = moonGeocentric(T, n);
  const sunT = topocentric(sunG.ra, sunG.dec, sunG.dist, lat, lst);
  const moonT = topocentric(moonG.ra, moonG.dec, moonG.dist, lat, lst);
  return { lat, lon, jd, T, n, lst, sunG, moonG, sunT, moonT };
}

/**
 * Where the sun is: elevation (° above the horizon, with the refraction; `trueElevation`
 * without), azimuth (° from north, clockwise), its declination, and the direction its light
 * comes from in the scene.
 */
export function sunPosition(W = {}, time = W.time, B = bodies(W, time)) {
  const { elevation, azimuth } = horizontal(B.sunG.ra, B.sunG.dec, B.lat, B.lst);
  const el = elevation + refraction(elevation);
  return { elevation: el, trueElevation: elevation, azimuth, declination: B.sunG.dec, dir: direction(azimuth, el) };
}

const MOON_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
/**
 * Where the moon is (seen from the ground: its parallax, ~1°), and how much of it is lit:
 * illumination 0 (new) .. 1 (full), age 0..1 through the month (0 new, 0.5 full), waxing, its
 * phase's name, the direction of its light in the scene, its distance (km, from the place) and
 * its apparent radius (°).
 */
export function moonPosition(W = {}, time = W.time, B = bodies(W, time)) {
  const { elevation: trueEl, azimuth } = horizontal(B.moonT.ra, B.moonT.dec, B.lat, B.lst);
  const el = trueEl + refraction(trueEl);
  // the phase: how far from the sun it stands (the elongation)
  const dl = norm360(B.moonG.lam - B.sunG.lam);
  const psi = Math.acos(cos(B.moonG.beta) * cos(dl)) / RAD;
  const illumination = (1 - cos(psi)) / 2;
  const age = dl / 360;
  return {
    elevation: el, trueElevation: trueEl, azimuth, illumination, age, waxing: dl < 180, name: MOON_NAMES[Math.round(age * 8) % 8], dir: direction(azimuth, el),
    dist: B.moonT.dist, radius: Math.asin(MOON_R / B.moonT.dist) / RAD,
  };
}

/**
 * The share (0..1) of the sun's light still coming past the moon: the sun's disc of radius rs, the
 * moon's rm, their centres s apart (any angle unit), the sun's limb darkened (I = 1 − 0.6 (1 − μ)):
 * summed over 48 rings of the sun's disc, each the arc of it outside the moon's.
 */
export function sunLightPast(rs, rm, s) {
  if (s >= rs + rm) return 1;
  let lit = 0, all = 0;
  const N = 48;
  for (let i = 0; i < N; i++) {
    const r = ((i + 0.5) / N) * rs;
    const mu = Math.sqrt(1 - (r / rs) ** 2);
    const w = r * (1 - 0.6 * (1 - mu));
    all += w;
    let covered;
    if (s + r <= rm) covered = 1; // (the whole ring behind the moon)
    else if (Math.abs(r - s) >= rm || s < 1e-12) covered = 0;
    else covered = Math.acos(Math.max(-1, Math.min(1, (r * r + s * s - rm * rm) / (2 * r * s)))) / Math.PI;
    lit += w * (1 - covered);
  }
  return lit / all;
}

/** The area two discs of radii a and b, d apart, share. */
function overlapArea(a, b, d) {
  if (d >= a + b) return 0;
  if (d <= Math.abs(a - b)) return Math.PI * Math.min(a, b) ** 2;
  const x = (d * d + a * a - b * b) / (2 * d * a), y = (d * d + b * b - a * a) / (2 * d * b);
  return a * a * Math.acos(x) + b * b * Math.acos(y) - 0.5 * Math.sqrt((-d + a + b) * (d + a - b) * (d - a + b) * (d + a + b));
}

/**
 * The sun's eclipse as seen from the place (null when the moon is clear of the sun): the moon's
 * centre s° from the sun's, their radii rs and rm (°); magnitude (the share of the sun's width
 * covered), obscuration (of its area), light (what still comes: sunLightPast), total, annular.
 */
export function solarEclipse(B) {
  const s = separation(B.sunT.ra, B.sunT.dec, B.moonT.ra, B.moonT.dec);
  const rs = Math.asin(SUN_R / B.sunT.dist) / RAD;
  const rm = Math.asin(MOON_R / B.moonT.dist) / RAD;
  if (s >= rs + rm) return null;
  const total = rm >= rs && s <= rm - rs;
  const annular = rm < rs && s <= rs - rm;
  return { s, rs, rm, magnitude: (rs + rm - s) / (2 * rs), obscuration: overlapArea(rs, rm, s) / (Math.PI * rs * rs), light: total ? 0 : sunLightPast(rs, rm, s), total, annular };
}

/**
 * The moon's eclipse (null when it is clear of the Earth's shadow): the shadow's middle the point
 * opposite the sun seen from the Earth's centre, its umbra and penumbra (Meeus 54, the atmosphere
 * widening them 2 %), the moon's centre s° from it; umbral and penumbral magnitudes (the share of
 * the moon's width in each), light (the moon's light left, 0..1: the penumbra greys it, the
 * umbra lets ~1/1000 through, red, the sunsets round the Earth), red (the share of the disc in the
 * umbra), and for the drawing the radii (°) and the geocentric directions of the moon and the
 * shadow's middle (α, δ °).
 */
export function lunarEclipse(B) {
  const ra0 = norm360(B.sunG.ra + 180), dec0 = -B.sunG.dec;
  const s = separation(ra0, dec0, B.moonG.ra, B.moonG.dec);
  const pm = Math.asin(EARTH_R / B.moonG.dist) / RAD;
  const ss = Math.asin(SUN_R / B.sunG.dist) / RAD;
  const ps = 8.794 / 3600 / B.sunG.R;
  const ru = 1.02 * (0.99834 * pm - ss + ps);
  const rp = 1.02 * (0.99834 * pm + ss + ps);
  const rm = Math.asin(MOON_R / B.moonG.dist) / RAD;
  if (s >= rp + rm) return null;
  // the light over the disc: its middle and eight points round it at 0.7 of its radius
  const shade = (d) => (d >= rp ? 1 : d > ru ? 0.0015 + 0.9985 * ((d - ru) / (rp - ru)) ** 1.2 : 0.0004 + 0.0011 * (d / ru) ** 2);
  let light = shade(s), red = s < ru ? 1 : 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 2 * Math.PI;
    const d = Math.hypot(s + 0.7 * rm * Math.cos(a), 0.7 * rm * Math.sin(a));
    light += shade(d);
    red += d < ru ? 1 : 0;
  }
  return {
    s, ru, rp, rm, umbral: (ru + rm - s) / (2 * rm), penumbral: (rp + rm - s) / (2 * rm), light: light / 9, red: red / 9,
    total: s + rm <= ru, shadow: { ra: ra0, dec: dec0 }, moon: { ra: B.moonG.ra, dec: B.moonG.dec },
  };
}

/** The darkness (0..1) an eclipsed sun's light brings: none at half, a little at 99 %, all of it in totality (the eye's scale is the log's). */
export function eclipseDark(light) {
  if (!(light < 1)) return 0;
  return Math.min(1, Math.max(0, -Math.log10(Math.max(light, 1e-6)) / 4.2)) ** 1.4;
}
/** The sun's elevation (°) the sky looks like in an eclipse: deep twilight in totality (ECLIPSE_DUSK). */
export const ECLIPSE_DUSK = -10;

/** The scene direction (unit, towards the body) of an azimuth and elevation (°). */
export function direction(azimuth, elevation) {
  const c = cos(elevation);
  return [c * sin(azimuth), sin(elevation), -c * cos(azimuth)];
}
/** Azimuth and elevation (°) of a scene direction. */
export function toAzEl([x, y, z]) {
  const r = Math.hypot(x, y, z) || 1;
  return { azimuth: norm360(Math.atan2(x, -z) / RAD), elevation: Math.asin(y / r) / RAD };
}

/**
 * The times (local clock hours) the sun's centre crosses an elevation going up and coming
 * down that day: null when it does not (above it all day, or below it all day).
 */
function crossings(W, h0) {
  const f = (t) => sunPosition(W, t).trueElevation - h0;
  let up = null;
  let down = null;
  const step = 0.25;
  let a = 0;
  let fa = f(a);
  for (let b = step; b <= 24 + 1e-9; b += step) {
    const fb = f(b);
    if ((fa < 0) !== (fb < 0)) {
      let lo = a;
      let hi = b;
      let flo = fa;
      for (let k = 0; k < 30; k++) {
        const m = (lo + hi) / 2;
        const fm = f(m);
        if ((fm < 0) === (flo < 0)) {
          lo = m;
          flo = fm;
        } else hi = m;
      }
      if (fa < 0) up ??= (lo + hi) / 2;
      else down = (lo + hi) / 2;
    }
    a = b;
    fa = fb;
  }
  return [up, down];
}

/**
 * Sunrise and sunset (the sun's upper edge on the horizon, refraction included: -0.833°),
 * and the civil (-6°), nautical (-12°) and astronomical (-18°) dawns and dusks, in local
 * clock hours (null: it does not happen that day: the midnight sun, the polar night).
 */
export function sunTimes(W = {}) {
  const [sunrise, sunset] = crossings(W, -0.833);
  const [civilDawn, civilDusk] = crossings(W, -6);
  const [nauticalDawn, nauticalDusk] = crossings(W, -12);
  const [astroDawn, astroDusk] = crossings(W, -18);
  return { sunrise, sunset, civilDawn, civilDusk, nauticalDawn, nauticalDusk, astroDawn, astroDusk };
}

/**
 * The sunlight on level ground under a clear sky (W/m², direct and diffuse) with the sun at
 * an elevation (°): Haurwitz's model, 1098·cos z·e^(-0.057/cos z). ~910 W/m² at 62° (a
 * midsummer noon at 51° N), ~620 at the equinox, ~240 midwinter, nothing below the horizon.
 */
export function irradiance(elevation) {
  const c = sin(elevation);
  if (c <= 0.005) return 0;
  return 1098 * c * Math.exp(-0.057 / c);
}

/** What part of the day it is from the sun's elevation (°). */
export function phaseOfDay(el) {
  if (el >= 6) return 'day';
  if (el >= -0.833) return 'golden hour';
  if (el >= -6) return 'civil twilight';
  if (el >= -12) return 'nautical twilight';
  if (el >= -18) return 'astronomical twilight';
  return 'night';
}

/**
 * The moment the clock shows, `elapsed` simulated seconds after the settings' start (when it
 * runs): { day, year, time }. The days and years roll over.
 */
export function clockAt(W = {}, elapsed = 0) {
  let year = num(W.year, SKY_DEFAULTS.year);
  let day = dayOf(W);
  let time = num(W.time, SKY_DEFAULTS.time);
  if (W.clock === 'running' && elapsed > 0) {
    time += (elapsed * Math.max(0, num(W.timeSpeed, SKY_DEFAULTS.timeSpeed))) / 3600;
    const whole = Math.floor(time / 24);
    time -= whole * 24;
    day += whole;
    while (day > daysIn(year)) day -= daysIn(year++);
  }
  return { day, year, time };
}

/**
 * The sun and the moon for the settings: everything the sky, its light and the read-outs need.
 * night 0 (day) .. 1 (the sun 18° under): how dark it is.
 */
export function skyState(W = {}) {
  const B = bodies(W);
  const sun = sunPosition(W, W.time, B);
  const moon = moonPosition(W, W.time, B);
  // the eclipses of the moment (null: none): the sun's light cut, the sky's darkness with it
  // (skyEl: the sun's elevation the sky and its light look like); the moon's light dimmed
  const solar = sun.trueElevation > -1 ? solarEclipse(B) : null;
  const lunar = lunarEclipse(B);
  const sunLight = solar ? solar.light : 1;
  const dark = solar ? eclipseDark(sunLight) : 0;
  const skyEl = sun.elevation > ECLIPSE_DUSK ? sun.elevation + (ECLIPSE_DUSK - sun.elevation) * dark : sun.elevation;
  moon.light = moon.illumination * (lunar ? lunar.light : 1);
  const night = Math.max(0, Math.min(1, (0.5 - skyEl) / 18.5));
  // the aurora (sim/aurora.js): by the place and the sun's activity, seen only in the dark
  const solarHour = num(W.time, SKY_DEFAULTS.time) - num(W.utcOffset, 0) + B.lon / 15;
  const A = auroraAt({ latitude: B.lat, longitude: B.lon, kp: num(W.kp, SKY_DEFAULTS.kp), solarHour: ((solarHour % 24) + 24) % 24 });
  const aurora = { ...A, strength: A.strength * Math.max(0, Math.min(1, (-6 - skyEl) / 8)), dir: direction(A.azimuth, Math.max(2, Math.min(60, A.base + 8))) };
  return { sun, moon, night, phase: phaseOfDay(sun.elevation), skyEl, sunLight, eclipse: { solar, lunar }, aurora, lat: B.lat, lst: B.lst, jd: B.jd, T: B.T };
}

/**
 * The day and time (at a latitude) that put the sun nearest a direction (the scenes' old fixed
 * `view.sun`): searched over the days `days` (default the whole year) and the times of day.
 * Returns { day, time, error (° off) }.
 */
export function clockFor(dir, { latitude = SKY_DEFAULTS.latitude, longitude = 0, utcOffset = 0, year = SKY_DEFAULTS.year, days = null } = {}) {
  const want = toAzEl(dir);
  const w = direction(want.azimuth, want.elevation);
  let best = { day: 172, time: 12, error: 180 };
  const list = days ?? Array.from({ length: 365 }, (_, k) => k + 1);
  const angle = (d) => Math.acos(Math.max(-1, Math.min(1, d[0] * w[0] + d[1] * w[1] + d[2] * w[2]))) / RAD;
  for (const day of list) {
    for (let time = 0; time < 24; time += 0.25) {
      const e = angle(sunPosition({ latitude, longitude, utcOffset, year, day }, time).dir);
      if (e < best.error) best = { day, time, error: e };
    }
  }
  // refine the time to the minute
  for (let time = best.time - 0.25; time <= best.time + 0.25; time += 1 / 60) {
    const e = angle(sunPosition({ latitude, longitude, utcOffset, year, day: best.day }, time).dir);
    if (e < best.error) best = { ...best, time: Math.round(time * 60) / 60, error: e };
  }
  return best;
}

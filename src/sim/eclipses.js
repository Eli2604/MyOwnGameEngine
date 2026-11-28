/**
 * Finding the eclipses (pure: no three.js): from the sun's and the moon's own positions
 * (sim/sky.js, Meeus 25 and 47), not a table. The new and full moons are found one after another;
 * at each, if the moon is near enough its node (|β| < 1.6°), the eclipse is looked for:
 *
 *  - solar, seen from a place: the moon's disc over the sun's from there (topocentric), with the
 *    sun above the horizon; the time of its greatest magnitude;
 *  - solar, anywhere (`here: false`): where the moon's shadow's axis meets the Earth at its
 *    closest to the Earth's centre: the place of greatest eclipse (its latitude and longitude),
 *    total or annular by the umbra's cone there;
 *  - lunar: the moon's centre nearest the Earth's shadow's (geocentric: the same for everyone who
 *    has the moon up); seen from a place when the moon is above the horizon then.
 *
 *   nextEclipse(W, { kind: 'solar' | 'lunar', total, here, years }) -> { kind, type ('partial',
 *     'total', 'annular', 'penumbral'), magnitude, jd (UT), year, day, time (the clock's, at the
 *     place's utcOffset, or at the found place's own), latitude, longitude, utcOffset } | null
 */
import { bodies, solarEclipse, lunarEclipse, moonGeocentric, sunApparent, nutation, siderealTime, julian, dayOf, fromJulian, deltaT, EARTH_R, SUN_R, MOON_R, AU } from './sky.js';

const RAD = Math.PI / 180;
const norm180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const num = (v, d) => (Number.isFinite(v) ? v : d);

const Tof = (jd) => (jd + deltaT(fromJulian(jd).year) / 86400 - 2451545) / 36525;
/** The moon's elongation in longitude from the sun (°) at jd (UT). */
function elongation(jd) {
  const T = Tof(jd);
  const n = nutation(T);
  return moonGeocentric(T, n).lam - sunApparent(T, n).lam;
}
/** The first moment after jd (UT) the moon's longitude is the sun's + target (0 new, 180 full). */
export function nextSyzygy(jd, target) {
  const past = (((elongation(jd) - target) % 360) + 360) % 360;
  let t = jd + (360 - past) / 12.19;
  for (let k = 0; k < 8; k++) t -= norm180(elongation(t) - target) / 12.19;
  return t <= jd + 1e-3 ? nextSyzygy(jd + 1, target) : t;
}

/** The weather settings for a moment jd (UT) on a clock utcOffset hours ahead. */
function settingsAt(W, jd, extra = {}) {
  const tz = num(extra.utcOffset ?? W.utcOffset, 0);
  const c = fromJulian(jd + tz / 24);
  return { ...W, ...extra, year: c.year, day: c.day, time: c.hours };
}

/** The best of f over [a, b] (golden section; f unimodal near its top). */
function golden(f, a, b, it = 40) {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  for (let k = 0; k < it; k++) {
    if (fc > fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

/** The sun and the moon (geocentric, km, equatorial of date) and the sidereal time at jd (UT). */
function vectors(jd) {
  const T = Tof(jd);
  const n = nutation(T);
  const s = sunApparent(T, n), m = moonGeocentric(T, n);
  const v = (ra, dec, r) => [r * Math.cos(dec * RAD) * Math.cos(ra * RAD), r * Math.cos(dec * RAD) * Math.sin(ra * RAD), r * Math.sin(dec * RAD)];
  return { S: v(s.ra, s.dec, s.R * AU), M: v(m.ra, m.dec, m.dist), gst: siderealTime(jd, n) };
}
/**
 * The moon's shadow at jd: its axis's closest distance to the Earth's centre (km), and where it
 * meets the ground (latitude, longitude °; null when it misses) with the umbra's radius there (km:
 * > 0 total, < 0 annular).
 */
export function shadowAxis(jd) {
  const { S, M, gst } = vectors(jd);
  const u = [M[0] - S[0], M[1] - S[1], M[2] - S[2]];
  const L = Math.hypot(...u);
  u[0] /= L, u[1] /= L, u[2] /= L;
  const t = -(M[0] * u[0] + M[1] * u[1] + M[2] * u[2]);
  const P = [M[0] + u[0] * t, M[1] + u[1] * t, M[2] + u[2] * t];
  const D = Math.hypot(...P);
  if (D >= EARTH_R) return { D, hit: null };
  const back = Math.sqrt(EARTH_R * EARTH_R - D * D);
  const H = [P[0] - u[0] * back, P[1] - u[1] * back, P[2] - u[2] * back];
  const ra = Math.atan2(H[1], H[0]) / RAD;
  const dec = Math.asin(H[2] / EARTH_R) / RAD;
  // (geodetic from geocentric latitude)
  const lat = Math.atan(Math.tan(dec * RAD) / 0.99330562) / RAD;
  const lon = norm180(ra - gst);
  const d = t - back; // the moon to the ground along the axis
  const vertex = (L * MOON_R) / (SUN_R - MOON_R); // the umbra's cone's length behind the moon
  return { D, hit: { latitude: lat, longitude: lon }, umbra: MOON_R * (1 - d / vertex) };
}

/** The solar eclipse round a new moon at jd0 seen from the place of W: its greatest, or null. */
function solarHere(W, jd0) {
  const at = (jd) => {
    const B = bodies(settingsAt(W, jd, { utcOffset: 0 }));
    const up = Math.asin(Math.sin(B.lat * RAD) * Math.sin(B.sunT.dec * RAD) + Math.cos(B.lat * RAD) * Math.cos(B.sunT.dec * RAD) * Math.cos((B.lst - B.sunT.ra) * RAD)) / RAD;
    if (up < -0.5) return null;
    return solarEclipse(B);
  };
  let best = null, bj = 0;
  for (let jd = jd0 - 0.25; jd <= jd0 + 0.25; jd += 3 / 1440) {
    const e = at(jd);
    if (e && (!best || e.magnitude > best.magnitude)) (best = e), (bj = jd);
  }
  if (!best) return null;
  const jd = golden((j) => at(j)?.magnitude ?? -1, bj - 3 / 1440, bj + 3 / 1440, 30);
  const e = at(jd) ?? best;
  return { jd, magnitude: e.magnitude, type: e.total ? 'total' : e.annular ? 'annular' : 'partial' };
}

/** The solar eclipse round a new moon at jd0 anywhere on the Earth: the place of greatest eclipse, or null. */
function solarAnywhere(jd0) {
  const jd = golden((j) => -shadowAxis(j).D, jd0 - 0.25, jd0 + 0.25, 50);
  const A = shadowAxis(jd);
  // (the penumbra reaches ~3500 km round the axis: a partial eclipse when the axis passes that close)
  if (A.D > EARTH_R + 3500) return null;
  if (!A.hit) return { jd, type: 'partial', magnitude: 0.5, latitude: null, longitude: null };
  return { jd, type: A.umbra > 0 ? 'total' : 'annular', magnitude: 1, latitude: A.hit.latitude, longitude: A.hit.longitude };
}

/** The lunar eclipse round a full moon at jd0 (geocentric): its greatest, or null. */
function lunarAt(jd0) {
  const at = (jd) => lunarEclipse(bodies({ latitude: 0, longitude: 0, utcOffset: 0, ...settingsAt({}, jd, { utcOffset: 0 }) }));
  const jd = golden((j) => at(j)?.penumbral ?? -1 - Math.abs(j - jd0), jd0 - 0.25, jd0 + 0.25, 40);
  const e = at(jd);
  if (!e) return null;
  return { jd, umbral: e.umbral, penumbral: e.penumbral, type: e.total ? 'total' : e.umbral > 0 ? 'partial' : 'penumbral', magnitude: e.umbral > 0 ? e.umbral : e.penumbral };
}

/** The moon's elevation (°, geometric, from the place) at jd. */
function moonUp(W, jd) {
  const B = bodies(settingsAt(W, jd, { utcOffset: 0 }));
  return Math.asin(Math.sin(B.lat * RAD) * Math.sin(B.moonT.dec * RAD) + Math.cos(B.lat * RAD) * Math.cos(B.moonT.dec * RAD) * Math.cos((B.lst - B.moonT.ra) * RAD)) / RAD;
}

export function nextEclipse(W = {}, { kind = 'solar', total = false, here = true, years = 40, penumbral = false } = {}) {
  const tz = num(W.utcOffset, 0);
  let jd = julian(num(W.year, 2026), dayOf(W), num(W.time, 12) - tz) + 1 / 24;
  const end = jd + years * 365.25;
  while (jd < end) {
    const t = nextSyzygy(jd, kind === 'solar' ? 0 : 180);
    jd = t + 1;
    const T = Tof(t);
    if (Math.abs(moonGeocentric(T).beta) > 1.6) continue;
    let found = null, extra = {};
    if (kind === 'solar') {
      if (here) {
        found = solarHere(W, t);
        if (found && total && found.type !== 'total') found = null;
      } else {
        found = solarAnywhere(t);
        if (found && total && found.type !== 'total') found = null;
        if (found?.latitude != null) extra = { latitude: Math.round(found.latitude * 100) / 100, longitude: Math.round(found.longitude * 100) / 100, utcOffset: Math.round(found.longitude / 15) };
        else if (found && !here) found = null;
        // at the place of greatest eclipse: its own greatest from there
        if (found) {
          const local = solarHere({ ...W, ...extra }, found.jd);
          if (local) found = { ...found, jd: local.jd, magnitude: local.magnitude, type: local.type };
        }
      }
    } else {
      found = lunarAt(t);
      if (found && !penumbral && found.type === 'penumbral') found = null;
      if (found && total && found.type !== 'total') found = null;
      if (found && here && moonUp(W, found.jd) < 3) {
        // (its greatest under the horizon here: the nearest hour of it with the moon up, if any)
        let alt = null;
        for (const dt of [0.5, -0.5, 1, -1, 1.5, -1.5]) if (moonUp(W, found.jd + dt / 24) >= 3) {
          alt = found.jd + dt / 24;
          break;
        }
        if (alt == null) found = null;
        else found = { ...found, jd: alt };
      }
    }
    if (!found) continue;
    return { kind, ...found, ...settingsAt(W, found.jd, extra), latitude: extra.latitude ?? W.latitude, longitude: extra.longitude ?? W.longitude, utcOffset: extra.utcOffset ?? tz };
  }
  return null;
}

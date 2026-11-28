/**
 * The northern and southern lights (pure: no three.js). Where the aurora stands for a place and
 * the sun's activity (the planetary Kp index, 0 quiet .. 9 a great storm):
 *
 *  - the place's geomagnetic latitude (the dipole's pole, GEOMAG_POLE);
 *  - the auroral oval: its equatorward edge at magnetic midnight (ovalEdge: ~66.5° at Kp 0, ~48°
 *    at Kp 9, as NOAA's oval charts have it), its width; strongest round magnetic midnight;
 *  - seen from under it: overhead, curtains all across the sky; from nearer the equator: low over
 *    the poleward horizon, the arcs at 100–250 km up (higher for the red), their elevation from the
 *    ground distance over the Earth's curve, out of sight beyond ~1800 km (the tops' red last);
 *    from inside the polar cap (poleward of the oval): fainter, toward the equator.
 *
 *   auroraAt({ latitude, longitude, kp, solarHour }) -> { strength 0..1 (how much is seen),
 *     maglat, edge (°), distance (km to the arcs' foot), base, top (° their elevations), azimuth
 *     (° from north the arcs lie toward), overhead 0..1, red 0..1 (the share of the 630 nm red) }
 */
export const GEOMAG_POLE = { lat: 80.8, lon: -72.7 }; // the dipole's north pole (IGRF, 2025)
export const AURORA_H = { base: 105, top: 250, red: 320 }; // km: the arcs' lower edge, the green's top, the red's
const R_EARTH = 6371;
const RAD = Math.PI / 180;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** The geomagnetic latitude (°) of a place: its angle from the dipole's equator (negative in the south). */
export function geomagneticLatitude(lat, lon) {
  const p = GEOMAG_POLE;
  const s = Math.sin(lat * RAD) * Math.sin(p.lat * RAD) + Math.cos(lat * RAD) * Math.cos(p.lat * RAD) * Math.cos((lon - p.lon) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

/** The oval's equatorward edge at magnetic midnight (geomagnetic latitude °) for a Kp. */
export function ovalEdge(kp) {
  return 66.5 - 2.05 * Math.max(0, Math.min(9, kp));
}

/** The bearing (° from north, clockwise) from a place to another along the great circle. */
function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return ((Math.atan2(y, x) / RAD) % 360 + 360) % 360;
}

/** The elevation (°) of a point h km up, d km away over the ground (the Earth's curve). */
export function arcElevation(h, d) {
  if (d < 1) return 90;
  return Math.atan2(h - (d * d) / (2 * R_EARTH), d) / RAD;
}

export function auroraAt({ latitude = 51.5, longitude = 0, kp = 2, solarHour = 0 } = {}) {
  const maglat = geomagneticLatitude(latitude, longitude);
  const m = Math.abs(maglat);
  const k = Math.max(0, Math.min(9, kp));
  const edge = ovalEdge(k);
  const pole = edge + 9 + 1.6 * k; // (the oval widens as it spreads in a storm)
  // the arcs lie toward the pole of the place's own hemisphere (inside the polar cap: toward the equator)
  const south = maglat < 0;
  const toPole = bearing(latitude, longitude, south ? -GEOMAG_POLE.lat : GEOMAG_POLE.lat, south ? GEOMAG_POLE.lon + 180 : GEOMAG_POLE.lon);
  let distance = 0, azimuth = toPole, overhead = 0, cap = 1;
  if (m < edge) distance = (edge - m) * 111.2;
  else if (m <= pole) overhead = 1 - Math.min(1, Math.abs(m - (edge + pole) / 2) / ((pole - edge) / 2)) * 0.5;
  else {
    distance = (m - pole) * 111.2;
    azimuth = (toPole + 180) % 360;
    cap = 0.55;
  }
  const base = arcElevation(AURORA_H.base, distance);
  const top = arcElevation(AURORA_H.red + 8 * k, distance);
  // how bright: more with the activity, most round magnetic midnight (~local midnight)
  const intensity = clamp01(0.2 + 0.09 * k);
  const mlt = 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(((solarHour - 23.5) / 24) * 2 * Math.PI));
  // what of it is above the horizon: the whole curtain, only its tops, nothing
  const seen = clamp01(top / 6) * (0.15 + 0.85 * clamp01((base + 2) / 10));
  // (and dimmed by the air it is seen through low down: 0.25 magnitudes an air mass)
  const mid = Math.max(0.5, (Math.max(0, base) + Math.min(90, top)) / 2);
  const airmass = 1 / (Math.sin(mid * RAD) + 0.50572 * (mid + 6.07995) ** -1.6364);
  const ext = 10 ** (-0.1 * (airmass - 1));
  const strength = clamp01(intensity * mlt * seen * ext * cap);
  const red = clamp01(0.18 + 0.45 * (k / 9) + 0.5 * (1 - clamp01((base + 2) / 10)));
  return { strength, maglat, edge, distance, base, top, azimuth, overhead, red, kp: k };
}

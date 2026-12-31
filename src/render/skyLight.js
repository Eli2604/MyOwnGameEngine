import * as THREE from 'three';
import RULES from '../files/rules/skyLight.json' with { type: 'json' };
import { sunColor } from './sky.js';

/**
 * The sky's light by the sun's and the moon's height (FEAT-492, WP-PAGESCENES2): one rule for the world's view
 * (render/view.js applySky) and the clouds page (test/pages/clouds.html), which had a copy of it. Its numbers
 * src/files/rules/skyLight.json.
 *
 *   skyLight(S, { light, nightHemi })  S: sim/sky.js skyState (its sun, moon, skyEl and sunLight in an eclipse);
 *                                      light the scene's light (1: as it is), nightHemi the sky's light by night
 *     → { el, elSky, ecl, night, useMoon, dayF, sunUp, sunK, moonK,
 *         sunF       the sun's (by night the moon's or the night sky's) share of its full strength
 *         cloudK     the clouds' light (above the weather: the sun's, by night the moon's or the night sky's)
 *         cloudWarm  the clouds' horizon warmth (render/clouds.js setCloudLight's last)
 *         hemi }     the sky's light (nightHemi by night .. its day's by day)
 *   skyLightDir(S)          where the light comes from (the sun, the moon, the night sky)
 *   skyLightColor(L, out)   the sun's colour by its height, by night the moonlight's
 *   NIGHT_SKY_K             the night sky's own light, as a moonlight's share
 */
export const SKY_LIGHT = RULES;
export const NIGHT_SKY_K = RULES.nightSky;
const MOON_LIGHT = new THREE.Color(RULES.nightColor);
const smooth = ([a, b], x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function skyLight(S, { light = 1, nightHemi = 0 } = {}) {
  const R = RULES, SU = R.sun, MO = R.moon, CL = R.clouds;
  const el = S.sun.elevation;
  // (in an eclipse of the sun the sky and its light are those of the sun at S.skyEl; the sun's own light cut to what
  // comes past the moon, S.sunLight)
  const elSky = S.skyEl ?? el;
  const ecl = S.sunLight ?? 1;
  const dayF = smooth(R.day, elSky);
  // the sunlight: fading in and out at the horizon, stronger the higher it stands
  const sunUp = smooth(SU.up, el);
  const sunK = sunUp * (SU.min + SU.span * Math.min(SU.cap, Math.sqrt(Math.max(0, Math.sin((el * Math.PI) / 180)) / Math.sin((SU.fullEl * Math.PI) / 180)))) * ecl;
  // the moonlight: by its phase, when it is up and the sun is down (dimmed in the Earth's shadow)
  const moonK = MO.k * (S.moon.light ?? S.moon.illumination) * smooth(MO.up, S.moon.elevation) * (1 - sunUp);
  const night = el <= MO.nightEl;
  const useMoon = night && S.moon.elevation >= MO.useEl;
  // (by night never less than the night sky's own light: a moonless night was pitch black on the ground)
  const sunF = night ? Math.max(useMoon ? moonK : 0, NIGHT_SKY_K) : sunK;
  // (up there the sun still shines when it has all but set on the ground)
  const floor = NIGHT_SKY_K * CL.nightShare;
  const cloudK = night ? Math.max(useMoon ? moonK : 0, floor) : Math.max(CL.sunK * Math.max(sunK, CL.twilight * smooth(CL.twilightUp, el) * ecl), floor);
  const cloudWarm = night ? 0 : 1 - smooth(CL.horizon, el);
  const hemi = nightHemi + (R.hemi.day + R.hemi.light * light - nightHemi) * dayF;
  return { el, elSky, ecl, night, useMoon, dayF, sunUp, sunK, moonK, sunF, cloudK, cloudWarm, hemi };
}

/** Where the light comes from: the sun (never quite on the horizon), by night the moon when it is up, else the night sky's from high up. */
export function skyLightDir(S) {
  const MO = RULES.moon;
  if (S.sun.elevation <= MO.nightEl && S.moon.elevation < MO.useEl) return RULES.nightDir;
  return S.sun.elevation > MO.nightEl ? [S.sun.dir[0], Math.max(RULES.sunMinY, S.sun.dir[1]), S.sun.dir[2]] : S.moon.dir;
}

/** The light's colour: the sun's by its height, by night the moonlight's. */
export const skyLightColor = (L, out = new THREE.Color()) => (L.night ? out.copy(MOON_LIGHT) : sunColor(L.el, out));

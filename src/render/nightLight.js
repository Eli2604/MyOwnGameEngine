import { skyLightOf, LIGHT } from '../ai/perception.js';

/**
 * The night as the renderer lights it, from the same light the agents see by (ai/perception.js
 * skyLightOf: the moon by its phase and height, the stars, both under the cloud cover), so a night
 * the guards find dark is a dark one on the screen too, and a moonlit one is lighter. Pure (no three.js).
 *
 * A night is not drawn black: the eye adapts. The sky's own light (the hemisphere's) follows the
 * night's light raised to a low power (NIGHT.adapt: a moonless night is ~1/9 of a full moon's, the
 * eye sees it as about half as bright); the exposure opens further the darker it is, within bounds
 * (NIGHT.expoMin .. expoMax); a town's glow comes back down off the clouds (the more cloud, the more
 * of it: warm, sodium and the windows), and lights the ground a little.
 *
 *   nightLook({ moonIllumination, moonDir, cover, city, aurora })
 *     -> { sky (perception's light, 0..1), k (0..1: how light the night looks), hemi (the sky's
 *        light, × its colour), glow (0..1 the town's glow on the clouds), exposure }
 */
export const NIGHT = { adapt: 0.38, hemiMin: 0.3, hemiSpan: 0.5, expoMin: 1.9, expoSpan: 0.7, expoMax: 2.8, city: 0.25 };

/** A full moon high in a clear sky (perception's light): the brightest night. */
export const FULL_MOON = LIGHT.moon + LIGHT.stars;

export function nightLook({ moonIllumination = 0, moonDir = [0, -1, 0], cover = 0, city = 0, aurora = 0 } = {}) {
  const sky = skyLightOf({ night: 1, moonDir, moonIllumination, aurora }, cover);
  const k = Math.min(1, Math.max(0, sky / FULL_MOON)) ** NIGHT.adapt;
  const c = Math.max(0, Math.min(1, cover));
  const glow = Math.max(0, Math.min(1, city)) * (0.35 + 0.65 * c);
  const hemi = NIGHT.hemiMin + NIGHT.hemiSpan * k + NIGHT.city * glow;
  const exposure = Math.min(NIGHT.expoMax, NIGHT.expoMin + NIGHT.expoSpan * (1 - k));
  return { sky, k, hemi, glow, exposure };
}

/** The exposure between day (1) and night (its own) by dayF (1 day .. 0 night). */
export function exposureAt(dayF, night) {
  const d = Math.max(0, Math.min(1, dayF));
  return 1 + ((night?.exposure ?? NIGHT.expoMin) - 1) * (1 - d);
}

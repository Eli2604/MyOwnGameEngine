/**
 * A lightning flash's light, capped (pure: no three.js). It was the sky's light raised fivefold
 * and a point light of a blast's strength over the strike: figures and a ship's sails went to pure
 * white, the night's wide exposure clipping all of it. Now it is a short flicker of directional
 * light (from where the bolt is: the sun's own light lent to it for the moment, so it casts the
 * shadows) no brighter on a lit face than a clear noon and a quarter, whatever the exposure: by
 * night, the eye wide open, it is given that much less; a little of it comes from all round (the
 * clouds lit up); the sky itself brightens a little, the clouds glow from inside (render/clouds.js).
 *
 *   FLASH.cap      the most a flash's direct light may be × the exposure (a noon sun: 2.4)
 *   FLASH.fill     the most its light from all round (the hemisphere's) × the exposure
 *   FLASH.sky      the most the sky's own colour is lifted toward the flash's (× 1 / exposure)
 *   flashEnvelope(t, len)   its strength 0..1 at t s into a flash len s long: two or three strokes
 *   flashLight(k, now)      the light for a strength k: now { exposure, sun, hemi } (the sun's and
 *                           the hemisphere's intensity without it) -> { sun, hemi, sky, cloud }
 */
export const FLASH = { cap: 3, fill: 0.5, sky: 0.1, cloud: 2.4 };

/** The flash's strength (0..1) t seconds in: a stroke, a gap, a second stroke dying away. */
export function flashEnvelope(t, len) {
  if (!(t >= 0) || !(len > 0) || t >= len) return 0;
  const u = t / len;
  if (u < 0.35) return 1 - 0.4 * (u / 0.35);
  if (u < 0.6) return 0.08; // (between the strokes: the channel still glowing)
  return 0.85 * (1 - (u - 0.6) / 0.4);
}

/**
 * The light of a flash of strength k (0..1) over the light there is: the directional light's
 * intensity (never less than now, never over the cap), the hemisphere's, how far the sky's
 * colour goes toward the flash's, and the glow inside the clouds.
 */
export function flashLight(k, { exposure = 1, sun = 0, hemi = 0 } = {}) {
  const K = Math.max(0, Math.min(1, k));
  const e = Math.max(0.05, exposure);
  return {
    sun: Math.max(sun, Math.min(FLASH.cap / e, sun + (K * FLASH.cap) / e)),
    hemi: hemi + (K * FLASH.fill) / e,
    sky: (K * FLASH.sky) / e,
    cloud: (K * FLASH.cloud) / e,
  };
}

/**
 * The exposure a flash is capped by: the renderer's tone mapping's, and through a world camera
 * (src/cinema) its own exposure gain on top (cinePost FINAL gainExp: the frame lifted again after
 * the tone mapping; by night ×2.5 in the intro). Only ever raised by it.
 */
export function flashExposure(toneExposure = 1, cineGain = 1) {
  const g = Number.isFinite(cineGain) ? Math.max(1, cineGain) : 1;
  return Math.max(0.05, toneExposure) * g;
}

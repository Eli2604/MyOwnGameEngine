/**
 * The fire's look against the scene (PLAN3 DY), shared by render/flames.js and render/particles.js.
 */
/** Flames thin out beyond `near` m (as it counts on the screen: render/lod.js), to `min` of the particles. */
export const FLAME_LOD = { near: 12, min: 0.2 };
/** How bright a deep fire's flames get at most: × their colour (where many overlap). */
export const FLAME_SAT = 4;
/**
 * A flame particle no wider than this (m): on a coarse air grid (the spell hall's 0.5 m cells) a
 * cell's particle was a metre across, a burning dummy's flames a 3 m ball with no tongue in it; past
 * it, more and smaller particles (their count × size² kept: as much flame, as bright).
 */
export const FLAME_MAX_SIZE = 0.4;
/** A flame's base size for its cell (ah, its flame fl) and how many times the particles it takes. */
export function flameSize(ah, fl) {
  const s = ah * (1.0 + fl * 1.1);
  if (s <= FLAME_MAX_SIZE) return [s, 1];
  return [FLAME_MAX_SIZE, (s / FLAME_MAX_SIZE) ** 2];
}

/**
 * The scene's light and what self-lit things look like against it (the eye's adaptation). The
 * view keeps its exposure at 1 by day and opens it by night (render/nightLight.js), but a flame's
 * own light is the same at noon as at midnight: a fire's HDR value, right against the night, sat
 * a few times over a sunlit white wall by day and every flame of it came out white, its glow over
 * the frame (the spell hall's burning dummy: a white ball). And the smoke and mist were lit at a
 * fixed 1 (as white as a lamp's shade), brighter than any white thing in the sun: a ward's wall of
 * mist an overexposed white mass. Now:
 *   sceneWhite(sun, hemi)        the radiance of a white wall in the scene's light (sun + sky, /π)
 *   flameAdapt(white, exposure)  the flames' gain: 1 where the scene is as dark as a night (the look
 *                                as it was), less the brighter the scene (by day ~0.4: orange flames)
 *   SMOKE_LIT                    smoke and mist lit as a matt thing is: this × sceneWhite (a mist in the
 *                                sun a light grey, at night as dark as the night, but for the fire's glow)
 */
export const FLAME_ADAPT = 0.42;
export const SMOKE_LIT = 0.58;
export const sceneWhite = (sunI, hemiI) => (Math.max(0, sunI) + Math.max(0, hemiI)) / Math.PI;
export const flameAdapt = (white, exposure = 1) => Math.min(1, FLAME_ADAPT / Math.max(1e-3, white * exposure));


/**
 * The hand-made flames (a torch's and a candle's teardrop, the church's candles, the great hall's jester,
 * the fire bolt's core, the phoenix's glow) by the same rule as the particles (PLAN3 EB): their colour ×
 * the flames' gain against the scene's light. Each one's material registered once with its colour at
 * night (adaptFlame); the view sets the gain each frame (setFlameGain: render/view.js, flameK).
 */
export const FLAME_GAIN = { k: 1 };
const ADAPTED = new Set();
export function adaptFlame(material, base = null) {
  if (!material?.color) return material;
  material.userData.flameBase = base ?? material.color.clone();
  ADAPTED.add(material);
  material.color.copy(material.userData.flameBase).multiplyScalar(FLAME_GAIN.k);
  material.addEventListener?.('dispose', () => ADAPTED.delete(material));
  return material;
}
export function setFlameGain(k) {
  if (!(k >= 0)) k = 1;
  const changed = Math.abs(k - FLAME_GAIN.k) > 1e-4;
  FLAME_GAIN.k = k;
  if (changed) for (const m of ADAPTED) m.color.copy(m.userData.flameBase).multiplyScalar(k);
  return ADAPTED.size;
}

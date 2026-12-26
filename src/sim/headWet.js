/**
 * Wet hair, beard and skin in the head simulation (FEAT-360, WP-FACELAB; the user, 2026-12-25: "add it to the head simulation
 * in the editor, and showcase (and for animal fur one too)"): the face test's wetness (rig/faceTest.js, faces.html) and an
 * animal's in the Rig's Groom tab (rig/groomPanel.js), drying over time by the scenes' own model. Its numbers:
 * src/files/rules/faceTest.json `wet`. Pure (no three.js).
 *
 * A man: his body weather (sim/bodyWeather.js createBodyWeather) with its wet channel set on the head's regions (`wet.regions`:
 * the head, the neck: the hair, the beard and the face's skin read them, operator/bodyWeatherFig.js applyBodyWeather,
 * operator/hairGroom.js: darker, clumped, hanging, the wet highlight; the hair cards' and the fur's gloss capped as their
 * own rules have it); drying by stepBodyWeather in `wet.env`'s air.
 * An animal: one wet value on its fur (render/furGroom.js creatureWeather), drying at `wet.creature.dry` × the same air's rate.
 *
 *   WET_TEST                       the rules
 *   wetHead(st, v, R)              → st: the head's regions' wet set to v (0..1), its version stepped
 *   headWetOf(st, R)               → the head's wet now (the most of its regions)
 *   dryHead(st, dt, R)             → the head's wet after dt s of drying (st stepped)
 *   dryFur(w, dt, R)               → an animal's fur's wet after dt s of drying
 */
import FACE_TEST from '../files/rules/faceTest.json' with { type: 'json' };
import { BW_REGIONS, stepBodyWeather, dryRate } from './bodyWeather.js';

export const WET_TEST = FACE_TEST.wet;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const regionsOf = (R) => R.regions.map((r) => BW_REGIONS.indexOf(r)).filter((i) => i >= 0);
/** The air it dries in, as stepBodyWeather takes it (no rain, no snow, standing). */
const envOf = (R) => ({ T: R.env.T, RH: R.env.RH, sun: R.env.sun, rain: 0, snow: 0, wind: [R.env.wind ?? 0, 0], gust: 0, open: 1, water: 0, puddle: 0, snowDepth: 0, ground: null });
const STAND = { speed: 0, stance: 'stand', yaw: 0 };

/** The head's regions' wet set to v (0..1). */
export function wetHead(st, v, R = WET_TEST) {
  const w = clamp01(+v || 0);
  for (const i of regionsOf(R)) st.m[i * 4] = w;
  st.version = (st.version ?? 0) + 1;
  return st;
}
/** The head's wet now (the most of its regions). */
export function headWetOf(st, R = WET_TEST) {
  let w = 0;
  for (const i of regionsOf(R)) w = Math.max(w, st.m[i * 4]);
  return w;
}
/** dt s of drying in the rules' air (the scenes' model: the head dries faster than boots, the hair with it). → the head's wet. */
export function dryHead(st, dt, R = WET_TEST) {
  if (dt > 0) stepBodyWeather(st, envOf(R), STAND, dt);
  return headWetOf(st, R);
}
/** An animal's fur's wet after dt s of drying (its coat's one value). */
export function dryFur(w, dt, R = WET_TEST) {
  return clamp01((+w || 0) - Math.max(0, dt) * dryRate(envOf(R)) * (R.creature?.dry ?? 1));
}

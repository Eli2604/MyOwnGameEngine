import * as THREE from 'three';
import { applyLips } from './faceMakeup.js';

/**
 * A figure's weather (sim/bodyWeather.js, the sculpting tool's phase 5) put on his figure: his skin
 * masks (operator/sculptLayers.js skinMasks' uniform: wet, mud, snow, sweat per region) and their
 * extras (operator/skinShader.js uWxE: the mud's colour and dryness, the water line's mark, the rime),
 * which his hair (operator/hairGroom.js) and clothes (operator/clothFigure.js) read as well; the
 * wind at him (`windLocal`: his hair's spring, his live cloth) and his lean into it (`windLean`:
 * operator/rig.js, a small layer over his clip). The coarse mud uniform (operator/shader.js uMud) is
 * cleared: the masks draw his mud now (its colour the ground's).
 *
 * Nothing is copied but 80 floats, and only when his weather has stepped (its version) or the figure
 * is another's (the figure pool hands figures on).
 */
export function applyBodyWeather(fig, st, force = false) {
  const U = fig?.mat?.userData;
  if (!U?.uWx) return false;
  if (!force && fig.bwOwner === st && fig.bwVersion === st.version) return false;
  fig.bwOwner = st;
  fig.bwVersion = st.version;
  // (FEAT-373: his lips chapped by his exposure, sim/lipCracks.js: the make-up uniform's lips slot)
  if (st.lips) applyLips(fig, st.lips);
  U.uWx.value.set(st.m);
  // (the stains' tint per region: what his trace map left, FEAT-197)
  if (U.uWxS && st.stain) U.uWxS.value.set(st.stain);
  const E = U.uWxE?.value;
  if (E) {
    E[0] = st.mudCol[0];
    E[1] = st.mudCol[1];
    E[2] = st.mudCol[2];
    E[3] = st.mudDry;
    E[4] = st.line;
    E[5] = st.lineWet;
    E[6] = st.frost;
    E[7] = 0;
  }
  if (U.uMud) U.uMud.value = [0, 0, 0, 1];
  let any = st.lineWet > 0 || st.frost > 0;
  if (!any && st.stain) for (let i = 3; i < st.stain.length; i += 4) if (st.stain[i] > 0) any = true;
  if (fig.traces) any = true;
  if (!any) for (let i = 0; i < st.m.length; i++) if (st.m[i] > 0) {
    any = true;
    break;
  }
  if (U.uSkM) U.uSkM.value[1] = any ? 1 : 0;
  return true;
}

/**
 * Each frame (cheap): his wind (a Vector4 x, y, z, gust: world m/s) and his lean eased towards the
 * weather's, swaying a little with the gusts.
 */
export function windOnFigure(fig, st, dt, t = 0) {
  const W = (fig.windLocal ??= new THREE.Vector4());
  W.set(st.wind[0], 0, st.wind[1], st.wind[2]);
  const L = (fig.windLean ??= [0, 0]);
  const k = Math.min(1, dt * 2.5);
  const sway = 1 + 0.35 * st.wind[2] * Math.sin(t * 1.7 + (fig.id ?? 0)) * Math.sin(t * 0.6);
  L[0] += (st.lean[0] * sway - L[0]) * k;
  L[1] += (st.lean[1] * sway - L[1]) * k;
  if (Math.abs(L[0]) < 1e-4 && Math.abs(L[1]) < 1e-4 && !st.lean[0] && !st.lean[1]) L[0] = L[1] = 0;
}

/** Clear a figure's weather (its masks dry and clean, no wind of its own, no lean). */
export function clearBodyWeather(fig) {
  const U = fig?.mat?.userData;
  if (U?.uWx) U.uWx.value.fill(0);
  if (U?.uWxE) U.uWxE.value.fill(0);
  if (U?.uWxS) U.uWxS.value.fill(0);
  if (U?.uSkM) U.uSkM.value[1] = 0;
  fig.bwOwner = null;
  fig.windLocal = null;
  fig.windLean = null;
}

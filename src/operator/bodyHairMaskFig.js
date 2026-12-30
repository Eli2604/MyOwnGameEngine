import * as THREE from 'three';
import { BHM_W, BHM_H, defaultChart, bakeChart, bodyZonesKey, chartDensity } from './bodyHairMask.js';

/**
 * A figure's body hair chart on his material (WP-HAIRZONE4, FEAT-420; docs/engine/people/body.md "Body hair where it is
 * painted"): the texture operator/bodyHairMask.js bakes, bound to his skin's sampler uBhM (operator/skinShader.js; both paths:
 * render/bodySkin.js's GLSL, render/tslBody.js's TSL). Every figure with no body zone painted shares one default texture (the
 * formulas as they were); a figure whose groom's body zones change the chart (a mask, a length, a turn) gets his own, baked
 * again when they change (a few tens of ms) and freed with him. Looked at each frame by operator/bodyHairFig.js stepBodyHair
 * (every figure, every rung: the texture read is the skin's at every distance): the zones' object is compared first, so a
 * frame with nothing changed does no more.
 *
 *   chartTexture(data)            → a DataTexture of a chart (RGBA8, BHM_W × BHM_H, linear, no mipmaps)
 *   defaultChartTexture()         → the shared default's texture (made once)
 *   bodyHairChartOn(fig)          → his chart's state { zones, key, data, tex } (fig.bodyHairChart): uBhM bound to it
 *   chartDensityOf(fig, BH, BH2)  → (p, rg, t, uvY) → { d, pit, len, turn } on his own chart (the cards), or null (none painted)
 *   disposeBodyHairChart(fig)     his own texture freed
 */
let DEF_TEX = null;
/** A chart's texture. */
export function chartTexture(data) {
  const t = new THREE.DataTexture(data, BHM_W, BHM_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'bodyHairChart';
  t.needsUpdate = true;
  return t;
}
/** The default chart's texture (nothing painted: every such figure's). */
export const defaultChartTexture = () => (DEF_TEX ??= chartTexture(defaultChart()));

/** His groom's zones as drawn: his looks' (saved, as the Rig and the assistant paint them), else his hair's resolved groom's. */
const zonesOf = (fig) => fig?.looks?.groom?.zones ?? fig?.hair?.G?.zones ?? null;

/** His chart bound to his material's uBhM: his own when his body zones change it, else the default. → its state, or null. */
export function bodyHairChartOn(fig) {
  const H = fig?.mat?.userData?.uBhM;
  if (!H) return null;
  const zones = zonesOf(fig);
  let S = fig.bodyHairChart;
  if (S && S.zones === zones && S.tex && H.value === S.tex) return S;
  if (!S) S = fig.bodyHairChart = { zones: undefined, key: null, data: null, tex: null };
  S.zones = zones;
  const key = bodyZonesKey(zones);
  if (key !== S.key || !S.tex) {
    if (S.tex && S.tex !== DEF_TEX) S.tex.dispose();
    S.key = key;
    S.data = key ? bakeChart(zones) : defaultChart();
    S.tex = key ? chartTexture(S.data) : defaultChartTexture();
  }
  H.value = S.tex;
  return S;
}
/** The cards' density on his own chart (operator/bodyHairCards.js o.density), or null with none painted (the formulas). */
export function chartDensityOf(fig, BH, BH2) {
  const S = fig?.bodyHairChart;
  if (!S?.key || !S.data) return null;
  const data = S.data;
  return (p, rg, t, uy) => chartDensity(data, p, rg, t, uy, BH, BH2);
}
/** His own chart's texture freed (the default kept). */
export function disposeBodyHairChart(fig) {
  const S = fig?.bodyHairChart;
  if (!S) return;
  if (S.tex && S.tex !== DEF_TEX) S.tex.dispose();
  fig.bodyHairChart = null;
}

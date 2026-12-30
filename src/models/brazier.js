/**
 * A brazier: a bronze bowl on three legs with a slow, smoky fire of charcoal and incense in it
 * (a heater: it smokes, warms the air over it, glows faintly). Used by the temple
 * (models/temple.js templeObject), the catapult (library/models/catapult.json), anywhere else too.
 *
 * Its shape is a file (FEAT-200): public/library/objects/props/lights/bronze-brazier (BRAZIER_FILE), its legs and bowl laid
 * by its layout for the height and radius (git e0001b44:scripts/makeBrazierFile.mjs made it from the code that built it here); its voxels
 * the file's (models/buildingFile.js buildingPrims), its fire at the file's heater point. What stays here is the fire.
 */
import { buildingPrims, buildingPoints } from './buildingFile.js';

/** The brazier's file (its layout lays its legs and bowl for the height and radius). */
export const BRAZIER_FILE = 'props/lights/bronze-brazier';

const PARAMS = {
  height: { value: 0.95, min: 0.4, max: 1.5, step: 0.05, label: 'Height of its rim (m)' },
  radius: { value: 0.3, min: 0.12, max: 0.6, step: 0.01, label: 'Bowl radius (m)' },
  lit: { value: true, label: 'Burning' },
  smoke: { value: 0.6, min: 0, max: 1.5, step: 0.05, label: 'Smoke (incense)' },
};
const clamp = (v, s) => Math.max(s.min, Math.min(s.max, Number.isFinite(+v) ? +v : s.value));

export default {
  label: 'Brazier (bronze bowl, smoky incense fire)',
  params: PARAMS,
  build(p, { h = 0.05 } = {}) {
    const ctx = { height: clamp(p.height ?? PARAMS.height.value, PARAMS.height), radius: clamp(p.radius ?? PARAMS.radius.value, PARAMS.radius) };
    const prims = buildingPrims(BRAZIER_FILE, h, ctx);
    if (!prims) console.warn(`brazier: ${BRAZIER_FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
    const r = ctx.radius;
    const pos = buildingPoints(BRAZIER_FILE, 'heater', ctx)[0]?.position ?? [0, ctx.height - 0.05, 0];
    const heaters = p.lit ?? PARAMS.lit.value ? [{ pos: pos.slice(), power: 2500 * (r / 0.3) ** 2, radius: r * 0.6, height: 0.25, light: false, label: 'brazier', kind: 'brazier', smokeYield: p.smoke ?? PARAMS.smoke.value }] : [];
    return { prims: prims ?? [], heaters };
  },
};

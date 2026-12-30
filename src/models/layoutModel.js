/**
 * A model laid from a library object with parameters (FEAT-235 W2): its entry (public/library/objects/<file>/entry.json)
 * holds its parameters ({ value, min, max, step, label }) and its layout, whose parts (pieces of other library objects,
 * or shapes: boxes, cylinders, wedges) are sized and placed by "=…" of them (src/rig/rigLayout.js layoutExpr,
 * layoutShapes); laid for any value at placement (models/buildingFile.js buildingPrims), its voxels the world's. No file
 * per size: the bronze brazier's way (props/lights/bronze-brazier) for shapes too. Used by the water works
 * (their model files in library/models/), and for any kind shaped by its numbers (crash barriers, light masts).
 *
 *   layoutModel(file, def)    a model: def.label; def.params (its own parameters, not the file's: what it passes to
 *                             the simulation, its times and flows; the editor shows the file's then these);
 *                             def.derive(ctx, h) → more of the context (what its kind decides: a wheel's axle);
 *                             def.also(ctx, h) → more prims (another file laid with it: a scene's own pond);
 *                             def.pass(out, ctx, { h }) → what it builds besides its voxels (its water: spouts, gates, mills)
 *   layoutFileContext(file, given, h)   a placement's context for a file: its parameters clamped, defaults filled, h
 *   layoutFilePrims(file, given, h)     a file's prims for a placement's parameters
 */
import { buildingPrims, buildingRig, objectEntry } from './buildingFile.js';
import { layoutContext } from '../rig/rigLayout.js';

/** A file's entry: read with the buildings (the browser), or from the disk (node). */
const entryOf = (file) => buildingRig(file) ?? objectEntry(file);

/** A placement's context for a file's layout: its parameters (clamped, defaults filled), the rest as given, and h. */
export function layoutFileContext(file, given = {}, h = 0.1) {
  return { ...layoutContext(entryOf(file)?.params ?? {}, given), h };
}

/** A file's prims for a placement's parameters ([] when its file is not read). */
export function layoutFilePrims(file, given = {}, h = 0.1) {
  const prims = buildingPrims(file, h, layoutFileContext(file, given, h));
  if (!prims) console.warn(`${file}: not read (models/buildingFile.js loadBuildingFiles)`);
  return prims ?? [];
}

export function layoutModel(file, def = {}) {
  let merged = null;
  return {
    label: def.label,
    file,
    // (the file's parameters then the model's own; until the file is read, the model's own alone)
    get params() {
      if (merged) return merged;
      const E = entryOf(file);
      if (!E) return def.params ?? {};
      return (merged = { ...(E.params ?? {}), ...(def.params ?? {}) });
    },
    build(p, { h = 0.1 } = {}) {
      const c0 = layoutFileContext(file, p, h);
      const ctx = { ...c0, ...(def.derive?.(c0, h) ?? {}) };
      const prims = [...(buildingPrims(file, h, ctx) ?? []), ...(def.also?.(ctx, h) ?? [])];
      return def.pass ? def.pass({ prims }, ctx, { h }) : { prims };
    },
  };
}

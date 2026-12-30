/**
 * A code model's place or thing read from its file (FEAT-200, WP-E, code-to-files): what its old builder made
 * (tools/authoring/primFiles.mjs ran it from git at the scenes' parameters) kept as a library object, its voxels each prim's run
 * of the old order (a part each: its fields in the part's `gen`, laid in turn by models/buildingFile.js buildingPrims),
 * the rest of what it built (its props, heaters, doors, lights, points: plain data) in its layout's point `built`, in
 * its maker's frame (its point `origin`).
 *
 *   primFileId(model, params)      the file of a model's parameters (its parameters that shape it, hashed)
 *   primFileBuild(id, h)           → what the builder returned: { prims (the file's), ...built } (null: not read)
 *   primModel(model, def)          a model whose build reads its file for its parameters (def: label, params, shapeKeys)
 */
import { buildingPrims, buildingRig } from './buildingFile.js';
import { layoutPoint } from '../rig/rigLayout.js';
import { PRIM_FILES } from './generatedFiles.js';

/** A short hash of a string (FNV-1a, 32 bits, hex). */
function hash(s) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return x.toString(16).padStart(8, '0');
}

/** The parameters that shape it (all but those named `free`: what the old builder only passed on), in a stable order. */
export function shapeParams(params, def = {}) {
  const free = new Set(def.free ?? []), flags = new Set(def.flags ?? []);
  const out = {};
  // (a `flags` parameter shapes it only by being set or not: a zone a ladder leads to, its hatch cut or not)
  for (const k of Object.keys(def.params ?? params).sort()) if (!free.has(k) && params[k] !== undefined) out[k] = flags.has(k) ? !!params[k] : params[k];
  return out;
}

/**
 * Its file's id for these parameters (resolved: the model's defaults filled in) at the voxel size h it was made for
 * (its thin parts, its round ones as voxels: made at the size of the world it stands in): <hash>-h<cm>.
 */
export function primFileId(model, params, def = {}, h = 0.1, y = 0) {
  const mm = yPhase(y, h);
  return `generated/${model}/${hash(JSON.stringify(shapeParams(params, def)))}-h${Math.round(h * 1000) / 10}${mm ? `-y${mm}` : ''}`;
}

/**
 * Where a placement's numeric `y` puts its frame between two voxels' middles, in mm (0: on one, as on the ground or
 * `auto`): the voxelizer samples a model's shapes at the world's voxels' middles, a frame put up 0.4 of a voxel takes
 * other cells of a round or sloped shape than one on the ground; a file made for that offset takes the same.
 */
export function yPhase(y, h) {
  if (typeof y !== 'number' || !h) return 0;
  const mm = Math.round((((y % h) + h) % h) * 1000);
  return mm >= Math.round(h * 1000) ? 0 : mm;
}

/** The file for these parameters at h, else the one of them made at the nearest voxel size (null: none). */
export function primFileNear(model, params, def, h, y = 0) {
  const id = primFileId(model, params, def, h, y);
  if (PRIM_FILES.includes(id)) return id;
  // (else at the nearest voxel size, at any offset)
  const stem = id.slice(0, id.lastIndexOf('-h') + 2);
  let best = null, d = Infinity;
  for (const f of PRIM_FILES) if (f.startsWith(stem)) {
    const dd = Math.abs(Math.log(parseFloat(f.slice(stem.length)) / (h * 100)));
    if (dd < d) (d = dd), (best = f);
  }
  return best;
}

/** What the old builder returned, from the file: its prims (voxels of its parts, in order) and what else it built. */
export function primFileBuild(id, h) {
  const E = buildingRig(id);
  if (!E) return null;
  const built = layoutPoint(E, 'built')?.built ?? {};
  return { ...structuredClone(built), prims: buildingPrims(id, h) ?? [] };
}

/**
 * A model read from its files: `def` its label, params (the editor's), `free` (parameters it does not shape by:
 * passed on as they are, `pass(built, p)` putting them back where the builder did) and its files' ids by parameters.
 */
export function primModel(model, def) {
  return {
    label: def.label,
    params: def.params,
    fromFile: true,
    // (the parameters it is not shaped by: one file for all their values; tools/authoring/primFiles.mjs reads them here)
    free: def.free ?? [],
    flags: def.flags ?? [],
    // (the free parameters' values its file is made with: so that what they add is in it, for its pass to keep or drop)
    bake: def.bake ?? {},
    // (parameters it lays nothing by, a ship at sea: no file, its pass makes what it builds)
    bare: def.bare ?? null,
    build(p, { h, y = 0 }) {
      if (def.bare?.(p)) return def.pass ? def.pass({ prims: [] }, p, { h }) : { prims: [] };
      // (made at another voxel size: the nearest's, its shapes voxelized again at this one)
      const id = primFileNear(model, p, def, h, y);
      const out = id && primFileBuild(id, h);
      if (!out) {
        console.warn(`${model}: no file for these parameters (${primFileId(model, p, def, h, y)}: node tools/authoring/primFiles.mjs ${model} makes one)`);
        return { prims: [] };
      }
      return def.pass ? def.pass(out, p, { h }) : out;
    },
    /**
     * Which file a placement's parameters read, for the editor (its builder is no longer code: a set of parameters
     * without a file needs a bake, the authoring script makes it): the file's id, or what to run.
     */
    fileStatus(p, h = 0.1, y = 0) {
      if (def.bare?.(p)) return 'no file needed (it lays nothing for these settings)';
      const exact = primFileId(model, p, def, h, y);
      const id = primFileNear(model, p, def, h, y);
      if (id === exact) return id;
      if (id) return `${id} (made for another voxel size: voxelized again at ${h} m)`;
      return `needs a bake: these settings have no file yet. Save the scene, then run: node tools/authoring/primFiles.mjs ${model}`;
    },
  };
}

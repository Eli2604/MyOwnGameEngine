import { buildingRig, loadBuildingFiles } from '../../../models/buildingFile.js';
import { layoutPoints } from '../../../rig/rigLayout.js';
import { modelDef } from '../../../files/modelFiles.js';
import { cityBuildingFileId } from './cityBuildingIds.js';
// (the generator, cityBuildingDesign.js, imports three: loaded only when a file is to be made, so the prebuild worker's graph
// stays three-free, sim/prebuild.worker.js)
export const cityBuildingFileFor = async (p) => (await import('./cityBuildingDesign.js')).cityBuildingFileFor(p);

/**
 * The city's API over its buildings' files (FEAT-489 stage 4, WP-CITYFILES4; models/cityFiles.js's until then): what the
 * page (main.js), the simulation (sim/createSimulation.js, the prebuild worker), the city's makers (cityMake.js,
 * citySaved.js), the authoring tools (makeCity.mjs, makeRegion.mjs) and the tests ask of a scene's city buildings.
 *   floorBand(p, F)             the band of floors built inside
 *   furnitureOf(p, file, band)  the key a building's stored `furniture` is of
 *   cityFileIdOf(p), cityFileOf(p)   its file's id; the same when one is read, else null
 *   cityFileRead(id)            { plan, y0 }: its file's plan and its origin's height
 *   cityPlanOf(b)               a layout's building's plan from its file, its units named as the layout names them
 *   cityBuildingsOf(scene), cityFilesOf(scene), cityFilesReady(scene), loadCityFiles(scene)   a scene's buildings, their
 *                               files, are they read, read them (a set the library lacks, the Park city's, made in memory)
 *   cityFiles.onMade            called when a building's file is made after it was asked for (the page rebuilds)
 *   MODEL_DEFAULTS(), fileCtx(…)  its parameters' defaults; the context its file is laid by
 * The model file's makers (`@make`: its file missing, its walls' colour, its rooms furnished) stay models/cityFiles.js.
 *
 * Pure: no three.js (its generator imported only when a file is made), no DOM.
 */

/**
 * The band of floors built inside (full detail): [lo, hi) of its F floors. floorTo 0 means "its top"
 * (a "0 means auto" param: read with > , never ??, PLAN3 DZ), floorFrom 0 the ground floor.
 */
export function floorBand(p, F) {
  const lo = Math.min(F - 1, Math.max(0, Math.round(p.floorFrom ?? 0)));
  const hi = p.floorTo > lo ? Math.min(F, Math.round(p.floorTo)) : F;
  return [lo, hi];
}

/**
 * The file, seed and band of floors a building's stored `furniture` is of (world/gen/city/citySaved.js writes it as the editor
 * saves the scene, FEAT-220): furniture of others (its seed or floors changed since) is not read. Furniture without one
 * is read (tools/authoring/makeCity.mjs).
 */
export const furnitureOf = (p, file, [lo, hi]) => `${file}:${p.seed ?? 1}:${lo}-${hi}`;

/** Does a file's set (its generator's params) make the fabric of these parameters? */
const madeOf = (E, p) => {
  const g = E?.generator?.params;
  return !!g && g.kind === p.kind && g.width === +p.width && g.depth === +p.depth && g.floors === Math.max(1, Math.round(p.floors)) && g.floorH === +p.floorH && g.mixed === !!p.mixed;
};

/** Its file's id: the one its scene names (`file`, tools/authoring/makeCity.mjs) while it is still of its set, else its parameters'. */
export const cityFileIdOf = (p) => (p.file && madeOf(buildingRig(p.file), p) ? p.file : cityBuildingFileId(p));

/**
 * Its file's id when one is read (node: on the disk; the page: read or made in memory, cityBuildingFileFor) for its
 * parameters, else null.
 */
export function cityFileOf(p) {
  const id = cityFileIdOf(p);
  return buildingRig(id) ? id : null;
}

/** Its file's plan and its origin's height (the ground floor's top over the slab's underside: its storeys' frames stand on it). */
export function cityFileRead(id) {
  const E = buildingRig(id);
  return { plan: E.plan, y0: layoutPoints(E, 'origin')[0]?.position[1] ?? 0 };
}

/**
 * A layout's building's plan from its file (its `file`: tools/authoring/makeCity.mjs), its units named as the layout names them
 * (`<id>-f<k>-u<n>`): what its people walk (src/world/gen/city/indoor.js). null: no file.
 */
const plans = new Map();
export function cityPlanOf(b) {
  const P = b?.file ? buildingRig(b.file)?.plan : null;
  if (!P) return null;
  const k = `${b.id}|${b.file}`;
  if (!plans.has(k)) plans.set(k, JSON.parse(JSON.stringify(P).replaceAll('"b-f', `"${b.id}-f`)));
  return plans.get(k);
}

/** Every city building's params in a scene (its places', its buildings' insides', at any depth). */
export function cityBuildingsOf(scene) {
  const out = [];
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    if (Array.isArray(o)) return o.forEach(walk);
    if (o.type === 'cityBuilding' && o.params) out.push(o.params);
    for (const v of Object.values(o)) walk(v);
  };
  walk(scene);
  return out;
}

/** Its parameters' defaults (its model file's: a scene's object may leave some out). */
export const MODEL_DEFAULTS = () => Object.fromEntries(Object.entries(modelDef('cityBuilding')?.params ?? {}).map(([k, v]) => [k, v.value]));

/** The files a scene's city buildings are built from (their ids). */
export const cityFilesOf = (scene) => [...new Set(cityBuildingsOf(scene).map((p) => (p.file ? p.file : cityBuildingFileId({ ...MODEL_DEFAULTS(), ...p }))))];

/** Are a scene's city buildings' files all read? (asked often by the page: its answer kept once it is yes) */
const readyOf = new WeakMap();
export function cityFilesReady(scene) {
  if (!scene || typeof scene !== 'object') return true;
  if (readyOf.get(scene)) return true;
  const ok = cityFilesOf(scene).every((id) => !!buildingRig(id));
  if (ok) readyOf.set(scene, true);
  return ok;
}

/**
 * Read a scene's city buildings' files before it is built (the page: main.js, as it opens; prebuild's worker), their
 * pieces with them; a set the library does not have made in memory (the generator: cityBuildingFileFor; the Park city's).
 */
export async function loadCityFiles(scene) {
  const ids = cityFilesOf(scene).filter((id) => !buildingRig(id));
  if (!ids.length) return;
  await Promise.all(ids.map((id) => loadBuildingFiles([id]).catch(() => {})));
  for (const p of cityBuildingsOf(scene)) if (!cityFileOf({ ...MODEL_DEFAULTS(), ...p })) await cityBuildingFileFor({ ...MODEL_DEFAULTS(), ...p });
}

/** Called when a building's file is made after it was asked for (the page: main.js rebuilds the scene; models/cityFiles.js cityFileMissing calls it). */
export const cityFiles = { onMade: null };

/**
 * The ctx its file is built by: its band's storeys (f<k>, t<k> its top, y<k> where each stands), its detail, its colours
 * (the model file's `ctx` lays the same: the editor's thumbnails and the tests ask for it here).
 */
export function fileCtx(id, p, h, [lo, hi], wallCol, curtainCol) {
  const y0 = cityFileRead(id).y0;
  const H = p.floorH, full = p.detail === 'full';
  const ctx = { inside: full, coarse: !full && h >= 0.5, fine: h <= 0.3, roofed: hi === p.floors, yTop: y0 + (hi - lo) * H, colors: { 'Outer walls': wallCol, Parapet: wallCol, 'Gable walls': wallCol, Curtains: curtainCol } };
  for (let k = lo; k < hi; k++) Object.assign(ctx, { [`f${k}`]: true, [`y${k}`]: y0 + (k - lo) * H, ...(k === hi - 1 ? { [`t${k}`]: true } : {}) });
  return ctx;
}

import { furnishRoom, furnishFrom, roomRng } from '../world/gen/city/furnish.js';
import { rng as seeded } from '../world/gen/city/layout.js';
import { hexToRgb } from './util.js';
import { buildingRig, loadBuildingFiles } from './buildingFile.js';
import { layoutPoints } from '../rig/rigLayout.js';
import { modelDef } from '../files/modelFiles.js';
import CB from '../files/rules/cityBuilding.json' with { type: 'json' };
import { CITY_WALLS, cityBuildingFileId } from '../world/gen/city/cityBuildingIds.js';
// (the generator, cityBuildingDesign.js, imports three: loaded only when a file is to be made, so the prebuild worker's graph
// stays three-free, sim/prebuild.worker.js)
const cityBuildingFileFor = async (p) => (await import('../world/gen/city/cityBuildingDesign.js')).cityBuildingFileFor(p);

/**
 * The city building's files and what its model file's hooks run in code (FEAT-489 stage 3, WP-CITYFILES3). The model is
 * its model file, public/library/models/cityBuilding.json: an `entry` over its building file (world/gen/city/
 * cityBuildingDesign.js writes one a parameter set; tools/authoring/makeCity.mjs the scenes'), its band of floors the
 * file's `ctx` (f<k>, y<k>, t<k>), its doors' and stairs' portals and its spawn `emit`s from its plan's entrance and stair
 * core, its numbers src/files/rules/cityBuilding.json and cityRules.json. models/cityBuilding.js is gone.
 *
 * What stays code here, named by the model file (`@make`, models/entryModel.js ENTRY_MAKERS):
 *   cityFileOf(p)               its file's id when one is read, else null (the model file's `bare`)
 *   cityFileIdOf(p)             its file's id: the one its scene names while still of its set, else its parameters'
 *   cityFileMissing(p)          a file not read: node, an error; the page, made in memory now and the scene told (cityFiles.onMade)
 *   cityFileRead(id)            { plan, y0 }: its file's plan and its origin's height (its storeys' frames stand over it)
 *   cityFloorBand(p, F)         floorBand's
 *   cityWallColor(kind, seed, color)   its walls' colour: the one given, else its kind's palette's by its seed
 *   cityFurnish(p, id, lo, hi)  its rooms furnished (the packer on the room layouts, world/gen/city/furnish.js) or its stored
 *                               `furniture` placed: { prims, seats, furniture, items, ignite }
 *
 * And the city's API, until stage 4 moves it to world/gen/city (FEAT-489's left): floorBand, furnitureOf, cityPlanOf,
 * cityBuildingsOf, cityFilesOf, cityFilesReady, loadCityFiles (the page and the prebuild worker read a scene's files
 * before it is built; a set the library lacks, the Park city's, made in memory), cityFiles.onMade, MODEL_DEFAULTS, fileCtx
 * (the context its file is laid by, as the model file's `ctx` lays it: the editor's thumbnails, the tests).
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

/** Called when a building's file is made after it was asked for (the page: main.js rebuilds the scene). */
export const cityFiles = { onMade: null };
const asked = new Set();
/** A building whose file is not read: node, an error; the page, its file made now and the scene told when it is. */
export function cityFileMissing(p) {
  const id = cityFileIdOf(p);
  if (typeof window === 'undefined') throw new Error(`cityBuilding: no file for ${id} (write it: node tools/authoring/makeCity.mjs buildings; or await cityBuildingFileFor(params))`);
  if (!asked.has(id)) {
    asked.add(id);
    console.warn(`cityBuilding: ${id} not read: made now`);
    cityBuildingFileFor(p).then(() => cityFiles.onMade?.(id), (e) => console.warn('cityBuilding', e));
  }
  return null;
}

/** Its file's plan and its origin's height (the ground floor's top over the slab's underside: its storeys' frames stand on it). */
export function cityFileRead(id) {
  const E = buildingRig(id);
  return { plan: E.plan, y0: layoutPoints(E, 'origin')[0]?.position[1] ?? 0 };
}

/** Its walls' colour: the one given, else its kind's palette's by its seed (the seed's first draw). */
export function cityWallColor(kind, seed, color) {
  const R = seeded(seed * 31 + 5);
  const [, palette] = CITY_WALLS[kind] ?? CITY_WALLS.apartments;
  return hexToRgb(color || palette[Math.floor(R() * palette.length) % palette.length]);
}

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

/**
 * Its band's rooms furnished, floor by floor (full detail): where its scene's file put each room's pieces (`furniture`:
 * tools/authoring/makeCity.mjs; of its file, seed and band), else furnished now by its rooms' kinds (world/gen/city/furnish.js
 * on the room layouts: one style a unit, a building placed in the editor). → { prims, seats, furniture, items, ignite }
 */
export function cityFurnish(p, fileId, lo, hi) {
  const P = buildingRig(fileId).plan, H = P.floorH;
  const prims = [], seats = [], items = [], furniture = [];
  let ignite = null;
  const bodies = p.bodies !== false;
  const data = p.furniture && typeof p.furniture === 'object' && p.furniture.rooms && (!p.furniture.of || p.furniture.of === furnitureOf(p, fileId, [lo, hi])) ? p.furniture : null;
  for (const L of P.levels.filter((Q) => Q.floor >= lo && Q.floor < hi)) {
    const f = (L.floor - lo) * H;
    for (const r of L.rooms) {
      let fr;
      if (data) {
        fr = furnishFrom(data.rooms?.[r.id], { f, bodies });
        const ig = data.ignite;
        if (ig?.[0] === r.id) fr.ignite = { p: [ig[1], ig[2] + f, ig[3]], radius: CB.ignite.radius, materials: CB.ignite.materials.slice(), power: CB.ignite.power };
      } else {
        const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
        fr = furnishRoom(r, { f, doors, rng: roomRng(p.seed, r), bodies });
      }
      prims.push(...fr.prims);
      seats.push(...fr.seats);
      furniture.push(...fr.furniture);
      for (const it of fr.items) items.push({ ...it, room: r.id, floor: L.floor, unit: r.unit, kindOfRoom: r.kind });
      ignite ??= fr.ignite;
    }
  }
  return { prims, seats, furniture, items, ignite };
}

/** What its model file's `@make` names (models/entryModel.js ENTRY_MAKERS). */
export const CITY_MAKERS = { cityFileOf, cityFileIdOf, cityFileMissing, cityFileRead, cityFloorBand: floorBand, cityWallColor, cityFurnish };

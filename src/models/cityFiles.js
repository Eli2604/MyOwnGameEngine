import { furnishRoom, furnishFrom, roomRng } from '../world/gen/city/furnish.js';
import { rng as seeded } from '../world/gen/city/layout.js';
import { hexToRgb } from './util.js';
import { buildingRig } from './buildingFile.js';
import CB from '../files/rules/cityBuilding.json' with { type: 'json' };
import { CITY_WALLS } from '../world/gen/city/cityBuildingIds.js';
import { floorBand, furnitureOf, cityFileIdOf, cityFileOf, cityFileRead, cityFiles, cityBuildingFileFor } from '../world/gen/city/cityFiles.js';

/**
 * What the city building's model file's hooks run in code (FEAT-489 stage 3, WP-CITYFILES3; stage 4, WP-CITYFILES4, moved
 * the city's API to world/gen/city/cityFiles.js). The model is its model file, public/library/models/cityBuilding.json: an
 * `entry` over its building file (world/gen/city/cityBuildingDesign.js writes one a parameter set; tools/authoring/
 * makeCity.mjs the scenes'), its band of floors the file's `ctx` (f<k>, y<k>, t<k>), its doors' and stairs' portals and its
 * spawn `emit`s from its plan's entrance and stair core, its numbers src/files/rules/cityBuilding.json and cityRules.json.
 *
 * The makers named by the model file (`@make`, models/entryModel.js ENTRY_MAKERS):
 *   cityFileOf, cityFileIdOf, cityFileRead, cityFloorBand (floorBand)   the city's API's (world/gen/city/cityFiles.js)
 *   cityFileMissing(p)          a file not read: node, an error; the page, made in memory now and the scene told (cityFiles.onMade)
 *   cityWallColor(kind, seed, color)   its walls' colour: the one given, else its kind's palette's by its seed
 *   cityFurnish(p, id, lo, hi)  its rooms furnished (the packer on the room layouts, world/gen/city/furnish.js) or its stored
 *                               `furniture` placed: { prims, seats, furniture, items, ignite }
 *
 * Pure: no three.js (its generator imported only when a file is made), no DOM.
 */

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

/** Its walls' colour: the one given, else its kind's palette's by its seed (the seed's first draw). */
export function cityWallColor(kind, seed, color) {
  const R = seeded(seed * 31 + 5);
  const [, palette] = CITY_WALLS[kind] ?? CITY_WALLS.apartments;
  return hexToRgb(color || palette[Math.floor(R() * palette.length) % palette.length]);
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

/**
 * What its model file's `@make` names (models/entryModel.js ENTRY_MAKERS). The API's read when called: world/gen/city/cityFiles.js
 * imports models/buildingFile.js, whose graph reaches models/entryModel.js and so this file before the API's are bound
 * (the cycle WP-CITYFILES3 broke in entryModel.js, kept broken here).
 */
export const CITY_MAKERS = {
  cityFileOf: (p) => cityFileOf(p), cityFileIdOf: (p) => cityFileIdOf(p), cityFileMissing, cityFileRead: (id) => cityFileRead(id),
  cityFloorBand: (p, F) => floorBand(p, F), cityWallColor, cityFurnish,
};

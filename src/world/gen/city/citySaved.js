/**
 * A city placed in the editor saved as the Port city's is (FEAT-220, FEAT-205 (e)(8)): what the generator made for it
 * as it opened written into the scene's file, so the file is read the next time and nothing is generated.
 *
 *   citiesSaved(scene)   in place (a copy being written: files/sceneFile.js toSceneFile), each object of every place:
 *     - a City streets object (library/models/cityStreets.json) with no layout of its own (or one of other params): its layout
 *       (streetsData of its seed's, `of` the params it is of);
 *     - a City building (library/models/cityBuilding.json) in full detail with no furniture of its own (or of other params) whose
 *       file is read: its furniture where it stands, as tools/authoring/makeCity.mjs writes it (src/world/gen/city/
 *       furnish.js furnishData, `of` its file, seed and band of floors). Its file is its parameters' (read when the
 *       library has it, made in memory when not: world/gen/city/cityFiles.js loadCityFiles), named (`file`) so no plan is
 *       made to find it.
 * The keys a stored layout and furniture are of: world/gen/city/streetsLayout.js streetsOf, world/gen/city/cityFiles.js furnitureOf (one
 * of other params is not read: laid out or furnished anew as it opens, and saved again).
 */
import { layoutOf, layoutOpts, streetsData, streetsOf } from './streetsLayout.js';
import { cityFileIdOf, floorBand, furnitureOf, MODEL_DEFAULTS } from './cityFiles.js';
import { buildingRig } from '../../../models/buildingFile.js';
import { furnishData } from './furnish.js';

function* objectsIn(list) {
  for (const o of list ?? []) {
    if (!o || typeof o !== 'object') continue;
    yield o;
    yield* objectsIn(o.type === 'place' ? o.objects : o.children);
  }
}

export function citiesSaved(scene) {
  const lists = [scene?.objects, ...Object.values(scene?.zones ?? {}).map((z) => z?.objects)];
  let n = 0;
  for (const list of lists)
    for (const o of objectsIn(list)) {
      const p = o.params;
      if (!p) continue;
      if (o.type === 'cityStreets') {
        const of = streetsOf(p);
        if (p.layout?.roads && (!p.layout.of || p.layout.of === of)) continue;
        o.params = { ...p, layout: { ...streetsData(layoutOf(p.seed ?? 1, p.width ?? 400, p.depth ?? 400, layoutOpts(p))), of } };
        n++;
      } else if (o.type === 'cityBuilding') {
        const q = { ...MODEL_DEFAULTS(), ...p };
        const file = cityFileIdOf(q);
        const P = buildingRig(file)?.plan;
        if (!P) continue;
        // (its file named: no plan made to find it as it opens, world/gen/city/cityBuildingIds.js)
        const next = { ...p };
        if (p.file !== file) next.file = file;
        if (q.detail === 'full') {
          const band = floorBand(q, P.floors);
          const of = furnitureOf(q, file, band);
          if (!(p.furniture?.rooms && (!p.furniture.of || p.furniture.of === of))) next.furniture = { ...furnishData(P, q.seed, band), of };
        }
        if (next.file === p.file && next.furniture === p.furniture) continue;
        o.params = next;
        n++;
      }
    }
  return n;
}

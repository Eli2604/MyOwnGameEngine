import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawsFrom, objectFile, wantObjectFile, loadObjectFiles } from './objectFiles.js';

/**
 * The bodies of the cars a city's traffic draws far and near (render/cityLife.js): shaped, not
 * boxes. Three families, each three meshes (instanced over every car of the family: three draws):
 *
 *  - paint: the body lofted along its length from rounded cross-sections (a profile of its
 *    belt line, bonnet, boot and bumpers; wheel arches cut through its foot over each axle; the
 *    roof over the glass), vertex coloured white where the paint is (the instance's colour) and
 *    near black where it is trim (the bumpers' lower band, the sills, the arches' linings);
 *  - glass: the glasshouse (screen, side windows, rear window) as a loft of its own;
 *  - detail: what is not paint, in its own colours: the tyres, the rims and hubs, lamps (head,
 *    tail), the grille, mirrors, the number plates.
 *
 * Drawn from their files (FEAT-200, PLAN3 GX): FAMILY_OBJECTS, each its pieces Paint, Glass and Detail (their
 * colours in their vertices). Families: 'sedan' (a car; a police car; an SUV, scaled taller), 'van', 'bus' (a bus; a
 * fire engine). Each is made at its base size (FAMILY_SIZE: length, width, height in metres, the frame x forward,
 * y up from the road, z across) and scaled per car to its kind's size.
 *
 *   const parts = carFamily('sedan')   // { paint, glass, detail } BufferGeometry each (cached; shared, not to be
 *                                      // disposed); null: its file not read yet (asked for; carFamilies() → the promise)
 */
export const FAMILY_SIZE = { sedan: [4.4, 1.8, 1.45], van: [5.4, 2.0, 2.3], bus: [12, 2.5, 3.1] };
/** The family a traffic kind is drawn with. */
export const FAMILY_OF = { car: 'sedan', police: 'sedan', suv: 'sedan', van: 'van', bus: 'bus', fire: 'bus', ambulance: 'van' };
/** Each family's object. */
export const FAMILY_OBJECTS = { sedan: 'vehicles/road/city-sedan', van: 'vehicles/road/city-van', bus: 'vehicles/road/city-bus' };
drawsFrom(...Object.values(FAMILY_OBJECTS));
/** Every family's file read. */
export const carFamilies = () => loadObjectFiles(Object.values(FAMILY_OBJECTS));

/** A piece's regions as one geometry (its points, normals, colours; the file's frame). */
function pieceOf(F, piece) {
  const list = [];
  for (const r of F.levels[0].regions) {
    if (F.pieceOf.get(r.name) !== piece) continue;
    const g = new THREE.BufferGeometry();
    const n = r.geometry.attributes.position.count;
    g.setAttribute('position', r.geometry.attributes.position);
    g.setAttribute('normal', r.geometry.attributes.normal);
    g.setAttribute('color', r.geometry.attributes.color ?? new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(r.geometry.index.array), 1));
    list.push(g);
  }
  const out = mergeGeometries(list, false);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  out.dispose = () => {}; // (shared by every car drawn)
  return out;
}

const cache = new Map();
/** A family's three geometries (from its file, made once); null until its file is read. */
export function carFamily(name) {
  const id = FAMILY_OBJECTS[name] ?? FAMILY_OBJECTS.sedan;
  if (cache.has(id)) return cache.get(id);
  const F = objectFile(id);
  if (!F) {
    wantObjectFile(id).catch((e) => console.warn('city car file', e?.message ?? e));
    return null;
  }
  const G = { paint: pieceOf(F, 'Paint'), glass: pieceOf(F, 'Glass'), detail: pieceOf(F, 'Detail') };
  cache.set(id, G);
  return G;
}

/**
 * A building read from its file (FEAT-200, PLAN3 GZ, package V): a 📦 object of the library (public/library/objects/<id>/)
 * whose parts (roof covering, rafters, wall framing and infill, plaster, floors and joists, window glass and frames,
 * doors, chimney, stairs) each carry their sim material, voxelized part by part from its mesh at the world's voxel
 * size (models/meshVoxels.js): a timber frame burns, the brick stands, the glass breaks, the tiles fall. Its voxels are
 * the world's, drawn as the world's (render/worldSurface.js), as the code-built buildings' were.
 *
 * A part's tags say what else it is in the world (objects/pieces.js tags, lower case):
 *   anchored        it never falls (a slab, a wall on its footing)
 *   cover           a covering (a roof's tiles, shingles): where it shares a voxel with what it lies on, the voxel is it
 *   finish:<name>   not voxels of its own: the surface of the voxels it lies on is drawn as <name> (a room's plaster
 *                   over its brick: models/voxelizer.js mode 'finish')
 *   vary:<0..1>     its colour's noise (else the world's for its material)
 *
 *   type 'building', params { id }     the scene's object
 *   loadBuildingFiles(ids)             read before a scene is built (the browser; node reads them when asked)
 *   BUILDING_FILES                     the files the world's buildings are (main.js reads them at start)
 */
import { meshParts } from './meshVoxels.js';
import { readGlbMesh } from '../render/fileModels.js';
import { resolveObjectId, objectPath } from '../objects/libraryIds.js';

/** The buildings the scenes place from their files (read before a scene is built: main.js). */
export const BUILDING_FILES = ['buildings/garage', 'buildings/greenhouse', 'buildings/tiled-shed', 'buildings/veranda'];

const FILES = new Map(); // id → { entry, mesh }
const isNode = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;

/** Its entry and mesh, read from the project's folder (a browser: fetched; node: from the disk). */
export async function loadBuildingFiles(ids = BUILDING_FILES) {
  await Promise.all(
    ids.map(resolveObjectId).map(async (id) => {
      if (FILES.has(id)) return;
      const get = async (n) => {
        const r = await fetch(`library/objects/${objectPath(id)}/${encodeURIComponent(n)}`);
        if (!r.ok) throw new Error(`${id}/${n}: ${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      };
      const entry = JSON.parse(new TextDecoder().decode(await get('entry.json')));
      FILES.set(id, { entry, mesh: readGlbMesh(await get(entry.main ?? 'object.glb')) });
    }),
  );
}

function fileOf(old) {
  const id = resolveObjectId(old); // (a scene saved with its old, flat id)
  if (FILES.has(id)) return FILES.get(id);
  if (!isNode) return null;
  // (node: read when first asked, from the disk, as tests and scripts build scenes at once)
  const fs = process.getBuiltinModule('node:fs');
  const dir = new URL(`../../public/library/objects/${objectPath(id)}/`, import.meta.url);
  try {
    const entry = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
    const F = { entry, mesh: readGlbMesh(new Uint8Array(fs.readFileSync(new URL(entry.main ?? 'object.glb', dir)))) };
    FILES.set(id, F);
    return F;
  } catch {
    return null;
  }
}

const rgb = (hex) => {
  const v = parseInt(String(hex ?? '#999999').slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

/** The prims of a building's parts from its file at voxel size h (null: its file is not read). */
export function buildingPrims(id, h) {
  const F = fileOf(id);
  if (!F?.mesh) return null;
  const { entry: E, mesh } = F;
  const parts = [], finishes = [];
  mesh.regions.forEach((R, r) => {
    const P = E.parts?.[r] ?? { material: R.material ?? 'wood', color: R.color };
    const tags = P.tags ?? [];
    const tag = (k) => tags.find((t) => t.startsWith(k + ':'))?.slice(k.length + 1);
    const q = { material: P.material ?? R.material ?? 'wood', color: rgb(P.color ?? R.color), regions: [r] };
    if (tags.includes('anchored')) q.anchored = true;
    if (tags.includes('cover')) q.cover = true;
    const vary = parseFloat(tag('vary'));
    if (Number.isFinite(vary)) q.variation = vary;
    const fin = tag('finish');
    (fin ? finishes : parts).push(fin ? { ...q, finish: fin } : q);
  });
  const { prims } = meshParts(mesh, parts, h);
  // (a finish: the surface of the voxels under it drawn as it says, their material left)
  for (const f of finishes) {
    const { prims: P } = meshParts(mesh, [{ ...f, regions: f.regions }], h);
    for (const p of P) {
      const { densityAt: _d, material, ...rest } = p;
      prims.push({ ...rest, mode: 'finish', finish: f.finish });
    }
  }
  return prims;
}

export default {
  label: 'Building (from its file)',
  about: 'A building of the 📦 library, its parts voxelized by their materials (models/buildingFile.js)',
  params: {
    id: { value: 'buildings/garage', options: BUILDING_FILES, label: 'Its file' },
  },
  build(p, { h = 0.1 } = {}) {
    const prims = buildingPrims(p.id, h);
    if (!prims) {
      console.warn(`building: ${p.id} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    return { prims };
  },
};

/**
 * A model type that is one building's file (the scenes' 'garage', 'greenhouse' …: their code builders deleted, their
 * types kept so a scene that names them stands as it did). Its file is one building: the sizes a scene gave the old
 * builder are not read (resize it in the 📦 Objects module, or place another file).
 */
export function fileBuilding(id, label, about = '') {
  return {
    label,
    about: about || `${label}: its file, public/library/objects/${id} (models/buildingFile.js)`,
    params: {},
    build(_p, { h = 0.1 } = {}) {
      const prims = buildingPrims(id, h);
      if (!prims) console.warn(`building: ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: prims ?? [] };
    },
  };
}

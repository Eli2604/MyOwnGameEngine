/**
 * The lands as heightmaps (FEAT-205 (c), WP-LANDDATA): a land of several places (the Fantasy world's dragon isle) is a
 * grid of heights above the sea in a file, and the code that wants the land's ground beyond a place's voxels samples it:
 * the sea round the places (world/gen/terrain/archipelago.js: the ocean floor and the land drawn round the place you are in), the
 * frigate's bed off her place's grid (vehicles/ship/frigateWorld.js landOf) and the voyages' depths
 * (world/transport/sea/voyages.js sceneVoyages). Read before anything that imports this module runs (top-level await,
 * the pattern of files/simFiles.js): in node from the disk, in the page and a module worker fetched next to it.
 *
 *   LAND_FILES          { <land>: its header's path under public/ }
 *   landMap(name)       → { name, height(x, z), origin: [x0, z0], cell, nx, nz, floor } or null (no map, or not read)
 *   loadLandMaps(names?)  read them again
 *   encodeHeights(h, nx, nz, scale) / decodeHeights(bytes, nx, nz, scale)   the file's encoding (tools/authoring/landMaps.mjs)
 *
 * The file: a header (public/library/lands/<land>.land.json: origin, cell, nx, nz, floor, scale, the heights' file)
 * and its heights (<land>.heights.bin): nx × nz values row by row (z, then x), each a whole number of `scale` metres
 * (int16), kept as differences (a row's first from the one above it, the rest from the one before), deflated.
 * height(x, z) is bilinear between the grid's points; outside the grid, `floor` (deep water). The heights are made
 * from the land's function by tools/authoring/landMaps.mjs (its places' voxels are still made from the function: the
 * file is that function's ground, sampled every `cell` metres).
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson, readPublicBytes } from './publicFiles.js';

export const LAND_FILES = {
  // the Fantasy world's dragon isle (tools/authoring/lands/dragonIsle.js LANDS.dragonIsle)
  dragonIsle: 'library/lands/dragonIsle.land.json',
  // the Port city's coast (tools/authoring/lands/portCoast.js LANDS.portCoast; FEAT-488, WP-AUDITPORT3: the land drawn round
  // its places, which models/portCoast.js drew by its function until round 460)
  portCoast: 'library/lands/portCoast.land.json',
};

const MAPS = {};

/** The heights (metres, Float32Array nx × nz) from the file's bytes. */
export async function decodeHeights(bytes, nx, nz, scale) {
  const raw = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  if (raw.length !== nx * nz * 2) throw new Error(`heights: ${raw.length} bytes for ${nx} × ${nz}`);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const q = new Int32Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + nx * k;
      const d = dv.getInt16(c * 2, true);
      q[c] = i ? q[c - 1] + d : k ? q[c - nx] + d : d;
    }
  const out = new Float32Array(nx * nz);
  for (let c = 0; c < out.length; c++) out[c] = q[c] * scale;
  return out;
}

/** The file's bytes (before deflating: tools/authoring/landMaps.mjs deflates them) from heights (metres) on the grid. */
export function encodeHeights(h, nx, nz, scale) {
  const q = new Int32Array(nx * nz);
  for (let c = 0; c < q.length; c++) q[c] = Math.round(h[c] / scale);
  const out = new Uint8Array(nx * nz * 2);
  const dv = new DataView(out.buffer);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + nx * k;
      const d = i ? q[c] - q[c - 1] : k ? q[c] - q[c - nx] : q[c];
      if (d < -32768 || d > 32767) throw new Error(`heights: a step of ${d * scale} m at ${i}, ${k}`);
      dv.setInt16(c * 2, d, true);
    }
  return out;
}

/** A sampler over a grid: { height(x, z), … } (bilinear; `floor` outside). */
export function landSampler(name, head, heights) {
  const [x0, z0] = head.origin;
  const { cell, nx, nz, floor } = head;
  const height = (x, z) => {
    const fx = (x - x0) / cell;
    const fz = (z - z0) / cell;
    if (!(fx >= 0 && fz >= 0 && fx <= nx - 1 && fz <= nz - 1)) return floor;
    const i = Math.min(nx - 2, Math.floor(fx));
    const k = Math.min(nz - 2, Math.floor(fz));
    const u = fx - i;
    const v = fz - k;
    const c = i + nx * k;
    const a = heights[c] + (heights[c + 1] - heights[c]) * u;
    const b = heights[c + nx] + (heights[c + nx + 1] - heights[c + nx]) * u;
    return a + (b - a) * v;
  };
  return { name, height, origin: [x0, z0], cell, nx, nz, floor };
}

/** Read the maps (all, or the names given) again. → { <name>: its sampler } of those read. */
export async function loadLandMaps(names = Object.keys(LAND_FILES)) {
  await Promise.all(names.map(async (n) => {
    try {
      const path = LAND_FILES[n];
      const head = await readPublicJson(path);
      const bytes = await readPublicBytes(path.replace(/[^/]+$/, head.heights));
      MAPS[n] = landSampler(n, head, await decodeHeights(bytes, head.nx, head.nz, head.scale));
    } catch (e) {
      delete MAPS[n];
      console.warn(`landMaps: ${LAND_FILES[n]} not read: ${e.message}`);
    }
  }));
  return MAPS;
}

/** A land's map by its name (scene.voyageLand, the frigate's `land`, the archipelago's `lands`), or null. */
export function landMap(name) {
  return (name && MAPS[name]) || null;
}

await loadLandMaps();

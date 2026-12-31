/**
 * Dunes drawn in the terrain editor: the Terrain mode's Dunes brush (world/gen/terrain/terrainLayer.js
 * applyDunes) and a terrain area's `dune` character (world/gen/terrain/terrainCharacter.js) shape the ground
 * with the Dunes scene's own dunes (world/gen/terrain/dunes.js duneField): rows of ridges across the wind, a
 * gentle windward slope, a crest, a steep slip face, a blow-out through the first row with its
 * lobe of sand behind, paths trodden through them, marram grass in tufts on the crests and sides
 * (render/shore.js draws them from world.shore).
 *
 * The material is the area's or the brush's `surface`: one of DUNE_SURFACES (sand, white sand,
 * black sand, pebbles, desert sand: world/gen/terrain/terrain.js SURFACES), painted over the dunes.
 */
import { duneField } from './dunes.js';

/** The materials dunes can be drawn in: world/gen/terrain/terrain.js SURFACES' keys. */
export const DUNE_SURFACES = {
  sand: 'Sand (sandy beach)',
  whiteSand: 'White sand (coral beach)',
  blackSand: 'Black sand (volcanic beach)',
  pebbles: 'Pebbles (shingle beach)',
  desert: 'Desert sand',
};
export const DUNE_SURFACE_KEYS = Object.keys(DUNE_SURFACES);
/** A dune's settings: rows across the wind, their height (m), the wind's direction, a blow-out,
 *  paths through them, the marram's share (0..1), the material. */
export const DUNE_DEFAULTS = { rows: 3, height: 1.4, dir: 0, blowout: true, paths: 1, marram: 0.5, surface: 'sand' };

/**
 * duneField's options (world/gen/terrain/dunes.js) for a dune field `depth` metres deep along the wind and
 * `half` metres from the middle along the rows: the blow-out through the first row at −0.42 × half,
 * the paths spread along the rows clear of it (as tools/authoring/lands/beach.js lays them for the Dunes scene).
 */
export function duneFieldOptions({ depth, rows = DUNE_DEFAULTS.rows, height = DUNE_DEFAULTS.height, blowout = true, paths = DUNE_DEFAULTS.paths, seed = 1, half = 8 }) {
  const n = Math.max(0, Math.min(6, Math.round(+paths || 0)));
  return {
    dunes: Math.max(0.5, +depth || 0.5),
    rows: Math.max(1, Math.min(8, Math.round(+rows || 1))),
    duneHeight: Math.max(0.05, +height || 0.05),
    seed,
    blowout: blowout ? { along: -half * 0.42, width: Math.min(5, Math.max(3, half * 0.22)), row: 0 } : null,
    paths: Array.from({ length: n }, (_, k) => ({ along: half * (-0.05 + (0.9 * (k + 0.5)) / n), width: 1.4 })),
  };
}

/**
 * Where dunes go "on the land" when no point is given (the assistant's placeDunes): the dry cell
 * of a terrain's field F (its cells: nx, nz, hx, hz, h) nearest the middle, ground(x, z) and
 * water(x, z) in its frame. → { x, z } or null (no dry land).
 */
export function duneSpot(F, ground, water) {
  const { nx, nz, hx, hz, h } = F;
  let best = null;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = (i - hx) * h, z = (k - hz) * h;
      if (water(x, z) > ground(x, z) + 0.02) continue; // (under water)
      const score = Math.hypot(x, z);
      if (!best || score < best.score) best = { x, z, score };
    }
  return best ? { x: best.x, z: best.z } : null;
}

/** How thick marram stands at a spot of the dunes (d: duneField's): re-exported for the tufts. */
export { marramCover } from './dunes.js';

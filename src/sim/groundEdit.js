import { MAT, MATERIALS } from './materials.js';
import { F_LIQUID } from './world.js';

/**
 * The ground's columns changed by nature's forces (PLAN3 CZ: an earthquake's fissures and
 * landslides, a meteor's crater and its rim, a tornado's scour): the terrain is a shell of voxels
 * (world/gen/terrain/terrain.js: `shell` m under the surface, hollow below), so a column lowered keeps its
 * shell (what is taken off the top is laid under its foot again: no hole through the ground ever
 * opens), and one raised simply grows thicker.
 */

/** The ground's materials (what a column of terrain is made of; a building on it is not). */
export const GROUND_NAMES = ['soil', 'grass', 'quarrySand', 'beachSand', 'whiteSand', 'blackSand', 'desertSand', 'mud', 'tephra', 'ash', 'pebbles', 'hillRock', 'bedrock', 'basalt', 'sinter', 'snow'];
/** Loose ground: it slides when the slope is steeper than it can stand (tan φ, its angle of repose). */
export const REPOSE = { soil: 0.75, grass: 0.85, quarrySand: 0.65, beachSand: 0.62, whiteSand: 0.62, blackSand: 0.65, desertSand: 0.6, mud: 0.4, tephra: 0.7, ash: 0.6, pebbles: 0.8, snow: 0.7 };

let GROUND = null, LOOSE = null;
const sets = () => {
  if (!GROUND || GROUND.length !== MATERIALS.length) {
    GROUND = new Uint8Array(MATERIALS.length);
    LOOSE = new Float32Array(MATERIALS.length);
    for (const n of GROUND_NAMES) if (MAT[n] != null) GROUND[MAT[n]] = 1;
    for (const [n, t] of Object.entries(REPOSE)) if (MAT[n] != null) LOOSE[MAT[n]] = t;
  }
  return GROUND;
};
/** Is material id ground (terrain)? */
export const isGround = (id) => !!sets()[id];
/** tan φ of loose ground (0: not loose: rock, or not ground). */
export const reposeOf = (id) => (sets(), LOOSE[id]);

/** The index of column (cx, cz)'s top voxel, or −1. */
export function topIndex(w, cx, cz) {
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return -1;
  const y = w.colTop[cx + w.nx * cz];
  return y < 0 ? -1 : cx + w.nx * (y + w.ny * cz);
}

/** Is the column's top terrain (ground, not a building, not water)? */
export function isGroundTop(w, cx, cz) {
  const i = topIndex(w, cx, cz);
  return i >= 0 && isGround(w.mat[i]) && !(w.flags[i] & F_LIQUID);
}

/** The column's solid run from its top down: { top, foot } (voxel rows). */
function run(w, cx, cz) {
  const { nx, ny } = w;
  const top = w.colTop[cx + nx * cz];
  let y = top;
  while (y > 0 && w.mat[cx + nx * (y - 1 + ny * cz)]) y--;
  return { top, foot: y };
}

/**
 * Take k voxels off the top of a column of ground (a fissure, a crater): each comes out (returned
 * as their indices before clearing when `keep` is given, for the caller to throw them), and the
 * shell is laid on again under its foot. Returns the voxels taken (0: none could be).
 */
export function lowerColumn(w, cx, cz, k, { taken = null, minY = 1 } = {}) {
  if (!isGroundTop(w, cx, cz)) return 0;
  const { nx, ny } = w;
  let n = 0;
  for (let j = 0; j < k; j++) {
    const { top, foot } = run(w, cx, cz);
    if (top <= minY) break;
    const i = cx + nx * (top + ny * cz);
    if (!isGround(w.mat[i])) break;
    // (the shell kept: a voxel of what is at the foot laid under it)
    if (foot > 0) {
      const f = cx + nx * (foot + ny * cz);
      const g = cx + nx * (foot - 1 + ny * cz);
      if (!w.mat[g]) w.setVoxel(g, w.mat[f], { color: [w.tint[f * 3] / 255, w.tint[f * 3 + 1] / 255, w.tint[f * 3 + 2] / 255], variation: 0 });
    }
    if (taken) taken.push({ mat: w.mat[i], tint: [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]], p: w.center(cx, top, cz) });
    w.clearVoxel(i);
    w.colTop[cx + nx * cz] = top - 1;
    n++;
  }
  return n;
}

/** Lay k voxels of material id (tint 0..255, or its own colour) on top of a column (a rim, a slide's toe). */
export function raiseColumn(w, cx, cz, k, id, tint = null) {
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 0;
  const { nx, ny } = w;
  let n = 0;
  for (let j = 0; j < k; j++) {
    const y = w.colTop[cx + nx * cz] + 1;
    if (y >= ny - 1) break;
    const i = cx + nx * (y + ny * cz);
    if (w.mat[i]) break;
    w.setVoxel(i, id, tint ? { color: [tint[0] / 255, tint[1] / 255, tint[2] / 255], variation: 0.04 } : {});
    w.colTop[cx + nx * cz] = y;
    n++;
  }
  return n;
}

/**
 * Move the top voxel of column a onto column b (a landslide's step): the shell under a kept. Only
 * onto ground (not into a pond's water, onto a roof or a car: it would heap on their top).
 */
export function slideTop(w, ax, az, bx, bz) {
  const i = topIndex(w, ax, az);
  if (i < 0 || !isGround(w.mat[i]) || !isGroundTop(w, bx, bz)) return false;
  const id = w.mat[i];
  const tint = [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]];
  if (!lowerColumn(w, ax, az, 1)) return false;
  raiseColumn(w, bx, bz, 1, id, tint);
  return true;
}

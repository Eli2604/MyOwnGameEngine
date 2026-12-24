import { MATERIALS } from './materials.js';
import S from '../files/rules/shatter.json' with { type: 'json' };

/**
 * A blast's block broken into bits (FEAT-242 9).
 *
 * At coarse voxels (h above SHATTER.above: an office, a town at 0.25 m) a voxel of a door or a wall
 * the blast throws would fly as one 25 cm cube and land as one again: the blast "shows its voxels".
 * Instead the block breaks into SHATTER.bits pieces of a few centimetres (sizes SHATTER.size · h),
 * each flying with the block's speed and a spread of its own, drawn and landing as a clod does
 * (sim/groundDust.js clodLanded: a scuff and a puff where a big one lands hard, then gone: the
 * splinters and the plaster are not put back into the grid as blocks). Fine voxels fly as they are.
 *
 *   shattersAt(w, i)          does voxel i break into bits when a blast throws it?
 *   shatterVoxel(sim, i, v)   take it out of the grid as its bits, at velocity v (m/s)
 *
 * Its numbers (the voxel size from which blocks break, the bits per block, their sizes and spread):
 * src/files/rules/shatter.json (FEAT-268 (9)).
 */
export const SHATTER = {
  above: S.above, // m of voxel: finer than this a voxel is a fragment already
  bits: S.bits, // bits a block breaks into
  size: S.size, // a bit's size, × h (smallest, largest)
  spread: S.spread, // m/s of scatter each bit adds to the block's velocity
  slow: S.slow, // × the block's speed (the bits do not all leave alike)
  maxDebris: S.maxDebris, // pieces in the air at most: past it a block goes as fewer bits
};

/** Does voxel i break into bits when a blast throws it (coarse voxels, not a mesh's piece)? */
export function shattersAt(w, i) {
  if (!(w.h > SHATTER.above) || !w.mat[i]) return false;
  // (a statue's piece is drawn by its mesh: it flies whole, render/statue.js)
  return !(w.flags[i] & 64) && !w.pieceOf?.has(i);
}

/** Voxel i out of the grid as SHATTER.bits small pieces at velocity v. Returns how many. */
export function shatterVoxel(sim, i, v) {
  const w = sim.world;
  if (!w.mat[i]) return 0;
  const h = w.h;
  const rnd = () => sim.rand();
  const [x, y, z] = w.coords(i);
  const c = w.center(x, y, z);
  const room = Math.max(1, Math.floor((SHATTER.maxDebris - w.debris.length) / 4));
  const n = Math.max(1, Math.min(SHATTER.bits, room));
  const tint = [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]];
  const [s0, s1] = SHATTER.size;
  const [k0, k1] = SHATTER.slow;
  for (let b = 0; b < n; b++) {
    const k = k0 + (k1 - k0) * rnd();
    const shade = 0.8 + 0.3 * rnd();
    w.debris.push({
      p: [c[0] + (rnd() - 0.5) * h * 0.8, c[1] + (rnd() - 0.5) * h * 0.8, c[2] + (rnd() - 0.5) * h * 0.8],
      v: [v[0] * k + (rnd() - 0.5) * SHATTER.spread, v[1] * k + (rnd() - 0.3) * SHATTER.spread, v[2] * k + (rnd() - 0.5) * SHATTER.spread],
      mat: w.mat[i], temp: w.temp[i], skin: w.skin[i], fuel: 0, moist: w.moist[i], melt: 0, char: w.char[i], flags: 0,
      dens: w.dens[i], owner: w.owner[i], tint: tint.map((t) => Math.min(255, Math.round(t * shade))), age: rnd(),
      size: h * (s0 + (s1 - s0) * rnd() ** 2), flake: true, clod: true, kind: MATERIALS[w.mat[i]]?.name ?? 'bits', silent: true, bit: true,
    });
  }
  w.clearVoxel(i);
  return n;
}

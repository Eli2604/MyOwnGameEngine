import { MATERIALS } from './materials.js';
import { F_GROUND } from './world.js';

/**
 * The ground laid as a ramp (FEAT-48): what is drawn and driven as the slope its voxel terraces
 * make, not as steps. One rule for the drawing (render/mesher.js: the ground's height field,
 * render/worldSurface.js) and the wheels (sim/cars.js smoothGround), so a car drives on the road
 * it is drawn on.
 *
 *   RAMPED_NAMES         the ground's materials whose terraces are ramped: earth, grass, sand,
 *                        shingle, mud, ash (not rock: an outcrop keeps its shape; not concrete,
 *                        brick, stone: a kerb, a slab, a floor stay flat)
 *   RAMPED_M             per material id: 1 ramped
 *   rampedAt(w, i)       is voxel i ramped ground: of those materials, or laid as ground by a
 *                        terrain (sim/world.js F_GROUND: its paving and asphalt, world/gen/terrain/terrain.js laid)
 *   terraceRamp(top, gx, gz, reach)
 *                        the offset (voxels, −0.5..0.5) of column (gx, gz)'s top on the ramp of its
 *                        terrace: from the next column one voxel down along x or z to the next one
 *                        voxel up (reach columns each way at most), rising linearly from half a
 *                        voxel under its top to half a voxel over it; NaN with no such edges near
 *                        (flat ground, a ridge, a cliff) or no top there. top(x, z): a column's top
 *                        in voxels (NaN: none, not ramped ground)
 *   GROUND_RAMP          the reach the wheels use and the drawing by default (render/quality.js
 *                        groundRamp: a tier's own): terraces up to about a third more than it wide
 *                        are one slope
 */
export const GROUND_RAMP = 24;
export const RAMPED_NAMES = ['soil', 'grass', 'quarrySand', 'beachSand', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'coral', 'seaweed', 'kelp', 'seagrass', 'glacierIce'];
export const RAMPED_M = Uint8Array.from(MATERIALS, (m) => (RAMPED_NAMES.includes(m.name) ? 1 : 0));

export const rampedAt = (w, i) => RAMPED_M[w.mat[i]] === 1 || (w.flags[i] & F_GROUND) !== 0;

export function terraceRamp(top, gx, gz, reach) {
  const t = top(gx, gz);
  if (t !== t) return NaN;
  let sw = 0, sf = 0;
  for (let ax = 0; ax < 2; ax++) {
    let up = 0, dn = 0, flat = 0;
    for (let sg = -1; sg <= 1; sg += 2) {
      let d = 1;
      for (; d <= reach; d++) {
        const u = ax ? top(gx, gz + sg * d) : top(gx + sg * d, gz);
        if (u === t) continue;
        if (u === t + 1 && !up) up = d;
        else if (u === t - 1 && !dn) dn = d;
        else d = -1; // (a cliff, the ground ending, or the same way twice: no ramp along this axis)
        break;
      }
      if (d > reach) flat++;
      if (d < 0) up = dn = -1;
    }
    // (one edge in reach and none the other way: that one is beyond the reach)
    if (up > 0 && dn > 0 && flat === 0) {
      sw += 1 / (up + dn - 1);
      sf += (dn - 0.5) / (up + dn - 1) / (up + dn - 1);
    } else if (up > 0 && dn === 0 && flat === 1) {
      const span = up + reach;
      sw += 1 / span;
      sf += (reach + 0.5) / span / span;
    } else if (dn > 0 && up === 0 && flat === 1) {
      const span = dn + reach;
      sw += 1 / span;
      sf += (dn - 0.5) / span / span;
    }
  }
  return sw > 0 ? sf / sw - 0.5 : NaN;
}

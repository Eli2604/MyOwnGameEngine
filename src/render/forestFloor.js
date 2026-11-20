import { MATERIALS } from '../sim/materials.js';
import { PBR, pbrVN } from './pbr.js';

/**
 * The floor of a wood (phase AV, the great forest): what lies under the trees, read from the
 * crowns over it. The simulation's ground there is soil and grass; drawn, under a broadleaf crown
 * it is leaf litter, under a pine's the needles it sheds, the grass thinning out in the shade, and
 * the tops of the rocks there mossy. In patches (a noise over the metres), never in squares.
 *
 *   canopyOf(world)            per column: { leaf, needle } (0..1), how much crown is over it
 *                              (its leaf and needle voxels, blurred over ~1.5 m); kept on the world
 *                              (`world.canopy`) until its trees change (forgetCanopy)
 *   litterAt(c, x, z, h)       0..1: how much litter covers the ground at voxel column (x, z)
 *   floorLayer(c, layer, x, z, h, onTop)  the material library's layer (render/pbr.js) a ground
 *                              voxel's surface is drawn with: soil and grass under the crowns as
 *                              litter (leaf or needle, whichever crown is over it), rock on top as moss
 *
 * render/worldSurface.js draws the ground with floorLayer; render/trees.js and render/grassFur.js
 * leave the grass's blades out (or short) where litterAt says the litter covers it.
 */

const LEAVES = MATERIALS.findIndex((m) => m?.name === 'leaves');
const NEEDLES = MATERIALS.findIndex((m) => m?.name === 'needles');
const L_SOIL = PBR.soil, L_GRASS = PBR.grass, L_ROCK = PBR.rock;
const L_LEAF = PBR.leafLitter, L_NEEDLE = PBR.needleLitter, L_MOSS = PBR.moss;

/** The crowns over every column of a world (cached on it). */
export function canopyOf(w) {
  if (w.canopy && w.canopy.trees === (w.trees?.length ?? 0)) return w.canopy;
  const { nx, ny, nz, mat, h } = w;
  const leaf = new Float32Array(nx * nz), needle = new Float32Array(nx * nz);
  let any = false;
  if (w.trees?.length)
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) {
        let i = nx * (y + ny * z);
        for (let x = 0; x < nx; x++, i++) {
          const m = mat[i];
          if (m === LEAVES) {
            leaf[x + nx * z]++;
            any = true;
          } else if (m === NEEDLES) {
            needle[x + nx * z]++;
            any = true;
          }
        }
      }
  const c = { nx, nz, h, leaf, needle, any, trees: w.trees?.length ?? 0 };
  if (any) {
    // (a crown's shade and what it sheds reach past its edge: blurred over ~1.5 m; then 0..1, a
    // metre of crown overhead is most of the cover, three all of it)
    const R = Math.max(1, Math.round(1.5 / h));
    const k = h / 1.2;
    for (const a of [leaf, needle]) {
      blur(a, nx, nz, R);
      for (let j = 0; j < a.length; j++) a[j] = 1 - Math.exp(-a[j] * k);
    }
  }
  w.canopy = c;
  return c;
}

/** Forget a world's canopy (its trees grew, fell or burnt down): made again when next asked. */
export function forgetCanopy(w) {
  w.canopy = null;
}

// a box blur, separable, radius R (in place)
function blur(a, nx, nz, R) {
  const t = new Float32Array(a.length);
  const n = 2 * R + 1;
  for (let z = 0; z < nz; z++) {
    let s = 0;
    for (let x = -R; x <= R; x++) s += a[Math.max(0, Math.min(nx - 1, x)) + nx * z];
    for (let x = 0; x < nx; x++) {
      t[x + nx * z] = s / n;
      s += a[Math.min(nx - 1, x + R + 1) + nx * z] - a[Math.max(0, x - R) + nx * z];
    }
  }
  for (let x = 0; x < nx; x++) {
    let s = 0;
    for (let z = -R; z <= R; z++) s += t[x + nx * Math.max(0, Math.min(nz - 1, z))];
    for (let z = 0; z < nz; z++) {
      a[x + nx * z] = s / n;
      s += t[x + nx * Math.min(nz - 1, z + R + 1)] - t[x + nx * Math.max(0, z - R)];
    }
  }
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** How much litter lies at column (x, z) (voxels; fractional is fine): 0 open ground .. 1 covered. */
export function litterAt(c, x, z) {
  if (!c?.any) return 0;
  const xi = Math.max(0, Math.min(c.nx - 1, Math.floor(x))), zi = Math.max(0, Math.min(c.nz - 1, Math.floor(z)));
  const j = xi + c.nx * zi;
  const cover = Math.max(c.leaf[j], c.needle[j]);
  if (cover < 0.05) return 0;
  // (in patches: a noise over a few metres and a finer one, so its edge is ragged, not the crown's
  // outline; under a full crown about a third of the ground is left to the grass, more towards its edge)
  const mx = x * c.h, mz = z * c.h;
  const n = pbrVN(mx * 0.45 + 7.1, mz * 0.45 + 3.3) * 0.7 + pbrVN(mx * 1.9 + 1.7, mz * 1.9 + 9.2) * 0.3;
  return smooth(0.2, 0.6, cover) * smooth(0.4, 0.52, n + 0.15 * (cover - 0.5));
}

/**
 * The layer a ground voxel at column (x, z) is drawn with (its own `layer` unless it is under
 * crowns). onTop: the surface is the column's top (the moss is on the rocks' tops, not their sides).
 */
export function floorLayer(c, layer, x, z, onTop = true) {
  if (!c?.any) return layer;
  if (layer !== L_SOIL && layer !== L_GRASS && layer !== L_ROCK) return layer;
  const xi = Math.max(0, Math.min(c.nx - 1, Math.floor(x))), zi = Math.max(0, Math.min(c.nz - 1, Math.floor(z)));
  const j = xi + c.nx * zi;
  // (a rock in the crowns' shade and damp: green on top wherever it is)
  if (layer === L_ROCK) return onTop && Math.max(c.leaf[j], c.needle[j]) > 0.55 ? L_MOSS : layer;
  const l = litterAt(c, x, z);
  // (bare soil takes the litter sooner than grass does)
  if (l < (layer === L_SOIL ? 0.15 : 0.5)) return layer;
  return c.needle[j] > c.leaf[j] ? L_NEEDLE : L_LEAF;
}

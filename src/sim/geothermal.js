import { MAT } from './materials.js';
import { emitInto } from './exhaust.js';

/**
 * Geothermal heat (PLAN3 CW: the Terrain editor's volcanic areas and hot springs). The sources a
 * terrain lays (world/gen/terrain/terrainCharacter.js geothermalSources → world.geothermal, in the world's
 * frame):
 *
 *  - vent    a fumarole: ~30 kW and ~10 g/s of steam into the air over it (a white plume that
 *            drifts with the wind, sim/air.js), its ground held at its heat;
 *  - ground  hot volcanic ground, a tile of ~2 m: its top voxels held at its heat (it melts the
 *            snow on it, sim/snow.js reads the voxel under the snow; it warms what stands on it),
 *            a little heat into the air (~8 W/m²K), a wisp of steam where it is over 80 °C;
 *  - spring  a hot spring's pool: its water held at its heat (~70 °C: it does not freeze, ice does
 *            not form on it), ~1.5 kW/m² of heat and ~0.6 g/s/m² of steam into the air;
 *  - lava    a pool of lava (where a volcanic area is hot enough): held molten (~1180 °C), as the
 *            magma under it would keep it; its glow and its heat are the lava's own.
 *
 * Held means: never cooler than its heat (the earth under it is an endless store), so rain, snow
 * and the night cool it only for a moment; a fire's heat adds to it as to any ground. Its voxels are
 * found once (and again when the world's geometry changed): per column within its radius, the top
 * few solid voxels (and a pool's water, and a lava pool's molten basalt).
 *
 *   stepGeothermal(sim, dt)   each step (with the heaters): the held voxels, the air's heat and steam
 */
const HOLD_DEPTH = 3; // voxels under a column's top held (hot ground)

function voxelsOf(w, g) {
  const { nx, ny, nz, h, mat } = w;
  const out = [];
  const r = g.r;
  const cx0 = Math.max(0, Math.floor((g.p[0] - r) / h)), cx1 = Math.min(nx - 1, Math.floor((g.p[0] + r) / h));
  const cz0 = Math.max(0, Math.floor((g.p[2] - r) / h)), cz1 = Math.min(nz - 1, Math.floor((g.p[2] + r) / h));
  const water = MAT.water, basalt = MAT.basalt;
  const yTop = Math.min(ny - 1, Math.ceil((g.p[1] + 1.5) / h));
  for (let cz = cz0; cz <= cz1; cz++)
    for (let cx = cx0; cx <= cx1; cx++) {
      if (Math.hypot((cx + 0.5) * h - g.p[0], (cz + 0.5) * h - g.p[2]) > r + h * 0.5) continue;
      // from a little over its top down: its water (a spring), its molten basalt (lava), its ground
      let solid = 0;
      for (let y = yTop; y >= 1 && solid < HOLD_DEPTH; y--) {
        const i = cx + nx * (y + ny * cz);
        const m = mat[i];
        if (!m) continue;
        if (m === water) {
          if (g.kind === 'spring') out.push(i);
          continue;
        }
        if (g.kind === 'lava' && m === basalt) {
          out.push(i);
          solid++;
          continue;
        }
        // (not a tree, a boulder or a hut standing on it: the ground is the terrain's own)
        if (g.owner >= 0 && w.owner[i] !== g.owner) {
          if (solid) break;
          continue;
        }
        out.push(i);
        solid++;
      }
    }
  return Int32Array.from(out);
}

/** Each step: the geothermal sources' voxels held at their heat, their heat and steam into the air. */
export function stepGeothermal(sim, dt) {
  const w = sim.world;
  const G = w.geothermal;
  if (!G?.length || !(dt > 0)) return;
  const { temp, skin } = w;
  const fresh = w.geoSeen !== w.geomVersion;
  if (fresh) w.geoSeen = w.geomVersion;
  const X = { heat: 0, water: 0, soot: 0, fuel: 0 };
  for (const g of G) {
    if (fresh || !g.voxels) g.voxels = voxelsOf(w, g);
    const T = g.kind === 'lava' ? Math.max(g.T, 1180) : g.T;
    const V = g.voxels;
    for (let n = 0; n < V.length; n++) {
      const i = V[n];
      if (!w.mat[i]) continue;
      if (temp[i] < T) temp[i] = T;
      if (skin && skin[i] < T) skin[i] = T;
    }
    if (g.heat > 0 || g.steam > 0) {
      X.heat = g.heat;
      X.water = g.steam;
      // (into the air cell just over it: a vent's plume, a pool's steam, the ground's warmth)
      emitInto(sim, [g.p[0], g.p[1] + w.h * 1.5, g.p[2]], X, dt);
    }
  }
}

import { MATERIALS } from './materials.js';
import { traceVoxels } from '../ai/sight.js';

/**
 * A laser cutter (PLAN2 G): a beam from the hand along the aim, to the first solid within its
 * reach; it cuts a slot through what it hits as fast as its power melts and blows out the kerf:
 * the energy for a cut through a voxel (its kerf across a voxel's face, J/m² of cut by the
 * material: wood and foam fast, glass and brick slower, steel slowest), the voxel gone once the cut
 * through it is through (a slot of voxels: what it frees falls, sim/simulation.js checkSupport). It
 * heats what it cuts (steel glows), throws sparks (w.laserBeams: render/laser.js) and is heard.
 */
export const CUTTER = { power: 12000, reach: 3 }; // W of beam (a heavy handheld unit), m
/** J per m² of cut (the kerf, a few mm wide, through the material): what the beam must give. */
export const CUT_ENERGY = {
  steel: 6e6, deckSteel: 6e6, aluminium: 2.5e6, copper: 5e6, brass: 4e6,
  concrete: 3e6, brick: 2.5e6, stone: 3.5e6, ashlar: 3.5e6, basalt: 4e6, glass: 1.2e6, ceramic: 2e6, tiles: 2e6,
  wood: 4e5, oak: 5e5, pine: 3.5e5, willow: 3.5e5, plaster: 6e5, ceilingTile: 2e5, plastic: 2e5, rubber: 3e5, foam: 5e4, fabric: 5e4, paper: 3e4,
};
const DEFAULT_E = 2e6;

/** The energy to cut through voxel i (J): its face's area of kerf. */
export function cutEnergy(w, i) {
  const name = MATERIALS[w.mat[i]]?.name;
  return (CUT_ENERGY[name] ?? DEFAULT_E) * w.h * w.h;
}

/**
 * The beam this step from `from` towards `to` (its reach at most): what it hits, how far the cut
 * through it is, whether it went through. opts: { power (W), reach (m), by }.
 */
export function laserCut(sim, from, to, dt, opts = {}) {
  const w = sim.world;
  const P = opts.power ?? CUTTER.power;
  const R = opts.reach ?? CUTTER.reach;
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const L = Math.hypot(...d) || 1;
  const end = [from[0] + (d[0] / L) * R, from[1] + (d[1] / L) * R, from[2] + (d[2] / L) * R];
  let hit = -1, hitAt = end;
  traceVoxels(w, from, end, (i, len, t) => {
    if (!w.mat[i]) return false;
    hit = i;
    hitAt = [from[0] + (end[0] - from[0]) * t, from[1] + (end[1] - from[1]) * t, from[2] + (end[2] - from[2]) * t];
    return true;
  });
  const out = { from: from.slice(), to: hitAt, hit, cut: 0, through: false, material: hit >= 0 ? MATERIALS[w.mat[hit]].name : null, by: opts.by ?? null, t: w.time ?? 0 };
  // (the beams of the last moments: what is drawn, render/laser.js; older ones dropped)
  const B = (w.laserBeams ??= []);
  while (B.length && B[0].t < out.t - 0.3) B.shift();
  if (B.length > 64) B.shift();
  B.push(out);
  if (hit < 0) return out;
  const prog = (w.cutProgress ??= new Map());
  const E = cutEnergy(w, hit);
  const c = (prog.get(hit) ?? 0) + (P * dt) / E;
  // it heats what it cuts: the kerf's edges glow (a share of the power stays in the voxel)
  const M = MATERIALS[w.mat[hit]];
  const mass = (M.density ?? 1000) * w.h ** 3;
  w.temp[hit] = Math.min(M.meltingPoint ?? 1500, w.temp[hit] + (0.15 * P * dt) / (mass * (M.specificHeat ?? 900)));
  out.cut = Math.min(1, c);
  if (c >= 1) {
    prog.delete(hit);
    w.clearVoxel(hit);
    w.structureDirty = true;
    out.through = true;
    w.cutCount = (w.cutCount ?? 0) + 1;
  } else prog.set(hit, c);
  return out;
}


import { stirWingAir } from '../wingAir.js';
import { stirVortexAir } from '../wingVortexAir.js';

/**
 * The velocity pushed into the GPU's air grid each step (FEAT-364, WP-WASH4): the GPU's velocity kernel lays every
 * cell's velocity afresh and then adds a pushed velocity, 3 a cell (sim/gpu/airKernels.js velocity, its G_SUCK slot
 * and FLAG_SUCK: once only a vacuum's suction through a hull breach). The wings' push (sim/wingAir.js stirWingAir) and
 * their trailing vortices (sim/wingVortexAir.js stirVortexAir) are written into it here, as the CPU step writes them
 * into vx, vy, vz after its own velocity step (sim/air.js), the vacuum's suction under them: so the GPU grid's smoke,
 * steam and gas move with the wings as the CPU grid's do. Bounded and decaying as on the CPU (their own rules: each
 * cell's push at most grid.maxU, a source gone held then faded, the vortices' cells at most grid.maxVisits a step);
 * the cells written marked the same, so sim/airAt.js does not add them again where the grid carries them.
 *
 * w.airPush (Float32Array, 3 × NA) is the array sim/gpu/airLayout.js mirrors up (only the blocks that changed go up);
 * w.airPushOn whether the kernel adds it this step. Only the cells written last step are cleared (not all of a big
 * grid), unless the vacuum's suction is copied in whole.
 *
 *   gpuAirPush(w)   before each GPU air step (sim/gpu/gpuAir.js step): → w.airPush, or null when nothing pushes
 */
export function gpuAirPush(w) {
  const NA = w.NA;
  const suck = w.vacuum && w.suck?.length === 3 * NA ? w.suck : null;
  const WA = w.wingAir, V = w.vortex;
  const wings = !!(w.wingSrc?.length || WA?.seen?.size || WA?.cells?.length);
  const vort = !!(V && (V.segs?.length || V.cells?.length));
  let P = w.airPush;
  if (!wings && !vort && !P) {
    w.airPushOn = false;
    return null;
  }
  const done = (w.airPushCells ??= []);
  if (!P || P.length !== 3 * NA) {
    P = w.airPush = new Float32Array(3 * NA);
    done.length = 0;
  } else if (!suck) {
    // (only the cells written last time, not all of a big grid; all of it after the vacuum's suction)
    if (w.airPushSuck) P.fill(0);
    else for (const a of done) P[a * 3] = P[a * 3 + 1] = P[a * 3 + 2] = 0;
  }
  done.length = 0;
  if (suck) P.set(suck);
  w.airPushSuck = !!suck;
  stirWingAir(w, P);
  if (V) stirVortexAir(w, P);
  for (const L of [w.wingAir?.cells, w.vortex?.cells]) if (L) for (const a of L) done.push(a);
  w.airPushOn = !!suck || done.length > 0;
  return P;
}

import HORIZON from '../files/rules/horizon.json' with { type: 'json' };
import { nearestStation } from '../sim/river.js';
import { voxelFlowAt } from '../sim/voxelFlow.js';

/**
 * The one small-water shader (FEAT-335, the AAA roadmap's A11): ponds, streams, rivers and the races (voxel water,
 * render/waterSurface.js InlandWaterRenderer) and the ground's sheet of water (its ponds, the run-off and floods,
 * render/rainPuddles.js) draw their surface with the same GLSL: ripples carried along the water's flow (two layers half
 * a period apart, so the pattern never stretches), rougher with streaks of foam the faster it runs, over the optics of
 * render/waterOptics.js (refraction through it to the bed, absorption and scattering by its depth, the Fresnel
 * mirror). The sea keeps its own (render/ocean.js). Numbers: src/files/rules/horizon.json smallWater.
 *
 *   SMALL_WATER_SHADER         the patch's name both surfaces carry (render/shaderPatch.js patchesOf)
 *   SMALL_WATER_GLSL           swFlow(p, flow, time, depth) -> vec4(the normal's tilt x, z; foam; unused): needs WATER_GLSL's wNoise
 *   smallWaterFlow(w, x, z)    the flow drawn at (x, z): [vx, vz] (m/s) along the nearest water path's stations (its
 *                              direction from the path, its speed the simulation's, or its kind's before it has run);
 *                              elsewhere the voxel water's own flow where it runs (sim/voxelFlow.js, FEAT-26: a breach's flood);
 *                              [0, 0] on still water (a pond, a path with no source, one dammed to nothing)
 *   smallWaterCost()           the noise lookups a pixel at most
 */
export const SMALL_WATER = HORIZON.smallWater;
export const SMALL_WATER_SHADER = 'smallWater';

/** The speed a path's water is drawn at where the simulation has none yet (m/s). */
export const pathSpeed = (r) => {
  const P = r.path ?? r; // (a terrain's water path: its kind and source under path; a waterfall's river: none)
  if (P.source === 'none' || r.flow === 0) return 0;
  return SMALL_WATER.kindSpeed[P.kind] ?? SMALL_WATER.kindSpeed.river;
};

/** The flow drawn at (x, z): along the nearest water path within its channel (see the top of this file). */
export function smallWaterFlow(w, x, z, out = [0, 0]) {
  out[0] = out[1] = 0;
  for (const r of w.rivers ?? []) {
    if (!r.stations?.length) continue;
    const k = nearestStation(r, x, z);
    if (k < 0) continue;
    const s = r.stations[k];
    const dx = x - s.p[0], dz = z - s.p[2];
    const along = dx * s.t[0] + dz * s.t[2];
    const lat = -dx * s.t[2] + dz * s.t[0];
    if (Math.abs(along) > 1.2 || Math.abs(lat) > (s.half ?? 1) + 0.5) continue;
    const sim = r.v?.[k];
    const sp = Math.min(SMALL_WATER.maxSpeed, sim != null && Math.abs(sim) > SMALL_WATER.still ? sim : r.v && r.blockedAt >= 0 && k >= r.blockedAt ? 0 : pathSpeed(r));
    // (slower towards its banks, as the current is: sim/river.js riverCurrent)
    const prof = 1 - 0.3 * Math.min(1, (lat / Math.max(0.3, s.half ?? 1)) ** 2);
    out[0] += s.t[0] * sp * prof;
    out[1] += s.t[2] * sp * prof;
    break;
  }
  // (off the paths: the voxel water's own velocity, FEAT-26)
  if (!out[0] && !out[1] && w.voxelFlow?.awake) {
    voxelFlowAt(w, x, z, out);
    const sp = Math.hypot(out[0], out[1]);
    if (sp > SMALL_WATER.maxSpeed) (out[0] *= SMALL_WATER.maxSpeed / sp), (out[1] *= SMALL_WATER.maxSpeed / sp);
  }
  return out;
}

/** Noise lookups a pixel the shader takes at most: 6 for the two layers' ripples (a value and its two neighbours each), 2 for the streaks. */
export const smallWaterCost = () => 8;

/**
 * swFlow(p, flow, time, depth): the ripples running water carries, p the surface's point (world x, z, m), flow its
 * velocity (m/s); x, y: the normal's tilt (add to its x and z), z: foam in streaks along it (0..1), w: 1 where it runs.
 */
export const SMALL_WATER_GLSL = /* glsl */ `
vec4 swFlow(vec2 p, vec2 flow, float time, float depth) {
  float pv = length(flow);
  if (pv <= ${SMALL_WATER.still.toFixed(3)}) return vec4(0.0);
  vec2 fd = flow / pv;
  vec2 fs = vec2(-fd.y, fd.x);
  vec2 uv = vec2(dot(p, fd), dot(p, fs));
  float ph = fract(time / ${SMALL_WATER.period.toFixed(2)});
  float spd = min(pv, ${SMALL_WATER.maxSpeed.toFixed(2)});
  vec2 o1 = vec2(-spd * ph * ${SMALL_WATER.period.toFixed(2)}, 0.0), o2 = vec2(-spd * fract(ph + 0.5) * ${SMALL_WATER.period.toFixed(2)}, 0.0);
  float bl = abs(ph * 2.0 - 1.0);
  float e = 0.03;
  float n1 = wNoise((uv + o1) * vec2(5.0, 11.0)), n2 = wNoise((uv + o2) * vec2(5.0, 11.0) + 7.3);
  float n1x = wNoise((uv + o1 + vec2(e, 0.0)) * vec2(5.0, 11.0)), n2x = wNoise((uv + o2 + vec2(e, 0.0)) * vec2(5.0, 11.0) + 7.3);
  float n1y = wNoise((uv + o1 + vec2(0.0, e)) * vec2(5.0, 11.0)), n2y = wNoise((uv + o2 + vec2(0.0, e)) * vec2(5.0, 11.0) + 7.3);
  float gx = mix(n1x - n1, n2x - n2, bl) / e, gy = mix(n1y - n1, n2y - n2, bl) / e;
  float amp = 0.05 * smoothstep(0.02, 0.6, pv);
  vec2 g = (fd * gx + fs * gy) * amp;
  // (the foam in streaks drawn out along the flow, a metre long and a few centimetres across)
  float s1 = wNoise((uv + o1) * vec2(1.1, 9.0) + 3.1), s2 = wNoise((uv + o2) * vec2(1.1, 9.0) + 11.7);
  float foam = smoothstep(0.7, 0.95, mix(s1, s2, bl)) * smoothstep(0.5, 1.8, pv) * smoothstep(0.004, 0.02, depth) * 0.8;
  return vec4(-g.x, -g.y, foam, 1.0);
}
`;

/**
 * Give a water surface's material the small-water shader (a patch named SMALL_WATER_SHADER: SMALL_WATER_GLSL put in
 * with the fragment shader's declarations, after the patch that brings render/waterOptics.js WATER_GLSL in at
 * <common>). Its own patch then calls swFlow. Returns the material.
 */
export function useSmallWater(material, patchShader) {
  return patchShader(material, SMALL_WATER_SHADER, (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${SMALL_WATER_GLSL}`);
  });
}

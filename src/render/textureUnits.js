import RULES from '../files/rules/textureUnits.json' with { type: 'json' };
import { programSettled } from './gpuAdapter.js';

/**
 * Texture units against the GPU's (FEAT-280; the numbers: src/files/rules/textureUnits.json).
 *
 * three.js gives each sampler of a program a unit of its own (the vertex shader's as well: the sea's
 * wake read there still takes one) and stops at renderer.capabilities.maxTextures ("Trying to use 17
 * texture units while this GPU supports only 16": that map reads nothing). Every lit program has, on
 * top of its own maps, the shadow map of every light casting one: the sun's and the light rig's
 * (render/lightRig.js: made once at the start tier's counts, kept in the scene so no shader compiles
 * again). On the Radeon 780M (16) the sea (render/ocean.js: nine of its own, the environment and
 * three's dfgLUT) with the sun's and the rig's five (two point, three spot at `high`) asked for 17.
 *
 *   fitLightCounts(counts, maxTextures, rules, sunMaps)  // the rig's counts with its shadow slots fitted to the GPU
 *                                        // (sunMaps: the sun's maps beyond its own, 1 with the near cascades' atlas, FEAT-346)
 *   programUnits(program)                // the units a compiled program takes (its sampler uniforms)
 *   overBudget(renderer)                 // the programs over the GPU's units: [{ name, units, samplers }]
 *                                        // (.waiting: the programs still compiling, not read yet: call again later)
 *
 * (WP-SHADERCOST2) overBudget reads a program's uniforms only once its compile is known done (gpuAdapter.js
 * programSettled: three's isReady, the driver's completion status, a poll that never waits): reading them (three's
 * getUniforms, its first use: the uniforms, the link status) waits for the driver, and this walk ran over every program
 * each time their count changed, the figure's among them a moment after the view's precompile started it: the pasture's
 * page held 104 s on ANGLE/D3D11 behind a background compile that was meant to keep it going. Each program read once.
 */

// (the GL sampler types: 2D, 3D, cube, 2D shadow, 2D array, array shadow, cube shadow, and the int/uint ones)
const SAMPLERS = new Set([0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dca, 0x8dcb, 0x8dcc, 0x8dcf, 0x8dd2, 0x8dd3, 0x8dd4, 0x8dd7]);

export const TEXTURE_UNITS = RULES;

/**
 * The light rig's counts with its shadow slots fitted to a GPU of `maxTextures` units: what the heaviest
 * material and the sun's map leave (RULES), the point lights' shadows given up first, then the spots'.
 * Unknown units (node, no renderer): the counts as they are.
 */
export function fitLightCounts(counts, maxTextures, rules = RULES, sunMaps = 0) {
  const out = { ...counts };
  if (!(maxTextures > 0)) return out;
  let room = Math.max(0, maxTextures - rules.heaviestOwn - rules.directionalShadows - sunMaps);
  let used = (out.pointShadows ?? 0) + (out.spotShadows ?? 0);
  for (const k of rules.dropFirst) {
    while (used > room && out[k] > 0) {
      out[k]--;
      used--;
    }
  }
  return out;
}

/** The texture units a compiled three.js program takes: its sampler uniforms (an array's every element). */
export function programUnits(program) {
  const seq = program?.getUniforms?.()?.seq ?? [];
  const names = [];
  let n = 0;
  const walk = (list) => {
    for (const u of list) {
      if (u.seq) walk(u.seq);
      else if (SAMPLERS.has(u.type)) {
        n += u.size ?? 1;
        names.push(u.id);
      }
    }
  };
  walk(seq);
  return { units: n, samplers: names };
}

const told = new Set();
const unitsOf = new WeakMap(); // program -> programUnits (read once, when it was ready)
/**
 * The programs of `renderer` over its GPU's units, each said once in the console with its samplers (so
 * the one that asks too much is named, not only three's count). Those still compiling are left for a later
 * call (out.waiting their count): never queried before they are done.
 */
export function overBudget(renderer) {
  const max = renderer?.capabilities?.maxTextures ?? 0;
  const out = [];
  out.waiting = 0;
  if (!max) return out;
  for (const p of renderer.info?.programs ?? []) {
    let u = unitsOf.get(p);
    if (!u) {
      if (!programSettled(p)) {
        out.waiting++;
        continue;
      }
      unitsOf.set(p, (u = programUnits(p)));
    }
    const { units, samplers } = u;
    if (units <= max) continue;
    out.push({ name: p.name, units, samplers });
    const key = `${p.name}|${p.cacheKey}`;
    if (!told.has(key)) {
      told.add(key);
      console.warn(`texture units: ${p.name} takes ${units} of the GPU's ${max}:`, samplers.join(', '));
    }
  }
  return out;
}

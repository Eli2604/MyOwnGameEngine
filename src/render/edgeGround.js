import { LIVE } from './quality.js';
import { MATERIALS } from '../sim/materials.js';
import { pbrOfMaterial, material } from './pbr.js';
import { SNOW_COVER } from './archipelago.js';

/**
 * The land round a scene's box (render/view.js `ground`): the scene's own ground carried on past
 * its edge, at its height and in its material, fading into the haze towards the horizon (where it
 * was a flat brown plane under the box's edge: a band of a different ground at a step under the
 * grass, a hard line against the sky).
 *
 * edgeGround(world) -> { y (m: the ground's surface along the box's edge), layer (render/pbr.js),
 *   snow (m: the snow lying along the edge as the scene starts, sim/snow.js) }
 *   or null (no ground along its edge: a sea, a ship, a room, a box with nothing at its sides).
 * Snow lying in the scene lies on the land round it too: the edge's material whitens with the
 *   scene's snow cover as it is now (render/archipelago.js SNOW_COVER, from render/snow.js: it
 *   melts off out there as it melts in the scene), the plane raised by its depth (no step at the
 *   box's edge). EDGE_SNOW: the colour and how it settles (the shader's: for the tests).
 * (a scene's view.edge names another: grass round a range of beaten earth; render/view.js edgeLayer)
 * edgeMaterial(layer) -> the material library's material for it (cached), fading by distance to
 *   the fog's colour between uEdgeFade.x and .y metres (view-space depth; set per scene).
 */
export function edgeGround(world) {
  const { nx, ny, nz, mat } = world;
  if (!nx || !nz || !mat) return null;
  const step = Math.max(1, Math.round(Math.max(nx, nz) / 64));
  const tops = [];
  const count = new Map();
  let samples = 0;
  const probe = (x, z) => {
    samples++;
    for (let y = ny - 1; y >= 0; y--) {
      const m = mat[x + nx * (y + ny * z)];
      if (!m) continue;
      const M = MATERIALS[m];
      if (!M || M.fluidity >= 0.95) return; // (water at the edge: not a ground)
      tops.push(y);
      const layer = pbrOfMaterial(M.name);
      count.set(layer, (count.get(layer) ?? 0) + 1);
      return;
    }
  };
  for (let x = 0; x < nx; x += step) {
    probe(x, 0);
    probe(x, nz - 1);
  }
  for (let z = step; z < nz - 1; z += step) {
    probe(0, z);
    probe(nx - 1, z);
  }
  if (tops.length < samples * 0.6) return null;
  tops.sort((a, b) => a - b);
  // (the most common top along the edge: the ground's level, not a wall's top that reaches it)
  const yTop = tops[Math.floor(tops.length * 0.35)];
  let layer = 'soil';
  let best = 0;
  for (const [k, n] of count)
    if (n > best) {
      best = n;
      layer = k;
    }
  if (!GROUNDS.has(layer)) layer = layer === 'concrete' || layer === 'asphalt' || layer === 'paving' ? 'gravel' : 'soil';
  return { y: (yTop + 1) * world.h, layer, snow: edgeSnow(world) };
}

/** The mean depth (m) of the snow lying along the box's edge (0: none). */
export function edgeSnow(world) {
  const S = world.snow;
  if (!S?.depth?.length) return 0;
  let sum = 0, n = 0;
  const take = (j) => {
    if (!S.cover[j]) return;
    sum += S.depth[j];
    n++;
  };
  for (let x = 0; x < S.sx; x++) take(x), take(x + S.sx * (S.sz - 1));
  for (let z = 1; z < S.sz - 1; z++) take(S.sx * z), take(S.sx - 1 + S.sx * z);
  return n ? sum / n : 0;
}

/** The snow over the land round a scene: its colour (linear), its roughness; how much of the ground it hides for a cover (0..1) and a hollow's depth (0..1: the ground's height, render/pbr.js pbr.h). */
export const EDGE_SNOW = {
  color: [0.9, 0.92, 0.96],
  roughness: 0.78,
  amount: (cover, h = 0.5) => {
    const e = Math.max(0, Math.min(1, cover * 1.25 - 0.3 * (1 - h)));
    const t = Math.min(1, e / 0.35);
    return t * t * (3 - 2 * t);
  },
};

/** The layers a land round a scene can be (anything else: earth, or gravel round a paved yard). */
const GROUNDS = new Set(['soil', 'grass', 'sand', 'gravel', 'rock', 'moss', 'leafLitter', 'needleLitter', 'snow']);

const mats = new Map();
export function edgeMaterial(layer) {
  if (mats.has(layer)) return mats.get(layer);
  const m = material(layer, { scale: 1 });
  m.polygonOffset = true;
  m.polygonOffsetFactor = 2;
  m.polygonOffsetUnits = 4;
  // (the library's compile assigns its uniforms, this one with them)
  m.userData.pbrUniforms.uEdgeFade = { value: [200, 1200] };
  // (the scene's snow cover, live: the land round it under the same snow)
  m.userData.pbrUniforms.uEdgeSnow = SNOW_COVER.uSnowCover;
  const base = m.onBeforeCompile;
  const C = EDGE_SNOW.color.map((v) => v.toFixed(3)).join(', ');
  m.onBeforeCompile = function (sh, r) {
    base.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uEdgeFade;\nuniform float uEdgeSnow;')
      .replace(
        '#include <lights_physical_fragment>',
        `{
  // snow over the ground: in its hollows first, all of it as the cover is whole; bright, a little
  // blue, matt, its surface smoother than the ground under it (EDGE_SNOW)
  float eN = fract(sin(dot(floor(vPbrP.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
  float eSnow = smoothstep(0.0, 0.35, clamp(uEdgeSnow * 1.25 - 0.3 * (1.0 - pbr.h) - 0.08 * eN, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${C}) * (0.95 + 0.05 * eN), eSnow);
  roughnessFactor = mix(roughnessFactor, ${EDGE_SNOW.roughness.toFixed(2)}, eSnow);
  metalnessFactor = mix(metalnessFactor, 0.0, eSnow);
  normal = normalize(mix(normal, nonPerturbedNormal, eSnow * 0.85));
}
#include <lights_physical_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(uEdgeFade.x, uEdgeFade.y, vFogDepth));
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'pbr|world|false|edgeGround|snow';
  mats.set(layer, m);
  return m;
}

/** The fade's distances (m) for a scene of this diagonal: from twice its size to the plane's edge. */
export function setEdgeFade(m, diag) {
  m.userData.pbrUniforms.uEdgeFade.value = [Math.max(60, diag * 1.5), Math.max(400, diag * 10) * LIVE.viewReach];
}

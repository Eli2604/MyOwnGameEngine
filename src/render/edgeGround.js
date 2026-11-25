import { LIVE } from './quality.js';
import { MATERIALS } from '../sim/materials.js';
import { pbrOfMaterial, material } from './pbr.js';

/**
 * The land round a scene's box (render/view.js `ground`): the scene's own ground carried on past
 * its edge, at its height and in its material, fading into the haze towards the horizon (where it
 * was a flat brown plane under the box's edge: a band of a different ground at a step under the
 * grass, a hard line against the sky).
 *
 * edgeGround(world) -> { y (m: the ground's surface along the box's edge), layer (render/pbr.js) }
 *   or null (no ground along its edge: a sea, a ship, a room, a box with nothing at its sides).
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
  return { y: (yTop + 1) * world.h, layer };
}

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
  const base = m.onBeforeCompile;
  m.onBeforeCompile = function (sh, r) {
    base.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uEdgeFade;')
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(uEdgeFade.x, uEdgeFade.y, vFogDepth));
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'pbr|world|false|edgeGround';
  mats.set(layer, m);
  return m;
}

/** The fade's distances (m) for a scene of this diagonal: from twice its size to the plane's edge. */
export function setEdgeFade(m, diag) {
  m.userData.pbrUniforms.uEdgeFade.value = [Math.max(60, diag * 1.5), Math.max(400, diag * 10) * LIVE.viewReach];
}

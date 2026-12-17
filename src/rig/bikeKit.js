import * as THREE from 'three';
import { patchShader } from '../render/shaderPatch.js';
import { matUnique } from '../render/materials.js';
import { rigOf } from './rigFiles.js';

/**
 * The one material the two-wheelers are drawn with (rig/motorcycleMesh.js), and their looks (the rig file's). Every
 * moving group of a bike (its frame, the steering, each wheel, a bicycle's cranks) is ONE merged geometry and so one
 * draw call: what differs between its parts (painted plastic, brushed and anodised alloy, chrome, rubber, the lamp's
 * glass, the mud on the lower parts) is in its vertices (its file's regions' looks, laid into them as it is drawn),
 * not in separate materials.
 *
 *   bikeMaterial(detail)        the shared material: MeshStandardMaterial (detail < 2) or, on high and
 *                               ultra, MeshPhysicalMaterial with a clear coat on the paint; per vertex:
 *                               colour, aPbr (roughness, metalness, mud, clear coat), aEmit (emission)
 *   LOOK                        the rig file's looks (public/examples/rigs/motorcycle.rig.json)
 *
 * The mud: aPbr.z is how much a part takes (tyres all of it, the frame's lower parts more than its
 * upper); the shader lays it as splashes from a noise of the part's own position (so it sticks to
 * a turning wheel), clumped and darker where thick, matte (no metal, no clear coat under it).
 */

/* ---------------------------------------------------------------- the looks */
const c = (hex) => new THREE.Color(hex);
/**
 * The looks (the rig file's: public/examples/rigs/motorcycle.rig.json looks): each { color, rough, metal, mud,
 * clear, emit }; one with tint is a function of the colour given (its default the file's color).
 */
const look = (L) => {
  const { tint: t, color, ...rest } = L;
  return t ? (hex = color ?? undefined) => ({ color: c(hex), ...rest }) : { color: c(color), ...rest };
};
export const LOOK = Object.fromEntries(Object.entries(rigOf('motorcycle').looks).map(([k, L]) => [k, look(L)]));
/** A look with some of it changed. */
export const tint = (look, o) => ({ ...look, ...o });

/* ---------------------------------------------------------------- the material */
const MATS = new Map();
const NOISE = /* glsl */ `
varying vec4 vPbr; varying float vEmit; varying vec3 vObj;
float bkH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bkN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bkH(i), bkH(i + vec3(1,0,0)), f.x), mix(bkH(i + vec3(0,1,0)), bkH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bkH(i + vec3(0,0,1)), bkH(i + vec3(1,0,1)), f.x), mix(bkH(i + vec3(0,1,1)), bkH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/**
 * The bikes' material for a detail level (0..2): shared by every bike (the paint is in the
 * vertices), so it is one shader program whatever the number of bikes.
 */
export function bikeMaterial(detail = 1) {
  const key = detail >= 2 ? 'physical' : 'standard';
  if (MATS.has(key)) return MATS.get(key);
  const m = key === 'physical'
    ? matUnique('carPaint', { vertexColors: true, color: 0xffffff, rough: 1, metal: 1, clearcoatRoughness: 0.08 })
    : matUnique('paint', { vertexColors: true, color: 0xffffff, rough: 1, metal: 1 });
  m.name = 'bike-' + key;
  m.customProgramCacheKey = () => 'bikeKit-' + key;
  patchShader(m, 'bikeKit:137', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPbr; attribute float aEmit; varying vec4 vPbr; varying float vEmit; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr; vEmit = aEmit; vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // the mud: splashes from a noise of the part's own position, thicker (darker, clumped) where the part takes more
  float bkN1 = bkN(vObj * 7.0) * 0.55 + bkN(vObj * 23.0) * 0.3 + bkN(vObj * 71.0) * 0.15;
  float bkAmt = vPbr.z;
  float bkMud = smoothstep(1.02 - bkAmt, 1.18 - bkAmt, bkN1 + 0.25 * bkAmt);
  float bkDust = bkAmt * 0.45 * (1.0 - bkMud);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.25, 0.19), bkDust * 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.082, 0.058) * (0.75 + 0.5 * bkN(vObj * 140.0)), bkMud);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPbr.x;
  // (brushed alloy: fine streaks in the roughness; the mud matte)
  roughnessFactor += (bkN(vObj * vec3(600.0, 6.0, 6.0)) - 0.5) * 0.14 * vPbr.y;
  roughnessFactor = mix(roughnessFactor, 0.97, max(bkMud, bkDust * 0.6));`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y * (1.0 - bkMud);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEmit;');
    if (key === 'physical')
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
    material.clearcoat *= vPbr.w * (1.0 - bkMud) * (1.0 - bkDust);
  #endif`);
  });
  MATS.set(key, m);
  return m;
}

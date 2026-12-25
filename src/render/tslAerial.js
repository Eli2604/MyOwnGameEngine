import * as THREE from 'three';
import {
  Fn, float, int, vec2, vec3, vec4, uniform, uniformArray, output, positionWorld, cameraPosition, rangeFogFactor, densityFogFactor,
  normalize, clamp, renderGroup, acos, asin, dot, mix, exp, length, max, min, floor, select,
} from 'three/tsl';
import { AERIAL, AERIAL_BINS, AERIAL_ROWS } from './aerialPerspective.js';

/**
 * The aerial perspective on the WebGPU path (FEAT-332, AAA roadmap A15; FEAT-345's render/aerialPerspective.js on WebGL):
 * the far land fading to the sky's colour that way, the blue lost first, in the scene's fog slot (scene.fogNode), so
 * every node material that takes fog (three's conversions of the library's, the PBR sets', the voxels', the trees', the
 * figures' materials and this path's own ports) gets it, as every material with three's fog chunks does on WebGL.
 *
 *   aerialFogNode(fogOf)   the node: fogOf() the scene's fog of the moment (THREE.FogExp2, THREE.Fog or null: render/view.js
 *                          builds a new one each weather), read with the aerial perspective's own uniforms (AERIAL: the
 *                          strength and fog's share, the sun's horizontal direction, the extinction per channel, the
 *                          sky's table) each render. The same sums as AERIAL_FRAGMENT: the air's light in front of what is
 *                          drawn, then the fog over it in the sky's colour by its share; no fog, no aerial perspective.
 *                          node.aerial: its uniforms (tests): { apParams, apExt, apSky, fogColor, fogK }
 *   fogUniforms(fog, c, K) the scene's fog read into them
 */
const [NA, NR] = AERIAL_BINS;
const ROWS = AERIAL_ROWS;

/** The scene's fog into the uniforms: fogK x the kind (0 none, 1 exp², 2 range), y the density, z near, w far. */
export function fogUniforms(fog, color, K) {
  if (fog?.isFogExp2) K.set(1, fog.density, 0, 0);
  else if (fog?.isFog) K.set(2, 0, fog.near, fog.far);
  else K.set(0, 0, 0, 0);
  if (fog) color.copy(fog.color);
  return K;
}

export function aerialFogNode(fogOf = () => null) {
  const U = (v) => uniform(v).setGroup(renderGroup);
  const fogColor = U(new THREE.Color()), fogK = U(new THREE.Vector4());
  const apParams = U(new THREE.Vector4(0, 0, 1, 0)), apExt = U(new THREE.Vector3());
  const sky = Array.from({ length: NA * NR }, () => new THREE.Vector3());
  const apSky = uniformArray(sky, 'vec3').setGroup(renderGroup);
  fogK.onRenderUpdate(() => void fogUniforms(fogOf(), fogColor.value, fogK.value));
  // (no fog: no aerial perspective either, as WebGL's chunks without USE_FOG)
  apParams.onRenderUpdate(() => {
    const P = AERIAL.apParams, on = fogOf() ? 1 : 0;
    apParams.value.set(P[0] * on, P[1] * on, P[2], P[3]);
  });
  apExt.onRenderUpdate(() => void apExt.value.fromArray(AERIAL.apExt));
  apSky.onRenderUpdate(() => {
    for (let i = 0; i < sky.length; i++) sky[i].fromArray(AERIAL.apSky, i * 3);
  });

  // the sky's colour along d (unit, world) from the table: AERIAL_PARS_FRAGMENT's apSkyAt
  const skyAt = (d) => {
    const hd = normalize(d.xz.add(vec2(1e-5)));
    const fa = acos(clamp(dot(hd, apParams.zw), -1, 1)).mul((NA - 1) / Math.PI);
    const el = asin(clamp(d.y, -1, 1)).mul(180 / Math.PI);
    let fr = float(0);
    for (let k = 0; k < ROWS.length - 1; k++) fr = fr.add(clamp(el.sub(ROWS[k]).div(ROWS[k + 1] - ROWS[k]), 0, 1));
    const a0 = min(floor(fa), NA - 2), r0 = min(floor(fr), NR - 2);
    const ta = fa.sub(a0), tr = clamp(fr.sub(r0), 0, 1);
    const i0 = int(r0.mul(NA).add(a0)), i1 = int(r0.add(1).mul(NA).add(a0));
    const lo = mix(apSky.element(i0), apSky.element(i0.add(1)), ta);
    const hi = mix(apSky.element(i1), apSky.element(i1.add(1)), ta);
    return mix(lo, hi, tr);
  };

  const node = Fn(() => {
    const factor = select(fogK.x.equal(1), densityFogFactor(fogK.y), select(fogK.x.equal(2), rangeFogFactor(fogK.z, fogK.w), float(0)));
    const ray = positionWorld.sub(cameraPosition);
    const d = length(ray);
    const apS = skyAt(ray.div(max(d, 1e-4)));
    const apT = mix(vec3(1), exp(apExt.mul(d).negate()), apParams.x);
    const lit = output.rgb.mul(apT).add(apS.mul(vec3(1).sub(apT)));
    const tint = mix(vec3(fogColor), apS, apParams.y);
    return vec4(mix(lit, tint, factor), output.a);
  })();
  node.aerial = { apParams, apExt, apSky, fogColor, fogK };
  return node;
}

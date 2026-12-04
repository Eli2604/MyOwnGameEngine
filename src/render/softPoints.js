import { patchShader } from './shaderPatch.js';
/**
 * A THREE.PointsMaterial's square sprites made round and soft (a falloff in its fragment shader:
 * a gaussian to nothing at the rim), their size on screen held between minPx and maxPx (a flake or
 * a clod an arm's length from the camera drew as a large square: render/rain.js, groundMarks.js).
 *
 *   softPoints(new THREE.PointsMaterial({ ... }), { maxPx: 28, minPx: 1.5, soft: 3, key: 'flakes' })
 *
 * soft: how soft (the gaussian's steepness: 1 nearly a disc with a soft rim, 3 a puff). Returns
 * the material.
 */
export function softPoints(M, { maxPx = 32, minPx = 1, soft = 2.5, key = 'soft' } = {}) {
  const k = soft.toFixed(2), e = Math.exp(-soft).toFixed(5), n = (1 - Math.exp(-soft)).toFixed(5);
  patchShader(M, 'softPoints:13', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <logdepthbuf_vertex>', `gl_PointSize = clamp(gl_PointSize, ${minPx.toFixed(2)}, ${maxPx.toFixed(2)});\n#include <logdepthbuf_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `{
    vec2 pc = gl_PointCoord - 0.5;
    float r2 = dot(pc, pc) * 4.0;
    if (r2 > 1.0) discard;
    diffuseColor.a *= (exp(-r2 * ${k}) - ${e}) / ${n};
  }
#include <alphatest_fragment>`,
    );
  });
  M.customProgramCacheKey = () => `softPoints:${key}:${k}:${minPx}:${maxPx}`;
  return M;
}

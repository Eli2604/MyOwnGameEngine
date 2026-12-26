import { float, vec2, vec3, reference, select, smoothstep, clamp, max, floor, fract, dot, mix, sin } from 'three/tsl';
import { liveTexture } from './tslLook.js';
import { COAST, COAST_FOAM } from './coastFoam.js';

/**
 * The coast's foam line on the WebGPU path (WP-COAST; render/coastFoam.js COAST_GLSL oCoastFoam on WebGL, the same
 * numbers): the white band along the waterline read from the coast's distance field (the shore's texture's fourth
 * channel, render/oceanShore.js ShoreField: the signed distance to the smoothed waterline per column), its edge broken by noise, breathing with the waves. The sea's
 * port (render/tslMaterials.js seaMaterial) mixes it into its colour and roughness; the swash and the rest of the
 * shore are still the WebGL patch's (files/rules/gpuPath.json notPorted).
 *
 *   seaCoastFoam(U, xz) -> foam 0..1 (U: the sea's uniforms, render/ocean.js; xz: the world point)
 */
const hash = (p) => {
  let p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(p3.x.add(p3.y).mul(p3.z));
};
// render/ocean.js oNoise: value noise over a hash without sin
const noise = (p) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  const a = hash(i), b = hash(i.add(vec2(1, 0))), c = hash(i.add(vec2(0, 1))), d = hash(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
};

/** The sea's hash and value noise (render/ocean.js oHash, oNoise; the same as swNoise and wNoise), for render/tslShore.js. */
export { hash as seaHash, noise as seaNoise };

export function seaCoastFoam(U, xz) {
  const R = (k, t) => reference('value', t, U[k]);
  const box = R('uDepthBox', 'vec4'), Hs = R('uHs', 'float'), t = R('uTime', 'float');
  const uv = xz.sub(box.xy).div(box.zw.sub(box.xy));
  const inside = uv.x.greaterThanEqual(0).and(uv.y.greaterThanEqual(0)).and(uv.x.lessThanEqual(1)).and(uv.y.lessThanEqual(1));
  // (the coast's distance: the shore's texture's fourth channel, render/oceanShore.js ShoreField)
  const on = R('uCoastOn', 'float').greaterThan(0.5);
  const sd = select(inside.and(on), clamp(liveTexture(U.uShoreTex, uv).a, -COAST.range, COAST.range), float(COAST.range));
  const F = COAST_FOAM;
  const fn = noise(xz.mul(2.2).add(t.mul(0.15))).mul(0.6).add(noise(xz.mul(7).sub(t.mul(0.3))).mul(0.4));
  const beat = sin(t.mul(F.beat).add(fn.mul(4)));
  const W = Hs.mul(F.perHs).add(F.width);
  const w = W.mul(beat.mul(0.5).add(0.5).mul(1 - F.lo).add(F.lo));
  const rag = noise(xz.mul(F.ragScale).add(7.3)).mul(0.65).add(noise(xz.mul(F.ragScale * 3.1).sub(t.mul(0.2))).mul(0.35));
  const x = max(0, sd.add(rag.sub(0.5).mul(F.rag).mul(W)));
  const line = float(1).sub(smoothstep(0, w, x)).mul(beat.mul(F.amp).add(F.base));
  // (lacy, as the WebGL sea's foam: thinning out at its edges)
  const lace = smoothstep(0.42, 0.78, noise(xz.mul(5).add(t.mul(0.2))).mul(0.65).add(noise(xz.mul(17).sub(t.mul(0.4))).mul(0.35)));
  return clamp(line.mul(mix(lace, 1, line.mul(line).mul(0.6))).mul(0.9), 0, 1);
}

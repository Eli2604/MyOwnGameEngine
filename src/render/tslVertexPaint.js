import { float, vec3, attribute, positionLocal, uniformArray, smoothstep, clamp, mix, floor, fract, max, step } from 'three/tsl';
import { bumpNormal } from './tslSkin.js';
import { surfaceNormalView } from './tslLook.js';

/**
 * Vertex paint on the WebGPU path (FEAT-367 stage 1, WP-MODKIT1; the patch `vpaint` ported as `tsl:vpaint`,
 * src/files/rules/gpuPath.json): render/vertexPaintShader.js's VP_FRAG in TSL, reading the same uniforms (the
 * material's userData.vpU) and the mesh's `aPaint`. A surface step laid over whatever port draws the material
 * (render/tslMaterials.js: the library's, the PBR sets', or three's own colour).
 *
 *   vertexPaintSurface(s, material)   s { color, rough, metal, h?, normal?, … } → the same with the four layers blended over it
 *
 * WP-MODKIT2, as the GLSL: each layer's edge moved by the base's own height too (s.h, the PBR port's; else ½) by its
 * heightBlend (uVpE.z), its relief (uVpE.x, its grain's bumps uVpE.y) into a height whose slope bends the normal
 * (tslSkin.js bumpNormal on the port's own normal, else surfaceNormalView(): never the material's own view normal). A broken-off piece
 * (userData.vpPiece) reads its noise's frame from its `aVpO` attribute.
 */

// (the GLSL's vpHash, vpNoise, vpFbm)
const hash = (p0) => {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17.0);
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};
const noise = (x) => {
  const i = floor(x);
  const f0 = fract(x);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (a, b, c) => hash(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
};
const fbm = (p) => noise(p).mul(0.5).add(noise(p.mul(2.07).add(11.3)).mul(0.3)).add(noise(p.mul(4.13).add(3.7)).mul(0.2));
const SALT = [0, 17, 31, 47];

export function vertexPaintSurface(s, m) {
  const U = m?.userData?.vpU;
  if (!U) return s;
  const A = uniformArray(U.uVpA.value, 'vec4');
  const B = uniformArray(U.uVpB.value, 'vec4');
  const C = uniformArray(U.uVpC.value, 'vec4');
  const D = uniformArray(U.uVpD.value, 'vec4');
  const E = U.uVpE ? uniformArray(U.uVpE.value, 'vec4') : null;
  const P = attribute('aPaint', 'vec4');
  const O = m.userData.vpPiece ? attribute('aVpO', 'vec3') : positionLocal;
  const ws = [P.x, P.y, P.z, P.w];
  const bh = s.h ?? float(0.5);
  let col = s.color, ro = s.rough, me = s.metal;
  let rh = float(0);
  for (let i = 0; i < 4; i++) {
    const a4 = A.element(i), b4 = B.element(i), c4 = C.element(i), d4 = D.element(i);
    const w = ws[i];
    const h = fbm(O.div(max(c4.z, 0.02)).add(SALT[i]));
    const e4 = E ? E.element(i) : null;
    const k = w.mul(4).mul(float(1).sub(w));
    let t = w.add(h.sub(0.5).mul(c4.w).mul(k));
    if (e4) t = t.add(bh.sub(0.5).mul(e4.z).mul(k));
    const a = smoothstep(float(0.5).sub(d4.x), float(0.5).add(d4.x), t).mul(a4.w).mul(step(0.004, w));
    const g = noise(O.div(max(d4.z, 0.03)).add(SALT[i] * 3.1));
    const gk = clamp(g.sub(0.5).mul(2.2).mul(d4.y).add(0.5), 0.0, 1.0);
    const lc0 = mix(a4.xyz, b4.xyz, gk);
    const lc = mix(lc0, lc0.mul(col), step(0.5, b4.w));
    col = mix(col, lc, a);
    ro = mix(ro, clamp(c4.x.add(gk.sub(0.5).mul(0.2).mul(d4.y)), 0.02, 1.0), a);
    me = mix(me, c4.y, a);
    if (e4) rh = mix(rh, e4.x.add(e4.y.mul(g.sub(0.5).mul(2))), a);
  }
  // (the layers' relief on the normal: moss raised, damage chipped in)
  // (a material with a normal map of its own and no port's normal: three draws that map; the relief left out rather than it)
  if (!E || (!s.normal && m.normalMap)) return { ...s, color: col, rough: ro, metal: me };
  return { ...s, color: col, rough: ro, metal: me, normal: bumpNormal(rh, s.normal ?? surfaceNormalView()) };
}

import { float, vec2, vec3, attribute, texture, reference, normalize, dot, cross, dFdx, dFdy, positionView, max, min, mix, smoothstep, length, select, inverseSqrt, materialColor, materialRoughness, Loop, Break, If, Fn } from 'three/tsl';
import RULES from '../files/rules/lodBake.json' with { type: 'json' };
import { surfaceNormalView } from './tslLook.js';

/**
 * The detail baked into a lighter rung on the WebGPU path (FEAT-464; the patch 'lodBake' ported as 'tsl:lodbake',
 * src/files/rules/gpuPath.json): render/lodDetail.js's GLSL in TSL, reading the same uniforms (material.userData.lodBakeU:
 * the three maps, uLb mode / steps / depth / cut-out, uLbF the fade) and the geometry's uv1. A surface step laid over
 * whatever port draws the rung's look (render/tslMaterials.js: the library's, the PBR sets', or three's own colour).
 *
 *   lodBakeSurface(s, material)   s { color, rough, metal, normal?, ao?, mask? } → the same with the rung's maps over it
 *
 * Its frame from the screen's derivatives round the port's own normal, else surfaceNormalView() (never the material's
 * own view normal); the march as the GLSL's (pom: the slab's top to its floor, the rung's surface at its middle, refined
 * between the last two steps, its bound rules.look.pom.maxSteps); the colour (baked far, the wear laid on nearer), the
 * roughness under the wear, the normal, the occlusion and a billboard's cut-out.
 */
const MAX = Math.max(1, RULES.look.pom.maxSteps | 0);

export function lodBakeSurface(s, m) {
  const U = m?.userData?.lodBakeU;
  if (!U?.tLbN?.value || !U.tLbO?.value || !U.tLbC?.value) return s;
  const L = reference('value', 'vec4', U.uLb);
  const F = reference('value', 'vec3', U.uLbF);
  const uv0 = attribute('uv1', 'vec2');
  const N0 = (s.normal ?? surfaceNormalView()).toVar();
  const p = positionView;
  const dp1 = dFdx(p), dp2 = dFdy(p);
  const du1 = dFdx(uv0).toVar(), du2 = dFdy(uv0).toVar();
  const q1 = cross(dp2, N0), q2 = cross(N0, dp1);
  const T0 = q1.mul(du1.x).add(q2.mul(du2.x));
  // (the bake's y along the mesh's v, up; uv1's runs down, as glTF's)
  const B0 = q1.mul(du1.y).add(q2.mul(du2.y)).negate();
  const sc = inverseSqrt(max(max(dot(T0, T0), dot(B0, B0)), 1e-30));
  const T = T0.mul(sc).toVar(), B = B0.mul(sc).toVar();
  const depth = L.z.mul(float(1).sub(smoothstep(F.x, F.y, max(length(du1), length(du2))))).toVar();
  // (the march in a Fn of its own: If and Loop need a stack to build on, which a surface step has not)
  const uvP = Fn(() => {
  const P = uv0.toVar();
  If(L.x.lessThan(0.5).and(L.y.greaterThan(0.5)).and(depth.greaterThan(1e-6)), () => {
    const V = normalize(positionView.negate());
    const Vt = vec3(dot(V, T), dot(V, B), dot(V, N0));
    const d0 = Vt.xy.negate().div(max(Vt.z, F.z)).mul(depth);
    const dir = vec2(d0.x, d0.y.negate()).toVar();
    const stepD = float(1).div(L.y).toVar();
    const d = float(0).toVar(), prevD = float(0).toVar(), prevGap = float(0).toVar();
    Loop({ start: 0, end: MAX, condition: '<=' }, ({ i }) => {
      If(float(i).greaterThan(L.y), () => {
        Break();
      });
      const gap = float(1).sub(texture(U.tLbO.value, uv0.add(dir.mul(d.sub(0.5)))).grad(du1, du2).z).sub(d).toVar();
      If(gap.lessThanEqual(0), () => {
        d.assign(select(i.equal(0), float(0), mix(prevD, d, prevGap.div(max(prevGap.sub(gap), 1e-5)))));
        Break();
      });
      prevD.assign(d);
      prevGap.assign(gap);
      d.assign(min(1, d.add(stepD)));
    });
    P.assign(uv0.add(dir.mul(d.sub(0.5))));
  });
  return P;
  })();
  const C = texture(U.tLbC.value, uvP).grad(du1, du2).toVar();
  const O = texture(U.tLbO.value, uvP).grad(du1, du2).toVar();
  const t = texture(U.tLbN.value, uvP).grad(du1, du2).xyz.mul(2).sub(1).toVar();
  const cut = L.w.greaterThan(0.5);
  const color = select(L.x.greaterThan(1.5), C.xyz, mix(vec3(s.color ?? materialColor), C.xyz, C.w));
  const rough = mix(s.rough ?? materialRoughness, O.y, select(cut, float(0), C.w));
  const normal = normalize(T.mul(t.x).add(B.mul(t.y)).add(N0.mul(t.z)));
  const ao = s.ao ? s.ao.mul(O.x) : O.x;
  const keep = cut.not().or(C.w.greaterThanEqual(0.5));
  return { ...s, color, rough, normal, ao, mask: s.mask ? s.mask.and(keep) : keep };
}

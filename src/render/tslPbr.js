import { float, vec2, vec3, vec4, mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, pow, exp2, step, select, length, texture, reference } from 'three/tsl';
import { PBR_UNIFORMS, PBR } from './pbr.js';
import { HEIGHT_BLEND } from './groundBlend.js';
import { pbrLayerRows } from './tslLook.js';

/**
 * The PBR sets' weathering, large-scale variation and the voxel surface's roof light on the WebGPU path (FEAT-332, AAA
 * roadmap A15 stage 3, WP-WGPU3D; docs/engine/rendering/renderer-core.md "The WebGPU path"). Each a TSL twin of a function
 * of render/pbr.js's PBR_GLSL, driven by the same uniforms (PBR_UNIFORMS: uPbrMacro, uPbrMoss, the uPbrInfo, uPbrTile,
 * uPbrBase, uPbrHB tables; the material's uPbrWeather; the voxel surface's aPbrMisc and aPbrRoof) so a WebGPU frame matches
 * the WebGL one. The GLSL's own literals the ports repeat are listed in PBR_GLSL_HELD, held to its text by the test
 * (test/wgpu3d.test.js), as the head's port does (WP-HEADGPU).
 *
 *   pbrMacroVary(s, T, li, p, n, q, dqx, dqy, scale)  pbrMacroVary: the brightness, warmth, stain and bleach wandering over
 *                                       the face's plane in metres, the roughness with them, and further off the layer at a
 *                                       quarter of its frequency blended in (its brightness only); on uPbrMacro (the tier's)
 *   pbrWeather(s, li, pw, nw, ao, above, dirtK, mossK)  pbrWeather: dirt in the crevices and near the ground, moss on what
 *                                       faces up (the layer's own susceptibility × the material's × the world's uPbrMoss)
 *   pbrHeightK(w, h, li, glass)          pbrHB: a corner layer's blend weight by its height map and how high it sits; a pane
 *                                       by the weights alone, to the 32nd (the voxel surface's crisp glass)
 *   roofShare(ids, roof)                 PBR_ROOF_GLSL's pbrIn: the share under a roof, none on a pane
 *   withRoof(n, k)                       the indirect light under a roof: greyed warm, dimmer (after the occlusion, as WebGL)
 */

// pbrH22 and pbrVN (render/pbr.js PBR_GLSL)
const h22 = (p) => {
  let p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(vec2(p3.x, p3.x).add(p3.yz).mul(p3.zy));
};
const pbrVN = (p) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const a = h22(i).x, b = h22(i.add(vec2(1, 0))).x, c = h22(i.add(vec2(0, 1))).x, d = h22(i.add(1)).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
};

const PU = PBR_UNIFORMS;
let U = null;
/** The switches as plain uniforms in three's shared group (no buffer of their own: the 12 a stage, WP-GPUSWITCH3). */
const unis = () =>
  (U ??= {
    macro: reference('value', 'float', PU.uPbrMacro),
    moss: reference('value', 'float', PU.uPbrMoss),
  });

/**
 * The GLSL's literals the ports below repeat, as written in render/pbr.js PBR_GLSL and PBR_ROOF_GLSL (the test finds each
 * there: a change on the WebGL side that is not made here fails it).
 */
export const PBR_GLSL_HELD = {
  macroNoise: 'vec2 NP[5] = vec2[5](mp * 0.23, mp * 0.71 + 3.1, wp * 0.11 + 11.0, wp * 0.37 + 5.3, wp * 1.3 + 1.1);',
  macroMix: 'float v = NV[0] * 0.6 + NV[1] * 0.4;',
  macroPn: 'float pn = NV[3] * 0.65 + NV[4] * 0.35;',
  macroOut: 'return vec4(v, warm, smoothstep(0.6, 0.78, pn), smoothstep(0.34, 0.2, pn));',
  bright: 's.a *= 0.78 + 0.44 * M.x;',
  warm: 's.a *= mix(vec3(0.96, 0.99, 1.02), vec3(1.04, 1.0, 0.94), M.y);',
  stain: 's.a = mix(s.a, s.a * vec3(0.62, 0.6, 0.55), M.z * 0.7);',
  lum: 'const vec3 LUM = vec3(0.3, 0.59, 0.11);',
  bleach: 's.a = mix(s.a, mix(s.a, lum * vec3(1.1, 1.02, 0.86), 0.35) * 1.15, M.w * 0.45);',
  rough: 's.r = clamp(s.r * (0.92 + 0.16 * M.x) + 0.08 * M.z - 0.04 * M.w, 0.02, 1.0);',
  far: 'float far = smoothstep(0.004, 0.03, max(length(dqx), length(dqy)));',
  farOn: 'if (far > 0.01) {',
  farUv: 'vec2 uv = (top ? q.xz : sx ? q.zy : q.xy) * 0.25 + 0.31;',
  farRel: 'float rel = dot(textureGrad(uPbrA, vec3(uv, float(li)), gx, gy).rgb, LUM) / max(dot(uPbrBase[li], LUM), 0.01);',
  farMix: 's.a *= mix(1.0, clamp(rel, 0.5, 1.6), far * 0.45);',
  dirt: 'float dirt = info.z * dirtK * clamp(cav * 0.7 + (1.0 - ao) * 1.1 - 0.25, 0.0, 1.0);',
  dirtA: 's.a = mix(s.a, s.a * vec3(0.5, 0.45, 0.38), dirt);',
  dirtR: 's.r = mix(s.r, 1.0, dirt * 0.4);',
  gnd: 'float gnd = info.z * dirtK * (1.0 - smoothstep(0.0, 0.8, above));',
  gndA: 's.a *= 1.0 - 0.45 * gnd;',
  up: 'float up = smoothstep(0.3, 0.85, nw.y);',
  moss: 'float moss = 0.8 * info.y * mossK * uPbrMoss * up;',
  mossOn: 'if (moss > 0.01) {',
  mossN: 'float mn = pbrVN(pw.xz * 1.3) * 0.65 + pbrVN(pw.xz * 5.1 + 7.0) * 0.35;',
  mossK: 'moss *= smoothstep(0.62, 0.92, mn + cav * 0.4 + (1.0 - ao) * 0.4);',
  mossFine: 'float fine = pbrVN(pw.xz * 61.0 + pw.y * 13.0);',
  mossC: 'vec3 mc = mix(vec3(0.05, 0.075, 0.018), vec3(0.11, 0.14, 0.035), fine);',
  mossR: 's.r = mix(s.r, 0.95, moss);',
  mossNrm: 's.n = normalize(mix(s.n, nw, moss * 0.6));',
  hbGlass: 'float k = lw[i] * 5.0;',
  roofIn: 'float pbrIn = clamp(vPbrRoof, 0.0, 1.0) * (vPbrIds.x == PBR_GLASS || vPbrIds.y == PBR_GLASS || vPbrIds.z == PBR_GLASS ? 0.0 : 1.0);',
  roofDiffuse: 'reflectedLight.indirectDiffuse = mix(idl, vec3(dot(idl, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.9), 0.85 * pbrIn) * (1.0 - 0.25 * pbrIn);',
  roofSpecular: 'reflectedLight.indirectSpecular = mix(isp, vec3(dot(isp, vec3(0.2126, 0.7152, 0.0722))), 0.85 * pbrIn) * (1.0 - 0.5 * pbrIn);',
};

/** pbrMacroAt: x the brightness wandering, y warm or cool, z a darker stain, w a paler patch; wp metres on the face's plane, tl the tile. */
export function pbrMacroAt(wp, tl) {
  const mp = wp.div(tl);
  const NV = [mp.mul(0.23), mp.mul(0.71).add(3.1), wp.mul(0.11).add(11.0), wp.mul(0.37).add(5.3), wp.mul(1.3).add(1.1)].map((p) => pbrVN(p).toVar());
  const v = NV[0].mul(0.6).add(NV[1].mul(0.4));
  const pn = NV[3].mul(0.65).add(NV[4].mul(0.35));
  return vec4(v, NV[2], smoothstep(0.6, 0.78, pn), smoothstep(0.34, 0.2, pn));
}

const LUM = vec3(0.3, 0.59, 0.11);
/**
 * pbrMacroVary on the lookup's colour and roughness (s: { a, r }, before the layer's readiness is mixed in, as WebGL's
 * returns its mean colour unvaried); T the tables (tslMaterials.js tablesOf), li the layer (int node), p and n the
 * lookup's point and normal, q its point in tiles and dqx, dqy q's screen derivatives. → { a, r }.
 */
export function pbrMacroVary(s, T, li, p, n, q, dqx, dqy, scale) {
  const an = abs(n);
  const top = an.y.greaterThanEqual(an.x).and(an.y.greaterThanEqual(an.z));
  const sx = an.x.greaterThanEqual(an.z);
  const pick = (v) => select(top, v.xz, select(sx, v.zy, v.xy));
  const M = pbrMacroAt(pick(p), T.rows.element(li).x.mul(scale)).toVar();
  let a = s.a.mul(M.x.mul(0.44).add(0.78));
  a = a.mul(mix(vec3(0.96, 0.99, 1.02), vec3(1.04, 1.0, 0.94), M.y));
  a = mix(a, a.mul(vec3(0.62, 0.6, 0.55)), M.z.mul(0.7)).toVar();
  const lum = dot(a, LUM);
  a = mix(a, mix(a, lum.mul(vec3(1.1, 1.02, 0.86)), 0.35).mul(1.15), M.w.mul(0.45)).toVar();
  const r = clamp(s.r.mul(M.x.mul(0.16).add(0.92)).add(M.z.mul(0.08)).sub(M.w.mul(0.04)), 0.02, 1.0);
  // further off: the layer at a quarter of its frequency, its brightness against the layer's mean (one more tap, as WebGL's)
  const far = smoothstep(0.004, 0.03, max(length(dqx), length(dqy)));
  const farK = select(far.greaterThan(0.01), far, float(0));
  const uv = pick(q).mul(0.25).add(0.31);
  const tap = texture(T.A, uv).depth(li).grad(pick(dqx).mul(0.25), pick(dqy).mul(0.25));
  const rel = dot(tap.xyz, LUM).div(max(dot(T.baseR.element(li).xyz, LUM), 0.01));
  a = a.mul(mix(float(1), clamp(rel, 0.5, 1.6), farK.mul(0.45)));
  const on = step(0.5, unis().macro);
  return { a: mix(s.a, a, on).toVar(), r: mix(s.r, r, on).toVar() };
}

/**
 * pbrWeather on s ({ color, rough, metal, h, n }; n in the lookup's frame, as WebGL mixes it with the world's nw): dirt in
 * the crevices (ao: the mesh's occlusion, 1 open) and near the ground (above: metres over it), moss on what faces up. T the
 * tables, li the layer (int node), dirtK and mossK the material's (uPbrWeather x, y; 1 on the voxel surface). → s.
 */
export function pbrWeather(s, T, li, pw, nw, ao, above, dirtK, mossK) {
  const info = T.info.element(li).toVar();
  const cav = float(1).sub(s.h);
  const open = float(1).sub(ao);
  const dirt = info.z.mul(dirtK).mul(clamp(cav.mul(0.7).add(open.mul(1.1)).sub(0.25), 0.0, 1.0));
  let a = mix(s.color, s.color.mul(vec3(0.5, 0.45, 0.38)), dirt);
  let r = mix(s.rough, 1.0, dirt.mul(0.4));
  const gnd = info.z.mul(dirtK).mul(float(1).sub(smoothstep(0.0, 0.8, above)));
  a = a.mul(float(1).sub(gnd.mul(0.45)));
  const up = smoothstep(0.3, 0.85, nw.y);
  const moss0 = info.y.mul(0.8).mul(mossK).mul(unis().moss).mul(up).toVar();
  const mn = pbrVN(pw.xz.mul(1.3)).mul(0.65).add(pbrVN(pw.xz.mul(5.1).add(7.0)).mul(0.35));
  const k = moss0.mul(smoothstep(0.62, 0.92, mn.add(cav.mul(0.4)).add(open.mul(0.4))));
  const moss = select(moss0.greaterThan(0.01), k, float(0)).toVar();
  const fine = pbrVN(pw.xz.mul(61.0).add(pw.y.mul(13.0)));
  const mc = mix(vec3(0.05, 0.075, 0.018), vec3(0.11, 0.14, 0.035), fine);
  a = mix(a, mc, moss);
  r = mix(r, 0.95, moss);
  const out = { ...s, color: a.toVar(), rough: r.toVar(), metal: s.metal.mul(float(1).sub(moss)) };
  if (s.n) out.n = normalize(mix(s.n, nw, moss.mul(0.6))).toVar();
  return out;
}

const GLASS = PBR.glass;
/** pbrHB: a corner layer's weight w by its height h there and how high the layer sits (uPbrHB); a pane (glass) by (w × 5)^32; T the tables. */
export function pbrHeightK(w, h, li, glass, T) {
  // (uPbrHB in the layers' packed rows, z: tslLook.js pbrLayerRows)
  const hb = (T?.rows ?? pbrLayerRows()).element(li).z;
  // (the numbers as the GLSL writes them: render/pbr.js pbrHB's toFixed)
  const k = pow(w, Number(HEIGHT_BLEND.power.toFixed(1))).mul(exp2(h.add(hb).mul(Number(HEIGHT_BLEND.sharp.toFixed(2)))));
  let kg = w.mul(5.0);
  for (let i = 0; i < 5; i++) kg = kg.mul(kg);
  return select(glass, kg, select(w.greaterThan(0), k, float(0)));
}
/** A corner's layer is the glass (float node). */
export const isGlass = (L) => abs(L.sub(GLASS)).lessThan(0.5);

/** PBR_ROOF_GLSL's pbrIn: the share of the columns round the point covered over it (aPbrRoof), none on a pane. */
export function roofShare(ids, roof) {
  const pane = isGlass(ids.x).or(isGlass(ids.y)).or(isGlass(ids.z));
  return clamp(roof, 0.0, 1.0).mul(select(pane, float(0), float(1)));
}

const LUM709 = vec3(0.2126, 0.7152, 0.0722);
/**
 * Under a roof the sky's light comes in only through the windows and doors (PBR_ROOF_GLSL): the indirect diffuse greyed
 * towards a warm grey and dimmed a quarter, the indirect specular greyed and halved, after three's own indirect light and
 * its occlusion (as WebGL's after the aomap chunk). k: a float node (a property the surface's colour function set). → n.
 */
export function withRoof(n, k) {
  if (!n?.isNodeMaterial || !n.lights) return n;
  const base = n.setupLightingModel.bind(n);
  n.setupLightingModel = (builder) => {
    const lm = base(builder);
    if (!lm) return lm;
    const indirect = lm.indirect.bind(lm);
    lm.indirect = (b) => {
      const out = indirect(b);
      const RL = b.context.reflectedLight;
      if (RL?.indirectDiffuse && RL?.indirectSpecular) {
        const idl = RL.indirectDiffuse, isp = RL.indirectSpecular;
        idl.assign(mix(idl, vec3(dot(idl, LUM709)).mul(vec3(1.06, 1.0, 0.9)), k.mul(0.85)).mul(float(1).sub(k.mul(0.25))));
        isp.assign(mix(isp, vec3(dot(isp, LUM709)), k.mul(0.85)).mul(float(1).sub(k.mul(0.5))));
      }
      return out;
    };
    return lm;
  };
  return n;
}

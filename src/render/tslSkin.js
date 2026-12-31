import {
  Fn, float, vec2, vec3, vec4, texture, attribute, varying, reference, positionView, positionViewDirection, normalView,
  mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, min, pow, sqrt, exp, step, dFdx, dFdy, cross, select,
  BRDF_GGX, BRDF_Lambert, normalGeometry, If, F_Schlick, specularColor, specularColorBlended, specularF90, roughness, diffuseContribution,
  uniform,
} from 'three/tsl';
import { Vector4 } from 'three';
import { pigmentTexture, PIGMENT } from './skinPigment.js';
import { SC } from '../operator/sculpt.js';
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import { A6_UNIFORM, preIntTexture, skinDetailMap } from '../operator/skinA6.js';
import { RELIEF_RED } from './skinRelief.js';
import { SKIN_LOOK } from './skinLook.js';

/**
 * The figure's skin on the WebGPU path, stage 3 (FEAT-332 A15, WP-WGPU3C; docs/engine/rendering/renderer-core.md "The figure's
 * skin on WebGPU"): what operator/garment.js skinSurf, operator/skinA6.js and operator/shader.js's light do to the bare skin, in
 * TSL, from the same uniforms and rules (skin.json), so a WebGPU figure's skin matches WebGL's:
 *
 *   h31(p), vn(x), fbm(p)                shader.js's hash, value noise and four-octave fbm (each one WGSL function)
 *   skinBase({ p, t, cr, aF, vA, vQ })   skinSurf's body part: the tone's mottling, the roughness, the fine grain, the close rung's
 *                                        pores and criss-cross lines, the glow under it → { color, rough, h, em }
 *   facePores(s, { h, ax, cr, aF })      skinSurf's face part: the nose's and cheeks' larger pores (s: { sc, sr, sh } vars, changed)
 *   regionPores(s, { h, ax, lip, aF, vA })  the face's finest relief and skinA6.js a6Pores: the pores by region at the close rung
 *   skinMap(s, o), faceMap(s, o)        (WP-SKINMAPS) skinA6.js a6Map, a6Face: the micro-detail map three ways on the skin at rest,
 *                                        in the procedural pores' place where uA6.w is on (skinBase's, facePores', regionPores' off)
 *   bumpNormal(ht, N)                    shader.js bumpN: the height's slope on the screen bent into the surface's normal
 *   skinDirect(lm, d, S)                 the skin's direct light (shader.js SKIN_LIGHT with A6's splices): the GJ wrap at skinShade
 *                                        0, the pre-integrated table by the baked curvature at 1+, the light through the thin parts,
 *                                        two specular lobes at 2+; the red by the normal before the pores' relief
 *   skinIndirect(C, S)                   the occlusion's shade warmer on skin (shader.js's aomap step)
 *   curvNode()                           the baked curvature and thinness (aCurv; 0 on a mesh without it: the table's fallback)
 *   skinLookBase(s, o) → oil             (FEAT-455) render/skinLook.js SKIN_LOOK_COMMON and SKIN_LOOK_BODY: the sheen's breakup, the
 *                                        mottling, the elbows and knees; the oil's base (the specular's factor)
 *   skinLookFace(s, o) → { flush, oil }  (FEAT-455) SKIN_LOOK_FACE: the face's regions (the flush's map, the roughness, the oil, the
 *                                        under-eye darker)
 *   hbRow(i)                             (WP-SKINTONE) a row of his pigments' uniform (uHb: render/skinPigment.js pigmentUniform)
 *   pigmentColor({ p, FE, SkL })         (WP-SKINTONE) his skin's albedo from his pigments, the blood's map by region and state
 *                                        (the GLSL's vertex vPig, skinA6.js A6_VERT; here per pixel: the varyings' budget)
 *   transmitTint(curv)                   (WP-SKINTONE) the light through tinted by his pigments (the GLSL's vCurv.yzw)
 *   SKIN_GLSL_NUMBERS                    the GLSL's own literals this port repeats, each with the GLSL text it is in
 *                                        (test/wgpu3c.test.js holds them to the GLSL)
 */

/* --------------------------------------------- the GLSL's own literals this port repeats --------------------------------------------- */

/** Shapes the GLSL writes in its text (garment.js skinSurf, shader.js): each entry's numbers are found in its glsl, the glsl in the source. */
export const SKIN_GLSL_NUMBERS = {
  fbm: { step: 2.03, shift: [1.7, 9.2, 3.1], norm: 0.9375, glsl: 'p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s/.9375;' },
  mottle: { a: 0.94, b: 0.1, f: 45, glsl: 'sc=t*(.94+.1*vn(p*45.));' },
  blotch: { tint: [1.06, 0.88, 0.84], k: 0.3, e: [0.45, 0.75], f: 120, glsl: 'sc=mix(sc,t*vec3(1.06,.88,.84),.3*smoothstep(.45,.75,fbm(p*120.)));' },
  fine: { a: 0.95, b: 0.06, f: 700, glsl: 'sc*=.95+.06*vA(p,700.);' },
  grain: { a: 0.000016, fa: 1600, b: 0.000008, fb: 3200, glsl: 'sh=(.000016*vA(p,1600.)+.000008*vA(p,3200.))*cr;' },
  glow: { tint: [0.05, 0.016, 0.011], glsl: 'sEm=t*vec3(.05,.016,.011);' },
  pores: { f: 1100, e: [0.62, 0.84], o: 3, glsl: 'float po=pa>0.?smoothstep(.62,.84,vn(p*1100.+3.))*pa:0.;' },
  lines: { d0: [0.62, 0.74, 0.26], d1: [-0.66, 0.71, -0.24], f: 560, w: 0.16, k: 0.5, glsl: 'ln=(1.-smoothstep(.0,.16,abs(fract(dot(p,vec3(.62,.74,.26))*560.+wv)-.5)))+(1.-smoothstep(.0,.16,abs(fract(dot(p,vec3(-.66,.71,-.24))*560.+wv)-.5)));ln*=la*.5;' },
  linesWave: { k: 0.35, f: 70, glsl: 'float wv=.35*vn(p*70.);' },
  poreMix: { h: [0.00008, 0.000028], r: [0.16, 0.04, 0.06], c: [0.08, 0.04], glsl: 'sh-=.00008*po+.000028*ln;sr+=.16*po+.04*ln+.06*(1.-pa);sc*=1.-.08*po-.04*ln;' },
  facePz: { nose: [-0.012, 0.016, 0.03, 0.07], cheek: [0.04, 0.02, 0.022, 0.02, 0.04], glsl: 'float pz=e2(vec2(h.x,h.y+.012)/vec2(.016,.03))*step(.07,h.z)+e2(vec2(ax-.04,h.y+.02)/vec2(.022,.02))*step(.04,h.z);' },
  facePo: { e: [0.64, 0.84], f: 800, o: 7, h: 0.0001, r: 0.14, c: 0.07, glsl: 'float po=smoothstep(.64,.84,vn(h*800.+7.))*pa*min(pz,1.);sh-=.0001*po;sr+=.14*po;sc*=1.-.07*po;' },
  faceFine: { k: 0.00001, f: 2400, glsl: 'sh+=.00001*vA(h,2400.)*(1.-lip);' },
  cell: { jit: [0.15, 0.7], glsl: 'vec3 r=c+.15+.7*a6H3(i+c)-q;' },
  cellHash: { o: [17.13, 31.71], glsl: 'vec3 a6H3(vec3 p){return vec3(h31(p),h31(p+17.13),h31(p+31.71));}' },
  region: { min: 0.02, glsl: 'float tw=wF+wC+wN+wH;if(tw<.02)return;' },
  coarseShift: { o: 5.3, glsl: 'a6Cell(h*${f(PO.coarse)}+5.3)' },
  wrap: { w: [0.42, 0.16, 0.1], glsl: 'vec3 sw=vec3(.42,.16,.1);' },
  ao: { warm: [0.55, 1, 1.2], glsl: 'pow(vec3(aoD),vec3(.55,1.,1.2))' },
  bump: { k: 1.4, glsl: 'normal=bumpN(-vViewPosition,normal,sh*1.4);' },
};
const N = SKIN_GLSL_NUMBERS;
/** The red's normal: the bones', veins' and tendons' relief × the bump's scale × skinRelief.json redFollow (shader.js RED_H). */
export const RED_K = N.bump.k * RELIEF_RED;

/* ------------------------------------------------------------- the noise ------------------------------------------------------------- */

/** shader.js h31, vn: the operator's hash and value noise (each a function of its own in the WGSL: called, not inlined). */
export const h31 = Fn(([p0]) => {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17).toVar();
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}).setLayout({ name: 'tsl_h31', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });
export const vn = Fn(([x]) => {
  const i = floor(x).toVar(), f0 = fract(x), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  const c = (a, b, d) => h31(i.add(vec3(a, b, d)));
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), f.x), mix(c(0, 1, 0), c(1, 1, 0), f.x), f.y), mix(mix(c(0, 0, 1), c(1, 0, 1), f.x), mix(c(0, 1, 1), c(1, 1, 1), f.x), f.y), f.z);
}).setLayout({ name: 'tsl_vn', type: 'float', inputs: [{ name: 'x', type: 'vec3' }] });
/** shader.js fbm: four octaves (uOpN), each 2.03 × finer and shifted, normalised. */
export const fbm = Fn(([p0]) => {
  const p = vec3(p0).toVar(), s = float(0).toVar();
  let a = 0.5;
  for (let i = 0; i < 4; i++) {
    s.addAssign(vn(p).mul(a));
    p.assign(p.mul(N.fbm.step).add(vec3(...N.fbm.shift)));
    a *= 0.5;
  }
  return s.div(N.fbm.norm);
}).setLayout({ name: 'tsl_fbm', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });

const one = float(1);
const e2 = (d) => exp(dot(d, d).negate());
// (WP-SKINMAPS: the procedural pores off where the detail map is on, uA6.w > 0: skinA6.js's splices)
const mapOff = () => one.sub(step(0.5, reference('value', 'vec4', A6_UNIFORM).w));
const SF = SKIN.spotFade, PO = SKIN.pores, RG = PO.regions, DT = SKIN.detail, DR = DT.regions, CP = DT.crepe, P = SKIN.preIntegrated, TR = SKIN.transmission, SP = SKIN.specular;

/* -------------------------------------------------------------- the surface -------------------------------------------------------------- */

/**
 * skinSurf's body part (garment.js): t the tone (linear), cr the close rung's detail on (uSkM.z), aF/vA the band-limited noise of
 * the fragment's footprint. → { color, rough, h, em } (nodes; the roughness's noise is tslFace.js skinRoughNode's, the caller's).
 */
export function skinBase({ p, t, cr, aF, vA, rough }) {
  let sc = t.mul(vn(p.mul(N.mottle.f)).mul(N.mottle.b).add(N.mottle.a));
  sc = mix(sc, t.mul(vec3(...N.blotch.tint)), smoothstep(N.blotch.e[0], N.blotch.e[1], fbm(p.mul(N.blotch.f))).mul(N.blotch.k));
  sc = sc.mul(vA(p, N.fine.f).mul(N.fine.b).add(N.fine.a));
  let sh = vA(p, N.grain.fa).mul(N.grain.a).add(vA(p, N.grain.fb).mul(N.grain.b)).mul(cr);
  // the close rung's pores and the skin's fine criss-cross (each faded by its own size: skin.json spotFade)
  const pa = aF(N.pores.f * SF.pores), la = aF(N.lines.f * SF.lines);
  const po = smoothstep(N.pores.e[0], N.pores.e[1], vn(p.mul(N.pores.f).add(N.pores.o))).mul(pa).mul(cr).mul(mapOff());
  const wv = vn(p.mul(N.linesWave.f)).mul(N.linesWave.k);
  const ln1 = one.sub(smoothstep(0.0, N.lines.w, abs(fract(dot(p, vec3(...N.lines.d0)).mul(N.lines.f).add(wv)).sub(0.5))));
  const ln2 = one.sub(smoothstep(0.0, N.lines.w, abs(fract(dot(p, vec3(...N.lines.d1)).mul(N.lines.f).add(wv)).sub(0.5))));
  const ln = ln1.add(ln2).mul(la).mul(N.lines.k).mul(cr);
  const M = N.poreMix;
  sh = sh.sub(po.mul(M.h[0]).add(ln.mul(M.h[1])));
  const sr = rough.add(po.mul(M.r[0]).add(ln.mul(M.r[1])).add(one.sub(pa).mul(M.r[2]).mul(cr)));
  sc = sc.mul(one.sub(po.mul(M.c[0])).sub(ln.mul(M.c[1])));
  return { color: sc, rough: sr, h: sh, em: t.mul(vec3(...N.glow.tint)) };
}

/** skinSurf's face part: the nose's and the cheeks' larger pores (s: { sc, sr, sh } vars; h head-local, ax |h.x|; in an Fn). */
export function facePores(s, { h, ax, cr, aF }) {
  const Z = N.facePz, O = N.facePo;
  const pz = e2(vec2(h.x, h.y.sub(Z.nose[0])).div(vec2(Z.nose[1], Z.nose[2]))).mul(step(Z.nose[3], h.z))
    .add(e2(vec2(ax.sub(Z.cheek[0]), h.y.add(Z.cheek[1])).div(vec2(Z.cheek[2], Z.cheek[3]))).mul(step(Z.cheek[4], h.z)));
  const pa = aF(O.f * SF.pores);
  const po = smoothstep(O.e[0], O.e[1], vn(h.mul(O.f).add(O.o))).mul(pa).mul(min(pz, 1)).mul(cr).mul(mapOff());
  s.sh.subAssign(po.mul(O.h));
  s.sr.addAssign(po.mul(O.r));
  s.sc.mulAssign(one.sub(po.mul(O.c)));
}

const a6H3 = (p) => vec3(h31(p), h31(p.add(N.cellHash.o[0])), h31(p.add(N.cellHash.o[1])));
/** skinA6.js a6Cell: the distance to the nearest jittered point of the 2×2×2 cells round p (one WGSL function). */
export const a6Cell = Fn(([p]) => {
  const i = floor(p).toVar(), q = fract(p).toVar(), o = step(0.5, q).sub(1).toVar();
  const d = float(8).toVar();
  for (let k = 0; k < 8; k++) {
    const c = o.add(vec3(k & 1, (k >> 1) & 1, k >> 2));
    const r = c.add(N.cell.jit[0]).add(a6H3(i.add(c)).mul(N.cell.jit[1])).sub(q);
    d.assign(min(d, dot(r, r)));
  }
  return sqrt(d);
}).setLayout({ name: 'tsl_a6Cell', type: 'float', inputs: [{ name: 'p', type: 'vec3' }] });

/**
 * The face's finest relief (skinSurf: off the lips) and skinA6.js a6Pores at the close rung (uA6.x > 2.5): each region's ellipse on
 * the head (skin.json pores.regions), its fine and coarse pits' shares and depth; rougher and a little darker in them. s: { sc, sr,
 * sh } vars (changed; in an Fn, cr > 0 tested by the caller).
 */
export function regionPores(s, { h, ax, lip, aF, vA, cr }) {
  s.sh.addAssign(vA(h, N.faceFine.f).mul(N.faceFine.k).mul(one.sub(lip)));
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  const w = (R, x) => e2(vec2(x, h.y).sub(vec2(...R.c)).div(vec2(...R.r))).mul(step(R.z, h.z));
  const wF = w(RG.forehead, h.x), wC = w(RG.cheeks, ax), wN = w(RG.nose, h.x), wH = w(RG.chin, h.x);
  const tw = wF.add(wC).add(wN).add(wH);
  const n = one.div(max(1, tw));
  const by = (k) => wF.mul(RG.forehead[k]).add(wC.mul(RG.cheeks[k])).add(wN.mul(RG.nose[k])).add(wH.mul(RG.chin[k])).mul(n);
  const af = aF(PO.fine), ac = aF(PO.coarse);
  const pf = by('fine').mul(af).mul(one.sub(smoothstep(PO.size * 0.45, PO.size, a6Cell(h.mul(PO.fine)))));
  const pc = by('coarse').mul(ac).mul(one.sub(smoothstep(PO.size * 0.5, PO.size * 1.1, a6Cell(h.mul(PO.coarse).add(N.coarseShift.o)))));
  const on = step(N.region.min, tw).mul(step(2.5, A6.x)).mul(cr).mul(mapOff());
  const po = min(pf.add(pc), 1).mul(one.sub(lip)).mul(on);
  s.sh.subAssign(by('depth').mul(po));
  s.sr.addAssign(po.mul(PO.rough));
  s.sc.mulAssign(one.sub(po.mul(PO.dark)));
}

/**
 * (WP-SKINMAPS) skinA6.js a6Tri, a6Map: the micro-detail map (r height, g cavity, b roughness) three ways on the skin at rest at
 * s tiles a metre, blended by the rest normal; k m of height a unit, c the second octave's share (uA6.w 2); faded where its pores
 * are finer than the pixel. s: { sc, sr, sh, oil } vars (changed); o: { p (vObj), gx, gy (its derivatives, taken at the top), aF,
 * kA (his skin's age, uSkL.z) }; (WP-AGEING) e the crêpe octave's share (skin.json detail.crepe: × smoothstep of kA; a third read
 * where it is not 0, finer across than along).
 */
export function skinMap(s, { p, gx, gy, aF, kA = null }, S, k, c, e = null) {
  const T = skinDetailMap().texture;
  const tri = (w, sc, o) => {
    // (sc a float or a vec3: the crêpe's stretched scale)
    const q = p.mul(sc).add(o), x = gx.mul(sc), y = gy.mul(sc);
    return texture(T, q.yz).grad(x.yz, y.yz).rgb.mul(w.x).add(texture(T, q.zx).grad(x.zx, y.zx).rgb.mul(w.y)).add(texture(T, q.xy).grad(x.xy, y.xy).rgb.mul(w.z));
  };
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  const a = aF(S.mul(DT.fade));
  If(a.greaterThan(0), () => {
    const w0 = pow(abs(normalize(normalGeometry)), vec3(4));
    const w = w0.div(w0.x.add(w0.y).add(w0.z).add(1e-5));
    const d = vec3(tri(w, S, 0)).toVar();
    If(A6.w.greaterThan(1.5), () => {
      d.assign(mix(d, tri(w, S.mul(DT.octave[0]), DT.octave[1]), c));
    });
    // (WP-AGEING: the crêpe octave by his skin's age, skinA6.js a6Map's e)
    if (e && kA) {
      const ce = float(e).mul(smoothstep(CP.age[0], CP.age[1], kA)).toVar();
      If(ce.greaterThan(0), () => {
        d.addAssign(ce.mul(tri(w, vec3(S.mul(CP.stretch[0]), S.mul(CP.stretch[1]), S.mul(CP.stretch[0])), CP.o).sub(vec3(0.5, 0, 0.5))));
      });
    }
    s.sh.addAssign(k.mul(a).mul(d.x.sub(0.5)));
    s.sr.addAssign(a.mul(DT.rough).mul(d.z.sub(0.5)));
    s.sc.mulAssign(one.sub(a.mul(DT.cavity[0]).mul(d.y)));
    if (s.oil) s.oil.mulAssign(one.sub(a.mul(DT.cavity[1]).mul(d.y)));
  });
}

/** (WP-SKINMAPS) skinA6.js a6Face: each region's scale, depth and octave share (the rest of the head the base's), off the lips; at the close rung with the map on. */
export function faceMap(s, { h, ax, lip, cr, ...o }) {
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  If(cr.greaterThan(0).and(A6.x.greaterThan(2.5)).and(A6.w.greaterThan(0.5)), () => {
    const w = (R, x) => e2(vec2(x, h.y).sub(vec2(...R.c)).div(vec2(...R.r))).mul(step(R.z, h.z));
    const W = vec4(w(RG.forehead, h.x), w(RG.cheeks, ax), w(RG.nose, h.x), w(RG.chin, h.x));
    const t = W.x.add(W.y).add(W.z).add(W.w), n = one.div(max(1, t)), b = max(0, one.sub(t));
    const by = (k) => dot(W, vec4(DR.forehead[k], DR.cheeks[k], DR.nose[k], DR.chin[k])).mul(n).add(b.mul(DR.base[k]));
    skinMap(s, o, by('s'), by('k').mul(one.sub(lip)), by('c'), by('q'));
  });
}

/**
 * shader.js bumpN: the height ht (m) as a slope on the screen (Mikkelsen's surface gradient) bent into the view normal N (the
 * surface's own: tslLook.js surfaceNormalView, never normalView). Derivatives: call it in uniform control flow (the fragment's top).
 */
export function bumpNormal(ht, N0) {
  const Pv = positionView;
  const sX = dFdx(Pv), sY = dFdy(Pv);
  const R1 = cross(sY, N0), R2 = cross(N0, sX);
  const det = dot(sX, R1);
  const grad = R1.mul(dFdx(ht)).add(R2.mul(dFdy(ht))).mul(select(det.lessThan(0), float(-1), float(1)));
  return normalize(abs(det).mul(N0).sub(grad));
}

/* --------------------------------------------------------------- the light --------------------------------------------------------------- */

/** The baked curvature (1/m) and thinness (aCurv: skinA6.js bakeSkin; the ICT head's), 0 on a mesh without it. */
export const curvNode = () => Fn((builder) => (builder.geometry?.hasAttribute?.('aCurv') ? varying(attribute('aCurv', 'vec2')) : vec2(0)))();
/**
 * (WP-GPUNECKHAIR) skinA6.js a6CurvRow: the pre-integrated table's row for a baked curvature cv (1/m; 0: the fallback), for the
 * vertex stage (smooth across a triangle: the bake is within 0.5..cMax already), as the GLSL's A6_VERT; not again in each light.
 */
export const curvRow = (cv, floor = float(0)) => clamp(max(select(cv.greaterThan(0), cv, float(P.fallback)), floor).div(P.cMax), 0.0, 1.0).mul((P.height - 1) / P.height).add(0.5 / P.height);
/** (WP-SKINTONE) The curvature's floor without the SSS pass (skin.json preIntegrated.noSss; uA6.z 0), as the GLSL's A6_VERT. */
export const noSssFloor = () => select(reference('value', 'vec4', A6_UNIFORM).z.greaterThan(0.5), float(0), float(P.noSss ?? 0));
/** The fallback's row (a mesh without aCurv): skinA6.js A6_CURV0. */
export const CURV_ROW0 = Math.min(1, Math.max(0, P.fallback / P.cMax)) * ((P.height - 1) / P.height) + 0.5 / P.height;

/**
 * skinA6.js a6PreInt: the table at N.L (red by nl0, the normal before the relief; green, blue by nl) at the curvature's row c (curvRow,
 * from the vertex stage). WP-SKINTONE: T his own table (a texture node following his uPreInt: his melanin's step), else the profile's.
 */
export function preInt(nl0, nl, c, T = null) {
  const k = (P.width - 1) / P.width, o = 0.5 / P.width;
  const at = (x) => vec2(clamp(x.mul(0.5).add(0.5), 0.0, 1.0).mul(k).add(o), c);
  const tap = (uv) => (T ? T.sample(uv).level(0) : texture(preIntTexture(), uv).level(0));
  return vec3(tap(at(nl0)).r, tap(at(nl)).gb);
}
/** skinA6.js a6Tr: the light through the thin parts from behind (thin: aCurv.y; WP-SKINTONE: tint his pigments', transmitTint, else the rules' tint). */
export const transmit = (L, Nv, V, thin, tint = null) =>
  (tint ?? vec3(...TR.tint.map((v) => v * TR.scale)).mul(thin)).mul(pow(clamp(dot(V, normalize(L.add(Nv.mul(TR.distortion))).negate()), 0.0, 1.0), TR.power));

/* --------------------------------------------------------- his pigments (WP-SKINTONE) --------------------------------------------------------- */

/** A row (0..4) of his pigments' uniform (material.userData.U.uHb.value: render/skinPigment.js pigmentUniform): one plain vec4 uniform. */
export function hbRow(i) {
  const v = new Vector4();
  return uniform(v).onObjectUpdate(({ material }) => {
    const a = material?.userData?.U?.uHb?.value;
    if (a) v.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
    return v;
  });
}
const PGM = PIGMENT, PGT = PGM.table, PGG = PGM.global, HF = SC.P.H;
/**
 * (WP-SKINTONE) His skin's albedo (linear) from his pigments at the rest point p (render/skinPigment.js hbAt, albedoAt; the GLSL's
 * vertex vPig, operator/skinA6.js A6_VERT, the same numbers): his blood and the blood's map by region (skin.json pigment.map, written
 * into the WGSL), × blushing (FE.x), × the states (uHb[2]), × his skin's age (SkL.z), the states' whole-skin factors, the oxygenated
 * block's share; the pigment table at his melanin's place, both blocks mixed, × the carotene's tint. Per pixel here (the WebGPU
 * vertex stage's outputs are at their budget, WP-GPUVARY): a few gaussians a skin pixel.
 */
export function pigmentColor({ p, FE, SkL }) {
  const R0 = hbRow(0), R1 = hbRow(1), S = hbRow(2);
  const q = p.sub(vec3(...HF.o)), h = vec3(dot(q, vec3(...HF.x)), dot(q, vec3(...HF.y)), dot(q, vec3(...HF.z)));
  const ax = abs(h.x);
  let hb = R0.y, hx = R0.z, hf = float(0);
  for (const R of PGM.map) {
    const d = vec2(ax.sub(R.c[0]).div(R.r[0]), h.y.sub(R.c[1]).div(R.r[1]));
    const e = exp(dot(d, d).negate()).mul(step(R.z, h.z));
    const fl = e.mul(FE.x.mul(R.blush).add(S.x.mul(R.exert)).add(S.z.mul(R.anger)));
    hb = hb.add(e.mul(S.y.mul(R.cold).add(SkL.z.mul(R.age)).add(R.rest))).add(fl);
    hf = hf.add(fl);
    if (R.deox) hx = hx.sub(e.mul(R.deox).mul(S.y));
  }
  hb = hb.mul(S.x.mul(PGG.exert).add(S.z.mul(PGG.anger)).add(1)).mul(one.sub(S.y.mul(PGG.cold))).mul(one.sub(S.w.mul(PGG.fear)));
  hx = hx.add(one.sub(hx).mul(PGG.flushOxy).mul(min(1, hf.div(PGG.flushRef))));
  hx = clamp(hx.sub(S.w.mul(PGG.fearDeox)).sub(S.y.mul(PGG.coldDeox)), 0.0, 1.0);
  const v = clamp(hb.sub(PGT.hb[0]).div(PGT.hb[1] - PGT.hb[0]), 0.0, 1.0).mul((PGT.h - 1) / (2 * PGT.h)).add(0.5 / (2 * PGT.h));
  const T = pigmentTexture();
  return mix(texture(T, vec2(R0.x, v.add(0.5))).level(0).rgb, texture(T, vec2(R0.x, v)).level(0).rgb, hx).mul(R1.xyz);
}
/** (WP-SKINTONE) The light through, tinted by his pigments (the GLSL's vCurv.yzw): the baked weight × norm × exp(−sigma × the thickness past thin[0], mm). */
export const transmitTint = (thin) => thin.mul(hbRow(4).xyz).mul(exp(hbRow(3).xyz.mul(one.sub(thin)).mul((TR.thin[1] - TR.thin[0]) * 1000).negate()));

/**
 * The skin's direct light, added to three's (lm its lighting model, d the light's data): S { mask (the skin, a float node), n0 (the
 * view normal before the pores' relief: the red's), curv (vec2: curvature, thinness), wrap ([r, g, b]) }. The diffuse as WebGL's
 * sIrr (the wrap at skinShade 0, the table and the light through at 1+), its difference to three's N.L laid over three's; the
 * second lobe at skinShade 2+ (three's single lobe taken back out, the two mixed in its place).
 */
export function skinDirect(lm, d, S) {
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  const L = d.lightDirection, Nv = normalView, V = positionViewDirection;
  const nl = dot(Nv, L), nl0 = dot(S.n0, L);
  const sw = vec3(...(S.wrap ?? N.wrap.w));
  const gj = clamp(vec3(nl0, nl, nl).add(sw).div(sw.add(1)), 0.0, 1.0);
  const pi = preInt(nl0, nl, S.curv.x, S.preTex ?? null).add(transmit(L, Nv, V, S.curv.y, S.tr ?? null));
  const sIrr = select(A6.x.greaterThan(0.5), pi, gj);
  const dotNL = clamp(nl, 0.0, 1.0);
  const F = F_Schlick({ f0: specularColor, f90: specularF90, dotVH: clamp(dot(V, L.add(V).normalize()), 0.0, 1.0) });
  const dif = sIrr.sub(dotNL).mul(d.lightColor).mul(BRDF_Lambert({ diffuseColor: diffuseContribution })).mul(one.sub(F)).mul(S.mask);
  d.reflectedLight.directDiffuse.addAssign(dif);
  // two lobes (skinA6.js SPEC_A6): the skin's roughness × each lobe's scale, mixed
  const two = step(0.5, S.mask).mul(step(1.5, A6.x));
  const ggx = (r) => BRDF_GGX({ lightDirection: L, f0: specularColorBlended, f90: specularF90, roughness: r });
  const lobes = mix(ggx(clamp(roughness.mul(SP.lobe0), 0.045, 1.0)), ggx(clamp(roughness.mul(SP.lobe1), 0.045, 1.0)), SP.mix);
  const msc = lm.multiScatteringCompensation ?? float(1), g0 = ggx(roughness);
  d.reflectedLight.directSpecular.addAssign(dotNL.mul(d.lightColor).mul(lobes.sub(g0)).mul(msc).mul(two));
  // (FEAT-455: the skin's oil, render/skinLook.js: the light's specular × it, as the GLSL's specularBRDF*=sOil (1 off the skin))
  if (S.oil) d.reflectedLight.directSpecular.addAssign(dotNL.mul(d.lightColor).mul(mix(g0, lobes, two)).mul(msc).mul(S.oil.sub(1)));
}

/** shader.js's aomap step on skin: the indirect light's occlusion warmer (red less, blue more), S.ao the occlusion (three's aoNode applies the plain one). */
export function skinIndirect(C, S) {
  const ao = max(S.ao, 1e-4);
  const warm = mix(vec3(1), pow(vec3(ao), vec3(...N.ao.warm)).div(ao), S.mask);
  C.irradiance?.mulAssign(warm);
  C.iblIrradiance?.mulAssign(warm);
  // (FEAT-455: the environment's reflection × the skin's oil too, as the GLSL's indirectSpecular*=aoD*sSpO*sOil)
  if (S.oil) C.radiance?.mulAssign(S.oil);
}

/* ------------------------------------------------- the look by region and age (FEAT-455, WP-AGESKIN) ------------------------------------------------- */

const LK = SKIN_LOOK;
/** (a tint as what it takes off: 1 - tint, as skinLook.js writes it) */
const offOf = (a) => vec3(...a.map((x) => 1 - x));
/**
 * render/skinLook.js SKIN_LOOK_COMMON and SKIN_LOOK_BODY (garment.js skinSurf's, after the pores): s { sc, sr } vars (changed; in an
 * Fn), o { p (bind pose), vG, vA (the band-limited noise), kA (his skin's age, at most 1: uSkL.z), A6x (the tier's skinShade) }: the
 * sheen broken at the 4 mm scale (tiers.breakup and up), the skin's own uneven colour, the elbows and knees rougher and darker with
 * age (none off the arms and legs: the face's vG.x 3.25). (FEAT-455 stage 2, WP-AGESKIN2) The old ramp kO (skinLook.js oldOf): the
 * uneven colour more so, the age spots, the backs of the hands thin (paler, bluish); (WP-AGESKIN5) the spots small, soft and many, band-limited (vA), more with kO; the oil's base broken at ~3 cm (breakup.oil,
 * the sheen's brightness that still resolves at 4 m). → the oil's base (the specular's factor, a number node).
 */
export function skinLookBase(s, { p, vG, vA, kA, A6x }) {
  const BU = LK.breakup, MO = LK.mottle, J = LK.joints, OL = LK.old;
  const kO = smoothstep(OL.ramp[0], OL.ramp[1], kA);
  s.sr.addAssign(vA(p, BU.f).sub(0.5).mul(BU.k).mul(step(LK.tiers.breakup - 0.5, A6x)));
  s.sc.mulAssign(vec3(...MO.tint.map((x) => MO.k * (x - 1))).mul(smoothstep(MO.e[0], MO.e[1], vn(p.mul(MO.f))).mul(kO.mul(MO.old).add(1))).add(1)
    .sub(offOf(OL.spots.tint).mul(kO.mul(smoothstep(kO.mul(-(OL.spots.more ?? 0)).add(OL.spots.e[0]), OL.spots.e[1], vA(p, OL.spots.f))))));
  const q = vG.y.sub(J.t).div(J.wd);
  const ek = select(abs(vG.x.sub(1.5)).lessThan(1), exp(q.mul(q).negate()), float(0));
  s.sr.addAssign(ek.mul(kA.mul(J.age).add(J.rough)));
  s.sc.mulAssign(one.sub(offOf(J.tint).mul(ek.mul(kA.mul(J.ageDark).add(J.dark)))).sub(offOf(OL.thin.hand).mul(kO.mul(step(abs(vG.x.sub(4)), 0.5)))));
  return vn(p.mul(BU.oil.f)).sub(0.5).mul(BU.oil.k).add(1).mul(LK.oil.base);
}
/**
 * render/skinLook.js SKIN_LOOK_FACE (garment.js skinSurf's face, in the flush's own map's place): s { sc, sr } vars (changed; in an
 * Fn), o { h (head-local), kA (his skin's age, at most 1) }: the eight regions' weights (oil, dry, red, dark; each at most 1, as
 * skinLook.js faceRegionsAt), the roughness by dry and oil, the skin under the eyes darker with age (and old: kO); the thin skin
 * (skinLook.js thinAt: the temples, under the eyes) paler and bluish old. → { flush (the red: the flush's map), oil (the oil's factor
 * over the base: the T-zone shinier, an old face less) }.
 */
export function skinLookFace(s, { h, kA }) {
  const F = LK.face, O = LK.oil, OL = LK.old;
  const kO = smoothstep(OL.ramp[0], OL.ramp[1], kA);
  let w = vec4(0), th = float(0);
  for (const R of F.regions) {
    const q = vec2(abs(h.x).sub(R.c[0]).div(R.r[0]), h.y.sub(R.c[1]).div(R.r[1]));
    const e = exp(dot(q, q).negate()).mul(step(R.z, h.z));
    w = w.add(vec4(R.oil, R.dry, R.red, R.dark).mul(e));
    if (R.thin) th = th.add(e.mul(R.thin));
  }
  const skw = min(w, vec4(1)).toVar('tsl_skw');
  s.sr.addAssign(skw.y.mul(F.rough.dry).sub(skw.x.mul(F.rough.oil)));
  s.sc.mulAssign(one.sub(offOf(F.dark.tint).mul(skw.w.mul(kA.mul(F.dark.age).add(kO.mul(F.dark.old)).add(F.dark.k)))).sub(offOf(OL.thin.tint).mul(kO.mul(min(th, 1)))));
  return { flush: skw.z, oil: skw.x.mul(O.gain).mul(one.sub(kA.mul(O.ageLoss))).add(1) };
}

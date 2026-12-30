import * as THREE from 'three';
import {
  Fn, If, float, int, vec2, vec3, uniform, attribute, select, mix, smoothstep, clamp, floor, fract, dot, normalize, abs, cos, sin, pow, sign,
  inverseSqrt, mod, cross, length, positionLocal, normalLocal, screenCoordinate,
} from 'three/tsl';
import { SC } from '../operator/sculpt.js';
import { TC, TOOTH_LEAN, TEETH_FRAG_SURF, TEETH_VERT_DECL } from '../operator/faceTeeth.js';
import { FID } from '../operator/faceRig.js';
import { TEETH_VARY } from '../sim/teethVary.js';
import { vec4s } from './tslFace.js';

/**
 * The teeth close up on the WebGPU path (WP-GPUTEETH2, FEAT-376; docs/engine/people/hair-and-faces.md "The close-up teeth on
 * WebGPU"): operator/faceTeeth.js's GLSL in TSL, from the same uniforms (the material's uTE, uTP: rig.js applyFace,
 * updateFace) and the same numbers (faceTeeth.js TC, TOOTH_LEAN, sim/teethVary.js's sculpt).
 *
 *   TEETH_GLSL_NUMBERS            the GLSL's own literals this port repeats (each `glsl` found in faceTeeth.js's text by the tests)
 *   isCloseTeeth(vId, vUV)        a close-up tooth's or gum's pixel (id 22, aUV.x > 1.5), not the painted strip's
 *   teethFadeKeep(w, td, close)   the cross-fade's rule in numbers: whether a teeth pixel is drawn (the strip, or a close-up tooth
 *                                 or gum: close), w uTE[33].w (0 the strip .. 1 the teeth), td the pixel's dither 0..1
 *   teethFadeNode({ vId, vUV })   that rule in TSL on the drawn material's uTE[33].w (one vec4 in the object group, no buffer):
 *                                 → a bool node, false where the pixel is cut (the figure's mask, tslMaterials.js figureSurface)
 *   teethRows(U)                  uTE and uTP joined in one uniform array (one buffer a stage), its .at their offsets
 *   teethPlaceNode(T)             the vertex stage's teethP and teethN (faceTeeth.js TEETH_VERT): a close-up tooth's or gum's
 *                                 vertex (id 22, aUV.x > 1.5) of a sculpted head (aG.x 2.5..3.1) placed on the arch where the
 *                                 teeth show (uTE[33].w > 0), before skinning; a void Fn (tslFace.js withMouthLight's `also`)
 *   teethCloseSurface(T, vUV)     their enamel and gums (faceTeeth.js TEETH_FRAG_SURF): { color, rough, metal, em }
 *
 * WebGL cross-fades the painted strip and the close-up teeth over TC.FADE s by a screen dither (the strip cut where
 * uTE[33].w > td, the teeth where uTE[33].w <= td): the WebGPU path drew neither part of it (the strip stayed whole and the
 * close-up parts were never placed, the figure's vertex shader not being ported), so its close-up switch was a pop. Here the
 * same rule cuts the same pixels' share (WebGPU's pixel rows count from the top, WebGL's from the bottom: the same dither,
 * mirrored), and the close-up parts are placed as the GLSL places them. A close-up part's pixel where the teeth do not
 * show (uTE[33].w 0: the ICT head's own uTE is all 0, and every far rung) is cut: such a part is never drawn unplaced.
 * The sculpted head's other face moves (its jaw, the teeth's size slider) are not on this path (gpuPath.json notPorted):
 * the close-up teeth are placed at rest as the rest of that head.
 */

const HF = SC.P.H;
const HO = () => vec3(...HF.o), HX = () => vec3(...HF.x), HY = () => vec3(...HF.y), HZ = () => vec3(...HF.z);
const lin = (r, g = r, b = r) => vec3(r ** 2.2, g ** 2.2, b ** 2.2);
const linN = (c) => pow(c, vec3(2.2));
const one = float(1);

/**
 * The GLSL's own literals this port repeats: the dither (garment.js's strip and TEETH_FRAG_SURF), the parts' split (aUV.x
 * 1.5), the strip's cut (any fade) and the teeth's (the fade over the dither); test/gpuTeeth2.test.js finds each `glsl`.
 */
export const TEETH_GLSL_NUMBERS = {
  dither: { k: 52.9829189, v: [0.06711056, 0.00583715], glsl: 'fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))' },
  closeTeeth: { glsl: 'if(uTE[33].w<=td)discard;' },
  strip: { glsl: 'if(uTE[33].w>0.&&uTE[33].w>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;' },
  part: { x: 1.5, glsl: 'if(aUV.x>1.5){w=teethRow(aUV.y);if(uTE[33].w>0.){h=teethP(aUV.x,aUV.y);fn=teethN(aUV.x,aUV.y,h);}}' },
};
const DI = TEETH_GLSL_NUMBERS.dither;
/** The screen dither (the GLSL's td): 0..1 by the pixel. */
const dither = () => fract(fract(dot(screenCoordinate.xy, vec2(...DI.v))).mul(DI.k));

/** The cross-fade's rule (the GLSL's, in numbers): a strip pixel cut where w > 0 and w > td; a close-up one cut where w <= td. */
export function teethFadeKeep(w, td, close) {
  return close ? w > td : !(w > 0 && w > td);
}

/** uTE[33] (the teeth's fade in w) of the drawn material, one vec4 in the object group (as tslFace.js U4At). */
const fadeVec = () => {
  const v = new THREE.Vector4();
  return uniform(v).onObjectUpdate(({ material }) => {
    const a = material?.userData?.U?.uTE?.value;
    if (a) v.set(a[33 * 4] ?? 0, a[33 * 4 + 1] ?? 0, a[33 * 4 + 2] ?? 0, a[33 * 4 + 3] ?? 0);
    else v.set(0, 0, 0, 0);
    return v;
  });
};

/** A close-up tooth's or gum's pixel (id 22, aUV.x > 1.5; the painted strip's aUV.x is 0 or 1). */
export const isCloseTeeth = (vId, vUV) => abs(vId.sub(FID.teeth)).lessThan(0.5).and(vUV.x.greaterThan(TEETH_GLSL_NUMBERS.part.x));

/** The fade in TSL (teethFadeKeep) for the teeth's pixels (id 22) of the drawn figure's material: → bool, false where cut. */
export function teethFadeNode({ vId, vUV }) {
  const w = fadeVec().w, td = dither();
  const teeth = abs(vId.sub(FID.teeth)).lessThan(0.5);
  const close = vUV.x.greaterThan(TEETH_GLSL_NUMBERS.part.x);
  const cutStrip = close.not().and(w.greaterThan(0)).and(w.greaterThan(td));
  const cutClose = close.and(w.lessThanEqual(td));
  return teeth.not().or(cutStrip.or(cutClose).not());
}

/** uTE (TC.NTE vec4s) and uTP (TC.NTP) of the material's uniforms U in one array: one buffer a stage. */
export function teethRows(U) {
  return vec4s(null, 0, [
    [U.uTE, TC.NTE],
    [U.uTP, TC.NTP],
  ]);
}

/* ------------------------------------------------------------ the vertex stage ------------------------------------------------------------ */

const TSC = TEETH_VARY.sculpt, PROC = TOOTH_LEAN.proc;
/** c an integer-valued float node: its class's entry k of a table T (by class, [upper, lower]: r its row). */
const byClass = (T, c, r) => T.reduceRight((acc, x, i) => select(abs(c.sub(i)).lessThan(0.5), select(r.greaterThan(0.5), float(x[1]), float(x[0])), acc), float(0));
const isC = (c, k) => abs(c.sub(k)).lessThan(0.5);
const signPow = (x, e) => sign(x).mul(pow(abs(x), e));

/** teethRow (faceTeeth.js): 1 the lower row's parts, 0 the upper's. */
const teethRow = (uy) => select(uy.greaterThanEqual(40).and(uy.lessThan(79)).or(uy.greaterThan(83.5)), float(1), float(0));

/** faceTeeth.js toothL: a tooth's point in its own frame (c its class, ph round it, cap its top). */
function toothL(c, W, B, L, ch, sk, t, ph, cap) {
  const t2 = t.mul(t);
  const tw = TC.TUSK_W;
  // (each class's half widths across (a) and through (b), the squareness e, the curve cv, the top's dip)
  const a0 = select(isC(c, 0), W.mul(t.mul(0.22).add(0.78)),
    select(isC(c, 1).or(isC(c, 4)), W.mul(one.sub(t2.mul(0.75))),
      select(isC(c, 2), W.mul(one.sub(t2.mul(0.25))),
        select(isC(c, 3), W.mul(one.sub(t2.mul(0.12))),
          select(isC(c, 5), W.mul(tw).mul(one.sub(t.mul(0.75))), W.mul(one.sub(t2.mul(0.5))))))));
  const b0 = select(isC(c, 0), B.mul(one.sub(t.mul(0.8))),
    select(isC(c, 1).or(isC(c, 4)), B.mul(one.sub(t2.mul(0.6))),
      select(isC(c, 2), B.mul(one.sub(t2.mul(0.25))),
        select(isC(c, 3), B.mul(one.sub(t2.mul(0.12))),
          select(isC(c, 5), B.mul(tw).mul(one.sub(t.mul(0.75))), B.mul(one.sub(t2.mul(0.5))))))));
  const e = select(isC(c, 0).or(isC(c, 2)).or(isC(c, 3)), float(0.7), float(1));
  const cv = select(isC(c, 4), float(-0.08), float(0));
  const dip = select(isC(c, 2), float(0.05), select(isC(c, 3), float(0.07), float(0)));
  const k = smoothstep(0, 0.3, t).mul(0.14).add(0.86);
  const a = a0.mul(k), b = b0.mul(k), cs = cos(ph), sn = sin(ph);
  const lx = select(cap, float(0), a.mul(signPow(cs, e)));
  const ly0 = select(cap, float(0), b.mul(signPow(sn, e)));
  // (a tusk: forward out of the gum, then up)
  const F = L.mul(TC.TUSK_F), S = L.add(sk), dn = F.mul(float(2).sub(t.mul(2))), dv = S.mul(t.mul(2 * (1 - TC.TUSK_R)).add(TC.TUSK_R));
  const dl = length(vec2(dn, dv));
  const tusk = vec3(lx, F.mul(t.mul(2).sub(t2)).add(ly0.mul(dv).div(dl)), sk.negate().add(S.mul(t.mul(TC.TUSK_R).add(t2.mul(1 - TC.TUSK_R)))).sub(ly0.mul(dn).div(dl)));
  const lz0 = sk.negate().add(L.add(sk).mul(t)).sub(select(cap, dip.mul(L), float(0)));
  const lz = lz0.mul(one.sub(ch.mul(0.55).mul(select(cap, float(0.5), cs.mul(0.5).add(0.5))).mul(t)));
  const plain = vec3(lx, ly0.add(cv.mul(L).mul(t2)), lz);
  return select(isC(c, 5), tusk, plain);
}

/** faceTeeth.js teethP: a close-up part's point (head-local) at its (ux, uy); TE(i), TP(i) the uniforms' vec4s. */
function teethP(TE, TP, ux, uy) {
  const r = teethRow(uy), lo = r.greaterThan(0.5);
  const R = select(lo, TE(33), TE(32));
  const hw = R.x, D = R.y, zc = R.z, rec = TE(34).z, V = select(lo, float(1), float(-1));
  const yg = select(lo, float(TC.MY + TC.YG[1]), float(TC.MY + TC.YG[0]));
  const hw2 = hw.mul(hw);
  // a gum: across it (ci its five points), along the arch by s
  const xe = select(lo, TE(34).w, TE(32).w);
  const sG = uy.sub(80).sub(r.mul(4)).sub(1), xG = sG.mul(xe);
  const mG = D.mul(2).mul(xG).div(hw2), kG = inverseSqrt(mG.mul(mG).add(1));
  const ci = floor(ux.sub(2).mul(TC.NC - 1).add(0.5));
  const Bg = mix(TE(35).x, TE(35).y, smoothstep(0.3, 0.8, abs(xG).div(hw))).add(0.0004);
  const pick = (T) => T.reduceRight((acc, x, i) => (i === T.length - 1 ? float(x) : select(isC(ci, i), float(x), acc)), float(0));
  const nG = pick(TC.GUM_B).mul(Bg).add(pick(TC.GUM_N));
  const vG = pick(TC.GUM_V).sub(rec.mul(TC.RECEDE));
  const gum = vec3(xG.add(mG.mul(kG).mul(nG)), yg.add(V.mul(vG)), zc.sub(D.mul(xG).mul(xG).div(hw2)).add(kG.mul(nG)));
  // a tooth: its slot k, t along it (0 its root .. 1 its tip)
  const kf = floor(uy.sub(8).mul(0.5).add(1e-4)), k = int(kf);
  const t = uy.sub(8).sub(kf.mul(2));
  const P = TP(k), E = TE(k);
  const cx = P.x, W = P.y, L = P.z;
  const c = floor(mod(E.x, 64).div(8).add(1e-4));
  const fr = E.w.sub(floor(E.w.add(1e-4))), ch = select(fr.greaterThan(0), fr.div(0.99), float(0));
  const m = D.mul(2).mul(cx).div(hw2), kt = inverseSqrt(m.mul(m).add(1));
  const z = zc.sub(D.mul(cx).mul(cx).div(hw2));
  // (FEAT-376: turned and out of the arch: two signed bytes over the state and class)
  const hi = floor(E.x.div(64).add(1e-6));
  const qt0 = mod(hi, 256), qo0 = floor(hi.div(256));
  const qt = qt0.sub(select(qt0.greaterThan(127.5), float(256), float(0))), qo = qo0.sub(select(qo0.greaterThan(127.5), float(256), float(0)));
  const tu = qt.mul(TSC.turnMax / 127), ou = qo.mul(TSC.outMax / 127);
  const N0 = vec3(m.mul(kt), 0, kt), Tg0 = vec3(kt, 0, m.mul(kt).negate());
  const bs = vec3(cx, yg, z).add(N0.mul(ou));
  const cu = cos(tu), su = sin(tu);
  const Tg1 = vec3(Tg0.x.mul(cu).sub(Tg0.z.mul(su)), 0, Tg0.x.mul(su).add(Tg0.z.mul(cu)));
  const N1 = vec3(N0.x.mul(cu).sub(N0.z.mul(su)), 0, N0.x.mul(su).add(N0.z.mul(cu)));
  // (a tusk's out mostly forward, its own sideways by its tilt)
  const q = normalize(vec2(N1.x.mul(P.w.mul(TC.TUSK_S[1]).add(TC.TUSK_S[0])), N1.z));
  const tk = isC(c, 5);
  const N = select(tk, vec3(q.x, 0, q.y), N1), Tg = select(tk, vec3(q.y, 0, q.x.negate()), Tg1);
  const th = select(tk, float(0), byClass(PROC, c, r).add(P.w.mul(TOOTH_LEAN.tilt))), ct = cos(th), st = sin(th);
  const ev = vec3(st.mul(N.x), ct.mul(V), st.mul(N.z)), en = vec3(ct.mul(N.x), st.negate().mul(V), ct.mul(N.z));
  const cap = ux.greaterThan(5.25);
  const l = toothL(c, W, E.z, L, ch, rec.mul(TC.RECEDE).add(TC.SINK), t, select(cap, float(0), ux.sub(4).mul(Math.PI * 2)), cap);
  const tooth = select(W.lessThanEqual(0), vec3(cx, yg, z), bs.add(Tg.mul(l.x)).add(en.mul(l.y)).add(ev.mul(l.z)));
  return select(ux.lessThan(3.5), gum, tooth);
}

/** faceTeeth.js teethN: its normal by differences along its two directions, turned out from its middle (p its point). */
function teethN(TE, TP, ux, uy, p) {
  const gum = ux.lessThan(3.5), cap = ux.greaterThan(5.25), r = teethRow(uy);
  const kb = floor(uy.sub(8).mul(0.5).add(1e-4)).mul(2).add(8);
  const du = select(gum, float(0.02), float(0.01)), dc = select(gum, float(1 / (TC.NC - 1)), float(0.02));
  const va = select(gum, ux.sub(2), uy.sub(kb));
  const sg = select(va.add(dc).lessThanEqual(1.000001), float(1), float(-1));
  // (the cap: from the ring under it; else a step round or along, and a step across)
  const a = teethP(TE, TP, select(cap.or(gum), ux, mod(ux.sub(4).add(du), 1).add(4)), select(cap, uy.sub(0.25), select(gum, uy.add(du), uy)));
  const b = teethP(TE, TP, select(gum, ux.add(sg.mul(dc)), ux), select(gum, uy, uy.add(sg.mul(dc))));
  const c0 = teethP(TE, TP, select(gum, float(2.5), float(5.5)), select(gum, uy, kb.add(va))).add(vec3(0, select(gum, select(r.greaterThan(0.5), float(0.0035), float(-0.0035)), float(0)), 0));
  const d = p.sub(a);
  const capN = select(dot(d, d).lessThan(1e-30), vec3(0, 0, 1), normalize(d));
  const n = cross(a.sub(p), b.sub(p).mul(sg));
  const nOut = select(dot(n, p.sub(c0)).lessThan(0), n.negate(), n);
  const side = select(dot(n, n).lessThan(1e-30), vec3(0, 0, 1), normalize(nOut));
  return select(cap, capN, side);
}

/**
 * The close-up parts placed (faceTeeth.js TEETH_VERT on WebGL, in faceRig.js FACE_VERT): T teethRows' node. A void Fn for
 * the vertex stage before skinning (tslFace.js withMouthLight's also): on a geometry with aUV, a vertex of id 22 with aUV.x
 * > 1.5 on a sculpted head (aG.x 2.5..3.1) where uTE[33].w > 0 moved to its place on the arch (head-local, into the
 * figure's frame by the head's frame: garment.js HO, HX, HY, HZ) and its normal with it; the rest as they are (the parts
 * laid folded: no area).
 */
export function teethPlaceNode(T) {
  const TE = (i) => T.element(typeof i === 'number' ? i + T.at[0] : i.add(T.at[0]));
  const TP = (i) => T.element(typeof i === 'number' ? i + T.at[1] : i.add(T.at[1]));
  return Fn((builder) => {
    if (!builder.geometry?.hasAttribute?.('aUV')) return;
    const id = attribute('aId', 'float'), g = attribute('aG', 'vec2'), uv = attribute('aUV', 'vec2');
    const on = abs(id.sub(FID.teeth)).lessThan(0.5).and(uv.x.greaterThan(TEETH_GLSL_NUMBERS.part.x)).and(g.x.greaterThan(2.5)).and(g.x.lessThan(3.1)).and(TE(33).w.greaterThan(0));
    // (put on positionLocal and normalLocal outside the branch: three sets each up where it is first read, tslBody.js neckMoveNode)
    const P = vec3(positionLocal).toVar('tsl_tthP'), Nn = vec3(normalLocal).toVar('tsl_tthN');
    If(on, () => {
      const h = teethP(TE, TP, uv.x, uv.y).toVar('tsl_tthH');
      const fn = teethN(TE, TP, uv.x, uv.y, h);
      P.assign(HO().add(HX().mul(h.x)).add(HY().mul(h.y)).add(HZ().mul(h.z)));
      Nn.assign(normalize(HX().mul(fn.x).add(HY().mul(fn.y)).add(HZ().mul(fn.z))));
    });
    positionLocal.assign(P);
    normalLocal.assign(Nn);
  }, 'void');
}

/* ------------------------------------------------------------ the fragment ------------------------------------------------------------ */

/** faceTeeth.js TEETH_FRAG rgb24: a colour packed in one number, 0..1 sRGB. */
const rgb24 = (v) => vec3(floor(v.div(65536)), mod(floor(v.div(256)), 256), mod(v, 256)).div(255);

/**
 * The close-up teeth's and gums' surface (faceTeeth.js TEETH_FRAG_SURF, line for line but the light under it, sSSS: the SSS
 * mask is the skin's on this path): T teethRows' node, vUV the figure's aUV. → { on (id 22's close-up parts: use vId), color,
 * rough, metal, em }.
 */
export function teethCloseSurface(T, vUV) {
  const TE = (i) => T.element(typeof i === 'number' ? i + T.at[0] : i.add(T.at[0]));
  const x = vUV.x, y = vUV.y;
  // the gums: the set's colour, wet, darker towards the back
  const ci = x.sub(2), s = y.sub(80).sub(select(y.greaterThan(83.5), float(5), float(1)));
  const gc = linN(rgb24(TE(34).y)).mul(sin(s.mul(90).add(ci.mul(7))).mul(0.08).add(0.92)).mul(mix(1, 0.5, smoothstep(0.4, 0.95, abs(s)))).mul(mix(1.12, 0.9, abs(ci.sub(0.5)).mul(2)));
  // a tooth's enamel by its slot k
  const kf = floor(y.sub(8).mul(0.5).add(1e-4)), k = int(kf);
  const t = clamp(y.sub(8).sub(kf.mul(2)), 0, 1);
  const E = TE(k);
  const st = floor(mod(E.x.add(0.5), 8)), c = floor(mod(E.x, 64).div(8).add(1e-4));
  const fl = floor(E.w.add(1e-4)), fr = E.w.sub(fl), ch = select(fr.greaterThan(0), fr.div(0.99), float(0)), wr = TE(34).x;
  const j = select(kf.lessThan(16), kf, kf.sub(16)), back = smoothstep(2.5, 7, abs(j.sub(7.5)));
  let tc = linN(rgb24(E.y));
  tc = mix(tc.mul(vec3(0.9, 0.82, 0.66)), tc, smoothstep(0.05, 0.45, t));
  tc = mix(tc, tc.mul(vec3(0.74, 0.8, 0.9)), smoothstep(0.72, 1, t).mul(select(isC(c, 0), float(0.7), float(0.3))));
  tc = mix(tc, lin(0.74, 0.6, 0.38), wr.mul(0.6).mul(smoothstep(0.8, 1, t)));
  tc = tc.mul(fract(sin(kf.mul(12.9898)).mul(43758.5453)).mul(0.1).add(0.94)).mul(mix(1, 0.42, back));
  const gold = isC(st, 2);
  let sc = tc, sr = select(gold, float(0.24), mix(0.12, 0.26, wr)), sm = select(gold, float(0.9), float(0));
  // a filling: on a premolar's or a molar's top, the others' front; amalgam dark, gold
  const ph = select(x.greaterThan(5.25), float(1.57), fract(x.sub(4)).mul(Math.PI * 2));
  const mk0 = select(isC(c, 2).or(isC(c, 3)), smoothstep(0.8, 0.92, t).mul(smoothstep(-0.2, 0.4, sin(x.mul(25).add(kf)))), one.sub(smoothstep(0.12, 0.2, abs(t.sub(0.6)))).mul(smoothstep(0.55, 0.85, sin(ph))));
  const mk = select(fl.greaterThan(0.5), mk0, float(0));
  const g2 = fl.greaterThan(1.5);
  sc = mix(sc, select(g2, lin(0.83, 0.63, 0.26), lin(0.34, 0.34, 0.36)), mk);
  sm = mix(sm, 0.9, mk);
  sr = mix(sr, select(g2, float(0.24), float(0.36)), mk);
  // a break's face rough
  const bk = select(ch.greaterThan(0).or(isC(st, 5)).and(t.greaterThan(0.82)), smoothstep(0.82, 0.95, t).mul(select(isC(st, 5), float(1), float(0.8))), float(0));
  sc = mix(sc, lin(0.72, 0.6, 0.42).mul(0.9), bk.mul(0.6));
  sr = mix(sr, 0.55, bk);
  const isGum = x.lessThan(3.5);
  return {
    color: select(isGum, gc, sc),
    rough: select(isGum, float(0.3), sr),
    metal: select(isGum, float(0), sm),
    em: select(isGum, gc.mul(0.08), tc.mul(one.sub(back)).mul(0.04)),
  };
}

/** (the tests) the GLSL this port follows. */
export const TEETH_GLSL = { vert: TEETH_VERT_DECL, surf: TEETH_FRAG_SURF };

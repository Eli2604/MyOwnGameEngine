/**
 * The face's wrinkles (FEAT-287, FEAT-290): the forehead's lines, the crow's feet, the nasolabial folds and the frown's
 * upright lines between the brows, as the face's own relief (the skin's bump height and a little darkness in the crease:
 * garment.js skinSurf). Each a mask on the head at rest (head-local, the place the skin had before the face moved: on the
 * ICT head the fragment reads its rest positions, shader.js aRest), so a wrinkle moves with the skin it is on and never
 * lies over an eye or a lid (off within eyeClear of each eye's middle); and a weight: a faint one at rest (by his age) and
 * the rest by the expression that makes it (the brows raised: the forehead; a smile and the squint: the crow's feet; a smile
 * and the upper lip raised: the folds; the brows drawn down: the frown). Its numbers: src/files/rules/face.json wrinkles.
 *
 * FEAT-347 (WP-FACEEMO): the brow action units each their own lines. The frontalis (AU1, AU2): the inner brows raised (B[0] > 0)
 * line the forehead's middle and bow its lines up there (the worried forehead's omega), the outer (B[1] > 0) its sides; the
 * corrugator (AU4: the brows drawn down, B[0] < 0, or the ICT head's browDown shape, uWrk.w): the frown's upright lines, a
 * second pair leaning out beside the first; the procerus: short level lines across the nose's root. Rules: face.json
 * wrinkles.brows. And a static age-wrinkle amount (ageWrinkles 0..1: FaceAnim E[1], uFE.y; WP-FACESHAPE's age) added to
 * the age they read (wrinkleAge), the lines deeper with it (wrinkles.age.deeper).
 *
 * FEAT-455 stage 2 (WP-AGESKIN2): an old face's own lines by the skin's old ramp kO (render/skinLook.js SKIN_LOOK_COMMON: 0 at
 * 45 years and under, 1 by ~75; face.json wrinkles.old): the forehead's, the crow's feet's and the folds' rest weights up, the
 * relief deeper, the forehead's furrows wider, the crow's feet reaching in under the eyes (the lines over the eye bags).
 *
 *   WRINKLES                     the numbers
 *   wrinkleAge(age, sculpt, aw)  the age the wrinkles read: his looks' age (0..1) past 0.35, the sculpt's own, the static amount
 *   wrinkleMasks(h, o, W, upIn, kO)  each mask at a head-local point at rest (0..1; the lines' pattern in it; upIn: the arch's
 *                                raise; kO the old ramp)
 *   wrinkleWeights(B, G, ag, o, W, kO) each weight for a face pose's B (brows in, out, corners, upper lip) and G (squint: G[2]),
 *                                age 0..1, the old ramp kO 0..1
 *   WRINKLE_GLSL                 the same in the fragment (skinSurf: h, ax, E, de, ag, sc, sh in scope)
 */
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import { SMS } from '../render/skinLook.js';

export const WRINKLES = FACE_RULES.wrinkles;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sq = (x) => x * x;
/** The eyes' middles as the skin's painting has them (garment.js skinSurf E). */
export const WRINKLE_EYE = [0.031, 0.017, 0.071];
const BR = WRINKLES.brows, FRO = BR.frontalis, COR = BR.corrugator, PRO = BR.procerus;
/** The age the wrinkles read (0..1): his looks' age past 0.35 (uBuild.z), the sculpt's own (uFX[8].w), the static amount (uFE.y). */
export function wrinkleAge(age = 0, sculpt = 0, ageWrinkles = 0) {
  // (FEAT-360: past 85 years, his age over 1, the lines go on deepening: wrinkles.age over, to max)
  const adult = Math.min(1, Math.max(0, ss(0.35, 1, age) + sculpt + ageWrinkles));
  return Math.min(Math.max(1, WRINKLES.age.max ?? 1), adult + (WRINKLES.age.over ?? 0) * Math.max(0, age - 1));
}

/** Each mask at a head-local point at rest (the fine line pattern's anti-alias fade left out: the shader's aF). */
export function wrinkleMasks(h, o = {}, W = WRINKLES, upIn = 0, kO = 0) {
  const [x, y, z] = h, ax = Math.abs(x), E = WRINKLE_EYE;
  const de = Math.hypot(ax - E[0], y - E[1], z - E[2]);
  const clear = ss(W.eyeClear * 0.8, W.eyeClear, de);
  const F = W.fore, C = W.crow, R = W.frown, B = W.brows, FR = B.frontalis, CO = B.corrugator, PR = B.procerus, OL = W.old ?? {};
  // (the lines bowed up in the middle by the inner brows raised)
  const yA = y - FR.arch * Math.max(0, upIn) * (1 - ss(0, F.halfW, ax));
  o.fore = ss(F.y0, F.y0 + 0.008, y) * (1 - ss(F.y1 - 0.008, F.y1, y)) * (1 - ss(F.halfW * 0.7, F.halfW, ax)) * (z > 0.06 ? 1 : 0) * Math.pow(0.5 + 0.5 * Math.cos((yA * F.freq + 0.3 * Math.sin(x * 60)) * 2 * Math.PI), F.sharp - (OL.sharp ?? 0) * kO) * clear;
  o.mid = 1 - ss(FR.mid, FR.mid + FR.midFade, ax);
  // (FEAT-455 stage 2: old, reaching in under the eyes: crowX, crowDown, crowH by kO)
  const axo = ax + (OL.crowX ?? 0) * kO;
  o.crow = ss(C.x0, C.x0 + 0.004, axo) * (1 - ss(C.x1 - 0.008, C.x1, ax)) * (1 - ss(0, C.halfH + (OL.crowH ?? 0) * kO, Math.abs(y - E[1] + (OL.crowDown ?? 0) * kO))) * Math.pow(0.5 + 0.5 * Math.cos(((y - E[1]) * 260 + ax * 90) * 2 * Math.PI), 6) * clear;
  o.naso = Math.exp(-sq((ax - 0.018 - (-0.012 - y) * 0.35) / 0.0035)) * ss(-0.05, -0.042, y) * ss(-0.012, -0.02, y) * ss(0.07, 0.08, z) * 0.45 * clear;
  o.frown = (Math.exp(-sq((ax - 0.006) / 0.0012)) + CO.second * Math.exp(-sq((ax - CO.x2 - CO.tilt * (y - R.y0)) / 0.0012))) * ss(R.y0, R.y0 + 0.006, y) * (1 - ss(R.y1 - 0.006, R.y1, y)) * ss(0.08, 0.09, z) * (1 - ss(R.halfX + CO.x2 - 0.006, R.halfX + CO.x2 - 0.002, ax)) * clear;
  o.proc = Math.exp(-sq((y - PR.y) / PR.h)) * (1 - ss(PR.halfX * 0.6, PR.halfX, ax)) * ss(0.08, 0.09, z) * clear;
  return o;
}
/** Each wrinkle's weight for a pose (B, G: faceAnim.js FaceAnim's) and age (0..1: garment.js skinSurf ag). */
export function wrinkleWeights(B, G, ag, o = {}, W = WRINKLES, kO = 0) {
  const up = Math.max(B?.[0] ?? 0, B?.[1] ?? 0, 0), smile = Math.max(B?.[2] ?? 0, 0), lipUp = Math.max(B?.[3] ?? 0, 0), down = Math.max(-(B?.[0] ?? 0), 0), sq2 = Math.max(G?.[2] ?? 0, 0);
  const upIn = Math.max(B?.[0] ?? 0, 0), upOut = Math.max(B?.[1] ?? 0, 0), sp = W.brows.frontalis.spread, OL = W.old ?? {}, f0 = W.fore.rest * (0.4 + 0.6 * ag) + (OL.fore ?? 0) * kO;
  o.fore = f0 + W.fore.brows * up;
  // (the frontalis by its parts: the middle by the inner brows, the sides by the outer, each a share of the other's)
  o.foreIn = f0 + W.fore.brows * Math.max(upIn, sp * upOut);
  o.foreOut = f0 + W.fore.brows * Math.max(upOut, sp * upIn);
  o.crow = W.crow.rest * ag + (OL.crow ?? 0) * kO + W.crow.smile * smile + W.crow.squint * sq2;
  o.naso = W.naso.rest * (0.3 + 0.7 * ag) + (OL.naso ?? 0) * kO + W.naso.smile * smile + W.naso.lipUp * lipUp;
  o.frown = W.frown.rest * ag + W.frown.down * down;
  o.proc = W.brows.procerus.down * down;
  return o;
}
/** The lines' sum at a point for a pose (the fragment's `lines`: its darkness × dark, its relief × depth); kO the old ramp. */
export function wrinkleLines(h, B, G, ag, kO = 0) {
  const m = wrinkleMasks(h, {}, WRINKLES, B?.[0] ?? 0, kO), w = wrinkleWeights(B, G, ag, {}, WRINKLES, kO);
  return m.fore * (w.foreOut + (w.foreIn - w.foreOut) * m.mid) + 0.6 * m.crow * w.crow + 0.8 * m.naso * w.naso + m.frown * w.frown + m.proc * w.proc;
}

// (short literals, WP-AGESKIN2: no leading 0, no trailing zeros, '1.' not '1.0': the figure's program at its size budget)
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return s === '.' || s === '-.' ? '0.' : s;
};
const W = WRINKLES, F = W.fore, C = W.crow, N = W.naso, R = W.frown, OL = W.old ?? {};
/** In skinSurf after the brows and lips (h, ax, E, de, ag, kO (render/skinLook.js: the old ramp), sc, sh in scope; uFB, uFG the pose). */
export const WRINKLE_GLSL = `{float bIn=max(uFB.x,0.),bOu=max(uFB.y,0.);float wc=${SMS}(${f(W.eyeClear * 0.8)},${f(W.eyeClear)},length(vec3(ax,h.y,h.z)-vec3(${f(WRINKLE_EYE[0])},${f(WRINKLE_EYE[1])},${f(WRINKLE_EYE[2])})));
 float wFo=${SMS}(${f(F.y0)},${f(F.y0 + 0.008)},h.y)*(1.-${SMS}(${f(F.y1 - 0.008)},${f(F.y1)},h.y))*(1.-${SMS}(${f(F.halfW * 0.7)},${f(F.halfW)},ax))*step(.06,h.z)*pow(.5+.5*cos(((h.y-${f(FRO.arch)}*bIn*(1.-${SMS}(0.,${f(F.halfW)},ax)))*${f(F.freq)}+.3*sin(h.x*60.))*6.2832),${f(F.sharp)}-${f(OL.sharp ?? 0)}*kO)*wc;
 float wCr=${SMS}(${f(C.x0)},${f(C.x0 + 0.004)},ax+${f(OL.crowX ?? 0)}*kO)*(1.-${SMS}(${f(C.x1 - 0.008)},${f(C.x1)},ax))*(1.-${SMS}(0.,${f(C.halfH)}+${f(OL.crowH ?? 0)}*kO,abs(h.y-${f(WRINKLE_EYE[1])}+${f(OL.crowDown ?? 0)}*kO)))*pow(.5+.5*cos(((h.y-${f(WRINKLE_EYE[1])})*260.+ax*90.)*6.2832),6.)*aF(300.)*wc;
 float wNa=exp(-sq((ax-.018-(-.012-h.y)*.35)/.0035))*${SMS}(-.05,-.042,h.y)*${SMS}(-.012,-.02,h.y)*${SMS}(.07,.08,h.z)*.45*wc;
 float wFr=(exp(-sq((ax-.006)/.0012))+${f(COR.second)}*exp(-sq((ax-${f(COR.x2)}-${f(COR.tilt)}*(h.y-${f(R.y0)}))/.0012)))*${SMS}(${f(R.y0)},${f(R.y0 + 0.006)},h.y)*(1.-${SMS}(${f(R.y1 - 0.006)},${f(R.y1)},h.y))*${SMS}(.08,.09,h.z)*(1.-${SMS}(${f(R.halfX + COR.x2 - 0.006)},${f(R.halfX + COR.x2 - 0.002)},ax))*wc;
 float wPr=exp(-sq((h.y-${f(PRO.y)})/${f(PRO.h)}))*(1.-${SMS}(${f(PRO.halfX * 0.6)},${f(PRO.halfX)},ax))*${SMS}(.08,.09,h.z)*wc;
 float wMid=1.-${SMS}(${f(FRO.mid)},${f(FRO.mid + FRO.midFade)},ax);
 float bUp=max(max(uFB.x,uFB.y),0.),bSm=max(uFB.z,0.),bLu=max(uFB.w,0.),bDn=max(-uFB.x,0.);
 // (the ICT head's own shapes' raise past the pose's (uWrk.x, skinA6.js: bUp) on the whole forehead)
 float bX=bUp>max(bIn,bOu)+.001?bUp:0.,fIn=max(max(bIn,${f(FRO.spread)}*bOu),bX),fOu=max(max(bOu,${f(FRO.spread)}*bIn),bX);
 float lines=wFo*(${f(F.rest)}*(.4+.6*ag)+${f(OL.fore ?? 0)}*kO+${f(F.brows)}*mix(fOu,fIn,wMid))+.6*wCr*(${f(C.rest)}*ag+${f(OL.crow ?? 0)}*kO+${f(C.smile)}*bSm+${f(C.squint)}*max(uFG.z,0.))
  +.8*wNa*(${f(N.rest)}*(.3+.7*ag)+${f(OL.naso ?? 0)}*kO+${f(N.smile)}*bSm+${f(N.lipUp)}*bLu)+wFr*(${R.rest ? f(R.rest) + '*ag+' : ''}${f(R.down)}*bDn)+wPr*${f(PRO.down)}*bDn;
 sc*=1.-${f(W.dark)}*lines;sh-=${f(W.depth)}*(1.+${f(W.age.deeper)}*ag+${f(OL.deeper ?? 0)}*kO)*lines;}`;

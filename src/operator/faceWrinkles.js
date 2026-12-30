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
 * FEAT-455 stage 3 (WP-AGESKIN3; the lead's shot at 75, 0.5 m: the forehead's lines and the crow's feet even, parallel stripes,
 * red and bluish-white). The cause: their relief was in the bump (sh) but not in the red's normal (shM: operator/shader.js
 * sN0, the light under the skin), so each line's side away from the light kept its red and lost its green and blue (a red
 * stripe), the side towards it the reverse (bluish-white); and the lines were one cosine, evenly spaced copies. Now: the relief
 * in the red's normal too (face.json wrinkles.crease.redFollow), each line a fold with a low ridge each side (crease), the
 * fold's colour a little darker and its specular less (dark, crease.spec: the occlusion), and at the close and near rungs
 * (uSkM.z not 1) the lines bent by a warp of sines and each broken and deepened by its own (wrinkles.vary); the crow's feet rays
 * fanning out from the eye's outer corner, shallower where they reach in under the eye (wrinkles.fan).
 *
 * WP-HAIRSOFT (the lead's shot after stage 3, 75 at 0.5 m: the crow's feet still a comb, a row of short, parallel, evenly long
 * dark strokes): by the old ramp kO (none at 45 and under: 20 and 45 as before; face.json wrinkles.fan.old) the rays are fewer
 * (rays × 1 − fewer), finer (sharp + old.sharp), curve apart as they go out (the angle's scale less by curve × the distance from
 * the corner: the upper ones bending up, the lower down onto the cheek) and each its own length (its noise along it slower,
 * lenF to old.lenF: one ray ending near the corner, the next reaching far, another starting out from it: a break). The
 * program's room for it (the figure's fragment at its size budget) from the eye's clearing (wc) taken once over the sum, the
 * distance from the corner (wr) and the frown's and procerus's depth fade (zF) each once.
 *
 * FEAT-463 stage 2 with FEAT-287 (WP-FACEFOLDS; the reference bust drives its skin's folds each frame by FACS-like weights per
 * side): the expression's share of every line from the face's action units, each side its own, worked out on the CPU
 * (foldAUs from his own ICT head's shapes at the close rung, poseAUs from the pose at the near rung's still copy, none past
 * face.json wrinkles.folds.rung: rig.js updateFace) into three vec4s (uWrk[0] his left, head-local x > 0; uWrk[1] his right;
 * uWrk[2] the middle): the forehead's lines by the brow raisers (the outer on each side, the inner in the middle and its arch),
 * the frown's "11" and the procerus by the brow lowerer, the crow's feet by the cheek raiser, the squint and the smile, the
 * nasolabial fold by the smile, the upper lip raised and the nose wrinkler, and the nose wrinkler's own lines across the nose's
 * bridge (face.json wrinkles.nose); at rest only the age's own lines. The shader reads no pose of its own for them (uFB, uFG):
 * its program smaller for it (the figure's fragment at its size budget), the lines' masks and the age's weights as before.
 *
 * WP-FACEFOLDS2 (the lead's shots at 70, 0.5 m): the nose's lines a few creases (wkC's, every ~3.7 mm, curving down outwards,
 * each its own breaks), the procerus a band of the same; the frown's "11" deepest in the middle, fading to both ends, bowed;
 * every crease faded by its own pixel (wkC's g: no crease thinner than its pixel; the crow's feet's blocky steps), the warp by
 * |x| off the forehead (both sides alike). face.json wrinkles.nose, frown, brows.procerus, crease.aa.
 *
 *   WRINKLES                     the numbers
 *   wrinkleAge(age, sculpt, aw)  the age the wrinkles read: his looks' age (0..1) past 0.35, the sculpt's own, the static amount
 *   wrinkleMasks(h, o, W, upIn, kO, vary)  each mask at a head-local point at rest (≤ 1, a little below 0 on a fold's ridges; the
 *                                lines' pattern in it; upIn: the arch's raise; kO the old ramp; vary 1 the close and near rungs')
 *   wrinkleWeights(B, G, ag, o, W, kO) each weight for a face pose's B (brows in, out, corners, upper lip) and G (squint: G[2]),
 *                                age 0..1, the old ramp kO 0..1
 *   FOLD_AUS                     the action units' names, foldAUs's order (each a pair: his left, his right)
 *   foldAUs(w, names, out)       → Float32Array(14): the action units per side from the ICT head's shapes' weights (folds.shapes)
 *   poseAUs(B, G, out)           → the same from a pose (both sides alike; no nose wrinkler)
 *   foldWeights(au, out)         → Float32Array(12): uWrk's three vec4s (each side: forehead, crow's feet, fold, nose's lines;
 *                                the middle: the forehead's middle, the frown, the procerus, the arch's raise)
 *   foldsOf(au, on, out)         foldWeights, or zeros when off (past the rung)
 *   foldLines(h, S, ag, kO, vary) the lines' sum at a point for uWrk's values S (the fragment's `lines`)
 *   wrinkleLines(h, B, G, ag, kO, vary)  the same for a pose (foldLines of foldWeights(poseAUs(B, G)))
 *   wrinkleShade(lines, ag, kO)  → { col, oil, h, hRed }: the colour's and specular's factors, the relief and the red's share of it
 *   crease(q, s, x, vary)        a line's cross-section at phase q (the shader's wkC); h31, vn the operator's noise in JS
 *   WRINKLE_FN, WRINKLE_GLSL     the same in the fragment (WRINKLE_FN before skinSurf; WRINKLE_GLSL in it: h, ax, E, de, ag, kO,
 *                                sc, sh, shM, sOil in scope)
 */
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import { SMS } from '../render/skinLook.js';
import { RELIEF_RED } from '../render/skinRelief.js';

export const WRINKLES = FACE_RULES.wrinkles;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sq = (x) => x * x;
const fract = (x) => x - Math.floor(x);
/** The eyes' middles as the skin's painting has them (garment.js skinSurf E). */
export const WRINKLE_EYE = [0.031, 0.017, 0.071];
const BR = WRINKLES.brows, FRO = BR.frontalis, COR = BR.corrugator, PRO = BR.procerus;
/** The age the wrinkles read (0..1): his looks' age past 0.35 (uBuild.z), the sculpt's own (uFX[8].w), the static amount (uFE.y). */
export function wrinkleAge(age = 0, sculpt = 0, ageWrinkles = 0) {
  // (FEAT-360: past 85 years, his age over 1, the lines go on deepening: wrinkles.age over, to max)
  const adult = Math.min(1, Math.max(0, ss(0.35, 1, age) + sculpt + ageWrinkles));
  return Math.min(Math.max(1, WRINKLES.age.max ?? 1), adult + (WRINKLES.age.over ?? 0) * Math.max(0, age - 1));
}

/** shader.js h31 and vn (the operator's hash and value noise) in JS: the lines' variation as the fragment has it. */
export function h31(p) {
  const q = p.map((v) => fract(v * 0.3183099 + 0.1) * 17);
  return fract(q[0] * q[1] * q[2] * (q[0] + q[1] + q[2]));
}
export function vn(x) {
  const i = x.map(Math.floor), f = x.map((v, k) => {
    const t = v - i[k];
    return t * t * (3 - 2 * t);
  });
  let s = 0;
  for (let k = 0; k < 8; k++) {
    const o = [k & 1, (k >> 1) & 1, k >> 2];
    s += o.reduce((w, b, j) => w * (b ? f[j] : 1 - f[j]), 1) * h31([i[0] + o[0], i[1] + o[1], i[2] + o[2]]);
  }
  return s;
}
/**
 * (WP-AGESKIN3) A line's cross-section at phase q (an integer on the line): the fold, (1 + ridge) c^s, less ridge c^(wide s), a
 * low lit ridge each side (face.json wrinkles.crease); with vary (the close and near rungs) × its own length's noise along it
 * at x (vary.len): the line broken, its depth its own. The shader's wkC.
 */
export function crease(q, s, x, vary = 0, W = WRINKLES) {
  const C = W.crease, c = 0.5 + 0.5 * Math.cos(q * 2 * Math.PI);
  const p = (1 + C.ridge) * Math.pow(c, s) - C.ridge * Math.pow(c, C.wide * s);
  if (!vary) return p;
  const n = h31(new Array(3).fill(Math.floor(q + 0.5)));
  return p * ss(W.vary.len[0], W.vary.len[1], 0.5 + 0.5 * Math.sin(x * (1 + n) + 2 * Math.PI * n));
}

/**
 * Each mask at a head-local point at rest (the fine line pattern's anti-alias fade left out: the shader's aF). vary 1: the
 * close and near rungs' lines (bent, broken, each its own; face.json wrinkles.vary), 0 the far rung's regular ones.
 */
export function wrinkleMasks(h, o = {}, W = WRINKLES, upIn = 0, kO = 0, vary = 0) {
  const [x, y, z] = h, ax = Math.abs(x), E = WRINKLE_EYE;
  const de = Math.hypot(ax - E[0], y - E[1], z - E[2]);
  const clear = ss(W.eyeClear * 0.8, W.eyeClear, de);
  const F = W.fore, C = W.crow, R = W.frown, B = W.brows, FR = B.frontalis, CO = B.corrugator, PR = B.procerus, OL = W.old ?? {}, V = W.vary, FA = W.fan, FO = FA.old;
  // (WP-AGESKIN3: a warp of sines bends the lines, the spacing and the curve each place's own; WP-FACEFOLDS2: by |x| off the
  // forehead, the crow's feet and the nose's lines each side alike, the forehead's by x as before: no kink in its middle)
  const warp = (u) => (vary ? (V.bend / 2) * Math.sin(u * V.warp[0] + V.warp[1] * Math.sin(y * V.warp[2] + u * V.warp[3])) : 0);
  const wv = warp(x), wa = warp(ax);
  // (the lines bowed up in the middle by the inner brows raised)
  const q = (y - FR.arch * Math.max(0, upIn) * (1 - ss(0, F.halfW, ax))) * F.freq + 0.3 * Math.sin(x * 60) + wv;
  o.fore = ss(F.y0, F.y0 + 0.008, y) * (1 - ss(F.y1 - 0.008, F.y1, y)) * (1 - ss(F.halfW * 0.7, F.halfW, ax)) * (z > 0.06 ? 1 : 0) * crease(q, F.sharp - (OL.sharp ?? 0) * kO, x * V.lenF, vary, W) * clear;
  o.mid = 1 - ss(FR.mid, FR.mid + FR.midFade, ax);
  // (FEAT-455 stage 2: old, reaching in under the eyes: crowX, crowDown, crowH by kO)
  // (WP-AGESKIN3: rays fanning out from the eye's outer corner, fan.c; shallower where they reach in under the eye)
  // (WP-HAIRSOFT, fan.old by kO: fewer, finer, curving apart as they go out, each ray's length its own)
  const axo = ax + (OL.crowX ?? 0) * kO, cx = ax - FA.c[0], cy = y - FA.c[1], r = Math.hypot(cx, cy);
  o.crow = ss(C.x0, C.x0 + 0.004, axo) * (1 - ss(C.x1 - 0.008, C.x1, ax)) * (1 - ss(0, C.halfH + (OL.crowH ?? 0) * kO, Math.abs(y - E[1] + (OL.crowDown ?? 0) * kO)))
    * crease(Math.atan2(cy, cx) * FA.rays * (1 - kO * (FO.fewer + FO.curve * r)) + FA.phase + wa, FA.sharp + FO.sharp * kO, r * (FA.lenF - (FA.lenF - FO.lenF) * kO), vary, W) * ss(FA.r0[0], FA.r0[1], r) * (FA.under + (1 - FA.under) * ss(FA.c[0] + FA.underX[0], FA.c[0] + FA.underX[1], ax)) * clear;
  o.naso = Math.exp(-sq((ax - 0.0138 + 0.35 * y) / 0.0035)) * ss(-0.05, -0.042, y) * ss(-0.012, -0.02, y) * ss(0.07, 0.08, z) * 0.45 * clear;
  // (WP-FACEFOLDS2: the frown's "11" each deepest in its middle, fading to both ends, bowed out at them; frown.len, bow, w)
  const ym = (R.y0 + R.y1) / 2, zF = ss(0.08, 0.09, z);
  o.frown = (Math.exp(-sq((ax - 0.006 - R.bow * sq(y - ym)) / R.w)) + CO.second * Math.exp(-sq((ax - CO.x2 - CO.tilt * (y - R.y0)) / R.w))) * Math.exp(-sq((y - ym) / R.len)) * zF * (1 - ss(R.halfX + CO.x2 - 0.006, R.halfX + CO.x2 - 0.002, ax)) * clear;
  // (WP-FACEFOLDS: the nose wrinkler's lines across the bridge's sides, face.json wrinkles.nose; WP-FACEFOLDS2: a few creases,
  // level over the bridge and curving down outwards, each its own breaks and depth; the procerus a band of the same creases)
  const NO = W.nose, kN = crease((y - PR.y + NO.bow * ax * ax) * NO.freq + wa, NO.sharp, ax * NO.lenF, vary, W);
  o.proc = ss(PR.h, PR.h / 2, Math.abs(y - PR.y)) * (1 - ss(PR.halfX * 0.6, PR.halfX, ax)) * zF * kN * clear;
  o.nose = kN * Math.exp(-(sq((ax - NO.c[0]) / NO.r[0]) + sq((y - NO.c[1]) / NO.r[1]))) * (z >= NO.z ? 1 : 0) * clear;
  return o;
}

/* ---------- WP-FACEFOLDS: the action units per side → uWrk ---------- */

const FO_ = WRINKLES.folds;
/** The action units, foldAUs's order: each a pair (his left, his right). */
export const FOLD_AUS = ['inner', 'outer', 'down', 'cheek', 'smile', 'lipUp', 'nose'];
/**
 * The action units per side (0..1) from the ICT head's expression shapes' weights w (names: their names): each the largest of
 * its shapes (face.json wrinkles.folds.shapes) × its factor, a name's _L on his left (head-local x > 0), _R his right, a name
 * without either both. → out [innerL, innerR, outerL, outerR, … noseL, noseR].
 */
export function foldAUs(w, names, out = new Float32Array(14), S = FO_.shapes) {
  const I = (foldAUs.memo?.names === names ? foldAUs.memo : (foldAUs.memo = { names, I: Object.fromEntries(names.map((n, i) => [n, i])) })).I;
  const at = (n) => (I[n] !== undefined ? w[I[n]] : 0);
  FOLD_AUS.forEach((k, a) => {
    let l = 0, r = 0;
    for (const [n, f] of Object.entries(S[k] ?? {})) {
      if (n === '_') continue;
      const both = at(n);
      l = Math.max(l, (I[n + '_L'] !== undefined ? at(n + '_L') : both) * f);
      r = Math.max(r, (I[n + '_R'] !== undefined ? at(n + '_R') : both) * f);
    }
    out[a * 2] = Math.min(1, Math.max(0, l));
    out[a * 2 + 1] = Math.min(1, Math.max(0, r));
  });
  return out;
}
/** The action units from a pose (faceAnim.js FaceAnim B, G: both sides alike; the pose has no nose wrinkler): foldAUs's order. */
export function poseAUs(B, G, out = new Float32Array(14)) {
  const v = [Math.max(B?.[0] ?? 0, 0), Math.max(B?.[1] ?? 0, 0), Math.max(-(B?.[0] ?? 0), 0), Math.max(G?.[2] ?? 0, 0), Math.max(B?.[2] ?? 0, 0), Math.max(B?.[3] ?? 0, 0), 0];
  for (let a = 0; a < 7; a++) out[a * 2] = out[a * 2 + 1] = v[a];
  return out;
}
/**
 * uWrk's three vec4s from the action units au (foldAUs's order): [0..3] his left, [4..7] his right: the forehead's lines (the
 * outer brow raiser, a share of the inner: frontalis.spread), the crow's feet (cheek raiser and smile), the nasolabial fold (smile,
 * upper lip, nose wrinkler), the nose's lines (nose wrinkler); [8..11] the middle: the forehead's middle (the inner, a share of
 * the outer), the frown's lines (the brow lowerer, the larger side), the procerus (the brow lowerer and the nose wrinkler), the
 * arch's raise (the inner brow raiser). The factors the shader had (0.6 the crow's feet's, 0.8 the fold's) in them.
 */
export function foldWeights(au, out = new Float32Array(12), W = WRINKLES) {
  const F = W.fore, C = W.crow, N = W.naso, R = W.frown, FR = W.brows.frontalis, PR = W.brows.procerus, NO = W.nose, mx = (a) => Math.max(au[a * 2], au[a * 2 + 1]);
  for (let s = 0; s < 2; s++) {
    const u = (a) => au[a * 2 + s];
    out[s * 4] = F.brows * Math.max(u(1), FR.spread * u(0));
    out[s * 4 + 1] = 0.6 * (C.smile * u(4) + C.squint * u(3));
    out[s * 4 + 2] = 0.8 * (N.smile * u(4) + N.lipUp * u(5) + NO.naso * u(6));
    out[s * 4 + 3] = NO.weight * u(6);
  }
  out[8] = F.brows * Math.max(mx(0), FR.spread * mx(1));
  out[9] = R.down * mx(2);
  out[10] = PR.down * mx(2) + NO.procerus * mx(6);
  out[11] = mx(0);
  return out;
}
/** foldWeights, or none (the folds past their rung: face.json wrinkles.folds.rung) into out. */
export function foldsOf(au, on, out = new Float32Array(12)) {
  return on && au ? foldWeights(au, out) : out.fill(0);
}
/** The rung the folds show at and closer (render/people.js RUNG). */
export const FOLD_RUNG = FO_.rung;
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
/**
 * (WP-FACEFOLDS) The lines' sum at a point (the fragment's `lines`: its darkness × dark, its relief × depth) for uWrk's values S
 * (foldWeights': his left's vec4 where x > 0, his right's else, the middle's): the age's own rest weights plus the expression's.
 */
export function foldLines(h, S, ag, kO = 0, vary = 0) {
  const m = wrinkleMasks(h, {}, WRINKLES, S[11], kO, vary), r = wrinkleWeights(null, null, ag, {}, WRINKLES, kO), o = h[0] > 0 ? 0 : 4;
  return m.fore * (r.fore + S[o] + (S[8] - S[o]) * m.mid) + 0.6 * m.crow * r.crow + m.crow * S[o + 1] + 0.8 * m.naso * r.naso + m.naso * S[o + 2] + m.frown * (r.frown + S[9]) + m.proc * S[10] + m.nose * S[o + 3];
}
/** The lines' sum at a point for a pose (both sides alike: foldLines of foldWeights(poseAUs(B, G))); kO the old ramp; vary as wrinkleMasks'. */
export function wrinkleLines(h, B, G, ag, kO = 0, vary = 0) {
  return foldLines(h, foldWeights(poseAUs(B, G)), ag, kO, vary);
}
/** The red's share of the lines' relief in shM (the shader's: shM × skinRelief.json redFollow is what the red sees). */
export const WRINKLE_RED = (WRINKLES.crease?.redFollow ?? 0) / RELIEF_RED;
/**
 * (WP-AGESKIN3) What the lines do to the skin at a point (lines: wrinkleLines'): its colour × col and its specular (sOil) × oil, in
 * the fold only; h the relief's height (m, < 0 in the fold, > 0 on its ridges), hRed the red's (the shader's shM).
 */
export function wrinkleShade(lines, ag, kO = 0, W = WRINKLES) {
  const lp = Math.max(lines, 0), h = -W.depth * (1 + W.age.deeper * ag + (W.old?.deeper ?? 0) * kO) * lines;
  return { col: 1 - W.dark * lp, oil: 1 - W.crease.spec * lp, h, hRed: WRINKLE_RED * h };
}

// (short literals, WP-AGESKIN2: no leading 0, no trailing zeros, '1.' not '1.0': the figure's program at its size budget)
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return s === '.' || s === '-.' ? '0.' : s;
};
const W = WRINKLES, F = W.fore, C = W.crow, N = W.naso, R = W.frown, OL = W.old ?? {}, CR = W.crease, V = W.vary, FA = W.fan, FO = FA.old, NO = W.nose;
/**
 * (WP-AGESKIN3) A line's cross-section, crease(): its phase q, its power s, x its length's noise's place along it (uSkM.z not 1,
 * the close and near rungs; the far rung's whole). Before skinSurf (garment.js: smS defined, vn, uSkM, gFw in scope).
 * (WP-FACEFOLDS2) g its phase's rate (cycles a metre): by the pixel's size (gFw) its power at most crease.aa[0] / d² and its depth
 * faded out as the lines come closer than a couple of pixels (crease.aa): no crease thinner than its pixel.
 */
export const WRINKLE_FN = `float wkC(float q,float s,float x,float g){float c=.5+.5*cos(q*6.2832),n=h31(vec3(floor(q+.5)));g*=gFw;s=min(s,${f(CR.aa[0])}/(g*g+1e-9));return(${f(1 + CR.ridge)}*pow(c,s)-${f(CR.ridge)}*pow(c,${f(CR.wide)}*s))*${SMS}(${f(CR.aa[2])},${f(CR.aa[1])},g)*(uSkM.z!=1.?${SMS}(${f(V.len[0])},${f(V.len[1])},.5+.5*sin(x*(1.+n)+6.2832*n)):1.);}`;
/** (WP-FACEFOLDS2) The warp's share of a line's rate (crease.warpRate), and where the regions of one crease a pixel part (between their masks). */
const WG = CR.warpRate, WU = F.y0 - 0.0015, WO_ = (C.x0 - (OL.crowX ?? 0) + NO.c[0] + 2 * NO.r[0]) / 2;
/**
 * In skinSurf after the brows and lips (h, ax, E, de (the eye's middle's distance: WRINKLE_EYE's), ag, kO (render/skinLook.js: the
 * old ramp), sc, sh, shM, sOil in scope; uWrk the expression's folds: WP-FACEFOLDS foldWeights). WP-AGESKIN3: the lines bent by a warp of sines (wv) and each its own
 * (wkC, one call), the crow's feet rays from the eye's corner; their relief in the red's normal too (shM × WRINKLE_RED), the fold's colour
 * and specular a little less. WP-FACEFOLDS2: one crease a pixel in three parts (the forehead's above WU; the crow's feet's out past
 * WO_; the nose's lines and the procerus's in the middle below), each with its phase's rate for wkC's fade; the warp by |x| off the
 * forehead (each side alike); the frown's "11" deepest in the middle, fading to both ends, bowed.
 */
export const WRINKLE_GLSL = `{vec4 wS=h.x>0.?uWrk[0]:uWrk[1],wC=uWrk[2];bool wU=h.y>${f(WU)},wO=ax>${f(WO_)};float wX=wU?h.x:ax,wc=${SMS}(${f(W.eyeClear * 0.8)},${f(W.eyeClear)},de),wv=uSkM.z!=1.?${f(V.bend / 2)}*sin(wX*${f(V.warp[0])}+${f(V.warp[1])}*sin(h.y*${f(V.warp[2])}+wX*${f(V.warp[3])})):0.;
 vec2 wq=vec2(ax-${f(FA.c[0])},h.y-${f(FA.c[1])});float wr=length(wq),zF=${SMS}(.08,.09,h.z);
 // (one crease a pixel: the forehead's above, the crow's feet's out at the side, the nose's and the procerus's in the middle (their masks apart): wkC and its noise inlined once)
 float wk=wkC((wU?(h.y-${f(FRO.arch)}*wC.w*${SMS}(${f(F.halfW)},0.,ax))*${f(F.freq)}+.3*sin(h.x*60.):wO?atan(wq.y,wq.x)*${f(FA.rays)}*(1.-kO*(${f(FO.fewer)}+${f(FO.curve)}*wr))+${f(FA.phase)}:(h.y-${f(PRO.y)}+${f(NO.bow)}*ax*ax)*${f(NO.freq)})+wv,wU?${f(F.sharp)}-${f(OL.sharp ?? 0)}*kO:wO?${f(FA.sharp)}+${f(FO.sharp)}*kO:${f(NO.sharp)},wU?h.x*${f(V.lenF)}:wO?wr*(${f(FA.lenF)}-${f(FA.lenF - FO.lenF)}*kO):ax*${f(NO.lenF)},wU?${f(F.freq + WG)}:wO?${f(FA.rays)}/max(wr,.005)+${f(Math.round((FA.rays * FO.curve * Math.PI) / 2))}*kO+${f(WG)}:${f(NO.freq + WG)}+${f(NO.freq * NO.bow)}*ax);
 float wFo=${SMS}(${f(F.y0)},${f(F.y0 + 0.008)},h.y)*${SMS}(${f(F.y1)},${f(F.y1 - 0.008)},h.y)*${SMS}(${f(F.halfW)},${f(F.halfW * 0.7)},ax)*step(.06,h.z)*wk;
 float wCr=${SMS}(${f(C.x0)},${f(C.x0 + 0.004)},ax+${f(OL.crowX ?? 0)}*kO)*${SMS}(${f(C.x1)},${f(C.x1 - 0.008)},ax)*${SMS}(${f(C.halfH)}+${f(OL.crowH ?? 0)}*kO,0.,abs(h.y-${f(WRINKLE_EYE[1])}+${f(OL.crowDown ?? 0)}*kO))*wk*${SMS}(${f(FA.r0[0])},${f(FA.r0[1])},wr)*mix(${f(FA.under)},1.,${SMS}(${f(FA.c[0] + FA.underX[0])},${f(FA.c[0] + FA.underX[1])},ax));
 float wNa=exp(-sq((ax-.0138+.35*h.y)/.0035))*${SMS}(-.05,-.042,h.y)*${SMS}(-.012,-.02,h.y)*${SMS}(.07,.08,h.z)*.45;
 float wFr=(exp(-sq((ax-.006-${f(R.bow)}*sq(h.y-${f((R.y0 + R.y1) / 2)}))/${f(R.w)}))+${f(COR.second)}*exp(-sq((ax-${f(COR.x2)}-${f(COR.tilt)}*(h.y-${f(R.y0)}))/${f(R.w)})))*exp(-sq((h.y-${f((R.y0 + R.y1) / 2)})/${f(R.len)}))*zF*${SMS}(${f(R.halfX + COR.x2 - 0.002)},${f(R.halfX + COR.x2 - 0.006)},ax);
 float wPr=${SMS}(${f(PRO.h)},${f(PRO.h / 2)},abs(h.y-${f(PRO.y)}))*${SMS}(${f(PRO.halfX)},${f(PRO.halfX * 0.6)},ax)*zF*wk;
 float wMid=${SMS}(${f(FRO.mid + FRO.midFade)},${f(FRO.mid)},ax);
 // (WP-FACEFOLDS: the expression's share per side, uWrk: foldWeights; the nose wrinkler's lines across the bridge, face.json wrinkles.nose)
 float lines=(wFo*(${f(F.rest * 0.4)}+${f(F.rest * 0.6)}*ag+${f(OL.fore ?? 0)}*kO+mix(wS.x,wC.x,wMid))+wCr*(${f(0.6 * C.rest)}*ag+${f(0.6 * (OL.crow ?? 0))}*kO+wS.y)
  +wNa*(${f(0.8 * N.rest * 0.3)}+${f(0.8 * N.rest * 0.7)}*ag+${f(0.8 * (OL.naso ?? 0))}*kO+wS.z)+wFr*${R.rest ? '(' + f(R.rest) + '*ag+wC.y)' : 'wC.y'}+wPr*wC.z+wS.w*wk*e2(vec2(ax-${f(NO.c[0])},h.y-${f(NO.c[1])})/vec2(${f(NO.r[0])},${f(NO.r[1])}))*step(${f(NO.z)},h.z))*wc;
 float wl=max(lines,0.),wd=${f(W.depth)}*(1.+${f(W.age.deeper)}*ag+${f(OL.deeper ?? 0)}*kO)*lines;sc*=1.-${f(W.dark)}*wl;sOil*=1.-${f(CR.spec)}*wl;sh-=wd;shM-=${f(WRINKLE_RED.toFixed(3))}*wd;}`;

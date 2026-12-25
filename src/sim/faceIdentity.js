/**
 * The face sliders behind the ICT head's identity (FEAT-337, AAA A5): one mapping, src/files/rules/faceIdentity.json
 * (written by tools/authoring/faceIdentity.mjs from the head's fit, tunable by hand), read by the figure
 * (operator/ictHead.js ictCoeffs) and by the assistant (editor/assistantStudio.js listLooks, setAgentLooks), so what the
 * assistant says a slider does is what the head does. Pure data (no three.js).
 *
 *   FACE_IDENTITY                    the rules (modes, limit, sliders: { fit, gain, modes: { "<mode>": weight } | null })
 *   identityCarries(k, R)            does slider k move the identity (else the shader's field)?
 *   sliderModes(k, R)                → [[mode, weight × gain]] (its +1)
 *   addSliders(out, face, ctx, R)    each carried slider's modes by its value (faceValue: a woman's deltas in) into out
 *   clampIdentity(c, R)              each coefficient within ±limit (no caricature) → c
 *   slidersFromIdentity(d, keys, R)  the slider values whose modes best give the move d (least squares) → { k: v }
 *   identitySummary(face, ctx, R)    what his face's sliders do to the head, for the assistant → { k: { value, modes, top } }
 */
import { faceValue, FACE_FIELDS } from './faceSculpt.js';
import FACE_IDENTITY from '../files/rules/faceIdentity.json' with { type: 'json' };

export { FACE_IDENTITY };

export const identityCarries = (k, R = FACE_IDENTITY) => !!R.sliders[k]?.modes;
/** The sliders the identity carries (their keys). */
export const identitySliders = (R = FACE_IDENTITY) => Object.keys(R.sliders).filter((k) => identityCarries(k, R));

/** Slider k's modes at its +1: [[mode, weight × gain]] (none: []). */
export function sliderModes(k, R = FACE_IDENTITY) {
  const S = R.sliders[k];
  if (!S?.modes) return [];
  const g = Number.isFinite(S.gain) ? S.gain : 1;
  return Object.entries(S.modes).map(([m, w]) => [+m, w * g]).filter(([m]) => m >= 0 && m < R.modes);
}

/** Each carried slider's modes by its value (faceValue: within its range, a woman's deltas in) added into out. → out. */
export function addSliders(out, face, ctx = {}, R = FACE_IDENTITY) {
  for (const k of identitySliders(R)) {
    if (!FACE_FIELDS[k]) continue;
    const v = faceValue(face, k, ctx);
    if (v) for (const [m, w] of sliderModes(k, R)) if (m < out.length) out[m] += v * w;
  }
  return out;
}

/** Each coefficient within ±R.limit standard deviations. → c. */
export function clampIdentity(c, R = FACE_IDENTITY) {
  const L = R.limit;
  if (Number.isFinite(L)) for (let i = 0; i < c.length; i++) c[i] = c[i] > L ? L : c[i] < -L ? -L : c[i];
  return c;
}

/** Solves the small symmetric system A x = b (Gaussian elimination, partial pivoting; a vanishing pivot's unknown 0). */
export function solveSym(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) continue;
    for (let r = i + 1; r < n; r++) {
      const f = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    if (Math.abs(M[i][i]) < 1e-12) continue;
    let s = M[i][n];
    for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c];
    x[i] = s / M[i][i];
  }
  return x;
}

/**
 * The slider values whose modes best give the identity move d (an array by mode: a face's coefficients less its base's),
 * least squares over the carried sliders (keys: which; default all), each rounded as a face keeps it and within its range.
 */
export function slidersFromIdentity(d, keys = identitySliders(), R = FACE_IDENTITY) {
  const V = keys.map((k) => {
    const v = new Array(R.modes).fill(0);
    for (const [m, w] of sliderModes(k, R)) v[m] = w;
    return v;
  });
  const dot = (a, b) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
  const x = solveSym(V.map((a) => V.map((b) => dot(a, b))), V.map((a) => dot(a, d)));
  return Object.fromEntries(keys.map((k, i) => [k, +Math.max(FACE_FIELDS[k].min, Math.min(FACE_FIELDS[k].max, x[i])).toFixed(2)]));
}

/** What his face's sliders do to the head (the assistant's summary): per carried slider set, its value, how many modes it moves, its strongest three. */
export function identitySummary(face, ctx = {}, R = FACE_IDENTITY) {
  const o = {};
  for (const k of identitySliders(R)) {
    const v = faceValue(face, k, ctx);
    if (!v) continue;
    const M = sliderModes(k, R).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    o[k] = { value: v, modes: M.length, top: M.slice(0, 3).map(([m, w]) => [m, +(v * w).toFixed(3)]) };
  }
  return o;
}

/**
 * The ICT head's 53 expression shapes driven by the face's life (FEAT-337, AAA A5), from one table:
 * src/files/rules/faceLife.json (faceAnim.js LIFE). Pure logic (no three.js).
 *
 *  - pose: each shape's weight from the face's pose channels (faceAnim.js FaceAnim A, B, G, T, R: the jaw, the lids, the
 *    brows, the corners, the lips, the squint, the gaze), the rows of the table's `pose`;
 *  - speech: the shapes the channels do not reach (the lower lip down, the lips' shrug, the dimples, the jaw forward),
 *    the two visemes the mouth is between (mouthAt's va, vb, u) crossfaded;
 *  - emotions: the same for each expression by its share of the face now (FaceAnim.ew, eased as the expression is);
 *  - the blink: its own shapes at its height (FaceAnim.blinkV) besides the lids';
 *  - the puff (FEAT-240: a blowpipe's): the table's puff.shapes (cheekPuff) by FaceAnim.puff.
 *
 *   poseChannels(F, L)              → { jaw, lidL, lidR, wide, browIn, … } of a face pose
 *   faceShapeWeights(F, names, L, out) → each named shape's weight (Float32Array by names: an ICT head's D.exprs' names)
 *   shapeIndex(names)               → { name: index } (cached per names array)
 */
import { LIFE } from './faceAnim.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

/** The pose's channels (faceAnim.js's arrays: A jaw, lidL, lidR, wide; B browIn, browOut, corner, lipUp; G gazeX, gazeY, squint; T tUp, tOut, funnel, press; R rollU, rollL). */
export function poseChannels(F, L = LIFE, o = {}) {
  const A = F.A ?? [0, 0, 0, 0], B = F.B ?? [0, 0, 0, 0], G = F.G ?? [0, 0, 0, 0], T = F.T ?? [0, 0, 0, 0], R = F.R ?? [0, 0, 0, 0];
  o.jaw = clamp(A[0]) * L.jawK;
  o.lidL = A[1];
  o.lidR = A[2];
  o.wide = A[3];
  o.browIn = B[0];
  o.browOut = B[1];
  o.corner = B[2];
  o.lipUp = B[3];
  o.gazeX = G[0] / L.gazeK[0];
  o.gazeY = G[1] / L.gazeK[1];
  o.squint = G[2];
  o.funnel = T[2];
  o.press = T[3];
  o.rollU = R[0];
  o.rollL = R[1];
  return o;
}

const IDX = new WeakMap();
/** { name: index } for an array of shape names (cached). */
export function shapeIndex(names) {
  let I = IDX.get(names);
  if (!I) IDX.set(names, (I = Object.fromEntries(names.map((n, i) => [n, i]))));
  return I;
}

const CH = {};
/**
 * Each shape's weight for a face (F: faceAnim.js FaceAnim, or a bare pose { A, B, G, T, R }; with FaceAnim's mouth (va, vb,
 * u, on), ew and blinkV the speech's, the emotions' and the blink's own shapes too). names: the shapes' names in order
 * (an ICT head's). → out (Float32Array by names), each 0..1.
 */
export function faceShapeWeights(F, names, L = LIFE, out = new Float32Array(names.length)) {
  out.fill(0);
  const I = shapeIndex(names);
  const add = (n, v) => {
    const i = I[n];
    if (i !== undefined) out[i] = clamp(out[i] + v);
    else if (I[n + '_L'] !== undefined) {
      out[I[n + '_L']] = clamp(out[I[n + '_L']] + v);
      out[I[n + '_R']] = clamp(out[I[n + '_R']] + v);
    }
  };
  const C = poseChannels(F, L, CH);
  for (const row of L.pose) {
    for (const side of row.sides ? ['_L', '_R'] : ['']) {
      let v;
      if (row.min) v = Math.min(...row.min.map((k) => C[k]));
      else {
        v = row.bias ?? 0;
        for (const k in row.terms) v += row.terms[k] * (k === 'lid' ? C[side === '_R' ? 'lidR' : 'lidL'] : C[k]);
      }
      add(row.shape + side, v);
    }
  }
  // speech: the two visemes' own shapes crossfaded (only while he speaks)
  const M = F.mouth;
  if (M?.on) {
    const a = L.visemes[M.va]?.shapes, b = L.visemes[M.vb]?.shapes, u = M.u ?? 0;
    for (const n in a) add(n, a[n] * (1 - u));
    for (const n in b) add(n, b[n] * u);
  }
  // the emotions by their share of the face
  for (const e in F.ew ?? {}) {
    const S = L.emotions[e]?.shapes, w = F.ew[e];
    for (const n in S) add(n, S[n] * w);
  }
  // the blink at its height
  if (F.blinkV > 0) for (const n in L.blink.shapes) add(n, L.blink.shapes[n] * F.blinkV);
  // the cheeks blown out (a blowpipe's puff)
  if (F.puff > 0 && L.puff) for (const n in L.puff.shapes) add(n, L.puff.shapes[n] * Math.min(1, F.puff));
  return out;
}

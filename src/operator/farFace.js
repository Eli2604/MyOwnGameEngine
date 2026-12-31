/**
 * The far-face bake on the figure (FEAT-337, AAA A5, WP-FARFACE): each person's own face, drawn once into a small picture
 * the far rung samples (his far meshes: operator/ictFar.js, drawn by the far head's material, shader.js
 * makeOperatorFarHeadMaterial). The picture is his ICT head as the far rung has it (his identity, sliders, region moves:
 * ictFar.js farShape), seen from the front, its eyes, lips and brows at his own landmarks; stored as a ratio over the bake's
 * neutral skin (rgb / skin / 2, linear), so the shader multiplies his own skin by it (his skin's tone, blush and weather kept;
 * the features darker or redder where the picture is). The light is not baked in at the far rung (the rules' runtime.light:
 * the far mesh is lit as it is drawn).
 *
 * One entry per face (cached by its key: the identity part of ictFarKey and the brows' colour): identical faces share one
 * picture, a different face another. Built lazily, off the frame's critical path: each entry a generator that draws `chunk`
 * triangles a step, the queue pumped once a frame for at most `msPerFrame` ms (src/files/rules/farFace.json runtime). Before
 * it is done the far head draws without it (weight 0). Freed with its last wearer.
 *
 *   faceRaster(S, R, chunk)   a generator: the bake of a source S drawn chunk triangles a step → { size, rgba, cover }
 *   faceMarks(D, H, R)        the landmarks the bake paints at, from the ICT head D at head-local positions H
 *   farFaceSource(F, D, P, M) the far rung's source: F the far rung (ictFar.js), P its head-local positions, M faceMarks's
 *   ratioPixels(rgba, R)      the picture as the shader reads it (rgb: linear colour / neutral skin / 2; a the cover)
 *   farFaceFor(key, S, opts)  the entry for a face (shared: users counted) { key, tex, ready, users }
 *   farFaceRelease(E)         let go (nobody: its texture freed)
 *   pumpFarFaces(budget, frame)  the queue's work this frame (once a frame); → the entries finished
 *   FAR_FACE_TEX              the picture of no face (ratio 1, cover 0): what the far head reads before its own is done
 */
import * as THREE from 'three';
import RULES from '../files/rules/farFace.json' with { type: 'json' };

export const FAR_FACE = RULES;
const RT = RULES.runtime;

const hex = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255);
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const lin = (c) => Math.pow(c, 2.2);

/**
 * The bake of a source drawn: S { pos (head-local, n × 3), tris (vertex indices, 3 a triangle), kind(i) (-1 skin, 0 his left
 * eye's part, 1 the right's), ao(i), mouth [x, y], lipW, eyeMid [[x, y], [x, y]], brows [[x, y], [x, y]] }; R the rules
 * (size, box, skin, lips, brows, eyes, light, ao false: none, sub: the finer drawing's factor). A generator: yields after each
 * `chunk` triangles; its return { size, rgba (Uint8Array size² × 4, rows top down, sRGB), cover }.
 */
export function* faceRaster(S, R = RULES, chunk = Infinity) {
  const Sz = R.size, K = R.sub ?? 3, W = Sz * K, [x0, x1, y0, y1] = R.box;
  const H = S.pos, tris = S.tris, nV = H.length / 3;
  // normals (area-weighted) of the triangles drawn
  const N = new Float32Array(nV * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const u = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), v = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) N[i * 3 + k] += n[k];
  }
  if (chunk < tris.length) yield 0;
  const { mouth, lipW, eyeMid, brows } = S;
  const skin = hex(R.skin), lips = hex(R.lips.colour), brow = hex(R.brows.colour), sclera = hex(R.eyes.sclera), iris = hex(R.eyes.iris), pupil = hex(R.eyes.pupil);
  const light = norm(R.light.dir ?? [0, 0, 1]), useAo = R.ao !== false;
  const Z = new Float32Array(W * W).fill(-Infinity), C = new Float32Array(W * W * 3);
  const px = (x) => ((x - x0) / (x1 - x0)) * W, py = (y) => ((y1 - y) / (y1 - y0)) * W;
  let done = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const I = [tris[t], tris[t + 1], tris[t + 2]], X = I.map((i) => px(H[i * 3])), Y = I.map((i) => py(H[i * 3 + 1]));
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(area) >= 1e-12) {
      const eye = S.kind(I[0]), ao = useAo ? S.ao(I[0]) : 1;
      const lo = [Math.max(0, Math.floor(Math.min(...X))), Math.max(0, Math.floor(Math.min(...Y)))], hi = [Math.min(W - 1, Math.ceil(Math.max(...X))), Math.min(W - 1, Math.ceil(Math.max(...Y)))];
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let i = lo[0]; i <= hi[0]; i++) {
          const sx = i + 0.5, sy = j + 0.5;
          const w0 = ((X[1] - sx) * (Y[2] - sy) - (X[2] - sx) * (Y[1] - sy)) / area, w1 = ((X[2] - sx) * (Y[0] - sy) - (X[0] - sx) * (Y[2] - sy)) / area, w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const w = [w0, w1, w2], q = [0, 1, 2].map((k) => w.reduce((s, b, m) => s + b * H[I[m] * 3 + k], 0));
          const o = j * W + i;
          if (q[2] <= Z[o]) continue;
          Z[o] = q[2];
          const n = norm([0, 1, 2].map((k) => w.reduce((s, b, m) => s + b * N[I[m] * 3 + k], 0)));
          let col = skin;
          if (eye >= 0) {
            const d = Math.hypot(q[0] - eyeMid[eye][0], q[1] - eyeMid[eye][1]);
            col = d < R.eyes.pupilR ? pupil : d < R.eyes.irisR ? iris : sclera;
          } else {
            const lx = (q[0] - mouth[0]) / lipW, ly = (q[1] - mouth[1]) / (q[1] > mouth[1] ? R.lips.up : R.lips.down);
            if (lx * lx + ly * ly < 1) col = lips;
            for (const B of brows) {
              const bx = (q[0] - B[0]) / R.brows.halfWidth, by = (q[1] - B[1] - R.brows.lift) / R.brows.halfHeight;
              if (bx * bx + by * by < 1) col = brow;
            }
          }
          const lit = (R.light.ambient + R.light.diffuse * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2])) * ao;
          for (let k = 0; k < 3; k++) C[o * 3 + k] = col[k] * lit;
        }
    }
    if (++done >= chunk && t + 3 < tris.length) (yield done), (done = 0);
  }
  const rgba = new Uint8Array(Sz * Sz * 4);
  let drawn = 0;
  for (let j = 0; j < Sz; j++)
    for (let i = 0; i < Sz; i++) {
      const s = [0, 0, 0];
      let c = 0;
      for (let b = 0; b < K; b++)
        for (let a = 0; a < K; a++) {
          const o = (j * K + b) * W + i * K + a;
          if (Z[o] === -Infinity) continue;
          c++;
          for (let k = 0; k < 3; k++) s[k] += C[o * 3 + k];
        }
      const o = (j * Sz + i) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = c ? Math.round(Math.min(1, s[k] / c) * 255) : 0;
      rgba[o + 3] = Math.round((c / (K * K)) * 255);
      if (c) drawn++;
    }
  return { size: Sz, rgba, cover: drawn / (Sz * Sz) };
}
/** faceRaster run to its end at once (the offline bake, the tests). */
export function faceRasterNow(S, R = RULES) {
  const g = faceRaster(S, R);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** The landmarks the bake paints at (the ICT head D's, at head-local positions H): { mouth, lipW, eyeMid, brows }. */
export function faceMarks(D, H, R = RULES) {
  const at = (i) => [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]], L = D.landmarks;
  const cL = at(L.cornerL), cR = at(L.cornerR);
  const eyeMid = ['eyeL', 'eyeR'].map((n) => {
    const p = D.parts.find((q) => q.name === n), m = [0, 0];
    for (let i = p.s; i < p.s + p.c; i++) (m[0] += H[i * 3] / p.c), (m[1] += H[i * 3 + 1] / p.c);
    return m;
  });
  return { mouth: [(cL[0] + cR[0]) / 2, (at(L.lipTop)[1] + at(L.lipBottom)[1]) / 2], lipW: (Math.abs(cL[0] - cR[0]) / 2) * R.lips.width, eyeMid, brows: [at(L.browL), at(L.browR)] };
}

/** (the far rung's per-vertex part: -2 not drawn, -1 skin, 0 his left eye, 1 the right; its occlusion; once per far rung and head) */
function farParts(F, D, R) {
  if (F.faceParts?.D === D) return F.faceParts;
  const kind = new Int8Array(F.n).fill(-2), ao = new Float32Array(F.n).fill(1);
  for (let k = 0; k < F.n; k++) {
    const p = D.parts.find((q) => F.src[k] >= q.s && F.src[k] < q.s + q.c);
    if (!p || !R.parts.includes(p.name)) continue;
    kind[k] = p.name === 'eyeL' ? 0 : p.name === 'eyeR' ? 1 : -1;
    ao[k] = p.ao ?? 1;
  }
  const tris = [];
  for (let t = 0; t < F.idx.length; t += 3) if (kind[F.idx[t]] > -2) tris.push(F.idx[t], F.idx[t + 1], F.idx[t + 2]);
  return (F.faceParts = { D, kind, ao, tris: Uint16Array.from(tris) });
}
/** The far rung's source for faceRaster: F the far rung (ictFar.js), D the ICT head, P its head-local positions (F.n × 3), M faceMarks's. */
export function farFaceSource(F, D, P, M) {
  const Q = farParts(F, D, RULES);
  return { pos: P, tris: Q.tris, kind: (i) => Q.kind[i], ao: (i) => Q.ao[i], ...M };
}

/** The rules the runtime bake draws with: the far mesh is lit as drawn (runtime.light), no occlusion baked, runtime.sub finer; the brows his. */
export function runtimeRules(brows = null) {
  return { ...RULES, sub: RT.sub, ao: false, light: RT.light, brows: brows ? { ...RULES.brows, colour: brows } : RULES.brows };
}

/** The picture as the shader reads it: rgb his features' linear colour over the neutral skin's, halved (2 the most), a the cover. */
export function ratioPixels(rgba, R = RULES) {
  const sk = hex(R.skin).map(lin), out = new Uint8Array(rgba.length);
  for (let o = 0; o < rgba.length; o += 4) {
    for (let k = 0; k < 3; k++) out[o + k] = rgba[o + 3] ? Math.round(Math.min(1, lin(rgba[o + k] / 255) / sk[k] / 2) * 255) : 128;
    out[o + 3] = rgba[o + 3];
  }
  return out;
}

function makeTexture(px, size) {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = size > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = size > 1;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
/** No face: ratio 1, cover 0 (the far head's own paint alone). */
export const FAR_FACE_TEX = makeTexture(new Uint8Array([128, 128, 128, 0]), 1);

const ENTRIES = new Map();
const QUEUE = [];
export const farFaces = () => ENTRIES;
/** (tests) every entry and job dropped. */
export function resetFarFaces() {
  for (const E of ENTRIES.values()) E.tex?.dispose();
  ENTRIES.clear();
  QUEUE.length = 0;
  PUMP.frame = -1;
}

/** The key a face's bake is shared by: his far head's identity (ictFar.js ictFarWho) and his brows' colour. */
export const farFaceKey = (who, brows = null) => `${who}|${brows ?? RULES.brows.colour}`;

/**
 * The entry for a face (shared by key; users counted): made now, drawn in its turn (pumpFarFaces). S: the source (farFaceSource)
 * or a function giving it; opts { brows } his brows' colour (#rrggbb). → { key, tex (FAR_FACE_TEX until done), ready, users, ms }
 */
export function farFaceFor(key, S, opts = {}) {
  let E = ENTRIES.get(key);
  if (!E) {
    const R = runtimeRules(opts.brows ?? null);
    E = { key, tex: FAR_FACE_TEX, ready: false, users: 0, ms: 0, maxStep: 0, steps: 0, job: null, R };
    E.job = faceRaster(typeof S === 'function' ? S() : S, R, RT.chunk);
    ENTRIES.set(key, E);
    QUEUE.push(E);
  }
  E.users++;
  return E;
}
/** A figure lets go of a face's bake; nobody: its texture freed, its job dropped. */
export function farFaceRelease(E) {
  if (!E || --E.users > 0) return;
  ENTRIES.delete(E.key);
  const i = QUEUE.indexOf(E);
  if (i >= 0) QUEUE.splice(i, 1);
  if (E.tex !== FAR_FACE_TEX) E.tex.dispose();
  E.job = null;
}

const now = () => globalThis.performance?.now?.() ?? Date.now();
const PUMP = { frame: -1 };
/**
 * The queue's work this frame: the waiting bakes stepped (a chunk of triangles a step) until budget ms are spent (rules
 * runtime.msPerFrame); once a frame (frame: its number, by default the clock's 16 ms bucket). → the entries finished now.
 */
export function pumpFarFaces(budget = RT.msPerFrame, frame = Math.floor(now() / 16)) {
  if (frame === PUMP.frame) return [];
  PUMP.frame = frame;
  const t0 = now(), out = [];
  while (QUEUE.length && now() - t0 < budget) {
    const E = QUEUE[0], s0 = now();
    const r = E.job.next();
    const d = now() - s0;
    E.ms += d;
    E.maxStep = Math.max(E.maxStep, d);
    E.steps++;
    if (!r.done) continue;
    QUEUE.shift();
    E.job = null;
    E.cover = r.value.cover;
    E.tex = makeTexture(ratioPixels(r.value.rgba, E.R), r.value.size);
    E.ready = true;
    out.push(E);
  }
  return out;
}
/** (tests, tools) every waiting bake finished now. */
export function finishFarFaces() {
  return pumpFarFaces(Infinity, Symbol('finish'));
}

/**
 * The ICT head's far rung (WP-NOSCULPTHEAD, FEAT-373; the user, 2026-12-30: "remove the old sculpted head"): the head a
 * figure wears past the near rung (his low meshes: render/people.js RUNG.FIGURE) and wherever the ICT head's own files are
 * not read yet, in place of the old sculpted head's low mesh. The ICT head decimated once, offline
 * (scripts/bakeIctFar.mjs: objects/decimate.js's half-edge collapses keep the source's own vertices, so the rung is a subset
 * of the head's vertices with an index of its own), its look baked: the default man's shape, the parts' ids, uv and
 * occlusion, the lips' outline, and the painted cap of hair taken over from the sculpted head's scalp (src/files/rules/
 * ictFar.json). Built for a figure as the near rung's shared copy is (ictHead.js ictRest): his identity (once the ICT
 * head's files are in: his preset, face.ident, sliders, region moves), the neck's foot fitted to the body he is drawn
 * with, skinned to his skeleton (the head bone above the jaw line, the neck's foot as the body), shared by every figure of
 * the same face and body. Before the files are read, and for a figure whose own identity waits its turn (rules
 * build.perFrame), the default man's.
 *
 *   ICT_FAR_URL                       where the bake is (public/: library/objects/anatomy/heads/ict-face/far/rung.json, .bin)
 *   loadIctFar() → Promise<F>         the bake read once (node: the disk; a page: fetched); ictFarReady() → F or null
 *   parseIctFar(meta, bytes) → F      { n, nt, skinEnd, src, H, idx, id, uv, ao, lip, cap, capV }
 *   encodeIctFar(F, about) → { meta, bytes }   the bake's two files (scripts/bakeIctFar.mjs)
 *   ictFarKey(F, D, spec)             the key a far head is shared by; ictFarWho(D, spec) its face's part (the far-face bake's)
 *   ictFarRest(F, D, spec) → R        built (or shared): { key, geometry, users, faceKey, faceSrc (his own identity's: what his
 *                                     far-face bake is drawn from, operator/farFace.js) }; spec as ictRest's plus cap (the painted
 *                                     cap of hair: false bald); D null: the default man's shape baked
 *   ictFarRelease(R)                  let go (nobody wearing it: freed)
 *   farCapOf(looks)                   whether his far head has the painted cap (his looks' hair not a bald one)
 *   FAR_BUILD.take()                  a build of his own identity allowed this frame (rules build.perFrame)
 *
 * The geometry has the near copy's attributes (position, aRest, normal, aId, aUV, aAO, aCurv, aG, skinIndex, skinWeight):
 * the same program and vertex outputs as the ICT head's other rungs (WebGL and WebGPU).
 */
import * as THREE from 'three';
import { ICT_URL, ICT_AG, HEAD, ictCoeffs, ictShape, ictNeckToDefault, ictHeadShape, ictShapeKey, irregularOf, ictIrregular, headToFigure, bodyProfile, fitNeckToBody, ictSkin, seamSkin, NECK_FOOT, BODY_SKIN_ID } from './ictHead.js';
import { bakeSkin } from './skinA6.js';
import { faceMarks, farFaceSource } from './farFace.js';
import { headPresetReady } from '../objects/headPreset.js';
import { readPublicJson, readPublicBytes } from '../files/publicFiles.js';
import RULES from '../files/rules/ictFar.json' with { type: 'json' };

export const ICT_FAR = RULES;
export const ICT_FAR_URL = ICT_URL + 'far/rung.json';
export const ICT_FAR_BIN = ICT_URL + 'far/rung.bin';
export const ICT_FAR_FORMAT = 'ictFar';

/** The blocks of the bake's .bin: [key, typed array, components]. */
const BLOCKS = [
  ['src', Uint16Array, 1],
  ['idx', Uint16Array, 1],
  ['H', Float32Array, 3],
  ['id', Float32Array, 1],
  ['uv', Float32Array, 2],
  ['ao', Float32Array, 1],
  ['lip', Float32Array, 1],
  ['cap', Uint8Array, 1],
  ['capV', Float32Array, 1],
];

/** The bake (F: parseIctFar's fields) as its two files: meta (JSON) and bytes (each block 4-byte aligned). */
export function encodeIctFar(F, about = {}) {
  const chunks = [], blocks = {};
  let o = 0;
  for (const [k, T] of BLOCKS) {
    const a = F[k] instanceof T ? F[k] : T.from(F[k]);
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.byteLength % 4)) % 4;
    blocks[k] = { o, n: a.length };
    chunks.push(b);
    if (pad) chunks.push(new Uint8Array(pad));
    o += b.byteLength + pad;
  }
  const bytes = new Uint8Array(o);
  let p = 0;
  for (const c of chunks) (bytes.set(c, p), (p += c.byteLength));
  return { meta: { format: ICT_FAR_FORMAT, v: 1, ...about, n: F.n, nt: F.nt, skinEnd: F.skinEnd, bytes: o, blocks }, bytes };
}

/** The bake's two files read back. → F */
export function parseIctFar(meta, bytes) {
  if (meta?.format !== ICT_FAR_FORMAT) throw new Error('not an ictFar bake');
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const F = { meta, n: meta.n, nt: meta.nt, skinEnd: meta.skinEnd };
  for (const [k, T] of BLOCKS) {
    const b = meta.blocks[k];
    F[k] = new T(buf, b.o, b.n);
  }
  return F;
}

let LOADING = null, READY = null;
/** The bake, read once (node: from the disk; a page: fetched next to it). */
export function loadIctFar() {
  return (LOADING ??= Promise.all([readPublicJson(ICT_FAR_URL), readPublicBytes(ICT_FAR_BIN)])
    .then(([m, b]) => (READY = parseIctFar(m, b)))
    .catch((e) => {
      LOADING = null;
      throw e;
    }));
}
export const ictFarReady = () => READY;
/** (tests) the bake given directly. */
export function setIctFar(F) {
  READY = F;
  LOADING = Promise.resolve(F);
  return F;
}

/** Whether his far head has the painted cap of hair: his looks' hair not one of the bald ones (no looks: none, as the ICT head close up). */
export const farCapOf = (looks) => !!looks && !RULES.cap.bald.includes(looks.hair ?? 'short');

/** His own identity's far heads built this frame: at most build.perFrame across all figures (the default one meanwhile). */
export const FAR_BUILD = {
  frame: -1,
  n: 0,
  take(frame = Math.floor((globalThis.performance?.now?.() ?? Date.now()) / 16)) {
    if (frame !== this.frame) (this.frame = frame), (this.n = 0);
    if (this.n >= RULES.build.perFrame) return false;
    this.n++;
    return true;
  },
};

const BODY_IDS = new WeakMap();
let BODY_N = 0;
const bodyId = (pos) => {
  if (!pos) return 0;
  if (!BODY_IDS.has(pos)) BODY_IDS.set(pos, ++BODY_N);
  return BODY_IDS.get(pos);
};
/** The key a far head is shared by: the body, the identity (none: the default man's, before the files are read), the cap. */
export function ictFarKey(F, D, { bodyPos = null, face = null, ctx = {}, cap = true } = {}) {
  return bodyId(bodyPos) + ':' + ictFarWho(D, { face, ctx }) + ':' + (cap ? 1 : 0);
}
/** (ictFarKey's) his face's own part of the key: the identity, the shape modes, the irregular variant, his preset's ('default': D none). The far-face bake is shared by it (operator/farFace.js). */
export function ictFarWho(D, { face = null, ctx = {} } = {}) {
  return D ? Array.from(ictCoeffs(D, face, ctx), (v) => v.toFixed(4)).join(',') + ':' + ictShapeKey(face, ctx) + ':' + irregularOf(ctx) + ':' + (face?.head ? headPresetReady(face.head) : 0) : 'default';
}

/**
 * His far head's head-local positions: his identity over the whole head (as ictRest), then the rung's vertices picked; none:
 * the bake's. marks: where the far-face bake paints his features (operator/farFace.js faceMarks), from the whole head.
 */
function farShape(F, D, { bodyPos = null, face = null, ctx = {} }, marks = null) {
  if (!D) return F.H.slice();
  const c = ictCoeffs(D, face, ctx), H = ictShape(D, c);
  if (bodyPos) ictNeckToDefault(D, H, c, ctx);
  ictHeadShape(D, H, face, ctx);
  const vr = irregularOf(ctx);
  if (vr) ictIrregular(D, H, vr);
  if (marks) Object.assign(marks, faceMarks(D, H));
  const out = new Float32Array(F.n * 3);
  for (let k = 0; k < F.n; k++) for (let q = 0; q < 3; q++) out[k * 3 + q] = H[F.src[k] * 3 + q];
  return out;
}

/** The cap's ids and uv (shared by every far head with or without it). */
function capAttrs(F, cap) {
  const K = cap ? 'capAttrs' : 'bareAttrs';
  if (F[K]) return F[K];
  const id = Float32Array.from(F.id), uv = Float32Array.from(F.uv);
  if (cap)
    for (let k = 0; k < F.n; k++) if (F.cap[k]) (id[k] = RULES.cap.id), (uv[k * 2] = 1), (uv[k * 2 + 1] = F.capV[k]);
  return (F[K] = { id: new THREE.BufferAttribute(id, 1), uv: new THREE.BufferAttribute(uv, 2), ao: (F.aoAttr ??= new THREE.BufferAttribute(F.ao, 1)), index: (F.indexAttr ??= new THREE.BufferAttribute(F.idx, 1)) });
}

const RESTS = new Map();
export const ictFarRests = () => RESTS;
/**
 * The far head for a face on a body (shared: one per key, kept while some figure wears it). spec { BI, bodyPos, bodyKeep,
 * bodySkin, face, ctx, cap }; D the ICT head's data (null: the bake's default man). → { key, geometry, users }
 */
export function ictFarRest(F, D, spec = {}) {
  const key = ictFarKey(F, D, spec);
  let R = RESTS.get(key);
  if (!R) {
    const { BI, bodyPos = null, bodyKeep = null, bodySkin = null, cap = true } = spec;
    const marks = D ? {} : null, n = F.n, H = farShape(F, D, spec, marks), P = headToFigure(H, n);
    // (the neck's foot in the body he is drawn with, as the near copy's: ictHead.js fitNeckToBody)
    const id = bodySkin?.id, y1 = NECK_FOOT.top + HEAD.coverUp + 0.01;
    const cover = bodyPos && id ? bodyProfile(bodyPos, { keep: (i) => (!bodyKeep || bodyKeep(i)) && Math.round(id[i]) === BODY_SKIN_ID, y1 }) : null;
    const trunkProf = bodyPos ? bodyProfile(bodyPos, { keep: bodyKeep, y1 }) : null;
    if (trunkProf) fitNeckToBody(P, F.skinEnd, trunkProf, cover, H);
    const A = capAttrs(F, cap);
    const g = new THREE.BufferGeometry();
    g.setIndex(A.index);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('aRest', new THREE.BufferAttribute(P, 3));
    g.setAttribute('aId', A.id);
    g.setAttribute('aUV', A.uv);
    g.setAttribute('aAO', A.ao);
    g.computeVertexNormals();
    g.setAttribute('aCurv', new THREE.BufferAttribute(bakeSkin(P, g.getAttribute('normal').array, F.idx, A.id.array), 2));
    const G = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) (G[k * 2] = ICT_AG), (G[k * 2 + 1] = F.lip[k]);
    g.setAttribute('aG', new THREE.BufferAttribute(G, 2));
    const { SI, SW } = ictSkin(P, n, BI, H);
    if (bodyPos && bodySkin) seamSkin(P, F.skinEnd, SI, SW, { pos: bodyPos, keep: bodyKeep, ...bodySkin }, trunkProf, BI.head);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    g.computeBoundingSphere();
    g.userData.ictFar = true;
    R = { key, geometry: g, users: 0, own: !!D };
    // (WP-FARFACE: what his face's far bake is drawn from, his own identity's only: operator/farFace.js; its key his face's)
    if (D) (R.faceKey = ictFarWho(D, spec)), (R.faceSrc = farFaceSource(F, D, H.slice(), marks));
    RESTS.set(key, R);
  }
  R.users++;
  return R;
}
/** A figure lets go of a far head; nobody wearing it: freed (its own attributes; the bake's shared ones stay). */
export function ictFarRelease(R) {
  if (!R || --R.users > 0) return;
  RESTS.delete(R.key);
  R.geometry.dispose();
}

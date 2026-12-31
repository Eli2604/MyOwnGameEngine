/**
 * The head of real proportions (AAA-1, step A5, WP-HEAD): the ICT-FaceKit light model (USC ICT, MIT: its licence with the
 * files, public/library/objects/anatomy/heads/ict-face/): every figure's default since FEAT-248, his only head since
 * WP-NOSCULPTHEAD (FEAT-373, the user 2026-12-30: "remove the old sculpted head"; an old save's or link's 'sculpted' is it
 * too): his own moving copy at the close rung, a still copy shared by every figure of his face at the near rung (ictRest),
 * its far rung (operator/ictFar.js: decimated, its look baked) on his far meshes and wherever these files are not read yet.
 *
 * The data (tools/authoring/ictHead.mjs wrote it, already fitted to the rig's head: head-local metres, the eyeballs'
 * middles on faceRig.js FC.E, the mouth's line on FC.MY): the neutral, 53 expression shapes (ARKit-style names, sparse,
 * with their normals' deltas), 32 identity modes (PCA of scans, a standard deviation each), the default man's look (a
 * combination of the modes) and the face sliders' combinations (sim/faceSculpt.js: the nose, cheekbones, jaw, chin,
 * ears, forehead, face width; ICT_SLIDERS).
 *
 * On the figure (IctHead): one skinned mesh (the head, neck, mouth and eye sockets, gums, tongue, teeth, eyeballs, lashes;
 * ~24.6 k vertices) bound to his skeleton (the head and neck bones, the neck's foot to the chest), drawn by a sibling of
 * his own material (shader.js makeOperatorHeadMaterial: the same program, its own pose uniforms at rest), so:
 *  - the face's pose (faceAnim.js A, B, G, T, R) drives the ICT shapes (ictWeights: the jaw, lids, brows, corners, lips,
 *    squint, the gaze's lids, the funnel, press and rolls), mixed on the CPU into the mesh when they change (no morph
 *    targets: no program variant to compile); the eyeballs turned by the gaze in the vertex shader as the sculpt's are;
 *  - his face's sliders: the ones behind identity move the head through the modes (no caricature: the scans' own
 *    variance), the rest (eyes, mouth, brows, colours, teeth) through the shader as on the sculpted head; his iris,
 *    lips, brows, teeth's shade, gaps and missing ones painted as there;
 *  - the neck turned from the head's frame to the body's down its length, its foot pulled inside the body's shoulders
 *    (fitNeckToBody): no gap where the neck meets the body.
 *
 *   loadIctHead()                → Promise of the data (cached); ictHeadReady() → the data or null
 *   parseIctHead(meta, buffer)   → the data from head.json and head.bin (node tests read the files)
 *   ictCoeffs(D, face, ctx)      → the identity's coefficients for a face (the look + the sliders')
 *   ictShape(D, c)               → the head-local positions for them
 *   ictHeadShape(D, H, face, ctx) the face's region moves on them (FEAT-349: sim/headShape.js, the sliders no mode carries)
 *   ictShapeValues(face, ctx)    → the values those moves take: the region sliders' and (FEAT-337) the nose's width, bridge,
 *                                  tip and the cheekbones as shape modes; ictShapeKey(face, ctx) their key
 *   ictWeights(pose, D, out)     → each expression shape's weight for a face pose
 *   ictWeightsFromArkit(bs, D)   → the same from ARKit blendshapes by name (a captured face)
 *   new IctHead(D, { BI, bodyPos }) → .mesh (a SkinnedMesh's geometry and material set by the figure), setFace, pose
 */
import * as THREE from 'three';
import { SC } from './sculpt.js';
import { addSliders, clampIdentity, identityCarries } from '../sim/faceIdentity.js';
import { tuned } from '../rig/rigTuning.js';
import { headPreset, headPresetReady } from '../objects/headPreset.js';
import { FC, tongueShape, tongueAt, tongueLift } from './faceRig.js';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import { faceShapeWeights } from './faceShapes.js';
import { bakeSkin } from './skinA6.js';
import { foldAUs } from './faceWrinkles.js';
import { seamShade } from './skinSeam.js';
import { LIFE } from './faceAnim.js';
import { shapeValues, deformHead, SLIDER_SHAPE_KEYS } from '../sim/headShape.js';
import { faceValue } from '../sim/faceSculpt.js';
import { MAKEUP, mascaraOf, lashKey, lashThicken } from '../sim/faceMakeup.js';
import { toothMoves, movesKey, applyToothMoves } from '../sim/teethVary.js';
import { teethSet } from '../people/body/teethSet.js';
import { defineBuilder, cacheSlot, inputHash, describe, takeCached, keepCached, loadStat } from './figureCache.js';
import { butterflyStencils, refinedArray, refinedGeometry, propagate, refinedDeltas } from './headSubdiv.js';
/** (FEAT-376) his teeth's moves: his set's (read, else none yet), his seed's, his own (sim/teethVary.js). */
const teethMovesOf = (face, ctx) => toothMoves(face, ctx, face?.teeth ? teethSet(face.teeth) : null);

/**
 * The head's fit and use (FEAT-248, FEAT-254: human.rig.json's tuning, group 'head', edited in the Rig's Tuning; its model
 * gone with the old sculpted head, WP-NOSCULPTHEAD): the jaw line (head-local m: jawFront under the chin, jawBack
 * under the ears, between jawZ0 and jawZ1 a straight line) above which the head turns and is skinned whole; twist and
 * skinFade, the lengths down the neck over which it turns to the body's frame and its skin to the neck bone; ownKeep (s) a
 * figure's own moving face kept after the close rung (and the near copy after the near rung); nearCopy 1: the near rung wears a
 * shared still copy (0: the far rung, operator/ictFar.js).
 */
export const HEAD = tuned('human#human', { jawFront: -0.105, jawBack: -0.07, jawZ0: -0.02, jawZ1: 0.1, twist: 0.08, skinFade: 0.05, ownKeep: 30, nearCopy: 1, earMove: 0.2, neckBlend: 0.05, neckRim: 0.015, neckSlope: 0.35, seamSkin: 0.04, cover: 0.002, coverUp: 0.1, coverMax: 0.025, neckOwn: 0, neckOwnFade: 0.02, neckOwnFront: 0.005, neckOwnFrontZ: 0.03, seamKeep: 0.5, seamKeepFade: 0.4, seamKeepFront: 0.03, seamKeepFrontFade: 0.03 }, { group: 'head' });
/** The jaw line's height (head-local y) at head-local z: jawBack behind jawZ0, jawFront ahead of jawZ1, a line between. */
export const jawLine = (z, H = HEAD) => H.jawBack + (H.jawFront - H.jawBack) * clamp((z - H.jawZ0) / (H.jawZ1 - H.jawZ0));

/** Where it is (the library: an anatomy object of data, like the teeth sets). */
export const ICT_URL = 'library/objects/anatomy/heads/ict-face/';
/** The source's vertex ranges kept ([first, last + 1]): all but the lacrimal fluid, the eye blend and occlusion shells. */
export const ICT_KEEP = [[0, 24591], [25351, 26719]];
/** The parts (the source's ranges): the operator's id (shader.js), the occlusion they are drawn with. */
export const ICT_PARTS = [
  { name: 'face', from: 0, to: 9409, id: 1, ao: 1 },
  { name: 'headNeck', from: 9409, to: 11248, id: 1, ao: 1 },
  { name: 'mouth', from: 11248, to: 13294, id: 21, ao: 0.35 },
  { name: 'socketL', from: 13294, to: 13678, id: 21, ao: 0.45 },
  { name: 'socketR', from: 13678, to: 14062, id: 21, ao: 0.45 },
  { name: 'gums', from: 14062, to: 17039, id: 21, ao: 0.6 },
  { name: 'teeth', from: 17039, to: 21451, id: 22, ao: 0.85 },
  { name: 'eyeL', from: 21451, to: 23021, id: 23, ao: 1 },
  { name: 'eyeR', from: 23021, to: 24591, id: 23, ao: 1 },
  { name: 'lashL', from: 25351, to: 26035, id: 19, ao: 1 },
  { name: 'lashR', from: 26035, to: 26719, id: 19, ao: 1 },
];
/**
 * The 32 teeth (the source's ranges, README "Teeth Details"): [from, to, row 0 upper | 1 lower, the painted strip's slot
 * 0..9 from his right] (sim/faceSculpt.js counts ten a row: the incisors, canines and premolars; a molar takes the
 * nearest premolar's slot).
 */
export const ICT_TEETH = (() => {
  const R = [17039, 17230, 17416, 17607, 17730, 17895, 17991, 18067, 18143, 18219, 18295, 18391, 18556, 18679, 18870, 19056,
    19247, 19426, 19602, 19814, 19952, 20079, 20169, 20263, 20349, 20435, 20529, 20619, 20746, 20884, 21096, 21272, 21451];
  // each row: his left's third molar to its central incisor, then his right's central incisor to its third molar
  const SLOT = [9, 9, 9, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0];
  return R.slice(0, 32).map((a, i) => [a, R[i + 1], i < 16 ? 0 : 1, SLOT[i % 16]]);
})();
/** Named vertices of the source (its Multi-PIE 68 landmarks): the inner lips' middles, the chin, the nose's tip, the mouth's corners, the jaw's angles. */
export const ICT_LANDMARKS = { lipTop: 5533, lipBottom: 5517, chin: 966, noseTip: 4857, bridge: 978, cornerR: 5708, cornerL: 6213, jawR: 1719, jawL: 3927, browR: 1914, browL: 4240 };
/** The face sliders the identity modes carry on this head (sim/faceSculpt.js uFX slot · 4 + component). */
export const ICT_SLIDERS = { noseLength: 40, noseWidth: 41, noseBridge: 42, noseTip: 43, cheekbones: 44, jaw: 45, chin: 46, ears: 47, earsOut: 48, forehead: 49, faceWidth: 50 };

const sm01 = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const TYPES = { u16: Uint16Array, i16: Int16Array, i8: Int8Array, f32: Float32Array };
const view = (buf, b) => new TYPES[b.type](buf, b.o, b.n);

/**
 * The data from head.json (meta) and head.bin (an ArrayBuffer); lashes: true the lash cards grown on it (ictLashes), false
 * the source's lash strips as they are (the tools), 'off' neither (another set drawn instead: MakeHuman's, operator/
 * mhBrowsLashes.js, human.html lashes=mh, FEAT-268 (1)). hide: the head's own parts not drawn ('eyes' its eyeballs, 'teeth'
 * its teeth: MakeHuman's drawn instead, operator/mhEyesTeeth.js, human.html mhEyes=1, mhTeeth=1, FEAT-337).
 */
export function parseIctHead(meta, buf, { lashes = true, hide = [] } = {}) {
  if (meta?.format !== 'ictHead') throw new Error('not an ictHead');
  const n = meta.n;
  const Q = view(buf, meta.pos.blk), pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = meta.pos.min[i % 3] + Q[i] * meta.pos.step[i % 3];
  const exprs = meta.exprs.map((e) => {
    const d = view(buf, e.d), nd = view(buf, e.nd);
    return { name: e.name, idx: view(buf, e.idx), d: Float32Array.from(d, (v) => v * e.step), nIdx: view(buf, e.nIdx), nd: Float32Array.from(nd, (v) => v / 127) };
  });
  const byName = Object.fromEntries(exprs.map((e, i) => [e.name, i]));
  const I = meta.identity;
  const D = { meta, n, pos, idx: view(buf, meta.idx.blk), parts: meta.parts.map((p) => ({ ...p })), exprs, byName, identity: { K: I.K, d: view(buf, I.d), steps: I.steps }, look: meta.look, sliders: meta.sliders, teeth: meta.teeth, landmarks: meta.landmarks, fit: meta.fit };
  ictQuietEars(D);
  const L = lashes === 'off' ? ictLashes(D, { ...LASH, upper: 0, lower: 0, strip: 0 }) : lashes ? ictLashes(D) : D;
  return hide?.length ? ictHide(L, hide) : L;
}
/** The head without some of its own parts' triangles ('eyes': eyeL, eyeR; 'teeth'): their vertices stay (the shapes, the anchors). → D. */
export function ictHide(D, hide) {
  const P = D.parts.filter((p) => (hide.includes('eyes') && (p.name === 'eyeL' || p.name === 'eyeR')) || (hide.includes('teeth') && p.name === 'teeth'));
  const out = (i) => P.some((p) => i >= p.s && i < p.s + p.c);
  const keep = [];
  for (let t = 0; t < D.idx.length; t += 3) if (!out(D.idx[t])) keep.push(D.idx[t], D.idx[t + 1], D.idx[t + 2]);
  return { ...D, idx: new D.idx.constructor(keep), hidden: hide.slice() };
}

/**
 * How much of the face's movement reaches the ears at a head-local point at rest (FEAT-283): 1 off them, HEAD.earMove on
 * them (the scans' shapes carry the skin's pull onto the ears: a smile or the jaw moved them 2 mm; a face's ears all but
 * still). The ears: beside the head (|x| past 6.2 cm), between the jaw's angle and the temple, from behind them to the
 * cheek's back.
 */
export function earQuiet(x, y, z, H = HEAD) {
  const m = sm01((Math.abs(x) - 0.062) / 0.008) * sm01((y + 0.045) / 0.01) * (1 - sm01((y - 0.045) / 0.01)) * sm01((z + 0.06) / 0.01) * (1 - sm01((z - 0.02) / 0.01));
  return 1 - (1 - H.earMove) * m;
}
/** (parseIctHead's) the expression shapes' deltas and their normals' on the ears scaled by earQuiet. → D. */
export function ictQuietEars(D) {
  const P = D.pos;
  for (const e of D.exprs) {
    for (const [I, d] of [[e.idx, e.d], [e.nIdx, e.nd]])
      for (let j = 0; j < I.length; j++) {
        const i = I[j], k = earQuiet(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (k < 1) (d[j * 3] *= k), (d[j * 3 + 1] *= k), (d[j * 3 + 2] *= k);
      }
  }
  return D;
}

/**
 * The lashes (FEAT-254, FEAT-283): lash by lash, thin tapered cards (two-sided, hair: id 19) rooted on the lid's edge (the
 * skin's vertex nearest the eye's middle at the lash's angle round it: the lid's margin, where the eyeball meets the
 * lid), the upper lid's longer, curling up, the lower's fewer, finer and shorter, curling down; their number, lengths,
 * widths, curl and spread human.rig.json's tuning (group lash). Each card's vertices follow the skin's vertex it grows
 * from: its identity modes and expression deltas (a blink takes the lashes with the lid). The source's lash strips (a
 * painted band standing off the lid: the lashes "floating over the skin", the lower one "mascara") are no longer drawn
 * (lash.strip 0: their triangles left out of the index; their vertices kept). Appended to D (D.n, pos, idx, the modes,
 * the shapes; a part 'lashCards'). → D.
 */
/** The vertices on a part's open edges (an edge of one triangle only, among the triangles wholly in [s, e)). → a Set. */
export function openEdge(idx, s, e) {
  const n = new Map(), K = e + 1, inP = (v) => v >= s && v < e;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!inP(a) || !inP(b) || !inP(c)) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = u < v ? u * K + v : v * K + u;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
  }
  const out = new Set();
  for (const [k, c] of n) if (c === 1) out.add(Math.floor(k / K)), out.add(k % K);
  return out;
}
export function ictLashes(D, T = LASH) {
  const n0 = D.n, P = D.pos, add = [], anchor = [], tris = [];
  const E = [0.031, 0.017, 0.0765];
  const skin = D.parts.find((p) => p.name === 'face');
  const edge = skin ? openEdge(D.idx, skin.s, skin.s + skin.c) : new Set();
  for (const [name, sx] of [['lashL', 1], ['lashR', -1]]) {
    const part = D.parts.find((p) => p.name === name);
    if (!part || !skin) continue;
    const cx = sx * E[0], cy = E[1], cz = E[2];
    // (the lid's skin round this eye, ahead of its middle. FEAT-352: the lid's margin is the skin's open edge round the eye
    // (the face part's boundary there); each lash's root the lid's front lip at its angle: the skin vertex furthest forward
    // no further out in the face's plane than the margin plus lash.band. Rooted on the skin nearest the eye's middle in 3D,
    // as before, half the upper lashes grew from the lid's fold 3 to 7 mm over the margin: a second row above the first,
    // the user's "lashes doubled above")
    const V = [];
    for (let i = skin.s; i < skin.s + skin.c; i++) {
      const u = (P[i * 3] - cx) * sx, v = P[i * 3 + 1] - cy, d = Math.hypot(P[i * 3] - cx, v, P[i * 3 + 2] - cz);
      if (d < T.reach && P[i * 3 + 2] > cz) V.push({ i, th: Math.atan2(v, u), d, r2: Math.hypot(u, v), z: P[i * 3 + 2], edge: edge.has(i) });
    }
    for (const [upper, N, len] of [[true, T.upper, T.upperLen], [false, T.lower, T.lowerLen]]) {
      const set = V.filter((q) => (upper ? q.th > 0.15 : q.th < -0.15));
      if (!set.length || N < 1) continue;
      // (the margin's run round this lid: its open edge; none found, the lid's skin as it was)
      const rim = set.some((q) => q.edge) ? set.filter((q) => q.edge) : set;
      let lo = Infinity, hi = -Infinity;
      for (const q of rim) (lo = Math.min(lo, q.th)), (hi = Math.max(hi, q.th));
      const bin = Math.max(((hi - lo) / N) * 0.75 + 0.02, T.arc ?? 0.12);
      for (let k = 0; k < N; k++) {
        const r1 = Math.sin(k * 12.9898 + (upper ? 1 : 7) + sx * 3.1) * 43758.5453, r = r1 - Math.floor(r1);
        const th = lo + ((k + 0.5 + (r - 0.5) * T.jitter) / N) * (hi - lo);
        let m = null;
        for (const q of rim) if (!m || Math.abs(q.th - th) < Math.abs(m.th - th)) m = q;
        let best = null;
        for (const q of set) if (Math.abs(q.th - th) < bin && q.r2 <= m.r2 + (T.band ?? 0.0005) && (!best || q.z > best.z)) best = q;
        // (none there: the margin's own vertex)
        best ??= m;
        // (its root a hair out from the margin, away from the eye's middle: on the lid's edge, not in the eyeball)
        const a = best.i, ko = T.lift / best.d, p0 = [P[a * 3] + (P[a * 3] - cx) * ko, P[a * 3 + 1] + (P[a * 3 + 1] - cy) * ko, P[a * 3 + 2] + (P[a * 3 + 2] - cz) * ko];
        // (outward from the eye in the face's plane, tipped forward; curling up (upper) or down along its length)
        const ox = Math.cos(th) * sx, oy = Math.sin(th), tx = -Math.sin(th) * sx, ty = Math.cos(th);
        const L = len * (0.55 + 0.45 * Math.sin(Math.PI * ((k + 0.5) / N))) * (1 + (r - 0.5) * T.jitter);
        const w = upper ? T.width : T.lowerWidth, S = T.segs, base = n0 + add.length / 3;
        let x = p0[0], y = p0[1], z = p0[2];
        for (let j = 0; j <= S; j++) {
          const t = j / S, ww = w * (1 - t * 0.92) * 0.5;
          add.push(x - tx * ww, y - ty * ww, z, x + tx * ww, y + ty * ww, z);
          anchor.push(a, a);
          if (j === S) break;
          const c = (upper ? 1 : -1) * T.curl * t, fw = T.forward;
          let dx = ox * (1 - fw), dy = oy * (1 - fw), dz = fw;
          // (curled about the lid's tangent: towards up for the upper lid, down for the lower)
          const dl = Math.hypot(dx, dy, dz);
          (dx /= dl), (dy /= dl), (dz /= dl);
          const cc = Math.cos(c), sc = Math.sin(c);
          const ny = dy * cc + dz * sc, nz = dz * cc - dy * sc;
          x += (dx * L) / S;
          y += (ny * L) / S;
          z += (nz * L) / S;
        }
        for (let j = 0; j < S; j++) {
          const q = base + j * 2;
          tris.push(q, q + 1, q + 3, q, q + 3, q + 2, q, q + 3, q + 1, q, q + 2, q + 3);
        }
      }
    }
  }
  const m = add.length / 3;
  // (no cards: D as it is, unless the strips go too, lash.strip 0: lashes 'off')
  if (!m && T.strip) return D;
  const n = n0 + m;
  const pos = new Float32Array(n * 3);
  pos.set(P);
  pos.set(add, n0 * 3);
  // (the strips' own triangles left out unless lash.strip: the cards stand for them)
  const strips = D.parts.filter((p) => p.name === 'lashL' || p.name === 'lashR');
  const inStrip = (v) => strips.some((p) => v >= p.s && v < p.s + p.c);
  let kept = D.idx;
  if (!T.strip) {
    const keep = [];
    for (let t = 0; t < kept.length; t += 3) if (!inStrip(kept[t]) || !inStrip(kept[t + 1]) || !inStrip(kept[t + 2])) keep.push(kept[t], kept[t + 1], kept[t + 2]);
    kept = keep;
  }
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(kept.length + tris.length);
  idx.set(kept);
  idx.set(tris, kept.length);
  // (the modes: each card vertex its anchor's)
  const { K, d } = D.identity, d2 = new d.constructor(K * n * 3);
  for (let k = 0; k < K; k++) {
    d2.set(d.subarray(k * n0 * 3, (k + 1) * n0 * 3), k * n * 3);
    for (let v = 0; v < m; v++) for (let c = 0; c < 3; c++) d2[k * n * 3 + (n0 + v) * 3 + c] = d[k * n0 * 3 + anchor[v] * 3 + c];
  }
  // (the shapes: each card vertex the delta of its anchor, where the anchor has one)
  const exprs = D.exprs.map((e) => {
    const at = new Map(), nat = new Map();
    e.idx.forEach((v, j) => at.set(v, j));
    e.nIdx.forEach((v, j) => nat.set(v, j));
    const I = [], DD = [];
    for (let v = 0; v < m; v++) {
      const j = at.get(anchor[v]);
      if (j !== undefined) I.push(n0 + v), DD.push(e.d[j * 3], e.d[j * 3 + 1], e.d[j * 3 + 2]);
    }
    if (!I.length) return e;
    const idx2 = new Uint32Array(e.idx.length + I.length), d3 = new Float32Array(e.d.length + DD.length);
    idx2.set(e.idx);
    idx2.set(I, e.idx.length);
    d3.set(e.d);
    d3.set(DD, e.d.length);
    return { ...e, idx: idx2, d: d3 };
  });
  return { ...D, n, pos, idx, exprs, identity: { ...D.identity, d: d2 }, parts: [...D.parts, { name: 'lashCards', id: 19, ao: 1, s: n0, c: m }], lashCards: m };
}

let LOADING = null, READY = null;
/** The data, fetched once (the browser: library/objects/anatomy/heads/ict-face/). */
export function loadIctHead({ fetch: F = globalThis.fetch, base = ICT_URL, lashes = true, hide = [] } = {}) {
  return (LOADING ??= (async () => {
    const [m, b] = await Promise.all([F(base + 'head.json'), F(base + 'head.bin')]);
    if (!m.ok || !b.ok) throw new Error('the ICT head: not found');
    // (lashes: parseIctHead's; the first read decides, human.html lashes=mh reads it with 'off' before any figure does)
    READY = parseIctHead(await m.json(), await b.arrayBuffer(), { lashes, hide });
    return READY;
  })().catch((e) => {
    LOADING = null;
    throw e;
  }));
}
export const ictHeadReady = () => READY;
/** (tests, the node tools) the data given directly. */
export function setIctHead(D) {
  READY = D;
  LOADING = Promise.resolve(D);
  return D;
}

/**
 * The identity's coefficients for a face (looks.face; ctx { woman }): its head preset's (face.head, objects/headPreset.js,
 * FEAT-248; none, or not read yet: the default man's look) plus each slider's modes by its value (FEAT-337: the mapping in
 * src/files/rules/faceIdentity.json, sim/faceIdentity.js, the assistant's too), each within the rules' limit.
 */
export function ictCoeffs(D, face = null, ctx = {}, out = new Float32Array(D.identity.K)) {
  const P = face?.head ? headPreset(face.head) : null;
  out.set(P?.c?.length === D.identity.K ? P.c : D.look.c);
  // (his own place in the identity space, FEAT-291: face.ident, each mode's move in the scans' spread; sim/personLooks.js)
  if (Array.isArray(face?.ident)) for (let i = 0; i < Math.min(out.length, face.ident.length); i++) if (Number.isFinite(face.ident[i])) out[i] += face.ident[i];
  return clampIdentity(addSliders(out, face, ctx));
}
/**
 * Is a slider carried by the head's own geometry (the identity's modes, or FEAT-337 its shape modes: headShape.json sliders,
 * the nose's width, bridge and tip, the cheekbones), so the shader's field for it is left out (rig.js zeroes its slot)? Else
 * the field moves it, as on the sculpted head.
 */
export const ictCarries = (D, k) => identityCarries(k) || SLIDER_SHAPE_KEYS.includes(k);

/**
 * The values the head's region moves are built with: sim/headShape.js shapeValues' (the region sliders, his age's sagging,
 * the seed's asymmetry) and (FEAT-337, WP-HEADID) the face sliders with shape modes there (headShape.json sliders), each
 * its faceValue (in range, a woman's deltas in, as the shader's field had it). → { key: value } (none 0).
 */
export function ictShapeValues(face, ctx = {}) {
  const V = shapeValues(face, ctx);
  for (const k of SLIDER_SHAPE_KEYS) {
    const v = +faceValue(face, k, ctx).toFixed(3);
    if (v) V[k] = v;
  }
  return V;
}
/**
 * The neck below the jaw line the default head's (FEAT-291, WP-PERSONFIX): a person's place in the identity space (his head
 * preset, face.ident, the sliders' modes) moves the neck too (its radius at the foot from 4.7 to 17 cm), and the neck's fit
 * to the body (fitNeckToBody: its cover of the bare body's own neck within head.coverMax, the rim, the slope) was tuned on
 * the default man's: a person's thinner neck left the bare body's own neck uncovered in front and behind (the body's skin
 * over the head's to 1.536 m on the armoury's heavy knights), a broader one drifted from it as he nodded. His skin's
 * vertices H (head-local, as the identity left them: c his coefficients) go from his own shape at head.neckOwn below the
 * jaw line (head.neckOwnFront more in front, over head.neckOwnFrontZ forward of the neck's middle) to the default head's
 * (ictCoeffs with no face, his ctx: a woman's sliders in) head.neckOwnFade further down:
 * the body he is drawn with sets the neck's foot. The region moves (the neck's muscles, the Adam's apple: ictHeadShape) go
 * on after. → how many moved.
 */
export function ictNeckToDefault(D, H, c, ctx = {}) {
  const R = ictCoeffs(D, null, ctx);
  let same = true;
  for (let m = 0; m < R.length && same; m++) same = Math.abs(R[m] - c[m]) < 1e-6;
  if (same) return 0;
  const k = Array.from(R, (v) => v.toFixed(4)).join(',');
  D.neckRefs ??= new Map();
  let Hr = D.neckRefs.get(k);
  if (!Hr) D.neckRefs.set(k, (Hr = ictShape(D, R).slice(0, skinEndOf(D) * 3)));
  const se = skinEndOf(D), fade = Math.max(1e-4, HEAD.neckOwnFade), zf = Math.max(1e-4, HEAD.neckOwnFrontZ);
  let moved = 0;
  for (let i = 0; i < se; i++) {
    // (his own kept head.neckOwnFront further down in front: the throat under his chin, where his collar and kerchief lie)
    const lo = HEAD.neckOwn + HEAD.neckOwnFront * sm01(Hr[i * 3 + 2] / zf);
    const t = sm01((jawLine(Hr[i * 3 + 2]) - Hr[i * 3 + 1] - lo) / fade);
    if (t <= 0) continue;
    for (let q = 0; q < 3; q++) H[i * 3 + q] += t * (Hr[i * 3 + q] - H[i * 3 + q]);
    moved++;
  }
  return moved;
}
/** A short key of ictShapeValues ('' none): the rest head's cache. */
export function ictShapeKey(face, ctx = {}) {
  const V = ictShapeValues(face, ctx);
  return Object.keys(V)
    .sort()
    .map((k) => k + V[k].toFixed(3))
    .join(',');
}

/** The head-local positions for identity coefficients c (the neutral plus each mode by its coefficient). */
export function ictShape(D, c, out = new Float32Array(D.n * 3)) {
  out.set(D.pos);
  const { K, d, steps } = D.identity, N = D.n * 3;
  for (let m = 0; m < K; m++) {
    const w = c[m] * steps[m];
    if (!w) continue;
    const o = m * N;
    for (let i = 0; i < N; i++) out[i] += w * d[o + i];
  }
  return out;
}

/** The vertices the region moves take (the skin, the eye sockets, the lashes) and the eyes' (his right's, his left's) and middles, once per data. */
export function ictShapeSpec(D) {
  if (D.shapeSpec) return D.shapeSpec;
  const by = (n) => D.parts.find((p) => p.name === n);
  const ranges = [[0, skinEndOf(D)]];
  for (const n of ['socketL', 'socketR', 'lashL', 'lashR', 'lashCards']) if (by(n)) ranges.push([by(n).s, by(n).c]);
  const eyes = ['eyeR', 'eyeL'].map(by).filter(Boolean).map((p) => [p.s, p.c]);
  return (D.shapeSpec = { ranges, eyes });
}
/**
 * The face's region moves (FEAT-349, WP-FACESHAPE: src/files/rules/headShape.json, sim/headShape.js: the eyes' opening and
 * fold, brow ridge, hooked nose, pointed and double chin, ears, sagging (his age's too: ctx.age), the neck's muscles and
 * Adam's apple, asymmetry by ctx.seed) on head-local positions H as the identity left them: each eyeball's middle (its
 * box's) and the landmarks where they are on this head. → H.
 */
export function ictHeadShape(D, H, face, ctx = {}) {
  const V = ictShapeValues(face, ctx);
  if (!Object.keys(V).length) return H;
  return deformHead(H, { ...ictShapeSpec(D), anchors: ictAnchors(D, H) }, V);
}
/**
 * The landmarks the region moves are pulled from, where they are on head-local positions H: each eyeball's middle (its
 * box's: [his right's, his left's]), the chin, the nose's tip, the bridge (FEAT-476: operator/faceMarksFig.js's swelling too).
 */
export function ictAnchors(D, H) {
  const S = ictShapeSpec(D), L = D.landmarks ?? ICT_LANDMARKS;
  const eye = S.eyes.map(([s, c]) => {
    const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < s + c; i++) for (let k = 0; k < 3; k++) (a[k] = Math.min(a[k], H[i * 3 + k])), (b[k] = Math.max(b[k], H[i * 3 + k]));
    return a.map((v, k) => (v + b[k]) / 2);
  });
  const at = (i) => [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
  return { eye, chin: at(L.chin), noseTip: at(L.noseTip), bridge: at(L.bridge) };
}

/**
 * Each expression's weight (Float32Array by D.exprs) for a face pose { A, B, G, T, R } (faceAnim.js FaceAnim's arrays; the
 * same meaning as faceRig.js FACE_VERT's): jaw → jawOpen (the rig's 0.24 rad wide open is half of ICT's), the lids →
 * eyeBlink or eyeWide, wide → mouthStretch or mouthPucker, the brows → browInnerUp, browOuterUp, browDown, the corners →
 * mouthSmile or mouthFrown, lipUp → mouthUpperUp (and the nose's sneer as it nears 1), the squint → eyeSquint and
 * cheekSquint, the gaze → the lids' eyeLook shapes, funnel, press (mouthPress; mouthClose with the jaw open), the rolls.
 */
export function ictWeights(F, D, out = new Float32Array(D.exprs.length)) {
  // (FEAT-337: the table src/files/rules/faceLife.json, faceShapes.js: the pose's rows, and with a FaceAnim the speech's, the emotions' and the blink's own shapes)
  return faceShapeWeights(F, D.exprNames ??= D.exprs.map((e) => e.name), LIFE, out);
}
/** The rig's jaw wide open (FC.JAW, 0.24 rad) as a share of ICT's jawOpen. */
export const JAW_K = LIFE.jawK;
/** The gaze (rad) at which the lids' look shapes are whole (faceAnim.js faceFromArkit: 0.6 across, 0.4 up). */
export const GAZE_X = LIFE.gazeK[0], GAZE_Y = LIFE.gazeK[1];

/** ARKit's blendshape name → ICT's ('eyeBlinkLeft' → ['eyeBlink_L'], 'browInnerUp' → both sides); written by qwen2.5-coder:7b (WP-HEAD). */
export function arkitToIct(name) {
  if (typeof name !== 'string') return [];
  if (/^(mouth|jaw)(Left|Right)$/.test(name)) return [name];
  if (name.endsWith('Left')) return [name.slice(0, -4) + '_L'];
  if (name.endsWith('Right')) return [name.slice(0, -5) + '_R'];
  if (name === 'browInnerUp') return ['browInnerUp_L', 'browInnerUp_R'];
  if (name === 'cheekPuff') return ['cheekPuff_L', 'cheekPuff_R'];
  if (name === 'tongueOut') return [];
  return [name];
}
/** The expression weights from ARKit blendshapes by name (a captured face, MediaPipe's 52): each its ICT shape directly. */
export function ictWeightsFromArkit(bs, D, out = new Float32Array(D.exprs.length)) {
  out.fill(0);
  for (const [k, v] of Object.entries(bs ?? {})) {
    if (!Number.isFinite(v)) continue;
    for (const n of arkitToIct(k)) if (D.byName[n] !== undefined) out[D.byName[n]] = clamp(v);
  }
  return out;
}

/* ------------------------------------------------------------------ a person's head (FEAT-290) */

/** The irregular heads' numbers (src/files/rules/face.json irregular). */
export const ICT_IRREGULAR = FACE_RULES.irregular;
/** Which irregular head a figure wears (ctx.seed: his looks' seed or name; none: 0, the perfect one): 1..variants. */
export function irregularOf(ctx = {}, V = ICT_IRREGULAR.variants) {
  const s = ctx?.seed;
  if (s == null || s === '' || !V) return 0;
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % V) + 1;
}
/** A small seeded random (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/**
 * The head made a person's (FEAT-290: "the head itself is too perfect in shape"): H (head-local positions, the identity's)
 * moved in place for irregular head v (1..variants): the skull's lumps and flat spots (ICT_IRREGULAR.lumps, each out or in
 * along the direction from the skull's middle, smooth), less on the face, none round the eyes, the mouth and down the
 * neck (the parts there meet the skin: no crack); the nose turned to one side, one ear higher and further out. Only the
 * skin's vertices (the face, the back of the head and the neck) and the lashes' cards stay with theirs. → H.
 */
export function ictIrregular(D, H, v, I = ICT_IRREGULAR) {
  const R = rng(v * 7919 + 13), C = I.centre, E = [0.031, 0.017, 0.0765];
  const L = [];
  for (let k = 0; k < I.lumps; k++) {
    const th = R() * 2 * Math.PI, y = -0.25 + 1.25 * R(), r = Math.sqrt(Math.max(0, 1 - Math.min(1, y) ** 2));
    L.push({ d: [Math.sin(th) * r, Math.min(1, y), Math.cos(th) * r], rad: I.radius[0] + (I.radius[1] - I.radius[0]) * R(), a: (R() * 2 - 1) * I.skullAmp });
  }
  const noseX = (R() * 2 - 1) * I.nose, earS = R() < 0.5 ? -1 : 1, earY = (0.5 + 0.5 * R()) * I.ear;
  const end = skinEndOf(D);
  for (let i = 0; i < end; i++) {
    const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
    const qx = x - C[0], qy = y - C[1], qz = z - C[2], ql = Math.hypot(qx, qy, qz) || 1;
    let s = 0;
    for (const l of L) {
      const c = (qx * l.d[0] + qy * l.d[1] + qz * l.d[2]) / ql, ang = Math.acos(Math.max(-1, Math.min(1, c)));
      s += l.a * Math.exp(-((ang / l.rad) ** 2));
    }
    // (on the face less; none by the eyes, the mouth, or down the neck)
    const face = sm01((z - 0.03) / 0.03) * (1 - sm01((y - 0.06) / 0.02));
    const eye = Math.min(Math.hypot(x - E[0], y - E[1], z - E[2]), Math.hypot(x + E[0], y - E[1], z - E[2]));
    const keep = sm01((eye - I.clearEye * 0.6) / (I.clearEye * 0.4)) * sm01((Math.hypot(x, y - FC.MY, z - 0.1) - I.clearMouth * 0.6) / (I.clearMouth * 0.4)) * sm01((y + 0.09) / 0.03);
    const k = s * (1 - face + face * (I.faceAmp / I.skullAmp)) * keep;
    let dx = (qx / ql) * k, dy = (qy / ql) * k, dz = (qz / ql) * k;
    // (the nose a little to one side; one ear higher and out)
    dx += noseX * Math.exp(-(x * x / 0.00012 + (y + 0.01) ** 2 / 0.0005)) * sm01((z - 0.085) / 0.015);
    const ear = (x * earS > 0 ? 1 : 0) * sm01((Math.abs(x) - 0.062) / 0.008) * Math.exp(-((y - 0.005) ** 2 / 0.0008 + (z + 0.015) ** 2 / 0.0008));
    dy += earY * ear;
    dx += earS * 0.6 * earY * ear;
    H[i * 3] += dx;
    H[i * 3 + 1] += dy;
    H[i * 3 + 2] += dz;
  }
  return H;
}

/* ------------------------------------------------------------------ the tongue (FEAT-286) */

/** The ICT head's tongue's box and the lower lip's clearance (src/files/rules/face.json ictTongue). */
export const ICT_TONGUE = FACE_RULES.ictTongue;
/**
 * The ICT head's tongue (cached on D): the source's gums and tongue are one mesh with no shape that puts the tongue out, so
 * its vertices in ICT_TONGUE's box are the tongue (m its mask, faded at the box's edges; u across, v root to tip), moved by
 * the rig's tongue (ictTongueOn); lip: the lower lip's skin vertices it is kept above, lipU the upper's it is kept under
 * (WP-PICFIX). Only what goes down with the jaw
 * (its jawOpen shape's move, a share of the lower lip's middle's: ICT_TONGUE.jaw, faded between its two) is the tongue: the
 * upper gums behind the upper teeth lie in the box too (WP-PICFIX: they went out with the tongue, 12 mm up and 25 mm forward,
 * in front of the upper lip by its corners, the thin dark marks above the corners of every tongue's picture).
 */
export function ictTongue(D, T = ICT_TONGUE) {
  if (D.tongue) return D.tongue;
  const P = D.pos, g = D.parts.find((p) => p.name === 'gums'), sk = D.parts.find((p) => p.name === 'face');
  const fin = (a, b, x) => sm01((x - a) / (b - a)), I = [], M = [], U = [], V = [], lip = [], lipU = [];
  // (each vertex's share of the jaw's move: its jawOpen shape's down over the lower lip's middle's; none: all the tongue's)
  const J = T.jaw && D.exprs && D.byName?.jawOpen !== undefined ? jawShares(D) : null;
  if (g)
    for (let i = g.s; i < g.s + g.c; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const m = (1 - fin(T.x, T.x + T.fade, Math.abs(x))) * fin(T.y0 - T.fade, T.y0, y) * (1 - fin(T.y1, T.y1 + T.fade, y)) * fin(T.z0 - T.fade, T.z0, z) * (1 - fin(T.z1, T.z1 + T.fade, z)) * (J ? fin(T.jaw[0], T.jaw[1], J[i]) : 1);
      if (m < 0.01) continue;
      I.push(i), M.push(m), U.push(clamp(x / T.x, -1, 1)), V.push(clamp((z - T.z0) / (T.z1 - T.z0)));
    }
  if (sk)
    for (let i = sk.s; i < sk.s + sk.c; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (Math.abs(x) < 0.026 && y < FC.MY - 0.0005 && y > FC.MY - 0.016 && z > 0.1) lip.push(i);
      else if (Math.abs(x) < 0.026 && y > FC.MY + 0.0005 && y < FC.MY + 0.016 && z > 0.1) lipU.push(i);
    }
  return (D.tongue = { idx: Uint32Array.from(I), m: Float32Array.from(M), u: Float32Array.from(U), v: Float32Array.from(V), lip: Uint32Array.from(lip), lipU: Uint32Array.from(lipU) });
}
/** Each vertex's share of the jaw's move (its jawOpen shape's down over the lower lip's middle's: 1 the jaw's, 0 the head's). → Float32Array D.n. */
export function jawShares(D) {
  if (D.jawShares) return D.jawShares;
  const e = D.exprs[D.byName.jawOpen], out = new Float32Array(D.n), P = D.pos, sk = D.parts.find((p) => p.name === 'face');
  for (let k = 0; k < e.idx.length; k++) out[e.idx[k]] = -e.d[k * 3 + 1];
  // (the lower lip's middle: the skin within 5 mm of the middle, under the mouth's line by up to 1.6 cm, at its front)
  let sum = 0, n = 0;
  if (sk)
    for (let i = sk.s; i < sk.s + sk.c; i++)
      if (Math.abs(P[i * 3]) < 0.005 && P[i * 3 + 1] < FC.MY - 0.0005 && P[i * 3 + 1] > FC.MY - 0.016 && P[i * 3 + 2] > 0.1) (sum += out[i]), n++;
  const ref = n && sum > 0 ? sum / n : 1;
  for (let i = 0; i < D.n; i++) out[i] /= ref;
  return (D.jawShares = out);
}
const _tq = [0, 0, 0], _td = [0, 0, 0];
/**
 * One tongue vertex's move (head-local) for a pose (T, R the face's; S its set's numbers or null): the sculpted head's
 * tongue's (its set's shape, out, up, back, lifted over the lip) as if this vertex lay ICT_TONGUE.shift from it, times
 * its mask to the power ICT_TONGUE.edge (WP-PICFIX: the faded edge moved by its mask went out through the lower lip by the
 * corners, its sheet to the mouth's floor half the tongue's, half the mouth's dark inside). → out [dx, dy, dz].
 */
export function ictTongueMove(D, j, T, R, S, out = [0, 0, 0]) {
  const t = ictTongue(D), i = t.idx[j], P = D.pos, sh = ICT_TONGUE.shift, ty = 3 + t.v[j];
  const x0 = P[i * 3], y0 = P[i * 3 + 1] - sh[0], z0 = P[i * 3 + 2] - sh[1];
  _tq[0] = x0;
  _tq[1] = y0;
  _tq[2] = z0;
  tongueShape(_tq, t.u[j], ty, S, R);
  tongueAt(_tq[0], ty, T, _td, S);
  const x = _tq[0] + _td[0], y = _tq[1] + _td[1], z = _tq[2] + _td[2], m = t.m[j] ** (ICT_TONGUE.edge ?? 1);
  out[0] = (x - x0) * m;
  out[1] = (y + tongueLift(z, T) - y0) * m;
  out[2] = (z - z0) * m;
  return out;
}
/**
 * The tongue put on the mixed mesh (p: figure-space positions, its shapes mixed): each vertex moved (ictTongueMove, in
 * the head's frame), then kept clear of the lower lip as the mesh has it (ICT_TONGUE.clear over its top where the tongue
 * is over it: it rests on the lip, never through it), and under the upper lip where it is under it (ICT_TONGUE.clear under
 * its underside, where the lips meet halfway between them: WP-PICFIX, a set's thick or curled tongue went up to 5 mm into
 * it by the corners). tD: each vertex's move (figure space), kept to take it off again.
 */
export function ictTongueOn(D, p, T, R, S, tD) {
  const t = ictTongue(D), F = SC.P.H, O = F.o, d = [0, 0, 0];
  const toH = (i, o) => {
    const x = p[i * 3] - O[0], y = p[i * 3 + 1] - O[1], z = p[i * 3 + 2] - O[2];
    o[0] = x * F.x[0] + y * F.x[1] + z * F.x[2];
    o[1] = x * F.y[0] + y * F.y[1] + z * F.y[2];
    o[2] = x * F.z[0] + y * F.z[1] + z * F.z[2];
    return o;
  };
  // (the lower lip's top as the mesh has it: by 2 mm across, its highest point and how far back and forward it reaches)
  const NB = 26, top = new Float32Array(NB).fill(-9), zA = new Float32Array(NB).fill(9), zB = new Float32Array(NB).fill(-9), h = [0, 0, 0];
  for (const i of t.lip) {
    toH(i, h);
    const b = Math.floor((h[0] + 0.026) / 0.002);
    if (b < 0 || b >= NB) continue;
    if (h[1] > top[b]) top[b] = h[1];
    zA[b] = Math.min(zA[b], h[2]);
    zB[b] = Math.max(zB[b], h[2]);
  }
  // (the upper lip's underside the same way: under it where it is over it)
  const bot = new Float32Array(NB).fill(9), uA = new Float32Array(NB).fill(9), uB = new Float32Array(NB).fill(-9);
  for (const i of t.lipU ?? []) {
    toH(i, h);
    const b = Math.floor((h[0] + 0.026) / 0.002);
    if (b < 0 || b >= NB) continue;
    if (h[1] < bot[b]) bot[b] = h[1];
    uA[b] = Math.min(uA[b], h[2]);
    uB[b] = Math.max(uB[b], h[2]);
  }
  for (let j = 0; j < t.idx.length; j++) {
    const i = t.idx[j];
    ictTongueMove(D, j, T, R, S, d);
    toH(i, h);
    h[0] += d[0];
    h[1] += d[1];
    h[2] += d[2];
    const b = Math.floor((h[0] + 0.026) / 0.002);
    if (b >= 0 && b < NB && top[b] > -9 && h[2] > zA[b] - 0.002 && h[2] < zB[b] + 0.002) h[1] = Math.max(h[1], top[b] + ICT_TONGUE.clear);
    if (b >= 0 && b < NB && bot[b] < 9 && h[2] > uA[b] - 0.002 && h[2] < uB[b] + 0.002) h[1] = Math.min(h[1], Math.max(bot[b] - ICT_TONGUE.clear, top[b] > -9 ? (top[b] + bot[b]) / 2 : -9));
    for (let k = 0; k < 3; k++) {
      const v = O[k] + F.x[k] * h[0] + F.y[k] * h[1] + F.z[k] * h[2];
      tD[j * 3 + k] = v - p[i * 3 + k];
      p[i * 3 + k] = v;
    }
  }
  return tD;
}

/* ------------------------------------------------------------------ on the figure */

/**
 * The head's frame turned by t (0 none .. 1 the head's own, sculpt.js P: Euler rx, ry), at the head's origin: the neck's
 * frame down its length goes from the head's turn to the body's (none).
 */
function frameAt(t, o = {}) {
  const rx = SC.P.rot.rx * t, ry = SC.P.rot.ry * t, cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  o.x = [cy, sx * sy, -cx * sy];
  o.y = [0, cx, sx];
  o.z = [sy, -sx * cy, cx * cy];
  return o;
}
/**
 * How much of the head's turn a vertex at head-local (y, z) keeps: all above the jaw line (the chin and the jaw's underside
 * whole with the face: FEAT-254, the chin was sheared when the turn began at a flat height through it), none a twist's
 * length down the neck.
 */
export const neckTurn = (y, z = 0) => 1 - sm01((jawLine(z) - y) / HEAD.twist);

/** The frame (head-local to bind space) of a head-local point at (y, z) down the neck (FEAT-351: operator/neckBend.js's moves). */
export const neckFrameOf = (y, z, o = {}) => frameAt(neckTurn(y, z), o);

/** Head-local positions to the figure's bind space: the head's frame (sculpt.js P.H), turned back to the body's down the neck. */
export function headToFigure(H, n, out = new Float32Array(n * 3)) {
  const O = SC.P.H.o, F = {};
  for (let i = 0; i < n; i++) {
    const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
    frameAt(neckTurn(y, z), F);
    for (let k = 0; k < 3; k++) out[i * 3 + k] = O[k] + F.x[k] * x + F.y[k] * y + F.z[k] * z;
  }
  return out;
}

/**
 * The body's outline about the neck's axis (bind space): its trunk's outer radius by height (1 cm) and angle (32 bins), -1
 * where none; keep(i): which of its vertices are the trunk's (not the arms': a shoulder's top would stand for the neck's foot).
 */
export function bodyProfile(bodyPos, { y0 = 1.36, y1 = 1.52, dy = 0.01, nA = 32, keep = null } = {}) {
  const nY = Math.round((y1 - y0) / dy) + 1, R = new Float32Array(nY * nA).fill(-1);
  for (let i = 0; i < bodyPos.length / 3; i++) {
    if (keep && !keep(i)) continue;
    const x = bodyPos[i * 3], y = bodyPos[i * 3 + 1], z = bodyPos[i * 3 + 2];
    if (y < y0 - dy / 2 || y > y1 + dy / 2 || Math.abs(x) > 0.25 || Math.abs(z) > 0.25) continue;
    const j = Math.round((y - y0) / dy), a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA) % nA;
    const r = Math.hypot(x, z);
    if (r > R[j * nA + a]) R[j * nA + a] = r;
  }
  let Lo = null;
  return { y0, dy, nY, nA, R, at(y, x, z) {
    const j = Math.round((y - y0) / dy);
    if (j < 0 || j >= nY) return -1;
    const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA) % nA;
    return R[j * nA + a];
  },
  /** (the same, smooth: between the rows and the bins' middles, a missing one left out; -1 where all are) */
  near(y, x, z) {
    return lerpGrid(R, y, x, z);
  },
  /**
   * (FEAT-495, WP-SCRIPTRUN4) smooth like near and never out of at: between the rows and the bins' middles, each the least
   * of it and its eight neighbours (the row and bin a point falls in always among them), so a fit to it stays inside the
   * body's own surface
   */
  inside(y, x, z) {
    if (!Lo) {
      Lo = new Float32Array(nY * nA).fill(-1);
      for (let j = 0; j < nY; j++)
        for (let a = 0; a < nA; a++) {
          let m = Infinity;
          for (let dj = -1; dj <= 1; dj++)
            for (let da = -1; da <= 1; da++) {
              const jj = j + dj, r = jj < 0 || jj >= nY ? -1 : R[jj * nA + (((a + da) % nA) + nA) % nA];
              if (r >= 0 && r < m) m = r;
            }
          if (m < Infinity) Lo[j * nA + a] = m;
        }
    }
    return lerpGrid(Lo, y, x, z);
  } };
  function lerpGrid(G, y, x, z) {
    const fy = (y - y0) / dy, j0 = Math.floor(fy), ty = fy - j0;
    const fa = ((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA - 0.5, a0 = Math.floor(fa), ta = fa - a0;
    let s = 0, w = 0;
    for (const [j, wy] of [[j0, 1 - ty], [j0 + 1, ty]]) {
      if (j < 0 || j >= nY) continue;
      for (const [a, wa] of [[a0, 1 - ta], [a0 + 1, ta]]) {
        const r = G[j * nA + ((a % nA) + nA) % nA];
        if (r >= 0 && wy * wa > 0) (s += r * wy * wa), (w += wy * wa);
      }
    }
    return w > 1e-6 ? s / w : -1;
  }
}
/** The body's skin's material id (operator/shader.js: 1 skin; 0 the shirt's camo, 9 the shemagh): what of it the neck covers. */
export const BODY_SKIN_ID = 1;
/** Below this (bind space, m) the neck's skin is kept inside the body's shoulders; the body's top closes just above it. */
export const NECK_FOOT = { top: 1.475, full: 1.455, inset: 0.004 };
/**
 * The neck's foot inside the body (P figure-space positions, the skin's vertices [0, skinEnd)): below NECK_FOOT.top each
 * vertex outside the body's outline at its height and angle is pulled in to it less NECK_FOOT.inset, all of the way below
 * NECK_FOOT.full: the neck comes out of the body's top, no gap and no skin over the shirt. Above the body's top (FEAT-285)
 * for HEAD.neckBlend more: the neck no wider than the body's rim (its outline HEAD.neckRim below its top, at that angle),
 * eased back to the head's own shape: the ICT neck's foot flares into the trapezius, and stood out behind the body's top
 * by up to 5 cm, a head set on a stand ("seen from behind you see it's put on the body"). Where the body goes on up as a
 * neck of its own (the bare body under clothes, operator/rig.js loadAnatAssets: to 1.56 m, FEAT-307) the neck covers it, up
 * to HEAD.coverUp above the top: no wider than it by more than HEAD.cover and not inside it (the body's neck came through
 * the head's behind and at the sides, "stitched weird"), unless the body is more than HEAD.coverMax wider there (its
 * shoulders, a collar: they cover the neck). cover: the profile of the body's skin alone (bodyProfile of its vertices of
 * BODY_SKIN_ID: a shirt's or a shemagh's collar is not covered, the neck goes down into it); none: nothing covered.
 * Over the top the neck also stands out past the rim by no more than HEAD.neckSlope of its height above it (FEAT-307: an
 * older man's neck flares more, 2.7 cm past the rim 2 cm up), and with H (head-local positions) only below the jaw line
 * (ictSkin's share of the neck: the chin's underside, 3-5 cm over the top in front, was pulled in with it).
 */
export function fitNeckToBody(P, skinEnd, prof, cover = null, H = null) {
  let moved = 0;
  const top = NECK_FOOT.top, yr = top - HEAD.neckRim;
  // (the body's outline read smooth (bodyProfile near: between its 1 cm rows and its bins' middles; FEAT-495,
  // WP-SCRIPTRUN4): read by the nearest row and bin, the neck's foot was pulled in by steps of a centimetre up and of a
  // bin round, up to 1.2 cm apart; its rim over the top read the same way)
  const rim = (y, x, z) => (prof.near ? prof.near(y, x, z) : prof.at(y, x, z));
  const rimTop = (x, z) => rim(yr, x, z);
  for (let i = 0; i < skinEnd; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (y > top) {
      if (y > top + Math.max(HEAD.neckBlend, HEAD.coverUp)) continue;
      const rr = rimTop(x, z), r = Math.hypot(x, z), lim = rr - NECK_FOOT.inset;
      let r1 = r;
      if (rr >= 0 && r > lim) {
        const h = y - top, out = Math.min((r - lim) * sm01(h / HEAD.neckBlend), HEAD.neckSlope * h);
        const t = H ? sm01((jawLine(H[i * 3 + 2]) - H[i * 3 + 1]) / HEAD.skinFade) : 1;
        r1 = r - t * (r - lim - out);
      }
      // (the body's own neck at this height covered)
      const rb = cover && y < top + HEAD.coverUp ? cover.near(y, x, z) : -1;
      if (rb >= 0 && r1 < rb + HEAD.cover && rb + HEAD.cover - r1 < HEAD.coverMax) r1 = rb + HEAD.cover;
      if (Math.abs(r1 - r) < 1e-7) continue;
      const k = r1 / r;
      P[i * 3] = x * k;
      P[i * 3 + 2] = z * k;
      moved++;
      continue;
    }
    const rb = rim(y, x, z);
    if (rb < 0) continue;
    // (the foot, hidden in the body, kept inside its own surface too (inside: as smooth, never out of at), taken in with w
    // as the rest so no step up it; its rim over the top the smooth outline still)
    const ri = prof.inside ? prof.inside(y, x, z) : -1;
    const r = Math.hypot(x, z), lim = rb - NECK_FOOT.inset, more = ri >= 0 ? Math.max(0, rb - ri) : 0;
    if (r <= lim - more) continue;
    const w = sm01((NECK_FOOT.top - y) / (NECK_FOOT.top - NECK_FOOT.full));
    // (where the body's top rounds into its cap, the neck no wider than its rim: no lip over it)
    const rr = rimTop(x, z), cap = rr < 0 ? Infinity : Math.max(lim, rr - NECK_FOOT.inset);
    const k = (Math.min(r + w * (lim - r), cap) - w * more) / r;
    P[i * 3] = x * k;
    P[i * 3 + 2] = z * k;
    moved++;
  }
  return moved;
}

/**
 * Skin weights: the head bone whole above the jaw line (H head-local positions: the chin moves with the head, FEAT-254),
 * the neck a skinFade's length down it, the chest at the neck's foot (bind space y, as the body's neck, rig.js skinWeights).
 * No H: the jaw line's flat height under the ears (the old way, by bind space y).
 */
export function ictSkin(P, n, BI, H = null) {
  const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  const y0 = SC.P.H.o[1];
  for (let i = 0; i < n; i++) {
    const y = P[i * 3 + 1];
    const below = H ? jawLine(H[i * 3 + 2]) - H[i * 3 + 1] : y0 + HEAD.jawBack - y;
    const t = sm01(below / HEAD.skinFade), wC = t * sm01((1.5 - y) / 0.06), wN = t - wC;
    const w = [['head', 1 - t], ['neck', wN], ['chest', wC]].filter((a) => a[1] > 1e-4).sort((a, b) => b[1] - a[1]);
    const s = w.reduce((a, b) => a + b[1], 0);
    w.forEach(([b, v], k) => ((SI[i * 4 + k] = BI[b]), (SW[i * 4 + k] = v / s)));
  }
  return { SI, SW };
}

/**
 * The neck's foot skinned as the body it goes into (FEAT-307): below the body's top (NECK_FOOT.top) each of the head's skin
 * vertices [0, skinEnd) takes the skin weights of the body's nearest trunk vertex (body: { pos, SI, SW, keep } of the mesh
 * he is drawn with), eased back to its own (ictSkin's) over HEAD.seamSkin above the top. ictSkin's foot was three
 * quarters the neck bone's where the body's rim is the chest's: on any body but the average man's (the bones' maps, the
 * woman's neckW 0.8, the heavy man's 1.25, a longer neck) and whenever the neck bent, the two surfaces parted or crossed at
 * the seam by 1-3 cm ("the head gets stitched weird on some agents"). Where the body goes on up round the neck (prof: its
 * trunk's bodyProfile; the bare body's own neck, the soldier's shemagh) its top at that angle stands for the top, so the
 * two move as one; the head bone's own share (headBone: above the jaw line, the chin whole with the face, FEAT-254) is
 * kept. SI, SW changed in place; → how many vertices.
 */
export function seamSkin(P, skinEnd, SI, SW, body, prof = null, headBone = -1) {
  const top = NECK_FOOT.top, band = Math.max(1e-4, HEAD.seamSkin), cell = 0.02;
  // (the top by angle: the body's highest row there, never under the shoulders' line)
  const tops = new Float32Array(prof?.nA ?? 1).fill(top);
  if (prof) for (let a = 0; a < prof.nA; a++) for (let j = prof.nY - 1; j >= 0; j--) if (prof.R[j * prof.nA + a] >= 0) {
    tops[a] = Math.max(top, prof.y0 + j * prof.dy);
    break;
  }
  const topAt = (x, z) => (prof ? tops[Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * prof.nA) % prof.nA] : top);
  const y1 = Math.max(...tops) + band;
  const B = body.pos, grid = new Map(), key = (a, b, c) => a * 1e6 + b * 1e3 + c;
  const ix = (v) => Math.floor(v / cell) + 400;
  for (let j = 0; j < B.length / 3; j++) {
    const y = B[j * 3 + 1];
    if (y < 1.3 || y > y1 + 0.04 || (body.keep && !body.keep(j))) continue;
    const k = key(ix(B[j * 3]), ix(y), ix(B[j * 3 + 2]));
    const c = grid.get(k);
    c ? c.push(j) : grid.set(k, [j]);
  }
  if (!grid.size) return 0;
  const w = new Map();
  let moved = 0;
  for (let i = 0; i < skinEnd; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (y >= y1) continue;
    // (the nearest trunk vertex: the cells round it, ring by ring)
    let best = -1, bd = Infinity;
    const cx = ix(x), cy = ix(y), cz = ix(z);
    for (let r = 1; r <= 4 && best < 0; r++)
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++)
            for (const j of grid.get(key(cx + a, cy + b, cz + c)) ?? []) {
              const d = (B[j * 3] - x) ** 2 + (B[j * 3 + 1] - y) ** 2 + (B[j * 3 + 2] - z) ** 2;
              if (d < bd) (bd = d), (best = j);
            }
    if (best < 0) continue;
    let own = 0;
    for (let k = 0; k < 4; k++) if (SI[i * 4 + k] === headBone) own += SW[i * 4 + k];
    // (FEAT-291: at the sides and behind only a share as the chin's, near whole, kept (head.seamKeep): a head's 0.1-0.4 down
    // the side of his neck, 3 cm under the jaw line, kept where the bare body's own neck has none, and the two parted 1.4 cm
    // as he turned; in front (past head.seamKeepFront, over head.seamKeepFrontFade) all of it: the throat under the chin,
    // his kerchief's knot skinned to it)
    const wf = 1 - sm01((z - HEAD.seamKeepFront) / Math.max(1e-4, HEAD.seamKeepFrontFade));
    own += wf * (sm01((own - HEAD.seamKeep) / Math.max(1e-4, HEAD.seamKeepFade)) - own);
    const b = (1 - sm01((y - topAt(x, z)) / band)) * (1 - own);
    if (b <= 0) continue;
    w.clear();
    for (let k = 0; k < 4; k++) {
      const bv = body.SW[best * 4 + k] * b, hv = SW[i * 4 + k] * (1 - b);
      if (bv > 0) w.set(body.SI[best * 4 + k], (w.get(body.SI[best * 4 + k]) ?? 0) + bv);
      if (hv > 0) w.set(SI[i * 4 + k], (w.get(SI[i * 4 + k]) ?? 0) + hv);
    }
    const E = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = E.reduce((a, e) => a + e[1], 0);
    for (let k = 0; k < 4; k++) (SI[i * 4 + k] = E[k]?.[0] ?? 0), (SW[i * 4 + k] = E[k] ? E[k][1] / sum : 0);
    moved++;
  }
  return moved;
}

/** The ICT head's inside occluded by depth (FEAT-286; face.json mouthLight.ictAO). */
export const ICT_MOUTH_AO = FACE_RULES.mouthLight.ictAO;
/** The occlusion of the ICT head's inside at head-local depth z (its mouth, gums and tongue; × teethK the teeth's, at most 1). */
export const ictMouthAO = (z, teeth = false, A = ICT_MOUTH_AO) => Math.min(1, (A.back + (A.front - A.back) * sm01((z - A.z0) / (A.z1 - A.z0))) * (teeth ? A.teethK : 1));
/**
 * The per-vertex ids, uvs and occlusion (shader.js): skin (its uv.x 1: a head with eyes of its own, none painted), the
 * mouth's inside (its occlusion by depth, ictMouthAO: FEAT-286, it was 0.35 all over, black), the tongue (ictTongue: aUV
 * u, 3 + v as the sculpted head's, shaded as a tongue in its set's colour), teeth on the painted strip's slots, eyeballs
 * (their uv from the eye's middle, the back of the ball off the iris), lashes (hair).
 */
export function ictAttributes(D, H) {
  const n = D.n, id = new Float32Array(n), uv = new Float32Array(n * 2), ao = new Float32Array(n);
  for (const p of D.parts) {
    const inside = p.name === 'mouth' || p.name === 'gums' || p.name === 'teeth';
    for (let i = p.s; i < p.s + p.c; i++) {
      id[i] = p.id;
      ao[i] = inside ? ictMouthAO(H[i * 3 + 2], p.name === 'teeth') : p.ao;
      if (p.id === 1) uv[i * 2] = 1;
      else if (p.id === 19) uv[i * 2 + 1] = 1;
      else if (p.id === 23) {
        const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
        const front = z > 0.0765; // (faceRig.js FC.E's z: the eyeball's middle)
        uv[i * 2] = front ? (Math.abs(x) - 0.031) / 0.0122 : 3;
        uv[i * 2 + 1] = front ? (y - 0.017) / 0.0122 : 3;
      }
    }
  }
  // (FEAT-376, WP-TEETH3: a molar a band past the strip's end, its slot's shade but not its missing or gold: the strip's slot 0 and 9
  // a premolar's; a missing one darkened only that tooth, not the three molars behind it too)
  D.teeth.forEach((t, q) => {
    const j = q % 16, past = j < 3 || j > 12 ? (t.slot >= 5 ? 1 : -1) : 0;
    for (let i = t.s; i < t.s + t.c; i++) (uv[i * 2] = t.row), (uv[i * 2 + 1] = (t.slot + past - 5 + 0.5) / 4.5);
  });
  const T = ictTongue(D);
  // (every vertex the tongue moves by at least ICT_TONGUE.shade of its move drawn as the tongue: at 0.5 its faded edge, drawn as the
  // mouth's dark inside, went out over the lower lip beside a long tongue, the dog's dark marks; WP-DESIGNTHUMBS4)
  const shade = ICT_TONGUE.shade ?? 0.5;
  for (let j = 0; j < T.idx.length; j++) if (T.m[j] > shade) (uv[T.idx[j] * 2] = T.u[j]), (uv[T.idx[j] * 2 + 1] = 3 + T.v[j]);
  return { id, uv, ao };
}

/** (FEAT-373, WP-LIPS3) The lips' outline on the ICT head: src/files/rules/face.json ictLips.outline. */
export const ICT_LIP_OUTLINE = FACE_RULES.ictLips.outline;
/**
 * The lips' own outline traced on the ICT head's mesh (FEAT-373, WP-LIPS3): each vertex's loops past the lips' border
 * (Float32Array D.n; < 0 on the lips, > 0 off them, O.far where the loops never reach: the eyes, teeth, lashes), kept on D.
 * Its lips are concentric loops round the mouth: loop 0 the skin's vertices on the mouth part, each next loop the skin's
 * neighbours of the one before (by its edges, over the face and the head and neck only). The border's loop: O.upper on the
 * upper lip, O.lower on the lower (blended across the mouth's line, faceRig.js FC.MY, MC, MK, within O.side). The mouth
 * part's own vertices on the lips' side (its triangles with the skin's ring 0 stay the lips'). Baked by ictRest into aG.y;
 * the shader's mask from it ictLipOf (garment.js skinSurf, render/tslFace.js faceSurface).
 */
export function ictLipLoops(D, O = ICT_LIP_OUTLINE) {
  if (D.lipLoops && D.lipLoopsOf === O) return D.lipLoops;
  const n = D.n, P = D.pos, I = D.idx, end = skinEndOf(D);
  const M = D.parts.find((p) => p.name === 'mouth');
  const ring = new Int32Array(n).fill(-1);
  // (the skin's edges: a vertex's skin neighbours, as a CSR list)
  const deg = new Uint32Array(n + 1);
  const edge = (fn) => {
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[t + e], b = I[t + ((e + 1) % 3)];
        fn(a, b);
        fn(b, a);
      }
  };
  edge((a) => deg[a + 1]++);
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
  const nb = new Uint32Array(deg[n]), fill = deg.slice(0, n);
  edge((a, b) => (nb[fill[a]++] = b));
  const inMouth = (j) => M && j >= M.s && j < M.s + M.c;
  const queue = [];
  for (let i = 0; i < end; i++)
    for (let k = deg[i]; k < deg[i + 1]; k++)
      if (inMouth(nb[k])) {
        ring[i] = 0;
        queue.push(i);
        break;
      }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    for (let k = deg[i]; k < deg[i + 1]; k++) {
      const j = nb[k];
      if (j < end && ring[j] < 0) (ring[j] = ring[i] + 1), queue.push(j);
    }
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1];
    const u = sm01((y - (FC.MY - FC.MC * (1 - Math.cos(FC.MK * x))) + O.side) / (2 * O.side));
    const b = O.lower + (O.upper - O.lower) * u;
    out[i] = ring[i] >= 0 ? ring[i] - b : inMouth(i) ? -O.lower : O.far;
  }
  D.lipLoopsOf = O;
  return (D.lipLoops = out);
}
/** The lips' mask from a vertex's loops past their border v (ictLipLoops): 1 on the lips, 0 off them, soft at the border (the shader's, in JS). */
export const ictLipOf = (v, O = ICT_LIP_OUTLINE) => 1 - sm01((v + O.soft) / (2 * O.soft));

/** The skin's end (the face and the back of the head and neck: the vertices the neck's fit and the sliders' fields move). */
export const skinEndOf = (D) => {
  const h = D.parts.find((p) => p.name === 'headNeck');
  return h.s + h.c;
};

/** The expression deltas in the figure's space (the head's frame), once per data. */
function figureDeltas(D) {
  if (D.fig) return D.fig;
  const F = SC.P.H, rot = (d, o, out) => {
    for (let j = 0; j < d.length; j += 3) for (let k = 0; k < 3; k++) out[j + k] = F.x[k] * d[j] + F.y[k] * d[j + 1] + F.z[k] * d[j + 2];
    return out;
  };
  return (D.fig = D.exprs.map((e) => ({ idx: e.idx, d: rot(e.d, 0, new Float32Array(e.d.length)), nIdx: e.nIdx, nd: rot(e.nd, 0, new Float32Array(e.nd.length)) })));
}

/** What the head is built from for a face: its sliders, the woman's, its head preset and whether that is read yet. */
export const ictFaceKey = (face, ctx = {}) => JSON.stringify([face ?? null, !!ctx.woman, face?.head ? headPresetReady(face.head) : 0, irregularOf(ctx), ictShapeKey(face, ctx), movesKey(teethMovesOf(face, ctx))]);

/** The ICT head's aG.x (a head, 2.5..3.5; above 3.1 the ICT's: faceRig.js FACE_VERT fIct). */
export const ICT_AG = 3.25;
/** The parts the near rung's still copy leaves out (the mouth shut at rest: its inside, gums and teeth unseen). */
export const ICT_NEAR_OUT = ['mouth', 'gums', 'teeth'];
/** The triangles of D's index whose corners are all outside the named parts (Uint32Array). */
export function ictIndexWithout(D, names) {
  const out = new Uint8Array(D.n);
  for (const p of D.parts) if (names.includes(p.name)) out.fill(1, p.s, p.s + p.c);
  const I = D.idx, keep = [];
  for (let t = 0; t < I.length; t += 3) if (!out[I[t]] && !out[I[t + 1]] && !out[I[t + 2]]) keep.push(I[t], I[t + 1], I[t + 2]);
  return Uint32Array.from(keep);
}

/**
 * The head built at rest for a face on a body, shared (FEAT-248: every figure's head): one per identity and body, kept
 * while some figure wears it (ictRest acquires, release lets go). → { key, P0, N0 (rest positions and normals), geometry
 * (the whole head at rest), near (the same attributes, the near rung's index: ICT_NEAR_OUT left out), users, moved }.
 */
const RESTS = new Map();
const BODY_IDS = new WeakMap();
let BODY_N = 0;
export const ictRests = () => RESTS;
/**
 * (WP-SCULPTCACHE2, FEAT-453) The rest head's build on his body kept in this browser between opens (operator/figureCache.js,
 * builder 'ict': this file and all it imports): the neck fitted, the normals, the curvature and thinness (skinA6.js bakeSkin,
 * most of the time), the seam's shading and the skin weights, as arrays. Its inputs: the head shaped for his face (H: his
 * identity, sliders, preset, mascara, asymmetry, teeth all in it), the head's data, his body's arrays and which of them are
 * his trunk, the bones' indices and the head's numbers as tuned now (HEAD, NECK_FOOT).
 */
defineBuilder('ict', { v: 1, sources: ['operator/ictHead.js'] });
const ICT_DATA_IN = new WeakMap();
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The inputs' hash of a rest head's build (after its shape H), or null (not kept: the cache off, its inputs not hashable). */
export function ictRestIn(D, H, { BI, bodyPos = null, bodyKeep = null, bodySkin = null } = {}) {
  try {
    if (!ICT_DATA_IN.has(D)) ICT_DATA_IN.set(D, inputHash([D.pos, D.idx], describe([D.n, D.parts, D.teeth])));
    const nB = bodyPos ? bodyPos.length / 3 : 0;
    const keep = bodyPos && bodyKeep ? new Uint8Array(nB) : null;
    if (keep) for (let i = 0; i < nB; i++) keep[i] = bodyKeep(i) ? 1 : 0;
    const sk = bodySkin ? Object.keys(bodySkin).sort() : [];
    return inputHash([H, bodyPos, keep, ...sk.map((k) => (ArrayBuffer.isView(bodySkin[k]) ? bodySkin[k] : null))], describe([ICT_DATA_IN.get(D), BI, HEAD, NECK_FOOT, sk, sk.map((k) => (ArrayBuffer.isView(bodySkin[k]) ? 0 : bodySkin[k]))]));
  } catch {
    return null;
  }
}
export function ictRest(D, { BI, bodyPos = null, bodyKeep = null, bodySkin = null, face = null, ctx = {} } = {}) {
  const c = ictCoeffs(D, face, ctx);
  let bid = 0;
  if (bodyPos) {
    if (!BODY_IDS.has(bodyPos)) BODY_IDS.set(bodyPos, ++BODY_N);
    bid = BODY_IDS.get(bodyPos);
  }
  const vr = irregularOf(ctx);
  // (FEAT-349: his face's region moves, sim/headShape.js, in the key: their values, his age's sagging and his seed's asymmetry)
  // (FEAT-350: his mascara, the lash cards fuller: sim/faceMakeup.js lashKey)
  // (FEAT-376: his teeth turned, shifted, uneven, missing: sim/teethVary.js, his teeth set's, his seed's and his own)
  const tm = teethMovesOf(face, ctx), tk = movesKey(tm);
  const key = bid + ':' + vr + ':' + Array.from(c, (v) => v.toFixed(4)).join(',') + ':' + ictShapeKey(face, ctx) + ':' + lashKey(face) + ':' + tk;
  let R = RESTS.get(key);
  if (!R) {
    const n = D.n, H = ictShape(D, c);
    // (FEAT-291: the neck below the jaw the default head's, the body's fit tuned on it)
    if (bodyPos) ictNeckToDefault(D, H, c, ctx);
    ictHeadShape(D, H, face, ctx);
    // (FEAT-350: mascara: the lash cards wider and a little longer, src/files/rules/makeup.json mascara)
    const mk = mascaraOf(face), lc = mk > 0 ? D.parts.find((p) => p.name === 'lashCards') : null;
    if (lc) lashThicken(H, lc.s, lc.c, LASH.segs, MAKEUP.mascara.widen * mk, MAKEUP.mascara.lengthen * mk);
    if (vr) ictIrregular(D, H, vr);
    if (tk) applyToothMoves(D, H, tm);
    // (WP-SCULPTCACHE2: the rest of it as an earlier open built it for these inputs, else built and kept)
    const t0 = nowMs();
    const inH = cacheSlot('ict', 'x') ? ictRestIn(D, H, { BI, bodyPos, bodyKeep, bodySkin }) : null;
    const slot = inH ? cacheSlot('ict', inH) : null;
    const hit = slot ? takeCached(slot, inH) : null;
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(D.idx, 1));
    const A = ictAttributes(D, D.pos);
    let P, moved, seamShaded, seam, SI, SW;
    if (hit) {
      ({ P, moved, seamShaded, seam, SI, SW } = hit);
      A.ao = hit.ao;
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('aRest', new THREE.BufferAttribute(P, 3));
      g.setAttribute('aId', new THREE.BufferAttribute(A.id, 1));
      g.setAttribute('aUV', new THREE.BufferAttribute(A.uv, 2));
      g.setAttribute('aAO', new THREE.BufferAttribute(A.ao, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(hit.N, 3));
      g.setAttribute('aCurv', new THREE.BufferAttribute(hit.curv, 2));
      loadStat('ictKept', nowMs() - t0);
    } else {
      P = headToFigure(H, n);
      // (the body's own skin above its shoulders, to cover: FEAT-307, the bare body under clothes has a neck of its own)
      const id = bodySkin?.id, y1 = NECK_FOOT.top + HEAD.coverUp + 0.01;
      const cover = bodyPos && id ? bodyProfile(bodyPos, { keep: (i) => (!bodyKeep || bodyKeep(i)) && Math.round(id[i]) === BODY_SKIN_ID, y1 }) : null;
      const trunkProf = bodyPos ? bodyProfile(bodyPos, { keep: bodyKeep, y1 }) : null;
      moved = bodyPos ? fitNeckToBody(P, skinEndOf(D), trunkProf, cover, H) : 0;
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      // (its place at rest, for the skin's painting: the lips' colour, the brows, the wrinkles stay on the skin as the shapes
      // move it, FEAT-287, FEAT-288; shader.js vObj; his own copy's positions move, these do not)
      g.setAttribute('aRest', new THREE.BufferAttribute(P, 3));
      g.setAttribute('aId', new THREE.BufferAttribute(A.id, 1));
      g.setAttribute('aUV', new THREE.BufferAttribute(A.uv, 2));
      g.setAttribute('aAO', new THREE.BufferAttribute(A.ao, 1));
      g.computeVertexNormals();
      // (FEAT-341, AAA A6: each vertex's curvature, 1/m, for the pre-integrated diffuse, and its thinness for the light
      // through the ears and nostrils (WP-SKIN7): operator/skinA6.js bakeSkin)
      g.setAttribute('aCurv', new THREE.BufferAttribute(bakeSkin(P, g.getAttribute('normal').array, D.idx, A.id), 2));
      // (WP-SKIN8: the chest's seam: the neck's foot eased to the body's skin it goes into, its normals, curvature, thinness and
      // occlusion, so the skin's light is one across the join: operator/skinSeam.js)
      seamShaded = bodyPos && bodySkin?.N ? seamShade(P, g.getAttribute('normal').array, g.getAttribute('aCurv').array, A.ao, skinEndOf(D), { pos: bodyPos, keep: bodyKeep, ...bodySkin }, { top: NECK_FOOT.top, prof: trunkProf, skinId: BODY_SKIN_ID }) : 0;
      ({ SI, SW } = ictSkin(P, n, BI, H));
      // (the neck's foot skinned as the body it goes into: FEAT-307)
      seam = bodyPos && bodySkin ? seamSkin(P, skinEndOf(D), SI, SW, { pos: bodyPos, keep: bodyKeep, ...bodySkin }, trunkProf, BI.head) : 0;
      loadStat('ict', nowMs() - t0);
      if (slot) keepCached(slot, inH, { P, N: g.getAttribute('normal').array, curv: g.getAttribute('aCurv').array, ao: A.ao, SI, SW, moved, seamShaded, seam });
    }
    const G = new Float32Array(n * 2);
    // (aG.x 3.25: a head (3) that is the ICT's (faceRig.js fIct: the sculpt's face fields left out, its shapes move it);
    // aG.y the lips' outline traced on its mesh, each vertex's loops past their border: FEAT-373 WP-LIPS3, ictLipLoops)
    const LL = ictLipLoops(D);
    for (let i = 0; i < n; i++) (G[i * 2] = ICT_AG), (G[i * 2 + 1] = LL[i]);
    g.setAttribute('aG', new THREE.BufferAttribute(G, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    g.computeBoundingSphere();
    const near = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(g.attributes)) near.setAttribute(k, v);
    near.setIndex(new THREE.BufferAttribute((D.nearIdx ??= ictIndexWithout(D, ICT_NEAR_OUT)), 1));
    near.boundingSphere = g.boundingSphere;
    // (inH: what the hair grown on it is kept under, operator/hairGroom.js; WP-SCULPTCACHE2)
    R = { key, c, H, P0: P, N0: g.getAttribute('normal').array, geometry: g, near, users: 0, moved, seam, seamShaded, inH, kept: !!hit };
    RESTS.set(key, R);
  }
  R.users++;
  return R;
}
/** A figure lets go of a rest head; nobody wearing it: freed (its geometries disposed, and the hair fitted to it). */
export function ictRelease(R) {
  if (!R || --R.users > 0) return;
  RESTS.delete(R.key);
  R.near.dispose();
  R.sub?.dispose(); // (WP-DISPLACE: its refined copy, ictSubdivRest)
  R.sub = null;
  R.geometry.dispose();
  for (const g of R.fitted?.values() ?? []) disposeFitted(g);
  R.fitted = null;
  // (the hair grown on it, FEAT-289: operator/hairGroom.js strandsOnIct, ictBeard)
  for (const g of R.hairOwn ?? []) g.dispose();
  R.hairOwn = R.hairStrands = R.hairBeard = R.hairOwnAttrs = null;
}

/* ------------------------------------------------------------------ the close head refined (WP-DISPLACE, FEAT-494) */

/** The parts refined: the skin (face, head and neck) and the surfaces joined to it (the mouth's inside, the eye sockets): one manifold, its only boundary the neck's foot. */
export const ICT_SUBDIV_PARTS = ['face', 'headNeck', 'mouth', 'socketL', 'socketR'];
/**
 * The butterfly's stencils on the head's data (operator/headSubdiv.js), once per data (kept on D): the triangles of
 * ICT_SUBDIV_PARTS split in four, the rest (gums, teeth, eyeballs, lashes, lash cards) as they are. The original vertices
 * keep their indices (the first D.n); the new ones follow. → S (its ms: S.ms).
 */
export function ictSubdiv(D) {
  if (D.subdiv) return D.subdiv;
  const t0 = nowMs(), inP = new Uint8Array(D.n);
  for (const p of D.parts) if (ICT_SUBDIV_PARTS.includes(p.name)) inP.fill(1, p.s, p.s + p.c);
  const I = D.idx;
  const S = butterflyStencils(I, D.n, (t) => inP[I[t * 3]] && inP[I[t * 3 + 1]] && inP[I[t * 3 + 2]]);
  S.ms = nowMs() - t0;
  loadStat('ictSubdiv', S.ms);
  return (D.subdiv = S);
}
/**
 * Expression e's deltas (the figure's frame, figureDeltas) on the refined mesh's new vertices, made the first time it is
 * mixed and kept on the data's stencils (S.dz[e]; all 55: ~0.8 s and 20 MB, so only those a face uses): positions by the
 * stencils, normals half each end's. IctHead.mix adds them with the originals' (the refined shape exactly: the scheme is
 * linear), so a talking face costs its moved vertices, not a propagation. S.dzMs the time spent on them so far.
 */
export function ictSubdivDelta(D, e) {
  const S = ictSubdiv(D), Z = (S.dz ??= new Array(D.exprs.length).fill(null));
  if (Z[e]) return Z[e];
  const t0 = nowMs(), x = figureDeltas(D)[e];
  const p = refinedDeltas(S, x.idx, x.d, 'stencil'), q = refinedDeltas(S, x.nIdx, x.nd, 'mid');
  S.dzMs = (S.dzMs ?? 0) + nowMs() - t0;
  return (Z[e] = { idx: p.idx, d: p.d, nIdx: q.idx, nd: q.d });
}
/** A rest head's refined geometry (every attribute through the stencils: operator/headSubdiv.js refinedGeometry), shared by the figures wearing it refined; freed with it. */
export function ictSubdivRest(R, D) {
  return (R.sub ??= refinedGeometry(ictSubdiv(D), R.geometry));
}

/* ------------------------------------------------------------------ the hair on it (FEAT-254) */

/**
 * The skull's radius about the head's middle by direction (figure space): bins of azimuth (nA) and elevation (nE), each
 * the furthest of P's vertices keep(i) says are the head's skin; -1 where none. → Float32Array nA·nE.
 */
export function radialMap(P, keep, C, nA = SKULL.nA, nE = SKULL.nE) {
  const R = new Float32Array(nA * nE).fill(-1);
  for (let i = 0; i < P.length / 3; i++) {
    if (keep && !keep(i)) continue;
    const x = P[i * 3] - C[0], y = P[i * 3 + 1] - C[1], z = P[i * 3 + 2] - C[2], r = Math.hypot(x, y, z);
    if (r < 1e-4 || r > SKULL.reach) continue;
    const b = binOf(x, y, z, r, nA, nE);
    if (r > R[b]) R[b] = r;
  }
  return R;
}
function binOf(x, y, z, r, nA, nE) {
  const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA) % nA;
  const e = Math.min(nE - 1, Math.floor(((Math.asin(Math.max(-1, Math.min(1, y / r))) / Math.PI) + 0.5) * nE));
  return e * nA + a;
}
/** The lash cards' numbers (human.rig.json tuning, group lash: ictLashes). */
export const LASH = tuned('human#human', { upper: 64, lower: 16, upperLen: 0.0095, lowerLen: 0.005, width: 0.0003, lowerWidth: 0.00016, segs: 3, curl: 0.9, forward: 0.62, jitter: 0.35, reach: 0.024, lift: 0.0003, band: 0.0005, arc: 0.12, strip: 0 }, { group: 'lash' });
/** The fit's numbers (human.rig.json tuning, group skull): bins, how far it reaches, how much a step may move, the blur. */
export const SKULL = tuned('human#human', { nA: 48, nE: 24, reach: 0.3, max: 0.03, blur: 2 }, { group: 'skull' });
/**
 * The warp from the sculpted head's skull to the ICT head's (FEAT-254: the hair's shells and cards, his brows and beard,
 * grown on the sculpted head, moved onto this one): per direction the difference of the two skulls' radii, holes filled
 * and blurred (SKULL.blur passes), at most SKULL.max. srcP the sculpted face's bind positions, srcKeep its skin
 * vertices; R a rest head (ictRest). → { C, nA, nE, d }.
 */
export function skullWarp(srcP, srcKeep, R, D = ictHeadReady()) {
  const C = SC.P.H.o, { nA, nE } = SKULL;
  const ict = new Set(['face', 'headNeck']), ranges = (D?.parts ?? []).filter((p) => ict.has(p.name));
  const a = radialMap(srcP, srcKeep, C), b = radialMap(R.P0, (i) => ranges.some((p) => i >= p.s && i < p.s + p.c), C);
  let d = new Float32Array(nA * nE), has = new Uint8Array(nA * nE);
  for (let i = 0; i < d.length; i++) if (a[i] > 0 && b[i] > 0) (d[i] = Math.max(-SKULL.max, Math.min(SKULL.max, b[i] - a[i]))), (has[i] = 1);
  // (holes filled from their neighbours, then blurred: a smooth warp, the ears' and nose's own differences spread thin)
  for (let pass = 0; pass < nA; pass++) {
    let left = 0;
    const nd = d.slice(), nh = has.slice();
    for (let e = 0; e < nE; e++)
      for (let k = 0; k < nA; k++) {
        const i = e * nA + k;
        if (has[i]) continue;
        let s = 0, n = 0;
        for (const [de, dk] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const ee = e + de;
          if (ee < 0 || ee >= nE) continue;
          const j = ee * nA + ((k + dk + nA) % nA);
          if (has[j]) (s += d[j]), n++;
        }
        if (n) (nd[i] = s / n), (nh[i] = 1);
        else left++;
      }
    d = nd;
    has = nh;
    if (!left) break;
  }
  for (let pass = 0; pass < SKULL.blur; pass++) {
    const nd = d.slice();
    for (let e = 0; e < nE; e++)
      for (let k = 0; k < nA; k++) {
        let s = 0, n = 0;
        for (let de = -1; de <= 1; de++)
          for (let dk = -1; dk <= 1; dk++) {
            const ee = e + de;
            if (ee < 0 || ee >= nE) continue;
            s += d[ee * nA + ((k + dk + nA) % nA)];
            n++;
          }
        nd[e * nA + k] = s / n;
      }
    d = nd;
  }
  return { C, nA, nE, d };
}
/** Positions (figure space) moved along their direction from the head's middle by the warp's radius difference there (bilinear). → a new Float32Array. */
export function warpPositions(P, W) {
  const out = new Float32Array(P.length), { C, nA, nE, d } = W;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i] - C[0], y = P[i + 1] - C[1], z = P[i + 2] - C[2], r = Math.hypot(x, y, z);
    let k = 1;
    if (r > 1e-4) {
      const fa = ((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA - 0.5, fe = Math.max(0, Math.min(nE - 1.001, (Math.asin(Math.max(-1, Math.min(1, y / r))) / Math.PI + 0.5) * nE - 0.5));
      const a0 = Math.floor(fa), ta = fa - a0, e0 = Math.floor(fe), te = fe - e0;
      const A0 = (a0 + nA) % nA, A1 = (a0 + 1 + nA) % nA, E1 = Math.min(nE - 1, e0 + 1);
      const v = (d[e0 * nA + A0] * (1 - ta) + d[e0 * nA + A1] * ta) * (1 - te) + (d[E1 * nA + A0] * (1 - ta) + d[E1 * nA + A1] * ta) * te;
      k = (r + v) / r;
    }
    out[i] = C[0] + x * k;
    out[i + 1] = C[1] + y * k;
    out[i + 2] = C[2] + z * k;
  }
  return out;
}
/**
 * A hair geometry (hairGroom.js: shells, cards) fitted to a rest head: the same attributes but its positions warped
 * (skullWarp from the sculpted face it grew on); kept with the rest head (freed with it). src its geometry, face the
 * sculpted face's geometry it grew on.
 */
export function fittedHair(src, face, R) {
  R.fitted ??= new Map();
  const had = R.fitted.get(src);
  if (had) return had;
  const keep = (() => {
    const id = face.getAttribute('aId')?.array;
    return id ? (i) => id[i] < 19.5 || id[i] > 23.5 : null;
  })();
  const W = (R.warps ??= new WeakMap()).get(face) ?? skullWarp(face.getAttribute('position').array, keep, R);
  R.warps.set(face, W);
  const g = src.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(src.attributes)) g.setAttribute(k, k === 'position' ? new THREE.BufferAttribute(warpPositions(v.array, W), v.itemSize, v.normalized) : v);
  g.setIndex(src.index);
  Object.assign(g.userData, src.userData, { fittedFrom: src });
  g.boundingSphere = src.boundingSphere?.clone() ?? null;
  if (src.isInstancedBufferGeometry) g.instanceCount = src.instanceCount;
  g.setDrawRange(src.drawRange.start, src.drawRange.count);
  R.fitted.set(src, g);
  return g;
}
/** (ictRelease's) a fitted hair geometry freed: only its own positions (the rest of its attributes are its source's). */
function disposeFitted(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g.setIndex(null);
  g.dispose();
}

/**
 * The head on one figure, his own (the close rung: its expressions mixed into his own copy of the positions and normals;
 * the rest of its attributes the shared rest head's). new IctHead(D, { BI (rig.js bone indices), bodyPos (his body's bind
 * positions: the neck's fit), bodyKeep, bodySkin ({ SI, SW, id }: his body's skin weights, the neck's foot skinned as them,
 * and its material ids, its own neck covered: FEAT-307), face, ctx }) → .geometry (position, normal own; aId, aUV, aAO,
 * aG, skinIndex, skinWeight, index shared), .rest (ictRest's); setFace(face, ctx) the identity again; pose(F) the expression shapes mixed
 * in (→ whether anything changed); weights the last mix; dispose() his own freed, the rest let go.
 */
export class IctHead {
  constructor(D, { BI, bodyPos = null, bodyKeep = null, bodySkin = null, face = null, ctx = {}, subdiv = 0 } = {}) {
    this.D = D;
    // (WP-DISPLACE: 1 his copy refined once, operator/headSubdiv.js: the tier's figureLadder.subdiv at the close rung; 0 the mesh as it is)
    this.subdiv = subdiv > 0 ? 1 : 0;
    this.BI = BI;
    this.bodyPos = bodyPos;
    this.bodyKeep = bodyKeep;
    this.bodySkin = bodySkin;
    this.skinEnd = skinEndOf(D);
    this.weights = new Float32Array(D.exprs.length);
    this.next = new Float32Array(D.exprs.length);
    // (WP-FACEFOLDS: the face's action units per side from his shapes as mixed, faceWrinkles.js foldAUs; rig.js updateFace makes the wrinkles' uWrk of them)
    this.aus = new Float32Array(14);
    this.mixes = 0;
    this.dz = figureDeltas(D);
    this.geometry = new THREE.BufferGeometry();
    this.build(face, ctx);
  }
  /** The identity for a face: the shared rest head for it (built once: the neutral by the modes, to the figure, the neck's foot fitted, normals, skin weights), his own positions and normals from it. */
  build(face, ctx = {}) {
    const old = this.rest;
    const R = (this.rest = ictRest(this.D, { BI: this.BI, bodyPos: this.bodyPos, bodyKeep: this.bodyKeep, bodySkin: this.bodySkin, face, ctx }));
    ictRelease(old);
    const g = this.geometry;
    this.c = R.c;
    this.H = R.H;
    this.P0 = R.P0;
    this.N0 = R.N0;
    this.moved = R.moved;
    // (WP-DISPLACE: refined, every attribute from the rest head's refined copy; his originals still the first D.n, so all that
    // moves them (the shapes, the neck's correctives, the skin as cloth, a swelling, the tongue) works as before: refine())
    const src = this.subdiv ? ictSubdivRest(R, this.D) : R.geometry;
    this.S = this.subdiv ? ictSubdiv(this.D) : null;
    this.dzs = this.subdiv ? (this.S.dz ??= new Array(this.D.exprs.length).fill(null)) : null;
    for (const [k, v] of Object.entries(src.attributes)) {
      if (k === 'position' || k === 'normal') {
        const A = g.getAttribute(k);
        if (A && A.array.length === v.array.length) A.array.set(v.array);
        else g.setAttribute(k, new THREE.BufferAttribute(v.array.slice(), 3));
        g.getAttribute(k).needsUpdate = true;
      } else g.setAttribute(k, v);
    }
    // (FEAT-337: his own parts MakeHuman's stand for left out of his own copy: setHide)
    g.setIndex(this.hide?.length ? this.hiddenIndex() : src.index);
    g.boundingSphere = src.boundingSphere;
    this.count = src.getAttribute('position').count;
    if (this.S) {
      const e = this.S.regionEnd * 3;
      this.refP = R.P0.slice(0, e);
      this.refN = R.N0.slice(0, e);
      this.subN0 = src.getAttribute('normal').array;
      this.refVer = [-1, -1];
      this.refines = 0;
    }
    this.weights.fill(0);
    this.mixes = 0;
    // (his tongue at rest in the new copy: nothing of its last move to take off)
    this.tongueOn = false;
    this.tD?.fill(0);
    this.faceKey = ictFaceKey(face, ctx);
    // (FEAT-351: the neck's correctives made again for the new rest, operator/neckBend.js; rig.js makes them)
    this.neckBend = null;
    // (FEAT-476: a mark's swelling made again on the new rest, operator/faceMarksFig.js faceSwellStep)
    this.swell = null;
    return this;
  }
  /**
   * (FEAT-337, WP-HEADID) his own copy without some of the head's own parts ('eyes' its eyeballs, 'teeth'): MakeHuman's drawn
   * in their place on his looks (operator/mhEyesTeeth.js wearMhEyesTeeth). Only his own copy's index (the rest head and the
   * near rung's shared copy keep theirs); their vertices stay (the shapes, MakeHuman's anchors). → this.
   */
  setHide(hide = []) {
    const h = [...new Set(hide)].filter((k) => k === 'eyes' || k === 'teeth').sort();
    if (h.join() === (this.hide ?? []).join()) return this;
    this.hide = h;
    if (this.rest) this.geometry.setIndex(h.length ? this.hiddenIndex() : this.S ? this.rest.sub.index : this.rest.geometry.index);
    return this;
  }
  /** The head's index without the hidden parts (one per data and set of parts, shared by the figures hiding them). */
  hiddenIndex() {
    const k = this.hide.join() + (this.S ? ':sub' : ''), C = (this.D.hiddenIdx ??= new Map());
    if (!C.has(k)) C.set(k, new THREE.BufferAttribute(this.S ? ictHide({ ...this.D, idx: this.S.index }, this.hide).idx : ictHide(this.D, this.hide).idx, 1));
    return C.get(k);
  }
  /** His face's sliders again (rebuilt only when they changed, or his head preset has been read since). */
  setFace(face, ctx = {}) {
    if (ictFaceKey(face, ctx) !== this.faceKey) this.build(face, ctx);
    return this;
  }
  /** His own copy freed (only its own position and normal: the shared attributes stay the rest head's), the rest head let go. */
  dispose() {
    const g = this.geometry;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setIndex(null);
    g.dispose();
    this.hide = null;
    ictRelease(this.rest);
    this.rest = null;
  }
  /**
   * The face's pose (faceAnim.js FaceAnim: A, B, G, T, R) on the mesh, and his tongue (FEAT-286: S his tongue set's 8
   * numbers, uTE[36..37]'s; null a human's): → true when the mesh changed.
   */
  pose(F, S = null) {
    const t = ictTongue(this.D), p = this.geometry.getAttribute('position').array, tD = (this.tD ??= new Float32Array(t.idx.length * 3));
    const on = !!(S && (S[0] || S[1] || S[2] || S[3])) || !!(F.T && (F.T[0] || F.T[1])) || !!(F.R && (F.R[2] || F.R[3]));
    // (his tongue's last move taken off first: the shapes mixed under it as if it were at rest)
    if (this.tongueOn) for (let j = 0; j < t.idx.length; j++) for (let k = 0; k < 3; k++) p[t.idx[j] * 3 + k] -= tD[j * 3 + k];
    const changed = this.mix(ictWeights(F, this.D, this.next));
    // (WP-DISPLACE: refined, the new vertices following at once: any caller of pose gets the whole mesh; rig.js refines again after the correctives)
    const refined = this.refine();
    if (changed) foldAUs(this.weights, this.D.exprNames, this.aus);
    if (!on && !this.tongueOn) return changed || refined;
    if (on) ictTongueOn(this.D, p, F.T, F.R, S, tD);
    else tD.fill(0);
    this.tongueOn = on;
    const A = this.geometry.getAttribute('position'), lo = t.idx[0], hi = t.idx[t.idx.length - 1];
    if (!changed && !refined) A.clearUpdateRanges?.();
    A.addUpdateRange?.(lo * 3, (hi - lo + 1) * 3);
    A.needsUpdate = true;
    return true;
  }
  /**
   * (WP-DISPLACE) The refined copy's new vertices made to follow his originals (operator/headSubdiv.js propagate): whatever
   * moved them since the last call (the shapes, the neck's correctives, the skin as cloth, a swelling), only those that
   * moved, by their reverse stencils; every 600th time all of them again from the originals (no float error kept). Called once
   * a frame after all of those (operator/rig.js updateFace). → whether the mesh changed.
   */
  refine() {
    const S = this.S;
    if (!S) return false;
    const g = this.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal');
    if (P.version === this.refVer[0] && N.version === this.refVer[1]) return false;
    let rp, rn;
    if (++this.refines >= 600) {
      this.refines = 0;
      const n = S.n, p = P.array, nn = N.array, N0 = this.N0, M = this.subN0;
      p.set(refinedArray(S, p.subarray(0, n * 3), 3, 'stencil').subarray(n * 3), n * 3);
      for (let j = 0; j < S.m; j++) {
        const a = S.a[j] * 3, b = S.b[j] * 3, t = (n + j) * 3;
        for (let k = 0; k < 3; k++) nn[t + k] = M[t + k] + 0.5 * (nn[a + k] - N0[a + k] + nn[b + k] - N0[b + k]);
      }
      this.refP.set(p.subarray(0, this.refP.length));
      this.refN.set(nn.subarray(0, this.refN.length));
      rp = rn = [n, n + S.m - 1];
    } else {
      rp = propagate(S, P.array, this.refP, 0, S.regionEnd - 1, false);
      rn = propagate(S, N.array, this.refN, 0, S.regionEnd - 1, true);
    }
    for (const [A, r] of [[P, rp], [N, rn]])
      if (r) {
        A.addUpdateRange?.(r[0] * 3, (r[1] - r[0] + 1) * 3);
        A.needsUpdate = true;
      }
    this.refVer = [P.version, N.version];
    return !!(rp || rn);
  }
  /** The expression shapes by weight (Float32Array by D.exprs) into the mesh. */
  mix(w) {
    const g = this.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), p = P.array, nn = N.array;
    let lo = Infinity, hi = -1, lo2 = Infinity, hi2 = -1, any = false, rest = true;
    // (WP-DISPLACE: refined, at most one expression's refined deltas made a call (ictSubdivDelta); one without them yet is followed by
    // refine's propagation instead; refine's reference in step with the mesh before: kept so, its scan skipped, when all had them)
    const synced = !!this.S && P.version === this.refVer[0] && N.version === this.refVer[1];
    let made = 0, allZ = true;
    for (let e = 0; e < w.length; e++) if (w[e] >= 1e-3) rest = false;
    if (rest) {
      // (all at rest: the mesh exactly as built, whatever the mixes left of float error)
      if (!this.weights.some((v) => v > 0)) return false;
      this.toRest(p, nn);
      this.neckBend?.reapply();
      this.skinCloth?.reapply(); // (FEAT-377: the skin as cloth, operator/headClothFig.js)
      this.swell?.reapply(); // (FEAT-476: a mark's swelling, operator/faceMarksFig.js)
      this.weights.fill(0);
      this.mixes = 0;
      lo = 0;
      hi = this.count - 1;
    } else {
      // each shape by how much its weight changed (no reset: the work is the shapes that move, a talking jaw's mostly)
      for (let e = 0; e < w.length; e++) {
        const dw = (w[e] < 1e-3 ? 0 : w[e]) - this.weights[e];
        if (Math.abs(dw) < 1e-4) continue;
        any = true;
        this.weights[e] += dw;
        const S = this.dz[e], I = S.idx, d = S.d, NI = S.nIdx, nd = S.nd;
        if (I.length) (lo = Math.min(lo, I[0])), (hi = Math.max(hi, I[I.length - 1]));
        if (NI.length) (lo = Math.min(lo, NI[0])), (hi = Math.max(hi, NI[NI.length - 1]));
        for (let j = 0, k = 0; j < I.length; j++, k += 3) {
          const i = I[j] * 3;
          p[i] += dw * d[k];
          p[i + 1] += dw * d[k + 1];
          p[i + 2] += dw * d[k + 2];
        }
        for (let j = 0, k = 0; j < NI.length; j++, k += 3) {
          const i = NI[j] * 3;
          nn[i] += dw * nd[k];
          nn[i + 1] += dw * nd[k + 1];
          nn[i + 2] += dw * nd[k + 2];
        }
        // (WP-DISPLACE: refined, the shape's deltas on the new vertices too, and the originals' moves kept in refine's
        // reference: an expression is not propagated again, only what else moves them)
        const Z = this.dzs ? this.dzs[e] ?? (made++ < 1 ? ictSubdivDelta(this.D, e) : null) : null;
        if (this.dzs && !Z) allZ = false;
        if (Z) {
          const end = this.S.regionEnd, rp = this.refP, rn = this.refN;
          for (let j = 0, k = 0; j < I.length && I[j] < end; j++, k += 3) {
            const i = I[j] * 3;
            rp[i] += dw * d[k];
            rp[i + 1] += dw * d[k + 1];
            rp[i + 2] += dw * d[k + 2];
          }
          for (let j = 0, k = 0; j < NI.length && NI[j] < end; j++, k += 3) {
            const i = NI[j] * 3;
            rn[i] += dw * nd[k];
            rn[i + 1] += dw * nd[k + 1];
            rn[i + 2] += dw * nd[k + 2];
          }
          for (const [ZI, zd, A] of [[Z.idx, Z.d, p], [Z.nIdx, Z.nd, nn]]) {
            if (ZI.length) (lo2 = Math.min(lo2, ZI[0])), (hi2 = Math.max(hi2, ZI[ZI.length - 1]));
            for (let j = 0, k = 0; j < ZI.length; j++, k += 3) {
              const i = ZI[j] * 3;
              A[i] += dw * zd[k];
              A[i + 1] += dw * zd[k + 1];
              A[i + 2] += dw * zd[k + 2];
            }
          }
        }
      }
      if (!any) return false;
      // (now and then rebuilt from rest by the weights as they are: the float error of many small steps not kept)
      if (++this.mixes > 600) {
        this.mixes = 0;
        const W = this.weights.slice();
        this.weights.fill(0);
        this.toRest(p, nn);
        this.neckBend?.reapply();
        this.skinCloth?.reapply(); // (FEAT-377: the skin as cloth, operator/headClothFig.js)
        this.swell?.reapply(); // (FEAT-476: a mark's swelling, operator/faceMarksFig.js)
        this.mix(W);
        allZ = false; // (the correctives put on again: refine follows them)
        lo = 0;
        hi = this.count - 1;
      }
    }
    for (const A of [P, N]) {
      A.clearUpdateRanges?.();
      A.addUpdateRange?.(lo * 3, (hi - lo + 1) * 3);
      if (hi2 >= lo2) A.addUpdateRange?.(lo2 * 3, (hi2 - lo2 + 1) * 3);
      A.needsUpdate = true;
    }
    if (synced && allZ && !rest) this.refVer = [P.version, N.version];
    return true;
  }
  /** (mix's) the mesh put back exactly as built (refined: every vertex the refined rest's, refine's reference the originals' rest). */
  toRest(p, nn) {
    if (!this.S) {
      p.set(this.P0);
      nn.set(this.N0);
      return;
    }
    const sub = this.rest.sub;
    p.set(sub.getAttribute('position').array);
    nn.set(this.subN0);
    this.refP.set(this.P0.subarray(0, this.refP.length));
    this.refN.set(this.N0.subarray(0, this.refN.length));
  }
}

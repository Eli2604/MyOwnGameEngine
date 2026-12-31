/**
 * A head piece of an object as a face (FEAT-213): morph targets and a simple jaw, lids and
 * eyes rig that the Objects stage plays a stored lip-sync track or a recorded speech line on.
 *
 * Pure JS (no three.js, no DOM): the Objects stage, the world's imported models and node
 * tests use it. The viseme / lip-sync helpers (visemesOf, lipTrack, mouthAt, speechDuration)
 * come from operator/faceAnim.js and are re-exported here.
 *
 *  - a piece is a head piece by its physics role `body` with a head/face/skull/eye/teeth
 *    name, its tag `head` or `face`, or its name (head, face, skull, jaw, eye, teeth, tooth,
 *    mouth, nose, brow); (objects/pieces.js HINTS gives creature parts their role);
 *  - its kind: `eyes` for an eye piece, `teeth` for a teeth piece (by its tag `eyes` or `teeth` first: the split
 *    proposal, objects/pieces.js proposePieces, tags a head `head`, its eyes `eyes` and its teeth `teeth`), else `head`;
 *  - the face is kept on the object's entry as `headFace` (objects/modelLibrary.js normalizeEntry:
 *    normalizeHeadFace), with its morph-target names (when the mesh has them) and a simple
 *    rig (jaw pivot, eye positions) computed from the piece's shape;
 *  - its teeth and tongue sets by name (FEAT-233 T6: `headFace.teeth`, `headFace.tongue`; people/body/teethSet.js,
 *    tongueSet.js): resolveObjectHead gives them resolved (teethSet, tongueSet: null while not read or none);
 *  - a recorded speech line becomes visemes (faceAnim's visemesOf / lipTrack) → jawOpen and
 *    the mouth shapes (mouthAt);
 *  - a recording's track (WP-LIPAUDIO: audio/lipAudio.js lipTrackFromAudio, a WAV → Rhubarb's shapes → visemes) kept as
 *    `headFace.audioTrack` { dur, keys: [{ t, v, amp }], text, src } (normalizeSpeechTrack): played as it is, no audio;
 *  - WP-LIPSYNC2: its sound kept with the object (audioTrack.sound: a file of the entry, objects/library.js saveDesign keeps
 *    it), its text (the captions, the lip reading) and an emotion track (audioTrack.emotions: the emotion keys) beside the
 *    expression; the recording drives the mouth where a speech line is stored too (audio/speechTake.js);
 *  - a head with no morph targets opens its jaw by turning its vertices (jawVertices: a jaw piece whole, else the head
 *    piece's under the mouth, faded), numbers in src/files/rules/lipAudio.json jaw.
 */

import { pieceFaces, skinRegionOf } from './pieces.js';
import { lcg } from '../sim/rng.js';
import { teethSetId, teethSet } from '../people/body/teethSet.js';
import { tongueSetId, tongueSet } from '../people/body/tongueSet.js';
import { VISEMES as FACE_VISEMES } from '../operator/faceAnim.js';
import LIP_AUDIO from '../files/rules/lipAudio.json' with { type: 'json' };
import { normalizeSpeechTake } from '../audio/speechTake.js';

// Re-export the face / lip-sync helpers so callers need only this module.
export {
  VISEMES,
  EXPRESSIONS,
  visemesOf,
  speechDuration,
  lipTrack,
  mouthAt,
} from '../operator/faceAnim.js';

export const HEAD_PIECE_RE = /(head|face|skull|jaw|eye|teeth|tooth|mouth|nose|brow|lip)/i;
const KIND_OF_NAME = [
  [/eye|iris|pupil|lens/i, 'eyes'],
  [/teeth|tooth/i, 'teeth'],
  [/jaw/i, 'jaw'],
  [/head|face|skull|mouth|nose|brow|lip/i, 'head'],
];
export const HEAD_KINDS = ['head', 'eyes', 'teeth', 'jaw'];
const DEFAULT_MORPHS = ['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'eyeBlinkLeft', 'eyeBlinkRight'];

/**
 * The kind a piece is (`head`, `eyes`, `teeth`, `jaw`), or null when it is not a head piece. (WP-FURBRUSH, the user's 649) A
 * piece of skin (objects/pieces.js skinRegionOf: tagged `skin`, its region the head or a face part; an old `head` tag the same)
 * is a head piece.
 */
export function headKindOfPiece(p) {
  if (!p) return null;
  const name = String(p.name ?? '');
  const tags = (p.tags ?? []).join(' ');
  const isHead =
    !!skinRegionOf(p) ||
    (p.tags ?? []).includes('face') ||
    p.phys?.role === 'body' && HEAD_PIECE_RE.test(name) ||
    HEAD_PIECE_RE.test(name) ||
    HEAD_PIECE_RE.test(tags);
  if (!isHead) return null;
  // (its kind by its tag first: the split proposal tags eyes and teeth, objects/pieces.js PIECE_TAGS)
  if ((p.tags ?? []).includes('eyes')) return 'eyes';
  if ((p.tags ?? []).includes('teeth')) return 'teeth';
  for (const [re, k] of KIND_OF_NAME) if (re.test(name)) return k;
  return 'head';
}

/** The object's head pieces by kind: Map kind → { kind, piece, index }. One piece each (the first). */
export function headPiecesOf(entry, pieces) {
  const out = new Map();
  for (const [index, piece] of (pieces ?? []).entries()) {
    const kind = headKindOfPiece(piece);
    // (WP-FURBRUSH: the head's own skin before a face part's: the lips, the nose are of the head, not it)
    const was = out.get(kind);
    if (kind && (!was || (kind === 'head' && skinRegionOf(was.piece) !== 'head' && skinRegionOf(piece) === 'head'))) out.set(kind, { kind, piece, index });
  }
  return out;
}

/** Has the object a head piece? */
export function hasHeadPiece(entry, pieces) {
  return headPiecesOf(entry, pieces).size > 0;
}

/** The morph-target names a three.js object exposes (or [] when none). Accepts a mesh or a dictionary. */
export function morphNamesOf(root) {
  if (!root) return [];
  const dict = root.morphTargetDictionary ?? root;
  if (!dict || typeof dict !== 'object') return [];
  return Object.keys(dict).sort();
}

/** The head piece's bounding box (min, max, center, size) over its triangles. */
export function pieceBounds(mesh, piece) {
  const P = mesh?.pos, I = mesh?.idx;
  if (!P || !I || !piece) return null;
  const set = pieceFaces(mesh, piece);
  if (!set.size) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const t of set) {
    for (let q = 0; q < 3; q++) {
      const v = I[t * 3 + q] * 3;
      for (let k = 0; k < 3; k++) {
        const x = P[v + k];
        if (x < mn[k]) mn[k] = x;
        if (x > mx[k]) mx[k] = x;
      }
    }
  }
  if (!Number.isFinite(mn[0])) return null;
  return { min: mn.slice(), max: mx.slice(), center: mn.map((v, k) => (v + mx[k]) / 2), size: mn.map((v, k) => mx[k] - v) };
}

/**
 * A simple jaw / lids / eyes rig computed from the head piece's shape: the jaw pivots at the
 * bottom of the head piece, the eyes sit in its upper half. Used when the mesh has no morph
 * targets. → { jaw: { pivot, axis }, eyes: [{ x, y, z }], hasMorphs }.
 */
export function simpleHeadRig(mesh, piece, morphs = []) {
  const b = pieceBounds(mesh, piece);
  if (!b) return { jaw: { pivot: [0, 0, 0], axis: 'x' }, eyes: [], morphs: morphs ?? [] };
  const c = b.center, s = b.size;
  const jaw = { pivot: [c[0], b.min[1] + s[1] * 0.18, c[2] + s[2] * 0.05], axis: 'x' };
  const eyeY = c[1] + s[1] * 0.18;
  const eyeZ = c[2] + s[2] * 0.42;
  const eyeX = s[0] * 0.18;
  const eyes = [
    { x: c[0] - eyeX, y: eyeY, z: eyeZ },
    { x: c[0] + eyeX, y: eyeY, z: eyeZ },
  ];
  return { jaw, eyes, morphs: morphs ?? [] };
}

/** The face's base for an object's head pieces: whether it has morph targets, and its colours. */
export function objectHeadContext(entry, pieces, mesh) {
  const H = headPiecesOf(entry, pieces);
  let hasEyes = H.has('eyes'), hasTeeth = H.has('teeth');
  let colour = null;
  for (const { piece } of H.values()) {
    const regs = [...(piece.regions ?? [])];
    if (!regs.length && piece.faces?.length && mesh?.reg) {
      const k = mesh.reg[piece.faces[0]];
      if (Number.isInteger(k)) regs.push(k);
    }
    for (const k of regs) {
      const c = mesh?.regions?.[k]?.color;
      if (/^#[0-9a-f]{6}$/i.test(String(c ?? ''))) { colour = String(c).toLowerCase(); break; }
    }
    if (colour) break;
  }
  return { hasEyes, hasTeeth, colour: colour ?? '#c8a88a', morphs: DEFAULT_MORPHS.slice() };
}

/**
 * A recording's take cleaned (audio/lipAudio.js lipTrackFromAudio's, saved with the object): { dur, keys: [{ t, v, amp }],
 * text, src, sound, mime, emotion, emotions } with known visemes, times in order within its length, at most lipAudio.json
 * maxKeys keys; null when it has none. WP-LIPSYNC2: its sound (a file of the entry, sound), its emotion track (emotions):
 * audio/speechTake.js normalizeSpeechTake.
 */
export function normalizeSpeechTrack(T) {
  return normalizeSpeechTake(T);
}

/** A stored object head face cleaned: { v: 1, morphs, rig, track, speech, audioTrack, expression, teeth, tongue } or null. */
export function normalizeObjectHead(h) {
  if (!h || typeof h !== 'object') return null;
  const morphs = Array.isArray(h.morphs) ? h.morphs.map((s) => String(s)).filter(Boolean) : [];
  const rig = h.rig && typeof h.rig === 'object' ? h.rig : null;
  const track = typeof h.track === 'string' ? h.track : null;
  const speech = typeof h.speech === 'string' ? h.speech : null;
  const expr = typeof h.expression === 'string' ? h.expression : null;
  const teeth = teethSetId(h.teeth), tongue = tongueSetId(h.tongue);
  const audioTrack = normalizeSpeechTrack(h.audioTrack);
  if (!morphs.length && !rig && !track && !speech && !audioTrack && !expr && !teeth && !tongue) return null;
  return { v: 1, morphs, ...(rig ? { rig } : {}), ...(track ? { track } : {}), ...(speech ? { speech } : {}), ...(audioTrack ? { audioTrack } : {}), ...(expr ? { expression: expr } : {}), ...(teeth ? { teeth } : {}), ...(tongue ? { tongue } : {}), object: true };
}

/** The head face the brushes/UI produce kept with its marker on the entry. */
export function objectHeadStored(h) {
  return normalizeObjectHead({ ...(h ?? { v: 1 }), object: true });
}

/** The object's head face as used: base context, stored morphs/rig/track over it. */
export function resolveObjectHead(entry, pieces, mesh, stored = null) {
  const ctx = objectHeadContext(entry, pieces, mesh);
  const s = normalizeObjectHead(stored ?? entry?.headFace ?? null);
  return {
    morphs: s?.morphs?.length ? s.morphs : ctx.morphs,
    rig: s?.rig ?? null,
    track: s?.track ?? null,
    speech: s?.speech ?? null,
    audioTrack: s?.audioTrack ?? null,
    expression: s?.expression ?? 'calm',
    teeth: s?.teeth ?? null,
    tongue: s?.tongue ?? null,
    teethSet: s?.teeth ? teethSet(s.teeth) : null,
    tongueSet: s?.tongue ? tongueSet(s.tongue) : null,
    context: ctx,
  };
}

/** A head identity for caches. */
export function objectHeadKey(entry, H) {
  const h = normalizeObjectHead(entry?.headFace ?? null);
  const A = h?.audioTrack;
  return JSON.stringify([H?.morphs ?? [], h?.track ?? '', h?.speech ?? '', A ? [A.dur, A.keys.length, A.src ?? '', A.keys.at(-1).t, A.sound ?? '', A.emotion ?? '', A.emotions?.length ?? 0] : '', h?.expression ?? '', h?.teeth ?? '', h?.tongue ?? '']);
}

/** The head pieces' triangles by kind. */
export function objectHeadFaces(entry, pieces, mesh) {
  const nt = Math.floor((mesh?.idx?.length ?? 0) / 3);
  const triKind = new Int8Array(nt).fill(-1);
  const faces = new Map();
  const H = headPiecesOf(entry, pieces);
  let count = 0;
  const KI = { head: 0, eyes: 1, teeth: 2, jaw: 3 };
  for (const [kind, info] of H) {
    const set = pieceFaces(mesh, info.piece);
    faces.set(kind, set);
    count += set.size;
    for (const t of set) if (t >= 0 && t < nt && triKind[t] < 0) triKind[t] = KI[kind] ?? 0;
  }
  return { faces, triKind, count, kinds: [...H.keys()] };
}

/** A viseme → a small pose for a morph-target-less head: { jaw, wide, lipUp }. */
export function visemePose(v) {
  // (faceAnim's VISEMES, imported by name: a re-export binds no local name)
  const V = FACE_VISEMES[v] ?? FACE_VISEMES.rest ?? { jaw: 0, wide: 0, lipUp: 0 };
  return { jaw: V.jaw, wide: V.wide, lipUp: V.lipUp };
}

/**
 * The jaw of a head with no morph targets (WP-LIPAUDIO): the mesh's vertices that turn with it and how much, and the hinge
 * they turn about (the x axis; +z the face's front, as simpleHeadRig's eyes). A jaw piece (its kind `jaw`) turns whole
 * about its top's back edge; else the head piece's vertices under J.mouth × its height from its bottom, faded over
 * J.fade × its height downwards and over J.back × its depth towards its back. → { verts: Int32Array, w: Float32Array,
 * hinge: [x, y, z], maxRad } or null (no head piece, no vertices). Numbers: src/files/rules/lipAudio.json jaw.
 */
export function jawVertices(entry, pieces, mesh, J = LIP_AUDIO.jaw) {
  const H = headPiecesOf(entry, pieces);
  const P = mesh?.pos, I = mesh?.idx;
  if (!H.size || !P || !I) return null;
  const jawPiece = H.get('jaw')?.piece ?? null;
  const piece = jawPiece ?? H.get('head')?.piece ?? null;
  if (!piece) return null;
  const b = pieceBounds(mesh, piece);
  if (!b) return null;
  const vs = new Set();
  for (const t of pieceFaces(mesh, piece)) for (let q = 0; q < 3; q++) vs.add(I[t * 3 + q]);
  const verts = [], w = [];
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  let hinge;
  if (jawPiece) {
    hinge = [b.center[0], b.max[1], b.min[2]];
    for (const v of vs) verts.push(v), w.push(1);
  } else {
    const mouthY = b.min[1] + b.size[1] * J.mouth;
    const backZ = b.center[2] - b.size[2] * J.back;
    hinge = [b.center[0], mouthY, b.center[2] - b.size[2] * J.hinge];
    const fy = Math.max(1e-6, b.size[1] * J.fade), fz = Math.max(1e-6, b.size[2] * J.back);
    for (const v of vs) {
      const y = P[v * 3 + 1], z = P[v * 3 + 2];
      const k = clamp01((mouthY - y) / fy) * clamp01((z - backZ) / fz);
      if (k > 0) verts.push(v), w.push(k);
    }
  }
  if (!verts.length) return null;
  return { verts: Int32Array.from(verts), w: Float32Array.from(w), hinge, maxRad: (J.maxDeg * Math.PI) / 180 };
}

// keep lcg referenced (used by callers via card-style seeding if needed)
export { lcg };

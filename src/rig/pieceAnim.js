/**
 * Pieces animated by the Rig (request 2026-12-16): an object made of pieces gets clips that
 * move, turn and scale its own pieces. A face's pupil looks and blinks, its eyelids narrow or
 * widen, brows frown, the jaw and mouth open; a dog's hair stands up, its ears prick or fold
 * back, its tail wags. Feelings and states (a human angry, happy, sad, surprised or waving; a
 * dog angry and growling, cautious and listening, happy, scared) are clips of piece tracks.
 *
 *   PIECE_CLIPS       the shared piece clips (tracks: { piece or alias, keys [{ t, move, rotate, scale }] })
 *   EMOTIONS          the feelings and states: human / dog → tracks of the shared clips
 *   resolveEmotion(entry, mesh, name) → a clip whose tracks name the object's real pieces (aliases match)
 *   sampleClip(clip, t) → { pieceName: { move, rotate, scale } } at time t
 *   poseMesh(mesh, pieces, pose) → a copy of the mesh with the pieces moved, turned, scaled
 *   emotionRigDef(objectId, entry, mesh) → rig/rigEvents.js animations and signal events for its feelings
 *
 * Pure: no three.js, no DOM.
 */
import { cloneMesh } from '../objects/design.js';
import { piecesOf, pieceFaces } from '../objects/pieces.js';
import { normalizeRigDef } from './rigEvents.js';

export const PIECE_CHANNELS = ['move', 'rotate', 'scale'];
const V3 = (a, d) => (Array.isArray(a) && a.length === 3 ? a.slice(0, 3).map((v) => (Number.isFinite(+v) ? +v : d)) : [d, d, d]);
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** An alias matches a piece's name: "Pupil L" is pupilL, "eyelid.lower" is eyelidL… */
export const PIECE_ALIASES = {
  pupilL: /pupil.*(l\b|left)|left.*pupil/i,
  pupilR: /pupil.*(r\b|right)|right.*pupil/i,
  eyelidL: /(lid|eyelid).*(l\b|left)|left.*(lid|eyelid)/i,
  eyelidR: /(lid|eyelid).*(r\b|right)|right.*(lid|eyelid)/i,
  browL: /brow.*(l\b|left)|left.*brow/i,
  browR: /brow.*(r\b|right)|right.*brow/i,
  eyeL: /eye.*(l\b|left)|left.*eye/i,
  eyeR: /eye.*(r\b|right)|right.*eye/i,
  earL: /ear.*(l\b|left)|left.*ear/i,
  earR: /ear.*(r\b|right)|right.*ear/i,
  mouth: /mouth|lip/i,
  jaw: /jaw|muzzle|chin/i,
  hair: /hair|mane|fur|crest|ruff|hackle/i,
  tail: /tail/i,
  head: /^head|skull/i,
  armR: /arm.*(r\b|right)|right.*arm|hand.*(r\b|right)/i,
  light: /light\b|lamp\b|lantern|bulb\b|headlight|beacon|torch/i,
  chest: /chest|body|torso/i,
};
export const PIECE_ALIAS_KEYS = Object.keys(PIECE_ALIASES);

function normKey(k) {
  return {
    t: clamp(Number.isFinite(+k?.t) ? +k.t : 0, 0, 1e3),
    ...(k?.move !== undefined ? { move: V3(k.move, 0) } : {}),
    ...(k?.rotate !== undefined ? { rotate: V3(k.rotate, 0) } : {}),
    ...(k?.scale !== undefined ? { scale: V3(k.scale, 1).map((v) => (v <= 0 ? 0.001 : v)) } : {}),
  };
}
export function normalizePieceClip(c = {}, k = 0) {
  const name = String(c.name ?? `Clip ${k + 1}`).trim().slice(0, 60) || `Clip ${k + 1}`;
  return {
    id: String(c.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 40),
    name,
    label: String(c.label ?? name).slice(0, 60),
    length: clamp(Number.isFinite(+c.length) ? +c.length : 1, 0.05, 30),
    loop: !!c.loop,
    tracks: (Array.isArray(c.tracks) ? c.tracks : []).map((tr) => ({
      ...(tr.alias ? { alias: String(tr.alias) } : {}),
      ...(tr.piece ? { piece: String(tr.piece).slice(0, 60) } : {}),
      keys: (Array.isArray(tr.keys) ? tr.keys : []).map(normKey).sort((a, b) => a.t - b.t),
    })).filter((tr) => tr.keys.length),
  };
}

/** The shared piece clips (each a set of piece tracks, keys from 0 to 1 s or looped). */
export const PIECE_CLIPS = {
  blink: { name: 'Blink', label: 'Blink', length: 0.35, loop: false, tracks: [
    { alias: 'eyelidL', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.05, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidR', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.05, 1] }, { t: 1, scale: [1, 1, 1] }] },
  ] },
  eyeWiden: { name: 'Eye widen', label: 'Eyes widen (surprise, fear)', length: 0.5, loop: false, tracks: [
    { alias: 'eyelidL', keys: [{ t: 0, scale: [1, 1, 1], move: [0, 0, 0] }, { t: 0.5, scale: [1, 1.5, 1], move: [0, 0.012, 0] }, { t: 1, scale: [1, 1, 1], move: [0, 0, 0] }] },
    { alias: 'eyelidR', keys: [{ t: 0, scale: [1, 1, 1], move: [0, 0, 0] }, { t: 0.5, scale: [1, 1.5, 1], move: [0, 0.012, 0] }, { t: 1, scale: [1, 1, 1], move: [0, 0, 0] }] },
    { alias: 'browL', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, 0.02, 0] }, { t: 1, move: [0, 0, 0] }] },
    { alias: 'browR', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, 0.02, 0] }, { t: 1, move: [0, 0, 0] }] },
  ] },
  pupilLook: { name: 'Pupil look', label: 'Pupils look to the side', length: 0.6, loop: false, tracks: [
    { alias: 'pupilL', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0.02, 0, 0] }, { t: 1, move: [0, 0, 0] }] },
    { alias: 'pupilR', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0.02, 0, 0] }, { t: 1, move: [0, 0, 0] }] },
  ] },
  frown: { name: 'Frown', label: 'Frown (brows down, mouth tight)', length: 1.2, loop: true, tracks: [
    { alias: 'browL', keys: [{ t: 0, move: [0, 0, 0], rotate: [0, 0, 0] }, { t: 0.5, move: [0.015, -0.025, 0], rotate: [0, 0, -0.45] }, { t: 1, move: [0, 0, 0], rotate: [0, 0, 0] }] },
    { alias: 'browR', keys: [{ t: 0, move: [0, 0, 0], rotate: [0, 0, 0] }, { t: 0.5, move: [-0.015, -0.025, 0], rotate: [0, 0, 0.45] }, { t: 1, move: [0, 0, 0], rotate: [0, 0, 0] }] },
    { alias: 'mouth', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [0.85, 0.8, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidL', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.7, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidR', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.7, 1] }, { t: 1, scale: [1, 1, 1] }] },
  ] },
  smile: { name: 'Smile', label: 'Smile (mouth wide, cheeks up)', length: 1.2, loop: true, tracks: [
    { alias: 'mouth', keys: [{ t: 0, scale: [1, 1, 1], move: [0, 0, 0] }, { t: 0.5, scale: [1.3, 0.75, 1], move: [0, 0.015, 0] }, { t: 1, scale: [1, 1, 1], move: [0, 0, 0] }] },
    { alias: 'eyelidL', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.8, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidR', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.8, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'browL', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, 0.012, 0] }, { t: 1, move: [0, 0, 0] }] },
    { alias: 'browR', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, 0.012, 0] }, { t: 1, move: [0, 0, 0] }] },
  ] },
  sadFace: { name: 'Sad face', label: 'Sad (inner brows up, head down)', length: 2, loop: true, tracks: [
    { alias: 'browL', keys: [{ t: 0, move: [0, 0, 0], rotate: [0, 0, 0] }, { t: 0.5, move: [0.01, 0.018, 0], rotate: [0, 0, 0.3] }, { t: 1, move: [0, 0, 0], rotate: [0, 0, 0] }] },
    { alias: 'browR', keys: [{ t: 0, move: [0, 0, 0], rotate: [0, 0, 0] }, { t: 0.5, move: [-0.01, 0.018, 0], rotate: [0, 0, -0.3] }, { t: 1, move: [0, 0, 0], rotate: [0, 0, 0] }] },
    { alias: 'mouth', keys: [{ t: 0, scale: [1, 1, 1], move: [0, 0, 0] }, { t: 0.5, scale: [0.85, 0.8, 1], move: [0, -0.02, 0] }, { t: 1, scale: [1, 1, 1], move: [0, 0, 0] }] },
    { alias: 'head', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, -0.03, -0.01] }, { t: 1, move: [0, 0, 0] }] },
  ] },
  mouthOpen: { name: 'Mouth open', label: 'Mouth and jaw open', length: 0.8, loop: false, tracks: [
    { alias: 'jaw', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, -0.06, 0] }, { t: 1, move: [0, 0, 0] }] },
    { alias: 'mouth', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 1.6, 1] }, { t: 1, scale: [1, 1, 1] }] },
  ] },
  hairUp: { name: 'Hair up', label: 'Hair, mane or hackles stand up', length: 1.4, loop: true, tracks: [
    { alias: 'hair', keys: [{ t: 0, scale: [1, 1, 1], move: [0, 0, 0] }, { t: 0.5, scale: [1.4, 1.5, 1.4], move: [0, 0.03, 0] }, { t: 1, scale: [1, 1, 1], move: [0, 0, 0] }] },
  ] },
  growl: { name: 'Growl', label: 'Growl (jaw, hackles, narrowed eyes)', length: 1.6, loop: true, tracks: [
    { alias: 'jaw', keys: [{ t: 0, move: [0, 0, 0] }, { t: 0.5, move: [0, -0.025, 0.01] }, { t: 1, move: [0, 0, 0] }] },
    { alias: 'mouth', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1.15, 1.25, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidL', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.6, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'eyelidR', keys: [{ t: 0, scale: [1, 1, 1] }, { t: 0.5, scale: [1, 0.6, 1] }, { t: 1, scale: [1, 1, 1] }] },
    { alias: 'earL', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [0.5, 0, 0] }, { t: 1, rotate: [0, 0, 0] }] },
    { alias: 'earR', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [0.5, 0, 0] }, { t: 1, rotate: [0, 0, 0] }] },
  ] },
  earsPerk: { name: 'Ears up', label: 'Ears prick up (listening)', length: 1.2, loop: true, tracks: [
    { alias: 'earL', keys: [{ t: 0, rotate: [0, 0, 0], move: [0, 0, 0] }, { t: 0.5, rotate: [-0.25, 0, 0.15], move: [0, 0.04, 0] }, { t: 1, rotate: [0, 0, 0], move: [0, 0, 0] }] },
    { alias: 'earR', keys: [{ t: 0, rotate: [0, 0, 0], move: [0, 0, 0] }, { t: 0.5, rotate: [-0.25, 0, -0.15], move: [0, 0.04, 0] }, { t: 1, rotate: [0, 0, 0], move: [0, 0, 0] }] },
    { alias: 'head', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [-0.08, 0.25, 0] }, { t: 1, rotate: [0, 0, 0] }] },
  ] },
  earsBack: { name: 'Ears back', label: 'Ears fold back (fear, anger)', length: 1, loop: true, tracks: [
    { alias: 'earL', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [0.6, 0, 0.4] }, { t: 1, rotate: [0, 0, 0] }] },
    { alias: 'earR', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [0.6, 0, -0.4] }, { t: 1, rotate: [0, 0, 0] }] },
  ] },
  tailWag: { name: 'Tail wag', label: 'Tail wags', length: 0.6, loop: true, tracks: [
    { alias: 'tail', keys: [{ t: 0, rotate: [0, -0.4, 0] }, { t: 0.5, rotate: [0, 0.4, 0] }, { t: 1, rotate: [0, -0.4, 0] }] },
  ] },
  tailDown: { name: 'Tail down', label: 'Tail tucks down', length: 1.2, loop: true, tracks: [
    { alias: 'tail', keys: [{ t: 0, rotate: [0, 0, 0] }, { t: 0.5, rotate: [0.7, 0, 0] }, { t: 1, rotate: [0, 0, 0] }] },
  ] },
  wave: { name: 'Wave', label: 'Arm waves', length: 0.9, loop: true, tracks: [
    { alias: 'armR', keys: [{ t: 0, rotate: [0, 0, 0.3] }, { t: 0.5, rotate: [0, 0, -0.5] }, { t: 1, rotate: [0, 0, 0.3] }] },
  ] },
  lampSway: { name: 'Lamp sway', label: 'Light piece swings (a hanging lamp in the wind)', length: 2.4, loop: true, tracks: [
    { alias: 'light', keys: [{ t: 0, rotate: [0, 0, 0], move: [0, 0, 0] }, { t: 0.5, rotate: [0.28, 0, 0.16], move: [0.04, 0, 0] }, { t: 1, rotate: [0, 0, 0], move: [0, 0, 0] }] },
  ] },
};

/** The feelings and states: which pieces move (by alias) and how. */
export const EMOTIONS = {
  human: {
    happy: { label: 'Happy', clip: 'smile', extra: ['mouthOpen'], length: 2, loop: true },
    angry: { label: 'Angry', clip: 'frown', extra: ['growl'], length: 2, loop: true },
    sad: { label: 'Sad', clip: 'sadFace', extra: ['tailDown'], length: 2.5, loop: true },
    surprised: { label: 'Surprised', clip: 'eyeWiden', extra: ['mouthOpen'], length: 1, loop: false },
    waving: { label: 'Waving', clip: 'wave', extra: ['smile'], length: 1.8, loop: true },
  },
  dog: {
    angry: { label: 'Angry, growling (hair up)', clip: 'growl', extra: ['hairUp', 'earsBack', 'frown'], length: 1.6, loop: true },
    cautious: { label: 'Cautious, listening (ears up)', clip: 'earsPerk', extra: ['eyeWiden', 'pupilLook'], length: 1.8, loop: true },
    happy: { label: 'Happy (tail wags)', clip: 'tailWag', extra: ['smile', 'mouthOpen'], length: 1.2, loop: true },
    scared: { label: 'Scared', clip: 'earsBack', extra: ['tailDown', 'eyeWiden'], length: 1.6, loop: true },
  },
};
export const EMOTION_KINDS = ['human', 'dog'];

/** The piece names of an object that match an alias. */
export function piecesForAlias(pieces, alias) {
  const re = PIECE_ALIASES[alias];
  if (!re) return [];
  return pieces.filter((p) => re.test(p.name)).map((p) => p.name);
}

/** All piece names that match an alias in this object (e.g. a dog's ears). */
export function resolveAlias(pieces, alias) {
  if (pieces.some((p) => p.name === alias)) return alias;
  return piecesForAlias(pieces, alias)[0] ?? null;
}

/** One shared clip, its tracks pointed at this object's pieces. Unmatched tracks are left out. */
export function resolveClip(clipName, pieces) {
  const C = PIECE_CLIPS[clipName];
  if (!C) return null;
  const tracks = [];
  for (const tr of C.tracks) {
    const piece = tr.alias ? resolveAlias(pieces, tr.alias) : pieces.some((p) => p.name === tr.piece) ? tr.piece : null;
    if (piece) tracks.push({ piece, keys: tr.keys.map(normKey) });
  }
  return normalizePieceClip({ ...C, tracks: [...tracks] }, 0);
}

/**
 * A feeling or state of an object as one clip (its main clip and extra clips merged, each track
 * pointed at the real piece). → normalized piece clip, or null when the object has none of its pieces.
 */
export function resolveEmotion(emotions, object, name) {
  const kind = typeof emotions === 'string' ? emotions : EMOTIONS[object] ? object : null;
  const list = Array.isArray(emotions) ? emotions : Array.isArray(emotions?.pieces) ? emotions.pieces : [];
  if (!kind || !EMOTIONS[kind]?.[name]) return null;
  return emotionClip(kind, name, list);
}
/** A feeling's clip from the object's pieces (fillEmotion). */
export function emotionClip(kind, name, pieces = []) {
  const EM = EMOTIONS[kind]?.[name];
  if (!EM) return null;
  const names = [EM.clip, ...(EM.extra ?? [])];
  const tracks = [];
  const seen = new Map();
  for (const cn of names) {
    const C = PIECE_CLIPS[cn];
    if (!C) continue;
    for (const tr of C.tracks) {
      const piece = tr.alias ? resolveAlias(pieces, tr.alias) : pieces.some((p) => p.name === tr.piece) ? tr.piece : null;
      if (!piece) continue;
      if (seen.has(piece)) {
        // (merge the keys by time)
        const cur = seen.get(piece);
        cur.keys = [...cur.keys, ...tr.keys.map(normKey)].sort((a, b) => a.t - b.t);
      } else {
        const track = { piece, keys: tr.keys.map(normKey) };
        seen.set(piece, track);
        tracks.push(track);
      }
    }
  }
  if (!tracks.length) return null;
  return normalizePieceClip({ id: `emotion-${kind}-${name}`, name: `${kind}: ${name}`, label: EM.label, length: EM.length ?? 1.5, loop: !!EM.loop, tracks }, 0);
}
export function fillEmotion(kind, name, pieces) {
  return emotionClip(kind, name, pieces);
}

/** Emitted pose per piece at normalized time t (0..1) of the clip, interpolated between keys. */
export function sampleClip(clip0, t = 0) {
  const clip = normalizePieceClip(clip0);
  const u = clamp(t / clip.length, 0, 1);
  const out = {};
  for (const tr of clip.tracks) {
    const K = tr.keys;
    if (!K.length) continue;
    let a = K[0], b = K[0], w = 0;
    if (u <= K[0].t) a = b = K[0];
    else if (u >= K.at(-1).t) a = b = K.at(-1);
    else for (let i = 1; i < K.length; i++) {
      if (u <= K[i].t) {
        a = K[i - 1]; b = K[i];
        w = b.t === a.t ? 0 : (u - a.t) / (b.t - a.t);
        break;
      }
    }
    const mv = lerp3(a.move ?? [0, 0, 0], b.move ?? [0, 0, 0], w);
    const rot = lerp3(a.rotate ?? [0, 0, 0], b.rotate ?? [0, 0, 0], w);
    const sc = lerp3(a.scale ?? [1, 1, 1], b.scale ?? [1, 1, 1], w);
    out[tr.piece] = { move: mv, rotate: rot, scale: sc };
  }
  return out;
}

function rotateXYZ(p, r) {
  let [x, y, z] = p;
  let c = Math.cos(r[0]), s = Math.sin(r[0]);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(r[1]); s = Math.sin(r[1]);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(r[2]); s = Math.sin(r[2]);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

/**
 * The mesh with the pose's pieces moved, turned and scaled about their own middle (a copy: the
 * original mesh is unchanged). A face in several pieces goes with the first that names it.
 */
export function poseMesh(mesh, pieces, pose = {}) {
  const m = cloneMesh(mesh);
  const P = piecesOf({ pieces }, m);
  const done = new Uint8Array(m.idx.length / 3);
  for (const p of P) {
    const q = pose[p.name];
    if (!q) continue;
    const F = pieceFaces(m, p);
    if (!F.size) continue;
    // (the piece's middle)
    const cen = [0, 0, 0];
    let n = 0;
    for (const t of F) {
      if (done[t]) continue;
      for (let k = 0; k < 3; k++) {
        const v = m.idx[t * 3 + k] * 3;
        cen[0] += m.pos[v]; cen[1] += m.pos[v + 1]; cen[2] += m.pos[v + 2];
      }
      n++;
    }
    if (!n) continue;
    for (let k = 0; k < 3; k++) cen[k] /= n * 3;
    const mv = q.move ?? [0, 0, 0], rot = q.rotate ?? [0, 0, 0], sc = q.scale ?? [1, 1, 1];
    for (const t of F) {
      if (done[t]) continue;
      done[t] = 1;
      for (let k = 0; k < 3; k++) {
        const v = m.idx[t * 3 + k] * 3;
        let x = (m.pos[v] - cen[0]) * sc[0], y = (m.pos[v + 1] - cen[1]) * sc[1], z = (m.pos[v + 2] - cen[2]) * sc[2];
        if (rot[0] || rot[1] || rot[2]) [x, y, z] = rotateXYZ([x, y, z], rot);
        m.pos[v] = cen[0] + x + mv[0];
        m.pos[v + 1] = cen[1] + y + mv[1];
        m.pos[v + 2] = cen[2] + z + mv[2];
      }
    }
  }
  return m;
}

/**
 * A rigEvents definition for an object's feelings: each one an animation (a piece clip) played
 * on a named signal (its name, e.g. 'angry'). → normalizeRigDef(...).
 */
export function emotionRigDef(objectId, kind, pieces, emotions = null) {
  const table = EMOTIONS[kind] ?? {};
  const names = emotions ?? Object.keys(table);
  const animations = [];
  const events = [];
  for (const name of names) {
    const clip = emotionClip(kind, name, pieces);
    if (!clip) continue;
    const id = `anim-emotion-${name}`;
    animations.push({ id, name: `${kind}: ${clip.label}`, target: clip.tracks[0]?.piece ?? 'object', clip: id, length: clip.length, loop: clip.loop, speed: 1 });
    events.push({ id: `event-emotion-${name}`, name: `${kind}: ${name}`, trigger: 'signal', when: { signal: name }, action: { animation: id, object: objectId } });
  }
  return normalizeRigDef({ id: objectId, label: `${kind} feelings`, object: objectId, animations, events });
}

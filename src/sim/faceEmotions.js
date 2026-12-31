/**
 * The emotions edited (FEAT-375, WP-EMOTE; the user: "emotions, allow adding new emotions and move the different face
 * locations", "… emotions via view as overlay so these can be tweaked"). Pure data and maths (no three.js, no DOM).
 *
 * One table of emotions, faceLife.json's (operator/faceAnim.js LIFE.emotions: a pose of the face's channels, its life,
 * its shapes): src/files/rules/faceEmotions.json's emotions are merged into it at load, and so are those this browser
 * keeps (localStorage, the file's `kept` key) until they are exported into that file. A new name is a new emotion; a
 * built-in name is that emotion tweaked (its life and shapes kept unless given), put back by removeEmotion. Every reader
 * of the table takes them by name as it takes the built-in ones: a person's expression (faceAnim.js expressionOf's
 * e.expression, setState), a crowd's, the face test's and human.html's buttons, the portrait's, the assistant's
 * (editor/assistantEmotions.js). operator/faceAnim.js listens (onEmotionChange) and keeps EXPRESSIONS and FACE_LIFE
 * in step, so a face showing an emotion follows its edits at once.
 *
 * The handles (the file's handles): the face's control points (brows, lids, cheeks, mouth corners, upper lip, jaw), each
 * a head-local point and what a drag along x (out from the middle on a mirrored one) and y moves: a channel of the
 * emotion edited (pose) or one of the face's sliders, the feature's place at rest (rest: looks.face, sim/faceSculpt.js).
 *
 *   EMOTION_KEYS, EMOTION_RANGES, FACE_HANDLES (expanded: _L, _R)
 *   emotionName(s)                 → a valid name or null
 *   normalizeEmotion(def, base?)   → { pose, life?, shapes?, voice?, about? }
 *   defineEmotion(name, def, o)    → the table's entry (o.keep: false not kept in the browser)
 *   removeEmotion(name)            → true if there was one to take away (a built-in: put back as the file has it)
 *   emotionNames(), emotionOf(name), customEmotions(), isBuiltIn(name), builtInEmotion(name), isEdited(name)
 *   onEmotionChange(fn(name, entry | null)) → off()
 *   emotionFile(), emotionFileText()   the file with this browser's emotions (the editor's Export, an extra)
 *   emotionsToSave(), emotionsSaved(emotions)   (WP-FACEEDIT) the file's emotions key to write into the project (the
 *                                  editor's 💾 Save to the project, the assistant's defineEmotion save: files/rulesToProject.js,
 *                                  the dev server's POST /__dev/rules), and the file marked as written with them
 *   loadKeptEmotions(storage), keepEmotions(storage)
 *   screenToHead(sx, sy, d)        → [x, y] head-local m of a screen drag d (px), sx, sy the screen px of +1 cm head x, y
 *   dragPose(pose, handle, dh)     → the pose moved by a handle's head-local drag dh [x, y] (m)
 *   dragFace(face, handle, dh, fields) → the face's sliders moved the same (fields: faceSculpt.js FACE_FIELDS' ranges)
 *   handleAt(handle, pose, face)   → [x, y, z] where the handle is drawn: its point moved by what it has moved
 *
 * WP-EMOTE2 (FEAT-375): sided channels and an emotion's life and shapes edited.
 *   SIDE_KEYS, SIDE_RANGE          the channels with a side of their own (the file's sided): a pose's <k>L, <k>R added on
 *                                  his left, his right only (operator/faceShapes.js sidedOf: the ICT head's paired shapes)
 *   SIDED_KEYS                     every <k>L, <k>R;  isSided(pose) → whether a pose has any
 *   sideKey(k, side)               → <k>L (side > 0), <k>R (side < 0), or null (no side, or k has none)
 *   dragPose(pose, handle, dh, { sided })  sided: a handle on one side moves that side's own channel (the mirror off)
 *   LIFE_RANGES, LIFE_KEYS, EASE   the life's ranges, the ease (1/s) and its range;  easeOf(name) → an emotion's ease
 *   SHAPE_CHOICES                  the ICT shapes an emotion's own shapes can add (pairs, then each side)
 *
 * WP-TONGUESNEEZE (FEAT-457): an emotion's tongue held out (tongue: out, up, side; TONGUE_RANGES), its head's turn (head:
 * [yaw, pitch, roll] rad; HEAD_RANGE) and a time-based one's keys (once: the sneeze, faceLife.json once) kept through a
 * tweak (normalizeEmotion: given, else the built-in's).
 *   TONGUE_RANGES, HEAD_RANGE      the file's tongue and head;  onceOf(name) → an emotion's once (its keys) or null
 */
import FILE from '../files/rules/faceEmotions.json' with { type: 'json' };
import LIFE from '../files/rules/faceLife.json' with { type: 'json' };
import FACE_TEST from '../files/rules/faceTest.json' with { type: 'json' };

export const EMOTIONS_FILE = FILE;
/** The pose's channels, in faceAnim.js's order. */
export const EMOTION_KEYS = ['jaw', 'wide', 'lipUp', 'corner', 'browIn', 'browOut', 'lid', 'squint', 'press', 'funnel', 'lookY'];
export const EMOTION_RANGES = FILE.ranges;
/** (WP-EMOTE2) the channels with a side of their own, and a side's range. */
export const SIDE_KEYS = FILE.sided.channels;
export const SIDE_RANGE = FILE.sided.range;
export const SIDED_KEYS = SIDE_KEYS.flatMap((k) => [k + 'L', k + 'R']);
/** A channel's own key on a side (1 his left, -1 his right), or null. */
export const sideKey = (k, side) => (side && SIDE_KEYS.includes(k) ? k + (side > 0 ? 'L' : 'R') : null);
/** Whether a pose has a side of its own anywhere. */
export const isSided = (pose) => !!pose && SIDED_KEYS.some((k) => typeof pose[k] === 'number' && pose[k] !== 0);
/** (WP-EMOTE2) the life's ranges and the ease (the file's life). */
export const LIFE_KEYS = ['flare', 'flush', 'tears', 'red', 'blush', 'anger'];
export const LIFE_RANGES = Object.fromEntries(LIFE_KEYS.map((k) => [k, FILE.life[k]]));
export const EASE = FILE.life.ease;
/** The ICT shapes an emotion's own shapes can add: each pair's name (both sides), then each side's. */
export const SHAPE_CHOICES = [...FILE.shapeNames.names, ...FILE.shapeNames.sided.flatMap((n) => [n + '_L', n + '_R'])];
/** (WP-TONGUESNEEZE) an emotion's tongue's ranges (out, up, side) and its head turn's (rad, each angle). */
export const TONGUE_RANGES = { out: FILE.tongue?.out ?? [-1, 2], up: FILE.tongue?.up ?? [-1, 1], side: FILE.tongue?.side ?? [-1, 1] };
export const HEAD_RANGE = FILE.head?.range ?? [-0.6, 0.6];

const clone = (o) => JSON.parse(JSON.stringify(o));
const r3 = (v) => Math.round(v * 1000) / 1000;
const clampTo = (k, v) => {
  const R = EMOTION_RANGES[k] ?? (SIDED_KEYS.includes(k) ? SIDE_RANGE : [-1, 1]);
  return v < R[0] ? R[0] : v > R[1] ? R[1] : v;
};

/** faceLife.json's emotions as shipped (a tweak put back from these). */
const BUILT_IN = clone(LIFE.emotions);
/** The emotions defined over faceLife.json's (the file's and this browser's): name → its own entry. */
const CUSTOM = {};
const LISTEN = new Set();

export const isBuiltIn = (n) => Object.prototype.hasOwnProperty.call(BUILT_IN, n);
export const builtInEmotion = (n) => (isBuiltIn(n) ? clone(BUILT_IN[n]) : null);
export const isEdited = (n) => Object.prototype.hasOwnProperty.call(CUSTOM, n);
export const emotionNames = () => Object.keys(LIFE.emotions).filter((k) => !k.startsWith('_'));
export const emotionOf = (n) => (typeof n === 'string' && !n.startsWith('_') && LIFE.emotions[n]) || null;
export const customEmotions = () => clone(CUSTOM);
/** How fast a face goes to an emotion (1/s): its own ease, else the file's for its name, else the default. */
export const easeOf = (n) => emotionOf(n)?.ease ?? EASE.of[n] ?? EASE.default;
/** (WP-TONGUESNEEZE) a time-based emotion's once (its keys: faceLife.json emotions' once, the sneeze), or null. */
export const onceOf = (n) => {
  const O = emotionOf(n)?.once;
  return O && Array.isArray(O.keys) && O.keys.length ? O : null;
};

/** A name for an emotion: a letter, then letters and digits (camelCase as faceLife.json's), at most 32. */
export function emotionName(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  return /^[a-z][a-zA-Z0-9]{0,31}$/.test(t) ? t : null;
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
/**
 * An emotion's entry from what was given (def: { pose, life, shapes, voice, about }), over base's (a built-in's, or the
 * emotion it was made from; its pose whole, not merged): the pose's channels kept in their ranges (0 left out; a side's own,
 * SIDED_KEYS, in SIDE_RANGE), life in the file's ranges (LIFE_RANGES), shapes 0..1, ease (1/s) in its range; WP-TONGUESNEEZE:
 * tongue in TONGUE_RANGES, head in HEAD_RANGE, once (a time-based one's keys) as given.
 */
export function normalizeEmotion(def = {}, base = null) {
  const out = { pose: {} };
  const P = def.pose ?? base?.pose ?? {};
  for (const k of EMOTION_KEYS) if (finite(P[k]) && P[k] !== 0) out.pose[k] = r3(clampTo(k, P[k]));
  for (const k of SIDED_KEYS) if (finite(P[k]) && P[k] !== 0) out.pose[k] = r3(clampTo(k, P[k]));
  const L = def.life ?? base?.life;
  if (L && typeof L === 'object') {
    out.life = {};
    for (const k of LIFE_KEYS) if (finite(L[k])) out.life[k] = r3(Math.max(LIFE_RANGES[k][0], Math.min(LIFE_RANGES[k][1], L[k])));
  }
  const S = def.shapes ?? base?.shapes;
  if (S && typeof S === 'object') out.shapes = {};
  if (S && typeof S === 'object') for (const [k, v] of Object.entries(S)) if (/^[a-zA-Z_]+$/.test(k) && finite(v) && v > 0) out.shapes[k] = r3(Math.min(1, v));
  const ease = def.ease ?? base?.ease;
  if (finite(ease)) out.ease = r3(Math.max(EASE.range[0], Math.min(EASE.range[1], ease)));
  // (WP-TONGUESNEEZE) the tongue held out, the head's turn, a time-based one's keys: given, else the base's
  const T = def.tongue ?? base?.tongue;
  if (T && typeof T === 'object') {
    const t = {};
    for (const k of ['out', 'up', 'side']) if (finite(T[k]) && T[k] !== 0) t[k] = r3(Math.max(TONGUE_RANGES[k][0], Math.min(TONGUE_RANGES[k][1], T[k])));
    if (Object.keys(t).length) out.tongue = t;
  }
  const H = def.head ?? base?.head;
  if (Array.isArray(H) && H.length === 3 && H.every(finite) && H.some((v) => v !== 0)) out.head = H.map((v) => r3(Math.max(HEAD_RANGE[0], Math.min(HEAD_RANGE[1], v))));
  const O = def.once ?? base?.once;
  if (O && typeof O === 'object' && Array.isArray(O.keys) && O.keys.length) out.once = clone(O);
  const voice = def.voice ?? base?.voice;
  if (typeof voice === 'string' && voice) out.voice = voice;
  const about = def.about ?? base?.about;
  if (typeof about === 'string' && about) out.about = about.slice(0, 200);
  return out;
}

/** The face test's voice for it (faceTest.json speech.voices): the entry's own, a built-in's as shipped. */
function voiceFor(name, e) {
  const V = FACE_TEST.speech?.voices;
  if (!V) return;
  if (e?.voice) V[name] = e.voice;
  else if (!isBuiltIn(name)) delete V[name];
}
const BUILT_IN_VOICES = clone(FACE_TEST.speech?.voices ?? {});

const notify = (name, e) => {
  for (const fn of LISTEN) {
    try {
      fn(name, e);
    } catch {
      /* (a listener's fault is its own) */
    }
  }
};

/** Put an entry in the table (no keeping, no checks: the file's, the browser's, defineEmotion's). */
function put(name, def) {
  const base = isBuiltIn(name) ? BUILT_IN[name] : null;
  const e = normalizeEmotion(def, base);
  e.shapes ??= {};
  CUSTOM[name] = normalizeEmotion(def);
  LIFE.emotions[name] = e;
  voiceFor(name, e);
  notify(name, e);
  return e;
}

/**
 * A new emotion, or one changed (a built-in tweaked): name (emotionName's), def { pose, life, shapes, voice, about }.
 * o.keep (default true): kept in this browser (o.storage, localStorage) until exported into the file. → the entry.
 */
export function defineEmotion(name0, def = {}, o = {}) {
  const name = emotionName(name0);
  if (!name) throw new Error(`An emotion's name: a letter, then letters and digits (${JSON.stringify(name0)}).`);
  const e = put(name, def);
  if (o.keep !== false) keepEmotions(o.storage);
  return e;
}

/** An emotion taken away (a built-in: put back as faceLife.json has it). → whether there was one. */
export function removeEmotion(name, o = {}) {
  if (!isEdited(name)) return false;
  delete CUSTOM[name];
  if (isBuiltIn(name)) {
    LIFE.emotions[name] = clone(BUILT_IN[name]);
    if (FACE_TEST.speech?.voices) {
      if (BUILT_IN_VOICES[name]) FACE_TEST.speech.voices[name] = BUILT_IN_VOICES[name];
      else delete FACE_TEST.speech.voices[name];
    }
    notify(name, LIFE.emotions[name]);
  } else {
    delete LIFE.emotions[name];
    voiceFor(name, null);
    notify(name, null);
  }
  if (o.keep !== false) keepEmotions(o.storage);
  return true;
}

/** fn(name, entry | null) on every change. → off(). */
export function onEmotionChange(fn) {
  LISTEN.add(fn);
  return () => LISTEN.delete(fn);
}

/** The file (faceEmotions.json) with this browser's emotions in it: what the editor exports. */
export function emotionFile() {
  return { ...clone(FILE), emotions: customEmotions() };
}
export const emotionFileText = () => JSON.stringify(emotionFile(), null, 2) + '\n';

/**
 * (WP-FACEEDIT) What the project's file is to hold: the emotions made and tweaked (its emotions key; files/rulesToProject.js
 * saveEmotionsToProject writes it through the dev server, scripts/devRules.mjs).
 */
export const emotionsToSave = () => customEmotions();
/**
 * (WP-FACEEDIT) The file written with these emotions: the file as loaded now has them (so this browser keeps nothing more
 * for them: keepEmotions compares with the file's), the browser's kept list written again.
 */
export function emotionsSaved(emotions, o = {}) {
  FILE.emotions = clone(emotions ?? {});
  keepEmotions(o.storage);
  return Object.keys(FILE.emotions);
}

const store = (s) => s ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
/** This browser's emotions written (only those that differ from the file's). */
export function keepEmotions(storage) {
  const S = store(storage);
  if (!S) return false;
  const mine = {};
  for (const [k, v] of Object.entries(CUSTOM)) if (JSON.stringify(v) !== JSON.stringify(FILE.emotions?.[k] && normalizeEmotion(FILE.emotions[k]))) mine[k] = v;
  const gone = Object.keys(FILE.emotions ?? {}).filter((k) => !isEdited(k));
  try {
    S.setItem(FILE.kept, JSON.stringify({ v: 1, emotions: mine, removed: gone }));
    return true;
  } catch {
    return false;
  }
}
/** This browser's emotions read into the table (at load). → how many. */
export function loadKeptEmotions(storage) {
  const S = store(storage);
  if (!S) return 0;
  let K = null;
  try {
    K = JSON.parse(S.getItem(FILE.kept) ?? 'null');
  } catch {
    K = null;
  }
  if (!K || typeof K !== 'object') return 0;
  let n = 0;
  for (const k of Array.isArray(K.removed) ? K.removed : []) if (removeEmotion(k, { keep: false })) n++;
  for (const [k, v] of Object.entries(K.emotions ?? {})) {
    if (!emotionName(k) || !v || typeof v !== 'object') continue;
    put(k, v);
    n++;
  }
  return n;
}

// the file's emotions, then this browser's, before any reader builds its table from faceLife.json's
for (const [k, v] of Object.entries(FILE.emotions ?? {})) if (emotionName(k) && v && typeof v === 'object') put(k, v);
loadKeptEmotions();

/* ---------------------------------------------------------------- the handles */

/** The handles, each side its own: [{ id, key, label, at, side (1 his left, -1 his right, 0 the middle), pose, rest }]. */
export const FACE_HANDLES = Object.entries(FILE.handles).flatMap(([key, H]) => {
  const one = (id, side, at) => ({ id, key, label: H.label + (side > 0 ? ' (his left)' : side < 0 ? ' (his right)' : ''), at, side, pose: H.pose ?? {}, rest: H.rest ?? {} });
  return H.mirror ? [one(key + '_L', 1, [...H.at]), one(key + '_R', -1, [-H.at[0], H.at[1], H.at[2]])] : [one(key, 0, [...H.at])];
});

/**
 * A screen drag into the head's frame: sx, sy the screen offsets (px, [dx, dy]) of +1 cm along the head's x and y at the
 * handle, d the drag (px). → [x, y] (m), or null when the head's x and y are seen edge on.
 */
export function screenToHead(sx, sy, d) {
  const det = sx[0] * sy[1] - sx[1] * sy[0];
  if (Math.abs(det) < 1e-6) return null;
  const a = (d[0] * sy[1] - d[1] * sy[0]) / det, b = (sx[0] * d[1] - sx[1] * d[0]) / det;
  return [a * 0.01, b * 0.01];
}

/** A drag's amount along an axis: x out from the middle on a mirrored handle. */
const along = (handle, ax, dh) => (ax === 'x' ? dh[0] * (handle.side || 1) : dh[1]);

/**
 * The pose (channel → value) moved by a handle's drag dh ([x, y] head-local m). o.sided (WP-EMOTE2: the mirror off): a
 * handle on one side moves that side's own channel (sideKey's: browInL, cornerR, …) where the channel has one. → a new pose.
 */
export function dragPose(pose, handle, dh, o = {}) {
  const out = { ...pose };
  for (const ax of ['x', 'y']) {
    const m = handle.pose?.[ax];
    if (!m) continue;
    const ch = (o.sided && sideKey(m[0], handle.side)) || m[0], g = m[1];
    out[ch] = r3(clampTo(ch, (out[ch] ?? 0) + along(handle, ax, dh) * g));
  }
  return out;
}

/** The face's sliders (looks.face) moved by a handle's drag at rest. fields: key → { min, max }. → a new face. */
export function dragFace(face, handle, dh, fields = {}) {
  const out = { ...(face ?? {}) };
  for (const ax of ['x', 'y']) {
    const m = handle.rest?.[ax];
    if (!m) continue;
    const [k, g] = m;
    const F = fields[k] ?? { min: -1, max: 1 };
    out[k] = r3(Math.max(F.min, Math.min(F.max, (out[k] ?? 0) + along(handle, ax, dh) * g)));
  }
  return out;
}

/** Where a handle is drawn (head-local m): its point moved by what its pose channels (and its side's own) and sliders are now. */
export function handleAt(handle, pose = {}, face = {}) {
  const p = [...handle.at];
  for (const [ax, i] of [['x', 0], ['y', 1]]) {
    let d = 0;
    const m = handle.pose?.[ax], s = handle.rest?.[ax];
    if (m && m[1]) d += ((pose[m[0]] ?? 0) + (pose[sideKey(m[0], handle.side)] ?? 0)) / m[1];
    if (s && s[1]) d += (face?.[s[0]] ?? 0) / s[1];
    p[i] += ax === 'x' ? d * (handle.side || 1) : d;
  }
  return p;
}

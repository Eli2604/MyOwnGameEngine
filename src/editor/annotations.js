/**
 * Spatial annotations (TODO 43; PLAN3 FN): notes placed in the world and the editor, for the user and
 * the AI assistant (docs/engine/assistant-architecture.md). Data only here (no three.js, no DOM), so
 * the editor (editor/annotationsUi.js: the 📌 Note tool, the list, the pins in the view), the
 * assistant's tools (editor/assistantApi.js) and the tests share it.
 *
 * Kept with the scene: `scene.annotations`, an array of notes (left out while there are none, so an
 * old scene file loads and saves unchanged; editor/sceneFile.js carries it as any field of the scene).
 *
 *   {
 *     id: 'n1',
 *     target: { kind, ref, offset, part?, time?, place? }
 *         kind 'object'   pinned to an object: ref its uid (a `uid` the note gives the object's node,
 *                         kept with it in the scene file); offset [x, y, z] m from its origin in its
 *                         own frame (turned with it): the note follows it when it moves or turns
 *         kind 'terrain'  a place on the ground (a terrain's or the world's): offset [0, h, 0], h m
 *                         over the ground at `position` (the ground raised or dug: the note stays on it)
 *         kind 'point'    a fixed point of the world (position)
 *         kind 'rig'      a part of a rig: ref the agent's name, part a bone or region ('head', 'foreArmL'…)
 *         kind 'clip'     a moment of an animation clip: ref its id, time s
 *         kind 'film'     a moment of the film: ref the sequence's name or a beat's id, time s
 *         place           the place (zone) of a world of places it is in; null: the scene's one
 *     position: [x, y, z] | null     where it is in the world (m; an object's note: where it was last seen)
 *     text: '…',                     a short text (≤ 2000 characters)
 *     sketch: { strokes: [[[u, v], …], …], size } | null
 *                                    a few strokes drawn on screen, kept in the note's own plane: u, v in
 *                                    -1 … 1 across a square of `size` m that faces the eye
 *     author: 'user' | 'assistant',
 *     status: 'open' | 'question' | 'done',
 *     created, updated: ISO times,
 *     thread: [{ author, text, at }]  the replies
 *   }
 *
 * Editing the notes is one undo step each (changeNotes: an entry of its own on the editor's undo stack,
 * the world not rebuilt).
 */

export const NOTE_KINDS = ['object', 'terrain', 'point', 'rig', 'clip', 'film'];
export const NOTE_STATUSES = ['open', 'question', 'done'];
export const NOTE_AUTHORS = ['user', 'assistant'];
/** The parts of a rig a note may name (the bones of sim/body.js's figure, and its regions). */
export const RIG_PARTS = ['head', 'neck', 'chest', 'spine', 'hips', 'face', 'hair', 'torso', 'arms', 'legs', ...['L', 'R'].flatMap((s) => ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot'].map((b) => b + s))];
/** Text and sketch limits. */
export const NOTE_LIMITS = { text: 2000, strokes: 24, points: 400, thread: 100 };

const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const vec3 = (v) => (Array.isArray(v) && v.length === 3 && v.every((q) => typeof q === 'number' && Number.isFinite(q)) ? v.map(r3) : null);
const text = (v, max = NOTE_LIMITS.text) => String(v ?? '').slice(0, max);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** The scene's notes (an empty list when it has none: not written into it). */
export function notesOf(scene) {
  return Array.isArray(scene?.annotations) ? scene.annotations : [];
}
/** The notes put into the scene (none: the field left out, as an old file has it). */
export function setNotes(scene, list) {
  if (list?.length) scene.annotations = list;
  else delete scene.annotations;
}

/** A sketch made sound: at most NOTE_LIMITS of strokes and points, u and v in -1 … 1. */
export function normalizeSketch(s) {
  const strokes = (Array.isArray(s?.strokes) ? s.strokes : Array.isArray(s) ? s : [])
    .slice(0, NOTE_LIMITS.strokes)
    .map((st) => (Array.isArray(st) ? st : []).filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, NOTE_LIMITS.points).map(([u, v]) => [r3(Math.max(-1, Math.min(1, u))), r3(Math.max(-1, Math.min(1, v)))]))
    .filter((st) => st.length >= 2);
  return strokes.length ? { strokes, size: Math.max(0.2, Math.min(20, num(s?.size, 1.5))) } : null;
}

/** A note made sound (an old or hand-edited one): every field there, of its kind. */
export function normalizeNote(n, k = 0) {
  const t = n?.target ?? {};
  const kind = NOTE_KINDS.includes(t.kind) ? t.kind : 'point';
  const target = { kind, ref: t.ref === undefined || t.ref === null ? null : String(t.ref), offset: vec3(t.offset) };
  if (t.part) target.part = String(t.part);
  if (Number.isFinite(t.time)) target.time = r3(Math.max(0, t.time));
  if (typeof t.place === 'string' && t.place) target.place = t.place;
  const now = new Date(0).toISOString();
  return {
    id: typeof n?.id === 'string' && n.id ? n.id : `n${k + 1}`,
    target,
    position: vec3(n?.position),
    text: text(n?.text),
    sketch: normalizeSketch(n?.sketch),
    author: NOTE_AUTHORS.includes(n?.author) ? n.author : 'user',
    status: NOTE_STATUSES.includes(n?.status) ? n.status : 'open',
    created: typeof n?.created === 'string' ? n.created : now,
    updated: typeof n?.updated === 'string' ? n.updated : typeof n?.created === 'string' ? n.created : now,
    thread: (Array.isArray(n?.thread) ? n.thread : []).slice(0, NOTE_LIMITS.thread).map((r) => ({ author: NOTE_AUTHORS.includes(r?.author) ? r.author : 'user', text: text(r?.text), at: typeof r?.at === 'string' ? r.at : now })),
  };
}
export function normalizeNotes(list) {
  const out = (Array.isArray(list) ? list : []).map(normalizeNote);
  // (ids unique)
  const seen = new Set();
  for (const n of out) {
    while (seen.has(n.id)) n.id = nextNoteId(out);
    seen.add(n.id);
  }
  return out;
}

/** A new note's id: n<k>, one more than the highest. */
export function nextNoteId(list) {
  let m = 0;
  for (const n of list ?? []) {
    const k = /^n(\d+)$/.exec(n?.id ?? '');
    if (k) m = Math.max(m, +k[1]);
  }
  return `n${m + 1}`;
}

/** An object's node given a uid for notes to name it by (kept if it has one). */
export function ensureUid(node, taken = () => false) {
  if (typeof node.uid === 'string' && node.uid) return node.uid;
  let u;
  do u = `o${Math.random().toString(36).slice(2, 8)}`;
  while (taken(u));
  node.uid = u;
  return u;
}
/** The object a note's ref names, in the editor's entries (flattenObjects): its index, or -1. */
export function objectIndex(entries, uid) {
  if (!uid) return -1;
  return entries.findIndex((e) => e.node?.uid === uid);
}

/**
 * Where a note is in the world now ([x, y, z] m), or null (a rig part, a clip's moment).
 * W: { entries, rec(k) → { x, z, rotation } (the object's record in the world), originY(k), groundY(x, z) }.
 * An object's note: its origin and turn now, with its offset; the object gone: where it was last seen.
 */
export function notePosition(n, W = {}) {
  const t = n.target ?? {};
  if (t.kind === 'object') {
    const k = objectIndex(W.entries ?? [], t.ref);
    if (k >= 0) {
      const e = W.entries[k];
      const rec = W.rec?.(k) ?? e.node;
      const oy = W.originY?.(k) ?? (typeof rec.y === 'number' ? rec.y : 0);
      const [ox, oy2, oz] = t.offset ?? [0, 1.5, 0];
      const a = (num(rec.rotation) * Math.PI) / 180;
      // (turned with it about the vertical: rotationMatrix's sense, models/composite.js)
      const c = Math.cos(a), s = Math.sin(a);
      return [r3(num(rec.x) + c * ox + s * oz), r3(oy + oy2), r3(num(rec.z) - s * ox + c * oz)];
    }
    return n.position ? [...n.position] : null;
  }
  if (t.kind === 'terrain' && n.position) {
    const [x, , z] = n.position;
    const g = W.groundY ? W.groundY(x, z) : n.position[1] - (t.offset?.[1] ?? 0);
    return [x, r3(g + (t.offset?.[1] ?? 0)), z];
  }
  return n.position ? [...n.position] : null;
}
/** An object's offset for a note at world point p (its frame: turned back by its rotation). */
export function offsetFrom(p, rec, originY) {
  const a = (num(rec.rotation) * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const dx = p[0] - num(rec.x), dz = p[2] - num(rec.z);
  return [r3(c * dx - s * dz), r3(p[1] - originY), r3(s * dx + c * dz)];
}

/** The notes of a place (zone) of the scene (place null: the scene's own, and those of no place). */
export function notesHere(list, place = null) {
  return list.filter((n) => (n.target?.place ?? null) === (place ?? null));
}

/**
 * The notes filtered: { status (one, or 'unresolved': open and question), author, kind, near: [x, z],
 * radius (m, default 15), positions: Map(note → [x, y, z]) }.
 */
export function filterNotes(list, f = {}) {
  return list.filter((n) => {
    if (f.status === 'unresolved' ? n.status === 'done' : f.status && f.status !== 'all' && n.status !== f.status) return false;
    if (f.author && f.author !== 'all' && n.author !== f.author) return false;
    if (f.kind && n.target?.kind !== f.kind) return false;
    if (f.near) {
      const p = f.positions?.get(n) ?? n.position;
      if (!p || Math.hypot(p[0] - f.near[0], p[2] - f.near[1]) > (f.radius ?? 15)) return false;
    }
    return true;
  });
}

/** A note in a few words, for the list and the assistant: { id, status, author, kind, text, at, … }. */
export function noteBrief(n, pos = null) {
  const t = n.target;
  return {
    id: n.id,
    status: n.status,
    author: n.author,
    kind: t.kind,
    text: n.text.length > 160 ? `${n.text.slice(0, 157)}…` : n.text,
    ...(pos ?? n.position ? { at: pos ?? n.position } : {}),
    ...(t.part ? { part: t.part } : {}),
    ...(t.time !== undefined ? { time: t.time } : {}),
    ...(t.kind === 'rig' || t.kind === 'clip' || t.kind === 'film' ? { ref: t.ref } : {}),
    ...(t.place ? { place: t.place } : {}),
    ...(n.sketch ? { sketch: n.sketch.strokes.length } : {}),
    ...(n.thread.length ? { replies: n.thread.length } : {}),
  };
}

/** A label for a note's pin: its mark and its text's start. */
export const STATUS_MARK = { open: '📌', question: '❓', done: '✔' };
export function noteLabel(n, max = 40) {
  const t = n.text.replace(/\s+/g, ' ').trim() || (n.sketch ? '(a sketch)' : '(no text)');
  return `${STATUS_MARK[n.status] ?? '📌'} ${t.length > max ? `${t.slice(0, max - 1)}…` : t}`;
}

// ------------------------------------------------------------------ edits (on a list: a copy or the live one)

/** A new note into the list (fields: target, position, text, sketch, author, status). → the note. */
export function addNote(list, fields = {}, now = new Date().toISOString()) {
  const n = normalizeNote({ ...fields, id: nextNoteId(list), created: now, updated: now, thread: [] });
  list.push(n);
  return n;
}
export function findNote(list, id) {
  const n = list.find((q) => q.id === id);
  if (!n) throw new Error(`No annotation "${id}"${list.length ? ` (there are: ${list.map((q) => q.id).join(', ')})` : ' (the scene has none)'}.`);
  return n;
}
/** A note's text, sketch, status or target changed (what is given). */
export function editNote(list, id, fields = {}, now = new Date().toISOString()) {
  const n = findNote(list, id);
  if (fields.text !== undefined) n.text = text(fields.text);
  if (fields.sketch !== undefined) n.sketch = normalizeSketch(fields.sketch);
  if (fields.status !== undefined) {
    if (!NOTE_STATUSES.includes(fields.status)) throw new Error(`A status is one of ${NOTE_STATUSES.join(', ')}.`);
    n.status = fields.status;
  }
  if (fields.target) n.target = normalizeNote({ target: fields.target }).target;
  if (fields.position !== undefined) n.position = vec3(fields.position);
  n.updated = now;
  return n;
}
/** A reply in a note's thread (and its status, if given). */
export function replyNote(list, id, { author = 'user', text: t, status } = {}, now = new Date().toISOString()) {
  const n = findNote(list, id);
  if (n.thread.length >= NOTE_LIMITS.thread) throw new Error('This note’s thread is full.');
  n.thread.push({ author: NOTE_AUTHORS.includes(author) ? author : 'user', text: text(t), at: now });
  if (status) editNote(list, id, { status }, now);
  n.updated = now;
  return n;
}
/** A note marked done (with a last word in its thread, if given). */
export function resolveNote(list, id, { author = 'user', text: t } = {}, now = new Date().toISOString()) {
  if (t) replyNote(list, id, { author, text: t }, now);
  return editNote(list, id, { status: 'done' }, now);
}
export function deleteNote(list, id) {
  const n = findNote(list, id);
  list.splice(list.indexOf(n), 1);
  return n;
}

/**
 * A change of the scene's notes as one undo step on the editor's stack (editor/editor.js pushUndo: an
 * entry of its own, the world not rebuilt): fn(list) changes a copy; → what fn returned.
 * ed: the editor (ctx.scene, pushUndo, files, annotations: the view's pins and list refreshed).
 */
export function changeNotes(ed, label, fn) {
  const scene = () => ed.ctx.scene;
  const before = clone(notesOf(scene()));
  const list = clone(before);
  const r = fn(list);
  const after = clone(list);
  const put = (v) => {
    setNotes(scene(), clone(v));
    ed.files?.changed?.();
    ed.annotations?.refresh?.();
  };
  put(after);
  const entry = { label, notes: true, undo: () => put(before), redo: () => put(after) };
  if (ed.pushUndo) ed.pushUndo(entry);
  else (ed.undo ??= []).push(entry);
  return r;
}

/**
 * The open notes near the selection (or all open ones, the nearest first), as lines for the
 * assistant's system prompt: [{ id, status, author, text, at, about }].
 */
export function notesContext(list, { near = null, radius = 25, max = 8, positions = null, about = null } = {}) {
  let L = list.filter((n) => n.status !== 'done');
  const pos = (n) => positions?.get(n) ?? n.position;
  if (near) {
    const d = (n) => (pos(n) ? Math.hypot(pos(n)[0] - near[0], pos(n)[2] - near[1]) : Infinity);
    const close = L.filter((n) => d(n) <= radius).sort((a, b) => d(a) - d(b));
    L = close.length ? close : L;
  }
  return L.slice(0, max).map((n) => ({ ...noteBrief(n, pos(n)), ...(about ? { about: about(n) } : {}) }));
}

/**
 * The ground at a point of the world as built (m): the lowest first air over solid round it, a metre
 * each way (as editor/assistantApi.js groundY: beside a wall, the floor, not the wall's top). 0 without one.
 */
export function groundYOf(w, x, z) {
  if (!w?.mat || !w.idx) return 0;
  const col = (cx, cz) => {
    if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return Infinity;
    for (let y = 1; y < w.ny; y++) if (!w.mat[w.idx(cx, y, cz)] && w.mat[w.idx(cx, y - 1, cz)]) return y * w.h;
    return Infinity;
  };
  const d = Math.max(1, Math.round(1 / w.h));
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  let g = Infinity;
  for (const [i, k] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) g = Math.min(g, col(cx + i, cz + k));
  return Number.isFinite(g) ? g : 0;
}

/** A pin's height in the view (m) at d m from the eye: a little larger far off, never past `max`; 0 past `range` (hidden). */
export const PIN = { base: 0.45, per: 0.03, max: 3, range: 90 };
export function pinSize(d, P = PIN) {
  if (!(d < P.range)) return 0;
  return Math.min(P.max, P.base + d * P.per);
}

/** The objects' uids taken off a copy (a duplicate is another object: notes stay with the first). */
export function stripUids(node) {
  if (!node || typeof node !== 'object') return node;
  delete node.uid;
  for (const k of node.children ?? []) stripUids(k);
  return node;
}

/**
 * The object's tracks of a clip that keeps one, keyed in the Rig's clip editor (FEAT-456 WP-DOORS2;
 * docs/engine/editor/animation-editor.md#the-objects-tracks-in-the-clip-editor): how far the door is open (or the curtain
 * drawn aside), where his feet go (the travel), how much each hand is on it and whether a held thing (the phone, FEAT-458) is
 * in his hand, against the clip's time. Read from
 * src/files/rules/clipObjects.json; an edit is laid over it (sim/clipObjects.js setClipObjectTracks: the Rig's stage
 * shows the object moving so at once, rig/clipObjectPreview.js) and kept in this browser (localStorage), or copied out
 * as the rules file's entry.
 *
 *   loadClipObjectEdits(storage?)      the edits kept in this browser laid over the rules (the Rig's mount) → how many
 *   clipObjectEdits(name, o?)          the editor's handle on clip name's tracks, or null (it keeps no object):
 *     .length                          the clip's length (s)
 *     .tracks()                        [{ id, label, ch: [labels], min, max, keys: [[t, …v]] }] (those the clip has)
 *     .valueAt(id, t)                  the track's values at t
 *     .setKey(id, t, vals)             a key at t (one there already: its values)
 *     .removeKey(id, t)                the key at t out (not the last) → whether one was
 *     .save() / .reset() / .edited()   kept in this browser; back to the rules' (the kept edit dropped too)
 *     .json()                          the clip's entry with its tracks as they are now (for clipObjects.json)
 */
import { clipObjectOf, clipObjectTracks, setClipObjectTracks, clipLength, keyAt, travelAt, CLIP_OBJECT_RULES } from '../sim/clipObjects.js';

export const CLIP_OBJECT_EDITS_KEY = 'rig.clipObjects.v1';

/** The tracks an object clip may have: its id, what it is, its channels, the sliders' range. */
export const OBJECT_TRACKS = [
  { id: 'open', label: 'Open (0 shut … 1 open)', ch: ['open'], min: 0, max: 1 },
  { id: 'gather', label: 'Drawn aside (0 hanging … 1 gathered)', ch: ['gather'], min: 0, max: 1 },
  { id: 'travel', label: 'His feet (the step the clip carries him, m)', ch: ['x (his left)', 'z (ahead)'], min: -2, max: 4 },
  // (FEAT-458 WP-PHONECALL: a thing held in his hand, the phone: shown from 0.5)
  { id: 'held', label: 'In his hand (0 in his pocket … 1 in his hand)', ch: ['held'], min: 0, max: 1 },
  { id: 'hand', label: 'The hand on it (its weight)', ch: ['hand'], min: 0, max: 1 },
  { id: 'hand2', label: 'The other hand on it (a double door)', ch: ['hand 2'], min: 0, max: 1 },
];
const TIME_EPS = 0.02;

function readAll(storage) {
  try {
    const raw = storage?.getItem?.(CLIP_OBJECT_EDITS_KEY);
    const J = raw ? JSON.parse(raw) : null;
    return J && typeof J === 'object' && J.clips && typeof J.clips === 'object' ? J.clips : {};
  } catch {
    return {};
  }
}
function writeAll(storage, clips) {
  try {
    storage?.setItem?.(CLIP_OBJECT_EDITS_KEY, JSON.stringify({ format: 'rig.clipObjects', version: 1, clips }));
    return true;
  } catch {
    return false;
  }
}

/** The edits kept in this browser laid over the rules' tracks: how many clips. */
export function loadClipObjectEdits(storage = globalThis.localStorage) {
  let n = 0;
  for (const [name, tracks] of Object.entries(readAll(storage))) if (setClipObjectTracks(name, tracks)) n++;
  return n;
}

/** The clip editor's handle on clip name's object tracks, or null (no object kept). o: { storage }. */
export function clipObjectEdits(name, o = {}) {
  if (!clipObjectOf(name) || !CLIP_OBJECT_RULES.clips?.[name]) return null;
  const storage = o.storage ?? globalThis.localStorage;
  const cur = () => clipObjectTracks(name) ?? {};
  const length = clipLength(name) || 1;
  const put = (T) => setClipObjectTracks(name, { open: T.open, gather: T.gather, travel: T.travel, held: T.held, hand: T.hand, hand2: T.hand2 });
  return {
    name,
    length,
    label: clipObjectOf(name).label ?? name,
    type: clipObjectOf(name).object?.type ?? null,
    tracks() {
      const T = cur();
      return OBJECT_TRACKS.filter((d) => Array.isArray(T[d.id]) && T[d.id].length).map((d) => ({ ...d, keys: T[d.id] }));
    },
    valueAt(id, t) {
      const K = cur()[id];
      if (!K) return [];
      return id === 'travel' ? travelAt(K, t) : [keyAt(K, t)];
    },
    setKey(id, t, vals) {
      const T = cur();
      const K = T[id];
      if (!K) return false;
      const tt = Math.max(0, Math.min(length, +t || 0));
      const v = vals.map((x) => +(+x).toFixed(4));
      const i = K.findIndex((q) => Math.abs(q[0] - tt) < TIME_EPS);
      if (i >= 0) K[i] = [K[i][0], ...v];
      else K.push([+tt.toFixed(3), ...v]);
      K.sort((a, b) => a[0] - b[0]);
      return put(T);
    },
    removeKey(id, t) {
      const T = cur();
      const K = T[id];
      if (!K || K.length < 2) return false;
      const i = K.findIndex((q) => Math.abs(q[0] - t) < TIME_EPS);
      if (i < 0) return false;
      K.splice(i, 1);
      return put(T);
    },
    edited: () => !!cur().edited,
    save() {
      const all = readAll(storage);
      const T = cur();
      all[name] = { open: T.open, gather: T.gather, travel: T.travel, held: T.held, hand: T.hand, hand2: T.hand2 };
      for (const k of Object.keys(all[name])) if (!all[name][k]) delete all[name][k];
      return writeAll(storage, all);
    },
    reset() {
      setClipObjectTracks(name, null);
      const all = readAll(storage);
      delete all[name];
      return writeAll(storage, all);
    },
    json() {
      const C = clipObjectOf(name);
      return JSON.stringify({ [name]: C }, null, 2);
    },
  };
}

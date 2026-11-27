import { evalKeys } from '../operator/animAdjust.js';

/**
 * Editing a clip in the Rig, step by step (rig/stage.js's transport and Clips folder, the clip
 * editor's Keys section: editor/clipEditor.js). No three.js, no DOM: the tests drive it as it is.
 *
 *   ClipHistory     undo and redo per edit (Ctrl+Z / Ctrl+Y, ↶ ↷ on the transport bar): the clip's
 *                   state after each edit kept as JSON; a drag or a slider's run of changes, each
 *                   within `merge` ms of the last, is one step; cut() ends a step (a drag let go).
 *                   undo / redo put a kept state back into the same clip object (it is the one
 *                   played: operator/rig.js OVERRIDE, CUSTOM), so whoever holds it sees it.
 *   keyTimes(c)     every phase a key is at, over all its channels (the bones, the root, the IK)
 *   the keys picked (a set of phases, several at once) moved, copied and pasted, deleted or scaled
 *   in time: moveKeys, copyKeys / pasteKeys, deleteKeys, scaleKeys. A key is picked by its phase:
 *   all the channels' keys at that phase go together (the whole pose there).
 */
const SNAP = 1e-3;
const near = (a, b) => Math.abs(a - b) < SNAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class ClipHistory {
  /** clip: the clip as it is now (the first state); o.max: how many steps kept (60); o.merge: ms (350). */
  constructor(clip = null, o = {}) {
    this.max = o.max ?? 60;
    this.merge = o.merge ?? 350;
    this.undoS = [];
    this.redoS = [];
    this.cur = clip ? JSON.stringify(clip) : null;
    this.last = -Infinity;
    this.open = false;
  }
  /** Start again from clip as it is (no steps). */
  reset(clip) {
    this.undoS.length = 0;
    this.redoS.length = 0;
    this.cur = JSON.stringify(clip);
    this.last = -Infinity;
    this.open = false;
    return this;
  }
  /**
   * After an edit: the clip as it is now kept. A change within `merge` ms of the last one (and
   * no cut() between) is part of the same step. → whether a new step was made.
   */
  commit(clip, now = Date.now()) {
    const j = JSON.stringify(clip);
    if (j === this.cur) return false;
    const same = this.open && now - this.last < this.merge;
    this.last = now;
    this.open = true;
    if (same) {
      this.cur = j;
      return false;
    }
    if (this.cur != null) this.undoS.push(this.cur);
    if (this.undoS.length > this.max) this.undoS.shift();
    this.redoS.length = 0;
    this.cur = j;
    return true;
  }
  /** The step ends here (a drag let go, a button): the next change is a new one. */
  cut() {
    this.open = false;
    return this;
  }
  get canUndo() {
    return this.undoS.length > 0;
  }
  get canRedo() {
    return this.redoS.length > 0;
  }
  /** The clip back one step (in place). → whether it was. */
  undo(clip) {
    if (!this.undoS.length) return false;
    this.redoS.push(this.cur);
    this.cur = this.undoS.pop();
    restore(clip, this.cur);
    this.open = false;
    return true;
  }
  /** The step undone done again (in place). */
  redo(clip) {
    if (!this.redoS.length) return false;
    this.undoS.push(this.cur);
    this.cur = this.redoS.pop();
    restore(clip, this.cur);
    this.open = false;
    return true;
  }
}
/** A kept state (JSON) put back into the clip object itself. */
export function restore(clip, json) {
  const s = JSON.parse(json);
  for (const k of Object.keys(clip)) if (!(k in s)) delete clip[k];
  Object.assign(clip, s);
  return clip;
}

/* ---------- the keys, several at once ---------- */
/** Every key list of a clip: [list, its width (values after the phase), its value with no keys]. */
export function keyLists(c) {
  const L = [];
  for (const B of Object.values(c.bones ?? {})) L.push([B.keys, 3, [0, 0, 0]]);
  if (c.root) L.push([c.root, 6, [0, 0, 0, 0, 0, 0]]);
  for (const I of Object.values(c.ik ?? {})) L.push([I.keys, 4, null]);
  return L;
}
/** Every phase a key is at (sorted, near ones as one). */
export function keyTimes(c) {
  const t = [];
  for (const [K] of keyLists(c)) for (const k of K) if (!t.some((x) => near(x, k[0]))) t.push(k[0]);
  return t.sort((a, b) => a - b);
}
const picked = (sel, u) => sel.some((s) => near(s, u));
const tidy = (K) => {
  K.sort((a, b) => a[0] - b[0]);
  // (two keys at one phase: the one moved there wins: it was put last)
  for (let i = K.length - 1; i > 0; i--) if (near(K[i][0], K[i - 1][0])) K.splice(K[i].moved ? i - 1 : i, 1);
  for (const k of K) delete k.moved;
  return K;
};
/** Drop the lists left empty (a bone, an IK end with no keys). */
function prune(c) {
  for (const [b, B] of Object.entries(c.bones ?? {})) if (!B.keys.length) delete c.bones[b];
  for (const [t, I] of Object.entries(c.ik ?? {})) if (!I.keys.length) delete c.ik[t];
  return c;
}
/** The picked keys moved by du (phase; kept within 0..1). → the picked phases where they are now. */
export function moveKeys(c, sel, du) {
  const out = sel.map((u) => clamp(u + du, 0, 1));
  for (const [K] of keyLists(c)) {
    let any = false;
    for (const k of K)
      if (picked(sel, k[0])) {
        k[0] = clamp(k[0] + du, 0, 1);
        k.moved = true;
        any = true;
      }
    if (any) tidy(K);
  }
  return out;
}
/** The picked keys removed. → how many. */
export function deleteKeys(c, sel) {
  let n = 0;
  for (const [K] of keyLists(c))
    for (let i = K.length - 1; i >= 0; i--)
      if (picked(sel, K[i][0])) {
        K.splice(i, 1);
        n++;
      }
  prune(c);
  return n;
}
/**
 * The picked keys scaled in time about pivot (a phase: the first picked by default): k > 1
 * spreads them (slower), k < 1 draws them together (quicker). → the picked phases now.
 */
export function scaleKeys(c, sel, k, pivot = Math.min(...sel)) {
  const f = (u) => clamp(pivot + (u - pivot) * k, 0, 1);
  for (const [K] of keyLists(c)) {
    let any = false;
    for (const x of K)
      if (picked(sel, x[0])) {
        x[0] = f(x[0]);
        x.moved = true;
        any = true;
      }
    if (any) tidy(K);
  }
  return sel.map(f);
}
/**
 * The picked keys copied: each channel's keys at those phases, the phases from the first.
 * → { span, bones: { b: [[du, ...]] }, root: [[du, ...]], ik: { t: [[du, ...]] } }.
 */
export function copyKeys(c, sel) {
  const u0 = Math.min(...sel);
  const take = (K) => K.filter((k) => picked(sel, k[0])).map((k) => [k[0] - u0, ...k.slice(1)]);
  const out = { span: Math.max(...sel) - u0, bones: {}, root: take(c.root ?? []), ik: {} };
  for (const [b, B] of Object.entries(c.bones ?? {})) {
    const K = take(B.keys);
    if (K.length) out.bones[b] = K;
  }
  for (const [t, I] of Object.entries(c.ik ?? {})) {
    const K = take(I.keys);
    if (K.length) out.ik[t] = K;
  }
  return out;
}
/** Keys copied (copyKeys) pasted from phase u on (over what is there). → the phases they are at. */
export function pasteKeys(c, P, u) {
  const at = new Set();
  const put = (K, src) => {
    for (const k of src) {
      const t = clamp(u + k[0], 0, 1);
      at.add(Math.round(t * 1e4) / 1e4);
      const i = K.findIndex((x) => near(x[0], t));
      const key = [t, ...k.slice(1)];
      if (i >= 0) K[i] = key;
      else K.push(key);
    }
    K.sort((a, b) => a[0] - b[0]);
  };
  for (const [b, K] of Object.entries(P.bones ?? {})) put(((c.bones ??= {})[b] ??= { amp: 1, keys: [] }).keys, K);
  if (P.root?.length) put((c.root ??= []), P.root);
  for (const [t, K] of Object.entries(P.ik ?? {})) put(((c.ik ??= {})[t] ??= { keys: [] }).keys, K);
  return [...at].sort((a, b) => a - b);
}
/** The value of a channel list at u (for the tests and the curves). */
export const valueAt = (K, u, loop, rest) => (K.length ? evalKeys(K, u, loop, rest.slice()) : rest.slice());

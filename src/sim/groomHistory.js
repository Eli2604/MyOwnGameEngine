import RULES from '../files/rules/barber.json' with { type: 'json' };

/**
 * One undo/redo history for a whole groom (WP-BARBER, FEAT-419; the user's answer 685, 2026-12-30: "we can groom in multiple
 * steps and go back one step at a time, e.g. beard, scalp, then shave, then dye, then undo the dye; not go back to the
 * beginning and redo three steps"). Each step is the groom as it is after it (a snapshot: anything JSON, kept as its text):
 * painting a zone, the beard's or the hairstyle's base, a region's slider, a shave, a dye, the strands' edits, a groom brush.
 * Undo gives the snapshot before the last step, redo the one after; a new step drops the steps undone.
 *
 *   new GroomHistory(now, { max })  now: the groom at the start (no step back from it)
 *   record(snap, label) → bool       a step, unless snap is the same as now (a stroke that changed nothing is no step)
 *   undo() → snap | null             the groom one step back (null: none)
 *   redo() → snap | null             one step forward again
 *   reset(now)                       the history dropped, now the start (a groom loaded from elsewhere)
 *   canUndo, canRedo, undoLabel, redoLabel, steps (back), ahead (forward), now (the snapshot as it is)
 *
 * Numbers: src/files/rules/barber.json history (max: the steps kept back; the oldest dropped).
 */
export const HISTORY = RULES.history;
const text = (s) => (typeof s === 'string' ? s : JSON.stringify(s ?? null));

export class GroomHistory {
  constructor(now = null, { max = HISTORY.max } = {}) {
    this.max = Math.max(1, max | 0);
    this.reset(now);
  }
  reset(now = null) {
    this.cur = text(now);
    this.back = []; // [{ s (the groom before the step), label }]
    this.fwd = []; // [{ s (the groom after the step undone), label }]
  }
  get now() {
    return JSON.parse(this.cur);
  }
  get canUndo() {
    return this.back.length > 0;
  }
  get canRedo() {
    return this.fwd.length > 0;
  }
  get steps() {
    return this.back.length;
  }
  get ahead() {
    return this.fwd.length;
  }
  get undoLabel() {
    return this.back.at(-1)?.label ?? '';
  }
  get redoLabel() {
    return this.fwd.at(-1)?.label ?? '';
  }
  /** A step: the groom as it is now after it. false (nothing kept) when it is the same as before. */
  record(snap, label = '') {
    const s = text(snap);
    if (s === this.cur) return false;
    this.back.push({ s: this.cur, label: String(label ?? '') });
    if (this.back.length > this.max) this.back.shift();
    this.fwd.length = 0;
    this.cur = s;
    return true;
  }
  undo() {
    const e = this.back.pop();
    if (!e) return null;
    this.fwd.push({ s: this.cur, label: e.label });
    this.cur = e.s;
    return JSON.parse(this.cur);
  }
  redo() {
    const e = this.fwd.pop();
    if (!e) return null;
    this.back.push({ s: this.cur, label: e.label });
    this.cur = e.s;
    return JSON.parse(this.cur);
  }
}

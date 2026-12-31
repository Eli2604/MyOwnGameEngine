/**
 * The cable tools' shared core (WP-OBJCABLE, FEAT-450): what the scene's 🔌 Cable tool
 * (editor/cableTool.js) and the Objects editor's 🔌 Lines tool (objects/objCableTool.js) both do
 * while a line is picked, click by click. No three.js, no DOM: the tools draw and pick, this keeps
 * the path.
 *
 *   isGroundTarget(target)       ground, terrain or nothing solid (the rules' groundTypes)
 *   pickKindFor(setting, target) the node kind a click makes (auto: attach on an object, point elsewhere)
 *   isDoubleClick(prev, now)     the second click of a double click (the rules' time and distance)
 *   pickKeyAction(e)             'cancel' (Esc) | 'finish' (Enter) | 'removeLast' (Backspace, Delete) | null
 *   new CablePicker({ min, pointOf })   the path being picked: nodes, the last click, add, removeLast,
 *                                       reset, points, length, canFinish, summary()
 *
 * The rules (time and distance of a double click, ground types) are the scene tool's,
 * src/files/rules/cableTool.json.
 */
import RULES from '../files/rules/cableTool.json' with { type: 'json' };
import { CABLE_NODE_KINDS } from '../files/cableData.js';

export const PICK_RULES = RULES;

/** A polyline's length (m). */
export function polyLength(pts) {
  let s = 0;
  for (let i = 1; i < (pts?.length ?? 0); i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return s;
}

/** Ground, terrain or nothing solid: a click there makes a point node in auto. */
export function isGroundTarget(target, groundTypes = RULES.groundTypes ?? []) {
  return !target || groundTypes.includes(target.type);
}

/** The node kind a click makes: the setting, or for auto attach on an object and point elsewhere. */
export function pickKindFor(setting, target, kinds = CABLE_NODE_KINDS) {
  if (setting === 'auto' || !kinds.includes(setting)) return isGroundTarget(target) ? 'point' : 'attach';
  return setting;
}

/** Is a click ({ t ms, x, y px }) the second of a double click after prev (the rules' time and distance)? */
export function isDoubleClick(prev, now, rules = RULES.doubleClick) {
  if (!prev || !now || !rules) return false;
  const dt = now.t - prev.t;
  return dt >= 0 && dt <= rules.ms && Math.hypot(now.x - prev.x, now.y - prev.y) <= rules.px;
}

/** A pointer event's stamp for isDoubleClick: { t (ms), x, y (px) }. */
export function clickStamp(e) {
  return { t: e?.timeStamp ?? (typeof performance !== 'undefined' ? performance.now() : Date.now()), x: e?.clientX ?? 0, y: e?.clientY ?? 0 };
}

/** The keys a picking tool answers: Esc cancels, Enter finishes, Backspace or Delete removes the last node. */
export const PICK_KEYS = { Escape: 'cancel', Enter: 'finish', NumpadEnter: 'finish', Backspace: 'removeLast', Delete: 'removeLast' };
export function pickKeyAction(e) {
  return PICK_KEYS[e?.code] ?? PICK_KEYS[e?.key] ?? null;
}

/**
 * The path being picked: its nodes in order (each with its point: `point` for a scene cable's node,
 * `at` for an object line's), the last click (for the double click), at least `min` nodes to finish.
 */
export class CablePicker {
  constructor({ min = 2, pointOf = (n) => n.point ?? n.at, doubleClick = RULES.doubleClick } = {}) {
    this.min = min;
    this.pointOf = pointOf;
    this.doubleClickRules = doubleClick;
    this.nodes = [];
    this.lastClick = null;
  }
  get points() {
    return this.nodes.map(this.pointOf);
  }
  get length() {
    return polyLength(this.points);
  }
  get canFinish() {
    return this.nodes.length >= this.min;
  }
  reset() {
    this.nodes = [];
    this.lastClick = null;
  }
  /** A click came: true when it is the second of a double click (its stamp then cleared), else it is kept. */
  doubleClick(e) {
    const now = clickStamp(e);
    if (isDoubleClick(this.lastClick, now, this.doubleClickRules)) {
      this.lastClick = null;
      return true;
    }
    this.lastClick = now;
    return false;
  }
  /** A node added at the end (not when it falls on the last one, within `eps` m). → whether it was added. */
  add(node, eps = 1e-4) {
    const last = this.nodes[this.nodes.length - 1];
    if (last) {
      const a = this.pointOf(last), b = this.pointOf(node);
      if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= eps) return false;
    }
    this.nodes.push(node);
    return true;
  }
  removeLast() {
    return this.nodes.pop() ?? null;
  }
  /** "n nodes, x m" (the length once there are two). */
  summary() {
    const n = this.nodes.length;
    return `${n} node${n === 1 ? '' : 's'}${n >= 2 ? `, ${this.length.toFixed(2)} m` : ''}`;
  }
}

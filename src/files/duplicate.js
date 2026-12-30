/**
 * ⧉ Duplicate, one way everywhere (WP-DUPLICATE, FEAT-451; the user's question of 2026-12-30: "to make editing a
 * variation easier, can we clone a rig, object, scene or group to start off from?"). Each editor's copy of the item
 * open, made the same way: the Rig's agent (ai/agents.js duplicateAgent), 👥 Groups' group (ai/groups.js
 * duplicateGroup), 📦 Objects' object (objects/library.js duplicateObject), the Scene (editor/fileMenu.js duplicate:
 * a new project, a new scene of its project, a variant of it). The editors' side (the picker's item, a card's
 * right-click, Ctrl+D, the copy saved and opened, Ctrl+Z) is editor/libraryFileMenu.js duplicate and
 * editor/fileMenu.js duplicate; the assistant's `duplicate` tool goes through the first.
 *
 *   DUPLICATE                               the rules (src/files/rules/duplicate.json): label, key, suffix, names' lengths
 *   deepCopy(v)                             a copy sharing nothing with v (JSON data: what the libraries keep)
 *   copyName(name, taken, { kind, max })    "<name> (copy)", else "(copy 2)", "(copy 3)" …, not among taken (any case);
 *                                           a copy's copy counts on: "Crate (copy)" → "Crate (copy 2)", not "(copy) (copy)"
 *   repoint(v, from, to)                    every string equal to from, deep, made to (its own id inside it), in place
 *   keepUnknown(made, src)                  the fields of src a normalizer does not know (deep, plain objects), put back
 *                                           into made: a field another package adds is copied before it is known here
 *   duplicateRecord(src, o)                 the copy: deep, its name copyName's, a fresh id (o.newId) re-pointed inside it,
 *                                           o.normalize's (unknown fields kept) → the record
 *   DuplicateHistory                        the duplicates made, for one undo step each (remember, last, take)
 *
 * No DOM, no three.js (node tests).
 */
import RULES from './rules/duplicate.json' with { type: 'json' };

export const DUPLICATE = RULES;
export const DUPLICATE_LABEL = RULES.label;
export const DUPLICATE_KEY = RULES.key;

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** A copy sharing nothing with v. JSON data (what every library keeps); typed arrays and dates kept by structuredClone. */
export function deepCopy(v) {
  if (v === undefined) return undefined;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(v);
    } catch {
      /* (a function or a DOM node inside: JSON's copy) */
    }
  }
  return JSON.parse(JSON.stringify(v));
}

/** A kind's longest name (the rules'). */
export const maxNameOf = (kind) => RULES.maxName[kind] ?? RULES.maxName.default;

/** The name without a copy's suffix: "Crate (copy 3)" → "Crate". */
export function baseName(name) {
  const s = String(name ?? '').trim();
  const re = new RegExp(`\\s*\\(${RULES.suffix}(?:\\s+\\d+)?\\)$`, 'i');
  return s.replace(re, '').trim() || s;
}

/**
 * The copy's name: "<name> (copy)", else "(copy 2)", "(copy 3)" …, none of them among taken (names, any case). The name
 * cut so the suffix fits the kind's longest name (max, else the rules' for kind).
 */
export function copyName(name, taken = [], { kind = 'default', max = null } = {}) {
  const have = new Set([...taken].map((n) => String(n ?? '').trim().toLowerCase()));
  const lim = max ?? maxNameOf(kind);
  const base0 = baseName(name) || 'Item';
  const at = (n) => {
    const tail = n === 1 ? ` (${RULES.suffix})` : ` (${RULES.suffix} ${n})`;
    return `${base0.slice(0, Math.max(1, lim - tail.length)).trim()}${tail}`;
  };
  if (!have.has(at(1).toLowerCase())) return at(1);
  for (let n = RULES.first; ; n++) if (!have.has(at(n).toLowerCase())) return at(n);
}

/** Every string equal to from (deep) made to, in place; keys too where a map is keyed by it. → v. */
export function repoint(v, from, to) {
  if (from == null || from === to) return v;
  const walk = (x) => {
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        if (x[i] === from) x[i] = to;
        else if (x[i] && typeof x[i] === 'object') walk(x[i]);
      }
    } else if (x && typeof x === 'object') {
      for (const k of Object.keys(x)) {
        const val = x[k];
        if (val === from) x[k] = to;
        else if (val && typeof val === 'object') walk(val);
        if (k === from && !Object.hasOwn(x, to)) {
          x[to] = x[k];
          delete x[k];
        }
      }
    }
    return x;
  };
  return walk(v);
}

/** The fields of src that made lacks (deep, plain objects only: an array or a value made has is made's), put into made. → made. */
export function keepUnknown(made, src) {
  if (!isPlain(made) || !isPlain(src)) return made;
  for (const [k, v] of Object.entries(src)) {
    if (!Object.hasOwn(made, k)) made[k] = deepCopy(v);
    else if (isPlain(made[k]) && isPlain(v)) keepUnknown(made[k], v);
  }
  return made;
}

/**
 * An item's copy: deep (nothing shared with src), named copyName (its name among taken), a fresh id where it has one
 * (newId(name) → the id; re-pointed wherever src named its own id), then normalize's (the library's normalizer:
 * normalizeAgent, normalizeGroup, normalizeEntry), the fields it does not know kept from src.
 *   o: { taken (names), kind, nameKey ('name'), idKey ('id'; null: the name is its id), newId(name), normalize,
 *        extra (fields set on the copy: created …) }
 */
export function duplicateRecord(src, { taken = [], kind = 'default', nameKey = 'name', idKey = 'id', newId = null, normalize = null, extra = null } = {}) {
  if (!src || typeof src !== 'object') return null;
  const c = deepCopy(src);
  c[nameKey] = copyName(src[nameKey], taken, { kind });
  if (idKey && src[idKey] != null) {
    const id = newId ? newId(c[nameKey]) : undefined;
    if (id != null) repoint(c, src[idKey], id);
    if (id != null) c[idKey] = id;
    else delete c[idKey];
  }
  if (extra) Object.assign(c, deepCopy(extra));
  if (!normalize) return c;
  const n = normalize(deepCopy(c));
  return keepUnknown(n, c);
}

/**
 * The duplicates made, remembered for one undo step each (Ctrl+Z in a module whose own undo has nothing of the copy's:
 * editor/libraryFileMenu.js; the Scene's undo stack takes its own: editor/fileMenu.js). A step: { kind, from, to,
 * fresh() (the copy still as made, open), undo() }.
 */
export class DuplicateHistory {
  constructor(max = RULES.undoSteps) {
    this.max = max;
    this.steps = [];
  }
  remember(step) {
    this.steps.push(step);
    if (this.steps.length > this.max) this.steps.shift();
    return step;
  }
  /** The last step of a kind (null: none). */
  last(kind) {
    for (let i = this.steps.length - 1; i >= 0; i--) if (this.steps[i].kind === kind) return this.steps[i];
    return null;
  }
  /** A step taken out (undone). */
  take(step) {
    const i = this.steps.indexOf(step);
    if (i >= 0) this.steps.splice(i, 1);
    return step;
  }
}

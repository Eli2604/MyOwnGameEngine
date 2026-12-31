/**
 * A scene variant's differences from its base (FEAT-493, WP-VARIANTPLACES): a world that is another world plus a little
 * (the intro: the Fantasy world, its wreck and its film; the helicopter battle: the carrier world and its helicopters;
 * the region: the Port city's cities and more) is kept as its base's id and a patch, not a copy of the base's file.
 *
 * The patch is a JSON merge patch (RFC 7396: an object's keys merged one by one, null takes a key away, anything else
 * replaces) with four additions so that any change can be written, exactly, key order and all:
 *
 *   { "$seq": [ops] }        an array edited in place, ops walked over the base's items: a number n keeps the next n,
 *                            { "-": n } drops the next n, { "+": [items] } puts items in, { "~": patch } keeps the next
 *                            one patched; what is left after the last op is kept
 *   { "$from": "key", … }    an object started from its base sibling `key` (a place renamed: the region's Port City is
 *                            the Port city world's city), then patched by the other keys
 *   { "$order": [keys], … }  the object's keys in this order (only when they are not the base's order with the new
 *                            keys after it)
 *   { "$value": v }          v as it is (a null, or an object holding a null or a key starting with $)
 *
 *   scenePatch(a, b)        → the patch that makes b of a (undefined: they are the same)
 *   applyScenePatch(a, p)   → a copy of a with p applied (a is not changed)
 *
 * applyScenePatch(a, scenePatch(a, b)) is b, to its key order (test/variantPlaces.test.js).
 * No DOM, no three.js.
 */

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const text = (v) => JSON.stringify(v);
const OPS = new Set(['$seq', '$from', '$order', '$value']);

/** Would a value written as it is be read as a patch (a null, or an object with a $ key or a null in it)? */
function needsWrap(v) {
  if (v === null) return true;
  if (!isObj(v)) return false;
  for (const [k, x] of Object.entries(v)) if (k.startsWith('$') || needsWrap(x)) return true;
  return false;
}
/** A value as a patch that sets it. */
const literal = (v) => (needsWrap(v) ? { $value: v } : v);

/* ------------------------------------------------------------------ apply */

/** A copy of `a` with the patch `p` applied (siblings: the object `a` sits in, for $from). */
export function applyScenePatch(a, p, siblings = null) {
  if (p === undefined) return clone(a);
  if (!isObj(p)) return clone(p);
  if ('$value' in p) return clone(p.$value);
  if ('$seq' in p) return applySeq(Array.isArray(a) ? a : [], p.$seq);
  let out;
  if (typeof p.$from === 'string') {
    if (!siblings || !(p.$from in siblings)) throw new Error(`a variant's patch starts from "${p.$from}", which its base does not have`);
    out = clone(siblings[p.$from]);
    if (!isObj(out)) out = {};
  } else out = isObj(a) ? clone(a) : {};
  const from = isObj(a) ? a : {};
  for (const [k, v] of Object.entries(p)) {
    if (OPS.has(k)) continue;
    if (v === null) delete out[k];
    else out[k] = applyScenePatch(out[k], v, from);
  }
  if (Array.isArray(p.$order)) {
    const o = {};
    for (const k of p.$order) if (k in out) o[k] = out[k];
    for (const k of Object.keys(out)) if (!(k in o)) o[k] = out[k];
    out = o;
  }
  return out;
}

function applySeq(a, ops) {
  const out = [];
  let i = 0;
  for (const op of ops) {
    if (typeof op === 'number') {
      for (let n = 0; n < op && i < a.length; n++) out.push(clone(a[i++]));
    } else if (op && '-' in op) i += op['-'];
    else if (op && '+' in op) out.push(...clone(op['+']));
    else if (op && '~' in op) out.push(applyScenePatch(a[i++], op['~']));
  }
  while (i < a.length) out.push(clone(a[i++]));
  return out;
}

/* ------------------------------------------------------------------ diff */

/** The patch that makes b of a; undefined when they are the same. */
export function scenePatch(a, b) {
  if (text(a) === text(b)) return undefined;
  if (isObj(a) && isObj(b)) return objectPatch(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return seqPatch(a, b);
  return literal(b);
}

/** The smaller of a patch and the value written whole (an object over an object as $value: else it would merge). */
function smaller(p, b) {
  const lit = isObj(b) ? { $value: b } : literal(b);
  return text(p).length < text(lit).length ? p : lit;
}

function objectPatch(a, b) {
  const p = {};
  const added = [];
  for (const k of Object.keys(b)) {
    if (!(k in a)) {
      added.push(k);
      continue;
    }
    const d = scenePatch(a[k], b[k]);
    if (d !== undefined) p[k] = d;
  }
  for (const k of Object.keys(a)) if (!(k in b)) p[k] = null;
  // (a key new here: from a base sibling it is close to, renamed, else as it is)
  for (const k of added) p[k] = renamed(a, b[k]) ?? literal(b[k]);
  // (the keys' order: the base's, the new ones after, unless b has them otherwise)
  const natural = [...Object.keys(a).filter((k) => k in b), ...added];
  const want = Object.keys(b);
  if (natural.some((k, i) => k !== want[i])) p.$order = want;
  return smaller(p, b);
}

/** A new object as a base sibling renamed and patched ({ $from, … }) when that is well under half its size, else null. */
function renamed(a, v) {
  if (!isObj(v)) return null;
  const size = text(v).length;
  if (size < 2000) return null;
  let best = null;
  for (const [j, x] of Object.entries(a)) {
    if (!isObj(x)) continue;
    const xs = text(x).length;
    if (xs < size / 3 || xs > size * 3) continue;
    const d = scenePatch(x, v);
    const p = d === undefined ? { $from: j } : isObj(d) && !('$value' in d) && !('$seq' in d) && !('$from' in d) ? { $from: j, ...d } : null;
    if (!p) continue;
    const n = text(p).length;
    if (n < size / 2 && (!best || n < best.n)) best = { p, n };
  }
  return best?.p ?? null;
}

/** The cells of a longest common subsequence table above which the middle of two arrays is written whole. */
const LCS_CELLS = 2e7;

/** A longest common subsequence of two lists of keys as steps: ['=', i, j] kept, ['-', i] dropped, ['+', -1, j] put in. */
function lcsSteps(A, B) {
  const steps = [];
  const n = A.length, m = B.length;
  if (n * m > LCS_CELLS || !n || !m) {
    for (let i = 0; i < n; i++) steps.push(['-', i]);
    for (let j = 0; j < m; j++) steps.push(['+', -1, j]);
    return steps;
  }
  const L = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * (m + 1) + j] = A[i] === B[j] ? L[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(L[(i + 1) * (m + 1) + j], L[i * (m + 1) + j + 1]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) steps.push(['=', i++, j++]);
    else if (L[(i + 1) * (m + 1) + j] >= L[i * (m + 1) + j + 1]) steps.push(['-', i++]);
    else steps.push(['+', -1, j++]);
  }
  while (i < n) steps.push(['-', i++]);
  while (j < m) steps.push(['+', -1, j++]);
  return steps;
}

/** What an item is, to pair a dropped one with a put-in one of its kind (an object's type, else its id or name). */
const kindOf = (v) => (isObj(v) ? `{${v.type ?? v.kind ?? v.id ?? v.name ?? ''}` : Array.isArray(v) ? '[' : text(v));

function seqPatch(a, b) {
  const ta = a.map(text);
  const tb = b.map(text);
  let pre = 0;
  while (pre < a.length && pre < b.length && ta[pre] === tb[pre]) pre++;
  let post = 0;
  while (post < a.length - pre && post < b.length - pre && ta[a.length - 1 - post] === tb[b.length - 1 - post]) post++;
  // the middle: the items kept whole, and between them the dropped and put-in ones
  const steps = lcsSteps(ta.slice(pre, a.length - post), tb.slice(pre, b.length - post));
  const ops = [];
  const push = (op) => {
    const last = ops[ops.length - 1];
    if (typeof op === 'number' && typeof last === 'number') ops[ops.length - 1] += op;
    else if (op['-'] && last?.['-']) last['-'] += op['-'];
    else if (op['+'] && last?.['+']) last['+'].push(...op['+']);
    else ops.push(op);
  };
  if (pre) push(pre);
  let k = 0;
  while (k < steps.length) {
    if (steps[k][0] === '=') {
      push(1);
      k++;
      continue;
    }
    const del = [], add = [];
    while (k < steps.length && steps[k][0] !== '=') {
      if (steps[k][0] === '-') del.push(a[pre + steps[k][1]]);
      else add.push(b[pre + steps[k][2]]);
      k++;
    }
    // (a gap: a dropped item and a put-in one of the same kind paired, in order, as an edit where that is smaller)
    for (const [s, i, j] of lcsSteps(del.map(kindOf), add.map(kindOf))) {
      if (s === '-') push({ '-': 1 });
      else if (s === '+') push({ '+': [add[j]] });
      else {
        const d = scenePatch(del[i], add[j]);
        if (d === undefined) push(1);
        else if (isObj(d) && !('$value' in d) && text(d).length < text(add[j]).length) push({ '~': d });
        else (push({ '-': 1 }), push({ '+': [add[j]] }));
      }
    }
  }
  // (the kept end needs no op)
  while (typeof ops[ops.length - 1] === 'number') ops.pop();
  return smaller({ $seq: ops }, b);
}

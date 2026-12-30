import RULES from '../files/rules/hitMarks.json' with { type: 'json' };
import { hitAt, dirToLocal } from './anatomy.js';
import { regionAt, chartOf, chartPoint, FLUIDS } from './traceMap.js';

/**
 * What a hit leaves on him where it struck (FEAT-273, WP-WOUNDS): a mark kept on the one hit (e.hitMarks) in his bind
 * pose (the frame of his skin's and his trace map's points: sim/traceMap.js's chart), by the weapon and the force
 * (src/files/rules/hitMarks.json): a cut, a stab, a puncture or a bruise; the blood put there; the hole or tear in the
 * garment over it. Kept until it is healed (its type's healS) or the marks are cleared (healMarks: the Rig's Reset);
 * the blood washed off (washMarks: wading, a wash) leaves the wound. Pure: no three.js. Drawn by operator/hitMarksFig.js
 * (the skin's scar slots, the trace map's blood, the garments' holes).
 *
 *   markOf(kind)                       → { type, T (its rules), size } or null (no mark: a sting, fire, water)
 *   markHit(e, p, kind, o)             a hit in the simulation (sim/wounds.js wound): world point p, o.dir, o.dmg, o.t → the mark
 *   addMark(e, o)                      a mark at a bind-pose point (o.p, o.dir, o.kind, o.dmg, o.t; o.n its normal) → the mark
 *   bindOfSegment(P)                   anatomy's segment hit (sim/anatomy.js hitAt) as a bind-pose point on its surface
 *   woundSlots(marks, now, n)          the skin's scar slots for the newest n: [[a: x y z width, b: x y z freshness | age]]
 *   holeSlots(marks, n)                the garments' holes for the newest n: [{ a, b, w, n }]
 *   healMarks(e, now?)                 the healed ones gone (now given), or all of them
 *   washMarks(e)                       their blood washed off (not painted again on a new map)
 *
 * Tuned live (WP-WOUNDTUNE, the user's answer 531: the Rig's ▸ Wounds, rig/woundTune.js; the assistant's tuneHitMarks,
 * editor/assistantWounds.js): the rules' numbers changed in place (HIT_MARKS is the file's object), kept in this browser
 * (its tune.store), the file's own values kept apart (↺); a mark already on him takes new sizes at its next look.
 *
 *   hitMarkFields()                    the tunable paths: [{ path ('puncture.width', 'size.rifle', 'paint.col'), field, value, file, … }]
 *   hitMarkValue(path) / setHitMarkValue(path, v)   read; set (within its range) → the value set
 *   hitMarkEdits()                     { path: value } where it differs from the file
 *   applyHitMarkEdits(edits) / resetHitMarks()      set several; the file's values again
 *   loadHitMarkEdits(storage) / saveHitMarkEdits(storage)   kept in this browser (in a page: loaded at once)
 *   hitMarksFileText()                 the rules file as it is now (handed over when no dev server saves it)
 *   hitMarksToSave() / hitMarksSaved(parts, o)   (WP-WOUNDSAVE) the file's tuned keys as set ({ types, size, paint }: the
 *                                      Rig's 💾 Save to the project, the assistant's tuneHitMarks save, files/rulesToProject.js
 *                                      saveWoundsToProject), and the file marked as written with them (nothing more kept
 *                                      in this browser for them; ↺ goes back to them)
 *   hitMarksTuneV()                    bumped by every change; retuneMarks(e) his marks' sizes by the rules now
 *   bloodColour()                      the blood's colour (sRGB) the marks paint with
 */
export const HIT_MARKS = RULES;
const TYPES = RULES.types;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nz = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** The mark a weapon (sim/wounds.js WEAPONS; 'bullet' a rifle round) makes: { type, T, size }, or null. */
export function markOf(kind) {
  const k = kind === 'bullet' ? 'rifle' : kind;
  const type = RULES.weapons[k];
  return type && TYPES[type] ? { type, T: TYPES[type], size: RULES.size[k] ?? 1 } : null;
}

/** The force's share of the size: sqrt of the damage factor, within the rules' bounds. */
export const forceK = (dmg = 1) => clamp(Math.sqrt(Math.max(0, dmg)), RULES.force.min, RULES.force.max);

/**
 * The bind-pose point of a segment hit (sim/anatomy.js hitAt's P: its segment as he stands, t along it, x and f its
 * offset across: his left and his front, whatever his stance): along its axis as he stands, out to its radius on the
 * side it was struck.
 */
export function bindOfSegment(P) {
  const s = P.seg;
  const ax = add(s.a, mul(sub(s.b, s.a), clamp(P.t ?? 0.5, 0, 1)));
  const l = Math.hypot(P.x ?? 0, P.f ?? 0);
  const out = l > 1e-6 ? [P.x / l, 0, P.f / l] : [0, 0, 1];
  return add(ax, mul(out, s.r));
}

/** A bind-pose point on his chart's surface (the region it is on): { p, n, r }. */
function onSurface(p) {
  const r = Math.max(0, regionAt(p));
  const [u, v] = chartOf(p, r);
  const c = chartPoint(r, u, v);
  return { p: c.p, n: c.n, r };
}

/**
 * A hit in the simulation (sim/wounds.js wound, after it got through): at the world point p by kind, coming along
 * o.dir (world), o.dmg the damage factor (the weapon's dmg × what got through), o.t the world's time. → the mark, or null.
 */
export function markHit(e, p, kind, o = {}) {
  if (!e || !p || !markOf(kind)) return null;
  const P = hitAt(e, p);
  if (!P) return null;
  const S = onSurface(bindOfSegment(P));
  const dir = o.dir && Math.hypot(...o.dir) > 0 ? dirToLocal(e, o.dir) : mul(S.n, -1);
  return addMark(e, { p: S.p, n: S.n, r: S.r, dir, kind, dmg: o.dmg ?? 1, t: o.t ?? 0 });
}

/**
 * A mark on e at a bind-pose point: o.p (on his skin: the Rig's ray on his mesh; or the chart's), o.dir (the blow's
 * way, bind pose), o.kind (a weapon), o.dmg (the damage factor), o.t (time), o.n its normal (else the chart's). The
 * oldest dropped past the rules' max. → the mark: { id, type, kind, r, p, n, tan, len, w, blood, bloodR, along, hole, t }.
 */
export function addMark(e, o = {}) {
  const M = markOf(o.kind);
  if (!e || !M || !o.p) return null;
  const S = o.n ? { p: o.p, n: o.n, r: o.r ?? Math.max(0, regionAt(o.p)) } : { ...onSurface(o.p), p: o.p.slice() };
  const n = nz(S.n);
  // (a blade drawn across: the line along the blow's way over the skin; straight in: across him, level)
  const d = o.dir ?? mul(n, -1);
  let tan = sub(d, mul(n, dot(d, n)));
  if (Math.hypot(...tan) < 0.2 * (Math.hypot(...d) || 1)) tan = cross(n, [0, 1, 0]);
  if (Math.hypot(...tan) < 1e-3) tan = [1, 0, 0];
  tan = nz(tan);
  const mark = {
    id: (e.hitMarkN = (e.hitMarkN ?? 0) + 1),
    type: M.type, kind: o.kind, r: S.r, p: S.p.slice(), n, tan,
    ...markSizes(M, o.dmg),
    dmg: o.dmg ?? 1,
    t: o.t ?? 0,
  };
  const L = (e.hitMarks ??= []);
  L.push(mark);
  if (L.length > RULES.max) L.splice(0, L.length - RULES.max);
  e.hitMarksV = (e.hitMarksV ?? 0) + 1;
  e.hitMarksTuneV ??= TUNE_V;
  // (further off: his region's stain in his weather masks, sim/bodyWeather.js, tinted with the blood)
  const st = e.bw;
  if (mark.blood > 0 && st?.stain && S.r >= 0) {
    const a = RULES.mid.tint * mark.blood, i = S.r * 4, was = st.stain[i + 3];
    const col = bloodColour(), w = a / (a + was || 1);
    for (let c = 0; c < 3; c++) st.stain[i + c] += (col[c] - st.stain[i + c]) * w;
    st.stain[i + 3] = Math.min(1, was + a);
    st.version = (st.version ?? 0) + 1;
  }
  return mark;
}

/** A mark's freshness (1 just made .. 0 healed) at now. */
export const freshness = (m, now = 0) => clamp(1 - (now - m.t) / (TYPES[m.type]?.healS ?? 1e6), 0, 1);

/**
 * The skin's scar slots (operator/skinShader.js uScA, uScB) for the newest n marks not healed: a wound a segment
 * [a.xyz, its width] → [b.xyz, its freshness (1 open and wet .. 0 a closed line)]; a bruise [p, −its radius] → [p, its
 * age 0 fresh .. 1 yellowed]. → [[a4, b4]], newest first.
 */
export function woundSlots(marks, now = 0, n = RULES.slots) {
  const out = [];
  for (let i = (marks?.length ?? 0) - 1; i >= 0 && out.length < n; i--) {
    const m = marks[i], f = freshness(m, now);
    if (f <= 0) continue;
    const P = m.skinP ?? m.p;
    if (m.type === 'bruise') {
      out.push([[P[0], P[1], P[2], -m.w], [P[0], P[1] + 0.001, P[2], 1 - f]]);
      continue;
    }
    const h = mul(m.tan, m.len / 2);
    const a = sub(P, h), b = add(P, h);
    out.push([[a[0], a[1], a[2], m.w], [b[0], b[1], b[2], Math.max(0.02, f)]]);
  }
  return out;
}

/** The garments' holes (operator/clothFigure.js uHoA, uHoB, uHoN) for the newest n marks that went through: [{ a, b, w, n }]. */
export function holeSlots(marks, n = RULES.slots) {
  const out = [];
  for (let i = (marks?.length ?? 0) - 1; i >= 0 && out.length < n; i--) {
    const m = marks[i];
    if (!m.hole) continue;
    const h = mul(m.tan, m.hole.len / 2);
    out.push({ a: sub(m.p, h), b: add(m.p, h), w: m.hole.w, n: m.n });
  }
  return out;
}

/** The healed marks gone (now given: those past their healS), or all of them (the Rig's Reset). → how many are left. */
export function healMarks(e, now = null) {
  if (!e?.hitMarks) return 0;
  const before = e.hitMarks.length;
  if (now == null) e.hitMarks.length = 0;
  else e.hitMarks = e.hitMarks.filter((m) => freshness(m, now) > 0);
  if (e.hitMarks.length !== before) e.hitMarksV = (e.hitMarksV ?? 0) + 1;
  if (!e.hitMarks.length) e.hitMarks = null;
  return e.hitMarks?.length ?? 0;
}

/** Their blood washed off (below a height in the bind pose, m: wading; all by default): not painted on his next map. */
export function washMarks(e, below = Infinity) {
  let n = 0;
  for (const m of e?.hitMarks ?? []) if (!m.washed && m.p[1] < below) (m.washed = true), n++;
  return n;
}

/* ------------------------------------------------------------------ tuned live (WP-WOUNDTUNE, FEAT-273) */

/** A mark's sizes by its type's rules and its weapon's size now, at the damage factor dmg. */
function markSizes(M, dmg) {
  const T = M.T, k = forceK(dmg) * M.size;
  return {
    len: (T.len ?? 0) * k, w: M.type === 'bruise' ? (T.radius ?? 0.03) * k : (T.width ?? 0.004) * Math.sqrt(k),
    blood: (T.blood ?? 0) * Math.min(1.5, k), bloodR: (T.bloodR ?? 0.025) * Math.sqrt(k), along: T.along ?? 1,
    hole: T.hole ? { w: T.hole * k, len: (T.len ?? 0) * k * (T.tear ?? 0) } : null,
  };
}

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));
/** The file's own values (before any edit kept in this browser). */
const FILE = clone(RULES);
const TUNE = RULES.tune ?? { fields: {} };
let TUNE_V = 0;
/** Bumped by every change of the tuned numbers (operator/hitMarksFig.js retunes the marks shown when it moved). */
export const hitMarksTuneV = () => TUNE_V;
/** The blood's colour the marks paint with (sRGB 0..1): the rules' paint.col, else its fluid's. */
export const bloodColour = () => (Array.isArray(RULES.paint?.col) && RULES.paint.col.length === 3 ? RULES.paint.col : FLUIDS.blood.col);

/** The type's fields that can be tuned (those it has in the file, and only tune.fields'). */
const typeFields = (type) => Object.keys(FILE.types[type] ?? {}).filter((f) => TUNE.fields[f]);
/** Every tunable path: '<type>.<field>', 'size.<weapon>', 'paint.col', 'paint.cloth', 'paint.spread'. */
export function hitMarkPaths() {
  const out = [];
  for (const type of Object.keys(FILE.types)) if (type !== '_') for (const f of typeFields(type)) out.push(`${type}.${f}`);
  for (const w of Object.keys(RULES.weapons)) out.push(`size.${w}`);
  out.push('paint.col', 'paint.cloth', 'paint.spread');
  return out;
}
/** 'types.puncture.width' or 'puncture.width', 'size.rifle', 'paint.col': its holder, key and field (its tune.fields' entry). */
function resolve(path) {
  const p = String(path ?? '').replace(/^types\./, '').split('.');
  if (p.length !== 2) return null;
  const [a, b] = p;
  if (a === 'size') return RULES.weapons[b] ? { holder: RULES.size, file: FILE.size, key: b, field: 'size', path: `size.${b}`, dflt: 1 } : null;
  if (a === 'paint') return ['col', 'cloth', 'spread'].includes(b) ? { holder: RULES.paint, file: FILE.paint, key: b, field: b, path: `paint.${b}` } : null;
  if (FILE.types[a] && typeFields(a).includes(b)) return { holder: TYPES[a], file: FILE.types[a], key: b, field: b, path: `${a}.${b}` };
  // (a weapon's field: its type's, shared by every weapon of that type)
  const type = RULES.weapons[a === 'bullet' ? 'rifle' : a];
  if (type && typeFields(type).includes(b)) return { holder: TYPES[type], file: FILE.types[type], key: b, field: b, path: `${type}.${b}` };
  return null;
}
const need = (path) => {
  const R = resolve(path);
  if (!R) throw new Error(`No wound number “${path}”: <type>.<field> (${Object.keys(FILE.types).filter((t) => t !== '_').join(', ')}; fields ${Object.keys(TUNE.fields).filter((f) => f !== 'size' && f !== 'cloth' && f !== 'spread').join(', ')}), size.<weapon>, paint.col, paint.cloth or paint.spread.`);
  return R;
};
/** The value at a path now. */
export function hitMarkValue(path) {
  const R = need(path);
  const v = R.holder[R.key] ?? R.dflt;
  return Array.isArray(v) ? v.slice() : v;
}
/** A colour as sRGB 0..1: [r, g, b] (0..1, or 0..255 when any is over 1) or '#rrggbb'. */
export function colourOf(v) {
  if (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim())) {
    const h = v.trim().replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  if (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x))) {
    const s = v.some((x) => +x > 1) ? 255 : 1;
    return v.map((x) => clamp(+x / s, 0, 1));
  }
  return null;
}
/** '#rrggbb' of an sRGB 0..1 colour (the colour picker's). */
export const colourHex = (c) => '#' + c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
/** A value set at a path, within its range (the colour: sRGB). → the value set. */
export function setHitMarkValue(path, value) {
  const R = need(path);
  let v;
  if (R.field === 'col') {
    v = colourOf(value);
    if (!v) throw new Error(`paint.col: a colour, '#rrggbb' or [r, g, b] (0..1).`);
    v = v.map((x) => Math.round(x * 1e4) / 1e4);
  } else {
    const F = TUNE.fields[R.field];
    v = +value;
    if (!Number.isFinite(v)) throw new Error(`${R.path}: a number (in ${F.unit === 'mm' ? 'metres' : F.unit || 'its units'}).`);
    v = clamp(v, F.min ?? -Infinity, F.max ?? Infinity);
    if (F.step === 1) v = Math.round(v);
  }
  R.holder[R.key] = v;
  TUNE_V++;
  return Array.isArray(v) ? v.slice() : v;
}
/** Every tunable number with its label, unit and range, its value now and the file's: [{ path, field, value, file, label, unit, scale, min, max }]. */
export function hitMarkFields() {
  return hitMarkPaths().map((path) => {
    const R = resolve(path);
    const F = R.field === 'col' ? { label: 'blood: colour', unit: 'sRGB' } : TUNE.fields[R.field];
    return { path, field: R.field, value: hitMarkValue(path), file: R.file?.[R.key] ?? R.dflt, ...F };
  });
}
/** { path: value } where the numbers differ from the file. */
export function hitMarkEdits() {
  const out = {};
  for (const f of hitMarkFields()) if (JSON.stringify(f.value) !== JSON.stringify(f.file)) out[f.path] = f.value;
  return out;
}
/** Several set ({ path: value }); a path not known skipped (an old copy). → the paths set. */
export function applyHitMarkEdits(edits = {}) {
  const done = [];
  for (const [p, v] of Object.entries(edits ?? {})) {
    try {
      setHitMarkValue(p, v);
      done.push(p);
    } catch {
      /* (not a number of these rules any more) */
    }
  }
  return done;
}
/** The file's values again (in place: what reads these rules keeps its objects). */
export function resetHitMarks() {
  const put = (to, from) => {
    for (const k of Object.keys(to)) if (!(k in from)) delete to[k];
    for (const [k, v] of Object.entries(from)) {
      if (isPlain(v) && isPlain(to[k])) put(to[k], v);
      else to[k] = clone(v);
    }
  };
  put(RULES, FILE);
  TUNE_V++;
}
const store = (s) => s ?? globalThis.localStorage ?? null;
/** The edits kept in this browser put in place (none: the file's). → the paths set. */
export function loadHitMarkEdits(storage) {
  try {
    const t = store(storage)?.getItem(TUNE.store);
    return t ? applyHitMarkEdits(JSON.parse(t)) : [];
  } catch {
    return []; // (a broken copy: the file's)
  }
}
/** The edits kept in this browser (none: the copy dropped). → true when kept. */
export function saveHitMarkEdits(storage) {
  try {
    const E = hitMarkEdits(), S = store(storage);
    if (!S) return false;
    if (Object.keys(E).length) S.setItem(TUNE.store, JSON.stringify(E));
    else S.removeItem?.(TUNE.store);
    return true;
  } catch {
    return false;
  }
}
/** (WP-WOUNDSAVE) The keys the editors tune, as set now: what is written into src/files/rules/hitMarks.json. */
export const hitMarksToSave = () => ({ types: clone(RULES.types), size: clone(RULES.size), paint: clone(RULES.paint) });
/**
 * (WP-WOUNDSAVE) The file written with these (hitMarksToSave's): the file's own values are them now (no edit left to keep:
 * the browser's copy dropped; ↺ back to them). → the keys marked.
 */
export function hitMarksSaved(parts = hitMarksToSave(), o = {}) {
  const keys = ['types', 'size', 'paint'].filter((k) => isPlain(parts?.[k]));
  for (const k of keys) FILE[k] = clone(parts[k]);
  saveHitMarkEdits(o.storage);
  return keys;
}
/**
 * The rules file as it is now (to put in src/files/rules/: handed over when no dev server saves it): two spaces, a section's small tables and
 * lists on one line as the file has them.
 */
export function hitMarksFileText(R = RULES) {
  const one = (v) => JSON.stringify(v).replace(/":/g, '": ').replace(/,(?=["\d\[{-])/g, ', ').replace(/^\{(?=")/, '{ ').replace(/\}$/, ' }').replace(/\{ \}/g, '{}');
  const fmt = (v, ind) => {
    if (!isPlain(v)) return Array.isArray(v) ? one(v) : JSON.stringify(v);
    const inner = ind + '  ';
    if (ind && one(v).length + ind.length < 170 && Object.values(v).every((x) => !isPlain(x))) return one(v);
    return `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${fmt(x, inner)}`).join(',\n')}\n${ind}}`;
  };
  return `${fmt(R, '')}\n`;
}
/** His marks' sizes by the rules now (a mark already on him: the Rig's ▸ Wounds, the assistant's tuneHitMarks). → how many. */
export function retuneMarks(e) {
  if (!e) return 0;
  e.hitMarksTuneV = TUNE_V;
  let n = 0;
  for (const m of e.hitMarks ?? []) {
    const M = markOf(m.kind);
    if (!M) continue;
    Object.assign(m, markSizes(M, m.dmg ?? 1));
    n++;
  }
  if (n) e.hitMarksV = (e.hitMarksV ?? 0) + 1;
  return n;
}
// (in a page: the edits kept in this browser put in place before a mark is made)
if (typeof window !== 'undefined' && typeof document !== 'undefined') loadHitMarkEdits();

/**
 * A kind's numbers in its rig file (PLAN3 HH, FEAT-206 R1): the rig's `tuning` section, keyed values with their unit,
 * range and note, in place of a constant table in the code (sim/tea.js `TEA`, sim/gunRest.js, and by domain the
 * torpedo's, the tank's, the bikes', the spider's …). The code keeps the driver; the numbers are the file's.
 *
 *   tuning: { <key>: { value, unit?, min?, max?, step?, note? } | value }
 *     value   a number (kept within min..max), or any JSON value (a word, a list, a table) a driver reads as it is
 *     unit    what it is in ('m', 'kg', 's', 'J/K', 'W/m²K', '°' …: shown, not converted)
 *     min/max its range (numbers only; the editor keeps an edit within it, the check says when the file is not)
 *     step    the editor's step; note: what it is and where it comes from
 *
 *   tuningOf(rig, defaults, { group })   { key: value }: the defaults with the rig's values laid over them (rig: a rig,
 *                             a reference 'file#rig' or rigRef's answer); a fresh object
 *   tuned(ref, defaults, { group })   the same, kept live: retune(ref, table) (the workbench's edit) changes it in place,
 *                             so a driver that read it once (export const TEA = tuned('tea#teaCup')) plays the edit at once
 *   onRetune(ref, fn)         fn(table) after retune set its live tables again (a driver that builds its own table from
 *                             them: ai/loadout.js PRIMARY, SIDEARM and ai/soldier.js ARMS from the weapon rigs' loadout.*)
 *
 * Groups: a kind whose code has several tables (the frigate's guns, sails, hull, …; the submarine's sim, dynamics,
 * captain, torpedo) keeps them in its one rig's tuning as '<group>.<key>' ("gun.gasV", "sail.canvas"); a driver reads
 * its own with { group: 'gun' } (the keys without the group's name). Without a group a table reads the keys that have
 * no group (no dot).
 *   tuningTable(rig)          its entries normalized ({ key: entry }); tuningRows: the editor's rows;
 *                             tuningSections: those rows under one header per group (the workbench's Tuning)
 *   setTuningValue(table, key, value)   a new table with that value (clamped; an unknown key refused)
 *   checkTuning(table)        what is wrong with a file's section ([] when nothing)
 *
 * Pure: no three.js, no DOM.
 */
import { rigRef } from './rigFiles.js';

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
/** An entry is an object with a `value` (the long form); anything else is its value (the short form). */
const isEntry = (e) => isPlain(e) && 'value' in e;

/** One entry in its long form: { value, unit, min, max, step, note } (the absent ones left out). */
export function normalizeTuningEntry(e) {
  const E = isEntry(e) ? e : { value: e };
  const out = { value: clone(E.value) };
  for (const k of ['unit', 'note']) if (E[k] != null && E[k] !== '') out[k] = String(E[k]);
  for (const k of ['min', 'max', 'step']) if (Number.isFinite(+E[k]) && E[k] !== null && E[k] !== '') out[k] = +E[k];
  return out;
}
/** A number within an entry's range. */
const within = (E, v) => (typeof v === 'number' ? Math.min(E.max ?? Infinity, Math.max(E.min ?? -Infinity, v)) : v);

/** The rig a value names (a rig, 'file#rig', rigRef's { rig }), or null. */
function rigOfRef(rig) {
  if (rig == null) return null;
  if (typeof rig === 'string') return rigRef(rig)?.rig ?? null;
  if (isPlain(rig) && isPlain(rig.rig) && ('file' in rig || 'driver' in rig)) return rig.rig;
  return isPlain(rig) ? rig : null;
}

/** A rig's tuning section, each entry in its long form ({} when it has none). */
export function tuningTable(rig) {
  const T = rigOfRef(rig)?.tuning;
  if (!isPlain(T)) return {};
  return Object.fromEntries(Object.entries(T).map(([k, e]) => [k, normalizeTuningEntry(e)]));
}

/** A table key's name in a group ('gun.gasV' → 'gasV' in 'gun'), or null when it is not of that group. */
export function groupKey(key, group = null) {
  const i = key.indexOf('.');
  if (!group) return i < 0 ? key : null;
  return i > 0 && key.slice(0, i) === group ? key.slice(i + 1) : null;
}
/** The groups a tuning table has (in its order): ['gun', 'sail', …] ('' first when it has keys of none). */
export function tuningGroups(table) {
  const out = [];
  for (const k of Object.keys(table ?? {})) {
    const i = k.indexOf('.');
    const g = i > 0 ? k.slice(0, i) : '';
    if (!out.includes(g)) out.push(g);
  }
  return out;
}

/** The values: the defaults with the rig's laid over them (each number within its range). A fresh object. */
export function tuningOf(rig, defaults = {}, { group = null } = {}) {
  const out = clone(defaults) ?? {};
  for (const [k, E] of Object.entries(tuningTable(rig))) {
    const key = groupKey(k, group);
    if (key != null) out[key] = within(E, clone(E.value));
  }
  return out;
}

/* ---------------------------------------------------------------- live values (a driver's table, edited in place) */
const LIVE = new Map();
const refKey = (ref) => {
  if (typeof ref === 'string') {
    const R = rigRef(ref);
    return R ? `${R.file}#${R.id}` : ref;
  }
  return ref?.file ? `${ref.file}#${ref.id ?? ref.rig}` : null;
};
/**
 * tuningOf kept live: the object a driver holds is the one retune changes (in place: its keys set again, the defaults
 * under the edit). Throws when the reference names no rig (a driver needs its file).
 */
export function tuned(ref, defaults = {}, { group = null } = {}) {
  const R = typeof ref === 'string' ? rigRef(ref) : ref;
  if (!R?.rig) throw new Error(`No rig “${typeof ref === 'string' ? ref : JSON.stringify(ref)}” for its tuning (public/examples/rigs/)`);
  const out = tuningOf(R.rig, defaults, { group });
  const k = refKey(R);
  if (!LIVE.has(k)) LIVE.set(k, []);
  LIVE.get(k).push({ out, defaults: clone(defaults) ?? {}, group });
  return out;
}
/** A rig's tuning changed (the workbench, a kept file): every live table of it set again, then its watchers (onRetune). → how many. */
export function retune(ref, table) {
  const list = LIVE.get(refKey(ref)) ?? [];
  for (const L of list) {
    const next = tuningOf({ tuning: table }, L.defaults, { group: L.group });
    for (const k of Object.keys(L.out)) if (!(k in next)) delete L.out[k];
    Object.assign(L.out, next);
  }
  const watch = WATCH.get(refKey(ref)) ?? [];
  for (const fn of watch) fn(table);
  return list.length + watch.length;
}
const WATCH = new Map();
/** fn(table) called after a rig's tuning is set again (retune), after its live tables (as rig/munitions.js onRemunition). */
export function onRetune(ref, fn) {
  const k = refKey(ref);
  if (!WATCH.has(k)) WATCH.set(k, []);
  WATCH.get(k).push(fn);
}

/* ---------------------------------------------------------------- editing and checking */
/** The editor's rows: [{ key, value, unit, min, max, step, note, number }] in the file's order. */
export function tuningRows(table) {
  return Object.entries(table ?? {}).map(([key, e]) => {
    const E = normalizeTuningEntry(e);
    return { key, ...E, number: typeof E.value === 'number' };
  });
}
/** A group's header: 'gun' → 'Gun', 'fireControl' → 'Fire control', '' → the kind's own. */
export const tuningGroupLabel = (g) =>
  g ? String(g).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : 'Its own';
/**
 * The editor's rows under one header per group (WP-F): [{ group, label, rows: [row + { name }] }], the groups in the
 * table's order (tuningGroups), each row's name its key without the group's ('rudder.turnRate' → 'turnRate' under
 * Rudder). A table of no groups is one section of group '' (shown without a header).
 */
export function tuningSections(table) {
  const of = (k) => (k.indexOf('.') > 0 ? k.slice(0, k.indexOf('.')) : '');
  const rows = tuningRows(table);
  return tuningGroups(table).map((group) => ({
    group,
    label: tuningGroupLabel(group),
    rows: rows.filter((r) => of(r.key) === group).map((r) => ({ ...r, name: group ? r.key.slice(group.length + 1) : r.key })),
  }));
}
/**
 * A new table with key's value set: a number within its range (a text that reads as one, for a number entry), any
 * JSON value for the others. Throws for a key the table has not or a number entry given no number.
 */
export function setTuningValue(table, key, value) {
  const T = Object.fromEntries(Object.entries(table ?? {}).map(([k, e]) => [k, normalizeTuningEntry(e)]));
  const E = T[key];
  if (!E) throw new Error(`No tuning “${key}” (${Object.keys(T).join(', ') || 'none'})`);
  if (typeof E.value === 'number') {
    const v = typeof value === 'string' ? Number(value.trim()) : value;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Tuning “${key}” is a number (${E.unit ?? 'no unit'}), not ${JSON.stringify(value)}`);
    E.value = within(E, v);
  } else E.value = clone(value);
  return T;
}
/** What is wrong with a tuning section: ['key: …'] ([] when nothing). */
export function checkTuning(table) {
  const out = [];
  if (table == null) return out;
  if (!isPlain(table)) return ['tuning is not a table ({ key: { value, unit, min, max, note } })'];
  for (const [k, e] of Object.entries(table)) {
    const E = normalizeTuningEntry(e);
    if (E.value === undefined || E.value === null) out.push(`${k}: no value`);
    if (typeof E.value === 'number' && !Number.isFinite(E.value)) out.push(`${k}: not a number`);
    if (E.min != null && E.max != null && E.min > E.max) out.push(`${k}: min ${E.min} over max ${E.max}`);
    if (typeof E.value === 'number' && ((E.min != null && E.value < E.min) || (E.max != null && E.value > E.max))) out.push(`${k}: ${E.value} outside ${E.min ?? '−∞'}..${E.max ?? '∞'}`);
    if (typeof E.value !== 'number' && (E.min != null || E.max != null)) out.push(`${k}: a range on a value that is not a number`);
  }
  return out;
}

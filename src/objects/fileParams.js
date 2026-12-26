/**
 * An object file's parameter list (FEAT-227; the user's decision of 2026-12-19: geometry from parameters is computed
 * once, by the editor or a maker, and stored as an object file that keeps its parameters' values; the list belongs to
 * the file). The editor's parameter panel (editor/editor.js) and the assistant (editor/assistantApi.js describe,
 * setParams) read an object's controls here: a model made in code its MODELS[type].params as before, an object from a
 * file (a 📦 library object placed: type 'imported') its model's and then its file's `params`.
 *
 *   entry.params: { <name>: { value, min?, max?, step?, label?, options?, color?, role?, …its role's } }, in order
 *   role 'shape'  its value is the file's: a new value makes a new file (shapeFile: the entry with that value, a new
 *                 id). A file laid from its parameters (its layout's "=…": rig/rigLayout.js) is right at once; a mesh
 *                 made by a maker (tools/authoring) waits for it (the panel shows the value, not a control)
 *   role 'pose'   moves its pieces (posePieces), its value the placement's (the scene's node.params.fileParams):
 *                   slide: [x, y, z]   along that axis, per (m a unit of it, a number or "=…" of the file's values,
 *                                      default 1) × (value − the file's value)
 *                   pivot: '<name>'    turned about its entry's rig pivot (rig.pivots: at, axis, parts) by
 *                                      per × (value − the file's value) radians; or turn: { at, axis }
 *                   pieces: [names]    the pieces it moves (a pivot's: its parts when none)
 *                 listed outer to inner (the boom before the trolley on it, the trolley before the spreader under it)
 *   role 'place'  the placement's (a seed, a layout file's size laid where it is placed): kept in the scene
 *   default: 'place' for a file with a layout, else 'shape'.
 *
 *   fileParamsOf(entry)                  → { <name>: spec with its role } (none: {})
 *   paramSpecs(node, model, entry)       the panel's list: [{ key, spec, from: 'model' | 'file', role, value }]
 *   setParam(node, key, v, model, entry) a value checked and kept: → { key, from, role, value } | { error }
 *                                        (a shape one: { …, file: the new entry } and node.params.id its id)
 *   posePieces(entry, values)            → { <piece>: its matrix (16 numbers, column-major) in the object's frame }
 *   shapeFile(entry, values)             → a new entry: the file's shape values set, its own id, design.from 'params'
 *
 * Pure: no three.js, no DOM.
 */
import { layoutNum, applyMatrix } from '../rig/rigLayout.js';

const ROLES = new Set(['shape', 'pose', 'place']);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The file's parameters, each with its role. */
export function fileParamsOf(entry) {
  const out = {};
  for (const [k, S] of Object.entries(isObj(entry?.params) ? entry.params : {})) {
    if (!isObj(S) || !('value' in S)) continue;
    out[k] = { ...S, role: ROLES.has(S.role) ? S.role : entry.layout ? 'place' : 'shape' };
  }
  return out;
}

/** The values of a file's parameters (its own, the placement's over them). */
const valuesOf = (P, given = {}) => Object.fromEntries(Object.entries(P).map(([k, S]) => [k, given?.[k] ?? S.value]));

/** The panel's list for a scene object: its model's parameters (MODELS[type]: code), then its file's. */
export function paramSpecs(node, model, entry = null) {
  const out = [];
  const own = node?.params ?? {};
  for (const [key, spec] of Object.entries(model?.params ?? {})) out.push({ key, spec, from: 'model', role: 'model', value: own[key] ?? spec.value });
  const F = fileParamsOf(entry);
  const kept = own.fileParams ?? {};
  for (const [key, spec] of Object.entries(F)) {
    if (out.some((p) => p.key === key)) continue;
    out.push({ key, spec, from: 'file', role: spec.role, value: spec.role === 'shape' ? spec.value : kept[key] ?? spec.value });
  }
  return out;
}

/** A value for a spec: checked (an option, a number in its range, a yes/no). → { value } | { error } */
function checked(spec, v) {
  if (spec.options) return spec.options.includes(v) ? { value: v } : { error: `one of ${spec.options.join(', ')}` };
  if (typeof spec.value === 'boolean') return { value: v === true || v === 'true' };
  if (typeof spec.value === 'number') {
    const w = Number(v);
    if (!Number.isFinite(w) || v === null || v === '') return { error: 'a number' };
    return { value: Math.max(spec.min ?? -Infinity, Math.min(spec.max ?? Infinity, w)) };
  }
  return { value: v };
}

/** A file laid from its parameters (its layout's numbers "=…" of them): a new shape value is right at once. */
export const laidFromParams = (entry) => !!entry?.layout;

/**
 * A parameter set on a scene object: its model's in node.params, its file's pose and place ones in
 * node.params.fileParams, a shape one a new file (its id node.params.id).
 */
export function setParam(node, key, v, model, entry = null) {
  node.params ??= {};
  const S = model?.params?.[key];
  if (S) {
    const c = checked(S, v);
    if (c.error) return { key, error: c.error };
    node.params[key] = c.value;
    return { key, from: 'model', role: 'model', value: c.value };
  }
  const F = fileParamsOf(entry)[key];
  if (!F) return { key, error: 'no such parameter' };
  const c = checked(F, v);
  if (c.error) return { key, error: c.error };
  if (F.role === 'shape') {
    if (!laidFromParams(entry)) return { key, error: 'a shape parameter of a file its maker made (tools/authoring): its maker makes the new file' };
    const file = shapeFile(entry, { [key]: c.value });
    node.params.id = file.id;
    return { key, from: 'file', role: 'shape', value: c.value, file };
  }
  node.params.fileParams = { ...(node.params.fileParams ?? {}), [key]: c.value };
  return { key, from: 'file', role: F.role, value: c.value };
}

/* ---------------------------------------------------------------- pose: the pieces moved */
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const move = (d) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d[0], d[1], d[2], 1];
/** A turn by a radians about the axis through p. */
function turnAbout(p, axis, a) {
  const n = Math.hypot(...axis) || 1;
  const [x, y, z] = axis.map((v) => v / n);
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  const R = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
  return mul(move(p), mul(R, move(p.map((v) => -v))));
}

/** The pieces a file's pose parameters move, for these values: { <piece>: matrix } (only those moved). */
export function posePieces(entry, values = {}) {
  const P = fileParamsOf(entry);
  const ctx = valuesOf(P, values);
  const out = {};
  for (const [k, S] of Object.entries(P)) {
    if (S.role !== 'pose' || typeof S.value !== 'number') continue;
    const d = (Number.isFinite(+ctx[k]) ? +ctx[k] : S.value) - S.value;
    if (!d) continue;
    const per = layoutNum(S.per ?? 1, ctx, 1);
    let M = null, pieces = S.pieces ?? [];
    if (Array.isArray(S.slide)) M = move(S.slide.map((v) => v * d * per));
    else {
      const pv = S.pivot ? (entry?.rig?.pivots ?? []).find((q) => q.name === S.pivot) : null;
      const T = pv ?? S.turn;
      if (!T?.axis) continue;
      if (pv && !S.pieces) pieces = pv.parts ?? [];
      M = turnAbout(T.at ?? [0, 0, 0], T.axis, d * per);
    }
    for (const piece of pieces) out[piece] = mul(out[piece] ?? I(), M);
  }
  return out;
}
/** A point of a piece where the pose puts it. */
export const posedPoint = (poses, piece, p) => (poses[piece] ? applyMatrix(poses[piece], p) : p.slice());

/* ---------------------------------------------------------------- shape: a new file */
/** A short, steady name for a set of values (the new file's id). */
function hashOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36).slice(0, 6);
}

/** A new file of the entry with these shape values: its own id (the same values, the same id), the values kept. */
export function shapeFile(entry, values = {}) {
  const P = fileParamsOf(entry);
  const changed = {};
  for (const [k, v] of Object.entries(values)) if (P[k]?.role === 'shape' && v !== P[k].value) changed[k] = v;
  const E = JSON.parse(JSON.stringify(entry));
  for (const [k, v] of Object.entries(changed)) E.params[k] = { ...E.params[k], value: v };
  const of = entry.design?.from === 'params' && entry.design.of ? entry.design.of : entry.id;
  const all = Object.fromEntries(Object.entries(fileParamsOf(E)).filter(([, S]) => S.role === 'shape').map(([k, S]) => [k, S.value]));
  E.id = `${of}-${hashOf(JSON.stringify(all))}`;
  E.name = `${entry.name ?? of} (${Object.entries(changed).map(([k, v]) => `${k} ${v}`).join(', ')})`;
  E.design = { from: 'params', of, params: all };
  delete E.rev;
  delete E.savedAt;
  return E;
}

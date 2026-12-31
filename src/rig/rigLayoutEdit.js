/**
 * A layout edited (PLAN3 HH, FEAT-206 R3): by hand in the Rig workbench's Layout section (rig/rigWorkbenchPanel.js,
 * its gizmos rig/layoutGizmos.js) and by the assistant (getRigLayout, editRigLayout). The format is
 * rig/rigLayout.js's. Each operation takes a layout and gives a new one (the one given is left as it was: an undo
 * step is the one before), and throws with the reason when it cannot.
 *
 *   addPart(L, part) / updatePart(L, id, patch) / removePart(L, id) / setRepeat(L, id, repeat | null)
 *   setItem(L, kind, name, value | null)      a frame, point, box, space or table set (null: removed)
 *   moveItem(L, ref, { at, rot, by })         a part ('part:<id>' or its id) or a named item moved (by: a step)
 *   placeAlong(L, { object, side, spacing, storeys, … })   parts along a side (a window every 2 m along the south wall)
 *   spotOf(L, word)                           a point named by a word: a named item, or a side (bow, stern, port,
 *                                             starboard, front, back, left, right, north, south, east, west, top)
 *   layoutSummary(L)                          a compact summary (the assistant's read)
 *   seatSegments(pose)                        a seat point's seated person as limbs [{ name, a, b, r }] in the point's
 *                                             frame (FEAT-381: drawn on the stage so a seat can be placed; the body and
 *                                             poses in src/files/rules/rigLayout.json seat)
 *
 * Its own frame: x forward (a vehicle's head, a ship's bow), y up, z right (starboard); north is −z, south +z, east
 * +x, west −x (the world's, before the thing is turned). A part's own +z faces out of the side it is put on.
 */
import { rigRef, rigFileOfItem, RIG_FILE_NAMES, rigFile } from './rigFiles.js';
import { loadRigEvents } from './rigEvents.js';
import { layoutOf, readParts, layoutParts, layoutPoints, layoutBoxes, layoutSpaces, checkLayout } from './rigLayout.js';
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
export const LAYOUT_KINDS = { frame: 'frames', point: 'points', box: 'boxes', space: 'spaces', table: 'tables' };
/** The point types the editor offers (any word is allowed: these have an icon and their usual fields). */
export const POINT_TYPES = {
  seat: { icon: '🪑', fields: ['pose'] },
  door: { icon: '🚪', fields: ['to', 'width', 'height'] },
  portal: { icon: '🌀', fields: ['to'] },
  hatch: { icon: '⬛', fields: ['to'] },
  ladder: { icon: '🪜', fields: ['top'] },
  station: { icon: '🧭', fields: ['crew', 'role'] },
  mount: { icon: '🔩', fields: ['holds'] },
  spawn: { icon: '✳', fields: ['who'] },
  ignite: { icon: '🔥', fields: ['power'] },
  heater: { icon: '♨', fields: ['power'] },
  lookout: { icon: '👁', fields: ['range'] },
  axle: { icon: '⚙', fields: ['radius', 'physics'] },
};

/** The seat's poses (rigLayout.json seat.poses): { id: label }. */
export const SEAT_POSES = Object.fromEntries(Object.entries(NAV.seat.poses).map(([k, v]) => [k, v.label]));
/**
 * FEAT-381: a seat point's person, seated in its pose (sit when none, or one not known), as limbs from a to b (m) of
 * radius r in the point's frame: the hips at the point, facing +x (forward), y up, z to the right. Pure.
 */
export function seatSegments(pose = 'sit') {
  const B = NAV.seat.body, P = NAV.seat.poses[pose] ?? NAV.seat.poses.sit;
  const D = Math.PI / 180;
  const add = (a, d, len) => [a[0] + d[0] * len, a[1] + d[1] * len, a[2] + d[2] * len].map(r3);
  const out = [];
  const seg = (name, a, b, r) => out.push({ name, a: a.map(r3), b: b.map(r3), r });
  const half = (P.legsApart ?? B.hipWidth) / 2;
  const th = (P.thigh ?? 0) * D, sh = (P.shin ?? 0) * D;
  for (const [side, z] of [['L', -half], ['R', half]]) {
    const hip = [0, 0, z];
    const knee = add(hip, [Math.cos(th), Math.sin(th), 0], B.thigh);
    const ankle = add(knee, [Math.sin(sh), -Math.cos(sh), 0], B.shin);
    seg(`thigh${side}`, hip, knee, B.limb * 1.25);
    seg(`shin${side}`, knee, ankle, B.limb);
    seg(`foot${side}`, ankle, add(ankle, [1, 0, 0], B.foot), B.limb * 0.8);
  }
  const lean = (P.lean ?? 0) * D;
  const up = [-Math.sin(lean), Math.cos(lean), 0];
  const chest = add([0, 0, 0], up, B.torso);
  seg('torso', [0, 0, 0], chest, B.trunk);
  const neck = add(chest, up, B.neck);
  seg('neck', chest, neck, B.limb * 0.8);
  const head = add(neck, up, B.head);
  seg('head', head, head, B.head);
  const arm = (P.arm ?? 0) * D, fore = arm + (P.foreArm ?? 0) * D;
  for (const [side, z] of [['L', -B.shoulderWidth / 2], ['R', B.shoulderWidth / 2]]) {
    const sh0 = [chest[0], chest[1] - B.trunk * 0.4, z];
    const elbow = add(sh0, [Math.sin(arm), -Math.cos(arm), 0], B.upperArm);
    seg(`upperArm${side}`, sh0, elbow, B.limb);
    seg(`foreArm${side}`, elbow, add(elbow, [Math.sin(fore), -Math.cos(fore), 0], B.foreArm), B.limb * 0.85);
  }
  return out;
}

/** A layout to edit (a rig's, or the layout itself), copied; {} when none. */
const copyOf = (L) => clone(layoutOf(L)) ?? {};
const vec3 = (v, what) => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => Number.isFinite(+x) || (typeof x === 'string' && x.startsWith('$')))) throw new Error(`${what}: [x, y, z]`);
  return v.map((x) => (typeof x === 'string' ? x : r3(+x)));
};
/** A part's entry, its fields checked (an object, a place, repeat, mirror, flip). */
function cleanPart(P) {
  if (!isPlain(P) || !P.object) throw new Error('A part names its library object (object: a library id, e.g. buildings/parts/window)');
  const out = { ...clone(P) };
  for (const k of ['at', 'rot']) if (out[k] != null) out[k] = vec3(out[k], k);
  for (const k of ['mirror', 'flip']) if (out[k] != null) out[k] = (Array.isArray(out[k]) ? out[k] : [out[k]]).filter((a) => ['x', 'y', 'z'].includes(a));
  if (out.repeat != null) out.repeat = cleanRepeat(out.repeat);
  return out;
}
/** A repeat checked: one ({ axis, count, spacing, from } | { axis, at } | { axis, count, from, to }) or a list. */
export function cleanRepeat(R) {
  if (Array.isArray(R)) return R.map(cleanRepeat);
  // (a ring, FEAT-485: kept as it is, its numbers or "$name" / "=…"; rig/rigLayout.js ringCopies reads it)
  if (isPlain(R) && isPlain(R.ring)) {
    if (R.ring.r == null) throw new Error('repeat: a ring { r, count | spacing, from?, span?, gap?, face? } needs its radius r');
    return { ring: clone(R.ring) };
  }
  if (!isPlain(R) || !['x', 'y', 'z'].includes(R.axis)) throw new Error('repeat: { axis: x | y | z, count, spacing, from? } or { axis, at: [offsets] } or { axis, count, from, to }');
  const out = { axis: R.axis };
  for (const k of ['count', 'spacing', 'from', 'to']) if (R[k] != null && R[k] !== '') out[k] = typeof R[k] === 'string' && R[k].startsWith('$') ? R[k] : r3(+R[k]);
  if (Array.isArray(R.at)) out.at = R.at.map((x) => (typeof x === 'string' ? x : r3(+x)));
  if (out.at == null && out.count == null) throw new Error('repeat: its count (or at: its offsets)');
  return out;
}
const partIndex = (L, id) => {
  const ids = readParts(L.parts).map((E) => E.id);
  const k = ids.indexOf(String(id));
  if (k < 0) throw new Error(`No part “${id}” (${ids.join(', ') || 'none'})`);
  return k;
};
/** An id not yet taken by a part. */
function freeId(L, base) {
  const ids = new Set((L.parts ?? []).map((P) => P.id));
  let id = String(base).split('/').pop().replace(/[^a-zA-Z0-9]+/g, '-') || 'part';
  for (let n = 2; ids.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
  return id;
}

export function addPart(L0, part) {
  const L = copyOf(L0);
  const P = cleanPart(part);
  P.id = P.id && !(L.parts ?? []).some((Q) => Q.id === P.id) ? P.id : freeId(L, P.id ?? P.object);
  (L.parts ??= []).push(P);
  return L;
}
export function updatePart(L0, id, patch = {}) {
  const L = copyOf(L0);
  const k = partIndex(L, id);
  const next = { ...L.parts[k], ...clone(patch) };
  for (const key of Object.keys(patch)) if (patch[key] === null) delete next[key];
  L.parts[k] = cleanPart(next);
  return L;
}
export function removePart(L0, id) {
  const L = copyOf(L0);
  L.parts.splice(partIndex(L, id), 1);
  return L;
}
export const setRepeat = (L, id, repeat) => updatePart(L, id, { repeat: repeat == null ? null : repeat });

/** A frame, point, box, space or table set (value null: removed). */
export function setItem(L0, kind, name, value) {
  const key = LAYOUT_KINDS[kind] ?? kind;
  if (!Object.values(LAYOUT_KINDS).includes(key)) throw new Error(`kind: ${Object.keys(LAYOUT_KINDS).join(', ')}`);
  if (!name) throw new Error('Its name');
  const L = copyOf(L0);
  if (value == null) {
    if (!L[key]?.[name]) throw new Error(`No ${kind} “${name}”`);
    delete L[key][name];
    return L;
  }
  const V = clone(value);
  if (key === 'points' && !V.type) throw new Error('A point has its type (seat, door, portal, spawn, ignite, heater, lookout, axle, station, …)');
  for (const k of ['at', 'rot', 'min', 'max']) if (V[k] != null) V[k] = vec3(V[k], k);
  (L[key] ??= {})[name] = V;
  const bad = checkLayout(L).filter((p) => p.includes(`${name}`));
  if (bad.length) throw new Error(bad.join('; '));
  return L;
}

/** A part ('part:<id>' or its id) or a named item ('point:<name>', or the name) moved: to at / rot, or by a step. */
export function moveItem(L0, ref, { at, rot, by } = {}) {
  const L = copyOf(L0);
  const [kind, name] = String(ref).includes(':') ? String(ref).split(':') : [null, String(ref)];
  let E = null;
  if (kind === 'part' || (kind == null && (L.parts ?? []).some((P) => P.id === name))) E = L.parts[partIndex(L, name)];
  else {
    for (const key of kind ? [LAYOUT_KINDS[kind]] : ['points', 'frames', 'boxes', 'spaces']) if (L[key]?.[name]) E = L[key][name];
  }
  if (!E) throw new Error(`Nothing called “${ref}” in the layout`);
  if (at) E.at = vec3(at, 'at');
  if (by) E.at = vec3((E.at ?? [0, 0, 0]).map((v, i) => r3((+v || 0) + +by[i])), 'by');
  if (rot) E.rot = vec3(rot, 'rot');
  return L;
}

/* ---------------------------------------------------------------- words for places */
/** Its extent: { min, max } of its boxes, spaces, points and parts (or its own `bounds`). */
export function layoutBounds(L0, ctx = {}) {
  const L = layoutOf(L0);
  if (isPlain(L.bounds)) return { min: L.bounds.min.slice(), max: L.bounds.max.slice() };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const add = (p) => p.forEach((v, k) => ((min[k] = Math.min(min[k], v)), (max[k] = Math.max(max[k], v))));
  for (const b of [...layoutBoxes(L, null, ctx), ...layoutSpaces(L, null, ctx)]) add(b.min), add(b.max);
  for (const p of [...layoutPoints(L, null, ctx), ...layoutParts(L, ctx)]) add(p.position);
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}
/** The sides by name: [axis, end (+1 max, −1 min)]. */
export const SIDES = {
  front: ['x', 1], bow: ['x', 1], head: ['x', 1], fore: ['x', 1], back: ['x', -1], stern: ['x', -1], rear: ['x', -1], aft: ['x', -1],
  right: ['z', 1], starboard: ['z', 1], left: ['z', -1], port: ['z', -1], top: ['y', 1], roof: ['y', 1], bottom: ['y', -1], floor: ['y', -1],
  north: ['z', -1], south: ['z', 1], east: ['x', 1], west: ['x', -1],
};
const AXI = { x: 0, y: 1, z: 2 };
/** A point named by a word: a named point, frame, space or box (a space's floor middle), else a side's middle. null: none. */
export function spotOf(L0, word, ctx = {}) {
  const L = layoutOf(L0);
  const w = String(word ?? '').trim();
  const low = w.toLowerCase();
  const named = (list) => list.find((x) => x.name === w || x.name?.toLowerCase() === low);
  const p = named(layoutPoints(L, null, ctx));
  if (p) return p.position.map(r3);
  if (L.frames?.[w]) return layoutPoints({ layout: { frames: L.frames, points: { _: { type: '_', frame: w } } } })[0].position.map(r3);
  const s = named(layoutSpaces(L, null, ctx)) ?? named(layoutBoxes(L, null, ctx));
  if (s) return [r3((s.min[0] + s.max[0]) / 2), r3(s.min[1]), r3((s.min[2] + s.max[2]) / 2)];
  const side = SIDES[low.replace(/^the /, '')];
  if (!side) return null;
  const B = layoutBounds(L, ctx);
  const mid = B.min.map((v, k) => (v + B.max[k]) / 2);
  const a = AXI[side[0]];
  mid[a] = side[1] > 0 ? B.max[a] : B.min[a];
  if (side[0] !== 'y') mid[1] = B.min[1];
  return mid.map(r3);
}

/**
 * Parts along a side: `object` every `spacing` m along the side's wall (`side`: north, south, east, west, front, back,
 * left, right …), `margin` m in from its ends, `height` m up (a window's sill), on `storeys` storeys `storeyHeight` m
 * apart (a count or "$storeys"), into the host's part `into`; each turned to face out of that side. → the new layout.
 */
export function placeAlong(L0, { object, side = 'south', spacing = 2, margin = null, height = 1, storeys = 1, storeyHeight = 3, into = null, id = null, frame = null, mirror = null, when = null } = {}) {
  const S = SIDES[String(side).toLowerCase()];
  if (!S || S[0] === 'y') throw new Error(`side: ${Object.keys(SIDES).filter((k) => SIDES[k][0] !== 'y').join(', ')}`);
  if (!(+spacing > 0)) throw new Error('spacing: metres over 0');
  const B = layoutBounds(L0);
  const a = AXI[S[0]], along = S[0] === 'x' ? 'z' : 'x', b = AXI[along];
  const len = B.max[b] - B.min[b];
  const m = margin == null ? Math.min(+spacing / 2, len / 2) : +margin;
  const count = Math.max(1, Math.floor((len - 2 * m) / +spacing + 1e-9) + 1);
  // (the row centred on the wall)
  const first = (B.min[b] + B.max[b]) / 2 - ((count - 1) * +spacing) / 2;
  const at = [0, B.min[1] + +height, 0];
  at[a] = S[1] > 0 ? B.max[a] : B.min[a];
  at[b] = first;
  // (its +z out of the side: south +z 0°, north −z 180°, east +x 90°, west −x −90°)
  const yaw = S[0] === 'z' ? (S[1] > 0 ? 0 : 180) : S[1] > 0 ? 90 : -90;
  const repeat = [{ axis: along, count, spacing: +spacing }];
  if (storeys !== 1 && storeys !== '1') repeat.push({ axis: 'y', count: storeys, spacing: +storeyHeight });
  return addPart(L0, { id: id ?? `${String(object).split('/').pop()}-${side}`, object, ...(into ? { into } : {}), ...(frame ? { frame } : {}), at: at.map(r3), rot: [0, yaw, 0], repeat: repeat.length === 1 ? repeat[0] : repeat, ...(mirror ? { mirror } : {}), ...(when ? { when } : {}) });
}

/** A compact summary: its frames, points by type, boxes, spaces, tables and parts with their copies. */
export function layoutSummary(L0, ctx = {}) {
  const L = layoutOf(L0);
  const byType = {};
  for (const [n, p] of Object.entries(L.points ?? {})) (byType[p.type] ??= []).push(`${n}@${(p.at ?? [0, 0, 0]).join(',')}${p.frame ? ` in ${p.frame}` : ''}`);
  const copies = {};
  for (const P of layoutParts(L, ctx)) copies[P.id] = (copies[P.id] ?? 0) + 1;
  return {
    frames: Object.keys(L.frames ?? {}),
    points: byType,
    boxes: Object.entries(L.boxes ?? {}).map(([n, b]) => `${n} (${b.type})`),
    spaces: Object.entries(L.spaces ?? {}).map(([n, s]) => `${n} (${s.type})`),
    tables: Object.keys(L.tables ?? {}),
    parts: readParts(L.parts).map((P) => ({ id: P.id, object: P.object, ...(P.into ? { into: P.into } : {}), ...(P.frame ? { frame: P.frame } : {}), ...(P.at ? { at: P.at } : {}), ...(P.repeat ? { repeat: P.repeat } : {}), ...(P.mirror ? { mirror: P.mirror } : {}), ...(P.flip ? { flip: P.flip } : {}), ...(P.when ? { when: P.when } : {}), copies: copies[P.id] ?? 0 })),
    bounds: layoutBounds(L, ctx),
    problems: checkLayout(L),
  };
}

/* ---------------------------------------------------------------- the assistant's tools (editor/assistantApi.js) */
/** The assistant's tables: the rig events' store (the workbench's per-item edits), keyed by the target. */
export const RIG_LAYOUT_LIBRARY = { editRigLayout: 'rigEvents' };
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/** A building's (a library object's) layout from its entry.json: its table ([{ id, at, rot, scale, part }]) as parts. */
export async function objectLayout(id) {
  const { objectPath, resolveObjectId } = await import('../objects/libraryIds.js');
  const rel = `library/objects/${objectPath(resolveObjectId(id))}/entry.json`;
  let entry;
  if (isNode) entry = JSON.parse(process.getBuiltinModule('node:fs').readFileSync(new URL(`../../public/${rel}`, import.meta.url), 'utf8'));
  else {
    const r = await fetch(rel);
    if (!r.ok) throw new Error(`${id}: no entry (${r.status})`);
    entry = await r.json();
  }
  const L = entry.layout;
  return Array.isArray(L) ? { parts: L } : isPlain(L) ? L : {};
}
/** The key a target's edits are kept under, and its layout now (the edits', else its file's). */
async function targetLayout(T, target) {
  const t = String(target ?? '');
  if (!t) throw new Error('target: a rig ("train#emu") or a building’s library object id');
  const R = t.includes('#') || !t.includes('/') ? rigRef(t) : null;
  const key = R ? `${R.file}#${R.id}` : `object:${t}`;
  const own = T?.lib?.[key] ?? loadRigEvents(T?.o?.storage ?? globalThis.localStorage)?.[key];
  if (own?.layout) return { key, layout: own.layout };
  if (R) return { key, layout: clone(R.rig.layout ?? {}) };
  return { key, layout: await objectLayout(t) };
}
/** The layouts there are: each rig file's rigs with one ('file#rig'). */
export function layoutTargets() {
  const out = [];
  for (const f of RIG_FILE_NAMES) for (const [id, r] of Object.entries(rigFile(f)?.rigs ?? {})) if (r?.layout) out.push(`${f}#${id}`);
  return out;
}
/** No target given: the Rig workbench's item (its rig file's rig, else it as a library object), else null. */
export function defaultLayoutTarget() {
  const P = globalThis.__rigWorkbenchPanel;
  const id = P?.id;
  if (!id) return null;
  const F = rigFileOfItem(id);
  if (F?.rig?.layout) return `${F.file}#${F.id}`;
  return String(id).includes('/') ? String(id) : null;
}
export const rigLayoutMethods = {
  async getRigLayout({ target = null } = {}) {
    target ??= defaultLayoutTarget();
    if (!target) return { target: null, note: 'No target: name one of these, or a building’s library id.', targets: layoutTargets() };
    const { key, layout } = await targetLayout(this, target);
    return { target: key, ...layoutSummary(layout) };
  },
};
/** A point's place: at, or a word (near: bow, kitchen, the south side …) and a step from it (by). */
function placeOf(L, a) {
  const base = a.at ?? (a.near != null ? spotOf(L, a.near) : null);
  if (a.near != null && !base) throw new Error(`No place “${a.near}” (a point, frame or space’s name, or a side: ${Object.keys(SIDES).join(', ')})`);
  return base ? (a.by ? base.map((v, i) => r3(v + +a.by[i])) : base) : null;
}
export const rigLayoutPlans = {
  async editRigLayout(a, T) {
    const { key, layout } = await targetLayout(T, a.target);
    let L = layout;
    let what;
    switch (a.op) {
      case 'addPart': {
        const at = placeOf(L, a);
        L = addPart(L, { ...(a.part ?? {}), ...(a.id ? { id: a.id } : {}), ...(at ? { at } : {}), ...(a.rot ? { rot: a.rot } : {}), ...(a.repeat ? { repeat: a.repeat } : {}) });
        what = `part “${L.parts.at(-1).id}” added`;
        break;
      }
      case 'movePart':
        L = moveItem(L, `part:${a.id}`, { at: placeOf(L, { ...a, by: a.near != null ? a.by : null }) ?? undefined, rot: a.rot, by: a.near == null ? a.by : undefined });
        what = `part “${a.id}” moved`;
        break;
      case 'removePart':
        L = removePart(L, a.id);
        what = `part “${a.id}” removed`;
        break;
      case 'setRepeat':
        L = setRepeat(L, a.id, a.repeat ?? null);
        what = `part “${a.id}” repeats ${a.repeat ? JSON.stringify(a.repeat) : 'no more'}`;
        break;
      case 'placeAlong':
        L = placeAlong(L, { object: a.part?.object, into: a.part?.into, id: a.id, side: a.side, spacing: a.spacing, storeys: a.storeys, height: a.height, storeyHeight: a.storeyHeight, margin: a.margin });
        what = `${L.parts.at(-1).id}: every ${a.spacing ?? 2} m along the ${a.side ?? 'south'} side${a.storeys > 1 || typeof a.storeys === 'string' ? ` on ${a.storeys} storeys` : ''}`;
        break;
      case 'addPoint': {
        if (!a.type) throw new Error('addPoint: its type (seat, door, portal, spawn, ignite, heater, lookout, axle, station …)');
        const at = placeOf(L, a);
        if (!at) throw new Error('addPoint: at [x, y, z] or near (a name or a side)');
        const name = a.id ?? `${a.type}${Object.keys(L.points ?? {}).filter((n) => n.startsWith(a.type)).length + 1}`;
        L = setItem(L, 'point', name, { type: a.type, at, ...(a.rot ? { rot: a.rot } : {}), ...(a.data ?? {}) });
        what = `${a.type} “${name}” at ${at.join(', ')}`;
        break;
      }
      case 'movePoint':
        L = moveItem(L, `point:${a.id}`, { at: placeOf(L, { ...a, by: a.near != null ? a.by : null }) ?? undefined, rot: a.rot, by: a.near == null ? a.by : undefined });
        what = `point “${a.id}” moved`;
        break;
      case 'removePoint':
        L = setItem(L, 'point', a.id, null);
        what = `point “${a.id}” removed`;
        break;
      case 'setItem':
        L = setItem(L, a.kind, a.id, a.data ?? null);
        what = `${a.kind} “${a.id}” ${a.data ? 'set' : 'removed'}`;
        break;
      default:
        throw new Error('op: addPart, movePart, removePart, setRepeat, placeAlong, addPoint, movePoint, removePoint, setItem');
    }
    T.lib[key] = { ...(T.lib[key] ?? {}), layout: L };
    return { summary: `${key}: ${what}.`, result: { target: key, layout: layoutSummary(L) } };
  },
};

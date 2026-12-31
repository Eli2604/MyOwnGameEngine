/**
 * A kind's layout in its rig file (PLAN3 HH, FEAT-206 R3): where things are on it, as data, in place of the tables in
 * the code (frigateLayout's stations and hull lines, subLayout's, the train's parts, a building's windows and doors).
 * One mechanism for all: named frames, typed points, boxes, spaces, offset tables and parts placed by a table.
 *
 *   layout: {
 *     frames: { <name>: { at: [x, y, z], rot: [x°, y°, z°], parent?: <frame>, note? } }
 *                 a named frame in the host's (the deck, the turret ring, a storey, a bay)
 *     points: { <name>: { type, at, rot?, frame?, when?, repeat?, mirror?, …its own data } }
 *                 a typed point: station, mount, hatch, ladder, door, portal, seat, spawn, ignite, heater, lookout,
 *                 axle, … (any word: the type is the driver's); the rest of the entry is carried as it is (a heater's
 *                 power, an axle's radius and its physics, a ladder's top, a seat's pose)
 *     boxes:  { <name>: { type: 'walk' | 'floor' | 'wall' | 'stairs' | …, min, max, frame?, when?, repeat? } }
 *                 boxes in a frame (walk boxes, what is stood on, what stops a man)
 *     spaces: { <name>: { type: 'compartment' | 'tank' | 'room' | …, min, max, frame?, storey?, …(capacity, contents,
 *                 floods, its doors …) } }   compartments, tanks, a floor plan's rooms
 *     tables: { <name>: { along: [u…], across?: [v…], values: [[…]] | […], unit?, note? } }
 *                 offset tables (a hull's half-breadths by station and waterline): offsetTable() samples them
 *     parts:  [ { id?, object: '<library id>', into?: '<the host's part or piece>', frame?, at?, rot?, scale?, turn?,
 *                 mirror?: ['x' | 'y' | 'z'], flip?: […], repeat?: Repeat | [Repeat], when?: Cond, show?: { piece: Cond } } ]
 *                 parts placed by a table: a body and its cab, pantograph and door leaves; a building's window per bay
 *                 and floor module per storey
 *   }
 *
 *   at, rot     metres and degrees (Euler XYZ, three.js's order), in the entry's frame (the host's when none)
 *   turn        degrees about y, after rot (a cab turned round at the back)
 *   scale       a number or [x, y, z]
 *   mirror      a copy mirrored across its frame's plane through the frame's origin (the host's when it has no frame)
 *               for each axis named (port and starboard:
 *               mirror ['z']); flip: a copy flipped in place, about the part's own origin (a door's other leaf)
 *   Repeat      { axis: 'x' | 'y' | 'z', count, spacing, from? (the first's offset, 0) } | { axis, at: [offsets] } |
 *               { axis, count, from, to } (count spread from..to); a list of them: a grid (bays × storeys); or a ring
 *               (polar, about the frame's y; FEAT-485, the drone camp's HESCO bastions):
 *               { ring: { r, count | spacing, from?, span?, gap?, face? } }
 *                 r        its radius (m)
 *                 count    how many round it; or spacing: m of arc between them (count = round(arc / spacing), an
 *                          open span one more)
 *                 from     the first one's angle (°, 0); angles as a set-up file's ring (world/gen/terrain/homeSetups.js:
 *                          0° the frame's +z, 90° its +x; a compass bearing b is the angle 180 - b, x east, z south)
 *                 span     the angle it goes round (°, 360; negative: the other way); 360 or more a closed ring (its
 *                          last a step short of its first), less an arc with both ends laid
 *                 gap      { at (°), width (° in all) | arc (m in all) }: the copies within half of it either side of
 *                          `at` left out (a gate); the others keep their index round the whole ring
 *                 face     'out' (each turned its angle: its +z points out), 'centre' (its +z in), 'along' (its +z along
 *                          the ring, the way the angles go), 'none' (default: not turned)
 *               each copy at [sin a · r, 0, cos a · r] plus the entry's `at`, turned by its face about its own place
 *               before the entry's own rot; with linear repeats in the list their offsets add (a ring of rings)
 *   on          a point type: a copy at each of the layout's points of that type (as laid for the context, their
 *               `when`s held), the part's at, rot and repeat in that point's frame; `i` the point's index (FEAT-485:
 *               the camp's launch pads, jammers and floodlight poles where its spots are)
 *   name        a part's name; "{n}" in it is its copy's number (its index + 1, the first index in a grid): "bastion {n}"
 *   Cond        what it is placed under, on the context the driver gives (its flags: { cabFront: true, storeys: 3 }):
 *               'flag', '!flag', or the film script's conditions (cinema/filmScript.js holdsCond: { flag, is },
 *               { all }, { any }, { not })
 *   "$name"     a number written "$name" is the context's value (a repeat's count "$storeys", an offset "$bay")
 *   "=…"        a number written "=…" is a sum of the context's (layoutExpr: "=-$length/2 + 2*$bay", floor, max …):
 *               a village fence's posts and rails along its length (PLAN3 HN)
 *   { param, min?, max?, above?, below?, is? }  a condition on a parameter of the context (a prop's second barrel:
 *               { param: 'count', min: 2 }); min and max inclusive, above and below strict; `param` may be a sum "=…"
 *               of the context (a launch pad laid only inside the ring: { param: '=$radius-1.2-hypot(5.2,-5.4)', above: 0 })
 *
 * A layout with parameters (FEAT-235 W2: a library object laid for any value of its parameters, the brazier's way grown):
 *   the entry's `params` { <name>: { value, min, max, step, label } | { value, options } | { value: true|false } } and
 *   its layout's numbers "=…" of them; layoutContext(params, given) the context for a placement (its defaults filled,
 *   each number clamped to its min and max, an option not listed its default). A part may be a shape in place of an
 *   object (shape parts: laid as the voxelizer's prims, models/voxelizer.js, by layoutShapes):
 *     { name, shape: 'box', min: [x, y, z], max: [x, y, z] }     (or size: [x, y, z] about `at`)
 *     { name, shape: 'cylinder', a: [x, y, z], b: [x, y, z], r }  flat-ended, any axis
 *     { name, shape: 'wedge', min, max, down: 'x' | '-x' | 'z' | '-z' }  a box whose top falls to its min y that way
 *   each with material, color ([r, g, b] 0..1 or '#rrggbb'), variation, anchored, hidden, mode ('carve', 'fill'),
 *   fill; placed by at, rot, scale, repeat, mirror, when as any part. Every number of them may be "=…" or "$name": data,
 *   no code (layoutExpr reads only numbers, the context's names, + - * / ( ) and its functions).
 *
 * The building files' own table (models/buildingFile.js: layout [{ id, at, rot, scale, part }], a stored piece put into
 * a building part) is read as parts: { object: id, into: part, at, rot, scale } (readParts).
 *
 * Each placed thing comes out with its matrix in the host's frame (16 numbers, column-major: three.js
 * Matrix4.fromArray), its position, rotation (radians, XYZ) and scale (negative on a mirrored or flipped axis), and
 * which copy it is: { i (the repeat's index, or [i, j] for a grid), mirror: { x: ±1, … }, flip: { x: ±1, … } }.
 *
 * Pure: no three.js, no DOM.
 */
import { holdsCond } from '../cinema/filmScript.js';

const D2R = Math.PI / 180;
const AX = { x: 0, y: 1, z: 2 };
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ---------------------------------------------------------------- 4×4 matrices (column-major, as three.js) */
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
/** A matrix from a place, a rotation (radians, XYZ) and a scale [x, y, z]. */
export function composeMatrix(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const [a, b, c] = [Math.cos(r[0]), Math.cos(r[1]), Math.cos(r[2])];
  const [d, e, f] = [Math.sin(r[0]), Math.sin(r[1]), Math.sin(r[2])];
  // (three.js Matrix4.makeRotationFromEuler, order XYZ)
  const ae = a * c, af = a * f, be = d * c, bf = d * f;
  const m = [b * c, af + be * e, bf - ae * e, 0, -b * f, ae - bf * e, be + af * e, 0, e, -d * b, a * b, 0, p[0], p[1], p[2], 1];
  for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) m[k * 4 + j] *= s[k];
  return m;
}
/** A matrix's place, rotation (radians, XYZ) and scale (a negative determinant on x). */
export function decomposeMatrix(m) {
  let sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (det < 0) sx = -sx;
  const r11 = m[0] / sx, r12 = m[4] / sy, r13 = m[8] / sz, r22 = m[5] / sy, r23 = m[9] / sz, r32 = m[6] / sy, r33 = m[10] / sz;
  const y = Math.asin(Math.max(-1, Math.min(1, r13)));
  const x = Math.abs(r13) < 0.9999999 ? Math.atan2(-r23, r33) : Math.atan2(r32, r22);
  const z = Math.abs(r13) < 0.9999999 ? Math.atan2(-r12, r11) : 0;
  return { position: [m[12], m[13], m[14]], rotation: [x, y, z], scale: [sx, sy, sz] };
}
/** A point [x, y, z] through a matrix. */
export const applyMatrix = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];

/* ---------------------------------------------------------------- values from the context */
/** A number, "$name" (the context's) or "=…" (a sum of the context's: layoutExpr). */
function num(v, ctx, d = 0) {
  if (typeof v === 'string' && v.startsWith('$')) {
    const x = ctx?.[v.slice(1)];
    return Number.isFinite(+x) ? +x : d;
  }
  if (typeof v === 'string' && v.startsWith('=')) {
    const x = layoutExpr(v.slice(1), ctx);
    return Number.isFinite(x) ? x : d;
  }
  return Number.isFinite(+v) && v !== null && v !== '' ? +v : d;
}

/**
 * A layout's arithmetic on its context (PLAN3 HN: a part laid by a length, a count): numbers, $name (the context's),
 * + - * / and brackets, and floor, ceil, round, min, max, abs, clamp(x, lo, hi), sqrt, cbrt, pow(a, b), hypot, sin, cos; mod(a, b) (a % b) and
 * pick(i, x0, x1, …) (the i-th of the x, the last past them): a model file's hooks, the k-th of a list in turn. A name may
 * be a path into the context's ("$G.W", "$room.0.2": a record's field, a list's item; WP-MODELFILES5B, the climbing
 * gym's plan).
 * "=-$length/2 + 2*$bay". NaN when wrong.
 */
const FN = { floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, abs: Math.abs, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), sqrt: Math.sqrt, cbrt: Math.cbrt, pow: Math.pow, hypot: Math.hypot, sin: Math.sin, cos: Math.cos, atan2: Math.atan2, mod: (a, b) => a % b, pick: (i, ...xs) => xs[Math.max(0, Math.min(xs.length - 1, Math.round(i)))] };
// (a sum's tokens, kept by its text: a model file's sums are worked out again for every placement and repeat, WP-MODELFILES6B)
const TOKENS = new Map();
export function layoutExpr(src, ctx = {}) {
  const key = String(src);
  let T = TOKENS.get(key);
  if (!T) {
    T = key.match(/\$[A-Za-z_]\w*(?:\.\w+)*|[A-Za-z_]\w*|\d*\.?\d+(?:e[+-]?\d+)?|[-+*/(),]/g) ?? [];
    if (TOKENS.size > 4096) TOKENS.clear();
    TOKENS.set(key, T);
  }
  let i = 0;
  const peek = () => T[i], take = () => T[i++];
  const atom = () => {
    const t = take();
    if (t === '(') {
      const v = sum();
      take();
      return v;
    }
    if (t === '-') return -atom();
    if (t === '+') return atom();
    if (t?.startsWith('$')) {
      const k = t.slice(1);
      if (k in (ctx ?? {}) || !k.includes('.')) return +(ctx?.[k] ?? NaN);
      return +(k.split('.').reduce((v, j) => v?.[j], ctx) ?? NaN);
    }
    if (t === 'pi') return Math.PI;
    if (t && FN[t]) {
      take(); // (
      const args = [];
      while (peek() !== ')' && i < T.length) {
        args.push(sum());
        if (peek() === ',') take();
      }
      take();
      return FN[t](...args);
    }
    return t != null && /^[\d.]/.test(t) ? +t : NaN;
  };
  const prod = () => {
    let v = atom();
    while (peek() === '*' || peek() === '/') v = take() === '*' ? v * atom() : v / atom();
    return v;
  };
  const sum = () => {
    let v = prod();
    while (peek() === '+' || peek() === '-') v = take() === '+' ? v + prod() : v - prod();
    return v;
  };
  const v = sum();
  return i === T.length ? v : NaN;
}
/** A layout's number: a number, "$name" or "=…" of the context (d: when it is none or wrong). */
export const layoutNum = (v, ctx = {}, d = 0) => num(v, ctx, d);

/**
 * A placement's context from an entry's parameters (FEAT-235 W2): each its given value or its default, a number clamped
 * to its min and max (a number not a number: its default), an option not among its options its default, a yes/no a
 * boolean. Names the entry does not have are passed on as they are (the model's own: its times, its flow).
 */
export function layoutContext(params = {}, given = {}) {
  const out = { ...given };
  for (const [k, S] of Object.entries(params ?? {})) {
    const v = given?.[k] ?? S.value;
    if (Array.isArray(S.options)) out[k] = S.options.includes(v) ? v : S.value;
    else if (typeof S.value === 'boolean') out[k] = typeof v === 'boolean' ? v : !!v && v !== 'false';
    else if (typeof S.value === 'number') {
      const x = Number.isFinite(+v) && v !== null && v !== '' ? +v : S.value;
      out[k] = Math.max(S.min ?? -Infinity, Math.min(S.max ?? Infinity, x));
    } else out[k] = v;
  }
  return out;
}
const vec = (v, ctx, d = 0) => (Array.isArray(v) ? [0, 1, 2].map((k) => num(v[k], ctx, d)) : [d, d, d]);
const scaleOf = (s, ctx) => (s == null ? [1, 1, 1] : Array.isArray(s) ? vec(s, ctx, 1) : [num(s, ctx, 1), num(s, ctx, 1), num(s, ctx, 1)]);

/**
 * A condition on the context: 'flag', '!flag', a film script condition (holdsCond's { flag, is }, all, any, not), or
 * one on a parameter: { param, min?, max?, above?, below?, is? } (a barrel shown from a count of 2: { param: 'count',
 * min: 2 }; `param` a sum "=…" of the context's: FEAT-485).
 */
export function layoutHolds(when, ctx = {}) {
  if (when == null || when === true) return true;
  if (when === false) return false;
  if (typeof when === 'string') return when.startsWith('!') ? !ctx[when.slice(1)] : !!ctx[when];
  const param = (c) => () => {
    const v = typeof c.param === 'string' && c.param.startsWith('=') ? layoutExpr(c.param.slice(1), ctx) : ctx[c.param];
    return (c.is === undefined || v === c.is) && (c.min == null || +v >= c.min) && (c.max == null || +v <= c.max) && (c.above == null || +v > c.above) && (c.below == null || +v < c.below);
  };
  const conv = (c) => (typeof c === 'string' ? (c.startsWith('!') ? { not: { flag: c.slice(1) } } : { flag: c }) : isPlain(c) && c.param != null ? param(c) : isPlain(c) ? Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k === 'all' || k === 'any' ? v.map(conv) : k === 'not' ? conv(v) : v])) : c);
  // (the film's player is the context: its flags; the context's truthy values, as 'flag' reads them)
  const flags = Object.fromEntries(Object.entries(ctx).map(([k, v]) => [k, typeof v === 'boolean' ? v : !!v]));
  return holdsCond({ flags, bt: 0, saw: () => false, since: () => 0 }, conv(when));
}

/* ---------------------------------------------------------------- frames */
/** A named frame's matrix in the host's (its parents' composed); the identity for none. Throws on a loop or a frame not there. */
export function frameMatrix(layout, name, ctx = {}, seen = new Set()) {
  if (name == null || name === '') return identity();
  const F = layout?.frames?.[name];
  if (!F) throw new Error(`No frame “${name}” in the layout (${Object.keys(layout?.frames ?? {}).join(', ') || 'none'})`);
  if (seen.has(name)) throw new Error(`The frames loop at “${name}”`);
  seen.add(name);
  const own = composeMatrix(vec(F.at, ctx), vec(F.rot, ctx).map((v) => v * D2R), scaleOf(F.scale, ctx));
  return F.parent ? mul(frameMatrix(layout, F.parent, ctx, seen), own) : own;
}

/* ---------------------------------------------------------------- copies: repeat, mirror, flip */
/** A repeat's offsets along its axis. */
function offsets(R, ctx) {
  if (Array.isArray(R.at)) return R.at.map((v) => num(v, ctx));
  const n = Math.max(0, Math.floor(num(R.count, ctx, 1)));
  const from = num(R.from, ctx, 0);
  if (R.to != null) return Array.from({ length: n }, (_, k) => (n === 1 ? from : from + ((num(R.to, ctx) - from) * k) / (n - 1)));
  const sp = num(R.spacing, ctx, 0);
  return Array.from({ length: n }, (_, k) => from + sp * k);
}
/**
 * A ring's copies (FEAT-485: a polar repeat, see the head of this file): [{ offset: [x, 0, z], yaw (radians), k (its
 * index round the whole ring) }], those in its gap left out.
 */
export function ringCopies(G = {}, ctx = {}) {
  const r = num(G.r, ctx, 0), from = num(G.from, ctx, 0), span = num(G.span, ctx, 360);
  const closed = Math.abs(span) >= 360;
  const sp = num(G.spacing, ctx, 0);
  const n = Math.max(0, Math.floor(G.count != null ? num(G.count, ctx, 1) : sp > 0 ? Math.round((r * Math.abs(span) * D2R) / sp) + (closed ? 0 : 1) : 1));
  const step = closed ? span / Math.max(1, n) : n > 1 ? span / (n - 1) : 0;
  const gap = isPlain(G.gap) ? { at: num(G.gap.at, ctx, 0) * D2R, half: G.gap.width != null ? (num(G.gap.width, ctx, 0) / 2) * D2R : r > 0 ? num(G.gap.arc, ctx, 0) / 2 / r : 0 } : null;
  const face = { out: 0, centre: Math.PI, center: Math.PI, in: Math.PI, along: Math.PI / 2 }[G.face];
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = (from + step * k) * D2R;
    if (gap && gap.half > 0) {
      const d = a - gap.at;
      if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < gap.half) continue;
    }
    out.push({ offset: [Math.sin(a) * r, 0, Math.cos(a) * r], yaw: face == null ? 0 : a + face, k });
  }
  return out;
}

/** Every copy an entry makes: [{ offset: [x, y, z], yaw, i, mirror: { x: ±1 … }, flip: { … } }]. */
function copiesOf(E, ctx) {
  const reps = E.repeat == null ? [] : Array.isArray(E.repeat) ? E.repeat : [E.repeat];
  let list = [{ offset: [0, 0, 0], yaw: 0, idx: [] }];
  for (const R of reps) {
    const next = [];
    if (isPlain(R?.ring)) {
      const ring = ringCopies(R.ring, ctx);
      for (const c of list) for (const q of ring) next.push({ offset: c.offset.map((v, a) => v + q.offset[a]), yaw: c.yaw + q.yaw, idx: [...c.idx, q.k] });
    } else {
      const a = AX[R.axis] ?? 0;
      for (const c of list) offsets(R, ctx).forEach((v, k) => { const o = c.offset.slice(); o[a] += v; next.push({ offset: o, yaw: c.yaw, idx: [...c.idx, k] }); });
    }
    list = next;
  }
  const signs = (axes) => {
    let out = [{}];
    for (const ax of axes ?? []) out = out.flatMap((s) => [{ ...s, [ax]: 1 }, { ...s, [ax]: -1 }]);
    return out;
  };
  const mirrors = signs(E.mirror), flips = signs(E.flip);
  const out = [];
  for (const c of list) for (const m of mirrors) for (const f of flips) out.push({ offset: c.offset, yaw: c.yaw, i: c.idx.length === 0 ? 0 : c.idx.length === 1 ? c.idx[0] : c.idx, mirror: m, flip: f });
  return out;
}
const signVec = (s) => [s.x ?? 1, s.y ?? 1, s.z ?? 1];

/** One entry's copies placed: [{ matrix, position, rotation, scale, i, mirror, flip }]. */
function place(layout, E, ctx) {
  if (!layoutHolds(E.when, ctx)) return [];
  // (on a type of point, FEAT-485: a copy in each such point's frame, its index the point's)
  if (E.on != null) {
    const { on, ...rest } = E;
    return pointsPlaced(layout, on, ctx).flatMap((P, j) => place(layout, { ...rest, frame: undefined }, ctx).map((c) => {
      const m = mul(P.matrix, c.matrix);
      const d = decomposeMatrix(m);
      return { ...c, matrix: m, position: d.position, rotation: d.rotation, scale: d.scale, i: E.repeat == null ? j : [j, c.i].flat() };
    }));
  }
  const F = frameMatrix(layout, E.frame, ctx);
  const at = vec(E.at, ctx);
  const rot = vec(E.rot, ctx).map((v) => v * D2R);
  const own = mul(composeMatrix([0, 0, 0], [0, num(E.turn, ctx) * D2R, 0]), composeMatrix([0, 0, 0], rot, scaleOf(E.scale, ctx)));
  return copiesOf(E, ctx).map((c) => {
    const ms = signVec(c.mirror), fs = signVec(c.flip);
    // (in the frame: mirrored across the host's planes; placed at its point plus its repeat's offset (a ring's copy
    // turned by its face about its place); flipped in place)
    const p = [at[0] + c.offset[0], at[1] + c.offset[1], at[2] + c.offset[2]];
    const own2 = c.yaw ? mul(composeMatrix([0, 0, 0], [0, c.yaw, 0]), own) : own;
    const m = mul(F, mul(composeMatrix([0, 0, 0], [0, 0, 0], ms), mul(composeMatrix(p), mul(own2, composeMatrix([0, 0, 0], [0, 0, 0], fs)))));
    const d = decomposeMatrix(m);
    return { matrix: m, position: d.position, rotation: d.rotation, scale: d.scale, i: c.i, mirror: c.mirror, flip: c.flip };
  });
}
/** A layout's points of a type placed (their own `on` not followed: a point is not laid on points). */
function pointsPlaced(L, type, ctx) {
  const out = [];
  for (const E of Object.values(L.points ?? {})) if (E.type === type) out.push(...place(L, { ...E, on: undefined }, ctx));
  return out;
}

/* ---------------------------------------------------------------- reading */
const PLACE_KEYS = new Set(['at', 'rot', 'scale', 'turn', 'frame', 'when', 'repeat', 'mirror', 'flip', 'on']);
/** A part's name with its copy's number in it ("{n}": its index + 1, the first index in a grid; FEAT-485). */
const nameOf = (E, i) => (typeof E.name === 'string' && E.name.includes('{n}') ? { name: E.name.replaceAll('{n}', String((Array.isArray(i) ? i[0] : i) + 1)) } : {});
const dataOf = (E) => Object.fromEntries(Object.entries(E).filter(([k]) => !PLACE_KEYS.has(k)));

/** A rig's layout (a rig, or the layout itself), or {}. */
export const layoutOf = (rig) => (isPlain(rig?.layout) ? rig.layout : isPlain(rig) && (rig.frames || rig.points || rig.parts || rig.boxes || rig.spaces || rig.tables) ? rig : {});

/**
 * The parts table as entries: each { id, object, into, …placing }. Reads the building files' table too ({ id, at, rot,
 * scale, part }: id the stored piece's object, part the building's part it goes into).
 */
export function readParts(list) {
  return (Array.isArray(list) ? list : []).map((E, k) => {
    if (E.object == null && E.id != null) {
      const { id, part, ...rest } = E;
      return { id: `${id}#${k}`, object: id, ...(part != null ? { into: part } : {}), ...rest };
    }
    return { id: E.id ?? `${E.object ?? 'part'}#${k}`, ...E };
  });
}

/** The parts placed for a context: [{ id, object, into, show (each piece's on/off), …the entry's data, matrix, position, rotation, scale, i, mirror, flip }]. */
export function layoutParts(rig, ctx = {}) {
  const L = layoutOf(rig);
  const out = [];
  for (const E of readParts(L.parts)) {
    const show = E.show ? Object.fromEntries(Object.entries(E.show).map(([piece, c]) => [piece, layoutHolds(c, ctx)])) : undefined;
    for (const P of place(L, E, ctx)) out.push({ ...dataOf(E), ...nameOf(E, P.i), ...(show ? { show } : {}), ...P });
  }
  return out;
}

const SHAPES = new Set(['box', 'cylinder', 'wedge']);
const rgbOf = (c) => {
  if (Array.isArray(c)) return c.map((v) => +v);
  const v = parseInt(String(c ?? '#999999').replace('#', ''), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};
/** A matrix that only moves, stretches and mirrors along the axes (a box stays a box)? */
const axisAligned = (m) => [1, 2, 4, 6, 8, 9].every((k) => Math.abs(m[k]) < 1e-9) && [0, 5, 10].every((k) => Math.abs(m[k]) > 1e-9);
/** The inverse of a placing matrix (rotation, scale, move), for a point. */
function inverseOf(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1e-12;
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  return (x, y, z) => {
    const px = x - m[12], py = y - m[13], pz = z - m[14];
    return [inv[0] * px + inv[1] * py + inv[2] * pz, inv[3] * px + inv[4] * py + inv[5] * pz, inv[6] * px + inv[7] * py + inv[8] * pz];
  };
}

/**
 * Its shape parts (FEAT-235 W2) placed for a context as the voxelizer's prims (models/voxelizer.js), in the host's
 * frame: a box (axis-aligned where its placing keeps it so; else a 'custom' prim), a cylinder (its ends placed, its
 * radius by the placing's mean scale), a wedge (a 'custom' prim). Each its material, colour, variation, anchored,
 * hidden, mode, fill; `part` its name. A shape too small (a size ≤ 0) is left out.
 */
export function layoutShapes(rig, ctx = {}) {
  const L = layoutOf(rig);
  const out = [];
  for (const E of readParts(L.parts)) {
    if (!SHAPES.has(E.shape)) continue;
    const look = { material: E.material ?? 'wood', ...(E.color != null ? { color: rgbOf(E.color) } : {}), ...(E.variation != null ? { variation: num(E.variation, ctx) } : {}), ...(E.anchored ? { anchored: true } : {}), ...(E.hidden ? { hidden: true } : {}), ...(E.mode ? { mode: E.mode } : {}), ...(E.fill != null ? { fill: num(E.fill, ctx, 1) } : {}), part: E.name ?? E.id };
    for (const P of place(L, { ...E, at: E.at ?? [0, 0, 0] }, ctx)) {
      const m = P.matrix;
      if (E.shape === 'cylinder') {
        const a = applyMatrix(m, vec(E.a, ctx)), b = applyMatrix(m, vec(E.b, ctx));
        const s = (Math.abs(P.scale[0]) + Math.abs(P.scale[1]) + Math.abs(P.scale[2])) / 3;
        const r = num(E.r, ctx) * s;
        if (r > 0 && Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 0) out.push({ shape: 'cylinder', a, b, r, ...look });
        continue;
      }
      let lo, hi;
      if (E.size != null) {
        const sz = vec(E.size, ctx);
        lo = sz.map((v) => -v / 2);
        hi = sz.map((v) => v / 2);
      } else (lo = vec(E.min, ctx)), (hi = vec(E.max, ctx));
      if (!(hi[0] > lo[0] && hi[1] > lo[1] && hi[2] > lo[2])) continue;
      if (E.shape === 'box' && axisAligned(m)) {
        const A = applyMatrix(m, lo), B = applyMatrix(m, hi);
        out.push({ shape: 'box', min: A.map((v, k) => Math.min(v, B[k])), max: A.map((v, k) => Math.max(v, B[k])), ...look });
        continue;
      }
      // (a wedge, or a box turned: inside where its own frame says)
      const down = String(E.down ?? 'x'), ax = down.endsWith('z') ? 2 : 0, neg = down.startsWith('-');
      const inside = E.shape === 'wedge'
        ? (q) => {
            if (q[0] < lo[0] || q[0] > hi[0] || q[1] < lo[1] || q[2] < lo[2] || q[2] > hi[2]) return false;
            const t = (q[ax] - lo[ax]) / (hi[ax] - lo[ax]);
            return q[1] <= hi[1] - (hi[1] - lo[1]) * (neg ? 1 - t : t);
          }
        : (q) => q[0] >= lo[0] && q[0] <= hi[0] && q[1] >= lo[1] && q[1] <= hi[1] && q[2] >= lo[2] && q[2] <= hi[2];
      const back = inverseOf(m);
      const corners = [];
      for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) corners.push(applyMatrix(m, [x, y, z]));
      const bounds = [[0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))), [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])))];
      out.push({ shape: 'custom', bounds, test: (x, y, z) => inside(back(x, y, z)), ...look });
    }
  }
  return out;
}

/** The typed points (all, or those of a type or types) placed: [{ name, type, …its data, matrix, position, rotation, scale, i, … }]. */
export function layoutPoints(rig, type = null, ctx = {}) {
  const L = layoutOf(rig);
  const want = type == null ? null : new Set(Array.isArray(type) ? type : [type]);
  const out = [];
  for (const [name, E] of Object.entries(L.points ?? {})) {
    if (want && !want.has(E.type)) continue;
    for (const P of place(L, E, ctx)) out.push({ name, ...dataOf(E), ...P });
  }
  return out;
}
/** One point by name (its first copy), or null. */
export const layoutPoint = (rig, name, ctx = {}) => {
  const E = layoutOf(rig).points?.[name];
  return E ? layoutPoints({ layout: { ...layoutOf(rig), points: { [name]: E } } }, null, ctx)[0] ?? null : null;
};

/** Boxes or spaces (of a type) as their corners in the host's frame: [{ name, type, …data, min, max (the box's bounds there), corners, matrix }]. */
function boxesIn(rig, key, type, ctx) {
  const L = layoutOf(rig);
  const out = [];
  for (const [name, E] of Object.entries(L[key] ?? {})) {
    if (type != null && E.type !== type) continue;
    const lo = vec(E.min, ctx), hi = vec(E.max, ctx);
    for (const P of place(L, { ...E, at: E.at ?? [0, 0, 0] }, ctx)) {
      const corners = [];
      for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) corners.push(applyMatrix(P.matrix, [x, y, z]));
      const min = [0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k])));
      const max = [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])));
      const { min: _a, max: _b, ...data } = dataOf(E);
      out.push({ name, ...data, min, max, corners, matrix: P.matrix, i: P.i, mirror: P.mirror, flip: P.flip });
    }
  }
  return out;
}
/** The walk boxes and others (boxes), of a type or all. */
export const layoutBoxes = (rig, type = null, ctx = {}) => boxesIn(rig, 'boxes', type, ctx);
/** The compartments, tanks, rooms (spaces), of a type or all. */
export const layoutSpaces = (rig, type = null, ctx = {}) => boxesIn(rig, 'spaces', type, ctx);

/**
 * An offset table sampled: (u[, v]) → its value, linear between its stations (and its waterlines), held at its ends.
 * A hull's half-breadth at station x and waterline y: offsetTable(rig, 'halfBreadth')(x, y). Throws when it is not there.
 */
export function offsetTable(rig, name) {
  const T = layoutOf(rig).tables?.[name];
  if (!T) throw new Error(`No table “${name}” in the layout`);
  const U = T.along, V = T.across, val = T.values;
  const seg = (xs, x) => {
    if (x <= xs[0]) return [0, 0, 0];
    const n = xs.length - 1;
    if (x >= xs[n]) return [n, n, 0];
    let k = 0;
    while (xs[k + 1] < x) k++;
    return [k, k + 1, (x - xs[k]) / (xs[k + 1] - xs[k])];
  };
  if (!V) return (u) => {
    const [a, b, t] = seg(U, u);
    return val[a] + (val[b] - val[a]) * t;
  };
  return (u, v) => {
    const [a, b, t] = seg(U, u);
    const [c, d, s] = seg(V, v);
    const r0 = val[a][c] + (val[a][d] - val[a][c]) * s, r1 = val[b][c] + (val[b][d] - val[b][c]) * s;
    return r0 + (r1 - r0) * t;
  };
}

/** What is wrong with a layout: ['…'] ([] when nothing). */
export function checkLayout(layout) {
  const L = layoutOf(layout);
  const out = [];
  for (const name of Object.keys(L.frames ?? {})) {
    try {
      frameMatrix(L, name);
    } catch (e) {
      out.push(`frame ${name}: ${e.message}`);
    }
  }
  const frameOk = (E, what) => {
    if (E.frame != null && !L.frames?.[E.frame]) out.push(`${what}: no frame “${E.frame}”`);
  };
  for (const [n, E] of Object.entries(L.points ?? {})) {
    if (!E.type) out.push(`point ${n}: no type`);
    frameOk(E, `point ${n}`);
  }
  for (const key of ['boxes', 'spaces'])
    for (const [n, E] of Object.entries(L[key] ?? {})) {
      if (!Array.isArray(E.min) || !Array.isArray(E.max)) out.push(`${key} ${n}: min and max`);
      frameOk(E, `${key} ${n}`);
    }
  readParts(L.parts).forEach((E, k) => {
    if (!E.object && !E.model && !E.shape) out.push(`part ${k}: no object`);
    if (E.shape && !SHAPES.has(E.shape)) out.push(`part ${k}: no shape “${E.shape}” (box, cylinder, wedge)`); // (or a code model laid in: a building's furniture, models/buildingFile.js)
    frameOk(E, `part ${k}`);
    for (const R of E.repeat == null ? [] : Array.isArray(E.repeat) ? E.repeat : [E.repeat]) {
      if (isPlain(R?.ring)) {
        if (R.ring.r == null) out.push(`part ${k}: a ring without its radius (r)`);
        if (R.ring.face != null && !['out', 'centre', 'center', 'in', 'along', 'none'].includes(R.ring.face)) out.push(`part ${k}: a ring facing “${R.ring.face}” (out, centre, along, none)`);
      } else if (!(R.axis in AX)) out.push(`part ${k}: repeat along “${R.axis}”`);
    }
    if (E.on != null && !Object.values(L.points ?? {}).some((P) => P.type === E.on)) out.push(`part ${k}: on “${E.on}”: no point of that type`);
  });
  for (const [n, T] of Object.entries(L.tables ?? {})) {
    if (!Array.isArray(T.along) || !Array.isArray(T.values) || T.values.length !== T.along.length) out.push(`table ${n}: a value per station (along)`);
    else if (T.across && T.values.some((r) => !Array.isArray(r) || r.length !== T.across.length)) out.push(`table ${n}: a value per waterline (across) in each row`);
  }
  return out;
}

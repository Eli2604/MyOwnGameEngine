/**
 * The furniture and the things of a house as rigid bodies (PLAN2 K; sim/furniture.js steps them, render/furniture.js
 * draws them), read from their file (FEAT-226, FEAT-200 (e): public/library/tables/furniture-pieces.json, once
 * models/furniturePieces.js's code; read at start by files/simFiles.js, so a world's build has them). Each piece a few
 * boxes of its materials, in its own frame, its origin on the floor under its middle, x across it, y up, its front at +z
 * (a chair's, a sofa's seat faces +z; a bookshelf's open side, a TV's screen).
 *
 *   piece(kind, o) -> { kind, label, parts, seats?, bed?, light?, breaks?, items?, screen?, holds?, look?, liquid? }
 *
 *   parts   [{ c: [x, y, z] its middle, s: [hx, hy, hz] its half sizes, material, color, fill, round, hide? }]:
 *           fill the share of the box that is solid (a bookshelf's carcass boards stand for a box mostly air: its mass
 *           and what burns), round: a cylinder about y (drawn so; a hull of eight sides for its collisions: a vase rolls)
 *   seats   [{ p, facing }] where one sits on it (sim/acts.js), its frame
 *   bed     { head, foot, top, width } a bed's length (head to foot) and its mattress's top: one lies there
 *   light   { p, color, power (W), range (m) } a lamp's bulb: lit, it lights the room (it breaks)
 *   breaks  'glass' | 'china': it shatters when it hits something hard fast enough
 *   items   [{ kind, p, yaw, o }] what stands on it or in it as pieces of their own (books on a bookshelf's shelves):
 *           placed with it, bodies of their own
 *
 * The file's piece: { label, params: { <option>: its default }, let: { <name>: value } (in order), parts, …the rest
 * (seats, bed, light, breaks, screen, holds, look, liquid) as they come out }, every value of it:
 *   a number, a string, true/false, null      as it is
 *   "$name"                                   the context's (an option given or its default, a `let`)
 *   "=…"                                      arithmetic of the context's (rig/rigLayout.js layoutExpr)
 *   { or: [a, b …] }                          the first that is not null
 *   { if: Cond, then, else }                  Cond: { gt: [a, b] } | { eq: [a, b] } | { ne: [a, b] } | { not: Cond } | a value (truthy)
 *   { scale: colour, by, max? }               a colour's channels × by (each at most max)
 *   arrays and objects                        each of theirs
 * A part: { box: [x0, y0, z0, x1, y1, z1] } | { cyl: [x, y0, z, r, y1] } (a cylinder about y) | { legs: [w, d, H, t, inset?] }
 * (four legs at a table's corners, inset 0.03), with material, color, fill?, hide?, when? (a Cond); or
 * { each: name, count | of: [values], let?, parts } the parts once for each (a list's entries: { each, count | of, do }).
 * kinds and variants: a piece of kinds (the chair: kinds { <kind>: its numbers }, kindDefault), its numbers in the
 * context (under the options given) and its variant's let, parts and seats. of: { piece, o, keep? } another piece's
 * (o: its options, keep: the options given under them), this one's kind and its own label and the rest over it. items:
 * { make: 'books' | 'glassware', …its numbers } made here (a seeded row of books, the chemicals on a shelf).
 *
 *   PIECE_KINDS        the kinds a scene can place (library/models/furniturePiece.json)
 *   CHAIR_KINDS        the chair's kinds (library/models/chair.json)
 *   pieceTop(pc)       a piece's height
 *   placed(kind, p, yaw, o)   the piece and what is on it, placed: [{ kind, def, p, yaw }]
 *   spotsOf(f)         a placed piece's seats and bed in the world
 *   rng(seed)          a small seeded random source
 *
 * Masses come from the parts' materials (sim/materials.js densities) and volumes: a wooden chair ~7 kg, a three-seat
 * sofa ~70 kg (most of it foam), a bookshelf ~40 kg, a book ~0.6 kg.
 *
 * Pure: no three.js, no DOM.
 */
import { simFile } from './simFiles.js';
import { layoutExpr } from '../rig/rigLayout.js';
import { lcg } from '../sim/rng.js';

const FILE = simFile('furniturePieces');
const PIECES = FILE.pieces ?? {};

const box = (x0, y0, z0, x1, y1, z1, material, color, o = {}) => ({
  c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  s: [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2],
  material, color, fill: o.fill ?? 1, round: !!o.round, ...(o.hide ? { hide: true } : {}),
});
const cyl = (x, y0, z, r, y1, material, color, o = {}) => box(x - r, y0, z - r, x + r, y1, z + r, material, color, { ...o, round: true });
const legs = (w, d, H, t, material, color, inset = 0.03) =>
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => box(sx * (w - inset) - t, 0, sz * (d - inset) - t, sx * (w - inset) + t, H, sz * (d - inset) + t, material, color));

/** A small seeded random source (the colours of books, a piece's own). */
export const rng = (seed = 1) => lcg((seed * 2654435761) >>> 0 || 1);

/* ---------------------------------------------------------------- a piece's values from its context */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A value of the file for the context (the header's forms). */
export function valueOf(v, ctx) {
  if (typeof v === 'string') {
    if (v.startsWith('$')) return ctx[v.slice(1)] ?? null;
    if (v.startsWith('=')) return layoutExpr(v.slice(1), ctx);
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => valueOf(x, ctx));
  if (!isObj(v)) return v;
  if ('or' in v) {
    for (const x of v.or) {
      const y = valueOf(x, ctx);
      if (y != null) return y;
    }
    return null;
  }
  if ('if' in v) return valueOf(holds(v.if, ctx) ? v.then : v.else, ctx);
  if ('scale' in v) {
    const by = valueOf(v.by, ctx), max = v.max == null ? null : valueOf(v.max, ctx);
    return valueOf(v.scale, ctx).map((x) => (max == null ? x * by : Math.min(max, x * by)));
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valueOf(x, ctx)]));
}
/** A condition of the file on the context. */
export function holds(c, ctx) {
  if (isObj(c)) {
    if ('gt' in c) return valueOf(c.gt[0], ctx) > valueOf(c.gt[1], ctx);
    if ('eq' in c) return valueOf(c.eq[0], ctx) === valueOf(c.eq[1], ctx);
    if ('ne' in c) return valueOf(c.ne[0], ctx) !== valueOf(c.ne[1], ctx);
    if ('not' in c) return !holds(c.not, ctx);
  }
  return !!valueOf(c, ctx);
}

/** The context's `let`, in order (each may use the ones before it). */
function letIn(L, ctx) {
  for (const [k, v] of Object.entries(L ?? {})) ctx[k] = valueOf(v, ctx);
  return ctx;
}
/** The values an `each` goes through. */
const eachOf = (E, ctx) => (Array.isArray(E.of) ? E.of.map((x) => valueOf(x, ctx)) : Array.from({ length: Math.max(0, Math.ceil(+valueOf(E.count, ctx) || 0)) }, (_, k) => k));

/** A piece's parts for the context. */
function partsOf(list, ctx, out = []) {
  for (const P of list ?? []) {
    if (P.each) {
      for (const x of eachOf(P, ctx)) partsOf(P.parts, letIn(P.let, { ...ctx, [P.each]: x }), out);
      continue;
    }
    if (P.when != null && !holds(P.when, ctx)) continue;
    const m = valueOf(P.material, ctx), col = valueOf(P.color, ctx);
    const o = { fill: P.fill == null ? undefined : valueOf(P.fill, ctx), hide: P.hide };
    if (P.box) out.push(box(...valueOf(P.box, ctx), m, col, o));
    else if (P.cyl) out.push(cyl(...valueOf(P.cyl, ctx), m, col, o));
    else if (P.legs) {
      const [w, d, H, t, inset] = valueOf(P.legs, ctx);
      out.push(...legs(w, d, H, t, m, col, inset ?? undefined));
    }
  }
  return out;
}
/** A list's entries for the context (an `each` entry: its `do` once for each). */
function listOf(list, ctx) {
  const out = [];
  for (const E of list ?? []) {
    if (isObj(E) && E.each) for (const x of eachOf(E, ctx)) out.push(valueOf(E.do, letIn(E.let, { ...ctx, [E.each]: x })));
    else out.push(valueOf(E, ctx));
  }
  return out;
}

/* ---------------------------------------------------------------- what stands on a piece, made by its numbers */
const MAKE = {
  /** A bookshelf's books: a row from the left on each shelf, a gap here and there (not every shelf full). */
  books(N, ctx) {
    const items = [];
    const R = rng(ctx.seed);
    const { W, t, pitch } = ctx;
    for (let k = 0; k < ctx.shelves; k++) {
      const y = N.first + k * pitch;
      if (ctx.books === false) continue;
      let x = -W + t + N.inset;
      const end = -W + t + (2 * W - 2 * t) * (k % 2 ? N.full[1] : N.full[0]);
      if (ctx.rows) {
        // (the cheaper kind, the city's: the shelf's books one body, a row of them)
        const hh = Math.min(pitch - N.headroom, N.rowMaxH);
        items.push({ kind: 'bookRow', p: [(x + end) / 2, y + N.lift, N.back], yaw: 0, o: { w: end - x, h: hh, d: N.rowD, color: N.colours[Math.floor(R() * N.colours.length)] } });
        continue;
      }
      while (true) {
        const th = N.thick[0] + R() * N.thick[1], hh = Math.min(pitch - N.headroom, N.high[0] + R() * N.high[1]), dd = N.deep[0] + R() * N.deep[1];
        if (x + th > end) break;
        items.push({ kind: 'book', p: [x + th / 2, y + N.lift, N.back], yaw: 0, o: { t: th, h: hh, d: dd, color: N.colours[Math.floor(R() * N.colours.length)] } });
        x += th + N.gap + (R() < N.spaceP ? N.space : 0);
      }
    }
    return items;
  },
  /** A chemicals shelf's glassware: reagent bottles and flasks along each shelf but the lowest. */
  glassware(N, ctx) {
    const items = [];
    const R = rng(ctx.seed);
    const { W, step } = ctx;
    for (let k = 0; k < N.shelves; k++) {
      const y = N.first + k * step;
      if (k === 0) continue;
      for (let x = -W + N.from; x < W - N.end; x += N.pitch[0] + R() * N.pitch[1]) items.push({ kind: R() < N.reagentP ? 'reagent' : 'flask', p: [x, y + N.lift, (R() - 0.5) * N.deep], yaw: R() * N.yaw, o: { liquid: N.liquids[Math.floor(R() * N.liquids.length)] } });
    }
    return items;
  },
};

/* ---------------------------------------------------------------- a piece */
// (the file's words that are not a piece's own fields)
const OWN = new Set(['about', 'label', 'params', 'let', 'parts', 'kinds', 'kindDefault', 'variants', 'of', 'items']);

function build(kind, o) {
  const D = PIECES[kind];
  if (!D) throw new Error(`furniture: no piece '${kind}'`);
  const ctx = { ...o };
  for (const [k, d] of Object.entries(D.params ?? {})) ctx[k] = o[k] ?? d;
  if (D.of) {
    const given = valueOf(D.of.o ?? {}, ctx);
    const out = build(D.of.piece, D.of.keep ? { ...o, ...given } : given);
    out.kind = kind;
    if (D.label != null) out.label = valueOf(D.label, ctx);
    for (const [k, v] of Object.entries(D)) if (!OWN.has(k)) out[k] = valueOf(v, ctx);
    return out;
  }
  let V = D;
  if (D.kinds) {
    const k = D.kinds[ctx.kind] ? ctx.kind : D.kindDefault;
    for (const [f, v] of Object.entries(D.kinds[k])) ctx[f] ??= v;
    V = D.variants?.[k] ?? D;
  }
  letIn(D.let, ctx);
  if (V !== D) letIn(V.let, ctx);
  const out = { kind, label: valueOf(D.label, ctx), parts: partsOf(V.parts ?? D.parts, ctx) };
  if (V.seats) out.seats = listOf(V.seats, ctx);
  for (const [k, v] of Object.entries(D)) {
    if (k === 'items') out.items = MAKE[v.make]?.(v, ctx) ?? [];
    else if (k === 'seats') out.seats = listOf(v, ctx);
    else if (!OWN.has(k)) out[k] = valueOf(v, ctx);
  }
  return out;
}

/** One piece (its kind's, with o). */
export function piece(kind, o = {}) {
  return build(kind, o ?? {});
}

/** The kinds a scene can place (library/models/furniturePiece.json). */
export const PIECE_KINDS = Object.keys(PIECES);

/** The chair's kinds: { <kind>: { label, seatH, back, frame, seat, color, arms? } } (library/models/chair.json). */
export const CHAIR_KINDS = PIECES.chair?.kinds ?? {};

/** A piece's height (its parts' top). */
export function pieceTop(pc) {
  return Math.max(...pc.parts.map((q) => q.c[1] + q.s[1]));
}

/**
 * A piece placed in a frame (p: its origin there, yaw about y), with what is on it as pieces of
 * their own, flattened: [{ kind, def, p, yaw }], the first the piece itself. Specs as a model's
 * build returns them (built.furniture): sim/furniture.js makes the bodies.
 */
export function placed(kind, p, yaw = 0, o = {}) {
  const def = piece(kind, o);
  const out = [{ kind, def, p: p.slice(), yaw }];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const it of def.items ?? []) {
    // (the item's point in the piece's frame turned by yaw about y: x' = c x + s z, z' = -s x + c z)
    const q = [p[0] + c * it.p[0] + s * it.p[2], p[1] + it.p[1], p[2] - s * it.p[0] + c * it.p[2]];
    out.push(...placed(it.kind, q, yaw + (it.yaw ?? 0), it.o ?? {}));
  }
  delete def.items;
  return out;
}

/**
 * A placed piece's seats and bed in the world, made when the world is built (models/voxelizer.js:
 * world.seats, world.beds hold them from the start; sim/furniture.js moves them with the body):
 * spec { def, p, yaw, owner }. → { seats: [{ p, facing, local, piece, owner, by, usable }], bed }
 */
export function spotsOf(f) {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  const at = (q) => [f.p[0] + c * q[0] + s * q[2], f.p[1] + q[1], f.p[2] - s * q[0] + c * q[2]];
  const seats = (f.def.seats ?? []).map((st) => ({
    p: at(st.p), facing: [c * st.facing[0] + s * st.facing[2], 0, -s * st.facing[0] + c * st.facing[2]],
    local: st, piece: f, owner: f.owner ?? -1, by: null, usable: true,
  }));
  let bed = null;
  if (f.def.bed) {
    const head = at(f.def.bed.head), foot = at(f.def.bed.foot);
    bed = { p: head, yaw: Math.atan2(foot[0] - head[0], foot[2] - head[2]), piece: f, owner: f.owner ?? -1, by: null, usable: true };
  }
  return { seats, bed };
}

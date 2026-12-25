/**
 * Heads that differ (FEAT-349, WP-FACESHAPE): the face sliders no ICT identity mode carries, as region moves of the head
 * at rest, and the teeth's colour; one table, src/files/rules/headShape.json. Pure (no three.js): operator/ictHead.js
 * ictRest moves its rest head by them once per face (shared by every figure of that face; nothing per frame, no cost at
 * the near and far rungs), sim/faceSculpt.js takes the sliders into FACE_FIELDS (the Face tab, normalizeFace, the agents'
 * looks), sim/personLooks.js draws them by seed.
 *
 *  - the eyes' opening (width, height) and the epicanthic fold over the inner corner;
 *  - a brow ridge, a hooked nose, a pointed chin, a double chin, the ears' angle and height, sagging (his age adds it);
 *  - the neck's muscles (the sternocleidomastoids standing out) and the Adam's apple;
 *  - asymmetry: an amount (each side's difference drawn from his seed) and the sides' own differences (eyes, brows, the
 *    mouth's corners, the nose, the jaw, the ears);
 *  - the teeth: bleached (-1) .. natural off-white (0, the default) .. stained (+1);
 *  - (FEAT-337, WP-HEADID) the shape modes of the face sliders the identity does not carry (the rules' sliders: the nose's
 *    width, bridge and tip, the cheekbones): their pulls by the slider's value (operator/ictHead.js ictShapeValues gives it).
 *
 *   HEAD_SHAPE                   the rules
 *   SHAPE_FIELDS                 key → { group, label, min, max } (FACE_FIELDS' shape)
 *   SLIDER_SHAPE_KEYS            the face sliders (sim/faceSculpt.js's own) with shape modes here (the rules' sliders)
 *   shapeValues(face, ctx)       → { key: value } the head is built with (his own, his age's sagging, the seed's asymmetry)
 *   shapeKey(face, ctx)          → a short key ('' none)
 *   deformHead(H, spec, vals)    the moves on head-local positions H (spec: which vertices, the eyes, the landmarks) → H
 *   teethShadeRgb(s)             the teeth's sRGB at slider s (-1..1)
 *   teethShadeOf(rgb)            the slider for an sRGB colour (the nearer of the two lines)
 */
import HEAD_SHAPE from '../files/rules/headShape.json' with { type: 'json' };

export { HEAD_SHAPE };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The sliders (FACE_FIELDS' entries). */
export const SHAPE_FIELDS = Object.fromEntries(Object.entries(HEAD_SHAPE.fields).map(([k, F]) => [k, { group: F.group, label: F.label, min: F.min, max: F.max }]));
export const SHAPE_KEYS = Object.keys(SHAPE_FIELDS);
/** The face sliders of sim/faceSculpt.js given shape modes here in place of the shader's field on the ICT head (FEAT-337). */
export const SLIDER_SHAPE_KEYS = Object.keys(HEAD_SHAPE.sliders ?? {});

/** A string or number → 32 bits (FNV-1a). */
function hash(s) {
  let h = 2166136261;
  for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** mulberry32. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The values the head is built with (only those not 0): his face's own (in range), his age's sagging (ctx.age past the
 * rules' from, up to k at 1, added to his own), and where he sets none the asymmetry's sides drawn from the seed
 * (face.asymSeed, else ctx.seed) within ±asym. ctx { age, seed }.
 */
export function shapeValues(face, ctx = {}, R = HEAD_SHAPE) {
  const o = {};
  for (const k of Object.keys(R.fields)) {
    const F = R.fields[k], v = face?.[k];
    if (Number.isFinite(v) && v !== 0) o[k] = clamp(v, F.min, F.max);
  }
  const A = R.age, age = ctx?.age;
  if (A && Number.isFinite(age) && age > A.from) {
    const F = R.fields[A.field];
    o[A.field] = +clamp((o[A.field] ?? 0) + (A.k * (age - A.from)) / (1 - A.from), F.min, F.max).toFixed(3);
  }
  const S = R.asym, amt = o[S?.field];
  if (amt > 0) {
    const rand = rng(hash(face?.asymSeed ?? ctx?.seed ?? 'asym') ^ 0x5bd1e995);
    for (const k of S.sides) {
      const d = (rand() * 2 - 1) * amt;
      if (o[k] === undefined && !Number.isFinite(face?.[k])) o[k] = +d.toFixed(3);
    }
  }
  delete o[S?.field];
  return o;
}
/** A short key of what shapeValues gives ('' nothing). */
export function shapeKey(face, ctx = {}, R = HEAD_SHAPE) {
  const V = shapeValues(face, ctx, R);
  return Object.keys(V)
    .sort()
    .map((k) => k + V[k].toFixed(3))
    .join(',');
}

/** The point on segment a..b nearest p (t within 0..1; a degenerate segment: a). → out. */
export function segPoint(px, py, pz, a, b, out = [0, 0, 0]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz;
  const t = L > 0 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / L, 0, 1) : 0;
  out[0] = a[0] + t * dx;
  out[1] = a[1] + t * dy;
  out[2] = a[2] + t * dz;
  return out;
}

/** A pull made concrete for one side (s: +1 his left (+x), -1 his right) and anchors: { c, sg, r, mv, sc, rt, k, eyes }. */
function sidePull(P, s, anchors, v) {
  const base = P.from === 'eye' ? anchors.eye?.[s > 0 ? 1 : 0] : P.from ? anchors[P.from] : null;
  if (P.from && !base) return null;
  const mx = P.mirror ? s : 1;
  const at = P.at ?? [0, 0, 0];
  const b = base ?? [0, 0, 0];
  // (a mirrored pull's offsets from an eye: its x offset is toward the outer corner for +, on either side)
  const c = [b[0] + at[0] * mx, b[1] + at[1], b[2] + at[2]];
  const sg = P.seg ? [b[0] + P.seg[0] * mx, b[1] + P.seg[1], b[2] + P.seg[2]] : null;
  const r = P.r ?? [0.01, 0.01, 0.01];
  const mv = P.move ?? [0, 0, 0], sc = P.scale ?? [0, 0, 0], rt = P.rot ?? [0, 0, 0];
  const k = v * (P.anti ? s : 1);
  return { c, sg, r, mv: [mv[0] * mx, mv[1], mv[2]], sc, rt: [rt[0], rt[1] * mx, rt[2] * mx], k, eyes: !!P.eyes };
}
/** One pull's move at p (added into d). */
function pullAt(Q, x, y, z, d, tmp) {
  let qx, qy, qz, g;
  if (Q.sg) {
    const n = segPoint(x, y, z, Q.c, Q.sg, tmp);
    const r = Q.r[0];
    g = Math.exp(-((x - n[0]) ** 2 + (y - n[1]) ** 2 + (z - n[2]) ** 2) / (r * r));
    qx = x - n[0];
    qy = y - n[1];
    qz = z - n[2];
  } else {
    qx = x - Q.c[0];
    qy = y - Q.c[1];
    qz = z - Q.c[2];
    g = Math.exp(-((qx / Q.r[0]) ** 2 + (qy / Q.r[1]) ** 2 + (qz / Q.r[2]) ** 2));
  }
  if (g < 1e-4) return;
  const w = g * Q.k, R = Q.rt, S = Q.sc;
  d[0] += w * (Q.mv[0] + S[0] * qx + (R[1] * qz - R[2] * qy));
  d[1] += w * (Q.mv[1] + S[1] * qy + (R[2] * qx - R[0] * qz));
  d[2] += w * (Q.mv[2] + S[2] * qz + (R[0] * qy - R[1] * qx));
}

/** Every pull of the values, made concrete: [{ ... }] (a pull on one side, or both for a mirrored one). */
export function shapePulls(vals, anchors = {}, R = HEAD_SHAPE) {
  const out = [];
  for (const [k, v] of Object.entries(vals ?? {})) {
    // (a region slider's, or a face slider's shape modes: FEAT-337 the rules' sliders)
    const F = R.fields[k] ?? R.sliders?.[k];
    if (!F || !v) continue;
    const list = v < 0 && F.neg ? F.neg : F.pulls;
    const val = v < 0 && F.neg ? -v : v;
    for (const P of list ?? []) for (const s of P.mirror ? [1, -1] : [1]) {
      const Q = sidePull(P, s, anchors, val);
      if (Q) out.push(Q);
    }
  }
  return out;
}

/**
 * The values' moves on head-local positions H (in place). spec: { ranges: [[start, count]] the vertices moved (the
 * skin, the sockets, the lashes), eyes: [[start, count] his right's, his left's] (moved rigidly by the pulls with eyes,
 * and kept clear of: no vertex within eyeKeep of a ball's middle comes nearer it than it was), anchors: { eye: [right,
 * left middles], chin, noseTip, bridge: [x, y, z] } }. → H.
 */
export function deformHead(H, spec, vals, R = HEAD_SHAPE) {
  const Qs = shapePulls(vals, spec.anchors, R);
  if (!Qs.length) return H;
  const d = [0, 0, 0], tmp = [0, 0, 0];
  const E = spec.anchors?.eye ?? [];
  // the eyeballs, rigidly (their middles' moves)
  const dE = E.map((e) => {
    const m = [0, 0, 0];
    for (const Q of Qs) if (Q.eyes) pullAt(Q, e[0], e[1], e[2], m, tmp);
    return m;
  });
  (spec.eyes ?? []).forEach(([s, c], j) => {
    const m = dE[j];
    if (!m || (!m[0] && !m[1] && !m[2])) return;
    for (let i = s; i < s + c; i++) (H[i * 3] += m[0]), (H[i * 3 + 1] += m[1]), (H[i * 3 + 2] += m[2]);
  });
  const keep = R.eyeKeep ?? 0;
  for (const [s, c] of spec.ranges ?? []) {
    for (let i = s; i < s + c; i++) {
      const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
      d[0] = d[1] = d[2] = 0;
      for (const Q of Qs) pullAt(Q, x, y, z, d, tmp);
      if (!d[0] && !d[1] && !d[2]) continue;
      let nx = x + d[0], ny = y + d[1], nz = z + d[2];
      // (the lids and sockets never nearer an eyeball's middle than they were)
      for (let j = 0; j < E.length; j++) {
        const e = E[j], r0 = Math.hypot(x - e[0], y - e[1], z - e[2]);
        if (r0 >= keep) continue;
        const ex = e[0] + dE[j][0], ey = e[1] + dE[j][1], ez = e[2] + dE[j][2];
        const r1 = Math.hypot(nx - ex, ny - ey, nz - ez);
        if (r1 < r0 && r1 > 0) {
          const f = r0 / r1;
          nx = ex + (nx - ex) * f;
          ny = ey + (ny - ey) * f;
          nz = ez + (nz - ez) * f;
        }
      }
      H[i * 3] = nx;
      H[i * 3 + 1] = ny;
      H[i * 3 + 2] = nz;
    }
  }
  return H;
}

/* ------------------------------------------------------------------ the teeth's colour */

const toLin = (c) => Math.pow(c, 2.2);
const toSrgb = (c) => Math.pow(Math.max(0, c), 1 / 2.2);
/** The teeth's sRGB at slider s: -1 bleach .. 0 natural .. 1 stained (mixed in linear light). */
export function teethShadeRgb(s, T = HEAD_SHAPE.teeth) {
  const v = clamp(Number.isFinite(s) ? s : 0, -1, 1), to = v < 0 ? T.bleach : T.stained, t = Math.abs(v);
  return T.natural.map((c, i) => toSrgb((1 - t) * toLin(c) + t * toLin(to[i])));
}
/** The slider for an sRGB colour: its place on the nearer of the lines natural..bleach (below 0) and natural..stained. */
export function teethShadeOf(rgb, T = HEAD_SHAPE.teeth) {
  const L = rgb.map(toLin), N = T.natural.map(toLin);
  let best = 0, bd = Infinity;
  for (const [end, sg] of [[T.bleach, -1], [T.stained, 1]]) {
    const E = end.map(toLin);
    let num = 0, den = 0;
    for (let c = 0; c < 3; c++) (num += (L[c] - N[c]) * (E[c] - N[c])), (den += (E[c] - N[c]) ** 2);
    const t = clamp(num / den, 0, 1);
    const dist = [0, 1, 2].reduce((a, c) => a + (L[c] - (N[c] + t * (E[c] - N[c]))) ** 2, 0);
    if (dist < bd) (bd = dist), (best = sg * t);
  }
  return best;
}
/** The GLSL for the teeth's colour (linear) at slider expression s (operator/garment.js's strip). */
export function teethShadeGlsl(s, T = HEAD_SHAPE.teeth) {
  const v = (a) => `vec3(${a.map((x) => toLin(x).toFixed(5)).join(',')})`;
  return `(${s}<0.?mix(${v(T.natural)},${v(T.bleach)},min(-${s},1.)):mix(${v(T.natural)},${v(T.stained)},min(${s},1.)))`;
}

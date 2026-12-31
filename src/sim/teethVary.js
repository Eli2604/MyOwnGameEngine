/**
 * Teeth that differ (FEAT-376, WP-MOUTH): each of the ICT head's 32 teeth turned, shifted along the arch or out of it, tipped,
 * longer or shorter, or missing, on the head at rest (operator/ictHead.js ictRest: after its shape, before it goes to the
 * figure: the moving head's shapes move them as before); dental braces' brackets placed on each present tooth's front
 * (operator/teethBraces.js builds and moves the mesh). Pure (no three.js). Its numbers: src/files/rules/teethVary.json.
 *
 * A tooth's numbers: his teeth set's slot (people/body/teethSet.js: turn, along, out, tilt, len, size, state), the face's sliders
 * by his seed (teethCrooked, teethUneven), his own per tooth (face.teethEach: { <slot>: { turn, along, out, tilt, len } }, each
 * -1..1: the head editor's tooth picker) and the face's missing teeth (its 20 front teeth, sim/faceSculpt.js; WP-HUMANTEETH the
 * 12 molars behind them too, face.missingBack by the set's slot: every one of the 32 can be missing, folded into its root).
 *
 *   TEETH_VARY                       the rules
 *   TEETH_VARY_FIELDS                the sliders (the teeth group): teethCrooked, teethUneven
 *   BRACES_STYLES                    style → { label, bracket, wire, colour? } (face.braces)
 *   TEETH_PRESETS                    the head editor's teeth presets → { label, face }
 *   ictSlot(t), ictToothOf(i)        the ICT tooth t (0..31: each row from his left) ↔ the set's slot i (each row from his right)
 *   normalizeTeethVary(f)            → { teethEach, braces, lipAuto } kept from a face (only what is set)
 *   applyTeethPreset(face, k)        → the face with a teeth preset laid over it
 *   stripSlot(k)                     the face's strip tooth k (0..19) → the set's slot (people/body/teethSet.js STRIP_SLOTS)
 *   toothMoves(face, ctx, set)       → [32 by slot] { turn rad, along m, out m, tilt rad, len ×, size ×, gone }
 *   movesKey(moves)                  → '' (all as they grow) or a short key for the rest head's cache
 *   applyToothMoves(D, H, moves)     the ICT head's teeth (H head-local at rest) moved in place → H
 *   toothFrame(D, H, t)              → { c, tip, root, gum, up, along, out, row, gone } of ICT tooth t in H
 *   braceAnchors(D, H)               → [{ t, row, i (its vertex), at, n, x }] a bracket's place on each present tooth
 *   bracesOf(face)                   → the style's key, or null
 *   toothOfVertex(D, v)              (WP-TEETH3) the set's slot (0..31) of an ICT head vertex in a tooth, else -1
 *   toothOfTriangle(D, a, b, c)      the slot a hit triangle is on (two of its corners a tooth's, else the first that is), else
 *                                    -1: a tooth picked by a click on the head (rig/headBrush.js toothPickOf)
 */
import TEETH_VARY from '../files/rules/teethVary.json' with { type: 'json' };

export { TEETH_VARY };

const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const RAD = Math.PI / 180;

export const TEETH_VARY_FIELDS = Object.fromEntries(Object.entries(TEETH_VARY.fields).map(([k, F]) => [k, { group: 'teeth', label: F.label, min: F.min, max: F.max }]));
export const BRACES_STYLES = TEETH_VARY.braces.styles;
export const TEETH_PRESETS = TEETH_VARY.presets;
/** The face's strip tooth k (0..19: 10 a row, his right first; sim/faceSculpt.js) → the set's slot (people/body/teethSet.js STRIP_SLOTS: the same). */
export const stripSlot = (k) => (k < 10 ? k + 3 : k + 9);
const STRIP = Array.from({ length: 20 }, (_, k) => stripSlot(k));
/** A tooth's own numbers (face.teethEach): each -1..1. */
export const EACH_KEYS = ['turn', 'along', 'out', 'tilt', 'len'];

/** The ICT tooth t (each row from his left: operator/ictHead.js ICT_TEETH) → the set's slot (each row from his right). */
export const ictSlot = (t) => (t < 16 ? 15 - t : 16 + 15 - (t - 16));
/** The set's slot i → the ICT tooth. */
export const ictToothOf = (i) => ictSlot(i);

/** A string → 32 bits (FNV-1a). */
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

/** The braces' style a face names (a key of BRACES_STYLES), or null. */
export const bracesOf = (f) => (typeof f?.braces === 'string' && BRACES_STYLES[f.braces] ? f.braces : null);

/** What normalizeFace keeps of these: his own teeth (each slot's numbers in range, 2 decimals, only what is set), his braces, his lips kept from the weather (lipAuto false). */
export function normalizeTeethVary(f) {
  const o = {};
  if (f?.teethEach && typeof f.teethEach === 'object') {
    const E = {};
    for (const [k, v] of Object.entries(f.teethEach)) {
      const i = +k;
      if (!Number.isInteger(i) || i < 0 || i > 31 || !v || typeof v !== 'object') continue;
      const s = {};
      for (const q of EACH_KEYS) if (Number.isFinite(v[q]) && Math.abs(v[q]) >= 0.005) s[q] = +clamp(v[q]).toFixed(2);
      if (Object.keys(s).length) E[i] = s;
    }
    if (Object.keys(E).length) o.teethEach = E;
  }
  const b = bracesOf(f);
  if (b) o.braces = b;
  if (f?.lipAuto === false) o.lipAuto = false;
  return o;
}

/** A teeth preset (TEETH_PRESETS) laid over a face: its keys set (null: cleared), the rest kept. → a face (not normalised). */
export function applyTeethPreset(face, k) {
  const P = TEETH_PRESETS[k];
  if (!P) return face;
  const f = { ...(face ?? {}) };
  for (const [q, v] of Object.entries(P.face)) {
    if (v == null) delete f[q];
    else f[q] = v;
  }
  return f;
}

const S = TEETH_VARY.slot, CW = TEETH_VARY.classWeight;
/**
 * Each tooth's moves (by the set's slot, 0..31): his teeth set's (set: resolved, people/body/teethSet.js teethSet; null none or not read), his
 * seed's crooked and uneven teeth (face.teethCrooked, teethUneven: ctx.seed or face.markSeed the seed), his own
 * (face.teethEach), his missing front teeth (face.missing: the strip's 20) and back teeth (face.missingBack: the set's slots
 * behind them, WP-HUMANTEETH), each list given in place of the set's there. → [{ turn, along, out, tilt (rad, m), len, size (×), gone }].
 */
export function toothMoves(face, ctx = {}, set = null) {
  const crooked = clamp(num(face?.teethCrooked), 0, 1), uneven = clamp(num(face?.teethUneven), 0, 1);
  const R = crooked || uneven ? rng(hash(face?.markSeed ?? ctx?.seed ?? 'teeth') ^ 0x7ee7) : null;
  const C = TEETH_VARY.crooked, U = TEETH_VARY.uneven;
  const strip = Array.isArray(face?.missing) ? new Set(face.missing.filter((k) => Number.isInteger(k) && k >= 0 && k < 20).map(stripSlot)) : null;
  // (WP-HUMANTEETH: the molars behind the strip's 20, by the set's slot)
  const back = Array.isArray(face?.missingBack) ? new Set(face.missingBack.filter((i) => Number.isInteger(i) && !STRIP.includes(i))) : null;
  const out = [];
  for (let i = 0; i < 32; i++) {
    const s = set?.slots?.[i] ?? null;
    const cls = s?.class ?? TEETH_VARY.rowClasses[i % 16];
    const w = CW[cls] ?? 0.5;
    let turn = num(s?.turn), along = num(s?.along), ou = num(s?.out), tilt = num(s?.tilt), len = num(s?.len, 1), size = num(s?.size, 1);
    let gone = s?.state === 'missing';
    if (s?.state === 'stump') len = Math.min(len, S.len[0]);
    if (R) {
      // (each tooth its own four randoms and a fifth, whatever the sliders: the same teeth crooked as the slider moves)
      const r = [R(), R(), R(), R(), R()].map((x) => x * 2 - 1);
      turn += crooked * C.turn * w * r[0];
      along += crooked * C.along * w * r[1];
      ou += crooked * C.out * w * r[2];
      tilt += crooked * C.tilt * w * r[3];
      len *= 1 + uneven * U.len * w * r[4];
    }
    const e = face?.teethEach?.[i];
    if (e) {
      turn += num(e.turn);
      along += num(e.along);
      ou += num(e.out);
      tilt += num(e.tilt);
      len *= 1 + S.lenK * clamp(num(e.len));
    }
    // (the face's missing: its 20 front teeth, over the set's there; the set's own further back)
    if (strip && STRIP.includes(i)) gone = strip.has(i);
    else if (back && !STRIP.includes(i)) gone = back.has(i);
    out.push({
      turn: clamp(turn) * S.turn * RAD,
      along: clamp(along) * S.along,
      out: clamp(ou) * S.out,
      tilt: clamp(tilt) * S.tilt * RAD,
      len: clamp(len, S.len[0], S.len[1]),
      size: clamp(size, S.size[0], S.size[1]),
      gone,
    });
  }
  return out;
}

/** '' when every tooth is as it grows (the rest head shared with the plain), else a short key of the moves. */
export function movesKey(M) {
  let k = '';
  M.forEach((m, i) => {
    if (m.gone) k += i + 'x';
    else if (m.turn || m.along || m.out || m.tilt || m.len !== 1 || m.size !== 1) k += `${i}:${[m.turn, m.along * 1000, m.out * 1000, m.tilt, m.len, m.size].map((v) => +v.toFixed(3)).join(',')};`;
  });
  return k;
}

/** The ICT head's teeth ([{ s, c, row }], head.json teeth; 32, each row from his left). */
const teethOf = (D) => D?.teeth ?? [];
/** A tooth's middle and its height's ends in H. */
function extentOf(H, T) {
  const c = [0, 0, 0];
  let y0 = Infinity, y1 = -Infinity;
  for (let i = T.s; i < T.s + T.c; i++) {
    c[0] += H[i * 3];
    c[1] += H[i * 3 + 1];
    c[2] += H[i * 3 + 2];
    y0 = Math.min(y0, H[i * 3 + 1]);
    y1 = Math.max(y1, H[i * 3 + 1]);
  }
  return { c: c.map((v) => v / T.c), y0, y1 };
}
/**
 * ICT tooth t's frame in H: c its middle; tip, root (y) and the gum line between them (TEETH_VARY.crown of its height from the
 * tip); up the way to its root (+1 upper, -1 lower); along: the arch's way at it, away from the middle (x, z); out: out of the
 * arch (x, z); gone: folded (no height).
 */
export function toothFrame(D, H, t, E = null) {
  const T = teethOf(D);
  const ext = E ?? T.map((q) => extentOf(H, q));
  const row = t < 16 ? 0 : 1, j = t % 16, base = row * 16;
  const { c, y0, y1 } = ext[t];
  const up = row === 0 ? 1 : -1;
  const tip = row === 0 ? y0 : y1, root = row === 0 ? y1 : y0;
  const gum = tip + (root - tip) * TEETH_VARY.crown;
  const a = ext[base + Math.max(0, j - 1)].c, b = ext[base + Math.min(15, j + 1)].c;
  let ax = b[0] - a[0], az = b[2] - a[2];
  const l = Math.hypot(ax, az) || 1;
  ax /= l;
  az /= l;
  // (away from the middle: the side the tooth is on)
  if (ax * c[0] < 0 || (Math.abs(c[0]) < 1e-6 && ax < 0)) (ax = -ax), (az = -az);
  // (out of the arch: away from its middle behind the front teeth)
  let ox = az, oz = -ax;
  if (ox * c[0] + oz * (c[2] - 0.04) < 0) (ox = -ox), (oz = -oz);
  return { c, tip, root, gum, up, along: [ax, az], out: [ox, oz], row, gone: y1 - y0 < 1e-5 };
}

/**
 * The ICT head's teeth (D.teeth; H head-local at rest, in place) moved by M (toothMoves: by the set's slot): a missing one folded
 * into its root; the rest: the crown longer or shorter (len, from the gum line), bigger or smaller (size, about its middle at the
 * gum), tipped out at its tip (tilt, about the arch's way at the gum), turned about its upright axis (turn), then shifted along
 * the arch and out of it. Every frame taken before any tooth moves. → H.
 */
export function applyToothMoves(D, H, M) {
  const T = teethOf(D);
  if (!T.length || !M) return H;
  const E = T.map((q) => extentOf(H, q));
  const F = T.map((_, t) => toothFrame(D, H, t, E));
  T.forEach((q, t) => {
    const m = M[ictSlot(t)];
    if (!m) return;
    const f = F[t], [cx, , cz] = f.c;
    if (m.gone) {
      for (let i = q.s; i < q.s + q.c; i++) (H[i * 3] = cx), (H[i * 3 + 1] = f.root), (H[i * 3 + 2] = cz);
      return;
    }
    if (!m.turn && !m.along && !m.out && !m.tilt && m.len === 1 && m.size === 1) return;
    const [ax, az] = f.along, [ox, oz] = f.out, toTip = -f.up;
    const ct = Math.cos(m.tilt), st = Math.sin(m.tilt), cu = Math.cos(m.turn), su = Math.sin(m.turn);
    for (let i = q.s; i < q.s + q.c; i++) {
      let x = H[i * 3] - cx, y = H[i * 3 + 1] - f.gum, z = H[i * 3 + 2] - cz;
      // (its crown longer or shorter: what lies past the gum line towards the tip)
      if (y * toTip > 0) y *= m.len;
      x *= m.size;
      y *= m.size;
      z *= m.size;
      // (tipped: in the plane of its height and the arch's out, the tip going out at + tilt)
      const dn = x * ox + z * oz, dt = x * ax + z * az, q2 = y * toTip;
      const q3 = q2 * ct - dn * st, dn2 = dn * ct + q2 * st;
      x = dt * ax + dn2 * ox;
      z = dt * az + dn2 * oz;
      y = q3 * toTip;
      // (turned about its upright axis)
      const x2 = x * cu - z * su, z2 = x * su + z * cu;
      H[i * 3] = cx + x2 + m.along * ax + m.out * ox;
      H[i * 3 + 1] = f.gum + y;
      H[i * 3 + 2] = cz + z2 + m.along * az + m.out * oz;
    }
  });
  return H;
}

/**
 * The braces' brackets: on each present ICT tooth whose place in its row (from his right) is within TEETH_VARY.braces.row, its
 * front's vertex nearest the bracket's height (fromTip up from its tip) and furthest out of the tooth's middle. → [{ t, row,
 * i (the vertex: the bracket follows it as the face moves), at (head-local), n (out of the tooth, x z: its face, turned with
 * it), x (across it) }], each row's from his right.
 */
export function braceAnchors(D, H) {
  const B = TEETH_VARY.braces, T = teethOf(D);
  if (!T.length) return [];
  const E = T.map((q) => extentOf(H, q));
  const out = [];
  for (let i = 0; i < 32; i++) {
    const j = i % 16;
    if (j < B.row[0] || j > B.row[1]) continue;
    const t = ictToothOf(i), q = T[t], f = toothFrame(D, H, t, E);
    if (f.gone || (f.root - f.tip) * f.up < 0.003) continue;
    const yB = f.tip + f.up * B.fromTip, [cx, , cz] = f.c;
    let best = -Infinity, bi = -1;
    for (let k = q.s; k < q.s + q.c; k++) {
      const dx = H[k * 3] - cx, dz = H[k * 3 + 2] - cz;
      const sc = dx * f.out[0] + dz * f.out[1] - 2 * Math.abs(H[k * 3 + 1] - yB);
      if (sc > best) (best = sc), (bi = k);
    }
    if (bi < 0) continue;
    const at = [H[bi * 3], H[bi * 3 + 1], H[bi * 3 + 2]];
    // (its face's way: from the tooth's middle to the vertex, flat: turned with the tooth)
    let nx = at[0] - cx, nz = at[2] - cz;
    const l = Math.hypot(nx, nz) || 1;
    (nx /= l), (nz /= l);
    out.push({ t, slot: i, row: i < 16 ? 0 : 1, i: bi, at, n: [nx, 0, nz], x: [nz, 0, -nx] });
  }
  return out;
}

/** (FEAT-376, WP-TEETH3) The set's slot (0..31) of an ICT head vertex v when it is a tooth's (D.teeth's ranges), else -1. */
export function toothOfVertex(D, v) {
  const T = teethOf(D);
  for (let t = 0; t < T.length; t++) if (v >= T[t].s && v < T[t].s + T[t].c) return ictSlot(t);
  return -1;
}
/** The slot a hit triangle a, b, c (vertex indices) is on: two corners a tooth's, else the first that is; -1 none (the lips, gums, tongue). */
export function toothOfTriangle(D, a, b, c) {
  const S = [a, b, c].map((v) => toothOfVertex(D, v));
  if (S[0] >= 0 && (S[0] === S[1] || S[0] === S[2])) return S[0];
  if (S[1] >= 0 && S[1] === S[2]) return S[1];
  return S.find((k) => k >= 0) ?? -1;
}

/** The strip's teeth (sim/faceSculpt.js: 10 a row, his right first) at the front of each row (the incisors), the rest further back. */
const FRONT = [3, 4, 5, 6, 13, 14, 15, 16], BACK = [0, 1, 2, 7, 8, 9, 10, 11, 12, 17, 18, 19];
/**
 * A crowd's teeth (personLooks.json teeth; R a stream of its own): crooked and uneven teeth by chance (more as he ages), braces
 * for the young by chance (the style by weight), missing teeth by chance + rise × age (a front one by front's share). → face.
 */
export function drawTeeth(R, age, face, rules) {
  if (!rules) return face;
  const a = clamp(Number.isFinite(age) ? age : 0.5, 0, 1);
  const within = ([lo, hi]) => lo + (hi - lo) * R();
  for (const [k, q] of [['teethCrooked', rules.crooked], ['teethUneven', rules.uneven]]) {
    if (!q) continue;
    const on = R() < q.chance, v = within(q.amount) + (q.grow ?? 0) * a;
    if (on) face[k] = +clamp(v, 0, 1).toFixed(2);
  }
  const B = rules.braces;
  if (B && a < B.below && R() < B.chance) {
    const E = Object.entries(B.styles ?? {}).filter(([k, w]) => w > 0 && BRACES_STYLES[k]);
    let t = R() * E.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of E) if ((t -= w) <= 0) {
      face.braces = k;
      break;
    }
    face.braces ??= E.at(-1)?.[0];
  }
  const M = rules.missing;
  if (M && R() < M.chance + M.rise * a) {
    const n = 1 + Math.floor(R() * M.max), out = new Set(face.missing ?? []);
    for (let j = 0; j < n; j++) {
      const L = R() < M.front ? FRONT : BACK;
      out.add(L[Math.floor(R() * L.length)]);
    }
    face.missing = [...out].sort((x, y) => x - y);
  }
  return face;
}

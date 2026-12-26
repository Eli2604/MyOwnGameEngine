/**
 * A bird's feather coat by tract (AAA roadmap A14, FEAT-334; AAA-11, FQ's next step): the feathers laid by the
 * bird's feather tracts (the pterylae: the back, the breast, the wing's coverts, the primaries, the secondaries, the
 * tail), each tract's numbers in the bird's 📦 library entry (`featherTracts`: count, len and width × the bird's
 * length, colour, bars), with the occlusion between the layers: a feather under others (a flight feather under its
 * coverts, the tail under the rump's, a rear row of the back under the row in front) darker where they cover it.
 * Pure (no three.js): render/feathers.js lays its cards by the same numbers and takes each card's darkening from here.
 *
 *   normalizeTracts(raw)                → { back, breast, coverts, primaries, secondaries, tail, byCoat } (defaults filled)
 *   tractsFor(T, coat)                  a coat's tracts (byCoat's colours and bars over the species')
 *   wingFrames(fold, dims, sgn)         the wing's bones posed: { S (shoulder), W (wrist), tip, aA, aH (their angles) }
 *   featherCoat(T, dims, pose)          the feathers: [{ tract, bone, side, i, k, row, layer, root, dir, up, len, wid,
 *                                       colour, bars }] in the bird's frame (x its left, y up, z forward), m
 *   featherOcclusion(F, opts)           each feather's darkening 0..max by the feathers of higher layers over it
 *   hexLinear('#rrggbb')                an entry's colour (sRGB) as linear rgb
 *   coveredBy(p, g, reach)              whether point p lies under feather g's vane (within reach × its length)
 *   occlusionTable(F, occ)              by tract and side: [{ k, row, bone, occ }] (render/feathers.js maps its cards)
 *   occlusionAt(table, card)            a card's darkening from the table (its tract, side, bone, row, nearest k; a
 *                                       body feather's by its row, rowK)
 *   featherAmbient(key, table)          a card's ambient by its depth in the stack (+ the wing's fold cover), 0..max
 *   rootCover(key)                      how much of a card from its root lies under the one in front (0..1)
 *   contactShade(s, a, cover)           the contact shade at its root (the shader's, in numbers)
 *   featherJitter(key, seed, i)         each feather its own lift, yaw, length and shade within its key's ranges
 *
 * The bird's frame and its sizes (dims): L its length, half its half-span (to the wing tip), as render/animals.js
 * builds it: the body an egg rx × ry × rz (0.11, 0.105, 0.27 of L), the arm 0.42 and the hand 0.58 of the half-span.
 * pose: { fold 0 (spread) .. 1 (folded along the back), tail 0..1 (its spread) }.
 */
import RULES from '../files/rules/coats.json' with { type: 'json' };
import { leanDir, hexLinear } from './coatCards.js';

export { hexLinear };

export const FEATHER_TRACTS = ['back', 'breast', 'coverts', 'primaries', 'secondaries', 'tail'];
const FR = RULES.feathers;
export const TRACT_LAYER = FR.layers;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** A tract's numbers when the entry has none (× the bird's length; counts a wing's, the back's and breast's whole). */
export const TRACT_DEFAULTS = {
  back: { count: 64, len: 0.12, width: 0.11, bars: 0 },
  breast: { count: 64, len: 0.12, width: 0.11, bars: 0 },
  coverts: { count: 20, len: 0.12, width: 0.05, bars: 0 },
  primaries: { count: 10, len: 0.3, width: 0.06, bars: 0 },
  secondaries: { count: 11, len: 0.2, width: 0.045, bars: 0 },
  tail: { count: 12, len: 0.36, width: 0.05, bars: 0 },
};
const HEX = /^#[0-9a-f]{6}$/i;
const posInt = (x, d) => (Number.isFinite(x) && x >= 0 ? Math.round(x) : d);
const posNum = (x, d) => (Number.isFinite(x) && x > 0 ? x : d);

function cleanTract(t, D) {
  const o = { count: posInt(t?.count, D.count), len: posNum(t?.len, D.len), width: posNum(t?.width, D.width), colour: HEX.test(String(t?.colour ?? '')) ? t.colour.toLowerCase() : D.colour ?? null, bars: posInt(t?.bars, D.bars ?? 0) };
  if (HEX.test(String(t?.barColour ?? ''))) o.barColour = t.barColour.toLowerCase();
  return o;
}

/** An entry's `featherTracts` cleaned, every tract there (the defaults where it has none); byCoat kept (colours, bars). */
export function normalizeTracts(raw) {
  const out = {};
  for (const k of FEATHER_TRACTS) out[k] = cleanTract(raw?.[k], TRACT_DEFAULTS[k]);
  const byCoat = {};
  for (const [coat, C] of Object.entries(raw?.byCoat ?? {})) {
    if (!C || typeof C !== 'object') continue;
    const o = {};
    for (const k of FEATHER_TRACTS) {
      const t = C[k];
      if (!t || typeof t !== 'object') continue;
      const v = {};
      if (HEX.test(String(t.colour ?? ''))) v.colour = t.colour.toLowerCase();
      if (Number.isFinite(t.bars) && t.bars >= 0) v.bars = Math.round(t.bars);
      if (Object.keys(v).length) o[k] = v;
    }
    if (Object.keys(o).length) byCoat[coat] = o;
  }
  out.byCoat = byCoat;
  return out;
}

/** A coat's tracts: the species' with its coat's colours and bars over them (byCoat). */
export function tractsFor(T, coat) {
  const C = T?.byCoat?.[coat];
  if (!C) return T;
  const out = { ...T };
  for (const [k, v] of Object.entries(C)) out[k] = { ...T[k], ...v };
  return out;
}

/* ───────────────────────── the wing's bones ───────────────────────── */

/** A way in the wing's plane at angle a from straight out (sgn its side) towards the tail. */
const way = (a, sgn) => [sgn * Math.cos(a), 0, -Math.sin(a)];

/**
 * The wing's bones posed by its fold (0 spread .. 1 folded along the back): the arm from the shoulder S to the wrist
 * W swung back by armFold × fold, the hand from the wrist to the tip by handFold × fold (rules coats.json feathers).
 */
export function wingFrames(fold, dims, sgn) {
  const { L, half } = dims;
  const aLen = half * 0.42, hLen = half * 0.58;
  const aA = clamp(fold) * FR.armFold, aH = clamp(fold) * FR.handFold;
  const S = [sgn * 0.1 * L, 0.04 * L, 0.06 * L];
  const W = add(S, way(aA, sgn), aLen);
  const tip = add(W, way(aH, sgn), hLen);
  return { S, W, tip, aA, aH, aLen, hLen };
}

/* ───────────────────────── the coat ───────────────────────── */

const UP = [0, 1, 0];
const lift = (layer, L) => 0.004 * L * layer;
const colourOf = (t) => hexLinear(t.colour) ?? [0.13, 0.11, 0.08];

/**
 * The feathers of a coat by its tracts T (normalizeTracts, tractsFor), dims { L, half }, pose { fold, tail }: each
 * on its tract's place on the body or on its bone, in the bird's frame; the flight feathers on the wing's bones
 * (their roots along the hand or the arm, their way from spread across the wing to laid along the bone, folded);
 * each lifted a little by its layer (a higher one lies over a lower).
 */
export function featherCoat(T, dims, pose = {}) {
  const { L } = dims;
  const fold = clamp(pose.fold ?? 1), spread = clamp(pose.tail ?? 0.3);
  const rx = 0.11 * L, ry = 0.105 * L, rz = 0.27 * L;
  const out = [];
  const push = (f) => {
    f.root = add(f.root, f.up, lift(f.layer, L));
    out.push(f);
  };
  // the wings: the primaries on the hand, the secondaries on the arm, the coverts in rows over their roots
  for (const sgn of [1, -1]) {
    const Wf = wingFrames(fold, dims, sgn);
    const onArm = (u) => add(Wf.S, way(Wf.aA, sgn), u * Wf.aLen);
    const onHand = (u) => add(Wf.W, way(Wf.aH, sgn), u * Wf.hLen);
    const P = T.primaries, S = T.secondaries, C = T.coverts;
    for (let i = 0; i < P.count; i++) {
      const k = P.count > 1 ? i / (P.count - 1) : 0;
      // (fanned from across the wing, inner, to out along it, outer; folded all laid along the hand)
      const rel = lerp(lerp(Math.PI / 2 - 0.05, 0.55, k ** 1.4), FR.flightFold, fold);
      push({ tract: 'primaries', bone: 'hand', side: sgn, i, k, row: 0, layer: TRACT_LAYER.primaries + 0.02 * k, root: onHand(0.06 + 0.86 * k), dir: way(Wf.aH + rel, sgn), up: UP, len: P.len * L * (0.8 + 0.3 * Math.sin(Math.PI * (0.25 + 0.6 * k))), wid: P.width * L, colour: colourOf(P), bars: P.bars });
    }
    for (let i = 0; i < S.count; i++) {
      const k = S.count > 1 ? i / (S.count - 1) : 0;
      const rel = lerp(Math.PI / 2, FR.flightFold + 0.05, fold);
      push({ tract: 'secondaries', bone: 'arm', side: sgn, i, k, row: 0, layer: TRACT_LAYER.secondaries + 0.02 * (1 - k), root: onArm(0.06 + 0.9 * (1 - k)), dir: way(Wf.aA + rel, sgn), up: UP, len: S.len * L, wid: S.width * L, colour: colourOf(S), bars: S.bars });
    }
    // (the coverts: the greater and the median rows over the arm, the primary coverts over the hand)
    const nG = Math.round(C.count * 0.45), nM = Math.round(C.count * 0.3), nH = Math.max(0, C.count - nG - nM);
    const rows = [['arm', 0, nG, 1], ['arm', 1, nM, 0.65], ['hand', 0, nH, 0.9]];
    for (const [bone, row, n, lk] of rows)
      for (let i = 0; i < n; i++) {
        const k = n > 1 ? i / (n - 1) : 0;
        const arm = bone === 'arm';
        const u = arm ? 0.08 + 0.86 * (1 - k) : 0.05 + 0.75 * k;
        const a = arm ? Wf.aA : Wf.aH;
        const rel = lerp(Math.PI / 2, FR.flightFold + 0.1, fold);
        // (a row's roots nearer the leading edge, the median row's more: each row over the one behind)
        const lead = way(a - Math.PI / 2, sgn);
        const root = add(arm ? onArm(u) : onHand(u), lead, (0.01 + 0.012 * row) * L);
        push({ tract: 'coverts', bone, side: sgn, i, k, row, layer: TRACT_LAYER.coverts + 0.1 * row, root, dir: way(a + rel, sgn), up: UP, len: C.len * L * lk, wid: C.width * L, colour: colourOf(C), bars: C.bars });
      }
  }
  // the back and the breast: rows over the body's egg, front to back, each feather laid back along it, a front row
  // over the row behind it; the back over the top, the breast under
  for (const [tract, top] of [['back', true], ['breast', false]]) {
    const B = T[tract];
    const rows = Math.max(2, Math.round(Math.sqrt(B.count / 2)));
    const around = Math.max(2, Math.ceil(B.count / rows));
    let i = 0;
    for (let j = 0; j < rows && i < B.count; j++) {
      const zn = lerp(0.72, -0.7, j / Math.max(1, rows - 1));
      const s = Math.sqrt(Math.max(0, 1 - zn * zn));
      for (let a = 0; a < around && i < B.count; a++, i++) {
        const ph = (top ? 0.08 : Math.PI + 0.08) + ((a + (j % 2) * 0.5) / around) * (Math.PI - 0.16);
        const x = Math.cos(ph) * s * rx, y = Math.sin(ph) * s * ry, z = zn * rz;
        const nl = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz)) || 1;
        const n = [x / (rx * rx) / nl, y / (ry * ry) / nl, z / (rz * rz) / nl];
        push({ tract, bone: 'body', side: 0, i, k: a / Math.max(1, around - 1), row: j, layer: TRACT_LAYER[tract] + 0.5 * (1 - j / Math.max(1, rows - 1)), root: [x, y, z], dir: leanDir(n, [0, -0.15, -1], 1), up: n, len: B.len * L * (1 - 0.25 * Math.abs(zn)), wid: B.width * L, colour: colourOf(B), bars: B.bars });
      }
    }
  }
  // the tail: a fan from the rump, its middle pair on top
  const Tl = T.tail;
  const fan = 0.25 + 1.1 * spread;
  for (let i = 0; i < Tl.count; i++) {
    const k = Tl.count > 1 ? i / (Tl.count - 1) : 0.5;
    const a = (k - 0.5) * fan;
    push({ tract: 'tail', bone: 'tail', side: 0, i, k, row: 0, layer: TRACT_LAYER.tail + 0.3 * (1 - Math.abs(k - 0.5) * 2), root: [(k - 0.5) * 0.5 * rx, 0.1 * ry, -0.9 * rz], dir: [Math.sin(a), 0, -Math.cos(a)], up: UP, len: Tl.len * L, wid: Tl.width * L, colour: colourOf(Tl), bars: Tl.bars });
  }
  return out;
}

/* ───────────────────────── the occlusion ───────────────────────── */

/** Whether point p lies under feather g's vane: along it, within half its width across, below it within reach × its length. */
export function coveredBy(p, g, reach) {
  const across = [g.up[1] * g.dir[2] - g.up[2] * g.dir[1], g.up[2] * g.dir[0] - g.up[0] * g.dir[2], g.up[0] * g.dir[1] - g.up[1] * g.dir[0]];
  const r = [p[0] - g.root[0], p[1] - g.root[1], p[2] - g.root[2]];
  const a = r[0] * g.dir[0] + r[1] * g.dir[1] + r[2] * g.dir[2];
  const b = r[0] * across[0] + r[1] * across[1] + r[2] * across[2];
  const h = r[0] * g.up[0] + r[1] * g.up[1] + r[2] * g.up[2];
  return a >= 0 && a <= g.len && Math.abs(b) <= g.wid / 2 && h <= 0 && h >= -reach * g.len;
}

/**
 * Each feather's darkening by the layers over it (rules coats.json feathers.occlusion): its vane sampled along its
 * length, each point under k for every feather of a higher layer over it, the mean of its points, at most max.
 * → Float32Array, one a feather.
 */
export function featherOcclusion(F, opts = FR.occlusion) {
  const { samples, reach, k, max } = opts;
  const occ = new Float32Array(F.length);
  // (a cheap reject first: a feather only covers points within its length of its root)
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    let sum = 0;
    for (const s of samples) {
      const p = add(f.root, f.dir, f.len * s);
      let n = 0;
      for (let j = 0; j < F.length; j++) {
        const g = F[j];
        if (g.layer <= f.layer) continue;
        const dx = p[0] - g.root[0], dy = p[1] - g.root[1], dz = p[2] - g.root[2];
        if (dx * dx + dy * dy + dz * dz > g.len * g.len * 1.5) continue;
        if (coveredBy(p, g, reach)) n++;
      }
      sum += Math.min(max, n * k);
    }
    occ[i] = sum / samples.length;
  }
  return occ;
}

/** The darkening by tract and side: { 'tract|side': [{ k, row, bone, occ }] } (a renderer's cards matched to it). */
export function occlusionTable(F, occ) {
  const t = {};
  F.forEach((f, i) => (t[`${f.tract}|${f.side}`] ??= []).push({ k: f.k, row: f.row, bone: f.bone, occ: occ[i] }));
  return t;
}

/**
 * A card's darkening from the table: its tract and side (0 for the body's and the tail's), bone and row, the nearest k;
 * a body feather by rowK (0 the front row .. 1 the rear: the mean of the nearest row).
 */
export function occlusionAt(table, { tract, side = 0, bone = null, row = 0, k = 0, rowK = null }) {
  const L = table[`${tract}|${side}`];
  if (!L?.length) return 0;
  if (rowK != null) {
    const top = Math.max(1, ...L.map((e) => e.row));
    const r = Math.round(clamp(rowK) * top);
    const of = L.filter((e) => e.row === r);
    return of.length ? of.reduce((a, e) => a + e.occ, 0) / of.length : 0;
  }
  let best = null, bd = Infinity;
  for (const e of L) {
    const d = Math.abs(e.k - k) + Math.abs(e.row - row) * 0.5 + (bone && e.bone !== bone ? 2 : 0);
    if (d < bd) (bd = d), (best = e);
  }
  return best.occ;
}

/* ───────────────────────── the cards' own (WP-FEATHERS2, AAA-11) ───────────────────────── */

/** The ambient, the contact shade, the jitter, the film's sheen and the grass round the small birds (rules coats.json feathers). */
export const FEATHER_AO = FR.ao;
export const FEATHER_JITTER = FR.jitter;
export const FEATHER_IRI = FR.iridescence;
export const FEATHER_GRASS = FR.grass;
/** What a card shows of its coat's trace map (WP-FEATHERS, FEAT-197: rules coats.json feathers.trace; render/feathers.js cardTrace). */
export const FEATHER_TRACE = FR.trace;

/**
 * A card's ambient darkening by its depth in the stack (rules coats.json feathers.ao): perDepth for each layer over
 * its key's (layers: a tract, or tertials, small, under, head, neck; the top's none), the down's its own, at most max.
 * table: the wing's fold-dependent cover (featherOcclusion's, by occlusionAt) added × tableK.
 */
export function featherAmbient(key, table = 0, ao = FR.ao, layers = FR.layers) {
  if (key === 'down') return Math.min(ao.max, ao.down);
  const top = Math.max(...Object.values(layers));
  const d = Math.max(0, top - (layers[key] ?? top));
  return Math.min(ao.max, ao.perDepth * d + ao.tableK * Math.max(0, table));
}

/** How much of a card's length from its root lies under the feather in front (rules feathers.ao.contact.cover, 0..1). */
export const rootCover = (key, ao = FR.ao) => clamp(ao.contact.cover[key] ?? 0);

const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/**
 * The contact shade at a point of a card (the shader's, render/feathers.js FRAG_COLOUR, in numbers): s along it from
 * its root (0..1), a across its vane (−1..1), cover its rootCover: k under the feather over it, none past the line
 * where that one's round tip ends (cover × (scallop[0] + scallop[1] × a²), soft either side).
 */
export function contactShade(s, a, cover, C = FR.ao.contact) {
  if (!(cover > 0)) return 0;
  const line = cover * (C.scallop[0] + C.scallop[1] * a * a);
  return C.k * (1 - smooth(line - C.soft, line + C.soft * 0.5, s));
}

/** A hash 0..1 of two numbers (the bird's seed, the card's place). */
const hash2 = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + 0.37) * 43758.5453;
  return s - Math.floor(s);
};
/**
 * Each feather its own (rules feathers.jitter): its lift, yaw, length and shade by the bird's seed and its place i,
 * each within ± its key's range (the lift 0..its range: a feather never sinks into the one under it). → { lift, yaw,
 * len, shade } (rad, rad, × its length − 1, × its colour − 1).
 */
export function featherJitter(key, seed, i, J = FR.jitter) {
  const R = J.keys[key];
  if (!R) return { lift: 0, yaw: 0, len: 0, shade: 0 };
  const u = (k) => hash2(seed * 9.17 + k * 1.31, i + k * 0.173) * 2 - 1;
  return { lift: R.lift * (0.5 + 0.5 * u(1)), yaw: R.yaw * u(2), len: R.len * u(3), shade: R.shade * u(4) };
}

/** The mean darkening of each tract: { tract: 0..max }. */
export function tractShade(F, occ) {
  const s = {}, n = {};
  F.forEach((f, i) => ((s[f.tract] = (s[f.tract] ?? 0) + occ[i]), (n[f.tract] = (n[f.tract] ?? 0) + 1)));
  for (const k in s) s[k] /= n[k];
  return s;
}


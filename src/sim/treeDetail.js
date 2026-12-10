import { tiersOf } from '../render/quality.js';
import { TREE_KINDS, GROWTH, treeKind } from '../models/treeKinds.js';
import { trunkOf, trunkAt } from './giantSpider.js';

/**
 * A tree close up (TODO 33; PLAN3 FJ): what grows and lives on its bark, and how near the eye has to
 * be to see it. Everything here is data, made once a tree from its own seed, so it is the same tree
 * every time you come back to it; render/barkLook.js (the bark's material), render/treeDetail.js (the
 * growths) and sim/insects.js (the ants and beetles) draw and run it.
 *
 * One ladder a tree, by its distance from the eye and the tier (render/quality.js
 * TIER_SECTIONS.treeDetail):
 *
 *   far    past `bark` m: the tree as it always was (the family's bark, the leaf cards);
 *   mid    within `bark` m, fading in over its outer third (no step): its kind's own bark in the
 *          material: the look (BARK_LOOKS: an oak's furrows, a beech's smooth grey, a birch's white
 *          peeling paper, a pine's plates, a spruce's scales, a plane's flaking patches), moss on the
 *          north and shaded side, lichen, and the rain: dark and wet, more on the windward side;
 *   close  within `close` m, the nearest `trees` trees only: roots flaring into the ground, bracket
 *          fungi and mushrooms at the foot (old and dead wood), ivy or a creeper winding up (its leaves
 *          by the season), moss cushions, lichen rosettes, mistletoe in the crown, resin on a
 *          conifer, a wasp nest under a bough, the fallen leaves at the foot (autumn), and the ants'
 *          trail up the bark and the beetles on it (sim/insects.js).
 *
 *   barkOf(kind)               the kind's bark look { name, id, moss, lichen, … }
 *   trunkLine(t)               its trunk (segments bottom up, foot, base, top), a short bole too
 *   treeSeed(t)                its own number (its seed, its kind, where it stands)
 *   treeGrowth(t, w)           what is on it (cached on the tree): { roots, brackets, mushrooms, climber,
 *                              pads, lichen, mistletoe, resin, nest, trail, beetles, litter }
 *   deadWoodGrowth(d)          the same for a stump or a fallen log (models/deadWood.js w.deadWood); woodPoint: a place on it
 *   rungOf(d, T, was)          'far' | 'mid' | 'close' at d m (a little hysteresis: no flicker at an edge)
 *   closeSet(list, eye, T)     the nearest T.trees of them within T.close m: [{ item, d, fade }]
 *   climberSeason(kind, season) a climber's leaves: { share drawn, color }
 *   litterSeason(season)       the fallen leaves at a foot: the share lying, their colours
 *   barkWeather(W)             { wet target side (the wind's), north } for the material
 *   trailPoint(trail, s, out)  the place and the bark's normal s m along an ants' trail
 *
 * North is -z (sim/clock.js: +z south, +x east), so the shaded side of a trunk is the one facing -z.
 */

export const TREE_DETAIL_TIERS = tiersOf('treeDetail');
/** `?treeDetail=0`: the trees as they were before this (no look, no growths, no ants; the old batches), to measure against. */
export const TREE_DETAIL_SWITCH = { on: !(typeof location !== 'undefined' && /[?&]treeDetail=0/.test(location.search ?? '')) };
export const NORTH = [0, 0, -1];

const TAU = Math.PI * 2;
const SIDE = TAU / 16;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(x, 0, 1);

/**
 * The barks. id: the look in the shader (render/barkLook.js); pbr: the material library's layer and
 * its options (render/pbr.js); moss, lichen: how readily they grow on it (0..1.5); ivy: how likely a
 * climber; fungi: its bracket ('shelf' banded tiers, 'hoof' a pale round conk, 'conk' a red-belted
 * one); resin: a conifer's; roots: how far its roots flare (× the trunk's radius); ants: how likely
 * a trail; mistletoe: how likely a ball in the crown.
 */
export const BARK_LOOKS = {
  furrowed: { id: 0, pbr: ['bark', { scale: 0.8 }], moss: 1, lichen: 0.8, ivy: 0.45, fungi: 'shelf', resin: 0, roots: 2.6, ants: 0.4, mistletoe: 0.06 },
  smooth: { id: 1, pbr: ['bark', { scale: 0.5, color: [0.78, 0.8, 0.78] }], moss: 0.7, lichen: 1.2, ivy: 0.4, fungi: 'shelf', resin: 0, roots: 3, ants: 0.2, mistletoe: 0.05 },
  peeling: { id: 2, pbr: ['bark', { scale: 0.55, color: [0.95, 0.94, 0.9] }], moss: 0.5, lichen: 0.6, ivy: 0.1, fungi: 'hoof', resin: 0, roots: 1.8, ants: 0.2, mistletoe: 0.12 },
  plated: { id: 3, pbr: ['barkPine', { scale: 0.9 }], moss: 0.5, lichen: 0.7, ivy: 0.1, fungi: 'conk', resin: 0.7, roots: 2, ants: 0.5, mistletoe: 0 },
  scaly: { id: 4, pbr: ['barkPine', { scale: 0.42, color: [0.72, 0.68, 0.66] }], moss: 0.8, lichen: 1.1, ivy: 0.08, fungi: 'conk', resin: 0.8, roots: 2.2, ants: 0.4, mistletoe: 0 },
  flaking: { id: 5, pbr: ['bark', { scale: 0.5, color: [0.85, 0.84, 0.76] }], moss: 0.4, lichen: 0.5, ivy: 0.3, fungi: 'shelf', resin: 0, roots: 2.4, ants: 0.2, mistletoe: 0.1 },
  ridged: { id: 6, pbr: ['bark', { scale: 0.55, color: [0.86, 0.84, 0.8] }], moss: 0.9, lichen: 1, ivy: 0.35, fungi: 'shelf', resin: 0, roots: 2.2, ants: 0.25, mistletoe: 0.3 },
  fibrous: { id: 7, pbr: null, moss: 0.2, lichen: 0.2, ivy: 0, fungi: null, resin: 0, roots: 0, ants: 0.15, mistletoe: 0 },
};
/** Each kind's bark (models/treeKinds.js); a kind not named: by its family (its `render`). */
export const BARK_OF = {
  oak: 'furrowed', ancientOak: 'furrowed', willow: 'furrowed', shrub: 'furrowed',
  beech: 'smooth', kapok: 'smooth', fig: 'smooth', jungleGiant: 'smooth',
  birch: 'peeling',
  pine: 'plated', larch: 'plated', dwarfPine: 'plated',
  spruce: 'scaly', fir: 'scaly', juniper: 'scaly',
  plane: 'flaking',
  maple: 'ridged', apple: 'ridged', poplar: 'ridged', sakura: 'ridged',
  palm: 'fibrous', treeFern: 'fibrous', banana: 'fibrous', fern: 'fibrous', bamboo: 'fibrous',
};
const FAMILY_LOOK = { oak: 'furrowed', willow: 'ridged', pine: 'plated', sakura: 'ridged', bamboo: 'fibrous' };

/** A kind's bark look: { name, id, pbr, moss, lichen, … }. */
export function barkOf(kind) {
  const k = TREE_KINDS[kind] ? kind : treeKind(kind);
  const name = BARK_OF[k] ?? FAMILY_LOOK[TREE_KINDS[k]?.render] ?? 'furrowed';
  return { name, ...BARK_LOOKS[name] };
}

// ---------------------------------------------------------------- a tree's own number and its random stream

function hash32(a) {
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return (a ^ (a >>> 16)) >>> 0;
}
/** A tree's own number: its seed (models/tree.js), its kind and where it stands (to a quarter of a metre). */
export function treeSeed(t) {
  const f = t.segs?.[0]?.a ?? t.p ?? [0, 0, 0];
  let s = (t.seed ?? 1) * 2654435761;
  const kind = String(t.kind ?? t.species ?? '');
  for (let i = 0; i < kind.length; i++) s = Math.imul(s ^ kind.charCodeAt(i), 16777619);
  s ^= hash32(Math.round(f[0] * 4) * 73856093) ^ hash32(Math.round(f[2] * 4) * 19349663);
  return hash32(s) || 1;
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------- the trunk

/** The point on the bark at height y and angle a (round y, from +x towards +z), `out` m off it, and the normal there. */
export function onTrunk(T, y, a, out = 0, to = {}) {
  const c = trunkAt(T, y);
  const nx = Math.cos(a), nz = Math.sin(a);
  // (the trunk as it is drawn close by: 16 flat sides, render/trees.js barkGeometry, a corner at +z: up to 2 % inside its round)
  const th = (((Math.PI / 2 - a) % SIDE) + SIDE) % SIDE;
  c.r *= Math.cos(SIDE / 2) / Math.cos(th - SIDE / 2);
  to.p = [c.x + nx * (c.r + out), y, c.z + nz * (c.r + out)];
  to.n = [nx, 0, nz];
  to.r = c.r;
  return to;
}
/** How much of the north (shaded) side an angle faces: 1 due north, 0 from east and west round the south. */
export const northShare = (a) => clamp01(-Math.sin(a));

// ---------------------------------------------------------------- the ladder

/** The rung at d m by the tier T: 'far' | 'mid' | 'close'. `was`: the rung it had (it leaves a rung 12 % further out than it enters). */
export function rungOf(d, T, was = null) {
  const hy = (edge, inner) => edge * (was === inner ? 1.12 : 1);
  if (T.close > 0 && d <= hy(T.close, 'close')) return 'close';
  if (T.bark > 0 && d <= hy(T.bark, was === 'close' ? 'mid' : was)) return 'mid';
  return 'far';
}
/** How much of the mid rung's bark shows at d m (the material fades it in over the outer third of `bark`). */
export function barkShare(d, T) {
  if (!(T.bark > 0)) return 0;
  return clamp01((T.bark - d) / (T.bark * 0.34));
}
/** How much of the close rung's growths show at d m (grown in over the outer quarter of `close`: nothing pops). */
export function closeShare(d, T) {
  if (!(T.close > 0)) return 0;
  return clamp01((T.close - d) / (T.close * 0.25));
}
/**
 * The trees (or pieces of dead wood) that get the close rung: the nearest T.trees of them within
 * T.close m of the eye. list: [{ p: [x, y, z] (its foot), … }]; `held`: the set that had it (kept to
 * 12 % further). Returns [{ item, d, fade (0..1, in steps of an eighth) }], nearest first.
 */
export function closeSet(list, eye, T, held = null) {
  if (!(T.close > 0) || !(T.trees > 0) || !eye) return [];
  const out = [];
  for (const item of list) {
    const p = item.p;
    const d = Math.hypot(p[0] - eye[0], p[2] - eye[2], (p[1] - eye[1]) * 0.5);
    if (d > T.close * (held?.has(item) ? 1.12 : 1)) continue;
    out.push({ item, d, fade: Math.max(0.125, Math.round(closeShare(d, T) * 8) / 8) });
  }
  out.sort((a, b) => a.d - b.d);
  if (out.length > T.trees) out.length = T.trees;
  return out;
}

// ---------------------------------------------------------------- the seasons and the weather

const SEASONS = new Set(['spring', 'summer', 'autumn', 'winter']);
const seasonName = (s) => (SEASONS.has(s) ? s : 'summer');
/**
 * A climber's leaves by the season. Ivy is evergreen: darker and duller in winter, fresh tips in
 * spring. A creeper (Virginia creeper) is green in summer, crimson in autumn, bare stems in winter.
 * { share (of its leaves drawn), color [r, g, b] (linear), vary (how far each leaf wanders from it) }
 */
export function climberSeason(kind, season) {
  const s = seasonName(season);
  if (kind === 'creeper')
    return {
      spring: { share: 0.7, color: [0.2, 0.36, 0.07], vary: 0.25 },
      summer: { share: 1, color: [0.1, 0.24, 0.05], vary: 0.2 },
      autumn: { share: 0.85, color: [0.42, 0.045, 0.03], vary: 0.45 },
      winter: { share: 0, color: [0.2, 0.12, 0.06], vary: 0.2 },
    }[s];
  return {
    spring: { share: 1, color: [0.075, 0.17, 0.05], vary: 0.3 },
    summer: { share: 1, color: [0.05, 0.13, 0.04], vary: 0.2 },
    autumn: { share: 1, color: [0.05, 0.115, 0.04], vary: 0.2 },
    winter: { share: 0.92, color: [0.045, 0.09, 0.04], vary: 0.15 },
  }[s];
}
/** The fallen leaves at a broadleaf's foot: the share lying by the season, and their two colours. */
export function litterSeason(season) {
  return {
    spring: { share: 0.15, a: [0.2, 0.13, 0.07], b: [0.12, 0.08, 0.05] },
    summer: { share: 0.05, a: [0.22, 0.15, 0.08], b: [0.13, 0.09, 0.05] },
    autumn: { share: 1, a: [0.62, 0.3, 0.05], b: [0.4, 0.09, 0.03] },
    winter: { share: 0.45, a: [0.2, 0.12, 0.06], b: [0.11, 0.075, 0.045] },
  }[seasonName(season)];
}
/**
 * The weather for the bark's material: north (the shaded side, [x, z]), wind (the side the rain is
 * driven onto: where the wind comes from, [x, z], × how hard, 0..1), damp (0..1: the air's humidity,
 * moss greener and fuller), frost (0 | 1: under freezing, no wet).
 */
export function barkWeather(W = {}) {
  const a = ((W.windDir ?? 0) * Math.PI) / 180;
  // (sim/wind.js: windDir the way it blows, degrees; the rain strikes the side it comes from)
  const k = clamp01((W.windSpeed ?? 0) / 8);
  return { north: [NORTH[0], NORTH[2]], wind: [-Math.cos(a) * k, -Math.sin(a) * k], damp: clamp01(W.humidity ?? 0.5), frost: (W.ambient ?? 15) < 0.5 ? 1 : 0 };
}

// ---------------------------------------------------------------- what grows on a tree

const CONIFER = new Set(['plated', 'scaly']);
/** (a tree's or a piece of dead wood's growths, kept off the world: out of its snapshot, made again the same from its seed) */
const GROWN = new WeakMap();
/** A marker (models/treeGrowth.js, w.treeGrowth) within 1.5 m of a foot: what the scene says grows there. */
function markerFor(w, foot) {
  let best = null, bd = 2.25;
  for (const m of w?.treeGrowth ?? []) {
    const d = (m.p[0] - foot[0]) ** 2 + (m.p[2] - foot[2]) ** 2;
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}
/** a marker's share (-1: as the tree's own seed has it) or the seed's */
const said = (m, key, own) => (m && m[key] != null && m[key] >= 0 ? m[key] : own);
/** Is it there: the marker says so (over 0), else the seed's draw x against its chance p. */
const has = (m, key, x, p) => (m && m[key] != null && m[key] >= 0 ? m[key] > 0 : x < p);

/** (the trunks, kept off the trees) */
const TRUNKS = new WeakMap();
/**
 * A tree's trunk for what grows on it: sim/giantSpider.js trunkOf's (its segments bottom up, foot, base, top),
 * and a short one's too (an apple's bole: the spider wants two metres to climb, moss wants none).
 */
export function trunkLine(t) {
  if (TRUNKS.has(t)) return TRUNKS.get(t);
  let T = trunkOf(t);
  if (!T && t?.segs?.length && !t.burnt && t.kind !== 'shrub' && t.kind !== 'fern') {
    let segs = t.segs.filter((q) => q.trunk);
    if (!segs.length) segs = [t.segs.reduce((m, q) => (q.a[1] < m.a[1] ? q : m))];
    segs = segs.slice().sort((a, b) => a.a[1] - b.a[1]);
    const foot = segs[0].a, top = Math.max(...segs.map((q) => q.b[1]));
    if (top - foot[1] >= 0.7 && (segs[0].r ?? 0) >= 0.06) T = { tree: t, segs, foot: foot.slice(), base: foot[1], top, r0: segs[0].r ?? 0.2 };
  }
  TRUNKS.set(t, T ?? null);
  return T ?? null;
}

/** A climber up a trunk: its stems (polylines on the bark) and its leaves, most of them low down and on the lit side's edges. */
function climber(T, r, kind, cover, girth, low = 0) {
  const top = T.base + (T.top - T.base) * clamp(0.35 + 0.65 * cover, 0.2, 1);
  const stems = [];
  const leaves = [];
  const n = Math.max(1, Math.round(1 + girth * 4 + cover * 4));
  const grow = (y0, a0, yTop, depth) => {
    const pts = [];
    let a = a0, y = y0, drift = (r() - 0.5) * 0.5;
    const step = 0.09;
    const o = {};
    while (y < yTop && pts.length < 220) {
      const c = onTrunk(T, y, a, 0.006 + 0.004 * depth, o);
      pts.push([c.p[0], c.p[1], c.p[2], c.n[0], c.n[2]]);
      // (a leaf or two a step, on stalks off the stem to either side, turned to the light: out and a little up)
      const many = depth ? 3 : 4 + Math.round(6 * cover);
      for (let k = 0; k < many; k++) {
        if (r() > 0.55 + 0.35 * cover) continue;
        const side = r() < 0.5 ? -1 : 1;
        const off = (side * (0.02 + r() * r() * 0.16)) / Math.max(0.08, c.r);
        const ly = y + (r() - 0.5) * 0.08;
        const lc = onTrunk(T, ly, a + off, 0.012 + r() * 0.03, {});
        leaves.push({ p: lc.p, n: lc.n, s: (kind === 'creeper' ? 0.085 : 0.068) * (0.7 + r() * 0.7), roll: (r() - 0.5) * 1.6, tilt: 0.25 + r() * 0.5, v: r() });
      }
      drift += (r() - 0.5) * 0.35;
      drift *= 0.9;
      a += (drift * step) / Math.max(0.08, c.r);
      y += step * (0.75 + 0.5 * r());
      // (a side shoot now and then)
      if (depth < 2 && r() < 0.035 + 0.02 * cover && y < yTop - 0.6) grow(y, a + (r() < 0.5 ? -1 : 1) * 0.3, Math.min(yTop, y + 0.6 + r() * (yTop - y) * 0.7), depth + 1);
    }
    if (pts.length > 1) stems.push({ pts, r: (depth ? 0.004 : 0.008) * (1 + girth) });
  };
  for (let k = 0; k < n; k++) grow(T.base + low - 0.05, (k / n) * TAU + r() * 1.5, top * (0.7 + 0.3 * r()) + T.base * (0.3 - 0.3 * r()), 0);
  // (shuffled, so drawing only the first part of them thins the cover evenly: the tier's `ivy`, the season's share)
  for (let i = leaves.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [leaves[i], leaves[j]] = [leaves[j], leaves[i]];
  }
  return { kind, stems, leaves, top };
}

/** An ants' trail: from a nest in the ground by the foot, across the litter and up the bark, wandering round it a little. */
function antTrail(T, r, foot, low = 0) {
  const a0 = r() * TAU;
  const R0 = trunkAt(T, T.base).r;
  const pts = [];
  // the ground: from 0.5..0.9 m out to the foot (an ancient oak: they come up from between its buttresses, no ground to see)
  const out = 0.5 + r() * 0.4;
  if (!low)
    for (let k = 0; k <= 6; k++) {
      const d = R0 + out * (1 - k / 6);
      const wob = Math.sin(k * 1.7 + a0 * 3) * 0.03 * (1 - k / 6);
      pts.push([foot[0] + Math.cos(a0 + wob) * d, T.base + 0.004, foot[2] + Math.sin(a0 + wob) * d, 0, 1, 0]);
    }
  // the bark: up to where the boughs start (two thirds of the trunk at most, 6 m; a short bole: nearly all of it)
  const top = T.base + Math.min(6, (T.top - T.base) * (low ? 0.95 : 0.66));
  let a = a0, drift = 0;
  const o = {};
  for (let y = T.base + low + 0.03; y < top; y += 0.05) {
    const c = onTrunk(T, y, a, 0.0025, o);
    pts.push([c.p[0], c.p[1], c.p[2], c.n[0], 0, c.n[2]]);
    drift = drift * 0.92 + (r() - 0.5) * 0.25;
    a += (drift * 0.05) / Math.max(0.08, c.r);
  }
  // (its lengths along it, for a place by distance)
  const len = [0];
  for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
  return { pts, len, length: len[len.length - 1], ground: low ? 0 : 7 };
}
/** The place s m along a trail and the bark's normal there (out.p, out.n, out.fwd: the way along it). */
export function trailPoint(trail, s, out = {}) {
  const L = trail.len;
  const x = clamp(s, 0, trail.length);
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (L[m] <= x) lo = m;
    else hi = m;
  }
  const A = trail.pts[lo], B = trail.pts[hi];
  const f = L[hi] > L[lo] ? (x - L[lo]) / (L[hi] - L[lo]) : 0;
  const p = (out.p ??= [0, 0, 0]), n = (out.n ??= [0, 1, 0]), w = (out.fwd ??= [0, 0, 1]);
  for (let k = 0; k < 3; k++) {
    p[k] = A[k] + (B[k] - A[k]) * f;
    n[k] = A[3 + k] + (B[3 + k] - A[3 + k]) * f;
    w[k] = B[k] - A[k];
  }
  const nl = Math.hypot(n[0], n[1], n[2]) || 1, wl = Math.hypot(w[0], w[1], w[2]) || 1;
  for (let k = 0; k < 3; k++) (n[k] /= nl), (w[k] /= wl);
  return out;
}

/**
 * What grows and lives on a tree (cached, off the tree), by its own seed, its kind's bark, its
 * age (its height against its kind's full height, models/treeKinds.js GROWTH) and what a marker
 * (w.treeGrowth) says. null: nothing to climb (a shrub, a fern, a tree with no trunk).
 */
export function treeGrowth(t, w = null) {
  if (GROWN.has(t)) return GROWN.get(t);
  const T = trunkLine(t);
  if (!T || t.kind === 'bamboo') return GROWN.set(t, null), null;
  const look = barkOf(t.kind ?? t.species);
  const seed = treeSeed(t);
  const r = rng(seed);
  const foot = T.foot;
  const H = Math.max(...t.segs.map((s) => s.b[1])) - T.base;
  const R = trunkAt(T, T.base + Math.min(1.3, (T.top - T.base) * 0.4)).r;
  const full = GROWTH[t.kind]?.max ?? 20;
  const age = clamp01(H / full + (R - 0.2) * 0.8);
  const M = markerFor(w, foot);
  const dead = !!(M?.dead > 0) || !!t.dead;
  const old = age > 0.55 || dead || t.kind === 'ancientOak';
  // (an ancient oak stands on its own flare of buttress roots, models/tree.js: what grows on its bole starts over them)
  const own = t.kind === 'ancientOak';
  const low = own ? Math.min(0.9, (T.top - T.base) * 0.35) : 0;
  const G = { seed, look, age, old, dead, R, H, foot: foot.slice(), base: T.base, top: T.top, kind: t.kind, T, low };
  const o = {};
  const girth = clamp01((R - 0.1) / 0.5);

  // roots flaring into the ground: more and longer the older and stouter
  G.roots = [];
  if (look.roots > 0 && R > 0.09 && !own) {
    const n = Math.round(4 + girth * 3 + r() * 1.5);
    const a0 = r() * TAU;
    for (let k = 0; k < n; k++) {
      const a = a0 + ((k + (r() - 0.5) * 0.5) / n) * TAU;
      G.roots.push({ a, h: R * (0.9 + r() * 0.9) * (0.7 + 0.6 * age), len: R * look.roots * (0.7 + r() * 0.6), w: R * (0.3 + r() * 0.16) });
    }
  }

  // bracket fungi: on old and dead wood, in tiers up one side (the damp one, mostly north)
  G.brackets = [];
  if (look.fungi && has(M, 'fungi', r(), dead ? 0.95 : old ? 0.45 : 0.06)) {
    const tiers = Math.round((2 + r() * 5) * (M?.fungi >= 0 ? 0.6 + M.fungi : 1) * (look.fungi === 'shelf' ? 1 : 0.6));
    const a0 = -Math.PI / 2 + (r() - 0.5) * 2.2;
    let y = T.base + low + 0.25 + r() * 0.8;
    for (let k = 0; k < tiers && y < T.top - 0.2; k++) {
      const many = look.fungi === 'shelf' ? 1 + Math.floor(r() * 3) : 1;
      for (let j = 0; j < many; j++) {
        const a = a0 + (r() - 0.5) * 0.5 + (j - (many - 1) / 2) * (0.16 / Math.max(0.1, R));
        G.brackets.push({ y: y + (r() - 0.5) * 0.05, a, s: (look.fungi === 'shelf' ? 0.07 + r() * 0.09 : 0.06 + r() * 0.07) * (0.8 + girth * 0.7), kind: look.fungi, v: r() });
      }
      y += (0.12 + r() * 0.5) * (own ? 0.5 : 1);
    }
  }
  // mushrooms round the foot (honey fungus on the roots of a sick or dead tree), by the season: autumn mostly
  G.mushrooms = [];
  if (G.brackets.length ? r() < 0.7 : r() < 0.08 + 0.1 * age) {
    const clusters = 1 + Math.floor(r() * 3);
    for (let c = 0; c < clusters; c++) {
      const a = r() * TAU;
      const n = 3 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) {
        const d = R * (1.05 + r() * 0.9);
        const aa = a + (r() - 0.5) * 0.5;
        G.mushrooms.push({ p: [foot[0] + Math.cos(aa) * d, T.base + 0.005, foot[2] + Math.sin(aa) * d], s: 0.7 + r() * 0.9, yaw: r() * TAU, lean: [Math.cos(aa) * 0.25, Math.sin(aa) * 0.25] });
      }
    }
  }

  // a climber: ivy (evergreen) or a creeper (crimson in autumn, bare in winter)
  G.climber = null;
  if (has(M, 'ivy', r(), R < 0.13 ? 0 : look.ivy * (0.35 + 0.9 * age)) && R > 0.07) {
    const kind = M?.climber && M.climber !== 'auto' ? M.climber : r() < 0.72 ? 'ivy' : 'creeper';
    G.climber = climber(T, r, kind, M?.ivy >= 0 ? M.ivy : 0.25 + r() * 0.75, girth, low);
  }

  // moss cushions: on the north side low down and on the roots' tops
  G.pads = [];
  const mossK = said(M, 'moss', look.moss * (0.4 + 0.6 * age) * (0.5 + r()));
  const nPads = Math.round(mossK * (4 + girth * 10));
  for (let k = 0; k < nPads; k++) {
    const a = -Math.PI / 2 + (r() + r() - 1) * 1.5;
    const y = T.base + low + 0.03 + r() * r() * Math.min(2.2, (T.top - T.base) * 0.6);
    const c = onTrunk(T, y, a, -0.004, o);
    G.pads.push({ p: c.p, n: c.n, s: 0.025 + r() * 0.04, v: r() });
  }
  // lichen rosettes: grey-green (Parmelia) all round, yellow (Xanthoria) on the lit side; more on the smooth barks
  G.lichen = [];
  const lichK = said(M, 'lichen', look.lichen * (0.3 + 0.7 * age) * (0.4 + r()));
  const nLich = Math.round(lichK * (5 + girth * 12));
  for (let k = 0; k < nLich; k++) {
    const a = r() * TAU;
    const y = T.base + low + 0.3 + r() * Math.min(5, (T.top - T.base - low) * 0.85);
    const c = onTrunk(T, y, a, 0.0015, o);
    const yellow = northShare(a) < 0.2 && r() < 0.35;
    G.lichen.push({ p: c.p, n: c.n, s: 0.012 + r() * 0.028, yellow, roll: r() * TAU, v: r() });
  }

  // mistletoe: balls in the crown, on the boughs of the kinds it lives on (evergreen: seen best in winter)
  G.mistletoe = [];
  if (has(M, 'mistletoe', r(), look.mistletoe * (0.5 + age))) {
    const boughs = t.segs.filter((s) => !s.trunk && !s.dead && s.r > 0.02 && s.r < 0.12 && s.a[1] > T.base + H * 0.45);
    const n = Math.min(boughs.length, 1 + Math.floor(r() * (M?.mistletoe >= 0 ? 1 + 4 * M.mistletoe : 3)));
    for (let k = 0; k < n; k++) {
      const s = boughs[Math.floor(r() * boughs.length)];
      const f = 0.3 + r() * 0.6;
      G.mistletoe.push({ p: [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f, s.a[2] + (s.b[2] - s.a[2]) * f], s: 0.22 + r() * 0.2, yaw: r() * TAU });
    }
  }

  // resin: runs and drops on a conifer, from a wound
  G.resin = [];
  if (has(M, 'resin', r(), look.resin)) {
    const n = 2 + Math.floor(r() * 5);
    const a0 = r() * TAU, y0 = T.base + 0.5 + r() * 1.4;
    for (let k = 0; k < n; k++) {
      const c = onTrunk(T, y0 - k * (0.03 + r() * 0.07) + (r() - 0.5) * 0.05, a0 + (r() - 0.5) * (0.12 / Math.max(0.08, R)), 0.001, o);
      G.resin.push({ p: c.p, n: c.n, s: 0.006 + r() * 0.01, run: 1 + r() * 3.5 });
    }
  }

  // a wasp nest (a paper comb, a grey teardrop) under a bough or on the trunk under the crown: rare
  G.nest = null;
  if (has(M, 'nest', r(), 0.035) && !CONIFER.has(look.name)) {
    const y = T.base + (T.top - T.base) * (0.6 + r() * 0.3);
    const c = onTrunk(T, y, r() * TAU, 0.11, o);
    G.nest = { p: c.p, n: c.n, s: 0.1 + r() * 0.06 };
  }

  // the ants' trail up the bark, and beetles on it (sim/insects.js walks them)
  G.trail = has(M, 'ants', r(), look.ants * (0.5 + 0.5 * age)) ? antTrail(T, r, foot, low) : null;
  const bx = r() < (dead ? 0.8 : 0.25) ? 1 + r() * 2 : 0;
  G.beetles = Math.round(M?.beetles >= 0 ? M.beetles * 4 : bx);

  // the fallen leaves at its foot (a broadleaf's; litterSeason: autumn mostly), each in its place
  G.litter = [];
  const leafy = TREE_KINDS[t.kind]?.leaves === 'leaves' && look.name !== 'fibrous';
  if (leafy && !dead) {
    const crown = Math.max(1.2, Math.min(4, H * 0.3));
    for (let k = 0; k < 200; k++) {
      const a = r() * TAU, d = R + 0.05 + Math.pow(r(), 0.7) * crown;
      G.litter.push({ x: foot[0] + Math.cos(a) * d, z: foot[2] + Math.sin(a) * d, yaw: r() * TAU, s: 0.035 + r() * 0.03, v: r(), tilt: (r() - 0.5) * 0.5 });
    }
  }
  GROWN.set(t, G);
  return G;
}

/**
 * A point on a piece of dead wood's surface: f along it (0..1; a stump: up it), a round it (a log: 0 its top), `out` m off it.
 */
export function woodPoint(d, f, a, out = 0) {
  const R = d.radius, L = d.length;
  if (d.kind === 'stump') {
    const nx = Math.cos(a), nz = Math.sin(a);
    return { p: [d.p[0] + nx * (R + out), d.p[1] + f * L, d.p[2] + nz * (R + out)], n: [nx, 0, nz] };
  }
  const ax = d.axis ?? [1, 0, 0];
  const sx = -ax[2], sz = ax[0]; // (across it, level)
  const c = [d.p[0] + ax[0] * (f - 0.5) * L, d.p[1] + R * 0.62, d.p[2] + ax[2] * (f - 0.5) * L];
  const n = [sx * Math.sin(a), Math.cos(a), sz * Math.sin(a)];
  const rr = R * (f > 0.5 ? 0.8 : 1);
  return { p: [c[0] + n[0] * (rr + out), c[1] + n[1] * (rr + out), c[2] + n[2] * (rr + out)], n };
}

/**
 * The same for dead wood (models/deadWood.js, w.deadWood: { kind 'log' | 'stump', p, axis, length,
 * radius, decay, seed }): brackets along its damp side, moss cushions on its top, beetles in it.
 */
export function deadWoodGrowth(d) {
  if (GROWN.has(d)) return GROWN.get(d);
  const r = rng(hash32((d.seed ?? 1) * 7919 + Math.round(d.p[0] * 4) * 31 + Math.round(d.p[2] * 4) * 131));
  const R = d.radius, L = d.length, decay = d.decay ?? 0.6;
  const G = { dead: true, old: true, R, foot: d.p.slice(), base: d.p[1], kind: d.kind, brackets: [], pads: [], lichen: [], mushrooms: [], roots: [], resin: [], mistletoe: [], litter: [], climber: null, nest: null, trail: null, beetles: 0, wood: d };
  const up = d.kind === 'stump';
  const at = (f, a, out = 0) => woodPoint(d, f, a, out);
  const tiers = Math.round((1 + r() * 4) * (0.4 + decay) * (up ? Math.max(1, L / 1.2) : L / 1.5));
  for (let k = 0; k < tiers; k++) {
    const f = up ? 0.15 + r() * 0.75 : 0.08 + r() * 0.84;
    const a = up ? -Math.PI / 2 + (r() - 0.5) * 2.4 : (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.7);
    const q = at(f, a);
    G.brackets.push({ p: q.p, n: q.n, s: (0.05 + r() * 0.08) * (0.7 + R * 2), kind: 'shelf', v: r() });
  }
  const pads = Math.round(decay * (3 + (up ? 4 : L * 3)));
  for (let k = 0; k < pads; k++) {
    const q = up && r() < 0.35 ? { p: [d.p[0] + (r() - 0.5) * R, d.p[1] + L - 0.004, d.p[2] + (r() - 0.5) * R], n: [0, 1, 0] } : at(r(), up ? -Math.PI / 2 + (r() - 0.5) * 2 : (r() - 0.5) * 1.6, -0.004);
    G.pads.push({ p: q.p, n: q.n, s: 0.04 + r() * 0.07, v: r() });
  }
  G.beetles = r() < 0.6 ? 1 + Math.floor(r() * 3) : 0;
  GROWN.set(d, G);
  return G;
}

/** A tree's growths counted (the tests, the overlay). */
export function growthCounts(G) {
  if (!G) return null;
  return {
    roots: G.roots.length, brackets: G.brackets.length, mushrooms: G.mushrooms.length, stems: G.climber?.stems.length ?? 0, leaves: G.climber?.leaves.length ?? 0,
    pads: G.pads.length, lichen: G.lichen.length, mistletoe: G.mistletoe.length, resin: G.resin.length, nest: G.nest ? 1 : 0, trail: G.trail ? 1 : 0, beetles: G.beetles, litter: G.litter.length,
  };
}

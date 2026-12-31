import { SC } from '../operator/sculpt.js';

/**
 * Traces on a figure (FEAT-197, PLAN3 GT): where water, mud, a fluid or sand touched him, painted in
 * small maps of his own surface and kept until they dry, flake, fall or are washed off. The per-region
 * masks (sim/bodyWeather.js: about 20 regions, one value each) stay what is drawn at middle distance;
 * these maps are the detail close up.
 *
 * **The chart** (his surface's own texture space): each weather region (operator/sculptLayers.js
 * WX_REGIONS, the same order) a tile of the map, unwrapped round its axis in the bind pose (a cylinder:
 * across, the angle round it; up, along it); the head the largest tile (the face's runs), the trunk's
 * and legs' tiles taller. The same chart in the shaders (operator/traceFig.js TRACE_GLSL: made from
 * TR_CHART), so a point of the bind pose is the same texel on the CPU and the GPU.
 *
 * **The layers**: the same chart four times, one per kind of surface, each with its own behaviour:
 *  - skin: a film (little soaks in), liquid runs down quickly and drips off, dries fast;
 *  - cloth: soaks it up and spreads it along the weave (across faster than down), runs only when
 *    soaked through, dries slowly from the edges, the stain staying (darker) when dry;
 *  - hair (and fur): soaks a little, the locks clumping where wet; runs to the ends and drips;
 *  - hard (glasses' lenses and frames: glass and metal): nothing soaks in; beads and runs, drips off
 *    the lower rim, a thin film left where the beads dried.
 * Which texels exist per layer by what he wears (`coverage`: the regions his clothes cover, his hair
 * and beard, his glasses); a run crosses from one layer to the next (the chin's wine onto the collar,
 * the lens's drops onto the cheek, the fringe's onto the brow).
 *
 * **Per texel**: wet, mud, sand, the liquid on the surface (`flow`: what runs), the stain (amount,
 * colour, how dry: fresh and glossy to dry and dark), the fluid's kind. Only the texels with something
 * going on are stepped (the active list): a splat touches a few hundred, the rest is not looked at.
 * Stepped at a fixed rate (TR.rate) whatever the frame rate.
 *
 * Pure (no three.js): operator/traceFig.js puts a map on a figure's materials (a DataTexture),
 * render/traceFx.js gives maps to the near figures (by the quality: TR_QUALITY) and feeds them from
 * the weather; the Rig's Splat tool and the assistant's splat throw at it.
 */

export const TR = {
  rate: 10, // Hz: the maps stepped (runs, soaking, spreading, drying) at this rate
  maxDrips: 64,
};

/** The regions (sculptLayers.js WX_REGIONS, sim/bodyWeather.js BW_REGIONS: the same order). */
export const TR_REGIONS = ['head', 'neck', 'chest', 'belly', 'back', 'seat', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
export const TR_LAYERS = ['skin', 'cloth', 'hair', 'hard'];
const NR = TR_REGIONS.length;
const RI = Object.fromEntries(TR_REGIONS.map((r, i) => [r, i]));

/* ---------------- the chart ---------------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nz = (a) => mul(a, 1 / (len(a) || 1));
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

const HF = SC.P.H;
/** The weave's wicking by direction (the neighbours' order: left, right, down, up): down most, across, up least. */
const WICK = [0.4, 0.4, 1, 0.2];
/** A point in his head's frame (the head turned to its aim in the bind pose: operator/garment.js headL). */
export const toHead = (p) => {
  const q = sub(p, HF.o);
  return [dot(q, HF.x), dot(q, HF.y), dot(q, HF.z)];
};
export const fromHead = (h) => add(HF.o, add(add(mul(HF.x, h[0]), mul(HF.y, h[1])), mul(HF.z, h[2])));

const A = SC.ARMS; // [0] right, [1] left: S shoulder, E elbow, C wrist
const HAND = (W, K) => ({ a: W, b: add(W, mul(nz(sub(K, W)), 0.1)) });
const hR = HAND([-0.1226, 1.2005, 0.2583], [-0.1141, 1.1484, 0.2788]);
const hL = HAND([0.0977, 1.0302, 0.2944], [0.1283, 0.9836, 0.3048]);
/**
 * Each region's axis in the bind pose (a → b), its radius (m) and the way its tile's middle faces (F:
 * the seam is on the other side: the back of the head and legs, the arms' inner side, the soles).
 * half: the trunk's front and back regions share an axis, each only its own half.
 */
const AXES = {
  head: { a: fromHead([0, -0.15, 0]), b: fromHead([0, 0.2, 0]), r: 0.1, F: HF.z },
  neck: { a: [0, 1.38, 0], b: [0, 1.56, 0.01], r: 0.065, F: [0, 0, 1] },
  chest: { a: [0, 1.15, 0], b: [0, 1.42, -0.01], r: 0.15, F: [0, 0, 1], half: 1 },
  belly: { a: [0, 0.9, 0], b: [0, 1.17, 0], r: 0.145, F: [0, 0, 1], half: 1 },
  back: { a: [0, 1.0, 0], b: [0, 1.43, -0.01], r: 0.15, F: [0, 0, -1], half: 1 },
  seat: { a: [0, 0.76, -0.01], b: [0, 1.02, -0.01], r: 0.16, F: [0, 0, -1], half: 1 },
  upperArmL: { a: A[1].S, b: A[1].E, r: 0.05, F: [1, 0, 0] },
  upperArmR: { a: A[0].S, b: A[0].E, r: 0.05, F: [-1, 0, 0] },
  foreArmL: { a: A[1].E, b: A[1].C, r: 0.042, F: [1, 0, 0] },
  foreArmR: { a: A[0].E, b: A[0].C, r: 0.042, F: [-1, 0, 0] },
  handL: { ...hL, r: 0.035, F: [0.42, 0.07, -0.9] },
  handR: { ...hR, r: 0.035, F: [-0.18, 0.33, 0.92] },
  thighL: { a: [0.1, 0.98, 0], b: [0.115, 0.5, 0.045], r: 0.08, F: [0, 0, 1] },
  thighR: { a: [-0.1, 0.98, 0], b: [-0.115, 0.5, 0.045], r: 0.08, F: [0, 0, 1] },
  shinL: { a: [0.115, 0.52, 0.045], b: [0.125, 0.1, 0.005], r: 0.055, F: [0, 0, 1] },
  shinR: { a: [-0.115, 0.52, 0.045], b: [-0.125, 0.1, 0.005], r: 0.055, F: [0, 0, 1] },
  footL: { a: [0.125, 0.06, -0.06], b: [0.13, 0.05, 0.18], r: 0.05, F: [0, 1, 0] },
  footR: { a: [-0.125, 0.06, -0.06], b: [-0.13, 0.05, 0.18], r: 0.05, F: [0, 1, 0] },
};
/** The tiles in a grid of 8 × 4 cells: [column, row, columns, rows]. */
const TILES = {
  head: [0, 0, 4, 2], neck: [4, 0, 1, 1], belly: [5, 0, 1, 1], seat: [6, 0, 1, 1], handL: [7, 0, 1, 1],
  chest: [4, 1, 2, 1], back: [6, 1, 2, 1],
  upperArmL: [0, 2, 1, 1], upperArmR: [1, 2, 1, 1], foreArmL: [2, 2, 1, 1], foreArmR: [3, 2, 1, 1],
  handR: [0, 3, 1, 1], footL: [1, 3, 1, 1], footR: [2, 3, 1, 1],
  thighL: [4, 2, 1, 2], thighR: [5, 2, 1, 2], shinL: [6, 2, 1, 2], shinR: [7, 2, 1, 2],
};
/** The chart per region (the regions' order): { a, d (unit), L, F, S, r, half, tile: [x, y, w, h] in the layer's unit square }. */
export const TR_CHART = TR_REGIONS.map((name) => {
  const X = AXES[name];
  const ab = sub(X.b, X.a), L = len(ab), d = nz(ab);
  const F = nz(sub(X.F, mul(d, dot(X.F, d))));
  const S = cross(d, F);
  const T = TILES[name];
  // (span: the share of the way round the tile covers: the trunk's front and back regions half each, at twice the detail)
  return { name, a: X.a, d, L, F, S, r: X.r, half: !!X.half, span: X.half ? 0.5 : 1, tile: [T[0] / 8, T[1] / 4, T[2] / 8, T[3] / 4] };
});

/** A bind-pose point's place in a region's tile: [u, v] (0..1; u round the axis, its middle at F; v along it, clamped). */
export function chartOf(p, r) {
  const C = TR_CHART[r];
  const q = sub(p, C.a);
  const v = clamp01(dot(q, C.d) / C.L);
  const u = 0.5 + Math.atan2(dot(q, C.S), dot(q, C.F)) / (2 * Math.PI * C.span);
  return [C.span < 1 ? clamp01(u) : u, v];
}
/** The point of a region's cylinder at [u, v] (the bind pose), and the way it faces (n). */
export function chartPoint(r, u, v) {
  const C = TR_CHART[r];
  const th = (u - 0.5) * 2 * Math.PI * C.span;
  const rad = add(mul(C.F, Math.cos(th)), mul(C.S, Math.sin(th)));
  // (the head a dome: its top faces up)
  const n = r === 0 ? nz(add(rad, mul(C.d, (v - 0.45) * 2.2))) : rad;
  const rr = r === 0 ? C.r * Math.sqrt(Math.max(0.12, 1 - Math.max(0, (v - 0.45) / 0.58) ** 2)) : C.r;
  return { p: add(add(C.a, mul(C.d, v * C.L)), mul(rad, rr)), n };
}
/** How far a point is outside a region's capsule (m; < 0 inside), the trunk's halves kept to their own side. */
export function regionDist(p, r) {
  const C = TR_CHART[r];
  const q = sub(p, C.a);
  // (a capped cylinder: the trunk's top is the shoulders, not a dome over the neck)
  const t = dot(q, C.d);
  const off = sub(q, mul(C.d, t));
  const dx = len(off) - C.r, dy = Math.max(-t, t - C.L);
  let d = Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  if (C.half && dot(off, C.F) < -0.03) d += 0.2;
  return d;
}
/** The region a bind-pose point is on (the nearest capsule), but not `not`. */
export function regionAt(p, not = -1) {
  let best = -1, bd = Infinity;
  for (let r = 0; r < NR; r++) {
    if (r === not) continue;
    const d = regionDist(p, r);
    if (d < bd) (bd = d), (best = r);
  }
  return best;
}

/* ---------------- what is on him: hair, glasses (head-local zones, operator/sculpt.js's shapes) ---------------- */
/** The scalp's hairline (operator/sculpt.js: the short hair's edge) at a point of the head's frame: above it, hair. */
export function inHair(h) {
  const th = Math.atan2(h[0], h[2]), hc = Math.cos(th), hs = Math.abs(Math.sin(th));
  const line = 0.068 * Math.max(0, hc) ** 2 + 0.026 * hs * (hc > -0.2 ? 1 : 0) - 0.045 * Math.max(0, -hc) ** 2;
  return h[1] > line - 0.004;
}
/** The beard (the jaw and chin, the upper lip): the face's lower part, in front. */
export const inBeard = (h) => h[2] > 0.03 && h[1] < -0.045 && h[1] > -0.16;
/** A sunglasses lens (operator/sculpt.js: each eye's rounded box on a shell round the face), with its frame. */
export function inLens(h, frame = 0.003) {
  const ax = Math.abs(h[0]);
  const lqx = Math.abs(ax - 0.0345) - 0.0145, lqy = Math.abs(h[1] - 0.0215 + (0.0025 * (ax - 0.0345)) / 0.02) - 0.0075;
  const l2 = Math.hypot(Math.max(lqx, 0), Math.max(lqy, 0)) + Math.min(Math.max(lqx, lqy), 0) - 0.0085;
  return l2 < frame && h[2] > 0.014;
}
/** The glasses' shell (a point of the head's frame inside it, or not): the lenses sit on it. */
const inShell = (h) => (h[0] / 0.087) ** 2 + ((h[1] - 0.022) / 0.098) ** 2 + ((h[2] - 0.0115) / 0.1) ** 2 < 1;

/* ---------------- the layout: per resolution and coverage, shared by every map alike ---------------- */
/**
 * What a figure wears over his skin (the layers' texels): cloth (the regions his clothes cover: indices
 * or names), hair (his scalp's hair), beard, glasses.
 */
export function normalizeCoverage(c = {}) {
  const cloth = [...new Set([].concat(c.cloth ?? []).map((r) => (typeof r === 'number' ? r : RI[r])).filter((r) => r >= 0 && r < NR))].sort((a, b) => a - b);
  return { cloth, hair: c.hair !== false && !!(c.hair ?? true), beard: !!c.beard, glasses: !!c.glasses };
}
const coverageKey = (c) => `${c.cloth.join('.')}|${c.hair ? 1 : 0}${c.beard ? 1 : 0}${c.glasses ? 1 : 0}`;
const LAYOUTS = new Map();
/**
 * A layout: per texel of the map (4 layers × N × N) whether it exists, its region, its place and way
 * (the bind pose), its four neighbours (left, right, down, up: across the tile's seam round the axis),
 * where what runs off it goes (`link`: another texel, maybe of another layer; -1: off him, a drip) and
 * how much of it drips off on the way (`share`).
 */
export function traceLayout(N, coverage) {
  const cov = normalizeCoverage(coverage);
  const key = `${N}|${coverageKey(cov)}`;
  if (LAYOUTS.has(key)) return LAYOUTS.get(key);
  const NN = N * N, T = NN * 4;
  const L = { N, NN, T, nl: 4, base: 0, cov, mask: new Uint8Array(T), reg: new Int8Array(T).fill(-1), P: new Float32Array(NN * 3), Ny: new Float32Array(NN), Nx: new Float32Array(NN), Nz: new Float32Array(NN), nb: new Int32Array(NN * 4).fill(-1), link: new Int32Array(T).fill(-1), share: new Float32Array(T), tex: [] };
  const clothOn = new Uint8Array(NR);
  for (const r of cov.cloth) clothOn[r] = 1;
  // the tiles' texels (the same in every layer)
  for (let r = 0; r < NR; r++) {
    const [tx, ty, tw, th] = TR_CHART[r].tile;
    const x0 = Math.round(tx * N), y0 = Math.round(ty * N), w = Math.round(tw * N), h = Math.round(th * N);
    L.tex.push([x0, y0, w, h]);
    for (let iy = 0; iy < h; iy++) {
      for (let ix = 0; ix < w; ix++) {
        const t = (y0 + iy) * N + x0 + ix;
        const { p, n } = chartPoint(r, (ix + 0.5) / w, (iy + 0.5) / h);
        L.P.set(p, t * 3);
        L.Nx[t] = n[0];
        L.Ny[t] = n[1];
        L.Nz[t] = n[2];
        const wrap = TR_CHART[r].span === 1;
        L.nb[t * 4] = wrap || ix > 0 ? (y0 + iy) * N + x0 + ((ix - 1 + w) % w) : -1;
        L.nb[t * 4 + 1] = wrap || ix < w - 1 ? (y0 + iy) * N + x0 + ((ix + 1) % w) : -1;
        L.nb[t * 4 + 2] = iy > 0 ? t - N : -1;
        L.nb[t * 4 + 3] = iy < h - 1 ? t + N : -1;
        // which layers have it
        const h3 = r === 0 || r === 1 ? toHead(p) : null;
        const hairHere = r === 0 && ((cov.hair && inHair(h3)) || (cov.beard && inBeard(h3)));
        const hardHere = r === 0 && cov.glasses && inLens([h3[0], h3[1], 0.1]);
        L.mask[t] = 1;
        L.reg[t] = r;
        if (clothOn[r] || (r === 1 && clothOn[2] && p[1] < 1.47)) (L.mask[NN + t] = 1), (L.reg[NN + t] = r);
        if (hairHere) (L.mask[2 * NN + t] = 1), (L.reg[2 * NN + t] = r);
        if (hardHere) (L.mask[3 * NN + t] = 1), (L.reg[3 * NN + t] = r);
      }
    }
  }
  // where a run goes: its lowest neighbour in the tile (eight round it), else past the tile's edge into the
  // region below (the chin to the neck, the neck to the chest or back…), else off him; between layers by
  // what is there (skin under a garment's edge runs onto it; the lens's lower rim and the hair's ends drip,
  // half onto the skin under them)
  const texelOf = (p, not) => {
    const r2 = regionAt(p, not);
    if (r2 < 0) return -1;
    const [u, v] = chartOf(p, r2);
    const [x0, y0, w, h] = L.tex[r2];
    return (y0 + Math.min(h - 1, Math.floor(v * h))) * N + x0 + Math.min(w - 1, Math.floor(u * w));
  };
  for (let t = 0; t < NN; t++) {
    const r = L.reg[t];
    if (r < 0) continue;
    const y = L.P[t * 3 + 1];
    let best = -1, by = y - 0.002;
    const [x0, y0, w, h] = L.tex[r];
    const ix = (t % N) - x0, iy = Math.floor(t / N) - y0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const jy = iy + dy;
        if (jy < 0 || jy >= h) continue;
        if (TR_CHART[r].span < 1 && (ix + dx < 0 || ix + dx >= w)) continue;
        const n = (y0 + jy) * N + x0 + ((ix + dx + w) % w);
        // (straight down the tile before round it: on an upright axis all three below are as low)
        const s = L.P[n * 3 + 1] + (dx ? 0.0015 : 0);
        if (s < by) (by = s), (best = n);
      }
    }
    if (best < 0) {
      // (past the tile: a little lower, on whatever region is there)
      const p = [L.P[t * 3], L.P[t * 3 + 1] - 0.03, L.P[t * 3 + 2]];
      const o = texelOf(p, r);
      if (o >= 0 && L.P[o * 3 + 1] < y - 0.005 && regionDist(p, L.reg[o]) < 0.06) best = o;
    }
    for (let k = 0; k < 4; k++) {
      const g = k * NN + t;
      if (!L.mask[g]) continue;
      if (best < 0) {
        L.link[g] = k === 3 || k === 2 ? t : -1; // (off the lens or the hair's ends: onto his skin there, half dripping)
        L.share[g] = k === 3 || k === 2 ? 0.5 : 1;
        if (k === 0 || k === 1) L.link[g] = -1;
        continue;
      }
      if (k === 0) L.link[g] = L.mask[NN + best] && !L.mask[NN + t] ? NN + best : best; // skin onto the garment below
      else if (k === 1) L.link[g] = L.mask[NN + best] ? NN + best : best; // a garment's hem: onto the skin under it
      else if (k === 2) {
        if (L.mask[2 * NN + best]) L.link[g] = 2 * NN + best;
        else (L.link[g] = L.mask[NN + best] ? NN + best : best), (L.share[g] = 0.4); // the hair's ends: half drips
      } else {
        if (L.mask[3 * NN + best]) L.link[g] = 3 * NN + best;
        else (L.link[g] = t), (L.share[g] = 0.5); // the lens's rim: half drips, half onto the cheek
      }
      if (L.link[g] === -1) L.share[g] = 1;
    }
  }
  if (LAYOUTS.size > 24) LAYOUTS.delete(LAYOUTS.keys().next().value);
  LAYOUTS.set(key, L);
  return L;
}

/* ---------------- what is thrown, and what each layer does with it ---------------- */
/**
 * The fluids and dirts: water (how much of it wets), col (sRGB: what it stains), pig (how strongly),
 * visc (how fast it runs: 1 water), mud, sand, aged (sRGB: its colour dried; blood browns), dryS (s to
 * dry: oil never), evap (a share a second gone into the air: fuel), wash (what water takes off).
 */
export const FLUIDS = {
  water: { label: 'Water', water: 1, col: null, pig: 0, visc: 1, wash: 0.6 },
  rain: { label: 'Rain', water: 1, col: null, pig: 0, visc: 1, wash: 0.4, drops: true },
  puddle: { label: 'A puddle stepped in', water: 1, col: [0.36, 0.3, 0.22], pig: 0.12, visc: 1, mud: 0.3, wash: 0.2, low: true },
  mud: { label: 'Mud', water: 0.55, col: [0.32, 0.24, 0.15], pig: 0.25, visc: 0.3, mud: 1, dryS: 200 },
  sand: { label: 'Sand', water: 0, col: null, pig: 0, visc: 0, sand: 1 },
  blood: { label: 'Blood', water: 0.6, col: [0.48, 0.02, 0.03], pig: 1, visc: 0.55, aged: [0.24, 0.07, 0.05], dryS: 90 },
  oil: { label: 'Oil', water: 0.1, col: [0.12, 0.1, 0.05], pig: 0.75, visc: 0.4, dryS: 1e9 },
  fuel: { label: 'Fuel', water: 0.4, col: [0.55, 0.47, 0.25], pig: 0.15, visc: 1.4, evap: 0.08, dryS: 30 },
  wine: { label: 'Wine', water: 0.95, col: [0.42, 0.03, 0.12], pig: 0.8, visc: 1, aged: [0.3, 0.08, 0.14], dryS: 120 },
  paint: { label: 'Paint', water: 0.4, col: [0.85, 0.85, 0.85], pig: 1.3, visc: 0.3, dryS: 60 },
  snow: { label: 'Snow (a snowball, a branch shaken)', water: 0, col: null, pig: 0, visc: 0, snow: 1 },
};
export const FLUID_KEYS = Object.keys(FLUIDS);
const FK = FLUID_KEYS;
/** Per layer: soak (a second), hold (what stays before it runs), run (how fast), dry (a second), spread (along the weave), film (the stain a passing liquid leaves), evap. */
export const LAYER_PROPS = [
  { soak: 0.3, hold: 0.06, run: 7, dry: 1 / 150, spread: 0, film: 0.55, evap: 1 / 40 }, // skin
  { soak: 2.5, hold: 0.3, run: 6, dry: 1 / 700, spread: 0.9, film: 1, evap: 0 }, // cloth
  { soak: 1.4, hold: 0.32, run: 4, dry: 1 / 420, spread: 0.25, film: 0.7, evap: 0 }, // hair
  { soak: 0, hold: 0.05, run: 9, dry: 0, spread: 0, film: 0.12, evap: 1 / 30 }, // hard: glass, metal
];

/* ---------------- a figure's map ---------------- */
let SEED = 1;
// (TraceMap.paint's soft brush: cut at this many σ; the bell's value there, taken off so it falls to 0)
const BELL = 2.5, BELL0 = Math.exp(-0.5 * BELL * BELL);
const rnd = (s) => {
  s.v = (s.v * 16807) % 2147483647;
  return s.v / 2147483647;
};

/**
 * A figure's trace map (N texels a side per layer: TR_QUALITY). new TraceMap(N, coverage)
 *   .throwFluid(o) / .splat(layer, p, o) / .rain(mmh, wind, dt) / .wash(o) / .step(dt) / .clear()
 *   .paint(layer, p, o) / .wipe(texels) / .keepDry(texels, dry)   a stain painted as it is (a face mark's blood), taken off, kept
 *   .encode(out)   into an RGBA8 texture (2N × 4N: left wet, mud, sand, stain; right the stain's colour and dryness)
 *   .regions()     folded per region (the masks' wet and mud; the stain's tint): what it leaves when freed
 *   .read(layer, p) a point's values; .stats() what is on him
 */
export class TraceMap {
  constructor(N = 64, coverage = {}, seed = SEED++) {
    // (a layout made elsewhere: an object's surface, sim/surfaceTrace.js; else a figure's chart by his coverage)
    this.L = coverage?.mask ? coverage : traceLayout(N, coverage);
    const T = this.L.T;
    this.N = N = this.L.N;
    this.Sn = new Float32Array(T); // snow lying on it
    this.Fz = new Float32Array(T); // frizz: hair (and fur) that has dried after a wetting stands up, fluffed
    this.W = new Float32Array(T); // wet (soaked in)
    this.M = new Float32Array(T); // mud
    this.Sd = new Float32Array(T); // sand
    this.F = new Float32Array(T); // liquid on the surface (runs)
    this.St = new Float32Array(T); // the stain's amount
    this.C = new Float32Array(T * 3); // its colour (sRGB)
    this.Ag = new Float32Array(T); // how dry it is (0 fresh .. 1 dry)
    this.Fk = new Uint8Array(T); // the fluid on it (FLUID_KEYS)
    this.on = new Uint8Array(T);
    this.act = [];
    this.dirty = new Uint8Array(T);
    this.dirtyList = [];
    this.drips = [];
    this.dripN = 0; // (drips off him so far)
    this.rows = new Uint8Array(N * ((this.L.nl ?? 4) + 1)); // (the texture's rows encoded since the last upload: rowList)
    this.rowList = [];
    this.acc = 0;
    this.version = 0;
    this.env = { dry: 1 };
    // (a creature's coat: how fast its covering sheds (sim/coatShed.js shedOf: feathers faster than fur; set by
    // sim/coatTrace.js feedCoat); null: as it was)
    this.shed = null;
    this.r = { v: (seed * 7919) % 2147483646 || 1 };
    this.cost = { steps: 0, texels: 0, ms: 0 };
  }

  get coverage() {
    return this.L.cov;
  }
  touch(g) {
    if (!this.on[g]) (this.on[g] = 1), this.act.push(g);
    if (!this.dirty[g]) (this.dirty[g] = 1), this.dirtyList.push(g);
  }
  /** Mix a colour into a texel's stain by weight (its amount so far against the new). */
  mixCol(g, col, w) {
    const s = this.St[g];
    const k = w / (s + w || 1);
    for (let c = 0; c < 3; c++) this.C[g * 3 + c] += (col[c] - this.C[g * 3 + c]) * k;
  }

  /**
   * A splat on one layer at a bind-pose point: fluid (FLUIDS key), amount (~0..1: litres' share on a
   * spot), radius (m), colour (paint), stretch [x, y, z] (a smear along a way), dry (0..1: as dry as that already), grain (0..1: how
   * much each texel's share varies at random, default 0.35; a face mark's drops less: WP-FACEMARKS3). Written into every
   * region's tile the spot reaches (the regions' edges agree whichever the shader reads). → texels written.
   */
  splat(layer, p, o = {}) {
    const fl = FLUIDS[o.fluid] ?? FLUIDS.water;
    const k = Math.max(0, FK.indexOf(o.fluid ?? 'water'));
    const amt = Math.max(0, o.amount ?? 0.5);
    const col = o.colour ?? fl.col;
    const dry = Math.min(1, Math.max(0, o.dry ?? 0));
    const gr = clamp01(o.grain ?? 0.35);
    const n = this.spot(layer, p, Math.max(0.004, o.radius ?? 0.03), (g, d2) => {
      const wgt = (1 - d2) * (1 - gr + gr * rnd(this.r));
      this.deposit(g, fl, k, amt * wgt, col);
      // (a mark painted on a map made after it: as dry as its age says, its liquid gone with it: FEAT-273, operator/hitMarksFig.js)
      if (dry > 0) (this.Ag[g] = Math.max(this.Ag[g], dry)), (this.F[g] *= 1 - dry);
    });
    if (n) this.version++;
    return n;
  }
  /**
   * (FEAT-476 WP-FACEMARKS2) A stain painted as it is, not thrown: at a bind-pose point within radius (m), its amount at the
   * middle stain (0..1, falling off to the edge; a texel already more stained kept), colour (sRGB), how dry (0..1: its gloss
   * and shade in the skin, operator/skinShader.js trStain), a little liquid to run on (flow), the fluid's kind. A face mark's
   * blood (operator/faceMarksFig.js): the streak of a nosebleed as strong as it is, whatever the map's texel. out: the
   * texels' indices pushed (to keep or wipe them). → texels written.
   * (WP-FACEMARKS3) soft (> 0: a soft brush, its fall-off a bell of width soft × radius, never under minTexels texels across
   * each way, so the bilinear-filtered map shows a smooth streak, not its texels' blocks; 0: 1 - d² within radius as before),
   * grain (each texel's share varied at random: 0..1, default 0.15), the liquid a film up to flow (not added up where the
   * streak's spots overlap: it soaks in as a wet sheen rather than running off in texel-wide trails).
   */
  paint(layer, p, o = {}) {
    const fl = FLUIDS[o.fluid] ?? FLUIDS.blood;
    const k = Math.max(0, FK.indexOf(o.fluid ?? 'blood'));
    const col = o.colour ?? fl.col ?? [0.5, 0.5, 0.5];
    const S0 = clamp01(o.stain ?? 0.8), dry = clamp01(o.dry ?? 0), flow = Math.max(0, o.flow ?? 0);
    const soft = Math.max(0, o.soft ?? 0), gr = clamp01(o.grain ?? 0.15), R0 = Math.max(0.002, o.radius ?? 0.005);
    // (the soft brush: a bell (σ = soft × radius, at least minTexels texels) cut at BELL σ, falling to 0 there)
    const rad = soft > 0 ? Math.max(0.001, BELL * soft * R0) : R0, minTex = soft > 0 ? BELL * Math.max(0.25, o.minTexels ?? 0.7) : 0.75;
    const n = this.spot(layer, p, rad, (g, d2) => {
      const w = soft > 0 ? (Math.exp(-0.5 * BELL * BELL * d2) - BELL0) / (1 - BELL0) : 1 - d2;
      const v = S0 * w * (1 - gr + gr * rnd(this.r));
      if (v > this.St[g]) {
        this.mixCol(g, col, v - this.St[g]);
        this.St[g] = v;
        this.Ag[g] = dry;
      }
      if (flow > 0) this.F[g] = Math.max(this.F[g], Math.min(2, flow * w));
      this.Fk[g] = k;
      this.touch(g);
      o.out?.push(g);
    });
    if (n) this.version++;
    return n;
  }
  /** (FEAT-476 WP-FACEMARKS2) Texels' stain and liquid taken off (a face mark's blood painted again: operator/faceMarksFig.js). → how many. */
  wipe(list) {
    let n = 0;
    for (const g of list ?? []) {
      if (!(this.St[g] > 0 || this.F[g] > 0)) continue;
      this.St[g] = this.F[g] = 0;
      this.touch(g);
      n++;
    }
    if (n) this.version++;
    return n;
  }
  /** (FEAT-476 WP-FACEMARKS2) Texels' stain kept as dry as dry (0..1: a face mark's blood at its stage, not the map's own drying). → how many changed. */
  keepDry(list, dry) {
    let n = 0;
    const d = clamp01(dry);
    for (const g of list ?? []) {
      if (!(this.St[g] > 0) || Math.abs(this.Ag[g] - d) < 0.004) continue;
      this.Ag[g] = d;
      this.touch(g);
      n++;
    }
    if (n) this.version++;
    return n;
  }
  /**
   * (splat's, paint's) Each texel of a layer within rad (m) of a bind-pose point, in every region's tile the spot reaches
   * (the regions' edges agree whichever the shader reads; never smaller than a texel: a small map still takes the drop
   * where it fell; minTex: that least radius in texels, default 0.75): fn(g, d2), d2 its distance's square over the
   * radius's (< 1). → texels.
   */
  spot(layer, p, rad, fn, minTex = 0.75) {
    const L = this.L, N = L.N, NN = L.NN;
    let n = 0;
    for (let r = 0; r < NR; r++) {
      if (regionDist(p, r) > rad + 0.025) continue;
      const C = TR_CHART[r];
      const [u0, v0] = chartOf(p, r);
      const [x0, y0, w, h] = L.tex[r];
      const mu = 2 * Math.PI * C.r * C.span, mv = C.L;
      const ru = Math.max(rad, (minTex * mu) / w), rv = Math.max(rad, (minTex * mv) / h);
      const rx = Math.ceil((ru / mu) * w) + 1, ry = Math.ceil((rv / mv) * h) + 1;
      const cx = u0 * w - 0.5, cy = v0 * h - 0.5;
      for (let dy = -ry; dy <= ry; dy++) {
        const iy = Math.round(cy) + dy;
        if (iy < 0 || iy >= h) continue;
        for (let dx = -rx; dx <= rx; dx++) {
          if (rx * 2 + 1 > w && dx > w / 2) continue;
          const ixr = Math.round(cx) + dx;
          if (C.span < 1 && (ixr < 0 || ixr >= w)) continue;
          const ix = ((ixr % w) + w) % w;
          const du = ((ixr - cx) / w) * mu, dv = ((iy - cy) / h) * mv;
          const d2 = (du * du) / (ru * ru) + (dv * dv) / (rv * rv);
          if (d2 >= 1) continue;
          const t = (y0 + iy) * N + x0 + ix, g = layer * NN + t;
          if (!L.mask[g]) continue;
          fn(g, d2);
          n++;
        }
      }
    }
    return n;
  }
  /** What lands on a texel: its liquid, mud, sand; water washes what is there. */
  deposit(g, fl, k, a, col) {
    if (!(a > 0)) return;
    const hold = Math.max(this.W[g] * 1.3, this.M[g], this.F[g] * 3);
    const layer = ((g / this.L.NN) | 0) + (this.L.base | 0);
    if (fl.snow) {
      // snow lies where it lands (step lets it slide off what is steep and melts it into the wet)
      this.Sn[g] = Math.min(1, this.Sn[g] + a * (layer === 3 ? 0.3 : 1));
      this.touch(g);
      return;
    }
    if (fl.sand) {
      // sand sticks to what is wet or muddy; off a dry surface most of it bounces
      // (cloth's weave catches some even dry; skin and glass little)
      this.Sd[g] = Math.min(1, this.Sd[g] + a * ((layer === 1 ? 0.3 : 0.08) + 0.7 * clamp01(hold)));
      this.touch(g);
      return;
    }
    // (hair wet again lies flat: its frizz gone till it dries again)
    if (layer === 2 && fl.water > 0) this.Fz[g] *= 1 - Math.min(1, a * 3);
    if (fl.wash) {
      const wsh = clamp01(a * fl.wash * 1.5);
      this.Sn[g] *= 1 - wsh * 0.5;
      this.M[g] *= 1 - wsh * 0.8;
      this.Sd[g] *= 1 - wsh;
      this.St[g] *= 1 - wsh * (1 - 0.6 * this.Ag[g]);
    }
    if (fl.mud) {
      this.M[g] = Math.min(1, this.M[g] + a * fl.mud);
      this.W[g] = Math.min(1, this.W[g] + a * 0.5);
    }
    if (col && fl.pig > 0) {
      // (the liquid's pigment on the surface: a stain as it soaks or dries)
      const s = a * fl.pig * 0.35;
      this.mixCol(g, col, s);
      this.St[g] = Math.min(1, this.St[g] + s);
      this.Ag[g] *= this.St[g] > 0 ? 1 - s / this.St[g] : 0;
    }
    this.F[g] = Math.min(2, this.F[g] + a * (fl.water > 0 ? 1 : 0.5));
    this.Fk[g] = k;
    this.touch(g);
  }

  /**
   * A throw at him (a glass of wine in the face, a bucket, a splash, a spray), in the bind pose: from
   * (where it comes from), at (where it is aimed), fluid, amount (0..1: a glass ~0.4, a bucket 1),
   * spread (rad: the cone of drops), drops (how many). Each drop goes on until it meets him (his
   * proxy: a capsule a region, his head and the glasses' lenses) and lands on what is there (the lens,
   * his hair, his clothes, his skin). → the hits [{ layer, region, p }].
   */
  throwFluid(o = {}) {
    const from = o.from ?? [0, 1.6, 1], at = o.at ?? [0, 1.6, 0.1];
    const amount = Math.max(0, o.amount ?? 0.4);
    const n = Math.max(1, Math.round(o.drops ?? 10 + amount * 50));
    const spread = o.spread ?? 0.12;
    const d0 = nz(sub(at, from));
    const s1 = nz(cross(d0, Math.abs(d0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), s2 = cross(d0, s1);
    const hits = [];
    for (let i = 0; i < n; i++) {
      // (the drops: most in the throw's middle, fewer out to its cone; the first ones the bulk)
      const a = rnd(this.r) * 2 * Math.PI, rr = spread * Math.sqrt(rnd(this.r)) * (i < n * 0.3 ? 0.35 : 1);
      const d = nz(add(d0, add(mul(s1, Math.cos(a) * rr), mul(s2, Math.sin(a) * rr))));
      const hit = proxyHit(from, d, this.L.cov);
      if (!hit) continue;
      const big = i < n * 0.3;
      const share = (amount / n) * (big ? 2.2 : 0.55) * (0.6 + 0.8 * rnd(this.r));
      const radius = (big ? 0.022 : 0.009) + 0.02 * Math.sqrt(amount) * rnd(this.r);
      this.splat(hit.layer, hit.p, { fluid: o.fluid, amount: Math.min(2, share * 22), radius, colour: o.colour });
      hits.push(hit);
    }
    return hits;
  }

  /** Rain on him for dt s (mm/h; wind [x, z] m/s): drops on what faces up and into the wind, on what is outermost there. */
  rain(mmh, wind = [0, 0], dt = 0.1, open = 1) {
    if (!(mmh > 0) || !(dt > 0) || !(open > 0)) return 0;
    const L = this.L, NN = L.NN;
    let k = mmh * dt * open * 6;
    const wl = Math.hypot(wind[0], wind[1]) || 1;
    const wx = -wind[0] / wl, wz = -wind[1] / wl, ws = Math.min(1, Math.hypot(wind[0], wind[1]) / 8);
    let n = 0;
    while (k > 0) {
      if (k < 1 && rnd(this.r) > k) break;
      k -= 1;
      const t = Math.floor(rnd(this.r) * NN);
      if (L.reg[t] < 0) continue;
      // (a sheet (a sail, a flag) takes it on whichever side faces it: its one map is both sides)
      const up = L.Ny[t], side = L.Nx[t] * wx + L.Nz[t] * wz;
      const face = L.twoSided ? Math.abs(up) * (1 - ws * 0.6) + Math.abs(side) * ws : up * (1 - ws * 0.6) + side * ws;
      if (rnd(this.r) > face) continue;
      const layer = L.mask[3 * NN + t] ? 3 : L.mask[2 * NN + t] ? 2 : L.mask[NN + t] ? 1 : 0;
      this.deposit(layer * NN + t, FLUIDS.rain, FK.indexOf('rain'), 0.12, null);
      n++;
    }
    if (n) this.version++;
    return n;
  }

  /**
   * Snow falling on him for dt s (its water's mm/h, as sim/bodyWeather.js sampleEnv's snow; wind [x, z]
   * m/s): flakes on what faces up most (they fall slowly: the wind slants them more than rain), on what
   * is outermost there (his hair, his hood, his shoulders); step melts it on what is warm (his skin at
   * once, his clothes and hair slowly above freezing) into the wet, and lets it slide off what is steep.
   */
  snow(mmh, wind = [0, 0], dt = 0.1, open = 1) {
    if (!(mmh > 0) || !(dt > 0) || !(open > 0)) return 0;
    const L = this.L, NN = L.NN;
    let k = mmh * dt * open * 6;
    const wl = Math.hypot(wind[0], wind[1]) || 1;
    const wx = -wind[0] / wl, wz = -wind[1] / wl, ws = Math.min(1, Math.hypot(wind[0], wind[1]) / 4);
    const flake = { water: 0, snow: 1, visc: 0, pig: 0 };
    let n = 0;
    while (k > 0) {
      if (k < 1 && rnd(this.r) > k) break;
      k -= 1;
      const t = Math.floor(rnd(this.r) * NN);
      if (L.reg[t] < 0) continue;
      const up = L.Ny[t], side = L.Nx[t] * wx + L.Nz[t] * wz;
      const face = L.twoSided ? Math.abs(up) * (1 - ws * 0.7) + Math.abs(side) * ws * 0.7 : up * (1 - ws * 0.7) + side * ws * 0.7;
      if (rnd(this.r) > face) continue;
      const li = L.mask[3 * NN + t] ? 3 : L.mask[2 * NN + t] ? 2 : L.mask[NN + t] ? 1 : 0;
      this.deposit(li * NN + t, flake, 0, 0.05, null);
      n++;
    }
    if (n) this.version++;
    return n;
  }

  /** Washed (wading, a bucket of water): everything below `below` m (bind pose height; Infinity: all of him), by `k` (0..1). */
  wash({ below = Infinity, k = 0.5 } = {}) {
    const L = this.L, NN = L.NN, nl = L.nl ?? 4, base = L.base | 0;
    for (let t = 0; t < NN; t++) {
      if (L.reg[t] < 0 || this.heightOf(t) > below) continue;
      for (let li = 0; li < nl; li++) {
        const g = li * NN + t;
        if (!L.mask[g]) continue;
        this.M[g] *= 1 - k * 0.9;
        this.Sd[g] *= 1 - k;
        this.Sn[g] *= 1 - k;
        this.St[g] *= 1 - k * (1 - 0.6 * this.Ag[g]);
        if (li + base !== 3) this.W[g] = Math.max(this.W[g], Math.min(1, k * 2));
        if (li + base === 2) this.Fz[g] = 0;
        this.touch(g);
      }
    }
    this.version++;
  }
  /**
   * (FEAT-476) A spot's stain and liquid taken off by k (0..1) within radius (m) of a bind-pose point, on one layer of its
   * region's tile (a face mark's blood faded or wiped: operator/faceMarksFig.js). → the texels changed.
   */
  fade(p, radius = 0.01, k = 1, layer = 0) {
    const L = this.L, NN = L.NN, r = regionAt(p);
    if (r < 0 || !(k > 0)) return 0;
    const [u, v] = chartOf(p, r), q = chartPoint(r, u, v).p, R2 = radius * radius;
    let n = 0;
    for (let t = 0; t < NN; t++) {
      const g = layer * NN + t;
      if (L.reg[g] !== r || !L.mask[g]) continue;
      const dx = L.P[t * 3] - q[0], dy = L.P[t * 3 + 1] - q[1], dz = L.P[t * 3 + 2] - q[2];
      if (dx * dx + dy * dy + dz * dz > R2 || !(this.St[g] > 0 || this.F[g] > 0)) continue;
      this.St[g] *= 1 - k;
      this.F[g] *= 1 - k;
      if (this.St[g] < 1e-3) this.St[g] = 0;
      this.touch(g);
      n++;
    }
    if (n) this.version++;
    return n;
  }
  /** A texel's height (the bind pose's y; an object's surface: along its up). */
  heightOf(t) {
    return this.L.P[t * 3 + 1];
  }

  /**
   * What he wears changed after his map was made (a garment put on or taken off, his glasses, a hood): the
   * layout made again for the new coverage (the same N: a texel is the same place), what is on a layer he
   * still has kept, a layer gone dropped (what was on a garment he took off goes with it), a new one clean.
   * → true when it changed.
   */
  recover(coverage) {
    if (this.L.cov && coverageKey(normalizeCoverage(coverage)) === coverageKey(this.L.cov)) return false;
    if (!this.L.cov) return false;
    const L = traceLayout(this.L.N, coverage);
    const arrs = [this.W, this.M, this.Sd, this.F, this.St, this.Ag, this.Sn, this.Fz];
    for (let g = 0; g < L.T; g++) {
      if (L.mask[g] === this.L.mask[g]) continue;
      for (const a of arrs) a[g] = 0;
      this.C[g * 3] = this.C[g * 3 + 1] = this.C[g * 3 + 2] = 0;
      if (!this.dirty[g]) (this.dirty[g] = 1), this.dirtyList?.push(g);
    }
    this.L = L;
    this.version++;
    return true;
  }

  /** Clean and dry (Reset). */
  clear() {
    // (only what has something on it marked to be written again: a few hundred texels, not the whole map)
    const { W, M, Sd, F, St, Ag, Sn, Fz } = this;
    if (this.dirtyList) {
      for (let g = 0; g < this.L.T; g++) if ((W[g] || M[g] || Sd[g] || F[g] || St[g] || Ag[g] || Sn[g] || Fz[g]) && !this.dirty[g]) (this.dirty[g] = 1), this.dirtyList.push(g);
    }
    for (const a of [this.W, this.M, this.Sd, this.F, this.St, this.C, this.Ag, this.Sn, this.Fz]) a.fill(0);
    this.Fk.fill(0);
    for (const g of this.act) this.on[g] = 0;
    this.act.length = 0;
    this.drips.length = 0;
    // (FEAT-476: a face mark's blood painted again on the clean map: operator/faceMarksFig.js)
    this.faceBlood = null;
    this.version++;
  }

  /**
   * Time passes (dt s): stepped at TR.rate. Per texel with something going on: the liquid soaks in
   * (a garment fast, skin a film), runs down when there is more than the surface holds (to its link:
   * a lower texel, another layer, or off him: a drip), spreads in cloth along the weave, dries (from
   * the edges: a texel with drier neighbours faster), the stain ageing to its dry colour, mud caking
   * and flaking, sand falling off what has dried. → true when it changed.
   */
  step(dt) {
    this.acc += Math.max(0, Math.min(dt, 1));
    const h = 1 / TR.rate;
    if (this.acc < h) return false;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    let changed = false;
    while (this.acc >= h) {
      this.acc -= h;
      if (this.act.length) {
        this.stepOnce(h);
        changed = true;
      }
    }
    if (typeof performance !== 'undefined') this.cost.ms = performance.now() - t0;
    if (changed) this.version++;
    return changed;
  }
  stepOnce(h) {
    const L = this.L, NN = L.NN;
    const { W, M, Sd, F, St, C, Ag, Fk, Sn, Fz } = this;
    const list = this.act;
    this.act = [];
    const dryK = this.env.dry ?? 1;
    // (the air's temperature, °C: snow melts above freezing, on skin at once)
    const airT = this.env.T ?? 10;
    // (its covering's shedding, WP-FEATHERMUD: the drying, the water soaking in, the mud flaking, preening; none: 1, 1, 1, 0, 0)
    const sh = this.shed;
    const shDry = sh ? sh.dry : 1, shSoak = sh ? sh.soak : 1, shFlake = sh ? sh.flake : 1;
    const shPreen = sh ? sh.preen : 0, shStain = sh ? sh.stain : 0;
    const fall = [];
    const base = L.base | 0;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      this.on[g] = 0;
      // (li: the layer's block in this map; layer: what kind of surface it is (an object's sheet is cloth in block 0))
      const li = (g / NN) | 0, t = g - li * NN, layer = li + base;
      const P = LAYER_PROPS[layer];
      const w0 = W[g];
      const fl = FLUIDS[FK[Fk[g]]] ?? FLUIDS.water;
      if (F[g] > 1e-4) {
        // soaking in (a garment, hair; skin a little)
        // (cloth and hair soak it up till they are full: a soaked patch lets the rest run on down in streaks)
        const a = F[g] * Math.min(1, P.soak * h) * (layer === 1 || layer === 2 ? Math.max(0.04, 1 - W[g] * 1.08) : 1);
        F[g] -= a;
        if (layer !== 3) W[g] = Math.min(1, W[g] + a * (0.4 + fl.water * 1.2) * shSoak);
        // the pigment it leaves as it sits or passes: the soaked share, and a film
        if (fl.pig > 0 && fl.col) {
          const s = (a * 0.9 + F[g] * P.film * h * 1.5) * fl.pig;
          if (s > 0) {
            this.mixCol(g, C.subarray ? [C[g * 3], C[g * 3 + 1], C[g * 3 + 2]] : fl.col, 0);
            St[g] = Math.min(1, St[g] + s * (layer === 3 ? 0.4 : 1));
          }
        }
        // running down: what is more than it holds, towards its link (another texel, another layer, off him)
        // (the weave and the skin not even: a texel holds more or less, by its column most (the runs find channels: streaks))
        const tx = t % L.N, ty = (t / L.N) | 0;
        const ir = 0.7 * (((Math.imul(tx * 73856093 + 11, 2654435761) >>> 0) % 1000) / 1000) + 0.3 * (((Math.imul(tx * 73856093 ^ (ty * 19349663), 2654435761) >>> 0) % 1000) / 1000);
        const hold = P.hold * (fl.visc < 0.5 ? 1.6 : 1) * (layer === 1 ? 0.45 + 1.1 * ir : 1);
        // (link -2: nowhere lower to go, a hollow of a sheet or a flat top: it pools there and soaks or dries)
        if (F[g] > hold && fl.visc > 0 && L.link[g] !== -2) {
          const e = (F[g] - hold) * Math.min(1, P.run * fl.visc * h);
          F[g] -= e;
          const to = L.link[g];
          const sh = L.share[g];
          const drip = e * (to < 0 ? 1 : sh);
          if (to >= 0 && e - drip > 0) {
            const b = to;
            const mv = e - drip;
            // (its colour along with it: the run's trail is its colour)
            if (St[g] > 0.01) {
              const c = [C[g * 3], C[g * 3 + 1], C[g * 3 + 2]];
              const s = mv * fl.pig * (layer === 1 ? 0.6 : 0.3);
              this.mixCol(b, c, s);
              St[b] = Math.min(1, St[b] + s);
              Ag[b] *= 0.5;
            }
            F[b] = Math.min(2, F[b] + mv);
            Fk[b] = Fk[g];
            this.touch(b);
          }
          // (a drop falling off him lands on what is below it: off the chin onto the collar and the shirt front, off a
          // lens onto the cheek; from there it runs on)
          if (drip > 0.003 && fall.length < 24) fall.push(t, drip, Fk[g], layer);
          if (drip > 0.002 && this.drips.length < TR.maxDrips) {
            this.drips.push({ p: [L.P[t * 3], L.P[t * 3 + 1], L.P[t * 3 + 2]], layer, a: drip, col: St[g] > 0.02 ? [C[g * 3], C[g * 3 + 1], C[g * 3 + 2]] : fl.col });
            this.dripN++;
          }
        }
        // into the air: off glass and skin (and fuel anywhere)
        const ev = (P.evap + (fl.evap ?? 0)) * h;
        if (ev > 0) {
          const e = F[g] * Math.min(1, ev);
          F[g] -= e;
          if (layer === 3 && fl.pig > 0 && fl.col) St[g] = Math.min(1, St[g] + e * fl.pig * 0.5); // (the bead's film)
          else if (layer === 0) W[g] = Math.min(1, W[g] + e * fl.water * 0.5);
        }
        if (F[g] < 1e-4) F[g] = 0;
      }
      // wicking along the weave (cloth, a little in hair): the water shared with drier neighbours (none made: what one
      // gains the other loses), down most (gravity), across less, up least; the pigment carried with the water's share,
      // some of it left behind (the darker edge a stain dries to). It stops once it is spread thin.
      if (P.spread > 0 && W[g] > 0.32) {
        for (let k = 0; k < 4; k++) {
          const n = L.nb[t * 4 + k];
          if (n < 0) continue;
          const b = li * NN + n;
          if (!L.mask[b]) continue;
          const dW = W[g] - W[b];
          if (dW > 0.05) {
            const m = Math.min(dW * 0.45, dW * P.spread * h * WICK[k]);
            W[b] += m;
            W[g] -= m;
            if (St[g] > 0.02 && Ag[g] < 0.5) {
              const s = St[g] * Math.min(0.5, m / Math.max(0.1, W[g] + m)) * 0.8;
              this.mixCol(b, [C[g * 3], C[g * 3 + 1], C[g * 3 + 2]], s);
              St[b] = Math.min(1, St[b] + s);
              St[g] -= s * 0.6;
            }
            this.touch(b);
          }
        }
      }
      // drying (from the edges: drier neighbours, faster)
      if (W[g] > 0 && layer !== 3) {
        let edge = 0;
        for (let k = 0; k < 4; k++) {
          const n = L.nb[t * 4 + k];
          if (n < 0 || !L.mask[li * NN + n] || W[li * NN + n] < W[g] * 0.6) edge++;
        }
        W[g] = Math.max(0, W[g] - P.dry * dryK * h * (1 + edge * 0.6) * (F[g] > 0.05 ? 0.2 : 1) * shDry);
        if (W[g] < 1e-3) W[g] = 0;
      }
      // the stain drying to its colour (once the liquid is gone)
      if (St[g] > 0.002 && Ag[g] < 1 && F[g] < 0.03 && W[g] < 0.45) {
        const fs = FLUIDS[FK[Fk[g]]];
        Ag[g] = Math.min(1, Ag[g] + h / ((fs?.dryS ?? 90) * (layer === 1 ? 2 : 1)));
      }
      // mud: caked as it dries, flaking off in patches (a texel's cake goes at its own pace: cracks), cloth holding it longer
      if (M[g] > 0 && W[g] < 0.12) {
        const fk = 0.25 + 1.5 * (((Math.imul((t * 2654435761) ^ 0x5bd1e995, 1597334677) >>> 0) % 1000) / 1000);
        M[g] = Math.max(0, M[g] - M[g] * h * fk * (layer === 1 ? 1 / 3600 : 1 / 1800) * shFlake);
        if (M[g] < 2e-3) M[g] = 0;
      }
      // preening (feathers: the mud and the stain lost whatever the wet; fur none)
      if (shPreen > 0 && M[g] > 0) {
        M[g] *= Math.exp(-shPreen * h);
        if (M[g] < 2e-3) M[g] = 0;
      }
      if (shStain > 0 && St[g] > 0) St[g] *= Math.exp(-shStain * h);
      // snow: slides off what is steep, melts into the wet (skin at once, above freezing the rest; glass sheds it)
      if (Sn[g] > 0) {
        const up = L.Ny[t];
        const slide = up < 0.35 ? (0.35 - up) * 2 : 0;
        const melt = layer === 0 ? 1 / 6 : Math.max(0, airT + 1) * (layer === 3 ? 1 / 60 : 1 / 400) + (this.env.sun ?? 0) / 4e5;
        const d = Sn[g] * Math.min(1, (slide + melt) * h);
        Sn[g] -= d;
        if (layer !== 3) W[g] = Math.min(1, W[g] + d * melt / Math.max(1e-6, slide + melt) * 0.8);
        if (Sn[g] < 2e-3) Sn[g] = 0;
      }
      // frizz: hair drying after a wetting fluffs up (the dried share of what was wet), lying down again slowly (an hour)
      if (layer === 2) {
        if (W[g] < w0 && w0 > 0.08 && W[g] < 0.55) Fz[g] = Math.min(1, Fz[g] + (w0 - W[g]) * 2.2);
        else if (Fz[g] > 0) Fz[g] = Math.max(0, Fz[g] - h / 3600);
        if (W[g] > 0.6) Fz[g] *= 0.9;
        if (Fz[g] < 2e-3) Fz[g] = 0;
      }
      // sand: falls off what has dried (mud holds it)
      const holdS = Math.max(W[g] * 1.3, M[g], F[g] * 3);
      if (Sd[g] > 0 && holdS < 0.12) {
        Sd[g] = Math.max(0, Sd[g] - Sd[g] * h * 0.35);
        if (Sd[g] < 2e-3) Sd[g] = 0;
      }
      if (St[g] < 1e-3) St[g] = 0;
      // (still going on: kept in the active list)
      const live = F[g] > 0 || W[g] > 0 || (St[g] > 0 && Ag[g] < 1) || (Sd[g] > 0 && holdS < 0.12) || (M[g] > 0 && W[g] < 0.12) || Sn[g] > 0 || Fz[g] > 0 || (shPreen > 0 && M[g] > 0) || (shStain > 0 && St[g] > 0);
      if (!this.dirty[g]) (this.dirty[g] = 1), this.dirtyList?.push(g);
      if (live && !this.on[g]) (this.on[g] = 1), this.act.push(g);
    }
    for (let i = 0; i < fall.length; i += 4) this.landDrop(fall[i], fall[i + 1], FK[fall[i + 2]]);
    this.cost.steps++;
    this.cost.texels += list.length;
  }
  /** A drop that fell off him at texel t (a, fluid fk): it lands on what is below it there (off the chin onto the collar and the shirt front, off a lens onto the cheek; from there it runs on). */
  landDrop(t, a, fk) {
    const L = this.L;
    // (from just out in front of where it left him, straight down)
    const o = [L.P[t * 3] + L.Nx[t] * 0.012, L.P[t * 3 + 1] - 0.004, L.P[t * 3 + 2] + L.Nz[t] * 0.012];
    const hit = proxyHit(o, [0, -1, 0], L.cov);
    if (hit && hit.p[1] < o[1] - 0.01 && o[1] - hit.p[1] < 0.6) this.splat(hit.layer, hit.p, { fluid: fk, amount: Math.min(1.5, a * 9), radius: 0.008 + Math.min(0.012, a * 0.1) });
  }

  /**
   * Into an RGBA8 texture's data (2N wide, (layers + 1) × N high: the layers bottom up, 5N a figure's): left wet
   * (with the liquid on it), mud, sand, the stain's amount; right the stain's colour (√: more steps in the dark)
   * and how dry. Above the layers one more block, the weather's extras, per texel of the chart: left the snow
   * lying on the outermost layer there and the hair's frizz. Only what changed since the last time. → texels written.
   */
  encode(out) {
    const L = this.L, N = L.N, NN = L.NN, W2 = N * 2, nl = L.nl ?? 4, base = L.base | 0;
    const enc = (g) => {
      const li = (g / NN) | 0, t = g - li * NN, layer = li + base;
      const y = Math.floor(t / N), x = t - y * N;
      const row = li * N + y;
      const a = (row * W2 + x) * 4, b = a + N * 4;
      if (!this.rows[row]) (this.rows[row] = 1), this.rowList.push(row);
      // the extras: the snow (the most of its layers' there) and the frizz (the hair's)
      const xr = nl * N + y, xa = (xr * W2 + x) * 4;
      if (!this.rows[xr]) (this.rows[xr] = 1), this.rowList.push(xr);
      let sn = 0;
      for (let k = 0; k < nl; k++) sn = Math.max(sn, this.Sn[k * NN + t]);
      out[xa] = Math.round(clamp01(sn) * 255);
      out[xa + 1] = Math.round(clamp01(2 - base < nl && base <= 2 ? this.Fz[(2 - base) * NN + t] : 0) * 255);
      const wet = layer === 3 ? Math.min(1, this.F[g] * 4) : Math.min(1, this.W[g] + this.F[g] * 1.5);
      out[a] = Math.round(wet * 255);
      out[a + 1] = Math.round(clamp01(this.M[g]) * 255);
      out[a + 2] = Math.round(clamp01(this.Sd[g]) * 255);
      out[a + 3] = Math.round(clamp01(this.St[g]) * 255);
      out[b] = Math.round(Math.sqrt(clamp01(this.C[g * 3])) * 255);
      out[b + 1] = Math.round(Math.sqrt(clamp01(this.C[g * 3 + 1])) * 255);
      out[b + 2] = Math.round(Math.sqrt(clamp01(this.C[g * 3 + 2])) * 255);
      out[b + 3] = Math.round(clamp01(this.Ag[g]) * 255);
    };
    let n = 0;
    if (!this.dirtyList) {
      for (let g = 0; g < L.T; g++) enc(g), n++;
      this.dirty.fill(0);
      this.dirtyList = [];
      return n;
    }
    for (const g of this.dirtyList) (this.dirty[g] = 0), enc(g), n++;
    this.dirtyList.length = 0;
    return n;
  }

  /** A point's values on a layer (bind pose; its region by the nearest capsule, or given). */
  read(layer, p, r = regionAt(p)) {
    const L = this.L;
    const [u, v] = chartOf(p, r);
    const [x0, y0, w, h] = L.tex[r];
    const t = (y0 + Math.min(h - 1, Math.floor(v * h))) * L.N + x0 + Math.min(w - 1, Math.floor(u * w));
    const g = layer * L.NN + t;
    return { on: !!L.mask[g], wet: this.W[g], flow: this.F[g], mud: this.M[g], sand: this.Sd[g], stain: this.St[g], col: [this.C[g * 3], this.C[g * 3 + 1], this.C[g * 3 + 2]], dry: this.Ag[g], y: L.P[t * 3 + 1] };
  }

  /**
   * Per region (the masks' order), its layers folded: wet, mud (the tile's mean over what has it, by
   * its share covered), the stain's tint (sRGB and amount). What is left on the masks when the map
   * is freed (the figure going off), and the middle distance's tint.
   */
  regions() {
    const L = this.L, N = L.N, NN = L.NN;
    const m = new Float32Array(NR * 4), stain = new Float32Array(NR * 4);
    for (let r = 0; r < NR; r++) {
      const [x0, y0, w, h] = L.tex[r];
      let wet = 0, mud = 0, st = 0, cr = 0, cg = 0, cb = 0, n = 0;
      for (let iy = 0; iy < h; iy++) {
        for (let ix = 0; ix < w; ix++) {
          const t = (y0 + iy) * N + x0 + ix;
          // (the outermost layer there: what is seen)
          const layer = L.mask[NN + t] ? 1 : L.mask[2 * NN + t] ? 2 : 0;
          const g = layer * NN + t;
          wet += Math.min(1, this.W[g] + this.F[g]);
          mud += this.M[g];
          const s = this.St[g];
          if (s > 0) (st += s), (cr += this.C[g * 3] * s), (cg += this.C[g * 3 + 1] * s), (cb += this.C[g * 3 + 2] * s);
          n++;
        }
      }
      // (the half a trunk region shows is its own: its mean over that half)
      const k = TR_CHART[r].half ? 2 : 1;
      m[r * 4] = Math.min(1, (wet / n) * k * 1.5);
      m[r * 4 + 1] = Math.min(1, (mud / n) * k * 1.5);
      if (st > 0) {
        stain[r * 4] = cr / st;
        stain[r * 4 + 1] = cg / st;
        stain[r * 4 + 2] = cb / st;
        stain[r * 4 + 3] = Math.min(1, (st / n) * k * 1.5);
      }
    }
    return { m, stain };
  }

  /** What is on him: texels wet, muddy, sandy, stained, the liquid's, per layer; the active ones; drips so far. */
  stats() {
    const L = this.L, NN = L.NN;
    const out = TR_LAYERS.map((name) => ({ layer: name, wet: 0, mud: 0, sand: 0, stain: 0, flow: 0 }));
    for (let g = 0; g < L.T; g++) {
      if (!L.mask[g]) continue;
      const o = out[(g / NN) | 0];
      if (this.W[g] > 0.05) o.wet++;
      if (this.M[g] > 0.05) o.mud++;
      if (this.Sd[g] > 0.05) o.sand++;
      if (this.St[g] > 0.05) o.stain++;
      if (this.F[g] > 0.02) o.flow++;
    }
    return { N: L.N, layers: out, active: this.act.length, drips: this.dripN };
  }
}

/* ---------------- his proxy: where a drop meets him ---------------- */
/**
 * A drop from o along d (unit) in the bind pose: the first of his capsules (a region's), his head
 * (an ellipsoid) or his glasses' lenses it meets, and the layer it lands on there (the lens, his hair
 * or beard, his clothes, his skin). → { p, region, layer } or null.
 */
export function proxyHit(o, d, coverage = {}) {
  const cov = coverage.cloth instanceof Array && typeof coverage.cloth[0] !== 'string' ? coverage : normalizeCoverage(coverage);
  let best = Infinity;
  for (let r = 1; r < NR; r++) {
    // (the ray's nearest pass by the axis: march only round it)
    const C = TR_CHART[r];
    const t = rayCapsule(o, d, C.a, add(C.a, mul(C.d, C.L)), C.r);
    if (t < best && (!C.half || dot(sub(add(o, mul(d, t)), C.a), C.F) > -0.04)) best = t;
  }
  // the head: an ellipsoid in its frame (the face to the jaw, the skull)
  const oh = toHead(o), dh = [dot(d, HF.x), dot(d, HF.y), dot(d, HF.z)];
  const th = rayEllipsoid(oh, dh, [0, -0.012, 0.004], [0.083, 0.128, 0.104]);
  let layer = -1, head = false;
  if (th < best) (best = th), (head = true);
  // the glasses: the lenses on their shell, in front of the face
  if (cov.glasses) {
    const tg = rayEllipsoid(oh, dh, [0, 0.022, 0.0115], [0.087, 0.098, 0.1]);
    if (tg < best + 0.03 && Number.isFinite(tg)) {
      const hp = add(oh, mul(dh, tg));
      if (inLens(hp, 0.002)) (best = tg), (layer = 3);
    }
  }
  if (!Number.isFinite(best)) return null;
  const p = add(o, mul(d, best));
  let region;
  if (layer === 3 || head) {
    region = 0;
    if (layer < 0) {
      const h = toHead(p);
      if (h[1] < -0.09 && h[2] < 0.04) region = 1;
      layer = (cov.hair && inHair(h)) || (cov.beard && inBeard(h)) ? 2 : 0;
    }
  } else {
    region = regionAt(p);
    layer = cov.cloth.includes(region) || (region === 1 && cov.cloth.includes(2) && p[1] < 1.47) ? 1 : 0;
  }
  return { p, region, layer };
}
/** A ray into a capped cylinder (a → b, radius r): the distance along it, or Infinity. */
function rayCapsule(o, d, a, b, r) {
  const ab = sub(b, a), L = len(ab), ax = mul(ab, 1 / L);
  const q = sub(o, a);
  const qa = dot(q, ax), da = dot(d, ax);
  const qp = sub(q, mul(ax, qa)), dp = sub(d, mul(ax, da));
  let best = Infinity;
  const A = dot(dp, dp), B = 2 * dot(qp, dp), Cc = dot(qp, qp) - r * r;
  const disc = B * B - 4 * A * Cc;
  if (A > 1e-9 && disc >= 0) {
    const t = (-B - Math.sqrt(disc)) / (2 * A);
    const y = qa + da * t;
    if (t > 0 && y >= 0 && y <= L) best = t;
  }
  // (its ends)
  if (Math.abs(da) > 1e-9) {
    for (const y of [0, L]) {
      const t = (y - qa) / da;
      if (t > 0 && t < best) {
        const pp = add(qp, mul(dp, t));
        if (dot(pp, pp) <= r * r) best = t;
      }
    }
  }
  return best;
}
function rayEllipsoid(o, d, c, R) {
  const q = [(o[0] - c[0]) / R[0], (o[1] - c[1]) / R[1], (o[2] - c[2]) / R[2]];
  const e = [d[0] / R[0], d[1] / R[1], d[2] / R[2]];
  const A = dot(e, e), B = 2 * dot(q, e), Cc = dot(q, q) - 1;
  const disc = B * B - 4 * A * Cc;
  if (disc < 0) return Infinity;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t > 0 ? t : Infinity;
}

/* ---------------- by the LOD ---------------- */
/**
 * The quality's maps (render/quality.js tier → the maps' size, the near distance, how many near figures
 * have one); lowest none.
 */
export const TR_QUALITY = {
  ultra: { N: 128, near: 12, max: 8, mid: 40 },
  high: { N: 128, near: 8, max: 6, mid: 30 },
  medium: { N: 64, near: 5, max: 3, mid: 23 },
  low: { N: 32, near: 3, max: 2, mid: 18 },
  lowest: { N: 0, near: 0, max: 0, mid: 14 },
};
/**
 * The tier of each figure by its distance to the camera (m): 2 near (a map: the nearest `max` within
 * `near`), 1 middle (the masks, a stain as a region's tint), 0 far (nothing new). always: indices
 * that are near whatever (the Rig's figure, a close-up). → Int8Array.
 */
export function traceTiers(dists, q = TR_QUALITY.high, always = []) {
  const n = dists.length;
  const out = new Int8Array(n);
  const order = [];
  for (let i = 0; i < n; i++) {
    out[i] = dists[i] <= q.mid ? 1 : 0;
    if (q.N > 0 && dists[i] <= q.near) order.push(i);
  }
  order.sort((a, b) => dists[a] - dists[b]);
  let k = 0;
  for (const i of always) if (q.N > 0 && out[i] !== 2) (out[i] = 2), k++;
  for (const i of order) {
    if (k >= q.max) break;
    if (out[i] === 2) continue;
    out[i] = 2;
    k++;
  }
  return out;
}

/* ---------------- the replayable throws (public/examples/scenes: a scene's splats; the Splat tool's presets) ---------------- */
/** A throw's presets (the Splat tool's list, the examples): fluid, amount, spread, from and at in the bind pose. */
export const THROWS = {
  wineInFace: { label: 'A glass of wine in the face', fluid: 'wine', amount: 0.45, spread: 0.17, from: [0.404, 1.707, 0.813], at: [0.041, 1.669, 0.1] }, // (square to his face: the head's frame turns in the bind pose)
  mudFall: { label: 'Fallen in the mud (his right side)', fluid: 'mud', amount: 0.9, spread: 0.5, from: [-0.9, 0.7, 0.1], at: [-0.1, 0.75, 0] },
  bloodSpatter: { label: 'Blood spatter across the chest', fluid: 'blood', amount: 0.35, spread: 0.25, from: [0.4, 1.4, 0.8], at: [0, 1.3, 0.1] },
  bucket: { label: 'A bucket of water over the head', fluid: 'water', amount: 1, spread: 0.35, from: [0, 2.6, 0.2], at: [0, 1.6, 0] },
  sandKick: { label: 'Sand kicked up the legs', fluid: 'sand', amount: 0.8, spread: 0.6, from: [0, 0.2, 0.9], at: [0, 0.45, 0.05] },
  puddleStep: { label: 'A puddle stepped in', fluid: 'puddle', amount: 0.6, spread: 0.6, from: [0, -0.3, 0.6], at: [0.05, 0.25, 0.05] },
};

/**
 * What is on him, in words (the Splat tool's readout, the assistant's splat): how wet; per region what
 * stain, mud or sand there is (the most first); the liquid still running; drips so far.
 */
export function splatReadout(map) {
  const L = map.L, NN = L.NN;
  const per = TR_REGIONS.map(() => ({ wet: 0, mud: 0, sand: 0, st: 0, c: [0, 0, 0], n: 0, flow: 0 }));
  let wet = 0, n = 0, glass = 0;
  for (let g = 0; g < L.T; g++) {
    if (!L.mask[g]) continue;
    const layer = (g / NN) | 0, t = g - layer * NN, R = per[L.reg[g]];
    if (layer === 3) {
      glass += map.F[g] + map.St[g];
      continue;
    }
    const w = Math.min(1, map.W[g] + map.F[g]);
    if (layer !== 2) (wet += w), n++;
    R.n++;
    R.wet += w;
    R.mud += map.M[g];
    R.sand += map.Sd[g];
    R.flow += map.F[g];
    if (map.St[g] > 0.03) {
      R.st += map.St[g];
      for (let c = 0; c < 3; c++) R.c[c] += map.C[g * 3 + c] * map.St[g];
    }
    void t;
  }
  const colour = (c) => {
    const [r, g, b] = c;
    if (r > g * 2.5 && r > b * 1.4) return r < 0.3 ? 'dark red' : 'red';
    if (r > 0.6 && g > 0.6 && b > 0.6) return 'pale';
    if (r > b && g > b * 1.3) return r + g < 0.5 ? 'dark brown' : 'brown';
    return 'dark';
  };
  const parts = [];
  per.forEach((R, r) => {
    if (!R.n) return;
    const bits = [];
    if (R.st > 0.5) bits.push(`${colour(R.c.map((x) => x / R.st))} stain`);
    if (R.mud / R.n > 0.02) bits.push('mud');
    if (R.sand / R.n > 0.02) bits.push('sand');
    if (R.wet / R.n > 0.05) bits.push(`wet ${Math.round((100 * R.wet) / R.n)} %`);
    if (R.flow > 0.2) bits.push('running');
    if (bits.length) parts.push({ k: R.st + R.mud + R.sand + R.wet, s: `${TR_REGIONS[r]}: ${bits.join(', ')}` });
  });
  parts.sort((a, b) => b.k - a.k);
  const head = `${Math.round((100 * wet) / Math.max(1, n))} % wet over all`;
  const gl = glass > 0.05 ? '; on his glasses: beads and a film' : '';
  return parts.length || gl ? `${head}${gl}; ${parts.slice(0, 6).map((p) => p.s).join('; ')}${parts.length > 6 ? '…' : ''}; ${map.drips.length} drips` : 'Clean and dry.';
}

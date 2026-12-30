import HAIR from '../files/rules/bodyHair.json' with { type: 'json' };
import { SC } from './sculpt.js';
import { TR_CHART, TR_REGIONS } from '../sim/traceMap.js';
import { HAIR_MASK, zoneMask, hasZoneMask, zoneMaskKey, RefMask } from '../sim/hairMask.js';
import { bhDensityAt, bhHandAt } from './bodyHairCards.js';

/**
 * The body hair's chart texture (WP-HAIRZONE4, FEAT-420: stage 4 of docs/plans/history/hair-growth-brushes.md; docs/engine/people/
 * body.md "Body hair where it is painted"): where the short body hair grows, how long and which way it lies, baked into one
 * small RGBA8 texture laid out as the trace map's chart (sim/traceMap.js TR_CHART: each weather region a tile, unwrapped round
 * its axis in the bind pose), so the skin's shader finds a point's texel by the chart's own lookup (render/bodySkin.js bhUV,
 * render/tslBody.js bhChartUV) and the cards (operator/bodyHairCards.js) the same texel on the CPU (`sampleChart`). Pure (no
 * three.js, no DOM): operator/bodyHairMaskFig.js makes the textures and puts them on a figure. Numbers: src/files/rules/
 * bodyHair.json `mask`.
 *
 *  - **A texel's point** (`chartPoints`): its region's axis at v, turned to u round it; on the tiles whose look needs the
 *    skin's own place (the trunk's: the chest's band and the belly's line by |x|, the armpits by their distance; the upper
 *    arms' armpits) found on the bare body's field (operator/sculpt.js skinDepth) along that ray, the neighbour's distance
 *    its start; the other tiles the region's cylinder (their look goes by t along the limb alone; the hands' too: the bare
 *    body's field has no hands, sculpt.js keeps them apart, and their look is bhHand's in the shader, R 1).
 *    Each tile's part and t (the trunk 0; the arms 1, t = v on the upper arm, 1 + v on the forearm; the legs 2: the thigh, the
 *    shin and the foot each its own share). Worked out once (a few tenths of a second), shared by every bake.
 *  - **The default** (`defaultChart`): R the formulas of render/bodySkin.js as they were (operator/bodyHairCards.js
 *    bhDensityAt at amounts 1, the armpits left out) at each texel's point, G the armpits' patch (where the formulas had it:
 *    the trunk, the upper arm's first 0.4), B 128 (the length as now), A 128 (no turn); the hands' tiles R 255 (the shader
 *    keeps bhHand: the backs of the hands × R). One for every figure with nothing painted.
 *  - **Painted** (`bakeChart(zones)`): the groom's body zones (sim/hairMask.js, the bind frame): a built-in zone's mask its
 *    delta over the default (armpits: G, the rest: R), a zone of the user's own (base body) its mask × its density, the most
 *    of it and the default; each sampled along the texel's ray (mask.reach: a fat or thin man's skin is off the default
 *    body's), the value of most weight kept. A built-in zone's `len` and `turn` on its regions' tiles (mask.zones; body: all;
 *    armpits: where G is over pitLeast), an own zone's where it is painted (by its weight).
 *  - **Looked up** (`chartRegion`, `sampleChart`): the region the shader reads at a point (the trunk's by height and side, so
 *    every trunk point falls inside its own tile; the rest by skinShader.js wxRegion), the texel bilinear as the GPU reads it.
 *
 *   BHM                              the rules (bodyHair.json mask)
 *   BHM_W, BHM_H                     the texture's size (256 × 128)
 *   chartPoints()                    → { P (Float32Array, 3 a texel), D (its ray), reg (Int8Array: its region, −1 none), rg, t }
 *   texelOf(r, u, v)                 → the texel's index of region r at [u, v] (its tile, clamped)
 *   defaultChart()                   → Uint8Array (W × H × 4): nothing painted (shared; do not change it)
 *   bodyZones(zones)                 → the body's zones of a groom's ([name, zone] pairs) or []
 *   bodyZonesKey(zones)              → '' when none would change the chart, else what the bake is made from
 *   bakeChart(zones)                 → Uint8Array: the default with the body zones painted over it (the default itself when none)
 *   chartRegion(p, rg, t)            → the region index the shader reads at bind-pose point p (part rg, along t)
 *   chartUV(p, r)                    → [u, v] in the texture (render/bodySkin.js bhUV)
 *   sampleChart(data, p, rg, t)      → [R, G, B, A] 0..1 bilinear at p (the cards)
 *   chartDensity(data, p, rg, t, uvY, BH, BH2) → { d, pit, len (× the region's), turn (rad) }: the paint's density as the shader works it
 */
export const BHM = HAIR.mask;
export const BHM_W = BHM.size[0];
export const BHM_H = BHM.size[1];

const RI = Object.fromEntries(TR_REGIONS.map((r, i) => [r, i]));
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
/** (the tiles whose look needs the skin's own place: the trunk's, the upper arms'; not the hands: skinDepth has none) */
const ON_SKIN = new Set(['neck', 'chest', 'belly', 'back', 'seat', 'upperArmL', 'upperArmR']);
const TRUNK = new Set(['neck', 'chest', 'belly', 'back', 'seat']);
/** A region's tile in texels: [x0, y0, w, h]. */
const tileOf = (r) => {
  const T = TR_CHART[r].tile;
  return [Math.round(T[0] * BHM_W), Math.round(T[1] * BHM_H), Math.round(T[2] * BHM_W), Math.round(T[3] * BHM_H)];
};
/** Each region's part and t at v along its axis (null: no body hair's look: the head). */
function partOf(name, v) {
  if (TRUNK.has(name)) return [0, 0];
  if (name.startsWith('upperArm')) return [1, v];
  if (name.startsWith('foreArm')) return [1, 1 + v];
  if (name.startsWith('thigh')) return [2, Math.min(v, 0.999)];
  if (name.startsWith('shin')) return [2, 1 + 0.849 * v];
  if (name.startsWith('foot')) return [2, 1.9];
  if (name.startsWith('hand')) return [4, 0];
  return null;
}

/**
 * The distance along the ray o + d s (s ≥ 0) where the bare body's skin is (sculpt.js skinDepth: > 0 outside), from s0: stepped
 * in or out by the field (at least march.step) to the crossing, then one secant. s0 when there is none within march.max.
 */
function skinAlong(o, d, s0) {
  const M = BHM.march;
  const F = (s) => SC.skinDepth(o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s);
  let s = s0, f = F(s);
  let a = null, fa = 0, b = null, fb = 0;
  for (let k = 0; k < M.tries; k++) {
    if (f > 0) {
      (b = s), (fb = f);
      if (a !== null) break;
      s = Math.max(0, s - Math.max(f, M.step));
    } else {
      (a = s), (fa = f);
      if (b !== null) break;
      s = Math.min(M.max, s + Math.max(-f, M.step));
    }
    if (a !== null && b !== null) break;
    f = F(s);
    if ((s <= 0 && f > 0) || (s >= M.max && f < 0)) return s0;
  }
  if (a === null || b === null) return s0;
  return a + ((b - a) * -fa) / (fb - fa || 1e-9);
}

let PTS = null;
/** Every texel's point on the default bare body (bind pose), its ray, region, part and t: worked out once. */
export function chartPoints() {
  if (PTS) return PTS;
  const n = BHM_W * BHM_H;
  const P = new Float32Array(n * 3), D = new Float32Array(n * 3), reg = new Int8Array(n).fill(-1), rg = new Float32Array(n), t = new Float32Array(n);
  for (let r = 0; r < TR_CHART.length; r++) {
    const C = TR_CHART[r], name = C.name;
    if (!partOf(name, 0)) continue;
    const [x0, y0, tw, th] = tileOf(r), onSkin = ON_SKIN.has(name);
    for (let j = 0; j < th; j++) {
      const v = (j + 0.5) / th;
      const o = [0, 1, 2].map((k) => C.a[k] + C.d[k] * v * C.L);
      const [g, tv] = partOf(name, v);
      let s = C.r;
      for (let i = 0; i < tw; i++) {
        const u = (i + 0.5) / tw, th0 = (u - 0.5) * 2 * Math.PI * C.span;
        const d = [0, 1, 2].map((k) => C.F[k] * Math.cos(th0) + C.S[k] * Math.sin(th0));
        // (the neighbour's distance the start: the same skin followed round; each row's first from the cylinder)
        s = onSkin ? skinAlong(o, d, i ? s : C.r) : C.r;
        const e = (y0 + j) * BHM_W + x0 + i;
        for (let k = 0; k < 3; k++) (P[e * 3 + k] = o[k] + d[k] * s), (D[e * 3 + k] = d[k]);
        reg[e] = r;
        rg[e] = g;
        t[e] = tv;
      }
    }
  }
  PTS = { P, D, reg, rg, t };
  return PTS;
}
/** The texel's index of region r at [u, v] (0..1 in its tile, clamped to it). */
export function texelOf(r, u, v) {
  const [x0, y0, tw, th] = tileOf(r);
  const i = Math.min(tw - 1, Math.max(0, Math.floor(u * tw))), j = Math.min(th - 1, Math.max(0, Math.floor(v * th)));
  return (y0 + j) * BHM_W + x0 + i;
}

const ONES = [1, 1, 0, 1], ONES2 = [1, 1, 0, 0], PIT = [0, 0, 1, 0], NONE2 = [0, 0, 0, 0];
let DEF = null, DEFF = null;
/** The default's R and G as floats (0..1) a texel (the painted bakes start from them, not from the bytes). */
function defaultFloats() {
  if (DEFF) return DEFF;
  const { P, reg, rg, t } = chartPoints(), n = BHM_W * BHM_H;
  const R = new Float32Array(n), G = new Float32Array(n);
  for (let e = 0; e < n; e++) {
    if (reg[e] < 0) continue;
    const p = [P[e * 3], P[e * 3 + 1], P[e * 3 + 2]], g = rg[e], tv = t[e];
    // (the hands: the shader keeps bhHand, × R)
    if (g > 3.5) {
      R[e] = 1;
      continue;
    }
    R[e] = bhDensityAt(p, g, tv, 0, ONES, ONES2).d;
    // (the armpits' patch where the formulas had it: the trunk, the upper arm's first 0.4)
    G[e] = g < 0.5 || (g < 1.5 && tv < 0.4) ? bhDensityAt(p, g, tv, 0, PIT, NONE2).pit : 0;
  }
  DEFF = { R, G };
  return DEFF;
}
const byte = (x) => Math.round(clamp(x) * 255);
/** The chart with nothing painted (shared by every figure: never written to). */
export function defaultChart() {
  if (DEF) return DEF;
  const { R, G } = defaultFloats(), n = BHM_W * BHM_H;
  const out = new Uint8Array(n * 4);
  for (let e = 0; e < n; e++) out.set([byte(R[e]), byte(G[e]), 128, 128], e * 4);
  DEF = out;
  return DEF;
}

/** The body's zones of a groom's zones: [[name, zone], …] (base body: the built-in body zones and the user's own). */
export function bodyZones(zones) {
  if (!zones || typeof zones !== 'object') return [];
  return Object.entries(zones).filter(([name, z]) => (HAIR_MASK.builtIn[name] ?? z?.base) === 'body');
}
/** What a figure's chart is baked from: '' when no body zone would change it (no mask, no length, no turn). */
export function bodyZonesKey(zones) {
  // (WP-CROWDHAIR: a preset's reference by its preset, amount and changes: the same for everyone who has it, so his chart is shared)
  const Z = bodyZones(zones).filter(([, z]) => hasZoneMask(z) || Number.isFinite(z?.len) || Number.isFinite(z?.turn));
  return Z.length ? JSON.stringify(Z.map(([k, z]) => [k, zoneMaskKey(z), z.len ?? null, z.turn ?? null, z.dens ?? null, z.h ?? null])) : '';
}
/** A mask's box (its cells' centres, ± a cell), kept with it. */
const BOXES = new WeakMap();
function boxOf(M) {
  // (WP-CROWDHAIR: a reference with no changes of his own: its preset's box, the shared mask not made whole)
  if (M instanceof RefMask && !M.own) return boxOf(M.base);
  let b = BOXES.get(M);
  if (!b) {
    b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const [x, y, z] of M.entries()) {
      (b[0] = Math.min(b[0], x - M.h)), (b[1] = Math.min(b[1], y - M.h)), (b[2] = Math.min(b[2], z - M.h));
      (b[3] = Math.max(b[3], x + M.h)), (b[4] = Math.max(b[4], y + M.h)), (b[5] = Math.max(b[5], z + M.h));
    }
    BOXES.set(M, b);
  }
  return b;
}
/** The mask at a texel: sampled along its ray (mask.reach, every mask.step), the value of most weight. 0 outside its box. */
function maskAlong(M, B, p, d) {
  const [r0, r1] = BHM.reach, pad = Math.max(-r0, r1);
  if (p[0] < B[0] - pad || p[1] < B[1] - pad || p[2] < B[2] - pad || p[0] > B[3] + pad || p[1] > B[4] + pad || p[2] > B[5] + pad) return 0;
  let best = 0;
  for (let s = r0; s <= r1 + 1e-9; s += BHM.step) {
    const m = M.sample([p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s]);
    if (Math.abs(m) > Math.abs(best)) best = m;
  }
  return best;
}
const LEN_MAX = 255 / 128;
/**
 * The chart for a groom's zones: the default with the body zones' paint over it, their lengths and turns. → Uint8Array
 * (the shared default itself when nothing would change it: bodyZonesKey '').
 */
export function bakeChart(zones) {
  const Z = bodyZones(zones);
  if (!bodyZonesKey(zones)) return defaultChart();
  const { P, D, reg } = chartPoints(), { R: R0, G: G0 } = defaultFloats(), n = BHM_W * BHM_H;
  const out = new Uint8Array(defaultChart());
  // (a built-in zone's length and turn on its tiles; body: every tile, under the others)
  const tileZ = new Array(TR_CHART.length).fill(null).map(() => ({ len: 1, turn: 0 }));
  const setOn = (names, z) => {
    for (const nm of names) {
      const T = tileZ[RI[nm]];
      if (Number.isFinite(z.len)) T.len = z.len / BHM.lenRef;
      if (Number.isFinite(z.turn)) T.turn = z.turn;
    }
  };
  const byName = Object.fromEntries(Z);
  if (byName.body) setOn(TR_REGIONS.filter((r) => partOf(r, 0)), byName.body);
  for (const [k, names] of Object.entries(BHM.zones)) if (byName[k]) setOn(names, byName[k]);
  const pitZ = byName.armpits ?? null;
  const masks = [];
  for (const [name, z] of Z) {
    const M = zoneMask(z, 'bind');
    if (!M || M.empty) continue;
    const own = !HAIR_MASK.builtIn[name];
    masks.push({ M, B: boxOf(M), own, pit: name === 'armpits', z, dens: own ? clamp(z.dens ?? HAIR_MASK.bases.body.props.dens) : 1 });
  }
  for (let e = 0; e < n; e++) {
    const r = reg[e];
    if (r < 0) continue;
    const p = [P[e * 3], P[e * 3 + 1], P[e * 3 + 2]], d = [D[e * 3], D[e * 3 + 1], D[e * 3 + 2]];
    let dR = 0, dG = 0, own = 0;
    let len = tileZ[r].len, turn = tileZ[r].turn;
    // (the armpits' own length and turn where their patch is)
    if (pitZ && G0[e] > BHM.pitLeast) {
      if (Number.isFinite(pitZ.len)) len = pitZ.len / BHM.lenRef;
      if (Number.isFinite(pitZ.turn)) turn = pitZ.turn;
    }
    for (const K of masks) {
      const m = maskAlong(K.M, K.B, p, d);
      if (!m) continue;
      if (!K.own) {
        if (K.pit) dG += m;
        else dR += m;
        continue;
      }
      // (a zone of his own: no default, its mask × its density; its length and turn by how much of it is here)
      const w = clamp(m);
      if (!w) continue;
      own = Math.max(own, w * K.dens);
      if (Number.isFinite(K.z.len)) len += (K.z.len / BHM.lenRef - len) * w;
      if (Number.isFinite(K.z.turn)) turn += (K.z.turn - turn) * w;
    }
    const R = Math.max(clamp(R0[e] + dR), own), G = clamp(G0[e] + dG);
    out[e * 4] = byte(R);
    out[e * 4 + 1] = byte(G);
    out[e * 4 + 2] = Math.round(clamp(len, 0, LEN_MAX) * 128);
    out[e * 4 + 3] = Math.round(clamp(128 + clamp(turn, -1, 1) * 127, 0, 255));
  }
  return out;
}

/* ---------- the lookup (as the shaders do it) ---------- */
/**
 * The region the shaders read the chart at (render/bodySkin.js bhDensity's j): the trunk (part 0) by its height and side, so
 * every trunk point is inside its own tile (the neck above 1.42 m, the chest or the back down to 1.17 m, the belly or the
 * back to 0.97 m, the belly or the seat below); the rest operator/skinShader.js wxRegion's.
 */
export function chartRegion(p, rg, t) {
  const sx = p[0] < 0 ? 1 : 0, back = p[2] < -0.02;
  if (rg < 0.5) return p[1] > 1.42 ? 1 : p[1] < 0.97 ? (back ? 5 : 3) : p[1] > 1.17 ? (back ? 4 : 2) : back ? 4 : 3;
  if (rg < 1.5) return t < 1 ? 6 + sx : t < 2 ? 8 + sx : 10 + sx;
  if (rg < 2.5) return t < 0 ? 5 : t < 1 ? 12 + sx : t < 1.85 ? 14 + sx : 16 + sx;
  if (rg < 3.5) return p[1] < 1.53 ? 1 : 0;
  if (rg < 4.5) return 10 + sx;
  return 3;
}
/** A point's place in the texture (render/bodySkin.js bhUV): region r's tile at the point's [u, v], kept half a texel inside it. */
export function chartUV(p, r) {
  const C = TR_CHART[r];
  const q = [p[0] - C.a[0], p[1] - C.a[1], p[2] - C.a[2]];
  const dot = (a) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
  const n = [C.tile[2] * BHM_W, C.tile[3] * BHM_H];
  const u = clamp(0.5 + Math.atan2(dot(C.S), dot(C.F)) / (2 * Math.PI * C.span), 0.5 / n[0], 1 - 0.5 / n[0]);
  const v = clamp(dot(C.d) / C.L, 0.5 / n[1], 1 - 0.5 / n[1]);
  return [C.tile[0] + u * C.tile[2], C.tile[1] + v * C.tile[3]];
}
/** The texel bilinear at p ([R, G, B, A] 0..1), as the GPU reads it (texel centres at (i + 0.5) / W). */
export function sampleChart(data, p, rg, t) {
  const [u, v] = chartUV(p, chartRegion(p, rg, t));
  const x = u * BHM_W - 0.5, y = v * BHM_H - 0.5;
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (ii, jj, c) => data[(Math.min(BHM_H - 1, Math.max(0, jj)) * BHM_W + Math.min(BHM_W - 1, Math.max(0, ii))) * 4 + c];
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) out[c] = ((at(i, j, c) * (1 - fx) + at(i + 1, j, c) * fx) * (1 - fy) + (at(i, j + 1, c) * (1 - fx) + at(i + 1, j + 1, c) * fx) * fy) / 255;
  return out;
}
const sst = (a, b, x) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/**
 * The paint's density at p as the shader works it from the chart (render/bodySkin.js bhDensity): R × the region's amount (the
 * trunk's front the chest's, its back the back's; the arms none past the wrist; on a hand bhHand's share × the arms'
 * amount), the armpits' G × uBH.z, the most of them; the briefs as before. → { d, pit, len (× the region's
 * own length: 1 as now), turn (rad) }.
 */
export function chartDensity(data, p, rg, t, uvY, BH, BH2) {
  const [R, G, B, A] = sampleChart(data, p, rg, t);
  const a = rg < 0.5 ? BH2[0] + (BH[1] - BH2[0]) * sst(-0.03, 0.03, p[2]) : rg < 1.5 ? (t <= 2 ? BH[0] : 0) : rg < 2.5 ? BH[3] : rg > 3.5 && rg < 4.5 ? (BH[0] > 0 ? BH[0] * bhHandAt(p).d : 0) : 0;
  const pit = rg < 1.5 ? G * BH[2] : 0;
  let d = Math.max(R * a, pit);
  if (rg < 2.5 && uvY > 0.001) d *= 1 - sst(0.35, 0.65, uvY);
  return { d: rg < 2.5 || (rg > 3.5 && rg < 4.5) ? d : 0, pit, len: (B * 255) / 128, turn: ((A * 255 - 128) / 127) * BHM.turn };
}

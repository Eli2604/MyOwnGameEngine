import CLOSE from '../files/rules/treeClose.json' with { type: 'json' };

/**
 * The mosses on the trees over the days (AAA-12; numbers: src/files/rules/treeClose.json moss). `water`, how
 * wet the moss is now (0 dry .. 1 soaked: it takes the rain in hours and dries out over a day or so), and
 * `cover`, how much of it there is (× each bark's own: it spreads slowly over wet weeks and dies back in a
 * drought, between min and max).
 *
 * Each tree its own (WP-TREES3; moss.tree): t.moss = { cover, water, shade, side, wx, wz } on the tree's record,
 * so it is saved with the world (sim/snapshot.js writes the record as it is) and a bake carries it. `shade`
 * (0 open .. 1 deep) is the canopy over its foot (a taller tree's crown) and its neighbours (how many within
 * `reach` m, by their height against its own): in the shade the moss dries slower (dryOpen .. dryShade × the
 * hours), grows faster (growOpen .. growShade) and goes further (maxOpen .. 1 × max); a lone tree in a meadow
 * keeps little. `side` (x, z) is where on its bole the moss sits: the north (-z) and the side facing its
 * neighbours (their shade), and `wx, wz` the weather side, the way the rain has come from over the last weeks
 * (it follows the wind's rain in weatherDays). mossSide(M) puts them together for the bark's material.
 *
 * The world's own (w.moss) goes on as before: the open air's (no shade), for what has no tree of its own (dead
 * wood, a tree before its first step).
 *
 *   mossStep(M, W, dts, R, shade)   the state M ({ cover, water }) dts s on in the weather W (rain mm/h,
 *                                   humidity 0..1, ambient °C); frozen (under 0 °C) the water holds; shade 0..1
 *   stepMoss(sim, dt)               the world's once a second (sim/simulation.js, after the foliage); the trees'
 *                                   a slice (1 in moss.tree.slices) a second, each by the time since its last
 *   mossOf(w)                       the world's state (made at its start values the first time)
 *   treeMoss(w, t)                  a tree's (made by its shade the first time; every tree's shade read again
 *                                   when the world's trees change in number)
 *   treeShade(w)                    every tree's { shade, side } from the canopy and its neighbours
 *   mossSide(M)                     the unit (x, z) on the bole the moss faces most
 */

export const MOSS = CLOSE.moss;
const TM = MOSS.tree;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;

export function mossStep(M, W = {}, dts = 0, R = MOSS, shade = null) {
  if (!(dts > 0)) return M;
  const T = R.tree ?? TM;
  const s = shade == null ? null : clamp01(shade);
  const humid = clamp01(((W.humidity ?? 0.5) - R.humidStart) / (1 - R.humidStart));
  const target = (W.ambient ?? 15) < 0 ? M.water : Math.max(clamp01((W.rain ?? 0) / R.rainFull), humid);
  const hours = target > M.water ? R.wetHours : R.dryHours * (s == null ? 1 : lerp(T.dryOpen, T.dryShade, s));
  M.water += (target - M.water) * (1 - Math.exp(-dts / (hours * 3600)));
  const days = dts / 86400;
  const grow = s == null ? 1 : lerp(T.growOpen, T.growShade, s);
  const max = R.max * (s == null ? 1 : lerp(T.maxOpen, 1, s));
  if (M.water > R.growWet) M.cover += (R.growPerDay * grow * days * (M.water - R.growWet)) / (1 - R.growWet);
  else if (M.water < R.dryWet) M.cover -= (R.shrinkPerDay * days * (R.dryWet - M.water)) / R.dryWet;
  M.cover = Math.max(R.min, Math.min(Math.max(R.min, max), M.cover));
  return M;
}

export function mossOf(w) {
  return (w.moss ??= { cover: MOSS.start.cover, water: MOSS.start.water, t: 0 });
}

/** (a tree's foot, height and crown's reach from its segments: kept off the record) */
const FORM = new WeakMap();
function formOf(t) {
  let F = FORM.get(t);
  if (F) return F;
  const S = t.segs ?? [];
  if (!S.length) F = { x: t.x ?? 0, z: t.z ?? 0, y: 0, h: 0, r: 0 };
  else {
    let foot = S[0].a;
    for (const s of S) if (s.a[1] < foot[1]) foot = s.a;
    let top = foot[1], r = 0;
    for (const s of S)
      for (const p of [s.a, s.b]) {
        top = Math.max(top, p[1]);
        r = Math.max(r, Math.hypot(p[0] - foot[0], p[2] - foot[2]));
      }
    F = { x: foot[0], z: foot[2], y: foot[1], h: top - foot[1], r };
  }
  FORM.set(t, F);
  return F;
}

/**
 * Every tree's shade and its shaded side (one pass over a grid of `reach` m cells): the canopy (a taller tree whose
 * crown reaches over its foot: nearer its stem, deeper) and its neighbours (each by its height against this one's,
 * nearer counting more; `neighboursFull` of them a full shade), the side facing them as their weighted direction.
 */
export function treeShade(w, R = TM) {
  const trees = w?.trees ?? [];
  const out = new Map();
  const cell = R.reach;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 + cz * 19349663;
  for (const t of trees) {
    const F = formOf(t);
    const k = key(Math.floor(F.x / cell), Math.floor(F.z / cell));
    (grid.get(k) ?? grid.set(k, []).get(k)).push(t);
  }
  for (const t of trees) {
    const F = formOf(t);
    const cx = Math.floor(F.x / cell), cz = Math.floor(F.z / cell);
    let canopy = 0, sum = 0, sx = 0, sz = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        for (const o of grid.get(key(cx + dx, cz + dz)) ?? []) {
          if (o === t) continue;
          const G = formOf(o);
          const ex = G.x - F.x, ez = G.z - F.z;
          const d = Math.hypot(ex, ez);
          if (d > R.reach || d < 1e-3) continue;
          const hr = Math.min(2, G.h / Math.max(0.5, F.h));
          // (under a taller crown: deeper nearer its stem)
          if (G.h > F.h * R.canopyOver && d < G.r * R.canopyReach) canopy = Math.max(canopy, 1 - d / (G.r * R.canopyReach));
          const wt = hr * (1 - d / R.reach);
          sum += wt;
          sx += (wt * ex) / d;
          sz += (wt * ez) / d;
        }
    const nb = clamp01(sum / R.neighboursFull);
    const shade = clamp01(R.canopy * canopy + R.neighbours * nb);
    // (the side facing them: their weighted direction, as strong as their shade)
    const L = Math.hypot(sx, sz);
    out.set(t, { shade, side: L > 1e-6 ? [(sx / L) * nb, (sz / L) * nb] : [0, 0] });
  }
  return out;
}

/** The unit (x, z) a tree's moss faces most: the north, its neighbours' side, the weather side (moss.tree side*). */
export function mossSide(M, R = TM) {
  let x = 0, z = -R.sideNorth;
  if (M?.side) (x += M.side[0] * R.sideNeighbours), (z += M.side[1] * R.sideNeighbours);
  if (M?.wx != null) (x += M.wx * R.sideWeather), (z += M.wz * R.sideWeather);
  const L = Math.hypot(x, z);
  return L > 1e-6 ? [x / L, z / L] : [0, -1];
}

/** (every tree's shade read again: the first time, and whenever trees came or went) */
function shadeAll(w) {
  const S = treeShade(w);
  for (const [t, s] of S) {
    if (t.moss) Object.assign(t.moss, s);
    else {
      const k = lerp(TM.startOpen, TM.startShade, s.shade);
      t.moss = { cover: Math.max(MOSS.min, MOSS.start.cover * k), water: MOSS.start.water, shade: s.shade, side: s.side, wx: 0, wz: 0 };
    }
  }
  mossOf(w).trees = w.trees?.length ?? 0;
}

export function treeMoss(w, t) {
  if (!t) return null;
  if (!t.moss || mossOf(w).trees !== (w.trees?.length ?? 0)) shadeAll(w);
  return t.moss ?? null;
}

/** A tree's moss one step on: its own shade; its weather side towards where the rain comes from, while it rains. */
function stepTree(M, W, dts) {
  mossStep(M, W, dts, MOSS, M.shade ?? 0);
  const rain = clamp01((W.rain ?? 0) / MOSS.rainFull);
  if (rain > 0 && (W.ambient ?? 15) >= 0) {
    // (sim/wind.js: windDir the way it blows, degrees; the rain strikes the side it comes from)
    const a = ((W.windDir ?? 0) * Math.PI) / 180;
    const k = clamp01((W.windSpeed ?? 0) / 8);
    const f = rain * (1 - Math.exp(-dts / (TM.weatherDays * 86400)));
    M.wx = (M.wx ?? 0) + (-Math.cos(a) * k - (M.wx ?? 0)) * f;
    M.wz = (M.wz ?? 0) + (-Math.sin(a) * k - (M.wz ?? 0)) * f;
  }
}

export function stepMoss(sim, dt) {
  const w = sim.world;
  if (!w?.trees?.length && !w?.deadWood?.length) return;
  const M = mossOf(w);
  M.t = (M.t ?? 0) + dt;
  if (M.t < 1) return;
  const W = sim.weather ?? {};
  const dts = M.t;
  mossStep(M, W, dts);
  M.t = 0;
  // the trees, a slice a step: each by the time since its own last
  const trees = w.trees ?? [];
  if (!trees.length) return;
  if (M.trees !== trees.length || trees.some((t) => !t.moss)) shadeAll(w);
  const S = Math.max(1, TM.slices | 0);
  if (!Array.isArray(M.slice) || M.slice.length !== S) M.slice = new Array(S).fill(0);
  for (let k = 0; k < S; k++) M.slice[k] += dts;
  const ph = (M.phase ?? 0) % S;
  const step = M.slice[ph];
  M.slice[ph] = 0;
  M.phase = (ph + 1) % S;
  for (let i = ph; i < trees.length; i += S) if (trees[i].moss) stepTree(trees[i].moss, W, step);
}

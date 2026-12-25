import CLOSE from '../files/rules/treeClose.json' with { type: 'json' };

/**
 * The mosses on the trees over the days (AAA-12; numbers: src/files/rules/treeClose.json moss). One
 * state for a world (w.moss): `water`, how wet the moss is now (0 dry .. 1 soaked: it takes the rain in
 * hours and dries out over a day or so), and `cover`, how much of it there is (× each bark's and each
 * tree's own: it spreads slowly over wet weeks and dies back in a drought, between min and max).
 * render/barkLook.js reads both (the moss on the bark fuller or thinner, browner as it dries) and
 * render/treeDetail.js the cushions (their size by the cover, their colour by the water).
 *
 *   mossStep(M, W, dts, R)   the state M ({ cover, water }) dts s on in the weather W (rain mm/h,
 *                            humidity 0..1, ambient °C); frozen (under 0 °C) the water holds
 *   stepMoss(sim, dt)        the world's, once a second (sim/simulation.js, after the foliage)
 *   mossOf(w)                the world's state (made at its start values the first time)
 */

export const MOSS = CLOSE.moss;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function mossStep(M, W = {}, dts = 0, R = MOSS) {
  if (!(dts > 0)) return M;
  const humid = clamp01(((W.humidity ?? 0.5) - R.humidStart) / (1 - R.humidStart));
  const target = (W.ambient ?? 15) < 0 ? M.water : Math.max(clamp01((W.rain ?? 0) / R.rainFull), humid);
  const hours = target > M.water ? R.wetHours : R.dryHours;
  M.water += (target - M.water) * (1 - Math.exp(-dts / (hours * 3600)));
  const days = dts / 86400;
  if (M.water > R.growWet) M.cover += (R.growPerDay * days * (M.water - R.growWet)) / (1 - R.growWet);
  else if (M.water < R.dryWet) M.cover -= (R.shrinkPerDay * days * (R.dryWet - M.water)) / R.dryWet;
  M.cover = Math.max(R.min, Math.min(R.max, M.cover));
  return M;
}

export function mossOf(w) {
  return (w.moss ??= { cover: MOSS.start.cover, water: MOSS.start.water, t: 0 });
}

export function stepMoss(sim, dt) {
  const w = sim.world;
  if (!w?.trees?.length && !w?.deadWood?.length) return;
  const M = mossOf(w);
  M.t = (M.t ?? 0) + dt;
  if (M.t < 1) return;
  mossStep(M, sim.weather ?? {}, M.t);
  M.t = 0;
}

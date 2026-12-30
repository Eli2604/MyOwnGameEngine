import { SurfaceTrace, pointLayout } from './surfaceTrace.js';
import { BW, dryRate } from './bodyWeather.js';
import { shedOf } from './coatShed.js';

/**
 * A creature's coat keeps what touched it (FEAT-197): its fur's or its feathers' own trace map, as a man's
 * skin and clothes have (sim/traceMap.js; the same stepping: soak, run, spread, dry, mud caking and flaking,
 * sand falling off what dried, snow sliding off what is steep and melting), on its coat's own points (its
 * merged fur's vertices in its rest frame, a bird's feathers' roots: sim/surfaceTrace.js pointLayout, the
 * hair layer's behaviour: kind 'fur'). Far off its coat keeps its one value (sim/bodyWeather.js
 * stepCreatureWeather: wet, snow, mud); close up (render/coatTraceFx.js, by the LOD as a man's) the map:
 *
 *   const map = coatMap(N, pts, nrm)        a SurfaceTrace on the coat's points (map.low: its legs' and belly's)
 *   startCoat(map, st)                      started from its one value (wet all over, snow on its back, mud low)
 *   feedCoat(map, env, st, dt, o)           its weather (rain on what faces it, snow on its back, wading to the
 *                                           water line, mud and sand picked up at its feet), its shake-off, what is
 *                                           thrown at it (o.splats: in its own frame)
 *   foldCoat(map)                           → { wet, snow, mud }: what it leaves on its one value when freed
 *
 * Its covering (st.covering: sim/coatShed.js coveringOf; fur when none) sets how fast its map sheds (map.shed,
 * WP-FEATHERMUD): feathers dry, flake and preen their mud and stains off faster than fur, a waterfowl's water fastest.
 *
 * The heights its runs and the water line go by are its texels' in the world (relink with its root's matrix: the
 * renderer's, once a second).
 */
export const COAT = {
  low: 0.3, // its lowest share by height (its rest frame): where the ground's mud and sand get on
  wade: 0.95, // wet below the water line
};
const DRY0 = dryRate({ T: 20, RH: 0.6 });
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** A coat's map on its points (pts, nrm: xyz in its rest frame). → a SurfaceTrace (map.low: its low texels). */
export function coatMap(N, pts, nrm = null, seed) {
  const L = pointLayout(N, pts, nrm, { kind: 'fur' });
  const map = new SurfaceTrace(L, seed);
  let y0 = Infinity, y1 = -Infinity;
  for (const t of L.list) (y0 = Math.min(y0, L.P[t * 3 + 1])), (y1 = Math.max(y1, L.P[t * 3 + 1]));
  map.y0 = y0;
  map.y1 = y1;
  map.low = L.list.filter((t) => L.P[t * 3 + 1] <= y0 + (y1 - y0) * COAT.low);
  map.fedMud = 0;
  return map;
}

/** Started from its one value (it comes close wet, snowed on, muddy as it was): wet all over, snow on what faces up, mud the lower the more. */
export function startCoat(map, st) {
  if (!st) return map;
  const L = map.L, span = Math.max(1e-3, map.y1 - map.y0);
  for (const t of L.list) {
    const r = ((Math.imul(t + 1, 2654435761) >>> 0) % 1000) / 1000;
    const lowK = clamp01(1 - (L.P[t * 3 + 1] - map.y0) / (span * 0.5));
    if (st.wet > 0) map.W[t] = clamp01(st.wet * (0.85 + 0.3 * r));
    if (st.snow > 0) map.Sn[t] = clamp01(st.snow * clamp01((L.Ny[t] - 0.1) / 0.5));
    if (st.mud > 0) map.M[t] = clamp01(st.mud * lowK * 1.6);
    if (map.W[t] || map.Sn[t] || map.M[t]) map.touch(t);
  }
  map.fedMud = st.mud ?? 0;
  map.version++;
  return map;
}

/** Its weather into its map: o { height (m: its back's), ground (its feet's height in the world), speed (m/s), splats ([{ fluid, amount, from, at } | { p, … }], its own frame), rnd }. */
export function feedCoat(map, env, st, dt, o = {}) {
  for (const s of o.splats?.splice(0) ?? []) {
    if (s.fresh) map.clear();
    if (s.p) map.splatAt(s.p, s);
    else map.throwFluid(s);
  }
  const rnd = o.rnd ?? Math.random;
  if (env) {
    map.env.dry = Math.max(0.05, Math.min(6, dryRate(env) / DRY0));
    map.env.T = env.T ?? 10;
    map.env.sun = env.sun ?? 0;
    if (env.rain > 0 && !env.indoor) map.rain(env.rain, env.wind ?? [0, 0], dt, env.open ?? 1);
    if (env.snow > 0 && !env.indoor) map.snow(env.snow, env.wind ?? [0, 0], dt, env.open ?? 1);
  }
  if (!st) return map;
  map.shed = shedOf(st.covering);
  // wading: soaked to the water line, the mud and snow washed off below it
  if (st.inWater > 0) {
    const line = (o.ground ?? 0) + st.inWater * (o.height ?? 0.5);
    map.wash({ below: line, k: Math.min(1, dt * 0.6) });
    const wade = COAT.wade * map.shed.soak;
    for (const t of map.L.list) if (map.L.H[t] <= line && map.W[t] < wade) (map.W[t] = wade), map.touch(t);
  }
  // the mud it picked up since (its one value's gain: sim/bodyWeather.js, by the ground it walks on), on its legs and belly
  const dm = (st.mud ?? 0) - map.fedMud;
  map.fedMud = st.mud ?? 0;
  if (dm > 0.004 && map.low.length) {
    const n = Math.min(6, 1 + Math.floor(dm * 200));
    for (let i = 0; i < n; i++) {
      const t = map.low[Math.floor(rnd() * map.low.length)];
      map.splatAt([map.L.P[t * 3], map.L.P[t * 3 + 1], map.L.P[t * 3 + 2]], { fluid: 'mud', amount: Math.min(1, dm * 10), radius: map.L.texel * (1.5 + rnd() * 2), colour: st.mudCol });
    }
  }
  // sand kicked up on sand: it sticks where it is wet or muddy
  const G = env?.ground;
  const speed = o.speed ?? 0;
  if (G?.kind === 'sand' && speed > 0.3 && map.low.length && rnd() < dt * speed * 1.5) {
    const t = map.low[Math.floor(rnd() * map.low.length)];
    map.splatAt([map.L.P[t * 3], map.L.P[t * 3 + 1], map.L.P[t * 3 + 2]], { fluid: 'sand', amount: 0.5 * (G.amount ?? 1), radius: map.L.texel * 2.5 });
  }
  // its shake-off: the water and the snow thrown off it (most of the snow), a little mud
  if (st.shake > 0) shedCoat(map, Math.min(st.shake, dt) / BW.shakeS);
  return map;
}

/** A shake (k: its share of the whole shake now): the wet, the liquid on it and the snow off it. */
export function shedCoat(map, k) {
  if (!(k > 0)) return map;
  for (const t of map.act.slice()) {
    map.W[t] *= 1 - Math.min(1, 0.9 * k);
    map.F[t] *= 1 - Math.min(1, 2 * k);
    map.Sn[t] *= 1 - Math.min(1, 2.5 * k);
    map.M[t] *= 1 - Math.min(1, 0.1 * k);
    map.touch(t);
  }
  map.version++;
  return map;
}

/** What its map leaves on its one value when freed: its wet over all, the snow on its back, the mud on its legs. */
export function foldCoat(map) {
  const L = map.L;
  const S = map.summary();
  let sn = 0, ns = 0, mud = 0;
  for (const t of L.list) if (L.Ny[t] > 0.3) (sn += map.Sn[t]), ns++;
  for (const t of map.low) mud += map.M[t];
  return { wet: S.wet, snow: ns ? sn / ns : 0, mud: map.low.length ? mud / map.low.length : 0, stain: S.stain };
}

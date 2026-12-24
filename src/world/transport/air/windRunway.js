/**
 * The runway's end chosen by the wind (FEAT-238, WP-AIR2; no three.js, no DOM): aircraft take off and land into the
 * wind, so an airport uses the end of its runway (of its runways) with the most headwind, and keeps it till the wind
 * says otherwise by a margin (hysteresis: a wind across the runway, or one veering a little, does not make it flap).
 *
 *   headwind(dir, wind)       the wind's part against a way ([dx, dz] unit): m/s, < 0 a tailwind
 *   chooseRunwayEnd(runways, wind, current, { margin, calm })   → { id, way, headwind } | null
 *        runways: an airport's (air/layout.js airportLayout: { id, dir }), each used from its start (way +1) or its
 *                 end (way −1)
 *        wind:    { speed (m/s), dir (rad, the way it blows towards, atan2(dz, dx): sim weather windDir in °) }
 *        current: the end in use ({ id, way }) or null
 *        margin:  the most tailwind (m/s) kept on the end in use; another end is taken when its headwind is more
 *                 than the one in use's by twice it (one runway: when the one in use has a tailwind over margin)
 *        calm:    under this wind (m/s) the end in use is kept as it is; none in use: null (each flight its own way)
 *
 * The rules' numbers: src/files/rules/airports.json runway.tailwind, runway.calm.
 */

export function headwind(dir, wind) {
  const s = Math.max(0, +wind?.speed || 0);
  if (!s) return 0;
  const a = +wind.dir || 0;
  return -(dir[0] * Math.cos(a) + dir[1] * Math.sin(a)) * s;
}

export function chooseRunwayEnd(runways = [], wind = null, current = null, { margin = 2.5, calm = 1 } = {}) {
  const ends = [];
  for (const rw of runways) for (const way of [1, -1]) {
    const dir = [rw.dir[0] * way, rw.dir[1] * way];
    ends.push({ id: rw.id, way, headwind: headwind(dir, wind) });
  }
  if (!ends.length) return null;
  const cur = current ? ends.find((e) => e.id === current.id && e.way === current.way) ?? null : null;
  if ((+wind?.speed || 0) < calm) return cur;
  let best = ends[0];
  for (const e of ends) if (e.headwind > best.headwind + 1e-9) best = e;
  if (!cur) return best;
  return best.headwind - cur.headwind > 2 * margin ? best : cur;
}

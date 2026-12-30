import RULES from '../../../files/rules/streetKit.json' with { type: 'json' };
import CITY from '../../../files/rules/cityRules.json' with { type: 'json' };
/**
 * The city's street kit (FEAT-412, WP-STREETKIT; no three.js, no DOM): its fire hydrants along the pavements and its
 * speed limit signs at the roads' entries, laid from the streets (src/world/gen/city/streets.js buildStreets calls
 * layStreetKit: S.hydrants, S.signs), by the numbers of src/files/rules/streetKit.json. Drawn by render/streetKit.js
 * (the library's props/city/fire-hydrant, props/city/speed-limit-sign, props/city/sign-digits).
 *
 *  - A road's limit (km/h) is its own (cityRules.json roads.<kind>.limit through its layout's edge), else its speed's
 *    in km/h rounded to signs.step: limitOf. Its speed (m/s) is that limit's (streets.js E.speed): the drivers keep to
 *    what the signs say (world/transport/routes/traffic.js), the police measure speeders against it (world/life/police.js).
 *  - Hydrants: one at a corner of each junction, past its crossing; then along each road none further apart than
 *    hydrants.spacing, the extra ones taking its sides in turn; clear of the lamp posts (lampStations, as
 *    render/cityProps.js stands them); the kerb bays by one kept clear (noParking). A fire engine couples to the nearest
 *    (nearestHydrant; traffic.js dispatch), and stops in the lane beside it (hydrantStop).
 *  - Signs: at the start of a road's lane on its right, past the junction's crossing, facing the traffic coming: where
 *    the limit changes (another road at the junction has another limit), at the city's open ends, and on long roads
 *    (signs.at 'change'; 'every': at every junction).
 *
 * Positions in the world's frame [x, z] (y: the place's ground, S.y). A hydrant { id, e (edge index), edge (its id),
 * t (m along from its node a), side (+1: the right of a→b, -1 the left), x, z, yaw (+x of the object toward the road),
 * corner (the junction's node index, or null) }; a sign { id, e, edge, dir (+1 a→b, -1 back), t, side, x, z, yaw (+x:
 * its face, toward the traffic coming), limit (km/h), text }.
 */
export const STREET_KIT = RULES;
const HY = RULES.hydrants, SG = RULES.signs;
const CROSS_W = CITY.streets.crossing;
const hyp = Math.hypot;

/** A road's posted limit (km/h): its own `limit`, else its speed (m/s; over 40: km/h) in km/h rounded to signs.step. */
export function limitOf(e) {
  if (e?.limit > 0) return e.limit;
  const v = !(e?.speed > 0) ? 8.3 : e.speed > 40 ? e.speed / 3.6 : e.speed;
  return Math.max(SG.step, Math.round((v * 3.6) / SG.step) * SG.step);
}
/** The speed (m/s) of a limit (km/h). */
export const speedOfKmh = (kmh) => kmh / 3.6;

/** A point t along edge E from its node a, `o` m to side σ (+1 the right of a→b). */
function onSide(S, E, t, o, side) {
  const A = S.nodes[E.a];
  return [A.x + E.ux * t - E.uz * o * side, A.z + E.uz * t + E.ux * o * side];
}

/**
 * The lamp posts along a road as render/cityProps.js stands them (every ~30 m, one side: +z of a road along x, +x of
 * one along z, 0.6 m past its kerb): [{ t, x, z }].
 */
export function lampStations(S, E) {
  const A = S.nodes[E.a];
  const alongX = Math.abs(E.uz) < 1e-6;
  const off = E.halfW + 0.6;
  const sx = alongX ? 0 : 1, sz = alongX ? 1 : 0;
  const n = Math.floor(E.len / 30);
  const out = [];
  for (let k = 1; k < n; k++) {
    const t = (E.len * k) / n;
    out.push({ t, x: A.x + E.ux * t + sx * off, z: A.z + E.uz * t + sz * off, sx, sz });
  }
  return out;
}

/** The hydrants of the streets S (as the rules lay them; module doc). */
export function layHydrants(S) {
  const out = [];
  const lamps = S.edges.map((E) => lampStations(S, E));
  const along = S.edges.map(() => []);
  const add = (E, t0, side, corner) => {
    const lo = E.cwA + CROSS_W / 2 + 0.5, hi = E.len - E.cwB - CROSS_W / 2 - 0.5;
    if (hi <= lo) return false;
    let t = Math.max(lo, Math.min(hi, t0));
    const o = E.halfW + HY.kerb;
    let [x, z] = onSide(S, E, t, o, side);
    // (clear of a lamp post: moved along, toward the road's middle)
    for (const L of lamps[E.i])
      if (hyp(L.x - x, L.z - z) < HY.clearOfLamp) {
        t = Math.max(lo, Math.min(hi, t + (t < E.len / 2 ? HY.nudge : -HY.nudge)));
        [x, z] = onSide(S, E, t, o, side);
        break;
      }
    const H = { id: out.length, e: E.i, edge: E.id, t, side, x, z, yaw: Math.atan2(E.ux * side, E.uz * side), corner };
    out.push(H);
    along[E.i].push(t);
    return true;
  };
  // one at a corner of each junction: on its first road by angle with room for it past the crossing (a stub to the
  // city's edge shorter than that passed over), on the side toward the next road
  for (const n of S.nodes) {
    if (n.deg < 3) continue;
    for (let k = 0; k < n.deg; k++) {
      const ei = n.edges[k], ej = n.edges[(k + 1) % n.deg];
      const E = S.edges[ei];
      const fromA = E.a === n.i;
      const reach = (fromA ? E.cwA : E.cwB) + CROSS_W / 2 + HY.fromCorner;
      if (reach > E.len - (fromA ? E.cwB : E.cwA) - CROSS_W / 2 - 0.5) continue;
      const oj = n.out.get(ej);
      const side = -E.uz * oj[0] + E.ux * oj[1] >= 0 ? 1 : -1;
      if (add(E, fromA ? reach : E.len - reach, side, n.i)) break;
    }
  }
  // along each road: no gap longer than the spacing (its ends counted as covered), sides in turn
  for (const E of S.edges) {
    const ts = [0, ...along[E.i].slice().sort((p, q) => p - q), E.len];
    let k = 0;
    for (let i = 0; i < ts.length - 1; i++) {
      const gap = ts[i + 1] - ts[i];
      if (gap <= HY.spacing) continue;
      const m = Math.ceil(gap / HY.spacing) - 1;
      for (let j = 1; j <= m; j++) add(E, ts[i] + (gap * j) / (m + 1), (E.i + k++) % 2 ? -1 : 1, null);
    }
  }
  return out;
}

/** The kerb bays by a hydrant (on its side, within noParking of it) kept clear: blocked (streets.js slots). */
function clearBays(S, hydrants) {
  const byEdge = new Map();
  for (const q of S.slots ?? []) if (q.kind === 'kerb') (byEdge.get(q.e) ?? byEdge.set(q.e, []).get(q.e)).push(q);
  for (const H of hydrants) for (const q of byEdge.get(H.e) ?? []) if (q.dir === H.side && Math.abs(q.t - H.t) < HY.noParking) q.blocked = true;
}

/** The speed limit signs of the streets S (as the rules lay them; module doc). */
export function laySigns(S, hydrants = []) {
  const out = [];
  for (const E of S.edges) {
    for (const dir of [1, -1]) {
      const N = S.nodes[dir > 0 ? E.a : E.b];
      const others = N.edges.filter((x) => x !== E.i).map((x) => S.edges[x].limit);
      const change = N.deg === 1 || others.some((l) => l !== E.limit);
      const want = SG.at === 'every' ? N.deg >= 3 || change : change || (N.deg >= 3 && E.len > SG.repeatOver);
      if (!want) continue;
      const cw = dir > 0 ? E.cwA : E.cwB;
      let from = (N.deg >= 3 ? cw + CROSS_W / 2 : 0) + SG.from;
      if (from > E.len / 2) continue;
      const o = E.halfW + SG.kerb;
      let t = dir > 0 ? from : E.len - from;
      let [x, z] = onSide(S, E, t, o, dir);
      // (not on a hydrant: a step further on)
      if (hydrants.some((H) => hyp(H.x - x, H.z - z) < 1.2)) {
        from += 1.5;
        t = dir > 0 ? from : E.len - from;
        [x, z] = onSide(S, E, t, o, dir);
      }
      // (its face toward the traffic coming: −u·dir)
      out.push({ id: out.length, e: E.i, edge: E.id, dir, t, side: dir, x, z, yaw: Math.atan2(E.uz * dir, -E.ux * dir), limit: E.limit, text: String(E.limit) });
    }
  }
  return out;
}

/** The street kit laid on S (buildStreets, after its parking): S.hydrants, S.signs; the bays by a hydrant kept clear. */
export function layStreetKit(S) {
  S.hydrants = layHydrants(S);
  clearBays(S, S.hydrants);
  S.signs = laySigns(S, S.hydrants);
  return S;
}

/** The hydrant nearest p ([x, z] or [x, y, z], the world's frame) within `reach` m (hydrants.reach): { H, d } or null. */
export function nearestHydrant(S, p, reach = HY.reach) {
  const x = p[0], z = p.length > 2 ? p[2] : p[1];
  let best = null, bd = reach;
  for (const H of S?.hydrants ?? []) {
    const d = hyp(H.x - x, H.z - z);
    if (d < bd) (bd = d), (best = H);
  }
  return best ? { H: best, d: bd } : null;
}

/** The lane point beside hydrant H (its side's lane, traffic keeping right): { e, dir, s } for a car to stop at. */
export function hydrantStop(S, H) {
  const E = S.edges[H.e];
  const dir = H.side;
  const s = dir > 0 ? H.t - E.trimA : E.len - H.t - E.trimB;
  return { e: H.e, dir, s: Math.max(4, Math.min(E.laneLen - 4, s)) };
}


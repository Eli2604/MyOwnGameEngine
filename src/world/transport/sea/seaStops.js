/**
 * Stops on a drawn sea route (FEAT-236, WP-SEASTOP; no three.js, no DOM): where the 🚏 Station tool (Terrain › Polyline,
 * editor/transitTools.js) puts a port, a pier, a landing stage, a beach or an anchorage clicked beside a ⛴ sea route.
 *
 *  - Its moor point: where the boat lies, the water nearest the click deep enough for the route's vessel (drawnRoute.js
 *    snapToWater: a click on the quay comes off it into the water alongside; a click in open water is kept). It is kept
 *    as the stop's place relative to its route (`s` along it, `lat` to its left: routes.js stopPlace), so it moves with
 *    the route and its terrain and needs no frame of its own.
 *  - Its heading: the way the boat lies there (rad, as a route's: atan2(dz, dx)): along the shore when there is one
 *    within `shore` m of the moor point (the land's side found on rings round it, the heading square to it, the way
 *    nearer the route's), else along the route.
 * Numbers: src/files/rules/seaStops.json.
 *
 *   SEA_STOPS                          the rules file's numbers
 *   seaStopAt(route, q, depthAt, o)    a stop clicked at q ([x, z]) beside a sea route: { s, lat, moor: [x, z], heading, moved }
 *   shoreHeading(p, depthAt, along, o) the heading along the shore near p (along: the route's, when no shore is near)
 */
import RULES from '../../../files/rules/seaStops.json' with { type: 'json' };
import { snapToWater, needDepth, SEA_VESSELS } from './drawnRoute.js';
import { nearestOn, pointAt } from '../routes/routes.js';

export const SEA_STOPS = RULES;

const r3 = (v) => Math.round(v * 1000) / 1000 || 0;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** shoreHeading: see the head of the file. */
export function shoreHeading(p, depthAt, along = 0, o = RULES) {
  const step = Math.max(0.25, +o.step || 1);
  const land = (x, z) => {
    const d = depthAt(x, z);
    return !Number.isFinite(d) || d <= 0;
  };
  for (let r = step; r <= (+o.shore || 0) + 1e-9; r += step) {
    const n = Math.max(16, Math.ceil((2 * Math.PI * r) / step));
    let sx = 0, sz = 0, hits = 0;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      if (land(p[0] + cx * r, p[1] + cz * r)) (sx += cx), (sz += cz), hits++;
    }
    if (!hits) continue;
    // (land all round: no side to lie along)
    if (Math.hypot(sx, sz) < 1e-6) return along;
    // (the land's side: (sx, sz); along the shore square to it, the way nearer the route's)
    const h = Math.atan2(sz, sx) + Math.PI / 2;
    return r3(Math.abs(wrap(h - along)) <= Math.PI / 2 ? wrap(h) : wrap(h + Math.PI));
  }
  return along;
}

/** seaStopAt: see the head of the file. depthAt null (no terrain's water): the click's nearest point beside the route. */
export function seaStopAt(route, q, depthAt = null, o = RULES) {
  const draught = +route?.draught > 0 ? +route.draught : SEA_VESSELS[route?.vessel]?.draught ?? SEA_VESSELS.motor.draught;
  let moor = [+q[0], +q[1]], moved = 0;
  if (depthAt) {
    const w = snapToWater(moor, depthAt, needDepth(draught), { reach: (+o.reach || 40) + (route.width ?? 4) / 2, step: +o.step || 1 });
    if (w.ok) (moor = w.p), (moved = w.moved);
    else {
      // (no water deep enough near the click: the route's own line there)
      const n = nearestOn(route, moor[0], moor[1]);
      const p = pointAt(route, n.s);
      (moor = [r3(p.x), r3(p.z)]), (moved = r3(n.d));
    }
  }
  const n = nearestOn(route, moor[0], moor[1]);
  // (its place kept relative to the route: the moor point is where s and lat put it)
  const at = pointAt(route, n.s, n.lat);
  const along = pointAt(route, n.s).heading;
  const heading = depthAt ? shoreHeading([at.x, at.z], depthAt, along, o) : r3(along);
  return { s: n.s, lat: n.lat, moor: [r3(at.x), r3(at.z)], heading, moved };
}

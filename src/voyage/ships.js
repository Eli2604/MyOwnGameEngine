import { makeRoute, planRoute, legOf, legCount } from './route.js';

/**
 * Ships on a route (PLAN3 BK): a frigate (src/ship/: her sailing master, frigatePilot.js Pilot)
 * given the legs of a voyage's route (src/voyage/route.js) one after another through her pilot's
 * `goTo(marks)`, the world's frame turned into the frame of the place she is in. No crew goes
 * ashore: the stops are the marks of her cruise (kind 'anchor'). A fight (src/ship/battle.js) takes
 * her off her course and gives it back to her (its own goTo with what was left of the leg); when
 * she has run a leg out, the next.
 *
 *   scene.shipRoutes = [{ nation: 'britain', route: { name, stops: [{ name, p: [x, z] }, …], keepOff } }]
 *   stepShipRoutes(sim, svc)   (src/voyage/voyages.js stepVoyages, each step)
 *
 * Her legs are planned over the land's depths for her draft (≥ 9 m of water, on a 20 m grid, wide
 * of the far islands: keepOff), once, the first time she needs one.
 */
export const SHIP_NAV = { depth: 9, cell: 20, margin: 300, clear: 40, reached: 90 };

export function stepShipRoutes(sim, svc) {
  const w = sim.world;
  const routes = svc.ships;
  if (!routes?.length || !w.frigates?.length || !svc.box) return;
  for (const F of w.frigates) {
    const R = routes.find((r) => r.nation === F.nation);
    const P = F.voyage;
    if (!R || !P || P.phase !== 'sail' || F.battle || F.struck || !F.ship?.state?.position) continue;
    if (!R.planned) {
      R.planned = true;
      R.route = makeRoute({ ...R.route, stops: R.route.stops.map((s) => ({ kind: 'anchor', ...s })) });
      planRoute(R.route, svc.depthAt ?? (() => 50), { depth: SHIP_NAV.depth, cell: SHIP_NAV.cell, margin: SHIP_NAV.margin, clear: SHIP_NAV.clear });
    }
    const n = legCount(R.route);
    if (!n) continue;
    const o = svc.origin;
    const pos = F.ship.state.position;
    const at = [pos[0] + o[0], pos[2] + o[2]];
    const S = (F.shipRoute ??= { leg: -1 });
    if (S.leg < 0) {
      // (first: on for the stop nearest her, the leg from the one before it)
      let k = 0, best = Infinity;
      R.route.stops.forEach((s, i) => {
        const d = Math.hypot(s.p[0] - at[0], s.p[1] - at[1]);
        if (d < best) (best = d), (k = i);
      });
      S.leg = (k - 1 + n) % n;
      give(P, legOf(R.route, S.leg), o, false);
      S.given = P.route;
      continue;
    }
    // her course taken from her (a fight) and given back: whatever it is, it is hers; run out, the next leg
    const last = P.route[P.route.length - 1];
    if (!last) continue;
    const done = P.mark >= P.route.length - 1 && Math.hypot(last[0] - pos[0], last[1] - pos[2]) < SHIP_NAV.reached;
    if (!done) continue;
    S.leg = (S.leg + 1) % n;
    give(P, legOf(R.route, S.leg), o, false);
    S.legs = (S.legs ?? 0) + 1;
  }
}

/** A leg as her marks (the place's frame): from where she is to its stop; `whole`: from its start. */
function give(P, leg, o, whole) {
  const pts = (whole ? leg.pts : leg.pts.slice(1)).map((q) => [q[0] - o[0], q[1] - o[2]]);
  P.goTo(pts);
}

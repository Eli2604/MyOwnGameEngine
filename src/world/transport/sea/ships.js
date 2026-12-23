import { makeRoute, planRoute, legOf, legCount } from './route.js';
import { frigateLayout } from '../../../vehicles/ship/frigateLayout.js';

/**
 * Ships on a route (PLAN3 BK): a frigate (her sailing master: src/ai/commanders/sailingMaster.js Pilot)
 * given the legs of a voyage's route (src/world/transport/sea/route.js) one after another through her pilot's
 * `goTo(marks)`, the world's frame turned into the frame of the place she is in. No crew goes
 * ashore: the stops are the marks of her cruise (kind 'anchor'). A fight (src/ai/commanders/battle.js) takes
 * her off her course and gives it back to her (its own goTo with what was left of the leg); when
 * she has run a leg out, the next.
 *
 *   scene.shipRoutes = [{ nation: 'britain', route: { name, stops: [{ name, p: [x, z] }, …], keepOff } }]
 *   stepShipRoutes(sim, svc)   (src/world/transport/sea/voyages.js stepVoyages, each step)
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
    // (at a stop of hers to anchor and send her boat ashore: anchorStop)
    if (R && P && F.shipRoute?.anchor && !F.battle && !F.struck) {
      anchorStop(sim, svc, F, R, P);
      continue;
    }
    if (!R || !P || P.phase !== 'sail' || F.battle || F.struck || !F.ship?.state?.position) continue;
    if (!R.planned) {
      R.planned = true;
      const src = R.route.stops;
      R.route = makeRoute({ ...R.route, stops: src.map((s) => ({ kind: 'anchor', ...s })) });
      // (a stop's landing for her boat, and how many go: kept, makeRoute keeps a stop's own fields only)
      R.route.stops.forEach((s, i) => {
        if (src[i].landing) s.landing = src[i].landing;
        if (src[i].party) s.party = src[i].party;
      });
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
    // (a stop where she anchors and sends her boat ashore: she comes to anchor there first)
    const stop = R.route.stops[(S.leg + 1) % R.route.stops.length];
    if (stop.landing && S.anchoredAt !== S.legs) {
      S.anchor = { stop, state: 'anchoring', t: 0 };
      const a = [stop.p[0] - o[0], stop.p[1] - o[2]];
      P.goTo([a], { anchorAt: a });
      sim.world.events?.push({ type: 'voyage', time: sim.world.time ?? 0, name: `the ${F.nation} frigate comes to anchor off ${stop.name}` });
      continue;
    }
    S.leg = (S.leg + 1) % n;
    give(P, legOf(R.route, S.leg), o, false);
    S.legs = (S.legs ?? 0) + 1;
  }
}

/**
 * At an `anchor` stop with a landing (stop.landing: a harbour's stop for a boat, src/world/transport/sea/route.js;
 * stop.ashore, stop.stay; stop.party: how many go): her sailing master has her anchored there; then
 * her boat is lowered and a party of her men pulls ashore in it (a voyage of its own: from her side
 * to the landing and back, src/world/transport/sea/voyages.js addVoyage: on stage a real boat and real men,
 * ashore at the tavern or a camp, as any boat's crew), she lies at anchor till it is back aboard,
 * then she weighs and sails on for her next stop.
 */
function anchorStop(sim, svc, F, R, P) {
  const S = F.shipRoute, A = S.anchor;
  const w = sim.world;
  const o = svc.origin;
  if (A.state === 'anchoring') {
    if (P.phase !== 'anchored') return;
    const L = F.ship.L ?? frigateLayout();
    const q = L.entry?.boatAt ?? [0, 0, -7];
    const p = F.ship.toWorld([q[0], 0, q[2] - 0.6]);
    const yaw = F.ship.body.yaw;
    const st = A.stop;
    const men = (F.crew?.men ?? []).filter((m) => !m.dead && !m.hurt).slice(0, Math.max(2, Math.min(6, st.party ?? 4)));
    const n = Math.max(2, Math.min(6, st.party ?? 4));
    const names = men.length ? men.map((m, k) => m.name ?? `seaman ${k + 1}`) : ['the coxswain', ...Array.from({ length: n - 1 }, (_, k) => `seaman ${k + 1}`)];
    A.party = { done: false };
    A.voyage = svc.addVoyage?.({
      name: `${F.nation === 'britain' ? 'British' : F.nation === 'spain' ? 'Spanish' : F.nation} frigate's boat`,
      route: { name: `ashore from the ${F.nation} frigate`, stops: [{ name: `the ${F.nation} frigate`, kind: 'ship', p: [p[0] + o[0], p[2] + o[2]], yaw, moor: [p[0] + o[0], null, p[2] + o[2]], land: [p[0] + o[0], null, p[2] + o[2]], stay: 0 }, { stay: 180, ashore: 'auto', ...st.landing }], keepOff: [] },
      boat: { kind: 'row', label: 'her boat', hullColor: '#2b2b2b', stripeColor: '#d9a040', insideColor: '#b89870', length: 5.2 },
      crew: names.map((n, k) => ({ name: n, role: k === 0 ? 'skipper' : 'hand', cloth: [0.16, 0.2, 0.32] })),
      start: 0,
      wait: 6,
      party: A.party,
    });
    A.state = A.voyage ? 'ashore' : 'weigh';
    w.events?.push({ type: 'voyage', time: w.time ?? 0, name: `the ${F.nation} frigate sends her boat ashore to ${st.landing?.name ?? st.name}` });
    return;
  }
  if (A.state === 'ashore') {
    if (!A.party.done) return;
    A.state = 'weigh';
  }
  if (A.state === 'weigh') {
    // (her boat in: weighed and away for her next stop)
    S.anchoredAt = S.legs;
    S.anchor = null;
    S.leg = (S.leg + 1) % legCount(R.route);
    S.legs = (S.legs ?? 0) + 1;
    give(P, legOf(R.route, S.leg), o, false);
    P.ride = 0;
    P.go('riding');
    w.events?.push({ type: 'voyage', time: w.time ?? 0, name: `the ${F.nation} frigate weighs and sails on` });
  }
}

/** A leg as her marks (the place's frame): from where she is to its stop; `whole`: from its start. */
function give(P, leg, o, whole) {
  const pts = (whole ? leg.pts : leg.pts.slice(1)).map((q) => [q[0] - o[0], q[1] - o[2]]);
  P.goTo(pts);
}

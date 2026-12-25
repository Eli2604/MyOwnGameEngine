/**
 * A boat line run by the voyages' boats (FEAT-236, WP-TR2; no three.js, no DOM): a line of mode `sea` whose vehicle is a
 * `boat` in a world (Play) is sailed by boats of world/transport/sea/voyages.js on the water (a helmsman steering for its marks, Archimedes on the
 * waves, its crew aboard), not by the service's arithmetic. Each boat is a voyage spec:
 *  - its stops the line's stations in order (each where its stop stands on its route, the boat's heading along it; a
 *    port or a pier a pier, a landing stage a stage, a beach a beach, an anchorage an anchorage), its dwell there the
 *    line's or the station's;
 *  - its way the drawn sea route the stations stand on (drawnRoute.js: there and back, or round on a loop line); its
 *    stations on several routes: each leg along the route both its ends stand on, the sea planner's where the user drew
 *    no way between them (a spec's route.via, drawnRoute.js planViaRoute, WP-SEASTOP);
 *  - its timetable the line's schedules, kept at its ends (both ends of a there-and-back line: each boat leaves the end
 *    it is at at the next time no other boat of the line has taken there), the year's first weekday the scene's or the
 *    calendar's;
 *  - its boat the ferry's launch (public/examples/rigs/transit.rig.json, rig ferry, `launch.*`), its passengers the
 *    line's (world/transport/routes/voyageLine.js, WP-SEASTOP). A boat line asking more places than the launch has
 *    (`launch.places`) is a ferry's: the 40 m ferry sails it (ferryAfloat.js isFerryLine).
 * A there-and-back line has two boats, one at each end (its `fleet` if it gives one); a loop or one-way line one.
 * A line of ferries (its vehicle a `ferry`, a sea line's by default) is not theirs: the 40 m ferry sails it afloat, run by
 * the service (ferryAfloat.js, FEAT-250 WP-FERRY).
 *
 * The service (service.js) still lays the line's trips out for the boards and the routing pane; it runs no vehicle of
 * its own on it, and shows the voyages' boats in their place (makeService voyageLines, svc.voyageBoats).
 *
 *   ferryVoyages(transit)   transit: world.transit ({ transport, routes }, the world's frame) → { specs, lines (ids) }
 *   ferryLaunch()           the launch's numbers (the rig file's): { boat, cruise, crew }
 */
import { tuningOf } from '../../../rig/rigTuning.js';
import { normalizeSceneTransport } from './schedule.js';
import { stationsOf, stopPlace } from './routes.js';
import { isFerryLine } from './ferryAfloat.js';

/** A station kind → the voyage's stop kind (sea/route.js). */
export const VOYAGE_STOP = { port: 'pier', pier: 'pier', landingStage: 'stage', beach: 'beach', anchorage: 'anchor' };

const LAUNCH = { places: 12, kind: 'motor', length: 7, beam: 2.4, depth: 0.95, motorPower: 30, thwarts: 5, material: 'grp', hullColor: '#1f3a5f', insideColor: '#d9d6cc', stripeColor: '#f1efe8', cruise: 3.2, crew: 2 };

export function ferryLaunch() {
  let T = LAUNCH;
  try {
    T = tuningOf('transit#ferry', LAUNCH, { group: 'launch' });
  } catch (e) {
    console.warn('ferry rig', e?.message ?? e);
  }
  const { cruise, crew, places, ...boat } = T;
  return { boat: { ...boat, motor: 'outboard', oars: false }, cruise: +cruise || LAUNCH.cruise, crew: Math.max(1, Math.min(4, Math.round(+crew || 2))), places: Math.max(1, Math.round(+places || LAUNCH.places)) };
}

export function ferryVoyages(transit) {
  const T = normalizeSceneTransport(transit?.transport);
  const routes = transit?.routes ?? [];
  const st = stationsOf(routes);
  const specs = [], lines = [];
  const L = ferryLaunch();
  for (const line of T.lines) {
    if (line.mode !== 'sea' || isFerryLine(line) || !line.schedules.length) continue;
    const S = line.stops.map((q) => st.get(q.station));
    if (S.length < 2 || S.some((x) => !x)) continue;
    const stops = S.map(({ stop, route }, k) => {
      const p = stopPlace(route, stop);
      // (a voyage's yaw: its bow along (cos, −sin); a route's heading atan2(dz, dx))
      return { name: stop.name, station: stop.id, kind: VOYAGE_STOP[stop.kind] ?? 'pier', p: [p.x, p.z], yaw: -p.heading, stay: line.stops[k].dwell ?? stop.dwell, ashore: 'auto' };
    });
    const back = line.pattern !== 'loop';
    const one = S.every((x) => x.route === S[0].route) && S[0].route.kind === 'sea' ? S[0].route : null;
    const ends = line.pattern === 'there-and-back' ? [0, stops.length - 1] : [0];
    const n = line.fleet || (line.pattern === 'there-and-back' ? 2 : 1);
    for (let k = 0; k < n; k++) {
      const spec = {
        id: `ferry-${line.id}-${k + 1}`,
        name: `${line.name} ${k + 1}`,
        line: line.id,
        boat: { ...L.boat, label: line.name },
        cruise: L.cruise,
        crew: Array.from({ length: L.crew }, (_, j) => ({ name: `${line.name} ${j ? 'hand' : 'skipper'}${L.crew > 2 && j ? ` ${j}` : ''}`, role: j ? 'hand' : 'skipper' })),
        start: line.pattern === 'there-and-back' && k % 2 ? stops.length - 1 : 0,
        wait: 30,
        timetable: { schedules: line.schedules, firstWeekday: T.firstWeekday, ends, group: line.id },
      };
      // (its way: the drawn route its stations are on, there and back or round as the line runs; else planned between them)
      if (one) Object.assign(spec, { seaRoute: { ...one, loop: !back }, stops });
      else {
        // (its stations on several routes: each leg along the sea route both its ends stand on, else the planner's)
        const order = back ? [...S, ...S.slice(1, -1).reverse()] : S;
        const seq = back ? [...stops, ...stops.slice(1, -1).reverse()] : stops;
        const via = order.map((A, j) => {
          const B = order[(j + 1) % order.length];
          return A.route === B.route && A.route.kind === 'sea' ? A.route : null;
        });
        spec.route = { name: line.name, stops: seq, loop: true, via };
      }
      specs.push(spec);
    }
    lines.push(line.id);
  }
  return { specs, lines };
}

/**
 * An airport's layout in the 🚏 Station tool (Terrain › Polyline; FEAT-238 RT5, editor/transitTools.js hands it the
 * panel): an airport is put on an air route like any station (its gates its platforms); its runway, taxiways, apron
 * and gates are laid out by these parameters (world/transport/air/layout.js; the defaults src/files/rules/airports.json),
 * kept in the stop's `layout`, saved and undone with the terrain. A flight is a line through the airports (the panel's
 * Lines and timetables, its vehicle a plane or a helicopter).
 *
 *   airportFields(gui, S)          the next airport's layout (S.airport), when the kind picked is an airport
 *   airportStopFields(gui, q, set) a placed airport's layout (set(key, value): the stop's field changed, one undo step)
 *   nextAirportLayout(S)           the layout a new airport gets ({ length, gateSpacing, heading?, elev })
 */
import { normalizeAirportLayout } from '../world/transport/air/layout.js';

const DEG = Math.PI / 180;

/** The tool's own values for the next airport. */
const own = (S) => (S.airport ??= { length: normalizeAirportLayout().length, gateSpacing: normalizeAirportLayout().gateSpacing, heading: -1, elev: 0 });

export function nextAirportLayout(S) {
  const A = own(S);
  return normalizeAirportLayout({ length: A.length, gateSpacing: A.gateSpacing, heading: A.heading >= 0 ? A.heading * DEG : null, elev: A.elev });
}

export function airportFields(gui, S) {
  const A = own(S);
  const f = gui.addFolder('Airport layout (the next one)');
  f.add(A, 'length', 300, 5000, 50).name('Runway length (m)');
  f.add(A, 'gateSpacing', 15, 200, 1).name('Gate spacing (m)');
  f.add(A, 'heading', -1, 359, 1).name('Runway heading (° from east, clockwise; −1: along its route)');
  f.add(A, 'elev', -500, 9000, 1).name('Field height (m)');
  return f;
}

export function airportStopFields(gui, q, set) {
  const L = normalizeAirportLayout(q.layout ?? {});
  const view = { length: L.length, gateSpacing: L.gateSpacing, heading: L.heading == null ? -1 : Math.round(L.heading / DEG), elev: L.elev };
  const put = (key, fn = (v) => v) => (v) => set('layout', normalizeAirportLayout({ ...(q.layout ?? {}), [key]: fn(v) }));
  const f = gui.addFolder('Its layout (runway, gates)');
  f.add(view, 'length', 300, 5000, 50).name('Runway length (m)').onFinishChange(put('length'));
  f.add(view, 'gateSpacing', 15, 200, 1).name('Gate spacing (m)').onFinishChange(put('gateSpacing'));
  f.add(view, 'heading', -1, 359, 1).name('Runway heading (° from east, clockwise; −1: its route’s)').onFinishChange(put('heading', (v) => (v >= 0 ? v * DEG : null)));
  f.add(view, 'elev', -500, 9000, 1).name('Field height (m)').onFinishChange(put('elev'));
  return f;
}

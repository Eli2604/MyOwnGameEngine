/**
 * The Terrain mode's 🚏 Station tool (Terrain › Polyline; FEAT-238 RT1–RT2, editor/terrainMode.js): stations put on the
 * routes drawn in the terrain, and the scene's lines through them with their timetables.
 *
 *  - Click near a drawn route (a road, a railway, a sea or an air route): a station of the chosen kind is put on it,
 *    snapped to its line (world/transport/routes/routes.js snapToRoute: within reach of its edge, as a water structure snaps to
 *    its water path), named, with its platforms (berths, gates) and its dwell. It is kept in the route's record (its
 *    `stops`), so it moves with the route and is saved, undone and redone with the terrain.
 *  - The panel lists the stations of the picked route: rename one, its platforms and dwell, remove it.
 *  - Lines (scene.transport.lines, world/transport/routes/schedule.js): a new line through the picked route's stations in their
 *    order, with its vehicle kind and capacity, departures every N minutes between two times on a kind of day; the
 *    scene's lines listed with their stations and times, one removed. Saved with the scene, one undo step each.
 *    In Play the lines run (world/transport/routes/service.js; render/transit.js draws the vehicles).
 *
 * The 🚆 Routing pane (editor/routingPanel.js, FEAT-238 RT4) shows the network, a line's timetable as a table and its
 * time–distance graph, its stations reordered across routes, the departure boards and a time of day previewed.
 *
 *   placeStation(tm, q)        a station at terrain point q ([x, z]) on the nearest route (one undo step); → its stop | null
 *   stationPanel(tm, gui, P)   the tool's panel (lil-gui gui, the panel element P)
 *   addLine(scene, routes, routeId, o)   a new line through a route's stations: scene.transport kept clean (pure; tests)
 */
import { layerFor, encodeLayer, decodeLayer } from '../world/gen/terrain/terrainLayer.js';
import { snapToRoute, addStop, STOP_KINDS, STOP_OF_MODE, VEHICLE_KINDS, kindsOfMode, routeStops, MODE_OF_KIND, stopPlace } from '../world/transport/routes/routes.js';
import { normalizeSceneTransport, DAY_KINDS, PATTERNS } from '../world/transport/routes/schedule.js';
import { el } from '../ui/dom.js';
import { airportFields, airportStopFields, nextAirportLayout } from './airportTools.js';
import { seaStopAt, SEA_STOPS } from '../world/transport/sea/seaStops.js';

/** Every stop id of the scene's terrains (a new one's id kept unique in the scene). */
function takenIds(scene) {
  const out = new Set();
  for (const o of scene?.objects ?? []) {
    if (o?.type !== 'terrain' || !o.params?.layer) continue;
    for (const r of decodeLayer(o.params.layer)?.routes ?? []) for (const q of r.stops ?? []) out.add(q.id);
  }
  return out;
}

/** The tool's own values (kind, name, platforms, dwell; the line being made). */
function state(tm) {
  return (tm.station ??= { kind: 'busStop', name: '', platforms: 1, dwell: 20, pick: 0, stop: 0, line: { name: '', vehicle: 'bus', capacity: 0, every: 10, first: '06:00', last: '22:00', days: 'daily', pattern: 'there-and-back' } });
}

export function placeStation(tm, q) {
  const T = tm.cur();
  if (!T || !q) return null;
  const ed = tm.ed, C = ed.ctx;
  const D = layerFor(T.p);
  const S = state(tm);
  // (a sea route's quay is often well off the line its boats sail: farther, SEA_STOPS.reach)
  const hit = snapToRoute(D.routes ?? [], q[0], q[1], 8) ?? snapToRoute(D.routes ?? [], q[0], q[1], SEA_STOPS.reach, 'sea');
  if (!hit) {
    tm.hint(`No route near there: click on or beside a drawn road, railway or air route (within 8 m of its edge), or a sea route (within ${SEA_STOPS.reach} m).`);
    return null;
  }
  const k = D.routes.indexOf(hit.route);
  const mode = hit.route.mode ?? MODE_OF_KIND[hit.route.kind];
  const kind = STOP_KINDS[S.kind]?.modes.includes(mode) ? S.kind : null;
  const def = STOP_KINDS[kind ?? STOP_OF_MODE[mode] ?? 'busStop'];
  const n = routeStops(hit.route).length + 1;
  const name = S.name.trim() || `${hit.route.name} ${def.label.toLowerCase()} ${n}`;
  // (on a sea route: its moor point, the water alongside the quay clicked, and the way its boat lies there, WP-SEASTOP)
  const sea = mode === 'sea' ? seaStopAt(hit.route, q, tm.sea?.depthAt ? tm.sea.depthAt(T) : null) : null;
  if (sea) Object.assign(hit, { s: sea.s, lat: sea.lat });
  ed.snapshot();
  D.routes[k] = addStop(hit.route, { name, kind, s: hit.s, lat: hit.lat, ...(sea ? { heading: sea.heading } : {}), platforms: S.platforms, dwell: S.dwell, ...((kind ?? STOP_OF_MODE[mode]) === 'airport' ? { layout: nextAirportLayout(S) } : {}) }, takenIds(C.scene));
  const stop = D.routes[k].stops.find((x) => x.name === name && Math.abs(x.s - hit.s) < 0.01);
  T.ob.params.layer = encodeLayer(D);
  ed.rebuild();
  S.pick = k;
  S.name = '';
  tm.hint(`${STOP_KINDS[stop.kind].label} “${stop.name}” put on ${hit.route.name}, ${stop.s} m along it${sea ? `, moored at ${sea.moor[0]}, ${sea.moor[1]} (${Math.abs(stop.lat)} m off the line${sea.moved ? `, ${sea.moved} m from the click into water deep enough` : ''}), heading ${Math.round((sea.heading * 180) / Math.PI)}°` : ''}${kind ? '' : ` (a ${STOP_KINDS[stop.kind].label.toLowerCase()}: the kind its ${mode} route takes)`}.`);
  tm.refresh();
  return stop;
}

/** A change to the picked route's stops (fn(stops) → stops), saved as one undo step. */
function editStops(tm, k, fn) {
  const T = tm.cur();
  if (!T) return;
  const D = layerFor(T.p);
  const r = D.routes?.[k];
  if (!r) return;
  tm.ed.snapshot();
  D.routes[k] = { ...r, stops: fn((r.stops ?? []).map((q) => ({ ...q }))) };
  T.ob.params.layer = encodeLayer(D);
  tm.ed.rebuild();
  tm.refresh();
}

/**
 * A new line through the stations of route routeId in their order along it (o: name, vehicle, capacity, every, first,
 * last, days, pattern): scene.transport kept clean with it added. → the line, or null when the route has fewer than two.
 */
export function addLine(scene, routes, routeId, o = {}) {
  const r = routes.find((x) => x.id === routeId);
  const stops = r ? routeStops(r) : [];
  if (stops.length < 2) return null;
  const mode = r.mode ?? MODE_OF_KIND[r.kind];
  const kinds = kindsOfMode(mode);
  const kind = kinds.includes(o.vehicle) ? o.vehicle : kinds[0];
  const T = normalizeSceneTransport(scene.transport);
  const line = {
    name: String(o.name ?? '').trim() || `${r.name} line`,
    mode,
    vehicle: { kind, ...(o.capacity > 0 ? { capacity: +o.capacity } : {}) },
    stops: stops.map((q) => q.id),
    pattern: PATTERNS.includes(o.pattern) ? o.pattern : r.loop ? 'loop' : 'there-and-back',
    schedules: [{ days: DAY_KINDS.includes(o.days) ? o.days : 'daily', every: +o.every || 10, first: o.first ?? '06:00', last: o.last ?? '22:00' }],
    demand: o.demand ?? 30,
  };
  scene.transport = normalizeSceneTransport({ ...T, lines: [...T.lines, line] });
  return scene.transport.lines[scene.transport.lines.length - 1];
}

export function stationPanel(tm, gui, P) {
  const S = state(tm);
  const ed = tm.ed, C = ed.ctx;
  const T = tm.cur();
  const routes = T ? decodeLayer(T.p.layer)?.routes ?? [] : [];
  gui.add(S, 'kind', Object.fromEntries(Object.entries(STOP_KINDS).map(([k, d]) => [`${d.label} (${d.modes.join(', ')})`, k]))).name('Kind').onChange((k) => {
    Object.assign(S, { platforms: STOP_KINDS[k].platforms, dwell: STOP_KINDS[k].dwell });
    tm.refresh();
  });
  gui.add(S, 'name').name('Name (the next one)');
  gui.add(S, 'platforms', 1, 64, 1).name(S.kind === 'airport' ? 'Gates' : STOP_KINDS[S.kind]?.modes.includes('sea') ? 'Berths' : 'Platforms');
  gui.add(S, 'dwell', 0, 3600, 5).name('Dwell (s, the least stop)');
  // (an airport: its runway and gates laid out by parameters, WP-RT5: editor/airportTools.js)
  if (S.kind === 'airport') airportFields(gui, S);
  if (!routes.length) {
    P.append(el('p', { class: 'muted small' }, 'No route in this terrain yet: draw one with ⛙ Route, 🛤 Railway or a sea route, then click beside it.'));
    tm.hint('Draw a route first, then click beside it to put a station on it');
    return;
  }
  // the stations of a route
  S.pick = Math.max(0, Math.min(routes.length - 1, +S.pick || 0));
  const sf = gui.addFolder('Stations on a route');
  sf.add(S, 'pick', Object.fromEntries(routes.map((r, k) => [`${k + 1}. ${r.name} (${r.mode ?? r.kind})`, k]))).name('Route').onChange(() => ((S.stop = 0), tm.refresh()));
  const r = routes[S.pick];
  const stops = r.stops ?? [];
  if (stops.length) {
    S.stop = Math.max(0, Math.min(stops.length - 1, +S.stop || 0));
    sf.add(S, 'stop', Object.fromEntries(stops.map((q, j) => [`${j + 1}. ${q.name} (${q.s} m)`, j]))).name('Station').onChange(() => tm.refresh());
    const q = stops[S.stop];
    const view = { name: q.name, platforms: q.platforms, dwell: q.dwell };
    const set = (key) => (v) => editStops(tm, S.pick, (L) => L.map((x) => (x.id === q.id ? { ...x, [key]: v } : x)));
    sf.add(view, 'name').name('Name').onFinishChange(set('name'));
    sf.add(view, 'platforms', 1, 64, 1).name(q.kind === 'airport' ? 'Gates' : STOP_KINDS[q.kind]?.modes.includes('sea') ? 'Berths' : 'Platforms').onFinishChange(set('platforms'));
    sf.add(view, 'dwell', 0, 3600, 5).name('Dwell (s)').onFinishChange(set('dwell'));
    if (q.kind === 'airport') airportStopFields(sf, q, (key, v) => set(key)(v));
    // (a stop on a sea route: its moor point (its place off the line) and the way its boat lies there, WP-SEASTOP)
    if ((r.mode ?? MODE_OF_KIND[r.kind]) === 'sea') {
      const at = stopPlace(r, q);
      const sv = { heading: Math.round((at.heading * 180) / Math.PI), lat: q.lat };
      sf.add(sv, 'heading', -180, 180, 1).name('Heading (°, as the boat lies)').onFinishChange((v) => set('heading')((v * Math.PI) / 180));
      sf.add(sv, 'lat', -200, 200, 0.5).name('Moor point off the line (m, + left)').onFinishChange(set('lat'));
      P.append(el('p', { class: 'muted small' }, `${q.name}: moored at ${at.x}, ${at.z}, heading ${sv.heading}°. A line through stops on different sea routes sails the routes where it can and the sea planner’s way between them.`));
    }
    sf.add({ remove: () => editStops(tm, S.pick, (L) => L.filter((x) => x.id !== q.id)) }, 'remove').name('Remove this station');
  } else if (routeStops(r).length) {
    sf.add({ n: routeStops(r).map((x) => x.name).join(' · ') }, 'n').name('At its ends (its old station)').disable();
  }
  // the scene's lines
  const lf = gui.addFolder('Lines and timetables');
  const L = S.line;
  const kinds = kindsOfMode(r.mode ?? MODE_OF_KIND[r.kind]);
  if (!kinds.includes(L.vehicle)) L.vehicle = kinds[0];
  lf.add(L, 'name').name('New line’s name');
  lf.add(L, 'vehicle', Object.fromEntries(kinds.map((k) => [VEHICLE_KINDS[k].label, k]))).name('Vehicle');
  lf.add(L, 'capacity', 0, 2000, 1).name('Capacity (0: its kind’s)');
  lf.add(L, 'every', 1, 240, 1).name('Every (minutes)');
  lf.add(L, 'first').name('First departure (hh:mm)');
  lf.add(L, 'last').name('Last departure (hh:mm)');
  lf.add(L, 'days', DAY_KINDS).name('Days');
  lf.add(L, 'pattern', PATTERNS).name('Runs');
  lf.add({
    make: () => {
      if (routeStops(r).length < 2) return tm.hint(`${r.name} has fewer than two stations: put them on it first.`);
      ed.snapshot();
      const line = addLine(C.scene, routes, r.id, L);
      ed.rebuild();
      tm.hint(`${line.name}: ${line.stops.length} stations, every ${L.every} min ${L.first}–${L.last} (${L.days}). It runs in Play.`);
      L.name = '';
      tm.refresh();
    },
  }, 'make').name(`+ Line through ${r.name}’s stations`);
  const lines = normalizeSceneTransport(C.scene?.transport).lines;
  if (lines.length) {
    S.lineK = Math.max(0, Math.min(lines.length - 1, +S.lineK || 0));
    lf.add(S, 'lineK', Object.fromEntries(lines.map((l, j) => [`${j + 1}. ${l.name} (${l.vehicle.kind})`, j]))).name('Line').onChange(() => tm.refresh());
    const l = lines[S.lineK];
    const times = l.schedules.map((q) => (q.times ? q.times.join(' ') : `every ${q.every} min ${q.first}–${q.last}`) + ` (${q.days})`).join('; ');
    P.append(el('p', { class: 'muted small' }, `${l.name}: ${l.stops.map((q) => q.station).join(' → ')} · ${times} · ${l.vehicle.kind}, ${l.vehicle.capacity} places`));
    lf.add({
      remove: () => {
        ed.snapshot();
        C.scene.transport = normalizeSceneTransport({ ...C.scene.transport, lines: lines.filter((x) => x.id !== l.id) });
        ed.rebuild();
        tm.refresh();
      },
    }, 'remove').name('Remove this line');
  }
  if (ed.routingPanel) gui.add({ open: () => ed.routingPanel.toggle() }, 'open').name('🚆 Routing pane: timetables, boards, preview');
  tm.hint('Click beside a drawn route to put a station on it (it snaps to the route) · pick a route for its stations · make a line through them with its timetable');
}

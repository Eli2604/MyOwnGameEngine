/**
 * The 🚆 Routing pane (FEAT-238 RT4; its button in the scene's tools, beside ⚙ Logic): the scene's transport network
 * (its routes by kind, their stations), a station's departure board, a line's stations (reordered, one put in from
 * any route, one taken out: each one undo step of the scene), its timetable as a table and its time–distance graph,
 * a time of day to preview the service at (the vehicles placed in the view where the service has them then), and in
 * Play the live counts (vehicles, on-time share, average delay, passengers waiting) and the road traffic's (WP-RT3's
 * hook, world/transport/routes/routing.js registerRoadTraffic: average speed, queues; a road's density curve and mix).
 *
 * The data is world/transport/routes/routing.js's (networkOf, lineTable, timeDistance, graphPaths, departures, liveCounts,
 * previewService); stations and lines are made with Terrain › Polyline › 🚏 Station (editor/transitTools.js) or the
 * assistant's transport tools (editor/assistantTransport.js).
 *
 *   mountRoutingPanel(el, o) → { el, refresh(), tick(), state }
 *     o: { scene() → the scene, routes() → its routes in the world's frame, live() → the running service or null,
 *          clock() → the clock now (s), preview(t | null) (the view shows the service at t; null: no preview),
 *          editTransport(fn(transport) → transport) (one undo step), world() → the world (the road traffic's counts),
 *          editRoadTraffic(routeId, { scale | on | reset }) (a road's density slider: one undo step, live in Play) }
 *   RoutingPanel(ed)   the pane in the editor (module 'scene', id 'routing'), refreshed twice a second while open
 *
 * No three.js; the DOM only (test/transportRouting.test.js drives it with test/fakeDom.js).
 */
import { el as el0 } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { networkOf, lineTable, timeDistance, graphPaths, departures, liveCounts, previewService, moveLineStop, insertLineStop, removeLineStop, roadTraffic, vehicleLabel } from '../world/transport/routes/routing.js';
import '../world/transport/routes/roadTrafficHook.js'; // (the road traffic's side of the hook: WP-RT3)
import { hhmm, DAY } from '../world/transport/routes/schedule.js';
import { sceneTransitRoutes } from '../world/transport/routes/transitRoutes.js';
import { yearSeconds } from '../sim/clock.js';

/** ui/dom.js el, its data- attributes in its dataset too (test/fakeDom.js finds them there). */
function el(tag, attrs = {}, ...kids) {
  const e = el0(tag, attrs, ...kids);
  for (const [k, v] of Object.entries(attrs ?? {})) if (k.startsWith('data-') && v != null && e.dataset) e.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v);
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, v);
    if (k.startsWith('data-') && e.dataset) e.dataset[k.slice(5)] = String(v);
  }
  return e;
}
function select(role, options, value, onchange) {
  const s = el('select', { 'data-role': role });
  for (const [label, v] of options) {
    const o = el('option', { value: v }, label);
    o.value = v;
    if (String(v) === String(value)) o.selected = true;
    s.append(o);
  }
  s.value = value ?? options[0]?.[1] ?? '';
  s.addEventListener('change', () => onchange(s.value));
  return s;
}
const MODE_LABEL = { rail: '🛤 Rail', road: '🚌 Road', sea: '⛴ Sea', air: '✈ Air' };
const DIR_COLOUR = ['#e8b03a', '#5aa7e8'];
/** How many trips the table shows at once (from the time of day on). */
export const TABLE_TRIPS = 8;
/** The graph's window: from half an hour before the time of day, this long (s). */
export const GRAPH_SPAN = 3 * 3600;

export function mountRoutingPanel(root, o) {
  const state = { station: null, line: null, dir: 0, tod: 8 * 3600, previewing: false, road: null };
  const clockDay = () => Math.floor((o.clock?.() ?? 0) / DAY) * DAY;
  const at = () => clockDay() + state.tod;
  let previewSvc = null;
  const svcNow = () => {
    const live = o.live?.();
    if (live) return live;
    // (not playing: the service at the time of day, made again when the time or the lines change)
    const S = o.scene();
    const key = `${at()}|${JSON.stringify(S?.transport ?? null)}|${JSON.stringify(o.routes().map((r) => [r.id, r.points, r.stops]))}`;
    if (!previewSvc || previewSvc.key !== key) previewSvc = { key, svc: previewService(o.routes(), S?.transport, at(), o.year?.()) };
    return previewSvc.svc;
  };

  function refresh() {
    const S = o.scene();
    const routes = o.routes();
    const N = networkOf(routes, S?.transport);
    const live = o.live?.();
    root.replaceChildren(el('h3', {}, '🚆 Routing', el('span', { class: 'muted small' }, live ? ' · live' : ` · preview ${hhmm(state.tod)}`)));
    if (!N.routes.length) {
      root.append(el('p', { class: 'muted small' }, 'No route yet: draw a road, a railway or a sea route in ⛰ Terrain (Polyline), put stations on it with 🚏 Station, then make a line through them. The assistant can too (layRoute, makeLine).'));
      return;
    }
    // ---- the time of day (the preview), or the live counts in Play
    if (!live) {
      const row = el('div', { class: 'row' });
      const range = el('input', { type: 'range', min: 0, max: DAY - 300, step: 300, 'data-role': 'tod', class: 'grow' });
      range.value = state.tod;
      const out = el('span', { 'data-role': 'todText' }, hhmm(state.tod));
      range.addEventListener('input', () => ((state.tod = +range.value), (out.textContent = hhmm(state.tod))));
      range.addEventListener('change', () => ((state.tod = +range.value), state.previewing && o.preview?.(at()), refresh()));
      const cb = el('input', { type: 'checkbox', 'data-role': 'previewOn', title: 'The vehicles placed in the view where the service has them at this time' });
      cb.checked = state.previewing;
      cb.addEventListener('change', () => ((state.previewing = !!cb.checked), o.preview?.(state.previewing ? at() : null)));
      row.append(el('span', {}, 'Time of day'), range, out, el('label', { class: 'small' }, cb, ' show in the view'));
      root.append(row);
    } else root.append(countsBox(live));
    root.append(trafficBox());
    // ---- the network
    root.append(el('h4', {}, 'Network'));
    for (const [mode, list] of Object.entries(N.modes)) {
      if (!list.length) continue;
      const box = el('div', { 'data-role': `mode-${mode}` }, el('b', {}, MODE_LABEL[mode] ?? mode));
      for (const r of list) box.append(el('div', { class: 'small', 'data-role': 'route' }, `${r.name} (${(r.length / 1000).toFixed(r.length < 10000 ? 2 : 1)} km${r.loop ? ', loop' : ''}): `, r.stations.length ? r.stations.map((q) => q.name).join(' · ') : el('span', { class: 'muted' }, 'no stations')));
      root.append(box);
    }
    // ---- a station's board
    if (N.stations.length) {
      if (!N.stations.some((q) => q.id === state.station)) state.station = N.stations[0].id;
      root.append(el('h4', {}, 'Departures'));
      root.append(el('div', { class: 'row' }, select('station', N.stations.map((q) => [`${q.name} (${q.label}${q.lines.length ? `: ${q.lines.join(', ')}` : ''})`, q.id]), state.station, (v) => ((state.station = v), refresh()))));
      root.append(boardBox());
    }
    // ---- a line: its stations, timetable and graph
    root.append(el('h4', {}, 'Lines'));
    if (!N.lines.length) {
      root.append(el('p', { class: 'muted small' }, 'No line yet: 🚏 Station › Lines and timetables makes one through a route’s stations.'));
      return;
    }
    if (!N.lines.some((l) => l.id === state.line)) state.line = N.lines[0].id;
    const L = N.lines.find((l) => l.id === state.line);
    root.append(el('div', { class: 'row' }, select('line', N.lines.map((l) => [`${l.name} (${vehicleLabel(l.vehicle)})`, l.id]), state.line, (v) => ((state.line = v), (state.dir = 0), refresh()))));
    root.append(el('p', { class: 'muted small' }, `${vehicleLabel(L.vehicle)}, ${L.capacity} places · ${L.pattern} · ${L.timetable}`));
    root.append(stopsBox(L, N));
    const table = lineTable(routes, S?.transport, L.id, { day: Math.floor(at() / DAY), year: o.year?.() });
    if (table?.errors?.length) root.append(el('p', { class: 'bad small' }, table.errors.join('; ')));
    if (table?.dirs?.length) {
      state.dir = Math.min(state.dir, table.dirs.length - 1);
      if (table.dirs.length > 1) root.append(el('div', { class: 'row' }, select('dir', table.dirs.map((D) => [`${D.order[0]} → ${D.order[D.order.length - 1]}`, D.dir]), state.dir, (v) => ((state.dir = +v), refresh()))));
      root.append(tableBox(table.dirs[state.dir]));
      root.append(graphBox(table));
    }
  }

  /** A line's stations: ↑ ↓ to reorder, ✕ to take one out, + one from any route. */
  function stopsBox(L, N) {
    const box = el('div', { 'data-role': 'stops' });
    const edit = (fn) => o.editTransport?.((T) => fn(T) ?? T) && refresh();
    L.stationIds.forEach((id, i) => {
      box.append(el('div', { class: 'row small', 'data-role': 'stop' },
        el('span', { class: 'grow' }, `${i + 1}. ${L.stations[i]}`),
        el('button', { 'data-role': 'up', disabled: i === 0, title: 'Earlier on the line', onclick: () => edit((T) => moveLineStop(T, L.id, i, i - 1)) }, '↑'),
        el('button', { 'data-role': 'down', disabled: i === L.stationIds.length - 1, title: 'Later on the line', onclick: () => edit((T) => moveLineStop(T, L.id, i, i + 1)) }, '↓'),
        el('button', { 'data-role': 'drop', disabled: L.stationIds.length <= 2, title: 'Take it off the line', onclick: () => edit((T) => removeLineStop(T, L.id, i)) }, '✕')));
    });
    const others = N.stations.filter((q) => !L.stationIds.includes(q.id));
    if (others.length) {
      let pick = others[0].id;
      box.append(el('div', { class: 'row small' }, select('addStop', others.map((q) => [`${q.name} (${q.route})`, q.id]), pick, (v) => (pick = v)), el('button', { 'data-role': 'add', onclick: () => edit((T) => insertLineStop(T, L.id, pick)) }, '+ at the end')));
    }
    return box;
  }

  /** The timetable as a table: the stations down, the trips across (from the time of day on, TABLE_TRIPS of them). */
  function tableBox(D) {
    const t = at();
    const trips = D.trips.filter((q) => q.times[q.times.length - 1].arr >= t).slice(0, TABLE_TRIPS);
    const tbl = el('table', { class: 'small', 'data-role': 'timetable' });
    tbl.append(el('tr', {}, el('th', {}, 'Station'), ...trips.map((q) => el('th', {}, hhmm(q.dep)))));
    D.order.forEach((name, k) => {
      tbl.append(el('tr', {}, el('td', {}, name), ...trips.map((q) => {
        const s = q.times[k];
        const text = k === 0 ? hhmm(s.dep) : k === q.times.length - 1 ? hhmm(s.arr) : s.dep - s.arr >= 60 ? `${hhmm(s.arr)}–${hhmm(s.dep)}` : hhmm(s.dep);
        return el('td', {}, text);
      })));
    });
    if (!trips.length) return el('p', { class: 'muted small', 'data-role': 'timetable' }, `No more trips this way after ${hhmm(t)}.`);
    return tbl;
  }

  /** The time–distance graph: time across (half an hour before the time of day, GRAPH_SPAN long), the stations down. */
  function graphBox(table) {
    const W = 360, H = Math.max(80, Math.min(220, 24 * table.stations.length)), PAD = 70;
    const t0 = at() - 1800;
    const G = graphPaths(timeDistance(table), { w: W, h: H, t0, t1: t0 + GRAPH_SPAN });
    const s = svg('svg', { width: W + PAD + 4, height: H + 18, viewBox: `0 -4 ${W + PAD + 4} ${H + 22}`, 'data-role': 'graph' });
    const g = svg('g', { transform: `translate(${PAD} 0)` });
    for (const r of G.rows) {
      g.append(svg('line', { x1: 0, x2: W, y1: r.y, y2: r.y, stroke: 'rgba(255,255,255,0.15)' }));
      const tx = svg('text', { x: -4, y: r.y + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' });
      tx.textContent = r.name.slice(0, 14);
      g.append(tx);
    }
    for (const k of G.ticks) {
      g.append(svg('line', { x1: k.x, x2: k.x, y1: 0, y2: H, stroke: 'rgba(255,255,255,0.1)' }));
      const tx = svg('text', { x: k.x, y: H + 12, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' });
      tx.textContent = k.label;
      g.append(tx);
    }
    // (the time of day: a red line)
    const nx = (1800 / GRAPH_SPAN) * W;
    g.append(svg('line', { x1: nx, x2: nx, y1: 0, y2: H, stroke: '#ff7a6b' }));
    for (const p of G.paths) g.append(svg('path', { d: p.d, fill: 'none', stroke: DIR_COLOUR[p.dir] ?? '#fff', 'stroke-width': 1.4 }));
    s.append(g);
    return el('div', { class: 'routingGraph' }, s);
  }

  function boardBox() {
    const box = el('div', { 'data-role': 'board' });
    fillBoard(box);
    return box;
  }
  function fillBoard(box) {
    const svc = svcNow();
    const rows = departures(svc, state.station, o.live?.() ? svc.t : at(), 6);
    if (!rows.length) return box.replaceChildren(el('p', { class: 'muted small' }, 'No departures from here (no line calls, or none after this time).'));
    const tbl = el('table', { class: 'small board' }, el('tr', {}, el('th', {}, 'Time'), el('th', {}, 'Line'), el('th', {}, 'To'), el('th', {}, '')));
    for (const r of rows) tbl.append(el('tr', { 'data-role': 'departure' }, el('td', {}, r.time), el('td', {}, r.line), el('td', {}, r.to), el('td', { class: r.delay ? 'warn' : 'good' }, r.delay ? `+${r.delay} min (${r.expected})` : 'on time')));
    box.replaceChildren(tbl);
  }

  function countsBox(svc) {
    const box = el('div', { 'data-role': 'counts', class: 'small' });
    fillCounts(box, svc);
    return box;
  }
  function fillCounts(box, svc) {
    const C = liveCounts(svc);
    if (!C) return box.replaceChildren();
    box.replaceChildren(
      el('div', {}, `${C.vehicles} vehicles (${C.running} running, ${C.atStations} at stations) · on time ${C.onTime == null ? '–' : `${Math.round(C.onTime * 100)} %`} · average delay ${Math.round(C.avgDelay)} s (the last hour) · ${C.waiting} waiting · ${C.boarded} boarded`),
      ...C.byLine.map((b) => el('div', { class: 'muted' }, `${b.line}: ${b.vehicles} vehicles, ${b.running} running, average delay ${Math.round(b.avgDelay)} s`)),
    );
  }

  /** The road traffic (WP-RT3's hook): its live counts in Play, a road's density curve and mix. */
  function trafficBox() {
    const box = el('div', { 'data-role': 'traffic', class: 'small' });
    const api = roadTraffic();
    if (!api) {
      box.append(el('span', { class: 'muted' }, 'Road traffic (a road’s density over the day and its mix, average speed, queues): with the traffic package (WP-RT3).'));
      return box;
    }
    const live = o.live?.();
    const C = live ? api.counts?.(o.world?.()) : null;
    if (C) box.append(el('div', { 'data-role': 'trafficCounts' }, `Traffic: average speed ${((C.avgSpeed ?? 0) * 3.6).toFixed(0)} km/h · ${C.queues?.length ? C.queues.map((q) => `${q.name ?? q.route} queue ${Math.round(q.length)} m`).join(' · ') : 'no queues'}`));
    const roads = o.routes().filter((r) => (r.mode ?? 'road') === 'road');
    if (api.read && roads.length) {
      if (!roads.some((r) => r.id === state.road)) state.road = roads[0].id;
      box.append(el('div', { class: 'row' }, 'Road ', select('road', roads.map((r) => [r.name, r.id]), state.road, (v) => ((state.road = v), refresh()))));
      const T = api.read(o.scene(), state.road);
      if (T?.density?.length) {
        const max = Math.max(1, ...T.density);
        const bars = svg('svg', { width: 240, height: 40, 'data-role': 'density' });
        T.density.forEach((v, k) => bars.append(svg('rect', { x: k * 10, y: 40 - (36 * v) / max, width: 8, height: (36 * v) / max, fill: k === Math.floor(state.tod / 3600) ? '#e8b03a' : 'rgba(255,255,255,0.45)' })));
        box.append(el('div', {}, `Density (vehicles an hour, peak ${Math.round(max)})`), bars);
      }
      if (T?.mix) box.append(el('div', { class: 'muted' }, `Mix: ${Object.entries(T.mix).map(([k, v]) => `${k} ${Math.round(v * 100)} %`).join(', ')}`));
      if (T && api.write) box.append(densityRow(T));
    }
    return box;
  }

  /**
   * A road's density slider (WP-TRAFFIC2): × its curve over the day (0: none), traffic on or off, back to the
   * defaults; each change one undo step of the scene, live in Play (o.editRoadTraffic).
   */
  function densityRow(T) {
    const write = (v) => (o.editRoadTraffic ? o.editRoadTraffic(state.road, v) : roadTraffic().write(o.scene(), state.road, v, { world: o.world?.() })) && refresh();
    const peak = Math.max(0, ...T.density);
    const none = !T.on || T.scale === 0;
    const range = el('input', { type: 'range', min: 0, max: T.max ?? 3, step: 0.05, 'data-role': 'densityScale', class: 'grow', title: 'The road’s density: × its curve over the day (0: no traffic)' });
    range.value = T.scale;
    range.disabled = !T.on;
    const out = el('span', { 'data-role': 'densityText' }, none ? 'none' : `× ${(+T.scale).toFixed(2)} (peak ${Math.round(peak * T.scale)} an hour)`);
    range.addEventListener('input', () => (out.textContent = +range.value === 0 ? 'none' : `× ${(+range.value).toFixed(2)} (peak ${Math.round(peak * range.value)} an hour)`));
    range.addEventListener('change', () => write({ scale: +range.value }));
    const on = el('input', { type: 'checkbox', 'data-role': 'trafficOn', title: 'Traffic on this road (off: none, its density kept)' });
    on.checked = !!T.on;
    on.addEventListener('change', () => write({ on: !!on.checked }));
    const row = el('div', { class: 'row', 'data-role': 'densityRow' }, el('label', { class: 'small' }, on, ' traffic'), range, out);
    if (!T.default) row.append(el('button', { 'data-role': 'densityReset', title: 'Not set: the defaults (every road has them unless it says none)', onclick: () => write({ reset: true }) }, 'defaults'));
    else row.append(el('span', { class: 'muted small' }, ' (the defaults)'));
    return row;
  }

  /** While open: the live counts and the board again (in Play). */
  function tick() {
    const live = o.live?.();
    if (!live) return;
    const c = root.querySelector('[data-role="counts"]');
    if (c) fillCounts(c, live);
    else return refresh();
    const b = root.querySelector('[data-role="board"]');
    if (b) fillBoard(b);
  }

  refresh();
  return { el: root, refresh, tick, state };
}

/** The pane in the editor: 🚆 Routing in the scene's tools. */
export class RoutingPanel {
  constructor(ed) {
    this.ed = ed;
    this.btn = el('button', { class: 'sceneRouting', title: 'The scene’s routes, stations, lines and timetables; departures; a time of day previewed; live counts in Play (FEAT-238)', onclick: () => this.toggle() }, '🚆 Routing');
    (ed.sceneTools ?? ed.bar)?.append?.(this.btn);
    this.panel = el('div', { id: 'routingPanel', hidden: true });
    document.body.append(this.panel);
    registerPane(this.panel, { module: 'scene', id: 'routing', label: 'Routing', side: 'float', sides: ['left', 'right', 'float'], onChange: (hidden) => (hidden ? this.stop() : this.start()) });
    const C = () => ed.ctx;
    this.ui = mountRoutingPanel(this.panel, {
      scene: () => C().scene,
      // (a world of places with lines, the region's: every place's routes in this one's frame, FEAT-272)
      routes: () => sceneTransitRoutes(C().scene),
      live: () => (C().state?.running ? C().sim?.world?.transit?.svc ?? null : null),
      world: () => C().sim?.world ?? null,
      clock: () => yearSeconds(C().weather?.()) ?? 0,
      // (the world's year: the first weekday by the calendar, WP-TR2)
      year: () => C().weather?.()?.year ?? 2026,
      preview: (t) => {
        const w = C().sim?.world;
        if (!w?.transit) return;
        w.transit.svc = t == null ? null : previewService(w.transit.routes, w.transit.transport, t, C().weather?.()?.year ?? 2026);
      },
      // (a road's density slider, on/off, defaults: one undo step, live in Play: world/transport/routes/roadTrafficHook.js)
      editRoadTraffic: (routeId, v) => {
        const api = roadTraffic();
        if (!api?.write) return false;
        ed.snapshot();
        return api.write(C().scene, routeId, v, { world: C().sim?.world });
      },
      editTransport: (fn) => {
        const next = fn(C().scene.transport);
        if (!next) return false;
        ed.snapshot();
        C().scene.transport = next;
        ed.rebuild();
        return true;
      },
    });
    this.timer = null;
  }

  toggle() {
    this.panel.hidden = !this.panel.hidden;
    if (this.panel.hidden) this.hide();
    else (this.ui.refresh(), this.start());
  }

  hide() {
    this.panel.hidden = true;
    this.stop();
    // (its preview away: the view shows no vehicles outside Play)
    if (this.ui.state.previewing) (this.ui.state.previewing = false), this.ed.ctx.sim?.world?.transit && !this.ed.ctx.state?.running && (this.ed.ctx.sim.world.transit.svc = null);
  }

  start() {
    if (this.timer || this.panel.hidden) return;
    this.timer = setInterval(() => (this.panel.hidden ? this.stop() : this.ui.tick()), 500);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}

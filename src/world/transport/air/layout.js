/**
 * An airport's layout (FEAT-238 RT5; no three.js, no DOM): its runways, taxiways, apron and gates (stands). An airport
 * is a stop of kind 'airport' on an air route (world/transport/routes/routes.js); its optional `layout` (kept in the stop,
 * saved with the terrain) gives the parameters it is laid out by, or a layout of its own (`custom`):
 *
 *   layout: { length, width,          the runway (m)
 *             offset, taxiway, apron, its centre line, the parallel taxiway and the apron's taxilane this far to the
 *                                    right of the airport's place (m)
 *             gateSpacing, pushback, the gates along the apron (their number: the stop's platforms) and how far a
 *                                    tug pushes an aircraft back from its gate onto the taxilane (m)
 *             exits,                 the runway's exits to the taxiway (beside its two ends)
 *             heading,               the runway's direction (rad, atan2(dz, dx) as the routes'); null: its route's there
 *             elev,                  the field's height (m)
 *             custom }               a layout of its own in the airport's frame (u along the heading, v to its left, m):
 *                                    { runways: [{ id, start: [u, v], end: [u, v], width }],
 *                                      taxi: { nodes: { id: [u, v] }, edges: [[a, b], …] },
 *                                      gates: [{ id, at: [u, v], node }]   (node: where its pushback ends),
 *                                      ends: { runwayId: { start: node, end: node } }   (its holding points),
 *                                      exits: { runwayId: [node, …] },
 *                                      apron?, terminal?: [[u, v], …] (their footprints; else beside the gates) }
 *             object                 a placed 📦 airport's library id (world/transport/routes/transitRoutes.js placedAirportRoutes:
 *                                    its buildings are that object's, the terminal not drawn as a box)
 *   The parameters' defaults are src/files/rules/airports.json `layout`.
 *
 *   normalizeAirportLayout(L)        the layout kept clean (a stop's `layout`)
 *   airportLayout(stop, route)       its geometry in the route's frame:
 *        { id, name, elev, heading, place: [x, z],
 *          runways: [{ id, start, end, width, length, dir: [dx, dz], ends: { start: node, end: node }, exits: [{ node, u }] }],
 *          taxi: { nodes: { id: [x, z] }, edges }, gates: [{ id, at, heading, pushTo, node }], apron: [[x, z] × 4],
 *          terminal: [[x, z] × 4] }
 */
import RULES from '../../../files/rules/airports.json' with { type: 'json' };
import { stopPlace } from '../routes/routes.js';

const D = RULES.layout;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = (v) => Math.round(v * 100) / 100;

const isPt = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]);
const pt = (p) => [r2(+p[0]), r2(+p[1])];

/** A custom layout kept clean (dropped when it has no runway). */
function normalizeCustom(c) {
  if (!c || typeof c !== 'object') return null;
  const runways = (Array.isArray(c.runways) ? c.runways : []).filter((r) => isPt(r?.start) && isPt(r?.end)).map((r, k) => ({ id: String(r.id ?? `R${k + 1}`), start: pt(r.start), end: pt(r.end), width: clampN(num(r.width, D.width), 10, 100) }));
  if (!runways.length) return null;
  const nodes = {};
  for (const [id, p] of Object.entries(c.taxi?.nodes ?? {})) if (isPt(p)) nodes[id] = pt(p);
  const edges = (Array.isArray(c.taxi?.edges) ? c.taxi.edges : []).filter((e) => Array.isArray(e) && nodes[e[0]] && nodes[e[1]]).map((e) => [String(e[0]), String(e[1])]);
  const gates = (Array.isArray(c.gates) ? c.gates : []).filter((g) => isPt(g?.at) && nodes[g.node]).map((g, k) => ({ id: String(g.id ?? `G${k + 1}`), at: pt(g.at), node: String(g.node) }));
  const ends = {}, exits = {};
  for (const r of runways) {
    const e = c.ends?.[r.id];
    if (e && nodes[e.start] && nodes[e.end]) ends[r.id] = { start: String(e.start), end: String(e.end) };
    exits[r.id] = (Array.isArray(c.exits?.[r.id]) ? c.exits[r.id] : []).filter((n) => nodes[n]).map(String);
  }
  // (its apron and terminal's footprints, to draw: polygons of [u, v] (WP-AIR2: a placed airport's own))
  const poly = (P) => (Array.isArray(P) && P.length >= 3 && P.every(isPt) ? P.map(pt) : null);
  const apron = poly(c.apron), terminal = poly(c.terminal);
  return { runways, taxi: { nodes, edges }, gates, ends, exits, ...(apron ? { apron } : {}), ...(terminal ? { terminal } : {}) };
}

/** A stop's layout kept clean. */
export function normalizeAirportLayout(L = {}) {
  const out = {
    length: r2(clampN(num(L.length, D.length), 300, 5000)),
    width: r2(clampN(num(L.width, D.width), 10, 100)),
    offset: r2(clampN(num(L.offset, D.offset), 60, 2000)),
    taxiway: r2(clampN(num(L.taxiway, D.taxiway), 30, 1900)),
    apron: r2(clampN(num(L.apron, D.apron), 10, 300)),
    gateSpacing: r2(clampN(num(L.gateSpacing, D.gateSpacing), 15, 200)),
    pushback: r2(clampN(num(L.pushback, D.pushback), 10, 200)),
    exits: Math.round(clampN(num(L.exits, D.exits), 1, 12)),
    heading: L.heading == null || L.heading === '' || !Number.isFinite(+L.heading) ? null : r2(+L.heading * 1000) / 1000,
    elev: r2(clampN(num(L.elev, 0), -500, 9000)),
  };
  // (the taxiway between the runway and the apron)
  out.taxiway = clampN(out.taxiway, out.pushback + 10, out.offset - out.width / 2 - 10);
  const custom = normalizeCustom(L.custom);
  if (custom) out.custom = custom;
  // (a placed 📦 airport's library id: its buildings are its object's, not drawn as a box: world/transport/routes/transitRoutes.js)
  if (typeof L.object === 'string' && L.object) out.object = L.object.slice(0, 160);
  return out;
}

/** The layout made from its parameters in the airport's frame (u along, v left): runway, taxiway, apron, gates (exported: an
 * airport converted into objects keeps it as its own, world/gen/airport/airportConvert.js). */
export function laidOut(L, gates) {
  const half = L.length / 2;
  const nodes = {}, edges = [];
  const R = { id: 'R1', start: [-half, -L.offset], end: [half, -L.offset], width: L.width };
  // the taxiway: a node at each runway end (its holding points), at each exit and abeam each gate, chained along it
  const tw = [];
  const twNode = (u) => {
    let n = tw.find((q) => Math.abs(q.u - u) < 1);
    if (!n) tw.push((n = { id: `T${tw.length + 1}`, u }));
    return n.id;
  };
  const endS = twNode(-half), endE = twNode(half);
  const exitIds = [];
  for (let k = 1; k < L.exits + 1; k++) exitIds.push(twNode(-half + (L.length * k) / (L.exits + 1)));
  const gs = [];
  for (let i = 0; i < gates; i++) {
    const u = (i - (gates - 1) / 2) * L.gateSpacing;
    const p = `P${i + 1}`;
    nodes[p] = [u, -L.pushback];
    edges.push([p, twNode(u)]);
    if (i) edges.push([`P${i}`, p]);
    gs.push({ id: `G${i + 1}`, at: [u, 0], node: p });
  }
  tw.sort((a, b) => a.u - b.u);
  for (const q of tw) nodes[q.id] = [q.u, -L.taxiway];
  for (let i = 1; i < tw.length; i++) edges.push([tw[i - 1].id, tw[i].id]);
  return { runways: [R], taxi: { nodes, edges }, gates: gs, ends: { R1: { start: endS, end: endE } }, exits: { R1: [endS, ...exitIds, endE] } };
}

/** An airport's geometry in its route's frame (see the head of this file). */
export function airportLayout(stop, route) {
  const L = normalizeAirportLayout(stop?.layout ?? {});
  const P = stopPlace(route, stop);
  const h = L.heading ?? P.heading;
  const ux = Math.cos(h), uz = Math.sin(h);
  // (its left: (dz, −dx), as routes.js pointAt)
  const lx = uz, lz = -ux;
  const W = ([u, v]) => [r2(P.x + u * ux + v * lx), r2(P.z + u * uz + v * lz)];
  const C = L.custom ?? laidOut(L, Math.max(1, stop?.platforms ?? 4));
  const nodes = {};
  for (const [id, p] of Object.entries(C.taxi.nodes)) nodes[id] = W(p);
  const runways = C.runways.map((r) => {
    const s = W(r.start), e = W(r.end);
    const len = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
    const dir = [(e[0] - s[0]) / len, (e[1] - s[1]) / len];
    const ex = (C.exits?.[r.id] ?? []).map((node) => ({ node, u: (nodes[node][0] - s[0]) * dir[0] + (nodes[node][1] - s[1]) * dir[1] })).sort((a, b) => a.u - b.u);
    return { id: `${stop.id}/${r.id}`, start: s, end: e, width: r.width, length: len, dir, ends: C.ends?.[r.id] ?? { start: ex[0]?.node, end: ex[ex.length - 1]?.node }, exits: ex };
  });
  const gates = C.gates.map((g) => {
    const at = W(g.at), to = nodes[g.node];
    // (nose in: facing from its pushback's end to the gate)
    return { id: g.id, at, pushTo: to.slice(), node: g.node, heading: Math.atan2(at[1] - to[1], at[0] - to[0]) };
  });
  // the apron and the terminal beside it (to draw)
  const us = C.gates.map((g) => g.at[0]);
  const u0 = Math.min(...us) - L.gateSpacing * 0.6, u1 = Math.max(...us) + L.gateSpacing * 0.6;
  const apron = C.apron ? C.apron.map(W) : [W([u0, 12]), W([u1, 12]), W([u1, -L.pushback - 20]), W([u0, -L.pushback - 20])];
  const terminal = C.terminal ? C.terminal.map(W) : [W([u0, 18]), W([u1, 18]), W([u1, 48]), W([u0, 48])];
  return { id: stop.id, name: stop.name, elev: L.elev, heading: h, place: [P.x, P.z], runways, taxi: { nodes, edges: C.taxi.edges }, gates, apron, terminal, layout: L };
}

#!/usr/bin/env node
/**
 * The transport service's own objects (FEAT-238, WP-TR2), modelled part by part here (own geometry: no outside asset)
 * and written to the 📦 library as their files, which are then their source:
 *
 *   vehicles/rail/tram             one section of a low-floor tram (a tram is three of them, each on the line behind
 *                                  the one before: render/transit.js), its frame x forward, y up from the rail
 *   ships/ships/ferry             a small passenger ferry (40 m, two decks of saloons, a wheelhouse, a funnel), its
 *                                  frame x to the bow, y up from its keel (its draught: the rig's tuning)
 *   props/signs/departure-board  a station's departure board on two posts, a screen each side (render/transit.js
 *                                  draws the board's rows on them: world/transport/routes/routing.js stationBoards)
 *
 * Their numbers (size, speed, capacity, the tram's sections, the ferry's draught and its voyage launch, the board's
 * screen) are public/examples/rigs/transit.rig.json's. Run it to remake them after changing a design here:
 *
 *   node tools/authoring/makeTransitFiles.mjs [id …]     (none: all of them)
 */
import { Building, bakeBuilding } from '../../src/world/gen/building/buildingDesign.js';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

// (the repo's folder: a path with spaces kept as it is)
const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const B = {};

/** A closed six-sided solid of 8 corners (Building's hexa's order), its faces turned outward whichever way it is given. */
function solid(b, name, P) {
  const F = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const pos = [];
  for (const [p, q, r, s] of F) pos.push(...P[p], ...P[q], ...P[r], ...P[p], ...P[r], ...P[s]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
  b.mesh(name, g);
}

const vehicle = (physics) => ({ kind: 'vehicle', category: 'Vehicles', physics, levels: true });

// A low-floor tram's section (10 m × 2.65 m, 3.4 m to its roof's equipment): a steel body in the line's livery, a band
// of windows down each side and a screen at each end, two doors a side, its bogie and wheels, the roof's equipment box
// and a pantograph (on the first section; drawn on each, folded on the others by nothing: one shape).
B['vehicles/rail/tram'] = () => {
  const L = 10, W = 2.65, H = 2.95, f = 0.35;
  const x0 = -L / 2, x1 = L / 2, z = W / 2;
  const b = Building();
  b.part('Paint', 'steel', '#e8e4dc', ['physics:rigid']);
  b.part('Glass', 'glass', '#162029', ['physics:glass']);
  b.part('Detail', 'rubber', '#2b2e31', ['physics:rigid']);
  // the body: its skirt, its sides and roof (one box), its ends rounded a little (a bevel each end)
  b.box('Paint', [x0 + 0.25, f, -z], [x1 - 0.25, H, z]);
  for (const s of [-1, 1]) {
    const xe = s > 0 ? x1 : x0, xi = s > 0 ? x1 - 0.25 : x0 + 0.25;
    solid(b, 'Paint', [
      [xi, f, -z], [xi, f, z], [xi, H, z], [xi, H, -z],
      [xe, f + 0.05, -z + 0.3], [xe, f + 0.05, z - 0.3], [xe, H - 0.2, z - 0.3], [xe, H - 0.2, -z + 0.3],
    ]);
  }
  // the windows down each side, the doors (two a side: dark, glazed above), the screens at its ends
  for (const s of [-1, 1]) {
    b.box('Glass', [x0 + 0.6, 1.15, s * z - 0.01], [x1 - 0.6, 2.4, s * z + 0.01]);
    for (const dx of [-2.4, 2.4]) {
      b.box('Detail', [dx - 0.65, f + 0.05, s * z - 0.012], [dx + 0.65, 2.45, s * z + 0.012]);
      b.box('Glass', [dx - 0.55, 1.1, s * z - 0.015], [dx + 0.55, 2.35, s * z + 0.015]);
    }
  }
  for (const s of [-1, 1]) {
    const xe = s > 0 ? x1 : x0;
    b.box('Glass', [xe - 0.03, 1.2, -z + 0.4], [xe + 0.03, 2.5, z - 0.4]);
    // (its lamps: a pair low on each end)
    for (const zz of [-0.85, 0.85]) b.box('Detail', [xe - 0.02, 0.75, zz - 0.12], [xe + 0.02, 0.9, zz + 0.12]);
  }
  // the bogie under its middle: its frame and four wheels (0.68 m) on the rail's gauge
  b.box('Detail', [-1.3, 0.12, -1.0], [1.3, f, 1.0]);
  for (const dx of [-0.9, 0.9]) for (const s of [-1, 1]) b.cylinder('Detail', [dx, 0.34, s * 0.72], [dx, 0.34, s * 0.82], 0.34, 0.34, 14);
  // the roof's equipment and the pantograph (folded low: its arms a shallow diamond)
  b.box('Detail', [-2.5, H, -0.8], [2.5, H + 0.3, 0.8]);
  b.box('Detail', [-0.9, H + 0.3, -0.06], [0.9, H + 0.36, 0.06]);
  b.box('Detail', [-0.15, H + 0.36, -0.75], [0.15, H + 0.42, 0.75]);
  return {
    b, kg: 14000, hp: 1500, zones: 2, ...vehicle({ environment: 'land', gravity: 1, buoyancy: 0, wind: 0 }),
    name: 'Tram (one section)', tags: ['tram', 'transit', 'rail', 'vehicle', 'city'],
    notes: 'One section of a low-floor tram (10 × 2.65 m, 2.95 m to its roof, its equipment and pantograph above), its file its source (tools/authoring/makeTransitFiles.mjs, own geometry): its body (Paint: the line’s livery), its windows, doors and end screens (Glass), its bogie, wheels, lamps, doors and roof equipment (Detail). A tram of the transport service is three sections, each on the line behind the one before (render/transit.js; the numbers: public/examples/rigs/transit.rig.json, rig tram). Frame: x forward, y up from the rail, z across.',
  };
};

// A small passenger ferry (40 × 10 m): its hull (dark blue, antifouling red below the waterline at 1.8 m), the main deck's
// saloon and the upper deck's, a wheelhouse forward of the funnel, windows round each deck, a fender along the sheer,
// two liferafts a side and the bow's ramp.
B['ships/ships/ferry'] = () => {
  const L = 40, W = 10, D = 3.4, wl = 1.8;
  const a = -L / 2, f = L / 2, z = W / 2;
  const b = Building();
  b.part('Paint', 'steel', '#f1efe8', ['physics:rigid']);
  b.part('Hull', 'steel', '#1f3a5f', ['physics:rigid']);
  b.part('Bottom', 'steel', '#9a2a22', ['physics:rigid']);
  b.part('Glass', 'glass', '#16202a', ['physics:glass']);
  b.part('Detail', 'rubber', '#262a2e', ['physics:rigid']);
  // the hull: from the transom to where the bow begins (its bilge narrower than its deck), the bow drawn to a stem
  const hull = (name, y0, y1, nb, nt) => {
    solid(b, name, [[a, y0, -nb], [a, y0, nb], [a, y1, nt], [a, y1, -nt], [f - 9, y0, -nb], [f - 9, y0, nb], [f - 9, y1, nt], [f - 9, y1, -nt]]);
    solid(b, name, [[f - 9, y0, -nb], [f - 9, y0, nb], [f - 9, y1, nt], [f - 9, y1, -nt], [f - 0.6, y0 + 0.6 * (1 - y0 / D), -0.2], [f - 0.6, y0 + 0.6 * (1 - y0 / D), 0.2], [f, y1, 0.3], [f, y1, -0.3]]);
  };
  hull('Bottom', 0, wl, z - 1.6, z - 0.45);
  hull('Hull', wl, D, z - 0.45, z);
  // the fender along the sheer
  for (const s of [-1, 1]) b.box('Detail', [a + 0.3, D - 0.35, s * z - (s > 0 ? 0.05 : 0.2)], [f - 9, D - 0.1, s * z + (s > 0 ? 0.2 : 0.05)]);
  // the main deck's saloon, the upper deck's, the wheelhouse
  b.box('Paint', [a + 4, D, -(z - 0.6)], [f - 10, D + 2.5, z - 0.6]);
  b.box('Paint', [a + 9, D + 2.5, -(z - 1.4)], [f - 14, D + 4.7, z - 1.4]);
  b.box('Paint', [f - 18, D + 4.7, -2.4], [f - 14, D + 6.6, 2.4]);
  // windows round each deck (bands a centimetre proud of the walls), the wheelhouse's all round
  for (const s of [-1, 1]) {
    b.box('Glass', [a + 4.6, D + 0.9, s * (z - 0.6) - 0.012], [f - 10.6, D + 1.9, s * (z - 0.6) + 0.012]);
    b.box('Glass', [a + 9.6, D + 3.2, s * (z - 1.4) - 0.012], [f - 14.6, D + 4.1, s * (z - 1.4) + 0.012]);
    b.box('Glass', [f - 17.8, D + 5.5, s * 2.4 - 0.012], [f - 14.2, D + 6.3, s * 2.4 + 0.012]);
  }
  b.box('Glass', [f - 10 - 0.012, D + 0.9, -(z - 1.2)], [f - 10 + 0.012, D + 1.9, z - 1.2]);
  b.box('Glass', [f - 14 - 0.012, D + 5.4, -2.2], [f - 14 + 0.012, D + 6.4, 2.2]);
  // the funnel, its mast, the liferafts (in their canisters) on the upper deck's sides, the bow ramp folded up
  b.cylinder('Detail', [a + 11, D + 4.7, 0], [a + 11, D + 7.4, 0], 0.85, 0.75, 16);
  b.cylinder('Detail', [f - 16, D + 6.6, 0], [f - 16, D + 9.2, 0], 0.08, 0.06, 8);
  for (const s of [-1, 1]) for (const dx of [-3, 3]) b.cylinder('Detail', [a + 20 + dx - 0.6, D + 2.95, s * (z - 0.9)], [a + 20 + dx + 0.6, D + 2.95, s * (z - 0.9)], 0.3, 0.3, 12);
  b.box('Detail', [f - 9.5, D, -1.8], [f - 9.2, D + 1.6, 1.8]);
  return {
    b, kg: 280000, hp: 20000, zones: 3, ...vehicle({ environment: 'sea', gravity: 1, buoyancy: 1, wind: 0.3 }),
    name: 'Ferry (passenger)', tags: ['ferry', 'transit', 'ship', 'vessel', 'sea'],
    notes: 'A small passenger ferry (40 × 10 m, 3.4 m to its main deck, its waterline 1.8 m over its keel), its file its source (tools/authoring/makeTransitFiles.mjs, own geometry): its hull (Hull, its antifouling Bottom below the waterline), the main deck’s saloon, the upper deck’s and the wheelhouse (Paint), their windows (Glass), its fender, funnel, mast, liferafts and folded bow ramp (Detail). The transport service draws a ferry line’s vessel with it (render/transit.js; the numbers: public/examples/rigs/transit.rig.json, rig ferry). Frame: x to the bow, y up from the keel, z across.',
  };
};

// A station's departure board: two posts, a housing on them, a screen each side (black glass: render/transit.js draws
// the next departures on them), a small canopy over it.
B['props/signs/departure-board'] = () => {
  const b = Building();
  b.part('Posts', 'steel', '#5d6268', ['physics:rigid', 'anchored']);
  b.part('Housing', 'steel', '#2d3135', ['physics:rigid']);
  b.part('Screen', 'glass', '#05080a', ['physics:glass']);
  for (const s of [-1, 1]) b.box('Posts', [-0.05, 0, s * 0.75 - 0.05], [0.05, 2.0, s * 0.75 + 0.05]);
  b.box('Housing', [-0.09, 1.9, -0.9], [0.09, 2.62, 0.9]);
  b.box('Housing', [-0.16, 2.62, -0.95], [0.16, 2.67, 0.95]);
  for (const s of [-1, 1]) b.box('Screen', s > 0 ? [0.09, 1.95, -0.84] : [-0.096, 1.95, -0.84], s > 0 ? [0.096, 2.57, 0.84] : [-0.09, 2.57, 0.84]);
  return {
    b, kg: 120, hp: 300, zones: 1, kind: 'thing', category: 'Props', levels: true,
    name: 'Departure board', tags: ['sign', 'transit', 'station', 'board', 'prop'],
    notes: 'A station’s departure board (1.8 m wide, 2.67 m high), its file its source (tools/authoring/makeTransitFiles.mjs, own geometry): two steel posts, a housing with its canopy, a screen of black glass each side (facing +x and −x). In a world with lines (scene.transport) render/transit.js stands one by each station, beside its route, and draws the station’s next departures on its screens (world/transport/routes/routing.js stationBoards; its screen and rows: public/examples/rigs/transit.rig.json, rig departureBoard).',
  };
};

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(B);
for (const id of want.filter((i) => B[i])) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

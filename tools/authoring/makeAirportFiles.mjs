#!/usr/bin/env node
/**
 * The airports' own objects (FEAT-238, WP-AIR2), modelled part by part here (own geometry: no outside asset) and
 * written to the 📦 library as their files, which are then their source:
 *
 *   vehicles/air/airliner              a regional twinjet airliner (31.7 m, 26 m span, ~76 seats) that the timetabled
 *                                      flights of the plane kind fly (src/files/rules/airports.json), its frame x to
 *                                      the nose, y up from its wheels; its numbers (speeds, climb, approach, taxi,
 *                                      its size) are public/examples/rigs/airliner.rig.json's
 *   buildings/airport/regional-airport an airport to place in any scene: its terminal with five jet bridges and its
 *                                      control tower as its mesh, and its layout as its entry's `airport` (a runway of
 *                                      2200 m, its parallel taxiway with three exits, the apron's taxilane, five
 *                                      stands): the stop's layout of its own (world/transport/air/layout.js `custom`)
 *                                      in the object's frame, u along +x, v to its left (−z). Placed, it is an airport
 *                                      station (world/transport/routes/transitRoutes.js placedAirports) that flights can name.
 *
 * Run it to remake them after changing a design here:
 *
 *   node tools/authoring/makeAirportFiles.mjs [id …]     (none: all of them)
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
/** A flat panel (a wing, a tailplane) from its root's leading and trailing edge to its tip's, each [x, y, z], thick t0 at the root, t1 at the tip (along y). */
function panel(b, name, rootLE, rootTE, tipLE, tipTE, t0, t1) {
  const lo = (p, t) => [p[0], p[1] - t / 2, p[2]], hi = (p, t) => [p[0], p[1] + t / 2, p[2]];
  solid(b, name, [lo(rootLE, t0), lo(rootTE, t0), hi(rootTE, t0), hi(rootLE, t0), lo(tipLE, t1), lo(tipTE, t1), hi(tipTE, t1), hi(tipLE, t1)]);
}
/** The fin: its root's leading and trailing edge at y0, its tip's at y1 (x), t0 and t1 thick across (z), at z. */
function fin(b, name, [le0, te0, y0], [le1, te1, y1], t0, t1, z = 0) {
  solid(b, name, [[le0, y0, z - t0 / 2], [te0, y0, z - t0 / 2], [te0, y0, z + t0 / 2], [le0, y0, z + t0 / 2], [le1, y1, z - t1 / 2], [te1, y1, z - t1 / 2], [te1, y1, z + t1 / 2], [le1, y1, z + t1 / 2]]);
}

// A regional twinjet (31.7 m long, 26 m across its wings, 9.7 m to its fin's tip, its fuselage 3 m across): a white
// fuselage with its blue cheat line and fin, a band of windows each side and the windscreen, low wings with their
// winglets, two engines under them, the tailplane, the wing-to-body fairing, the nose and main gear down.
B['vehicles/air/airliner'] = () => {
  const b = Building();
  b.part('Paint', 'aluminium', '#f2f2ef', ['physics:rigid']);
  b.part('Livery', 'aluminium', '#1f4e8c', ['physics:rigid']);
  b.part('Wings', 'aluminium', '#c4c8cc', ['physics:rigid']);
  b.part('Engines', 'aluminium', '#d6d8da', ['physics:rigid']);
  b.part('Glass', 'glass', '#16202a', ['physics:glass']);
  b.part('Gear', 'rubber', '#2b2e31', ['physics:rigid']);
  const yc = 2.6, R = 1.5;
  // the fuselage: its barrel, its nose (two cones), its tail cone swept up
  b.cylinder('Paint', [-8, yc, 0], [10, yc, 0], R, R, 24);
  b.cylinder('Paint', [10, yc, 0], [14.2, yc - 0.15, 0], R, 0.75, 24);
  b.cylinder('Paint', [14.2, yc - 0.15, 0], [15.85, yc - 0.25, 0], 0.75, 0.08, 16);
  b.cylinder('Paint', [-8, yc, 0], [-15.85, yc + 0.9, 0], R, 0.3, 24);
  // the cheat line and the windows (bands a little proud of the barrel), the windscreen
  for (const s of [-1, 1]) {
    b.box('Livery', [-8, yc - 0.2, s > 0 ? 1.47 : -1.52], [10, yc - 0.05, s > 0 ? 1.52 : -1.47]);
    b.box('Glass', [-7, yc + 0.28, s > 0 ? 1.43 : -1.475], [9, yc + 0.55, s > 0 ? 1.475 : -1.43]);
  }
  b.box('Glass', [10.5, yc + 0.35, -1.05], [11.5, yc + 0.75, 1.05]);
  // the wing-to-body fairing
  b.box('Paint', [-3.4, yc - 1.55, -1.3], [3.0, yc - 0.7, 1.3]);
  // the wings (low, swept, a little dihedral), their winglets
  for (const s of [-1, 1]) {
    panel(b, 'Wings', [2.8, 1.75, s * 1.4], [-3.2, 1.75, s * 1.4], [-3.6, 2.45, s * 12.93], [-5.3, 2.45, s * 12.93], 0.5, 0.14);
    fin(b, 'Wings', [-3.7, -5.3, 2.4], [-4.9, -5.6, 4.0], 0.14, 0.08, s * 12.93);
  }
  // the engines under the wings on their pylons
  for (const s of [-1, 1]) {
    b.cylinder('Engines', [4.2, 1.45, s * 4.4], [0.6, 1.45, s * 4.4], 0.72, 0.62, 20);
    b.cylinder('Gear', [4.25, 1.45, s * 4.4], [3.9, 1.45, s * 4.4], 0.6, 0.6, 20);
    b.box('Wings', [0.2, 1.9, s * 4.4 - 0.12], [2.6, 2.2, s * 4.4 + 0.12]);
  }
  // the tailplane and the fin (in the livery)
  for (const s of [-1, 1]) panel(b, 'Wings', [-12.4, yc + 0.8, s * 0.5], [-15.0, yc + 0.8, s * 0.5], [-14.7, yc + 1.0, s * 5.0], [-15.8, yc + 1.0, s * 5.0], 0.3, 0.1);
  fin(b, 'Livery', [-10.2, -15.0, yc + 1.0], [-14.3, -15.9, 9.7], 0.36, 0.16);
  // the gear: the nose leg and its two wheels, the main legs under the wings and their pairs
  b.cylinder('Gear', [12.0, 0.35, 0], [12.0, yc - 1.2, 0], 0.08, 0.08, 8);
  for (const z of [-0.18, 0.18]) b.cylinder('Gear', [12.0, 0.35, z - 0.11], [12.0, 0.35, z + 0.11], 0.35, 0.35, 14);
  for (const s of [-1, 1]) {
    b.cylinder('Gear', [-1.0, 0.5, s * 2.6], [-1.0, 1.8, s * 2.6], 0.12, 0.12, 8);
    for (const z of [2.35, 2.85]) b.cylinder('Gear', [-1.0, 0.5, s * z - 0.14], [-1.0, 0.5, s * z + 0.14], 0.5, 0.5, 16);
  }
  return {
    b, kg: 36000, hp: 6000, zones: 4, kind: 'vehicle', category: 'Vehicles', physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 0.2 }, levels: true,
    name: 'Airliner (regional jet)', tags: ['airliner', 'aircraft', 'plane', 'jet', 'transit', 'vehicle', 'airport'],
    notes: 'A regional twinjet airliner (31.7 m long, 26 m across its wings, 9.7 m to its fin’s tip, ~76 seats), its file its source (tools/authoring/makeAirportFiles.mjs, own geometry): its fuselage, nose, tail cone and wing-to-body fairing (Paint), its cheat line and fin (Livery), its windows and windscreen (Glass), its wings, winglets, tailplane and pylons (Wings), its engines (Engines), its gear and the engines’ fans (Gear). The timetabled flights of the plane kind fly it (src/files/rules/airports.json; its speeds, climb, approach and taxiing: public/examples/rigs/airliner.rig.json, rig airliner). Frame: x to the nose, y up from its wheels, z across.',
  };
};

/**
 * The regional airport, in its (u, v) frame (u along the runway, v to its left): the terminal's apron face at v = 30,
 * five stands along it, the apron's taxilane at v = −50, the parallel taxiway at v = −170, the runway's centre line at
 * v = −320 (2200 m, its ends at u = ±1100).
 */
const AIRPORT = (() => {
  const gates = [-100, -50, 0, 50, 100];
  const nodes = { HW: [-1100, -170], X1: [-550, -170], TA: [-150, -170], X2: [0, -170], TB: [150, -170], X3: [550, -170], HE: [1100, -170], LW: [-150, -50], LE: [150, -50] };
  gates.forEach((u, i) => (nodes[`P${i + 1}`] = [u, -50]));
  const edges = [['HW', 'X1'], ['X1', 'TA'], ['TA', 'X2'], ['X2', 'TB'], ['TB', 'X3'], ['X3', 'HE'], ['LW', 'TA'], ['LE', 'TB'], ['LW', 'P1'], ['P1', 'P2'], ['P2', 'P3'], ['P3', 'P4'], ['P4', 'P5'], ['P5', 'LE']];
  return {
    gatesU: gates,
    custom: {
      runways: [{ id: 'R1', start: [-1100, -320], end: [1100, -320], width: 45 }],
      taxi: { nodes, edges },
      gates: gates.map((u, i) => ({ id: `G${i + 1}`, at: [u, 0], node: `P${i + 1}` })),
      ends: { R1: { start: 'HW', end: 'HE' } },
      exits: { R1: ['HW', 'X1', 'X2', 'X3', 'HE'] },
      apron: [[-175, 29], [175, 29], [175, -75], [-175, -75]],
      terminal: [[-160, 30], [160, 30], [160, 62], [-160, 62]],
    },
  };
})();

// The regional airport's buildings: the terminal (its glass front to the apron, its roof overhanging it), a jet bridge
// at each stand reaching to an airliner's front door, the control tower beside it.
B['buildings/airport/regional-airport'] = () => {
  const b = Building();
  b.part('Walls', 'concrete', '#c9c6be', ['physics:rigid', 'anchored']);
  b.part('Glass', 'glass', '#1d2a33', ['physics:glass']);
  b.part('Roof', 'steel', '#8d949b', ['physics:rigid']);
  b.part('Bridges', 'steel', '#b8bcc0', ['physics:rigid']);
  b.part('Detail', 'rubber', '#2b2e31', ['physics:rigid']);
  // (built in the airport's frame: x = u, z = −v)
  const X = (u) => u, Z = (v) => -v;
  const boxUV = (name, u0, u1, y0, y1, v0, v1) => b.box(name, [X(u0), y0, Math.min(Z(v0), Z(v1))], [X(u1), y1, Math.max(Z(v0), Z(v1))]);
  // the terminal: two floors, its glass front, the roof overhanging the apron by 4 m
  boxUV('Walls', -160, 160, 0, 11, 31, 62);
  boxUV('Glass', -156, 156, 1, 10.5, 30.6, 31.0);
  boxUV('Roof', -164, 164, 11, 12, 27, 64);
  // its doors to the landside, its roof's plant
  boxUV('Glass', -20, 20, 0.2, 4, 62, 62.4);
  boxUV('Roof', -40, 40, 12, 14.5, 45, 58);
  // a jet bridge at each stand: from the terminal at its first floor down to the door ahead of the airliner's wing
  // (its left, −u, 1.9 m from the stand's line), on a pair of wheeled legs
  for (const u of AIRPORT.gatesU) {
    boxUV('Bridges', u - 6, u - 3, 2.4, 5.2, 12.5, 30.6);
    boxUV('Bridges', u - 3.4, u - 1.9, 2.0, 5.2, 11.0, 14.0);
    boxUV('Detail', u - 5.2, u - 3.8, 0, 2.4, 17.5, 18.5);
    boxUV('Detail', u - 6.2, u - 2.8, 0, 0.6, 17.3, 18.7);
  }
  // the control tower: its shaft, its cab of glass, its roof
  b.cylinder('Walls', [X(200), 0, Z(70)], [X(200), 32, Z(70)], 3.2, 2.8, 20);
  b.cylinder('Walls', [X(200), 32, Z(70)], [X(200), 33, Z(70)], 5.5, 5.5, 20);
  b.cylinder('Glass', [X(200), 33, Z(70)], [X(200), 37, Z(70)], 5.2, 5.8, 20);
  b.cylinder('Roof', [X(200), 37, Z(70)], [X(200), 38, Z(70)], 6.0, 5.0, 20);
  // its layout moved with the bake: the object is stood on its base and centred across its box (world/gen/building/buildingDesign.js)
  b.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(b.root);
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  // (u = x − cx; v = −(z − cz))
  const mv = ([u, v]) => [Math.round((u - cx) * 100) / 100, Math.round((v + cz) * 100) / 100];
  const C = AIRPORT.custom;
  const custom = {
    runways: C.runways.map((r) => ({ ...r, start: mv(r.start), end: mv(r.end) })),
    taxi: { nodes: Object.fromEntries(Object.entries(C.taxi.nodes).map(([k, p]) => [k, mv(p)])), edges: C.taxi.edges },
    gates: C.gates.map((g) => ({ ...g, at: mv(g.at) })),
    ends: C.ends,
    exits: C.exits,
    apron: C.apron.map(mv),
    terminal: C.terminal.map(mv),
  };
  return {
    b, kg: 9.0e6, hp: 200000, zones: 6, kind: 'building', category: 'Buildings', levels: true,
    airport: {
      note: 'Its layout (world/transport/air/layout.js custom) in the object’s frame: u along +x, v to its left (−z), m. Placed in a scene it is an airport station (world/transport/routes/transitRoutes.js placedAirports): its runway, taxiways, apron and stands drawn on the ground there (render/airports.js), and flights (a line of mode air) can name it.',
      name: 'Regional airport',
      dwell: 1200,
      custom,
    },
    name: 'Regional airport', tags: ['airport', 'terminal', 'runway', 'transit', 'building', 'aviation'],
    notes: 'A regional airport to place in any scene, its file its source (tools/authoring/makeAirportFiles.mjs, own geometry): its terminal (Walls, its glass front and landside doors: Glass, its roof and plant: Roof), a jet bridge at each of its five stands (Bridges, on wheeled legs: Detail) and its control tower. Its runway (2200 × 45 m, 350 m to the right of the stands), parallel taxiway with three exits, apron and stands are its entry’s `airport` layout: placed, the scene has an airport station there that flights can name, its runway’s end chosen by the wind (docs/engine/world/transport.md).',
  };
};

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(B);
for (const id of want.filter((i) => B[i])) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry, files } = await bakeBuilding(id, R, old);
  const E = R.airport ? { ...entry, airport: R.airport } : entry;
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '), E.shape?.size?.map((v) => v.toFixed(1)).join(' × '), 'cells', E.shape?.cells?.length ?? 0);
}

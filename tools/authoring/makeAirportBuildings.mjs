#!/usr/bin/env node
/**
 * An airport's buildings as 📦 library objects (FEAT-269, WP-CITY; the user, 2026-12-24: the procedural airport "convert[ed]
 * to actual object to use for that airport and adjust it ... city life going in and out, flights coming in and out, a
 * shopping mall inside, streets and parking tower at it"), modelled part by part here (own geometry, the library's
 * materials) and written to the library as their files, which are then their source. A procedural airport converted
 * (src/world/gen/airport/airportConvert.js) places them:
 *
 *   buildings/airport/terminal        a terminal 140 × 36 m: the landside hall with its doors and the check-in desks,
 *                                     security, the airside concourse with the gate lounges (seats, desks) along its
 *                                     glazed airside wall and six gate doors, a shopping mall of eight shops in the middle
 *                                     and a food court on the mezzanine over it (stairs up); its frame x along it, y up,
 *                                     z across: landside to −z, airside (the apron) to +z
 *   buildings/airport/parking-tower   a car park of five decks (60 × 32 m, 3 m a deck), its ramps at its east end, its
 *                                     way in and out on the landside (−z), the lifts and stairs at its west end
 *
 * Their entries name what the life of the airport needs (WP-REGION): in `layout.points` the doors (type door), the gates
 * (type gate: where a jet bridge or the stairs meet the aircraft's door, and the gate's own door), the check-in desks, the
 * security lanes, the shops' doors, the car park's way in and out and its lifts; in `layout.boxes` the walkable floors
 * (type floor: the hall, the concourse, the mezzanine, each deck) and the ramps (type ramp); in `layout.spaces` the shops
 * and the lounges (type room).
 *
 *   node tools/authoring/makeAirportBuildings.mjs [id …]   (none: both)
 *   node tools/authoring/makeAirportBuildings.mjs scene    the airfield scene's procedural airport on its terrain converted
 *                                                      (src/world/gen/airport/airportConvert.js); run again: nothing
 */
import { Building, bakeBuilding } from '../../src/world/gen/building/buildingDesign.js';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const B = {};

export const TERMINAL = { length: 140, depth: 36, height: 14, mezz: 6, gates: 6, shops: 8, desks: 12, doors: 3 };
B['buildings/airport/terminal'] = () => {
  const T = TERMINAL;
  const X = T.length / 2, Z = T.depth / 2, H = T.height, M = T.mezz;
  const b = Building();
  b.part('Floor', 'concrete', '#b8b4ac', ['physics:rigid', 'anchored']);
  b.part('Walls', 'concrete', '#d8d6d0', ['physics:rigid', 'anchored']);
  b.part('Glass', 'glass', '#2a3a48', ['physics:glass']);
  b.part('Roof', 'steel', '#9aa0a6', ['physics:rigid', 'anchored']);
  b.part('Desks', 'wood', '#8a6a4a', ['physics:rigid']);
  b.part('Shops', 'concrete', '#ece6da', ['physics:rigid', 'anchored']);
  b.part('Seats', 'plastic', '#3a5a8a', ['physics:rigid']);
  b.part('Signs', 'plastic', '#f2c230', ['physics:rigid']);
  const points = {}, boxes = {}, spaces = {};
  // the floor, the roof over it (a deep overhang on both faces), the end walls
  b.box('Floor', [-X, 0, -Z], [X, 0.3, Z]);
  b.box('Roof', [-X - 1, H, -Z - 4], [X + 1, H + 0.8, Z + 4]);
  for (const s of [-1, 1]) b.box('Walls', [s > 0 ? X - 0.4 : -X, 0.3, -Z], [s > 0 ? X : -X + 0.4, H, Z]);
  // the landside face: glazed, its doors (sliding pairs) into the hall
  const doorX = Array.from({ length: T.doors }, (_, k) => (k - (T.doors - 1) / 2) * 40);
  b.wall('Glass', 'x', [-X + 0.4, X - 0.4], [0.3, H], [-Z, -Z + 0.1], doorX.map((x) => [x - 2, x + 2, 0.3, 3]));
  doorX.forEach((x, k) => (points[`door${k + 1}`] = { type: 'door', at: [x, 0.3, -Z], note: `the landside door ${k + 1}: in from the forecourt` }));
  // the check-in desks along the hall (a row facing the doors), their bag belts behind them
  for (let k = 0; k < T.desks; k++) {
    const x = (k - (T.desks - 1) / 2) * 6;
    b.box('Desks', [x - 1.2, 0.3, -6], [x + 1.2, 1.4, -5]);
    b.box('Floor', [x - 1.2, 0.3, -4.6], [x + 1.2, 0.8, -3.8]);
    points[`checkin${k + 1}`] = { type: 'station', at: [x, 0.3, -6.8], note: `check-in desk ${k + 1}: where a traveller stands` };
  }
  // security: a wall across with four lanes through it (their scanner arches)
  const lanes = [-30, -10, 10, 30];
  b.wall('Walls', 'x', [-X + 0.4, X - 0.4], [0.3, 3], [-2.2, -2], lanes.map((x) => [x - 1, x + 1, 0.3, 3]));
  for (const [k, x] of lanes.entries()) {
    b.box('Signs', [x - 1.1, 0.3, -2.4], [x - 0.9, 2.4, -1.8]);
    b.box('Signs', [x + 0.9, 0.3, -2.4], [x + 1.1, 2.4, -1.8]);
    b.box('Signs', [x - 1.1, 2.2, -2.4], [x + 1.1, 2.4, -1.8]);
    points[`security${k + 1}`] = { type: 'station', at: [x, 0.3, -2.1], note: `security lane ${k + 1}: landside to airside` };
  }
  // the mall: eight shops in two rows of four either side of the concourse's middle, their glazed fronts and doors
  const shopW = 10, shopD = 6;
  for (let k = 0; k < T.shops; k++) {
    const row = k < T.shops / 2 ? -1 : 1;
    const i = k % (T.shops / 2);
    const x0 = -2 * shopW + i * shopW, x1 = x0 + shopW;
    const zf = row < 0 ? 2 : 14, zb = row < 0 ? 2 - 0 + shopD : 14 - shopD;
    const [za, zbk] = row < 0 ? [zf, zf + shopD] : [zb, zf];
    // its side walls and back, its front glazed with a door in it
    b.box('Shops', [x0, 0.3, za], [x0 + 0.2, M, zbk]);
    b.box('Shops', [x1 - 0.2, 0.3, za], [x1, M, zbk]);
    const back = row < 0 ? zbk : za;
    b.box('Shops', [x0, 0.3, back - 0.1], [x1, M, back + 0.1]);
    const front = row < 0 ? za : zbk;
    b.wall('Glass', 'x', [x0 + 0.2, x1 - 0.2], [0.3, M - 1], [front - 0.05, front + 0.05], [[(x0 + x1) / 2 - 1, (x0 + x1) / 2 + 1, 0.3, 2.4]]);
    b.box('Signs', [x0 + 1, M - 1, front - 0.15], [x1 - 1, M - 0.2, front + 0.15]);
    points[`shop${k + 1}`] = { type: 'door', at: [(x0 + x1) / 2, 0.3, front], note: `shop ${k + 1}'s door onto the concourse` };
    spaces[`shop${k + 1}`] = { type: 'room', min: [x0 + 0.2, 0.3, Math.min(za, zbk) + 0.1], max: [x1 - 0.2, M, Math.max(za, zbk) - 0.1], use: 'shop' };
  }
  // the mezzanine over the mall: its floor, its rail, the food court's tables; stairs up from the concourse at each end
  b.box('Floor', [-2 * shopW, M, 2], [2 * shopW, M + 0.3, 14]);
  for (const z of [2, 14]) b.box('Walls', [-2 * shopW, M + 0.3, z - 0.05], [2 * shopW, M + 1.4, z + 0.05]);
  for (let k = 0; k < 8; k++) b.box('Desks', [-16 + k * 4.5 - 0.6, M + 0.3, 7.4], [-16 + k * 4.5 + 0.6, M + 1.05, 8.6]);
  for (const s of [-1, 1]) {
    const x0 = s * (2 * shopW + 1), run = 12;
    for (let k = 0; k < 20; k++) {
      const x = x0 + s * (k * run) / 20;
      b.box('Floor', [Math.min(x, x + s * 0.6), 0.3, 6.5], [Math.max(x, x + s * 0.6), 0.3 + ((k + 1) * (M - 0.3)) / 20, 9.5]);
    }
    points[`stairs${s > 0 ? 'East' : 'West'}`] = { type: 'ladder', at: [x0 + s * 12.5, 0.3, 8], top: [x0, M + 0.3, 8], note: 'the stairs up to the mezzanine' };
  }
  spaces.foodCourt = { type: 'room', min: [-2 * shopW, M + 0.3, 2], max: [2 * shopW, H, 14], use: 'food court' };
  // the airside face: glazed, its gate doors; the lounges along it (rows of seats, the gate's desk)
  const gateX = Array.from({ length: T.gates }, (_, k) => (k - (T.gates - 1) / 2) * 22);
  b.wall('Glass', 'x', [-X + 0.4, X - 0.4], [0.3, H], [Z - 0.1, Z], gateX.map((x) => [x - 1.5, x + 1.5, 0.3, 2.8]));
  for (const [k, x] of gateX.entries()) {
    b.box('Desks', [x - 1.5, 0.3, Z - 4], [x + 1.5, 1.2, Z - 3.2]);
    for (const r of [0, 1, 2]) for (const s of [-1, 1]) b.box('Seats', [x + s * 3 - (s > 0 ? 0 : 5), 0.3, Z - 9 + r * 1.4], [x + s * 3 + (s > 0 ? 5 : 0), 0.75, Z - 8.4 + r * 1.4]);
    b.box('Signs', [x - 1, 3, Z - 0.3], [x + 1, 3.8, Z - 0.15]);
    points[`gate${k + 1}`] = { type: 'gate', at: [x, 0.3, Z], note: `gate ${k + 1}'s door onto the apron (a jet bridge or the stairs from it to the aircraft's door)` };
    spaces[`lounge${k + 1}`] = { type: 'room', min: [x - 10, 0.3, Z - 12], max: [x + 10, H, Z - 0.1], use: 'gate lounge' };
  }
  // the walkable floors
  boxes.hall = { type: 'floor', min: [-X + 0.4, 0.3, -Z + 0.1], max: [X - 0.4, 0.3, -2.2] };
  boxes.concourse = { type: 'floor', min: [-X + 0.4, 0.3, -2], max: [X - 0.4, 0.3, Z - 0.1] };
  boxes.mezzanine = { type: 'floor', min: [-2 * shopW, M + 0.3, 2], max: [2 * shopW, M + 0.3, 14] };
  return {
    b, kg: 9000000, hp: 900000, zones: 8, kind: 'building', category: 'Buildings', levels: true,
    layout: { points, boxes, spaces },
    name: 'Airport terminal (with a shopping mall)', tags: ['airport', 'terminal', 'building', 'mall', 'shops', 'transit'],
    notes: 'An airport terminal (140 × 36 m, 14 m high), its file its source (tools/authoring/makeAirportBuildings.mjs, own geometry): the landside hall behind its glazed face and three doors, twelve check-in desks and their belts, security across it with four lanes, the airside concourse: a shopping mall of eight shops in two rows (glazed fronts, doors, signs) and a food court on the mezzanine over them (stairs up at each end), six gate lounges along the glazed airside face (seats, the gate desk, the gate door). Its frame: x along it, y up, z across: landside to −z, the apron to +z. Its doors, gates, desks, security lanes, shops, stairs (layout.points), walkable floors (layout.boxes) and shops and lounges (layout.spaces) named for the life going in and out. A procedural airport converted places it (src/world/gen/airport/airportConvert.js).',
  };
};

export const PARKING = { length: 60, depth: 32, decks: 5, deckH: 3, ramp: 14 };
B['buildings/airport/parking-tower'] = () => {
  const P = PARKING;
  const X = P.length / 2, Z = P.depth / 2;
  const b = Building();
  b.part('Decks', 'concrete', '#a8a49c', ['physics:rigid', 'anchored']);
  b.part('Columns', 'concrete', '#8e8a84', ['physics:rigid', 'anchored']);
  b.part('Parapets', 'concrete', '#c8c4bc', ['physics:rigid', 'anchored']);
  b.part('Core', 'concrete', '#6f6a66', ['physics:rigid', 'anchored']);
  b.part('Signs', 'plastic', '#2f6fb0', ['physics:rigid']);
  const points = {}, boxes = {};
  const rx0 = X - P.ramp; // (the ramps' bay at the east end)
  for (let k = 0; k < P.decks; k++) {
    const y = k * P.deckH;
    // each deck (the ramps' bay open between decks, a ramp up across it)
    b.box('Decks', [-X, y, -Z], [rx0, y + 0.3, Z]);
    if (k === 0) b.box('Decks', [rx0, 0, -Z], [X, 0.3, Z]);
    if (k > 0) b.box('Parapets', [-X, y + 0.3, -Z], [rx0, y + 1.1, -Z + 0.2]), b.box('Parapets', [-X, y + 0.3, Z - 0.2], [rx0, y + 1.1, Z]);
    if (k < P.decks - 1) {
      // its ramp up to the next deck (a sloped slab across the bay, alternating its side)
      const z0 = k % 2 ? 0.5 : -Z + 0.5, z1 = k % 2 ? Z - 0.5 : -0.5;
      b.hexa('Decks', [[rx0, y + P.deckH, z0], [rx0, y + P.deckH, z1], [rx0, y + P.deckH + 0.3, z1], [rx0, y + P.deckH + 0.3, z0], [X - 0.5, y + 0.3, z0], [X - 0.5, y + 0.3, z1], [X - 0.5, y + 0.6, z1], [X - 0.5, y + 0.6, z0]]);
      boxes[`ramp${k + 1}`] = { type: 'ramp', min: [rx0, y + 0.3, z0], max: [X - 0.5, y + P.deckH + 0.3, z1], note: `the ramp from deck ${k} up to deck ${k + 1} (rising west)` };
    }
    boxes[`deck${k}`] = { type: 'floor', min: [-X + 6, y + 0.3, -Z + 0.2], max: [rx0, y + 0.3, Z - 0.2], storey: k, note: `deck ${k}: its bays` };
  }
  // the roof deck's parapet; the columns on an 8 m grid; the core (lifts and stairs) at its west end
  for (let x = -X + 8; x < rx0; x += 8) for (const z of [-Z + 0.3, 0, Z - 0.3]) b.box('Columns', [x - 0.25, 0, z - 0.25], [x + 0.25, (P.decks - 1) * P.deckH, z + 0.25]);
  b.box('Core', [-X, 0, -4], [-X + 6, P.decks * P.deckH + 1.5, 4]);
  b.box('Signs', [-X + 1, (P.decks - 1) * P.deckH + 2, -4.1], [-X + 5, (P.decks - 1) * P.deckH + 3.2, -4]);
  points.entry = { type: 'door', at: [X - 4, 0.3, -Z], note: 'the way in for cars (from the landside road)' };
  points.exit = { type: 'door', at: [X - 10, 0.3, -Z], note: 'the way out for cars' };
  for (let k = 0; k < P.decks; k++) points[`lift${k}`] = { type: 'door', at: [-X + 6, k * P.deckH + 0.3, 0], storey: k, note: `the lifts and stairs at deck ${k}` };
  points.pedestrians = { type: 'door', at: [-X, 0.3, 0], note: 'the way out on foot (to the terminal)' };
  return {
    b, kg: 12000000, hp: 900000, zones: 6, kind: 'building', category: 'Buildings', levels: true,
    layout: { points, boxes },
    name: 'Parking tower (five decks)', tags: ['airport', 'parking', 'car park', 'building', 'transit'],
    notes: 'A car park of five decks (60 × 32 m, 3 m a deck), its file its source (tools/authoring/makeAirportBuildings.mjs, own geometry): the decks and their parapets, columns on an 8 m grid, the ramps up across its east bay, the core of lifts and stairs at its west end. Its frame: x along it, y up, z across (the landside road to −z). Its way in and out for cars, the lifts at each deck and the way out on foot (layout.points), each deck’s floor and the ramps (layout.boxes) named for the cars and people going in and out.',
  };
};

const MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (MAIN && process.argv.includes('scene')) {
  const { convertSceneAirports } = await import('../../src/world/gen/airport/airportConvert.js');
  const path = `${ROOT}/public/examples/scenes/airfield/airfield.scene.json`;
  const F = JSON.parse(await readFile(path, 'utf8'));
  const done = convertSceneAirports(F.scene);
  await writeFile(path, JSON.stringify(F, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  console.log(`airfield: ${done.length ? done.join(', ') : 'nothing'} converted`);
  process.exit(0);
}
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(B);
for (const id of MAIN ? want.filter((i) => B[i]) : []) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

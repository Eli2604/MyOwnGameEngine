#!/usr/bin/env node
/**
 * The port's things as 📦 library objects (FEAT-269, WP-CITY; the user, 2026-12-24: "the container ship needs to be object
 * of its own, not voxels like now"), modelled part by part here (own geometry, the library's materials) and written to
 * the library as their files, which are then their source. They replace the voxel models of models/port.js in the Port
 * city's scene (containerShip, railWagons, lightMast):
 *
 *   ships/ships/container-ship       a 160 m container ship (beam 24 m, 14 m keel to main deck, 9 m draught): her hull
 *                                    (antifouling below the waterline), the forecastle, the hatch covers of her eight
 *                                    bays and the cell guides over them, the accommodation aft with its bridge and wings,
 *                                    the funnel; her frame x to the bow, y up from the keel, z across, amidships. The
 *                                    boxes on her deck are the container objects (the terminal's: render/terminal.js);
 *                                    her numbers (`vessel`) in her entry.
 *   vehicles/rail/container-wagon    a flat container wagon (14.5 m over its buffers, its deck 1.35 m over the rail), its
 *                                    bogies and wheels; a 40 ft box or two 20 ft on it are the container objects
 *   vehicles/rail/shunting-loco      a diesel shunting locomotive (17 m), its cab and hood
 *   props/lights/yard-light-mast     a terminal yard's light mast, 28 m, a head of four floodlights
 *   props/lights/road-light-mast     a highway's lighting mast, 12 m, two arms 5.5 m out each side (along z)
 *   ships/parts/gangway              a ship's gangway (7 m, its walkway 0.9 m wide, rails either side), hinged at its head
 *                                    (its rig's pivot), a roller at its foot: the container ship's, rigged from her deck
 *                                    down to the quay (sim/shipAfloat.js; FEAT-269, WP-PORTCITY2)
 *
 * Their entries carry named points (`layout.points`: where a box stands on a wagon, the ship's bays) for the scene and the
 * terminal. Run it to remake them after changing a design here:
 *
 *   node tools/authoring/makePortFiles.mjs [id …]     (none: all of them)
 *   node tools/authoring/makePortFiles.mjs scene      the Port city's scene: its voxel ship, wagons and light masts
 *                                                    (models/port.js) replaced by these objects where they stood
 *                                                    (portObjects below); run again it changes nothing
 *   node tools/authoring/makePortFiles.mjs terrain    the Port city's harbour, highway and railway: their coast land
 *                                                    (tools/authoring/lands/portCoast.js coastLand, the voxel coast:
 *                                                    the engine's portLand is the sea only) baked into a terrain each, voxel
 *                                                    for voxel (src/world/gen/port/coastBake.js; FEAT-269); a place
 *                                                    baked already is left as it is; then its roads (below)
 *   node tools/authoring/makePortFiles.mjs roads      the highway's carriageways and the harbour's access road as road
 *                                                    routes on their baked terrains (coastBake.js roadCoastZone;
 *                                                    WP-PORTDECK); run again it changes nothing
 */
import { Building, bakeBuilding } from '../../src/world/gen/building/buildingDesign.js';
import { shipStowage, FT40, CH, LINE_LOOKS } from '../../src/world/transport/port/containers.js';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { mulberry32 } from '../../src/sim/rng.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const B = {};
const r2 = (v) => Math.round(v * 100) / 100;

/** A prism of an outline in (x, z) from y0 up to y1. */
function slab(b, name, poly, y0, y1) {
  const s = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  b.mesh(name, g);
}

// The container ship: as models/port.js containerShip drew her in voxels (her numbers the Port city's: 160 × 24 m, 14 m
// to her main deck, 9 m draught), now meshes of her parts.
export const SHIP = { length: 160, beam: 24, depth: 14, draft: 9, tiers: 4 };
// (afloat, FEAT-269: her centre of mass over her keel, her run aft (m): sim/shipAfloat.js vesselSpec; her gangway: the
// object, her named point its head is at, the side it goes down (−1: her port side, −z))
export const SHIP_AFLOAT = { kg: 8, run: 3 };
export const SHIP_GANGWAY = { object: 'ships/parts/gangway', point: 'gangway', side: -1 };
B['ships/ships/container-ship'] = () => {
  const P = SHIP;
  const L = P.length / 2, Bm = P.beam / 2, D = P.depth, wl = P.draft;
  const bow = Math.min(22, P.length * 0.15);
  const b = Building();
  b.part('Bottom', 'steel', '#8a2a22', ['physics:rigid']);
  b.part('Hull', 'steel', '#26364a', ['physics:rigid']);
  b.part('Sheer', 'steel', '#d8d8d4', ['physics:rigid']);
  b.part('Hatches', 'steel', '#3f4a52', ['physics:rigid']);
  b.part('Guides', 'steel', '#6a6e72', ['physics:rigid']);
  b.part('Superstructure', 'steel', '#ecebe6', ['physics:rigid']);
  b.part('Glass', 'glass', '#1d2a33', ['physics:glass']);
  b.part('Funnel', 'steel', '#2b2b2b', ['physics:rigid']);
  b.part('Band', 'steel', '#c43c2c', ['physics:rigid']);
  const hull = [[-L, -Bm], [L - bow, -Bm], [L, 0], [L - bow, Bm], [-L, Bm]];
  slab(b, 'Bottom', hull, 0, wl - 0.5);
  slab(b, 'Hull', hull, wl - 0.5, D - 0.4);
  slab(b, 'Sheer', hull, D - 0.4, D);
  slab(b, 'Hull', [[L - bow - 8, -Bm], [L - bow, -Bm], [L, 0], [L - bow, Bm], [L - bow - 8, Bm]], D, D + 2.5);
  // the accommodation aft: its decks and their windows, the bridge and its wings, the funnel and its band
  const ax0 = -L + 9, ax1 = -L + 21;
  b.box('Superstructure', [ax0, D, -Bm + 3], [ax1, D + 14, Bm - 3]);
  for (let y = D + 2; y < D + 14; y += 2.8) b.box('Glass', [ax1 - 0.02, y, -Bm + 3.5], [ax1 + 0.05, y + 1, Bm - 3.5]);
  b.box('Superstructure', [ax0 + 2, D + 14, -Bm], [ax1, D + 16.5, Bm]);
  b.box('Glass', [ax1 - 0.02, D + 15, -Bm + 0.5], [ax1 + 0.05, D + 16.2, Bm - 0.5]);
  b.box('Funnel', [-L + 3, D, -2.5], [-L + 8.5, D + 13, 2.5]);
  b.box('Band', [-L + 3, D + 13, -2.6], [-L + 8.5, D + 15, 2.6]);
  b.box('Funnel', [-L + 3, D + 15, -2.5], [-L + 8.5, D + 18, 2.5]);
  // the bays: a hatch cover under each, the cell guides at its ends between the rows, up to its tiers' height
  const S = shipStowage(P);
  const top = S.floor + P.tiers * CH;
  const zs = [...S.rows, S.rows[S.rows.length - 1] + 2.54].map((z) => z - 0.05);
  const points = {};
  for (const [k, x] of S.bays.entries()) {
    b.box('Hatches', [x - 0.3, D, -Bm + 1], [x + FT40 + 0.3, D + 0.8, Bm - 1]);
    for (const xe of [x - 0.25, x + FT40 + 0.05]) for (const z of zs) b.box('Guides', [xe, D + 0.8, z - 0.1], [xe + 0.2, top, z + 0.1]);
    points[`bay${k + 1}`] = { type: 'mount', at: [r2(x + FT40 / 2), r2(S.floor), 0], note: `bay ${k + 1}: the middle of its first tier's floor` };
  }
  // her bollards on deck (fore and aft, each side) where her lines go to the quay
  for (const x of [L - bow - 4, L - bow - 10, -L + 4, -L + 10]) for (const s of [-1, 1]) b.cylinder('Guides', [x, D, s * (Bm - 0.8)], [x, D + 0.8, s * (Bm - 0.8)], 0.3, 0.3, 10);
  points.keel = { type: 'mount', at: [0, 0, 0], note: 'amidships on her keel: her origin' };
  points.gangway = { type: 'door', at: [-L + 24, D, -Bm], note: 'the gangway’s head at her port side (to the quay)' };
  return {
    b, kg: 18000000, hp: 2000000, zones: 6, kind: 'vehicle', category: 'Vehicles', physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 0.3 }, levels: true,
    layout: { points },
    vessel: { length: P.length, beam: P.beam, depth: P.depth, draft: P.draft, tiers: P.tiers, bays: S.bays.length, rows: S.rows.length, afloat: { ...SHIP_AFLOAT }, gangway: { ...SHIP_GANGWAY } },
    name: 'Container ship', tags: ['ship', 'container', 'cargo', 'vessel', 'sea', 'port'],
    notes: 'A 160 m container ship (beam 24 m, 14 m keel to main deck, 9 m draught), its file its source (tools/authoring/makePortFiles.mjs, own geometry): her hull (Hull, its antifouling Bottom below the waterline, its white Sheer line), the forecastle, the hatch covers of her eight bays (Hatches) and their cell guides (Guides, her bollards), the accommodation aft with its windows, bridge and wings (Superstructure, Glass), the funnel and its band. The boxes on her deck are the container objects (props/containers/container-40: the terminal works them, render/terminal.js). Her numbers (`vessel`) and named points (her bays, keel, gangway) in her entry. Frame: x to the bow, y up from the keel, z across, amidships. Placed in the Port city’s harbour in place of the voxel model of models/port.js.',
  };
};

// A flat container wagon (as models/port.js railWagons drew one): its frame x along it from its middle, y up from the rail.
B['vehicles/rail/container-wagon'] = () => {
  const b = Building();
  const W = 14.5, x0 = -W / 2;
  b.part('Frame', 'steel', '#6b3b2a', ['physics:rigid']);
  b.part('Bogies', 'steel', '#2a2a2a', ['physics:rigid']);
  for (const [a, c] of [[0.5, 3], [W - 3, W - 0.5]]) {
    b.box('Bogies', [x0 + a, 0.45, -0.8], [x0 + c, 1.0, 0.8]);
    for (const dx of [0.6, 1.9]) for (const s of [-1, 1]) b.cylinder('Bogies', [x0 + a + dx, 0.45, s * 0.72], [x0 + a + dx, 0.45, s * 0.6], 0.45, 0.45, 14);
  }
  b.box('Frame', [x0, 1.0, -1.35], [x0 + W, 1.35, 1.35]);
  for (const s of [-1, 1]) b.box('Bogies', [s > 0 ? x0 + W : x0 - 0.4, 0.9, -0.9], [s > 0 ? x0 + W + 0.4 : x0, 1.15, 0.9]);
  return {
    b, kg: 22000, hp: 8000, zones: 2, kind: 'vehicle', category: 'Vehicles', levels: true,
    layout: { points: { deck40: { type: 'mount', at: [0, 1.35, 0], note: 'a 40 ft box’s middle on its deck' }, deck20a: { type: 'mount', at: [r2(-3.53), 1.35, 0], note: 'the first 20 ft box' }, deck20b: { type: 'mount', at: [r2(3.73), 1.35, 0], note: 'the second 20 ft box' } } },
    name: 'Container wagon (flat)', tags: ['rail', 'wagon', 'container', 'freight', 'port'],
    notes: 'A flat container wagon (14.5 m, its deck 1.35 m over the rail), its file its source (tools/authoring/makePortFiles.mjs, own geometry): its frame and deck (Frame), its two bogies, wheels and buffers (Bogies). A 40 ft box or two 20 ft stand on it as the container objects (props/containers/container-40, -20) at its named points. Frame: x along it from its middle, y up from the rail.',
  };
};

// A diesel shunting locomotive (as models/port.js railWagons drew its head): x along it from its middle.
B['vehicles/rail/shunting-loco'] = () => {
  const b = Building();
  const x0 = -8.5;
  b.part('Bogies', 'steel', '#2a2a2a', ['physics:rigid']);
  b.part('Body', 'steel', '#1f4e8c', ['physics:rigid']);
  b.part('Cab', 'steel', '#e8c21e', ['physics:rigid']);
  b.part('Glass', 'glass', '#1d2a33', ['physics:glass']);
  for (const a of [0, 13]) {
    b.box('Bogies', [x0 + a, 0.45, -0.8], [x0 + a + 4, 1.1, 0.8]);
    for (const dx of [0.8, 3.2]) for (const s of [-1, 1]) b.cylinder('Bogies', [x0 + a + dx, 0.5, s * 0.72], [x0 + a + dx, 0.5, s * 0.6], 0.5, 0.5, 14);
  }
  b.box('Bogies', [x0, 1.1, -1.5], [x0 + 17, 1.6, 1.5]);
  b.box('Body', [x0 + 0.5, 1.6, -1.4], [x0 + 13.5, 4.2, 1.4]);
  b.box('Cab', [x0 + 13.5, 1.6, -1.5], [x0 + 16.8, 4.3, 1.5]);
  for (const s of [-1, 1]) b.box('Glass', [x0 + 14, 3.1, s * 1.5 - 0.02], [x0 + 16.3, 4.0, s * 1.5 + 0.02]);
  b.box('Glass', [x0 + 16.8, 3.1, -1.2], [x0 + 16.84, 4.0, 1.2]);
  return {
    b, kg: 80000, hp: 20000, zones: 2, kind: 'vehicle', category: 'Vehicles', levels: true,
    name: 'Shunting locomotive (diesel)', tags: ['rail', 'locomotive', 'diesel', 'freight', 'port'],
    notes: 'A diesel shunting locomotive (17 m), its file its source (tools/authoring/makePortFiles.mjs, own geometry): its frame, bogies and wheels (Bogies), its hood (Body), its cab (Cab) and windows (Glass). Frame: x along it from its middle (its cab to +x), y up from the rail.',
  };
};

// A terminal yard's light mast, 28 m: the pole, a head of four floodlights.
B['props/lights/yard-light-mast'] = () => {
  const H = 28;
  const b = Building();
  b.part('Mast', 'steel', '#9a9ea2', ['physics:rigid', 'anchored']);
  b.part('Head', 'steel', '#6a6e72', ['physics:rigid']);
  b.part('Lamps', 'glass', '#f4f0d8', ['physics:glass']);
  b.cylinder('Mast', [0, 0, 0], [0, H, 0], 0.45, 0.3, 16);
  b.box('Head', [-1.8, H - 0.4, -1.8], [1.8, H + 0.4, 1.8]);
  for (const [x, z] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) b.box('Lamps', [x - 0.5, H - 1.2, z - 0.5], [x + 0.5, H - 0.4, z + 0.5]);
  return {
    b, kg: 4000, hp: 3000, zones: 1, kind: 'thing', category: 'Props', levels: true,
    layout: { points: { lamps: { type: 'light', at: [0, H - 0.8, 0], note: 'the floodlights’ middle' } } },
    name: 'Light mast (yard)', tags: ['light', 'mast', 'port', 'yard', 'prop'],
    notes: 'A container terminal yard’s light mast (28 m), its file its source (tools/authoring/makePortFiles.mjs, own geometry): the tapering pole (Mast), its head (Head), four floodlights (Lamps). Placed in the Port city’s harbour in place of the voxel model of models/port.js lightMast.',
  };
};

// A highway's lighting mast, 12 m: two arms out each side (along z) with a lamp at each end.
B['props/lights/road-light-mast'] = () => {
  const H = 12, A = 5.5;
  const b = Building();
  b.part('Mast', 'steel', '#9a9ea2', ['physics:rigid', 'anchored']);
  b.part('Lamps', 'glass', '#f4f0d8', ['physics:glass']);
  b.cylinder('Mast', [0, 0, 0], [0, H, 0], 0.15, 0.12, 12);
  for (const s of [-1, 1]) {
    b.cylinder('Mast', [0, H - 0.2, 0], [0, H, s * A], 0.1, 0.08, 8);
    b.box('Lamps', [-0.3, H - 0.25, s * A - 0.5], [0.3, H, s * A + 0.5]);
  }
  return {
    b, kg: 600, hp: 1200, zones: 1, kind: 'thing', category: 'Props', levels: true,
    name: 'Light mast (road, two arms)', tags: ['light', 'mast', 'road', 'highway', 'prop'],
    notes: 'A highway’s lighting mast (12 m), its file its source (tools/authoring/makePortFiles.mjs, own geometry): the pole and two arms 5.5 m out each side along z (Mast), a lamp at each arm’s end (Lamps). Placed on the Port city’s highway median in place of the voxel model of models/port.js lightMast (kind road).',
  };
};

// A ship's gangway (an accommodation gangway, aluminium): its frame x along it (its head at −length/2, its foot at
// +length/2), y up from its stringers' underside (its deck's top at `deck`), z across. Hinged at its head (the pivot),
// a roller under its foot that rolls on the quay as the ship rises and falls. Its numbers (`gangway`) in its entry: what
// sim/shipAfloat.js rigs it by (its length, width, deck and rails; how far up and down it swings, degrees).
export const GANGWAY = { length: 7, width: 0.9, deck: 0.3, rail: 1.0, min: -10, max: 40 };
B['ships/parts/gangway'] = () => {
  const G = GANGWAY;
  const L = G.length / 2, w = G.width / 2, t = G.deck;
  const b = Building();
  b.part('Stringers', 'aluminium', '#b8bcbf', ['physics:rigid']);
  b.part('Treads', 'aluminium', '#8e9396', ['physics:rigid']);
  b.part('Rails', 'aluminium', '#d0d3d5', ['physics:rigid']);
  b.part('Roller', 'rubber', '#262626', ['physics:rigid']);
  // the stringers either side, the deck plate between them, its treads across it every 0.4 m
  for (const s of [-1, 1]) b.box('Stringers', [-L, 0, s > 0 ? w : -w - 0.08], [L, t, s > 0 ? w + 0.08 : -w]);
  b.box('Treads', [-L, t - 0.05, -w], [L, t - 0.02, w]);
  for (let x = -L + 0.3; x < L - 0.1; x += 0.4) b.box('Treads', [x, t - 0.02, -w], [x + 0.05, t, w]);
  // the stanchions every metre and the handrails over them, `rail` over the deck
  for (const s of [-1, 1]) {
    const z = s * (w + 0.04);
    for (let x = -L + 0.1; x <= L - 0.05; x += 1) b.cylinder('Rails', [x, t, z], [x, t + G.rail, z], 0.02, 0.02, 8);
    b.cylinder('Rails', [-L + 0.05, t + G.rail, z], [L - 0.05, t + G.rail, z], 0.025, 0.025, 8);
    b.cylinder('Rails', [-L + 0.05, t + G.rail / 2, z], [L - 0.05, t + G.rail / 2, z], 0.015, 0.015, 6);
  }
  // the roller across its foot, under it (its underside the gangway's lowest point)
  b.cylinder('Roller', [L - 0.15, 0.12, -w], [L - 0.15, 0.12, w], 0.12, 0.12, 14);
  const rad = (d) => Math.round(((d * Math.PI) / 180) * 1e4) / 1e4;
  return {
    b, kg: 450, hp: 900, zones: 1, kind: 'thing', category: 'Vehicles', levels: true,
    // (its hinge: about z at its head, on its deck; lowered is a turn about −z)
    pivots: [{ name: 'hinge', label: 'Gangway hinge (its head)', role: 'hinge', at: [-L, t, 0], axis: [0, 0, -1], min: rad(G.min), max: rad(G.max), parts: ['Stringers', 'Treads', 'Rails', 'Roller'] }],
    layout: { points: { head: { type: 'mount', at: [-L, t, 0], note: 'its head: the hinge on the ship’s deck' }, foot: { type: 'mount', at: [r2(L - 0.15), 0, 0], note: 'its foot: the roller on the quay' } } },
    gangway: { ...G },
    name: 'Gangway (ship’s, aluminium)', tags: ['gangway', 'ship', 'port', 'walkway', 'vessel'],
    notes: 'A ship’s accommodation gangway (7 m, its walkway 0.9 m wide), its file its source (tools/authoring/makePortFiles.mjs, own geometry): its stringers either side and the deck plate between (Stringers), the treads across it (Treads), the stanchions and handrails (Rails), the roller under its foot (Roller). Hinged at its head (its rig’s pivot); its numbers (`gangway`) what sim/shipAfloat.js rigs it by from a ship’s deck down to the quay. Frame: x along it (its head at −3.5, its foot at +3.5), y up from its underside, z across.',
  };
};

/**
 * The Port city's things that were voxel models (models/port.js containerShip, railWagons, lightMast) as these objects:
 * zone → its objects with each replaced in its place by the placed objects (the train: its locomotive, its wagons and
 * their boxes, each a container object in a line's look by the train's seed, as the model loaded it).
 */
export function portObjects(objects) {
  const out = [];
  const put = (id, x, z, y, rotation = 0, name = undefined) => ({ type: 'imported', params: { id, ...(name ? { name } : {}), scale: 1 }, x: r2(x), z: r2(z), y, rotation, ignite: false });
  for (const o of objects) {
    const p = o.params ?? {};
    if (o.type === 'containerShip') out.push(put('ships/ships/container-ship', o.x, o.z, o.y, o.rotation ?? 0, 'Container ship'));
    else if (o.type === 'lightMast') out.push(put(p.kind === 'road' ? 'props/lights/road-light-mast' : 'props/lights/yard-light-mast', o.x, o.z, o.y, o.rotation ?? 0));
    else if (o.type === 'railWagons') {
      const R = mulberry32((p.seed ?? 1) >>> 0 || 1);
      let x = o.x;
      if (p.loco !== false) (out.push(put('vehicles/rail/shunting-loco', x + 8.5, o.z, o.y, 180)), (x += 18));
      for (let k = 0; k < (p.wagons ?? 5); k++) {
        const cx = x + 7.25;
        out.push(put('vehicles/rail/container-wagon', cx, o.z, o.y));
        const box = (len, dx) => out.push(put(`props/containers/container-${len}${'#' + LINE_LOOKS[Math.floor(R() * LINE_LOOKS.length) % LINE_LOOKS.length]}`, cx + dx, o.z, typeof o.y === 'number' ? r2(o.y + 1.35) : o.y));
        if (R() < (p.fill ?? 0.8)) {
          if (R() < 0.6) box(40, 0);
          else (box(20, -3.53), box(20, 3.73));
        }
        x += 15.5;
      }
    } else out.push(o);
  }
  return out;
}

async function writeScene() {
  const path = `${ROOT}/public/examples/scenes/portCity/portCity.scene.json`;
  const F = JSON.parse(await readFile(path, 'utf8'));
  let n = 0;
  for (const zd of Object.values(F.scene.zones ?? {})) {
    if (!zd.objects?.some((o) => PORT_VOXELS.has(o.type))) continue;
    n += zd.objects.filter((o) => PORT_VOXELS.has(o.type)).length;
    zd.objects = portObjects(zd.objects);
  }
  await writeFile(path, JSON.stringify(F) + '\r\n');
  console.log(`portCity: ${n} voxel models replaced by library objects`);
}
const PORT_VOXELS = new Set(['containerShip', 'railWagons', 'lightMast']);

/** The Port city's coast places baked into terrains (coastBake.js), each from its world as the scene builds it now. */
async function writeTerrains() {
  const { createSimulation } = await import('../../src/sim/createSimulation.js');
  const { registerEntries, normalizeEntry } = await import('../../src/objects/modelLibrary.js');
  const { bakeCoastZone, isBakedCoast, roadCoastZone } = await import('../../src/world/gen/port/coastBake.js');
  const { writeSceneFile } = await import('./makeCity.mjs');
  const { diskScene } = await import('../../src/files/sceneKeys.js');
  // (a place's coast as voxels: the authoring tool's coastLand stands in for the engine's sea-only portLand, FEAT-488)
  const { MODELS } = await import('../../src/models/index.js');
  const { withCoastLand } = await import('./lands/portCoast.js');
  const F = JSON.parse(await readFile(`${ROOT}/public/examples/scenes/portCity/portCity.scene.json`, 'utf8'));
  const done = [];
  for (const key of COAST_PLACES) {
    const zd = F.scene.zones[key];
    if (!zd || isBakedCoast(zd)) continue;
    // (the library's objects the place puts on its coast: as the page has them, so what stands on them stands as there)
    const ids = new Set(zd.objects.filter((o) => o.type === 'imported').map((o) => o.params.id.split('#')[0]));
    const entries = [];
    for (const id of ids) entries.push(normalizeEntry(JSON.parse(await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8'))));
    registerEntries(entries);
    const sim = await withCoastLand(MODELS, () => createSimulation({ ...diskScene('portCity'), zone: key, noFire: true }));
    F.scene.zones[key] = bakeCoastZone(zd, sim.world);
    done.push(key);
  }
  roadZones(F, roadCoastZone);
  await writeSceneFile('portCity', F);
  console.log(`portCity: ${done.length ? done.join(', ') + ' baked into terrains' : 'nothing to bake'}`);
}
const COAST_PLACES = ['harbour', 'highway', 'railway'];
/** The coast places' roads as road routes on their terrains (coastBake.js roadCoastZone): → the places changed. */
function roadZones(F, roadCoastZone) {
  const done = [];
  for (const key of COAST_PLACES) {
    const zd = F.scene.zones[key];
    if (!zd) continue;
    const z2 = roadCoastZone(zd, key);
    if (JSON.stringify(z2) !== JSON.stringify(zd)) (F.scene.zones[key] = z2), done.push(key);
  }
  return done;
}
async function writeRoads() {
  const { roadCoastZone } = await import('../../src/world/gen/port/coastBake.js');
  const { writeSceneFile } = await import('./makeCity.mjs');
  const F = JSON.parse(await readFile(`${ROOT}/public/examples/scenes/portCity/portCity.scene.json`, 'utf8'));
  const done = roadZones(F, roadCoastZone);
  await writeSceneFile('portCity', F);
  console.log(`portCity: ${done.length ? 'the roads of ' + done.join(', ') + ' laid as routes' : 'no roads to lay'}`);
}

// (run as a script; imported (the tests: portObjects) it does nothing)
const MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (MAIN && process.argv.includes('terrain')) {
  await writeTerrains();
  process.exit(0);
}
if (MAIN && process.argv.includes('roads')) {
  await writeRoads();
  process.exit(0);
}
if (MAIN && process.argv.includes('scene')) {
  await writeScene();
  process.exit(0);
}
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(B);
for (const id of MAIN ? want.filter((i) => B[i]) : []) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  if (R.vessel) E.vessel = R.vessel;
  if (R.gangway) E.gangway = R.gangway;
  // (a ship's collision on the harbour's metre grid: her hull's voxels a metre each)
  if (id.startsWith('ships/ships/')) E.collision = { mode: 'voxels', cell: 1 };
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

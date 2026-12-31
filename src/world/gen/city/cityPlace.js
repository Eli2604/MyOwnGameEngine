import { layoutOf, layoutOpts } from './streetsLayout.js';
import { PLACE } from '../../../models/composite.js';
import { rng } from './layout.js';
import { parkObjects } from './parks.js';

/**
 * A city as a place of a world (the Port city world lays it out; its people and its traffic go
 * by its layout):
 *
 *   cityPlace({ seed, size: [w, d], origin, entry, h }) -> { objects, layout, world, interiors }
 *
 * The generator's (an editor and script tool: src/world/gen/city/cityMake.js, tools/authoring/makeCity.mjs scene):
 * what it makes is written into the scene's file (the Port city's), which the page reads as it
 * opens; the page runs none of it (FEAT-205 (e) 8, PLAN3 HI).
 *
 *  - objects: the place's objects in its own frame (metres from its corner): its streets
 *    (library/models/cityStreets.json: roads, pavements, markings, crossings, street lights, car parks,
 *    the park), trees along the avenues and in the parks (each park's plan: its layout file's trees and library
 *    objects, the benches and lamps drawn by render/cityProps.js; ./parks.js, FEAT-479), and its buildings
 *    (library/models/cityBuilding.json) as shells: their outsides as they are, windows where their rooms
 *    have them, entrance doors; hollow floors inside.
 *  - layout: src/world/gen/city/layout.js's (the roads, blocks, buildings, units, car parks, the entry).
 *  - world: the world it wants (its size, its height for its tallest building, a coarse grid).
 *  - interiors: [{ building, keys }] each building's inside as places of their own.
 *
 * The insides, on demand. A city's grid is coarse (a metre: 400 × 50 × 400 m is 8 M cells
 * already); a building's rooms, stairs and furniture want 0.2 m. So each building's inside is a
 * place of its own (a child of type 'place' of the building: models/composite.js), with the
 * building in full detail on a 0.2 m grid: built the first time you go in by its door (its
 * main entrance is a portal into it, its own front door a portal back out to the street), as
 * the Fantasy world's places are built the first time you get there. A tall building's inside
 * is split into bands of a few floors (each at most ~2.5 M cells), its stairs portals from one
 * band up to the next. Those within `prebuildNear` (40 m) of the camera are built ahead in the
 * background (main.js asks sim/prebuild.js for them: interiorsNear below), so the door opens
 * at once. Far off the city's buildings can be bare boxes (`boxBeyond`: no windows, no doors).
 */
export const INTERIOR_H = 0.2;
export const INTERIOR_MAX_CELLS = 2.5e6;
const LABEL = { apartments: 'Apartments', offices: 'Offices', shop: 'Shop', house: 'House', school: 'School', hospital: 'Hospital', police: 'Police station', fire: 'Fire station' };

export function cityPlace({ seed = 1, size = [400, 400], origin = [0, 0, 0], h = 1, interiors = true, keyPrefix = 'city-', boxBeyond = Infinity, from = null, entry = null, rail = null, centre = null } = {}) {
  const [w, d] = size;
  // (a city on the railway: its station's strip along the north edge, src/world/gen/city/layout.js `rail`)
  const streets = { seed, width: w, depth: d, ...(rail ? { rail: rail.from, station: rail.name ?? '' } : {}), ...(centre ? { centreX: centre[0], centreZ: centre[1] } : {}) };
  const layout = layoutOf(seed, w, d, layoutOpts(streets));
  // (the highway comes in at the west edge, halfway down: the layout's main avenue starts there)
  if (entry && (entry.p[0] !== layout.entry.p[0] || Math.abs(entry.p[1] - layout.entry.p[1]) > 0.5)) console.warn(`cityPlace: the entry is at ${layout.entry.p}, not ${entry.p}`);
  const R = rng(seed * 7 + 3);
  const objects = [{ type: 'cityStreets', params: streets, x: w / 2, z: d / 2 }];
  // trees: along the avenues' pavements, in the park
  const N = layout.roads.nodes;
  for (const e of layout.roads.edges) {
    if (e.kind !== 'avenue') continue;
    const [ax, az] = N[e.a].p, [bx, bz] = N[e.b].p;
    const alongX = Math.abs(bz - az) < 1e-6;
    const len = Math.hypot(bx - ax, bz - az);
    const off = e.width / 2 + 2.6;
    for (let s = 16; s < len - 16; s += 32) {
      const t = s / len;
      const x = ax + (bx - ax) * t + (alongX ? 0 : -off), z = az + (bz - az) * t + (alongX ? -off : 0);
      objects.push({ type: 'tree', params: { species: R() < 0.5 ? 'oak' : 'willow', height: 6 + R() * 3, crownRadius: 1.8 + R(), seed: 1 + Math.floor(R() * 900), varied: 1 }, x, z, y: h });
    }
  }
  for (const pk of layout.parks) {
    // (a park laid out by its layout file: its trees and library objects where the plan has them; FEAT-479, ./parks.js)
    if (pk.plan) {
      objects.push(...parkObjects(pk.plan, h));
      continue;
    }
    const xs = pk.poly.map((q) => q[0]), zs = pk.poly.map((q) => q[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let k = 0; k < 14; k++) {
      const x = x0 + 4 + R() * (x1 - x0 - 8), z = z0 + 4 + R() * (z1 - z0 - 8);
      if (Math.abs(x - (x0 + x1) / 2) < 4 || Math.abs(z - (z0 + z1) / 2) < 4) continue;
      objects.push({ type: 'tree', params: { species: ['oak', 'pine', 'willow'][k % 3], height: 7 + R() * 5, crownRadius: 2 + R() * 1.5, seed: 1 + Math.floor(R() * 900), varied: 1 }, x, z, y: h });
    }
  }
  const ints = [];
  let tallest = 0;
  for (const b of layout.buildings) {
    tallest = Math.max(tallest, b.height + (b.kind === 'house' ? 4 : 1.2) + h);
    const far = from ? Math.hypot(b.x - from[0], b.z - from[1]) > boxBeyond : false;
    const params = { kind: b.kind, width: b.width, depth: b.depth, floors: b.floors, floorH: b.floorH, mixed: b.mixed, seed: b.seed % 999999 || 1, detail: far ? 'box' : 'shell' };
    // (on the city's level: one layer over the world's ground, library/models/cityStreets.json)
    const obj = { type: 'cityBuilding', params, x: b.x, z: b.z, y: h, rotation: b.rotation, name: `${LABEL[b.kind]} ${b.id}` };
    if (interiors && !far) {
      const bands = interiorPlaces(b, `${keyPrefix}${b.id}`);
      obj.params.doorTo = bands[0].key;
      obj.children = bands;
      ints.push({ building: b.id, keys: bands.map((q) => q.key) });
    }
    objects.push(obj);
  }
  return {
    objects,
    layout,
    // (its size and grid; its ground is the world's: the roads are laid in its top layer, all at one level)
    world: { size: [w, Math.ceil(tallest + 4), d], h },
    interiors: ints,
    origin,
  };
}

/**
 * The inside of a building as places (one, or a band of floors each for a tall one): each a
 * world of 0.2 m voxels round the building in full detail, the first's front door out to the
 * street ('..'), the bands' stairs portals between them. b: a layout building.
 */
export function interiorPlaces(b, key, { h = INTERIOR_H, maxCells = INTERIOR_MAX_CELLS } = {}) {
  const W = b.width, D = b.depth, H = b.floorH, F = b.floors;
  const sx = W + 4, sz = D + 6;
  const perM = (sx * sz) / h ** 3;
  const n = Math.max(1, Math.min(F, Math.floor((maxCells / perM - 3) / H)));
  const keys = [];
  for (let lo = 0; lo < F; lo += n) keys.push(lo === 0 ? key : `${key}-${lo}`);
  return keys.map((k, i) => {
    const lo = i * n, hi = Math.min(F, lo + n);
    const sy = Math.round(Math.ceil(((hi - lo) * H + (hi === F ? 4 : 1)) / h / 2) * h * 2 * 100) / 100;
    const floors = hi - lo > 1 ? `floors ${lo}–${hi - 1}` : `floor ${lo}`;
    return {
      type: PLACE,
      key: k,
      name: `${LABEL[b.kind]} ${b.id}${keys.length > 1 ? `: ${floors}` : ''}`,
      label: `${LABEL[b.kind]} ${b.id}${keys.length > 1 ? ` (${floors})` : ''}`,
      indoor: true,
      exposure: 'indoor',
      // (a building's inside: a zone to go to by its door, not a place of the world's own: left out
      // where the places are listed or drawn, main.js, editor/editor.js, files/sceneKeys.js placeBoxes)
      interior: true,
      world: { size: [sx, sy, sz], h, ground: 'concrete' },
      weather: { ambient: 19, humidity: 0.45 },
      view: { camera: [sx / 2, sy * 0.8, sz + 6], walk: true },
      ...(i === 0 ? { prebuildNear: 40 } : {}),
      x: 0,
      y: lo * H,
      z: 1.5,
      objects: [
        {
          type: 'cityBuilding',
          params: { kind: b.kind, width: W, depth: D, floors: F, floorH: H, mixed: b.mixed, seed: b.seed % 999999 || 1, detail: 'full', floorFrom: lo, floorTo: hi, exitTo: i === 0 ? '..' : '', upTo: keys[i + 1] ?? '', downTo: keys[i - 1] ?? '' },
          x: sx / 2,
          z: D / 2 + 1.5,
        },
      ],
    };
  });
}

/**
 * The building interiors of the place `current` near the camera (cam: in that place's frame, a
 * Vector3 or [x, y, z]): [{ name, d }] those within their `prebuildNear`, nearest first. main.js
 * has sim/prebuild.js build them ahead.
 */
export function interiorsNear(zones, current, cam) {
  const here = zones?.[current]?.origin ?? zones?.[current]?.box;
  if (!here || !cam) return [];
  const c = Array.isArray(cam) ? cam : [cam.x, cam.y, cam.z];
  const out = [];
  for (const [name, z] of Object.entries(zones)) {
    if (!z.prebuildNear || z.within !== current || !z.box) continue;
    const min = z.box.map((v, k) => v - here[k]);
    const max = min.map((v, k) => v + z.world.size[k]);
    const dd = Math.hypot(...[0, 1, 2].map((k) => Math.max(0, min[k] - c[k], c[k] - max[k])));
    if (dd < z.prebuildNear) out.push({ name, d: dd });
  }
  return out.sort((a, b) => a.d - b.d);
}

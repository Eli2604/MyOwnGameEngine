import { wireTopping, TOPPINGS } from '../sim/wire.js';
import { hexToRgb } from './util.js';
import { PLACE } from './composite.js';
import { primModel } from './primFile.js';

/**
 * The buildings and groundwork of a military base (the camp island's complex, the carrier's file, zone camp):
 *
 *  - hqBuilding: the headquarters, a flat-roofed concrete block (windows, a parapet, an antenna
 *    mast, air-conditioning units, a flagpole). Its inside is a place of its own (a child of type
 *    'place', models/composite.js): the office corridor with sprinklers (models/hallway.js), built
 *    only when you go in by its door (E at the door: a portal to `doorTo`).
 *  - barracks: a long single-storey hut (walls, windows, two doors that open, a gable roof).
 *  - helipad: a concrete pad with its yellow ring and the white H, lights round its edge.
 *  - guardPost: the gate: a sentry booth beside the road and a barrier arm across it (a door: E),
 *    run by sim/gates.js: drivers radio the base to have it raised, a sentry works it.
 *  - blastWall: a run of concrete T-wall panels (the perimeter).
 *  - road: a strip of tarmac (or hardstanding) laid in the ground's top layer: no step up.
 *
 * Local frames: x along the length (a road's, a wall's), z across, y up from the ground; the
 * headquarters' door is on its +z side.
 */
const thinOf = (h) => (m) => Math.min(1, Math.max(0.004, m / h));

/**
 * The corridor with sprinklers as a place inside the headquarters (the old Hallway with sprinklers scene).
 * Its world is the building's footprint (width x depth: hqBuilding's params), so its box in the overview
 * lies on the building (models/composite.js placeAt: centred on the building's origin) and the corridor
 * in it fits within the building's walls (12 m long by default, along x, centred).
 */
export function hqCorridorPlace(key = 'headquarters', { width = 14, depth = 8 } = {}) {
  // (the hallway's footprint, models/hallway.js: the corridor 2 m wide, walls 0.2 m, the offices on +z)
  const length = Math.max(4, Math.min(30, width - 2));
  const roomDepth = Math.max(2, Math.min(3, depth - 3.2));
  const span = [-1.2, 1.4 + roomDepth]; // (z from the corridor's centre line: its back wall, the offices' outer wall)
  return {
    type: PLACE,
    key,
    name: 'Headquarters: office corridor with sprinklers',
    label: 'HQ corridor (sprinklers)',
    indoor: true,
    exposure: 'indoor', // (no weather in an office corridor)
    world: { size: [width, 4.2, depth], h: 0.1 },
    weather: { ambient: 18, humidity: 0.5 },
    timeScale: 1,
    view: { camera: [1.2, 3.8, -1.5], walk: true },
    x: 0,
    y: 0,
    z: 0,
    // the gas pipe bursts after 20 s; the glass bulbs burst at 68 °C; the entrance door leads out ('..')
    objects: [{ type: 'hallway', params: { length, roomDepth, sprinklers: true, exitTo: '..', exitLabel: 'Door: out to the base' }, x: width / 2, z: depth / 2 - (span[0] + span[1]) / 2 }],
  };
}

// (its shape is files now: FEAT-200, WP-E; what its builder made at f015e5af for the scenes' parameters and its defaults,
// generated/hqBuilding/<hash>: scripts/makeMilitaryBaseFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const hqBuilding = primModel('hqBuilding', {
  // (where its door leads does not shape it: made with a door that leads in, the placement's put here)
  free: ['doorTo', 'doorLabel'],
  bake: { doorTo: 'inside' },
  pass(out, p) {
    out.portals = p.doorTo ? out.portals.map((q) => ({ ...q, to: p.doorTo, label: p.doorLabel })) : [];
    return out;
  },
  label: 'Headquarters building (its corridor a place inside)',
  params: {
    width: { value: 14, min: 6, max: 40, step: 0.5, label: 'Length along X (m)' },
    depth: { value: 8, min: 5, max: 20, step: 0.5, label: 'Depth along Z (m)' },
    height: { value: 3.6, min: 2.8, max: 8, step: 0.1, label: 'Height to the roof (m)' },
    color: { value: '#b8b29b', color: true, label: 'Wall colour' },
    doorX: { value: -3, min: -20, max: 20, step: 0.5, label: 'Door at X (m from the middle, on the +z side)' },
    doorTo: { value: 'headquarters', label: 'Place the door leads into' },
    doorLabel: { value: 'Door: into the headquarters', label: 'What the door is (its hint)' },
    flag: { value: true, label: 'Flagpole by the door' },
    mast: { value: true, label: 'Antenna mast on the roof' },
  },
  children: () => [hqCorridorPlace()],
});

// (its shape is files now: FEAT-200, WP-E; what its builder made at f015e5af for the scenes' parameters and its defaults,
// generated/barracks/<hash>: scripts/makeMilitaryBaseFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const barracks = primModel('barracks', {
  label: 'Barracks hut',
  params: {
    length: { value: 11, min: 4, max: 30, step: 0.5, label: 'Length along X (m)' },
    width: { value: 6, min: 3, max: 12, step: 0.5, label: 'Width along Z (m)' },
    height: { value: 2.8, min: 2.2, max: 4, step: 0.1, label: 'Wall height (m)' },
    color: { value: '#6d7350', color: true, label: 'Wall colour' },
    roofColor: { value: '#4a4f45', color: true, label: 'Roof colour' },
    doorsOpen: { value: false, label: 'Doors open' },
  },
});

// (its shape is files now: FEAT-200, WP-E; what its builder made at f015e5af for the scenes' parameters and its defaults,
// generated/helipad/<hash>: scripts/makeMilitaryBaseFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const helipad = primModel('helipad', {
  label: 'Helipad (its ring, the H, lights round the ring)',
  params: {
    size: { value: 13, min: 6, max: 30, step: 0.5, label: 'Size (m, square)' },
    lights: { value: true, label: 'Lights round the ring' },
  },
});

// (its shape is files now: FEAT-200, WP-E; what its builder made at f015e5af for the scenes' parameters and its defaults,
// generated/guardPost/<hash>: scripts/makeMilitaryBaseFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export const guardPost = primModel('guardPost', {
  // (who mans it, its radio and its lockdown do not shape it: the placement's put on its gate here)
  free: ['unit', 'callsign', 'remote', 'lockdown'],
  pass(out, p) {
    out.gates = out.gates.map((g) => ({ ...g, unit: p.unit === 'none' ? null : p.unit, callsign: p.callsign || 'Base', remote: !!p.remote, lockdown: !!p.lockdown }));
    return out;
  },
  label: 'Gate guard post (sentry booth, barrier arm)',
  params: {
    roadWidth: { value: 6, min: 3, max: 12, step: 0.5, label: 'Road width the barrier spans (m)' },
    side: { value: '-z', options: ['-z', '+z'], label: 'Booth on the side of the road' },
    barrierOpen: { value: false, label: 'Barrier up' },
    unit: { value: 'Lima', options: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Kilo', 'Lima', 'none'], label: "Sentries' call sign (who mans it)" },
    callsign: { value: 'Base', label: 'Base call sign (the radio a driver calls)' },
    remote: { value: true, label: 'Base can raise it remotely (no sentry needed)' },
    lockdown: { value: false, label: 'Lockdown (every request denied)' },
  },
});

export const blastWall = {
  label: 'Blast wall (concrete T-wall panels)',
  params: {
    length: { value: 8, min: 1.5, max: 80, step: 0.5, label: 'Length (m)' },
    height: { value: 2.6, min: 1, max: 5, step: 0.1, label: 'Height (m)' },
    thickness: { value: 0.4, min: 0.2, max: 1, step: 0.05, label: 'Thickness (m)' },
    panel: { value: 1.5, min: 0.5, max: 4, step: 0.1, label: 'Panel width (m)' },
    topping: { value: 'barbed wire', options: TOPPINGS, label: 'Wire along its top (the agents do not climb over it)' },
  },
  build(p, { h }) {
    const L = p.length / 2;
    const T = Math.max(h, p.thickness) / 2;
    const prims = [];
    const n = Math.max(1, Math.round(p.length / p.panel));
    for (let k = 0; k < n; k++) {
      const x0 = -L + (p.length * k) / n;
      const x1 = -L + (p.length * (k + 1)) / n;
      const c = k % 2 ? 0.58 : 0.62;
      // (down into the ground a little: no gap under it where the ground falls away)
      prims.push(
        { shape: 'box', min: [x0, -0.6, -T], max: [x1, p.height, T], material: 'concrete', color: [c, c - 0.01, c - 0.05], variation: 0.03, anchored: true },
        // the T's foot
        { shape: 'box', min: [x0, -0.6, -T - 0.4], max: [x1, Math.min(0.4, p.height), T + 0.4], material: 'concrete', color: [c, c - 0.01, c - 0.05], variation: 0.03, anchored: true },
      );
    }
    return { prims, wires: wireTopping(p.topping, p.length, p.height) };
  },
};

export const road = {
  label: 'Road / hardstanding (laid in the ground)',
  params: {
    length: { value: 8, min: 1, max: 120, step: 0.5, label: 'Length along X (m)' },
    width: { value: 5, min: 1, max: 30, step: 0.5, label: 'Width along Z (m)' },
    color: { value: '#3a3b3d', color: true, label: 'Surface colour' },
    centreLine: { value: true, label: 'Dashed centre line' },
    posts: { value: true, label: 'Marker posts at its ends' },
    material: { value: 'concrete', options: ['concrete', 'soil', 'grass', 'quarrySand'], label: 'Surface (concrete: a road; soil, grass: a verge, a field)' },
    inGround: { value: false, label: 'In the world’s own ground layer (at y 0: no step up onto it)' },
  },
  build(p, { h }) {
    const L = p.length / 2;
    const Wz = p.width / 2;
    // its top level with the ground's: it is the ground's top layer (no step to trip on); at the
    // world's bottom that layer is the world's own ground (inGround: the voxelizer lets it lay itself there)
    const g = !!p.inGround;
    const mat = p.material ?? 'concrete';
    const prims = [{ shape: 'box', min: [-L, -h, -Wz], max: [L, 0, Wz], material: mat, color: hexToRgb(p.color), variation: mat === 'concrete' ? 0.03 : 0.14, anchored: true, inGround: g, ...(mat === 'grass' ? { moisture: 0.7 } : {}) }];
    if (p.centreLine && p.width >= 3)
      for (let x = -L + 1; x < L - 1; x += 4)
        prims.push({ shape: 'box', min: [x, -h, -Math.max(h, 0.12) / 2], max: [Math.min(L, x + 2), 0, Math.max(h, 0.12) / 2], material: 'concrete', color: [0.9, 0.9, 0.85], anchored: true, inGround: g });
    if (p.posts)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) prims.push({ shape: 'box', min: [a * L - 0.08, 0, b * (Wz + 0.3) - 0.08], max: [a * L + 0.08, 1.0, b * (Wz + 0.3) + 0.08], material: 'plastic', color: [0.92, 0.92, 0.9], density: 0.3, anchored: true });
    return { prims };
  },
};

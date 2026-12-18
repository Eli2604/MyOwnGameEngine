/**
 * The buildings modelled part by part (FEAT-200, PLAN3 GZ, package V): each part a closed mesh of one sim material at
 * its real thickness, written to the 📦 library (public/library/objects/<id>/) as the building's file, which is then
 * its source (models/buildingFile.js voxelizes it). Pieces stored once (buildings/parts/timber) are placed by the
 * building's layout table (its entry's `layout`). Run it to remake one after changing it here:
 *
 *   node scripts/makeBuildingFiles.mjs [id …]     (none: all of them)
 *
 * Helpers (src/models/buildingDesign.js, shared with the editor's house generator, models/houseGenerator.js): Building()
 * part, box, hexa (8 corners), prism, gable (a roof's two slopes), plate and wall (round their openings); bakeBuilding.
 * The scenes' houses are written here by the house generator from their parameters (SCENE_HOUSES).
 */
import { Building, bakeBuilding, standBuilding } from '../src/models/buildingDesign.js';
import { houseDesign } from '../src/models/houseGenerator.js';
import { TEMPLE_FILES } from '../src/models/temple.js';
import { writeObject } from '../scripts/devObjects.mjs';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');

const B = {};

// The garage of the walled yard (scene: 6.4 × 3.4 m, 2.5 m high): concrete block walls and a flat concrete roof
// slab (20 cm), a lintel over the door; the up-and-over door a 1.2 mm steel sheet on its pivot at its head.
B['buildings/garage'] = () => {
  const L = 6.4, W = 3.4, H = 2.5, t = 0.2;
  const b = Building();
  b.part('Walls', 'concrete', [0.7, 0.69, 0.66], ['anchored', 'vary:0.04']);
  b.part('Roof slab', 'concrete', [0.7, 0.69, 0.66], ['vary:0.04']);
  b.part('Lintel', 'concrete', [0.7, 0.69, 0.66], ['vary:0.04']);
  b.part('Door', 'steel', '#8c9299', ['vary:0.02']);
  b.box('Walls', [-L / 2, 0, -W / 2], [-L / 2 + t, H, W / 2]);
  b.box('Walls', [-L / 2 + t, 0, -W / 2], [L / 2, H, -W / 2 + t]);
  b.box('Walls', [-L / 2 + t, 0, W / 2 - t], [L / 2, H, W / 2]);
  b.box('Roof slab', [-L / 2 - 0.1, H, -W / 2 - 0.1], [L / 2 + 0.1, H + t, W / 2 + 0.1]);
  b.box('Lintel', [L / 2 - t, 2.05, -W / 2 + t], [L / 2, H, W / 2 - t]);
  b.box('Door', [L / 2 - t / 2 - 0.0006, 0, -W / 2 + t], [L / 2 - t / 2 + 0.0006, 2.05, W / 2 - t]);
  return {
    b, kg: 30000, hp: 3000, zones: 3,
    pivots: [{ name: 'door', label: 'Door', role: 'door', at: [L / 2 - t / 2, 2.05, 0], axis: [0, 0, 1], min: 0, max: 1.5, parts: ['Door'] }],
    name: 'Garage', tags: ['garage', 'building', 'rigged'],
    notes: 'The walled yard’s garage (6.4 × 3.4 m, 2.5 m high), its file its source (FEAT-200): block walls and a flat roof slab of concrete (20 cm), a lintel over the door, the up-and-over door a 1.2 mm steel sheet on its pivot at its head. Placed in a scene as a building (models/buildingFile.js) its parts are voxelized by their materials. Shut, it is a closed room: a car left running in it fills it with its fumes (sim/exhaust.js).',
  };
};

// The kitchen garden's greenhouse (scene: 6 × 3 m, 2.2 m to the eaves): a brick sill (one brick, 10 cm) round it, 4 mm
// glass walls and a glass gable roof on a pine frame (corner posts, eave and ridge beams, a rafter a metre), a door gap
// in the front (+x), the bed of soil and its crops inside.
B['buildings/greenhouse'] = () => {
  const L = 3, W = 1.5, H = 2.2, sill = 0.4, bt = 0.1, g = 0.004, fp = 0.05;
  const b = Building();
  b.part('Sill', 'brick', [0.62, 0.32, 0.24], ['anchored']);
  b.part('Glass', 'glass', [0.82, 0.9, 0.92], ['vary:0.01']);
  b.part('Frame', 'pine', [0.85, 0.85, 0.8]);
  b.part('Soil', 'soil', [0.3, 0.22, 0.15]);
  b.part('Crops', 'grass', [0.3, 0.55, 0.22]);
  b.box('Sill', [-L, 0, -W], [L, sill, -W + bt]);
  b.box('Sill', [-L, 0, W - bt], [L, sill, W]);
  b.box('Sill', [-L, 0, -W + bt], [-L + bt, sill, W - bt]);
  b.box('Sill', [L - bt, 0, -W + bt], [L, sill, W - bt]);
  const m = bt / 2; // (the panes stand on the sill's middle)
  b.box('Glass', [-L, sill, -W + m - g / 2], [L, H, -W + m + g / 2]);
  b.box('Glass', [-L, sill, W - m - g / 2], [L, H, W - m + g / 2]);
  b.box('Glass', [-L + m - g / 2, sill, -W + bt], [-L + m + g / 2, H, W - bt]);
  b.box('Glass', [L - m - g / 2, sill, -W + bt], [L - m + g / 2, H, -0.4]);
  b.box('Glass', [L - m - g / 2, sill, 0.4], [L - m + g / 2, H, W - bt]);
  b.gable('Glass', -L, L, H, W, 0.9, g, fp);
  // the frame: corner posts, the door's posts, eave beams, the ridge, a rafter a metre (the panes lie on them)
  for (const x of [-L, L - fp]) for (const z of [-W, W - fp]) b.box('Frame', [x, sill, z], [x + fp, H, z + fp]);
  for (const z of [-0.4 - fp, 0.4]) b.box('Frame', [L - fp, sill, z], [L, H, z + fp]);
  for (const z of [-W, W - fp]) b.box('Frame', [-L, H - fp, z], [L, H, z + fp]);
  b.box('Frame', [-L, H + 0.9 - fp, -fp / 2], [L, H + 0.9, fp / 2]);
  for (let x = -L; x <= L + 1e-6; x += 1) b.gable('Frame', Math.min(L - fp, Math.max(-L, x - fp / 2)), Math.min(L, Math.max(-L + fp, x + fp / 2)), H, W, 0.9, fp);
  b.box('Soil', [-L + 0.3, 0, -W + 0.3], [L - 0.3, 0.2, -0.3]);
  b.box('Crops', [-L + 0.3, 0.2, -W + 0.3], [L - 0.3, 0.5, -0.3]);
  return {
    b, kg: 4000, hp: 1200, zones: 3, name: 'Greenhouse', tags: ['greenhouse', 'glass', 'building'],
    notes: 'The kitchen garden’s greenhouse (6 × 3 m, 2.2 m to the eaves), its file its source (FEAT-200): a brick sill, 4 mm glass walls and a glass gable roof on a pine frame (posts, eave beams, ridge, a rafter a metre), a door gap at its front (+x), a bed of soil and crops. Placed as a building (models/buildingFile.js) its parts are voxelized by their materials: the panes crack in the heat, the frame burns.',
  };
};

// A timber: a 1 m cube of pine about its middle, stored once: a building's studs, plates and rafters are it, stretched
// and turned by its layout table (models/buildingFile.js).
B['buildings/parts/timber'] = () => {
  const b = Building();
  b.part('Timber', 'pine', [0.52, 0.4, 0.27]);
  b.box('Timber', [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
  return { b, kg: 500, hp: 50, zones: 1, name: 'Timber (1 m cube, pine)', tags: ['timber', 'beam', 'stud', 'part', 'wood'], category: 'Buildings',
    notes: 'A sawn pine timber, a 1 m cube about its middle (FEAT-200): stored once, a building places it by its layout table (models/buildingFile.js), stretched to a stud, a plate or a rafter.' };
};

// The garden's tiled shed (scene: 5 × 3 m, 2.3 m to the eaves), open at the front (+z): pine stud walls (5 × 10 cm, a
// stud every 60 cm, top and bottom plates) clad in 2 cm boards; a gable roof of 2 cm boards on rafters, 1.5 cm clay
// tiles on them, overhanging.
B['buildings/tiled-shed'] = () => {
  const L = 2.5, D = 1.5, H = 2.3, sw = 0.05, sd = 0.1, bd = 0.02, rise = 1, oh = 0.2, ohz = 0.3;
  const b = Building(), layout = [];
  const T = 'buildings/parts/timber';
  /** A timber from min to max (unturned). */
  const timber = (part, mn, mx) => layout.push({ id: T, part, at: mn.map((v, a) => (v + mx[a]) / 2), scale: mn.map((v, a) => mx[a] - v) });
  b.part('Cladding', 'pine', [0.48, 0.36, 0.24]);
  b.part('Rafters', 'pine', [0.52, 0.4, 0.27]);
  b.part('Roof boards', 'pine', [0.48, 0.36, 0.24]);
  b.part('Roof tiles', 'tiles', [0.6, 0.27, 0.18], ['cover', 'vary:0.08']);
  // the walls: back (-z) and the two ends (±x); studs inside the cladding
  const wall = (along, at, from, to, out) => {
    // (along 'x': a wall at z = at from x from..to; 'z': at x = at); cladding on the outer side (out ±1)
    const span = to - from, n = Math.max(1, Math.round(span / 0.6));
    const inner = (a, c0, c1) => (along === 'x' ? [[a, 0, Math.min(c0, c1)], [a + sw, H, Math.max(c0, c1)]] : [[Math.min(c0, c1), 0, a], [Math.max(c0, c1), H, a + sw]]);
    // the frame sits just inside the cladding
    const c0 = at - out * bd, c1 = at - out * (bd + sd);
    for (let k = 0; k <= n; k++) {
      const u = Math.min(to - sw, from + (span - sw) * (k / n));
      const [mn, mx] = inner(u, c0, c1);
      timber('Wall framing', mn, mx);
    }
    for (const [y0, y1] of [[0, sw], [H - sw, H]]) timber('Wall framing', ...(along === 'x' ? [[from, y0, Math.min(c0, c1)], [to, y1, Math.max(c0, c1)]] : [[Math.min(c0, c1), y0, from], [Math.max(c0, c1), y1, to]]));
    b.box('Cladding', ...(along === 'x' ? [[from, 0, Math.min(at, at - out * bd)], [to, H, Math.max(at, at - out * bd)]] : [[Math.min(at, at - out * bd), 0, from], [Math.max(at, at - out * bd), H, to]]));
  };
  wall('x', -D, -L, L, -1);
  wall('z', -L, -D + bd, D, -1);
  wall('z', L, -D + bd, D, 1);
  // the roof: rafters a 60 cm, the boards on them, the tiles on the boards
  const nr = Math.round((2 * L + 2 * oh) / 0.6);
  for (let k = 0; k <= nr; k++) {
    const x = -L - oh + ((2 * L + 2 * oh - sw) * k) / nr;
    // (a rafter: from the eave to the ridge on each side, sd deep under the roof's line)
    const half = D + ohz, Lr = Math.hypot(half, rise), th = Math.atan2(rise, half), c = half / Lr, s = rise / Lr;
    for (const side of [-1, 1]) layout.push({ id: T, part: 'Rafters', at: [x + sw / 2, H + rise / 2 - (c * sd) / 2, side * (half / 2 - (s * sd) / 2)], rot: [side * th, 0, 0], scale: [sw, sd, Lr] });
  }
  b.gable('Roof boards', -L - oh, L + oh, H, D + ohz, rise, bd, 0.0001);
  b.gable('Roof tiles', -L - oh, L + oh, H, D + ohz, rise, 0.015, bd + 0.0002);
  return {
    b, layout, kg: 3000, hp: 1500, zones: 3, name: 'Tiled shed', tags: ['shed', 'building', 'wood'],
    notes: 'The garden’s shed (5 × 3 m, 2.3 m to the eaves, open at its front), its file its source (FEAT-200): pine stud walls (5 × 10 cm, a stud every 60 cm, top and bottom plates) clad in 2 cm boards, a gable roof of 2 cm boards on rafters with 1.5 cm clay tiles on them. Its studs, plates and rafters are one timber (buildings/parts/timber) placed by its layout table. Placed as a building (models/buildingFile.js) its parts are voxelized by their materials: the frame and boards burn, the tiles fall.',
  };
};

// The ranger's veranda (scene: 3.6 × 2.6 m, 2.4 m under the roof): sleepers and a plank deck, a log wall at the back
// and half walls at the sides (12 cm), front posts and a beam, a roof of 6 cm boards on rafters under 2 cm shingles.
B['buildings/veranda'] = () => {
  const W = 1.8, D = 1.3, H = 2.4, deck = 0.18, t = 0.12;
  const b = Building();
  const wood = [0.48, 0.34, 0.22];
  b.part('Sleepers', 'wood', wood, ['vary:0.06']);
  b.part('Deck', 'wood', wood, ['anchored', 'vary:0.06']);
  b.part('Log walls', 'wood', [0.44, 0.3, 0.18], ['anchored', 'vary:0.08']);
  b.part('Posts and beam', 'wood', wood, ['anchored', 'vary:0.06']);
  b.part('Roof boards', 'wood', wood, ['anchored', 'vary:0.06']);
  b.part('Shingles', 'shingles', [0.3, 0.27, 0.25], ['anchored', 'cover', 'vary:0.08']);
  for (const x of [-W + 0.15, 0, W - 0.15]) b.box('Sleepers', [x - 0.06, 0, -D], [x + 0.06, deck - 0.05, D]);
  b.box('Deck', [-W, deck - 0.05, -D], [W, deck, D]);
  b.box('Log walls', [-W, deck, D - t], [W, H + deck, D]);
  b.box('Log walls', [-W, deck, 0], [-W + t, H + deck, D - t]);
  b.box('Log walls', [W - t, deck, 0], [W, H + deck, D - t]);
  b.box('Posts and beam', [-W, deck, -D], [-W + 0.12, H + deck - 0.12, -D + 0.12]);
  b.box('Posts and beam', [W - 0.12, deck, -D], [W, H + deck - 0.12, -D + 0.12]);
  b.box('Posts and beam', [-W, H + deck - 0.12, -D], [W, H + deck, -D + 0.12]);
  b.box('Roof boards', [-W - 0.3, H + deck, -D - 0.5], [W + 0.3, H + deck + 0.06, D + 0.3]);
  b.box('Shingles', [-W - 0.3, H + deck + 0.06, -D - 0.5], [W + 0.3, H + deck + 0.08, D + 0.3]);
  return {
    b, kg: 1500, hp: 800, zones: 3, name: 'Veranda', tags: ['veranda', 'porch', 'building', 'wood'],
    notes: 'The ranger’s veranda (3.6 × 2.6 m, 2.4 m under the roof, open at its front), its file its source (FEAT-200): sleepers and a plank deck, a log wall at the back and half walls at the sides (12 cm), front posts and a beam, a roof of 6 cm boards under 2 cm shingles. Placed as a building (models/buildingFile.js) its parts are voxelized by their materials.',
  };
};

// ---- pieces stored once, placed by a building's layout (a window is a pane in four frame members, a curtain behind it)
/** A 1 m cube of one material about its middle: a piece stretched to what it is by the layout table. */
const cube = (name, part, material, color, tags, notes) => () => {
  const b = Building();
  b.part(part, material, color);
  b.box(part, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
  return { b, kg: 1000, hp: 50, zones: 1, name, tags: [...tags, 'part'], category: 'Buildings', notes };
};
B['buildings/parts/pane'] = cube('Window pane (1 m cube, glass)', 'Glass', 'glass', [0.82, 0.9, 0.92], ['glass', 'window', 'pane'],
  'A window’s glass, a 1 m cube about its middle (FEAT-200 HI): stored once, a building’s layout places it, stretched to its pane (6 mm thick in a house’s windows).');
B['buildings/parts/frame-wood'] = cube('Window frame member (wood)', 'Frame', 'wood', [0.92, 0.9, 0.86], ['window', 'frame', 'wood'],
  'A painted wooden window frame’s member, a 1 m cube about its middle (FEAT-200 HI): stretched by a building’s layout to a stile or a rail (6 cm wide, 5 cm deep).');
B['buildings/parts/frame-upvc'] = cube('Window frame member (uPVC)', 'Frame', 'plastic', [0.95, 0.95, 0.94], ['window', 'frame', 'upvc', 'plastic'],
  'A uPVC window frame’s member, a 1 m cube about its middle (FEAT-200 HI): stretched by a building’s layout to a stile or a rail, its depth the hollow profile’s solid share (8 mm).');
B['buildings/parts/frame-aluminium'] = cube('Window frame member (aluminium)', 'Frame', 'aluminium', [0.55, 0.56, 0.58], ['window', 'frame', 'aluminium'],
  'An aluminium window frame’s member, a 1 m cube about its middle (FEAT-200 HI): stretched by a building’s layout to a stile or a rail, its depth the thin-walled profile’s solid share (3 mm).');
B['buildings/parts/curtain'] = cube('Curtain (1 m cube, fabric)', 'Curtain', 'fabric', [0.8, 0.75, 0.55], ['curtain', 'fabric', 'furnishing'],
  'A curtain, a 1 m cube of fabric about its middle (FEAT-200 HI): a building’s layout hangs it behind a window, 3 mm thick, half drawn.');
B['buildings/parts/door-leaf'] = () => {
  const b = Building();
  b.part('Leaf', 'wood', [0.45, 0.25, 0.15]);
  b.box('Leaf', [-0.45, -0.975, -0.02], [0.45, 0.975, 0.02]);
  return { b, kg: 16, hp: 80, zones: 1, name: 'Door leaf (wood, 0.9 × 1.95 m)', tags: ['door', 'wood', 'part'], category: 'Buildings',
    notes: 'A wooden door leaf, 0.9 × 1.95 m and 4 cm thick, about its middle (FEAT-200 HI): stored once, a building’s layout hangs it in its doorways (a tag door:<name> makes it a door of the world: it opens, shuts, burns through).' };
};

// The water mill (scenes: the fantasy isle's river bank; the whirlpool's test): a house of rubble stone (45 cm) to
// 1.8 m, timbered above it to the eaves at 2.6 m and in its gable ends, a roof of 3 cm boards under 2 cm shingles, its
// ridge along the river; a footing of stone down into the bank (only where the bank is lower), a floor of flags, a
// loft floor of boards; the door on the land side (-z), a window in each end; inside the millstones on their hurst,
// the hopper over them, sacks of grain. The wheel's axle and the race wall in the river are pieces its layout places
// for its scene (ctx: high, the axle at 0.6 m not 0.4; race, the race wall): its maker's origin is the floor's middle.
B['buildings/mill'] = async () => {
  const W = 2.2, D = 1.8, wh = 2.6, sh = 1.8, t = 0.45, oh = 0.35, R = 1.2, ww = 1, pd = 0.4;
  const mx = -0.3, mz = 0.2, z0 = D + 0.2, z1 = z0 + ww, zr = z1 + 0.2, tw = 0.45;
  const b = Building();
  const stone = [0.55, 0.52, 0.46], timber = [0.42, 0.3, 0.2];
  b.part('Footing', 'stone', stone, ['anchored', 'fill', 'vary:0.12']);
  b.part('Floor', 'stone', [0.5, 0.48, 0.44], ['anchored', 'vary:0.12']);
  b.part('Stone walls', 'stone', stone, ['anchored', 'vary:0.12']);
  // (a timber frame with its infill: half its box wood)
  b.part('Timbering', 'wood', timber, ['density:0.5', 'vary:0.08']);
  b.part('Loft floor', 'wood', timber, ['vary:0.06']);
  b.part('Roof boards', 'wood', [0.4, 0.3, 0.2], ['vary:0.06']);
  b.part('Shingles', 'shingles', [0.36, 0.3, 0.26], ['cover', 'vary:0.08']);
  b.part('Door', 'wood', [0.36, 0.22, 0.13]);
  b.part('Glass', 'glass', [0.82, 0.9, 0.92]);
  // (the hurst: a frame of posts and beams the stones sit on, as its box; the hopper's boards as its cone)
  b.part('Hurst', 'wood', [0.45, 0.33, 0.22], ['density:0.4']);
  b.part('Millstones', 'stone', [0.64, 0.62, 0.58]);
  b.part('Hopper', 'wood', [0.5, 0.38, 0.25], ['density:0.15']);
  b.part('Sacks', 'fabric', [0.78, 0.72, 0.58]);
  b.box('Footing', [-W, -2.4, -D], [W, -0.15, D]);
  b.box('Floor', [-W, -0.15, -D], [W, 0, D]);
  // the walls: stone to sh, timbered to wh; the door through the land side, a window in each end
  const door = [-0.5, 0.5, 0, 2.0], win = [-0.4, 0.4, 1.0, 1.7];
  for (const [name, y0, y1] of [['Stone walls', 0, sh], ['Timbering', sh, wh]]) {
    b.wall(name, 'x', [-W, W], [y0, y1], [-D, -D + t], [door]);
    b.wall(name, 'x', [-W, W], [y0, y1], [D - t, D]);
    for (const x of [-W, W - t]) b.wall(name, 'z', [-D + t, D - t], [y0, y1], [x, x + t], [win]);
  }
  // the gable ends over the end walls, timbered
  for (const x of [-W, W - t]) b.prism('Timbering', x, x + t, [-D, wh], [D, wh], [0, wh + D]);
  b.box('Loft floor', [-W + t, wh - 0.03, -D + t], [W - t, wh, D - t]);
  // the roof at 45°: its line over the walls' outer top edges
  b.gable('Roof boards', -W - oh, W + oh, wh - oh, D + oh, D + oh, 0.03);
  b.gable('Shingles', -W - oh, W + oh, wh - oh, D + oh, D + oh, 0.02, 0.0302);
  b.box('Door', [-0.5, 0, -D + t / 2 - 0.025], [0.5, 2.0, -D + t / 2 + 0.025]);
  for (const x of [-W + t / 2, W - t / 2]) b.box('Glass', [x - 0.003, 1.0, -0.4], [x + 0.003, 1.7, 0.4]);
  // inside: the hurst, the bedstone and the runner on it, the hopper over them; sacks by the door
  b.box('Hurst', [mx - 0.8, 0, mz - 0.8], [mx + 0.8, 0.5, mz + 0.8]);
  b.cylinder('Millstones', [mx, 0.5, mz], [mx, 0.75, mz], 0.6, 0.6, 24);
  b.cylinder('Millstones', [mx, 0.75, mz], [mx, 0.95, mz], 0.58, 0.58, 24);
  b.cylinder('Hopper', [mx, 1.25, mz], [mx, 1.75, mz], 0.1, 0.4);
  b.box('Sacks', [W - t - 0.7, 0, -D + t + 0.1], [W - t - 0.1, 0.8, -D + t + 0.6]);
  b.box('Sacks', [W - t - 0.7, 0, -D + t + 0.7], [W - t - 0.1, 0.7, -D + t + 1.2]);
  // the wheel as the world draws it turning (render/waterworks.js), on its pivot: not voxels (its tag drawn)
  const wheel = { type: 'axle', axis: [0, 0, 1], radius: R, width: ww, paddle: pd, paddles: 12, cd: 1.8, note: 'the water wheel (sim/river.js): undershot, a flat paddle across the flow' };
  const hub = [0, 0.4, (z0 + z1) / 2];
  const { WaterworksRenderer } = await import('../src/render/waterworks.js');
  const whl = new WaterworksRenderer(new THREE.Group()).buildWheel({ ...wheel, p: hub });
  whl.simple.visible = false;
  b.part('Water wheel', 'wood', [0.4, 0.3, 0.2], ['drawn']).g.add(whl.root);
  const at = standBuilding(b);
  // the axle (through the wall to the gearing, out to the outer bearing) and the race wall with the bearing on it
  const AX = 'buildings/parts/axle', RUB = 'buildings/parts/rubble';
  const span = (mn, mx2) => ({ at: at(mn.map((v, a) => (v + mx2[a]) / 2)), scale: mn.map((v, a) => Math.round((mx2[a] - v) * 1e4) / 1e4) });
  const parts = [];
  for (const [ay, when] of [[0.4, '!high'], [0.6, 'high']]) {
    parts.push({ object: AX, into: 'Axle', ...span([-0.14, ay - 0.14, mz], [0.14, ay + 0.14, zr + 0.2]), when, tags: ['hidden'] });
    const top = ay - R + pd + 0.3; // (above the water)
    const race = ay > 0.5 ? 'raceHigh' : 'raceLow';
    parts.push({ object: RUB, into: 'Race wall', ...span([-R - 0.6, Math.min(-2.4, ay - R - 1.6), zr], [R + 0.6, top, zr + tw]), when: race, tags: ['anchored', 'vary:0.12'] });
    parts.push({ object: RUB, into: 'Race wall', ...span([-0.3, top, zr], [0.3, ay - 0.1, zr + tw]), when: race, tags: ['anchored', 'vary:0.12'] });
  }
  const layout = {
    parts,
    points: {
      origin: { type: 'origin', at: at([0, 0, 0]), note: 'its floor’s middle: the frame its scenes place it in' },
      wheel: { ...wheel, at: at(hub), when: '!high' },
      wheelHigh: { ...wheel, at: at([0, 0.6, (z0 + z1) / 2]), when: 'high' },
      ignite: { type: 'ignite', at: at([W - t - 0.4, 0.5, -D + t + 0.4]), radius: 0.4, materials: ['fabric'], power: 6000, note: 'the sacks by the door' },
    },
  };
  return {
    b, layout, kg: 90000, hp: 4000, zones: 3, name: 'Water mill', tags: ['mill', 'watermill', 'water', 'wheel', 'building', 'stone', 'rigged'],
    pivots: [{ name: 'wheel', label: 'Water wheel', role: 'wheel', at: hub, axis: [0, 0, 1], min: 0, max: 2 * Math.PI, parts: ['Water wheel'] }],
    notes: 'A water mill (4.4 × 3.6 m), its file its source (FEAT-200 HI): rubble stone walls (45 cm) to 1.8 m, timbered above to the eaves and in the gables, a roof of boards under shingles, a stone footing down into the bank (only where it is lower), a floor of flags, a loft floor; inside the millstones on their hurst, the hopper, sacks. Its layout places the wheel’s axle (hidden voxels: drawn turning) and the race wall in the river for its scene (ctx high: the axle at 0.6 m, else 0.4; race: the race wall); its wheel is drawn turning by the world (render/waterworks.js), here on its pivot, not voxels (its tag drawn); its points the wheel (an axle: models/mill.js reads it) and where its fire starts (the sacks).',
  };
};
B['buildings/parts/axle'] = () => {
  const b = Building();
  b.part('Axle', 'wood', [0.4, 0.3, 0.2]);
  b.cylinder('Axle', [0, 0, -0.5], [0, 0, 0.5], 0.5);
  return { b, kg: 600, hp: 50, zones: 1, name: 'Axle (oak, 1 m long, 1 m across)', tags: ['axle', 'shaft', 'wood', 'part'], category: 'Buildings',
    notes: 'A round oak shaft, 1 m long along z and 1 m across, about its middle (FEAT-200 HI): stored once, a building’s layout stretches it to a mill’s axle.' };
};
B['buildings/parts/rubble'] = cube('Rubble stone (1 m cube)', 'Stone', 'stone', [0.55, 0.52, 0.46], ['stone', 'rubble', 'masonry'],
  'A block of rubble masonry, a 1 m cube about its middle (FEAT-200 HI): stretched by a building’s layout to a wall (a mill’s race wall in its river, the bearing on it).');

// The smith's workshop (scene: the smithy, voxels of 4 cm): one stone room (2.9 × 2.6 m, walls 12 cm, a plank ceiling
// on two oak beams at 2.24 m), the doorway at its front (+z) under an oak lintel, a window in the west wall; the forge
// in the back corner (a brick hearth with its fire pot and the notch the blade lies in, the hood, the chimney and its
// flue up through the ceiling), the bellows' stand, the charcoal bin, the anvil on its oak stump, the slack tub of
// water, the grindstone, the weapons' rack. Its boxes lie on the 4 cm cells (a cell's middle on a multiple of 4 cm
// across, as the scene places it): its maker's origin is the floor's middle. The fire pot's charcoal is the scene's
// (models/smithy.js: how full, how hot).
B['buildings/smithy'] = () => {
  const s = 0.02; // (half a cell: the cells' faces)
  const b = Building();
  const C = (v) => [v[0] - s, v[1], v[2] - s];
  const box = (part, x0, y0, z0, x1, y1, z1, holes = []) => b.hollow(part, C([x0, y0, z0]), C([x1, y1, z1]), holes.map(([l, h]) => [C(l), C(h)]));
  b.part('Walls', 'stone', [0.55, 0.52, 0.48], ['anchored', 'vary:0.18']);
  b.part('Ceiling', 'wood', [0.6, 0.45, 0.28], ['anchored', 'vary:0.12']);
  b.part('Oak', 'oak', [0.42, 0.3, 0.18], ['anchored', 'vary:0.1']);
  b.part('Forge', 'brick', [0.55, 0.28, 0.2], ['anchored', 'vary:0.12']);
  b.part('Bin', 'wood', [0.6, 0.45, 0.28], ['anchored', 'vary:0.12']);
  b.part('Charcoal', 'charcoal', [0.08, 0.08, 0.09]);
  b.part('Anvil', 'steel', [0.21, 0.21, 0.23], ['anchored']);
  b.part('Tub', 'wood', [0.36, 0.25, 0.15], ['anchored', 'vary:0.1']);
  b.part('Water', 'water', [0.25, 0.35, 0.4]);
  b.part('Grindstone', 'sandstone', [0.7, 0.62, 0.48], ['anchored']);
  const X0 = -1.44, X1 = 1.44, Z0 = -1.32, Z1 = 1.32, WT = 0.12, HT = 2.24, TOP = 2.56;
  // the walls: the doorway and its lintel in the front, the window in the west
  box('Walls', X0, 0, Z0, X1, HT, Z0 + WT);
  box('Walls', X0, 0, Z1 - WT, X1, HT, Z1, [[[-0.2, 0, Z1 - WT], [0.52, 2.0, Z1]], [[-0.28, 2.0, Z1 - WT], [0.6, 2.12, Z1]]]);
  box('Walls', X0, 0, Z0 + WT, X0 + WT, HT, Z1 - WT, [[[X0, 1.0, 0.2], [X0 + WT, 1.6, 0.68]]]);
  box('Walls', X1 - WT, 0, Z0 + WT, X1, HT, Z1 - WT);
  box('Oak', -0.28, 2.0, Z1 - WT, 0.6, 2.12, Z1);
  // the ceiling round the chimney, its beams
  const flue = [[-0.92, 1.72, -1.2], [-0.68, TOP, -0.92]];
  box('Ceiling', X0, HT, Z0, X1, HT + 0.08, Z1, [[[-1.0, HT, -1.2], [-0.6, HT + 0.08, -0.84]]]);
  for (const bz of [-0.6, 0.4]) box('Oak', X0 + WT, HT - 0.12, bz, X1 - WT, HT, bz + 0.12);
  // the forge: the hearth with its fire pot and the notch in its rim, the hood open below, the chimney and its flue
  box('Forge', -1.32, 0, -1.2, -0.28, 0.72, -0.64, [[[-1.2, 0.52, -1.04], [-0.52, 0.72, -0.8]], [[-0.52, 0.64, -0.96], [-0.28, 0.72, -0.88]]]);
  box('Forge', -1.32, 1.36, -1.2, -0.28, 1.76, -0.6, [[[-1.24, 1.36, -1.2], [-0.36, 1.76, -0.68]]]);
  box('Forge', -1.32, 1.76, -1.2, -0.28, 1.84, -0.6, [[[-1.0, 1.76, -1.2], [-0.6, 1.84, -0.84]]]);
  box('Forge', -1.0, 1.76, -1.2, -0.6, TOP, -0.84, [flue]);
  // the bellows' stand; the charcoal bin and its charcoal
  box('Oak', -1.32, 0, -0.56, -1.0, 0.36, -0.2);
  box('Bin', -1.32, 0, 0.72, -0.96, 0.44, 1.2, [[[-1.28, 0.04, 0.76], [-1.0, 0.44, 1.16]]]);
  box('Charcoal', -1.28, 0.04, 0.76, -1.0, 0.36, 1.16);
  // the anvil on its oak stump (its waist, then its face)
  b.cylinder('Oak', C([-0.14, 0, 0.3]), C([-0.14, 0.48, 0.3]), 0.14);
  box('Anvil', -0.28, 0.48, 0.24, 0.0, 0.56, 0.36);
  box('Anvil', -0.36, 0.56, 0.2, 0.08, 0.72, 0.4);
  // the slack tub along the back wall and its water
  box('Tub', 0.0, 0, -1.2, 1.12, 0.48, -0.8, [[[0.04, 0.04, -1.16], [1.08, 0.48, -0.84]]]);
  box('Water', 0.04, 0.04, -1.16, 1.08, 0.4, -0.84);
  // the grindstone between its posts, by the front wall; the rack's two rails along the east wall
  box('Bin', 0.68, 0, 0.88, 0.72, 0.6, 1.12);
  box('Bin', 1.04, 0, 0.88, 1.08, 0.6, 1.12);
  b.cylinder('Grindstone', C([0.76, 0.6, 1.0]), C([1.0, 0.6, 1.0]), 0.2, 0.2, 24);
  box('Oak', 1.24, 0.48, -0.68, 1.32, 0.56, 0.76);
  box('Oak', 1.24, 1.4, -0.68, 1.32, 1.48, 0.76);
  const at = standBuilding(b);
  return {
    b,
    layout: {
      points: {
        origin: { type: 'origin', at: at([0, 0, 0]), note: 'its floor’s middle: the frame its scene places it in' },
        spawn: { type: 'spawn', at: at(C([0.16, 0, 1.0])), yaw: Math.PI, note: 'inside the doorway, facing in' },
      },
    },
    kg: 90000, hp: 4000, zones: 4, name: 'Smithy', tags: ['smithy', 'forge', 'building', 'stone'],
    notes: 'The smith’s workshop (2.9 × 2.6 m), its file its source (FEAT-200 HI), made for voxels of 4 cm (its boxes on their cells): stone walls (12 cm), a plank ceiling on two oak beams, the doorway under an oak lintel, a window; the forge (a brick hearth with its fire pot and the notch the blade lies in, the hood, the chimney and its flue), the bellows’ stand, the charcoal bin, the anvil on its oak stump, the slack tub of water, the grindstone, the weapons’ rack. Its point spawn is where the player comes in; the fire pot’s charcoal and what the smith does are the scene’s (models/smithy.js, sim/smithy.js).',
  };
};

// The temples (models/temple.js TEMPLE_FILES: the fantasy isle's, the tests' smaller hall): a long hall of ashlar on a
// podium with steps up to the portico, its columns and two rows inside, a roof slab under a stepped gable, the great
// door (two oak leaves with bronze studs: one door of the world) and the back door, three slits high over the altar,
// candle niches in the side walls, the altar on its dais under a cloth. Its walls as thick as the voxels it was made
// for need (two or more, to close the air grid's faces: 3 h and 6 h, at least 0.6 and 1.2 m). Its points: where the
// incense braziers stand (heaters: templeObject puts them in); its maker's origin the hall's middle on the ground.
const templeMaker = (q) => () => {
  const { h } = q, L = q.length / 2, W = q.width / 2, T = Math.max(0.6, 3 * h), TS = Math.max(1.2, 6 * h), F = 0.6, H = F + q.height, PX = 3.2;
  const dw = q.doorWidth / 2, leaf = Math.max(2 * h, 0.2), ax = L - 2.2;
  const b0 = Building();
  // (its scenes place it with its faces on the middles of voxels (a hall 8.5 m from the edge, 1.2 m walls): its solids
  // and its openings a tenth of a voxel bigger each way, so a face on a voxel's middle takes that voxel, as the code's
  // boxes and carves did, and a 1.2 m wall is six voxels of 0.2 m, not five)
  const g = h / 10, grow = (mn, mx) => [mn.map((v) => v - g), mx.map((v) => v + g)];
  const b = { ...b0, box: (n, mn, mx) => b0.box(n, ...grow(mn, mx)), hollow: (n, mn, mx, holes) => b0.hollow(n, ...grow(mn, mx), holes.map(([l, u]) => grow(l, u))), cylinder: (n, a, c, r, r1, k) => b0.cylinder(n, a, c, r + g, r1 + g, k) };
  const stone = [0.83, 0.79, 0.7], dark = [0.62, 0.58, 0.5];
  // (laid stone, not anchored: it stands on what is under it, a blast can bring a column or a wall down; only the
  // podium is fixed)
  b.part('Podium', 'ashlar', dark, ['anchored', 'vary:0.05']);
  b.part('Walls', 'ashlar', stone, ['vary:0.05']);
  b.part('Roof', 'ashlar', dark, ['vary:0.05']);
  b.part('Columns', 'ashlar', stone, ['vary:0.05']);
  b.part('Altar', 'ashlar', stone, ['vary:0.05']);
  b.part('Altar cloth', 'fabric', [0.62, 0.12, 0.1], ['anchored', 'cover']);
  b.part('Great door', 'oak', [0.33, 0.22, 0.13], ['door:great door', 'density:0.7']);
  b.part('Studs', 'brass', [0.55, 0.4, 0.2], ['door:great door']);
  b.part('Back door', 'oak', [0.33, 0.22, 0.13], ['door:back door', 'density:0.7']);
  b.box('Podium', [-L - T - PX, 0, -W - TS - 0.4], [L + T + 0.4, F, W + TS + 0.4]);
  for (let k = 0; k < 3; k++) b.box('Podium', [-L - T - PX - 0.4 * (k + 1), 0, -W - 0.4], [-L - T - PX, F - 0.2 * (k + 1), W + 0.4]);
  // the walls: niches in the sides, the great door in the front, the back door and the slits in the back
  const niches = [];
  for (let k = 0; k < q.niches; k++) niches.push(-L + (2 * L * (k + 1)) / (q.niches + 1) + 1.1);
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -W - TS : W, z1 = s < 0 ? -W : W + TS;
    b.hollow('Walls', [-L - T, F, z0], [L + T, H, z1], niches.map((x) => [[x - 0.5, F + 1.0, s < 0 ? -W - 0.8 : W], [x + 0.5, F + 2.2, s < 0 ? -W : W + 0.8]]));
  }
  b.hollow('Walls', [-L - T, F, -W], [-L, H, W], [[[-L - T, F, -dw], [-L, F + q.doorHeight, dw]]]);
  const back = [[[L, F, W * 0.45], [L + T, F + 2.2, W * 0.45 + 1.0]]];
  if (q.slits) for (const z of [-1.4, 0, 1.4]) back.push([[L, H - 2.6, z - 0.2], [L + T, H - 0.8, z + 0.2]]);
  b.hollow('Walls', [L, F, -W], [L + T, H, W], back);
  // the roof: a slab, and a stepped gable over it along the hall
  b.box('Roof', [-L - T - PX, H, -W - TS - 0.3], [L + T + 0.3, H + 0.6, W + TS + 0.3]);
  for (let k = 1; k <= 4; k++) {
    const inset = (W + TS) * (k / 5);
    b.box('Roof', [-L - T - PX, H + 0.6 * k, -W - TS + inset], [L + T + 0.3, H + 0.6 * (k + 1), W + TS - inset]);
  }
  // the doors: the great door's two leaves (one door) and its bronze studs; the back door
  b.box('Great door', [-L - T / 2 - leaf / 2, F, -dw], [-L - T / 2 + leaf / 2, F + q.doorHeight, dw]);
  for (const z of [-dw * 0.5, dw * 0.5]) b.box('Studs', [-L - T / 2 - leaf / 2 - 0.02, F + q.doorHeight * 0.45, z - 0.15], [-L - T / 2 - leaf / 2, F + q.doorHeight * 0.55, z + 0.15]);
  b.box('Back door', [L + T / 2 - leaf / 2, F, W * 0.45], [L + T / 2 + leaf / 2, F + 2.2, W * 0.45 + 1.0]);
  // the portico's columns, and the two rows inside (a shaft, its capital, its base)
  const column = (x, z, r) => {
    b.cylinder('Columns', [x, F, z], [x, H, z], r, r, 16);
    b.box('Columns', [x - r - 0.12, H - 0.25, z - r - 0.12], [x + r + 0.12, H, z + r + 0.12]);
    b.box('Columns', [x - r - 0.1, F, z - r - 0.1], [x + r + 0.1, F + 0.2, z + r + 0.1]);
  };
  for (let k = 0; k < 6; k++) column(-L - T - PX + 0.6, -W + 0.4 + ((2 * W - 0.8) * k) / 5, 0.35);
  const rows = Math.max(2, Math.round(q.length / 3.5));
  for (let k = 0; k < rows; k++) for (const s of [-1, 1]) column(-L + 2.2 + ((2 * L - 4.4) * k) / (rows - 1), s * (W - 1.6), 0.3);
  // the altar on its dais, its cloth
  b.box('Altar', [ax - 1.6, F, -2.4], [L, F + 0.3, 2.4]);
  b.box('Altar', [ax - 0.55, F + 0.3, -1.4], [ax + 0.55, F + 1.3, 1.4]);
  b.box('Altar cloth', [ax - 0.6, F + 1.3, -1.45], [ax + 0.6, F + 1.32, 1.45]);
  const at = standBuilding(b0);
  const points = { origin: { type: 'origin', at: at([0, 0, 0]), note: 'the hall’s middle on the ground: the frame its scenes place it in' } };
  for (const s of [-1, 1]) points[s < 0 ? 'brazierLeft' : 'brazierRight'] = { type: 'heater', at: at([-L + 1.6, F, s * (dw + 0.9)]), kind: 'brazier', note: 'an incense brazier inside the great door (models/brazier.js: templeObject puts it here)' };
  return {
    b, layout: { points }, kg: Math.round(2400 * q.length * q.width * q.height * 0.8), hp: 20000, zones: 4, name: q.name, tags: ['temple', 'building', 'stone'],
    notes: `${q.name} (a hall ${q.length} × ${q.width} m, ${q.height} m high), its file its source (FEAT-200 HI), made for voxels of ${q.h} m (its walls ${T} and ${TS} m: two voxels or more, to close the air grid): an ashlar hall on its podium, the portico’s columns and two rows inside, a roof slab under a stepped gable, the great door (two oak leaves, bronze studs: one door of the world) and the back door, three slits over the altar, ${q.niches} candle niche${q.niches === 1 ? '' : 's'} a side, the altar under its cloth. Its points: the braziers’ places (heaters). Its candles, candelabras, braziers, windows and webs are objects of their own (models/temple.js templeObject).`,
  };
};
for (const [id, q] of Object.entries(TEMPLE_FILES)) B[id] = templeMaker(q);

// ---- the scenes' houses, written by the house generator from their parameters (models/houseGenerator.js)
export const SCENE_HOUSES = {
  'buildings/houses/house': [{}, 'House (the generator’s defaults)'],
  'buildings/houses/timber-house': [{ width: 7, depth: 5, wallMaterial: 'wood', roofMaterial: 'wood shingles' }, 'Timber house (the lake street’s)'],
  'buildings/houses/garden-house': [{ width: 8, depth: 6, windowsPerSide: 3 }, 'Brick house (the dry garden’s)'],
  'buildings/houses/range-house': [{ width: 7, depth: 5, storeys: 1, wallMaterial: 'brick', wallThickness: 0.25, roofMaterial: 'tiles', windowsPerSide: 2, furnished: true, chimney: false }, 'Brick house (the armour range’s)'],
  'buildings/houses/cottage': [{ width: 5, depth: 4 }, 'Cottage (the dragon isle’s)'],
};
for (const [id, [params, name]] of Object.entries(SCENE_HOUSES)) B[id] = () => houseDesign(params, name);

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(B);
for (const id of want) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}[${(p.tags ?? []).join(' ')}]`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '), R.volumes ? JSON.stringify(R.volumes) + ' ' + R.kg + ' kg' : '');
}

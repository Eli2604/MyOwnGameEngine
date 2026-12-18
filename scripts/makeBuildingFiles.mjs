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
 * The scenes' houses are written here by the house generator from their parameters (SCENE_HOUSES); the city's
 * buildings by theirs (CITY_SETS: models/cityBuildingDesign.js, a file a parameter set and its pieces).
 */
import { Building, bakeBuilding, standBuilding } from '../src/models/buildingDesign.js';
import { houseDesign } from '../src/models/houseGenerator.js';
import { TEMPLE_FILES } from '../src/models/temple.js';
import { VILLAGE_HOUSES } from '../src/models/villageHouse.js';
import { villageHouseDesign, villageShapeDesign, VILLAGE_SHAPES } from '../src/models/villageHouseDesign.js';
import { DOCK_DESIGNS } from '../src/models/docksDesign.js';
import { furnishedHouseDesign, FURNISHED_HOUSE_FILE } from '../src/models/furnishedHouseDesign.js';
import { officeBlockDesign, OFFICE_BLOCK_FILE } from '../src/models/officeBlockDesign.js';
import { makeCityBuildingFiles, cityBuildingFileId } from '../src/models/cityBuildingDesign.js';
import { readGlbMesh } from '../src/render/fileModels.js';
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

// The squad range's lookout (models/deck.js; scene: h 0.2): a 30 cm concrete slab 3 m up on 30 cm pillars (the corners
// and every ~3.5 m between), a solid flight of stairs out from its +z edge at its +x end (a column of voxels a step, a
// voxel up each), 12 mm glass rails a metre high round the deck and along the flight, open at the stairs' head. Made
// for voxels of 0.2 m placed as the scene places it (the object's origin on a voxel's middle across): its faces between
// voxels' middles, each rail's pane in the middle of its line of voxels. Its points: the lookouts (on the deck inside
// the rails, at the corners and the middles of the open sides), the stairs' foot and head; its origin the deck's
// middle on the ground.
B['buildings/deck'] = () => {
  const h = 0.2, Hd = 3, width = 7.2, depth = 6, stairWidth = 1.4, railH = 1.0;
  const sx = (v) => (Math.round(v / h - 0.5) + 0.5) * h;
  const sy = (v) => Math.max(1, Math.round(v / h)) * h;
  const H = sy(Hd), W2 = sx(width / 2), D2 = sx(depth / 2), t = h, slab = Math.max(h, 0.3), pane = 0.012;
  const b = Building();
  b.part('Slab', 'concrete', [0.64, 0.63, 0.6], ['anchored', 'vary:0.04']);
  b.part('Pillars', 'concrete', [0.64, 0.63, 0.6], ['anchored', 'vary:0.04']);
  b.part('Stairs', 'concrete', [0.64, 0.63, 0.6], ['anchored', 'vary:0.04']);
  b.part('Glass rails', 'glass', undefined, ['anchored', 'vary:0.02']);
  // (a rail: its 12 mm pane in the middle of the line of voxels the code's voxel-thick box filled)
  const rail = (x0, y0, z0, x1, y1, z1) => {
    if (x1 - x0 <= t + 1e-9) b.box('Glass rails', [(x0 + x1) / 2 - pane / 2, y0, z0], [(x0 + x1) / 2 + pane / 2, y1, z1]);
    else b.box('Glass rails', [x0, y0, (z0 + z1) / 2 - pane / 2], [x1, y1, (z0 + z1) / 2 + pane / 2]);
  };
  b.box('Slab', [-W2, H - slab, -D2], [W2, H, D2]);
  const pil = 0.3;
  const along = (a, c) => {
    const n = Math.max(1, Math.ceil((c - a) / 3.5));
    return Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n);
  };
  const pillar = (x, z) => b.box('Pillars', [sx(x - pil / 2), 0, sx(z - pil / 2)], [sx(x + pil / 2), H - slab, sx(z + pil / 2)]);
  for (const x of along(-W2 + pil / 2, W2 - pil / 2)) for (const z of [-D2 + pil / 2, D2 - pil / 2]) pillar(x, z);
  for (const z of along(-D2 + pil / 2, D2 - pil / 2).slice(1, -1)) for (const x of [-W2 + pil / 2, W2 - pil / 2]) pillar(x, z);
  // the stairs: out from the +z edge at the +x end, the walkable width between two rails, rising ~0.6 m a metre
  const sw = Math.max(1, stairWidth), sX1 = W2, sX0 = sx(W2 - sw - 2 * t);
  const run = Math.max(H / 0.6, (H / h) * 0.25), n = Math.round(run / h);
  const zTop = D2, zFoot = D2 + n * h;
  for (let c = 0; c < n; c++) {
    const z0 = zTop + c * h, z1 = z0 + h, y = Math.max(h, Math.round((H * (n - c - 0.5)) / n / h) * h);
    b.box('Stairs', [sX0, 0, z0], [sX1, y, z1]);
    rail(sX0, y, z0, sX0 + t, y + railH, z1);
    rail(sX1 - t, y, z0, sX1, y + railH, z1);
  }
  // the rails round the deck, open at the head of the stairs
  rail(-W2, H, -D2, W2, H + railH, -D2 + t);
  rail(-W2, H, -D2, -W2 + t, H + railH, D2);
  rail(W2 - t, H, -D2, W2, H + railH, D2);
  rail(-W2, H, D2 - t, sX0 + t, H + railH, D2);
  const at = standBuilding(b);
  const i = 0.7;
  const points = { origin: { type: 'origin', at: at([0, 0, 0]), note: 'the deck’s middle on the ground: the frame its scene places it in' } };
  [[-W2 + i, -D2 + i], [0, -D2 + i], [W2 - i, -D2 + i], [-W2 + i, 0], [W2 - i, 0], [-W2 + i, D2 - i]].forEach(([x, z], k) => (points[`lookout${k + 1}`] = { type: 'lookout', at: at([x, H, z]), note: 'a place on the deck inside the rails with a view (world.lookouts: ai/squad.js sends a gunner up)' }));
  points.stairsFoot = { type: 'stairs', at: at([(sX0 + sX1) / 2, 0, zFoot + 0.4]), note: 'where the stairs start, on the ground' };
  points.stairsHead = { type: 'stairs', at: at([(sX0 + sX1) / 2, H, zTop - 0.4]), note: 'where the stairs come up onto the deck' };
  return {
    b, layout: { points }, kg: 40000, hp: 3000, zones: 3, name: 'Lookout deck', tags: ['deck', 'lookout', 'building'],
    notes: `The squad range’s lookout (${+(2 * W2).toFixed(2)} × ${+(2 * D2).toFixed(2)} m, ${+H.toFixed(2)} m up), its file its source (FEAT-200 HI), made for voxels of ${h} m: a 30 cm concrete slab on pillars, a solid flight of stairs (a voxel up a step: the soldiers’ paths climb it), 12 mm glass rails ${railH} m high round the deck and along the flight. Its points: the lookouts (models/deck.js gives them to the world) and the stairs’ foot and head.`,
  };
};

// ---- shapes of any outline (the church's apse, its roofs' slopes, its gables)
/** A closed prism: a convex outline (its points in 3D, round it) and the same outline moved by off. */
const prismOf = (poly, off) => {
  const n = poly.length, top = poly.map((p) => p.map((v, a) => v + off[a])), pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 1; i + 1 < n; i++) (tri(poly[0], poly[i + 1], poly[i]), tri(top[0], top[i], top[i + 1]));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(poly[i], poly[j], top[j]);
    tri(poly[i], top[j], top[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
  return g;
};
/** A sheet t thick under a flat convex outline (a roof's slope, its slates): moved down along its normal. */
const sheetOf = (poly, t) => {
  const u = poly[1].map((v, a) => v - poly[0][a]), w = poly[2].map((v, a) => v - poly[0][a]);
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const L = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
  n = n.map((v) => (-v / L) * t);
  return prismOf(poly, n);
};

// The gothic church of the dragon isle (models/church.js; scene: the island's plateau, h 0.4, its crypt's stairs to
// the catacombs): a nave of three bays with transept arms on the middle one, a polygonal apse and a west tower. The
// nave, the north arm and the apse finished (ashlar walls 80 cm, stained glass in their windows (2 cm panes), a slate
// roof (4 cm of slates), buttresses, the west portal's door, pews, the altar); the tower and the south arm still being
// built (ragged masonry, their timber frames, the crane, pole scaffolding with plank decks, the south arm boarded off);
// the stairwell to the crypt in the north arm, its torches. Made for voxels of 0.4 m placed as the scene places it (the
// object's origin on a voxel's middle across): its faces between voxels' middles, a face on a middle taken as the
// code's boxes and carves took it (a tenth of a voxel bigger, as the temple's). Its ragged tops are the code's (its
// random draws as the island's third object made them). Its air (`carve`): its rooms and its stairwell, cut into the
// hill. Its points: its drawing (render/church.js: tracery, vaults, ribs, beams, boards, and where its parts' voxels
// are: `spec`, in its own frame), the crypt's portal, the torches (heaters); its origin the crossing's middle on its
// floor.
B['buildings/church'] = () => {
  const h = 0.4, wallHeight = 8, seed = 3, OWNER = 2;
  let sd = seed * 7919 + OWNER * 104729 + 17;
  const rng = () => {
    sd = (sd * 1664525 + 1013904223) >>> 0;
    return sd / 4294967296;
  };
  const S = (v) => (Math.round(v / h - 0.5) + 0.5) * h;
  const Y = (v) => Math.max(h, Math.round(v / h) * h);
  const T = S(3.8) - S(3.0), hw = S(3.0), hwo = hw + T, xW = S(-5.0), xE = S(5.0), xc = S(1.8), xco = xc + T;
  const zA = S(5.8), zAo = zA + T, WH = Y(wallHeight), FD = -Math.round(2 / h) * h;
  const tw0 = S(-9.4), tw1 = xW - T, tz = S(2.2), tzi = tz - T, ys = Y(4.8), yc = WH - 0.1, roofRise = (hwo + 0.4) * 1.05;
  const apseR = hw, apseRo = hwo;
  const oct = (R, cx = xE) => [-90, -45, 0, 45, 90].map((a) => [cx + R * Math.cos((a * Math.PI) / 180), R * Math.sin((a * Math.PI) / 180)]);
  const b0 = Building();
  const g = h / 10, grow = (mn, mx) => [mn.map((v) => v - g), mx.map((v) => v + g)];
  const b = { ...b0, box: (n, mn, mx) => b0.box(n, ...grow(mn, mx)), hollow: (n, mn, mx, holes) => b0.hollow(n, ...grow(mn, mx), holes.map(([l, u]) => grow(l, u))) };
  const stone = [0.78, 0.73, 0.63];
  b.part('Inside', 'stone', [0.9, 0.9, 1], ['carve']);
  b.part('Floor', 'ashlar', stone, ['vary:0.06']);
  b.part('Walls', 'ashlar', stone, ['vary:0.06']);
  b.part('Unfinished walls', 'ashlar', stone, ['vary:0.06']);
  b.part('Loose blocks', 'ashlar', [0.8, 0.76, 0.66], ['vary:0.06']);
  b.part('Gables', 'ashlar', stone, ['vary:0.06']);
  b.part('Buttresses', 'ashlar', stone, ['vary:0.06']);
  b.part('Slates', 'tiles', [0.25, 0.27, 0.31], ['vary:0.08', 'cover']);
  b.part('Stained glass', 'glass', undefined, ['hidden', 'anchored']);
  b.part('West portal', 'wood', [0.36, 0.24, 0.14], ['door:west portal', 'density:0.6']);
  b.part('Timbers', 'wood', undefined, ['hidden', 'anchored', 'fill']);
  b.part('Scaffold decks', 'wood', undefined, ['hidden', 'anchored', 'fill']);
  b.part('Partition', 'wood', undefined, ['hidden', 'anchored', 'fill']);
  b.part('Pews', 'wood', undefined, ['hidden', 'anchored', 'fill', 'density:0.4']);
  b.part('Altar', 'ashlar', stone, ['hidden', 'anchored', 'vary:0.06']);
  b.part('Dressed blocks', 'ashlar', [0.82, 0.78, 0.68], ['vary:0.06']);
  b.part('Beam pile', 'oak', [0.5, 0.36, 0.22], ['density:0.6']);
  b.part('Crypt stairs', 'ashlar', stone, ['vary:0.06']);
  b.part('Torch brackets', 'steel', [0.12, 0.11, 0.1], ['hidden', 'anchored']);
  b.part('Torches', 'wood', [0.3, 0.2, 0.12], ['hidden', 'anchored', 'density:0.6']);
  b.part('Torch heads', 'wood', [0.12, 0.07, 0.04], ['hidden', 'anchored', 'moisture:0']);

  // (the drawing: render/church.js, as the code laid it out)
  const spec = { h, WH, hw, hwo, xW, xE, xc, xco, zA, zAo, tw0, tw1, tz, tzi, ys, yc, roofRise, apseR, apseRo, T, windows: [], openings: [], vaults: [], beams: [], boards: [], ribs: [], parts: {}, pinnacles: [], cornices: [], room: [], pews: [], seed };
  const anchor = (part, pt) => (spec.parts[part] ??= []).push(pt);
  /** A timber: its section s along a..c (voxels hidden: drawn as a beam). */
  const beam = (a, c, s, mat, part, vox = true) => {
    spec.beams.push({ a, b: c, s, mat, part });
    if (!vox) return;
    const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), len = d.length();
    const geo = new THREE.BoxGeometry(s[0], len, s[1]);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    geo.translate((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2);
    b0.mesh('Timbers', geo);
    const n = Math.max(2, Math.ceil(len / h));
    for (let k = 0; k <= n; k++) anchor(part, a.map((v, i) => v + ((c[i] - v) * k) / n));
  };
  /** A plank deck (5 cm planks) centred at c, along u, across v (voxels hidden: drawn as boards). */
  const deck = (c, u, v, l, w, part, vox = true, t = 0.05) => {
    spec.boards.push({ c, u, v, l, w, t, part });
    if (!vox) return;
    const ex = [0, 1, 2].map((i) => (Math.abs(u[i]) * l) / 2 + (Math.abs(v[i]) * w) / 2);
    b0.box('Scaffold decks', [c[0] - ex[0], c[1] - t, c[2] - ex[2]], [c[0] + ex[0], c[1], c[2] + ex[2]]);
    for (let a = -0.5; a <= 0.5; a += 0.25) for (let q = -0.5; q <= 0.5; q += 0.5) anchor(part, [0, 1, 2].map((i) => c[i] + u[i] * l * a + v[i] * w * q - (i === 1 ? h / 2 : 0)));
  };

  // the openings through its walls (the code's carves, as holes in what they cut)
  const archTop = Y(7.2), pw = S(1.0), ph = Y(3.2), wy0 = Y(2.0);
  const holes = [];
  const hole = (x0, y0, z0, x1, y1, z1) => holes.push([[x0, y0, z0], [x1, y1, z1]]);
  hole(xW, 0, -hw, xE, WH + h, hw); // the nave
  hole(-xc, 0, -zA, xc, WH + h, -hwo); // the north arm
  hole(-xc, 0, -hwo, xc, archTop, -hw); // the crossing's arches
  hole(-xc, 0, hw, xc, archTop, hwo);
  hole(-xc, 0, hwo, xc, WH + 4, zA); // the south arm
  hole(tw0 + T, 0, -tzi, tw1, 20, tzi); // the tower
  hole(tw0, 0, -pw, tw0 + T, ph, pw); // the west portal
  hole(tw1, 0, -pw, xW, Y(4.0), pw); // the tower arch
  for (const s of [-1, 1]) hole(S(-7.4), Y(4.4), s > 0 ? tzi : -tz, S(-7.0), Y(6.0), s > 0 ? tz : -tzi); // the stair's slits
  const sxC = S(0.6), cz0 = -S(3.9), cz1 = -S(5.6);
  hole(-sxC, FD + h, cz1, sxC, h, cz0); // the crypt's stairwell
  const rc = [0, Y(5.6), -(zA + T / 2)], Rr = 1.3;
  hole(-Rr, rc[1] - Rr, -zAo, Rr, rc[1] + Rr, -zA); // (the rose window's square: its stone round its circle below)
  // the windows (their holes, and their glass: a 2 cm pane in the outer voxel of the wall, as wide as its hole)
  const panes = [];
  const win = (o, n, w, y0, kind, extra = {}) => {
    const u = [n[2], 0, -n[0]], top = y0 + (extra.height ?? 5.4), W2 = w / 2, ax = Math.abs(n[0]) > 0.5, glass = extra.glass !== false;
    const wd = { o, u, n, w, y0, top, kind, d: T, glass, seed: spec.windows.length * 7 + seed, ...extra };
    spec.windows.push(wd);
    const part = `window${spec.windows.length}`;
    wd.part = part;
    if (extra.poly) {
      const P = (a, c) => [o[0] + u[0] * a + n[0] * c, o[2] + u[2] * a + n[2] * c];
      const m = h * 0.45;
      if (glass) panes.push(() => b0.mesh('Stained glass', prismOf([P(-W2 + 0.05, m - 0.01), P(W2 - 0.05, m - 0.01), P(W2 - 0.05, m + 0.01), P(-W2 + 0.05, m + 0.01)].map(([x, z]) => [x, y0, z]), [0, top - y0, 0])));
    } else if (ax) {
      hole(o[0] - T, y0, o[2] - W2, o[0] + T, top, o[2] + W2);
      const x = o[0] + (n[0] > 0 ? h / 2 : -h / 2);
      if (glass) panes.push(() => b0.box('Stained glass', [x - 0.01, y0, o[2] - W2 - g], [x + 0.01, top, o[2] + W2 + g]));
    } else {
      hole(o[0] - W2, y0, o[2] - T, o[0] + W2, top, o[2] + T);
      const z = o[2] + (n[2] > 0 ? h / 2 : -h / 2);
      if (glass) panes.push(() => b0.box('Stained glass', [o[0] - W2 - g, y0, z - 0.01], [o[0] + W2 + g, top, z + 0.01]));
    }
    if (glass) for (let a = -0.35; a <= 0.36; a += 0.35) for (let q = 0.1; q < 0.95; q += 0.2) anchor(part, [o[0] + u[0] * w * a + n[0] * h * 0.5, y0 + (top - y0) * q * 0.8, o[2] + u[2] * w * a + n[2] * h * 0.5]);
    return wd;
  };
  for (const s of [-1, 1]) {
    for (const bx of [(xW - xc) / 2, (xc + xE) / 2]) win([bx, 0, s * (hw + T / 2)], [0, 0, s], 2.0, wy0, 'two', { height: Y(7.4) - wy0 });
    for (const sx of [-1, 1]) win([sx * (xc + T / 2), 0, (s * (hwo + zA)) / 2], [sx, 0, 0], 1.2, wy0, 'one', { height: Y(7.2) - wy0, glass: s < 0 });
  }
  const apseWins = [];
  for (const a of [-67.5, -22.5, 22.5, 67.5]) {
    const r = (a * Math.PI) / 180, ap = ((apseR + apseRo) / 2) * Math.cos(Math.PI / 8);
    apseWins.push(win([xE + ap * Math.cos(r), 0, ap * Math.sin(r)], [Math.cos(r), 0, Math.sin(r)], 1.2, Y(1.6), 'one', { height: Y(7.2) - Y(1.6), poly: true }));
  }
  for (const s of [-1, 1]) {
    const rcs = [0, Y(5.6), s * (zA + T / 2)];
    const wd = { o: [0, rcs[1] - Rr, rcs[2]], u: [s, 0, 0], n: [0, 0, s], w: 2 * Rr, y0: rcs[1] - Rr, top: rcs[1] + Rr, kind: 'rose', d: T, glass: s < 0, seed: 40 + s, part: `rose${s}` };
    spec.windows.push(wd);
    if (s < 0) for (let k = 0; k < 8; k++) anchor(wd.part, [Math.cos(k) * Rr * 0.6, rcs[1] + Math.sin(k) * Rr * 0.6, s * (zAo - h / 2)]);
  }

  // ---- the floor and the finished walls (the nave, the north arm: their holes cut; the apse a face at a time)
  b.hollow('Floor', [tw0, -h, -tz], [xE, 0, tz], holes);
  b.hollow('Floor', [-xco, -h, -zAo], [xco, 0, zAo], holes);
  b.hollow('Floor', [xW - T, -h, -hwo], [xE, 0, hwo], holes);
  b.hollow('Walls', [xW - T, FD, -hwo], [xE, WH, hwo], holes);
  b.hollow('Walls', [-xco, FD, -zAo], [xco, WH, -hwo], holes);
  // (the rose window's stone: the square round its circle)
  {
    const sh = new THREE.Shape().moveTo(-Rr - g, -Rr - g).lineTo(Rr + g, -Rr - g).lineTo(Rr + g, Rr + g).lineTo(-Rr - g, Rr + g).lineTo(-Rr - g, -Rr - g);
    sh.holes.push(new THREE.Path().absarc(0, 0, Rr, 0, Math.PI * 2, false));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: T + 2 * g, bevelEnabled: false, curveSegments: 48 });
    geo.translate(0, rc[1], -zAo - g);
    b0.mesh('Walls', geo);
  }
  // the apse: its foundation a solid half octagon, its walls a face at a time, cut round its windows
  const Vo = oct(apseRo), Vi = oct(apseR);
  b0.mesh('Walls', prismOf(Vo.map(([x, z]) => [x, FD, z]), [0, -FD, 0]));
  for (let k = 0; k < 4; k++) {
    const W = apseWins[k], uu = [W.u[0], W.u[2]], Mo = [(Vo[k][0] + Vo[k + 1][0]) / 2, (Vo[k][1] + Vo[k + 1][1]) / 2], Mi = [(Vi[k][0] + Vi[k + 1][0]) / 2, (Vi[k][1] + Vi[k + 1][1]) / 2];
    const at = (M, u) => [M[0] + uu[0] * u, M[1] + uu[1] * u];
    const uOf = (V, M) => (V[0] - M[0]) * uu[0] + (V[1] - M[1]) * uu[1];
    const seg = (o0, o1, i1, i0, y0, y1) => y1 > y0 && b0.mesh('Walls', prismOf([o0, o1, i1, i0].map(([x, z]) => [x, y0, z]), [0, y1 - y0, 0]));
    seg(Vo[k], Vo[k + 1], Vi[k + 1], Vi[k], 0, W.y0);
    seg(Vo[k], Vo[k + 1], Vi[k + 1], Vi[k], W.top, WH);
    for (const [V, U] of [[Vo[k], Vi[k]], [Vo[k + 1], Vi[k + 1]]]) {
      const sgn = Math.sign(uOf(V, Mo));
      seg(V, at(Mo, (sgn * W.w) / 2), at(Mi, (sgn * W.w) / 2), U, W.y0, W.top);
    }
  }
  b0.mesh('Floor', prismOf(Vo.map(([x, z]) => [x, -h, z]), [0, h, 0]));
  for (const f of panes) f();
  const rz = -(zA + T / 2 + h / 2);
  b0.cylinder('Stained glass', [0, rc[1], rz - 0.01], [0, rc[1], rz + 0.01], Rr - 0.05, Rr - 0.05, 48);
  for (const s of [-1, 1]) spec.openings.push({ o: [0, 0, s * (hw + T / 2)], u: [1, 0, 0], n: [0, 0, s], w: 2 * xc, h: archTop, spring: Y(4.4), d: T, kind: 'arch' });

  // ---- the south arm and the tower: unfinished masonry, stepped and ragged, a few blocks loose on its top course
  const ragged = (x0, z0, x1, z1, hA, hB) => {
    const alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / (2 * h)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, top = Y(hA + (hB - hA) * t + (rng() - 0.5) * 0.9);
      const a = (alongX ? x0 : z0) + (L * k) / n, c = (alongX ? x0 : z0) + (L * (k + 1)) / n;
      if (alongX) b.hollow('Unfinished walls', [a, FD, z0], [c, top, z1], holes);
      else b.hollow('Unfinished walls', [x0, FD, a], [x1, top, c], holes);
      if (rng() < 0.4) b.box('Loose blocks', [alongX ? a : x0, top, alongX ? z0 : a], [alongX ? a + h * 2 : x1, top + h, alongX ? z1 : a + h * 2]);
    }
  };
  ragged(xc, hwo, xco, zAo, 6.4, 4.2);
  ragged(-xco, hwo, -xc, zAo, 7.0, 4.8);
  ragged(-xco, zA, xco, zAo, 2.8, 4.0);
  ragged(tw0, -tz, tw0 + T, tz, 10.4, 9.2);
  ragged(tw0 + T, -tz, tw1, -tzi, 9.6, 8.4);
  ragged(tw0 + T, tzi, tw1, tz, 8.8, 9.6);
  b.box('West portal', [tw0 + T / 2, 0, -pw], [tw0 + T, ph, pw]);
  spec.portal = { o: [tw0, 0, 0], w: 2 * pw, h: ph, apex: Y(5.0) };
  spec.openings.push({ o: [xW - T / 2, 0, 0], u: [0, 0, 1], n: [-1, 0, 0], w: 2 * pw, h: Y(4.0), spring: Y(2.8), d: T, kind: 'arch' });

  // ---- the roofs (4 cm of slates on their slopes) and the stone gables under them
  const slopes = (along, a0, a1, y0, half, rise) => {
    for (const s of [-1, 1]) {
      const P = (a, c, y) => (along === 'x' ? [a, y, c] : [c, y, a]);
      b0.mesh('Slates', sheetOf([P(a0, s * half, y0), P(a1, s * half, y0), P(a1, 0, y0 + rise), P(a0, 0, y0 + rise)], 0.04));
    }
  };
  slopes('x', xW - T, xE, WH, hwo + 0.4, roofRise);
  const aRise = (xco + 0.4) * 1.05;
  slopes('z', -zAo - 0.4, -hw, WH, xco + 0.4, aRise);
  {
    const Ve = oct(apseRo + 0.4), apex = [xE, WH + roofRise, 0];
    for (let k = 0; k < 4; k++) b0.mesh('Slates', sheetOf([[Ve[k][0], WH, Ve[k][1]], [Ve[k + 1][0], WH, Ve[k + 1][1]], apex], 0.04));
  }
  const aR2 = aRise * (xco / (xco + 0.4));
  b0.mesh('Gables', prismOf([[-xco, WH, -zAo], [xco, WH, -zAo], [0, WH + aR2, -zAo]], [0, 0, zAo - zA]));
  const nR2 = roofRise * (hwo / (hwo + 0.4));
  b0.mesh('Gables', prismOf([[xW - T, WH, -hwo], [xW - T, WH, hwo], [xW - T, WH + nR2, 0]], [T, 0, 0]));

  // ---- buttresses and pinnacles
  const buttress = (x, z, dx, dz) => {
    for (const [y0, y1, d] of [[0, Y(3.2), 1.2], [Y(3.2), Y(5.6), 0.8], [Y(5.6), WH - h, 0.4]]) {
      const x0 = dx ? (dx > 0 ? x : x - d) : x - 0.4, x1 = dx ? (dx > 0 ? x + d : x) : x + 0.4;
      const z0 = dz ? (dz > 0 ? z : z - d) : z - 0.4, z1 = dz ? (dz > 0 ? z + d : z) : z + 0.4;
      b.box('Buttresses', [S(x0), y0 === 0 ? FD : y0, S(z0)], [S(x1), y1, S(z1)]);
    }
    spec.pinnacles.push([x + dx * 0.2, WH - h, z + dz * 0.2]);
  };
  for (const s of [-1, 1]) (buttress(xE - 0.4, s * hwo, 0, s), buttress(xW - T + 0.4, s * hwo, 0, s));
  buttress(-xco + 0.4, -zAo, 0, -1);
  buttress(xco - 0.4, -zAo, 0, -1);
  for (const a of [-45, 0, 45]) {
    const r = (a * Math.PI) / 180, c = [xE + apseRo * Math.cos(r), apseRo * Math.sin(r)], n = [Math.cos(r), Math.sin(r)], t = [-n[1], n[0]];
    for (const [y0, y1, d] of [[FD, Y(3.2), 1.3], [Y(3.2), Y(5.6), 0.9], [Y(5.6), WH - h, 0.5]]) {
      const P = (a2, b2) => [c[0] + t[0] * a2 + n[0] * b2, y0, c[1] + t[1] * a2 + n[1] * b2];
      b0.mesh('Buttresses', prismOf([P(-0.4, -0.5), P(0.4, -0.5), P(0.4, d), P(-0.4, d)], [0, y1 - y0, 0]));
    }
    spec.pinnacles.push([c[0] + n[0] * 0.25, WH - h, c[1] + n[1] * 0.25]);
  }
  spec.cornices.push({ a: [xW - T, WH, -hwo], b: [-xco, WH, -hwo] }, { a: [xco, WH, -hwo], b: [xE, WH, -hwo] }, { a: [xW - T, WH, hwo], b: [-xco, WH, hwo] }, { a: [xco, WH, hwo], b: [xE, WH, hwo] });
  spec.cornices.push({ a: [-xco, WH, -zAo], b: [-xco, WH, -hwo] }, { a: [xco, WH, -zAo], b: [xco, WH, -hwo] });
  for (let k = 0; k < 4; k++) spec.cornices.push({ a: [Vo[k][0], WH, Vo[k][1]], b: [Vo[k + 1][0], WH, Vo[k + 1][1]] });

  // ---- the vaults (drawn), the finished interior, the pews, the altar
  spec.vaults.push({ kind: 'bay', x0: xW, x1: -xc, z0: -hw, z1: hw }, { kind: 'bay', x0: -xc, x1: xc, z0: -hw, z1: hw, boss: true }, { kind: 'bay', x0: xc, x1: xE, z0: -hw, z1: hw }, { kind: 'bay', x0: -xc, x1: xc, z0: -zA, z1: -hw, along: 'z' }, { kind: 'apse', cx: xE, R: apseR });
  spec.room.push([xW, 0, -hw, xE + apseR, WH, hw], [-xc, 0, -zA, xc, WH, -hw]);
  spec.archTop = archTop;
  spec.symbol = { c: [0, 0.006, 0], r: Math.min(xc, hw) * 0.92 };
  for (let k = 0; k < 3; k++) {
    const x = xW + 0.6 + k * 0.95;
    for (const s of [-1, 1]) {
      const z0 = s * 0.7, z1 = s * (hw - 0.35);
      spec.pews.push({ x, z0: Math.min(z0, z1), z1: Math.max(z0, z1), part: `pew${k}${s}` });
      b.box('Pews', [x - 0.2, 0, Math.min(z0, z1)], [x + 0.2, Y(0.8), Math.max(z0, z1)]);
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += 0.4) anchor(`pew${k}${s}`, [x, 0.2, z]);
    }
  }
  const ax0 = S(xE + 0.6);
  b.box('Altar', [ax0, 0, S(-1.0)], [ax0 + 2 * h, Y(1.2), S(1.0)]);
  spec.altar = { c: [ax0 + h, 0, 0], w: 2 * h, l: 2 * S(1.0), hgt: Y(1.2), part: 'altar' };
  anchor('altar', [spec.altar.c[0], 0.6, 0]);

  // ---- the inner structure of the unfinished parts (as the code: its timbers' sections real, their voxels hidden)
  const oak = 'oak', Pp = 0.24, zs0 = hwo + 0.15, zs1 = zA - 0.15;
  for (const sx of [-1, 1]) for (const z of [zs0, zs1]) beam([sx * (xc - 0.15), 0, z], [sx * (xc - 0.15), WH, z], [Pp, Pp], oak, `sframe${sx}${z > 4 ? 1 : 0}`);
  for (const sx of [-1, 1]) beam([sx * (xc - 0.15), WH + 0.12, hwo], [sx * (xc - 0.15), WH + 0.12, zAo + 0.3], [0.26, 0.22], oak, 'splate');
  const trussZ = [hwo + 0.3, (hwo + zAo) / 2, zAo - 0.1], sHalf = xco + 0.4, sRise = sHalf * 1.05;
  trussZ.forEach((z, k) => {
    const part = `struss${k}`, apex = [0, WH + 0.24 + sRise * ((xco + 0.2) / sHalf), z];
    beam([-xco - 0.2, WH + 0.12, z], [xco + 0.2, WH + 0.12, z], [0.24, 0.3], oak, part);
    for (const s of [-1, 1]) {
      beam([s * (xco + 0.2), WH + 0.24, z], apex, [0.22, 0.26], oak, part);
      beam([0, WH + 0.3, z], [s * (xco * 0.48), WH + 0.24 + sRise * 0.5, z], [0.14, 0.16], oak, part, false);
      spec.beams.push({ a: [s * (xco + 0.05), WH + 0.12, z - 0.13], b: [s * (xco - 0.35), WH + 0.12, z - 0.13], s: [0.06, 0.012], mat: 'iron', part });
    }
    beam([0, WH + 0.24, z], apex, [0.2, 0.2], oak, part);
    spec.beams.push({ a: [-0.11, WH + 0.2, z - 0.105], b: [0.11, WH + 0.2, z - 0.105], s: [0.05, 0.015], mat: 'iron', part });
    spec.beams.push({ a: [-0.11, WH + 0.2, z + 0.105], b: [0.11, WH + 0.2, z + 0.105], s: [0.05, 0.015], mat: 'iron', part });
  });
  const ridgeY = WH + 0.24 + sRise * ((xco + 0.2) / sHalf);
  beam([0, ridgeY, 1.3], [0, ridgeY, zAo + 0.4], [0.18, 0.24], oak, 'sridge');
  for (const s of [-1, 1]) {
    beam([s * (xco + 0.2) * 0.5, WH + 0.24 + (ridgeY - WH - 0.24) * 0.5 + 0.12, hw - 0.4], [s * (xco + 0.2) * 0.5, WH + 0.24 + (ridgeY - WH - 0.24) * 0.5 + 0.12, zAo + 0.4], [0.16, 0.2], oak, 'sridge');
    for (let z = hwo + 0.6; z < zAo + 0.2; z += 0.5) spec.beams.push({ a: [s * (xco + 0.45), WH + 0.2, z], b: [0, ridgeY + 0.12, z], s: [0.08, 0.12], mat: oak, part: 'sridge' });
  }
  for (const z of [hwo + 0.4, zA - 0.4]) {
    spec.beams.push({ a: [-xco - 0.05, ys, z], b: [xco + 0.05, ys, z], s: [0.035, 0.035], mat: 'iron', part: 'sridge', round: true });
    for (const s of [-1, 1]) spec.beams.push({ a: [s * (xco + 0.04), ys - 0.35, z], b: [s * (xco + 0.04), ys + 0.35, z], s: [0.03, 0.06], mat: 'iron', part: 'sridge' });
  }
  spec.centering = { x0: -xc, x1: xc, z0: hw, z1: zA, part: 'scenter' };
  for (const [x, z] of [[-xc * 0.5, (hw + zA) / 2 - 0.5], [xc * 0.5, (hw + zA) / 2 - 0.5], [-xc * 0.5, (hw + zA) / 2 + 0.5], [xc * 0.5, (hw + zA) / 2 + 0.5]]) beam([x, 0, z], [x, ys + 0.5, z], [0.14, 0.14], oak, 'scenter');
  beam([0, 0, (hw + zA) / 2], [0, yc - 0.15, (hw + zA) / 2], [0.16, 0.16], oak, 'scenter');
  // the boarding (4 cm) that closes the arch to the crossing
  spec.partition = { z: hw + 0.12, w: 2 * xc, h: archTop, spring: Y(4.4), part: 'partition' };
  b0.box('Partition', [-xc, 0, hw + h / 2 - 0.02], [xc, archTop, hw + h / 2 + 0.02]);
  for (let x = -xc + 0.3; x < xc; x += 0.6) for (let y = 0.4; y < archTop; y += 1.2) anchor('partition', [x, y, hw + h / 2]);
  // the tower's timber frame, its floors, the bell, the spire's skeleton, the crane
  const tcx = (tw0 + T + tw1) / 2, tq = tzi - 0.2, tqx = (tw1 - tw0 - T) / 2 - 0.2, lv = [Y(4.0), Y(8.0), Y(11.6), Y(14.4)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam([tcx + sx * tqx, 0, sz * tq], [tcx + sx * tqx, lv[3], sz * tq], [0.26, 0.26], oak, `tpost${sx}${sz}`);
  lv.forEach((y, k) => {
    const part = `tlevel${k}`;
    for (const sz of [-1, 1]) beam([tcx - tqx - 0.15, y, sz * tq], [tcx + tqx + 0.15, y, sz * tq], [0.24, 0.26], oak, part);
    for (const sx of [-1, 1]) beam([tcx + sx * tqx, y + 0.02, -tq - 0.15], [tcx + sx * tqx, y + 0.02, tq + 0.15], [0.24, 0.26], oak, part);
    if (k < 3) {
      for (let z = -tq + 0.4; z < tq; z += 0.55) spec.beams.push({ a: [tcx - tqx, y + 0.12, z], b: [tcx + tqx, y + 0.12, z], s: [0.12, 0.16], mat: oak, part });
      deck([tcx, y + 0.24, 0], [1, 0, 0], [0, 0, 1], 2 * tqx, 2 * tq * (k === 2 ? 0.45 : 1), part, false);
      const y1 = lv[k + 1];
      for (const sz of [-1, 1]) {
        beam([tcx - tqx, y + 0.1, sz * tq], [tcx + tqx, y1 - 0.1, sz * tq], [0.14, 0.16], oak, part, k >= 1);
        beam([tcx + tqx, y + 0.1, sz * tq], [tcx - tqx, y1 - 0.1, sz * tq], [0.14, 0.16], oak, part, k >= 1);
      }
      for (const sx of [-1, 1]) {
        beam([tcx + sx * tqx, y + 0.1, -tq], [tcx + sx * tqx, y1 - 0.1, tq], [0.14, 0.16], oak, part, k >= 1);
        beam([tcx + sx * tqx, y + 0.1, tq], [tcx + sx * tqx, y1 - 0.1, -tq], [0.14, 0.16], oak, part, k >= 1);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) spec.beams.push({ a: [tcx + sx * tqx, y - 0.3, sz * tq], b: [tcx + sx * tqx, y - 0.22, sz * tq], s: [0.3, 0.3], mat: 'iron', part });
  });
  spec.bell = { p: [tcx, lv[2] - 0.1, 0], r: 0.55, part: 'tlevel2' };
  beam([tcx, lv[2] + 0.15, -tq], [tcx, lv[2] + 0.15, tq], [0.22, 0.22], oak, 'tlevel2');
  const apexY = lv[3] + Y(2.2);
  beam([tcx, lv[3], 0], [tcx, apexY, 0], [0.22, 0.22], oak, 'tspire');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam([tcx + sx * (tqx + 0.1), lv[3] + 0.1, sz * (tq + 0.1)], [tcx, apexY, 0], [0.18, 0.18], oak, 'tspire');
  const cy = lv[3] + (apexY - lv[3]) * 0.45, cr = 0.55;
  for (const [a, c] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) beam([tcx + a[0] * (tqx + 0.1) * cr, cy, a[1] * (tq + 0.1) * cr], [tcx + c[0] * (tqx + 0.1) * cr, cy, c[1] * (tq + 0.1) * cr], [0.14, 0.14], oak, 'tspire');
  spec.cross = { p: [tcx, apexY, 0] };
  const jz = -(tz + 2.6);
  beam([tcx, lv[3] + 0.2, tq], [tcx, lv[3] + 0.2, jz - 0.2], [0.2, 0.24], oak, 'crane');
  beam([tcx, apexY - 0.6, 0], [tcx, lv[3] + 0.3, jz + 0.2], [0.12, 0.12], oak, 'crane', false);
  spec.crane = { jib: [tcx, lv[3] + 0.2, jz], load: [tcx, Y(6.0), jz], wheel: [tcx, 0, jz - 1.8], part: 'crane' };

  // ---- the pole scaffolding round the tower and the south arm (as the code)
  const scaffold = (x0, z0, x1, z1, sides, top, name, gap = null) => {
    const off = 1.05, lifts = [];
    for (let y = 2.0; y <= top + 0.01; y += 2.0) lifts.push(Y(y));
    for (const side of sides) {
      const alongX = side === 'n' || side === 's';
      const a0 = (alongX ? x0 : z0) - off, a1 = (alongX ? x1 : z1) + off;
      const fixed = side === 'n' ? z0 - off : side === 's' ? z1 + off : side === 'w' ? x0 - off : x1 + off;
      const wallLine = side === 'n' ? z0 : side === 's' ? z1 : side === 'w' ? x0 : x1;
      const out = side === 'n' || side === 'w' ? -1 : 1;
      const at = (a, y, d = 0) => (alongX ? [a, y, fixed + d] : [fixed + d, y, a]);
      const n = Math.max(2, Math.round((a1 - a0) / 1.9)), poles = [], poleParts = [];
      for (let k = 0; k <= n; k++) {
        const a = a0 + ((a1 - a0) * k) / n;
        if (gap && side === gap.side && Math.abs(a - gap.c) < gap.w) continue;
        poles.push(a);
        poleParts.push(`${name}${side}p${k}`);
        beam(at(a, 0, 0), at(a, top + 1.0, 0), [0.13, 0.13], 'pole', `${name}${side}p${k}`, true);
        spec.beams.push({ a: at(a, -2.2, 0), b: at(a, 0, 0), s: [0.13, 0.13], mat: 'pole', part: `${name}${side}p${k}` });
      }
      lifts.forEach((y, li) => {
        const decked = li % 2 === 1 || li === lifts.length - 1;
        const part = decked ? `${name}${side}l${li}` : poleParts[Math.floor(poleParts.length / 2)];
        const pa = poles[0], pb = poles[poles.length - 1];
        if (gap && side === gap.side && y < gap.top) return;
        spec.beams.push({ a: at(pa - 0.2, y - 0.05, 0), b: at(pb + 0.2, y - 0.05, 0), s: [0.1, 0.1], mat: 'pole', part });
        for (const a of poles) spec.beams.push({ a: at(a, y - 0.12, 0.15 * out), b: at(a, y - 0.12, wallLine - out * 0.25 - fixed), s: [0.09, 0.09], mat: 'pole', part });
        const mid = (pa + pb) / 2, c = at(mid, y, -out * (off / 2));
        if (decked) {
          deck(c, alongX ? [1, 0, 0] : [0, 0, 1], alongX ? [0, 0, 1] : [1, 0, 0], pb - pa + 0.3, off - 0.15, part);
          spec.beams.push({ a: at(pa - 0.1, y + 0.95, 0), b: at(pb + 0.1, y + 0.95, 0), s: [0.07, 0.07], mat: 'pole', part });
        }
        if (li > 0) {
          const yb = lifts[li - 1];
          spec.beams.push({ a: at(pa, yb, 0.08 * out), b: at(pa + (pb - pa) * 0.5, y, 0.08 * out), s: [0.08, 0.08], mat: 'pole', part });
          spec.beams.push({ a: at(pb, yb, 0.08 * out), b: at(pa + (pb - pa) * 0.5, y, 0.08 * out), s: [0.08, 0.08], mat: 'pole', part });
        }
        const la = li % 2 ? pa + 0.5 : pb - 0.5;
        (spec.ladders ??= []).push({ a: at(la, li ? lifts[li - 1] : 0, -out * 0.45), b: at(la, y + 1.0, -out * 0.45), dir: alongX ? [1, 0, 0] : [0, 0, 1], part });
      });
    }
  };
  scaffold(tw0, -tz, tw1 - 1.15, tz, ['n', 'w', 's'], 12.0, 'stw', { side: 'w', c: 0, w: 1.3, top: Y(5.4) });
  scaffold(-xco, hwo + 1.55, xco - 1.05, zAo, ['w', 's'], 8.0, 'ssa');

  // ---- the building site: dressed blocks stacked by the south arm, a pile of beams
  b.box('Dressed blocks', [S(-4.2), 0, S(-7.4)], [S(-3.0), Y(0.8), S(-6.2)]);
  b.box('Dressed blocks', [S(-4.2), Y(0.8), S(-7.4)], [S(-3.4), Y(1.2), S(-6.6)]);
  b.box('Beam pile', [S(-4.6), 0, S(-5.4)], [S(-3.0), Y(0.4), S(-4.6)]);
  b.box('Beam pile', [S(-4.2), Y(0.4), S(-5.4)], [S(-3.4), Y(0.8), S(-5.0)]);

  // ---- the stairs down to the crypt in the north arm (and on, into the catacombs: its portal), its torches
  const nSt = Math.max(2, Math.round((cz0 - cz1) / Math.max(h, 0.3)));
  for (let k = 0; k < nSt; k++) {
    const za = cz0 - ((cz0 - cz1) * k) / nSt, zb = cz0 - ((cz0 - cz1) * (k + 1)) / nSt;
    b.box('Crypt stairs', [-sxC, FD, zb], [sxC, Math.min(-h, -((k + 1) * -FD) / (nSt + 1)), za]);
  }
  b.box('Crypt stairs', [-sxC - h, 0, cz1 - h], [-sxC, Y(0.8), cz0]);
  b.box('Crypt stairs', [sxC, 0, cz1 - h], [sxC + h, Y(0.8), cz0]);
  const heaters = [];
  for (const s of [-1, 1]) {
    // (on a line of voxels' middles, 0.8 m out from the middle: a real torch's few centimetres make no voxel off it)
    const base = [s * 0.8, 1.7, -zA + 0.02], tip = [s * 0.8, 2.0, -zA + 0.32];
    b0.box('Torch brackets', [s * 0.8 - 0.08, 1.55, -zA], [s * 0.8 + 0.08, 1.71, -zA + 0.16]);
    const d = new THREE.Vector3(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
    const cap = new THREE.CapsuleGeometry(0.03, d.length(), 4, 8);
    cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    cap.translate((base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2);
    b0.mesh('Torches', cap);
    // (its head: pitch-soaked tow round the handle's last 20 cm, 12 cm thick)
    const hd = d.clone().normalize(), hb = [tip[0] - hd.x * 0.2, tip[1] - hd.y * 0.2, tip[2] - hd.z * 0.2];
    const head = new THREE.CapsuleGeometry(0.06, 0.2, 4, 10);
    head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hd));
    head.translate((hb[0] + tip[0]) / 2, (hb[1] + tip[1]) / 2, (hb[2] + tip[2]) / 2);
    b0.mesh('Torch heads', head);
    heaters.push({ pos: [tip[0], tip[1] + 0.05, tip[2]], power: 1500, radius: 0.05, height: 0.35, light: true, label: 'torch' });
  }
  // (its air: its rooms and its stairwell, the hill cleared out of them)
  for (const [l, u] of holes.slice(0, 6)) b.box('Inside', l, u);
  b.box('Inside', [-sxC, FD + h, cz1], [sxC, h, cz0]);
  b0.mesh('Inside', prismOf(Vi.map(([x, z]) => [x, 0, z]), [0, WH + h, 0]));

  const at = standBuilding(b0);
  const r4 = (o) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)));
  const points = { origin: { type: 'origin', at: at([0, 0, 0]), note: 'the crossing’s middle on its floor: the frame its scene places it in, and its drawing’s' } };
  points.drawing = { type: 'drawing', at: at([0, 0, 0]), kind: 'church', spec: r4(spec), note: 'what render/church.js draws (tracery, vaults, ribs, beams, boards, the glass) and where its parts’ voxels are, in its own frame' };
  points.crypt = { type: 'portal', at: at([0, FD / 2, (cz0 + cz1) / 2]), r: 1.3, label: 'Stairs: down to the crypt and the catacombs', arrive: { p: r4([0, 0, cz0 + 1.4]), yaw: 0 }, note: 'mid-flight on the crypt’s stairs: the scene names the zone it leads to (models/church.js crypt)' };
  heaters.forEach((H, k) => (points[`torch${k + 1}`] = { type: 'heater', at: at(H.pos), power: H.power, radius: H.radius, height: H.height, light: true, label: H.label, note: 'a torch over the crypt’s stairwell' }));
  return {
    b: b0, layout: { points }, kg: 2000000, hp: 30000, zones: 4, name: 'Church (the dragon isle’s)', tags: ['church', 'building', 'stone', 'gothic'],
    notes: 'The gothic church of the dragon isle, being built, its file its source (FEAT-200 HI), made for voxels of 0.4 m: a nave of three bays, the north transept arm and the apse finished (ashlar walls 80 cm, stained glass in 2 cm panes, 4 cm of slates on the roofs, buttresses, the west portal’s door, pews, the altar), the tower and the south arm in ragged masonry with their timber frames, the crane and pole scaffolding (their timbers’ sections real, their voxels hidden: render/church.js draws them), the stairwell to the crypt and its torches. Its points: its drawing (render/church.js), the crypt’s portal, the torches. Its air (carve): its rooms and stairwell cut into the hill.',
  };
};

// ---- the scenes' houses, written by the house generator from their parameters (models/houseGenerator.js)
export const SCENE_HOUSES = {
  'buildings/houses/house': [{}, 'House (the generator’s defaults)'],
  'buildings/houses/timber-house': [{ width: 7, depth: 5, wallMaterial: 'wood', roofMaterial: 'wood shingles' }, 'Timber house (the lake street’s)'],
  'buildings/houses/garden-house': [{ width: 8, depth: 6, windowsPerSide: 3 }, 'Brick house (the dry garden’s)'],
  'buildings/houses/range-house': [{ width: 7, depth: 5, storeys: 1, wallMaterial: 'brick', wallThickness: 0.25, roofMaterial: 'tiles', windowsPerSide: 2, furnished: true, chimney: false }, 'Brick house (the armour range’s)'],
  'buildings/houses/cottage': [{ width: 5, depth: 4 }, 'Cottage (the dragon isle’s)'],
};
for (const [id, [params, name]] of Object.entries(SCENE_HOUSES)) B[id] = () => houseDesign(params, name);

// ---- the harbour village's houses (models/villageHouse.js VILLAGE_HOUSES): their drawing part by part, their voxels
// from the same parts (models/villageHouseDesign.js); the roofs' repeated pieces stored once (PLAN3 HI group 3)
for (const key of ['tile', 'shingle', 'ridgeTile']) B[VILLAGE_SHAPES[key]] = () => villageShapeDesign(key);
for (const [id, [params, name]] of Object.entries(VILLAGE_HOUSES)) B[id] = () => villageHouseDesign(params, name);

// ---- the docks (PLAN3 HI): the quay's points (its bollards, moorings, the brow's foot) and the pieces the yard draws
// (the spar, the cart, the sheers: render/docks.js buildDockPiece's parts stored part by part; models/docksDesign.js)
Object.assign(B, DOCK_DESIGNS);

// ---- the furnished house (PLAN3 HI group 5): its parts at their real thickness, its furniture its layout's pieces
B[FURNISHED_HOUSE_FILE] = furnishedHouseDesign;
// (the office block: its parts at their real thickness, its furniture, its points the office movie reads)
B[OFFICE_BLOCK_FILE] = officeBlockDesign;

// ---- the city's buildings (PLAN3 HI group 5): a file a parameter set, its storeys' facades, slabs, insides and stairs
// pieces stored once (models/cityBuildingDesign.js); models/cityBuilding.js builds from it when it is there. These: the
// library's three city buildings' sets (a shop, a terraced house, a block of flats).
const CITY_SETS = [
  { kind: 'shop', width: 10, depth: 8, floors: 1 },
  { kind: 'house', width: 8, depth: 8, floors: 2 },
  { kind: 'apartments', width: 14, depth: 10, floors: 3 },
];

const want = process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(B), ...CITY_SETS.map((p) => cityBuildingFileId(p))];
for (const p of CITY_SETS.filter((q) => want.includes(cityBuildingFileId(q)))) {
  for (const F of await makeCityBuildingFiles(p)) {
    await writeObject(ROOT, { entry: F.entry, files: F.files });
    console.log(F.id, F.entry.parts.map((q) => `${q.name}=${q.material}`).join(', '), F.files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
  }
}
for (const id of want.filter((i) => B[i])) {
  const R = await B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  if (R.check) {
    // (a drawing's parts are its groups' triangles in order: read back, each group as many as were put in)
    const M = readGlbMesh(Buffer.from(files.find((f) => f.name === (E.main ?? 'object.glb')).data, 'base64'));
    const names = E.parts.map((p) => p.name.split(' / ').pop().replace(/ \d+$/, ''));
    R.check.groups.forEach((g, k) => {
      const r = names.indexOf(g);
      const n = r < 0 ? 0 : M.regions[r].index.length / 3;
      if (n !== R.check.tris[k]) throw new Error(`${id}: ${g} read back with ${n} triangles, ${R.check.tris[k]} made`);
    });
  }
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}[${(p.tags ?? []).join(' ')}]`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '), R.volumes ? JSON.stringify(R.volumes) + ' ' + R.kg + ' kg' : '');
}

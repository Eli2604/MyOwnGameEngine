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
import { Building, bakeBuilding } from '../src/models/buildingDesign.js';
import { houseDesign } from '../src/models/houseGenerator.js';
import { writeObject } from '../scripts/devObjects.mjs';
import { readFile } from 'node:fs/promises';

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
  const R = B[id]();
  const old = await readFile(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8').then(JSON.parse).catch(() => null);
  const { entry: E, files } = await bakeBuilding(id, R, old);
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.map((p) => `${p.name}=${p.material}[${(p.tags ?? []).join(' ')}]`).join(', '), files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '), R.volumes ? JSON.stringify(R.volumes) + ' ' + R.kg + ' kg' : '');
}

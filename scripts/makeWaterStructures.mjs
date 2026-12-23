/**
 * The water structures as library objects with parameters (FEAT-235 W2): public/library/objects/props/water/<name>, each
 * an entry of data only (no mesh: `main` null) whose layout's shape parts (boxes, cylinders, wedges: src/rig/rigLayout.js
 * layoutShapes) are sized and placed by its parameters ("=…" of them: layoutExpr), laid for any value at placement
 * (models/buildingFile.js buildingPrims; models/layoutModel.js). They replace the per-size files the old builders made
 * (scripts/makeWaterWorksFiles.mjs, generated/<model>/<hash>-h<cm>, retired): the shapes are the old builders' (git
 * 3b48ab19 src/models/waterWorks.js), the reservoir and the mill race now objects of their own (a scene's pond; on a
 * water path the path's banks are the race), and new: a weir, a lock with two gates, a culvert.
 *
 * Local frames as the old builders': x the way the water goes, y up, origin on the bed (or the ground), z across.
 * "$h" is the world's voxel size, "$axle", "$b", "$T", "$x0", "$x1", "$wallTop", "$top" a water wheel's (models/waterWorks.js
 * derive: what its kind decides).
 *
 *   node scripts/makeWaterStructures.mjs           write them (and add them to the library's index)
 *   node scripts/makeWaterStructures.mjs --check   exit 1 if a written entry differs from what this makes
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OBJ = join(ROOT, 'public', 'library', 'objects');

const STONE = { material: 'stone', color: [0.56, 0.54, 0.5], variation: 0.12, anchored: true };
const FLAGS = { ...STONE, color: [0.5, 0.48, 0.45] };
const TIMBER = { material: 'wood', color: [0.42, 0.31, 0.2], variation: 0.08 };
const IRON = { material: 'steel', color: [0.2, 0.2, 0.22] };
const GREEN = { ...IRON, color: [0.16, 0.24, 0.2] };
const LEAF = { material: 'wood', color: [0.36, 0.26, 0.17], variation: 0.1 };
const box = (name, min, max, look, more = {}) => ({ name, shape: 'box', min, max, ...look, ...more });
const cyl = (name, a, b, r, look, more = {}) => ({ name, shape: 'cylinder', a, b, r, ...look, ...more });
const is = (param, v) => ({ param, is: v });
const P = (value, min, max, step, label) => ({ value, min, max, step, label });
// (a wall's thickness at the world's voxel size, as the old sluice's)
const T = 'max(0.5,2*$h)';

export const STRUCTURES = {
  spout: {
    name: 'Spout (a pump or a pipe pouring water)',
    tags: ['water', 'pump', 'pipe', 'spout'],
    params: {
      kind: { value: 'pump', options: ['pump', 'pipe'], label: 'Kind' },
      height: P(0.75, 0.2, 4, 0.05, 'Spout height (m)'),
      reach: P(0.35, 0.1, 1.5, 0.05, 'Spout reach from its post (m)'),
      flow: P(0.6, 0.05, 300, 0.05, 'Flow (l/s; a pipe’s bore by it)'),
    },
    parts: [
      box('base', [-0.35, 0, -0.35], [0.35, 0.12, 0.35], STONE, { when: is('kind', 'pump') }),
      cyl('barrel', [0, 0.12, 0], [0, '=$height+0.45', 0], 0.11, GREEN, { when: is('kind', 'pump') }),
      cyl('cap', [0, '=$height+0.45', 0], [0, '=$height+0.55', 0], 0.14, GREEN, { when: is('kind', 'pump') }),
      box('handle', [-0.6, '=$height+0.48', -0.03], [0, '=$height+0.52', 0.03], IRON, { when: is('kind', 'pump') }),
      cyl('spout', [0.08, '=$height+0.05', 0], ['$reach', '=$height+0.02', 0], 0.045, GREEN, { when: is('kind', 'pump') }),
      box('post', [-0.1, 0, -0.1], [0.1, '=$height+0.25', 0.1], TIMBER, { when: is('kind', 'pipe') }),
      cyl('pipe', [-0.05, '$height', 0], ['$reach', '$height', 0], '=clamp(0.02+sqrt($flow/1000)*0.4,0.05,0.3)', IRON, { when: is('kind', 'pipe') }),
    ],
    points: { mouth: { type: 'spout', at: ['=$reach+0.02', '$height', 0], note: 'where the water leaves it (models/waterWorks.js spout pass)' } },
  },
  'hose-jet': {
    name: 'Hose jet on its stand (pushes what it hits)',
    tags: ['water', 'hose', 'jet', 'hydrant'],
    params: {
      height: P(1.1, 0.3, 3, 0.05, 'Nozzle height (m)'),
      elevation: P(4, -20, 45, 1, 'Aim up (°)'),
    },
    parts: [
      cyl('hydrant', [-1.6, 0, 0.3], [-1.6, 0.75, 0.3], 0.12, { material: 'steel', color: [0.62, 0.1, 0.08] }),
      cyl('hydrant cap', [-1.6, 0.75, 0.3], [-1.6, 0.85, 0.3], 0.08, { material: 'steel', color: [0.62, 0.1, 0.08] }),
      cyl('hose', [-1.5, 0.05, 0.3], [-0.1, 0.05, 0.05], 0.04, { material: 'rubber', color: [0.75, 0.7, 0.6] }),
      cyl('stand', [0, 0, 0], [0, '=$height-0.05', 0], 0.05, IRON),
      cyl('leg', [-0.35, 0, -0.3], [0, '=$height*0.55', 0], 0.025, IRON),
      cyl('leg', [-0.35, 0, 0.3], [0, '=$height*0.55', 0], 0.025, IRON),
      cyl('monitor', [-0.15, '$height', 0], ['=0.35*cos($elevation*pi/180)', '=$height+0.35*sin($elevation*pi/180)', 0], 0.05, { material: 'brass', color: [0.62, 0.48, 0.22] }),
    ],
  },
  'sluice-gate': {
    name: 'Sluice gate (its leaf, frame and latch)',
    tags: ['water', 'sluice', 'gate', 'path structure'],
    notes: 'Across a water path: its width the channel’s. Held shut by its latch until its time or the water’s push beats it (sim/waterForce.js sluices). Its pond, when a scene gives it one of its own: props/water/reservoir.',
    params: {
      gateWidth: P(1.6, 0.5, 12, 0.1, 'Gate width (m; on a path: the channel’s)'),
      wallHeight: P(1.7, 0.6, 5, 0.05, 'Gate height (m; on a path: the water and its banks)'),
    },
    parts: [
      // the leaf: planks across the opening, up to near the top (voxels while it is shut: the sluice's `leaf`)
      box('leaf', [`=-0.75*${T}`, 0, '=-$gateWidth/2'], [`=-0.75*${T}+max($h,0.12)`, '=$wallHeight-0.05', '=$gateWidth/2'], LEAF),
      // its posts either side: on its pond's wall when it has one (the hinge bar between them is drawn, render/waterForce.js:
      // no voxels over the water, the sheet would take them for its floor), else from the bed on the banks
      box('post', [`=-0.6*${T}`, '$wallHeight', '=-$gateWidth/2-0.25'], [`=-0.6*${T}+0.2`, '=$wallHeight+0.9', '=-$gateWidth/2-0.05'], TIMBER, { mirror: ['z'], when: { param: 'length', min: 0.001 } }),
      box('post', [`=-0.6*${T}`, 0, '=-$gateWidth/2-0.25'], [`=-0.6*${T}+0.2`, '=$wallHeight+0.9', '=-$gateWidth/2-0.05'], TIMBER, { mirror: ['z'], when: { not: { param: 'length', min: 0.001 } } }),
      // its latch: an iron catch on the post's downstream face
      box('latch', [`=-0.6*${T}+0.2`, '=$wallHeight-0.3', '=$gateWidth/2+0.05'], [`=-0.6*${T}+0.2+max($h,0.06)`, '=$wallHeight-0.15', '=$gateWidth/2+0.25'], IRON),
      // the sill under it in a channel (its pond's floor is one)
      box('sill', [`=-${T}`, '=-max($h,0.1)', '=-$gateWidth/2-0.25'], [0, 0, '=$gateWidth/2+0.25'], FLAGS, { when: { not: { param: 'length', min: 0.001 } } }),
    ],
    points: { hinge: { type: 'hinge', at: [`=-0.75*${T}+max($h,0.12)/2`, '=$wallHeight-0.05', 0], note: 'the leaf swings about this, downstream (+x)' } },
  },
  reservoir: {
    name: 'Reservoir (stone walls, its floor, a yard before it)',
    tags: ['water', 'reservoir', 'pond', 'walls'],
    notes: 'A walled pond with a sluice gate’s opening in its front wall (x = 0), a paved yard and its walls before it, a flume over its back wall when a stream feeds it. The waterWorks scene’s; on a water path the path’s banks and a paved area are these.',
    params: {
      length: P(9, 3, 30, 0.5, 'Reservoir length (m, behind the gate)'),
      width: P(7, 2, 30, 0.5, 'Reservoir width (m)'),
      wallHeight: P(1.7, 0.6, 3.5, 0.05, 'Wall height (m)'),
      gateWidth: P(1.6, 0.5, 4, 0.1, 'Gate width (m)'),
      apron: P(0, 0, 40, 0.5, 'Paved yard in front of it (m; 0: none)'),
      apronWalls: P(0, 0, 2, 0.05, 'Walls along the yard (m high; 0: none)'),
      refill: P(0, 0, 5000, 50, 'Stream into the pond (l/s; 0: none)'),
    },
    parts: [
      box('wall', [`=-$length-${T}`, 0, `=-$width/2-${T}`], [0, '$wallHeight', '=-$width/2'], STONE, { mirror: ['z'] }),
      box('back wall', [`=-$length-${T}`, 0, '=-$width/2'], ['=-$length', '$wallHeight', '=$width/2'], STONE),
      box('front wall', [`=-${T}`, 0, '=-$width/2'], [0, '$wallHeight', '=-$gateWidth/2'], STONE, { mirror: ['z'] }),
      box('floor', ['=-$length', '=-$h', '=-$width/2'], [0, 0, '=$width/2'], FLAGS),
      box('yard', [0, '=-$h', `=-$width/2-${T}-2`], ['$apron', 0, `=$width/2+${T}+2`], { material: 'concrete', color: [0.6, 0.58, 0.55], variation: 0.08, anchored: true }, { when: { param: 'apron', min: 0.001 } }),
      box('yard wall', [0, 0, `=-$width/2-${T}-2.3`], ['$apron', '$apronWalls', `=-$width/2-${T}-2`], { material: 'brick', color: [0.55, 0.35, 0.28], anchored: true }, { mirror: ['z'], when: { all: [{ param: 'apron', min: 0.001 }, { param: 'apronWalls', min: 0.001 }] } }),
      box('flume', [`=-$length-${T}-3`, '=$wallHeight-0.05', '=-min($width-0.4,2.5)/2-0.08'], ['=-$length', '=$wallHeight+0.02', '=min($width-0.4,2.5)/2+0.08'], TIMBER, { when: { param: 'refill', min: 0.001 } }),
      box('flume side', [`=-$length-${T}-3`, '$wallHeight', '=-min($width-0.4,2.5)/2-0.08'], ['=-$length', '=$wallHeight+0.3', '=-min($width-0.4,2.5)/2'], TIMBER, { mirror: ['z'], when: { param: 'refill', min: 0.001 } }),
    ],
  },
  'water-wheel': {
    name: 'Water wheel (undershot or overshot; its piers, axle and flume)',
    tags: ['water', 'wheel', 'mill', 'path structure'],
    notes: 'The wheel itself is drawn turning (render/waterworks.js, sim/river.js mills); its piers, hidden axle and (overshot) its flume on trestles are voxels. Undershot on a path: its axle at the water level, never so low the wheel would cut the bed. Its race of its own (a scene without a path): props/water/mill-race.',
    params: {
      kind: { value: 'undershot', options: ['undershot', 'overshot'], label: 'Kind' },
      radius: P(1.2, 0.5, 3, 0.05, 'Wheel radius (m)'),
      width: P(0.8, 0.3, 2, 0.05, 'Wheel width (m; on a path: within the channel)'),
      axleHeight: P(0, 0, 8, 0.05, 'Axle over the bed (m; 0: by its kind)'),
    },
    parts: [
      box('pier', [-0.3, '$wallTop', '=-$b-$T'], [0.3, '=$axle-0.12', '=-$b'], STONE, { mirror: ['z'] }),
      cyl('axle', [0, '$axle', '=-$b-$T*0.5'], [0, '$axle', '=$b+$T*0.5'], 0.12, { material: 'wood', color: [0.4, 0.3, 0.2] }, { hidden: true }),
      // the flume: a wooden trough on trestles coming in over the top, its end a little past the top on the loaded side
      box('flume', [-6, '=$axle+$radius+0.17', '=-$width*0.4-0.05'], ['=0.35*$radius', '=$axle+$radius+0.22', '=$width*0.4+0.05'], TIMBER, { when: is('kind', 'overshot') }),
      box('flume side', [-6, '=$axle+$radius+0.22', '=-$width*0.4-0.05'], ['=0.35*$radius', '=$axle+$radius+0.47', '=-$width*0.4'], TIMBER, { mirror: ['z'], when: is('kind', 'overshot') }),
      box('trestle', [-0.08, 0, -0.08], [0.08, '=$axle+$radius+0.17', 0.08], TIMBER, { when: is('kind', 'overshot'), repeat: { axis: 'x', at: [-5.5, -3.5, -1.6] } }),
    ],
    points: { axle: { type: 'axle', at: [0, '$axle', 0], radius: '$radius', note: 'the wheel’s axle (sim/river.js mills)' } },
  },
  'mill-race': {
    name: 'Mill race (stone walls and bed, a head race and its culvert)',
    tags: ['water', 'race', 'mill'],
    notes: 'A water wheel’s race of its own, for a scene without a water path (the waterWorks scene’s): on a path its banks and lining are the race.',
    params: {
      kind: { value: 'undershot', options: ['undershot', 'overshot'], label: 'Kind' },
      raceLength: P(9, 3, 40, 0.5, 'Race length (m)'),
      fall: P(0.5, 0, 2, 0.05, 'Head race fall to the wheel (m; undershot)'),
      width: P(0.8, 0.3, 2, 0.05, 'Wheel width (m)'),
      radius: P(1.2, 0.5, 3, 0.05, 'Wheel radius (m)'),
    },
    parts: [
      box('wall', ['$x0', 0, '=-$b-$T'], ['$x1', '$wallTop', '=-$b'], STONE, { mirror: ['z'] }),
      box('bed', ['$x0', '=-$h', '=-$b'], ['$x1', 0, '$b'], FLAGS),
      // the head race: its bed raised to the culvert's mouth (the old builder's steps, laid as one), its walls and head wall
      box('head bed', ['$x0', 0, '=-$b'], [-0.7, '$top', '$b'], FLAGS, { when: is('kind', 'undershot') }),
      box('head wall', ['$x0', 0, '=-$b-$T'], [-0.3, '=$top+$wallTop', '=-$b'], STONE, { mirror: ['z'], when: is('kind', 'undershot') }),
      box('culvert wall', ['=$x0-0.5', 0, '=-$b-$T'], ['$x0', '=$top+$wallTop+0.4', '=$b+$T'], STONE, { when: is('kind', 'undershot') }),
    ],
  },
  'tipping-trough': {
    name: 'Tipping trough’s frame (under a spout)',
    tags: ['water', 'trough', 'frame'],
    params: {
      axle: P(1.5, 0.6, 4, 0.05, 'Axle height (m)'),
      span: P(1.1, 0.6, 3, 0.05, 'Between the posts (m)'),
    },
    parts: [
      // two posts either side (along z: the trough's axle runs between them), their feet; no beam over it
      box('post', [-0.09, 0, '=-$span/2-0.18'], [0.09, '=$axle+0.25', '=-$span/2'], TIMBER, { mirror: ['z'] }),
      box('foot', [-0.5, 0, '=-$span/2-0.15'], [0.5, 0.15, '=-$span/2-0.03'], TIMBER, { mirror: ['z'] }),
    ],
    points: { axle: { type: 'axle', at: [0, '$axle', 0], note: 'the trough swings about this (furniturePiece tipTrough)' } },
  },
  weir: {
    name: 'Weir (a stone sill across the channel, its sloping face)',
    tags: ['water', 'weir', 'path structure'],
    notes: 'Across a water path: the water stands to its crest behind it and pours over it. Its width the channel’s, its wings into the banks.',
    params: {
      width: P(4, 0.5, 60, 0.1, 'Width across the channel (m)'),
      height: P(0.6, 0.1, 4, 0.05, 'Crest over the bed (m)'),
      thickness: P(0.6, 0.3, 3, 0.05, 'Crest thickness (m)'),
      apron: P(1.5, 0, 10, 0.1, 'Its sloping face downstream (m)'),
      wings: P(0.4, 0, 2, 0.05, 'Into the banks either side (m)'),
    },
    parts: [
      box('crest', ['=-$thickness/2', 0, '=-$width/2-$wings'], ['=$thickness/2', '$height', '=$width/2+$wings'], STONE),
      { name: 'face', shape: 'wedge', min: ['=$thickness/2', 0, '=-$width/2'], max: ['=$thickness/2+$apron', '$height', '=$width/2'], down: 'x', ...STONE },
      box('footing', ['=-$thickness/2', '=-max($h,0.2)', '=-$width/2-$wings'], ['=$thickness/2+$apron', 0, '=$width/2+$wings'], FLAGS),
    ],
    points: { crest: { type: 'crest', at: [0, '$height', 0], note: 'the water stands to it behind' } },
  },
  lock: {
    name: 'Lock (a chamber between two gates)',
    tags: ['water', 'lock', 'gate', 'canal', 'path structure'],
    notes: 'Across a water path: its chamber the channel’s width, an upper gate (x −length/2) and a lower one (+length/2), each a sluice gate’s leaf held by its latch until its time (sim/waterForce.js sluices).',
    params: {
      width: P(4, 1, 30, 0.1, 'Chamber width (m; on a path: the channel’s)'),
      length: P(12, 4, 80, 0.5, 'Chamber length between its gates (m)'),
      wallHeight: P(2.5, 0.8, 8, 0.05, 'Wall height over the bed (m)'),
      wall: P(0.6, 0.3, 2, 0.05, 'Wall thickness (m)'),
    },
    parts: [
      box('wall', ['=-$length/2-0.6', 0, '=-$width/2-$wall'], ['=$length/2+0.6', '$wallHeight', '=-$width/2'], STONE, { mirror: ['z'] }),
      box('floor', ['=-$length/2-0.6', '=-max($h,0.2)', '=-$width/2'], ['=$length/2+0.6', 0, '=$width/2'], FLAGS),
      box('upper gate', ['=-$length/2', 0, '=-$width/2'], ['=-$length/2+max($h,0.12)', '=$wallHeight-0.05', '=$width/2'], LEAF),
      box('lower gate', ['=$length/2-max($h,0.12)', 0, '=-$width/2'], ['=$length/2', '=$wallHeight-0.05', '=$width/2'], LEAF),
      box('gate post', [-0.1, '$wallHeight', '=-$width/2-0.25'], [0.1, '=$wallHeight+0.9', '=-$width/2-0.05'], TIMBER, { mirror: ['z'], repeat: { axis: 'x', at: ['=-$length/2', '=$length/2'] } }),
      box('balance beam', ['=-$length/2-3', '=$wallHeight+0.5', '=-$width/2-0.2'], ['=-$length/2', '=$wallHeight+0.75', '=-$width/2-0.05'], TIMBER, { mirror: ['z'] }),
      box('balance beam', ['=$length/2', '=$wallHeight+0.5', '=-$width/2-0.2'], ['=$length/2+3', '=$wallHeight+0.75', '=-$width/2-0.05'], TIMBER, { mirror: ['z'] }),
    ],
  },
  culvert: {
    name: 'Culvert (the water under a bank in a stone bore)',
    tags: ['water', 'culvert', 'bridge', 'path structure'],
    notes: 'Across a water path: a bank of earth over the channel with a stone bore through it (its floor, walls and roof), head walls at both ends.',
    params: {
      width: P(1.2, 0.4, 8, 0.1, 'Bore width (m; on a path: the channel’s)'),
      height: P(1, 0.4, 5, 0.05, 'Bore height (m)'),
      length: P(6, 1, 40, 0.5, 'Length under the bank (m)'),
      cover: P(0.8, 0, 5, 0.05, 'Earth over its roof (m)'),
      wall: P(0.3, 0.15, 1, 0.05, 'Its walls’ thickness (m)'),
      bank: P(3, 0.5, 20, 0.5, 'The bank either side of the bore (m)'),
    },
    parts: [
      box('bank', ['=-$length/2', 0, '=-$width/2-$wall-$bank'], ['=$length/2', '=$height+$wall+$cover', '=$width/2+$wall+$bank'], { material: 'soil', color: [0.36, 0.28, 0.2], variation: 0.12, anchored: true }),
      box('head wall', ['=-$length/2-0.3', 0, '=-$width/2-$wall-1'], ['=-$length/2', '=$height+$wall+$cover+0.2', '=$width/2+$wall+1'], STONE, { mirror: ['x'] }),
      box('bore', ['=-$length/2-0.5', 0, '=-$width/2'], ['=$length/2+0.5', '$height', '=$width/2'], { material: 'stone' }, { mode: 'carve' }),
      box('floor', ['=-$length/2-0.3', '=-$wall', '=-$width/2-$wall'], ['=$length/2+0.3', 0, '=$width/2+$wall'], FLAGS),
      box('side', ['=-$length/2-0.3', 0, '=-$width/2-$wall'], ['=$length/2+0.3', '$height', '=-$width/2'], STONE, { mirror: ['z'] }),
      box('roof', ['=-$length/2-0.3', '$height', '=-$width/2-$wall'], ['=$length/2+0.3', '=$height+$wall', '=$width/2+$wall'], STONE),
    ],
  },
};

/** One structure's library entry (data only: its layout and parameters). */
export function entryOf(key, S) {
  const id = `props/water/${key}`;
  return {
    id,
    name: S.name,
    tags: S.tags,
    source: 'designed',
    created: 1767225600000,
    files: [],
    main: null,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'base' },
    collision: { mode: 'voxels', cell: 0.05 },
    parts: [],
    kg: null,
    shape: null,
    thumb: null,
    category: 'Water works',
    kind: 'thing',
    design: { from: 'layout with parameters' },
    rev: 1,
    ...(S.notes ? { notes: S.notes } : {}),
    params: S.params,
    layout: { parts: S.parts, ...(S.points ? { points: S.points } : {}) },
  };
}

const json = (o) => JSON.stringify(o, null, 1).replace(/\n/g, '\r\n') + '\r\n';
const check = process.argv.includes('--check');
let bad = 0;
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ids = [];
  for (const [key, S] of Object.entries(STRUCTURES)) {
    const E = entryOf(key, S);
    const f = join(OBJ, 'props', 'water', key, 'entry.json');
    ids.push(E);
    if (check) {
      const now = existsSync(f) ? readFileSync(f, 'utf8') : null;
      if (now?.replace(/\r\n/g, '\n') !== json(E).replace(/\r\n/g, '\n')) (bad++), console.error(`water structures: ${E.id} differs`);
    } else {
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, json(E));
    }
  }
  if (!check) {
    // (the library's index: an item each)
    const fi = join(OBJ, 'index.json');
    const raw = readFileSync(fi, 'utf8');
    const crlf = raw.includes('\r\n');
    const I = JSON.parse(raw);
    for (const E of ids) {
      const it = { id: E.id, name: E.name, rev: E.rev, savedAt: '1970-01-01T00:00:00.000Z', files: [] };
      const k = I.items.findIndex((x) => x.id === E.id);
      if (k >= 0) I.items[k] = it;
      else I.items.push(it);
    }
    const out = JSON.stringify(I, null, 1) + '\n';
    writeFileSync(fi, crlf ? out.replace(/\n/g, '\r\n') : out);
    console.log(`water structures: ${ids.length} written (props/water/…)`);
  } else if (bad) process.exit(1);
  else console.log(`water structures: ${ids.length} as made`);
}

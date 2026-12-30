
import { buildingPrims, buildingPoints } from './buildingFile.js';

/**
 * A stone temple: a long hall on a podium, a portico of columns before its great double door,
 * two rows of columns inside, an altar with candles at the far end under three high slits and a
 * small back door, candles in niches in the side walls, and incense braziers by the entrance.
 *
 * It is built to show the air: with the pressure solve (scene world.airPressure:
 * sim/airPressure.js) the wind outside comes in only where it can get through and out again.
 * The great door shut, the hall has openings on one side only (the back door, the slits): the
 * air inside hardly moves and the candles burn still. The great door open with the wind on it,
 * a draught runs the length of the hall to the back: the candles in its way lean, flicker and go
 * out (sim/flameWind.js), those in the niches, out of it, stay lit; the incense smoke shows the
 * stream.
 *
 * Local frame: origin on the ground at the middle of the hall; the hall along x, the great door
 * at −x (into the wind, the scene's wind blowing towards +x), the altar at +x.
 * The walls are two voxels thick or more, so they close the air grid's faces.
 *
 * Its shell is read from its file (FEAT-200, PLAN3 HI: written by tools/authoring/makeBuildingFiles.mjs from TEMPLE_FILES,
 * each made for its voxel size): the file whose hall is the size the scene asks (`file`, else found by its sizes);
 * which doors stand open is the scene's (its ctx `open`); the braziers stand at its points `heater`.
 */
const TEMPLE_PARAMS = {
  file: { value: '', label: 'Its file (empty: the one whose hall is this size, TEMPLE_FILES)' },
  length: { value: 16, min: 10, max: 24, step: 0.5, label: 'Hall length (m)' },
  width: { value: 9, min: 6, max: 14, step: 0.5, label: 'Hall width (m)' },
  height: { value: 6, min: 4, max: 9, step: 0.25, label: 'Wall height (m)' },
  doorWidth: { value: 2.8, min: 1.4, max: 4, step: 0.1, label: 'Great door width (m)' },
  doorHeight: { value: 3.8, min: 2.2, max: 5, step: 0.1, label: 'Great door height (m)' },
  mainDoorOpen: { value: false, label: 'Great door open at the start' },
  backDoorOpen: { value: true, label: 'Back door open at the start' },
  slits: { value: true, label: 'High slits over the altar (always open)' },
  altarCandles: { value: 7, min: 0, max: 11, step: 1, label: 'Candles on the altar' },
  niches: { value: 2, min: 0, max: 3, step: 1, label: 'Candle niches per side wall' },
  naveStands: { value: true, label: 'Candle stands in the nave' },
  braziers: { value: true, label: 'Incense braziers by the door' },
  windows: { value: true, label: 'Stained-glass lancets in the side walls' },
  cobwebs: { value: true, label: 'Spider webs (the corners; across the back doorway and the slits): templeObject' },
};

/** The temples' files: the hall's sizes, the voxel size it is made for (its walls' thickness) and its name. */
const DEF = Object.fromEntries(Object.entries(TEMPLE_PARAMS).map(([k, v]) => [k, v.value]));
export const TEMPLE_FILES = {
  'buildings/temple': { ...DEF, length: 14, width: 9, height: 6, h: 0.4, name: 'Temple (the fantasy isle’s)' },
  'buildings/temple-hall': { ...DEF, length: 10, width: 6, height: 4, doorHeight: 3, niches: 1, h: 0.2, name: 'Temple hall (small)' },
};
const SIZES = ['length', 'width', 'height', 'doorWidth', 'doorHeight', 'niches', 'slits'];
/** The file whose hall is the size p asks (p.file if it names one), or null. */
export function templeFileFor(p) {
  if (p.file) return p.file;
  const q = { ...DEF, ...p };
  return Object.keys(TEMPLE_FILES).find((id) => SIZES.every((k) => TEMPLE_FILES[id][k] === q[k])) ?? null;
}

/** The temple's shell (its podium, walls, doors, columns, roof, altar), from its file: templeObject below fills it. */
export default {
  label: 'Temple (stone hall, great door; its candles, braziers, webs: templeObject)',
  params: TEMPLE_PARAMS,
  build(p, { h = 0.2 } = {}) {
    const id = templeFileFor(p);
    if (!id) console.warn(`temple: no file has a hall of these sizes (${SIZES.map((k) => p[k]).join(', ')}): TEMPLE_FILES`);
    const open = [...(p.mainDoorOpen ? ['great door'] : []), ...(p.backDoorOpen ? ['back door'] : [])];
    // (the great door a double door: its two leaves drawn and opened together, FEAT-456 WP-DOORS2)
    const prims = buildingPrims(id ?? 'buildings/temple', h, { open, rigs: { 'great door': 'double' } });
    if (!prims) console.warn(`temple: ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
    return { prims: prims ?? [], heaters: [] };
  },
};

/** The x of the niches down each side wall. */
function nicheXs(p) {
  const L = p.length / 2;
  const out = [];
  for (let k = 0; k < p.niches; k++) out.push(-L + (2 * L * (k + 1)) / (p.niches + 1) + 1.1);
  return out;
}

/**
 * The temple as a scene object: its shell (this model) and what is in it as objects of their own,
 * its children (models/composite.js), each placed in the temple's frame: candles (models/candle.js)
 * on the altar and in the niches, candelabras (models/candelabra.js) either side of the altar and
 * down the nave, braziers (models/brazier.js) inside the great door, spider webs
 * (models/spiderWeb.js) in the upper corners and across the openings at the back.
 *   templeObject({ length: 14 }, { x, z, y: 'auto', rotation })
 */
export function templeObject(params = {}, at = {}) {
  const p = { ...Object.fromEntries(Object.entries(TEMPLE_PARAMS).map(([k, v]) => [k, v.value])), ...params };
  const L = p.length / 2, W = p.width / 2;
  const F = 0.6, H = F + p.height;
  const T = 0.6;
  const ax = L - 2.2;
  const kids = [];
  const candle = (x, y, z, height = 0.24, radius = 0.03) => kids.push({ type: 'candle', params: { height, radius, wax: 'beeswax', color: '#efe3c4', holder: true }, x, y, z });
  // the altar's candles in a row
  const n = p.altarCandles;
  for (let k = 0; k < n; k++) candle(ax, F + 1.32, n > 1 ? -1.2 + (2.4 * k) / (n - 1) : 0, k % 2 ? 0.2 : 0.28);
  // candelabras either side of the altar, and down the nave
  for (const s of [-1, 1]) kids.push({ type: 'candelabra', params: { scale: 0.9, lit: true }, x: ax - 1.2, y: F + 0.3, z: s * 1.9 });
  if (p.naveStands) for (const x of [-L * 0.45, 0, L * 0.45]) for (const s of [-1, 1]) kids.push({ type: 'candelabra', params: { scale: 0.7, lit: true }, x, y: F, z: s * 1.0 });
  // a candle in each niche
  for (const x of nicheXs(p)) for (const s of [-1, 1]) candle(x, F + 1.0, s * (W + 0.55), 0.22);
  // gothic lancets of stained glass in stone tracery, high in the side walls between the niches (models/window.js)
  if (p.windows) {
    const TS = 1.2;
    for (const x of [-L * 0.62, (nicheXs(p)[0] ?? 0) + 2.3]) for (const s of [-1, 1]) kids.push({ type: 'window', params: { width: 0.9, height: 2.4, shape: 'lancet', glass: 'stained', frame: 'stone', frameWidth: 0.1, inlets: 'grid', cols: 2, rows: 3, wall: TS + 0.3 }, x, y: F + 2.3, z: s * (W + TS / 2), rotation: s > 0 ? 0 : 180 });
  }
  // braziers inside the great door (its file's points heater)
  if (p.braziers) for (const P of buildingPoints(templeFileFor(p) ?? 'buildings/temple', 'heater')) kids.push({ type: 'brazier', params: { height: 0.95, radius: 0.3 }, x: P.position[0], y: P.position[1], z: P.position[2] });
  // spider webs: tangles in the hall's upper corners, orb webs across the back doorway and the slits
  if (p.cobwebs) {
    let seed = 3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kids.push({ type: 'spiderWeb', params: { kind: 'tangle', radius: 0.4, radials: 14, facing: Math.round((Math.atan2(-sz, -sx) * 180) / Math.PI), seed: seed++ }, x: sx * (L - 0.3), y: H - 0.25, z: sz * (W - 0.3) }); // (in from the walls: each object is snapped to the grid on its own)
    kids.push({ type: 'spiderWeb', params: { kind: 'orb', radius: 0.42, radials: 20, turns: 24, facing: 0, seed: seed++ }, x: L + T / 2, y: F + 1.75, z: W * 0.45 + 0.5 });
    if (p.slits) for (const z of [-1.4, 0, 1.4]) kids.push({ type: 'spiderWeb', params: { kind: 'orb', radius: 0.17, radials: 14, turns: 12, facing: 0, seed: seed++ }, x: L + T / 2, y: H - 1.7, z });
  }
  return { type: 'temple', params, ...at, children: kids };
}

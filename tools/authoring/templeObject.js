/**
 * The temple's things as objects of their own (FEAT-200; the temple itself is its model file,
 * public/library/library/models/temple.jsonon, WP-MODELFILES3): templeObject lays its candles, candelabras, braziers, windows and
 * spider webs in its frame by its sizes (a scene's temple object holds them as its children; the scenes keep what it
 * made). TEMPLE_FILES and templeFileFor are the model file's (its shape.pick: the temples' files and their sizes),
 * tools/authoring/makeBuildingFiles.mjs makes the files from them.
 *
 * Code for a reason (docs/plans/history/code-to-files.md): it is an authoring helper, its counts and spacings worked
 * out from the hall's sizes (niches, nave stands, webs round the openings); stage 8 moves it to tools/authoring.
 */
import { modelDef } from '../../src/files/modelFiles.js';
import { buildingPoints } from '../../src/models/buildingFile.js';

/** The temple's parameters' defaults (its model file's). */
const DEF = () => Object.fromEntries(Object.entries(modelDef('temple')?.params ?? {}).map(([k, v]) => [k, v.value]));

/** The temples' files (its model file's shape.pick): the hall's sizes, the voxel size it is made for and its name, the parameters' defaults filling the rest. */
export const TEMPLE_FILES = Object.fromEntries(Object.entries(modelDef('temple')?.shape?.pick?.table ?? {}).map(([id, q]) => [id, { ...DEF(), ...q }]));

/** The file whose hall is the size p asks (p.file if it names one), or null. */
export function templeFileFor(p) {
  if (p.file) return p.file;
  const P = modelDef('temple')?.shape?.pick;
  const q = { ...DEF(), ...p };
  return Object.keys(TEMPLE_FILES).find((id) => (P?.match ?? []).every((k) => TEMPLE_FILES[id][k] === q[k])) ?? null;
}

/** The x of the niches down each side wall. */
function nicheXs(p) {
  const L = p.length / 2;
  const out = [];
  for (let k = 0; k < p.niches; k++) out.push(-L + (2 * L * (k + 1)) / (p.niches + 1) + 1.1);
  return out;
}

/**
 * The temple as a scene object: its shell (this model) and what is in it as objects of their own,
 * its children (models/composite.js), each placed in the temple's frame: candles (library/models/candle.json)
 * on the altar and in the niches, candelabras (library/models/candelabra.json) either side of the altar and
 * down the nave, braziers (library/models/brazier.json) inside the great door, spider webs
 * (library/models/spiderWeb.json) in the upper corners and across the openings at the back.
 *   templeObject({ length: 14 }, { x, z, y: 'auto', rotation })
 */
export function templeObject(params = {}, at = {}) {
  const p = { ...DEF(), ...params };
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
  // gothic lancets of stained glass in stone tracery, high in the side walls between the niches (library/models/window.json)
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

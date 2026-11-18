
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
 */
const TEMPLE_PARAMS = {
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

/** The temple's shell (its podium, walls, doors, columns, roof, altar): templeObject below fills it. */
export default {
  label: 'Temple (stone hall, great door; its candles, braziers, webs: templeObject)',
  params: TEMPLE_PARAMS,
  build(p, { h }) {
    const L = p.length / 2;
    const W = p.width / 2;
    const T = Math.max(0.6, 3 * h); // wall thickness (the side walls are thicker: niches)
    const TS = Math.max(1.2, 6 * h);
    const F = 0.6; // the hall's floor: the top of the podium
    const H = F + p.height;
    // (laid stone, not anchored: it stands on what is under it, so a blast can bring a column or a
    // wall down: sim/simulation.js checkSupport, masonry cannot hang; only the podium is fixed)
    const stone = { material: 'ashlar', color: [0.83, 0.79, 0.7], variation: 0.05 };
    const dark = { ...stone, color: [0.62, 0.58, 0.5] };
    const base = { ...dark, anchored: true };
    const oak = { material: 'oak', color: [0.33, 0.22, 0.13], density: 0.7 };
    const bronze = { material: 'brass', color: [0.55, 0.4, 0.2], anchored: true };
    const prims = [];
    const heaters = [];

    // the podium (with steps up to the portico) and the hall's floor
    const PX = 3.2; // the portico's depth in front of the great door
    prims.push({ shape: 'box', min: [-L - T - PX, 0, -W - TS - 0.4], max: [L + T + 0.4, F, W + TS + 0.4], ...base });
    for (let k = 0; k < 3; k++) prims.push({ shape: 'box', min: [-L - T - PX - 0.4 * (k + 1), 0, -W - 0.4], max: [-L - T - PX, F - 0.2 * (k + 1), W + 0.4], ...base });

    // the walls
    prims.push({ shape: 'box', min: [-L - T, F, -W - TS], max: [L + T, H, -W], ...stone }); // side
    prims.push({ shape: 'box', min: [-L - T, F, W], max: [L + T, H, W + TS], ...stone }); // side
    prims.push({ shape: 'box', min: [-L - T, F, -W], max: [-L, H, W], ...stone }); // front (the great door)
    prims.push({ shape: 'box', min: [L, F, -W], max: [L + T, H, W], ...stone }); // back
    // the roof: a slab, and a stepped gable over it along the hall
    prims.push({ shape: 'box', min: [-L - T - PX, H, -W - TS - 0.3], max: [L + T + 0.3, H + 0.6, W + TS + 0.3], ...dark });
    for (let k = 1; k <= 4; k++) {
      const inset = (W + TS) * (k / 5);
      prims.push({ shape: 'box', min: [-L - T - PX, H + 0.6 * k, -W - TS + inset], max: [L + T + 0.3, H + 0.6 * (k + 1), W + TS - inset], ...dark });
    }

    // the great door: a doorway through the front wall, and the two leaves in it (one door that opens as one)
    const dw = p.doorWidth / 2;
    prims.push({ shape: 'box', min: [-L - T - 0.01, F, -dw], max: [-L + 0.01, F + p.doorHeight, dw], mode: 'carve' });
    const leaf = Math.max(2 * h, 0.2);
    prims.push({ shape: 'box', min: [-L - T / 2 - leaf / 2, F, -dw], max: [-L - T / 2 + leaf / 2, F + p.doorHeight, dw], ...oak, door: 'great door', doorOpen: p.mainDoorOpen });
    // bronze studs on the leaves (drawn with them)
    for (const z of [-dw * 0.5, dw * 0.5]) prims.push({ shape: 'box', min: [-L - T / 2 - leaf / 2 - 0.02, F + p.doorHeight * 0.45, z - 0.15], max: [-L - T / 2 - leaf / 2, F + p.doorHeight * 0.55, z + 0.15], ...bronze, anchored: false, door: 'great door' });

    // the back door, and the slits high over the altar
    prims.push({ shape: 'box', min: [L - 0.01, F, W * 0.45], max: [L + T + 0.01, F + 2.2, W * 0.45 + 1.0], mode: 'carve' });
    prims.push({ shape: 'box', min: [L + T / 2 - leaf / 2, F, W * 0.45], max: [L + T / 2 + leaf / 2, F + 2.2, W * 0.45 + 1.0], ...oak, door: 'back door', doorOpen: p.backDoorOpen });
    if (p.slits)
      for (const z of [-1.4, 0, 1.4]) prims.push({ shape: 'box', min: [L - 0.01, H - 2.6, z - 0.2], max: [L + T + 0.01, H - 0.8, z + 0.2], mode: 'carve' });

    // the portico's columns, and the columns inside
    const column = (x, z, y0, y1, r) => {
      prims.push({ shape: 'cylinder', a: [x, y0, z], b: [x, y1, z], r, ...stone });
      prims.push({ shape: 'box', min: [x - r - 0.12, y1 - 0.25, z - r - 0.12], max: [x + r + 0.12, y1, z + r + 0.12], ...stone }); // capital
      prims.push({ shape: 'box', min: [x - r - 0.1, y0, z - r - 0.1], max: [x + r + 0.1, y0 + 0.2, z + r + 0.1], ...stone }); // base
    };
    const nP = 6;
    for (let k = 0; k < nP; k++) column(-L - T - PX + 0.6, -W + 0.4 + ((2 * W - 0.8) * k) / (nP - 1), F, H, 0.35);
    const rows = Math.max(2, Math.round(p.length / 3.5));
    for (let k = 0; k < rows; k++) {
      const x = -L + 2.2 + ((2 * L - 4.4) * k) / (rows - 1);
      for (const s of [-1, 1]) column(x, s * (W - 1.6), F, H, 0.3);
    }

    // the altar on a dais, a cloth on it (its candles, the stands, the braziers and the webs are
    // objects of their own: templeObject below puts them in as the temple's children)
    const ax = L - 2.2;
    prims.push({ shape: 'box', min: [ax - 1.6, F, -2.4], max: [L, F + 0.3, 2.4], ...stone });
    prims.push({ shape: 'box', min: [ax - 0.55, F + 0.3, -1.4], max: [ax + 0.55, F + 1.3, 1.4], ...stone });
    prims.push({ shape: 'box', min: [ax - 0.6, F + 1.3, -1.45], max: [ax + 0.6, F + 1.3 + h * 0.5, 1.45], material: 'fabric', color: [0.62, 0.12, 0.1], density: 0.2, anchored: true });
    // niches in the side walls (0.8 m deep, out of the draught), a candle in each (templeObject)
    for (const x of nicheXs(p))
      for (const s2 of [-1, 1]) {
        const inner = s2 * W;
        const back = s2 * (W + 0.8);
        prims.push({ shape: 'box', min: [x - 0.5, F + 1.0, Math.min(inner, back) - 0.01], max: [x + 0.5, F + 2.2, Math.max(inner, back) + 0.01], mode: 'carve' });
      }
    void oak;
    void bronze;
    return { prims, heaters };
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
  const T = 0.6, dw = p.doorWidth / 2;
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
  // braziers inside the great door
  if (p.braziers) for (const s of [-1, 1]) kids.push({ type: 'brazier', params: { height: 0.95, radius: 0.3 }, x: -L + 1.6, y: F, z: s * (dw + 0.9) });
  // spider webs: tangles in the hall's upper corners, orb webs across the back doorway and the slits
  if (p.cobwebs) {
    let seed = 3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kids.push({ type: 'spiderWeb', params: { kind: 'tangle', radius: 0.4, radials: 14, facing: Math.round((Math.atan2(-sz, -sx) * 180) / Math.PI), seed: seed++ }, x: sx * (L - 0.3), y: H - 0.25, z: sz * (W - 0.3) }); // (in from the walls: each object is snapped to the grid on its own)
    kids.push({ type: 'spiderWeb', params: { kind: 'orb', radius: 0.42, radials: 20, turns: 24, facing: 0, seed: seed++ }, x: L + T / 2, y: F + 1.75, z: W * 0.45 + 0.5 });
    if (p.slits) for (const z of [-1.4, 0, 1.4]) kids.push({ type: 'spiderWeb', params: { kind: 'orb', radius: 0.17, radials: 14, turns: 12, facing: 0, seed: seed++ }, x: L + T / 2, y: H - 1.7, z });
  }
  return { type: 'temple', params, ...at, children: kids };
}

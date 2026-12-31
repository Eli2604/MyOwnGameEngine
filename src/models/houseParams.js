/**
 * A house's parameters and its file's id, three-free (models/houseGenerator.js the generator, which re-exports them; the
 * house model's generator, models/modelGenerators.js, is in the prebuild worker's graph, sim/prebuild.worker.js, where a bare 'three' has
 * no import map, scripts/serve.mjs).
 */
export const WALLS = { brick: 'brick', wood: 'wood', concrete: 'concrete' };
export const ROOFS = { tiles: 'tiles', 'wood shingles': 'shingles', metal: 'steel' };
export const ROOF_THICK = { tiles: 0.024, 'wood shingles': 0.012, metal: 0.0006 };
// window frames: wood (solid sections), uPVC (hollow plastic profiles: their solid share), aluminium (thin walls)
export const FRAMES = { wood: ['buildings/parts/frame-wood', 0.05], uPVC: ['buildings/parts/frame-upvc', 0.008], aluminium: ['buildings/parts/frame-aluminium', 0.003] };
// what closes the eaves: fascia boards along the roof edge and soffits under the overhang
export const EAVES = { wood: ['wood', 0.022], uPVC: ['plastic', 0.004] };
export const GUTTERS = { uPVC: ['plastic', 0.0025, [0.3, 0.3, 0.32]], metal: ['steel', 0.0007, [0.6, 0.6, 0.62]] };

export const HOUSE_PARAMS = {
  width: { value: 6, min: 3, max: 14, step: 0.1, label: 'Width X (m)' },
  depth: { value: 5, min: 3, max: 12, step: 0.1, label: 'Depth Z (m)' },
  storeys: { value: 1, min: 1, max: 3, step: 1, label: 'Storeys' },
  wallHeight: { value: 2.6, min: 2.2, max: 4, step: 0.1, label: 'Storey height (m)' },
  wallThickness: { value: 0.2, min: 0.05, max: 0.5, step: 0.01, label: 'Wall thickness (m)' },
  wallMaterial: { value: 'brick', options: Object.keys(WALLS), label: 'Walls' },
  roofMaterial: { value: 'tiles', options: Object.keys(ROOFS), label: 'Roof covering' },
  roofPitch: { value: 35, min: 10, max: 55, step: 1, label: 'Roof pitch (°)' },
  eaves: { value: 'wood', options: [...Object.keys(EAVES), 'open'], label: 'Fascia and soffits' },
  gutter: { value: 'uPVC', options: [...Object.keys(GUTTERS), 'none'], label: 'Gutter' },
  windowsPerSide: { value: 2, min: 0, max: 5, step: 1, label: 'Windows per long side' },
  windowWidth: { value: 1.0, min: 0.5, max: 2.5, step: 0.1, label: 'Window width (m)' },
  windowFrame: { value: 'wood', options: Object.keys(FRAMES), label: 'Window frames' },
  furnished: { value: true, label: 'Furnished' },
  curtains: { value: true, label: 'Curtains at the windows' },
  doorOpen: { value: false, label: 'Front door open' },
  backDoor: { value: false, label: 'Back door (wood, at -z)' },
  chimney: { value: true, label: 'Chimney' },
};

/** The parameters with their defaults (a number clamped to its range, an option one of its list). */
export function houseParams(p = {}) {
  const out = {};
  for (const [k, s] of Object.entries(HOUSE_PARAMS)) {
    let v = p[k] ?? s.value;
    if (s.options) v = s.options.includes(v) ? v : s.value;
    else if (typeof s.value === 'boolean') v = !!v;
    else v = Math.min(s.max, Math.max(s.min, Number.isFinite(+v) ? +v : s.value));
    out[k] = v;
  }
  out.storeys = Math.round(out.storeys);
  out.windowsPerSide = Math.round(out.windowsPerSide);
  return out;
}

/** The parameters that are not the defaults, in their order. */
export const ownParams = (p) => Object.fromEntries(Object.entries(houseParams(p)).filter(([k, v]) => v !== HOUSE_PARAMS[k].value));

/** A file's id from its parameters: the same parameters, the same file (one file a house, however many place it). */
export function houseFileId(p = {}) {
  const own = JSON.stringify(ownParams(p));
  if (own === '{}') return 'buildings/houses/house';
  let h = 2166136261;
  for (let i = 0; i < own.length; i++) h = Math.imul(h ^ own.charCodeAt(i), 16777619) >>> 0;
  return `buildings/houses/house-${h.toString(16).padStart(8, '0')}`;
}

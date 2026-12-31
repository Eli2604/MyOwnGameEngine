/**
 * The material library (PLAN3 FT): materials of the user's (or the assistant's) own, kept by name: a look kind of
 * render/materials.js (how light falls on it: wood, steel, brick…), its colour, roughness and metal, a procedural
 * pattern of render/pbr.js (its texture: planks, ashlar, cobbles…, baked on the GPU, no image files) at a scale, and
 * the detail maps laid over it (dirt, wear, moss, how deep its relief reads). Plain data, kept in the browser
 * (localStorage fireSim.materialLibrary) and with the scene files that use it.
 *
 * What takes one (editor/assistantAuthoring.js assignMaterial): an object's material parameter (the option nearest
 * its kind) and colour; a garment (the cloth nearest it, its colour, a print for its pattern); the terrain (painted
 * with the surface nearest it). buildMaterial(def) makes its three.js material (the swatch, a preview).
 */

/** render/materials.js MATERIAL_KIND_NAMES and render/pbr.js PBR_NAMES (test/assistantScripts.test.js checks them). */
export const LOOK_KINDS = ['wood', 'woodDark', 'woodPale', 'varnish', 'steel', 'iron', 'gunmetal', 'rust', 'brass', 'bronze', 'copper', 'gold', 'silver', 'pewter', 'aluminium', 'chrome', 'stone', 'rock', 'brick', 'concrete', 'plaster', 'terracotta', 'ceramic', 'glass', 'mirror', 'plastic', 'plasticMatte', 'rubber', 'paint', 'carPaint', 'screen', 'fabric', 'canvas', 'leather', 'rope', 'straw', 'paper', 'bone', 'organic', 'foliage', 'soot'];
export const PATTERNS = ['none', 'stoneAshlar', 'stoneRubble', 'brick', 'plaster', 'timberPlanks', 'timberBeam', 'bark', 'soil', 'grass', 'sand', 'wetSand', 'gravel', 'cobbles', 'moss', 'thatch', 'roofTiles', 'shingles', 'iron', 'steel', 'glass', 'cloth', 'rock', 'concrete', 'waterEdge', 'char', 'ash', 'clay', 'rope', 'net', 'leather', 'burlap', 'straw', 'wroughtIron', 'algae', 'leafLitter', 'needleLitter', 'barkPine', 'asphalt', 'paving', 'nonSkid', 'paintedSteel', 'floorTiles'];
export const DETAIL_MAPS = ['dirt', 'wear', 'moss', 'relief'];
const KEY = 'fireSim.materialLibrary';

const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '')) ? String(v).toLowerCase() : d);

/** A material cleaned (null: not one). */
export function normalizeLibMaterial(m) {
  if (!m || typeof m !== 'object' || !String(m.name ?? '').trim()) return null;
  const kind = LOOK_KINDS.includes(m.kind) ? m.kind : 'paint';
  const detail = {};
  for (const k of DETAIL_MAPS) {
    const v = num(m.detail?.[k], 0, k === 'relief' ? 2 : 1, null);
    if (v !== null && v !== (k === 'relief' ? 1 : 0)) detail[k] = Math.round(v * 100) / 100;
  }
  return {
    name: String(m.name).trim().slice(0, 40),
    kind,
    color: hex(m.color, '#9a9a9a'),
    ...(m.color2 ? { color2: hex(m.color2, '#222222') } : {}),
    rough: Math.round(num(m.rough, 0, 1, 0.6) * 100) / 100,
    metal: Math.round(num(m.metal, 0, 1, /steel|iron|metal|chrome|gold|silver|brass|bronze|copper|pewter|aluminium|gunmetal/.test(kind) ? 1 : 0) * 100) / 100,
    pattern: PATTERNS.includes(m.pattern) ? m.pattern : 'none',
    scale: Math.round(num(m.scale, 0.05, 20, 1) * 100) / 100,
    ...(Object.keys(detail).length ? { detail } : {}),
    ...(m.notes ? { notes: String(m.notes).slice(0, 200) } : {}),
  };
}
export function loadMaterialLibrary(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.map(normalizeLibMaterial).filter(Boolean) : [];
  } catch {
    return [];
  }
}
export function saveMaterialLibrary(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify((list ?? []).map(normalizeLibMaterial).filter(Boolean)));
  } catch {
    /* (full, or no storage) */
  }
}
export const libMaterialNamed = (lib, name) => lib.find((m) => m.name === name) ?? lib.find((m) => m.name.toLowerCase() === String(name ?? '').toLowerCase()) ?? null;

/** Families of look kinds and patterns, to find the nearest of what a target offers. */
const FAMILY = {
  wood: ['wood', 'woodDark', 'woodPale', 'varnish', 'timberPlanks', 'timberBeam', 'bark', 'barkPine', 'shingles'],
  metal: ['steel', 'iron', 'gunmetal', 'rust', 'brass', 'bronze', 'copper', 'gold', 'silver', 'pewter', 'aluminium', 'chrome', 'wroughtIron', 'paintedSteel', 'metal'],
  brick: ['brick', 'terracotta', 'roofTiles', 'clay', 'tiles'],
  stone: ['stone', 'rock', 'stoneAshlar', 'stoneRubble', 'cobbles', 'paving', 'gravel', 'marble'],
  concrete: ['concrete', 'plaster', 'asphalt', 'nonSkid', 'cement', 'ceramic', 'floorTiles'],
  glass: ['glass', 'mirror', 'screen'],
  cloth: ['fabric', 'canvas', 'cloth', 'burlap', 'rope', 'net', 'straw', 'thatch', 'paper'],
  leather: ['leather', 'rubber', 'bone'],
  ground: ['soil', 'grass', 'sand', 'wetSand', 'moss', 'leafLitter', 'needleLitter', 'algae', 'organic', 'foliage', 'char', 'ash', 'soot', 'waterEdge'],
  plastic: ['plastic', 'plasticMatte', 'paint', 'carPaint'],
};
const familyOf = (k) => Object.keys(FAMILY).find((f) => FAMILY[f].includes(k) || f === k) ?? null;
/** The option of a list nearest a library material (its pattern, its kind, their family). null: none near. */
export function nearestOption(m, options) {
  const opts = options ?? [];
  for (const k of [m.pattern, m.kind]) if (k && opts.includes(k)) return k;
  for (const k of [m.pattern !== 'none' ? m.pattern : null, m.kind]) {
    const f = k && familyOf(k);
    if (!f) continue;
    const hit = opts.find((o) => o === f || familyOf(o) === f || o.toLowerCase().includes(f));
    if (hit) return hit;
  }
  return null;
}
/** The cloth (sim/clothPattern.js CLOTH_MATERIALS) and print nearest a library material, for a garment. */
export function garmentOf(m) {
  const byKind = { leather: 'leather', rubber: 'nylon', canvas: 'canvas', fabric: 'cotton', rope: 'canvas', straw: 'canvas', plastic: 'nylon', plasticMatte: 'nylon', carPaint: 'nylon', paint: 'cotton' };
  const byPattern = { cloth: 'cotton', burlap: 'canvas', leather: 'leather', net: 'nylon', rope: 'canvas' };
  const mat = byPattern[m.pattern] ?? byKind[m.kind] ?? (m.rough < 0.35 ? 'silk' : 'cotton');
  const print = { floorTiles: 'check', paving: 'check', roofTiles: 'check', net: 'cross', burlap: 'herringbone', timberPlanks: 'stripes' }[m.pattern] ?? 'plain';
  return { mat, print, col: m.color, ...(m.color2 ? { col2: m.color2 } : {}) };
}
/** The terrain's surface (world/gen/terrain/terrain.js SURFACE_KEYS) nearest a library material. */
export function surfaceOf(m, surfaces) {
  const map = { grass: 'grass', moss: 'grass', leafLitter: 'soil', needleLitter: 'soil', soil: 'soil', clay: 'mud', sand: 'sand', wetSand: 'beach', gravel: 'gravel', cobbles: 'paving', paving: 'paving', stoneAshlar: 'paving', asphalt: 'paving', rock: 'rock', stoneRubble: 'rock', ash: 'ash', char: 'volcanic', waterEdge: 'water', algae: 'seagrass' };
  const byKind = { rock: 'rock', stone: 'rock', concrete: 'paving', brick: 'paving', foliage: 'grass', organic: 'soil', soot: 'ash' };
  const s = map[m.pattern] ?? byKind[m.kind] ?? null;
  return s && (!surfaces || surfaces.includes(s)) ? s : null;
}

/** Its three.js material (in the page): the pattern's PBR textures when it has one, else the look kind's. */
export async function buildMaterial(def) {
  const m = normalizeLibMaterial(def);
  if (!m) return null;
  const d = m.detail ?? {};
  if (m.pattern !== 'none') {
    const { material } = await import('./pbr.js');
    return material(m.pattern, { color: m.color, scale: m.scale, roughness: m.rough, metalness: m.metal, normalScale: d.relief ?? 1, dirt: d.dirt ?? 0, moss: d.moss ?? 0 });
  }
  const { mat } = await import('./materials.js');
  return mat(m.kind, { color: m.color, rough: m.rough, metal: m.metal, dirt: d.dirt ?? 0, wear: d.wear ?? 0 });
}

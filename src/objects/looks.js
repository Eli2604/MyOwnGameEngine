/**
 * The looks of an object's regions (PLAN3 FZ): what a region shows (a look: render/materialLibrary.js's
 * shape of a material: its look kind, colour, roughness, metal, pattern and scale, dirt and wear), kept
 * apart from what it is made of in the simulation (its sim material: what burns, breaks, conducts).
 * A region without a look of its own shows its sim material's kind in its colour.
 *
 *   LOOK_CATEGORIES                      the browser's headings
 *   lookCatalog(library?)                every look offered: the built-in ones, the material library's
 *                                        (localStorage), one plain one per sim material; each with its
 *                                        category and the sim material it goes with
 *   simForLook(look, was)                the sim material a look goes with (was: the region's, kept
 *                                        where the look says nothing of it)
 *   regionLook(region)                   the look a region shows (its own, else its sim material's)
 *   lookMaterial(look, { color, map, vertexColors, side, textured })  its three.js material
 *                                        (render/materials.js matUnique, or the PBR library's pattern)
 *   searchLooks(list, query, category)   the browser's filter
 */
import * as THREE from 'three';
import { normalizeLibMaterial, loadMaterialLibrary, PATTERNS } from '../render/materialLibrary.js';
import { PART_MATERIALS } from '../models/modelLibrary.js';

export const LOOK_CATEGORIES = { all: 'All', wood: 'Wood', metal: 'Metal', stone: 'Stone & brick', fabric: 'Fabric & leather', glass: 'Glass & ceramic', plastic: 'Plastic & paint', organic: 'Organic', yours: 'Your library', sim: 'Plain (sim materials)' };

/** The look kind each sim material shows by itself. */
export const SIM_KIND = { wood: 'wood', oak: 'woodDark', pine: 'woodPale', plastic: 'plastic', rubber: 'rubber', foam: 'plasticMatte', fabric: 'fabric', cotton: 'fabric', polyester: 'fabric', paper: 'paper', wax: 'organic', steel: 'steel', aluminium: 'aluminium', copper: 'copper', brass: 'brass', glass: 'glass', ceramic: 'ceramic', stone: 'stone', sandstone: 'stone', concrete: 'concrete', brick: 'brick', plaster: 'plaster' };
/** The colour each sim material shows by itself (a plain look's). */
const SIM_COLOR = { wood: '#8a6a48', oak: '#5a3e26', pine: '#c4a578', plastic: '#8a8a8a', rubber: '#1e1e1e', foam: '#d8d2c0', fabric: '#8a7d6a', cotton: '#e6e0d0', polyester: '#5a6a8a', paper: '#e8e4d8', wax: '#e8d8a8', steel: '#9fa3a8', aluminium: '#d8dadc', copper: '#d9967a', brass: '#d8b86a', glass: '#d8e6ea', ceramic: '#e8e4dc', stone: '#9a948a', sandstone: '#c8ae84', concrete: '#9a9890', brick: '#8c4a36', plaster: '#d8d2c4' };

const L = (name, category, sim, def) => ({ ...normalizeLibMaterial({ name, ...def }), category, sim });
/** The built-in looks (no image files: render/pbr.js's patterns, render/materials.js's kinds). */
export const BUILTIN_LOOKS = [
  L('Oak planks', 'wood', 'oak', { kind: 'woodDark', pattern: 'timberPlanks', color: '#8a6440', rough: 0.7 }),
  L('Pine planks', 'wood', 'pine', { kind: 'woodPale', pattern: 'timberPlanks', color: '#d2b080', rough: 0.7 }),
  L('Old beam', 'wood', 'oak', { kind: 'woodDark', pattern: 'timberBeam', color: '#6a4a30', rough: 0.8, detail: { dirt: 0.3 } }),
  L('Varnished wood', 'wood', 'wood', { kind: 'varnish', color: '#7a4a26', rough: 0.3 }),
  L('Bark', 'wood', 'wood', { kind: 'wood', pattern: 'bark', color: '#6a5440', rough: 0.9 }),
  L('Shingles', 'wood', 'wood', { kind: 'wood', pattern: 'shingles', color: '#7a6248', rough: 0.85 }),
  L('Brushed steel', 'metal', 'steel', { kind: 'steel', pattern: 'steel', color: '#a8acb0', rough: 0.35, metal: 1 }),
  L('Painted steel', 'metal', 'steel', { kind: 'paint', pattern: 'paintedSteel', color: '#3a5a7a', rough: 0.45, metal: 0, detail: { wear: 0.3 } }),
  L('Rusty iron', 'metal', 'steel', { kind: 'rust', pattern: 'iron', color: '#7a4428', rough: 0.85, metal: 0.2 }),
  L('Wrought iron', 'metal', 'steel', { kind: 'iron', pattern: 'wroughtIron', color: '#3c3c3e', rough: 0.6, metal: 0.55 }),
  L('Brass', 'metal', 'brass', { kind: 'brass', color: '#d8b86a', rough: 0.3, metal: 1 }),
  L('Copper', 'metal', 'copper', { kind: 'copper', color: '#e09a7c', rough: 0.3, metal: 1 }),
  L('Gold', 'metal', 'brass', { kind: 'gold', color: '#ffcc6a', rough: 0.22, metal: 1 }),
  L('Aluminium', 'metal', 'aluminium', { kind: 'aluminium', color: '#e0e2e4', rough: 0.38, metal: 1 }),
  L('Chrome', 'metal', 'steel', { kind: 'chrome', color: '#cccfd2', rough: 0.07, metal: 1 }),
  L('Ashlar stone', 'stone', 'stone', { kind: 'stone', pattern: 'stoneAshlar', color: '#a49c8e', rough: 0.86 }),
  L('Rubble stone', 'stone', 'stone', { kind: 'stone', pattern: 'stoneRubble', color: '#8e877c', rough: 0.9 }),
  L('Rock', 'stone', 'stone', { kind: 'rock', pattern: 'rock', color: '#7a756c', rough: 0.9 }),
  L('Cobbles', 'stone', 'stone', { kind: 'stone', pattern: 'cobbles', color: '#86807a', rough: 0.85 }),
  L('Red brick', 'stone', 'brick', { kind: 'brick', pattern: 'brick', color: '#8c4a36', rough: 0.88 }),
  L('Roof tiles', 'stone', 'ceramic', { kind: 'terracotta', pattern: 'roofTiles', color: '#a8583a', rough: 0.8 }),
  L('Concrete', 'stone', 'concrete', { kind: 'concrete', pattern: 'concrete', color: '#9a9890', rough: 0.9 }),
  L('Plaster', 'stone', 'plaster', { kind: 'plaster', pattern: 'plaster', color: '#d8d2c4', rough: 0.9 }),
  L('Floor tiles', 'stone', 'ceramic', { kind: 'ceramic', pattern: 'floorTiles', color: '#d8d4cc', rough: 0.3 }),
  L('Sandstone', 'stone', 'sandstone', { kind: 'stone', color: '#c8ae84', rough: 0.88 }),
  L('Linen', 'fabric', 'cotton', { kind: 'fabric', pattern: 'cloth', color: '#e2dccb', rough: 0.95 }),
  L('Burlap', 'fabric', 'fabric', { kind: 'canvas', pattern: 'burlap', color: '#a88e64', rough: 0.95 }),
  L('Canvas', 'fabric', 'cotton', { kind: 'canvas', color: '#bfb08c', rough: 0.92 }),
  L('Leather', 'fabric', 'fabric', { kind: 'leather', pattern: 'leather', color: '#5a3420', rough: 0.55 }),
  L('Rope', 'fabric', 'fabric', { kind: 'rope', pattern: 'rope', color: '#a08a5e', rough: 0.92 }),
  L('Glass', 'glass', 'glass', { kind: 'glass', color: '#d8e6ea', rough: 0.04 }),
  L('Mirror', 'glass', 'glass', { kind: 'mirror', color: '#e4e8ea', rough: 0.03, metal: 1 }),
  L('White ceramic', 'glass', 'ceramic', { kind: 'ceramic', color: '#ece8e0', rough: 0.14 }),
  L('Terracotta', 'glass', 'ceramic', { kind: 'terracotta', pattern: 'clay', color: '#a8603e', rough: 0.8 }),
  L('Red plastic', 'plastic', 'plastic', { kind: 'plastic', color: '#b03028', rough: 0.4 }),
  L('Matte plastic', 'plastic', 'plastic', { kind: 'plasticMatte', color: '#4a5058', rough: 0.72 }),
  L('Car paint', 'plastic', 'steel', { kind: 'carPaint', color: '#2a5a9a', rough: 0.38 }),
  L('Rubber', 'plastic', 'rubber', { kind: 'rubber', color: '#1e1e1e', rough: 0.88 }),
  L('Worn paint', 'plastic', 'wood', { kind: 'paint', color: '#4a7a5a', rough: 0.5, detail: { wear: 0.5, dirt: 0.2 } }),
  L('Thatch', 'organic', 'fabric', { kind: 'straw', pattern: 'thatch', color: '#b89a5a', rough: 0.9 }),
  L('Straw', 'organic', 'fabric', { kind: 'straw', pattern: 'straw', color: '#c8a860', rough: 0.9 }),
  L('Moss', 'organic', 'fabric', { kind: 'foliage', pattern: 'moss', color: '#4a6a2a', rough: 0.9 }),
  L('Bone', 'organic', 'ceramic', { kind: 'bone', color: '#d2c6a4', rough: 0.55 }),
  L('Wax', 'organic', 'wax', { kind: 'organic', color: '#e8d8a8', rough: 0.5 }),
  L('Paper', 'organic', 'paper', { kind: 'paper', color: '#e8e4d8', rough: 0.9 }),
  L('Charred', 'organic', 'wood', { kind: 'soot', pattern: 'char', color: '#2a2420', rough: 0.95 }),
];

/** A plain look of a sim material (its own kind and colour; no pattern). */
export const simLook = (sim, color = null) => ({ ...normalizeLibMaterial({ name: sim, kind: SIM_KIND[sim] ?? 'paint', color: color ?? SIM_COLOR[sim] ?? '#9a9a9a' }), category: 'sim', sim, plain: true });

const CAT_OF_KIND = { wood: 'wood', woodDark: 'wood', woodPale: 'wood', varnish: 'wood', steel: 'metal', iron: 'metal', gunmetal: 'metal', rust: 'metal', brass: 'metal', bronze: 'metal', copper: 'metal', gold: 'metal', silver: 'metal', pewter: 'metal', aluminium: 'metal', chrome: 'metal', stone: 'stone', rock: 'stone', brick: 'stone', concrete: 'stone', plaster: 'stone', terracotta: 'glass', ceramic: 'glass', glass: 'glass', mirror: 'glass', plastic: 'plastic', plasticMatte: 'plastic', rubber: 'plastic', paint: 'plastic', carPaint: 'plastic', screen: 'plastic', fabric: 'fabric', canvas: 'fabric', leather: 'fabric', rope: 'fabric', straw: 'organic', paper: 'organic', bone: 'organic', organic: 'organic', foliage: 'organic', soot: 'organic' };
/** The sim material a look kind goes with. */
const SIM_OF_KIND = { wood: 'wood', woodDark: 'oak', woodPale: 'pine', varnish: 'wood', steel: 'steel', iron: 'steel', gunmetal: 'steel', rust: 'steel', brass: 'brass', bronze: 'brass', copper: 'copper', gold: 'brass', silver: 'steel', pewter: 'steel', aluminium: 'aluminium', chrome: 'steel', stone: 'stone', rock: 'stone', brick: 'brick', concrete: 'concrete', plaster: 'plaster', terracotta: 'ceramic', ceramic: 'ceramic', glass: 'glass', mirror: 'glass', plastic: 'plastic', plasticMatte: 'plastic', rubber: 'rubber', fabric: 'fabric', canvas: 'cotton', leather: 'fabric', rope: 'fabric', straw: 'fabric', paper: 'paper', organic: 'wax' };

/** The sim material a look goes with (its own `sim`, else by its kind; was: kept where the look says nothing of it: paint, a screen). */
export function simForLook(look, was = 'wood') {
  const s = look?.sim ?? SIM_OF_KIND[look?.kind];
  return s && PART_MATERIALS.includes(s) ? s : was;
}

/** Every look offered: the built-in ones, the material library's (the user's), one plain one per sim material. */
export function lookCatalog(library = loadMaterialLibrary()) {
  const yours = (library ?? []).map((m) => ({ ...m, category: 'yours', sim: simForLook(m, null) ?? undefined }));
  return [...BUILTIN_LOOKS, ...yours, ...PART_MATERIALS.map((s) => simLook(s))];
}
/** The browser's filter: every word of the query in its name, kind, pattern or sim material; a category (or all). */
export function searchLooks(list, query = '', category = 'all') {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((l) => {
    if (category !== 'all' && category !== l.category && !(category === CAT_OF_KIND[l.kind] && l.category !== 'sim' && l.category !== 'yours')) return false;
    const hay = `${l.name} ${l.kind} ${l.pattern} ${l.sim ?? ''} ${LOOK_CATEGORIES[l.category] ?? ''} ${LOOK_CATEGORIES[CAT_OF_KIND[l.kind]] ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
/** The look a region shows: its own, else its sim material's kind in its colour. */
export function regionLook(r) {
  if (r?.look) return normalizeLibMaterial(r.look) ?? simLook(r.material, r.color);
  return simLook(r?.material ?? 'wood', r?.color);
}
/** A look kept on a region (normalized; null: none). */
export const keepLook = (look) => {
  const n = normalizeLibMaterial(look);
  return n ? { ...n, ...(look.category ? { category: look.category } : {}) } : null;
};
/** A short key of a look (the thumbnails' cache). */
export const lookKey = (l) => JSON.stringify([l.kind, l.color, l.rough, l.metal, l.pattern, l.scale, l.detail ?? null]);

/**
 * Its three.js material: the PBR library's pattern when it has one and `textured` (in the object's own
 * metres, as it is scaled: render/pbr.js 'scaled'), else render/materials.js's kind (one of its own:
 * matUnique). opts: color (the region's own colour over the look's: a tint), map (a texture: an imported
 * model's), vertexColors, side, textured, context (render/pbr.js pbrContext: drawn by another renderer, the
 * Objects' stage, with its own copies of the patterns' textures: PLAN3 GE).
 */
export async function lookMaterial(look, opts = {}) {
  const l = normalizeLibMaterial(look) ?? simLook('wood');
  const d = l.detail ?? {};
  const side = opts.side;
  if (opts.textured !== false && l.pattern && l.pattern !== 'none' && PATTERNS.includes(l.pattern) && !opts.map && !opts.vertexColors) {
    const { material, PBR_LAYERS, PBR } = await import('../render/pbr.js');
    // (the colour over the pattern's own mean: a tint, as render/materials.js makes one)
    const base = PBR_LAYERS[PBR[l.pattern]].base;
    const hex = String(opts.color ?? l.color).replace('#', '');
    const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    const tint = [0, 1, 2].map((k) => Math.min(3, lin(parseInt(hex.slice(k * 2, k * 2 + 2), 16) / 255) / Math.max(1e-3, lin(base[k]))));
    const o = { color: new THREE.Color(tint[0], tint[1], tint[2]), scale: l.scale, roughness: l.rough, metalness: l.metal, normalScale: d.relief ?? 1, dirt: d.dirt ?? 0, moss: d.moss ?? 0, decal: 0, space: 'scaled', ...(side != null ? { side } : {}), ...(opts.context ? { context: opts.context } : {}) };
    const m = material(l.pattern, o);
    // (a clone keeps the pattern: three's own clone drops the shader's patch; render/statue.js clones it)
    m.clone = () => material(l.pattern, o);
    m.userData.look = l.name;
    return m;
  }
  const { matUnique } = await import('../render/materials.js');
  const m = matUnique(l.kind, { color: opts.map || opts.vertexColors ? opts.tint ?? '#ffffff' : opts.color ?? l.color, rough: l.rough, metal: l.metal, dirt: d.dirt ?? 0, wear: d.wear ?? 0, ...(opts.textured === false || opts.context ? { maps: false } : {}), ...(opts.map ? { map: opts.map } : {}), ...(opts.vertexColors ? { vertexColors: true } : {}), ...(side != null ? { side } : {}) });
  m.userData.look = l.name;
  return m;
}

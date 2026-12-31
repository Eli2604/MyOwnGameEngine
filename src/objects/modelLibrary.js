/**
 * The model library (PLAN2 L): objects made from real 3D files (glTF / GLB, OBJ), as the object
 * editor set them up (editor/modelEditor.js): how big, which way up, where their pivot is, what
 * holds them up (a box, their convex hull, or their own voxels) and what each part is made of.
 *
 * An entry:
 *   { id, name, tags: [..], source: 'imported',
 *     files: [{ name, type, size }]     the original files (kept in the browser: objects/modelStore.js)
 *     main                              the one of them that is read (the .glb, .gltf or .obj)
 *     transform: { scale, height, up, rot: [qx, qy, qz], pivot }
 *                scale: a factor, or height: its real height in metres (then the scale follows);
 *                up: the file's up axis ('y', 'z', 'x', '-y', '-z', '-x'); rot: quarter turns
 *                about x, y, z after that; pivot: 'base' (its base's centre) or 'origin' (the file's)
 *     collision: { mode: 'box' | 'hull' | 'voxels', cell }  cell: the voxel size (m) of its shape
 *     parts: [{ name, color, material }]  every mesh part (a mesh, or a material of one; a designed one's look and
 *                                         material layers too: objects/looks.js, objects/materialLayers.js) and the
 *                                         sim material it is (what burns, breaks, conducts)
 *     kg                                  its weight, if known (else its parts are solid)
 *     shape: { min, max, cell, n: [nx, ny, nz], cells, hull, size }
 *            its solid as cells (base64 run lengths of part number + 1, 0: empty), its convex
 *            hull as planes [nx, ny, nz, d] (inside: n·p <= d), all in its own frame (metres, y
 *            up, the pivot at the origin), made from the mesh (models/meshTools.js)
 *     thumb                               a small picture (a data URL), rendered on import
 *     category                            its heading in the 📦 Objects picker (else by its source)
 *     design: { from, ... }               how a designed object began (objects/library.js: a
 *                                         primitive, a voxel block, a scan, a photo); its source then
 *                                         'designed', 'scan' or 'photo' (an imported file: 'imported')
 *     lod: { thresholds: [px, …], levels: [{ file, triangles, vertices }, …] }
 *                                         simpler mesh files and the screen sizes where they take over
 *                                         (objects/lod.js; the world renderer switches by screen size)
 *     rev                                 bumped when its mesh changes (the drawn meshes' cache)
 *     savedAt                             when it was saved to the project (objects/projectLibrary.js)
 *     rig                                 a skeleton fitted to it ({ kind: 'quadruped', species, bones, … }:
 *                                         objects/rigFit.js); wind: how it sways (objects/wind.js); a part's wind: 'trunk' | 'leaves'
 *   }
 *
 * The entries the world knows are registered here (registerEntries): library/models/imported.json builds an
 * object from its entry by id, synchronously, as every model builds. This file runs in node too.
 */
import { MATERIALS, MAT } from '../sim/materials.js';
import { normalizeWind } from './wind.js';
import { normalizeRig } from './rigFit.js';
import { normalizePhys, normalizeKind, normalizeHitZone } from './partPhysics.js';
import { normalizePieces } from './pieces.js';
import { normalizeMotion } from './motionMap.js';
import { normalizeLod } from './lod.js';
import { PART_MATERIAL_NAMES } from './partMaterials.js';
import { normalizeGarment } from './garmentTag.js';
import { normalizeObjectGroom } from './hairGroom.js';
import { normalizeObjectHead } from './headFace.js';
import { resolveObjectId } from './libraryIds.js';
import { normalizeCoatings } from './coatings.js';
import { isCoatColours } from '../files/creatureCoats.js';
import { normalizeObjectLines, normalizeObjectSails } from './objectLines.js';

export const LIBRARY_FORMAT = 'fireSim.modelLibrary';
export const LIBRARY_VERSION = 1;

/** The sim materials a part may be, with what they are (the object editor's choice). */
// (objects/partMaterials.js: the solids, the sim's vegetation and fine fuels, the roofs' coverings)
export const PART_MATERIALS = PART_MATERIAL_NAMES.filter((m) => MAT[m] != null);

export const COLLISION_MODES = { box: 'A box (its mesh drawn over it)', hull: 'Its convex hull', voxels: 'Voxelised from the mesh' };
export const UP_AXES = ['y', 'z', 'x', '-y', '-z', '-x'];

// part names that say what a part is made of (the first that matches)
// (furniture's oak and pine are cut, dried wood: 'wood'; the sim's oak and pine are the living trees')
const BY_NAME = [
  [/glass|window|windscreen|windshield|lens|bottle|pane|mirror/, 'glass'],
  [/alumin/, 'aluminium'],
  [/copper/, 'copper'],
  [/brass|bronze|gold/, 'brass'],
  [/steel|iron|metal|chrome|bolt|screw|nail|hinge|blade|wire|pipe|rim\b|barrel_metal|drum/, 'steel'],
  [/rubber|tyre|tire/, 'rubber'],
  // (the plants and fine fuels: a tree's foliage burns as leaves or needles, not as timber; sim/materials.js)
  [/needle|conifer|spruce|\bfir\b/, 'needles'],
  [/leaf|leaves|foliage|frond|petal|blossom|flower|moss|ivy|fern/, 'leaves'],
  [/grass|tussock|sedge|fescue|reed|\bhay\b|straw|thatch/, 'grass'],
  [/twig|kindling|brushwood/, 'twigs'],
  [/dead ?wood/, 'deadWood'],
  [/\bbark\b/, 'bark'],
  [/seaweed|wrack/, 'seaweed'],
  [/kelp/, 'kelp'],
  [/seagrass/, 'seagrass'],
  [/beeswax|honeycomb/, 'beeswax'],
  [/shingle/, 'shingles'],
  [/roof ?tiles?|pantile/, 'tiles'],
  [/ashlar/, 'ashlar'],
  [/marble/, 'marble'],
  [/\bfur\b|wool/, 'fabric'],
  [/\bskin|flesh|\bhide\b/, 'skin'], // (not 'body', 'leg', 'arm': a car's body, a table's legs)
  [/\bbone|skull|skeleton|rib\b/, 'bone'],
  [/foam|sponge|mattress/, 'foam'],
  [/cotton|towel|sheet|linen/, 'cotton'],
  [/fabric|cloth|cushion|curtain|sofa|couch|pillow|textile|upholst|carpet|rug/, 'fabric'],
  [/\bbooks?\b|bookshelf/, 'books'],
  [/\bpages?\b/, 'pages'],
  [/paper|cardboard|carton/, 'paper'],
  [/candle|wax/, 'wax'],
  [/wood|oak|pine|plank|timber|log\b|board|crate|walnut|birch|maple|bamboo/, 'wood'],
  [/plastic|pvc|vinyl|acrylic|nylon/, 'plastic'],
  [/sandstone/, 'sandstone'],
  [/granite|stone|rock|slate/, 'stone'],
  [/concrete|cement/, 'concrete'],
  [/brick/, 'brick'],
  [/plaster|stucco/, 'plaster'],
  [/ceramic|porcelain|tile|pottery|clay|vase|\bpot\b/, 'ceramic'],
];

/**
 * A guess at a part's material from its name (and its material's name) and colour: a name that
 * says it first, then a metallic finish (steel), then the colour (brown: wood; near black:
 * rubber; grey: stone; clear: glass; bright: plastic). color: '#rrggbb' or [r, g, b] (0..1).
 */
export function guessMaterial(name = '', color = null, { metalness = 0, opacity = 1 } = {}) {
  const n = String(name).toLowerCase().replace(/[_\-.\d]+/g, ' ');
  for (const [re, m] of BY_NAME) if (re.test(n)) return m;
  if (opacity < 0.7) return 'glass';
  if (metalness > 0.5) return 'steel';
  const c = typeof color === 'string' ? hexRgb(color) : color;
  if (!c) return 'wood';
  const [r, g, b] = c;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  const sat = hi > 0 ? (hi - lo) / hi : 0;
  if (hi < 0.12) return 'rubber';
  if (sat < 0.15) return hi > 0.85 ? 'ceramic' : 'stone';
  // brown / tan: red above green above blue, not too bright
  if (r >= g && g >= b && sat < 0.75 && hi < 0.9) return 'wood';
  return 'plastic';
}

export function hexRgb(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h));
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/* ---------------- entries ---------------- */

export function newId(name = 'model') {
  const slug = String(name).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'model';
  return `${slug}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * A building's layout table (models/buildingFile.js): the pieces stored once that it places, each
 * { id, at [x, y, z], rot [x, y, z] (radians), scale [x, y, z], part (the building's part it is) } (null: none);
 * or its rig layout (FEAT-206 R3, src/rig/rigLayout.js: { frames, points, boxes, spaces, tables, parts }; PLAN3 HI),
 * kept as it is (plain data).
 */
export function normalizeLayout(L) {
  if (L && typeof L === 'object' && !Array.isArray(L)) {
    const keys = ['frames', 'points', 'boxes', 'spaces', 'tables', 'parts'].filter((k) => L[k] != null);
    return keys.length ? JSON.parse(JSON.stringify(Object.fromEntries(keys.map((k) => [k, L[k]])))) : null;
  }
  if (!Array.isArray(L)) return null;
  const v3 = (a) => (Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(+x)) ? a.map((x) => Math.round(+x * 1e4) / 1e4) : null);
  const out = L.filter((x) => x && typeof x.id === 'string' && x.id).map((x) => {
    const rot = v3(x.rot), scale = v3(x.scale);
    return { id: x.id.slice(0, 160), at: v3(x.at) ?? [0, 0, 0], ...(rot && rot.some((v) => v) ? { rot } : {}), ...(scale && scale.some((v) => v !== 1) ? { scale } : {}), ...(typeof x.part === 'string' && x.part ? { part: x.part.slice(0, 80) } : {}) };
  });
  return out.length ? out : null;
}

/** An entry with every field there (the defaults for what it does not say). */
export function normalizeEntry(e = {}) {
  const t = e.transform ?? {};
  const c = e.collision ?? {};
  return {
    id: String(e.id || newId(e.name)),
    name: String(e.name || 'Model').slice(0, 60),
    tags: Array.isArray(e.tags) ? e.tags.map((s) => String(s).trim().toLowerCase()).filter(Boolean) : [],
    source: e.source ?? 'imported',
    created: e.created ?? Date.now(),
    files: Array.isArray(e.files) ? e.files.map((f) => ({ name: String(f.name), type: f.type ?? '', size: f.size ?? 0 })) : [],
    main: e.main ?? e.files?.[0]?.name ?? null,
    transform: {
      scale: Number.isFinite(t.scale) && t.scale > 0 ? t.scale : 1,
      height: Number.isFinite(t.height) && t.height > 0 ? t.height : null,
      up: UP_AXES.includes(t.up) ? t.up : 'y',
      rot: Array.isArray(t.rot) ? [0, 1, 2].map((k) => (((Math.round(t.rot[k] ?? 0) % 4) + 4) % 4)) : [0, 0, 0],
      pivot: t.pivot === 'origin' ? 'origin' : 'base',
    },
    collision: { mode: COLLISION_MODES[c.mode] ? c.mode : 'voxels', cell: Number.isFinite(c.cell) && c.cell > 0 ? c.cell : 0.05 },
    parts: Array.isArray(e.parts) ? e.parts.map((p) => ({ name: String(p.name ?? 'part'), color: p.color ?? '#999999', material: MAT[p.material] != null ? p.material : 'wood', ...(Array.isArray(p.tags) && p.tags.length ? { tags: [...new Set(p.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))] } : {}), ...(p.tris ? { tris: p.tris } : {}), ...(p.look && typeof p.look === 'object' && p.look.kind ? { look: p.look } : {}), ...(p.gen && typeof p.gen === 'object' && typeof p.gen.kind === 'string' ? { gen: JSON.parse(JSON.stringify(p.gen)) } : {}), ...(Array.isArray(p.layers) && p.layers.length ? { layers: p.layers } : {}), ...(Array.isArray(p.faces) && p.faces.length ? { faces: [...new Set(p.faces.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b) } : {}), ...(p.anim && typeof p.anim === 'object' && p.anim.file ? { anim: { file: String(p.anim.file).slice(0, 160), name: String(p.anim.name ?? 'anim.mp4').slice(0, 120), mime: String(p.anim.mime ?? 'video/mp4'), loop: p.anim.loop !== false, speed: Number.isFinite(+p.anim.speed) ? Math.max(0.05, Math.min(4, +p.anim.speed)) : 1 } } : {}), ...(p.tex && typeof p.tex === 'object' ? { tex: p.tex } : {}), ...(WIND_KINDS.includes(p.wind) ? { wind: p.wind } : {}), ...(normalizePhys(p.phys) ? { phys: normalizePhys(p.phys) } : {}), ...(p.when != null && (typeof p.when === 'string' || typeof p.when === 'object') ? { when: JSON.parse(JSON.stringify(p.when)) } : {}), ...(Array.isArray(p.tint) && p.tint.length === 3 && p.tint.every((v) => Number.isFinite(+v)) ? { tint: p.tint.map(Number) } : {}) })) : [],
    kg: Number.isFinite(e.kg) && e.kg > 0 ? e.kg : null,
    shape: e.shape ?? null,
    thumb: e.thumb ?? null,
    ...(e.category ? { category: String(e.category).slice(0, 40) } : {}),
    ...(typeof e.parentId === 'string' && e.parentId ? { parentId: e.parentId } : {}),
    ...(Array.isArray(e.children) ? { children: [...new Set(e.children.map((id) => String(id)).filter(Boolean))] } : {}),
    ...(e.design ? { design: e.design } : {}),
    // (an animal head built from its masses or its model: objects/animalHead.js, render/dogHead.js; FEAT-354)
    ...(e.animalHead && typeof e.animalHead === 'object' && !Array.isArray(e.animalHead) ? { animalHead: JSON.parse(JSON.stringify(e.animalHead)) } : {}),
    // (made by its design: what the picture page and the editors build it from, editor/designedThumb.js designedPlan)
    ...Object.fromEntries(['headPreset', 'teethSet', 'tongueSet', 'outfit', 'wheel'].filter((k) => e[k] != null && typeof e[k] === 'object').map((k) => [k, JSON.parse(JSON.stringify(e[k]))])),
    rev: Number.isFinite(e.rev) ? e.rev : 0,
    // (saved to the project: when; objects/projectLibrary.js)
    ...(typeof e.savedAt === 'string' ? { savedAt: e.savedAt } : {}),
    // (rigged: the skeleton fitted to it and how it moves; objects/rigFit.js)
    ...(normalizeRig(e.rig) ? { rig: normalizeRig(e.rig) } : {}),
    // (what it is: a plant, a vehicle…; its parts' roles and forces, objects/partPhysics.js)
    ...(normalizeKind(e.kind) ? { kind: e.kind } : {}),
    ...(normalizeLayout(e.layout) ? { layout: normalizeLayout(e.layout) } : {}),
    // (its parameters, set per placement (a village prop's count, lids, tint: library/models/villageProp.json; PLAN3 HN): { name: { value, min, max, step, options, label } })
    ...(e.params && typeof e.params === 'object' && !Array.isArray(e.params) ? { params: JSON.parse(JSON.stringify(e.params)) } : {}),
    // (written by a generator from its parameters: the house generator's, world/gen/building/houseGenerator.js; PLAN3 HI)
    ...(e.generator && typeof e.generator === 'object' && typeof e.generator.model === 'string' ? { generator: JSON.parse(JSON.stringify(e.generator)) } : {}),
    // (a building's floor plan, its rooms, doors, units and stair core: a city building's, world/gen/city/cityBuildingDesign.js; PLAN3 HI)
    ...(e.plan && typeof e.plan === 'object' && Array.isArray(e.plan.levels) ? { plan: JSON.parse(JSON.stringify(e.plan)) } : {}),
    // (an airport's layout in its frame: runways, taxiways, apron and stands; placed, an airport station: world/transport/routes/transitRoutes.js, WP-AIR2)
    ...(e.airport && typeof e.airport === 'object' && e.airport.custom && typeof e.airport.custom === 'object' ? { airport: JSON.parse(JSON.stringify(e.airport)) } : {}),
    // (a vessel's numbers: its length, beam, depth to its main deck, draught, bays and rows; the container ship, FEAT-269)
    ...(e.vessel && typeof e.vessel === 'object' && Number.isFinite(e.vessel.draft) ? { vessel: JSON.parse(JSON.stringify(e.vessel)) } : {}),
    // (a gangway's numbers: its length, width, deck, rails and swing, rigged from a ship's deck to the quay: sim/shipAfloat.js, FEAT-269)
    ...(e.gangway && typeof e.gangway === 'object' && Number.isFinite(e.gangway.length) ? { gangway: JSON.parse(JSON.stringify(e.gangway)) } : {}),
    // (it sways in the wind: objects/wind.js)
    ...(normalizeWind(e.wind) ? { wind: normalizeWind(e.wind) } : {}),
    // (its one motion map: what it physically is, parts and forces; rig and wind read into it; objects/motionMap.js)
    ...(normalizeMotion(e) ? { motion: normalizeMotion(e) } : {}),
    ...(e.physics && typeof e.physics === 'object' ? { physics: {
      environment: ['land', 'sea', 'air', 'space'].includes(e.physics.environment) ? e.physics.environment : 'land',
      gravity: Number.isFinite(e.physics.gravity) ? Math.max(0, e.physics.gravity) : 1,
      buoyancy: Number.isFinite(e.physics.buoyancy) ? Math.max(0, e.physics.buoyancy) : 0,
      wind: Number.isFinite(e.physics.wind) ? Math.max(0, e.physics.wind) : 1,
    } } : {}),
    hitZones: Array.isArray(e.hitZones) ? e.hitZones.map(normalizeHitZone).filter(Boolean) : [],
    // (simpler mesh levels and their screen-size thresholds; objects/lod.js)
    ...(normalizeLod(e.lod) ? { lod: normalizeLod(e.lod) } : {}),
    // (its pieces: named parts of the object, not objects of the library; objects/pieces.js)
    ...(Array.isArray(e.pieces) && e.pieces.length ? { pieces: normalizePieces(e.pieces) } : {}),
    // (a garment taken off a figure, for another to wear: its kind, what it covers, its source's frame; objects/garmentTag.js)
    ...(normalizeGarment(e.garment) ? { garment: normalizeGarment(e.garment) } : {}),
    // (its hair pieces as a groom, brushed in the Objects panel's Hair section: objects/hairGroom.js, FEAT-212)
    ...(normalizeObjectGroom(e.groom) ? { groom: normalizeObjectGroom(e.groom) } : {}),
    // (its coatings, painted in the Objects editor: 🌿 ivy (climbable holds), 🪨 boulders (collision, cover); objects/coatings.js, FEAT-309)
    ...(normalizeCoatings(e.coatings).length ? { coatings: normalizeCoatings(e.coatings) } : {}),
    // (its head piece as a face: morph targets, a simple rig, a stored lip-sync track or speech line: objects/headFace.js, FEAT-213)
    ...(normalizeObjectHead(e.headFace) ? { headFace: normalizeObjectHead(e.headFace) } : {}),
    // (its own lines and sails, tied to its parts: the frigate's shrouds, stays and sheets, her sails laced to their yards;
    // the Objects editor's 🔌 Lines, objects/objectLines.js, WP-OBJCABLE; none: the field is not there, as before)
    ...(normalizeObjectLines(e.lines) ? { lines: normalizeObjectLines(e.lines) } : {}),
    ...(normalizeObjectSails(e.sails) ? { sails: normalizeObjectSails(e.sails) } : {}),
    // (its looks, '<id>#<look>': a part's map each, files of its own; the frigate's flags, objects/shipObject.js)
    ...(normalizeLooks(e.looks) ? { looks: normalizeLooks(e.looks) } : {}),
    // (a creature's species and its coats, each a groom preset: the species' looks, FEAT-275; files/creatureCoats.js)
    ...(typeof e.species === 'string' && SPECIES_KEY.test(e.species) ? { species: e.species } : {}),
    ...(normalizeCoats(e.coats) ? { coats: normalizeCoats(e.coats) } : {}),
    // (a bird's feather tracts: each tract's count, length, width, colour and bars, sim/featherCoat.js; FEAT-334)
    ...(e.featherTracts && typeof e.featherTracts === 'object' && !Array.isArray(e.featherTracts) ? { featherTracts: JSON.parse(JSON.stringify(e.featherTracts)) } : {}),
    // (an outfit: its garments, colours and gear, people/kit/outfits.js; a creature's outfits it can wear (their ids), what
    // of the animal gear it wears, the agent a baked figure is (public/examples/agents/); WP-KITS, FEAT-274)
    ...(e.outfit && typeof e.outfit === 'object' && !Array.isArray(e.outfit) ? { outfit: JSON.parse(JSON.stringify(e.outfit)) } : {}),
    ...(Array.isArray(e.outfits) ? { outfits: [...new Set(e.outfits.filter((id) => typeof id === 'string' && id))] } : {}),
    ...(e.wears && typeof e.wears === 'object' && !Array.isArray(e.wears) ? { wears: JSON.parse(JSON.stringify(e.wears)) } : {}),
    ...(typeof e.agent === 'string' && e.agent ? { agent: e.agent.slice(0, 80) } : {}),
  };
}

const SPECIES_KEY = /^[A-Za-z][A-Za-z0-9]{0,40}$/;
/** A creature's coats: { coat: { species?, label, colours?, groom, featherTracts? } } (a coat of another species names it, a bird's its own tracts: WP-BIRDS3; its coat shaders' colours, WP-COATS2: src/files/coatColours.js), as they are; null without one. */
export function normalizeCoats(C) {
  if (!C || typeof C !== 'object' || Array.isArray(C)) return null;
  const out = {};
  for (const [k, v] of Object.entries(C)) {
    if (!SPECIES_KEY.test(k) || !v || typeof v !== 'object' || !v.groom || typeof v.groom !== 'object') continue;
    out[k] = { ...(typeof v.species === 'string' && SPECIES_KEY.test(v.species) ? { species: v.species } : {}), label: String(v.label ?? k).slice(0, 80), ...(isCoatColours(v.colours) ? { colours: JSON.parse(JSON.stringify(v.colours)) } : {}), ...(v.featherTracts && typeof v.featherTracts === 'object' && !Array.isArray(v.featherTracts) ? { featherTracts: JSON.parse(JSON.stringify(v.featherTracts)) } : {}), groom: JSON.parse(JSON.stringify(v.groom)) };
  }
  return Object.keys(out).length ? out : null;
}

/** An object's looks: { default, note?, variants: { id: { name, maps: { part: file }, colors?: { part: '#rrggbb' }, … } } }; null without one. */
export function normalizeLooks(L) {
  if (!L || typeof L !== 'object' || !L.variants || typeof L.variants !== 'object') return null;
  const variants = {};
  for (const [k, v] of Object.entries(L.variants)) if (/^[a-z0-9-]{1,40}$/i.test(k) && v && typeof v === 'object') variants[k] = { ...v, name: String(v.name ?? k).slice(0, 60), maps: Object.fromEntries(Object.entries(v.maps ?? {}).map(([p, f]) => [String(p), String(f)])) };
  const ids = Object.keys(variants);
  if (!ids.length) return null;
  return { default: variants[L.default] ? L.default : ids[0], ...(L.note ? { note: String(L.note).slice(0, 400) } : {}), variants };
}

/** How a part moves in the wind (a part's wind): its trunk bends, its leaves flutter (render/statue.js). */
export const WIND_KINDS = ['trunk', 'leaves'];

/* ---------------- the registry: what the world can build ---------------- */

const REG = new Map();
/**
 * Make entries known to the world (library/models/imported.json): by id, replacing one of that id. { quiet: true }: those
 * listening not told (a scene's own entries read before it is built, objects/sceneEntries.js; a worker's copy of them).
 */
export function registerEntries(list, { quiet = false } = {}) {
  for (const e of list ?? []) if (e?.id) REG.set(e.id, e);
  if (!quiet) for (const f of listeners) f();
}
export function unregisterEntry(id) {
  REG.delete(id);
}
/** An entry by its id (an old id of the 📦 library, PLAN3 HC: the one it names now, objects/libraryIds.js). */
export function getEntry(id) {
  return REG.get(id) ?? REG.get(resolveObjectId(id)) ?? null;
}
export function libraryEntries() {
  return [...REG.values()];
}
const listeners = new Set();
/** Told when entries come in (the editor rebuilds a scene that waited for its models). */
export function onRegistered(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}

/* ---------------- search ---------------- */

/**
 * Entries that match a search (every word in their name, tags or parts' materials) and a source
 * ('all', 'imported', 'project'): the best first (a name that starts with it, then one with it,
 * then a tag), then by name.
 */
export function searchLibrary(list, query = '', { source = 'all' } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const e of list) {
    if (source !== 'all' && (e.source ?? 'imported') !== source) continue;
    const name = String(e.name ?? '').toLowerCase();
    const tags = (e.tags ?? []).map((t) => String(t).toLowerCase());
    const mats = (e.parts ?? []).map((p) => p.material);
    let score = 0;
    let all = true;
    for (const w of words) {
      if (name.startsWith(w)) score += 4;
      else if (name.includes(w)) score += 3;
      else if (tags.some((t) => t === w)) score += 2;
      else if (tags.some((t) => t.includes(w)) || mats.includes(w) || String(e.id).toLowerCase().includes(w)) score += 1;
      else {
        all = false;
        break;
      }
    }
    if (all) out.push([score, e]);
  }
  out.sort((a, b) => b[0] - a[0] || String(a[1].name).localeCompare(String(b[1].name)));
  return out.map((q) => q[1]);
}

/* ---------------- its shape as cells ---------------- */

/** Bytes to base64 and back (in a browser and in node). */
export function toBase64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

/** Cells (a byte each) as runs: [count (varint), value]..., base64. Most of a model is air or solid. */
export function encodeCells(cells) {
  const out = [];
  let i = 0;
  while (i < cells.length) {
    const v = cells[i];
    let n = 1;
    while (i + n < cells.length && cells[i + n] === v) n++;
    let c = n;
    while (c >= 0x80) {
      out.push((c & 0x7f) | 0x80);
      c >>>= 7;
    }
    out.push(c, v);
    i += n;
  }
  return toBase64(Uint8Array.from(out));
}
export function decodeCells(b64, count) {
  const src = fromBase64(b64);
  const cells = new Uint8Array(count);
  let i = 0, o = 0;
  while (i < src.length && o < count) {
    let n = 0, sh = 0, b;
    do {
      b = src[i++];
      n |= (b & 0x7f) << sh;
      sh += 7;
    } while (b & 0x80);
    const v = src[i++];
    cells.fill(v, o, Math.min(count, o + n));
    o += n;
  }
  return cells;
}

/** An entry's cells, decoded once (kept on the entry, not saved). */
export function shapeCells(e) {
  const S = e?.shape;
  if (!S?.cells) return null;
  if (S._cells?.src !== S.cells) Object.defineProperty(S, '_cells', { value: { src: S.cells, cells: decodeCells(S.cells, S.n[0] * S.n[1] * S.n[2]) }, writable: true, configurable: true, enumerable: false });
  return S._cells.cells;
}

/** Of its parts' materials, the one most of its cells are (a box's, a hull's material). */
export function dominantMaterial(e) {
  const cells = shapeCells(e);
  const count = new Map();
  if (cells) for (const c of cells) if (c) count.set(c, (count.get(c) ?? 0) + 1);
  const byMat = new Map();
  for (const [c, k] of count) {
    const m = e.parts[c - 1]?.material ?? 'wood';
    byMat.set(m, (byMat.get(m) ?? 0) + k);
  }
  let best = e.parts?.[0]?.material ?? 'wood', bk = -1;
  for (const [m, k] of byMat) if (k > bk) (bk = k), (best = m);
  return best;
}

/** Its weight (kg) as solid cells of its parts' materials (their densities), at a scale. */
export function solidMass(e, k = 1) {
  const S = e.shape;
  const cells = shapeCells(e);
  if (!cells) return 0;
  const v = (S.cell * k) ** 3;
  let m = 0;
  for (const c of cells) if (c) m += (MATERIALS[MAT[e.parts[c - 1]?.material ?? 'wood']]?.density ?? 1000) * v;
  return m;
}

/* ---------------- the library as a file ---------------- */

/**
 * The library as one JSON file: its entries, their original files inside (base64), so it can be
 * moved to another browser or kept with a project. files: Map('id/name' -> Uint8Array).
 */
export function libraryToJson(entries, files = new Map()) {
  return {
    format: LIBRARY_FORMAT,
    version: LIBRARY_VERSION,
    exported: new Date().toISOString(),
    entries: entries.map((e0) => {
      const e = normalizeEntry(e0);
      return { ...e, files: e.files.map((f) => ({ ...f, data: files.has(`${e.id}/${f.name}`) ? toBase64(files.get(`${e.id}/${f.name}`)) : null })) };
    }),
  };
}

/** A library file read back: { entries, files: Map('id/name' -> Uint8Array) }; throws if it is not one. */
export function libraryFromJson(json) {
  const J = typeof json === 'string' ? JSON.parse(json) : json;
  if (J?.format !== LIBRARY_FORMAT || !Array.isArray(J.entries)) throw new Error('Not a model library file');
  const files = new Map();
  const entries = J.entries.map((e0) => {
    const e = normalizeEntry(e0);
    for (const f of e0.files ?? []) if (f.data) files.set(`${e.id}/${f.name}`, fromBase64(f.data));
    return e;
  });
  return { entries, files };
}

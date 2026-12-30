import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { MATERIALS } from '../sim/materials.js';
import { BAKE_VERT, BAKE_FRAG } from './pbrBake.js';
import { loadScans, disposeScans, SCAN_FRAG } from './pbrScans.js';
import { patchShader } from './shaderPatch.js';
import { maxAnisotropy } from './gpuAdapter.js';
import { SETTLE_UNIFORMS, SETTLE_GLSL } from './settleCover.js';
import { openDb } from '../ui/store.js';
import { HEIGHT_BLEND, layerBias, pomSteps, pomDepth, POM, WALL_POM, wallPomDepth } from './groundBlend.js';

/**
 * The procedural PBR material library: textured, lit surfaces with no image files.
 *
 * API (for the voxel world's surface, render/worldSurface.js, and for meshes modelled by hand):
 *
 *   import { material, PBR_NAMES } from './render/pbr.js';
 *   const wall = material('brick');                          // a THREE.MeshStandardMaterial
 *   const door = material('timberPlanks', { color: '#7a4a2a', scale: 0.5, space: 'object' });
 *
 *   material(name, opts) -> THREE.MeshStandardMaterial (MeshStandardMaterial's own options still
 *   work on it afterwards: side, transparent, opacity, envMapIntensity, ...). opts:
 *     color      tint multiplied into the albedo (hex, CSS string, THREE.Color or [r, g, b] in sRGB);
 *                default white (the material's own colour)
 *     scale      size of the pattern: × the material's natural tile (PBR_LAYERS[k].tile metres);
 *                0.5 = bricks half the size. Default 1
 *     space      'world' (default: seamless across meshes, for what does not move) or 'object'
 *                (the pattern moves with the mesh: doors, carts, boats; the mesh must not be
 *                scaled unevenly), or 'scaled' (the object's frame in its own metres: may be scaled
 *                unevenly; render/materials.js)
 *     uv         true: use the mesh's own uv (× 1/tile per metre: uv in metres) instead of the
 *                triplanar projection; for planks that must run along a curved hull, say
 *     roughness  × the texture's roughness (default 1); metalness: overrides the texture's
 *     normalScale strength of the relief (default 1)
 *     dirt, moss weathering: dirt in the crevices and near the ground, moss on what faces up
 *                (× the material's own amounts, PBR_LAYERS; 0 = clean). Default 1
 *     groundY    world height of the ground under it (for the darkening near the ground);
 *                default: none
 *     decal      how much the decals take on it (render/decals.js: streaks, damp, soot, moss
 *                in the joints; × the layer's own, PBR_LAYERS[k].decal). Default 1
 *     cutout     cut away (discard) where the texture's height is below this: 'net' 0.12 by
 *                default (its holes), the rest none
 *     transparent, opacity, side: passed on ('glass' is transparent at 0.3 by default)
 *     context    a pbrContext: drawn by another renderer (another WebGL context: the Objects' stage), with
 *                its own copies of the baked layers (read back from the world's: pbrLayerPixels)
 *   Materials made by material() share one shader program (only uniforms differ): any number of
 *   them costs no extra compiles. It works before the textures are baked (each shows its mean
 *   colour until then).
 *
 *   PBR_NAMES                 the names, in layer order
 *   PBR_LAYERS                per name: tile (m), base colour (sRGB), relief (m), weathering
 *                             (moss, dirt), sharp (does the voxel mesher keep its edges: 0..1),
 *                             tintWeight (how much a voxel's own colour shows through)
 *   PBR_OF_MAT                Uint8Array: the layer of every simulation material id (sim/materials.js)
 *   pbrOfMaterial(name)       the layer name of a simulation material
 *   bakePBR(renderer, size)   bake the textures (render/view.js does, once; again for another size):
 *                             a Promise; the programs compile in parallel and the page keeps
 *                             running meanwhile (until then every surface shows its mean colour)
 *   setPBRQuality({ hex, tri, macro, hexGround, name })  hex tiling (or only the ground's), full triplanar, the large-scale
 *                             variation; the tier's name: parallax occlusion's steps on paths and paving (render/groundBlend.js)
 *   PBR_UNIFORMS              the shared uniforms (textures, per-layer tables, quality, moss amount,
 *                             the decals' map: render/decals.js sets it)
 *   pbrMacro(u, v, tile)      the large-scale variation at a point of a face's plane (metres): the
 *                             shader's, on the CPU (for tests and tools)
 *   pbrLayerPixels(renderer, name, size)  a layer's baked textures read back as plain bytes (a Promise of
 *                             { size, A (albedo linear + height), B (normal xy, roughness, metalness) }; null: not baked)
 *   pbrContext(size)          the textures for another renderer: { uniforms, want(name) }; its layers filled
 *                             from the world's renderer (pbrContextFill(ctx, renderer))
 *   injectPBR(shader, mode)   the shader hooks (mode 'mesh' or 'voxel'); used by material() and
 *                             render/worldSurface.js
 *
 * The names: stoneAshlar stoneRubble brick plaster timberPlanks timberBeam bark soil grass sand
 * wetSand gravel cobbles moss thatch roofTiles shingles iron steel glass cloth rock concrete
 * waterEdge char ash clay rope net leather burlap straw wroughtIron algae leafLitter needleLitter
 * barkPine asphalt paving.
 *
 * How it works. Each material is a GLSL function of a point on its tile (render/pbrBake.js),
 * baked on the GPU into two texture arrays, one layer each: albedo + height, normal + roughness +
 * metalness. In the shader every surface samples them triplanar (three projections blended by
 * the normal, the normal maps joined with the "whiteout" blend), each projection hex-tiled
 * (Mikkelsen 2022: the plane cut into hexagons, each taking the tile at a random offset, blended
 * by height at the seams, so no repeat shows). On top, the large scale (pbrMacroVary): over
 * metres the brightness and warmth wander, darker stains and paler bleached patches come and go
 * with the roughness, and further off (the tile a few pixels across) the same surface at a quarter
 * of its frequency is blended in, so a big wall does not read as one repeated swatch.
 * Ambient occlusion comes from the height (the joints, the pores) and, on the voxel surface, from
 * the mesh. Weathering: dirt in the crevices (the texture's hollows, the mesh's occlusion) and
 * near the ground, moss on upward faces (more in the hollows), by the material's susceptibility.
 * Decals (render/decals.js, pbrDecal): grime streaks, damp and algae, soot plumes and moss in the
 * joints on what stands up, from a map of the buildings' sills, eaves and flues and of where fire
 * has been. All of it is in the one program: the materials differ only in uniforms.
 */

const L = (name, tile, base, o = {}) => ({
  name,
  tile,
  base,
  relief: o.relief ?? 0.01,
  ao: o.ao ?? 0.7,
  moss: o.moss ?? 0,
  dirt: o.dirt ?? 0.4,
  sharp: o.sharp ?? 0,
  tintWeight: o.tw ?? 0.5,
  metal: o.metal ?? 0,
  // (hex tiling: for what has no courses to keep in line; bricks, blocks, tiles and boards repeat on their own lattice;
  // 2: hex-tiled on the tiers that tile only the ground so (quality.js hexGround): a beach's sand, a lattice of its
  // dimples from above otherwise)
  hex: o.hex ?? 0,
  // how much the decals (grime streaks, damp, algae, soot, moss in the joints) take on it: walls 1,
  // what lies on the ground 0 (it has its own weathering)
  decal: o.decal ?? (GROUNDISH.has(name) ? 0 : 1),
  // a scanned set flattened at its bake (render/pbrScans.js SCAN_FRAG uFlat): its blotches over a
  // few tenths of its tile taken out, so it does not repeat as a lattice of smudges (sand's dimples)
  flat: o.flat ?? 0,
  // a scanned set calmed at its bake (SCAN_FRAG uCalm): its light and dark drawn in toward its mean
  // by this share, its relief and its normal's tilt with them (concrete: the scan is a weathered
  // floor's, pitted and blotched; on a wall, a pillar, it read as rock in a cave)
  calm: o.calm ?? 0,
});
const GROUNDISH = new Set(['soil', 'grass', 'sand', 'wetSand', 'gravel', 'moss', 'waterEdge', 'char', 'ash', 'glass', 'leafLitter', 'needleLitter', 'asphalt', 'paving']);

/** The layers: name, metres per tile, mean albedo (sRGB), and how each behaves. */
export const PBR_LAYERS = [
  L('stoneAshlar', 2, [0.64, 0.6, 0.53], { relief: 0.025, moss: 0.8, dirt: 0.8, sharp: 1, tw: 0.35 }),
  L('stoneRubble', 2, [0.56, 0.53, 0.48], { relief: 0.05, moss: 1, dirt: 0.9, sharp: 0.7, tw: 0.35, hex: 1 }),
  L('brick', 2, [0.56, 0.3, 0.22], { relief: 0.014, moss: 0.6, dirt: 0.7, sharp: 1, tw: 0.4 }),
  L('plaster', 2, [0.84, 0.81, 0.74], { relief: 0.004, moss: 0.3, dirt: 0.8, sharp: 1, tw: 1, hex: 1, calm: 0.75 }),
  L('timberPlanks', 2, [0.5, 0.38, 0.26], { relief: 0.008, moss: 0.4, dirt: 0.6, sharp: 1, tw: 0.6 }),
  L('timberBeam', 2, [0.42, 0.31, 0.21], { relief: 0.01, moss: 0.3, dirt: 0.6, sharp: 1, tw: 0.6 }),
  L('bark', 1, [0.43, 0.37, 0.3], { relief: 0.05, moss: 0.8, dirt: 0.3, sharp: 0.3, tw: 0.4, hex: 1 }),
  L('soil', 2, [0.36, 0.27, 0.19], { relief: 0.025, dirt: 0.2, tw: 0.3, hex: 1 }),
  L('grass', 2, [0.36, 0.47, 0.18], { relief: 0.03, dirt: 0.1, tw: 0.35, hex: 1 }),
  L('sand', 2, [0.78, 0.7, 0.53], { relief: 0.008, dirt: 0.1, tw: 0.4, hex: 2, flat: 1 }),
  L('wetSand', 2, [0.52, 0.45, 0.34], { relief: 0.005, dirt: 0.1, tw: 0.4, hex: 2, flat: 1 }),
  L('gravel', 1, [0.5, 0.47, 0.42], { relief: 0.035, dirt: 0.3, tw: 0.3, hex: 1 }),
  L('cobbles', 2, [0.5, 0.48, 0.44], { relief: 0.045, moss: 0.5, dirt: 0.7, tw: 0.3, hex: 1 }),
  L('moss', 1, [0.25, 0.35, 0.12], { relief: 0.02, tw: 0.3, hex: 1 }),
  L('thatch', 1, [0.6, 0.5, 0.32], { relief: 0.05, moss: 0.6, dirt: 0.3, sharp: 0.3, tw: 0.5 }),
  L('roofTiles', 2, [0.6, 0.32, 0.21], { relief: 0.035, moss: 0.9, dirt: 0.6, sharp: 0.6, tw: 0.4 }),
  L('shingles', 2, [0.46, 0.39, 0.33], { relief: 0.025, moss: 0.9, dirt: 0.5, sharp: 0.6, tw: 0.45 }),
  L('iron', 1, [0.3, 0.3, 0.31], { relief: 0.003, dirt: 0.5, sharp: 1, tw: 0.6, metal: 1, hex: 1 }),
  L('steel', 1, [0.62, 0.63, 0.65], { relief: 0.001, dirt: 0.3, sharp: 1, tw: 1, metal: 1, hex: 1 }),
  L('glass', 1, [0.42, 0.48, 0.52], { relief: 0.0005, dirt: 0.3, sharp: 1, tw: 1, hex: 1 }),
  L('cloth', 0.25, [0.6, 0.55, 0.48], { relief: 0.002, dirt: 0.3, sharp: 0.5, tw: 1 }),
  L('rock', 4, [0.48, 0.46, 0.42], { relief: 0.15, moss: 0.6, dirt: 0.5, sharp: 0.2, tw: 0.35, hex: 1 }),
  // (concrete and asphalt hex 2: an apron's, a runway's, a car park's acres seen from afar on every tier that hex-tiles the ground, FEAT-302)
  L('concrete', 2, [0.6, 0.59, 0.56], { relief: 0.005, moss: 0.4, dirt: 0.7, sharp: 1, tw: 0.6, hex: 2, flat: 1, calm: 0.6 }),
  L('waterEdge', 2, [0.33, 0.28, 0.22], { relief: 0.025, tw: 0.3, hex: 1 }),
  L('char', 1, [0.07, 0.065, 0.06], { relief: 0.02, sharp: 0.5, tw: 0, hex: 1 }),
  L('ash', 1, [0.5, 0.49, 0.47], { relief: 0.006, tw: 0.5, hex: 1 }),
  L('clay', 0.5, [0.66, 0.36, 0.24], { relief: 0.004, moss: 0.7, dirt: 0.5, sharp: 0.6, tw: 0.45, hex: 1, decal: 0.8 }),
  L('rope', 0.06, [0.62, 0.52, 0.36], { relief: 0.006, dirt: 0.4, sharp: 0.3, tw: 0.6, decal: 0.5 }),
  L('net', 0.5, [0.5, 0.45, 0.36], { relief: 0.004, dirt: 0.3, sharp: 0.3, tw: 0.6, decal: 0.3 }),
  L('leather', 0.3, [0.36, 0.22, 0.13], { relief: 0.002, dirt: 0.5, sharp: 0.5, tw: 0.6, hex: 1, decal: 0.6 }),
  L('burlap', 0.25, [0.6, 0.5, 0.34], { relief: 0.003, dirt: 0.5, sharp: 0.3, tw: 0.6, decal: 0.6 }),
  L('straw', 0.5, [0.74, 0.6, 0.32], { relief: 0.03, moss: 0.2, dirt: 0.3, sharp: 0.2, tw: 0.5, hex: 1, decal: 0.6 }),
  L('wroughtIron', 0.5, [0.16, 0.16, 0.17], { relief: 0.002, dirt: 0.5, sharp: 1, tw: 0.6, metal: 1, hex: 1, decal: 0.6 }),
  L('algae', 0.5, [0.16, 0.2, 0.07], { relief: 0.02, tw: 0.4, decal: 0 }),
  // the forest's floor and its trees (phase AV, the great forest): render/forestFloor.js, render/trees.js
  L('leafLitter', 1, [0.3, 0.2, 0.11], { relief: 0.02, dirt: 0.15, tw: 0.25, hex: 1 }),
  L('needleLitter', 1, [0.3, 0.18, 0.09], { relief: 0.012, dirt: 0.15, tw: 0.25, hex: 1 }),
  L('barkPine', 1, [0.47, 0.35, 0.26], { relief: 0.04, moss: 0.4, dirt: 0.3, sharp: 0.3, tw: 0.4, hex: 1 }),
  // the city's streets (phase AV): its carriageways and its pavements, drawn over its concrete
  // voxels by their colour and lie (render/worldSurface.js cityLayer)
  L('asphalt', 2, [0.4, 0.4, 0.41], { relief: 0.006, dirt: 0.5, sharp: 1, tw: 0.3, hex: 2 }),
  L('paving', 2, [0.6, 0.58, 0.55], { relief: 0.008, moss: 0.4, dirt: 0.7, sharp: 1, tw: 0.3 }),
  // the other scenes (phase AV): the carrier's flight deck (its deckSteel: a non-skid coat, not bare
  // polished metal), painted steel (a ship's hull and island, the camp's doors and plant: a prim's
  // finish over its steel, the paint's colour the voxel's own), glazed floor tiles (a kitchen's, a
  // bathroom's, a galley's: a finish over a slab)
  L('nonSkid', 4, [0.33, 0.33, 0.34], { relief: 0.004, dirt: 0.5, sharp: 1, tw: 0.9, hex: 1, decal: 0.3 }),
  L('paintedSteel', 2, [0.52, 0.54, 0.55], { relief: 0.003, moss: 0.1, dirt: 0.6, sharp: 1, tw: 1 }),
  L('floorTiles', 1.2, [0.78, 0.76, 0.72], { relief: 0.003, dirt: 0.4, sharp: 1, tw: 0.8, decal: 0 }),
];
export const PBR_NAMES = PBR_LAYERS.map((l) => l.name);
export const PBR = Object.fromEntries(PBR_NAMES.map((n, k) => [n, k]));
const N = PBR_LAYERS.length;

/** The simulation's materials (sim/materials.js) drawn as which layer; anything not named: plaster. */
const OF_SIM = {
  soil: 'soil', wood: 'timberPlanks', bark: 'bark', oak: 'bark', willow: 'bark', pine: 'barkPine', deadWood: 'timberBeam', twigs: 'bark',
  leaves: 'leafLitter', needles: 'needleLitter', grass: 'grass', steel: 'steel', basalt: 'rock', aluminium: 'steel', copper: 'steel', glass: 'glass',
  ceramic: 'clay', brick: 'brick', concrete: 'concrete', plaster: 'plaster', ceilingTile: 'plaster', steelProfile: 'steel', cable: 'iron',
  stone: 'stoneAshlar', deckSteel: 'nonSkid', bedrock: 'rock', quarrySand: 'gravel', ossuary: 'stoneRubble', bone: 'plaster', tiles: 'roofTiles',
  shingles: 'shingles', rubber: 'concrete', plastic: 'plaster', foam: 'plaster', fabric: 'cloth', paper: 'plaster', pages: 'plaster', books: 'cloth',
  wax: 'plaster', beeswax: 'plaster', wick: 'cloth', gasoline: 'glass', propane: 'glass', water: 'glass', charcoal: 'char', ash: 'ash',
  ashlar: 'stoneAshlar', beachSand: 'sand', hillRock: 'rock', cotton: 'cloth', polyester: 'cloth', brass: 'steel', sandstone: 'stoneAshlar',
  // (tephra, a volcano's ash and cinders: loose stones laid on the ground's smooth field, dark by its own colour (TINT_OF_SIM);
  // as the fire's soft grey ash it was not ground, its voxels' terraces stood as pale flat slabs round the volcanic
  // area's cone: PLAN3 FO)
  pitch: 'char', mud: 'waterEdge', tephra: 'gravel', liion: 'steel', butane: 'glass', forgeCoal: 'char',
  // (the Terrain editor's grounds, PLAN3 CW)
  whiteSand: 'sand', blackSand: 'wetSand', desertSand: 'sand', pebbles: 'gravel', // (pebbles: loose, not the laid cobbles' courses)
  // (a reef's rock as rubbly ground laid on the smooth height field as the land is (as rock, a crest of single coral columns among the
  // smoothed sand stood as pillars; as masonry rubble, as blocks), tinted by its colour; the sea's plant beds as the wet sand they
  // grow in, tinted by their own colour, so they blend into the sand round them: PLAN3 HG)
  coral: 'gravel', seaweed: 'wetSand', kelp: 'wetSand',
  seagrass: 'wetSand', glacierIce: 'sand', sinter: 'clay', // (glacier ice as firn: matt, white by its colour, relaxed as ground; as glass it stood in sharp glossy steps)
};
// the shader's hash and value noise (pbrH22, pbrVN), for the twins on the CPU
const fract = (x) => x - Math.floor(x);
function h22x(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.103), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
/** The shader's value noise (pbrVN), on the CPU. */
export function pbrVN(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = h22x(i, j), b = h22x(i + 1, j), c = h22x(i, j + 1), d = h22x(i + 1, j + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/**
 * The large-scale variation (the shader's pbrMacroAt) at (u, v) metres on a face's plane, the
 * tile `tile` metres: { bright, warm, stain, bleach }, each 0..1. A function of the place only:
 * the same wall looks the same every time and from every side.
 */
export function pbrMacro(u, v, tile) {
  const bright = pbrVN((u / tile) * 0.23, (v / tile) * 0.23) * 0.6 + pbrVN((u / tile) * 0.71 + 3.1, (v / tile) * 0.71 + 3.1) * 0.4;
  const warm = pbrVN(u * 0.11 + 11, v * 0.11 + 11);
  const pn = pbrVN(u * 0.37 + 5.3, v * 0.37 + 5.3) * 0.65 + pbrVN(u * 1.3 + 1.1, v * 1.3 + 1.1) * 0.35;
  return { bright, warm, stain: smooth(0.6, 0.78, pn), bleach: smooth(0.34, 0.2, pn) };
}

/** The layer name of a simulation material (by its name). */
export const pbrOfMaterial = (name) => OF_SIM[name] ?? 'plaster';
/** How much a material's own colour shows through its layer's texture, where it is not its layer's (PBR_LAYERS tintWeight). */
export const TINT_OF_SIM = { tephra: 0.85, seagrass: 0.55, kelp: 0.5, seaweed: 0.5, coral: 0.7 };
/** The tint weight of every simulation material id. */
export const TINT_OF_MAT = Float32Array.from(MATERIALS, (m) => TINT_OF_SIM[m.name] ?? PBR_LAYERS[PBR[pbrOfMaterial(m.name)]].tintWeight);
/** The layer of every simulation material id. */
export const PBR_OF_MAT = Uint8Array.from(MATERIALS, (m) => PBR[pbrOfMaterial(m.name)]);

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Mean albedo of each layer, linear (what a voxel's own colour is compared with). */
export const PBR_BASE_LINEAR = PBR_LAYERS.map((l) => l.base.map(srgbToLinear));

export const PBR_UNIFORMS = {
  uPbrA: { value: null },
  uPbrB: { value: null },
  uPbrReady: { value: 0 },
  uPbrLRdy: { value: PBR_LAYERS.map(() => 0) }, // per layer: baked yet (else its mean colour)
  uPbrTile: { value: PBR_LAYERS.map((l) => l.tile) },
  // x: ambient occlusion from the height, y: moss, z: dirt, w: metalness of its metal parts
  uPbrInfo: { value: PBR_LAYERS.map((l) => new THREE.Vector4(l.ao, l.moss, l.dirt, l.metal)) },
  uPbrBase: { value: PBR_BASE_LINEAR.map((c) => new THREE.Vector3(...c)) },
  uPbrHex: { value: 1 },
  uPbr3: { value: 3 }, // (a loop bound the shader compiler cannot see: one copy of the loop's body, PBR_GLSL)
  uPbrHexL: { value: PBR_LAYERS.map((l) => l.hex) },
  uPbrTri: { value: 1 },
  uPbrMacro: { value: 1 },
  uPbrMoss: { value: 1 }, // the world's moss (less in a dry place)
  uPbrDecalL: { value: PBR_LAYERS.map((l) => l.decal) },
  // (FEAT-335) where two layers meet, how high each sits over the others (render/groundBlend.js layerBias: sand
  // low in the stones' cracks, grass up over earth); parallax occlusion on paths and paving: each layer's depth in
  // its tile's units (0: none), the steps a pixel (the tier's: setPBRQuality), the footprint it fades out over
  uPbrHB: { value: PBR_LAYERS.map((l) => layerBias(l.name)) },
  // (a wall layer's too, FEAT-464: brick, ashlar marched on what stands up, render/groundBlend.js wallPomDepth; negative,
  // so a wall layer only is never marched on what faces up: paths and paving as before)
  uPbrPomL: { value: PBR_LAYERS.map((l) => pomDepth(l.name, l.relief, l.tile) || -wallPomDepth(l.name, l.relief, l.tile)) },
  uPbrPomN: { value: 0 },
  uPbrPomFade: { value: new THREE.Vector2(...POM.fade) },
  // the walls' parallax by distance (FEAT-464, lodBake.json walls): x its steps, y near m (full), z far m (none)
  uPbrPomW: { value: new THREE.Vector4(WALL_POM.steps, WALL_POM.near, WALL_POM.far, 0) },
  // the decals' map (render/decals.js; none: an empty one, off)
  uDecE1: { value: emptyMap() },
  uDecE2: { value: emptyMap() },
  uDecMap: { value: new THREE.Vector4(0, 0, 1, 1) }, // x, z of its corner; 1 / its size in x, z
  uDecOn: { value: 0 },
  uDecSun: { value: new THREE.Vector2(0.6, 0.8) }, // towards the sun, in x, z (the shaded side faces away)
};

// The per-layer tables (37 entries each): three uploads a material's uniforms at every draw that
// changes material, and an array uniform it uploads whole and uncompared (uniform1fv, uniform4fv):
// six tables at every textured draw, most of a frame's uniform traffic. They are the same for every
// material of the library, so each program is given them only when they have changed since it last
// had them (pbrTrackPrograms: the program in use, from the context's useProgram).
const PBR_TABLES = ['uPbrLRdy', 'uPbrTile', 'uPbrInfo', 'uPbrBase', 'uPbrHexL', 'uPbrDecalL', 'uPbrHB', 'uPbrPomL'];
const TABLES = { version: 1, program: null, tracked: false, had: new WeakMap() };
/** The tables were changed (a bake, new arrays): every program is given them again. */
export function pbrTablesChanged() {
  TABLES.version++;
}
PBR_TABLES.forEach((name, k) => {
  Object.defineProperty(PBR_UNIFORMS[name], 'needsUpdate', {
    get() {
      const p = TABLES.program;
      if (!p) return true;
      let had = TABLES.had.get(p);
      if (!had) TABLES.had.set(p, (had = new Int32Array(PBR_TABLES.length)));
      if (had[k] === TABLES.version) return false;
      had[k] = TABLES.version;
      return true;
    },
  });
});
/** Follow the program in use on the renderer's context (once per context), for the tables above. */
export function pbrTrackPrograms(renderer) {
  const gl = renderer?.getContext?.();
  if (!gl || gl.__pbrTracked || /[?&]pbrTables=0/.test(globalThis.location?.search ?? '')) return;
  const use = gl.useProgram.bind(gl);
  gl.useProgram = (p) => {
    TABLES.program = p;
    use(p);
  };
  gl.__pbrTracked = true;
}

function emptyMap() {
  const t = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

/**
 * Quality: hex tiling (3 taps a projection), full triplanar (else the dominant axis), the large-scale
 * variation; hexGround: without hex, the layers marked hex 2 (the beach's sand) hex-tiled still.
 */
export function setPBRQuality({ hex = true, tri = true, macro = true, hexGround = false, name = null } = {}) {
  PBR_UNIFORMS.uPbrPomN.value = pomSteps(name);
  PBR_UNIFORMS.uPbrHex.value = hex ? 1 : hexGround ? 0.5 : 0;
  PBR_UNIFORMS.uPbrTri.value = tri ? 1 : 0;
  PBR_UNIFORMS.uPbrMacro.value = macro ? 1 : 0;
}

// ---- the bake: only the layers a scene uses, as it asks for them; scans copied in; the procedural
// ones cached (IndexedDB) so a second visit compiles nothing ----
const WANT = new Uint8Array(N); // asked for: material(), the voxel surface (pbrWant)
let arrays = null; // the arrays drawn with: { size, A, B, done (per layer: baked into them) }
let next = null; // bigger arrays baking in the background (a switch up), drawn with once all is in
let job = null; // the bake under way (a Promise)
let wantNew = false;
let later = null; // a size asked for while the first bake was still under way: switched to when it is done
/** What the bakes took: ms in all, layers baked, from the cache, from scans; the last bake's; the switches by kind (pbrSwitchPlan). */
export const PBR_BAKE = { ms: 0, layers: 0, cached: 0, scanned: 0, procedural: 0, last: 0, busy: false, swaps: { keep: 0, down: 0, up: 0, fresh: 0, later: 0 } };

/** Ask for a layer (index or name): baked at the next pbrTick if it is not yet. */
export function pbrWant(k) {
  if (typeof k === 'string') k = PBR[k];
  if (k === undefined || WANT[k]) return;
  WANT[k] = 1;
  wantNew = true;
}
/** Ask for every layer (a tool, a test page). */
export function pbrWantAll() {
  for (let k = 0; k < N; k++) pbrWant(k);
}

let ANISO = 8; // the arrays' anisotropic filtering (render/quality.js aniso)
function make(renderer, size) {
  const opts = { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat };
  const mk = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, N, opts);
    const t = rt.texture;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    // (mipmapped from the start: storage allocated without levels cannot take them later)
    t.generateMipmaps = true;
    t.anisotropy = Math.min(ANISO, maxAnisotropy(renderer));
    return rt;
  };
  const A = mk();
  const B = mk();
  // (allocated with their mip levels; the levels made once a bake, not after every layer)
  renderer.initRenderTarget(A);
  renderer.initRenderTarget(B);
  A.texture.generateMipmaps = B.texture.generateMipmaps = false;
  return { size, A, B, done: new Uint8Array(N) };
}
/** Free arrays no longer drawn nor baking. */
function drop(a) {
  if (!a || a === arrays || a === next) return;
  a.A.dispose();
  a.B.dispose();
}
/** Draw with these arrays from now on (the old ones freed). */
function bind(a) {
  const old = arrays;
  arrays = a;
  if (next === a) next = null;
  drop(old);
  PBR_UNIFORMS.uPbrLRdy.value.fill(0);
  for (let k = 0; k < N; k++) PBR_UNIFORMS.uPbrLRdy.value[k] = a.done[k];
  PBR_UNIFORMS.uPbrA.value = a.A.texture;
  PBR_UNIFORMS.uPbrB.value = a.B.texture;
  PBR_UNIFORMS.uPbrReady.value = 1;
  pbrTablesChanged();
}

/**
 * A step down in size: the smaller arrays copied from the bigger ones' mip level (the GPU's own
 * box filter, made at their bake), layer by layer: no bake, no program.
 */
function downsample(renderer, from, size) {
  const level = Math.log2(from.size / size);
  const to = make(renderer, size);
  const gl = renderer.getContext();
  const fb = gl.createFramebuffer();
  const prev = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  for (const [src, dst] of [
    [from.A, to.A],
    [from.B, to.B],
  ]) {
    const st = renderer.properties.get(src.texture).__webglTexture;
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(dst.texture).__webglTexture);
    for (let k = 0; k < N; k++) {
      if (!from.done[k]) continue;
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, st, level, k);
      gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, 0, 0, size, size);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
  }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
  gl.deleteFramebuffer(fb);
  to.done.set(from.done);
  bind(to);
}

/** The arrays' anisotropic filtering (a texture parameter only: no copy, no compile). */
function setAniso(renderer, n) {
  ANISO = n;
  const gl = renderer.getContext();
  const ext = renderer.extensions?.get?.('EXT_texture_filter_anisotropic');
  const v = Math.min(n, maxAnisotropy(renderer));
  for (const a of [arrays, next]) {
    if (!a) continue;
    for (const rt of [a.A, a.B]) {
      if (rt.texture.anisotropy === v) continue;
      rt.texture.anisotropy = v;
      if (!ext) continue;
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(rt.texture).__webglTexture);
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, v);
      renderer.state.unbindTexture();
    }
  }
}

/**
 * What a switch to `size` does with the arrays drawn (have: { size, done }) and those baking
 * (pending): 'keep' (that size drawn or baking already: nothing), 'down' (smaller, a power of two:
 * copied from the bigger ones' mips at once), 'up' (bigger: baked in the background, the old ones
 * drawn until it is done), 'fresh' (nothing baked yet: made now).
 */
export function pbrSwitchPlan(have, size, pending = null) {
  if (!have) return 'fresh';
  if (have.size === size || pending?.size === size) return 'keep';
  const baked = !!have.done && Array.prototype.some.call(have.done, (d) => d);
  if (!baked) return 'fresh';
  if (size < have.size && Number.isInteger(Math.log2(have.size / size))) return 'down';
  return 'up';
}

/**
 * Make the arrays (size: texels a tile, render/quality.js tex) and bake the layers asked for so
 * far. A quality switch never holds the page for them: the same size changes nothing, a smaller one
 * is copied from the bigger one's mips, a bigger one bakes in the background (the old arrays drawn
 * meanwhile). aniso: their anisotropic filtering. Resolves to the time it took (ms). Layers asked
 * for later bake at pbrTick.
 */
export function bakePBR(renderer, size = 512, aniso = ANISO) {
  pbrTrackPrograms(renderer);
  if (aniso !== ANISO) setAniso(renderer, aniso);
  let plan = pbrSwitchPlan(arrays, size, next);
  // (nothing baked yet but the first bake under way, at load: it finishes, then the switch is made,
  // a copy from its mips for a smaller size; made afresh, every layer baked again, ~40 programs)
  if (plan === 'fresh' && arrays && job) plan = 'later';
  later = plan === 'later' ? size : null;
  PBR_BAKE.swaps[plan]++;
  const pend = next;
  if (plan === 'keep') {
    // (back to the size drawn: the bigger bake under way is dropped)
    if (arrays.size === size && next) next = null;
  } else if (plan === 'down') {
    next = null;
    downsample(renderer, arrays, size);
  } else if (plan === 'up') next = make(renderer, size);
  else if (plan === 'fresh') {
    next = null;
    bind(make(renderer, size));
    wantNew = true;
  }
  if (pend && pend !== next && !job) drop(pend);
  if (next) wantNew = true;
  prewarm(renderer);
  return pbrTick(renderer) ?? job ?? Promise.resolve(0);
}

/**
 * Bake what has been asked for and is not baked yet (render/view.js, every frame: cheap when
 * there is nothing new). Returns the bake's Promise when one starts, else null.
 */
export function pbrTick(renderer) {
  if (!arrays || job || !wantNew) return null;
  wantNew = false;
  const mine = next ?? arrays;
  const todo = [];
  for (let k = 0; k < N; k++) if (WANT[k] && !mine.done[k]) todo.push(k);
  if (!todo.length) {
    if (mine === next) bind(next); // (nothing left to bake: the bigger ones drawn now)
    return null;
  }
  PBR_BAKE.busy = true;
  job = bakeLayers(renderer, mine, todo)
    .catch((e) => {
      console.warn('pbr bake failed', e);
      return 0;
    })
    .finally(() => {
      job = null;
      // (the bigger arrays baked: drawn from now on; arrays dropped meanwhile freed)
      if (mine === next) bind(mine);
      else drop(mine);
      if (next) wantNew = true;
      PBR_BAKE.busy = wantNew;
      if (later != null) bakePBR(renderer, later).catch(() => {});
    });
  return job;
}

// the cache of baked procedural layers: IndexedDB, keyed by the bake's source and the layer's own
// numbers (an edit to either bakes it afresh). The source is the layer's own: the shared code round
// the layers' functions and its own function (a layer added, or another's edited, leaves the rest
// cached: with the whole source as the key, every layer was baked again, minutes on the laptop)
const fnv = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
/** The bake's source a layer is keyed by: the shared prelude and main(), and its own #if block. */
export function bakeSourceOf(k, frag = BAKE_FRAG) {
  const a = frag.indexOf('#if LAYER == 0'), z = frag.lastIndexOf('#endif');
  if (a < 0 || z < 0) return frag;
  const m = frag.slice(a, z).match(new RegExp(`#(?:el)?if LAYER == ${k}\\n([\\s\\S]*?)(?=#elif LAYER|$)`));
  return frag.slice(0, a) + (m ? m[1] : `#${k}`) + frag.slice(z) + BAKE_VERT;
}
const CACHE_V = PBR_LAYERS.map((_, k) => fnv(bakeSourceOf(k)));
const cacheKey = (k, size) => `${CACHE_V[k]}|${size}|${k}|${JSON.stringify(PBR_LAYERS[k])}`;
// (the layers kept in this browser's IndexedDB, ui/store.js; ?pbrCache=0: none)
const layersDb = () => (typeof indexedDB === 'undefined' || /[?&]pbrCache=0/.test(globalThis.location?.search ?? '') ? Promise.resolve(null) : openDb('fire-pbr', ['layers']));
async function cacheGet(keys) {
  const d = await layersDb();
  if (!d || !keys.length) return keys.map(() => null);
  return d.getMany('layers', keys).catch(() => keys.map(() => null));
}
async function cachePut(entries) {
  const d = await layersDb();
  if (!d || !entries.length) return;
  await d.putMany('layers', entries).catch(() => {}); // (a full disk: false; a private window: in memory; baked again next time)
}

function upload(renderer, rt, k, size, data) {
  const gl = renderer.getContext();
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(rt.texture).__webglTexture);
  // (through three's state: since r184 it caches the pixel storage, and a raw call would leave its cache wrong for the next upload)
  const ps = renderer.state.pixelStorei ? (n, v) => renderer.state.pixelStorei(n, v) : (n, v) => gl.pixelStorei(n, v);
  ps(gl.UNPACK_FLIP_Y_WEBGL, false);
  ps(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  ps(gl.UNPACK_ALIGNMENT, 4);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
  renderer.state.unbindTexture();
}

// the copy programs and the scans' images, made and fetched once at the start (while the scene
// loads), so a layer asked for later bakes at once instead of waiting behind the scene's compiles
let scanMat = null;
let warm = null;
function scanMats() {
  scanMat ??= [0, 1].map(
    (pass) =>
      new THREE.ShaderMaterial({
        vertexShader: BAKE_VERT,
        fragmentShader: SCAN_FRAG,
        defines: { PASS: pass },
        uniforms: { uAlb: { value: null }, uNH: { value: null }, uARM: { value: null }, uBase: { value: new THREE.Vector3() }, uMean: { value: new THREE.Vector3() }, uKeep: { value: 0.3 }, uAO: { value: 0.5 }, uFlat: { value: 0 }, uCalm: { value: 0 } },
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
  );
  return scanMat;
}
function prewarm(renderer) {
  if (warm) return warm;
  const quad = new THREE.PlaneGeometry(2, 2);
  const comp = new THREE.Scene();
  for (const m of scanMats()) {
    const q = new THREE.Mesh(quad, m);
    alwaysDrawn(q, 'a full-screen pass (a bake)');
    comp.add(q);
  }
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget((next ?? arrays).A, 0);
  const compiled = renderer.compileAsync(comp, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)).catch(() => {});
  renderer.setRenderTarget(was);
  warm = Promise.all([compiled, loadScans().catch(() => null)]).finally(() => quad.dispose());
  return warm;
}

async function bakeLayers(renderer, mine, todo) {
  await prewarm(renderer);
  const t0 = performance.now();
  const { size, A, B } = mine;
  // scanned sets (render/pbrScans.js) first, then the cache, then the procedural programs
  const scans = await loadScans(todo.map((k) => PBR_LAYERS[k].name), { size }).catch(() => new Map());
  const scanOf = PBR_LAYERS.map((l, k) => (todo.includes(k) ? scans.get(l.name) ?? null : null));
  const rest = todo.filter((k) => !scanOf[k]);
  const tScan = performance.now();
  const hits = await cacheGet(rest.map((k) => cacheKey(k, size)));
  const cached = new Map();
  rest.forEach((k, i) => hits[i]?.a?.length === size * size * 4 && cached.set(k, hits[i]));
  const proc = rest.filter((k) => !cached.has(k));
  const tCache = performance.now();
  const scanMat = scanMats();
  const mats = new Map();
  for (const k of proc) {
    const l = PBR_LAYERS[k];
    for (const pass of [0, 1])
      mats.set(
        k * 2 + pass,
        new THREE.ShaderMaterial({
          vertexShader: BAKE_VERT,
          fragmentShader: BAKE_FRAG,
          defines: { LAYER: k, PASS: pass },
          uniforms: {
            uBase: { value: new THREE.Vector3(...PBR_BASE_LINEAR[k]) },
            uTile: { value: l.tile },
            uRelief: { value: l.relief },
            uTexel: { value: 1 / size },
            uSeed: { value: 0.37 + k * 1.618 },
            uOne: { value: 1 },
            uOct: { value: 7 },
            uA: { value: A.texture },
            uLayer: { value: k },
          },
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        }),
      );
  }
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  alwaysDrawn(quad, 'a full-screen pass (a bake)');
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const all = [...mats.values()];
  if (all.length) {
    // every program compiled first, in parallel (KHR_parallel_shader_compile), for a render target
    const comp = new THREE.Scene();
    for (const m of all) {
      const q = new THREE.Mesh(quad.geometry, m);
      alwaysDrawn(q, 'a full-screen pass (a bake)');
      comp.add(q);
    }
    const was0 = renderer.getRenderTarget();
    renderer.setRenderTarget(A, 0);
    const pending = renderer.compileAsync(comp, cam);
    renderer.setRenderTarget(was0);
    await pending;
  }
  const tCompile = performance.now();
  const dispose = () => {
    for (const m of all) m.dispose();
    quad.geometry.dispose();
    disposeScans(scans);
  };
  if (arrays !== mine && next !== mine) {
    // (another size asked for meanwhile: it bakes these itself)
    dispose();
    return 0;
  }
  const was = renderer.getRenderTarget();
  const auto = renderer.autoClear;
  renderer.autoClear = false;
  const fresh = [];
  for (const k of todo) {
    const sc = scanOf[k];
    const hit = cached.get(k);
    if (hit) {
      upload(renderer, A, k, size, hit.a);
      upload(renderer, B, k, size, hit.b);
      continue;
    }
    const rec = sc ? null : { a: new Uint8Array(size * size * 4), b: new Uint8Array(size * size * 4) };
    for (const [pass, rt] of [[0, A], [1, B]]) {
      quad.material = sc ? scanMat[pass] : mats.get(k * 2 + pass);
      if (sc) {
        const u = quad.material.uniforms;
        u.uAlb.value = sc.albedo;
        u.uNH.value = sc.nh;
        u.uARM.value = sc.arm;
        u.uBase.value.set(...PBR_BASE_LINEAR[k]);
        u.uMean.value.set(...sc.mean);
        u.uFlat.value = PBR_LAYERS[k].flat;
        u.uCalm.value = PBR_LAYERS[k].calm;
      }
      renderer.setRenderTarget(rt, k);
      renderer.render(scene, cam);
      if (rec) renderer.readRenderTargetPixels(rt, 0, 0, size, size, pass ? rec.b : rec.a);
    }
    if (rec) fresh.push([cacheKey(k, size), rec]);
  }
  renderer.setRenderTarget(was);
  renderer.autoClear = auto;
  // the mip levels, once (three r169 binds an array target as TEXTURE_2D for this: it never makes them)
  const gl = renderer.getContext();
  for (const rt of [A, B]) {
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(rt.texture).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
  }
  dispose();
  for (const k of todo) {
    mine.done[k] = 1;
    if (mine === arrays) PBR_UNIFORMS.uPbrLRdy.value[k] = 1;
    // a scanned layer tiles at the scan's real size
    PBR_UNIFORMS.uPbrTile.value[k] = scanOf[k]?.tile ?? PBR_LAYERS[k].tile;
  }
  pbrTablesChanged();
  cachePut(fresh);
  const ms = performance.now() - t0;
  // (where the last bake's time went: the scans' images, the cache, the compiles, the drawing)
  PBR_BAKE.split = [tScan - t0, tCache - tScan, tCompile - tCache, performance.now() - tCompile].map(Math.round);
  Object.assign(PBR_BAKE, {
    ms: PBR_BAKE.ms + ms,
    last: ms,
    layers: PBR_BAKE.layers + todo.length,
    cached: PBR_BAKE.cached + cached.size,
    scanned: PBR_BAKE.scanned + todo.filter((k) => scanOf[k]).length,
    procedural: PBR_BAKE.procedural + proc.length,
  });
  PBR_UNIFORMS.bakeMs = PBR_BAKE.ms;
  PBR_UNIFORMS.scanned = PBR_BAKE.scanned;
  return ms;
}

/** The runtime sampling: triplanar, hex-tiled, from the baked arrays. */
export const PBR_GLSL = /* glsl */ `
#define PBR_N ${N}
#define PBR_CHAR ${PBR.char}.0
#define PBR_GLASS ${PBR.glass}.0
uniform highp sampler2DArray uPbrA;
uniform highp sampler2DArray uPbrB;
uniform float uPbrReady, uPbrHex, uPbrTri, uPbrMacro, uPbrMoss;
uniform int uPbr3;
uniform float uPbrLRdy[PBR_N];
uniform float uPbrTile[PBR_N];
uniform vec4 uPbrInfo[PBR_N];
uniform vec3 uPbrBase[PBR_N];
uniform float uPbrHexL[PBR_N];
uniform float uPbrDecalL[PBR_N];
uniform float uPbrHB[PBR_N];
uniform float uPbrPomL[PBR_N];
uniform float uPbrPomN;
uniform vec2 uPbrPomFade;
uniform vec4 uPbrPomW;
uniform highp sampler2D uDecE1;
uniform highp sampler2D uDecE2;
uniform vec4 uDecMap;
uniform float uDecOn;
uniform vec2 uDecSun;
struct PbrS { vec3 a; float h; vec3 n; float r; float m; };
// the normal the projections are weighted by, when not the shading normal (the voxel surface: the
// face's own where the smoothed normal leans far from it, as on what is left of a terrace's riser,
// which the top projection stretched into streaks); zero: the shading normal
vec3 pbrWN = vec3(0.0);
// towards the eye (world space), where the surface is in the world's frame: parallax occlusion on (zero: off)
vec3 pbrEye = vec3(0.0);
// the eye's distance (m; with pbrEye): the walls' parallax by it (FEAT-464)
float pbrEyeD = 0.0;

vec2 pbrH22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float pbrVN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = pbrH22(i).x, b = pbrH22(i + vec2(1.0, 0.0)).x, c = pbrH22(i + vec2(0.0, 1.0)).x, d = pbrH22(i + 1.0).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// one projection's lookup: hex-tiled (three taps at random offsets, blended by height) or plain.
// The taps are a loop whose count is known only when it runs (uPbr3: 3), so the compiler keeps one
// copy of its body instead of unrolling it: on D3D (ANGLE's HLSL compiler) every copy of every
// inlined call cost compile seconds, and a program took 2-5 s
void pbrTap(vec2 uv, vec2 dx, vec2 dy, float L, out vec4 A, out vec4 B) {
  int n = 1;
  vec2 bs = vec2(0.0);
  vec3 w = vec3(1.0, 0.0, 0.0);
  float sg = 0.0;
  // (uPbrHex 1: every layer marked; 0.5: only those marked 2, the ground's: uPbrHex × its mark over 0.75)
  float hexL = uPbrHexL[int(L + 0.5)];
  if (hexL > 0.5 && uPbrHex * hexL > 0.75) {
    vec2 s = uv * 2.0;
    vec2 sk = vec2(s.x, -0.57735027 * s.x + 1.15470054 * s.y) * 1.7320508;
    bs = floor(sk);
    vec3 t = vec3(fract(sk), 0.0);
    t.z = 1.0 - t.x - t.y;
    sg = step(0.0, -t.z);
    float s2 = 2.0 * sg - 1.0;
    w = vec3(-t.z * s2, sg - t.y * s2, sg - t.x * s2);
    n = uPbr3;
  }
  A = vec4(0.0); B = vec4(0.0);
  float ks = 0.0;
  for (int i = 0; i < n; i++) {
    vec2 o = n == 1 ? vec2(0.0) : pbrH22(bs + (i == 0 ? vec2(sg) : i == 1 ? vec2(sg, 1.0 - sg) : vec2(1.0 - sg, sg)));
    vec4 a = textureGrad(uPbrA, vec3(uv + o, L), dx, dy);
    float k = w[i] * (a.a + 0.2);
    k = k * k; k = k * k;
    A += a * k;
    B += textureGrad(uPbrB, vec3(uv + o, L), dx, dy) * k;
    ks += k;
  }
  A /= max(ks, 1e-12); B /= max(ks, 1e-12);
}

// the hex tap that shows most at uv (pbrTap's: its random offset), for the parallax's trace through it
vec2 pbrHexO(vec2 uv, float L) {
  float hexL = uPbrHexL[int(L + 0.5)];
  if (!(hexL > 0.5 && uPbrHex * hexL > 0.75)) return vec2(0.0);
  vec2 s = uv * 2.0;
  vec2 sk = vec2(s.x, -0.57735027 * s.x + 1.15470054 * s.y) * 1.7320508;
  vec2 bs = floor(sk);
  vec3 t = vec3(fract(sk), 0.0);
  t.z = 1.0 - t.x - t.y;
  float sg = step(0.0, -t.z);
  float s2 = 2.0 * sg - 1.0;
  vec3 w = vec3(-t.z * s2, sg - t.y * s2, sg - t.x * s2);
  return pbrH22(bs + (w.x >= w.y && w.x >= w.z ? vec2(sg) : w.y >= w.z ? vec2(sg, 1.0 - sg) : vec2(1.0 - sg, sg)));
}

// parallax occlusion on paths and paving (FEAT-335; render/groundBlend.js pomSteps, pomDepth): the top projection's
// uv moved to where the eye's ray (V: towards the eye, world space) meets the layer's height map, stepped down in
// uPbrPomN steps (a run-time bound: one copy of the body compiled) and refined between the last two; faded out where
// a texel is under a pixel (dx, dy: uv's footprint). A layer's depth in its tile's units (its relief over its tile).
// On walls too (FEAT-464, render/groundBlend.js wallPomDepth): a side projection's uv (as its tap reads it: f flips u),
// V in its plane's frame (x along u, y out of the face, z along v), n steps (uPbrPomW.x), the depth × k (by the eye's
// distance: full within uPbrPomW.y m, none past uPbrPomW.z). One call a pixel (the top or a wall): one copy compiled
vec2 pbrPom(vec2 uv, vec2 dx, vec2 dy, float L, vec3 V, int n, float k) {
  float depth = abs(uPbrPomL[int(L + 0.5)]) * k;
  if (n < 1 || depth <= 0.0 || V.y <= 0.05) return vec2(0.0);
  depth *= 1.0 - smoothstep(uPbrPomFade.x, uPbrPomFade.y, max(length(dx), length(dy)));
  if (depth <= 1e-5) return vec2(0.0);
  vec2 o = pbrHexO(uv, L);
  vec2 dir = -V.xz / max(V.y, 0.25) * depth;
  float stepD = 1.0 / float(n);
  float d = 0.0, prevD = 0.0, prevGap = 0.0;
  for (int i = 0; i <= n; i++) {
    float gap = (1.0 - textureGrad(uPbrA, vec3(uv + o + dir * d, L), dx, dy).a) - d;
    if (gap <= 0.0) {
      d = i == 0 ? 0.0 : mix(prevD, d, prevGap / max(prevGap - gap, 1e-5));
      break;
    }
    prevD = d; prevGap = gap;
    d = min(1.0, d + stepD);
  }
  return dir * d;
}

// where the triangle's layers meet (FEAT-335; render/groundBlend.js heightBlendK is its twin): a corner's layer by
// its weight and its height map there, biased by how high the layer sits: the higher wins over a narrow band
float pbrHB(float w, float h, float L) {
  return w > 0.0 ? pow(w, ${HEIGHT_BLEND.power.toFixed(1)}) * exp2(${HEIGHT_BLEND.sharp.toFixed(2)} * (h + uPbrHB[int(L + 0.5)])) : 0.0;
}

// the large scale (pbrMacro in render/pbr.js is its twin on the CPU), over the face's plane in
// metres: x the brightness wandering, y warm or cool, z a darker stain (damp, dirt), w a paler
// patch (bleached by the sun); tl: the tile's size (the brightness goes with the pattern's scale)
vec4 pbrMacroAt(vec2 wp, float tl) {
  vec2 mp = wp / tl;
  // (its five noises in one loop, as the decals': one copy of the noise compiled; the voxel
  // surface's program compiled in 7 s instead of 10 on D3D)
  vec2 NP[5] = vec2[5](mp * 0.23, mp * 0.71 + 3.1, wp * 0.11 + 11.0, wp * 0.37 + 5.3, wp * 1.3 + 1.1);
  float NV[5];
  for (int i = 0; i < uPbr3 + 2; i++) NV[i] = pbrVN(NP[i]);
  float v = NV[0] * 0.6 + NV[1] * 0.4;
  float warm = NV[2];
  float pn = NV[3] * 0.65 + NV[4] * 0.35;
  return vec4(v, warm, smoothstep(0.6, 0.78, pn), smoothstep(0.34, 0.2, pn));
}

// big surfaces must not read as one swatch: the large-scale variation in colour and roughness,
// and further off (a tile a few pixels across: q's footprint, dq, in tiles a pixel) the same
// surface at a quarter of its frequency blended in, its own large features breaking the repeat
void pbrMacroVary(inout PbrS s, int li, vec3 p, vec3 n, vec3 q, vec3 dqx, vec3 dqy, float scale) {
  vec3 an = abs(n);
  bool top = an.y >= an.x && an.y >= an.z, sx = an.x >= an.z;
  vec2 wp = top ? p.xz : sx ? p.zy : p.xy;
  vec4 M = pbrMacroAt(wp, uPbrTile[li] * scale);
  s.a *= 0.78 + 0.44 * M.x;
  s.a *= mix(vec3(0.96, 0.99, 1.02), vec3(1.04, 1.0, 0.94), M.y);
  s.a = mix(s.a, s.a * vec3(0.62, 0.6, 0.55), M.z * 0.7);
  // (bleached: paler and drier, towards a warm grey: never towards blue)
  const vec3 LUM = vec3(0.3, 0.59, 0.11);
  float lum = dot(s.a, LUM);
  s.a = mix(s.a, mix(s.a, lum * vec3(1.1, 1.02, 0.86), 0.35) * 1.15, M.w * 0.45);
  s.r = clamp(s.r * (0.92 + 0.16 * M.x) + 0.08 * M.z - 0.04 * M.w, 0.02, 1.0);
  float far = smoothstep(0.004, 0.03, max(length(dqx), length(dqy)));
  if (far > 0.01) {
    // (its brightness only, against the layer's mean: the hue stays the near texture's)
    vec2 uv = (top ? q.xz : sx ? q.zy : q.xy) * 0.25 + 0.31;
    vec2 gx = (top ? dqx.xz : sx ? dqx.zy : dqx.xy) * 0.25, gy = (top ? dqy.xz : sx ? dqy.zy : dqy.xy) * 0.25;
    float rel = dot(textureGrad(uPbrA, vec3(uv, float(li)), gx, gy).rgb, LUM) / max(dot(uPbrBase[li], LUM), 0.01);
    s.a *= mix(1.0, clamp(rel, 0.5, 1.6), far * 0.45);
  }
}

// triplanar: p the position and n the normal (unit) in the same space, scale × the tile; dpx, dpy:
// p's screen derivatives (taken by the caller, outside any loop: in one they are undefined). The
// three projections are one loop (as the taps, run-time bound: one copy of the body compiled)
PbrS pbrSampleD(float L, vec3 p, vec3 dpx, vec3 dpy, vec3 n, float scale) {
  PbrS s;
  int li = int(L + 0.5);
  if (uPbrReady < 0.5 || uPbrLRdy[li] < 0.5) {
    s.a = uPbrBase[li]; s.h = 0.5; s.n = n; s.r = 0.85; s.m = 0.0;
    return s;
  }
  float its = 1.0 / (uPbrTile[li] * scale);
  vec3 q = p * its;
  vec3 dqx = dpx * its, dqy = dpy * its;
  vec3 wn = dot(pbrWN, pbrWN) > 0.5 ? pbrWN : n;
  vec3 w = abs(wn); w = w * w; w = w * w;
  if (uPbrTri < 0.5) w = step(max(w.yzx, w.zxy), w);
  w /= (w.x + w.y + w.z);
  vec3 sgn = vec3(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0);
  vec4 A = vec4(0.0), B = vec4(0.0);
  vec3 nn = vec3(0.0);
  float tw = 0.0;
  // (parallax occlusion on what faces up, paths and paving: the top projection's uv moved, pbrPom; on what stands up,
  // the walls' brick and ashlar by the eye's distance, FEAT-464: the side projection it faces most)
  vec2 pom = vec2(0.0);
  int pomAx = -1;
  if (uPbrPomL[li] != 0.0 && dot(pbrEye, pbrEye) > 0.5) {
    vec2 pUv = q.xz, pGx = dqx.xz, pGy = dqy.xz;
    vec3 pV = pbrEye;
    int pN = 0;
    float pK = 1.0;
    if (uPbrPomL[li] > 0.0 && uPbrPomN > 0.5 && n.y > 0.5 && w.y > 0.03) {
      pomAx = 1;
      pN = int(uPbrPomN + 0.5);
    }
    else if (uPbrPomW.x > 0.5 && abs(n.y) < 0.5) {
      int wx = w.x >= w.z ? 0 : 2;
      pK = 1.0 - smoothstep(uPbrPomW.y, uPbrPomW.z, pbrEyeD);
      if (pK > 0.01 && w[wx] > 0.03) {
        float fx = wx == 2 ? -sgn.z : sgn.x;
        vec2 f = vec2(fx, 1.0);
        pomAx = wx;
        pN = int(uPbrPomW.x + 0.5);
        pUv = (wx == 0 ? q.zy : q.xy) * f;
        pGx = (wx == 0 ? dqx.zy : dqx.xy) * f;
        pGy = (wx == 0 ? dqy.zy : dqy.xy) * f;
        pV = wx == 0 ? vec3(pbrEye.z * fx, pbrEye.x * sgn.x, pbrEye.y) : vec3(pbrEye.x * fx, pbrEye.z * sgn.z, pbrEye.y);
      }
    }
    if (pomAx >= 0) pom = pbrPom(pUv, pGx, pGy, L, pV, pN, pK);
  }
  for (int ax = 0; ax < uPbr3; ax++) {
    float wa = w[ax];
    if (wa <= 0.03) continue;
    // (the plane's two axes: x zy, y xz, z xy; f flips u on the far faces)
    vec2 uv = ax == 0 ? q.zy : ax == 1 ? q.xz : q.xy;
    vec2 gx = ax == 0 ? dqx.zy : ax == 1 ? dqx.xz : dqx.xy;
    vec2 gy = ax == 0 ? dqy.zy : ax == 1 ? dqy.xz : dqy.xy;
    vec2 np = ax == 0 ? n.zy : ax == 1 ? n.xz : n.xy;
    float fx = ax == 2 ? -sgn.z : sgn[ax];
    vec2 f = vec2(fx, 1.0);
    // (the march's move: the top's in its own uv, a wall's in the flipped one its tap reads)
    if (ax == pomAx) uv += ax == 1 ? pom : pom * f;
    vec4 a, b;
    pbrTap(uv * f, gx * f, gy * f, L, a, b);
    vec3 tn = vec3(b.xy * 2.0 - 1.0, 0.0); tn.x *= fx; tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
    tn = vec3(tn.xy + np, abs(tn.z) * n[ax]);
    nn += (ax == 0 ? tn.zyx : ax == 1 ? tn.xzy : tn.xyz) * wa;
    A += a * wa; B += b * wa;
    tw += wa;
  }
  tw = max(1e-4, tw);
  A /= tw; B /= tw;
  s.a = A.rgb; s.h = A.a; s.r = B.z; s.m = B.w;
  s.n = normalize(nn + n * 1e-4);
  if (uPbrMacro > 0.5) pbrMacroVary(s, li, p, wn, q, dqx, dqy, scale);
  return s;
}
PbrS pbrSample(float L, vec3 p, vec3 n, float scale) { return pbrSampleD(L, p, dFdx(p), dFdy(p), n, scale); }

// weathering: dirt in the crevices (ao: the mesh's occlusion, 1 open) and near the ground, moss on what faces up
void pbrWeather(inout PbrS s, float L, vec3 pw, vec3 nw, float ao, float above, float dirtK, float mossK) {
  vec4 info = uPbrInfo[int(L + 0.5)];
  float cav = 1.0 - s.h;
  float dirt = info.z * dirtK * clamp(cav * 0.7 + (1.0 - ao) * 1.1 - 0.25, 0.0, 1.0);
  s.a = mix(s.a, s.a * vec3(0.5, 0.45, 0.38), dirt);
  s.r = mix(s.r, 1.0, dirt * 0.4);
  float gnd = info.z * dirtK * (1.0 - smoothstep(0.0, 0.8, above));
  s.a *= 1.0 - 0.45 * gnd;
  float up = smoothstep(0.3, 0.85, nw.y);
  float moss = 0.8 * info.y * mossK * uPbrMoss * up;
  if (moss > 0.01) {
    float mn = pbrVN(pw.xz * 1.3) * 0.65 + pbrVN(pw.xz * 5.1 + 7.0) * 0.35;
    moss *= smoothstep(0.62, 0.92, mn + cav * 0.4 + (1.0 - ao) * 0.4);
    float fine = pbrVN(pw.xz * 61.0 + pw.y * 13.0);
    vec3 mc = mix(vec3(0.05, 0.075, 0.018), vec3(0.11, 0.14, 0.035), fine);
    s.a = mix(s.a, mc, moss);
    s.r = mix(s.r, 0.95, moss);
    s.m *= 1.0 - moss;
    s.n = normalize(mix(s.n, nw, moss * 0.6));
  }
}

// a run down from h (a sill, the eaves): full under it, fading over len metres; none above it
float pbrRun(float h, float y, float len) { return h > 0.0 ? step(y, h) * (1.0 - smoothstep(0.0, len, h - y)) : 0.0; }
// a plume up from h (an opening's head, a flue): from just under it, fading over len metres
float pbrPlume(float h, float y, float len) { return h > 0.0 ? smoothstep(-0.15, 0.05, y - h) * (1.0 - smoothstep(0.0, len, y - h)) : 0.0; }

// the decals (render/decals.js; decalAt there is the masks' twin on the CPU), on what stands up
// (walls, posts, stacks): grime streaking down from the sills and the eaves, damp rising from the
// ground with algae in it (more on the shaded side and under a downpipe), soot in plumes above
// the flues always and above the openings as much as has burnt there, moss in the joints on the
// shaded side. Where they are comes from the map (render/decals.js: from the buildings and the
// simulation), looked up just in front of the face; the rest from the face's own height (its
// joints) and which way it faces. k: how much (the material's, × the layer's own)
void pbrDecal(inout PbrS s, float L, vec3 pw, vec3 nw, float above, float k) {
  int li = int(L + 0.5);
  k *= uPbrDecalL[li] * uDecOn;
  float vert = 1.0 - smoothstep(0.4, 0.75, abs(nw.y));
  // (soot settles on slopes too: a hood, the roof round a stack)
  float vs = 1.0 - smoothstep(0.8, 0.97, abs(nw.y));
  if (k * vs < 0.01) return;
  vec2 hn = normalize(nw.xz + vec2(1e-5));
  float along = dot(pw.xz, vec2(-hn.y, hn.x));
  float cav = 1.0 - s.h;
  // (its eight noises in one loop of a bound the compiler cannot see: one copy of the noise
  // compiled, not eight inlined: on D3D the decals took 2 s of a material's compile)
  vec2 NP[8] = vec2[8](pw.xz * 6.0 + pw.y * 2.0, pw.zx * 6.0 - pw.y * 2.0, vec2(along * 5.0, pw.y * 0.6), vec2(along * 17.0, pw.y * 1.8), vec2(along * 1.7, 0.5), vec2(along * 4.0, pw.y * 5.0), vec2(along * 3.0, pw.y * 1.4), vec2(along, pw.y) * 0.9 + 2.0);
  float NV[8];
  for (int i = 0; i < uPbr3 * 3 - 1; i++) NV[i] = pbrVN(NP[i]);
  vec2 jit = vec2(NV[0], NV[1]) - 0.5;
  vec2 m = (pw.xz + hn * 0.12 + jit * 0.16 - uDecMap.xy) * uDecMap.zw;
  vec4 e1 = vec4(0.0), e2 = vec4(0.0);
  if (m.x > 0.0 && m.y > 0.0 && m.x < 1.0 && m.y < 1.0) { e1 = texture(uDecE1, m); e2 = texture(uDecE2, m); }
  float shade = smoothstep(0.1, -0.6, dot(hn, uDecSun));
  float sn = NV[2] * 0.7 + NV[3] * 0.3;
  float grime = max(max(pbrRun(e1.r, pw.y, 1.1), pbrRun(e1.g, pw.y, 1.1)), 0.75 * pbrRun(e1.b, pw.y, 2.6));
  grime *= smoothstep(0.35, 0.75, sn + 0.12) * vert;
  float tide = 0.3 + 0.35 * NV[4] + 0.25 * shade + 0.7 * e1.a;
  float damp = (1.0 - smoothstep(tide * 0.55, tide, above)) * vert;
  float algae = damp * smoothstep(0.45, 0.8, NV[5] + 0.3 * shade + 0.3 * e1.a + 0.3 * cav);
  float soot = max(pbrPlume(e2.r, pw.y, 1.6), pbrPlume(e2.g, pw.y, 1.6)) * e2.a;
  soot = max(soot, pbrPlume(e2.b, pw.y, 1.2) * max(0.7, e2.a));
  soot = max(soot, e2.a * 0.35);
  soot *= smoothstep(0.1, 0.55, NV[6] + 0.3) * vs;
  float mj = vert * shade * smoothstep(0.5, 0.75, cav) * uPbrInfo[li].y * uPbrMoss * smoothstep(0.4, 0.7, NV[7]);
  s.a = mix(s.a, s.a * vec3(0.42, 0.39, 0.34), grime * 0.85 * k);
  s.r = mix(s.r, min(1.0, s.r + 0.1), grime * k);
  s.a = mix(s.a, s.a * vec3(0.6, 0.58, 0.52), damp * 0.6 * k);
  s.r = mix(s.r, s.r * 0.75, damp * 0.5 * k);
  s.a = mix(s.a, vec3(0.04, 0.055, 0.022) * (0.7 + 0.6 * sn), algae * 0.7 * k);
  s.a = mix(s.a, vec3(0.07, 0.1, 0.03) * (0.7 + 0.6 * sn), mj * 0.85 * k);
  s.r = mix(s.r, 0.95, max(algae * 0.5, mj) * k);
  s.a = mix(s.a, vec3(0.025, 0.022, 0.02), soot * 0.92 * k);
  s.r = mix(s.r, 0.95, soot * k);
  s.m *= 1.0 - soot * k;
}
`;

/**
 * The shader hooks of a MeshStandardMaterial: mode 'mesh' (one layer, uniforms of material())
 * or 'voxel' (render/worldSurface.js: per triangle up to three layers with their weights, the
 * simulation's colour, glow, wetness and char per vertex). hook: { head (GLSL after the library's
 * functions), body (at the end of the voxel pbrMain, on its s and nw) } or null.
 */
export function injectPBR(shader, mode, space = 'world', useUv = false, hook = null) {
  Object.assign(shader.uniforms, PBR_UNIFORMS, SETTLE_UNIFORMS);
  const voxel = mode === 'voxel';
  const objSpace = space === 'object' || space === 'scaled';
  // ('scaled': the object's own frame in its metres, however it is scaled: a box scaled to a plank shows the grain at its size)
  const scaled = space === 'scaled';
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPbrP;
varying vec3 vPbrN;
${useUv ? 'varying vec2 vPbrUv;' : ''}
${voxel ? 'attribute vec3 aPbrIds;\nattribute float aPbrCorner;\nattribute vec4 aPbrMisc;\nattribute float aPbrRoof;\nflat varying vec3 vPbrIds;\nvarying vec3 vPbrBary;\nvarying vec4 vPbrMisc;\nvarying float vPbrRoof;' : ''}`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
{
  vec4 pp = vec4(transformed, 1.0);
  vec3 pn = objectNormal;
  #ifdef USE_INSTANCING
  pp = instanceMatrix * pp;
  // (the normal by the inverse transpose, as three's own: an instance scaled unevenly, a tree's
  // segment long and thin, had its normals tilted up its length and the side textured from above)
  mat3 pim = mat3(instanceMatrix);
  pn = pim * (pn / vec3(dot(pim[0], pim[0]), dot(pim[1], pim[1]), dot(pim[2], pim[2])));
  #endif
  ${scaled ? 'vPbrP = pp.xyz * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vPbrN = pn;' : objSpace ? 'vPbrP = pp.xyz; vPbrN = pn;' : 'vPbrP = (modelMatrix * pp).xyz; vPbrN = mat3(modelMatrix) * pn;'}
  ${useUv ? 'vPbrUv = uv;' : ''}
  ${voxel ? 'vPbrIds = aPbrIds; vPbrBary = vec3(aPbrCorner < 0.5 ? 1.0 : 0.0, aPbrCorner > 0.5 && aPbrCorner < 1.5 ? 1.0 : 0.0, aPbrCorner > 1.5 ? 1.0 : 0.0); vPbrMisc = aPbrMisc; vPbrRoof = aPbrRoof;' : ''}
}`,
    );
  const uniformsMesh = voxel
    ? 'uniform float uPbrOn;'
    : 'uniform float uPbrLayer, uPbrScale, uPbrRough, uPbrMetal, uPbrNrm, uPbrGroundY, uPbrCut;\nuniform vec3 uPbrTint;\nuniform vec3 uPbrWeather;\nuniform mat4 modelMatrix;';
  // the sampled surface: for the voxels the triangle's layers blended (by the corners' weights
  // and the heights), char over it; for a mesh its one layer, tinted
  const main = voxel
    ? `
PbrS pbrMain(vec3 nw) {
  vec3 ids = vPbrIds, bw = vPbrBary;
  {
    // (the projections by the face where the smooth normal leans far off it)
    vec3 gN = cross(dFdx(vPbrP), dFdy(vPbrP));
    float gl = length(gN);
    if (gl > 1e-12) {
      gN /= gl;
      gN *= dot(gN, nw) < 0.0 ? -1.0 : 1.0;
      pbrWN = normalize(mix(nw, gN, smoothstep(0.92, 0.7, dot(gN, nw))));
    }
  }
  PbrS s;
  if (uPbrOn < 0.5) { s.a = vec3(1.0); s.h = 0.5; s.n = nw; s.r = 0.85; s.m = 0.0; return s; }
  pbrEye = normalize(cameraPosition - vPbrP); // (the world's frame: parallax occlusion on paths and paving)
  pbrEyeD = length(cameraPosition - vPbrP);
  // the triangle's layers (each once: a corner of the same layer adds its weight to the first),
  // blended by weight and height, and the char: one loop over them, so pbrSampleD is compiled once
  vec3 lw;
  if (uPbrTri < 0.5) lw = bw.x >= bw.y && bw.x >= bw.z ? vec3(1.0, 0.0, 0.0) : bw.y >= bw.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  else lw = vec3(bw.x + (ids.y == ids.x ? bw.y : 0.0) + (ids.z == ids.x ? bw.z : 0.0), ids.y == ids.x ? 0.0 : bw.y + (ids.z == ids.y ? bw.z : 0.0), ids.z == ids.x || ids.z == ids.y ? 0.0 : bw.z);
  // (a pane against its wall: a crisp edge, not a blur across the triangle: the weights to the 32nd)
  bool glass = ids.x == PBR_GLASS || ids.y == PBR_GLASS || ids.z == PBR_GLASS;
  float ch = vPbrMisc.z;
  vec3 dpx = dFdx(vPbrP), dpy = dFdy(vPbrP);
  s.a = vec3(0.0); s.h = 0.0; s.n = vec3(0.0); s.r = 0.0; s.m = 0.0;
  PbrS c = s;
  float ks = 0.0, kTop = -1.0, Ltop = ids.x;
  for (int i = 0; i <= uPbr3; i++) {
    float L;
    if (i < 3) {
      if (lw[i] <= 0.0) continue;
      L = ids[i];
    } else {
      if (ch <= 0.02) break;
      L = PBR_CHAR;
    }
    PbrS t = pbrSampleD(L, vPbrP, dpx, dpy, nw, 1.0);
    if (i == 3) { c = t; break; }
    // (×4: the same ratios, kept clear of underflow at the 32nd power)
    // (a pane by the corners' weights alone, not the wall's relief: by the brick's mortar and pits
    // the glass's edge wandered out past the window frames as irregular blue blotches)
    // (the ground's layers by their height maps where they meet: pbrHB, FEAT-335)
    float k = lw[i] * 5.0;
    if (glass) { k = k * k; k = k * k; k = k * k; k = k * k; k = k * k; }
    else k = pbrHB(lw[i], t.h, L);
    s.a += t.a * k; s.h += t.h * k; s.r += t.r * k; s.m += t.m * k; s.n += t.n * k;
    ks += k;
    if (k > kTop) { kTop = k; Ltop = L; }
  }
  ks = max(ks, 1e-30);
  s.a /= ks; s.h /= ks; s.r /= ks; s.m /= ks;
  // (the normal's sum scaled down before its length is taken: a pane's weights reach 5^32, their
  // square passed the float's range in normalize, the normal came out nothing and the light NaN.
  // The stream's bed against its water (whose layer is glass) went NaN, and the water, which shows
  // the scene behind it, drew black)
  s.n = normalize(s.n / ks + nw * 1e-5);
  ids.x = Ltop;
  // (vPbrMisc: x the mesh's occlusion, y metres above the ground, z char, w wet)
  pbrWeather(s, ids.x, vPbrP, nw, vPbrMisc.x, vPbrMisc.y, 1.0, 1.0);
  pbrDecal(s, ids.x, vPbrP, nw, vPbrMisc.y, 1.0);
  {
    // the settled layer baked (render/settleCover.js; the live patches' areas their own): its colour as it is, not tinted by the voxel's
    vec3 vc = max(vColor.rgb, vec3(0.05));
    vec3 sa = s.a * vc;
    settleCover(sa, s.r, s.m, vPbrP, nw, 1.0, 1.0);
    s.a = sa / vc;
  }
  if (ch > 0.02) {
    // (the vertex colour, which multiplies the albedo after this, carries no char: the char's own albedo)
    s.a = mix(s.a, c.a / max(vColor.rgb, vec3(0.05)), ch);
    s.r = mix(s.r, c.r, ch);
    s.n = normalize(mix(s.n, c.n, ch));
    s.h = mix(s.h, c.h, ch);
    s.m *= 1.0 - ch;
  }
  // wet: a sheen, water standing in the hollows first
  float wet = vPbrMisc.w;
  if (wet > 0.01) {
    float pool = smoothstep(0.6, 1.0, wet + (0.5 - s.h) * 0.8);
    s.r = mix(s.r, 0.12, wet) * (1.0 - 0.7 * pool);
    s.n = normalize(mix(s.n, nw, pool));
  }
  // (a hook of the surface's own at the end: render/roadIce.js, the road's water, ice and frost)
  ${hook?.body ?? ''}
  return s;
}`
    : `
PbrS pbrMain(vec3 nw) {
  PbrS s;
  ${useUv ? `{
    // the mesh's uv, in metres: one projection
    int li = int(uPbrLayer + 0.5);
    vec2 uv = vPbrUv / (uPbrTile[li] * uPbrScale);
    if (uPbrReady < 0.5 || uPbrLRdy[li] < 0.5) { s.a = uPbrBase[li]; s.h = 0.5; s.n = nw; s.r = 0.85; s.m = 0.0; }
    else {
      vec4 A, B;
      pbrTap(uv, dFdx(uv), dFdy(uv), uPbrLayer, A, B);
      s.a = A.rgb; s.h = A.a; s.r = B.z; s.m = B.w;
      vec3 tn = vec3(B.xy * 2.0 - 1.0, 0.0); tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
      // (the tangent frame from the screen-space derivatives)
      vec3 dp1 = dFdx(vPbrP), dp2 = dFdy(vPbrP);
      vec2 du1 = dFdx(uv), du2 = dFdy(uv);
      vec3 T = normalize(dp1 * du2.y - dp2 * du1.y);
      vec3 Bt = normalize(cross(nw, T));
      T = cross(Bt, nw);
      s.n = normalize(T * tn.x + Bt * tn.y + nw * tn.z);
    }
  }` : `${objSpace ? '' : 'pbrEye = normalize(cameraPosition - vPbrP); pbrEyeD = length(cameraPosition - vPbrP);'}\ns = pbrSample(uPbrLayer, vPbrP, nw, uPbrScale);`}
  s.n = normalize(mix(nw, s.n, uPbrNrm));
  vec3 pw = ${scaled ? '(modelMatrix * vec4(vPbrP / vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)), 1.0)).xyz' : objSpace ? '(modelMatrix * vec4(vPbrP, 1.0)).xyz' : 'vPbrP'};
  vec3 nWorld = ${objSpace ? 'normalize(mat3(modelMatrix) * nw)' : 'nw'};
  pbrWeather(s, uPbrLayer, pw, nWorld, 1.0, pw.y - uPbrGroundY, uPbrWeather.x, uPbrWeather.y);
  pbrDecal(s, uPbrLayer, pw, nWorld, pw.y - uPbrGroundY, uPbrWeather.z);
  s.a *= uPbrTint;
  s.r *= uPbrRough;
  if (uPbrMetal >= 0.0) s.m = uPbrMetal;
  // the settled layer baked (render/settleCover.js), as much as the material takes the dirt
  settleCover(s.a, s.r, s.m, pw, nWorld, min(1.0, uPbrWeather.x), 0.0);
  return s;
}`;
  const toView = objSpace ? 'normalize((viewMatrix * vec4(mat3(modelMatrix) * pbr.n, 0.0)).xyz)' : 'normalize((viewMatrix * vec4(pbr.n, 0.0)).xyz)';
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPbrP;
varying vec3 vPbrN;
${useUv ? 'varying vec2 vPbrUv;' : ''}
${voxel ? 'flat varying vec3 vPbrIds;\nvarying vec3 vPbrBary;\nvarying vec4 vPbrMisc;\nvarying float vPbrRoof;' : ''}
${uniformsMesh}`,
    )
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
${PBR_GLSL}
${SETTLE_GLSL}
${hook?.head ?? ''}
${main}`)
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
vec3 pbrNw = normalize(vPbrN) * (gl_FrontFacing ? 1.0 : -1.0);
PbrS pbr = pbrMain(pbrNw);
${voxel ? '' : '// (a cut-out material, the net: open where its height is low; a uniform, so one program for all)\nif (pbr.h < uPbrCut) discard;'}
diffuseColor.rgb *= pbr.a;
float pbrAO = mix(1.0, smoothstep(0.0, 0.7, pbr.h), uPbrInfo[${voxel ? 'int(vPbrIds.x + 0.5)' : 'int(uPbrLayer + 0.5)'}].x * ${voxel ? 'uPbrOn' : '1.0'})${voxel ? ' * mix(0.35, 1.0, vPbrMisc.x)' : ''};`,
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= pbr.r;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = pbr.m;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = ${toView};`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= pbrAO;\nreflectedLight.indirectSpecular *= pbrAO;' + (voxel ? PBR_ROOF_GLSL : ''));
}

/**
 * Under a roof (vPbrRoof: the share of the columns round a vertex covered over it, render/
 * worldSurface.js roofShare) the sky's light comes in only through the windows and doors, bounced
 * off the walls and floors: less of it, and grey-warm, not the sky's blue (the furnished house's
 * shadowed walls were a saturated indigo under the sky's image-based light).
 */
export const PBR_ROOF_GLSL = `
{
  // (not a pane: from inside it shows the daylight beyond it, not a dark wall)
  float pbrIn = clamp(vPbrRoof, 0.0, 1.0) * (vPbrIds.x == PBR_GLASS || vPbrIds.y == PBR_GLASS || vPbrIds.z == PBR_GLASS ? 0.0 : 1.0);
  vec3 idl = reflectedLight.indirectDiffuse;
  reflectedLight.indirectDiffuse = mix(idl, vec3(dot(idl, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.9), 0.85 * pbrIn) * (1.0 - 0.25 * pbrIn);
  vec3 isp = reflectedLight.indirectSpecular;
  reflectedLight.indirectSpecular = mix(isp, vec3(dot(isp, vec3(0.2126, 0.7152, 0.0722))), 0.85 * pbrIn) * (1.0 - 0.5 * pbrIn);
}`;

const toColor = (c) => (c == null ? new THREE.Color(1, 1, 1) : c.isColor ? c.clone() : Array.isArray(c) ? new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace) : new THREE.Color(c));
const compileFns = new Map();
/** One onBeforeCompile per variant (space × uv), shared by every material of it: one program each. */
function compileFn(space, useUv) {
  const key = `${space}|${useUv}`;
  if (!compileFns.has(key)) {
    const fn = function (shader, renderer) {
      Object.assign(shader.uniforms, this.userData.pbrUniforms);
      injectPBR(shader, 'mesh', space, useUv);
      // (drawn by another renderer: its own copies of the textures and tables, pbrContext; one given to the
      // material, else the renderer's own (pbrDrawsWith: the editor stage's, PLAN3 HL), the layer asked for)
      const R = this.userData.pbrCtx || !renderer ? null : DRAWS_WITH.get(renderer);
      const C = this.userData.pbrCtx ?? R?.ctx;
      if (C) Object.assign(shader.uniforms, C.uniforms);
      if (R) R.ctx.want(this.userData.pbr), R.fill?.();
    };
    compileFns.set(key, fn);
  }
  return compileFns.get(key);
}

/** A material of the library: see the top of this file. */
export function material(name, opts = {}) {
  const k = PBR[name];
  if (k === undefined) throw new Error(`pbr.material: no material '${name}' (one of: ${PBR_NAMES.join(', ')})`);
  pbrWant(k);
  const l = PBR_LAYERS[k];
  const glass = name === 'glass';
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 1,
    transparent: opts.transparent ?? glass,
    opacity: opts.opacity ?? (glass ? 0.3 : 1),
    side: opts.side ?? THREE.FrontSide,
    depthWrite: !(opts.transparent ?? glass),
  });
  m.name = `pbr:${name}`;
  m.userData.pbr = name;
  m.userData.pbrOpts = opts; // (what it was made with: a file keeps it as its region's look, objects/bakedObjects.js lookOf)
  m.userData.pbrUniforms = {
    uPbrLayer: { value: k },
    uPbrScale: { value: opts.scale ?? 1 },
    uPbrRough: { value: opts.roughness ?? 1 },
    uPbrMetal: { value: opts.metalness ?? -1 },
    uPbrNrm: { value: opts.normalScale ?? 1 },
    uPbrGroundY: { value: opts.groundY ?? -1e6 },
    uPbrTint: { value: toColor(opts.color) },
    uPbrWeather: { value: new THREE.Vector3(opts.dirt ?? 1, opts.moss ?? 1, opts.decal ?? 1) },
    uPbrCut: { value: opts.cutout ?? (name === 'net' ? 0.12 : -1) },
  };
  const space = opts.space === 'object' || opts.space === 'scaled' ? opts.space : 'world';
  const useUv = !!opts.uv;
  patchShader(m, 'pbr:1232', compileFn(space, useUv));
  m.customProgramCacheKey = () => `pbr|${space}|${useUv}`;
  if (opts.context) (m.userData.pbrCtx = opts.context), opts.context.want(name);
  // (metalness 1 above: the shader's own value takes its place; for one with no metal parts it is 0)
  if (!l.metal && opts.metalness == null) m.userData.pbrUniforms.uPbrMetal.value = -1;
  return m;
}

// ---- the layers for another WebGL context (PLAN3 GE: the Objects' stage is a renderer of its own; the baked
// arrays are the world's render targets, which another context cannot read: black there) ----
const pixelsCache = new Map();
/** Bake layer k if it is not (the world's renderer), within ms. → baked. */
export async function pbrEnsure(renderer, k, ms = 8000) {
  if (typeof k === 'string') k = PBR[k];
  if (k === undefined) return false;
  pbrWant(k);
  const t0 = Date.now();
  while (arrays && !arrays.done[k] && Date.now() - t0 < ms) {
    const j = pbrTick(renderer) ?? job;
    if (j) await Promise.race([j, new Promise((r) => setTimeout(r, ms))]);
    else await new Promise((r) => setTimeout(r, 40));
  }
  return !!arrays?.done[k];
}
/** Box-filtered to a smaller power of two (RGBA bytes, s → t). */
function shrink(px, s, t) {
  if (t >= s) return px;
  const f = s / t, out = new Uint8Array(t * t * 4);
  for (let y = 0; y < t; y++)
    for (let x = 0; x < t; x++)
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) v += px[((y * f + j) * s + x * f + i) * 4 + c];
        out[(y * t + x) * 4 + c] = Math.round(v / (f * f));
      }
  return out;
}
/** A layer's baked textures as plain bytes (rows as the texture's: t = 0 first), size texels a side at most. */
export async function pbrLayerPixels(renderer, name, size = 256) {
  const k = typeof name === 'string' ? PBR[name] : name;
  if (k === undefined || !renderer) return null;
  if (!(await pbrEnsure(renderer, k))) return null;
  const a = arrays;
  const key = `${k}|${size}|${a.size}|${a.A.texture.uuid}`;
  if (pixelsCache.has(key)) return pixelsCache.get(key);
  const out = readLayer(renderer, k, size);
  pixelsCache.set(key, out);
  return out;
}
/** Layer k's bytes read back from the arrays drawn, now (no bake, no wait, not cached): null if it is not baked there. */
function readLayer(renderer, k, size) {
  const a = arrays;
  if (!a || !a.done[k]) return null;
  const s = a.size;
  const read = (rt) => {
    const buf = new Uint8Array(s * s * 4);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(rt, k);
    renderer.readRenderTargetPixels(rt, 0, 0, s, s, buf);
    renderer.setRenderTarget(was);
    return buf;
  };
  const t = Math.min(size, s);
  return { size: t, A: shrink(read(a.A), s, t), B: shrink(read(a.B), s, t), k, tile: PBR_LAYERS[k].tile, relief: PBR_LAYERS[k].relief ?? 0.004, base: PBR_LAYERS[k].base };
}
/** The textures and tables for another renderer: its layers filled as they are wanted (pbrContextFill). */
export function pbrContext(size = 256) {
  const mk = () => {
    const t = new THREE.DataArrayTexture(new Uint8Array(size * size * 4 * N), size, size, N);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const C = {
    size,
    wanted: new Set(),
    filled: new Set(),
    uniforms: {
      uPbrA: { value: mk() },
      uPbrB: { value: mk() },
      uPbrReady: { value: 1 },
      uPbrLRdy: { value: PBR_LAYERS.map(() => 0) },
      uPbrTile: { value: PBR_UNIFORMS.uPbrTile.value },
      uPbrInfo: { value: PBR_UNIFORMS.uPbrInfo.value },
      uPbrBase: { value: PBR_UNIFORMS.uPbrBase.value },
      uPbrHexL: { value: PBR_UNIFORMS.uPbrHexL.value },
      uPbrDecalL: { value: PBR_UNIFORMS.uPbrDecalL.value },
      uDecE1: { value: emptyMap() },
      uDecE2: { value: emptyMap() },
      uDecOn: { value: 0 },
    },
    want(name) {
      const k = PBR[name];
      if (k !== undefined) C.wanted.add(k);
    },
  };
  return C;
}
/**
 * What each fill read back (WP-GPUWORLD3): { layer, k, size, from (the baker's arrays' size), mean (the colour bytes'
 * mean, 0..255), extreme (their share at 0 or 255), first (the first four texels' bytes), base (the layer's mean colour,
 * linear), bad }. In the console: `(await import('/src/render/pbr.js')).PBR_FILL_LOG`.
 */
export const PBR_FILL_LOG = [];
/** The colour bytes of RGBA pixels: their mean (r, g, b, 0..255) and the share at 0 or 255. */
export function pixelStats(px) {
  const m = [0, 0, 0];
  let ext = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const v = px[i + c];
      m[c] += v;
      if (v === 0 || v === 255) ext++;
    }
    n++;
  }
  return { mean: m.map((v) => Math.round(v / Math.max(1, n))), extreme: ext / Math.max(1, n * 3) };
}
/**
 * Where the fill stands (WP-GPUWORLD3, sixth pass), after each pbrContextFill: wanted, filled, ready (layer names),
 * pending (wanted, not filled: not baked yet, or baked and over this call's budget), baked (wanted and baked in the arrays
 * drawn), the arrays' size and the bigger ones' baking (next), busy (a bake under way), kicked (times a stalled bake was
 * started again), calls. In the console: `(await import('/src/render/pbr.js')).PBR_FILL_STATE`.
 */
export const PBR_FILL_STATE = { wanted: [], filled: [], ready: [], pending: [], baked: 0, arrays: null, next: null, busy: false, kicked: 0, calls: 0 };
/**
 * The layers another renderer's context wants, read back from the world's renderer and put in. → how many new.
 * By default each layer not baked yet is waited for (pbrLayerPixels: up to 8 s each; the editor stage's pictures wait on
 * it). opts.wait false (the WebGPU world, render/view.js nodePbrFill) never waits for a bake (WP-GPUWORLD3, sixth pass:
 * waiting up to 8 s for each layer not yet baked, one after another, left four of the voxel surface's ~40 layers in after
 * 50 s and the rest drawn as their mean colour): every wanted layer
 * is asked of the baker (pbrWant) and a stalled bake started again (wanted, not baked, no bake under way: wantNew set,
 * pbrTick), then only the layers baked in the arrays drawn are read back, within opts.budgetMs (at least one a call);
 * the rest at the next call. A layer is marked ready (uPbrLRdy) only once its bytes are in: until then its mean colour
 * is drawn (tslMaterials.js pbrLookup).
 * opts.badExtremeShare (gpuPath.json pbrContext): a layer read back with that share of its colour bytes at 0 or 255 is
 * taken as misread: not marked ready (its mean colour drawn), logged.
 */
export async function pbrContextFill(C, renderer, opts = {}) {
  const now = opts.wait === false;
  const budget = opts.budgetMs ?? Infinity;
  const todo = [...C.wanted].filter((k) => !C.filled.has(k));
  if (now) for (const k of todo) pbrWant(k);
  if (now && arrays && !job) {
    const mine = next ?? arrays;
    let stalled = false;
    for (let k = 0; k < N; k++) if (WANT[k] && !mine.done[k]) stalled = true;
    if (stalled && !wantNew) {
      wantNew = true;
      PBR_FILL_STATE.kicked++;
    }
    if (stalled) pbrTick(renderer);
  }
  const t0 = performance.now();
  let n = 0;
  for (const k of todo) {
    if (now && !arrays?.done[k]) continue;
    if (n > 0 && performance.now() - t0 > budget) break;
    const px = now ? readLayer(renderer, k, C.size) : await pbrLayerPixels(renderer, k, C.size);
    if (!px || px.size !== C.size) continue;
    const st = pixelStats(px.A);
    const bad = opts.badExtremeShare != null && st.extreme >= opts.badExtremeShare;
    PBR_FILL_LOG.push({ layer: PBR_LAYERS[k].name, k, size: px.size, from: arrays?.size ?? null, mean: st.mean, extreme: +st.extreme.toFixed(3), first: Array.from(px.A.slice(0, 16)), base: PBR_BASE_LINEAR[k], bad, ms: Math.round(performance.now() - t0) });
    if (bad) {
      console.warn(`pbr layers for WebGPU: ${PBR_LAYERS[k].name} read back misread (${Math.round(st.extreme * 100)}% of its colour bytes at 0 or 255, mean ${st.mean}): its mean colour drawn`);
      C.filled.add(k);
      continue;
    }
    for (const [u, src] of [['uPbrA', px.A], ['uPbrB', px.B]]) {
      const t = C.uniforms[u].value;
      t.image.data.set(src, k * C.size * C.size * 4);
      // (only this layer uploaded again, not all ~40: three's layerUpdates)
      if (now) t.addLayerUpdate?.(k);
      t.needsUpdate = true;
    }
    C.uniforms.uPbrLRdy.value[k] = 1;
    C.filled.add(k);
    n++;
  }
  const name = (k) => PBR_LAYERS[k].name;
  const wanted = [...C.wanted];
  Object.assign(PBR_FILL_STATE, {
    wanted: wanted.map(name),
    filled: [...C.filled].map(name),
    ready: wanted.filter((k) => C.uniforms.uPbrLRdy.value[k]).map(name),
    pending: wanted.filter((k) => !C.filled.has(k)).map(name),
    baked: wanted.filter((k) => arrays?.done[k]).length,
    arrays: arrays?.size ?? null,
    next: next?.size ?? null,
    busy: !!job,
    calls: PBR_FILL_STATE.calls + 1,
  });
  return n;
}

// ---- a renderer that draws every library material with a context's copies (PLAN3 HL: the editor stage) ----
let STAGE_CTX = null;
/** The editor stage's copies of the layers (one, shared by its views: the Objects', the Rig's, the pictures'). */
export const pbrStageContext = () => (STAGE_CTX ??= pbrContext(256));
const DRAWS_WITH = new WeakMap(); // renderer → { ctx, fill }
/**
 * Every material() drawn by this renderer (not the world's: another WebGL context) drawn with ctx's copies of the
 * baked layers, whatever made it (render/objectFiles.js, a vehicle's mesh, an imported model's looks): its layer
 * asked for as it compiles, and fill() called to read the ones wanted back from the world's renderer.
 * → a Promise of the fill running now (null none): what a picture waits for (render/stage.js thumb).
 */
export function pbrDrawsWith(renderer, ctx, world) {
  let running = null;
  const R = {
    ctx,
    get pending() {
      return running;
    },
    fill() {
      if (running) return running;
      const w = world?.();
      if (!w || [...ctx.wanted].every((k) => ctx.filled.has(k))) return null;
      const size = ctx.wanted.size;
      running = pbrContextFill(ctx, w)
        .catch(() => 0)
        .finally(() => {
          running = null;
          // (layers asked for while it ran: once more)
          if (ctx.wanted.size !== size) R.fill();
        });
      return running;
    },
  };
  DRAWS_WITH.set(renderer, R);
  return R;
}
/** What a renderer draws with (pbrDrawsWith), or null. */
export const pbrDrawnWith = (renderer) => DRAWS_WITH.get(renderer) ?? null;

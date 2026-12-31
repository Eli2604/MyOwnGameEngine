/**
 * A building read from its file (FEAT-200, PLAN3 GZ, package V): a 📦 object of the library (public/library/objects/<id>/)
 * whose parts (roof covering, rafters, wall framing and infill, plaster, floors and joists, window glass and frames,
 * doors, chimney, stairs) each carry their sim material, voxelized part by part from its mesh at the world's voxel
 * size (models/meshVoxels.js): a timber frame burns, the brick stands, the glass breaks, the tiles fall. Its voxels are
 * the world's, drawn as the world's (render/worldSurface.js), as the code-built buildings' were.
 *
 * A part's tags say what else it is in the world (objects/pieces.js tags, lower case):
 *   anchored        it never falls (a slab, a wall on its footing)
 *   cover           a covering (a roof's tiles, shingles): where it shares a voxel with what it lies on, the voxel is it
 *   studs           a stud partition (world/gen/building/buildingDesign.js studWall): its timber studs laid in its gap when voxelized
 *                   (models/meshVoxels.js layStuds; failure.json studWall.stud), not in its file
 *   finish:<name>   not voxels of its own: the surface of the voxels of its material it lies on is drawn as <name> (a room's plaster
 *                   over its brick: models/voxelizer.js mode 'finish')
 *   ctx.colors      { <part name>: colour }: its colour the scene's (a city building's walls by its seed)
 *   vary:<0..1>     its colour's noise (else the world's for its material)
 *   moisture:<kg/kg> its water (else its material's: pine's 0.45 is a living tree's; a house's dried timber 0.12)
 *   fill:<0..1>     its voxels a share of those it covers, at random (a woodpile's logs)
 *   surface:<look>  its own voxels' surface drawn as <look> (a carrier's painted steel: models/voxelizer.js `finish`)
 *   hull            a ship's shell (models/voxelizer.js `hull`: the sea keeps out of it)
 *   (a part's `when`: shown under that condition on the ctx, src/rig/rigLayout.js layoutHolds; a village prop's count)
 *   density:<0..1>  its share of what its mesh holds (a frame of posts and boards drawn as its box: a mill's hurst)
 *   fill            only where the world is empty (a footing down into a bank wherever it is lower)
 *   hidden          voxels not drawn (a mill's axle: drawn turning by its own model)
 *   drawn           not voxels at all: the world draws it itself (a mill's wheel: render/waterworks.js)
 *   carve           air: what the world has there is cleared before the building is laid (a church's nave cut into
 *                   its hill, its crypt's stairwell): never its own parts
 *
 *   doors           many doors' leaves (a city building's): each `door` point with a `leaf` ([half x, height, half z])
 *                   is a door of the world, its voxels this part's in that box
 *   door:<name>     a door of the world (sim's doors: it opens, shuts, burns through) named <name>
 *                   (its `door` point whose `door` is that name, read in any case, gives its name as the world
 *                   knows it and its `locked`, `key` and `style`: the office block's locked 'Lab door', a security door)
 *
 * Its layout (the entry's `layout`: FEAT-206 R3, src/rig/rigLayout.js; PLAN3 HI):
 *   parts   a piece stored once (a timber, a pane, a window frame's member, a door) laid in wherever the table says
 *           ({ object, into, frame, at, rot (°), scale, repeat, mirror, when, tags }), its parts joined to the building's
 *           part `into` names (else the piece's own part names), its `tags` added to that part's; or a code model laid
 *           in ({ model: 'livingRoom' | 'bedroom' | 'bed', room: { x0, x1, z0, z1, f } }: the furniture, until
 *           furniture files exist: world/gen/building/furniture.js); or a piece of furniture placed as a body ({ model: 'piece',
 *           kind, at, yaw (°), o: its options, "$name" the ctx's, "$seed+1" }: files/furniturePieces.js; buildingFurniture);
 *           or a shape ({ shape: 'box' | 'cylinder' | 'wedge', …, material, color }: sized by the ctx's numbers, laid as
 *           the voxelizer's prims after the rest: src/rig/rigLayout.js layoutShapes; FEAT-235 W2, models/layoutModel.js).
 *           An entry of data only (`main` null, no files: its shapes and pieces are it) is read with no mesh of its own
 *   points  its named points: `ignite` (where its fire starts: { at, radius, power, materials }), door, seat, spawn,
 *           heater, lookout, axle …; `origin`: where its maker's origin is (a building made about its floor, its
 *           footing below: its prims and points are given back in that frame, as its scenes place it)
 *   ctx     what a scene says of it (a mill's { high, race }): its layout's `when` read against it; `open`: the names of
 *           its doors that stand open at the start (a temple's great door); `rigs`: { door name: 'double' | 'sliding' } the
 *           rig a door is drawn and opened on (a temple's great double door: render/doors.js, sim/doorWalk.js; its
 *           `door` point's `rig` says the same)
 *   spaces  its floor plan's rooms ({ type: 'room', min, max, storey })
 *   The older table, an array [{ id, at, rot (radians), scale, part }] (the tiled shed's), is read as parts.
 *
 *   type 'building', params { id }     the scene's object
 *   loadBuildingFiles(ids)             read before a scene is built (the browser; node reads them when asked)
 *   BUILDING_FILES                     the files the world's buildings are (main.js reads them at start)
 *   ENTRY_FILES, objectEntry(id)       files whose entry alone a model reads (not their mesh: the scanned statue's solid
 *                                      cells, library/models/statue.json); read with the buildings (node: from the disk when asked)
 *   registerBuildingFile(id, entry, files)  a file kept in memory (the house generator's: world/gen/building/houseGenerator.js)
 *   buildingRig(id), buildingIgnite(id, ctx)  its entry (its layout); where its fire starts (its `ignite` point)
 *   buildingPoints(id, type, ctx)      its layout's points of a type, in its maker's frame (its `origin` taken off)
 *   buildingFurniture(id, ctx)         its furniture pieces placed (bodies: sim/furniture.js), in its maker's frame
 *   buildingDrawing(id, ctx)           its drawing part by part (its `drawing` point's pieces, its instances): the village's
 */
import { meshParts, voxelMemo } from './meshVoxels.js';
import { readGlbMesh } from '../objects/glbRead.js';
import { resolveObjectId, objectPath } from '../objects/libraryIds.js';
import { layoutParts, layoutPoints, readParts, layoutHolds, layoutShapes } from '../rig/rigLayout.js';
import { livingRoomPrims, bedroomPrims, bedPrims } from '../world/gen/building/furniture.js';
import { placed as placedPiece } from '../files/furniturePieces.js';
import { pieceLightsFromEntry } from '../rig/pieceLightWorld.js';
import { PRIM_FILES } from './generatedFiles.js';
import VOXELS from '../files/rules/buildingVoxels.json' with { type: 'json' };

/** The claim grids kept between builds (FEAT-220: a city's buildings rebuilt read their voxels' claims kept; rules/buildingVoxels.json). */
const MEMO = voxelMemo(VOXELS.memoCells);

/** The houses the scenes place (written by the house generator: tools/authoring/makeBuildingFiles.mjs, world/gen/building/houseGenerator.js). */
/** The harbour village's houses (world/gen/building/villageHousePlan.js VILLAGE_HOUSES; their drawing in them: buildingDrawing). */
export const VILLAGE_HOUSE_FILES = ['buildings/village/square-tiles', 'buildings/village/square-thatch', 'buildings/village/square-shingles', 'buildings/village/square-timber', 'buildings/village/harbour-office', 'buildings/village/range-farmhouse', 'buildings/village/spell-hall-house', 'buildings/stone-house', 'buildings/cottage'];
export const HOUSE_FILES = ['buildings/houses/house', 'buildings/houses/timber-house', 'buildings/houses/garden-house', 'buildings/houses/range-house', 'buildings/houses/cottage'];
/** The docks' files: the quay's points (world/gen/port/docksLayout.js DOCKS_FILE), the pieces the yard draws (DOCK_PIECE_FILES) and the brow's shapes (BROW_FILE). */
export const DOCKS_FILES = ['buildings/docks/quay', 'buildings/docks/spar', 'buildings/docks/cart', 'buildings/docks/sheers', 'buildings/docks/stage', 'buildings/docks/hawser', 'buildings/docks/brow', 'ships/boats/dock-launch'];
/** The village's props (models/villageProp.js VILLAGE_PROP_FILES; their pieces read with them; PLAN3 HN). */
export const PROP_FILES = ['barrel', 'crate', 'cart', 'well', 'fence', 'woodpile', 'sacks', 'lantern', 'stall', 'forge', 'hive', 'dung'].map((k) => `props/village/${k}`);
/** The drone camp's bastion and tents (its layout file props/military/drone-camp lays them, CAMP_LAYOUT; git e0001b44:scripts/makeCampFiles.mjs made them: WP-E). */
/** The drone camp's layout file (FEAT-485: its pieces laid for any radius, gate and gap; library/models/droneCamp.json, the camp page's ring). */
export const CAMP_LAYOUT = 'props/military/drone-camp';
export const CAMP_FILES = ['props/military/hesco-bastion', 'props/military/tent-command', 'props/military/tent-crew', 'props/military/ops-desk', 'props/military/launch-pad', 'props/military/jammer-case', 'props/military/power-panel', 'props/military/mast-foot', 'props/military/lamp-pole', 'props/military/sandbag-wall'];
/** The water works' structures, library objects with parameters (their model files in library/models/; FEAT-235 W2). */
export const WATER_FILES = ['spout', 'hose-jet', 'sluice-gate', 'reservoir', 'water-wheel', 'tipping-trough', 'weir', 'lock', 'culvert', 'flume', 'cistern'].map((k) => `props/water/${k}`);
/** The buildings the scenes place from their files (read before a scene is built: main.js). */
export const BUILDING_FILES = ['buildings/garage', 'buildings/greenhouse', 'buildings/tiled-shed', 'buildings/veranda', 'buildings/mill', 'buildings/smithy', 'buildings/temple', 'buildings/temple-hall', 'buildings/deck', 'buildings/church', ...HOUSE_FILES, ...VILLAGE_HOUSE_FILES, ...DOCKS_FILES, ...PROP_FILES, 'props/lights/bronze-brazier', ...CAMP_FILES, CAMP_LAYOUT, 'buildings/furnished-house', 'buildings/office-block', 'ships/ships/carrier-deck', ...WATER_FILES, ...PRIM_FILES];

/** The files whose entry alone a model reads (their mesh not wanted: the scanned statue's solid cells, library/models/statue.json). */
export const ENTRY_FILES = ['scans/gothic-statue'];

const FILES = new Map(); // id → { entry, mesh }
const ENTRIES = new Map(); // id → entry (read without its mesh)
// (the library's folder: the page's, by its address; a worker's (sim/prebuild.worker.js) by this module's, its own address being the worker's)
const LIB = typeof document === 'undefined' && typeof self !== 'undefined' && typeof self.importScripts === 'function' ? new URL('../../library/objects/', import.meta.url).href : 'library/objects/';
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';

/**
 * The library's index (library/objects/index.json: { items: [{ id }] }), read once: → its ids (a Set), or null when it
 * cannot be read (then each file is asked for). A file it does not list is not asked for: a city's building the
 * library has not got (made in memory then) leaves no 404 in the console (FEAT-296).
 */
let listing = null;
function libraryIndex() {
  return (listing ??= fetch(`${LIB}index.json`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null));
}
async function libraryListed() {
  const m = await libraryIndex();
  return Array.isArray(m?.items) ? new Set(m.items.map((x) => x.id)) : null;
}

/** Its entry and mesh, read from the project's folder (a browser: fetched; node: from the disk). */
export async function loadBuildingFiles(ids = null) {
  const listed = await libraryListed();
  if (ids == null) {
    // (and every house the generator wrote to the library: the editor's, PLAN3 HI; not the city's buildings' files,
    // read with the scene that places them: models/cityBuilding.js loadCityFiles)
    ids = [...new Set([...BUILDING_FILES, ...[...(listed ?? [])].filter((id) => /^buildings\/houses\//.test(id))])];
    await loadObjectEntries(ENTRY_FILES);
  }
  await Promise.all(
    ids.map(resolveObjectId).map(async (id) => {
      if (FILES.has(id)) return;
      if (listed && !listed.has(id)) throw new Error(`${id}: not in the library`);
      const get = async (n) => {
        const r = await fetch(`${LIB}${objectPath(id)}/${encodeURIComponent(n)}`);
        if (!r.ok) throw new Error(`${id}/${n}: ${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      };
      const entry = JSON.parse(new TextDecoder().decode(await get('entry.json')));
      // (an entry of data only, its layout's shapes and pieces: no mesh of its own, FEAT-235 W2)
      FILES.set(id, { entry, mesh: entry.main === null ? EMPTY_MESH() : readGlbMesh(await get(entry.main ?? 'object.glb')) });
      // (the pieces its layout places)
      const pieces = piecesOf(entry);
      if (pieces.length) await loadBuildingFiles(pieces);
    }),
  );
}

/** The entries of files read without their mesh (the browser: fetched; node reads them when asked: objectEntry). */
export async function loadObjectEntries(ids = ENTRY_FILES) {
  await Promise.all(
    ids.map(resolveObjectId).map(async (id) => {
      if (ENTRIES.has(id) || FILES.has(id)) return;
      const r = await fetch(`library/objects/${objectPath(id)}/entry.json`);
      if (!r.ok) throw new Error(`${id}/entry.json: ${r.status}`);
      ENTRIES.set(id, await r.json());
    }),
  );
}

/** A library object's entry (read with its mesh or alone), or null (node: read from the disk when first asked). */
export function objectEntry(old) {
  const id = resolveObjectId(old);
  const e = FILES.get(id)?.entry ?? ENTRIES.get(id);
  if (e || !isNode) return e ?? null;
  const fs = process.getBuiltinModule('node:fs');
  try {
    const entry = JSON.parse(fs.readFileSync(new URL(`../../public/library/objects/${objectPath(id)}/entry.json`, import.meta.url), 'utf8'));
    ENTRIES.set(id, entry);
    return entry;
  } catch {
    return null;
  }
}

/** No mesh of its own (an entry of data only: `main` null; its layout's shape parts and pieces are it). */
const EMPTY_MESH = () => ({ pos: new Float32Array(0), regions: [] });

/** The pieces a file's layout places (their library ids). */
const piecesOf = (entry) => [...new Set(readParts(Array.isArray(entry.layout) ? entry.layout : entry.layout?.parts).map((L) => L.object).filter(Boolean))];

/** Whether a file is read (or kept in memory). */
export const hasBuildingFile = (id) => FILES.has(resolveObjectId(id));

/** A file kept in memory as if read: its entry and its files ([{ name, data (base64, or bytes) }]). */
export function registerBuildingFile(id, entry, files) {
  const bytes = (d) => (typeof d === 'string' ? (typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(d, 'base64')) : Uint8Array.from(atob(d), (c) => c.charCodeAt(0))) : new Uint8Array(d));
  const main = files.find((f) => f.name === (entry.main ?? 'object.glb'));
  FILES.set(resolveObjectId(id), { entry, mesh: main ? readGlbMesh(bytes(main.data)) : null });
}

/**
 * A file of its layout alone kept in memory (no mesh of its own: the pieces it lays, read as files), drawn by its layout's
 * instances (buildingDrawing: an empty `drawing` point is given it) and voxelized from its pieces (buildingPrims). Its id:
 * one the library has not. (The drone camp made its layout so until FEAT-485, WP-AUDITPORT2: now a library file,
 * props/military/drone-camp; test/auditPort2.test.js reads the old camp from git through it.)
 */
export function registerLayoutFile(id, layout, entry = {}) {
  const L = { ...layout, points: { drawing: { type: 'drawing', at: [0, 0, 0], groups: [], pieces: [], marks: [] }, ...(layout.points ?? {}) } };
  FILES.set(resolveObjectId(id), { entry: { id, parts: [], ...entry, layout: L }, mesh: { pos: new Float32Array(0), regions: [] } });
}

/** A building's entry (its layout: its points, spaces, parts), or null. */
export const buildingRig = (id) => fileOf(id)?.entry ?? null;

function fileOf(old) {
  const id = resolveObjectId(old); // (a scene saved with its old, flat id)
  if (FILES.has(id)) return FILES.get(id);
  if (!isNode) return null;
  // (node: read when first asked, from the disk, as tests and scripts build scenes at once)
  const fs = process.getBuiltinModule('node:fs');
  const dir = new URL(`../../public/library/objects/${objectPath(id)}/`, import.meta.url);
  try {
    const entry = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
    const F = { entry, mesh: entry.main === null ? EMPTY_MESH() : readGlbMesh(new Uint8Array(fs.readFileSync(new URL(entry.main ?? 'object.glb', dir)))) };
    FILES.set(id, F);
    return F;
  } catch {
    return null;
  }
}

const rgb = (hex) => {
  const v = parseInt(String(hex ?? '#999999').slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

const partName = (n) => String(n ?? '').split(' / ').pop();

/** A building's placed pieces (its layout's parts, each copy with its matrix: src/rig/rigLayout.js layoutParts). */
function placedPieces(E, ctx = {}) {
  // (the older table: an array of { id, at, rot (radians), scale, part }, read as parts with its turns in degrees)
  const L = Array.isArray(E.layout) ? { parts: E.layout.map((q) => ({ ...q, ...(q.rot ? { rot: q.rot.map((r) => (r * 180) / Math.PI) } : {}) })) } : E.layout ?? {};
  return layoutParts({ layout: L }, ctx);
}
/** A matrix (column-major 4 × 4) as a function of a point. */
const placing = (m) => (x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const middleOf = (q) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < q.length; i += 3) for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], q[i + a])), (hi[a] = Math.max(hi[a], q[i + a]));
  return lo.map((v, a) => (v + hi[a]) / 2);
};
const det3 = (m) => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);

/**
 * Its mesh with the pieces of its layout laid in, and its parts (an entry part each, with the mesh's regions that are
 * it): a piece's part joins the building's part of the same name and material, else is one more.
 */
export function assembled(F, ctx = {}) {
  const E = F.entry, base = F.mesh;
  const parts = base.regions.map((R, r) => ({ ...(E.parts?.[r] ?? { material: R.material ?? 'wood', color: R.color }), regions: [r] }));
  const placed = placedPieces(E, ctx).filter((L) => L.object);
  if (!placed.length) return { mesh: base, parts };
  const pos = Array.from(base.pos), regions = base.regions.slice();
  for (const L of placed) {
    const P = fileOf(L.object);
    if (!P?.mesh) {
      console.warn(`building: its piece ${L.object} is not read`);
      continue;
    }
    const off = pos.length / 3, to = placing(L.matrix), q = P.mesh.pos;
    // (a mirrored copy is turned inside out: its triangles the other way round keep its winding)
    const flip = det3(L.matrix) < 0;
    // (a piece is placed by its middle: the bake stood it on its base, so its box's middle is taken back to its origin;
    // PLAN3 HI, the shed's timbers stood half their length too high before)
    const c = (P.mid ??= middleOf(q));
    for (let i = 0; i < q.length; i += 3) pos.push(...to(q[i] - c[0], q[i + 1] - c[1], q[i + 2] - c[2]));
    P.mesh.regions.forEach((R, r) => {
      const index = Uint32Array.from(R.index, (i) => i + off);
      if (flip) for (let t = 0; t + 2 < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
      regions.push({ index });
      const pp = P.entry.parts?.[r] ?? { material: R.material ?? 'wood', color: R.color, name: R.name };
      const name = L.into ?? partName(pp.name);
      const k = parts.findIndex((x) => partName(x.name) === name && x.material === pp.material);
      if (k >= 0) parts[k].regions.push(regions.length - 1);
      else parts.push({ ...pp, name, tags: [...new Set([...(pp.tags ?? []), ...(L.tags ?? [])])], regions: [regions.length - 1] });
    });
  }
  return { mesh: { pos: Float32Array.from(pos), regions }, parts };
}

/** Where its maker's origin is in its file's frame (its `origin` point), or null. */
const originOf = (E, ctx = {}) => (E && !Array.isArray(E.layout) && E.layout?.points?.origin ? layoutPoints(E, 'origin', ctx)[0]?.position ?? null : null);

/** Prims of its file's frame moved into its maker's (o: where that frame's origin is in the file's). */
function unshift(prims, o) {
  if (!o || o.every((v) => Math.abs(v) < 1e-9)) return prims;
  const sh = (f) => (f ? (x, y, z) => f(x + o[0], y + o[1], z + o[2]) : f);
  return prims.map((p) => {
    if (p.shape !== 'custom') throw new Error('building: a prim of its own shape in a file with an origin');
    return { ...p, bounds: p.bounds.map((b) => b.map((v, a) => v - o[a])), test: sh(p.test), ...(p.densityAt ? { densityAt: sh(p.densityAt) } : {}), ...(p.studAt ? { studAt: sh(p.studAt) } : {}), ...(p.wallSpanAt ? { wallSpanAt: sh(p.wallSpanAt) } : {}) };
  });
}

/** The library's looks a finish may be (render/pbr.js PBR_NAMES), by their lower-case names: a part's tags are lower case. */
const FINISH_NAMES = new Map('stoneAshlar stoneRubble brick plaster timberPlanks timberBeam floorTiles roofTiles concrete paving clay paintedSteel nonSkid'.split(' ').map((n) => [n.toLowerCase(), n]));
const finishName = (t) => (t ? FINISH_NAMES.get(t.toLowerCase()) ?? t : t);

/** Each read file's own number in the memo's keys (a file read or kept anew: its grids not the old one's). */
let revs = 0;

/**
 * Its pieces laid in for a ctx, kept: → { key, mesh, parts }. Its colours (ctx.colors) are not its shape: the buildings of
 * one file in many colours share it (FEAT-220).
 */
function assembledOf(F, ctx) {
  F.asm ??= new Map();
  const { colors: _c, ...shape } = ctx;
  const key = JSON.stringify(shape);
  if (!F.asm.has(key)) F.asm.set(key, { key, ...assembled(F, ctx) });
  return F.asm.get(key);
}

/** The prims of a building's parts from its file at voxel size h (null: its file is not read); ctx: what its scene says. */
export function buildingPrims(id, h, ctx = {}) {
  const F = fileOf(id);
  if (!F?.mesh) return null;
  // (its pieces laid in once for each ctx: the same at any voxel size)
  const { key, mesh, parts: P0 } = assembledOf(F, ctx);
  // (its voxels' claims kept between builds: the same file read once, its pieces, voxel size and grid read them again)
  const memo = VOXELS.memoCells > 0 ? { memo: MEMO, key: `${resolveObjectId(id)}#${(F.rev ??= ++revs)}|${key}` } : null;
  const parts = [], finishes = [], carves = [];
  const doors = new Map((Array.isArray(F.entry.layout) ? [] : layoutPoints(F.entry, 'door', ctx)).filter((D) => D.door).map((D) => [String(D.door).toLowerCase(), D]));
  // (a part that is a run of a code model's prims (gen.kind 'prim': models/primFile.js, tools/authoring/primFiles.mjs): its prim's
  // own fields as they were, laid in its turn and on its own (a carve after the shell it cuts, a fill only where empty))
  const runs = [];
  P0.forEach((P) => {
    const tags = P.tags ?? [];
    if (P.gen?.kind === 'prim') return void runs.push({ ...P.gen.props, regions: P.regions });
    if (tags.includes('drawn')) return;
    // (a part shown under its condition on the ctx: a prop's second barrel from a count of 2, PLAN3 HN)
    if (P.when != null && !layoutHolds(P.when, ctx)) return;
    const tag = (k) => tags.find((t) => t.startsWith(k + ':'))?.slice(k.length + 1);
    const q = { material: P.material ?? 'wood', color: rgb(P.color), regions: P.regions };
    // (its colour the scene's where it says: a city building's walls by its seed)
    const cc = ctx.colors?.[partName(P.name)];
    if (cc) q.color = Array.isArray(cc) ? cc : rgb(cc);
    if (tags.includes('anchored')) q.anchored = true;
    if (tags.includes('cover')) q.cover = true;
    // (a stud partition: its studs laid in its gap when voxelized, models/meshVoxels.js layStuds, FEAT-363 stage 4)
    if (tags.includes('studs')) q.studs = true;
    if (tags.includes('fill')) q.mode = 'fill';
    if (tags.includes('hidden')) q.hidden = true;
    if (tags.includes('doors')) q.doors = true;
    // (a ship's shell: what the sea and the hull's drawing read, models/voxelizer.js `hull`; PLAN3 HN, the carrier)
    if (tags.includes('hull')) q.hull = true;
    // (its own voxels' surface drawn as a look of the library: painted steel, non-skid; not a finish over another part's)
    const surf = tag('surface');
    if (surf) q.finish = finishName(surf);
    const share = parseFloat(tag('density'));
    if (Number.isFinite(share)) q.density = share;
    const vary = parseFloat(tag('vary'));
    if (Number.isFinite(vary)) q.variation = vary;
    const moist = parseFloat(tag('moisture'));
    if (Number.isFinite(moist)) q.moisture = moist;
    // (its voxels a share of those it covers, at random: a woodpile's logs and the gaps between them)
    const fill = parseFloat(tag('fill'));
    if (Number.isFinite(fill)) q.fill = fill;
    // (its name as the world knows it, its lock and look: its `door` point of that name, the tags being lower case)
    const door = tag('door'), D = door && doors.get(door.toLowerCase());
    if (door) q.door = D?.door ?? door;
    if (D?.locked) q.doorLocked = true;
    if (D?.key) q.doorKey = D.key;
    if (D?.style) q.doorStyle = D.style;
    if (D?.open) q.doorOpen = true;
    if (door && (ctx.open?.includes(q.door) || ctx.open?.includes(door))) q.doorOpen = true;
    // (its rig: a double door's two leaves, a sliding one; FEAT-456 WP-DOORS2)
    const rig = door ? ctx.rigs?.[q.door] ?? ctx.rigs?.[door] ?? D?.rig : null;
    if (rig) q.doorRig = rig;
    const fin = finishName(tag('finish'));
    if (tags.includes('carve')) carves.push({ material: 'air', regions: P.regions, mode: 'carve' });
    else (fin ? finishes : parts).push(fin ? { ...q, finish: fin } : q);
  });
  const { prims: P1 } = meshParts(mesh, parts, h, memo);
  for (const q of runs) {
    // (each run its own grid: its voxels not shared out among the others, as a prim's were not)
    const air = q.mode === 'carve';
    for (const r of meshParts(mesh, [air ? { ...q, material: 'wood' } : q], h, memo).prims) {
      if (!air) P1.push(r);
      else {
        const { densityAt: _d, material: _m, ...rest } = r;
        P1.push({ ...rest, mode: 'carve' });
      }
    }
  }
  // (a part of many doors' leaves (`doors`: a city building's, each the library's leaf): a door of the world each, its
  // voxels those in its `door` point's `leaf` box; its name and whether it stands open the point's)
  const leaves = [...doors.values()].filter((D) => D.leaf);
  const prims = P1.flatMap(({ doors: many, ...p }) =>
    !many
      ? [p]
      : leaves.map((D) => {
          const lo = [D.position[0] - D.leaf[0] - h / 2, D.position[1] - h / 2, D.position[2] - D.leaf[2] - h / 2];
          const hi = [D.position[0] + D.leaf[0] + h / 2, D.position[1] + D.leaf[1] + h / 2, D.position[2] + D.leaf[2] + h / 2];
          const inside = (x, y, z) => x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2];
          return { ...p, bounds: [lo, hi], test: (x, y, z) => inside(x, y, z) && p.test(x, y, z), door: D.door, ...(D.open || ctx.open?.includes(D.door) ? { doorOpen: true } : {}) };
        }),
  );
  // (its air first: it clears the world's (a hill's) voxels, and its own are laid after it)
  if (carves.length) prims.unshift(...meshParts(mesh, carves, h, memo).prims.map(({ densityAt: _d, material: _m, ...rest }) => rest));
  // (a finish: the surface of the voxels under it drawn as it says, their material left)
  for (const f of finishes) {
    const { prims: P } = meshParts(mesh, [{ ...f, regions: f.regions }], h, memo);
    for (const p of P) {
      // (only on its own material's voxels: a room's plaster on the brick, not on a pane in it)
      const { densityAt: _d, ...rest } = p;
      prims.push({ ...rest, mode: 'finish', finish: f.finish });
    }
  }
  // (its furniture: code models laid in by its layout, in its frame, until furniture files exist)
  for (const L of placedPieces(F.entry, ctx)) {
    if (!L.model || !L.room) continue;
    if (L.model === 'livingRoom') prims.push(...livingRoomPrims(L.room, { h, bed: L.bed !== false }).prims);
    else if (L.model === 'bedroom') prims.push(...bedroomPrims(L.room, { h }).prims);
    else if (L.model === 'bed') prims.push(...bedPrims(L.room.x1, L.room.z0, L.room.f, h));
  }
  // (its shape parts, FEAT-235 W2: boxes, cylinders, wedges sized by its parameters, laid as the voxelizer's prims
  // after its mesh's, in its maker's frame: src/rig/rigLayout.js layoutShapes)
  const o = originOf(F.entry, ctx);
  const shapes = Array.isArray(F.entry.layout) ? [] : layoutShapes(F.entry, ctx).map((p) => shiftShape(p, o));
  return [...unshift(prims, o), ...shapes];
}

/** A shape prim moved into its maker's frame (o: where its origin is in the file's; null: the same). */
function shiftShape(p, o) {
  if (!o || o.every((v) => Math.abs(v) < 1e-9)) return p;
  const m = (v) => v.map((x, a) => x - o[a]);
  if (p.shape === 'box') return { ...p, min: m(p.min), max: m(p.max) };
  if (p.shape === 'cylinder') return { ...p, a: m(p.a), b: m(p.b) };
  const t = p.test;
  return { ...p, bounds: p.bounds.map(m), test: (x, y, z) => t(x + o[0], y + o[1], z + o[2]) };
}

/**
 * Its light pieces and its layout pieces' light pieces as world lights in its maker's frame
 * (rig/pieceLightWorld.js): their schedules, colours, beams at the pieces' centres.
 */
export function buildingLights(id, ctx = {}) {
  const F = fileOf(id);
  if (!F) return [];
  const E = F.entry;
  const o = originOf(E, ctx) ?? [0, 0, 0];
  const out = pieceLightsFromEntry(E, F.mesh, { shift: o });
  const placed = placedPieces(E, ctx).filter((L) => L.object && L.matrix);
  for (const L of placed) {
    const P = fileOf(L.object);
    if (!P) continue;
    const m = L.matrix;
    const to = placing(m);
    const lin = (d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
    for (const q of pieceLightsFromEntry(P.entry, P.mesh)) {
      const p = to(q.p[0], q.p[1], q.p[2]);
      const d = lin(q.dir);
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      out.push({ ...q, p: [p[0] - o[0], p[1] - o[1], p[2] - o[2]], dir: [d[0] / l, d[1] / l, d[2] / l] });
    }
  }
  return out;
}

/** Its layout's points of a type (all: null), in its maker's frame: [{ name, position, …its data }]. */
export function buildingPoints(id, type = null, ctx = {}) {
  const E = fileOf(id)?.entry;
  if (!E || Array.isArray(E.layout)) return [];
  const o = originOf(E, ctx) ?? [0, 0, 0];
  return layoutPoints(E, type, ctx).map((P) => ({ ...P, position: P.position.map((v, a) => v - o[a]) }));
}

/** A furniture option from the ctx: "$name" its value, "$name+1" its value plus 1 (a bookshelf's seed). */
const optOf = (v, ctx) => {
  const m = typeof v === 'string' ? /^\$(\w+)([+-]\d+(?:\.\d+)?)?$/.exec(v) : null;
  if (!m) return v;
  const x = ctx[m[1]];
  return m[2] ? (Number(x) || 0) + Number(m[2]) : x;
};

/**
 * Its furniture, laid in by its layout's parts { model: 'piece', kind, at, yaw (°), o (its options: "$name" the ctx's),
 * when }: each a piece of files/furniturePieces.js placed as a body (sim/furniture.js), what stands on it with it; in
 * its maker's frame. [] when it has none.
 */
export function buildingFurniture(id, ctx = {}) {
  const F = fileOf(id);
  if (!F?.entry || Array.isArray(F.entry.layout)) return [];
  const o = originOf(F.entry, ctx) ?? [0, 0, 0];
  const out = [];
  for (const L of placedPieces(F.entry, ctx)) {
    if (L.model !== 'piece' || !L.kind) continue;
    const opts = Object.fromEntries(Object.entries(L.o ?? {}).map(([k, v]) => [k, optOf(v, ctx)]));
    out.push(...placedPiece(L.kind, L.position.map((v, a) => v - o[a]), ((L.yaw ?? 0) * Math.PI) / 180, opts));
  }
  return out;
}

/** A region's triangles from its k-th on, n of them, as plain positions moved by -o (non-indexed). */
function trianglesOf(mesh, r, k, n, o) {
  const ix = mesh.regions[r].index, pos = mesh.pos, out = new Float32Array(n * 9);
  for (let t = 0; t < n * 3; t++) {
    const v = ix[k * 3 + t] * 3;
    out[t * 3] = pos[v] - o[0];
    out[t * 3 + 1] = pos[v + 1] - o[1];
    out[t * 3 + 2] = pos[v + 2] - o[2];
  }
  return out;
}

/**
 * Its drawing from its assembled mesh (a city building's shell, models/cityBuilding.js; render/cityDrawing.js draws it over the
 * hidden voxels): its pieces laid in by its layout, a piece a part, its triangles (moved by -o) with its palette key (the part's
 * `surface` or `look` tag, else its sim material), its tint (its colour, or the scene's for a named part). null: not read.
 */
export function assembledDrawing(id, ctx = {}) {
  const F = fileOf(id);
  if (!F?.mesh) return null;
  const { mesh, parts: P0 } = assembledOf(F, ctx);
  const o = originOf(F.entry, ctx) ?? [0, 0, 0];
  const pieces = [];
  for (const P of P0) {
    const tags = P.tags ?? [];
    if (tags.includes('drawn') || tags.includes('hidden')) continue;
    // (its air, a finish over other part's voxels, a door's leaf that opens (render/doors.js): no mesh of their own)
    if (tags.includes('carve') || tags.includes('doors') || tags.some((t) => t.startsWith('finish:') || t.startsWith('door:'))) continue;
    if (P.when != null && !layoutHolds(P.when, ctx)) continue;
    let n = 0;
    for (const r of P.regions) n += mesh.regions[r].index.length / 3;
    if (!n) continue;
    const pos = new Float32Array(n * 9);
    let at = 0;
    for (const r of P.regions) {
      const t = trianglesOf(mesh, r, 0, mesh.regions[r].index.length / 3, o);
      pos.set(t, at);
      at += t.length;
    }
    const tag = (k) => tags.find((t) => t.startsWith(k + ':'))?.slice(k.length + 1);
    const cc = ctx.colors?.[partName(P.name)];
    const tint = cc ? (Array.isArray(cc) ? cc : rgb(cc)) : P.color ? rgb(P.color) : null;
    pieces.push({ pos, key: tag('surface') ?? tag('look') ?? P.material ?? 'wood', tint, name: P.name });
  }
  return { pieces, insts: [], shapes: new Map(), marks: [] };
}

/**
 * Its drawing, part by part, in its maker's frame (PLAN3 HI: the village's house, the docks' pieces): its `drawing`
 * point's pieces ({ g: its file part, n: its triangles, name, key: the palette's, tint, detail, follow, bind, lit }) with
 * their triangles (`pos`), its layout's instances ({ object, inst, matrix, tint, name }) and their shapes (object →
 * { pos, key }: the piece's triangles about its middle), the decals' marks. null: no drawing in it.
 */
export function buildingDrawing(id, ctx = {}) {
  const F = fileOf(id);
  const E = F?.entry;
  if (!F?.mesh || !E || Array.isArray(E.layout)) return null;
  const D = layoutPoints(E, 'drawing', ctx)[0];
  if (!D?.pieces) return null;
  const o = originOf(E, ctx) ?? [0, 0, 0];
  const name = (n) => partName(n).replace(/ \d+$/, '');
  const regionOf = new Map((E.parts ?? []).map((p, r) => [name(p.name), r]));
  const next = D.groups.map(() => 0);
  const all = D.pieces.map((q) => {
    const r = regionOf.get(D.groups[q.g]);
    const pos = r == null ? new Float32Array(0) : trianglesOf(F.mesh, r, next[q.g], q.n, o);
    next[q.g] += q.n;
    return { ...q, pos };
  });
  // (a piece with a `when` drawn only when the ctx holds it: a cart's load; the others' `follow` renumbered)
  const shown = all.map((q) => layoutHolds(q.when, ctx));
  const newId = [];
  let k = 0;
  for (const s of shown) newId.push(s ? k++ : null);
  // (a piece's tint by the ctx: its tintWhen [[when, tint] …], the first that holds: a stall's awning red or blue)
  const tintOf = (q) => q.tintWhen?.find(([w]) => layoutHolds(w, ctx))?.[1] ?? q.tint;
  const pieces = all.filter((_q, i) => shown[i]).map((q) => ({ ...q, tint: tintOf(q), follow: q.follow == null ? q.follow : newId[q.follow] ?? null }));
  const shapes = new Map(), insts = [];
  for (const L of placedPieces(E, ctx)) {
    if (!L.object || !L.inst) continue;
    if (!shapes.has(L.object)) {
      const P = fileOf(L.object);
      if (!P?.mesh) {
        console.warn(`building: its piece ${L.object} is not read`);
        continue;
      }
      // (a piece of one part: one shape; of more (a fence's post and its cap): a shape a part, each drawn as an instance,
      // its tint the part's (`tint`) times the copy's; its parts tagged `hidden` are voxels only, not drawn: PLAN3 HN)
      const c = (P.mid ??= middleOf(P.mesh.pos));
      const list = [];
      for (let r = 0; r < P.mesh.regions.length; r++) {
        const pp = P.entry.parts?.[r] ?? {};
        if ((pp.tags ?? []).includes('hidden')) continue;
        const look = (pp.tags ?? []).find((t) => t.startsWith('look:'))?.slice(5);
        list.push({ pos: trianglesOf(P.mesh, r, 0, P.mesh.regions[r].index.length / 3, c), key: look ?? 'wood', tint: pp.tint ?? null });
      }
      if (list.length > 1 || list[0]?.tint) list.forEach((S, k) => shapes.set(`${L.object}#${k}`, S));
      else if (list.length) shapes.set(L.object, { pos: list[0].pos, key: list[0].key });
      shapes.set(`${L.object}#n`, list.length > 1 || list[0]?.tint ? list.length : 0);
    }
    const m = L.matrix.slice();
    m[12] -= o[0];
    m[13] -= o[1];
    m[14] -= o[2];
    const nS = shapes.get(`${L.object}#n`), t0 = L.tint ?? [1, 1, 1];
    if (!nS) insts.push({ object: L.object, inst: L.inst, matrix: m, tint: t0, name: L.name ?? L.inst });
    else for (let k = 0; k < nS; k++) { const S = shapes.get(`${L.object}#${k}`); insts.push({ object: `${L.object}#${k}`, inst: `${L.inst}#${k}`, matrix: m, tint: S.tint ? S.tint.map((v, a) => v * t0[a]) : t0, name: L.name ?? L.inst }); }
  }
  return { pieces, insts, shapes, marks: D.marks ?? [] };
}

/** Where its fire starts (its layout's first `ignite` point), as a model's build gives it, or null. */
export function buildingIgnite(id, ctx = {}) {
  const P = buildingPoints(id, 'ignite', ctx)[0];
  return P ? { p: P.position, radius: P.radius ?? 0.4, ...(P.materials ? { materials: P.materials } : {}), power: P.power ?? 0 } : null;
}

export default {
  label: 'Building (from its file)',
  about: 'A building of the 📦 library, its parts voxelized by their materials (models/buildingFile.js)',
  params: {
    id: { value: 'buildings/garage', options: BUILDING_FILES, label: 'Its file' },
  },
  build(p, { h = 0.1 } = {}) {
    const prims = buildingPrims(p.id, h);
    if (!prims) {
      console.warn(`building: ${p.id} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const ignite = buildingIgnite(p.id);
    const lights = buildingLights(p.id);
    return { prims, ...(ignite ? { ignite } : {}), ...(lights.length ? { lights } : {}) };
  },
};

/**
 * A model type that is one building's file (the scenes' 'garage', 'greenhouse' …: their code builders deleted, their
 * types kept so a scene that names them stands as it did). Its file is one building: the sizes a scene gave the old
 * builder are not read (resize it in the 📦 Objects module, or place another file).
 */
export function fileBuilding(id, label, about = '') {
  return {
    label,
    about: about || `${label}: its file, public/library/objects/${id} (models/buildingFile.js)`,
    params: {},
    build(_p, { h = 0.1 } = {}) {
      const prims = buildingPrims(id, h);
      if (!prims) console.warn(`building: ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
      const ignite = prims && buildingIgnite(id);
      const lights = prims ? buildingLights(id) : [];
      return { prims: prims ?? [], ...(ignite ? { ignite } : {}), ...(lights.length ? { lights } : {}) };
    },
  };
}

/**
 * The 📦 Objects module's panels (the DOM only: src/objects/stage.js adds the view and the brush on
 * the surface; the tests drive this with test/fakeDom.js). Laid out by the editor's layout rule
 * (rig/layout.js, docs/engine/editor-and-tools.md "The editor's layout"):
 *
 *   left dock    the outliner: the object (its name, size, faces), its regions (the one painted ★),
 *                its save state
 *   right dock   the properties: the active section's panel only
 *   bar          the sections in the top bar's second row: Shape · Sculpt · Materials · Physics ·
 *                Import/Export · Place
 *
 * The sections:
 *   Shape          start again from a primitive or a voxel block; booleans (add, subtract, intersect a
 *                  primitive, placed, turned and sized; shown first as a ghost on the object that follows
 *                  the mouse, its result live: objects/stageTools.js); subdivide; its size; remesh (voxel,
 *                  quads, decimate: objects/remesh.js, shown first in the object's place, then applied)
 *   Edit           its vertices, edges, faces picked (click, shift, a box, a loop) and moved, turned,
 *                  scaled by the gizmo; extrude, inset, bevel, loop cut, merge, delete, fill holes,
 *                  mirror; the whole object moved, turned, scaled; its origin (objects/meshEdit.js)
 *   Sculpt         the body's brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab), the
 *                  mask, symmetry, radius, strength, falloff; undo, redo; split where stretched
 *   Materials      its regions (name, colour, sim material: what burns, breaks, conducts; a look: the
 *                  material browser's rendered balls, hovered onto the object, clicked or dragged onto a
 *                  region or the object: objects/looks.js); paint one on; the ★ region's material layers
 *                  (paint, rust, dirt, moss, a decal… each a mask painted or procedural: objects/layerPanel.js)
 *   Physics        its collision (box, hull, voxels and their size), weight, tags, name
 *   Import/Export  3D files (glTF / GLB, OBJ, FBX, STL, PLY), scans and point clouds (PLY, XYZ / TXT,
 *                  LAS: meshed here), a photo (a relief by a depth model run here, or a luminance
 *                  relief; a silhouette extruded or lathed); export it as GLB, OBJ or STL; the library
 *   Place          into the scene (Edit world) as an `imported` object of its library id
 *
 * The document: { entry, mesh (objects/design.js), sculpt (objects/sculptMesh.js) }; every change is
 * saved a moment later (objects/library.js saveDesign: its .glb, its shape, its picture).
 *
 *   const P = mountObjectsPanel(root, { toolbar, store, objectId, onObject(E), onMesh(doc, what), place(E),
 *                                       thumb(root, E), download(name, data, type), importer });
 *   P.select(id); P.section('sculpt'); P.doc(); P.brush; P.flush(); P.undo(); P.redo();
 */
import { PRIMITIVES, PRIMITIVE_KEYS, meshBounds, triangleCount, vertexCount, transformMesh, defaultRegion, primitive, splitLongEdges, meanEdge, cloneMesh, weldMap } from './design.js';
import { MeshSculpt, OBJECT_BRUSHES, FALLOFFS, nextUndoSeq } from './sculptMesh.js';
import { booleanMesh, booleanAsync, CSG_WORKER, BOOLEAN_OPS } from './csg.js';
import { emptySel, selVerts, selFaces, selCenter, selCount, extrude, inset, bevelFaces, loopCut, mergeVerts, deleteSel, fillHoles, mirror, setOrigin, transformAll, linked, allEdges, EDIT_MODES } from './meshEdit.js';
import { bevelEdges, knifeCut, bridgeLoops } from './meshEdit.js';
import { lookCatalog, searchLooks, LOOK_CATEGORIES, keepLook, simForLook, regionLook } from './looks.js';
import { drawTexturesUv } from './texturePanel.js';
import { drawLayers as drawMaterialLayers, pickedLayer } from './layerPanel.js';
// (the coating brushes, FEAT-309: 🌿 ivy and 🪨 boulders painted on the object; objects/coatingPanel.js, objects/coatings.js)
import { drawCoatings, coatDab, coatBrushOf, coatLayer } from './coatingPanel.js';
import { coatingsFromRegions } from './coatings.js';
import { addStroke, normalizeLayer, cloneLayers, hasLayers, bakedMaps, splitPacked, encodePng } from './materialLayers.js';
import { seamKey, unwrap } from './uv.js';
import { writeGlb, writeObj, writeStl, objLayerNames } from './glb.js';
import { saveDesign, loadDesign, startMesh, isDesigned, categoryOf, uniqueName, creaseOf, splitObject, promotePiece, absorbObject, saveLod, clearLod, remakeLod, saveLevelMesh, setLevelRecipe, importLevelFile, loadLodMesh } from './library.js';
import { normalizeLod, LOD_METHODS, LOD_METHOD_KEYS, LOD_MAX_LEVELS } from './lod.js';
import { remeshAsync, remapPieces, REMESH_METHODS } from './remesh.js';
import { voxelFaces, voxelForFaces } from './voxelRemesh.js';
import { piecesOf, proposePieces, normalizePieces, normalizePiece, findPiece, pieceFaces, paintPiece } from './pieces.js';
import { pieceWork, proposalWork, describeWork } from './pieceWork.js';
import { hairPiecesOf, objectGroomContext, objectGroomCell, normalizeObjectGroom, objectGroomStored, OBJECT_REGIONS, OBJECT_HAIR, objectZoneList, newObjectZoneName, objectZoneCell, objectZoneRadius, paintObjectDabs, setObjectZone, resolveObjectGroom } from './hairGroom.js';
import { HAIR_MASK as OBJECT_HAIR_MASK, ZONE_BASES, zoneFields } from '../sim/hairMask.js';
/** The 🌱 block's kinds of a new zone (sim/hairMask.js ZONE_BASES: the generator that draws it). */
const ZONE_BASE_LABELS = ZONE_BASES.map((b) => [b, { scalp: 'head hair', beard: 'beard (face hair)', brows: 'brows', body: 'short body hair' }[b] ?? b]);
import { headPiecesOf, hasHeadPiece, objectHeadContext, normalizeObjectHead, objectHeadStored, resolveObjectHead, objectHeadFaces, simpleHeadRig, morphNamesOf, jawVertices, normalizeSpeechTrack } from './headFace.js';
import { generateTreeMesh, TREE_DEFAULTS } from './treeGen.js';
import { attachHeadPlayback, disposeObjectHead } from '../operator/objectHead.js';
import { SPEECH, speechSoundName, soundMime, speechEmotions, speechCaption, speechMouth } from '../audio/speechTake.js';
import { emotionNames } from '../sim/faceEmotions.js';
import { groomTab } from '../rig/groomPanel.js';
import { GARMENT_KINDS, GARMENT_KIND_KEYS, normalizeGarment, garmentTagFor } from './garmentTag.js';
import { subjectOptions, sexOptions, SUBJECT_RULES } from './pictureSubject.js';
import { objectLooks, objectCoats, objectTack } from './objectLooks.js';
import { PART_MATERIALS, COLLISION_MODES, normalizeEntry } from './modelLibrary.js';
import { openOverlay } from '../ui/overlay.js';
import { openContextMenu } from '../ui/contextMenu.js';
import { askText } from '../ui/dialogs.js';
import { mk, slider as rangeRow } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { MATTES } from './generate.js';
import { WIND_MODES as WIND_LABELS } from './wind.js';
import { OBJECT_KINDS, WIND_RESPONSES, HIT_KINDS, HIT_EFFECTS, HIT_ZONE_SHAPES, ROLE_DEFAULTS, BODY_TYPES, BODY_TAGS, BODY_DEFAULTS, normalizePhys, normalizeHitZone, roleOfName, physicsTags } from './partPhysics.js';
import { describeRig } from './rigFit.js';
import { PART_USES, PART_USE_KEYS, useOfPart } from './partPhysics.js';
import { FORCE_RULES, FORCE_TYPES, PUSH_DIRS, PUSH_DIR_LABELS, pushOfClick } from './forceElements.js';
import { headPresetId } from './headPreset.js';
import { foldHeadings } from '../ui/tree.js';
import { separatePiece, separatePlant, prepareRig, standingRigging, rigFileOfObject, describePrep, groupOfRig, USE_MAKES } from './rigPrep.js';
import { keepRigFile, rigFileText, RIG_FILE_EXT, rigsOfObject } from '../rig/rigFiles.js';
import { normalizeMotion, MOTION_MODELS, motionFields, autoMotion, motionFromRig, mappedInRig } from './motionMap.js';
import { loadGroups, saveGroups, putGroup } from '../ai/groups.js';
import { modifierStack } from './modifierPanel.js';

/** The sections, in the bar's order. */
export const OBJECT_SECTIONS = [
  ['shape', 'Model', 'Mesh geometry: subdivision, sharp edges and size. Creating and combining objects are tools in the outliner/canvas context menu'],
  ['edit', 'Edit', 'Its vertices, edges and faces: pick, move, turn, scale; extrude, inset, bevel, loop cut, merge, delete, fill holes, mirror; its origin'],
  ['sculpt', 'Sculpt', 'The body’s brushes on it: push, pull, smooth, inflate, pinch, flatten, crease, grab; mask, symmetry; undo'],
  ['modifiers', 'Modifiers', 'Its modifier stack: mirror, array, bevel, boolean, subdivide, solidify, decimate, remesh, displace, smooth, weld, kept as a list (each on or off, edited, applied), not done to its mesh (FEAT-143)'],
  ['materials', 'Materials', 'Its regions: each a look (the material browser) and a sim material (what burns, breaks, conducts); paint them on'],
  ['groom', 'Hair', 'A hair piece turned into a groom: comb, grow, cut, clamp, curl, paint; its regions; saved with the object (FEAT-212)'],
  ['head', 'Head', 'A head piece that speaks and shows its face: morph targets, a simple jaw, lids and eyes rig, a stored lip-sync track or a recorded speech line (FEAT-213)'],
  ['uv', 'Textures & UV', 'The ★ region’s texture maps (base colour, normal, roughness, metalness, occlusion, emissive), tint, tiling; its uv unwrapped and edited'],
  ['physics', 'Physics', 'What holds it in the world (a box, its hull, voxels), its weight, tags and name; how it moves (rigged as an animal, in the wind)'],
  ['lod', 'LOD', 'Simpler mesh levels made from it, kept with it, and the screen sizes where each one takes over'],
  ['io', 'Import/Export', '3D files (glTF, OBJ, FBX, STL, PLY), scans and point clouds, a photo to 3D; export as GLB, OBJ or STL'],
  ['place', 'Place', 'Into the scene (Edit world), where the view looks'],
];

/**
 * The bar's tabs: Model holds what makes its shape, in steps (start it from nothing, a file or an object
 * of the library, and combine shapes; then edit or sculpt it); the others one section each.
 */
export const MODEL_STEPS = [
  ['shape', 'Model', 'Shape size, subdivision and sharp edges'],
  ['edit', 'Edit', 'Its vertices, edges and faces'],
  ['sculpt', 'Sculpt', 'The brushes on it'],
  ['modifiers', 'Modifiers', 'Its modifier stack'],
];
const STEP_KEYS = MODEL_STEPS.map((s) => s[0]);
export const OBJECT_TABS = [['model', 'Model', 'Start it (from nothing, a 3D file, an object of the library), combine shapes, edit its faces, sculpt it', STEP_KEYS], ...OBJECT_SECTIONS.filter((s) => !STEP_KEYS.includes(s[0])).map(([k, l, t]) => [k, l, t, [k]])];

const btn = (text, fn, title = '', cls = '', id = '') => {
  const b = mk('button', cls, text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
/**
 * The way from a library object to sculpting it (FEAT-383): a head preset (📦 anatomy/heads/…, objects/headPreset.js)
 * opens the Rig in sculpt mode on that head (?mode=rig&sculpt=head&head=<id>: the Rig's Head tab, WP-RIGPANES); a
 * body or hand preset the same (?mode=rig&sculpt=body|hands&preset=<id>) once their folders exist (anatomy/bodies/,
 * anatomy/hands/: none yet). → { kind, label, title, url } or null (nothing to sculpt there).
 */
export const SCULPT_PRESETS = [
  { folder: 'anatomy/heads/', sculpt: 'head', param: 'head', what: 'head' },
  { folder: 'anatomy/bodies/', sculpt: 'body', param: 'preset', what: 'body' },
  { folder: 'anatomy/hands/', sculpt: 'hands', param: 'preset', what: 'hand' },
];
export function sculptLinkOf(entry) {
  const id = String(entry?.id ?? '');
  const S = SCULPT_PRESETS.find((p) => id.startsWith(p.folder));
  if (!S) return null;
  if (S.sculpt === 'head' && !headPresetId(id) && !entry?.headPreset) return null;
  const q = new URLSearchParams({ mode: 'rig', sculpt: S.sculpt, [S.param]: id });
  return {
    kind: S.sculpt,
    label: `🗿 Sculpt this ${S.what}`,
    title: `Opens the 🦴 Rig in sculpt mode on a figure with this ${S.what} (${id}): its ${S.sculpt === 'head' ? 'Head tab with the head’s tools (its shape, lips, teeth, emotions, hair strands, skin)' : 'sculpt tools'}; saved back as this preset or a new one`,
    url: `?${q.toString()}`,
  };
}
/**
 * The 🗿 way to the head sculptor from the Head section when no head preset is selected (FEAT-383, the user: "and how
 * do we get from objects -> head to actual head detail sculpting?!"): this section rigs an imported head piece to speak;
 * a person's head is sculpted in the 🦴 Rig's 🙂 Head tab. section: the section shown; entry: the selected one.
 * → { label, title, url } or null.
 */
export function headSculptWay(section, entry) {
  if (section !== 'head' || sculptLinkOf(entry)) return null;
  const q = new URLSearchParams({ mode: 'rig', sculpt: 'head', head: 'anatomy/heads/male' });
  return {
    label: '🗿 Sculpt a person’s head in detail',
    title: 'Opens the 🦴 Rig in sculpt mode on the 🙂 Head tab: the head’s shape, lips, teeth, emotions, hair strands and skin, saved as a head preset (📦 Objects › anatomy › Heads). This Head section rigs an imported head piece to speak (morphs, jaw, lids).',
    url: `?${q.toString()}`,
  };
}
function field(label, input) {
  const r = mk('label', 'gf');
  r.append(mk('span', null, label), input);
  return r;
}
function select(opts, value, onChange, id = '') {
  const s = mk('select');
  if (id) s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function num(value, min, max, step, onChange, id = '') {
  const n = mk('input');
  n.type = 'number';
  n.min = min;
  n.max = max;
  n.step = step;
  n.value = value;
  if (id) n.dataset.id = id;
  n.addEventListener('change', () => onChange(Math.max(min, Math.min(max, +n.value || 0))));
  return n;
}
const slider = (label, value, min, max, step, onChange, id = '') => rangeRow(label, { value, min, max, step, id }, onChange);
function check(label, value, onChange, id = '') {
  const r = mk('label', 'ck');
  const i = mk('input');
  i.type = 'checkbox';
  i.checked = !!value;
  if (id) i.dataset.id = id;
  i.addEventListener('change', () => onChange(!!i.checked));
  r.append(i, mk('span', null, ` ${label}`));
  return r;
}
function filePick(label, accept, multiple, onFiles, id = '', title = '') {
  const i = mk('input');
  i.type = 'file';
  i.accept = accept;
  i.multiple = multiple;
  i.hidden = true;
  i.addEventListener('change', () => {
    const F = [...(i.files ?? [])];
    i.value = '';
    if (F.length) onFiles(F);
  });
  const b = btn(label, () => i.click(), title, '', id);
  const box = mk('span');
  box.append(b, i);
  return box;
}

export const FILE_ACCEPT = '.glb,.gltf,.bin,.obj,.mtl,.fbx,.stl,.ply,.png,.jpg,.jpeg,.webp';
export const CLOUD_ACCEPT = '.ply,.xyz,.txt,.pts,.csv,.las';
export const PHOTO_MODES = { relief: 'A relief panel (its depth)', slab: 'A relief slab, closed with a back', extrude: 'Its silhouette, extruded', lathe: 'Its silhouette, lathed (a vase, a bottle)', model: 'A full 3D model (TRELLIS.2 on this machine’s GPU)' };

export function mountObjectsPanel(root, o = {}) {
  const store = o.store;
  let D = { entry: null, mesh: null, sculpt: null, loading: false };
  let active = 'shape';
  let saveT = null;
  let saving = null;
  const status = { text: '' };
  const brush = { kind: 'pull', radius: 0.08, strength: 0.5, falloff: 'smooth', mirror: true, region: 0 };
  // (the tool: its middle, its turn (degrees about x, y, z), its size; preview: the ghost on the object first)
  const boolT = { op: 'subtract', tool: 'sphere', size: 0.6, at: [0.35, 0.35, 0.35], rot: [0, 0, 0], preview: true, align: true, snap: 0 };
  // the edit mode: what is picked; the amounts its operations take
  // (seams: marked on edges, by their ends' places, for the smart unwrap)
  const edit = { sel: emptySel('face'), amount: 0.1, insetK: 0.7, axis: 'x', keep: true, move: [0, 0, 0], turn: 0, scale: 1, seams: new Set() };
  // the uv editor's state (its island picked, its view)
  const uvState = { sel: null, view: [0, 0, 1], kind: 'smart' };
  // the material browser: its search and heading; hover: shown on the whole object (else the ★ region)
  const browse = { query: '', category: 'all', whole: false };
  const selection = { region: null, hitZone: null };
  const librarySelection = new Set();
  // (Physics › Push it, FEAT-382: armed, a click on the object pushes it there at once; which way, how hard, around the
  // click or the whole part clicked; the last push, to push again)
  const forceTest = { dir: 'view', strength: FORCE_RULES.push.strength, where: 'point', radius: FORCE_RULES.push.radius, armed: false, last: null };
  const forceDir = () => PUSH_DIRS[forceTest.dir] ?? pushOfClick({ dir: 'view', viewDir: o.viewDir?.() }).direction;
  let forceGizmo = 'rotate';
  // (the outliner's rows, marked in place when a region or a hit zone is picked: no rebuild, no jump)
  const regionBtns = [];
  const zoneBtns = [];
  const photo = { mode: 'relief', useModel: true, size: 1, depth: 0.12, tol: 0.2, bg: null, img: null, file: null, matte: 'auto', res: 512, server: 'http://127.0.0.1:8080', allowRemote: false, objectOnly: false, busy: null };
  // (the model server's address and the rented-GPU switch are shared with the ⚙ Config page: editor/helperConfig.js)
  import('../editor/helperConfig.js').then(({ loadHelperConfig }) => {
    const h = loadHelperConfig().trellis;
    photo.server = h.server;
    photo.allowRemote = h.allowRemote;
  });
  const saveTrellis = () => import('../editor/helperConfig.js').then(({ loadHelperConfig, saveHelperConfig }) => saveHelperConfig(undefined, { trellis: { ...loadHelperConfig().trellis, server: photo.server, allowRemote: photo.allowRemote } }));
  const cloudO = { res: 96 };
  // the remesh (Model › Shape): its method and settings; preview: the result shown before Apply
  const remeshT = { method: 'quad', faces: 2000, target: 1000, voxel: 0.02, symmetry: false, sharp: 40, pure: false, normalMap: true, voxelNormal: false, preview: null, busy: false, of: null };
  // (how far its pieces are exploded apart in the view; 0: together)
  let explodeK = 0;
  // (the LOD level shown on the stage; 0: the full mesh)
  let lodPreview = 0;
  // (the levels made again after the full mesh changed, FEAT-199: its job and its timer)
  let lodJob = null, lodTimer = null;

  const list = mk('div', 'ed-outliner obj-list');
  list.dataset.id = 'objList';
  const props = mk('div', 'ed-props obj-props');
  props.dataset.id = 'objProps';
  root.append(list, props);
  // each dock folds to a tab at its edge (ui/panes.js); the object framed in the room left (objects/stage.js)
  registerPane(list, { module: 'objects', id: 'outliner', label: 'Outliner', side: 'left', onChange: (h) => (root.classList.toggle('dockLOff', h), o.onLayout?.()) });
  registerPane(props, { module: 'objects', id: 'properties', label: 'Properties', side: 'right', onChange: (h) => (root.classList.toggle('dockROff', h), o.onLayout?.()) });
  const tabs = mk('div', 'objTabs');
  const tabBtns = {};
  let lastStep = 'shape'; // (Model opens at the step it was left on)
  for (const [k, label, title, keys] of OBJECT_TABS) {
    const b = btn(label, () => section(k === 'model' ? lastStep : k), title, 'tool', `objTab-${k}`);
    b.dataset.section = k;
    b._keys = keys;
    tabBtns[k] = b;
    tabs.append(b);
  }
  const readout = mk('span', 'obj-read');
  if (o.toolbar) o.toolbar.replaceChildren(tabs, readout);
  const say = (t) => {
    status.text = t;
    // (its line only: the list keeps its scroll and its rows)
    const st = list.querySelector?.('[data-id="objStatus"]');
    if (st) st.textContent = t;
    else drawList();
  };
  // (its modifier stack, FEAT-143: objects/modifierPanel.js; the stage shows its result where no tool picks the mesh's faces)
  const mods = modifierStack({
    doc: () => D,
    store,
    say: (t) => say(t),
    active: () => active,
    changed: () => (invalidateLod(), touch()),
    redraw: (what) => o.onMesh?.(D, what),
    drawProps: () => drawProps(),
    // (a stack's change: one step of the Objects' undo, with the mesh's when it goes with one)
    record: (step) => recordStack(step),
    applyBase: (m, label, step) => {
      setMesh({ ...m, texture: m.texture ?? D.mesh?.texture ?? null }, { what: 'modifiers' });
      if (step) recordStack({ ...step, withMesh: true });
      invalidateLod();
      say(label);
      touch();
      draw();
    },
  });

  /* ---------------- the document ---------------- */
  /** An object of the library opened: its mesh read to sculpt (a designed one's own; an imported file's, turned). */
  async function open(id) {
    closeGroom();
    clearTimeout(saveT);
    if (saving) await saving;
    if (D.dirty) await save();
    const E = id ? await store.get(id) : null;
    D = { entry: E, mesh: null, sculpt: null, loading: !!E, dirty: false };
    // (another object: no part, no zone picked any more)
    selection.region = null;
    selection.hitZone = null;
    o.onRegionSelect?.(null);
    o.onHitZoneSelect?.(null);
    // (opened as it is: its default look, PLAN3 HL; no coat's fur shown, WP-COATS2)
    o.onLook?.(E, null);
    o.onCoat?.(E, null);
    remeshT.preview = null;
    remeshT.of = null;
    mods.reset();
    lodPreview = 0;
    o.onLod?.(0);
    draw();
    if (E) {
      let err = null;
      const L = await loadDesign(store, id, { base: true }).catch((e) => (console.warn('objects', e), (err = e), null));
      if (D.entry !== E) return D;
      D.loading = false;
      if (L) setMesh(L.mesh, { undoable: false });
      else {
        // (why: shown where the sections stop, with a way on: PLAN3 FZ)
        D.error = err ? `Its mesh could not be read (${err.message}).` : E.files?.length ? 'Its files are not in this browser.' : 'It has no mesh yet.';
        say(`${D.error} Import its files again (Import/Export), or start it from a shape (Shape).`);
      }
      o.onObject?.(E);
    }
    draw();
    return D;
  }
  /** The mesh shown and sculpted (undoable: as a step of the undo). */
  function setMesh(mesh, { undoable = true, what = 'mesh' } = {}) {
    if (D.sculpt && undoable) D.sculpt.replace(mesh);
    else {
      D.mesh = mesh;
      // (its sculpt layers as its entry keeps them: design.layers, the base in its .glb)
      D.sculpt = new MeshSculpt(mesh, { subdivide: D.sculpt?.subdivide ?? true, layers: D.entry?.design?.layers ?? null });
    }
    D.mesh = D.sculpt.mesh;
    D.error = null;
    brush.region = Math.min(brush.region, D.mesh.regions.length - 1);
    showFaces();
    o.onMesh?.(D, what);
  }
  /** The second row's face count: the object shown, now (also after a stroke split its faces). */
  function showFaces() {
    readout.textContent = D.mesh ? `${triangleCount(D.mesh).toLocaleString()} faces` : '';
  }
  /* ---------------- parts for rigging (FEAT-181: objects/rigPrep.js) ---------------- */
  function setPieces(pieces, said) {
    D.entry = normalizeEntry({ ...D.entry, pieces });
    D.rigPrep = null;
    touch(true);
    say(said);
    draw();
  }
  function prepRig() {
    if (!D.entry || !D.mesh) return null;
    const prep = prepareRig(D.entry, D.mesh, piecesOf(D.entry, D.mesh));
    const lines = prep.parts.some((p) => p.use === 'bend' && /mast/i.test(p.name)) ? standingRigging(prep).length : 0;
    D.rigPrep = prep;
    say(`Rig prepared: ${describePrep(prep)}${lines ? ` (${lines} shrouds and stays)` : ''}.`);
    drawList();
    return prep;
  }
  const rigName = () => String(D.entry?.name ?? 'object').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'object';
  /**
   * The prepared rig saved as a rig file, kept in this browser (FEAT-211: the assistant's saveObjectRig too); download:
   * true (⇩ Export) hands it over too. WP-SAVEUNIFORM: never downloaded by itself.
   */
  function saveRigFile({ download = false } = {}) {
    const prep = D.rigPrep?.object === D.entry?.id ? D.rigPrep : prepRig();
    if (!prep) return null;
    const file = rigFileOfObject(prep);
    const name = rigName();
    const kept = keepRigFile(name, file);
    if (download) o.download?.(`${name}${RIG_FILE_EXT}`, rigFileText(file), 'application/json');
    D.rigFile = name;
    // (its motion map reads the rig in, FEAT-165: its skeleton by the file, its parts' forces by their use; the Rig lists it, FEAT-169)
    const rid = Object.keys(file.rigs)[0];
    if (rid) saveMeta(motionFromRig(D.entry, file.rigs[rid], { ref: `${name}#${rid}` }));
    say(`Rig file ${name}${RIG_FILE_EXT}: ${describePrep(prep)}${kept ? ', kept in this browser (🎬 Rig events opens it)' : ''}; its motion map reads it.`);
    return { name, file };
  }
  /** A group of three of it with its rig (FEAT-211: the assistant's makeObjectRigGroup too); its rig file saved first when it has none. */
  function makeRigGroup({ download = false } = {}) {
    // (its rig file as saved, when it is this object's and its prepared rig is still there)
    const F = D.rigFile === rigName() && D.rigPrep?.object === D.entry?.id ? { name: D.rigFile } : saveRigFile({ download });
    if (!F) return null;
    const prep = D.rigPrep;
    const g = groupOfRig(prep, { file: F.name, rig: Object.keys(rigFileOfObject(prep).rigs)[0], name: `${D.entry.name} group` });
    const lib = loadGroups();
    putGroup(lib, g);
    saveGroups(lib);
    say(`Group “${g.name}”: ${g.members[0].count} of ${D.entry.name} with its rig, in 👥 Groups.`);
    return g;
  }
  /** Changed: saved a moment later (or now). */
  function touch(now = false) {
    if (!D.entry || !D.mesh) return;
    D.dirty = true;
    status.text = '● Saving…';
    const st = list.querySelector?.('[data-id="objStatus"]');
    if (st) st.textContent = status.text;
    clearTimeout(saveT);
    if (now) return save();
    saveT = setTimeout(save, 1200);
  }
  async function save() {
    if (!D.entry || !D.mesh) return;
    const doc = D;
    D.dirty = false;
    // (its levels being made again: saved after, with them)
    if (lodJob) await lodJob;
    // (its coatings into its entry, from their layers: what the world reads, FEAT-309)
    if (doc.mesh?.regions) doc.entry = normalizeEntry({ ...doc.entry, coatings: coatingsFromRegions(doc.mesh.regions) });
    // (its sculpt layers into its entry: their lattices; the base goes in the .glb)
    const { layers: _old, ...design } = doc.entry.design ?? {};
    const layers = doc.sculpt?.layersJSON();
    // (a level edited (FEAT-199): its own file, hand-made and locked; else the full mesh)
    const job = doc.level
      ? saveLevelMesh(store, doc.entry.id, doc.level, doc.mesh, { entry: doc.entry })
      : // (a modifier stack's result is the object; its mesh the base beside it: FEAT-143)
        mods.result(doc).then((out) => saveDesign(store, out ?? doc.mesh, { entry: doc.entry, design: layers ? { ...design, layers } : design, thumb: o.thumb, maps: o.layerMaps ?? null, base: design.modifiers?.length ? doc.mesh : null }));
    saving = job
      .then((E) => {
        if (doc === D) D.entry = E;
        status.text = `✓ Saved: "${E.name}"${doc.level ? ` (LOD ${doc.level}, by hand)` : ''}`;
        o.onSaved?.(E);
        if (doc.lodChanged) remakeLevelsSoon(doc);
        drawList();
        return E;
      })
      .catch((e) => {
        status.text = `⚠ Not saved: ${e.message}`;
        drawList();
      });
    const E = await saving;
    saving = null;
    return E;
  }
  /** What only changes its entry (name, tags, collision, weight): kept with its shape made again. */
  async function saveMeta(patch) {
    if (!D.entry) return;
    const E = normalizeEntry({ ...D.entry, ...patch });
    D.entry = E;
    if (D.mesh && (isDesigned(E) || patch.collision)) return touch(true);
    await store.save(E);
    o.onSaved?.(E);
    say(`✓ Saved: "${E.name}"`);
  }
  async function updateHitZone(id, patch) {
    if (!D.entry) return;
    const zones = (D.entry.hitZones ?? []).map((z) => z.id === id ? normalizeHitZone({ ...z, ...patch }) : z);
    const E = normalizeEntry({ ...D.entry, hitZones: zones });
    D.entry = E;
    await store.save(E);
    o.onSaved?.(E);
    o.onHitZoneSelect?.(id);
  }

  /** A new object in the library: a primitive's or a voxel block's (or a mesh made elsewhere), opened. */
  async function create({ name, from = 'sphere', mesh = null, source = 'designed', design = null, category = null } = {}) {
    const all = await store.list();
    const m = mesh ?? startMesh(from);
    const E = await saveDesign(store, m, { name: uniqueName(all, name || PRIMITIVES[from] || 'Object'), source, design: design ?? { from }, category, thumb: o.thumb });
    await open(E.id);
    o.onObject?.(E);
    return E;
  }

  /* ---------------- the outliner ---------------- */
  async function hierarchyPath(E) {
    const names = [E.name];
    let parentId = E.parentId;
    const seen = new Set([E.id]);
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = await store.get(parentId);
      if (!parent) break;
      names.unshift(parent.name);
      parentId = parent.parentId;
    }
    return names;
  }
  async function drawList() {
    list.replaceChildren();
    regionBtns.length = 0;
    zoneBtns.length = 0;
    const E = D.entry;
    const path = E ? await hierarchyPath(E) : null;
    list.append(mk('h3', null, E ? `📦 ${E.name}` : 'No object'));
    if (!E) {
      list.append(mk('p', 'hint', 'Make one in the top bar: 📦 Objects ▾ › + New object…'));
      const tools = mk('div', 'tools');
      tools.append(
        btn('+ New', () => openNewObject({ host: root, onCreate: async ({ name, from }) => create({ name, from }) }), 'Create an object from a primitive or import', '', 'objNavNew'),
        btn('Import', () => openImport(), 'Import a model, photo or point cloud (a dialog)', '', 'objNavImport'),
        btn('Tree', async () => {
          say('Generating a tree…');
          try {
            const mesh = await generateTreeMesh({});
            const E = await create({ name: 'Tree', mesh, source: 'designed', design: { from: 'tree', tree: { ...TREE_DEFAULTS } } });
            const { saveLod } = await import('./library.js');
            await saveLod(store, E.id, { count: 2 });
            say('Generated a tree.');
          } catch (e) { say(`Tree not generated: ${e.message}`); }
        }, 'Generate a procedural tree (threejs-tree-gen)', '', 'objNavTree'),
        btn('Dead tree', async () => {
          say('Generating a dead tree…');
          try {
            const mesh = await generateTreeMesh({ habit: 'dead' });
            const E = await create({ name: 'Dead tree', mesh, source: 'designed', design: { from: 'tree', tree: { ...TREE_DEFAULTS, habit: 'dead' } } });
            const { saveLod } = await import('./library.js');
            await saveLod(store, E.id, { count: 2 });
            say('Generated a dead tree.');
          } catch (e) { say(`Tree not generated: ${e.message}`); }
        }, 'Generate a procedural dead tree (leafless, threejs-tree-gen)', '', 'objNavDeadTree'),
      );
      list.append(tools);
      return;
    }
    list.append(mk('p', 'hint', `${categoryOf(E)}${E.design?.imported ? ` · ${E.design.imported}, worked on here` : ''}${E.tags.length ? ` · ${E.tags.join(', ')}` : ''}`));
    const navTools = mk('div', 'tools');
    navTools.append(
      btn('+ New', () => openNewObject({ host: root, onCreate: async ({ name, from }) => create({ name, from }) }), 'Create an object', '', 'objNavNew'),
      btn('Import', () => openImport(), 'Import files or create from a photo/cloud (a dialog)', '', 'objNavImport'),
      btn('Tools', (e) => { const r = e.currentTarget.getBoundingClientRect(); openObjectContextMenu(r.left, r.bottom); }, 'Right-click tools for the object', '', 'objNavTools'),
      btn('Tree', async () => {
        say('Generating a tree…');
        try {
          const mesh = await generateTreeMesh({});
          const E = await create({ name: 'Tree', mesh, source: 'designed', design: { from: 'tree', tree: {} } });
          const { saveLod } = await import('./library.js');
          await saveLod(store, E.id, { count: 2 });
          say('Generated a tree.');
        } catch (e) { say(`Tree not generated: ${e.message}`); }
      }, 'Generate a procedural tree (threejs-tree-gen)', '', 'objNavTree2'),
      btn('Dead tree', async () => {
        say('Generating a dead tree…');
        try {
          const mesh = await generateTreeMesh({ habit: 'dead' });
          const E = await create({ name: 'Dead tree', mesh, source: 'designed', design: { from: 'tree', tree: { ...TREE_DEFAULTS, habit: 'dead' } } });
          const { saveLod } = await import('./library.js');
          await saveLod(store, E.id, { count: 2 });
          say('Generated a dead tree.');
        } catch (e) { say(`Tree not generated: ${e.message}`); }
      }, 'Generate a procedural dead tree (leafless, threejs-tree-gen)', '', 'objNavDeadTree2'),
    );
    list.append(navTools);
    // (its looks: the frigate's flags, a dog's breed, an ape's build; drawn on the stage, placed as '<id>#<look>': PLAN3 HL)
    const LK = objectLooks(E);
    if (LK) {
      const row = mk('div', 'row');
      row.title = LK.kind === 'look' ? 'Its looks (its entry’s looks): shown here, and placed in it' : 'Its variants (drawn from its figure): shown here, and placed as it';
      row.append(mk('span', null, LK.kind === 'look' ? 'Look' : 'Variant'), select(LK.list.map((l) => [l.key, l.label]), D.look ?? LK.default, (v) => setLook(v), 'objLook'));
      list.append(row);
    }
    // (a creature's coats, its species' groom presets, as its looks: shown here tinted, placed as the animal in it; FEAT-275)
    const CT = objectCoats(E);
    if (CT) {
      const row = mk('div', 'row');
      row.title = 'Its coats (its entry’s coats: each a groom preset of its species, edited in the Rig: Groom, Save as species preset): shown here, and placed as the animal in it';
      row.append(mk('span', null, 'Coat'), select(CT.list.map((l) => [l.key, l.label]), D.coat ?? CT.default, (v) => setCoat(v), 'objCoat'));
      list.append(row);
    }
    // (a horse's or a dog's tack, its entry's wears.tack: placed as the animal wearing it, FEAT-461 sim/animalTack.js)
    const TK = objectTack(E);
    if (TK) {
      const row = mk('div', 'row');
      row.title = 'What it wears when placed (its tack: the 📦 kit/tack objects fitted to it; edited further in the Rig, Gear & loadout)';
      row.append(mk('span', null, 'Tack'));
      D.tack = (D.tack ?? []).filter((k) => TK.list.some((t) => t.key === k));
      for (const t of TK.list) {
        const l = mk('label', null);
        const i = document.createElement('input');
        i.type = 'checkbox';
        i.checked = D.tack.includes(t.key);
        i.dataset.tack = t.key;
        i.addEventListener('change', () => {
          D.tack = i.checked ? [...D.tack, t.key] : D.tack.filter((k) => k !== t.key);
          if (active === 'place') draw();
        });
        l.append(i, ' ' + t.label);
        row.append(l);
      }
      list.append(row);
    }
    if (D.loading) list.append(mk('p', 'hint', 'Reading its mesh…'));
    if (D.mesh) {
      const B = meshBounds(D.mesh);
      list.append(mk('p', 'hint', `${B.size.map((v) => v.toFixed(2)).join(' × ')} m · ${triangleCount(D.mesh).toLocaleString()} faces · ${vertexCount(D.mesh).toLocaleString()} vertices`));
      list.append(mk('h4', null, 'Object hierarchy'));
      if (E.parentId) {
        const parent = await store.get(E.parentId);
        const parentPath = parent ? await hierarchyPath(parent) : ['Parent'];
        const parentBtn = mk('button', '', `↖ ${parent?.name ?? 'Parent'}`);
        parentBtn.type = 'button';
        parentBtn.addEventListener('click', () => open(E.parentId));
        parentBtn.addEventListener('contextmenu', (e) => { e.preventDefault(); openObjectContextMenu(e.clientX, e.clientY); });
        list.append(parentBtn);
      }
      if (E.children?.length) {
        const subs = mk('div', 'list');
        subs.dataset.id = 'objSubobjects';
        for (const id of E.children) {
          const c = await store.get(id);
          if (!c) continue;
          const row = mk('div', 'row');
          const b = mk('button', '', `◻ ${c.name}`);
          b.type = 'button';
          b.addEventListener('click', async () => {
            if (c) open(id);
          });
          b.addEventListener('contextmenu', (e) => { e.preventDefault(); openObjectContextMenu(e.clientX, e.clientY); });
          const pull = btn('⇥ piece', async () => {
            try {
              const r = await absorbObject(store, E.id, id);
              await open(r.parent.id);
              say(`Pulled ${c.name} into ${E.name} as the piece “${r.piece.name}”.`);
            } catch (err) {
              say(`Not pulled in: ${err.message}`);
            }
          }, 'Pull this object into this object as a piece');
          row.append(b, pull);
          subs.append(row);
        }
        list.append(subs);
      }
      drawLevels(E);
      list.append(mk('h4', null, 'Hit zones'));
      if (E.hitZones?.length) {
        const z = mk('div', 'list');
        z.dataset.id = 'objHitZones';
        for (const zone of E.hitZones) {
          const b = mk('button', '', `◎ ${zone.name} ×${zone.multiplier}`);
          b.type = 'button';
          b.addEventListener('click', () => {
            selection.hitZone = zone.id;
            selection.region = null;
            markSelection();
            section('physics');
            o.onHitZoneSelect?.(zone.id);
          });
          b.dataset.hitZone = zone.id;
          zoneBtns.push({ b, id: zone.id });
          b.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            selection.hitZone = zone.id;
            selection.region = null;
            markSelection();
            o.onHitZoneSelect?.(zone.id);
            openHitZoneMenu(zone.id, e.clientX, e.clientY);
          });
          z.append(b);
        }
        list.append(z);
      }
      const hitTools = mk('div', 'tools');
      hitTools.append(btn('+ Hit zone', () => addHitZoneTool(), 'Add a drawn hit zone to this object', '', 'objHitZoneAddOutliner'));
      list.append(hitTools);
      list.append(mk('h4', null, 'Regions'));
      const box = mk('div', 'list');
      box.dataset.id = 'objRegions';
      D.mesh.regions.forEach((r, k) => {
        const b = mk('button', k === brush.region ? 'on' : '', `${k === brush.region ? '★ ' : ''}${r.name} (${r.material})`);
        b.type = 'button';
        b.dataset.region = String(k);
        b.title = 'The region painted (Materials › Paint); right-click its tools';
        b.addEventListener('click', () => selectRegion(k));
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); selectRegion(k); openObjectContextMenu(e.clientX, e.clientY); });
        box.append(b);
        regionBtns.push({ b, k });
      });
      list.append(box);
      const regionTools = mk('div', 'tools');
      regionTools.append(
        btn('+ Region', () => addRegionTool(), 'Add a mesh region and select it', '', 'objRegionAdd'),
      );
      list.append(regionTools);
      const splitRow = mk('div', 'tools');
      splitRow.append(
        btn('Split picked', async () => {
          const r = await splitObject(store, E.id, { regions: [brush.region] });
          await store.save(normalizeEntry({ ...await store.get(E.id), children: [...new Set([...(E.children ?? []), ...r.children.map((c) => c.id)])] }));
          if (r.children[0]) open(r.children[0].id);
          say(`Made subobject: ${r.children.map((c) => c.name).join(', ')}`);
        }, 'Make the picked region a separate object, linked in the outliner', '', 'objSplitPicked'),
        btn('Split all regions', async () => {
          const r = await splitObject(store, E.id, { regions: D.mesh.regions.map((_, k) => k) });
          await store.save(normalizeEntry({ ...await store.get(E.id), children: [...new Set([...(E.children ?? []), ...r.children.map((c) => c.id)])] }));
          draw();
          say(`Made ${r.children.length} subobjects`);
        }, 'Make every region a separate linked object', '', 'objSplitAll'),
      );
      list.append(splitRow);
      // (its pieces: named parts of this object, not objects of the library; objects/pieces.js)
      // (a garment taken off a figure, FEAT-204: its kind and how it is worn, the user's to change)
      if (E.garment) {
        const G = normalizeGarment(E.garment);
        const grow = mk('div', 'row');
        grow.dataset.id = 'objGarment';
        const kind = mk('select', 'use');
        kind.dataset.id = 'objGarmentKind';
        kind.title = 'What this garment is (what it covers and replaces on whoever wears it)';
        for (const k of GARMENT_KIND_KEYS) {
          const op = mk('option', '', GARMENT_KINDS[k].label);
          op.value = k;
          if (k === G.kind) op.selected = true;
          kind.append(op);
        }
        const fit = mk('select', 'use');
        fit.dataset.id = 'objGarmentFit';
        fit.title = 'Rigid at its attach point (a hat), or fitted to his body and skinned as cloth (a jacket, boots)';
        for (const [v, l] of [['rigid', 'rigid (at its point)'], ['cloth', 'cloth (fitted, skinned)']]) {
          const op = mk('option', '', l);
          op.value = v;
          if (v === G.fit) op.selected = true;
          fit.append(op);
        }
        const save = async (patch) => {
          const K = GARMENT_KINDS[patch.kind ?? G.kind];
          const g = normalizeGarment({ ...G, ...(patch.kind ? { covers: K.covers, fit: K.fit, layer: K.layer } : {}), ...patch });
          await store.save(normalizeEntry({ ...await store.get(E.id), garment: g, tags: [...new Set([...(E.tags ?? []).filter((t) => !GARMENT_KIND_KEYS.includes(t)), 'garment', g.kind])] }));
          say(`${E.name}: a garment, ${GARMENT_KINDS[g.kind].label.toLowerCase()}, ${g.fit === 'rigid' ? 'rigid at its point' : 'fitted as cloth'} (covers ${g.covers.join(', ')}).`);
          draw();
        };
        kind.addEventListener('change', () => save({ kind: kind.value }));
        fit.addEventListener('change', () => save({ fit: fit.value }));
        grow.append(mk('span', '', `👕 Garment${G.source?.from ? ` (from ${G.source.piece ?? 'a piece'})` : ''}:`), kind, fit);
        list.append(grow);
      }
      list.append(mk('h4', null, 'Pieces'));
      const pieces = piecesOf(E, D.mesh);
      const pieceBox = mk('div', 'list');
      pieceBox.dataset.id = 'objPieces';
      for (const [k, p] of pieces.entries()) {
        const row = mk('div', 'row');
        const b = mk('button', '', `▣ ${p.name}${p.tags?.length ? ` · ${p.tags.join(', ')}` : ''}${p.phys?.role ? ` (${p.phys.role})` : ''}`);
        b.type = 'button';
        // (the work it starts, FEAT-211: styling, animation)
        const starts = pieceWork(p);
        b.title = `${pieceFaces(D.mesh, p).size} triangles${p.material ? `, ${p.material}` : ''}${starts.length ? `; starts ${starts.map((w) => `${w.work} ${w.what} (${w.where})`).join(', ')}` : ''}; right-click for its tools`;
        b.addEventListener('click', () => say(`Piece ${p.name}: ${pieceFaces(D.mesh, p).size} triangles, ${p.material ?? 'material as its region'}${p.phys ? `, physics ${p.phys.role ?? p.phys.hit}` : ''}.`));
        const pieceToObject = async () => {
          try {
            const r = await promotePiece(store, E.id, p.id);
            await store.save(normalizeEntry({ ...await store.get(E.id), children: [...new Set([...(E.children ?? []), r.child.id])] }));
            await open(r.child.id);
            say(`Made object “${r.child.name}” from piece “${p.name}”.`);
          } catch (err) {
            say(`Not converted: ${err.message}`);
          }
        };
        // (what it is for its rig, FEAT-181: rigid, on a pivot, cloth, a line, bends, flutters, hangs, worn, carried)
        const use = mk('select', 'use');
        use.dataset.id = 'objPieceUse';
        use.title = `What this piece is for its rig: ${USE_MAKES[useOfPart(p)]}`;
        for (const u of PART_USE_KEYS) {
          const op = mk('option', '', u);
          op.value = u;
          op.title = `${PART_USES[u].label} (${PART_USES[u].note})`;
          if (u === useOfPart(p)) op.selected = true;
          use.append(op);
        }
        const setUse = (u) => setPieces(pieces.map((q, i) => (i === k ? { ...q, rig: { ...(q.rig ?? {}), use: u } } : q)), `${p.name}: ${PART_USES[u].label.toLowerCase()}.`);
        use.addEventListener('change', () => setUse(use.value));
        const pieceSeparate = () => {
          const r = separatePiece(D.mesh, pieces, k);
          if (!r.made.length) return say(`${p.name} is one connected part: nothing to separate (pick faces in Edit and give them to a part).`);
          setPieces(r.pieces, `${p.name} separated into ${r.made.length} parts.`);
        };
        // (FEAT-204: saved as a garment another figure can wear: tagged by its name and place on this one)
        const pieceToGarment = async () => {
          try {
            const r = await promotePiece(store, E.id, p.id, { garment: true });
            await store.save(normalizeEntry({ ...await store.get(E.id), children: [...new Set([...(E.children ?? []), r.child.id])] }));
            const g = r.child.garment;
            say(`Saved “${r.child.name}” as a garment: ${GARMENT_KINDS[g.kind].label.toLowerCase()}, ${g.fit === 'rigid' ? 'rigid at its point' : 'fitted as cloth'}, covers ${g.covers.join(', ')}. Wear it in the Rig (drop it on a man, or Agent › Kit).`);
            draw();
          } catch (err) {
            say(`Not saved as a garment: ${err.message}`);
          }
        };
        // (its tools in a right-click: the row keeps the piece's name and what it is for its rig)
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const cur = useOfPart(p);
          openContextMenu({
            x: e.clientX,
            y: e.clientY,
            title: `▣ ${p.name}`,
            items: [
              { label: 'Make an object of it', action: () => pieceToObject() },
              { label: 'Save it as a garment', action: () => pieceToGarment() },
              { label: 'Separate into its connected parts', action: () => pieceSeparate() },
              '-',
              ...PART_USE_KEYS.map((u) => ({
                label: `${u === cur ? '● ' : ''}For its rig: ${PART_USES[u].label}`,
                title: PART_USES[u].note,
                action: () => setUse(u),
              })),
            ],
          });
        });
        row.append(b, use);
        pieceBox.append(row);
      }
      list.append(pieceBox);
      const pieceTools = mk('div', 'tools');
      pieceTools.append(
        btn('Propose split', () => {
          const r = proposePieces(E, D.mesh);
          D.entry = normalizeEntry({ ...D.entry, pieces: r.pieces, tags: [...new Set([...(E.tags ?? []), ...r.tags])] });
          touch(true);
          // (and what work each piece starts, FEAT-211: its face in §Head, its groom in §Hair, its part of the rig)
          const work = describeWork(proposalWork(r.pieces));
          say(`Proposed ${r.pieces.length} piece${r.pieces.length === 1 ? '' : 's'} (${r.note})${r.tags.length ? `, tags: ${r.tags.join(', ')}` : ''}.${work ? ` Starts: ${work}.` : ''}`);
          draw();
        }, 'Propose how it splits into pieces from its parts names, materials and shape', '', 'objPiecePropose'),
        btn('Separate plant', () => {
          const r = separatePlant(D.mesh, { fronds: 6 });
          setPieces(r.pieces, `Separated by its shape: its trunk (${r.pieces[0].faces?.length ?? 0} faces, up to ${r.crown[1].toFixed(2)} m) and ${r.pieces.length - 1} fronds.`);
        }, 'A plant of one merged mesh (a generated palm): its trunk followed up its axis to the crown, the crown in fronds', '', 'objPlantSplit'),
      );
      list.append(pieceTools);
      // (prepared for rigging: the skeleton and the parts' rig from the pieces; a rig file; a group of it)
      list.append(mk('h4', null, 'Rig from its parts'));
      const rigTools = mk('div', 'tools');
      rigTools.append(
        btn('Prepare rig', () => prepRig(), 'Bones for its pivots, chains for what bends, cloth pinned, lines tied (a ship’s shrouds and stays too)', '', 'objRigPrep'),
        btn('Save rig file', () => saveRigFile(), 'The rig as a rig file (the Rig’s format: open it in 🎬 Rig events, edit its Skeleton & IK), kept in this browser (⇩ Export hands it over)', '', 'objRigSave'),
        btn('⇩ Export', () => saveRigFile({ download: true }), 'Its rig file handed over as a file (to put in public/examples/rigs/ with its line in index.json)', '', 'objRigExport'),
        btn('Make group', () => makeRigGroup(), 'A group of three of it with its rig (👥 Groups: a grove, a platoon, a squadron)', '', 'objRigGroup'),
      );
      list.append(rigTools);
      if (D.rigPrep?.object === E.id) list.append(mk('p', 'hint', `Prepared: ${describePrep(D.rigPrep)}.`));
      const explodeRow = mk('div', 'row');
      explodeRow.append(slider('Explode', explodeK, 0, 1, 0.05, (v) => { explodeK = v; o.onMesh?.(D, 'explode'); }, 'objExplode'));
      list.append(explodeRow);
    }
    const st = mk('p', 'obj-status', status.text);
    st.dataset.id = 'objStatus';
    list.append(st);
    showFaces();
  }

  /* ---------------- the sections ---------------- */
  /**
   * A section that works on the mesh, without one: why, and a way on (it stopped the panes after an
   * import whose mesh could not be read, with nothing to do there: PLAN3 FZ). An imported object's
   * mesh is read as a designed one's (objects/library.js loadDesign: its parts as regions, its uv and
   * textures kept) and saved as one at its first change.
   */
  const need = (to) => {
    if (D.mesh) return true;
    if (!D.entry) return to.append(mk('p', 'hint', 'No object picked: 📦 Objects ▾ in the top bar.')), false;
    if (D.loading) return to.append(mk('p', 'hint', 'Reading its mesh…')), false;
    to.append(mk('p', 'hint', D.error ?? 'Its mesh is not in this browser.'));
    const r = mk('div', 'row');
    r.append(btn('Import its files again…', () => openImport(), 'Import: its 3D files (a dialog)', '', 'objNeedImport'), btn('Create a primitive', () => openPrimitiveMenu(), 'Create a new primitive in the outliner', '', 'objNeedPrimitive'));
    to.append(r);
    return false;
  };
  function openPrimitiveMenu(x = 0, y = 0) {
    openContextMenu({
      x, y,
      title: 'Create in this object',
      items: [
        ...PRIMITIVE_KEYS.filter((k) => k !== 'plane').map((k) => ({
          label: `Add ${PRIMITIVES[k].toLowerCase()}`,
          action: () => D.entry ? addShape(k) : create({ from: k }),
        })),
        { label: 'Import a 3D file', action: () => openImport() },
        { label: 'Create from photo / point cloud', action: () => openImport() },
      ],
    });
  }
  async function addRegionTool() {
    if (!D.entry || !D.mesh) return say('Open an object first.');
    D.mesh.regions.push(defaultRegion(D.mesh.regions.length));
    brush.region = D.mesh.regions.length - 1;
    selection.region = brush.region;
    selection.hitZone = null;
    touch();
    draw();
    section('materials');
  }
  function addHitZoneTool() {
    if (!D.entry) return say('Open an object first.');
    const zones = [...(D.entry.hitZones ?? [])];
    const z = defaultHitZone(zones.length + 1);
    saveMeta({ hitZones: [...zones, z] }).then(() => {
      selection.hitZone = z.id;
      selection.region = null;
      section('physics');
      o.onHitZoneSelect?.(z.id);
      draw();
    });
  }
  async function combineLibraryObjects(op) {
    if (!D.mesh) return say('Open a model first.');
    const ids = [...librarySelection];
    if (!ids.includes(D.entry?.id)) ids.unshift(D.entry.id);
    if (ids.length < 2) return say('Select at least two library objects.');
    const docs = [];
    for (const id of ids) {
      if (id === D.entry.id) docs.push({ id, mesh: cloneMesh(D.mesh) });
      else {
        const L = await loadDesign(store, id).catch(() => null);
        if (L?.mesh) docs.push({ id, mesh: cloneMesh(L.mesh) });
      }
    }
    if (docs.length < 2) return say('Those objects have no meshes available.');
    let result = docs[0].mesh;
    for (let i = 1; i < docs.length; i++) {
      result = op === 'intersect'
        ? await booleanAsync(result, docs[i].mesh, 'intersect')
        : op === 'subtract'
          ? await booleanAsync(result, docs[i].mesh, 'subtract')
          : await booleanAsync(result, docs[i].mesh, 'add');
    }
    applyMesh(result, 'combine', `${ids.length} selected objects: ${op}.`);
    say(`Combined: ${op} on ${ids.length} selected objects.`);
  }
  function openObjectContextMenu(x = 0, y = 0) {
    const regionContext = selection.region != null && selection.hitZone == null;
    const hitContext = selection.hitZone != null;
    const items = hitContext ? [
      { label: 'Edit hit zone', action: () => section('physics') },
      { label: 'Move hit zone', action: () => o.hitZoneTool?.('translate') },
      { label: 'Scale hit zone', action: () => o.hitZoneTool?.('scale') },
      { label: 'Apply force', action: () => o.testForce?.({ kind: 'hitZone', id: selection.hitZone, direction: forceDir(), strength: forceTest.strength }) },
      '-',
      { label: 'Remove hit zone', action: () => removeHitZone(selection.hitZone), danger: true },
    ] : regionContext ? [
      { label: 'Edit region material', action: () => section('materials') },
      { label: 'Pick region faces', action: () => {
        edit.sel = emptySel('face');
        D.mesh.reg.forEach((r,t) => r === brush.region && edit.sel.faces.add(t));
        section('edit');
      } },
      { label: 'Create submodel from region', action: () => splitObject(store, D.entry.id, { regions: [brush.region] }).then((r) => (say(`Split ${r.children.length} submodel(s).`), r.children[0] && open(r.children[0].id))) },
      { label: 'Set region behaviour', action: () => { selection.hitZone = null; section('physics'); draw(); } },
      '-',
      { label: 'Guess region role from name', action: () => {
        const r = D.mesh.regions[brush.region];
        const g = roleOfName(r.name);
        if (g) r.phys = normalizePhys({ role:g });
        touch(); draw();
      } },
      '-',
      { label: 'Remove region', danger: true, action: () => removeRegion(brush.region) },
    ] : [
      { label: 'New primitive', action: () => openPrimitiveMenu(x, y) },
      { label: 'Import…', action: () => openImport() },
      { label: 'Add region', action: () => addRegionTool() },
      { label: 'Add hit zone', action: () => addHitZoneTool() },
      '-',
      { label: 'Add shape', action: () => D.entry ? addShape('box') : openPrimitiveMenu(x, y), disabled: !D.entry },
      { label: 'Subtract with selected', action: () => combineLibraryObjects('subtract'), disabled: librarySelection.size < 2 },
      { label: 'Intersect with selected', action: () => combineLibraryObjects('intersect'), disabled: librarySelection.size < 2 },
      { label: 'Combine selected', action: () => combineLibraryObjects('add'), disabled: librarySelection.size < 2 },
      '-',
      { label: 'Subdivide mesh', action: () => subdivideAll(), disabled: !D.entry || !D.mesh },
      { label: 'Resize whole object', action: () => (setEditMode('face'), editOp('all'), section('edit'), o.onTool?.('scale')), disabled: !D.entry || !D.mesh },
      { label: 'Set sharp-edge angle…', action: () => askText('Crease angle (0–180 degrees):', String(creaseOf(D.entry))).then((v) => v != null && setCrease(Number(v))), disabled: !D.entry || !D.mesh },
      { label: 'Pick region faces', action: () => { edit.sel = emptySel('face'); D.mesh.regions.forEach((r,k) => k===brush.region && D.mesh.reg.forEach((q,t)=>q===k&&edit.sel.faces.add(t))); section('edit'); }, disabled: !D.entry || !D.mesh },
      { label: 'Create region from picked faces', action: () => assignPicked(-1), disabled: !D.entry || !D.mesh },
      { label: 'Guess region roles from names', action: () => {
        D.mesh.regions.forEach((r) => { const g = roleOfName(r.name); if (g && !r.phys?.role) r.phys = normalizePhys({ role:g }); });
        touch(); draw();
      }, disabled: !D.entry || !D.mesh },
      '-',
      { label: 'Remove selected hit zone', action: () => removeHitZone(selection.hitZone), disabled: !selection.hitZone },
      { label: 'Split picked region', action: () => splitObject(store, D.entry.id, { regions: [brush.region] }).then((r) => (say(`Split ${r.children.length} submodel(s).`), draw(), r.children[0] && open(r.children[0].id))), disabled: !D.entry || !D.mesh },
      { label: 'Split all regions', action: () => splitObject(store, D.entry.id, { regions: D.mesh.regions.map((_, k) => k) }).then((r) => (say(`Split ${r.children.length} submodels.`), draw())), disabled: !D.entry || !D.mesh },
    ];
    openContextMenu({ x, y, title: D.entry?.name ?? 'Objects', items });
  }
  /** The outliner's region and hit-zone rows marked in place (a click changes them only: the list keeps its scroll). */
  function markSelection() {
    for (const { b, k } of regionBtns) {
      const on = k === brush.region;
      b.classList.toggle('on', on);
      const r = D.mesh?.regions[k];
      if (r) b.textContent = `${on ? '★ ' : ''}${r.name} (${r.material})`;
    }
    for (const { b, id } of zoneBtns) b.classList.toggle('on', id === selection.hitZone);
  }
  /** A region picked in the outliner: painted, and shown in the 3D view; its own section drawn again. */
  function selectRegion(k) {
    if (k == null) {
      // (every part shown at once: none picked)
      selection.region = null;
      selection.hitZone = null;
      markSelection();
      o.onRegionSelect?.(null);
    } else {
      brush.region = k;
      selection.region = k;
      selection.hitZone = null;
      markSelection();
      o.onRegionSelect?.(k);
    }
    if (active === 'physics' || active === 'materials' || active === 'uv') drawProps();
  }
  /** A hit zone's menu (its row in the outliner): its tools, and taking it off. */
  function openHitZoneMenu(id, x, y) {
    const zone = (D.entry?.hitZones ?? []).find((z) => z.id === id);
    if (!zone) return;
    openContextMenu({
      x, y,
      title: `◎ ${zone.name}`,
      items: [
        { label: 'Edit hit zone', action: () => section('physics') },
        { label: 'Move hit zone', action: () => o.hitZoneTool?.('translate') },
        { label: 'Scale hit zone', action: () => o.hitZoneTool?.('scale') },
        { label: 'Push it (a click on the object)…', action: () => (section('physics'), armPush(true)) },
        '-',
        { label: 'Remove hit zone', danger: true, action: () => removeHitZone(id) },
      ],
    });
  }
  /** A hit zone taken off the object (its entry saved). */
  function removeHitZone(id) {
    if (!id || !D.entry) return;
    const zones = (D.entry.hitZones ?? []).filter((z) => z.id !== id);
    if (selection.hitZone === id) selection.hitZone = null;
    saveMeta({ hitZones: zones }).then(() => (markSelection(), draw()));
  }
  /** A region taken off the mesh: its faces go to the first region left, its pieces lose it. One step of the undo. */
  function removeRegion(k) {
    if (!D.mesh || !(k >= 0)) return;
    if (D.mesh.regions.length <= 1) return say('It has one region: nothing to remove (add one first).');
    const m = cloneMesh(D.mesh);
    const name = m.regions[k]?.name ?? `Region ${k + 1}`;
    const into = m.regions[0]?.name ?? 'the first region';
    for (let t = 0; t < m.reg.length; t++) if (m.reg[t] === k) m.reg[t] = 0;
    m.regions.splice(k, 1);
    for (let t = 0; t < m.reg.length; t++) if (m.reg[t] > k) m.reg[t]--;
    if (D.entry?.pieces?.length) {
      const pieces = D.entry.pieces
        .map((p) => ({ ...p, regions: (p.regions ?? []).filter((r) => r !== k).map((r) => (r > k ? r - 1 : r)) }))
        .filter((p) => p.regions.length || p.faces?.length);
      if (pieces.length) D.entry = normalizeEntry({ ...D.entry, pieces });
    }
    brush.region = Math.max(0, Math.min(brush.region, m.regions.length - 1));
    selection.region = brush.region;
    selection.hitZone = null;
    applyMesh(m, 'regions', `${name} removed; its faces went to ${into}.`);
    o.onRegionSelect?.(selection.region);
  }
  /** A level's menu (its row in the outliner): edit it, show it, lock it, make it again. */
  function openLevelMenu(k, x, y) {
    const L = normalizeLod(D.entry?.lod);
    const lv = k ? L?.levels?.[k - 1] : null;
    openContextMenu({
      x, y,
      title: k ? `LOD ${k}` : 'LOD 0 (full mesh)',
      items: [
        { label: k ? `Edit LOD ${k}` : 'Edit the full mesh', action: () => editLevel(k) },
        { label: lodPreview === k ? `Show the full mesh again` : `Show ${k ? `LOD ${k}` : 'the full mesh'} on the stage`, action: () => previewLod(lodPreview === k ? 0 : k) },
        ...(k ? [
          { label: lv?.locked ? 'Unlock it (made again by its recipe)' : 'Lock it (kept as it is)', action: () => setLevel(k, { locked: !lv?.locked }, lv?.locked ? 'unlocking…' : 'locking…') },
          { label: 'Make it again', action: () => setLevel(k, {}, 'making it again…') },
        ] : []),
        '-',
        { label: 'Add a simpler level', action: addLevel, disabled: (L?.levels.length ?? 0) >= LOD_MAX_LEVELS },
        { label: 'Remove all LOD levels', danger: true, action: removeLod, disabled: !L },
      ],
    });
  }
  /**
   * Its mesh changed (FEAT-199): its full mesh's, its levels made again by their recipes once it is saved, the
   * locked ones marked stale (library.js remakeLod); a level's own (edited as a level), it is kept as hand-made.
   */
  function invalidateLod() {
    if (!D.entry?.lod || D.level) return;
    D.lodChanged = true;
    if (lodPreview) {
      lodPreview = 0;
      o.onLod?.(0);
    }
  }
  /** Its levels made again a moment after it is saved (not while it is being changed). */
  function remakeLevelsSoon(doc) {
    clearTimeout(lodTimer);
    lodTimer = setTimeout(() => {
      if (doc !== D || !doc.lodChanged || doc.level) return;
      if (doc.dirty || saving || lodJob) return remakeLevelsSoon(doc);
      doc.lodChanged = false;
      say('Making its levels again…');
      lodJob = remakeLod(store, doc.entry.id)
        .then((E) => {
          if (!E || doc !== D) return;
          D.entry = { ...D.entry, lod: E.lod, files: E.files, rev: E.rev };
          o.onSaved?.(E);
          const L = normalizeLod(E.lod);
          const stale = L?.levels.filter((l) => l.stale).length ?? 0;
          say(`✓ Levels made again: ${L.levels.map((l, i) => `LOD ${i + 1} ${l.triangles.toLocaleString()}${l.stale ? ' (stale)' : ''}`).join(', ')}${stale ? '. A stale level is locked: unlock it, or edit it to match.' : '.'}`);
        })
        .catch((e) => say(`Its levels were not made again: ${e.message}`))
        .finally(() => {
          lodJob = null;
          draw();
        });
    }, o.lodDelay ?? 2500);
  }
  /**
   * A level made the mesh being edited (FEAT-199; 0: the full mesh again): its own undo; saved to its file, as
   * hand-made and locked (library.js saveLevelMesh). The full mesh is kept aside meanwhile.
   */
  async function editLevel(k) {
    if (!D.entry || !D.mesh) return;
    k = Math.max(0, Math.round(k) || 0);
    if (k === (D.level ?? 0)) return;
    clearTimeout(saveT);
    if (D.dirty) await save();
    if (saving) await saving;
    const doc = D;
    if (k === 0) {
      doc.sculpt = doc.full.sculpt;
      doc.full = null;
      doc.level = 0;
    } else {
      let m;
      try {
        m = await loadLodMesh(store, doc.entry, k, { placed: true });
      } catch (e) {
        return say(`LOD ${k} could not be read: ${e.message}`);
      }
      if (!m || doc !== D) return;
      if (!doc.level) doc.full = { sculpt: doc.sculpt };
      doc.level = k;
      doc.sculpt = new MeshSculpt(m, { subdivide: doc.full.sculpt.subdivide ?? true, layers: null });
    }
    doc.mesh = doc.sculpt.mesh;
    brush.region = Math.min(brush.region, doc.mesh.regions.length - 1);
    edit.sel = emptySel(edit.sel.mode);
    lodPreview = 0;
    o.onLod?.(0);
    showFaces();
    o.onMesh?.(doc, 'level');
    say(k ? `Editing LOD ${k}: ${triangleCount(doc.mesh).toLocaleString()} faces. A change keeps it as hand-made (locked).` : 'Editing the full mesh.');
    draw();
  }
  /** A level's lock (not made again with the full mesh) or its recipe changed: made again where its recipe says. */
  async function setLevel(k, patch, said = '') {
    if (!D.entry?.lod) return;
    clearTimeout(saveT);
    if (D.dirty) await save();
    if (saving) await saving;
    try {
      say(`LOD ${k}: ${said || 'making it again…'}`);
      const E = await setLevelRecipe(store, D.entry.id, k, patch);
      D.entry = E;
      o.onSaved?.(E);
      if (lodPreview === k) o.onLod?.(k);
      const l = normalizeLod(E.lod).levels[k - 1];
      say(`✓ LOD ${k}: ${LOD_METHODS[l.method].label.split(' (')[0]}, ${l.triangles.toLocaleString()} faces${l.locked ? ', locked' : ''}.`);
    } catch (e) {
      say(`LOD ${k} not changed: ${e.message}`);
    }
    draw();
  }
  /** One more level, made from the last by its default recipe (decimate). */
  async function addLevel() {
    const L = normalizeLod(D.entry?.lod);
    const n = L?.levels.length ?? 0;
    if (n >= LOD_MAX_LEVELS) return say(`At most ${LOD_MAX_LEVELS} levels.`);
    if (!L) return generateLod(1);
    try {
      if (D.dirty) await save();
      say(`Making LOD ${n + 1}…`);
      const E = await saveLod(store, D.entry.id, { levels: [...L.levels, { method: 'decimate', from: n }] });
      D.entry = E;
      o.onSaved?.(E);
      say(`✓ LOD ${n + 1}: ${normalizeLod(E.lod).levels[n].triangles.toLocaleString()} faces.`);
    } catch (e) {
      say(`No level added: ${e.message}`);
    }
    draw();
  }
  /** A level from a 3D file (in the object's own file frame): kept as imported, locked. */
  async function importLevel(k, files) {
    if (!D.entry) return;
    try {
      if (D.dirty) await save();
      const data = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
      const E = await importLevelFile(store, D.entry.id, k, data);
      D.entry = E;
      o.onSaved?.(E);
      if (lodPreview === k) o.onLod?.(k);
      say(`✓ LOD ${k} from ${files[0].name}: ${normalizeLod(E.lod).levels[k - 1].triangles.toLocaleString()} faces, locked.`);
    } catch (e) {
      say(`LOD ${k} not imported: ${e.message}`);
    }
    draw();
  }
  /** A mesh made by an operation, as one step of the undo; the edit selection its new faces where given. */
  function applyMesh(m, what = 'edit', label = '') {
    if (!D.mesh || !m) return;
    const sel = m.sel;
    delete m.sel;
    delete m.cuts;
    if (!m.texture && D.mesh.texture) m.texture = D.mesh.texture;
    setMesh(m, { what });
    edit.sel = emptySel(edit.sel.mode);
    if (sel) {
      edit.sel = emptySel('face');
      for (const t of sel) edit.sel.faces.add(t);
    }
    invalidateLod();
    if (label) say(label);
    touch();
    draw();
    o.onTool?.('edit');
  }
  /** The Model tab's steps (start & combine, edit, sculpt): one row of them over the step shown. */
  function drawSteps(to) {
    const r = mk('div', 'row obj-steps');
    for (const [k, label, title] of MODEL_STEPS) r.append(btn(label, () => section(k), title, k === active ? 'on' : '', `objStep-${k}`));
    to.append(r);
  }
  function drawShape(to) {
    if (!D.entry) return;
    if (!need(to)) return;
    drawRemesh(to);
  }
  /* ---------------- remesh (FEAT-144, PLAN3 GQ: objects/remesh.js) ---------------- */
  /** The defaults for the object open: about its faces (a voxel for as many; a quarter as many quads, up to 4 000). */
  function remeshDefaults() {
    if (!D.mesh) return;
    const n = triangleCount(D.mesh);
    remeshT.faces = Math.max(100, Math.min(4000, Math.round(n / 4 / 100) * 100 || 100));
    remeshT.target = Math.max(100, Math.round(n / 2));
    remeshT.voxel = +voxelForFaces(D.mesh, Math.min(n, 120000)).toPrecision(2);
    remeshT.of = D.mesh;
  }
  const remeshOpts = () => ({
    method: remeshT.method,
    ...(remeshT.method === 'voxel' ? { voxel: remeshT.voxel } : { faces: remeshT.method === 'quad' ? remeshT.faces : remeshT.target }),
    symmetry: remeshT.symmetry ? 'x' : null,
    sharp: remeshT.sharp,
    pure: remeshT.pure,
    normalMap: remeshT.method === 'quad' ? remeshT.normalMap : remeshT.method === 'voxel' ? remeshT.normalMap && remeshT.voxelNormal : false,
    crease: creaseOf(D.entry),
  });
  const remeshKey = () => JSON.stringify([remeshOpts(), D.mesh?.pos.length, D.sculpt?.undoStack.length]);
  /** The remesh made (in the worker) and shown on the stage in its place, wire over it; the object unchanged until Apply. */
  async function previewRemesh() {
    if (!D.mesh || remeshT.busy) return remeshT.preview;
    const doc = D, src = D.mesh, key = remeshKey();
    remeshT.busy = true;
    const label = REMESH_METHODS[remeshT.method].split(' (')[0];
    say(`${label}: starting…`);
    draw();
    try {
      const R = await remeshAsync(src, { ...remeshOpts(), onProgress: (f, what) => say(`${label}: ${what} (${Math.round(f * 100)} %)`) });
      if (D !== doc || D.mesh !== src) return say(`${label}: the object changed meanwhile; not shown.`);
      remeshT.preview = { key, ...R };
      const s = R.stats;
      say(`${label}: ${s.before.toLocaleString()} → ${s.faces.toLocaleString()} faces${s.quads ? ` (${Math.round((100 * s.quads) / Math.max(1, s.faces))} % quads)` : ''}, ${s.closed ? 'closed' : 'open'}, in ${(s.ms / 1000).toFixed(1)} s. Apply keeps it; undo takes it back.`);
      o.onMesh?.(D, 'preview');
    } catch (e) {
      say(`${label}: it failed (${e.message}).`);
    } finally {
      remeshT.busy = false;
      draw();
    }
    return remeshT.preview;
  }
  function cancelRemesh() {
    if (!remeshT.preview) return;
    remeshT.preview = null;
    o.onMesh?.(D, 'preview');
    draw();
  }
  /** The remesh put in as one step of the undo (its preview's when it is for the object as it is). */
  async function applyRemesh() {
    if (!D.mesh) return;
    if (!remeshT.preview || remeshT.preview.key !== remeshKey()) await previewRemesh();
    const R = remeshT.preview;
    if (!R) return;
    remeshT.preview = null;
    // (its pieces' faces carried to the new faces: objects/remesh.js remapPieces)
    if (D.entry?.pieces?.some((p) => p.faces?.length) && R.srcFace?.length && R.stats.method !== 'decimate') D.entry = { ...D.entry, pieces: remapPieces(D.entry.pieces, R.srcFace) };
    setMesh(R.mesh, { what: 'remesh' });
    invalidateLod();
    edit.sel = emptySel(edit.sel.mode);
    say(`✓ Remeshed: ${R.stats.faces.toLocaleString()} faces (undo takes it back).`);
    touch();
    draw();
    o.onTool?.('applied');
  }
  function drawRemesh(to) {
    if (remeshT.of !== D.mesh && !remeshT.preview && !remeshT.busy) remeshDefaults();
    to.append(mk('div', 'lab', 'Remesh'));
    to.append(mk('p', 'hint', 'A new surface for a sculpted, scanned or generated mesh: closed voxels, clean quads along its shape (its detail kept in a normal map), or fewer faces. Shown first; Apply keeps it.'));
    const ch = (f) => (v) => (f(v), remeshT.preview && cancelRemesh(), draw());
    to.append(field('Method', select(Object.entries(REMESH_METHODS), remeshT.method, ch((v) => (remeshT.method = v)), 'objRemeshMethod')));
    if (remeshT.method === 'voxel') {
      to.append(field('Voxel size (m)', num(remeshT.voxel, 0.001, 1, 0.001, ch((v) => (remeshT.voxel = v)), 'objRemeshVoxel')));
      to.append(mk('p', 'hint', `About ${voxelFaces(D.mesh, remeshT.voxel).toLocaleString()} faces.`));
      to.append(check('Bake a normal map from the original too', remeshT.voxelNormal, ch((v) => (remeshT.voxelNormal = v)), 'objRemeshVoxelNormal'));
    } else if (remeshT.method === 'quad') {
      to.append(field('Faces', num(remeshT.faces, 50, 50000, 50, ch((v) => (remeshT.faces = v)), 'objRemeshFaces')));
      to.append(field('Sharp edges kept over (°)', num(remeshT.sharp, 5, 180, 1, ch((v) => (remeshT.sharp = v)), 'objRemeshSharp')));
      to.append(check('All quads (each face split once more)', remeshT.pure, ch((v) => (remeshT.pure = v)), 'objRemeshPure'));
      to.append(check('Normal map baked from the original', remeshT.normalMap, ch((v) => (remeshT.normalMap = v)), 'objRemeshNormal'));
    } else to.append(field('Faces', num(remeshT.target, 4, 1e6, 10, ch((v) => (remeshT.target = v)), 'objRemeshTarget')));
    if (remeshT.method !== 'decimate') to.append(check('Symmetric (mirrored across x = 0)', remeshT.symmetry, ch((v) => (remeshT.symmetry = v)), 'objRemeshSym'));
    const r = mk('div', 'row');
    r.append(
      btn(remeshT.busy ? 'Working…' : 'Preview', () => previewRemesh(), 'Make it and show it in the object’s place (the wire over it)', remeshT.preview ? 'on' : '', 'objRemeshPreview'),
      btn('Apply', () => applyRemesh(), 'Keep it (one step of the undo)', 'big', 'objRemeshApply'),
    );
    if (remeshT.preview) r.append(btn('Cancel', cancelRemesh, 'Back to the object as it is', '', 'objRemeshCancel'));
    to.append(r);
  }

  /** Its crease angle (degrees), kept in its entry (design.crease): drawn again, saved. */
  function setCrease(v) {
    if (!D.entry) return;
    D.entry = { ...D.entry, design: { ...(D.entry.design ?? {}), crease: Math.max(0, Math.min(180, +v || 0)) } };
    o.onMesh?.(D, 'regions');
    touch();
  }
  /**
   * The boolean: in the worker where there are workers (its progress in the status; the object kept
   * as it was until it is done, dropped if it was changed meanwhile), else at once on this thread.
   */
  let boolBusy = false;
  /** A shape added to the object: the tool on its top, half its size, to move into place; Apply joins it. */
  function addShape(k) {
    const B = meshBounds(D.mesh);
    boolT.op = 'add';
    boolT.tool = k;
    boolT.objMesh = null;
    boolT.scale = null;
    boolT.size = +Math.max(0.05, Math.min(...B.size) * 0.5).toFixed(3);
    boolT.at = [(B.min[0] + B.max[0]) / 2, B.max[1], (B.min[2] + B.max[2]) / 2];
    boolT.rot = [0, 0, 0];
    boolT.preview = true;
    o.onTool?.('boolean');
    say(`A ${PRIMITIVES[k].toLowerCase()} on it: move it into place (drag, G, R, S; the fields), then Apply: add (or subtract, intersect).`);
    draw();
  }
  /** The tool: a shape, or an object of the library ('obj:<id>': its mesh read, as it is designed). */
  async function useTool(v) {
    if (v.startsWith('obj:')) {
      const L = await loadDesign(store, v.slice(4)).catch((e) => (say(`It could not be read: ${e.message}`), null));
      if (!L) return;
      // (its middle at the origin: placed by the tool's middle; its size: its height)
      const B = meshBounds(L.mesh);
      const m = cloneMesh(L.mesh);
      const c = [(B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2, (B.min[2] + B.max[2]) / 2];
      const k = 1 / Math.max(1e-6, B.size[1]);
      transformMesh(m, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -c[0] * k, -c[1] * k, -c[2] * k, 1]);
      boolT.objMesh = m;
      boolT.size = +B.size[1].toFixed(3);
    } else boolT.objMesh = null;
    boolT.tool = v;
    o.onTool?.('boolean');
    draw();
  }
  /** The tool as a mesh in the object's frame: placed, turned, sized (detail: its faces; the live preview's coarser). */
  function boolTool(detail = 0.5) {
    const T = boolT.objMesh ? scaledCopy(boolT.objMesh, boolT.size) : primitive(boolT.tool, { size: boolT.size, detail });
    if (!boolT.objMesh) T.regions = [{ ...defaultRegion(D.mesh?.regions.length ?? 1), name: boolT.op === 'subtract' ? 'Cut' : PRIMITIVES[boolT.tool] }];
    // (its size on each axis of its own, PLAN3 GE: the ghost scaled on one)
    const k = boolT.scale;
    if (k) transformMesh(T, [k[0], 0, 0, 0, 0, k[1], 0, 0, 0, 0, k[2], 0, 0, 0, 0, 1]);
    transformMesh(T, toolMatrix());
    return T;
  }
  /** An object's mesh (its height 1) at a height. */
  function scaledCopy(m, h) {
    const c = cloneMesh(m);
    transformMesh(c, [h, 0, 0, 0, 0, h, 0, 0, 0, 0, h, 0, 0, 0, 0, 1]);
    return c;
  }
  /** Its 4×4 (column-major): turned (x, then y, then z, degrees) about its middle, then moved there. */
  function toolMatrix() {
    const [a, b, c] = boolT.rot.map((d) => (d * Math.PI) / 180);
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    // (three.js's Euler 'XYZ': R = Rx · Ry · Rz)
    const m = [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc, 0, -cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc, 0, sb, -sa * cb, ca * cb, 0, boolT.at[0], boolT.at[1], boolT.at[2], 1];
    return m;
  }
  /** What the tool is now (a preview computed for it is the one applied). */
  const boolKey = () => JSON.stringify([boolT.op, boolT.tool, boolT.size, boolT.scale ?? null, boolT.at.map((v) => +v.toFixed(5)), boolT.rot.map((v) => +v.toFixed(3)), D.mesh?.pos.length, D.sculpt?.undoStack.length]);
  /** The fields of the tool set to it again (the ghost moved it). */
  function syncBool() {
    const set = (id, v) => {
      const i = props.querySelector(`[data-id="${id}"]`);
      if (i && document.activeElement !== i) i.value = String(v);
    };
    ['x', 'y', 'z'].forEach((a, k) => (set(`objBoolAt-${a}`, +boolT.at[k].toFixed(3)), set(`objBoolRot-${a}`, +boolT.rot[k].toFixed(1))));
    set('objBoolSize', +boolT.size.toFixed(3));
  }
  /**
   * The boolean: in the worker where there are workers (its progress in the status; the object kept
   * as it was until it is done, dropped if it was changed meanwhile), else at once on this thread.
   * ready: { key, mesh } a result the preview made for the tool as it is (applied at once).
   */
  async function applyBoolean(ready = null) {
    if (boolBusy) return say('A boolean is under way…');
    if (!D.mesh) return;
    const T = boolTool(0.5);
    const t0 = Date.now();
    const doc = D, src = D.mesh, mark = D.sculpt.undoStack[D.sculpt.undoStack.length - 1];
    const label = BOOLEAN_OPS[boolT.op].split(' (')[0];
    let R;
    if (ready?.mesh && ready.key === boolKey()) R = ready.mesh;
    else if (CSG_WORKER.on) {
      boolBusy = true;
      say(`${label}: starting…`);
      try {
        R = await booleanAsync(src, T, boolT.op, { onProgress: (f, what) => say(`${label}: ${what} (${Math.round(f * 100)} %)`) });
      } catch (e) {
        return say(`${label}: it failed (${e.message}).`);
      } finally {
        boolBusy = false;
      }
      if (D !== doc || D.mesh !== src || D.sculpt.undoStack[D.sculpt.undoStack.length - 1] !== mark) return say(`${label}: the object changed meanwhile; not applied.`);
    } else R = booleanMesh(src, T, boolT.op);
    if (!R.idx.length) return say('That leaves nothing: nothing changed.');
    setMesh({ ...R, texture: src.texture }, { what: 'boolean' });
    say(`${label}: done in ${Date.now() - t0} ms (undo takes it back).`);
    touch();
    draw();
    o.onTool?.('applied');
  }
  function subdivideAll() {
    const m = cloneMesh(D.mesh);
    splitLongEdges(m, meanEdge(m) * 0.75, { passes: 1, maxTris: 400000 });
    setMesh(m, { what: 'subdivide' });
    touch();
    draw();
  }
  /* ---------------- the edit mode ---------------- */
  function drawEdit(to) {
    if (!need(to)) return;
    const S = edit.sel;
    to.append(mk('div', 'lab', 'Pick'));
    to.append(mk('p', 'hint', 'Click one item. Shift or Ctrl/Cmd adds or removes it. Drag a box in empty or on-object space to pick all items inside it. Alt+click picks a loop or linked group.'));
    const g = mk('div', 'row');
    for (const [k, l] of Object.entries(EDIT_MODES)) g.append(btn(l, () => setEditMode(k), `${l} (${{ vert: 1, edge: 2, face: 3 }[k]})`, S.mode === k ? 'on' : '', `objEditMode-${k}`));
    to.append(g);
    const info = mk('p', 'hint', `${selCount(S)} ${EDIT_MODES[S.mode].toLowerCase()} picked`);
    info.dataset.id = 'objEditCount';
    to.append(info);
    const r = mk('div', 'row');
    r.append(btn('All', () => editOp('all'), 'Everything (A)', '', 'objEditAll'), btn('None', () => editOp('none'), 'Nothing (Alt+A)', '', 'objEditNone'), btn('Linked', () => editOp('linked'), 'Every face joined to those picked (L)', '', 'objEditLinked'));
    to.append(r);
    const transform = mk('div', 'row');
    transform.append(
      btn('Move', () => o.onTool?.('translate'), 'Move the selected mesh with the 3D gizmo', '', 'objEditMoveTool'),
      btn('Rotate', () => o.onTool?.('rotate'), 'Rotate the selected mesh with the 3D gizmo', '', 'objEditRotateTool'),
      btn('Resize', () => o.onTool?.('scale'), 'Resize the selected mesh with the 3D gizmo', '', 'objEditScaleTool'),
    );
    to.append(transform);
    to.append(mk('p', 'hint', 'The gizmo on what is picked: G moves, R turns, S scales; X, Y, Z keep it to one axis.'));
    to.append(mk('div', 'lab', 'Faces'));
    to.append(field('Distance (m)', num(edit.amount, -10, 10, 0.01, (v) => (edit.amount = v), 'objEditAmount')));
    to.append(field('Inset to (of the face)', num(edit.insetK, 0.05, 0.95, 0.05, (v) => (edit.insetK = v), 'objEditInsetK')));
    const f = mk('div', 'grid');
    f.append(
      btn('Extrude (E)', () => editOp('extrude'), 'The faces picked pulled out by the distance, walls round them', '', 'objEditExtrude'),
      btn('Inset (I)', () => editOp('inset'), 'Each face picked shrunk inside its outline', '', 'objEditInset'),
      btn('Bevel (B)', () => editOp('bevel'), 'Each face picked inset and its middle pushed out by the distance: a chamfered panel', '', 'objEditBevel'),
      btn('Loop cut (Ctrl+R)', () => editOp('loopcut'), 'Every face cut across the plane through the middle of what is picked, square to the axis below', '', 'objEditLoopCut'),
      btn('Merge (M)', () => editOp('merge'), 'The vertices picked made one, at their middle', '', 'objEditMerge'),
      btn('Delete (X)', () => editOp('delete'), 'The faces picked (or touching the vertices, edges picked) taken out', '', 'objEditDelete'),
      btn('Fill holes (F)', () => editOp('fill'), 'Each open rim (touching what is picked, else all) closed', '', 'objEditFill'),
      btn('Mirror', () => editOp('mirror'), 'Mirrored across the axis below (through its origin); with both halves when kept', '', 'objEditMirror'),
      btn('Bevel edges (Ctrl+B)', () => editOp('bevelEdges'), 'The sharp edges among the faces picked (none: all) chamfered, the distance wide each side', '', 'objEditBevelEdges'),
      btn('Slide a loop cut', () => o.onTool?.('slide'), 'A loop cut that follows the mouse along the axis below; a click makes it (Ctrl+R)', '', 'objEditSlide'),
      btn('Knife (K)', () => o.onTool?.('knife'), 'Two clicks on the object: the faces between cut along the line, as seen', '', 'objEditKnife'),
      btn('Bridge', () => editOp('bridge'), 'Two open rims (delete faces to open them) joined by a band of faces', '', 'objEditBridge'),
    );
    to.append(f);
    to.append(field('Axis (loop cut, mirror)', select([['x', 'x'], ['y', 'y'], ['z', 'z']], edit.axis, (v) => (edit.axis = v), 'objEditAxis')));
    const sm = mk('div', 'row');
    sm.append(mk('span', null, `Seams (${edit.seams.size}):`), btn('Mark', () => editOp('seamMark'), 'The edges picked made seams: the smart unwrap parts its charts there (Textures & UV)', '', 'objSeamMark'), btn('Clear', () => editOp('seamClear'), 'The edges picked no seams (none picked: every seam)', '', 'objSeamClear'));
    to.append(sm);
    to.append(check('Mirror keeps both halves', edit.keep, (v) => (edit.keep = v), 'objEditKeep'));
    const og = mk('div', 'row');
    og.append(mk('span', null, 'Origin:'), btn('Its base', () => editOp('originBase'), 'At the middle of its bottom (how it stands)', '', 'objOriginBase'), btn('Its middle', () => editOp('originCenter'), '', '', 'objOriginCenter'), btn('What is picked', () => editOp('originSel'), 'At the middle of what is picked', '', 'objOriginSel'));
    to.append(og);
    const u = mk('div', 'row');
    u.append(btn('↶ Undo', () => undo(), 'Ctrl+Z', '', 'objEditUndo'), btn('↷ Redo', () => redo(), 'Ctrl+Y', '', 'objEditRedo'));
    to.append(u);
    to.append(mk('p', 'hint', 'Not here yet: edge bevels (a bevel is a face’s), a loop cut by sliding along the mouse, knife, bridge. An imported model is edited as its welded triangles; its uv and textures go along.'));
  }
  function setEditMode(k) {
    if (!EDIT_MODES[k]) return;
    // (what was picked carried over as its vertices / faces)
    const S = edit.sel, m = D.mesh;
    const next = emptySel(k);
    if (m && selCount(S)) {
      if (k === 'face') for (const t of selFaces(m, S)) next.faces.add(t);
      else if (k === 'vert') for (const v of selVerts(m, S)) next.verts.add(v);
    }
    edit.sel = next;
    draw();
    o.onTool?.('edit');
  }
  /** An edit operation by name (the buttons, the stage's keys, the assistant). → true when it did something. */
  function editOp(name, arg = null) {
    const m = D.mesh;
    if (!m) return false;
    const S = edit.sel;
    const F = () => selFaces(m, S);
    const V = () => selVerts(m, S);
    const axisN = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[edit.axis];
    const none = (what) => (say(`${what}: pick ${what === 'Merge' ? 'two vertices or more' : 'faces'} first.`), false);
    switch (name) {
      case 'all': {
        const every = { ...emptySel('face'), faces: new Set(Array.from({ length: m.idx.length / 3 }, (_, t) => t)) };
        edit.sel = emptySel(S.mode);
        if (S.mode === 'face') edit.sel.faces = every.faces;
        else if (S.mode === 'vert') edit.sel.verts = selVerts(m, every);
        else edit.sel.edges = allEdges(m);
        break;
      }
      case 'none':
        edit.sel = emptySel(S.mode);
        break;
      case 'linked': {
        const L = linked(m, F());
        edit.sel = emptySel('face');
        for (const t of L) edit.sel.faces.add(t);
        break;
      }
      case 'extrude':
        if (!F().size) return none('Extrude');
        applyMesh(extrude(m, F(), edit.amount), 'edit', `Extruded ${F().size} faces by ${edit.amount} m (G moves them on).`);
        return true;
      case 'inset':
        if (!F().size) return none('Inset');
        applyMesh(inset(m, F(), edit.insetK), 'edit', `Inset ${F().size} faces.`);
        return true;
      case 'bevel':
        if (!F().size) return none('Bevel');
        applyMesh(bevelFaces(m, F(), edit.insetK, edit.amount), 'edit', `Bevelled ${F().size} faces.`);
        return true;
      case 'loopcut': {
        const c = selCenter(m, S) ?? meshBounds(m).center;
        const R = loopCut(m, c, axisN);
        applyMesh(R, 'edit', `Loop cut across ${edit.axis} at ${c.map((v) => v.toFixed(2)).join(', ')}: ${R.cuts} faces cut.`);
        return true;
      }
      case 'loopcutAt': {
        const R = loopCut(m, arg, axisN);
        applyMesh(R, 'edit', `Loop cut across ${edit.axis} at ${arg.map((v) => v.toFixed(3)).join(', ')}: ${R.cuts} faces cut.`);
        return true;
      }
      case 'bevelEdges': {
        const R = bevelEdges(m, F().size ? F() : null, edit.amount);
        if (!R.bevelled) return say('Bevel edges: no sharp edge (turning 30° or more) among those picked.'), false;
        applyMesh(R, 'edit', `${R.bevelled} edges bevelled ${edit.amount} m each side.`);
        return true;
      }
      case 'knife': {
        const R = knifeCut(m, arg.from, arg.to, arg.view);
        applyMesh(R, 'edit', `Knife: ${R.cuts} faces cut.`);
        return true;
      }
      case 'bridge': {
        try {
          applyMesh(bridgeLoops(m), 'edit', 'Two rims bridged.');
        } catch (e) {
          return say(e.message), false;
        }
        return true;
      }
      case 'merge':
        if (V().size < 2) return none('Merge');
        applyMesh(mergeVerts(m, V()), 'edit', `Merged ${V().size} vertices.`);
        return true;
      case 'delete':
        if (!selCount(S)) return none('Delete');
        applyMesh(deleteSel(m, S), 'edit', 'Deleted (Fill holes closes what is left open).');
        return true;
      case 'fill':
        applyMesh(fillHoles(m, selCount(S) ? V() : null), 'edit', 'Holes filled.');
        return true;
      case 'seamMark':
      case 'seamClear': {
        if (S.mode !== 'edge' && name === 'seamMark') return say('Seams: pick edges first (Edges, 2).'), false;
        // (an edge by its two places; the vertices there, any one of each)
        const at = new Map();
        const W = weldMap(m.pos);
        for (let i = 0; i < W.length; i++) if (!at.has(W[i])) at.set(W[i], i);
        const keys = [...S.edges].map((e) => e.split(',').map(Number)).map(([a, b]) => seamKey(m, at.get(a) ?? a, at.get(b) ?? b));
        if (name === 'seamMark') keys.forEach((k) => edit.seams.add(k));
        else if (keys.length) keys.forEach((k) => edit.seams.delete(k));
        else edit.seams.clear();
        say(`${edit.seams.size} seams marked.`);
        break;
      }
      case 'mirror':
        applyMesh(mirror(m, edit.axis, edit.keep), 'edit', `Mirrored across ${edit.axis}${edit.keep ? ', both halves kept' : ''}.`);
        return true;
      case 'whole': {
        const t = (edit.turn * Math.PI) / 180, k = edit.scale, c = Math.cos(t) * k, s = Math.sin(t) * k;
        applyMesh(transformAll(m, [c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, edit.move[0], edit.move[1], edit.move[2], 1]), 'scale', 'Moved, turned, scaled.');
        return true;
      }
      case 'originBase':
      case 'originCenter':
      case 'originSel': {
        const where = name === 'originBase' ? 'base' : name === 'originCenter' ? 'center' : selCenter(m, S);
        if (!where) return none('Origin');
        applyMesh(setOrigin(m, where), 'start', 'Its origin moved.');
        return true;
      }
      default:
        return false;
    }
    draw();
    o.onTool?.('edit');
    return true;
  }
  /* ---------------- the hair pieces' groom (FEAT-212: objects/hairGroom.js, rig/groomPanel.js groomTab) ---------------- */
  let groomApi = null, groomOf = null;
  function closeGroom() {
    if (groomApi) {
      const G = groomApi;
      groomApi = null;
      groomOf = null;
      G.close();
    }
    if (D) D.groomLive = null;
    if (D?.headPlayback) {
      disposeObjectHead(D.headPlayback);
      D.headPlayback = null;
    }
  }
  function makeGroom() {
    if (!D.entry || !D.mesh) return null;
    const pieces = piecesOf(D.entry, D.mesh);
    const H = hairPiecesOf(D.entry, pieces);
    if (!H.size) {
      say('No hair piece: name a piece hair or beard, or tag it hair, in Pieces.');
      return null;
    }
    const h = objectGroomCell(D.entry, pieces, D.mesh);
    D.entry = normalizeEntry({ ...D.entry, groom: normalizeObjectGroom({ v: 1, h }) });
    D.groomLive = null;
    touch(true);
    say(`Groom made from ${[...H.values()].map((v) => `${v.piece.name} (${v.region})`).join(', ')}: brush it here.`);
    draw();
    return D.entry.groom;
  }
  function ensureGroomTab() {
    if (groomApi && groomOf === D.entry.id) return groomApi;
    closeGroom();
    const id = D.entry.id;
    const h = D.entry.groom?.h ?? objectGroomCell(D.entry, piecesOf(D.entry, D.mesh), D.mesh);
    groomOf = id;
    const stage = o.groomScene?.() ?? null;
    groomApi = groomTab({
      kind: 'human',
      h,
      ctx: () => objectGroomContext(D.entry, piecesOf(D.entry, D.mesh), D.mesh),
      stored: () => (D.entry?.id === id ? D.entry.groom ?? null : null),
      save: (g) => {
        if (!D.entry) return;
        // (its painted zones kept: the 🌱 block's, FEAT-422; the brushes' groom has none)
        D.entry = normalizeEntry({ ...D.entry, groom: objectGroomStored({ ...g, ...(D.entry.groom?.zones ? { zones: D.entry.groom.zones } : {}) }, h) });
        touch(true);
      },
      live: (regions, doc) => {
        D.groomLive = { regions, doc };
        o.onGroomLive?.(D);
      },
      pick: (R) => o.groomPick?.(R) ?? null,
      mirror: (hit) => ({ ...hit, p: [-hit.p[0], hit.p[1], hit.p[2]], n: [-hit.n[0], hit.n[1], hit.n[2]], ...(hit.d ? { d: [-hit.d[0], hit.d[1], hit.d[2]] } : {}) }),
      scene: stage?.scene ?? null,
      camera: stage?.camera ?? null,
    });
    return groomApi;
  }
  /* ---------------- hair painted on any piece (FEAT-422, WP-HAIRZONE6: objects/hairGroom.js; the Hair section's 🌱 block) ---------------- */
  // (the 🌱 brush: on, grow or shave, the zone painted, a new zone's base, its radius (null: by the object's size), strength, mirror axis)
  const zoneBrush = { on: false, op: 'grow', zone: null, base: 'beard', radius: null, strength: OBJECT_HAIR_MASK.brush.strength[2], mirror: 'x', falloff: 'smooth' };
  let zoneStroke = null, zoneOf = null, zoneDrawn = 0;
  const zoneUndos = [], zoneRedos = [];
  /** The 🌱 block's state for the open object (reset when another opens). */
  function zoneState() {
    const id = D.entry?.id ?? null;
    if (zoneOf !== id) {
      zoneOf = id;
      zoneUndos.length = zoneRedos.length = 0;
      zoneStroke = null;
      zoneBrush.on = false;
      zoneBrush.zone = null;
      zoneBrush.radius = null;
    }
    // (the zone painted: the one picked, else the first of the user's own, else a new beard zone)
    if (!zoneBrush.zone) {
      const own = objectZoneList(D.entry, piecesOf(D.entry, D.mesh)).find((z) => !z.builtIn);
      zoneBrush.zone = own?.name ?? newObjectZoneName(D.entry?.groom, zoneBrush.base);
    }
    return zoneBrush;
  }
  const zoneRadius = () => zoneBrush.radius ?? objectZoneRadius(D.mesh);
  /** The object's groom replaced (one step of the 🌱 block's undo when `undoable`): saved, drawn. */
  function putZones(g, undoable = true, now = true) {
    if (!D.entry) return;
    if (undoable) {
      zoneUndos.push(D.entry.groom ?? null);
      if (zoneUndos.length > 64) zoneUndos.shift();
      zoneRedos.length = 0;
    }
    D.entry = normalizeEntry({ ...D.entry, groom: g ?? undefined });
    touch(now);
    o.onGroomLive?.(D);
  }
  function zonePaint(final) {
    const S = zoneStroke;
    if (!S || !D.entry) return;
    const r = zoneRadius();
    const res = paintObjectDabs(S.g0, zoneBrush.zone, S.hits, { op: zoneBrush.op, strength: zoneBrush.strength, r, falloff: zoneBrush.falloff, mirror: zoneBrush.mirror === 'off' ? false : zoneBrush.mirror, base: zoneBrush.base, h: objectZoneCell(D.mesh, null, r) });
    S.cells = res.cells;
    // (drawn while painting, at most every objectHair.json redrawMs; saved at the stroke's end)
    D.entry = normalizeEntry({ ...D.entry, groom: res.groom ?? undefined });
    if (final || Date.now() - zoneDrawn >= OBJECT_HAIR.redrawMs) {
      zoneDrawn = Date.now();
      o.onGroomLive?.(D);
    }
  }
  // (WP-FURBRUSH, the user's 700: the piece under the brush: the zone grows on the pieces its brush was on alone)
  let triPiece = null;
  const pieceAt = (tri) => {
    if (!Number.isInteger(tri)) return null;
    if (triPiece?.mesh !== D.mesh || triPiece.entry !== D.entry?.pieces) {
      const map = new Map();
      for (const p of piecesOf(D.entry, D.mesh)) for (const t of pieceFaces(D.mesh, p)) if (!map.has(t)) map.set(t, p.name);
      triPiece = { mesh: D.mesh, entry: D.entry?.pieces, map };
    }
    return triPiece.map.get(tri) ?? null;
  };
  function zoneDown(R) {
    if (!zoneState().on || !D.entry || !D.mesh) return false;
    const hit = o.groomPick?.(R) ?? null;
    if (!hit) return false;
    zoneStroke = { g0: D.entry.groom ?? null, hits: [{ p: hit.p, n: hit.n, piece: pieceAt(hit.tri) }], cells: 0 };
    zonePaint(false);
    return true;
  }
  function zoneMove(R) {
    if (!zoneStroke) return;
    const hit = o.groomPick?.(R) ?? null;
    if (!hit) return;
    const last = zoneStroke.hits[zoneStroke.hits.length - 1];
    if (Math.hypot(hit.p[0] - last.p[0], hit.p[1] - last.p[1], hit.p[2] - last.p[2]) < zoneRadius() * OBJECT_HAIR_MASK.brush.spacing) return;
    zoneStroke.hits.push({ p: hit.p, n: hit.n, piece: pieceAt(hit.tri) });
    zonePaint(false);
  }
  function zoneUp() {
    const S = zoneStroke;
    if (!S) return;
    // (the last paint while the stroke is still open: zonePaint reads it)
    zonePaint(true);
    zoneStroke = null;
    if (!S.cells) {
      D.entry = normalizeEntry({ ...D.entry, groom: S.g0 ?? undefined });
      return;
    }
    zoneUndos.push(S.g0);
    if (zoneUndos.length > 64) zoneUndos.shift();
    zoneRedos.length = 0;
    touch(true);
    say(`${zoneBrush.zone}: ${zoneBrush.op === 'shave' ? 'shaved' : 'grown'} (${S.cells} cells).`);
    draw();
  }
  /** A stroke of the 🌱 brush as data (a test, the bench): hits [{ p, n }] in the object's frame; the cells changed. */
  function paintZoneHits(hits, opts = {}) {
    const B = zoneState(), was = B.on;
    Object.assign(B, opts);
    zoneStroke = { g0: D.entry?.groom ?? null, hits: hits.slice(), cells: 0 };
    const S = zoneStroke;
    zoneUp();
    B.on = was;
    return S.cells;
  }
  function zoneUndo(back = true) {
    const from = back ? zoneUndos : zoneRedos, to = back ? zoneRedos : zoneUndos;
    if (!from.length || !D.entry) return false;
    to.push(D.entry.groom ?? null);
    putZones(from.pop(), false);
    draw();
    return true;
  }
  /** The 🌱 block: the zone painted, 🌱 Grow here and 🪒 Shave, size, strength, mirror, undo, and the zone's length, thickness and colours. */
  function drawHairZones(to) {
    const B = zoneState();
    const pieces = piecesOf(D.entry, D.mesh);
    const g = D.entry.groom ?? null;
    const list = objectZoneList(D.entry, pieces, g);
    if (!list.some((z) => z.name === B.zone)) list.push({ name: B.zone, base: B.base, label: `${B.zone} (new)`, builtIn: false, piece: null, cells: 0 });
    const box = mk('div', 'obj-hairzones');
    box.dataset.id = 'objHairZones';
    box.append(mk('div', 'lab', '🌱 Where hair grows (painted on any piece)'));
    const zone = list.find((z) => z.name === B.zone);
    const zs = select(list.map((z) => [z.name, `${z.label}${z.builtIn ? (z.piece ? ` (its piece ${z.piece})` : ' (built-in)') : ''}${z.cells ? ` · ${z.cells} cells` : ''}`]), B.zone, (v) => ((B.zone = v), draw()), 'objZone');
    const bs = select(ZONE_BASE_LABELS, B.base, (v) => (B.base = v), 'objZoneBase');
    const nr = mk('div', 'row');
    box.append(field('Zone', zs), nr);
    nr.append(bs, btn('＋ New zone', () => ((B.zone = newObjectZoneName(D.entry.groom, B.base)), draw()), 'A zone of its own (its own length, thickness and colours), grown where you paint it', '', 'objZoneNew'));
    const row = mk('div', 'row');
    row.append(
      btn('🌱 Grow here', () => ((B.on = !(B.on && B.op === 'grow')), (B.op = 'grow'), draw()), 'Paint where the zone’s hair grows: drag on the object (any piece)', B.on && B.op === 'grow' ? 'on' : '', 'objZoneGrow'),
      btn('🪒 Shave', () => ((B.on = !(B.on && B.op === 'shave')), (B.op = 'shave'), draw()), 'Take the zone’s hair away where you drag', B.on && B.op === 'shave' ? 'on' : '', 'objZoneShave'),
    );
    box.append(row);
    box.append(slider('Size (cm)', Math.round(zoneRadius() * 1000) / 10, OBJECT_HAIR.radius.min * 100, OBJECT_HAIR.radius.max * 100, 0.1, (v) => (B.radius = v / 100), 'objZoneSize'));
    box.append(slider('Strength', B.strength, OBJECT_HAIR_MASK.brush.strength[0], OBJECT_HAIR_MASK.brush.strength[1], 0.05, (v) => (B.strength = v), 'objZoneStrength'));
    box.append(field('Mirror', select([['x', 'across x (left ↔ right)'], ['y', 'across y'], ['z', 'across z'], ['off', 'off']], B.mirror, (v) => (B.mirror = v), 'objZoneMirror')));
    const ur = mk('div', 'row');
    ur.append(
      btn('↶ Undo', () => zoneUndo(true) || say('Nothing to undo.'), 'The last stroke or change of the zones taken back', '', 'objZoneUndo'),
      btn('↷ Redo', () => zoneUndo(false) || say('Nothing to redo.'), 'Done again', '', 'objZoneRedo'),
      btn('↺ Clear', () => g?.zones?.[B.zone] && (putZones(setObjectZone(g, B.zone, { clear: true })), draw()), 'The zone’s painting cleared (a hair piece’s zone back to its whole piece)', '', 'objZoneClear'),
    );
    box.append(ur);
    // (its properties: a zone of its own has them; scalp, beard and brows take their groom region's)
    if (zone && !OBJECT_REGIONS.includes(zone.name)) {
      const z = g?.zones?.[zone.name] ?? {};
      const F = zoneFields(zone.name, { base: B.base, ...z }, resolveObjectGroom(D.entry, pieces, D.mesh).regions);
      const setP = (k, v) => putZones(setObjectZone(D.entry.groom, zone.name, { base: z.base ?? B.base, props: { [k]: v } }), true, false);
      const L = OBJECT_HAIR.lenMm, T = OBJECT_HAIR.thick;
      box.append(slider('Length (mm)', Math.round((F.len ?? 0.01) * 1000), L[0], L[1], L[2], (v) => setP('len', v / 1000), 'objZoneLen'));
      box.append(slider('Thickness', F.thick ?? 1, T[0], T[1], T[2], (v) => setP('thick', v), 'objZoneThick'));
      box.append(slider('Root darker', F.rootDark ?? 0, 0, 1, 0.05, (v) => setP('rootDark', v), 'objZoneRootDark'));
      const cr = mk('div', 'row');
      for (const [k, lab] of [['root', 'Root'], ['tip', 'Tip']]) {
        const c = mk('input');
        c.type = 'color';
        c.value = /^#[0-9a-f]{6}$/i.test(String(F[k] ?? '')) ? F[k] : '#3a2a1c';
        c.dataset.id = `objZone-${k}`;
        c.addEventListener('change', () => setP(k, c.value));
        cr.append(field(lab, c));
      }
      box.append(cr);
    } else if (zone) box.append(mk('p', 'hint', `${zone.name}: its length and colours are the groom’s ${zone.name} region’s${zone.piece ? ' (the brushes above)' : ''}; ＋ New zone for hair with its own.`));
    box.append(mk('p', 'hint', B.on ? `${B.op === 'shave' ? '🪒 Shaving' : '🌱 Growing'} ${B.zone}: drag on the object (left button), turn the view with the right button.` : 'Pick 🌱 Grow here and drag on any piece: a statue’s chin grows a beard. Saved with the object; drawn where it is placed.'));
    to.append(box);
  }
  function makeHeadFace() {
    if (!D.entry || !D.mesh) return null;
    const pieces = piecesOf(D.entry, D.mesh);
    const H = headPiecesOf(D.entry, pieces);
    if (!H.size) {
      say('No head piece: name a piece head, face, skull, eye or teeth, or tag it head, in Pieces.');
      return null;
    }
    const morphs = [];
    // (morph targets, when the mesh carries them: read off the stage's view if present)
    try {
      const v = (typeof o.view === 'function' ? o.view() : null);
      const names = morphNamesOf(v);
      if (names.length) morphs.push(...names);
    } catch {}
    const rig = simpleHeadRig(D.mesh, (H.get('head') ?? H.values().next().value).piece, morphs);
    D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ v: 1, morphs: morphs.length ? morphs : (D.entry.headFace?.morphs ?? []), rig, object: true }) });
    touch(true);
    say(`Head face made from ${[...H.values()].map((v) => v.piece.name).join(', ')}: ${morphs.length ? morphs.length + ' morph targets' : 'simple jaw, lids and eyes rig'}.`);
    draw();
    // attach playback on the stage's view mesh when available
    try {
      const view = typeof o.view === 'function' ? o.view() : null;
      if (view) {
        if (D.headPlayback) disposeObjectHead(D.headPlayback);
        D.headPlayback = attachHeadPlayback(view, resolveObjectHead(D.entry, pieces, D.mesh), { loop: true, jaw: jawVertices(D.entry, pieces, D.mesh) });
      }
    } catch {}
    o.onMesh?.(D, 'regions');
    o.onHeadLive?.(D);
    return D.entry.headFace;
  }
  function drawHead(to) {
    if (!D.entry || !D.mesh) {
      to.append(mk('p', 'hint', 'Open an object with a head piece.'));
      return;
    }
    const pieces = piecesOf(D.entry, D.mesh);
    const H = headPiecesOf(D.entry, pieces);
    if (!H.size) {
      to.append(mk('p', 'hint', 'No head piece. In the outliner’s Pieces, name a piece head, face, skull, eye or teeth (or give it the head tag): then it can speak and show its face.'));
      return;
    }
    to.append(mk('div', 'lab', 'Head piece'));
    to.append(mk('p', 'hint', [...H.values()].map((v) => `${v.piece.name} → ${v.kind} (${pieceFaces(D.mesh, v.piece).size} triangles)`).join(', ')));
    if (!D.entry.headFace) {
      to.append(btn('Make a face from the head piece', () => makeHeadFace(), 'Morph targets (when the mesh has them) or a simple jaw, lids and eyes rig from its shape; saved with the object', 'big', 'objHeadMake'));
      return;
    }
    const HF = resolveObjectHead(D.entry, pieces, D.mesh);
    to.append(mk('div', 'lab', 'Morph targets'));
    to.append(mk('p', 'hint', HF.morphs.length ? HF.morphs.join(', ') : 'none (the simple jaw, lids and eyes rig is used)'));
    to.append(mk('div', 'lab', 'Expression'));
    const expr = mk('select');
    // (the emotions' table, sim/faceEmotions.js: the built-in ones and those made in ✎ Emotions, WP-LIPSYNC2)
    for (const e of emotionNames()) {
      const o = mk('option'); o.value = e; o.textContent = e; if (e === HF.expression) o.selected = true; expr.append(o);
    }
    expr.addEventListener('change', () => {
      D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), expression: expr.value }) });
      touch(true); draw();
    });
    to.append(expr);
    to.append(mk('div', 'lab', 'Speech line'));
    const inp = mk('input'); inp.type = 'text'; inp.value = HF.speech ?? ''; inp.placeholder = 'A line to say…';
    inp.addEventListener('change', () => {
      D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), speech: inp.value }) });
      touch(true);
    });
    to.append(inp);
    to.append(btn('Say it', () => {
      const t = inp.value.trim();
      if (!t) { say('Type a line first.'); return; }
      const track = lipTrack(t);
      D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), speech: t }) });
      touch(true);
      try {
        const view = typeof o.view === 'function' ? o.view() : null;
        if (view) {
          if (D.headPlayback) disposeObjectHead(D.headPlayback);
          D.headPlayback = attachHeadPlayback(view, resolveObjectHead(D.entry, pieces, D.mesh), { loop: true, speech: t, jaw: jawVertices(D.entry, pieces, D.mesh) });
        }
      } catch {}
      o.onMesh?.(D, 'regions');
      o.onHeadLive?.(D);
      say(`Said: “${t}” (${track.keys.length} visemes over ${track.dur.toFixed(1)} s).${D.entry.headFace?.audioTrack ? ' A recording’s track is saved: it plays on the stage in place of the line (Remove it under Speech from a recording).' : ''}`);
    }, 'Visemes → jawOpen and the mouth shapes, played on the stage', '', 'objHeadSay'));
    to.append(mk('div', 'lab', 'Lip-sync track'));
    const tr = mk('input'); tr.type = 'text'; tr.value = HF.track ?? ''; tr.placeholder = 'a stored track name';
    tr.addEventListener('change', () => {
      D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), track: tr.value }) });
      touch(true);
      o.onMesh?.(D, 'regions');
      o.onHeadLive?.(D);
    });
    to.append(tr);
    to.append(mk('p', 'hint', 'Play a stored track (assistant: playLipSyncTrack) on this head piece. Morph targets and the simple rig are saved with the object.'));
    drawSpeechFromRecording(to, pieces);
    to.append(mk('p', 'hint', 'Head section (FEAT-213): morph targets listed; a stored track or a recorded speech line played on the Objects stage.'));
  }
  /**
   * A recording made the head's speech, kept with the object (WP-LIPSYNC2, FEAT-213; the assistant's lipSyncFromAudio too): its
   * sound a file of the entry (speech-<its name>: models.json carries it into the project), its text (the captions and the
   * lip reading), its mouth keys (audio/lipAudio.js) and its emotion track (the emotion keys: o.emotions, or o.emotion over
   * the whole line). The recording drives the mouth where a speech line is stored too. o: { bytes (Uint8Array | ArrayBuffer),
   * name, mime, text, emotion, amount, emotions }. A head face is made first when it has none. → { take, track } (the saved
   * take, the analysis with its Rhubarb runs).
   */
  async function speechFromRecording(o2 = {}) {
    if (!D.entry || !D.mesh) throw new Error('Open an object with a head piece in 📦 Objects first.');
    if (!D.entry.headFace && !makeHeadFace()) throw new Error(`${D.entry.name}: no head piece (name a piece head, face or skull, or tag it head).`);
    const bytes = o2.bytes instanceof Uint8Array ? o2.bytes : new Uint8Array(o2.bytes ?? 0);
    if (!bytes.length) throw new Error('No sound given.');
    if (bytes.length > SPEECH.maxSoundBytes) throw new Error(`${o2.name ?? 'The sound'}: ${Math.round(bytes.length / 1e6)} MB, more than the ${Math.round(SPEECH.maxSoundBytes / 1e6)} MB kept with an object.`);
    const name = String(o2.name ?? 'line.wav');
    const { decodeRecording, lipTrackFromAudio } = await import('../audio/lipAudio.js');
    const rec = await decodeRecording(bytes);
    const text = String(o2.text ?? '').trim();
    const track = lipTrackFromAudio(rec.data, rec.sr, { text, src: name });
    const sound = speechSoundName(name, o2.mime);
    const mime = soundMime(name, o2.mime);
    const take = normalizeSpeechTrack({ ...track, sound, mime, emotion: o2.emotion ?? null, emotions: speechEmotions(o2, track.dur) });
    if (!take) throw new Error(`${name}: nothing heard in it.`);
    const old = D.entry.headFace?.audioTrack?.sound ?? null;
    await store.putFiles(D.entry.id, [{ name: sound, data: bytes }]);
    const files = [...(D.entry.files ?? []).filter((f) => f.name !== sound && f.name !== old), { name: sound, type: mime, size: bytes.length }];
    D.entry = normalizeEntry({ ...D.entry, files, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), audioTrack: take }) });
    D.lipRec = { name, sr: rec.sr, data: rec.data, text, track, bytes, mime, emotion: take.emotion ?? D.lipRec?.emotion ?? '' };
    await touch(true);
    o.onMesh?.(D, 'regions');
    o.onHeadLive?.(D);
    draw();
    return { take, track };
  }
  /** The saved take's emotion (WP-LIPSYNC2): one emotion over the whole line ('' or calm: none), kept with the object. */
  function setSpeechEmotion(emotion, amount = null) {
    const A = D.entry?.headFace?.audioTrack;
    if (!A) return null;
    const emotions = speechEmotions({ emotion, amount }, A.dur);
    const { emotion: _e, emotions: _k, ...rest } = A;
    const take = normalizeSpeechTrack({ ...rest, ...(emotions.length ? { emotion, emotions } : {}) });
    D.entry = normalizeEntry({ ...D.entry, headFace: normalizeObjectHead({ ...(D.entry.headFace ?? {}), audioTrack: take }) });
    touch(true);
    o.onMesh?.(D, 'regions');
    o.onHeadLive?.(D);
    return take;
  }
  /** The saved take's sound (WP-LIPSYNC2): { data (mono), sr } from the entry's file, or null (none kept, or not read). */
  async function speechSound() {
    const A = D.entry?.headFace?.audioTrack;
    if (!A?.sound || !D.entry) return null;
    const f = (await store.files(D.entry.id)).find((q) => q.name === A.sound);
    if (!f) return null;
    const { decodeRecording } = await import('../audio/lipAudio.js');
    return decodeRecording(f.data).catch(() => null);
  }
  /**
   * The head's speech played once on the stage with its sound (WP-LIPSYNC2: the saved take's sound read from the entry's
   * file; a recording picked and not saved yet, its own). → whether it played (an object on the stage).
   */
  async function previewSpeech({ track = null, data = null, sr = 0 } = {}) {
    const view = typeof o.view === 'function' ? o.view() : null;
    if (!view || !D.entry || !D.mesh) return say('Open the object on the stage first.'), false;
    const saved = D.entry.headFace?.audioTrack ?? null;
    let T = track ?? saved;
    if (!T) return say('Pick a recording first.'), false;
    if (!data && T === saved) {
      const S = await speechSound();
      if (S) (data = S.data), (sr = S.sr);
    }
    let t0 = performance.now();
    try {
      const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (data && AC) {
        D.lipCtx ??= new AC();
        const ctx = D.lipCtx;
        ctx.resume?.();
        const buf = ctx.createBuffer(1, data.length, sr);
        buf.copyToChannel(data, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        D.lipSrc?.stop?.();
        D.lipSrc = src;
        src.start();
        t0 += (ctx.baseLatency ?? 0) * 1000;
      }
    } catch (e) {
      console.warn('recording preview sound', e);
    }
    const pieces = piecesOf(D.entry, D.mesh);
    const H = resolveObjectHead(D.entry, pieces, D.mesh);
    // (a picked recording's analysis with the saved take's emotion track, when it has none of its own)
    if (T !== saved && !T.emotions && saved?.emotions) T = { ...T, emotions: saved.emotions };
    D.lipPreview?.stop?.();
    D.lipPreview = attachHeadPlayback(view, H, { loop: false, track: T, t0, jaw: jawVertices(D.entry, pieces, D.mesh) });
    const cap = T.text || speechCaption(D.entry.headFace);
    say(`▶ ${T.src ?? 'the line'}${data ? ' with its sound' : ' (no sound kept: the mouth only)'}${cap ? `: “${cap.slice(0, 80)}”` : ''}.`);
    return true;
  }
  /**
   * Speech from a recording (FEAT-213, WP-LIPAUDIO; WP-LIPSYNC2 kept with the object): a recording (a WAV, a Voicebox line
   * saved as one; another format the browser decodes) read in the browser → Rhubarb's mouth shapes → viseme keys
   * (audio/lipAudio.js), optionally on its words, with an emotion over the line; previewed with its sound on the stage;
   * saved with the object: its sound a file of the entry, its words, its mouth keys and its emotion track (speechFromRecording).
   */
  function drawSpeechFromRecording(to, pieces) {
    to.append(mk('div', 'lab', 'Speech from a recording'));
    const L = D.lipRec ?? null;
    const saved = D.entry.headFace?.audioTrack ?? null;
    const analyse = async () => {
      const R = D.lipRec;
      if (!R?.data) return;
      const { lipTrackFromAudio, shapesLine } = await import('../audio/lipAudio.js');
      R.track = lipTrackFromAudio(R.data, R.sr, { text: R.text ?? '', src: R.name });
      say(`${R.name}: ${R.track.keys.length} keys over ${R.track.dur.toFixed(1)} s${R.text ? ' on its words' : ''}; shapes ${shapesLine(R.track, 24)}.`);
      draw();
    };
    to.append(filePick('Pick a recording (WAV)…', '.wav,audio/wav,audio/x-wav,audio/*', false, async ([f]) => {
      try {
        const { decodeRecording } = await import('../audio/lipAudio.js');
        const bytes = new Uint8Array(await f.arrayBuffer());
        const rec = await decodeRecording(bytes);
        D.lipRec = { name: f.name, mime: f.type || null, bytes, sr: rec.sr, data: rec.data, text: D.lipRec?.text ?? '', emotion: D.lipRec?.emotion ?? saved?.emotion ?? '', track: null };
        await analyse();
      } catch (e) {
        say(`Could not read ${f.name}: ${e?.message ?? e}`);
      }
    }, 'objHeadRecPick', 'A recorded line (WAV; another format the browser decodes): its sound read here, no program installed; saved, kept with the object'));
    const words = mk('input');
    words.type = 'text';
    words.placeholder = 'Its words (optional: the captions, the lip reading; the mouth follows their spelling, timed by the sound)';
    words.value = L?.text ?? saved?.text ?? '';
    words.dataset.id = 'objHeadRecText';
    words.addEventListener('change', () => {
      D.lipRec = { ...(D.lipRec ?? {}), text: words.value.trim() };
      analyse();
    });
    to.append(words);
    // (WP-LIPSYNC2: the line's emotion, the emotion keys over it; changed on a saved take at once)
    const emo = mk('select');
    emo.dataset.id = 'objHeadRecEmotion';
    emo.title = 'The emotion over the line (the emotion keys, sim/emotionKeys.js): the brows, lids, cheeks and mouth corners on the head\'s morph targets, beside its expression';
    const cur = L?.emotion ?? saved?.emotion ?? '';
    for (const e of ['', ...emotionNames().filter((n) => n !== 'calm')]) {
      const op = mk('option');
      op.value = e;
      op.textContent = e || 'no emotion (its expression)';
      if (e === cur) op.selected = true;
      emo.append(op);
    }
    emo.addEventListener('change', () => {
      D.lipRec = { ...(D.lipRec ?? {}), emotion: emo.value };
      if (saved && !L?.track) setSpeechEmotion(emo.value);
    });
    to.append(field('Emotion', emo));
    const T = L?.track ?? null;
    if (T) to.append(mk('p', 'hint', `${L.name}: ${T.keys.length} keys over ${T.dur.toFixed(2)} s; Rhubarb shapes ${T.shapes.map((r) => r.s).slice(0, 30).join(' ')}${T.shapes.length > 30 ? ' …' : ''}`));
    const row = mk('div', 'row');
    row.append(btn('▶ Preview', () => {
      const emotions = speechEmotions({ emotion: D.lipRec?.emotion ?? '' }, T?.dur ?? 0);
      if (T) previewSpeech({ track: emotions.length ? { ...T, emotions } : T, data: L.data, sr: L.sr });
      else if (saved) previewSpeech();
      else say('Pick a recording first.');
    }, 'Its sound and the mouth (and its emotion) once on the stage; a saved line\'s sound is read from the object', '', 'objHeadRecPreview'));
    row.append(btn('Save with the object', async () => {
      if (!L?.bytes) return say('Pick a recording first.');
      try {
        const { take } = await speechFromRecording({ bytes: L.bytes, name: L.name, mime: L.mime, text: L.text ?? '', emotion: L.emotion || null });
        say(`Saved with the object: its sound (${take.sound}), ${take.keys.length} mouth keys over ${take.dur.toFixed(1)} s${take.text ? ', its words' : ''}${take.emotion ? `, ${take.emotion}` : ''}; the recording drives the mouth.`);
      } catch (e) {
        say(`Not saved: ${e?.message ?? e}`);
      }
    }, 'Its sound (a file of the object, in the project with it), its words, its mouth keys and its emotion kept with the object: the head plays them wherever it stands', '', 'objHeadRecSave'));
    if (saved) {
      row.append(btn('Remove', () => {
        const { audioTrack, ...rest } = D.entry.headFace ?? {};
        // (its sound goes with it: saveDesign keeps only the file the take names)
        D.entry = normalizeEntry({ ...D.entry, files: (D.entry.files ?? []).filter((f) => f.name !== audioTrack?.sound), headFace: normalizeObjectHead(rest) });
        touch(true);
        o.onMesh?.(D, 'regions');
        o.onHeadLive?.(D);
        draw();
      }, 'The saved recording taken off with its sound (the speech line plays again)', '', 'objHeadRecRemove'));
    }
    to.append(row);
    const mouth = speechMouth(D.entry.headFace);
    const cap = speechCaption(D.entry.headFace);
    to.append(mk('p', 'hint', saved ? `Saved: ${saved.keys.length} keys over ${saved.dur.toFixed(1)} s${saved.src ? ` (${saved.src})` : ''}${saved.sound ? `, its sound kept (${saved.sound})` : ', no sound kept (saved before WP-LIPSYNC2: pick it again)'}${saved.emotion ? `, ${saved.emotion}` : ''}.` : 'No recording saved: the speech line plays.'));
    if (mouth) to.append(mk('p', 'hint', `The mouth: ${mouth === 'recording' ? 'the recording' : 'the speech line'}${cap ? `; captions and lip reading: “${cap.slice(0, 80)}”` : ''}.`));
  }
  function drawGroom(to) {
    if (!D.entry || !D.mesh) {
      to.append(mk('p', 'hint', 'Open an object with a hair piece.'));
      return;
    }
    const pieces = piecesOf(D.entry, D.mesh);
    const H = hairPiecesOf(D.entry, pieces);
    if (!H.size) {
      to.append(mk('p', 'hint', 'No hair piece: paint where hair grows below (🌱, on any piece). Or in the outliner’s Pieces name a piece hair, beard or brow (or give it the hair physics role): then it can become a groom.'));
      drawHairZones(to);
      return;
    }
    to.append(mk('div', 'lab', 'Hair piece'));
    to.append(mk('p', 'hint', [...H.values()].map((v) => `${v.piece.name} → ${v.region} (${pieceFaces(D.mesh, v.piece).size} triangles)`).join(', ')));
    if (!D.entry.groom) {
      to.append(btn('Make a groom from the hair piece', () => makeGroom(), 'A groom on these faces: comb, grow, cut, paint; saved with the object', 'big', 'objGroomMake'));
      drawHairZones(to);
      return;
    }
    const G = ensureGroomTab();
    const box = mk('div', 'obj-groom');
    box.dataset.id = 'objGroom';
    to.append(box);
    G.draw(box);
    to.append(mk('p', 'hint', 'Brush on the hair with the left button (drag), turn the view with the right button. The groom is saved with the object; in a scene its hair is drawn on the placed object.'));
    drawHairZones(to);
  }
  function drawSculpt(to) {
    if (!need(to)) return;
    to.append(mk('div', 'lab', 'Brush (drag on the object)'));
    const g = mk('div', 'grid');
    for (const [k, B] of Object.entries(OBJECT_BRUSHES)) {
      if (k === 'paint') continue;
      g.append(btn(B.label, () => ((brush.kind = k), draw()), B.note, brush.kind === k ? 'on' : '', `objBrush-${k}`));
    }
    to.append(g);
    to.append(slider('Radius (m)', brush.radius, 0.005, 1, 0.005, (v) => (brush.radius = v), 'objRadius'));
    to.append(slider('Strength', brush.strength, 0.05, 1, 0.05, (v) => (brush.strength = v), 'objStrength'));
    to.append(field('Falloff', select(Object.keys(FALLOFFS).map((k) => [k, k]), brush.falloff, (v) => (brush.falloff = v), 'objFalloff')));
    to.append(check('Symmetry (mirrored across x)', brush.mirror, (v) => (brush.mirror = v), 'objMirror'));
    to.append(check('Split stretched faces after a stroke', D.sculpt.subdivide, (v) => (D.sculpt.subdivide = v), 'objSplit'));
    drawLayers(to);
    const r = mk('div', 'row');
    r.append(btn('Invert mask', () => (D.sculpt.invertMask(), o.onMesh?.(D, 'mask')), '', '', 'objMaskInv'), btn('Clear mask', () => (D.sculpt.clearMask(), o.onMesh?.(D, 'mask')), '', '', 'objMaskClear'));
    to.append(r);
    const u = mk('div', 'row');
    u.append(btn('↶ Undo', () => undo(), 'Ctrl+Z', '', 'objUndo'), btn('↷ Redo', () => redo(), 'Ctrl+Y', '', 'objRedo'));
    to.append(u);
    to.append(mk('p', 'hint', 'Drag with the left button to sculpt, the right to turn the view, the wheel to zoom. Shift: smooth. Ctrl: the other way (push ↔ pull).'));
  }
  /** The sculpt's layers (objects/objectLayers.js): the base and each layer, its strength; the one strokes go into ★. */
  function drawLayers(to) {
    const S = D.sculpt;
    to.append(mk('div', 'lab', 'Layers'));
    const box = mk('div', 'obj-layers');
    box.dataset.id = 'objLayers';
    const changed = (what = 'stroke') => (o.onMesh?.(D, what), touch());
    if (!S.layers) {
      box.append(btn('+ Layers (the surface so far as the base)', () => (S.layersOn(), changed('regions'), draw()), 'Sculpt in named layers, each with a strength to dial it in or out (as the body’s sculpt)', '', 'objLayersOn'));
      box.append(mk('p', 'hint', 'Booleans, a new start, Subdivide all and a new height fold the layers into the base (undo brings them back).'));
      to.append(box);
      return;
    }
    const L = S.layers;
    const row = (k, name) => {
      const r = mk('div', 'row');
      r.dataset.layer = String(k);
      r.append(btn(L.active === k ? '★' : '☆', () => (S.setActive(k), draw()), 'Strokes go into this one', L.active === k ? 'on' : '', `objLayerPick-${k}`));
      if (k < 0) r.append(mk('span', null, 'Base'));
      else {
        const l = L.layers[k];
        const nm = mk('input');
        nm.type = 'text';
        nm.value = name;
        nm.dataset.id = `objLayerName-${k}`;
        nm.addEventListener('change', () => (S.renameLayer(k, nm.value.trim() || name), touch()));
        const s = mk('input');
        s.type = 'range';
        s.min = 0;
        s.max = 2;
        s.step = 0.05;
        s.value = l.k;
        s.dataset.id = `objLayerK-${k}`;
        s.title = 'Its strength: 0 off, 1 as sculpted, 2 twice as much';
        s.addEventListener('input', () => (S.setStrength(k, +s.value), changed('dab')));
        s.addEventListener('change', () => changed('stroke'));
        r.append(nm, s);
        if (L.layers.length > 1) r.append(btn('✕', () => (S.removeLayer(k), changed('stroke'), draw()), 'Remove this layer (undo brings it back)', '', `objLayerDel-${k}`));
      }
      box.append(r);
    };
    for (let k = L.layers.length - 1; k >= 0; k--) row(k, L.layers[k].name);
    row(-1, 'Base');
    const b = mk('div', 'row');
    b.append(btn('+ Layer', () => (S.addLayer(), touch(), draw()), 'A new layer on top (strokes go into it)', '', 'objLayerAdd'), btn('Fold into the base', () => (S.bakeLayers(), changed('stroke'), draw()), 'The layers as they show made the base; no layers after', '', 'objLayersBake'));
    box.append(b);
    to.append(box);
  }
  /* ---------- an object's settings (its wind, kind, rig, parts' physics) in the same undo as its mesh ---------- */
  const entryUndo = [], entryRedo = [];
  function entrySettings(E) {
    return E ? JSON.parse(JSON.stringify({ wind: E.wind, kind: E.kind, rig: E.rig, parts: E.parts, motion: E.motion })) : null;
  }
  async function putSettings(S) {
    const E = await store.get(D.entry.id);
    if (!E) return;
    const next = { ...E, parts: S.parts ?? E.parts };
    for (const k of ['wind', 'kind', 'rig', 'motion']) {
      if (S[k] === undefined) delete next[k];
      else next[k] = S[k];
    }
    D.entry = await store.save(normalizeEntry(next));
    o.onSaved?.(D.entry);
    draw();
  }
  /**
   * A change of its modifier stack (FEAT-143) as one step of the same undo: { before, after, what } the stacks;
   * withMesh: it goes with the mesh's step just made (an apply: the mesh and the stack come back together).
   */
  function recordStack({ before, after, what = 'Modifier stack changed', withMesh = false }) {
    if (!D.entry) return;
    const top = withMesh ? D.sculpt?.undoStack.at(-1) : null;
    entryUndo.push({ seq: top?.seq ?? nextUndoSeq(), id: D.entry.id, what, stack: { before, after }, withMesh: !!top });
    if (entryUndo.length > 50) entryUndo.shift();
    entryRedo.length = 0;
    // (a new change: the mesh's redo let go too, so a redo can't put an apply over it)
    if (!top && D.sculpt) D.sculpt.redoStack.length = 0;
  }
  /** A settings' step put back: its stack's (in the open document) or its wind, kind, rig and parts' (saved). */
  function putStep(e, side) {
    if (e.stack) return void mods.set(e.stack[side], '', { record: false });
    return putSettings(e[side]);
  }
  /**
   * The latest step is its settings' (not its mesh's): → that step, or null. Undo takes the newest step (the
   * highest seq); redo the oldest undone (the lowest). A stack's step that goes with a mesh step (the same seq)
   * comes after that mesh step on undo and with it on redo.
   */
  function settingsStep(from, meshStack, redo = false) {
    const e = from.at(-1), m = meshStack?.at(-1);
    if (!e || e.id !== D.entry?.id) return null;
    if (!m) return e;
    return (redo ? e.seq < (m.seq ?? 0) : e.seq > (m.seq ?? 0)) ? e : null;
  }
  /** The stack's step that goes with the mesh step seq (on top of from), taken off from and put on to. */
  function linkedStep(from, to, seq) {
    const e = from.at(-1);
    if (!(e?.withMesh && e.seq === seq && e.id === D.entry?.id)) return null;
    from.pop();
    to.push(e);
    return e;
  }
  function undo() {
    const e = settingsStep(entryUndo, D.sculpt?.undoStack);
    if (e) {
      entryUndo.pop();
      entryRedo.push(e);
      say(`Undone: ${e.what.toLowerCase()}.`);
      return void putStep(e, 'before');
    }
    const seq = D.sculpt?.undoStack.at(-1)?.seq;
    if (D.sculpt?.undo()) {
      D.mesh = D.sculpt.mesh;
      const L = linkedStep(entryUndo, entryRedo, seq);
      if (L) (putStep(L, 'before'), say(`Undone: ${L.what.toLowerCase()}.`));
      o.onMesh?.(D, 'undo');
      touch();
      draw();
    }
  }
  function redo() {
    const e = settingsStep(entryRedo, D.sculpt?.redoStack, true);
    if (e) {
      entryRedo.pop();
      // (a stack's step only when the stack is still as it left it: a stale redo is dropped)
      if (e.stack && JSON.stringify(mods.stack()) !== JSON.stringify(e.stack.before)) return void (entryRedo.length = 0);
      entryUndo.push(e);
      say(`Redone: ${e.what.toLowerCase()}.`);
      return void putStep(e, 'after');
    }
    const seq = D.sculpt?.redoStack.at(-1)?.seq;
    if (D.sculpt?.redo()) {
      D.mesh = D.sculpt.mesh;
      const L = linkedStep(entryRedo, entryUndo, seq);
      if (L) (putStep(L, 'after'), say(`Redone: ${L.what.toLowerCase()}.`));
      o.onMesh?.(D, 'undo');
      touch();
      draw();
    }
  }
  /** A look given to region k (its colour the look's; its sim material the one the look goes with): one step of the undo. */
  function assignLook(k, look) {
    const r = D.mesh?.regions[k];
    if (!r) return;
    D.sculpt.begin();
    if (look) {
      r.look = keepLook(look);
      r.color = look.color;
      r.material = simForLook(look, r.material);
    } else delete r.look;
    D.sculpt.end();
    o.onMesh?.(D, 'regions');
    say(look ? `${r.name}: ${look.name} (it ${['glass', 'steel', 'aluminium', 'copper', 'brass', 'stone', 'sandstone', 'concrete', 'brick', 'ceramic', 'plaster'].includes(r.material) ? 'does not burn' : 'burns'} as ${r.material}).` : `${r.name}: its plain look.`);
    touch();
    draw();
  }
  /** The material browser: every look as a rendered ball, a search, the headings; hover shows it on the object, a click or a drop gives it. */
  function drawBrowser(to) {
    to.append(mk('div', 'lab', 'Looks (hover: on the object; click: the ★ region; drag onto a region or the object)'));
    const bar = mk('div', 'row');
    const q = mk('input');
    q.type = 'search';
    q.placeholder = 'Search: oak, rust, brick…';
    q.value = browse.query;
    q.dataset.id = 'objLookSearch';
    const grid = mk('div', 'obj-looks');
    grid.dataset.id = 'objLooks';
    q.addEventListener('input', () => ((browse.query = q.value), fill()));
    bar.append(q, select(Object.entries(LOOK_CATEGORIES), browse.category, (v) => ((browse.category = v), fill()), 'objLookCat'));
    to.append(bar);
    to.append(check('Hover shows it on the whole object', browse.whole, (v) => (browse.whole = v), 'objLookWhole'));
    const all = lookCatalog();
    // (a look's ball made when it comes into view: the ones seen first, not all of them in a row)
    const seen = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (seen.unobserve(e.target), e.target._thumb?.())), { rootMargin: '120px' }) : null;
    const fill = () => {
      grid.replaceChildren();
      const L = searchLooks(all, browse.query, browse.category);
      L.forEach((look, i) => {
        const b = mk('button', 'obj-look');
        b.type = 'button';
        b.dataset.look = look.name;
        b.title = `${look.name}: ${look.kind}${look.pattern !== 'none' ? `, ${look.pattern}` : ''}; it acts as ${look.sim ?? simForLook(look)} in the world`;
        const img = mk('img');
        img.alt = '';
        img.width = img.height = 56;
        const sw = mk('span', 'sw');
        sw.style && (sw.style.background = look.color);
        b.append(sw, img, mk('span', 'nm', look.name));
        const thumb = () => o.lookThumb?.(look).then((url) => url && ((img.src = url), sw.remove?.())).catch(() => {});
        if (seen) (b._thumb = thumb), seen.observe(b);
        else thumb();
        b.addEventListener('mouseenter', () => o.previewLook?.(look, browse.whole ? -1 : brush.region));
        b.addEventListener('mouseleave', () => o.previewLook?.(null));
        b.addEventListener('click', () => (o.previewLook?.(null), assignLook(brush.region, look)));
        b.draggable = true;
        b.addEventListener('dragstart', (e) => (e.dataTransfer?.setData('text/x-look', JSON.stringify(look)), o.previewLook?.(null)));
        grid.append(b);
      });
      if (!L.length) grid.append(mk('p', 'hint', 'Nothing matches.'));
    };
    fill();
    to.append(grid);
  }
  /** A look dropped onto an element: region k given it. */
  function lookDrop(el, k) {
    el.addEventListener('dragover', (e) => e.preventDefault());
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      const s = e.dataTransfer?.getData('text/x-look');
      if (s) assignLook(k, JSON.parse(s));
    });
  }
  function drawMaterials(to) {
    if (!need(to)) return;
    to.append(mk('div', 'lab', 'Regions (drop a look on one)'));
    D.mesh.regions.forEach((r, k) => {
      const row = mk('div', 'row');
      row.dataset.regionRow = String(k);
      lookDrop(row, k);
      const lk = regionLook(r);
      const sw = mk('img', 'obj-sw');
      sw.alt = '';
      sw.width = sw.height = 22;
      sw.title = r.look ? `${lk.name} (its look; drop another here)` : `Plain ${r.material} (no look of its own)`;
      o.lookThumb?.(lk).then((url) => url && (sw.src = url)).catch(() => {});
      const nm = mk('input');
      nm.type = 'text';
      nm.value = r.name;
      nm.dataset.id = `objRegName-${k}`;
      nm.addEventListener('change', () => ((r.name = nm.value.trim() || r.name), touch(), drawList()));
      const col = mk('input');
      col.type = 'color';
      col.value = r.color;
      col.dataset.id = `objRegColor-${k}`;
      col.addEventListener('input', () => ((r.color = col.value), o.onMesh?.(D, 'regions'), touch()));
      row.append(btn(k === brush.region ? '★' : '☆', () => ((brush.region = k), draw()), 'Paint this region', '', `objRegPick-${k}`), sw, nm, col, select(PART_MATERIALS.map((m) => [m, m]), r.material, (v) => ((r.material = v), touch(), drawList()), `objRegMat-${k}`));
      if (r.look) row.append(btn('✕', () => assignLook(k, null), 'Its plain look (its sim material’s)', '', `objRegLookOff-${k}`));
      to.append(row);
    });
    to.append(mk('p', 'hint', 'The look is what it shows; the sim material (the list) what it is in the world: what burns, breaks, conducts. A look picks the sim material it goes with; change it after if you like.'));
    to.append(mk('div', 'lab', 'Paint'));
    to.append(btn(brush.kind === 'paint' ? '🖌 Painting: drag on the object' : '🖌 Paint the ★ region', () => ((brush.kind = 'paint'), draw()), 'Its faces under the brush become the region picked', brush.kind === 'paint' ? 'on' : '', 'objPaint'));
    to.append(slider('Radius (m)', brush.radius, 0.005, 1, 0.005, (v) => (brush.radius = v), 'objPaintRadius'));
    to.append(btn('Fill all with the ★ region', () => fillRegion(), '', '', 'objFill'));
    drawCoatings(to, layerCtx);
    drawMaterialLayers(to, layerCtx);
    drawBrowser(to);
  }
  /* ---------------- material layers (objects/layerPanel.js, objects/materialLayers.js: PLAN3 GE) ---------------- */
  // (without the page's baker (node, the tests): plain, at 256)
  const layerMapsHere = async (m) => ({ baked: m.uv ? await Promise.all(m.regions.map((r, k) => (hasLayers(r) && m.reg.includes(k) ? bakedMaps(m, k, { size: 256 }) : null))) : [] });
  // (a slider moving: the stack as it was before it, put back when it is let go, so the step of the undo is the whole move)
  let layerLive = null;
  const layerCtx = {
    doc: () => D,
    region: () => brush.region,
    brush,
    say,
    openObjectContextMenu,
    openPrimitiveMenu,
    combineLibraryObjects,
    redraw: () => draw(),
    changed: (fn, label) => {
      if (layerLive) {
        const R = D.mesh.regions[layerLive.k];
        if (layerLive.layers) R.layers = layerLive.layers;
        else delete R.layers;
        layerLive = null;
      }
      D.sculpt.begin();
      fn();
      D.sculpt.end();
      o.onMesh?.(D, 'regions');
      if (label) say(label);
      touch();
      draw();
    },
    live: (fn) => {
      const k = brush.region;
      if (!layerLive || layerLive.k !== k) layerLive = { k, layers: cloneLayers(D.mesh.regions[k].layers) };
      fn();
      o.onMesh?.(D, 'layers');
    },
    /** The first layer on an object without uv: unwrapped (smart) first, one step of the undo with it. */
    unwrapFirst: (l, k) => {
      const U = unwrap(D.mesh, 'smart', { seams: edit.seams });
      U.regions[k].layers = [...(U.regions[k].layers ?? []), l];
      applyMesh(U, 'uv', `${U.regions[k].name}: + ${l.name}; it had no uv: unwrapped (smart) first.`);
    },
  };
  /** A dab of the layer brush (the stage's): the picked layer's mask painted or erased, a decal placed (mirrored with symmetry). → done. */
  function layerDab(B, h) {
    const k = brush.region;
    const r = D.mesh?.regions[k];
    const l = pickedLayer(r, k);
    if (!l) return say(`${r?.name ?? 'This region'} has no layer to paint: + Layer first.`), false;
    if (B.kind === 'decal') {
      r.layers = r.layers.map((q) => (q.id === l.id ? normalizeLayer({ ...q, mask: { ...q.mask, src: 'decal' }, decal: { ...(q.decal ?? {}), at: h.p, n: h.n } }) : q));
      return true;
    }
    const s = (B.kind === 'layerErase' ? -1 : 1) * (B.strength ?? 0.5);
    r.layers = r.layers.map((q) => {
      if (q.id !== l.id) return q;
      let n = addStroke(q, h.p, B.radius, s);
      if (B.mirror && Math.abs(h.p[0]) > 1e-4) n = addStroke(n, [-h.p[0], h.p[1], h.p[2]], B.radius, s);
      return n;
    });
    return true;
  }
  function fillRegion() {
    D.sculpt.begin();
    D.mesh.reg.fill(brush.region);
    D.sculpt.end();
    o.onMesh?.(D, 'regions');
    touch();
    draw();
  }
  /** Textures & UV (objects/texturePanel.js): the ★ region's maps, the object's uv. */
  function drawUv(to) {
    if (!need(to)) return;
    drawTexturesUv(to, {
      doc: () => D,
      region: () => brush.region,
      applyMesh,
      edit,
      uv: uvState,
      get uvKind() {
        return uvState.kind;
      },
      set uvKind(v) {
        uvState.kind = v;
      },
      say,
      // (a change of the regions' maps or tiling: one step of the undo, drawn again)
      changed: (fn, label) => {
        D.sculpt.begin();
        fn();
        D.sculpt.end();
        o.onMesh?.(D, 'regions');
        if (label) say(label);
        touch();
        draw();
      },
    });
  }
  function drawPhysics(to) {
    if (!D.entry) return void need(to);
    const E = D.entry;
    const name = mk('input');
    name.type = 'text';
    name.value = E.name;
    name.dataset.id = 'objName';
    name.addEventListener('change', async () => {
      const n = name.value.trim();
      if (!n || n === E.name) return;
      const all = await store.list();
      if (all.some((q) => q.id !== E.id && q.name.toLowerCase() === n.toLowerCase())) return void ((name.value = E.name), say(`"${n}": that name is taken.`));
      await saveMeta({ name: n });
      o.onObject?.(D.entry);
    });
    to.append(foldHead('Name and tags', 'name'));
    to.append(field('Name', name));
    const tags = mk('input');
    tags.type = 'text';
    tags.value = E.tags.join(', ');
    tags.dataset.id = 'objTags';
    tags.addEventListener('change', () => saveMeta({ tags: tags.value.split(',') }));
    to.append(field('Tags', tags));
    const cat = mk('input');
    cat.type = 'text';
    cat.value = E.category ?? '';
    cat.placeholder = categoryOf(E);
    cat.dataset.id = 'objCategory';
    cat.addEventListener('change', () => saveMeta({ category: cat.value.trim() || null }));
    to.append(field('Heading (picker)', cat));
    to.append(foldHead('Object type', 'type'));
    const kind = E.kind ?? (E.rig ? 'creature' : 'thing');
    to.append(field('What it is', select(Object.entries(OBJECT_KINDS).map(([k, v]) => [k, v.label]), kind, (v) => saveMeta({ kind: v }).then(draw), 'objKind')));
    to.append(foldHead('Collision and weight', 'collision'));
    to.append(field('Collision', select(Object.entries(COLLISION_MODES), E.collision.mode, (v) => saveMeta({ collision: { ...E.collision, mode: v } }), 'objCollision')));
    to.append(field('Voxel size (m)', num(E.collision.cell, 0.005, 1, 0.005, (v) => saveMeta({ collision: { ...E.collision, cell: v } }), 'objCell')));
    to.append(field('Weight (kg, 0: solid)', num(E.kg ?? 0, 0, 1e6, 0.5, (v) => saveMeta({ kg: v > 0 ? v : null }), 'objKg')));
    if (E.shape) to.append(mk('p', 'hint', `Its shape: ${E.shape.n.join(' × ')} cells of ${E.shape.cell.toFixed(3)} m, ${E.shape.count} filled; ${E.shape.size.map((v) => v.toFixed(2)).join(' × ')} m. Each region’s sim material in Materials.`));
    if (selection.hitZone) {
      drawHitZones(to, E);
    } else if (selection.region != null) {
      drawParts(to, kind);
    } else {
      drawMotion(to, E);
    }
    // (FEAT-382: Push it, Splat it and the force elements each a group of their own, every group folding, remembered)
    drawPushIt(to);
    if (o.splatTool) {
      to.append(foldHead('💦 Splat it (a test in the view)', 'splat'));
      to.append(o.splatTool.section());
    }
    if (o.forceField) drawForces(to);
    // (its own lines and sails, tied to its parts: the 🔌 Lines tool, objects/objCableTool.js; WP-OBJCABLE)
    if (o.cableTool) {
      to.append(foldHead('🔌 Lines and sails (ropes, stays, shrouds, sheets; a sail on a yard)', 'lines'));
      to.append(o.cableTool.section());
    }
    foldHeadings(to, 'objects.physics', { heading: '.lab' });
  }
  function defaultHitZone(n) {
    const B = D.mesh ? meshBounds(D.mesh) : null;
    const center = B ? [(B.min[0]+B.max[0])/2,(B.min[1]+B.max[1])/2,(B.min[2]+B.max[2])/2] : [0,0,0];
    const size = B ? B.size.map((v) => Math.max(0.05, v * 0.45)) : [0.5,0.5,0.5];
    return normalizeHitZone({ name: `Hit zone ${n}`, shape: 'box', center, size, multiplier: 1, hp: 100, effect: 'none' });
  }
  function drawHitZones(to, E) {
    to.append(mk('div', 'lab', 'Hit zones'));
    const zones = Array.isArray(E.hitZones) ? E.hitZones : [];
    const saveZones = async (next, label) => {
      await saveMeta({ hitZones: next });
      say(label);
      draw();
    };
    if (!zones.length) {
      to.append(mk('p', 'hint', 'No hit zone selected. Add a zone; select it in the hierarchy or by clicking its 3D shape.'));
      return;
    }
    const selected = zones.find((z) => z.id === selection.hitZone) ?? null;
    if (!selected) {
      to.append(mk('p', 'hint', 'Select a zone in the hierarchy or click its drawn shape to edit it.'));
      return;
    }
    const k = zones.findIndex((z) => z.id === selected.id);
    const zone = selected;
    const box = mk('div', 'obj-part');
    box.dataset.hitZone = zone.id;
    const nameInput = mk('input');
    nameInput.type = 'text';
    nameInput.value = zone.name;
    nameInput.addEventListener('change', () => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, name: nameInput.value }) : z), 'Hit zone renamed.'));
    box.append(field('Selected hit zone', nameInput));
    box.append(field('Shape', select(Object.entries(HIT_ZONE_SHAPES), zone.shape, (v) => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, shape: v }) : z), 'Hit zone shape changed.'))));
    const toolsRow = mk('div', 'row');
    toolsRow.append(
      btn('Move', () => o.hitZoneTool?.('translate'), 'Drag the drawn hit zone with the 3D gizmo', '', 'objHitZoneMove'),
      btn('Scale', () => o.hitZoneTool?.('scale'), 'Scale the drawn hit zone with the 3D gizmo', '', 'objHitZoneScale'),
    );
    box.append(field('3D tool', toolsRow));
    box.append(field('Damage multiplier', num(zone.multiplier, 0.1, 100, 0.1, (v) => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, multiplier: v }) : z), 'Hit damage multiplier changed.'))));
    box.append(field('Hit points', num(zone.hp, 1, 1e6, 1, (v) => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, hp: v }) : z), 'Hit zone health changed.'))));
    box.append(field('Effect', select(Object.entries(HIT_EFFECTS), zone.effect, (v) => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, effect: v }) : z), 'Hit effect changed.'))));
    const linked = mk('input');
    linked.type = 'text';
    linked.value = zone.linkedPart;
    linked.placeholder = 'Submodel or region name';
    linked.addEventListener('change', () => saveZones(zones.map((z, i) => i === k ? normalizeHitZone({ ...z, linkedPart: linked.value }) : z), 'Hit zone linked part changed.'));
    box.append(field('Linked submodel / region', linked));
    box.append(mk('p', 'hint', 'Push it on this zone: Physics › 👆 Push it (below).'));
    to.append(box);
  }
  /**
   * Its parts (its regions: faces picked in Edit, painted in Materials) and what each is physically
   * (objects/partPhysics.js): its role, how the wind moves it, its stiffness, what a hit there does.
   * Each change one step of the undo, saved with its regions.
   */
  function drawParts(to, kind) {
    to.append(mk('div', 'lab', 'Mesh groups and their behaviour'));
    if (!need(to)) return;
    const m = D.mesh;
    if (selection.hitZone) {
      to.append(mk('p', 'hint', 'A hit zone is selected. Mesh-region behaviour stays separate until the region is selected.'));
      return;
    }
    if (selection.region != null && !m.regions[selection.region]) selection.region = null;
    if (selection.region == null) {
      to.append(mk('p', 'hint', 'Select a region in the hierarchy or on the mesh to edit only that region’s behaviour.'));
    }
    const roles = OBJECT_KINDS[kind]?.roles ?? [];
    const change = (fn, label) => {
      D.sculpt.begin();
      fn();
      D.sculpt.end();
      o.onMesh?.(D, 'regions');
      say(label);
      touch();
      draw();
    };
    const setPhys = (k, patch) => change(() => {
      const r = D.mesh.regions[k];
      // (a new role or body type: its defaults, not the old one's)
      const base = patch.role !== undefined ? { role: patch.role } : patch.body !== undefined ? { ...(r.phys?.role ? { role: r.phys.role } : {}), body: patch.body, ...patch } : { ...(r.phys ?? {}) };
      const P = normalizePhys({ ...base, ...(patch.role !== undefined ? {} : patch) });
      if (P) r.phys = P;
      else delete r.phys;
      // (the body type is also kept as a tag: physics:rigid, physics:soft, …)
      const tags = new Set(Array.isArray(r.tags) ? r.tags : []);
      for (const t of Object.values(BODY_TAGS)) tags.delete(t);
      if (P) for (const t of physicsTags(null, { name: r.name, phys: P, tags: [...tags] })) tags.add(t);
      if (tags.size) r.tags = [...tags];
      else delete r.tags;
    }, `${m.regions[k].name}: ${patch.role !== undefined ? patch.role || 'no role' : patch.body !== undefined ? `${patch.body} body` : Object.entries(patch).map(([a, b]) => `${a} ${b}`).join(', ')}.`);
    const faces = (k) => m.reg.reduce((n, r) => n + (r === k ? 1 : 0), 0);
    // (which part is shown: one, or every part at once)
    const pickOpts = [['', `Every part (${m.regions.length})`], ...m.regions.map((r, k) => [String(k), `${r.name} (${r.material})`])];
    to.append(field('Part', select(pickOpts, selection.region == null ? '' : String(selection.region), (v) => selectRegion(v === '' ? null : +v), 'objPartPick')));
    m.regions.forEach((r, k) => {
      if (selection.region != null && k !== selection.region) return;
      const P = normalizePhys(r.phys) ?? { body: 'rigid', wind: 'none', stiffness: 1, hit: 'normal', bounce: 0.1, friction: 0.6, damping: 0 };
      const BD = BODY_DEFAULTS[P.body] ?? BODY_DEFAULTS.rigid;
      const tags = physicsTags(null, { name: r.name, phys: P, tags: r.tags ?? [] });
      const box = mk('div', 'obj-part');
      box.dataset.part = String(k);
      const head = mk('div', 'partHead');
      head.append(mk('b', null, r.name), mk('span', 'hint', `${faces(k).toLocaleString()} faces`));
      box.append(head);
      const roleOpts = [['', 'No behaviour'], ...[...new Set([...roles, ...(P.role ? [P.role] : [])])].map((x) => [x, x])];
      // (one field a row, labels in one column: its values line up and follow what is picked)
      const grid = mk('div', 'two');
      grid.append(field('Its role', select(roleOpts, P.role ?? '', (v) => setPhys(k, { role: v || null }), `objPartRole-${k}`)));
      grid.append(field('What it is', select(Object.entries(BODY_TYPES).map(([v, b]) => [v, b.label]), P.body, (v) => setPhys(k, { body: v }), `objPartBody-${k}`)));
      grid.append(field('In the wind', select(Object.entries(WIND_RESPONSES), P.wind, (v) => setPhys(k, { wind: v }), `objPartWind-${k}`)));
      grid.append(field('A hit there', select(Object.entries(HIT_KINDS), P.hit, (v) => setPhys(k, { hit: v }), `objPartHit-${k}`)));
      grid.append(field('Flexibility (0–1)', num(P.stiffness, 0, 1, 0.05, (v) => setPhys(k, { stiffness: v }), `objPartStiff-${k}`)));
      grid.append(field('Bounce', num(P.bounce ?? BD.bounce, 0, 1, 0.05, (v) => setPhys(k, { bounce: v }), `objPartBounce-${k}`)));
      grid.append(field('Friction', num(P.friction ?? BD.friction, 0, 1, 0.05, (v) => setPhys(k, { friction: v }), `objPartFriction-${k}`)));
      grid.append(field('Damping', num(P.damping ?? BD.damping, 0, 1, 0.05, (v) => setPhys(k, { damping: v }), `objPartDamp-${k}`)));
      grid.append(field('Break (N)', num(P.breakForce ?? BD.breakForce, 0, 100000, 10, (v) => setPhys(k, { breakForce: v }), `objPartBreak-${k}`)));
      grid.append(field('Mass (kg)', num(P.kg ?? 0, 0, 100000, 0.1, (v) => setPhys(k, { kg: v || undefined }), `objPartKg-${k}`)));
      grid.append(field('Pressure (kPa)', num(P.pressure ?? BD.pressure, 0, 100000, 1, (v) => setPhys(k, { pressure: v }), `objPartPressure-${k}`)));
      grid.append(field('Viscosity', num(P.viscosity ?? BD.viscosity, 0, 1, 0.05, (v) => setPhys(k, { viscosity: v }), `objPartViscosity-${k}`)));
      box.append(grid);
      box.append(mk('p', 'hint', `Engine tags: ${tags.join(', ')}`));
      const tagIn = mk('input');
      tagIn.type = 'text';
      tagIn.value = (r.tags ?? []).join(', ');
      tagIn.placeholder = 'tyre, suspension, gear…';
      tagIn.dataset.id = `objPartTags-${k}`;
      tagIn.addEventListener('change', () => change(() => {
        const t = tagIn.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (t.length) r.tags = [...new Set(t)];
        else delete r.tags;
      }, `${r.name}: tags ${tagIn.value || 'none'}.`));
      box.append(field('Tags', tagIn));
      to.append(box);
    });
    to.append(mk('p', 'hint', `Pick faces in Edit (a click, a box; L its linked piece), then give them to a part here. Each part has a body type (${Object.values(BODY_TYPES).map((b) => b.label.toLowerCase()).join(', ')}) with its own tags (${Object.values(BODY_TAGS).join(', ')}), so the engine knows what to do: a tyre’s rubber band is soft and can go flat, a suspension is a spring and can break. Bounce, friction, damping, force to break and pressure are set per part.`));
  }
  /** A group's heading in Physics (folds what follows it, ui/tree.js foldHeadings; its id kept across names). */
  function foldHead(text, id) {
    const h = mk('div', 'lab', text);
    h.dataset.fold = id;
    return h;
  }
  /**
   * 👆 Push it (FEAT-382): armed, a click on the object pushes it there at once and shows the impact (an arrow, a
   * ring, the dent); a drag from the point sets the way and how hard. The numbers set a click's push.
   */
  function drawPushIt(to) {
    to.append(foldHead('👆 Push it (a test in the view)', 'push'));
    const B = mk('div', 'obj-force obj-push');
    const armB = btn(forceTest.armed ? '👆 Click to push: on' : '👆 Click to push: off', () => armPush(!forceTest.armed), 'On: a click on the object pushes it there at once (wind, a hand, a hit), the arrow and the dent show it; drag from the point to set the way and how hard. Off: clicks turn the view again', `toggle${forceTest.armed ? ' on' : ''}`, 'objPushArm');
    armB.setAttribute('aria-pressed', String(forceTest.armed));
    B.append(armB);
    B.append(field('Where', select([['point', 'Around where you click'], ['region', 'The whole part you click']], forceTest.where, (v) => ((forceTest.where = v), draw()), 'objForceWhere')));
    if (forceTest.where === 'point') B.append(field('Radius (m)', num(forceTest.radius, 0.01, 10, 0.01, (v) => (forceTest.radius = v), 'objForceRadius')));
    B.append(field('Way (a click)', select(Object.keys(PUSH_DIRS).map((d) => [d, PUSH_DIR_LABELS[d]]), forceTest.dir, (v) => (forceTest.dir = v), 'objForceDir')));
    B.append(field('Force (N, a click)', num(forceTest.strength, FORCE_RULES.push.minN, FORCE_RULES.push.maxN, 10, (v) => (forceTest.strength = v), 'objForceStrength')));
    const row = mk('div', 'row');
    if (forceTest.last) row.append(btn('↻ Push again', () => o.testForce?.(forceTest.last), 'The last push once more, as it was', '', 'objPushAgain'));
    if (selection.hitZone) row.append(btn('◎ Push the selected hit zone', () => o.testForce?.({ kind: 'hitZone', id: selection.hitZone, direction: forceDir(), strength: forceTest.strength }), 'Push the zone’s mesh (or its linked region) with the way and force set here', '', 'objZoneForce'));
    if (row.children.length) B.append(row);
    B.append(mk('p', 'hint', `A click pushes with the way and force set here; a drag from the point pushes along the drag, harder the longer it is (${FORCE_RULES.push.dragNPerMetre} N a metre). The mesh is pushed for a moment, then put back.`));
    to.append(B);
  }
  /** Push it armed or not (the Splat's click to throw then off: one click tool at a time). */
  function armPush(on) {
    forceTest.armed = !!on;
    if (forceTest.armed && o.splatTool?.wants?.()) o.splatTool.arm(false);
    say(forceTest.armed ? 'Click to push: on. Click the object in the view to push it there; drag from it to set the way.' : 'Click to push: off.');
    if (active === 'physics') drawProps();
    return forceTest.armed;
  }
  /** A click's (or a drag's) push on the stage's hit h ({ p, region }): → the push for testForce. */
  function pushOf(h, { drag = null, viewDir = null } = {}) {
    if (!h) return null;
    const base = drag ?? pushOfClick({ dir: forceTest.dir, strength: forceTest.strength, viewDir });
    const P = forceTest.where === 'region'
      ? { kind: 'region', region: h.region ?? 0, point: null, direction: base.direction, strength: base.strength }
      : { kind: 'region', region: null, point: h.p.slice(), radius: forceTest.radius, direction: base.direction, strength: base.strength };
    const first = !forceTest.last;
    forceTest.last = P;
    const part = D.mesh?.regions?.[h.region ?? 0]?.name ?? 'it';
    say(`Pushed: ${Math.round(base.strength)} N ${drag ? 'along the drag' : forceTest.dir === 'view' ? 'into the surface' : forceTest.dir}, ${forceTest.where === 'region' ? `the whole of ${part}` : `around the click on ${part} (${forceTest.radius} m)`}.`);
    if (first && active === 'physics') drawProps();
    return P;
  }
  /**
   * 🌬 Forces in the view (FEAT-382): a wind, a fan, a blast, a gravity well placed as an element in the view (the
   * stage's objects/forceStage.js): its arrow turned and its size set with the gizmo there, a click on it on or off.
   */
  function drawForces(to) {
    const F = o.forceField;
    to.append(foldHead('🌬 Forces in the view', 'forces'));
    const B = mk('div', 'obj-force obj-forces');
    const add = mk('div', 'row');
    for (const [k, T] of Object.entries(FORCE_TYPES))
      add.append(btn(`＋ ${T.icon} ${T.label}`, () => {
        const E = F.add(k);
        say(`${T.icon} ${T.label} placed beside it, on (${E.id}): turn its arrow and size it with the gizmo; click it to turn it off.`);
        drawProps();
      }, `Place a ${T.label.toLowerCase()} in the view beside the object, its arrow aimed at it`, '', `objForceAdd-${k}`));
    B.append(add);
    const L = F.list();
    const sel = F.selected?.();
    for (const E of L) {
      const T = FORCE_TYPES[E.type];
      const r = mk('div', 'frow');
      r.dataset.force = E.id;
      const name = btn('', () => (F.select(E.id), drawProps()), 'Select it: the gizmo on it in the view', `fname${sel === E.id ? ' on' : ''}`, `objForceSel-${E.id}`);
      const dot = mk('span', 'fdot');
      dot.style.background = E.on ? T.colour : FORCE_RULES.field.offColour;
      name.append(dot, mk('span', null, `${T.icon} ${E.id} · ×${E.size.toFixed(2)}`));
      r.append(
        name,
        btn(E.on ? 'On' : 'Off', () => (F.toggle(E.id), drawProps()), E.on ? 'On: it pushes the object (its colour). Click to turn it off (grey); a click on it in the view does the same' : 'Off: it does nothing (grey). Click to turn it on', E.on ? 'on' : '', `objForceOn-${E.id}`),
        btn('✕', () => (F.remove(E.id), drawProps()), 'Take it out of the view', '', `objForceDel-${E.id}`),
      );
      B.append(r);
    }
    if (L.length) {
      const g = mk('div', 'row');
      for (const [m, l, t] of [['rotate', '⟳ Turn', 'Turn its arrow (its way) with the gizmo'], ['scale', '⤢ Size', 'Size it with the gizmo: bigger is stronger'], ['translate', '✥ Move', 'Move it with the gizmo']])
        g.append(btn(l, () => ((forceGizmo = F.mode(m)), drawProps()), t, forceGizmo === m ? 'on' : '', `objForceGizmo-${m}`));
      B.append(field('Gizmo', g));
    }
    B.append(mk('p', 'hint', L.length
      ? 'A click on an element in the view turns it on (its colour) or off (grey); the object is pushed by those on while Physics is open. Kept for this session (with each object), not saved with the object.'
      : 'Add a force: it stands beside the object with its arrow; turn and size it in the view. Kept for this session, not saved with the object.'));
    to.append(B);
  }
  /** The faces picked in Edit given to part k (-1: a new part). One step of the undo. */
  function assignPicked(k) {
    if (!D.mesh) return;
    const F = selFaces(D.mesh, edit.sel);
    if (!F.size) return say('Pick faces in Edit first (a click, a box; L its linked piece).');
    const m = cloneMesh(D.mesh);
    if (k < 0) {
      k = m.regions.length;
      m.regions.push({ ...defaultRegion(k), name: `Part ${k + 1}` });
    }
    for (const t of F) m.reg[t] = k;
    applyMesh(m, 'regions', `${F.size.toLocaleString()} faces → ${m.regions[k].name}.`);
    brush.region = k;
  }
  function openRigDialog(E, kind) {
    const motion = { type: E.rig?.kind === 'human' ? 'human' : kind === 'creature' ? 'quadruped' : kind === 'vehicle' ? 'pivots' : kind === 'plant' ? 'none' : 'pivots', like: kind === 'creature' ? 'horse' : kind === 'vehicle' ? 'vehicle' : kind === 'building' ? 'building' : 'object' };
    let motionSelect;
    openOverlay({
      title: 'Prepare for the Rig',
      subtitle: 'Choose how this object moves. The Rig will open with a skeleton or moving parts made for that kind.',
      host: root,
      section: null,
      mount: (body, close) => {
        const f = (label, input) => {
          const r = mk('label', 'ov-field');
          r.append(mk('span', null, label), input);
          body.append(r);
        };
        const choices = kind === 'creature'
          ? [['human', 'Human or humanoid'], ['quadruped', 'Four-legged creature'], ['octopus', 'Arms or tentacles'], ['pivots', 'Moving parts']]
          : kind === 'vehicle'
            ? [['pivots', 'Wheels, steering, turret, tracks or doors'], ['flexible', 'Flexible body or suspension'], ['none', 'Static display object']]
            : kind === 'plant'
              ? [['quadruped', 'A creature-like plant'], ['pivots', 'Bending branches or moving leaves'], ['none', 'Still plant']]
              : [['pivots', 'Moving hinges or independent parts'], ['none', 'No motion — a static object']];
        motionSelect = select(choices, motion.type, (v) => (motion.type = v), 'objRigMotion');
        f('How it moves', motionSelect);
        if (kind === 'creature') f('Creature motion', select([
          ['horse', 'Horse / legs and gallop'],
          ['deer', 'Deer'],
          ['cattle', 'Cattle'],
          ['sheep', 'Sheep'],
          ['boar', 'Wild boar (short quick trot, head low)'],
          ['elephant', 'Elephant (slow walk and amble, legs straight; its trunk swinging)'],
          ['goat', 'Goat (short quick steps, a bound)'],
          ['fox', 'Fox (level trot, rotary gallop, tail out)'],
        ], motion.like, (v) => (motion.like = v), 'objRigLike'));
        if (kind === 'vehicle') f('Vehicle kind', select([
          ['vehicle', 'Car or motorcycle'],
          ['tank', 'Tank'],
          ['ship', 'Ship or boat'],
          ['aircraft', 'Aircraft'],
        ], motion.like, (v) => (motion.like = v), 'objRigVehicleKind'));
        const go = mk('button', 'ov-btn main', 'Apply and open Rig');
        go.dataset.id = 'objRigApply';
        go.addEventListener('click', async () => {
          close();
          try {
            if (motion.type === 'none') {
              await saveMeta({ kind });
            } else if (motion.type === 'human') {
              // (a person: the operator's bones fitted to it, from the photo it was made from when kept; objects/humanFit.js)
              const M = await import('./motionEdit.js');
              await M.rigObject(store, E.id, { kind: 'human' });
            } else if (motion.type === 'quadruped') {
              const M = await import('./motionEdit.js');
              await M.rigObject(store, E.id, { forward: '', like: motion.like, height: 0 });
            } else if (motion.type === 'octopus') {
              const M = await import('./motionEdit.js');
              await M.rigObject(store, E.id, { kind: 'octopus' });
            } else if (motion.type === 'pivots' || motion.type === 'flexible') {
              const M = await import('./motionEdit.js');
              await M.rigObject(store, E.id, { kind: 'pivots', like: motion.like });
            }
            const saved = await store.get(E.id);
            o.openRig?.({
              entry: saved.id,
              kind: 'rigged',
              like: motion.like,
              motion: motion.type,
            });
          } catch (e) {
            say(`Could not prepare it for the Rig: ${e.message}`);
          }
        });
        body.append(go);
      },
    });
  }
  // (the cut-out picture of each model made from a photo in this session, by its id: never saved, FEAT-166)
  const cutouts = new Map();
  /**
   * 🧍 Rig as a person (FEAT-166): the operator's bones fitted to object id (motionEdit.js rigObject kind 'human'), one
   * path: its joints from the photo's pose when it was made from a picture in this session (MediaPipe on its cut-out,
   * objects/photoPose.js, fetched from its CDN then; o.subjectPose(bytes) instead when given: the tests) and a whole
   * person is found there, else from its 3D model alone. Only on that button or the assistant's objectMotion
   * { rig: "person" }: never on import. o: { forward, height }. → rigObject's { entry, rig, share, summary, from: 'photo' | 'mesh' }.
   */
  async function rigPerson(id = D.entry?.id, { forward, height } = {}) {
    if (!id) throw new Error('No object open.');
    const bytes = cutouts.get(id) ?? null;
    let pose = null, why = '';
    if (bytes) {
      const PP = await import('./photoPose.js');
      pose = await (o.subjectPose ? o.subjectPose(bytes) : PP.poseOfPicture(bytes)).catch((e) => ((why = ` (the pose could not be read: ${e.message})`), null));
      if (pose && !PP.wholeBody(pose)) (pose = null), (why = ' (not a whole person in the photo)');
      else if (!pose && !why) why = ' (no person found in the photo)';
    }
    const R = await (await import('./motionEdit.js')).rigObject(store, id, { kind: 'human', forward, height, ...(pose ? { photo: pose } : {}) });
    if (D.entry?.id === id) D.entry = R.entry;
    return { ...R, from: pose ? 'photo' : 'mesh', summary: `${R.summary} Its joints from ${pose ? 'the photo’s pose' : `its 3D model${why}`}.` };
  }
  const rigPersonLabel = (id) => (cutouts.has(id) ? '🧍 Rig as a person (from the photo)' : '🧍 Rig as a person (from the 3D model)');
  // (what each model made from a picture in this session shows, by its id: WP-PICPERSON; never saved, as its cut-out)
  const subjects = new Map();
  // (FEAT-478: a person-from-a-picture run opened to fix it by hand, by the object's id: its folder, its advice, its edits)
  const pictureRuns = new Map();
  /**
   * A run of scripts/personFromPicture.mjs opened here (FEAT-478): F, the files picked from its folder: its regions'
   * .glb (step05-regions.glb, or edits/edited.glb: the shell in the person's frame, a region each of skin, hair, each
   * garment, shoes: a piece each), and its fix.json and state.json when picked with it. The shell imported as an object;
   * Physics › Picture run then shows what to fix and where, and Save for the script. → the entry.
   */
  async function openPictureRun(F) {
    const glbF = F.find((f) => /^edited\.glb$/i.test(f.name)) ?? F.find((f) => /regions\.glb$/i.test(f.name)) ?? F.find((f) => /\.glb$/i.test(f.name));
    if (!glbF) throw new Error('Pick the run’s step05-regions.glb (or edits/edited.glb), with its fix.json and state.json.');
    const json = async (name) => {
      const f = F.find((x) => x.name.toLowerCase() === name);
      return f ? JSON.parse(await f.text()) : null;
    };
    const PRun = await import('./pictureRun.js');
    const bytes = new Uint8Array(await glbF.arrayBuffer());
    const run = PRun.runOfGlb(bytes, { fix: await json('fix.json').catch(() => null), state: await json('state.json').catch(() => null) });
    const entry = await importFiles([new File([bytes], glbF.name.replace(/\.glb$/i, '') === 'edited' ? 'picture run (edited).glb' : 'picture run.glb', { type: 'model/gltf-binary' })], { throws: true });
    if (!entry?.id) return null;
    pictureRuns.set(entry.id, {
      ...run,
      garmentsEdited: false,
      sex: null,
      age: null,
      T: { templates: Object.entries(PRun.GARMENT_TEMPLATES).map(([t, T]) => [t, T.label]), lengths: PRun.LENGTHS, cuts: PRun.CUTS, tops: PRun.GOWN_TOPS, silhouettes: PRun.GOWN_SILHOUETTES, bodices: PRun.GOWN_BODICES },
    });
    say(`The run opened${run.dir ? ` (${run.dir})` : ''}: its shell with a piece a region (${run.regions.map((r) => r.name).join(', ') || 'none named'}).${run.fix ? ` It stopped at ${run.fix.step}: ${run.fix.what}` : ''} Physics › Picture run to fix it and save it for the script.`);
    if (D.entry?.id === entry.id) draw();
    return entry;
  }
  /** The run's section in Physics (FEAT-478): what to fix and where, what it shows, height, sex, age, the garments; Save for the script. */
  function drawPictureRun(to, E) {
    const rec = pictureRuns.get(E.id);
    if (!rec) return;
    to.append(mk('div', 'lab', 'Picture run (fix it by hand)'));
    if (rec.fix) to.append(mk('p', 'hint', `Stopped at ${rec.fix.step}${rec.fix.failed?.length ? ` (${rec.fix.failed.join('; ')})` : ''}: ${rec.fix.what} ${rec.fix.where}`));
    else to.append(mk('p', 'hint', 'Paint, split, merge or rename its pieces (a piece’s name says what it is: skin, hair, dress, skirt, shoes…), sculpt it, 🧍 Rig it and move its joints in the 🦴 Rig; then Save for the script.'));
    const kinds = [['person', 'Person'], ['object', 'Object'], ...Object.entries(SUBJECT_RULES.species ?? {}).map(([k, s]) => [`animal:${k}`, `Animal: ${s.label}`])];
    const row = mk('div', 'row');
    row.dataset.id = 'objRunWhat';
    row.append(
      field('What it shows', select(kinds, rec.subject ?? 'person', (v) => (rec.subject = v), 'objRunSubject')),
      field('Height (m)', num(rec.height ?? 1.75, 0.5, 3, 0.01, (v) => (rec.height = v), 'objRunHeight')),
    );
    to.append(row);
    const who = mk('div', 'row');
    who.append(
      field('Sex', select([['', 'as read'], ['female', 'Woman'], ['male', 'Man']], rec.sex ?? '', (v) => (rec.sex = v || null), 'objRunSex')),
      field('Age (years)', num(rec.age ?? 30, 0, 150, 1, (v) => (rec.age = Math.round(v)), 'objRunAge')),
    );
    to.append(who);
    to.append(mk('div', 'sub', rec.garmentsEdited ? 'Garments (as set here: the script takes this list)' : 'Garments (as read; the pieces’ names say which are worn: change one here to give the list)'));
    const edit = (f) => () => {
      rec.garmentsEdited = true;
      f();
      draw();
    };
    rec.garments.forEach((g, k) => {
      const r = mk('div', 'row');
      r.dataset.id = 'objRunGarment';
      const col = mk('input');
      col.type = 'color';
      col.value = g.col;
      col.addEventListener('change', edit(() => (g.col = col.value)));
      r.append(
        select(rec.T.templates, g.t, (v) => edit(() => (g.t = v))(), 'objRunGarmentKind'),
        select(rec.T.cuts.map((c) => [c, c]), g.cut, (v) => edit(() => (g.cut = v))(), 'objRunGarmentCut'),
        select(rec.T.lengths.map((c) => [c, `to the ${c}`]), g.length, (v) => edit(() => (g.length = v))(), 'objRunGarmentLength'),
        col,
        btn('✕', edit(() => rec.garments.splice(k, 1)), 'Not worn', '', 'objRunGarmentDrop'),
      );
      to.append(r);
      // (FEAT-478: a gown's or a skirt's style: its top, silhouette, slit and train; a heeled shoe's or a sandal's heel)
      if (g.t === 'gown' || g.t === 'skirt') {
        const st = (g.style ??= {});
        const r2 = mk('div', 'row');
        r2.dataset.id = 'objRunGarmentStyle';
        if (g.t === 'gown') r2.append(select(rec.T.tops.map((c) => [c, c]), st.top ?? 'straps', (v) => edit(() => (st.top = v))(), 'objRunGarmentTop'));
        r2.append(
          select(rec.T.silhouettes.map((c) => [c, c]), st.silhouette ?? 'fitted', (v) => edit(() => (st.silhouette = v))(), 'objRunGarmentSilhouette'),
          select([['', 'no slit'], ['L', 'slit left'], ['R', 'slit right']], st.slit?.side ?? '', (v) => edit(() => (st.slit = v ? { side: v, height: st.slit?.height ?? 0.6 } : null))(), 'objRunGarmentSlit'),
          field('Slit to (m)', num(st.slit?.height ?? 0.6, 0.25, 0.95, 0.01, (v) => st.slit && edit(() => (st.slit.height = v))(), 'objRunGarmentSlitHeight')),
          field('Train (m)', num(st.train ?? 0, 0, 1, 0.05, (v) => edit(() => (st.train = v))(), 'objRunGarmentTrain')),
        );
        if (g.t === 'gown') r2.append(select(rec.T.bodices.map((c) => [c, c]), st.bodice ?? 'plain', (v) => edit(() => (st.bodice = v))(), 'objRunGarmentBodice'));
        to.append(r2);
      } else if (g.t === 'heels' || g.t === 'sandals') {
        const r2 = mk('div', 'row');
        r2.append(field('Heel (m)', num(g.heel ?? 0.08, 0, 0.15, 0.005, (v) => edit(() => (g.heel = v))(), 'objRunGarmentHeel')));
        to.append(r2);
      }
    });
    to.append(btn('+ Garment', edit(() => rec.garments.push({ t: 'dress', col: '#7a2a3a', cut: 'fitted', length: 'ankle' })), 'Another garment worn', '', 'objRunGarmentAdd'));
    const go = mk('div', 'row');
    go.append(btn('💾 Save for the script', () => savePictureRun(E.id).then((r) => say(r.summary), (e) => say(`Could not save it: ${e.message}`)), 'The shell as it is now (its pieces as regions, sculpted), its rig, and the choices here into the run’s edits/ folder (the dev server), else downloaded to put there; then the script carries on: --from <step>', 'big', 'objRunSave'));
    to.append(go);
    if (rec.dir) to.append(mk('p', 'hint', `Then: node scripts/personFromPicture.mjs --from ${rec.step} --out "${rec.dir}"${rec.fix?.then?.includes('--shell') ? ' --shell' : ''}`));
  }
  /**
   * The run's edits written for the script (FEAT-478): the open object's mesh with a region a piece (objects/glb.js
   * writeGlb: edited.glb), and edits.json (what it shows, height, sex, age, its person rig, the garments if set here),
   * into the run's edits/ folder by the dev server (POST /__dev/picture-run), else downloaded. → { written, summary }.
   */
  async function savePictureRun(id = D.entry?.id) {
    const rec = pictureRuns.get(id);
    if (!rec) throw new Error('Not a picture run (📦 Objects › Import… › Open a picture run…).');
    if (D.entry?.id !== id) await open(id);
    if (D.dirty) await save();
    const PRun = await import('./pictureRun.js');
    const { base: _b, ...shown } = D.mesh;
    const glb = writeGlb(PRun.meshByPieces(shown, piecesOf(D.entry, D.mesh)), { name: D.entry.name, crease: creaseOf(D.entry) });
    const edits = JSON.stringify(PRun.editsOf(rec, D.entry.rig ?? null), null, 1);
    const then = rec.dir ? `node scripts/personFromPicture.mjs --from ${rec.step} --out "${rec.dir}"${rec.fix?.then?.includes('--shell') ? ' --shell' : ''}` : 'node scripts/personFromPicture.mjs --from <step> --out <the run>';
    const b64 = (u8) => {
      let s = '';
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return btoa(s);
    };
    if (rec.dir) {
      const r = await fetch('/__dev/picture-run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dir: rec.dir, files: [{ name: 'edited.glb', data: b64(glb) }, { name: 'edits.json', data: b64(new TextEncoder().encode(edits)) }] }) }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (r?.ok && j?.written) return { written: j.written, summary: `Saved into the run’s edits/ (${j.written.length} files). Carry on: ${then}` };
    }
    o.download?.('edited.glb', glb, 'model/gltf-binary');
    o.download?.('edits.json', edits, 'application/json');
    return { written: [], summary: `Downloaded edited.glb and edits.json (no dev server to write them): put both in the run’s edits/ folder${rec.dir ? ` (${rec.dir}\\edits)` : ''}, then: ${then}` };
  }
  /**
   * What the picture of model id shows (WP-PICPERSON, objects/pictureSubject.js): MediaPipe's Pose Landmarker on its
   * cut-out (objects/photoPose.js; o.subjectPose(bytes) instead when given: the tests) finding a whole person → a
   * person; else its mesh's shape nearest a library species → an animal; else an object. choice: the user's ('auto':
   * the found one; 'person', 'animal:<species>', 'object'). Kept for the session. → classifySubject's.
   */
  async function findSubject(id = D.entry?.id, { choice = 'auto' } = {}) {
    if (!id) throw new Error('No object open.');
    const PS = await import('./pictureSubject.js');
    let rec = subjects.get(id);
    if (!rec) {
      const bytes = cutouts.get(id) ?? null;
      let pose = null, px = null, poseWhy = '';
      if (bytes) {
        const { imagePixels } = await import('./photo.js');
        px = await imagePixels(new Blob([bytes], { type: 'image/png' }), 1024).catch(() => null);
        pose = await (o.subjectPose ? o.subjectPose(bytes) : import('./photoPose.js').then((PP) => PP.poseOfPicture(bytes))).catch((e) => ((poseWhy = e.message), null));
      } else poseWhy = 'not made from a picture in this session';
      const Dd = await loadDesign(store, id).catch(() => null);
      const shape = Dd?.mesh?.pos && Dd.mesh.idx ? PS.meshShape(Dd.mesh.pos, Dd.mesh.idx) : null;
      const E = await store.get(id);
      rec = { pose, px, poseWhy, shape, size: E?.shape?.size ?? null, c: null };
      subjects.set(id, rec);
    }
    rec.c = PS.classifySubject({ pose: rec.pose, shape: rec.shape, choice }, PS.SUBJECT_RULES);
    // (a person: the face's sex and age read once, FEAT-437 WP-KITPIC: MediaPipe's Face Landmarker on the cut-out in this page
    // (objects/photoFace.js; o.subjectFace(bytes) instead when given: the tests), its points' ratios, the pose's and the
    // picture's; the user's choice over it kept in rec.sexAge)
    if (rec.c.kind === 'person' && rec.pose && !rec.read) {
      const bytes = cutouts.get(id) ?? null;
      const face = bytes ? await (o.subjectFace ? o.subjectFace(bytes) : import('./photoFace.js').then((PF) => PF.faceOfPicture(bytes))).catch((e) => (console.warn('the picture\u2019s face', e), null)) : null;
      const shaped = PS.shapePerson(rec.pose, rec.px);
      rec.read = PS.readSexAge(rec.pose, rec.px, shaped, face, PS.SUBJECT_RULES);
      rec.sexAge = { sex: rec.read.sex, ageYears: rec.read.ageYears };
    }
    return rec.c;
  }
  /**
   * Make what the picture of model id shows (WP-PICPERSON): a person, the blank person shaped by the picture and dressed
   * in the library's garments matched to it, into the agents' library (ai/agents.js; the model only a guide); an animal,
   * the species' agent with its coat nearest the picture's colour, into the agents' library; an object: the model as
   * it is. choice: as findSubject's (none: the one found, or chosen before). → { kind, species, agent, garments, summary }.
   */
  async function makeFromPicture(id = D.entry?.id, { choice = null, name = null, height = null, sex = null, ageYears = null } = {}) {
    const c = choice || !subjects.get(id)?.c ? await findSubject(id, { choice: choice ?? 'auto' }) : subjects.get(id).c;
    const rec = subjects.get(id);
    const PS = await import('./pictureSubject.js');
    const A = await import('../ai/agents.js');
    const E = await store.get(id);
    const base = name ?? E?.name ?? 'From a picture';
    const lib = A.loadLibrary();
    if (c.kind === 'person') {
      if (!rec.pose) throw new Error(`A person is shaped by the picture's pose, and there is none (${rec.poseWhy || 'no whole person found'}).`);
      const sz = rec.size;
      const shaped = PS.shapePerson(rec.pose, rec.px, { height: height ?? undefined, guide: sz ? { depth: Math.min(sz[0], sz[2]), height: sz[1] } : null });
      const dressed = rec.px ? PS.dressPerson(rec.pose, rec.px, shaped) : null;
      // (his sex and age: given, else the import's choice, else the face's read: FEAT-437)
      const sexAge = { sex: sex ?? rec.sexAge?.sex ?? null, ageYears: Number.isFinite(ageYears) ? ageYears : rec.sexAge?.ageYears ?? null };
      const agent = A.blankPerson(PS.personOver(shaped, dressed, { name: A.uniqueName(lib, base), blankLooks: A.BLANK_PERSON?.looks ?? {}, from: E?.name ?? null, sexAge }));
      A.putAgent(lib, agent);
      A.saveLibrary(lib);
      const worn = (dressed?.garments ?? []).map((g) => `${g.n.toLowerCase()} ${g.col}`).join(', ');
      const who = [sexAge.sex === 'female' ? 'a woman' : sexAge.sex === 'male' ? 'a man' : null, Number.isFinite(sexAge.ageYears) ? `${sexAge.ageYears} years old` : null].filter(Boolean).join(', ');
      return { kind: 'person', agent, garments: dressed?.garments ?? [], sexAge, read: rec.read ?? null, summary: `${agent.name}: the blank person${who ? ` (${who})` : ''}, ${shaped.numbers.stature} m, ${shaped.looks.skin} skin, ${shaped.looks.hair ?? 'short'} hair${worn ? `, dressed in ${worn}` : ''}; in the agents' library (🦴 Rig).` };
    }
    if (c.kind === 'animal') {
      const a = PS.animalOf(c.species, rec?.px ?? null, { name: A.uniqueName(lib, `${base}`), height }, PS.SUBJECT_RULES);
      const agent = A.normalizeAgent(a.agent);
      A.putAgent(lib, agent);
      A.saveLibrary(lib);
      return { kind: 'animal', species: c.species, agent, summary: `${agent.name}: the library's ${PS.SUBJECT_RULES.species[c.species].label.toLowerCase()}${a.coat ? `, its ${a.coat} coat` : ''}; in the agents' library (🦴 Rig).` };
    }
    return { kind: 'object', summary: `${E?.name ?? 'It'}: kept as an object (the model as made).` };
  }
  /** The import's choice of what the picture shows (person, animal: its species, object), the found one picked. */
  function drawSubject(to, E) {
    const rec = subjects.get(E.id);
    if (!rec?.c) {
      // (imported as just the object, FEAT-478: what it shows found only when asked, then made, rigged or dressed on demand)
      if (!cutouts.has(E.id)) return;
      to.append(mk('div', 'lab', 'What the picture shows'));
      to.append(btn('🔍 Find what it shows', () => findSubject(E.id).then(draw, (e) => say(`Could not tell: ${e.message}`)), 'Imported as just the object: look for a person (MediaPipe, fetched from its CDN then) or the nearest animal now; then Make it, 🧍 Rig as a person, or sculpt it, each when you want', '', 'objPictureFind'));
      to.append(mk('p', 'hint', 'Kept as just the object: nothing was sculpted, dressed or rigged. Each step on demand: Find what it shows, Make it, 🧍 Rig as a person (below), Sculpt; or ask the assistant.'));
      return;
    }
    to.append(mk('div', 'lab', 'What the picture shows'));
    const c = rec.c;
    const row = mk('div', 'row');
    row.dataset.id = 'objPictureSubject';
    const value = c.kind === 'animal' ? `animal:${c.species}` : c.kind;
    const opts = subjectOptions(c).map((q) => [q.value, `${q.label}${q.found ? ' (found)' : ''}`]);
    row.append(
      select(opts, value, (v) => findSubject(E.id, { choice: v }).then(draw), 'objPictureSubjectKind'),
      btn('Make it', async () => {
        say('Making it from the picture…');
        try {
          say((await makeFromPicture(E.id)).summary);
        } catch (e) {
          say(`Could not make it: ${e.message}`);
        }
      }, 'A person: the blank person shaped by the picture, dressed in the library’s garments matched to it, into the agents’ library; an animal: the species’ agent with the picture’s colours; an object: kept as it is', '', 'objPictureMake'),
    );
    to.append(row);
    to.append(mk('p', 'hint', c.found.why));
    // (a person: the face's sex and age as read, the user able to change both: FEAT-437)
    const R = rec.read;
    if (c.kind === 'person' && R) {
      rec.sexAge ??= { sex: R.sex, ageYears: R.ageYears };
      const who = mk('div', 'row');
      who.dataset.id = 'objPictureSexAge';
      who.append(
        field('Sex', select(sexOptions(R), rec.sexAge.sex, (v) => (rec.sexAge.sex = v), 'objPictureSex')),
        field('Age (years)', num(rec.sexAge.ageYears, 0, 150, 1, (v) => (rec.sexAge.ageYears = Math.round(v)), 'objPictureAge')),
      );
      to.append(who);
      const cues = R.cues.map((q) => `${q.cue} ${q.value} → ${q.effect}`).join('; ');
      to.append(mk('p', 'hint', `Read from the ${R.from === 'pose+face' ? 'face\u2019s and the pose\u2019s points' : 'pose\u2019s points (no face found)'} and the picture, a rough guess: ${R.sex === 'female' ? 'a woman' : 'a man'} (${R.sexSure}, ${Math.round(100 * R.sexConfidence)} %), ${R.ageYears} years (${R.ageRange[0]}\u2013${R.ageRange[1]}${R.child ? ', a child' : ''}). ${cues ? `Cues: ${cues}.` : 'No cue: the blank person\u2019s.'} Change either before Make it.`));
    }
  }
  /** How it moves (objects/motionEdit.js): rigged as a four-legged animal, or swaying in the wind. */
  function drawMotion(to, E) {
    const kind = E.kind ?? (E.rig ? 'creature' : 'thing');
    drawSubject(to, E);
    drawPictureRun(to, E);
    to.append(mk('div', 'lab', 'Rig and motion'));
    to.append(btn('🦴 Prepare for the Rig…', () => openRigDialog(E, kind), 'Choose what kind of motion this object needs, apply a skeleton or pivot rig, and open it in the Rig navigation', 'big', 'objOpenRig'));
    const run = async (what, f) => {
      say(`${what}…`);
      try {
        const M = await import('./motionEdit.js');
        const before = entrySettings(D.entry);
        const r = await f(M);
        D.entry = r.entry ?? r;
        // (a step of the undo: its wind, kind, rig and parts as they were)
        entryUndo.push({ seq: nextUndoSeq(), id: D.entry.id, what, before, after: entrySettings(D.entry) });
        if (entryUndo.length > 50) entryUndo.shift();
        entryRedo.length = 0;
        o.onSaved?.(D.entry);
        say(r.summary ?? `✓ ${what}`);
      } catch (e) {
        say(`${what}: ${e.message}`);
      }
      draw();
    };
    // (made from a picture: a person in it rigged from its pose, on this click only — FEAT-166)
    to.append(btn(rigPersonLabel(E.id), () => run('Rigging it as a person', () => rigPerson(E.id)), 'The person’s skeleton fitted to it: its joints from the photo it was made from in this session (MediaPipe, fetched from its CDN then), else from its 3D model; the Rig’s clips then play on it', '', 'objRigPerson'));
    // A skeleton or pivots are set by “Prepare for the Rig…”; the Rig owns fitting, bones and clips.
    if (E.rig) {
      to.append(mk('p', 'hint', `${describeRig(E.rig)}. Open the 🦴 Rig navigation to edit the skeleton, pivots, hit parts and animations.`));
      const r = mk('div', 'row');
      r.append(
        btn('Open in Rig', () => openRigDialog(E, kind), 'Re-select the motion kind and open the Rig', '', 'objRigOpen'),
        btn('Remove rig', () => run('Taking its rig off', (M) => M.unrigObject(store, E.id)), 'A still object again', '', 'objUnrig'),
      );
      to.append(r);
    } else {
      to.append(mk('p', 'hint', 'Not rigged yet. Use “Prepare for the Rig…” to choose the kind of movement first.'));
    }
    drawMotionMap(to, E);
    if (kind === 'creature') return;
    // the wind (objects/wind.js: render/statue.js sways it)
    const W = E.wind;
    to.append(field('In the wind (the whole, its parts unmapped)', select(Object.entries(WIND_LABELS), W?.leaves ?? 'none', (v) => run('Setting its wind', (M) => M.setObjectWind(store, E.id, v === 'none' ? null : { leaves: v })), 'objWind')));
    if (W) {
      to.append(slider('Wind strength', W.strength, 0, 3, 0.1, (v) => run('Setting its wind', (M) => M.setObjectWind(store, E.id, { ...W, strength: v })), 'objWindStrength'));
      if (W.leaves !== 'parts') to.append(slider('Leaves from (of its height)', W.leafFrom, 0, 0.95, 0.05, (v) => run('Setting its wind', (M) => M.setObjectWind(store, E.id, { ...W, leafFrom: v })), 'objWindFrom'));
      else
        for (const p of E.parts)
          to.append(field(p.name.replace(/^object \/ /, ''), select([['none', 'still'], ['trunk', 'trunk (bends)'], ['leaves', 'leaves (flutter)']], p.wind ?? 'none', (v) => run('Setting its wind', (M) => M.setObjectWind(store, E.id, W, { [p.name]: v })), 'objWindPart')));
      to.append(mk('p', 'hint', 'It sways with the world’s wind (Edit world: the weather), its trunk bending by its height, its leaves fluttering: found by their colour (green) in its texture, above a share of its height, or by its parts as marked.'));
    }
  }
  /**
   * The motion map (FEAT-165, objects/motionMap.js): its model, its parts mapped — auto-suggest first (their names,
   * a plant's rules, its rig file's parts by their use) — and its rig file named; a mapped one opened in the Rig
   * (FEAT-169: its parts' forces there, in the Rig's weather).
   */
  function drawMotionMap(to, E) {
    const M = normalizeMotion(E);
    to.append(mk('div', 'sub', 'Motion map: what it physically is, part by part'));
    const keep = async (what, fields) => {
      const before = entrySettings(D.entry);
      await saveMeta(fields);
      entryUndo.push({ seq: nextUndoSeq(), id: D.entry.id, what, before, after: entrySettings(D.entry) });
      if (entryUndo.length > 50) entryUndo.shift();
      entryRedo.length = 0;
      say(`✓ ${what}`);
      draw();
    };
    to.append(field('Model', select(Object.entries(MOTION_MODELS).map(([k, m]) => [k, m.label]), M?.model ?? 'rigid', (v) => keep(`Its motion: ${MOTION_MODELS[v].label}`, motionFields(D.entry, { model: v })), 'objMotionModel')));
    const file = rigsOfObject(E.id).find((x) => x.rig?.skeleton?.bones?.length) ?? null;
    const row = mk('div', 'row');
    row.append(btn('✨ Auto-suggest', () => {
      const r = autoMotion(D.entry, { rig: file?.rig ?? null, ref: file ? `${file.file}#${file.id}` : null });
      keep(`Mapped: ${r.filled.length ? r.filled.join(', ') : 'nothing new'} by name or rule${file ? `; its rig file ${file.file} read in` : ''}`, r.fields);
    }, 'Its parts mapped by their names (a trunk, leaves, a wheel), a plant’s by its rules (green: leaves; its top: leaves), and its rig file’s parts by their use (bends, flutters, pivots)', '', 'objMotionAuto'));
    if (mappedInRig(D.entry, { rigFile: !!file })) row.append(btn('🦴 Open in the Rig', () => o.openRig?.({ entry: E.id, kind: 'rigged' }), 'Its parts’ forces, its skeleton and its clips in the Rig, in the Rig’s weather (a palm in a gale)', '', 'objMotionRig'));
    to.append(row);
    const parts = M?.parts ?? [];
    if (parts.length) to.append(mk('p', 'hint', parts.slice(0, 12).map((p) => `${p.name}: ${p.phys ? `${p.phys.role ?? p.phys.body}, ${p.phys.wind}, stiffness ${p.phys.stiffness}` : '—'}`).join(' · ') + (parts.length > 12 ? ` · … ${parts.length - 12} more` : '')));
    else to.append(mk('p', 'hint', 'No part mapped yet: Auto-suggest, pick faces in Edit and give them to a part, or set a part’s physics.'));
    if (M?.rigFile || file) to.append(mk('p', 'hint', `Its skeleton: ${M?.rigFile ?? `${file.file}#${file.id}`} (its rig file; edited in the Rig’s Skeleton & IK).`));
  }
  /**
   * Import as a dialog (FEAT-256: not the properties view): 3D files, a point cloud or scan, a photo to 3D, in a
   * compact overlay of its own; a file picked and read, it closes (a photo stays: its preview and what to make of it).
   */
  let importDlg = null;
  function openImport() {
    if (importDlg) return importDlg;
    importDlg = openOverlay({ title: 'Import', subtitle: '3D files, a scan or point cloud, a photo to 3D', compact: true, section: null, mount: (body) => (importBody = body), onClose: () => ((importDlg = null), (importBody = null)) });
    drawImportDlg();
    return importDlg;
  }
  let importBody = null;
  function drawImportDlg() {
    if (!importBody) return;
    importBody.replaceChildren();
    const panel = mk('div', 'panel');
    drawImport(panel, () => importDlg?.close());
    importBody.append(panel);
  }
  function drawIo(to) {
    to.append(mk('div', 'lab', 'Import'));
    to.append(btn('⤒ Import…', () => openImport(), '3D files, a scan or point cloud, a photo to 3D: in a dialog', '', 'objIoImport'));
    drawExport(to);
  }
  function drawImport(to, done = () => {}) {
    to.append(filePick('⤒ 3D files…', FILE_ACCEPT, true, (F) => (done(), importFiles(F)), 'objImport', 'glTF / GLB (with its .bin, textures), OBJ (with its .mtl), FBX, STL, PLY; photogrammetry meshes (Meshroom, RealityCapture, Polycam) too'));
    // (FEAT-478: a person-from-a-picture run's shell, to fix by hand and give back to the script)
    to.append(filePick('⤒ Open a picture run…', '.glb,.json', true, (F) => (done(), openPictureRun(F).catch((e) => say(`Could not open the run: ${e.message}`))), 'objPictureRun', 'From a run of scripts/personFromPicture.mjs (bench/person-from-picture/<run>/): its step05-regions.glb (or edits/edited.glb), with its fix.json and state.json. Its shell opens with a piece each of skin, hair, each garment and shoes; Physics › Picture run says what to fix and saves it for the script (--from)'));
    to.append(mk('div', 'sub', 'A point cloud or scan, meshed here (normals, a signed distance, marching cubes; at most 2 M points)'));
    to.append(field('Detail (cells)', num(cloudO.res, 32, 192, 8, (v) => (cloudO.res = v), 'objCloudRes')));
    to.append(filePick('⤒ Point cloud…', CLOUD_ACCEPT, false, (F) => (done(), importCloud(F[0])), 'objCloud', 'PLY (points), XYZ / TXT (x y z [r g b] [nx ny nz]), LAS (uncompressed)'));
    to.append(mk('div', 'sub', 'A photo to 3D (this machine, or a rented GPU server when allowed)'));
    to.append(field('Make', select(Object.entries(PHOTO_MODES), photo.mode, (v) => ((photo.mode = v), draw()), 'objPhotoMode')));
    const relief = photo.mode === 'relief' || photo.mode === 'slab';
    const full = photo.mode === 'model';
    if (!full) to.append(field(relief ? 'Width (m)' : 'Height (m)', num(photo.size, 0.05, 50, 0.05, (v) => (photo.size = v), 'objPhotoSize')));
    if (photo.mode !== 'lathe' && !full) to.append(field(relief ? 'Relief depth (m)' : 'Thickness (m)', num(photo.depth, 0.005, 5, 0.01, (v) => (photo.depth = v), 'objPhotoDepth')));
    if (relief) to.append(check('Depth by the model (Depth Anything V2 Small, run here; else by brightness)', photo.useModel, (v) => (photo.useModel = v), 'objPhotoModel'));
    else if (full) {
      // (FEAT-4: objects/generate.js; the server: npm run trellis, docs/engine/local-3d-generation.md)
      to.append(field('Background off by', select(Object.entries(MATTES), photo.matte, (v) => ((photo.matte = v), draw()), 'objGenMatte')));
      if (photo.matte === 'border') to.append(slider('Background tolerance', photo.tol, 0.02, 0.6, 0.01, (v) => (photo.tol = v), 'objPhotoTol'));
      to.append(field('Detail', select([[512, '512 (about 6–8 min on a 780M)'], [1024, '1024 (finer; 15–30 min)']], photo.res, (v) => (photo.res = Number(v)), 'objGenRes')));
      // (FEAT-478: just the object, nothing found, sculpted, dressed or rigged by itself; each step on demand after)
      to.append(field('Then', select([['find', 'Find what it shows (a person, an animal or an object)'], ['object', 'Just the object (no sculpt, clothes or rig)']], photo.objectOnly ? 'object' : 'find', (v) => (photo.objectOnly = v === 'object'), 'objGenThen')));
      const srv = mk('input');
      srv.type = 'text';
      srv.value = photo.server;
      srv.dataset.id = 'objGenServer';
      srv.addEventListener('change', () => ((photo.server = srv.value.trim() || 'http://127.0.0.1:8080'), saveTrellis()));
      to.append(field('Model server', srv));
      to.append(check('Allow a rented GPU server (https; the photo leaves this machine)', photo.allowRemote, (v) => ((photo.allowRemote = v), saveTrellis(), draw()), 'objGenRemote'));
      to.append(mk('p', 'hint', 'TRELLIS.2 (MIT) by trellis.cpp on this machine’s GPU: start it with npm run trellis. A rented GPU server (e.g. Thunder Compute) runs the same trellis-server over https, or over http through an SSH tunnel on 127.0.0.1; tick the box to allow it (docs/engine/gpu-offload.md). One photo of one object; a textured mesh comes back and is imported here. Its image encoder (DINOv3) has Meta’s own licence: check it before a model ships.'));
    } else {
      to.append(slider('Background tolerance', photo.tol, 0.02, 0.6, 0.01, (v) => (photo.tol = v), 'objPhotoTol'));
      to.append(mk('p', 'hint', photo.bg ? `Background: rgb(${photo.bg.map(Math.round).join(', ')}) (picked)` : 'Background: the colour round its border (click the photo below to pick it)'));
    }
    to.append(filePick('⤒ Photo…', '.jpg,.jpeg,.png,.webp', false, (F) => loadPhoto(F[0]), 'objPhoto'));
    if (photo.preview) to.append(photo.preview);
    if (photo.img && !photo.busy) to.append(btn(`Make it: ${PHOTO_MODES[photo.mode].toLowerCase()}`, () => (full ? makeModelFromPhoto() : makeFromPhoto()), '', 'big', 'objPhotoGo'));
    if (photo.busy) to.append(btn('■ Stop', () => photo.busy.abort(), 'Stop waiting for the model (the server finishes the job it is on)', '', 'objGenStop'));
  }
  function drawExport(to) {
    to.append(mk('div', 'lab', 'Export this object'));
    const ex = mk('div', 'row');
    ex.append(btn('GLB', () => exportAs('glb'), 'glTF binary (its regions as materials, its photo)', '', 'objExportGlb'), btn('OBJ', () => exportAs('obj'), 'Wavefront OBJ (and its .mtl)', '', 'objExportObj'), btn('STL', () => exportAs('stl'), 'STL (triangles: for printing)', '', 'objExportStl'));
    to.append(ex);
    // (rigged: a skinned .glb with its skeleton and its moves, for Blender and any glTF reader; objects/riggedGlb.js)
    if (D.entry?.rig) to.append(btn('⤓ Export rigged .glb (with its moves)', () => exportRigged(), 'glTF binary skinned to its skeleton (its bones by name), its moves as animations (each built-in move baked at 30 fps, those keyed in the Rig), its sim materials, physics, wind and rig in extras: imported here again as it was', '', 'objExportRigged'));
    if (D.entry && !isDesigned(D.entry)) to.append(btn('Its original files', () => exportOriginals(), 'The files it was imported from', '', 'objExportOrig'));
    // (the repo: public/library/objects/, loaded at start on any machine; objects/projectLibrary.js)
    if (D.entry) {
      const pr = mk('div', 'row');
      pr.append(
        btn('⇪ Save to the project', () => saveProject(), 'Into the project’s folder (public/library/objects/: keep it in git); every editor of the project loads it, its scenes find it', '', 'objSaveProject'),
        btn('↺ The project’s copy', () => restoreProject(), 'Back as the project’s folder has it (public/library/objects/): what was changed here since is dropped', '', 'objRestoreProject'),
      );
      to.append(pr);
    }
    to.append(mk('div', 'lab', 'The whole library'));
    const lb = mk('div', 'row');
    // (in the editor: its files, editor/libraryFileMenu.js, as the File menu's: PLAN3 FW)
    if (o.files) {
      if (D.entry) ex.append(btn('Object file', () => o.files.exportItems('object', D.entry.name), 'Its .object.json: its entry and files, to import in another browser', '', 'objExportItem'));
      lb.append(btn('Export all objects', () => o.files.exportItems('object', null), 'Every object as one .object.json', '', 'objLibExport'), btn('Import…', () => o.files.importPick('object'), 'An .object.json (or an older model library JSON)', '', 'objLibImport'));
    } else lb.append(btn('Export library (JSON)', () => exportLibrary(), '', '', 'objLibExport'), filePick('Import library…', '.json', false, (F) => importLibrary(F[0]), 'objLibImport'));
    to.append(lb);
  }
  /** The open object written to the project (the dev server). → { written, item }. */
  async function saveProject(id = D.entry?.id) {
    if (!id) return null;
    if (D.dirty) await save();
    const { saveToProject } = await import('./projectLibrary.js');
    try {
      const r = await saveToProject(store, id);
      say(`Saved to the project: ${r.item.name} (${r.written.length} files in public/library/objects/${r.item.id}/).`);
      return r;
    } catch (e) {
      say(e.message);
      throw e;
    }
  }
  /** The open object back as the project's folder has it (objects/projectLibrary.js), opened again. */
  async function restoreProject(id = D.entry?.id) {
    if (!id) return null;
    clearTimeout(saveT);
    if (saving) await saving;
    D.dirty = false; // (what was changed here is what is dropped)
    const { restoreFromProject } = await import('./projectLibrary.js');
    try {
      const E = await restoreFromProject(store, id);
      await open(E.id);
      o.onObject?.(E);
      say(`${E.name}: back as the project has it.`);
      return E;
    } catch (e) {
      say(`Not in the project’s folder: ${e.message}`);
      return null;
    }
  }
  async function importFiles(F, { throws = false } = {}) {
    say(`Reading ${F.map((f) => f.name).join(', ')}…`);
    try {
      const files = F.map((f) => ({ name: f.name, data: f }));
      const got = await store.importFiles(files, { thumb: o.thumb ? (r, e) => o.thumb(r, e, true) : null, fields: { tags: [] } });
      say(`Imported ${got.map((g) => g.entry.name).join(', ')}.`);
      await open(got[0].entry.id);
      o.onObject?.(got[0].entry);
      return got[0].entry;
    } catch (e) {
      if (/point cloud/.test(e.message)) return importCloud(F.find((f) => /\.ply$/i.test(f.name)), { throws });
      say(`Could not import: ${e.message}`);
      if (throws) throw e;
    }
  }
  /** A point cloud (PLY, XYZ…) meshed into a new object (its entry; o.res: the cell, else the panel's). */
  async function importCloud(file, { throws = false, res = null } = {}) {
    if (!file) return;
    say(`Meshing ${file.name}…`);
    try {
      const { meshCloud, cloudFromGeometry } = await import('./scan.js');
      const data = new Uint8Array(await (file.arrayBuffer ? file.arrayBuffer() : file.data));
      let src = { name: file.name, data };
      if (/\.ply$/i.test(file.name)) {
        const { parseModel } = await import('../models/meshTools.js');
        const r = await parseModel([{ name: file.name, data }]);
        if (!r.userData.pointCloud) return importFiles([file], { throws });
        src = cloudFromGeometry(r.userData.pointCloud);
      }
      const { mesh, stats } = await meshCloud(src, { res: res ?? cloudO.res, onProgress: (f, what) => say(`Meshing ${file.name}: ${what} ${Math.round(f * 100)} %`) });
      const E = await create({ name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), mesh, source: 'scan', design: { from: 'cloud', file: file.name, points: stats.points, cell: stats.cell } });
      say(`${file.name}: ${stats.points.toLocaleString()} points → ${stats.tris.toLocaleString()} faces.`);
      return Object.assign(E ?? {}, { stats });
    } catch (e) {
      say(`Could not mesh it: ${e.message}`);
      if (throws) throw e;
    }
  }
  async function loadPhoto(file) {
    if (!file) return;
    try {
      const { imagePixels } = await import('./photo.js');
      photo.img = await imagePixels(file, 512);
      photo.file = file;
      photo.bg = null;
      // a preview to click the background on
      const c = document.createElement('canvas');
      c.width = photo.img.w;
      c.height = photo.img.h;
      c.className = 'obj-photo';
      c.title = 'Click the background to pick its colour (silhouettes)';
      c.getContext?.('2d')?.putImageData(new ImageData(new Uint8ClampedArray(photo.img.data), photo.img.w, photo.img.h), 0, 0);
      c.addEventListener('click', (e) => {
        const r = c.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) / r.width) * photo.img.w), y = Math.floor(((e.clientY - r.top) / r.height) * photo.img.h);
        const i = (y * photo.img.w + x) * 4;
        photo.bg = [photo.img.data[i], photo.img.data[i + 1], photo.img.data[i + 2]];
        draw();
      });
      photo.preview = c;
      draw();
    } catch (e) {
      say(`Could not read the photo: ${e.message}`);
    }
  }
  /** A full 3D model from the photo (FEAT-4): cut out here, made by the local TRELLIS.2 server, imported as its GLB. */
  async function makeModelFromPhoto() {
    if (!photo.file || photo.busy) return;
    await modelFromPhoto(photo.file, { matte: photo.matte, bg: photo.bg, tol: photo.tol, res: photo.res, server: photo.server, allowRemote: photo.allowRemote, objectOnly: !!photo.objectOnly }).catch(() => {});
  }
  /**
   * file (an image) → a new object: cut out here, made by the TRELLIS.2 server (local, or a rented GPU
   * server when photo.allowRemote is ticked), imported as its GLB.
   * o: { matte, bg, tol, res, server, allowRemote, name, subject (what it shows: 'auto' | 'person' | 'animal:<species>' |
   * 'object'; WP-PICPERSON), objectOnly (FEAT-478: just the object, cleaned and kept; what it shows not looked for, so
   * nothing is made, dressed or rigged by itself: each step on demand after) }. → { entry, how, seconds, subject
   * (findSubject's, or null), objectOnly } (throws; the panel says it too).
   */
  async function modelFromPhoto(file, { matte = 'auto', bg = null, tol = 0.2, res = 512, server = photo.server, allowRemote = photo.allowRemote, name = null, subject: subjectChoice = null, objectOnly = false } = {}) {
    if (photo.busy) throw new Error('A model is being made already (📦 Objects › Import/Export: Stop).');
    const G = await import('./generate.js');
    const P = await import('./photo.js');
    const ctl = (photo.busy = new AbortController());
    draw();
    try {
      const ready = await G.serverReady(server, { allowRemote });
      if (ready !== true) throw new Error(ready);
      // (finer than the preview: the server takes 518 px and more)
      const img = await P.imagePixels(file, 1024);
      say('Taking the background off…');
      const { pixels, how } = await G.cutout(img, { matte, bg, tol, onProgress: (f, what) => say(`${what} ${Math.round(f * 100)} %`) });
      const png = await G.pixelsToPng(pixels);
      // (given to TRELLIS on white, its own threshold cutting it out: a soft matte edge made a camel a flat card)
      const white = await G.pixelsToPng(G.onWhite(pixels));
      const t0 = Date.now();
      const glb = await G.generateModel(white, { base: server, allowRemote, resolution: res, bgRemoval: 'threshold', signal: ctl.signal, onProgress: (t) => say(t) });
      name ??= (file.name ?? 'photo').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      let entry = await importFiles([new File([glb], `${name}.glb`, { type: 'model/gltf-binary' })], { throws: true });
      const seconds = Math.round((Date.now() - t0) / 1000);
      // (the cut-out kept for this session only: a person in it is rigged from its pose on a click, 🧍 Rig as a person;
      // MediaPipe is fetched from its CDN then, never by itself on import: FEAT-166)
      if (entry?.id) cutouts.set(entry.id, new Uint8Array(await png.arrayBuffer()));
      // (what it shows, found on import: WP-PICPERSON, the user's answer 717; shown as a choice in Physics › What the picture shows)
      // (just the object, FEAT-478: not looked at; Physics › What the picture shows › Find what it shows when wanted)
      const subject = entry?.id && !objectOnly ? await findSubject(entry.id, { choice: subjectChoice ?? 'auto' }).catch((e) => (console.warn('the picture’s subject', e), null)) : null;
      const shows = subject ? (subject.kind === 'animal' ? `an animal (${subject.species})` : `a${subject.kind === 'object' ? 'n' : ''} ${subject.kind}`) : null;
      say(`Made from ${file.name ?? 'the picture'} (background: ${how}) in ${seconds} s by TRELLIS.2.${objectOnly ? ' Kept as just the object: Physics › What the picture shows › Find what it shows, Make it, 🧍 Rig as a person or Sculpt, each when you want.' : shows ? ` It shows ${shows}: Physics › What the picture shows to change it and make it.` : ''}`);
      if (entry?.id && D.entry?.id === entry.id) draw();
      return { entry, how, seconds, cutout: png, subject, objectOnly: !!objectOnly };
    } catch (e) {
      say(e?.name === 'AbortError' ? 'Stopped waiting (the server finishes its job; it is dropped).' : `Could not make it: ${e.message}`);
      throw e;
    } finally {
      photo.busy = null;
      draw();
    }
  }
  async function makeFromPhoto() {
    const P = await import('./photo.js');
    const img = photo.img;
    if (!img) return;
    try {
      let mesh, how;
      let tex = img;
      if (photo.mode === 'relief' || photo.mode === 'slab') {
        say(photo.useModel ? 'Depth: loading the model (once; cached by the browser)…' : 'Depth: by brightness…');
        const d = await P.estimateDepth(img, { useModel: photo.useModel, onProgress: (f, what) => say(`Depth model: ${what} ${Math.round(f * 100)} %`) });
        mesh = P.reliefMesh(d.depth, d.w, d.h, { width: photo.size, relief: photo.depth, slab: photo.mode === 'slab' });
        how = d.source === 'model' ? 'its depth by the model' : `a luminance relief${d.error ? ` (the model could not load: ${d.error})` : ''}`;
      } else {
        const M = P.maskFromImage(img, { bg: photo.bg, tol: photo.tol });
        if (photo.mode === 'lathe') mesh = P.latheMask(M, img.w, img.h, { height: photo.size });
        else {
          const loop = P.simplifyLoop(P.traceOutline(M, img.w, img.h), Math.max(0.6, Math.min(img.w, img.h) / 300));
          if (loop.length < 3) throw new Error('No outline found: pick the background (click it) or change the tolerance');
          mesh = P.extrudeOutline(loop, img.w, img.h, { height: photo.size, depth: photo.depth });
        }
        how = photo.mode === 'lathe' ? 'its silhouette lathed' : 'its silhouette extruded';
        // (the subject's colours over the background round it: none of the background at the edges)
        tex = P.bleedSubject(img, M);
      }
      mesh.texture = await P.pixelsToJpeg(tex, 'photo.jpg');
      const name = (photo.file?.name ?? 'photo').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      await create({ name, mesh, source: 'photo', design: { from: photo.mode, file: photo.file?.name ?? null } });
      say(`Made from ${photo.file?.name ?? 'the photo'}: ${how}.`);
    } catch (e) {
      say(`Could not make it: ${e.message}`);
    }
  }
  async function exportAs(fmt) {
    if (!D.mesh || !D.entry) return;
    const base = D.entry.name.replace(/[^\w.-]+/g, '_') || 'object';
    const crease = creaseOf(D.entry);
    // (the file as it shows: a layered sculpt's base is kept only in its own .glb)
    const { base: _b, ...shown } = D.mesh;
    // (its material layers baked into maps, PLAN3 GE; separate roughness + metalness packed for glTF)
    const made = fmt !== 'stl' && (D.mesh.regions.some(hasLayers) || D.mesh.regions.some((r) => r.maps?.rough && r.maps?.metal)) ? await (o.layerMaps ?? layerMapsHere)(D.mesh).catch((e) => (say(`The layers could not be baked: ${e.message}`), {})) : {};
    if (fmt === 'glb') o.download?.(`${base}.glb`, writeGlb(shown, { name: D.entry.name, crease, baked: made.baked, packedRM: made.packedRM }), 'model/gltf-binary');
    else if (fmt === 'stl') o.download?.(`${base}.stl`, writeStl(D.mesh, { name: D.entry.name }), 'model/stl');
    else {
      const { obj, mtl } = writeObj(D.mesh, { name: base, crease, baked: made.baked });
      // (the layers' maps beside the .mtl naming them: base colour, normal, and the packed one as two greys)
      for (const B of made.baked ?? []) {
        if (!B) continue;
        const n = objLayerNames(B);
        o.download?.(n.map, B.map.data, 'image/png');
        o.download?.(n.normal, B.normal.data, 'image/png');
        if (B.packedRaw) {
          const { rough, metal } = splitPacked(B.packedRaw);
          o.download?.(n.rough, await encodePng(rough, B.size, B.size), 'image/png');
          o.download?.(n.metal, await encodePng(metal, B.size, B.size), 'image/png');
        }
      }
      o.download?.(`${base}.obj`, obj, 'text/plain');
      o.download?.(`${base}.mtl`, mtl, 'text/plain');
      if (D.mesh.texture?.data && D.mesh.uv) o.download?.(D.mesh.texture.name ?? 'photo.jpg', D.mesh.texture.data, D.mesh.texture.mime);
      // (an imported model's textures, kept: each region's map beside the .mtl naming it)
      const seen = new Set();
      for (const r of D.mesh.regions) if (r.map?.data && D.mesh.uv && !seen.has(r.map.name)) (seen.add(r.map.name), o.download?.(r.map.name ?? 'texture.png', r.map.data, r.map.mime));
    }
    say(`Exported ${D.entry.name} as ${fmt.toUpperCase()}.`);
  }
  /** Rigged: its mesh skinned, its moves (objects/riggedGlb.js). → its writeRiggedGlb result. */
  async function exportRigged() {
    if (!D.mesh || !D.entry?.rig) return null;
    const E = (await store.get(D.entry.id)) ?? D.entry;
    const base = E.name.replace(/[^\w.-]+/g, '_') || 'object';
    say(`Baking ${E.name}’s moves…`);
    try {
      const { base: _b, ...shown } = D.mesh;
      const made = D.mesh.regions.some(hasLayers) || D.mesh.regions.some((r) => r.maps?.rough && r.maps?.metal) ? await (o.layerMaps ?? layerMapsHere)(D.mesh).catch((e) => (say(`The layers could not be baked: ${e.message}`), {})) : {};
      const { writeRiggedGlb } = await import('./riggedGlb.js');
      const r = await writeRiggedGlb(E, shown, { crease: creaseOf(E), baked: made.baked ?? null, packedRM: made.packedRM ?? null });
      o.download?.(`${base}.glb`, r.glb, 'model/gltf-binary');
      say(`Exported ${E.name} rigged: ${r.joints.length} joints, ${r.animations.length} moves (${r.animations.map((a) => a.name + (a.keyed ? ' (keyed)' : '')).join(', ')}).`);
      return r;
    } catch (e) {
      say(`Could not export it rigged: ${e.message}`);
      return null;
    }
  }
  async function exportOriginals() {
    for (const f of await store.files(D.entry.id)) o.download?.(f.name, f.data);
  }
  async function exportLibrary() {
    const json = await store.exportJson();
    o.download?.('model-library.json', JSON.stringify(json), 'application/json');
    say(`Exported ${json.entries.length} objects.`);
  }
  async function importLibrary(file) {
    if (!file) return;
    try {
      const n = await store.importJson(JSON.parse(await file.text()));
      say(`${n} object${n === 1 ? '' : 's'} added to the library.`);
      o.onLibrary?.();
    } catch (e) {
      say(`Could not read the library: ${e.message}`);
    }
  }
  /**
   * The outliner's Levels node (FEAT-199): LOD 0 (the full mesh), LOD 1, …: its faces, method and screen size, an
   * eye (shown on the stage), a lock (not made again with the full mesh); picked, it is the mesh being edited.
   */
  function drawLevels(E) {
    const L = normalizeLod(E.lod);
    const head = mk('h4', null, 'Levels');
    head.title = 'Levels of detail: simpler meshes drawn when the object is small on screen (LOD tab)';
    list.append(head);
    const box = mk('div', 'list');
    box.dataset.id = 'objLevels';
    const full = D.level ? D.full?.sculpt?.mesh : D.mesh;
    const rows = [{ k: 0, faces: full ? triangleCount(full) : 0, method: 'full', px: L ? `> ${L.thresholds[0]} px` : 'all sizes' }];
    L?.levels.forEach((l, i) => rows.push({ k: i + 1, faces: l.triangles, method: LOD_METHODS[l.method].label.split(' (')[0].toLowerCase(), px: `< ${L.thresholds[i]} px`, l }));
    for (const r of rows) {
      const row = mk('div', 'row');
      const on = (D.level ?? 0) === r.k;
      const b = btn(`${on ? '✎' : '▤'} LOD ${r.k}${r.k ? '' : ' (full)'} · ${r.faces.toLocaleString()} · ${r.method} · ${r.px}${r.l?.stale ? ' · stale' : ''}`, () => (section('lod'), editLevel(r.k)), r.k ? `Edit LOD ${r.k} (a change keeps it as hand-made, locked); right-click its tools` : 'Edit the full mesh; right-click its tools', on ? 'on' : '', `objLevel-${r.k}`);
      b.addEventListener('contextmenu', (ev) => { ev.preventDefault(); section('lod'); openLevelMenu(r.k, ev.clientX, ev.clientY); });
      const eye = btn(lodPreview === r.k ? '◉' : '👁', () => previewLod(r.k), `Show LOD ${r.k} on the stage`, `x${lodPreview === r.k ? ' on' : ''}`, `objLevelEye-${r.k}`);
      row.append(b, eye);
      if (r.k) row.append(btn(r.l.locked ? '🔒' : '🔓', () => setLevel(r.k, { locked: !r.l.locked }, r.l.locked ? 'unlocking…' : 'locking…'), r.l.locked ? 'Locked: kept when the full mesh changes (unlock: made again by its recipe)' : 'Made again by its recipe when the full mesh changes (lock: kept as it is)', 'x', `objLevelLock-${r.k}`));
      box.append(row);
    }
    list.append(box);
    if (!L || L.levels.length < LOD_MAX_LEVELS) {
      const t = mk('div', 'tools');
      t.append(btn('+ Level', () => (section('lod'), addLevel()), 'Add a simpler level (decimated from the last; its recipe in the LOD tab)', '', 'objLevelAdd'));
      list.append(t);
    }
  }
  /** Show a LOD level on the stage (0: the full mesh). */
  function previewLod(k) {
    lodPreview = Math.max(0, Math.round(k) || 0);
    o.onLod?.(lodPreview);
    draw();
  }
  /** Make simpler mesh levels for the open object (objects/lod.js, objects/library.js saveLod). */
  async function generateLod(count = 2) {
    if (!D.entry) return;
    try {
      if (D.dirty) await save();
      say('Making simpler mesh levels…');
      const E = await saveLod(store, D.entry.id, { count });
      D.entry = E;
      lodPreview = 0;
      o.onLod?.(0);
      o.onSaved?.(E);
      say(`✓ LOD made: ${E.lod.levels.map((l, i) => `LOD ${i + 1} ${l.triangles.toLocaleString()} faces`).join(', ')}.`);
    } catch (e) {
      say(`Could not make LOD levels: ${e.message}`);
    }
    draw();
  }
  async function removeLod() {
    if (!D.entry) return;
    if (D.level) await editLevel(0);
    try {
      const E = await clearLod(store, D.entry.id);
      D.entry = E;
      lodPreview = 0;
      o.onLod?.(0);
      o.onSaved?.(E);
      say('LOD levels removed.');
    } catch (e) {
      say(`Could not remove LOD levels: ${e.message}`);
    }
    draw();
  }
  async function setLodThreshold(i, v) {
    if (!D.entry?.lod) return;
    const thresholds = D.entry.lod.thresholds.map((x, k) => (k === i ? v : x));
    const E = normalizeEntry({ ...D.entry, lod: { ...D.entry.lod, thresholds } });
    D.entry = await store.save(E);
    o.onSaved?.(D.entry);
    draw();
  }
  function drawLod(to) {
    if (!D.entry) return need(to);
    if (!D.mesh) return void to.append(mk('p', 'hint', 'Its mesh is not read: the LOD levels cannot be made.'));
    const L = normalizeLod(D.entry.lod);
    const total = triangleCount(D.level ? D.full.sculpt.mesh : D.mesh);
    to.append(mk('div', 'lab', 'Mesh levels'));
    to.append(mk('p', 'hint', `Full mesh: ${total.toLocaleString()} faces. A LOD level draws a simpler mesh when the object is small on screen. Each level keeps how it is made (its recipe): when the full mesh changes, the unlocked levels are made again; a locked one stays and is marked stale. Collision, hit zones, pieces and rig stay those of the full object.`));
    if (D.level) {
      const r = mk('div', 'row');
      r.append(mk('span', null, `✎ Editing LOD ${D.level}: ${triangleCount(D.mesh).toLocaleString()} faces (saved to ${L?.levels[D.level - 1]?.file ?? 'its file'}, hand-made, locked).`), btn('Back to the full mesh', () => editLevel(0), 'Edit the full mesh again', '', 'objLodEditFull'));
      to.append(r);
    }
    if (!L) {
      to.append(mk('p', 'hint', 'No simpler levels yet. Make them, then set each one’s recipe and the screen size where it takes over.'));
      to.append(btn('Generate 2 LOD levels', () => generateLod(2), 'Write lod1.glb and lod2.glb (about 50% and 20% of the faces) and keep them with the object', 'big', 'objLodGenerate'));
      return;
    }
    const views = mk('div', 'row');
    views.append(
      btn('Full mesh', () => previewLod(0), 'Show the full mesh on the stage', lodPreview === 0 ? 'on' : '', 'objLodPreview-0'),
      ...L.levels.map((l, i) => btn(`LOD ${i + 1} (${l.triangles.toLocaleString()})`, () => previewLod(i + 1), `Show LOD ${i + 1} on the stage`, lodPreview === i + 1 ? 'on' : '', `objLodPreview-${i + 1}`)),
    );
    to.append(views);
    const methods = LOD_METHOD_KEYS.map((k) => [k, LOD_METHODS[k].label]);
    L.levels.forEach((l, i) => {
      const k = i + 1;
      to.append(mk('div', 'lab', `LOD ${k}: ${l.triangles.toLocaleString()} faces, ${l.vertices.toLocaleString()} points${l.stale ? ' · stale (the full mesh changed)' : ''}`));
      const row = mk('div', 'row');
      row.append(field('Made by', select(methods, l.method, (v) => setLevel(k, { method: v }), `objLodMethod-${k}`)));
      if (LOD_METHODS[l.method].made) {
        row.append(field('From', select(Array.from({ length: k }, (_, j) => [String(j), j ? `LOD ${j}` : 'Full mesh']), String(l.from), (v) => setLevel(k, { from: +v }), `objLodFrom-${k}`)));
        if (l.method === 'decimate') row.append(field('Keep (share)', num(l.params.ratio, 0.01, 1, 0.05, (v) => setLevel(k, { params: { ratio: v } }), `objLodRatio-${k}`)));
        if (l.method === 'quad') row.append(field('Faces (empty: 40 %)', num(l.params.faces ?? '', 8, 200000, 50, (v) => setLevel(k, { params: { faces: v } }), `objLodFaces-${k}`)));
        if (l.method === 'voxel') row.append(field('Voxel m (empty: for 40 %)', num(l.params.voxel ?? '', 0.001, 10, 0.005, (v) => setLevel(k, { params: { voxel: v } }), `objLodVoxel-${k}`)));
        if (l.method === 'billboard') row.append(field('Cards', num(l.params.planes, 1, 4, 1, (v) => setLevel(k, { params: { planes: v } }), `objLodPlanes-${k}`)));
      }
      to.append(row);
      const row2 = mk('div', 'row');
      row2.append(
        field('Drop pieces under (share of its size)', num(l.drop, 0, 0.5, 0.01, (v) => setLevel(k, { drop: v }), `objLodDrop-${k}`)),
        field('Materials at most (0: all)', num(l.materials, 0, 64, 1, (v) => setLevel(k, { materials: v }), `objLodMats-${k}`)),
        field('Shown below (px on screen)', num(L.thresholds[i], 0.5, 2000, 0.5, (v) => setLodThreshold(i, v), `objLodPx-${i}`)),
      );
      to.append(row2);
      const row3 = mk('div', 'row');
      row3.append(
        check('Locked', l.locked, (v) => setLevel(k, { locked: v }, v ? 'locking…' : 'unlocking…'), `objLodLock-${k}`),
        btn(D.level === k ? '✎ Editing' : 'Edit it', () => editLevel(k), `Make LOD ${k} the mesh being edited (a change keeps it as hand-made, locked)`, D.level === k ? 'on' : '', `objLodEdit-${k}`),
        filePick('Import a file…', '.glb,.gltf,.bin,.obj,.fbx,.stl,.ply', true, (F) => importLevel(k, F), `objLodImport-${k}`, `LOD ${k} from a 3D file in the object's own frame (kept as imported, locked)`),
      );
      to.append(row3);
    });
    to.append(mk('p', 'hint', 'The screen sizes are pixels of the object’s radius on the screen (render/lod.js, the same measure as Detail (LOD bias)). A level loads only when it is needed.'));
    const ops = mk('div', 'row');
    ops.append(
      btn('Make again', () => generateLod(L.levels.length), 'Make the unlocked levels again from the current mesh by their recipes, and keep their screen sizes', '', 'objLodGenerate'),
      ...(L.levels.length < LOD_MAX_LEVELS ? [btn('+ Level', addLevel, 'Add a simpler level (decimated from the last)', '', 'objLodAdd')] : []),
      btn('Remove LOD levels', removeLod, 'Delete the simpler files and turn their levels off', '', 'objLodRemove'),
    );
    to.append(ops);
  }

  /** One of its looks shown (objects/objectLooks.js; null or its default: as it is), and placed so. */
  function setLook(key) {
    const LK = objectLooks(D.entry);
    D.look = LK && key && key !== LK.default && LK.list.some((l) => l.key === key) ? key : null;
    o.onLook?.(D.entry, D.look);
    drawList();
    if (active === 'place') draw();
    return D.look;
  }
  /** One of a creature's coats shown (objects/objectLooks.js objectCoats; null or its first: as it is), and placed in it (FEAT-275). */
  function setCoat(key) {
    const CT = objectCoats(D.entry);
    D.coat = CT && key && key !== CT.default && CT.list.some((l) => l.key === key) ? key : null;
    // (the coat picked shown with its fur, its default too (WP-COATS2: objects/coatPreview.js); placed in it when not its default)
    o.onCoat?.(D.entry, D.coat, CT && CT.list.some((l) => l.key === key) ? key : null);
    drawList();
    if (active === 'place') draw();
    return D.coat;
  }
  function drawPlace(to) {
    if (!D.entry) return void need(to);
    const lk = D.look ? objectLooks(D.entry)?.list.find((l) => l.key === D.look)?.label : D.coat ? objectCoats(D.entry)?.list.find((l) => l.key === D.coat)?.label : null;
    to.append(btn(`+ Place: ${D.entry.name}${lk ? ` (${lk})` : ''}`, async () => (D.dirty && (await save()), o.place?.(D.entry, D.look, D.coat ?? null, D.tack?.length ? D.tack : null)), 'In Edit world, where the view looks (an imported object of its library id; in a look: <id>#<look>)', 'big', 'objPlace'));
    to.append(mk('p', 'hint', 'Placed, it is an `imported` object of its library id (library/models/imported.json): voxels of its regions’ materials under its mesh; it burns, breaks and conducts as they do. A saved scene keeps its id and, when small, a copy of its shape: where the library does not have it, the copy stands in (else a magenta cube named after it).'));
    to.append(mk('div', 'lab', 'Used elsewhere'));
    to.append(mk('p', 'hint', 'Edit world: + Add › From 📦 Objects. The Rig: Gear & loadout › Props from 📦 Objects. The Story: a choice’s condition “An object (📦 Objects): there, burning, destroyed”.'));
  }

  function section(k) {
    const shown = mods.view()?.mesh ?? null;
    active = OBJECT_SECTIONS.some((s) => s[0] === k) ? k : 'shape';
    if (active !== 'groom') groomApi?.showRing?.(null);
    const MAT_BRUSHES = ['paint', 'layer', 'layerErase', 'decal'];
    if (active !== 'sculpt' && active !== 'materials' && MAT_BRUSHES.includes(brush.kind)) brush.kind = 'pull';
    if (active === 'materials' && !MAT_BRUSHES.includes(brush.kind)) brush.kind = 'paint';
    if (active === 'sculpt' && MAT_BRUSHES.includes(brush.kind)) brush.kind = 'pull';
    // (a remesh preview is the Shape step's: gone when another is shown)
    if (active !== 'shape' && remeshT.preview) (remeshT.preview = null), o.onMesh?.(D, 'preview');
    draw();
    // (the stack's result shown, or the mesh under it: the stage drawn again when that changed)
    if ((mods.view()?.mesh ?? null) !== shown || mods.active()) o.onMesh?.(D, 'modifiers');
    o.onSection?.(active);
  }
  /** The right dock's panel only (a part or a zone picked: no need to build the outliner again). */
  function drawProps() {
    for (const b of Object.values(tabBtns)) b.classList.toggle('on', b._keys.includes(active));
    if (STEP_KEYS.includes(active)) lastStep = active;
    props.replaceChildren();
    const panel = mk('div', 'panel');
    panel.dataset.section = active;
    if (STEP_KEYS.includes(active)) drawSteps(panel);
    // (a head preset (or a body or hand one) selected: the way to sculpt it, at the top — FEAT-383)
    const sculpt = sculptLinkOf(D.entry);
    if (sculpt) {
      panel.append(btn(sculpt.label, () => (o.openSculpt ?? ((u) => globalThis.location?.assign?.(u)))(sculpt.url, sculpt), sculpt.title, 'big', 'objSculptPreset'));
    }
    const way = headSculptWay(active, D.entry);
    if (way) panel.append(btn(way.label, () => (o.openSculpt ?? ((u) => globalThis.location?.assign?.(u)))(way.url, way), way.title, 'big', 'objSculptHeadWay'));
    // (WP-ANATOMY2: a creature object's 🦴 Anatomy view, as a person's (objects/stage.js, ui/anatomyGroup.js): its skin and x-ray)
    const anat = o.anatomyGroup?.(D.entry);
    if (anat) panel.append(anat);
    ({ shape: drawShape, edit: drawEdit, sculpt: drawSculpt, modifiers: (to) => mods.draw(to), materials: drawMaterials, groom: drawGroom, head: drawHead, uv: drawUv, physics: drawPhysics, lod: drawLod, io: drawIo, place: drawPlace })[active](panel);
    props.append(panel);
  }
  function draw() {
    drawProps();
    drawList();
    drawImportDlg();
  }

  draw();
  const ready = o.objectId ? open(o.objectId) : Promise.resolve(D);
  return {
    el: { list, props, tabs },
    ready,
    brush,
    boolean: boolT,
    remesh: remeshT,
    remeshPreview: () => remeshT.preview,
    modifiers: mods,
    /** What the stage shows in the object's place for its modifier stack ({ mesh, ghost }), or null: the mesh itself. */
    modifierView: () => mods.view(),
    previewRemesh,
    applyRemesh,
    cancelRemesh,
    edit,
    uv: uvState,
    browse,
    boolTool,
    boolKey,
    syncBool,
    toolMatrix,
    editOp,
    setEditMode,
    applyMesh,
    assignLook,
    layerDab,
    layerCtx,
    coatDab: (B, h) => coatDab(D, B, h, say),
    /** The coating brush of a kind picked, in Materials (an object's menu in Edit world: 🌿 Ivy, 🪨 Boulders). */
    startCoating: (kind) => {
      if (!D?.mesh) return false;
      section('materials');
      brush.kind = coatBrushOf(kind);
      if (!D.mesh.uv && !D.mesh.regions[brush.region]?.layers?.some((l) => l.coat?.kind === kind)) layerCtx.unwrapFirst(coatLayer(kind, 1), brush.region);
      else draw();
      say(`${kind === 'ivy' ? '🌿 Ivy' : '🪨 Boulders'}: drag on the object to paint it (Materials › Coatings).`);
      return true;
    },
    store,
    photo,
    explodeValue: () => explodeK,
    forceDir,
    /** Physics › Push it armed (FEAT-382): the stage gives it the left button on the object. */
    pushArmed: () => forceTest.armed && active === 'physics',
    armPush,
    pushOf,
    pushState: () => ({ ...forceTest }),
    /** The force elements changed (a click in the view): the group drawn again. */
    forcesChanged: () => (active === 'physics' ? drawProps() : null),
    select: open,
    section,
    create,
    /** What only changes its entry, kept (its lines and sails: the 🔌 Lines tool, objects/objCableTool.js). */
    saveMeta,
    active: () => active,
    previewLevel: () => lodPreview,
    doc: () => D,
    look: () => D.look ?? null,
    setLook,
    coat: () => D.coat ?? null,
    setCoat,
    crease: () => creaseOf(D.entry),
    setCrease,
    updateHitZone,
    touch,
    setPieces,
    groom: () => groomApi,
    makeGroom,
    makeHeadFace,
    head: () => D.entry?.headFace ?? null,
    // (WP-LIPSYNC2: a recording kept with the object, its emotion, its sound, played with it: the assistant's lipSyncFromAudio)
    speechFromRecording,
    setSpeechEmotion,
    speechSound,
    previewSpeech,
    headPlayback: () => D.headPlayback ?? null,
    closeGroom,
    // (the 🌱 brush first when it is on: FEAT-422)
    groomDown: (R) => zoneDown(R) || (!zoneBrush.on && (groomApi?.down(R) ?? false)),
    groomMove: (R) => (zoneStroke ? zoneMove(R) : groomApi?.move(R)),
    groomUp: () => (zoneStroke ? zoneUp() : groomApi?.up()),
    hairZones: () => zoneState(),
    paintZoneHits,
    zoneUndo,
    hairZonesChanged: () => (o.onGroomLive?.(D), draw()),
    prepRig,
    saveRigFile,
    makeRigGroup,
    undo,
    redo,
    applyBoolean,
    exportAs,
    exportRigged,
    invalidateLod,
    editLevel,
    setLevel,
    addLevel,
    importLevel,
    /** The levels being made again (FEAT-199), or null. */
    lodWork: () => lodJob,
    importFiles,
    importCloud,
    /** Import as a dialog (FEAT-256). */
    openImport,
    modelFromPhoto,
    rigPerson,
    // (WP-PICPERSON: what a picture shows, and what is made of it)
    findSubject,
    makeFromPicture,
    subjects,
    // (FEAT-478: a person-from-a-picture run fixed by hand here and given back to the script)
    openPictureRun,
    savePictureRun,
    pictureRuns,
    // (the cut-outs of this session's models made from photos, by id: FEAT-166)
    cutouts,
    saveProject,
    restoreProject,
    makeFromPhoto,
    say,
    redraw: draw,
    flush: async () => {
      clearTimeout(saveT);
      if (saving) await saving;
      if (D.dirty) await save();
    },
  };
}

/**
 * + New object…: its name and what it starts from (a primitive, a voxel block; a 3D file, a scan or a
 * photo: the module's Import opens on it). onCreate({ name, from }).
 */
export function openNewObject({ onCreate, host = null } = {}) {
  const S = { name: '' };
  return openOverlay({
    title: 'New object',
    subtitle: 'Its name; then a primitive or Import from the tool menu.',
    // (FEAT-256: small, sized to what it holds)
    compact: true,
    host,
    section: null,
    mount: (body, close) => {
      const f = (label, input) => {
        const r = mk('label', 'ov-field');
        r.append(mk('span', null, label), input);
        body.append(r);
      };
      const t = mk('input');
      t.type = 'text';
      t.placeholder = 'A rock, a barrel, a statue, the inn’s sign…';
      t.dataset.id = 'noName';
      t.addEventListener('input', () => (S.name = t.value));
      f('Name', t);
      const go = mk('button', 'ov-btn main', 'Create');
      go.dataset.id = 'noCreate';
      go.addEventListener('click', () => {
        close();
        onCreate?.({ name: S.name.trim(), from: 'sphere' });
      });
      body.append(go);
    },
  });
}

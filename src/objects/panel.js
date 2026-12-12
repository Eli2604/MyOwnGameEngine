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
 *                  the mouse, its result live: objects/stageTools.js); subdivide; its size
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
import { addStroke, normalizeLayer, cloneLayers, hasLayers, bakedMaps, splitPacked, encodePng } from './materialLayers.js';
import { seamKey, unwrap } from './uv.js';
import { writeGlb, writeObj, writeStl, objLayerNames } from './glb.js';
import { saveDesign, loadDesign, startMesh, isDesigned, categoryOf, uniqueName, creaseOf } from './library.js';
import { PART_MATERIALS, COLLISION_MODES, normalizeEntry } from '../models/modelLibrary.js';
import { openOverlay } from '../ui/overlay.js';
import { mk, slider as rangeRow } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { MATTES } from './generate.js';
import { WIND_MODES as WIND_LABELS } from './wind.js';
import { OBJECT_KINDS, WIND_RESPONSES, HIT_KINDS, ROLE_DEFAULTS, normalizePhys, roleOfName } from './partPhysics.js';
import { describeRig, RIG_CLIPS } from './rigFit.js';

/** The sections, in the bar's order. */
export const OBJECT_SECTIONS = [
  ['shape', 'Shape', 'Start from a primitive or a voxel block; add, subtract or intersect another (shown first, placed by the mouse); subdivide; its size'],
  ['edit', 'Edit', 'Its vertices, edges and faces: pick, move, turn, scale; extrude, inset, bevel, loop cut, merge, delete, fill holes, mirror; its origin'],
  ['sculpt', 'Sculpt', 'The body’s brushes on it: push, pull, smooth, inflate, pinch, flatten, crease, grab; mask, symmetry; undo'],
  ['materials', 'Materials', 'Its regions: each a look (the material browser) and a sim material (what burns, breaks, conducts); paint them on'],
  ['uv', 'Textures & UV', 'The ★ region’s texture maps (base colour, normal, roughness, metalness, occlusion, emissive), tint, tiling; its uv unwrapped and edited'],
  ['physics', 'Physics', 'What holds it in the world (a box, its hull, voxels), its weight, tags and name; how it moves (rigged as an animal, in the wind)'],
  ['io', 'Import/Export', '3D files (glTF, OBJ, FBX, STL, PLY), scans and point clouds, a photo to 3D; export as GLB, OBJ or STL'],
  ['place', 'Place', 'Into the scene (Edit world), where the view looks'],
];

/**
 * The bar's tabs: Model holds what makes its shape, in steps (start it from nothing, a file or an object
 * of the library, and combine shapes; then edit or sculpt it); the others one section each.
 */
export const MODEL_STEPS = [
  ['shape', 'Start & combine', 'Start it from nothing (a shape, a voxel block), a 3D file or an object of the library; add, subtract or intersect another shape'],
  ['edit', 'Edit', 'Its vertices, edges and faces'],
  ['sculpt', 'Sculpt', 'The brushes on it'],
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
  const rigOpt = { forward: '', height: 0 }; // (Physics › How it moves: a rig's fit)
  const photo = { mode: 'relief', useModel: true, size: 1, depth: 0.12, tol: 0.2, bg: null, img: null, file: null, matte: 'auto', res: 512, server: 'http://127.0.0.1:8080', busy: null };
  const cloudO = { res: 96 };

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
    drawList();
  };

  /* ---------------- the document ---------------- */
  /** An object of the library opened: its mesh read to sculpt (a designed one's own; an imported file's, turned). */
  async function open(id) {
    clearTimeout(saveT);
    if (saving) await saving;
    if (D.dirty) await save();
    const E = id ? await store.get(id) : null;
    D = { entry: E, mesh: null, sculpt: null, loading: !!E, dirty: false };
    draw();
    if (E) {
      let err = null;
      const L = await loadDesign(store, id).catch((e) => (console.warn('objects', e), (err = e), null));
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
  /** Changed: saved a moment later (or now). */
  function touch(now = false) {
    if (!D.entry || !D.mesh) return;
    D.dirty = true;
    status.text = '● Saving…';
    drawList();
    clearTimeout(saveT);
    if (now) return save();
    saveT = setTimeout(save, 1200);
  }
  async function save() {
    if (!D.entry || !D.mesh) return;
    const doc = D;
    D.dirty = false;
    // (its sculpt layers into its entry: their lattices; the base goes in the .glb)
    const { layers: _old, ...design } = doc.entry.design ?? {};
    const layers = doc.sculpt?.layersJSON();
    saving = saveDesign(store, doc.mesh, { entry: doc.entry, design: layers ? { ...design, layers } : design, thumb: o.thumb, maps: o.layerMaps ?? null })
      .then((E) => {
        if (doc === D) D.entry = E;
        status.text = `✓ Saved: "${E.name}"`;
        o.onSaved?.(E);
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
  function drawList() {
    list.replaceChildren();
    const E = D.entry;
    list.append(mk('h3', null, E ? `📦 ${E.name}` : 'No object'));
    if (!E) {
      list.append(mk('p', 'hint', 'Make one in the top bar: 📦 Objects ▾ › + New object…'));
      return;
    }
    list.append(mk('p', 'hint', `${categoryOf(E)}${E.design?.imported ? ` · ${E.design.imported}, worked on here` : ''}${E.tags.length ? ` · ${E.tags.join(', ')}` : ''}`));
    if (D.loading) list.append(mk('p', 'hint', 'Reading its mesh…'));
    if (D.mesh) {
      const B = meshBounds(D.mesh);
      list.append(mk('p', 'hint', `${B.size.map((v) => v.toFixed(2)).join(' × ')} m · ${triangleCount(D.mesh).toLocaleString()} faces · ${vertexCount(D.mesh).toLocaleString()} vertices`));
      list.append(mk('h4', null, 'Regions'));
      const box = mk('div', 'list');
      box.dataset.id = 'objRegions';
      D.mesh.regions.forEach((r, k) => {
        const b = mk('button', k === brush.region ? 'on' : '', `${k === brush.region ? '★ ' : ''}${r.name} (${r.material})`);
        b.type = 'button';
        b.dataset.region = String(k);
        b.title = 'The region painted (Materials › Paint)';
        b.addEventListener('click', () => {
          brush.region = k;
          draw();
        });
        box.append(b);
      });
      list.append(box);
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
    r.append(btn('Import its files again…', () => section('io'), 'Import/Export: its 3D files', '', 'objNeedImport'), btn('Start from a box', () => (setMesh(startMesh('box'), { what: 'start' }), touch(), draw()), 'A box in its place, to shape', '', 'objNeedStart'));
    to.append(r);
    return false;
  };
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
    if (label) say(label);
    touch();
    draw();
    o.onTool?.('edit');
  }
  /** Start: from nothing (a shape), a 3D file, an object of the library; a new object, or this one again. */
  function drawStart(to) {
    to.append(mk('div', 'lab', D.entry ? 'Start from' : 'Start a new object from'));
    const r = mk('div', 'row');
    r.append(filePick('⤒ A 3D file…', FILE_ACCEPT, true, (F) => importFiles(F), 'objStartFile', 'A new object from glTF / GLB, OBJ, FBX, STL, PLY'), btn('A photo, a point cloud…', () => section('io'), 'Import/Export: a photo to a 3D model (TRELLIS.2), a point cloud meshed', '', 'objStartPhoto'));
    to.append(r);
    // (an object of the library: opened, to change or to combine with)
    const lib = mk('select');
    lib.dataset.id = 'objStartLibrary';
    lib.add(new Option('An object of the library…', ''));
    store
      .list()
      .then((all) => {
        for (const e of all.sort((a, b) => a.name.localeCompare(b.name))) lib.add(new Option(e.name, e.id, false, e.id === D.entry?.id));
      })
      .catch(() => {});
    lib.addEventListener('change', () => lib.value && open(lib.value).then(() => section('shape')));
    to.append(field('Open', lib));
    if (!D.entry) {
      // (nothing: a new object of a shape)
      const g = mk('div', 'grid');
      for (const k of PRIMITIVE_KEYS) g.append(btn(PRIMITIVES[k], () => create({ from: k }), `A new object: a ${PRIMITIVES[k].toLowerCase()}`, '', `objNew-${k}`));
      g.append(btn('Voxel block', () => create({ from: 'voxels' }), 'A new object: a block of voxels to carve and sculpt', '', 'objNew-voxels'));
      to.append(mk('div', 'lab', 'Nothing: a shape'), g);
    }
  }
  /** The Model tab's steps (start & combine, edit, sculpt): one row of them over the step shown. */
  function drawSteps(to) {
    const r = mk('div', 'row obj-steps');
    for (const [k, label, title] of MODEL_STEPS) r.append(btn(label, () => section(k), title, k === active ? 'on' : '', `objStep-${k}`));
    to.append(r);
  }
  function drawShape(to) {
    drawStart(to);
    if (!D.entry) return;
    if (!need(to)) return;
    // (a shape added to it, not in its place: a ghost to move, turn and size, then joined, cut away or intersected)
    to.append(mk('div', 'lab', 'Add a shape to it (moved into place, then joined)'));
    const g = mk('div', 'grid');
    for (const k of PRIMITIVE_KEYS.filter((k) => k !== 'plane')) g.append(btn(PRIMITIVES[k], () => addShape(k), `A ${PRIMITIVES[k].toLowerCase()} on it, to move into place (G, R, S; the fields below), then Apply`, '', `objAdd-${k}`));
    to.append(g);
    to.append(mk('div', 'lab', 'Combine: add, subtract, intersect another shape'));
    const tool = (what) => o.onTool?.(what);
    // (the button says the operation picked: it said "Apply: subtract" after Add was picked, PLAN3 FZ)
    to.append(field('Operation', select(Object.entries(BOOLEAN_OPS), boolT.op, (v) => ((boolT.op = v), draw(), tool('boolean')), 'objBoolOp')));
    // (a shape, or another object of the library: its mesh read, sized by its height)
    const shapeSel = select(PRIMITIVE_KEYS.filter((k) => k !== 'plane').map((k) => [k, PRIMITIVES[k]]), boolT.tool, (v) => useTool(v), 'objBoolTool');
    store
      .list()
      .then((all) => {
        for (const e of all.filter((e) => e.id !== D.entry?.id).sort((a, b) => a.name.localeCompare(b.name))) shapeSel.add(new Option(`📦 ${e.name}`, `obj:${e.id}`, false, boolT.tool === `obj:${e.id}`));
        shapeSel.value = boolT.tool;
      })
      .catch(() => {});
    to.append(field('Shape', shapeSel));
    to.append(field('Size (m)', num(boolT.size, 0.01, 50, 0.05, (v) => ((boolT.size = v), tool('boolean')), 'objBoolSize')));
    // (scaled on one axis by the gizmo: S then X, Y or Z; PLAN3 GE)
    if (boolT.scale) {
      const r = mk('div', 'row');
      r.append(mk('span', 'hint', `Its size: ${boolT.scale.map((k) => (k * boolT.size).toFixed(3)).join(' × ')} m`), btn('Even', () => ((boolT.scale = null), tool('boolean'), draw()), 'The same size on every axis again', '', 'objBoolEven'));
      to.append(r);
    }
    const at = mk('div', 'row');
    ['x', 'y', 'z'].forEach((a, k) => at.append(mk('span', null, a), num(+boolT.at[k].toFixed(3), -50, 50, 0.05, (v) => ((boolT.at[k] = v), tool('boolean')), `objBoolAt-${a}`)));
    to.append(field('Its middle at (m)', at));
    const rt = mk('div', 'row');
    ['x', 'y', 'z'].forEach((a, k) => rt.append(mk('span', null, a), num(+boolT.rot[k].toFixed(1), -360, 360, 5, (v) => ((boolT.rot[k] = v), tool('boolean')), `objBoolRot-${a}`)));
    to.append(field('Turned (°)', rt));
    to.append(check('Show it first: a ghost on the object that follows the mouse, the result live', boolT.preview, (v) => ((boolT.preview = v), tool('boolean')), 'objBoolPreview'));
    if (boolT.preview) {
      to.append(check('Turned to the surface under the mouse', boolT.align, (v) => ((boolT.align = v), tool('boolean')), 'objBoolAlign'));
      to.append(field('Snap its middle to (m, 0: off)', num(boolT.snap, 0, 5, 0.05, (v) => ((boolT.snap = v), tool('boolean')), 'objBoolSnap')));
      to.append(mk('p', 'hint', 'On the object: the ghost follows the mouse (green adds, red cuts, yellow keeps the overlap); click or Enter applies it. G moves it, R turns it, S sizes it with the gizmo (X, Y, Z: one axis), the mouse then free to look; Esc stops.'));
    }
    to.append(btn(`Apply: ${BOOLEAN_OPS[boolT.op].split(' (')[0].toLowerCase()}`, () => applyBoolean(), 'One step of the undo', 'big', 'objBoolApply'));
    to.append(mk('div', 'lab', 'Faces'));
    to.append(btn('Subdivide all (finer faces to sculpt)', () => subdivideAll(), 'Every edge longer than ¾ of the average split', '', 'objSubdivide'));
    to.append(mk('div', 'lab', 'Sharp edges'));
    to.append(slider('Crease angle (°)', creaseOf(D.entry), 0, 180, 1, (v) => setCrease(v), 'objCrease'));
    to.append(mk('p', 'hint', 'Edges whose faces turn more than this are drawn sharp (a box’s, a cut’s), here, in the world and in the GLB and OBJ written; 180: smooth everywhere. The sculpt works on the welded surface.'));
    to.append(mk('div', 'lab', 'Size'));
    const B = meshBounds(D.mesh);
    to.append(field('Height (m)', num(+B.size[1].toFixed(3), 0.01, 500, 0.05, (h) => scaleTo(h, B), 'objHeight')));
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
  function scaleTo(h, B) {
    const k = h / Math.max(1e-6, B.size[1]);
    const m = cloneMesh(D.mesh);
    transformMesh(m, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
    setMesh(m, { what: 'scale' });
    touch();
    draw();
  }
  /* ---------------- the edit mode ---------------- */
  function drawEdit(to) {
    if (!need(to)) return;
    const S = edit.sel;
    to.append(mk('div', 'lab', 'Pick (click on the object; Shift adds; drag a box; Alt+click a loop)'));
    const g = mk('div', 'row');
    for (const [k, l] of Object.entries(EDIT_MODES)) g.append(btn(l, () => setEditMode(k), `${l} (${{ vert: 1, edge: 2, face: 3 }[k]})`, S.mode === k ? 'on' : '', `objEditMode-${k}`));
    to.append(g);
    const info = mk('p', 'hint', `${selCount(S)} ${EDIT_MODES[S.mode].toLowerCase()} picked`);
    info.dataset.id = 'objEditCount';
    to.append(info);
    const r = mk('div', 'row');
    r.append(btn('All', () => editOp('all'), 'Everything (A)', '', 'objEditAll'), btn('None', () => editOp('none'), 'Nothing (Alt+A)', '', 'objEditNone'), btn('Linked', () => editOp('linked'), 'Every face joined to those picked (L)', '', 'objEditLinked'));
    to.append(r);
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
    to.append(mk('div', 'lab', 'The whole object'));
    const mv = mk('div', 'row');
    ['x', 'y', 'z'].forEach((a, k) => mv.append(mk('span', null, a), num(edit.move[k], -100, 100, 0.05, (v) => (edit.move[k] = v), `objEditMove-${a}`)));
    to.append(field('Move by (m)', mv));
    to.append(field('Turn about y (°)', num(edit.turn, -360, 360, 5, (v) => (edit.turn = v), 'objEditTurn')));
    to.append(field('Scale by', num(edit.scale, 0.01, 100, 0.05, (v) => (edit.scale = v), 'objEditScale')));
    to.append(btn('Apply to the whole object', () => editOp('whole'), 'Moved, then turned and scaled about its origin', '', 'objEditWhole'));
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
    return E ? JSON.parse(JSON.stringify({ wind: E.wind, kind: E.kind, rig: E.rig, parts: E.parts })) : null;
  }
  async function putSettings(S) {
    const E = await store.get(D.entry.id);
    if (!E) return;
    const next = { ...E, parts: S.parts ?? E.parts };
    for (const k of ['wind', 'kind', 'rig']) {
      if (S[k] === undefined) delete next[k];
      else next[k] = S[k];
    }
    D.entry = await store.save(normalizeEntry(next));
    o.onSaved?.(D.entry);
    draw();
  }
  /** The latest step is its settings' (not its mesh's): → that step, or null. */
  function settingsStep(from, meshStack) {
    const e = from.at(-1), m = meshStack?.at(-1);
    return e && e.id === D.entry?.id && (!m || e.seq > (m.seq ?? 0)) ? e : null;
  }
  function undo() {
    const e = settingsStep(entryUndo, D.sculpt?.undoStack);
    if (e) {
      entryUndo.pop();
      entryRedo.push(e);
      say(`Undone: ${e.what.toLowerCase()}.`);
      return void putSettings(e.before);
    }
    if (D.sculpt?.undo()) {
      D.mesh = D.sculpt.mesh;
      o.onMesh?.(D, 'undo');
      touch();
      draw();
    }
  }
  function redo() {
    const e = settingsStep(entryRedo, D.sculpt?.redoStack);
    if (e) {
      entryRedo.pop();
      entryUndo.push(e);
      say(`Redone: ${e.what.toLowerCase()}.`);
      return void putSettings(e.after);
    }
    if (D.sculpt?.redo()) {
      D.mesh = D.sculpt.mesh;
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
    to.append(btn('+ Region', () => (D.mesh.regions.push(defaultRegion(D.mesh.regions.length)), (brush.region = D.mesh.regions.length - 1), touch(), draw()), 'A new region to paint on', '', 'objRegAdd'));
    to.append(mk('div', 'lab', 'Paint'));
    to.append(btn(brush.kind === 'paint' ? '🖌 Painting: drag on the object' : '🖌 Paint the ★ region', () => ((brush.kind = 'paint'), draw()), 'Its faces under the brush become the region picked', brush.kind === 'paint' ? 'on' : '', 'objPaint'));
    to.append(slider('Radius (m)', brush.radius, 0.005, 1, 0.005, (v) => (brush.radius = v), 'objPaintRadius'));
    to.append(btn('Fill all with the ★ region', () => fillRegion(), '', '', 'objFill'));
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
    to.append(mk('div', 'lab', 'What holds it in the world'));
    to.append(field('Collision', select(Object.entries(COLLISION_MODES), E.collision.mode, (v) => saveMeta({ collision: { ...E.collision, mode: v } }), 'objCollision')));
    to.append(field('Voxel size (m)', num(E.collision.cell, 0.005, 1, 0.005, (v) => saveMeta({ collision: { ...E.collision, cell: v } }), 'objCell')));
    to.append(field('Weight (kg, 0: solid)', num(E.kg ?? 0, 0, 1e6, 0.5, (v) => saveMeta({ kg: v > 0 ? v : null }), 'objKg')));
    if (E.shape) to.append(mk('p', 'hint', `Its shape: ${E.shape.n.join(' × ')} cells of ${E.shape.cell.toFixed(3)} m, ${E.shape.count} filled; ${E.shape.size.map((v) => v.toFixed(2)).join(' × ')} m. Each region’s sim material in Materials.`));
    drawMotion(to, E);
  }
  /**
   * Its parts (its regions: faces picked in Edit, painted in Materials) and what each is physically
   * (objects/partPhysics.js): its role, how the wind moves it, its stiffness, what a hit there does.
   * Each change one step of the undo, saved with its regions.
   */
  function drawParts(to, kind) {
    to.append(mk('div', 'lab', 'Its parts (each a region: its faces picked in Edit, painted in Materials)'));
    if (!need(to)) return;
    const m = D.mesh;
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
      // (a new role: its defaults, not the old role's)
      const base = patch.role !== undefined ? { role: patch.role } : { ...(r.phys ?? {}) };
      const P = normalizePhys({ ...base, ...(patch.role !== undefined ? {} : patch) });
      if (P) r.phys = P;
      else delete r.phys;
    }, `${m.regions[k].name}: ${patch.role !== undefined ? patch.role || 'no role' : Object.entries(patch).map(([a, b]) => `${a} ${b}`).join(', ')}.`);
    const faces = (k) => m.reg.reduce((n, r) => n + (r === k ? 1 : 0), 0);
    m.regions.forEach((r, k) => {
      const P = normalizePhys(r.phys) ?? { wind: 'none', stiffness: 1, hit: 'normal' };
      const box = mk('div', 'obj-part');
      box.dataset.part = String(k);
      const head = mk('div', 'row');
      const roleOpts = [['', '— its role —'], ...[...new Set([...roles, ...(P.role ? [P.role] : [])])].map((x) => [x, x])];
      head.append(mk('b', null, r.name), mk('span', 'hint', ` ${faces(k).toLocaleString()} faces `), select(roleOpts, P.role ?? '', (v) => setPhys(k, { role: v || null }), `objPartRole-${k}`));
      box.append(head);
      const row = mk('div', 'row');
      row.append(
        select(Object.entries(WIND_RESPONSES), P.wind, (v) => setPhys(k, { wind: v }), `objPartWind-${k}`),
        mk('span', 'hint', 'stiff'),
        num(P.stiffness, 0, 1, 0.05, (v) => setPhys(k, { stiffness: v }), `objPartStiff-${k}`),
        select(Object.entries(HIT_KINDS), P.hit, (v) => setPhys(k, { hit: v }), `objPartHit-${k}`),
      );
      box.append(row);
      const fr = mk('div', 'row');
      fr.append(
        btn('Pick its faces', () => {
          edit.sel = emptySel('face');
          m.reg.forEach((q, t) => q === k && edit.sel.faces.add(t));
          section('edit');
          say(`${r.name}: its ${edit.sel.faces.size.toLocaleString()} faces picked (Edit).`);
        }, 'Its faces picked in Edit (to see, grow or change them)', '', `objPartPick-${k}`),
        btn('Picked faces → this part', () => assignPicked(k), 'The faces picked in Edit become this part', '', `objPartTake-${k}`),
      );
      box.append(fr);
      to.append(box);
    });
    const r2 = mk('div', 'row');
    r2.append(
      btn('+ A part of the picked faces', () => assignPicked(-1), 'A new part (region) of the faces picked in Edit: then give it its role', '', 'objPartNew'),
      btn('Guess roles from names', () => change(() => D.mesh.regions.forEach((r) => { const g = roleOfName(r.name); if (g && !r.phys?.role) r.phys = normalizePhys({ role: g }); }), 'Roles guessed from the parts’ names.'), 'leaves, trunk, glass, wheel… in their names', '', 'objPartGuess'),
    );
    to.append(r2);
    to.append(mk('p', 'hint', `Pick faces in Edit (a click, a box; L its linked piece), then give them to a part here. A role sets its forces (${roles.slice(0, 3).map((x) => `${x}: ${WIND_RESPONSES[ROLE_DEFAULTS[x]?.wind ?? 'none'].toLowerCase()}`).join('; ')}); change them after. The wind: the world’s weather. A hit's kind is kept with it for the simulation.`));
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
  /** How it moves (objects/motionEdit.js): rigged as a four-legged animal, or swaying in the wind. */
  function drawMotion(to, E) {
    to.append(mk('div', 'lab', 'What it is'));
    const kind = E.kind ?? (E.rig ? 'creature' : 'thing');
    to.append(field('It is', select(Object.entries(OBJECT_KINDS).map(([k, v]) => [k, v.label]), kind, (v) => saveMeta({ kind: v }).then(draw), 'objKind')));
    // a creature: its skeleton mapped first (its clips, IK, the rest in the Rig); else its parts and the forces on them
    if (kind !== 'creature') drawParts(to, kind);
    to.append(mk('div', 'lab', kind === 'creature' ? 'Its skeleton (map it first: then its clips and IK in the Rig)' : 'How it moves'));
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
    // a skeleton (objects/rigFit.js): placed, an animal with it as its body (render/fittedBeast.js)
    if (E.rig && E.rig.kind !== 'quadruped') {
      // (an octopus, its arms in chains; a ship's moving parts on pivots: objects/rigFit.js; moved in the Rig)
      to.append(mk('p', 'hint', `${describeRig(E.rig)}. In the Rig (🦴 Rig › Open… › Rigged objects): its moves (${Object.keys(RIG_CLIPS[E.rig.kind] ?? {}).join(', ')}), its bones and its 🦴 Keys${E.rig.kind === 'octopus' ? ' (each arm dragged by its tip)' : ''}. Placed in a world it stands as it is.`));
      const r = mk('div', 'row');
      if (E.rig.kind === 'octopus') r.append(btn('Fit again', () => run('Fitting its skeleton', (M) => M.rigObject(store, E.id, { kind: 'octopus' })), 'Its arms found and fitted again', '', 'objRigFit'));
      r.append(btn('Unrig', () => run('Taking its rig off', (M) => M.unrigObject(store, E.id)), 'A still object again', '', 'objUnrig'));
      to.append(r);
    } else if (E.rig) {
      to.append(mk('p', 'hint', `Rigged as a four-legged animal: its head towards ${E.rig.forward}, ${E.rig.height.toFixed(2)} m high, ${E.rig.length.toFixed(2)} m long; it moves as a ${E.rig.like} does (walk, trot, canter, gallop, graze, lie down). Placed, it is an animal with this as its body.`));
      const r = mk('div', 'row');
      r.append(btn('Fit again', () => run('Fitting its skeleton', (M) => M.rigObject(store, E.id, { forward: rigOpt.forward || undefined, height: rigOpt.height || undefined })), 'Its skeleton fitted to its mesh again', '', 'objRigFit'), btn('Unrig', () => run('Taking its rig off', (M) => M.unrigObject(store, E.id)), 'A still object again', '', 'objUnrig'));
      to.append(r);
    } else {
      to.append(btn('🐪 Rig as a four-legged animal', () => run('Fitting its skeleton', (M) => M.rigObject(store, E.id, { forward: rigOpt.forward || undefined, height: rigOpt.height || undefined })), 'A skeleton fitted to it (legs, neck, head, tail) as the horse’s: placed, it walks, trots, grazes', 'big', 'objRig'));
      to.append(btn('🐙 Rig as an octopus (its arms in chains)', () => run('Fitting its skeleton', (M) => M.rigObject(store, E.id, { kind: 'octopus', forward: rigOpt.forward || undefined, height: rigOpt.height || undefined })), 'A head, a mantle and each arm a chain of bones, found from its mesh lying with its arms spread round it: in the Rig it idles, swims, grabs, strikes, its arms dragged by their tips', '', 'objRigOcto'));
    }
    to.append(field('Its head towards', select([['', 'found (the end that stands higher)'], ['+x', '+x'], ['-x', '−x'], ['+z', '+z'], ['-z', '−z']], rigOpt.forward, (v) => (rigOpt.forward = v), 'objRigForward')));
    to.append(field('As an animal, high (m; 0: as it is)', num(rigOpt.height, 0, 20, 0.1, (v) => (rigOpt.height = v), 'objRigHeight')));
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
  function drawIo(to) {
    to.append(mk('div', 'lab', 'Import'));
    to.append(filePick('⤒ 3D files…', FILE_ACCEPT, true, (F) => importFiles(F), 'objImport', 'glTF / GLB (with its .bin, textures), OBJ (with its .mtl), FBX, STL, PLY; photogrammetry meshes (Meshroom, RealityCapture, Polycam) too'));
    to.append(mk('div', 'sub', 'A point cloud or scan, meshed here (normals, a signed distance, marching cubes; at most 2 M points)'));
    to.append(field('Detail (cells)', num(cloudO.res, 32, 192, 8, (v) => (cloudO.res = v), 'objCloudRes')));
    to.append(filePick('⤒ Point cloud…', CLOUD_ACCEPT, false, (F) => importCloud(F[0]), 'objCloud', 'PLY (points), XYZ / TXT (x y z [r g b] [nx ny nz]), LAS (uncompressed)'));
    to.append(mk('div', 'sub', 'A photo to 3D (nothing leaves this machine)'));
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
      const srv = mk('input');
      srv.type = 'text';
      srv.value = photo.server;
      srv.dataset.id = 'objGenServer';
      srv.addEventListener('change', () => (photo.server = srv.value.trim() || 'http://127.0.0.1:8080'));
      to.append(field('Model server', srv));
      to.append(mk('p', 'hint', 'TRELLIS.2 (MIT) by trellis.cpp on this machine’s GPU: start it with npm run trellis. One photo of one object; a textured mesh comes back and is imported here. Its image encoder (DINOv3) has Meta’s own licence: check it before a model ships.'));
    } else {
      to.append(slider('Background tolerance', photo.tol, 0.02, 0.6, 0.01, (v) => (photo.tol = v), 'objPhotoTol'));
      to.append(mk('p', 'hint', photo.bg ? `Background: rgb(${photo.bg.map(Math.round).join(', ')}) (picked)` : 'Background: the colour round its border (click the photo below to pick it)'));
    }
    to.append(filePick('⤒ Photo…', '.jpg,.jpeg,.png,.webp', false, (F) => loadPhoto(F[0]), 'objPhoto'));
    if (photo.preview) to.append(photo.preview);
    if (photo.img && !photo.busy) to.append(btn(`Make it: ${PHOTO_MODES[photo.mode].toLowerCase()}`, () => (full ? makeModelFromPhoto() : makeFromPhoto()), '', 'big', 'objPhotoGo'));
    if (photo.busy) to.append(btn('■ Stop', () => photo.busy.abort(), 'Stop waiting for the model (the server finishes the job it is on)', '', 'objGenStop'));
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
    await modelFromPhoto(photo.file, { matte: photo.matte, bg: photo.bg, tol: photo.tol, res: photo.res, server: photo.server }).catch(() => {});
  }
  /**
   * file (an image) → a new object: cut out here, made by the local TRELLIS.2 server, imported as its GLB.
   * o: { matte, bg, tol, res, server, name }. → { entry, how, seconds } (throws; the panel says it too).
   */
  async function modelFromPhoto(file, { matte = 'auto', bg = null, tol = 0.2, res = 512, server = photo.server, name = null } = {}) {
    if (photo.busy) throw new Error('A model is being made already (📦 Objects › Import/Export: Stop).');
    const G = await import('./generate.js');
    const P = await import('./photo.js');
    const ctl = (photo.busy = new AbortController());
    draw();
    try {
      const ready = await G.serverReady(server);
      if (ready !== true) throw new Error(ready);
      // (finer than the preview: the server takes 518 px and more)
      const img = await P.imagePixels(file, 1024);
      say('Taking the background off…');
      const { pixels, how } = await G.cutout(img, { matte, bg, tol, onProgress: (f, what) => say(`${what} ${Math.round(f * 100)} %`) });
      const png = await G.pixelsToPng(pixels);
      // (given to TRELLIS on white, its own threshold cutting it out: a soft matte edge made a camel a flat card)
      const white = await G.pixelsToPng(G.onWhite(pixels));
      const t0 = Date.now();
      const glb = await G.generateModel(white, { base: server, resolution: res, bgRemoval: 'threshold', signal: ctl.signal, onProgress: (t) => say(t) });
      name ??= (file.name ?? 'photo').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const entry = await importFiles([new File([glb], `${name}.glb`, { type: 'model/gltf-binary' })], { throws: true });
      const seconds = Math.round((Date.now() - t0) / 1000);
      say(`Made from ${file.name ?? 'the picture'} (background: ${how}) in ${seconds} s by TRELLIS.2.`);
      return { entry, how, seconds, cutout: png };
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
  function drawPlace(to) {
    if (!D.entry) return void need(to);
    to.append(btn(`+ Place: ${D.entry.name}`, async () => (D.dirty && (await save()), o.place?.(D.entry)), 'In Edit world, where the view looks (an imported object of its library id)', 'big', 'objPlace'));
    to.append(mk('p', 'hint', 'Placed, it is an `imported` object of its library id (models/imported.js): voxels of its regions’ materials under its mesh; it burns, breaks and conducts as they do. A saved scene keeps its id and, when small, a copy of its shape: where the library does not have it, the copy stands in (else a magenta cube named after it).'));
    to.append(mk('div', 'lab', 'Used elsewhere'));
    to.append(mk('p', 'hint', 'Edit world: + Add › From 📦 Objects. The Rig: Gear & loadout › Props from 📦 Objects. The Story: a choice’s condition “An object (📦 Objects): there, burning, destroyed”.'));
  }

  function section(k) {
    active = OBJECT_SECTIONS.some((s) => s[0] === k) ? k : 'shape';
    const MAT_BRUSHES = ['paint', 'layer', 'layerErase', 'decal'];
    if (active !== 'sculpt' && active !== 'materials' && MAT_BRUSHES.includes(brush.kind)) brush.kind = 'pull';
    if (active === 'materials' && !MAT_BRUSHES.includes(brush.kind)) brush.kind = 'paint';
    if (active === 'sculpt' && MAT_BRUSHES.includes(brush.kind)) brush.kind = 'pull';
    draw();
    o.onSection?.(active);
  }
  function draw() {
    for (const b of Object.values(tabBtns)) b.classList.toggle('on', b._keys.includes(active));
    if (STEP_KEYS.includes(active)) lastStep = active;
    props.replaceChildren();
    const panel = mk('div', 'panel');
    panel.dataset.section = active;
    if (STEP_KEYS.includes(active)) drawSteps(panel);
    ({ shape: drawShape, edit: drawEdit, sculpt: drawSculpt, materials: drawMaterials, uv: drawUv, physics: drawPhysics, io: drawIo, place: drawPlace })[active](panel);
    props.append(panel);
    drawList();
  }

  draw();
  const ready = o.objectId ? open(o.objectId) : Promise.resolve(D);
  return {
    el: { list, props, tabs },
    ready,
    brush,
    boolean: boolT,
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
    store,
    photo,
    select: open,
    section,
    create,
    active: () => active,
    doc: () => D,
    crease: () => creaseOf(D.entry),
    setCrease,
    touch,
    undo,
    redo,
    applyBoolean,
    exportAs,
    exportRigged,
    importFiles,
    importCloud,
    modelFromPhoto,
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
  const S = { name: '', from: 'sphere' };
  const FROM = [...PRIMITIVE_KEYS.map((k) => [k, `A ${PRIMITIVES[k].toLowerCase()}`]), ['voxels', 'A voxel block (8 × 8 × 8)'], ['import', 'A 3D file (glTF, OBJ, FBX, STL, PLY)'], ['cloud', 'A scan or point cloud'], ['photo', 'A photo (a relief, or its silhouette)']];
  return openOverlay({
    title: 'New object',
    subtitle: 'Its name and what it starts from (then shaped in 📦 Objects: sculpt, booleans, materials, physics)',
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
      f('1. Name', t);
      f('2. Start from', select(FROM, S.from, (v) => (S.from = v), 'noFrom'));
      const go = mk('button', 'ov-btn main', 'Create');
      go.dataset.id = 'noCreate';
      go.addEventListener('click', () => {
        close();
        onCreate?.({ name: S.name.trim(), from: S.from });
      });
      body.append(go);
    },
  });
}

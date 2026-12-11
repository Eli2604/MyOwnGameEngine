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
 *                  primitive, placed and sized); subdivide; its size
 *   Sculpt         the body's brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab), the
 *                  mask, symmetry, radius, strength, falloff; undo, redo; split where stretched
 *   Materials      its regions (name, colour, sim material: what burns, breaks, conducts); paint one on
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
import { PRIMITIVES, PRIMITIVE_KEYS, meshBounds, triangleCount, vertexCount, transformMesh, defaultRegion, primitive, splitLongEdges, meanEdge, cloneMesh } from './design.js';
import { MeshSculpt, OBJECT_BRUSHES, FALLOFFS } from './sculptMesh.js';
import { booleanMesh, booleanAsync, CSG_WORKER, BOOLEAN_OPS } from './csg.js';
import { writeGlb, writeObj, writeStl } from './glb.js';
import { saveDesign, loadDesign, startMesh, isDesigned, categoryOf, uniqueName, creaseOf } from './library.js';
import { PART_MATERIALS, COLLISION_MODES, normalizeEntry } from '../models/modelLibrary.js';
import { openOverlay } from '../ui/overlay.js';
import { mk, slider as rangeRow } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';

/** The sections, in the bar's order. */
export const OBJECT_SECTIONS = [
  ['shape', 'Shape', 'Start from a primitive or a voxel block; add, subtract or intersect another; subdivide; its size'],
  ['sculpt', 'Sculpt', 'The body’s brushes on it: push, pull, smooth, inflate, pinch, flatten, crease, grab; mask, symmetry; undo'],
  ['materials', 'Materials', 'Its regions: each a colour and a sim material (what burns, breaks, conducts); paint them on'],
  ['physics', 'Physics', 'What holds it in the world (a box, its hull, voxels), its weight, tags and name'],
  ['io', 'Import/Export', '3D files (glTF, OBJ, FBX, STL, PLY), scans and point clouds, a photo to 3D; export as GLB, OBJ or STL'],
  ['place', 'Place', 'Into the scene (Edit world), where the view looks'],
];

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
export const PHOTO_MODES = { relief: 'A relief panel (its depth)', slab: 'A relief slab, closed with a back', extrude: 'Its silhouette, extruded', lathe: 'Its silhouette, lathed (a vase, a bottle)' };

export function mountObjectsPanel(root, o = {}) {
  const store = o.store;
  let D = { entry: null, mesh: null, sculpt: null, loading: false };
  let active = 'shape';
  let saveT = null;
  let saving = null;
  const status = { text: '' };
  const brush = { kind: 'pull', radius: 0.08, strength: 0.5, falloff: 'smooth', mirror: true, region: 0 };
  const boolT = { op: 'subtract', tool: 'sphere', size: 0.6, at: [0.35, 0.35, 0.35] };
  const photo = { mode: 'relief', useModel: true, size: 1, depth: 0.12, tol: 0.2, bg: null, img: null, file: null };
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
  for (const [k, label, title] of OBJECT_SECTIONS) {
    const b = btn(label, () => section(k), title, 'tool', `objTab-${k}`);
    b.dataset.section = k;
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
      const L = await loadDesign(store, id).catch((e) => (console.warn('objects', e), null));
      if (D.entry !== E) return D;
      D.loading = false;
      if (L) setMesh(L.mesh, { undoable: false });
      else say('Its files are not in this browser: import them again (Import/Export).');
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
    saving = saveDesign(store, doc.mesh, { entry: doc.entry, design: layers ? { ...design, layers } : design, thumb: o.thumb })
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
  const need = (to) => {
    if (D.mesh) return true;
    to.append(mk('p', 'hint', D.entry ? (D.loading ? 'Reading its mesh…' : 'Its mesh is not in this browser.') : 'No object picked: 📦 Objects ▾ in the top bar.'));
    return false;
  };
  function drawShape(to) {
    if (!D.entry) return void need(to);
    to.append(mk('div', 'lab', 'Start again from'));
    const g = mk('div', 'grid');
    for (const k of PRIMITIVE_KEYS)
      g.append(btn(PRIMITIVES[k], () => (setMesh(startMesh(k), { what: 'start' }), touch(), draw()), `A new ${PRIMITIVES[k].toLowerCase()} in its place (undo brings it back)`, '', `objStart-${k}`));
    g.append(btn('Voxel block', () => (setMesh(startMesh('voxels', { n: boolT.n ?? 8 }), { what: 'start' }), touch(), draw()), 'A block of 8 × 8 × 8 voxels to carve and sculpt', '', 'objStart-voxels'));
    to.append(g);
    if (!need(to)) return;
    to.append(mk('div', 'lab', 'Booleans: another shape'));
    to.append(field('Operation', select(Object.entries(BOOLEAN_OPS), boolT.op, (v) => (boolT.op = v), 'objBoolOp')));
    to.append(field('Shape', select(PRIMITIVE_KEYS.filter((k) => k !== 'plane').map((k) => [k, PRIMITIVES[k]]), boolT.tool, (v) => (boolT.tool = v), 'objBoolTool')));
    to.append(field('Size (m)', num(boolT.size, 0.01, 50, 0.05, (v) => (boolT.size = v), 'objBoolSize')));
    const at = mk('div', 'row');
    ['x', 'y', 'z'].forEach((a, k) => at.append(mk('span', null, a), num(boolT.at[k], -50, 50, 0.05, (v) => (boolT.at[k] = v), `objBoolAt-${a}`)));
    to.append(field('Its middle at (m)', at));
    to.append(btn(`Apply: ${BOOLEAN_OPS[boolT.op].split(' (')[0].toLowerCase()}`, () => applyBoolean(), 'Made at once (undo takes it back)', 'big', 'objBoolApply'));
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
  async function applyBoolean() {
    if (boolBusy) return say('A boolean is under way…');
    const T = primitive(boolT.tool, { size: boolT.size, detail: 0.5 });
    T.regions = [{ ...defaultRegion(D.mesh.regions.length), name: boolT.op === 'subtract' ? 'Cut' : PRIMITIVES[boolT.tool] }];
    transformMesh(T, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, boolT.at[0], boolT.at[1], boolT.at[2], 1]);
    const t0 = Date.now();
    const doc = D, src = D.mesh, mark = D.sculpt.undoStack[D.sculpt.undoStack.length - 1];
    const label = BOOLEAN_OPS[boolT.op].split(' (')[0];
    let R;
    if (CSG_WORKER.on) {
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
    say(`${label}: done in ${Date.now() - t0} ms.`);
    touch();
    draw();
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
  function undo() {
    if (D.sculpt?.undo()) {
      D.mesh = D.sculpt.mesh;
      o.onMesh?.(D, 'undo');
      touch();
      draw();
    }
  }
  function redo() {
    if (D.sculpt?.redo()) {
      D.mesh = D.sculpt.mesh;
      o.onMesh?.(D, 'undo');
      touch();
      draw();
    }
  }
  function drawMaterials(to) {
    if (!need(to)) return;
    to.append(mk('div', 'lab', 'Regions'));
    D.mesh.regions.forEach((r, k) => {
      const row = mk('div', 'row');
      row.dataset.regionRow = String(k);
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
      row.append(btn(k === brush.region ? '★' : '☆', () => ((brush.region = k), draw()), 'Paint this region', '', `objRegPick-${k}`), nm, col, select(PART_MATERIALS.map((m) => [m, m]), r.material, (v) => ((r.material = v), touch(), drawList()), `objRegMat-${k}`));
      to.append(row);
    });
    to.append(btn('+ Region', () => (D.mesh.regions.push(defaultRegion(D.mesh.regions.length)), (brush.region = D.mesh.regions.length - 1), touch(), draw()), 'A new region to paint on', '', 'objRegAdd'));
    to.append(mk('div', 'lab', 'Paint'));
    to.append(btn(brush.kind === 'paint' ? '🖌 Painting: drag on the object' : '🖌 Paint the ★ region', () => ((brush.kind = 'paint'), draw()), 'Its faces under the brush become the region picked', brush.kind === 'paint' ? 'on' : '', 'objPaint'));
    to.append(slider('Radius (m)', brush.radius, 0.005, 1, 0.005, (v) => (brush.radius = v), 'objPaintRadius'));
    to.append(btn('Fill all with the ★ region', () => fillRegion(), '', '', 'objFill'));
  }
  function fillRegion() {
    D.sculpt.begin();
    D.mesh.reg.fill(brush.region);
    D.sculpt.end();
    o.onMesh?.(D, 'regions');
    touch();
    draw();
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
  }
  function drawIo(to) {
    to.append(mk('div', 'lab', 'Import'));
    to.append(filePick('⤒ 3D files…', FILE_ACCEPT, true, (F) => importFiles(F), 'objImport', 'glTF / GLB (with its .bin, textures), OBJ (with its .mtl), FBX, STL, PLY; photogrammetry meshes (Meshroom, RealityCapture, Polycam) too'));
    to.append(mk('div', 'sub', 'A point cloud or scan, meshed here (normals, a signed distance, marching cubes; at most 2 M points)'));
    to.append(field('Detail (cells)', num(cloudO.res, 32, 192, 8, (v) => (cloudO.res = v), 'objCloudRes')));
    to.append(filePick('⤒ Point cloud…', CLOUD_ACCEPT, false, (F) => importCloud(F[0]), 'objCloud', 'PLY (points), XYZ / TXT (x y z [r g b] [nx ny nz]), LAS (uncompressed)'));
    to.append(mk('div', 'sub', 'A photo to 3D (nothing leaves this browser)'));
    to.append(field('Make', select(Object.entries(PHOTO_MODES), photo.mode, (v) => ((photo.mode = v), draw()), 'objPhotoMode')));
    const relief = photo.mode === 'relief' || photo.mode === 'slab';
    to.append(field(relief ? 'Width (m)' : 'Height (m)', num(photo.size, 0.05, 50, 0.05, (v) => (photo.size = v), 'objPhotoSize')));
    if (photo.mode !== 'lathe') to.append(field(relief ? 'Relief depth (m)' : 'Thickness (m)', num(photo.depth, 0.005, 5, 0.01, (v) => (photo.depth = v), 'objPhotoDepth')));
    if (relief) to.append(check('Depth by the model (Depth Anything V2 Small, run here; else by brightness)', photo.useModel, (v) => (photo.useModel = v), 'objPhotoModel'));
    else {
      to.append(slider('Background tolerance', photo.tol, 0.02, 0.6, 0.01, (v) => (photo.tol = v), 'objPhotoTol'));
      to.append(mk('p', 'hint', photo.bg ? `Background: rgb(${photo.bg.map(Math.round).join(', ')}) (picked)` : 'Background: the colour round its border (click the photo below to pick it)'));
    }
    to.append(filePick('⤒ Photo…', '.jpg,.jpeg,.png,.webp', false, (F) => loadPhoto(F[0]), 'objPhoto'));
    if (photo.preview) to.append(photo.preview);
    if (photo.img) to.append(btn(`Make it: ${PHOTO_MODES[photo.mode].toLowerCase()}`, () => makeFromPhoto(), '', 'big', 'objPhotoGo'));
    to.append(mk('div', 'lab', 'Export this object'));
    const ex = mk('div', 'row');
    ex.append(btn('GLB', () => exportAs('glb'), 'glTF binary (its regions as materials, its photo)', '', 'objExportGlb'), btn('OBJ', () => exportAs('obj'), 'Wavefront OBJ (and its .mtl)', '', 'objExportObj'), btn('STL', () => exportAs('stl'), 'STL (triangles: for printing)', '', 'objExportStl'));
    to.append(ex);
    if (D.entry && !isDesigned(D.entry)) to.append(btn('Its original files', () => exportOriginals(), 'The files it was imported from', '', 'objExportOrig'));
    to.append(mk('div', 'lab', 'The whole library'));
    const lb = mk('div', 'row');
    // (in the editor: its files, editor/libraryFileMenu.js, as the File menu's: PLAN3 FW)
    if (o.files) {
      if (D.entry) ex.append(btn('Object file', () => o.files.exportItems('object', D.entry.name), 'Its .object.json: its entry and files, to import in another browser', '', 'objExportItem'));
      lb.append(btn('Export all objects', () => o.files.exportItems('object', null), 'Every object as one .object.json', '', 'objLibExport'), btn('Import…', () => o.files.importPick('object'), 'An .object.json (or an older model library JSON)', '', 'objLibImport'));
    } else lb.append(btn('Export library (JSON)', () => exportLibrary(), '', '', 'objLibExport'), filePick('Import library…', '.json', false, (F) => importLibrary(F[0]), 'objLibImport'));
    to.append(lb);
  }
  async function importFiles(F) {
    say(`Reading ${F.map((f) => f.name).join(', ')}…`);
    try {
      const files = F.map((f) => ({ name: f.name, data: f }));
      const got = await store.importFiles(files, { thumb: o.thumb ? (r, e) => o.thumb(r, e, true) : null, fields: { tags: [] } });
      say(`Imported ${got.map((g) => g.entry.name).join(', ')}.`);
      await open(got[0].entry.id);
      o.onObject?.(got[0].entry);
    } catch (e) {
      if (/point cloud/.test(e.message)) return importCloud(F.find((f) => /\.ply$/i.test(f.name)));
      say(`Could not import: ${e.message}`);
    }
  }
  async function importCloud(file) {
    if (!file) return;
    say(`Meshing ${file.name}…`);
    try {
      const { meshCloud, cloudFromGeometry } = await import('./scan.js');
      const data = new Uint8Array(await (file.arrayBuffer ? file.arrayBuffer() : file.data));
      let src = { name: file.name, data };
      if (/\.ply$/i.test(file.name)) {
        const { parseModel } = await import('../models/meshTools.js');
        const r = await parseModel([{ name: file.name, data }]);
        if (!r.userData.pointCloud) return importFiles([file]);
        src = cloudFromGeometry(r.userData.pointCloud);
      }
      const { mesh, stats } = await meshCloud(src, { res: cloudO.res, onProgress: (f, what) => say(`Meshing ${file.name}: ${what} ${Math.round(f * 100)} %`) });
      await create({ name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), mesh, source: 'scan', design: { from: 'cloud', file: file.name, points: stats.points, cell: stats.cell } });
      say(`${file.name}: ${stats.points.toLocaleString()} points → ${stats.tris.toLocaleString()} faces.`);
    } catch (e) {
      say(`Could not mesh it: ${e.message}`);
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
  function exportAs(fmt) {
    if (!D.mesh || !D.entry) return;
    const base = D.entry.name.replace(/[^\w.-]+/g, '_') || 'object';
    const crease = creaseOf(D.entry);
    // (the file as it shows: a layered sculpt's base is kept only in its own .glb)
    const { base: _b, ...shown } = D.mesh;
    if (fmt === 'glb') o.download?.(`${base}.glb`, writeGlb(shown, { name: D.entry.name, crease }), 'model/gltf-binary');
    else if (fmt === 'stl') o.download?.(`${base}.stl`, writeStl(D.mesh, { name: D.entry.name }), 'model/stl');
    else {
      const { obj, mtl } = writeObj(D.mesh, { name: base, crease });
      o.download?.(`${base}.obj`, obj, 'text/plain');
      o.download?.(`${base}.mtl`, mtl, 'text/plain');
      if (D.mesh.texture?.data && D.mesh.uv) o.download?.(D.mesh.texture.name ?? 'photo.jpg', D.mesh.texture.data, D.mesh.texture.mime);
      // (an imported model's textures, kept: each region's map beside the .mtl naming it)
      const seen = new Set();
      for (const r of D.mesh.regions) if (r.map?.data && D.mesh.uv && !seen.has(r.map.name)) (seen.add(r.map.name), o.download?.(r.map.name ?? 'texture.png', r.map.data, r.map.mime));
    }
    say(`Exported ${D.entry.name} as ${fmt.toUpperCase()}.`);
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
    if (active !== 'sculpt' && active !== 'materials' && brush.kind === 'paint') brush.kind = 'pull';
    if (active === 'materials' && brush.kind !== 'paint') brush.kind = 'paint';
    if (active === 'sculpt' && brush.kind === 'paint') brush.kind = 'pull';
    draw();
    o.onSection?.(active);
  }
  function draw() {
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('on', k === active);
    props.replaceChildren();
    const panel = mk('div', 'panel');
    panel.dataset.section = active;
    ({ shape: drawShape, sculpt: drawSculpt, materials: drawMaterials, physics: drawPhysics, io: drawIo, place: drawPlace })[active](panel);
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
    importFiles,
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

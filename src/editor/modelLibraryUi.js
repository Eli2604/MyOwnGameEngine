/**
 * The model library and the object editor (PLAN2 L), overlays of Edit world (ui/overlay.js):
 *
 *   Model library   a grid of pictures: your imported models (glTF / GLB, OBJ: dropped on it or
 *                   picked) and the project's own models (their voxels, drawn when first shown);
 *                   search by name, tags and materials, a filter by source; Place puts one in the
 *                   world (an 'imported' object: library/models/imported.json, its params the library id);
 *                   the library out as one JSON file (the files inside) and back in; online sources
 *                   (FEAT-336: Poly Haven, ambientCG, Sketchfab, BlendKit, Blend Swap searched and
 *                   imported, Kenney and Quaternius pack zips dropped here: editor/onlineSourcesUi.js).
 *   Object editor   one imported model: a 3D preview to turn about; its scale (a factor, or its
 *                   real height in metres), which way is up and quarter turns, its pivot; what
 *                   holds it in the world (a box, its convex hull, or voxels of a chosen size: shown
 *                   over it); every part's material (guessed from its name and colour: what burns,
 *                   breaks, conducts); its weight, name and tags. Saved into the library.
 *
 * Pictures are rendered by the editor's one stage (render/stage.js: its studio's light, the world's
 * exposure and grade), queued one a frame, the whole object framed (editor/objectThumb.js), and kept with the entry (objects/modelStore.js:
 * IndexedDB). The object editor's preview is a view of the same stage.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { openOverlay } from '../ui/overlay.js';
import { modelStore } from '../objects/modelStore.js';
import { MODELS, defaultParams } from '../models/index.js';
import { insideFn } from '../models/voxelizer.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { matUnique } from '../render/materials.js';
import { searchLibrary, PART_MATERIALS, COLLISION_MODES, UP_AXES, normalizeEntry, shapeCells } from '../objects/modelLibrary.js';
import { meshParts, computeShape, placedModel, collectTriangles, MODEL_EXT, EXTRA_EXT } from '../models/meshTools.js';
import { importedParams } from '../models/importedObject.js';
import { el } from '../ui/dom.js';
import { editorStage } from '../render/stage.js';
import { thumbOptions } from './objectThumb.js';
import { fail, askConfirm } from '../ui/dialogs.js';
import { mountOnlineSources } from './onlineSourcesUi.js';

const ACCEPT = [...MODEL_EXT, ...EXTRA_EXT].map((x) => `.${x}`).join(',');
const matLabel = (m) => MATERIALS[MAT[m]]?.label ?? m;
const matColor = (m) => new THREE.Color(...(MATERIALS[MAT[m]]?.color ?? [0.6, 0.6, 0.6]));

/* ---------------- pictures ---------------- */

/**
 * An object's picture (a promise of a data URL), from a three-quarter view, on the panels' grey, the
 * whole object framed (FEAT-270: editor/objectThumb.js, the library's pictures' numbers; size: a square
 * of that many pixels, else theirs): the editor's stage's (render/stage.js thumb), queued one a frame,
 * lit as the world is. Saved with an object, it is the picture beside its files (scripts/devObjects.mjs).
 */
export function renderThumb(object, size = null) {
  return editorStage().thumb(object, thumbOptions({ size }));
}

/**
 * A project model as its voxels (models/index.js MODELS, its default parameters), coarse: about
 * 40 along its longest side, each its material's colour. null: no voxels (a character, a zone).
 */
export function voxelPreview(type) {
  const M = MODELS[type];
  if (!M?.build) return null;
  let built;
  let seed = 7;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  try {
    built = M.build(defaultParams(type), { h: 0.1, rng });
  } catch {
    return null;
  }
  const prims = (built?.prims ?? []).filter((q) => q && q.shape);
  if (!prims.length || prims.length > 4000) return null;
  const B = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const q of prims) {
    if (q.mode === 'carve') continue;
    try {
      const { bounds } = insideFn(q, 0.1);
      for (let k = 0; k < 3; k++) (B[0][k] = Math.min(B[0][k], bounds[0][k])), (B[1][k] = Math.max(B[1][k], bounds[1][k]));
    } catch {
      /* a shape it cannot say */
    }
  }
  if (!(B[0][0] < B[1][0])) return null;
  const h = Math.max(...[0, 1, 2].map((k) => B[1][k] - B[0][k])) / 40;
  const n = [0, 1, 2].map((k) => Math.ceil((B[1][k] - B[0][k]) / h) + 1);
  const cells = new Map();
  for (const q of prims) {
    let F;
    try {
      F = insideFn(q, h);
    } catch {
      continue;
    }
    const lo = [0, 1, 2].map((k) => Math.max(0, Math.floor((F.bounds[0][k] - B[0][k]) / h)));
    const hi = [0, 1, 2].map((k) => Math.min(n[k] - 1, Math.ceil((F.bounds[1][k] - B[0][k]) / h)));
    const col = q.color ?? MATERIALS[MAT[q.material]]?.color ?? [0.6, 0.6, 0.6];
    for (let z = lo[2]; z <= hi[2]; z++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let x = lo[0]; x <= hi[0]; x++) {
          if (q.fill != null && q.fill < 0.3) continue;
          if (!F.test(B[0][0] + (x + 0.5) * h, B[0][1] + (y + 0.5) * h, B[0][2] + (z + 0.5) * h)) continue;
          const key = x + n[0] * (y + n[1] * z);
          if (q.mode === 'carve') cells.delete(key);
          else if (q.mode !== 'fill' || !cells.has(key)) cells.set(key, col);
        }
    if (cells.size > 80000) break;
  }
  if (!cells.size) return null;
  // (only what shows: a cell with an empty neighbour)
  const shown = [...cells].filter(([k]) => {
    const x = k % n[0], y = Math.floor(k / n[0]) % n[1], z = Math.floor(k / (n[0] * n[1]));
    return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => {
      const X = x + a, Y = y + b, Z = z + c;
      return X < 0 || Y < 0 || Z < 0 || X >= n[0] || Y >= n[1] || Z >= n[2] || !cells.has(X + n[0] * (Y + n[1] * Z));
    });
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(h, h, h), matUnique('plasticMatte', { color: 0xffffff, rough: 0.85, vary: 0, rain: 0, settle: 0 }), shown.length);
  const m4 = new THREE.Matrix4();
  const c = new THREE.Color();
  shown.forEach(([k, col], i) => {
    const x = k % n[0], y = Math.floor(k / n[0]) % n[1], z = Math.floor(k / (n[0] * n[1]));
    mesh.setMatrixAt(i, m4.makeTranslation(B[0][0] + (x + 0.5) * h, B[0][1] + (y + 0.5) * h, B[0][2] + (z + 0.5) * h));
    mesh.setColorAt(i, c.setRGB(col[0], col[1], col[2], THREE.SRGBColorSpace));
  });
  return mesh;
}

/** The project's models as library entries (source 'project'): placed as themselves. */
export function projectEntries(groups = []) {
  const groupOf = new Map();
  for (const [g, keys] of groups) for (const k of keys) if (!groupOf.has(k)) groupOf.set(k, g);
  return Object.entries(MODELS)
    .filter(([k]) => k !== 'imported')
    .map(([k, M]) => ({ id: `project:${k}`, type: k, name: M.label.replace(/ \(.*\)$/, ''), tags: [k.toLowerCase(), ...(groupOf.get(k) ?? 'other').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2)], source: 'project', about: M.about ?? M.label }));
}

/* ---------------- the library ---------------- */

/**
 * The library overlay. onPlace(type, params): put one in the world ('imported', { id } for a model
 * of yours; a project model's own type). groups: the palette's groups (tags for project models).
 */
export function openModelLibrary({ onPlace, groups = [], onOpenObjects = null } = {}) {
  const S = modelStore();
  const st = { q: '', source: 'all', mine: [], project: projectEntries(groups), status: '' };
  let alive = true;
  let grid, status, online = null;
  const queue = [];
  const ov = openOverlay({
    title: 'Model library',
    subtitle: 'Your 3D files (glTF, GLB, OBJ, FBX, STL, PLY) and the project’s models: drop files here to import them',
    wide: true,
    onClose: () => (alive = false),
    mount(body) {
      body.classList.add('ml-body');
      const search = el('input', { type: 'search', class: 'ml-search', placeholder: 'Search by name, tag or material…', oninput: (e) => ((st.q = e.target.value), draw()) });
      const source = el(
        'select',
        { class: 'ml-source', onchange: (e) => ((st.source = e.target.value), draw()) },
        el('option', { value: 'all' }, 'All sources'),
        el('option', { value: 'imported' }, 'Imported (your files)'),
        el('option', { value: 'project' }, 'Project models'),
      );
      const pick = el('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, onchange: (e) => importFiles([...e.target.files]) });
      const pickLib = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => importLibrary(e.target.files[0]) });
      status = el('div', { class: 'ml-status' });
      let sourcesBox;
      grid = el('div', { class: 'ml-grid' });
      body.append(
        el(
          'div',
          { class: 'ml-bar' },
          search,
          source,
          el('button', { class: 'ov-btn main', onclick: () => pick.click(), title: 'A .glb; a .gltf with its .bin and textures; an .obj with its .mtl (pick them together); an .fbx, .stl or .ply' }, '⤒ Import 3D files…'),
          el('button', { class: 'ov-btn', onclick: exportLibrary, title: 'Your models and their files as one JSON file' }, 'Export library'),
          onOpenObjects ? el('button', { class: 'ov-btn', onclick: () => (ov.close(), onOpenObjects(null)), title: 'The 📦 Objects module: design objects by sculpting, import files, scans and photos, export them' }, '📦 Objects…') : null,
          el('button', { class: 'ov-btn', onclick: () => pickLib.click() }, 'Import library…'),
          pick,
          pickLib,
        ),
        status,
        grid,
        (sourcesBox = el('div', { class: 'ml-sources' })),
      );
      // (🌐 the free asset sources: search, licence gate, import; a pack zip dropped here, FEAT-336)
      online = mountOnlineSources(sourcesBox, { store: S, renderThumb, onImported: () => reload(), say: (m) => say(m) });
      // files dropped anywhere on it: imported
      body.addEventListener('dragover', (e) => (e.preventDefault(), body.classList.add('drop')));
      body.addEventListener('dragleave', () => body.classList.remove('drop'));
      body.addEventListener('drop', (e) => {
        e.preventDefault();
        body.classList.remove('drop');
        const dropped = [...(e.dataTransfer?.files ?? [])];
        // (FEAT-369: a file downloaded on Fab, CGTrader, Mixamo or Agora while that source is chosen: its local-only import)
        if (online?.wantsFiles?.()) return void online.dropFiles(dropped);
        // (a pack zip, Kenney or Quaternius: its models listed in Online sources to pick from)
        const zip = dropped.find((f) => /\.zip$/i.test(f.name));
        if (zip && online) return void online.dropZip(zip);
        importFiles(dropped);
      });
      setTimeout(() => search.focus(), 0);
    },
  });
  const say = (t) => status && (status.textContent = t);

  async function reload() {
    st.mine = await S.list().catch(() => []);
    draw();
  }
  async function importFiles(files) {
    if (!files.length) return;
    say(`Reading ${files.map((f) => f.name).join(', ')}…`);
    try {
      const got = await S.importFiles(files.map((f) => ({ name: f.name, data: f })), { thumb: async (root, entry) => renderThumb(placedModel(root, entry)) });
      say(`Imported ${got.map((g) => g.entry.name).join(', ')}: set it up in the object editor.`);
      await reload();
      // the first straight into the object editor
      if (got[0]) openObjectEditor(got[0].entry, { root: got[0].root, onPlace, onDone: () => openModelLibrary({ onPlace, groups, onOpenObjects }) });
    } catch (e) {
      say(`Could not import: ${e.message}`);
    }
  }
  async function exportLibrary() {
    const json = await S.exportJson();
    const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'model-library.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    // (FEAT-369: local-only models, their licences forbid redistribution, are left out of the file)
    const local = st.mine.filter((e) => e.design?.localOnly).length;
    say(`Exported ${json.entries.length} model${json.entries.length === 1 ? '' : 's'}${local ? ` (${local} local-only left out: their licences do not allow sharing)` : ''}.`);
  }
  async function importLibrary(file) {
    if (!file) return;
    try {
      const n = await S.importJson(JSON.parse(await file.text()));
      say(`${n} model${n === 1 ? '' : 's'} added to the library.`);
      await reload();
    } catch (e) {
      say(`Could not read the library: ${e.message}`);
    }
  }

  function card(e) {
    const img = el('div', { class: 'ml-thumb' });
    if (e.thumb) img.append(el('img', { src: e.thumb, alt: '' }));
    else if (e.source === 'project') {
      img.textContent = '…';
      queue.push([e, img]);
    } else img.textContent = '?';
    const mine = e.source !== 'project';
    const actions = el(
      'div',
      { class: 'ml-actions' },
      el('button', { class: 'ov-btn main', title: 'Click in the world where it goes', onclick: () => (ov.close(), onPlace?.(mine ? 'imported' : e.type, mine ? importedParams(e) : null)) }, 'Place'),
      mine ? el('button', { class: 'ov-btn', onclick: () => (ov.close(), openObjectEditor(e, { onPlace, onDone: () => openModelLibrary({ onPlace, groups, onOpenObjects }) })) }, 'Edit') : null,
      mine && onOpenObjects ? el('button', { class: 'ov-btn', title: 'Open it in the 📦 Objects module: sculpt, booleans, paint its materials, export', onclick: () => (ov.close(), onOpenObjects(e.id)) }, '📦') : null,
      mine
        ? el('button', { class: 'ov-btn', title: 'Delete from the library', onclick: async () => (await askConfirm(`Delete "${e.name}" from the library?`, { ok: 'Delete', danger: true })) && (await S.remove(e.id), reload()) }, '✕')
        : null,
    );
    const sub = mine ? [`${(e.shape?.size ?? []).map((v) => v.toFixed(2)).join(' × ')} m`, ...e.tags].filter(Boolean).join(' · ') : `project · ${e.tags.slice(1).join(', ')}`;
    // (FEAT-369: a local-only import marked: its licence forbids redistribution, so it stays on this machine)
    const local = e.design?.localOnly ? el('span', { class: 'ml-local', title: `Local-only: ${e.design.license ?? 'its licence'} does not allow redistribution. Kept in this browser (and local-assets/), left out of exports, the project and builds.` }, '🔒 local-only') : null;
    return el('div', { class: `ml-card${local ? ' ml-islocal' : ''}`, title: e.about ?? e.name }, img, el('div', { class: 'ml-name' }, e.name), local, el('small', {}, sub), actions);
  }

  function draw() {
    if (!grid) return;
    queue.length = 0;
    // (yours first, then the project's)
    const list = [...searchLibrary(st.mine, st.q, { source: st.source }), ...searchLibrary(st.project, st.q, { source: st.source })];
    grid.replaceChildren(...list.slice(0, 240).map(card));
    if (!list.length) grid.append(el('div', { class: 'ml-empty' }, st.mine.length || st.source !== 'imported' ? 'Nothing matches.' : 'No imported models yet: drop .glb, .gltf or .obj files here.'));
    pump();
  }
  // the project models' pictures: one at a time, kept once drawn
  let pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    while (alive && queue.length) {
      const [e, img] = queue.shift();
      let url = await S.thumb(e.id).catch(() => null);
      if (!url) {
        const o = voxelPreview(e.type);
        url = o ? await renderThumb(o).catch(() => 'none') : 'none';
        o?.geometry.dispose();
        S.putThumb(e.id, url).catch(() => {});
      }
      img.replaceChildren(url === 'none' ? el('span', { class: 'ml-none' }, e.name.slice(0, 1)) : el('img', { src: url, alt: '' }));
      await new Promise((r) => setTimeout(r, 0));
    }
    pumping = false;
  }
  reload();
  return ov;
}

/* ---------------- the object editor ---------------- */

/**
 * One imported model set up: its preview, transform, collision (shown over it), parts' materials,
 * weight, name and tags. Saved into the library (and its picture drawn again). root: the model
 * already read (else read from its files). onPlace(type, params): Save and place.
 */
export async function openObjectEditor(entry0, { root = null, onPlace = null, onDone = null } = {}) {
  const S = modelStore();
  const e = normalizeEntry(JSON.parse(JSON.stringify(entry0)));
  if (!root) root = await S.model(e.id).catch(() => null);
  if (!root) return fail(`The files of "${e.name}" are not in this browser's library: import the model or the library file again.`);
  const parts = meshParts(root);
  // (an entry from before its parts changed: as many as the model has)
  while (e.parts.length < parts.length) e.parts.push({ name: parts[e.parts.length].name, color: parts[e.parts.length].color, material: 'wood' });
  let renderer, controls, raf = 0, ro;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1d2024);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.01, 500);
  let model = null, overlay = null, grid = null, matrix = null;
  const fields = {};
  let showCol = true;
  let partMeshes = [];

  const ov = openOverlay({
    title: 'Object editor',
    subtitle: `${e.name}: ${e.main ?? ''}`,
    wide: true,
    onClose: () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      controls?.dispose();
      renderer?.dispose();
    },
    mount(body) {
      const canvas = el('canvas', { class: 'oe-canvas' });
      const left = el('div', { class: 'oe-view' }, canvas, (fields.size = el('div', { class: 'oe-size' })));
      const right = el('div', { class: 'oe-side' });
      body.append(el('div', { class: 'oe-row' }, left, right));
      // a view of the editor's one stage (render/stage.js): its studio's light, the world's exposure and grade
      renderer = editorStage().view({ canvas, shadow: { half: 4, far: 30 } }).renderer;
      controls = new OrbitControls(cam, canvas);
      controls.enableDamping = true;
      const fit = () => {
        const w = left.clientWidth || 600, h = left.clientHeight || 480;
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      };
      ro = new ResizeObserver(fit);
      ro.observe(left);
      fit();
      const loop = () => {
        raf = requestAnimationFrame(loop);
        controls.update();
        renderer.render(scene, cam);
      };
      loop();
      side(right);
      update(true);
    },
  });

  function field(label, input, title) {
    return el('label', { class: 'ov-field', title }, el('span', {}, label), input);
  }
  function num(v, step, on, attrs = {}) {
    return el('input', { type: 'number', value: v ?? '', step, min: 0, ...attrs, onchange: (ev) => on(ev.target.value === '' ? null : +ev.target.value) });
  }
  function sel(opts, v, on) {
    return el('select', { onchange: (ev) => on(ev.target.value) }, ...Object.entries(opts).map(([k, t]) => el('option', { value: k, selected: k === v }, t)));
  }

  function side(R) {
    const T = e.transform;
    R.append(
      el('div', { class: 'ov-group' }, 'Object'),
      field('Name', el('input', { type: 'text', value: e.name, onchange: (ev) => (e.name = ev.target.value || e.name) })),
      field('Tags', el('input', { type: 'text', value: e.tags.join(', '), placeholder: 'furniture, kitchen', onchange: (ev) => (e.tags = ev.target.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)) }), 'Words to find it by, comma between'),
      el('div', { class: 'ov-group' }, 'Size and orientation'),
      (fields.scale = field('Scale (×)', num(T.scale, 0.01, (v) => ((T.scale = v || 1), (T.height = null), update()), { min: 0.0001 }), 'Its size × this (the file’s units as metres)')),
      field('Real height (m)', (fields.height = num(T.height, 0.01, (v) => ((T.height = v), update()))), 'Its height in the world: its scale follows (empty: by the scale)'),
      field('Up axis (in the file)', sel(Object.fromEntries(UP_AXES.map((a) => [a, `${a.replace('-', '−')} up`])), T.up, (v) => ((T.up = v), update(true))), 'Many programs make models z up'),
      el(
        'div',
        { class: 'oe-turns' },
        el('span', {}, 'Turn 90°'),
        ...['X', 'Y', 'Z'].map((a, k) => el('button', { class: 'ov-btn', onclick: () => ((T.rot[k] = (T.rot[k] + 1) % 4), update(true)) }, `⟲ ${a}`)),
        el('button', { class: 'ov-btn', onclick: () => ((T.rot = [0, 0, 0]), update(true)) }, 'Reset'),
      ),
      field('Pivot', sel({ base: 'Its base’s centre', origin: 'As in the file' }, T.pivot, (v) => ((T.pivot = v), update(true))), 'Where it stands on the ground and turns about'),
      el('div', { class: 'ov-group' }, 'Collision'),
      field('Shape in the world', sel(COLLISION_MODES, e.collision.mode, (v) => ((e.collision.mode = v), update())), 'Voxelised: each part its material; box, hull: of the material most of it is'),
      field('Voxel size (m)', num(e.collision.cell, 0.005, (v) => ((e.collision.cell = Math.max(0.005, v || 0.05)), update()), { min: 0.005 }), 'The cells of its shape (at most 64 along its longest side)'),
      field('Show it over the model', el('input', { type: 'checkbox', checked: showCol, onchange: (ev) => ((showCol = ev.target.checked), drawCollision()) })),
      field('Weight (kg)', num(e.kg, 0.1, (v) => (e.kg = v)), 'Empty: solid parts of their materials'),
      el('div', { class: 'ov-group' }, 'Parts and materials'),
      el('small', { class: 'oe-note' }, 'What each part is made of decides what burns, breaks, melts or conducts. Guessed from the parts’ names and colours.'),
      ...e.parts.map((p, k) =>
        el(
          'div',
          { class: 'oe-part', onmouseenter: () => highlight(k, true), onmouseleave: () => highlight(k, false) },
          el('i', { style: `background:${p.color}` }),
          el('span', { title: p.name }, p.name),
          sel(Object.fromEntries(PART_MATERIALS.map((m) => [m, matLabel(m)])), p.material, (v) => ((p.material = v), drawCollision())),
        ),
      ),
      el(
        'div',
        { class: 'oe-buttons' },
        el('button', { class: 'ov-btn main', onclick: () => save(false) }, 'Save to library'),
        onPlace ? el('button', { class: 'ov-btn', onclick: () => save(true) }, 'Save and place in the world') : null,
        el('button', { class: 'ov-btn', onclick: () => (ov.close(), onDone?.()) }, 'Cancel'),
      ),
    );
  }

  // (the parts' meshes in the preview: partMeshes, their materials cloned, lit up when their row is pointed at)
  function highlight(k, on) {
    for (const m of partMeshes[k] ?? []) if (m.emissive) m.emissive.setHex(on ? 0x884422 : 0x000000);
  }

  function update(reframe = false) {
    const r = computeShape(root, e, parts);
    e.shape = r.shape;
    matrix = r.matrix;
    if (model) scene.remove(model);
    model = placedModel(root, e, parts);
    // (its materials its own, to light a part up)
    partMeshes = parts.map(() => []);
    const flat = [];
    root.traverse((o) => o.isMesh && flat.push(o));
    const copies = [];
    model.traverse((o) => o.isMesh && copies.push(o));
    copies.forEach((o, i) => {
      const own = (m) => {
        const c = m.clone();
        c.userData = { wasTransparent: m.transparent, opacity: m.opacity };
        return c;
      };
      const mats = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
      o.material = mats;
      parts.forEach((p, k) => {
        if (p.mesh !== flat[i]) return;
        partMeshes[k].push(Array.isArray(mats) ? mats[p.mat < 0 ? 0 : p.mat] : mats);
      });
    });
    scene.add(model);
    const sz = e.shape.size;
    fields.size.textContent = `${sz[0].toFixed(2)} m wide × ${sz[2].toFixed(2)} m deep × ${sz[1].toFixed(2)} m high · ${e.shape.tris} triangles · ${e.shape.count} cells of ${(e.shape.cell * 100).toFixed(1)} cm`;
    if (fields.height && e.transform.height == null) fields.height.placeholder = sz[1].toFixed(2);
    const sc = fields.scale?.querySelector('input');
    if (sc && e.transform.height) sc.value = +r.scale.toFixed(4);
    // the ground: a grid of 1 m (10 cm under a small model)
    const R = Math.max(...sz, 0.1);
    if (grid) scene.remove(grid);
    const step = R < 2 ? 0.1 : 1;
    const N = Math.max(4, Math.ceil((R * 1.6) / step) * 2);
    grid = new THREE.GridHelper(N * step, N, 0x555555, 0x333333);
    scene.add(grid);
    if (reframe) {
      const c = new THREE.Vector3(0, sz[1] / 2, 0);
      controls.target.copy(c);
      cam.position.copy(c).add(new THREE.Vector3(1, 0.7, 1.3).normalize().multiplyScalar(R * 3));
      cam.near = R / 200;
      cam.far = R * 200;
      cam.updateProjectionMatrix();
    }
    drawCollision();
  }

  function drawCollision() {
    if (overlay) {
      scene.remove(overlay);
      overlay.traverse((o) => o.geometry?.dispose());
    }
    overlay = new THREE.Group();
    // (the model see-through while its collision is shown over it)
    for (const L of partMeshes) for (const m of L) Object.assign(m, { transparent: showCol || m.userData.wasTransparent, opacity: showCol ? 0.3 : m.userData.opacity ?? 1, depthWrite: !showCol });
    if (!showCol || !e.shape) return;
    const Sh = e.shape;
    const mode = e.collision.mode;
    if (mode === 'box') {
      overlay.add(new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(...Sh.min), new THREE.Vector3(...Sh.max)), 0xffb347));
    } else if (mode === 'hull') {
      const T = collectTriangles(root, parts, matrix);
      const pts = [];
      const step = Math.max(1, Math.floor(T.pos.length / 3 / 4000));
      for (let i = 0; i < T.pos.length / 3; i += step) pts.push(new THREE.Vector3(T.pos[i * 3], T.pos[i * 3 + 1], T.pos[i * 3 + 2]));
      try {
        const g = new ConvexGeometry(pts);
        overlay.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.22, depthWrite: false })));
        overlay.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: 0xffb347 })));
      } catch {
        /* flat: no hull */
      }
    } else {
      // its cells, each its part's material's colour
      const cells = shapeCells(e);
      const [nx, ny, nz] = Sh.n;
      const list = [];
      for (let z = 0; z < nz; z++)
        for (let y = 0; y < ny; y++)
          for (let x = 0; x < nx; x++) {
            const v = cells[x + nx * (y + ny * z)];
            if (!v) continue;
            const edge = x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1 || !cells[x + 1 + nx * (y + ny * z)] || !cells[x - 1 + nx * (y + ny * z)] || !cells[x + nx * (y + 1 + ny * z)] || !cells[x + nx * (y - 1 + ny * z)] || !cells[x + nx * (y + ny * (z + 1))] || !cells[x + nx * (y + ny * (z - 1))];
            if (edge) list.push([x, y, z, v]);
          }
      const c = Sh.cell;
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(c * 0.94, c * 0.94, c * 0.94), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), Math.max(1, list.length));
      const m4 = new THREE.Matrix4();
      list.forEach(([x, y, z, v], i) => {
        im.setMatrixAt(i, m4.makeTranslation(Sh.origin[0] + (x + 0.5) * c, Sh.origin[1] + (y + 0.5) * c, Sh.origin[2] + (z + 0.5) * c));
        im.setColorAt(i, matColor(e.parts[v - 1]?.material ?? 'wood'));
      });
      im.count = list.length;
      overlay.add(im);
    }
    scene.add(overlay);
  }

  async function save(place) {
    e.thumb = await renderThumb(placedModel(root, e, parts));
    const saved = await S.save(e);
    ov.close();
    if (place && onPlace) onPlace('imported', importedParams(saved));
    else onDone?.();
  }
  return ov;
}

/** Its styles (once). */
if (typeof document !== 'undefined' && !document.getElementById('ml-style')) {
  const st = document.createElement('style');
  st.id = 'ml-style';
  st.textContent = `
.ml-body.drop { outline: 2px dashed #e8673a; outline-offset: -8px; }
.ml-local { font-size: 11px; padding: 1px 6px; border-radius: 8px; background: #4a3d1e; color: #f5d98a; justify-self: start; }
.ml-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.ml-search { flex: 1; min-width: 200px; background: #2a2d33; color: #eee; border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; padding: 8px 10px; font: inherit; }
.ml-source { background: #2a2d33; color: #eee; border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; padding: 7px 8px; font: inherit; }
.ml-status { color: #9aa0a6; min-height: 1.4em; margin-bottom: 6px; }
.ml-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.ml-card { padding: 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05); display: flex; flex-direction: column; gap: 2px; }
.ml-card:hover { border-color: #e8673a; }
.ml-thumb { aspect-ratio: 1; border-radius: 6px; background: #2a2d33; display: flex; align-items: center; justify-content: center; color: #666; font-size: 28px; overflow: hidden; }
.ml-thumb img { width: 100%; height: 100%; object-fit: contain; image-rendering: auto; }
.ml-none { font-size: 40px; color: #555; }
.ml-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ml-card small { color: #9aa0a6; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ml-actions { display: flex; gap: 2px; }
.ml-actions .ov-btn { padding: 4px 8px; margin: 4px 4px 0 0; font-size: 12px; }
.ml-empty { color: #9aa0a6; padding: 10px 0; }
.ml-sources { margin-top: 18px; border-top: 1px solid rgba(255,255,255,0.08); }
.ml-sources small { color: #9aa0a6; }
.oe-row { display: flex; gap: 16px; height: 100%; min-height: 480px; }
.oe-view { flex: 1.4; position: relative; min-width: 300px; border-radius: 8px; overflow: hidden; background: #1d2024; }
.oe-canvas { width: 100%; height: 100%; display: block; }
.oe-size { position: absolute; left: 10px; bottom: 8px; color: #cfd3d8; font-size: 12px; text-shadow: 0 1px 2px #000; }
.oe-side { flex: 1; min-width: 280px; overflow: auto; padding-right: 4px; }
.oe-side input[type=number] { width: 90px; background: #2a2d33; color: #eee; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 4px 6px; }
.oe-turns { display: flex; align-items: center; gap: 2px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
.oe-turns span { flex: 1; }
.oe-turns .ov-btn { padding: 4px 8px; margin: 2px; font-size: 12px; }
.oe-note { display: block; color: #9aa0a6; margin-bottom: 4px; }
.oe-part { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
.oe-part i { width: 14px; height: 14px; border-radius: 3px; flex: none; border: 1px solid rgba(255,255,255,0.3); }
.oe-part span { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.oe-part select, .oe-side select { background: #2a2d33; color: #eee; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 4px 6px; }
.oe-buttons { margin-top: 12px; }
`;
  document.head.append(st);
}

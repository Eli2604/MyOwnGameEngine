/**
 * The 📦 Objects module's stage (editor/editor.js mounts it as the Groups' is): the object picked on a
 * turntable of ground, drawn from its mesh (objects/design.js: its regions' colours, a scan's colours,
 * a photo's texture), the brush on its surface (a ring along it): left drag sculpts or paints with the
 * panel's brush (objects/sculptMesh.js) on the object, a left drag off it turns the view (as in the Rig and the Groups), the right pans, the wheel zooms; Shift
 * smooths, Ctrl turns push into pull (and back). Ctrl+Z / Ctrl+Y undo and redo.
 *
 * Its panels (src/objects/panel.js) follow the editor's layout rule: the object and its regions in the
 * left dock, the section's panel in the right dock, the sections in the top bar's second row; the view
 * is framed between the docks.
 *
 * Its 🔌 Lines tool (objects/objCableTool.js, WP-OBJCABLE: Physics › 🔌 Lines and sails): a click on a part, then another,
 * ties a line between them; its lines and sails drawn over the object.
 *
 * Its tools beside the brush (objects/stageTools.js, PLAN3 FZ): the view modes (Z), the boolean's
 * ghost and live result, the edit mode's picking and gizmo, the looks (each region drawn with its look,
 * objects/looks.js; the material browser's balls and hover).
 *
 *   const st = mountObjects(box, { toolbar, store, objectId, onObject(E), place(E), renderThumb(object) });
 *   (renderThumb: an object's picture, a promise of a data URL; the editor gives its own, editor/modelLibraryUi.js:
 *   this module imports nothing from editor/, WP-EDITORSPLIT2. None given: no pictures made on an import.)
 *   st.show(); st.hide(); st.select(id); st.panel
 */
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { mountObjectsPanel } from './panel.js';
import { stackFraming, framedWithin } from './modifierPanel.js';
import { toGeometry, meshBounds, cloneMesh } from './design.js';
import { explodedMesh, piecesOf } from './pieces.js';
import { objectHairOf } from './hairGroom.js';
import { buildObjectGroom, disposeObjectGroom } from '../operator/objectGroom.js';
import { headPiecesOf, resolveObjectHead, jawVertices } from './headFace.js';
import { attachHeadPlayback, disposeObjectHead } from '../operator/objectHead.js';
import { loadLodMesh } from './library.js';
import { download } from './glb.js';
import { placedModel } from '../models/meshTools.js';
import { DOCK_CSS, DOCK_CSS_FOLD, DOCK_CSS_FOLD_R, RIG_LAYOUT } from '../rig/layout.js';
import { stageOrbit, frameBetweenDocks, leftForTool } from '../render/stageControls.js';
import { editorStage } from '../render/stage.js';
import { stageTools } from './stageTools.js';
import { regionLook, lookMaterial } from './looks.js';
import { hasLayers } from './materialLayers.js';
import { COAT_BRUSH } from './coatingPanel.js';
import { pickedLayer } from './layerPanel.js';
import { layerTextures, stagePatterns, fillStagePatterns, layerMaps } from './layerTextures.js';
import { createAnimatedTexture, tickAnimatedTextures, rectangle } from '../render/animTextures.js';
import { objectLooks, lookedId, coatColors } from './objectLooks.js';
import { coatPreview } from './coatPreview.js';
import { objectSplat } from './splatTool.js';
import { objectCables } from './objCableTool.js';
import { forceStage } from './forceStage.js';
import { FORCE_RULES, createForceSet, fieldPushed, pushOfDrag, placeElement } from './forceElements.js';
import { objectEdgeDecals } from '../render/edgeDecals.js';
import { anatomyGroup } from '../ui/anatomyGroup.js';

const CSS = `
.objst{${DOCK_CSS};background:#17191c;overflow:hidden}
.objst.dockLOff{${DOCK_CSS_FOLD}}
.objst.dockROff{${DOCK_CSS_FOLD_R}}
.objst canvas.obj-view{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.objst .ed-props{right:8px;width:${RIG_LAYOUT.props - 16}px;max-height:calc(100vh - var(--bar-h) - 24px);overflow-y:auto;padding:8px;color:#eceae6;font:12.5px/1.4 system-ui,sans-serif}
.objst .ed-props .lab{font-weight:600;color:var(--accent);margin:10px 0 4px}
.objst .ed-props .lab:first-child{margin-top:0}
.objst .ed-props .sub{color:#a9a6a0;font-size:11.5px;margin:8px 0 2px}
.objst .ed-props label.gf{display:grid;grid-template-columns:1fr 1.2fr;gap:6px;align-items:center;margin:3px 0}
.objst .ed-props label.sl{display:grid;grid-template-columns:1fr 1fr 40px;gap:6px;align-items:center;margin:3px 0}
.objst .ed-props label.ck{display:block;margin:4px 0}
.objst .ed-props .row{display:flex;gap:4px;align-items:center;margin:3px 0;flex-wrap:wrap}
.objst .ed-props .row input[type=number]{width:52px}
.objst .ed-props .row input[type=text]{width:80px}
.objst .ed-props .row input[type=color]{width:28px;padding:0;height:22px}
.objst .ed-props input,.objst .ed-props select{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 5px;font:inherit;min-width:0}
.objst .ed-props .grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.objst .ed-props .obj-part{display:grid;grid-template-columns:1fr;gap:5px;border:1px solid rgba(255,255,255,.1);border-radius:6px;padding:7px;margin:6px 0;background:rgba(255,255,255,.025)}
.objst .ed-props .obj-part .partHead{display:flex;align-items:baseline;justify-content:space-between;gap:6px;color:var(--accent)}
.objst .ed-props .obj-part .two{display:grid;grid-template-columns:1fr;gap:3px}
.objst .ed-props .obj-force{border-top:1px solid rgba(255,255,255,.1);margin-top:3px;padding-top:5px}
.objst .ed-props .obj-force button.big{margin:4px 0 0}
.objst .ed-props button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:4px 8px;font:inherit;cursor:pointer;text-align:left}
.objst .ed-props button.on{background:color-mix(in srgb,var(--accent) 25%,transparent);box-shadow:inset 0 0 0 1px var(--accent)}
.objst .ed-props button.toggle{width:100%;text-align:center;margin:4px 0;font-weight:600}
.objst .ed-props .obj-forces .frow{display:flex;gap:4px;align-items:center;margin:2px 0}
.objst .ed-props .obj-forces .frow button.fname{flex:1}
.objst .ed-props .obj-forces .fdot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:middle}
.objst .ed-props button.big{background:var(--accent);color:#1a1208;font-weight:600;width:100%;text-align:center;margin:6px 0}
.objst .ed-props canvas.obj-photo{max-width:100%;border-radius:4px;margin:6px 0;cursor:crosshair;display:block}
.objst .ed-props .hint,.objst .ed-outliner .hint{color:#a9a6a0;font-size:11.5px}
.objst .ed-outliner .list button.on{color:#ffd27a}
.objst .ed-outliner .obj-status{color:#9ccc65;font-size:11.5px}
 .objst .ed-outliner .obj-multi-row{display:flex;align-items:center;gap:4px;width:100%}
 .objst .ed-outliner .obj-multi-row button{flex:1}
.objst .obj-viewpie{position:absolute;top:40px;left:50%;transform:translateX(-50%);display:grid;grid-template-columns:1fr 1fr;gap:4px;background:rgba(23,25,28,.95);border-radius:8px;padding:8px;z-index:4}
.objst .obj-viewpie button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:5px 10px;font:12px system-ui,sans-serif;cursor:pointer;text-align:left}
.objst .obj-viewpie[hidden],.objst .obj-boxsel[hidden]{display:none}
.objst .obj-boxsel{position:absolute;border:1px dashed var(--accent);background:color-mix(in srgb,var(--accent) 8%,transparent);pointer-events:none;z-index:3}
.objst .ed-props .obj-looks{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px}
.objst .ed-props button.obj-look{display:flex;flex-direction:column;align-items:center;gap:2px;padding:3px;text-align:center;font-size:10.5px;line-height:1.15}
.objst .ed-props button.obj-look img{width:56px;height:56px;border-radius:50%;display:block}
.objst .ed-props button.obj-look img:not([src]){display:none}
.objst .ed-props button.obj-look .sw{width:56px;height:56px;border-radius:50%;display:block}
.objst .ed-props img.obj-sw{width:22px;height:22px;border-radius:50%;background:#2a2c30}
.objst .ed-props img.obj-sw:not([src]){visibility:hidden}
.objst .ed-props input[type=search]{flex:1}
.objst .ed-props img.obj-tex,.objst .ed-props video.obj-tex{width:34px;height:34px;border-radius:4px;background:#2a2c30;object-fit:cover}
.objst .ed-props video.obj-tex{background:#000}
.objst .ed-props img.obj-tex:not([src]){visibility:visible}
.objst .ed-props .obj-slot .slot{min-width:72px}
.objst .ed-props .obj-uved canvas{width:232px;height:232px;border-radius:4px;display:block;margin:4px 0;cursor:pointer;touch-action:none}
#modebar .objTabs{display:flex;gap:4px}
#modebar .obj-read{padding:0 8px;font:11px/1.2 ui-monospace,monospace;color:#a9a6a0;white-space:nowrap}
`;

/** An object's picture by the given renderThumb (an imported model placed as its entry stands first). */
const thumbOf = (renderThumb) => async (root, E, imported = false) => renderThumb(imported ? placedModel(root, E) : root);

export function mountObjects(root, opts = {}) {
  root.classList.add('objst');
  if (!document.getElementById('objst-css')) {
    const st = document.createElement('style');
    st.id = 'objst-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'obj-view';
  root.append(canvas);

  // (the screen's own pixels, up to 2 a CSS pixel: one object on the screen, sharp; set again on each resize)
  const pixelRatio = () => Math.min(globalThis.devicePixelRatio || 1, 2);
  // drawn by the editor's one stage (render/stage.js): its studio's light, the world's exposure and grade;
  // the key's shadow sized to the object (fit)
  const shade = { half: 3, near: 0.1, far: 24, at: new THREE.Vector3(0, 0.5, 0) };
  const sv = editorStage().view({ canvas, pixelRatio, shadow: shade });
  const renderer = sv.renderer;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x24282e);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 500);
  camera.position.set(1.6, 1.3, 2.2);
  // (the stages' one orbit, render/stageControls.js: the Rig's and the Groups' buttons; a left press on the object
  // the tool's, a brush, a pick, a cut: leftForTool, below)
  const controls = stageOrbit(camera, renderer.domElement, { min: 0.05, max: 120 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(10, 100, 0x4a5058, 0x353a40);
  grid.position.y = 0.001;
  scene.add(grid);
  // the object: its mesh in its own frame, stood on the floor
  const holder = new THREE.Group();
  scene.add(holder);
  const hitRoot = new THREE.Group();
  hitRoot.name = 'objectHitZones';
  holder.add(hitRoot);
  let hitMeshes = [];
  // (the region picked in the outliner: its triangles drawn over the object in the accent colour)
  let regionSelected = null, regionHi = null;
  /** The region picked (null: none): its triangles as a see-through lit skin over the object. */
  function highlightRegion(k) {
    regionSelected = k ?? null;
    if (regionHi) {
      holder.remove(regionHi);
      regionHi.geometry.dispose();
      regionHi.material.dispose();
      regionHi = null;
    }
    const m = panel?.doc?.()?.mesh;
    if (regionSelected == null || !m || (panel?.explodeValue?.() ?? 0) > 0) return;
    const P = [];
    for (let t = 0; t < m.reg.length; t++) {
      if (m.reg[t] !== regionSelected) continue;
      for (let q = 0; q < 3; q++) {
        const v = m.idx[t * 3 + q];
        P.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
      }
    }
    if (!P.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.computeVertexNormals();
    regionHi = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    regionHi.renderOrder = 15;
    holder.add(regionHi);
  }
  const hitGizmo = new TransformControls(camera, renderer.domElement);
  hitGizmo.setSize(0.7);
  scene.add(hitGizmo.getHelper());
  hitGizmo.enabled = false;
  hitGizmo.getHelper().visible = false;
  hitGizmo.setMode('translate');
  hitGizmo.setSpace('world');
  let hitGizmoDragging = false;
  hitGizmo.addEventListener('dragging-changed', (ev) => {
    hitGizmoDragging = ev.value;
    controls.enabled = !ev.value;
  });
  hitGizmo.addEventListener('objectChange', () => {
    if (!hitGizmoDragging || !hitZoneSelected || !panel?.updateHitZone) return;
    const m = hitGizmo.object;
    if (!m) return;
    panel.updateHitZone(hitZoneSelected, {
      center: [m.position.x, m.position.y, m.position.z],
      size: [m.scale.x, m.scale.y, m.scale.z],
    });
  });
  let view = null;
  let mats = [];
  let texture = null;
  let texKey = null;
  // the brush: a ring on the surface
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
  ring.renderOrder = 10;
  ring.visible = false;
  scene.add(ring);
  const mirrorRing = ring.clone();
  mirrorRing.material = ring.material.clone();
  mirrorRing.material.opacity = 0.45;
  scene.add(mirrorRing);
  // (where a force test acts, when it is a point on the object)
  const forceMark = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff6a2a, depthTest: false }));
  forceMark.renderOrder = 25;
  forceMark.visible = false;
  holder.add(forceMark);

  let shown = false, raf = 0, panel = null, fitted = null, framedBox = null;
  let lodMesh = null, lodKey = '';
  /** Show a LOD level in the stage (0: the full mesh again). */
  async function previewLod(level) {
    const D = panel?.doc?.();
    if (!D?.entry || !level) {
      lodMesh = null;
      lodKey = '';
      if (D) redraw(D, 'lod');
      return;
    }
    const key = `${D.entry.id}:${D.entry.rev}:${level}`;
    if (lodKey !== key) {
      try {
        const m = await loadLodMesh(panel.store, D.entry, level, { placed: true });
        if (panel?.previewLevel?.() !== level) return;
        lodMesh = m;
        lodKey = key;
      } catch (e) {
        console.warn('object lod preview', e);
        lodMesh = null;
        lodKey = '';
        panel?.say?.(`Could not read LOD ${level}: ${e.message}`);
        return;
      }
    }
    if (panel?.previewLevel?.() === level) redraw(panel.doc(), 'lod');
  }

  /*
   * One of its looks shown (PLAN3 HL, objects/objectLooks.js): an entry's look (the frigate's flags) its parts' maps
   * from the look's files over the regions of those parts; a figure's variant (a breed, an ape's build) drawn from its
   * figure in the object's place (render/importedModels.js, as the world draws '<id>#<variant>'), the mesh hidden.
   */
  const look = { key: null, maps: new Map(), colors: {}, variant: null, seq: 0, coat: null, coatId: null, coatColors: {}, fur: false, furFit: false, coatSeq: 0 };
  /**
   * One of a creature's coats shown (FEAT-275): drawn with its groom's own fur by the world's renderers, as the animal
   * in it, the mesh hidden meanwhile (WP-COATS2: objects/coatPreview.js; its shells and cards by the camera's distance,
   * as at that rung in the world); a coat no renderer draws (the monkeys') its parts tinted with the coat's root colours
   * as before (objects/objectLooks.js coatColors). key null: the object as it is.
   */
  async function setCoat(E, key) {
    const s = ++look.coatSeq;
    const fur = key ? await coatFur.show(E, key).catch((e) => (console.warn('objects: the coat’s fur', key, e), false)) : (coatFur.clear(), false);
    if (s !== look.coatSeq) return look.coat;
    Object.assign(look, { coat: key ?? null, coatId: key ? E?.id ?? null : null, coatColors: key && !fur ? coatColors(E, key) : {}, fur, furFit: fur });
    if (view) view.visible = !look.variant && !look.fur;
    const D = panel?.doc?.();
    if (D?.mesh) await redraw(D, 'regions');
    return look.coat;
  }
  // (the coat's fur: its own group in the scene, standing on the floor; objects/coatPreview.js)
  const coatFur = coatPreview(scene);
  /** The mesh's place taken by a figure: a variant's, or the coat's fur (its regions, groom and decals not drawn). */
  const replaced = () => !!look.variant || look.fur;
  const coatColor = (r) => (look.coatId && panel?.doc?.()?.entry?.id === look.coatId ? look.coatColors[partOf(r)] : undefined);
  const partOf = (r) => String(r?.name ?? '').replace(/^object \/ /, '');
  async function setLook(E, key) {
    const seq = ++look.seq;
    const LK = key ? objectLooks(E) : null;
    let maps = new Map(), colors = {}, variant = null;
    if (LK?.kind === 'look') {
      const L = E.looks.variants[key] ?? {};
      const files = await opts.store?.files?.(E.id).catch(() => []) ?? [];
      for (const [part, file] of Object.entries(L.maps ?? {})) {
        const f = files.find((q) => q.name === file);
        if (f?.data) maps.set(part, { name: file, mime: 'image/png', data: f.data });
      }
      colors = L.colors ?? {};
    } else if (LK?.kind === 'variant') {
      const { loadImportedModel } = await import('../render/importedModels.js');
      const g = await loadImportedModel(lookedId(E, key)).catch((e) => (console.warn('objects: the variant', key, e), null));
      if (g) (variant = g.clone()), (variant.name = `variant:${key}`);
    }
    if (seq !== look.seq) return look.key;
    if (look.variant) scene.remove(look.variant);
    Object.assign(look, { key: LK ? key : null, maps, colors, variant });
    if (variant) {
      variant.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
      scene.add(variant);
      // (framed as the object is: its own size, the mesh's may not be read)
      const b = new THREE.Box3().setFromObject(variant);
      if (!b.isEmpty()) fit({ entry: { id: `${E.id}#${key}` } }, { size: b.getSize(new THREE.Vector3()).toArray(), center: b.getCenter(new THREE.Vector3()).toArray() });
    }
    if (view) view.visible = !variant && !look.fur;
    const D = panel?.doc?.();
    if (D?.mesh) await redraw(D, 'regions');
    return look.key;
  }

  /**
   * Each region's material: its look (objects/looks.js; its own colour map, an imported model's texture, kept under
   * it; else the photo over all); its pattern drawn with this stage's copies of the patterns' textures (PLAN3 GE:
   * read back from the world's renderer, objects/layerTextures.js stagePatterns); a region with material layers
   * drawn with its stack baked (objects/materialLayers.js: a quick bake at once, the full one a moment later).
   */
  async function regionMats(m) {
    const ctx = await stagePatterns().catch(() => null);
    const made = await Promise.all(
      m.regions.map(async (r, k) => {
        // (an animated texture, a movie or a GIF: self-lit over its region, its tiling as its tex says)
        const AH = m.uv && r.anim?.data ? regionAnims.get(r.anim.data) : null;
        if (AH) {
          const t = rectangle(AH.handle.texture, r.tex?.repeat, r.tex?.offset);
          const q = await lookMaterial(regionLook(r), { map: t, tint: '#ffffff', side: THREE.DoubleSide, textured: false });
          q.map = t;
          q.emissiveMap = t;
          q.emissive?.set(r.tex?.tint ?? '#ffffff');
          q.color?.set(0x000000);
          q.roughness = 1;
          q.metalness = 0;
          q.needsUpdate = true;
          return q;
        }
        if (m.uv && hasLayers(r)) {
          const T = await layerTextures(m, k, { onFull: () => panel.doc().mesh === m && redraw(panel.doc(), 'regions') }).catch((e) => (console.warn('layers', e), null));
          if (T) {
            const q = await lookMaterial(regionLook(r), { map: T.map, tint: '#ffffff', side: THREE.DoubleSide, textured: false });
            q.normalMap = T.normal;
            q.roughnessMap = q.metalnessMap = T.packed;
            q.roughness = q.metalness = 1;
            q.userData.layered = T.size;
            q.needsUpdate = true;
            return q;
          }
        }
        // (its map, or the look's shown for its part: the frigate's flags, PLAN3 HL)
        const lm = look.maps.get(partOf(r));
        const own = (lm ?? r.map)?.data && m.uv ? slotTex(r, lm ?? r.map, true, 'map') : null;
        const map = own ?? texture;
        return lookMaterial(regionLook(r), { color: look.colors[partOf(r)] ?? coatColor(r) ?? r.color, tint: own ? (lm ? '#ffffff' : r.tex?.tint) : null, map, vertexColors: !!m.col, side: THREE.DoubleSide, textured: !!ctx, context: ctx }).then((q) => withSlots(q, r, m));
      }),
    );
    for (const q of mats) q.dispose?.();
    mats = made;
    // (the patterns these asked for read back from the world's renderer: they show at the next frame)
    if (ctx) fillStagePatterns().catch(() => {});
    return mats;
  }
  /** A region's map with its tiling and offset (a copy of the decoded one: its image shared). */
  const made = [];
  function slotTex(r, T, colour, slot = 'map') {
    const base = regionTex.get(T.data);
    if (!base) return null;
    const t = base.clone();
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // (a slot's own tiling over the region's, PLAN3 GE)
    const own = r.tex?.slots?.[slot];
    t.repeat.set(...(own?.repeat ?? r.tex?.repeat ?? [1, 1]));
    t.offset.set(...(own?.offset ?? r.tex?.offset ?? [0, 0]));
    t.needsUpdate = true;
    made.push(t);
    return t;
  }
  /** Its other maps on its material (normal, roughness, metalness, occlusion, emissive). */
  function withSlots(q, r, m) {
    if (!m.uv || !r.maps) return q;
    const S = r.maps;
    if (S.normal?.data) q.normalMap = slotTex(r, S.normal, false, 'normal');
    if (S.rough?.data) {
      q.roughnessMap = slotTex(r, S.rough, false, 'rough');
      if (S.rough.packed) (q.metalnessMap = q.roughnessMap), (q.metalness = 1);
      q.roughness = 1;
    }
    if (S.metal?.data) (q.metalnessMap = slotTex(r, S.metal, false, 'metal')), (q.metalness = 1);
    if (S.ao?.data) q.aoMap = slotTex(r, S.ao, false, 'ao');
    if (S.emissive?.data) (q.emissiveMap = slotTex(r, S.emissive, true, 'emissive')), q.emissive?.set(0xffffff);
    q.needsUpdate = true;
    return q;
  }
  // the regions' own maps, by their bytes (decoded once)
  const regionTex = new Map();
  // the regions' animated textures (a movie or a GIF), by their bytes: { handle, key }
  const regionAnims = new Map();
  function syncRegionAnims(m) {
    const want = new Map();
    if (m.uv) for (const r of m.regions) if (r.anim?.data && !want.has(r.anim.data)) want.set(r.anim.data, r.anim);
    for (const [d, e] of regionAnims) if (!want.has(d)) (e.handle.dispose(), regionAnims.delete(d));
    for (const [d, a] of want) {
      const key = `${a.loop !== false}|${a.speed ?? 1}`;
      const cur = regionAnims.get(d);
      if (cur && cur.key === key) continue;
      cur?.handle.dispose();
      const handle = createAnimatedTexture(a);
      if (handle) regionAnims.set(d, { handle, key });
      else regionAnims.delete(d);
    }
  }
  async function imageTexture(T, repeat) {
    const bmp = await createImageBitmap(new Blob([T.data], { type: T.mime || 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  async function loadRegionMaps(m) {
    const lookMaps = [...look.maps.values()];
    const want = new Set([...m.regions.flatMap((r) => [r.map?.data, ...Object.values(r.maps ?? {}).map((T) => T?.data)]), ...lookMaps.map((T) => T.data)].filter(Boolean));
    for (const t of made.splice(0)) t.dispose();
    for (const [d, t] of regionTex) if (!want.has(d)) (t.dispose(), regionTex.delete(d));
    for (const r of [...m.regions, { maps: lookMaps }])
      for (const T of [r.map, ...Object.values(r.maps ?? {})])
        if (T?.data && !regionTex.has(T.data)) {
          const t = await imageTexture(T, true).catch(() => null);
          if (t) regionTex.set(T.data, t);
        }
    syncRegionAnims(m);
  }
  async function loadTexture(m) {
    const t = m.texture;
    const key = t?.data ? `${t.data.length}:${t.data[100] ?? 0}:${t.data[t.data.length >> 1] ?? 0}` : null;
    if (key === texKey) return;
    texKey = key;
    texture?.dispose();
    texture = null;
    if (!t?.data) return;
    const bmp = await createImageBitmap(new Blob([t.data], { type: t.mime || 'image/jpeg' }));
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
  }
  let hitZoneSelected = null;
  function syncHitZones(entry) {
    for (const o of [...hitRoot.children]) {
      hitRoot.remove(o);
      o.geometry?.dispose();
      o.material?.dispose();
    }
    hitMeshes = [];
    const zones = entry?.hitZones ?? [];
    for (const z of zones) {
      const c = z.shape === 'sphere'
        ? new THREE.SphereGeometry(0.5, 20, 14)
        : z.shape === 'cylinder'
          ? new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
          : new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: z.id === hitZoneSelected ? 0xffb020 : 0x55baff,
        transparent: true,
        opacity: z.id === hitZoneSelected ? 0.42 : 0.24,
        depthTest: false,
        depthWrite: false,
        wireframe: false,
      });
      const m = new THREE.Mesh(c, mat);
      m.renderOrder = 20;
      m.position.fromArray(z.center);
      m.scale.fromArray(z.size);
      m.userData.hitZoneId = z.id;
      hitRoot.add(m);
      hitMeshes.push(m);
      if (z.id === hitZoneSelected) {
        hitGizmo.attach(m);
        hitGizmo.enabled = true;
        hitGizmo.getHelper().visible = true;
      }
    }
    if (!hitZoneSelected) {
      hitGizmo.detach();
      hitGizmo.enabled = false;
      hitGizmo.getHelper().visible = false;
    }
  }
  function testForce({ kind, id, direction = [1, 0, 0], strength = FORCE_RULES.push.strength, region = null, point = null, radius = FORCE_RULES.push.radius } = {}) {
    if (!view) return;
    const D = panel.doc();
    const m = D?.mesh;
    if (!m) return;
    const entry = D.entry;
    const zone = kind === 'hitZone' ? entry?.hitZones?.find((z) => z.id === id) : null;
    const copy = cloneMesh(m);
    // (pushed as the force elements already push it: FEAT-382)
    const field = fieldPos(m);
    if (field) copy.pos.set(field);
    const dir = new THREE.Vector3(...direction).normalize().multiplyScalar(Math.min(FORCE_RULES.push.maxShift, strength * FORCE_RULES.push.mPerN));
    const linked = (zone?.linkedPart ?? '').trim().toLowerCase();
    const linkedRegions = new Set();
    if (linked) m.regions.forEach((r, k) => {
      if (`${r.name} ${r.material}`.toLowerCase().includes(linked)) linkedRegions.add(k);
    });
    const vertsByRegion = new Set();
    for (let t = 0; t < m.reg.length; t++) if (linkedRegions.has(m.reg[t]) || m.reg[t] === region) {
      vertsByRegion.add(m.idx[t * 3]);
      vertsByRegion.add(m.idx[t * 3 + 1]);
      vertsByRegion.add(m.idx[t * 3 + 2]);
    }
    const R = Math.max(1e-4, +radius || 0.3);
    for (let k = 0; k < copy.pos.length; k += 3) {
      let w = 0;
      if (zone) {
        const p = [copy.pos[k], copy.pos[k + 1], copy.pos[k + 2]];
        const d = zone.size.map((v) => Math.max(1e-6, v));
        w = Math.abs(p[0] - zone.center[0]) / d[0] <= 0.5 &&
          Math.abs(p[1] - zone.center[1]) / d[1] <= 0.5 &&
          Math.abs(p[2] - zone.center[2]) / d[2] <= 0.5 ? 1 : 0;
        if (!w && linked) w = vertsByRegion.has(k / 3) ? 1 : 0;
      } else if (point) {
        // (around the picked point: strongest at it, fading to nothing at the radius)
        const d = Math.hypot(copy.pos[k] - point[0], copy.pos[k + 1] - point[1], copy.pos[k + 2] - point[2]);
        w = d <= R ? 1 - 0.7 * (d / R) : 0;
      } else if (region != null) {
        w = vertsByRegion.has(k / 3) ? 1 : 0;
      }
      if (w > 0) copy.pos[k] += dir.x * w, copy.pos[k + 1] += dir.y * w, copy.pos[k + 2] += dir.z * w;
    }
    if (forceMark && point) (forceMark.position.fromArray(point), (forceMark.visible = true));
    // (the impact: an arrow ending where it pushed, a ring there — FEAT-382; a part or zone: at its middle)
    const at = point ?? impactPoint(m, zone, region, linkedRegions);
    if (at) forces.impact(at, direction, strength);
    if (!showPos(copy.pos)) redraw({ ...D, mesh: copy }, 'dab');
    clearTimeout(testForce.t);
    testForce.t = setTimeout(() => (showPos(fieldPos(m) ?? m.pos) ? null : redraw(D, 'mesh')), FORCE_RULES.push.dentSeconds * 1000);
  }
  /** Where a part's or a zone's push is drawn: the zone's middle, or its faces' middle. */
  function impactPoint(m, zone, region, linked) {
    if (zone) return zone.center.slice();
    if (region == null && !linked.size) return null;
    let n = 0;
    const c = [0, 0, 0];
    for (let t = 0; t < m.reg.length; t++) if (m.reg[t] === region || linked.has(m.reg[t]))
      for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) (c[k] += m.pos[m.idx[t * 3 + q] * 3 + k]), k === 2 && n++;
    return n ? c.map((v) => v / n) : null;
  }
  /**
   * A mesh's points shown in the drawn geometry as they are (the push, the force elements), its faces and
   * framing kept; false: the geometry is not the mesh's (a LOD, a stack's result, exploded): drawn anew instead.
   */
  function showPos(pos) {
    const G = view?.geometry;
    const D = panel?.doc?.();
    if (!G || !D?.mesh || (panel?.previewLevel?.() ?? 0) > 0 || panel?.modifierView?.() || panel?.remeshPreview?.() || (panel?.explodeValue?.() ?? 0) > 0) return false;
    const src = G.userData.src;
    if (G.userData.of !== D.mesh.pos) return false;
    const A = G.getAttribute('position');
    if (src) for (let i = 0; i < src.length; i++) A.array.set(pos.subarray(src[i] * 3, src[i] * 3 + 3), i * 3);
    else if (A.array.length === pos.length) A.array.set(pos);
    else return false;
    A.needsUpdate = true;
    G.computeVertexNormals();
    G.computeBoundingSphere();
    G.computeBoundingBox();
    return true;
  }
  /* ---------- the force elements (FEAT-382: objects/forceElements.js, objects/forceStage.js), kept per object for this session ---------- */
  const forceSet = opts.forceSet ?? createForceSet();
  const objId = () => panel?.doc?.()?.entry?.id ?? '';
  const forcesOn = () => panel?.active?.() === 'physics' && forceSet.of(objId()).some((e) => e.on);
  let fieldCache = null;
  /** The mesh's points as its force elements push it (in Physics, one or more on), or null. */
  function fieldPos(m) {
    if (!m || !forcesOn()) return null;
    const L = forceSet.of(objId());
    const key = JSON.stringify(L);
    if (fieldCache?.pos === m.pos && fieldCache.key === key) return fieldCache.out;
    const flex = (k) => m.regions[k]?.phys?.stiffness ?? 1;
    const out = fieldPushed(m, L, { flex }).pos;
    fieldCache = { pos: m.pos, key, out };
    return out;
  }
  let fieldShown = false, fieldT = 0;
  /** The force elements' push shown (or taken off), throttled while a gizmo is dragged. */
  function applyField(now = false) {
    const D = panel?.doc?.();
    if (!D?.mesh || !view) return;
    if (!now && performance.now() - fieldT < 60) return void (clearTimeout(applyField.t), (applyField.t = setTimeout(() => applyField(true), 70)));
    fieldT = performance.now();
    const pos = fieldPos(D.mesh);
    if (pos) fieldShown = showPos(pos) || fieldShown;
    else if (fieldShown) (fieldShown = false), showPos(D.mesh.pos) || redraw(D, 'mesh');
  }
  let forces = null;
  // (the 🔌 Lines tool: made below, with the panel)
  let cables = null;
  /** The remesh preview's wire (its quads' edges, the diagonals left out; else every edge) over the view, or none. */
  let remeshWire = null;
  function showRemeshWire(pv) {
    if (remeshWire && remeshWire.userData.of === pv) return;
    if (remeshWire) (holder.remove(remeshWire), remeshWire.geometry.dispose(), remeshWire.material.dispose(), (remeshWire = null));
    if (!pv) return;
    const g = pv.wire ? new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pv.wire, 3)) : new THREE.WireframeGeometry(toGeometry(pv.mesh));
    remeshWire = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x18c8ff, transparent: true, opacity: 0.85 }));
    remeshWire.userData.of = pv;
    remeshWire.renderOrder = 5;
    holder.add(remeshWire);
  }
  /** The mesh drawn again: its faces (and regions) anew, or only its points moved (a dab). */
  async function redraw(D, what = 'mesh') {
    const full = D?.mesh;
    if (!full) {
      if (view) holder.remove(view), view.geometry.dispose();
      view = null;
      syncEdgeDecals(null);
      return;
    }
    const useLod = (panel?.previewLevel?.() ?? 0) > 0 && lodMesh;
    // (a remesh's preview in the object's place, its quad wire over it: objects/remesh.js, PLAN3 GQ)
    const pv = panel?.remeshPreview?.() ?? null;
    // (its modifier stack's result where no tool picks its faces, the focused boolean's tool as a wire: FEAT-143)
    const mv = !pv && !useLod ? (panel?.modifierView?.() ?? null) : null;
    const m = pv ? pv.mesh : useLod ? lodMesh : mv?.mesh ?? full;
    showRemeshWire(pv ?? mv?.ghost ?? null);
    const G = view?.geometry;
    const src = G?.userData.src;
    const explodeK = panel?.explodeValue?.() ?? 0;
    if (!pv && !useLod && !mv && what === 'dab' && !(explodeK > 0) && view && (src ? G.userData.of === m.pos : G.getAttribute('position').array === m.pos)) {
      // (its sharp edges split for drawing: each drawn vertex from its own in the mesh; the faces
      // round each drawn vertex are its smoothing group, so the normals stay creased as it moves)
      const A = G.getAttribute('position');
      if (src) for (let i = 0; i < src.length; i++) A.array.set(m.pos.subarray(src[i] * 3, src[i] * 3 + 3), i * 3);
      A.needsUpdate = true;
      view.geometry.computeVertexNormals();
      view.geometry.computeBoundingSphere();
      view.geometry.computeBoundingBox();
      if (regionSelected != null) highlightRegion(regionSelected);
      return;
    }
    await loadTexture(m);
    await loadRegionMaps(m);
    const now = () => (pv ? pv.mesh : useLod ? lodMesh : (panel?.modifierView?.()?.mesh ?? full));
    if (D.mesh !== full || m !== now()) return;
    const rm = await regionMats(m);
    if (D.mesh !== full || m !== now()) return;
    // (exploded: each piece moved out from the middle; the mesh itself unchanged)
    const dm = explodeK > 0 && !useLod && !mv ? explodedMesh(m, piecesOf(D.entry ?? panel.doc?.().entry, m), explodeK) : m;
    const g = toGeometry(dm, { crease: panel.crease() });
    g.userData.of = m.pos;
    g.computeBoundingBox();
    if (view) {
      view.geometry.dispose();
      view.geometry = g;
    } else {
      view = new THREE.Mesh(g, rm);
      view.castShadow = view.receiveShadow = true;
      holder.add(view);
    }
    // (a figure's variant shown in its place: PLAN3 HL)
    view.visible = !replaced();
    tools.applyView(view, rm);
    syncEdgeDecals(dm);
    tools.mesh(what);
    syncHitZones(D.entry);
    // (stood on the floor: once per object and each new start, not while sculpting)
    // (framed with its modifier stack's result, FEAT-143: a long array stays on screen; a change of the stack
    // frames again only when its result grows out of the view, so the orbit is kept while values are tuned)
    if (what !== 'stroke' && what !== 'regions' && what !== 'mask' && what !== 'undo' && what !== 'modifiers') {
      const B = meshBounds(full);
      holder.position.set(0, -B.min[1], 0);
      fit(D, stackFraming(B, mv ? meshBounds(m) : null));
    } else if ((what === 'modifiers' || what === 'undo') && mv) {
      const U = stackFraming(meshBounds(full), meshBounds(m));
      if (!framedWithin(U, framedBox)) fit(D, U);
    }
    syncGroom(D);
    syncHeadFace(D);
    // (its own lines and sails over it: objects/objCableTool.js)
    cables?.sync();
  }
  /* ---------------- the edge decals drawn (FEAT-366: objects/edgeDecals.js, render/edgeDecals.js; always, not by distance) ---------------- */
  let edgeGroup = null;
  function syncEdgeDecals(m) {
    if (edgeGroup) {
      holder.remove(edgeGroup);
      edgeGroup.dispose();
      edgeGroup = null;
    }
    if (!m || replaced()) return;
    edgeGroup = objectEdgeDecals(m, { always: true });
    if (edgeGroup) holder.add(edgeGroup);
  }
  /* ---------------- the hair pieces' groom drawn (FEAT-212: objects/hairGroom.js, operator/objectGroom.js) ---------------- */
  let groomGroup = null;
  function syncGroom(D) {
    if (groomGroup) {
      holder.remove(groomGroup);
      disposeObjectGroom(groomGroup);
      groomGroup = null;
    }
    const E = D?.entry;
    if (!E?.groom || !D.mesh || replaced()) return;
    const pieces = piecesOf(E, D.mesh);
    const live = D.groomLive;
    const stored = live ? { ...E.groom, regions: live.regions } : E.groom;
    // (its hair pieces, and since FEAT-422 the zones painted on any piece: objects/hairGroom.js objectHairOf)
    const H = objectHairOf(E, pieces, D.mesh, stored, live?.doc ?? null);
    if (!H) return;
    const grp = buildObjectGroom(D.mesh, H.G, H.hf);
    if (!grp) return;
    groomGroup = grp;
    holder.add(grp);
  }
  /* ---------------- the head piece's face played back (FEAT-213) ---------------- */
  let headPlayback = null;
  function syncHeadFace(D) {
    if (headPlayback) {
      disposeObjectHead(headPlayback);
      headPlayback = null;
    }
    const E = D?.entry;
    if (!E?.headFace || !D?.mesh || replaced()) return;
    const pieces = piecesOf(E, D.mesh);
    if (!headPiecesOf(E, pieces).size) return;
    const H = resolveObjectHead(E, pieces, D.mesh);
    // (a head with no morph targets opens its jaw by its vertices: headFace.js jawVertices, WP-LIPAUDIO)
    const handle = attachHeadPlayback(view, H, { loop: true, jaw: jawVertices(E, pieces, D.mesh) });
    if (handle) headPlayback = handle;
  }
  function fit(D, B) {
    if (regionSelected != null) highlightRegion(regionSelected);
    const key = `${D.entry?.id}:${B.size.map((v) => v.toFixed(2)).join(',')}`;
    if (fitted === key) return;
    fitted = key;
    // (a box from stackFraming is in the stage's frame already; else it stands on the floor)
    framedBox = B.framed ? B : null;
    const cy = B.framed ? B.center[1] : B.size[1] / 2;
    const r = Math.max(0.2, Math.hypot(...B.size) / 2);
    controls.target.set(B.center[0], cy, B.center[2]);
    camera.position.set(B.center[0] + r * 1.7, cy + r * 1.1, B.center[2] + r * 2.4);
    camera.near = r / 100;
    camera.far = r * 200;
    camera.updateProjectionMatrix();
    // (the studio's key's shadow sized to it: sharp on a cup, whole on a house)
    Object.assign(shade, { half: r * 2.5, near: r * 0.05, far: r * 20, normalBias: r * 0.02 });
    shade.at.set(B.center[0], cy, B.center[2]);
    controls.update();
  }

  /* ---------------- the brush on the surface ---------------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitAt(e) {
    if (!view) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObject(view, false)[0];
    if (!h) return null;
    const p = holder.worldToLocal(h.point.clone());
    const n = h.face.normal.clone();
    // (a face seen from behind: the brush on the side looked at)
    if (n.clone().transformDirection(view.matrixWorld).dot(ray.ray.direction) > 0) n.negate();
    return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], world: h.point, region: h.face.materialIndex ?? 0 };
  }
  /** The camera's ray through a pointer event (the groom's brushes), and its hit on the object in the object's frame. */
  function rayOfEvent(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  }
  function rayHit(R) {
    if (!view || !R) return null;
    ray.ray.origin.copy(R.origin);
    ray.ray.direction.copy(R.direction);
    const h = ray.intersectObject(view, false)[0];
    if (!h) return null;
    const p = holder.worldToLocal(h.point.clone());
    const n = h.face.normal.clone();
    if (n.clone().transformDirection(view.matrixWorld).dot(ray.ray.direction) > 0) n.negate();
    // (WP-FURBRUSH: the mesh's own triangle under it, when the view is drawn from the mesh: the piece the brush is on)
    const order = view.geometry.userData.order;
    const tri = order && Number.isInteger(h.faceIndex) ? order[h.faceIndex] ?? null : null;
    return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], world: h.point.toArray(), ...(tri != null ? { tri } : {}) };
  }
  function showRing(h) {
    const B = panel.brush;
    ring.visible = !!h;
    mirrorRing.visible = !!h && B.mirror && B.kind !== 'paint' ? true : !!h && B.mirror;
    if (!h) return (mirrorRing.visible = false);
    const place = (R, p, n) => {
      R.position.copy(holder.localToWorld(new THREE.Vector3(...p))).addScaledVector(new THREE.Vector3(...n), B.radius * 0.02);
      R.lookAt(R.position.clone().add(new THREE.Vector3(...n)));
      R.scale.setScalar(B.radius);
    };
    place(ring, h.p, h.n);
    if (B.mirror && !COAT_BRUSH.includes(B.kind) && Math.abs(h.p[0]) > 1e-4) place(mirrorRing, [-h.p[0], h.p[1], h.p[2]], [-h.n[0], h.n[1], h.n[2]]);
    else mirrorRing.visible = false;
    const lay = LAYER_BRUSH.includes(B.kind) ? panel.layerCtx && pickedLayer(panel.doc().mesh?.regions[B.region], B.region) : null;
    ring.material.color.set(B.kind === 'paint' ? panel.doc().mesh?.regions[B.region]?.color ?? '#ff9a4a' : B.kind === 'mask' || B.kind === 'unmask' ? '#6fb3ff' : B.kind === 'layerErase' || B.kind === 'coatErase' ? '#ff5a5a' : B.kind === 'coatIvy' ? '#4f8a2c' : B.kind === 'coatBoulders' ? '#a09888' : lay ? lay.color : '#ff9a4a');
  }
  let stroking = null, grooming = false;
  // (the material layers' brushes, PLAN3 GE: the picked layer's mask painted, erased; its decal placed)
  const LAYER_BRUSH = ['layer', 'layerErase', 'decal', ...COAT_BRUSH];
  const brushNow = (e) => {
    const B = { ...panel.brush };
    if (e.shiftKey && B.kind !== 'paint' && !LAYER_BRUSH.includes(B.kind)) B.kind = 'smooth';
    else if (e.ctrlKey || e.metaKey) B.kind = { push: 'pull', pull: 'push', mask: 'unmask', unmask: 'mask', inflate: 'pinch', pinch: 'inflate', layer: 'layerErase', layerErase: 'layer' }[B.kind] ?? B.kind;
    return B;
  };
  // (the layers drawn again while painting: one bake at a time, the latest dab's after it)
  let lpBusy = false, lpAgain = false;
  async function layerRedraw(D) {
    if (lpBusy) return void (lpAgain = true);
    lpBusy = true;
    try {
      await redraw(D, 'regions');
    } finally {
      lpBusy = false;
      if (lpAgain) (lpAgain = false), layerRedraw(panel.doc());
    }
  }
  // (Physics › Push it armed: a click on the object pushes there, a drag from it sets the way and how hard — FEAT-382)
  let pushDrag = null;
  const pushRay = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray;
  };
  const toLocal = (w) => holder.worldToLocal(w.clone());
  // (where the left button went down: a release far from it was a drag of the view, not a click on an element)
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => e.button === 0 && (downAt = [e.clientX, e.clientY]));
  const wasClick = (e) => !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < FORCE_RULES.push.dragPx;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (panel?.pushArmed?.() && !forces.busy() && !forces.pick(pushRay(e))) {
      const h = hitAt(e);
      if (h) {
        canvas.setPointerCapture?.(e.pointerId);
        pushDrag = { h, x: e.clientX, y: e.clientY, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), h.world), end: null };
        return;
      }
    }
    const D = panel.doc();
    const sec = panel.active();
    if (sec === 'groom') {
      if (panel.groomDown?.(rayOfEvent(e))) {
        canvas.setPointerCapture?.(e.pointerId);
        grooming = true;
        controls.enabled = false;
      }
      return;
    }
    if (!D.sculpt || (sec !== 'sculpt' && sec !== 'materials')) return;
    const h = hitAt(e);
    if (!h) return;
    canvas.setPointerCapture?.(e.pointerId);
    D.sculpt.begin();
    stroking = { last: h, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), h.world), lastWorld: h.world.clone(), dist: 0 };
    dab(e, h);
  });
  function dab(e, h) {
    const D = panel.doc();
    const B = brushNow(e);
    // (a coating's brush, FEAT-309: objects/coatingPanel.js)
    if (COAT_BRUSH.includes(B.kind)) return void (panel.coatDab?.(B, h) && layerRedraw(D));
    if (LAYER_BRUSH.includes(B.kind)) return void (panel.layerDab(B, h) && layerRedraw(D));
    const changed = D.sculpt.stroke(B, h);
    if (changed.size) redraw(D, B.kind === 'paint' ? 'regions' : B.kind === 'mask' || B.kind === 'unmask' ? 'mask' : 'dab');
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!panel) return;
    // (the 🔌 Lines tool on: where a click would tie, previewed)
    if (cables?.wants() && !stroking) cables.hover(hitAt(e) ?? cables.pickRay(pushRay(e)));
    if (pushDrag) {
      const q = pushRay(e).ray.intersectPlane(pushDrag.plane, new THREE.Vector3());
      const px = Math.hypot(e.clientX - pushDrag.x, e.clientY - pushDrag.y);
      pushDrag.end = q ? toLocal(q).toArray() : null;
      const P = pushOfDrag(pushDrag.h.p, pushDrag.end, { px });
      forces.preview(P ? pushDrag.h.p : null, P?.direction, P?.strength);
      return;
    }
    const sec = panel.active();
    if (grooming) {
      panel.groomMove?.(rayOfEvent(e));
      return;
    }
    if (stroking) {
      const D = panel.doc();
      const B = brushNow(e);
      if (B.kind === 'grab') {
        // the grab: what it took moved with the mouse, on a plane facing the view
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const q = ray.ray.intersectPlane(stroking.plane, new THREE.Vector3());
        if (!q) return;
        const a = holder.worldToLocal(stroking.lastWorld.clone()), b = holder.worldToLocal(q.clone());
        stroking.lastWorld.copy(q);
        D.sculpt.stroke(B, { ...stroking.last, d: [b.x - a.x, b.y - a.y, b.z - a.z] });
        redraw(D, 'dab');
        return;
      }
      const h = hitAt(e);
      showRing(h);
      if (!h) return;
      // (dabs a quarter of the radius apart along the stroke)
      const d = Math.hypot(h.p[0] - stroking.last.p[0], h.p[1] - stroking.last.p[1], h.p[2] - stroking.last.p[2]);
      if (d < B.radius * 0.25) return;
      stroking.last = h;
      dab(e, h);
      return;
    }
    showRing(sec === 'sculpt' || sec === 'materials' ? hitAt(e) : null);
  });
  const endStroke = () => {
    if (grooming) {
      grooming = false;
      controls.enabled = true;
      panel.groomUp?.();
      return;
    }
    if (!stroking) return;
    stroking = null;
    const D = panel.doc();
    const split = D.sculpt.end();
    panel.invalidateLod?.();
    redraw(D, split ? 'stroke' : 'regions');
    panel.touch();
    panel.redraw();
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('pointerleave', () => !stroking && showRing(null));
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    panel.openObjectContextMenu?.(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    // (Physics › Push it: pushed where it was clicked, or along the drag)
    if (pushDrag) {
      const D = pushDrag;
      pushDrag = null;
      forces.preview(null);
      const drag = pushOfDrag(D.h.p, D.end, { px: Math.hypot(e.clientX - D.x, e.clientY - D.y) });
      const viewDir = holder.worldToLocal(camera.position.clone().add(pushRay(e).ray.direction)).sub(holder.worldToLocal(camera.position.clone())).normalize().toArray();
      const P = panel.pushOf?.(D.h, { drag, viewDir });
      if (P) testForce(P);
      return;
    }
    // (a force element clicked: on or off — FEAT-382; the gizmo just let go is not a click)
    if (panel?.active?.() === 'physics' && !forces.busy() && wasClick(e)) {
      const id = forces.pick(pushRay(e));
      if (id) {
        forces.select(id);
        const E = forceSet.toggle(objId(), id);
        panel.say?.(`${E.on ? '●' : '○'} ${id}: ${E.on ? 'on (it pushes the object)' : 'off'}.`);
        return;
      }
    }
    // (Physics › 🔌 Lines: a click on a part ties the line there, a drag turns the view; WP-OBJCABLE)
    if (cables?.wants()) {
      if (wasClick(e)) cables.click(hitAt(e) ?? cables.pickRay(pushRay(e)), e);
      return;
    }
    // (Physics › Splat it: a click throws it there)
    if (splat.wants()) {
      const h = hitAt(e);
      if (h) splat.click(h);
      return;
    }
    if (!hitMeshes.length) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hitMeshes, false)[0];
    if (!hit) return;
    hitZoneSelected = hit.object.userData.hitZoneId;
    syncHitZones(panel.doc().entry);
    opts.onHitZoneSelect?.(hitZoneSelected);
  });
  addEventListener('keydown', (e) => {
    if (!shown || document.body.dataset.module !== 'objects') return;
    // (typing in a text field: its own; a drop-down, a slider, a box just changed keep Ctrl+Z for the object)
    const ae = document.activeElement;
    if (ae?.tagName === 'TEXTAREA' || ae?.isContentEditable || (ae?.tagName === 'INPUT' && !/^(range|checkbox|radio|color|button|submit|file)$/.test(ae.type))) return;
    if (cables?.key(e)) return void e.preventDefault();
    if (tools.key(e)) return void e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') (e.preventDefault(), e.shiftKey ? panel.redo() : panel.undo());
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') (e.preventDefault(), panel.redo());
  });

  function resize() {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight - RIG_LAYOUT.bar;
    // (the drawing buffer the canvas's size on the screen times its pixel ratio: a browser zoom or a
    // window moved to another screen changes the ratio)
    sv.setSize(w, h);
    camera.aspect = w / h;
    // (framed between the docks open: a dock folded to its tab gives the view its room)
    if (panel) frameBetweenDocks(camera, root, [panel.el.list, panel.el.props], w, h);
    else camera.updateProjectionMatrix();
  }
  let lastT = 0;
  function loop() {
    if (!shown) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.1, lastT ? (now - lastT) / 1000 : 0);
    lastT = now;
    tickAnimatedTextures(dt);
    splat.tick(dt);
    forces.tick(dt);
    // (WP-ANATOMY2: a creature object's anatomy view: its skin and x-ray)
    objAnatomy?.update();
    // (a creature's coat shown with its fur: its renderer's frame, its rung by the camera's distance; framed once drawn)
    if (look.fur) {
      coatFur.update(dt, camera.position);
      const b = look.furFit ? coatFur.box() : null;
      if (b) (look.furFit = false), fit({ entry: { id: `${look.coatId}~coat:${look.coat}` } }, { size: b.getSize(new THREE.Vector3()).toArray(), center: b.getCenter(new THREE.Vector3()).toArray() });
    }
    // (another object opened: its own force elements)
    if (forcesFor !== objId()) (forcesFor = objId()), forces.sync(), (fieldCache = null), applyField(true);
    controls.update();
    renderer.render(scene, camera);
  }

  let objAnatomy = null;
  const objAnat = () => (objAnatomy ??= anatomyGroup({
    target: () => {
      const E = panel?.doc?.()?.entry;
      const g = look.variant ?? (look.fur ? coatFur.group : view);
      return E?.design?.creature && g ? { group: g, label: E.name ?? E.design.creature } : null;
    },
    camera: () => camera,
    controls: () => controls,
  }));
  leftForTool(controls, canvas, (e) => {
    const D = panel?.doc?.();
    const sec = panel?.active?.();
    if (panel?.active?.() === 'physics' && forces.pick(pushRay(e))) return true;
    if (panel?.pushArmed?.() && hitAt(e)) return true;
    if (splat.wants() && hitAt(e)) return true;
    if (cables?.wants() && (hitAt(e) || cables.pickRay(pushRay(e)))) return true;
    if (sec === 'groom' && hitAt(e)) return true;
    if (D?.sculpt && (sec === 'sculpt' || sec === 'materials') && hitAt(e)) return true;
    return !!tools?.wantsLeft?.(e);
  });
  // the Splat tool (FEAT-197: objects/splatTool.js): its stand-in in the object's place while on
  const splat = objectSplat({ camera, view: () => view, doc: () => panel?.doc?.(), say: (t) => panel?.say?.(t), onArm: () => panel?.pushArmed?.() && panel.armPush(false) });
  // the 🔌 Lines tool (WP-OBJCABLE: objects/objCableTool.js): the object's own lines and sails, kept on its entry
  cables = objectCables({
    holder,
    doc: () => panel?.doc?.(),
    save: (patch) => panel?.saveMeta?.(patch),
    say: (t) => panel?.say?.(t),
    onArm: () => (panel?.pushArmed?.() && panel.armPush(false), splat.wants() && splat.arm?.(false)),
  });
  let forcesFor = null;
  forces = forceStage({
    scene, holder, camera, renderer, controls, set: forceSet, objectId: objId,
    onEdit: (id, end) => end && panel?.forcesChanged?.(),
    objectSize: () => {
      const m = panel?.doc?.()?.mesh;
      return m ? Math.max(0.1, Math.hypot(...meshBounds(m).size)) : 1;
    },
  });
  // (the panel's list drawn again on a change, not on each step of a gizmo's drag: once it is let go)
  forceSet.onChange((id, what) => (forces.sync(), applyField(), what !== 'set' && panel?.forcesChanged?.()));
  const tools = stageTools({ scene, camera, renderer, canvas, holder, root, panel: () => panel, view: () => view, sv, hitAt, redraw: (D, what) => redraw(D, what) });
  panel = mountObjectsPanel(root, {
    ...opts,
    thumb: opts.thumb ?? (opts.renderThumb ? thumbOf(opts.renderThumb) : null),
    download: opts.download ?? download,
    onMesh: (D, what) => Promise.resolve(what === 'layers' ? layerRedraw(D) : redraw(D, what)).then(() => forcesOn() && applyField(true)),
    // (its regions' material layers baked into the .glb it is kept as: objects/layerTextures.js)
    layerMaps: opts.layerMaps ?? ((mesh) => layerMaps(mesh)),
    onLod: (level) => void previewLod(level),
    onObject: (E) => opts.onObject?.(E),
    // (one of its looks picked in the panel: shown here, PLAN3 HL)
    onLook: (E, key) => void (look.pending = setLook(E, key)),
    // (one of a creature's coats picked: drawn here with its groom's fur, FEAT-275, WP-COATS2)
    onCoat: (E, key, shown = key) => void (look.pending = setCoat(E, shown)),
    onHitZoneSelect: (id) => {
      hitZoneSelected = id;
      syncHitZones(panel.doc().entry);
      opts.onHitZoneSelect?.(id);
    },
    onRegionSelect: (k) => (highlightRegion(k), opts.onRegionSelect?.(k)),
    testForce,
    splatTool: splat,
    cableTool: cables,
    // (the camera's way, the Push it's "into the surface" off a click: the hit zone's push)
    viewDir: () => camera.getWorldDirection(new THREE.Vector3()).toArray(),
    // (the force elements: the panel's 🌬 Forces in the view group — FEAT-382)
    forceField: {
      list: () => forceSet.of(objId()),
      add: (type) => {
        const m = panel?.doc?.()?.mesh;
        const L = forceSet.of(objId());
        const B = m ? meshBounds(m) : null;
        const E = forceSet.add(objId(), placeElement(type, B, L.length));
        forces.select(E.id);
        return E;
      },
      toggle: (id) => forceSet.toggle(objId(), id),
      remove: (id) => forceSet.remove(objId(), id),
      select: (id) => forces.select(id),
      selected: () => forces.selected(),
      mode: (m) => forces.mode(m),
      kept: 'session',
    },
    hitZoneTool: (mode) => {
      if (!hitZoneSelected) return;
      hitGizmo.setMode(mode === 'scale' ? 'scale' : 'translate');
      hitGizmo.enabled = true;
      hitGizmo.getHelper().visible = true;
    },
    // (a dock folded or shown: the view framed again)
    onLayout: () => shown && resize(),
    // (WP-ANATOMY2, FEAT-439 stage 2: a creature object's 🦴 Anatomy view, as a person's: no anatomy data for an animal yet,
    // so its skin and the x-ray fade its mesh (or its look's variant drawn in its place) and the group says so; ui/anatomyGroup.js)
    anatomyGroup: (E) => (E?.design?.creature ? objAnat().el : null),
    onSection: (k) => (tools.section(k), k !== 'physics' && cables?.wants() && cables.arm(false), forces.show(k === 'physics'), (fieldCache = null), applyField(true), opts.onSection?.(k)),
    onGroomLive: (D) => syncGroom(D),
    onHeadLive: (D) => syncHeadFace(D),
    groomScene: () => ({ scene, camera }),
    groomPick: (R) => rayHit(R),
    onTool: (what) => tools.tool(what),
    lookThumb: (look) => tools.lookThumb(look),
    previewLook: (look, k) => tools.previewLook(look, k),
  });
  tools.section(panel.active());
  forces.show(panel.active() === 'physics');
  addEventListener('resize', resize);
  // (and when the stage's own box changes size: the docks, the bar's rows, shown after being hidden)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => shown && resize()).observe(root);

  return {
    panel,
    ready: panel.ready,
    show() {
      shown = true;
      root.hidden = false;
      resize();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    },
    hide() {
      shown = false;
      cancelAnimationFrame(raf);
      ring.visible = mirrorRing.visible = false;
      panel.flush();
    },
    select: (id) => panel.select(id),
    /** One of its looks shown and placed (objects/objectLooks.js; null its default): → the look shown, once drawn. */
    setLook: (key) => (panel.setLook(key), look.pending),
    /** The look shown: { key, maps (parts), variant (drawn in its place) }. */
    lookShown: () => ({ key: look.key, maps: [...look.maps.keys()], variant: look.variant?.name ?? null, meshShown: !!view?.visible }),
    /** The coat shown (WP-COATS2): { coat, fur (drawn with its groom's fur), kind (its renderer: animals, dogs, apes), tinted (its parts tinted: no renderer draws it) }. */
    coatShown: () => ({ coat: look.coat, fur: look.fur, kind: look.fur ? coatFur.kind : null, tinted: Object.keys(look.coatColors).length > 0 }),
    /** The coat's fur group (WP-COATS2: objects/coatPreview.js; the captures, the tests). */
    coatFur: () => coatFur,
    section: (k) => panel.section(k),
    selectHitZone: (id) => {
      hitZoneSelected = id;
      syncHitZones(panel.doc().entry);
    },
    testForce,
    /** The force elements (FEAT-382): their set (per object, this session), drawn, the field shown. */
    forces: { set: forceSet, stage: forces, apply: () => applyField(true), objectId: objId },
    /** The Splat tool (objects/splatTool.js: Physics › Splat it; the assistant's splat on an object). */
    splat,
    /** The 🔌 Lines tool (objects/objCableTool.js: Physics › 🔌 Lines and sails; WP-OBJCABLE). */
    cables,
    /** A dab where the view's pixel (x, y) falls (the captures): { p, n } or null. */
    dabAt(x, y, brush = {}) {
      const r = canvas.getBoundingClientRect();
      const e = { clientX: r.left + x, clientY: r.top + y };
      const h = hitAt(e);
      if (!h) return null;
      const D = panel.doc();
      D.sculpt.begin();
      for (let k = 0; k < (brush.times ?? 1); k++) D.sculpt.stroke({ ...panel.brush, ...brush }, h);
      D.sculpt.end();
      redraw(D, 'stroke');
      panel.touch();
      return h;
    },
    tools,
    /** The blueprint view (FEAT-1: the film's blueprint style over this stage's picture) on or off. */
    setBlueprint(on = true) {
      sv.blueprint = !!on;
      return sv.blueprint;
    },
    camera,
    canvas,
    controls,
    renderer,
    /** The object's head playback handle, when a head face is playing on the stage. */
    headPlayback: () => headPlayback,
    /** Sync the head face's playback on the stage (called on redraw). */
    syncHeadFace: (D) => syncHeadFace(D ?? panel?.doc?.()),
    /** The object's mesh drawn (the captures: its materials). */
    view: () => view,
    /**
     * A mesh shown in the object's place (the assistant's preview of an edit, PLAN3 GE: editor/assistantObjects.js);
     * null: the object as it is again.
     */
    async previewMesh(m) {
      await redraw(m ? { mesh: m } : panel.doc(), 'regions');
    },
    frame: () => renderer.render(scene, camera),
  };
}

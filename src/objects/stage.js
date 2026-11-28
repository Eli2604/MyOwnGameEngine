/**
 * The 📦 Objects module's stage (editor/editor.js mounts it as the Groups' is): the object picked on a
 * turntable of ground, drawn from its mesh (objects/design.js: its regions' colours, a scan's colours,
 * a photo's texture), the brush on its surface (a ring along it): left drag sculpts or paints with the
 * panel's brush (objects/sculptMesh.js), the right button turns the view, the wheel zooms; Shift
 * smooths, Ctrl turns push into pull (and back). Ctrl+Z / Ctrl+Y undo and redo.
 *
 * Its panels (src/objects/panel.js) follow the editor's layout rule: the object and its regions in the
 * left dock, the section's panel in the right dock, the sections in the top bar's second row; the view
 * is framed between the docks.
 *
 *   const st = mountObjects(box, { toolbar, store, objectId, onObject(E), place(E) });
 *   st.show(); st.hide(); st.select(id); st.panel
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mountObjectsPanel } from './panel.js';
import { toGeometry, meshBounds } from './design.js';
import { download } from './glb.js';
import { placedModel } from '../models/meshTools.js';
import { DOCK_CSS, RIG_LAYOUT } from '../rig/layout.js';

const CSS = `
.objst{${DOCK_CSS};background:#17191c;overflow:hidden}
.objst canvas.obj-view{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.objst .ed-props{right:8px;width:${RIG_LAYOUT.props - 16}px;max-height:calc(100vh - var(--bar-h) - 24px);overflow-y:auto;padding:8px;color:#eceae6;font:12.5px/1.4 system-ui,sans-serif}
.objst .ed-props .lab{font-weight:600;color:#ff9a4a;margin:10px 0 4px}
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
.objst .ed-props button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:4px 8px;font:inherit;cursor:pointer;text-align:left}
.objst .ed-props button.on{background:rgba(255,154,74,.25);box-shadow:inset 0 0 0 1px #ff9a4a}
.objst .ed-props button.big{background:#ff9a4a;color:#1a1208;font-weight:600;width:100%;text-align:center;margin:6px 0}
.objst .ed-props canvas.obj-photo{max-width:100%;border-radius:4px;margin:6px 0;cursor:crosshair;display:block}
.objst .ed-props .hint,.objst .ed-outliner .hint{color:#a9a6a0;font-size:11.5px}
.objst .ed-outliner .list button.on{color:#ffd27a}
.objst .ed-outliner .obj-status{color:#9ccc65;font-size:11.5px}
#modebar .objTabs{display:flex;gap:4px}
#modebar .obj-read{padding:0 8px;font:11px/1.2 ui-monospace,monospace;color:#a9a6a0;white-space:nowrap}
`;

let thumbFn = null;
async function thumbOf(root, E, imported = false) {
  thumbFn ??= (await import('../editor/modelLibraryUi.js')).renderThumb;
  return thumbFn(imported ? placedModel(root, E) : root);
}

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

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  // (the screen's own pixels, up to 2 a CSS pixel: one object on the screen, sharp; set again on each resize)
  const pixelRatio = () => Math.min(globalThis.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x24282e);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 500);
  camera.position.set(1.6, 1.3, 2.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  // (the left button is the brush's: the right turns, the middle pans)
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  scene.add(new THREE.HemisphereLight(0xe8eef5, 0x3a3630, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // (no acne on a sculpted surface's gentle slopes)
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 0.8);
  rim.position.set(-4, 3, -3);
  scene.add(rim);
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

  let shown = false, raf = 0, panel = null, fitted = null;

  function regionMats(m) {
    for (const q of mats) q.dispose();
    mats = m.regions.map((r) => {
      // (a region's own colour map, an imported model's texture kept; else the photo over all)
      const own = r.map?.data && m.uv ? regionTex.get(r.map.data) ?? null : null;
      const map = own ?? texture;
      return new THREE.MeshStandardMaterial({ color: own ? r.color : map || m.col ? 0xffffff : r.color, map, vertexColors: !!m.col, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
    });
    return mats;
  }
  // the regions' own maps, by their bytes (decoded once)
  const regionTex = new Map();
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
    const want = new Set(m.regions.map((r) => r.map?.data).filter(Boolean));
    for (const [d, t] of regionTex) if (!want.has(d)) (t.dispose(), regionTex.delete(d));
    for (const r of m.regions)
      if (r.map?.data && !regionTex.has(r.map.data)) {
        const t = await imageTexture(r.map, true).catch(() => null);
        if (t) regionTex.set(r.map.data, t);
      }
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
  /** The mesh drawn again: its faces (and regions) anew, or only its points moved (a dab). */
  async function redraw(D, what = 'mesh') {
    const m = D?.mesh;
    if (!m) {
      if (view) holder.remove(view), view.geometry.dispose();
      view = null;
      return;
    }
    const G = view?.geometry;
    const src = G?.userData.src;
    if (what === 'dab' && view && (src ? G.userData.of === m.pos : G.getAttribute('position').array === m.pos)) {
      // (its sharp edges split for drawing: each drawn vertex from its own in the mesh; the faces
      // round each drawn vertex are its smoothing group, so the normals stay creased as it moves)
      const A = G.getAttribute('position');
      if (src) for (let i = 0; i < src.length; i++) A.array.set(m.pos.subarray(src[i] * 3, src[i] * 3 + 3), i * 3);
      A.needsUpdate = true;
      view.geometry.computeVertexNormals();
      view.geometry.computeBoundingSphere();
      view.geometry.computeBoundingBox();
      return;
    }
    await loadTexture(m);
    await loadRegionMaps(m);
    if (D.mesh !== m) return;
    const g = toGeometry(m, { crease: panel.crease() });
    g.userData.of = m.pos;
    g.computeBoundingBox();
    if (view) {
      view.geometry.dispose();
      view.geometry = g;
      view.material = regionMats(m);
    } else {
      view = new THREE.Mesh(g, regionMats(m));
      view.castShadow = view.receiveShadow = true;
      holder.add(view);
    }
    // (stood on the floor: once per object and each new start, not while sculpting)
    if (what !== 'stroke' && what !== 'regions' && what !== 'mask' && what !== 'undo') {
      const B = meshBounds(m);
      holder.position.set(0, -B.min[1], 0);
      fit(D, B);
    }
  }
  function fit(D, B) {
    const key = `${D.entry?.id}:${B.size.map((v) => v.toFixed(2)).join(',')}`;
    if (fitted === key) return;
    fitted = key;
    const r = Math.max(0.2, Math.hypot(...B.size) / 2);
    controls.target.set(B.center[0], B.size[1] / 2, B.center[2]);
    camera.position.set(B.center[0] + r * 1.7, B.size[1] / 2 + r * 1.1, B.center[2] + r * 2.4);
    camera.near = r / 100;
    camera.far = r * 200;
    camera.updateProjectionMatrix();
    // (the sun's shadow sized to it: sharp on a cup, whole on a house)
    const s = r * 2.5;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: r * 0.05, far: r * 20 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.position.set(B.center[0] + r * 3, r * 6, B.center[2] + r * 4);
    sun.target.position.set(B.center[0], 0, B.center[2]);
    sun.shadow.normalBias = r * 0.02;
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
    return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], world: h.point };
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
    if (B.mirror && Math.abs(h.p[0]) > 1e-4) place(mirrorRing, [-h.p[0], h.p[1], h.p[2]], [-h.n[0], h.n[1], h.n[2]]);
    else mirrorRing.visible = false;
    ring.material.color.set(B.kind === 'paint' ? panel.doc().mesh?.regions[B.region]?.color ?? '#ff9a4a' : B.kind === 'mask' || B.kind === 'unmask' ? '#6fb3ff' : '#ff9a4a');
  }
  let stroking = null;
  const brushNow = (e) => {
    const B = { ...panel.brush };
    if (e.shiftKey && B.kind !== 'paint') B.kind = 'smooth';
    else if (e.ctrlKey || e.metaKey) B.kind = { push: 'pull', pull: 'push', mask: 'unmask', unmask: 'mask', inflate: 'pinch', pinch: 'inflate' }[B.kind] ?? B.kind;
    return B;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const D = panel.doc();
    const sec = panel.active();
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
    const changed = D.sculpt.stroke(B, h);
    if (changed.size) redraw(D, B.kind === 'paint' ? 'regions' : B.kind === 'mask' || B.kind === 'unmask' ? 'mask' : 'dab');
  }
  canvas.addEventListener('pointermove', (e) => {
    if (!panel) return;
    const sec = panel.active();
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
    if (!stroking) return;
    stroking = null;
    const D = panel.doc();
    const split = D.sculpt.end();
    redraw(D, split ? 'stroke' : 'regions');
    panel.touch();
    panel.redraw();
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('pointerleave', () => !stroking && showRing(null));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (!shown || document.body.dataset.module !== 'objects') return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') (e.preventDefault(), e.shiftKey ? panel.redo() : panel.undo());
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') (e.preventDefault(), panel.redo());
  });

  function resize() {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight - RIG_LAYOUT.bar;
    // (the drawing buffer the canvas's size on the screen times its pixel ratio: a browser zoom or a
    // window moved to another screen changes the ratio)
    if (renderer.getPixelRatio() !== pixelRatio()) renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const dl = RIG_LAYOUT.gap * 2 + RIG_LAYOUT.outliner, dr = RIG_LAYOUT.props + RIG_LAYOUT.gap * 2;
    if (w > dl + dr + 200) camera.setViewOffset(w, h, (dr - dl) / 2, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function loop() {
    if (!shown) return;
    raf = requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
  }

  panel = mountObjectsPanel(root, {
    ...opts,
    thumb: opts.thumb ?? thumbOf,
    download: opts.download ?? download,
    onMesh: (D, what) => redraw(D, what),
    onObject: (E) => opts.onObject?.(E),
  });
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
    section: (k) => panel.section(k),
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
    camera,
    controls,
    renderer,
    frame: () => renderer.render(scene, camera),
  };
}

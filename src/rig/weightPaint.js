/**
 * The weights brush on the Rig's stage (FEAT-175): the skinned figure of a rig of its own skeleton (render/riggedObject.js
 * 'skeleton', the bat's) painted where the pointer drags over it, its weights shown as a heat colour of the bone picked
 * (rig/skinWeights.js: blue none … red all). The Skeleton & IK section of the workbench (rig/rigWorkbenchPanel.js)
 * picks the bone, the mode (add, subtract, smooth, normalize), the radius (a share of the object's size), the strength
 * and the falloff, turns the brush on and off and keeps the weights in the rig file.
 *
 *   const W = mountWeightPaint({ renderer, camera, figure: () => F | null });   (also globalThis.__rigWeights)
 *   W.ready → true when a painted figure is on the stage;  W.bones() → its bones' names
 *   W.set({ bone, mode, radius, strength, falloff });  W.paint(on) (the brush and the heat colours);  W.heat(on)
 *   W.dab({ x, y } (canvas px) | { center: [x, y, z] (its frame) }) → vertices changed
 *   W.normalizeAll();  W.byNearness() (made again from the bones);  W.encode() → the rig file's weights
 *   W.skeleton(S, weights)  (the skeleton edited: the figure's bones made again, its painted weights kept by name)
 *   W.summary() → { bones: { name: vertices it holds most of }, fromFile }
 */
import * as THREE from 'three';
import { paintWeights, normalizeSkin, heatColours, weightSummary, encodeWeights, autoWeights, boneSegments } from './skinWeights.js';
import { applySkin, setSkeleton } from '../render/riggedObject.js';

export function mountWeightPaint({ renderer, camera, figure }) {
  const opt = { bone: 0, mode: 'add', radius: 0.12, strength: 0.4, falloff: 'smooth' };
  let painting = false, heatOn = false, down = false, last = null;
  const heatMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  heatMat.name = 'rigWeights.heat';
  const F = () => {
    const f = figure?.();
    return f?.rigKind === 'skeleton' && f.skin && f.skinMeshes?.length ? f : null;
  };
  /** Its size (m: the largest side of its points' box): the brush's radius is a share of it. */
  const sizeOf = (f) => {
    if (f.__size) return f.__size;
    const p = f.skinPos, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[i + k])), (hi[k] = Math.max(hi[k], p[i + k]));
    return (f.__size = Math.max(1e-3, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
  };
  function showHeat() {
    const f = F();
    if (!f) return;
    for (const sm of f.skinMeshes) {
      if (heatOn) {
        const at = sm.userData.skinAt, n = sm.geometry.getAttribute('position').count;
        const all = heatColours(f.skin, opt.bone);
        let C = sm.geometry.getAttribute('color');
        if (!C || C.count !== n) sm.geometry.setAttribute('color', (C = new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)));
        C.array.set(all.subarray(at * 3, (at + n) * 3));
        C.needsUpdate = true;
        if (sm.material !== heatMat) (sm.userData.matBefore = sm.material), (sm.material = heatMat);
      } else if (sm.userData.matBefore) {
        sm.material = sm.userData.matBefore;
        delete sm.userData.matBefore;
      }
    }
  }
  const ray = new THREE.Raycaster();
  /** The bind place (its own frame) under a point of the canvas, or null. */
  function bindAt(x, y) {
    const f = F();
    if (!f) return null;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(f.skinMeshes, false)[0];
    if (!hit?.face) return null;
    const at = hit.object.userData.skinAt, P = f.skinPos;
    const b = hit.barycoord ?? new THREE.Vector3(1 / 3, 1 / 3, 1 / 3);
    const ids = [hit.face.a, hit.face.b, hit.face.c];
    const w = [b.x, b.y, b.z];
    const c = [0, 0, 0];
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c[k] += w[j] * P[(at + ids[j]) * 3 + k];
    return c;
  }
  const api = {
    get ready() {
      return !!F();
    },
    get painting() {
      return painting;
    },
    get options() {
      return { ...opt };
    },
    bones: () => F()?.boneNames ?? [],
    set(o = {}) {
      const names = api.bones();
      if (o.bone !== undefined) opt.bone = typeof o.bone === 'string' ? Math.max(0, names.indexOf(o.bone)) : Math.max(0, Math.min(names.length - 1, o.bone | 0));
      if (o.mode && ['add', 'subtract', 'smooth', 'normalize'].includes(o.mode)) opt.mode = o.mode;
      if (Number.isFinite(+o.radius) && +o.radius > 0) opt.radius = Math.min(1, +o.radius);
      if (Number.isFinite(+o.strength)) opt.strength = Math.min(1, Math.max(0, +o.strength));
      if (o.falloff && ['smooth', 'linear', 'constant'].includes(o.falloff)) opt.falloff = o.falloff;
      showHeat();
      return api.options;
    },
    heat(on = !heatOn) {
      heatOn = !!on;
      showHeat();
      return heatOn;
    },
    paint(on = !painting) {
      painting = !!on && !!F();
      api.heat(painting);
      return painting;
    },
    /** One dab: at a point of the canvas (px) or a place of its own frame. */
    dab(q = {}) {
      const f = F();
      if (!f) return 0;
      const center = q.center ?? (q.x != null ? bindAt(q.x, q.y) : null);
      if (!center) return 0;
      // (what a bone gives up when it held a vertex alone: its parent's)
      const names = f.boneNames, b = f.rig.skeleton.bones.find((x) => x.name === names[opt.bone]);
      const fallback = Math.max(0, names.indexOf(b?.parent ?? names[0]));
      const n = paintWeights(f.skin, f.skinPos, { ...opt, ...(q.mode ? { mode: q.mode } : {}), center, radius: opt.radius * sizeOf(f), fallback });
      if (n) {
        applySkin(f);
        showHeat();
      }
      return n;
    },
    normalizeAll() {
      const f = F();
      if (!f) return false;
      normalizeSkin(f.skin);
      applySkin(f);
      showHeat();
      return true;
    },
    byNearness() {
      const f = F();
      if (!f) return false;
      f.skin = autoWeights(f.skinPos, boneSegments(f.rig.skeleton));
      f.skinFromFile = 0;
      applySkin(f);
      showHeat();
      return true;
    },
    encode() {
      const f = F();
      return f ? encodeWeights(f.skin, f.boneNames, { pos: f.skinPos }) : null;
    },
    summary() {
      const f = F();
      return f ? { bones: weightSummary(f.skin, f.boneNames), fromFile: f.skinFromFile ?? 0, vertices: f.skin.n } : null;
    },
    /** The skeleton edited in the workbench: the figure's bones made again, its painted weights kept by bone name. */
    skeleton(S, weights = null) {
      const f = F();
      if (!f || !S?.bones?.length) return false;
      const keep = weights ?? api.encode();
      setSkeleton(f, S, { weights: keep });
      opt.bone = Math.min(opt.bone, f.boneNames.length - 1);
      showHeat();
      return true;
    },
  };
  // (the brush takes the pointer before the stage's orbit does, while it paints)
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (ev) => {
    if (!painting || ev.button !== 0 || !F()) return;
    const n = api.dab({ x: ev.clientX, y: ev.clientY });
    if (!n) return; // (off the figure: the orbit turns the view)
    down = true;
    last = [ev.clientX, ev.clientY];
    ev.stopImmediatePropagation();
    ev.preventDefault();
  }, { capture: true });
  el.addEventListener('pointermove', (ev) => {
    if (!down) return;
    ev.stopImmediatePropagation();
    if (last && Math.hypot(ev.clientX - last[0], ev.clientY - last[1]) < 4) return;
    last = [ev.clientX, ev.clientY];
    api.dab({ x: ev.clientX, y: ev.clientY });
  }, { capture: true });
  const up = (ev) => {
    if (!down) return;
    down = false;
    ev.stopImmediatePropagation();
  };
  el.addEventListener('pointerup', up, { capture: true });
  el.addEventListener('pointercancel', up, { capture: true });
  globalThis.__rigWeights = api;
  return api;
}

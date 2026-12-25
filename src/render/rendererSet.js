/**
 * The renderers' one lifecycle (PLAN3 EA; docs/engine/engine-audit.md §3).
 *
 * Every renderer of the view registers once:
 *
 *   const set = new RendererSet();
 *   set.add('lamps', lampRenderer);                        // { setWorld(w)?, update(...)?, clear()?, dispose()? }
 *   set.add('shore', null, { setWorld: (w) => ... });      // a step of its own, in its place in the order
 *   set.setWorld(world);   // a scene change: each in the order added (setWorld(w), or clear() for one that is re-pointed in its update)
 *   set.dispose();         // the view gone: each one's dispose(), the last added first
 *
 * What a world built and left behind is freed in one place, whoever built it: `sweepGpu(roots, before)`
 * frees every geometry, material and texture that was drawn in the last world and is no longer in
 * any of the scenes after the new one is built (three makes them again when they are drawn again,
 * so a thing kept off the scene by its renderer and shown later still works). `gpuOf(roots)` lists
 * what a scene graph holds. A renderer that owns more (render targets, listeners, workers) keeps
 * them in an `Owned` (own(x) … free()), the base the renderers' own setWorld/dispose call.
 */
import { isRendererObject } from './gpuAdapter.js';

/** What a renderer holds that must be let go: geometries, materials, textures, render targets, listeners, timers, anything with dispose(). */
export class Owned {
  constructor() {
    this.items = [];
    this.listeners = [];
    this.timers = [];
  }
  /** Keep x (a geometry, material (and its maps), texture, render target, an Object3D's tree, anything with dispose()) to free later; returns x. */
  own(x) {
    if (x) this.items.push(x);
    return x;
  }
  /** addEventListener that free() takes off again. */
  listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this.listeners.push([target, type, fn, opts]);
    return fn;
  }
  /** setInterval that free() clears. */
  every(ms, fn) {
    const id = setInterval(fn, ms);
    this.timers.push(id);
    return id;
  }
  get size() {
    return this.items.length + this.listeners.length + this.timers.length;
  }
  free() {
    for (const x of this.items.splice(0)) freeThing(x);
    for (const [t, type, fn, opts] of this.listeners.splice(0)) t.removeEventListener(type, fn, opts);
    for (const id of this.timers.splice(0)) clearInterval(id);
  }
}

/** A material's textures (its maps and any texture uniforms). */
export function texturesOf(m, out = new Set()) {
  if (!m) return out;
  for (const k in m) {
    const v = m[k];
    if (v && v.isTexture) out.add(v);
  }
  const U = m.uniforms;
  if (U)
    for (const k in U) {
      const v = U[k]?.value;
      if (v && v.isTexture) out.add(v);
    }
  return out;
}

/** Free an object's geometries (and its instanced meshes' buffers) and take it off its parent; its materials are left (shared ones: the sweep frees those no longer drawn). */
export function freeGeometry(o) {
  if (!o) return;
  o.traverse((c) => {
    c.geometry?.dispose?.();
    if (c.isInstancedMesh || c.isBatchedMesh || c.isSkinnedMesh) freeMeshOwn(c);
  });
  o.parent?.remove(o);
}

/** Free one thing: an Object3D (its tree's geometries, materials, their textures), a geometry, material, texture, render target, or anything with dispose(). */
export function freeThing(x) {
  if (!x) return;
  if (x.isObject3D) {
    const { geos, mats, texs, objs } = gpuOf([x]);
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of texs) t.dispose();
    for (const o of objs) freeMeshOwn(o);
    x.parent?.remove(x);
    return;
  }
  if (x.isMaterial) for (const t of texturesOf(x)) if (!t.isRenderTargetTexture && !t.isFramebufferTexture && !t.isDepthTexture) t.dispose();
  x.dispose?.();
}

/** Everything the scene graphs under `roots` draw with: { geos, mats, texs, objs } (sets; objs: the instanced and skinned meshes, whose own buffers and bone textures are theirs). userData.keepGpu on an object or material keeps it (and what is under it) out. */
export function gpuOf(roots) {
  const geos = new Set(), mats = new Set(), texs = new Set(), objs = new Set();
  const visit = (o) => {
    if (o.userData?.keepGpu) return;
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) objs.add(o);
    if (o.geometry?.isBufferGeometry) geos.add(o.geometry);
    const M = o.material;
    if (M) for (const m of Array.isArray(M) ? M : [M]) if (m && !m.userData?.keepGpu) mats.add(m);
    for (const c of o.children) visit(c);
  };
  for (const r of roots) if (r) visit(r);
  for (const m of mats) texturesOf(m, texs);
  // (a texture only on the GPU (a render target's, a copy of the frame) cannot be sent again: never freed here)
  for (const t of texs) if (t.isRenderTargetTexture || t.isFramebufferTexture || t.isDepthTexture || t.userData?.keepGpu) texs.delete(t);
  return { geos, mats, texs, objs };
}

/**
 * Free what was drawn before (`before`: gpuOf of the scenes as the last world left them) and is no
 * longer under `roots` now. Returns the counts freed. The materials only with { materials: true }:
 * a material's program is shared by every material of its kind and kept by three while one uses it;
 * one let go here is compiled again the next time a scene draws its kind (seconds on D3D), and its
 * GPU memory is small: by default the geometries, textures and meshes' buffers only.
 */
export function sweepGpu(roots, before, { materials = false } = {}) {
  const now = gpuOf(roots);
  const n = { geos: 0, mats: 0, texs: 0, objs: 0 };
  for (const g of before.geos) if (!now.geos.has(g)) (g.dispose(), n.geos++);
  if (materials) for (const m of before.mats) if (!now.mats.has(m)) (m.dispose(), n.mats++);
  for (const t of before.texs) if (!now.texs.has(t)) (t.dispose(), n.texs++);
  for (const o of before.objs ?? []) if (!now.objs.has(o)) (freeMeshOwn(o), n.objs++);
  return n;
}

export class RendererSet {
  constructor() {
    this.list = [];
    this.byName = new Map();
  }
  /** Register a renderer once (opts.setWorld: its scene-change step instead of r.setWorld(w)). */
  add(name, r, opts = {}) {
    if (this.byName.has(name)) throw new Error(`renderer "${name}" registered twice`);
    const e = { name, r, setWorld: opts.setWorld ?? null };
    this.list.push(e);
    this.byName.set(name, e);
    return r;
  }
  get(name) {
    return this.byName.get(name)?.r;
  }
  has(r) {
    return this.list.some((e) => e.r === r);
  }
  get size() {
    return this.list.length;
  }
  /** A scene change: each in the order added. */
  setWorld(w) {
    // (what each took, ms: the slowest of a change of place, main.js areas; PLAN3 FS)
    const ms = (this.lastMs = {});
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    for (const e of this.list) {
      const t = now();
      if (e.setWorld) e.setWorld(w);
      else if (typeof e.r?.setWorld === 'function') e.r.setWorld(w);
      // (a render target found on the view is only disposed: its clear(renderer) is not a renderer's; since r187 three's PMREM is a cube render target, which has one)
      else if (typeof e.r?.clear === 'function' && !e.r.isRenderTarget) e.r.clear();
      const dt = now() - t;
      if (dt >= 1) ms[e.name] = Math.round(dt);
    }
  }
  /** The view gone: each one's dispose (the last added first). */
  dispose() {
    for (const e of this.list.slice().reverse()) e.r?.dispose?.();
    this.list.length = 0;
    this.byName.clear();
  }
}

/** The renderers among an object's own fields (a view's): what has update or setWorld or dispose and is not a three object. */
export function renderersOf(o, skip = new Set()) {
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    if (skip.has(k) || !v || typeof v !== 'object' || v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture || isRendererObject(v)) continue;
    if (Array.isArray(v) || v instanceof Map || v instanceof Set) continue;
    const proto = Object.getPrototypeOf(v);
    if (!proto || proto === Object.prototype) continue;
    if (typeof v.update === 'function' || typeof v.setWorld === 'function' || typeof v.dispose === 'function') out.push([k, v]);
  }
  return out;
}

/** An instanced or batched mesh's own buffers, a skinned mesh's bone texture (made again when drawn again). */
function freeMeshOwn(o) {
  if (o.isSkinnedMesh) o.skeleton?.dispose();
  else o.dispose?.();
}

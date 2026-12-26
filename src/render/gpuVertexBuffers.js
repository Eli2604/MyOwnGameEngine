import { InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };

/**
 * The vertex buffers a draw binds on the WebGPU path (FEAT-332, WP-GPUSWITCH4; docs/engine/rendering/renderer-core.md
 * "The WebGPU path"). WebGPU allows maxVertexBuffers (8 on most adapters) in a pipeline, one for each separate
 * attribute three binds; a draw over it makes an invalid pipeline that is never drawn (faces.html's ICT head: position,
 * normal, skinIndex, skinWeight and its aId, aG, aRest, aUV, aAO, nine; the hair cards: nine as well). WebGL has no such
 * limit (its attributes are 16 locations, not buffers): nothing here runs there.
 *
 * The guard packs, for the renderer only: the geometry keeps its own attributes (the CPU reads and writes their arrays
 * as ever: hairBuild.js, rig.js, sculptLayers.js…); the draws see some of them through one interleaved copy, kept in step
 * with them each frame by their versions. What is packed: the attributes the draw reads that are Float32 and not
 * normalized (their format, and so the WGSL already built for them, unchanged), the rules' `keep` (position, normal,
 * tangent: rewritten by the CPU most often) last; so the packed buffer is one where there were many.
 *
 *   vertexBufferLimitOf(renderer)            -> the device's maxVertexBuffers, else the rules' (WebGPU's default, 8)
 *   vertexBuffersOf(nodeAttributes, geometry, object, attrOf?)
 *                                            -> { count, names }: the distinct buffers a draw binds (as three's
 *                                               RenderObject.getAttributes), names: its geometry attributes read
 *   packFor(geometry, nodeAttributes, object, limit)
 *                                            -> the geometry's plan (packed attributes by name) or null: made or widened
 *                                               so the draw fits; { attrs: Map, data, names, sync(), fits }
 *   packedOf(geometry)                        -> its plan or null
 *   withPacked(geometry, fn)                  -> fn() with geometry.getAttribute giving the packed ones
 *   guardVertexBuffers(renderer, onSkip?)     -> the guard ({ packed, over }): every render object made by the renderer
 *                                               sees its geometry's packed attributes; installed once (openRenderer)
 *   guardSharedBindings(renderer)             -> three's Bindings.deleteForRender only for a render object whose
 *                                               bindings were made (see there): the writeBuffer fault
 *   guardBoneCounts(renderer)                 -> a skinned draw rebuilt when its object's skeleton has another count of
 *                                               bones than it was built for (the close rung's digit bones; WP-GPUSWITCH5)
 */
const PLANS = new WeakMap();

export const VERTEX_RULES = RULES.vertexBuffers;

/** The device's vertex buffers a pipeline (maxVertexBuffers), else the rules' (WebGPU's default). */
export const vertexBufferLimitOf = (r, rules = RULES) => r?.backend?.device?.limits?.maxVertexBuffers ?? rules.vertexBuffers.limit;

/** The buffer an attribute is drawn from (an interleaved one's data, else itself). */
const bufferOf = (a) => (a?.isInterleavedBufferAttribute ? a.data : a);

/**
 * The distinct vertex buffers a draw binds: each attribute its node build reads (a node's own, as a BufferAttributeNode's,
 * or the geometry's by name) by its buffer, as three's RenderObject.getAttributes. attrOf(name): the geometry's attribute
 * as the renderer sees it (default: the packed one if any). → { count, names (the geometry's read, in order) }.
 */
export function vertexBuffersOf(nodeAttributes, geometry, object = null, attrOf = null) {
  const look = attrOf ?? ((n) => packedOf(geometry)?.attrs.get(n) ?? geometry?.getAttribute?.(n));
  const bufs = new Set(), names = [];
  for (const na of nodeAttributes ?? []) {
    let a;
    if (na.node && na.node.attribute) a = na.node.getObjectAttribute?.(object);
    else {
      a = look(na.name);
      if (a !== undefined) names.push(na.name);
    }
    if (a !== undefined && a !== null) bufs.add(bufferOf(a));
  }
  return { count: bufs.size, names };
}

/** Whether an attribute can be packed: a plain Float32 vertex attribute, not normalized, not instanced, not storage. */
export function packable(a) {
  return !!a && a.isBufferAttribute === true && !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute && !a.isStorageBufferAttribute && a.array instanceof Float32Array && !a.normalized;
}

/** The geometry's plan or null. */
export const packedOf = (geometry) => (geometry ? PLANS.get(geometry) ?? null : null);

/** A plan: the named attributes of the geometry copied into one interleaved Float32 buffer, followed by their versions. */
function makePlan(geometry, names) {
  const src = names.map((n) => geometry.attributes[n]);
  const n = src[0].count;
  const offs = [];
  let stride = 0;
  for (const a of src) offs.push(stride), (stride += a.itemSize);
  const data = new InterleavedBuffer(new Float32Array(n * stride), stride);
  const attrs = new Map(names.map((nm, i) => [nm, new InterleavedBufferAttribute(data, src[i].itemSize, offs[i], false)]));
  const plan = { names, src, offs, stride, data, attrs, versions: src.map(() => -1), count: n };
  plan.copy = (i) => {
    const a = src[i], A = a.array, D = data.array, k = a.itemSize, o = offs[i];
    for (let v = 0; v < n; v++) for (let c = 0; c < k; c++) D[v * stride + o + c] = A[v * k + c];
  };
  /** In step with the geometry's own: a changed one copied (true: still valid; false: one replaced, re-plan). */
  plan.sync = () => {
    let changed = false;
    for (let i = 0; i < src.length; i++) {
      if (geometry.attributes[names[i]] !== src[i] || src[i].count !== n) return false;
      if (src[i].version !== plan.versions[i]) {
        plan.copy(i);
        plan.versions[i] = src[i].version;
        changed = true;
      }
    }
    if (changed) data.needsUpdate = true;
    return true;
  };
  plan.sync();
  return plan;
}

/**
 * The geometry's plan made or widened so a draw (its node attributes, on object) fits within limit: the packable ones it
 * reads go in, the rules' keep last and only as far as needed; the plan already there is kept if it covers them (a draw
 * reading fewer is drawn from the same copy). → the plan (fits: whether the draw now fits), or null where packing
 * would not help (fewer than two packable).
 */
export function packFor(geometry, nodeAttributes, object, limit, rules = RULES) {
  const V = rules.vertexBuffers;
  const old = packedOf(geometry);
  const { names } = vertexBuffersOf(nodeAttributes, geometry, object, (n) => geometry.getAttribute(n));
  const can = names.filter((n) => packable(geometry.attributes[n]));
  const keep = new Set(V.keep);
  const JOINED = {};
  const trial = (S) => vertexBuffersOf(nodeAttributes, geometry, object, (n) => (S.has(n) ? JOINED : geometry.getAttribute(n))).count;
  const floats = (S) => [...S].reduce((t, n) => t + geometry.attributes[n].itemSize, 0);
  const S = new Set([...(old?.names ?? []).filter((n) => can.includes(n)), ...can.filter((n) => !keep.has(n))]);
  for (const n of can.filter((n) => keep.has(n))) {
    if (trial(S) <= limit) break;
    S.add(n);
  }
  // (the joined buffer's stride within WebGPU's maxVertexBufferArrayStride)
  const U = new Set([...(old?.names ?? []), ...S]);
  for (const n of [...S].reverse()) {
    if (floats(U) * 4 <= V.maxStride) break;
    if (!old?.names.includes(n)) (S.delete(n), U.delete(n));
  }
  if (U.size < 2) return old;
  let plan = old;
  if (!old || [...U].some((n) => !old.names.includes(n)) || !old.sync()) {
    plan = makePlan(geometry, [...U]);
    PLANS.set(geometry, plan);
    plan.replaced = old ?? null;
  }
  plan.fits = trial(new Set(plan.names)) <= limit;
  return plan;
}

/** fn() with geometry.getAttribute giving the packed attributes (the renderer's view), then as it was. */
export function withPacked(geometry, fn) {
  const plan = packedOf(geometry);
  if (!plan) return fn();
  const own = Object.prototype.hasOwnProperty.call(geometry, 'getAttribute') ? geometry.getAttribute : undefined;
  const base = geometry.getAttribute;
  geometry.getAttribute = function (name) {
    return plan.attrs.get(name) ?? base.call(this, name);
  };
  try {
    return fn();
  } finally {
    if (own) geometry.getAttribute = own;
    else delete geometry.getAttribute;
  }
}

/**
 * Hook a render object (three's RenderObject, or one shaped as it: getAttributes, needsGeometryUpdate, geometry,
 * object, getNodeBuilderState): its attributes taken through its geometry's packed ones, the geometry packed first
 * when its draw is over the limit. g: the guard's record. → the render object.
 */
export function hookRenderObject(ro, limit, g = null, rules = RULES) {
  if (ro.__vertexGuard) return ro;
  ro.__vertexGuard = true;
  const getAttributes = ro.getAttributes;
  ro.getAttributes = function () {
    if (this.attributes !== null && this.attributes !== undefined) return this.attributes;
    const geometry = this.geometry;
    const nodeAttributes = this.getNodeBuilderState?.()?.nodeAttributes ?? [];
    const c = vertexBuffersOf(nodeAttributes, geometry, this.object);
    if (c.count > limit) {
      const plan = packFor(geometry, nodeAttributes, this.object, limit, rules);
      if (plan?.replaced) (g?.release?.(plan.replaced), (plan.replaced = null));
      const after = vertexBuffersOf(nodeAttributes, geometry, this.object).count;
      if (plan && g && !g.packed.includes(geometry)) g.packed.push(geometry);
      if (after > limit && g) {
        const m = this.material, name = m?.name || m?.type || 'a material';
        const msg = `${name}${this.object?.name ? ` on ${this.object.name}` : ''}: ${after} vertex buffers (the device allows ${limit}), not drawn`;
        if (!g.over.includes(msg)) {
          if (g.over.length < (rules.limits.keepSkipped ?? 20)) g.over.push(msg);
          for (const f of g.listeners) f(msg);
        }
      }
    }
    return withPacked(geometry, () => getAttributes.call(this));
  };
  // (three compares the attributes it drew with the geometry's by id each frame: the packed ones, or it would rebuild)
  const proto = Object.getPrototypeOf(ro);
  const desc = Object.getOwnPropertyDescriptor(proto, 'needsGeometryUpdate') ?? Object.getOwnPropertyDescriptor(ro, 'needsGeometryUpdate');
  if (desc?.get) {
    Object.defineProperty(ro, 'needsGeometryUpdate', {
      configurable: true,
      get() {
        const geo = this.geometry;
        const plan = packedOf(geo);
        // (a packed attribute replaced on the CPU: planned again, so the draw rebuilds with the new copy)
        if (plan && !plan.sync()) {
          PLANS.delete(geo);
          g?.release?.(plan);
          return true;
        }
        return withPacked(geo, () => desc.get.call(this));
      },
    });
  }
  return ro;
}

/**
 * The guard on a WebGPU renderer (after its init): every render object its RenderObjects make is hooked
 * (hookRenderObject), so a draw over the device's vertex buffers is drawn from a packed copy instead of failing its
 * pipeline. The copy is freed with its geometry. onSkip(msg): a draw still over (nothing packable). → { packed, over }.
 */
export function guardVertexBuffers(r, onSkip = null, rules = RULES) {
  const objs = r?._objects;
  if (!objs?.get) return null;
  let g = objs.__vertexGuard;
  if (!g) {
    const freeOf = () => r._geometries?.attributes ?? r._attributes ?? null;
    g = {
      packed: [],
      over: [],
      listeners: [],
      release(plan) {
        try {
          freeOf()?.delete?.(plan.data);
        } catch {
          // (never uploaded)
        }
      },
    };
    const get = objs.get;
    const limit = () => vertexBufferLimitOf(r, rules);
    objs.get = function (...a) {
      const ro = get.apply(this, a);
      if (ro && !ro.__vertexGuard) {
        hookRenderObject(ro, limit(), g, rules);
        const geo = ro.geometry;
        if (geo && !geo.__vertexGuardDispose) {
          geo.__vertexGuardDispose = () => {
            const p = packedOf(geo);
            if (p) (PLANS.delete(geo), g.release(p));
            geo.removeEventListener?.('dispose', geo.__vertexGuardDispose);
            delete geo.__vertexGuardDispose;
          };
          geo.addEventListener?.('dispose', geo.__vertexGuardDispose);
        }
      }
      // (the copy in step with the geometry's own attributes: only what changed is copied)
      packedOf(ro?.geometry)?.sync();
      return ro;
    };
    objs.__vertexGuard = g;
  }
  if (onSkip) g.listeners.push(onSkip);
  return g;
}

/**
 * The bones a skinned draw was built for (WP-GPUSWITCH5): three's skinning node sizes the bone matrices' uniform buffer
 * (and the WGSL's array<mat4x4f, n>) by skeleton.bones.length when the draw's nodes are built, then writes the object's
 * skeleton.boneMatrices into it each frame. The count is in the render object's cache key, but three compares that key
 * only when the material's version moves; a skeleton swapped on the object (operator/figureDetail.js: the close rung's
 * digit bones, his hands' and feet's meshes put on a skeleton of 54 bones where they were built on his 22) kept the old
 * build: "Write range (size: 3456) does not fit in [Buffer UniformBuffer_N (vertex)] size (1408)" every frame, the
 * bones never written, the hands drawn black. Here a render object whose object's skeleton has another count than when
 * it was made is rebuilt as three rebuilds on a changed key (its version reset: RenderObjects.get compares the keys,
 * disposes it and makes a new one). → whether installed.
 */
export function guardBoneCounts(r) {
  const objs = r?._objects;
  if (!objs?.get) return false;
  if (objs.__boneGuard) return true;
  const made = new WeakMap();
  const get = objs.get;
  objs.get = function (...a) {
    let ro = get.apply(this, a);
    const n = ro?.object?.skeleton?.bones?.length;
    if (n === undefined) return ro;
    const was = made.get(ro);
    if (was === undefined) made.set(ro, n);
    else if (was !== n) {
      // (three's own path for a changed key: the version moved, the keys compared, the stale one disposed)
      ro.version = -1;
      const again = get.apply(this, a);
      if (again !== ro) ro = again;
      else ro.dispose?.(), (ro = get.apply(this, a));
      made.set(ro, n);
    }
    return ro;
  };
  objs.__boneGuard = true;
  return true;
}

/**
 * The writeBuffer fault ("parameter 1 is not of type 'GPUBuffer'" in WebGPUBindingUtils.updateBinding): three counts
 * the users of a shared bind group (the render group's camera, the frame's time) when a render object's bindings are
 * made (Bindings.getForRender) and uncounts them when the object is disposed (Bindings.deleteForRender), but uncounts
 * also for one whose bindings were never made: one made by compileAsync and replaced (its material's version, its
 * geometry swapped: faces.html compiles while the figure dresses and takes the ICT head) before it was drawn. Each such
 * one brought a shared group's count to nought while others still drew with it: its uniform buffer destroyed, the next
 * update wrote to nothing. Here deleteForRender uncounts only what was counted. → whether installed.
 */
export function guardSharedBindings(r) {
  const B = r?._bindings;
  if (!B?.deleteForRender || B.__sharedGuard) return !!B?.__sharedGuard;
  const del = B.deleteForRender;
  B.deleteForRender = function (ro) {
    if (this.has?.(ro) && this.get(ro).initialized === true) return del.call(this, ro);
    // (never counted: nothing of its to free; only its record forgotten)
    this.delete?.(ro);
  };
  B.__sharedGuard = true;
  return true;
}

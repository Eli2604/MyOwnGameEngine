import * as THREE from 'three';
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };

/**
 * The hair's deep opacity map (FEAT-346, AAA A12; docs/engine/rendering/shadows.md; numbers: src/files/rules/shadows.json
 * dom and the tiers' dom). The hair cards (operator/hairCardMaterial.js) shaded themselves by a guess: the card's layer
 * and the strand behind the atlas's front one. Now, on high and ultra, the hair near the camera is drawn from the sun
 * into one small target, twice, with the cards' own depth material (render/cardShadows.js hairCardDepth, a uniform
 * switch: no program family of its own):
 *  1. its first depth: where the sun first meets the hair (a depth texture);
 *  2. its opacity summed (additive blending) into three slices behind that first hair: RGB the opacity in front of each
 *     slice's end (dom.slices m from the first hair), A the first depth (its minimum: every fragment of a texel writes the
 *     same, the cleared 1 is no hair).
 * The cards' shader reads it once a fragment: the opacity in front of the point, piecewise linear between the slices'
 * ends, the sun's light through exp(-k × that). So the hair darkens inside and under its top layer, the side turned
 * away from the sun under the hair over it. The neck's and shoulders' shade under the hair and the beard is the cards'
 * shadow pool (render/cardShadows.js), as before.
 *
 * Medium and below: no target, no pass, nothing compiled (the cards' shader skips it by its uniform, uHcDom.x 0).
 *
 * The WebGPU path (WP-GPUNECKHAIR): the same two passes with two node materials a head of hair (render/tslHairDom.js, registered
 * here by setHairDomGpu when the path's node materials load: its first depth, its opacity summed), the same targets, uniforms and
 * numbers; its sun's box in WebGPU's clip space (z 0..1 as it is, the map's rows from the top: DOM_U.uHcDomMat's z left as the
 * projection has it, the cards' read flips v: render/tslLook.js hairCardNode), as three's own shadow matrix there.
 *
 *   hairDomCaster(mesh)          a hair card mesh drawn into the map (its customDepthMaterial a hairCardDepth)
 *   DOM_U                        the cards' shader's uniforms (shared by every hair card material)
 *   DOM_PASS_U                   the depth material's (its mode: 0 the shadow pass as before, 1 the first depth, 2 the opacity)
 *   pickHair(list, eye, R)       the heads of hair in the map: [{ c, r, key }] → { c, r, keys } or null
 *   domFit(c, r, sunDir, pad)    the sun's box round them: { pos, half, far }
 *   opacityIn(o, t, B)           the opacity in front of a point t behind the first hair (the cards' shader's, in JS)
 *   new HairOpacityMap()         .update(renderer, { scene, camera, sunDir, tier }) → on; .off(); .dispose()
 *   setHairDomGpu(make)          the WebGPU path's passes: make(mesh) → { first, sum } (render/tslHairDom.js)
 */
export const DOM = SHADOW_RULES.dom;

/** A 1×1 'no hair' map: no opacity, the first depth at the far end (bound while the map is off). */
const NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NONE.needsUpdate = true;
NONE.name = 'hairDomNone';

export const DOM_U = {
  uHcDomMap: { value: NONE },
  uHcDomMat: { value: new THREE.Matrix4() },
  // (x on, y the bias in the map's depth, z k, w the edge's fade)
  uHcDom: { value: new THREE.Vector4(0, 0, DOM.k, DOM.edge) },
  // (the slices' ends in the map's depth, nearest first)
  uHcDomB: { value: new THREE.Vector4(1, 2, 3, 0) },
  // (towards the sun, world)
  uHcDomDir: { value: new THREE.Vector3(0, 1, 0) },
};
export const DOM_PASS_U = {
  uDomMode: { value: 0 },
  uDomFirst: { value: NONE },
  uDomPx: { value: new THREE.Vector2(1, 1) },
  uHcDomB: DOM_U.uHcDomB,
};

let GPU_MAKE = null;
/** (WP-GPUNECKHAIR) The WebGPU path's two node materials for a hair mesh: make(mesh) → { first, sum } (render/tslHairDom.js). */
export function setHairDomGpu(make) {
  GPU_MAKE = make;
}
export const hairDomGpu = () => GPU_MAKE;

const CASTERS = new Set();
const READY = new WeakSet(), PENDING = new WeakSet();
/** A hair card mesh drawn into the map (on the tiers with it); its customDepthMaterial must be a hairCardDepth. */
export function hairDomCaster(mesh) {
  if (!mesh) return mesh;
  mesh.userData.hairDom = true;
  CASTERS.add(mesh);
  return mesh;
}
export const hairDomCasters = () => CASTERS;

/**
 * The heads of hair in the map: list [{ c (Vector3), r, key }] (key: the figure's), within R m of the eye (its sphere's
 * near side), nearest first, at most DOM.figures figures, their sphere at most DOM.maxRadius (else the nearest alone).
 */
export function pickHair(list, eye, R = DOM.range, figures = DOM.figures, maxRadius = DOM.maxRadius) {
  const near = list.map((h) => ({ ...h, d: h.c.distanceTo(eye) - h.r })).filter((h) => h.d <= R).sort((a, b) => a.d - b.d);
  if (!near.length) return null;
  const c = near[0].c.clone();
  let r = near[0].r;
  const keys = new Set([near[0].key]);
  for (const h of near.slice(1)) {
    if (!keys.has(h.key) && keys.size >= figures) continue;
    // (the sphere round both)
    const d = h.c.distanceTo(c);
    if (d + h.r <= r) {
      keys.add(h.key);
      continue;
    }
    const r2 = (d + r + h.r) / 2;
    if (r2 > maxRadius) continue;
    const t = d > 1e-6 ? (r2 - r) / d : 0;
    c.lerp(h.c, t);
    r = r2;
    keys.add(h.key);
  }
  return { c, r, keys };
}

/**
 * The opacity in front of a point t (the map's depth) behind the first hair: o the map's [R, G, B] (the opacity in front
 * of each slice's end), B the slices' ends; piecewise linear from 0 at the first hair, the last slice's beyond it. The
 * cards' shader's hcDomOpacity, in JS.
 */
export function opacityIn(o, t, B) {
  const c = (x) => Math.max(0, Math.min(1, x));
  return Math.max(0, o[0] * c(t / B[0]) + (o[1] - o[0]) * c((t - B[0]) / (B[1] - B[0])) + (o[2] - o[1]) * c((t - B[1]) / (B[2] - B[1])));
}

/** The sun's box round a sphere (c, r): its camera at pos (towards the sun), half its width, far its depth. */
export function domFit(c, r, sunDir, pad = DOM.pad) {
  const half = r + pad;
  return { pos: c.clone().addScaledVector(sunDir, half), half, far: half * 2 };
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
// (WebGPU's clip space: z already 0..1, as three's LightShadow there)
const BIAS_GPU = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);

/** A hair mesh's sphere in the world: its geometry's (bind space) carried by its head bone (or its own matrix). */
function sphereOf(m, out) {
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const S = g.boundingSphere;
  const sk = m.skeleton;
  if (sk) {
    const i = (m.userData.hairDomBone ??= Math.max(0, sk.bones.findIndex((b) => b.name === 'head')));
    const b = sk.bones[i];
    _m.copy(m.matrixWorld).multiply(m.bindMatrixInverse).multiply(b.matrixWorld).multiply(sk.boneInverses[i]).multiply(m.bindMatrix);
  } else _m.copy(m.matrixWorld);
  out.copy(S.center).applyMatrix4(_m);
  return S.radius * _m.getMaxScaleOnAxis();
}
/** Shown, and under scene (every parent visible). */
function shownIn(o, scene) {
  for (let p = o; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}

/** The map: its targets made at the tier's size, drawn each frame it is on. */
export class HairOpacityMap {
  constructor() {
    this.size = 0;
    this.on = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    this.cam.layers.enableAll();
    this.drawn = 0; // (meshes drawn into it the last frame)
    this._cc = new THREE.Color();
  }
  ensure(size, gpu = false) {
    if (this.size === size && this.gpu === gpu) return;
    this.dispose();
    this.size = size;
    this.gpu = gpu;
    // the first depth (its colour unused), and the opacity's slices (half floats: summed past 1, blended); WebGPU's targets three's
    // plain RenderTarget
    const RT = gpu ? THREE.RenderTarget : THREE.WebGLRenderTarget;
    this.first = new RT(size, size, { depthBuffer: true, depthTexture: new THREE.DepthTexture(size, size), type: THREE.UnsignedByteType });
    this.first.texture.name = 'hairDomFirstColour';
    this.first.depthTexture.name = 'hairDomFirst';
    this.map = new RT(size, size, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.map.texture.name = 'hairDom';
    DOM_PASS_U.uDomPx.value.set(1 / size, 1 / size);
  }
  /** Off: the cards' shader skips it (no draw). */
  off() {
    this.on = false;
    DOM_U.uHcDom.value.x = 0;
    DOM_U.uHcDomMap.value = NONE;
  }
  /**
   * The frame's map: tier the tiers' dom ({ on, size }), sunDir towards the sun (world), the hair within reach of camera
   * under scene. → whether it is on this frame.
   */
  update(renderer, { scene, camera, sunDir, tier }) {
    if (!tier?.on || !(tier.size > 0) || !renderer || !sunDir) return this.off(), false;
    // (WebGPU: its passes' node materials, render/tslHairDom.js, once the path's node materials are loaded)
    const gpu = !!renderer.isWebGPURenderer;
    if (gpu && !GPU_MAKE) return this.off(), false;
    // the heads of hair: shown under this scene, their spheres
    const list = [];
    for (const m of CASTERS) {
      if (!m.parent) {
        CASTERS.delete(m);
        continue;
      }
      if (!m.customDepthMaterial || !shownIn(m, scene)) continue;
      const c = new THREE.Vector3();
      const r = sphereOf(m, c);
      list.push({ c, r, key: m.skeleton ?? m, m });
    }
    camera.getWorldPosition(_v);
    const P = list.length ? pickHair(list, _v) : null;
    if (!P) return this.off(), false;
    this.ensure(tier.size, gpu);
    const F = domFit(P.c, P.r, sunDir);
    const cam = this.cam;
    // (the projection in the renderer's own clip space: WebGPU's z 0..1)
    if (renderer.coordinateSystem !== undefined) cam.coordinateSystem = renderer.coordinateSystem;
    cam.left = cam.bottom = -F.half;
    cam.right = cam.top = F.half;
    cam.near = 0;
    cam.far = F.far;
    cam.updateProjectionMatrix();
    cam.position.copy(F.pos);
    cam.up.set(0, 1, 0);
    if (Math.abs(sunDir.y) > 0.99) cam.up.set(0, 0, 1);
    cam.lookAt(P.c);
    cam.updateMatrixWorld();
    DOM_U.uHcDomMat.value.copy(gpu ? BIAS_GPU : BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const S = DOM.slices;
    DOM_U.uHcDomB.value.set(S[0] / F.far, S[1] / F.far, S[2] / F.far, 0);
    DOM_U.uHcDom.value.set(1, DOM.bias / F.far, DOM.k, DOM.edge);
    DOM_U.uHcDomDir.value.copy(sunDir).normalize();
    const meshes = list.filter((h) => P.keys.has(h.key)).map((h) => h.m);
    const r = renderer;
    if (gpu) return this.updateGpu(r, meshes);
    // (its depth program, the one variant these passes draw, compiled in the background first: off till it is in)
    if (this.compiling(r, meshes)) return this.off(), false;
    // the two passes, each mesh with its own depth material (its wind, its width), restored after
    const was = { target: r.getRenderTarget(), auto: r.autoClear, alpha: r.getClearAlpha() };
    r.getClearColor(this._cc);
    r.autoClear = false;
    const mats = new Map();
    for (const m of meshes) {
      const d = m.customDepthMaterial;
      if (!mats.has(d)) mats.set(d, { blending: d.blending, depthTest: d.depthTest, depthWrite: d.depthWrite, colorWrite: d.colorWrite, bs: d.blendSrc, bd: d.blendDst, be: d.blendEquation, bsa: d.blendSrcAlpha, bda: d.blendDstAlpha, bea: d.blendEquationAlpha });
    }
    const draw = () => {
      for (const m of meshes) {
        const mat = m.material;
        m.material = m.customDepthMaterial;
        r.render(m, cam);
        m.material = mat;
      }
    };
    try {
      // 1. the first depth
      for (const d of mats.keys()) Object.assign(d, { blending: THREE.NoBlending, depthTest: true, depthWrite: true, colorWrite: false });
      DOM_PASS_U.uDomMode.value = 1;
      DOM_PASS_U.uDomFirst.value = NONE;
      r.setRenderTarget(this.first);
      r.clear(false, true, false);
      draw();
      // 2. the opacity summed into the slices behind it (RGB added, A the first depth: its minimum)
      for (const d of mats.keys())
        Object.assign(d, {
          blending: THREE.CustomBlending, depthTest: false, depthWrite: false, colorWrite: true,
          blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
          blendEquationAlpha: THREE.MinEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
        });
      DOM_PASS_U.uDomMode.value = 2;
      DOM_PASS_U.uDomFirst.value = this.first.depthTexture;
      r.setRenderTarget(this.map);
      r.state.buffers.color.setMask(true);
      r.setClearColor(0x000000, 1);
      r.clear(true, false, false);
      draw();
    } finally {
      for (const [d, s] of mats) Object.assign(d, { blending: s.blending, depthTest: s.depthTest, depthWrite: s.depthWrite, colorWrite: s.colorWrite, blendSrc: s.bs, blendDst: s.bd, blendEquation: s.be, blendSrcAlpha: s.bsa, blendDstAlpha: s.bda, blendEquationAlpha: s.bea });
      DOM_PASS_U.uDomMode.value = 0;
      DOM_PASS_U.uDomFirst.value = NONE;
      r.setClearColor(this._cc, was.alpha);
      r.autoClear = was.auto;
      r.setRenderTarget(was.target);
    }
    DOM_U.uHcDomMap.value = this.map.texture;
    this.drawn = meshes.length;
    this.on = true;
    return true;
  }
  /**
   * (WP-GPUNECKHAIR) The two passes on the WebGPU path: each mesh with its own two node materials (render/tslHairDom.js: their
   * blending, depth and colour mask their own, the first depth's texture read by the second), compiled in the background first.
   */
  updateGpu(r, meshes) {
    const sets = meshes.map((m) => [m, GPU_MAKE(m)]).filter(([, s]) => s);
    if (!sets.length) return this.off(), false;
    if (this.compilingGpu(r, sets)) return this.off(), false;
    const was = { target: r.getRenderTarget(), auto: r.autoClear, alpha: r.getClearAlpha() };
    r.getClearColor(this._cc);
    r.autoClear = false;
    const draw = (k) => {
      for (const [m, s] of sets) {
        const mat = m.material;
        m.material = s[k];
        try {
          r.render(m, this.cam);
        } finally {
          m.material = mat;
        }
      }
    };
    try {
      // 1. the first depth
      r.setRenderTarget(this.first);
      r.clear(false, true, false);
      draw('first');
      // 2. the opacity summed into the slices behind it (RGB added, A the first depth: its minimum)
      for (const [, s] of sets) s.setFirst?.(this.first.depthTexture);
      r.setRenderTarget(this.map);
      r.setClearColor(0x000000, 1);
      r.clear(true, false, false);
      draw('sum');
    } finally {
      r.setClearColor(this._cc, was.alpha);
      r.autoClear = was.auto;
      r.setRenderTarget(was.target);
    }
    DOM_U.uHcDomMap.value = this.map.texture;
    this.drawn = sets.length;
    this.on = true;
    return true;
  }
  /**
   * (WebGPU) the first depth's node material compiled in the background (three's compileAsync into its target) → whether one
   * still is. (The sum's, small, as it is first drawn: it reads the first depth's texture, made by the first pass.)
   */
  compilingGpu(r, sets) {
    if (typeof r.compileAsync !== 'function') return false;
    let wait = false;
    for (const [m, s] of sets)
      for (const [k, target] of [['first', this.first]]) {
        const d = s[k];
        if (READY.has(d)) continue;
        wait = true;
        if (PENDING.has(d)) continue;
        PENDING.add(d);
        const mat = m.material, was = r.getRenderTarget();
        m.material = d;
        r.setRenderTarget(target);
        let p = null;
        try {
          p = r.compileAsync(m, this.cam);
        } catch {
          p = null;
        } finally {
          m.material = mat;
          r.setRenderTarget(was);
        }
        Promise.resolve(p).then(
          () => READY.add(d),
          () => READY.add(d),
        );
      }
    return wait;
  }
  /**
   * (the depth materials' program as these passes draw it: no lights, into the map's target; three's compileAsync, the
   * page not held by a compile on D3D) → whether one is still compiling.
   */
  compiling(r, meshes) {
    if (typeof r.compileAsync !== 'function') return false;
    let wait = false;
    for (const m of meshes) {
      const d = m.customDepthMaterial;
      if (READY.has(d)) continue;
      wait = true;
      if (PENDING.has(d)) continue;
      PENDING.add(d);
      const mat = m.material, was = r.getRenderTarget();
      m.material = d;
      r.setRenderTarget(this.map);
      let p = null;
      try {
        p = r.compileAsync(m, this.cam);
      } finally {
        m.material = mat;
        r.setRenderTarget(was);
      }
      Promise.resolve(p).then(
        () => READY.add(d),
        () => READY.add(d),
      );
    }
    return wait;
  }
  dispose() {
    this.off();
    this.first?.depthTexture?.dispose();
    this.first?.dispose();
    this.map?.dispose();
    this.first = this.map = null;
    this.size = 0;
    this.gpu = false;
  }
}

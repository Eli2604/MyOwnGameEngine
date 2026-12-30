import { LIVE } from './quality.js';
import * as THREE from 'three';
import { WATER_UNIFORMS } from './waterSurface.js';
import GPU_RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { SSR_BLEND_UNIFORMS } from './ssr.js';

/**
 * Water's reflection and refraction (PLAN3 AD), for the surfaces' shaders (WATER_SURFACE_GLSL in
 * render/waterOptics.js: the sea, ponds and rivers, rain puddles).
 *
 *  - The reflection: the scene drawn again from the camera mirrored in the water's level, at half
 *    the resolution, into a texture the surfaces look up (where their pixel's mirrored ray goes,
 *    swung by the ripples' slopes). One level a frame, shared by every water at about that level:
 *    the sea when there is one, else the pond or the puddles that fill most of the view. Only the
 *    part of the screen the water covers is drawn (the mirrored camera's view narrowed to it), and
 *    nothing at all when no water is in view; the shadows are not drawn again for it.
 *  - The refraction: as the first water is drawn the scene drawn so far (everything opaque: the
 *    bed, the stones, the legs of whoever wades) is copied, colour and depth, and the surfaces look
 *    it up where the ray bent by Snell's law meets the bed (render/waterOptics.js wRefracted),
 *    then dim and tint it over the light's path through the water. The copy is taken where the
 *    scene is drawn into a texture in linear light (the ambient occlusion's or the volumetric
 *    smoke's pass, the default at full quality); drawn straight to the screen (lower quality) the
 *    water keeps its own colour over its bed.
 *
 * The Graphics setting 'Water reflections' (ui/settings.js): off (the sky's colour, nothing seen
 * through: the cheapest), sky (the refraction, the sky's colour mirrored), planar (both).
 *
 * The screen-space reflections' blended surfaces (WP-SSR2, AAA-14: render/ssr.js SSR_BLEND_GLSL): the window glass and
 * the sea march their own reflected rays over the same copy. While the tier has them (ssrBlend, set by the view each
 * frame) the copy is armed whenever one of them was drawn by the eye's camera last frame (copyAsked), water in view or
 * not; ssrCopyHook is the glass materials' onBeforeRender (the water's surfaces have the hook below, which calls it):
 * the first of them drawn takes the copy, and each draw is told whether the trace may read it (SSR_BLEND_UNIFORMS
 * uSsrB.x: the eye's camera, the copy taken with its depth, the tier's blend on). The water's refraction keeps to its
 * own setting (refrOK). The glass reads the copy as tSsrBColor, tSsrBDepth; the sea as its refraction's uWBehind,
 * uWBehindDepth (WP-DARKWALLS: the same textures, two texture units fewer: render/ssr.js SSR_BLEND_SEA_GLSL).
 */
export const WATER_REFLECTIONS = ['off', 'sky', 'planar'];

let ACTIVE = null;
/** (WP-SSR2) A blended surface's onBeforeRender (the window glass: render/windows.js): the copy taken at its first draw, the trace told whether to read it. */
export function ssrCopyHook(r, scene, camera) {
  ACTIVE?.copyHook(r, scene, camera);
}

/**
 * The level to mirror: of the waters in view ({ y, area (m²; Infinity for the open sea), box
 * [x0, z0, x1, z1] or null for no bound, dist (m) }), below the eye, the one that fills most of
 * the view (its area over its distance squared), and every water within `tol` m of it (they share
 * the mirror). null when none is below the eye.
 */
export function chooseMirrorLevel(waters, eyeY, tol = 0.6) {
  let best = null;
  let bestScore = 0;
  for (const w of waters) {
    if (!(w.y < eyeY - 0.02)) continue;
    const score = w.area / (1 + (w.dist ?? 0) ** 2 / 100);
    if (score > bestScore) {
      bestScore = score;
      best = w;
    }
  }
  if (!best) return null;
  return { y: best.y, waters: waters.filter((w) => Math.abs(w.y - best.y) < tol && w.y < eyeY - 0.02) };
}

/**
 * The part of the screen (NDC, [x0, y0, x1, y1]) the water covers seen through a camera with this
 * view-projection matrix: the corners of each water's box at its level, with a margin for the
 * ripples; the whole screen for an unbounded water or a corner behind the eye; null for none.
 */
export function screenRect(waters, viewProj, margin = 0.08) {
  const r = [Infinity, Infinity, -Infinity, -Infinity];
  const v = new THREE.Vector4();
  for (const w of waters) {
    if (!w.box) return [-1, -1, 1, 1];
    const [x0, z0, x1, z1] = w.box;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      v.set(x, w.y, z, 1).applyMatrix4(viewProj);
      if (v.w <= 1e-4) return [-1, -1, 1, 1];
      r[0] = Math.min(r[0], v.x / v.w);
      r[1] = Math.min(r[1], v.y / v.w);
      r[2] = Math.max(r[2], v.x / v.w);
      r[3] = Math.max(r[3], v.y / v.w);
    }
  }
  const out = [Math.max(-1, r[0] - margin), Math.max(-1, r[1] - margin), Math.min(1, r[2] + margin), Math.min(1, r[3] + margin)];
  return out[2] > out[0] && out[3] > out[1] ? out : null;
}

const _v = new THREE.Vector3();
const _box = new THREE.Box3();

export class WaterMirror {
  constructor(renderer) {
    this.renderer = renderer;
    // (the WebGPU path, FEAT-332 stage 3: the mirror drawn there too, the sea's port reads it, render/tslShore.js; the copy
    // of the scene behind the water is a GL blit, not taken there)
    this.gpu = !!renderer?.isWebGPURenderer;
    this.gpuOff = this.gpu && !GPU_RULES.sea.mirror;
    this.mode = 'planar';
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.behind = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: false, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.cam = new THREE.PerspectiveCamera();
    this.frustum = new THREE.Frustum();
    this.vp = new THREE.Matrix4();
    this.mvp = new THREE.Matrix4();
    this.armed = false;
    this.captured = false;
    this.mirrorOK = false;
    this.mainCam = null;
    this.failed = false; // the copy cannot be made here (the browser refused it)
    this.noDepth = false;
    this.stats = { mirror: false, rect: null, level: null, captured: false };
    const U = WATER_UNIFORMS;
    U.uWMirror.value = this.target.texture;
    U.uWBehind.value = this.behind.texture;
    U.uWBehindDepth.value = this.behind.depthTexture;
    // (WP-SSR2: the blended surfaces' trace reads the same copy)
    SSR_BLEND_UNIFORMS.tSsrBColor.value = this.behind.texture;
    SSR_BLEND_UNIFORMS.tSsrBDepth.value = this.behind.depthTexture;
    this.ssrBlend = false; // (the tier's blended trace on: the view, from render/post.js ssrBlendOn)
    this.copyAsked = false; // (a blended surface drawn by the eye's camera since the last prepare)
    this.refrOK = false; // (the water's refraction allowed this frame: its setting, water in view)
    ACTIVE = this;
    // (WP-SSR2) any surface that reads the copy: the first draw by the eye's camera takes it
    this.copyHook = (r, scene, camera) => {
      const main = camera === this.mainCam;
      if (main) this.copyAsked = true;
      if (main && this.armed) {
        this.armed = false;
        this.captured = this.capture(r);
      }
      SSR_BLEND_UNIFORMS.uSsrB.value.x = main && this.captured && !this.noDepth && this.ssrBlend && SSR_BLEND_UNIFORMS.uSsrBF.value.y > 0.5 ? 1 : 0;
    };
    // set on every water surface: its draw takes the copy (the first) and sees what is there for its camera
    this.hook = (r, scene, camera) => {
      const main = camera === this.mainCam;
      this.copyHook(r, scene, camera);
      U.uWRefr.value = main && this.captured && this.refrOK ? 1 : 0;
      U.uWMirrorOn.value = main && this.mirrorOK ? 1 : 0;
    };
  }

  setMode(mode) {
    this.mode = WATER_REFLECTIONS.includes(mode) ? mode : 'planar';
  }

  attach(obj) {
    if (obj && obj.onBeforeRender !== this.hook) obj.onBeforeRender = this.hook;
  }

  /** The waters there are ({ y, area, box, dist, mesh }), from the view's renderers. */
  waters(view) {
    const out = [];
    const eye = view.camera.position;
    const sea = view.world?.sea;
    if (view.sea && sea && !view.world.vacuum) {
      // (in view when any of the plane out to the far distance is)
      const f = view.camera.far;
      _box.min.set(eye.x - f, sea.level - 0.5, eye.z - f);
      _box.max.set(eye.x + f, sea.level + 0.5, eye.z + f);
      if (this.frustum.intersectsBox(_box)) out.push({ y: sea.level, area: Infinity, box: null, dist: Math.max(0, eye.y - sea.level) });
    }
    const h = view.world?.h ?? 0.25;
    for (const [list, mesh] of [[view.inland?.levels, view.inland?.mesh], [view.rainPuddles?.levels, view.rainPuddles?.mesh]]) {
      if (!mesh?.visible || mesh.count === 0) continue;
      for (const L of list ?? []) {
        const [x0, z0, x1, z1] = L.box;
        _box.min.set(x0, L.y - 0.05, z0);
        _box.max.set(x1, L.y + 0.05, z1);
        if (!this.frustum.intersectsBox(_box)) continue;
        _box.clampPoint(eye, _v);
        out.push({ y: L.y, area: L.n * h * h, box: L.box, dist: _v.distanceTo(eye) });
      }
    }
    return out;
  }

  /**
   * Before the frame is drawn: whether there is water in view; if so the mirror drawn (planar)
   * and the copy armed (sky, planar). hide: what is not to be mirrored (the water surfaces).
   */
  prepare(view, hide = []) {
    const U = WATER_UNIFORMS;
    const r = this.renderer;
    const cam = view.camera;
    // (the eye's camera: a draw by any other (a planar reflection, a probe) takes no copy and reads none)
    this.mainCam = cam;
    this.armed = this.captured = this.mirrorOK = this.refrOK = false;
    this.drawn = false; // (its mirror drawn this frame: one of the planar reflections' budget, render/reflections.js)
    U.uWRefr.value = U.uWMirrorOn.value = 0;
    SSR_BLEND_UNIFORMS.uSsrB.value.x = 0;
    this.stats.mirror = this.stats.captured = false;
    // (WP-SSR2: a blended surface drawn by the eye last frame, while the tier has their trace: the copy wanted for it)
    const blendWant = this.ssrBlend && this.copyAsked && !this.gpu && !!view.world;
    this.copyAsked = false;
    for (const o of hide) if (o?.isMesh) this.attach(o);
    const waterOn = this.mode !== 'off' && !!view.world && !this.gpuOff;
    if (!waterOn && !blendWant) return void (this.lastOK = false);
    cam.updateMatrixWorld();
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.vp, cam.coordinateSystem);
    const waters = waterOn ? this.waters(view) : [];
    if (!waters.length && !blendWant) return void (this.lastOK = false);
    this.refrOK = waters.length > 0;
    U.uWViewProj.value.copy(this.vp);
    // the copy of the scene behind the water: the size it is drawn at
    const size = r.getDrawingBufferSize(_size);
    if (!this.gpu && (this.behind.width !== size.x || this.behind.height !== size.y)) {
      this.behind.setSize(size.x, size.y);
      r.initRenderTarget?.(this.behind);
    }
    U.uWBehindRes.value.set(size.x, size.y);
    this.armed = !this.failed && !this.gpu;
    if (!waters.length) return void (this.lastOK = false);
    if (this.mode === 'planar') this.mirrorOK = this.mirrorDue(cam) ? (this.drawn = this.lastOK = this.renderMirror(view, waters, hide, size)) : true;
    this.stats.mirror = this.mirrorOK;
  }

  /**
   * Is the mirror drawn again this frame? Every `every` frames (the tier's mirrorEvery: render/quality.js;
   * 1 on high and ultra), else the last one kept, its texture and its matrix together (the reflection a
   * frame behind, in rippled water). At once when the eye moved more than half a metre or turned
   * more than 3° since it was drawn, or the last one failed: a cut, a fast pan. The mirror is the whole
   * scene drawn again (the city's frame on the integrated GPU: 133 ms with it, 117 without).
   */
  mirrorDue(cam) {
    const k = (this.mirrorN = (this.mirrorN ?? 0) + 1);
    const e = cam.matrixWorld.elements;
    const L = (this.mirrorAt ??= new Float32Array(6).fill(1e9));
    const moved = Math.hypot(e[12] - L[0], e[13] - L[1], e[14] - L[2]) > 0.5 || e[8] * L[3] + e[9] * L[4] + e[10] * L[5] < 0.9986;
    if ((this.every ?? 1) > 1 && this.lastOK && !moved && k < this.every) return false;
    this.mirrorN = 0;
    L.set([e[12], e[13], e[14], e[8], e[9], e[10]]);
    return true;
  }

  /** After the frame: the copy is not taken in any other drawing. */
  finish() {
    this.armed = false;
    this.stats.captured = this.captured;
  }

  /** The scene drawn so far, colour and depth, copied (blit) into the texture behind the water. */
  capture(r) {
    if (this.failed) return false;
    const gl = r.getContext();
    const src = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    // (straight to the screen: tone-mapped already, and multisampled; not taken)
    if (!src) return false;
    const vp = gl.getParameter(gl.VIEWPORT);
    const B = this.behind;
    if (vp[2] !== B.width || vp[3] !== B.height) return false;
    const dst = r.properties.get(B).__webglFramebuffer;
    if (!dst) return false;
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    const blit = (mask) => gl.blitFramebuffer(vp[0], vp[1], vp[0] + vp[2], vp[1] + vp[3], 0, 0, vp[2], vp[3], mask, gl.NEAREST);
    blit(gl.COLOR_BUFFER_BIT | (this.noDepth ? 0 : gl.DEPTH_BUFFER_BIT));
    // (checked once: a depth buffer of another format cannot be copied; then the colour alone)
    if (!this.checked) {
      this.checked = true;
      if (gl.getError() !== gl.NO_ERROR && !this.noDepth) {
        this.noDepth = true;
        blit(gl.COLOR_BUFFER_BIT);
        if (gl.getError() !== gl.NO_ERROR) this.failed = true;
      }
      if (this.failed || this.noDepth) console.warn(`water refraction: ${this.failed ? 'the scene behind the water cannot be copied, none' : 'no depth copied'}`);
    }
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
    WATER_UNIFORMS.uWBehindZ.value = this.noDepth ? 0 : 1;
    return !this.failed;
  }

  /** The scene mirrored in the level of the water that fills most of the view, at half resolution. */
  renderMirror(view, waters, hide, size) {
    const cam = view.camera;
    const eye = _eye.setFromMatrixPosition(cam.matrixWorld);
    const pick = chooseMirrorLevel(waters, eye.y);
    if (!pick) return false;
    const L = pick.y;
    const vc = this.cam;
    // the camera mirrored in the plane y = L (three.js's Reflector: a proper camera, the image mirrored)
    const n = _n.set(0, 1, 0);
    const P = _p.set(eye.x, L, eye.z);
    const pos = _pos.subVectors(P, eye).reflect(n).negate().add(P);
    _rot.extractRotation(cam.matrixWorld);
    const look = _look.set(0, 0, -1).applyMatrix4(_rot).add(eye);
    const target = _tgt.subVectors(P, look).reflect(n).negate().add(P);
    vc.position.copy(pos);
    vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(n);
    vc.lookAt(target);
    vc.fov = cam.fov;
    vc.aspect = cam.aspect;
    vc.near = cam.near;
    vc.far = cam.far;
    vc.zoom = cam.zoom;
    // (the renderer's clip space: WebGPU's depth 0..1; set before the matrix is made, or the renderer remakes it, oblique plane lost)
    vc.coordinateSystem = cam.coordinateSystem;
    vc.clearViewOffset();
    vc.updateMatrixWorld();
    // only the part of the screen the water at that level covers
    const full = this.mvp.multiplyMatrices(vc.projectionMatrix, vc.matrixWorldInverse);
    const rect = screenRect(pick.waters, full);
    this.stats.rect = rect;
    this.stats.level = L;
    if (!rect) return false;
    const W = Math.max(1, Math.floor(size.x * LIVE.waterMirror));
    const H = Math.max(1, Math.floor(size.y * LIVE.waterMirror));
    const px0 = Math.floor(((rect[0] + 1) / 2) * W);
    const px1 = Math.ceil(((rect[2] + 1) / 2) * W);
    const pyTop = Math.floor(((1 - rect[3]) / 2) * H);
    const pyBot = Math.ceil(((1 - rect[1]) / 2) * H);
    const rw = Math.max(1, px1 - px0);
    const rh = Math.max(1, pyBot - pyTop);
    if (rw < 2 || rh < 2) return false;
    vc.setViewOffset(W, H, px0, pyTop, rw, rh);
    vc.updateProjectionMatrix();
    const T = this.target;
    if (T.width !== W || T.height !== H) T.setSize(W, H);
    T.viewport.set(0, 0, rw, rh);
    // the texture matrix: world -> the drawn corner of the texture
    const su = rw / W;
    const sv = rh / H;
    const M = WATER_UNIFORMS.uWMirrorMat.value;
    M.set(0.5 * su, 0, 0, 0.5 * su, 0, 0.5 * sv, 0, 0.5 * sv, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    M.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    WATER_UNIFORMS.uWMirrorRect.value.set(0.5 / W, 0.5 / H, su - 0.5 / W, sv - 0.5 / H);
    WATER_UNIFORMS.uWMirrorY.value = L;
    // nothing under the water drawn: the near plane made the water's plane (oblique clipping, Lengyel)
    const plane = _plane.setFromNormalAndCoplanarPoint(n, P).applyMatrix4(vc.matrixWorldInverse);
    const clip = _clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = vc.projectionMatrix.elements;
    const q = _q.set((Math.sign(clip.x) + pm[8]) / pm[0], (Math.sign(clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    const zeroOne = vc.coordinateSystem === THREE.WebGPUCoordinateSystem;
    clip.multiplyScalar((zeroOne ? 1 : 2) / clip.dot(q));
    pm[2] = clip.x;
    pm[6] = clip.y;
    pm[10] = zeroOne ? clip.z - 0.003 : clip.z + 1 - 0.003;
    pm[14] = clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
    // draw it: the water itself hidden, the shadows as they are; and what is too small to tell in
    // a half-sized, rippled mirror (view.mirrorSkip: the animals, the doors, litter, marks, what is
    // under the water anyway): each a draw (hundreds) for next to nothing seen
    const r = this.renderer;
    hide = hide.concat(view.mirrorSkip?.() ?? []);
    const was = hide.map((o) => o?.visible);
    for (const o of hide) if (o) o.visible = false;
    const prevTarget = r.getRenderTarget();
    const shadowAuto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    // (WebGPU: a light's shadow map is drawn again for each camera; the mirror's camera keeps the frame's)
    const sh = this.gpu ? view.sun?.shadow : null;
    const shWas = sh ? [sh.autoUpdate, sh.needsUpdate] : null;
    if (sh) sh.autoUpdate = sh.needsUpdate = false;
    r.setRenderTarget(T);
    r.state?.buffers?.depth.setMask(true);
    r.clear();
    r.render(view.scene, vc);
    r.setRenderTarget(prevTarget);
    r.shadowMap.autoUpdate = shadowAuto;
    if (sh) [sh.autoUpdate, sh.needsUpdate] = shWas;
    hide.forEach((o, k) => o && (o.visible = was[k]));
    return true;
  }

  dispose() {
    this.target.dispose();
    this.behind.dispose();
  }
}

const _size = new THREE.Vector2();
const _eye = new THREE.Vector3();
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q = new THREE.Vector4();

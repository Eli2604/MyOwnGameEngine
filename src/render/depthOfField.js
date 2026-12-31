import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import RULES from '../files/rules/portraitDof.json' with { type: 'json' };
import { cocScalePx, focalForFov } from '../cinema/lens.js';

/**
 * Depth of field outside the films (WP-PORTRAIT, FEAT-494 point 9; docs/engine/rendering/lighting-and-frame.md, Depth of field outside the films; the numbers:
 * src/files/rules/portraitDof.json): a portrait's shallow focus, the eyes sharp and the ears and what is behind soft.
 *
 *   lens      a thin lens on a full-frame sensor (36 mm): the focal length from the camera's own field of view (a page
 *             that is given &focal= sets the camera's fov from it: focalFov), the f-number, the focus distance along the
 *             view. A point at d blurs to cocScale × |d − focus| / d pixels (cinema/lens.js cocScalePx, as the films'),
 *             clamped to maxCocShare of the picture's width
 *   gather    DOF_GATHER, the films' gather (render/cinePost.js uses the same): a golden-angle disc of taps round each
 *             pixel, each tap counted where its own blur reaches this pixel (scatter as gather), a tap behind the pixel
 *             no further than the pixel's own blur: the in-focus hair and face keep their edges, a blurred foreground
 *             spreads over what is sharp behind it (near and far kept apart by the depth test, not by two layers)
 *   scale     the tier's (rules tiers): 1 the gather at full resolution (high, ultra), 0.5 at half (medium) and a
 *             depth-aware upsample (DOF_UPSAMPLE: the four half-resolution taps weighed by how near their depth is to the
 *             pixel's, so a blurred background does not take the sharp face's colour at its edge), the sharp frame kept
 *             where the pixel's own blur and the foreground's cover are under a pixel; off on low and lowest
 *   autofocus the nearest figure's nearer eye (eyeFocus: OperatorFigure.eyesWorld), eased in dioptres (easeFocus);
 *             without one the middle of the picture (the gather's focus < 0)
 *
 * Where: the editor stage (render/stage.js: human.html, the Rig, the look bench's rig shots), in linear HDR before the
 * tone mapping (render/skinSSS.js StageSkinSSS's target and output pass); the game's chain (render/post.js DofPass:
 * after the firefly guard, before the bloom and the TAA, which resolves the gather's taps with the frame's jitter, as
 * Unreal's DOF before its TAA) only when asked (&dof=1, &fstop=); the WebGPU path through three's DepthOfFieldNode with
 * this thin lens's blur (render/tslDof.js).
 *
 *   parseDofParams('?fstop=2&focal=85&focus=auto') → { on, fstop, focal, focus }
 *   dofTier('high') → { on, scale, samples }
 *   dofSettings({ lens, camera, widthPx, tier, focus }) → { on, focus, cocScale, maxCoc, scale, samples, focal }
 */
export const DOF_RULES = RULES;
const T = { ...RULES.tiers };
delete T._;
/** The tier table (ultra .. lowest): on, scale, samples. */
export const DOF_TIERS = T;

const DEG = Math.PI / 180;
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));

/** A tier's row (by its name; none or unknown: medium's, the laptop's default as render/quality.js LIVE). */
export function dofTier(name) {
  return T[name] ?? T.medium;
}

/**
 * The lens a link asks for (pure): &dof=0|1, &fstop=<N>, &focal=<mm>, &focus=auto|<m>. → { on (true, false, or null:
 * the page's default; a given f-stop or focus turns it on), fstop, focal (null: the camera's own), focus ('auto' or m) }.
 */
export function parseDofParams(search, R = RULES) {
  const q = search instanceof URLSearchParams ? search : new URLSearchParams(search ?? '');
  const num = (k) => {
    if (!q.has(k)) return null;
    const v = Number(q.get(k));
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const fstop = num('fstop'), focal = num('focal');
  const fs = q.get('focus');
  const fm = fs != null && fs !== 'auto' ? Number(fs) : NaN;
  const focus = Number.isFinite(fm) && fm > 0 ? clamp(fm, R.limits.focus) : 'auto';
  const d = q.get('dof');
  const on = d === '0' || d === 'off' ? false : d === '1' || d === 'on' || fstop != null || Number.isFinite(fm) ? true : null;
  return { on, fstop: clamp(fstop ?? R.defaults.fstop, R.limits.fstop), focal: focal != null ? clamp(focal, R.limits.focal) : null, focus };
}

/** The vertical fov (deg) a focal length (mm) gives on the sensor (rules sensorMm wide) at an aspect (width / height). */
export function focalFov(focal, aspect, R = RULES) {
  const h = 2 * Math.atan(R.sensorMm / (2 * focal));
  return (2 * Math.atan(Math.tan(h / 2) / Math.max(1e-3, aspect))) / DEG;
}

/** The focal length (mm) of a perspective camera's fov on the sensor (rules sensorMm wide). */
export function lensFocal(camera, R = RULES) {
  const hFov = 2 * Math.atan(Math.tan((camera.fov * DEG) / 2) * (camera.aspect || 1)) / DEG;
  return focalForFov(hFov, R.sensorMm);
}

/** The circle of confusion (px across the picture's width widthPx) of a point at d m, by the thin lens: 0 at the focus. */
export function cocAt(d, { focal, fstop, focus, widthPx }, R = RULES) {
  const k = cocScalePx({ focal, fstop, focus, sensorWidth: R.sensorMm, widthPx });
  const s = Math.max(focus, (focal / 1000) * 1.01);
  return (k * Math.abs(d - s)) / Math.max(1e-3, d);
}

/**
 * The pass's settings this frame (pure): lens (parseDofParams's, its on resolved by the page), camera (perspective; its
 * fov gives the focal length unless the lens has one), widthPx the picture's width, tier the tier's row, focus the
 * distance (m) or null for the middle of the picture. → { on, focus (< 0: the middle), cocScale, maxCoc (px), scale,
 * samples, focal }; on false where the tier has it off, the lens off, an orthographic camera, or the blur under a pixel.
 */
export function dofSettings({ lens, camera, widthPx, tier, focus = null }, R = RULES) {
  const off = { on: false, focus: -1, cocScale: 0, maxCoc: 0, scale: 1, samples: 0, focal: 0 };
  if (!lens?.on || !tier?.on || !(tier.samples > 0) || !camera?.isPerspectiveCamera || !(widthPx > 0)) return off;
  const focal = lens.focal ?? lensFocal(camera, R);
  const s = focus != null && focus > 0 ? focus : null;
  // (the middle of the picture: the scale for a focus at the fallback distance; the shader finds its own)
  const cocScale = cocScalePx({ focal, fstop: lens.fstop, focus: s ?? R.autofocus.fallbackM, sensorWidth: R.sensorMm, widthPx });
  const maxCoc = Math.min(cocScale, R.maxCocShare * widthPx);
  if (!(maxCoc >= R.minCocPx)) return off;
  return { on: true, focus: s ?? -1, cocScale, maxCoc, scale: tier.scale ?? 1, samples: Math.min(64, tier.samples), focal };
}

const _e = [new THREE.Vector3(), new THREE.Vector3()], _f = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
/**
 * The focus on the nearest figure's eyes: figs (OperatorFigure, or anything with eyesWorld(L, R) → [L, R] world points),
 * camera; → the nearer eye's distance along the view (m), or null with no eyes in front of the camera.
 */
export function eyeFocus(figs, camera, R = RULES) {
  if (!camera || !figs?.length) return null;
  camera.getWorldDirection(_f);
  camera.getWorldPosition(_c);
  let best = null;
  for (const f of figs) {
    const E = f?.eyesWorld?.(_e[0], _e[1]);
    if (!E) continue;
    const d0 = _t.subVectors(E[0], _c).dot(_f), d1 = _t.subVectors(E[1], _c).dot(_f);
    const d = R.autofocus.eye === 'middle' ? (d0 + d1) / 2 : Math.min(d0, d1);
    if (d > (camera.near ?? 0) && (best == null || d < best)) best = d;
  }
  return best;
}

/**
 * The focus eased toward its target (pure; m): in dioptres (1/m), as a focus pull's ring turns, at rules autofocus.ease
 * per second; snapped when there is none yet or it jumps by more than snapDioptres (a cut, another figure).
 */
export function easeFocus(cur, target, dt, R = RULES) {
  if (target == null || !(target > 0)) return cur;
  if (cur == null || !(cur > 0)) return target;
  const a = 1 / cur, b = 1 / target;
  if (Math.abs(a - b) > R.autofocus.snapDioptres) return target;
  const k = 1 - Math.exp(-R.autofocus.ease * Math.max(0, dt));
  return 1 / (a + (b - a) * k);
}

/** The figures in a scene (its top two levels: OperatorFigure's group carries userData.figure), shown, with eyes. */
export function figuresIn(scene) {
  const out = [];
  const visit = (o, depth) => {
    for (const c of o.children) {
      const f = c.userData?.figure;
      if (f?.eyesWorld && c.visible) out.push(f);
      else if (depth < 2 && c.visible) visit(c, depth + 1);
    }
  };
  if (scene) visit(scene, 0);
  return out;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * The gather (shared with the films: render/cinePost.js): over a golden-angle disc, each tap counted where its own blur
 * reaches here; a tap behind this pixel no further than this pixel's own blur (sharp things keep their edges). cover 1:
 * the alpha out is how much a blurred foreground covers this pixel (the half-resolution upsample's), else as it came in.
 */
export const DOF_GATHER = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1000 },
    focus: { value: 5 },
    cocScale: { value: 0 },
    maxCoc: { value: 12 },
    oval: { value: 1 },
    samples: { value: 48 },
    cover: { value: 0 },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float cameraNear, cameraFar, focus, cocScale, maxCoc, oval, samples, cover;
uniform vec2 resolution;
varying vec2 vUv;
float distAt(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return -perspectiveDepthToViewZ(d, cameraNear, cameraFar);
}
float fz;
float cocOf(float z) { return min(maxCoc, cocScale * abs(z - fz) / max(z, 1e-3)); }
void main() {
  // (focus < 0: on what is in the middle of the picture)
  fz = focus >= 0.0 ? focus : min(min(distAt(vec2(0.5)), distAt(vec2(0.48, 0.5))), distAt(vec2(0.52, 0.5)));
  float z0 = distAt(vUv);
  float c0 = cocOf(z0);
  vec4 sum = texture2D(tDiffuse, vUv);
  float wsum = 1.0;
  float wnear = 0.0;
  for (int i = 1; i < 64; i++) {
    if (float(i) >= samples) break;
    float fi = float(i);
    float r = sqrt(fi / samples) * maxCoc;
    float a = fi * 2.39996323;
    vec2 uv = vUv + vec2(cos(a) * oval, sin(a)) * r / resolution;
    float z = distAt(uv);
    float cs = cocOf(z);
    // behind this pixel: no further than this pixel's own blur (sharp things keep their edges)
    float c = z > z0 ? min(cs, c0) : cs;
    float w = smoothstep(r - 1.5, r + 0.5, c);
    sum += texture2D(tDiffuse, uv) * w;
    wsum += w;
    wnear += z < z0 && cs > c0 ? w : 0.0;
  }
  vec4 o = sum / wsum;
  if (cover > 0.5) o.a = clamp(wnear, 0.0, 1.0);
  gl_FragColor = o;
}`,
};

/** The half-resolution gather brought up: its four taps by their depth against this pixel's, mixed in by the blur here. */
const DOF_UPSAMPLE = {
  uniforms: {
    tSharp: { value: null },
    tBlur: { value: null },
    tDepth: { value: null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1000 },
    focus: { value: 5 },
    cocScale: { value: 0 },
    maxCoc: { value: 12 },
    low: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tSharp, tBlur, tDepth;
uniform float cameraNear, cameraFar, focus, cocScale, maxCoc;
uniform vec2 low;
varying vec2 vUv;
float distAt(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar); }
void main() {
  vec4 s = texture2D(tSharp, vUv);
  float fz = focus >= 0.0 ? focus : min(min(distAt(vec2(0.5)), distAt(vec2(0.48, 0.5))), distAt(vec2(0.52, 0.5)));
  float z = distAt(vUv);
  float c0 = min(maxCoc, cocScale * abs(z - fz) / max(z, 1e-3));
  vec2 p = vUv * low - 0.5;
  vec2 f = fract(p), b0 = floor(p);
  vec4 acc = vec4(0.0);
  float ws = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 uv = (b0 + o + 0.5) / low;
    float zi = distAt(uv);
    vec2 bw = mix(1.0 - f, f, o);
    float w = bw.x * bw.y / (0.02 + abs(zi - z) / max(z, 1e-3));
    acc += texture2D(tBlur, uv) * w;
    ws += w;
  }
  vec4 b = acc / max(ws, 1e-6);
  float a = max(smoothstep(0.5, 1.5, c0), b.a);
  gl_FragColor = vec4(mix(s.rgb, b.rgb, a), s.a);
}`,
};

const mat = (S) => new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(S.uniforms), vertexShader: S.vertexShader, fragmentShader: S.fragmentShader, depthTest: false, depthWrite: false });

/**
 * The pass's work (WebGL): input texture + its depth → out (a target, or null: the target the renderer has), at full or
 * half resolution by the settings (dofSettings). Used by DofPass (the game's chain) and StageDof (the editor stage).
 */
export class DofCore {
  constructor() {
    this.gather = mat(DOF_GATHER);
    this.up = mat(DOF_UPSAMPLE);
    this.quad = new FullScreenQuad(this.gather);
    this.half = null;
  }
  /** s: dofSettings's; w, h: the frame's size in pixels. */
  render(renderer, input, depth, camera, s, out, w, h) {
    const G = this.gather.uniforms;
    const half = (s.scale ?? 1) < 1;
    const k = half ? s.scale : 1;
    const lw = Math.max(1, Math.round(w * k)), lh = Math.max(1, Math.round(h * k));
    G.tDiffuse.value = input;
    G.tDepth.value = depth;
    G.cameraNear.value = camera.near;
    G.cameraFar.value = camera.far;
    G.focus.value = s.focus;
    // (the blur in the gather's own pixels: at half resolution half as many)
    G.cocScale.value = s.cocScale * k;
    G.maxCoc.value = s.maxCoc * k;
    G.samples.value = s.samples;
    G.cover.value = half ? 1 : 0;
    G.resolution.value.set(lw, lh);
    const was = renderer.getRenderTarget();
    if (!half) {
      this.quad.material = this.gather;
      renderer.setRenderTarget(out);
      this.quad.render(renderer);
      renderer.setRenderTarget(was);
      return;
    }
    if (!this.half) {
      this.half = new THREE.WebGLRenderTarget(lw, lh, { type: THREE.HalfFloatType, depthBuffer: false });
      this.half.texture.minFilter = this.half.texture.magFilter = THREE.NearestFilter;
    } else if (this.half.width !== lw || this.half.height !== lh) this.half.setSize(lw, lh);
    this.quad.material = this.gather;
    renderer.setRenderTarget(this.half);
    this.quad.render(renderer);
    const U = this.up.uniforms;
    U.tSharp.value = input;
    U.tBlur.value = this.half.texture;
    U.tDepth.value = depth;
    U.cameraNear.value = camera.near;
    U.cameraFar.value = camera.far;
    U.focus.value = s.focus;
    U.cocScale.value = s.cocScale;
    U.maxCoc.value = s.maxCoc;
    U.low.value.set(lw, lh);
    this.quad.material = this.up;
    renderer.setRenderTarget(out);
    this.quad.render(renderer);
    renderer.setRenderTarget(was);
  }
  dispose() {
    this.gather.dispose();
    this.up.dispose();
    this.quad.dispose();
    this.half?.dispose();
  }
}

/**
 * In the game's chain (render/post.js, after the firefly guard, before the bloom): off unless the link asks for it
 * (parseDofParams: &dof=1, &fstop=) and the tier has it (configure's p.dof); its focus the middle of the picture, or
 * &focus=<m>. setLens(lens) to change it; frame unchanged while off (the pass not enabled).
 */
export class DofPass extends Pass {
  constructor(post, lens = null) {
    super();
    this.post = post;
    this.core = new DofCore();
    this.lens = lens ?? { ...parseDofParams(globalThis.location?.search ?? ''), on: null };
    if (this.lens.on == null) this.lens.on = !!RULES.pages.game;
    this.tier = dofTier(null);
    this.focusM = null;
    this.settings = null;
    this.enabled = false;
  }
  /** The tier's row (post.js configure: p.dof); → enabled. */
  configure(tier) {
    this.tier = tier ?? dofTier(null);
    this.enabled = !!this.lens.on && !!this.tier.on;
    return this.enabled;
  }
  setLens(lens) {
    this.lens = { ...this.lens, ...lens };
    return this.configure(this.tier);
  }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.post?.camera;
    const depth = this.post?.groundFog?.depthOf?.() ?? readBuffer.depthTexture ?? null;
    const w = readBuffer.width, h = readBuffer.height;
    const s = (this.settings = dofSettings({ lens: this.lens, camera: cam, widthPx: w, tier: this.tier, focus: this.lens.focus === 'auto' ? this.focusM : this.lens.focus }));
    if (!s.on || !depth) {
      // (nothing to blur this frame: the frame as it came, into the buffer the chain reads next)
      this.copy ??= new FullScreenQuad(new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false }));
      this.copy.material.map = readBuffer.texture;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.copy.render(renderer);
      return;
    }
    this.core.render(renderer, readBuffer.texture, depth, cam, s, this.renderToScreen ? null : writeBuffer, w, h);
  }
  dispose() {
    this.core.dispose();
    this.copy?.material.dispose();
    this.copy?.dispose();
  }
}

/**
 * The editor stage's depth of field (render/stage.js draw): the view's lens (v.dof: parseDofParams's, its on resolved by
 * the page), its focus eased on the nearest figure's eyes per view; the frame drawn into render/skinSSS.js
 * StageSkinSSS's linear HDR target (its depth kept), the SSS where the tier has it, this, then the output pass.
 */
export class StageDof {
  constructor() {
    this.core = new DofCore();
    this.rt = null;
  }
  /** The settings for view v this frame (its focus eased: v.dofFocus); tier a row or a tier's name; dt s since its last frame. */
  settingsFor(v, scene, camera, w, tier, dt) {
    const lens = v.dof;
    if (typeof tier !== 'object' || !tier) tier = dofTier(tier);
    if (!lens?.on || !tier.on || !camera?.isPerspectiveCamera) return null;
    let focus = null;
    if (lens.focus !== 'auto') focus = lens.focus;
    else {
      const figs = typeof lens.figures === 'function' ? lens.figures() : figuresIn(scene);
      const target = eyeFocus(figs, camera);
      v.dofFocus = target != null ? easeFocus(v.dofFocus ?? null, target, dt) : null;
      focus = v.dofFocus;
    }
    const s = dofSettings({ lens, camera, widthPx: w, tier, focus });
    v.dofNow = s.on ? { focus: s.focus, fstop: lens.fstop, focal: +s.focal.toFixed(1), maxCoc: +s.maxCoc.toFixed(1), scale: s.scale, samples: s.samples } : null;
    return s.on ? s : null;
  }
  /** The post step for StageSkinSSS.draw: the HDR target in, → the target the output pass reads. */
  post(s, camera) {
    return (r, src) => {
      const w = src.width, h = src.height;
      if (!this.rt) this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
      else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
      this.core.render(r, src.texture, src.depthTexture, camera, s, this.rt, w, h);
      return this.rt;
    };
  }
  dispose() {
    this.core.dispose();
    this.rt?.dispose();
  }
}

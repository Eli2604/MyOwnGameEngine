import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import RULES from '../files/rules/taa.json' with { type: 'json' };
import { velocityFrame, velocityTimes } from './velocity.js';

/**
 * Temporal anti-aliasing and upscaling on the WebGL path (FEAT-339, AAA roadmap A2; docs/engine/rendering/temporal-aa.md;
 * the numbers: src/files/rules/taa.json, the tier's in render/quality.js TIER_SECTIONS.taa).
 *
 *   jitter   the projection moved by a sub-pixel Halton (2, 3) offset each frame (beginFrame; put back by endFrame):
 *            pixel k's sample lies at k + 0.5 − j (j in rendered pixels)
 *   motion   MotionPass (render/post.js, after the overlay): each rendered pixel's motion in UV since the last frame,
 *            the camera's (from the depth: this frame's unjittered inverse view-projection, last frame's) plus the
 *            surface's own (the velocity target: render/velocity.js), taken from the nearest of its 3×3 (the edges
 *            of what moves keep its motion); the reactive mask beside it
 *   resolve  TAAPass (the chain's last): for each display pixel, the 3×3 rendered samples round it weighed by their
 *            distance to it (a Gaussian: unjittered, and upscaled when the display has more pixels: TAAU); the
 *            history read where the motion says (Catmull-Rom), clipped to the neighbourhood in YCoCg (the variance
 *            box within the min-max box), blended in by the feedback (less where it moves fast, less where reactive,
 *            none off the screen or after a reset), luminance-weighted against flicker
 *   sharpen  RCAS (AMD FidelityFX FSR1's robust contrast-adaptive sharpening, MIT) from the history to the screen
 *
 * The history is the display's size (RGBA16F, two of them, swapped): on medium and low (TAAU) the scene renders at the
 * tier's scale and the canvas holds the display's pixels (render/view.js fitCanvas).
 */

export const TAA_RULES = RULES;
const T = { ...RULES.tiers };
delete T._;
/** The tier table (ultra .. lowest): on, jitter, sharpen, upscale. */
export const TAA_TIERS = T;

/** The radical inverse of index in base (Halton: 1 → 1/2, 2 → 1/4, 3 → 3/4 in base 2). */
export function halton(index, base) {
  let f = 1;
  let r = 0;
  let i = index;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/** n sub-pixel offsets in (−0.5, 0.5): Halton (bases) from index 1. */
export function jitterSequence(n, bases = RULES.jitter.bases) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push([halton(i, bases[0]) - 0.5, halton(i, bases[1]) - 0.5]);
  return out;
}

/**
 * A projection matrix moved by (jx, jy) rendered pixels of a W × H target: the picture's content shifts by +j, so pixel
 * k samples the unjittered picture at k + 0.5 − j. (Elements 8 and 9: x and y by the view's z; an orthographic camera's
 * 12 and 13.) In place; → P.
 */
export function jitterProjection(P, jx, jy, W, H) {
  const e = P.elements;
  const dx = (2 * jx) / W, dy = (2 * jy) / H;
  if (e[15] === 0) {
    e[8] -= dx;
    e[9] -= dy;
  } else {
    e[12] += dx;
    e[13] += dy;
  }
  return P;
}

/** RGB to YCoCg and back (the clipping's space: the luma apart from the chroma). */
export const toYCoCg = ([r, g, b]) => [0.25 * r + 0.5 * g + 0.25 * b, 0.5 * r - 0.5 * b, -0.25 * r + 0.5 * g - 0.25 * b];
export const fromYCoCg = ([y, co, cg]) => [y + co - cg, y + cg, y - co - cg];

/** The history q clipped toward the centre of the box [mn, mx] (Playdead's clip: along the line to the centre). */
export function clipAABB(q, mn, mx) {
  const c = mn.map((v, i) => 0.5 * (v + mx[i]));
  const e = mn.map((v, i) => 0.5 * (mx[i] - v) + 1e-5);
  const v = q.map((x, i) => x - c[i]);
  const m = Math.max(...v.map((x, i) => Math.abs(x / e[i])));
  return m > 1 ? c.map((x, i) => x + v[i] / m) : q.slice();
}

/** The neighbourhood's box: its min-max, narrowed to mean ± gamma σ (Salvi's variance clip). samples: YCoCg triples. */
export function neighbourBox(samples, gamma = RULES.resolve.clipGamma) {
  const n = samples.length;
  const mean = [0, 1, 2].map((i) => samples.reduce((s, c) => s + c[i], 0) / n);
  const sd = [0, 1, 2].map((i) => Math.sqrt(Math.max(0, samples.reduce((s, c) => s + c[i] * c[i], 0) / n - mean[i] * mean[i])));
  const lo = [0, 1, 2].map((i) => Math.min(...samples.map((c) => c[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...samples.map((c) => c[i])));
  return { min: lo.map((v, i) => Math.max(v, mean[i] - gamma * sd[i])), max: hi.map((v, i) => Math.min(v, mean[i] + gamma * sd[i])) };
}

/**
 * How much of the history a pixel keeps (TAA_RESOLVE's feed): feedMax still, down to feedMin at fastPx display pixels
 * a frame, × (1 − k × reactive); 0 off the screen or after a reset.
 */
export function feedbackOf({ speedPx = 0, reactive = 0, off = false, reset = false } = {}, R = RULES) {
  if (off || reset) return 0;
  const Q = R.resolve;
  const s = Math.min(1, Math.max(0, speedPx / Q.fastPx));
  const f = Q.feedMax + (Q.feedMin - Q.feedMax) * s;
  return f * (1 - R.reactive.k * Math.min(1, Math.max(0, reactive)));
}

/** RCAS on one pixel (FSR1): e the centre, b d f h above, left, right, below (RGB 0..1); sharp in stops (0 the most). */
export function rcasPixel(b, d, e, f, h, sharp = 0) {
  const mn4 = [0, 1, 2].map((i) => Math.min(b[i], d[i], f[i], h[i]));
  const mx4 = [0, 1, 2].map((i) => Math.max(b[i], d[i], f[i], h[i]));
  const hitMin = [0, 1, 2].map((i) => Math.min(mn4[i], e[i]) / (4 * mx4[i] + 1e-5));
  const hitMax = [0, 1, 2].map((i) => (1 - Math.max(mx4[i], e[i])) / (4 * mn4[i] - 4 - 1e-5));
  const lobeRGB = [0, 1, 2].map((i) => Math.max(-hitMin[i], hitMax[i]));
  const lobe = Math.max(-0.1875, Math.min(Math.max(...lobeRGB), 0)) * 2 ** -sharp;
  return [0, 1, 2].map((i) => (lobe * (b[i] + d[i] + f[i] + h[i]) + e[i]) / (4 * lobe + 1));
}

// ---- the shaders ----

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The motion: the camera's from the depth plus the surface's own (velocity target), from the nearest of the 3×3. */
export const MOTION_FRAG = /* glsl */ `
uniform highp sampler2D tDepth;
uniform highp sampler2D tVel;
uniform highp sampler2D tVelOver;
uniform mat4 uInvVP;
uniform mat4 uPrevVP;
uniform vec2 uJitterUv;
varying vec2 vUv;
void main() {
  ivec2 size = textureSize(tDepth, 0);
  ivec2 p = ivec2(vUv * vec2(size));
  // the nearest surface of the 3x3 (its motion carries over the edge of what moves)
  float dMin = 2.0;
  ivec2 q = p;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      ivec2 k = clamp(p + ivec2(x, y), ivec2(0), size - 1);
      float d = texelFetch(tDepth, k, 0).r;
      if (d < dMin) { dMin = d; q = k; }
    }
  vec2 uv = (vec2(q) + 0.5) / vec2(size) - uJitterUv;
  vec4 w = uInvVP * vec4(uv * 2.0 - 1.0, dMin * 2.0 - 1.0, 1.0);
  vec3 world = w.xyz / w.w;
  vec4 pc = uPrevVP * vec4(world, 1.0);
  vec2 prev = pc.w > 0.0 ? pc.xy / pc.w * 0.5 + 0.5 : uv;
  vec2 motion = uv - prev;
  vec4 v = texelFetch(tVel, q, 0);
  // (the sky, what nothing was drawn on: no motion of its own; a surface's own where it wrote one)
  if (dMin < 1.0 && v.a > 0.5) motion += v.xy;
  float reactive = clamp(max(texelFetch(tVel, p, 0).b, texelFetch(tVelOver, p, 0).b), 0.0, 1.0);
  gl_FragColor = vec4(motion, reactive, dMin);
}`;

/** The resolve (see the head): this frame's samples round the display pixel, the history clipped and blended in. */
export const TAA_RESOLVE = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tHistory;
uniform highp sampler2D tMotion;
uniform vec2 uInSize;
uniform vec2 uOutSize;
uniform vec2 uJitter;
uniform float uFeedMin, uFeedMax, uFastPx, uClipGamma, uFilter, uReactiveK, uConfidence, uReset;
// (the look bench's still shot: >= 0 this frame's share of a plain average of the cycle's frames, 0 the history held)
uniform float uFixed;
varying vec2 vUv;
vec3 toYCoCg(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 clipAABB(vec3 q, vec3 mn, vec3 mx) {
  vec3 c = 0.5 * (mx + mn);
  vec3 e = 0.5 * (mx - mn) + 1e-5;
  vec3 v = q - c;
  vec3 a = abs(v / e);
  float m = max(a.x, max(a.y, a.z));
  return m > 1.0 ? c + v / m : q;
}
// the history by Catmull-Rom in five bilinear taps
vec3 historyAt(vec2 uv) {
  vec2 sp = uv * uOutSize;
  vec2 t1 = floor(sp - 0.5) + 0.5;
  vec2 f = sp - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (t1 - 1.0) / uOutSize;
  vec2 t3 = (t1 + 2.0) / uOutSize;
  vec2 t12 = (t1 + w2 / w12) / uOutSize;
  vec3 r = texture2D(tHistory, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y);
  r += texture2D(tHistory, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y);
  r += texture2D(tHistory, t12).rgb * (w12.x * w12.y);
  r += texture2D(tHistory, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y);
  r += texture2D(tHistory, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / ws, vec3(0.0));
}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  if (uFixed == 0.0 && uReset < 0.5) {
    // (the bench's still shot held: as it is, its weight with it)
    gl_FragColor = texelFetch(tHistory, ivec2(gl_FragCoord.xy), 0);
    return;
  }
  vec2 pIn = vUv * uInSize;
  ivec2 kc = ivec2(floor(pIn + uJitter));
  ivec2 lim = ivec2(uInSize) - 1;
  vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0);
  vec3 lo = vec3(1e9), hi = vec3(-1e9);
  float wsum = 0.0, wmax = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      ivec2 k = clamp(kc + ivec2(x, y), ivec2(0), lim);
      vec3 c = texelFetch(tColor, k, 0).rgb;
      vec2 d = vec2(k) + 0.5 - uJitter - pIn;
      float w = exp(-uFilter * dot(d, d));
      sum += c * w;
      wsum += w;
      wmax = max(wmax, w);
      vec3 yc = toYCoCg(c);
      m1 += yc;
      m2 += yc * yc;
      lo = min(lo, yc);
      hi = max(hi, yc);
    }
  vec3 cur = sum / max(wsum, 1e-5);
  if (uFixed > 0.0) {
    // (the bench's still shot: every frame's samples since the reset, each by its reconstruction weight (TAAU: a display
    // pixel far from this frame's samples takes little of it), the weights so far in the history's alpha; unclipped)
    vec4 hf = texelFetch(tHistory, ivec2(gl_FragCoord.xy), 0);
    float hw = uReset > 0.5 ? 0.0 : hf.a;
    gl_FragColor = vec4((hf.rgb * hw + cur * wsum) / max(hw + wsum, 1e-5), hw + wsum);
    return;
  }
  vec3 mean = m1 / 9.0;
  vec3 sd = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0)));
  vec3 bmin = max(lo, mean - uClipGamma * sd);
  vec3 bmax = min(hi, mean + uClipGamma * sd);
  vec4 mo = texelFetch(tMotion, clamp(ivec2(pIn), ivec2(0), lim), 0);
  vec2 prevUv = vUv - mo.xy;
  float off = (prevUv.x < 0.0 || prevUv.y < 0.0 || prevUv.x > 1.0 || prevUv.y > 1.0) ? 1.0 : 0.0;
  vec3 hist = fromYCoCg(clipAABB(toYCoCg(historyAt(prevUv)), bmin, bmax));
  float speed = length(mo.xy * uOutSize);
  float feed = mix(uFeedMax, uFeedMin, clamp(speed / uFastPx, 0.0, 1.0));
  feed *= 1.0 - uReactiveK * clamp(mo.z, 0.0, 1.0);
  float alpha = (1.0 - feed) * mix(1.0, wmax, uConfidence);
  alpha = clamp(alpha, 0.0, 1.0);
  if (off > 0.5 || uReset > 0.5) alpha = 1.0;
  // (luminance-weighted: a bright sample of one frame does not flicker through the history)
  float wc = alpha / (1.0 + lum(cur));
  float wh = (1.0 - alpha) / (1.0 + lum(hist));
  vec3 res = (cur * wc + hist * wh) / max(wc + wh, 1e-5);
  gl_FragColor = vec4(res, 1.0);
}`;

/** RCAS (FSR1): the sharpening from the history to the screen. uSharp: exp2(−stops); 0: a copy. */
export const RCAS_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uSharp;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 lim = textureSize(tDiffuse, 0) - 1;
  vec3 e = texelFetch(tDiffuse, clamp(p, ivec2(0), lim), 0).rgb;
  if (uSharp <= 0.0) { gl_FragColor = vec4(e, 1.0); return; }
  vec3 b = texelFetch(tDiffuse, clamp(p + ivec2(0, 1), ivec2(0), lim), 0).rgb;
  vec3 d = texelFetch(tDiffuse, clamp(p - ivec2(1, 0), ivec2(0), lim), 0).rgb;
  vec3 f = texelFetch(tDiffuse, clamp(p + ivec2(1, 0), ivec2(0), lim), 0).rgb;
  vec3 h = texelFetch(tDiffuse, clamp(p - ivec2(0, 1), ivec2(0), lim), 0).rgb;
  vec3 mn4 = min(min(b, d), min(f, h));
  vec3 mx4 = max(max(b, d), max(f, h));
  vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1e-5);
  vec3 hitMax = (1.0 - max(mx4, e)) / (4.0 * mn4 - 4.0 - 1e-5);
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * uSharp;
  vec3 c = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// ---- the frame: jitter, the matrices, the resets ----

const _vp = new THREE.Matrix4();
const _dir = new THREE.Vector3();

/**
 * The TAA's state across frames (render/view.js: view.taa): the jitter's place in its cycle, last frame's
 * view-projection, whether the history is to be thrown away.
 */
export class TemporalAA {
  constructor(rules = RULES) {
    this.R = rules;
    this.tier = TAA_TIERS.high;
    this.seq = jitterSequence(this.tier.jitter);
    this.index = 0;
    this.jitter = [0, 0];
    this.on = false;
    this.needsReset = true;
    this.frames = 0; // (since the last reset: the bench's convergence)
    this.curVP = new THREE.Matrix4();
    this.prevVP = new THREE.Matrix4();
    this.invVP = new THREE.Matrix4();
    this.hasPrev = false;
    this.lastPos = null;
    this.lastDir = new THREE.Vector3();
    this.savedP = new THREE.Matrix4();
    this.savedPI = new THREE.Matrix4();
    this.applied = null;
    // the look bench (?bench=: render/view.js): any change of the view starts the history again, which then is the
    // plain average of one jitter cycle's frames and is held from there (the same picture however many frames the
    // bench waits: deterministic)
    this.bench = false;
  }

  /** The bench's share of this frame (-1: the usual blend; 1/(n+1) while averaging the cycle; 0: held). */
  fixedShare() {
    if (!this.bench) return -1;
    const n = this.frames;
    return n < this.seq.length ? 1 / (n + 1) : 0;
  }

  /** The tier's row (TAA_TIERS[name]) and whether TAA runs at all now. */
  configure(row, on = !!row?.on) {
    const r = row ?? TAA_TIERS.high;
    if (r.jitter !== this.tier.jitter) this.seq = jitterSequence(r.jitter);
    if (on !== this.on || r !== this.tier) this.reset();
    this.tier = r;
    this.on = on;
  }

  /** The history thrown away at the next frame, the jitter's cycle from its start (deterministic: the bench). */
  reset() {
    this.needsReset = true;
    this.index = 0;
    this.frames = 0;
    this.hasPrev = false;
  }

  /** The frame's start, before anything is drawn (render/view.js render): last frame's bones and times kept. */
  frameStart() {
    velocityFrame();
  }

  /**
   * Before the scene is drawn into the chain (W × H rendered pixels): the cut test, the matrices (unjittered),
   * the jitter put on the camera's projection. → the jitter (rendered pixels).
   */
  beginFrame(camera, W, H) {
    velocityTimes();
    camera.updateMatrixWorld();
    // a cut: moved or turned too far in one frame
    const pos = camera.getWorldPosition(new THREE.Vector3());
    camera.getWorldDirection(_dir);
    if (this.lastPos) {
      const moved = pos.distanceTo(this.lastPos);
      const turned = Math.acos(Math.min(1, Math.max(-1, _dir.dot(this.lastDir))));
      if (moved > this.R.reset.move || turned > this.R.reset.turn) this.reset();
    }
    this.lastPos = pos;
    this.lastDir.copy(_dir);
    this.prevVP.copy(this.hasPrev ? this.curVP : _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.bench && this.hasPrev && !this.curVP.equals(this.prevVP)) this.reset();
    if (!this.hasPrev) this.prevVP.copy(this.curVP);
    this.invVP.copy(this.curVP).invert();
    this.hasPrev = true;
    if (!this.on) {
      this.jitter = [0, 0];
      return this.jitter;
    }
    const j = this.seq[this.index % this.seq.length];
    this.index = (this.index + 1) % this.seq.length;
    this.jitter = [j[0], j[1]];
    this.savedP.copy(camera.projectionMatrix);
    this.savedPI.copy(camera.projectionMatrixInverse);
    jitterProjection(camera.projectionMatrix, j[0], j[1], W, H);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.applied = camera;
    return this.jitter;
  }

  /** After the chain: the camera's own projection back (unless something set a new one meanwhile). */
  endFrame() {
    const c = this.applied;
    this.applied = null;
    if (c) {
      c.projectionMatrix.copy(this.savedP);
      c.projectionMatrixInverse.copy(this.savedPI);
    }
    this.frames++;
  }

  /** The history to be dropped this frame (read by TAAPass, then cleared). */
  takeReset() {
    const r = this.needsReset;
    this.needsReset = false;
    return r;
  }
}

// ---- the passes ----

const quadMat = (frag, uniforms) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false });

/** Records the target the scene was drawn into this frame (after the RenderPass; draws nothing). */
export class SceneMark extends Pass {
  constructor(post) {
    super();
    this.post = post;
    this.needsSwap = false;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.post.sceneTarget = readBuffer;
  }
}

/** The motion target (rendered size, RGBA16F): motion (UV), reactive, depth. After the overlay; draws only into its own. */
export class MotionPass extends Pass {
  constructor(post, taa) {
    super();
    this.post = post;
    this.taa = taa;
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.target.texture.name = 'taa.motion';
    this.material = quadMat(MOTION_FRAG, {
      tDepth: { value: null },
      tVel: { value: null },
      tVelOver: { value: null },
      uInvVP: { value: taa.invVP },
      uPrevVP: { value: taa.prevVP },
      uJitterUv: { value: new THREE.Vector2() },
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) {
    this.target.setSize(w, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    try {
      this.draw(renderer, readBuffer);
    } catch (e) {
      this.post.taaFail?.(`the motion pass: ${e?.message ?? e}`);
    }
  }
  draw(renderer, readBuffer) {
    const S = this.post.sceneTarget ?? readBuffer;
    const U = this.material.uniforms;
    U.tDepth.value = S.depthTexture;
    U.tVel.value = S.textures[1] ?? null;
    U.tVelOver.value = readBuffer.textures[1] ?? U.tVel.value;
    // (the jitter in UV: pixel k's depth was sampled at k + 0.5 − j of the unjittered picture)
    U.uJitterUv.value.set(this.taa.jitter[0] / this.target.width, this.taa.jitter[1] / this.target.height);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }
  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/** The TAA's frames at which it checks itself (TAAPass.selfCheck) until one tells. */
const CHECK_AT = [4, 30, 90, 240, 600];

/** The brightest channel at a 5 × 5 grid of a target's texels (null: the canvas), or null if they cannot be read. */
export function readGrid(renderer, target) {
  const gl = renderer.getContext();
  renderer.setRenderTarget(target);
  const w = target ? target.width : gl.drawingBufferWidth;
  const h = target ? target.height : gl.drawingBufferHeight;
  const float = !!target && target.texture?.type !== THREE.UnsignedByteType;
  const buf = float ? new Float32Array(4) : new Uint8Array(4);
  for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
  const out = [];
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const x = Math.min(w - 1, Math.floor(((i + 0.5) / 5) * w));
      const y = Math.min(h - 1, Math.floor(((j + 0.5) / 5) * h));
      gl.readPixels(x, y, 1, 1, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, buf);
      const k = float ? 1 : 1 / 255;
      out.push(Math.max(buf[0], buf[1], buf[2]) * k);
    }
  if (gl.getError() !== gl.NO_ERROR) return null;
  return out;
}

/**
 * Whether a resolved frame is black where its input is not: input and output the brightest channel at the same
 * points (readGrid). → true (black), false (fine), null (nothing known: unreadable, or the input dark too).
 */
export function frameBlack(input, output, lit = 0.02, black = 1.5 / 255) {
  if (!input || !output || !input.length || !output.length) return null;
  const inMax = Math.max(...input.map((v) => (Number.isFinite(v) ? v : 0)));
  if (inMax <= lit) return null;
  return Math.max(...output.map((v) => (Number.isFinite(v) ? v : 0))) < black;
}

/**
 * The resolve and the sharpening (the chain's last pass): to the screen, at the display's size (TAAU: larger than
 * the chain's targets), else into the write buffer.
 */
export class TAAPass extends Pass {
  constructor(post, taa, motion) {
    super();
    this.post = post;
    this.taa = taa;
    this.motion = motion;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.history = [new THREE.WebGLRenderTarget(4, 4, opt), new THREE.WebGLRenderTarget(4, 4, opt)];
    this.history[0].texture.name = this.history[1].texture.name = 'taa.history';
    this.cur = 0;
    this.inSize = new THREE.Vector2(4, 4);
    this.outSize = new THREE.Vector2(4, 4);
    this.display = null; // (the display's pixels, TAAU: set by render/post.js setSize)
    const Q = RULES.resolve;
    this.resolve = quadMat(TAA_RESOLVE, {
      tColor: { value: null },
      tHistory: { value: null },
      tMotion: { value: null },
      uInSize: { value: this.inSize },
      uOutSize: { value: this.outSize },
      uJitter: { value: new THREE.Vector2() },
      uFeedMin: { value: Q.feedMin },
      uFeedMax: { value: Q.feedMax },
      uFastPx: { value: Q.fastPx },
      uClipGamma: { value: Q.clipGamma },
      uFilter: { value: Q.filter },
      uReactiveK: { value: RULES.reactive.k },
      uConfidence: { value: 0 },
      uReset: { value: 1 },
      uFixed: { value: -1 },
    });
    this.sharpen = quadMat(RCAS_FRAG, { tDiffuse: { value: null }, uSharp: { value: 0 } });
    this.quadR = new FullScreenQuad(this.resolve);
    this.quadS = new FullScreenQuad(this.sharpen);
    this._v = new THREE.Vector4();
  }

  setSize(w, h) {
    this.inSize.set(w, h);
    this.fitOut();
  }

  /** The display's pixels (TAAU) or null (the chain's size). */
  setDisplay(w, h) {
    this.display = w && h ? [Math.round(w), Math.round(h)] : null;
    this.fitOut();
  }

  fitOut() {
    const [w, h] = this.display ?? [this.inSize.x, this.inSize.y];
    if (w === this.outSize.x && h === this.outSize.y) return;
    this.outSize.set(w, h);
    for (const t of this.history) t.setSize(w, h);
    this.taa.reset();
  }

  render(renderer, writeBuffer, readBuffer) {
    try {
      this.draw(renderer, writeBuffer, readBuffer);
    } catch (e) {
      this.post.taaFail?.(`the resolve: ${e?.message ?? e}`);
      return;
    }
    this.frames = (this.frames ?? 0) + 1;
    if (this.checked || !CHECK_AT.includes(this.frames)) return;
    try {
      const why = this.selfCheck(renderer, writeBuffer, readBuffer);
      if (why) this.post.taaFail?.(why);
    } catch {
      // (the check itself failed: nothing known, the TAA kept)
    }
  }

  /**
   * The TAA's check (WP-TAA2), at a few of its first frames until one tells: its programs linked, and the frame it
   * resolved not black where its input is not (a 5 × 5 grid of texels read back from both: once, a stall of a
   * frame). → '' (fine, or nothing known yet: the input black too) or what went wrong.
   */
  selfCheck(renderer, writeBuffer, readBuffer) {
    const P = renderer.properties;
    for (const m of [this.resolve, this.sharpen, this.motion.material]) {
      const prog = P?.get?.(m)?.currentProgram;
      if (prog?.diagnostics && prog.diagnostics.runnable === false) {
        this.checked = true;
        return `its program ${m.name || 'pass'} did not link`;
      }
    }
    const was = renderer.getRenderTarget();
    const input = readGrid(renderer, readBuffer);
    const output = readGrid(renderer, this.renderToScreen ? null : writeBuffer);
    renderer.setRenderTarget(was);
    const v = frameBlack(input, output);
    if (v === null) return '';
    this.checked = true;
    return v ? 'its frame came out black while the scene\'s was not' : '';
  }

  draw(renderer, writeBuffer, readBuffer) {
    const U = this.resolve.uniforms;
    const tier = this.taa.tier;
    const up = this.outSize.x > this.inSize.x + 0.5;
    U.tColor.value = readBuffer.texture;
    U.tMotion.value = this.motion.target.texture;
    U.tHistory.value = this.history[this.cur].texture;
    U.uJitter.value.set(this.taa.jitter[0], this.taa.jitter[1]);
    U.uConfidence.value = up ? RULES.upscale.confidence : 0;
    U.uReset.value = this.taa.takeReset() ? 1 : 0;
    U.uFixed.value = this.taa.fixedShare();
    const next = this.history[1 - this.cur];
    renderer.setRenderTarget(next);
    this.quadR.render(renderer);
    this.cur = 1 - this.cur;
    // the sharpening, to the screen (the canvas's whole drawing buffer: TAAU's is larger than the renderer's size)
    this.sharpen.uniforms.tDiffuse.value = next.texture;
    this.sharpen.uniforms.uSharp.value = tier.sharpen >= 0 ? 2 ** -tier.sharpen : 0;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      if (this.display) {
        const gl = renderer.getContext();
        renderer.state.viewport(this._v.set(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight));
      }
      this.quadS.render(renderer);
      if (this.display) renderer.setRenderTarget(null); // (the renderer's own viewport back)
    } else {
      renderer.setRenderTarget(writeBuffer);
      this.quadS.render(renderer);
    }
  }

  dispose() {
    for (const t of this.history) t.dispose();
    this.resolve.dispose();
    this.sharpen.dispose();
    this.quadR.dispose();
    this.quadS.dispose();
  }
}

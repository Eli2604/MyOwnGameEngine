/**
 * The picture of a world camera (library/models/camera.json; cinema/director.js): post-processing over the
 * frame the view has drawn (render/view.js), only while a camera is looked through or a movie
 * plays — the normal view never comes here.
 *
 * The frame on the screen (whatever path drew it: plain, ambient occlusion, volumetric smoke,
 * with the flames over it) is copied into a texture and run through an EffectComposer
 * (three/addons/postprocessing):
 *   input      the frame (TexturePass)
 *   dof        depth of field: a gather blur, each pixel's blur from the thin lens (cinema/lens.js
 *              cocScalePx) and a depth pre-pass of the scene; oval for an anamorphic lens
 *   bloom      bloom / glare (UnrealBloomPass): only the near-white, by how far over (CINE_BLOOM)
 *   motion     motion blur: the frame mixed with the ones before, by the shutter angle
 *              (cinema/look.js motionBlurHistory)
 *   flare      lens flare from the sun and the lit lights (render/filmStylePass.js FlarePass)
 *   final      exposure and white balance, the grade (cinema/look.js applyGrade: the film stocks'
 *              channel mixer, duotone and kept hue too), anamorphic streaks, lens distortion,
 *              chromatic aberration, vignette, film grain, the letterbox
 *   style      a film look's or drawn style's pass (render/filmStylePass.js StylePass: PLAN3 EL)
 * then onto the screen, with a dissolve, a wipe or an iris from the last picture of the shot
 * before, fades, a held frame (freeze), and another camera's picture beside it or inset.
 * The motion blur is the frames before (history) or, on the higher tiers, each pixel along the
 * camera's motion (VelocityBlurPass); the tiers: cinema/filmStyles.js FILM_LOOK_TIERS.
 * The values are display values (the frame is tone mapped already), as the grade's are.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { StylePass, FlarePass, VelocityBlurPass } from './filmStylePass.js';
import { FILM_LOOK_TIERS } from '../cinema/filmStyles.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Depth of field: a gather over a golden-angle disc, each sample counted where its own blur reaches here. */
const DOF = {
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
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float cameraNear, cameraFar, focus, cocScale, maxCoc, oval, samples;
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
  }
  gl_FragColor = sum / wsum;
}`,
};

/** The look: exposure, white balance, the grade, streaks, distortion, aberration, vignette, grain, bars. */
const FINAL = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    time: { value: 0 },
    gainExp: { value: 1 },
    wb: { value: new THREE.Vector3(1, 1, 1) },
    lift: { value: new THREE.Vector3(0, 0, 0) },
    gamma: { value: new THREE.Vector3(1, 1, 1) },
    gain: { value: new THREE.Vector3(1, 1, 1) },
    sat: { value: 1 },
    contrast: { value: 1 },
    mono: { value: 0 },
    bleach: { value: 0 },
    nightVision: { value: 0 },
    mixR: { value: new THREE.Vector3(1, 0, 0) },
    mixG: { value: new THREE.Vector3(0, 1, 0) },
    mixB: { value: new THREE.Vector3(0, 0, 1) },
    duoLo: { value: new THREE.Vector3(0, 0, 0) },
    duoHi: { value: new THREE.Vector3(1, 1, 1) },
    duo: { value: 0 },
    keepHue: { value: 0 },
    keepWidth: { value: 0.06 },
    keep: { value: 0 },
    grain: { value: 0 },
    vignette: { value: 0 },
    chromatic: { value: 0 },
    distortion: { value: 0 },
    streaks: { value: 0 },
    bars: { value: new THREE.Vector2(0, 0) },
    frameAspect: { value: 1.78 },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 resolution, bars;
uniform float time, gainExp, sat, contrast, mono, bleach, nightVision, grain, vignette, chromatic, distortion, streaks, frameAspect, duo, keepHue, keepWidth, keep;
uniform vec3 wb, lift, gamma, gain, mixR, mixG, mixB, duoLo, duoHi;
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hueOf(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  if (d < 1e-6) return 0.0;
  float h = mx == c.r ? (c.g - c.b) / d : mx == c.g ? 2.0 + (c.b - c.r) / d : 4.0 + (c.r - c.g) / d;
  h /= 6.0;
  return h < 0.0 ? h + 1.0 : h;
}
vec2 toUv(vec2 q) { return bars + (q / vec2(frameAspect, 1.0) + 0.5) * (1.0 - 2.0 * bars); }
void main() {
  vec2 f = (vUv - bars) / (1.0 - 2.0 * bars);
  if (f.x < 0.0 || f.x > 1.0 || f.y < 0.0 || f.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // lens distortion in the frame (the corners stay the corners: cinema/lens.js distortRadius)
  vec2 p = (f - 0.5) * vec2(frameAspect, 1.0);
  float rc2 = 0.25 * (frameAspect * frameAspect + 1.0);
  float r2 = dot(p, p) / rc2;
  vec2 q = p * (1.0 + distortion * r2) / (1.0 + distortion);
  // chromatic aberration: red and blue apart towards the edges
  float ca = chromatic * 0.008 * r2;
  vec2 uvR = toUv(q * (1.0 + ca)), uvG = toUv(q), uvB = toUv(q * (1.0 - ca));
  vec3 col = vec3(texture2D(tDiffuse, uvR).r, texture2D(tDiffuse, uvG).g, texture2D(tDiffuse, uvB).b);
  vec2 qf = q / vec2(frameAspect, 1.0) + 0.5;
  if (qf.x < 0.0 || qf.x > 1.0 || qf.y < 0.0 || qf.y > 1.0) col = vec3(0.0);
  // anamorphic streaks: the bright spots smeared sideways, bluish
  if (streaks > 0.0) {
    vec3 st = vec3(0.0);
    float stepPx = resolution.x * 0.01;
    for (int i = -14; i <= 14; i++) {
      vec3 c = texture2D(tDiffuse, uvG + vec2(float(i) * stepPx / resolution.x, 0.0)).rgb;
      float b = max(0.0, max(c.r, max(c.g, c.b)) - 0.75) * 4.0;
      st += c * b * (1.0 - abs(float(i)) / 15.0);
    }
    col += st * streaks * 0.05 * vec3(0.45, 0.65, 1.25);
  }
  // exposure and white balance (in linear light)
  col = pow(max(col, 0.0), vec3(2.2)) * gainExp * wb;
  col = pow(col, vec3(1.0 / 2.2));
  // the grade: lift, gamma, gain; saturation; contrast; bleach bypass; black and white; night vision
  col = clamp(col * gain + lift * (1.0 - col), 0.0, 1.0);
  col = pow(col, 1.0 / gamma);
  col = clamp(vec3(dot(mixR, col), dot(mixG, col), dot(mixB, col)), 0.0, 1.0);
  float y = luma(col);
  col = mix(vec3(y), col, sat);
  if (keep > 0.0) {
    float dh = abs(mod(hueOf(col) - keepHue + 1.5, 1.0) - 0.5);
    float w = (1.0 - smoothstep(keepWidth, keepWidth * 2.0, dh)) * smoothstep(0.08, 0.25, max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b)));
    col = mix(col, vec3(luma(col)), keep * (1.0 - w));
  }
  col = (col - 0.5) * contrast + 0.5;
  if (bleach > 0.0) {
    float yy = clamp(luma(col), 0.0, 1.0);
    vec3 ov = yy < 0.5 ? 2.0 * col * yy : 1.0 - 2.0 * (1.0 - col) * (1.0 - yy);
    col = mix(col, ov, bleach);
  }
  col = mix(col, vec3(luma(col)), mono);
  if (duo > 0.0) col = mix(col, mix(duoLo, duoHi, clamp(luma(col), 0.0, 1.0)), duo);
  if (nightVision > 0.0) {
    float yy = min(1.0, luma(col) * 1.6) + (hash(vUv * resolution + time * 61.0) - 0.5) * 0.18;
    col = mix(col, vec3(0.15, 1.0, 0.25) * yy, nightVision);
    col *= mix(1.0, 1.0 - smoothstep(0.35, 0.75, length(f - 0.5)), nightVision);
  }
  // vignette
  col *= mix(1.0, 1.0 - smoothstep(0.25, 1.25, sqrt(r2)), vignette);
  // film grain: strongest in the mid-tones
  if (grain > 0.0) {
    float n = hash(floor(vUv * resolution / 1.5) + fract(time * 7.13) * 97.0) - 0.5;
    float m = 1.0 - abs(luma(col) - 0.5) * 1.2;
    col += n * grain * 0.22 * m;
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
};

const COPY = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }`,
};

/** Onto the screen: the dissolve from the frozen picture, the fades to black. */
const OUT = {
  uniforms: { tDiffuse: { value: null }, tFrozen: { value: null }, tInset: { value: null }, dissolve: { value: 0 }, black: { value: 0 }, mixMode: { value: 0 }, inset: { value: 0 }, aspect: { value: 1.78 }, insetExposure: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tFrozen, tInset; uniform float dissolve, black, mixMode, inset, aspect, insetExposure; varying vec2 vUv;
// (the other camera's picture is drawn into a target in linear light: tone mapped and encoded here, as the screen's is)
vec4 insetAt(vec2 q) {
  vec3 c = texture2D(tInset, q).rgb * insetExposure;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}
void main() {
  vec2 uv = vUv;
  vec4 c;
  if (inset > 1.5) {
    // the picture in picture: another camera's, low on the right, framed in white
    c = texture2D(tDiffuse, uv);
    vec2 lo = vec2(0.66, 0.06), hi = vec2(0.96, 0.36);
    vec2 q = (uv - lo) / (hi - lo);
    float bw = 0.004;
    if (uv.x > lo.x - bw && uv.x < hi.x + bw && uv.y > lo.y - bw * aspect && uv.y < hi.y + bw * aspect) c = vec4(1.0);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) c = insetAt(q);
  } else if (inset > 0.5) {
    // the split screen: the middles of both pictures side by side, a black line between
    vec2 q = vec2(0.25 + mod(uv.x, 0.5), uv.y);
    c = uv.x < 0.5 ? texture2D(tDiffuse, q) : insetAt(q);
    if (abs(uv.x - 0.5) < 0.002) c = vec4(0.0);
  } else c = texture2D(tDiffuse, uv);
  if (dissolve > 0.0) {
    // the picture before: dissolved, wiped off to the right, or closed in on by an iris
    float w = dissolve;
    if (mixMode > 1.5) {
      float r = (1.0 - dissolve) * 0.5 * sqrt(aspect * aspect + 1.0);
      w = smoothstep(r - 0.01, r + 0.01, length((uv - 0.5) * vec2(aspect, 1.0)));
    } else if (mixMode > 0.5) w = smoothstep(-0.01, 0.01, uv.x - (1.0 - dissolve));
    c = mix(c, texture2D(tFrozen, uv), w);
  }
  gl_FragColor = vec4(c.rgb * (1.0 - black), 1.0);
}`,
};

/**
 * The lens's bloom (display values: the frame is tone mapped already, a lamp's HDR clipped to 1).
 * three's bright pass let a pixel's whole colour through once it was over the threshold: at 0.78
 * every pale thing in a grey frame went in whole (a misty sky, rain-lit smoke, a lit ceiling, the
 * windscreen's glare) and the wide blur spread it into white ovals over the van, the lab, the
 * wipers. Now only what is near white gives, by how far over the threshold it is (squared: a soft
 * knee), and the blur is narrower: a lamp, a muzzle flash, the sun on glass glow; a bright wall
 * does not. CINE_BLOOM.threshold: the display value it starts at; radius: the pass's spread.
 */
export const CINE_BLOOM = { threshold: 0.86, radius: 0.3 };

/** The share of a pixel's colour the lens's bloom takes (v its display luminance 0..1): 0 under the threshold, 1 at white. */
export function cineBloomShare(v, t = CINE_BLOOM.threshold) {
  const x = Math.max(0, Math.min(1, (v - t) / Math.max(1e-4, 1 - t)));
  return x * x;
}

const CINE_BRIGHT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float luminosityThreshold;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float v = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float x = clamp((v - luminosityThreshold) / max(1e-4, 1.0 - luminosityThreshold), 0.0, 1.0);
  gl_FragColor = vec4(c.rgb * x * x, 1.0);
}`;

const mat = (S) => new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(S.uniforms), vertexShader: S.vertexShader, fragmentShader: S.fragmentShader, depthTest: false, depthWrite: false });

/** Motion blur: the frame mixed with its history (the frames before), by the shutter. */
class MotionBlurPass extends Pass {
  constructor() {
    super();
    this.history = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.mix = new THREE.ShaderMaterial({
      uniforms: { tNew: { value: null }, tOld: { value: null }, k: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tNew, tOld; uniform float k; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(tNew, vUv), texture2D(tOld, vUv), k); }`,
      depthTest: false,
      depthWrite: false,
    });
    this.copy = mat(COPY);
    this.quad = new FullScreenQuad(null);
    this.k = 0;
    this.fresh = true;
  }
  setSize(w, h) {
    this.history.setSize(w, h);
    this.fresh = true;
  }
  render(r, writeBuffer, readBuffer) {
    this.mix.uniforms.tNew.value = readBuffer.texture;
    this.mix.uniforms.tOld.value = this.history.texture;
    this.mix.uniforms.k.value = this.fresh ? 0 : this.k;
    this.quad.material = this.mix;
    r.setRenderTarget(writeBuffer);
    this.quad.render(r);
    this.copy.uniforms.tDiffuse.value = writeBuffer.texture;
    this.quad.material = this.copy;
    r.setRenderTarget(this.history);
    this.quad.render(r);
    this.fresh = false;
  }
  dispose() {
    this.history.dispose();
    this.mix.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }
}

export class CinePost {
  constructor(renderer) {
    this.r = renderer;
    this.size = new THREE.Vector2();
    this.composer = new EffectComposer(renderer);
    this.composer.renderToScreen = false;
    this.frameTex = new THREE.FramebufferTexture(1, 1);
    this.input = new TexturePass(this.frameTex);
    this.dof = new ShaderPass(mat(DOF));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, CINE_BLOOM.radius, CINE_BLOOM.threshold);
    this.bloom.materialHighPassFilter.fragmentShader = CINE_BRIGHT;
    this.bloom.materialHighPassFilter.needsUpdate = true;
    this.motion = new MotionBlurPass();
    this.velocity = new VelocityBlurPass();
    this.flare = new FlarePass();
    this.final = new ShaderPass(mat(FINAL));
    this.style = new StylePass();
    for (const p of [this.input, this.dof, this.bloom, this.motion, this.velocity, this.flare, this.final, this.style]) this.composer.addPass(p);
    // the depth of the scene for the depth of field (a pre-pass: depth only)
    this.depthRT = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1), depthBuffer: true });
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.frozen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    // (a freeze frame's picture; another camera's for the split screen or the picture in picture)
    this.held = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.heldKey = null;
    this.insetRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
    this.copyMat = mat(COPY);
    this.outMat = mat(OUT);
    this.quad = new FullScreenQuad(null);
    this.hidden = new Map();
  }

  /** The sizes follow the drawing buffer (the view's quality steps change it). */
  fit() {
    const r = this.r;
    const s = r.getDrawingBufferSize(new THREE.Vector2());
    if (s.equals(this.size)) return;
    this.size.copy(s);
    this.frameTex.dispose();
    this.frameTex = new THREE.FramebufferTexture(s.x, s.y);
    this.input.map = this.frameTex;
    this.composer.setPixelRatio(1);
    this.composer.setSize(s.x, s.y);
    this.depthRT.setSize(s.x, s.y);
    this.frozen.setSize(s.x, s.y);
    this.held.setSize(s.x, s.y);
    this.heldKey = null;
    this.motion.fresh = true;
    this.velocity.fresh = true;
  }

  /** The motion blur starts again (a cut). */
  cut() {
    this.motion.fresh = true;
    this.velocity.fresh = true;
  }

  /** A picture copied into a target. */
  copyTo(tex, rt) {
    this.copyMat.uniforms.tDiffuse.value = tex;
    this.quad.material = this.copyMat;
    this.r.setRenderTarget(rt);
    this.quad.render(this.r);
    this.r.setRenderTarget(null);
  }

  /** Another camera's picture (the split screen, the picture in picture): the scene drawn plainly at the tier's resolution. */
  renderInset(scene, cam, scale) {
    const r = this.r;
    const w = Math.max(16, Math.round(this.size.x * scale)), h = Math.max(16, Math.round(this.size.y * scale));
    if (this.insetRT.width !== w || this.insetRT.height !== h) this.insetRT.setSize(w, h);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.insetRT);
    r.clear();
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.shadowMap.autoUpdate = auto;
  }

  /** The picture now (the last one drawn) kept, to dissolve from. */
  freeze() {
    if (!this.size.x) return;
    this.copyTo(this.lastOut ?? this.composer.readBuffer.texture, this.frozen);
  }

  /** The scene's depth, without points, lines, sprites and see-through glows (as the AO leaves them out). */
  renderDepth(scene, camera) {
    const r = this.r;
    const hidden = this.hidden;
    hidden.clear();
    scene.traverse((o) => {
      if (o.visible && (o.isPoints || o.isLine || o.isSprite || o.userData.noAO)) {
        hidden.set(o, true);
        o.visible = false;
      }
    });
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const om = scene.overrideMaterial;
    scene.overrideMaterial = this.depthMat;
    r.setRenderTarget(this.depthRT);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    scene.overrideMaterial = om;
    r.shadowMap.autoUpdate = auto;
    for (const o of hidden.keys()) o.visible = true;
  }

  /**
   * The frame on the screen through the camera's look (s: render settings from the director):
   * { dof: { focus, cocScale, maxCoc, oval } | null, bloom, motion (history weight), final
   *   uniforms (see FINAL), dissolve, black, time }.
   */
  render(scene, camera, s) {
    const r = this.r;
    this.fit();
    const T = s.tier ?? FILM_LOOK_TIERS.high;
    // a freeze frame: the shot's first picture, held (nothing else drawn over it)
    if (s.hold != null && this.heldKey === s.hold) {
      this.output(this.held.texture, s);
      return;
    }
    r.setRenderTarget(null);
    r.copyFramebufferToTexture(this.frameTex);
    // what needs the depth: the depth of field, the motion by the camera, the flare's occlusion, the styles' outlines
    const dof = s.dof && s.dof.maxCoc >= 0.75 && T.dof > 0 ? s.dof : null;
    const motionMode = s.motion > 0.01 || s.velocity ? (s.motionMode && s.motionMode !== 'auto' ? s.motionMode : T.motion) : 'off';
    const useVel = motionMode === 'velocity' && !!s.velocity;
    const flare = s.flare && s.flare.amount > 0.01 && s.flare.lights?.length && T.flare > 0 ? s.flare : null;
    const needDepth = !!dof || useVel || (flare && T.flareDepth) || (s.style?.depth && T.depth);
    // (the view's own depth of this frame when it has one: its ambient occlusion's; else a depth pre-pass, the scene drawn again)
    // (asked for now, after the view drew: the texture its pass wrote this frame)
    const own = needDepth ? (typeof s.sceneDepth === 'function' ? s.sceneDepth() : s.sceneDepth) ?? null : null;
    if (needDepth && !own) this.renderDepth(scene, camera);
    const depth = needDepth ? own ?? this.depthRT.depthTexture : null;
    this.dof.enabled = !!dof;
    if (dof) {
      const u = this.dof.uniforms;
      u.samples.value = T.dof;
      u.tDepth.value = depth;
      u.cameraNear.value = camera.near;
      u.cameraFar.value = camera.far;
      u.focus.value = dof.focus;
      u.cocScale.value = dof.cocScale;
      u.maxCoc.value = dof.maxCoc;
      u.oval.value = dof.oval ?? 1;
      u.resolution.value.copy(this.size);
    }
    this.bloom.enabled = s.bloom > 0.01;
    this.bloom.strength = s.bloom;
    // (with the velocity blur the history stays at half: what moves in the world keeps a little of its smear)
    this.motion.enabled = (motionMode === 'history' || useVel) && s.motion > 0.01;
    this.motion.k = useVel ? s.motion * 0.5 : s.motion;
    if (!this.motion.enabled) this.motion.fresh = true;
    this.velocity.enabled = useVel;
    if (useVel) this.velocity.set(s.velocity.scale, T.motionTaps, depth, camera);
    else this.velocity.fresh = true;
    this.flare.set(flare, flare?.lights ?? [], { camera, depth, size: this.size, T });
    this.style.set(s.style ?? null, { depth, camera, size: this.size, time: s.time ?? 0, bars: s.final?.bars ?? [0, 0] });
    const fu = this.final.uniforms;
    for (const [k, v] of Object.entries(s.final)) {
      const U = fu[k];
      if (!U) continue;
      if (U.value?.isVector3) U.value.set(v[0], v[1], v[2]);
      else if (U.value?.isVector2) U.value.set(v[0], v[1]);
      else U.value = v;
    }
    fu.resolution.value.copy(this.size);
    fu.time.value = s.time ?? 0;
    this.composer.render(1 / 60);
    let pic = this.composer.readBuffer.texture;
    if (s.hold != null) {
      this.copyTo(pic, this.held);
      this.heldKey = s.hold;
      pic = this.held.texture;
    } else this.heldKey = null;
    // another camera's picture beside it or inset
    if (s.inset?.camera && T.inset > 0) this.renderInset(scene, s.inset.camera, T.inset * (s.inset.mode === 'pip' ? 0.6 : 1));
    this.output(pic, s);
  }

  /** Onto the screen: the transition from the picture before, the other camera's, the fade. */
  output(pic, s) {
    const r = this.r;
    const T = s.tier ?? FILM_LOOK_TIERS.high;
    const o = this.outMat.uniforms;
    o.tDiffuse.value = pic;
    o.tFrozen.value = this.frozen.texture;
    o.dissolve.value = s.dissolve ?? 0;
    o.mixMode.value = { wipe: 1, iris: 2 }[s.mix] ?? 0;
    o.black.value = s.black ?? 0;
    o.aspect.value = this.size.x / Math.max(1, this.size.y);
    const ins = s.inset?.camera && T.inset > 0 ? s.inset.mode : null;
    o.inset.value = ins === 'pip' ? 2 : ins === 'split' ? 1 : 0;
    o.tInset.value = this.insetRT.texture;
    o.insetExposure.value = this.r.toneMappingExposure ?? 1;
    this.lastOut = pic;
    this.quad.material = this.outMat;
    r.setRenderTarget(null);
    this.quad.render(r);
  }

  dispose() {
    this.composer.dispose();
    this.frameTex.dispose();
    this.depthRT.dispose();
    this.frozen.dispose();
    this.held.dispose();
    this.insetRT.dispose();
    this.motion.dispose();
    this.velocity.dispose();
    this.flare.dispose();
    this.style.dispose();
    this.quad.dispose();
  }
}
